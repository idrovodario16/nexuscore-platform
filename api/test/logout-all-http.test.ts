import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash,randomBytes,randomUUID} from 'node:crypto';
import {createRestrictedApp} from './runtime.js';

test('HTTP logout all revokes every own session and preserves other accounts',{
 skip:process.env.RUN_INTEGRATION!=='1',
},async()=>{
 const {app,pool,runtimePool}=await createRestrictedApp();
 const own=randomUUID(),other=randomUUID();
 const sessions=[own,own,own,other].map((user,index)=>({user,expired:index===2,token:randomBytes(32).toString('hex')}));
 const cookie=(index:number)=>'nexus_workspace='+sessions[index].token;
 try {
  for(const id of [own,other]){
   await pool.query('INSERT INTO workspace_users VALUES($1,$2,$3,$4)',[id,id+'@example.test','Cuenta ficticia','fixture-not-for-login']);
  }
  for(const session of sessions){
   await pool.query("INSERT INTO workspace_sessions VALUES($1,$2,now()+$3::integer*interval '1 hour')",[
    createHash('sha256').update(session.token).digest('hex'),session.user,session.expired?-1:1,
   ]);
  }
  await app.listen(0,'127.0.0.1');
  const base=await app.getUrl();
  const get=(index:number)=>fetch(base+'/workspace-api/session',{headers:{cookie:cookie(index)}});
  const send=(value:string,headers:Record<string,string>,body?:unknown)=>fetch(base+'/workspace-api/session/logout-all',{
   method:'POST',headers:{cookie:value,...headers},body:body===undefined?undefined:JSON.stringify(body),
  });
  const headers={'Content-Type':'application/json','X-Nexus-Workspace':'1'};
  const count=async(user:string)=>Number((await pool.query('SELECT count(*) FROM workspace_sessions WHERE user_id=$1',[user])).rows[0].count);
  for(const index of [0,1,3])assert.equal((await get(index)).status,200);
  assert.equal((await send(cookie(0),{})).status,403);
  assert.equal((await send('',headers)).status,401);
  assert.equal((await send(cookie(2),headers)).status,401);
  assert.equal((await send(cookie(0),headers,{user_id:other})).status,400);
  assert.deepEqual([await count(own),await count(other)],[3,1]);
  const revoked=await send(cookie(0),headers);
  assert.equal(revoked.status,204);
  assert.equal(await revoked.text(),'');
  assert.equal(revoked.headers.get('cache-control'),'no-store');
  assert.match(revoked.headers.get('set-cookie')??'',/nexus_workspace=;.*HttpOnly; SameSite=Strict; Max-Age=0/);
  assert.deepEqual([await count(own),await count(other)],[0,1]);
  for(const index of [0,1,2])assert.equal((await get(index)).status,401);
  assert.equal((await get(3)).status,200);
  assert.equal((await send(cookie(0),headers)).status,401);
 } finally {
  await pool.query('DELETE FROM workspace_sessions WHERE user_id IN ($1,$2)',[own,other]);
  await pool.query('DELETE FROM workspace_users WHERE id IN ($1,$2)',[own,other]);
  await app.close();await pool.end();await runtimePool.end();
 }
});

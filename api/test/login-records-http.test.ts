import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {createRestrictedApp} from './runtime.js';
import {digest,malformedPasswords,password,salt} from './password-fixtures.js';

test('HTTP login rejects damaged records like invalid credentials without creating sessions',{
 skip:process.env.RUN_INTEGRATION!=='1',
},async()=>{
 const {app,pool,runtimePool}=await createRestrictedApp();
 const invalid=malformedPasswords.map(([label,record])=>({id:randomUUID(),label,record}));
 const valid={id:randomUUID(),label:'valid',record:salt+':'+digest};
 const users=[...invalid,valid];
 try {
  for(const user of users){
   await pool.query('INSERT INTO workspace_users VALUES($1,$2,$3,$4)',[
    user.id,user.id+'@example.test','Cuenta ficticia',user.record,
   ]);
  }
  await app.listen(0,'127.0.0.1');
  const base=await app.getUrl();
  const login=(id:string,value=password)=>fetch(base+'/workspace-api/session',{
   method:'POST',headers:{'Content-Type':'application/json','X-Nexus-Workspace':'1'},
   body:JSON.stringify({email:id+'@example.test',password:value}),
  });
  const reference=await login(randomUUID());
  assert.equal(reference.status,401);
  const rejection=await reference.json();
  for(const user of [...invalid,valid]){
   const response=await login(user.id,user===valid?'incorrecta-ficticia':password);
   assert.equal(response.status,401,user.label);
   assert.equal(response.headers.get('set-cookie'),null,user.label);
   assert.equal(response.headers.get('cache-control'),'no-store',user.label);
   assert.deepEqual(await response.json(),rejection,user.label);
  }
  assert.equal(Number((await pool.query('SELECT count(*) FROM workspace_sessions WHERE user_id=ANY($1::uuid[])',[
   users.map(user=>user.id),
  ])).rows[0].count),0);
  const success=await login(valid.id);
  assert.equal(success.status,200);
  assert.deepEqual(await success.json(),{authenticated:true});
  assert.match(success.headers.get('set-cookie')??'',/nexus_workspace=[a-f0-9]{64};/);
  assert.equal(Number((await pool.query('SELECT count(*) FROM workspace_sessions WHERE user_id=$1',[valid.id])).rows[0].count),1);
 } finally {
  const ids=users.map(user=>user.id);
  await pool.query('DELETE FROM workspace_sessions WHERE user_id=ANY($1::uuid[])',[ids]);
  await pool.query('DELETE FROM workspace_users WHERE id=ANY($1::uuid[])',[ids]);
  await app.close();await pool.end();await runtimePool.end();
 }
});

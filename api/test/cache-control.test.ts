import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash,randomUUID} from 'node:crypto';
import {createRestrictedApp} from './runtime.js';

test('v1 HTTP responses prevent caching across success, denial, validation and revision changes',{
 skip:process.env.RUN_INTEGRATION!=='1',
},async()=>{
 const previous=process.env.INTEGRATION_CREDENTIALS;
 const org=randomUUID(),other=randomUUID();
 const key='cache-fictional-key-with-at-least-32-characters';
 process.env.INTEGRATION_CREDENTIALS=JSON.stringify([{
  key_sha256:createHash('sha256').update(key).digest('hex'),organization_id:org,permissions:['read','write'],
 }]);
 let fixture:Awaited<ReturnType<typeof createRestrictedApp>>|undefined;
 try {
  fixture=await createRestrictedApp();
  const {app}=fixture;
  await app.listen(0,'127.0.0.1');
  const base=await app.getUrl();
  const headers={Authorization:'Bearer '+key,'X-Organization-ID':org,'Content-Type':'application/json'};
  async function check(path:string,status:number,options:RequestInit={}){
   const response=await fetch(base+path,{headers,...options});
   assert.equal(response.status,status,await response.clone().text());
   assert.equal(response.headers.get('cache-control'),'no-store',path+' '+status);
   return response;
  }
  for(const path of ['/v1/operations','/v1/events']){
   await check(path,200);
   await check(path,401,{headers:{}});
   await check(path,403,{headers:{...headers,'X-Organization-ID':other}});
  }
  await check('/v1/operations?offset=-1',400);
  await check('/v1/events?after=-1',400);
  await check('/v1/missing',404);
  await check('/v1',404);
  await check('/v1/operations',400,{method:'POST',body:JSON.stringify({title:'Inválida',sector:'retail',amount_cents:-1})});
  const created=await check('/v1/operations',201,{method:'POST',body:JSON.stringify({title:'Operación ficticia',sector:'retail',amount_cents:100})});
  const row=await created.json() as {id:string};
  const patch=(status:string,revision:number)=>({method:'PATCH',body:JSON.stringify({status,expected_revision:revision})});
  await check('/v1/operations/'+row.id,200,patch('in_progress',1));
  await check('/v1/operations/'+row.id,409,patch('completed',1));
  await check('/v1/operations/'+randomUUID(),404,patch('in_progress',1));
  const fresh=await check('/v1/operations',200);
  const rows=await fresh.json() as {id:string;revision:number;status:string}[];
  assert.deepEqual(rows.map(item=>[item.id,item.revision,item.status]),[[row.id,2,'in_progress']]);
  const health=await fetch(base+'/health');
  assert.equal(health.status,200);assert.equal(health.headers.get('cache-control'),null);
  assert.equal((await fetch(base+'/v10/missing')).headers.get('cache-control'),null);
  await check('/workspace-api/session',401,{headers:{}}); // Existing Workspace policy remains active.
 } finally {
  if(previous===undefined)delete process.env.INTEGRATION_CREDENTIALS;else process.env.INTEGRATION_CREDENTIALS=previous;
  if(fixture){
   const {app,pool,runtimePool}=fixture;
   await pool.query('DELETE FROM outbox WHERE organization_id=$1',[org]);
   await pool.query('DELETE FROM operations WHERE organization_id=$1',[org]);
   await app.close();await pool.end();await runtimePool.end();
  }
 }
});

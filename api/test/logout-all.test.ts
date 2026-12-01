import 'reflect-metadata';
import test from 'node:test';
import assert from 'node:assert/strict';
import {HttpException} from '@nestjs/common';
import type {Pool} from 'pg';
import {WorkspaceController} from '../src/interfaces/workspace.js';
import type {PostgresOperations} from '../src/infrastructure/postgres.js';

const id='11111111-1111-4111-8111-111111111111';
const cookie='nexus_workspace='+'a'.repeat(64);

function fixture(active=true){
 const queries:{sql:string;values:unknown[]}[]=[],headers:string[]=[];
 const pool={query:async(sql:string,values:unknown[])=>{
  queries.push({sql,values});
  return {rowCount:active?1:0,rows:active?[{id,name:'Cuenta ficticia'}]:[]};
 }} as unknown as Pool;
 const controller=new WorkspaceController(pool,{} as PostgresOperations);
 const response={setHeader(name:string,value:string){headers.push(name+': '+value);}};
 return {controller,queries,headers,response};
}
const status=(expected:number)=>(error:unknown)=>error instanceof HttpException&&error.getStatus()===expected;

test('logout all requires the mutation marker and an active session',async()=>{
 const {controller,queries,response}=fixture();
 await assert.rejects(()=>controller.logoutAll(cookie,'',undefined,response),status(403));
 await assert.rejects(()=>controller.logoutAll('','1',undefined,response),status(401));
 assert.equal(queries.length,0);
 const expired=fixture(false);
 await assert.rejects(()=>expired.controller.logoutAll(cookie,'1',undefined,expired.response),status(401));
 assert.equal(expired.queries.length,1);
 assert.deepEqual(expired.headers,[]);
});

test('logout all targets only the authenticated user and expires the cookie',async()=>{
 for(const body of [undefined,{}]){
  const {controller,queries,headers,response}=fixture();
  await controller.logoutAll(cookie,'1',body,response);
  assert.equal(queries.length,2);
  assert.equal(queries[1].sql,'DELETE FROM workspace_sessions WHERE user_id=$1');
  assert.deepEqual(queries[1].values,[id]);
  assert.equal(headers.length,1);
  assert.match(headers[0],/^Set-Cookie: nexus_workspace=; Path=\/workspace-api; HttpOnly; SameSite=Strict; Max-Age=0/);
 }
});

test('logout all refuses supplied identities without changing sessions',async()=>{
 for(const body of [{user_id:'another-user'},{organization_id:id},[]]){
  const {controller,queries,headers,response}=fixture();
  await assert.rejects(()=>controller.logoutAll(cookie,'1',body,response),status(400));
  assert.equal(queries.length,1);
  assert.deepEqual(headers,[]);
 }
});

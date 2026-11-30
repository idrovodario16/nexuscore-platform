import 'reflect-metadata';
import test from 'node:test';
import assert from 'node:assert/strict';
import {HttpException} from '@nestjs/common';
import type {Pool} from 'pg';
import {WorkspaceController} from '../src/interfaces/workspace.js';
import type {PostgresOperations} from '../src/infrastructure/postgres.js';
import {digest,malformedPasswords,password,salt} from './password-fixtures.js';

function fixture(record?:string){
 const queries:string[]=[],headers:string[]=[];
 const pool={query:async(sql:string)=>{
  queries.push(sql);
  if(sql.startsWith('SELECT id,password_hash'))return {rows:record===undefined?[]:[{id:'fictional-user',password_hash:record}]};
  return {rows:[]};
 }} as unknown as Pool;
 const controller=new WorkspaceController(pool,{} as PostgresOperations);
 const login=(value=password)=>controller.login({email:'fixture@example.test',password:value},'1','',{
  setHeader(name:string,value:string){headers.push(name+': '+value);},
 });
 return {login,queries,headers};
}

const unauthorized=(error:unknown)=>error instanceof HttpException&&error.getStatus()===401&&
 error.getResponse()==='Correo o contraseña incorrectos.';

test('malformed password records fail closed without session writes or cookies',async()=>{
 for(const [label,record] of malformedPasswords){
  const {login,queries,headers}=fixture(record);
  await assert.rejects(()=>login(),unauthorized,label);
  assert.equal(queries.length,1,label);
  assert.deepEqual(headers,[],label);
 }
});

test('valid password records remain compatible with hexadecimal case',async()=>{
 for(const encoded of [digest,digest.toUpperCase()]){
  const {login,queries,headers}=fixture(salt+':'+encoded);
  assert.deepEqual(await login(),{authenticated:true});
  assert.equal(queries.length,2);
  assert.equal(headers.length,1);
  assert.match(headers[0],/^Set-Cookie: nexus_workspace=[a-f0-9]{64};/);
 }
});

test('unknown users and wrong passwords return the same generic rejection',async()=>{
 for(const record of [undefined,salt+':'+digest]){
  const {login,queries,headers}=fixture(record);
  await assert.rejects(()=>login('otra-password-ficticia'),unauthorized);
  assert.equal(queries.length,1);
  assert.deepEqual(headers,[]);
 }
});

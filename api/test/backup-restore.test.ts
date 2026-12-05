import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash,randomBytes,randomUUID} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {closeSync,openSync} from 'node:fs';
import {mkdtemp,readFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {dirname,join,resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {Pool} from 'pg';
import {BusinessRepository} from '../src/infrastructure/business.js';
import {PostgresOperations} from '../src/infrastructure/postgres.js';
import {tenantTables,verifyDatabaseIsolation} from '../src/infrastructure/database-security.js';

test('backup restores Core business data, sessions, ledger, sequences and tenant isolation',{
 skip:process.env.RUN_BACKUP_RESTORE!=='1',timeout:120000,
},async()=>{
 const container=process.env.PG_CONTAINER;
 assert.ok(container,'PG_CONTAINER must identify the disposable CI PostgreSQL service');
 const base=new URL(process.env.DATABASE_URL!);
 const admin=new Pool({connectionString:base.toString()});
 const names=['backup_source_','backup_target_'].map(prefix=>prefix+randomUUID().replaceAll('-',''));
 const created:string[]=[],pools:Pool[]=[];
 const tempRoot=resolve(tmpdir());
 const directory=await mkdtemp(join(tempRoot,'nexuscore-restore-'));
 const quote=(value:string)=>'"'+value.replaceAll('"','""')+'"';
 const url=(name:string)=>{const value=new URL(base);value.pathname='/'+name;return value.toString();};
 const migrate=(name:string)=>execFileSync(process.execPath,[fileURLToPath(new URL('../../scripts/migrate.mjs',import.meta.url))],{
  env:{...process.env,DATABASE_URL:url(name)},timeout:60000,stdio:'pipe',
 });
 const pg=(command:string,name:string,args:string[],input:number|'ignore'='ignore',output:number|'pipe'='pipe')=>{
  execFileSync('docker',['exec','-i',container,command,'--username='+decodeURIComponent(base.username),'--dbname='+name,...args],{
   timeout:60000,stdio:[input,output,'pipe'],
  });
 };
 try {
  for(const name of names){await admin.query('CREATE DATABASE '+quote(name));created.push(name);}
  migrate(names[0]);
  const source=new Pool({connectionString:url(names[0])});pools.push(source);
  const operations=new PostgresOperations(source),business=new BusinessRepository(operations);
  const orgs=[randomUUID(),randomUUID()],product=randomUUID();
  const actors=orgs.map((org,index)=>({org,id:randomUUID(),name:'Actor ficticio '+index}));
  const sales:{id:string;shipment_id:string}[]=[];
  for(const [index,actor] of actors.entries()){
   await source.query('INSERT INTO workspace_organizations VALUES($1,$2)',[actor.org,'Empresa ficticia '+index]);
   await source.query('INSERT INTO workspace_users VALUES($1,$2,$3,$4)',[actor.id,actor.id+'@example.test',actor.name,'fixture-not-for-login']);
   await source.query("INSERT INTO workspace_memberships VALUES($1,$2,'admin')",[actor.org,actor.id]);
   const token=randomBytes(32).toString('hex');
   await source.query("INSERT INTO workspace_sessions VALUES($1,$2,now()+interval '1 hour')",[
    createHash('sha256').update(token).digest('hex'),actor.id,
   ]);
   await source.query('INSERT INTO business_products(organization_id,id,sku,name,price_cents) VALUES($1,$2,$3,$3,$4)',[
    actor.org,product,'PRODUCT',100*(index+1),
   ]);
   const customer=randomUUID();
   await source.query("INSERT INTO business_customers(organization_id,id,name,contact) VALUES($1,$2,'Cliente ficticio','')",[actor.org,customer]);
   await business.receive(actor.org,{product_id:product,quantity:10,reference:'Entrada ficticia'},actor);
   const sale=await business.sell(actor.org,{id:randomUUID(),customer_id:customer,items:[{product_id:product,quantity:2}]},actor);
   sales.push(sale);
   await business.pay(actor.org,sale.id,{method:'cash'},actor);
   await operations.update(actor.org,sale.shipment_id,{status:'in_progress',expected_revision:1},actor);
  }
  async function snapshot(pool:Pool):Promise<Record<string,{row:Record<string,unknown>}[]>>{
   const {rows:tables}=await pool.query("SELECT tablename FROM pg_tables WHERE schemaname='public' ORDER BY tablename");
   return Object.fromEntries(await Promise.all(tables.map(async({tablename})=>[
    tablename,(await pool.query<{row:Record<string,unknown>}>(`SELECT to_jsonb(t) AS row FROM ${quote(tablename)} t ORDER BY to_jsonb(t)::text`)).rows,
   ])));
  }
  const expected=await snapshot(source);
  assert.equal(expected.outbox.length,4);
  assert.equal(expected.workspace_sessions.length,2);
  assert.equal(expected.business_sales.length,2);
  const started=performance.now(),archive=join(directory,'core.dump');
  let descriptor=openSync(archive,'w');
  try {pg('pg_dump',names[0],['--format=custom'],'ignore',descriptor);} finally {closeSync(descriptor);}
  descriptor=openSync(archive,'r');
  try {pg('pg_restore',names[1],['--exit-on-error','--no-owner','--no-acl'],descriptor);} finally {closeSync(descriptor);}
  const target=new Pool({connectionString:url(names[1])});pools.push(target);
  assert.deepEqual(await snapshot(target),expected);
  migrate(names[1]);
  assert.deepEqual(await snapshot(target),expected);
  await target.query(await readFile(new URL('../../scripts/runtime-role.sql',import.meta.url),'utf8'));
  const restrictedUrl=new URL(url(names[1]));restrictedUrl.searchParams.set('options','-c role=nexus_core_runtime');
  const runtime=new Pool({connectionString:restrictedUrl.toString()});pools.push(runtime);
  await verifyDatabaseIsolation(runtime);
  const restoredOperations=new PostgresOperations(runtime),restoredBusiness=new BusinessRepository(restoredOperations);
  for(const [index,actor] of actors.entries()){
   const data=await restoredBusiness.overview(actor.org);
   assert.equal(data.products.length,1);assert.equal(data.products[0].stock,8);
   assert.equal(data.sales.length,1);assert.equal(data.sales[0].id,sales[index].id);
   assert.ok(data.sales[0].paid_at);assert.equal(Number(data.collected_cents),200*(index+1));
   const rows=await restoredOperations.list(actor.org,0);
   assert.equal(rows.length,1);assert.equal(rows[0].revision,2);assert.equal(rows[0].status,'in_progress');
  }
  for(const table of tenantTables){assert.deepEqual((await runtime.query('SELECT * FROM '+quote(table))).rows,[]);}
  assert.deepEqual(await restoredOperations.list(randomUUID(),0),[]);
  // New writes after recovery must not collide with restored identity sequences.
  const actor=actors[0];
  const receipt=await restoredBusiness.receive(actor.org,{product_id:product,quantity:1,reference:'Tras restaurar'},actor);
  assert.equal(receipt.stock,9);
  const movement=await restoredOperations.query(actor.org,'SELECT max(id)::int AS id FROM business_stock_movements WHERE organization_id=$1',[actor.org]);
  assert.ok(movement.rows[0].id>Math.max(...expected.business_stock_movements.map(({row})=>Number(row.id))));
  const shipment=await restoredOperations.create(actor.org,{title:'Despacho tras recuperar',sector:'logistics',amount_cents:100},actor);
  assert.equal(shipment.revision,1);
  const events=await restoredOperations.events(actor.org,Math.max(...expected.outbox.map(({row})=>Number(row.sequence))));
  assert.equal(events.length,1);assert.equal(events[0].event.data.id,shipment.id);
  console.log(`Core restore drill: all public tables equal; restored ledger, RLS and sequences; elapsed=${((performance.now()-started)/1000).toFixed(3)}s`);
 } finally {
  await Promise.all(pools.map(pool=>pool.end()));
  // Only databases and the temporary directory created by this test are removed.
  try {for(const name of created.reverse()){await admin.query('DROP DATABASE '+quote(name));}}
  finally {await admin.end();assert.equal(dirname(directory),tempRoot);await rm(directory,{recursive:true,force:true});}
 }
});

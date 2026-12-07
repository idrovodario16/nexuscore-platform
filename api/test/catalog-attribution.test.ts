import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash,randomBytes,randomUUID} from 'node:crypto';
import {createRestrictedApp} from './runtime.js';

type Attribution={id:string;created_by:string|null;created_by_name:string|null;created_at:string|null};
type Catalog={products:Attribution[];customers:Attribution[]};

test('catalog creation records the session actor atomically and preserves unknown history',{
 skip:process.env.RUN_INTEGRATION!=='1',
},async()=>{
 const {app,pool,runtimePool}=await createRestrictedApp();
 const orgA=randomUUID(),orgB=randomUUID();
 const actors=[{id:randomUUID(),name:'Actor original A',org:orgA},{id:randomUUID(),name:'Actor B',org:orgB}];
 const legacyProduct=randomUUID(),legacyCustomer=randomUUID();
 const cookies:string[]=[];
 try {
  await pool.query("INSERT INTO workspace_organizations VALUES($1,'Empresa ficticia A'),($2,'Empresa ficticia B')",[orgA,orgB]);
  for(const actor of actors){
   await pool.query('INSERT INTO workspace_users VALUES($1,$2,$3,$4)',[actor.id,actor.id+'@example.test',actor.name,'fixture-not-for-login']);
   await pool.query("INSERT INTO workspace_memberships VALUES($1,$2,'operator')",[actor.org,actor.id]);
   const token=randomBytes(32).toString('hex');
   await pool.query("INSERT INTO workspace_sessions VALUES($1,$2,now()+interval '1 hour')",[
    createHash('sha256').update(token).digest('hex'),actor.id,
   ]);
   cookies.push('nexus_workspace='+token);
  }
  // Rows without historical attribution remain explicitly unknown.
  await pool.query("INSERT INTO business_products(organization_id,id,sku,name,price_cents) VALUES($1,$2,'LEGACY','Producto anterior',100)",[orgA,legacyProduct]);
  await pool.query("INSERT INTO business_customers(organization_id,id,name,contact) VALUES($1,$2,'Cliente anterior','')",[orgA,legacyCustomer]);
  await app.listen(0,'127.0.0.1');
  const base=await app.getUrl();
  const path=(org:string)=>base+'/workspace-api/organizations/'+org+'/business';
  const post=(org:string,cookie:string,action:string,body:unknown)=>fetch(path(org)+'/'+action,{
   method:'POST',headers:{cookie,'Content-Type':'application/json','X-Nexus-Workspace':'1'},body:JSON.stringify(body),
  });
  async function create(org:string,cookie:string,action:string,body:unknown){
   const response=await post(org,cookie,action,body);
   assert.equal(response.status,201,await response.clone().text());
   const result=await response.json() as {id:string};
   assert.deepEqual(Object.keys(result),['id']);
   return result.id;
  }
  async function overview(org:string,cookie:string){
   const response=await fetch(path(org),{headers:{cookie}});
   assert.equal(response.status,200,await response.clone().text());
   return await response.json() as Catalog;
  }
  const product={sku:'NEW',name:'Producto de prueba',price_cents:200};
  const customer={name:'Cliente de prueba',contact:''};
  const databaseTime=async()=>(await pool.query<{at:Date}>('SELECT clock_timestamp() AS at')).rows[0].at.getTime();
  const lowerBound=await databaseTime();
  const productA=await create(orgA,cookies[0],'products',product);
  const customerA=await create(orgA,cookies[0],'customers',customer);
  let upperBound=await databaseTime();
  for(const [action,input] of [['products',product],['customers',customer]] as const){
   assert.equal((await post(orgA,cookies[1],action,input)).status,403);
   for(const forged of [{created_by:actors[1].id},{created_by_name:actors[1].name},{created_at:'2000-01-01T00:00:00Z'}]){
    assert.equal((await post(orgA,cookies[0],action,{...input,...forged})).status,400);
   }
  }
  const before=await overview(orgA,cookies[0]);
  const find=(rows:Attribution[],id:string)=>{const row=rows.find(row=>row.id===id);assert.ok(row);return row;};
  const assertActor=(row:Attribution,actor:typeof actors[number])=>{
   assert.equal(row.created_by,actor.id);
   assert.equal(row.created_by_name,actor.name);
   const timestamp=row.created_at?Date.parse(row.created_at):NaN;
   assert.ok(timestamp>=lowerBound&&timestamp<=upperBound,'creation time must match the database clock');
  };
  assert.deepEqual([before.products.length,before.customers.length],[2,2]);
  assertActor(find(before.products,productA),actors[0]);
  assertActor(find(before.customers,customerA),actors[0]);
  for(const row of [find(before.products,legacyProduct),find(before.customers,legacyCustomer)]){
   assert.deepEqual([row.created_by,row.created_by_name,row.created_at],[null,null,null]);
  }
  await pool.query('UPDATE workspace_users SET name=$2 WHERE id=$1',[actors[0].id,'Nombre posterior']);
  assert.equal((await post(orgA,cookies[0],'products',product)).status,409);
  assert.equal((await post(orgA,cookies[0],'receipts',{product_id:legacyProduct,quantity:3,reference:'Entrada ficticia'})).status,201);
  const after=await overview(orgA,cookies[0]);
  assert.deepEqual(find(after.products,productA),find(before.products,productA));
  assert.deepEqual(find(after.customers,customerA),find(before.customers,customerA));
  const legacy=find(after.products,legacyProduct);
  assert.deepEqual([legacy.created_by,legacy.created_by_name,legacy.created_at],[null,null,null]);
  const productB=await create(orgB,cookies[1],'products',product);
  const customerB=await create(orgB,cookies[1],'customers',customer);
  upperBound=await databaseTime();
  const other=await overview(orgB,cookies[1]);
  assertActor(find(other.products,productB),actors[1]);
  assertActor(find(other.customers,customerB),actors[1]);
  assert.deepEqual(other.products.map(row=>row.id),[productB]);
  assert.deepEqual(other.customers.map(row=>row.id),[customerB]);
  assert.ok(!(await overview(orgA,cookies[0])).products.some(row=>row.id===productB));
  const checkViolation=(error:unknown)=>typeof error==='object'&&error!==null&&'code' in error&&error.code==='23514';
  await assert.rejects(()=>pool.query(`INSERT INTO business_products(organization_id,id,sku,name,price_cents,created_by)
   VALUES($1,$2,'PARTIAL','Atribución parcial',100,$3)`,[orgA,randomUUID(),actors[0].id]),checkViolation);
  await assert.rejects(()=>pool.query(`INSERT INTO business_customers(organization_id,id,name,contact,created_by)
   VALUES($1,$2,'Atribución parcial','',$3)`,[orgA,randomUUID(),actors[0].id]),checkViolation);
  const final=await overview(orgA,cookies[0]);
  assert.deepEqual([final.products.length,final.customers.length],[2,2]);
 } finally {
  const ids=actors.map(actor=>actor.id);
  await pool.query('DELETE FROM business_stock_movements WHERE organization_id IN ($1,$2)',[orgA,orgB]);
  await pool.query('DELETE FROM business_products WHERE organization_id IN ($1,$2)',[orgA,orgB]);
  await pool.query('DELETE FROM business_customers WHERE organization_id IN ($1,$2)',[orgA,orgB]);
  await pool.query('DELETE FROM workspace_sessions WHERE user_id=ANY($1::uuid[])',[ids]);
  await pool.query('DELETE FROM workspace_memberships WHERE user_id=ANY($1::uuid[])',[ids]);
  await pool.query('DELETE FROM workspace_users WHERE id=ANY($1::uuid[])',[ids]);
  await pool.query('DELETE FROM workspace_organizations WHERE id IN ($1,$2)',[orgA,orgB]);
  await app.close();await pool.end();await runtimePool.end();
 }
});

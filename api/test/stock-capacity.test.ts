import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash,randomBytes,randomUUID} from 'node:crypto';
import {createRestrictedApp} from './runtime.js';

const MAX_STOCK=2147483647;

test('stock capacity: receipts and multi-product cancellations fail atomically with HTTP 409',{
 skip:process.env.RUN_INTEGRATION!=='1',
},async()=>{
 const {app,pool,runtimePool}=await createRestrictedApp();
 const org=randomUUID(),other=randomUUID(),user=randomUUID();
 const product=randomUUID(),second=randomUUID(),customer=randomUUID();
 try {
  await pool.query("INSERT INTO workspace_organizations VALUES($1,'Capacidad A'),($2,'Capacidad B')",[org,other]);
  await pool.query('INSERT INTO workspace_users VALUES($1,$2,$3,$4)',[user,user+'@example.test','Supervisor ficticio','fixture-not-for-login']);
  await pool.query("INSERT INTO workspace_memberships VALUES($1,$2,'supervisor')",[org,user]);
  const token=randomBytes(32).toString('hex');
  await pool.query("INSERT INTO workspace_sessions VALUES($1,$2,now()+interval '1 hour')",[createHash('sha256').update(token).digest('hex'),user]);
  for(const [tenant,id,sku,stock] of [[org,product,'FIRST',MAX_STOCK-1],[org,second,'SECOND',5],[other,product,'FIRST',7]]){
   await pool.query('INSERT INTO business_products(organization_id,id,sku,name,price_cents,stock) VALUES($1,$2,$3,$3,100,$4)',[tenant,id,sku,stock]);
  }
  await pool.query("INSERT INTO business_customers VALUES($1,$2,'Cliente ficticio','')",[org,customer]);
  await app.listen(0,'127.0.0.1');
  const base=(await app.getUrl())+'/workspace-api/organizations/'+org;
  const headers={cookie:'nexus_workspace='+token,'Content-Type':'application/json','X-Nexus-Workspace':'1'};
  const post=(action:string,body:unknown)=>fetch(base+'/business/'+action,{method:'POST',headers,body:JSON.stringify(body)});
  const receive=(quantity:number,id=product)=>post('receipts',{product_id:id,quantity,reference:'Entrada ficticia'});
  const stocks=async()=>(await pool.query('SELECT organization_id,id,stock FROM business_products WHERE organization_id IN ($1,$2) ORDER BY organization_id,id',[org,other])).rows;
  const snapshot=async()=>({stocks:await stocks(),...Object.fromEntries(await Promise.all(
   ['business_stock_movements','business_sales','business_sale_items','operations','workspace_history','outbox'].map(async table=>[
    table,(await pool.query(`SELECT to_jsonb(t) AS row FROM ${table} t WHERE organization_id=$1 ORDER BY to_jsonb(t)::text`,[org])).rows,
   ]),
  ))});
  // The last free unit can be received once, even with two concurrent requests.
  const responses=await Promise.all([receive(1),receive(1)]);
  assert.deepEqual(responses.map(r=>r.status).sort(),[201,409]);
  assert.deepEqual(await responses.find(r=>r.status===201)!.json(),{stock:MAX_STOCK});
  const full=await snapshot();
  const rejected=await receive(100000);
  assert.equal(rejected.status,409,await rejected.clone().text());
  assert.match((await rejected.json() as {message:string}).message,/capacidad/);
  assert.deepEqual(await snapshot(),full);
  assert.equal((await receive(0)).status,400);
  assert.equal((await receive(100001)).status,400);
  assert.equal((await receive(1,randomUUID())).status,409);
  assert.deepEqual(await snapshot(),full);
  // Largest valid receipt still works when capacity is exactly sufficient.
  await pool.query('UPDATE business_products SET stock=$3 WHERE organization_id=$1 AND id=$2',[org,product,MAX_STOCK-100000]);
  const large=await receive(100000);
  assert.equal(large.status,201,await large.clone().text());
  assert.deepEqual(await large.json(),{stock:MAX_STOCK});
  const sold=await post('sales',{id:randomUUID(),customer_id:customer,items:[
   {product_id:product,quantity:1},{product_id:second,quantity:2},
  ]});
  assert.equal(sold.status,201,await sold.clone().text());
  const sale=await sold.json() as {id:string;shipment_id:string};
  // Receiving after a sale can consume the space needed by its cancellation.
  assert.equal((await receive(1)).status,201);
  const before=await snapshot();
  const cancel=()=>fetch(base+'/shipments/'+sale.shipment_id,{
   method:'PATCH',headers,body:JSON.stringify({status:'cancelled',expected_revision:1}),
  });
  const conflict=await cancel();
  assert.equal(conflict.status,409,await conflict.clone().text());
  assert.match((await conflict.json() as {message:string}).message,/capacidad/);
  assert.deepEqual(await snapshot(),before); // Includes other line, sale, history and outbox.
  // Freeing exactly one unit allows the original revision to cancel normally.
  await pool.query('UPDATE business_products SET stock=stock-1 WHERE organization_id=$1 AND id=$2',[org,product]);
  const cancelled=await cancel();
  assert.equal(cancelled.status,200,await cancelled.clone().text());
  const shipment=await cancelled.json() as {status:string;revision:number};
  assert.deepEqual([shipment.status,shipment.revision],['cancelled',2]);
  const final=await stocks();
  assert.equal(final.find(row=>row.organization_id===org && row.id===product)?.stock,MAX_STOCK);
  assert.equal(final.find(row=>row.organization_id===org && row.id===second)?.stock,5);
  assert.equal(final.find(row=>row.organization_id===other)?.stock,7);
  const movements=await pool.query("SELECT delta FROM business_stock_movements WHERE organization_id=$1 AND kind='cancellation' ORDER BY delta",[org]);
  assert.deepEqual(movements.rows,[{delta:1},{delta:2}]);
  assert.ok((await pool.query('SELECT cancelled_at FROM business_sales WHERE organization_id=$1 AND id=$2',[org,sale.id])).rows[0].cancelled_at);
 } finally {
  for(const table of ['business_stock_movements','business_sale_items','business_sales','business_products','business_customers','workspace_history','outbox','operations']){
   await pool.query(`DELETE FROM ${table} WHERE organization_id IN ($1,$2)`,[org,other]);
  }
  await pool.query('DELETE FROM workspace_sessions WHERE user_id=$1',[user]);
  await pool.query('DELETE FROM workspace_memberships WHERE user_id=$1',[user]);
  await pool.query('DELETE FROM workspace_users WHERE id=$1',[user]);
  await pool.query('DELETE FROM workspace_organizations WHERE id IN ($1,$2)',[org,other]);
  await app.close();await pool.end();await runtimePool.end();
 }
});

import {expect} from '@playwright/test';
import {randomUUID} from 'node:crypto';

export async function verifyShipmentRefresh({page,pool,org,otherOrg,actor}){
 const title='Envío E2E '+randomUUID();
 const base='/workspace-api/organizations/'+org+'/shipments';
 const pattern='**'+base+'**';
 const writes=[],heldReads=new Set();
 let shipment,hold=false,release;
 let held=new Promise(resolve=>{release=resolve;});
 const track=request=>{
  const path=new URL(request.url()).pathname;
  if(path===base&&request.method()==='POST'||path===base+'/'+shipment&&request.method()==='PATCH'){
   writes.push({method:request.method(),body:request.postDataJSON()});
  }
 };
 const intercept=async route=>{
  if(hold&&route.request().method()==='GET'){
   heldReads.add(new URL(route.request().url()).pathname);
   await held;
  }
  // Only timing is controlled: all response bodies come from NestJS/PostgreSQL.
  await route.continue().catch(()=>{});
 };
 const snapshot=async()=>({
  operation:(await pool.query('SELECT revision,status,amount_cents FROM operations WHERE organization_id=$1 AND id=$2',[org,shipment])).rows,
  history:(await pool.query('SELECT revision,actor_id,actor_name,previous_status,status FROM workspace_history WHERE organization_id=$1 AND operation_id=$2 ORDER BY revision',[org,shipment])).rows,
  events:(await pool.query("SELECT event FROM outbox WHERE organization_id=$1 AND event->'data'->>'id'=$2 ORDER BY sequence",[org,shipment])).rows.map(row=>row.event),
 });
 try{
  page.on('request',track);
  await page.route(pattern,intercept);
  await page.getByRole('button',{name:'Despachos',exact:true}).click();
  await page.getByLabel('Descripción',{exact:true}).fill(title);
  await page.getByLabel('Monto USD',{exact:true}).fill('42.50');
  const created=page.waitForResponse(response=>new URL(response.url()).pathname===base&&response.request().method()==='POST');
  await page.getByRole('button',{name:'Crear envío',exact:true}).click();
  const creation=await created;
  expect(creation.status()).toBe(201);
  shipment=(await creation.json()).id;
  expect(shipment).toMatch(/^[a-f0-9-]{36}$/);
  const row=page.getByRole('row').filter({has:page.getByText(title,{exact:true})});
  await expect(row).toContainText('Revisión 1');
  await page.getByRole('button',{name:'Ver historial de '+title,exact:true}).click();
  const history=page.getByRole('region',{name:'Historial del envío'});
  await expect(history.locator('li')).toHaveCount(1);
  await expect(history).toContainText(actor.name);
  hold=true;
  const patched=page.waitForResponse(response=>new URL(response.url()).pathname===base+'/'+shipment&&response.request().method()==='PATCH');
  await page.getByRole('combobox',{name:'Cambiar estado de '+title,exact:true}).selectOption('in_progress');
  expect((await patched).status()).toBe(200);
  await expect.poll(()=>heldReads.size).toBe(2);
  await expect(page.getByText('Cargando envíos…',{exact:true})).toBeVisible();
  await expect(page.getByRole('combobox',{name:'Cambiar estado de '+title,exact:true})).toHaveCount(0);
  await expect(page.getByRole('region',{name:'Indicadores de envíos'}).getByText('—',{exact:true})).toHaveCount(4);
  await expect(history).toContainText('Cargando historial…');
  await expect(history.locator('li')).toHaveCount(0);
  const committed=await snapshot();
  expect(committed.operation).toEqual([{revision:2,status:'in_progress',amount_cents:4250}]);
  expect(committed.history).toEqual([
   {revision:1,actor_id:actor.id,actor_name:actor.name,previous_status:null,status:'pending'},
   {revision:2,actor_id:actor.id,actor_name:actor.name,previous_status:'pending',status:'in_progress'},
  ]);
  expect(committed.events.map(event=>event.data.revision)).toEqual([1,2]);
  expect(committed.events.every(event=>event.organization_id===org&&event.data.id===shipment)).toBe(true);
  expect(writes).toEqual([
   {method:'POST',body:{title,amount_cents:4250}},
   {method:'PATCH',body:{status:'in_progress',expected_revision:1}},
  ]);
  hold=false;release();
  await expect(row).toContainText('Revisión 2');
  await expect(history.locator('li')).toHaveCount(2);
  await expect(history).toContainText('Pendiente → En tránsito');
  await page.getByRole('button',{name:'Cerrar historial',exact:true}).click();
  await expect(history).toHaveCount(0);
  heldReads.clear();held=new Promise(resolve=>{release=resolve;});hold=true;
  await page.getByRole('button',{name:'Ver historial de '+title,exact:true}).click();
  await expect.poll(()=>heldReads.size).toBe(1);
  await expect(history).toContainText('Cargando historial…');
  await expect(history.locator('li')).toHaveCount(0);
  hold=false;release();
  await expect(history.locator('li')).toHaveCount(2);
  await expect(history).toContainText('Pendiente → En tránsito');
  expect(await snapshot()).toEqual(committed);
  expect(writes).toHaveLength(2); // Reopening is read-only.
  // Real stale revision: HTTP 409 must not append another history entry or event.
  const stale=await page.evaluate(async path=>{
   const response=await fetch(path,{method:'PATCH',headers:{'Content-Type':'application/json','X-Nexus-Workspace':'1'},
    body:JSON.stringify({status:'completed',expected_revision:1})});
   return response.status;
  },base+'/'+shipment);
  expect(stale).toBe(409);
  expect(await snapshot()).toEqual(committed);
  for(const suffix of ['', '/'+shipment+'/history']){
   const status=await page.evaluate(async path=>(await fetch(path)).status,
    '/workspace-api/organizations/'+otherOrg+'/shipments'+suffix);
   expect(status).toBe(403);
  }
  expect(await snapshot()).toEqual(committed);
 }finally{
  hold=false;release();page.off('request',track);await page.unroute(pattern,intercept);
  // Resolve by our unique title even if an assertion failed before reading the POST response.
  const own=(await pool.query('SELECT id FROM operations WHERE organization_id=$1 AND title=$2',[org,title])).rows;
  for(const {id} of own){
   await pool.query("DELETE FROM outbox WHERE organization_id=$1 AND event->'data'->>'id'=$2",[org,id]);
   await pool.query('DELETE FROM workspace_history WHERE organization_id=$1 AND operation_id=$2',[org,id]);
   await pool.query('DELETE FROM operations WHERE organization_id=$1 AND id=$2',[org,id]);
  }
 }
}

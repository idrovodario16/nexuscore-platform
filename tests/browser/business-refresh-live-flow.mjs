import {expect} from '@playwright/test';
import {randomUUID} from 'node:crypto';

export async function verifyConfirmedReceiptRefresh({page,pool,org}){
 const product=randomUUID(),sku=('REF-'+product.slice(0,8)).toUpperCase();
 const pattern='**/workspace-api/organizations/'+org+'/business';
 let blockReads=true,posts=0;
 const track=request=>{
  if(request.method()==='POST'&&new URL(request.url()).pathname==='/workspace-api/organizations/'+org+'/business/receipts')posts++;
 };
 const intercept=route=>blockReads&&route.request().method()==='GET'
  ?route.fulfill({status:500,json:{message:'fixture downstream read failure'}}):route.continue();
 try {
  await pool.query(`INSERT INTO business_products(organization_id,id,sku,name,price_cents)
   VALUES($1,$2,$3,'Producto de recarga ficticio',100)`,[org,product,sku]);
  await page.reload();
  await page.getByRole('button',{name:'Inventario',exact:true}).click();
  await page.getByRole('combobox',{name:'Producto',exact:true}).selectOption(product);
  await page.getByLabel('Unidades recibidas',{exact:true}).fill('3');
  await page.getByLabel('Proveedor o referencia',{exact:true}).fill('Entrada confirmada de prueba');
  // Only the read response is simulated; the POST reaches NestJS/PostgreSQL under RLS.
  await page.route(pattern,intercept);page.on('request',track);
  const written=page.waitForResponse(r=>r.request().method()==='POST'&&new URL(r.url()).pathname.endsWith('/business/receipts'));
  await page.getByRole('button',{name:'Registrar entrada',exact:true}).click();
  expect((await written).status()).toBe(201);
  await expect(page.getByRole('status')).toHaveText('Entrada registrada. Se actualizó el stock.');
  await expect(page.getByRole('alert')).toContainText('La operación se guardó');
  await expect(page.getByRole('button',{name:'Registrar entrada',exact:true})).toHaveCount(0);
  const stock=async()=>(await pool.query('SELECT stock FROM business_products WHERE organization_id=$1 AND id=$2',[org,product])).rows[0].stock;
  const movements=async()=>Number((await pool.query('SELECT count(*) FROM business_stock_movements WHERE organization_id=$1 AND product_id=$2',[org,product])).rows[0].count);
  expect(await stock()).toBe(3);expect(await movements()).toBe(1);
  blockReads=false;
  await page.getByRole('button',{name:'Recargar datos',exact:true}).click();
  const row=page.getByRole('row').filter({has:page.getByRole('cell',{name:sku,exact:true})});
  await expect(row.getByRole('cell',{name:'3',exact:true})).toBeVisible();
  expect(posts).toBe(1);expect(await stock()).toBe(3);expect(await movements()).toBe(1);
 } finally {
  page.off('request',track);await page.unroute(pattern,intercept);
  await pool.query('DELETE FROM business_stock_movements WHERE organization_id=$1 AND product_id=$2',[org,product]);
  await pool.query('DELETE FROM business_products WHERE organization_id=$1 AND id=$2',[org,product]);
 }
}

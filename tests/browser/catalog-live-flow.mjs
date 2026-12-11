import {expect} from '@playwright/test';
import {randomUUID} from 'node:crypto';

// Called from the existing real-backend scenario to reuse its isolated server.
export async function verifyCatalogAttribution({page,pool,orgA,orgB,admin,outsider}){
 const suffix=randomUUID().slice(0,8),sku=('AUD-'+suffix).toUpperCase(),customerName='Cliente de alta '+suffix;
 try {
  await page.getByRole('button',{name:'Inventario',exact:true}).click();
  await page.getByLabel('Código SKU',{exact:true}).fill(sku);
  await page.getByLabel('Nombre del producto',{exact:true}).fill('Producto de alta '+suffix);
  await page.getByLabel('Precio de venta USD',{exact:true}).fill('1.25');
  const productResponse=page.waitForResponse(r=>r.request().method()==='POST'&&new URL(r.url()).pathname.endsWith('/business/products'));
  await page.getByRole('button',{name:'Guardar producto',exact:true}).click();
  const response=await productResponse;expect(response.status()).toBe(201);
  const {id:productId}=await response.json();
  const productRow=page.getByRole('row').filter({has:page.getByRole('cell',{name:sku,exact:true})});
  await expect(productRow.getByText('Alta: '+admin.name,{exact:true})).toBeVisible();
  const {rows:[product]}=await pool.query('SELECT created_by,created_by_name,created_at FROM business_products WHERE organization_id=$1 AND id=$2',[orgA,productId]);
  expect(product.created_by).toBe(admin.id);expect(product.created_by_name).toBe(admin.name);
  expect(new Date(await productRow.locator('time').getAttribute('datetime')).getTime()).toBe(product.created_at.getTime());

  await page.getByRole('button',{name:'Clientes',exact:true}).click();
  await page.getByLabel('Nombre o razón social',{exact:true}).fill(customerName);
  const customerResponse=page.waitForResponse(r=>r.request().method()==='POST'&&new URL(r.url()).pathname.endsWith('/business/customers'));
  await page.getByRole('button',{name:'Guardar cliente',exact:true}).click();
  const saved=await customerResponse;expect(saved.status()).toBe(201);
  const {id:customerId}=await saved.json();
  const customerRow=page.getByRole('row').filter({hasText:customerName});
  await expect(customerRow.getByText('Alta: '+admin.name,{exact:true})).toBeVisible();
  const {rows:[customer]}=await pool.query('SELECT created_by,created_by_name,created_at FROM business_customers WHERE organization_id=$1 AND id=$2',[orgA,customerId]);
  expect(customer.created_by).toBe(admin.id);expect(customer.created_by_name).toBe(admin.name);
  expect(new Date(await customerRow.locator('time').getAttribute('datetime')).getTime()).toBe(customer.created_at.getTime());

  const renamed='Nombre actualizado '+suffix;
  await pool.query('UPDATE workspace_users SET name=$2 WHERE id=$1',[admin.id,renamed]);
  await page.reload();
  await expect(page.locator('.nx-company')).toContainText(renamed);
  await page.getByRole('button',{name:'Inventario',exact:true}).click();
  await expect(productRow.getByText('Alta: '+admin.name,{exact:true})).toBeVisible();
  await page.getByRole('button',{name:'Clientes',exact:true}).click();
  await expect(customerRow.getByText('Alta: '+admin.name,{exact:true})).toBeVisible();

  // Same entity UUIDs in B must show only B's stored attribution.
  await pool.query(`INSERT INTO business_products(organization_id,id,sku,name,price_cents,created_by,created_by_name,created_at)
   VALUES($1,$2,$3,'Producto de otra empresa',200,$4,$5,now())`,[orgB,productId,'OTHER-'+suffix,outsider.id,outsider.name]);
  await pool.query(`INSERT INTO business_customers(organization_id,id,name,contact,created_by,created_by_name,created_at)
   VALUES($1,$2,'Cliente de otra empresa','',$3,$4,now())`,[orgB,customerId,outsider.id,outsider.name]);
  await page.getByRole('combobox',{name:'Empresa',exact:true}).selectOption(orgB);
  await page.getByRole('button',{name:'Inventario',exact:true}).click();
  await expect(page.getByText('Alta: '+outsider.name,{exact:true})).toBeVisible();
  await expect(page.getByText('Alta: '+admin.name,{exact:true})).toHaveCount(0);
  await expect(page.getByRole('cell',{name:sku,exact:true})).toHaveCount(0);
  await page.getByRole('button',{name:'Clientes',exact:true}).click();
  await expect(page.getByText('Alta: '+outsider.name,{exact:true})).toBeVisible();
  await expect(customerRow).toHaveCount(0);
 } finally {
  // Both organizations and all these records are this scenario's own fixtures.
  await pool.query('DELETE FROM business_products WHERE organization_id IN ($1,$2)',[orgA,orgB]);
  await pool.query('DELETE FROM business_customers WHERE organization_id IN ($1,$2)',[orgA,orgB]);
  await pool.query('UPDATE workspace_users SET name=$2 WHERE id=$1',[admin.id,admin.name]);
 }
 await page.reload();
 await expect(page.getByRole('combobox',{name:'Empresa',exact:true})).toHaveValue(orgA);
}

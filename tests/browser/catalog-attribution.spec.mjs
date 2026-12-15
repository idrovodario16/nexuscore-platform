import {test,expect} from '@playwright/test';

test.use({timezoneId:'America/Guayaquil'});
const orgA='11111111-1111-4111-8111-111111111111',orgB='22222222-2222-4222-8222-222222222222';
const at='2026-12-11T14:00:00.000Z';
const author='Autora original <catálogo>';
const attribution={created_by:'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',created_by_name:author,created_at:at};
const empty=()=>({products:[],customers:[],sales:[],movements:[],sales_count:0,collected_cents:0,receivable_cents:0});

async function backend(page,read,write){
 await page.route('**/workspace-api/**',route=>{
  const request=route.request(),url=new URL(request.url());
  if(url.pathname==='/workspace-api/session')return route.fulfill({json:{
   user:{id:attribution.created_by,name:'Nombre actual de la cuenta'},
   organizations:[{id:orgA,name:'Empresa A',role:'operator'},{id:orgB,name:'Empresa B',role:'operator'}],
  }});
  const org=url.pathname.includes(orgB)?orgB:orgA;
  if(request.method()==='GET'&&url.pathname.endsWith('/business'))return read(route,org);
  if(request.method()==='POST'&&write)return write(route,url.pathname);
  throw new Error('Unexpected fixture request: '+url.pathname);
 });
 await page.goto('/?workspace=1');
 await expect(page.getByRole('combobox',{name:'Empresa',exact:true})).toBeVisible();
}

test('catalog shows original creator and local date, with honest fallback for unknown history',async({page},info)=>{
 const data=empty();
 data.products=[
  {id:'p1',sku:'KNOWN',name:'Producto conocido',price_cents:100,stock:2,...attribution},
  {id:'p2',sku:'LEGACY',name:'Producto anterior',price_cents:100,stock:0,created_by:null,created_by_name:null,created_at:null},
  {id:'p3',sku:'INVALID',name:'Fecha inválida',price_cents:100,stock:0,...attribution,created_at:'not-a-date'},
 ];
 data.customers=[{id:'c1',name:'Cliente conocido',contact:'Referencia A',...attribution},{id:'c2',name:'Cliente anterior',contact:''}];
 await backend(page,route=>route.fulfill({json:data}));
 await page.getByRole('button',{name:'Inventario',exact:true}).click();
 const product=page.getByRole('row').filter({has:page.getByRole('cell',{name:'KNOWN',exact:true})});
 await expect(product.getByText('Alta: '+author,{exact:true})).toBeVisible();
 await expect(product.locator('time')).toHaveAttribute('datetime',at);
 await expect(product.locator('time')).toContainText('9:00');
 await expect(page.getByText('Alta sin registro',{exact:true})).toHaveCount(2);
 await expect(page.getByText('Invalid Date',{exact:true})).toHaveCount(0);
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth)).toBe(true);
 await product.scrollIntoViewIfNeeded();
 await page.screenshot({path:info.outputPath('catalog-creation.png')});
 await page.getByRole('button',{name:'Clientes',exact:true}).click();
 const customer=page.getByRole('row').filter({hasText:'Cliente conocido'});
 await expect(customer.getByText('Alta: '+author,{exact:true})).toBeVisible();
 await expect(customer.locator('time')).toHaveAttribute('datetime',at);
 await expect(page.getByText('Alta sin registro',{exact:true})).toHaveCount(1);
});

test('company switch hides previous attribution while loading or failing, then shows only the new company',async({page})=>{
 const a=empty(),b=empty();
 a.products=[{id:'shared',sku:'A',name:'Producto A',price_cents:100,stock:1,...attribution}];
 b.products=[{id:'shared',sku:'B',name:'Producto B',price_cents:200,stock:1,...attribution,created_by_name:'Actor B'}];
 let release,failB=true;
 const pending=new Promise(resolve=>{release=resolve;});
 await backend(page,async(route,org)=>{
  if(org===orgA)return route.fulfill({json:a});
  await pending;
  if(failB)return route.fulfill({status:500,json:{message:'fixture error'}});
  return route.fulfill({json:b});
 });
 try {
  await page.getByRole('button',{name:'Inventario',exact:true}).click();
  await expect(page.getByText('Alta: '+author,{exact:true})).toBeVisible();
  await page.getByRole('combobox',{name:'Empresa',exact:true}).selectOption(orgB);
  await page.getByRole('button',{name:'Inventario',exact:true}).click();
  await expect(page.getByText('Alta: '+author,{exact:true})).toHaveCount(0);
  await expect(page.getByRole('status')).toHaveText('Cargando datos de la empresa…');
  release();
  await expect(page.getByRole('alert')).toContainText('No se pudo conectar');
  await expect(page.getByText('Alta: '+author,{exact:true})).toHaveCount(0);
  failB=false;
  await page.getByRole('button',{name:'Recargar datos',exact:true}).click();
  await expect(page.getByText('Alta: Actor B',{exact:true})).toBeVisible();
  await expect(page.getByRole('cell',{name:'A',exact:true})).toHaveCount(0);
 } finally {release();}
});

test('catalog creation displays server attribution without submitting creator fields',async({page})=>{
 const data=empty(),writes=[];
 await backend(page,route=>route.fulfill({json:data}),(route,path)=>{
  const body=route.request().postDataJSON();writes.push({path,body});
  if(path.endsWith('/products'))data.products.push({id:'new-product',...body,stock:0,...attribution});
  else if(path.endsWith('/customers'))data.customers.push({id:'new-customer',...body,...attribution});
  else throw new Error('Unexpected creation endpoint');
  return route.fulfill({status:201,json:{id:path.endsWith('/products')?'new-product':'new-customer'}});
 });
 await page.getByRole('button',{name:'Inventario',exact:true}).click();
 await page.getByLabel('Código SKU',{exact:true}).fill('NEW');
 await page.getByLabel('Nombre del producto',{exact:true}).fill('Nuevo producto');
 await page.getByLabel('Precio de venta USD',{exact:true}).fill('1.25');
 await page.getByRole('button',{name:'Guardar producto',exact:true}).click();
 await expect(page.getByText('Alta: '+author,{exact:true})).toBeVisible();
 await page.getByRole('button',{name:'Clientes',exact:true}).click();
 await page.getByLabel('Nombre o razón social',{exact:true}).fill('Nuevo cliente');
 await page.getByRole('button',{name:'Guardar cliente',exact:true}).click();
 await expect(page.getByText('Alta: '+author,{exact:true})).toBeVisible();
 expect(writes).toEqual([
  {path:'/workspace-api/organizations/'+orgA+'/business/products',body:{sku:'NEW',name:'Nuevo producto',price_cents:125}},
  {path:'/workspace-api/organizations/'+orgA+'/business/customers',body:{name:'Nuevo cliente',contact:''}},
 ]);
});

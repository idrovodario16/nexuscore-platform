import {test,expect} from '@playwright/test';

const org='11111111-1111-4111-8111-111111111111';
const product='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',customer='bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const receiptNotice='Entrada registrada. Se actualizó el stock.';
const refreshMessage='La operación se guardó, pero no se pudo actualizar el listado. Usa «Recargar datos» para consultar el estado actual.';

async function backend(page,readFailure='server'){
 const state={posts:[],saved:false,failRead:true,writeStatus:201,data:{
  products:[{id:product,sku:'REFRESH',name:'Producto ficticio',price_cents:100,stock:10}],
  customers:[{id:customer,name:'Cliente ficticio',contact:''}],sales:[],movements:[],sales_count:0,collected_cents:0,receivable_cents:0,
 }};
 await page.route('**/workspace-api/**',route=>{
  const request=route.request(),path=new URL(request.url()).pathname;
  if(path==='/workspace-api/session')return route.fulfill({json:{user:{id:'fixture-user',name:'Operación ficticia'},organizations:[{id:org,name:'Empresa ficticia',role:'operator'}]}});
  if(request.method()==='GET'&&path.endsWith('/business')){
   if(state.saved&&state.failRead)return readFailure==='network'?route.abort('failed'):route.fulfill({status:500,json:{message:'fictional-internal-read-error'}});
   return route.fulfill({json:state.data});
  }
  if(request.method()==='POST'){
   const body=request.postDataJSON();state.posts.push({path,body});
   if(state.writeStatus!==201)return route.fulfill({status:state.writeStatus,json:{message:'Solicitud comercial rechazada.'}});
   if(path.endsWith('/receipts'))state.data.products[0].stock+=body.quantity;
   else if(path.endsWith('/sales')){
    state.data.products[0].stock-=body.items[0].quantity;
    state.data.sales.push({id:body.id,shipment_id:body.id,customer:'Cliente ficticio',items:[{quantity:body.items[0].quantity,product:'Producto ficticio'}],
     total_cents:100*body.items[0].quantity,created_at:'2026-12-14T12:00:00Z',paid_at:null,cancelled_at:null,shipment_status:'pending'});
   } else throw new Error('Unexpected mutation endpoint: '+path);
   state.saved=true;
   return route.fulfill({status:201,json:path.endsWith('/sales')?{id:body.id,shipment_id:body.id}:{stock:state.data.products[0].stock}});
  }
  throw new Error('Unexpected fixture request: '+path);
 });
 await page.goto('/?workspace=1');
 await expect(page.getByRole('combobox',{name:'Empresa',exact:true})).toBeVisible();
 return state;
}

async function prepareReceipt(page){
 await page.getByRole('button',{name:'Inventario',exact:true}).click();
 await page.getByRole('combobox',{name:'Producto',exact:true}).selectOption(product);
 await page.getByLabel('Unidades recibidas',{exact:true}).fill('3');
 await page.getByLabel('Proveedor o referencia',{exact:true}).fill('Entrada ficticia');
}

for(const failure of ['server','network']){
 test('confirmed receipt survives '+failure+' refresh failure and retry only reads',async({page})=>{
  const state=await backend(page,failure);
  await prepareReceipt(page);
  await page.getByRole('button',{name:'Registrar entrada',exact:true}).click();
  await expect(page.getByRole('status')).toHaveText(receiptNotice);
  await expect(page.getByRole('alert')).toContainText(refreshMessage);
  await expect(page.getByRole('button',{name:'Registrar entrada',exact:true})).toHaveCount(0);
  expect(state.posts).toHaveLength(1);expect(state.data.products[0].stock).toBe(13);
  state.failRead=false;
  await page.getByRole('button',{name:'Recargar datos',exact:true}).click();
  const row=page.getByRole('row').filter({has:page.getByRole('cell',{name:'REFRESH',exact:true})});
  await expect(row.getByRole('cell',{name:'13',exact:true})).toBeVisible();
  await expect(page.getByLabel('Unidades recibidas',{exact:true})).toHaveValue('');
  await expect(page.getByRole('status')).toHaveText(receiptNotice);
  expect(state.posts).toHaveLength(1);
 });
}

test('unconfirmed mutations retain the form without claiming success',async({page})=>{
 const state=await backend(page);state.writeStatus=500;
 await prepareReceipt(page);
 await page.getByRole('button',{name:'Registrar entrada',exact:true}).click();
 await expect(page.getByRole('alert')).toContainText('No se pudo conectar');
 await expect(page.getByText(receiptNotice,{exact:true})).toHaveCount(0);
 await expect(page.getByLabel('Unidades recibidas',{exact:true})).toHaveValue('3');
 state.writeStatus=409;
 await page.getByRole('button',{name:'Registrar entrada',exact:true}).click();
 await expect(page.getByRole('alert')).toContainText('Solicitud comercial rechazada.');
 await expect(page.getByText(receiptNotice,{exact:true})).toHaveCount(0);
 expect(state.data.products[0].stock).toBe(10);
});

test('confirmed sale clears its retry identity even if refreshing fails',async({page})=>{
 const state=await backend(page);
 await page.getByRole('button',{name:'Ventas y cobros',exact:true}).click();
 await page.getByRole('combobox',{name:'Cliente',exact:true}).selectOption(customer);
 await page.getByRole('combobox',{name:'Producto 1',exact:true}).selectOption(product);
 await page.getByLabel('Cantidad 1',{exact:true}).fill('3');
 await page.getByRole('button',{name:'Confirmar venta',exact:true}).click();
 await expect(page.getByRole('alert')).toContainText(refreshMessage);
 await expect(page.getByRole('status')).toContainText('Venta registrada.');
 const first=state.posts[0].body.id;
 state.failRead=false;
 await page.getByRole('button',{name:'Recargar datos',exact:true}).click();
 await expect(page.getByRole('combobox',{name:'Cliente',exact:true})).toHaveValue('');
 await expect(page.getByLabel('Cantidad 1',{exact:true})).toHaveValue('1');
 await page.getByRole('combobox',{name:'Cliente',exact:true}).selectOption(customer);
 await page.getByRole('combobox',{name:'Producto 1',exact:true}).selectOption(product);
 await page.getByRole('button',{name:'Confirmar venta',exact:true}).click();
 await expect(page.getByRole('status')).toContainText('Venta registrada.');
 expect(state.posts).toHaveLength(2);
 expect(state.posts[1].body.id).not.toBe(first);
});

import {test,expect} from '@playwright/test';

const org='11111111-1111-4111-8111-111111111111';
const business={products:[],customers:[],sales:[],movements:[],sales_count:0,collected_cents:0,receivable_cents:0};

async function backend(page,logout){
 const calls=[];
 await page.route('**/workspace-api/**',async route=>{
  const request=route.request(),path=new URL(request.url()).pathname;
  if(path==='/workspace-api/session')return route.fulfill({json:{
   user:{id:'fixture-user',name:'Cuenta ficticia'},organizations:[{id:org,name:'Empresa ficticia',role:'operator'}],
  }});
  if(path.endsWith('/business'))return route.fulfill({json:business});
  if(path.startsWith('/workspace-api/session/logout')){
   calls.push({path,method:request.method(),marker:request.headers()['x-nexus-workspace'],body:request.postData()});
   return logout(route);
  }
  throw new Error('Unexpected fixture request: '+path);
 });
 await page.goto('/?workspace=1');
 await expect(page.getByRole('group',{name:'Sesiones de tu cuenta'})).toBeVisible();
 return calls;
}

const all=page=>page.getByRole('button',{name:'Cerrar todas las sesiones',exact:true});
const current=page=>page.getByRole('button',{name:'Cerrar sesión',exact:true});
const login=page=>page.getByRole('heading',{name:'Inicia sesión',exact:true});

test('cancelling confirmation preserves the session and sends no revocation',async({page},info)=>{
 const calls=await backend(page,()=>{throw new Error('Cancelled action must not reach the API');});
 page.once('dialog',async dialog=>{
  expect(dialog.message()).toContain('incluida esta');
  await dialog.dismiss();
 });
 await all(page).click();
 await expect(all(page)).toBeEnabled();
 await expect(current(page)).toBeEnabled();
 expect(calls).toEqual([]);
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth)).toBe(true);
 await page.screenshot({path:info.outputPath('session-controls.png')});
});

test('confirmed revocation disables both actions until success and returns to login',async({page})=>{
 let release;
 const pending=new Promise(resolve=>{release=resolve;});
 const calls=await backend(page,async route=>{await pending;return route.fulfill({status:204});});
 try {
  page.once('dialog',dialog=>dialog.accept());
  await all(page).click();
  await expect(all(page)).toBeDisabled();
  await expect(current(page)).toBeDisabled();
  await expect(login(page)).toHaveCount(0);
  expect(calls).toEqual([{path:'/workspace-api/session/logout-all',method:'POST',marker:'1',body:null}]);
  release();
  await expect(login(page)).toBeVisible();
  await expect(page.getByRole('status')).toHaveText('Se cerraron todas las sesiones de tu cuenta.');
  await expect(page.getByRole('combobox',{name:'Empresa',exact:true})).toHaveCount(0);
 } finally {release();}
});

test('network, server and permission failures keep the session visible and allow retry',async({page})=>{
 let attempt=0;
 const calls=await backend(page,route=>{
  attempt++;
  return attempt===1?route.abort('failed'):
   attempt===2?route.fulfill({status:500,json:{message:'fictional-internal-detail'}}):
   attempt===3?route.fulfill({status:403,json:{message:'Solicitud denegada de prueba.'}}):route.fulfill({status:204});
 });
 for(const message of ['No se pudo conectar con NexusCore. Intenta nuevamente.','No se pudo conectar con NexusCore. Intenta nuevamente.','Solicitud denegada de prueba.']){
  page.once('dialog',dialog=>dialog.accept());
  await all(page).click();
  await expect(page.getByRole('alert')).toHaveText(message);
  await expect(all(page)).toBeEnabled();
  await expect(login(page)).toHaveCount(0);
  await expect(page.getByText('Se cerraron todas las sesiones de tu cuenta.')).toHaveCount(0);
 }
 page.once('dialog',dialog=>dialog.accept());
 await all(page).click();
 await expect(login(page)).toBeVisible();
 await expect(page.getByRole('alert')).toHaveCount(0);
 expect(calls).toHaveLength(4);
});

test('expired session returns to login without claiming successful revocation',async({page})=>{
 await backend(page,route=>route.fulfill({status:401,json:{message:'Sesión inválida.'}}));
 page.once('dialog',dialog=>dialog.accept());
 await all(page).click();
 await expect(login(page)).toBeVisible();
 await expect(page.getByRole('alert')).toHaveText('Tu sesión expiró. Inicia sesión para continuar.');
 await expect(page.getByText('Se cerraron todas las sesiones de tu cuenta.')).toHaveCount(0);
});

test('normal logout keeps its original endpoint and needs no confirmation',async({page})=>{
 const calls=await backend(page,route=>route.fulfill({status:204}));
 let dialogs=0;
 page.on('dialog',async dialog=>{dialogs++;await dialog.dismiss();});
 await current(page).click();
 await expect(login(page)).toBeVisible();
 expect(dialogs).toBe(0);
 expect(calls).toEqual([{path:'/workspace-api/session/logout',method:'POST',marker:'1',body:null}]);
});

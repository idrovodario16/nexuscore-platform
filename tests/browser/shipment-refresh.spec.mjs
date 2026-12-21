import {test,expect} from '@playwright/test';

const org='11111111-1111-4111-8111-111111111111';
const id='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const title='Envío ficticio de prueba';

async function backend(page,{conflict=false,failReads=false}={}){
 let release;
 const held=new Promise(resolve=>{release=resolve;});
 const state={revision:1,waiting:0,patches:[],failReads,release};
 await page.route('**/workspace-api/**',async route=>{
  const req=route.request(),path=new URL(req.url()).pathname;
  if(path==='/workspace-api/session')return route.fulfill({json:{user:{id:'fixture-user',name:'Cuenta ficticia'},
   organizations:[{id:org,name:'Empresa ficticia',role:'supervisor'}]}});
  if(path.endsWith('/business'))return route.fulfill({json:{products:[],customers:[],sales:[],movements:[],sales_count:0,collected_cents:0,receivable_cents:0}});
  if(req.method()==='PATCH'){
   state.patches.push(req.postDataJSON());state.revision=2;
   return route.fulfill({status:conflict?409:200,json:conflict?{message:'Revisión desactualizada.'}:{id,revision:2,status:'in_progress'}});
  }
  if(path.includes('/shipments')){
   if(state.revision===2){
    state.waiting++;await held;
    if(state.failReads)return route.fulfill({status:500,json:{message:'fictional-private-read-error'}}).catch(()=>{});
   }
   const json=path.endsWith('/history') ? [{revision:state.revision,previous_status:state.revision===1?null:'pending',
    status:state.revision===1?'pending':'in_progress',actor_name:state.revision===1?'Actor anterior':'Actor actualizado',occurred_at:'2026-12-17T12:00:00Z'}] :
    {items:[{id,title,revision:state.revision,status:state.revision===1?'pending':'in_progress'}],
     total:1,open:1,completed:0,completion:0,page_size:25};
   return route.fulfill({json}).catch(()=>{});
  }
  throw new Error('Unexpected request: '+req.method()+' '+path);
 });
 await page.goto('/?workspace=1');
 await page.getByRole('button',{name:'Despachos',exact:true}).click();
 await expect(page.getByRole('cell').filter({has:page.getByText(title,{exact:true})})).toBeVisible();
 await page.getByRole('button',{name:'Ver historial de '+title,exact:true}).click();
 await expect(page.getByRole('region',{name:'Historial del envío'})).toContainText('Actor anterior');
 return state;
}

async function change(page,state){
 await page.getByRole('combobox',{name:'Cambiar estado de '+title,exact:true}).selectOption('in_progress');
 await expect.poll(()=>state.waiting).toBeGreaterThanOrEqual(2);
}

async function expectLoading(page){
 await expect(page.getByText('Cargando envíos…',{exact:true})).toBeVisible();
 await expect(page.getByRole('combobox',{name:'Cambiar estado de '+title,exact:true})).toHaveCount(0);
 await expect(page.getByRole('region',{name:'Indicadores de envíos'}).getByText('—',{exact:true})).toHaveCount(4);
 const history=page.getByRole('region',{name:'Historial del envío'});
 await expect(history).toContainText('Cargando historial…');
 await expect(history).not.toContainText('Actor anterior');
}

for(const conflict of [false,true]){
 test((conflict?'revision conflict':'confirmed status change')+' hides previous list, actions and history until refreshed',async({page})=>{
  const state=await backend(page,{conflict});
  try{
   await change(page,state);
   await expectLoading(page);
   if(conflict){
    await expect(page.getByRole('alert')).toContainText('Revisión desactualizada.');
    await expect(page.getByText('Estado actualizado.',{exact:true})).toHaveCount(0);
   }else await expect(page.getByText('Estado actualizado.',{exact:true})).toBeVisible();
   state.release();
   await expect(page.getByText('Revisión 2',{exact:true})).toBeVisible();
   await expect(page.getByRole('region',{name:'Historial del envío'})).toContainText('Actor actualizado');
   expect(state.patches).toEqual([{status:'in_progress',expected_revision:1}]);
  }finally{state.release();}
 });
}

test('failed refresh removes previous data and retry reads without repeating the mutation',async({page})=>{
 const state=await backend(page,{failReads:true});
 try{
  await change(page,state);
  await expectLoading(page);
  state.release();
  await expect(page.getByRole('alert')).toContainText('No se pudo conectar con NexusCore.');
  await expect(page.getByText('Revisión 1',{exact:true})).toHaveCount(0);
  await expect(page.getByRole('region',{name:'Historial del envío'})).not.toContainText('Actor anterior');
  state.failReads=false;
  await page.getByRole('button',{name:'Recargar datos',exact:true}).click();
  await expect(page.getByText('Revisión 2',{exact:true})).toBeVisible();
  await expect(page.getByRole('region',{name:'Historial del envío'})).toContainText('Actor actualizado');
  expect(state.patches).toHaveLength(1);
 }finally{state.release();}
});

for(const failReads of [false,true]){
 test('reopening history hides its previous response until '+(failReads?'failure and read retry':'a fresh read'),async({page})=>{
  const state=await backend(page,{failReads});
  const history=page.getByRole('region',{name:'Historial del envío'});
  try{
   await page.getByRole('button',{name:'Cerrar historial',exact:true}).click();
   await expect(history).toHaveCount(0);
   state.revision=2; // Another actor changed the shipment while the panel was closed.
   await page.getByRole('button',{name:'Ver historial de '+title,exact:true}).click();
   await expect.poll(()=>state.waiting).toBeGreaterThanOrEqual(1);
   await expect(history).toContainText('Cargando historial…');
   await expect(history).not.toContainText('Actor anterior');
   state.release();
   if(failReads){
    await expect(page.getByRole('alert')).toContainText('No se pudo conectar con NexusCore.');
    await expect(history).not.toContainText('Actor anterior');
    state.failReads=false;
    await page.getByRole('button',{name:'Recargar datos',exact:true}).click();
   }
   await expect(history).toContainText('Actor actualizado');
   expect(state.patches).toHaveLength(0);
  }finally{state.release();}
 });
}

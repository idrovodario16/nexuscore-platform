import {test,expect} from '@playwright/test';

const orgA='11111111-1111-4111-8111-111111111111',orgB='22222222-2222-4222-8222-222222222222';
const users=Array.from({length:28},(_,index)=>({id:String(index),name:index<26?'Equipo buscado '+index:'Otra persona '+index,email:`persona${index}@example.test`,role:'operator'}));
const empty={products:[],customers:[],sales:[],movements:[],sales_count:0,collected_cents:0,receivable_cents:0};
const panel=page=>page.getByRole('region',{name:'Usuarios de la empresa'});
const search=page=>panel(page).getByRole('searchbox',{name:'Buscar usuarios',exact:true});
const button=(page,name)=>panel(page).getByRole('button',{name,exact:true});
const rows=page=>panel(page).locator('tbody tr');

function answer(route,items,url){
 const term=url.searchParams.get('search')??'',offset=Number(url.searchParams.get('offset'));
 const matches=items.filter(user=>(user.name+' '+user.email).toLowerCase().includes(term.toLowerCase()));
 return route.fulfill({json:{items:matches.slice(offset,offset+25),total:matches.length,page_size:25}});
}

async function backend(page,members){
 await page.route('**/workspace-api/**',route=>{
  const url=new URL(route.request().url());
  if(url.pathname==='/workspace-api/session')return route.fulfill({json:{
   user:{id:'fixture-admin',name:'Administración ficticia'},
   organizations:[{id:orgA,name:'Empresa A',role:'admin'},{id:orgB,name:'Empresa B',role:'admin'}],
  }});
  if(url.pathname.endsWith('/business'))return route.fulfill({json:empty});
  if(url.pathname.endsWith('/members'))return members(route,url);
  throw new Error('Unexpected fixture request: '+url.pathname);
 });
 await page.goto('/?workspace=1');
 await page.getByRole('button',{name:'Usuarios',exact:true}).click();
 await expect(rows(page)).toHaveCount(25);
}

test('search resets pagination, preserves its term across pages and can be cleared',async({page},info)=>{
 await backend(page,(route,url)=>answer(route,users,url));
 await button(page,'Siguiente').click();
 await expect(rows(page)).toHaveCount(3);
 await search(page).fill('  Equipo  ');
 await button(page,'Buscar').click();
 await expect(panel(page).getByRole('status')).toHaveText('Mostrando 1–25 de 26 usuarios');
 await expect(rows(page)).toHaveCount(25);
 await expect(button(page,'Anterior')).toBeDisabled();
 await button(page,'Siguiente').click();
 await expect(panel(page).getByRole('status')).toHaveText('Mostrando 26–26 de 26 usuarios');
 await expect(rows(page)).toHaveCount(1);
 await button(page,'Limpiar búsqueda').click();
 await expect(search(page)).toHaveValue('');
 await expect(panel(page).getByRole('status')).toHaveText('Mostrando 1–25 de 28 usuarios');
 await expect(button(page,'Limpiar búsqueda')).toBeDisabled();
 await search(page).fill('registro-ausente');
 await button(page,'Buscar').click();
 await expect(panel(page).getByRole('status')).toHaveText('No se encontraron usuarios para esta búsqueda.');
 await expect(rows(page)).toHaveCount(0);
 await expect(search(page)).toHaveAttribute('maxlength','120');
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth)).toBe(true);
 await panel(page).screenshot({path:info.outputPath('member-search.png')});
});

test('search errors hide prior rows and retry or repeat search reads fresh results',async({page})=>{
 let fail=true,name='Fallo recuperado';
 await backend(page,(route,url)=>{
  if(url.searchParams.get('search')==='fallo')return fail?route.fulfill({status:500,json:{message:'fixture error'}}):
   answer(route,[{id:'fresh',name,email:'fresh@example.test',role:'operator'}],url);
  return answer(route,users,url);
 });
 await search(page).fill('fallo');
 await button(page,'Buscar').click();
 await expect(panel(page).getByRole('alert')).toContainText('No se pudo conectar');
 await expect(rows(page)).toHaveCount(0);
 fail=false;
 await button(page,'Actualizar usuarios').click();
 await expect(rows(page)).toHaveCount(1);
 await expect(panel(page).getByRole('cell',{name,exact:true})).toBeVisible();
 name='Fallo actualizado';
 await button(page,'Buscar').click();
 await expect(panel(page).getByRole('cell',{name,exact:true})).toBeVisible();
 await expect(panel(page).getByRole('cell',{name:'Fallo recuperado',exact:true})).toHaveCount(0);
});

test('switching companies aborts an old search and resets the search for the new company',async({page})=>{
 let release;
 const pending=new Promise(resolve=>{release=resolve;});
 await backend(page,async(route,url)=>{
  if(url.searchParams.get('search')==='pendiente'){
   await pending;return answer(route,[{id:'old',name:'Pendiente anterior',email:'old@example.test',role:'admin'}],url);
  }
  return answer(route,url.pathname.includes(orgA)?users:[{id:'new',name:'Usuario B',email:'b@example.test',role:'admin'}],url);
 });
 try {
  await search(page).fill('pendiente');
  const requested=page.waitForRequest(r=>new URL(r.url()).searchParams.get('search')==='pendiente');
  await button(page,'Buscar').click();await requested;
  await expect(rows(page)).toHaveCount(0);
  const aborted=page.waitForEvent('requestfailed',r=>new URL(r.url()).searchParams.get('search')==='pendiente');
  await page.getByRole('combobox',{name:'Empresa',exact:true}).selectOption(orgB);await aborted;
  await page.getByRole('button',{name:'Usuarios',exact:true}).click();
  await expect(search(page)).toHaveValue('');
  await expect(rows(page)).toHaveCount(1);
  await expect(panel(page).getByRole('cell',{name:'Usuario B',exact:true})).toBeVisible();
  release();
  await expect(panel(page).getByRole('cell',{name:'Pendiente anterior',exact:true})).toHaveCount(0);
 } finally {release();}
});

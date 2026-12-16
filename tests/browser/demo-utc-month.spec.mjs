import {test,expect} from '@playwright/test';
import {readFileSync} from 'node:fs';

test.use({timezoneId:'Pacific/Kiritimati'});
const fixture=JSON.parse(readFileSync(new URL('../../examples/operations.events.json',import.meta.url)))[0].data;
const timestamps=['2026-12-01T00:30:00+02:00','2026-11-30T17:30:00-05:00','2026-11-30T22:30:00Z','2026-11-30T23:30:00-05:00'];
const rows=timestamps.map((created_at,index)=>({...fixture,
 id:`bbbbbbbb-bbbb-4bbb-8bbb-${String(index+1).padStart(12,'0')}`,
 title:`Operación UTC ${index+1}`,created_at,updated_at:'2027-01-15T12:00:00Z',
 status:'completed',amount_cents:(index+1)*100,
}));

test('demo month filter agrees with UTC dates, totals and preserved event export',async({page})=>{
 await page.goto('/');
 await page.evaluate(rows=>localStorage.setItem('nexuscore-platform',JSON.stringify(rows)),rows);
 await page.reload();
 const month=page.getByLabel('Filtrar mes',{exact:true});
 await expect(month.locator('option')).toHaveText(['Todo el período','2026-12','2026-11']);
 await month.selectOption('2026-11');
 await expect(page.locator('tbody tr')).toHaveCount(3);
 await expect(page.locator('.kpi').first().locator('strong')).toHaveText('3');
 await expect(page.locator('.kpi').nth(3).locator('strong')).toContainText(/6[.,]00/);
 for(const cell of await page.locator('tbody tr td:nth-child(5)').all())await expect(cell).toContainText(/30.*nov.*2026/i);
 const downloading=page.waitForEvent('download');
 await page.getByRole('button',{name:'⇄ Exportar eventos',exact:true}).click();
 const stream=await (await downloading).createReadStream();
 const chunks=[];for await(const chunk of stream)chunks.push(chunk);
 // Core's existing export includes every row, independently of the active filter.
 const events=JSON.parse(Buffer.concat(chunks).toString('utf8'));
 expect(events.map(event=>event.data.created_at)).toEqual(timestamps);
 await month.selectOption('2026-12');
 await expect(page.locator('tbody tr')).toHaveCount(1);
 await expect(page.locator('tbody tr td:nth-child(5)')).toContainText(/01.*dic.*2026/i);
 expect(await page.evaluate(()=>JSON.parse(localStorage.getItem('nexuscore-platform')))).toEqual(rows);
 await page.reload();
 await expect(page.locator('tbody tr')).toHaveCount(4);
 await page.getByLabel('Filtrar mes',{exact:true}).selectOption('2026-11');
 await expect(page.locator('tbody tr')).toHaveCount(3);
});

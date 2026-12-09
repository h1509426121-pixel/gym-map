// Drive visible UI; the native select remains the assertion source, never a forced click.
import assert from 'node:assert/strict';
export async function expand(page,selector){
 const detail=page.locator(selector);
 if(await detail.getAttribute('open')===null)await detail.locator(':scope > summary').click();
 assert.notEqual(await detail.getAttribute('open'),null,selector+' failed to expand');
}
export async function selectValue(page,id,value){
 const select=page.locator('#'+id);
 const option=await select.evaluate((s,v)=>{const o=[...s.options].find(o=>o.value===v);return o?{label:o.textContent.trim(),disabled:o.disabled}:null;},value);
 assert.ok(option&&!option.disabled,id+' option not available: '+value);
 const trigger=page.locator('#'+id+' + .ep-select-trigger');
 if(await trigger.count()){
  await trigger.click();
  const sheet=page.locator('.ep-choice-dialog[open]');
  await sheet.waitFor({state:'visible'});
  await sheet.locator('.ep-choice-option').getByText(option.label,{exact:true}).click();
  await sheet.waitFor({state:'hidden'});
 }else{
  await select.selectOption(value);
 }
 assert.equal(await select.inputValue(),value,id+' choice failed');
}
export async function confirmQuestion(page,label='确认'){
 const dialog=page.locator('.ep-question-dialog[open]');
 await dialog.getByRole('button',{name:label,exact:true}).click();
 await dialog.waitFor({state:'hidden'});
}
export async function openSettings(page){const b=page.locator('#easy-open-settings');if(!await b.isVisible())await page.locator('#easy-person-menu').click();await b.click();}
export async function choosePerson(page,id){const b=page.locator('#journal-profile button[data-profile-id="'+id+'"]');if(await b.isVisible()){await b.click();return;}if(await b.getAttribute('aria-pressed')==='true')return;await page.locator('#easy-person-avatar').click();assert.equal(await b.getAttribute('aria-pressed'),'true');}
export async function leaveEntry(page){const finish=page.locator('#easy-finish-recording');if(await finish.isVisible())await finish.click();}

export async function openLegacyNutrition(page){await leaveEntry(page);const entry=page.locator('#view-health');if(await page.locator('.view-switch > #view-health').count()){await entry.click();await page.locator('#journal-health').waitFor({state:'visible'});return;}if(!await page.locator('#easy-settings-dialog').isVisible())await openSettings(page);const detail=entry.locator('xpath=..');if(await detail.getAttribute('open')===null)await detail.locator(':scope > summary').click();await entry.click();await page.locator('#journal-health').waitFor({state:'visible'});}

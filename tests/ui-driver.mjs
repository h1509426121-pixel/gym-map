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
export async function openSettings(page){await page.locator('#easy-open-settings').click();}
// Settings opens on the grouped list; every panel lives on exactly one secondary page.
export async function openSettingsPage(page,section){
 if(!await page.locator('#easy-settings-dialog').evaluate(d=>d.open))await openSettings(page);
 const back=page.locator('#easy-settings-back');
 if(await back.isVisible())await back.click();
 await page.locator('#easy-settings-scroll [data-settings-open="'+section+'"]').click();
 await page.locator('#easy-settings-dialog [data-settings-page="'+section+'"]').waitFor({state:'visible'});
}
export async function choosePerson(page,id){const b=page.locator('#journal-profile button[data-profile-id="'+id+'"]');if(await b.isVisible()){await b.click();return;}if(await b.getAttribute('aria-pressed')==='true')return;await page.locator('#easy-person-avatar').click();const option=page.locator('#journal-person-list button[data-choose-person="'+id+'"]');await option.waitFor({state:'visible'});await option.click();assert.equal(await b.getAttribute('aria-pressed'),'true');}
export async function leaveEntry(page){const finish=page.locator('#easy-finish-recording');if(await finish.isVisible())await finish.click();}

// The nutrition page has exactly one entry in the current app: the row in the data page. Older
// builds (the visual baseline) only have the hidden compatibility button, so fall back to it there.
export async function openLegacyNutrition(page){await leaveEntry(page);await page.evaluate(()=>{document.getElementById('view-data')?.click();(document.getElementById('journal-open-health')||document.getElementById('view-health'))?.click();});await page.locator('#journal-health').waitFor({state:'visible'});}

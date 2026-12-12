import assert from 'node:assert/strict';
import {choosePerson,expand} from './ui-driver.mjs';

// Called by mobile-smoke after the #100 flow has saved today's weight and
// body fat and yesterday's weight for fixture-a.
export async function checkBodyMetrics(page,context,previous){
  const el=id=>page.locator('#'+id);
  const quick=el('measure-quick');
  const open=async()=>{
    await el('ep-body-record').click();
    await quick.waitFor({state:'visible'});
  };
  const save=async()=>{
    await el('measure-save').click();
    await quick.waitFor({state:'hidden'});
  };
  const metric=label=>el('ep-body-metrics').locator('.ep-data-metric')
    .filter({has:page.getByText(label,{exact:true})});
  const batchOf=name=>metric(name).locator('xpath=ancestor::div[contains(@class,"ep-data-batch")]');
  const bodyRow=day=>page.evaluate(date=>JSON.parse(localStorage.getItem('gym-map-training-v1'))
    .bodyStats.find(row=>row.profileId==='fixture-a'&&row.day===date),day);

  assert.equal(await metric('骨骼肌量').locator('strong').textContent(),'未记录');
  await open();
  assert.equal(await el('measure-form').count(),1,'the dialog uses the existing form');
  const today=await el('measure-date').inputValue();
  await el('measure-date').fill(previous);
  await el('measure-skeletalMuscle').fill('31');
  await save();

  const label=day=>{
    const [year,month,date]=day.split('-').map(Number);
    return (year===Number(today.slice(0,4))?'':`${year}年`)+`${month}月${date}日`;
  };
  for(const [name,value,date] of [['体重','71.2 kg',today],['体脂率','24.5 %',today],['骨骼肌量','31 kg',previous]]){
    assert.equal(await metric(name).locator('strong').textContent(),value);
    // One measurement states its time and source once, on the batch line above its values.
    const meta=batchOf(name).locator('.ep-data-batch-meta');
    assert.equal(await meta.locator('span').first().textContent(),label(date));
    assert.equal(await meta.locator('span').nth(1).textContent(),'手动记录');
  }
  // No overview text may leave the body section: a long timestamp that overflowed its
  // column is what used to print over the neighbouring metric.
  assert.equal(await el('ep-body-metrics').evaluate(box=>{
    const limit=box.getBoundingClientRect();
    return [...box.querySelectorAll('.ep-data-metric,.ep-data-batch-meta > span')]
      .filter(n=>n.getClientRects().length)
      .filter(n=>{const r=n.getBoundingClientRect();return r.left<limit.left-1||r.right>limit.right+1;}).length;
  }),0,'overview text must stay inside the body section');
  // A historical metric without a weight must leave the two actual weight points visible.
  const trend=el('ep-body-trend');
  await trend.waitFor({state:'visible'});

  await open();
  await expand(page,'#measure-more');
  await el('measure-waist').fill('80');
  await page.reload();
  await el('view-data').click();
  await open();
  await expand(page,'#measure-more');
  assert.equal(await el('measure-waist').inputValue(),'80','the unsaved draft survives reload');

  await context.setOffline(true);
  const itemId=`body:fixture-a:${today}`;
  const key=`activity:${itemId}`;
  try{
    await save();
    await metric('腰围').getByText('80 cm').waitFor();
    const row=await bodyRow(today);
    assert.equal(row.weight,71.2);
    assert.equal(row.bodyFat,24.5);
    assert.equal(row.waist,80);
    assert.equal(await page.evaluate(key=>JSON.parse(localStorage.getItem('gym-map-training-v1'))
      ._syncOutbox?.[key]?.payload?.waist,key),80,'offline edit uses the durable journal outbox');
  }finally{
    await context.setOffline(false);
  }
  // Local mode never contacts a cloud: the legacy anonymous room must receive nothing, and the
  // pending entry stays in the durable outbox instead of being silently dropped.
  const anonymous=[];
  const onRequest=request=>{const path=new URL(request.url()).pathname;if(path.endsWith('/rpc/gym_push')||path.endsWith('/rpc/gym_pull'))anonymous.push(path);};
  page.on('request',onRequest);
  await page.waitForTimeout(1500);
  page.off('request',onRequest);
  assert.deepEqual(anonymous,[],'local mode must not send anything to the legacy shared room');
  await page.reload();
  assert.equal(await page.evaluate(key=>JSON.parse(localStorage.getItem('gym-map-training-v1'))._syncOutbox?.[key]?.payload?.waist,key),80,'the pending entry is still there after going back online');
  await el('view-data').click();
  await metric('腰围').getByText('80 cm').waitFor();
  // A single saved metric is cleared by its own action on save; an empty input alone keeps the stored value.
  await open();
  const clearFat=page.locator('#measure-form [data-clear="bodyFat"]');
  await clearFat.waitFor({state:'visible'});
  assert.equal(await el('measure-bodyFat').inputValue(),'24.5');
  await clearFat.click();
  assert.equal(await el('measure-bodyFat').inputValue(),'');
  assert.equal(await clearFat.textContent(),'撤销清除');
  // Marking and unmarking before saving changes nothing.
  await clearFat.click();
  assert.equal(await el('measure-bodyFat').inputValue(),'24.5');
  await clearFat.click();
  await save();
  await metric('体脂率').locator('strong').waitFor();
  assert.equal(await metric('体脂率').locator('strong').textContent(),'未记录');
  const cleared=await bodyRow(today);
  assert.equal(cleared.weight,71.2);
  assert.equal(cleared.waist,80);
  assert.equal(cleared.bodyFat??null,null);
  // The cleared metric can be recorded again on the same day.
  await open();
  assert.equal(await clearFat.isVisible(),false);
  await el('measure-bodyFat').fill('24.5');
  await save();
  const restored=await bodyRow(today);
  assert.equal(restored.bodyFat,24.5);
  assert.equal(restored.weight,71.2);
  assert.equal(restored.waist,80);
  await choosePerson(page,'fixture-b');
  assert.equal(await metric('骨骼肌量').locator('strong').textContent(),'未记录');
  assert.equal(await metric('腰围').count(),0);
  assert.equal(await trend.isVisible(),false);
  await choosePerson(page,'fixture-a');
  await metric('骨骼肌量').getByText('31 kg').waitFor();
  console.log('Body metric regression passed: independent provenance, trend, draft reload, queue and trainee isolation.');
}

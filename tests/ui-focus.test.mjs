import {test} from 'node:test';
import assert from 'node:assert/strict';
import {parseFocus,selectedCheck,groups} from './ui-focus.mjs';

test('browser scope is opt-in and rejects unknown groups',()=>{
 assert.equal(parseFocus([]),null);
 assert.equal(selectedCheck('future label',null),true);
 assert.throws(()=>parseFocus(['--focus','typo']));
 assert.throws(()=>parseFocus(['--focus','']));
 assert.throws(()=>parseFocus(['--focus','map','extra']));
 assert.throws(()=>selectedCheck('future label',parseFocus(['--focus','map'])));
});
test('nutrition focus preserves related state and skips independent map checks',()=>{
 const f=parseFocus(['--focus','nutrition']);
 for(const s of ['390px light health','390px dark contrast','390px runtime errors','nutrition unknown/zero, quantity and independent undo','stateful recording/data compatibility','p1a: nutrition entry resets today and other sport drafts never cross owners/dates','viewport ownership 390x844'])assert.equal(selectedCheck(s,f),true,s);
 for(const s of ['390px light map','map details layout & picker 320x568','recording geometry 390x844','typography roles / 200% root text'])assert.equal(selectedCheck(s,f),false,s);
});
test('multiple groups use a union and every group has meaningful coverage',()=>{
 const f=parseFocus(['--focus','nutrition,map']);
 assert.ok(selectedCheck('390px dark health',f)&&selectedCheck('map details layout & picker 320x568',f));
 for(const g of groups){
  const selection=parseFocus(['--focus',g]);
  const labels=['390px light journal','390px light plan','390px light data','390px light health','390px light map','390px light settings'];
  assert.ok(labels.some(s=>selectedCheck(s,selection)),g);
 }
});
test('contrast and runtime checks still run for every focus group',()=>{
 const labels=['320px light contrast','390px dark contrast','390px system dark contrast','390px system light contrast','390px os-dark explicit-light contrast','390px runtime errors'];
 for(const g of groups){
  const selection=parseFocus(['--focus',g]);
  for(const s of labels)assert.equal(selectedCheck(s,selection),true,g+': '+s);
 }
});
test('backfill regression follows training and data focus',()=>{
 const label='backfill keeps its day when leaving an exercise';
 assert.equal(selectedCheck(label,parseFocus(['--focus','training'])),true);
 assert.equal(selectedCheck(label,parseFocus(['--focus','data'])),true);
 assert.equal(selectedCheck(label,parseFocus(['--focus','map'])),false);
});
test('remaining browser labels are classified for every focus group',()=>{
 const labels=['mapless venue and stable custom equipment identity','aligned historical recording reference','OS dark with explicit light keeps dark text & reset template closes editor cleanly'];
 for(const g of groups)for(const s of labels)assert.doesNotThrow(()=>selectedCheck(s,parseFocus(['--focus',g])),g+': '+s);
 assert.equal(selectedCheck('mapless venue and stable custom equipment identity',parseFocus(['--focus','training'])),true);
 assert.equal(selectedCheck('aligned historical recording reference',parseFocus(['--focus','data'])),true);
});

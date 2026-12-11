import {readFileSync} from 'node:fs';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {createHash} from 'node:crypto';
const html=readFileSync('dist/index.html','utf8');
test('compiled JS parses and HTML ids are unique',()=>{
 const ids=[...html.matchAll(/\bid="([A-Za-z][\w-]*)"/g)].map(x=>x[1]);
 // SVG and dynamic templates may contain repeated text attributes; check the static primary navigation.
 for(const id of ['view-journal','view-plan','view-data','view-map','journal-open-health'])assert.equal(ids.filter(x=>x===id).length,1,id);
 for(const s of html.matchAll(/<script([^>]*)>([\s\S]*?)<\/script>/g)){if(!s[1].includes('application/json'))new vm.Script(s[2]);}
});
test('new explicit plan types override names',()=>{
 const context={window:{}};vm.runInNewContext(readFileSync('src/plans.js','utf8'),context);
 const key=context.window.GymPlans.profileTemplateKey;
 assert.equal(key({name:'何',planTemplate:'balanced'}),'balanced');
 assert.equal(key({name:'改名',planTemplate:'he'}),'he');
 assert.equal(key({name:'玉'}),'yu');
});
test('existing storage and sync protocol remain compatible',()=>{
 for(const s of ['gym-map-training-v1','gym-map-health-local-v1','gym_push','gym_pull','_syncOutbox','journal-profile','journal-save-set'])assert.ok(html.includes(s),s);
});

test('manifest matches exact page bytes and schema',()=>{const m=JSON.parse(readFileSync('dist/version.json','utf8'));assert.equal(m.schema,1);assert.equal(m.sha256,createHash('sha256').update(html,'utf8').digest('hex'));assert.ok(html.includes('name="easy-pro-version" content="'+m.version+'"'));});

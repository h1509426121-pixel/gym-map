import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import {readSource} from '../scripts/source-bundle.mjs';
const context={window:{}};vm.runInNewContext(readSource('src/map.js'),context);
const {labelLayout,fitBounds,visualState,levelFor}=context.window.EasyMapPicker;
test('map labels prioritize selected and avoid collision, edges and controls',()=>{
 const c=(id,x,y,priority)=>({id,x,y,width:40,height:18,priority});
 const accepted=labelLayout([c('ordinary',50,50,10),c('selected',50,50,100),c('edge',2,50,90),c('control',150,80,10)],{left:0,top:0,right:200,bottom:100},[{left:125,top:60,right:190,bottom:100}]);
 assert.equal(accepted.length,1);assert.equal(accepted[0].id,'selected');
});
test('camera fits whole equipment bounds into usable screen space',()=>{
 const b={x:100,y:200,width:100,height:150},v={width:300,height:200},s={left:8,top:8,right:292,bottom:140};
 const result=fitBounds({x:0,y:0},2,b,v,s);
 assert.ok(result.scale<=.88+1e-9);
 const x=v.width/2+(b.x-result.x)*result.scale,y=v.height/2+(b.y-result.y)*result.scale;
 assert.ok(x>=s.left-1e-8&&x+b.width*result.scale<=s.right+1e-8);
 assert.ok(y>=s.top-1e-8&&y+b.height*result.scale<=s.bottom+1e-8);
});
test('one density and selection policy',()=>{
 assert.equal(levelFor(.2),'overview');assert.equal(levelFor(.6),'browse');assert.equal(levelFor(1.2),'near');
 assert.equal(visualState(true,'muted',false),'selected');
 assert.equal(visualState(false,'alt',false),'alt');
 assert.equal(visualState(false,null,false),'muted');
});
test('map component does not own global navigation or record writes',()=>{
 const m=readSource('src/map.js'),nav=readSource('src/app-navigation.js');
 assert.doesNotMatch(m,/GymJournal|EasyProBack|EasyProUpdateView|function setView\(/);
 assert.match(nav,/EasyMapPicker\.create/);assert.match(nav,/window\.EasyProBack=/);
 assert.match(readSource('src/index.html'),/id="map-labels" aria-hidden="true" pointer-events="none"/);
 assert.equal((readFileSync(new URL('../floorplan.svg',import.meta.url),'utf8').match(/class="equipment"/g)||[]).length,49);
});

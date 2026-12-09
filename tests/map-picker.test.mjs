import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import {readSource} from '../scripts/source-bundle.mjs';
const context={window:{}};vm.runInNewContext(readSource('src/map.js'),context);
const {stationTypography,fitBounds,visualState,levelFor}=context.window.EasyMapPicker;
test('legacy typography compatibility',()=>{
 for(const [w,h,inline] of [[18,20,false],[8,48,false],[55,6,true],[100,80,false],[16,8,false]]){
  const a=stationTypography(w,h,5,3,14,12,inline);
  assert.ok(a.name>0&&a.code>0);
  if(inline){assert.ok(a.name*5+a.code*3+a.gap<=w+1e-8);}
  else{assert.ok(a.name*5<=w&&a.code*3<=w&&(a.name+a.code)*1.12+a.gap<=h+1e-8);}
 }
 assert.equal(stationTypography(100,80,5,3).name,14);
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

test('portrait schematic retains identities, horizontal authored names and aisle topology',()=>{
 const {portraitStation,stationNameLines,PORTRAIT_FLOOR,hitStation}=context.window.EasyMapPicker;
 const raw=JSON.parse(readFileSync(new URL('../equipment.json',import.meta.url),'utf8')).equipment;
 const items=raw.map(portraitStation), byId=id=>items.find(e=>e.id===id);
 assert.equal(items.length,49);assert.equal(new Set(items.map(e=>e.id)).size,49);
 for(const item of items){
  const b=item.bounds;assert.ok(b.x>=0&&b.y>=0&&b.x+b.width<=PORTRAIT_FLOOR.width&&b.y+b.height<=PORTRAIT_FLOOR.height);
  assert.ok(stationNameLines(item.id).length>0);
  assert.equal(hitStation(items,{x:b.x+b.width/2,y:b.y+b.height/2},1)?.id,item.id);
 }
 for(let i=0;i<items.length;i++)for(let k=i+1;k<items.length;k++){
  const a=items[i].bounds,b=items[k].bounds;
  assert.ok(a.x+a.width<=b.x||b.x+b.width<=a.x||a.y+a.height<=b.y||b.y+b.height<=a.y,'schematic overlap '+items[i].id+' '+items[k].id);
 }
 const right=e=>e.bounds.x+e.bounds.width;
 assert.ok(right(byId('eq-03a-2'))<byId('eq-18').bounds.x);
 assert.ok(right(byId('eq-06'))<byId('eq-38').bounds.x);
 assert.equal(byId('eq-23').bounds.x-right(byId('eq-18')),3);
 assert.equal(hitStation(items,{x:217.5,y:350},1),null);
 assert.ok(PORTRAIT_FLOOR.height>PORTRAIT_FLOOR.width);
});

test('whole-floor fit follows both viewport constraints',()=>{const {wholeFloorFit}=context.window.EasyMapPicker;for(const [w,h] of [[304,320],[374,602],[414,700],[680,230]]){const s=wholeFloorFit(w,h,390,592);assert.ok(s>0&&390*s<=w-8+1e-8&&592*s<=h-8+1e-8);assert.ok(Math.abs(390*s-(w-8))<1e-8||Math.abs(592*s-(h-8))<1e-8);}});

test('quiet map presentation preserves catalog identity and semantic words',()=>{
 const {presentationType,stationVisible,nameTypography,stationNameLines}=context.window.EasyMapPicker;
 for(const id of ['eq-33a','eq-33b','eq-33c']){assert.equal(presentationType(id),'on-demand');assert.equal(stationVisible(id),false);assert.equal(stationVisible(id,true),true);}
 for(const id of ['eq-30a','eq-30b','eq-r01','eq-32']){assert.notEqual(presentationType(id),'label');assert.ok(stationVisible(id));}
 assert.equal(presentationType('eq-15'),'label');assert.deepEqual(Array.from(stationNameLines('eq-15')),['坐姿','腿弯举']);
 for(const id of ['eq-41','eq-02','eq-04','eq-06','eq-20'])assert.ok(stationNameLines(id).every(s=>s.length>1));
 for(const [w,h,lines] of [[18,48,[2,3]],[24,74,[2,3]],[55,27,[5]],[100,80,[5]]]){const size=nameTypography(w,h,lines,14);assert.ok(size>0&&size*Math.max(...lines)<w&&size*lines.length*1.25<h);}
 const source=readSource('src/map.js');assert.match(source,/hitStation\(equipment\.filter\(item=>byId\(item\.id\)\.dataset\.mapVisible/);
 assert.doesNotMatch(source,/svgElement\('text',\{'data-map-line':'code'/);
});

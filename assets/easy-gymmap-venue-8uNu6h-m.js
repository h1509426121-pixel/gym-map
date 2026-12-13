import{n as e}from"./rolldown-runtime-XKyaHtl9.js";var t=`easy-pro-gym-map`,n=[`machine`,`station`,`free`,`bench`,`storage`,`other`],r={machine:`固定器械`,station:`综合训练器`,free:`自由重量`,bench:`训练凳与架`,storage:`收纳`,other:`其他`},i={machine:`machine`,station:`station`,free_weight_station:`free`,movable_bench:`bench`,storage:`storage`},a=6e5,o={w:1e3,h:1400},s=e=>!!e&&typeof e==`object`&&!Array.isArray(e),c=e=>Array.isArray(e)?e:[];function l(e,t){return String(e??``).replace(/[\u0000-\u001f\u007f]/g,` `).replace(/\s+/g,` `).trim().slice(0,t)}var u=e=>{let t=String(e??``).trim();return/^[A-Za-z0-9_.:-]{1,48}$/.test(t)?t:null},d=(e,t,n)=>{let r=Number(e);return Number.isFinite(r)&&r>=t&&r<=n?r:null};function f(e){if(typeof e!=`string`||!e.trim())return null;let t=e.replace(/^\uFEFF/,``).trim();t=t.replace(/<\?xml[\s\S]*?\?>/gi,``).replace(/<!DOCTYPE[\s\S]*?>/gi,``).replace(/<!--[\s\S]*?-->/g,``);let n=t.search(/<svg[\s>]/i);if(n<0)return null;t=t.slice(n);let r=`script|foreignObject|iframe|object|embed|audio|video|link|meta|base|animate|animateTransform|animateMotion|set|handler|listener`;return t=t.replace(RegExp(`<(${r})\\b[\\s\\S]*?<\\/\\1\\s*>`,`gi`),``),t=t.replace(RegExp(`<(${r})\\b[^>]*\\/?>`,`gi`),``),t=t.replace(/<style\b([^>]*)>([\s\S]*?)<\/style\s*>/gi,(e,t,n)=>/url\(|@import|expression\(|javascript:/i.test(n)?``:`<style${t}>${n}</style>`),t=t.replace(/<[a-zA-Z][^>]*>/g,e=>e.replace(/\s([a-zA-Z_:][-a-zA-Z0-9_:.]*)\s*=\s*("([^"]*)"|'([^']*)'|([^\s"'>]+))/g,(e,t,n,r,i,a)=>{let o=String(r??i??a??``),s=t.toLowerCase();return s.startsWith(`on`)||[`href`,`xlink:href`,`src`,`from`,`to`,`values`].includes(s)&&!/^(#|data:image\/)/i.test(o.trim())||/javascript:|vbscript:|data:text\/html/i.test(o)||s===`style`&&/url\(|expression\(|javascript:|@import/i.test(o)?` `:e})),t=t.trim(),!/^<svg[\s>]/i.test(t)||t.length>6e5?null:t}function p(e){return e?e.kind===`svg`&&e.data?`data:image/svg+xml;charset=utf-8,${encodeURIComponent(e.data)}`:e.kind===`image`&&e.data?e.data:null:null}function m(e){if(!s(e))return null;let t=u(e.id),r=l(e.label??e.name,40);if(!t||!r)return null;let i=s(e.bounds)?e.bounds:e,a=d(i.x,-1e6,1e6),o=d(i.y,-1e6,1e6);if(a==null||o==null)return null;let f=d(i.w??i.width,8,1e6)??8,p=d(i.h??i.height,8,1e6)??8,m=[...new Set(c(e.exIds).map(u).filter(Boolean))].slice(0,12),h={id:t,code:l(e.code??e.displayCode,12),label:r,zone:l(e.zone,8),kind:n.includes(e.kind)?e.kind:`other`,x:a,y:o,w:f,h:p,exIds:m,off:e.off===!0,note:l(e.note,120)},g=l(e.load,16);return g&&(h.load=g),h}function h(e){let t=s(e)?e:{},n=s(t.basemap)?t.basemap:null,r=d(n?.w,1,1e6)??o.w,i=d(n?.h,1,1e6)??o.h,a={kind:`none`,w:r,h:i};if(n?.kind===`svg`){let e=f(n.data);e&&(a={kind:`svg`,data:e,w:r,h:i})}else n?.kind===`image`&&typeof n.data==`string`&&/^data:image\/(png|jpeg|jpg|webp|gif);base64,[A-Za-z0-9+/=]+$/i.test(n.data)&&n.data.length<=6e5&&(a={kind:`image`,data:n.data,w:r,h:i});let u=[],p=new Set;for(let e of c(t.items)){let t=m(e);if(t&&!p.has(t.id)&&(p.add(t.id),u.push(t),u.length>=400))break}return{v:1,name:l(t.name,40)||`我的场馆`,basemap:a,items:u}}function g(e,{moveExIds:t={}}={}){let n=c(e?.viewBox),r=d(n[2],1,1e6)??o.w,a=d(n[3],1,1e6)??o.h,s=[],f=[],p=new Set,g=new Set;for(let n of c(e?.equipment)){let e=m({id:n?.id,code:n?.displayCode,label:n?.name,zone:n?.zone,kind:i[n?.category]||`other`,bounds:n?.bounds,note:n?.muscleNote||n?.locationStatus,load:n?.weightMode});if(!e){f.push({id:n?.id??null,label:l(n?.name,40),why:`no-bounds`});continue}if(g.has(e.id)){f.push({id:e.id,label:e.label,why:`duplicate`});continue}let r=new Set;for(let e of c(n?.suggestedMoves)){let n=c(t[e]);if(n.length)for(let e of n)r.add(e);else p.add(e)}if(n?.actionName){let e=c(t[n.actionName]);if(e.length)for(let t of e)r.add(t);else p.add(n.actionName)}if(e.exIds=[...r].map(u).filter(Boolean).slice(0,12),g.add(e.id),s.push(e),s.length>=400)break}let _=h({name:l(e?.name,40)||(e?.floor?`${l(e.floor,4)} 楼健身房`:`我的场馆`),basemap:{kind:`none`,w:r,h:a},items:s});return{ok:!0,map:_,report:{source:`legacy`,items:_.items.length,dropped:f,unmapped:[...p],warnings:[]}}}function _(e,t={}){let n=e;if(typeof e==`string`)try{n=JSON.parse(e)}catch{return{ok:!1,error:`not-json`}}if(!s(n))return{ok:!1,error:`not-object`};if(c(n.equipment).length)return g(n,t);if(n.format&&n.format!==`easy-pro-gym-map`)return{ok:!1,error:`unknown-format`};if(!Array.isArray(n.items)&&n.format!==`easy-pro-gym-map`)return{ok:!1,error:`not-a-map`};let r=h(n),i=[],a=new Set(r.items.map(e=>e.id));for(let e of c(n.items)){let t=u(e?.id);!t||!a.has(t)?i.push({id:e?.id??null,label:l(e?.label??e?.name,40),why:t?`invalid`:`no-id`}):a.delete(t)}let o=[];return n.basemap?.kind===`svg`&&r.basemap.kind!==`svg`&&o.push(`basemap-rejected`),n.basemap?.kind===`image`&&r.basemap.kind!==`image`&&o.push(`basemap-rejected`),{ok:!0,map:r,report:{source:`easy`,items:r.items.length,dropped:i,unmapped:[],warnings:o}}}function v(e){let n=h(e);return JSON.stringify({format:t,v:1,name:n.name,basemap:n.basemap,items:n.items},null,1)}var y=e=>String(e??``).toLowerCase().replace(/\s+/g,``),b=e=>[...new Set([y(e),y(e).replace(/区$/,``)].filter(Boolean))];function x(e,{q:t=``,kind:n=`all`,exId:r=null,nameOf:i=null}={}){let a=b(t),o=e=>a.some(t=>y(e).includes(t));return c(e?.items).filter(e=>n&&n!==`all`&&e.kind!==n||r&&!c(e.exIds).includes(r)?!1:!a.length||o(e.label)||o(e.code)||o(e.zone)?!0:!!i&&c(e.exIds).some(e=>o(i(e))))}function S(e,t){let n={...e,items:[...c(e?.items)]},r=n.items.findIndex(e=>e.id===t.id);return r>=0?n.items[r]=t:n.items.push(t),n}var C=(e,t)=>({...e,items:c(e?.items).filter(e=>e.id!==t)});function w(e,t,n){let r=c(e?.items).find(e=>e.id===t);if(!r)return e;let i=m({...r,...n,id:t});return i?S(e,i):e}function T(e,t,n){let r=c(e?.items).find(e=>e.id===t),i=u(n);return!r||!i||c(r.exIds).includes(i)||c(r.exIds).length>=12?e:w(e,t,{exIds:[...c(r.exIds),i]})}function E(e,t,n){let r=c(e?.items).find(e=>e.id===t);return r?w(e,t,{exIds:c(r.exIds).filter(e=>e!==n)}):e}function D(e){let t=c(e?.items),n={};for(let e of t)n[e.kind]=(n[e.kind]||0)+1;return{total:t.length,off:t.filter(e=>e.off).length,linked:t.filter(e=>c(e.exIds).length).length,kinds:n}}var O=0,k=(e=Date.now())=>`eq-${e.toString(36)}${(O++).toString(36)}`,A=e=>Object.entries(s(e?.gymMaps)?e.gymMaps:{}).filter(([,e])=>s(e)).map(([e,t])=>({id:e,map:t})),j=(e,t)=>t&&s(e?.gymMaps?.[t])?e.gymMaps[t]:null,M=e({LEGACY_EQUIPMENT:()=>P,LEGACY_MOVE_EXIDS:()=>N,legacyVenue:()=>L}),N={坐姿器械推胸:[`10671`],器械夹胸:[`0596`],反向飞鸟:[`0602`],平板杠铃卧推:[`0025`],飞鸟夹胸:[`0188`],胸托划船:[`6513`],坐姿绳索划船:[`0861`],高位下拉:[`0150`],宽握高位下拉:[`2291`],绳索侧平举:[`0178`],器械侧平举:[`0584`],器械推肩:[`0603`],坐姿哑铃推肩:[`0405`],绳索面拉:[`5609`],引体向上:[`0652`],辅助引体向上:[`0017`],辅助双杠臂屈伸:[`0009`],绳索下压:[`0200`],坐姿腿屈伸:[`0585`],坐姿腿弯举:[`0599`],俯卧腿弯举:[`0586`],坐姿髋内收:[`0598`],坐姿髋外展:[`0597`],倒蹬:[`8375`],器械臀桥:[`2146`],器械弯举:[`0575`],器械过顶臂屈伸:[`7864`],器械提踵:[`0605`],器械臀部推蹬:[`6601`],"T 杠划船":[`0606`],哈克深蹲:[`5516`],腰带深蹲:[`2950`],臀部深蹲:[],牧师凳弯举:[`0070`,`0372`],杠铃弯举:[`0031`],哑铃弯举:[`0294`],哑铃锤式弯举:[`0313`],哑铃颈后臂屈伸:[`6148`],平板哑铃卧推:[`0289`],上斜哑铃卧推:[`0314`],单臂哑铃划船:[`0292`],哑铃侧平举:[`0334`],哑铃高脚杯深蹲:[`1760`],哑铃罗马尼亚硬拉:[`1459`],杠铃俯身划船:[`0027`],杠铃推举:[`1162`],史密斯深蹲:[`0770`],史密斯卧推:[`0748`],史密斯罗马尼亚硬拉:[`1597`],器械举腿:[`5107`],平板支撑:[`0463`],死虫式:[`0276`],鸟狗式:[`1241`],"machine-chest-press":[`10671`],"pec-deck-fly":[`0596`],"machine-reverse-fly":[`0602`],"barbell-bench-press":[`0025`],"cable-fly":[`0188`],"chest-supported-row":[`6513`],"seated-cable-row":[`0861`],"lat-pulldown":[`0150`],"wide-grip-lat-pulldown":[`2291`],"cable-lateral-raise":[`0178`],"machine-lateral-raise":[`0584`],"machine-shoulder-press":[`0603`],"dumbbell-shoulder-press":[`0405`],"face-pull":[`5609`],"pull-up":[`0652`],"assisted-pull-up":[`0017`],"assisted-dip":[`0009`],"triceps-pushdown":[`0200`],"leg-extension":[`0585`],"seated-leg-curl":[`0599`],"lying-leg-curl":[`0586`],"hip-adduction":[`0598`],"hip-abduction":[`0597`],"leg-press":[`8375`],"machine-hip-thrust":[`2146`],"machine-curl":[`0575`],"machine-triceps-extension":[`7864`],"machine-calf-raise":[`0605`],"glute-kickback":[`6601`],"t-bar-row":[`0606`],"hack-squat":[`5516`],"belt-squat":[`2950`],"glute-squat":[],"preacher-curl":[`0070`,`0372`],"barbell-curl":[`0031`],"dumbbell-curl":[`0294`],"hammer-curl":[`0313`],"dumbbell-extension":[`6148`],"dumbbell-bench-press":[`0289`],"dumbbell-incline-press":[`0314`],"dumbbell-row":[`0292`],"dumbbell-lateral-raise":[`0334`],"goblet-squat":[`1760`],"dumbbell-romanian-deadlift":[`1459`],"barbell-row":[`0027`],"barbell-overhead-press":[`1162`],"smith-squat":[`0770`],"smith-bench-press":[`0748`],"smith-romanian-deadlift":[`1597`],"machine-leg-raise":[`5107`],plank:[`0463`],"dead-bug":[`0276`],"bird-dog":[`1241`]},P={version:`V13.0-export / A–G`,floor:2,viewBox:[0,0,1920,1145],note:`源于聊天V13.0示意坐标和A–G编号方案，非实测。少量重叠修正。训练肌群为一般用途参考，不是厂家验证。`,equipment:[{id:`eq-09`,displayCode:`A01`,legacyCodes:[`09`],name:`腹部举腿机`,actionName:`器械举腿`,primaryMuscles:[`腹直肌`,`髋屈肌`],muscleNote:`腹直肌、髋屈肌`,floor:2,zone:`A`,category:`machine`,nameStatus:`沿用此前识别`,modelStatus:`待核`,locationStatus:`示意位置，未实测`,bounds:{x:57.5,y:155,width:105,height:110},parentId:null,photoPaths:[]},{id:`eq-08`,displayCode:`A02`,legacyCodes:[`08`],name:`胸托划船机`,actionName:`胸托划船`,primaryMuscles:[`背阔肌`,`中背部`],muscleNote:`背阔肌、中背部`,floor:2,zone:`A`,category:`machine`,nameStatus:`待核`,modelStatus:`待核`,locationStatus:`示意位置，未实测`,bounds:{x:360,y:155,width:100,height:110},parentId:null,photoPaths:[]},{id:`eq-07`,displayCode:`A03`,legacyCodes:[`07`],name:`二头弯举机`,actionName:`器械弯举`,primaryMuscles:[`肱二头肌`],muscleNote:`肱二头肌`,floor:2,zone:`A`,category:`machine`,nameStatus:`沿用此前识别`,modelStatus:`待核`,locationStatus:`示意位置，未实测`,bounds:{x:482.5,y:155,width:95,height:110},parentId:null,photoPaths:[]},{id:`eq-10`,displayCode:`A04`,legacyCodes:[`10`],name:`红色推胸机`,actionName:`坐姿器械推胸`,primaryMuscles:[`胸大肌`,`肱三头肌`],muscleNote:`胸大肌、肱三头肌`,floor:2,zone:`A`,category:`machine`,nameStatus:`沿用此前识别`,modelStatus:`待核`,locationStatus:`示意位置，未实测`,bounds:{x:55,y:300,width:110,height:110},parentId:null,photoPaths:[]},{id:`eq-10b`,displayCode:`A05`,legacyCodes:[`10B`],name:`红色挂片式胸托划船机`,actionName:`胸托划船`,primaryMuscles:[`背阔肌`,`菱形肌`,`斜方肌中部`],muscleNote:`中上背（背阔肌、菱形肌、斜方肌中部）`,floor:2,zone:`A`,category:`machine`,nameStatus:`根据照片识别`,modelStatus:`疑似 Panatta Super Power Row（1FW102），铭牌待核`,locationStatus:`示意位置，未实测`,bounds:{x:255,y:300,width:110,height:110},parentId:null,photoPaths:[],weightMode:`plates`},{id:`eq-11`,displayCode:`A06`,legacyCodes:[`11`],name:`推肩机`,actionName:`器械推肩`,primaryMuscles:[`三角肌`,`肱三头肌（暂定）`],muscleNote:`三角肌、肱三头肌（暂定）`,floor:2,zone:`A`,category:`machine`,nameStatus:`待核`,modelStatus:`待核`,locationStatus:`示意位置，未实测`,bounds:{x:377.5,y:300,width:105,height:110},parentId:null,photoPaths:[]},{id:`eq-41`,displayCode:`A07`,legacyCodes:[`41`],name:`俯卧腿弯举机`,actionName:`俯卧腿弯举`,primaryMuscles:[`腘绳肌`],muscleNote:`腘绳肌`,floor:2,zone:`A`,category:`machine`,nameStatus:`沿用此前识别`,modelStatus:`待核`,locationStatus:`示意位置，未实测`,bounds:{x:55,y:450,width:110,height:115},parentId:null,photoPaths:[]},{id:`eq-42`,displayCode:`A08`,legacyCodes:[`42`],name:`胸托划船机`,actionName:`胸托划船`,primaryMuscles:[`背阔肌`,`中背部`],muscleNote:`背阔肌、中背部`,floor:2,zone:`A`,category:`machine`,nameStatus:`沿用此前识别`,modelStatus:`待核`,locationStatus:`示意位置，未实测`,bounds:{x:257.5,y:450,width:105,height:115},parentId:null,photoPaths:[]},{id:`eq-43`,displayCode:`A09`,legacyCodes:[`43`],name:`坐姿推胸机`,actionName:`坐姿器械推胸`,primaryMuscles:[`胸大肌`,`肱三头肌`],muscleNote:`胸大肌、肱三头肌`,floor:2,zone:`A`,category:`machine`,nameStatus:`沿用此前识别`,modelStatus:`待核`,locationStatus:`示意位置，未实测`,bounds:{x:377.5,y:450,width:105,height:115},parentId:null,photoPaths:[]},{id:`eq-02`,displayCode:`A10`,legacyCodes:[`02`],name:`过顶臂屈伸机`,actionName:`器械过顶臂屈伸`,primaryMuscles:[`肱三头肌`],muscleNote:`肱三头肌`,floor:2,zone:`A`,category:`machine`,nameStatus:`沿用此前识别`,modelStatus:`待核`,locationStatus:`示意位置，未实测`,bounds:{x:500,y:450,width:80,height:115},parentId:null,photoPaths:[]},{id:`eq-12`,displayCode:`B01`,legacyCodes:[`12`],name:`提踵机`,weightMode:`plates`,actionName:`器械提踵`,primaryMuscles:[`小腿肌群（暂定）`],muscleNote:`小腿肌群（暂定）`,floor:2,zone:`B`,category:`machine`,nameStatus:`待核`,modelStatus:`待核`,locationStatus:`示意位置，未实测`,bounds:{x:630,y:155,width:90,height:115},parentId:null,photoPaths:[]},{id:`eq-03`,displayCode:`B02`,legacyCodes:[`03`],name:`综合训练器`,suggestedMoves:[`lat-pulldown`,`seated-cable-row`,`cable-lateral-raise`,`pull-up`],primaryMuscles:[`多肌群`],muscleNote:`多肌群`,floor:2,zone:`B`,category:`machine`,nameStatus:`沿用此前识别`,modelStatus:`待核`,locationStatus:`示意位置，未实测`,bounds:{x:627,y:450,width:306,height:155},parentId:null,photoPaths:[]},{id:`eq-03b`,displayCode:`B02-1`,legacyCodes:[`03B`],name:`坐姿绳索划船`,suggestedMoves:[`seated-cable-row`],primaryMuscles:[`背阔肌`,`中背部`],muscleNote:`背阔肌、中背部`,floor:2,zone:`B`,category:`station`,nameStatus:`沿用此前识别`,modelStatus:`待核`,locationStatus:`示意位置，未实测`,bounds:{x:633,y:480,width:76,height:43},parentId:`eq-03`,photoPaths:[]},{id:`eq-03a-1`,displayCode:`B02-2`,legacyCodes:[`03A-1`],name:`高位下拉（楼梯侧）`,suggestedMoves:[`lat-pulldown`],primaryMuscles:[`背阔肌`,`肱二头肌`],muscleNote:`背阔肌、肱二头肌`,floor:2,zone:`B`,category:`station`,nameStatus:`沿用此前识别`,modelStatus:`待核`,locationStatus:`示意位置，未实测`,bounds:{x:715,y:550,width:84,height:43},parentId:`eq-03`,photoPaths:[]},{id:`eq-03a-2`,displayCode:`B02-3`,legacyCodes:[`03A-2`],name:`高位下拉（③柱侧）`,suggestedMoves:[`lat-pulldown`],primaryMuscles:[`背阔肌`,`肱二头肌`],muscleNote:`背阔肌、肱二头肌`,floor:2,zone:`B`,category:`station`,nameStatus:`沿用此前识别`,modelStatus:`待核`,locationStatus:`示意位置，未实测`,bounds:{x:822.5,y:480,width:103,height:43},parentId:`eq-03`,photoPaths:[]},{id:`eq-03d`,displayCode:`B02-4`,legacyCodes:[`03D`],name:`双端绳索及引体向上`,suggestedMoves:[`cable-fly`,`cable-lateral-raise`,`pull-up`,`triceps-pushdown`],primaryMuscles:[`多肌群`],muscleNote:`多肌群`,floor:2,zone:`B`,category:`station`,nameStatus:`沿用此前识别`,modelStatus:`待核`,locationStatus:`示意位置，未实测`,bounds:{x:738,y:155,width:38,height:292},parentId:`eq-03`,photoPaths:[]},{id:`eq-13`,displayCode:`B03`,legacyCodes:[`13`],name:`胸托划船机`,actionName:`胸托划船`,primaryMuscles:[`背阔肌`,`中背部`],muscleNote:`背阔肌、中背部`,floor:2,zone:`B`,category:`machine`,nameStatus:`沿用此前识别`,modelStatus:`待核`,locationStatus:`示意位置，未实测`,bounds:{x:782.5,y:155,width:85,height:115},parentId:null,photoPaths:[]},{id:`eq-14`,displayCode:`B04`,legacyCodes:[`14`],name:`辅助引体向上机`,suggestedMoves:[`assisted-pull-up`,`assisted-dip`],weightMode:`assisted`,primaryMuscles:[`背阔肌`,`肱二头肌`,`胸大肌`,`肱三头肌`],muscleNote:`背阔肌、肱二头肌（辅助引体）；胸大肌、肱三头肌（臂屈伸）`,floor:2,zone:`B`,category:`machine`,nameStatus:`沿用此前识别`,modelStatus:`待核`,locationStatus:`示意位置，未实测`,bounds:{x:878,y:155,width:80,height:115},parentId:null,photoPaths:[]},{id:`eq-15`,displayCode:`B05`,legacyCodes:[`15`],name:`坐姿腿弯举机`,suggestedMoves:[`seated-leg-curl`],primaryMuscles:[`腘绳肌`],muscleNote:`腘绳肌`,floor:2,zone:`B`,category:`machine`,nameStatus:`现场确认`,modelStatus:`待核`,locationStatus:`示意位置，未实测`,bounds:{x:1005,y:155,width:110,height:115},parentId:null,photoPaths:[]},{id:`eq-17`,displayCode:`B06`,legacyCodes:[`17`],name:`坐姿推胸机`,actionName:`坐姿器械推胸`,primaryMuscles:[`胸大肌`,`肱三头肌`],muscleNote:`胸大肌、肱三头肌`,floor:2,zone:`B`,category:`machine`,nameStatus:`沿用此前识别`,modelStatus:`待核`,locationStatus:`示意位置，未实测`,bounds:{x:1127.5,y:155,width:105,height:115},parentId:null,photoPaths:[]},{id:`eq-21`,displayCode:`B07`,legacyCodes:[`21`],name:`髋内收外展机`,suggestedMoves:[`hip-adduction`,`hip-abduction`],primaryMuscles:[`髋内收肌`,`臀中肌`],muscleNote:`髋内收肌、臀中肌`,floor:2,zone:`B`,category:`machine`,nameStatus:`沿用此前识别`,modelStatus:`待核`,locationStatus:`示意位置，未实测`,bounds:{x:1243,y:155,width:90,height:115},parentId:null,photoPaths:[]},{id:`eq-22`,displayCode:`C01`,legacyCodes:[`22`],name:`分动下拉机`,suggestedMoves:[`lat-pulldown`],primaryMuscles:[`背阔肌`,`肱二头肌`],muscleNote:`背阔肌、肱二头肌`,floor:2,zone:`C`,category:`machine`,nameStatus:`沿用此前识别`,modelStatus:`待核`,locationStatus:`示意位置，未实测`,bounds:{x:1347.5,y:155,width:125,height:115},parentId:null,photoPaths:[]},{id:`eq-24`,displayCode:`C02`,legacyCodes:[`24`],name:`宽握下拉机`,actionName:`宽握高位下拉`,primaryMuscles:[`背阔肌`,`肱二头肌`],muscleNote:`背阔肌、肱二头肌`,floor:2,zone:`C`,category:`machine`,nameStatus:`沿用此前识别`,modelStatus:`待核`,locationStatus:`示意位置，未实测`,bounds:{x:1562.5,y:155,width:125,height:115},parentId:null,photoPaths:[]},{id:`eq-25`,displayCode:`C03`,legacyCodes:[`25`],name:`T杠划船机`,actionName:`T 杠划船`,primaryMuscles:[`背阔肌`,`中背部`],muscleNote:`背阔肌、中背部`,floor:2,zone:`C`,category:`machine`,nameStatus:`待核`,modelStatus:`待核`,locationStatus:`示意位置，未实测`,bounds:{x:1750,y:155,width:100,height:115},parentId:null,photoPaths:[],weightMode:`plates`},{id:`eq-23`,displayCode:`C04`,legacyCodes:[`23`],name:`前置下拉机`,suggestedMoves:[`lat-pulldown`],primaryMuscles:[`背阔肌`,`肱二头肌`],muscleNote:`背阔肌、肱二头肌`,floor:2,zone:`C`,category:`machine`,nameStatus:`沿用此前识别`,modelStatus:`待核`,locationStatus:`示意位置，未实测`,bounds:{x:1347.5,y:450,width:125,height:125},parentId:null,photoPaths:[]},{id:`eq-26`,displayCode:`C05`,legacyCodes:[`26`],name:`臀部推蹬机`,actionName:`器械臀部推蹬`,primaryMuscles:[`臀大肌`,`股四头肌`],muscleNote:`臀大肌、股四头肌`,floor:2,zone:`C`,category:`machine`,nameStatus:`沿用此前识别`,modelStatus:`待核`,locationStatus:`示意位置，未实测`,bounds:{x:1547.5,y:420,width:155,height:155},parentId:null,photoPaths:[],weightMode:`plates`},{id:`eq-27`,displayCode:`C06`,legacyCodes:[`27`],name:`绳索划船机`,suggestedMoves:[`seated-cable-row`],primaryMuscles:[`背阔肌`,`中背部`],muscleNote:`背阔肌、中背部`,floor:2,zone:`C`,category:`machine`,nameStatus:`沿用此前识别`,modelStatus:`待核`,locationStatus:`示意位置，未实测`,bounds:{x:1745,y:410,width:110,height:165},parentId:null,photoPaths:[]},{id:`eq-20`,displayCode:`D01`,legacyCodes:[`20`],name:`独立龙门架`,suggestedMoves:[`cable-fly`,`cable-lateral-raise`,`triceps-pushdown`,`face-pull`],primaryMuscles:[`多肌群`],muscleNote:`多肌群`,floor:2,zone:`D`,category:`machine`,nameStatus:`沿用此前识别`,modelStatus:`待核`,locationStatus:`示意位置，未实测`,bounds:{x:255,y:680,width:110,height:120},parentId:null,photoPaths:[]},{id:`eq-01`,displayCode:`D02`,legacyCodes:[`01`],name:`分动下拉机`,suggestedMoves:[`lat-pulldown`],primaryMuscles:[`背阔肌`,`肱二头肌`],muscleNote:`背阔肌、肱二头肌`,floor:2,zone:`D`,category:`machine`,nameStatus:`沿用此前识别`,modelStatus:`待核`,locationStatus:`示意位置，未实测`,bounds:{x:380,y:680,width:100,height:120},parentId:null,photoPaths:[]},{id:`eq-04`,displayCode:`D03`,legacyCodes:[`04`],name:`站姿侧平举机`,actionName:`器械侧平举`,primaryMuscles:[`三角肌中束`],muscleNote:`三角肌中束`,floor:2,zone:`D`,category:`machine`,nameStatus:`沿用此前识别`,modelStatus:`待核`,locationStatus:`示意位置，未实测`,bounds:{x:502.5,y:680,width:115,height:120},parentId:null,photoPaths:[]},{id:`eq-05`,displayCode:`D04`,legacyCodes:[`05`],name:`蝴蝶夹胸／反向飞鸟机`,suggestedMoves:[`pec-deck-fly`,`machine-reverse-fly`],primaryMuscles:[`胸大肌`,`三角肌后束`],muscleNote:`胸大肌、三角肌后束`,floor:2,zone:`D`,category:`machine`,nameStatus:`沿用此前识别`,modelStatus:`待核`,locationStatus:`示意位置，未实测`,bounds:{x:630,y:680,width:120,height:120},parentId:null,photoPaths:[]},{id:`eq-06`,displayCode:`D05`,legacyCodes:[`06`],name:`坐姿侧平举机`,actionName:`器械侧平举`,primaryMuscles:[`三角肌中束`],muscleNote:`三角肌中束`,floor:2,zone:`D`,category:`machine`,nameStatus:`沿用此前识别`,modelStatus:`待核`,locationStatus:`示意位置，未实测`,bounds:{x:767.5,y:680,width:115,height:120},parentId:null,photoPaths:[]},{id:`eq-38`,displayCode:`E01`,legacyCodes:[`38`],name:`腰带深蹲机`,actionName:`腰带深蹲`,primaryMuscles:[`股四头肌`,`臀大肌`],muscleNote:`股四头肌、臀大肌`,floor:2,zone:`E`,category:`machine`,nameStatus:`沿用此前识别`,modelStatus:`待核`,locationStatus:`示意位置，未实测`,bounds:{x:917.5,y:625,width:85,height:165},parentId:null,photoPaths:[],weightMode:`plates`},{id:`eq-16`,displayCode:`E02`,legacyCodes:[`16`],name:`臀桥机`,actionName:`器械臀桥`,primaryMuscles:[`臀大肌`],muscleNote:`臀大肌`,floor:2,zone:`E`,category:`machine`,nameStatus:`沿用此前识别`,modelStatus:`待核`,locationStatus:`示意位置，未实测`,bounds:{x:995,y:450,width:130,height:120},parentId:null,photoPaths:[],weightMode:`plates`},{id:`eq-18`,displayCode:`E03`,legacyCodes:[`18`],name:`臀部深蹲机`,actionName:`臀部深蹲`,primaryMuscles:[`臀大肌`],muscleNote:`臀大肌为主，股四头肌协同`,floor:2,zone:`E`,category:`machine`,nameStatus:`已确认`,modelStatus:`待核`,locationStatus:`示意位置，未实测`,bounds:{x:1137.5,y:450,width:105,height:120},parentId:null,photoPaths:[],weightMode:`plates`},{id:`eq-37`,displayCode:`E04`,legacyCodes:[`37`],name:`哈克深蹲机`,actionName:`哈克深蹲`,primaryMuscles:[`股四头肌`,`臀大肌（暂定）`],muscleNote:`股四头肌、臀大肌（暂定）`,floor:2,zone:`E`,category:`machine`,nameStatus:`待核`,modelStatus:`待核`,locationStatus:`示意位置，未实测`,bounds:{x:1007.5,y:625,width:105,height:145},parentId:null,photoPaths:[],weightMode:`plates`},{id:`eq-35`,displayCode:`E05`,legacyCodes:[`35`],name:`挂片夹胸机`,suggestedMoves:[`pec-deck-fly`],primaryMuscles:[`胸大肌（暂定）`],muscleNote:`胸大肌（暂定）`,floor:2,zone:`E`,category:`machine`,nameStatus:`待核`,modelStatus:`待核`,locationStatus:`示意位置，未实测`,bounds:{x:1135,y:625,width:110,height:130},parentId:null,photoPaths:[],weightMode:`plates`},{id:`eq-34`,displayCode:`E06`,legacyCodes:[`34`],name:`坐姿推胸机`,actionName:`坐姿器械推胸`,primaryMuscles:[`胸大肌`,`肱三头肌`],muscleNote:`胸大肌、肱三头肌`,floor:2,zone:`E`,category:`machine`,nameStatus:`已确认`,modelStatus:`待核`,locationStatus:`示意位置，未实测`,bounds:{x:1265,y:625,width:110,height:130},parentId:null,photoPaths:[]},{id:`eq-29`,displayCode:`F01`,legacyCodes:[`29`],name:`室内侧杠铃卧推架`,actionName:`平板杠铃卧推`,primaryMuscles:[`胸大肌`,`肱三头肌`],muscleNote:`胸大肌、肱三头肌`,floor:2,zone:`F`,category:`machine`,nameStatus:`沿用此前识别`,modelStatus:`待核`,locationStatus:`示意位置，未实测`,bounds:{x:1407.5,y:625,width:165,height:140},parentId:null,photoPaths:[]},{id:`eq-28`,displayCode:`F02`,legacyCodes:[`28`],name:`靠墙侧杠铃卧推架`,actionName:`平板杠铃卧推`,primaryMuscles:[`胸大肌`,`肱三头肌`],muscleNote:`胸大肌、肱三头肌`,floor:2,zone:`F`,category:`machine`,nameStatus:`沿用此前识别`,modelStatus:`待核`,locationStatus:`示意位置，未实测`,bounds:{x:1677.5,y:625,width:165,height:140},parentId:null,photoPaths:[]},{id:`eq-r01`,displayCode:`F03`,legacyCodes:[`R01`],name:`竖式杠铃杆收纳架`,primaryMuscles:[],muscleNote:`不适用`,floor:2,zone:`F`,category:`storage`,nameStatus:`沿用此前识别`,modelStatus:`待核`,locationStatus:`示意位置，未实测`,bounds:{x:1598,y:648,width:54,height:95},parentId:null,photoPaths:[]},{id:`eq-36`,displayCode:`G01`,legacyCodes:[`36`],name:`坐姿二头弯举机`,actionName:`器械弯举`,primaryMuscles:[`肱二头肌`],muscleNote:`肱二头肌`,floor:2,zone:`G`,category:`machine`,nameStatus:`沿用此前识别`,modelStatus:`待核`,locationStatus:`示意位置，未实测`,bounds:{x:916,y:949,width:108,height:115},parentId:null,photoPaths:[]},{id:`eq-31`,displayCode:`G02`,legacyCodes:[`31`],name:`哑铃区（两组）`,primaryMuscles:[`胸大肌`,`三角肌`,`背阔肌`,`肱二头肌`,`肱三头肌`,`股四头肌`,`腘绳肌`],muscleNote:`全身多肌群（胸、肩、背、臂、腿、臀）`,suggestedMoves:[`dumbbell-shoulder-press`,`dumbbell-curl`,`hammer-curl`,`dumbbell-extension`,`dumbbell-bench-press`,`dumbbell-incline-press`,`dumbbell-row`,`dumbbell-lateral-raise`,`goblet-squat`,`dumbbell-romanian-deadlift`],floor:2,zone:`G`,category:`free_weight_station`,nameStatus:`沿用此前识别`,modelStatus:`待核`,locationStatus:`示意位置，未实测`,bounds:{x:1038,y:985,width:371,height:79},parentId:null,photoPaths:[],quantity:2,subBounds:[{x:1038,y:985,width:182,height:79},{x:1227,y:985,width:182,height:79}]},{id:`eq-33a`,displayCode:`G03`,legacyCodes:[`33A`],name:`平板训练凳`,primaryMuscles:[`胸大肌`,`肱三头肌`],muscleNote:`胸大肌为主（配合哑铃卧推等）`,suggestedMoves:[`dumbbell-bench-press`],floor:2,zone:`G`,category:`movable_bench`,nameStatus:`沿用此前识别`,modelStatus:`待核`,locationStatus:`示意位置，未实测`,bounds:{x:1052,y:828,width:76,height:120},parentId:null,photoPaths:[]},{id:`eq-33b`,displayCode:`G04`,legacyCodes:[`33B`],name:`牧师凳`,actionName:`牧师凳弯举`,primaryMuscles:[`肱二头肌（暂定）`],muscleNote:`肱二头肌（暂定）`,floor:2,zone:`G`,category:`movable_bench`,nameStatus:`待核`,modelStatus:`待核`,locationStatus:`示意位置，未实测`,bounds:{x:1172,y:828,width:76,height:120},parentId:null,photoPaths:[]},{id:`eq-33c`,displayCode:`G05`,legacyCodes:[`33C`],name:`可调节训练凳`,primaryMuscles:[`胸大肌`,`三角肌`],muscleNote:`胸大肌、三角肌（配合上斜卧推、坐姿推肩等）`,suggestedMoves:[`dumbbell-shoulder-press`,`dumbbell-bench-press`,`dumbbell-incline-press`],floor:2,zone:`G`,category:`movable_bench`,nameStatus:`沿用此前识别`,modelStatus:`待核`,locationStatus:`示意位置，未实测`,bounds:{x:1292,y:828,width:76,height:120},parentId:null,photoPaths:[]},{id:`eq-32`,displayCode:`G06`,legacyCodes:[`32`],name:`固定重量杠铃区`,primaryMuscles:[`肱二头肌`,`背阔肌`,`三角肌`],muscleNote:`多肌群（臂、背、肩）`,suggestedMoves:[`barbell-curl`,`barbell-row`,`barbell-overhead-press`],floor:2,zone:`G`,category:`free_weight_station`,nameStatus:`沿用此前识别`,modelStatus:`待核`,locationStatus:`示意位置，未实测`,bounds:{x:1422,y:969,width:69,height:95},parentId:null,photoPaths:[]},{id:`eq-30b`,displayCode:`G07`,legacyCodes:[`30B`],name:`史密斯综合训练架`,suggestedMoves:[`smith-squat`,`smith-bench-press`,`smith-romanian-deadlift`],primaryMuscles:[`多肌群`],muscleNote:`多肌群`,floor:2,zone:`G`,category:`machine`,nameStatus:`沿用此前识别`,modelStatus:`待核`,locationStatus:`示意位置，未实测`,bounds:{x:1505,y:920,width:165,height:144},parentId:null,photoPaths:[]},{id:`eq-30a`,displayCode:`G08`,legacyCodes:[`30A`],name:`史密斯综合训练架`,suggestedMoves:[`smith-squat`,`smith-bench-press`,`smith-romanian-deadlift`],primaryMuscles:[`多肌群`],muscleNote:`多肌群`,floor:2,zone:`G`,category:`machine`,nameStatus:`沿用此前识别`,modelStatus:`待核`,locationStatus:`示意位置，未实测`,bounds:{x:1685,y:920,width:165,height:144},parentId:null,photoPaths:[]}],pending:[{legacyCode:`19`,note:`可能与18重复，保留待核记录，不单独绘制。`},{note:`早期记录其余未定位柱体，不虚构坐标。`}]},F=`<svg xmlns="http://www.w3.org/2000/svg" class="floorplan-drawing" viewBox="0 0 1920 1145" role="img" aria-label="二楼健身房示意图">
<title>二楼健身房 · 按训练部位编号</title>
<style>
  .floorplan-drawing text { font-family: var(--ep-font-family, system-ui), "PingFang SC", sans-serif; fill: var(--map-ink, #1b343c); }
  .equipment { cursor: pointer; }
  .ep-map-redraw { display:none; }
  .floorplan-drawing [data-map-text-role="code"] { font-weight: var(--ep-weight-semibold, 600); font-variant-numeric: tabular-nums; }
  .floorplan-drawing [data-map-text-role="area"] { font-weight: var(--ep-weight-semibold, 600); }
  .equipment:focus-visible > rect { stroke: var(--map-focus, #005ac8); stroke-width: 5; }
</style>
<rect width="1920" height="1145" rx="8" fill="var(--map-canvas, #fcfdfd)" style="fill:var(--map-floor, var(--map-canvas, #fcfdfd))"/>
<g id="architecture">
<path d="M30 65 V820 H500" stroke="var(--map-wall, #6b8190)" stroke-width="10" fill="none"/>
<text data-map-text-role="structure" x="110" y="844" font-size="15" text-anchor="middle" style="fill:var(--map-ink, #1b343c)">W02 底部实体墙</text>
<text data-map-text-role="structure" x="49" y="440" transform="rotate(-90 49 440)" text-anchor="middle" font-size="16">W01 最左侧实体墙</text>
<path d="M30 65 H230 M625 65 H935 M985 65 H1295 M1345 65 H1820" stroke="var(--map-window, #3177a3)" stroke-width="10" fill="none"/>
<path d="M230 65 H355 M575 65 H625 M935 65 V89 H985 V65 M1295 65 V89 H1345 V65" stroke="var(--map-wall, #6b8190)" stroke-width="8" fill="none"/>
<path d="M355 65 H575 M355 36 H575" stroke="var(--map-mirror, #765ba1)" stroke-width="8" fill="none"/>
<text data-map-text-role="structure" x="465" y="24" font-size="16" text-anchor="middle" style="fill:var(--map-mirror, #765ba1)">M02 顶部斜面镜</text>
<text data-map-text-role="structure" x="465" y="88" font-size="16" text-anchor="middle" style="fill:var(--map-mirror, #765ba1)">M01 镜墙</text>
<text data-map-text-role="structure" x="130" y="48" font-size="18" text-anchor="middle" style="fill:var(--map-window, #3177a3)">WIN01 窗户</text>
<text data-map-text-role="structure" x="780" y="48" font-size="18" text-anchor="middle" style="fill:var(--map-window, #3177a3)">WIN02 落地窗</text>
<text data-map-text-role="structure" x="1140" y="48" font-size="18" text-anchor="middle" style="fill:var(--map-window, #3177a3)">WIN03 落地窗</text>
<text data-map-text-role="structure" x="1582" y="48" font-size="18" text-anchor="middle" style="fill:var(--map-window, #3177a3)">WIN04 落地窗</text>
<path d="M710 56 V74" stroke="var(--map-glass, #8cb9d0)" stroke-width="4" fill="none"/>
<path d="M820 56 V74" stroke="var(--map-glass, #8cb9d0)" stroke-width="4" fill="none"/>
<path d="M1080 56 V74" stroke="var(--map-glass, #8cb9d0)" stroke-width="4" fill="none"/>
<path d="M1190 56 V74" stroke="var(--map-glass, #8cb9d0)" stroke-width="4" fill="none"/>
<path d="M1450 56 V74" stroke="var(--map-glass, #8cb9d0)" stroke-width="4" fill="none"/>
<path d="M1560 56 V74" stroke="var(--map-glass, #8cb9d0)" stroke-width="4" fill="none"/>
<path d="M1670 56 V74" stroke="var(--map-glass, #8cb9d0)" stroke-width="4" fill="none"/>
<path d="M1760 56 V74" stroke="var(--map-glass, #8cb9d0)" stroke-width="4" fill="none"/>
<rect x="580" y="61" width="40" height="33" rx="4" fill="var(--map-column, #dce5e9)" stroke="var(--map-wall, #6b8190)" stroke-width="2"/>
<rect x="575" y="104" width="50" height="31" rx="4" fill="var(--map-red-fill, #fae7e5)" stroke="var(--map-red-line, #b64d4d)" stroke-width="2"/>
<text data-map-text-role="structure" x="600" y="125" font-size="15" text-anchor="middle" style="fill:var(--map-ink, #1b343c)">FH01</text>
<path d="M600 138 V441" stroke="var(--map-wood-line, #896c42)" stroke-width="1.5" fill="none" stroke-dasharray="5 6"/>
<rect x="935" y="104" width="50" height="31" rx="4" fill="var(--map-red-fill, #fae7e5)" stroke="var(--map-red-line, #b64d4d)" stroke-width="2"/>
<text data-map-text-role="structure" x="960" y="125" font-size="15" text-anchor="middle" style="fill:var(--map-ink, #1b343c)">FH02</text>
<path d="M960 138 V441" stroke="var(--map-wood-line, #896c42)" stroke-width="1.5" fill="none" stroke-dasharray="5 6"/>
<rect x="1295" y="104" width="50" height="31" rx="4" fill="var(--map-red-fill, #fae7e5)" stroke="var(--map-red-line, #b64d4d)" stroke-width="2"/>
<text data-map-text-role="structure" x="1320" y="125" font-size="15" text-anchor="middle" style="fill:var(--map-ink, #1b343c)">FH03</text>
<path d="M1320 138 V441" stroke="var(--map-wood-line, #896c42)" stroke-width="1.5" fill="none" stroke-dasharray="5 6"/>
<text data-map-text-role="auxiliary" x="990" y="122" font-size="12" text-anchor="start" style="fill:var(--map-ink, #1b343c)">遥控器盒</text>
<text data-map-text-role="structure" x="1320" y="43" font-size="13" text-anchor="middle" style="fill:var(--map-wall, #6b8190)">W03 墙垛</text>
<rect x="1820" y="65" width="62" height="72" rx="4" fill="var(--map-column, #dce5e9)" stroke="var(--map-wall, #6b8190)" stroke-width="2"/>
<text data-map-text-role="structure" x="1851" y="95" font-size="15" text-anchor="middle" style="fill:var(--map-ink, #1b343c)">W04</text>
<text data-map-text-role="structure" x="1851" y="116" font-size="13" text-anchor="middle" style="fill:var(--map-ink, #1b343c)">墙垛</text>
<path d="M1882 65 H1890 V155" stroke="var(--map-gold-line, #986422)" stroke-width="4" fill="none" stroke-dasharray="6 5"/>
<path d="M1890 155 V470 H1872 V510 H1890 V820" stroke="var(--map-wall, #6b8190)" stroke-width="9" fill="none"/>
<path d="M1890 820 V1080" stroke="var(--map-gold-line, #986422)" stroke-width="5" fill="none" stroke-dasharray="6 5"/>
<text data-map-text-role="structure" x="1908" y="330" transform="rotate(90 1908 330)" font-size="16" text-anchor="middle">W05 实体墙</text>
<text data-map-text-role="structure" x="1860" y="499" font-size="12" text-anchor="end" style="fill:var(--map-ink, #1b343c)">W06</text>
<text data-map-text-role="structure" x="1875" y="847" font-size="12" text-anchor="end" style="fill:var(--map-gold-line, #986422)">W07</text>
<rect x="1850" y="151" width="32" height="39" rx="4" fill="var(--map-column, #dce5e9)" stroke="var(--map-wall, #6b8190)" stroke-width="2"/>
<text data-map-text-role="auxiliary" x="1866" y="167" font-size="9" text-anchor="middle" style="fill:var(--map-ink, #1b343c)">BIN01</text>
<text data-map-text-role="auxiliary" x="1866" y="181" font-size="10" text-anchor="middle" style="fill:var(--map-ink, #1b343c)">垃圾桶</text>
<rect x="206" y="475" width="28" height="64" rx="4" fill="var(--map-machine-fill, #d7e0e4)" stroke="var(--map-machine-line, #657c89)" stroke-width="2"/>
<text data-map-text-role="auxiliary" x="220" y="514" font-size="20" text-anchor="middle" style="fill:var(--map-ink, #1b343c)">1</text>
<text data-map-text-role="auxiliary" x="220" y="459" font-size="12" text-anchor="middle" style="fill:var(--map-ink, #1b343c)">蓝毛巾</text>
<rect x="586" y="475" width="28" height="64" rx="4" fill="var(--map-machine-fill, #d7e0e4)" stroke="var(--map-machine-line, #657c89)" stroke-width="2"/>
<text data-map-text-role="auxiliary" x="600" y="514" font-size="20" text-anchor="middle" style="fill:var(--map-ink, #1b343c)">2</text>
<text data-map-text-role="auxiliary" x="600" y="459" font-size="12" text-anchor="middle" style="fill:var(--map-ink, #1b343c)">②号柱</text>
<rect x="946" y="475" width="28" height="64" rx="4" fill="var(--map-machine-fill, #d7e0e4)" stroke="var(--map-machine-line, #657c89)" stroke-width="2"/>
<text data-map-text-role="auxiliary" x="960" y="514" font-size="20" text-anchor="middle" style="fill:var(--map-ink, #1b343c)">3</text>
<text data-map-text-role="auxiliary" x="960" y="459" font-size="12" text-anchor="middle" style="fill:var(--map-ink, #1b343c)">臀桥旁</text>
<rect x="1306" y="475" width="28" height="64" rx="4" fill="var(--map-machine-fill, #d7e0e4)" stroke="var(--map-machine-line, #657c89)" stroke-width="2"/>
<text data-map-text-role="auxiliary" x="1320" y="514" font-size="20" text-anchor="middle" style="fill:var(--map-ink, #1b343c)">4</text>
<text data-map-text-role="auxiliary" x="1320" y="459" font-size="12" text-anchor="middle" style="fill:var(--map-ink, #1b343c)">紫毛巾</text>
<rect x="1862" y="425" width="24" height="25" rx="4" fill="var(--map-column, #dce5e9)" stroke="var(--map-wall, #6b8190)" stroke-width="2"/>
<text data-map-text-role="structure" x="1874" y="442" font-size="8" text-anchor="middle" style="fill:var(--map-ink, #1b343c)">ELE01</text>
<rect x="1862" y="457" width="24" height="25" rx="4" fill="var(--map-column, #dce5e9)" stroke="var(--map-wall, #6b8190)" stroke-width="2"/>
<text data-map-text-role="structure" x="1874" y="474" font-size="8" text-anchor="middle" style="fill:var(--map-ink, #1b343c)">ELE02</text>
<path d="M500 820 H900" stroke="var(--map-window, #3177a3)" stroke-width="6" fill="none"/>
<rect x="500" y="830" width="400" height="95" rx="4" fill="var(--map-detail-fill, #f0f3f4)" stroke="var(--map-gold-line, #986422)" stroke-width="2" stroke-dasharray="6 5"/>
<path d="M508 838 V917" stroke="var(--map-detail-line, #98aab6)" stroke-width="1" fill="none"/>
<path d="M524 838 V917" stroke="var(--map-detail-line, #98aab6)" stroke-width="1" fill="none"/>
<path d="M540 838 V917" stroke="var(--map-detail-line, #98aab6)" stroke-width="1" fill="none"/>
<path d="M556 838 V917" stroke="var(--map-detail-line, #98aab6)" stroke-width="1" fill="none"/>
<path d="M572 838 V917" stroke="var(--map-detail-line, #98aab6)" stroke-width="1" fill="none"/>
<path d="M588 838 V917" stroke="var(--map-detail-line, #98aab6)" stroke-width="1" fill="none"/>
<path d="M604 838 V917" stroke="var(--map-detail-line, #98aab6)" stroke-width="1" fill="none"/>
<path d="M620 838 V917" stroke="var(--map-detail-line, #98aab6)" stroke-width="1" fill="none"/>
<path d="M636 838 V917" stroke="var(--map-detail-line, #98aab6)" stroke-width="1" fill="none"/>
<path d="M652 838 V917" stroke="var(--map-detail-line, #98aab6)" stroke-width="1" fill="none"/>
<path d="M668 838 V917" stroke="var(--map-detail-line, #98aab6)" stroke-width="1" fill="none"/>
<path d="M684 838 V917" stroke="var(--map-detail-line, #98aab6)" stroke-width="1" fill="none"/>
<path d="M700 838 V917" stroke="var(--map-detail-line, #98aab6)" stroke-width="1" fill="none"/>
<path d="M716 838 V917" stroke="var(--map-detail-line, #98aab6)" stroke-width="1" fill="none"/>
<path d="M732 838 V917" stroke="var(--map-detail-line, #98aab6)" stroke-width="1" fill="none"/>
<path d="M748 838 V917" stroke="var(--map-detail-line, #98aab6)" stroke-width="1" fill="none"/>
<path d="M764 838 V917" stroke="var(--map-detail-line, #98aab6)" stroke-width="1" fill="none"/>
<path d="M780 838 V917" stroke="var(--map-detail-line, #98aab6)" stroke-width="1" fill="none"/>
<path d="M796 838 V917" stroke="var(--map-detail-line, #98aab6)" stroke-width="1" fill="none"/>
<path d="M812 838 V917" stroke="var(--map-detail-line, #98aab6)" stroke-width="1" fill="none"/>
<path d="M828 838 V917" stroke="var(--map-detail-line, #98aab6)" stroke-width="1" fill="none"/>
<path d="M844 838 V917" stroke="var(--map-detail-line, #98aab6)" stroke-width="1" fill="none"/>
<path d="M860 838 V917" stroke="var(--map-detail-line, #98aab6)" stroke-width="1" fill="none"/>
<path d="M876 838 V917" stroke="var(--map-detail-line, #98aab6)" stroke-width="1" fill="none"/>
<path d="M892 838 V917" stroke="var(--map-detail-line, #98aab6)" stroke-width="1" fill="none"/>
<rect x="590" y="861.5" width="220" height="32" rx="4" fill="var(--map-neutral-fill, #edf2f5)" stroke="var(--map-neutral-line, #8295a1)" stroke-width="1"/>
<text data-map-text-role="structure" x="700" y="883.5" font-size="16" text-anchor="middle" style="fill:var(--map-ink, #1b343c)">ST01 楼梯开口</text>
<rect x="500" y="940" width="400" height="140" rx="4" fill="var(--map-detail-fill, #f0f3f4)" stroke="var(--map-gold-line, #986422)" stroke-width="2" stroke-dasharray="6 5"/>
<path d="M508 948 V1072" stroke="var(--map-detail-line, #98aab6)" stroke-width="1" fill="none"/>
<path d="M524 948 V1072" stroke="var(--map-detail-line, #98aab6)" stroke-width="1" fill="none"/>
<path d="M540 948 V1072" stroke="var(--map-detail-line, #98aab6)" stroke-width="1" fill="none"/>
<path d="M556 948 V1072" stroke="var(--map-detail-line, #98aab6)" stroke-width="1" fill="none"/>
<path d="M572 948 V1072" stroke="var(--map-detail-line, #98aab6)" stroke-width="1" fill="none"/>
<path d="M588 948 V1072" stroke="var(--map-detail-line, #98aab6)" stroke-width="1" fill="none"/>
<path d="M604 948 V1072" stroke="var(--map-detail-line, #98aab6)" stroke-width="1" fill="none"/>
<path d="M620 948 V1072" stroke="var(--map-detail-line, #98aab6)" stroke-width="1" fill="none"/>
<path d="M636 948 V1072" stroke="var(--map-detail-line, #98aab6)" stroke-width="1" fill="none"/>
<path d="M652 948 V1072" stroke="var(--map-detail-line, #98aab6)" stroke-width="1" fill="none"/>
<path d="M668 948 V1072" stroke="var(--map-detail-line, #98aab6)" stroke-width="1" fill="none"/>
<path d="M684 948 V1072" stroke="var(--map-detail-line, #98aab6)" stroke-width="1" fill="none"/>
<path d="M700 948 V1072" stroke="var(--map-detail-line, #98aab6)" stroke-width="1" fill="none"/>
<path d="M716 948 V1072" stroke="var(--map-detail-line, #98aab6)" stroke-width="1" fill="none"/>
<path d="M732 948 V1072" stroke="var(--map-detail-line, #98aab6)" stroke-width="1" fill="none"/>
<path d="M748 948 V1072" stroke="var(--map-detail-line, #98aab6)" stroke-width="1" fill="none"/>
<path d="M764 948 V1072" stroke="var(--map-detail-line, #98aab6)" stroke-width="1" fill="none"/>
<path d="M780 948 V1072" stroke="var(--map-detail-line, #98aab6)" stroke-width="1" fill="none"/>
<path d="M796 948 V1072" stroke="var(--map-detail-line, #98aab6)" stroke-width="1" fill="none"/>
<path d="M812 948 V1072" stroke="var(--map-detail-line, #98aab6)" stroke-width="1" fill="none"/>
<path d="M828 948 V1072" stroke="var(--map-detail-line, #98aab6)" stroke-width="1" fill="none"/>
<path d="M844 948 V1072" stroke="var(--map-detail-line, #98aab6)" stroke-width="1" fill="none"/>
<path d="M860 948 V1072" stroke="var(--map-detail-line, #98aab6)" stroke-width="1" fill="none"/>
<path d="M876 948 V1072" stroke="var(--map-detail-line, #98aab6)" stroke-width="1" fill="none"/>
<path d="M892 948 V1072" stroke="var(--map-detail-line, #98aab6)" stroke-width="1" fill="none"/>
<rect x="590" y="994.0" width="220" height="32" rx="4" fill="var(--map-neutral-fill, #edf2f5)" stroke="var(--map-neutral-line, #8295a1)" stroke-width="1"/>
<text data-map-text-role="structure" x="700" y="1016.0" font-size="16" text-anchor="middle" style="fill:var(--map-ink, #1b343c)">下层楼梯投影</text>
<path d="M915 838 V912 M908 904 L915 912 L922 904 M938 912 V838 M931 846 L938 838 L945 846" stroke="var(--map-green-line, #37896c)" stroke-width="2.5" fill="none"/>
<text data-map-text-role="structure" x="950" y="871" font-size="13" text-anchor="start" style="fill:var(--map-entry-line, #377a64)">上下楼口</text>
<path d="M900 940 V1080" stroke="var(--map-window, #3177a3)" stroke-width="5" fill="none" stroke-dasharray="7 4"/>
<path d="M900 1080 H1035" stroke="var(--map-wall, #6b8190)" stroke-width="9" fill="none"/>
<text data-map-text-role="structure" x="966" y="1103" font-size="13" text-anchor="middle" style="fill:var(--map-ink, #1b343c)">W08 实体墙</text>
<path d="M1035 1080 H1875 M1035 1098 H1875" stroke="var(--map-mirror, #765ba1)" stroke-width="8" fill="none"/>
<text data-map-text-role="structure" x="1455" y="1121" font-size="17" text-anchor="middle" style="fill:var(--map-mirror, #765ba1)">M03 大镜墙 / M04 顶部斜面镜</text>
<circle cx="1878" cy="1070" r="6" fill="var(--map-wall, #6b8190)"/>
<text data-map-text-role="auxiliary" x="1867" y="1061" font-size="11" text-anchor="end" style="fill:var(--map-ink, #1b343c)">监控／音箱</text>
</g>
<g id="map-orientation" class="ep-map-redraw" aria-hidden="true" fill="none" stroke-width="3">
<path d="M30 65 V820 H500 M30 65 H1820 M1882 65 H1890 V155 M1890 155 V470 H1872 V510 H1890 V1080 M900 1080 H1875"/>
<rect x="206" y="475" width="28" height="64" rx="4"/>
<rect x="586" y="475" width="28" height="64" rx="4"/>
<rect x="946" y="475" width="28" height="64" rx="4"/>
<rect x="1306" y="475" width="28" height="64" rx="4"/>
<rect x="500" y="830" width="400" height="95" rx="5"/>
<rect x="500" y="940" width="400" height="140" rx="5"/>
<path d="M525 855 H875 M525 875 H875 M525 895 H875 M525 965 H875 M525 990 H875 M525 1015 H875 M525 1040 H875"/>
<path d="M915 838 V912 M908 904 L915 912 L922 904 M938 912 V838 M931 846 L938 838 L945 846" stroke-width="4"/>
<text data-map-text-role="structure" x="700" y="907" font-size="25" stroke="none" text-anchor="middle">楼梯</text>
</g>
<g id="eq-09" class="equipment" data-code="A01" data-legacy="09" tabindex="0" role="button" aria-label="A01 腹部举腿机"><title>A01 腹部举腿机（原09）</title>
<rect x="57.5" y="155.0" width="105.0" height="110.0" rx="4" fill="var(--map-green-fill, #e3f2ec)" stroke="var(--map-entry-line, #377a64)" stroke-width="2"/>
<text data-map-text-role="code" x="110.0" y="202.0" font-size="22" text-anchor="middle" style="fill:var(--map-ink, #1b343c)">A01</text>
<text data-map-text-role="name" x="110.0" y="226.0" font-size="14" text-anchor="middle" style="fill:var(--map-ink, #1b343c)">腹部举腿机</text>
</g>
<g id="eq-08" class="equipment" data-code="A02" data-legacy="08" tabindex="0" role="button" aria-label="A02 胸托划船机"><title>A02 胸托划船机（原08）</title>
<rect x="360.0" y="155.0" width="100.0" height="110.0" rx="4" fill="var(--map-gold-fill, #fcf0d8)" stroke="var(--map-gold-line, #986422)" stroke-width="2" stroke-dasharray="6 4"/>
<text data-map-text-role="code" x="410.0" y="202.0" font-size="22" text-anchor="middle" style="fill:var(--map-ink, #1b343c)">A02</text>
<text data-map-text-role="name" x="410.0" y="226.0" font-size="13" text-anchor="middle" style="fill:var(--map-ink, #1b343c)">胸托划船机</text>
</g>
<g id="eq-07" class="equipment" data-code="A03" data-legacy="07" tabindex="0" role="button" aria-label="A03 二头弯举机"><title>A03 二头弯举机（原07）</title>
<rect x="482.5" y="155.0" width="95.0" height="110.0" rx="4" fill="var(--map-green-fill, #e3f2ec)" stroke="var(--map-entry-line, #377a64)" stroke-width="2"/>
<text data-map-text-role="code" x="530.0" y="202.0" font-size="22" text-anchor="middle" style="fill:var(--map-ink, #1b343c)">A03</text>
<text data-map-text-role="name" x="530.0" y="226.0" font-size="14" text-anchor="middle" style="fill:var(--map-ink, #1b343c)">二头弯举机</text>
</g>
<g id="eq-10" class="equipment" data-code="A04" data-legacy="10" tabindex="0" role="button" aria-label="A04 红色推胸机"><title>A04 红色推胸机（原10）</title>
<rect x="55.0" y="300.0" width="110.0" height="110.0" rx="4" fill="var(--map-green-fill, #e3f2ec)" stroke="var(--map-entry-line, #377a64)" stroke-width="2"/>
<path d="M63.0 309.0 H157.0" stroke="var(--map-red-accent, #ce5046)" stroke-width="5" fill="none"/>
<text data-map-text-role="code" x="110.0" y="347.0" font-size="22" text-anchor="middle" style="fill:var(--map-ink, #1b343c)">A04</text>
<text data-map-text-role="name" x="110.0" y="371.0" font-size="14" text-anchor="middle" style="fill:var(--map-ink, #1b343c)">红色推胸机</text>
</g>
<g id="eq-10b" class="equipment" data-code="A05" data-legacy="10B" tabindex="0" role="button" aria-label="A05 红色挂片式胸托划船机"><title>A05 红色挂片式胸托划船机（原10B）</title>
<rect x="255.0" y="300.0" width="110.0" height="110.0" rx="4" fill="var(--map-green-fill, #e3f2ec)" stroke="var(--map-entry-line, #377a64)" stroke-width="2"/>
<path d="M263.0 309.0 H357.0" stroke="var(--map-red-accent, #ce5046)" stroke-width="5" fill="none"/>
<text data-map-text-role="code" x="310.0" y="347.0" font-size="22" text-anchor="middle" style="fill:var(--map-ink, #1b343c)">A05</text>
<text data-map-text-role="name" x="310.0" y="371.0" font-size="14" text-anchor="middle" style="fill:var(--map-ink, #1b343c)">红色胸托划船</text>
</g>
<g id="eq-11" class="equipment" data-code="A06" data-legacy="11" tabindex="0" role="button" aria-label="A06 推肩机"><title>A06 推肩机（原11）</title>
<rect x="377.5" y="300.0" width="105.0" height="110.0" rx="4" fill="var(--map-gold-fill, #fcf0d8)" stroke="var(--map-gold-line, #986422)" stroke-width="2" stroke-dasharray="6 4"/>
<text data-map-text-role="code" x="430.0" y="347.0" font-size="22" text-anchor="middle" style="fill:var(--map-ink, #1b343c)">A06</text>
<text data-map-text-role="name" x="430.0" y="371.0" font-size="14" text-anchor="middle" style="fill:var(--map-ink, #1b343c)">推肩机</text>
</g>
<g id="eq-41" class="equipment" data-code="A07" data-legacy="41" tabindex="0" role="button" aria-label="A07 俯卧腿弯举机"><title>A07 俯卧腿弯举机（原41）</title>
<rect x="55.0" y="450.0" width="110.0" height="115.0" rx="4" fill="var(--map-green-fill, #e3f2ec)" stroke="var(--map-entry-line, #377a64)" stroke-width="2"/>
<text data-map-text-role="code" x="110.0" y="499.5" font-size="22" text-anchor="middle" style="fill:var(--map-ink, #1b343c)">A07</text>
<text data-map-text-role="name" x="110.0" y="523.5" font-size="14" text-anchor="middle" style="fill:var(--map-ink, #1b343c)">俯卧腿弯举</text>
</g>
<g id="eq-42" class="equipment" data-code="A08" data-legacy="42" tabindex="0" role="button" aria-label="A08 胸托划船机"><title>A08 胸托划船机（原42）</title>
<rect x="257.5" y="450.0" width="105.0" height="115.0" rx="4" fill="var(--map-green-fill, #e3f2ec)" stroke="var(--map-entry-line, #377a64)" stroke-width="2"/>
<text data-map-text-role="code" x="310.0" y="499.5" font-size="22" text-anchor="middle" style="fill:var(--map-ink, #1b343c)">A08</text>
<text data-map-text-role="name" x="310.0" y="523.5" font-size="14" text-anchor="middle" style="fill:var(--map-ink, #1b343c)">胸托划船机</text>
</g>
<g id="eq-43" class="equipment" data-code="A09" data-legacy="43" tabindex="0" role="button" aria-label="A09 坐姿推胸机"><title>A09 坐姿推胸机（原43）</title>
<rect x="377.5" y="450.0" width="105.0" height="115.0" rx="4" fill="var(--map-green-fill, #e3f2ec)" stroke="var(--map-entry-line, #377a64)" stroke-width="2"/>
<text data-map-text-role="code" x="430.0" y="499.5" font-size="22" text-anchor="middle" style="fill:var(--map-ink, #1b343c)">A09</text>
<text data-map-text-role="name" x="430.0" y="523.5" font-size="14" text-anchor="middle" style="fill:var(--map-ink, #1b343c)">坐姿推胸机</text>
</g>
<g id="eq-02" class="equipment" data-code="A10" data-legacy="02" tabindex="0" role="button" aria-label="A10 过顶臂屈伸机"><title>A10 过顶臂屈伸机（原02）</title>
<rect x="500.0" y="450.0" width="80.0" height="115.0" rx="4" fill="var(--map-green-fill, #e3f2ec)" stroke="var(--map-entry-line, #377a64)" stroke-width="2"/>
<text data-map-text-role="code" x="540.0" y="499.5" font-size="22" text-anchor="middle" style="fill:var(--map-ink, #1b343c)">A10</text>
<text data-map-text-role="name" x="540.0" y="523.5" font-size="13" text-anchor="middle" style="fill:var(--map-ink, #1b343c)">过顶臂屈伸</text>
</g>
<g id="eq-12" class="equipment" data-code="B01" data-legacy="12" tabindex="0" role="button" aria-label="B01 提踵机"><title>B01 提踵机（原12）</title>
<rect x="630.0" y="155.0" width="90.0" height="115.0" rx="4" fill="var(--map-gold-fill, #fcf0d8)" stroke="var(--map-gold-line, #986422)" stroke-width="2" stroke-dasharray="6 4"/>
<text data-map-text-role="code" x="675.0" y="204.5" font-size="22" text-anchor="middle" style="fill:var(--map-ink, #1b343c)">B01</text>
<text data-map-text-role="name" x="675.0" y="228.5" font-size="14" text-anchor="middle" style="fill:var(--map-ink, #1b343c)">提踵机</text>
</g>
<g id="eq-03" class="equipment" data-code="B02" data-legacy="03" tabindex="0" role="button" aria-label="B02 综合训练器"><title>B02 综合训练器（原03）</title>
<rect x="627.0" y="450.0" width="306.0" height="155.0" rx="4" fill="var(--map-soft-green, #edf6f1)" stroke="var(--map-entry-line, #377a64)" stroke-width="2"/>
<text data-map-text-role="code" x="780.0" y="469" font-size="16" text-anchor="middle" style="fill:var(--map-entry-line, #377a64)">B02 综合训练器</text>
<rect x="728" y="480" width="58" height="45" rx="4" fill="var(--map-neutral-line, #8295a1)" stroke="var(--map-wall, #6b8190)" stroke-width="2"/>
<text data-map-text-role="structure" x="757" y="508" font-size="12" text-anchor="middle" style="fill:var(--map-ink, #1b343c)">配重塔</text>
<path d="M709 502 H728 M786 502 H823 M757 525 V550" stroke="var(--map-entry-line, #377a64)" stroke-width="3" fill="none"/>
</g>
<g id="eq-03b" class="equipment" data-code="B02-1" data-legacy="03B" tabindex="0" role="button" aria-label="B02-1 坐姿绳索划船"><title>B02-1 坐姿绳索划船（原03B）</title>
<rect x="633.0" y="480.0" width="76.0" height="43.0" rx="4" fill="var(--map-green-fill, #e3f2ec)" stroke="var(--map-entry-line, #377a64)" stroke-width="2"/>
<text data-map-text-role="code" x="671.0" y="497.0" font-size="12" text-anchor="middle" style="fill:var(--map-ink, #1b343c)">B02-1</text>
<text data-map-text-role="name" x="671.0" y="513.0" font-size="12" text-anchor="middle" style="fill:var(--map-ink, #1b343c)">划船</text>
</g>
<g id="eq-03a-1" class="equipment" data-code="B02-2" data-legacy="03A-1" tabindex="0" role="button" aria-label="B02-2 高位下拉（楼梯侧）"><title>B02-2 高位下拉（楼梯侧）（原03A-1）</title>
<rect x="715.0" y="550.0" width="84.0" height="43.0" rx="4" fill="var(--map-green-fill, #e3f2ec)" stroke="var(--map-entry-line, #377a64)" stroke-width="2"/>
<text data-map-text-role="code" x="757.0" y="567.0" font-size="12" text-anchor="middle" style="fill:var(--map-ink, #1b343c)">B02-2</text>
<text data-map-text-role="name" x="757.0" y="583.0" font-size="12" text-anchor="middle" style="fill:var(--map-ink, #1b343c)">下拉</text>
</g>
<g id="eq-03a-2" class="equipment" data-code="B02-3" data-legacy="03A-2" tabindex="0" role="button" aria-label="B02-3 高位下拉（③柱侧）"><title>B02-3 高位下拉（③柱侧）（原03A-2）</title>
<rect x="822.5" y="480.0" width="103.0" height="43.0" rx="4" fill="var(--map-green-fill, #e3f2ec)" stroke="var(--map-entry-line, #377a64)" stroke-width="2"/>
<text data-map-text-role="code" x="874.0" y="497.0" font-size="12" text-anchor="middle" style="fill:var(--map-ink, #1b343c)">B02-3</text>
<text data-map-text-role="name" x="874.0" y="513.0" font-size="12" text-anchor="middle" style="fill:var(--map-ink, #1b343c)">下拉</text>
</g>
<g id="eq-03d" class="equipment" data-code="B02-4" data-legacy="03D" tabindex="0" role="button" aria-label="B02-4 双端绳索及引体向上"><title>B02-4 双端绳索及引体向上（原03D）</title>
<rect x="738.0" y="155.0" width="38.0" height="292.0" rx="4" fill="var(--map-green-fill, #e3f2ec)" stroke="var(--map-entry-line, #377a64)" stroke-width="2"/>
<path d="M757 165 V450" stroke="var(--map-entry-line, #377a64)" stroke-width="4" fill="none"/>
<rect x="731" y="165" width="52" height="25" rx="4" fill="var(--map-pale-green, #c5e3d5)" stroke="var(--map-entry-line, #377a64)" stroke-width="2"/>
<text data-map-text-role="structure" x="757" y="182" font-size="11" text-anchor="middle" style="fill:var(--map-ink, #1b343c)">绳索端</text>
<rect x="731" y="404" width="52" height="25" rx="4" fill="var(--map-pale-green, #c5e3d5)" stroke="var(--map-entry-line, #377a64)" stroke-width="2"/>
<text data-map-text-role="structure" x="757" y="421" font-size="11" text-anchor="middle" style="fill:var(--map-ink, #1b343c)">绳索端</text>
<rect x="719" y="286" width="76" height="50" rx="4" fill="var(--map-pale-green, #c5e3d5)" stroke="var(--map-entry-line, #377a64)" stroke-width="2"/>
<text data-map-text-role="code" x="757" y="306" font-size="15" text-anchor="middle" style="fill:var(--map-ink, #1b343c)">B02-4</text>
<text data-map-text-role="name" x="757" y="324" font-size="12" text-anchor="middle" style="fill:var(--map-ink, #1b343c)">引体向上</text>
</g>
<g id="eq-13" class="equipment" data-code="B03" data-legacy="13" tabindex="0" role="button" aria-label="B03 胸托划船机"><title>B03 胸托划船机（原13）</title>
<rect x="782.5" y="155.0" width="85.0" height="115.0" rx="4" fill="var(--map-green-fill, #e3f2ec)" stroke="var(--map-entry-line, #377a64)" stroke-width="2"/>
<text data-map-text-role="code" x="825.0" y="204.5" font-size="22" text-anchor="middle" style="fill:var(--map-ink, #1b343c)">B03</text>
<text data-map-text-role="name" x="825.0" y="228.5" font-size="14" text-anchor="middle" style="fill:var(--map-ink, #1b343c)">胸托划船机</text>
</g>
<g id="eq-14" class="equipment" data-code="B04" data-legacy="14" tabindex="0" role="button" aria-label="B04 辅助引体向上机"><title>B04 辅助引体向上机（原14）</title>
<rect x="878.0" y="155.0" width="80.0" height="115.0" rx="4" fill="var(--map-green-fill, #e3f2ec)" stroke="var(--map-entry-line, #377a64)" stroke-width="2"/>
<text data-map-text-role="code" x="918.0" y="204.5" font-size="22" text-anchor="middle" style="fill:var(--map-ink, #1b343c)">B04</text>
<text data-map-text-role="name" x="918.0" y="228.5" font-size="14" text-anchor="middle" style="fill:var(--map-ink, #1b343c)">辅助引体</text>
</g>
<g id="eq-15" class="equipment" data-code="B05" data-legacy="15" tabindex="0" role="button" aria-label="B05 坐姿腿弯举机"><title>B05 坐姿腿弯举机（原15）</title>
<rect x="1005.0" y="155.0" width="110.0" height="115.0" rx="4" fill="var(--map-green-fill, #e3f2ec)" stroke="var(--map-entry-line, #377a64)" stroke-width="2"/>
<text data-map-text-role="code" x="1060.0" y="204.5" font-size="22" text-anchor="middle" style="fill:var(--map-ink, #1b343c)">B05</text>
<text data-map-text-role="name" x="1060.0" y="228.5" font-size="14" text-anchor="middle" style="fill:var(--map-ink, #1b343c)">坐姿腿弯举机</text>
</g>
<g id="eq-17" class="equipment" data-code="B06" data-legacy="17" tabindex="0" role="button" aria-label="B06 坐姿推胸机"><title>B06 坐姿推胸机（原17）</title>
<rect x="1127.5" y="155.0" width="105.0" height="115.0" rx="4" fill="var(--map-green-fill, #e3f2ec)" stroke="var(--map-entry-line, #377a64)" stroke-width="2"/>
<text data-map-text-role="code" x="1180.0" y="204.5" font-size="22" text-anchor="middle" style="fill:var(--map-ink, #1b343c)">B06</text>
<text data-map-text-role="name" x="1180.0" y="228.5" font-size="14" text-anchor="middle" style="fill:var(--map-ink, #1b343c)">坐姿推胸机</text>
</g>
<g id="eq-21" class="equipment" data-code="B07" data-legacy="21" tabindex="0" role="button" aria-label="B07 髋内收外展机"><title>B07 髋内收外展机（原21）</title>
<rect x="1243.0" y="155.0" width="90.0" height="115.0" rx="4" fill="var(--map-green-fill, #e3f2ec)" stroke="var(--map-entry-line, #377a64)" stroke-width="2"/>
<text data-map-text-role="code" x="1288.0" y="204.5" font-size="22" text-anchor="middle" style="fill:var(--map-ink, #1b343c)">B07</text>
<text data-map-text-role="name" x="1288.0" y="228.5" font-size="14" text-anchor="middle" style="fill:var(--map-ink, #1b343c)">髋内收外展</text>
</g>
<g id="eq-22" class="equipment" data-code="C01" data-legacy="22" tabindex="0" role="button" aria-label="C01 分动下拉机"><title>C01 分动下拉机（原22）</title>
<rect x="1347.5" y="155.0" width="125.0" height="115.0" rx="4" fill="var(--map-green-fill, #e3f2ec)" stroke="var(--map-entry-line, #377a64)" stroke-width="2"/>
<text data-map-text-role="code" x="1410.0" y="204.5" font-size="22" text-anchor="middle" style="fill:var(--map-ink, #1b343c)">C01</text>
<text data-map-text-role="name" x="1410.0" y="228.5" font-size="14" text-anchor="middle" style="fill:var(--map-ink, #1b343c)">分动下拉机</text>
</g>
<g id="eq-24" class="equipment" data-code="C02" data-legacy="24" tabindex="0" role="button" aria-label="C02 宽握下拉机"><title>C02 宽握下拉机（原24）</title>
<rect x="1562.5" y="155.0" width="125.0" height="115.0" rx="4" fill="var(--map-green-fill, #e3f2ec)" stroke="var(--map-entry-line, #377a64)" stroke-width="2"/>
<text data-map-text-role="code" x="1625.0" y="204.5" font-size="22" text-anchor="middle" style="fill:var(--map-ink, #1b343c)">C02</text>
<text data-map-text-role="name" x="1625.0" y="228.5" font-size="14" text-anchor="middle" style="fill:var(--map-ink, #1b343c)">宽握下拉机</text>
</g>
<g id="eq-25" class="equipment" data-code="C03" data-legacy="25" tabindex="0" role="button" aria-label="C03 T杠划船机"><title>C03 T杠划船机（原25）</title>
<rect x="1750.0" y="155.0" width="100.0" height="115.0" rx="4" fill="var(--map-gold-fill, #fcf0d8)" stroke="var(--map-gold-line, #986422)" stroke-width="2" stroke-dasharray="6 4"/>
<text data-map-text-role="code" x="1800.0" y="204.5" font-size="22" text-anchor="middle" style="fill:var(--map-ink, #1b343c)">C03</text>
<text data-map-text-role="name" x="1800.0" y="228.5" font-size="14" text-anchor="middle" style="fill:var(--map-ink, #1b343c)">T杠划船</text>
</g>
<g id="eq-23" class="equipment" data-code="C04" data-legacy="23" tabindex="0" role="button" aria-label="C04 前置下拉机"><title>C04 前置下拉机（原23）</title>
<rect x="1347.5" y="450.0" width="125.0" height="125.0" rx="4" fill="var(--map-green-fill, #e3f2ec)" stroke="var(--map-entry-line, #377a64)" stroke-width="2"/>
<text data-map-text-role="code" x="1410.0" y="504.5" font-size="22" text-anchor="middle" style="fill:var(--map-ink, #1b343c)">C04</text>
<text data-map-text-role="name" x="1410.0" y="528.5" font-size="14" text-anchor="middle" style="fill:var(--map-ink, #1b343c)">前置下拉机</text>
</g>
<g id="eq-26" class="equipment" data-code="C05" data-legacy="26" tabindex="0" role="button" aria-label="C05 臀部推蹬机"><title>C05 臀部推蹬机（原26）</title>
<rect x="1547.5" y="420.0" width="155.0" height="155.0" rx="4" fill="var(--map-green-fill, #e3f2ec)" stroke="var(--map-entry-line, #377a64)" stroke-width="2"/>
<text data-map-text-role="code" x="1625.0" y="489.5" font-size="22" text-anchor="middle" style="fill:var(--map-ink, #1b343c)">C05</text>
<text data-map-text-role="name" x="1625.0" y="513.5" font-size="14" text-anchor="middle" style="fill:var(--map-ink, #1b343c)">臀部推蹬机</text>
</g>
<g id="eq-27" class="equipment" data-code="C06" data-legacy="27" tabindex="0" role="button" aria-label="C06 绳索划船机"><title>C06 绳索划船机（原27）</title>
<rect x="1745.0" y="410.0" width="110.0" height="165.0" rx="4" fill="var(--map-green-fill, #e3f2ec)" stroke="var(--map-entry-line, #377a64)" stroke-width="2"/>
<text data-map-text-role="code" x="1800.0" y="484.5" font-size="22" text-anchor="middle" style="fill:var(--map-ink, #1b343c)">C06</text>
<text data-map-text-role="name" x="1800.0" y="508.5" font-size="14" text-anchor="middle" style="fill:var(--map-ink, #1b343c)">绳索划船机</text>
</g>
<g id="eq-20" class="equipment" data-code="D01" data-legacy="20" tabindex="0" role="button" aria-label="D01 独立龙门架"><title>D01 独立龙门架（原20）</title>
<rect x="255.0" y="680.0" width="110.0" height="120.0" rx="4" fill="var(--map-green-fill, #e3f2ec)" stroke="var(--map-entry-line, #377a64)" stroke-width="2"/>
<text data-map-text-role="code" x="310.0" y="732.0" font-size="22" text-anchor="middle" style="fill:var(--map-ink, #1b343c)">D01</text>
<text data-map-text-role="name" x="310.0" y="756.0" font-size="14" text-anchor="middle" style="fill:var(--map-ink, #1b343c)">独立龙门架</text>
</g>
<g id="eq-01" class="equipment" data-code="D02" data-legacy="01" tabindex="0" role="button" aria-label="D02 分动下拉机"><title>D02 分动下拉机（原01）</title>
<rect x="380.0" y="680.0" width="100.0" height="120.0" rx="4" fill="var(--map-green-fill, #e3f2ec)" stroke="var(--map-entry-line, #377a64)" stroke-width="2"/>
<text data-map-text-role="code" x="430.0" y="732.0" font-size="22" text-anchor="middle" style="fill:var(--map-ink, #1b343c)">D02</text>
<text data-map-text-role="name" x="430.0" y="756.0" font-size="14" text-anchor="middle" style="fill:var(--map-ink, #1b343c)">分动下拉机</text>
</g>
<g id="eq-04" class="equipment" data-code="D03" data-legacy="04" tabindex="0" role="button" aria-label="D03 站姿侧平举机"><title>D03 站姿侧平举机（原04）</title>
<rect x="502.5" y="680.0" width="115.0" height="120.0" rx="4" fill="var(--map-green-fill, #e3f2ec)" stroke="var(--map-entry-line, #377a64)" stroke-width="2"/>
<text data-map-text-role="code" x="560.0" y="732.0" font-size="22" text-anchor="middle" style="fill:var(--map-ink, #1b343c)">D03</text>
<text data-map-text-role="name" x="560.0" y="756.0" font-size="14" text-anchor="middle" style="fill:var(--map-ink, #1b343c)">站姿侧平举</text>
</g>
<g id="eq-05" class="equipment" data-code="D04" data-legacy="05" tabindex="0" role="button" aria-label="D04 蝴蝶夹胸／反向飞鸟机"><title>D04 蝴蝶夹胸／反向飞鸟机（原05）</title>
<rect x="630.0" y="680.0" width="120.0" height="120.0" rx="4" fill="var(--map-green-fill, #e3f2ec)" stroke="var(--map-entry-line, #377a64)" stroke-width="2"/>
<text data-map-text-role="code" x="690.0" y="732.0" font-size="22" text-anchor="middle" style="fill:var(--map-ink, #1b343c)">D04</text>
<text data-map-text-role="name" x="690.0" y="756.0" font-size="14" text-anchor="middle" style="fill:var(--map-ink, #1b343c)">夹胸／飞鸟</text>
</g>
<g id="eq-06" class="equipment" data-code="D05" data-legacy="06" tabindex="0" role="button" aria-label="D05 坐姿侧平举机"><title>D05 坐姿侧平举机（原06）</title>
<rect x="767.5" y="680.0" width="115.0" height="120.0" rx="4" fill="var(--map-green-fill, #e3f2ec)" stroke="var(--map-entry-line, #377a64)" stroke-width="2"/>
<text data-map-text-role="code" x="825.0" y="732.0" font-size="22" text-anchor="middle" style="fill:var(--map-ink, #1b343c)">D05</text>
<text data-map-text-role="name" x="825.0" y="756.0" font-size="14" text-anchor="middle" style="fill:var(--map-ink, #1b343c)">坐姿侧平举</text>
</g>
<g id="eq-38" class="equipment" data-code="E01" data-legacy="38" tabindex="0" role="button" aria-label="E01 腰带深蹲机"><title>E01 腰带深蹲机（原38）</title>
<rect x="917.5" y="625.0" width="85.0" height="165.0" rx="4" fill="var(--map-green-fill, #e3f2ec)" stroke="var(--map-entry-line, #377a64)" stroke-width="2"/>
<text data-map-text-role="code" x="960.0" y="699.5" font-size="22" text-anchor="middle" style="fill:var(--map-ink, #1b343c)">E01</text>
<text data-map-text-role="name" x="960.0" y="723.5" font-size="14" text-anchor="middle" style="fill:var(--map-ink, #1b343c)">腰带深蹲机</text>
</g>
<g id="eq-16" class="equipment" data-code="E02" data-legacy="16" tabindex="0" role="button" aria-label="E02 臀桥机"><title>E02 臀桥机（原16）</title>
<rect x="995.0" y="450.0" width="130.0" height="120.0" rx="4" fill="var(--map-green-fill, #e3f2ec)" stroke="var(--map-entry-line, #377a64)" stroke-width="2"/>
<text data-map-text-role="code" x="1060.0" y="502.0" font-size="22" text-anchor="middle" style="fill:var(--map-ink, #1b343c)">E02</text>
<text data-map-text-role="name" x="1060.0" y="526.0" font-size="14" text-anchor="middle" style="fill:var(--map-ink, #1b343c)">臀桥机</text>
</g>
<g id="eq-18" class="equipment" data-code="E03" data-legacy="18" tabindex="0" role="button" aria-label="E03 臀部深蹲机"><title>E03 臀部深蹲机</title>
<rect x="1137.5" y="450.0" width="105.0" height="120.0" rx="4" fill="var(--map-green-fill, #e3f2ec)" stroke="var(--map-entry-line, #377a64)" stroke-width="2"/>
<text data-map-text-role="code" x="1190.0" y="502.0" font-size="22" text-anchor="middle" style="fill:var(--map-ink, #1b343c)">E03</text>
<text data-map-text-role="name" x="1190.0" y="526.0" font-size="14" text-anchor="middle" style="fill:var(--map-ink, #1b343c)">臀部深蹲机</text>
</g>
<g id="eq-37" class="equipment" data-code="E04" data-legacy="37" tabindex="0" role="button" aria-label="E04 哈克深蹲机"><title>E04 哈克深蹲机（原37）</title>
<rect x="1007.5" y="625.0" width="105.0" height="145.0" rx="4" fill="var(--map-gold-fill, #fcf0d8)" stroke="var(--map-gold-line, #986422)" stroke-width="2" stroke-dasharray="6 4"/>
<text data-map-text-role="code" x="1060.0" y="689.5" font-size="22" text-anchor="middle" style="fill:var(--map-ink, #1b343c)">E04</text>
<text data-map-text-role="name" x="1060.0" y="713.5" font-size="14" text-anchor="middle" style="fill:var(--map-ink, #1b343c)">哈克深蹲机</text>
</g>
<g id="eq-35" class="equipment" data-code="E05" data-legacy="35" tabindex="0" role="button" aria-label="E05 挂片夹胸机"><title>E05 挂片夹胸机（原35）</title>
<rect x="1135.0" y="625.0" width="110.0" height="130.0" rx="4" fill="var(--map-gold-fill, #fcf0d8)" stroke="var(--map-gold-line, #986422)" stroke-width="2" stroke-dasharray="6 4"/>
<text data-map-text-role="code" x="1190.0" y="682.0" font-size="22" text-anchor="middle" style="fill:var(--map-ink, #1b343c)">E05</text>
<text data-map-text-role="name" x="1190.0" y="706.0" font-size="14" text-anchor="middle" style="fill:var(--map-ink, #1b343c)">挂片夹胸机</text>
</g>
<g id="eq-34" class="equipment" data-code="E06" data-legacy="34" tabindex="0" role="button" aria-label="E06 坐姿推胸机"><title>E06 坐姿推胸机（原34）</title>
<rect x="1265.0" y="625.0" width="110.0" height="130.0" rx="4" fill="var(--map-green-fill, #e3f2ec)" stroke="var(--map-entry-line, #377a64)" stroke-width="2"/>
<text data-map-text-role="code" x="1320.0" y="682.0" font-size="22" text-anchor="middle" style="fill:var(--map-ink, #1b343c)">E06</text>
<text data-map-text-role="name" x="1320.0" y="706.0" font-size="14" text-anchor="middle" style="fill:var(--map-ink, #1b343c)">坐姿推胸机</text>
</g>
<g id="eq-29" class="equipment" data-code="F01" data-legacy="29" tabindex="0" role="button" aria-label="F01 室内侧杠铃卧推架"><title>F01 室内侧杠铃卧推架（原29）</title>
<rect x="1407.5" y="625.0" width="165.0" height="140.0" rx="4" fill="var(--map-green-fill, #e3f2ec)" stroke="var(--map-entry-line, #377a64)" stroke-width="2"/>
<text data-map-text-role="code" x="1490.0" y="650.0" font-size="24" text-anchor="middle" style="fill:var(--map-ink, #1b343c)">F01</text>
<path d="M1424.5 680.0 H1555.5" stroke="var(--map-wall, #6b8190)" stroke-width="5" fill="none"/>
<rect x="1477.0" y="661.0" width="26" height="70" rx="4" fill="var(--map-wall, #6b8190)" stroke="var(--map-wall, #6b8190)" stroke-width="0"/>
<text data-map-text-role="name" x="1490.0" y="753.0" font-size="14" text-anchor="middle" style="fill:var(--map-ink, #1b343c)">卧推架</text>
</g>
<g id="eq-28" class="equipment" data-code="F02" data-legacy="28" tabindex="0" role="button" aria-label="F02 靠墙侧杠铃卧推架"><title>F02 靠墙侧杠铃卧推架（原28）</title>
<rect x="1677.5" y="625.0" width="165.0" height="140.0" rx="4" fill="var(--map-green-fill, #e3f2ec)" stroke="var(--map-entry-line, #377a64)" stroke-width="2"/>
<text data-map-text-role="code" x="1760.0" y="650.0" font-size="24" text-anchor="middle" style="fill:var(--map-ink, #1b343c)">F02</text>
<path d="M1694.5 680.0 H1825.5" stroke="var(--map-wall, #6b8190)" stroke-width="5" fill="none"/>
<rect x="1747.0" y="661.0" width="26" height="70" rx="4" fill="var(--map-wall, #6b8190)" stroke="var(--map-wall, #6b8190)" stroke-width="0"/>
<text data-map-text-role="name" x="1760.0" y="753.0" font-size="14" text-anchor="middle" style="fill:var(--map-ink, #1b343c)">卧推架</text>
</g>
<g id="eq-r01" class="equipment" data-code="F03" data-legacy="R01" tabindex="0" role="button" aria-label="F03 竖式杠铃杆收纳架"><title>F03 竖式杠铃杆收纳架（原R01）</title>
<rect x="1598.0" y="648.0" width="54.0" height="95.0" rx="4" fill="var(--map-green-fill, #e3f2ec)" stroke="var(--map-entry-line, #377a64)" stroke-width="2"/>
<text data-map-text-role="code" x="1625.0" y="666.0" font-size="15" text-anchor="middle" style="fill:var(--map-ink, #1b343c)">F03</text>
<circle cx="1611.0" cy="681.0" r="5" fill="var(--map-wall, #6b8190)"/>
<circle cx="1625.0" cy="681.0" r="5" fill="var(--map-wall, #6b8190)"/>
<circle cx="1639.0" cy="681.0" r="5" fill="var(--map-wall, #6b8190)"/>
<circle cx="1611.0" cy="696.0" r="5" fill="var(--map-wall, #6b8190)"/>
<circle cx="1625.0" cy="696.0" r="5" fill="var(--map-wall, #6b8190)"/>
<circle cx="1639.0" cy="696.0" r="5" fill="var(--map-wall, #6b8190)"/>
<text data-map-text-role="auxiliary" x="1625.0" y="718.0" font-size="11" text-anchor="middle" style="fill:var(--map-ink, #1b343c)">杠铃杆</text>
<text data-map-text-role="auxiliary" x="1625.0" y="732.0" font-size="11" text-anchor="middle" style="fill:var(--map-ink, #1b343c)">收纳架</text>
</g>
<g id="eq-36" class="equipment" data-code="G01" data-legacy="36" tabindex="0" role="button" aria-label="G01 坐姿二头弯举机"><title>G01 坐姿二头弯举机（原36）</title>
<rect x="916.0" y="949.0" width="108.0" height="115.0" rx="4" fill="var(--map-green-fill, #e3f2ec)" stroke="var(--map-entry-line, #377a64)" stroke-width="2" stroke-dasharray="6 4"/>
<text data-map-text-role="code" x="970.0" y="998.5" font-size="22" text-anchor="middle" style="fill:var(--map-ink, #1b343c)">G01</text>
<text data-map-text-role="name" x="970.0" y="1022.5" font-size="14" text-anchor="middle" style="fill:var(--map-ink, #1b343c)">二头弯举机</text>
</g>
<g id="eq-31" class="equipment" data-code="G02" data-legacy="31" tabindex="0" role="button" aria-label="G02 哑铃区（两组）"><title>G02 哑铃区（两组）（原31）</title>
<rect x="1038" y="985.0" width="182" height="79.0" rx="4" fill="var(--map-green-fill, #e3f2ec)" stroke="var(--map-entry-line, #377a64)" stroke-width="2"/>
<rect x="1046" y="995.0" width="17" height="10" rx="4" fill="var(--map-muted-line, #768996)" stroke="var(--map-muted-line, #768996)" stroke-width="0"/>
<rect x="1046" y="1018.0" width="17" height="10" rx="4" fill="var(--map-muted-line, #768996)" stroke="var(--map-muted-line, #768996)" stroke-width="0"/>
<rect x="1046" y="1041.0" width="17" height="10" rx="4" fill="var(--map-muted-line, #768996)" stroke="var(--map-muted-line, #768996)" stroke-width="0"/>
<rect x="1067" y="995.0" width="17" height="10" rx="4" fill="var(--map-muted-line, #768996)" stroke="var(--map-muted-line, #768996)" stroke-width="0"/>
<rect x="1067" y="1018.0" width="17" height="10" rx="4" fill="var(--map-muted-line, #768996)" stroke="var(--map-muted-line, #768996)" stroke-width="0"/>
<rect x="1067" y="1041.0" width="17" height="10" rx="4" fill="var(--map-muted-line, #768996)" stroke="var(--map-muted-line, #768996)" stroke-width="0"/>
<rect x="1088" y="995.0" width="17" height="10" rx="4" fill="var(--map-muted-line, #768996)" stroke="var(--map-muted-line, #768996)" stroke-width="0"/>
<rect x="1088" y="1018.0" width="17" height="10" rx="4" fill="var(--map-muted-line, #768996)" stroke="var(--map-muted-line, #768996)" stroke-width="0"/>
<rect x="1088" y="1041.0" width="17" height="10" rx="4" fill="var(--map-muted-line, #768996)" stroke="var(--map-muted-line, #768996)" stroke-width="0"/>
<rect x="1109" y="995.0" width="17" height="10" rx="4" fill="var(--map-muted-line, #768996)" stroke="var(--map-muted-line, #768996)" stroke-width="0"/>
<rect x="1109" y="1018.0" width="17" height="10" rx="4" fill="var(--map-muted-line, #768996)" stroke="var(--map-muted-line, #768996)" stroke-width="0"/>
<rect x="1109" y="1041.0" width="17" height="10" rx="4" fill="var(--map-muted-line, #768996)" stroke="var(--map-muted-line, #768996)" stroke-width="0"/>
<rect x="1130" y="995.0" width="17" height="10" rx="4" fill="var(--map-muted-line, #768996)" stroke="var(--map-muted-line, #768996)" stroke-width="0"/>
<rect x="1130" y="1018.0" width="17" height="10" rx="4" fill="var(--map-muted-line, #768996)" stroke="var(--map-muted-line, #768996)" stroke-width="0"/>
<rect x="1130" y="1041.0" width="17" height="10" rx="4" fill="var(--map-muted-line, #768996)" stroke="var(--map-muted-line, #768996)" stroke-width="0"/>
<rect x="1151" y="995.0" width="17" height="10" rx="4" fill="var(--map-muted-line, #768996)" stroke="var(--map-muted-line, #768996)" stroke-width="0"/>
<rect x="1151" y="1018.0" width="17" height="10" rx="4" fill="var(--map-muted-line, #768996)" stroke="var(--map-muted-line, #768996)" stroke-width="0"/>
<rect x="1151" y="1041.0" width="17" height="10" rx="4" fill="var(--map-muted-line, #768996)" stroke="var(--map-muted-line, #768996)" stroke-width="0"/>
<rect x="1172" y="995.0" width="17" height="10" rx="4" fill="var(--map-muted-line, #768996)" stroke="var(--map-muted-line, #768996)" stroke-width="0"/>
<rect x="1172" y="1018.0" width="17" height="10" rx="4" fill="var(--map-muted-line, #768996)" stroke="var(--map-muted-line, #768996)" stroke-width="0"/>
<rect x="1172" y="1041.0" width="17" height="10" rx="4" fill="var(--map-muted-line, #768996)" stroke="var(--map-muted-line, #768996)" stroke-width="0"/>
<rect x="1193" y="995.0" width="17" height="10" rx="4" fill="var(--map-muted-line, #768996)" stroke="var(--map-muted-line, #768996)" stroke-width="0"/>
<rect x="1193" y="1018.0" width="17" height="10" rx="4" fill="var(--map-muted-line, #768996)" stroke="var(--map-muted-line, #768996)" stroke-width="0"/>
<rect x="1193" y="1041.0" width="17" height="10" rx="4" fill="var(--map-muted-line, #768996)" stroke="var(--map-muted-line, #768996)" stroke-width="0"/>
<rect data-map-footprint="true" x="1227" y="985.0" width="182" height="79.0" rx="4" fill="var(--map-green-fill, #e3f2ec)" stroke="var(--map-entry-line, #377a64)" stroke-width="2"/>
<rect x="1235" y="995.0" width="17" height="10" rx="4" fill="var(--map-muted-line, #768996)" stroke="var(--map-muted-line, #768996)" stroke-width="0"/>
<rect x="1235" y="1018.0" width="17" height="10" rx="4" fill="var(--map-muted-line, #768996)" stroke="var(--map-muted-line, #768996)" stroke-width="0"/>
<rect x="1235" y="1041.0" width="17" height="10" rx="4" fill="var(--map-muted-line, #768996)" stroke="var(--map-muted-line, #768996)" stroke-width="0"/>
<rect x="1256" y="995.0" width="17" height="10" rx="4" fill="var(--map-muted-line, #768996)" stroke="var(--map-muted-line, #768996)" stroke-width="0"/>
<rect x="1256" y="1018.0" width="17" height="10" rx="4" fill="var(--map-muted-line, #768996)" stroke="var(--map-muted-line, #768996)" stroke-width="0"/>
<rect x="1256" y="1041.0" width="17" height="10" rx="4" fill="var(--map-muted-line, #768996)" stroke="var(--map-muted-line, #768996)" stroke-width="0"/>
<rect x="1277" y="995.0" width="17" height="10" rx="4" fill="var(--map-muted-line, #768996)" stroke="var(--map-muted-line, #768996)" stroke-width="0"/>
<rect x="1277" y="1018.0" width="17" height="10" rx="4" fill="var(--map-muted-line, #768996)" stroke="var(--map-muted-line, #768996)" stroke-width="0"/>
<rect x="1277" y="1041.0" width="17" height="10" rx="4" fill="var(--map-muted-line, #768996)" stroke="var(--map-muted-line, #768996)" stroke-width="0"/>
<rect x="1298" y="995.0" width="17" height="10" rx="4" fill="var(--map-muted-line, #768996)" stroke="var(--map-muted-line, #768996)" stroke-width="0"/>
<rect x="1298" y="1018.0" width="17" height="10" rx="4" fill="var(--map-muted-line, #768996)" stroke="var(--map-muted-line, #768996)" stroke-width="0"/>
<rect x="1298" y="1041.0" width="17" height="10" rx="4" fill="var(--map-muted-line, #768996)" stroke="var(--map-muted-line, #768996)" stroke-width="0"/>
<rect x="1319" y="995.0" width="17" height="10" rx="4" fill="var(--map-muted-line, #768996)" stroke="var(--map-muted-line, #768996)" stroke-width="0"/>
<rect x="1319" y="1018.0" width="17" height="10" rx="4" fill="var(--map-muted-line, #768996)" stroke="var(--map-muted-line, #768996)" stroke-width="0"/>
<rect x="1319" y="1041.0" width="17" height="10" rx="4" fill="var(--map-muted-line, #768996)" stroke="var(--map-muted-line, #768996)" stroke-width="0"/>
<rect x="1340" y="995.0" width="17" height="10" rx="4" fill="var(--map-muted-line, #768996)" stroke="var(--map-muted-line, #768996)" stroke-width="0"/>
<rect x="1340" y="1018.0" width="17" height="10" rx="4" fill="var(--map-muted-line, #768996)" stroke="var(--map-muted-line, #768996)" stroke-width="0"/>
<rect x="1340" y="1041.0" width="17" height="10" rx="4" fill="var(--map-muted-line, #768996)" stroke="var(--map-muted-line, #768996)" stroke-width="0"/>
<rect x="1361" y="995.0" width="17" height="10" rx="4" fill="var(--map-muted-line, #768996)" stroke="var(--map-muted-line, #768996)" stroke-width="0"/>
<rect x="1361" y="1018.0" width="17" height="10" rx="4" fill="var(--map-muted-line, #768996)" stroke="var(--map-muted-line, #768996)" stroke-width="0"/>
<rect x="1361" y="1041.0" width="17" height="10" rx="4" fill="var(--map-muted-line, #768996)" stroke="var(--map-muted-line, #768996)" stroke-width="0"/>
<rect x="1382" y="995.0" width="17" height="10" rx="4" fill="var(--map-muted-line, #768996)" stroke="var(--map-muted-line, #768996)" stroke-width="0"/>
<rect x="1382" y="1018.0" width="17" height="10" rx="4" fill="var(--map-muted-line, #768996)" stroke="var(--map-muted-line, #768996)" stroke-width="0"/>
<rect x="1382" y="1041.0" width="17" height="10" rx="4" fill="var(--map-muted-line, #768996)" stroke="var(--map-muted-line, #768996)" stroke-width="0"/>
<text data-map-text-role="code" x="1223.5" y="975.0" font-size="16" text-anchor="middle" style="fill:var(--map-entry-line, #377a64)">G02 哑铃区（两组）</text>
</g>
<g id="eq-33a" class="equipment" data-code="G03" data-legacy="33A" tabindex="0" role="button" aria-label="G03 平板训练凳"><title>G03 平板训练凳（原33A）</title>
<rect x="1052.0" y="828.0" width="76.0" height="120.0" rx="4" fill="var(--map-green-fill, #e3f2ec)" stroke="var(--map-entry-line, #377a64)" stroke-width="2" stroke-dasharray="6 4"/>
<text data-map-text-role="code" x="1090.0" y="880.0" font-size="18" text-anchor="middle" style="fill:var(--map-ink, #1b343c)">G03</text>
<text data-map-text-role="name" x="1090.0" y="904.0" font-size="12" text-anchor="middle" style="fill:var(--map-ink, #1b343c)">平板训练凳</text>
</g>
<g id="eq-33b" class="equipment" data-code="G04" data-legacy="33B" tabindex="0" role="button" aria-label="G04 牧师凳"><title>G04 牧师凳（原33B）</title>
<rect x="1172.0" y="828.0" width="76.0" height="120.0" rx="4" fill="var(--map-gold-fill, #fcf0d8)" stroke="var(--map-gold-line, #986422)" stroke-width="2" stroke-dasharray="6 4"/>
<text data-map-text-role="code" x="1210.0" y="880.0" font-size="18" text-anchor="middle" style="fill:var(--map-ink, #1b343c)">G04</text>
<text data-map-text-role="name" x="1210.0" y="904.0" font-size="14" text-anchor="middle" style="fill:var(--map-ink, #1b343c)">牧师凳</text>
</g>
<g id="eq-33c" class="equipment" data-code="G05" data-legacy="33C" tabindex="0" role="button" aria-label="G05 可调节训练凳"><title>G05 可调节训练凳（原33C）</title>
<rect x="1292.0" y="828.0" width="76.0" height="120.0" rx="4" fill="var(--map-green-fill, #e3f2ec)" stroke="var(--map-entry-line, #377a64)" stroke-width="2" stroke-dasharray="6 4"/>
<text data-map-text-role="code" x="1330.0" y="880.0" font-size="18" text-anchor="middle" style="fill:var(--map-ink, #1b343c)">G05</text>
<text data-map-text-role="auxiliary" x="1330.0" y="904.0" font-size="10" text-anchor="middle" style="fill:var(--map-ink, #1b343c)">可调节训练凳</text>
</g>
<g id="eq-32" class="equipment" data-code="G06" data-legacy="32" tabindex="0" role="button" aria-label="G06 固定重量杠铃区"><title>G06 固定重量杠铃区（原32）</title>
<rect x="1422.0" y="969.0" width="69.0" height="95.0" rx="4" fill="var(--map-green-fill, #e3f2ec)" stroke="var(--map-entry-line, #377a64)" stroke-width="2"/>
<text data-map-text-role="code" x="1456.5" y="1008.5" font-size="18" text-anchor="middle" style="fill:var(--map-ink, #1b343c)">G06</text>
<text data-map-text-role="auxiliary" x="1456.5" y="1032.5" font-size="11" text-anchor="middle" style="fill:var(--map-ink, #1b343c)">固定杠铃区</text>
</g>
<g id="eq-30b" class="equipment" data-code="G07" data-legacy="30B" tabindex="0" role="button" aria-label="G07 史密斯综合训练架"><title>G07 史密斯综合训练架（原30B）</title>
<rect x="1505.0" y="920.0" width="165.0" height="144.0" rx="4" fill="var(--map-green-fill, #e3f2ec)" stroke="var(--map-gold-line, #986422)" stroke-width="2"/>
<text data-map-text-role="code" x="1587.5" y="945.0" font-size="24" text-anchor="middle" style="fill:var(--map-ink, #1b343c)">G07</text>
<path d="M1522.0 975.0 H1653.0" stroke="var(--map-wall, #6b8190)" stroke-width="5" fill="none"/>
<path d="M1525.0 968.0 V1020.0 H1650.0 V968.0" stroke="var(--map-wall, #6b8190)" stroke-width="4" fill="none"/>
<text data-map-text-role="name" x="1587.5" y="1052.0" font-size="14" text-anchor="middle" style="fill:var(--map-ink, #1b343c)">史密斯综合架</text>
</g>
<g id="eq-30a" class="equipment" data-code="G08" data-legacy="30A" tabindex="0" role="button" aria-label="G08 史密斯综合训练架"><title>G08 史密斯综合训练架（原30A）</title>
<rect x="1685.0" y="920.0" width="165.0" height="144.0" rx="4" fill="var(--map-green-fill, #e3f2ec)" stroke="var(--map-gold-line, #986422)" stroke-width="2"/>
<text data-map-text-role="code" x="1767.5" y="945.0" font-size="24" text-anchor="middle" style="fill:var(--map-ink, #1b343c)">G08</text>
<path d="M1702.0 975.0 H1833.0" stroke="var(--map-wall, #6b8190)" stroke-width="5" fill="none"/>
<path d="M1705.0 968.0 V1020.0 H1830.0 V968.0" stroke="var(--map-wall, #6b8190)" stroke-width="4" fill="none"/>
<text data-map-text-role="name" x="1767.5" y="1052.0" font-size="14" text-anchor="middle" style="fill:var(--map-ink, #1b343c)">史密斯综合架</text>
</g>
<text data-map-text-role="auxiliary" x="1625" y="837" font-size="19" text-anchor="middle" style="fill:var(--map-muted-ink, #526774)">自由重量训练通道</text>
<text data-map-text-role="auxiliary" x="160" y="622" font-size="16" text-anchor="middle" style="fill:var(--map-muted-ink, #526774)">训练通道</text>
<text data-map-text-role="auxiliary" x="460" y="622" font-size="16" text-anchor="middle" style="fill:var(--map-muted-ink, #526774)">训练通道</text>
<text data-map-text-role="auxiliary" x="1210" y="811" font-size="15" text-anchor="middle" style="fill:var(--map-entry-line, #377a64)">三把独立训练凳（可移动）</text>
<path d="M1800 275 V404" stroke="var(--map-green-line, #37896c)" stroke-width="2" fill="none" stroke-dasharray="5 4"/>
<text data-map-text-role="auxiliary" x="960" y="1140" font-size="14" text-anchor="middle" style="fill:var(--map-muted-ink, #526774)">二楼健身房 · 按训练部位编号（绿框：常规器械  黄框：名称或位置待核）</text>
</svg>
`,I=null;function L(){if(!I){let{map:e,report:t}=g(P,{moveExIds:N});I={map:h({...e,name:`二楼健身房`,basemap:{kind:`svg`,data:F,w:e.basemap.w,h:e.basemap.h}}),report:t}}return I}export{C as S,f as _,r as a,S as b,l as c,j as d,D as f,_ as g,m as h,n as i,v as l,k as m,N as n,a as o,A as p,M as r,p as s,P as t,T as u,x as v,w as x,E as y};
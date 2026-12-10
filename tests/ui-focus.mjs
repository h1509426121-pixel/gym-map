// Local iteration selection only. No CLI argument = complete existing release suite.
export const groups=Object.freeze(['typography','icons','map','training','plan','nutrition','data','layout','settings']);
export function parseFocus(args){
  if(!args.length)return null;
  if(args.length!==2||args[0]!=='--focus')throw Error('Usage: node tests/scheme-c-ui.mjs [--focus group,group]');
  const selected=new Set(args[1].split(','));
  if(!selected.size||[...selected].some(x=>!groups.includes(x)))throw Error('Unknown UI focus group');
  return selected;
}
export function selectedCheck(label,focus){
  if(!focus)return true;
  const has=(...ids)=>ids.some(id=>focus.has(id));
  if(/^\d+px (?:light|dark|system dark|system light|os-dark explicit-light) contrast$/.test(label)||/^\d+px runtime errors$/.test(label))return true;
  const matrix=label.match(/^\d+px (?:light|dark) (journal|plan|data|health|map|settings)$/);
  if(matrix){
    if(has('typography','icons','layout'))return true;
    const domain={journal:['training','plan'],plan:['plan','training'],data:['data'],health:['nutrition'],map:['map'],settings:['settings']}[matrix[1]];
    return has(...domain);
  }
  if(label.startsWith('typography roles /'))return has('typography','layout');
  if(label.startsWith('modal viewport contract '))return has('layout','settings','training','nutrition','typography','map');
  if(label.startsWith('viewport ownership '))return has('layout','typography','nutrition','data','training','plan','settings');
  if(label.startsWith('nutrition unknown/zero'))return has('nutrition');
  if(label.startsWith('stateful recording/data compatibility'))return has('training','nutrition','data','map','plan');
  if(label.startsWith('p1a: nutrition entry'))return has('nutrition','training','settings','plan');
  if(label.startsWith('today execution ')||label.startsWith('confirmed joint schedule '))return has('training','plan','map');
  if(label.startsWith('backfill '))return has('training','data');
  if(label.startsWith('mapless venue '))return has('training','settings','map');
  if(label.startsWith('aligned historical recording reference'))return has('training','data');
  if(label.startsWith('OS dark with explicit light '))return true;
  if(label.startsWith('recording geometry '))return has('training','layout','typography');
  if(label==='map label renderer and camera')return has('map','layout','typography');
  if(label.startsWith('map details layout & picker '))return has('map','layout','icons','training');
  throw Error('Unclassified UI test label: '+label);
}

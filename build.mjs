import { readFileSync, renameSync, writeFileSync } from 'node:fs';
import {createHash} from 'node:crypto';
import Icons from './src/icons.js';
import './scripts/check-typography.mjs';
import {bundleAccountEntry} from './scripts/bundle-account-entry.mjs';
import {bundleFramework7} from './scripts/bundle-framework7.mjs';
import {readSource} from './scripts/source-bundle.mjs';

const read = (file) => readSource(file).trimEnd();
const sources = {
  '/* FRAMEWORK7 CSS */': 'node_modules/framework7/framework7.min.css',
  '<!-- FLOORPLAN -->': 'floorplan.svg',
  '<!-- EQUIPMENT -->': 'equipment.json',
  '/* TYPOGRAPHY */': 'src/typography.css',
  '/* STYLES */': 'src/styles.css',
  '/* ICONS */': 'src/icons.js',
  '/* CATALOG */': 'src/map-catalog.js',
  '/* MEASUREMENTS */': 'src/measurements.js',
  '/* PLANS */': 'src/plans.js',
  '/* RECORD CORE */': 'src/record-core.js',
  '/* ACCOUNT SCOPE */': 'src/account-scope.js',
  '/* JOURNAL */': 'src/journal.js',
  '/* MAP */': 'src/map.js',
  '/* APP NAVIGATION */': 'src/app-navigation.js',
  '/* UI ADAPTER */': 'src/ui-adapter.js',
  '/* APP SETTINGS */': 'src/app-settings.js',
  '/* SYNC CONFLICT UI */': 'src/sync-conflict-ui.js',
  '/* TYPOGRAPHY JS */': 'src/typography.js',
  '/* RECOVERY MAP DATA */': 'src/recovery-map-data.js',
  '/* RECOVERY ENGINE */': 'src/recovery-engine.js',
  '/* RECOVERY UI */': 'src/recovery-ui.js',
};

let page = read('src/index.html');
for (const [marker, file] of Object.entries(sources)) {
  if (page.split(marker).length !== 2) throw new Error(`Expected one ${marker} marker`);
  page = page.replace(marker, () => read(file));
}

page = Icons.expand(page);
if(/@@icon:[a-z0-9-]+:/.test(page))throw Error('Unexpanded interface icon');
const framework7Marker = '/* FRAMEWORK7 */';
if (page.split(framework7Marker).length !== 2) throw new Error(`Expected one ${framework7Marker} marker`);
const framework7 = await bundleFramework7();
page = page.replace(framework7Marker, () => framework7);
writeFileSync(new URL('docs/icon-reference.html',import.meta.url),Icons.reference());
if(page.split('/* ICON MASKS */').length!==2)throw Error('Expected one icon mask marker');
page=page.replace('/* ICON MASKS */',`:root{--ep-mask-chevron-right:${Icons.mask('chevron-right')};--ep-mask-chevron-down:${Icons.mask('chevron-down')}}`);
const accountMarker = '/* ACCOUNT ENTRY */';
if (page.split(accountMarker).length !== 2) throw new Error(`Expected one ${accountMarker} marker`);
const accountEntry = await bundleAccountEntry();
page = page.replace(accountMarker, () => accountEntry);
const target = new URL('dist/index.html', import.meta.url);
const temporary = new URL('dist/.index.html.tmp', import.meta.url);
writeFileSync(temporary, page + '\n');
renameSync(temporary, target);

const version=page.match(/<meta name="easy-pro-version" content="([^"]+)"/)?.[1];
if(!/^\d+\.\d+\.\d+$/.test(version||''))throw Error('Invalid app version');
const swFile=new URL('dist/sw.js',import.meta.url),sw=readFileSync(swFile,'utf8');
const swMarker=/\bVERSION='\d+\.\d+\.\d+'/g;
if((sw.match(swMarker)||[]).length!==1)throw Error('Expected one service worker version');
const swNext=sw.replace(swMarker,`VERSION='${version}'`);if(swNext!==sw)writeFileSync(swFile,swNext);

writeFileSync(new URL('dist/version.json',import.meta.url),JSON.stringify({version,channel:'stable',schema:1,sha256:createHash('sha256').update(page+'\n','utf8').digest('hex')},null,2)+'\n');

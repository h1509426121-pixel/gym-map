import { readFileSync, renameSync, writeFileSync } from 'node:fs';
import {createHash} from 'node:crypto';

const read = (file) => readFileSync(new URL(file, import.meta.url), 'utf8').trimEnd();
const sources = {
  '<!-- FLOORPLAN -->': 'floorplan.svg',
  '<!-- EQUIPMENT -->': 'equipment.json',
  '/* STYLES */': 'src/styles.css',
  '/* CATALOG */': 'src/map-catalog.js',
  '/* MEASUREMENTS */': 'src/measurements.js',
  '/* PLANS */': 'src/plans.js',
  '/* RECORD CORE */': 'src/record-core.js',
  '/* JOURNAL */': 'src/journal.js',
  '/* MAP */': 'src/map.js',
  '/* APP SETTINGS */': 'src/app-settings.js',
};

let page = read('src/index.html');
for (const [marker, file] of Object.entries(sources)) {
  if (page.split(marker).length !== 2) throw new Error(`Expected one ${marker} marker`);
  page = page.replace(marker, () => read(file));
}

const target = new URL('dist/index.html', import.meta.url);
const temporary = new URL('dist/.index.html.tmp', import.meta.url);
writeFileSync(temporary, page + '\n');
renameSync(temporary, target);

const version=page.match(/<meta name="easy-pro-version" content="([^"]+)"/)?.[1];
if(!/^\d+\.\d+\.\d+$/.test(version||''))throw Error('Invalid app version');
writeFileSync(new URL('dist/version.json',import.meta.url),JSON.stringify({version,channel:'stable',schema:1,sha256:createHash('sha256').update(page+'\n','utf8').digest('hex')},null,2)+'\n');

import { readFileSync, renameSync, writeFileSync } from 'node:fs';

const read = (file) => readFileSync(new URL(file, import.meta.url), 'utf8').trimEnd();
const sources = {
  '<!-- FLOORPLAN -->': 'floorplan.svg',
  '<!-- EQUIPMENT -->': 'equipment.json',
  '/* STYLES */': 'src/styles.css',
  '/* CATALOG */': 'src/map-catalog.js',
  '/* MEASUREMENTS */': 'src/measurements.js',
  '/* PLANS */': 'src/plans.js',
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

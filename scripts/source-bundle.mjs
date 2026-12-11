import {readFileSync} from 'node:fs';

// Build-time composition only. Preserve lexical scope, original whitespace and cascade.
// A fragment has exactly one declared owner and is never loaded separately by the browser.
export const sourceIncludes=Object.freeze({
  "src/styles.css": {
    "/* @ep-include:src/styles/shell-map-base.css */\n": "src/styles/shell-map-base.css",
    "/* @ep-include:src/styles/journal-base.css */\n": "src/styles/journal-base.css",
    "/* @ep-include:src/styles/daily-legacy.css */\n": "src/styles/daily-legacy.css",
    "/* @ep-include:src/styles/scheme-c-legacy.css */\n": "src/styles/scheme-c-legacy.css",
    "/* @ep-include:src/styles/shared-components.css */\n": "src/styles/shared-components.css",
    "/* @ep-include:src/styles/viewport.css */\n": "src/styles/viewport.css",
    "/* @ep-include:src/styles/feature-layout.css */\n": "src/styles/feature-layout.css",
    "/* @ep-include:src/styles/icons.css */\n": "src/styles/icons.css",
    "/* @ep-include:src/styles/typography-roles.css */\n": "src/styles/typography-roles.css",
    "/* @ep-include:src/styles/settings.css */\n": "src/styles/settings.css",
    "/* @ep-include:src/styles/account.css */\n": "src/styles/account.css",
    "/* @ep-include:src/styles/map.css */\n": "src/styles/map.css",
    "/* @ep-include:src/styles/recovery.css */\n": "src/styles/recovery.css",
    "/* @ep-include:src/styles/design-system.css */\n": "src/styles/design-system.css",
    "/* @ep-include:src/styles/sync-conflict.css */\n": "src/styles/sync-conflict.css"
  },
  "src/journal.js": {
    "/* @ep-include:src/journal/chart-observer.js */\n": "src/journal/chart-observer.js",
    "/* @ep-include:src/journal/nutrition.js */\n": "src/journal/nutrition.js",
    "/* @ep-include:src/journal/profile-picker.js */\n": "src/journal/profile-picker.js",
    "/* @ep-include:src/journal/recording-input.js */\n": "src/journal/recording-input.js",
    "/* @ep-include:src/journal/history-calendar.js */\n": "src/journal/history-calendar.js",
    "/* @ep-include:src/journal/daily-execution.js */\n": "src/journal/daily-execution.js",
    "/* @ep-include:src/journal/history-report.js */\n": "src/journal/history-report.js",
    "/* @ep-include:src/journal/trend.js */\n": "src/journal/trend.js"
  }
});
const raw=path=>readFileSync(new URL('../'+path,import.meta.url),'utf8');
export function readSource(path){
  let source=raw(path);
  for(const [marker,fragment] of Object.entries(sourceIncludes[path]||{})){
    if(source.split(marker).length!==2)throw Error('Expected one source include: '+fragment);
    const text=raw(fragment);
    if(!text.endsWith('\n')||text.includes('/* @ep-include:'))throw Error('Invalid source fragment: '+fragment);
    source=source.replace(marker,()=>text);
  }
  if(source.includes('/* @ep-include:'))throw Error('Unknown source include in '+path);
  return source;
}

import {build} from 'esbuild';
import {readFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';

const repo = new URL('../', import.meta.url);

export async function bundleFramework7() {
  const pkg = JSON.parse(readFileSync(new URL('node_modules/framework7/package.json', repo), 'utf8'));
  if (pkg.version !== '8.3.4') throw new Error('Framework7 must stay pinned to 8.3.4');
  const {outputFiles: [output]} = await build({
    absWorkingDir: fileURLToPath(repo),
    entryPoints: ['src/vendor/framework7-entry.js'],
    bundle: true,
    format: 'iife',
    platform: 'browser',
    target: 'es2020',
    minify: true,
    write: false,
    legalComments: 'eof',
  });
  if (/<\/script/i.test(output.text)) throw new Error('Unsafe closing script token in Framework7 bundle');
  return `/* Framework7 ${pkg.version} (${pkg.license}) — bundled locally, no CDN. */\n${output.text.trimEnd()}`;
}

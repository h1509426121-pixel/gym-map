import { build } from 'esbuild';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const repo = new URL('../', import.meta.url);

export async function bundleAccountEntry() {
  const pkg = JSON.parse(readFileSync(new URL('node_modules/@supabase/supabase-js/package.json', repo), 'utf8'));
  const { outputFiles: [output] } = await build({
    absWorkingDir: fileURLToPath(repo),
    entryPoints: ['src/account-entry.js'],
    bundle: true,
    format: 'esm',
    platform: 'browser',
    target: 'es2020',
    supported: { 'template-literal': false },
    minify: true,
    write: false,
    legalComments: 'eof',
  });
  if (/<\/script/i.test(output.text)) throw new Error('Unsafe closing script token in account bundle');
  return `/* Easy Pro account entry with @supabase/supabase-js ${pkg.version} (${pkg.license}). */\n${output.text.trimEnd()}`;
}

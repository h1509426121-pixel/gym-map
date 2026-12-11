// The activation Edge Function deploys a copy of src/account/activate.mjs, the pure handler the
// app's tests exercise. This keeps the copy honest:
//   node scripts/sync-activation-function.mjs          refresh the copy
//   node scripts/sync-activation-function.mjs --check  fail when the copy has drifted
import { readFileSync, writeFileSync } from 'node:fs'

const SOURCE = 'src/account/activate.mjs'
const COPY = 'supabase/functions/easy-account-activate/activate.mjs'

const source = readFileSync(SOURCE, 'utf8')
let current = null
try { current = readFileSync(COPY, 'utf8') } catch { /* the copy does not exist yet */ }

if (process.argv.includes('--check')) {
  if (current !== source) {
    console.error(`${COPY} is out of date; run: node scripts/sync-activation-function.mjs`)
    process.exit(1)
  }
  console.log(`${COPY} matches ${SOURCE}`)
} else {
  writeFileSync(COPY, source)
  console.log(`wrote ${COPY}`)
}

// The phone-auth Edge Function deploys a copy of src/account/phone-auth.mjs, the pure
// handler the app's tests exercise. This keeps the copy honest:
//   node scripts/sync-phone-auth-function.mjs          refresh the copy
//   node scripts/sync-phone-auth-function.mjs --check  fail when the copy has drifted
import { readFileSync, writeFileSync } from 'node:fs'

const SOURCE = 'src/account/phone-auth.mjs'
const COPY = 'supabase/functions/easy-phone-auth/phone-auth.mjs'

const source = readFileSync(SOURCE, 'utf8')
let current = null
try { current = readFileSync(COPY, 'utf8') } catch { /* the copy does not exist yet */ }

if (process.argv.includes('--check')) {
  if (current !== source) {
    console.error(`${COPY} is out of date; run: node scripts/sync-phone-auth-function.mjs`)
    process.exit(1)
  }
  console.log(`${COPY} matches ${SOURCE}`)
} else {
  writeFileSync(COPY, source)
  console.log(`wrote ${COPY}`)
}

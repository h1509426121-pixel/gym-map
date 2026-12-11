// The acceptance suite lives in tests/audit/ so it can be run on its own
// (node --test tests/audit/final-requirements.test.mjs). CI and ops/preflight.sh collect
// tests/*.test.mjs, so importing it here puts every final-requirement check inside the same
// gate as the other unit suites instead of leaving it advisory.
import './audit/final-requirements.test.mjs'

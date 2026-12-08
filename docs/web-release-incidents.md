# Web release incident ledger — 2026-12-08 UTC
Evidence: repository Actions run/job logs; times and IDs are UTC. Scope: recent incident chain from 12-07 19:08 to 12-08 04:03; older history not asserted exhaustive.

| Run(s) | Failure / evidence | Resolution |
| --- | --- | --- |
| 47898929019, 47903780476, 47904141983, 47904390091, 47905253816, 47905858025, 47910666002 | mobile-smoke line 140, #view-plan not visible, 30s timeout. Old navigation test did not follow the relocated training subnavigation. | Actual navigation path and shared UI driver. |
| 47912887893, 47976961407, 47977482857, 47978574666, 47980754347, 47981143874 | mobile-smoke line 147, #health-settings summary hidden inside nutrition settings foldout. | Expand outer settings; verify visible controls. |
| 47981142298 | mobile-smoke line 205, old #easy-update-notice hidden. | Check discreet update indicator, preserve draft and verify hash. |
| 47981492006 | scheme-c color assertion 4.107 vs 4.5. | 3.8.6 semantic color tokens, 68 theme contrast calculations. |
| 47982434347 | scheme-c stateful flow: #journal-calendar-year hidden, 30s timeout; all viewport/theme groups reported no errors. | Expand calendar, choose visible custom options; shared driver. |
| 47900980666, 47901012305 | startup_failure; no jobs. | Retry permitted; do not classify as product defect. |
| 47900648959 | queued/stalled with no jobs; subsequent unchanged release 47901888295 succeeded. | Provider startup recovery; exact underlying cause unknown. |
| 47903727261, 47904181519 | public verifier repeatedly AssertionError; branch was updated while older release verification was pending. Later 47904379705 and 47904820417 succeeded. | Single in-flight release; latest-head checks, cancel superseded verifiers, explicit file mismatch logs. Timing overlap is evidenced, exact older remote bytes not recorded. |
| 47983146291 attempts 1 and 2 | regression succeeded; deploy jobs 147197540958 and 147197678540 failed in 2s, runner_id=0, no steps, no logs. Two annotations exist but connector cannot read them or Pages settings. | Retire broken main deploy job. Branch source demonstrably works; exact GitHub-side rejection reason remains unconfirmed. |
| 47983474872, 47983475566 | branch Pages build and exact online manifest/HTML/SW verification succeeded for 3.8.6, SHA-256 4238f038db386bdbecae391be990aacb59122a74a0e25e79dcc858c76bd17780. | Canonical branch path. |

## Durable rules
Do not treat main commit or CI success as online release. Promote only current successful exact main, after preceding public version matches branch. Retain branch .nojekyll, use non-force update, immutable source and run receipt. Verify six public files; do not conflate provider startup failure with test failure. No old parallel custom Pages deployment. Do not use ordinary Actions GITHUB_TOKEN to push branch as a build trigger. Keep synthetic tests, parallel independent suites, cache, and release evidence. Do not claim GitHub outage or settings mismatch as fact without provider evidence.

| 48084749122 / 48086766954 | Browser install stalled on 3.8.28; new PR run bounded install and cancelled stale PR checks. | 48087475450 public verification succeeded. |
| 48090793222 / 48091620885 | 3.8.29 first browser regression: undefined test helper `el`; restored keyword unintentionally narrowed new category. | Corrected real category lookup and assertion. Second complete PR regression passed; main 48092015951, deployment 48092159176 and verifier 48092161306 succeeded. |

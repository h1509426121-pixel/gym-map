# Multi-agent coordination contract (v2)

This extends AGENTS.md, docs/development/workflow.md and docs/release-automation.md. It does not replace the canonical release path, relax any safety gate or authorize new production data/permission operations.

## Roles and schedule

| Role | Minute | Responsibility |
|---|---:|---|
| ui | 00 | UI/UX, visual and interaction defects, accessibility, shared presentation |
| bug | 12 | Reproducible functional regressions, data integrity defects, recovery |
| optimization | 24 | Authorized product improvements, maintainability, preventive data safety, measured performance |
| release-primary | 36 | Review and publish the next eligible candidate, resume in-flight releases |
| release-secondary | 48 | Independently publish eligible candidates when safe, resume abandoned release |

Times are scheduling hints, never mutexes. Developers submit independent PRs; only release roles may merge and publish. Use existing dev.py finish without --publish: the helper may assign candidate version metadata and generated dist as required by the repository. No manual version inflation. Do not use --publish from a development role. Connector-only agents must use equivalent checks and state unexecuted local commands explicitly.

## Shared queue

Use existing GitHub issues and PRs; search by symptom/domain and inspect open and closed work before creating an item. Reuse the same issue and PR across runs, with neutral public text and no user records, secrets, private prompt or personal health data. Each issue has one responsible role; transfer responsibility explicitly. Before editing, check current issue/PR, overlapping files and latest main. An issue assignment/comment is advisory, not an atomic claim; if ownership is ambiguous, avoid conflicting writes. Prefer the existing in-flight PR over a new one.

Use this machine-readable fenced JSON record in a work issue or PR body; keep current state in a single authoritative record and link related issues/PRs. Unknown fields are null, never fabricated.

```json
{
  "protocol": 2,
  "owner": "bug",
  "priority": "P1",
  "state": "queued",
  "base_sha": null,
  "head_sha": null,
  "scope": [],
  "issue": null,
  "pr": null,
  "ci": [],
  "release_version": null,
  "public_proof": null,
  "blocker": null,
  "next_step": "Reproduce and locate root cause",
  "rollback": null
}
```

Allowed owners: ui, bug, optimization, release-primary, release-secondary (release roles own release-specific work only). Priorities P0 (data/security or critical availability), P1 (core correctness), P2 (other). States: queued, working, testing, ready, blocked, releasing, verified, superseded.

Transition: queued -> working -> testing -> ready -> releasing -> verified. A failure becomes blocked with precise cause and next action; return to working or testing when resolved. A candidate with a changed head/base or lost proof returns to testing. A stale issue/PR becomes superseded only after comparing current source and documenting equivalent change or a newer replacement; no blind closing or merging old PRs. P0 holds affected releases until the actual safety issue is resolved; unrelated candidates require explicit risk assessment. Never block the entire queue indefinitely on an unrelated draft. Revisit oldest eligible work and resume interrupted work before opening a new item.

## Release handoff

A ready marker is not proof: require exact latest successful PR regression and merge-tree receipt, current main base, scope and rollback, and no unresolved release blocker. Verify all combined changes on the final candidate; independent green PRs are not combined green. Release one eligible candidate at a time (batch only via a separately tested integration candidate if necessary); do not wait for every developer to finish. A prior release must be publicly verified before another promotion. Do not merge stale candidates; regenerate via canonical build, retest and retain the same issue/PR when possible. Keep source-only changes version-neutral when the existing contract permits.

Primary and secondary use the same ops/release_pr.py and ops/pages_release.py path. Record candidate PR/head/base, exact CI, active workflow run and current stage, and resume rather than repeat writes. Failed business tests return to the relevant developer; verified transient infrastructure failure may be retried once following incident guidance. An ambiguous API response requires inspecting refs and actual state before retry. Never manually modify gh-pages except the precisely authorized canonical promotion fallback. Never enable native auto-merge without the documented owner protection gate.

Existing workflow concurrency serializes main workflow jobs and PR checks by group, but is NOT a distributed lock on connector merge calls before workflow start. A reliable atomic release claim spanning merge through public verification is still required for two autonomous release operators. Until it is independently implemented and verified, do not pretend an issue comment, timestamp, or pre-read is a lock. If no verified mutual exclusion is available, release operators must not race or take over an ambiguous in-flight write; record the blocker and route it to release engineering. Do not create a parallel publishing path or new credentials. A machine-level improvement must have contention, stale-owner, interrupted-write and resume tests; recovery cannot steal a claim based solely on elapsed time. Branch protection changes remain owner-controlled.

After public verification of the exact release bytes, write version, source SHA and public proof into the related work record and close only the actually resolved issue. No new version for no effective web change. Distinguish submitted, CI passed, merged, promoted and publicly verified.

## Inspection and reporting

Run available automated whole-suite checks and prioritize manual exploration by risk; record coverage and any omission. During development use the focused tools, never weaken full release CI. Report only meaningful progress/new blockers, not repeated no-change summaries. Deduplicate by candidate SHA and actual stage; one publication confirmation from the role completing verification. Never claim a real device, production data, or online state was tested without evidence.

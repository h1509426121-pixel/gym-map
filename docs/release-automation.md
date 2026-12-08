# Easy Pro — stage 01 release operations
One canonical web release path plus the existing native release workflow; no new application framework or database changes. Keep native HTML/CSS/JS, Cordova, Service Worker and existing Playwright. No Maestro or pgTAP.

## One-time owner setup
The repository is public. Configure using GitHub Settings; the connected repository API cannot change Secrets, environments or Pages settings. Keep the original encrypted key and password backed up privately. Never put either into source, chat, logs or build artifacts.

1. Settings → Environments → android-signing. Deployment branches: Selected branches and tags; add branch **main** only. Do not add reviewers/wait timers here. Add two **environment Secrets**:
   - ANDROID_KEYSTORE_BASE64: Base64 of the original Easy-Pro-release.p12 without line breaks.
   - ANDROID_KEYSTORE_PASSWORD: original PKCS12 password.
   The existing alias is easypro. Certificate fingerprint is pinned in ops/release_checks.py. No new key, PAT or extra variable.
2. Settings → Environments → android-release. Selected branches: main only. Required reviewers: repository owner, allow self-review; disable admin bypass if available. This is the only human approval, after testing the exact signed APK. No secrets here. Remove ANDROID_RELEASE_ENABLED if previously created; no workflow reads it.
3. Web: keep the observed working Pages source, Deploy from a branch, gh-pages / (root). Do not switch to GitHub Actions or add a second deploy job. The connector cannot inspect/change Pages settings directly; branch deployment and public checks on 3.8.6 confirmed this path works.

Optional local GitHub CLI shortcut for secrets (use original files in a trusted local directory; no secret values are printed):
```bash
gh auth login
base64 < Easy-Pro-release.p12 | tr -d '\r\n' | gh secret set ANDROID_KEYSTORE_BASE64 --repo h1509426121-pixel/gym-map --env android-signing
tr -d '\r\n' < Easy-Pro-signing-password.txt | gh secret set ANDROID_KEYSTORE_PASSWORD --repo h1509426121-pixel/gym-map --env android-signing
```
The password file must be a single line. The CLI encrypts secrets before upload. Do not share private files.

## Everyday web release
PR full regression → exact tested Git tree receipt → merge main → build and validate exact committed dist (repeat full regression only if proof is absent or stale) → immutable tested-web-release receipt → authorized promotion of those exact six Git blobs to gh-pages → GitHub's branch-source Pages build → public verification of all six files. No custom main deploy job, no rebuild, no APK build. The normal GitHub connector can perform the promotion using the same preconditions as ops/pages_release.py. With an already authorized GitHub CLI, use `python3 ops/pages_release.py promote RUN_ID` to inspect, then `python3 ops/pages_release.py promote RUN_ID --publish` to promote. The script needs a pre-existing authenticated identity able to update the publication branch and trigger Pages; it creates no credentials. GitHub's workflow GITHUB_TOKEN pushes do not trigger Pages builds (https://docs.github.com/en/pages/getting-started-with-github-pages/configuring-a-publishing-source-for-your-github-pages-site). Unattended promotion requires a separately authorized identity; no such secret is assumed or configured. The existing connector requires no owner setup. Always inspect the current successful regression run and both heads before promotion. Do not advance while the previous public release is unverified. An unchanged version can only retain all six exact asset bytes. If already public with current verifier, no push. Never retry by changing code/version or pushing an older tree. On startup failure inspect job runner, steps and annotations; retry supported failed job first, or use a non-force same-content retrigger only for the same current release after verifying state. No claim of online success until the branch verifier completes. See docs/web-release-incidents.md.

## Android release (rare)
The native branch builds unsigned validation artifacts on push. After native code/metadata is validated, the main Android signed release workflow has no extra inputs. Trigger it from main only. It checks that native version is new, the two protected environments are configured, and the current web fallback matches the actual site. Build once per release run, then sign with original certificate in an isolated job. Signing Secrets are checked before SDK setup in that job. Download signed-android artifact from that same run; run the manual OPPO checklist; approve android-release once only if the exact candidate passes. Do not edit protection settings while the run is active. The native GitHub approval gates publication; the earlier automatic preflight is fail-closed configuration validation, not another human approval. Publication checks existing tags/releases again, creates an immutable native source tag and draft, compares downloaded assets, publishes and verifies public APK bytes.
Android 3.1.1/30101 was already distributed. First intended new release: 3.1.2/30102. Never overwrite same version. If a failed run leaves an orphan tag/draft, inspect and reconcile manually or use a higher verified version.

## Manual OPPO acceptance
Backup before upgrading. Same package/certificate, install over old app (do not uninstall). Check cold and warm start, airplane-mode restart, top/bottom insets, keyboard, Android Back, dark/light theme, existing records, one save and undo. Only approve if all pass. No new native UI automation.

## Phase boundary
No production database or business-code changes here. Only proceed to stage 02 when signed release and public Pages workflows are verified end to end. Unified schema and Auth/RLS first, then Dexie with client UUID/soft deletion/LWW timestamp rules, then expanded Playwright.

## Stage 0 unattended promotion setup
The existing web workflow now checks a successful PR's exact merge-tree receipt; a missing/stale proof always falls back to full regression. The main-only dependent job reuses ops/pages_release.py, checks the current run/attempt and successful regression job, then promotes using a separately authorized identity. It never publishes PR artifacts directly. A separate main-only authorization preflight reports a missing PAGES_RELEASE_TOKEN; the actual promotion job is explicitly skipped, never green. The regression job's verified receipt remains usable for the authorized connector fallback. The overall run can be green for a verified build, but only public verification proves deployment. Configure a repository-specific fine-grained token with Contents write, Actions read and Workflows write only if updating the verifier, stored in GitHub Actions Secrets as PAGES_RELEASE_TOKEN. Keep branch-source Pages unchanged. Enable Allow auto-merge in repository Settings and require the regression check on main with up-to-date PRs; do not bypass checks. Verify the next real version release and public byte verification before declaring Stage 0 complete. Existing manual connector promotion remains the fallback, not a second deploy path.

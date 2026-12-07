# Easy Pro — stage 01 release operations
Two workflows, no new application framework or database changes. Keep native HTML/CSS/JS, Cordova, Service Worker and existing Playwright. No Maestro or pgTAP.

## One-time owner setup
The repository is public. Configure using GitHub Settings; the connected repository API cannot change Secrets, environments or Pages settings. Keep the original encrypted key and password backed up privately. Never put either into source, chat, logs or build artifacts.

1. Settings → Environments → android-signing. Deployment branches: Selected branches and tags; add branch **main** only. Do not add reviewers/wait timers here. Add two **environment Secrets**:
   - ANDROID_KEYSTORE_BASE64: Base64 of the original Easy-Pro-release.p12 without line breaks.
   - ANDROID_KEYSTORE_PASSWORD: original PKCS12 password.
   The existing alias is easypro. Certificate fingerprint is pinned in ops/release_checks.py. No new key, PAT or extra variable.
2. Settings → Environments → android-release. Selected branches: main only. Required reviewers: repository owner, allow self-review; disable admin bypass if available. This is the only human approval, after testing the exact signed APK. No secrets here. Remove ANDROID_RELEASE_ENABLED if previously created; no workflow reads it.
3. Settings → Pages → Source: GitHub Actions. Settings → Environments → github-pages: allow main with no manual approval. Keep gh-pages branch intact as emergency fallback. If the first official deploy fails, do not assume success; restore Pages branch source gh-pages / if necessary. Do not delete the last verified release.

Optional local GitHub CLI shortcut for secrets (use original files in a trusted local directory; no secret values are printed):
```bash
gh auth login
base64 < Easy-Pro-release.p12 | tr -d '\r\n' | gh secret set ANDROID_KEYSTORE_BASE64 --repo h1509426121-pixel/gym-map --env android-signing
tr -d '\r\n' < Easy-Pro-signing-password.txt | gh secret set ANDROID_KEYSTORE_PASSWORD --repo h1509426121-pixel/gym-map --env android-signing
```
The password file must be a single line. The CLI encrypts secrets before upload. Do not share private files.

## Everyday web release
Merge main → regression checks exact committed dist and Playwright → uploads that same tested dist → official Pages deploy → compares public manifest, HTML and service worker bytes. No second rebuild/test workflow, no APK build. Manual dispatch reruns the same checks if needed. Source/metadata-only changes may redeploy the same version with the same hash; changed HTML requires a higher version. Stale/older version blocked. For recovery, fix/revert code under a higher compatible version, verify public bytes; never roll back data.

## Android release (rare)
The native branch builds unsigned validation artifacts on push. After native code/metadata is validated, the main Android signed release workflow has no extra inputs. Trigger it from main only. It checks that native version is new, the two protected environments are configured, and the current web fallback matches the actual site. Build once per release run, then sign with original certificate in an isolated job. Signing Secrets are checked before SDK setup in that job. Download signed-android artifact from that same run; run the manual OPPO checklist; approve android-release once only if the exact candidate passes. Do not edit protection settings while the run is active. The native GitHub approval gates publication; the earlier automatic preflight is fail-closed configuration validation, not another human approval. Publication checks existing tags/releases again, creates an immutable native source tag and draft, compares downloaded assets, publishes and verifies public APK bytes.
Android 3.1.1/30101 was already distributed. First intended new release: 3.1.2/30102. Never overwrite same version. If a failed run leaves an orphan tag/draft, inspect and reconcile manually or use a higher verified version.

## Manual OPPO acceptance
Backup before upgrading. Same package/certificate, install over old app (do not uninstall). Check cold and warm start, airplane-mode restart, top/bottom insets, keyboard, Android Back, dark/light theme, existing records, one save and undo. Only approve if all pass. No new native UI automation.

## Phase boundary
No production database or business-code changes here. Only proceed to stage 02 when signed release and public Pages workflows are verified end to end. Unified schema and Auth/RLS first, then Dexie with client UUID/soft deletion/LWW timestamp rules, then expanded Playwright.

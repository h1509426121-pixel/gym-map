# Easy Pro stage 01: release automation
Scope: build/release configuration only. Do not modify business logic, storage schema, Supabase, authentication or the current Service Worker. Playwright is the only application regression runner; no Maestro or pgTAP.

## One-time owner configuration (required)
1. Repository Settings → Pages → Build and deployment → Source: GitHub Actions. Keep the existing gh-pages branch as recovery evidence. On Settings → Environments → github-pages, allow main. Check the public site after the first successful workflow; if configuration fails, restore the original gh-pages source while diagnosing.
2. Settings → Environments: create **android-signing**. Restrict deployment branches to main. Put exactly two environment secrets here: ANDROID_KEYSTORE_BASE64 (original Easy-Pro-release.p12, Base64 without line breaks) and ANDROID_KEYSTORE_PASSWORD (original password). The existing key alias is easypro, PKCS12 uses the same password for both. Certificate SHA-256 is hardcoded as a non-secret integrity pin in ops/release_checks.py. Do not create new keys; do not upload keystore/password as artifacts or paste them into issues/chat/commits. Store original encrypted backup offline.
3. Create **android-release**, allow main only, configure required reviewer (owner; for a solo maintainer allow self-review), and disable admin bypass where possible. Set environment variable ANDROID_RELEASE_ENABLED=true only after the reviewer rule is active. No signing secrets in this environment. The publish job also checks reviewer policy and fails closed if inaccessible/missing. Never grant signing secrets to pull_request jobs.
4. GitHub CLI is already installed on hosted runners. No personal access token needed: GITHUB_TOKEN with contents:write only in publish job. If the environment policy read cannot be performed using the job token, diagnose permissions rather than bypassing the gate.

## CLI setup (optional, run locally after creating environments)
Use original files on a trusted computer, never echo values:
```bash
gh auth login
gh repo set-default h1509426121-pixel/gym-map
base64 < Easy-Pro-release.p12 | tr -d '\r\n' | gh secret set ANDROID_KEYSTORE_BASE64 --env android-signing
tr -d '\r\n' < Easy-Pro-signing-password.txt | gh secret set ANDROID_KEYSTORE_PASSWORD --env android-signing
```
The file password must be one line. Verify secret names in settings, not secret values. The connected API cannot configure Secrets or Pages settings.

## Release
- Web: push/merge main, existing Playwright regression runs, then official Pages deploy and exact public version.json, index.html, sw.js comparison. Manual dispatch repeats Playwright. No old unchecked rollback: revert source via a new tested, incremented release while retaining schema compatibility.
- Android: the existing native branch still builds unsigned on push (no signing). Main → Actions → Easy Pro Android signed release → Run workflow from main. Default publish=false rehearses build+sign without public upload. Native source checkout is fixed to easy-pro-android and the exact SHA recorded; the APK embeds the exact currently verified web dist from main, not the stale 3.1.0 bundle.
- Android 3.1.1 (30101) was already distributed offline. It may be used only for a signing rehearsal; before a new public release bump version in native config.xml to 3.1.2 / 30102 (or later). No rebuilding/replacing an already distributed version under the same label. Start with publish=true for the release run, download signed-android artifact from that same run, perform the physical checklist, then approve android-release. Do not approve if any check fails. The job creates a draft, downloads and compares every asset, confirms tag points to exact native SHA, then publishes and compares public APK bytes.
- If an interrupted release leaves a draft or an unassociated tag, inspect it; do not overwrite an existing release or tag. If public verification fails, report failure even if the release exists. Repair with a higher tested version when necessary.
- No database changes. Do not open this shared-access app to independent users until stage 02.

## Manual physical acceptance (same signed artifact)
Keep current install; backup records first; verify same-signature overlay and existing profiles/history. Check cold start, warm resume, airplane-mode restart, top/bottom safe areas, light/dark theme, input keyboard, Android Back, record one set/undo, then verify data and cloud pending status. No native UI automation framework. Playwright core regression remains existing gate; new RLS tests wait for stage 02/04.

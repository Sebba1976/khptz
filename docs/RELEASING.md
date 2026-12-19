# Release maintenance

The canonical repository is https://github.com/Sebba1976/khptz. Develop from a clone of this repository. The earlier `FIRST_VERSION` folder is a local historical copy and is not the Git checkout.

## Ordinary updates

Commit changes and push to `main`, or merge a pull request. [Build and release](../.github/workflows/release.yml) handles testing, versioning, packaging, smoke testing, checksums, tags and publication. A successful run creates a separate stable release and marks it latest. A failure publishes no new release. GitHub publication uses its temporary job token; the separate Android signing identity is maintained in the encrypted secrets described below.

The build runs on Windows; publication runs in a separate job with `contents: write`. The build and all pull-request jobs have read-only repository permissions. Official actions are pinned to commit SHAs. Dependencies are pinned by the lockfile and installed with `npm ci`.

Versions use `major.minor.(base patch + workflow run number)`. Workflow reruns reuse the same version and replace that release's assets, rather than creating a duplicate release. Do not rename/recreate the workflow or reset its run numbering without checking for tag collisions. The base remains in source control; the generated version updates `package.json` and the lockfile only in the runner checkout. Elgato's four-part manifest uses the same version followed by `.0`.

## Release downloads

| File | Purpose |
| --- | --- |
| `KH-Studio-X.Y.Z-Setup.exe` | Windows x64 desktop installer, runtime, tray controller and bundled Stream Deck package |
| `KH-Studio-Remote-X.Y.Z.apk` | Android remote, release-signed with a persistent update identity |
| `org.thirlmere.khstudio.streamDeckPlugin` | Direct Elgato plugin installation/update |
| `KH-Studio.streamDeckProfile` | Single profile with Presets and PTZ pages, import fallback |
| `KH-Studio-X.Y.Z-Windows.zip` | Portable launcher/app source with runtime dependencies, excluding build dependencies and user data |
| `SHA256SUMS.txt` | SHA-256 checksums of all six artifacts, including the APK |

The executable is an all-users NSIS installer built with electron-builder, installed once with administrator approval. It adds Start menu/desktop shortcuts and machine-wide sign-in startup. The app's identity and shared data folder remain stable between releases. User settings and held frames are not shipped or removed during updates. OBS and Stream Deck remain vendor-installed prerequisites. Zoom is connected through OBS Virtual Camera.

## Build locally

Use a clean checkout or a new worktree, then:

```powershell
npm ci
npm test
npm run dist:win
npm run smoke:desktop -- --packaged
node tools/verify-artifacts.mjs
```

To preview a specific version in that checkout: `node tools/version.mjs --version 0.2.0` before building. This edits local package metadata; do not commit an automatically derived patch as a new base by mistake.

The smoke test opens a hidden packaged window against an isolated service/data directory and validates the rendered key count, API identity and version. It does not move a camera, join Zoom, install the app globally or overwrite live user settings. The existing core tests also use camera/OBS test doubles.

## Troubleshooting Actions

The user clarified on 2026-12-19 that each completed update must be committed, pushed and published. Run available tests/smokes and record live hardware/provider checks in `DEV_LOG.md` and the release notes. Unavailable equipment/accounts alone do not hold an otherwise passing release. Merge/push to `main`, monitor Windows/Android/publish jobs, then verify the published installer, APK, profiles, plugin and checksums. Do not stop at a feature-branch artifact. Do not claim mocks as physical verification. Instructions are recorded in `../AGENTS.md`.

Before each development update, run `npm run backup:local`; retain the dated archive under `../Local Backups/` outside Git. Runtime updates also create a dated full-settings backup once per new version, as described in [UPDATE_BACKUPS.md](UPDATE_BACKUPS.md). The build includes the original verified VB-CABLE package; preserve vendor attribution/licensing and do not replace its pinned hash without inspecting the new original package and signature. CI verifies Authenticode without installing an audio driver.

- **A test or build fails:** open the failed step's log, fix the source and push. Nothing is released from that failed build.
- **Publishing is denied:** check repository Actions settings and organization policy. The publish job requests `contents: write`; no personal token is expected.
- **Rerun after a transient download failure:** rerun the failed jobs from Actions. The version stays the same; uploads use `--clobber` if the release already exists.
- **Installer/profile assets look inconsistent:** `tools/verify-artifacts.mjs` checks their version and SHA hashes before upload. Generated `release/` and `dist/` directories are ignored by Git.
- **Users receive an unsigned-app prompt:** current releases are unsigned. Signing requires a separately configured Windows signing identity; this repository does not contain a certificate or private key.

Auto-publication is implemented; in-app update downloading or silent installation is not. Users install the next Setup.exe over the existing installation and use the app's Stream Deck menu to update the plugin.

## Android signing identity

Release jobs use `KH_ANDROID_KEYSTORE_B64`, `KH_ANDROID_STORE_PASSWORD`, `KH_ANDROID_KEY_ALIAS` and `KH_ANDROID_KEY_PASSWORD`, stored as encrypted repository Actions secrets. The original keystore/password backup lives outside Git under `%APPDATA%/KH Studio/release-signing` on the development PC. Keep a private backup: replacing this key prevents normal installation over previously signed APKs. Never commit it or include it in artifacts.

The Android job runs only the signed release path outside pull requests. Pull requests build/lint a debug APK without release credentials. The APK's version name matches the desktop release; its version code is the monotonically increasing workflow run number. The publish job waits for both Windows and Android and regenerates the combined SHA256 file after downloading their artifacts.

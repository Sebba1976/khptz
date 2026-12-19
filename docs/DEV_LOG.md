# KH Studio development log

## 2026-12-18 — Admin security and guided setup candidate

Implemented on `feature/admin-security-and-guided-setup`. This Markdown log is authoritative: the Documents skill's bundled document runtime is unavailable in this Windows session. No DOCX was produced or historical documentation overwritten.

Changes and rationale are in CHANGELOG.md; operation, migration and limitations are in ADMIN.md. Existing OBS/Stream Deck/Zoom architecture and ordinary controls remain. The application gate checks settings authorization at the server; Windows/external application access remains unchanged.

### Verification

- `npm test`: 62 passed, 0 failed. Prior integration plus Admin/HTTP gates, PIN hashing/change/limits, recovery expiry/one-use codes, full/deck/native profile round trips, certificates, archive rejection, camera CGI values, discovery and config migration.
- Real Nodemailer transport sends reset mail to a local verified-TLS SMTP fixture and rejects its certificate without the fixture CA. This is not delivery through the user's provider.
- `npm run smoke:admin`: rendered wrong/correct PIN, read-only camera scan/details, USB/display guide/build, Virtual Camera confirmation, protected edit, recovery configuration, PIN change/reset and camera settings pass.
- Desktop source and packaged smoke: 15 keys, Program preview, hidden initial window and tray icon pass. PWA and APK file-origin UI/PC discovery/PIN/preview smoke tests pass.
- Final local installer build, Elgato validation/package and artifact checksums pass. Packaged configured and first-run tray/preview smoke tests pass, including the PIN prompt before interaction. The Admin panel was also visually inspected at desktop size without clipping/overlap.
- `node tools/verify-live-startup.mjs --run`: installed OBS 32.2.2 confirms production automatic Virtual Camera and Program PNG. Program unchanged; output restored to off; no Ethernet camera commands.
- Actual LAN discovery: 253 addresses probed, zero camera candidates; no camera writes/movement sent.

### Publication boundary

A first-run smoke found that awaiting the interactive wizard could hold desktop page-load completion until PIN entry. Startup now opens the wizard asynchronously; configured and first-run smoke fixtures are separate and CI checks both. Timeout diagnostics report an explicit failure rather than treating an exited process as success.

The user requires all functionality confirmed before publication. Stable remains unchanged until required hardware checks pass. Branch CI may provide a candidate Windows installer and signed APK without stable publication.

Candidate **0.1.15**, source commit `6798a98`, passed [GitHub run 50282273813](https://github.com/Sebba1976/khptz/actions/runs/50282273813). Windows installation, legacy-helper upgrade, actual standard-user shared Admin PIN/app/OBS/Stream Deck provisioning, uninstall cleanup, all tests/smokes and artifact hashes passed. Android lint, signed release build and APK signature verification passed. The publish job was skipped because this is a feature branch. Candidate 0.1.14 was cancelled after the first-run fix superseded it; no stable release was published.

Remaining: intended PTZ camera authentication/settings/readback/preset save; physical Stream Deck buttons/icons/profile operation; recovery through the user's configured email provider; Zoom participant view. SMTP credentials and an intended reachable camera are unavailable. Do not describe simulations as these live checks.

Use [ACCEPTANCE.md](ACCEPTANCE.md) to complete those checks on the intended equipment. The candidate APK certificate was compared with stable 0.1.13 and matches, preserving Android's normal update path. Application code remains at the successfully built commit above; subsequent commits update verification notes and a non-functional test assertion only.

### Migration and rollback

Settings schema 2 enables automatic Virtual Camera once while preserving later opt-outs. Admin PIN initially 0000, stored as salted scrypt verifier and shared across installed Windows profiles. Full restore can change the Admin PIN and requires OBS restart. Rollback to the prior code removes the Admin gate; preserve shared data and backup archives.

## 2026-12-19 — Publication instruction corrected

The user explicitly required continued Git pushes and published releases. The 2026-12-18 publication hold above is superseded: unavailable physical equipment/accounts must be disclosed honestly, but do not independently hold a release whose available checks pass. Updated AGENTS.md and release/acceptance documentation to preserve this instruction for future work. No application logic or user data changed.

The existing feature changes will be merged/pushed to main for the automatic Windows, Android and publication workflow. Publication is complete only after the release and expected downloadable assets are verified. Application migration/rollback remains as documented above.

## 2026-12-19 — Clean shutdown shortcut

Implemented the requested shared desktop shortcut **Close KH Studio and OBS**, installed during fresh installation and updates and removed during uninstall. The --shutdown path forwards to an existing instance or runs without starting either app. It closes the controller, stops OBS outputs with completion polling and requests normal Windows window closure in the current session, checking PID/start time and supporting hidden tray windows. OBS can finish its own save/remux work; a blocked exit is reported rather than force-killed.

Investigation also found that the Stream Deck bridge automatically restarts a missing controller. Added a per-user operational stop marker respected by automatic clients; explicit app launch/sign-in clears it. Pending controller refreshes cannot restart Virtual Camera after close begins. No application settings/profile/security migration is introduced.

Verification: 69 Node tests pass, including a hidden native Windows fixture that records receipt of WM_CLOSE and a process-identity mismatch test. Unit checks cover output ordering/finalization, inactive/repeated cases, error/timeout handling, restart prevention and late-refresh cancellation. Desktop/Admin/PWA/native remote smoke tests pass. Added disposable-CI packaged shutdown/second-instance/deck-restart checks and installer shortcut target/argument/uninstall assertions. CI will run the full Windows and signed Android release workflow on main before publication; actual release/download evidence is available in that workflow and the final task response.

The real user's running OBS process was left untouched during these tests. The specific shutdown warning and third-party OBS plugins were not reproduced directly. Official OBS close-event behavior was checked in its 32.2.2 source: https://github.com/obsproject/obs-studio/blob/32.2.2/frontend/widgets/OBSBasic.cpp. The Markdown log remains authoritative in the absence of the bundled DOCX runtime.

## 2026-12-19 — One profile with two pages and reviewed installation

History confirms the split into two native profiles began at v0.1.6 (f26f43e); v0.1.5 had one flat profile and virtual page switching. Implemented a native V2 KH Studio profile with distinct Presets/PTZ page IDs, embedded action metadata/artwork and same-profile SDK page navigation. Existing legacy contexts retain virtual switching when kept. Current settings produce the proposed profile; no default reset is part of migration.

Admin and the desktop Stream Deck menu expose Auto Install / Update Plugin / Profile. A protected, expiring, single-use proposal previews all 30 keys. Keep performs no installation. Confirm backs up existing KH profiles (ProfilesV2/V3), replaces only the KH plugin and enables approved automatic updates. Existing installations remain untouched until approval; a saved opt-out suppresses later automatic deployment. Direct API attempts to bypass preview approval are rejected.

Admin-authorized drag/drop swaps complete key settings on the current page, preserving preset number, timing, direction, title and default/uploaded icon. Editing a moved title retains its artwork. The red shutdown icon was generated from the existing blue camera artwork, inspected visually, and packaged separately; the normal app retains its icon. No user production settings or Elgato data were changed for local verification.

Verification: 73 Node tests pass, including one-profile/two-page ZIP/import, legacy compatibility, swaps, approval expiry/staleness/authorization and plugin SDK navigation. Expanded rendered Admin smoke passes drag/drop, both preview pages, Keep without deployment and Confirm with a fixture desktop listener. PWA/native APK-origin remote smokes pass. Elgato validation and native profile structural checks pass in the build. Windows CI additionally verifies real PowerShell deployment against disposable data, backups, shortcut icon, installer/upgrade/standard-user/uninstall, and the signed Android build before publishing from main. Final workflow and verified release downloads provide publication evidence.

Read-only inspection of this PC's installed Stream Deck data confirmed the current V3 Pages/Controllers structure. No physical device import/navigation was performed. Physical camera/PTZ, the user's mail provider and Zoom participant checks remain as previously documented. OBS behavior is unchanged; live automatic Virtual Camera/preview was verified on installed OBS 32.2.2 in the preceding Admin change, not rerun for these profile/UI changes. Sources: https://docs.elgato.com/streamdeck/sdk/guides/profiles/ and https://docs.elgato.com/streamdeck/sdk/references/websocket/plugin/ .

Migration/rollback: shared settings and security survive; approval schema is stored only after deployment succeeds. Existing KH profiles and replaced plugin directories remain as backups. Reinstall the previous release and restore the retained Elgato backup for code/profile rollback without deleting shared data. Full/deck archives now contain the single two-page profile; older one-page native imports are still accepted. No DOCX was generated; Markdown remains authoritative.

Final local verification: Windows installer/plugin/profile/portable build and SHA256 verification pass. Packaged configured and first-run desktop smoke checks confirm 15 keys, Program fixture preview, hidden startup, tray creation and the initial Admin prompt. The profile preview was captured and visually inspected with both 15-key pages and confirm/keep controls visible. A transient OneDrive output-file lock required rebuilding, and native remote UI timed out under concurrent build load; the final rebuild and standalone native smoke both pass. These local transients did not require application changes.

## 2026-12-19 — Dated local backups and virtual audio routing

Created the pre-change source archive `../Local Backups/KH-Studio-before-audio-2026-12-19_15-57-04.zip` from stable v0.1.18 (3edc887), before editing on feature/audio-route-and-update-backups. Added npm run backup:local and the standing instruction in AGENTS.md for every subsequent update. Automatic full-settings archives run at installer machine initialization and first portable/controller launch of each new version. They retain credentials/managed OBS settings, exclude earlier archives, and are marked complete atomically only after writing. Corrupt marker metadata causes another backup rather than a startup failure. Before-audio snapshots support configuration rollback. No DOCX was produced; Markdown remains authoritative without the document runtime.

Audio root cause: previous ObsSetup explicitly mutes USB/global inputs and instructs users to keep their microphone in Zoom. The OBS Virtual Camera connection carries the composed picture, so audio requires a separate path. Added the original VB-CABLE Pack46 ZIP (unchanged, SHA256 bc44e8974191a5a2427d6c979e2dab08dbb09925f3f435dfa2f0ba3e45b6eb90) to build inputs, with vendor attribution/donationware/license information. It is not committed as a binary dependency. Both local and CI build/runtime verification pin the package; the Windows installer helper validates its signed publisher before requesting UAC for the visible vendor installer. Driver installation is explicit, machine-wide and separate from KH uninstall.

Routing: enumerate active Windows Core Audio endpoints using the native MMDevice API, select physical microphone/mixer, reject virtual/default/cable feedback, require the managed collection and idle stream/record/replay outputs. Add the dedicated WASAPI microphone to all four KH scenes and configure OBS media/application audio monitoring. Keep sources silent while changing the profile target; perform a normal OBS close/restart because SetProfileParameter persists the setting but does not call obs_set_audio_monitoring_device. Capture the shared template after normal close, then overlay verified live monitored/mute states into the shared template, including before OBS autosave. Never force-close OBS or alter Windows defaults. Zoom microphone selection remains a one-time per-account action, and ordinary Zoom speakers must remain outside the cable. Audio continues through freeze/FTB/video transitions. Detailed workflow: AUDIO.md.

Verification so far: 82 Node tests pass; the rendered Admin smoke verifies scan/mixer selection/audio application plus existing PIN/recovery/wizard/profile/edit flows. PWA and native APK-origin remote smokes pass. The pinned ZIP and installer Authenticode check pass locally without installing a driver. Read-only `node tools/verify-live-audio.mjs --run` against actual OBS 32.2.2 confirms monitoring/profile requests, WASAPI input kind, one muted audio source and four physical capture endpoints; no source or Windows default changed. VB-CABLE is absent on this development PC. Actual driver installation/reboot, audible cable transport, lip sync and Zoom participant reception remain unperformed; these are not described as fixture coverage. Final installer/package/Windows/Android publication evidence is supplied by the release workflow and final response.

Migration/rollback: no forced audio migration. New settings retain opt-in state, endpoint identities and shared profile/template configuration. Update backups are restorable through Admin and may reinstate the backed-up PIN. Keep all dated archives outside Git; restore prior source/code or a full settings archive as appropriate. The vendor driver is independently managed and preserved on KH uninstall. New setup and backup documentation records the exact locations and limitations.

Additional persistence verification: fixtures confirm a shared OBS template includes verified live monitor/mute state before the disk scene autosaves, provisions another account correctly and leaves the original OBS file unchanged. A raw legacy settings snapshot is taken before ConfigStore migration. A live silent autosave fixture was declined automatically because an OBS output was active; it made no changes. The current live OBS session was left running.

Final local package verification: Windows installer/plugin/profile/portable build passes with the original verified driver included. Packaged tray/console/Program-fixture smoke and release SHA256 checks pass. The Admin audio setup was captured and visually inspected with installation, scan, mixer selector, apply and licensing controls visible. The exact completed source is committed and pushed through main for the full Windows installation/upgrade/standard-user/uninstall/backup-preservation and signed Android release pipeline; published assets are verified before the final response.

## 2026-12-19 — Original supplied profile images

Created ../Local Backups/KH-Studio-2026-12-19T09-03-22.869Z-5cbc9bc.zip before changing feature/default-profile-artwork. Located all 21 original files under the adjacent Stream Deck/icons folder and inspected representative images against the conversation attachments. Copied each unchanged into its matching existing stock filename, retaining original 501 × 501 pixels. All 21 copies are byte-identical to their originals. icons/README.md records the mapping, including JW.org → home.png for the existing camera Home action. There is no website-opening action or layout/function change.

Stock identifiers are shared across the main console, Stream Deck renderer and generated two-page profile, PWA and packaged Android icons. Existing customIcon uploads take precedence, so they are preserved. App/tray/launcher/plugin branding, the red shutdown icon and separate generic plugin/action images were left intact. The PWA uses network-first loading and no-cache icon responses, so no service-worker behavior change is required.

Verification: 82 existing tests pass, including profile/custom-image round trips, action/layout preservation and bridge rendering. Final rendered preview, required UI/package smokes, archive-image comparisons, Windows/Android CI and published asset verification are recorded with this release. Hardware rendering on a physical Stream Deck, physical PTZ, actual virtual-cable/Zoom sound and real recovery-email delivery are unperformed checks as previously documented. No new OBS/audio functionality is introduced. Markdown remains the authoritative development log; no DOCX was generated.

Migration/rollback: no settings schema change or overwrite of user layouts/uploads. Stock artwork updates under the same identifiers; the existing Admin preview/keep policy still controls profile deployment. Reinstall the preceding release or restore the old stock PNGs from the dated source archive to roll back these images.

Final local verification: Admin, PWA and APK-origin remote smoke checks pass; Windows installer/plugin/portable/profile build and SHA256 validation pass. Packaged configured/first-run tray/Program-preview smoke checks pass. Compared all 21 original PNGs byte-for-byte with desktop/plugin/packaged/prepared-Android copies and all 30 embedded profile-key images. Captured and visually inspected the main Presets view and the complete two-page Admin preview. All labels, both Switch buttons and the Home/JW.org tile are visible. No live user profile/settings were deployed during these fixture checks. Main's release workflow reruns Windows installation/upgrade/standard-user/uninstall and signed Android checks; publication is completed only after verifying downloadable release assets.

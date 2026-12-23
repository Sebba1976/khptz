# Changelog

## 2026-12-18 — Admin security and guided setup candidate

Request: tray startup; hashed four-digit Admin PIN/change/recovery; guided setup and PTZ discovery; camera administration; full/deck backup/import; automatic OBS Virtual Camera; test before publication.

Files/rationale: desktop/main.mjs keeps initial launches hidden and routes Stream Deck management through Admin. config/app/platform/obs-launch modules migrate/verify automatic Virtual Camera. New admin-auth, camera-discovery, backups and web/admin modules enforce edits at the API, provide SMTP recovery, read-only scans, camera controls, guide and archives. camera.mjs uses documented CGI commands. machine-settings migrates the Admin verifier and forces explicitly restored OBS provisioning. Build/CI bundles Nodemailer/fflate, tests Admin UI and checks the PIN under a real standard Windows account. AGENTS.md and docs record behavior and the publication gate. Existing branding, layouts and ordinary controls remain.

Verification: 62 Node tests pass, including verified-TLS SMTP transmission/rejection, authorization and archive round trips/validation. Admin wizard/PIN/recovery UI, desktop tray/preview, PWA and native remote UI smoke checks pass. Elgato validation/package and local Windows installer/hash checks pass. Live OBS 32.2.2 confirms the application's automatic Virtual Camera path and Program PNG; prior output state restored, no physical camera commands. Real discovery scanned 253 addresses with no camera candidates. Final CI/hardware results: docs/DEV_LOG.md.

Migration: settings schema 1 → 2 enables automatic Virtual Camera once; later opt-outs persist. Default Admin PIN is 0000 without forced change; its salted scrypt verifier is separate from the remote PIN. Existing connections/buttons/profiles survive. Full backups contain credentials and may restore a different Admin PIN; imports save a rollback ZIP.

Candidate build 0.1.15 (application commit 6798a98) passed GitHub run 50282273813: Windows installation/upgrade/real standard-user sharing/uninstall and signed Android lint/build/signature checks succeeded. Stable publication was skipped pending physical hardware/mail-provider/Zoom checks. A follow-up test assertion matches a complete plaintext PIN field rather than four digits that could occur by chance inside a legitimate hash.

Rollback: retain a full backup before deployment. Reinstall the prior stable installer for code rollback, preserving shared data. Use this version's Admin import to restore a backup if needed; do not manually delete shared/security files. Prior versions do not enforce the new Admin gate.

## 2026-12-19 — Restore publication after completed updates

Request: correct stopping at pushed feature branches/candidates instead of publishing GitHub releases. The prior publication hold was an overly restrictive interpretation of the testing request.

Changed: AGENTS.md, README.md, docs/RELEASING.md and docs/ACCEPTANCE.md now require testing, committing/pushing to main, monitoring publication and verifying downloads. Unavailable hardware/provider checks are disclosed rather than independently withholding release. docs/RELEASE_NOTES.md explicitly lists those unperformed checks. docs/DEV_LOG.md records this correction. Release download documentation now matches the all-users installer and two profiles. No application code or stored data changed.

Verification: application candidate 0.1.15 previously passed the full Windows/Android workflow; the main-branch workflow reruns all tests and builds before publication. Final publication evidence is recorded in docs/DEV_LOG.md. Rollback: revert this documentation/process commit if instructed; application settings and migration behavior remain unchanged.

## 2026-12-19 — Installed clean-shutdown desktop shortcut

Request: provide an installed desktop shortcut to close background OBS and KH Studio before Windows shutdown, avoiding an abrupt OBS exit.

Changed: desktop/installer.nsh creates/removes the shared desktop shortcut; desktop/main.mjs handles --shutdown through the existing instance or a shutdown-only process. New src/shutdown.mjs and tools/close-obs.ps1 stop outputs and request a normal OBS window close, restricted to the current session and verified process identity. src/studio-stop.mjs and app/main entry points prevent automatic Stream Deck restart until explicit app launch/sign-in. Application close is idempotent and prevents late Virtual Camera restarts. package.json includes the native helper. Tests, CI, startup instructions and release notes cover the new flow and shortcut cleanup.

Verification: 69 tests pass, including native hidden-window WM_CLOSE, output finalization, timeout/error handling and restart prevention. Desktop/Admin/PWA/native remote smoke checks pass. The release workflow additionally runs the packaged shutdown flow and actual installer shortcut checks before publishing. Real user OBS plugins and the reported OS-shutdown error are not directly reproduced; no force termination is used.

Data/rollback: no settings schema or profile migration. A per-user operational stop marker is cleared by explicit app launch/sign-in startup. Camera/OBS/button/security data remains intact. Roll back by installing the previous release if needed; normal app launch resumes the controller and existing settings remain preserved.

## 2026-12-19 — Single Stream Deck profile, preview approval and button rearrangement

Request: investigate the separate Presets/PTZ profiles; restore one profile with two pages; add Auto Install / Update Plugin / Profile with preview/confirm/keep; drag buttons to rearrange; distinguish the shutdown shortcut in red.

Finding: v0.1.6 (f26f43e) introduced the two flat profiles; v0.1.5 had one flat profile with virtual page switching. The new native profile has real Presets/PTZ pages and SDK page navigation under one profile name.

Files/rationale: new button-layout/deck-profile/deck-review modules centralize resolved keys, native two-page archives and expiring approval. Plugin, build, backup and release tooling now use one profile. Desktop/user-integration gates existing-plugin updates on approval, backs up KH profile directories and preserves unrelated data. App/config/API/UI support Admin-authorized swaps, current-layout preview and automatic-update preference. web/deck-manager.js renders both proposed pages with confirm/keep. Installer and icons/shutdown.png give only the close shortcut a red icon. Tests/CI exercise migration and preserve old profile import compatibility. Setup/admin/startup/release docs describe migration.

Verification: 73 Node tests pass; Admin UI verifies drag swap, preview/keep/confirm plus PIN/recovery/setup. PWA and native remote smoke checks pass. Final packaged checks and Windows/Android publication evidence are recorded in docs/DEV_LOG.md and the release workflow. Physical Stream Deck import/key operation and intended camera/Zoom/mail-provider checks remain unavailable; fixtures are not reported as hardware tests.

Migration/rollback: shared connections, security and button assignments remain intact. Existing plugin/profile files stay until approval; approval adds the one-profile/two-page format and backs up existing KH files. Later automatic updates can be disabled. Legacy one-page imports remain supported. Reinstall the previous release and restore the retained Elgato backup if rolling back profile format; preserve shared application data. Markdown development log remains authoritative without the document runtime.

## 2026-12-19 — Dated update backups and OBS audio into Zoom

Request: create a dated local backup for every update; include a virtual audio cable feed because audio from OBS is missing in Zoom.

Finding: earlier setup deliberately muted USB/global OBS audio and delegated audio to Zoom. Virtual Camera alone supplies no audio path. Installed OBS 32.2.2 has the required audio-monitor/profile APIs; its single audio source is muted. Four physical capture endpoints are present locally, but VB-CABLE is absent.

Files/rationale: new update-backup.mjs creates a dated full-settings ZIP once per version at machine initialization/first app launch; a successful archive precedes the atomic version marker. tools/backup-local.mjs and AGENTS.md persist dated source-backup practice. New audio-routing.mjs, native audio enumeration/install helpers and web/audio-setup.js provide PIN-protected scan/mixer selection/configuration. The original VB-CABLE ZIP is downloaded/pinned in build.py and included unmodified in desktop/plugin/portable bundles; manufacturer signature is checked before UAC launch. Sources are staged silently, monitoring uses the cable after a normal idle OBS restart, and media/mic persist in the shared template. Desktop/cable/default/identified Zoom captures are excluded. setup.mjs allows the nonvisual microphone on the black scene. API/UI/installer hooks, tests, CI, attribution and setup/backup docs are updated.

Verification: 82 tests pass, including real read-only Windows endpoint enumeration, dated archive round trips/one-per-version/failure handling, feedback exclusions, staged restart ordering, scene rebuild and PIN gates. Admin UI checks audio scan/selection/configure alongside all existing setup/profile/security flows. PWA/native remote checks pass. Local original driver SHA256 and Authenticode verification pass without driver installation. Read-only OBS compatibility check passes; no current OBS source/default device was changed. Final packaged and GitHub Windows/Android checks are recorded in docs/DEV_LOG.md and release workflow. Actual cable audio/driver reboot/Zoom participant sound and timing remain unverified.

Data/rollback: existing audio behavior remains until Admin configures routing. Shared app/security/button data is preserved; dated backups contain credentials and use existing data-folder permissions. No automatic pruning. Configure creates a before-audio full-settings archive. Restore through Admin, close OBS and prepare it again; choose the intended Zoom microphone. Code rollback uses the dated source archive/previous installer. The independently installed VB-CABLE driver remains installed after KH uninstall; use its original vendor installer to remove it if required.

## 2026-12-19 — Supplied default profile artwork

Request: use the 21 supplied images for the default setup profile.

Changed: replaced the matching 21 stock button PNGs in icons/ with byte-identical original 501 × 501 files from the adjacent Stream Deck/icons folder. icons/README.md records the filename/action mapping. The supplied JW.org tile occupies the existing Home button and retains its camera-home command. The same stock files flow into both native profile pages, desktop, PWA and Android bundles. Release notes document the update. No application logic, button assignments, profile structure, custom uploads or branding assets changed.

Verification: all original copies were compared byte-for-byte; 82 existing tests pass, including custom-image/profile round trips and preserved assignments. Required UI/build/package and Windows/Android release results are recorded in docs/DEV_LOG.md and the release workflow. Physical Stream Deck rendering remains unavailable for verification; screenshots/package checks do not represent a physical device test.

Backup/rollback: dated pre-change source archive KH-Studio-2026-12-19T09-03-22.869Z-5cbc9bc.zip retained under ../Local Backups/. Existing uploaded custom icons remain selected; stock-image identifiers now resolve to the new artwork. Reinstall the prior release or restore the old stock PNGs from this archive for artwork rollback. No settings schema/data migration is introduced.

## 2026-12-19 — Empty default button titles

Request: do not add text to the default profile's button title fields.

Changed: src/layouts.json defines all 30 title fields as empty. src/button-layout.mjs resolves separate accessibility labels by action so moved buttons remain identifiable without visible titles. web/app.js and remote/remote.js use those labels for screen readers; web/deck-manager.js removes preview placeholder dashes. Existing runtime Stream Deck setTitle calls now send empty strings for defaults and still support saved custom titles. No artwork or actions changed. Existing API/profile/bridge/drag/UI checks and documentation are updated.

Verification: 82 tests pass, including blank title fields in native profile action settings, real bridge title clearing after a custom title, image/page navigation with empty titles, saved custom-title preservation and correct nonvisual labels after drag. Final UI/package and Windows/Android release checks are recorded in docs/DEV_LOG.md and the release workflow. Physical Stream Deck rendering remains unverified.

Backup/rollback: pre-change dated source archive KH-Studio-2026-12-19T10-46-11.644Z-712c041.zip retained in ../Local Backups/. Stock defaults become untitled; existing explicit button overrides are not rewritten. No settings schema change. Roll back the code using the prior release/archive if needed; user artwork, arrangements and connection/security settings are preserved.

## 2026-12-23 — Automatic PC microphone / room audio setup

Request: include the PC microphone/line input carrying the room speaker and audience feed in the OBS-to-Zoom cable route, and automate setup.

Finding: manual input capture already existed, but setup could remain OBS-only when multiple recording devices were present. Native enumeration did not expose Windows' default recording/communications role, so it could not choose the usual PC input automatically.

Changed: tools/audio-devices.ps1 reads the capture default roles and emits UTF-8 endpoint metadata without changing Windows defaults. src/audio-routing.mjs resolves automatic PC input to a concrete device, mixes it with OBS media using the existing all-scene microphone capture, preserves saved/manual/OBS-only selections and reports disconnected/muted/misrouted input states. web/audio-setup.js and web/admin.js add one-click automatic configuration in Admin and the guided setup without requiring a scan; explicit manual selection remains. Existing fixtures, audio/renderer tests and the read-only live check cover the new paths. AUDIO.md and release notes describe operation and limits. Default button titles remain empty; no profile/artwork/branding change.

Verification: 86 Node tests pass. The rendered Admin check verifies guided automatic setup before scanning, selection among multiple endpoints, manual override and reapplying automatic selection. A read-only query against installed OBS 32.2.2 and four native capture endpoints identifies the current Windows default; no live settings/outputs were changed. Final build, packaged startup, remote smoke and Windows/Android publication results are recorded in docs/DEV_LOG.md and the release workflow. Actual room input/cable/Zoom sound remains unperformed: VB-CABLE is absent locally.

Backup/migration/rollback: source archive KH-Studio-2026-12-23T07-03-41.653Z-2ab5a05.zip retained under ../Local Backups/. No settings schema or endpoint migration; automatic setup saves the selected concrete identity in the existing fields. An existing choice is changed only by an explicit setup action; a missing saved device is reported rather than replaced silently. Automatic setup retains the normal before-audio archive and update backups. Reinstall the previous release or import the before-audio full backup and prepare OBS to roll back. Zoom microphone selection and Windows defaults are not changed automatically.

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

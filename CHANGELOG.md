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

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

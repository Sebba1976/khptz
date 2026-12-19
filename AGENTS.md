# KH Studio verification and publication

Preserve the existing application, branding and user data. Follow the workspace's parent AGENTS.md when present. Make targeted changes on a feature branch.

Default profile button title fields must remain empty (user instruction, 2026-12-19). Do not populate them from action names or accessibility labels. Preserve explicit saved custom titles; keep nonvisual control names separate from visible title overlays.

Before each update, run `npm run backup:local` to create a dated tracked-source archive under `../Local Backups/`. Keep these local archives outside Git; do not delete older backups. Installed/portable app updates also save a dated full settings backup once per new version under the app data folder's `backups/updates/` directory. Record backup paths and verification in the development log. This is a standing user instruction from 2026-12-19.

The user requires continued commits, pushes and published releases after updates (clarified 2026-12-19). Test the changes, then merge/push to `main`, monitor the automatic release workflow and verify the published downloads before ending the task. Do not stop at a feature branch or candidate build unless the user explicitly requests that. Before publication:

1. Run `npm test`, `npm run smoke:admin`, `npm run smoke:remote`, and `npm run smoke:native-remote`.
2. Build `npm run dist:win`, run `npm run smoke:desktop -- --packaged` and `node tools/verify-artifacts.mjs`.
3. Confirm disposable Windows CI install/upgrade/standard-user/uninstall checks and the signed Android build pass.
4. Record live OBS verification and any hardware/provider checks performed. Do not call mocks physical-camera, physical-Stream-Deck, actual-email-account or Zoom participant verification.
5. Record unavailable equipment/accounts and unperformed checks honestly in the release notes and development log. Their absence alone does not withhold an otherwise passing release. Fix actual test/build failures before publication; report genuine blockers clearly.

Keep CHANGELOG.md chronological and docs/DEV_LOG.md current, including migration and rollback. Maintain a DOCX log when the document runtime is available. Never commit credentials, runtime settings, PIN verifiers or private signing keys.

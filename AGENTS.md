# KH Studio verification and publication

Preserve the existing application, branding and user data. Follow the workspace's parent AGENTS.md when present. Make targeted changes on a feature branch.

The user requires continued commits, pushes and published releases after updates (clarified 2026-12-19). Test the changes, then merge/push to `main`, monitor the automatic release workflow and verify the published downloads before ending the task. Do not stop at a feature branch or candidate build unless the user explicitly requests that. Before publication:

1. Run `npm test`, `npm run smoke:admin`, `npm run smoke:remote`, and `npm run smoke:native-remote`.
2. Build `npm run dist:win`, run `npm run smoke:desktop -- --packaged` and `node tools/verify-artifacts.mjs`.
3. Confirm disposable Windows CI install/upgrade/standard-user/uninstall checks and the signed Android build pass.
4. Record live OBS verification and any hardware/provider checks performed. Do not call mocks physical-camera, physical-Stream-Deck, actual-email-account or Zoom participant verification.
5. Record unavailable equipment/accounts and unperformed checks honestly in the release notes and development log. Their absence alone does not withhold an otherwise passing release. Fix actual test/build failures before publication; report genuine blockers clearly.

Keep CHANGELOG.md chronological and docs/DEV_LOG.md current, including migration and rollback. Maintain a DOCX log when the document runtime is available. Never commit credentials, runtime settings, PIN verifiers or private signing keys.

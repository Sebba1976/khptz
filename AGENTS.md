# KH Studio verification and publication

Preserve the existing application, branding and user data. Follow the workspace's parent AGENTS.md when present. Make targeted changes on a feature branch.

The user requires all functionality to be tested and confirmed before publication, for the remainder of this project. Before merging to `main` (which publishes automatically):

1. Run `npm test`, `npm run smoke:admin`, `npm run smoke:remote`, and `npm run smoke:native-remote`.
2. Build `npm run dist:win`, run `npm run smoke:desktop -- --packaged` and `node tools/verify-artifacts.mjs`.
3. Confirm disposable Windows CI install/upgrade/standard-user/uninstall checks and the signed Android build pass.
4. Record live OBS verification and required hardware/provider checks. Do not call mocks physical-camera, physical-Stream-Deck, actual-email-account or Zoom participant verification.
5. If required equipment/accounts are unavailable, keep the candidate on its feature branch, provide build artifacts and explain remaining checks. Do not publish an unverified candidate as the stable release.

Keep CHANGELOG.md chronological and docs/DEV_LOG.md current, including migration and rollback. Maintain a DOCX log when the document runtime is available. Never commit credentials, runtime settings, PIN verifiers or private signing keys.

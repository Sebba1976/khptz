# Dated local backups

Before every development update, run `npm run backup:local`. It archives the current Git commit to `../Local Backups/KH-Studio-<UTC timestamp>-<commit>.zip`, outside the repository. Existing backups are retained. This is tracked source; uncommitted edits, dependencies, runtime data and release-signing keys are excluded. Commit completed changes normally; retain the previous archive for rollback.

Installed updates also save a full restorable settings ZIP once for each new app version. The installer performs this during machine initialization; a portable copy does it on its first launch of that version. Existing installations without a version marker get a baseline backup on their first updated run. The marker is written atomically only after a successful archive write. A backup failure stops the update/startup rather than falsely recording success; damaged marker metadata creates an additional backup. Repeated launches of the same version do not duplicate it.

Locations:

- Installed: `%ProgramData%\KH Studio\data\backups\updates\`
- Portable: `%APPDATA%\KH Studio\backups\updates\`

Filenames include the target version, UTC date/time and a unique suffix. **KH Studio → Open settings folder** opens the containing data folder. These are the same full-settings ZIP format as Admin export: restore through **Admin → Backup & restore → Full program settings**. A restore may reinstate an older Admin PIN. Close OBS and use Prepare / launch OBS after restoring its saved profile.

Archives include KH connections, button actions/icons, hashed PINs, mail/remote credentials and saved managed OBS template/held frames. They do not export camera firmware/motor memories, unrelated OBS/Stream Deck profiles, the running apps or signed Android private keys. Backups are local and contain credentials: retain them securely. Existing Windows data-folder permissions apply. Backups are excluded from subsequent archives so they cannot grow recursively; no automatic deletion is performed.

Audio configuration additionally saves `backups/before-audio-<UTC date>-<unique suffix>.zip` before altering the managed setup. Existing before-import and Stream Deck deployment backups remain in place.

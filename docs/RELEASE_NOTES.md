Download **KH-Studio-*-Setup.exe** for the all-users Windows installer and **KH-Studio-Remote-*.apk** for the signed Android remote.

KH Studio now starts hidden in the system tray on every initial launch. Open its tray icon to use the console. New installs open a guided camera/OBS setup flow after Admin unlock, including read-only LAN PTZ discovery and manual camera entry.

Initial Admin PIN: **0000**, with no forced change. Settings, button edits, camera preset saving/image settings, remote configuration and imports require Admin unlock. PINs use salted hashes. Change the PIN by entering the correct existing PIN and the new PIN twice. Configure a recovery email and verified-TLS SMTP service in Admin, send a test email and check the mailbox before relying on PIN recovery. Email address alone is insufficient. Ordinary preset recall, PTZ, Stop, Share, FTB and page switching remain available while locked.

Automatic OBS Virtual Camera now defaults on after setup and is enabled once for legacy schema-1 settings. OBS launches with its Virtual Camera flag; KH Studio checks actual output status and reports driver/output failures separately from connection failures. Later Admin opt-outs persist. Select **OBS Virtual Camera** in Zoom once; audio stays in Zoom.

Admin includes full program backup/import and separate Stream Deck profiles/icons ZIPs. Full backups contain credentials and hashed PINs: keep them secure. Imports validate before applying and save rollback archives. Full restore uses the backup's Admin PIN; close OBS and use Prepare / launch OBS to apply the saved profile. Hardware preset positions remain inside the camera.

Existing shared settings and both Stream Deck layouts are preserved across Windows users. Install once with admin approval, then use one signed-in operator session at a time. Stream Deck management is in Admin. OBS Studio and Elgato Stream Deck remain separate prerequisites. The remote APK/PWA uses the same LAN and its own pairing PIN.

Supporting files include the plugin, two fallback profiles, portable/source ZIP and SHA256 checksums. The Windows installer is unsigned; the Android APK retains the existing release signing identity. Follow the setup guide to verify the intended USB/PTZ device, physical controls and Zoom picture before production use.

Verification: automated integration/security tests, desktop/remote UI smoke checks, Windows installer/upgrade/standard-user checks, and signed Android lint/build/signature checks run before publication. Automatic Virtual Camera and Program preview were also verified against installed OBS 32.2.2. The intended physical PTZ camera settings/preset saves, physical Stream Deck keys, recovery through the user's real email provider, and a Zoom participant view were unavailable for live verification. Those deployment checks remain documented without being presented as tested.

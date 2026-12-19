# Administration and guided setup

Every initial launch keeps the controller hidden in the Windows notification area. Click the tray icon to open it. A second explicit desktop/Start-menu launch opens the existing controller. New installs show a welcome notification; opening the controller starts guided setup.

## Admin PIN and recovery

Initial PIN: **0000**, with no forced change. Unlock Admin to edit button actions/titles/icons, camera connections/presets/settings, transition timings, remote configuration, backups or OBS setup. Ordinary preset recall, movement, Stop, Share, FTB and layout switching remain available while locked. The API checks authorization independently of the screens.

Sessions expire after 10 minutes without API activity and always after 30 minutes. **Lock Admin** ends the current session. Changing the PIN requires the correct existing PIN and two matching new four-digit entries. Changes/resets invalidate all Admin sessions. Leading zeroes work. `admin-security.json` stores a salted scrypt verifier; raw PINs and reset codes are not saved. Guessing is rate-limited. Admin and remote pairing use separate PINs.

In Admin, enter one recovery email, a sender email, SMTP hostname/port and any required account credentials. Use a provider-supported SMTP relay or app password. Implicit TLS normally uses 465; STARTTLS normally uses 587. TLS and certificate verification are required. Providers requiring OAuth without password/app-password SMTP support need a compatible relay. Blank password retains the saved password. Save, send a test email and check the mailbox before relying on recovery. An email address alone cannot send mail.

Choose **Forgot PIN → Email reset code** at the unlock prompt. An eight-digit code is sent only to the saved recovery email. Enter it, a new four-digit PIN and its confirmation. Codes expire after ten minutes, permit five guesses and work once. Requests have cooldown/hourly limits. Restart invalidates an outstanding code. Without configured delivery or mailbox access, recovery is unavailable; resolve SMTP/mailbox access with the administrator.

The PIN gate protects KH Studio operations. Windows administrators, direct file editing, OBS, Elgato and the camera's independent web interface retain their own access. Shared Windows data permissions remain compatible with operation across profiles.

## Guided setup and discovery

1. Open the tray controller and enter the initial/existing Admin PIN.
2. Connect USB video and Ethernet control. Scan/select a camera or manually enter its address and credentials. Save and test sends a read-only device query.
3. Prepare/launch OBS, discover USB cameras/displays, choose sources and build scenes. Stop OBS outputs before building. Share defaults to the highest numbered screen.
4. Verify Program preview/Virtual Camera. Select **OBS Virtual Camera** once in Zoom video settings; use **OBS audio → Zoom** below to configure VB-CABLE and choose **CABLE Output** as the Zoom microphone. See [audio setup](AUDIO.md).

Run the guide again from Admin. Existing connection and transition controls remain in **Setup & connections**, behind the PIN.

Discovery uses ONVIF WS-Discovery and read-only PTZOptics CGI device queries on connected private IPv4 networks. It probes at most 508 nearby addresses, within each interface's subnet/current /24 block, with bounded concurrency/timeouts. It sends no movement/settings commands. Enable ONVIF on the camera if necessary. VLANs, blocked multicast, authentication and other subnets can hide cameras; manual entry remains available. ONVIF candidates still need compatible PTZOptics CGI support.

## Camera controls

**Read camera settings** exposes brightness/luminance, contrast, saturation, focus mode, white balance and exposure mode. Values are validated; model/firmware support varies and failures are shown. Changes apply immediately.

Position the camera normally, then save its current position in Admin. Confirm overwriting the selected hardware preset. Use **1–89 or 100–254**; 90–99 are reserved. Button edits assign recall numbers without saving positions.

References: [PTZOptics HTTP API](https://docs.ptzoptics.com/resources/http-api/), [image query](https://docs.ptzoptics.com/resources/http-api/query/get-image-config/), [device query](https://docs.ptzoptics.com/resources/http-api/query/get-device-config/), [preset commands](https://docs.ptzoptics.com/resources/http-api/movement/preset-commands-get-preset-command/). Controls use documented `post_image_value` and `ptzcmd&posset` commands.

## OBS audio → Zoom

Install the included VB-CABLE driver (Windows administrator approval/reboot), scan/select the microphone or mixer and configure audio. Applying restarts idle OBS to activate its monitor device. Recording/streaming/replay must be stopped. Choose CABLE Output once as the Zoom microphone and keep Zoom playback on normal speakers/headphones. Desktop loopback and cable captures are excluded. [Detailed setup and vendor licensing](AUDIO.md).

## Backup and restore

- **Full program settings:** connections, buttons/icons, hashed Admin/pairing PINs, SMTP credentials, paired sessions, certificates, held frames and captured KH OBS collection/profile. Contains credentials: store securely. Unrelated OBS/Elgato profiles and OBS streaming-service credentials are excluded.
- **Stream Deck profiles & icons only:** one native KH profile containing Presets and PTZ pages, action metadata and default/uploaded icons. Excludes connections, PINs and mail settings. Older one-page KH profile imports remain supported.

Every new app version also saves a dated local full-settings archive under `backups/updates/`. These contain credentials and are retained; see [dated backups](UPDATE_BACKUPS.md). Manual export filenames include UTC date/time.

Import the matching ZIP type and select the replacement confirmation. Validation happens before writing; a `backups/before-import-*.zip` rollback archive is saved first. Full restore replaces managed optional settings, removing remote identity/session files absent in the backup. Legacy full archives without an Admin verifier retain current Admin settings. Native KH profiles exported by this version can be imported as deck backups. Legacy button JSON remains supported in the sidebar.

After full restore, unlock with the backup's PIN, close OBS, then use **Prepare / launch OBS** to apply the saved profile. Camera operations pause while OBS restore is pending. The app does not interrupt recording/streaming automatically. Device identifiers may differ on another PC; rerun setup to choose them.

Hardware preset positions and live image/focus/exposure values stay inside the camera: this interface does not supply a complete camera-memory export. Program connections, speeds, timings and preset assignments are included; backups are not camera firmware/configuration dumps.

## Automatic Virtual Camera

New installs enable automatic Virtual Camera after setup. Schema-1 settings migrate once to enable the previously disabled default; later Admin opt-outs persist. Configured OBS launches with `--startvirtualcam`; the controller also starts/checks the output after the managed collection connects, confirms active status and retries failures at a bounded interval. Output failure is reported separately from OBS connection failure. This uses the signed-in desktop session and OBS's output, rather than a Windows service. See [OBS launch parameters](https://obsproject.com/kb/launch-parameters).

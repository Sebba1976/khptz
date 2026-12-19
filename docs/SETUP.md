# KH Studio — setup and operation

A Windows companion and installable Stream Deck plugin for one USB camera, PTZOptics-style Ethernet control, OBS scene transitions and Zoom video. The main 15-key page matches the supplied Alternate Layout; Switch opens the directional PTZ page. All 30 logical slots are editable, including the unused slots.

Download the Windows installer from [GitHub Releases](https://github.com/Sebba1976/khptz/releases/latest) and open KH Studio from the Start menu. It includes the desktop runtime and Stream Deck package. The earlier local source packages are preserved separately; this repository is the current source of truth. A versioned portable/source ZIP is also included in each release.

The installer requires administrator approval once, installs for all users, and starts KH Studio in the notification area at each user's sign-in. OBS launches there too. Click KH Studio's tray icon to open the dashboard. Configure the camera once: the shared machine settings, managed OBS setup and KH Stream Deck layouts are carried into the general user account automatically. See [Windows startup and migration](STARTUP.md).

## Start here

1. Open **KH Studio**. The desktop window shows the local dashboard. Closing it keeps the controller in the tray; use **Quit** to exit. For the portable version, open **`Start KH Studio.cmd`** to use a browser at **http://127.0.0.1:19101**. The portable launcher uses Node.js 24 if installed, or Stream Deck's bundled runtime; the desktop installer bundles its own runtime. After setup, starting the service also launches OBS with the KH collection if OBS is closed.
2. In **Setup & connections**, click **Prepare / launch OBS** if OBS is not running. KH reads the local OBS WebSocket settings automatically. If WebSocket is disabled, close OBS once and use this button; it backs up and enables that connection before launching OBS. First-run or recovery dialogs appear in OBS itself.
3. Enter the **camera's Ethernet IP address**. It is separate from the USB video device. `192.168.100.88` is a starting default, not a detected camera address. If necessary, enter the camera username and password under Advanced.
4. Click **Discover devices** if you want to choose sources yourself, then **Save & build OBS setup**. Discovery is also performed automatically by the setup button. A single camera or one clearly named PTZ/capture device is selected automatically. Ambiguous cameras require one selection. Share defaults to the highest Windows display number, and can be changed to any discovered display.
5. Click **Start Virtual Camera**. In **Zoom → Settings → Video**, select **OBS Virtual Camera** once. For audio from OBS, follow [OBS audio → Zoom](AUDIO.md): install VB-CABLE from Admin, scan/select the microphone or USB mixer, apply the route, then select **CABLE Output** as Zoom's microphone. Keep Zoom playback on normal speakers/headphones. OBS's virtual camera should use **Program output**; new KH collections default to it.
6. Choose **Stream Deck → Auto Install / Update Plugin / Profile**, unlock Admin and review both 5-column × 3-row pages. Confirm to install/update, or choose **Keep existing profile / layout** to leave it unchanged. Select **KH Studio** on the device; **Switch** changes between Presets and PTZ within this one profile. Edit actions, titles and custom images in KH Studio; keys update within about a second. In Edit buttons mode, drag a button onto another to swap all its settings and artwork. The portable package also supplies `Install Stream Deck Plugin.cmd`; `release/KH Studio.streamDeckProfile` is the single-profile import fallback.

Version 0.1.6 introduced separate Presets and PTZ profiles. Upgrading now retains existing plugin/profile files until you approve the preview. Approval builds the new two-page profile from the current app settings and backs up existing KH profile directories; personal profiles are preserved. Automatic updates at later startups can be disabled in Admin. For the original **KH Camera / OBS** plugin or **KH Studio - 15 Key** profile, close the old portable controller first. Existing app settings persist; the dashboard reports a missing or mismatched plugin.

The Program output preview starts automatically when OBS connects. It requests the current Program scene from OBS WebSocket, including when another scene collection is active. It shows camera, display, held frame or black according to the actual OBS output. Connection or screenshot errors are shown below the preview; no separate USB camera capture is opened.

The original local OBS collection was created and checked during development. On each installation, confirm the USB feed and Ethernet address refer to the intended camera. Real camera travel times must be calibrated. The physical Stream Deck was disconnected during the original verification.

## What setup creates

A separate **KH Studio v1** OBS scene collection:

| Scene | Source | Purpose |
| --- | --- | --- |
| KH Studio - Camera | KH Studio - USB Camera / Video Capture Device | One shared USB camera feed for every preset |
| KH Studio - Share | KH Studio - Display / Display Capture | Chosen Windows display |
| KH Studio - Black | Empty | Black output while the camera travels |
| KH Studio - Hold | KH Studio - Still / Image | Last composed frame while the camera travels |

Setup creates and connects the actual sources, fits them to the existing OBS canvas without stretching, keeps the USB device active while hidden, clears scene transition overrides, and initially mutes the USB/global audio inputs. The separate Admin audio setup adds a dedicated microphone/mixer on all four scenes and routes OBS audio to the cable. Your OBS profile, resolution, output encoder and other scene collections remain available. Rebuilding updates these managed sources rather than duplicating them. Stop Virtual Camera, recording and streaming before rebuilding or switching collections.

Preset names refer to camera positions, not different USB feeds. The default six buttons recall camera memories **1–6**: Wide, Speaker, Reader, Table, Speaker & Reader, Demo. This version recalls existing camera memories; it does not program or overwrite positions.

## Operating

- **Preset / hold frame:** capture current Program → load an OBS image source → cut to that image → send Ethernet preset recall → wait for the configured travel/focus interval → crossfade back to the live USB feed.
- **Preset / black:** fade to black → send recall → wait → fade back to camera.
- **Share:** crossfade between the chosen display and camera. The saved display choice persists; running setup with Automatic chooses the highest current screen number again.
- **FTB:** fade to black; press again to restore the prior camera/display output.
- **PTZ / Zoom:** press and hold, release to stop. A 10-second watchdog stops a held movement. Stop requests retry transient failures; a timed-out start also triggers a stop attempt. The dashboard's **Stop PTZ** cancels pending preset reveals and sends pan/tilt and zoom stops. Network or power loss can prevent a software stop from reaching the camera.
- **Home:** a direct camera home command. It does not cover the move.
- **Switch:** Presets ↔ PTZ. Pages are tracked independently per Stream Deck device and for the dashboard.

**Arrival is time-based.** The camera's HTTP acknowledgement is not a motor-completion message. Default wait: 3000 ms; default black fade: 250 ms; return fade: 400 ms; Share fade: 250 ms. Calibrate the longest move and allow focus settling. Every preset can override its wait and transition mode. A failed recall leaves the picture held or black. Return to camera only when the position is suitable.

## Customizing

In the dashboard, enable **Edit buttons**, then select any slot. Choose its action, title, preset number, movement direction, wait override and transition override. Upload a PNG, JPG or WebP; it is resized to a 144 × 144 PNG and stored locally. **Reset slot** restores its default. Changes appear on connected Stream Deck keys automatically.

Select a KH Studio Key in Elgato's app to open its property inspector, choose Presets or PTZ, and click **Edit this button**. The editor opens at that key's coordinates. Add the KH Studio Key action to another slot to use that slot's mapping. Mappings are by page and position and are shared across devices; all keys on this 15-key template should use KH Studio Key. Other Stream Deck hardware sizes are not supplied with templates.

Use **Admin → Backup & restore** for a full program ZIP or Stream Deck profiles/icons only. Imports require Admin unlock and replacement confirmation; a rollback ZIP is saved first. Full archives contain credentials/PIN verifiers and the managed OBS setup. Deck archives exclude credentials. Legacy button JSON imports remain supported. See [Admin, guided setup, camera discovery and recovery](ADMIN.md).

## Zoom behavior

The signal path is **USB camera / display → OBS Program → OBS Virtual Camera → Zoom camera tile**. Share replaces the video in that tile with a crossfade. It does not initiate Zoom's native screen-share or change Zoom's meeting controls. OBS microphone/media/application sound uses the separate [virtual-cable connection](AUDIO.md); desktop loopback is excluded to avoid returning Zoom playback. For native high-resolution content sharing, use Zoom's own Share controls separately.

This avoids a Zoom developer application, OAuth setup and an embedded replacement meeting client. Zoom camera selection is a supported one-time user setting. No meeting is started or joined by this app.

## Files and runtime

- `src/`: Node.js 24 service, OBS v5 client, Admin authorization/recovery, backups, discovery, PTZ transport and switching/Stream Deck integration.
- `desktop/`: Electron desktop window, tray lifetime and plugin installation menu.
- `web/`: dashboard, local preview and button editor.
- `release/`: Elgato CLI-validated plugin package, editable unpacked plugin and fallback profile import.
- `tools/launch.ps1`: hidden service launcher with an existing-service check; opening it twice reuses the running app.
- `tools/displays.ps1`: read-only Windows display/device enumeration, used to match OBS IDs to Windows screen numbers.
- `tests/`: automated switching, setup, configuration, motion, HTTP security, native WebSocket authentication and Stream Deck bridge checks.
- `ARCHITECTURE.md`: investigation, implementation choices, API references and next steps.
- `VERIFICATION.md`: what was tested and what remains for a hardware trial.

Installed copies share settings, credentials and held-frame images under **`%ProgramData%/KH Studio/data`**; standalone portable copies use **`%APPDATA%/KH Studio`**, outside this source/release folder. Passwords are local plaintext protected by your Windows account/folder permissions; they are not returned to the dashboard or exported with button backups. Keep this Windows account trusted. Held images can contain camera or screen content and persist locally until replaced. The service binds only to `127.0.0.1:19101`, checks Host/Origin, and requires a session token for changes.

The desktop app or plugin starts the service when necessary; an existing service is reused. Keep its owning application running. Closing the desktop window keeps it in the tray; choose **KH Studio → Quit** to exit. Closing a portable dashboard tab does not stop its hidden service. To stop a foreground developer session, use Ctrl+C. For a hidden portable session, exit its Node process through Task Manager after stopping movement. Windows autostart is not installed.

## Development and verification

```powershell
cd khptz
npm ci
npm test
npm run build
npm run desktop
npm run dist:win
```

Build requires Python 3 and Node.js 24. `npm ci` installs the pinned Elgato CLI and desktop build tools. Build validates the manifest/profile and writes a fresh `.streamDeckPlugin`; `dist:win` also writes the Windows installer. No native Node addons are needed. GitHub builds and publishes installers automatically on each update to `main`.

Optional verification of the configured **local OBS** installation:

```powershell
node tools/verify-live-obs.mjs --run
```

That check changes Program scenes temporarily and tests Virtual Camera, then restores the previous scene/output state. It **stubs all physical preset commands**, so it never moves the camera. Do not run it during a live meeting or production output.

# KH Studio

[![Build and release](https://github.com/Sebba1976/khptz/actions/workflows/release.yml/badge.svg)](https://github.com/Sebba1976/khptz/actions/workflows/release.yml)

USB camera video, PTZOptics-style Ethernet control, automated OBS setup, and customizable Stream Deck preset/PTZ layouts. OBS Virtual Camera sends the composed picture to Zoom. Preset changes support held-frame crossfades or fades through black; Share crossfades to a designated Windows display, defaulting to the highest screen number.

## Install

1. Download **`KH-Studio-<version>-Setup.exe`** from the [latest release](https://github.com/Sebba1976/khptz/releases/latest).
2. Run the installer with administrator approval once. KH Studio installs for all Windows users and starts in the notification area at every sign-in. Open its controller from the tray icon, desktop or Start menu. OBS also launches into the notification area. Its runtime is included; Node.js is not a user prerequisite. [Startup details](docs/STARTUP.md).
3. Open the tray controller and unlock Admin with **0000** on a new install. The PIN may be retained or changed in Admin. Follow the guide to scan/select a camera, enter Ethernet details, choose USB video/display and build OBS scenes.
4. In **Admin → Stream Deck → Auto Install / Update Plugin / Profile**, preview the two pages and confirm, or keep the existing plugin/layout. Select **KH Studio** in Elgato's app: **Switch** changes between its Presets and PTZ pages. In Edit buttons mode, drag one button onto another to swap positions. Button and camera settings require Admin unlock.
5. Virtual Camera starts automatically after setup. Select **OBS Virtual Camera** in Zoom video settings once. For OBS sound, use **Admin → OBS audio → Zoom**, install the included VB-CABLE driver, select your microphone/mixer, then choose **CABLE Output** as the Zoom microphone. See [audio setup](docs/AUDIO.md). See [Admin, recovery, camera controls and backups](docs/ADMIN.md).

Install [OBS Studio](https://obsproject.com/) and [Elgato Stream Deck](https://www.elgato.com/downloads) separately for all users. Stream Deck 7.1+ is required for the plugin. Desktop installers are for Windows x64 and are currently unsigned. The installer migrates the admin's existing setup into `%ProgramData%/KH Studio/data`, shares app settings/artwork/PINs across accounts, and provisions the managed OBS setup and KH Stream Deck layouts for each user. Original files and shared settings survive uninstall. See [upgrade and account-sharing details](docs/STARTUP.md).

Closing the desktop window keeps the controller running in the system tray. Use the tray or **KH Studio → Quit** to exit. The desktop app and plugin reuse one local service. Stop PTZ movement before installing an update.

Before turning off Windows, use the installed **Close KH Studio and OBS** desktop shortcut. It stops the controller and OBS outputs, lets OBS exit normally and prevents Stream Deck from reopening KH Studio. Open KH Studio again to resume. [Clean shutdown details](docs/STARTUP.md#close-everything-before-turning-off-the-pc).

Other release files: the standalone `.streamDeckPlugin`, fallback `.streamDeckProfile`, portable/source ZIP and `SHA256SUMS.txt`. The portable launcher can use Node.js 24 or Stream Deck's bundled Node runtime. The Windows installer needs neither a separate Node installation nor the portable scripts.

## Mobile remote with live view

Download **`KH-Studio-Remote-<version>.apk`** from the same release for Android, or install the HTTPS remote as a browser PWA. It mirrors the Stream Deck console and custom artwork, shows a low-bandwidth camera/Program preview (default **640px at 2 fps**), and finds PCs automatically in the Android app. Set your own four-digit PIN in the desktop's **Remote control** panel, select the PC on the phone, and enter that PIN. QR pairing remains an optional fallback. PC and phone must be on the same local network.

The APK pins the PC certificate from the QR. Browser PWA installation needs a one-time trust of the PC's local CA certificate; the desktop panel provides the download and instructions. Lost-client heartbeats expire held movement commands. See [remote installation and operation](docs/REMOTE.md).

## Automatic releases

Every push or merge to **`main`** automatically:

1. Installs the pinned build dependencies and assigns a version.
2. Runs the switching, setup, motion, configuration, release-version and WebSocket integration tests.
3. Validates and packages the Stream Deck plugin.
4. Builds a Windows desktop installer with the bundled plugin/runtime and a portable ZIP.
5. Starts the packaged desktop app in an isolated smoke test, verifies its 15-key interface and version, and checks release hashes.
6. Builds and release-signs the Android remote APK, checks it with Android Lint and verifies its signature.
7. Publishes a numbered [GitHub release](https://github.com/Sebba1976/khptz/releases) with the Windows installer, Android APK and supporting files.

Pull requests run build checks and retain artifacts without publishing. Manual feature-branch runs can build candidates, but completed updates must also be merged/pushed to `main` and published. Failed checks prevent publication. Record hardware/provider checks that could not be performed in the release notes; unavailable equipment alone does not hold publication. See [project verification rules](AGENTS.md). Builds are queued rather than cancelled.

The base version is in `package.json`. The build adds the workflow run number to its patch component: base `0.1.0` and run `12` produce `0.1.12`. To start a new minor series, change the base to `0.2.0`. The computed version is applied to the desktop app, installer, dashboard, plugin manifest and ZIP within the build checkout; no version-bump commits or personal access-token secrets are needed. GitHub's temporary workflow token publishes the release. See [release maintenance](docs/RELEASING.md).

Automatic release publication creates downloads; it does not silently install updates on users' PCs.

## Develop

```powershell
npm ci
npm test
npm run build       # Stream Deck installer + portable ZIP
npm run desktop     # Native desktop window
npm run dist:win    # Windows Setup.exe + supporting release files in dist/
npm run smoke:desktop -- --packaged
node tools/verify-artifacts.mjs
```

Development/build prerequisites: Node.js 24, Python 3 and Windows for the desktop installer. The Elgato CLI, Electron and electron-builder are pinned in `package-lock.json`. TLS identity and QR generation use the pinned `node-forge` and `qrcode-generator` runtime packages, bundled with the desktop and Stream Deck installers. Android builds use JDK 17, the committed Gradle wrapper and Android SDK 36; GitHub Actions provides them.

Use `npm start` for the browser dashboard. Configuration stays outside the repository. Do not commit local settings, camera credentials, frames, build outputs or signing certificates.

## Documentation and current limits

- [Setup, buttons, transitions and Zoom behavior](docs/SETUP.md)
- [Architecture and integration research](docs/ARCHITECTURE.md)
- [Original OBS verification and hardware boundaries](docs/VERIFICATION.md)
- [Release workflow and maintenance](docs/RELEASING.md)
- [Mobile APK/PWA, pairing and preview](docs/REMOTE.md)

Preset arrival uses a calibrated wait, not confirmed motor-position feedback. Verify the camera's actual Ethernet protocol, positions and travel/focus times before live use. Share appears in Zoom's camera tile. OBS audio uses the separate virtual-cable connection; native screen-sharing remains a Zoom function. Physical Stream Deck and a remote Zoom participant view require a local hardware trial.

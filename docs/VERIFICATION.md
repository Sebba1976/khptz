# Verification — KH Studio 0.1.0

This records the original live OBS/media baseline. The GitHub migration adds desktop packaging, release-version/asset-filename tests and packaged-desktop smoke checks. Current per-update test/build results are recorded in [GitHub Actions](https://github.com/Sebba1976/khptz/actions/workflows/release.yml).

17 December 2026.

## Automated

`npm test`: **26 passed, 0 failed**.

The suite checks both preset transition paths and ordering, failed screenshot/recall handling, cancellation of obsolete presets and reveals, rapid Share toggles, FTB restoration, collection protection, source creation/idempotency, device ambiguity/disconnection, display-number selection, configuration validation/persistence/password redaction, delayed starts and release ordering, movement ownership, watchdog stops, failed-start stops, transient stop retries, original CGI paths, loopback Origin/token enforcement, asynchronous Virtual Camera startup, authenticated OBS WebSocket requests/reconnection, and a simulated full Stream Deck bridge session.

The Stream Deck session uses real WebSocket framing, starts the production plugin process, renders both pages, recalls a stubbed preset, sends press/release PTZ commands to a stub, and opens the correct editor URL. No npm or Python WebSocket dependencies are required.

`npm run build`: Elgato CLI **validation and packaging passed**. The final `.streamDeckPlugin` contains the profile, current source, dashboard and Windows display-enumeration helper.

## Installed OBS checks

Against **OBS Studio 32.2.2** on this PC:

- Read the existing authenticated WebSocket settings without displaying passwords.
- Created a separate `KH Studio v1` collection and real camera/display/image sources.
- Discovered connected USB devices and two displays through OBS.
- Matched OBS stable monitor IDs to `\\.\DISPLAY1` and `\\.\DISPLAY2` and selected **Screen 2** by default, even though OBS listed it first.
- Applied a USB video source and fitted the sources to the existing canvas.
- Captured and rendered a held frame in the actual OBS image source before a **stubbed** camera command.
- Exercised both preset modes, Share camera/display round trips and FTB restoration.
- Started Virtual Camera, waited for actual active state, then stopped it and restored the prior Program scene.

Live verification command: `node tools/verify-live-obs.mjs --run`. Result: **passed**. The script substitutes a stub for Ethernet preset commands; it does not move the physical camera.

Two live issues were found and corrected: scene-transition override removal requires `null` rather than an empty string; Virtual Camera startup acknowledgement precedes active output and needs polling. Windows display-number mapping was also verified using actual display IDs rather than OBS list order.

## UI checks

Opened the dashboard in Chrome, inspected its first-run panel, main preset page, PTZ page, edit mode and per-button editor. Both layouts render the expected controls and blank positions. No physical camera actions were triggered through the UI. Existing preview/icon assets were reused; image resizing and upload persistence are implemented locally.

## Hardware and installation boundary

The installed Stream Deck app is **7.6.1**. The CLI linked and validated the independent plugin. Its restart deep link was declined by Stream Deck because developer mode is disabled; no developer-mode change was made. The temporary development junction was removed after checking it. Use the normal packaged-plugin installer for installation. The physical Stream Deck was disconnected, so package installation/profile activation, physical key rendering, press/release events and custom-icon display still need a real-device trial.

The camera's Ethernet IP, authentication, actual physical preset locations, motor completion and focus settling were **not** validated. The available USB feed was configured for OBS verification; confirm the intended USB camera in Setup before use. The original camera-control script was absent from the neighboring historical package, so compatibility is based on the prior integration's CGI implementation and simulations.

Zoom meeting participation and an end-to-end remote participant view were **not** tested. No meeting was joined, no native share was started and no messages were sent. Select OBS Virtual Camera in Zoom and verify the result in a test meeting before live use. Preset waits must be calibrated for the actual camera.

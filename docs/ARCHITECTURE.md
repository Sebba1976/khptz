# Investigation and implementation choices

The initial media/control architecture below is retained in the GitHub version. Distribution now also includes an Electron desktop window and Windows installer; Electron hosts the existing dashboard/service while OBS continues to perform all video capture and composition.

## Existing folder audit

The original package contains a Node 24 Stream Deck plugin, an HTTP camera client, an OBS WebSocket client, two logical button layouts, generated icons, an imported 15-key profile, preview images and setup documentation. It already supports HTTP Basic/Digest MD5 and press/release movement, and serializes OBS preset changes through black.

Its setup creates only four empty scenes and requires manual camera/display capture configuration. Share is tied to Monitor 1, only two monitors are represented, the initial page is PTZ rather than the supplied Alternate layout, and no held-frame mechanism exists. The original tests point to a missing `src` directory although the supplied code lives under `SOURCE`; their historical pass claims could not be taken as verification of this new release.

The neighboring `PTZOptics_OBS_Controller_v1_04_Custom_Presets` package was also inspected. Its README confirms that it is an additive appearance editor and that the original camera-control JavaScript/CSS is not included. Its HTML refers to those missing files. There is no direct access to the prior chat in this workspace; the implementation uses the available files and the supplied layout images.

## Why retain OBS

| Approach | Assessment |
| --- | --- |
| New Rust/Electron capture, compositor, encoder and virtual camera | Would duplicate OBS's media pipeline and require substantial camera/driver/distribution work. An Electron shell alone would not provide those functions. |
| OBS custom compiled plugin | Possible, but a compiled module and per-OBS-version distribution add installation work for this first version. |
| OBS WebSocket + local Node companion + Elgato plugin | Selected. Reuses the installed apps, OBS's camera/display handling and transitions, and Stream Deck's bundled Node runtime. No separate rendering engine or native module installation. |

OBS's own [Developer Guide](https://obsproject.com/kb/developer-guide) identifies plugins, scripts and WebSocket as extension options. The [obs-websocket v5 protocol](https://github.com/obsproject/obs-websocket/blob/master/docs/generated/protocol.md) supplies scene/input creation, property-list discovery, image screenshots, transitions, output state and Virtual Camera control. The implementation uses those supported requests directly, with authenticated request IDs and reconnect handling.

## Three independent connections

```mermaid
flowchart LR
    USB[USB camera video] --> OBS[OBS Program compositor]
    Display[Selected Windows display] --> OBS
    OBS --> VCam[OBS Virtual Camera]
    VCam --> Zoom[Zoom camera input]
    Deck[Stream Deck keys] --> Local[KH Studio local service]
    Browser[Local dashboard] --> Local
    Local -->|OBS WebSocket v5| OBS
    Local -->|HTTP CGI over Ethernet| PTZ[Camera preset and motor control]
```

One USB source remains active while covered. Six presets are six physical positions of that same camera. A held-frame OBS image source avoids a third-party freeze filter: capture Program, write a unique local PNG, load it in the Hold scene, cut to Hold, issue recall, wait, then Fade to Camera. If frame capture fails, no camera move is sent. If recall fails, there is no automatic reveal. All scene operations are serialized; newer preset selections cancel obsolete reveals. Share evaluates the actual Program scene inside the queue, which avoids double-press state races. Localized OBS transition names are discovered by transition kind.

The default scene collection is separate from the user's previous collection. Setup creates real Video Capture Device, Display Capture and Image sources and updates them idempotently. New managed capture items fit the current canvas; no global video-format change is required. Active recording, streaming or Virtual Camera blocks setup changes.

OBS's monitor IDs are stable device-interface strings, and the property list order is not a Windows screen number. A read-only Windows `EnumDisplayDevices` mapping supplies that number. Selection uses the largest number, not the rightmost screen or primary screen. If Windows enumeration is restricted and OBS labels also lack numbers, the fallback is the last enabled item in OBS's list; the dashboard always allows an explicit selection.

## Elgato integration

The package follows Elgato's [manifest reference](https://docs.elgato.com/streamdeck/sdk/references/manifest/) and [bundled profiles guide](https://docs.elgato.com/streamdeck/sdk/guides/profiles/). The CLI is a validation/build/install-development tool; it is not itself the plugin runtime. Stream Deck hosts Node 24 and exchanges SDK v2 WebSocket events with `src/plugin.mjs`. Direct use of the documented wire protocol keeps this first release free of npm runtime dependencies; installing the separate `@elgato/streamdeck` JavaScript library is not required.

A thin plugin forwards key events to a single local service. The service can be owned by the plugin or started by the portable launcher. Host/Origin/token checks protect the loopback API. The bridge obtains the service token, keeps key event order per context, pushes custom images/titles, stops released/disappeared keys, and polls for edits. Each physical device has an independent current logical page; edits are shared by page/position. The included profile is for the standard 15-key device. It defaults to Presets and does not automatically replace an existing active profile on installation.

The SDK's `sendToPlugin` event is used for inspector messages. The inspector opens the local dashboard at the selected page/slot; all configuration is saved centrally rather than duplicated in fifteen action settings. The software includes customizable actions beyond the sample keys, including camera return and PTZ stop.

## Zoom integration boundary

The [Zoom API reference](https://developers.zoom.us/docs/api/) documents Zoom service APIs. The [Meeting SDK for Windows](https://developers.zoom.us/docs/meeting-sdk/windows/) embeds a meeting client in a separate application. Its camera and screen-share controllers operate within that SDK client; that is a larger product scope than controlling the already-installed Zoom client.

Zoom also provides a [Plugin SDK for Windows](https://developers.zoom.us/docs/plugin-sdk/windows/) that communicates with the installed Workplace client over IPC, without embedding a replacement client. Its [setup requirements](https://developers.zoom.us/docs/plugin-sdk/windows/get-started/) include a Marketplace developer account, a registered app, a compatible Workplace version and a native Visual Studio integration. This is the preferred future direction for deeper Zoom control, rather than trying to operate the desktop client through REST or fragile keyboard automation.

For the requested crossfade, [OBS Virtual Camera](https://obsproject.com/kb/virtual-camera-guide) supplies the composed camera/display picture directly to Zoom's camera selector. This first version therefore needs no Zoom developer credentials. It does not automate native Zoom Share Screen, microphone controls, meeting join or participant management. Native screen sharing and computer audio remain Zoom functions. A later Plugin SDK helper would add native dependencies, app registration and authentication/distribution work; it is not included in this first release.

Audio extension (2026-12-19): the Admin audio panel now routes selected microphone/mixer and OBS media/application audio through the original VB-CABLE driver to Zoom's microphone selector. This uses Core Audio endpoint enumeration, OBS WASAPI input/monitor requests and a normal idle OBS restart to activate the monitor device. It does not need Zoom credentials. Desktop/cable/default captures are excluded from the monitor mix to reduce feedback. Verified live monitor/mute states are included in the shared OBS template before disk autosave, preserving audio setup across Windows accounts. See [AUDIO.md](AUDIO.md) and [dated update backups](UPDATE_BACKUPS.md).

## PTZ protocol and completion

HTTP paths preserve the previous integration's `ptzctrl.cgi?ptzcmd&...` format: `poscall`, eight movement directions, `home`, `ptzstop`, `zoomin`, `zoomout`, `zoomstop`. Credentials are used only in response to Basic/Digest MD5 challenges. HTTP requests have timeouts and reject redirects. Continuous-motion starts and stops are serialized per axis, with ownership, a maximum hold interval, and stop retries.

The [PTZOptics OBS preset workflow](https://docs.ptzoptics.com/articles/workflows/obs/obs-scene-switching-preset-recall/) and [VISCA getting-started guide](https://docs.ptzoptics.com/resources/guides/visca-api-getting-started/) were reviewed. VISCA transport/ports and completion behavior vary by camera/firmware. Adding an unverified VISCA path as an automatic default would risk incorrect commands. This release retains the available HTTP transport and uses an explicit, adjustable travel/focus delay. It does not claim to detect motor arrival.

Next hardware work: identify the exact camera model/firmware, validate CGI responses and all direction/stop commands, calibrate each preset including long travel/autofocus, and then consider a verified VISCA completion/position-inquiry adapter. A completion timeout must retain the covered output rather than reveal a moving camera. Add native preset programming only with deliberate operator confirmation in that UI.

## Distribution and known limits

- Windows 10/11, OBS 28+ with WebSocket v5, Stream Deck 7.1+ with Node 24. Actual live checks used OBS 32.2.2 and the installed Stream Deck app was 7.6.1.
- Ordinary Elgato install/profile selection and one Zoom camera selection are still needed. The plugin does not silently change a user's active Stream Deck profile.
- The UI is available in a local browser or an Electron desktop/tray app. GitHub Actions builds an NSIS Windows installer, bundles the Stream Deck package and runtime, tests the packaged window, and publishes each successful main-branch update. Code signing, a Windows system service, in-app automatic installation of updates and OS startup registration are not included.
- No USB/LAN identity pairing is possible from the current HTTP commands alone. Confirm that the selected USB feed belongs to the camera at the entered Ethernet address.
- No native Zoom share or share audio; camera-tile quality is controlled by Zoom settings and meeting policy.
- Runtime credentials are stored in a local settings file; OS credential vault integration is future work.
- Settings and held-frame files stay outside the release package. No cloud services or user analytics are included.

References checked on 17 December 2026. Treat the verification record as the evidence for this first release, rather than a claim of production readiness.

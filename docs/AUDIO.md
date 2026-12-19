# OBS audio into Zoom

The picture and sound use separate connections:

```text
Camera/display → OBS Program → OBS Virtual Camera → Zoom camera
Microphone/mixer + OBS media/application audio → OBS monitoring
  → CABLE Input (playback) → CABLE Output (recording) → Zoom microphone
```

Previous versions deliberately muted the USB/global OBS audio and kept the microphone in Zoom. OBS Virtual Camera alone does not send an audio feed. This version adds a dedicated audio setup in Admin; upgrading preserves the previous configuration until you configure it.

1. Unlock **Admin → OBS audio → Zoom**. Choose **Install VB-CABLE driver** if it is missing. Approve Windows UAC and use the original vendor installer. Restart Windows after installation, as requested by the vendor. Existing driver installations can be reused.
2. Build the KH OBS scenes if not already configured. Choose **Scan audio devices**, then select the physical microphone or USB mixer. With one available microphone it is selected automatically. **Existing OBS sources only** adds no microphone.
3. Stop OBS recording, streaming and replay buffer. Choose **Configure audio & restart idle OBS**. KH Studio saves a dated settings backup, adds the selected microphone to all four KH scenes, configures monitoring, and restarts OBS normally to activate the cable. Virtual Camera briefly stops/restarts; do this before joining a meeting. Sources stay silent while the cable target is being applied. A blocked OBS exit or missing endpoint is reported.
4. In **Zoom → Settings → Audio**, select **CABLE Output (VB-Audio Virtual Cable)** as microphone. Keep Zoom speakers on your normal speakers/headphones. Use Zoom's microphone test, then confirm sound with a remote participant. Zoom's microphone mute now mutes the entire OBS feed. Microphone selection is normally retained by Zoom for that Windows account.

The selected mic remains present during camera moves, freeze, Share and fade to black. Black affects video. Existing OBS media/application audio is monitored to the cable without changing its mute state or volume. The USB video source stays muted to avoid doubling the dedicated microphone. To share presentation sound, add the particular application's audio capture in OBS; include it in the relevant scenes.

Desktop loopback, default-device microphone captures, the cable's recording endpoint and explicitly identified Zoom application capture are excluded from monitoring to reduce feedback risk. Avoid capturing Zoom playback in any other custom OBS source. KH Studio does not change Windows audio defaults. Check the defaults after any driver installation; keep normal playback out of the cable. The phone remote preview remains silent.

Routing uses OBS's existing WASAPI input and monitor APIs; no Zoom developer account is needed. After configuring once, OBS saves the settings and the shared KH template provisions other Windows accounts. Verified live monitoring/mute values are included in that template even before OBS autosaves its scene file. Microphone/device identities must still exist on the target machine. Selecting the Zoom microphone once per account and Windows driver approval/reboot remain necessary.

**Driver attribution:** VB-CABLE is by VB-Audio / Vincent Burel, https://www.vb-cable.com . It is donationware; all participation is welcome. The original unmodified Pack46 ZIP, including its readme/license, is included. Build-time SHA256 and runtime Authenticode checks verify the pinned vendor package before launch. KH Studio's uninstall preserves this independent driver. License/donation and organizational deployment terms are at https://vb-audio.com/Services/licensing.htm ; obtain the appropriate vendor license for your usage.

References: [VB-CABLE installation](https://vb-audio.com/Cable/), [OBS monitoring device API](https://docs.obsproject.com/reference-core#c.obs_set_audio_monitoring_device), [OBS WebSocket input monitoring](https://github.com/obsproject/obs-websocket/blob/5.6.3/docs/generated/protocol.md#setinputaudiomonitortype). Setting the profile value does not immediately change OBS's active monitor device; this is why the setup performs a normal restart.

Verification separates configured routing from audible delivery. Unit/UI fixtures test configuration, feedback exclusions, Admin authorization, restart ordering and failures. The local read-only check confirms installed OBS API compatibility and real Windows endpoints. The development PC has no VB-CABLE driver installed: actual driver installation/reboot, cable sound transport, audio timing and a Zoom participant's received audio remain deployment checks. Never treat the configuration status as proof that a participant heard sound.

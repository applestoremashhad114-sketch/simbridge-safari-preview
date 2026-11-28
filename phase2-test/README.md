# SimBridge for iPhone Safari

This build is for one foreground test of a real SIM call through the Android SimBridge PWA host. It supports QR or manual Offer and Answer exchange, authenticated call control, and 20 ms mono PCM audio over the Android host’s existing WebRTC channels.

## Private HTTPS setup

1. Extract the ZIP into an approved private HTTPS directory, for example `https://<private-host>/simbridge/`. Keep the directory structure and open the URL with its trailing slash. The iPhone must resolve the hostname, reach the server, and trust the TLS certificate and chain for that hostname without a browser exception.
2. Serve `.mjs` and `.js` as `text/javascript` and `.webmanifest` as `application/manifest+json`. Serve `index.html` as the directory index. Allow the same-origin Service Worker, camera, and microphone. A plain static file server suffices. No signaling server, CDN, or relay is used.
3. Connect the Samsung and iPhone to the same Wi-Fi or a hotspot that allows clients to reach each other. The HTTPS server can be on that network or another privately reachable network. The WebRTC connection is between the phones.

Use iPhone Safari 16.4 or later for the gzip pairing codes. Open the page in Safari for the first call. [WebKit release notes](https://webkit.org/blog/13966/webkit-features-in-safari-16-4/)

For a separate install check, use Safari’s Share menu and choose **Add to Home Screen**, then enable **Open as Web App** if offered. The manifest sets the same directory as the launch scope. The Service Worker caches the web shell and its local dependencies. [Apple’s iPhone guide](https://support.apple.com/en-az/guide/iphone/iphea86e5236/26/ios/26)

## Pair and make one call

1. On the Samsung, use `ir.applestoremashhad.simbridge.pwa`. Check that the Web bridge is active, the PWA host has the default dialer role and call permissions, and its audio helper is running. Coordinate with anyone using the native SimBridge build before starting this test on the same Samsung.
2. Choose **Create Offer QR** on Android. In Safari, tap **Scan Offer QR** and allow the camera. The **Enter Offer manually** form accepts the code from Android’s **Copy Offer** if scanning is unavailable. Use a private transfer for pasted codes and clear the clipboard afterward.
3. Scan the Answer shown in Safari using Android’s **Scan Answer QR**. **Copy Answer** and Android’s **Paste Answer** are the manual fallback. Wait for **Connected and authenticated**. If the code expires, generate a fresh Offer.
4. Enter the number of a willing third participant in Safari, tap **Call**, and allow microphone access. Keep Safari in the foreground. After the third party answers, ask them to confirm that they hear the iPhone when you speak, then confirm that you hear them in Safari. Keep the Samsung and iPhone apart so voices cannot pass acoustically between phones. End the call in Safari.

## Test record

Record only outcomes and numeric counters. Use the Safari diagnostic rows and the host’s Web connection panel in this order:

| Stage | Evidence |
| --- | --- |
| Direct LAN connection | WebRTC connected, control verified, audio channel open |
| Microphone | Ready after Safari grants access (rate, AudioContext state, live track status) |
| Worklet & DataChannel | `Worklet (gen / non-zero)` rises above zero when speaking; `DataChannel sent / dropped` matches without large drops |
| iPhone to Samsung | `Host Hub (rx / early / toHelper)` and `Uplink frames seen by helper` rise |
| Samsung injects into the call | Android route shows `tx=telephony_tx` (or verified `intercept`) with `call` (`routedToCall=true`) and `mic=muted`; `Speech frames written to injection track` rises and the third participant confirms hearing the iPhone |
| Call to iPhone | `Frames received from Android` and `Frames queued for playback` rise. The iPhone user confirms hearing the third participant during the call |

The Android route row reports the host’s audio-start command and live helper/hub route telemetry (`inject`, `routedToCall`, and `mic.path`). If the browser supports `AudioContext.setSinkId` and `navigator.mediaDevices.selectAudioOutput`, an **Audio output** button appears during active audio; standard iOS WebKit Safari and Home Screen Web Apps do not expose programmatic output-device switching, so audio output follows iOS system routing (receiver, speaker, or Bluetooth via the iOS audio route / Control Center). Frame counts show where data reached in the audio path. Confirm audibility with both people and note any lock or background behavior only if observed on the iPhone.

The app keeps pairing codes, SDP, the dialed number, and audio in memory only while needed. The diagnostics display fixed status labels and frame counts. Keep phone numbers, text messages, codes, SDP, QR images, and conversation contents out of reports and screenshots.

## Bundled dependencies

- jsQR 1.4.0, Apache-2.0. [Source](https://github.com/cozmo/jsQR)
- QR Code Generator 2.0.4, MIT. [Source](https://github.com/kazuhikoarase/qrcode-generator)

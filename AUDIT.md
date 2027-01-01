# Audit: live demo, hardware mapping, sim/controls wiring (Jan 2027)

Scope: verified the live Pages demo in a real headless browser with mocked WebHID (no real pedals
available to this session), checked the documented axis/button mapping against the README's
hardware facts, checked whether `avioweave/controls` and `avioweave/sim` actually consume this
library, and ran both test suites. No real bugs found; this file records the verification and the
genuinely open hardware questions that still need Lewis.

## Verified

- **Unit tests**: `npm test` — 71 tests, 70 pass, 1 skipped (environment-gated), 0 fail.
- **Live Pages demo** (`https://avioweave.github.io/rudder-pedals/?mock=1`): loads clean, zero
  console errors/unhandled rejections (checked via injected `window.onerror`/`unhandledrejection`
  listeners before navigation). "Try without hardware" connects a pretend device, reports stream,
  calibration wizard auto-advances, wheels picture turns. Confirmed live descriptor text matches
  the README exactly: report id 0, 3 bytes, X/Y bits 0-13 (7 bits each, 0..127, left/right toe
  brake), Rz bits 14-22 (9 bits, 0..511, rudder), byte 2 bit 7 padding.
- **Full browser-demo suite against the live site**: `test/browser-demo.mjs` — 97/97 passed
  (layout at 1440x760/1280x700, wrong-device handling, shared-origin device filtering, unplug/
  replug, Gamepad fallback, `?flat=1`, `?mock=1`, phone width, "no page errors").
- **Axis/button mapping vs README**: matches exactly — X = left toe brake 0..127, Y = right toe
  brake 0..127, Rz = rudder 0..511 (0 = left pedal full, 256 = center, 511 = right pedal full,
  right pedal = yaw right). No buttons, no output/feature report, nothing to mismap.
- **Wired into the org**: `avioweave/controls` has a real `pedalsAdapter` in
  `src/devices/families.js` exposing `axis:rudder`, `axis:left-brake`, `axis:right-brake` — not
  vendored-but-unused. `avioweave/controls`'s `defaultAdapters()` is consumed by
  `avioweave/sim`'s `web/js/controls-bridge.js`, which is live and tested end-to-end on
  `avioweave.github.io/sim/` (see that repo's own AUDIT.md, Jan 2027, for the sim-side
  verification run).

## Needs Lewis (not guessed)

- **Gamepad axis numbers are still unconfirmed on real hardware.** The library guesses axes
  0/1/5 on the Gamepad API fallback path (README/skill note this explicitly); this was never
  checked against his actual pedals reporting through `navigator.getGamepads()`, only through
  WebHID. If he ever plays through the Gamepad path (no WebHID permission, or a browser without
  it), the axis numbers could be wrong and nothing here would catch it without him trying it.
- **Windows/Linux are unverified.** All confirmed facts (byte layout, 06A3:0763 identification,
  report-on-change-only behavior) come from his own macOS + Chrome session. No regression here,
  just flagging that a platform difference would currently ship undetected.

No code changes were made in this pass — the library, demo, and its upstream consumers are all
working as documented.

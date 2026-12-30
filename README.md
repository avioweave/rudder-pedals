<a href="https://avioweave.github.io/"><img src="https://avioweave.github.io/brand/avioweave-icon-rounded.svg" width="32" height="32" alt="AvioWeave" align="left"></a>

# AvioWeave Rudder Pedals

<img src="icon.svg" width="72" height="72" alt="icon" align="right">


![AvioWeave Rudder Pedals: From browser to cockpit](docs/social-preview-640.jpg)

AvioWeave Rudder Pedals. Part of the AvioWeave family of browser-based flight simulator peripherals. AvioWeave is a
collection of open-source libraries that connects physical flight simulator hardware to web browsers, enabling
cross-platform cockpit integration without manufacturer-specific desktop software.

**See the family together:** [AvioWeave Sim](https://github.com/avioweave/sim) is a browser sim where you drive and fly a real county (Warren County, Virginia). Live demo: https://avioweave.github.io/sim/ All AvioWeave libraries: https://github.com/avioweave and https://avioweave.github.io/

**Try it: <https://avioweave.github.io/rudder-pedals/>** (open it in Chrome or Edge on a computer; click
**Try without hardware** to use pretend pedals).

This library reads a set of USB **rudder pedals with toe brakes** straight from a web page and turns the pedals' raw
reports into three plain numbers: `rudder` from -1 to +1, and `leftBrake` and `rightBrake` from 0 to 1. It sends
`change` events whenever they move, handles unplugging and plugging back in, and lets you calibrate each pedal.
Plain JavaScript modules (WebHID, with a Gamepad API fallback), no dependencies, no build step. **Read-only:** the
pedals have nothing to set (no lights, no motors), and the library never sends anything to them.

Works with the **Logitech G Saitek Pro Flight Rudder Pedals** (sold earlier as the Saitek Pro Flight Rudder Pedals;
model J-U0005), USB id `06A3:0763`. Not made, endorsed or supported by Logitech or Saitek; the names are used only
to say which hardware this talks to.

> Status: 0.1.1, early. The USB description below was read from a real unit (model J-U0005) on macOS + Chrome with
> the AvioWeave USB tester, and the axis map was then checked on the same pedals: X = left toe brake, Y = right toe
> brake, Rz = rudder, with the directions and end values the library uses by default (see
> [Seen on real pedals](#seen-on-real-pedals)). The pretend pedals use exactly that description. Windows, Linux and
> the Gamepad API path are not confirmed yet.

## What rudder pedals are

A real airplane is steered with the hands *and* the feet. The hands hold the control wheel (or stick): turn it to
bank the wings, pull or push it to raise or lower the nose. The feet rest on two **rudder pedals** on the floor.

**The rudder.** The tall fin at the back of the airplane has a hinged panel on its trailing edge: the rudder.
Pushing the **right pedal** forward swings the rudder to the right, and the airplane's nose swings (yaws) to the
right; pushing the **left pedal** does the opposite. The two pedals are linked: when one goes forward, the other comes
back by the same amount. With your feet off, springs bring them back to level (the center).

Pilots use the rudder all the time, not just to turn:

- **In the air**, mostly to keep the airplane flying straight and "coordinated". Banking the wings makes the nose
  wander the wrong way for a moment (adverse yaw), and the propeller's swirl pushes the tail sideways at full power.
  A little pedal in the direction of the turn, or right pedal on takeoff and in a climb, keeps the nose pointed
  where the airplane is going. Pilots say "step on the ball": the ball in the slip indicator shows which pedal is
  needed.
- **On a crosswind landing**, to line the nose up with the runway just before the wheels touch.
- **On the ground**, to steer. In most small trainers the pedals also turn the **nose wheel** (or the tail wheel),
  so taxiing is done with the feet, like driving with pedals instead of a steering wheel.

**The toe brakes.** Each pedal is hinged at the bottom. Press the **top** of a pedal with your toes and it tilts
forward: that is the brake for the main wheel on that side. The **left toe brake** brakes the left main wheel and the
**right toe brake** the right one. Resting your heels low keeps you off the brakes; pressing both evenly slows the
airplane straight. Pressing one harder than the other (**differential braking**) slows one wheel more, so the
airplane swings toward that side; pilots use it for tight turns while taxiing and to hold the airplane straight on a
landing rollout. Brakes are only for the ground: in the air they do nothing (and on retractable-gear airplanes
some pilots tap them after takeoff so the wheels stop spinning before they fold away).

To the computer, these pedals know nothing about airplanes. They report three numbers: where the rudder linkage is
and how far each toe brake is pressed. Your page decides what they mean; the demo uses them to move a 3D airplane's
rudder and nose wheel.

### What it looks like

A wide, low base that sits on the floor. Two foot plates slide forward and back on a linked track, each with a fixed
heel rest below it and non-slip ribs on top; each plate tilts forward on its hinge for the toe brake. Between them, a
center housing holds the self-centering spring and an **adjustable tension dial** that sets how hard the pedals are
to push. (From the maker's product pages; see Sources.) The demo's picture shows the pedals from above, not to
scale.

## The USB description (read from a real unit)

The pedals describe their one report to the computer in a "report descriptor". This is the description a real unit
(model J-U0005) gave on macOS + Chrome, as printed by the AvioWeave USB tester's WebHID tab:

```
Saitek Pro Flight Rudder Pedals  vendor 0x06a3 product 0x0763
collection (Application): Generic Desktop / Joystick [page 0x0001, usage 0x0004]
  input report id 0: 24 bits = 3 bytes
    bits 0-13: 2x7 bits, X (0x00010030), Y (0x00010031), logical 0..127
    bits 14-22: 1x9 bits, Rz (0x00010035), logical 0..511
    byte 2 bit 7: padding
  (a nested Physical/Pointer collection repeats the same fields)
```

There are **no buttons** and **no output or feature report**: the pedals only talk.

### Reading the 3 bytes

The three numbers are packed tightly, least significant bit first, so two of them cross byte borders:

| Bits | Field | Size | Range | What it is (seen on real pedals) |
| --- | --- | --- | --- | --- |
| 0-6 (byte 0, bits 0-6) | X | 7 bits | 0..127 | left toe brake: 0 released, 127 fully pressed |
| 7-13 (byte 0 bit 7, byte 1 bits 0-5) | Y | 7 bits | 0..127 | right toe brake: 0 released, 127 fully pressed |
| 14-22 (byte 1 bits 6-7, byte 2 bits 0-6) | Rz | 9 bits | 0..511 | rudder: 0 left pedal fully forward, 256 center, 511 right pedal fully forward |
| 23 (byte 2 bit 7) | padding | 1 bit | - | ignored |

In code: read the bytes as one number, `n = byte0 | byte1 << 8 | byte2 << 16`, then `X = n & 127`,
`Y = (n >> 7) & 127`, `Rz = (n >> 14) & 511`. For example, feet off (brakes 0, rudder 256) is `00 00 40`, and full
X alone is `7f 00 40`. `src/report.js` does exactly this (`unpackReport`, and `packReport` for the reverse), and the
tests check every field at its edges.

## Seen on real pedals

Checked on a real unit (model J-U0005) on macOS + Chrome, pressing each pedal and each toe brake in turn. The whole
axis map is now seen on real pedals:

- **X = left toe brake** (pressed with the left foot): released = 0, fully pressed = 127.
- **Y = right toe brake** (pressed with the right foot): released = 0, fully pressed = 127.
- **Rz = rudder:** center = 256, **right pedal pushed fully forward = 511**, **left pedal pushed fully forward = 0**.

- **Both toe brakes swept their full travel in the demo:** X (left) and Y (right) each went 0..127 and came back
  to 0. The brake nose dip shows on each brake, deeper with both.
- **The demo follows the right way:** the right pedal turns the 3D nose wheel and rudder right, the left pedal left.
  Rz swept the full 0..511 and came back to 256 at rest.
- **Reports are sent only when something changes:** a session of 1904 reports had 1904 with a change. Nothing is
  sent while the pedals are held still, and nothing periodic. So the page knows nothing until a pedal first moves
  (the demo says "Move a pedal to begin"), and anything timed, like the calibration's "hold still for half a second",
  is measured from the last report, not by counting reports. The pretend pedals behave the same way.

So the rudder value is `(Rz - 256) / 255`, positive = right pedal forward = nose (yaw) right, and neither brake is
inverted. These are the library's defaults (`DEFAULT_AXES` and `DEFAULT_CALIBRATION`); the calibration options stay,
for a unit that wears differently. (The library scales each side of the center on its own: the right side is exactly
`(Rz - 256) / 255`, the left side `(Rz - 256) / 256`, so raw 0 reads exactly -1. The small default deadzone around the
center reads as 0.)

## Not confirmed yet

- **Whether the pedals send anything at all when opened.** Probably not, since they report only on change.
- **The Gamepad API axis numbers.** The guess for Chromium on macOS and Windows is X = `axes[0]`, Y = `axes[1]`,
  Rz = `axes[5]`; on Linux, Rz = `axes[2]`.
- **Windows and Linux.** Only macOS + Chrome has been used.

### What to try next with the real pedals

1. Open the [demo](https://avioweave.github.io/rudder-pedals/) in Chrome (or Edge), click **Connect
   pedals** and pick them. The raw line says "Move a pedal to begin" until the first report.
2. Press **Start** under **Calibration** and follow the instructions; each step moves on by itself (press the left
   toe brake all the way, the right toe brake, full left pedal, full right pedal, then let go). The result should say
   the axes and directions match the defaults. Press **Save**.
3. Watch the wheels picture's yellow arrow: it should curve left with left pedal or more left brake, right for the
   opposite, and get short and straight with both brakes fully pressed.
4. Press **Copy report** and send the text.
5. Optional: click **Forget**, then **Use as game controller**, push a pedal, and **Copy report** again: that shows
   whether the Gamepad API axis numbers are right.

## About the name

Avio represents aviation, while Weave represents both the World Wide Web and the interconnection of individual
cockpit components into a unified experience.

## Tested hardware

Written for the Logitech G Saitek Pro Flight Rudder Pedals, USB vendor `0x06A3`, product `0x0763`. The tested unit is
printed model J-U0005.

| System | Status |
| --- | --- |
| macOS + Chrome | Model J-U0005: USB description read with the AvioWeave USB tester; axis map, directions and end values seen on the real pedals (see Seen on real pedals). |
| Windows + Chrome/Edge | Not yet tested on real hardware. |
| Linux + Chrome | Not yet tested on real hardware (may need a udev rule; see Browser support). |

Other rudder pedals are a different product with other ids and other reports; they are not covered.

### Only the pedals (and why other devices show up)

A browser remembers which USB devices a web *site* may use, not which page. All AvioWeave demos and the USB tester
live on the same site, so a yoke, throttle or panel allowed on one of them comes back here too (WebHID's
`getDevices()` and its plug-in event list them). Version 0.1.0 opened whatever came back and read a yoke's 10-byte
report as if it were pedals. Since 0.1.1 the library opens **only USB 06A3:0763**:

- The chooser lists only the pedals.
- Other remembered devices are skipped: never opened or decoded, and left allowed so their own demos keep working
  (the demo's log names each one it skipped). **Forget** forgets only the pedals.
- With the opt-in `otherPedals: true` (demo: `?other=1`) the chooser lists any joystick, and only a device whose
  report layout is exactly the pedals' is accepted. Anything else picked there is not opened, and the page says
  "This is <name>, not the rudder pedals. Click Forget and pick the pedals." with a **Forget** button next to it.

## Try the demo

<https://avioweave.github.io/rudder-pedals/> (or serve this folder with any static web server and open
`index.html` over `http://localhost`).

- **Connect pedals** opens the browser's chooser, which lists only these pedals. **Try without hardware** connects
  pretend pedals (the same code path as real ones) and shows sliders to move them; with **spring back** on, they
  return to center when you let go, like the real springs. `?mock=1` puts the pretend pedals behind Connect.
- **The pedals from above**: the two plates slide forward and back with the rudder, and tilt (look shorter and
  darker at the toe, with a red bar beside them) with the toe brakes. Bars underneath show the three values.
- **The 3D airplane**: Needle, a low-wing trainer, parked on a concrete apron. The rudder on the tail swings with
  the pedals and the nose wheel steers (25 degrees each way, from the 3D model). Pressing the brakes dips the nose a
  little on its strut, like a real airplane. The view is realistic by default; **teaching aids** swings the rudder
  further and glows a red ring around each braked wheel. **View** switches between front left, from behind (best for
  the rudder) and at the nose wheel. No text is drawn over the 3D view.
- **Wheels from above**: the nose wheel turns, each main wheel lights red with its brake, and a yellow arrow ahead of
  the nose curves toward where the airplane would go if it were rolling: left with left rudder and/or more left
  brake than right, right for the opposite, curving more with more rudder plus brake difference (they add, or
  cancel when they disagree). It is straight only with the rudder centered and the brakes equal, and short as well
  as straight with both brakes full (stopping). The 3D model has no ground movement, so the turn is only drawn here
  (`arrowPath` in `demo/wheels-picture.js`).
- **Raw line, table and log**: the last report's bytes and numbers, the smallest and largest number seen on each
  axis, and what each axis drives. **Copy report** copies all of it as text.
- **Settings**: rudder deadzone, invert each control, swap the brakes.

The airplane is Needle (working name) from the [AvioWeave Hangar](https://github.com/avioweave/hangar)
package (MIT, same author), AvioWeave's own 3D models, in the classic red and navy paint the other device demos use.
The package is a development dependency (`github:avioweave/hangar#v0.6.5`); because the demo has no build
step, `npm run sync-hangar` copies the installed package into `demo/vendor/avioweave-hangar/` (with a `VERSION.md`),
and `test/hangar-sync.test.mjs` fails if that copy differs from the installed package, so the AvioWeave demos stay in
step. To update: bump the tag in `package.json`, `npm install`, `npm run sync-hangar`, commit. The 3D view uses
[three.js](https://threejs.org/) (MIT license, copied unchanged into `demo/vendor/three.module.min.js`, release
r170, with its license in `demo/vendor/three-LICENSE`). The library in `src/` has no dependencies.

### Calibration (automatic)

Press **Start** and follow one instruction at a time; there is no Next button:

1. Press the LEFT toe brake all the way down.
2. Press the RIGHT toe brake all the way down.
3. Push the LEFT pedal all the way forward (full left rudder).
4. Push the RIGHT pedal all the way forward (full right rudder).
5. Let go of everything and keep your feet still.

A live bar shows the number being watched, the smallest to largest seen in this step, and a small "holding still"
meter. A step finishes by itself once the number has traveled most of the way and then either **holds near the end
for half a second** or **comes back** after its farthest point (for a unit that never quite reaches the end). The
last step reads the rudder's center and the brakes' rest once half a second passes with no new report. Because the
pedals report only on change, all of this is timed from the last report. If nothing moves for 10 seconds, the step
says "No movement seen. Is this the right device?" and keeps watching. **Back**, **Skip** (keep the default for
that step) and **Cancel** are there throughout.

The brake steps don't assume which axis is which: they watch X and Y and take the one that moves, so swapped or
inverted brakes calibrate correctly. At the end a small table shows the defaults next to what was measured.
**Save** uses it and remembers it in this browser; **Reset** goes back to the defaults (and forgets a saved one).
The logic is `createAutoCalibration` in `src/auto-calibration.js`, plain functions with no timers of their own: the
page feeds it every report and calls `tick()` every 100 ms. With the pretend pedals, the demo moves them for you.

## Install

The package name is **`@avioweave/rudder-pedals`**. It is plain ES modules with no build step, so you can
also copy the `src/` folder into your project, or install straight from GitHub (it is not on the npm registry):

```sh
npm install github:avioweave/rudder-pedals
```

```js
import { RudderPedals } from '@avioweave/rudder-pedals';
```

## Connect and read the pedals

```js
import { RudderPedals } from './src/index.js';

const finder = new RudderPedals({
  calibration: { rudder: { deadzone: 0.05 } },        // optional; anything left out keeps its default
});
connectButton.onclick = async () => {                 // browsers only show the chooser after a click
  const pedals = await finder.connect();              // pick the pedals in Chrome's window
  pedals.addEventListener('change', (e) => {
    const { rudder, leftBrake, rightBrake, raw } = e.detail;   // -1..1, 0..1, 0..1, { x, y, rz }
    airplane.yaw(rudder); airplane.brake(leftBrake, rightBrake);
  });
};
finder.addEventListener('disconnect', () => console.log('pedals unplugged'));
finder.reconnect();                                   // next visit: reopens allowed pedals, no click at all
```

Unplug the pedals and plug them back in: the browser tells the page, and the library reopens them by itself
(a new `connect` event with a fresh device using the same options).

## API in short

**`new RudderPedals(options)`** finds pedals. Options: `calibration` and `axes` (applied to every set that connects),
`otherPedals` (see Only the pedals; default false), `hid` and `gamepads` (for tests; default the browser's), `gamepadMatch`,
`keepReports` (recent reports kept, default 20).

- `connect()` shows the chooser (call it from a click) and resolves with a `PedalDevice`.
- `reconnect()` reopens every set the site is already allowed to use.
- `useGamepad()` / `stopGamepad()`: the fallback (see Browser support).
- `forget(device)`, `forgetAll()`: disconnect and drop the browser's permission (pedals only; other devices the
  site may use are left alone). `accepts(hidDevice)`: would this finder open it.
- `devices`: the connected sets. Events `connect`, `disconnect` (both `{ device }`), `error` (`{ message }`),
  `wrongdevice` (`{ hidDevice, name, id, message, remembered, forget() }`: a device that is not the pedals, never
  opened; `remembered` true = it came from the browser's memory, false = it was picked in the chooser). connect()
  rejects with a `WrongDeviceError` when only such a device was picked.
- `RudderPedals.support()` -> `{ hid, gamepad, secure }`.

**`PedalDevice`**, one set of pedals:

| Event | `e.detail` | When |
| --- | --- | --- |
| `change` | `{ rudder, leftBrake, rightBrake, raw, changed }` | any calibrated value changed (`changed` lists which) |
| `rudder` | `{ value, raw }` | the rudder value changed |
| `brake` | `{ side: 'left' \| 'right', value, raw }` | a toe brake value changed |
| `report` | `{ bytes, raw, time, repeat }` | every report (`bytes` = hex text; null on the Gamepad path) |
| `log` | `{ message }` | plain-words notes (opened, layout warnings) |
| `disconnect` | `{ device }` | unplugged, closed or forgotten |

- `values` `{ rudder, leftBrake, rightBrake }`, `raw` `{ x, y, rz }`, `seen` (smallest and largest raw per axis),
  `lastReports` (newest first), `stats` `{ reports, changed }`, `info`, `descriptorText`, `source` (`'hid'` or
  `'gamepad'`), `userData` (free for your page).
- `calibration`, `setCalibration(partial)`, `resetCalibration()`; `axes`, `setAxes(partial)`, `swapBrakes()`;
  `resetSeen()`.
- `reportText({ userAgent, note })`: the Copy report text. Never includes a serial number.
- `close()`, `forget()`.

**Calibration**, all in raw numbers (rudder 0..511, brakes 0..127):

```js
{
  rudder:     { min: 0, center: 256, max: 511, deadzone: 0.03, invert: false },
  leftBrake:  { min: 0, max: 127, deadzone: 0.02, invert: false },
  rightBrake: { min: 0, max: 127, deadzone: 0.02, invert: false },
}
// axes: { rudder: 'rz', leftBrake: 'x', rightBrake: 'y' }   (as seen on real pedals)
```

These defaults are what the real pedals read (see Seen on real pedals).

- **Rudder**: each side of the center is scaled on its own, so a rudder that rests a little off 256 still reaches
  -1 and +1. Inside the deadzone (a fraction of each side) it reads exactly 0; past it, the value grows smoothly from
  0. `invert` flips the sign.
- **Brakes**: `min` = released, `max` = pressed all the way, so `min..max` becomes `0..1`, clamped. `invert` is for
  a brake whose raw number goes down when pressed. The deadzone ignores the first bit of travel, so a resting toe
  doesn't drag the brake.

Pure helpers (no device needed): `unpackReport`, `packReport`, `toHex`, `rudderValue`, `brakeValue`, `pedalValues`,
`rawFor` (the inverse), `normCalibration`, `normAxes`, `calibrationFromSeen` (from the seen ranges),
`calibrationFromSteps` (five readings taken by hand), `createAutoCalibration` and `autoResult` (the automatic
calibration), `describeDevice`, `layoutProblems` (warns when a unit
describes a different layout), `rawFromGamepad`. Constants: `PEDALS_VENDOR_ID`, `PEDALS_PRODUCT_ID`,
`PEDALS_FILTERS`, `PEDALS_COLLECTIONS`, `FIELDS`, `RAW_MAX`, `DEFAULT_CALIBRATION`, `DEFAULT_AXES`,
`GAMEPAD_AXIS_INDEX`.

**Pretend pedals for tests:** `createMockPedals(n)` returns `{ hid, gamepads, devices, addDevice }`. Like real ones
they report only on change (`reportOnOpen: true` to send one on open); `addDevice(OTHER_JOYSTICK, { granted: true })`
adds a non-pedal joystick the browser "remembers". Pass `hid` and `gamepads` to
`RudderPedals`; move them with `devices[0].set({ rudder: 0.5, leftBrake: 1 })` or `setRaw({ x, y, rz })`; test
reconnecting with `unplug()` and `plug()`; `showGamepads(true)` lists them as game controllers.

## Browser support

- **WebHID** (the main path): Chrome or Edge on a computer, over `https` or `http://localhost`. Firefox and Safari
  don't have it. The chooser lists only vendor `0x06A3` product `0x0763`.
- **Gamepad API** (the fallback, any modern browser): press **Use as game controller**, then push a pedal (browsers
  reveal a controller only after it is used). There is no description on this path, only numbered axes from -1 to 1,
  which the library turns back into raw numbers. The axis numbers are a guess (see Not confirmed yet).
- **Linux**: the pedals may not be treated as a joystick until a udev rule marks them as one; the SDL project's
  Linux notes give such a rule for `06a3:0763` (see Sources). WebHID on Linux also needs read access to the
  `hidraw` device.

## How it works

`src/report.js` unpacks the 3 bytes (bit for bit, as above). `src/calibration.js` turns raw numbers into values.
`src/pedal-device.js` listens to one device's `inputreport` events, keeps the raw numbers, the seen ranges and the
last reports, and sends events only when something changed (identical reports are counted, not repeated).
`src/rudder-pedals.js` opens devices (chooser, reconnect, plug-in events, Gamepad polling). `src/descriptor.js` holds
the ids and the description, prints any device's description and warns when a unit's layout differs from the one
above (the report is still read, and the log asks for a Copy report). `src/gamepad.js` is the fallback's axis map,
`src/report-text.js` the Copy report, `src/auto-calibration.js` the automatic calibration, `src/mock.js` the
pretend pedals.

Demo files: `index.html`, `demo/main.js` (wiring), `demo/pedals-picture.js`, `demo/wheels-picture.js`,
`demo/scene3d.js` (the 3D view), `demo/style.css`.

### Sources

Facts only; no code was copied from any of them. Read on 2026-12-28.

- Logitech G, [Flight Simulator Rudder Pedals product page](https://logitechg.com/en-eu/products/flight/flight-simulator-rudder-pedals.945-000005.html)
  (part 945-000005): rudder and toe brakes, self-centering with adjustable damping, differential braking with
  independent left and right toe brakes, adjustable foot rests, the tension dial.
- Saitek, [Pro Flight Rudder Pedals product page](https://www.saitek.com/uk/prod-bak/pedals.html) (archived maker
  page): the same features under the earlier name.
- Saitek, [SST controller list (Japanese)](https://www.saitek.com/manuals/st/saitek_JP_products.html): the pedals'
  three analog axes named Rudder, Right Toe and Left Toe; no hat or mode switch.
- X-Plane.org forum, [Saitek rudder pedals stopped working](https://forums.x-plane.org/forums/topic/143655-saitek-rudder-pedals-stopped-working)
  (a user's Linux `evtest` output): ids `06a3:0763`, axes X 0..127, Y 0..127 and Rz 0..511, matching the description
  read from the real unit.
- Microsoft Flight Simulator forum, [Saitek Rudder Pedal brake axis](https://forums.flightsimulator.com/t/saitek-rudder-pedal-brake-axis/407009):
  users bind the two toe brakes to the X and Y axes.
- SDL, [README-linux](https://wiki.libsdl.org/SDL2/README-linux) (SDL2 wiki): a udev rule for `06a3:0763` so Linux
  treats the pedals as a joystick. The SDL GameControllerDB has no entry for these pedals (checked).
- The USB ID Repository (via [DeviceHunt](https://devicehunt.com/view/type/usb/vendor/06A3/device/0763)): vendor
  `06A3` = Saitek PLC, product `0763` = Pro Flight Rudder Pedals.
- FAA, *Airplane Flying Handbook* (FAA-H-8083-3, public domain): what the rudder and the toe brakes do, adverse yaw,
  coordinated flight, nose wheel steering and differential braking while taxiing.
- Chromium, `device/gamepad` (BSD-3-Clause): the Gamepad API axis order ("usage - 0x30") behind the fallback's guess.
- USB-IF, *Device Class Definition for HID 1.11* and *HID Usage Tables*: report descriptors and usages (X 0x30,
  Y 0x31, Rz 0x35).
- Chrome for Developers, [Connecting to uncommon HID devices](https://developer.chrome.com/docs/capabilities/hid)
  (WebHID).

**White room.** Only public documentation, the maker's product pages and forum posts were read, and only facts were
used. No driver or vendor software was downloaded, run or examined, and no other project's code was opened. The USB
description came from the real unit through the browser.

## Tests

```sh
npm test                                   # = node --test test/*.test.mjs: bit unpacking at every field edge,
                                           # calibration and deadzone math, the automatic calibration against
                                           # simulated report streams (normal sweep, jitter, slow press, no movement,
                                           # change-only like the real pedals), the library against the pretend
                                           # pedals (events, reconnect, only-the-pedals with a remembered yoke and
                                           # throttle, read-only, Gamepad fallback, Copy report), and the vendored
                                           # hangar matching the installed package
node test/browser-demo.mjs URL [shotsdir]  # the demo page with Playwright and the pretend pedals: 3D rudder and
                                           # nose wheel angles, brake dip, wheels picture, the automatic calibration,
                                           # the wrong-device message, Copy report, Gamepad path, reconnect, no
                                           # scrolling at 1440x760 and 1280x700, nothing over the 3D view
```

The browser test needs Playwright; it uses `require`, so `NODE_PATH=<folder with playwright>` works.

## License

MIT, see [LICENSE](LICENSE).

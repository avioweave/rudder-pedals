// The library against the pretend pedals: connect, events, calibration changes, swap, seen ranges, reconnect after
// unplugging, read-only (nothing ever written), the Gamepad API fallback, the layout warning and the Copy report.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { RudderPedals, createMockPedals, OTHER_JOYSTICK, PedalDevice, VERSION, PEDALS_COLLECTIONS, describeDevice, layoutProblems, rawFromGamepad, GAMEPAD_AXIS_INDEX, isPedalsGamepad } from '../src/index.js';

const tick = () => new Promise((r) => setTimeout(r, 0));
const record = (target, type) => { const out = []; target.addEventListener(type, (e) => out.push(e.detail)); return out; };

async function setup(opts = {}, finderOpts = {}) {
  const bus = createMockPedals(1, opts);
  const finder = new RudderPedals({ hid: bus.hid, gamepads: bus.gamepads, ...finderOpts });
  const pedals = await finder.connect();
  await tick();
  return { bus, finder, pedals, mock: bus.devices[0] };
}

test('package.json version is the VERSION in src/index.js', () => {
  const pkg = JSON.parse(readFileSync(new URL('../package.json', import.meta.url)));
  assert.equal(pkg.version, VERSION);
  assert.equal(pkg.name, '@lewismoten/avioweave-rudder-pedals');
  assert.equal(pkg.license, 'MIT');
});

test('the description printout is exactly the real unit\'s, word for word', () => {
  const text = describeDevice({ productName: 'Saitek Pro Flight Rudder Pedals', vendorId: 0x06a3, productId: 0x0763, collections: PEDALS_COLLECTIONS });
  const lines = text.split('\n');
  assert.equal(lines[0], 'Saitek Pro Flight Rudder Pedals  vendor 0x06a3 product 0x0763');
  assert.equal(lines[1], 'collection (Application): Generic Desktop / Joystick [page 0x0001, usage 0x0004]');
  assert.equal(lines[2], '  input report id 0: 24 bits = 3 bytes');
  assert.equal(lines[3], '    bits 0-13: 2x7 bits, X (0x00010030), Y (0x00010031), logical 0..127');
  assert.equal(lines[4], '    bits 14-22: 1x9 bits, Rz (0x00010035), logical 0..511');
  assert.equal(lines[5], '    byte 2 bit 7: padding');
  assert.match(lines[6], /collection \(Physical\): Generic Desktop \/ Pointer/);
  assert.deepEqual(layoutProblems(PEDALS_COLLECTIONS), []);
});

test('connect opens the pedals; like real ones they stay quiet until something moves', async () => {
  const { finder, pedals, mock } = await setup();
  assert.equal(finder.devices.length, 1);
  assert.equal(pedals.source, 'hid');
  assert.ok(mock.opened);
  assert.equal(pedals.raw, null, 'no report on open');
  assert.equal(pedals.stats.reports, 0);
  assert.match(pedals.rawLine, /^Move a pedal to begin/);
  assert.deepEqual(pedals.values, { rudder: 0, leftBrake: 0, rightBrake: 0 });
  mock.setRaw({ rz: 257 });
  assert.deepEqual(pedals.raw, { x: 0, y: 0, rz: 257 });
  assert.deepEqual(pedals.values, { rudder: 0, leftBrake: 0, rightBrake: 0 });
  assert.match(pedals.logLines[0], /opened ".*" vendor 0x06a3 product 0x0763/);
});

test('change, rudder and brake events carry values and raw numbers', async () => {
  const { pedals, mock } = await setup();
  const changes = record(pedals, 'change'), rudders = record(pedals, 'rudder'), brakes = record(pedals, 'brake');
  mock.setRaw({ rz: 511 });
  assert.equal(changes.at(-1).rudder, 1);
  assert.deepEqual(changes.at(-1).changed, ['rudder']);
  assert.deepEqual(rudders.at(-1), { value: 1, raw: 511 });
  mock.setRaw({ x: 127 });
  assert.deepEqual(brakes.at(-1), { side: 'left', value: 1, raw: 127 });
  mock.setRaw({ y: 127 });
  assert.deepEqual(brakes.at(-1), { side: 'right', value: 1, raw: 127 });
  assert.deepEqual(changes.at(-1), { rudder: 1, leftBrake: 1, rightBrake: 1, raw: { x: 127, y: 127, rz: 511 }, changed: ['rightBrake'] });
  mock.set({ rudder: -1, leftBrake: 0, rightBrake: 0.5 });
  assert.equal(pedals.values.rudder, -1);
  assert.equal(pedals.values.leftBrake, 0);
  assert.ok(Math.abs(pedals.values.rightBrake - 0.5) < 0.02);
});

test('repeated identical reports are counted but fire no change', async () => {
  const { pedals, mock } = await setup();
  const changes = record(pedals, 'change'), reports = record(pedals, 'report');
  mock.setRaw({ rz: 300 }); mock.setRaw({ rz: 300 }); mock.setRaw({ rz: 300 });
  assert.equal(changes.length, 1);
  assert.equal(reports.length, 3);
  assert.deepEqual(reports.map((r) => r.repeat), [false, true, true]);
  assert.equal(reports[0].bytes, '00 00 4b');
  assert.equal(pedals.stats.reports, 3);
  assert.equal(pedals.stats.changed, 1);
});

test('tiny movements inside the deadzone stay silent', async () => {
  const { pedals, mock } = await setup();
  const changes = record(pedals, 'change');
  mock.setRaw({ rz: 260 }); mock.setRaw({ rz: 252 }); mock.setRaw({ x: 2 });
  assert.equal(changes.length, 0);
  assert.deepEqual(pedals.values, { rudder: 0, leftBrake: 0, rightBrake: 0 });
});

test('calibration options from the constructor; setCalibration recomputes at once; reset', async () => {
  const { pedals, mock } = await setup({}, { calibration: { rudder: { invert: true } } });
  mock.setRaw({ rz: 511 });
  assert.equal(pedals.values.rudder, -1);
  const changes = record(pedals, 'change');
  pedals.setCalibration({ rudder: { invert: false } });
  assert.equal(pedals.values.rudder, 1);
  assert.equal(changes.length, 1, 'a calibration change that moves a value fires change');
  mock.setRaw({ x: 100 });
  pedals.setCalibration({ leftBrake: { max: 100 } });
  assert.equal(pedals.values.leftBrake, 1);
  pedals.resetCalibration();
  assert.equal(pedals.calibration.leftBrake.max, 127);
  assert.throws(() => pedals.setCalibration({ rudder: { center: 600 } }), /0\.\.511|center/);
});

test('swapBrakes: the left toe then drives rightBrake', async () => {
  const { pedals, mock } = await setup();
  mock.setRaw({ x: 127 });
  assert.equal(pedals.values.leftBrake, 1);
  pedals.swapBrakes();
  assert.deepEqual(pedals.axes, { rudder: 'rz', leftBrake: 'y', rightBrake: 'x' });
  assert.equal(pedals.values.leftBrake, 0);
  assert.equal(pedals.values.rightBrake, 1);
});

test('seen min/max per axis, resetSeen keeps the current numbers', async () => {
  const { pedals, mock } = await setup();
  mock.setRaw({ rz: 0 }); mock.setRaw({ rz: 511 }); mock.setRaw({ x: 90, rz: 256 });
  assert.deepEqual(pedals.seen, { x: { min: 0, max: 90 }, y: { min: 0, max: 0 }, rz: { min: 0, max: 511 } });
  pedals.resetSeen();
  assert.deepEqual(pedals.seen, { x: { min: 90, max: 90 }, y: { min: 0, max: 0 }, rz: { min: 256, max: 256 } });
});

test('unplug -> disconnect; plug back in -> reopened with no click, same options', async () => {
  const { finder, mock } = await setup({}, { calibration: { rudder: { deadzone: 0.1 } } });
  const connects = record(finder, 'connect'), disconnects = record(finder, 'disconnect');
  mock.unplug();
  await tick();
  assert.equal(disconnects.length, 1);
  assert.equal(finder.devices.length, 0);
  mock.plug();
  await tick(); await tick();
  assert.equal(connects.length, 1);
  assert.equal(finder.devices.length, 1);
  const again = finder.devices[0];
  assert.equal(again.calibration.rudder.deadzone, 0.1);
  mock.setRaw({ rz: 511 });
  assert.equal(again.values.rudder, 1);
});

test('reconnect() on page load reopens allowed pedals without the chooser', async () => {
  const bus = createMockPedals(1, { granted: true });
  const finder = new RudderPedals({ hid: bus.hid, gamepads: null });
  const list = await finder.reconnect();
  assert.equal(list.length, 1);
  assert.ok(bus.devices[0].opened);
});

test('Cancel in the chooser rejects with NotFoundError', async () => {
  const bus = createMockPedals(1, { pick: false });
  const finder = new RudderPedals({ hid: bus.hid, gamepads: null });
  await assert.rejects(finder.connect(), { name: 'NotFoundError' });
});

test('read-only: nothing is ever written to the pedals, and no source file tries', async () => {
  const { pedals, mock, finder } = await setup();
  mock.set({ rudder: 0.3, leftBrake: 1 });
  await finder.forget(pedals);
  assert.equal(mock.counts.sent, 0);
  for (const dir of ['src', 'demo']) {
    for (const f of readdirSync(new URL(`../${dir}/`, import.meta.url)).filter((n) => n.endsWith('.js'))) {
      const src = readFileSync(new URL(`../${dir}/${f}`, import.meta.url), 'utf8');
      if (f === 'mock.js') continue;          // the mock defines the write methods (and makes them throw)
      assert.doesNotMatch(src, /\.(sendReport|sendFeatureReport|receiveFeatureReport)\s*\(/, `${dir}/${f}`);
    }
  }
});

test('forget closes the pedals and drops the permission', async () => {
  const { finder, pedals, bus } = await setup();
  await finder.forget(pedals);
  assert.ok(pedals.closed);
  assert.equal(finder.devices.length, 0);
  assert.equal((await bus.hid.getDevices()).length, 0);
});

test('a different layout is read but logged as a warning', async () => {
  const collections = JSON.parse(JSON.stringify(PEDALS_COLLECTIONS));
  collections[0].inputReports[0].items[1].reportSize = 10;
  const problems = layoutProblems(collections);
  assert.equal(problems.length, 2);
  const { pedals } = await setup({ collections });
  assert.ok(pedals.logLines.some((l) => /warning: The input report fields differ/.test(l)));
});

test('Gamepad API fallback: pedals appear after the browser lists them; X/Y/Rz from axes 0/1/5', async () => {
  const bus = createMockPedals(1);
  const finder = new RudderPedals({ hid: null, gamepads: bus.gamepads });
  const connects = record(finder, 'connect');
  finder.useGamepad({ intervalMs: 5 });
  assert.equal(connects.length, 0, 'nothing until the browser reveals the pad');
  bus.showGamepads(true);
  bus.devices[0].raw = { x: 127, y: 0, rz: 511 };
  await new Promise((r) => setTimeout(r, 30));
  assert.equal(connects.length, 1);
  const d = connects[0].device;
  assert.equal(d.source, 'gamepad');
  assert.deepEqual(d.raw, { x: 127, y: 0, rz: 511 });
  assert.deepEqual(d.values, { rudder: 1, leftBrake: 1, rightBrake: 0 });
  assert.match(d.logLines[0], /axes\[5\] \(not confirmed\)/);
  assert.match(d.reportText({ userAgent: 'test' }), /Gamepad API/);
  finder.stopGamepad();
  assert.ok(d.closed);
});

test('Gamepad helpers: axis numbers, packed (Linux-like) layout, name match', () => {
  assert.deepEqual(GAMEPAD_AXIS_INDEX, { x: 0, y: 1, rz: 5 });
  assert.deepEqual(rawFromGamepad({ axes: [-1, 1, 0, 0, 0, 0] }), { x: 0, y: 127, rz: 256 });
  assert.deepEqual(rawFromGamepad({ axes: [1, -1, -1] }), { x: 127, y: 0, rz: 0 }, 'three axes: Rz at 2');
  assert.ok(isPedalsGamepad({ id: 'Saitek Pro Flight Rudder Pedals (Vendor: 06a3 Product: 0763)' }));
  assert.ok(!isPedalsGamepad({ id: 'Xbox Wireless Controller (STANDARD GAMEPAD Vendor: 045e Product: 0b13)' }));
});

test('Copy report: browser, ids, description, axis map, calibration, seen ranges, last reports; no serial', async () => {
  const { pedals, mock } = await setup();
  mock.setRaw({ rz: 0 }); mock.setRaw({ rz: 511 }); mock.setRaw({ x: 64, rz: 256 });
  const text = pedals.reportText({ userAgent: 'Mozilla/5.0 test', now: new Date('2026-12-28T12:00:00Z') });
  for (const want of [
    `AvioWeave Rudder Pedals ${VERSION} report`, 'Browser: Mozilla/5.0 test', 'Path: WebHID', 'vendor 0x06a3 product 0x0763',
    '    bits 0-13: 2x7 bits, X (0x00010030), Y (0x00010031), logical 0..127',
    'Axis map: rudder = Rz, left brake = X, right brake = Y',
    'rudder: min 0, center 256, max 511, deadzone 3%, invert no',
    'X 0..64 (of 0..127), Y 0..0 (of 0..127), Rz 0..511 (of 0..511)',
    'Reports: 3 received, 3 with a change',
    '40 00 40  X 64 Y 0 Rz 256',
  ]) assert.ok(text.includes(want), `missing: ${want}\n${text}`);
  assert.doesNotMatch(text, /serial/i);
});

// ---- only the pedals: every AvioWeave demo shares one web site, so the browser hands over devices allowed elsewhere
const YOKE = { ...OTHER_JOYSTICK, productName: 'Pretend Yoke', vendorId: 0x294b, productId: 0x1900 };
const THROTTLE = { ...OTHER_JOYSTICK, productName: 'Pretend Throttle', vendorId: 0x294b, productId: 0x1901 };

test('remembered devices [yoke, throttle, pedals]: only the pedals are opened; Forget leaves the others allowed', async () => {
  const bus = createMockPedals(0);
  const yoke = bus.addDevice(YOKE, { granted: true }), throttle = bus.addDevice(THROTTLE, { granted: true });
  const pedals = bus.addDevice({}, { granted: true });
  const finder = new RudderPedals({ hid: bus.hid, gamepads: null });
  const wrong = record(finder, 'wrongdevice');
  const list = await finder.reconnect();
  await tick();
  assert.equal(list.length, 1);
  assert.equal(list[0].hidDevice, pedals);
  assert.ok(pedals.opened);
  assert.equal(yoke.counts.open + throttle.counts.open, 0, 'never opened');
  assert.deepEqual(wrong.map((w) => [w.id, w.remembered]), [['294b:1900', true], ['294b:1901', true]]);
  assert.equal(wrong[0].message, 'This is "Pretend Yoke", not the rudder pedals. Click Forget and pick the pedals.');
  await finder.forgetAll();
  const still = await bus.hid.getDevices();
  assert.deepEqual(still.map((d) => d.productName).sort(), ['Pretend Throttle', 'Pretend Yoke']);
});

test('a remembered yoke plugged in later is ignored, not opened', async () => {
  const bus = createMockPedals(0);
  const yoke = bus.addDevice(YOKE, { granted: true });
  const finder = new RudderPedals({ hid: bus.hid, gamepads: null });
  const wrong = record(finder, 'wrongdevice'), connects = record(finder, 'connect');
  yoke.unplug(); yoke.plug();
  await tick();
  assert.equal(connects.length, 0);
  assert.equal(yoke.counts.open, 0);
  assert.equal(wrong.length, 1);
});

test('the chooser lists only the pedals by default; otherPedals adds joysticks', () => {
  assert.deepEqual(new RudderPedals({ hid: createMockPedals(0).hid, gamepads: null }).filters, [{ vendorId: 0x06a3, productId: 0x0763 }]);
  assert.deepEqual(new RudderPedals({ hid: createMockPedals(0).hid, gamepads: null, otherPedals: true }).filters.at(-1), { usagePage: 1, usage: 4 });
});

test('otherPedals: picking a yoke rejects with WrongDeviceError and never decodes it; same-layout pedals are accepted', async () => {
  const bus = createMockPedals(0);
  const yoke = bus.addDevice(YOKE);
  const finder = new RudderPedals({ hid: bus.hid, gamepads: null, otherPedals: true });
  const wrong = record(finder, 'wrongdevice');
  await assert.rejects(finder.connect(), (e) => e.name === 'WrongDeviceError' && /Pretend Yoke", not the rudder pedals\. Click Forget/.test(e.message));
  assert.equal(yoke.counts.open, 0);
  assert.equal(finder.devices.length, 0);
  assert.equal(wrong[0].remembered, false);
  await wrong[0].forget();
  assert.equal((await bus.hid.getDevices()).length, 0, 'Forget drops that device');
  // other pedals with the exact same report layout but another USB id are accepted in this mode
  const bus2 = createMockPedals(1, { vendorId: 0x1111, productId: 0x2222, reportOnOpen: true });
  const f2 = new RudderPedals({ hid: bus2.hid, gamepads: null, otherPedals: true });
  const d = await f2.connect();
  await tick();
  assert.deepEqual(d.raw, { x: 0, y: 0, rz: 256 });
  // ...and without it the chooser doesn't even list them
  const f3 = new RudderPedals({ hid: createMockPedals(1, { vendorId: 0x1111, productId: 0x2222 }).hid, gamepads: null });
  await assert.rejects(f3.connect(), { name: 'NotFoundError' });
});

test('PedalDevice used directly refuses to decode a device with another layout', async () => {
  const bus = createMockPedals(0);
  const yoke = bus.addDevice(YOKE);
  await assert.rejects(new PedalDevice({ hidDevice: yoke }).open(), { name: 'WrongDeviceError' });
  assert.equal(yoke.counts.open, 0);
});

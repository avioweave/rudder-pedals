// The automatic calibration against simulated report streams: a normal sweep, jitter, a slow press, no movement,
// pressed-and-let-go, swapped and inverted brakes, a reversed rudder, Back / Skip / Cancel, and the result.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createAutoCalibration, autoResult, AUTO_STEPS, NO_MOVEMENT_HINT, RELEASE_HINT } from '../src/auto-calibration.js';
import { DEFAULT_CALIBRATION, DEFAULT_AXES } from '../src/calibration.js';

// A tiny simulator: pedals that report only when a number changes (like real HID), and a clock in ms.
function sim(opts = {}, start = { x: 0, y: 0, rz: 256 }) {
  const cal = createAutoCalibration(opts);
  let t = 0, raw = { ...start };
  const s = {
    cal, get t() { return t; }, get raw() { return raw; },
    send(patch) { raw = { ...raw, ...patch }; cal.feed(raw, t); return s; },
    wait(ms, every = 50) { const end = t + ms; while (t < end) { t = Math.min(end, t + every); cal.tick(t); } return s; },
    /** Move one axis from its current value to `to` in `steps` reports, `ms` apart. */
    move(axis, to, steps = 8, ms = 30) {
      const from = raw[axis];
      for (let i = 1; i <= steps; i++) { t += ms; s.send({ [axis]: Math.round(from + (to - from) * i / steps) }); cal.tick(t); }
      return s;
    },
    skip() { cal.skip(t); return s; },
    get step() { return cal.state.done ? 'done' : cal.state.key; },
  };
  cal.feed(raw, 0);
  return s;
}
const key = (s) => s.step;

test('the five steps, in order, one instruction each', () => {
  assert.deepEqual(AUTO_STEPS.map((x) => x.key), ['leftBrake', 'rightBrake', 'rudderLeft', 'rudderRight', 'release']);
  assert.equal(AUTO_STEPS[0].text, 'Press the LEFT toe brake all the way down.');
});

test('normal sweep: each step advances on its own after holding at the end for about 0.5 s', () => {
  const s = sim();
  s.move('x', 127);
  assert.equal(key(s), 'leftBrake', 'not yet: must hold');
  s.wait(300);
  assert.equal(key(s), 'leftBrake', 'still not after 0.3 s');
  s.wait(300);
  assert.equal(key(s), 'rightBrake', 'advanced after ~0.5 s held');
  s.move('x', 0).move('y', 127).wait(600);
  assert.equal(key(s), 'rudderLeft');
  s.move('y', 0).move('rz', 0).wait(600);
  assert.equal(key(s), 'rudderRight');
  s.move('rz', 511, 12).wait(600);
  assert.equal(key(s), 'release');
  s.move('rz', 258, 8).wait(400);
  assert.equal(key(s), 'release', 'needs 0.5 s of stillness');
  s.wait(300);
  assert.equal(key(s), 'done');
  const r = s.cal.result();
  assert.deepEqual(r.axes, DEFAULT_AXES);
  assert.deepEqual(r.calibration.rudder, { ...DEFAULT_CALIBRATION.rudder, min: 0, max: 511, center: 258 });
  assert.deepEqual(r.calibration.leftBrake, { ...DEFAULT_CALIBRATION.leftBrake });
  assert.equal(r.matchesDefaults, true);
  assert.equal(r.rows.length, 3);
  assert.match(r.findings.at(-1), /match the defaults/);
});

test('jitter: a noisy resting brake never advances; a noisy held brake still counts as held', () => {
  const s = sim();
  for (let i = 0; i < 200; i++) { s.send({ x: i % 3, y: (i + 1) % 2, rz: 256 + ((i % 5) - 2) }); s.wait(50); }
  assert.equal(key(s), 'leftBrake', '10 s of +-2 counts at rest: no advance');
  s.move('x', 126);
  for (let i = 0; i < 12; i++) { s.send({ x: 125 + (i % 3) }); s.wait(50); }
  assert.equal(key(s), 'rightBrake', 'held at 125..127 with jitter: advanced');
  assert.equal(s.cal.captures.leftBrake.peak, 127);
});

test('slow press: creeping up over 4 s, pausing halfway, does not advance early', () => {
  const s = sim();
  for (let v = 1; v <= 64; v++) { s.send({ x: v }); s.wait(30); }
  s.wait(1500);
  assert.equal(key(s), 'leftBrake', 'paused at half travel for 1.5 s: not near the end, not finished');
  for (let v = 65; v <= 127; v++) { s.send({ x: v }); s.wait(30); }
  assert.equal(key(s), 'leftBrake', 'just reached the end');
  s.wait(600);
  assert.equal(key(s), 'rightBrake');
});

test('no movement: after 10 s the step shows a hint and keeps watching; movement clears it', () => {
  const s = sim();
  s.wait(9900);
  assert.equal(s.cal.state.hint, '');
  s.wait(200);
  assert.equal(s.cal.state.hint, NO_MOVEMENT_HINT);
  assert.equal(key(s), 'leftBrake');
  s.move('x', 127);
  assert.equal(s.cal.state.hint, '', 'cleared as soon as something moves');
  s.wait(600);
  assert.equal(key(s), 'rightBrake');
  const q = sim({ timeoutMs: 1000 });
  q.wait(1100);
  assert.equal(q.cal.state.hint, NO_MOVEMENT_HINT, 'timeout is an option');
});

test('pressed and let go: a brake that never reaches the end still advances when it comes back', () => {
  const s = sim();
  s.move('x', 100);
  s.wait(1000);
  assert.equal(key(s), 'leftBrake', '100 of 127 held: not near the end');
  s.move('x', 10);
  assert.equal(key(s), 'rightBrake', 'came back after the farthest point');
  assert.equal(s.cal.captures.leftBrake.peak, 100);
});

test('swapped and inverted brakes, reversed rudder: found and reported', () => {
  const s = sim({}, { x: 127, y: 127, rz: 256 });
  s.move('y', 0).wait(600);              // left toe moves Y, downward
  assert.equal(key(s), 'rightBrake');
  s.move('y', 127).move('x', 0).wait(600);
  assert.equal(key(s), 'rudderLeft');
  s.move('x', 127).move('rz', 511).wait(600);  // left pedal reads high
  s.move('rz', 0, 12).wait(600);
  assert.equal(key(s), 'release');
  s.move('rz', 256).wait(700);
  assert.equal(key(s), 'done');
  const r = s.cal.result();
  assert.deepEqual(r.axes, { rudder: 'rz', leftBrake: 'y', rightBrake: 'x' });
  assert.equal(r.calibration.leftBrake.invert, true);
  assert.equal(r.calibration.rudder.invert, true);
  assert.equal(r.matchesDefaults, false);
  assert.match(r.findings.at(-1), /DIFFER/);
});

test('the right brake step ignores the axis the left brake took', () => {
  const s = sim();
  s.move('x', 127).wait(600);
  s.move('x', 0).move('x', 127).wait(800);     // presses the left one again by mistake
  assert.equal(key(s), 'rightBrake');
});

test('rudder right must go the other way from full left', () => {
  const s = sim();
  s.skip(s.t); s.skip(s.t);
  s.move('rz', 0).wait(600);
  assert.equal(key(s), 'rudderRight');
  s.move('rz', 256).move('rz', 0).wait(800);   // left again: ignored
  assert.equal(key(s), 'rudderRight');
  s.move('rz', 511, 12).wait(600);
  assert.equal(key(s), 'release');
});

test('release waits until the brakes are let go and the pedals are near the middle', () => {
  const s = sim();
  s.move('x', 127).wait(600).move('y', 127).wait(600);     // still holding the left brake too
  s.move('rz', 0).wait(600).move('rz', 511, 12).wait(600);
  assert.equal(key(s), 'release');
  s.wait(1500);
  assert.equal(key(s), 'release', 'brakes still pressed, rudder at full right');
  s.move('rz', 256).wait(800);
  assert.equal(key(s), 'release', 'brakes still pressed');
  s.move('x', 0).move('y', 0).wait(700);
  assert.equal(key(s), 'done');
  const q = sim({ timeoutMs: 1000 });
  for (let i = 0; i < 4; i++) q.skip(q.t);
  q.send({ x: 127 }).wait(1200);
  assert.equal(q.cal.state.hint, RELEASE_HINT);
});

test('Back forgets the last reading; Skip keeps defaults; Cancel stops', () => {
  const s = sim();
  s.move('x', 127).wait(600);
  assert.equal(key(s), 'rightBrake');
  s.cal.back(s.t);
  assert.equal(key(s), 'leftBrake');
  assert.equal(s.cal.captures.leftBrake, undefined);
  s.cal.skip(s.t); s.cal.skip(s.t); s.cal.skip(s.t); s.cal.skip(s.t);
  assert.equal(key(s), 'release');
  s.move('x', 0).wait(700);
  assert.equal(key(s), 'done');
  const r = s.cal.result();
  assert.deepEqual(r.calibration, { ...DEFAULT_CALIBRATION, rudder: { ...DEFAULT_CALIBRATION.rudder }, leftBrake: { ...DEFAULT_CALIBRATION.leftBrake }, rightBrake: { ...DEFAULT_CALIBRATION.rightBrake } });
  assert.ok(r.findings.some((f) => /skipped/.test(f)));
  s.cal.back(s.t);
  assert.equal(key(s), 'release', 'Back from the result returns to the last step');
  s.cal.cancel();
  assert.equal(s.cal.state.cancelled, true);
  s.send({ x: 50 });
  assert.equal(s.cal.state.cancelled, true);
});

test('state for drawing: watched axis, live value, min/max seen, hold progress', () => {
  const s = sim();
  s.move('x', 120).wait(250);
  const st = s.cal.state;
  assert.equal(st.axis, 'x');
  assert.equal(st.value, 120);
  assert.equal(st.min, 0);
  assert.equal(st.max, 120);
  assert.equal(st.range, 127);
  assert.ok(st.hold > 0.3 && st.hold < 1, String(st.hold));
  assert.equal(st.step, 0);
  assert.equal(st.total, 5);
});

test('autoResult with nothing captured keeps every default', () => {
  const r = autoResult({});
  assert.deepEqual(r.axes, DEFAULT_AXES);
  assert.equal(r.calibration.rudder.center, 256);
});

test('change-only stream (like the real pedals): holds and the center are timed from the last report', () => {
  // Real pedals send a report only when a number changes: none while held still. Every report below differs from
  // the one before; between reports only tick() runs (every 100 ms), like the demo's timer.
  const cal = createAutoCalibration();
  const reports = [];
  let prev = null;
  const at = (t, raw) => { assert.notDeepEqual(raw, prev, 'a change-only stream never repeats'); prev = raw; reports.push({ t, raw }); };
  // left brake: 0 -> 127 in 8 reports ending at 1000 ms, then held still (no reports)
  for (let i = 1; i <= 8; i++) at(720 + i * 35, { x: Math.round(127 * i / 8), y: 0, rz: 256 });
  // right brake: release left, press right, last report at 2400
  for (let i = 1; i <= 4; i++) at(2000 + i * 25, { x: Math.round(127 * (1 - i / 4)), y: 0, rz: 256 });
  for (let i = 1; i <= 8; i++) at(2120 + i * 35, { x: 0, y: Math.round(127 * i / 8), rz: 256 });
  // rudder full left (last report 3600), full right (last report 5000)
  for (let i = 1; i <= 4; i++) at(3300 + i * 25, { x: 0, y: Math.round(127 * (1 - i / 4)), rz: 256 });
  for (let i = 1; i <= 8; i++) at(3320 + i * 35, { x: 0, y: 0, rz: Math.round(256 * (1 - i / 8)) });
  for (let i = 1; i <= 16; i++) at(4440 + i * 35, { x: 0, y: 0, rz: Math.round(511 * i / 16) });
  // release: the pedals spring back and settle at 254 (a little off 256); last report at 6400
  for (let i = 1; i <= 8; i++) at(6120 + i * 35, { x: 0, y: 0, rz: Math.round(511 - (511 - 254) * i / 8) });
  const lastReport = { leftBrake: 1000, rightBrake: 2400, rudderLeft: 3600, rudderRight: 5000, release: 6400 };
  const advancedAt = {};
  let r = 0, key = cal.state.key;
  for (let t = 0; t <= 8000; t += 10) {
    while (r < reports.length && reports[r].t <= t) { cal.feed(reports[r].raw, reports[r].t); r++; }
    if (t % 100 === 0) cal.tick(t);
    const now = cal.state.done ? 'done' : cal.state.key;
    if (now !== key) { advancedAt[key] = t; key = now; }
  }
  assert.equal(key, 'done');
  for (const [k, last] of Object.entries(lastReport)) {
    assert.ok(advancedAt[k] >= last + 500 && advancedAt[k] <= last + 600, `${k}: last report ${last}, advanced at ${advancedAt[k]} (want ~0.5 s after, from ticks alone)`);
  }
  const c = cal.captures;
  assert.equal(c.release.raw.rz, 254, 'the center is the last value once 0.5 s passed with no new report');
  assert.equal(c.leftBrake.peak, 127);
  assert.equal(c.rightBrake.axis, 'y');
  const res = cal.result();
  assert.equal(res.calibration.rudder.center, 254);
  assert.equal(res.matchesDefaults, true);
});

test('change-only stream: with no ticks, a held pedal never finishes (time must pass, reports alone do not count)', () => {
  const cal = createAutoCalibration();
  for (let i = 1; i <= 8; i++) cal.feed({ x: Math.round(127 * i / 8), y: 0, rz: 256 }, i * 35);
  assert.equal(cal.state.key, 'leftBrake');
  cal.tick(280 + 400);
  assert.equal(cal.state.key, 'leftBrake', '0.4 s after the last report');
  cal.tick(280 + 510);
  assert.equal(cal.state.key, 'rightBrake', '0.51 s after the last report, with no new report');
});

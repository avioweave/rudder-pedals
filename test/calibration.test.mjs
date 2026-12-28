// Calibration math: rudder center, both sides, deadzone, invert; brakes min/max, invert, deadzone; checks; the
// inverse used by the mock; calibration from the seen ranges.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_CALIBRATION, DEFAULT_AXES, normCalibration, normAxes, rudderValue, brakeValue, pedalValues, rawFor, calibrationFromSeen } from '../src/calibration.js';

const R = (over = {}) => ({ ...DEFAULT_CALIBRATION.rudder, ...over });
const B = (over = {}) => ({ ...DEFAULT_CALIBRATION.leftBrake, ...over });

test('defaults: the full raw ranges, rudder center 256, small deadzones, nothing inverted, X/Y brakes and Rz rudder', () => {
  assert.deepEqual(DEFAULT_CALIBRATION.rudder, { min: 0, center: 256, max: 511, deadzone: 0.03, invert: false });
  assert.deepEqual(DEFAULT_CALIBRATION.leftBrake, { min: 0, max: 127, deadzone: 0.02, invert: false });
  assert.deepEqual(DEFAULT_AXES, { rudder: 'rz', leftBrake: 'x', rightBrake: 'y' });
});

test('rudder ends and center (no deadzone)', () => {
  const c = R({ deadzone: 0 });
  assert.equal(rudderValue(0, c), -1);
  assert.equal(rudderValue(256, c), 0);
  assert.equal(rudderValue(511, c), 1);
  assert.equal(rudderValue(128, c), -0.5);
  assert.equal(rudderValue(Math.round(256 + 255 / 2), c), 0.502);
});

test('rudder: each side scales on its own, so an off-center rest still reaches both ends', () => {
  const c = R({ deadzone: 0, min: 20, center: 300, max: 480 });
  assert.equal(rudderValue(20, c), -1);
  assert.equal(rudderValue(300, c), 0);
  assert.equal(rudderValue(480, c), 1);
  assert.equal(rudderValue(160, c), -0.5);
  assert.equal(rudderValue(390, c), 0.5);
  assert.equal(rudderValue(0, c), -1, 'past min clamps');
  assert.equal(rudderValue(511, c), 1, 'past max clamps');
});

test('rudder deadzone: zero inside, smooth outside, still reaches the ends', () => {
  const c = R({ deadzone: 0.1 });                // 10% of each side: 255 * 0.1 = 25.5 counts above center
  assert.equal(rudderValue(256, c), 0);
  assert.equal(rudderValue(256 + 25, c), 0);
  assert.equal(rudderValue(256 - 25, c), 0);
  assert.ok(rudderValue(256 + 27, c) > 0 && rudderValue(256 + 27, c) < 0.01);
  assert.ok(rudderValue(256 - 27, c) < 0 && rudderValue(256 - 27, c) > -0.01);
  assert.equal(rudderValue(511, c), 1);
  assert.equal(rudderValue(0, c), -1);
  assert.equal(rudderValue(256 + 25.5 + 0.5 * 229.5, c), 0.5, 'halfway through the live part reads 0.5');
});

test('rudder invert flips the sign, never -0', () => {
  const c = R({ invert: true, deadzone: 0 });
  assert.equal(rudderValue(511, c), -1);
  assert.equal(rudderValue(0, c), 1);
  assert.ok(Object.is(rudderValue(256, c), 0));
  assert.equal(rudderValue(undefined, c), 0);
});

test('brake: min..max -> 0..1, clamps outside', () => {
  const c = B({ deadzone: 0 });
  assert.equal(brakeValue(0, c), 0);
  assert.equal(brakeValue(127, c), 1);
  assert.equal(brakeValue(63.5, c), 0.5);
  const d = B({ deadzone: 0, min: 10, max: 110 });
  assert.equal(brakeValue(5, d), 0);
  assert.equal(brakeValue(10, d), 0);
  assert.equal(brakeValue(60, d), 0.5);
  assert.equal(brakeValue(110, d), 1);
  assert.equal(brakeValue(127, d), 1);
});

test('brake invert: raw max is released, raw min fully pressed', () => {
  const c = B({ deadzone: 0, invert: true });
  assert.equal(brakeValue(127, c), 0);
  assert.equal(brakeValue(0, c), 1);
  assert.equal(brakeValue(95.25, c), 0.25);
});

test('brake deadzone ignores the first bit of travel and still reaches 1', () => {
  const c = B({ deadzone: 0.1 });
  assert.equal(brakeValue(12, c), 0);
  assert.ok(brakeValue(14, c) > 0);
  assert.equal(brakeValue(127, c), 1);
  assert.equal(brakeValue(12.7 + 0.5 * 114.3, c), 0.5);
});

test('pedalValues uses the axis map; swapping brakes swaps the values', () => {
  const raw = { x: 127, y: 0, rz: 511 };
  assert.deepEqual(pedalValues(raw), { rudder: 1, leftBrake: 1, rightBrake: 0 });
  assert.deepEqual(pedalValues(raw, DEFAULT_CALIBRATION, { rudder: 'rz', leftBrake: 'y', rightBrake: 'x' }), { rudder: 1, leftBrake: 0, rightBrake: 1 });
});

test('normCalibration merges partial changes and refuses settings that cannot work', () => {
  const c = normCalibration({ rudder: { deadzone: 0.05 }, rightBrake: { invert: 1 } });
  assert.equal(c.rudder.deadzone, 0.05);
  assert.equal(c.rudder.center, 256);
  assert.equal(c.rightBrake.invert, true);
  assert.throws(() => normCalibration({ rudder: { center: 0 } }), /center/);
  assert.throws(() => normCalibration({ leftBrake: { min: 100, max: 50 } }), /below max/);
  assert.throws(() => normCalibration({ leftBrake: { max: 200 } }), /0\.\.127/);
  assert.throws(() => normCalibration({ rudder: { deadzone: 0.9 } }), /deadzone/);
  assert.throws(() => normCalibration({ rudder: { min: 'a' } }), /number/);
  assert.throws(() => normAxes({ leftBrake: 'z' }), /one of/);
  assert.throws(() => normAxes({ leftBrake: 'y' }), /own raw axis/);
  assert.deepEqual(normAxes({ leftBrake: 'y', rightBrake: 'x' }), { rudder: 'rz', leftBrake: 'y', rightBrake: 'x' });
});

test('rawFor is the inverse used by the mock pedals (within one raw count)', () => {
  for (const cal of [DEFAULT_CALIBRATION, normCalibration({ rudder: { invert: true, center: 240, deadzone: 0.1 }, leftBrake: { invert: true, min: 5, max: 120 } })]) {
    for (const v of [-1, -0.5, -0.1, 0, 0.1, 0.5, 1]) assert.ok(Math.abs(rudderValue(rawFor('rudder', v, cal), cal.rudder) - v) < 0.01, `rudder ${v}`);
    for (const v of [0, 0.1, 0.5, 1]) assert.ok(Math.abs(brakeValue(rawFor('leftBrake', v, cal), cal.leftBrake) - v) < 0.02, `brake ${v}`);
  }
});

test('calibrationFromSeen: seen ranges + feet-off rest -> min, max, center and brake direction', () => {
  const seen = { x: { min: 3, max: 120 }, y: { min: 5, max: 126 }, rz: { min: 12, max: 498 } };
  const p = calibrationFromSeen(seen, { x: 3, y: 126, rz: 250 });
  assert.deepEqual(p.rudder, { min: 12, max: 498, center: 250 });
  assert.deepEqual(p.leftBrake, { min: 3, max: 120, invert: false });
  assert.deepEqual(p.rightBrake, { min: 5, max: 126, invert: true }, 'rests near its max: inverted');
  const q = calibrationFromSeen({ x: { min: 0, max: 10 }, y: { min: 0, max: 127 }, rz: { min: 0, max: 511 } });
  assert.equal(q.leftBrake, undefined, 'too little travel seen: left alone');
  assert.equal(q.rudder.center, 256, 'no rest given: middle of the seen range');
});

test('calibrationFromSteps: default-like pedals', async () => {
  const { calibrationFromSteps } = await import('../src/calibration.js');
  const r = calibrationFromSteps({ rest: { x: 0, y: 0, rz: 258 }, left: { x: 0, y: 0, rz: 4 }, right: { x: 0, y: 0, rz: 507 }, leftToe: { x: 125, y: 1, rz: 258 }, rightToe: { x: 0, y: 126, rz: 258 } });
  assert.deepEqual(r.axes, { rudder: 'rz', leftBrake: 'x', rightBrake: 'y' });
  assert.deepEqual(r.calibration.rudder, { ...DEFAULT_CALIBRATION.rudder, min: 4, max: 507, center: 258, invert: false });
  assert.deepEqual(r.calibration.leftBrake, { ...DEFAULT_CALIBRATION.leftBrake, min: 0, max: 125, invert: false });
  assert.match(r.findings.at(-1), /matches the library default/);
});

test('calibrationFromSteps: swapped brakes, reversed rudder, brakes resting high', async () => {
  const { calibrationFromSteps } = await import('../src/calibration.js');
  const r = calibrationFromSteps({ rest: { x: 127, y: 127, rz: 250 }, left: { x: 127, y: 127, rz: 505 }, right: { x: 127, y: 127, rz: 3 }, leftToe: { x: 127, y: 2, rz: 250 }, rightToe: { x: 0, y: 127, rz: 250 } });
  assert.deepEqual(r.axes, { rudder: 'rz', leftBrake: 'y', rightBrake: 'x' });
  assert.equal(r.calibration.rudder.invert, true);
  assert.deepEqual(r.calibration.leftBrake, { ...DEFAULT_CALIBRATION.leftBrake, min: 2, max: 127, invert: true });
  assert.equal(brakeValue(2, r.calibration.leftBrake), 1);
  assert.equal(rudderValue(505, r.calibration.rudder), -1, 'left pedal forward reads -1');
  assert.match(r.findings.at(-1), /OPPOSITE/);
  assert.throws(() => calibrationFromSteps({ rest: { x: 0, y: 0, rz: 256 }, left: { x: 0, y: 0, rz: 250 }, right: { x: 0, y: 0, rz: 260 }, leftToe: { x: 0, y: 0, rz: 256 }, rightToe: { x: 0, y: 0, rz: 256 } }), /rudder barely moved/);
});

test('the defaults match what was seen on real pedals (model J-U0005)', () => {
  // X = left toe brake, Y = right toe brake: 0 released .. 127 fully pressed, not inverted
  assert.deepEqual(pedalValues({ x: 0, y: 0, rz: 256 }), { rudder: 0, leftBrake: 0, rightBrake: 0 });
  assert.deepEqual(pedalValues({ x: 127, y: 0, rz: 256 }), { rudder: 0, leftBrake: 1, rightBrake: 0 });
  assert.deepEqual(pedalValues({ x: 0, y: 127, rz: 256 }), { rudder: 0, leftBrake: 0, rightBrake: 1 });
  // Rz: left pedal fully forward = 0 -> -1, center 256 -> 0, right pedal fully forward = 511 -> +1 (yaw right)
  assert.equal(pedalValues({ x: 0, y: 0, rz: 0 }).rudder, -1);
  assert.equal(pedalValues({ x: 0, y: 0, rz: 511 }).rudder, 1);
  // without the deadzone, the right side is exactly (Rz - 256) / 255
  const c = { ...DEFAULT_CALIBRATION.rudder, deadzone: 0 };
  for (const rz of [256, 300, 383, 450, 511]) assert.equal(rudderValue(rz, c), Math.round((rz - 256) / 255 * 10000) / 10000);
});

// The wheels picture's arrow (where the airplane would go if it were rolling): heading, curvature and length from
// the rudder and the toe brakes. demo/wheels-picture.js has no DOM at module level, so it runs here as is.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { arrowPath, turnOf, ARROW } from '../demo/wheels-picture.js';

const tip = (v) => arrowPath(v).points.at(-1);

test('centered, brakes equal (or off): straight ahead, full length', () => {
  for (const v of [{}, { rudder: 0, leftBrake: 0.3, rightBrake: 0.3 }]) {
    const a = arrowPath(v);
    assert.equal(a.straight, true);
    assert.equal(a.headingDeg, 0);
    assert.equal(a.curvature, 0);
    assert.equal(tip(v)[0], ARROW.x, 'tip straight above the start');
  }
  assert.equal(arrowPath({}).length, ARROW.length);
});

test('both brakes full and equal: straight and short (stopping)', () => {
  const a = arrowPath({ leftBrake: 1, rightBrake: 1 });
  assert.equal(a.straight, true);
  assert.ok(a.length < ARROW.length * 0.4, String(a.length));
  assert.ok(arrowPath({ leftBrake: 0.5, rightBrake: 0.5 }).length > a.length, 'half brakes: longer than full');
});

test('left rudder curves left, right rudder curves right, mirror images', () => {
  const L = arrowPath({ rudder: -1 }), R = arrowPath({ rudder: 1 });
  assert.ok(L.headingDeg < 0 && R.headingDeg > 0);
  assert.ok(L.curvature < 0 && R.curvature > 0);
  assert.ok(tip({ rudder: -1 })[0] < ARROW.x - 20, 'tip well to the left');
  assert.ok(tip({ rudder: 1 })[0] > ARROW.x + 20, 'tip well to the right');
  assert.equal(Math.round(ARROW.x - tip({ rudder: -1 })[0]), Math.round(tip({ rudder: 1 })[0] - ARROW.x));
  assert.equal(tip({ rudder: -1 })[1], tip({ rudder: 1 })[1]);
});

test('more left brake than right curves left; more right curves right (rudder centered)', () => {
  assert.ok(arrowPath({ leftBrake: 0.8, rightBrake: 0.2 }).headingDeg < 0);
  assert.ok(arrowPath({ leftBrake: 0.1, rightBrake: 0.9 }).headingDeg > 0);
  assert.ok(arrowPath({ rightBrake: 1 }).length === ARROW.length, 'one brake alone turns but does not shorten');
});

test('curvature grows with rudder deflection plus brake difference, and they add up (or cancel)', () => {
  const h = (v) => arrowPath(v).headingDeg;
  assert.ok(h({ rudder: 0.25 }) < h({ rudder: 0.5 }) && h({ rudder: 0.5 }) < h({ rudder: 1 }));
  assert.ok(h({ rightBrake: 0.3 }) < h({ rightBrake: 0.8 }));
  assert.ok(h({ rudder: 0.5, rightBrake: 0.5 }) > h({ rudder: 0.5 }), 'brake on the same side adds');
  assert.equal(h({ rudder: 0.5, leftBrake: 0.5 }), 0, 'opposite brake cancels: straight');
  assert.equal(turnOf({ rudder: 1, rightBrake: 1 }), 1, 'clamped at a full turn');
  assert.equal(h({ rudder: 1, rightBrake: 1 }), ARROW.maxTurnDeg);
  assert.equal(h({ rudder: -0.5 }), -27);
});

test('the path is smooth: every piece the same length, heading turning steadily', () => {
  const pts = arrowPath({ rudder: 0.7 }).points;
  const seg = pts.slice(1).map((p, i) => Math.hypot(p[0] - pts[i][0], p[1] - pts[i][1]));
  for (const s of seg) assert.ok(Math.abs(s - seg[0]) < 0.05);
  const head = pts.slice(1).map((p, i) => Math.atan2(p[0] - pts[i][0], pts[i][1] - p[1]));
  for (let i = 1; i < head.length; i++) assert.ok(head[i] > head[i - 1], 'turning right all along');
});

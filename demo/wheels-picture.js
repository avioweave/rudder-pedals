// wheels-picture.js - the airplane's wheels seen from above, next to the 3D view: the nose wheel turns with the
// rudder pedals, and each main wheel lights red with its toe brake. An arrow shows which way the airplane would
// turn if it were rolling: the nose wheel and the brakes both steer on the ground, and pressing one brake harder
// than the other ("differential braking") swings the airplane toward that side. The demo's airplane doesn't move
// (the 3D model has no ground movement), so the turn is only indicated here.

export const WHEELS_W = 240, WHEELS_H = 300;
export const NOSE_STEER_DEG = 25;   // matches the hangar model's nose wheel travel at full rudder

/** -1 (left) .. +1 (right): how hard the airplane would turn while rolling, from the nose wheel and the brakes. */
export function turnOf({ rudder = 0, leftBrake = 0, rightBrake = 0 } = {}) {
  const t = rudder * 0.6 + (rightBrake - leftBrake) * 0.6;
  return Math.max(-1, Math.min(1, Math.round(t * 1000) / 1000));
}

export function drawWheels(canvas, s = { rudder: 0, leftBrake: 0, rightBrake: 0 }) {
  const g = canvas.getContext('2d');
  if (canvas.width !== WHEELS_W) { canvas.width = WHEELS_W; canvas.height = WHEELS_H; }
  g.fillStyle = '#0f141a'; g.fillRect(0, 0, WHEELS_W, WHEELS_H);
  const cx = 120;
  // silhouette: fuselage, wing, tail (nose at the top)
  g.fillStyle = '#2a323c';
  g.beginPath(); g.ellipse(cx, 150, 17, 118, 0, 0, Math.PI * 2); g.fill();
  g.beginPath(); g.roundRect(14, 118, 212, 34, 10); g.fill();
  g.beginPath(); g.roundRect(78, 248, 84, 18, 6); g.fill();
  const tire = (x, y, deg, b) => {
    g.save(); g.translate(x, y); g.rotate(deg * Math.PI / 180);
    g.fillStyle = b > 0.01 ? `rgb(${Math.round(90 + 165 * b)},${Math.round(60 - 20 * b)},${Math.round(50 - 20 * b)})` : '#1a1d21';
    g.strokeStyle = b > 0.01 ? '#ff8a70' : '#6e7681'; g.lineWidth = 2;
    g.beginPath(); g.roundRect(-7, -16, 14, 32, 5); g.fill(); g.stroke();
    g.restore();
  };
  tire(cx, 58, (s.rudder || 0) * NOSE_STEER_DEG, 0);
  tire(cx - 52, 150, 0, s.leftBrake || 0);
  tire(cx + 52, 150, 0, s.rightBrake || 0);
  // the turn arrow ahead of the nose
  const t = turnOf(s);
  g.lineWidth = 5; g.lineCap = 'round';
  if (Math.abs(t) > 0.04) {
    const dir = Math.sign(t), R = 110 / Math.abs(t);
    const ox = cx + dir * R, oy = 34;
    const a0 = dir > 0 ? Math.PI : 0, sweep = Math.min(1.1, 34 / R);
    const a1 = a0 + (dir > 0 ? sweep : -sweep);
    g.strokeStyle = '#ffd166';
    g.beginPath(); g.arc(ox, oy, R, a0, a1, dir < 0); g.stroke();
    const ex = ox + Math.cos(a1) * R, ey = oy + Math.sin(a1) * R;
    const tang = a1 + (dir > 0 ? Math.PI / 2 : -Math.PI / 2);
    g.fillStyle = '#ffd166'; g.beginPath();
    g.moveTo(ex + Math.cos(tang) * 12, ey + Math.sin(tang) * 12);
    g.lineTo(ex + Math.cos(tang + 2.5) * 11, ey + Math.sin(tang + 2.5) * 11);
    g.lineTo(ex + Math.cos(tang - 2.5) * 11, ey + Math.sin(tang - 2.5) * 11);
    g.fill();
  } else {
    g.strokeStyle = '#3a434e'; g.beginPath(); g.moveTo(cx, 34); g.lineTo(cx, 10); g.stroke();
  }
  g.fillStyle = '#8b949e'; g.font = '12px system-ui, sans-serif'; g.textAlign = 'center';
  g.fillText('L', cx - 52, 186); g.fillText('R', cx + 52, 186);
  return t;
}

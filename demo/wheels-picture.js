// wheels-picture.js - the airplane's wheels seen from above, next to the 3D view: the nose wheel turns with the
// rudder pedals, and each main wheel lights red with its toe brake. A yellow arrow ahead of the nose shows where the
// airplane would go if it were rolling: the nose wheel and the brakes both steer on the ground, and pressing one
// brake harder than the other ("differential braking") swings the airplane toward that side. The demo's airplane
// doesn't move (the 3D model has no ground movement), so the turn is only drawn here.

export const WHEELS_W = 240, WHEELS_H = 300;
export const NOSE_STEER_DEG = 25;   // matches the hangar model's nose wheel travel at full rudder
export const ARROW = Object.freeze({ x: 120, y: 98, length: 82, maxTurnDeg: 90, stopShorten: 0.65 });
export const WHEEL_SPOTS = Object.freeze({ nose: [120, 122], left: [74, 204], right: [166, 204] });

/**
 * -1 (left) .. +1 (right): how hard the airplane would turn while rolling. Rudder (nose wheel) plus the brake
 * difference (right minus left), each up to 0.6, so either alone gives a clear turn and both together a tight one.
 */
export function turnOf({ rudder = 0, leftBrake = 0, rightBrake = 0 } = {}) {
  const t = rudder * 0.6 + (rightBrake - leftBrake) * 0.6;
  return Math.max(-1, Math.min(1, Math.round(t * 1000) / 1000)) || 0;
}

/**
 * The arrow's path: a curve of constant curvature starting just ahead of the nose, pointing forward (up).
 *   turn        turnOf(values): - left, + right
 *   headingDeg  which way the tip points (0 = straight ahead, + = right) = turn * maxTurnDeg
 *   curvature   radians per pixel along the arrow (0 = straight; sign = side)
 *   length      pixels; shorter as both brakes are pressed (slowing down): both full and equal = short and straight
 *   straight    true only when it doesn't curve (rudder centered and brakes equal)
 *   points      [[x, y], ...] along the path in picture pixels; the last one is the tip
 */
export function arrowPath(values = {}, o = ARROW) {
  const lb = values.leftBrake || 0, rb = values.rightBrake || 0;
  const turn = turnOf(values);
  const straight = turn === 0;
  const braking = Math.min(lb, rb);                     // the even part of the braking slows; the difference turns
  const length = o.length * (1 - o.stopShorten * braking);
  const headingDeg = turn * o.maxTurnDeg;
  const curvature = headingDeg * Math.PI / 180 / length;
  const N = 24, ds = length / N, points = [[o.x, o.y]];
  let x = o.x, y = o.y;
  for (let i = 1; i <= N; i++) {
    const th = curvature * (i - 0.5) * ds;              // heading at the middle of this little piece
    x += Math.sin(th) * ds; y -= Math.cos(th) * ds;
    points.push([Math.round(x * 100) / 100, Math.round(y * 100) / 100]);
  }
  return { turn, headingDeg: Math.round(headingDeg * 100) / 100 || 0, curvature, length: Math.round(length * 100) / 100, straight, points };
}

export function drawWheels(canvas, s = { rudder: 0, leftBrake: 0, rightBrake: 0 }) {
  const g = canvas.getContext('2d');
  if (canvas.width !== WHEELS_W) { canvas.width = WHEELS_W; canvas.height = WHEELS_H; }
  g.fillStyle = '#0f141a'; g.fillRect(0, 0, WHEELS_W, WHEELS_H);
  const cx = 120;
  // silhouette: fuselage, wing, tail (nose at the top); the space above the nose is for the arrow
  g.fillStyle = '#2a323c';
  g.beginPath(); g.ellipse(cx, 200, 15, 92, 0, 0, Math.PI * 2); g.fill();
  g.beginPath(); g.roundRect(22, 178, 196, 28, 9); g.fill();
  g.beginPath(); g.roundRect(84, 272, 72, 15, 5); g.fill();
  const tire = ([x, y], deg, b) => {
    g.save(); g.translate(x, y); g.rotate(deg * Math.PI / 180);
    g.fillStyle = b > 0.01 ? `rgb(${Math.round(90 + 165 * b)},${Math.round(60 - 20 * b)},${Math.round(50 - 20 * b)})` : '#1a1d21';
    g.strokeStyle = b > 0.01 ? '#ff8a70' : '#6e7681'; g.lineWidth = 2;
    g.beginPath(); g.roundRect(-6, -14, 12, 28, 4); g.fill(); g.stroke();
    g.restore();
  };
  tire(WHEEL_SPOTS.nose, (s.rudder || 0) * NOSE_STEER_DEG, 0);
  tire(WHEEL_SPOTS.left, 0, s.leftBrake || 0);
  tire(WHEEL_SPOTS.right, 0, s.rightBrake || 0);
  // the arrow: where the airplane would go if it were rolling
  const a = arrowPath(s);
  g.strokeStyle = '#ffd166'; g.fillStyle = '#ffd166'; g.lineWidth = 5; g.lineCap = 'round'; g.lineJoin = 'round';
  g.beginPath(); a.points.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y))); g.stroke();
  const [tx, ty] = a.points.at(-1), th = a.headingDeg * Math.PI / 180;
  const fx = Math.sin(th), fy = -Math.cos(th), sx = Math.cos(th), sy = Math.sin(th);   // forward and sideways at the tip
  g.beginPath();
  g.moveTo(tx + fx * 13, ty + fy * 13);
  g.lineTo(tx + sx * 9 - fx * 2, ty + sy * 9 - fy * 2);
  g.lineTo(tx - sx * 9 - fx * 2, ty - sy * 9 - fy * 2);
  g.closePath(); g.fill();
  g.fillStyle = '#8b949e'; g.font = '12px system-ui, sans-serif'; g.textAlign = 'center';
  g.fillText('L', WHEEL_SPOTS.left[0], WHEEL_SPOTS.left[1] + 32); g.fillText('R', WHEEL_SPOTS.right[0], WHEEL_SPOTS.right[1] + 32);
  return a;
}

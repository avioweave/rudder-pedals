// pedals-picture.js - the pedals seen from above (from the pilot's seat, looking down), drawn on a canvas.
//
// On these pedals the two foot plates slide on a linked track: push the right pedal forward and the left one comes
// back by the same amount (that is the rudder). Each foot plate is hinged at its bottom, so pressing the top of
// the plate with your toes tilts it forward (that is a toe brake). From above, a tilted plate looks shorter and its
// toe end darker, and the bar beside each pedal fills red. Not to scale.

export const PICTURE_W = 640, PICTURE_H = 400;
export const SLIDE = 44;            // how far (picture px) each pedal slides at full rudder
const PLATE_W = 112, PLATE_H = 170, HEEL_H = 36;
export const PEDAL_X = { left: 190, right: 450 };
const REST_Y = 100;                 // top of a plate at rest

/** Where things are in the picture (for tests and pointer input): 'plate' [side], 'toe' [side]. */
export function pedalPoint(kind, side, s = { rudder: 0, leftBrake: 0, rightBrake: 0 }) {
  const { top, h } = plateBox(side, s);
  const x = PEDAL_X[side];
  if (kind === 'toe') return [x, top + h * 0.18];
  return [x, top + h * 0.5];
}

function plateBox(side, s) {
  const r = s.rudder || 0, b = side === 'left' ? s.leftBrake || 0 : s.rightBrake || 0;
  const slide = (side === 'right' ? -r : r) * SLIDE;          // up = forward
  const h = PLATE_H * (1 - 0.22 * b);                          // tilted forward = shorter from above
  const hinge = REST_Y + PLATE_H + slide;                      // the hinge at the plate's heel end
  return { top: hinge - h, h, hinge, b, slide };
}

const round = (g, x, y, w, h, r) => { g.beginPath(); g.roundRect(x, y, w, h, r); };

export function drawPedals(canvas, s = { rudder: 0, leftBrake: 0, rightBrake: 0 }, o = {}) {
  const g = canvas.getContext('2d');
  if (canvas.width !== PICTURE_W) { canvas.width = PICTURE_W; canvas.height = PICTURE_H; }
  g.clearRect(0, 0, PICTURE_W, PICTURE_H);
  g.fillStyle = '#0f141a'; g.fillRect(0, 0, PICTURE_W, PICTURE_H);
  // base: a wide dark frame with a center housing (the self-centering spring and the tension dial live there)
  g.fillStyle = '#1d232b'; round(g, 70, 50, 500, 330, 26); g.fill();
  g.strokeStyle = '#2f3741'; g.lineWidth = 2; g.stroke();
  g.fillStyle = '#262d36'; round(g, 282, 120, 76, 220, 14); g.fill();
  g.strokeStyle = '#3a434e'; g.stroke();
  // tension dial
  g.fillStyle = '#323b46'; g.beginPath(); g.arc(320, 170, 22, 0, Math.PI * 2); g.fill();
  g.strokeStyle = '#59636f'; g.lineWidth = 3;
  for (let i = 0; i < 12; i++) { const a = i * Math.PI / 6; g.beginPath(); g.moveTo(320 + Math.cos(a) * 15, 170 + Math.sin(a) * 15); g.lineTo(320 + Math.cos(a) * 21, 170 + Math.sin(a) * 21); g.stroke(); }
  // rudder indicator in the housing: a needle that swings with the rudder
  const r = Math.max(-1, Math.min(1, s.rudder || 0));
  g.strokeStyle = '#46505c'; g.lineWidth = 2; g.beginPath(); g.arc(320, 290, 30, Math.PI * 1.15, Math.PI * 1.85); g.stroke();
  g.strokeStyle = Math.abs(r) > 0.01 ? '#ffd166' : '#8b949e'; g.lineWidth = 4;
  const na = -Math.PI / 2 + r * Math.PI * 0.35;
  g.beginPath(); g.moveTo(320, 290); g.lineTo(320 + Math.cos(na) * 34, 290 + Math.sin(na) * 34); g.stroke();
  g.fillStyle = '#8b949e'; g.beginPath(); g.arc(320, 290, 5, 0, Math.PI * 2); g.fill();
  // the linkage bar between the pedals (it tilts as one pedal goes forward and the other back)
  const ly = REST_Y + PLATE_H - 20;
  g.strokeStyle = '#4a5460'; g.lineWidth = 8; g.lineCap = 'round';
  g.beginPath(); g.moveTo(PEDAL_X.left + 40, ly + r * SLIDE); g.lineTo(PEDAL_X.right - 40, ly - r * SLIDE); g.stroke();
  for (const side of ['left', 'right']) {
    const x = PEDAL_X[side], { top, h, hinge, b, slide } = plateBox(side, s);
    // track the pedal slides on
    g.fillStyle = '#151a20'; round(g, x - 16, REST_Y - SLIDE + 10, 32, PLATE_H + 2 * SLIDE + HEEL_H - 10, 12); g.fill();
    // heel rest (fixed to the pedal, below the hinge)
    g.fillStyle = '#39424d'; round(g, x - PLATE_W / 2 + 6, hinge + 4, PLATE_W - 12, HEEL_H, 10); g.fill();
    // foot plate: lighter at the heel, darker toward the toe as it tilts forward
    const gr = g.createLinearGradient(0, top, 0, hinge);
    const toe = Math.round(120 - 70 * b);
    gr.addColorStop(0, `rgb(${toe},${toe + 6},${toe + 14})`); gr.addColorStop(1, '#7d8794');
    g.fillStyle = gr; round(g, x - PLATE_W / 2, top, PLATE_W, h, 16); g.fill();
    g.strokeStyle = b > 0.01 ? '#ff6b4a' : '#a7b0bb'; g.lineWidth = b > 0.01 ? 3 : 2; g.stroke();
    // non-slip ribs
    g.strokeStyle = 'rgba(20,24,30,0.55)'; g.lineWidth = 3;
    for (let i = 1; i < 8; i++) { const yy = top + h * i / 8.5; g.beginPath(); g.moveTo(x - PLATE_W / 2 + 14, yy); g.lineTo(x + PLATE_W / 2 - 14, yy); g.stroke(); }
    // brake bar outside each pedal
    const bx = side === 'left' ? x - PLATE_W / 2 - 34 : x + PLATE_W / 2 + 16, by = REST_Y, bh = PLATE_H;
    g.fillStyle = '#151a20'; round(g, bx, by, 18, bh, 6); g.fill();
    g.fillStyle = '#e5482f'; round(g, bx + 2, by + bh - (bh - 4) * b - 2, 14, (bh - 4) * b, 4); if (b > 0) g.fill();
    // words
    g.fillStyle = '#c9d1d9'; g.font = '600 16px system-ui, sans-serif'; g.textAlign = 'center';
    g.fillText(side === 'left' ? 'LEFT' : 'RIGHT', x, 40);
    g.font = '11px system-ui, sans-serif'; g.fillStyle = '#8b949e'; g.fillText('toe brake', bx + 9, by - 8);
    g.font = '13px ui-monospace, monospace'; g.fillStyle = b > 0.01 ? '#ff8a70' : '#8b949e';
    g.fillText(`${Math.round(b * 100)}%`, bx + 9, by + bh + 18);
    if (Math.abs(slide) > 1) { g.fillStyle = '#ffd166'; g.fillText(slide < 0 ? 'forward' : 'back', x, hinge + HEEL_H + 22); }
  }
  g.fillStyle = '#8b949e'; g.font = '12px system-ui, sans-serif'; g.textAlign = 'center';
  g.fillText('\u2191 forward (toward the nose)', 320, 22);
  g.fillText(`rudder ${r > 0 ? '+' : ''}${(r * 100).toFixed(0)}%`, 320, 358);
  if (o.dim) { g.fillStyle = 'rgba(13,17,23,0.55)'; g.fillRect(0, 0, PICTURE_W, PICTURE_H); }
}

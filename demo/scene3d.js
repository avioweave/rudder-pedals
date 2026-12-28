// scene3d.js - the demo's 3D view: Needle (the AvioWeave Hangar's low-wing trainer, vendored in
// demo/vendor/avioweave-hangar/ by `npm run sync-hangar`) parked on its wheels on a concrete apron in daylight,
// driven by the pedals:
//   - the rudder on the tail swings with the rudder pedals (the model's own rudder, 25 degrees each way)
//   - the nose wheel steers with them (the model's own nose wheel steering)
//   - the toe brakes: the airplane dips its nose a little on its nose strut when the brakes are pressed, like a
//     real one; with "teaching aids" on, a red ring also glows around each braked main wheel
// The hangar has no ground movement (it draws the airplane, it doesn't drive it), so differential-brake turning is
// only indicated, in the wheels picture next to this view (wheels-picture.js). No text is drawn over the view.
// Returns null when the browser has no WebGL.
import * as THREE from 'three';
import { buildNeedle, LIVERY_PRESETS } from './vendor/avioweave-hangar/src/index.js';

export function webglAvailable() {
  try { const c = document.createElement('canvas'); return !!(c.getContext('webgl2') || c.getContext('webgl')); } catch { return false; }
}

// Most a full, even brake tips the nose down (degrees). Real light airplanes dip a degree or two on the nose strut.
export const BRAKE_DIP_DEG = 1.2;

export function createView3d(canvas) {
  if (!webglAvailable()) return null;
  let renderer;
  try { renderer = new THREE.WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: true }); } catch { return null; }
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0xb9d3ea);
  scene.fog = new THREE.Fog(0xb9d3ea, 40, 120);
  const camera = new THREE.PerspectiveCamera(30, 1.6, 0.3, 300);
  const hemi = new THREE.HemisphereLight(0xe8f1fb, 0x6b6e70, 1.5);
  const sun = new THREE.DirectionalLight(0xfff6e8, 2.1); sun.position.set(-8, 14, -5);
  const fill = new THREE.DirectionalLight(0xdfe8f5, 0.45); fill.position.set(6, 3, 8);
  scene.add(hemi, sun, fill);

  // the device demos keep the classic red and navy stripes (LIVERY_PRESETS[1]); realistic ('sim') by default
  const plane = buildNeedle({ ...LIVERY_PRESETS[1], level: 'high', mode: 'sim', jacks: false });
  plane.update({ gear: { nose: 1, left: 1, right: 1 }, lights: { nav: false }, instant: true }, 0);

  // a pivot at the main wheels' ground contact, so braking tips the nose down around the main wheels
  const wheels = {};
  plane.group.traverse((o) => { if (/^wheel-(left|right|nose)$/.test(o.name) && !wheels[o.name]) wheels[o.name] = o; });
  plane.group.updateMatrixWorld(true);
  const mainPos = new THREE.Vector3();
  if (wheels['wheel-left']) wheels['wheel-left'].getWorldPosition(mainPos);
  const pivot = new THREE.Group();
  pivot.position.set(0, plane.groundY, mainPos.z);
  plane.group.position.set(0, -plane.groundY, -mainPos.z);
  pivot.add(plane.group);
  scene.add(pivot);

  // concrete apron with expansion joints and a yellow taxi line under the airplane's centerline
  const tex = document.createElement('canvas'); tex.width = tex.height = 1024;
  {
    const g = tex.getContext('2d');
    g.fillStyle = '#a9a8a3'; g.fillRect(0, 0, 1024, 1024);
    for (let i = 0; i < 9000; i++) { const s = Math.random() * 40 + 130 | 0; g.fillStyle = `rgba(${s},${s},${s - 4},0.18)`; g.fillRect(Math.random() * 1024, Math.random() * 1024, 2, 2); }
    g.strokeStyle = 'rgba(70,70,68,0.55)'; g.lineWidth = 3;
    for (let p = 0; p <= 1024; p += 128) { g.beginPath(); g.moveTo(p, 0); g.lineTo(p, 1024); g.stroke(); g.beginPath(); g.moveTo(0, p); g.lineTo(1024, p); g.stroke(); }
    g.fillStyle = '#e3b21c'; g.fillRect(508, 0, 8, 1024);
  }
  const floorTex = new THREE.CanvasTexture(tex); floorTex.colorSpace = THREE.SRGBColorSpace;
  floorTex.anisotropy = 4;
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(64, 64), new THREE.MeshStandardMaterial({ map: floorTex, roughness: 0.95 }));
  ground.rotation.x = -Math.PI / 2; ground.position.y = plane.groundY - 0.002; scene.add(ground);
  const far = new THREE.Mesh(new THREE.CircleGeometry(160, 48), new THREE.MeshStandardMaterial({ color: 0x7d8a5c, roughness: 1 }));
  far.rotation.x = -Math.PI / 2; far.position.y = plane.groundY - 0.02; scene.add(far);
  // a soft contact shadow under the airplane so it sits on the ground
  const sh = document.createElement('canvas'); sh.width = sh.height = 128;
  { const g = sh.getContext('2d'), gr = g.createRadialGradient(64, 64, 4, 64, 64, 64); gr.addColorStop(0, 'rgba(0,0,0,0.45)'); gr.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = gr; g.fillRect(0, 0, 128, 128); }
  const shadow = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(sh), transparent: true, depthWrite: false }));
  shadow.rotation.x = -Math.PI / 2; shadow.scale.set(plane.bounds.span * 0.9, plane.bounds.length * 0.9, 1); shadow.position.set(0, plane.groundY + 0.003, -0.3); scene.add(shadow);

  // teaching aid: a red ring around each main wheel that glows with its brake (hidden in realistic mode)
  const rings = {};
  for (const side of ['left', 'right']) {
    const w = wheels[`wheel-${side}`];
    if (!w) continue;
    const box = new THREE.Box3().setFromObject(w), size = box.getSize(new THREE.Vector3());
    const r = Math.max(size.y, size.z) / 2;
    const ring = new THREE.Mesh(new THREE.TorusGeometry(r * 1.1, r * 0.13, 8, 40), new THREE.MeshBasicMaterial({ color: 0xff2a1a, transparent: true, opacity: 0, toneMapped: false }));
    ring.rotation.y = Math.PI / 2; ring.renderOrder = 10; ring.name = `brake-ring-${side}`; ring.visible = false;
    w.add(ring);
    rings[side] = ring;
  }

  const VIEWS = {
    // front left, a little above: nose wheel, main wheels and the rudder all in sight
    quarter: { target: new THREE.Vector3(0, 0.55, 0.2), dir: new THREE.Vector3(-0.68, 0.32, -0.66).normalize(), fit: 0.82 },
    // from behind and above: the rudder swing is easiest to see
    tail: { target: new THREE.Vector3(0, 0.8, 0.6), dir: new THREE.Vector3(-0.28, 0.42, 0.86).normalize(), fit: 0.95 },
    // low in front of the nose: the nose wheel turning
    nose: { target: new THREE.Vector3(0, 0.35, -1.4), dir: new THREE.Vector3(-0.42, 0.16, -0.9).normalize(), fit: 0.5 },
  };
  let view = 'quarter';
  function resize() {
    const w = canvas.clientWidth || 640, h = canvas.clientHeight || 400;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    const v = VIEWS[view];
    const vfov = camera.fov * Math.PI / 180, hfov = 2 * Math.atan(Math.tan(vfov / 2) * camera.aspect);
    const d = Math.max(2.6 / Math.tan(vfov / 2), (plane.bounds.span / 2 + 0.4) / Math.tan(hfov / 2)) * v.fit;
    camera.position.copy(v.target).addScaledVector(v.dir, d);
    camera.lookAt(v.target);
    camera.updateProjectionMatrix();
  }
  new ResizeObserver(resize).observe(canvas);

  let input = { rudder: 0, leftBrake: 0, rightBrake: 0 }, teaching = false, dip = 0, last = performance.now(), raf = 0;
  const steer = (() => { let s = null; plane.group.traverse((o) => { if (!s && o.name === 'nose-steer') s = o; }); return s; })();

  function render() {
    const now = performance.now(), dt = Math.min(0.1, Math.max(0, (now - last) / 1000)); last = now;
    plane.update({ gear: { nose: 1, left: 1, right: 1 }, controls: { aileron: 0, elevator: 0, rudder: input.rudder } }, dt);
    // nose dip: follows the brakes with a short spring-like lag
    const want = -BRAKE_DIP_DEG * Math.PI / 180 * (input.leftBrake + input.rightBrake) / 2;
    dip += (want - dip) * Math.min(1, dt * 6);
    pivot.rotation.x = dip;
    for (const side of ['left', 'right']) {
      const ring = rings[side]; if (!ring) continue;
      const b = side === 'left' ? input.leftBrake : input.rightBrake;
      ring.visible = teaching && b > 0.01;
      ring.material.opacity = 0.25 + 0.75 * b;
    }
    renderer.render(scene, camera);
    Object.assign(api.state, {
      frames: api.state.frames + 1, rudderDeg: plane.view.shownDeg.rudder, rudderRealDeg: plane.view.surfaceDeg.rudder,
      steerDeg: steer ? -steer.rotation.y * 180 / Math.PI : null, dipDeg: dip * 180 / Math.PI,
      rings: { left: rings.left?.visible ? rings.left.material.opacity : 0, right: rings.right?.visible ? rings.right.material.opacity : 0 },
      mode: plane.mode, view,
    });
  }
  function loop() { render(); raf = requestAnimationFrame(loop); }

  const api = {
    plane, scene, camera, renderer, canvas, rings,
    state: { frames: 0, view },
    /** The pedals' values: { rudder -1..1, leftBrake 0..1, rightBrake 0..1 }. */
    set(v) { input = { rudder: v.rudder || 0, leftBrake: v.leftBrake || 0, rightBrake: v.rightBrake || 0 }; },
    /** Teaching aids: the hangar's demo mode (control surfaces swing further) plus the red brake rings. */
    setTeaching(on) { teaching = !!on; plane.setMode(teaching ? 'demo' : 'sim'); },
    setView(v) { view = VIEWS[v] ? v : 'quarter'; api.state.view = view; resize(); },
    /** Draw one frame now (tests); dt = seconds to advance. */
    render(dt) { if (dt != null) last = performance.now() - dt * 1000; render(); return api.state; },
    start() { if (!raf) loop(); },
    stop() { cancelAnimationFrame(raf); raf = 0; },
  };
  resize();
  return api;
}

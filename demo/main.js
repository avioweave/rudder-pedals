// main.js - the demo page: connects real or pretend pedals, draws them from above, drives the 3D airplane and the
// wheels picture, shows the raw bytes and the smallest/largest numbers seen, runs the calibration helper and copies
// a text report. Everything goes through the library exactly as a page of your own would use it.
//
// Address options: ?mock=1 puts pretend pedals behind the Connect button (same code path as real pedals);
// ?flat=1 skips the 3D view.
import { RudderPedals, createMockPedals, calibrationFromSteps, rawFor, FIELDS, VERSION } from '../src/index.js';
import { drawPedals } from './pedals-picture.js';
import { drawWheels, turnOf } from './wheels-picture.js';

const $ = (id) => document.getElementById(id);
const params = new URLSearchParams(location.search);
const support = RudderPedals.support();
const demo = window.demo = { version: VERSION, active: null, finders: [], mock: null, view3d: null, lastReport: '', draws: 0, cal: null };

// ---------- log
function log(text) {
  const li = document.createElement('li');
  li.textContent = `${new Date().toLocaleTimeString()} ${text}`;
  $('log').prepend(li);
  while ($('log').children.length > 60) $('log').lastChild.remove();
}

// ---------- 3D (loaded on its own so the page works without WebGL or if three.js fails to load)
async function start3d() {
  if (params.has('flat')) { $('view3d').querySelector('.nogl').hidden = false; $('plane3d').hidden = true; return; }
  try {
    const { createView3d } = await import('./scene3d.js');
    demo.view3d = createView3d($('plane3d'));
  } catch (err) { log(`3D view failed to load: ${err.message}`); }
  if (!demo.view3d) { $('view3d').querySelector('.nogl').hidden = false; $('plane3d').hidden = true; return; }
  demo.view3d.set(values());
  $('teaching').onchange = () => { demo.view3d.setTeaching($('teaching').checked); log(`teaching aids ${$('teaching').checked ? 'on' : 'off (realistic)'}`); };
  $('camera').onchange = () => demo.view3d.setView($('camera').value);
  demo.view3d.start();
}

// ---------- drawing (coalesced into one animation frame)
const values = () => demo.active?.values || { rudder: 0, leftBrake: 0, rightBrake: 0 };
let queued = false;
function redraw() {
  if (queued) return;
  queued = true;
  requestAnimationFrame(() => { queued = false; drawNow(); });
}
function drawNow() {
  demo.draws++;
  const v = values(), d = demo.active;
  drawPedals($('pedalsPic'), v, { dim: !d });
  const turn = drawWheels($('wheelsPic'), v);
  demo.view3d?.set(v);
  const pct = (x) => `${Math.round(x * 100)}%`;
  const bar = $('mRudder').firstElementChild;
  bar.style.left = `${50 + Math.min(0, v.rudder) * 50}%`; bar.style.width = `${Math.abs(v.rudder) * 50}%`;
  $('oRudder').textContent = `${v.rudder > 0 ? '+' : ''}${Math.round(v.rudder * 100)}%`;
  $('mLeft').value = v.leftBrake; $('oLeft').textContent = pct(v.leftBrake);
  $('mRight').value = v.rightBrake; $('oRight').textContent = pct(v.rightBrake);
  const side = (t) => (t > 0 ? 'right' : 'left');
  const why = [];
  if (Math.abs(v.rudder) > 0.02) why.push(`nose wheel turned ${side(v.rudder)}`);
  if (Math.abs(v.rightBrake - v.leftBrake) > 0.02) why.push(`${side(v.rightBrake - v.leftBrake)} brake harder`);
  else if (v.leftBrake > 0.02) why.push('both brakes on evenly');
  $('turnText').textContent = Math.abs(turn) > 0.04
    ? `Rolling, it would turn ${side(turn)} (${why.join(', ')}).`
    : (v.leftBrake > 0.02 ? 'Both brakes even: it would slow down straight.' : 'Wheels from above: no turn.');
  $('raw').textContent = d ? `${d.rawLine}   ${d.stats.reports} reports` : 'no report yet';
  $('raw').title = $('raw').textContent;
  const rows = FIELDS.map((f) => {
    const s = d?.seen[f.key] || {}, now = d?.raw?.[f.key];
    const drives = d ? Object.entries(d.axes).filter(([, a]) => a === f.key).map(([c]) => ({ rudder: 'rudder', leftBrake: 'left brake', rightBrake: 'right brake' }[c])).join(', ') : '';
    return `<tr><td>${f.usage}</td><td>${now ?? '-'}</td><td>${s.min ?? '-'}</td><td>${s.max ?? '-'}</td><td>0..${f.max}</td><td>${drives} <small class="hint">(not confirmed)</small></td></tr>`;
  });
  $('seenRows').innerHTML = rows.join('');
  syncSettings();
}

// ---------- connecting
function setStatus(text, ok = false) { $('status').textContent = text; $('status').classList.toggle('ok', ok); }
function attach(d) {
  demo.active = d;
  const name = d.info.productName || 'pedals';
  setStatus(`${name} connected (${d.source === 'hid' ? 'WebHID' : 'game controller'}).`, true);
  log(`connected: ${name} (${d.source === 'hid' ? 'WebHID' : 'Gamepad API'})`);
  if (d.descriptorText) log(`descriptor: ${d.descriptorText.split('\n').slice(1).join(' | ').replace(/\s+/g, ' ')}`);
  for (const l of d.logLines) log(l);
  d.addEventListener('log', (e) => log(e.detail.message));
  d.addEventListener('report', redraw);
  d.addEventListener('change', redraw);
  d.addEventListener('brake', (e) => { if (e.detail.value === 1 || e.detail.value === 0) log(`${e.detail.side} brake ${e.detail.value ? 'fully pressed' : 'released'} (raw ${e.detail.raw})`); });
  d.addEventListener('disconnect', () => {
    log(`disconnected: ${name}`);
    if (demo.active === d) { demo.active = demo.finders.flatMap((f) => f.devices).find((x) => !x.closed) || null; }
    if (!demo.active) setStatus('No pedals connected. Plug them back in and they reconnect on their own.');
    redraw();
  });
  $('pretend').hidden = !(demo.mock && demo.mock.devices.some((m) => d.hidDevice === m || d.gamepadId?.includes('pretend')));
  redraw();
}
function makeFinder(o) {
  const f = new RudderPedals(o);
  f.addEventListener('connect', (e) => attach(e.detail.device));
  f.addEventListener('error', (e) => log(`error: ${e.detail.message}`));
  demo.finders.push(f);
  return f;
}
function mockBus() {
  if (!demo.mock) demo.mock = createMockPedals(1);
  return demo.mock;
}

const useMockBehindConnect = params.get('mock') === '1';
let finder = null, mockFinder = null;
if (useMockBehindConnect) { const bus = mockBus(); finder = mockFinder = makeFinder({ hid: bus.hid, gamepads: bus.gamepads }); }
else finder = makeFinder({});
demo.finder = finder;
if (!support.hid && !useMockBehindConnect) { $('noHid').hidden = false; $('connect').disabled = true; }
if (!support.gamepad) $('useGamepad').hidden = true;

$('connect').onclick = async () => {
  try { await finder.connect(); } catch (err) { if (err.name !== 'NotFoundError') log(`connect failed: ${err.message}`); else log('no pedals picked'); }
};
$('tryMock').onclick = async () => {
  const bus = mockBus();
  if (!mockFinder) mockFinder = makeFinder({ hid: bus.hid, gamepads: bus.gamepads });
  if (mockFinder.devices.length) { log('the pretend pedals are already connected'); return; }
  try { await mockFinder.connect(); } catch (err) { log(`pretend pedals failed: ${err.message}`); }
};
$('useGamepad').onclick = () => {
  // with pretend pedals in use, the pretend ones show up as a game controller too (same path as real ones)
  if (mockFinder) { demo.mock.showGamepads(true); mockFinder.useGamepad(); }
  else finder.useGamepad();
  log('watching game controllers: push a pedal (axis numbers are not confirmed)');
};
$('forgetAll').onclick = async () => {
  for (const f of demo.finders) { f.stopGamepad(); await f.forgetAll(); }
  log('forgot all pedals');
};
finder.reconnect().then((list) => { if (list.length) log(`reopened ${list.length} set(s) allowed before`); });

// ---------- pretend sliders: move the pretend pedals (through their raw reports, like real hardware)
const sliders = { rudder: $('sRudder'), leftBrake: $('sLeft'), rightBrake: $('sRight') };
function pushSliders() {
  const m = demo.mock?.devices[0];
  if (!m) return;
  m.set({ rudder: sliders.rudder.value / 100, leftBrake: sliders.leftBrake.value / 100, rightBrake: sliders.rightBrake.value / 100 });
}
for (const [name, el] of Object.entries(sliders)) {
  el.addEventListener('input', pushSliders);
  // real pedals spring back to center (rudder) and up (toe brakes) when you let go
  const back = () => { if (!$('springBack').checked) return; el.value = 0; pushSliders(); };
  el.addEventListener('pointerup', back);
  el.addEventListener('keyup', (e) => { if (e.key === 'Escape') back(); });
  el.dataset.control = name;
}

// ---------- settings (deadzone, invert, swap): change the active pedals' calibration
function syncSettings() {
  const d = demo.active;
  for (const id of ['deadzone', 'invRudder', 'invLeft', 'invRight', 'swap']) $(id).disabled = !d;
  if (!d) return;
  const c = d.calibration;
  if (document.activeElement !== $('deadzone')) $('deadzone').value = Math.round(c.rudder.deadzone * 100);
  $('oDead').textContent = `${Math.round(c.rudder.deadzone * 100)}%`;
  $('invRudder').checked = c.rudder.invert; $('invLeft').checked = c.leftBrake.invert; $('invRight').checked = c.rightBrake.invert;
  $('swap').checked = d.axes.leftBrake !== 'x';
}
$('deadzone').oninput = () => { demo.active?.setCalibration({ rudder: { deadzone: $('deadzone').value / 100 } }); redraw(); };
$('invRudder').onchange = () => { demo.active?.setCalibration({ rudder: { invert: $('invRudder').checked } }); redraw(); };
$('invLeft').onchange = () => { demo.active?.setCalibration({ leftBrake: { invert: $('invLeft').checked } }); redraw(); };
$('invRight').onchange = () => { demo.active?.setCalibration({ rightBrake: { invert: $('invRight').checked } }); redraw(); };
$('swap').onchange = () => { if (demo.active) { demo.active.swapBrakes(); log(`brakes swapped: left = ${demo.active.axes.leftBrake.toUpperCase()}, right = ${demo.active.axes.rightBrake.toUpperCase()}`); } redraw(); };

// ---------- calibration helper: five readings -> calibrationFromSteps
const STEPS = [
  { key: 'rest', text: 'Take your feet <b>off the pedals</b>, then press Next.', pretend: { rudder: 0, leftBrake: 0, rightBrake: 0 } },
  { key: 'left', text: 'Push the <b>LEFT pedal all the way forward</b> and hold it there, then press Next.', pretend: { rudder: -1 } },
  { key: 'right', text: 'Now push the <b>RIGHT pedal all the way forward</b> and hold it, then press Next.', pretend: { rudder: 1 } },
  { key: 'leftToe', text: 'Center the pedals. Press the <b>LEFT toe brake</b> (the top of the left pedal) all the way and hold it, then press Next.', pretend: { rudder: 0, leftBrake: 1, rightBrake: 0 } },
  { key: 'rightToe', text: 'Let go of the left one. Press the <b>RIGHT toe brake</b> all the way and hold it, then press Next.', pretend: { leftBrake: 0, rightBrake: 1 } },
];
function calShow() {
  const c = demo.cal;
  $('calNext').disabled = !c || c.step >= STEPS.length;
  $('calApply').disabled = !c?.result;
  if (!c) return;
  if (c.step < STEPS.length) $('calStep').innerHTML = `Step ${c.step + 1} of ${STEPS.length}: ${STEPS[c.step].text}`;
}
$('calStart').onclick = () => {
  if (!demo.active) { $('calStep').innerHTML = 'Connect the pedals first (or press <b>Try without hardware</b>).'; return; }
  demo.cal = { step: 0, readings: {}, result: null };
  calShow();
  // with pretend pedals, the helper moves them for you so you can watch what each step reads
  if (isPretend()) setPretend(STEPS[0].pretend);
};
const isPretend = () => !$('pretend').hidden;
function setPretend(v) {
  const m = demo.mock?.devices[0]; if (!m) return;
  for (const [k, x] of Object.entries(v)) sliders[k].value = Math.round(x * 100);
  pushSliders();
}
$('calNext').onclick = () => {
  const c = demo.cal, d = demo.active;
  if (!c || !d?.raw) return;
  c.readings[STEPS[c.step].key] = { ...d.raw };
  log(`calibration step ${c.step + 1}: read ${FIELDS.map((f) => `${f.usage} ${d.raw[f.key]}`).join(' ')}`);
  c.step++;
  if (c.step < STEPS.length) {
    calShow();
    if (isPretend()) setPretend(STEPS[c.step].pretend);
    return;
  }
  if (isPretend()) setPretend({ rudder: 0, leftBrake: 0, rightBrake: 0 });
  try {
    c.result = calibrationFromSteps(c.readings);
    $('calStep').innerHTML = `Done. ${c.result.findings.map((f) => f.replace(/</g, '&lt;')).join(' ')} Press <b>Apply</b> to use it (it also goes into Copy report).`;
    for (const f of c.result.findings) log(`calibration: ${f}`);
  } catch (err) {
    $('calStep').innerHTML = `That didn't work: ${err.message} Press <b>Start</b> to try again.`;
    log(`calibration failed: ${err.message}`);
  }
  calShow();
};
$('calApply').onclick = () => {
  const r = demo.cal?.result, d = demo.active;
  if (!r || !d) return;
  d.setAxes(r.axes);
  d.setCalibration(r.calibration);
  d.userData.findings = r.findings;
  log('calibration applied');
  $('calStep').innerHTML = 'Applied. The pedals now use this calibration until the page reloads.';
  demo.cal = null; calShow(); redraw();
};
$('calReset').onclick = () => {
  const d = demo.active; if (!d) return;
  d.resetCalibration(); d.setAxes({ rudder: 'rz', leftBrake: 'x', rightBrake: 'y' }); d.resetSeen();
  delete d.userData.findings;
  demo.cal = null; calShow();
  $('calStep').innerHTML = 'Back to the starting calibration. Press <b>Start</b> for the five steps.';
  log('calibration reset'); redraw();
};

// ---------- Copy report
$('copy').onclick = async () => {
  const d = demo.active;
  const text = d
    ? d.reportText({ note: d.userData.findings ? `calibration helper: ${d.userData.findings.join(' ')}` : '' })
    : `AvioWeave Rudder Pedals ${VERSION} report\nBrowser: ${navigator.userAgent}\nNo pedals connected. WebHID: ${support.hid ? 'yes' : 'no'}, Gamepad API: ${support.gamepad ? 'yes' : 'no'}\n`;
  demo.lastReport = text;
  try { await navigator.clipboard.writeText(text); log('report copied to the clipboard'); }
  catch {
    const ta = document.createElement('textarea'); ta.value = text; document.body.append(ta); ta.select();
    const ok = document.execCommand?.('copy'); ta.remove();
    log(ok ? 'report copied to the clipboard' : 'could not copy: the report is in demo.lastReport (browser console)');
  }
};

// pretend values for the sliders follow the library's own inverse, so the picture shows exactly what was asked
demo.rawFor = rawFor;
drawNow();
start3d();

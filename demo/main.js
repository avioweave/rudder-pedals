// main.js - the demo page: connects real or pretend pedals, draws them from above, drives the 3D airplane and the
// wheels picture, shows the raw bytes and the smallest/largest numbers seen, runs the calibration helper and copies
// a text report. Everything goes through the library exactly as a page of your own would use it.
//
// Address options: ?mock=1 puts pretend pedals behind the Connect button (same code path as real pedals);
// ?flat=1 skips the 3D view.
import { RudderPedals, createMockPedals, createAutoCalibration, OTHER_JOYSTICK, rawFor, FIELDS, VERSION } from '../src/index.js';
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
  const arrow = demo.arrow = drawWheels($('wheelsPic'), v), turn = arrow.turn;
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
  $('raw').textContent = !d ? 'no pedals connected' : d.raw ? `${d.rawLine}   ${d.stats.reports} reports` : 'Move a pedal to begin.';
  $('raw').title = $('raw').textContent;
  const rows = FIELDS.map((f) => {
    const s = d?.seen[f.key] || {}, now = d?.raw?.[f.key];
    const drives = d ? Object.entries(d.axes).filter(([, a]) => a === f.key).map(([c]) => ({ rudder: 'rudder', leftBrake: 'left brake', rightBrake: 'right brake' }[c])).join(', ') : '';
    return `<tr><td>${f.usage}</td><td>${now ?? '-'}</td><td>${s.min ?? '-'}</td><td>${s.max ?? '-'}</td><td>0..${f.max}</td><td>${drives}</td></tr>`;
  });
  $('seenRows').innerHTML = rows.join('');
  syncSettings();
}

// ---------- connecting
function setStatus(text, ok = false) { $('status').textContent = text; $('status').classList.toggle('ok', ok); }
// a device that is not the pedals: never decoded; say what it is and offer to forget it
let wrongNow = null;
function showWrong(w) {
  wrongNow = w;
  $('wrongText').textContent = w.message;
  $('wrongDevice').hidden = false; $('status').hidden = true;
  log(`not the pedals: "${w.name}" (${w.id}) was not opened`);
}
function hideWrong() { wrongNow = null; $('wrongDevice').hidden = true; $('status').hidden = false; }
$('wrongForget').onclick = async () => {
  const w = wrongNow; if (!w) return;
  await w.forget();
  log(`forgot "${w.name}" (${w.id}); now pick the pedals`);
  hideWrong();
  setStatus('Click Connect pedals and pick the rudder pedals.');
};
function attach(d) {
  hideWrong();
  if (d.source === 'hid') applySaved(d);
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
  f.addEventListener('wrongdevice', (e) => {
    const w = e.detail;
    // Remembered devices come from other AvioWeave demos on this same site (the browser keeps permissions per site):
    // leave them alone, so those demos keep working. A device picked here gets the message and a Forget button.
    if (w.remembered) log(`ignored "${w.name}" (${w.id}): not the rudder pedals. The browser remembers it from another page on this site; it is left alone.`);
    else showWrong(w);
  });
  demo.finders.push(f);
  return f;
}
// ?yoke=1 (with pretend pedals): the browser also "remembers" a pretend yoke, as if allowed on another demo
function mockBus() {
  if (!demo.mock) {
    demo.mock = createMockPedals(1);
    if (params.get('yoke') === '1') demo.mock.addDevice({ ...OTHER_JOYSTICK, productName: 'Pretend Yoke' }, { granted: true });
  }
  return demo.mock;
}
// ?other=1: opt-in "other pedals" mode: the chooser lists any joystick; only the pedals' exact layout is accepted
const otherPedals = params.get('other') === '1';

const useMockBehindConnect = params.get('mock') === '1';
let finder = null, mockFinder = null;
if (useMockBehindConnect) { const bus = mockBus(); finder = mockFinder = makeFinder({ hid: bus.hid, gamepads: bus.gamepads, otherPedals }); }
else finder = makeFinder({ otherPedals });
demo.finder = finder;
if (!support.hid && !useMockBehindConnect) { $('noHid').hidden = false; $('connect').disabled = true; }
if (!support.gamepad) $('useGamepad').hidden = true;

$('connect').onclick = async () => {
  try { await finder.connect(); } catch (err) {
    if (err.name === 'WrongDeviceError') return;             // already shown with a Forget button
    if (err.name !== 'NotFoundError') log(`connect failed: ${err.message}`); else log('no pedals picked');
  }
};
$('tryMock').onclick = async () => {
  const bus = mockBus();
  if (!mockFinder) mockFinder = makeFinder({ hid: bus.hid, gamepads: bus.gamepads, otherPedals });
  if (mockFinder.devices.length) { log('the pretend pedals are already connected'); return; }
  try { await mockFinder.connect(); } catch (err) { if (err.name !== 'WrongDeviceError') log(`pretend pedals failed: ${err.message}`); }
};
$('useGamepad').onclick = () => {
  // with pretend pedals in use, the pretend ones show up as a game controller too (same path as real ones)
  if (mockFinder) { demo.mock.showGamepads(true); mockFinder.useGamepad(); }
  else finder.useGamepad();
  log('watching game controllers: push a pedal (axis numbers are not confirmed)');
};
$('forgetAll').onclick = async () => {
  for (const f of demo.finders) { f.stopGamepad(); await f.forgetAll(); }
  hideWrong();
  log('forgot the pedals (other devices this site may use, like a yoke from another demo, are left alone)');
};
// at load: reopen pedals allowed before; remembered non-pedal devices are skipped (see the 'wrongdevice' listener)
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

// ---------- automatic calibration: one instruction at a time; it moves on by itself (src/auto-calibration.js)
const SAVE_KEY = 'avioweave-rudder-pedals.calibration';
const PRETEND_TARGETS = {          // with pretend pedals, the page moves them for each step so you can watch
  leftBrake: { leftBrake: 1, rightBrake: 0, rudder: 0 },
  rightBrake: { leftBrake: 0, rightBrake: 1 },
  rudderLeft: { rightBrake: 0, rudder: -1 },
  rudderRight: { rudder: 1 },
  release: { leftBrake: 0, rightBrake: 0, rudder: 0 },
};
let calTimer = 0, pretendAnim = 0, lastKey = '';
const isPretend = () => !$('pretend').hidden;
const show = (ids, on) => ids.forEach((id) => { $(id).hidden = !on; });
function animatePretend(target) {
  clearInterval(pretendAnim);
  const from = Object.fromEntries(Object.keys(sliders).map((k) => [k, +sliders[k].value]));
  const to = { ...from }; for (const [k, v] of Object.entries(target)) to[k] = Math.round(v * 100);
  let i = 0;
  pretendAnim = setInterval(() => {
    i++;
    for (const k of Object.keys(sliders)) sliders[k].value = Math.round(from[k] + (to[k] - from[k]) * Math.min(1, i / 10));
    pushSliders();
    if (i >= 10) clearInterval(pretendAnim);
  }, 45);
}
function calDraw() {
  const c = demo.cal, st = c?.auto.state;
  const running = !!st && !st.done && !st.cancelled, finished = !!st?.done;
  show(['calBack', 'calSkip', 'calCancel'], running);
  $('calBack').hidden = !(running || finished);
  $('calSave').hidden = !finished;
  $('calStart').hidden = running;
  $('calStart').textContent = finished ? 'Start again' : 'Start';
  $('calBar').hidden = !running;
  $('calResult').hidden = !finished;
  $('calSettings').hidden = running || finished;
  $('calBack').disabled = running && st.step === 0;
  if (running) {
    $('calProgress').textContent = `step ${st.step + 1} of ${st.total}`;
    $('calStep').innerHTML = `<b>${st.text}</b>${st.hint ? `<span class="hint">${st.hint}</span>` : ''}`;
    const r = st.range || 1;
    $('calAxis').textContent = { x: 'X', y: 'Y', rz: 'Rz' }[st.axis];
    if (st.value != null) {
      $('calSeen').style.left = `${st.min / r * 100}%`; $('calSeen').style.width = `${Math.max(0.5, (st.max - st.min) / r * 100)}%`;
      $('calNow').style.left = `${st.value / r * 100}%`;
      $('calVal').textContent = `${st.value} (${st.min}..${st.max})`;
    } else { $('calVal').textContent = 'move a pedal'; $('calSeen').style.width = '0'; $('calNow').style.left = '0'; }
    $('calHold').style.width = `${Math.round(st.hold * 100)}%`;
    if (st.key !== lastKey) { lastKey = st.key; if (isPretend()) animatePretend(PRETEND_TARGETS[st.key]); }
  } else if (finished) {
    const r = c.result || (c.result = c.auto.result());
    $('calProgress').textContent = 'done';
    $('calStep').innerHTML = `${r.matchesDefaults ? 'Done: axes and directions match the defaults.' : '<b>Done: this differs from the defaults</b> (see Measured).'} Press <b>Save</b> to use it, or <b>Reset</b> for the defaults.`;
    $('calRows').innerHTML = r.rows.map((row) => `<tr><td>${row.control}</td><td>${row.default}</td><td class="${row.default === row.measured ? '' : 'diff'}">${row.measured}</td></tr>`).join('');
  } else {
    $('calProgress').textContent = 'automatic, no Next button';
  }
}
function calStop() { clearInterval(calTimer); calTimer = 0; clearInterval(pretendAnim); }
function onCalReport(e) { demo.cal?.auto.feed(e.detail.raw, performance.now()); calDraw(); }
$('calStart').onclick = () => {
  const d = demo.active;
  if (!d) { $('calStep').innerHTML = 'Connect the pedals first (or press <b>Try without hardware</b>).'; return; }
  calStop();
  demo.cal = { auto: createAutoCalibration(demo.calOptions || {}), device: d, result: null };
  lastKey = '';
  if (d.raw) demo.cal.auto.feed(d.raw, performance.now());
  calRun();
  log('calibration started');
  calDraw();
};
/** Listen to the pedals and tick the calibration until it is done or cancelled. */
function calRun() {
  const d = demo.cal.device;
  d.removeEventListener('report', onCalReport);
  d.addEventListener('report', onCalReport);
  clearInterval(calTimer);
  calTimer = setInterval(() => {
    const st = demo.cal?.auto.tick(performance.now());
    calDraw();
    if (!st || st.done || st.cancelled) {
      calStop();
      if (st?.done) { const r = demo.cal.result = demo.cal.auto.result(); for (const f of r.findings) log(`calibration: ${f}`); calDraw(); }
    }
  }, 100);
}
$('calBack').onclick = () => {
  const c = demo.cal; if (!c) return;
  const wasDone = c.auto.state.done;
  c.auto.back(performance.now()); c.result = null; lastKey = '';
  if (wasDone) calRun();
  calDraw();
};
$('calSkip').onclick = () => { demo.cal?.auto.skip(performance.now()); calDraw(); };
$('calCancel').onclick = () => {
  demo.cal?.auto.cancel(); calStop();
  demo.cal = null; calDraw();
  if (isPretend()) animatePretend(PRETEND_TARGETS.release);
  $('calStep').innerHTML = 'Cancelled; nothing changed. Press <b>Start</b> to try again.';
  log('calibration cancelled');
};
$('calSave').onclick = () => {
  const r = demo.cal?.result, d = demo.active;
  if (!r || !d) return;
  d.setAxes(r.axes); d.setCalibration(r.calibration);
  d.userData.findings = r.findings;
  try { localStorage.setItem(SAVE_KEY, JSON.stringify({ axes: r.axes, calibration: r.calibration })); } catch { /* private mode */ }
  log('calibration saved (this browser remembers it)');
  demo.cal = null; calDraw();
  $('calStep').innerHTML = 'Saved. The pedals use this calibration, and this browser will remember it.';
  redraw();
};
$('calReset').onclick = () => {
  calStop();
  try { localStorage.removeItem(SAVE_KEY); } catch { /* private mode */ }
  demo.cal = null; calDraw();
  const d = demo.active;
  if (d) { d.resetCalibration(); d.setAxes({ rudder: 'rz', leftBrake: 'x', rightBrake: 'y' }); d.resetSeen(); delete d.userData.findings; }
  $('calStep').innerHTML = 'Back to the default calibration. Press <b>Start</b> to calibrate.';
  log('calibration reset to the defaults'); redraw();
};
/** A saved calibration from an earlier visit, applied when pedals connect. */
function applySaved(d) {
  let saved = null;
  try { saved = JSON.parse(localStorage.getItem(SAVE_KEY) || 'null'); } catch { /* none */ }
  if (!saved) return;
  try { d.setAxes(saved.axes); d.setCalibration(saved.calibration); log('using the calibration saved in this browser (Reset to drop it)'); }
  catch (err) { log(`saved calibration ignored: ${err.message}`); }
}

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

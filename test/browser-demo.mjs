// Browser test for the demo page (headless Chromium via Playwright), against the pretend pedals.
//   python3 -m http.server 8765   (in another terminal)   then
//   NODE_PATH=<a node_modules with playwright> node test/browser-demo.mjs http://127.0.0.1:8765/ [shots-dir]
// Moves the pretend pedals with the page's own sliders and through the mock device, so every input goes through
// the library exactly like a real report would (mock HID device -> 3-byte report -> bit unpacking -> calibration
// -> events -> pictures and 3D). Checks the 3D model's rudder and nose wheel, the wheels picture, the calibration
// helper, Copy report, the Gamepad fallback, reconnecting, and that the page fits with no scrolling at 1440x760 and
// 1280x700 with nothing laid over the 3D view. Prints a pass/fail count and exits non-zero on any failure.
// require() honors NODE_PATH (ESM imports don't), so a shared Playwright install works.
import { createRequire } from 'node:module';
import { mkdirSync } from 'node:fs';
const { chromium } = createRequire(import.meta.url)('playwright');

const base = (process.argv[2] || 'http://127.0.0.1:8765/').replace(/\/?$/, '/');
const out = process.argv[3] || '.';
mkdirSync(out, { recursive: true });
let pass = 0, fail = 0;
const check = (name, ok, info = '') => { if (ok) pass++; else fail++; console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}${info ? '  ' + info : ''}`); };
const near = (a, b, tol) => typeof a === 'number' && Math.abs(a - b) <= tol;

const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const ctx = await browser.newContext({ viewport: { width: 1440, height: 760 } });
await ctx.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: new URL(base).origin });
const page = await ctx.newPage();
page.setDefaultTimeout(120000);
// stop the page's own render loop (SwiftShader on a busy host starves the test); checks draw frames on demand
await page.addInitScript(() => {
  const t = setInterval(() => { if (window.demo?.view3d) { clearInterval(t); window.demo.view3d.stop(); window.demo.view3d.start = () => {}; } }, 10);
});
const errors = [];
page.on('pageerror', (e) => errors.push(String(e)));
page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });

const ready = () => page.waitForFunction(() => window.demo && window.demo.view3d && window.demo.view3d.state);
const render = (n = 8) => page.evaluate((n) => { let s; for (let i = 0; i < n; i++) s = window.demo.view3d.render(0.12); return JSON.parse(JSON.stringify(s)); }, n);
const frame = () => page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
const setSlider = async (id, v) => { await page.$eval(id, (el, v) => { el.value = v; el.dispatchEvent(new Event('input', { bubbles: true })); }, v); await frame(); };
const vals = () => page.evaluate(() => ({ ...window.demo.active.values }));
async function layoutCheck(label) {
  const r = await page.evaluate(() => {
    const doc = document.documentElement, box = (id) => document.getElementById(id).getBoundingClientRect();
    const cols = [...document.querySelectorAll('.col-left, .col-right')].map((c) => c.scrollHeight - c.clientHeight);
    const v3 = box('plane3d');
    // anything drawn over the 3D canvas? sample points across it and ask what is on top
    const over = [];
    for (const fx of [0.1, 0.5, 0.9]) for (const fy of [0.1, 0.5, 0.9]) {
      const el = document.elementFromPoint(v3.left + v3.width * fx, v3.top + v3.height * fy);
      if (el && el.id !== 'plane3d') over.push(el.tagName + '#' + el.id);
    }
    return { sh: doc.scrollHeight, h: innerHeight, sw: doc.scrollWidth, w: innerWidth, cols, dockBottom: document.querySelector('.dock').getBoundingClientRect().bottom, calBottom: box('calCard').bottom, v3h: v3.height, v3w: v3.width, picH: box('pedalsPic').height, over };
  });
  check(`${label}: no page scrolling`, r.sh <= r.h && r.sw <= r.w, JSON.stringify({ sh: r.sh, h: r.h, sw: r.sw }));
  check(`${label}: columns don't overflow`, r.cols.every((x) => x <= 1), JSON.stringify(r.cols));
  check(`${label}: dock and calibration card end inside the window`, r.dockBottom <= r.h && r.calBottom <= r.h, `${r.dockBottom} ${r.calBottom}`);
  check(`${label}: 3D view and pedals picture are a useful size`, r.v3h >= 220 && r.v3w >= 400 && r.picH >= 150, `3D ${Math.round(r.v3w)}x${Math.round(r.v3h)}, pedals ${Math.round(r.picH)}`);
  check(`${label}: nothing laid over the 3D view`, r.over.length === 0, r.over.join(','));
}

// ---------------- pretend pedals via Try without hardware
await page.goto(base);
await ready();
check('3D view built (WebGL)', await page.evaluate(() => !!window.demo.view3d));
check('pretend sliders hidden before connecting', !(await page.isVisible('#pretend')));
await page.click('#tryMock');
await page.waitForFunction(() => window.demo.active);
await frame();
check('before anything moves: "Move a pedal to begin", no stale numbers', (await page.textContent('#raw')) === 'Move a pedal to begin.' && await page.evaluate(() => window.demo.active.raw === null));
await page.evaluate(() => window.demo.mock.devices[0].setRaw({ rz: 257 }));   // a first tiny movement
await page.evaluate(() => window.demo.mock.devices[0].setRaw({ rz: 256 }));
await page.waitForFunction(() => window.demo.active.raw);
check('pretend pedals connected through the library', await page.evaluate(() => window.demo.active.source === 'hid' && window.demo.active.info.vendorId === 0x06a3));
check('pretend sliders visible', await page.isVisible('#pretend'));
check('descriptor logged on connect', (await page.textContent('#log')).includes('bits 14-22: 1x9 bits, Rz (0x00010035), logical 0..511'));
let s = await render();
check('at rest: rudder and nose wheel centered, no dip', near(s.rudderDeg, 0, 0.01) && near(s.steerDeg, 0, 0.01) && near(s.dipDeg, 0, 0.01), JSON.stringify(s));
check('realistic by default (sim mode, no brake rings)', s.mode === 'sim' && s.rings.left === 0);
await page.screenshot({ path: `${out}/1440-rest.png` });
await layoutCheck('1440x760');

// full right rudder through the slider (spring back is on, but input without pointerup keeps it)
await setSlider('#sRudder', 100);
let v = await vals();
check('slider 100 -> rudder +1', v.rudder === 1, JSON.stringify(v));
check('raw report bytes shown', (await page.textContent('#raw')).includes('Rz 511'));
s = await render(12);
check('3D rudder swings right 25 degrees', near(s.rudderDeg, 25, 0.5), s.rudderDeg);
check('3D nose wheel steers right 25 degrees', near(s.steerDeg, 25, 0.5), s.steerDeg);
check('wheels picture: would turn right', (await page.textContent('#turnText')).includes('turn right'));
const arrowR = await page.evaluate(() => window.demo.arrow);
check('arrow curves right with right rudder', arrowR.headingDeg > 40 && arrowR.points.at(-1)[0] > arrowR.points[0][0] + 20, JSON.stringify(arrowR.points.at(-1)));
const yellowAt = ([x, y]) => page.evaluate(([x, y]) => { const d = document.getElementById('wheelsPic').getContext('2d').getImageData(Math.round(x), Math.round(y), 1, 1).data; return d[0] > 200 && d[1] > 160 && d[2] < 140; }, [x, y]);
check('arrow drawn along its curved path (yellow pixels at its middle)', await yellowAt(arrowR.points[12]));
await page.screenshot({ path: `${out}/1440-right-rudder.png` });

await setSlider('#sRudder', -50);
v = await vals();
check('slider -50 -> rudder about -0.5', near(v.rudder, -0.5, 0.01), v.rudder);
s = await render(12);
check('3D rudder and nose wheel follow to the left', near(s.rudderDeg, -12.5, 0.6) && near(s.steerDeg, -12.5, 0.6), JSON.stringify(s));
const arrowL = await page.evaluate(() => window.demo.arrow);
check('arrow curves left with left rudder (path changed)', arrowL.headingDeg < -15 && arrowL.points.at(-1)[0] < arrowL.points[0][0] - 8 && JSON.stringify(arrowL.points) !== JSON.stringify(arrowR.points), JSON.stringify(arrowL.points.at(-1)));
check('left arrow drawn along its path', await yellowAt(arrowL.points[18]));
await page.screenshot({ path: `${out}/1440-left-rudder.png` });

// spring back on pointer release
await page.$eval('#sRudder', (el) => el.dispatchEvent(new PointerEvent('pointerup', { bubbles: true })));
await frame();
check('spring back: rudder recenters on release', (await vals()).rudder === 0);

// brakes
await setSlider('#sLeft', 100);
v = await vals();
check('left toe -> leftBrake 1, right 0', v.leftBrake === 1 && v.rightBrake === 0, JSON.stringify(v));
s = await render(20);
check('braking dips the nose a little (about 0.6 deg with one brake)', near(s.dipDeg, -0.6, 0.1), s.dipDeg);
check('differential brake: would turn left', (await page.textContent('#turnText')).includes('turn left'));
check('arrow curves left with more left brake', await page.evaluate(() => window.demo.arrow.headingDeg < -40));
const wheelPx = await page.evaluate(() => [...document.getElementById('wheelsPic').getContext('2d').getImageData(74, 204, 1, 1).data]);
check('wheels picture: left main wheel red', wheelPx[0] > 200 && wheelPx[1] < 80, wheelPx.join(','));
await setSlider('#sRight', 100);
s = await render(20);
check('both brakes: nose dips about 1.2 deg, no turn', near(s.dipDeg, -1.2, 0.1) && (await page.textContent('#turnText')).includes('straight'), s.dipDeg);
const arrowStop = await page.evaluate(() => window.demo.arrow);
check('both brakes full: arrow straight and short', arrowStop.straight && arrowStop.length < 35 && arrowStop.points.at(-1)[0] === arrowStop.points[0][0], JSON.stringify(arrowStop.length));
await page.screenshot({ path: `${out}/1440-both-brakes.png` });
await page.check('#teaching');
s = await render(4);
check('teaching aids: demo mode and both brake rings glow', s.mode === 'demo' && s.rings.left > 0.9 && s.rings.right > 0.9, JSON.stringify(s.rings));
await setSlider('#sRudder', 100);
s = await render(12);
check('teaching aids swing the rudder further (demo mode)', s.rudderDeg > 30 && near(s.rudderRealDeg, 25, 0.5), `${s.rudderDeg} / ${s.rudderRealDeg}`);
await page.screenshot({ path: `${out}/1440-brakes-teaching.png` });
await page.uncheck('#teaching');
await setSlider('#sLeft', 0); await setSlider('#sRight', 0); await setSlider('#sRudder', 0);

// pedals picture: the right pedal's plate moves up (forward) at full right rudder
const plateTop = async () => page.evaluate(async () => {
  const { pedalPoint } = await import('./demo/pedals-picture.js');
  return pedalPoint('toe', 'right', window.demo.active.values)[1];
});
const y0 = await plateTop();
await setSlider('#sRudder', 100);
const y1 = await plateTop();
check('pedals picture: right pedal slides forward with right rudder', y1 < y0 - 40, `${y0} -> ${y1}`);
await setSlider('#sRudder', 0);

// settings: invert and swap go to the library
await page.check('#invRudder');
await page.evaluate(() => window.demo.mock.devices[0].setRaw({ rz: 511 })); await frame();
check('invert rudder: raw 511 reads -1', (await vals()).rudder === -1);
await page.uncheck('#invRudder');
await page.check('#swap');
await page.evaluate(() => window.demo.mock.devices[0].setRaw({ rz: 256, x: 127 })); await frame();
v = await vals();
check('swap brakes: X now drives the right brake', v.rightBrake === 1 && v.leftBrake === 0, JSON.stringify(v));
check('min/max table says which axis drives what', (await page.textContent('#seenRows')).includes('right brake'));
await page.uncheck('#swap');
await page.evaluate(() => window.demo.mock.devices[0].setRaw({ x: 0 })); await frame();
await page.$eval('#deadzone', (el) => { el.value = 10; el.dispatchEvent(new Event('input')); });
check('deadzone slider sets the library deadzone', await page.evaluate(() => window.demo.active.calibration.rudder.deadzone === 0.1));
await page.evaluate(() => window.demo.mock.devices[0].setRaw({ rz: 280 })); await frame();
check('inside the 10% deadzone the rudder reads 0', (await vals()).rudder === 0);

// automatic calibration: no Next button; the page moves the pretend pedals and each step advances by itself
await page.click('#calReset');
check('no Next button any more', (await page.$('#calNext')) === null);
await page.click('#calStart');
check('calibration step 1: one instruction, live bar, Back/Skip/Cancel', (await page.textContent('#calStep')).includes('Press the LEFT toe brake all the way down.')
  && await page.isVisible('#calBar') && await page.isVisible('#calSkip') && await page.isVisible('#calCancel') && !(await page.isVisible('#calStart')));
// read the live bar while step 1 is still showing: the step moves on by itself 0.5 s after the brake is held, and a
// screenshot of the heavier 3D scene can take longer than that
const calVal1 = await page.waitForFunction(() => {
  const t = document.getElementById('calVal').textContent;
  return window.demo.cal.auto.state.key === 'leftBrake' && window.demo.cal.auto.state.value > 100 && /\d+ \(0\.\.\d+\)/.test(t) && t;
}, null, { timeout: 30000 }).then((h) => h.jsonValue(), () => null);
check('live bar shows the min/max seen', !!calVal1, String(calVal1));
await page.screenshot({ path: `${out}/1440-calibration-step1.png` });
const steps = [];
await page.waitForFunction(() => window.demo.cal.auto.state.done, null, { timeout: 30000, polling: 50 }).catch(() => {});
steps.push(...(await page.evaluate(() => Object.keys(window.demo.cal.auto.captures))));
check('all five steps advanced on their own', steps.join(',') === 'leftBrake,rightBrake,rudderLeft,rudderRight,release', steps.join(','));
await frame();
const calText = await page.textContent('#calStep');
check('result: matches the defaults, Save shown', calText.includes('match the defaults') && await page.isVisible('#calSave') && await page.isVisible('#calResult'), calText.slice(0, 120));
const rowsText = await page.textContent('#calRows');
check('result table: default vs measured for the rudder and both brakes', /Rudder.*Rz 0 \/ 256 \/ 511.*Left brake.*Right brake/s.test(rowsText), rowsText);
await page.screenshot({ path: `${out}/1440-calibration-result.png` });
await layoutCheck('1440x760 with the calibration result');
await page.click('#calSave');
check('Save applies and remembers it', await page.evaluate(() => window.demo.active.axes.leftBrake === 'x' && !!localStorage.getItem('avioweave-rudder-pedals.calibration')));
// Back and Skip and Cancel
await page.click('#calStart');
await page.waitForFunction(() => window.demo.cal.auto.state.step === 1, null, { timeout: 15000, polling: 50 });
await page.click('#calBack');
check('Back returns to step 1', await page.evaluate(() => window.demo.cal.auto.state.step === 0));
await page.click('#calSkip');
check('Skip moves on', await page.evaluate(() => window.demo.cal.auto.state.step >= 1));
await page.click('#calCancel');
check('Cancel stops and changes nothing', (await page.textContent('#calStep')).includes('Cancelled') && !(await page.isVisible('#calBar')));
// no movement: the hint (timeout shortened for the test; the default is 10 s)
await page.waitForTimeout(700);
await page.evaluate(() => { window.demo.calOptions = { timeoutMs: 1200 }; window.demo.mock.devices[0].setRaw({ x: 0, y: 0, rz: 256 }); });
await page.uncheck('#springBack');
await page.evaluate(() => { document.getElementById('pretend').hidden = true; });   // stop the page moving the pretend pedals
await page.click('#calStart');
await page.waitForFunction(() => window.demo.cal.auto.state.hint, null, { timeout: 15000, polling: 100 });
check('no movement for the timeout: hint shown', (await page.textContent('#calStep')).includes('No movement seen. Is this the right device?'));
await page.screenshot({ path: `${out}/1440-calibration-no-movement.png` });
await page.click('#calCancel');
await page.evaluate(() => { document.getElementById('pretend').hidden = false; window.demo.calOptions = null; });
await page.check('#springBack');
await page.click('#calReset');
check('Reset drops the saved calibration', await page.evaluate(() => !localStorage.getItem('avioweave-rudder-pedals.calibration')));

// Copy report
await page.evaluate(() => { const m = window.demo.mock.devices[0]; m.setRaw({ rz: 0 }); m.setRaw({ rz: 511 }); m.setRaw({ rz: 256 }); });
await page.click('#copy');
await page.waitForFunction(() => window.demo.lastReport.length > 0);
const report = await page.evaluate(() => window.demo.lastReport);
let clip = '';
try { clip = await page.evaluate(() => navigator.clipboard.readText()); } catch { /* clipboard not readable here */ }
for (const want of [`AvioWeave Rudder Pedals ${await page.evaluate(() => window.demo.version)} report`, 'Browser: Mozilla', 'vendor 0x06a3 product 0x0763', 'bits 0-13: 2x7 bits, X (0x00010030), Y (0x00010031), logical 0..127', 'Rz 0..511 (of 0..511)', 'Last 20 reports']) {
  check(`Copy report has "${want}"`, report.includes(want));
}
check('Copy report reached the clipboard', clip === report || clip === '', clip ? 'read back' : 'clipboard not readable (skipped)');
check('Copy report never mentions a serial number', !/serial/i.test(report));

// 1280x700
await page.setViewportSize({ width: 1280, height: 700 });
await page.waitForTimeout(300);
await render(2);
await layoutCheck('1280x700');
await page.screenshot({ path: `${out}/1280-connected.png` });

// unplug and plug back in: reconnects with no click
await page.evaluate(() => window.demo.mock.devices[0].unplug());
await frame();
check('unplug -> no pedals', await page.evaluate(() => window.demo.active === null) && (await page.textContent('#status')).includes('No pedals'));
await page.evaluate(() => window.demo.mock.devices[0].plug());
await page.waitForFunction(() => window.demo.active && !window.demo.active.closed);
await page.evaluate(() => window.demo.mock.devices[0].setRaw({ rz: 511 })); await frame();
check('plug back in -> reconnected, values flow again', (await vals()).rudder === 1);

// ---------------- Gamepad fallback with the pretend pedals
await page.goto(base + '?mock=1');
await ready();
await page.click('#tryMock');
await page.waitForFunction(() => window.demo.active);
await page.click('#forgetAll');
await page.click('#useGamepad');
await page.evaluate(() => { window.demo.mock.devices[0].raw = { x: 0, y: 127, rz: 0 }; });
await page.waitForFunction(() => window.demo.active && window.demo.active.source === 'gamepad');
await page.waitForFunction(() => window.demo.active.values.rudder === -1);
v = await vals();
check('Gamepad path: values from axes 0/1/5', v.rudder === -1 && v.rightBrake === 1 && v.leftBrake === 0, JSON.stringify(v));
check('Gamepad path logged as not confirmed', (await page.textContent('#log')).includes('not confirmed'));

// ---------------- wrong devices: a yoke remembered from another demo on this site is never opened
await page.setViewportSize({ width: 1440, height: 760 });
await page.goto(base + '?mock=1&yoke=1');
await ready();
await page.waitForFunction(() => document.getElementById('log').textContent.includes('ignored'));
check('remembered yoke ignored at load, not opened', await page.evaluate(() => window.demo.mock.devices[1].counts.open === 0 && window.demo.active === null));
check('log explains it is left alone', (await page.textContent('#log')).includes('ignored "Pretend Yoke" (1234:5678): not the rudder pedals'));
check('no wrong-device banner for a remembered device', !(await page.isVisible('#wrongDevice')));
await page.click('#connect');
await page.waitForFunction(() => window.demo.active);
await page.evaluate(() => window.demo.mock.devices[0].setRaw({ rz: 257 }));
await page.waitForFunction(() => window.demo.active.raw);
check('Connect then opens only the pedals', await page.evaluate(() => window.demo.active.info.vendorId === 0x06a3 && window.demo.mock.devices[1].counts.open === 0));
await page.click('#forgetAll');
check('Forget leaves the yoke allowed (it belongs to another demo)', await page.evaluate(async () => (await window.demo.mock.hid.getDevices()).map((d) => d.productName).join() === 'Pretend Yoke'));
// opt-in other-pedals mode, and the user picks the yoke in the chooser
await page.goto(base + '?mock=1&yoke=1&other=1');
await ready();
await page.evaluate(() => { window.demo.mock.pickOnly = window.demo.mock.devices[1]; });
await page.click('#connect');
await page.waitForSelector('#wrongDevice:not([hidden])');
check('picked yoke: plain message with a Forget button', (await page.textContent('#wrongText')) === 'This is "Pretend Yoke", not the rudder pedals. Click Forget and pick the pedals.' && await page.isVisible('#wrongForget'));
check('picked yoke: never opened or decoded', await page.evaluate(() => window.demo.mock.devices[1].counts.open === 0 && window.demo.active === null) && (await page.textContent('#raw')) === 'no pedals connected');
await render(2);
await layoutCheck('1440x760 with the wrong-device message');
await page.screenshot({ path: `${out}/1440-wrong-device.png` });
await page.setViewportSize({ width: 1280, height: 700 });
await page.waitForTimeout(300);
await render(2);
await layoutCheck('1280x700 with the wrong-device message');
await page.screenshot({ path: `${out}/1280-wrong-device.png` });
await page.click('#wrongForget');
check('Forget drops the yoke and hides the message', !(await page.isVisible('#wrongDevice')) && await page.evaluate(async () => (await window.demo.mock.hid.getDevices()).length === 0));
await page.evaluate(() => { window.demo.mock.pickOnly = window.demo.mock.devices[0]; });
await page.click('#connect');
await page.waitForFunction(() => window.demo.active);
await page.evaluate(() => window.demo.mock.devices[0].setRaw({ rz: 257 }));
await page.waitForFunction(() => window.demo.active.raw);
check('then picking the pedals works', await page.evaluate(() => window.demo.active.info.vendorId === 0x06a3));
await page.setViewportSize({ width: 1440, height: 760 });

// ---------------- Connect button with ?mock=1, then flat mode, then phone width
await page.goto(base + '?mock=1');
await ready();
await page.click('#connect');
await page.waitForFunction(() => window.demo.active);
await page.evaluate(() => window.demo.mock.devices[0].setRaw({ rz: 257 }));
await page.waitForFunction(() => window.demo.active.raw);
check('?mock=1: Connect opens the pretend pedals', await page.evaluate(() => window.demo.active.info.productName.includes('pretend')));
await page.goto(base + '?flat=1');
await page.waitForTimeout(500);
check('?flat=1: no 3D, a note instead', await page.isVisible('.nogl') && !(await page.isVisible('#plane3d')));
await page.setViewportSize({ width: 390, height: 844 });
await page.goto(base);
await page.waitForTimeout(800);
check('phone width: no sideways scrolling', await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
await page.screenshot({ path: `${out}/phone.png`, fullPage: true });

check('no page errors', errors.length === 0, errors.join(' | '));
await browser.close();
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);

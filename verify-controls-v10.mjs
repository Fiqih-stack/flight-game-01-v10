// Harbour Run v10 — controls suite (15 checks). Real keyboard and
// mouse input only; state is read through window.__harbour.
// Run: node verify-controls-v10.mjs   (deadline 15 min)
import { spawn } from 'node:child_process';
import { dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from '/home/hatch/workspace/makefun/token-radar/shot/node_modules/playwright/index.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const PORT = 8082;
const DEADLINE = 15 * 60 * 1000;
const started = Date.now();
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const server = spawn('node', ['serve.ts', '--port', String(PORT)], { cwd: here, stdio: 'ignore' });
await sleep(1500);

const browser = await chromium.launch({
  executablePath: '/home/hatch/.cache/ms-playwright/chromium-1255/chrome-linux64/chrome',
  args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--no-sandbox'],
});
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
const errors = [];
page.on('pageerror', (e) => errors.push('page: ' + e.message));
page.on('console', (m) => { if (m.type() === 'error') errors.push('console: ' + m.text()); });

const results = [];
function check(name, ok, detail) {
  results.push({ name, ok, detail: detail ?? '' });
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? ' — ' + detail : ''}`);
}

const snap = () => page.evaluate(() => {
  const g = window.__harbour;
  if (!g) return null;
  const p = g.plane;
  return {
    state: g.state, time: g.time, score: g.score, sortie: g.sortieIndex,
    x: p.x, z: p.z, alt: p.alt, hdg: p.heading, spd: p.speed, vs: p.vs,
    pitch: p.pitch, bank: p.bank, thr: p.throttle, fuel: p.fuel,
    dmg: p.damage, airborne: p.airborne, onGround: p.onGround,
    stalled: p.stalled, rings: g.mission.ringsPassed,
    muted: g.audio.isMuted(), levels: g.audio.levels(),
  };
});
const key = (k, down) => down ? page.keyboard.down(k) : page.keyboard.up(k);
const hold = async (keys, ms) => {
  for (const k of keys) await key(k, true);
  await sleep(ms);
  for (const k of keys) await key(k, false);
};
const waitFor = async (fn, timeoutMs, pollMs = 500) => {
  const t0 = Date.now();
  while (Date.now() - t0 < timeoutMs) {
    const v = await fn();
    if (v) return v;
    await sleep(pollMs);
  }
  return null;
};

await page.goto(`http://localhost:${PORT}/`, { waitUntil: 'load' });
await page.waitForFunction(() => window.__harbour, null, { timeout: 30000 });
await sleep(1000);

// 1. Click-to-start: click the title canvas, then Enter.
let s = await snap();
check('click-to-start', s.state === 'title', `state=${s.state}`);
await page.mouse.click(640, 360);
await sleep(500);
s = await snap();
check('click starts briefing', s.state === 'briefing', `state=${s.state}`);
await page.keyboard.press('Enter');
await sleep(500);
s = await snap();
check('Enter starts flying', s.state === 'flying', `state=${s.state}`);

// 2. Takeoff: full throttle + pitch up, expect speed and climb.
await key('KeyW', true);
await key('ArrowUp', true);
const tookOff = await waitFor(async () => {
  const t = await snap();
  return t.spd >= 90 && t.alt > 150 ? t : null;
}, 60000);
await key('KeyW', false);
await key('ArrowUp', false);
check('takeoff', !!tookOff, tookOff ? `spd=${tookOff.spd.toFixed(0)} kt alt=${tookOff.alt.toFixed(0)} ft` : 'never reached 90 kt / 150 ft');

// 3-4. P pause freezes the game, and resumes. Snapshot the
// altitude AFTER the pause has taken effect — one frame can
// still run between the keypress and the state change, and that
// single frame of climb (about 5 ft) is not a pause failure.
await page.keyboard.press('KeyP');
await sleep(800);
s = await snap();
const altBefore = s.alt;
const fuelBefore = s.fuel;
await sleep(3000);
s = await snap();
check('P pause freezes', Math.abs(s.alt - altBefore) < 1 && Math.abs(s.fuel - fuelBefore) < 0.01,
  `alt ${altBefore.toFixed(0)}->${s.alt.toFixed(0)} fuel ${fuelBefore.toFixed(1)}->${s.fuel.toFixed(1)}`);
await page.keyboard.press('KeyP');
await sleep(2000);
s = await snap();
check('P resume', Math.abs(s.alt - altBefore) > 1 || Math.abs(s.fuel - fuelBefore) > 0.01,
  `alt=${s.alt.toFixed(0)} fuel=${s.fuel.toFixed(1)}`);

// 5-6. M mute: levels drop to 0, then come back.
await page.keyboard.press('KeyM');
await sleep(800);
s = await snap();
check('M mute on', s.muted === true && s.levels.engine === 0 && s.levels.wind === 0,
  `muted=${s.muted} engine=${s.levels.engine} wind=${s.levels.wind}`);
await page.keyboard.press('KeyM');
await sleep(800);
s = await snap();
check('M mute off', s.muted === false, `muted=${s.muted}`);

// 7. Mouse-drag steering: drag right, expect bank and a heading change.
s = await snap();
const hdgBefore = s.hdg;
await page.mouse.move(640, 360);
await page.mouse.down();
await page.mouse.move(1000, 360, { steps: 20 });
await sleep(4000);
s = await snap();
await page.mouse.up();
check('mouse-drag steering', Math.abs(s.bank) >= 20 && Math.abs(((s.hdg - hdgBefore + 540) % 360) - 180) > 5,
  `bank=${s.bank.toFixed(1)} hdg ${hdgBefore.toFixed(0)}->${s.hdg.toFixed(0)}`);

// 8-9. Stall: hold S until the throttle is gone, then pitch up.
await key('KeyS', true);
await waitFor(async () => (await snap()).thr <= 0.01, 30000);
await key('KeyS', false);
await key('ArrowUp', true);
const stalled = await waitFor(async () => {
  const t = await snap();
  return t.stalled ? t : null;
}, 60000);
await key('ArrowUp', false);
check('stall', !!stalled, stalled ? `spd=${stalled.spd.toFixed(0)} kt pitch=${stalled.pitch.toFixed(1)} vs=${stalled.vs.toFixed(0)} fpm` : 'never stalled');
if (stalled) {
  await key('ArrowDown', true);
  await key('KeyW', true);
  const recovered = await waitFor(async () => {
    const t = await snap();
    return !t.stalled && t.spd >= 65 ? t : null;
  }, 60000);
  await key('ArrowDown', false);
  await key('KeyW', false);
  check('stall recovery', !!recovered, recovered ? `spd=${recovered.spd.toFixed(0)} kt` : 'never recovered');
} else {
  check('stall recovery', false, 'skipped (no stall)');
}

// 10-12. Crash, then R restarts the same sortie, then fly again.
await key('ArrowDown', true);
await key('KeyW', true);
const crashed = await waitFor(async () => {
  const t = await snap();
  return t.state === 'crashed' ? t : null;
}, 90000);
await key('ArrowDown', false);
await key('KeyW', false);
check('crash', !!crashed, crashed ? `dmg=${crashed.dmg}` : 'never crashed');
if (crashed) {
  await page.keyboard.press('KeyR');
  await sleep(800);
  s = await snap();
  check('R restarts same sortie', s.state === 'briefing' && s.sortie === 0 && s.score === 0,
    `state=${s.state} sortie=${s.sortie} score=${s.score}`);
  await page.keyboard.press('Enter');
  await sleep(500);
  s = await snap();
  check('refly after restart', s.state === 'flying', `state=${s.state}`);
} else {
  check('R restarts same sortie', false, 'skipped (no crash)');
  check('refly after restart', false, 'skipped (no crash)');
}

// 13-14. Fuel empty: full throttle until the tank is dry.
// Hold pitch UP as well as W: the plane climbs clear of the
// terrain while the tank drains. Flying blindly east at low
// altitude (the old check) runs the plane into the far
// island's rising ground (~104 ft at x=3100) long before the
// tank is dry, so the fuel "never empties" because the plane
// crashed first (the 15/16 re-run, 27 Nov 04:39). Climbing
// keeps it above every island; the check still verifies the
// same thing (fuel 0 + throttle cut to a dead-stick glide).
// Budget 2400 polls x 500 ms (20 min wall) — the heavy scene
// runs game time at ~0.145x wall on this VM (measured by a
// fuel probe, 27 Nov 03:59: 0.107%/wall-s at full throttle =
// 0.74%/game-s, the correct burn rate), so emptying a full
// tank needs ~935 s wall.
await key('KeyW', true);
await key('ArrowUp', true);
let fuelEmpty = null;
for (let i = 0; i < 2400; i++) {
  s = await snap();
  if (s.fuel <= 0 && s.thr <= 0.05) { fuelEmpty = s; break; }
  await sleep(500);
}
await key('KeyW', false);
await key('ArrowUp', false);
check('fuel-empty dead-stick', !!fuelEmpty, fuelEmpty ? `fuel=${fuelEmpty.fuel.toFixed(1)} thr=${fuelEmpty.thr.toFixed(2)} spd=${fuelEmpty.spd.toFixed(0)} kt alt=${fuelEmpty.alt.toFixed(0)} ft` : 'fuel never emptied in budget');

// 15. Zero console/page errors across the whole suite.
check('zero console/page errors', errors.length === 0, errors.length ? errors.slice(0, 3).join(' | ') : '');

const passed = results.filter((r) => r.ok).length;
console.log(`\n${passed}/${results.length} passed in ${((Date.now() - started) / 1000).toFixed(0)} s`);
await browser.close();
server.kill();
process.exit(passed === results.length ? 0 : 1);

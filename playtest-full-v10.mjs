// Harbour Run v10 — full campaign playtest. A Playwright
// autopilot flies the whole campaign with REAL keyboard input
// (title -> DONE, all 15 rings, all 3 landings) and fails the run
// on any console error. If the autopilot fails, the GAME is fixed,
// not the test — unless the failure is provably the pilot's own
// technique. Run: node playtest-full-v10.mjs   (deadline 30 min)
import { spawn } from 'node:child_process';
import { dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from '/home/hatch/workspace/makefun/token-radar/shot/node_modules/playwright/index.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const PORT = 8083;
const DEADLINE = 45 * 60 * 1000; // 45 min: the full campaign takes
// ~35-40 min wall under SwiftShader (the slower 1.5/s pitch chase
// and the gentle final descent make each sortie longer than v9's
// 23.5 min). The game itself is untimed — fuel is the limit —
// so this is only the test's patience, not a game rule.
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

const snap = () => page.evaluate(() => {
  const g = window.__harbour;
  if (!g) return null;
  const p = g.plane;
  const m = g.mission;
  const next = m.rings[m.ringsPassed];
  return {
    state: g.state, time: g.time, score: g.score, sortie: g.sortieIndex,
    ringsPassed: m.ringsPassed, ringCount: m.rings.length,
    next: next ? { x: next.x, z: next.z, alt: next.alt } : null,
    to: { cx: m.to.cx, cz: m.to.cz, heading: m.to.heading, length: m.to.length, thresholdAlt: m.to.thresholdAlt, name: m.to.name },
    wind: m.def.wind,
    x: p.x, z: p.z, alt: p.alt, hdg: p.heading, spd: p.speed, vs: p.vs,
    pitch: p.pitch, bank: p.bank, thr: p.throttle, fuel: p.fuel, dmg: p.damage,
    airborne: p.airborne, onGround: p.onGround, stalled: p.stalled,
    landedBonus: m.landedBonus, crashReason: g.crashReason,
  };
});

// Key-state manager: only press/release on change.
const KEYMAP = { up: 'ArrowUp', down: 'ArrowDown', left: 'ArrowLeft', right: 'ArrowRight', w: 'KeyW', s: 'KeyS', space: 'Space' };
const held = {};
async function setKeys(wanted) {
  for (const [name, code] of Object.entries(KEYMAP)) {
    const want = !!wanted[name];
    if (want && !held[name]) { await page.keyboard.down(code); held[name] = true; }
    if (!want && held[name]) { await page.keyboard.up(code); held[name] = false; }
  }
}
async function releaseAll() {
  await setKeys({});
}

function norm180(a) {
  return ((a + 540) % 360) - 180;
}

// The pilot: one decision per poll (~300 ms wall, ~0.08 game-s).
let pulse = 0;
let onFinal = false; // latched per sortie once the plane reaches the fix
async function fly(s) {
  pulse++;
  const keys = {};
  let tx;
  let tz;
  let targetAlt;
  let speedTarget = 120;

  if (s.next) {
    // Ring leg: aim at a fixed intercept point 350 m beyond the
    // ring, so the plane threads the hoop on its way there.
    const dx = s.next.x - s.x;
    const dz = s.next.z - s.z;
    const d = Math.hypot(dx, dz) || 1;
    tx = s.next.x + (dx / d) * 350;
    tz = s.next.z + (dz / d) * 350;
    targetAlt = s.next.alt;
    const ringDist = Math.hypot(dx, dz);
    if (ringDist < 400) speedTarget = 85;
  } else {
    // Approach / final. The fix is 700 m before the threshold
    // on the extended centreline, at 420 ft. BUT the last ring
    // sits ~2200 m WEST of the fix (it is gateDist before the
    // destination runway CENTRE, along the course — not on the
    // extended centreline), so the plane reaches the fix by
    // flying EAST past the threshold's longitude. A distThr
    // switch fires while it is still en route and flip-flops
    // between approach and final forever (diag run: the plane
    // circled the runway at 230-430 ft for 7 minutes, turning
    // back to the fix every time distThr passed 700). So the
    // mode is a LATCH on distance to the FIX, not on distThr:
    // approach until within 150 m of the fix, then final for
    // the rest of the sortie.
    const hdgRad = (s.to.heading * Math.PI) / 180;
    const ax = Math.sin(hdgRad);
    const az = Math.cos(hdgRad);
    const thrX = s.to.cx - ax * (s.to.length / 2);
    const thrZ = s.to.cz - az * (s.to.length / 2);
    const fixX = thrX - ax * 700;
    const fixZ = thrZ - az * 700;
    const distFix = Math.hypot(fixX - s.x, fixZ - s.z);
    if (!onFinal && distFix < 150) onFinal = true;
    // Signed along-track distance from the threshold: positive
    // before it, negative once past it (over the runway). It is
    // (threshold - position) dotted with the approach direction.
    const along = (thrX - s.x) * ax + (thrZ - s.z) * az;
    const thrAltFt = s.to.thresholdAlt / 0.3048;
    if (!onFinal) {
      tx = fixX;
      // Crab into the crosswind: the steady south-to-north wind
      // pushes the plane north (+Z) at wind*0.514444*0.35 m/s,
      // so aim south of the fix by the drift over the remaining
      // distance (wind*0.35*distFix/speed, capped at 60 m) and
      // let the wind carry the plane onto it. Without the crab
      // the plane arrives north of the fix and the turn starts
      // off-centreline.
      const crabA = Math.min(60, (s.wind * 0.35 * distFix) / Math.max(30, s.spd));
      tz = fixZ - crabA;
      // The fix is flown at 250 ft, just above the 3-degree
      // slope (232 ft at the fix): the plane joins the slope
      // gently instead of plunging 190 ft onto it from 420 ft
      // (runs 10-12: it arrived too high, too fast, and could
      // not slow down before the runway ended).
      targetAlt = 250;
      speedTarget = 95;
    } else {
      // Final: aim at the centreline point 300 m ahead, crabbed
      // south into the wind by the drift over the remaining
      // distance to the threshold (wind*0.35*along/speed, capped
      // at 60 m). Run 16: sortie 2 (14 kt crosswind) touched
      // down 36 m north of the centreline — outside the 23 m
      // half-width — because the wind carried it off the line.
      const crab = Math.min(60, (s.wind * 0.35 * Math.max(0, along)) / Math.max(30, s.spd));
      tx = s.x + ax * 300;
      tz = s.to.cz - crab;
      const hdgErr = Math.abs(norm180(s.to.heading - s.hdg));
      if (hdgErr > 45) {
        // Still reversing course at the fix (the plane arrives
        // heading east and must turn ~180 degrees): hold the
        // fix altitude, do not descend into the island/sea while
        // turning.
        targetAlt = 250;
        speedTarget = 95;
      } else if (along > -300) {
        // 3-degree glide slope, CONTINUED 300 m past the
        // threshold (the target goes below ground level there):
        // the plane must keep descending onto the runway, never
        // level off. A level-off past the threshold floats it
        // down the whole strip and off the far end (run 8: it
        // flew 3400 m past the runway and touched down on the
        // home island).
        targetAlt = thrAltFt + 0.172 * along;
        speedTarget = 90;
      } else {
        // Well past the threshold (should have landed by now):
        // settle onto the runway — hold 2 ft over the strip.
        targetAlt = thrAltFt + 2;
        speedTarget = 80;
      }
      // Short-final power bleed: throttle toward 0.28 inside 600 m
      // along-track of the threshold.
      if (along < 600 && along > -100) {
        if (s.thr > 0.30) keys.s = true;
        else if (s.thr < 0.26) keys.w = true;
        speedTarget = 85;
      }
      // Flare: a safety net only, within 250 m before the
      // threshold and 800 m past it (the whole strip), and below
      // 100 ft over it, so it can catch a fast sink anywhere the
      // plane might touch down. It ONLY arrests a sink at the
      // crash boundary (vs < -850 fpm) — it must NOT fight the
      // normal final descent (~-770 fpm at 50% pitch duty), or
      // it locks the plane into a limit cycle that oscillates
      // around 150 ft and never lands (probe 3, 27 Nov 01:11:
      // the -600 fpm arrest fought every pitch-oscillation
      // spike). There is no settle phase: the glide slope
      // itself descends the plane onto the runway.
      // Throttle is speed-based: cut power above 85 kt, add
      // below 70 kt.
      if (along < 250 && along > -800 && s.alt < thrAltFt + 100) {
        if (s.vs < -850) keys.up = true;
        if (s.spd > 85) { keys.s = true; keys.w = false; }
        else if (s.spd < 70) { keys.w = true; keys.s = false; }
        speedTarget = 80;
      }
    }
  }

  // Heading: bank toward the target, deadband 3 degrees.
  const desired = (Math.atan2(tx - s.x, tz - s.z) * 180) / Math.PI;
  const err = norm180(desired - s.hdg);
  if (err > 3) keys.right = true;
  else if (err < -3) keys.left = true;

  // Altitude: pulsed pitch keys around the target.
  if (keys.up === undefined && keys.down === undefined) {
    if (onFinal) {
      // On final there is NO deadband above the target: the plane
      // must keep descending onto the runway. A +/-15 ft deadband
      // let it level off 8 ft over the strip and fly the whole
      // runway without touching down (diag run 2: level at
      // 122 ft for 300+ m past the threshold, 8 ft over the
      // 113.5 ft touchdown altitude, inside the deadband).
      if (s.alt > targetAlt) keys.down = true;
      else if (s.alt < targetAlt - 10) keys.up = true;
    } else {
      if (s.alt < targetAlt - 15) keys.up = true;
      else if (s.alt > targetAlt + 15) keys.down = true;
    }
  }

  // Speed: throttle toward the target (unless the flare or the
  // bleed already set a throttle key).
  if (keys.w === undefined && keys.s === undefined) {
    if (s.spd < speedTarget - 3) keys.w = true;
    else if (s.spd > speedTarget + 3) keys.s = true;
  }

  // Airbrake when far too fast for the target.
  if (s.spd > speedTarget + 25) keys.space = true;

  // On final, the pitch-DOWN duty cycle is proportional to how
  // far above the glide target the plane is: full authority when
  // far above (to join the slope), gentle when close (for a
  // soft touchdown). Near the ground the duty is capped at
  // one-in-three polls (downDuty 3): with pitchMax 12 that
  // holds about -3 degrees, ~-440 fpm — a soft final descent
  // well under the 900 fpm crash limit. The cap starts 200 ft
  // over the threshold (not 100): a full-authority plunge
  // from above leaves the pitch at -12 degrees, and it does
  // not decay back to -3 before the ground (run 15: sank
  // 990 fpm even on the gentle duty, because the pitch was
  // still recovering from the join). The whole final descent
  // from the 250 ft fix is now on the gentle duty, so the
  // pitch settles long before the runway. Pitch-UP is never
  // pulsed: the flare/altitude climb needs full authority to
  // arrest a sink. The ring legs keep full authority (proven).
  if (!s.next && keys.down) {
    let downDuty = 3; // 1 in 3 polls (~-440 fpm at pitchMax 12)
    if (s.alt > targetAlt + 100) downDuty = 1; // every poll (full)
    // Below 200 ft over the threshold, never descend faster
    // than the one-in-three duty. The threshold altitude is
    // in the snapshot (metres).
    if (s.alt < s.to.thresholdAlt / 0.3048 + 200) downDuty = 3;
    if (pulse % downDuty !== 0) delete keys.down;
  }

  await setKeys(keys);
}

await page.goto(`http://localhost:${PORT}/`, { waitUntil: 'load' });
await page.waitForFunction(() => window.__harbour, null, { timeout: 30000 });
await sleep(1000);

let lastSortie = -1;
let lastRings = -1;
let result = 'TIMEOUT';
while (Date.now() - started < DEADLINE) {
  const s = await snap();
  if (!s) { await sleep(300); continue; }
  if (s.state !== 'flying') onFinal = false; // new sortie / landed / crashed
  if (s.sortie !== lastSortie) {
    console.log(`[${((Date.now() - started) / 1000).toFixed(0)}s] sortie ${s.sortie + 1} starts, state=${s.state}, score=${s.score}`);
    lastSortie = s.sortie;
    lastRings = -1;
  }
  if (s.ringsPassed !== lastRings && s.state === 'flying') {
    console.log(`[${((Date.now() - started) / 1000).toFixed(0)}s] ring ${s.ringsPassed}/${s.ringCount} passed, score=${s.score}, fuel=${s.fuel.toFixed(0)}%`);
    lastRings = s.ringsPassed;
  }
  if (s.state === 'title' || s.state === 'briefing') {
    await releaseAll();
    await page.keyboard.press('Enter');
    await sleep(400);
    continue;
  }
  if (s.state === 'landed') {
    console.log(`[${((Date.now() - started) / 1000).toFixed(0)}s] LANDED sortie ${s.sortie + 1}: bonus +${s.landedBonus}, score=${s.score}, fuel=${s.fuel.toFixed(0)}%`);
    await releaseAll();
    await page.keyboard.press('Enter');
    await sleep(400);
    continue;
  }
  if (s.state === 'crashed') {
    result = 'CRASHED';
    console.log(`[${((Date.now() - started) / 1000).toFixed(0)}s] CRASHED in sortie ${s.sortie + 1} at (${s.x.toFixed(0)}, ${s.z.toFixed(0)}) alt=${s.alt.toFixed(0)} ft spd=${s.spd.toFixed(0)} kt dmg=${s.dmg} — ${s.crashReason}`);
    break;
  }
  if (s.state === 'done') {
    result = 'DONE';
    console.log(`[${((Date.now() - started) / 1000).toFixed(0)}s] DONE — total score ${s.score}`);
    break;
  }
  if (s.state === 'flying') {
    await fly(s);
  }
  await sleep(300);
}

await releaseAll();
const final = await snap();
console.log(`result=${result} errors=${errors.length}${errors.length ? ' — ' + errors.slice(0, 3).join(' | ') : ''}`);
if (final) console.log(`final: state=${final.state} score=${final.score} sortie=${final.sortie + 1} rings=${final.ringsPassed}/${final.ringCount}`);
await browser.close();
server.kill();
process.exit(result === 'DONE' && errors.length === 0 ? 0 : 1);

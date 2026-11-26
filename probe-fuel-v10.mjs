// Quick probe: confirm fuel actually burns at full throttle.
// The controls suite's fuel-empty check failed ("fuel never
// emptied in budget") after the whole suite took 2.5x longer
// (1359 s vs 543 s) — the game time scale may have dropped, so
// the 1400-poll budget may simply be too short. This probe holds
// W for 90 s wall and logs fuel, to prove the burn rate is fine
// and only the budget is short. Dev only, does not ship.
import { chromium } from '/home/hatch/workspace/makefun/token-radar/shot/node_modules/playwright/index.mjs';
import { spawn } from 'node:child_process';

const PORT = 8085;
const serve = spawn('node', ['serve.ts', '--port', String(PORT)], { cwd: process.cwd(), stdio: 'ignore' });
await new Promise(r => setTimeout(r, 1500));
const browser = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
await page.goto(`http://localhost:${PORT}/?seed=1`);
await page.waitForFunction(() => window.__harbour, null, { timeout: 30000 });
const snap = () => page.evaluate(() => {
  const g = window.__harbour; if (!g) return null;
  const p = g.plane;
  return { state: g.state, fuel: p.fuel, thr: p.throttle, alt: p.alt, spd: p.speed };
});
await page.mouse.click(640, 360);
await new Promise(r => setTimeout(r, 500));
await page.keyboard.press('Enter');
await new Promise(r => setTimeout(r, 1000));
await page.keyboard.down('KeyW');
const t0 = Date.now();
for (let i = 0; i < 10; i++) {
  await new Promise(r => setTimeout(r, 9000));
  const s = await snap();
  console.log(`[${((Date.now() - t0) / 1000).toFixed(0)}s wall] state=${s?.state} fuel=${s?.fuel?.toFixed(1)} thr=${s?.thr?.toFixed(2)} alt=${s?.alt?.toFixed(0)} spd=${s?.spd?.toFixed(0)}`);
}
await page.keyboard.up('KeyW');
await browser.close();
serve.kill();
console.log('probe done');

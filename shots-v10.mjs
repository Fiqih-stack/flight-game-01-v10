// Harbour Run v10 — screenshot runner. Serves game/ on :8081,
// loads the four staged shots at 1280x720, waits for __shotReady
// (3 frames), saves JPEGs to screenshots/. Run: node shots-v10.mjs
import { spawn } from 'node:child_process';
import { writeFileSync, existsSync, mkdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from '/home/hatch/workspace/makefun/token-radar/shot/node_modules/playwright/index.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const PORT = 8081;
const SHOTS = ['cover', 'rings', 'landing', 'title'];

const server = spawn('node', ['serve.ts', '--port', String(PORT)], { cwd: here, stdio: 'ignore' });
await new Promise((r) => setTimeout(r, 1500));

const browser = await chromium.launch({
  executablePath: '/home/hatch/.cache/ms-playwright/chromium-1255/chrome-linux64/chrome',
  args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--no-sandbox'],
});
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
page.on('pageerror', (e) => console.log('PAGE ERROR:', e.message));
page.on('console', (m) => { if (m.type() === 'error') console.log('CONSOLE ERROR:', m.text()); });

mkdirSync(join(here, 'screenshots'), { recursive: true });
let n = 0;
for (const shot of SHOTS) {
  n++;
  await page.goto(`http://localhost:${PORT}/?shot=${shot}&seed=1`, { waitUntil: 'load' });
  try {
    await page.waitForFunction(() => window.__shotReady, null, { timeout: 60000 });
  } catch {
    console.log(`shot ${shot}: __shotReady never fired`);
    continue;
  }
  await new Promise((r) => setTimeout(r, 1500));
  const buf = await page.screenshot({ type: 'jpeg', quality: 88 });
  const name = `${n}-${shot}.jpg`;
  writeFileSync(join(here, 'screenshots', name), buf);
  console.log(`${name}: ${(buf.length / 1024).toFixed(1)} KiB`);
}
await browser.close();
server.kill();
console.log('done');

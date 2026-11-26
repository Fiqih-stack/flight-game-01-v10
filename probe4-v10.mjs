// Probe 4: render manually, then read the WebGL pixels directly
// in the page (no Playwright screenshot involved) to decide whether
// the plane rasterizes at all.
import { spawn } from 'node:child_process';
import { chromium } from '/home/hatch/workspace/makefun/token-radar/shot/node_modules/playwright/index.mjs';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const server = spawn('node', ['serve.ts', '--port', '8084'], { cwd: '/home/hatch/workspace/makefun/flight-game-01-v10', stdio: 'ignore' });
await sleep(1500);
const browser = await chromium.launch({ executablePath: '/home/hatch/.cache/ms-playwright/chromium-1255/chrome-linux64/chrome', args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--no-sandbox'] });
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
page.on('pageerror', (e) => console.log('PAGE ERROR:', e.message));
await page.goto('http://localhost:8084/?shot=title&seed=1', { waitUntil: 'load' });
await page.waitForFunction(() => window.__shotReady, null, { timeout: 60000 });
await sleep(500);
const result = await page.evaluate(() => {
  // Pin the camera 12 m from the plane, looking straight at it,
  // render once, and immediately copy the buffer into a 2D canvas
  // (same JS task, so the drawing buffer is still valid).
  const cam = window.__camera;
  cam.position.set(138, 30, 68);
  cam.lookAt(new THREE.Vector3(150, 27, 60));
  window.__renderer.render(window.__scene, cam);
  const src = document.getElementById('game');
  const c2 = document.createElement('canvas');
  c2.width = src.width;
  c2.height = src.height;
  const ctx = c2.getContext('2d');
  ctx.drawImage(src, 0, 0);
  const data = ctx.getImageData(0, 0, c2.width, c2.height).data;
  // Count blue pixels (the plane is blue #2f7fe0) in the centre
  // band where the plane must be.
  let blue = 0;
  let total = 0;
  let sample = [];
  for (let y = 200; y < 520; y += 4) {
    for (let x = 300; x < 980; x += 4) {
      const i = (y * c2.width + x) * 4;
      const r = data[i];
      const g = data[i + 1];
      const b = data[i + 2];
      total++;
      if (b > 120 && b > r + 40 && g > 80) blue++;
      if (sample.length < 5 && b > 120 && b > r + 40) sample.push([x, y, r, g, b]);
    }
  }
  // Also sample the centre pixel and a few around it.
  const centre = [];
  for (const [x, y] of [[640, 360], [640, 300], [640, 420], [500, 360], [780, 360]]) {
    const i = (y * c2.width + x) * 4;
    centre.push([x, y, data[i], data[i + 1], data[i + 2]]);
  }
  return { blue, total, sample, centre };
});
console.log(JSON.stringify(result, null, 1));
await browser.close();
server.kill();

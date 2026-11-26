// Probe 8: manual render from the close-up camera, then dump the
// FULL frame as a PNG (via readPixels + 2D canvas) and save it.
import { spawn } from 'node:child_process';
import { writeFileSync } from 'node:fs';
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
const dataUrl = await page.evaluate(() => {
  const box = new THREE.Mesh(
    new THREE.BoxGeometry(6, 6, 6),
    new THREE.MeshBasicMaterial({ color: 0xff0000 }),
  );
  box.position.set(150, 27, 60);
  window.__scene.add(box);
  const cam = window.__camera;
  cam.position.set(138, 30, 68);
  cam.lookAt(new THREE.Vector3(150, 27, 60));
  const r = window.__renderer;
  r.render(window.__scene, cam);
  const gl = r.getContext();
  const w = 1280, h = 720;
  const px = new Uint8Array(w * h * 4);
  gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, px);
  // Flip vertically into a 2D canvas and export.
  const c2 = document.createElement('canvas');
  c2.width = w; c2.height = h;
  const ctx = c2.getContext('2d');
  const img = ctx.createImageData(w, h);
  for (let y = 0; y < h; y++) {
    const srcRow = (h - 1 - y) * w * 4;
    const dstRow = y * w * 4;
    img.data.set(px.subarray(srcRow, srcRow + w * 4), dstRow);
  }
  ctx.putImageData(img, 0, 0);
  return c2.toDataURL('image/png');
});
writeFileSync('/tmp/probe8-manual.png', Buffer.from(dataUrl.split(',')[1], 'base64'));
console.log('saved /tmp/probe8-manual.png');
await browser.close();
server.kill();

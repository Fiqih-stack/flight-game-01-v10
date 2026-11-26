// Probe 7: read the WebGL buffer directly with gl.readPixels
// right after the manual render — no drawImage involved.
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
  // Read the centre 200x200 region straight from the GL buffer.
  const gl = r.getContext();
  const w = 1280, h = 720;
  const px = new Uint8Array(200 * 200 * 4);
  // GL origin is bottom-left; centre region: x 540-740, y (720-460)-(720-260).
  gl.readPixels(540, 260, 200, 200, gl.RGBA, gl.UNSIGNED_BYTE, px);
  let red = 0, blue = 0, tan = 0;
  let redSample = null;
  for (let i = 0; i < px.length; i += 4) {
    const rr = px[i], g = px[i + 1], b = px[i + 2];
    if (rr > 180 && g < 90 && b < 90) { red++; if (!redSample) redSample = [rr, g, b]; }
    if (b > 120 && b > rr + 40 && g > 60) blue++;
    if (rr > 200 && g > 170 && b > 120 && b < 200) tan++;
  }
  // Centre pixel itself (GL coords: x 640, y 360 from top = 360 from bottom).
  const c = new Uint8Array(4);
  gl.readPixels(640, 360, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, c);
  return { red, blue, tan, redSample, centrePixel: Array.from(c), calls: r.info.render.calls };
});
console.log(JSON.stringify(result, null, 1));
await browser.close();
server.kill();

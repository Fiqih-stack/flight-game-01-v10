// Probe 5: manual render from 12 m, red box at the plane, read
// EVERY pixel — count blue (plane) and red (box) and where they are.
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
  // Red box at the plane, 6 m, basic material — the simplest mesh.
  const box = new THREE.Mesh(
    new THREE.BoxGeometry(6, 6, 6),
    new THREE.MeshBasicMaterial({ color: 0xff0000 }),
  );
  box.position.set(150, 27, 60);
  window.__scene.add(box);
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
  let blue = 0, red = 0, green = 0, tan = 0;
  let blueBox = null, redBox = null;
  for (let y = 0; y < c2.height; y += 2) {
    for (let x = 0; x < c2.width; x += 2) {
      const i = (y * c2.width + x) * 4;
      const r = data[i], g = data[i + 1], b = data[i + 2];
      if (b > 120 && b > r + 40 && g > 60) {
        blue++;
        if (!blueBox) blueBox = [x, y, x, y]; else { blueBox[0] = Math.min(blueBox[0], x); blueBox[1] = Math.min(blueBox[1], y); blueBox[2] = Math.max(blueBox[2], x); blueBox[3] = Math.max(blueBox[3], y); }
      }
      if (r > 180 && g < 90 && b < 90) {
        red++;
        if (!redBox) redBox = [x, y, x, y]; else { redBox[0] = Math.min(redBox[0], x); redBox[1] = Math.min(redBox[1], y); redBox[2] = Math.max(redBox[2], x); redBox[3] = Math.max(redBox[3], y); }
      }
      if (g > 90 && g > r + 20 && b < 120) green++;
      if (r > 200 && g > 170 && b > 120 && b < 200) tan++;
    }
  }
  // What does the plane group look like right now?
  const pg = window.__planeGroup;
  return {
    blue, red, green, tan, blueBox, redBox,
    total: (c2.width / 2) * (c2.height / 2),
    groupPos: [pg.position.x, pg.position.y, pg.position.z],
    groupRot: [pg.rotation.x, pg.rotation.y, pg.rotation.z],
    camPos: cam.position.toArray(),
  };
});
console.log(JSON.stringify(result, null, 1));
await browser.close();
server.kill();

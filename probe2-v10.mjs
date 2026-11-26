// Probe 2: inspect the plane's children and drop a red test box
// at the plane's position to see whether ANY mesh renders there.
import { spawn } from 'node:child_process';
import { dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from '/home/hatch/workspace/makefun/token-radar/shot/node_modules/playwright/index.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const PORT = 8084;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const server = spawn('node', ['serve.ts', '--port', String(PORT)], { cwd: here, stdio: 'ignore' });
await sleep(1500);
const browser = await chromium.launch({
  executablePath: '/home/hatch/.cache/ms-playwright/chromium-1255/chrome-linux64/chrome',
  args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--no-sandbox'],
});
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
page.on('pageerror', (e) => console.log('PAGE ERROR:', e.message));
await page.goto(`http://localhost:${PORT}/?shot=title&seed=1`, { waitUntil: 'load' });
await page.waitForFunction(() => window.__shotReady, null, { timeout: 60000 });
await sleep(500);
const info = await page.evaluate(() => {
  const pg = window.__planeGroup;
  const out = [];
  pg.traverse((o) => {
    if (o.isMesh) {
      const g = o.geometry;
      out.push({
        type: g.type,
        pos: g.attributes.position ? g.attributes.position.count : 0,
        visible: o.visible,
        mat: o.material.type,
        opacity: o.material.opacity,
        transparent: o.material.transparent,
        color: o.material.color ? o.material.color.getHexString() : null,
        map: !!o.material.map,
      });
    }
  });
  // Red test box, 6 m on a side, right at the plane's position.
  const box = new THREE.Mesh(
    new THREE.BoxGeometry(6, 6, 6),
    new THREE.MeshBasicMaterial({ color: 0xff0000 }),
  );
  box.position.set(150, 27, 60);
  window.__scene.add(box);
  return out;
});
console.log(JSON.stringify(info, null, 1));
await page.evaluate(() => {
  window.__camOverride = { pos: [138, 30, 68], look: [150, 27, 60] };
});
await sleep(800);
await page.screenshot({ path: '/tmp/probe-box-v10.jpg', type: 'jpeg', quality: 88 });
console.log('box shot saved');
await browser.close();
server.kill();

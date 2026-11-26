// One-off probe: why is the plane not visible in the shots?
// Loads the title staging and inspects the scene graph.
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
await sleep(1000);
const info = await page.evaluate(() => {
  const g = window.__harbour;
  const pg = window.__planeGroup;
  const cam = window.__camera;
  const scene = window.__scene;
  let meshes = 0;
  let visibleMeshes = 0;
  scene.traverse((o) => { if (o.isMesh) { meshes++; if (o.visible) visibleMeshes++; } });
  return {
    planeState: { x: g.plane.x, z: g.plane.z, alt: g.plane.alt, hdg: g.plane.heading },
    groupPos: pg ? { x: pg.position.x, y: pg.position.y, z: pg.position.z } : null,
    groupChildren: pg ? pg.children.length : null,
    groupVisible: pg ? pg.visible : null,
    camPos: cam ? { x: cam.position.x, y: cam.position.y, z: cam.position.z } : null,
    sceneChildren: scene.children.length,
    meshes, visibleMeshes,
    firstChildTypes: scene.children.slice(0, 12).map((c) => c.type + (c.isMesh ? ':' + (c.geometry?.type || '') : '')),
  };
});
console.log(JSON.stringify(info, null, 2));
// Pull the camera back and up to see the whole scene from outside,
// then in close on the plane itself.
await page.evaluate(() => {
  window.__camOverride = { pos: [150, 600, 900], look: [150, 0, 60] };
});
await sleep(800);
await page.screenshot({ path: '/tmp/probe-overview-v10.jpg', type: 'jpeg', quality: 88 });
console.log('overview saved');
await page.evaluate(() => {
  window.__camOverride = { pos: [138, 30, 68], look: [150, 27, 60] };
});
await sleep(800);
await page.screenshot({ path: '/tmp/probe-plane-v10.jpg', type: 'jpeg', quality: 88 });
console.log('plane close-up saved');
await browser.close();
server.kill();

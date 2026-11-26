// Probe 6: is the manual render drawing __scene at all? Check
// renderer.info after the render, and whether the box is really
// a child of __scene.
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
  const inScene = window.__scene.children.includes(box);
  const parentOk = box.parent === window.__scene;
  const planeInScene = window.__scene.children.includes(window.__planeGroup);
  const cam = window.__camera;
  cam.position.set(138, 30, 68);
  cam.lookAt(new THREE.Vector3(150, 27, 60));
  const r = window.__renderer;
  const before = { ...r.info.render };
  r.render(window.__scene, cam);
  const after = { ...r.info.render };
  // Frustum test on the box (a Mesh). For the plane group, test
  // its first mesh child instead (a Group has no geometry).
  const frustum = new THREE.Frustum();
  frustum.setFromProjectionMatrix(new THREE.Matrix4().multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse));
  const boxInFrustum = frustum.intersectsObject(box);
  const firstPlaneMesh = window.__planeGroup.children.find((c) => c.isMesh);
  const planeMeshInFrustum = firstPlaneMesh ? frustum.intersectsObject(firstPlaneMesh) : null;
  // Where does the box project on screen?
  const v = new THREE.Vector3(150, 27, 60).project(cam);
  return {
    inScene, parentOk, planeInScene,
    callsBefore: before.calls, callsAfter: after.calls,
    trisBefore: before.triangles, trisAfter: after.triangles,
    boxInFrustum, planeMeshInFrustum,
    boxNDC: [v.x.toFixed(2), v.y.toFixed(2), v.z.toFixed(2)],
    camNear: cam.near, camFar: cam.far,
    drawingBuffer: [r.getDrawingBufferSize(new THREE.Vector2()).x, r.getDrawingBufferSize(new THREE.Vector2()).y],
    canvasSize: [document.getElementById('game').width, document.getElementById('game').height],
  };
});
console.log(JSON.stringify(result, null, 1));
await browser.close();
server.kill();

// Harbour Run — render: the whole 3D world (Three.js r149).
// Sea, islands, volcanoes with lava and smoke, rivers, jungle,
// clouds, valley mist, a waterfall, the seaplane, rings and
// runways — plus the chase camera, the sun, the sky and the fog.
// Physics and drawing share terrain.js, so the rock you see is
// the rock you crash into.

import { COLOURS, MOUNTAINS, ISLANDS, RUNWAYS, clamp, lerp, degToRad } from './config.js';
import { makeRandom } from './random.js';
import { groundHeightAt, islandHeightAt, volcanoHeightAt, VOLCANO_RIM_U, generateWorld, RIVER_PATHS, coastRadius } from './terrain.js';

// --- Sun and sky --------------------------------------------------

export function sunFor(hour) {
  const dayFrac = clamp((hour - 6) / 12, 0, 1); // 06:00 -> 0, 18:00 -> 1
  const azimuth = 90 + dayFrac * 180; // east -> west
  const elevation = 55 * Math.sin(dayFrac * Math.PI); // 0 at dawn/dusk, 55 at noon
  const warmth = clamp(1 - elevation / 28, 0, 1); // 1 when the sun is low
  return { azimuth, elevation, warmth };
}

export function sunColour(warmth) {
  return mixColour('#fff3c4', '#ff7a18', warmth);
}

export function currentHour(game) {
  return game.mission.def.hour + game.time / 600; // the game clock runs 6x
}

// --- Colour helpers -----------------------------------------------
// Colours travel as '#rrggbb' or 'rgb(r,g,b)' (skyColours returns
// the latter) — parse both, or a NaN paints the horizon black.

export function parseColour(col) {
  if (col[0] === '#') {
    return [parseInt(col.slice(1, 3), 16), parseInt(col.slice(3, 5), 16), parseInt(col.slice(5, 7), 16)];
  }
  const m = col.match(/\d+/g);
  return m ? [Number(m[0]), Number(m[1]), Number(m[2])] : [0, 0, 0];
}

function rgbOf(c) {
  return `rgb(${c[0] | 0},${c[1] | 0},${c[2] | 0})`;
}

export function mixColour(a, b, t) {
  const ca = parseColour(a);
  const cb = parseColour(b);
  return rgbOf([lerp(ca[0], cb[0], t), lerp(ca[1], cb[1], t), lerp(ca[2], cb[2], t)]);
}

function lighten(hex, amt) {
  const c = parseColour(hex);
  return rgbOf([c[0] + (255 - c[0]) * amt, c[1] + (255 - c[1]) * amt, c[2] + (255 - c[2]) * amt]);
}

function darken(hex, amt) {
  const c = parseColour(hex);
  return rgbOf([c[0] * (1 - amt), c[1] * (1 - amt), c[2] * (1 - amt)]);
}

function skyColours(warmth) {
  return {
    top: mixColour(COLOURS.skyTop, COLOURS.duskTop, warmth),
    mid: mixColour(COLOURS.skyMid, COLOURS.duskMid, warmth),
    low: mixColour(COLOURS.skyLow, COLOURS.duskLow, warmth),
  };
}

function sunDir(sun) {
  const az = degToRad(sun.azimuth);
  const el = degToRad(Math.max(sun.elevation, 4));
  return new THREE.Vector3(
    Math.sin(az) * Math.cos(el),
    Math.sin(el),
    Math.cos(az) * Math.cos(el),
  );
}

// --- Canvas textures ----------------------------------------------

// Jungle canopy: the ground is a roof of tree crowns, not a lawn.
// Hundreds of small radial gradients (lit top, dark underside)
// so the canopy reads as individual 3D crowns from the air.
function groundTexture(base, speckles) {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext('2d');
  ctx.fillStyle = base;
  ctx.fillRect(0, 0, 256, 256);
  const rng = makeRandom(20261126);
  for (let i = 0; i < 750; i++) {
    const x = rng.range(0, 256);
    const y = rng.range(0, 256);
    const r = rng.range(3, 7);
    const col = speckles[Math.floor(rng.range(0, speckles.length))];
    const g = ctx.createRadialGradient(x - r * 0.3, y - r * 0.3, r * 0.1, x, y, r);
    g.addColorStop(0, lighten(col, 0.2));
    g.addColorStop(0.6, col);
    g.addColorStop(1, darken(col, 0.25));
    ctx.globalAlpha = 0.9;
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
  for (let i = 0; i < 200; i++) {
    ctx.fillStyle = speckles[Math.floor(rng.range(0, speckles.length))];
    const r = rng.range(1, 3);
    ctx.beginPath();
    ctx.arc(rng.range(0, 256), rng.range(0, 256), r, 0, Math.PI * 2);
    ctx.fill();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(5, 5);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

// A soft round puff, used by clouds, smoke and mist alike.
function cloudTexture() {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 128;
  const ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(64, 64, 8, 64, 64, 62);
  g.addColorStop(0, 'rgba(255,255,255,0.95)');
  g.addColorStop(0.6, 'rgba(255,255,255,0.55)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 128, 128);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

// Sea sparkle: fine streaks so the water is not one flat blue.
function seaTexture() {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#1d6ea6';
  ctx.fillRect(0, 0, 256, 256);
  const rng = makeRandom(777);
  for (let i = 0; i < 260; i++) {
    ctx.strokeStyle = rng.next() > 0.5 ? 'rgba(255,255,255,0.10)' : 'rgba(0,40,80,0.12)';
    ctx.lineWidth = rng.range(1, 2);
    const x = rng.range(0, 256);
    const y = rng.range(0, 256);
    const len = rng.range(8, 30);
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + len, y + rng.range(-3, 3));
    ctx.stroke();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(10, 10);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

// Sky panorama: a vertical gradient with two painted horizon
// ridge silhouettes, so the horizon has mountains even where
// there is no geometry.
function skyTexture(warmth) {
  const cols = skyColours(warmth);
  const c = document.createElement('canvas');
  c.width = 1024;
  c.height = 256;
  const ctx = c.getContext('2d');
  const g = ctx.createLinearGradient(0, 0, 0, 256);
  g.addColorStop(0, cols.top);
  g.addColorStop(0.55, cols.mid);
  g.addColorStop(1, cols.low);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 1024, 256);
  // Two ridge layers, far (faint) and near (stronger).
  const rng = makeRandom(99);
  for (const [baseY, amp, dark] of [[196, 8, 0.08], [214, 14, 0.16]]) {
    ctx.fillStyle = darken(cols.low, dark);
    ctx.beginPath();
    ctx.moveTo(0, 256);
    for (let x = 0; x <= 1024; x += 16) {
      const y = baseY - Math.abs(Math.sin(x * 0.01 + rng.range(0, 2))) * amp - rng.range(0, amp * 0.4);
      ctx.lineTo(x, y);
    }
    ctx.lineTo(1024, 256);
    ctx.closePath();
    ctx.fill();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

// Fuselage livery: glossy blue with a teal swoosh band and a white
// pinstripe. One sine period across the canvas so the wrap-around
// seam on the fuselage matches.
function fuselageTexture() {
  const c = document.createElement('canvas');
  c.width = 1024;
  c.height = 512;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#2f7fe0';
  ctx.fillRect(0, 0, 1024, 512);
  // Gloss gradient: brighter on top, deeper below.
  const g = ctx.createLinearGradient(0, 0, 0, 512);
  g.addColorStop(0, 'rgba(255,255,255,0.25)');
  g.addColorStop(0.5, 'rgba(255,255,255,0)');
  g.addColorStop(1, 'rgba(0,20,60,0.25)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 1024, 512);
  // Teal swoosh.
  ctx.fillStyle = '#17b8a4';
  ctx.beginPath();
  for (let x = 0; x <= 1024; x += 8) {
    const y = 268 + 36 * Math.sin((2 * Math.PI * x) / 1024);
    if (x === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  for (let x = 1024; x >= 0; x -= 8) {
    const y = 268 + 36 * Math.sin((2 * Math.PI * x) / 1024) + 46;
    ctx.lineTo(x, y);
  }
  ctx.closePath();
  ctx.fill();
  // White pinstripe above the swoosh.
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  for (let x = 0; x <= 1024; x += 8) {
    const y = 268 + 36 * Math.sin((2 * Math.PI * x) / 1024) - 8;
    if (x === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  for (let x = 1024; x >= 0; x -= 8) {
    const y = 268 + 36 * Math.sin((2 * Math.PI * x) / 1024) - 2;
    ctx.lineTo(x, y);
  }
  ctx.closePath();
  ctx.fill();
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

// White star on blue, for the top of each wing.
function wingStarTexture() {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#2f7fe0';
  ctx.fillRect(0, 0, 256, 256);
  ctx.fillStyle = '#ffffff';
  const cx = 128;
  const cy = 128;
  const R = 70;
  const r = 28;
  ctx.beginPath();
  for (let i = 0; i < 10; i++) {
    const rad = i % 2 === 0 ? R : r;
    const a = (i / 10) * Math.PI * 2 - Math.PI / 2;
    const x = cx + Math.cos(a) * rad;
    const y = cy + Math.sin(a) * rad;
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.closePath();
  ctx.fill();
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

// --- Scene state --------------------------------------------------
let scene;
let camera;
let renderer;
let worldGame;
let worldData;
let sunLight;
let hemiLight;
let skyMesh;
let seaMesh;
let planeGroup;
let propDisc;
let ringMeshes = [];
let cloudSprites = [];
let cloudShadows = [];
let smokeSprites = [];
let buoyMeshes = [];
let camPos = null;
let camLook = null;

function hash01(x, z) {
  return Math.abs(Math.sin(x * 12.9898 + z * 78.233) * 43758.5453) % 1;
}

// --- Islands ------------------------------------------------------

function buildIslands() {
  const jungle = groundTexture('#4a8a3f', ['#2f6b2f', '#3a7d33', '#4d8a3f', '#6aa84f', '#2a5a28', '#7a9a4a', '#5a7a3a', '#8ab84a', '#1f4d24', '#a8b84a']);
  const sand = groundTexture('#e8d9a0', ['#ddc98d', '#f2e2b0', '#d9c48a']);
  for (let i = 0; i < ISLANDS.length; i++) {
    const isl = ISLANDS[i];
    // Ringed disc: concentric rings whose heights come from
    // islandHeightAt, so the drawn ground IS the physical
    // ground (flat top out to t=0.75, smooth beach slope after).
    // A single centre-to-rim fan would be a cone and the plane
    // would float metres above the drawn runway.
    const SEG = 48;
    const RINGS = [0, 0.25, 0.5, 0.75, 0.9, 1.0];
    const pos = [isl.x, isl.h, isl.z];
    const uv = [0.5, 0.5];
    const idx = [];
    const ringStart = [0];
    for (let ri = 1; ri < RINGS.length; ri++) {
      ringStart.push(pos.length / 3);
      const t = RINGS[ri];
      for (let j = 0; j <= SEG; j++) {
        const a = (j / SEG) * Math.PI * 2;
        const edge = coastRadius(i, a);
        const x = isl.x + Math.cos(a) * edge * t;
        const z = isl.z + Math.sin(a) * edge * t;
        // At the rim the ground meets the sea; lift the very edge
        // half a metre so the coast never z-fights the water.
        const y = t >= 1 ? 0.5 : islandHeightAt(x, z);
        pos.push(x, y, z);
        uv.push(0.5 + Math.cos(a) * 0.5 * t, 0.5 + Math.sin(a) * 0.5 * t);
      }
    }
    // Centre fan (upward winding: centre, outer-next, outer).
    for (let j = 1; j <= SEG; j++) idx.push(0, ringStart[1] + j, ringStart[1] + j - 1);
    // Quads between rings, same rotational sense.
    for (let ri = 1; ri < RINGS.length - 1; ri++) {
      const a = ringStart[ri];
      const b = ringStart[ri + 1];
      for (let j = 0; j < SEG; j++) {
        idx.push(a + j, b + j + 1, b + j, a + j, a + j + 1, b + j + 1);
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    geo.setIndex(idx);
    geo.computeVertexNormals();
    const mesh = new THREE.Mesh(geo, new THREE.MeshLambertMaterial({ map: jungle }));
    mesh.receiveShadow = true;
    scene.add(mesh);
    // Sand beach ring at the waterline.
    const beach = new THREE.Mesh(
      new THREE.RingGeometry(isl.r * 0.96, isl.r * 1.06, 48),
      new THREE.MeshLambertMaterial({ map: sand, transparent: true, opacity: 0.9 }),
    );
    beach.rotation.x = -Math.PI / 2;
    beach.position.set(isl.x, 0.6, isl.z);
    scene.add(beach);
    // Turquoise shallow water around the island.
    const shallow = new THREE.Mesh(
      new THREE.RingGeometry(isl.r * 1.0, isl.r * 1.45, 48),
      new THREE.MeshBasicMaterial({ color: 0x4fc3d9, transparent: true, opacity: 0.5, depthWrite: false }),
    );
    shallow.rotation.x = -Math.PI / 2;
    shallow.position.set(isl.x, 0.3, isl.z);
    scene.add(shallow);
  }

  // Fields: flat clearings in the jungle.
  const fieldTones = ['#b8a85a', '#c9b878', '#a8905a', '#d0c080', '#9aa85a', '#c2a05a'];
  for (const f of worldData.fields) {
    const mat = new THREE.MeshLambertMaterial({ color: fieldTones[f.tone] });
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(f.w, f.d), mat);
    mesh.rotation.x = -Math.PI / 2;
    mesh.rotation.z = f.rot;
    mesh.position.set(f.x, islandHeightAt(f.x, f.z) + 0.6, f.z);
    mesh.receiveShadow = true;
    scene.add(mesh);
  }

  // Trees: trunk + two-tone canopy ball.
  const trunkMat = new THREE.MeshLambertMaterial({ color: 0x6b4a2a });
  const canopyCols = [0x2f6b2f, 0x3a7d33, 0x4d8a3f, 0x2a5a28, 0x5a7a3a];
  const trunkGeo = new THREE.CylinderGeometry(0.5, 0.8, 6, 5);
  const canopyGeo = new THREE.IcosahedronGeometry(6.0, 0);
  const canopyMats = canopyCols.map((c) => new THREE.MeshLambertMaterial({ color: c, flatShading: true }));
  for (const t of worldData.trees) {
    const y = islandHeightAt(t.x, t.z);
    const trunk = new THREE.Mesh(trunkGeo, trunkMat);
    trunk.position.set(t.x, y + 3, t.z);
    trunk.castShadow = true;
    scene.add(trunk);
    const canopy = new THREE.Mesh(canopyGeo, canopyMats[t.shade]);
    canopy.position.set(t.x, y + 8, t.z);
    canopy.scale.setScalar(t.s);
    canopy.castShadow = true;
    scene.add(canopy);
  }
}

// --- Volcanoes ----------------------------------------------------

function buildCone(m, baseY, baseScale, heightScale, isMain) {
  const base = m.base * baseScale;
  const height = m.height * heightScale;
  const isVolcano = isMain && m.height >= 350; // all four mountains
  const h0 = hash01(m.x, m.z);
  const profH = (u) => {
    if (isVolcano) return volcanoHeightAt({ base, height }, u * base);
    return height * Math.pow(1 - Math.max(u, 0.07), 0.65);
  };
  // Rings from the summit to the foot, denser near the rim so the
  // crater lip reads.
  const ringU = [0.07, 0.14, 0.21, VOLCANO_RIM_U, 0.42, 0.5, 0.58, 0.66, 0.74, 0.82, 0.9, 0.96, 1.0];
  const SEG = 64;
  const positions = [m.x, baseY + profH(0), m.z];
  const vertU = [0];
  const ringStart = [0];
  for (const u of ringU) {
    ringStart.push(positions.length / 3);
    const y = baseY + profH(u);
    const f = (y - baseY) / height;
    for (let j = 0; j < SEG; j++) {
      const ang = (j / SEG) * Math.PI * 2;
      // Three ridge harmonics, inward only: the drawn rock never
      // leaves the physical surface. Damped inside the crater.
      const ridge = 0.5 + 0.5 * Math.sin(ang * 6 + h0 * 40 + f * 4);
      const crag = 0.5 + 0.5 * Math.sin(ang * 13 + h0 * 17 + f * 9);
      const teeth = 0.5 + 0.5 * Math.sin(ang * 27 + h0 * 61 + f * 14);
      const damp = isVolcano && u < VOLCANO_RIM_U ? u / VOLCANO_RIM_U : 1;
      const k = 1 - (0.22 * ridge + 0.1 * crag + 0.05 * teeth) * (0.55 + 0.45 * f) * damp;
      const r = u * base * k;
      positions.push(m.x + Math.cos(ang) * r, y, m.z + Math.sin(ang) * r);
      vertU.push(u);
    }
  }
  const indices = [];
  for (let j = 0; j < SEG; j++) {
    indices.push(0, ringStart[1] + ((j + 1) % SEG), ringStart[1] + j);
  }
  for (let i = 1; i < ringU.length; i++) {
    const a = ringStart[i];
    const b = ringStart[i + 1];
    for (let j = 0; j < SEG; j++) {
      const j1 = (j + 1) % SEG;
      indices.push(a + j, a + j1, b + j1, a + j, b + j1, b + j);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setIndex(indices);
  const pos = geo.attributes.position;
  const colours = new Float32Array(pos.count * 3);
  const dark = [0.34, 0.35, 0.38];
  const light = [0.62, 0.55, 0.45];
  const leaf = [0.2, 0.4, 0.15];
  const craterDark = [0.12, 0.1, 0.09];
  const lava = [0.85, 0.32, 0.08];
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const f = (y - baseY) / height;
    const ang = Math.atan2(z - m.z, x - m.x);
    const u = vertU[i];
    // Gully shading: dark basalt ribs, with a cool blue-grey
    // shadow (like snow shadows in the reference) instead of ink.
    const rib = 0.5 + 0.5 * Math.sin(ang * 7 + h0 * 31);
    const shade = 0.72 + 0.28 * rib;
    let c = [
      lerp(dark[0], light[0], rib) * shade,
      lerp(dark[1], light[1], rib) * shade,
      lerp(dark[2], light[2], rib) * shade,
    ];
    // Cool-shadow blend toward steel blue in the gullies.
    const cool = (1 - rib) * 0.45;
    c = [lerp(c[0], 0.3, cool), lerp(c[1], 0.38, cool), lerp(c[2], 0.48, cool)];
    // Vegetation on the lower slopes, fading out near the top.
    if (f < 0.75) {
      const veg = f < 0.45 ? 1 : 1 - (f - 0.45) / 0.3;
      c = [lerp(c[0], leaf[0], veg * 0.85), lerp(c[1], leaf[1], veg * 0.85), lerp(c[2], leaf[2], veg * 0.85)];
    }
    // Crater: dark bowl, lava pool at the bottom, hot core.
    if (isVolcano && u < VOLCANO_RIM_U) {
      c = craterDark;
      if (u < 0.15) c = lava;
      if (i === 0) c = [1.0, 0.55, 0.18];
    }
    // Lava FLOWS down the flanks: three per volcano, seated in
    // the gullies (where sin(ang*7 + h0*31) = -1), from just
    // below the rim to the foot. Hot near the crater, cooler
    // toward the foot. Painted after the vegetation, so the lava
    // cuts through the jungle.
    if (isVolcano && f > 0.12 && f < 0.72) {
      let dFlow = Infinity;
      for (let k = 0; k < 3; k++) {
        const fa = ((3 * Math.PI) / 2 - h0 * 31 + k * Math.PI * 2) / 7;
        let d = Math.abs(ang - fa) % (Math.PI * 2);
        if (d > Math.PI) d = Math.PI * 2 - d;
        if (d < dFlow) dFlow = d;
      }
      if (dFlow < 0.09) {
        const t = (f - 0.12) / 0.6;
        c = [lerp(1.0, 0.95, t), lerp(0.5, 0.28, t), lerp(0.12, 0.05, t)];
      }
    }
    colours[i * 3] = c[0];
    colours[i * 3 + 1] = c[1];
    colours[i * 3 + 2] = c[2];
  }
  geo.setAttribute('color', new THREE.BufferAttribute(colours, 3));
  geo.computeVertexNormals();
  const mesh = new THREE.Mesh(
    geo,
    new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true }),
  );
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  scene.add(mesh);
}

function buildMountains() {
  for (const m of MOUNTAINS) {
    const baseY = islandHeightAt(m.x, m.z);
    // Foothill skirt: a wide green cone under the volcano.
    buildCone(m, baseY, 1.2, 0.35, false);
    buildCone(m, baseY, 1.0, 1.0, true);
    if (m.height >= 350) buildSmoke(m, baseY);
  }
}

// Volcano smoke: a column of grey puffs rising from the crater
// rim, drifting with the wind and fading as it climbs.
function buildSmoke(m, baseY) {
  const tex = cloudTexture();
  const craterY = baseY + volcanoHeightAt(m, VOLCANO_RIM_U * m.base);
  for (let i = 0; i < 8; i++) {
    const mat = new THREE.SpriteMaterial({
      map: tex, transparent: true, opacity: 0.6, depthWrite: false,
      color: 0x82828a,
    });
    const sprite = new THREE.Sprite(mat);
    const r = 30 + i * 9;
    sprite.scale.set(r * 1.8, r * 1.1, 1);
    sprite.position.set(m.x, craterY + i * 32, m.z);
    sprite.userData.baseX = m.x;
    sprite.userData.baseY = craterY;
    sprite.userData.offset = i * 25;
    sprite.userData.rise = 5 + i * 0.7;
    scene.add(sprite);
    smokeSprites.push(sprite);
  }
}

// --- Rivers -------------------------------------------------------
// A flat ribbon laid above the ground along a fixed winding path.
// Three layers (sand banks, water, deep channel) so it reads as a
// river with depth, not a blue crayon line. Visual only.

function buildRivers() {
  const waterMat = new THREE.MeshLambertMaterial({ color: 0x3a90d9, transparent: true, opacity: 0.92 });
  const bankMat = new THREE.MeshLambertMaterial({ color: 0xd9c48a, transparent: true, opacity: 0.9 });
  const deepMat = new THREE.MeshLambertMaterial({ color: 0x1e6fb8, transparent: true, opacity: 0.95 });
  const ribbon = (pts, halfW, lift, mat) => {
    const pos = [];
    const idx = [];
    const uv = [];
    for (let s = 0; s < pts.length; s++) {
      const [x, z] = pts[s];
      const [nx, nz] = pts[Math.min(s + 1, pts.length - 1)];
      const [px2, pz2] = pts[Math.max(s - 1, 0)];
      let dx = nx - px2;
      let dz = nz - pz2;
      const len = Math.hypot(dx, dz) || 1;
      dx /= len;
      dz /= len;
      const ox = -dz * halfW;
      const oz = dx * halfW;
      const y1 = groundHeightAt(x + ox, z + oz) + lift;
      const y2 = groundHeightAt(x - ox, z - oz) + lift;
      pos.push(x + ox, y1, z + oz, x - ox, y2, z - oz);
      uv.push(s, 0, s, 1);
    }
    for (let s = 0; s < pts.length - 1; s++) {
      const a = s * 2;
      idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    geo.setIndex(idx);
    geo.computeVertexNormals();
    const mesh = new THREE.Mesh(geo, mat);
    mesh.receiveShadow = true;
    scene.add(mesh);
  };
  for (const path of RIVER_PATHS) {
    ribbon(path, 22, 0.4, bankMat);
    ribbon(path, 16, 0.8, waterMat);
    ribbon(path, 8, 1.0, deepMat);
  }
}

// --- Waterfall ----------------------------------------------------
// One white ribbon of falling water down the north face of the far
// volcano (M3), from just under the crater lip to the foot, with a
// mist puff at its base. North is +Z (heading 180 = -Z = south),
// so the falls face the flight course. The ribbon rides 6 m
// outside the undisplaced cone, so the inward ridge displacement
// can never swallow it.

function buildWaterfall() {
  const m = MOUNTAINS.find((mm) => mm.x > 2000);
  if (!m) return;
  const baseY = islandHeightAt(m.x, m.z);
  const ang = Math.PI / 2;
  const halfW = 0.035;
  const pos = [];
  const idx = [];
  const steps = [];
  for (let u = 0.38; u <= 0.951; u += 0.05) {
    const r = u * m.base + 6;
    const y = baseY + volcanoHeightAt(m, u * m.base) + 1;
    steps.push([u, r, y]);
  }
  for (const [u, r, y] of steps) {
    for (const da of [-halfW, halfW]) {
      const a = ang + da;
      pos.push(m.x + Math.cos(a) * r, y, m.z + Math.sin(a) * r);
    }
  }
  for (let i = 0; i < steps.length - 1; i++) {
    const a = i * 2;
    idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  const mesh = new THREE.Mesh(geo, new THREE.MeshLambertMaterial({
    color: 0xe8f4f8, transparent: true, opacity: 0.9, side: THREE.DoubleSide,
  }));
  scene.add(mesh);
  // Mist at the base: a static soft puff (drift 0, so the cloud
  // loop holds it in place and warms it gold at dusk).
  const tex = cloudTexture();
  const mat = new THREE.SpriteMaterial({
    map: tex, transparent: true, opacity: 0.5, depthWrite: false,
  });
  const mist = new THREE.Sprite(mat);
  const foot = steps[steps.length - 1];
  mist.scale.set(90, 45, 1);
  mist.position.set(m.x + Math.cos(ang) * foot[1], baseY + 18, m.z + Math.sin(ang) * foot[1]);
  mist.userData.baseX = mist.position.x;
  mist.userData.drift = 0;
  scene.add(mist);
  cloudSprites.push(mist);
}

// --- Runways ------------------------------------------------------

function runwayTexture(name) {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 64;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#5a5f6b';
  ctx.fillRect(0, 0, 256, 64);
  ctx.fillStyle = '#e8e8e8';
  ctx.font = 'bold 44px sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(name, 32, 34);
  ctx.fillText(name, 224, 34);
  ctx.fillRect(108, 30, 40, 4);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function buildRunways() {
  for (const r of Object.values(RUNWAYS)) {
    const mesh = new THREE.Mesh(
      new THREE.PlaneGeometry(r.length, r.width),
      new THREE.MeshLambertMaterial({ map: runwayTexture(r.name) }),
    );
    mesh.rotation.x = -Math.PI / 2;
    mesh.position.set(r.cx, r.thresholdAlt + 0.5, r.cz);
    mesh.receiveShadow = true;
    scene.add(mesh);
  }
}

// --- Rings --------------------------------------------------------

function buildRings() {
  const ringGeo = new THREE.TorusGeometry(46, 2.5, 10, 40);
  for (const ring of worldGame.mission.rings) {
    const mat = new THREE.MeshBasicMaterial({ color: 0xffb020 });
    const mesh = new THREE.Mesh(ringGeo, mat);
    mesh.position.set(ring.x, ring.alt * 0.3048, ring.z);
    mesh.userData.ring = ring;
    scene.add(mesh);
    ringMeshes.push(mesh);
    const halo = new THREE.Mesh(
      new THREE.TorusGeometry(52, 1, 8, 40),
      new THREE.MeshBasicMaterial({ color: 0xffb020, transparent: true, opacity: 0.25 }),
    );
    halo.position.copy(mesh.position);
    halo.userData.ring = ring;
    halo.userData.halo = true;
    scene.add(halo);
    ringMeshes.push(halo);
  }
}

export function refreshRings() {
  for (const mesh of ringMeshes) {
    const ring = mesh.userData.ring;
    if (!ring) continue;
    if (mesh.userData.halo) {
      mesh.material.opacity = ring.passed ? 0 : 0.25;
    } else {
      mesh.material.color.set(ring.passed ? 0x3fd68f : 0xffb020);
      mesh.material.opacity = ring.passed ? 0.35 : 1;
      mesh.material.transparent = ring.passed;
    }
  }
}

// --- The seaplane -------------------------------------------------

function buildPlane() {
  const g = new THREE.Group();
  const bodyMat = new THREE.MeshPhongMaterial({
    map: fuselageTexture(), shininess: 60, specular: 0x88bbff,
  });
  const whiteMat = new THREE.MeshPhongMaterial({ color: 0xf2f5f7, shininess: 50, specular: 0xffffff });
  const blueMat = new THREE.MeshPhongMaterial({ color: 0x2f7fe0, shininess: 50, specular: 0x88bbff });
  const floatMat = new THREE.MeshPhongMaterial({ color: 0x2f7fe0, shininess: 40, specular: 0x557799 });
  const glassMat = new THREE.MeshPhongMaterial({
    color: 0x22384a, shininess: 160, specular: 0xffffff, transparent: true, opacity: 0.9,
  });

  // Fuselage: a sphere stretched long, with the livery wrapped on it.
  const body = new THREE.Mesh(new THREE.SphereGeometry(2.2, 24, 16), bodyMat);
  body.scale.set(2.4, 1, 1);
  body.castShadow = true;
  g.add(body);
  // Nose cap, white.
  const nose = new THREE.Mesh(new THREE.SphereGeometry(1.6, 16, 12), whiteMat);
  nose.scale.set(1.2, 0.9, 0.9);
  nose.position.set(4.6, 0.1, 0);
  g.add(nose);
  // Tail cone.
  const tail = new THREE.Mesh(new THREE.ConeGeometry(1.4, 4.5, 12), blueMat);
  tail.rotation.z = Math.PI / 2;
  tail.position.set(-6.2, 0.3, 0);
  g.add(tail);
  // High wing with a star on top of each side.
  const starTex = wingStarTexture();
  const wingMat = new THREE.MeshPhongMaterial({ map: starTex, shininess: 50, specular: 0x88bbff });
  const wingGeo = new THREE.BoxGeometry(3.2, 0.35, 15);
  const wing = new THREE.Mesh(wingGeo, wingMat);
  wing.position.set(0.5, 1.9, 0);
  wing.castShadow = true;
  g.add(wing);
  // Wingtip stripes.
  const tipMat = new THREE.MeshPhongMaterial({ color: 0xffffff, shininess: 50 });
  for (const s of [-1, 1]) {
    const tip = new THREE.Mesh(new THREE.BoxGeometry(3.2, 0.4, 1.2), tipMat);
    tip.position.set(0.5, 1.9, s * 7.2);
    g.add(tip);
  }
  // Tailplane and fin.
  const stab = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.25, 5.5), blueMat);
  stab.position.set(-6.8, 0.9, 0);
  g.add(stab);
  const fin = new THREE.Mesh(new THREE.BoxGeometry(2.0, 2.6, 0.3), blueMat);
  fin.position.set(-6.8, 1.8, 0);
  g.add(fin);
  // Dark glass canopy.
  const canopy = new THREE.Mesh(new THREE.SphereGeometry(1.3, 16, 12), glassMat);
  canopy.scale.set(1.6, 0.75, 0.9);
  canopy.position.set(2.4, 1.5, 0);
  g.add(canopy);
  // Floats (it is a seaplane: pontoons instead of wheels).
  for (const s of [-1, 1]) {
    const float = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.55, 5.5, 10), floatMat);
    float.rotation.z = Math.PI / 2;
    float.position.set(0.5, -2.2, s * 2.2);
    float.castShadow = true;
    g.add(float);
    const strut = new THREE.Mesh(new THREE.BoxGeometry(0.25, 1.6, 0.25), blueMat);
    strut.position.set(0.5, -1.2, s * 2.2);
    g.add(strut);
  }
  const tailFloat = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.3, 2, 8), floatMat);
  tailFloat.rotation.z = Math.PI / 2;
  tailFloat.position.set(-6.0, -1.4, 0);
  g.add(tailFloat);
  // Prop: blurred disc + semi-transparent blades.
  const bladeMat = new THREE.MeshBasicMaterial({
    color: 0x222222, transparent: true, opacity: 0.55, side: THREE.DoubleSide,
  });
  for (const a of [0, Math.PI / 2]) {
    const blade = new THREE.Mesh(new THREE.BoxGeometry(0.18, 4.6, 0.5), bladeMat);
    blade.position.set(5.6, 0.1, 0);
    blade.rotation.x = a;
    g.add(blade);
  }
  propDisc = new THREE.Mesh(
    new THREE.CircleGeometry(2.4, 24),
    new THREE.MeshBasicMaterial({ color: 0x111111, transparent: true, opacity: 0.24, side: THREE.DoubleSide }),
  );
  propDisc.position.set(5.6, 0.1, 0);
  propDisc.rotation.y = Math.PI / 2;
  g.add(propDisc);
  // Navigation lights.
  const navL = new THREE.Mesh(new THREE.SphereGeometry(0.18, 8, 6), new THREE.MeshBasicMaterial({ color: 0xff2020 }));
  navL.position.set(0.5, 1.9, -7.6);
  g.add(navL);
  const navR = new THREE.Mesh(new THREE.SphereGeometry(0.18, 8, 6), new THREE.MeshBasicMaterial({ color: 0x20ff40 }));
  navR.position.set(0.5, 1.9, 7.6);
  g.add(navR);

  scene.add(g);
  planeGroup = g;
}

// --- Clouds, mist, buoys ------------------------------------------

function buildClouds() {
  const tex = cloudTexture();
  const shadowGeo = new THREE.CircleGeometry(1, 20);
  const shadowMat = new THREE.MeshBasicMaterial({
    color: 0x14283c, transparent: true, opacity: 0.1, depthWrite: false,
  });
  for (const c of worldData.clouds) {
    const mat = new THREE.SpriteMaterial({
      map: tex, transparent: true, opacity: 0.9, depthWrite: false,
    });
    // Four puffs per cloud: a wide body, two shoulders, a top lobe.
    const puffs = [
      { dx: 0, dy: 0, w: 2.2, h: 0.95 },
      { dx: -0.55, dy: 0.1, w: 1.3, h: 0.7 },
      { dx: 0.55, dy: 0.08, w: 1.4, h: 0.75 },
      { dx: 0, dy: 0.38, w: 1.1, h: 0.7 },
    ];
    for (const p of puffs) {
      const sprite = new THREE.Sprite(mat);
      sprite.scale.set(c.r * p.w, c.r * p.h, 1);
      sprite.position.set(c.x + p.dx * c.r, c.y + p.dy * c.r, c.z);
      sprite.userData.baseX = c.x + p.dx * c.r;
      sprite.userData.drift = 8;
      scene.add(sprite);
      cloudSprites.push(sprite);
    }
    const shadow = new THREE.Mesh(shadowGeo, shadowMat);
    shadow.rotation.x = -Math.PI / 2;
    shadow.scale.set(c.r * 1.15, c.r * 0.6, 1);
    shadow.position.set(c.x, 1, c.z);
    shadow.userData.baseX = c.x;
    scene.add(shadow);
    cloudShadows.push(shadow);
  }
  // Distant cloud bank: wide, faint masses near the horizon.
  const bank = makeRandom(20261126);
  for (let i = 0; i < 5; i++) {
    const bx = bank.range(-3500, 5200);
    const bz = bank.range(-3200, 3200);
    const br = bank.range(500, 750);
    const mat = new THREE.SpriteMaterial({
      map: tex, transparent: true, opacity: 0.4, depthWrite: false,
    });
    const sprite = new THREE.Sprite(mat);
    sprite.scale.set(br * 2.6, br * 0.5, 1);
    sprite.position.set(bx, bank.range(480, 560), bz);
    sprite.userData.baseX = bx;
    sprite.userData.drift = 2;
    scene.add(sprite);
    cloudSprites.push(sprite);
  }
  // Valley mist: low, soft, slow sprites over the sea channels
  // and against the volcano feet — the depth the reference gets
  // from mist IN the valleys. They join cloudSprites, so they
  // drift slowly and warm gold at dusk for free. Seeded spots,
  // clear of the runways and the ring legs.
  const mistSpots = [
    [-800, -2000, 420], [400, -2300, 500], [1600, -2100, 380],
    [2600, -2400, 460], [-1600, -1700, 360],
    [900, 500, 340], [1400, 900, 300],
    [4800, -1400, 480], [4400, -300, 400],
    [2750, -1550, 260], [3200, -1650, 300],
  ];
  const mistRng = makeRandom(20261126);
  for (const [mx, mz, mr] of mistSpots) {
    const mat = new THREE.SpriteMaterial({
      map: tex, transparent: true, opacity: 0.5, depthWrite: false,
    });
    const sprite = new THREE.Sprite(mat);
    sprite.scale.set(mr * 3.0, mr * 0.5, 1);
    sprite.position.set(mx, mistRng.range(50, 90), mz);
    sprite.userData.baseX = mx;
    sprite.userData.drift = 2.5;
    scene.add(sprite);
    cloudSprites.push(sprite);
  }
}

function buildBuoys() {
  const geo = new THREE.SphereGeometry(2, 10, 8);
  const mat = new THREE.MeshLambertMaterial({ color: 0xff6020 });
  for (const b of worldData.buoys) {
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(b.x, 0.5, b.z);
    scene.add(mesh);
    buoyMeshes.push(mesh);
  }
}

// --- World setup and the frame loop --------------------------------

export function initWorld(canvas, game) {
  worldGame = game;
  worldData = generateWorld();
  scene = new THREE.Scene();
  // Fog(color, near, far) — the colour is set every frame in
  // drawWorld to follow the sky; near/far are the visibility
  // range. (Passing near/far as the first two arguments makes
  // the colour garbage and inverts the range, fogging everything
  // within 12 km to a flat wash — the plane included.)
  scene.fog = new THREE.Fog(0xffffff, COLOURS.fogNear, COLOURS.fogFar);
  camera = new THREE.PerspectiveCamera(62, canvas.width / canvas.height, 1, 30000);
  renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.outputColorSpace = THREE.SRGBColorSpace;

  // Sky dome: a big sphere with the panorama painted on it.
  skyMesh = new THREE.Mesh(
    new THREE.SphereGeometry(14000, 32, 16),
    new THREE.MeshBasicMaterial({ map: skyTexture(0), side: THREE.BackSide, fog: false }),
  );
  scene.add(skyMesh);

  // Sea: deep blue with a sun glitter.
  seaMesh = new THREE.Mesh(
    new THREE.PlaneGeometry(16000, 16000),
    new THREE.MeshPhongMaterial({
      color: COLOURS.sea, shininess: 70, specular: 0xbbddff,
      map: seaTexture(),
    }),
  );
  seaMesh.rotation.x = -Math.PI / 2;
  seaMesh.position.y = 0;
  seaMesh.receiveShadow = true;
  scene.add(seaMesh);

  hemiLight = new THREE.HemisphereLight(0xbfd9ff, 0x5a7a4a, 0.95);
  scene.add(hemiLight);
  sunLight = new THREE.DirectionalLight(0xfff3c4, 1.6);
  sunLight.castShadow = true;
  sunLight.shadow.mapSize.set(2048, 2048);
  sunLight.shadow.camera.left = -700;
  sunLight.shadow.camera.right = 700;
  sunLight.shadow.camera.top = 700;
  sunLight.shadow.camera.bottom = -700;
  sunLight.shadow.camera.near = 100;
  sunLight.shadow.camera.far = 4000;
  sunLight.shadow.bias = -0.0006;
  scene.add(sunLight);
  scene.add(sunLight.target);

  buildIslands();
  buildMountains();
  buildWaterfall();
  buildRivers();
  buildRunways();
  buildRings();
  buildPlane();
  buildClouds();
  buildBuoys();
  refreshRings();
  // Debug hooks (dev only): let a probe inspect the scene.
  window.__scene = scene;
  window.__planeGroup = planeGroup;
  window.__camera = camera;
  window.__renderer = renderer;
}

export function drawWorld(game, w, h) {
  const plane = game.plane;
  const sun = sunFor(currentHour(game));
  const cols = skyColours(sun.warmth);

  // Sky, fog and light follow the time of day.
  skyMesh.material.map = skyTexture(sun.warmth);
  skyMesh.material.map.needsUpdate = true;
  skyMesh.position.set(plane.x, 0, plane.z);
  scene.fog.color.set(cols.low);
  scene.background = new THREE.Color(cols.low);
  const dir = sunDir(sun);
  sunLight.position.set(plane.x + dir.x * 2000, dir.y * 2000 + 200, plane.z + dir.z * 2000);
  sunLight.target.position.set(plane.x, 0, plane.z);
  sunLight.color.set(sunColour(sun.warmth));
  sunLight.intensity = 1.6;
  hemiLight.intensity = 0.95 + sun.warmth * 0.55;
  hemiLight.groundColor.set(sun.warmth > 0.4 ? 0x8a6a4a : 0x5a7a4a);

  // Chase camera: behind and above the plane, smoothed, with a
  // little of the plane's bank so the world tilts when it does.
  // (Dev override: window.__camOverride = { pos: [x,y,z],
  // look: [x,y,z] } pins the camera for probes.)
  const hdg = degToRad(plane.heading);
  const behind = 20;
  const above = 6.5;
  const targetPos = new THREE.Vector3(
    plane.x - Math.sin(hdg) * behind,
    plane.alt * 0.3048 + above,
    plane.z - Math.cos(hdg) * behind,
  );
  const targetLook = new THREE.Vector3(
    plane.x + Math.sin(hdg) * 60,
    plane.alt * 0.3048 + 2,
    plane.z + Math.cos(hdg) * 60,
  );
  if (!camPos) {
    camPos = targetPos.clone();
    camLook = targetLook.clone();
  }
  camPos.lerp(targetPos, 0.12);
  camLook.lerp(targetLook, 0.2);
  if (window.__camOverride) {
    camera.position.set(...window.__camOverride.pos);
    camera.lookAt(new THREE.Vector3(...window.__camOverride.look));
  } else {
    camera.position.copy(camPos);
    camera.up.set(Math.sin(degToRad(plane.bank * 0.35)), 1, 0).normalize();
    camera.lookAt(camLook);
  }

  // The plane mesh follows the plane state. The model faces +X
  // (nose at +X, wing along Z), so the yaw is heading-90, the
  // roll is about the forward axis (X) and the pitch about the
  // lateral axis (Z). (Yawing by the raw heading would point
  // the nose south when it should point east.)
  planeGroup.position.set(plane.x, plane.alt * 0.3048, plane.z);
  planeGroup.rotation.set(
    degToRad(-plane.bank),
    degToRad(plane.heading - 90),
    degToRad(plane.pitch),
    'YXZ',
  );
  if (propDisc) propDisc.rotation.x += 0.6;

  // Rings face the camera; passed rings go green and thin.
  for (const mesh of ringMeshes) {
    mesh.lookAt(camera.position);
  }
  refreshRings();

  // Clouds drift with the wind and warm with the low sun; their
  // shadows slide across the sea below them.
  const tint = sun.warmth > 0.4 ? 'rgb(255,214,170)' : 'rgb(255,255,255)';
  for (const sprite of cloudSprites) {
    sprite.position.x = sprite.userData.baseX + game.time * (sprite.userData.drift ?? 8);
    sprite.material.color.set(tint);
  }
  for (const shadow of cloudShadows) {
    shadow.position.x = shadow.userData.baseX + game.time * 8;
  }
  // Volcano smoke rises from the crater, drifts with the wind, and
  // fades as it climbs; each puff loops back to the crater so the
  // column never breaks. Column height 200 m.
  for (const sprite of smokeSprites) {
    const hh = (game.time * sprite.userData.rise + sprite.userData.offset) % 200;
    sprite.position.y = sprite.userData.baseY + hh;
    sprite.position.x = sprite.userData.baseX + game.time * 8 + Math.sin(game.time * 0.4 + sprite.userData.offset) * 6;
    sprite.material.opacity = 0.6 * (1 - hh / 220);
  }
  for (const buoy of buoyMeshes) {
    buoy.position.y = 0.5 + Math.sin(game.time * 1.5 + buoy.position.x * 0.05) * 1.5;
  }

  renderer.setSize(w, h, false);
  renderer.render(scene, camera);
}

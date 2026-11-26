// Harbour Run — terrain: the world the plane flies over and the
// ground it can hit. One set of numbers drives both the physics
// (groundHeightAt) and the drawing (render.js), so the rock you
// see is the rock you crash into — plus a 10 m safety margin on
// the volcanoes, so the drawn rock never pokes through the
// physical surface.

import { ISLANDS, MOUNTAINS, RUNWAYS, clamp } from './config.js';
import { makeRandom } from './random.js';

export const VOLCANO_RIM_U = 0.35; // crater rim at 35% of the base radius
const BOWL_DEPTH = 0.13; // crater bowl depth, as a fraction of height

// --- Coast wobble -------------------------------------------------
// Each island's shoreline wobbles with three seeded sine harmonics.
// The SAME wobble is used by the height test and by the drawing,
// so the painted coast and the computed coast are one coastline.
// (An earlier version generated the wobble twice with different
// rng order and the islands were drawn up to 200 m from where the
// physics thought they were.)
const WOBBLE = ISLANDS.map((isl, i) => {
  const rng = makeRandom(20261126 + i * 977);
  return [
    { amp: 0.08, k: 3, phase: rng.range(0, Math.PI * 2) },
    { amp: 0.05, k: 5, phase: rng.range(0, Math.PI * 2) },
    { amp: 0.03, k: 7, phase: rng.range(0, Math.PI * 2) },
  ];
});

export function coastRadius(islandIndex, angle) {
  const isl = ISLANDS[islandIndex];
  let r = isl.r;
  for (const w of WOBBLE[islandIndex]) r += isl.r * w.amp * Math.sin(angle * w.k + w.phase);
  return r;
}

// Height of the island top at (x, z): flat at the island's height
// through most of the interior (so the runways sit exactly at
// thresholdAlt), then a smooth slope down to the sea at the edge.
export function islandHeightAt(x, z) {
  let best = 0;
  for (let i = 0; i < ISLANDS.length; i++) {
    const isl = ISLANDS[i];
    const dx = x - isl.x;
    const dz = z - isl.z;
    const dist = Math.hypot(dx, dz);
    const ang = Math.atan2(dz, dx);
    const edge = coastRadius(i, ang);
    const t = dist / edge;
    if (t >= 1) continue;
    let h;
    if (t <= 0.75) {
      h = isl.h;
    } else {
      const s = (t - 0.75) / 0.25;
      h = isl.h * (1 - s * s * (3 - 2 * s));
    }
    if (h > best) best = h;
  }
  return best;
}

// Volcano profile: a concave cone (steep near the top, a broad
// shoulder at the foot) with a flat-rimmed crater bowl. u is the
// fraction of the base radius from the centre.
export function volcanoHeightAt(m, d) {
  const u = d / m.base;
  if (u >= 1) return 0;
  const rimH = m.height * Math.pow(1 - VOLCANO_RIM_U, 0.65);
  if (u < VOLCANO_RIM_U) {
    // Inside the rim: the bowl floor, rising to the rim.
    return rimH - BOWL_DEPTH * m.height * (1 - u / VOLCANO_RIM_U);
  }
  return m.height * Math.pow(1 - u, 0.65);
}

// The ground the plane can hit: island + volcano (+10 m safety
// on the rock) or the sea (0).
export function groundHeightAt(x, z) {
  let h = islandHeightAt(x, z);
  let rock = 0;
  for (const m of MOUNTAINS) {
    const d = Math.hypot(x - m.x, z - m.z);
    const v = volcanoHeightAt(m, d);
    if (v > rock) rock = v;
  }
  if (rock > 0) h += rock + 10;
  return h;
}

// --- World dressing (seeded placement) ---------------------------
// Everything the renderer needs, generated once, deterministically:
// clouds hugging the volcanoes, sky clouds, trees, fields, buoys,
// and the two river paths. The river paths live HERE (single
// source) — render.js draws them and check-geo-v10.mjs measures
// them, so they can never drift apart.

export const RIVER_PATHS = [
  // Home island: west coast -> south of the runway -> east coast.
  [[-1400, 500], [-900, 300], [-400, 450], [100, 350], [600, 150], [1000, -100], [1350, -350]],
  // Far island: north-west -> south of Runway 27 -> east coast.
  [[2450, -350], [2750, -480], [3100, -600], [3450, -720], [3850, -820], [4200, -920], [4500, -1000]],
];

function nearRunway(x, z, margin) {
  for (const r of Object.values(RUNWAYS)) {
    // Runways run east-west; test against the strip rectangle.
    const dx = Math.abs(x - r.cx);
    const dz = Math.abs(z - r.cz);
    if (dx < r.length / 2 + margin && dz < r.width / 2 + margin) return true;
  }
  return false;
}

function onVolcano(x, z, margin) {
  for (const m of MOUNTAINS) {
    if (Math.hypot(x - m.x, z - m.z) < m.base + margin) return true;
  }
  return false;
}

export function generateWorld() {
  const rng = makeRandom(20261126);

  // Clouds hugging the volcanoes: 4 per mountain, on the mid-slope.
  const clouds = [];
  for (const m of MOUNTAINS) {
    for (let i = 0; i < 4; i++) {
      const u = rng.range(0.55, 0.78);
      const ang = rng.range(0, Math.PI * 2);
      const radius = m.base * (u + rng.range(0.05, 0.12));
      clouds.push({
        x: m.x + Math.cos(ang) * radius,
        y: islandHeightAt(m.x, m.z) + volcanoHeightAt(m, u * m.base),
        z: m.z + Math.sin(ang) * radius,
        r: rng.range(100, 170),
      });
    }
  }
  // Sky clouds, high up and spread wide.
  for (let i = 0; i < 18; i++) {
    clouds.push({
      x: rng.range(-3000, 5000),
      y: rng.range(650, 950),
      z: rng.range(-2800, 2800),
      r: rng.range(140, 260),
    });
  }

  // Trees: scattered + clumps, on the flat island tops, clear of
  // runways and volcano cones.
  const trees = [];
  for (let i = 0; i < ISLANDS.length; i++) {
    const isl = ISLANDS[i];
    const count = i < 2 ? 180 : 60;
    for (let n = 0; n < count; n++) {
      const ang = rng.range(0, Math.PI * 2);
      const dist = Math.sqrt(rng.next()) * isl.r * 0.72;
      const x = isl.x + Math.cos(ang) * dist;
      const z = isl.z + Math.sin(ang) * dist;
      if (nearRunway(x, z, 60) || onVolcano(x, z, 20)) continue;
      trees.push({ x, z, s: rng.range(0.7, 1.3), shade: rng.int(0, 4) });
    }
    // Clumps: 9-14 clusters of trees.
    const clumps = i < 2 ? 12 : 5;
    for (let c = 0; c < clumps; c++) {
      const ang = rng.range(0, Math.PI * 2);
      const dist = Math.sqrt(rng.next()) * isl.r * 0.7;
      const cx = isl.x + Math.cos(ang) * dist;
      const cz = isl.z + Math.sin(ang) * dist;
      if (nearRunway(cx, cz, 80) || onVolcano(cx, cz, 40)) continue;
      const n = rng.int(8, 18);
      for (let k = 0; k < n; k++) {
        trees.push({
          x: cx + rng.range(-60, 60),
          z: cz + rng.range(-60, 60),
          s: rng.range(0.7, 1.3),
          shade: rng.int(0, 4),
        });
      }
    }
  }

  // Fields: a few flat clearings in the jungle.
  const fields = [];
  for (let i = 0; i < ISLANDS.length; i++) {
    const isl = ISLANDS[i];
    const count = i === 0 ? 6 : i === 1 ? 4 : 2;
    for (let n = 0; n < count; n++) {
      const ang = rng.range(0, Math.PI * 2);
      const dist = Math.sqrt(rng.next()) * isl.r * 0.6;
      const x = isl.x + Math.cos(ang) * dist;
      const z = isl.z + Math.sin(ang) * dist;
      if (nearRunway(x, z, 90) || onVolcano(x, z, 60)) continue;
      fields.push({
        x, z,
        w: rng.range(90, 260),
        d: rng.range(70, 200),
        rot: rng.range(0, Math.PI),
        tone: rng.int(0, 5),
      });
    }
  }

  // Buoys bobbing in the sea around the islands.
  const buoys = [];
  for (let i = 0; i < ISLANDS.length; i++) {
    const isl = ISLANDS[i];
    const n = i < 2 ? 8 : 4;
    for (let k = 0; k < n; k++) {
      const ang = (k / n) * Math.PI * 2 + rng.range(-0.2, 0.2);
      const r = isl.r * rng.range(1.15, 1.5);
      buoys.push({ x: isl.x + Math.cos(ang) * r, z: isl.z + Math.sin(ang) * r });
    }
  }

  return { clouds, trees, fields, buoys, rivers: RIVER_PATHS };
}

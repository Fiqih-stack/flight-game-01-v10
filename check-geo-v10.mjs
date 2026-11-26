// Harbour Run v10 — geometry check (no browser). Measures the
// river/mountain/runway clearances and samples the flight path
// every 25 m against groundHeightAt. Run: node check-geo-v10.mjs
import { RUNWAYS, MOUNTAINS, SORTIES, METRE_TO_FEET } from './game/src/config.js';
import { groundHeightAt, RIVER_PATHS } from './game/src/terrain.js';
import { makeMission } from './game/src/missions.js';

function segPointDist(px, pz, ax, az, bx, bz) {
  const dx = bx - ax;
  const dz = bz - az;
  const len2 = dx * dx + dz * dz;
  let t = len2 ? ((px - ax) * dx + (pz - az) * dz) / len2 : 0;
  t = Math.max(0, Math.min(1, t));
  const x = ax + t * dx;
  const z = az + t * dz;
  return { d: Math.hypot(px - x, pz - z), x, z };
}

function polylineDist(px, pz, path) {
  let best = { d: Infinity, x: 0, z: 0 };
  for (let i = 0; i < path.length - 1; i++) {
    const r = segPointDist(px, pz, path[i][0], path[i][1], path[i + 1][0], path[i + 1][1]);
    if (r.d < best.d) best = r;
  }
  return best;
}

console.log('== rivers vs mountains ==');
for (let ri = 0; ri < RIVER_PATHS.length; ri++) {
  for (const m of MOUNTAINS) {
    const d = polylineDist(m.x, m.z, RIVER_PATHS[ri]);
    const coneClear = d.d - m.base;
    const skirtClear = d.d - m.base * 1.2;
    console.log(`river ${ri + 1} vs M(${m.x},${m.z}): centreline ${d.d.toFixed(0)} m, cone clears ${coneClear.toFixed(0)} m, skirt clears ${skirtClear.toFixed(0)} m`);
  }
}
console.log('== rivers vs runways ==');
for (let ri = 0; ri < RIVER_PATHS.length; ri++) {
  for (const r of Object.values(RUNWAYS)) {
    // Distance from the runway strip rectangle to the river path.
    let best = Infinity;
    for (const [x, z] of RIVER_PATHS[ri]) {
      const dx = Math.max(0, Math.abs(x - r.cx) - r.length / 2);
      const dz = Math.max(0, Math.abs(z - r.cz) - r.width / 2);
      best = Math.min(best, Math.hypot(dx, dz));
    }
    console.log(`river ${ri + 1} vs runway ${r.name}: ${best.toFixed(0)} m`);
  }
}
console.log('== course clearance (sampled every 25 m) ==');
for (let s = 0; s < SORTIES.length; s++) {
  const mission = makeMission(SORTIES[s]);
  const from = mission.from;
  const to = mission.to;
  // Path: departure runway -> each ring -> threshold.
  const pts = [{ x: from.cx, z: from.cz, alt: from.thresholdAlt * METRE_TO_FEET + 100 }];
  for (const ring of mission.rings) pts.push({ x: ring.x, z: ring.z, alt: ring.alt });
  pts.push({ x: to.cx, z: to.cz, alt: to.thresholdAlt * METRE_TO_FEET + 20 });
  let worstLeg = { c: Infinity, at: '' };
  let worstFinal = { c: Infinity, at: '' };
  for (let i = 0; i < pts.length - 1; i++) {
    const a = pts[i];
    const b = pts[i + 1];
    const len = Math.hypot(b.x - a.x, b.z - a.z);
    const steps = Math.max(1, Math.ceil(len / 25));
    for (let k = 0; k <= steps; k++) {
      const t = k / steps;
      const x = a.x + (b.x - a.x) * t;
      const z = a.z + (b.z - a.z) * t;
      const alt = a.alt + (b.alt - a.alt) * t;
      const clearance = alt - groundHeightAt(x, z) * METRE_TO_FEET;
      const isFinal = i === pts.length - 2;
      const bucket = isFinal ? worstFinal : worstLeg;
      if (clearance < bucket.c) {
        bucket.c = clearance;
        bucket.at = `(${x.toFixed(0)}, ${z.toFixed(0)}) alt ${alt.toFixed(0)} ft, ground ${(groundHeightAt(x, z) * METRE_TO_FEET).toFixed(0)} ft`;
      }
    }
  }
  console.log(`sortie ${s + 1} ${SORTIES[s].name}: worst leg ${worstLeg.c.toFixed(0)} ft at ${worstLeg.at}; worst final ${worstFinal.c.toFixed(0)} ft at ${worstFinal.at}`);
}
console.log('done');

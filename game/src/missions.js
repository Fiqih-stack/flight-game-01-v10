// Harbour Run — missions: the ring course for one sortie and the
// landing bonus. The course is a smooth S-curve from the departure
// runway to the destination runway, with the last ring as a final
// approach gate on the extended centreline.

import { RING, RUNWAYS, METRE_TO_FEET, clamp } from './config.js';

export function makeMission(def) {
  const from = RUNWAYS[def.from];
  const to = RUNWAYS[def.to];
  const rings = buildRings(def, from, to);
  return {
    def,
    from,
    to,
    rings,
    ringsPassed: 0,
    landedBonus: 0,
    done: false,
  };
}

function buildRings(def, from, to) {
  const dx = to.cx - from.cx;
  const dz = to.cz - from.cz;
  const legLen = Math.hypot(dx, dz);
  const ux = dx / legLen;
  const uz = dz / legLen;
  // Perpendicular (left of the direction of travel).
  const px = -uz;
  const pz = ux;
  const gateDist = to.length / 2 + RING.finalGateDist;
  // The last ring sits gateDist before the threshold, on the
  // extended centreline. The rest march from near departure.
  const tGate = 1 - gateDist / legLen;
  const rings = [];
  const n = def.rings;
  for (let i = 0; i < n; i++) {
    const t = 0.08 + (tGate - 0.08) * (i / Math.max(1, n - 1));
    // S-weave: gentle, so every leg is long and every turn small.
    const weave = Math.sin(t * Math.PI) * 200 + Math.sin(t * Math.PI * 2) * 140;
    const along = t * legLen;
    let x = from.cx + ux * along + px * weave * 0.5;
    let z = from.cz + uz * along + pz * weave * 0.5;
    // Triangle altitude arc: climb to the peak mid-course, then
    // descend toward the final gate.
    let alt;
    if (i === n - 1) {
      x = to.cx - ux * gateDist;
      z = to.cz - uz * gateDist;
      alt = to.thresholdAlt * METRE_TO_FEET + RING.finalGateAlt;
    } else {
      const arc = t < 0.5 ? t / 0.5 : (1 - t) / 0.5;
      alt = 150 + arc * (RING.peakAlt - 150);
    }
    rings.push({ x, z, alt, passed: false });
  }
  return rings;
}

// How far the plane is from a ring's centre (metres, 3D).
export function ringDistance(plane, ring) {
  const dx = plane.x - ring.x;
  const dz = plane.z - ring.z;
  const dy = (plane.alt - ring.alt) * 0.3048;
  return Math.hypot(dx, dz, dy);
}

// Landing bonus: a clean landing on the centreline with a gentle
// sink and fuel to spare pays the most. Rougher or more off-line
// landings pay less, but a landing is always worth something.
export function landingBonus(plane, runway, fuel) {
  const centre = centrelineOffset(plane, runway);
  const sink = Math.abs(plane.vs);
  let bonus = 450;
  bonus -= Math.min(120, Math.abs(centre) * 2.2);
  bonus -= Math.min(80, Math.max(0, sink - 250) * 0.15);
  bonus += Math.min(40, fuel * 0.4);
  return Math.max(180, Math.round(bonus));
}

// Lateral distance from the runway centreline (metres, signed).
export function centrelineOffset(plane, runway) {
  // Runways run east-west: the centreline is the line z = cz.
  return plane.z - runway.cz;
}

// Is the plane over the runway strip (for a legal touchdown)?
export function overStrip(plane, runway) {
  const along = plane.x - runway.cx;
  const across = plane.z - runway.cz;
  return Math.abs(along) <= runway.length / 2 + 40 &&
    Math.abs(across) <= runway.width / 2 + 12;
}

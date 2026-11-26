// Harbour Run — the seaplane: its state and how it flies.
// Units: metres on the ground, feet in the air, knots for speed,
// degrees for heading/pitch/bank, seconds of game time.

import { FLIGHT, METRE_TO_FEET, FEET_TO_METRE, clamp, degToRad } from './config.js';
import { groundHeightAt } from './terrain.js';

export function makePlane() {
  return {
    x: 0, z: 0, alt: 0,          // alt in feet
    heading: 90, pitch: 0, bank: 0,
    speed: 0, vs: 0,             // vs in feet per minute
    throttle: 0,
    fuel: 100, damage: 0,
    airborne: false, onGround: true, wasAirborne: false,
    stalled: false,
  };
}

// Put the plane somewhere exact (sortie starts, screenshot staging).
export function placePlane(plane, x, z, altFt, heading, speedKt) {
  plane.x = x;
  plane.z = z;
  plane.alt = altFt;
  plane.heading = heading;
  plane.speed = speedKt;
  plane.pitch = 0;
  plane.bank = 0;
  plane.vs = 0;
  plane.airborne = altFt > groundHeightAt(x, z) * METRE_TO_FEET + 2;
  plane.onGround = !plane.airborne;
  plane.wasAirborne = plane.airborne;
}

// Start a sortie on the departure runway: 350 m from the centre
// along the runway heading, 2 ft above the ground under the wheels
// (never UNDER the ground — that once wedged a plane on the runway
// with full throttle and zero speed until the tank ran dry).
export function startOnRunway(plane, runway, fuel) {
  const along = runway.heading === 90 ? -350 : 350;
  const x = runway.cx + along;
  const z = runway.cz;
  plane.fuel = fuel;
  plane.damage = 0;
  plane.throttle = 0;
  plane.speed = 0;
  plane.pitch = 0;
  plane.bank = 0;
  plane.vs = 0;
  plane.heading = runway.heading;
  placePlane(plane, x, z, groundHeightAt(x, z) * METRE_TO_FEET + 2, runway.heading, 0);
  plane.airborne = false;
  plane.onGround = true;
  plane.wasAirborne = false;
  plane.stalled = false;
}

// One simulation step. `ctl` is the control state (see input.js):
// pitch (-1..1, +1 = nose up), roll (-1..1, +1 = bank right),
// throttleUp/throttleDown booleans, brake, and the wind in knots
// pushing from the side. Returns nothing; the plane is mutated.
export function stepPlane(plane, ctl, dt, windKt) {
  // Throttle: W/S move it, but never up on an empty tank.
  if (ctl.throttleUp && plane.fuel > 0) {
    plane.throttle = clamp(plane.throttle + FLIGHT.throttleStep * dt, 0, 1);
  }
  if (ctl.throttleDown) {
    plane.throttle = clamp(plane.throttle - FLIGHT.throttleStep * dt, 0, 1);
  }
  if (plane.fuel <= 0) {
    plane.throttle = Math.max(0, plane.throttle - FLIGHT.throttleStep * dt);
  }

  // Fuel burns with throttle.
  if (plane.throttle > 0 && plane.fuel > 0) {
    plane.fuel = Math.max(0, plane.fuel - plane.throttle * 0.74 * dt);
  }

  // Speed chases its throttle target; the brake drags it down.
  const target = FLIGHT.minSpeed + plane.throttle * (FLIGHT.maxSpeed - FLIGHT.minSpeed);
  let speed = plane.speed + (target - plane.speed) * Math.min(1, FLIGHT.speedApproach * dt);
  if (ctl.brake) speed = Math.max(FLIGHT.minSpeed, speed - 40 * dt);
  plane.speed = speed;

  // Pitch and bank chase the stick. Pitch chases SLOWER (1.5/s)
  // than bank (2.5/s): a seaplane's pitch must not snap, and a
  // fast pitch chase makes each key press swing the nose too
  // far, so the touchdown sink spikes over the 900 fpm crash
  // limit even on a gentle average descent (runs 14-17: sank
  // 932-990 fpm on a ~-440 fpm average). A slower pitch chase
  // shrinks the per-press swing and the spike.
  const pitchTarget = ctl.pitch * FLIGHT.pitchMax;
  plane.pitch += (pitchTarget - plane.pitch) * Math.min(1, 1.5 * dt);
  const rollTarget = ctl.roll * FLIGHT.rollMax;
  plane.bank += (rollTarget - plane.bank) * Math.min(1, 2.5 * dt);

  // A stall is slow + nose-up + airborne.
  plane.stalled = plane.airborne && plane.speed < FLIGHT.stallSpeed && plane.pitch > 2;

  // Vertical speed: pitch converts speed into climb; a stalled
  // plane sinks hard. Level flight at pitch 0 holds altitude.
  let vsFps;
  if (plane.stalled) {
    vsFps = -52; // ≈ −3,150 fpm
  } else {
    vsFps = Math.sin(degToRad(plane.pitch)) * plane.speed * 1.68781;
  }
  // On the ground, no climb until the wings lift the plane.
  if (plane.onGround && plane.speed < 62) vsFps = 0;
  plane.vs = vsFps * 60;

  // Heading turns with bank.
  plane.heading = (plane.heading + plane.bank * 0.045 * plane.speed * dt * 0.12 + 360) % 360;

  // Crosswind: a steady wind from the south, blowing north (+Z).
  // Every leg flies east-west, so it is always a crosswind and the
  // pilot must crab to hold the centreline. The 0.35 factor is the
  // plane's mass resisting the push.
  if (windKt) {
    plane.z += windKt * 0.514444 * 0.35 * dt;
  }

  // Move.
  const hdg = degToRad(plane.heading);
  const dist = plane.speed * 1.68781 * dt; // knots -> ft/s
  plane.x += Math.sin(hdg) * dist * FEET_TO_METRE;
  plane.z += Math.cos(hdg) * dist * FEET_TO_METRE;
  plane.alt += vsFps * dt;

  // Ground contact.
  const groundFt = groundHeightAt(plane.x, plane.z) * METRE_TO_FEET;
  if (plane.alt <= groundFt + 2) {
    plane.alt = groundFt + 2;
    if (!plane.onGround) {
      // Any airborne-to-ground transition is a touchdown. The
      // old guard (vs < -30 fpm or speed < stall) refused gentle
      // touchdowns, so a plane that flared and floated onto the
      // runway at ~0 fpm never counted as landed and taxied
      // forever (v10 campaign run 1 and 2: 25 min, no landing).
      // A low fly-by that actually touches the ground IS a
      // landing (or a crash, judged in main.js); the takeoff
      // roll is already excluded because the plane starts
      // onGround, so no transition fires for it.
      plane.touchdown = { sink: -plane.vs, speed: plane.speed };
    }
    plane.onGround = true;
    plane.airborne = false;
    if (plane.speed < 62) plane.vs = 0;
  } else {
    plane.onGround = false;
    if (plane.alt > groundFt + 30) plane.airborne = true;
  }
  if (plane.airborne) plane.wasAirborne = true;
}

// Harbour Run — config: every number the game is tuned by.
// One place for constants so the flight model, the world and the
// renderer never disagree about a value.

export const METRE_TO_FEET = 1 / 0.3048;
export const FEET_TO_METRE = 0.3048;

// Flight model (knots, feet, degrees, seconds of game time).
export const FLIGHT = {
  minSpeed: 45,        // slowest the plane can fly
  maxSpeed: 185,       // flat out, full throttle
  stallSpeed: 58,      // below this, nose-up means a stall
  pitchMax: 12,        // degrees of pitch authority
  rollMax: 55,         // degrees of bank authority
  throttleStep: 0.5,   // throttle change per game-second
  speedApproach: 0.55, // how fast speed chases its target
  landingMaxSpeed: 105, // touchdown above this is a crash
  landingMaxSink: 620,  // sink (fpm) above this is a hard landing
  damageHardLanding: 34,
  crashSink: 900,       // sink (fpm) above this at touchdown: totalled
  crashSpeedMargin: 55, // touchdown above landingMaxSpeed + this: totalled
  dtCap: 0.1,           // longest single simulation step
};

// The world: two runways (east-west), four islands, four volcanoes.
export const RUNWAYS = {
  home: { name: '09', cx: 150, cz: 60, heading: 90, length: 900, width: 46, thresholdAlt: 26 },
  far: { name: '27', cx: 3350, cz: -850, heading: 270, length: 820, width: 46, thresholdAlt: 34 },
};

export const ISLANDS = [
  { x: 0, z: 0, r: 1500, h: 26, name: 'Home' },
  { x: 3400, z: -900, r: 1200, h: 34, name: 'Far' },
  { x: 1700, z: 1400, r: 620, h: 14, name: 'Palm Islet' },
  { x: -1400, z: -1500, r: 480, h: 58, name: 'Rock Islet' },
];

// (x, z, base radius, height). All four are volcanoes (threshold 350 m).
export const MOUNTAINS = [
  { x: -700, z: -520, base: 420, height: 500 },
  { x: 420, z: 770, base: 350, height: 400 },
  { x: 2950, z: -1850, base: 370, height: 460 },
  { x: -1500, z: -1600, base: 320, height: 420 },
];

// The campaign: three sorties, dawn to dusk.
export const SORTIES = [
  {
    name: 'First Light', rings: 4, fuel: 100, wind: 0, hour: 6.5,
    from: 'home', to: 'far',
    brief: 'Dawn mail run. Four rings, then land Runway 27 on the far island.',
  },
  {
    name: 'Crosswind Mail', rings: 5, fuel: 88, wind: 14, hour: 11.0,
    from: 'far', to: 'home',
    brief: 'Midday post. Five rings in a 14 kt crosswind, then land Runway 09 at home.',
  },
  {
    name: 'Storm Courier', rings: 6, fuel: 82, wind: 18, hour: 17.5,
    from: 'home', to: 'far',
    brief: 'Dusk courier. Six rings in an 18 kt wind, then land Runway 27 at dusk.',
  },
];

export const RING = {
  radius: 46,        // the hoop itself
  passMargin: 12,    // how far outside the hoop still counts
  score: 140,        // points per ring
  peakAlt: 800,      // feet, the top of the altitude arc
  finalGateDist: 700, // metres before the threshold for the last ring
  finalGateAlt: 350,  // feet above the threshold for the last ring
};

// Sky, sun and dusk colours.
export const COLOURS = {
  skyTop: '#7ec3ee',
  skyMid: '#a8d8f0',
  skyLow: '#dceef7',
  duskTop: '#3a3f6e',
  duskMid: '#e07a4a',
  duskLow: '#f7c47e',
  sea: 0x1d6ea6,
  fogNear: 2200,
  fogFar: 12000,
};

export function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

export function lerp(a, b, t) {
  return a + (b - a) * t;
}

export function degToRad(d) {
  return (d * Math.PI) / 180;
}

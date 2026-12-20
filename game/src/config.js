// Emberline tuning: aircraft numbers, mission cards and difficulty presets.
// All distances are metres, speeds metres per second, angles radians unless noted.

export const VIEW = { width: 1280, height: 800, fov: 1.12 };

export const PLANE = {
  stallSpeed: 26,        // below this the wing stops holding the nose up
  cruiseSpeed: 62,
  maxSpeed: 118,         // airframe complains past here
  climbRate: 0.62,       // pitch authority, rad/s at full deflection
  bankRate: 1.9,         // roll-in speed, rad/s
  maxBank: 1.05,         // about 60 degrees
  turnGain: 0.42,        // heading change per radian of bank
  thrust: 15.5,          // acceleration at full throttle, m/s^2
  drag: 0.0026,          // quadratic drag coefficient
  gravityPull: 9.8,      // speed traded for height when climbing / diving
  fuelBurn: 0.55,        // litres per second at full throttle
  tankLitres: 210,
};

export const DIFFICULTIES = [
  { id: 'cadet', name: 'Cadet', wind: 1.5, gust: 0.6, fuel: 1.25, scoreMul: 1.0,
    blurb: 'Calm air, full tanks, forgiving pads.' },
  { id: 'pilot', name: 'Pilot', wind: 4.5, gust: 2.2, fuel: 1.0, scoreMul: 1.5,
    blurb: 'A working breeze off the water. Mind the drift.' },
  { id: 'ace', name: 'Ace', wind: 8.0, gust: 4.5, fuel: 0.8, scoreMul: 2.2,
    blurb: 'Storm edge, thin fuel, tight pads. For steady hands.' },
];

// The three contracts the Emberline office offers each night.
export const MISSIONS = [
  {
    id: 'cargo', name: 'Cargo Run', kind: 'drop',
    brief: 'Four crates for the island pads. Line up, slow down, let go — ' +
           'the closer to the lit circle, the better the pay. Then bring her home.',
    targets: ['pad-kestrel', 'pad-marrow', 'pad-sable', 'pad-orrin'],
    parTime: 300, basePay: 400,
  },
  {
    id: 'beacon', name: 'Beacon Tour', kind: 'ring',
    brief: 'The lighthouse keepers want their lamps checked. Thread every light ring ' +
           'in order, low over the water, and land before the oil runs thin.',
    targets: ['ring-1', 'ring-2', 'ring-3', 'ring-4', 'ring-5', 'ring-6'],
    parTime: 330, basePay: 460,
  },
  {
    id: 'storm', name: 'Storm Mail', kind: 'drop',
    brief: 'Medicine for three storm-cut islands, and the weather is already here. ' +
           'Gusts will shove the crates — drop early, drop upwind, get home.',
    targets: ['pad-sable', 'pad-orrin', 'pad-kestrel'],
    parTime: 270, basePay: 620, storm: true,
  },
];

export const CONTROLS = [
  ['A / D or ← →', 'bank and turn'],
  ['W / S or ↑ ↓', 'nose down / nose up'],
  ['Shift / Ctrl', 'throttle up / down'],
  ['Mouse drag', 'steer (wheel = throttle)'],
  ['Space', 'drop cargo crate'],
  ['C', 'chase / cockpit camera'],
  ['P', 'pause'],
  ['M', 'mute'],
  ['R', 'restart sortie'],
];

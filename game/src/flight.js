// The aircraft: a twin-prop night freighter with honest energy trading.
// Pitching up costs speed, diving buys it back, banking turns and sinks,
// and below stall speed the nose drops whether the pilot likes it or not.

import { PLANE } from './config.js';
import { terrainHeight, RUNWAY } from './world.js';

export function newFlight() {
  return {
    x: 0, y: -1750, z: 245,          // on final approach south of Emberholm
    heading: 0,                       // radians, 0 = north, clockwise
    pitch: 0, bank: 0,
    speed: 58, throttle: 0.62,
    fuel: PLANE.tankLitres, hull: 100,
    onGround: false, crashed: false, landed: false,
    stallWarn: false, overWarn: false, shake: 0,
    propPhase: 0, time: 0,
  };
}

// controls: { pitch: -1..1 (positive = nose up), bank: -1..1, throttleDelta }
// wind: { x, y } m/s. Returns events that happened this step.
export function stepFlight(f, controls, wind, dt) {
  const events = [];
  if (f.crashed) return events;
  f.time += dt;
  f.propPhase += dt * (6 + f.throttle * 46);

  f.throttle = clamp(f.throttle + controls.throttleDelta * dt, 0, 1);
  if (f.fuel <= 0) { f.fuel = 0; }
  const engineOn = f.fuel > 0;
  if (engineOn && !f.onGround) {
    f.fuel = Math.max(0, f.fuel - PLANE.fuelBurn * (0.25 + f.throttle) * dt);
  }

  const authority = clamp(f.speed / PLANE.cruiseSpeed, 0.35, 1.25);
  const stalled = f.speed < PLANE.stallSpeed && !f.onGround;
  f.stallWarn = stalled;

  // pitch: stick input, plus the stall dropping the nose on its own
  const pitchTarget = stalled ? -0.34 : controls.pitch * 0.5;
  f.pitch += clamp(pitchTarget - f.pitch, -PLANE.climbRate * authority * dt * 2.2,
                   PLANE.climbRate * authority * dt * 2.2);
  f.pitch = clamp(f.pitch, -0.62, 0.55);

  // bank and the turn it buys; steep banks bleed height
  const bankTarget = controls.bank * PLANE.maxBank;
  f.bank += clamp(bankTarget - f.bank, -PLANE.bankRate * dt, PLANE.bankRate * dt);
  if (!f.onGround) {
    f.heading = wrapAngle(f.heading + Math.sin(f.bank) * PLANE.turnGain *
                          (PLANE.cruiseSpeed / Math.max(30, f.speed)) * dt * 1.9);
  }

  // energy: thrust against drag, gravity along the flight path
  const thrust = engineOn ? f.throttle * PLANE.thrust : 0;
  const drag = PLANE.drag * f.speed * f.speed * (1 + Math.abs(f.bank) * 0.55);
  const alongPath = -Math.sin(f.pitch) * PLANE.gravityPull;
  f.speed = Math.max(0, f.speed + (thrust - drag + alongPath) * dt);
  f.overWarn = f.speed > PLANE.maxSpeed;
  if (f.overWarn) {
    f.hull = Math.max(0, f.hull - dt * 2.2);
    f.shake = Math.max(f.shake, 0.35);
    if (f.hull <= 0) { f.crashed = true; events.push('broke-up'); }
  }
  if (stalled) f.shake = Math.max(f.shake, 0.5);

  const sinkFromBank = (1 - Math.cos(f.bank)) * 14;
  // induced sink: slow flight settles whether the nose is up or not
  const sinkFromSpeed = Math.max(0, 54 - f.speed) * 0.22;
  const vx = Math.sin(f.heading) * Math.cos(f.pitch) * f.speed + wind.x;
  const vy = Math.cos(f.heading) * Math.cos(f.pitch) * f.speed + wind.y;
  const vz = Math.sin(f.pitch) * f.speed - sinkFromBank - sinkFromSpeed - (stalled ? 5 : 0);

  if (f.onGround) {
    // rolling on the strip: steering fades in with speed, brakes bite gently
    f.heading = wrapAngle(f.heading + controls.bank * dt * clamp(f.speed / 40, 0, 1) * 0.5);
    f.speed = Math.max(0, f.speed + ((engineOn ? f.throttle * 9 : 0) - 2.6 - f.speed * 0.05) * dt);
    f.x += Math.sin(f.heading) * f.speed * dt;
    f.y += Math.cos(f.heading) * f.speed * dt;
    f.z = terrainHeight(f.x, f.y) + 3;
    f.pitch *= 0.9; f.bank *= 0.85;
    if (f.speed > 44 && controls.pitch > 0.35) {
      f.onGround = false; f.landed = false; f.pitch = 0.18;
      events.push('lift-off');
    }
    return events;
  }

  f.x += vx * dt; f.y += vy * dt; f.z += vz * dt;
  f.shake = Math.max(0, f.shake - dt * 1.6);

  // ground contact: runway, hillside or sea
  const ground = terrainHeight(f.x, f.y);
  if (f.z <= ground + 3) {
    const onRunway = Math.abs(f.x - RUNWAY.x) < RUNWAY.width / 2 + 8 &&
                     Math.abs(f.y - RUNWAY.y) < RUNWAY.length / 2;
    const headingErr = Math.min(angleDiff(f.heading, 0), angleDiff(f.heading, Math.PI));
    const gentle = vz > -6.5 && Math.abs(f.bank) < 0.32 && f.speed < 78;
    if (ground < 1) {
      f.crashed = true; events.push('ditched');
    } else if (onRunway && gentle && headingErr < 0.35) {
      f.onGround = true; f.landed = true; f.z = ground + 3;
      events.push(vz > -2.2 ? 'greased-it' : 'landed');
    } else if (gentle && ground > 2 && f.speed < 52) {
      // a rough field landing: survivable, expensive
      f.onGround = true; f.landed = true; f.z = ground + 3;
      f.hull = Math.max(1, f.hull - 34);
      events.push('rough-landing');
    } else {
      f.crashed = true;
      events.push(onRunway ? 'crashed-runway' : 'crashed-terrain');
    }
  }
  if (f.z > 1600) f.z = 1600;
  return events;
}

export function clamp(v, lo, hi) { return Math.min(hi, Math.max(lo, v)); }
export function wrapAngle(a) {
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}
export function angleDiff(a, b) { return Math.abs(wrapAngle(a - b)); }
export function headingDeg(f) {
  return ((f.heading * 180 / Math.PI) % 360 + 360) % 360;
}

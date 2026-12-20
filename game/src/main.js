// Emberline — Night Freight over the Shattered Coast.
// A dusk cargo-flying game: drop crates on lit island pads, thread the
// lighthouse rings, mind fuel, hull and weather, and bring the freighter
// home to the Emberholm strip. Keyboard and mouse, no network, no assets.

import { VIEW, MISSIONS, DIFFICULTIES, PLANE } from './config.js';
import { targetById, terrainHeight } from './world.js';
import { newFlight, stepFlight, clamp, wrapAngle } from './flight.js';
import { drawScene } from './render.js';
import { drawHud, drawTitle, drawPause, drawDebrief } from './hud.js';
import { Input } from './input.js';
import { SoundBank } from './audio.js';
import { shotFromUrl, applyShot } from './shots.js';

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
canvas.width = VIEW.width;
canvas.height = VIEW.height;

function fitCanvas() {
  const scale = Math.min(window.innerWidth / VIEW.width, window.innerHeight / VIEW.height);
  canvas.style.width = `${Math.floor(VIEW.width * scale)}px`;
  canvas.style.height = `${Math.floor(VIEW.height * scale)}px`;
}
window.addEventListener('resize', fitCanvas);
fitCanvas();

class Game {
  constructor() {
    this.input = new Input(canvas);
    this.sound = new SoundBank();
    this.state = 'title';            // title | flying | paused | debrief
    this.time = 0;
    this.missionIndex = 0;
    this.difficultyIndex = 1;
    this.camera = 'chase';
    this.flight = newFlight();
    this.controls = { pitch: 0, bank: 0, throttleDelta: 0 };
    this.crates = [];
    this.cratesAboard = 0;
    this.doneTargets = new Set();
    this.targetIndex = 0;
    this.target = null;
    this.score = 0;
    this.elapsed = 0;
    this.banner = '';
    this.bannerUntil = 0;
    this.debrief = null;
    this.bestScore = Number(localStorage.getItem('emberline-best') || 0);
    this.warnCooldown = 0;
    // attract mode: the freighter circles the coast behind the title card
    Object.assign(this.flight, { x: -1900, y: -2100, z: 520, heading: 0.72,
                                 bank: -0.22, speed: 66, throttle: 0.68 });
  }

  get mission() { return MISSIONS[this.missionIndex]; }
  get difficulty() { return DIFFICULTIES[this.difficultyIndex]; }
  get storm() { return Boolean(this.mission.storm) && this.state !== 'title'; }

  get objectiveText() {
    if (!this.target) return '';
    const total = this.mission.targets.length;
    const done = Math.min(this.targetIndex, total);
    if (this.target.id === 'home') return 'All delivered — land on the Emberholm strip';
    if (this.mission.kind === 'ring') return `Ring ${done + 1} of ${total}: ${this.target.name}`;
    return `Crate ${done + 1} of ${total}: ${this.target.name} · ${this.cratesAboard} aboard`;
  }

  say(message, seconds = 4.5) {
    this.banner = message;
    this.bannerUntil = this.time + seconds;
  }

  startSortie() {
    this.flight = newFlight();
    this.flight.fuel = PLANE.tankLitres * this.difficulty.fuel;
    this.state = 'flying';
    this.crates = [];
    this.doneTargets = new Set();
    this.targetIndex = 0;
    this.score = 0;
    this.elapsed = 0;
    this.debrief = null;
    this.cratesAboard = this.mission.kind === 'drop' ? this.mission.targets.length + 2 : 0;
    this.refreshTarget();
    this.say(`${this.mission.name} — ${this.objectiveText}`, 6);
  }

  refreshTarget() {
    const ids = this.mission.targets;
    if (this.targetIndex < ids.length) {
      this.target = targetById(ids[this.targetIndex]);
    } else {
      this.target = { id: 'home', name: 'Emberholm Strip', x: 0, y: 0, z: 26, kind: 'home' };
    }
  }

  windNow() {
    const d = this.difficulty;
    const stormBoost = this.mission.storm ? 1.7 : 1;
    const base = d.wind * stormBoost;
    const gust = Math.sin(this.time * 0.7) * d.gust + Math.sin(this.time * 2.3 + 1.7) * d.gust * 0.55;
    const dir = 2.25 + Math.sin(this.time * 0.05) * 0.4; // off the south-west water
    const mag = base + gust * stormBoost;
    return { x: Math.sin(dir) * mag, y: Math.cos(dir) * mag };
  }

  dropCrate() {
    const f = this.flight;
    if (this.mission.kind !== 'drop' || this.cratesAboard <= 0 || f.onGround || f.crashed) return;
    this.cratesAboard--;
    this.crates.push({
      x: f.x, y: f.y, z: f.z - 4,
      vx: Math.sin(f.heading) * f.speed * 0.92,
      vy: Math.cos(f.heading) * f.speed * 0.92,
      vz: Math.sin(f.pitch) * f.speed,
      age: 0, landed: false,
    });
    this.sound.dropWhoosh();
    this.say('Crate away — watch the drift', 2.6);
  }

  stepCrates(dt) {
    const wind = this.windNow();
    for (const crate of this.crates) {
      if (crate.landed) continue;
      crate.age += dt;
      const chute = crate.age > 0.85;
      crate.vz += (chute ? (-6.2 - crate.vz) * 2.4 * dt : -9.8 * dt);
      const drift = chute ? 1 : 0.25;
      crate.vx += (wind.x * drift - crate.vx) * (chute ? 0.55 : 0.08) * dt;
      crate.vy += (wind.y * drift - crate.vy) * (chute ? 0.55 : 0.08) * dt;
      crate.x += crate.vx * dt;
      crate.y += crate.vy * dt;
      crate.z += crate.vz * dt;
      const ground = Math.max(0, terrainHeight(crate.x, crate.y));
      if (crate.z <= ground + 1) {
        crate.z = ground + 1;
        crate.landed = true;
        this.crateLanded(crate);
      }
    }
  }

  crateLanded(crate) {
    const t = this.target;
    this.sound.thud(false);
    if (!t || t.kind !== 'pad') return;
    const dist = Math.hypot(crate.x - t.x, crate.y - t.y);
    const perCrate = this.mission.basePay / this.mission.targets.length;
    if (dist <= t.r * 0.32) {
      this.addScore(perCrate + 90, `Bullseye at ${t.name}! +${Math.round(perCrate + 90)}`);
      this.sound.chime();
      this.advanceTarget();
    } else if (dist <= t.r) {
      this.addScore(perCrate + 40, `On the pad at ${t.name}. +${Math.round(perCrate + 40)}`);
      this.sound.chime();
      this.advanceTarget();
    } else if (dist <= t.r * 2.2) {
      this.addScore(perCrate * 0.55, `Rough delivery near ${t.name} — the crew will haul it in.`);
      this.advanceTarget();
    } else if (terrainHeight(crate.x, crate.y) < 1) {
      this.say('Crate in the sea. The fish send their thanks.', 4);
      this.checkOutOfCrates();
    } else {
      this.say(`Missed ${t.name} by ${Math.round(dist)} m — line up another pass.`, 4);
      this.checkOutOfCrates();
    }
  }

  checkOutOfCrates() {
    if (this.cratesAboard <= 0 && this.targetIndex < this.mission.targets.length) {
      this.say('No crates left aboard — bring her home for what pay remains.', 6);
      this.targetIndex = this.mission.targets.length;
      this.refreshTarget();
    }
  }

  addScore(points, message) {
    const gained = Math.round(points * this.difficulty.scoreMul);
    this.score += gained;
    if (message) this.say(message.replace(/\+\d+/, `+${gained}`), 4.5);
  }

  advanceTarget() {
    if (this.target) this.doneTargets.add(this.target.id);
    this.targetIndex++;
    this.refreshTarget();
    if (this.target.id === 'home') this.say('All delivered. Home to Emberholm — mind the strip.', 6);
  }

  checkRing() {
    const t = this.target;
    if (!t || t.kind !== 'ring') return;
    const f = this.flight;
    const dist = Math.hypot(f.x - t.x, f.y - t.y, f.z - t.z);
    if (dist < t.r) {
      const perRing = this.mission.basePay / this.mission.targets.length;
      const bonus = Math.round((1 - dist / t.r) * 70);
      this.addScore(perRing + bonus, `${t.name} threaded! +${Math.round(perRing + bonus)}`);
      this.sound.ringPass();
      this.advanceTarget();
    }
  }

  finishSortie(success, how) {
    const f = this.flight;
    const delivered = Math.min(this.targetIndex, this.mission.targets.length);
    const total = this.mission.targets.length;
    let timeBonus = 0, conditionBonus = 0;
    if (success) {
      timeBonus = Math.max(0, Math.round((this.mission.parTime - this.elapsed) * 0.9));
      conditionBonus = Math.round(f.hull * 1.1 + f.fuel * 0.5);
      this.score += Math.round((timeBonus + conditionBonus) * this.difficulty.scoreMul);
      if (how === 'greased-it') this.score += 60;
    }
    const frac = total ? delivered / total : 0;
    const grade = !success && frac < 0.5 ? '—'
      : frac >= 1 && f.hull > 88 && success ? 'S'
      : frac >= 1 && success ? 'A'
      : frac >= 0.66 ? 'B'
      : frac >= 0.34 ? 'C' : 'D';
    const titles = {
      'greased-it': ['Greased it.', 'The office felt that landing through the floorboards — barely.'],
      'landed': ['Home again.', 'Emberline thanks you. The kettle is already on.'],
      'ditched': ['Ditched in the dark water.', 'The boat crew fished you out. The freight was less lucky.'],
      'crashed-terrain': ['Into the hillside.', 'The coast keeps what it catches.'],
      'crashed-runway': ['Broke her on the strip.', 'So close to the kettle. So far.'],
      'broke-up': ['She came apart up there.', 'Overspeed is a debt the airframe always collects.'],
    };
    const [title, subtitle] = titles[how] || titles.landed;
    const mins = Math.floor(this.elapsed / 60), secs = Math.floor(this.elapsed % 60);
    this.debrief = {
      success, title, subtitle, grade,
      lines: [
        [`${this.mission.kind === 'ring' ? 'Rings threaded' : 'Crates delivered'}`, `${delivered} / ${total}`],
        ['Sortie time', `${mins}:${String(secs).padStart(2, '0')}  (par ${Math.floor(this.mission.parTime / 60)}:${String(this.mission.parTime % 60).padStart(2, '0')})`],
        ['Time bonus', success ? `+${timeBonus}` : '—'],
        ['Hull & fuel bonus', success ? `+${conditionBonus}` : '—'],
        ['Hull remaining', `${Math.round(f.hull)}%`],
        ['Fuel remaining', `${Math.round(f.fuel)} L`],
      ],
    };
    this.state = 'debrief';
    if (this.score > this.bestScore) {
      this.bestScore = this.score;
      localStorage.setItem('emberline-best', String(this.bestScore));
    }
  }

  handleEvents(events) {
    for (const ev of events) {
      if (ev === 'greased-it' || ev === 'landed') {
        this.sound.thud(false);
        if (this.targetIndex >= this.mission.targets.length) {
          this.finishSortie(true, ev);
        } else {
          this.say('Down safe. Refuel and repair here, then take off again.', 6);
        }
      } else if (ev === 'rough-landing') {
        this.sound.thud(true);
        this.say('Rough field landing — hull took the bill. Throttle up to climb out.', 6);
      } else if (ev === 'lift-off') {
        this.say('Airborne again.', 2.5);
      } else if (['ditched', 'crashed-terrain', 'crashed-runway', 'broke-up'].includes(ev)) {
        this.sound.thud(true);
        this.finishSortie(false, ev);
      }
    }
  }

  update(dt) {
    this.time += dt;
    const actions = this.input.takeActions();
    for (const action of actions) this.handleAction(action);

    if (this.state === 'title') {
      // gentle attract circuit
      const f = this.flight;
      f.heading = wrapAngle(f.heading + dt * 0.055);
      f.bank += (-0.24 - f.bank) * dt;
      f.x += Math.sin(f.heading) * f.speed * dt;
      f.y += Math.cos(f.heading) * f.speed * dt;
      f.z += Math.sin(this.time * 0.4) * dt * 3;
      f.propPhase += dt * 34;
      return;
    }
    if (this.state !== 'flying') return;

    this.elapsed += dt;
    this.controls = this.input.controls();
    const events = stepFlight(this.flight, this.controls, this.windNow(), dt);
    this.handleEvents(events);
    this.stepCrates(dt);
    this.checkRing();

    // parked on the home strip: the ground crew refuels and patches
    const f = this.flight;
    if (f.onGround && f.speed < 4 && Math.abs(f.x) < 200 && Math.abs(f.y) < 500) {
      f.fuel = Math.min(PLANE.tankLitres * this.difficulty.fuel, f.fuel + dt * 26);
      f.hull = Math.min(100, f.hull + dt * 7);
    }
    // stall / overspeed buzzer, throttled
    this.warnCooldown -= dt;
    if ((f.stallWarn || f.overWarn) && this.warnCooldown <= 0) {
      this.sound.warning();
      this.warnCooldown = 0.85;
    }
    this.sound.engine(f.throttle, f.speed, f.onGround);
  }

  handleAction(action) {
    this.sound.ensure();
    if (action === 'mute') {
      const muted = this.sound.toggleMute();
      if (this.state === 'flying') this.say(muted ? 'Sound off' : 'Sound on', 2);
      return;
    }
    if (this.state === 'title') {
      if (action.startsWith('pick-')) {
        const n = Number(action.slice(5));
        if (n >= 1 && n <= MISSIONS.length) this.missionIndex = n - 1;
      } else if (action === 'confirm' || action === 'click') {
        // clicks select cards; Enter (or a second click on the chosen card) flies
        if (action === 'confirm') this.startSortie();
        else this.titleClick();
      }
      return;
    }
    if (this.state === 'flying') {
      if (action === 'drop') this.dropCrate();
      else if (action === 'camera') {
        this.camera = this.camera === 'chase' ? 'cockpit' : 'chase';
        this.say(this.camera === 'cockpit' ? 'Cockpit view' : 'Chase view', 1.8);
      } else if (action === 'pause') this.state = 'paused';
      else if (action === 'restart') this.startSortie();
      return;
    }
    if (this.state === 'paused') {
      if (action === 'pause') this.state = 'flying';
      else if (action === 'restart') this.startSortie();
      else if (action === 'confirm') this.toTitle();
      return;
    }
    if (this.state === 'debrief') {
      if (action === 'confirm' || action === 'click') this.toTitle();
    }
  }

  titleClick() {
    const p = this.input.clickPoint;
    if (!p) return;
    MISSIONS.forEach((m, i) => {
      const x = 150 + i * 340, y = 252;
      if (p.x >= x && p.x <= x + 300 && p.y >= y && p.y <= y + 196) {
        if (this.missionIndex === i) this.startSortie();
        else this.missionIndex = i;
      }
    });
    DIFFICULTIES.forEach((d, i) => {
      const x = 290 + i * 240, y = 486;
      if (p.x >= x && p.x <= x + 210 && p.y >= y && p.y <= y + 74) this.difficultyIndex = i;
    });
  }

  toTitle() {
    this.state = 'title';
    this.flight = newFlight();
    Object.assign(this.flight, { x: -1900, y: -2100, z: 520, heading: 0.72,
                                 bank: -0.22, speed: 66, throttle: 0.68 });
    this.crates = [];
    this.target = null;
  }

  draw() {
    const cam = drawScene(ctx, this);
    if (this.state === 'title') drawTitle(ctx, this);
    else {
      drawHud(ctx, this, cam);
      if (this.state === 'paused') drawPause(ctx, this);
      if (this.state === 'debrief') drawDebrief(ctx, this);
    }
  }
}

const game = new Game();
// Losing the tab mid-sortie should not cost a hull: pause on hide.
document.addEventListener('visibilitychange', () => {
  if (document.hidden && game.state === 'flying') game.state = 'paused';
});
const shot = shotFromUrl();
if (shot) applyShot(game, shot);

let last = performance.now();
function frame(now) {
  const dt = clamp((now - last) / 1000, 0, 0.05);
  last = now;
  if (!shot) game.update(dt);
  else game.time += dt * 0.12; // near-frozen scene; lamps and props still breathe
  game.draw();
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

// A tiny handle for automated play-tests and the curious.
window.emberline = game;

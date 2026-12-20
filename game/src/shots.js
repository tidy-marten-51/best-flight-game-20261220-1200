// Deterministic screenshot scenes: ?shot=flight|title|cockpit|debrief
// freezes the simulation in a composed moment so the cover shots are real
// renders of the game's own code, reproducible on any machine.

export function shotFromUrl() {
  const params = new URLSearchParams(window.location.search);
  const shot = params.get('shot');
  return ['flight', 'title', 'cockpit', 'debrief'].includes(shot) ? shot : null;
}

export function applyShot(game, shot) {
  game.time = 42.5;
  let f = game.flight;
  if (shot === 'title') {
    game.state = 'title';
    game.missionIndex = 0;
    game.difficultyIndex = 1;
    Object.assign(f, { x: -1900, y: -2100, z: 520, heading: 0.72, pitch: 0.02,
                       bank: -0.22, speed: 66, throttle: 0.68, fuel: 168, hull: 100 });
    game.camera = 'chase';
  } else if (shot === 'flight') {
    game.startSortie();
    f = game.flight;
    // south-west of Kestrel, pad ahead under the nose, coast spread below
    Object.assign(f, { x: 1620, y: 1020, z: 395, heading: 0.66, pitch: -0.03,
                       bank: 0.16, speed: 64, throttle: 0.66, fuel: 154, hull: 100 });
    game.elapsed = 96;
    game.score = 260;
    game.banner = 'Kestrel Pad ahead — ease off and line up the drop';
    game.bannerUntil = game.time + 999;
    game.camera = 'chase';
  } else if (shot === 'cockpit') {
    game.startSortie();
    f = game.flight;
    game.targetIndex = game.mission.targets.length;
    game.refreshTarget();
    // short final into Emberholm, strip and approach lights ahead
    Object.assign(f, { x: 26, y: -1480, z: 248, heading: 0.015, pitch: -0.055,
                       bank: 0.03, speed: 47, throttle: 0.38, fuel: 88, hull: 96 });
    game.elapsed = 284;
    game.score = 640;
    game.banner = 'Short final — Emberholm strip in sight';
    game.bannerUntil = game.time + 999;
    game.camera = 'cockpit';
  } else if (shot === 'debrief') {
    game.startSortie();
    f = game.flight;
    Object.assign(f, { x: 0, y: 60, z: 29, heading: 0, pitch: 0, bank: 0,
                       speed: 0, throttle: 0, fuel: 71, hull: 94, onGround: true, landed: true });
    game.elapsed = 262;
    game.score = 1185;
    game.finishSortie(true, 'greased-it');
    game.camera = 'chase';
  }
  game.controls = { pitch: 0, bank: f.bank, throttleDelta: 0 };
}

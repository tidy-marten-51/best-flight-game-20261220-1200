// Instruments and screens: heading tape, speed and altitude tapes, fuel and
// hull bars, target marker, coast minimap, cockpit gauges, and the title /
// briefing / debrief cards. Everything is drawn text and paths — no fonts
// beyond the system stack, so the game loads nothing from the network.

import { VIEW, MISSIONS, DIFFICULTIES, CONTROLS, PLANE } from './config.js';
import { ISLANDS, PADS, RINGS, RUNWAY } from './world.js';
import { clamp, headingDeg } from './flight.js';
import { project } from './render.js';

const W = VIEW.width, H = VIEW.height;
const FONT = '"Avenir Next", "Segoe UI", system-ui, sans-serif';
const MONO = '"SF Mono", "Cascadia Mono", Consolas, monospace';

function panel(ctx, x, y, w, h, alpha = 0.55) {
  ctx.fillStyle = `rgba(10,16,34,${alpha})`;
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, 10);
  ctx.fill();
  ctx.strokeStyle = 'rgba(150,175,220,0.35)';
  ctx.lineWidth = 1.2;
  ctx.stroke();
}

function text(ctx, str, x, y, size, color, align = 'left', weight = 600, font = FONT) {
  ctx.font = `${weight} ${size}px ${font}`;
  ctx.textAlign = align;
  ctx.textBaseline = 'middle';
  ctx.fillStyle = color;
  ctx.fillText(str, x, y);
}

export function drawHud(ctx, game, cam) {
  const f = game.flight;
  drawHeadingTape(ctx, f);
  if (game.camera !== 'cockpit') {
    drawTape(ctx, 54, 'SPD', Math.round(f.speed * 1.94), 'kt', f.speed < PLANE.stallSpeed + 6);
    drawTape(ctx, W - 54, 'ALT', Math.round(f.z * 3.28), 'ft', false);
    drawBars(ctx, game);
    drawAttitude(ctx, f);
    drawMinimap(ctx, game);
  }
  if (game.target) drawTargetMarker(ctx, game, cam);
  if (game.banner && game.time < game.bannerUntil) drawBanner(ctx, game.banner);
  drawWarnings(ctx, game);
  if (game.camera === 'cockpit') drawCockpitGauges(ctx, game);
  // mission strip, top-left under the tape
  panel(ctx, 18, 64, 330, 58);
  text(ctx, game.mission.name.toUpperCase(), 34, 84, 17, '#ffd28a');
  text(ctx, game.objectiveText, 34, 108, 15, '#dfe7f5', 'left', 500);
  text(ctx, `PAY ${game.score}`, W - 34, 84, 19, '#ffd28a', 'right', 700, MONO);
  const mins = Math.floor(game.elapsed / 60), secs = Math.floor(game.elapsed % 60);
  text(ctx, `${mins}:${String(secs).padStart(2, '0')}`, W - 34, 108, 15, '#aebdd8', 'right', 500, MONO);
}

function drawHeadingTape(ctx, f) {
  const cx = W / 2, y = 30, half = 270;
  panel(ctx, cx - half - 14, 8, (half + 14) * 2, 44, 0.5);
  const deg = headingDeg(f);
  ctx.save();
  ctx.beginPath(); ctx.rect(cx - half, 10, half * 2, 40); ctx.clip();
  for (let d = -60; d <= 60; d += 5) {
    const heading = Math.round((deg + d) / 5) * 5;
    const x = cx + (heading - deg) * 4.4;
    const norm = ((heading % 360) + 360) % 360;
    const major = norm % 30 === 0;
    ctx.strokeStyle = major ? '#e8eefc' : 'rgba(190,205,235,0.55)';
    ctx.lineWidth = major ? 2.4 : 1.4;
    ctx.beginPath(); ctx.moveTo(x, 40); ctx.lineTo(x, major ? 24 : 32); ctx.stroke();
    if (major) {
      const label = { 0: 'N', 90: 'E', 180: 'S', 270: 'W' }[norm] || String(norm / 10).padStart(2, '0');
      text(ctx, label, x, 17, 14, norm % 90 === 0 ? '#ffd28a' : '#c9d6f2', 'center', 700, MONO);
    }
  }
  ctx.restore();
  // lubber line and digital readout
  ctx.fillStyle = '#f2a65a';
  ctx.beginPath();
  ctx.moveTo(cx - 8, 52); ctx.lineTo(cx + 8, 52); ctx.lineTo(cx, 40);
  ctx.closePath(); ctx.fill();
  text(ctx, `${String(Math.round(deg)).padStart(3, '0')}°`, cx, 68, 17, '#ffd28a', 'center', 700, MONO);
}

function drawTape(ctx, cx, label, value, unit, warn) {
  const y = H / 2 - 30, halfH = 150;
  panel(ctx, cx - 42, y - halfH - 34, 84, halfH * 2 + 68, 0.5);
  text(ctx, label, cx, y - halfH - 16, 14, '#aebdd8', 'center', 700, MONO);
  ctx.save();
  ctx.beginPath(); ctx.rect(cx - 40, y - halfH, 80, halfH * 2); ctx.clip();
  const step = label === 'SPD' ? 10 : 100;
  const pxPer = label === 'SPD' ? 3.2 : 0.32;
  const start = Math.floor((value - halfH / pxPer) / step) * step;
  for (let v = start; v < value + halfH / pxPer + step; v += step) {
    if (v < 0) continue;
    const ty = y + (value - v) * pxPer;
    ctx.strokeStyle = 'rgba(190,205,235,0.6)';
    ctx.lineWidth = 1.4;
    ctx.beginPath(); ctx.moveTo(cx - 34, ty); ctx.lineTo(cx - 20, ty); ctx.stroke();
    text(ctx, String(v), cx + 8, ty, 14, '#c9d6f2', 'left', 500, MONO);
  }
  ctx.restore();
  ctx.fillStyle = warn ? '#ff5a4a' : '#f2a65a';
  ctx.beginPath();
  ctx.moveTo(cx - 44, y); ctx.lineTo(cx - 30, y - 9); ctx.lineTo(cx - 30, y + 9);
  ctx.closePath(); ctx.fill();
  text(ctx, String(value), cx, y + halfH + 18, 21, warn ? '#ff8a7a' : '#ffffff', 'center', 700, MONO);
  text(ctx, unit, cx, y + halfH + 40, 12, '#aebdd8', 'center', 500, MONO);
}

function drawBars(ctx, game) {
  const f = game.flight;
  const x = 18, y = H - 118, w = 250;
  panel(ctx, x - 6, y - 14, w + 12, 108, 0.5);
  const rows = [
    ['FUEL', f.fuel / PLANE.tankLitres, f.fuel < 35 ? '#ff5a4a' : '#f2a65a',
     `${Math.round(f.fuel)} L`],
    ['HULL', f.hull / 100, f.hull < 35 ? '#ff5a4a' : '#7ad9a8', `${Math.round(f.hull)}%`],
    ['THR', f.throttle, '#8ab6e8', `${Math.round(f.throttle * 100)}%`],
  ];
  rows.forEach(([label, frac, color, val], i) => {
    const ry = y + i * 32;
    text(ctx, label, x + 4, ry, 13, '#aebdd8', 'left', 700, MONO);
    ctx.fillStyle = 'rgba(120,140,180,0.25)';
    ctx.beginPath(); ctx.roundRect(x + 56, ry - 7, w - 116, 14, 4); ctx.fill();
    ctx.fillStyle = color;
    ctx.beginPath(); ctx.roundRect(x + 56, ry - 7, Math.max(0, (w - 116) * clamp(frac, 0, 1)), 14, 4); ctx.fill();
    text(ctx, val, x + w - 2, ry, 14, '#e8eefc', 'right', 600, MONO);
  });
}

function drawAttitude(ctx, f) {
  // small artificial horizon, bottom centre-left of the minimap
  const cx = W - 268, cy = H - 86, r = 52;
  ctx.save();
  ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.clip();
  ctx.translate(cx, cy);
  ctx.rotate(-f.bank);
  const pitchPx = f.pitch * 90;
  ctx.fillStyle = '#3d5a8a'; ctx.fillRect(-r - 20, -r - 20 + pitchPx, (r + 20) * 2, r + 20);
  ctx.fillStyle = '#6e5138'; ctx.fillRect(-r - 20, pitchPx, (r + 20) * 2, r + 20);
  ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 2.4;
  ctx.beginPath(); ctx.moveTo(-r, pitchPx); ctx.lineTo(r, pitchPx); ctx.stroke();
  ctx.restore();
  ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.strokeStyle = 'rgba(180,198,232,0.7)'; ctx.lineWidth = 2.4; ctx.stroke();
  // fixed aircraft symbol
  ctx.strokeStyle = '#ffd28a'; ctx.lineWidth = 3.4; ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(cx - 30, cy); ctx.lineTo(cx - 10, cy); ctx.lineTo(cx - 10, cy + 7);
  ctx.moveTo(cx + 30, cy); ctx.lineTo(cx + 10, cy); ctx.lineTo(cx + 10, cy + 7);
  ctx.stroke();
  ctx.beginPath(); ctx.arc(cx, cy, 3.4, 0, Math.PI * 2); ctx.fillStyle = '#ffd28a'; ctx.fill();
  ctx.lineCap = 'butt';
}

function drawMinimap(ctx, game) {
  const f = game.flight;
  const x = W - 196, y = H - 196, size = 178;
  panel(ctx, x - 6, y - 6, size + 12, size + 12, 0.55);
  const scale = size / 13000;
  const toMap = (wx, wy) => [x + size / 2 + wx * scale, y + size / 2 - wy * scale];
  // islands
  for (const isle of ISLANDS) {
    const [mx, my] = toMap(isle.x, isle.y);
    ctx.beginPath();
    ctx.ellipse(mx, my, isle.r * scale, isle.r * scale * 0.86, 0, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(84,120,92,0.85)'; ctx.fill();
    ctx.strokeStyle = 'rgba(214,178,122,0.7)'; ctx.lineWidth = 1.2; ctx.stroke();
  }
  // runway
  const [rx, ry] = toMap(RUNWAY.x, RUNWAY.y);
  ctx.strokeStyle = '#e8eefc'; ctx.lineWidth = 3;
  ctx.beginPath(); ctx.moveTo(rx, ry - 8); ctx.lineTo(rx, ry + 8); ctx.stroke();
  // pads and rings
  for (const pad of PADS) {
    const [mx, my] = toMap(pad.x, pad.y);
    const active = game.target && game.target.id === pad.id;
    ctx.beginPath(); ctx.arc(mx, my, active ? 5.5 : 3.4, 0, Math.PI * 2);
    ctx.fillStyle = active ? '#ffd28a' : 'rgba(220,228,245,0.8)'; ctx.fill();
  }
  if (game.mission.kind === 'ring') {
    for (const ring of RINGS) {
      const [mx, my] = toMap(ring.x, ring.y);
      const active = game.target && game.target.id === ring.id;
      const done = game.doneTargets.has(ring.id);
      ctx.beginPath(); ctx.arc(mx, my, active ? 5.5 : 3.6, 0, Math.PI * 2);
      ctx.strokeStyle = done ? '#7ad9a8' : active ? '#ffd28a' : 'rgba(220,228,245,0.8)';
      ctx.lineWidth = 2; ctx.stroke();
    }
  }
  // route line to target
  if (game.target) {
    const [tx, ty] = toMap(game.target.x, game.target.y);
    const [px, py] = toMap(f.x, f.y);
    ctx.strokeStyle = 'rgba(255,210,138,0.55)';
    ctx.setLineDash([5, 6]); ctx.lineWidth = 1.6;
    ctx.beginPath(); ctx.moveTo(px, py); ctx.lineTo(tx, ty); ctx.stroke();
    ctx.setLineDash([]);
  }
  // aircraft arrow
  const [px, py] = toMap(f.x, f.y);
  ctx.save();
  ctx.translate(px, py);
  ctx.rotate(f.heading);
  ctx.beginPath();
  ctx.moveTo(0, -10); ctx.lineTo(6.5, 8); ctx.lineTo(0, 4); ctx.lineTo(-6.5, 8);
  ctx.closePath();
  ctx.fillStyle = '#ffffff'; ctx.fill();
  ctx.strokeStyle = '#f2a65a'; ctx.lineWidth = 1.6; ctx.stroke();
  ctx.restore();
  text(ctx, 'N', x + size / 2, y - 16, 13, '#aebdd8', 'center', 700, MONO);
}

function drawTargetMarker(ctx, game, cam) {
  const t = game.target;
  const p = project(cam, t.x, t.y, t.z + (t.kind === 'pad' ? 26 : 0));
  const f = game.flight;
  const dist = Math.hypot(t.x - f.x, t.y - f.y);
  let mx, my, offscreen = false;
  if (p && p[0] > 60 && p[0] < W - 60 && p[1] > 90 && p[1] < H - 60) {
    mx = p[0]; my = p[1];
  } else {
    // clamp to the screen edge in the target's direction
    const bearing = Math.atan2(t.x - f.x, t.y - f.y);
    let rel = bearing - f.heading;
    while (rel > Math.PI) rel -= Math.PI * 2;
    while (rel < -Math.PI) rel += Math.PI * 2;
    mx = clamp(W / 2 + Math.tan(clamp(rel, -1.25, 1.25)) * 700, 70, W - 70);
    my = Math.abs(rel) > 1.9 ? H - 150 : 150;
    offscreen = true;
  }
  ctx.save();
  ctx.translate(mx, my);
  ctx.rotate(Math.PI / 4);
  ctx.strokeStyle = '#ffd28a'; ctx.lineWidth = 2.6;
  ctx.strokeRect(-11, -11, 22, 22);
  ctx.restore();
  ctx.beginPath(); ctx.arc(mx, my, 3, 0, Math.PI * 2);
  ctx.fillStyle = '#ffd28a'; ctx.fill();
  const label = `${t.name}  ${dist >= 1000 ? (dist / 1000).toFixed(1) + ' km' : Math.round(dist) + ' m'}`;
  text(ctx, label, mx, my - 30, 15, '#ffd28a', 'center', 700, MONO);
  if (offscreen) text(ctx, '◈', mx, my + 28, 14, '#ffd28a', 'center', 700);
}

function drawBanner(ctx, banner) {
  panel(ctx, W / 2 - 320, 128, 640, 54, 0.62);
  text(ctx, banner, W / 2, 155, 21, '#ffe9c4', 'center', 700);
}

function drawWarnings(ctx, game) {
  const f = game.flight;
  const warns = [];
  if (f.stallWarn) warns.push(['STALL', '#ff5a4a']);
  if (f.overWarn) warns.push(['OVERSPEED', '#ff5a4a']);
  if (f.fuel <= 0) warns.push(['ENGINE OUT — GLIDE HOME', '#ff5a4a']);
  else if (f.fuel < 35) warns.push(['LOW FUEL', '#ffb04a']);
  if (f.hull < 35 && !f.crashed) warns.push(['HULL CRITICAL', '#ff5a4a']);
  if (game.cratesAboard > 0 && game.mission.kind === 'drop' && game.target) {
    const d = Math.hypot(game.target.x - f.x, game.target.y - f.y);
    if (d < 900 && f.z - game.target.z > 60 && f.z - game.target.z < 420) {
      warns.push(['DROP ZONE — SPACE TO RELEASE', '#7ad9a8']);
    }
  }
  warns.forEach(([label, color], i) => {
    const blink = Math.floor(game.time * 2.6) % 2 === 0;
    if (!blink && color === '#ff5a4a') return;
    text(ctx, label, W / 2, 212 + i * 30, 20, color, 'center', 800, MONO);
  });
}

// ---- cockpit gauges -------------------------------------------------------
function gauge(ctx, cx, cy, r, label, frac, valueText, dangerFrom = 0.85) {
  ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.fillStyle = '#10182c'; ctx.fill();
  ctx.strokeStyle = '#46557c'; ctx.lineWidth = 3; ctx.stroke();
  for (let i = 0; i <= 10; i++) {
    const a = Math.PI * 0.75 + (i / 10) * Math.PI * 1.5;
    const inner = i % 5 === 0 ? r - 13 : r - 8;
    ctx.strokeStyle = i / 10 >= dangerFrom ? '#ff5a4a' : '#c9d6f2';
    ctx.lineWidth = i % 5 === 0 ? 2.6 : 1.5;
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(a) * inner, cy + Math.sin(a) * inner);
    ctx.lineTo(cx + Math.cos(a) * (r - 3), cy + Math.sin(a) * (r - 3));
    ctx.stroke();
  }
  const a = Math.PI * 0.75 + clamp(frac, 0, 1) * Math.PI * 1.5;
  ctx.strokeStyle = '#ffd28a'; ctx.lineWidth = 3.6; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(cx, cy);
  ctx.lineTo(cx + Math.cos(a) * (r - 12), cy + Math.sin(a) * (r - 12)); ctx.stroke();
  ctx.lineCap = 'butt';
  ctx.beginPath(); ctx.arc(cx, cy, 5, 0, Math.PI * 2);
  ctx.fillStyle = '#e8eefc'; ctx.fill();
  text(ctx, label, cx, cy + r * 0.52, 13, '#aebdd8', 'center', 700, MONO);
  text(ctx, valueText, cx, cy - r * 0.42, 16, '#ffffff', 'center', 700, MONO);
}

function drawCockpitGauges(ctx, game) {
  const f = game.flight;
  const y = H - 128;
  gauge(ctx, W / 2 - 330, y, 74, 'AIRSPEED kt', f.speed / 130, String(Math.round(f.speed * 1.94)), 0.88);
  gauge(ctx, W / 2 - 150, y, 74, 'ALTITUDE ft', (f.z * 3.28) / 6000, String(Math.round(f.z * 3.28)), 1.1);
  gauge(ctx, W / 2 + 150, y, 74, 'FUEL L', f.fuel / PLANE.tankLitres, String(Math.round(f.fuel)), 0.0);
  gauge(ctx, W / 2 + 330, y, 74, 'THROTTLE', f.throttle, `${Math.round(f.throttle * 100)}%`, 0.92);
  // compass card between the pairs
  const cx = W / 2, cy = y - 6, r = 56;
  ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.fillStyle = '#10182c'; ctx.fill();
  ctx.strokeStyle = '#46557c'; ctx.lineWidth = 3; ctx.stroke();
  const deg = headingDeg(f);
  for (const [d, label] of [[0, 'N'], [90, 'E'], [180, 'S'], [270, 'W']]) {
    const a = (d - deg) * Math.PI / 180 - Math.PI / 2;
    text(ctx, label, cx + Math.cos(a) * (r - 17), cy + Math.sin(a) * (r - 17),
         17, label === 'N' ? '#ffd28a' : '#c9d6f2', 'center', 700, MONO);
  }
  ctx.fillStyle = '#f2a65a';
  ctx.beginPath();
  ctx.moveTo(cx - 7, cy - r + 2); ctx.lineTo(cx + 7, cy - r + 2); ctx.lineTo(cx, cy - r + 14);
  ctx.closePath(); ctx.fill();
  text(ctx, `${String(Math.round(deg)).padStart(3, '0')}°`, cx, cy + 8, 19, '#ffffff', 'center', 700, MONO);
  text(ctx, 'HEADING', cx, cy + 30, 12, '#aebdd8', 'center', 700, MONO);
}

// ---- screens --------------------------------------------------------------
export function drawTitle(ctx, game) {
  // title card over the live dusk scene
  const grad = ctx.createLinearGradient(0, 0, 0, H);
  grad.addColorStop(0, 'rgba(8,12,30,0.42)');
  grad.addColorStop(0.55, 'rgba(8,12,30,0.18)');
  grad.addColorStop(1, 'rgba(8,12,30,0.62)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, W, H);

  text(ctx, 'EMBERLINE', W / 2, 118, 84, '#ffe9c4', 'center', 800);
  text(ctx, 'NIGHT FREIGHT OVER THE SHATTERED COAST', W / 2, 172, 21, '#f2a65a', 'center', 700, MONO);
  text(ctx, 'One twin-prop freighter. Four lit pads. A sky going ember-dark.',
       W / 2, 206, 18, '#dfe7f5', 'center', 500);

  // mission cards
  MISSIONS.forEach((m, i) => {
    const x = 150 + i * 340, y = 252, w = 300, h = 196;
    const selected = game.missionIndex === i;
    panel(ctx, x, y, w, h, selected ? 0.82 : 0.58);
    if (selected) { ctx.strokeStyle = '#f2a65a'; ctx.lineWidth = 3; ctx.beginPath(); ctx.roundRect(x, y, w, h, 10); ctx.stroke(); }
    text(ctx, `${i + 1}`, x + 26, y + 34, 22, '#f2a65a', 'center', 800, MONO);
    text(ctx, m.name, x + 52, y + 34, 24, '#ffffff', 'left', 800);
    text(ctx, `base pay ${m.basePay}`, x + 26, y + 68, 15, '#ffd28a', 'left', 600, MONO);
    wrapText(ctx, m.brief, x + 26, y + 98, w - 52, 19, 15, '#c9d6f2');
  });

  // difficulty row
  DIFFICULTIES.forEach((d, i) => {
    const x = 290 + i * 240, y = 486, w = 210, h = 74;
    const selected = game.difficultyIndex === i;
    panel(ctx, x, y, w, h, selected ? 0.85 : 0.55);
    if (selected) { ctx.strokeStyle = '#7ad9a8'; ctx.lineWidth = 3; ctx.beginPath(); ctx.roundRect(x, y, w, h, 10); ctx.stroke(); }
    text(ctx, d.name, x + w / 2, y + 26, 21, '#ffffff', 'center', 800);
    text(ctx, `pay ×${d.scoreMul}`, x + w / 2, y + 54, 14, '#aebdd8', 'center', 600, MONO);
  });
  text(ctx, DIFFICULTIES[game.difficultyIndex].blurb, W / 2, 592, 16, '#c9d6f2', 'center', 500);

  const pulse = 0.75 + Math.sin(game.time * 3) * 0.25;
  ctx.globalAlpha = pulse;
  text(ctx, 'PRESS ENTER TO FLY', W / 2, 644, 27, '#ffd28a', 'center', 800, MONO);
  ctx.globalAlpha = 1;
  text(ctx, '1–3 contract · ←/→ difficulty · click a card to choose', W / 2, 682, 15, '#aebdd8', 'center', 500);
  if (game.bestScore > 0) {
    text(ctx, `best night on record: ${game.bestScore} pay`, W / 2, 714, 15, '#8fa3c4', 'center', 500, MONO);
  }
}

function wrapText(ctx, str, x, y, maxWidth, lineHeight, size, color) {
  ctx.font = `500 ${size}px ${FONT}`;
  const words = str.split(' ');
  let line = '', ly = y;
  for (const word of words) {
    const test = line ? line + ' ' + word : word;
    if (ctx.measureText(test).width > maxWidth && line) {
      text(ctx, line, x, ly, size, color, 'left', 500);
      line = word; ly += lineHeight;
    } else line = test;
  }
  if (line) text(ctx, line, x, ly, size, color, 'left', 500);
}

export function drawPause(ctx, game) {
  ctx.fillStyle = 'rgba(6,10,24,0.66)';
  ctx.fillRect(0, 0, W, H);
  panel(ctx, W / 2 - 300, 150, 600, 500, 0.88);
  text(ctx, 'PAUSED', W / 2, 200, 40, '#ffe9c4', 'center', 800, MONO);
  text(ctx, `${game.mission.name} · ${game.difficulty.name}`, W / 2, 242, 18, '#f2a65a', 'center', 600);
  CONTROLS.forEach(([key, what], i) => {
    const y = 296 + i * 34;
    text(ctx, key, W / 2 - 36, y, 16, '#ffd28a', 'right', 700, MONO);
    text(ctx, what, W / 2 - 16, y, 16, '#dfe7f5', 'left', 500);
  });
  text(ctx, 'P to resume · R to restart · Enter for the office', W / 2, 616, 15, '#aebdd8', 'center', 500);
}

export function drawDebrief(ctx, game) {
  ctx.fillStyle = 'rgba(6,10,24,0.58)';
  ctx.fillRect(0, 0, W, H);
  panel(ctx, W / 2 - 330, 120, 660, 560, 0.9);
  const d = game.debrief;
  text(ctx, d.title, W / 2, 172, 40, d.success ? '#ffe9c4' : '#ff9a8a', 'center', 800);
  text(ctx, d.subtitle, W / 2, 216, 18, '#c9d6f2', 'center', 500);
  d.lines.forEach((line, i) => {
    const y = 272 + i * 36;
    text(ctx, line[0], W / 2 - 250, y, 18, '#aebdd8', 'left', 500);
    text(ctx, line[1], W / 2 + 250, y, 18, '#ffffff', 'right', 700, MONO);
  });
  const gy = 272 + d.lines.length * 36 + 44;
  text(ctx, 'GRADE', W / 2 - 90, gy, 18, '#aebdd8', 'right', 700, MONO);
  text(ctx, d.grade, W / 2 + 10, gy, 64, '#ffd28a', 'left', 800);
  text(ctx, `TOTAL PAY  ${game.score}`, W / 2, gy + 66, 26, '#7ad9a8', 'center', 800, MONO);
  const pulse = 0.75 + Math.sin(game.time * 3) * 0.25;
  ctx.globalAlpha = pulse;
  text(ctx, 'ENTER — BACK TO THE OFFICE', W / 2, 640, 19, '#ffd28a', 'center', 700, MONO);
  ctx.globalAlpha = 1;
}

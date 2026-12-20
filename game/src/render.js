// Rendering the Shattered Coast at dusk: a projected heightfield mesh for
// terrain and sea, billboards and low boxes for everything standing on it,
// and a hand-drawn twin-prop freighter in chase view (or its lit cockpit).
// No images, no library — every pixel is canvas paths.

import { VIEW } from './config.js';
import { terrainHeight, padHeight, PADS, RINGS, LIGHTHOUSES, HOUSES, TREES, BUOYS, RUNWAY } from './world.js';
import { clamp } from './flight.js';

const W = VIEW.width, H = VIEW.height;
const FOCAL = (W / 2) / Math.tan(VIEW.fov / 2);

// ---- camera ---------------------------------------------------------------
export function makeCamera(f, mode, time) {
  const back = mode === 'cockpit' ? 2 : 46;
  const up = mode === 'cockpit' ? 4.5 : 15;
  const lookPitch = f.pitch * 0.55 - 0.045;
  const cam = {
    x: f.x - Math.sin(f.heading) * back,
    y: f.y - Math.cos(f.heading) * back,
    z: f.z + up,
    heading: f.heading, pitch: lookPitch,
    roll: -f.bank * (mode === 'cockpit' ? 0.82 : 0.5),
    shake: f.shake, time,
  };
  const cp = Math.cos(cam.pitch), sp = Math.sin(cam.pitch);
  cam.fwd = [Math.sin(cam.heading) * cp, Math.cos(cam.heading) * cp, sp];
  cam.right = [Math.cos(cam.heading), -Math.sin(cam.heading), 0];
  cam.upv = cross(cam.right, cam.fwd);
  return cam;
}

function cross(a, b) {
  return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
}

// Project a world point; returns [screenX, screenY, depth] or null if behind.
export function project(cam, x, y, z) {
  const dx = x - cam.x, dy = y - cam.y, dz = z - cam.z;
  const cz = dx * cam.fwd[0] + dy * cam.fwd[1] + dz * cam.fwd[2];
  if (cz < 4) return null;
  let cx = dx * cam.right[0] + dy * cam.right[1] + dz * cam.right[2];
  let cy = dx * cam.upv[0] + dy * cam.upv[1] + dz * cam.upv[2];
  const cr = Math.cos(cam.roll), sr = Math.sin(cam.roll);
  const rx = cx * cr - cy * sr, ry = cx * sr + cy * cr;
  let sx = W / 2 + (rx / cz) * FOCAL;
  let sy = H / 2 - (ry / cz) * FOCAL;
  if (cam.shake > 0) {
    sx += Math.sin(cam.time * 71) * cam.shake * 7;
    sy += Math.cos(cam.time * 83) * cam.shake * 6;
  }
  return [sx, sy, cz];
}

function poly(ctx, pts, fill) {
  ctx.beginPath();
  ctx.moveTo(pts[0][0], pts[0][1]);
  for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i][0], pts[i][1]);
  ctx.closePath();
  ctx.fillStyle = fill;
  ctx.fill();
}

// ---- sky ------------------------------------------------------------------
const STARS = [];
{
  let s = 987654321;
  const rnd = () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
  for (let i = 0; i < 340; i++) STARS.push({ a: rnd() * Math.PI * 2, e: Math.pow(rnd(), 1.6) * 1.2, m: rnd() });
}

function drawSky(ctx, cam, storm) {
  const horizonY = H / 2 + Math.tan(-cam.pitch) * FOCAL * 0.9;
  const grad = ctx.createLinearGradient(0, 0, 0, Math.max(horizonY, 1));
  if (storm) {
    grad.addColorStop(0, '#10182e'); grad.addColorStop(0.55, '#27304d');
    grad.addColorStop(0.85, '#4a4258'); grad.addColorStop(1, '#6b5560');
  } else {
    grad.addColorStop(0, '#131a3d'); grad.addColorStop(0.45, '#2c2a5e');
    grad.addColorStop(0.75, '#7a3f63'); grad.addColorStop(0.93, '#d96f4e');
    grad.addColorStop(1, '#f2a65a');
  }
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, W, H);

  // ember glow where the sun went down, west of the heading
  const sunAz = -Math.PI / 2; // west
  let rel = sunAz - cam.heading;
  while (rel > Math.PI) rel -= Math.PI * 2;
  while (rel < -Math.PI) rel += Math.PI * 2;
  if (Math.abs(rel) < 1.5 && !storm) {
    const gx = W / 2 + Math.tan(rel) * FOCAL;
    const glow = ctx.createRadialGradient(gx, horizonY, 10, gx, horizonY, 620);
    glow.addColorStop(0, 'rgba(255,166,88,0.55)');
    glow.addColorStop(0.4, 'rgba(240,110,70,0.22)');
    glow.addColorStop(1, 'rgba(240,110,70,0)');
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, W, H);
  }

  // stars, fading toward the horizon glow
  ctx.fillStyle = '#e8ecff';
  for (const star of STARS) {
    let relA = star.a - cam.heading;
    while (relA > Math.PI) relA -= Math.PI * 2;
    while (relA < -Math.PI) relA += Math.PI * 2;
    if (Math.abs(relA) > 1.1) continue;
    const sx = W / 2 + Math.tan(relA) * FOCAL;
    const sy = horizonY - Math.tan(star.e - cam.pitch) * FOCAL * 0.72;
    if (sy < 0 || sy > horizonY - 30) continue;
    ctx.globalAlpha = (storm ? 0.15 : 0.35 + star.m * 0.6) * clamp((horizonY - sy) / 260, 0, 1);
    const r = star.m > 0.92 ? 1.8 : 1.1;
    ctx.fillRect(sx, sy, r, r);
  }
  ctx.globalAlpha = 1;

  // moon, high in the east
  let moonRel = Math.PI / 2 - cam.heading;
  while (moonRel > Math.PI) moonRel -= Math.PI * 2;
  while (moonRel < -Math.PI) moonRel += Math.PI * 2;
  if (Math.abs(moonRel) < 1.2) {
    const mx = W / 2 + Math.tan(moonRel) * FOCAL;
    const my = horizonY - 330 + cam.pitch * FOCAL * 0.7;
    const halo = ctx.createRadialGradient(mx, my, 8, mx, my, 130);
    halo.addColorStop(0, 'rgba(230,238,255,0.5)');
    halo.addColorStop(1, 'rgba(230,238,255,0)');
    ctx.fillStyle = halo;
    ctx.fillRect(mx - 140, my - 140, 280, 280);
    ctx.beginPath(); ctx.arc(mx, my, 27, 0, Math.PI * 2);
    ctx.fillStyle = '#e9edf7'; ctx.fill();
    ctx.beginPath(); ctx.arc(mx - 11, my - 6, 23, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(160,170,205,0.35)'; ctx.fill();
  }
  return horizonY;
}

// ---- terrain --------------------------------------------------------------
function terrainColor(h, slope, depth, sparkle, storm, tint = 0.5) {
  let r, g, b;
  if (h < -18) { r = 15; g = 32; b = 64; }              // deep sea
  else if (h < -2) { r = 21; g = 60; b = 90; }          // shallows
  else if (h < 2.5) { r = 188; g = 150; b = 102; }      // wet sand
  else if (h < 9) { r = 206; g = 170; b = 116; }        // beach
  else if (h < 42) {                                     // grass and fields
    if (tint > 0.82) { r = 116; g = 104; b = 58; }       // ploughed field
    else if (tint > 0.68) { r = 74; g = 108; b = 62; }   // meadow
    else { r = 52; g = 92; b = 60; }
  }
  else if (h < 84) { r = 38; g = 74; b = 56; }          // forest
  else if (h < 128) { r = 92; g = 78; b = 94; }         // rock
  else { r = 164; g = 154; b = 176; }                   // high stone
  if (slope > 0.5 && h > 4) { r = 100; g = 84; b = 98; }
  const vary = 0.88 + tint * 0.24;
  r *= vary; g *= vary; b *= vary;
  const shade = clamp(1.12 - slope * 0.55, 0.55, 1.15);
  r *= shade; g *= shade; b *= shade;
  if (h < 0 && sparkle > 0.965) { r += 90; g += 70; b += 40; } // last light on water
  // dusk fog pulls everything toward the horizon ember/indigo
  const fog = clamp(depth / 5000, 0, 0.9);
  const fr = storm ? 74 : 122, fg = storm ? 66 : 74, fb = storm ? 88 : 104;
  r = r + (fr - r) * fog; g = g + (fg - g) * fog; b = b + (fb - b) * fog;
  return `rgb(${r | 0},${g | 0},${b | 0})`;
}

function drawTerrain(ctx, cam, f, time, storm) {
  const cells = 86, extent = 9200, step = extent / cells;
  const cx = f.x + Math.sin(f.heading) * 900;
  const cy = f.y + Math.cos(f.heading) * 900;
  const x0 = Math.round((cx - extent / 2) / step) * step;
  const y0 = Math.round((cy - extent / 2) / step) * step;

  // sample heights once, reuse for every quad corner
  const hs = new Float32Array((cells + 1) * (cells + 1));
  for (let j = 0; j <= cells; j++)
    for (let i = 0; i <= cells; i++)
      hs[j * (cells + 1) + i] = terrainHeight(x0 + i * step, y0 + j * step);

  const quads = [];
  for (let j = 0; j < cells; j++) {
    for (let i = 0; i < cells; i++) {
      const wx = x0 + i * step, wy = y0 + j * step;
      const h00 = hs[j * (cells + 1) + i], h10 = hs[j * (cells + 1) + i + 1];
      const h01 = hs[(j + 1) * (cells + 1) + i], h11 = hs[(j + 1) * (cells + 1) + i + 1];
      const hAvg = (h00 + h10 + h01 + h11) / 4;
      const mid = project(cam, wx + step / 2, wy + step / 2, Math.max(hAvg, 0));
      if (!mid) continue;
      if (mid[0] < -420 || mid[0] > W + 420 || mid[1] < -320 || mid[1] > H + 420) continue;
      quads.push({ i, j, wx, wy, h00, h10, h01, h11, hAvg, depth: mid[2] });
    }
  }
  quads.sort((a, b) => b.depth - a.depth);

  for (const q of quads) {
    const corners = [
      project(cam, q.wx, q.wy, Math.max(q.h00, 0)),
      project(cam, q.wx + step, q.wy, Math.max(q.h10, 0)),
      project(cam, q.wx + step, q.wy + step, Math.max(q.h11, 0)),
      project(cam, q.wx, q.wy + step, Math.max(q.h01, 0)),
    ];
    if (corners.some((c) => !c)) continue;
    const slope = Math.max(Math.abs(q.h10 - q.h00), Math.abs(q.h01 - q.h00)) / step;
    const sparkle = Math.abs(Math.sin(q.wx * 12.9898 + q.wy * 78.233 + Math.floor(time * 2) * 0.7) * 43758.5453) % 1;
    const tint = Math.abs(Math.sin(Math.floor(q.wx / 370) * 39.7 + Math.floor(q.wy / 370) * 17.3) * 24634.63) % 1;
    const col = terrainColor(q.hAvg, slope, q.depth, sparkle, storm, tint);
    poly(ctx, corners, col);
    ctx.strokeStyle = col; ctx.lineWidth = 1.1; ctx.stroke(); // seal hairline gaps
  }
}

// ---- standing things ------------------------------------------------------
function drawRunway(ctx, cam, time) {
  const hw = RUNWAY.width / 2, hl = RUNWAY.length / 2, z = RUNWAY.elev + 0.4;
  const corners = [
    project(cam, -hw, -hl, z), project(cam, hw, -hl, z),
    project(cam, hw, hl, z), project(cam, -hw, hl, z),
  ];
  if (corners.some((c) => !c)) return;
  poly(ctx, corners, '#2c2f3a');
  // centreline dashes and threshold bars
  ctx.fillStyle = '#e8e4d8';
  for (let y = -hl + 40; y < hl - 30; y += 64) {
    const a = project(cam, -1.6, y, z + 0.2), b = project(cam, 1.6, y, z + 0.2);
    const c = project(cam, 1.6, y + 30, z + 0.2), d = project(cam, -1.6, y + 30, z + 0.2);
    if (a && b && c && d) poly(ctx, [a, b, c, d], '#ddd8c8');
  }
  for (const endY of [-hl + 14, hl - 14]) {
    for (let x = -hw + 6; x < hw - 4; x += 9) {
      const a = project(cam, x, endY - 9, z + 0.2), b = project(cam, x + 4.5, endY - 9, z + 0.2);
      const c = project(cam, x + 4.5, endY + 9, z + 0.2), d = project(cam, x, endY + 9, z + 0.2);
      if (a && b && c && d) poly(ctx, [a, b, c, d], '#f0ead8');
    }
  }
  // edge lights, amber, breathing gently
  for (let y = -hl; y <= hl; y += 76) {
    for (const x of [-hw - 5, hw + 5]) {
      const p = project(cam, x, y, z + 1.2);
      if (!p) continue;
      const r = clamp(900 / p[2], 1.2, 5);
      ctx.beginPath(); ctx.arc(p[0], p[1], r * 2.4, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(255,176,84,0.20)'; ctx.fill();
      ctx.beginPath(); ctx.arc(p[0], p[1], r, 0, Math.PI * 2);
      ctx.fillStyle = '#ffc06a'; ctx.fill();
    }
  }
  // approach light bar south of the threshold, sequencing toward the strip
  for (let i = 0; i < 6; i++) {
    const p = project(cam, 0, -hl - 40 - i * 55, z + 1);
    if (!p) continue;
    const on = Math.floor(time * 2.4 - i) % 6 === 0;
    const r = clamp(1000 / p[2], 1.4, 6);
    ctx.beginPath(); ctx.arc(p[0], p[1], r, 0, Math.PI * 2);
    ctx.fillStyle = on ? '#ffffff' : 'rgba(255,240,210,0.55)'; ctx.fill();
  }
}

function drawPad(ctx, cam, pad, isTarget, time) {
  const z = padHeight(pad) + 0.5;
  const pts = [];
  for (let i = 0; i < 26; i++) {
    const a = (i / 26) * Math.PI * 2;
    const p = project(cam, pad.x + Math.cos(a) * pad.r, pad.y + Math.sin(a) * pad.r, z);
    if (!p) return;
    pts.push(p);
  }
  poly(ctx, pts, isTarget ? 'rgba(46,52,66,0.92)' : 'rgba(40,44,58,0.85)');
  // painted rings: outer white, inner ember, centre cross
  for (const [rr, col, lw] of [[0.92, '#e8e4d8', 3], [0.55, '#f2a65a', 3], [0.2, '#e8e4d8', 2]]) {
    ctx.beginPath();
    for (let i = 0; i <= 26; i++) {
      const a = (i / 26) * Math.PI * 2;
      const p = project(cam, pad.x + Math.cos(a) * pad.r * rr, pad.y + Math.sin(a) * pad.r * rr, z + 0.3);
      if (!p) continue;
      if (i === 0) ctx.moveTo(p[0], p[1]); else ctx.lineTo(p[0], p[1]);
    }
    ctx.strokeStyle = col; ctx.lineWidth = lw; ctx.stroke();
  }
  // perimeter lamps; the active target pulses
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2 + time * (isTarget ? 0.7 : 0);
    const p = project(cam, pad.x + Math.cos(a) * pad.r, pad.y + Math.sin(a) * pad.r, z + 2);
    if (!p) continue;
    const r = clamp(1100 / p[2], 1.4, 6);
    ctx.beginPath(); ctx.arc(p[0], p[1], r * (isTarget ? 3 : 2), 0, Math.PI * 2);
    ctx.fillStyle = isTarget ? 'rgba(255,176,84,0.30)' : 'rgba(255,200,130,0.16)'; ctx.fill();
    ctx.beginPath(); ctx.arc(p[0], p[1], r, 0, Math.PI * 2);
    ctx.fillStyle = isTarget ? '#ffd28a' : '#e8c898'; ctx.fill();
  }
  if (isTarget) {
    // a soft pillar of light so the pad reads from kilometres out
    const base = project(cam, pad.x, pad.y, z);
    const top = project(cam, pad.x, pad.y, z + 340);
    if (base && top) {
      const wdt = clamp(26000 / base[2], 6, 90);
      const grad = ctx.createLinearGradient(0, top[1], 0, base[1]);
      grad.addColorStop(0, 'rgba(255,190,100,0)');
      grad.addColorStop(1, 'rgba(255,190,100,0.28)');
      ctx.fillStyle = grad;
      ctx.fillRect(base[0] - wdt / 2, top[1], wdt, base[1] - top[1]);
    }
  }
}

function drawRing(ctx, cam, ring, state, time) {
  // state: 'next' | 'later' | 'done'
  const c = project(cam, ring.x, ring.y, ring.z);
  if (!c) return;
  const rPx = (ring.r / c[2]) * FOCAL;
  if (rPx < 3) return;
  const pulse = state === 'next' ? 1 + Math.sin(time * 3.2) * 0.05 : 1;
  const col = state === 'next' ? '#ffd28a' : state === 'done' ? 'rgba(120,220,170,0.5)' : 'rgba(200,205,235,0.55)';
  ctx.beginPath(); ctx.arc(c[0], c[1], rPx * pulse, 0, Math.PI * 2);
  ctx.strokeStyle = col; ctx.lineWidth = clamp(rPx * 0.09, 2, 10); ctx.stroke();
  ctx.beginPath(); ctx.arc(c[0], c[1], rPx * 0.82 * pulse, 0, Math.PI * 2);
  ctx.strokeStyle = state === 'next' ? 'rgba(255,160,80,0.75)' : 'rgba(180,190,225,0.35)';
  ctx.lineWidth = clamp(rPx * 0.045, 1.5, 5); ctx.stroke();
  // lamps around the ring
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * Math.PI * 2 + time * 0.9;
    const lx = c[0] + Math.cos(a) * rPx * pulse, ly = c[1] + Math.sin(a) * rPx * pulse;
    ctx.beginPath(); ctx.arc(lx, ly, clamp(rPx * 0.05, 1.5, 5), 0, Math.PI * 2);
    ctx.fillStyle = col; ctx.fill();
  }
}

function drawLighthouse(ctx, cam, lh, time, idx) {
  const baseZ = Math.max(0, terrainHeight(lh.x, lh.y));
  const base = project(cam, lh.x, lh.y, baseZ);
  const top = project(cam, lh.x, lh.y, baseZ + 74);
  if (!base || !top) return;
  const wdt = clamp(5200 / base[2], 2, 26);
  // striped tower
  for (let i = 0; i < 5; i++) {
    const y1 = base[1] + (top[1] - base[1]) * (i / 5);
    const y2 = base[1] + (top[1] - base[1]) * ((i + 1) / 5);
    const w1 = wdt * (1 - i * 0.09), w2 = wdt * (1 - (i + 1) * 0.09);
    poly(ctx, [[base[0] - w1, y1], [base[0] + w1, y1], [base[0] + w2, y2], [base[0] - w2, y2]],
         i % 2 ? '#c8452c' : '#e9e2d4');
  }
  // lamp room and rotating beam
  ctx.beginPath(); ctx.arc(top[0], top[1] - wdt * 0.5, wdt * 0.75, 0, Math.PI * 2);
  ctx.fillStyle = '#2c2f3a'; ctx.fill();
  const beamA = time * 0.55 + idx * 1.7;
  const bx = Math.cos(beamA), by = Math.sin(beamA) * 0.35;
  const beamLen = clamp(260000 / base[2], 60, 520);
  const grad = ctx.createLinearGradient(top[0], top[1], top[0] + bx * beamLen, top[1] + by * beamLen);
  grad.addColorStop(0, 'rgba(255,230,170,0.5)');
  grad.addColorStop(1, 'rgba(255,230,170,0)');
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.moveTo(top[0], top[1] - wdt * 0.5);
  ctx.lineTo(top[0] + bx * beamLen, top[1] + by * beamLen - beamLen * 0.07);
  ctx.lineTo(top[0] + bx * beamLen, top[1] + by * beamLen + beamLen * 0.07);
  ctx.closePath(); ctx.fill();
  ctx.beginPath(); ctx.arc(top[0], top[1] - wdt * 0.5, Math.max(2, wdt * 0.4), 0, Math.PI * 2);
  ctx.fillStyle = '#ffe9b0'; ctx.fill();
}

function drawHouse(ctx, cam, house) {
  const p = project(cam, house.x, house.y, house.z);
  if (!p || p[2] > 4200) return;
  const s = (house.size / p[2]) * FOCAL;
  if (s < 2.5) return;
  const w = s, h = s * 0.62;
  ctx.fillStyle = '#4a4258';
  ctx.fillRect(p[0] - w / 2, p[1] - h, w, h);
  poly(ctx, [[p[0] - w * 0.62, p[1] - h], [p[0] + w * 0.62, p[1] - h], [p[0], p[1] - h - s * 0.45]], '#332c42');
  if (house.lit) {
    ctx.fillStyle = '#ffca7a';
    ctx.fillRect(p[0] - w * 0.28, p[1] - h * 0.68, Math.max(1.6, w * 0.16), Math.max(1.6, h * 0.3));
    ctx.fillRect(p[0] + w * 0.12, p[1] - h * 0.68, Math.max(1.6, w * 0.16), Math.max(1.6, h * 0.3));
  }
}

function drawTree(ctx, cam, tree) {
  const p = project(cam, tree.x, tree.y, tree.z);
  if (!p || p[2] > 3400) return;
  const s = (tree.size / p[2]) * FOCAL;
  if (s < 2) return;
  const tone = 30 + tree.tone * 26;
  poly(ctx, [[p[0] - s * 0.34, p[1]], [p[0] + s * 0.34, p[1]], [p[0], p[1] - s]],
       `rgb(${tone * 0.55 | 0},${tone + 34 | 0},${tone * 0.8 | 0})`);
}

function drawCrate(ctx, cam, crate) {
  const p = project(cam, crate.x, crate.y, crate.z);
  if (!p) return;
  const s = clamp((7 / p[2]) * FOCAL, 3, 46);
  // parachute canopy and lines
  ctx.beginPath();
  ctx.arc(p[0], p[1] - s * 1.7, s * 1.15, Math.PI, 0);
  ctx.closePath();
  ctx.fillStyle = '#e8e2d2'; ctx.fill();
  ctx.beginPath();
  ctx.arc(p[0], p[1] - s * 1.7, s * 1.15, Math.PI * 1.25, Math.PI * 1.75);
  ctx.lineTo(p[0], p[1] - s * 1.7);
  ctx.closePath();
  ctx.fillStyle = '#d96f4e'; ctx.fill();
  ctx.strokeStyle = 'rgba(240,235,220,0.8)'; ctx.lineWidth = 1.2;
  for (const dx of [-1, -0.4, 0.4, 1]) {
    ctx.beginPath();
    ctx.moveTo(p[0] + dx * s * 1.05, p[1] - s * 1.72);
    ctx.lineTo(p[0], p[1] - s * 0.4);
    ctx.stroke();
  }
  ctx.fillStyle = '#8a6a44';
  ctx.fillRect(p[0] - s / 2, p[1] - s / 2, s, s);
  ctx.strokeStyle = '#5e472a'; ctx.lineWidth = 1.6;
  ctx.strokeRect(p[0] - s / 2, p[1] - s / 2, s, s);
  ctx.beginPath();
  ctx.moveTo(p[0] - s / 2, p[1] - s / 2); ctx.lineTo(p[0] + s / 2, p[1] + s / 2);
  ctx.moveTo(p[0] + s / 2, p[1] - s / 2); ctx.lineTo(p[0] - s / 2, p[1] + s / 2);
  ctx.stroke();
}

// drifting cloud puffs at a few altitudes, billboarded ellipses
const CLOUDS = [];
{
  let s = 135792468;
  const rnd = () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
  for (let i = 0; i < 60; i++) {
    CLOUDS.push({ x: (rnd() - 0.5) * 13000, y: (rnd() - 0.5) * 13000,
                  z: 780 + rnd() * 700, r: 200 + rnd() * 380, tone: rnd() });
  }
}
function drawClouds(ctx, cam, f, time, storm) {
  const sorted = CLOUDS
    .map((c) => ({ c, d: Math.hypot(c.x - f.x, c.y - f.y) }))
    .sort((a, b) => b.d - a.d);
  for (const { c } of sorted) {
    const drift = (time * 6) % 14000;
    const p = project(cam, c.x + drift * 0.4, c.y, c.z);
    if (!p) continue;
    const rPx = (c.r / p[2]) * FOCAL;
    if (rPx < 8 || rPx > 900) continue;
    const base = storm ? '52,58,84' : c.tone > 0.5 ? '96,74,110' : '74,64,104';
    for (const [ox, oy, rr, alpha] of [[0, 0, 1, 0.2], [-0.55, 0.14, 0.66, 0.18], [0.58, 0.12, 0.7, 0.18], [0.1, -0.24, 0.6, 0.15], [-0.25, -0.3, 0.45, 0.14], [0.4, -0.28, 0.5, 0.14]]) {
      ctx.beginPath();
      ctx.ellipse(p[0] + ox * rPx, p[1] + oy * rPx * 0.4, rPx * rr, rPx * rr * 0.34, 0, 0, Math.PI * 2);
      ctx.fillStyle = `rgba(${base},${alpha})`;
      ctx.fill();
    }
    // ember-lit underside
    ctx.beginPath();
    ctx.ellipse(p[0], p[1] + rPx * 0.16, rPx * 0.92, rPx * 0.2, 0, 0, Math.PI);
    ctx.fillStyle = storm ? 'rgba(120,100,110,0.18)' : 'rgba(242,140,90,0.20)';
    ctx.fill();
  }
}

// ---- the aircraft ---------------------------------------------------------
function drawPlaneChase(ctx, f, time) {
  const cx = W / 2, cy = H * 0.635 - f.pitch * 130;
  const gearDown = f.onGround || (f.z - terrainHeight(f.x, f.y) < 240 && f.speed < 80);
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(f.bank * 0.92);
  const S = 1.0;

  // tail feathers first, behind the fuselage
  poly(ctx, [[-126 * S, 34], [126 * S, 34], [100 * S, 56], [-100 * S, 56]], '#37506e'); // stabiliser
  poly(ctx, [[-8, 30], [8, 30], [6, -104], [-20, -94]], '#2e4a6b');                    // fin
  poly(ctx, [[-20, -94], [6, -104], [5, -70], [-15, -62]], '#e8734a');                 // ember tip
  ctx.fillStyle = '#f6c177';
  ctx.beginPath(); ctx.arc(-5, -80, 7, 0, Math.PI * 2); ctx.fill();                    // tail mark

  // main wing, slight dihedral, ember tips
  poly(ctx, [[-300, -16], [-40, -30], [40, -30], [300, -16], [300, 8], [42, 2], [-42, 2], [-300, 8]], '#41648c');
  poly(ctx, [[-300, -16], [-242, -20], [-242, 4], [-300, 8]], '#e8734a');
  poly(ctx, [[300, -16], [242, -20], [242, 4], [300, 8]], '#e8734a');
  ctx.strokeStyle = 'rgba(16,26,44,0.55)'; ctx.lineWidth = 2;
  for (const x of [-196, -128, 128, 196]) {
    ctx.beginPath(); ctx.moveTo(x, -14); ctx.lineTo(x, 7); ctx.stroke();
  }

  // engine nacelles and spinning prop discs
  for (const side of [-1, 1]) {
    const ex = side * 128;
    ctx.beginPath();
    ctx.ellipse(ex, 2, 21, 30, 0, 0, Math.PI * 2);
    ctx.fillStyle = '#2e4a6b'; ctx.fill();
    ctx.beginPath();
    ctx.ellipse(ex, -6, 52, 52, 0, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(210,222,240,0.13)'; ctx.fill();
    ctx.strokeStyle = 'rgba(220,230,248,0.35)'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.ellipse(ex, -6, 52, 52, 0, 0, Math.PI * 2); ctx.stroke();
    for (let b = 0; b < 3; b++) {
      const a = f.propPhase + (b * Math.PI * 2) / 3 + (side > 0 ? 0.6 : 0);
      ctx.beginPath();
      ctx.moveTo(ex, -6);
      ctx.lineTo(ex + Math.cos(a) * 50, -6 + Math.sin(a) * 50);
      ctx.strokeStyle = 'rgba(24,32,50,0.75)'; ctx.lineWidth = 6; ctx.stroke();
    }
    ctx.beginPath(); ctx.arc(ex, -6, 7, 0, Math.PI * 2);
    ctx.fillStyle = '#f2a65a'; ctx.fill();
    // exhaust glow at high throttle
    if (f.throttle > 0.72) {
      ctx.beginPath(); ctx.ellipse(ex + side * 14, 30, 7, 15, 0, 0, Math.PI * 2);
      ctx.fillStyle = `rgba(255,150,70,${0.25 + Math.sin(time * 40) * 0.1})`; ctx.fill();
    }
  }

  // fuselage: rounded body tapering to the tail cone toward the viewer
  const body = ctx.createLinearGradient(-38, 0, 38, 0);
  body.addColorStop(0, '#33567e'); body.addColorStop(0.5, '#5d84ad'); body.addColorStop(1, '#2c4a6e');
  ctx.beginPath();
  ctx.moveTo(0, -62);
  ctx.bezierCurveTo(34, -56, 40, -8, 33, 32);
  ctx.bezierCurveTo(26, 62, 13, 80, 0, 82);
  ctx.bezierCurveTo(-13, 80, -26, 62, -33, 32);
  ctx.bezierCurveTo(-40, -8, -34, -56, 0, -62);
  ctx.fillStyle = body; ctx.fill();
  // cheatline and cargo door
  ctx.fillStyle = '#e8734a';
  ctx.fillRect(-40, 16, 80, 7);
  ctx.strokeStyle = 'rgba(18,30,50,0.6)'; ctx.lineWidth = 2;
  ctx.strokeRect(-24, 30, 48, 38);
  ctx.beginPath(); ctx.moveTo(0, 30); ctx.lineTo(0, 68); ctx.stroke();
  // cabin windows, lit
  ctx.fillStyle = '#ffd28a';
  for (const [wx, wy] of [[-30, 2], [-30, 22], [24, 2], [24, 22]]) ctx.fillRect(wx, wy, 7, 9);
  // cockpit glass
  ctx.beginPath();
  ctx.moveTo(-26, -46); ctx.quadraticCurveTo(0, -62, 26, -46);
  ctx.quadraticCurveTo(18, -30, 0, -29); ctx.quadraticCurveTo(-18, -30, -26, -46);
  ctx.fillStyle = '#bfe0f2'; ctx.fill();
  ctx.beginPath();
  ctx.moveTo(-18, -47); ctx.quadraticCurveTo(-4, -56, 8, -50);
  ctx.quadraticCurveTo(-4, -44, -14, -40);
  ctx.closePath();
  ctx.fillStyle = 'rgba(255,255,255,0.75)'; ctx.fill();

  if (gearDown) {
    ctx.strokeStyle = '#1c2638'; ctx.lineWidth = 5;
    for (const side of [-1, 1]) {
      ctx.beginPath(); ctx.moveTo(side * 30, 58); ctx.lineTo(side * 44, 96); ctx.stroke();
      ctx.beginPath(); ctx.arc(side * 46, 102, 11, 0, Math.PI * 2);
      ctx.fillStyle = '#141a28'; ctx.fill();
      ctx.beginPath(); ctx.arc(side * 46, 102, 4.5, 0, Math.PI * 2);
      ctx.fillStyle = '#9fb2c8'; ctx.fill();
    }
  }

  // navigation lights: red left, green right, white strobe on the tail
  const blink = (time % 1.1) < 0.09;
  ctx.beginPath(); ctx.arc(-292, 2, 6, 0, Math.PI * 2); ctx.fillStyle = '#ff4a3c'; ctx.fill();
  ctx.beginPath(); ctx.arc(292, 2, 6, 0, Math.PI * 2); ctx.fillStyle = '#3ce88a'; ctx.fill();
  if (blink) {
    ctx.beginPath(); ctx.arc(0, 88, 7, 0, Math.PI * 2); ctx.fillStyle = '#ffffff'; ctx.fill();
    ctx.beginPath(); ctx.arc(0, 88, 20, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(255,255,255,0.28)'; ctx.fill();
  }
  ctx.restore();
}

function drawCockpitFrame(ctx, f, controls) {
  // windshield pillars and glareshield; gauges live in hud.js
  ctx.fillStyle = '#171d2e';
  poly(ctx, [[0, 0], [86, 0], [196, H], [0, H]], '#171d2e');
  poly(ctx, [[W, 0], [W - 86, 0], [W - 196, H], [W, H]], '#171d2e');
  poly(ctx, [[0, 0], [W, 0], [W, 58], [0, 58]], '#141a2a');
  ctx.fillStyle = '#1d2539';
  ctx.fillRect(0, H - 252, W, 252);
  ctx.fillStyle = '#252f47';
  ctx.fillRect(0, H - 252, W, 14);
  // rivets along the glareshield
  ctx.fillStyle = '#39466a';
  for (let x = 40; x < W; x += 64) { ctx.beginPath(); ctx.arc(x, H - 245, 3, 0, Math.PI * 2); ctx.fill(); }
  // centre pillar
  ctx.fillStyle = '#171d2e';
  ctx.fillRect(W / 2 - 9, 40, 18, H - 292);
  // yoke, moving with the stick
  const yx = W / 2 + (controls ? controls.bank * 46 : 0);
  const yy = H - 96 - (controls ? controls.pitch * 26 : 0);
  ctx.strokeStyle = '#0e1322'; ctx.lineWidth = 15; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(W / 2, H - 30); ctx.lineTo(yx, yy); ctx.stroke();
  ctx.save();
  ctx.translate(yx, yy);
  ctx.rotate(controls ? controls.bank * 0.5 : 0);
  ctx.strokeStyle = '#232d47'; ctx.lineWidth = 17;
  ctx.beginPath(); ctx.arc(0, 26, 74, Math.PI * 1.08, Math.PI * 1.92); ctx.stroke();
  ctx.fillStyle = '#e8734a';
  ctx.beginPath(); ctx.arc(0, 0, 15, 0, Math.PI * 2); ctx.fill();
  ctx.restore();
  ctx.lineCap = 'butt';
}

// ---- scene ----------------------------------------------------------------
export function drawScene(ctx, game) {
  const f = game.flight;
  const cam = makeCamera(f, game.camera, game.time);
  drawSky(ctx, cam, game.storm);
  drawClouds(ctx, cam, f, game.time, game.storm);
  drawTerrain(ctx, cam, f, game.time, game.storm);

  // standing things, far to near
  const items = [];
  for (const h of HOUSES) items.push({ d: Math.hypot(h.x - f.x, h.y - f.y), draw: () => drawHouse(ctx, cam, h) });
  for (const t of TREES) items.push({ d: Math.hypot(t.x - f.x, t.y - f.y), draw: () => drawTree(ctx, cam, t) });
  for (const b of BUOYS) items.push({ d: Math.hypot(b.x - f.x, b.y - f.y), draw: () => {
    const p = project(cam, b.x, b.y, 1.5 + Math.sin(game.time * 1.4 + b.phase) * 0.8);
    if (!p) return;
    const r = clamp(700 / p[2], 1.2, 5);
    ctx.beginPath(); ctx.arc(p[0], p[1], r, 0, Math.PI * 2);
    ctx.fillStyle = Math.sin(game.time * 2 + b.phase) > 0.4 ? '#ffd28a' : '#8a5a44'; ctx.fill();
  } });
  LIGHTHOUSES.forEach((lh, i) => items.push({
    d: Math.hypot(lh.x - f.x, lh.y - f.y),
    draw: () => drawLighthouse(ctx, cam, lh, game.time, i),
  }));
  items.sort((a, b) => b.d - a.d);
  for (const item of items) if (item.d < 5200) item.draw();

  drawRunway(ctx, cam, game.time);
  for (const pad of PADS) drawPad(ctx, cam, pad, game.target && game.target.id === pad.id, game.time);
  RINGS.forEach((ring) => {
    let state = 'later';
    if (game.target && game.target.id === ring.id) state = 'next';
    else if (game.doneTargets && game.doneTargets.has(ring.id)) state = 'done';
    if (game.mission && game.mission.kind === 'ring') drawRing(ctx, cam, ring, state, game.time);
  });
  for (const crate of game.crates) if (!crate.landed) drawCrate(ctx, cam, crate);

  if (game.camera === 'cockpit') drawCockpitFrame(ctx, f, game.controls);
  else drawPlaneChase(ctx, f, game.time);

  if (game.storm) drawRain(ctx, game.time, f.speed);
  return cam;
}

function drawRain(ctx, time, speed) {
  ctx.strokeStyle = 'rgba(190,205,235,0.35)';
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  for (let i = 0; i < 150; i++) {
    const seed = i * 7919;
    const x = ((seed * 31 + time * (300 + speed * 6)) % (W + 200)) - 100;
    const y = ((seed * 57 + time * 900) % (H + 120)) - 60;
    ctx.moveTo(x, y);
    ctx.lineTo(x - 9 - speed * 0.08, y + 26);
  }
  ctx.stroke();
  // occasional lightning wash
  const flash = Math.sin(time * 0.9) > 0.996 || Math.sin(time * 2.7 + 4) > 0.997;
  if (flash) { ctx.fillStyle = 'rgba(220,228,255,0.20)'; ctx.fillRect(0, 0, W, H); }
}

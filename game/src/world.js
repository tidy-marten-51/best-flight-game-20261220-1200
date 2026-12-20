// The Shattered Coast: a chain of dusk islands in a dark sea, built from a
// handful of analytic hills so the terrain, the collision height and the
// minimap all agree with each other exactly.

export const ISLANDS = [
  { name: 'Emberholm', x: 0,     y: 0,     r: 1500, h: 120, seed: 3 },   // home field
  { name: 'Kestrel',   x: 2600,  y: 1900,  r: 780,  h: 95,  seed: 7 },
  { name: 'Marrow',    x: -2400, y: 2700,  r: 900,  h: 130, seed: 11 },
  { name: 'Sable',     x: 3300,  y: -1500, r: 860,  h: 105, seed: 17 },
  { name: 'Orrin',     x: -3100, y: -1900, r: 980,  h: 140, seed: 23 },
  { name: 'The Teeth', x: 900,   y: 4300,  r: 640,  h: 190, seed: 29 },
  { name: 'Gull Rock', x: -900,  y: -3800, r: 560,  h: 80,  seed: 31 },
  { name: 'Far Ember', x: 5200,  y: 900,   r: 1100, h: 150, seed: 37 },
  { name: 'West Ember',x: -5400, y: 600,   r: 1050, h: 135, seed: 41 },
  { name: 'Northwatch',x: -600,  y: 6200,  r: 900,  h: 165, seed: 43 },
];

export const RUNWAY = { x: 0, y: 0, heading: 0, length: 760, width: 48, elev: 26 };
// heading 0 = due north (+y). The strip runs from y=-380 to y=+380 at x=0.

// Cargo pads: flat lit circles on the smaller islands.
export const PADS = [
  { id: 'pad-kestrel', name: 'Kestrel Pad', x: 2450, y: 1750, r: 70 },
  { id: 'pad-marrow',  name: 'Marrow Pad',  x: -2250, y: 2550, r: 70 },
  { id: 'pad-sable',   name: 'Sable Pad',   x: 3150, y: -1350, r: 70 },
  { id: 'pad-orrin',   name: 'Orrin Pad',   x: -2950, y: -1750, r: 70 },
];

// Lighthouse light rings for the Beacon Tour, hung over the water between isles.
export const RINGS = [
  { id: 'ring-1', name: 'Gull Light',   x: -900,  y: -2600, z: 150, r: 62 },
  { id: 'ring-2', name: 'Sable Light',  x: 2100,  y: -900,  z: 170, r: 62 },
  { id: 'ring-3', name: 'Far Light',    x: 4200,  y: 500,   z: 190, r: 62 },
  { id: 'ring-4', name: 'Kestrel Light',x: 1500,  y: 2500,  z: 180, r: 62 },
  { id: 'ring-5', name: 'Teeth Light',  x: 500,   y: 3600,  z: 220, r: 62 },
  { id: 'ring-6', name: 'Marrow Light', x: -1500, y: 1600,  z: 160, r: 62 },
];

export const LIGHTHOUSES = RINGS.map((r) => ({ x: r.x, y: r.y, name: r.name }));

function hill(isle, x, y) {
  const dx = x - isle.x, dy = y - isle.y;
  const d2 = (dx * dx + dy * dy) / (isle.r * isle.r);
  if (d2 > 4) return -60;
  const dome = Math.exp(-d2 * 1.9);
  // ridged detail so coastlines are not perfect circles
  const ridge = 1 + 0.22 * Math.sin(Math.atan2(dy, dx) * 5 + isle.seed)
                  + 0.13 * Math.sin(dx * 0.004 + isle.seed * 2.1)
                  + 0.10 * Math.sin(dy * 0.005 - isle.seed);
  return isle.h * Math.pow(dome, 1.35) * ridge - 14;
}

// Terrain height in metres above sea level (negative under water).
// Memoised on a 4 m grid: the renderer samples thousands of points a frame
// and the coast never moves.
const heightCache = new Map();
export function terrainHeight(x, y) {
  const key = `${Math.round(x / 4)},${Math.round(y / 4)}`;
  const hit = heightCache.get(key);
  if (hit !== undefined) return hit;
  const h = rawTerrainHeight(x, y);
  if (heightCache.size > 240000) heightCache.clear();
  heightCache.set(key, h);
  return h;
}

function rawTerrainHeight(x, y) {
  let h = -46; // sea floor
  for (const isle of ISLANDS) h = Math.max(h, hill(isle, x, y));
  // flatten the home field plateau around the runway
  const rw = Math.max(Math.abs(x) / 260, Math.abs(y) / 620);
  if (rw < 1.6) {
    const t = Math.min(1, Math.max(0, (1.6 - rw) / 0.9));
    h = h * (1 - t) + RUNWAY.elev * t;
  }
  // flatten each cargo pad into its hillside
  for (const pad of PADS) {
    const d = Math.hypot(x - pad.x, y - pad.y);
    if (d < pad.r * 2.4) {
      const t = Math.min(1, Math.max(0, (pad.r * 2.4 - d) / (pad.r * 1.4)));
      h = h * (1 - t) + padHeight(pad) * t;
    }
  }
  return h;
}

const padHeights = new Map();
export function padHeight(pad) {
  if (!padHeights.has(pad.id)) {
    let h = -46;
    for (const isle of ISLANDS) h = Math.max(h, hill(isle, pad.x, pad.y));
    padHeights.set(pad.id, Math.max(6, h));
  }
  return padHeights.get(pad.id);
}

export function targetById(id) {
  const pad = PADS.find((p) => p.id === id);
  if (pad) return { ...pad, z: padHeight(pad), kind: 'pad' };
  const ring = RINGS.find((r) => r.id === id);
  if (ring) return { ...ring, kind: 'ring' };
  return null;
}

// Deterministic scatter (houses, trees, buoys) from a seeded generator, so
// every visit to the coast looks the same and screenshots are reproducible.
export function scatter(seed, count, place) {
  let s = seed >>> 0;
  const rnd = () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
  const out = [];
  let guard = count * 30;
  while (out.length < count && guard-- > 0) {
    const item = place(rnd);
    if (item) out.push(item);
  }
  return out;
}

export const HOUSES = scatter(1234567, 130, (rnd) => {
  const isle = ISLANDS[Math.floor(rnd() * 6)];
  const a = rnd() * Math.PI * 2, d = isle.r * (0.25 + rnd() * 0.55);
  const x = isle.x + Math.cos(a) * d, y = isle.y + Math.sin(a) * d;
  const h = terrainHeight(x, y);
  if (h < 4 || h > 70) return null;
  if (Math.abs(x) < 320 && Math.abs(y) < 700) return null; // keep the field clear
  return { x, y, z: h, rot: rnd() * Math.PI, lit: rnd() < 0.75, size: 14 + rnd() * 12 };
});

export const TREES = scatter(7654321, 420, (rnd) => {
  const isle = ISLANDS[Math.floor(rnd() * ISLANDS.length)];
  const a = rnd() * Math.PI * 2, d = isle.r * (0.15 + rnd() * 0.75);
  const x = isle.x + Math.cos(a) * d, y = isle.y + Math.sin(a) * d;
  const h = terrainHeight(x, y);
  if (h < 3 || h > 95) return null;
  if (Math.abs(x) < 300 && Math.abs(y) < 680) return null;
  return { x, y, z: h, size: 16 + rnd() * 22, tone: rnd() };
});

export const BUOYS = scatter(24681357, 46, (rnd) => {
  const x = (rnd() - 0.5) * 11000, y = (rnd() - 0.5) * 11000;
  if (terrainHeight(x, y) > -4) return null;
  return { x, y, phase: rnd() * Math.PI * 2 };
});

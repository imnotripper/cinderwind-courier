// world.js — Cinderwind Valley: the heightmap terrain, the river, the
// village, the windmills and the dirt runway, plus the chase camera and the
// 3D -> 2D projection every other module draws with. All art is procedural:
// terrain is coloured by height and slope, and the sky is a golden-hour
// gradient with a low sun. World axes: x east, z south (north is -z), y up.
// Heading 0 is north; the forward vector is (sin h, -cos h).

export const WATER_Y = 5;
export const RUNWAY = {
  cx: 0, z0: -460, z1: 460, halfWidth: 17, elev: 12,
  touchdown: { z0: -430, z1: -160 },
};
export const VILLAGE = { x: 520, z: -320, r: 200 };

const FOG = [238, 164, 108];
const SKY_TOP = [44, 66, 116];
const SKY_MID = [128, 92, 138];
const SKY_LOW = [247, 178, 103];

export const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
export const lerp = (a, b, t) => a + (b - a) * t;
export function smoothstep(a, b, v) {
  const t = clamp((v - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
}
function mixc(c1, c2, t) {
  return `rgb(${Math.round(lerp(c1[0], c2[0], t))},${Math.round(lerp(c1[1], c2[1], t))},${Math.round(lerp(c1[2], c2[2], t))})`;
}
function hash2(x, z) {
  const s = Math.sin(x * 127.1 + z * 311.7) * 43758.5453;
  return s - Math.floor(s);
}

// The river's centreline wanders down the valley.
export function riverX(z) {
  return -380 + 300 * Math.sin(z * 0.0011) + 120 * Math.sin(z * 0.0037 + 1.3);
}

export function terrainHeight(x, z) {
  let h = 14
    + 22 * Math.sin(x * 0.0042 + 1.7) * Math.cos(z * 0.0034 + 0.4)
    + 15 * Math.sin(x * 0.0016 - 0.6) * Math.sin(z * 0.0021 + 0.9)
    + 7 * Math.sin(x * 0.011 + z * 0.008);
  const d = Math.hypot(x, z);
  h += smoothstep(1900, 3100, d) * 200; // the valley walls
  const rd = Math.abs(x - riverX(z));
  const carve = Math.exp(-(rd * rd) / (2 * 58 * 58));
  h = lerp(h, 2.2, carve * 0.9); // the river bed
  const kx = 1 - smoothstep(42, 100, Math.abs(x - RUNWAY.cx));
  const kz = 1 - smoothstep(480, 600, Math.abs(z));
  h = lerp(h, RUNWAY.elev, kx * kz); // the graded runway strip
  const vd = Math.hypot(x - VILLAGE.x, z - VILLAGE.z);
  const plateau = Math.min(1, Math.exp(-(vd * vd) / (2 * 200 * 200)) * 1.15);
  h = lerp(h, 16, plateau); // the village plateau
  return h;
}

export function groundInfo(x, z) {
  const h = terrainHeight(x, z);
  const e = 3;
  const slope = Math.max(
    Math.abs(terrainHeight(x + e, z) - terrainHeight(x - e, z)) / (2 * e),
    Math.abs(terrainHeight(x, z + e) - terrainHeight(x, z - e)) / (2 * e),
  );
  const onRunway = Math.abs(x - RUNWAY.cx) < RUNWAY.halfWidth && z > RUNWAY.z0 && z < RUNWAY.z1;
  return { height: h, slope, onRunway };
}

// ---------------------------------------------------------------- camera
export function createCamera(px, py, pz, heading, pitch, roll, w, h, fovDeg = 68) {
  const cp = Math.cos(pitch), sp = Math.sin(pitch);
  const fwd = [Math.sin(heading) * cp, sp, -Math.cos(heading) * cp];
  let right = [-fwd[2], 0, fwd[0]];
  const rl = Math.hypot(right[0], right[2]) || 1;
  right = [right[0] / rl, 0, right[2] / rl];
  let up = [
    right[1] * fwd[2] - right[2] * fwd[1],
    right[2] * fwd[0] - right[0] * fwd[2],
    right[0] * fwd[1] - right[1] * fwd[0],
  ];
  const cr = Math.cos(roll), sr = Math.sin(roll);
  const r2 = [right[0] * cr + up[0] * sr, right[1] * cr + up[1] * sr, right[2] * cr + up[2] * sr];
  const u2 = [up[0] * cr - right[0] * sr, up[1] * cr - right[1] * sr, up[2] * cr - right[2] * sr];
  const focal = (h / 2) / Math.tan((fovDeg * Math.PI / 180) / 2);
  const cam = { px, py, pz, heading, pitch, roll, w, h, focal, fwd, right: r2, up: u2 };
  cam.project = (x, y, z) => {
    const rx = x - px, ry = y - py, rz = z - pz;
    const cz = rx * fwd[0] + ry * fwd[1] + rz * fwd[2];
    if (cz < 1.5) return null;
    const cx = rx * r2[0] + ry * r2[1] + rz * r2[2];
    const cy = rx * u2[0] + ry * u2[1] + rz * u2[2];
    return { x: w / 2 + (cx * focal) / cz, y: h / 2 - (cy * focal) / cz, depth: cz, scale: focal / cz };
  };
  return cam;
}

// ------------------------------------------------------------------- sky
const SUN_AZ = 4.35; // radians: low in the west-southwest
const SUN_EL = 0.17;
export const SUN_DIR = [
  Math.sin(SUN_AZ) * Math.cos(SUN_EL), Math.sin(SUN_EL), -Math.cos(SUN_AZ) * Math.cos(SUN_EL),
];

export function drawSky(ctx, cam) {
  const { w, h } = cam;
  const far = cam.project(cam.px + Math.sin(cam.heading) * 3000, cam.py, cam.pz - Math.cos(cam.heading) * 3000);
  const horizonY = far ? far.y : h * 0.52;
  const g = ctx.createLinearGradient(0, 0, 0, h);
  g.addColorStop(0, mixc(SKY_TOP, SKY_MID, 0));
  g.addColorStop(clamp(horizonY / h - 0.28, 0.02, 0.9), mixc(SKY_MID, SKY_MID, 0));
  g.addColorStop(clamp(horizonY / h, 0.03, 0.97), mixc(SKY_LOW, SKY_LOW, 0));
  g.addColorStop(1, mixc(FOG, [214, 128, 84], 0.35));
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, w, h);
  // The sun: a warm disc with a wide glow, if it is in front of the camera.
  const sp = cam.project(cam.px + SUN_DIR[0] * 4000, cam.py + SUN_DIR[1] * 4000, cam.pz + SUN_DIR[2] * 4000);
  if (sp && sp.x > -300 && sp.x < w + 300 && sp.y > -300 && sp.y < h + 300) {
    const glow = ctx.createRadialGradient(sp.x, sp.y, 4, sp.x, sp.y, 240);
    glow.addColorStop(0, 'rgba(255,214,150,0.85)');
    glow.addColorStop(0.25, 'rgba(255,178,102,0.35)');
    glow.addColorStop(1, 'rgba(255,178,102,0)');
    ctx.fillStyle = glow;
    ctx.fillRect(sp.x - 240, sp.y - 240, 480, 480);
    ctx.fillStyle = '#ffe9bd';
    ctx.beginPath(); ctx.arc(sp.x, sp.y, 17, 0, Math.PI * 2); ctx.fill();
  }
}

// --------------------------------------------------------------- terrain
function groundColor(hgt, slope, x, z) {
  if (hgt < WATER_Y + 0.3) return [70, 116, 128]; // river water
  let c;
  if (hgt < 9) c = [196, 164, 110];               // sandy shore
  else if (hgt < 26) c = [104, 116, 54];          // olive meadow
  else if (hgt < 48) c = [158, 128, 66];          // dry grass
  else if (hgt < 82) c = [168, 106, 54];          // amber scrub
  else c = [128, 74, 52];                          // ember rock
  if (slope > 0.5) c = [lerp(c[0], 96, 0.6), lerp(c[1], 62, 0.6), lerp(c[2], 48, 0.6)];
  if (Math.abs(x - RUNWAY.cx) < RUNWAY.halfWidth && z > RUNWAY.z0 && z < RUNWAY.z1) c = [86, 74, 60];
  else if (Math.abs(x - RUNWAY.cx) < 27 && z > RUNWAY.z0 - 10 && z < RUNWAY.z1 + 10) c = [122, 104, 76];
  const n = (hash2(Math.round(x / 14), Math.round(z / 14)) - 0.5) * 14;
  return [c[0] + n, c[1] + n, c[2] + n];
}

export function drawTerrain(ctx, cam) {
  const ROWS = 34, COLS = 28;
  const fwdX = Math.sin(cam.heading), fwdZ = -Math.cos(cam.heading);
  const rgtX = Math.cos(cam.heading), rgtZ = Math.sin(cam.heading);
  const dists = [];
  for (let i = 0; i <= ROWS; i++) dists.push(22 * Math.pow(1.148, i));
  // Project the whole strip grid once, then paint far to near.
  const grid = [];
  for (let i = 0; i <= ROWS; i++) {
    const d = dists[i];
    const latMax = 300 + d * 1.05;
    const row = [];
    for (let j = 0; j <= COLS; j++) {
      const lat = -latMax + (2 * latMax * j) / COLS;
      const wx = cam.px + fwdX * d + rgtX * lat;
      const wz = cam.pz + fwdZ * d + rgtZ * lat;
      const wy = Math.max(terrainHeight(wx, wz), WATER_Y - 0.4);
      row.push({ wx, wz, wy, p: cam.project(wx, wy, wz) });
    }
    grid.push(row);
  }
  for (let i = ROWS - 1; i >= 0; i--) {
    const dMid = (dists[i] + dists[i + 1]) / 2;
    const fogT = Math.pow(smoothstep(230, 1750, dMid), 1.4) * 0.94;
    for (let j = 0; j < COLS; j++) {
      const a = grid[i][j], b = grid[i][j + 1], c = grid[i + 1][j + 1], e = grid[i + 1][j];
      if (!a.p || !b.p || !c.p || !e.p) continue;
      const cxm = (a.wx + c.wx) / 2, czm = (a.wz + c.wz) / 2;
      const hc = Math.max(terrainHeight(cxm, czm), WATER_Y - 0.4);
      const slope = Math.abs(terrainHeight(cxm + 6, czm) - terrainHeight(cxm - 6, czm)) / 12
        + Math.abs(terrainHeight(cxm, czm + 6) - terrainHeight(cxm, czm - 6)) / 12;
      const base = groundColor(hc, slope, cxm, czm);
      ctx.fillStyle = mixc(base, FOG, fogT);
      ctx.beginPath();
      ctx.moveTo(a.p.x, a.p.y); ctx.lineTo(b.p.x, b.p.y); ctx.lineTo(c.p.x, c.p.y); ctx.lineTo(e.p.x, e.p.y);
      ctx.closePath(); ctx.fill();
    }
  }
}

// Runway paint: threshold bars, centreline dashes and the touchdown zone.
export function drawRunway(ctx, cam) {
  const quad = (x0, z0, x1, z1, y, style) => {
    const pts = [
      cam.project(x0, y, z0), cam.project(x1, y, z0),
      cam.project(x1, y, z1), cam.project(x0, y, z1),
    ];
    if (pts.some((p) => !p)) return;
    ctx.fillStyle = style;
    ctx.beginPath();
    ctx.moveTo(pts[0].x, pts[0].y);
    for (let i = 1; i < 4; i++) ctx.lineTo(pts[i].x, pts[i].y);
    ctx.closePath(); ctx.fill();
  };
  const y = RUNWAY.elev + 0.25;
  for (let i = 0; i < 6; i++) { // threshold piano keys at the north end
    const x = -13.5 + i * 4.6;
    quad(x, -448, x + 2.6, -416, y, 'rgba(238,232,218,0.9)');
  }
  for (let z = -400; z < 420; z += 44) { // centreline dashes
    quad(-0.8, z, 0.8, z + 20, y, 'rgba(238,232,218,0.55)');
  }
  for (const z of [-308, -262]) { // touchdown zone pairs
    quad(-11, z, -4, z + 16, y, 'rgba(238,232,218,0.85)');
    quad(4, z, 11, z + 16, y, 'rgba(238,232,218,0.85)');
  }
  // Edge lights: warm dots down both sides, lit for the golden-hour haze.
  for (let z = RUNWAY.z0 + 12; z < RUNWAY.z1; z += 58) {
    for (const sx of [-1, 1]) {
      const p = cam.project(RUNWAY.cx + sx * (RUNWAY.halfWidth + 3), y + 0.6, z);
      if (!p || p.depth > 1500) continue;
      const r = Math.max(1.1, 3.2 * p.scale * 0.14);
      ctx.fillStyle = 'rgba(255,178,92,0.35)';
      ctx.beginPath(); ctx.arc(p.x, p.y, r * 2.6, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#ffd9a0';
      ctx.beginPath(); ctx.arc(p.x, p.y, r, 0, Math.PI * 2); ctx.fill();
    }
  }
}

// -------------------------------------------------------------- features
function seededRandom(seed) {
  let s = seed >>> 0;
  return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
}

export function createWorld() {
  const rand = seededRandom(20261126);
  const trees = [];
  while (trees.length < 240) {
    const a = rand() * Math.PI * 2, r = 260 + rand() * 1750;
    const x = Math.cos(a) * r, z = Math.sin(a) * r;
    if (Math.abs(x) < 90 && Math.abs(z) < 620) continue;
    if (Math.abs(x - riverX(z)) < 60) continue;
    if (Math.hypot(x - VILLAGE.x, z - VILLAGE.z) < 165) continue;
    if (terrainHeight(x, z) < WATER_Y + 1.5) continue;
    trees.push({ x, z, h: 8.5 + rand() * 5, tone: rand() });
  }
  const houses = [];
  for (let i = 0; i < 14; i++) {
    const a = rand() * Math.PI * 2, r = 40 + rand() * 130;
    houses.push({
      x: VILLAGE.x + Math.cos(a) * r, z: VILLAGE.z + Math.sin(a) * r,
      w: 10 + rand() * 7, tone: rand(),
    });
  }
  const windmills = [
    { x: -265, z: -85, phase: 0.4 }, { x: 645, z: 130, phase: 2.2 }, { x: -485, z: 625, phase: 4.1 },
  ].map((m) => ({ ...m, y: terrainHeight(m.x, m.z) }));
  const mountains = [];
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2 + rand() * 0.3;
    const r = 2550 + rand() * 550;
    mountains.push({ x: Math.cos(a) * r, z: Math.sin(a) * r, h: 400 + rand() * 260, w: 520 + rand() * 320 });
  }
  const clouds = [];
  for (let i = 0; i < 16; i++) {
    const a = rand() * Math.PI * 2, r = 900 + rand() * 1500;
    clouds.push({ x: Math.cos(a) * r, z: Math.sin(a) * r, y: 270 + rand() * 170, s: 60 + rand() * 90 });
  }
  return { trees, houses, windmills, mountains, clouds };
}

export function drawFeatures(ctx, cam, world, time) {
  const { w } = cam;
  // Distant mountain ring first: big fog-washed cones behind everything.
  for (const m of world.mountains) {
    const apex = cam.project(m.x, m.h, m.z);
    const left = cam.project(m.x - m.w, 0, m.z);
    const right = cam.project(m.x + m.w, 0, m.z);
    if (!apex || !left || !right) continue;
    ctx.fillStyle = mixc([110, 76, 88], FOG, 0.55);
    ctx.beginPath();
    ctx.moveTo(left.x, left.y); ctx.lineTo(apex.x, apex.y); ctx.lineTo(right.x, right.y);
    ctx.closePath(); ctx.fill();
    ctx.fillStyle = 'rgba(255,214,170,0.20)';
    ctx.beginPath();
    ctx.moveTo(apex.x, apex.y); ctx.lineTo(right.x, right.y);
    ctx.lineTo(apex.x + (right.x - apex.x) * 0.4, apex.y + (right.y - apex.y) * 0.45);
    ctx.closePath(); ctx.fill();
  }
  // Clouds: soft warm billboards drifting slowly east.
  for (const c of world.clouds) {
    const cx = c.x + ((time * 6) % 400);
    const p = cam.project(cx, c.y, c.z);
    if (!p || p.depth > 3200) continue;
    const s = c.s * p.scale;
    if (s < 6) continue;
    ctx.fillStyle = 'rgba(255,228,198,0.55)';
    for (const [ox, oy, os] of [[0, 0, 1], [-0.55, 0.1, 0.7], [0.55, 0.12, 0.75], [0.1, -0.16, 0.6]]) {
      ctx.beginPath();
      ctx.ellipse(p.x + ox * s, p.y + oy * s * 0.4, s * os, s * os * 0.34, 0, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  // Near features, far to near, drawn as lit billboards from their base point.
  const items = [];
  for (const t of world.trees) items.push({ kind: 'tree', x: t.x, z: t.z, o: t });
  for (const hs of world.houses) items.push({ kind: 'house', x: hs.x, z: hs.z, o: hs });
  for (const m of world.windmills) items.push({ kind: 'mill', x: m.x, z: m.z, o: m });
  const drawn = [];
  for (const it of items) {
    const y = terrainHeight(it.x, it.z);
    const p = cam.project(it.x, y, it.z);
    if (!p || p.depth > 1750 || p.x < -120 || p.x > w + 120) continue;
    drawn.push({ ...it, p, y });
  }
  drawn.sort((a, b) => b.p.depth - a.p.depth);
  for (const it of drawn) {
    if (it.kind === 'tree') drawTree(ctx, it);
    else if (it.kind === 'house') drawHouse(ctx, it);
    else drawWindmill(ctx, it, time);
  }
}

function drawTree(ctx, { p, o }) {
  const hPx = o.h * p.scale;
  if (hPx < 3) return;
  const wPx = hPx * 0.52;
  ctx.fillStyle = '#4a3826';
  ctx.fillRect(p.x - hPx * 0.03, p.y - hPx * 0.22, hPx * 0.06, hPx * 0.22);
  const greens = ['#44582a', '#50662f', '#3c5027'];
  ctx.fillStyle = greens[Math.floor(o.tone * 3) % 3];
  for (let i = 0; i < 3; i++) {
    const ty = p.y - hPx * (0.18 + i * 0.24);
    const tw = wPx * (1 - i * 0.24);
    ctx.beginPath();
    ctx.moveTo(p.x - tw / 2, ty); ctx.lineTo(p.x, ty - hPx * 0.34); ctx.lineTo(p.x + tw / 2, ty);
    ctx.closePath(); ctx.fill();
  }
}

function drawHouse(ctx, { p, o }) {
  const wPx = o.w * p.scale;
  if (wPx < 4) return;
  const bodyH = wPx * 0.52, roofH = wPx * 0.34;
  ctx.fillStyle = o.tone > 0.5 ? '#e8d9bd' : '#dcc7a4';
  ctx.fillRect(p.x - wPx / 2, p.y - bodyH, wPx, bodyH);
  ctx.fillStyle = '#a34d30';
  ctx.beginPath();
  ctx.moveTo(p.x - wPx * 0.62, p.y - bodyH);
  ctx.lineTo(p.x, p.y - bodyH - roofH);
  ctx.lineTo(p.x + wPx * 0.62, p.y - bodyH);
  ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#5a4030';
  ctx.fillRect(p.x - wPx * 0.09, p.y - bodyH * 0.62, wPx * 0.18, bodyH * 0.62);
  if (wPx > 16) { // a lit window at golden hour
    ctx.fillStyle = '#ffca7a';
    ctx.fillRect(p.x + wPx * 0.2, p.y - bodyH * 0.66, wPx * 0.14, bodyH * 0.3);
  }
}

function drawWindmill(ctx, { p, o }, time) {
  const hPx = 23 * p.scale;
  if (hPx < 5) return;
  ctx.strokeStyle = '#e6ddcb';
  ctx.lineWidth = Math.max(1.4, p.scale * 0.7);
  ctx.beginPath();
  ctx.moveTo(p.x - hPx * 0.14, p.y);
  ctx.lineTo(p.x, p.y - hPx);
  ctx.lineTo(p.x + hPx * 0.14, p.y);
  ctx.stroke();
  const ang = time * 0.9 + o.phase;
  ctx.strokeStyle = '#f3ead6';
  ctx.lineWidth = Math.max(1.2, p.scale * 0.5);
  for (let i = 0; i < 4; i++) {
    const a = ang + (i * Math.PI) / 2;
    ctx.beginPath();
    ctx.moveTo(p.x, p.y - hPx);
    ctx.lineTo(p.x + Math.cos(a) * hPx * 0.42, p.y - hPx + Math.sin(a) * hPx * 0.42);
    ctx.stroke();
  }
  ctx.fillStyle = '#a34d30';
  ctx.beginPath(); ctx.arc(p.x, p.y - hPx, Math.max(1.6, p.scale * 0.8), 0, Math.PI * 2); ctx.fill();
}

// missions.js — the four sorties of Cinderwind Courier: their definitions,
// spawns, objectives, scoring and on-screen markers (rings, drop targets,
// the touchdown zone), plus the waypoint autopilot that flies the ring
// course when the game is opened with ?demo=1.

import { clamp, terrainHeight, RUNWAY } from './world.js';
import { agl } from './aircraft.js';

export const MISSIONS = [
  {
    id: 'rings', name: 'RING RUN', key: '1',
    blurb: 'Thread all 8 glowing rings over the valley, then land at the strip.',
    brief: 'RING RUN — follow the gold ring',
  },
  {
    id: 'mail', name: 'MAIL DROP', key: '2',
    blurb: 'Three parcels for the village. Fly low, press SPACE over each target.',
    brief: 'MAIL DROP — 3 parcels for Cinderwind village',
  },
  {
    id: 'approach', name: 'FINAL APPROACH', key: '3',
    blurb: 'High and far out. Manage the descent and grease it into the zone.',
    brief: 'FINAL APPROACH — land in the touchdown zone',
  },
  {
    id: 'free', name: 'FREE FLIGHT', key: '4',
    blurb: 'The valley is yours. Take off from the strip and explore.',
    brief: 'FREE FLIGHT — no orders, just flying',
  },
];

const RING_COURSE = [
  [0, 95, -260], [150, 105, -700], [-120, 120, -1150], [-430, 110, -820],
  [-380, 95, -260], [60, 130, 320], [430, 115, -60], [520, 100, -430],
];
const RING_RADIUS = 27;
const DROP_TARGETS = [
  { x: 470, z: -250 }, { x: 565, z: -360 }, { x: 455, z: -395 },
];
const DROP_MAX_AGL = 110;

function wrapAngle(a) {
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}
function dist3(ax, ay, az, bx, by, bz) { return Math.hypot(ax - bx, ay - by, az - bz); }

export function createMission(id) {
  const def = MISSIONS.find((m) => m.id === id) || MISSIONS[0];
  const base = {
    def, done: false,
    onCrash: (plane, reason) => ({
      success: false, title: 'SORTIE LOST',
      lines: [reason || 'The courier went down over Cinderwind Valley.', `Hull reached ${Math.max(0, Math.round(plane.hull))}%. The mail will be late.`],
      score: 0,
    }),
  };
  if (id === 'rings') return { ...base, ...ringRun() };
  if (id === 'mail') return { ...base, ...mailDrop() };
  if (id === 'approach') return { ...base, ...finalApproach() };
  return { ...base, ...freeFlight() };
}

// ------------------------------------------------------------ RING RUN
function ringRun() {
  const rings = RING_COURSE.map((c, i) => {
    const prev = RING_COURSE[(i + RING_COURSE.length - 1) % RING_COURSE.length];
    const next = RING_COURSE[(i + 1) % RING_COURSE.length];
    let nx = next[0] - prev[0], ny = next[1] - prev[1], nz = next[2] - prev[2];
    const nl = Math.hypot(nx, ny, nz); nx /= nl; ny /= nl; nz /= nl;
    return { c, n: [nx, ny, nz], passed: false };
  });
  const state = { next: 0, score: 0, lastAt: 0, elapsed: 0, prevS: null };
  return {
    spawn: { x: 0, y: 132, z: 800, heading: 0, speed: 44, throttle: 0.72, fuel: 100 },
    objective(plane) {
      if (state.next >= rings.length) return 'ALL RINGS FLOWN — LAND AT THE STRIP TO FINISH';
      const r = rings[state.next];
      const d = Math.round(dist3(plane.x, plane.y, plane.z, r.c[0], r.c[1], r.c[2]));
      return `RING ${state.next + 1}/${rings.length} — ${d} M`;
    },
    update(plane, dt, fx) {
      state.elapsed += dt;
      if (state.next >= rings.length) return null;
      const r = rings[state.next];
      const s = (plane.x - r.c[0]) * r.n[0] + (plane.y - r.c[1]) * r.n[1] + (plane.z - r.c[2]) * r.n[2];
      if (state.prevS !== null && state.prevS < 0 && s >= 0) {
        const radial = dist3(plane.x, plane.y, plane.z, r.c[0], r.c[1], r.c[2]);
        if (radial < RING_RADIUS + 6) {
          r.passed = true;
          state.next++;
          const secs = state.elapsed - state.lastAt;
          state.lastAt = state.elapsed;
          const pts = 120 + Math.max(0, Math.round(40 - secs));
          state.score += pts;
          fx.chime();
          fx.announce(state.next >= rings.length ? 'ALL RINGS!' : `RING ${state.next}/${rings.length}  +${pts}`, '#ffd9a0');
          state.prevS = null;
          return null;
        }
      }
      state.prevS = s;
      return null;
    },
    onTouchdown(plane, td, fx) {
      if (state.next >= rings.length && td.onRunway) {
        const bonus = Math.round(plane.fuel) * 4 + Math.round(plane.hull);
        return {
          success: true, title: 'COURSE COMPLETE',
          lines: [
            `All 8 rings in ${Math.round(state.elapsed)} seconds.`,
            `Ring points ${state.score} · fuel bonus ${Math.round(plane.fuel) * 4} · hull bonus ${Math.round(plane.hull)}`,
          ],
          score: state.score + bonus,
        };
      }
      return {
        success: false, title: 'SORTIE OVER',
        lines: [`Down after ${state.next} of 8 rings.`, 'The course keeps. Fly it again.'],
        score: state.score,
      };
    },
    onStopped(plane) {
      if (state.next >= rings.length) return null; // judged at touchdown
      return { success: false, title: 'SORTIE OVER', lines: [`Stopped with ${rings.length - state.next} rings unflown.`], score: state.score };
    },
    draw(ctx, cam, plane, time) { drawRings(ctx, cam, rings, state.next, time); },
    autopilotTarget() {
      if (state.next >= rings.length) return { x: 0, y: 60, z: -900, cruise: 42 };
      const c = rings[state.next].c;
      return { x: c[0], y: c[1], z: c[2], cruise: 44 };
    },
    autopilotDrop() { return false; },
  };
}

function drawRings(ctx, cam, rings, next, time) {
  for (let i = rings.length - 1; i >= 0; i--) {
    const r = rings[i];
    const [cx, cy, cz] = r.c;
    // Ring frame: normal n, world-up corrected u, side s = u x n.
    let ux = -r.n[0] * r.n[1], uy = 1 - r.n[1] * r.n[1], uz = -r.n[2] * r.n[1];
    const ul = Math.hypot(ux, uy, uz) || 1; ux /= ul; uy /= ul; uz /= ul;
    const sx = uy * r.n[2] - uz * r.n[1], sy = uz * r.n[0] - ux * r.n[2], sz = ux * r.n[1] - uy * r.n[0];
    const pts = [];
    let visible = true;
    for (let k = 0; k <= 18; k++) {
      const a = (k / 18) * Math.PI * 2;
      const px = cx + RING_RADIUS * (Math.cos(a) * sx + Math.sin(a) * ux);
      const py = cy + RING_RADIUS * (Math.cos(a) * sy + Math.sin(a) * uy);
      const pz = cz + RING_RADIUS * (Math.cos(a) * sz + Math.sin(a) * uz);
      const p = cam.project(px, py, pz);
      if (!p) { visible = false; break; }
      pts.push(p);
    }
    if (!visible || !pts.length) continue;
    const isNext = i === next;
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(pts[0].x, pts[0].y);
    for (let k = 1; k < pts.length; k++) ctx.lineTo(pts[k].x, pts[k].y);
    ctx.closePath();
    if (r.passed) {
      ctx.strokeStyle = 'rgba(110,220,150,0.30)';
      ctx.lineWidth = 3;
    } else if (isNext) {
      const pulse = 0.75 + Math.sin(time * 4) * 0.25;
      ctx.strokeStyle = `rgba(255,207,110,${pulse})`;
      ctx.lineWidth = 6;
      ctx.shadowColor = '#ffcf6e';
      ctx.shadowBlur = 18;
      ctx.fillStyle = 'rgba(255,207,110,0.10)';
      ctx.fill();
    } else {
      ctx.strokeStyle = 'rgba(120,220,230,0.5)';
      ctx.lineWidth = 4;
    }
    ctx.stroke();
    ctx.restore();
    if (isNext) { // a beacon pillar so the next ring can be found at a glance
      const base = cam.project(cx, terrainHeight(cx, cz) + 1, cz);
      const top = cam.project(cx, cy, cz);
      if (base && top) {
        ctx.save();
        ctx.strokeStyle = 'rgba(255,207,110,0.30)';
        ctx.lineWidth = 3;
        ctx.setLineDash([8, 10]);
        ctx.beginPath(); ctx.moveTo(base.x, base.y); ctx.lineTo(top.x, top.y); ctx.stroke();
        ctx.restore();
      }
    }
  }
}

// ------------------------------------------------------------ MAIL DROP
function mailDrop() {
  const state = { idx: 0, parcels: 3, falling: null, score: 0, results: [] };
  return {
    spawn: { x: 240, y: 122, z: 250, heading: 0.46, speed: 42, throttle: 0.7, fuel: 85 },
    objective(plane) {
      if (state.falling) return 'PACKAGE AWAY…';
      if (state.idx >= DROP_TARGETS.length) return 'ALL PARCELS SENT — LAND AT THE STRIP';
      const t = DROP_TARGETS[state.idx];
      const d = Math.round(Math.hypot(plane.x - t.x, plane.z - t.z));
      return `DROP ${state.idx + 1}/3 — ${d} M · FLY BELOW ${DROP_MAX_AGL} M AGL, SPACE TO DROP`;
    },
    update(plane, dt, fx, actions) {
      if (actions.drop && !plane.onGround && !state.falling && state.idx < DROP_TARGETS.length && state.parcels > 0) {
        if (agl(plane) <= DROP_MAX_AGL) {
          state.parcels--;
          state.falling = {
            x: plane.x, y: plane.y - 3, z: plane.z,
            vx: Math.sin(plane.heading) * plane.speed, vy: plane.vy - 1, vz: -Math.cos(plane.heading) * plane.speed,
          };
          fx.packageAway();
          fx.announce('PACKAGE AWAY', '#ffd9a0');
        } else {
          fx.announce('TOO HIGH TO DROP', '#ff8a5c', 1.1);
        }
      }
      if (state.falling) {
        const pk = state.falling;
        pk.vy -= 9.8 * dt;
        pk.x += pk.vx * dt; pk.y += pk.vy * dt; pk.z += pk.vz * dt;
        const gy = terrainHeight(pk.x, pk.z);
        if (pk.y <= gy) {
          pk.y = gy;
          const t = DROP_TARGETS[state.idx];
          const d = Math.hypot(pk.x - t.x, pk.z - t.z);
          const pts = Math.max(0, Math.round(320 - d * 7));
          state.score += pts;
          state.results.push(`Parcel ${state.idx + 1}: ${Math.round(d)} m from the doorstep — ${pts} pts`);
          fx.thud();
          fx.announce(pts > 240 ? 'ON THE DOORSTEP!' : pts > 0 ? `PARCEL DOWN — ${pts} PTS` : 'PARCEL LOST', pts > 0 ? '#ffd9a0' : '#ff8a5c');
          state.falling = null;
          state.idx++;
        }
      }
      return null;
    },
    onTouchdown(plane, td) {
      if (state.idx >= DROP_TARGETS.length && td.onRunway) {
        return {
          success: state.score >= 300, title: state.score >= 300 ? 'MAIL DELIVERED' : 'MAIL DELIVERED — ROUGHLY',
          lines: [...state.results, `Fuel left ${Math.round(plane.fuel)}% · hull ${Math.round(plane.hull)}%`],
          score: state.score + Math.round(plane.fuel),
        };
      }
      return { success: false, title: 'SORTIE OVER', lines: [`Down with ${DROP_TARGETS.length - state.idx} parcels undelivered.`, ...state.results], score: state.score };
    },
    onStopped() { return null; },
    draw(ctx, cam, plane, time) { drawDropTargets(ctx, cam, state, time); },
    autopilotTarget(plane) {
      const t = DROP_TARGETS[Math.min(state.idx, DROP_TARGETS.length - 1)];
      return { x: t.x, y: terrainHeight(t.x, t.z) + 55, z: t.z, cruise: 40 };
    },
    autopilotDrop(plane) {
      if (state.idx >= DROP_TARGETS.length || state.falling) return false;
      const t = DROP_TARGETS[state.idx];
      return Math.hypot(plane.x - t.x, plane.z - t.z) < 55 && agl(plane) < DROP_MAX_AGL;
    },
  };
}

function drawDropTargets(ctx, cam, state, time) {
  DROP_TARGETS.forEach((t, i) => {
    if (i < state.idx) return;
    const gy = terrainHeight(t.x, t.z);
    const active = i === state.idx;
    const pts = [];
    for (let k = 0; k <= 16; k++) {
      const a = (k / 16) * Math.PI * 2;
      const p = cam.project(t.x + Math.cos(a) * 26, gy + 1, t.z + Math.sin(a) * 26);
      if (!p) return;
      pts.push(p);
    }
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(pts[0].x, pts[0].y);
    for (let k = 1; k < pts.length; k++) ctx.lineTo(pts[k].x, pts[k].y);
    ctx.closePath();
    ctx.strokeStyle = active ? `rgba(255,207,110,${0.7 + Math.sin(time * 4) * 0.3})` : 'rgba(255,207,110,0.35)';
    ctx.lineWidth = active ? 4 : 2.5;
    if (active) { ctx.shadowColor = '#ffcf6e'; ctx.shadowBlur = 12; }
    ctx.stroke();
    ctx.restore();
    if (active) {
      const base = cam.project(t.x, gy + 1, t.z);
      const top = cam.project(t.x, gy + 62, t.z);
      if (base && top) {
        ctx.save();
        ctx.strokeStyle = 'rgba(255,207,110,0.4)';
        ctx.lineWidth = 5;
        ctx.beginPath(); ctx.moveTo(base.x, base.y); ctx.lineTo(top.x, top.y); ctx.stroke();
        ctx.restore();
      }
    }
  });
  if (state.falling) {
    const pk = state.falling;
    const p = cam.project(pk.x, pk.y, pk.z);
    if (p) {
      const s = Math.max(2.5, 1.7 * p.scale);
      ctx.fillStyle = '#8a5a34';
      ctx.fillRect(p.x - s / 2, p.y - s / 2, s, s);
      ctx.fillStyle = 'rgba(255,240,214,0.9)';
      ctx.beginPath(); ctx.arc(p.x, p.y - s * 1.1, s * 0.55, 0, Math.PI * 2); ctx.fill();
    }
  }
}

// -------------------------------------------------------- FINAL APPROACH
function finalApproach() {
  const state = { td: null };
  return {
    spawn: { x: 60, y: 330, z: 2350, heading: 0, speed: 46, throttle: 0.55, fuel: 60 },
    objective(plane) {
      const d = Math.max(0, Math.round(plane.z - RUNWAY.z0));
      return `FINAL — THRESHOLD ${d} M · TOUCH DOWN IN THE ZONE, SINK UNDER 3 M/S`;
    },
    update(plane) {
      if (plane.onGround && plane.z < RUNWAY.z0 - 30 && plane.speed > 6) {
        return { success: false, title: 'OFF THE END', lines: ['She rolled past the end of the strip.', 'Brake earlier, arrive slower.'], score: 60 };
      }
      return null;
    },
    onTouchdown(plane, td) { state.td = td; return null; }, // judged when she stops
    onStopped(plane) {
      const td = state.td;
      if (!td) return { success: false, title: 'NO ARRIVAL', lines: ['The sortie ended without a landing.'], score: 0 };
      if (!td.onRunway) {
        return { success: false, title: 'IN THE FIELD', lines: ['Put down off the strip.', 'The mail sacks are in a ditch somewhere.'], score: 40 };
      }
      const lines = [];
      let score = 0;
      const inZone = td.z >= RUNWAY.touchdown.z0 && td.z <= RUNWAY.touchdown.z1;
      if (inZone) { score += 500; lines.push('Touchdown zone: nailed it — 500'); }
      else { score += 280; lines.push('On the strip, outside the zone — 280'); }
      if (td.sink > -1.2) { score += 250; lines.push(`Sink ${(-td.sink).toFixed(1)} m/s: a greaser — 250`); }
      else if (td.sink > -2.2) { score += 180; lines.push(`Sink ${(-td.sink).toFixed(1)} m/s: firm — 180`); }
      else { score += 90; lines.push(`Sink ${(-td.sink).toFixed(1)} m/s: hard — 90`); }
      const off = Math.abs(td.x - RUNWAY.cx);
      if (off < 5) { score += 150; lines.push('Centreline: perfect — 150'); }
      else if (off < 10) { score += 100; lines.push(`Centreline: ${off.toFixed(0)} m off — 100`); }
      else { score += 50; lines.push(`Centreline: ${off.toFixed(0)} m off — 50`); }
      if (td.speed < 38) { score += 100; lines.push('Arrival speed: disciplined — 100'); }
      return { success: true, title: 'LANDED', lines, score };
    },
    draw(ctx, cam) { drawTouchdownZone(ctx, cam); },
    autopilotTarget(plane) {
      const glideAlt = (z) => RUNWAY.elev + 1 + Math.max(0, (z - RUNWAY.z0)) * 0.115;
      const ahead = plane.z - 420;
      return { x: 0, y: plane.z < -200 ? RUNWAY.elev + 1.5 : glideAlt(ahead), z: ahead, cruise: plane.z < 300 ? 31 : 40 };
    },
    autopilotDrop() { return false; },
  };
}

function drawTouchdownZone(ctx, cam) {
  const y = RUNWAY.elev + 0.4;
  const corners = [
    [-RUNWAY.halfWidth, RUNWAY.touchdown.z0], [RUNWAY.halfWidth, RUNWAY.touchdown.z0],
    [RUNWAY.halfWidth, RUNWAY.touchdown.z1], [-RUNWAY.halfWidth, RUNWAY.touchdown.z1],
  ].map(([x, z]) => cam.project(x, y, z));
  if (corners.some((p) => !p)) return;
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(corners[0].x, corners[0].y);
  for (let i = 1; i < 4; i++) ctx.lineTo(corners[i].x, corners[i].y);
  ctx.closePath();
  ctx.fillStyle = 'rgba(255,207,110,0.16)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,207,110,0.8)';
  ctx.lineWidth = 2.5;
  ctx.stroke();
  ctx.restore();
}

// ----------------------------------------------------------- FREE FLIGHT
function freeFlight() {
  const state = { maxAlt: 0, airTime: 0, flew: false };
  return {
    spawn: { x: 0, y: RUNWAY.elev, z: 380, heading: 0, speed: 0, throttle: 0, fuel: 100, onGround: true },
    objective() { return 'FREE FLIGHT — TAKE OFF WHEN READY, LAND WHEN READY'; },
    update(plane, dt) {
      if (!plane.onGround) { state.flew = true; state.airTime += dt; state.maxAlt = Math.max(state.maxAlt, plane.y); }
      return null;
    },
    onTouchdown(plane, td) {
      if (!state.flew) return null;
      return {
        success: !td.crashed, title: 'SORTIE COMPLETE',
        lines: [
          `${Math.round(state.airTime)} seconds airborne, up to ${Math.round(state.maxAlt * 3.28084)} ft.`,
          td.onRunway ? 'Back on the home strip.' : 'Down in the valley — a long walk home.',
        ],
        score: Math.round(state.airTime) + Math.round(state.maxAlt),
      };
    },
    onStopped(plane) {
      if (!state.flew) return null;
      return { success: true, title: 'SORTIE COMPLETE', lines: [`${Math.round(state.airTime)} seconds airborne. The valley keeps.`], score: Math.round(state.airTime) };
    },
    draw() {},
    autopilotTarget(plane) { return { x: plane.x + Math.sin(plane.heading) * 500, y: 150, z: plane.z - Math.cos(plane.heading) * 500, cruise: 44 }; },
    autopilotDrop() { return false; },
  };
}

// ------------------------------------------------------------- autopilot
// A simple waypoint pilot used for ?demo=1 screenshot flights: it banks
// toward the mission's current target, holds the target's altitude and a
// cruise speed, and drops parcels when the mission says it is overhead.
export function createAutopilot(mission) {
  let dropped = false;
  return {
    controls(plane, dt) {
      const t = mission.autopilotTarget(plane);
      const dh = Math.atan2(t.x - plane.x, -(t.z - plane.z));
      const diff = wrapAngle(dh - plane.heading);
      const wantRoll = clamp(diff * 1.45, -0.82, 0.82);
      const altErr = t.y - plane.y;
      let wantPitch = clamp(altErr * 0.0058, -0.26, 0.3);
      if (agl(plane) < 50 && altErr > -6) wantPitch = Math.max(wantPitch, 0.14);
      const pitchErr = wantPitch - plane.pitch;
      let throttleTarget = clamp(0.6 + ((t.cruise || 43) - plane.speed) * 0.032, 0.12, 1);
      if (plane.onGround) {
        throttleTarget = 1;
        return { pitch: plane.speed > 30 ? 0.7 : 0, roll: 0, yaw: clamp(diff, -0.4, 0.4), throttleDelta: 0, throttleTarget, drop: false, brake: false };
      }
      let drop = false;
      if (!dropped && mission.autopilotDrop(plane)) { drop = true; dropped = true; }
      if (!mission.autopilotDrop(plane)) dropped = false;
      return {
        pitch: clamp(pitchErr * 3.4, -1, 1),
        roll: clamp(wantRoll / 1.02, -1, 1),
        yaw: clamp(diff * 0.5, -0.5, 0.5),
        throttleDelta: 0, throttleTarget, drop, brake: false,
      };
    },
  };
}

// main.js — Cinderwind Courier's boot and conductor: the game loop, the
// screen state machine (menu, flying, paused, results), the chase camera
// with its stall-buffet shake, and the wiring between input, physics,
// missions, instruments and audio. Open the page with ?demo=1 and the
// autopilot flies the ring course on its own (used for screenshots).

import { createInput, keyboardControls } from './input.js';
import { createAudio } from './audio.js';
import {
  createWorld, drawSky, drawTerrain, drawRunway, drawFeatures,
  createCamera, terrainHeight, clamp,
} from './world.js';
import { createPlane, stepPlane, drawPlane, drawShadow, agl } from './aircraft.js';
import { drawHUD, drawPanel, createAnnouncer, PANEL_H } from './instruments.js';
import { MISSIONS, createMission, createAutopilot } from './missions.js';

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const statusEl = document.getElementById('status');
const params = new URLSearchParams(location.search);
const DEMO = params.get('demo') === '1';

let W = 0, H = 0;
function fit() {
  const dpr = Math.min(devicePixelRatio || 1, 1.5);
  W = innerWidth; H = innerHeight;
  canvas.width = Math.round(W * dpr);
  canvas.height = Math.round(H * dpr);
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
}
addEventListener('resize', fit);
fit();

const input = createInput(canvas);
const audio = createAudio();
const world = createWorld();
const announcer = createAnnouncer();
const fx = {
  announce: (text, color, hold) => announcer.push(text, color, hold),
  chime: () => audio.ringChime(),
  thud: () => audio.dropThud(),
  packageAway: () => audio.packageAway(),
  success: () => audio.success(),
};

let screen = 'menu';
let paused = false;
let plane = null;
let mission = null;
let autopilot = null;
let result = null;
let resultAt = 0;
let menuAngle = 0.6;
let frame = 0;
const cam = { heading: 0, pitch: 0.1, roll: 0, x: 0, y: 160, z: 900 };
const best = loadBest();

function loadBest() {
  try { return JSON.parse(localStorage.getItem('cinderwind-best') || '{}'); } catch { return {}; }
}
function saveBest(id, score) {
  if (score > (best[id] || 0)) {
    best[id] = score;
    try { localStorage.setItem('cinderwind-best', JSON.stringify(best)); } catch { /* private mode */ }
  }
}

function startMission(id) {
  mission = createMission(id);
  plane = createPlane(mission.spawn);
  autopilot = DEMO ? createAutopilot(mission) : null;
  result = null;
  paused = false;
  screen = 'flying';
  cam.heading = plane.heading;
  cam.pitch = 0.08; cam.roll = 0;
  snapCamera();
  announcer.push(mission.def.brief, '#ffd9a0', 2.4);
  if (statusEl) statusEl.textContent = mission.def.brief;
}

function finish(r) {
  if (!r || result) return;
  result = r;
  resultAt = performance.now() / 1000;
  screen = 'results';
  if (r.success) { audio.success(); saveBest(mission.def.id, r.score); }
  if (statusEl) statusEl.textContent = `${r.title}. Score ${r.score}.`;
}

function snapCamera() {
  const back = backVector(cam.heading, cam.pitch);
  cam.x = plane.x - back[0] * 13.5;
  cam.y = plane.y - back[1] * 13.5 + 4.6;
  cam.z = plane.z - back[2] * 13.5;
}
function backVector(heading, pitch) {
  const cp = Math.cos(pitch);
  return [Math.sin(heading) * cp, Math.sin(pitch), -Math.cos(heading) * cp];
}
function wrapAngle(a) {
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

function updateCamera(dt) {
  cam.heading += wrapAngle(plane.heading - cam.heading) * Math.min(1, dt * 5.5);
  cam.pitch += (plane.pitch * 0.72 + 0.03 - cam.pitch) * Math.min(1, dt * 4.2);
  cam.roll += (plane.roll * 0.5 - cam.roll) * Math.min(1, dt * 4.5);
  const back = backVector(cam.heading, cam.pitch);
  const shake = (plane.buffet || 0) * 0.16;
  const jx = (Math.random() - 0.5) * shake, jy = (Math.random() - 0.5) * shake;
  cam.x = plane.x - back[0] * 13.5 + jx;
  cam.y = plane.y - back[1] * 13.5 + 4.6 + jy;
  cam.z = plane.z - back[2] * 13.5;
  const floorY = terrainHeight(cam.x, cam.z) + 2.4;
  if (cam.y < floorY) cam.y = floorY;
}
function chaseCamera() {
  return createCamera(cam.x, cam.y, cam.z, cam.heading, cam.pitch, cam.roll, W, H);
}
function orbitCamera() {
  const cx = 260, cz = -140, r = 640;
  const px = cx + Math.cos(menuAngle) * r;
  const pz = cz + Math.sin(menuAngle) * r;
  const heading = Math.atan2(cx - px, -(cz - pz));
  return createCamera(px, 215, pz, heading, -0.06, 0, W, H);
}

// ------------------------------------------------------------------ menu
const cards = [];
function drawMenu(time) {
  const camera = orbitCamera();
  drawSky(ctx, camera);
  drawTerrain(ctx, camera);
  drawRunway(ctx, camera);
  drawFeatures(ctx, camera, world, time);
  ctx.fillStyle = 'rgba(20,10,28,0.34)';
  ctx.fillRect(0, 0, W, H);
  ctx.textAlign = 'center';
  ctx.shadowColor = 'rgba(0,0,0,0.7)'; ctx.shadowBlur = 12;
  ctx.fillStyle = '#ffd9a0';
  ctx.font = '800 52px system-ui, sans-serif';
  ctx.fillText('CINDERWIND COURIER', W / 2, 110);
  ctx.font = '600 17px system-ui, sans-serif';
  ctx.fillStyle = '#ffe9bd';
  ctx.fillText('Mail flights over a golden valley — rings, parcels and one dirt strip.', W / 2, 142);
  ctx.shadowBlur = 0;
  cards.length = 0;
  const cw = 330, ch = 92, gap = 18;
  const x0 = W / 2 - cw - gap / 2, y0 = 178;
  MISSIONS.forEach((m, i) => {
    const x = x0 + (i % 2) * (cw + gap);
    const y = y0 + Math.floor(i / 2) * (ch + gap);
    const hover = input.mouse.x >= x && input.mouse.x <= x + cw && input.mouse.y >= y && input.mouse.y <= y + ch;
    cards.push({ x, y, w: cw, h: ch, id: m.id });
    ctx.fillStyle = hover ? 'rgba(66,40,86,0.92)' : 'rgba(34,22,50,0.88)';
    ctx.fillRect(x, y, cw, ch);
    ctx.strokeStyle = hover ? '#ffb35c' : 'rgba(255,217,160,0.4)';
    ctx.lineWidth = hover ? 2.5 : 1.5;
    ctx.strokeRect(x, y, cw, ch);
    ctx.textAlign = 'left';
    ctx.fillStyle = '#ffd9a0';
    ctx.font = '800 20px system-ui, sans-serif';
    ctx.fillText(`${m.key} · ${m.name}`, x + 16, y + 30);
    ctx.fillStyle = '#e8ddc9';
    ctx.font = '13.5px system-ui, sans-serif';
    wrapText(m.blurb, x + 16, y + 52, cw - 32, 17);
    if (best[m.id]) {
      ctx.textAlign = 'right';
      ctx.fillStyle = '#ffb35c';
      ctx.font = '700 13px ui-monospace, monospace';
      ctx.fillText(`BEST ${best[m.id]}`, x + cw - 14, y + 30);
      ctx.textAlign = 'left';
    }
  });
  ctx.textAlign = 'center';
  ctx.fillStyle = 'rgba(255,233,189,0.85)';
  ctx.font = '13.5px system-ui, sans-serif';
  const cy = y0 + 2 * ch + gap + 44;
  ctx.fillText('W/S or Shift/Ctrl — throttle · Arrow keys — pitch and roll · A/D — rudder · SPACE — drop parcel / brake', W / 2, cy);
  ctx.fillText('P — pause · R — restart · M — sound on/off · Click a sortie (or press 1–4) to fly', W / 2, cy + 20);
}
function wrapText(text, x, y, maxW, lineH) {
  const words = text.split(' ');
  let line = '', yy = y;
  for (const word of words) {
    const trial = line ? line + ' ' + word : word;
    if (ctx.measureText(trial).width > maxW && line) {
      ctx.fillText(line, x, yy); yy += lineH; line = word;
    } else line = trial;
  }
  if (line) ctx.fillText(line, x, yy);
}

// --------------------------------------------------------------- results
function drawResults(time) {
  const camera = chaseCamera();
  drawSky(ctx, camera);
  drawTerrain(ctx, camera);
  drawRunway(ctx, camera);
  drawFeatures(ctx, camera, world, time);
  if (plane) { drawShadow(ctx, camera, plane); drawPlane(ctx, camera, plane, time); }
  ctx.fillStyle = 'rgba(18,9,26,0.55)';
  ctx.fillRect(0, 0, W, H);
  const pw = 460, ph = 250 + result.lines.length * 24;
  const x = W / 2 - pw / 2, y = H / 2 - ph / 2 - 30;
  ctx.fillStyle = 'rgba(30,20,46,0.95)';
  ctx.fillRect(x, y, pw, ph);
  ctx.strokeStyle = result.success ? '#7fd67f' : '#ff8a5c';
  ctx.lineWidth = 2;
  ctx.strokeRect(x, y, pw, ph);
  ctx.textAlign = 'center';
  ctx.fillStyle = result.success ? '#a9e8a9' : '#ffb59d';
  ctx.font = '800 32px system-ui, sans-serif';
  ctx.fillText(result.title, W / 2, y + 52);
  ctx.fillStyle = '#ffd9a0';
  ctx.font = '800 40px ui-monospace, monospace';
  ctx.fillText(String(result.score), W / 2, y + 102);
  ctx.font = '600 12px system-ui, sans-serif';
  ctx.fillStyle = '#9fc3e8';
  ctx.fillText('SCORE', W / 2, y + 122);
  ctx.textAlign = 'left';
  ctx.font = '15px system-ui, sans-serif';
  ctx.fillStyle = '#e8ddc9';
  result.lines.forEach((line, i) => ctx.fillText(line, x + 30, y + 156 + i * 24));
  ctx.textAlign = 'center';
  ctx.font = '700 15px system-ui, sans-serif';
  ctx.fillStyle = '#ffe9bd';
  ctx.fillText('R — fly again      ENTER — mission menu', W / 2, y + ph - 22);
  resultButtons.length = 0;
  resultButtons.push({ x: x + 40, y: y + ph - 52, w: 170, h: 34, action: 'again' });
  resultButtons.push({ x: x + pw - 210, y: y + ph - 52, w: 170, h: 34, action: 'menu' });
  for (const b of resultButtons) {
    ctx.strokeStyle = 'rgba(255,217,160,0.35)';
    ctx.lineWidth = 1;
    ctx.strokeRect(b.x, b.y, b.w, b.h);
  }
}
const resultButtons = [];

// ----------------------------------------------------------------- loop
let last = performance.now();
function frameLoop(now) {
  requestAnimationFrame(frameLoop);
  const dt = clamp((now - last) / 1000, 0, 0.05);
  last = now;
  frame++;
  const time = now / 1000;

  if (input.wasPressed('KeyM') && screen !== 'results') {
    audio.setMuted(!audio.isMuted());
    announcer.push(audio.isMuted() ? 'SOUND OFF' : 'SOUND ON', '#ffe9bd', 0.9);
  }

  if (screen === 'menu') {
    menuAngle += dt * 0.045;
    drawMenu(time);
    if (input.mouse.clicked) {
      audio.unlock();
      const c = cards.find((k) => input.mouse.clickX >= k.x && input.mouse.clickX <= k.x + k.w
        && input.mouse.clickY >= k.y && input.mouse.clickY <= k.y + k.h);
      if (c) startMission(c.id);
    }
    for (const m of MISSIONS) {
      if (input.wasPressed('Digit' + m.key)) { audio.unlock(); startMission(m.id); }
    }
  } else if (screen === 'flying' || screen === 'results') {
    if (screen === 'flying' && (input.wasPressed('KeyP') || input.wasPressed('Escape'))) paused = !paused;
    if (screen === 'flying' && input.wasPressed('KeyR')) startMission(mission.def.id);
    if (!paused && screen === 'flying') {
      const controls = autopilot ? autopilot.controls(plane, dt) : keyboardControls(input);
      const events = stepPlane(plane, controls, dt);
      audio.setEngine(plane.throttle, plane.speed, plane.speed > 2 || plane.throttle > 0.03);
      if (plane.stalled && frame % 26 === 0) audio.stallBuzz();
      if (events.tookOff) announcer.push('AIRBORNE', '#cfe8c9', 1.1);
      if (events.touchedDown && !events.crashed) audio.touchdown();
      if (events.scraped > 0) announcer.push(`HARD ARRIVAL — HULL ${Math.round(plane.hull)}%`, '#ff8a5c', 1.6);
      if (events.crashed) {
        audio.crashThump();
        finish(mission.onCrash(plane));
      } else if (events.touchedDown) {
        const r = mission.onTouchdown(plane, events.touchedDown, fx);
        if (r) finish(r);
      }
      if (!result) {
        const r = mission.update(plane, dt, fx, { drop: !!controls.drop });
        if (r) finish(r);
        else if (plane.onGround && plane.stopped && mission.onStopped) {
          const r2 = mission.onStopped(plane);
          if (r2) finish(r2);
        }
      }
      updateCamera(dt);
    }
    if (screen === 'flying') {
      const camera = chaseCamera();
      drawSky(ctx, camera);
      drawTerrain(ctx, camera);
      drawRunway(ctx, camera);
      drawShadow(ctx, camera, plane);
      drawFeatures(ctx, camera, world, time);
      mission.draw(ctx, camera, plane, time);
      drawPlane(ctx, camera, plane, time);
      drawHUD(ctx, W, H - PANEL_H, plane, mission.objective(plane), agl(plane));
      drawPanel(ctx, W, H, plane);
      announcer.draw(ctx, W, H - PANEL_H);
      if (DEMO) {
        ctx.font = '700 12px ui-monospace, monospace';
        ctx.textAlign = 'right';
        ctx.fillStyle = 'rgba(255,233,189,0.75)';
        ctx.fillText('DEMO AUTOPILOT', W - 16, H - PANEL_H - 12);
      }
      if (paused) {
        ctx.fillStyle = 'rgba(16,8,24,0.5)';
        ctx.fillRect(0, 0, W, H - PANEL_H);
        ctx.textAlign = 'center';
        ctx.fillStyle = '#ffd9a0';
        ctx.font = '800 36px system-ui, sans-serif';
        ctx.fillText('PAUSED', W / 2, (H - PANEL_H) / 2);
        ctx.font = '600 15px system-ui, sans-serif';
        ctx.fillText('P or Esc to fly on', W / 2, (H - PANEL_H) / 2 + 30);
      }
    } else {
      drawResults(time);
      if (input.wasPressed('KeyR') || (input.mouse.clicked && hitButton('again'))) startMission(mission.def.id);
      else if (input.wasPressed('Enter') || input.wasPressed('KeyM') || (input.mouse.clicked && hitButton('menu'))) {
        screen = 'menu'; result = null; plane = null; mission = null;
      } else if (DEMO && time - resultAt > 4) startMission(mission.def.id);
    }
  }
  input.endFrame();
}
function hitButton(action) {
  const b = resultButtons.find((k) => k.action === action);
  return b && input.mouse.clickX >= b.x && input.mouse.clickX <= b.x + b.w
    && input.mouse.clickY >= b.y && input.mouse.clickY <= b.y + b.h;
}

// A hidden tab must never cost the pilot a sortie: auto-pause on blur.
document.addEventListener('visibilitychange', () => {
  if (document.hidden && screen === 'flying' && !paused) {
    paused = true;
    announcer.push('PAUSED', '#ffd9a0', 1.2);
  }
});

if (DEMO) startMission('rings');
requestAnimationFrame(frameLoop);

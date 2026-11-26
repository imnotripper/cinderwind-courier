// instruments.js — everything the pilot reads: the HUD (altitude, speed,
// heading, compass strip, fuel and hull bars, the objective line, warning
// banners) and the lit cockpit panel along the bottom (artificial horizon,
// altimeter, airspeed and heading dials, throttle gauge). Drawn last, over
// the world, in screen space.

import { clamp, RUNWAY } from './world.js';

export const PANEL_H = 148;
const FT = 3.28084;
const KT = 1.94384;

export const toFt = (m) => Math.round(m * FT);
export const toKt = (ms) => Math.round(ms * KT);
export const toDeg = (rad) => ((Math.round(rad * 180 / Math.PI) % 360) + 360) % 360;

// ------------------------------------------------------------- announcer
// Centre-screen banners: STALL, PACKAGE AWAY, SORTIE COMPLETE... one at a
// time, fading in and out. The mission layer and main push; draw renders.
export function createAnnouncer() {
  let current = null;
  return {
    push(text, color = '#ffd9a0', hold = 1.7) {
      current = { text, color, until: performance.now() / 1000 + hold, born: performance.now() / 1000 };
    },
    clear() { current = null; },
    draw(ctx, w, h) {
      if (!current) return;
      const now = performance.now() / 1000;
      if (now > current.until) { current = null; return; }
      const age = now - current.born;
      const alpha = clamp(Math.min(age / 0.18, (current.until - now) / 0.3), 0, 1);
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.font = '800 34px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.shadowColor = 'rgba(0,0,0,0.8)';
      ctx.shadowBlur = 10;
      ctx.fillStyle = current.color;
      ctx.fillText(current.text, w / 2, h * 0.3);
      ctx.restore();
    },
  };
}

// ------------------------------------------------------------------ HUD
export function drawHUD(ctx, w, h, plane, objective, aglM) {
  ctx.save();
  ctx.textBaseline = 'alphabetic';
  // Readouts, top left.
  ctx.font = '700 17px ui-monospace, Menlo, monospace';
  ctx.textAlign = 'left';
  ctx.shadowColor = 'rgba(0,0,0,0.85)';
  ctx.shadowBlur = 5;
  const alt = toFt(plane.y), spd = toKt(plane.speed), hdg = toDeg(plane.heading);
  ctx.fillStyle = '#ffe9bd';
  ctx.fillText(`ALT ${String(alt).padStart(5, ' ')} FT`, 18, 30);
  ctx.fillText(`SPD ${String(spd).padStart(3, ' ')} KT`, 18, 54);
  ctx.fillText(`HDG ${String(hdg).padStart(3, '0')}°`, 18, 78);
  ctx.font = '600 13px ui-monospace, Menlo, monospace';
  ctx.fillStyle = plane.vy < -0.5 ? '#ffb35c' : '#cfe8c9';
  ctx.fillText(`VS ${plane.vy >= 0 ? '+' : ''}${Math.round(plane.vy * FT * 60 / 100) * 100} FPM   AGL ${toFt(aglM)} FT`, 18, 100);

  drawCompassStrip(ctx, w, plane.heading);
  drawBars(ctx, w, plane);

  // The objective line, under the compass.
  if (objective) {
    ctx.font = '700 16px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillStyle = '#ffd9a0';
    ctx.fillText(objective, w / 2, 66);
  }

  // Warnings that must not be missed.
  ctx.textAlign = 'center';
  if (plane.stalled) {
    if (Math.floor(performance.now() / 280) % 2 === 0) {
      ctx.font = '800 26px system-ui, sans-serif';
      ctx.fillStyle = '#ff5a47';
      ctx.fillText('STALL', w / 2, h * 0.22);
    }
  } else if (plane.engineOut) {
    ctx.font = '800 22px system-ui, sans-serif';
    ctx.fillStyle = '#ff8a5c';
    ctx.fillText('FUEL EMPTY — GLIDE IN', w / 2, h * 0.22);
  }
  ctx.restore();
}

function drawCompassStrip(ctx, w, heading) {
  const cx = w / 2, y = 14, width = 340;
  ctx.save();
  ctx.beginPath(); ctx.rect(cx - width / 2, y - 4, width, 30); ctx.clip();
  ctx.fillStyle = 'rgba(16,10,24,0.55)';
  ctx.fillRect(cx - width / 2, y - 4, width, 30);
  const deg = heading * 180 / Math.PI;
  ctx.font = '700 13px ui-monospace, Menlo, monospace';
  ctx.textAlign = 'center';
  for (let d = -50; d <= 50; d += 5) {
    const world = Math.round((deg + d) / 5) * 5;
    const x = cx + (world - deg) * 3.4;
    const norm = ((world % 360) + 360) % 360;
    ctx.fillStyle = '#ffe9bd';
    ctx.fillRect(x - 0.5, y + 14, 1, norm % 30 === 0 ? 8 : 5);
    if (norm % 30 === 0) {
      const label = norm === 0 ? 'N' : norm === 90 ? 'E' : norm === 180 ? 'S' : norm === 270 ? 'W' : String(norm / 10).padStart(2, '0');
      ctx.fillText(label, x, y + 11);
    }
  }
  ctx.restore();
  ctx.fillStyle = '#ffb35c';
  ctx.beginPath();
  ctx.moveTo(cx - 6, y + 27); ctx.lineTo(cx + 6, y + 27); ctx.lineTo(cx, y + 34);
  ctx.closePath(); ctx.fill();
}

function drawBars(ctx, w, plane) {
  const bw = 158, x = w - bw - 18;
  const bar = (yy, label, value, color, lowColor) => {
    ctx.font = '700 12px ui-monospace, Menlo, monospace';
    ctx.textAlign = 'left';
    ctx.fillStyle = '#ffe9bd';
    ctx.fillText(label, x, yy + 4);
    ctx.fillStyle = 'rgba(10,8,16,0.6)';
    ctx.fillRect(x + 44, yy - 6, bw - 44, 11);
    ctx.fillStyle = value <= 25 ? lowColor : color;
    ctx.fillRect(x + 45, yy - 5, (bw - 46) * clamp(value, 0, 100) / 100, 9);
    ctx.strokeStyle = 'rgba(255,233,189,0.4)';
    ctx.strokeRect(x + 44, yy - 6, bw - 44, 11);
  };
  bar(24, 'FUEL', plane.fuel, '#ffb35c', '#ff5a47');
  bar(48, 'HULL', plane.hull, '#7fd67f', '#ff5a47');
}

// -------------------------------------------------------- cockpit panel
export function drawPanel(ctx, w, h, plane) {
  const y0 = h - PANEL_H;
  ctx.save();
  const g = ctx.createLinearGradient(0, y0, 0, h);
  g.addColorStop(0, '#241a30');
  g.addColorStop(0.12, '#171021');
  g.addColorStop(1, '#0d0916');
  ctx.fillStyle = g;
  ctx.fillRect(0, y0, w, PANEL_H);
  ctx.fillStyle = 'rgba(255,179,92,0.5)';
  ctx.fillRect(0, y0, w, 2);

  const cy = y0 + PANEL_H / 2 + 6;
  const r = 52;
  const xs = [86, 218, 350, 482];
  drawHorizon(ctx, xs[0], cy, r, plane);
  drawAltimeter(ctx, xs[1], cy, r, plane);
  drawAirspeed(ctx, xs[2], cy, r, plane);
  drawHeadingDial(ctx, xs[3], cy, r, plane);
  drawThrottle(ctx, 566, y0 + 16, PANEL_H - 32, plane);
  drawPanelLabels(ctx, w, y0, plane);
  ctx.restore();
}

function dialFace(ctx, cx, cy, r, label) {
  ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.fillStyle = '#0a0f1c';
  ctx.fill();
  ctx.lineWidth = 3;
  ctx.strokeStyle = '#3d4a63';
  ctx.stroke();
  ctx.beginPath(); ctx.arc(cx, cy, r - 2, 0, Math.PI * 2);
  ctx.strokeStyle = 'rgba(140,190,255,0.25)';
  ctx.lineWidth = 1;
  ctx.stroke();
  ctx.font = '700 10px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillStyle = '#9fc3e8';
  ctx.fillText(label, cx, cy + r - 9);
}

function needle(ctx, cx, cy, angle, len, color = '#ffb35c', width = 3) {
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.shadowColor = color;
  ctx.shadowBlur = 6;
  ctx.beginPath();
  ctx.moveTo(cx - Math.cos(angle) * len * 0.18, cy - Math.sin(angle) * len * 0.18);
  ctx.lineTo(cx + Math.cos(angle) * len, cy + Math.sin(angle) * len);
  ctx.stroke();
  ctx.shadowBlur = 0;
  ctx.fillStyle = '#d8dee9';
  ctx.beginPath(); ctx.arc(cx, cy, 3.4, 0, Math.PI * 2); ctx.fill();
}

function drawHorizon(ctx, cx, cy, r, plane) {
  ctx.save();
  ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.clip();
  ctx.fillStyle = '#0a0f1c'; ctx.fillRect(cx - r, cy - r, r * 2, r * 2);
  ctx.translate(cx, cy);
  ctx.rotate(-plane.roll);
  const pitchPx = clamp(plane.pitch, -0.5, 0.5) * 95;
  ctx.fillStyle = '#3f7fbf';
  ctx.fillRect(-r * 1.5, -r * 1.5 + pitchPx, r * 3, r * 1.5);
  ctx.fillStyle = '#8a5a34';
  ctx.fillRect(-r * 1.5, pitchPx, r * 3, r * 1.5);
  ctx.strokeStyle = 'rgba(255,255,255,0.85)';
  ctx.lineWidth = 1.4;
  for (const deg of [-20, -10, 10, 20]) {
    const yy = pitchPx + deg * 2.4;
    const len = deg % 20 === 0 ? 17 : 11;
    ctx.beginPath(); ctx.moveTo(-len, yy); ctx.lineTo(len, yy); ctx.stroke();
  }
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 2;
  ctx.beginPath(); ctx.moveTo(-r * 1.5, pitchPx); ctx.lineTo(r * 1.5, pitchPx); ctx.stroke();
  ctx.restore();
  // The fixed aircraft symbol and the bezel.
  ctx.strokeStyle = '#ffb35c';
  ctx.lineWidth = 3.4;
  ctx.shadowColor = '#ffb35c'; ctx.shadowBlur = 6;
  ctx.beginPath();
  ctx.moveTo(cx - 26, cy); ctx.lineTo(cx - 9, cy); ctx.lineTo(cx - 9, cy + 6);
  ctx.moveTo(cx + 26, cy); ctx.lineTo(cx + 9, cy); ctx.lineTo(cx + 9, cy + 6);
  ctx.stroke();
  ctx.shadowBlur = 0;
  ctx.beginPath(); ctx.arc(cx, cy, 2.6, 0, Math.PI * 2); ctx.fillStyle = '#ffb35c'; ctx.fill();
  ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.lineWidth = 3; ctx.strokeStyle = '#3d4a63'; ctx.stroke();
  ctx.font = '700 10px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillStyle = '#9fc3e8';
  ctx.fillText('ATTITUDE', cx, cy + r - 9);
  ctx.restore();
}

function drawAltimeter(ctx, cx, cy, r, plane) {
  dialFace(ctx, cx, cy, r, 'ALTIMETER');
  ctx.font = '600 10px ui-monospace, monospace';
  ctx.fillStyle = '#cfe0f2';
  ctx.textAlign = 'center';
  for (let i = 0; i < 10; i++) {
    const a = -Math.PI / 2 + (i / 10) * Math.PI * 2;
    const x = cx + Math.cos(a) * (r - 13), y = cy + Math.sin(a) * (r - 13);
    ctx.fillText(String(i), x, y + 3.5);
    ctx.fillRect(cx + Math.cos(a) * (r - 5) - 0.75, cy + Math.sin(a) * (r - 5) - 0.75, 1.5, 1.5);
  }
  const ft = plane.y * FT;
  needle(ctx, cx, cy, -Math.PI / 2 + ((ft % 1000) / 1000) * Math.PI * 2, r - 16);
  needle(ctx, cx, cy, -Math.PI / 2 + ((ft % 10000) / 10000) * Math.PI * 2, r - 27, '#e8eef7', 2);
  ctx.font = '700 11px ui-monospace, monospace';
  ctx.fillStyle = '#ffd9a0';
  ctx.fillText(`${Math.round(ft)} FT`, cx, cy + 24);
}

function drawAirspeed(ctx, cx, cy, r, plane) {
  dialFace(ctx, cx, cy, r, 'AIRSPEED');
  const maxKt = 160;
  ctx.font = '600 10px ui-monospace, monospace';
  ctx.fillStyle = '#cfe0f2';
  ctx.textAlign = 'center';
  for (let v = 0; v <= maxKt; v += 20) {
    const a = Math.PI * 0.75 + (v / maxKt) * Math.PI * 1.5;
    const x = cx + Math.cos(a) * (r - 13), y = cy + Math.sin(a) * (r - 13);
    ctx.fillText(String(v), x, y + 3.5);
  }
  // Stall arc in red, cruise arc in green.
  ctx.lineWidth = 3.4;
  ctx.strokeStyle = '#ff5a47';
  ctx.beginPath(); ctx.arc(cx, cy, r - 6, Math.PI * 0.75, Math.PI * 0.75 + (50 / maxKt) * Math.PI * 1.5); ctx.stroke();
  ctx.strokeStyle = '#7fd67f';
  ctx.beginPath(); ctx.arc(cx, cy, r - 6, Math.PI * 0.75 + (55 / maxKt) * Math.PI * 1.5, Math.PI * 0.75 + (105 / maxKt) * Math.PI * 1.5); ctx.stroke();
  const kt = plane.speed * KT;
  needle(ctx, cx, cy, Math.PI * 0.75 + (clamp(kt, 0, maxKt) / maxKt) * Math.PI * 1.5, r - 16);
  ctx.font = '700 11px ui-monospace, monospace';
  ctx.fillStyle = '#ffd9a0';
  ctx.fillText(`${Math.round(kt)} KT`, cx, cy + 24);
}

function drawHeadingDial(ctx, cx, cy, r, plane) {
  dialFace(ctx, cx, cy, r, 'HEADING');
  ctx.save();
  ctx.beginPath(); ctx.arc(cx, cy, r - 4, 0, Math.PI * 2); ctx.clip();
  ctx.font = '700 11px ui-monospace, monospace';
  ctx.textAlign = 'center';
  for (let d = 0; d < 360; d += 15) {
    const a = -Math.PI / 2 + (d * Math.PI / 180) - plane.heading;
    const x = cx + Math.cos(a) * (r - 14), y = cy + Math.sin(a) * (r - 14);
    if (d % 90 === 0) {
      ctx.fillStyle = '#ffd9a0';
      ctx.fillText(d === 0 ? 'N' : d === 90 ? 'E' : d === 180 ? 'S' : 'W', x, y + 4);
    } else if (d % 45 === 0) {
      ctx.fillStyle = '#9fc3e8';
      ctx.fillRect(x - 1, y - 1, 2, 2);
    }
  }
  ctx.restore();
  // The lubber line and a little plane at the top.
  ctx.fillStyle = '#ffb35c';
  ctx.beginPath();
  ctx.moveTo(cx - 5, cy - r + 2); ctx.lineTo(cx + 5, cy - r + 2); ctx.lineTo(cx, cy - r + 11);
  ctx.closePath(); ctx.fill();
  ctx.font = '700 12px ui-monospace, monospace';
  ctx.fillStyle = '#ffd9a0';
  ctx.textAlign = 'center';
  ctx.fillText(`${String(toDeg(plane.heading)).padStart(3, '0')}°`, cx, cy + 24);
}

function drawThrottle(ctx, x, y, height, plane) {
  ctx.font = '700 10px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillStyle = '#9fc3e8';
  ctx.fillText('THROTTLE', x + 13, y + 2);
  ctx.fillStyle = '#0a0f1c';
  ctx.fillRect(x, y + 8, 26, height - 26);
  ctx.strokeStyle = '#3d4a63';
  ctx.lineWidth = 2;
  ctx.strokeRect(x, y + 8, 26, height - 26);
  const fillH = (height - 28) * plane.throttle;
  const g = ctx.createLinearGradient(0, y + height - 18, 0, y + 8);
  g.addColorStop(0, '#b5502e');
  g.addColorStop(1, '#ffb35c');
  ctx.fillStyle = g;
  ctx.fillRect(x + 2, y + 8 + (height - 26) - fillH, 22, fillH);
  ctx.font = '700 12px ui-monospace, monospace';
  ctx.fillStyle = '#ffd9a0';
  ctx.fillText(`${Math.round(plane.throttle * 100)}%`, x + 13, y + height - 2);
}

function drawPanelLabels(ctx, w, y0, plane) {
  ctx.font = '600 11px ui-monospace, Menlo, monospace';
  ctx.textAlign = 'right';
  ctx.fillStyle = '#8fa8c8';
  const info = 'CINDERWIND VALLEY · STRIP ELEV 12 FT';
  ctx.fillText(info, w - 16, y0 + 24);
  ctx.fillStyle = plane.onGround ? '#7fd67f' : '#5f7896';
  ctx.fillText(plane.onGround ? '● ROLLING' : '○ AIRBORNE', w - 16, y0 + 44);
}

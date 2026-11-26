// aircraft.js — the courier plane: flight physics (throttle, lift, stall,
// turning, fuel burn, ground handling, crash and landing judgement) and the
// drawing of the plane itself in chase view, with its ground shadow.
// Units: metres, m/s, radians. Heading 0 is north and grows clockwise.

import { clamp, lerp, terrainHeight, groundInfo } from './world.js';

export const STALL_SPEED = 26;
export const ROTATE_SPEED = 29;

export function createPlane(spawn) {
  return {
    x: spawn.x, y: spawn.y, z: spawn.z,
    heading: spawn.heading || 0,
    pitch: 0, roll: 0,
    speed: spawn.speed || 0,
    vy: 0,
    throttle: spawn.throttle ?? 0,
    fuel: spawn.fuel ?? 100,
    hull: 100,
    onGround: !!spawn.onGround,
    stalled: false,
    engineOut: false,
    stopped: false,
    propPhase: 0,
    flightTime: 0,
  };
}

// Advances the plane by dt seconds. `controls` is the packet from input.js
// (or the autopilot): { pitch, roll, yaw, throttleDelta, throttleTarget,
// brake }. Returns flight events for the mission layer to judge.
export function stepPlane(plane, controls, dt) {
  const events = { touchedDown: null, crashed: false, tookOff: false, scraped: 0 };
  const ground = groundInfo(plane.x, plane.z);
  plane.flightTime += dt;

  // Throttle: a target (autopilot) wins over the keyboard rate.
  if (controls.throttleTarget != null) {
    const diff = controls.throttleTarget - plane.throttle;
    plane.throttle += clamp(diff, -dt * 0.55, dt * 0.55);
  } else {
    plane.throttle = clamp(plane.throttle + (controls.throttleDelta || 0) * dt * 0.55, 0, 1);
  }
  if (plane.fuel <= 0) { plane.fuel = 0; plane.engineOut = true; plane.throttle = 0; }
  else plane.engineOut = false;

  // Roll answers first: bank is what turns the plane.
  const targetRoll = (controls.roll || 0) * 1.02;
  const rollRate = targetRoll !== 0 || Math.abs(plane.roll) > 0.02 ? 3.1 : 2.0;
  plane.roll += clamp(targetRoll - plane.roll, -rollRate * dt, rollRate * dt);
  if (!plane.onGround) {
    const turnAuthority = 9.8 / Math.max(plane.speed, 17);
    plane.heading += Math.tan(clamp(plane.roll, -1.1, 1.1)) * turnAuthority * 0.92 * dt;
    plane.heading += (controls.yaw || 0) * 0.22 * dt;
  } else if (plane.speed > 1) {
    plane.heading += (controls.yaw || 0) * 0.55 * dt * Math.min(1, plane.speed / 9);
    plane.heading += (controls.roll || 0) * 0.3 * dt * Math.min(1, plane.speed / 9);
  }

  // Pitch: the elevator, with a stall that drops the nose on its own.
  plane.stalled = !plane.onGround && plane.speed < STALL_SPEED;
  // Buffet: how hard the airframe shakes as the stall deepens (the camera
  // in main.js reads this; at the stall break the shake is worst).
  plane.buffet = plane.stalled ? Math.min(1, (STALL_SPEED - plane.speed) / 9 + 0.35) : 0;
  if (plane.stalled) {
    plane.pitch += clamp(-0.34 - plane.pitch, -1.1 * dt, 1.1 * dt);
  } else if (!plane.onGround) {
    plane.pitch += (controls.pitch || 0) * 0.85 * dt;
    plane.pitch += clamp(0 - plane.pitch, -0.12 * dt, 0.12 * dt) * 0.4;
    plane.pitch = clamp(plane.pitch, -0.5, 0.42);
  }

  // Speed: thrust against drag and the gravity of the climb.
  const thrust = plane.engineOut ? 0 : plane.throttle * 10.2;
  let accel = thrust - 0.0028 * plane.speed * plane.speed - Math.sin(plane.pitch) * 5.4;
  if (plane.onGround) {
    accel -= 1.1; // rolling resistance
    if (controls.brake) accel -= 6.5;
    if (plane.speed < 0.4 && plane.throttle < 0.05) { plane.speed = 0; plane.stopped = true; }
    else plane.stopped = false;
  }
  plane.speed = clamp(plane.speed + accel * dt, 0, 72);

  // Vertical: pitch and speed make climb; a stalled wing just sinks.
  if (!plane.onGround) {
    let targetVy = Math.sin(plane.pitch) * plane.speed;
    if (plane.speed < 31) targetVy -= (31 - plane.speed) * 0.34; // mush at low speed
    if (plane.stalled) targetVy -= 4.6;
    plane.vy += clamp(targetVy - plane.vy, -9 * dt, 9 * dt);
  } else plane.vy = 0;

  // Move.
  const cosP = Math.cos(plane.pitch);
  plane.x += Math.sin(plane.heading) * plane.speed * cosP * dt;
  plane.z += -Math.cos(plane.heading) * plane.speed * cosP * dt;
  plane.y += plane.vy * dt;
  plane.propPhase += dt * (4 + plane.throttle * 46 + plane.speed * 0.25);

  // Fuel burns with the throttle setting, not the speed.
  if (!plane.engineOut) plane.fuel = Math.max(0, plane.fuel - (0.12 + 0.5 * plane.throttle) * dt);

  // Ground contact.
  const floorY = ground.height;
  if (plane.y <= floorY) {
    plane.y = floorY;
    if (!plane.onGround) {
      const sink = plane.vy;
      events.touchedDown = {
        sink, speed: plane.speed, onRunway: ground.onRunway,
        x: plane.x, z: plane.z, slope: ground.slope,
      };
      plane.onGround = true;
      plane.pitch = 0; plane.roll = 0; plane.vy = 0;
      if (sink < -8.6 || ground.slope > 0.62) {
        plane.hull = 0; events.crashed = true;
      } else if (sink < -3.4 || !ground.onRunway) {
        const dmg = Math.round((-sink - 2.6) * 11 + ground.slope * 22 + (ground.onRunway ? 0 : 9));
        plane.hull = Math.max(0, plane.hull - dmg);
        events.scraped = dmg;
        if (plane.hull <= 0) events.crashed = true;
      }
    }
  } else if (plane.onGround) {
    // Rolling fast with the nose up: she leaves the ground again.
    if (plane.speed > ROTATE_SPEED && (controls.pitch || 0) > 0.25) {
      plane.onGround = false;
      plane.pitch = Math.max(plane.pitch, 0.14);
      plane.vy = 1.6;
      plane.y = floorY + 0.4;
      events.tookOff = true;
    } else {
      plane.y = floorY; // still rolling: stay glued to the strip
    }
  }
  return events;
}

export function agl(plane) {
  return plane.y - terrainHeight(plane.x, plane.z);
}

// ------------------------------------------------------------- drawing
// The plane's shadow: a soft blob on the ground that shrinks as she climbs.
export function drawShadow(ctx, cam, plane) {
  const gy = terrainHeight(plane.x, plane.z);
  const p = cam.project(plane.x, gy + 0.4, plane.z);
  if (!p) return;
  const height = Math.max(0, plane.y - gy);
  const rx = Math.max(3, 13 * p.scale / (1 + height * 0.012));
  const alpha = clamp(0.42 - height * 0.0016, 0.05, 0.42);
  ctx.fillStyle = `rgba(24,14,10,${alpha})`;
  ctx.beginPath();
  ctx.ellipse(p.x, p.y, rx, rx * 0.3, 0, 0, Math.PI * 2);
  ctx.fill();
}

// The courier herself, drawn in screen space at her projected position:
// a cream-and-ember high-wing mail plane seen from behind and above.
export function drawPlane(ctx, cam, plane, time) {
  const p = cam.project(plane.x, plane.y, plane.z);
  if (!p) return;
  const s = p.scale * 1.02; // metres -> pixels at the plane's depth
  ctx.save();
  ctx.translate(p.x, p.y - plane.pitch * 26 * (s / 10));
  ctx.rotate(-plane.roll * 0.92);
  ctx.scale(s / 10, s / 10); // draw in a 10-unit box

  // Tailplane and fin, behind the fuselage.
  ctx.fillStyle = '#b5502e';
  ctx.fillRect(-4.6, -1.15, 9.2, 0.85);
  ctx.beginPath();
  ctx.moveTo(-0.55, -1.1); ctx.lineTo(0, -3.4); ctx.lineTo(0.55, -1.1); ctx.closePath(); ctx.fill();
  // Main wing with a hint of dihedral.
  ctx.fillStyle = '#c65f36';
  ctx.beginPath();
  ctx.moveTo(-8.6, -0.5); ctx.lineTo(0, -1.15); ctx.lineTo(8.6, -0.5);
  ctx.lineTo(8.6, 0.28); ctx.lineTo(0, -0.4); ctx.lineTo(-8.6, 0.28);
  ctx.closePath(); ctx.fill();
  // Fuselage.
  const body = ctx.createLinearGradient(0, -2.2, 0, 2.4);
  body.addColorStop(0, '#f3e3c2');
  body.addColorStop(0.55, '#e8cf9f');
  body.addColorStop(1, '#c8a76a');
  ctx.fillStyle = body;
  ctx.beginPath();
  ctx.ellipse(0, 0.15, 1.55, 2.15, 0, 0, Math.PI * 2);
  ctx.fill();
  // Cockpit glass catching the sun.
  ctx.fillStyle = '#7fb2c9';
  ctx.beginPath();
  ctx.ellipse(0, -0.95, 0.92, 1.0, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = 'rgba(255,240,200,0.75)';
  ctx.beginPath();
  ctx.ellipse(-0.3, -1.25, 0.34, 0.42, 0, 0, Math.PI * 2);
  ctx.fill();
  // Cargo pod and struts.
  ctx.fillStyle = '#8a5a34';
  ctx.fillRect(-0.95, 1.55, 1.9, 0.95);
  ctx.strokeStyle = '#7a4a2a';
  ctx.lineWidth = 0.22;
  ctx.beginPath();
  ctx.moveTo(-1.1, 0.7); ctx.lineTo(-3.4, -0.35); ctx.moveTo(1.1, 0.7); ctx.lineTo(3.4, -0.35);
  ctx.stroke();
  // Propeller: a blurred disc and two blade streaks, spinning with power.
  const blur = 0.16 + plane.throttle * 0.3;
  ctx.fillStyle = `rgba(60,44,30,${blur})`;
  ctx.beginPath(); ctx.ellipse(0, 0.1, 0.5, 3.1, 0, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = 'rgba(40,30,20,0.55)';
  ctx.lineWidth = 0.34;
  const pa = plane.propPhase;
  ctx.beginPath();
  ctx.moveTo(Math.sin(pa) * 0.3, 0.1 - Math.cos(pa) * 2.9);
  ctx.lineTo(-Math.sin(pa) * 0.3, 0.1 + Math.cos(pa) * 2.9);
  ctx.stroke();
  ctx.fillStyle = '#33302c';
  ctx.beginPath(); ctx.arc(0, 0.1, 0.42, 0, Math.PI * 2); ctx.fill();
  // Navigation lights: port red, starboard green, blinking tail white.
  ctx.fillStyle = '#ff4b3e';
  ctx.beginPath(); ctx.arc(-8.55, 0.05, 0.3, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#3eff7a';
  ctx.beginPath(); ctx.arc(8.55, 0.05, 0.3, 0, Math.PI * 2); ctx.fill();
  if (Math.floor(time * 1.4) % 2 === 0) {
    ctx.fillStyle = 'rgba(255,255,255,0.9)';
    ctx.beginPath(); ctx.arc(0, -3.35, 0.24, 0, Math.PI * 2); ctx.fill();
  }
  ctx.restore();
}

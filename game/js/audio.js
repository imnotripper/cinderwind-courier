// audio.js — a small WebAudio synth for Cinderwind Courier. Every sound is
// generated: a propeller engine whose pitch follows the throttle, wind that
// follows airspeed, and one-shot voices for rings, drops, landings and
// crashes. No samples, no files. Browsers require a user gesture first, so
// nothing sounds until unlock() runs from a click or keypress.

export function createAudio() {
  let ctx = null;
  let master = null;
  let engineOsc = null, engineGain = null, engineFilter = null;
  let windSrc = null, windGain = null, windFilter = null;
  let muted = false;

  function unlock() {
    if (ctx) { if (ctx.state === 'suspended') ctx.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    ctx = new AC();
    master = ctx.createGain();
    master.gain.value = muted ? 0 : 0.6;
    master.connect(ctx.destination);
    startEngine();
    startWind();
  }

  function noiseBuffer(seconds) {
    const buf = ctx.createBuffer(1, Math.floor(ctx.sampleRate * seconds), ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    return buf;
  }

  function startEngine() {
    engineOsc = ctx.createOscillator();
    engineOsc.type = 'sawtooth';
    engineOsc.frequency.value = 55;
    const sub = ctx.createOscillator();
    sub.type = 'square';
    sub.frequency.value = 27.5;
    engineFilter = ctx.createBiquadFilter();
    engineFilter.type = 'lowpass';
    engineFilter.frequency.value = 320;
    engineGain = ctx.createGain();
    engineGain.gain.value = 0;
    const subGain = ctx.createGain(); subGain.gain.value = 0.5;
    engineOsc.connect(engineFilter); sub.connect(subGain); subGain.connect(engineFilter);
    engineFilter.connect(engineGain); engineGain.connect(master);
    engineOsc.start(); sub.start();
    engineOsc._sub = sub;
  }

  function startWind() {
    windSrc = ctx.createBufferSource();
    windSrc.buffer = noiseBuffer(2);
    windSrc.loop = true;
    windFilter = ctx.createBiquadFilter();
    windFilter.type = 'bandpass';
    windFilter.frequency.value = 600;
    windFilter.Q.value = 0.6;
    windGain = ctx.createGain();
    windGain.gain.value = 0;
    windSrc.connect(windFilter); windFilter.connect(windGain); windGain.connect(master);
    windSrc.start();
  }

  // Called every frame while flying: throttle 0..1, speed in m/s.
  function setEngine(throttle, speed, running) {
    if (!ctx) return;
    const t = ctx.currentTime;
    const rpm = running ? 52 + throttle * 68 : 0;
    engineOsc.frequency.setTargetAtTime(rpm, t, 0.08);
    engineOsc._sub.frequency.setTargetAtTime(rpm / 2, t, 0.08);
    engineFilter.frequency.setTargetAtTime(240 + throttle * 700, t, 0.1);
    engineGain.gain.setTargetAtTime(running ? 0.05 + throttle * 0.11 : 0, t, 0.1);
    windFilter.frequency.setTargetAtTime(320 + speed * 16, t, 0.15);
    windGain.gain.setTargetAtTime(Math.min(0.16, speed * speed * 0.00006), t, 0.15);
  }

  function blip(freq, dur, type, gain, when = 0, slideTo = null) {
    if (!ctx) return;
    const t = ctx.currentTime + when;
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.type = type;
    o.frequency.setValueAtTime(freq, t);
    if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, t + dur);
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(gain, t + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g); g.connect(master);
    o.start(t); o.stop(t + dur + 0.05);
  }

  function noiseHit(dur, freq, gain, when = 0) {
    if (!ctx) return;
    const t = ctx.currentTime + when;
    const src = ctx.createBufferSource();
    src.buffer = noiseBuffer(dur);
    const f = ctx.createBiquadFilter();
    f.type = 'lowpass'; f.frequency.value = freq;
    const g = ctx.createGain();
    g.gain.setValueAtTime(gain, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(f); f.connect(g); g.connect(master);
    src.start(t);
  }

  return {
    unlock,
    setEngine,
    ringChime() { blip(880, 0.35, 'sine', 0.22); blip(1318, 0.5, 'sine', 0.18, 0.07); },
    dropThud() { noiseHit(0.18, 300, 0.25); blip(140, 0.16, 'sine', 0.2, 0, 70); },
    packageAway() { blip(520, 0.18, 'triangle', 0.16, 0, 240); },
    touchdown() { noiseHit(0.12, 500, 0.18); },
    crashThump() { noiseHit(0.55, 220, 0.5); blip(90, 0.5, 'sine', 0.4, 0, 38); },
    success() { blip(659, 0.22, 'triangle', 0.2); blip(880, 0.22, 'triangle', 0.2, 0.12); blip(1174, 0.4, 'triangle', 0.2, 0.24); },
    stallBuzz() { blip(196, 0.16, 'square', 0.07); blip(185, 0.16, 'square', 0.07, 0.2); },
    setMuted(m) { muted = m; if (master && ctx) master.gain.setTargetAtTime(m ? 0 : 0.6, ctx.currentTime, 0.03); },
    isMuted: () => muted,
  };
}

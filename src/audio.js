// All sound is synthesized with the Web Audio API. No audio files, no streaming.
import { makeRng } from './rng.js';

const hz = (m) => 440 * Math.pow(2, (m - 69) / 12);
const SCALES = {
  major: [0, 2, 4, 7, 9],
  minor: [0, 3, 5, 7, 10],
  dorian: [0, 2, 3, 5, 7, 9, 10],
  lydian: [0, 2, 4, 6, 7, 9, 11],
  whole: [0, 2, 4, 6, 8, 10],
  chrome: [0, 1, 4, 5, 7, 8, 10],
  blues: [0, 3, 5, 6, 7, 10],
  pent2: [0, 2, 5, 7, 9],
};

// One entry per biome. Different tempo, scale, instrument and percussion give each its feel.
export const TRACKS = {
  grass:      { bpm: 132, root: 60, scale: 'major',  lead: 'triangle', bass: 'sine',     perc: 'shaker', echo: 0,    density: 0.7, seed: 11, octave: 0,  swing: 0.1 },
  dirt:       { bpm: 108, root: 57, scale: 'pent2',  lead: 'square',   bass: 'triangle', perc: 'walk',   echo: 0,    density: 0.55, seed: 12, octave: 0, swing: 0 },
  stone:      { bpm: 92,  root: 55, scale: 'dorian', lead: 'sine',     bass: 'sine',     perc: 'soft',   echo: 0.45, density: 0.45, seed: 13, octave: 0, swing: 0 },
  ores:       { bpm: 120, root: 57, scale: 'minor',  lead: 'square',   bass: 'sawtooth', perc: 'clink',  echo: 0.1,  density: 0.55, seed: 14, octave: 0, swing: 0 },
  lava:       { bpm: 140, root: 50, scale: 'chrome', lead: 'sawtooth', bass: 'sawtooth', perc: 'drums',  echo: 0,    density: 0.4,  seed: 15, octave: -1, swing: 0 },
  mushroom:   { bpm: 84,  root: 64, scale: 'lydian', lead: 'sine',     bass: 'sine',     perc: 'none',   echo: 0.4,  density: 0.35, seed: 16, octave: 1,  swing: 0, chimes: true },
  lake:       { bpm: 76,  root: 62, scale: 'dorian', lead: 'triangle', bass: 'sine',     perc: 'none',   echo: 0.6,  density: 0.3,  seed: 17, octave: 0,  swing: 0, piano: true },
  frozen:     { bpm: 100, root: 72, scale: 'whole',  lead: 'sine',     bass: 'sine',     perc: 'tick',   echo: 0.5,  density: 0.4,  seed: 18, octave: 1,  swing: 0, chimes: true },
  swamp:      { bpm: 112, root: 52, scale: 'blues',  lead: 'pluck',    bass: 'triangle', perc: 'walk',   echo: 0,    density: 0.6,  seed: 19, octave: 0,  swing: 0.25 },
  underworld: { bpm: 90,  root: 53, scale: 'dorian', lead: 'triangle', bass: 'sine',     perc: 'soft',   echo: 0.35, density: 0.4,  seed: 20, octave: 0,  swing: 0, pad: true },
  dragon:     { bpm: 104, root: 48, scale: 'minor',  lead: 'sawtooth', bass: 'sawtooth', perc: 'drums',  echo: 0.2,  density: 0.5,  seed: 21, octave: 0,  swing: 0, brass: true },
  crystal:    { bpm: 126, root: 76, scale: 'major',  lead: 'sine',     bass: 'sine',     perc: 'tick',   echo: 0.5,  density: 0.75, seed: 22, octave: 0,  swing: 0, chimes: true },
  impossible: { bpm: 118, root: 60, scale: 'whole',  lead: 'square',   bass: 'triangle', perc: 'wobble', echo: 0.25, density: 0.6,  seed: 23, octave: 0,  swing: 0.2, wobble: true },
};

const STEPS = 32; // eighth notes per loop

export function buildPattern(track) {
  const rng = makeRng(track.seed * 7919);
  const sc = SCALES[track.scale];
  const melody = [];
  let deg = rng.int(sc.length);
  for (let i = 0; i < STEPS; i++) {
    if (rng.next() < track.density || i % 8 === 0) {
      deg = Math.max(0, Math.min(sc.length * 2 - 1, deg + rng.int(5) - 2));
      const oct = Math.floor(deg / sc.length);
      melody.push(track.root + track.octave * 12 + sc[deg % sc.length] + 12 * oct);
    } else melody.push(null);
  }
  const bassRoots = [0, sc[Math.min(3, sc.length - 1)], sc[Math.min(2, sc.length - 1)], sc[Math.min(4, sc.length - 1)]];
  const bass = [];
  for (let i = 0; i < STEPS; i++) bass.push(i % 2 === 0 ? track.root - 24 + bassRoots[Math.floor(i / 8)] : null);
  return { melody, bass };
}

export function createAudio(makeCtx = () => new (globalThis.AudioContext || globalThis.webkitAudioContext)()) {
  let ctx = null, master = null, musicGain = null, sfxGain = null, delay = null, noise = null;
  let musicOn = true, sfxOn = true;
  let timer = null, current = null, step = 0, nextTime = 0, pattern = null, track = null;

  function ensure() {
    if (ctx) return ctx;
    ctx = makeCtx();
    master = ctx.createGain(); master.gain.value = 0.9; master.connect(ctx.destination);
    musicGain = ctx.createGain(); musicGain.gain.value = musicOn ? 0.5 : 0; musicGain.connect(master);
    sfxGain = ctx.createGain(); sfxGain.gain.value = sfxOn ? 1 : 0; sfxGain.connect(master);
    delay = ctx.createDelay(1);
    const fb = ctx.createGain();
    delay.delayTime.value = 0.28; fb.gain.value = 0.35;
    delay.connect(fb); fb.connect(delay);
    const wet = ctx.createGain(); wet.gain.value = 0.5;
    delay.connect(wet); wet.connect(musicGain);
    const len = Math.floor(ctx.sampleRate * 0.5);
    noise = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = noise.getChannelData(0);
    const rng = makeRng(1);
    for (let i = 0; i < len; i++) d[i] = rng.next() * 2 - 1;
    return ctx;
  }

  function tone(freq, t, dur, { type = 'sine', vol = 0.2, dest, attack = 0.01, slideTo = null, echo = 0 } = {}) {
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.type = type === 'pluck' ? 'triangle' : type;
    o.frequency.setValueAtTime(freq, t);
    if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, t + dur);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(vol, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g); g.connect(dest);
    if (echo > 0) { const s = ctx.createGain(); s.gain.value = echo; g.connect(s); s.connect(delay); }
    o.start(t); o.stop(t + dur + 0.05);
  }

  function hit(t, dur, { vol = 0.2, freq = 3000, type = 'highpass', dest }) {
    const src = ctx.createBufferSource();
    src.buffer = noise;
    const f = ctx.createBiquadFilter();
    f.type = type; f.frequency.value = freq;
    const g = ctx.createGain();
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(f); f.connect(g); g.connect(dest);
    src.start(t); src.stop(t + dur + 0.02);
  }

  function playStep(i, t, spb) {
    const T = track, P = pattern;
    const m = P.melody[i], b = P.bass[i];
    const dur = spb * 0.9;
    if (m !== null) {
      if (T.lead === 'pluck') tone(hz(m), t, dur * 0.8, { type: 'pluck', vol: 0.16, dest: musicGain, attack: 0.003 });
      else tone(hz(m), t, dur * (T.chimes || T.piano ? 3 : 1.2), { type: T.lead, vol: T.lead === 'sawtooth' ? 0.07 : 0.14, dest: musicGain, echo: T.echo, attack: T.brass ? 0.06 : 0.01, slideTo: T.wobble && i % 4 === 0 ? hz(m) * 1.06 : null });
      if (T.brass && i % 8 === 0) tone(hz(m - 12), t, spb * 4, { type: 'sawtooth', vol: 0.06, dest: musicGain, attack: 0.08 });
    }
    if (b !== null) tone(hz(b), t, dur * 1.5, { type: T.bass, vol: 0.16, dest: musicGain, attack: 0.01 });
    if (T.pad && i % 8 === 0) { tone(hz(T.root), t, spb * 8, { type: 'sine', vol: 0.06, dest: musicGain, attack: 0.5 }); tone(hz(T.root + 7), t, spb * 8, { type: 'sine', vol: 0.05, dest: musicGain, attack: 0.5 }); }
    switch (T.perc) {
      case 'shaker': if (i % 2 === 1) hit(t, 0.05, { vol: 0.07, freq: 6000, dest: musicGain }); break;
      case 'walk': if (i % 4 === 0) hit(t, 0.08, { vol: 0.14, freq: 300, type: 'lowpass', dest: musicGain }); if (i % 4 === 2) hit(t, 0.04, { vol: 0.06, freq: 5000, dest: musicGain }); break;
      case 'soft': if (i % 8 === 0) hit(t, 0.12, { vol: 0.1, freq: 250, type: 'lowpass', dest: musicGain }); break;
      case 'clink': if (i % 2 === 0) tone(hz(96 + (i % 8)), t, 0.09, { type: 'square', vol: 0.05, dest: musicGain }); if (i % 4 === 0) hit(t, 0.06, { vol: 0.1, freq: 400, type: 'lowpass', dest: musicGain }); break;
      case 'drums': if (i % 4 === 0) hit(t, 0.15, { vol: 0.2, freq: 200, type: 'lowpass', dest: musicGain }); if (i % 8 === 6 || i % 8 === 7) hit(t, 0.08, { vol: 0.08, freq: 2500, dest: musicGain }); break;
      case 'tick': if (i % 2 === 1) tone(hz(100), t, 0.05, { type: 'sine', vol: 0.04, dest: musicGain }); break;
      case 'wobble': if (i % 3 === 0) hit(t, 0.07, { vol: 0.08, freq: 1200 + (i % 5) * 400, dest: musicGain }); break;
      default: break;
    }
  }

  function tick() {
    if (!ctx || !track) return;
    const spb = 60 / track.bpm / 2;
    while (nextTime < ctx.currentTime + 0.35) {
      const i = step % STEPS;
      const swing = i % 2 === 1 ? spb * track.swing : 0;
      playStep(i, nextTime + swing, spb);
      nextTime += spb;
      step += 1;
    }
  }

  const api = {
    // Must be called from a click or key press so the browser lets sound start.
    unlock() { ensure(); if (ctx.state === 'suspended' && ctx.resume) ctx.resume(); },
    playMusic(id) {
      if (current === id && timer) return;
      api.stopMusic();
      if (!TRACKS[id]) return;
      ensure();
      current = id; track = TRACKS[id]; pattern = buildPattern(track);
      step = 0; nextTime = ctx.currentTime + 0.05;
      timer = setInterval(tick, 100);
      tick();
    },
    stopMusic() { if (timer) clearInterval(timer); timer = null; current = null; track = null; },
    setMusicOn(on) { musicOn = on; if (musicGain) musicGain.gain.value = on ? 0.5 : 0; },
    setSfxOn(on) { sfxOn = on; if (sfxGain) sfxGain.gain.value = on ? 1 : 0; },
    get musicOn() { return musicOn; },
    get sfxOn() { return sfxOn; },
    get current() { return current; },
    sfx(name, arg) {
      if (!sfxOn) return;
      try { ensure(); } catch { return; }
      const t = ctx.currentTime + 0.01, d = sfxGain;
      switch (name) {
        case 'chime': tone(hz(84), t, 0.35, { vol: 0.22, dest: d }); tone(hz(88), t + 0.12, 0.45, { vol: 0.22, dest: d }); break;
        case 'dig': hit(t, 0.18, { vol: 0.35, freq: 500, type: 'lowpass', dest: d }); tone(150, t, 0.15, { vol: 0.3, dest: d, slideTo: 60 }); break;
        case 'coin': tone(hz(88), t, 0.08, { type: 'square', vol: 0.12, dest: d }); tone(hz(95), t + 0.07, 0.25, { type: 'square', vol: 0.12, dest: d }); break;
        case 'gem': [84, 88, 91, 96].forEach((n, k) => tone(hz(n), t + k * 0.07, 0.3, { vol: 0.18, dest: d })); break;
        case 'key': [72, 76, 79, 84].forEach((n, k) => tone(hz(n), t + k * 0.09, 0.25, { type: 'triangle', vol: 0.25, dest: d })); break;
        case 'steal': tone(900, t, 0.35, { type: 'sawtooth', vol: 0.12, dest: d, slideTo: 150 }); break;
        case 'bomb': hit(t, 0.6, { vol: 0.6, freq: 400, type: 'lowpass', dest: d }); tone(110, t, 0.5, { vol: 0.5, dest: d, slideTo: 30 }); break;
        case 'detector': {
          const n = arg === 'hot' ? 6 : arg === 'warm' ? 3 : 1, f = arg === 'hot' ? 1500 : arg === 'warm' ? 1000 : 500;
          for (let k = 0; k < n; k++) tone(f, t + k * (arg === 'hot' ? 0.08 : 0.2), 0.07, { type: 'square', vol: 0.12, dest: d });
          break;
        }
        case 'powerup': tone(hz(79), t, 0.1, { type: 'triangle', vol: 0.25, dest: d }); tone(hz(86), t + 0.1, 0.2, { type: 'triangle', vol: 0.25, dest: d }); break;
        case 'locked': tone(180, t, 0.25, { type: 'square', vol: 0.12, dest: d }); break;
        case 'blocked': tone(220, t, 0.18, { type: 'triangle', vol: 0.2, dest: d, slideTo: 160 }); break;
        case 'chest': [72, 76, 79, 84, 79, 84, 88].forEach((n, k) => tone(hz(n), t + k * 0.11, 0.3, { type: 'square', vol: 0.14, dest: d })); break;
        case 'level': tone(600, t, 0.7, { vol: 0.2, dest: d, slideTo: 100 }); hit(t, 0.5, { vol: 0.15, freq: 800, type: 'lowpass', dest: d }); break;
        case 'scrape': hit(t, 0.35, { vol: 0.25, freq: 1800, type: 'bandpass', dest: d }); break;
        case 'sand': tone(300, t, 0.3, { type: 'triangle', vol: 0.18, dest: d, slideTo: 120 }); break;
        case 'drumroll': for (let k = 0; k < 14; k++) hit(t + k * 0.13, 0.06, { vol: 0.08 + k * 0.012, freq: 220, type: 'lowpass', dest: d }); break;
        case 'whoosh': hit(t, 1.6, { vol: 0.4, freq: 600, type: 'bandpass', dest: d }); tone(700, t, 1.4, { vol: 0.12, dest: d, slideTo: 90 }); break;
        case 'thud': tone(90, t, 0.35, { vol: 0.5, dest: d, slideTo: 40 }); hit(t, 0.3, { vol: 0.3, freq: 300, type: 'lowpass', dest: d }); break;
        case 'step': hit(t, 0.07, { vol: 0.22, freq: 350, type: 'lowpass', dest: d }); break;
        case 'boots': tone(300, t, 0.35, { type: 'triangle', vol: 0.22, dest: d, slideTo: 900 }); tone(450, t + 0.1, 0.3, { type: 'triangle', vol: 0.16, dest: d, slideTo: 1200 }); break;
        case 'hook': hit(t, 0.12, { vol: 0.25, freq: 2500, type: 'bandpass', dest: d }); tone(500, t, 0.35, { type: 'sawtooth', vol: 0.12, dest: d, slideTo: 1400 }); tone(hz(88), t + 0.3, 0.2, { type: 'square', vol: 0.12, dest: d }); break;
        case 'tick': tone(hz(96), t, 0.04, { type: 'square', vol: 0.06, dest: d }); break;
        case 'win': [72, 72, 72, 76, 79, 84].forEach((n, k) => tone(hz(n), t + k * 0.14, 0.4, { type: 'square', vol: 0.14, dest: d })); break;
        default: break;
      }
    },
  };
  return api;
}

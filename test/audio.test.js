import test from 'node:test';
import assert from 'node:assert/strict';
import { createAudio, TRACKS, buildPattern } from '../src/audio.js';
import { BIOMES } from '../src/biomes.js';

// A fake AudioContext that records how many nodes were created.
function fakeCtx() {
  const node = () => ({ connect() {}, start() {}, stop() {}, gain: { value: 0, setValueAtTime() {}, linearRampToValueAtTime() {}, exponentialRampToValueAtTime() {} },
    frequency: { value: 0, setValueAtTime() {}, exponentialRampToValueAtTime() {} }, delayTime: { value: 0 } });
  const ctx = {
    currentTime: 0, sampleRate: 8000, state: 'running', made: 0,
    createGain: () => { ctx.made++; return node(); }, createOscillator: () => { ctx.made++; return node(); },
    createDelay: () => node(), createBiquadFilter: () => ({ ...node(), frequency: { value: 0 } }),
    createBufferSource: () => { ctx.made++; return node(); },
    createBuffer: (c, len) => ({ getChannelData: () => new Float32Array(len) }), destination: {}, resume() {},
  };
  return ctx;
}

test('every biome has a music track with its own melody', () => {
  const sigs = new Set();
  for (const b of Object.keys(BIOMES)) {
    assert.ok(TRACKS[b], `track for ${b}`);
    const p = buildPattern(TRACKS[b]);
    assert.equal(p.melody.length, 32);
    sigs.add(JSON.stringify(p.melody) + TRACKS[b].bpm);
  }
  assert.equal(sigs.size, Object.keys(BIOMES).length, 'tracks are all different');
});

test('music schedules notes, can be switched and stopped; all sfx play', async () => {
  const ctx = fakeCtx();
  const audio = createAudio(() => ctx);
  audio.unlock();
  for (const id of Object.keys(TRACKS)) { ctx.currentTime = 0; audio.playMusic(id); ctx.currentTime += 3; await new Promise((r) => setTimeout(r, 130)); }
  assert.ok(ctx.made > 50);
  audio.stopMusic();
  assert.equal(audio.current, null);
  for (const s of ['chime', 'dig', 'coin', 'gem', 'key', 'steal', 'bomb', 'detector', 'powerup', 'locked', 'blocked', 'chest', 'level', 'win']) audio.sfx(s, 'hot');
  audio.setSfxOn(false); const n = ctx.made; audio.sfx('dig'); assert.equal(ctx.made, n, 'muted sfx makes no sound');
});

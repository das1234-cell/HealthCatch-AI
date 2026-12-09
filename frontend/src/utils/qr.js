// Deterministic 21x21 visual matrix with standard 7x7 finder patterns
export function buildQrMatrix(payload) {
  const size = 21;
  const grid = Array.from({ length: size }, () => Array(size).fill(0));

  const placeFinder = (row0, col0) => {
    for (let r = 0; r < 7; r += 1) {
      for (let c = 0; c < 7; c += 1) {
        const isBorder = r === 0 || r === 6 || c === 0 || c === 6;
        const isCenter = r >= 2 && r <= 4 && c >= 2 && c <= 4;
        grid[row0 + r][col0 + c] = isBorder || isCenter ? 1 : 0;
      }
    }
  };

  placeFinder(0, 0);
  placeFinder(0, size - 7);
  placeFinder(size - 7, 0);

  // Timing strips
  for (let i = 8; i < size - 8; i += 1) {
    const bit = i % 2 === 0 ? 1 : 0;
    grid[6][i] = bit;
    grid[i][6] = bit;
  }

  // Deterministic hash stream from payload
  let seed = 2166136261;
  for (let i = 0; i < payload.length; i += 1) {
    seed ^= payload.charCodeAt(i);
    seed = Math.imul(seed, 16777619);
  }

  const inFinderOrMargin = (r, c) =>
    (r < 8 && c < 8) ||
    (r < 8 && c >= size - 8) ||
    (r >= size - 8 && c < 8) ||
    r === 6 ||
    c === 6;

  for (let r = 0; r < size; r += 1) {
    for (let c = 0; c < size; c += 1) {
      if (inFinderOrMargin(r, c)) continue;
      seed ^= (r * 31 + c * 17 + 7);
      seed = Math.imul(seed, 16777619);
      grid[r][c] = (seed >>> 28) & 1;
    }
  }

  return grid;
}

// Lightweight Web Audio API soundscape generator
class AmbientSoundEngine {
  constructor() {
    this.ctx = null;
    this.nodes = [];
    this.masterGain = null;
  }

  stop() {
    this.nodes.forEach((node) => {
      try {
        if (typeof node.stop === 'function') node.stop();
        node.disconnect();
      } catch {
        // ignore already stopped nodes
      }
    });
    this.nodes = [];
    if (this.ctx) {
      this.ctx.close().catch(() => {});
      this.ctx = null;
    }
    this.masterGain = null;
  }

  start(trackId) {
    this.stop();
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return false;

    const ctx = new AudioCtx();
    const master = ctx.createGain();
    master.gain.setValueAtTime(0.001, ctx.currentTime);
    master.gain.exponentialRampToValueAtTime(0.18, ctx.currentTime + 0.6);
    master.connect(ctx.destination);

    this.ctx = ctx;
    this.masterGain = master;

    if (trackId === 'Delta') {
      // Soft binaural-style warm harmonic tone
      const osc1 = ctx.createOscillator();
      const osc2 = ctx.createOscillator();
      const oscGain = ctx.createGain();
      osc1.type = 'sine';
      osc2.type = 'sine';
      osc1.frequency.value = 144;
      osc2.frequency.value = 147.5;
      oscGain.gain.value = 0.25;
      osc1.connect(oscGain);
      osc2.connect(oscGain);
      oscGain.connect(master);
      osc1.start();
      osc2.start();
      this.nodes.push(osc1, osc2, oscGain);
      return true;
    }

    // Filtered noise buffer for Rain / Ocean / Forest
    const bufferSize = ctx.sampleRate * 3;
    const buffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    let lastOut = 0;
    for (let i = 0; i < bufferSize; i += 1) {
      const white = Math.random() * 2 - 1;
      lastOut = (lastOut + 0.03 * white) / 1.03;
      data[i] = lastOut * 2.4;
    }

    const noise = ctx.createBufferSource();
    noise.buffer = buffer;
    noise.loop = true;

    const filter = ctx.createBiquadFilter();
    if (trackId === 'Rain') {
      filter.type = 'bandpass';
      filter.frequency.value = 950;
      filter.Q.value = 0.6;
    } else if (trackId === 'Forest') {
      filter.type = 'bandpass';
      filter.frequency.value = 520;
      filter.Q.value = 0.9;
    } else {
      // Ocean wave slow sweep
      filter.type = 'lowpass';
      filter.frequency.value = 340;
      const lfo = ctx.createOscillator();
      const lfoGain = ctx.createGain();
      lfo.frequency.value = 0.14;
      lfoGain.gain.value = 210;
      lfo.connect(lfoGain);
      lfoGain.connect(filter.frequency);
      lfo.start();
      this.nodes.push(lfo, lfoGain);
    }

    noise.connect(filter);
    filter.connect(master);
    noise.start();
    this.nodes.push(noise, filter);
    return true;
  }
}

export const soundEngine = new AmbientSoundEngine();

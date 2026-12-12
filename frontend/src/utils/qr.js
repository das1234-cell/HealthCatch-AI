import QRCode from 'qrcode';

function toBase64Url(text) {
  const bytes = new TextEncoder().encode(text);
  let binary = '';
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

function fromBase64Url(token) {
  const norm = token.replace(/-/g, '+').replace(/_/g, '/');
  const pad = norm.length % 4 ? '='.repeat(4 - (norm.length % 4)) : '';
  const binary = atob(norm + pad);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new TextDecoder().decode(bytes);
}

export function buildPassportShareUrl(passport = {}, originOverride = '') {
  const cleanAllergies = Array.isArray(passport.allergies)
    ? passport.allergies.map((item) => String(item || '').trim()).filter(Boolean).slice(0, 12)
    : [];
  const compact = {
    v: 1,
    id: String(passport.id || 'HC-9482').slice(0, 24),
    n: String(passport.name || 'Patient').slice(0, 64),
    a: passport.age ? Number(passport.age) || '' : '',
    d: String(passport.dob || '').slice(0, 20),
    b: String(passport.bloodGroup || '').slice(0, 32),
    al: cleanAllergies,
    c: String(passport.emergencyContact || '').slice(0, 32),
  };
  const token = toBase64Url(JSON.stringify(compact));
  const origin =
    originOverride ||
    (typeof window !== 'undefined' && window.location?.origin) ||
    'https://healthcatch-ai.vercel.app';
  return `${origin.replace(/\/+$/, '')}/?passport=${token}`;
}

export function parsePassportShareToken(searchOrUrl = '') {
  if (!searchOrUrl || typeof searchOrUrl !== 'string') return null;
  try {
    const queryPart = searchOrUrl.includes('?')
      ? searchOrUrl.slice(searchOrUrl.indexOf('?'))
      : searchOrUrl.startsWith('passport=')
      ? `?${searchOrUrl}`
      : searchOrUrl;
    const params = new URLSearchParams(queryPart);
    const token = params.get('passport');
    if (!token) return null;
    const parsed = JSON.parse(fromBase64Url(token));
    if (!parsed || typeof parsed !== 'object') return null;
    return {
      id: String(parsed.id || 'HC-9482'),
      name: String(parsed.n || 'Patient'),
      age: parsed.a ? Number(parsed.a) || '' : '',
      dob: String(parsed.d || ''),
      bloodGroup: String(parsed.b || 'Not set'),
      allergies: Array.isArray(parsed.al) ? parsed.al.map((x) => String(x)).filter(Boolean) : [],
      emergencyContact: String(parsed.c || ''),
    };
  } catch {
    return null;
  }
}

// Standards-compliant ISO/IEC 18004 QR bit matrix generator
export function buildQrMatrix(payload) {
  const text = String(payload || 'HC-9482').slice(0, 900);
  const qr = QRCode.create(text, { errorCorrectionLevel: 'M' });
  const { size, data } = qr.modules;

  return Array.from({ length: size }, (_, r) =>
    Array.from({ length: size }, (__, c) => (data[r * size + c] ? 1 : 0))
  );
}

export async function generateQrPngDataUrl(payload, width = 512) {
  const text = String(payload || 'HC-9482').slice(0, 900);
  return QRCode.toDataURL(text, {
    errorCorrectionLevel: 'M',
    width,
    margin: 4,
    color: {
      dark: '#111614',
      light: '#ffffff',
    },
  });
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

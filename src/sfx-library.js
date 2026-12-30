/**
 * Pangea Studio Procedural SFX Library (20 royalty-free synthesized sounds, 100% local).
 * Uses independent 2-pole Butterworth filters, warm brown/pink air noise (no metallic ringing),
 * smooth attack/release envelopes, and multi-tap room reverb.
 */

export const SFX_CATALOG = [
  // 7 Monthly / Free sounds
  { id: 'whooshSoft', label: 'Whoosh Suave', cat: 'Transición', dur: 1.20, color: '#38bdf8' },
  { id: 'whooshFast', label: 'Whoosh Rápido', cat: 'Transición', dur: 0.90, color: '#0ea5e9' },
  { id: 'popText', label: 'Pop Texto', cat: 'Texto & UI', dur: 0.60, color: '#facc15' },
  { id: 'uiClick', label: 'Click Mouse', cat: 'Texto & UI', dur: 0.50, color: '#a3e635' },
  { id: 'dingClean', label: 'Check / Ding', cat: 'Alerta', dur: 1.20, color: '#4ade80' },
  { id: 'swooshAir', label: 'Swoosh Aire', cat: 'Transición', dur: 1.20, color: '#22d3ee' },
  { id: 'typeTick', label: 'Teclado / Typing', cat: 'Texto & UI', dur: 1.10, color: '#e2e8f0' },

  // 13 PRO Annual exclusive sounds
  { id: 'boomImpact', label: 'Whoosh + Golpe', cat: 'Impacto', dur: 1.80, color: '#ed2f00' },
  { id: 'subDrop', label: 'Whoosh Fuego', cat: 'Impacto', dur: 1.40, color: '#f43f5e' },
  { id: 'riserTension', label: 'Riser Cine', cat: 'Transición', dur: 2.40, color: '#f97316' },
  { id: 'glitchZap', label: 'Glitch TV', cat: 'FX', dur: 0.80, color: '#ec4899' },
  { id: 'coinWin', label: 'Moneda Retro', cat: 'Alerta', dur: 0.43, color: '#fbbf24' },
  { id: 'cashRegister', label: 'Caja Registradora', cat: 'Alerta', dur: 1.60, color: '#22c55e' },
  { id: 'cameraShutter', label: 'Deslizar Papel', cat: 'FX', dur: 0.90, color: '#94a3b8' },
  { id: 'whipSnap', label: 'Cohete Whoosh', cat: 'Transición', dur: 1.10, color: '#06b6d4' },
  { id: 'sparkleChime', label: 'Confeti Fiesta', cat: 'FX', dur: 0.74, color: '#c084fc' },
  { id: 'laserSweep', label: 'Burbuja Pop', cat: 'FX', dur: 0.90, color: '#a855f7' },
  { id: 'alarmPulse', label: 'Notificación Ping', cat: 'Alerta', dur: 1.30, color: '#ef4444' },
  { id: 'vinylStop', label: 'DJ Scratch', cat: 'FX', dur: 1.20, color: '#f59e0b' },
  { id: 'cinematicHit', label: 'Impacto Cine', cat: 'Impacto', dur: 1.80, color: '#fb7185' },
];

function createBiquad(sampleRate, type = 'lowpass') {
  let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
  return (x, freq, Q = 0.707) => {
    const f = Math.max(30, Math.min(sampleRate * 0.44, freq));
    const w0 = (2 * Math.PI * f) / sampleRate;
    const sinW0 = Math.sin(w0);
    const cosW0 = Math.cos(w0);
    const alpha = sinW0 / (2 * Math.max(0.35, Q));
    let b0, b1, b2;
    if (type === 'highpass') {
      b0 = (1 + cosW0) * 0.5;
      b1 = -(1 + cosW0);
      b2 = (1 + cosW0) * 0.5;
    } else if (type === 'bandpass') {
      b0 = alpha;
      b1 = 0;
      b2 = -alpha;
    } else {
      b0 = (1 - cosW0) * 0.5;
      b1 = 1 - cosW0;
      b2 = (1 - cosW0) * 0.5;
    }
    const a0 = 1 + alpha;
    const a1 = -2 * cosW0;
    const a2 = 1 - alpha;
    const y = (b0 * x + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2) / a0;
    x2 = x1; x1 = x; y2 = y1; y1 = y;
    return y;
  };
}

/**
 * Deterministic studio-grade procedural PCM synthesis (mono Float32Array in [-1, 1]).
 */
export function synthesizeSfxBuffer(id, sampleRate = 44100) {
  const meta = SFX_CATALOG.find((s) => s.id === id) || SFX_CATALOG[0];
  const len = Math.max(1024, Math.round(meta.dur * sampleRate));
  const out = new Float32Array(len);

  let seed = 48271;
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return (seed / 4294967296) * 2 - 1;
  };

  // Smooth pink + brown noise generators for natural cinema air/wind (zero harshness)
  let b0 = 0, b1 = 0, b2 = 0, brown = 0;
  const pinkNoise = () => {
    const w = rand();
    b0 = 0.99765 * b0 + w * 0.0990460;
    b1 = 0.96300 * b1 + w * 0.2965164;
    b2 = 0.57000 * b2 + w * 1.0526913;
    return (b0 + b1 + b2 + w * 0.1848) * 0.18;
  };
  const brownNoise = () => {
    brown = (brown + 0.035 * rand()) / 1.035;
    return brown * 3.2;
  };

  const lpMain = createBiquad(sampleRate, 'lowpass');
  const lpSub = createBiquad(sampleRate, 'lowpass');
  const hpAir = createBiquad(sampleRate, 'highpass');
  const bpFx = createBiquad(sampleRate, 'bandpass');

  let phase = 0;
  let phase2 = 0;
  let phase3 = 0;

  for (let i = 0; i < len; i++) {
    const t = i / sampleRate;
    const u = i / len;
    const fadeIn = Math.min(1, t / 0.01);
    const fadeOut = Math.min(1, (meta.dur - t) / 0.02);
    let s = 0;

    if (id === 'whooshSoft') {
      // Silky cinema wind-pass: pure filtered brown+pink air, wide Butterworth lowpass (zero whistling, zero sine hum)
      const shape = Math.pow(Math.sin(Math.PI * Math.pow(u, 0.85)), 1.45);
      const cut = 130 + 1750 * shape;
      const src = pinkNoise() * 0.65 + brownNoise() * 0.55;
      const midAir = lpMain(hpAir(src, 65, 0.707), cut, 0.72);
      const subAir = lpSub(brownNoise(), 120 + 90 * shape, 0.707);
      s = Math.tanh((midAir * 1.85 + subAir * 0.55) * shape * 1.25) * 0.86;
    } else if (id === 'whooshFast') {
      // Tight, punchy transition whoosh with fast attack and clean airy tail
      const peakU = 0.34;
      const env = u < peakU
        ? Math.pow(u / peakU, 1.35)
        : Math.exp(-((u - peakU) / 0.28) * 1.45) * (1 - u * 0.15);
      const cut = 180 + 3400 * env;
      const src = pinkNoise() * 0.8 + brownNoise() * 0.35;
      const air = lpMain(hpAir(src, 95, 0.707), cut, 0.78);
      const body = lpSub(brownNoise(), 150, 0.707) * Math.exp(-Math.pow((u - peakU) / 0.18, 2));
      s = Math.tanh((air * 2.1 + body * 0.7) * env * 1.2) * 0.88;
    } else if (id === 'swooshAir') {
      // Light, silky cloth/air swoosh for clean UI & text wipes
      const shape = Math.sin(Math.PI * Math.pow(u, 0.78));
      const env = Math.pow(Math.max(0, shape), 1.2);
      const cut = 420 + 4400 * env;
      const src = pinkNoise() * 0.9;
      const air = lpMain(hpAir(src, 260, 0.707), cut, 0.74);
      s = Math.tanh(air * env * 2.1) * 0.82;
    } else if (id === 'whipSnap') {
      // Ultra-fast directional whip with crisp mid-air crack (no sine beep)
      const peakU = 0.38;
      const env = Math.exp(-Math.pow((u - peakU) / (u < peakU ? 0.16 : 0.24), 2));
      const crack = Math.exp(-Math.pow((u - 0.41) / 0.045, 2));
      const cut = 280 + 4800 * env;
      const air = lpMain(hpAir(pinkNoise(), 140, 0.707), cut, 0.82);
      const snap = bpFx(pinkNoise(), 2600, 1.1) * crack;
      s = Math.tanh((air * 1.95 * env + snap * 1.6) * 1.25) * 0.88;
    } else if (id === 'popText') {
      // Warm organic bubble-pop (pitch drop + zero-click envelope)
      const env = Math.min(1, t / 0.004) * Math.exp(-t * 26);
      const freq = 190 + 520 * Math.exp(-t * 58);
      phase += (2 * Math.PI * freq) / sampleRate;
      s = Math.tanh(Math.sin(phase) * 1.4) * env * 0.78;
    } else if (id === 'uiClick') {
      // Crisp wooden/tactile UI tap
      const env = Math.min(1, t / 0.0015) * Math.exp(-t * 75);
      phase += (2 * Math.PI * 1650) / sampleRate;
      phase2 += (2 * Math.PI * 620) / sampleRate;
      s = (Math.sin(phase) * 0.45 + Math.sin(phase2) * 0.55) * env * 0.75;
    } else if (id === 'typeTick') {
      // Mechanical keyboard thock
      const bodyEnv = Math.min(1, t / 0.002) * Math.exp(-t * 62);
      const clickEnv = Math.exp(-t * 180);
      phase += (2 * Math.PI * 340) / sampleRate;
      const tick = bpFx(pinkNoise(), 2600, 1.5) * clickEnv;
      s = (Math.sin(phase) * 0.55 * bodyEnv + tick * 0.9);
    } else if (id === 'dingClean') {
      // Warm glass/bell chime (C6 + harmonic shimmer)
      const env = Math.min(1, t / 0.005) * Math.exp(-t * 4.8);
      const env2 = Math.min(1, t / 0.004) * Math.exp(-t * 9.5);
      s = (
        Math.sin(2 * Math.PI * 1046.5 * t) * 0.55 * env +
        Math.sin(2 * Math.PI * 1567.98 * t) * 0.25 * env2 +
        Math.sin(2 * Math.PI * 2093.0 * t) * 0.14 * env2
      );
    } else if (id === 'boomImpact' || id === 'cinematicHit') {
      // Deep cinema sub-punch + filtered thunder tail
      const punchEnv = Math.min(1, t / 0.004) * Math.exp(-t * 18);
      const subEnv = Math.min(1, t / 0.006) * Math.exp(-t * (id === 'boomImpact' ? 2.6 : 2.1));
      const freq = 44 + 135 * Math.exp(-t * 24);
      phase += (2 * Math.PI * freq) / sampleRate;
      const tail = lpMain(pinkNoise() * 0.6 + brownNoise() * 0.5, 480 * Math.exp(-t * 2.2) + 85, 0.78);
      const raw = Math.sin(phase) * (0.75 * subEnv + 0.35 * punchEnv) + tail * (id === 'cinematicHit' ? 1.45 : 0.85) * subEnv;
      s = Math.tanh(raw * 1.35) * 0.86;
    } else if (id === 'subDrop') {
      // Smooth 808-style bass glide down to 36 Hz
      const env = Math.min(1, t / 0.008) * Math.exp(-t * 2.7);
      const freq = 36 + 96 * Math.exp(-t * 4.5);
      phase += (2 * Math.PI * freq) / sampleRate;
      s = Math.tanh(Math.sin(phase) * 1.3) * env * 0.85;
    } else if (id === 'riserTension') {
      // Smooth cinema air swell + rising fifth pad
      const env = Math.pow(u, 1.55) * (1 - Math.max(0, (u - 0.94) / 0.06));
      const cut = 180 + Math.pow(u, 2.0) * 4400;
      const air = lpMain(hpAir(pinkNoise(), 110, 0.707), cut, 0.85);
      const f1 = 110 + Math.pow(u, 1.8) * 460;
      phase += (2 * Math.PI * f1) / sampleRate;
      phase2 += (2 * Math.PI * f1 * 1.5) / sampleRate;
      s = Math.tanh((air * 1.65 + (Math.sin(phase) * 0.24 + Math.sin(phase2) * 0.16)) * env * 1.2) * 0.85;
    } else if (id === 'glitchZap') {
      // Filtered digital stutter
      const slice = Math.floor(t * 28);
      const env = Math.min(1, t / 0.003) * (1 - u * 0.75);
      const f = 260 + ((slice * 293) % 900);
      phase += (2 * Math.PI * f) / sampleRate;
      const mod = Math.sin(2 * Math.PI * 38 * t);
      const filtered = bpFx(Math.sin(phase) * mod + pinkNoise() * 0.4, f * 1.6, 1.5);
      s = Math.tanh(filtered * 1.8) * env * 0.65;
    } else if (id === 'coinWin') {
      // Clean two-note bright marimba/coin chime (B5 -> E6)
      const split = 0.085;
      const localT = t < split ? t : t - split;
      const freq = t < split ? 987.77 : 1318.51;
      const env = Math.min(1, localT / 0.004) * Math.exp(-localT * (t < split ? 16 : 6.2));
      s = (Math.sin(2 * Math.PI * freq * t) * 0.65 + Math.sin(2 * Math.PI * freq * 2 * t) * 0.16) * env;
    } else if (id === 'cashRegister') {
      // Crisp mechanical cha-ching + bright double bell
      const bellT = Math.max(0, t - 0.13);
      const mech = t < 0.13 ? bpFx(pinkNoise(), 3200, 1.6) * Math.exp(-t * 26) * 1.3 : 0;
      const bellEnv = t >= 0.13 ? Math.min(1, bellT / 0.003) * Math.exp(-bellT * 6.5) : 0;
      const bell = (Math.sin(2 * Math.PI * 2093 * bellT) * 0.55 + Math.sin(2 * Math.PI * 2637 * bellT) * 0.3) * bellEnv;
      s = mech + bell;
    } else if (id === 'cameraShutter') {
      // Realistic double-curtain DSLR mechanical shutter
      const c1 = Math.exp(-Math.pow((t - 0.025) / 0.009, 2)) * bpFx(pinkNoise(), 2200, 1.2);
      const c2 = Math.exp(-Math.pow((t - 0.095) / 0.011, 2)) * lpMain(pinkNoise(), 1900, 0.8);
      s = (c1 + c2 * 0.85) * 1.85;
    } else if (id === 'sparkleChime') {
      // Shimmering major-9th arpeggio (C6 - E6 - G6 - D7)
      const notes = [1046.5, 1318.51, 1567.98, 2349.32];
      let sum = 0;
      for (let n = 0; n < notes.length; n++) {
        const nt = t - n * 0.09;
        if (nt > 0) {
          const ne = Math.min(1, nt / 0.006) * Math.exp(-nt * 5.2);
          sum += (Math.sin(2 * Math.PI * notes[n] * nt) * 0.7 + Math.sin(2 * Math.PI * notes[n] * 2 * nt) * 0.15) * ne;
        }
      }
      s = sum * 0.42;
    } else if (id === 'laserSweep') {
      // Smooth sci-fi FM sweep
      const env = Math.min(1, t / 0.004) * Math.exp(-t * 6.8);
      const freq = 140 + 1850 * Math.exp(-t * 7.2);
      phase += (2 * Math.PI * freq) / sampleRate;
      phase2 += (2 * Math.PI * freq * 0.5) / sampleRate;
      s = Math.tanh((Math.sin(phase + Math.sin(phase2) * 0.8)) * 1.2) * env * 0.65;
    } else if (id === 'alarmPulse') {
      // Clean modern dual-pulse notification tone
      const p1 = Math.exp(-Math.pow((t - 0.08) / 0.045, 2));
      const p2 = Math.exp(-Math.pow((t - 0.28) / 0.065, 2));
      const env = p1 + p2 * 0.9;
      s = (Math.sin(2 * Math.PI * 783.99 * t) * 0.55 + Math.sin(2 * Math.PI * 1174.66 * t) * 0.22) * env;
    } else if (id === 'vinylStop') {
      // Warm turntable power-down
      const env = Math.min(1, t / 0.01) * (1 - Math.pow(u, 2.2));
      const freq = 392 * Math.max(0.06, Math.pow(1 - u, 1.35));
      phase += (2 * Math.PI * freq) / sampleRate;
      phase2 += (2 * Math.PI * freq * 2) / sampleRate;
      phase3 += (2 * Math.PI * freq * 1.5) / sampleRate;
      const tone = Math.sin(phase) * 0.55 + Math.sin(phase2) * 0.22 + Math.sin(phase3) * 0.2;
      s = lpMain(tone, 1400 * (1 - u * 0.75) + 180, 0.8) * env * 0.85;
    }

    out[i] = Math.max(-0.95, Math.min(0.95, s * fadeIn * fadeOut));
  }

  // Subtle multi-tap room reverb tail on spatial sounds
  if (['boomImpact', 'cinematicHit', 'dingClean', 'sparkleChime', 'coinWin', 'cashRegister'].includes(id)) {
    const taps = [Math.round(0.037 * sampleRate), Math.round(0.079 * sampleRate), Math.round(0.131 * sampleRate)];
    const gains = [0.24, 0.14, 0.07];
    for (let i = 0; i < len; i++) {
      let wet = 0;
      for (let k = 0; k < taps.length; k++) {
        if (i >= taps[k]) wet += out[i - taps[k]] * gains[k];
      }
      out[i] = Math.max(-0.95, Math.min(0.95, out[i] + wet));
    }
  }

  return out;
}

/**
 * Encodes mono Float32Array PCM into a standard 16-bit PCM WAV Uint8Array.
 */
export function encodePcmToWavBytes(samples, sampleRate = 44100) {
  const numSamples = samples.length;
  const dataBytes = numSamples * 2;
  const buf = new ArrayBuffer(44 + dataBytes);
  const view = new DataView(buf);

  const writeStr = (off, str) => {
    for (let i = 0; i < str.length; i++) view.setUint8(off + i, str.charCodeAt(i));
  };

  writeStr(0, 'RIFF');
  view.setUint32(4, 36 + dataBytes, true);
  writeStr(8, 'WAVE');
  writeStr(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  writeStr(36, 'data');
  view.setUint32(40, dataBytes, true);

  let offset = 44;
  for (let i = 0; i < numSamples; i++) {
    const clamped = Math.max(-1, Math.min(1, samples[i]));
    view.setInt16(offset, clamped < 0 ? clamped * 0x8000 : clamped * 0x7fff, true);
    offset += 2;
  }
  return new Uint8Array(buf);
}

const sfxBlobUrlCache = new Map();

export function getSfxWavUrl(id) {
  const safeId = SFX_CATALOG.some((s) => s.id === id) ? id : SFX_CATALOG[0].id;
  if (typeof window !== 'undefined') {
    const base = (import.meta?.env?.BASE_URL || '/').replace(/\/?$/, '/');
    return `${base}sfx/${safeId}.mp3`;
  }
  if (sfxBlobUrlCache.has(safeId)) return sfxBlobUrlCache.get(safeId);
  const pcm = synthesizeSfxBuffer(safeId, 44100);
  const wav = encodePcmToWavBytes(pcm, 44100);
  const blob = new Blob([wav], { type: 'audio/wav' });
  const url = URL.createObjectURL(blob);
  sfxBlobUrlCache.set(safeId, url);
  return url;
}

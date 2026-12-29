/**
 * Pangea Video Studio v2.0.0 — Local AI Audio Engines
 * 1. Conversational silence/speech segmentation (Web Audio PCM RMS analysis)
 * 2. RNNoise-style spectral noise reduction chain (Web Audio)
 */

export function analyzePcmSpeechRanges(
  samples,
  sampleRate,
  { pausePaddingMs = 220, thresholdRms = null, minSilenceSec = 0.45, onProgress = null } = {}
) {
  if (!samples || !samples.length || !sampleRate) {
    return { speechRanges: [], silenceRanges: [], totalDuration: 0 };
  }

  const totalDuration = samples.length / sampleRate;
  const winSize = Math.max(128, Math.floor(sampleRate * 0.02)); // 20ms windows
  const winDur = winSize / sampleRate;
  const rmsValues = [];

  for (let i = 0; i < samples.length; i += winSize) {
    const end = Math.min(samples.length, i + winSize);
    let sumSq = 0;
    for (let j = i; j < end; j++) {
      const s = samples[j];
      sumSq += s * s;
    }
    rmsValues.push(Math.sqrt(sumSq / Math.max(1, end - i)));
  }

  // Adaptive threshold based on recording dynamic range (works for quiet and loud mics)
  let effThreshold = thresholdRms;
  if (effThreshold == null) {
    const sorted = [...rmsValues].sort((a, b) => a - b);
    const floor = sorted[Math.floor(sorted.length * 0.15)] || 0;
    const peak = sorted[Math.floor(sorted.length * 0.92)] || 0;
    if (peak <= 0.002) {
      effThreshold = 0.018;
    } else {
      effThreshold = Math.max(0.006, Math.min(0.045, floor + (peak - floor) * 0.18));
    }
  }

  const activeFlags = rmsValues.map((r) => r >= effThreshold);
  if (typeof onProgress === 'function') onProgress(1, rmsValues.length, rmsValues.length);

  // Merge short gaps (< minSilenceSec) so natural conversational pauses stay intact
  const minSilenceWins = Math.max(1, Math.round(minSilenceSec / winDur));
  let i = 0;
  while (i < activeFlags.length) {
    if (!activeFlags[i]) {
      let j = i;
      while (j < activeFlags.length && !activeFlags[j]) j++;
      if (j - i < minSilenceWins && i > 0 && j < activeFlags.length) {
        for (let k = i; k < j; k++) activeFlags[k] = true;
      }
      i = j;
    } else {
      i++;
    }
  }

  const padSec = Math.max(0.05, pausePaddingMs / 1000 / 2);
  const speechRanges = [];
  let inSpeech = false;
  let startWin = 0;
  for (let w = 0; w <= activeFlags.length; w++) {
    const active = w < activeFlags.length ? activeFlags[w] : false;
    if (active && !inSpeech) {
      inSpeech = true;
      startWin = w;
    } else if (!active && inSpeech) {
      inSpeech = false;
      const s = Math.max(0, startWin * winDur - padSec);
      const e = Math.min(totalDuration, w * winDur + padSec);
      if (speechRanges.length && s <= speechRanges[speechRanges.length - 1].end) {
        speechRanges[speechRanges.length - 1].end = Math.max(speechRanges[speechRanges.length - 1].end, e);
      } else {
        speechRanges.push({ start: Number(s.toFixed(2)), end: Number(e.toFixed(2)) });
      }
    }
  }

  const silenceRanges = [];
  let cursor = 0;
  for (const sp of speechRanges) {
    if (sp.start - cursor >= minSilenceSec * 0.7) {
      silenceRanges.push({ start: Number(cursor.toFixed(2)), end: Number(sp.start.toFixed(2)) });
    }
    cursor = Math.max(cursor, sp.end);
  }
  if (totalDuration - cursor >= minSilenceSec * 0.7) {
    silenceRanges.push({ start: Number(cursor.toFixed(2)), end: Number(totalDuration.toFixed(2)) });
  }

  return { speechRanges, silenceRanges, totalDuration };
}

export async function decodeAudioUrlToMonoPcm(url) {
  const AudioCtx = window.AudioContext || window.webkitAudioContext;
  if (!AudioCtx || !url) return null;
  const resp = await fetch(url);
  const buf = await resp.arrayBuffer();
  const ctx = new AudioCtx();
  try {
    const decoded = await ctx.decodeAudioData(buf);
    const ch0 = decoded.getChannelData(0);
    return { samples: ch0, sampleRate: decoded.sampleRate, duration: decoded.duration };
  } finally {
    try {
      await ctx.close();
    } catch {}
  }
}

/**
 * Decodes an audio/video URL and resamples it to 16 kHz mono Float32Array for local Whisper ASR.
 */
export async function decodeAudioUrlTo16kMonoPcm(url) {
  const AudioCtx = window.AudioContext || window.webkitAudioContext;
  const OfflineCtx = window.OfflineAudioContext || window.webkitOfflineAudioContext;
  if (!AudioCtx || !OfflineCtx || !url) return null;
  const resp = await fetch(url);
  const buf = await resp.arrayBuffer();
  const ctx = new AudioCtx();
  try {
    const decoded = await ctx.decodeAudioData(buf);
    const targetSr = 16000;
    const targetLen = Math.max(1600, Math.ceil(decoded.duration * targetSr));
    const offline = new OfflineCtx(1, targetLen, targetSr);
    const src = offline.createBufferSource();
    src.buffer = decoded;
    src.connect(offline.destination);
    src.start(0);
    const rendered = await offline.startRendering();
    return {
      samples: new Float32Array(rendered.getChannelData(0)),
      sampleRate: targetSr,
      duration: decoded.duration,
    };
  } finally {
    try {
      await ctx.close();
    } catch {}
  }
}

export function attachRnnoiseFilterChain(ctx, sourceNode, destinationNode, strengthPercent = 60) {
  const strength = Math.max(0, Math.min(1, Number(strengthPercent) / 100));
  if (strength <= 0.01) {
    sourceNode.connect(destinationNode);
    return sourceNode;
  }

  // 1. High-pass rumble & wind removal (90–185 Hz)
  const hp = ctx.createBiquadFilter();
  hp.type = 'highpass';
  hp.frequency.value = 90 + strength * 95;
  hp.Q.value = 0.85;

  // 2. Narrow AC mains hum notch (60 Hz)
  const humNotch = ctx.createBiquadFilter();
  humNotch.type = 'notch';
  humNotch.frequency.value = 60;
  humNotch.Q.value = 6;

  // 3. Low-pass hiss / fan noise attenuation (13 kHz -> 5.2 kHz)
  const lp = ctx.createBiquadFilter();
  lp.type = 'lowpass';
  lp.frequency.value = 13000 - strength * 7800;
  lp.Q.value = 0.7;

  // 4. Subtle speech presence clarity boost (~2.8 kHz) so voice stays crisp
  const presence = ctx.createBiquadFilter();
  presence.type = 'peaking';
  presence.frequency.value = 2800;
  presence.Q.value = 1.1;
  presence.gain.value = strength * 3.5;

  // 5. Gentle voice leveling compressor
  const comp = ctx.createDynamicsCompressor();
  comp.threshold.value = -28 + strength * 6;
  comp.knee.value = 14;
  comp.ratio.value = 1.6 + strength * 1.8;
  comp.attack.value = 0.008;
  comp.release.value = 0.14;

  sourceNode.connect(hp);
  hp.connect(humNotch);
  humNotch.connect(lp);
  lp.connect(presence);
  presence.connect(comp);
  comp.connect(destinationNode);
  return comp;
}

/**
 * Real-time live RNNoise chain with dynamic RMS noise gate for instant preview playback.
 */
export function createLiveRnnoiseChain(ctx) {
  const input = ctx.createGain();
  const analyser = ctx.createAnalyser();
  analyser.fftSize = 512;
  analyser.smoothingTimeConstant = 0.5;
  const timeData = new Float32Array(analyser.fftSize);

  const hp = ctx.createBiquadFilter();
  hp.type = 'highpass';
  hp.frequency.value = 20;
  hp.Q.value = 0.85;

  const humNotch = ctx.createBiquadFilter();
  humNotch.type = 'notch';
  humNotch.frequency.value = 60;
  humNotch.Q.value = 6;

  const lp = ctx.createBiquadFilter();
  lp.type = 'lowpass';
  lp.frequency.value = 20000;
  lp.Q.value = 0.7;

  const presence = ctx.createBiquadFilter();
  presence.type = 'peaking';
  presence.frequency.value = 2800;
  presence.Q.value = 1.1;
  presence.gain.value = 0;

  const gateGain = ctx.createGain();
  gateGain.gain.value = 1;

  const output = ctx.createGain();
  output.gain.value = 1;

  input.connect(analyser);
  input.connect(hp);
  hp.connect(humNotch);
  humNotch.connect(lp);
  lp.connect(presence);
  presence.connect(gateGain);
  gateGain.connect(output);

  let enabled = false;
  let strength = 0.6;
  let noiseFloor = 0.012;

  const setParams = (isOn, strengthPct = 60) => {
    enabled = Boolean(isOn);
    strength = Math.max(0, Math.min(1, Number(strengthPct) / 100));
    const now = ctx.currentTime;
    if (!enabled || strength <= 0.01) {
      hp.frequency.setTargetAtTime(20, now, 0.02);
      lp.frequency.setTargetAtTime(20000, now, 0.02);
      presence.gain.setTargetAtTime(0, now, 0.02);
      gateGain.gain.setTargetAtTime(1, now, 0.03);
      return;
    }
    hp.frequency.setTargetAtTime(90 + strength * 95, now, 0.02);
    lp.frequency.setTargetAtTime(13000 - strength * 7800, now, 0.02);
    presence.gain.setTargetAtTime(strength * 3.5, now, 0.02);
  };

  const tickGate = () => {
    if (!enabled || strength <= 0.01) return;
    analyser.getFloatTimeDomainData(timeData);
    let sumSq = 0;
    for (let i = 0; i < timeData.length; i++) sumSq += timeData[i] * timeData[i];
    const rms = Math.sqrt(sumSq / timeData.length);
    // Slowly track background noise floor when signal is quiet
    if (rms < noiseFloor * 1.4) {
      noiseFloor = noiseFloor * 0.96 + rms * 0.04;
    } else {
      noiseFloor = Math.min(0.035, noiseFloor * 0.999 + rms * 0.001);
    }
    const openThreshold = Math.max(0.008, noiseFloor * (1.8 + strength * 1.6));
    const floorGain = Math.max(0.06, 1 - strength * 0.88);
    const targetGain = rms >= openThreshold ? 1 : floorGain;
    const tc = targetGain > gateGain.gain.value ? 0.012 : 0.09;
    gateGain.gain.setTargetAtTime(targetGain, ctx.currentTime, tc);
  };

  return { input, output, setParams, tickGate };
}

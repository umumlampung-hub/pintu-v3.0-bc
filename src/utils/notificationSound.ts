const PUSH_SOUND_STORAGE_KEY = 'pintu_push_sound_enabled_v1';
const WAV_SAMPLE_RATE = 22050;

let sharedAudioCtx: AudioContext | null = null;
let sharedHtmlAudio: HTMLAudioElement | null = null;
let htmlAudioUnlocked = false;
let htmlAudioPrimingInFlight = false;
let isPlayingChime = false;
let lastChimeAtMs = 0;

let cachedSilentWavUri: string | null = null;
let cachedStandardWavUri: string | null = null;
let cachedUrgentWavUri: string | null = null;

function getAudioContextCtor(): typeof AudioContext | null {
  if (typeof window === 'undefined') return null;
  const win = window as Window & {
    AudioContext?: typeof AudioContext;
    webkitAudioContext?: typeof AudioContext;
  };
  return win.AudioContext || win.webkitAudioContext || null;
}

function getOrCreateAudioContext(): AudioContext | null {
  const Ctor = getAudioContextCtor();
  if (!Ctor) return null;
  if (!sharedAudioCtx || sharedAudioCtx.state === 'closed') {
    try {
      sharedAudioCtx = new Ctor();
    } catch {
      return null;
    }
  }
  return sharedAudioCtx;
}

function getOrCreateHtmlAudio(): HTMLAudioElement | null {
  if (typeof window === 'undefined' || typeof Audio === 'undefined') return null;
  if (!sharedHtmlAudio) {
    try {
      const audio = new Audio();
      audio.preload = 'auto';
      audio.volume = 1.0;
      audio.setAttribute('playsinline', 'true');
      audio.addEventListener('ended', () => {
        isPlayingChime = false;
      });
      sharedHtmlAudio = audio;
    } catch {
      return null;
    }
  }
  return sharedHtmlAudio;
}

function encodePcm16ToWavDataUri(samples: Float32Array, sampleRate = WAV_SAMPLE_RATE): string {
  const dataBytes = samples.length * 2;
  const buffer = new ArrayBuffer(44 + dataBytes);
  const view = new DataView(buffer);

  const writeAscii = (offset: number, str: string) => {
    for (let i = 0; i < str.length; i++) {
      view.setUint8(offset + i, str.charCodeAt(i));
    }
  };

  writeAscii(0, 'RIFF');
  view.setUint32(4, 36 + dataBytes, true);
  writeAscii(8, 'WAVE');
  writeAscii(12, 'fmt ');
  view.setUint32(16, 16, true); // PCM chunk size
  view.setUint16(20, 1, true); // PCM format
  view.setUint16(22, 1, true); // Mono
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true); // Byte rate
  view.setUint16(32, 2, true); // Block align
  view.setUint16(34, 16, true); // Bits per sample
  writeAscii(36, 'data');
  view.setUint32(40, dataBytes, true);

  let offset = 44;
  for (let i = 0; i < samples.length; i++) {
    const clamped = Math.max(-0.98, Math.min(0.98, samples[i]));
    view.setInt16(offset, clamped < 0 ? clamped * 0x8000 : clamped * 0x7fff, true);
    offset += 2;
  }

  const bytes = new Uint8Array(buffer);
  let binary = '';
  const chunkSize = 0x4000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return `data:audio/wav;base64,${btoa(binary)}`;
}

function getSilentWavUri(): string {
  if (!cachedSilentWavUri) {
    cachedSilentWavUri = encodePcm16ToWavDataUri(new Float32Array(256));
  }
  return cachedSilentWavUri;
}

function renderToneIntoSamples(
  samples: Float32Array,
  freqHz: number,
  startSec: number,
  durationSec: number,
  amplitude: number,
  harmonicRatio = 0,
): void {
  const startIdx = Math.max(0, Math.floor(startSec * WAV_SAMPLE_RATE));
  const endIdx = Math.min(samples.length, Math.floor((startSec + durationSec) * WAV_SAMPLE_RATE));
  const attackSamples = Math.max(1, Math.floor(0.01 * WAV_SAMPLE_RATE));

  for (let idx = startIdx; idx < endIdx; idx++) {
    const localSample = idx - startIdx;
    const t = localSample / WAV_SAMPLE_RATE;
    const progress = localSample / Math.max(1, endIdx - startIdx);
    const attack = localSample < attackSamples ? localSample / attackSamples : 1;
    const decay = Math.exp(-progress * 4.2) * (1 - progress * 0.15);
    const env = attack * decay;
    const fundamental = Math.sin(2 * Math.PI * freqHz * t);
    const harmonic = harmonicRatio > 0 ? harmonicRatio * Math.sin(2 * Math.PI * freqHz * 2 * t) : 0;
    samples[idx] += (fundamental + harmonic) * amplitude * env;
  }
}

function getChimeWavUri(urgent: boolean): string {
  if (urgent) {
    if (!cachedUrgentWavUri) {
      const samples = new Float32Array(Math.floor(0.68 * WAV_SAMPLE_RATE));
      renderToneIntoSamples(samples, 783.99, 0.0, 0.22, 0.56, 0.18);
      renderToneIntoSamples(samples, 987.77, 0.13, 0.24, 0.58, 0.18);
      renderToneIntoSamples(samples, 1174.66, 0.26, 0.38, 0.65, 0.22);
      cachedUrgentWavUri = encodePcm16ToWavDataUri(samples);
    }
    return cachedUrgentWavUri;
  }

  if (!cachedStandardWavUri) {
    const samples = new Float32Array(Math.floor(0.54 * WAV_SAMPLE_RATE));
    renderToneIntoSamples(samples, 659.25, 0.0, 0.24, 0.55, 0.22);
    renderToneIntoSamples(samples, 880.0, 0.13, 0.38, 0.62, 0.2);
    cachedStandardWavUri = encodePcm16ToWavDataUri(samples);
  }
  return cachedStandardWavUri;
}

export function isPushSoundEnabled(): boolean {
  if (typeof window === 'undefined') return true;
  try {
    const raw = window.localStorage.getItem(PUSH_SOUND_STORAGE_KEY);
    if (raw === 'false' || raw === '0') return false;
    return true;
  } catch {
    return true;
  }
}

export async function syncSwSoundPreference(enabled: boolean): Promise<void> {
  if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) return;
  try {
    if (navigator.serviceWorker.controller) {
      navigator.serviceWorker.controller.postMessage({
        type: 'SET_PUSH_SOUND',
        enabled,
      });
    }
    const reg = await navigator.serviceWorker.getRegistration();
    reg?.active?.postMessage({
      type: 'SET_PUSH_SOUND',
      enabled,
    });
    reg?.waiting?.postMessage({
      type: 'SET_PUSH_SOUND',
      enabled,
    });
  } catch {
    // ignore SW messaging errors
  }
}

export function setPushSoundEnabled(enabled: boolean): void {
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(PUSH_SOUND_STORAGE_KEY, enabled ? 'true' : 'false');
    } catch {
      // ignore storage errors
    }
  }
  void syncSwSoundPreference(enabled);
}

/**
 * Membuka AudioContext dan elemen <audio> secara sinkron tepat di dalam event klik/sentuhan
 * agar token aktivasi pengguna di Safari iOS dan Android PWA tetap terjaga.
 */
export function primeNotificationAudioSync(): void {
  const ctx = getOrCreateAudioContext();
  if (ctx && ctx.state === 'suspended') {
    try {
      void ctx.resume().catch(() => {});
    } catch {
      // ignore
    }
  }

  if (!htmlAudioUnlocked && !htmlAudioPrimingInFlight && !isPlayingChime) {
    const audio = getOrCreateHtmlAudio();
    if (audio) {
      try {
        htmlAudioPrimingInFlight = true;
        audio.src = getSilentWavUri();
        audio.currentTime = 0;
        const p = audio.play();
        if (p && typeof p.then === 'function') {
          p.then(() => {
            htmlAudioUnlocked = true;
            htmlAudioPrimingInFlight = false;
          }).catch(() => {
            htmlAudioPrimingInFlight = false;
          });
        } else {
          htmlAudioUnlocked = true;
          htmlAudioPrimingInFlight = false;
        }
      } catch {
        htmlAudioPrimingInFlight = false;
      }
    }
  }
}

export function isNotificationAudioReady(): boolean {
  const ctxReady = sharedAudioCtx?.state === 'running';
  return Boolean(ctxReady && htmlAudioUnlocked);
}

export async function unlockNotificationAudio(): Promise<boolean> {
  primeNotificationAudioSync();
  const ctx = getOrCreateAudioContext();
  if (!ctx) return htmlAudioUnlocked;
  if (ctx.state === 'suspended') {
    try {
      await ctx.resume();
    } catch {
      return htmlAudioUnlocked;
    }
  }
  return ctx.state === 'running' || htmlAudioUnlocked;
}

function scheduleTone(
  ctx: AudioContext,
  destination: AudioNode,
  freqHz: number,
  startOffsetSec: number,
  durationSec: number,
  peakGain: number,
  wave: OscillatorType,
): void {
  const start = ctx.currentTime + startOffsetSec;
  const end = start + durationSec;

  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = wave;
  osc.frequency.setValueAtTime(freqHz, start);

  gain.gain.setValueAtTime(0.0001, start);
  gain.gain.exponentialRampToValueAtTime(peakGain, start + 0.012);
  gain.gain.exponentialRampToValueAtTime(0.0001, end);

  osc.connect(gain);
  gain.connect(destination);
  osc.start(start);
  osc.stop(end + 0.02);
}

function playWebAudioChime(ctx: AudioContext, urgent: boolean): boolean {
  try {
    const masterGain = ctx.createGain();
    masterGain.gain.setValueAtTime(0.92, ctx.currentTime);

    let outputNode: AudioNode = masterGain;
    if (typeof ctx.createDynamicsCompressor === 'function') {
      const compressor = ctx.createDynamicsCompressor();
      compressor.threshold.setValueAtTime(-12, ctx.currentTime);
      compressor.knee.setValueAtTime(18, ctx.currentTime);
      compressor.ratio.setValueAtTime(4, ctx.currentTime);
      compressor.attack.setValueAtTime(0.003, ctx.currentTime);
      compressor.release.setValueAtTime(0.15, ctx.currentTime);
      masterGain.connect(compressor);
      compressor.connect(ctx.destination);
      outputNode = masterGain;
    } else {
      masterGain.connect(ctx.destination);
    }

    if (urgent) {
      // Nada peringatan 3-ketuk lantang & jernih (G5 -> B5 -> D6)
      scheduleTone(ctx, outputNode, 783.99, 0.0, 0.21, 0.54, 'triangle');
      scheduleTone(ctx, outputNode, 987.77, 0.13, 0.23, 0.56, 'triangle');
      scheduleTone(ctx, outputNode, 1174.66, 0.26, 0.36, 0.64, 'triangle');
      scheduleTone(ctx, outputNode, 2349.32, 0.26, 0.28, 0.14, 'sine');
    } else {
      // Chime institusional 2-nada jelas & bertenaga untuk speaker HP (E5 -> A5 + harmonik)
      scheduleTone(ctx, outputNode, 659.25, 0.0, 0.24, 0.54, 'triangle');
      scheduleTone(ctx, outputNode, 1318.51, 0.0, 0.19, 0.15, 'sine');
      scheduleTone(ctx, outputNode, 880.0, 0.13, 0.36, 0.62, 'triangle');
      scheduleTone(ctx, outputNode, 1760.0, 0.13, 0.28, 0.16, 'sine');
    }
    return true;
  } catch {
    return false;
  }
}

async function playHtmlAudioWavFallback(urgent: boolean): Promise<boolean> {
  const audio = getOrCreateHtmlAudio();
  if (!audio) return false;
  try {
    isPlayingChime = true;
    htmlAudioPrimingInFlight = false;
    audio.pause();
    audio.src = getChimeWavUri(urgent);
    audio.currentTime = 0;
    audio.volume = 1.0;
    const playPromise = audio.play();
    if (playPromise && typeof playPromise.then === 'function') {
      await playPromise;
    }
    htmlAudioUnlocked = true;
    return true;
  } catch {
    isPlayingChime = false;
    return false;
  }
}

export async function playNotificationChime(options?: {
  urgent?: boolean;
  force?: boolean;
}): Promise<boolean> {
  const force = Boolean(options?.force);
  const urgent = Boolean(options?.urgent);
  if (!force && !isPushSoundEnabled()) return false;

  const now = Date.now();
  if (!force && now - lastChimeAtMs < 1400) {
    return false;
  }

  // Trigger resume secara sinkron di frame klik saat ini tanpa await terlebih dahulu
  const ctx = getOrCreateAudioContext();
  let resumePromise: Promise<void> | null = null;
  if (ctx && ctx.state === 'suspended') {
    try {
      resumePromise = ctx.resume();
    } catch {
      resumePromise = null;
    }
  }

  // 1) Jika AudioContext sudah running secara sinkron -> putar langsung tanpa jeda await
  if (ctx && ctx.state === 'running') {
    if (playWebAudioChime(ctx, urgent)) {
      lastChimeAtMs = now;
      return true;
    }
  }

  // 2) Fallback sinkron ke elemen <audio> WAV internal (tetap di dalam call stack klik untuk Safari iOS & Android)
  const wavPromise = playHtmlAudioWavFallback(urgent);
  if (await wavPromise) {
    lastChimeAtMs = now;
    return true;
  }

  // 3) Upaya terakhir jika AudioContext baru saja selesai resume
  if (ctx && resumePromise) {
    try {
      await resumePromise;
      if (ctx.state === 'running' && playWebAudioChime(ctx, urgent)) {
        lastChimeAtMs = now;
        return true;
      }
    } catch {
      // ignore resume errors
    }
  }

  return false;
}

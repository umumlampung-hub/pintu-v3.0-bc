const PUSH_SOUND_STORAGE_KEY = 'pintu_push_sound_enabled_v1';

let sharedAudioCtx: AudioContext | null = null;
let lastChimeAtMs = 0;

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

export async function unlockNotificationAudio(): Promise<boolean> {
  const ctx = getOrCreateAudioContext();
  if (!ctx) return false;
  if (ctx.state === 'suspended') {
    try {
      await ctx.resume();
    } catch {
      return false;
    }
  }
  return ctx.state === 'running';
}

function scheduleTone(
  ctx: AudioContext,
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
  gain.gain.exponentialRampToValueAtTime(peakGain, start + 0.015);
  gain.gain.exponentialRampToValueAtTime(0.0001, end);

  osc.connect(gain);
  gain.connect(ctx.destination);
  osc.start(start);
  osc.stop(end + 0.02);
}

export async function playNotificationChime(options?: {
  urgent?: boolean;
  force?: boolean;
}): Promise<boolean> {
  const force = Boolean(options?.force);
  if (!force && !isPushSoundEnabled()) return false;

  const now = Date.now();
  if (!force && now - lastChimeAtMs < 1400) {
    return false;
  }

  const ctx = getOrCreateAudioContext();
  if (!ctx) return false;
  if (ctx.state === 'suspended') {
    try {
      await ctx.resume();
    } catch {
      return false;
    }
  }
  if (ctx.state !== 'running') return false;

  lastChimeAtMs = now;

  try {
    if (options?.urgent) {
      // Nada peringatan 3-ketuk jernih (G5 -> B5 -> D6)
      scheduleTone(ctx, 783.99, 0.0, 0.19, 0.16, 'sine');
      scheduleTone(ctx, 987.77, 0.14, 0.21, 0.16, 'sine');
      scheduleTone(ctx, 1174.66, 0.28, 0.34, 0.18, 'triangle');
    } else {
      // Chime institusional 2-nada lembut (E5 -> A5 + harmonik oktaf lembut)
      scheduleTone(ctx, 659.25, 0.0, 0.22, 0.15, 'sine');
      scheduleTone(ctx, 1318.51, 0.0, 0.18, 0.04, 'triangle');
      scheduleTone(ctx, 880.0, 0.13, 0.34, 0.16, 'sine');
      scheduleTone(ctx, 1760.0, 0.13, 0.26, 0.035, 'triangle');
    }
    return true;
  } catch {
    return false;
  }
}

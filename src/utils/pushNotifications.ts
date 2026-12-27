import { callPintuApi } from '../services/pintuApi';
import type { UserRole } from '../types/pintu';

export interface PushCategoryPrefs {
  agenda: boolean;
  usulan: boolean;
  pengumuman: boolean;
}

export const DEFAULT_PUSH_PREFS: PushCategoryPrefs = {
  agenda: true,
  usulan: true,
  pengumuman: true,
};

const PUSH_PREFS_STORAGE_KEY = 'pintu:push-prefs:v1';

export function readStoredPushPrefs(): PushCategoryPrefs {
  if (typeof window === 'undefined') return { ...DEFAULT_PUSH_PREFS };
  try {
    const raw = window.localStorage.getItem(PUSH_PREFS_STORAGE_KEY);
    if (!raw) return { ...DEFAULT_PUSH_PREFS };
    const parsed = JSON.parse(raw) as Partial<PushCategoryPrefs>;
    return {
      agenda: typeof parsed.agenda === 'boolean' ? parsed.agenda : true,
      usulan: typeof parsed.usulan === 'boolean' ? parsed.usulan : true,
      pengumuman: typeof parsed.pengumuman === 'boolean' ? parsed.pengumuman : true,
    };
  } catch {
    return { ...DEFAULT_PUSH_PREFS };
  }
}

export function saveStoredPushPrefs(prefs: PushCategoryPrefs): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(PUSH_PREFS_STORAGE_KEY, JSON.stringify(prefs));
  } catch {
    // Ignore storage quota errors
  }
}

export interface SerializedPushSubscription {
  endpoint: string;
  p256dh: string;
  auth: string;
  deviceLabel: string;
  prefs?: PushCategoryPrefs;
}

export function isPushApiSupported(): boolean {
  return (
    typeof window !== 'undefined' &&
    'Notification' in window &&
    'serviceWorker' in navigator &&
    'PushManager' in window
  );
}

export function isIosDevice(): boolean {
  if (typeof navigator === 'undefined') return false;
  return /iphone|ipad|ipod/i.test(navigator.userAgent);
}

export function isStandaloneDisplayMode(): boolean {
  if (typeof window === 'undefined') return false;
  return (
    window.matchMedia('(display-mode: standalone)').matches ||
    (window.navigator as { standalone?: boolean }).standalone === true
  );
}

export function isIosNeedingHomeScreenInstall(): boolean {
  return isIosDevice() && !isStandaloneDisplayMode();
}

export function getBrowserDeviceLabel(): string {
  if (typeof navigator === 'undefined') return 'Browser/PWA';
  const ua = navigator.userAgent;
  const isStandalone = isStandaloneDisplayMode();
  let os = 'Desktop';
  if (/iphone|ipad|ipod/i.test(ua)) os = 'iOS';
  else if (/android/i.test(ua)) os = 'Android';
  else if (/windows/i.test(ua)) os = 'Windows';
  else if (/mac os x/i.test(ua)) os = 'macOS';

  let browser = 'Browser';
  if (/edg\//i.test(ua)) browser = 'Edge';
  else if (/chrome|crios/i.test(ua)) browser = 'Chrome';
  else if (/firefox|fxios/i.test(ua)) browser = 'Firefox';
  else if (/safari/i.test(ua)) browser = 'Safari';

  return `${os} · ${isStandalone ? 'PWA Terpasang' : browser}`.slice(0, 100);
}

export function urlBase64ToUint8Array(base64String: string): Uint8Array<ArrayBuffer> {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  const rawData = window.atob(base64);
  const outputBuffer = new ArrayBuffer(rawData.length);
  const outputArray = new Uint8Array(outputBuffer);
  for (let i = 0; i < rawData.length; i++) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
}

export async function getActiveServiceWorkerRegistration(
  timeoutMs = 6000,
): Promise<ServiceWorkerRegistration | null> {
  if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) {
    return null;
  }
  const existing = await navigator.serviceWorker.getRegistration();
  if (existing && (existing.active || existing.waiting || existing.installing)) {
    return await Promise.race([
      navigator.serviceWorker.ready,
      new Promise<ServiceWorkerRegistration>((resolve) => {
        setTimeout(() => resolve(existing), timeoutMs);
      }),
    ]);
  }
  return await Promise.race([
    navigator.serviceWorker.ready,
    new Promise<null>((resolve) => setTimeout(() => resolve(null), timeoutMs)),
  ]);
}

export async function getCurrentPushSubscription(): Promise<PushSubscription | null> {
  if (!isPushApiSupported()) return null;
  try {
    const reg = await getActiveServiceWorkerRegistration(3000);
    if (!reg) return null;
    return await reg.pushManager.getSubscription();
  } catch {
    return null;
  }
}

export async function getCurrentPushEndpoint(): Promise<string> {
  const sub = await getCurrentPushSubscription();
  return sub?.endpoint || '';
}

export function serializePushSubscription(sub: PushSubscription): SerializedPushSubscription {
  const json = sub.toJSON();
  const keys = json.keys || {};
  if (!sub.endpoint || !keys.p256dh || !keys.auth) {
    throw new Error('Browser tidak menghasilkan kunci enkripsi Web Push yang valid.');
  }
  return {
    endpoint: sub.endpoint,
    p256dh: keys.p256dh,
    auth: keys.auth,
    deviceLabel: getBrowserDeviceLabel(),
    prefs: readStoredPushPrefs(),
  };
}

export async function subscribeBrowserWebPush(
  vapidPublicKey: string,
): Promise<SerializedPushSubscription> {
  if (!isPushApiSupported()) {
    throw new Error('Peramban atau perangkat ini belum mendukung fitur Web Push Notification.');
  }
  if (isIosNeedingHomeScreenInstall()) {
    throw new Error(
      'Di iPhone/iPad, pasang PINTU ke Layar Utama (Share → Add to Home Screen) terlebih dahulu lalu buka dari ikon tersebut.',
    );
  }

  let permission = Notification.permission;
  if (permission === 'default') {
    permission = await Notification.requestPermission();
  }
  if (permission !== 'granted') {
    throw new Error(
      permission === 'denied'
        ? 'Izin notifikasi diblokir oleh browser. Aktifkan izin notifikasi di pengaturan situs browser Anda.'
        : 'Izin notifikasi belum diberikan.',
    );
  }

  const reg = await getActiveServiceWorkerRegistration(7000);
  if (!reg) {
    throw new Error('Service Worker PWA belum siap. Muat ulang halaman lalu coba kembali.');
  }

  const existing = await reg.pushManager.getSubscription();
  if (existing) {
    return serializePushSubscription(existing);
  }

  const subscription = await reg.pushManager.subscribe({
    userVisibleOnly: true,
    applicationServerKey: urlBase64ToUint8Array(vapidPublicKey),
  });
  return serializePushSubscription(subscription);
}

export async function unsubscribeBrowserWebPush(): Promise<string> {
  const existing = await getCurrentPushSubscription();
  if (!existing) return '';
  const endpoint = existing.endpoint;
  await existing.unsubscribe();
  return endpoint;
}

export interface PushSyncResult {
  ok: boolean;
  synced: boolean;
  role?: UserRole;
  error?: string;
}

export async function getCurrentPushPayloadIfSubscribed(): Promise<SerializedPushSubscription | null> {
  if (!isPushApiSupported() || Notification.permission !== 'granted') return null;
  try {
    const existing = await getCurrentPushSubscription();
    if (!existing) return null;
    return serializePushSubscription(existing);
  } catch {
    return null;
  }
}

export async function syncActivePushSubscriptionWithRetry(
  token: string | null,
  options?: { maxAttempts?: number; retryDelayMs?: number },
): Promise<PushSyncResult> {
  if (!token || !isPushApiSupported()) {
    return { ok: true, synced: false };
  }
  if (Notification.permission !== 'granted') {
    return { ok: true, synced: false };
  }

  let serialized: SerializedPushSubscription;
  try {
    const existing = await getCurrentPushSubscription();
    if (!existing) {
      return { ok: true, synced: false };
    }
    serialized = serializePushSubscription(existing);
  } catch (err) {
    return {
      ok: false,
      synced: false,
      error: err instanceof Error ? err.message : 'Gagal membaca langganan Web Push perangkat.',
    };
  }

  const maxAttempts = Math.max(1, options?.maxAttempts ?? 3);
  const retryDelayMs = Math.max(150, options?.retryDelayMs ?? 600);
  let lastError = '';

  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      const res = await callPintuApi<{ roles?: UserRole[]; activeRole?: UserRole }>(
        'savePushSubscription',
        serialized as unknown as Record<string, unknown>,
        token,
      );
      const confirmedRole = (res?.activeRole || res?.roles?.[0]) as UserRole | undefined;
      return { ok: true, synced: true, role: confirmedRole };
    } catch (err) {
      lastError = err instanceof Error ? err.message : 'Gagal menyinkronkan peran notifikasi push.';
      if (
        lastError.includes('Silakan login') ||
        lastError.includes('Sesi tidak valid') ||
        lastError.includes('kedaluwarsa')
      ) {
        return { ok: false, synced: false, error: lastError };
      }
      if (attempt < maxAttempts) {
        await new Promise<void>((resolve) => setTimeout(resolve, retryDelayMs * attempt));
      }
    }
  }

  return { ok: false, synced: false, error: lastError || 'Sinkronisasi notifikasi push gagal.' };
}

export async function syncActivePushSubscriptionSilently(token: string | null): Promise<void> {
  await syncActivePushSubscriptionWithRetry(token, { maxAttempts: 2, retryDelayMs: 400 });
}

export function describePushScopeForRoles(roles: UserRole[]): string {
  const r = roles[0] || 'Pegawai';
  if (r === 'Admin') {
    return 'Menerima notifikasi pendaftaran akun baru, pengumuman & himbauan kantor, pengajuan peminjaman/ATK/Rumdin, lembur pegawai, serta pengingat otomatis masa berlaku dokumen & kendaraan.';
  }
  if (r === 'Pelaksana TURT' || (r as string) === 'Approver') {
    return 'Menerima notifikasi pengumuman & himbauan, pengajuan dan persetujuan armada, peralatan, ATK, Rumah Dinas, pengingat Agenda Pimpinan, pengingat masa berlaku dokumen & kendaraan, serta laporan & pengingat tiket Helpdesk Sarpras.';
  }
  if (r === 'Pelaksana SDM dan Kinerja' || (r as string) === 'Pelaksana SDM') {
    return 'Menerima notifikasi real-time pengajuan lembur pegawai yang perlu dikonfirmasi serta pengumuman & himbauan kantor.';
  }
  if (r === 'Pimpinan Tingkat 1') {
    return 'Menerima pengingat otomatis H-1 (16:00 WIB) dan 45 menit sebelum Agenda Pimpinan Tingkat 1 dimulai, pengumuman kantor, serta pembaruan status peminjaman, ATK, Rumah Dinas, lembur, dan Helpdesk Sarpras Anda.';
  }
  if (r === 'Pimpinan Tingkat 2') {
    return 'Menerima pengingat otomatis H-1 (16:00 WIB) dan 45 menit sebelum Agenda Pimpinan unit Anda dimulai, pengumuman kantor, serta pembaruan status peminjaman, ATK, Rumah Dinas, lembur, dan Helpdesk Sarpras Anda.';
  }
  if (r === 'Sekretaris Pimpinan Tingkat 1') {
    return 'Menerima notifikasi langsung saat ada agenda baru, perubahan status agenda, pengingat otomatis H-1 (16:00 WIB) dan 45 menit sebelum Agenda Pimpinan Tingkat 1 dimulai, perubahan status usulan Anda, serta pengumuman & himbauan penting kantor.';
  }
  if (r === 'Sekretaris Pimpinan Tingkat 2') {
    return 'Menerima pengingat otomatis H-1 (16:00 WIB) dan 45 menit sebelum Agenda Pimpinan unit Anda dimulai, perubahan status usulan Anda, serta pengumuman & himbauan penting kantor.';
  }
  return 'Menerima notifikasi langsung saat ada agenda baru & perubahan status agenda, pengumuman & himbauan kantor, serta pembaruan status usulan Anda (peminjaman armada/peralatan, ATK, Rumah Dinas, lembur, Usulan Konten, dan Helpdesk Sarpras).';
}

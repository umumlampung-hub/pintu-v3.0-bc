import crypto from 'node:crypto';
import * as webPushNamespace from 'web-push';

const webPush =
  (webPushNamespace as unknown as { default?: typeof webPushNamespace }).default ||
  webPushNamespace;

export interface PushCategoryPrefs {
  agenda: boolean;
  usulan: boolean;
  pengumuman: boolean;
}

export interface StoredPushSubscription {
  subId: string;
  userId: string;
  unitId?: string;
  roles: string[];
  endpoint: string;
  p256dh: string;
  auth: string;
  deviceLabel?: string;
  prefs?: Partial<PushCategoryPrefs>;
  isActive: boolean;
  createdAt?: string;
  updatedAt?: string;
}

export interface PushDispatchItem {
  notifId: string;
  targetRoles: string[];
  targetUserId?: string;
  excludeUserId?: string;
  unitScopedRoles?: string[];
  scopedUnitIds?: string[];
  title: string;
  message: string;
  targetTab: string;
  targetRecordId?: string;
  tag?: string;
  createdAt?: string;
}

export interface PushDispatchBundle {
  items: PushDispatchItem[];
  subscriptions: StoredPushSubscription[];
}

export interface VapidRuntimeConfig {
  enabled: boolean;
  publicKey: string;
  privateKey: string;
  subject: string;
  isEphemeral: boolean;
}

let cachedEphemeralKeys: { publicKey: string; privateKey: string } | null = null;

export function getVapidConfig(): VapidRuntimeConfig {
  const envPublic = String(process.env.VAPID_PUBLIC_KEY || '').trim();
  const envPrivate = String(process.env.VAPID_PRIVATE_KEY || '').trim();
  const envSubject = String(process.env.VAPID_SUBJECT || '').trim() || 'mailto:umumdjpblampung@gmail.com';

  if (envPublic && envPrivate) {
    return {
      enabled: true,
      publicKey: envPublic,
      privateKey: envPrivate,
      subject: envSubject,
      isEphemeral: false,
    };
  }

  if (!process.env.VERCEL) {
    if (!cachedEphemeralKeys) {
      cachedEphemeralKeys = webPush.generateVAPIDKeys();
    }
    return {
      enabled: true,
      publicKey: cachedEphemeralKeys.publicKey,
      privateKey: cachedEphemeralKeys.privateKey,
      subject: envSubject,
      isEphemeral: true,
    };
  }

  return {
    enabled: false,
    publicKey: '',
    privateKey: '',
    subject: envSubject,
    isEphemeral: false,
  };
}

export function isValidPushEndpointUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(String(rawUrl || '').trim());
    return parsed.protocol === 'https:' && Boolean(parsed.hostname) && !parsed.username && !parsed.password;
  } catch {
    return false;
  }
}

export function constantTimeEqualSecret(a: string, b: string): boolean {
  const bufA = Buffer.from(String(a || ''), 'utf-8');
  const bufB = Buffer.from(String(b || ''), 'utf-8');
  if (bufA.length === 0 || bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

function normalizePushRole(rawRole: unknown): string {
  const trimmed = String(rawRole || '').trim();
  if (trimmed === 'Pelaksana SDM') return 'Pelaksana SDM dan Kinerja';
  if (trimmed === 'Approver') return 'Pelaksana TURT';
  return trimmed;
}

export function classifyPushCategory(
  item: Pick<PushDispatchItem, 'title' | 'message' | 'targetTab' | 'tag'>,
): 'agenda' | 'usulan' | 'pengumuman' | 'other' {
  const titleLower = String(item.title || '').toLowerCase();
  const tagLower = String(item.tag || '').toLowerCase();
  const tabLower = String(item.targetTab || '').toLowerCase();

  // Never mute explicit test notifications or account/security admin notices
  if (
    titleLower.includes('uji coba') ||
    titleLower.includes('tes notifikasi') ||
    tagLower.startsWith('test-') ||
    titleLower.includes('reset kata sandi') ||
    titleLower.includes('pendaftaran akun')
  ) {
    return 'other';
  }
  if (titleLower.includes('pengumuman') || titleLower.includes('himbauan') || tagLower.includes('pengumuman')) {
    return 'pengumuman';
  }
  if (
    tabLower === 'dashboard' ||
    tabLower === 'kalender' ||
    tabLower === 'rekam-agenda' ||
    tagLower.startsWith('agenda-') ||
    titleLower.includes('agenda')
  ) {
    return 'agenda';
  }
  if (
    tabLower === 'peminjaman' ||
    tabLower === 'atk' ||
    tabLower === 'rumah-dinas' ||
    tabLower === 'helpdesk' ||
    tabLower === 'kehadiran' ||
    tabLower === 'usulan-konten' ||
    tabLower === 'analisis-media' ||
    tabLower === 'ruang-pimpinan'
  ) {
    return 'usulan';
  }
  return 'other';
}

export function isCategoryEnabledForSubscription(
  sub: StoredPushSubscription,
  item: PushDispatchItem,
): boolean {
  const category = classifyPushCategory(item);
  if (category === 'other') return true;
  if (!sub.prefs || typeof sub.prefs !== 'object') return true;
  return sub.prefs[category] !== false;
}

export function matchesSubscriptionTarget(
  sub: StoredPushSubscription,
  item: PushDispatchItem,
): boolean {
  if (!sub || sub.isActive === false) return false;
  if (!sub.endpoint || !sub.p256dh || !sub.auth) return false;
  if (!isValidPushEndpointUrl(sub.endpoint)) return false;
  if (item.excludeUserId && String(sub.userId) === String(item.excludeUserId)) {
    return false;
  }
  if (!isCategoryEnabledForSubscription(sub, item)) {
    return false;
  }

  // Personal target always matches the intended user
  if (item.targetUserId && String(sub.userId) === String(item.targetUserId)) {
    return true;
  }

  // Strict single active role enforcement: a device subscription only matches its active role
  const normalizedSubRoles = Array.isArray(sub.roles)
    ? sub.roles.map((r) => normalizePushRole(r)).filter(Boolean)
    : [];
  const activeRole = normalizedSubRoles[0] || '';
  if (!activeRole) return false;

  const rawTargetRoles = Array.isArray(item.targetRoles)
    ? item.targetRoles.map((r) => normalizePushRole(r)).filter(Boolean)
    : [];
  // Guard: when targetUserId is present, never broadcast to generic 'Pegawai' role
  const effectiveTargetRoles = item.targetUserId
    ? rawTargetRoles.filter((r) => r !== 'Pegawai')
    : rawTargetRoles;

  if (effectiveTargetRoles.length === 0) return false;
  if (!effectiveTargetRoles.includes(activeRole)) return false;

  const unitScopedRoles = Array.isArray(item.unitScopedRoles)
    ? item.unitScopedRoles.map((r) => normalizePushRole(r)).filter(Boolean)
    : [];
  const scopedUnitIds = Array.isArray(item.scopedUnitIds) ? item.scopedUnitIds.filter(Boolean) : [];
  if (unitScopedRoles.length > 0 && scopedUnitIds.length > 0 && unitScopedRoles.includes(activeRole)) {
    return Boolean(sub.unitId && scopedUnitIds.includes(String(sub.unitId)));
  }

  return true;
}

export async function dispatchWebPushBundle(
  bundle: PushDispatchBundle | null | undefined,
  onExpiredEndpoints?: (endpoints: string[]) => Promise<void>,
): Promise<{ attempted: number; sent: number; failed: number; expiredEndpoints: string[] }> {
  if (!bundle || !Array.isArray(bundle.items) || bundle.items.length === 0) {
    return { attempted: 0, sent: 0, failed: 0, expiredEndpoints: [] };
  }

  const vapid = getVapidConfig();
  if (!vapid.enabled) {
    return { attempted: 0, sent: 0, failed: 0, expiredEndpoints: [] };
  }

  const subscriptions = Array.isArray(bundle.subscriptions) ? bundle.subscriptions : [];
  if (subscriptions.length === 0) {
    return { attempted: 0, sent: 0, failed: 0, expiredEndpoints: [] };
  }

  webPush.setVapidDetails(vapid.subject, vapid.publicKey, vapid.privateKey);

  const dedupPairs = new Set<string>();
  const tasks: Array<Promise<void>> = [];
  const expiredSet = new Set<string>();
  let attempted = 0;
  let sent = 0;
  let failed = 0;

  for (const item of bundle.items) {
    const targetTab = item.targetTab || 'dashboard';
    const targetRecordId = item.targetRecordId || '';
    const payloadJson = JSON.stringify({
      title: item.title,
      body: item.message,
      tag: item.tag || item.notifId || `pintu-${targetTab}`,
      icon: '/pwa-192x192.png',
      badge: '/pwa-192x192.png',
      targetTab,
      targetRecordId,
      url: `/?tab=${encodeURIComponent(targetTab)}${
        targetRecordId ? `&recordId=${encodeURIComponent(targetRecordId)}` : ''
      }`,
      createdAt: item.createdAt || new Date().toISOString(),
    });

    for (const sub of subscriptions) {
      if (!matchesSubscriptionTarget(sub, item)) continue;
      const dedupKey = `${sub.endpoint}::${item.notifId || item.title}`;
      if (dedupPairs.has(dedupKey)) continue;
      dedupPairs.add(dedupKey);

      attempted += 1;
      const task = webPush
        .sendNotification(
          {
            endpoint: sub.endpoint,
            keys: {
              p256dh: sub.p256dh,
              auth: sub.auth,
            },
          },
          payloadJson,
          { TTL: 3600, urgency: 'high' },
        )
        .then(() => {
          sent += 1;
        })
        .catch((err: unknown) => {
          failed += 1;
          const statusCode =
            err && typeof err === 'object' && 'statusCode' in err
              ? Number((err as { statusCode?: number }).statusCode)
              : 0;
          if (statusCode === 404 || statusCode === 410) {
            expiredSet.add(sub.endpoint);
          }
        });
      tasks.push(task);
    }
  }

  if (tasks.length > 0) {
    await Promise.race([
      Promise.allSettled(tasks),
      new Promise<void>((resolve) => setTimeout(resolve, 4500)),
    ]);
  }

  const expiredEndpoints = Array.from(expiredSet);
  if (expiredEndpoints.length > 0 && onExpiredEndpoints) {
    try {
      await Promise.race([
        onExpiredEndpoints(expiredEndpoints),
        new Promise<void>((resolve) => setTimeout(resolve, 2500)),
      ]);
    } catch {
      // ignore cleanup failures
    }
  }

  return { attempted, sent, failed, expiredEndpoints };
}

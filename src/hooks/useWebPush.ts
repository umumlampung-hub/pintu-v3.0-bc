import { useCallback, useEffect, useState } from 'react';
import { usePintu } from '../context/PintuContext';
import { callPintuApi } from '../services/pintuApi';
import {
  isPushSoundEnabled,
  playNotificationChime,
  primeNotificationAudioSync,
  setPushSoundEnabled,
  syncSwSoundPreference,
} from '../utils/notificationSound';
import {
  describePushScopeForRoles,
  getCurrentPushEndpoint,
  getCurrentPushSubscription,
  isIosNeedingHomeScreenInstall,
  isPushApiSupported,
  readStoredPushPrefs,
  saveStoredPushPrefs,
  serializePushSubscription,
  subscribeBrowserWebPush,
  unsubscribeBrowserWebPush,
  type PushCategoryPrefs,
} from '../utils/pushNotifications';

export function useWebPush() {
  const { currentUser, token, notify, pushSyncStatus, pushSyncError, retryPushSync } = usePintu();
  const [supported, setSupported] = useState<boolean>(() => isPushApiSupported());
  const [iosNeedsInstall, setIosNeedsInstall] = useState<boolean>(() => isIosNeedingHomeScreenInstall());
  const [permission, setPermission] = useState<NotificationPermission | 'unsupported'>(() =>
    isPushApiSupported() ? Notification.permission : 'unsupported',
  );
  const [isSubscribed, setIsSubscribed] = useState<boolean>(false);
  const [vapidEnabled, setVapidEnabled] = useState<boolean>(true);
  const [busy, setBusy] = useState<boolean>(false);
  const [soundEnabled, setSoundEnabledState] = useState<boolean>(() => isPushSoundEnabled());
  const [prefs, setPrefs] = useState<PushCategoryPrefs>(() => readStoredPushPrefs());

  const refreshStatus = useCallback(async () => {
    const sup = isPushApiSupported();
    setSupported(sup);
    setIosNeedsInstall(isIosNeedingHomeScreenInstall());
    if (!sup) {
      setPermission('unsupported');
      setIsSubscribed(false);
      return;
    }
    setPermission(Notification.permission);
    const sub = await getCurrentPushSubscription();
    setIsSubscribed(Boolean(sub && Notification.permission === 'granted'));
  }, []);

  useEffect(() => {
    void refreshStatus();
  }, [refreshStatus, currentUser?.userId]);

  const toggleSound = useCallback(() => {
    const next = !isPushSoundEnabled();
    setPushSoundEnabled(next);
    setSoundEnabledState(next);
    if (next) {
      void playNotificationChime({ force: true });
      notify('success', 'Suara notifikasi push diaktifkan.');
    } else {
      notify('info', 'Suara notifikasi push disenyapkan.');
    }
    return next;
  }, [notify]);

  const testSound = useCallback(async () => {
    const played = await playNotificationChime({ force: true });
    if (played) {
      notify('info', 'Memutar nada dering notifikasi PINTU.');
    } else {
      notify('error', 'Browser memblokir pemutaran audio. Coba klik tombol sekali lagi.');
    }
    return played;
  }, [notify]);

  const toggleCategoryPref = useCallback(
    async (category: keyof PushCategoryPrefs) => {
      const next: PushCategoryPrefs = { ...prefs, [category]: !prefs[category] };
      setPrefs(next);
      saveStoredPushPrefs(next);
      if (isSubscribed && token) {
        try {
          const existing = await getCurrentPushSubscription();
          if (existing) {
            const payload = { ...serializePushSubscription(existing), prefs: next };
            await callPintuApi('savePushSubscription', payload as unknown as Record<string, unknown>, token);
          }
        } catch {
          // Local preference saved; will re-sync on next session sync
        }
      }
      const labelMap: Record<keyof PushCategoryPrefs, string> = {
        agenda: 'Agenda & Pengingat',
        usulan: 'Usulan & Status Layanan',
        pengumuman: 'Pengumuman Kantor',
      };
      notify(
        'info',
        `Notifikasi ${labelMap[category]} ${next[category] ? 'diaktifkan' : 'dinonaktifkan'}.`,
      );
      return next;
    },
    [prefs, isSubscribed, token, notify],
  );

  const enablePush = useCallback(async () => {
    if (!currentUser || !token) {
      notify('error', 'Silakan login terlebih dahulu untuk mengaktifkan notifikasi perangkat.');
      return false;
    }
    setBusy(true);
    try {
      primeNotificationAudioSync();
      const keyRes = await callPintuApi<{ enabled: boolean; publicKey: string }>(
        'getVapidPublicKey',
        {},
        token,
      );
      setVapidEnabled(Boolean(keyRes?.enabled));
      if (!keyRes?.enabled || !keyRes.publicKey) {
        throw new Error('Kunci VAPID Web Push belum dikonfigurasi di server.');
      }

      const subPayload = await subscribeBrowserWebPush(keyRes.publicKey);
      await callPintuApi(
        'savePushSubscription',
        subPayload as unknown as Record<string, unknown>,
        token,
      );
      await syncSwSoundPreference(isPushSoundEnabled());
      await refreshStatus();
      notify('success', 'Notifikasi Push berhasil diaktifkan di perangkat ini.');
      return true;
    } catch (err) {
      await refreshStatus();
      notify('error', err instanceof Error ? err.message : 'Gagal mengaktifkan Notifikasi Push.');
      return false;
    } finally {
      setBusy(false);
    }
  }, [currentUser, token, notify, refreshStatus]);

  const disablePush = useCallback(async () => {
    setBusy(true);
    try {
      const endpoint = await unsubscribeBrowserWebPush();
      if (endpoint && token) {
        await callPintuApi('removePushSubscription', { endpoint }, token).catch(() => {});
      }
      await refreshStatus();
      notify('info', 'Notifikasi Push dinonaktifkan pada perangkat ini.');
      return true;
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Gagal menonaktifkan Notifikasi Push.');
      return false;
    } finally {
      setBusy(false);
    }
  }, [token, notify, refreshStatus]);

  const sendTestPush = useCallback(async () => {
    if (!currentUser || !token) return false;
    setBusy(true);
    try {
      primeNotificationAudioSync();
      const endpoint = await getCurrentPushEndpoint();
      if (!endpoint) {
        throw new Error('Perangkat belum terdaftar. Aktifkan Notifikasi Push terlebih dahulu.');
      }
      const res = await callPintuApi<{ attempted?: number; sent?: number; failed?: number }>(
        'sendTestPush',
        { endpoint },
        token,
      );
      if (Number(res?.sent || 0) > 0) {
        if (isPushSoundEnabled()) {
          void playNotificationChime({ force: true });
        }
        notify('success', 'Notifikasi uji terkirim ke perangkat ini.');
        return true;
      }
      notify('error', 'Server tidak berhasil mengirim notifikasi uji. Coba aktifkan ulang.');
      return false;
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Gagal mengirim tes notifikasi.');
      return false;
    } finally {
      setBusy(false);
    }
  }, [currentUser, token, notify]);

  return {
    supported,
    iosNeedsInstall,
    permission,
    isSubscribed,
    vapidEnabled,
    busy,
    soundEnabled,
    prefs,
    pushSyncStatus,
    pushSyncError,
    retryPushSync,
    roleScopeDescription: describePushScopeForRoles(currentUser?.roles || ['Pegawai']),
    refreshStatus,
    enablePush,
    disablePush,
    sendTestPush,
    toggleSound,
    testSound,
    toggleCategoryPref,
  };
}

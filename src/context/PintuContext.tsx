import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { createKanwilSeedData } from '../data/kanwilSeed';
import { callPintuApi } from '../services/pintuApi';
import type {
  AgendaItem,
  MenuId,
  PengaturanSubmenuId,
  PintuDatabaseSnapshot,
  ThemeMode,
  UserAccount,
  UserRole,
} from '../types/pintu';
import { addDaysIso, getTodayWib } from '../utils/formatters';
import { canAccessMenu, isSekelikGuest } from '../utils/rbac';
import { applyThemeColorsToDocument } from '../utils/theme';

interface ToastMessage {
  id: string;
  type: 'success' | 'error' | 'info';
  text: string;
}

const MASTER_COLLECTION_TARGETS: Record<string, { dbKey: string; sheetName: string }> = {
  unitKerja: { dbKey: 'DB_CORE', sheetName: 'UnitKerja' },
  kategoriKegiatan: { dbKey: 'DB_CORE', sheetName: 'KategoriKegiatan' },
  ruangan: { dbKey: 'DB_CORE', sheetName: 'Ruangan' },
  kendaraan: { dbKey: 'DB_CORE', sheetName: 'Kendaraan' },
  peralatan: { dbKey: 'DB_CORE', sheetName: 'Peralatan' },
  drivers: { dbKey: 'DB_CORE', sheetName: 'Drivers' },
  atkMaster: { dbKey: 'DB_SUPPORT', sheetName: 'ATKMaster' },
  rumahDinas: { dbKey: 'DB_RUMDIN', sheetName: 'RumahDinas' },
};

export interface ColorThemeOverride {
  warnaUtama: string;
  warnaSekunder?: string;
  warnaAksen: string;
  temaWarna?: string;
}

interface PintuContextValue {
  snapshot: PintuDatabaseSnapshot;
  currentUser: UserAccount | null;
  token: string | null;
  isLoading: boolean;
  isSyncing: boolean;
  activeMenu: MenuId;
  setActiveMenu: (menu: MenuId) => void;
  pengaturanSubmenu: PengaturanSubmenuId;
  setPengaturanSubmenu: (sub: PengaturanSubmenuId) => void;
  themeMode: ThemeMode;
  setThemeMode: (mode: ThemeMode) => void;
  resolvedTheme: 'light' | 'dark';
  systemPrefersDark: boolean;
  isDark: boolean;
  toggleTheme: () => void;
  colorThemePreview: ColorThemeOverride | null;
  setColorThemePreview: (override: ColorThemeOverride | null) => void;
  searchQuery: string;
  setSearchQuery: (q: string) => void;
  selectedAgendaDetail: AgendaItem | null;
  setSelectedAgendaDetail: (agenda: AgendaItem | null) => void;
  editingAgenda: AgendaItem | null;
  setEditingAgenda: (agenda: AgendaItem | null) => void;
  authModalMode: 'login' | 'register' | 'forgot' | 'profile' | null;
  setAuthModalMode: (mode: 'login' | 'register' | 'forgot' | 'profile' | null) => void;
  refreshData: (silent?: boolean) => Promise<void>;
  performAction: <T = unknown>(action: string, payload?: Record<string, unknown>, forceLocal?: boolean) => Promise<T>;
  loginUser: (username: string, password: string, role?: UserRole) => Promise<void>;
  switchUserRole: (role: UserRole) => Promise<void>;
  logoutUser: () => void;
  notify: (type: ToastMessage['type'], text: string) => void;
  toasts: ToastMessage[];
  dismissToast: (id: string) => void;
}

const PintuContext = createContext<PintuContextValue | null>(null);

const STORAGE_TOKEN_KEY = 'pintu_session_token_v3';
const STORAGE_USER_KEY = 'pintu_session_user_v3';
const STORAGE_THEME_KEY = 'pintu_theme_v3';
const STORAGE_COLOR_THEME_KEY = 'pintu_color_theme_v3';

function readStoredThemeMode(): ThemeMode {
  try {
    const raw = localStorage.getItem(STORAGE_THEME_KEY);
    if (raw === 'light' || raw === 'dark' || raw === 'system') return raw;
  } catch {
    // ignore
  }
  return 'system';
}

function getSystemDarkPreference(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return false;
  return window.matchMedia('(prefers-color-scheme: dark)').matches;
}

function readStoredColorTheme(): ColorThemeOverride | null {
  try {
    const raw = localStorage.getItem(STORAGE_COLOR_THEME_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<ColorThemeOverride>;
    if (parsed.warnaUtama && parsed.warnaAksen) {
      return {
        warnaUtama: parsed.warnaUtama,
        warnaSekunder: parsed.warnaSekunder,
        warnaAksen: parsed.warnaAksen,
        temaWarna: parsed.temaWarna,
      };
    }
  } catch {
    // ignore
  }
  return null;
}

function normalizeUserAccount(raw: unknown): UserAccount | null {
  if (!raw || typeof raw !== 'object') return null;
  const candidate = raw as Partial<UserAccount>;
  if (!candidate.userId || !candidate.nama) return null;
  const roles = Array.isArray(candidate.roles)
    ? candidate.roles.filter(Boolean)
    : typeof candidate.roles === 'string' && String(candidate.roles).trim()
      ? [String(candidate.roles).trim() as UserRole]
      : (['Pegawai'] as UserRole[]);
  const availableRoles = Array.isArray(candidate.availableRoles)
    ? candidate.availableRoles.filter(Boolean)
    : roles;
  return {
    ...(candidate as UserAccount),
    roles: roles.length > 0 ? roles : ['Pegawai'],
    availableRoles: availableRoles.length > 0 ? availableRoles : roles,
  };
}

function normalizeSnapshot(raw: unknown): PintuDatabaseSnapshot {
  const seed = createKanwilSeedData();
  if (!raw || typeof raw !== 'object') return seed;
  const data = raw as Partial<PintuDatabaseSnapshot>;
  const rawConfig = (data.config && typeof data.config === 'object' ? data.config : {}) as Partial<
    PintuDatabaseSnapshot['config']
  >;
  const arr = <T,>(val: unknown): T[] => (Array.isArray(val) ? (val as T[]) : []);
  const rawNotifs = arr<PintuDatabaseSnapshot['notifications'][number]>(data.notifications).map((n) => ({
    ...n,
    targetRoles: Array.isArray(n?.targetRoles) ? n.targetRoles : [],
    isReadBy: Array.isArray(n?.isReadBy) ? n.isReadBy : [],
  }));

  return {
    ...seed,
    ...data,
    config: {
      ...seed.config,
      ...rawConfig,
      waContacts: Array.isArray(rawConfig.waContacts) ? rawConfig.waContacts : [],
    },
    unitKerja: Array.isArray(data.unitKerja) && data.unitKerja.length > 0 ? data.unitKerja : seed.unitKerja,
    kategoriKegiatan: arr(data.kategoriKegiatan),
    ruangan: arr(data.ruangan),
    kendaraan: arr(data.kendaraan),
    peralatan: arr(data.peralatan),
    drivers: arr(data.drivers),
    agenda: arr(data.agenda),
    peminjaman: arr(data.peminjaman),
    pemeliharaanKendaraan: arr(data.pemeliharaanKendaraan),
    atkMaster: arr(data.atkMaster),
    permintaanAtk: arr(data.permintaanAtk),
    rencanaBelanja: arr(data.rencanaBelanja),
    revisiBelanja: arr(data.revisiBelanja),
    realisasiBelanja: arr(data.realisasiBelanja),
    ketidakhadiran: arr(data.ketidakhadiran),
    penunjukanPlh: arr(data.penunjukanPlh),
    pengajuanLembur: arr(data.pengajuanLembur),
    rumahDinas: arr(data.rumahDinas),
    hunianRumdin: arr(data.hunianRumdin),
    users: arr(data.users),
    auditLogs: arr(data.auditLogs),
    authLogs: arr(data.authLogs),
    notifications: rawNotifs,
    sessionUser: data.sessionUser ? normalizeUserAccount(data.sessionUser) : null,
  };
}

function sanitizeSnapshotForSekelik(snap: PintuDatabaseSnapshot): PintuDatabaseSnapshot {
  const today = getTodayWib();
  const maxDate = addDaysIso(today, 7);
  return {
    ...snap,
    ruangan: [],
    kendaraan: [],
    peralatan: [],
    drivers: [],
    agenda: snap.agenda
      .filter((a) => a.tanggal >= today && a.tanggal <= maxDate)
      .map((a) => ({
        ...a,
        linkMeeting: undefined,
        linkBahan: undefined,
        notulensi: undefined,
        tindakLanjut: undefined,
        statusTindakLanjut: undefined,
        peminjamanMobilId: undefined,
      })),
    peminjaman: [],
    pemeliharaanKendaraan: [],
    atkMaster: [],
    permintaanAtk: [],
    rencanaBelanja: [],
    revisiBelanja: [],
    realisasiBelanja: [],
    ketidakhadiran: [],
    penunjukanPlh: [],
    pengajuanLembur: [],
    rumahDinas: [],
    hunianRumdin: [],
    users: [],
    auditLogs: [],
    authLogs: [],
    notifications: [],
  };
}

export const PintuProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [token, setToken] = useState<string | null>(() => {
    try {
      return localStorage.getItem(STORAGE_TOKEN_KEY);
    } catch {
      return null;
    }
  });
  const [currentUser, setCurrentUser] = useState<UserAccount | null>(() => {
    try {
      const storedToken = localStorage.getItem(STORAGE_TOKEN_KEY);
      if (!storedToken) {
        localStorage.removeItem(STORAGE_USER_KEY);
        return null;
      }
      const raw = localStorage.getItem(STORAGE_USER_KEY);
      const normalized = raw ? normalizeUserAccount(JSON.parse(raw)) : null;
      if (!normalized) {
        localStorage.removeItem(STORAGE_USER_KEY);
      }
      return normalized;
    } catch {
      return null;
    }
  });
  const [snapshot, setSnapshot] = useState<PintuDatabaseSnapshot>(() => {
    const seed = createKanwilSeedData();
    let storedUser: UserAccount | null = null;
    try {
      const storedToken = localStorage.getItem(STORAGE_TOKEN_KEY);
      const raw = storedToken ? localStorage.getItem(STORAGE_USER_KEY) : null;
      storedUser = raw ? normalizeUserAccount(JSON.parse(raw)) : null;
    } catch {
      storedUser = null;
    }
    return isSekelikGuest(storedUser) ? sanitizeSnapshotForSekelik(seed) : seed;
  });
  const [isLoading, setIsLoading] = useState(true);
  const [isSyncing, setIsSyncing] = useState(false);
  const [activeMenu, setActiveMenuState] = useState<MenuId>('dashboard');
  const [pengaturanSubmenu, setPengaturanSubmenu] = useState<PengaturanSubmenuId>('konfigurasi');
  const [themeMode, setThemeModeState] = useState<ThemeMode>(readStoredThemeMode);
  const [systemPrefersDark, setSystemPrefersDark] = useState<boolean>(getSystemDarkPreference);
  const [colorThemePreview, setColorThemePreviewState] = useState<ColorThemeOverride | null>(readStoredColorTheme);
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedAgendaDetail, setSelectedAgendaDetail] = useState<AgendaItem | null>(null);
  const [editingAgenda, setEditingAgenda] = useState<AgendaItem | null>(null);
  const [authModalMode, setAuthModalMode] = useState<'login' | 'register' | 'forgot' | 'profile' | null>(null);
  const [toasts, setToasts] = useState<ToastMessage[]>([]);

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const notify = useCallback((type: ToastMessage['type'], text: string) => {
    const id = `toast-${Date.now()}-${Math.random()}`;
    setToasts((prev) => [...prev.slice(-3), { id, type, text }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 4500);
  }, []);

  // Listen to OS/System color scheme changes
  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
    const media = window.matchMedia('(prefers-color-scheme: dark)');
    const handleChange = (e: MediaQueryListEvent) => setSystemPrefersDark(e.matches);
    setSystemPrefersDark(media.matches);
    media.addEventListener('change', handleChange);
    return () => media.removeEventListener('change', handleChange);
  }, []);

  const resolvedTheme: 'light' | 'dark' =
    themeMode === 'system' ? (systemPrefersDark ? 'dark' : 'light') : themeMode;
  const isDark = resolvedTheme === 'dark';

  // Sync Tailwind dark class & native color-scheme on <html>
  useEffect(() => {
    const root = document.documentElement;
    if (isDark) {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    root.style.colorScheme = isDark ? 'dark' : 'light';
    try {
      localStorage.setItem(STORAGE_THEME_KEY, themeMode);
    } catch {
      // ignore
    }
  }, [isDark, themeMode]);

  const setThemeMode = useCallback((mode: ThemeMode) => {
    setThemeModeState(mode);
  }, []);

  const toggleTheme = useCallback(() => {
    setThemeModeState((prev) => {
      const currentlyDark = prev === 'system' ? getSystemDarkPreference() : prev === 'dark';
      return currentlyDark ? 'light' : 'dark';
    });
  }, []);

  const setColorThemePreview = useCallback((override: ColorThemeOverride | null) => {
    setColorThemePreviewState(override);
    try {
      if (override) {
        localStorage.setItem(STORAGE_COLOR_THEME_KEY, JSON.stringify(override));
      } else {
        localStorage.removeItem(STORAGE_COLOR_THEME_KEY);
      }
    } catch {
      // ignore
    }
  }, []);

  // Sync dynamic app color theme CSS variables
  useEffect(() => {
    const activeColors = colorThemePreview || {
      warnaUtama: snapshot.config.warnaUtama,
      warnaSekunder: snapshot.config.warnaSekunder,
      warnaAksen: snapshot.config.warnaAksen,
    };
    applyThemeColorsToDocument(activeColors.warnaUtama, activeColors.warnaAksen, activeColors.warnaSekunder);
  }, [
    colorThemePreview,
    snapshot.config.warnaUtama,
    snapshot.config.warnaSekunder,
    snapshot.config.warnaAksen,
  ]);

  const setActiveMenu = useCallback(
    (menu: MenuId) => {
      if (!canAccessMenu(currentUser, menu)) {
        notify('error', 'Anda tidak memiliki hak akses ke menu tersebut.');
        return;
      }
      setActiveMenuState(menu);
    },
    [currentUser, notify],
  );

  useEffect(() => {
    if (!canAccessMenu(currentUser, activeMenu)) {
      setActiveMenuState('dashboard');
    }
  }, [currentUser, activeMenu]);

  const bootstrapInFlightRef = React.useRef<Promise<void> | null>(null);
  const bgSyncTimerRef = React.useRef<ReturnType<typeof setTimeout> | null>(null);

  const persistOfflineCache = useCallback((data: PintuDatabaseSnapshot) => {
    setTimeout(() => {
      try {
        localStorage.setItem('pintu_offline_cache_v3', JSON.stringify(data));
      } catch {
        // ignore quota/storage errors
      }
    }, 0);
  }, []);

  const applyMutationToSnapshot = useCallback(
    (
      prev: PintuDatabaseSnapshot,
      action: string,
      payload: Record<string, unknown>,
      result: unknown,
    ): PintuDatabaseSnapshot => {
      const nowIso = new Date().toISOString();
      switch (action) {
        case 'register': {
          const usr = normalizeUserAccount(result);
          if (!usr) return prev;
          if (prev.users.some((u) => u.userId === usr.userId)) return prev;
          return { ...prev, users: [...prev.users, usr], lastSyncedAt: nowIso };
        }
        case 'updateProfile': {
          const usr = normalizeUserAccount(result);
          if (!usr) return prev;
          return {
            ...prev,
            users: prev.users.map((u) => (u.userId === usr.userId ? { ...u, ...usr } : u)),
            lastSyncedAt: nowIso,
          };
        }
        case 'manageUser': {
          const mode = String(payload.mode || '');
          if (mode === 'create') {
            const created = normalizeUserAccount(result);
            if (!created) return prev;
            return { ...prev, users: [...prev.users, created], lastSyncedAt: nowIso };
          }
          if (mode === 'update') {
            const targetId = String(payload.userId || '');
            const returned = normalizeUserAccount(result);
            return {
              ...prev,
              users: prev.users.map((u) => {
                if (u.userId !== targetId) return u;
                if (returned) return { ...u, ...returned };
                return {
                  ...u,
                  ...(payload.nama !== undefined ? { nama: String(payload.nama) } : {}),
                  ...(payload.username !== undefined ? { username: String(payload.username) } : {}),
                  ...(payload.email !== undefined ? { email: String(payload.email) } : {}),
                  ...(payload.nip !== undefined ? { nip: String(payload.nip) } : {}),
                  ...(payload.jabatan !== undefined ? { jabatan: String(payload.jabatan) } : {}),
                  ...(payload.unitId !== undefined ? { unitId: String(payload.unitId) } : {}),
                  ...(payload.noWa !== undefined ? { noWa: String(payload.noWa) } : {}),
                  ...(payload.statusAkun !== undefined ? { statusAkun: payload.statusAkun as UserAccount['statusAkun'] } : {}),
                  ...(Array.isArray(payload.roles) ? { roles: payload.roles as UserRole[] } : {}),
                };
              }),
              lastSyncedAt: nowIso,
            };
          }
          if (mode === 'delete') {
            const targetId = String(payload.userId || '');
            return {
              ...prev,
              users: prev.users.filter((u) => u.userId !== targetId),
              lastSyncedAt: nowIso,
            };
          }
          return prev;
        }
        case 'saveRencanaBelanja': {
          if (!result || typeof result !== 'object') return prev;
          const item = result as PintuDatabaseSnapshot['rencanaBelanja'][number];
          return {
            ...prev,
            rencanaBelanja: [item, ...prev.rencanaBelanja.filter((r) => r.rencanaId !== item.rencanaId)],
            lastSyncedAt: nowIso,
          };
        }
        case 'saveRealisasiBelanja': {
          if (!result || typeof result !== 'object') return prev;
          const item = result as PintuDatabaseSnapshot['realisasiBelanja'][number];
          return {
            ...prev,
            realisasiBelanja: [item, ...prev.realisasiBelanja.filter((r) => r.realisasiId !== item.realisasiId)],
            lastSyncedAt: nowIso,
          };
        }
        case 'saveRevisiBelanja': {
          if (!result || typeof result !== 'object') return prev;
          const item = result as NonNullable<PintuDatabaseSnapshot['revisiBelanja']>[number];
          const existing = prev.revisiBelanja || [];
          return {
            ...prev,
            revisiBelanja: [item, ...existing.filter((r) => r.revisiId !== item.revisiId)],
            lastSyncedAt: nowIso,
          };
        }
        case 'deleteRevisiBelanja': {
          const revisiId = String(payload.revisiId || '');
          const existing = prev.revisiBelanja || [];
          return {
            ...prev,
            revisiBelanja: existing.filter((r) => r.revisiId !== revisiId),
            lastSyncedAt: nowIso,
          };
        }
        case 'saveAgenda':
        case 'duplicateAgendaTomorrow': {
          const createdList = Array.isArray(result)
            ? (result as PintuDatabaseSnapshot['agenda'])
            : result && typeof result === 'object'
              ? [result as PintuDatabaseSnapshot['agenda'][number]]
              : [];
          if (createdList.length === 0) return prev;
          const createdIds = new Set(createdList.map((a) => a.agendaId));
          return {
            ...prev,
            agenda: [...createdList, ...prev.agenda.filter((a) => !createdIds.has(a.agendaId))],
            lastSyncedAt: nowIso,
          };
        }
        case 'updateAgendaStatus': {
          const agendaId = String(payload.agendaId || '');
          const updates = (payload.updates || {}) as Partial<AgendaItem>;
          const updated = result && typeof result === 'object' ? (result as AgendaItem) : null;
          return {
            ...prev,
            agenda: prev.agenda.map((a) => (a.agendaId === agendaId ? { ...a, ...updates, ...(updated || {}) } : a)),
            lastSyncedAt: nowIso,
          };
        }
        case 'deleteAgenda': {
          const agendaId = String(payload.agendaId || '');
          return {
            ...prev,
            agenda: prev.agenda.filter((a) => a.agendaId !== agendaId),
            lastSyncedAt: nowIso,
          };
        }
        case 'createLoan': {
          if (!result || typeof result !== 'object') return prev;
          const item = result as PintuDatabaseSnapshot['peminjaman'][number];
          return {
            ...prev,
            peminjaman: [item, ...prev.peminjaman.filter((p) => p.pinjamId !== item.pinjamId)],
            lastSyncedAt: nowIso,
          };
        }
        case 'approveLoan': {
          const pinjamId = String(payload.pinjamId || '');
          const updates = (payload.updates || {}) as Partial<PintuDatabaseSnapshot['peminjaman'][number]>;
          const updated = result && typeof result === 'object' ? (result as PintuDatabaseSnapshot['peminjaman'][number]) : null;
          return {
            ...prev,
            peminjaman: prev.peminjaman.map((p) =>
              p.pinjamId === pinjamId ? { ...p, ...updates, ...(updated || {}) } : p,
            ),
            lastSyncedAt: nowIso,
          };
        }
        case 'savePemeliharaanKendaraan': {
          if (!result || typeof result !== 'object') return prev;
          const item = result as PintuDatabaseSnapshot['pemeliharaanKendaraan'][number];
          const exists = prev.pemeliharaanKendaraan.some((m) => m.maintenanceId === item.maintenanceId);
          const nextMaint = exists
            ? prev.pemeliharaanKendaraan.map((m) => (m.maintenanceId === item.maintenanceId ? item : m))
            : [item, ...prev.pemeliharaanKendaraan];
          const nextStatus = String(payload.statusKendaraan || '');
          const nextVeh =
            nextStatus === 'Tersedia' || nextStatus === 'Digunakan' || nextStatus === 'Perawatan'
              ? prev.kendaraan.map((k) =>
                  k.kendaraanId === String(payload.kendaraanId || '') ? { ...k, status: nextStatus as typeof k.status } : k,
                )
              : prev.kendaraan;
          return { ...prev, pemeliharaanKendaraan: nextMaint, kendaraan: nextVeh, lastSyncedAt: nowIso };
        }
        case 'deletePemeliharaanKendaraan': {
          const maintenanceId = String(payload.maintenanceId || '');
          return {
            ...prev,
            pemeliharaanKendaraan: prev.pemeliharaanKendaraan.filter((m) => m.maintenanceId !== maintenanceId),
            lastSyncedAt: nowIso,
          };
        }
        case 'createAtkRequest': {
          if (!result || typeof result !== 'object') return prev;
          const item = result as PintuDatabaseSnapshot['permintaanAtk'][number];
          const parsedItems =
            Array.isArray(item.items)
              ? item.items
              : Array.isArray(payload.items)
                ? (payload.items as PintuDatabaseSnapshot['permintaanAtk'][number]['items'])
                : [];
          return {
            ...prev,
            permintaanAtk: [{ ...item, items: parsedItems }, ...prev.permintaanAtk],
            lastSyncedAt: nowIso,
          };
        }
        case 'approveAtkRequest': {
          const reqId = String(payload.reqId || '');
          const decision = String(payload.decision || '') as PintuDatabaseSnapshot['permintaanAtk'][number]['status'];
          const targetReq = prev.permintaanAtk.find((r) => r.reqId === reqId);
          let nextAtkMaster = prev.atkMaster;
          if (decision === 'Disetujui' && targetReq && targetReq.status === 'Menunggu') {
            nextAtkMaster = prev.atkMaster.map((m) => {
              const matched = targetReq.items.find((it) => it.atkId === m.atkId);
              return matched ? { ...m, stokSaatIni: Math.max(0, Number(m.stokSaatIni) - Number(matched.jumlah)) } : m;
            });
          }
          return {
            ...prev,
            atkMaster: nextAtkMaster,
            permintaanAtk: prev.permintaanAtk.map((r) =>
              r.reqId === reqId
                ? {
                    ...r,
                    status: decision,
                    ...(payload.catatan !== undefined ? { catatanApprover: String(payload.catatan) } : {}),
                  }
                : r,
            ),
            lastSyncedAt: nowIso,
          };
        }
        case 'createRumdinRequest': {
          if (!result || typeof result !== 'object') return prev;
          const item = result as PintuDatabaseSnapshot['hunianRumdin'][number];
          return { ...prev, hunianRumdin: [item, ...prev.hunianRumdin], lastSyncedAt: nowIso };
        }
        case 'approveRumdin': {
          const hunianId = String(payload.hunianId || '');
          const decision = String(payload.decision || '') as PintuDatabaseSnapshot['hunianRumdin'][number]['status'];
          return {
            ...prev,
            hunianRumdin: prev.hunianRumdin.map((h) =>
              h.hunianId === hunianId
                ? {
                    ...h,
                    status: decision,
                    ...(payload.catatan !== undefined ? { catatanApprover: String(payload.catatan) } : {}),
                  }
                : h,
            ),
            lastSyncedAt: nowIso,
          };
        }
        case 'createKetidakhadiran': {
          if (!result || typeof result !== 'object') return prev;
          const item = result as PintuDatabaseSnapshot['ketidakhadiran'][number];
          return { ...prev, ketidakhadiran: [item, ...prev.ketidakhadiran], lastSyncedAt: nowIso };
        }
        case 'createPlh': {
          if (!result || typeof result !== 'object') return prev;
          const item = result as PintuDatabaseSnapshot['penunjukanPlh'][number];
          return { ...prev, penunjukanPlh: [item, ...prev.penunjukanPlh], lastSyncedAt: nowIso };
        }
        case 'createLembur': {
          if (!result || typeof result !== 'object') return prev;
          const item = result as PintuDatabaseSnapshot['pengajuanLembur'][number];
          return { ...prev, pengajuanLembur: [item, ...prev.pengajuanLembur], lastSyncedAt: nowIso };
        }
        case 'confirmLembur': {
          const lemburId = String(payload.lemburId || '');
          const updated = result && typeof result === 'object' ? (result as PintuDatabaseSnapshot['pengajuanLembur'][number]) : null;
          return {
            ...prev,
            pengajuanLembur: prev.pengajuanLembur.map((l) =>
              l.lemburId === lemburId ? { ...l, status: 'Terkonfirmasi', ...(updated || {}) } : l,
            ),
            lastSyncedAt: nowIso,
          };
        }
        case 'saveMasterRecord': {
          const collection = String(payload.collection || '') as keyof Pick<
            PintuDatabaseSnapshot,
            'unitKerja' | 'kategoriKegiatan' | 'ruangan' | 'kendaraan' | 'peralatan' | 'drivers' | 'atkMaster' | 'rumahDinas'
          >;
          const currentList = prev[collection];
          if (!Array.isArray(currentList)) return prev;
          if (Array.isArray(result)) {
            return { ...prev, [collection]: result, lastSyncedAt: nowIso };
          }
          const op = String(payload.op || '');
          const idField = String(payload.idField || '');
          const record = (payload.record || {}) as Record<string, unknown>;
          const list = currentList as unknown as Array<Record<string, unknown>>;
          if (op === 'add') {
            return { ...prev, [collection]: [...list, record], lastSyncedAt: nowIso };
          }
          if (op === 'update') {
            const idVal = String(payload.idValue || '');
            return {
              ...prev,
              [collection]: list.map((it) => (String(it[idField]) === idVal ? { ...it, ...record } : it)),
              lastSyncedAt: nowIso,
            };
          }
          if (op === 'delete') {
            const idVal = String(payload.idValue || '');
            return {
              ...prev,
              [collection]: list.filter((it) => String(it[idField]) !== idVal),
              lastSyncedAt: nowIso,
            };
          }
          return prev;
        }
        case 'updateConfig': {
          const nextCfg =
            result && typeof result === 'object'
              ? { ...prev.config, ...(result as Partial<PintuDatabaseSnapshot['config']>) }
              : { ...prev.config, ...(payload as Partial<PintuDatabaseSnapshot['config']>) };
          return { ...prev, config: nextCfg, lastSyncedAt: nowIso };
        }
        case 'markNotificationsRead': {
          if (!currentUser) return prev;
          const notifIds = Array.isArray(payload.notifIds) ? (payload.notifIds as string[]) : [];
          return {
            ...prev,
            notifications: prev.notifications.map((n) => {
              if (notifIds.length > 0 && !notifIds.includes(n.notifId)) return n;
              if (n.isReadBy.includes(currentUser.userId)) return n;
              return { ...n, isReadBy: [...n.isReadBy, currentUser.userId] };
            }),
          };
        }
        default:
          return prev;
      }
    },
    [currentUser],
  );

  const refreshData = useCallback(
    async (silent = false) => {
      if (bootstrapInFlightRef.current) {
        return bootstrapInFlightRef.current;
      }
      if (!silent) setIsSyncing(true);

      const run = (async () => {
        try {
          const activeToken = token || localStorage.getItem(STORAGE_TOKEN_KEY);
          const rawData = await callPintuApi<PintuDatabaseSnapshot>('bootstrap', {}, activeToken);
          const data = normalizeSnapshot(rawData);
          let resolvedUser = currentUser;
          if (activeToken && data.sessionValid === false) {
            localStorage.removeItem(STORAGE_TOKEN_KEY);
            localStorage.removeItem(STORAGE_USER_KEY);
            localStorage.removeItem('pintu_offline_cache_v3');
            setToken(null);
            setCurrentUser(null);
            setActiveMenuState('dashboard');
            setAuthModalMode('login');
            resolvedUser = null;
            notify('info', 'Sesi login Anda telah berakhir atau tidak valid di server. Silakan login kembali.');
          } else if (activeToken && data.sessionValid === true && data.sessionUser) {
            setCurrentUser(data.sessionUser);
            localStorage.setItem(STORAGE_USER_KEY, JSON.stringify(data.sessionUser));
            resolvedUser = data.sessionUser;
          } else if (!activeToken) {
            resolvedUser = null;
          }
          const finalSnapshot = isSekelikGuest(resolvedUser) ? sanitizeSnapshotForSekelik(data) : data;
          setSnapshot(finalSnapshot);
          persistOfflineCache(finalSnapshot);
          try {
            if (data.config?.warnaUtama && data.config?.warnaAksen) {
              localStorage.setItem(
                STORAGE_COLOR_THEME_KEY,
                JSON.stringify({
                  warnaUtama: data.config.warnaUtama,
                  warnaSekunder: data.config.warnaSekunder,
                  warnaAksen: data.config.warnaAksen,
                  temaWarna: data.config.temaWarna,
                }),
              );
              setColorThemePreviewState(null);
            }
          } catch {
            // ignore quota/storage errors
          }
        } catch (err) {
          try {
            const cached = localStorage.getItem('pintu_offline_cache_v3');
            if (cached) {
              const parsed = normalizeSnapshot(JSON.parse(cached));
              setSnapshot(isSekelikGuest(currentUser) ? sanitizeSnapshotForSekelik(parsed) : parsed);
            }
          } catch {
            // ignore
          }
          if (!silent) {
            notify('error', err instanceof Error ? err.message : 'Gagal menyinkronkan data.');
          }
        } finally {
          setIsLoading(false);
          setIsSyncing(false);
          bootstrapInFlightRef.current = null;
        }
      })();

      bootstrapInFlightRef.current = run;
      return run;
    },
    [token, notify, persistOfflineCache],
  );

  const scheduleBackgroundRefresh = useCallback(
    (delayMs = 1500) => {
      if (bgSyncTimerRef.current) {
        clearTimeout(bgSyncTimerRef.current);
      }
      bgSyncTimerRef.current = setTimeout(() => {
        bgSyncTimerRef.current = null;
        void refreshData(true);
      }, delayMs);
    },
    [refreshData],
  );

  useEffect(() => {
    refreshData(true);
  }, [refreshData]);

  useEffect(() => {
    return () => {
      if (bgSyncTimerRef.current) {
        clearTimeout(bgSyncTimerRef.current);
      }
    };
  }, []);

  // Sinkronisasi database otomatis setiap 5 menit (300.000 ms)
  useEffect(() => {
    const interval = setInterval(() => {
      refreshData(true);
    }, 5 * 60 * 1000);
    return () => clearInterval(interval);
  }, [refreshData]);

  const performAction = useCallback(
    async <T = unknown>(action: string, payload: Record<string, unknown> = {}, forceLocal = false): Promise<T> => {
      const activeToken = token || localStorage.getItem(STORAGE_TOKEN_KEY);
      const effectivePayload = (() => {
        if (action !== 'saveMasterRecord') return payload;
        const collection = String(payload.collection || '');
        const target = MASTER_COLLECTION_TARGETS[collection];
        if (!target) return payload;
        return {
          ...payload,
          dbKey: payload.dbKey || target.dbKey,
          sheetName: payload.sheetName || target.sheetName,
        };
      })();
      try {
        const result = await callPintuApi<T>(action, effectivePayload, activeToken, forceLocal);

        setSnapshot((prev) => {
          const next = applyMutationToSnapshot(prev, action, effectivePayload, result);
          if (next !== prev) {
            persistOfflineCache(next);
          }
          return next;
        });

        if (action === 'updateProfile') {
          const updatedUsr = normalizeUserAccount(result);
          if (updatedUsr) {
            setCurrentUser(updatedUsr);
            try {
              localStorage.setItem(STORAGE_USER_KEY, JSON.stringify(updatedUsr));
            } catch {
              // ignore
            }
          }
        } else if (action === 'manageUser' && String(payload.mode || '') === 'update' && currentUser?.userId === String(payload.userId || '')) {
          const updatedSelf = normalizeUserAccount(result);
          if (updatedSelf) {
            setCurrentUser(updatedSelf);
            try {
              localStorage.setItem(STORAGE_USER_KEY, JSON.stringify(updatedSelf));
            } catch {
              // ignore
            }
          }
        }

        const noBgRefreshActions = new Set([
          'register',
          'requestReset',
          'confirmReset',
          'changePassword',
          'markNotificationsRead',
          'ping',
          'getUserRoles',
        ]);
        if (!noBgRefreshActions.has(action)) {
          const immediateSync =
            action === 'importPokBelanja' ||
            (action === 'updateConfig' &&
              (payload.modeKoneksi !== undefined || payload.gasWebAppUrl !== undefined));
          scheduleBackgroundRefresh(immediateSync ? 120 : 1500);
        }

        return result;
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        if (
          msg.includes('Silakan login terlebih dahulu') ||
          msg.includes('Sesi tidak valid') ||
          msg.includes('kedaluwarsa')
        ) {
          setToken(null);
          setCurrentUser(null);
          localStorage.removeItem(STORAGE_TOKEN_KEY);
          localStorage.removeItem(STORAGE_USER_KEY);
          setAuthModalMode('login');
          if (activeToken) {
            throw new Error('Sesi login Anda telah berakhir atau tidak valid di server. Silakan login kembali.');
          }
        }
        throw err;
      }
    },
    [token, currentUser?.userId, applyMutationToSnapshot, persistOfflineCache, scheduleBackgroundRefresh],
  );

  const loginUser = useCallback(
    async (username: string, password: string, role?: UserRole) => {
      const res = await callPintuApi<{ token: string; user: UserAccount }>('login', {
        username,
        password,
        role: role || undefined,
      });
      const normalizedUser = normalizeUserAccount(res.user);
      if (!normalizedUser) {
        throw new Error('Data akun pengguna tidak valid.');
      }
      setToken(res.token);
      setCurrentUser(normalizedUser);
      localStorage.setItem(STORAGE_TOKEN_KEY, res.token);
      localStorage.setItem(STORAGE_USER_KEY, JSON.stringify(normalizedUser));
      setAuthModalMode(null);
      notify('success', `Selamat datang, ${normalizedUser.nama} (${normalizedUser.roles.join(', ')})`);
    },
    [notify],
  );

  const switchUserRole = useCallback(
    async (role: UserRole) => {
      const activeToken = token || localStorage.getItem(STORAGE_TOKEN_KEY);
      if (!activeToken) {
        throw new Error('Silakan login terlebih dahulu.');
      }
      const res = await callPintuApi<{ token: string; user: UserAccount }>(
        'switchRole',
        { role },
        activeToken,
      );
      const normalizedUser = normalizeUserAccount(res.user);
      if (!normalizedUser) {
        throw new Error('Data peran pengguna tidak valid.');
      }
      localStorage.setItem(STORAGE_TOKEN_KEY, res.token);
      localStorage.setItem(STORAGE_USER_KEY, JSON.stringify(normalizedUser));
      setToken(res.token);
      setCurrentUser(normalizedUser);
      setActiveMenuState((prevMenu) => (canAccessMenu(normalizedUser, prevMenu) ? prevMenu : 'dashboard'));
      notify('success', `Peran aktif beralih ke ${normalizedUser.roles.join(', ')}.`);
    },
    [token, notify],
  );

  const logoutUser = useCallback(() => {
    setToken(null);
    setCurrentUser(null);
    localStorage.removeItem(STORAGE_TOKEN_KEY);
    localStorage.removeItem(STORAGE_USER_KEY);
    localStorage.removeItem('pintu_offline_cache_v3');
    setSnapshot((prev) => sanitizeSnapshotForSekelik(prev));
    setActiveMenuState('dashboard');
    setAuthModalMode(null);
    notify('info', 'Anda telah keluar. Kembali ke mode tamu Sekelik.');
    callPintuApi<PintuDatabaseSnapshot>('bootstrap', {}, null)
      .then((snap) => setSnapshot(sanitizeSnapshotForSekelik(normalizeSnapshot(snap))))
      .catch(() => {});
  }, [notify]);

  return (
    <PintuContext.Provider
      value={{
        snapshot,
        currentUser,
        token,
        isLoading,
        isSyncing,
        activeMenu,
        setActiveMenu,
        pengaturanSubmenu,
        setPengaturanSubmenu,
        themeMode,
        setThemeMode,
        resolvedTheme,
        systemPrefersDark,
        isDark,
        toggleTheme,
        colorThemePreview,
        setColorThemePreview,
        searchQuery,
        setSearchQuery,
        selectedAgendaDetail,
        setSelectedAgendaDetail,
        editingAgenda,
        setEditingAgenda,
        authModalMode,
        setAuthModalMode,
        refreshData,
        performAction,
        loginUser,
        switchUserRole,
        logoutUser,
        notify,
        toasts,
        dismissToast,
      }}
    >
      {children}
    </PintuContext.Provider>
  );
};

export function usePintu(): PintuContextValue {
  const ctx = useContext(PintuContext);
  if (!ctx) throw new Error('usePintu must be used inside PintuProvider');
  return ctx;
}

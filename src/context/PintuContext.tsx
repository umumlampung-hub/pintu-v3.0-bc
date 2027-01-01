import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { createDemoSandboxSnapshot, createDemoUserForRole } from '../data/demoSandboxSeed';
import { createKanwilSeedData } from '../data/kanwilSeed';
import { callPintuApi } from '../services/pintuApi';
import {
  signInWithGooglePopup,
  signOutFirebaseQuietly,
  type GoogleSignInPopupResult,
} from '../services/firebaseAuth';
import type {
  AgendaItem,
  HelpdeskSarprasTicket,
  KinerjaDokumenBagian,
  KinerjaLinkKategori,
  KinerjaPegawaiSubkategori,
  KinerjaSharepointLink,
  KinerjaSubmenuKey,
  MenuId,
  PengaturanSubmenuId,
  PengumumanItem,
  PintuDatabaseSnapshot,
  PortalAppColorKey,
  PortalAppIconKey,
  PortalAppKategori,
  PortalAppLink,
  SipLaptopRecord,
  SipLaptopStatus,
  ThemeMode,
  UserAccount,
  UserRole,
} from '../types/pintu';
import { addDaysIso, formatJamWib, getTodayWib } from '../utils/formatters';
import {
  isNotificationAudioReady,
  isPushSoundEnabled,
  playNotificationChime,
  primeNotificationAudioSync,
  syncSwSoundPreference,
} from '../utils/notificationSound';
import { normalizePengumumanKategori } from '../utils/pengumuman';
import { sanitizeNkoRecords } from '../utils/nkoExcel';
import { sanitizeMtlDamsRecords } from '../utils/mtlDamsExcel';
import { sanitizePrestasiUnitRecords } from '../utils/prestasiUnit';
import { sanitizeMtlDkroRecords } from '../utils/mtlDkroExcel';
import {
  sanitizeGoogleAlertsRssFeeds,
  sanitizeKontenRencanaRecords,
  sanitizeMediaBeritaRecords,
  sanitizeMediaAiNarrativesMap,
  sanitizeMediaRssAutoSyncConfig,
} from '../utils/mediaAnalysis';
import {
  getCurrentPushEndpoint,
  getCurrentPushPayloadIfSubscribed,
  syncActivePushSubscriptionWithRetry,
} from '../utils/pushNotifications';
import {
  canAccessMenu,
  getEffectiveRoles,
  isNotificationVisibleForActiveRole,
  isSekelikGuest,
  normalizeUserRole,
  normalizeUserRoles,
} from '../utils/rbac';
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

export interface PeminjamanFormPrefill {
  jenisAset: 'Kendaraan' | 'Peralatan';
  asetId?: string;
  tanggalMulai?: string;
  tanggalSelesai?: string;
  jamMulai?: string;
  jamSelesai?: string;
  tujuan?: string;
  keperluan?: string;
  openForm?: boolean;
}

interface PintuContextValue {
  snapshot: PintuDatabaseSnapshot;
  currentUser: UserAccount | null;
  token: string | null;
  isLoading: boolean;
  isSyncing: boolean;
  syncError: string | null;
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
  peminjamanPrefill: PeminjamanFormPrefill | null;
  setPeminjamanPrefill: (prefill: PeminjamanFormPrefill | null) => void;
  pendingFocusRecordId: string;
  setPendingFocusRecordId: (recordId: string) => void;
  clearPendingFocusRecordId: () => void;
  authModalMode: 'login' | 'register' | 'forgot' | 'profile' | null;
  setAuthModalMode: (mode: 'login' | 'register' | 'forgot' | 'profile' | null) => void;
  refreshData: (silent?: boolean) => Promise<void>;
  performAction: <T = unknown>(action: string, payload?: Record<string, unknown>, forceLocal?: boolean) => Promise<T>;
  loginUser: (username: string, password: string, role?: UserRole) => Promise<LoginStepResult>;
  loginWithGoogle: (options?: {
    signal?: AbortSignal;
    onStage?: (stage: 'popup' | 'verify') => void;
    preAuthResult?: GoogleSignInPopupResult;
  }) => Promise<GoogleLoginStepResult>;
  completeRoleLogin: (roleSelectionToken: string, role: UserRole) => Promise<void>;
  claimInitialAdmin: (password: string, username?: string) => Promise<void>;
  switchUserRole: (role: UserRole) => Promise<void>;
  logoutUser: () => void;
  notify: (type: ToastMessage['type'], text: string) => void;
  toasts: ToastMessage[];
  dismissToast: (id: string) => void;
  pushSyncStatus: 'idle' | 'syncing' | 'synced' | 'error';
  pushSyncError: string;
  retryPushSync: () => Promise<boolean>;
  isDemoMode: boolean;
  demoTourOpen: boolean;
  setDemoTourOpen: (open: boolean) => void;
  startDemoMode: (initialRole?: UserRole, openTour?: boolean) => void;
  switchDemoRole: (role: UserRole, targetMenu?: MenuId) => void;
  resetDemoData: () => void;
  exitDemoMode: () => void;
}

export type LoginStepResult =
  | { requiresRoleSelection: false }
  | {
      requiresRoleSelection: true;
      roleSelectionToken: string;
      availableRoles: UserRole[];
      userPreview: {
        nama: string;
        username: string;
        unitId: string;
        avatarUrl?: string;
      };
    };

export type GoogleLoginStepResult =
  | { status: 'logged_in' }
  | {
      status: 'role_selection';
      roleSelectionToken: string;
      availableRoles: UserRole[];
      userPreview: {
        nama: string;
        username: string;
        unitId: string;
        avatarUrl?: string;
      };
    }
  | {
      status: 'needs_registration';
      idToken: string;
      email: string;
      nama: string;
      avatarUrl: string;
    };

const PintuContext = createContext<PintuContextValue | null>(null);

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
  const roles = normalizeUserRoles(candidate.roles, ['Pegawai']);
  const availableRoles = Array.isArray(candidate.availableRoles)
    ? normalizeUserRoles(candidate.availableRoles, roles)
    : roles;
  const {
    approvalEmailSent: _approvalEmailSent,
    approvalEmailError: _approvalEmailError,
    approvalEmailRecipient: _approvalEmailRecipient,
    approvalEmailSkippedReason: _approvalEmailSkippedReason,
    ...cleanCandidate
  } = candidate as Partial<UserAccount> & Record<string, unknown>;
  const rawJenis = cleanCandidate.jenisKepegawaian;
  const nipDigits = String(cleanCandidate.nip || '').trim().replace(/^'+/, '').replace(/[\s.\-/]/g, '');
  const jenisKepegawaian: UserAccount['jenisKepegawaian'] =
    rawJenis === 'Non-ASN / Honorer' || rawJenis === 'ASN'
      ? rawJenis
      : /^\d{15,24}$/.test(nipDigits)
        ? 'ASN'
        : 'Non-ASN / Honorer';
  const toStr = (val: unknown): string => (val === undefined || val === null ? '' : String(val));
  const rawNoWa = cleanCandidate.noWa;
  return {
    ...(cleanCandidate as UserAccount),
    userId: toStr(cleanCandidate.userId),
    username: toStr(cleanCandidate.username),
    email: toStr(cleanCandidate.email),
    nama: toStr(cleanCandidate.nama),
    nip: toStr(cleanCandidate.nip) || '-',
    jabatan: toStr(cleanCandidate.jabatan),
    unitId: toStr(cleanCandidate.unitId),
    avatarUrl: toStr(cleanCandidate.avatarUrl) || undefined,
    noWa: rawNoWa === undefined || rawNoWa === null || toStr(rawNoWa).trim() === '' ? undefined : toStr(rawNoWa),
    jenisKepegawaian,
    roles,
    availableRoles,
  };
}

function normalizeSipLaptopItem(raw: Partial<SipLaptopRecord> | null | undefined): SipLaptopRecord {
  const item = raw && typeof raw === 'object' ? raw : {};
  const str = (val: unknown): string => (val === undefined || val === null ? '' : String(val));
  const rawStatus = str(item.status).trim();
  const status: SipLaptopStatus =
    rawStatus === 'Dikembalikan' || rawStatus === 'Berakhir' ? rawStatus : 'Aktif';
  return {
    sipId: str(item.sipId),
    alatId: str(item.alatId),
    kodeAset: str(item.kodeAset),
    namaLaptop: str(item.namaLaptop),
    spesifikasiAtauSn: str(item.spesifikasiAtauSn),
    peminjamId: str(item.peminjamId),
    namaPeminjam: str(item.namaPeminjam),
    nipPeminjam: str(item.nipPeminjam).trim() || '-',
    jabatanPeminjam: str(item.jabatanPeminjam),
    unitId: str(item.unitId).trim() || 'UNIT-UMUM',
    nomorSip: str(item.nomorSip),
    tanggalMulai: str(item.tanggalMulai),
    tanggalBerakhir: str(item.tanggalBerakhir),
    tanggalKembali: str(item.tanggalKembali),
    keperluan: str(item.keperluan),
    kondisiPinjam: item.kondisiPinjam === 'Perbaikan' ? 'Perbaikan' : 'Baik',
    kondisiKembali: str(item.kondisiKembali),
    status,
    namaDokumenSip: str(item.namaDokumenSip),
    docDataUrlSip: str(item.docDataUrlSip) || undefined,
    docDriveIdSip: str(item.docDriveIdSip),
    catatan: str(item.catatan),
    dicatatOleh: str(item.dicatatOleh),
    createdAt: str(item.createdAt),
    updatedAt: str(item.updatedAt),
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
    targetRoles: Array.isArray(n?.targetRoles) ? n.targetRoles.map((r) => normalizeUserRole(r)) : [],
    isReadBy: Array.isArray(n?.isReadBy) ? n.isReadBy : [],
  }));

  const cleanTime = (raw: unknown): string => {
    const str = String(raw || '').trim();
    if (!str) return '';
    const formatted = formatJamWib(str);
    return formatted === '--:--' ? '' : formatted;
  };

  const validPortalCategories: PortalAppKategori[] = [
    'Persuratan & Tata Usaha',
    'Keuangan & Anggaran',
    'Kepegawaian & Kinerja',
    'Layanan Internal',
    'Aplikasi Lainnya',
  ];

  const sanitizePortalApps = (list: unknown): PortalAppLink[] => {
    if (!Array.isArray(list)) return [];
    const result: PortalAppLink[] = [];
    for (const rawItem of list) {
      if (!rawItem || typeof rawItem !== 'object') continue;
      const item = rawItem as Partial<PortalAppLink>;
      const nama = String(item.nama || '').trim();
      const rawUrl = String(item.url || '').trim();
      if (!nama || !rawUrl) continue;
      let safeUrl = '';
      try {
        const parsed = new URL(rawUrl);
        if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
          safeUrl = parsed.toString();
        }
      } catch {
        safeUrl = '';
      }
      if (!safeUrl) continue;
      const katRaw = String(item.kategori || '').trim() as PortalAppKategori;
      const validIcons: PortalAppIconKey[] = [
        'auto',
        'file-text',
        'landmark',
        'users',
        'layers',
        'globe',
        'book-open',
        'shield-check',
        'briefcase',
        'wrench',
        'bar-chart',
      ];
      const validColors: PortalAppColorKey[] = [
        'auto',
        'blue',
        'emerald',
        'amber',
        'indigo',
        'teal',
        'rose',
        'slate',
      ];
      const iconRaw = String(item.ikon || 'auto').trim() as PortalAppIconKey;
      const colorRaw = String(item.warna || 'auto').trim() as PortalAppColorKey;
      result.push({
        id: String(item.id || `APP-${result.length + 1}`).trim(),
        nama,
        deskripsi: String(item.deskripsi || '').trim(),
        url: safeUrl,
        kategori: validPortalCategories.includes(katRaw) ? katRaw : 'Layanan Internal',
        ikon: validIcons.includes(iconRaw) ? iconRaw : 'auto',
        warna: validColors.includes(colorRaw) ? colorRaw : 'auto',
        tampilUntukTamu: Boolean(item.tampilUntukTamu),
        aktif: item.aktif !== false,
      });
    }
    return result;
  };

  const validKinerjaSubmenus: KinerjaSubmenuKey[] = [
    'dokumen-kinerja',
    'laporan',
    'mtl-dams',
    'mtl-dkro',
    'prestasi-unit',
  ];

  const validKinerjaCategories: KinerjaLinkKategori[] = [
    'Eviden IKU',
    'SKP & e-Kinerja',
    'Perjanjian Kinerja',
    'Laporan Kinerja',
    'Dialog Kinerja',
    'MTL DAMS',
    'MTL DKRO',
    'Prestasi Unit',
    'Referensi & Template',
    'Lainnya',
  ];

  const validPegawaiSubkategori: KinerjaPegawaiSubkategori[] = [
    'Manual IKU/IKI Utama',
    'Katalog dan Manual IKI Tambahan',
    'SKP',
    'HEK/DEK',
    'Laporan Capaian Kinerja',
    'Individual Performance Report',
  ];

  const sanitizeKinerjaLinks = (list: unknown): KinerjaSharepointLink[] => {
    if (!Array.isArray(list)) return [];
    const validIcons: PortalAppIconKey[] = [
      'auto',
      'file-text',
      'landmark',
      'users',
      'layers',
      'globe',
      'book-open',
      'shield-check',
      'briefcase',
      'wrench',
      'bar-chart',
    ];
    const validColors: PortalAppColorKey[] = [
      'auto',
      'blue',
      'emerald',
      'amber',
      'indigo',
      'teal',
      'rose',
      'slate',
    ];
    const result: KinerjaSharepointLink[] = [];
    for (const rawItem of list) {
      if (!rawItem || typeof rawItem !== 'object') continue;
      const item = rawItem as Partial<KinerjaSharepointLink>;
      const nama = String(item.nama || '').trim();
      const rawUrl = String(item.url || '').trim();
      if (!nama || !rawUrl) continue;
      let safeUrl = '';
      try {
        const parsed = new URL(rawUrl);
        if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
          safeUrl = parsed.toString();
        }
      } catch {
        safeUrl = '';
      }
      if (!safeUrl) continue;
      const katRaw = String(item.kategori || '').trim() as KinerjaLinkKategori;
      const resolvedKategori = validKinerjaCategories.includes(katRaw) ? katRaw : 'Eviden IKU';
      const subRaw = String(item.submenu || '').trim() as KinerjaSubmenuKey;
      const resolvedSubmenu: KinerjaSubmenuKey = validKinerjaSubmenus.includes(subRaw)
        ? subRaw
        : 'dokumen-kinerja';
      const bagRaw = String(item.bagian || '').trim() as KinerjaDokumenBagian;
      const resolvedBagian: KinerjaDokumenBagian | undefined =
        resolvedSubmenu === 'dokumen-kinerja'
          ? bagRaw === 'organisasi' || bagRaw === 'pegawai'
            ? bagRaw
            : resolvedKategori === 'SKP & e-Kinerja'
              ? 'pegawai'
              : 'organisasi'
          : undefined;
      const subkatRaw = String(item.subkategori || '').trim() as KinerjaPegawaiSubkategori;
      const resolvedSubkategori: KinerjaPegawaiSubkategori | undefined =
        resolvedSubmenu === 'dokumen-kinerja' && resolvedBagian === 'pegawai'
          ? validPegawaiSubkategori.includes(subkatRaw)
            ? subkatRaw
            : resolvedKategori === 'Dialog Kinerja'
              ? 'HEK/DEK'
              : resolvedKategori === 'Laporan Kinerja'
                ? 'Laporan Capaian Kinerja'
                : 'SKP'
          : undefined;
      const rawCover = String(item.coverUrl || '').trim();
      let safeCover: string | undefined;
      if (rawCover) {
        if (
          rawCover.startsWith('data:image/') ||
          rawCover.startsWith('drive:') ||
          rawCover.startsWith('/')
        ) {
          safeCover = rawCover;
        } else {
          try {
            const parsedCover = new URL(rawCover);
            if (parsedCover.protocol === 'http:' || parsedCover.protocol === 'https:') {
              safeCover = parsedCover.toString();
            }
          } catch {
            safeCover = undefined;
          }
        }
      }
      const periodeVal = String(item.periode || '').trim().slice(0, 60);
      const iconRaw = String(item.ikon || 'auto').trim() as PortalAppIconKey;
      const colorRaw = String(item.warna || 'auto').trim() as PortalAppColorKey;
      result.push({
        id: String(item.id || `KNR-${result.length + 1}`).trim(),
        nama,
        deskripsi: String(item.deskripsi || '').trim(),
        url: safeUrl,
        submenu: resolvedSubmenu,
        ...(resolvedBagian ? { bagian: resolvedBagian } : {}),
        ...(resolvedSubkategori ? { subkategori: resolvedSubkategori } : {}),
        ...(safeCover ? { coverUrl: safeCover } : {}),
        ...(periodeVal ? { periode: periodeVal } : {}),
        kategori: resolvedKategori,
        ikon: validIcons.includes(iconRaw) ? iconRaw : 'auto',
        warna: validColors.includes(colorRaw) ? colorRaw : 'auto',
        aktif: item.aktif !== false,
      });
    }
    return result;
  };

  const sanitizePengumumanList = (list: unknown): PengumumanItem[] => {
    if (!Array.isArray(list)) return [];
    const toBool = (v: unknown, def: boolean): boolean => {
      if (v === undefined || v === null || v === '') return def;
      if (typeof v === 'boolean') return v;
      const s = String(v).trim().toUpperCase();
      if (s === 'TRUE' || s === '1' || s === 'YA') return true;
      if (s === 'FALSE' || s === '0' || s === 'TIDAK') return false;
      return def;
    };
    const res: PengumumanItem[] = [];
    for (const rawItem of list) {
      if (!rawItem || typeof rawItem !== 'object') continue;
      const p = rawItem as Partial<PengumumanItem>;
      const judul = String(p.judul || '').trim();
      const isi = String(p.isi || '').trim();
      if (!judul || !isi) continue;
      const katNormalized = normalizePengumumanKategori(p.kategori);
      let safeLink: string | undefined;
      const rawLink = String(p.tautanLampiran || '').trim();
      if (rawLink) {
        try {
          const parsed = new URL(rawLink);
          if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
            safeLink = parsed.toString();
          }
        } catch {
          safeLink = undefined;
        }
      }
      res.push({
        pengumumanId: String(p.pengumumanId || `PNG-${res.length + 1}`).trim(),
        judul,
        isi,
        kategori: katNormalized,
        tanggalMulai: String(p.tanggalMulai || '').trim().slice(0, 10) || getTodayWib(),
        tanggalSelesai: String(p.tanggalSelesai || '').trim().slice(0, 10) || undefined,
        disematkan: toBool(p.disematkan, false),
        tautanLampiran: safeLink,
        labelLampiran: String(p.labelLampiran || '').trim() || undefined,
        aktif: toBool(p.aktif, true),
        kirimNotifikasi: toBool(p.kirimNotifikasi, true),
        dibuatOlehId: String(p.dibuatOlehId || '').trim(),
        dibuatOlehNama: String(p.dibuatOlehNama || 'Pengelola').trim(),
        dibuatOlehRole: String(p.dibuatOlehRole || '').trim() || undefined,
        unitId: String(p.unitId || '').trim() || undefined,
        createdAt: String(p.createdAt || '').trim(),
        updatedAt: String(p.updatedAt || '').trim(),
      });
    }
    return res;
  };

  return {
    ...seed,
    ...data,
    config: {
      ...seed.config,
      ...rawConfig,
      waContacts: Array.isArray(rawConfig.waContacts)
        ? rawConfig.waContacts.map((w) => ({
            ...w,
            peran: 'Pelaksana TURT' as const,
          }))
        : [],
      portalAplikasi: sanitizePortalApps(rawConfig.portalAplikasi),
      kinerjaLinks: sanitizeKinerjaLinks(rawConfig.kinerjaLinks),
      nkoRecords: sanitizeNkoRecords(rawConfig.nkoRecords),
      mtlDamsRecords: sanitizeMtlDamsRecords(rawConfig.mtlDamsRecords),
      mtlDkroRecords: sanitizeMtlDkroRecords(rawConfig.mtlDkroRecords),
      prestasiUnitRecords: sanitizePrestasiUnitRecords(rawConfig.prestasiUnitRecords),
      mediaBeritaRecords: sanitizeMediaBeritaRecords(rawConfig.mediaBeritaRecords),
      kontenRencanaRecords: sanitizeKontenRencanaRecords(rawConfig.kontenRencanaRecords),
      googleAlertsRssFeeds: sanitizeGoogleAlertsRssFeeds(rawConfig.googleAlertsRssFeeds),
      mediaRssAutoSync: sanitizeMediaRssAutoSyncConfig(rawConfig.mediaRssAutoSync),
      mediaAiNarratives: sanitizeMediaAiNarrativesMap(rawConfig.mediaAiNarratives),
      defaultPaguByYear:
        rawConfig.defaultPaguByYear && typeof rawConfig.defaultPaguByYear === 'object'
          ? rawConfig.defaultPaguByYear
          : {},
    },
    unitKerja: Array.isArray(data.unitKerja) && data.unitKerja.length > 0 ? data.unitKerja : seed.unitKerja,
    kategoriKegiatan: arr(data.kategoriKegiatan),
    ruangan: arr(data.ruangan),
    kendaraan: arr(data.kendaraan),
    peralatan: arr(data.peralatan),
    drivers: arr(data.drivers),
    agenda: arr<PintuDatabaseSnapshot['agenda'][number]>(data.agenda).map((item) => ({
      ...item,
      jamMulai: cleanTime(item.jamMulai),
      jamSelesai: cleanTime(item.jamSelesai),
    })),
    peminjaman: arr<PintuDatabaseSnapshot['peminjaman'][number]>(data.peminjaman).map((item) => {
      const rawPerlu = (item as unknown as Record<string, unknown>).perluSupir;
      const perluSupirVal =
        item.jenisAset === 'Kendaraan'
          ? !(
              rawPerlu === false ||
              String(rawPerlu || '').trim().toUpperCase() === 'FALSE' ||
              String(rawPerlu || '').trim() === '0' ||
              String(rawPerlu || '').trim().toUpperCase() === 'TIDAK'
            )
          : undefined;
      return {
        ...item,
        jamMulai: cleanTime(item.jamMulai),
        jamSelesai: cleanTime(item.jamSelesai),
        ...(item.jenisAset === 'Kendaraan' ? { perluSupir: perluSupirVal } : {}),
      };
    }),
    pemeliharaanKendaraan: arr(data.pemeliharaanKendaraan),
    sipLaptop: arr<SipLaptopRecord>(data.sipLaptop).map(normalizeSipLaptopItem),
    atkMaster: arr(data.atkMaster),
    permintaanAtk: arr(data.permintaanAtk),
    rencanaBelanja: arr(data.rencanaBelanja),
    paguBelanja: arr(data.paguBelanja),
    revisiBelanja: arr(data.revisiBelanja),
    paguDokumen: arr(data.paguDokumen),
    realisasiBelanja: arr(data.realisasiBelanja),
    ketidakhadiran: arr(data.ketidakhadiran),
    penunjukanPlh: arr(data.penunjukanPlh),
    pengajuanLembur: arr<PintuDatabaseSnapshot['pengajuanLembur'][number]>(data.pengajuanLembur).map((item) => ({
      ...item,
      jamMulai: cleanTime(item.jamMulai),
      jamSelesai: cleanTime(item.jamSelesai),
    })),
    dataPegawai: arr(data.dataPegawai),
    rumahDinas: arr(data.rumahDinas),
    hunianRumdin: arr(data.hunianRumdin),
    helpdeskSarpras: arr<HelpdeskSarprasTicket>(data.helpdeskSarpras),
    pengumuman: sanitizePengumumanList(data.pengumuman),
    users: arr<UserAccount>(data.users).map((u) => {
      const normalized = normalizeUserAccount(u);
      const roles = normalizeUserRoles(u?.roles, ['Pegawai']);
      return {
        ...u,
        jenisKepegawaian: normalized?.jenisKepegawaian || 'Non-ASN / Honorer',
        roles,
        ...(Array.isArray(u?.availableRoles)
          ? { availableRoles: normalizeUserRoles(u.availableRoles, ['Pegawai']) }
          : {}),
      };
    }),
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
    config: {
      ...snap.config,
      portalAplikasi: Array.isArray(snap.config?.portalAplikasi)
        ? snap.config.portalAplikasi.filter((app) => app.aktif !== false && Boolean(app.tampilUntukTamu))
        : [],
      kinerjaLinks: [],
      nkoRecords: [],
      mtlDamsRecords: [],
      mtlDkroRecords: [],
      prestasiUnitRecords: [],
      mediaBeritaRecords: [],
      kontenRencanaRecords: [],
      googleAlertsRssFeeds: [],
    },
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
        catatanDisposisi: undefined,
        notulensi: undefined,
        tindakLanjut: undefined,
        statusTindakLanjut: undefined,
        peminjamanMobilId: undefined,
      })),
    peminjaman: [],
    pemeliharaanKendaraan: [],
    sipLaptop: [],
    atkMaster: [],
    permintaanAtk: [],
    rencanaBelanja: [],
    paguBelanja: [],
    revisiBelanja: [],
    paguDokumen: [],
    realisasiBelanja: [],
    ketidakhadiran: [],
    penunjukanPlh: [],
    pengajuanLembur: [],
    dataPegawai: [],
    rumahDinas: [],
    hunianRumdin: [],
    helpdeskSarpras: [],
    pengumuman: [],
    users: [],
    auditLogs: [],
    authLogs: [],
    notifications: [],
  };
}

export const PintuProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [token, setToken] = useState<string | null>(null);
  const [currentUser, setCurrentUser] = useState<UserAccount | null>(null);
  const [snapshot, setSnapshot] = useState<PintuDatabaseSnapshot>(() => sanitizeSnapshotForSekelik(createKanwilSeedData()));

  useEffect(() => {
    try {
      localStorage.removeItem('pintu_session_token_v3');
      localStorage.removeItem('pintu_session_user_v3');
      localStorage.removeItem('pintu_offline_cache_v3');
    } catch {
      // ignore storage cleanup errors
    }
  }, []);
  const [isLoading, setIsLoading] = useState(true);
  const [isSyncing, setIsSyncing] = useState(false);
  const [syncError, setSyncError] = useState<string | null>(null);
  const [activeMenu, setActiveMenuState] = useState<MenuId>('dashboard');
  const [pengaturanSubmenu, setPengaturanSubmenu] = useState<PengaturanSubmenuId>('konfigurasi');
  const [themeMode, setThemeModeState] = useState<ThemeMode>(readStoredThemeMode);
  const [systemPrefersDark, setSystemPrefersDark] = useState<boolean>(getSystemDarkPreference);
  const [colorThemePreview, setColorThemePreviewState] = useState<ColorThemeOverride | null>(readStoredColorTheme);
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedAgendaDetail, setSelectedAgendaDetail] = useState<AgendaItem | null>(null);
  const [editingAgenda, setEditingAgenda] = useState<AgendaItem | null>(null);
  const [peminjamanPrefill, setPeminjamanPrefill] = useState<PeminjamanFormPrefill | null>(null);
  const [pendingFocusRecordId, setPendingFocusRecordId] = useState<string>('');
  const clearPendingFocusRecordId = useCallback(() => setPendingFocusRecordId(''), []);
  const [authModalMode, setAuthModalMode] = useState<'login' | 'register' | 'forgot' | 'profile' | null>(null);
  const [toasts, setToasts] = useState<ToastMessage[]>([]);
  const [pushSyncStatus, setPushSyncStatus] = useState<'idle' | 'syncing' | 'synced' | 'error'>('idle');
  const [pushSyncError, setPushSyncError] = useState<string>('');
  const lastPushSyncAtRef = React.useRef<number>(0);
  const [isDemoMode, setIsDemoMode] = useState(false);
  const [demoTourOpen, setDemoTourOpen] = useState(false);
  const isDemoModeRef = React.useRef(false);
  const realSessionRef = React.useRef<{
    token: string | null;
    user: UserAccount | null;
    snapshot: PintuDatabaseSnapshot | null;
  }>({ token: null, user: null, snapshot: null });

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

  const hasMountedThemeRef = React.useRef(false);

  // Sync Tailwind dark class & native color-scheme on <html>
  useEffect(() => {
    const root = document.documentElement;
    let timer: ReturnType<typeof setTimeout> | undefined;

    if (hasMountedThemeRef.current) {
      root.classList.add('theme-transition');
      timer = setTimeout(() => {
        root.classList.remove('theme-transition');
      }, 280);
    } else {
      hasMountedThemeRef.current = true;
    }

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
    return () => {
      if (timer) clearTimeout(timer);
    };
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

  const pendingNotifRecordRef = React.useRef<string>('');

  // Tangani deep-link dari klik Push Notification (baik saat baru dibuka via URL maupun lewat postMessage SW)
  useEffect(() => {
    if (typeof window === 'undefined') return;
    try {
      const params = new URLSearchParams(window.location.search);
      const tabParam = params.get('tab') as MenuId | null;
      const recParam = params.get('recordId') || '';
      if (tabParam) {
        setActiveMenuState((prev) => (canAccessMenu(currentUserRef.current, tabParam) ? tabParam : prev));
      }
      if (recParam) {
        pendingNotifRecordRef.current = recParam;
        setPendingFocusRecordId(recParam);
      }
      if (tabParam || recParam) {
        window.history.replaceState({}, '', window.location.pathname);
      }
    } catch {
      // ignore URL parsing errors
    }

    if (!('serviceWorker' in navigator)) return;
    void navigator.serviceWorker.ready
      .then(() => syncSwSoundPreference(isPushSoundEnabled()))
      .catch(() => {});

    const handleSwMessage = (event: MessageEvent) => {
      const data = event.data as {
        type?: string;
        title?: string;
        targetTab?: MenuId;
        targetRecordId?: string;
      } | null;
      if (!data) return;
      if (data.type === 'PINTU_PUSH_RECEIVED') {
        if (isPushSoundEnabled()) {
          const isUrgent = /urgent|darurat|mendesak/i.test(String(data.title || ''));
          void playNotificationChime({ urgent: isUrgent });
        }
        return;
      }
      if (data.type !== 'PINTU_NOTIFICATION_CLICK') return;
      if (data.targetTab && canAccessMenu(currentUserRef.current, data.targetTab)) {
        setActiveMenuState(data.targetTab);
      }
      if (data.targetRecordId) {
        pendingNotifRecordRef.current = data.targetRecordId;
        setPendingFocusRecordId(data.targetRecordId);
      }
    };
    navigator.serviceWorker.addEventListener('message', handleSwMessage);
    return () => {
      navigator.serviceWorker.removeEventListener('message', handleSwMessage);
    };
  }, []);

  // Buka AudioContext dan elemen <audio> secara sinkron pada interaksi pengguna agar chime push berjalan mulus
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const handleUnlock = () => {
      if (isPushSoundEnabled()) {
        primeNotificationAudioSync();
      }
      if (isNotificationAudioReady()) {
        window.removeEventListener('pointerdown', handleUnlock);
        window.removeEventListener('touchend', handleUnlock);
        window.removeEventListener('keydown', handleUnlock);
      }
    };
    window.addEventListener('pointerdown', handleUnlock, { passive: true });
    window.addEventListener('touchend', handleUnlock, { passive: true });
    window.addEventListener('keydown', handleUnlock, { passive: true });
    return () => {
      window.removeEventListener('pointerdown', handleUnlock);
      window.removeEventListener('touchend', handleUnlock);
      window.removeEventListener('keydown', handleUnlock);
    };
  }, []);

  const seenNotifIdsRef = React.useRef<Set<string>>(new Set());
  const notifBaselineReadyRef = React.useRef<boolean>(false);

  useEffect(() => {
    notifBaselineReadyRef.current = false;
    seenNotifIdsRef.current.clear();
  }, [currentUser?.userId]);

  useEffect(() => {
    if (isLoading || !currentUser || isSekelikGuest(currentUser)) return;
    const allNotifs = snapshot.notifications || [];
    if (!notifBaselineReadyRef.current) {
      allNotifs.forEach((n) => seenNotifIdsRef.current.add(n.notifId));
      notifBaselineReadyRef.current = true;
      return;
    }

    const newlyArrived = allNotifs.filter((n) => {
      if (seenNotifIdsRef.current.has(n.notifId)) return false;
      const isTarget = isNotificationVisibleForActiveRole(n, currentUser);
      const isUnread = !Array.isArray(n.isReadBy) || !n.isReadBy.includes(currentUser.userId);
      return isTarget && isUnread;
    });

    allNotifs.forEach((n) => seenNotifIdsRef.current.add(n.notifId));

    if (newlyArrived.length > 0 && isPushSoundEnabled()) {
      const hasUrgent = newlyArrived.some((n) =>
        /urgent|darurat|mendesak/i.test(`${n.title} ${n.message}`),
      );
      void playNotificationChime({ urgent: hasUrgent });
    }
  }, [isLoading, currentUser, snapshot.notifications]);

  useEffect(() => {
    const recId = pendingNotifRecordRef.current;
    if (!recId) return;
    const matchedAgenda = snapshot.agenda.find((a) => a.agendaId === recId);
    if (matchedAgenda) {
      setSelectedAgendaDetail(matchedAgenda);
      pendingNotifRecordRef.current = '';
    }
  }, [snapshot.agenda]);

  const tokenRef = React.useRef<string | null>(token);
  const currentUserRef = React.useRef<UserAccount | null>(currentUser);
  tokenRef.current = token;
  currentUserRef.current = currentUser;

  const bootstrapInFlightRef = React.useRef<Promise<void> | null>(null);
  const bootstrapInFlightTokenRef = React.useRef<string | null | undefined>(undefined);
  const restRequestIdRef = React.useRef<number>(0);
  const warnedOutdatedGasRef = React.useRef<boolean>(false);
  const bgSyncTimerRef = React.useRef<ReturnType<typeof setTimeout> | null>(null);

  const persistOfflineCache = useCallback((_data: PintuDatabaseSnapshot) => {
    // Sengaja tidak menyimpan snapshot internal/sensitif ke localStorage agar aman di perangkat bersama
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
                  ...(payload.jenisKepegawaian === 'ASN' || payload.jenisKepegawaian === 'Non-ASN / Honorer'
                    ? { jenisKepegawaian: payload.jenisKepegawaian }
                    : {}),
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
        case 'syncUsersFromPegawai': {
          const resObj = result && typeof result === 'object' ? (result as { updatedUsers?: unknown[] }) : null;
          const updatedList = Array.isArray(resObj?.updatedUsers) ? resObj!.updatedUsers : [];
          if (updatedList.length === 0) return prev;
          const byId = new Map<string, UserAccount>();
          for (const rawU of updatedList) {
            const normU = normalizeUserAccount(rawU);
            if (normU) byId.set(normU.userId, normU);
          }
          return {
            ...prev,
            users: prev.users.map((u) => (byId.has(u.userId) ? { ...u, ...byId.get(u.userId)! } : u)),
            lastSyncedAt: nowIso,
          };
        }
        case 'saveRencanaBelanja':
        case 'updateRencanaBelanja': {
          if (!result || typeof result !== 'object') return prev;
          const item = result as PintuDatabaseSnapshot['rencanaBelanja'][number];
          const exists = prev.rencanaBelanja.some((r) => r.rencanaId === item.rencanaId);
          return {
            ...prev,
            rencanaBelanja: exists
              ? prev.rencanaBelanja.map((r) => (r.rencanaId === item.rencanaId ? item : r))
              : [item, ...prev.rencanaBelanja],
            realisasiBelanja:
              action === 'updateRencanaBelanja'
                ? prev.realisasiBelanja.map((rls) =>
                    rls.rencanaId === item.rencanaId ? { ...rls, unitId: item.unitId } : rls,
                  )
                : prev.realisasiBelanja,
            lastSyncedAt: nowIso,
          };
        }
        case 'deleteRencanaBelanja': {
          const rencanaId = String(payload.rencanaId || '');
          return {
            ...prev,
            rencanaBelanja: prev.rencanaBelanja.filter((r) => r.rencanaId !== rencanaId),
            lastSyncedAt: nowIso,
          };
        }
        case 'updateRencanaBelanjaUnit': {
          const rencanaId = String(payload.rencanaId || '');
          const nextUnitId = String(payload.unitId || '');
          const updated =
            result && typeof result === 'object'
              ? (result as PintuDatabaseSnapshot['rencanaBelanja'][number])
              : null;
          const resolvedUnitId = updated?.unitId || nextUnitId;
          return {
            ...prev,
            rencanaBelanja: prev.rencanaBelanja.map((r) =>
              r.rencanaId === rencanaId
                ? {
                    ...r,
                    ...(updated || {}),
                    unitId: resolvedUnitId,
                    updatedAt: updated?.updatedAt || nowIso,
                  }
                : r,
            ),
            realisasiBelanja: prev.realisasiBelanja.map((rls) =>
              rls.rencanaId === rencanaId ? { ...rls, unitId: resolvedUnitId } : rls,
            ),
            lastSyncedAt: nowIso,
          };
        }
        case 'updatePaguBelanjaUnit': {
          const nextUnitId = String(payload.unitId || '');
          const resObj =
            result && typeof result === 'object'
              ? (result as {
                  unitId?: string;
                  updatedPaguIds?: string[];
                  updatedRencanaIds?: string[];
                  updatedRevisiIds?: string[];
                  updatedAt?: string;
                })
              : null;
          const resolvedUnitId = resObj?.unitId || nextUnitId;
          const paguSet = new Set(
            resObj?.updatedPaguIds ||
              (Array.isArray(payload.paguIds) ? payload.paguIds.map(String) : []),
          );
          const rncSet = new Set(
            resObj?.updatedRencanaIds ||
              (Array.isArray(payload.rencanaIds) ? payload.rencanaIds.map(String) : []),
          );
          const revSet = new Set(
            resObj?.updatedRevisiIds ||
              (Array.isArray(payload.revisiIds) ? payload.revisiIds.map(String) : []),
          );
          return {
            ...prev,
            paguBelanja: (prev.paguBelanja || []).map((p) =>
              paguSet.has(p.paguId)
                ? { ...p, unitId: resolvedUnitId, updatedAt: resObj?.updatedAt || nowIso }
                : p,
            ),
            rencanaBelanja: prev.rencanaBelanja.map((r) =>
              rncSet.has(r.rencanaId)
                ? { ...r, unitId: resolvedUnitId, updatedAt: resObj?.updatedAt || nowIso }
                : r,
            ),
            revisiBelanja: (prev.revisiBelanja || []).map((rev) =>
              revSet.has(rev.revisiId) ? { ...rev, unitId: resolvedUnitId } : rev,
            ),
            realisasiBelanja: prev.realisasiBelanja.map((rls) =>
              rncSet.has(rls.rencanaId) || paguSet.has(rls.rencanaId) || revSet.has(rls.rencanaId)
                ? { ...rls, unitId: resolvedUnitId }
                : rls,
            ),
            lastSyncedAt: nowIso,
          };
        }
        case 'saveRealisasiBelanja':
        case 'updateRealisasiBelanja': {
          if (!result || typeof result !== 'object') return prev;
          const item = result as PintuDatabaseSnapshot['realisasiBelanja'][number];
          const exists = prev.realisasiBelanja.some((r) => r.realisasiId === item.realisasiId);
          return {
            ...prev,
            realisasiBelanja: exists
              ? prev.realisasiBelanja.map((r) => (r.realisasiId === item.realisasiId ? item : r))
              : [item, ...prev.realisasiBelanja],
            lastSyncedAt: nowIso,
          };
        }
        case 'deleteRealisasiBelanja': {
          const realisasiId = String(payload.realisasiId || '');
          return {
            ...prev,
            realisasiBelanja: prev.realisasiBelanja.filter((r) => r.realisasiId !== realisasiId),
            lastSyncedAt: nowIso,
          };
        }
        case 'importFaRealisasi': {
          const resObj =
            result && typeof result === 'object'
              ? (result as {
                  tahun?: number;
                  bulan?: number;
                  removedIds?: string[];
                  createdRealisasi?: PintuDatabaseSnapshot['realisasiBelanja'];
                })
              : null;
          if (!resObj) return prev;
          const removedSet = new Set(Array.isArray(resObj.removedIds) ? resObj.removedIds.map(String) : []);
          const targetTahun = Number(resObj.tahun || payload.tahun || 0);
          const targetBulan = Number(resObj.bulan || payload.bulan || 0);
          const remaining = prev.realisasiBelanja.filter((r) => {
            if (removedSet.has(r.realisasiId)) return false;
            const isFa =
              r.sourceType === 'fa-detail-16' ||
              String(r.batchId || '').startsWith('RLS-FA-') ||
              String(r.realisasiId || '').startsWith('RLS-FA-');
            const rBulan = Number(r.bulan) || ((Number(r.triwulan) || 1) - 1) * 3 + 1;
            if (isFa && targetTahun && targetBulan && Number(r.tahun) === targetTahun && rBulan === targetBulan) {
              return false;
            }
            return true;
          });
          const createdList = Array.isArray(resObj.createdRealisasi) ? resObj.createdRealisasi : [];
          return {
            ...prev,
            realisasiBelanja: [...createdList, ...remaining],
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
        case 'importPokBelanja': {
          const resObj =
            result && typeof result === 'object'
              ? (result as {
                  dokumen?: NonNullable<PintuDatabaseSnapshot['paguDokumen']>[number];
                  createdPagu?: NonNullable<PintuDatabaseSnapshot['paguBelanja']>;
                  createdRencana?: PintuDatabaseSnapshot['rencanaBelanja'];
                  createdRevisi?: NonNullable<PintuDatabaseSnapshot['revisiBelanja']>;
                })
              : null;
          if (!resObj) return prev;
          const nextPagu =
            Array.isArray(resObj.createdPagu) && resObj.createdPagu.length > 0
              ? [...resObj.createdPagu.slice().reverse(), ...(prev.paguBelanja || [])]
              : prev.paguBelanja || [];
          const nextRencana =
            Array.isArray(resObj.createdRencana) && resObj.createdRencana.length > 0
              ? [...resObj.createdRencana.slice().reverse(), ...prev.rencanaBelanja]
              : prev.rencanaBelanja;
          const nextRevisi =
            Array.isArray(resObj.createdRevisi) && resObj.createdRevisi.length > 0
              ? [...resObj.createdRevisi.slice().reverse(), ...(prev.revisiBelanja || [])]
              : prev.revisiBelanja || [];
          const nextDocs = resObj.dokumen
            ? [
                resObj.dokumen,
                ...(prev.paguDokumen || []).filter((d) => d.dokumenId !== resObj.dokumen?.dokumenId),
              ]
            : prev.paguDokumen || [];
          return {
            ...prev,
            paguBelanja: nextPagu,
            rencanaBelanja: nextRencana,
            revisiBelanja: nextRevisi,
            paguDokumen: nextDocs,
            lastSyncedAt: nowIso,
          };
        }
        case 'importRencanaExcel': {
          const resObj =
            result && typeof result === 'object'
              ? (result as {
                  createdRencana?: PintuDatabaseSnapshot['rencanaBelanja'];
                  updatedRencana?: PintuDatabaseSnapshot['rencanaBelanja'];
                })
              : null;
          if (!resObj) return prev;
          const updatedMap = new Map(
            (Array.isArray(resObj.updatedRencana) ? resObj.updatedRencana : []).map((u) => [
              u.rencanaId,
              u,
            ]),
          );
          const createdList = Array.isArray(resObj.createdRencana) ? resObj.createdRencana : [];
          const createdIds = new Set(createdList.map((c) => c.rencanaId));
          const mergedExisting = prev.rencanaBelanja
            .filter((r) => !createdIds.has(r.rencanaId))
            .map((r) => updatedMap.get(r.rencanaId) || r);
          return {
            ...prev,
            rencanaBelanja: [...createdList, ...mergedExisting],
            lastSyncedAt: nowIso,
          };
        }
        case 'setDefaultPagu': {
          const tahunKey = String(payload.tahun || '');
          const dokumenId = String(payload.dokumenId || '');
          const resObj =
            result && typeof result === 'object'
              ? (result as { defaultPaguByYear?: Record<string, string> })
              : null;
          const nextMap =
            resObj?.defaultPaguByYear && typeof resObj.defaultPaguByYear === 'object'
              ? resObj.defaultPaguByYear
              : {
                  ...(prev.config.defaultPaguByYear || {}),
                  ...(tahunKey && dokumenId ? { [tahunKey]: dokumenId } : {}),
                };
          return {
            ...prev,
            config: {
              ...prev.config,
              defaultPaguByYear: nextMap,
            },
            lastSyncedAt: nowIso,
          };
        }
        case 'deletePaguDokumen': {
          const dokumenId = String(payload.dokumenId || '').trim();
          const paguSet = new Set(Array.isArray(payload.paguIds) ? payload.paguIds.map(String) : []);
          const rncSet = new Set(Array.isArray(payload.rencanaIds) ? payload.rencanaIds.map(String) : []);
          const revSet = new Set(Array.isArray(payload.revisiIds) ? payload.revisiIds.map(String) : []);
          const resObj =
            result && typeof result === 'object'
              ? (result as { defaultPaguByYear?: Record<string, string> })
              : null;
          let nextDefMap = resObj?.defaultPaguByYear;
          if (!nextDefMap && dokumenId && prev.config.defaultPaguByYear) {
            const cleaned = { ...prev.config.defaultPaguByYear };
            let changed = false;
            for (const [yr, idVal] of Object.entries(cleaned)) {
              if (idVal === dokumenId) {
                delete cleaned[yr];
                changed = true;
              }
            }
            if (changed) nextDefMap = cleaned;
          }
          return {
            ...prev,
            paguDokumen: (prev.paguDokumen || []).filter((d) => String(d.dokumenId || '').trim() !== dokumenId),
            paguBelanja: (prev.paguBelanja || []).filter(
              (p) => String(p.batchId || '').trim() !== dokumenId && !paguSet.has(p.paguId),
            ),
            rencanaBelanja: prev.rencanaBelanja.filter(
              (r) => String(r.batchId || '').trim() !== dokumenId && !rncSet.has(r.rencanaId),
            ),
            revisiBelanja: (prev.revisiBelanja || []).filter(
              (r) => String(r.batchId || '').trim() !== dokumenId && !revSet.has(r.revisiId),
            ),
            ...(nextDefMap
              ? {
                  config: {
                    ...prev.config,
                    defaultPaguByYear: nextDefMap,
                  },
                }
              : {}),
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
          const items = (
            Array.isArray(result)
              ? result
              : result && typeof result === 'object'
                ? [result]
                : []
          ) as PintuDatabaseSnapshot['peminjaman'];
          if (items.length === 0) return prev;
          const createdIds = new Set(items.map((it) => it.pinjamId));
          return {
            ...prev,
            peminjaman: [...items, ...prev.peminjaman.filter((p) => !createdIds.has(p.pinjamId))],
            lastSyncedAt: nowIso,
          };
        }
        case 'approveLoan': {
          const pinjamId = String(payload.pinjamId || '');
          const updates = (payload.updates || {}) as Partial<PintuDatabaseSnapshot['peminjaman'][number]>;
          const updated = result && typeof result === 'object' ? (result as PintuDatabaseSnapshot['peminjaman'][number]) : null;
          const prevLoan = prev.peminjaman.find((p) => p.pinjamId === pinjamId);
          const clearedDriver = updates.driverId !== undefined && !String(updates.driverId).trim();
          const resolvedDriverName = clearedDriver
            ? ''
            : updates.driverId
              ? prev.drivers.find((d) => d.driverId === updates.driverId)?.nama
              : undefined;
          const approverFallback = currentUserRef.current;
          const nextPeminjaman = prev.peminjaman.map((p) =>
            p.pinjamId === pinjamId
              ? {
                  ...p,
                  ...updates,
                  ...(resolvedDriverName !== undefined ? { namaDriver: resolvedDriverName } : {}),
                  ...(approverFallback ? { approverId: approverFallback.userId, namaApprover: approverFallback.nama } : {}),
                  ...(updated || {}),
                  ...(clearedDriver && !updated?.driverId ? { driverId: '', namaDriver: '' } : {}),
                }
              : p,
          );
          const changedLoan = nextPeminjaman.find((p) => p.pinjamId === pinjamId);
          const nextKendaraan = changedLoan?.jenisAset === 'Kendaraan'
            ? prev.kendaraan.map((k) => {
                if (k.kendaraanId !== changedLoan.asetId || k.status === 'Perawatan') return k;
                const active = nextPeminjaman.some(
                  (ln) =>
                    ln.jenisAset === 'Kendaraan' &&
                    ln.asetId === k.kendaraanId &&
                    (ln.status === 'Disetujui' || ln.status === 'Digunakan'),
                );
                return { ...k, status: active ? ('Digunakan' as const) : ('Tersedia' as const) };
              })
            : prev.kendaraan;
          const nextPeralatan = changedLoan?.jenisAset === 'Peralatan'
            ? prev.peralatan.map((a) => {
                if (a.alatId !== changedLoan.asetId) return a;
                const activeLoan = nextPeminjaman.some(
                  (ln) =>
                    ln.jenisAset === 'Peralatan' &&
                    ln.asetId === a.alatId &&
                    (ln.status === 'Disetujui' || ln.status === 'Digunakan'),
                );
                const activeSip = (prev.sipLaptop || []).some(
                  (sp) => sp.alatId === a.alatId && sp.status === 'Aktif',
                );
                return { ...a, status: activeLoan || activeSip ? ('Dipinjam' as const) : ('Tersedia' as const) };
              })
            : prev.peralatan;
          const affectedDriverIds = new Set<string>(
            [prevLoan?.driverId, changedLoan?.driverId].filter((id): id is string => Boolean(id && String(id).trim())),
          );
          const nextDrivers = affectedDriverIds.size > 0
            ? prev.drivers.map((d) => {
                if (!affectedDriverIds.has(d.driverId) || d.status === 'Izin') return d;
                const active = nextPeminjaman.some(
                  (ln) =>
                    ln.driverId === d.driverId &&
                    (ln.status === 'Disetujui' || ln.status === 'Digunakan'),
                );
                return { ...d, status: active ? ('Bertugas' as const) : ('Siaga' as const) };
              })
            : prev.drivers;
          return {
            ...prev,
            peminjaman: nextPeminjaman,
            kendaraan: nextKendaraan,
            peralatan: nextPeralatan,
            drivers: nextDrivers,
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
        case 'saveSipLaptop': {
          if (!result || typeof result !== 'object') return prev;
          const item = normalizeSipLaptopItem(result as SipLaptopRecord);
          const curList = prev.sipLaptop || [];
          const prevItem = curList.find((s) => s.sipId === item.sipId);
          const nextSipList = prevItem
            ? curList.map((s) => (s.sipId === item.sipId ? item : s))
            : [item, ...curList];
          const affectedAlatIds = new Set([item.alatId, prevItem?.alatId].filter(Boolean) as string[]);
          const nextPeralatan = prev.peralatan.map((eq) => {
            if (!affectedAlatIds.has(eq.alatId)) return eq;
            const activeLoan = prev.peminjaman.some(
              (ln) =>
                ln.jenisAset === 'Peralatan' &&
                ln.asetId === eq.alatId &&
                (ln.status === 'Disetujui' || ln.status === 'Digunakan'),
            );
            const activeSip = nextSipList.some((s) => s.alatId === eq.alatId && s.status === 'Aktif');
            return { ...eq, status: activeLoan || activeSip ? ('Dipinjam' as const) : ('Tersedia' as const) };
          });
          return { ...prev, sipLaptop: nextSipList, peralatan: nextPeralatan, lastSyncedAt: nowIso };
        }
        case 'returnSipLaptop': {
          if (!result || typeof result !== 'object') return prev;
          const item = normalizeSipLaptopItem(result as SipLaptopRecord);
          const nextSipList = (prev.sipLaptop || []).map((s) => (s.sipId === item.sipId ? item : s));
          const nextPeralatan = prev.peralatan.map((eq) => {
            if (eq.alatId !== item.alatId) return eq;
            const activeLoan = prev.peminjaman.some(
              (ln) =>
                ln.jenisAset === 'Peralatan' &&
                ln.asetId === eq.alatId &&
                (ln.status === 'Disetujui' || ln.status === 'Digunakan'),
            );
            const activeSip = nextSipList.some((s) => s.alatId === eq.alatId && s.status === 'Aktif');
            return {
              ...eq,
              kondisi: item.kondisiKembali === 'Perbaikan' ? ('Perbaikan' as const) : eq.kondisi,
              status: activeLoan || activeSip ? ('Dipinjam' as const) : ('Tersedia' as const),
            };
          });
          return { ...prev, sipLaptop: nextSipList, peralatan: nextPeralatan, lastSyncedAt: nowIso };
        }
        case 'deleteSipLaptop': {
          const sipId = String(payload.sipId || '');
          const curList = prev.sipLaptop || [];
          const removed = curList.find((s) => s.sipId === sipId);
          const nextSipList = curList.filter((s) => s.sipId !== sipId);
          const nextPeralatan = removed
            ? prev.peralatan.map((eq) => {
                if (eq.alatId !== removed.alatId) return eq;
                const activeLoan = prev.peminjaman.some(
                  (ln) =>
                    ln.jenisAset === 'Peralatan' &&
                    ln.asetId === eq.alatId &&
                    (ln.status === 'Disetujui' || ln.status === 'Digunakan'),
                );
                const activeSip = nextSipList.some((s) => s.alatId === eq.alatId && s.status === 'Aktif');
                return { ...eq, status: activeLoan || activeSip ? ('Dipinjam' as const) : ('Tersedia' as const) };
              })
            : prev.peralatan;
          return { ...prev, sipLaptop: nextSipList, peralatan: nextPeralatan, lastSyncedAt: nowIso };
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
        case 'createRumdinRequest':
        case 'recordRumdinHistory': {
          if (!result || typeof result !== 'object') return prev;
          const item = result as PintuDatabaseSnapshot['hunianRumdin'][number];
          return { ...prev, hunianRumdin: [item, ...prev.hunianRumdin], lastSyncedAt: nowIso };
        }
        case 'approveRumdin': {
          const hunianId = String(payload.hunianId || '');
          const decision = String(payload.decision || '') as PintuDatabaseSnapshot['hunianRumdin'][number]['status'];
          const updatedRumdin = result && typeof result === 'object' ? (result as PintuDatabaseSnapshot['hunianRumdin'][number]) : null;
          const approverFallback = currentUserRef.current;
          return {
            ...prev,
            hunianRumdin: prev.hunianRumdin.map((h) =>
              h.hunianId === hunianId
                ? {
                    ...h,
                    status: decision,
                    ...(approverFallback ? { approverId: approverFallback.userId, namaApprover: approverFallback.nama } : {}),
                    ...(payload.catatan !== undefined ? { catatanApprover: String(payload.catatan) } : {}),
                    ...(updatedRumdin || {}),
                  }
                : h,
            ),
            lastSyncedAt: nowIso,
          };
        }
        case 'updateRumdinRecord': {
          if (!result || typeof result !== 'object') return prev;
          const updated = result as PintuDatabaseSnapshot['hunianRumdin'][number];
          return {
            ...prev,
            hunianRumdin: prev.hunianRumdin.map((h) =>
              h.hunianId === updated.hunianId ? updated : h,
            ),
            lastSyncedAt: nowIso,
          };
        }
        case 'deleteRumdinRecord': {
          const hunianId = String(payload.hunianId || '');
          return {
            ...prev,
            hunianRumdin: prev.hunianRumdin.filter((h) => h.hunianId !== hunianId),
            lastSyncedAt: nowIso,
          };
        }
        case 'createHelpdeskSarpras': {
          if (!result || typeof result !== 'object') return prev;
          const item = result as HelpdeskSarprasTicket;
          return {
            ...prev,
            helpdeskSarpras: [item, ...(prev.helpdeskSarpras || [])],
            lastSyncedAt: nowIso,
          };
        }
        case 'updateHelpdeskSarprasStatus': {
          if (!result || typeof result !== 'object') return prev;
          const updated = result as HelpdeskSarprasTicket;
          return {
            ...prev,
            helpdeskSarpras: (prev.helpdeskSarpras || []).map((t) =>
              t.tiketId === updated.tiketId ? updated : t,
            ),
            lastSyncedAt: nowIso,
          };
        }
        case 'deleteHelpdeskSarpras': {
          const tiketId = String(payload.tiketId || '');
          return {
            ...prev,
            helpdeskSarpras: (prev.helpdeskSarpras || []).filter((t) => t.tiketId !== tiketId),
            lastSyncedAt: nowIso,
          };
        }
        case 'createPengumuman': {
          if (!result || typeof result !== 'object') return prev;
          const item = result as PengumumanItem;
          return {
            ...prev,
            pengumuman: [item, ...(prev.pengumuman || [])],
            lastSyncedAt: nowIso,
          };
        }
        case 'updatePengumuman': {
          if (!result || typeof result !== 'object') return prev;
          const updated = result as PengumumanItem;
          return {
            ...prev,
            pengumuman: (prev.pengumuman || []).map((p) =>
              p.pengumumanId === updated.pengumumanId ? updated : p,
            ),
            lastSyncedAt: nowIso,
          };
        }
        case 'deletePengumuman': {
          const pengumumanId = String(payload.pengumumanId || '');
          return {
            ...prev,
            pengumuman: (prev.pengumuman || []).filter((p) => p.pengumumanId !== pengumumanId),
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
        case 'savePegawaiBatch': {
          const resObj = result && typeof result === 'object' ? (result as { items?: NonNullable<PintuDatabaseSnapshot['dataPegawai']> }) : null;
          if (resObj && Array.isArray(resObj.items)) {
            return { ...prev, dataPegawai: resObj.items, lastSyncedAt: nowIso };
          }
          const incoming = Array.isArray(payload.items) ? (payload.items as Array<Record<string, unknown>>) : [];
          const current = [...(prev.dataPegawai || [])];
          incoming.forEach((row, idx) => {
            const nip = String(row.nip || '').trim();
            const nama = String(row.nama || '').trim();
            if (!nip || !nama) return;
            const existingIdx = current.findIndex((p) => String(p.nip).trim() === nip);
            const record = {
              pegawaiId: existingIdx !== -1 ? current[existingIdx].pegawaiId : `PGW-${Date.now()}-${idx}`,
              nama,
              nip,
              tanggalLahir: String(row.tanggalLahir || '').trim(),
              pangkatGol: String(row.pangkatGol || '').trim(),
              unitId: String(row.unitId || '').trim(),
              unitKerja: String(row.unitKerja || '').trim(),
              pendidikanTerakhir: String(row.pendidikanTerakhir || '').trim(),
              eselon: String(row.eselon || 'Non-Eselon').trim(),
              jabatan: String(row.jabatan || '').trim(),
              createdAt: existingIdx !== -1 ? current[existingIdx].createdAt : nowIso,
              updatedAt: nowIso,
            };
            if (existingIdx !== -1) current[existingIdx] = record;
            else current.push(record);
          });
          return { ...prev, dataPegawai: current, lastSyncedAt: nowIso };
        }
        case 'updatePegawai': {
          const pegawaiId = String(payload.pegawaiId || '');
          const updated =
            result && typeof result === 'object'
              ? (result as NonNullable<PintuDatabaseSnapshot['dataPegawai']>[number])
              : null;
          const updates = (payload.updates || {}) as Record<string, unknown>;
          return {
            ...prev,
            dataPegawai: (prev.dataPegawai || []).map((p) =>
              p.pegawaiId === pegawaiId ? { ...p, ...updates, ...(updated || {}) } : p,
            ),
            lastSyncedAt: nowIso,
          };
        }
        case 'deletePegawai': {
          const pegawaiId = String(payload.pegawaiId || '');
          return {
            ...prev,
            dataPegawai: (prev.dataPegawai || []).filter((p) => p.pegawaiId !== pegawaiId),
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
        case 'bulkImportAtkMaster': {
          const resObj = (result && typeof result === 'object' ? result : null) as {
            atkMaster?: PintuDatabaseSnapshot['atkMaster'];
          } | null;
          if (resObj && Array.isArray(resObj.atkMaster)) {
            return { ...prev, atkMaster: resObj.atkMaster, lastSyncedAt: nowIso };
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
        case 'submitKontenUsulan': {
          if (!result || typeof result !== 'object') return prev;
          const saved = result as NonNullable<PintuDatabaseSnapshot['config']['kontenRencanaRecords']>[number];
          if (!saved.id) return prev;
          const list = prev.config.kontenRencanaRecords || [];
          const exists = list.some((k) => k.id === saved.id);
          const nextList = exists ? list.map((k) => (k.id === saved.id ? saved : k)) : [...list, saved];
          return {
            ...prev,
            config: { ...prev.config, kontenRencanaRecords: nextList },
            lastSyncedAt: nowIso,
          };
        }
        case 'deleteKontenUsulan': {
          const resObj = result && typeof result === 'object' ? (result as { deletedId?: string }) : null;
          const deletedId = String(resObj?.deletedId || payload.id || '').trim();
          if (!deletedId) return prev;
          const list = prev.config.kontenRencanaRecords || [];
          return {
            ...prev,
            config: { ...prev.config, kontenRencanaRecords: list.filter((k) => k.id !== deletedId) },
            lastSyncedAt: nowIso,
          };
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
      if (isDemoModeRef.current) {
        setIsLoading(false);
        setIsSyncing(false);
        setSyncError(null);
        return;
      }
      const reqToken = token;
      if (bootstrapInFlightRef.current && bootstrapInFlightTokenRef.current === reqToken) {
        return bootstrapInFlightRef.current;
      }
      if (!silent) setIsSyncing(true);

      const run = (async () => {
        let launchedBgRest = false;
        try {
          const rawData = await callPintuApi<PintuDatabaseSnapshot>('bootstrapCore', {}, reqToken);
          if (tokenRef.current !== reqToken) {
            return;
          }
          setSyncError(null);
          const rawObj =
            rawData && typeof rawData === 'object' ? (rawData as unknown as Record<string, unknown>) : {};
          const rawHasPaguField = Boolean('paguBelanja' in rawObj);
          const rawHasSipLaptopField = Boolean('sipLaptop' in rawObj);
          const rawHasHelpdeskField = Boolean('helpdeskSarpras' in rawObj);
          const rawHasPengumumanField = Boolean('pengumuman' in rawObj);
          const isCoreOnly = rawObj.bootstrapStage === 'core' || !('rencanaBelanja' in rawObj);
          const isLegacySessionValid = rawObj.legacySessionValid === true;
          const isOutdatedGas = rawObj.outdatedGasDeployment === true;
          const data = normalizeSnapshot(rawData);
          let resolvedUser = currentUserRef.current;
          if (data.sessionValid === true && data.sessionUser) {
            const nextSerialized = JSON.stringify(data.sessionUser);
            const prevSerialized = resolvedUser ? JSON.stringify(resolvedUser) : '';
            if (nextSerialized !== prevSerialized) {
              currentUserRef.current = data.sessionUser;
              setCurrentUser(data.sessionUser);
            }
            resolvedUser = data.sessionUser;
          } else if (isLegacySessionValid && reqToken && resolvedUser) {
            if (isOutdatedGas && !warnedOutdatedGasRef.current) {
              warnedOutdatedGasRef.current = true;
              notify(
                'info',
                'Deployment Google Apps Script masih versi lama. Salin ulang skrip .gs dan buat New deployment agar sinkronisasi sesi penuh aktif.',
              );
            }
          } else {
            if (reqToken || resolvedUser) {
              tokenRef.current = null;
              currentUserRef.current = null;
              setToken(null);
              setCurrentUser(null);
              setActiveMenuState('dashboard');
              setAuthModalMode('login');
              notify('info', 'Sesi login Anda telah berakhir atau tidak valid di server. Silakan login kembali.');
            }
            resolvedUser = null;
          }

          const isGuest = isSekelikGuest(resolvedUser);
          const hasValidSession = data.sessionValid === true || isLegacySessionValid;
          setSnapshot((prev) => {
            if (isGuest) {
              return sanitizeSnapshotForSekelik(data);
            }
            if (!isCoreOnly) {
              return {
                ...data,
                paguBelanja:
                  !rawHasPaguField && hasValidSession && (prev.paguBelanja || []).length > 0
                    ? prev.paguBelanja
                    : data.paguBelanja,
                sipLaptop:
                  !rawHasSipLaptopField && hasValidSession && (prev.sipLaptop || []).length > 0
                    ? prev.sipLaptop
                    : data.sipLaptop,
                helpdeskSarpras:
                  !rawHasHelpdeskField && hasValidSession && (prev.helpdeskSarpras || []).length > 0
                    ? prev.helpdeskSarpras
                    : data.helpdeskSarpras,
                pengumuman:
                  !rawHasPengumumanField && hasValidSession && (prev.pengumuman || []).length > 0
                    ? prev.pengumuman
                    : data.pengumuman,
              };
            }
            return {
              ...prev,
              config: data.config,
              unitKerja: data.unitKerja,
              kategoriKegiatan: data.kategoriKegiatan,
              agenda: data.agenda,
              pengumuman:
                !rawHasPengumumanField && hasValidSession && (prev.pengumuman || []).length > 0
                  ? prev.pengumuman
                  : data.pengumuman,
              sessionValid: data.sessionValid,
              sessionUser: data.sessionUser,
              needsAdminSetup: data.needsAdminSetup,
              bootstrapStage: data.bootstrapStage,
              lastSyncedAt: data.lastSyncedAt,
            };
          });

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

          // Stage 1 selesai -> tampilkan Dashboard secepat mungkin, lalu muat sisa tabel di latar belakang
          setIsLoading(false);

          if (!isGuest && isCoreOnly && hasValidSession) {
            launchedBgRest = true;
            const myRestId = ++restRequestIdRef.current;
            void (async () => {
              try {
                const rawRest = await callPintuApi<Partial<PintuDatabaseSnapshot> & { fallbackNoop?: boolean }>(
                  'bootstrapRest',
                  {},
                  reqToken,
                );
                if (tokenRef.current !== reqToken || restRequestIdRef.current !== myRestId) {
                  return;
                }
                if (rawRest && typeof rawRest === 'object' && rawRest.fallbackNoop) {
                  return;
                }
                const restRawObj =
                  rawRest && typeof rawRest === 'object' ? (rawRest as unknown as Record<string, unknown>) : {};
                const restHasPagu = Boolean('paguBelanja' in restRawObj);
                const restHasSipLaptop = Boolean('sipLaptop' in restRawObj);
                const restHasHelpdesk = Boolean('helpdeskSarpras' in restRawObj);
                const restHasPengumuman = Boolean('pengumuman' in restRawObj);
                const normalizedRest = normalizeSnapshot(rawRest);
                setSnapshot((prev) => ({
                  ...prev,
                  ruangan: normalizedRest.ruangan,
                  kendaraan: normalizedRest.kendaraan,
                  peralatan: normalizedRest.peralatan,
                  drivers: normalizedRest.drivers,
                  peminjaman: normalizedRest.peminjaman,
                  pemeliharaanKendaraan: normalizedRest.pemeliharaanKendaraan,
                  sipLaptop:
                    !restHasSipLaptop && (prev.sipLaptop || []).length > 0
                      ? prev.sipLaptop
                      : normalizedRest.sipLaptop,
                  atkMaster: normalizedRest.atkMaster,
                  permintaanAtk: normalizedRest.permintaanAtk,
                  rencanaBelanja: normalizedRest.rencanaBelanja,
                  paguBelanja:
                    !restHasPagu && (prev.paguBelanja || []).length > 0
                      ? prev.paguBelanja
                      : normalizedRest.paguBelanja,
                  revisiBelanja: normalizedRest.revisiBelanja,
                  paguDokumen: normalizedRest.paguDokumen,
                  realisasiBelanja: normalizedRest.realisasiBelanja,
                  ketidakhadiran: normalizedRest.ketidakhadiran,
                  penunjukanPlh: normalizedRest.penunjukanPlh,
                  pengajuanLembur: normalizedRest.pengajuanLembur,
                  dataPegawai: normalizedRest.dataPegawai,
                  rumahDinas: normalizedRest.rumahDinas,
                  hunianRumdin: normalizedRest.hunianRumdin,
                  helpdeskSarpras:
                    !restHasHelpdesk && (prev.helpdeskSarpras || []).length > 0
                      ? prev.helpdeskSarpras
                      : normalizedRest.helpdeskSarpras,
                  pengumuman:
                    !restHasPengumuman && (prev.pengumuman || []).length > 0
                      ? prev.pengumuman
                      : normalizedRest.pengumuman,
                  users: normalizedRest.users,
                  auditLogs: normalizedRest.auditLogs,
                  authLogs: normalizedRest.authLogs,
                  notifications: normalizedRest.notifications,
                  bootstrapStage: normalizedRest.bootstrapStage || 'rest',
                  lastSyncedAt: normalizedRest.lastSyncedAt || prev.lastSyncedAt,
                }));
              } catch {
                // Sinkronisasi tahap 2 bersifat non-blocking di latar belakang
              } finally {
                if (restRequestIdRef.current === myRestId) {
                  setIsSyncing(false);
                }
              }
            })();
          }
        } catch (err) {
          const errMsg = err instanceof Error ? err.message : 'Gagal menyinkronkan data.';
          if (tokenRef.current === reqToken) {
            setSyncError(errMsg);
          }
          if (!silent && tokenRef.current === reqToken) {
            notify('error', errMsg);
          }
        } finally {
          setIsLoading(false);
          if (!launchedBgRest) {
            setIsSyncing(false);
          }
          if (bootstrapInFlightTokenRef.current === reqToken) {
            bootstrapInFlightRef.current = null;
            bootstrapInFlightTokenRef.current = undefined;
          }
        }
      })();

      bootstrapInFlightRef.current = run;
      bootstrapInFlightTokenRef.current = reqToken;
      return run;
    },
    [token, notify],
  );

  const scheduleBackgroundRefresh = useCallback(
    (delayMs = 1500) => {
      if (isDemoModeRef.current) return;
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

      // Strict client-side sandbox isolation: zero writes reach the backend in Demo Mode
      if (isDemoModeRef.current) {
        const nowIso = new Date().toISOString();
        const actor = currentUserRef.current;
        let syntheticResult: unknown = { ok: true, demoSimulated: true };

        if (action === 'submitKontenUsulan') {
          const judul = String(effectivePayload.judul || '').trim().slice(0, 240);
          const tanggalRencana = String(effectivePayload.tanggalRencana || '').trim().slice(0, 10);
          if (!judul || !tanggalRencana) {
            throw new Error('Judul konten dan usulan tanggal tayang wajib diisi.');
          }
          const rawBahan = String(effectivePayload.tautanBahan || '').trim();
          let safeBahan = '';
          if (rawBahan) {
            try {
              const parsed = new URL(rawBahan);
              if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
                safeBahan = parsed.toString();
              }
            } catch {
              safeBahan = '';
            }
            if (!safeBahan) {
              throw new Error('Tautan bahan konten harus diawali https:// atau http:// yang valid.');
            }
          }
          const id = String(effectivePayload.id || `DEMO-KTN-USL-${Date.now()}`);
          syntheticResult = {
            id,
            judul,
            kanal: String(effectivePayload.kanal || 'Instagram'),
            tanggalRencana,
            status: 'Usulan',
            picNama: actor?.nama || 'Sekretaris Demo',
            picUnit: 'Bidang Pembinaan Pelaksanaan Anggaran I (PPA I)',
            ...(safeBahan ? { tautanBahan: safeBahan } : {}),
            ...(effectivePayload.catatan ? { catatan: String(effectivePayload.catatan) } : {}),
            ...(effectivePayload.linkedAgendaId ? { linkedAgendaId: String(effectivePayload.linkedAgendaId) } : {}),
            pengusulUserId: actor?.userId || 'DEMO-USR-sekretaris-pimpinan-tingkat-2',
            pengusulNama: actor?.nama || 'Dina Saputri (Demo)',
            pengusulUnit: 'Bidang Pembinaan Pelaksanaan Anggaran I (PPA I)',
            createdBy: actor?.nama || 'Dina Saputri (Demo)',
            updatedAt: nowIso,
          };
        } else if (action === 'deleteKontenUsulan') {
          syntheticResult = { deletedId: String(effectivePayload.id || '') };
        } else if (action === 'updateConfig') {
          syntheticResult = { ...effectivePayload };
        } else if (action === 'createAgenda') {
          syntheticResult = {
            agendaId: `DEMO-AGD-${Date.now()}`,
            ...effectivePayload,
            createdBy: actor?.userId || 'DEMO-USR',
            createdByName: actor?.nama || 'Pengguna Demo',
            createdAt: nowIso,
          };
        } else if (action === 'requestLoan') {
          syntheticResult = {
            pinjamId: `DEMO-PNJ-${Date.now()}`,
            ...effectivePayload,
            pemohonId: actor?.userId || 'DEMO-USR',
            namaPemohon: actor?.nama || 'Pengguna Demo',
            status: 'Menunggu',
            createdAt: nowIso,
          };
        } else if (action === 'requestAtk') {
          syntheticResult = {
            reqId: `DEMO-ATK-${Date.now()}`,
            ...effectivePayload,
            pemohonId: actor?.userId || 'DEMO-USR',
            namaPemohon: actor?.nama || 'Pengguna Demo',
            status: 'Menunggu',
            createdAt: nowIso,
          };
        } else if (action === 'updateProfile') {
          const allowedPatch: Record<string, unknown> = {};
          if (effectivePayload.username !== undefined) {
            allowedPatch.username = String(effectivePayload.username ?? '').trim().toLowerCase();
          }
          if (effectivePayload.email !== undefined) {
            allowedPatch.email = String(effectivePayload.email ?? '').trim().toLowerCase();
          }
          if (effectivePayload.noWa !== undefined) {
            allowedPatch.noWa = String(effectivePayload.noWa ?? '').trim().replace(/[\s\-()+]/g, '');
          }
          if (effectivePayload.avatarUrl !== undefined) {
            allowedPatch.avatarUrl = String(effectivePayload.avatarUrl ?? '');
          }
          syntheticResult = { ...(actor || {}), ...allowedPatch };
        } else if (
          action === 'changePassword' ||
          action === 'manageUser' ||
          action === 'savePushSubscription' ||
          action === 'sendTestPush'
        ) {
          throw new Error('Aksi keamanan/notifikasi eksternal dinonaktifkan dalam Mode Demo.');
        }

        setSnapshot((prev) => applyMutationToSnapshot(prev, action, effectivePayload, syntheticResult));
        if (action === 'updateProfile' && syntheticResult && typeof syntheticResult === 'object') {
          const updatedUsr = normalizeUserAccount(syntheticResult);
          if (updatedUsr) {
            currentUserRef.current = updatedUsr;
            setCurrentUser(updatedUsr);
          }
        }
        return syntheticResult as T;
      }

      try {
        const result = await callPintuApi<T>(action, effectivePayload, token, forceLocal);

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
          }
        } else if (action === 'manageUser' && String(payload.mode || '') === 'update' && currentUser?.userId === String(payload.userId || '')) {
          const updatedSelf = normalizeUserAccount(result);
          if (updatedSelf) {
            setCurrentUser(updatedSelf);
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
          'getVapidPublicKey',
          'savePushSubscription',
          'removePushSubscription',
          'getMyPushSubscriptions',
          'sendTestPush',
        ]);
        if (!noBgRefreshActions.has(action)) {
          const immediateSync =
            action === 'importPokBelanja' ||
            (action === 'saveAgenda' && Boolean(payload.butuhMobil)) ||
            (action === 'updateAgendaStatus' &&
              payload.vehicleAction !== undefined &&
              String(payload.vehicleAction) !== 'keep') ||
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
          tokenRef.current = null;
          currentUserRef.current = null;
          setToken(null);
          setCurrentUser(null);
          setAuthModalMode('login');
          if (token || currentUser) {
            throw new Error('Sesi login Anda telah berakhir atau tidak valid di server. Silakan login kembali.');
          }
        }
        throw err;
      }
    },
    [token, currentUser, applyMutationToSnapshot, persistOfflineCache, scheduleBackgroundRefresh],
  );

  const runPushRoleSync = useCallback(
    async (activeTok: string | null, opts?: { warnOnError?: boolean; force?: boolean }): Promise<boolean> => {
      if (!activeTok) {
        setPushSyncStatus('idle');
        setPushSyncError('');
        return true;
      }
      const now = Date.now();
      if (!opts?.force && now - lastPushSyncAtRef.current < 1500) {
        return true;
      }
      lastPushSyncAtRef.current = now;
      setPushSyncStatus('syncing');
      setPushSyncError('');
      const res = await syncActivePushSubscriptionWithRetry(activeTok, {
        maxAttempts: 3,
        retryDelayMs: 600,
      });
      if (tokenRef.current !== activeTok) {
        return res.ok;
      }
      if (!res.ok) {
        setPushSyncStatus('error');
        setPushSyncError(res.error || 'Gagal menyinkronkan peran notifikasi push.');
        if (opts?.warnOnError) {
          notify(
            'error',
            'Sinkronisasi peran notifikasi push belum berhasil. Coba tekan "Sinkronkan Ulang" di ikon lonceng atau menu Profil.',
          );
        }
        return false;
      }
      setPushSyncStatus(res.synced ? 'synced' : 'idle');
      setPushSyncError('');
      return true;
    },
    [notify],
  );

  const retryPushSync = useCallback(async () => {
    const ok = await runPushRoleSync(tokenRef.current, { warnOnError: true, force: true });
    if (ok) {
      notify('success', 'Peran notifikasi push perangkat berhasil disinkronkan.');
    }
    return ok;
  }, [runPushRoleSync, notify]);

  // Auto-sync push subscription role on session restore, tab focus, and network reconnect
  useEffect(() => {
    if (!token || !currentUser || isSekelikGuest(currentUser)) {
      setPushSyncStatus('idle');
      setPushSyncError('');
      return;
    }
    void runPushRoleSync(token, { warnOnError: false });

    const handleOnlineOrVisible = () => {
      if (document.visibilityState === 'hidden') return;
      if (tokenRef.current) {
        void runPushRoleSync(tokenRef.current, { warnOnError: false });
      }
    };
    window.addEventListener('online', handleOnlineOrVisible);
    document.addEventListener('visibilitychange', handleOnlineOrVisible);
    return () => {
      window.removeEventListener('online', handleOnlineOrVisible);
      document.removeEventListener('visibilitychange', handleOnlineOrVisible);
    };
  }, [token, currentUser?.userId, currentUser?.roles?.[0], runPushRoleSync]);

  const loginUser = useCallback(
    async (username: string, password: string, role?: UserRole): Promise<LoginStepResult> => {
      const pushSub = await getCurrentPushPayloadIfSubscribed().catch(() => null);
      const res = await callPintuApi<{
        token?: string;
        user?: UserAccount;
        requiresRoleSelection?: boolean;
        roleSelectionToken?: string;
        availableRoles?: UserRole[];
        userPreview?: { nama: string; username: string; unitId: string; avatarUrl?: string };
      }>('login', {
        username,
        password,
        role: role || undefined,
        requireRoleChoice: !role,
        ...(pushSub ? { pushEndpoint: pushSub.endpoint, pushSub } : {}),
      });
      if (res.requiresRoleSelection && res.roleSelectionToken && Array.isArray(res.availableRoles)) {
        const cleanedRoles = normalizeUserRoles(res.availableRoles, ['Pegawai']);
        return {
          requiresRoleSelection: true,
          roleSelectionToken: res.roleSelectionToken,
          availableRoles: cleanedRoles,
          userPreview: res.userPreview || { nama: username, username, unitId: '' },
        };
      }
      const normalizedUser = normalizeUserAccount(res.user);
      if (!normalizedUser || !res.token) {
        throw new Error('Data akun pengguna tidak valid.');
      }
      if (isDemoModeRef.current) {
        isDemoModeRef.current = false;
        setIsDemoMode(false);
        setDemoTourOpen(false);
        realSessionRef.current = { token: null, user: null, snapshot: null };
      }
      tokenRef.current = res.token;
      currentUserRef.current = normalizedUser;
      setToken(res.token);
      setCurrentUser(normalizedUser);
      setAuthModalMode(null);
      notify('success', `Selamat datang, ${normalizedUser.nama} (${normalizedUser.roles[0] || normalizedUser.roles.join(', ')})`);
      void runPushRoleSync(res.token, { warnOnError: true, force: true });
      return { requiresRoleSelection: false };
    },
    [notify, runPushRoleSync],
  );

  const loginWithGoogle = useCallback(
    async (options?: {
      signal?: AbortSignal;
      onStage?: (stage: 'popup' | 'verify') => void;
      preAuthResult?: GoogleSignInPopupResult;
    }): Promise<GoogleLoginStepResult> => {
      let authResult: GoogleSignInPopupResult;
      if (options?.preAuthResult) {
        authResult = options.preAuthResult;
      } else {
        options?.onStage?.('popup');
        authResult = await signInWithGooglePopup({
          signal: options?.signal,
          timeoutMs: 45000,
        });
      }

      options?.onStage?.('verify');
      // Jangan menahan login hingga 3 detik menunggu SW push pada cold start PWA;
      // runPushRoleSync() di bawah akan menyinkronkan push di latar belakang setelah login.
      const pushSub = await Promise.race([
        getCurrentPushPayloadIfSubscribed().catch(() => null),
        new Promise<null>((resolve) => setTimeout(() => resolve(null), 350)),
      ]);

      const res = await callPintuApi<{
        token?: string;
        user?: UserAccount;
        requiresRoleSelection?: boolean;
        roleSelectionToken?: string;
        availableRoles?: UserRole[];
        userPreview?: { nama: string; username: string; unitId: string; avatarUrl?: string };
        needsRegistration?: boolean;
        googleProfile?: { email: string; nama: string; avatarUrl: string };
      }>(
        'loginWithGoogle',
        {
          idToken: authResult.idToken,
          requireRoleChoice: true,
          ...(pushSub ? { pushEndpoint: pushSub.endpoint, pushSub } : {}),
        },
        null,
        false,
        {
          timeoutMs: 30000,
          signal: options?.signal,
        },
      );

      if (res.needsRegistration && res.googleProfile) {
        return {
          status: 'needs_registration',
          idToken: authResult.idToken,
          email: String(res.googleProfile.email || authResult.email || '').trim().toLowerCase(),
          nama: String(res.googleProfile.nama || authResult.displayName || '').trim(),
          avatarUrl: String(res.googleProfile.avatarUrl || authResult.photoURL || '').trim(),
        };
      }

      if (res.requiresRoleSelection && res.roleSelectionToken && Array.isArray(res.availableRoles)) {
        const cleanedRoles = normalizeUserRoles(res.availableRoles, ['Pegawai']);
        return {
          status: 'role_selection',
          roleSelectionToken: res.roleSelectionToken,
          availableRoles: cleanedRoles,
          userPreview: res.userPreview || {
            nama: authResult.displayName || authResult.email,
            username: authResult.email,
            unitId: '',
          },
        };
      }

      const normalizedUser = normalizeUserAccount(res.user);
      if (!normalizedUser || !res.token) {
        throw new Error('Data akun pengguna tidak valid.');
      }
      if (isDemoModeRef.current) {
        isDemoModeRef.current = false;
        setIsDemoMode(false);
        setDemoTourOpen(false);
        realSessionRef.current = { token: null, user: null, snapshot: null };
      }
      tokenRef.current = res.token;
      currentUserRef.current = normalizedUser;
      setToken(res.token);
      setCurrentUser(normalizedUser);
      setAuthModalMode(null);
      notify(
        'success',
        `Selamat datang, ${normalizedUser.nama} (${normalizedUser.roles[0] || normalizedUser.roles.join(', ')})`,
      );
      void runPushRoleSync(res.token, { warnOnError: true, force: true });
      return { status: 'logged_in' };
    },
    [notify, runPushRoleSync],
  );

  const completeRoleLogin = useCallback(
    async (roleSelectionToken: string, role: UserRole) => {
      const pushSub = await getCurrentPushPayloadIfSubscribed().catch(() => null);
      const res = await callPintuApi<{ token: string; user: UserAccount }>('login', {
        roleSelectionToken,
        role,
        ...(pushSub ? { pushEndpoint: pushSub.endpoint, pushSub } : {}),
      });
      const normalizedUser = normalizeUserAccount(res.user);
      if (!normalizedUser || !res.token) {
        throw new Error('Data akun pengguna tidak valid.');
      }
      tokenRef.current = res.token;
      currentUserRef.current = normalizedUser;
      setToken(res.token);
      setCurrentUser(normalizedUser);
      setAuthModalMode(null);
      notify('success', `Selamat datang, ${normalizedUser.nama} (${normalizedUser.roles[0] || role})`);
      void runPushRoleSync(res.token, { warnOnError: true, force: true });
    },
    [notify, runPushRoleSync],
  );

  const claimInitialAdmin = useCallback(
    async (password: string, username?: string) => {
      const pushSub = await getCurrentPushPayloadIfSubscribed().catch(() => null);
      const res = await callPintuApi<{ token: string; user: UserAccount }>('claimInitialAdmin', {
        password,
        username: username || undefined,
        ...(pushSub ? { pushEndpoint: pushSub.endpoint, pushSub } : {}),
      });
      const normalizedUser = normalizeUserAccount(res.user);
      if (!normalizedUser) {
        throw new Error('Data akun Admin tidak valid.');
      }
      if (isDemoModeRef.current) {
        isDemoModeRef.current = false;
        setIsDemoMode(false);
        setDemoTourOpen(false);
        realSessionRef.current = { token: null, user: null, snapshot: null };
      }
      tokenRef.current = res.token;
      currentUserRef.current = normalizedUser;
      setToken(res.token);
      setCurrentUser(normalizedUser);
      setAuthModalMode(null);
      notify('success', `Aktivasi Admin berhasil. Selamat datang, ${normalizedUser.nama}.`);
      void runPushRoleSync(res.token, { warnOnError: true, force: true });
    },
    [notify, runPushRoleSync],
  );

  const startDemoMode = useCallback(
    (initialRole: UserRole = 'Pimpinan Tingkat 1', openTour = true) => {
      if (!isDemoModeRef.current) {
        realSessionRef.current = {
          token: tokenRef.current,
          user: currentUserRef.current,
          snapshot,
        };
      }
      const demoSnap = createDemoSandboxSnapshot();
      const demoUser = createDemoUserForRole(initialRole);
      isDemoModeRef.current = true;
      setIsDemoMode(true);
      setDemoTourOpen(openTour);
      tokenRef.current = null;
      currentUserRef.current = demoUser;
      setToken(null);
      setCurrentUser(demoUser);
      setSnapshot(demoSnap);
      setSyncError(null);
      setIsLoading(false);
      setIsSyncing(false);
      setAuthModalMode(null);
      setActiveMenuState('dashboard');
      notify('info', `Mode Demo aktif (${initialRole}). Semua perubahan bersifat simulasi lokal.`);
    },
    [notify, snapshot],
  );

  const switchDemoRole = useCallback(
    (role: UserRole, targetMenu?: MenuId) => {
      if (!isDemoModeRef.current) return;
      const demoUser = createDemoUserForRole(role);
      currentUserRef.current = demoUser;
      setCurrentUser(demoUser);
      setActiveMenuState((prevMenu) => {
        if (targetMenu && canAccessMenu(demoUser, targetMenu)) return targetMenu;
        return canAccessMenu(demoUser, prevMenu) ? prevMenu : 'dashboard';
      });
      notify('success', `Peran demo beralih ke ${role}.`);
    },
    [notify],
  );

  const resetDemoData = useCallback(() => {
    if (!isDemoModeRef.current) return;
    setSnapshot(createDemoSandboxSnapshot());
    notify('info', 'Data simulasi demo direset ke kondisi awal.');
  }, [notify]);

  const exitDemoMode = useCallback(() => {
    if (!isDemoModeRef.current) return;
    const saved = realSessionRef.current;
    realSessionRef.current = { token: null, user: null, snapshot: null };
    isDemoModeRef.current = false;
    setIsDemoMode(false);
    setDemoTourOpen(false);
    tokenRef.current = saved.token;
    currentUserRef.current = saved.user;
    setToken(saved.token);
    setCurrentUser(saved.user);
    setSnapshot(saved.snapshot || sanitizeSnapshotForSekelik(createKanwilSeedData()));
    setActiveMenuState('dashboard');
    setAuthModalMode(null);
    notify('info', 'Keluar dari Mode Demo. Kembali ke aplikasi normal.');
    void (async () => {
      try {
        const fresh = await callPintuApi<PintuDatabaseSnapshot>('bootstrapCore', {}, saved.token);
        const normalized = normalizeSnapshot(fresh);
        setSnapshot(saved.user ? normalized : sanitizeSnapshotForSekelik(normalized));
      } catch {
        // ignore background reload error
      }
    })();
  }, [notify]);

  const switchUserRole = useCallback(
    async (role: UserRole) => {
      if (isDemoModeRef.current) {
        switchDemoRole(role);
        return;
      }
      if (!currentUser && !token) {
        throw new Error('Silakan login terlebih dahulu.');
      }
      const pushSub = await getCurrentPushPayloadIfSubscribed().catch(() => null);
      const res = await callPintuApi<{ token: string; user: UserAccount }>(
        'switchRole',
        {
          role,
          ...(pushSub ? { pushEndpoint: pushSub.endpoint, pushSub } : {}),
        },
        token,
      );
      const normalizedUser = normalizeUserAccount(res.user);
      if (!normalizedUser) {
        throw new Error('Data peran pengguna tidak valid.');
      }
      tokenRef.current = res.token;
      currentUserRef.current = normalizedUser;
      setToken(res.token);
      setCurrentUser(normalizedUser);
      setActiveMenuState((prevMenu) => (canAccessMenu(normalizedUser, prevMenu) ? prevMenu : 'dashboard'));
      notify('success', `Peran aktif beralih ke ${normalizedUser.roles[0] || normalizedUser.roles.join(', ')}.`);
      void runPushRoleSync(res.token, { warnOnError: true, force: true });
    },
    [token, currentUser, notify, runPushRoleSync, switchDemoRole],
  );

  const logoutUser = useCallback(() => {
    if (isDemoModeRef.current) {
      exitDemoMode();
      return;
    }
    const activeTok = token;
    restRequestIdRef.current += 1;
    tokenRef.current = null;
    currentUserRef.current = null;
    setToken(null);
    setCurrentUser(null);
    setPushSyncStatus('idle');
    setPushSyncError('');
    setSnapshot((prev) => sanitizeSnapshotForSekelik(prev));
    setActiveMenuState('dashboard');
    setPeminjamanPrefill(null);
    setAuthModalMode(null);
    notify('info', 'Anda telah keluar. Kembali ke mode tamu Sekelik.');
    void signOutFirebaseQuietly();
    void (async () => {
      const endpoint = await getCurrentPushEndpoint().catch(() => '');
      try {
        await callPintuApi('logout', endpoint ? { endpoint } : {}, activeTok);
      } catch {
        // ignore logout errors
      }
      try {
        const snap = await callPintuApi<PintuDatabaseSnapshot>('bootstrapCore', {}, null);
        setSnapshot(sanitizeSnapshotForSekelik(normalizeSnapshot(snap)));
      } catch {
        // ignore bootstrap errors
      }
    })();
  }, [token, notify]);

  return (
    <PintuContext.Provider
      value={{
        snapshot,
        currentUser,
        token,
        isLoading,
        isSyncing,
        syncError,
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
        peminjamanPrefill,
        setPeminjamanPrefill,
        pendingFocusRecordId,
        setPendingFocusRecordId,
        clearPendingFocusRecordId,
        authModalMode,
        setAuthModalMode,
        refreshData,
        performAction,
        loginUser,
        loginWithGoogle,
        completeRoleLogin,
        claimInitialAdmin,
        switchUserRole,
        logoutUser,
        notify,
        toasts,
        dismissToast,
        pushSyncStatus,
        pushSyncError,
        retryPushSync,
        isDemoMode,
        demoTourOpen,
        setDemoTourOpen,
        startDemoMode,
        switchDemoRole,
        resetDemoData,
        exitDemoMode,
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

import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  Building2,
  CalendarRange,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  ClipboardCopy,
  Clock,
  Database,
  Download,
  ExternalLink,
  Eye,
  EyeOff,
  FileSpreadsheet,
  GripVertical,
  History,
  LayoutGrid,
  Mail,
  Monitor,
  Moon,
  Palette,
  Pencil,
  PlugZap,
  Plus,
  RefreshCw,
  RotateCcw,
  Search,
  Shield,
  SlidersHorizontal,
  Sun,
  Trash2,
  Upload,
  UserCheck,
  UserPlus,
  X,
} from 'lucide-react';
import { ModalShell, PaginationControls, StatusLabel } from '../components/CommonUI';
import { GoogleAlertsRssSettings } from '../components/GoogleAlertsRssSettings';
import { PegawaiSelectField } from '../components/PegawaiSelectField';
import { PegawaiSyncPreviewModal } from '../components/PegawaiSyncPreviewModal';
import { usePintu } from '../context/PintuContext';
import { fetchGasScriptBundle, testGasEndpoint } from '../services/pintuApi';
import {
  downloadAtkTemplate,
  exportAtkWorkbook,
  parseAtkSpreadsheet,
  type AtkStockImportMode,
  type ParsedAtkWorkbookResult,
} from '../utils/atkExcel';
import type {
  ATKMasterItem,
  Driver,
  JenisKepegawaian,
  KategoriKegiatan,
  Kendaraan,
  PegawaiRecord,
  PengaturanSubmenuId,
  PeralatanElektronik,
  PortalAppColorKey,
  PortalAppIconKey,
  PortalAppKategori,
  PortalAppLink,
  Ruangan,
  RumahDinas,
  ThemeMode,
  UnitKerja,
  UserAccount,
  UserRole,
} from '../types/pintu';
import {
  buildPeriodFilteredBackup,
  resolveBackupPeriod,
  type BackupPeriodMode,
  type LastBackupRecord,
} from '../utils/backup';
import {
  downloadCsv,
  formatTanggalIndo,
  getTodayWib,
  paginateList,
  safeExternalUrl,
} from '../utils/formatters';
import {
  buildPegawaiByNipMap,
  computePegawaiToUserSyncPreview,
  computeUserPegawaiLinkStatus,
  inferJenisKepegawaian,
  isNonAsnUser,
  normalizeNipKey,
  resolveUnitIdForPegawai,
  suggestUsernameFromNama,
} from '../utils/pegawaiUserLink';
import {
  PORTAL_APP_COLOR_OPTIONS,
  PORTAL_APP_ICON_OPTIONS,
  reorderPortalAppsList,
  resolvePortalAppIcon,
  resolvePortalAppTheme,
} from '../utils/portalApps';
import { ALL_ROLES, canManageMedia, hasRole } from '../utils/rbac';
import { APP_COLOR_THEMES, deriveSecondaryColor, normalizeHex } from '../utils/theme';

const LAST_BACKUP_STORAGE_KEY = 'pintu_last_backup_info';

const TABS: Array<{ id: PengaturanSubmenuId; label: string }> = [
  { id: 'konfigurasi', label: 'Konfigurasi & GAS' },
  { id: 'user-audit', label: 'User & Audit' },
  { id: 'kendaraan-peralatan', label: 'Kendaraan, Alat & Driver' },
  { id: 'stok-atk', label: 'Stok ATK' },
  { id: 'rumah-dinas-master', label: 'Rumah Dinas' },
  { id: 'kategori-agenda', label: 'Kategori Agenda' },
  { id: 'daftar-ruangan', label: 'Daftar Ruangan' },
  { id: 'wa-organisasi', label: 'WA, Pejabat & Unit' },
  { id: 'portal-aplikasi', label: 'Portal Aplikasi Terkait' },
  { id: 'google-alerts-rss', label: 'Google Alerts RSS' },
  { id: 'backup-data', label: 'Pencadangan Data' },
  { id: 'panduan-setup', label: 'Panduan & Checklist' },
];

function findMatchingPegawai(
  list: PegawaiRecord[],
  nip?: string | null,
  nama?: string | null,
): PegawaiRecord | null {
  const nipKey = normalizeNipKey(nip);
  if (nipKey) {
    const byNip = list.find((p) => normalizeNipKey(p.nip) === nipKey);
    if (byNip) return byNip;
  }
  const nameKey = String(nama || '').trim().toLowerCase();
  if (nameKey) {
    const byName = list.find((p) => p.nama.trim().toLowerCase() === nameKey);
    if (byName) return byName;
  }
  return null;
}

export const PengaturanView: React.FC = () => {
  const {
    snapshot,
    currentUser,
    setActiveMenu,
    pengaturanSubmenu,
    setPengaturanSubmenu,
    themeMode,
    setThemeMode,
    resolvedTheme,
    systemPrefersDark,
    setColorThemePreview,
    performAction,
    refreshData,
    notify,
  } = usePintu();
  const isAdmin = hasRole(currentUser, 'Admin');

  // Config state
  const [namaInstansi, setNamaInstansi] = useState(snapshot.config.namaInstansi);
  const [tagline, setTagline] = useState(snapshot.config.tagline);
  const [gasUrl, setGasUrl] = useState(snapshot.config.gasWebAppUrl);
  const [modeKoneksi, setModeKoneksi] = useState<'sandbox' | 'gas'>(snapshot.config.modeKoneksi);
  const [temaWarna, setTemaWarna] = useState(snapshot.config.temaWarna || 'navy-gold');
  const [warnaUtama, setWarnaUtama] = useState(snapshot.config.warnaUtama || '#092653');
  const [warnaSekunder, setWarnaSekunder] = useState(snapshot.config.warnaSekunder || '#183D6B');
  const [warnaAksen, setWarnaAksen] = useState(snapshot.config.warnaAksen || '#D9AA43');
  const [savingColorTheme, setSavingColorTheme] = useState(false);
  const [savingConfig, setSavingConfig] = useState(false);
  const [testingGas, setTestingGas] = useState(false);
  const [busyUserId, setBusyUserId] = useState<string | null>(null);
  const [gasBundle, setGasBundle] = useState<Array<{ name: string; content: string }>>([]);
  const [selectedGasFile, setSelectedGasFile] = useState<string>('');
  const [copiedFile, setCopiedFile] = useState<string>('');
  const [smtpStatus, setSmtpStatus] = useState<{
    configured: boolean;
    host: string;
    port: number;
    senderMasked: string;
    missingVars: string[];
  } | null>(null);
  const [smtpTestEmail, setSmtpTestEmail] = useState('');
  const [smtpTesting, setSmtpTesting] = useState(false);

  // User & Audit filtering & mobile layout state
  const [userPage, setUserPage] = useState(1);
  const [auditPage, setAuditPage] = useState(1);
  const [userAuditMobileTab, setUserAuditMobileTab] = useState<'users' | 'audit'>('users');
  const [userSearch, setUserSearch] = useState('');
  const [userStatusFilter, setUserStatusFilter] = useState<'Semua' | 'Aktif' | 'Menunggu Persetujuan' | 'Nonaktif'>('Semua');
  const [expandedRoleUserId, setExpandedRoleUserId] = useState<string | null>(null);
  const [auditSearch, setAuditSearch] = useState('');
  const [auditModuleFilter, setAuditModuleFilter] = useState('ALL');
  const [authLogPage, setAuthLogPage] = useState(1);
  const [authLogSearch, setAuthLogSearch] = useState('');
  const [authLogFilter, setAuthLogFilter] = useState<'ALL' | 'RESET' | 'FAILED'>('ALL');
  const [refreshingLogs, setRefreshingLogs] = useState(false);

  // Master inputs (R/U/H untuk Kendaraan, Peralatan, Driver, ATK, Rumah Dinas, Kategori, Ruangan)
  const [editingCar, setEditingCar] = useState<Kendaraan | null>(null);
  const [carKode, setCarKode] = useState('');
  const [carNopol, setCarNopol] = useState('');
  const [carMerk, setCarMerk] = useState('');
  const [carKapasitas, setCarKapasitas] = useState(7);
  const [carBbm, setCarBbm] = useState(13.5);
  const [carStatus, setCarStatus] = useState<Kendaraan['status']>('Tersedia');
  const [carSubmitting, setCarSubmitting] = useState(false);
  const [kendaraanPage, setKendaraanPage] = useState(1);

  const [editingAlat, setEditingAlat] = useState<PeralatanElektronik | null>(null);
  const [alatKode, setAlatKode] = useState('');
  const [alatNama, setAlatNama] = useState('');
  const [alatKat, setAlatKat] = useState<PeralatanElektronik['kategori']>('Laptop');
  const [alatKondisi, setAlatKondisi] = useState<PeralatanElektronik['kondisi']>('Baik');
  const [alatStatus, setAlatStatus] = useState<PeralatanElektronik['status']>('Tersedia');
  const [alatSubmitting, setAlatSubmitting] = useState(false);
  const [alatPage, setAlatPage] = useState(1);
  const [alatSearch, setAlatSearch] = useState('');
  const [alatKategoriFilter, setAlatKategoriFilter] = useState<'ALL' | PeralatanElektronik['kategori']>('ALL');
  const [alatKondisiFilter, setAlatKondisiFilter] = useState<'ALL' | PeralatanElektronik['kondisi']>('ALL');
  const [alatStatusFilter, setAlatStatusFilter] = useState<'ALL' | PeralatanElektronik['status']>('ALL');
  const [alatFilterOpen, setAlatFilterOpen] = useState(false);

  const [editingDriver, setEditingDriver] = useState<Driver | null>(null);
  const [deleteTargetDriver, setDeleteTargetDriver] = useState<Driver | null>(null);
  const [driverNama, setDriverNama] = useState('');
  const [driverNoWa, setDriverNoWa] = useState('');
  const [driverStatus, setDriverStatus] = useState<Driver['status']>('Siaga');
  const [driverSubmitting, setDriverSubmitting] = useState(false);
  const [driverPage, setDriverPage] = useState(1);

  const [editingAtk, setEditingAtk] = useState<ATKMasterItem | null>(null);
  const [atkKode, setAtkKode] = useState('');
  const [atkNama, setAtkNama] = useState('');
  const [atkSatuan, setAtkSatuan] = useState('Rim');
  const [atkStok, setAtkStok] = useState(20);
  const [atkStokMin, setAtkStokMin] = useState(5);
  const [atkSubmitting, setAtkSubmitting] = useState(false);
  const [busyAtkStockId, setBusyAtkStockId] = useState<string | null>(null);
  const [atkImportOpen, setAtkImportOpen] = useState(false);
  const [atkImportMode, setAtkImportMode] = useState<AtkStockImportMode>('set');
  const [atkImportFileName, setAtkImportFileName] = useState('');
  const [atkImportResult, setAtkImportResult] = useState<ParsedAtkWorkbookResult | null>(null);
  const [atkImportError, setAtkImportError] = useState('');
  const [atkImportParsing, setAtkImportParsing] = useState(false);
  const [atkImportSubmitting, setAtkImportSubmitting] = useState(false);
  const [atkPage, setAtkPage] = useState(1);

  const [editingRumdin, setEditingRumdin] = useState<RumahDinas | null>(null);
  const [rumdinKode, setRumdinKode] = useState('');
  const [rumdinNama, setRumdinNama] = useState('');
  const [rumdinAlamat, setRumdinAlamat] = useState('');
  const [rumdinTipe, setRumdinTipe] = useState('Tipe C / 90 m²');
  const [rumdinStatusKondisi, setRumdinStatusKondisi] = useState<RumahDinas['statusKondisi']>('Baik/Layak Huni');
  const [rumdinSubmitting, setRumdinSubmitting] = useState(false);
  const [rumdinPage, setRumdinPage] = useState(1);

  const [editingKat, setEditingKat] = useState<KategoriKegiatan | null>(null);
  const [katNama, setKatNama] = useState('');
  const [katWarna, setKatWarna] = useState('#092653');
  const [katDeskripsi, setKatDeskripsi] = useState('');
  const [katSubmitting, setKatSubmitting] = useState(false);
  const [kategoriPage, setKategoriPage] = useState(1);

  const [editingRoom, setEditingRoom] = useState<Ruangan | null>(null);
  const [roomNama, setRoomNama] = useState('');
  const [roomKap, setRoomKap] = useState(20);
  const [roomLokasi, setRoomLokasi] = useState('');
  const [roomVirtualDefault, setRoomVirtualDefault] = useState(false);
  const [roomSubmitting, setRoomSubmitting] = useState(false);

  const [deleteMasterTarget, setDeleteMasterTarget] = useState<{
    collection: 'kendaraan' | 'peralatan' | 'atkMaster' | 'rumahDinas' | 'kategoriKegiatan' | 'ruangan';
    idField: string;
    idValue: string;
    title: string;
    subtitle: string;
    label: string;
  } | null>(null);
  const [deletingMaster, setDeletingMaster] = useState(false);

  // WA & Penandatangan (terhubung ke Data Pegawai sebagai single source)
  const [signerPegawaiId, setSignerPegawaiId] = useState('');
  const [signerNama, setSignerNama] = useState(snapshot.config.pejabatPenandatanganNama);
  const [signerNip, setSignerNip] = useState(snapshot.config.pejabatPenandatanganNip);
  const [signerJabatan, setSignerJabatan] = useState(snapshot.config.pejabatPenandatanganJabatan);
  const [newWaPegawaiId, setNewWaPegawaiId] = useState('');
  const [newWaNama, setNewWaNama] = useState('');
  const [newWaJabatan, setNewWaJabatan] = useState('');
  const [newWaNo, setNewWaNo] = useState('');

  // Portal Aplikasi Terkait
  const [editingPortalApp, setEditingPortalApp] = useState<PortalAppLink | null>(null);
  const [portalAppNama, setPortalAppNama] = useState('');
  const [portalAppUrl, setPortalAppUrl] = useState('');
  const [portalAppKategori, setPortalAppKategori] = useState<PortalAppKategori>('Persuratan & Tata Usaha');
  const [portalAppIkon, setPortalAppIkon] = useState<PortalAppIconKey>('auto');
  const [portalAppWarna, setPortalAppWarna] = useState<PortalAppColorKey>('auto');
  const [portalAppDeskripsi, setPortalAppDeskripsi] = useState('');
  const [portalAppAktif, setPortalAppAktif] = useState(true);
  const [portalAppTamu, setPortalAppTamu] = useState(false);
  const [portalAppSaving, setPortalAppSaving] = useState(false);
  const [draggingPortalId, setDraggingPortalId] = useState<string | null>(null);
  const [dragOverPortalId, setDragOverPortalId] = useState<string | null>(null);

  // Checklist pengujian interaktif
  const [checkedTests, setCheckedTests] = useState<Record<number, boolean>>({});

  // Modal Rekam / Ubah / Hapus User (Admin only)
  const [userModalOpen, setUserModalOpen] = useState(false);
  const [editingUser, setEditingUser] = useState<UserAccount | null>(null);
  const [deleteTargetUser, setDeleteTargetUser] = useState<UserAccount | null>(null);
  const [userSubmitting, setUserSubmitting] = useState(false);
  const [userNama, setUserNama] = useState('');
  const [userUsername, setUserUsername] = useState('');
  const [userEmail, setUserEmail] = useState('');
  const [userNip, setUserNip] = useState('');
  const [userJenisKepegawaian, setUserJenisKepegawaian] = useState<JenisKepegawaian>('ASN');
  const [userJabatan, setUserJabatan] = useState('');
  const [userUnitId, setUserUnitId] = useState('UNIT-UMUM');
  const [userNoWa, setUserNoWa] = useState('');
  const [userStatus, setUserStatus] = useState<UserAccount['statusAkun']>('Aktif');
  const [userRoles, setUserRoles] = useState<UserRole[]>(['Pegawai']);
  const [userPassword, setUserPassword] = useState('');
  const [showUserPassword, setShowUserPassword] = useState(false);
  const [userLinkFilter, setUserLinkFilter] = useState<'Semua' | 'linked' | 'non-asn' | 'unlinked'>('Semua');
  const [syncModalOpen, setSyncModalOpen] = useState(false);
  const [syncingUsers, setSyncingUsers] = useState(false);

  // Modal Rekam / Ubah / Hapus Struktur Unit Kerja & Pimpinan Aktif
  const [unitModalOpen, setUnitModalOpen] = useState(false);
  const [editingUnit, setEditingUnit] = useState<UnitKerja | null>(null);
  const [deleteTargetUnit, setDeleteTargetUnit] = useState<UnitKerja | null>(null);
  const [unitSubmitting, setUnitSubmitting] = useState(false);
  const [unitKode, setUnitKode] = useState('');
  const [unitNama, setUnitNama] = useState('');
  const [unitTingkat, setUnitTingkat] = useState<1 | 2>(2);
  const [unitPimpinanPegawaiId, setUnitPimpinanPegawaiId] = useState('');
  const [unitNamaPimpinan, setUnitNamaPimpinan] = useState('');
  const [unitNipPimpinan, setUnitNipPimpinan] = useState('');
  const [unitJabatanPimpinan, setUnitJabatanPimpinan] = useState('');

  // Periode Pencadangan Data
  const todayWib = getTodayWib();
  const [backupPeriodMode, setBackupPeriodMode] = useState<BackupPeriodMode>('semua');
  const [backupStartDate, setBackupStartDate] = useState(`${todayWib.slice(0, 4)}-01-01`);
  const [backupEndDate, setBackupEndDate] = useState(todayWib);
  const [lastBackupInfo, setLastBackupInfo] = useState<LastBackupRecord | null>(() => {
    try {
      const raw = localStorage.getItem(LAST_BACKUP_STORAGE_KEY);
      return raw ? (JSON.parse(raw) as LastBackupRecord) : null;
    } catch {
      return null;
    }
  });

  const resolvedBackupPeriod = useMemo(
    () => resolveBackupPeriod(snapshot, backupPeriodMode, backupStartDate, backupEndDate, todayWib),
    [snapshot, backupPeriodMode, backupStartDate, backupEndDate, todayWib],
  );

  const periodBackupPreview = useMemo(
    () =>
      buildPeriodFilteredBackup(
        snapshot,
        resolvedBackupPeriod,
        currentUser?.nama || 'Pengguna PINTU',
      ),
    [snapshot, resolvedBackupPeriod, currentUser?.nama],
  );

  useEffect(() => {
    if (pengaturanSubmenu === 'konfigurasi' && gasBundle.length === 0) {
      fetchGasScriptBundle()
        .then((files) => {
          setGasBundle(files);
          if (files[0]) setSelectedGasFile(files[0].name);
        })
        .catch(() => {});
    }
  }, [pengaturanSubmenu, gasBundle.length]);

  useEffect(() => {
    if (pengaturanSubmenu === 'konfigurasi' && isAdmin) {
      performAction<{
        configured: boolean;
        host: string;
        port: number;
        senderMasked: string;
        missingVars: string[];
      }>('getSmtpStatus', {})
        .then((res) => {
          if (res) setSmtpStatus(res);
        })
        .catch(() => {});
      if (!smtpTestEmail && currentUser?.email) {
        setSmtpTestEmail(currentUser.email);
      }
    }
  }, [pengaturanSubmenu, isAdmin, currentUser?.email, performAction, smtpTestEmail]);

  useEffect(() => {
    setNamaInstansi(snapshot.config.namaInstansi);
    setTagline(snapshot.config.tagline);
    setGasUrl(snapshot.config.gasWebAppUrl);
    setModeKoneksi(snapshot.config.modeKoneksi);
    setTemaWarna(snapshot.config.temaWarna || 'navy-gold');
    setWarnaUtama(snapshot.config.warnaUtama || '#092653');
    setWarnaSekunder(snapshot.config.warnaSekunder || deriveSecondaryColor(snapshot.config.warnaUtama || '#092653'));
    setWarnaAksen(snapshot.config.warnaAksen || '#D9AA43');
  }, [snapshot.config]);

  const applyAndSaveColorTheme = async (next: {
    temaWarna: string;
    warnaUtama: string;
    warnaSekunder: string;
    warnaAksen: string;
    label?: string;
  }) => {
    const primary = normalizeHex(next.warnaUtama, '#092653');
    const secondary = normalizeHex(next.warnaSekunder, deriveSecondaryColor(primary));
    const accent = normalizeHex(next.warnaAksen, '#D9AA43');

    setTemaWarna(next.temaWarna);
    setWarnaUtama(primary);
    setWarnaSekunder(secondary);
    setWarnaAksen(accent);
    setColorThemePreview({
      temaWarna: next.temaWarna,
      warnaUtama: primary,
      warnaSekunder: secondary,
      warnaAksen: accent,
    });

    if (!isAdmin) {
      notify('info', `Pratinjau tema warna "${next.label || 'Kustom'}" diterapkan untuk sesi ini.`);
      return;
    }

    setSavingColorTheme(true);
    try {
      await performAction('updateConfig', {
        temaWarna: next.temaWarna,
        warnaUtama: primary,
        warnaSekunder: secondary,
        warnaAksen: accent,
      });
      notify('success', `Tema warna "${next.label || 'Kustom'}" berhasil diterapkan dan disimpan.`);
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Gagal menyimpan tema warna aplikasi.');
    } finally {
      setSavingColorTheme(false);
    }
  };

  const handleSaveConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isAdmin) {
      notify('error', 'Hanya akun dengan peran Admin yang dapat menyimpan konfigurasi aplikasi.');
      return;
    }
    setSavingConfig(true);
    try {
      await performAction('updateConfig', {
        namaInstansi,
        tagline,
        gasWebAppUrl: gasUrl,
        modeKoneksi,
        temaWarna,
        warnaUtama,
        warnaSekunder,
        warnaAksen,
      });
      notify('success', 'Konfigurasi aplikasi berhasil disimpan.');
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Gagal menyimpan konfigurasi.');
    } finally {
      setSavingConfig(false);
    }
  };

  const handleTestGas = async () => {
    setTestingGas(true);
    try {
      const res = await testGasEndpoint(gasUrl);
      if (res.ok) {
        const pingData = res.data as { resetAuditReady?: boolean; emailBridgeReady?: boolean } | undefined;
        if (pingData?.resetAuditReady === true && pingData?.emailBridgeReady === true) {
          notify('success', 'Endpoint Google Apps Script aktif dan sudah mendukung jembatan Gmail SMTP serta audit reset terbaru.');
        } else if (pingData?.resetAuditReady === true) {
          notify(
            'info',
            'Endpoint Google Apps Script aktif dan memiliki fungsi cekKuotaDanIzinEmail, namun perbarui 03_AuthService.gs & 06_Code.gs untuk mengaktifkan jembatan Gmail SMTP.',
          );
        } else {
          notify(
            'info',
            'Endpoint Google Apps Script aktif, tetapi belum mendeteksi skrip 03_AuthService.gs & 06_Code.gs terbaru (fungsi cekKuotaDanIzinEmail belum terdeteksi di deployment aktif).',
          );
        }
      } else {
        notify('error', res.error || 'Endpoint GAS gagal diuji.');
      }
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Gagal menguji koneksi GAS.');
    } finally {
      setTestingGas(false);
    }
  };

  const handleTestSmtpEmail = async () => {
    const cleanEmail = smtpTestEmail.trim().toLowerCase();
    if (!cleanEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      notify('error', 'Masukkan alamat email tujuan uji coba yang valid.');
      return;
    }
    setSmtpTesting(true);
    try {
      const res = await performAction<{ sent?: boolean; to?: string; message?: string }>('testSmtpEmail', {
        toEmail: cleanEmail,
      });
      notify('success', res?.message || `Email uji coba berhasil dikirim ke ${cleanEmail}.`);
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Pengujian Gmail SMTP gagal.');
    } finally {
      setSmtpTesting(false);
    }
  };

  const handleReloadGasBundle = async () => {
    try {
      const files = await fetchGasScriptBundle();
      setGasBundle(files);
      if (files.length > 0 && !files.some((f) => f.name === selectedGasFile)) {
        setSelectedGasFile(files[0].name);
      }
      notify('success', 'Daftar berkas skrip GAS berhasil dimuat ulang.');
    } catch {
      notify('error', 'Gagal memuat ulang berkas skrip GAS.');
    }
  };

  const handleDownloadGasFile = (name: string, content: string) => {
    const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = name;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  };

  const handleToggleUserRole = async (userId: string, currentRoles: UserRole[], role: UserRole) => {
    if (!isAdmin) {
      notify('error', 'Hanya Admin yang dapat mengubah peran pengguna.');
      return;
    }
    if (busyUserId === userId) return;
    const next = currentRoles.includes(role)
      ? currentRoles.filter((r) => r !== role)
      : [...currentRoles, role];
    if (next.length === 0) {
      notify('error', 'Setiap pengguna minimal harus memiliki 1 peran.');
      return;
    }
    setBusyUserId(userId);
    try {
      await performAction('manageUser', { mode: 'update', userId, roles: next });
      notify('success', 'Peran pengguna diperbarui.');
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Gagal memperbarui peran.');
    } finally {
      setBusyUserId(null);
    }
  };

  const handleUserStatus = async (userId: string, statusAkun: 'Aktif' | 'Nonaktif') => {
    if (!isAdmin) {
      notify('error', 'Hanya Admin yang dapat mengubah status akun.');
      return;
    }
    if (busyUserId === userId) return;
    const targetUser = snapshot.users.find((u) => u.userId === userId);
    const isApprovingPending = targetUser?.statusAkun === 'Menunggu Persetujuan' && statusAkun === 'Aktif';
    setBusyUserId(userId);
    try {
      const res = (await performAction('manageUser', {
        mode: 'update',
        userId,
        statusAkun,
        appOrigin: typeof window !== 'undefined' ? window.location.origin : '',
      })) as {
        email?: string;
        approvalEmailSent?: boolean;
        approvalEmailError?: string;
        approvalEmailRecipient?: string;
        approvalEmailSkippedReason?: string;
      } | null;

      if (isApprovingPending && res?.approvalEmailSent) {
        notify(
          'success',
          `Akun ${targetUser?.nama || ''} disetujui dan email pemberitahuan dikirim ke ${res.approvalEmailRecipient || targetUser?.email || 'email terdaftar'}.`,
        );
      } else if (isApprovingPending && res?.approvalEmailError) {
        notify(
          'info',
          `Akun ${targetUser?.nama || ''} disetujui, namun email pemberitahuan gagal dikirim: ${res.approvalEmailError}`,
        );
      } else if (isApprovingPending && res?.approvalEmailSkippedReason) {
        notify(
          'info',
          `Akun ${targetUser?.nama || ''} disetujui. ${res.approvalEmailSkippedReason}`,
        );
      } else {
        notify('success', `Status akun diperbarui menjadi ${statusAkun}.`);
      }
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Gagal memperbarui akun.');
    } finally {
      setBusyUserId(null);
    }
  };

  const openCreateUserModal = () => {
    if (!isAdmin) {
      notify('error', 'Hanya Admin yang dapat merekam akun pengguna.');
      return;
    }
    setEditingUser(null);
    setUserNama('');
    setUserUsername('');
    setUserEmail('');
    setUserNip('');
    setUserJenisKepegawaian('ASN');
    setUserJabatan('Pelaksana');
    setUserUnitId(snapshot.unitKerja[0]?.unitId || 'UNIT-UMUM');
    setUserNoWa('');
    setUserStatus('Aktif');
    setUserRoles(['Pegawai']);
    setUserPassword('');
    setShowUserPassword(false);
    setUserModalOpen(true);
  };

  const openEditUserModal = (user: UserAccount) => {
    if (!isAdmin) {
      notify('error', 'Hanya Admin yang dapat mengubah akun pengguna.');
      return;
    }
    setEditingUser(user);
    setUserNama(String(user.nama ?? ''));
    setUserUsername(String(user.username ?? ''));
    setUserEmail(String(user.email ?? ''));
    setUserNip(String(user.nip ?? ''));
    setUserJenisKepegawaian(inferJenisKepegawaian(user));
    setUserJabatan(String(user.jabatan ?? ''));
    setUserUnitId(String(user.unitId ?? '') || snapshot.unitKerja[0]?.unitId || 'UNIT-UMUM');
    setUserNoWa(String(user.noWa ?? ''));
    setUserStatus(user.statusAkun);
    setUserRoles(user.roles.length > 0 ? user.roles : ['Pegawai']);
    setUserPassword('');
    setShowUserPassword(false);
    setUserModalOpen(true);
  };

  const handlePickPegawaiForUser = (pegawaiId: string) => {
    if (!pegawaiId) return;
    const found = (snapshot.dataPegawai || []).find((p) => p.pegawaiId === pegawaiId);
    if (!found) return;
    setUserJenisKepegawaian('ASN');
    setUserNip(String(found.nip ?? ''));
    setUserNama(String(found.nama ?? ''));
    setUserJabatan(String(found.jabatan ?? ''));
    const resolvedUnitId = resolveUnitIdForPegawai(found, snapshot.unitKerja);
    if (resolvedUnitId) setUserUnitId(resolvedUnitId);
    if (!editingUser && !String(userUsername ?? '').trim()) {
      const suggested = suggestUsernameFromNama(String(found.nama ?? ''));
      if (suggested) setUserUsername(suggested);
    }
  };

  const handleConfirmSyncUsers = async () => {
    if (!isAdmin) return;
    setSyncingUsers(true);
    try {
      const res = (await performAction('syncUsersFromPegawai', {})) as {
        syncedCount?: number;
        skippedNonAsnCount?: number;
        skippedUnmatchedCount?: number;
      } | null;
      const synced = res?.syncedCount ?? 0;
      const skippedNonAsn = res?.skippedNonAsnCount ?? 0;
      notify(
        'success',
        synced > 0
          ? `Berhasil menyinkronkan ${synced} akun ASN dari Data Pegawai${skippedNonAsn > 0 ? ` (${skippedNonAsn} Non-ASN dilewati)` : ''}.`
          : 'Tidak ada akun ASN yang perlu disinkronkan.',
      );
      setSyncModalOpen(false);
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Gagal menyinkronkan data user dari Data Pegawai.');
    } finally {
      setSyncingUsers(false);
    }
  };

  const handleToggleFormRole = (role: UserRole) => {
    setUserRoles((prev) =>
      prev.includes(role) ? prev.filter((r) => r !== role) : [...prev, role],
    );
  };

  const handleSubmitUserForm = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isAdmin) {
      notify('error', 'Hanya Admin yang dapat mengelola akun pengguna.');
      return;
    }
    const cleanNama = String(userNama ?? '').trim();
    const cleanUsername = String(userUsername ?? '').trim().toLowerCase();
    const cleanEmail = String(userEmail ?? '').trim().toLowerCase();
    const cleanNip = String(userNip ?? '').trim() || '-';
    const cleanJabatan = String(userJabatan ?? '').trim() || 'Pegawai';
    const cleanNoWa = String(userNoWa ?? '').trim();
    const cleanPassword = String(userPassword ?? '');

    if (!cleanNama || !cleanUsername || !cleanEmail) {
      notify('error', 'Nama, username, dan email wajib diisi.');
      return;
    }
    if (userRoles.length === 0) {
      notify('error', 'Pilih minimal 1 peran untuk pengguna.');
      return;
    }
    if (!editingUser && cleanPassword.length < 6) {
      notify('error', 'Kata sandi wajib diisi minimal 6 karakter.');
      return;
    }
    if (editingUser && cleanPassword.length > 0 && cleanPassword.length < 6) {
      notify('error', 'Kata sandi baru minimal 6 karakter.');
      return;
    }

    setUserSubmitting(true);
    try {
      if (editingUser) {
        const isApprovingPending = editingUser.statusAkun === 'Menunggu Persetujuan' && userStatus === 'Aktif';
        const res = (await performAction('manageUser', {
          mode: 'update',
          userId: editingUser.userId,
          nama: cleanNama,
          username: cleanUsername,
          email: cleanEmail,
          nip: cleanNip,
          jenisKepegawaian: userJenisKepegawaian,
          jabatan: cleanJabatan,
          unitId: userUnitId,
          noWa: cleanNoWa,
          statusAkun: userStatus,
          roles: userRoles,
          appOrigin: typeof window !== 'undefined' ? window.location.origin : '',
          ...(cleanPassword ? { newPassword: cleanPassword } : {}),
        })) as {
          approvalEmailSent?: boolean;
          approvalEmailError?: string;
          approvalEmailRecipient?: string;
          approvalEmailSkippedReason?: string;
        } | null;

        if (isApprovingPending && res?.approvalEmailSent) {
          notify(
            'success',
            `Akun ${cleanNama} disetujui dan email pemberitahuan dikirim ke ${res.approvalEmailRecipient || cleanEmail}.`,
          );
        } else if (isApprovingPending && res?.approvalEmailError) {
          notify(
            'info',
            `Data pengguna ${cleanNama} disimpan & disetujui, namun email gagal dikirim: ${res.approvalEmailError}`,
          );
        } else if (isApprovingPending && res?.approvalEmailSkippedReason) {
          notify(
            'info',
            `Akun ${cleanNama} disetujui. ${res.approvalEmailSkippedReason}`,
          );
        } else {
          notify('success', `Data pengguna ${cleanNama} berhasil diperbarui.`);
        }
      } else {
        await performAction('manageUser', {
          mode: 'create',
          nama: cleanNama,
          username: cleanUsername,
          email: cleanEmail,
          nip: cleanNip,
          jenisKepegawaian: userJenisKepegawaian,
          jabatan: cleanJabatan,
          unitId: userUnitId,
          noWa: cleanNoWa || undefined,
          statusAkun: userStatus,
          roles: userRoles,
          password: cleanPassword,
        });
        notify('success', `Akun pengguna ${cleanNama} berhasil direkam.`);
      }
      setUserModalOpen(false);
      setEditingUser(null);
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Gagal menyimpan data pengguna.');
    } finally {
      setUserSubmitting(false);
    }
  };

  const handleConfirmDeleteUser = async () => {
    if (!isAdmin || !deleteTargetUser) return;
    setUserSubmitting(true);
    try {
      await performAction('manageUser', { mode: 'delete', userId: deleteTargetUser.userId });
      notify('success', `Akun ${deleteTargetUser.nama} berhasil dihapus.`);
      setDeleteTargetUser(null);
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Gagal menghapus akun.');
    } finally {
      setUserSubmitting(false);
    }
  };

  useEffect(() => {
    const matched = findMatchingPegawai(
      snapshot.dataPegawai || [],
      snapshot.config.pejabatPenandatanganNip,
      snapshot.config.pejabatPenandatanganNama,
    );
    setSignerPegawaiId(matched?.pegawaiId || '');
    setSignerNama(snapshot.config.pejabatPenandatanganNama);
    setSignerNip(snapshot.config.pejabatPenandatanganNip);
    setSignerJabatan(snapshot.config.pejabatPenandatanganJabatan);
  }, [
    snapshot.config.pejabatPenandatanganNama,
    snapshot.config.pejabatPenandatanganNip,
    snapshot.config.pejabatPenandatanganJabatan,
    snapshot.dataPegawai,
  ]);

  const handleSelectWaPegawai = (nextId: string, matched: PegawaiRecord | null) => {
    setNewWaPegawaiId(nextId);
    if (!matched) {
      setNewWaNama('');
      setNewWaJabatan('');
      return;
    }
    setNewWaNama(matched.nama);
    setNewWaJabatan(matched.jabatan || 'Pelaksana TURT');
    // Isi otomatis nomor WA bila tersedia pada akun user dengan NIP/nama yang sama
    const nipKey = normalizeNipKey(matched.nip);
    const nameKey = matched.nama.trim().toLowerCase();
    const matchedUser =
      (nipKey
        ? snapshot.users.find((u) => normalizeNipKey(u.nip) === nipKey && Boolean(String(u.noWa ?? '').trim()))
        : undefined) ||
      snapshot.users.find(
        (u) => String(u.nama ?? '').trim().toLowerCase() === nameKey && Boolean(String(u.noWa ?? '').trim()),
      );
    if (matchedUser?.noWa !== undefined && matchedUser?.noWa !== null && String(matchedUser.noWa).trim()) {
      setNewWaNo(String(matchedUser.noWa));
    }
  };

  const handleSelectSignerPegawai = (nextId: string, matched: PegawaiRecord | null) => {
    setSignerPegawaiId(nextId);
    if (!matched) {
      return;
    }
    setSignerNama(matched.nama);
    setSignerNip(matched.nip || '-');
    if (matched.jabatan) {
      setSignerJabatan(matched.jabatan);
    }
  };

  const handleSelectUnitPimpinan = (nextId: string, matched: PegawaiRecord | null) => {
    setUnitPimpinanPegawaiId(nextId);
    if (!matched) {
      return;
    }
    setUnitNamaPimpinan(matched.nama);
    setUnitNipPimpinan(matched.nip || '-');
    setUnitJabatanPimpinan(
      matched.jabatan || (unitNama.trim() ? `Kepala ${unitNama.trim()}` : ''),
    );
  };

  const openCreateUnitModal = () => {
    if (!isAdmin) {
      notify('error', 'Hanya Admin yang dapat merekam unit kerja baru.');
      return;
    }
    setEditingUnit(null);
    setUnitKode('');
    setUnitNama('');
    setUnitTingkat(2);
    setUnitPimpinanPegawaiId('');
    setUnitNamaPimpinan('');
    setUnitNipPimpinan('');
    setUnitJabatanPimpinan('');
    setUnitModalOpen(true);
  };

  const openEditUnitModal = (unit: UnitKerja) => {
    if (!isAdmin) {
      notify('error', 'Hanya Admin yang dapat mengubah unit kerja.');
      return;
    }
    const matched = findMatchingPegawai(
      snapshot.dataPegawai || [],
      unit.nipPimpinan,
      unit.namaPimpinan,
    );
    setEditingUnit(unit);
    setUnitKode(unit.kodeUnit);
    setUnitNama(unit.namaUnit);
    setUnitTingkat(unit.tingkatPimpinan);
    setUnitPimpinanPegawaiId(matched?.pegawaiId || '');
    setUnitNamaPimpinan(unit.namaPimpinan);
    setUnitNipPimpinan(unit.nipPimpinan || '');
    setUnitJabatanPimpinan(unit.jabatanPimpinan || '');
    setUnitModalOpen(true);
  };

  const handleSubmitUnitForm = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isAdmin) {
      notify('error', 'Hanya Admin yang dapat mengelola struktur unit kerja.');
      return;
    }
    if (!unitKode.trim() || !unitNama.trim() || !unitNamaPimpinan.trim()) {
      notify('error', 'Kode unit, nama unit kerja, dan pimpinan aktif (dari Data Pegawai) wajib diisi.');
      return;
    }

    setUnitSubmitting(true);
    try {
      const recordPayload: UnitKerja = {
        unitId: editingUnit ? editingUnit.unitId : `UNIT-${Date.now()}`,
        kodeUnit: unitKode.trim().toUpperCase(),
        namaUnit: unitNama.trim(),
        tingkatPimpinan: unitTingkat,
        namaPimpinan: unitNamaPimpinan.trim(),
        nipPimpinan: unitNipPimpinan.trim() || '-',
        jabatanPimpinan: unitJabatanPimpinan.trim() || `Kepala ${unitNama.trim()}`,
      };

      if (editingUnit) {
        await performAction('saveMasterRecord', {
          collection: 'unitKerja',
          dbKey: 'DB_CORE',
          sheetName: 'UnitKerja',
          op: 'update',
          idField: 'unitId',
          idValue: editingUnit.unitId,
          record: recordPayload,
        });
        notify('success', `Unit kerja ${recordPayload.namaUnit} berhasil diperbarui.`);
      } else {
        await performAction('saveMasterRecord', {
          collection: 'unitKerja',
          dbKey: 'DB_CORE',
          sheetName: 'UnitKerja',
          op: 'add',
          idField: 'unitId',
          record: recordPayload,
        });
        notify('success', `Unit kerja ${recordPayload.namaUnit} berhasil direkam.`);
      }
      setUnitModalOpen(false);
      setEditingUnit(null);
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Gagal menyimpan data unit kerja.');
    } finally {
      setUnitSubmitting(false);
    }
  };

  const handleConfirmDeleteUnit = async () => {
    if (!isAdmin || !deleteTargetUnit) return;
    setUnitSubmitting(true);
    try {
      await performAction('saveMasterRecord', {
        collection: 'unitKerja',
        dbKey: 'DB_CORE',
        sheetName: 'UnitKerja',
        op: 'delete',
        idField: 'unitId',
        idValue: deleteTargetUnit.unitId,
      });
      notify('success', `Unit kerja ${deleteTargetUnit.namaUnit} berhasil dihapus.`);
      setDeleteTargetUnit(null);
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Gagal menghapus unit kerja.');
    } finally {
      setUnitSubmitting(false);
    }
  };

  const resetCarForm = () => {
    setEditingCar(null);
    setCarKode('');
    setCarNopol('');
    setCarMerk('');
    setCarKapasitas(7);
    setCarBbm(13.5);
    setCarStatus('Tersedia');
  };

  const startEditCar = (car: Kendaraan) => {
    setEditingCar(car);
    setCarKode(car.kode || '');
    setCarNopol(car.nopol || '');
    setCarMerk(car.merkJenis || '');
    setCarKapasitas(Number(car.kapasitas) || 7);
    setCarBbm(Number(car.konsumsiBbmKmPerLiter) || 13.5);
    setCarStatus(car.status || 'Tersedia');
  };

  const handleSubmitCar = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanNopol = carNopol.trim().toUpperCase();
    const cleanMerk = carMerk.trim();
    if (!cleanNopol) {
      notify('error', 'Nomor polisi kendaraan wajib diisi.');
      return;
    }
    if (!cleanMerk) {
      notify('error', 'Merk & jenis kendaraan wajib diisi.');
      return;
    }
    const cleanKap = Math.max(1, Number(carKapasitas) || 7);
    const cleanBbm = Math.max(1, Number(carBbm) || 13.5);
    const cleanKode = carKode.trim().toUpperCase() || `MOB-${snapshot.kendaraan.length + 1}`;
    setCarSubmitting(true);
    try {
      if (editingCar) {
        await performAction('saveMasterRecord', {
          collection: 'kendaraan',
          op: 'update',
          idField: 'kendaraanId',
          idValue: editingCar.kendaraanId,
          record: {
            kendaraanId: editingCar.kendaraanId,
            kode: cleanKode,
            nopol: cleanNopol,
            merkJenis: cleanMerk,
            kapasitas: cleanKap,
            status: carStatus,
            konsumsiBbmKmPerLiter: cleanBbm,
          },
        });
        notify('success', `Data kendaraan ${cleanNopol} berhasil diperbarui.`);
      } else {
        await performAction('saveMasterRecord', {
          collection: 'kendaraan',
          op: 'add',
          idField: 'kendaraanId',
          record: {
            kendaraanId: `KND-${Date.now()}`,
            kode: cleanKode,
            nopol: cleanNopol,
            merkJenis: cleanMerk,
            kapasitas: cleanKap,
            status: carStatus,
            konsumsiBbmKmPerLiter: cleanBbm,
          },
        });
        notify('success', `Kendaraan ${cleanNopol} berhasil direkam.`);
      }
      resetCarForm();
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Gagal menyimpan data kendaraan.');
    } finally {
      setCarSubmitting(false);
    }
  };

  const resetAlatForm = () => {
    setEditingAlat(null);
    setAlatKode('');
    setAlatNama('');
    setAlatKat('Laptop');
    setAlatKondisi('Baik');
    setAlatStatus('Tersedia');
  };

  const startEditAlat = (alat: PeralatanElektronik) => {
    setEditingAlat(alat);
    setAlatKode(alat.kode || '');
    setAlatNama(alat.namaAlat || '');
    setAlatKat(alat.kategori || 'Laptop');
    setAlatKondisi(alat.kondisi || 'Baik');
    setAlatStatus(alat.status || 'Tersedia');
  };

  const handleSubmitAlat = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanNama = alatNama.trim();
    if (!cleanNama) {
      notify('error', 'Nama & tipe peralatan wajib diisi.');
      return;
    }
    const cleanKode = alatKode.trim().toUpperCase() || `ELK-${snapshot.peralatan.length + 1}`;
    setAlatSubmitting(true);
    try {
      if (editingAlat) {
        await performAction('saveMasterRecord', {
          collection: 'peralatan',
          op: 'update',
          idField: 'alatId',
          idValue: editingAlat.alatId,
          record: {
            alatId: editingAlat.alatId,
            kode: cleanKode,
            namaAlat: cleanNama,
            kategori: alatKat,
            kondisi: alatKondisi,
            status: alatStatus,
          },
        });
        notify('success', `Data peralatan ${cleanNama} berhasil diperbarui.`);
      } else {
        await performAction('saveMasterRecord', {
          collection: 'peralatan',
          op: 'add',
          idField: 'alatId',
          record: {
            alatId: `ALT-${Date.now()}`,
            kode: cleanKode,
            namaAlat: cleanNama,
            kategori: alatKat,
            kondisi: alatKondisi,
            status: alatStatus,
          },
        });
        notify('success', `Peralatan ${cleanNama} berhasil direkam.`);
      }
      resetAlatForm();
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Gagal menyimpan data peralatan.');
    } finally {
      setAlatSubmitting(false);
    }
  };

  const resetAtkForm = () => {
    setEditingAtk(null);
    setAtkKode('');
    setAtkNama('');
    setAtkSatuan('Rim');
    setAtkStok(20);
    setAtkStokMin(5);
  };

  const startEditAtk = (item: ATKMasterItem) => {
    setEditingAtk(item);
    setAtkKode(item.kode || '');
    setAtkNama(item.namaBarang || '');
    setAtkSatuan(item.satuan || 'Rim');
    setAtkStok(Number(item.stokSaatIni) || 0);
    setAtkStokMin(Number(item.stokMinimal) || 0);
  };

  const handleSubmitAtk = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanNama = atkNama.trim();
    const cleanSatuan = atkSatuan.trim() || 'Pcs';
    if (!cleanNama) {
      notify('error', 'Nama barang ATK wajib diisi.');
      return;
    }
    const cleanKode = atkKode.trim().toUpperCase() || `ATK-${snapshot.atkMaster.length + 1}`;
    const cleanStok = Math.max(0, Number(atkStok) || 0);
    const cleanMin = Math.max(0, Number(atkStokMin) || 0);
    setAtkSubmitting(true);
    try {
      if (editingAtk) {
        await performAction('saveMasterRecord', {
          collection: 'atkMaster',
          op: 'update',
          idField: 'atkId',
          idValue: editingAtk.atkId,
          record: {
            atkId: editingAtk.atkId,
            kode: cleanKode,
            namaBarang: cleanNama,
            satuan: cleanSatuan,
            stokSaatIni: cleanStok,
            stokMinimal: cleanMin,
          },
        });
        notify('success', `Item ATK ${cleanNama} berhasil diperbarui.`);
      } else {
        await performAction('saveMasterRecord', {
          collection: 'atkMaster',
          op: 'add',
          idField: 'atkId',
          record: {
            atkId: `ATK-${Date.now()}`,
            kode: cleanKode,
            namaBarang: cleanNama,
            satuan: cleanSatuan,
            stokSaatIni: cleanStok,
            stokMinimal: cleanMin,
          },
        });
        notify('success', `Item ATK ${cleanNama} berhasil direkam.`);
      }
      resetAtkForm();
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Gagal menyimpan data item ATK.');
    } finally {
      setAtkSubmitting(false);
    }
  };

  const handleQuickAddAtkStock = async (item: ATKMasterItem) => {
    setBusyAtkStockId(item.atkId);
    try {
      await performAction('saveMasterRecord', {
        collection: 'atkMaster',
        op: 'update',
        idField: 'atkId',
        idValue: item.atkId,
        record: { stokSaatIni: item.stokSaatIni + 10 },
      });
      if (editingAtk?.atkId === item.atkId) {
        setAtkStok(item.stokSaatIni + 10);
      }
      notify('success', `Stok ${item.namaBarang} +10 ${item.satuan} berhasil ditambahkan.`);
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Gagal menambah stok ATK.');
    } finally {
      setBusyAtkStockId(null);
    }
  };

  const resetAtkImport = () => {
    setAtkImportFileName('');
    setAtkImportResult(null);
    setAtkImportError('');
    setAtkImportMode('set');
  };

  const handleAtkExcelFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setAtkImportError('');
    setAtkImportParsing(true);
    try {
      const parsed = await parseAtkSpreadsheet(file, snapshot.atkMaster);
      if (parsed.rows.length === 0) {
        setAtkImportResult(parsed);
        setAtkImportError('Tidak ditemukan baris ATK yang valid untuk diimpor. Periksa peringatan di bawah atau gunakan template.');
      } else {
        setAtkImportFileName(file.name);
        setAtkImportResult(parsed);
      }
    } catch (err) {
      setAtkImportResult(null);
      setAtkImportFileName('');
      setAtkImportError(err instanceof Error ? err.message : 'Gagal membaca file Excel.');
    } finally {
      setAtkImportParsing(false);
    }
  };

  const handleConfirmAtkBulkImport = async () => {
    if (!atkImportResult || atkImportResult.rows.length === 0) return;
    setAtkImportSubmitting(true);
    try {
      const res = await performAction<{
        atkMaster?: ATKMasterItem[];
        addedCount?: number;
        updatedCount?: number;
        skippedCount?: number;
      }>('bulkImportAtkMaster', {
        stockMode: atkImportMode,
        items: atkImportResult.rows.map((r) => ({
          kode: r.kode,
          namaBarang: r.namaBarang,
          satuan: r.satuan,
          stokSaatIni: r.stokSaatIni,
          stokMinimal: r.stokMinimal,
          hasStokMinimal: r.hasStokMinimal,
        })),
      });
      const added = Number(res?.addedCount ?? atkImportResult.addCount);
      const updated = Number(res?.updatedCount ?? atkImportResult.updateCount);
      notify(
        'success',
        `Impor Excel ATK selesai: ${added} item baru dan ${updated} item diperbarui.`,
      );
      setAtkImportOpen(false);
      resetAtkImport();
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Gagal menyimpan hasil impor Excel ATK.');
    } finally {
      setAtkImportSubmitting(false);
    }
  };

  const resetRumdinForm = () => {
    setEditingRumdin(null);
    setRumdinKode('');
    setRumdinNama('');
    setRumdinAlamat('');
    setRumdinTipe('Tipe C / 90 m²');
    setRumdinStatusKondisi('Baik/Layak Huni');
  };

  const startEditRumdin = (r: RumahDinas) => {
    setEditingRumdin(r);
    setRumdinKode(r.kodeRumah || '');
    setRumdinNama(r.namaRumah || '');
    setRumdinAlamat(r.alamat || '');
    setRumdinTipe(r.tipe || 'Tipe C / 90 m²');
    const normalizedKondisi: RumahDinas['statusKondisi'] =
      r.statusKondisi === 'Layak Huni'
        ? 'Baik/Layak Huni'
        : r.statusKondisi === 'Renovasi'
          ? 'Rusak Ringan'
          : r.statusKondisi || 'Baik/Layak Huni';
    setRumdinStatusKondisi(normalizedKondisi);
  };

  const handleSubmitRumdin = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanNama = rumdinNama.trim();
    if (!cleanNama) {
      notify('error', 'Nama rumah dinas wajib diisi.');
      return;
    }
    const cleanKode = rumdinKode.trim().toUpperCase() || `RD-${snapshot.rumahDinas.length + 1}`;
    const cleanAlamat = rumdinAlamat.trim() || 'Bandar Lampung';
    const cleanTipe = rumdinTipe.trim() || 'Tipe C / 90 m²';
    setRumdinSubmitting(true);
    try {
      if (editingRumdin) {
        await performAction('saveMasterRecord', {
          collection: 'rumahDinas',
          op: 'update',
          idField: 'rumdinId',
          idValue: editingRumdin.rumdinId,
          record: {
            rumdinId: editingRumdin.rumdinId,
            kodeRumah: cleanKode,
            namaRumah: cleanNama,
            alamat: cleanAlamat,
            tipe: cleanTipe,
            statusKondisi: rumdinStatusKondisi,
          },
        });
        notify('success', `Data rumah dinas ${cleanNama} berhasil diperbarui.`);
      } else {
        await performAction('saveMasterRecord', {
          collection: 'rumahDinas',
          op: 'add',
          idField: 'rumdinId',
          record: {
            rumdinId: `RMD-${Date.now()}`,
            kodeRumah: cleanKode,
            namaRumah: cleanNama,
            alamat: cleanAlamat,
            tipe: cleanTipe,
            statusKondisi: rumdinStatusKondisi,
          },
        });
        notify('success', `Rumah dinas ${cleanNama} berhasil direkam.`);
      }
      resetRumdinForm();
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Gagal menyimpan data rumah dinas.');
    } finally {
      setRumdinSubmitting(false);
    }
  };

  const resetKatForm = () => {
    setEditingKat(null);
    setKatNama('');
    setKatWarna('#092653');
    setKatDeskripsi('');
  };

  const startEditKat = (kat: KategoriKegiatan) => {
    setEditingKat(kat);
    setKatNama(kat.namaKategori || '');
    setKatWarna(kat.kodeWarna || '#092653');
    setKatDeskripsi(kat.deskripsi || '');
  };

  const handleSubmitKat = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanNama = katNama.trim();
    if (!cleanNama) {
      notify('error', 'Nama kategori kegiatan wajib diisi.');
      return;
    }
    setKatSubmitting(true);
    try {
      if (editingKat) {
        await performAction('saveMasterRecord', {
          collection: 'kategoriKegiatan',
          op: 'update',
          idField: 'kategoriId',
          idValue: editingKat.kategoriId,
          record: {
            kategoriId: editingKat.kategoriId,
            namaKategori: cleanNama,
            kodeWarna: katWarna || '#092653',
            deskripsi: katDeskripsi.trim(),
          },
        });
        notify('success', `Kategori ${cleanNama} berhasil diperbarui.`);
      } else {
        await performAction('saveMasterRecord', {
          collection: 'kategoriKegiatan',
          op: 'add',
          idField: 'kategoriId',
          record: {
            kategoriId: `KAT-${Date.now()}`,
            namaKategori: cleanNama,
            kodeWarna: katWarna || '#092653',
            deskripsi: katDeskripsi.trim(),
          },
        });
        notify('success', `Kategori ${cleanNama} berhasil direkam.`);
      }
      resetKatForm();
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Gagal menyimpan kategori kegiatan.');
    } finally {
      setKatSubmitting(false);
    }
  };

  const resetRoomForm = () => {
    setEditingRoom(null);
    setRoomNama('');
    setRoomKap(20);
    setRoomLokasi('');
    setRoomVirtualDefault(false);
  };

  const startEditRoom = (room: Ruangan) => {
    setEditingRoom(room);
    setRoomNama(room.namaRuangan || '');
    setRoomKap(Number(room.kapasitas) || 20);
    setRoomLokasi(room.lokasi || '');
    setRoomVirtualDefault(Boolean(room.isVirtualDefault));
  };

  const handleSubmitRoom = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanNama = roomNama.trim();
    if (!cleanNama) {
      notify('error', 'Nama ruangan rapat wajib diisi.');
      return;
    }
    const cleanKap = Math.max(1, Number(roomKap) || 20);
    const cleanLokasi = roomLokasi.trim() || 'Gedung Utama';
    setRoomSubmitting(true);
    try {
      if (editingRoom) {
        await performAction('saveMasterRecord', {
          collection: 'ruangan',
          op: 'update',
          idField: 'ruanganId',
          idValue: editingRoom.ruanganId,
          record: {
            ruanganId: editingRoom.ruanganId,
            namaRuangan: cleanNama,
            kapasitas: cleanKap,
            lokasi: cleanLokasi,
            isVirtualDefault: roomVirtualDefault,
          },
        });
        notify('success', `Data ruangan ${cleanNama} berhasil diperbarui.`);
      } else {
        await performAction('saveMasterRecord', {
          collection: 'ruangan',
          op: 'add',
          idField: 'ruanganId',
          record: {
            ruanganId: `RNG-${Date.now()}`,
            namaRuangan: cleanNama,
            kapasitas: cleanKap,
            lokasi: cleanLokasi,
            isVirtualDefault: roomVirtualDefault,
          },
        });
        notify('success', `Ruangan ${cleanNama} berhasil direkam.`);
      }
      resetRoomForm();
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Gagal menyimpan data ruangan.');
    } finally {
      setRoomSubmitting(false);
    }
  };

  const handleConfirmDeleteMaster = async () => {
    if (!deleteMasterTarget) return;
    setDeletingMaster(true);
    try {
      await performAction('saveMasterRecord', {
        collection: deleteMasterTarget.collection,
        op: 'delete',
        idField: deleteMasterTarget.idField,
        idValue: deleteMasterTarget.idValue,
      });
      if (deleteMasterTarget.collection === 'kendaraan' && editingCar?.kendaraanId === deleteMasterTarget.idValue) {
        resetCarForm();
      } else if (deleteMasterTarget.collection === 'peralatan' && editingAlat?.alatId === deleteMasterTarget.idValue) {
        resetAlatForm();
      } else if (deleteMasterTarget.collection === 'atkMaster' && editingAtk?.atkId === deleteMasterTarget.idValue) {
        resetAtkForm();
      } else if (deleteMasterTarget.collection === 'rumahDinas' && editingRumdin?.rumdinId === deleteMasterTarget.idValue) {
        resetRumdinForm();
      } else if (
        deleteMasterTarget.collection === 'kategoriKegiatan' &&
        editingKat?.kategoriId === deleteMasterTarget.idValue
      ) {
        resetKatForm();
      } else if (deleteMasterTarget.collection === 'ruangan' && editingRoom?.ruanganId === deleteMasterTarget.idValue) {
        resetRoomForm();
      }
      notify('success', `${deleteMasterTarget.label} berhasil dihapus.`);
      setDeleteMasterTarget(null);
    } catch (err) {
      notify('error', err instanceof Error ? err.message : `Gagal menghapus ${deleteMasterTarget.label}.`);
    } finally {
      setDeletingMaster(false);
    }
  };

  const resetDriverForm = () => {
    setEditingDriver(null);
    setDriverNama('');
    setDriverNoWa('');
    setDriverStatus('Siaga');
  };

  const startEditDriver = (drv: Driver) => {
    setEditingDriver(drv);
    setDriverNama(drv.nama || '');
    setDriverNoWa(drv.noWa || '');
    setDriverStatus(drv.status || 'Siaga');
  };

  const handleSubmitDriver = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanNama = driverNama.trim();
    const cleanNoWa = driverNoWa.trim();
    if (!cleanNama) {
      notify('error', 'Nama driver wajib diisi.');
      return;
    }
    if (!cleanNoWa) {
      notify('error', 'Nomor WhatsApp driver wajib diisi.');
      return;
    }
    setDriverSubmitting(true);
    try {
      if (editingDriver) {
        await performAction('saveMasterRecord', {
          collection: 'drivers',
          op: 'update',
          idField: 'driverId',
          idValue: editingDriver.driverId,
          record: {
            driverId: editingDriver.driverId,
            nama: cleanNama,
            noWa: cleanNoWa,
            status: driverStatus,
          },
        });
        notify('success', `Data driver ${cleanNama} berhasil diperbarui.`);
      } else {
        await performAction('saveMasterRecord', {
          collection: 'drivers',
          op: 'add',
          idField: 'driverId',
          record: {
            driverId: `DRV-${Date.now()}`,
            nama: cleanNama,
            noWa: cleanNoWa,
            status: driverStatus,
          },
        });
        notify('success', `Driver ${cleanNama} berhasil direkam.`);
      }
      resetDriverForm();
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Gagal menyimpan data driver.');
    } finally {
      setDriverSubmitting(false);
    }
  };

  const handleConfirmDeleteDriver = async () => {
    if (!deleteTargetDriver) return;
    setDriverSubmitting(true);
    try {
      await performAction('saveMasterRecord', {
        collection: 'drivers',
        op: 'delete',
        idField: 'driverId',
        idValue: deleteTargetDriver.driverId,
      });
      if (editingDriver?.driverId === deleteTargetDriver.driverId) {
        resetDriverForm();
      }
      notify('success', `Driver ${deleteTargetDriver.nama} berhasil dihapus.`);
      setDeleteTargetDriver(null);
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Gagal menghapus data driver.');
    } finally {
      setDriverSubmitting(false);
    }
  };

  const recordLastBackup = (entry: LastBackupRecord) => {
    setLastBackupInfo(entry);
    try {
      localStorage.setItem(LAST_BACKUP_STORAGE_KEY, JSON.stringify(entry));
    } catch {
      // Abaikan jika penyimpanan browser penuh
    }
  };

  const exportFullJson = () => {
    if (!resolvedBackupPeriod.isValid) {
      notify('error', 'Tanggal awal periode backup tidak boleh melebihi tanggal akhir.');
      return;
    }
    const { filteredSnapshot, metadata } = buildPeriodFilteredBackup(
      snapshot,
      resolvedBackupPeriod,
      currentUser?.nama || 'Pengguna PINTU',
    );
    const payload = {
      backupMetadata: metadata,
      ...filteredSnapshot,
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `PINTU_Backup_${resolvedBackupPeriod.fileSlug}.json`;
    a.click();
    URL.revokeObjectURL(url);
    recordLastBackup({
      timestamp: metadata.exportedAt,
      format: 'JSON',
      detail: `Backup Lengkap (.JSON) · ${resolvedBackupPeriod.label}`,
      periodeLabel: resolvedBackupPeriod.label,
      dateRangeText: resolvedBackupPeriod.dateRangeText,
      exportedBy: metadata.exportedBy,
    });
    notify('success', `Backup JSON berhasil diunduh (${resolvedBackupPeriod.dateRangeText}).`);
  };

  const exportPeriodCsv = (
    filePrefix: string,
    rows: Array<Record<string, unknown>>,
    label: string,
    isMasterTable = false,
  ) => {
    if (!isMasterTable && !resolvedBackupPeriod.isValid) {
      notify('error', 'Tanggal awal periode backup tidak boleh melebihi tanggal akhir.');
      return;
    }
    if (rows.length === 0) {
      notify('info', `Tidak ada data ${label} pada periode ${resolvedBackupPeriod.dateRangeText}.`);
      return;
    }
    const filename = isMasterTable
      ? `PINTU_${filePrefix}_Master_${todayWib}.csv`
      : `PINTU_${filePrefix}_${resolvedBackupPeriod.fileSlug}.csv`;
    downloadCsv(filename, rows);
    const periodeLabel = isMasterTable ? 'Data Master (Saat Ini)' : resolvedBackupPeriod.label;
    const dateRangeText = isMasterTable ? `Per ${formatTanggalIndo(todayWib)}` : resolvedBackupPeriod.dateRangeText;
    recordLastBackup({
      timestamp: new Date().toISOString(),
      format: 'CSV',
      detail: `CSV ${label} (${rows.length} baris)`,
      periodeLabel,
      dateRangeText,
      exportedBy: currentUser?.nama || 'Pengguna PINTU',
    });
    notify('success', `Ekspor ${label} (${rows.length} baris) berhasil diunduh.`);
  };

  const userStats = useMemo(() => {
    const active = snapshot.users.filter((u) => u.statusAkun === 'Aktif').length;
    const pending = snapshot.users.filter((u) => u.statusAkun === 'Menunggu Persetujuan').length;
    const inactive = snapshot.users.filter((u) => u.statusAkun === 'Nonaktif').length;
    return { total: snapshot.users.length, active, pending, inactive };
  }, [snapshot.users]);

  const pegawaiByNip = useMemo(
    () => buildPegawaiByNipMap(snapshot.dataPegawai || []),
    [snapshot.dataPegawai],
  );

  const pegawaiPickerList = useMemo(
    () => [...(snapshot.dataPegawai || [])].sort((a, b) => a.nama.localeCompare(b.nama, 'id')),
    [snapshot.dataPegawai],
  );

  const syncPreviewItems = useMemo(
    () => computePegawaiToUserSyncPreview(snapshot.dataPegawai || [], snapshot.users, snapshot.unitKerja),
    [snapshot.dataPegawai, snapshot.users, snapshot.unitKerja],
  );

  const nonAsnUserCount = useMemo(
    () => snapshot.users.filter((u) => isNonAsnUser(u)).length,
    [snapshot.users],
  );

  const userLinkCounts = useMemo(() => {
    let linked = 0;
    let nonAsn = 0;
    let unlinked = 0;
    for (const u of snapshot.users) {
      const info = computeUserPegawaiLinkStatus(u, pegawaiByNip);
      if (info.status === 'linked') linked += 1;
      else if (info.status === 'non-asn') nonAsn += 1;
      else unlinked += 1;
    }
    return { linked, nonAsn, unlinked };
  }, [snapshot.users, pegawaiByNip]);

  const filteredUsers = useMemo(() => {
    const q = userSearch.trim().toLowerCase();
    return snapshot.users.filter((u) => {
      if (userStatusFilter !== 'Semua' && u.statusAkun !== userStatusFilter) return false;
      if (userLinkFilter !== 'Semua') {
        const info = computeUserPegawaiLinkStatus(u, pegawaiByNip);
        if (userLinkFilter === 'linked' && info.status !== 'linked') return false;
        if (userLinkFilter === 'non-asn' && info.status !== 'non-asn') return false;
        if (userLinkFilter === 'unlinked' && info.status !== 'unlinked-asn' && info.status !== 'missing-nip') {
          return false;
        }
      }
      if (!q) return true;
      const unitCode = String(snapshot.unitKerja.find((uk) => uk.unitId === u.unitId)?.kodeUnit || u.unitId || '');
      return (
        String(u.nama ?? '').toLowerCase().includes(q) ||
        String(u.username ?? '').toLowerCase().includes(q) ||
        String(u.email ?? '').toLowerCase().includes(q) ||
        String(u.nip ?? '').toLowerCase().includes(q) ||
        String(u.jabatan ?? '').toLowerCase().includes(q) ||
        unitCode.toLowerCase().includes(q)
      );
    });
  }, [snapshot.users, snapshot.unitKerja, userSearch, userStatusFilter, userLinkFilter, pegawaiByNip]);

  const auditModules = useMemo(() => {
    return Array.from(new Set(snapshot.auditLogs.map((l) => l.module).filter(Boolean))).sort();
  }, [snapshot.auditLogs]);

  const filteredAuditLogs = useMemo(() => {
    const q = auditSearch.trim().toLowerCase();
    return snapshot.auditLogs.filter((log) => {
      if (auditModuleFilter !== 'ALL' && log.module !== auditModuleFilter) return false;
      if (!q) return true;
      return (
        log.actorName.toLowerCase().includes(q) ||
        log.module.toLowerCase().includes(q) ||
        log.action.toLowerCase().includes(q) ||
        log.summary.toLowerCase().includes(q) ||
        log.targetId.toLowerCase().includes(q)
      );
    });
  }, [snapshot.auditLogs, auditModuleFilter, auditSearch]);

  const filteredAuthLogs = useMemo(() => {
    const q = authLogSearch.trim().toLowerCase();
    return snapshot.authLogs.filter((log) => {
      if (authLogFilter === 'RESET' && !String(log.event || '').toUpperCase().includes('RESET')) {
        return false;
      }
      if (authLogFilter === 'FAILED' && log.success) {
        return false;
      }
      if (!q) return true;
      return (
        String(log.username || '').toLowerCase().includes(q) ||
        String(log.event || '').toLowerCase().includes(q) ||
        String(log.note || '').toLowerCase().includes(q)
      );
    });
  }, [snapshot.authLogs, authLogFilter, authLogSearch]);

  const handleRefreshAuditLogs = async () => {
    setRefreshingLogs(true);
    try {
      await refreshData(true);
      notify('success', 'Log audit dan autentikasi berhasil dimuat ulang.');
    } catch {
      notify('error', 'Gagal memuat ulang log audit.');
    } finally {
      setRefreshingLogs(false);
    }
  };

  const activeAlatAdvancedFilterCount =
    (alatKategoriFilter !== 'ALL' ? 1 : 0) + (alatKondisiFilter !== 'ALL' ? 1 : 0);

  const hasAlatFilter =
    alatSearch.trim().length > 0 ||
    alatKategoriFilter !== 'ALL' ||
    alatKondisiFilter !== 'ALL' ||
    alatStatusFilter !== 'ALL';

  const alatCounts = useMemo(() => {
    const kategori: Record<PeralatanElektronik['kategori'], number> = {
      Laptop: 0,
      Kamera: 0,
      Proyektor: 0,
      Audio: 0,
      Lainnya: 0,
    };
    const kondisi: Record<PeralatanElektronik['kondisi'], number> = {
      Baik: 0,
      Perbaikan: 0,
    };
    const status: Record<PeralatanElektronik['status'], number> = {
      Tersedia: 0,
      Dipinjam: 0,
    };
    for (const a of snapshot.peralatan) {
      if (a.kategori in kategori) kategori[a.kategori] += 1;
      if (a.kondisi in kondisi) kondisi[a.kondisi] += 1;
      if (a.status in status) status[a.status] += 1;
    }
    return { kategori, kondisi, status };
  }, [snapshot.peralatan]);

  const filteredPeralatan = useMemo(() => {
    const q = alatSearch.trim().toLowerCase();
    return snapshot.peralatan.filter((a) => {
      if (alatKategoriFilter !== 'ALL' && a.kategori !== alatKategoriFilter) return false;
      if (alatKondisiFilter !== 'ALL' && a.kondisi !== alatKondisiFilter) return false;
      if (alatStatusFilter !== 'ALL' && a.status !== alatStatusFilter) return false;
      if (!q) return true;
      return (
        String(a.kode ?? '').toLowerCase().includes(q) ||
        String(a.namaAlat ?? '').toLowerCase().includes(q) ||
        String(a.kategori ?? '').toLowerCase().includes(q) ||
        String(a.kondisi ?? '').toLowerCase().includes(q) ||
        String(a.status ?? '').toLowerCase().includes(q)
      );
    });
  }, [snapshot.peralatan, alatSearch, alatKategoriFilter, alatKondisiFilter, alatStatusFilter]);

  const resetAlatFilters = () => {
    setAlatSearch('');
    setAlatKategoriFilter('ALL');
    setAlatKondisiFilter('ALL');
    setAlatStatusFilter('ALL');
    setAlatPage(1);
  };

  const pagedUsers = paginateList(filteredUsers, userPage, 10);
  const pagedAudit = paginateList(filteredAuditLogs, auditPage, 10);
  const pagedAuthLogs = paginateList(filteredAuthLogs, authLogPage, 10);
  const pagedPeralatan = paginateList(filteredPeralatan, alatPage, 10);
  const pagedKendaraan = paginateList(snapshot.kendaraan, kendaraanPage, 10);
  const pagedDrivers = paginateList(snapshot.drivers, driverPage, 10);
  const pagedAtk = paginateList(snapshot.atkMaster, atkPage, 10);
  const pagedRumdin = paginateList(snapshot.rumahDinas, rumdinPage, 10);
  const pagedKategori = paginateList(snapshot.kategoriKegiatan, kategoriPage, 10);
  const currentGasScript = gasBundle.find((f) => f.name === selectedGasFile);

  const TEST_CHECKLIST = [
    'Buka aplikasi sebagai Mode Tamu Sekelik dan pastikan hanya menu Dashboard yang dapat diakses serta hanya menampilkan Agenda Hari Ini dan Agenda Mendatang tanpa login.',
    'Klik Login, aktifkan akun Admin awal jika belum diatur, dan uji masuk dengan akun Admin / Sespri1 / Pelaksana TURT yang telah dibuat.',
    'Uji Rekam Agenda Cepat (<10 detik), uji deteksi bentrok pimpinan/ruangan, dan uji centang "Alokasi Mobil Dinas".',
    'Uji Pengajuan Peminjaman Kendaraan & Peralatan (multi-hari), persetujuan Pelaksana TURT, penugasan driver, dan tombol WhatsApp Gateway.',
    'Uji Permintaan ATK dan pastikan setelah Pelaksana TURT menyetujui, saldo stok master ATK langsung berkurang otomatis.',
    'Uji Permohonan Rumah Dinas dan pastikan Pelaksana TURT tidak bisa menyetujui 2 penghuni aktif di rumah & periode yang sama.',
    'Uji Manajemen Kehadiran (Cuti/DL & Plh/Plt) serta klik Kartu Ketersediaan Pegawai di Dashboard.',
    'Uji Manajemen Belanja (Rencana & Realisasi Triwulanan) dan periksa grafik serapan di Dashboard.',
    'Uji Ruang Pimpinan (Morning Brief, Delegasi Hadir, dan Notulensi Tindak Lanjut) serta Lonceng Notifikasi.',
    'Uji Cetak Laporan PDF ber-Kop Kemenkeu/Kanwil DJPb Lampung (Agenda, Peminjaman, ATK, Kehadiran, Belanja, dan Rencana Belanja).',
    'Uji Web Push Notification (VAPID): aktifkan notifikasi di Profil, kirim Tes Notifikasi, ajukan peminjaman/ATK/Rumdin/Lembur, dan verifikasi pengingat Agenda Pimpinan.',
  ];

  return (
    <div className="space-y-5">
      <div className="rounded-xl border border-[#E5EAF1] bg-white p-5 dark:border-[#1E3557] dark:bg-[#0C1E3A]">
        <h1 className="font-display text-xl font-bold text-slate-900 dark:text-white">Pengaturan & Administrasi Sistem</h1>
        <p className="text-xs text-slate-500 dark:text-slate-400">
          Konfigurasi endpoint Google Apps Script, manajemen pengguna & audit, master data, pencadangan, dan panduan setup
        </p>

        <div className="mt-4 flex gap-1.5 overflow-x-auto pb-1 sm:flex-wrap sm:pb-0">
          {TABS.map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setPengaturanSubmenu(t.id)}
              className={`shrink-0 rounded-lg px-3 py-2 text-xs font-medium transition whitespace-nowrap sm:py-1.5 ${
                pengaturanSubmenu === t.id
                  ? 'bg-pintu-primary text-pintu-on-primary'
                  : 'bg-[#F3F5F9] text-slate-700 hover:bg-slate-200 dark:bg-[#091830] dark:text-slate-300 dark:hover:bg-slate-800'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>
      </div>

      {/* 1. Konfigurasi Aplikasi & GAS Endpoint */}
      {pengaturanSubmenu === 'konfigurasi' && (
        <div className="space-y-6">
          {/* Pengaturan Mode Tampilan & Tema Warna Aplikasi */}
          <div className="rounded-xl border border-[#E5EAF1] bg-white p-5 dark:border-[#1E3557] dark:bg-[#0C1E3A]">
            <div className="mb-4 flex flex-col gap-1 border-b border-[#E5EAF1] pb-4 dark:border-[#1E3557]">
              <h2 className="flex items-center gap-2 font-display text-base font-semibold text-slate-900 dark:text-white">
                <Palette className="h-4 w-4 text-pintu-accent" />
                Tampilan Antarmuka &amp; Pilihan Tema Warna Aplikasi
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Sesuaikan mode terang/gelap/default sistem serta palet warna utama dan aksen aplikasi PINTU
              </p>
            </div>

            <div className="grid grid-cols-1 gap-6 xl:grid-cols-12">
              {/* Theme Switcher: Light / Dark / System */}
              <div className="space-y-3 xl:col-span-5">
                <div>
                  <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-700 dark:text-slate-200">
                    Mode Tampilan (Theme Switcher)
                  </h3>
                  <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                    {themeMode === 'system'
                      ? `Mengikuti default sistem perangkat (saat ini: ${systemPrefersDark ? 'Mode Gelap' : 'Mode Terang'}).`
                      : `Mode aktif saat ini: ${resolvedTheme === 'dark' ? 'Mode Gelap' : 'Mode Terang'}.`}
                  </p>
                </div>

                <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3 xl:grid-cols-1">
                  {(
                    [
                      {
                        id: 'light' as ThemeMode,
                        label: 'Terang (Light)',
                        desc: 'Latar cerah bersih dengan kontras tinggi untuk ruangan terang',
                        icon: Sun,
                      },
                      {
                        id: 'dark' as ThemeMode,
                        label: 'Gelap (Dark)',
                        desc: 'Latar gelap nyaman di mata untuk penggunaan malam atau redup',
                        icon: Moon,
                      },
                      {
                        id: 'system' as ThemeMode,
                        label: 'Default Sistem',
                        desc: `Otomatis mengikuti tema OS/browser (${systemPrefersDark ? 'Gelap' : 'Terang'})`,
                        icon: Monitor,
                      },
                    ] as const
                  ).map((opt) => {
                    const Icon = opt.icon;
                    const active = themeMode === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => {
                          setThemeMode(opt.id);
                          notify('info', `Mode tampilan diubah ke ${opt.label}.`);
                        }}
                        aria-pressed={active}
                        className={`flex items-start gap-3 rounded-xl border p-3.5 text-left transition ${
                          active
                            ? 'border-pintu-primary bg-pintu-primary/5 ring-1 ring-pintu-primary/30 dark:border-pintu-accent dark:bg-pintu-accent/10 dark:ring-pintu-accent/30'
                            : 'border-[#E5EAF1] bg-[#F8FAFC] hover:border-slate-300 hover:bg-slate-100/80 dark:border-[#1E3557] dark:bg-[#091830] dark:hover:border-slate-600 dark:hover:bg-[#0F2444]'
                        }`}
                      >
                        <div
                          className={`mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg ${
                            active
                              ? 'bg-pintu-primary text-pintu-accent'
                              : 'bg-white text-slate-600 border border-[#E5EAF1] dark:border-[#1E3557] dark:bg-[#0C1E3A] dark:text-slate-300'
                          }`}
                        >
                          <Icon className="h-4 w-4" />
                        </div>
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-xs font-semibold text-slate-900 dark:text-white">{opt.label}</span>
                            {active && (
                              <span className="inline-flex items-center gap-1 rounded-md bg-pintu-primary px-1.5 py-0.5 text-[10px] font-semibold text-pintu-on-primary">
                                <Check className="h-3 w-3" />
                                Aktif
                              </span>
                            )}
                          </div>
                          <p className="mt-0.5 text-[11px] leading-snug text-slate-500 dark:text-slate-400">
                            {opt.desc}
                          </p>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* App Color Theme Selector */}
              <div className="space-y-3 xl:col-span-7">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-700 dark:text-slate-200">
                      Pilihan Tema Warna Aplikasi
                    </h3>
                    <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                      Pilih palet warna resmi atau atur warna utama dan aksen secara kustom
                    </p>
                  </div>
                  <button
                    type="button"
                    disabled={savingColorTheme}
                    onClick={() =>
                      applyAndSaveColorTheme({
                        temaWarna: 'navy-gold',
                        warnaUtama: '#092653',
                        warnaSekunder: '#183D6B',
                        warnaAksen: '#D9AA43',
                        label: 'Navy & Emas (Kemenkeu)',
                      })
                    }
                    className="inline-flex items-center gap-1.5 rounded-lg border border-[#E5EAF1] px-2.5 py-1.5 text-[11px] font-medium text-slate-700 transition hover:bg-slate-50 disabled:opacity-50 dark:border-[#1E3557] dark:text-slate-200 dark:hover:bg-slate-800"
                  >
                    <RotateCcw className="h-3 w-3" />
                    Reset Bawaan
                  </button>
                </div>

                <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 md:grid-cols-3">
                  {APP_COLOR_THEMES.map((preset) => {
                    const isSelected =
                      temaWarna === preset.id &&
                      warnaUtama.toUpperCase() === preset.warnaUtama.toUpperCase() &&
                      warnaAksen.toUpperCase() === preset.warnaAksen.toUpperCase();
                    return (
                      <button
                        key={preset.id}
                        type="button"
                        disabled={savingColorTheme}
                        onClick={() =>
                          applyAndSaveColorTheme({
                            temaWarna: preset.id,
                            warnaUtama: preset.warnaUtama,
                            warnaSekunder: preset.warnaSekunder,
                            warnaAksen: preset.warnaAksen,
                            label: preset.name,
                          })
                        }
                        aria-pressed={isSelected}
                        className={`flex flex-col gap-2 rounded-xl border p-3 text-left transition disabled:opacity-60 ${
                          isSelected
                            ? 'border-pintu-primary bg-pintu-primary/5 ring-1 ring-pintu-primary/30 dark:border-pintu-accent dark:bg-pintu-accent/10 dark:ring-pintu-accent/30'
                            : 'border-[#E5EAF1] bg-[#F8FAFC] hover:border-slate-300 hover:bg-slate-100/80 dark:border-[#1E3557] dark:bg-[#091830] dark:hover:border-slate-600 dark:hover:bg-[#0F2444]'
                        }`}
                      >
                        <div className="flex w-full items-center justify-between gap-2">
                          <div className="flex items-center gap-1.5">
                            <span
                              className="h-4 w-4 rounded-full border border-black/15 dark:border-white/20"
                              style={{ backgroundColor: preset.warnaUtama }}
                              title={`Warna Utama: ${preset.warnaUtama}`}
                            />
                            <span
                              className="h-4 w-4 rounded-full border border-black/15 dark:border-white/20"
                              style={{ backgroundColor: preset.warnaSekunder }}
                              title={`Warna Sekunder: ${preset.warnaSekunder}`}
                            />
                            <span
                              className="h-4 w-4 rounded-full border border-black/15 dark:border-white/20"
                              style={{ backgroundColor: preset.warnaAksen }}
                              title={`Warna Aksen: ${preset.warnaAksen}`}
                            />
                          </div>
                          {isSelected && <CheckCircle2 className="h-4 w-4 shrink-0 text-pintu-ink dark:text-pintu-accent-dark" />}
                        </div>
                        <div>
                          <p className="text-xs font-semibold text-slate-900 dark:text-white">{preset.name}</p>
                          <p className="mt-0.5 text-[11px] leading-snug text-slate-500 dark:text-slate-400">
                            {preset.description}
                          </p>
                        </div>
                      </button>
                    );
                  })}
                </div>

                {/* Custom Color Picker + Live Contrast Preview */}
                <div className="rounded-xl border border-[#E5EAF1] bg-[#F8FAFC] p-3.5 dark:border-[#1E3557] dark:bg-[#091830]">
                  <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
                    <div className="flex flex-wrap items-center gap-4">
                      <label className="flex items-center gap-2 text-xs text-slate-700 dark:text-slate-200">
                        <input
                          type="color"
                          value={normalizeHex(warnaUtama, '#092653')}
                          onChange={(e) => {
                            const nextPrimary = e.target.value.toUpperCase();
                            const nextSecondary = deriveSecondaryColor(nextPrimary);
                            setTemaWarna('custom');
                            setWarnaUtama(nextPrimary);
                            setWarnaSekunder(nextSecondary);
                            setColorThemePreview({
                              temaWarna: 'custom',
                              warnaUtama: nextPrimary,
                              warnaSekunder: nextSecondary,
                              warnaAksen,
                            });
                          }}
                          className="h-8 w-10 cursor-pointer rounded border border-[#E5EAF1] bg-white p-0.5 dark:border-[#1E3557] dark:bg-[#0C1E3A]"
                        />
                        <span>
                          <span className="block font-medium">Warna Utama</span>
                          <span className="font-mono-tabular text-[11px] text-slate-500 dark:text-slate-400">
                            {normalizeHex(warnaUtama, '#092653')}
                          </span>
                        </span>
                      </label>

                      <label className="flex items-center gap-2 text-xs text-slate-700 dark:text-slate-200">
                        <input
                          type="color"
                          value={normalizeHex(warnaAksen, '#D9AA43')}
                          onChange={(e) => {
                            const nextAccent = e.target.value.toUpperCase();
                            setTemaWarna('custom');
                            setWarnaAksen(nextAccent);
                            setColorThemePreview({
                              temaWarna: 'custom',
                              warnaUtama,
                              warnaSekunder,
                              warnaAksen: nextAccent,
                            });
                          }}
                          className="h-8 w-10 cursor-pointer rounded border border-[#E5EAF1] bg-white p-0.5 dark:border-[#1E3557] dark:bg-[#0C1E3A]"
                        />
                        <span>
                          <span className="block font-medium">Warna Aksen</span>
                          <span className="font-mono-tabular text-[11px] text-slate-500 dark:text-slate-400">
                            {normalizeHex(warnaAksen, '#D9AA43')}
                          </span>
                        </span>
                      </label>
                    </div>

                    <button
                      type="button"
                      disabled={savingColorTheme}
                      onClick={() =>
                        applyAndSaveColorTheme({
                          temaWarna: temaWarna || 'custom',
                          warnaUtama,
                          warnaSekunder: deriveSecondaryColor(warnaUtama),
                          warnaAksen,
                          label: temaWarna === 'custom' ? 'Warna Kustom' : 'Tema Terpilih',
                        })
                      }
                      className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-lg bg-pintu-primary px-3.5 py-2 text-xs font-semibold text-pintu-on-primary transition hover:bg-pintu-secondary disabled:opacity-50"
                    >
                      <Check className="h-3.5 w-3.5 text-pintu-accent" />
                      {savingColorTheme ? 'Menyimpan...' : 'Terapkan Tema Warna'}
                    </button>
                  </div>

                  {/* Live Readability Preview Strip */}
                  <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-[#E5EAF1] pt-3 text-[11px] dark:border-[#1E3557]">
                    <span className="text-slate-500 dark:text-slate-400">Pratinjau keterbacaan:</span>
                    <span className="rounded-md bg-pintu-primary px-2.5 py-1 font-semibold text-pintu-on-primary">
                      Tombol Utama
                    </span>
                    <span className="rounded-md bg-pintu-accent px-2.5 py-1 font-semibold text-pintu-on-accent">
                      Aksen Sorotan
                    </span>
                    <span className="rounded-md border border-pintu-primary px-2.5 py-1 font-semibold text-pintu-ink dark:border-pintu-accent dark:text-pintu-accent-dark">
                      Teks &amp; Garis Kontras
                    </span>
                  </div>
                </div>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            <form
              onSubmit={handleSaveConfig}
              className="space-y-4 rounded-xl border border-[#E5EAF1] bg-white p-5 dark:border-[#1E3557] dark:bg-[#0C1E3A]"
            >
              <h2 className="flex items-center gap-2 font-display text-base font-semibold text-slate-900 dark:text-white">
                <PlugZap className="h-4 w-4 text-pintu-accent" />
                Konfigurasi Aplikasi &amp; Koneksi Google Apps Script
              </h2>
              {!isAdmin && (
                <div className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900 dark:border-amber-800 dark:bg-amber-950/60 dark:text-amber-200">
                  Login dengan peran <strong>Admin</strong> diperlukan untuk mengubah dan menyimpan konfigurasi aplikasi.
                </div>
              )}
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Nama Instansi / Unit Kerja (Replikasi Nasional)
                </label>
                <input
                  type="text"
                  value={namaInstansi}
                  onChange={(e) => setNamaInstansi(e.target.value)}
                  className="w-full rounded-lg border border-[#E5EAF1] bg-white px-3 py-2 text-sm text-slate-900 dark:border-[#1E3557] dark:bg-[#091830] dark:text-white"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Tagline Aplikasi
                </label>
                <input
                  type="text"
                  value={tagline}
                  onChange={(e) => setTagline(e.target.value)}
                  className="w-full rounded-lg border border-[#E5EAF1] bg-white px-3 py-2 text-sm text-slate-900 dark:border-[#1E3557] dark:bg-[#091830] dark:text-white"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Mode Penyimpanan Backend
                </label>
                <select
                  value={modeKoneksi}
                  onChange={(e) => setModeKoneksi(e.target.value as 'sandbox' | 'gas')}
                  className="w-full rounded-lg border border-[#E5EAF1] bg-white px-3 py-2 text-sm text-slate-900 dark:border-[#1E3557] dark:bg-[#091830] dark:text-white"
                >
                  <option value="sandbox">Engine Lokal Terintegrasi (Siap Pakai & Pengujian Langsung)</option>
                  <option value="gas">Langsung Koneksi Endpoint Google Apps Script Web App</option>
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                  URL Web App Google Apps Script (/exec)
                </label>
                <input
                  type="url"
                  value={gasUrl}
                  onChange={(e) => setGasUrl(e.target.value)}
                  placeholder="https://script.google.com/macros/s/.../exec"
                  className="font-mono-tabular w-full rounded-lg border border-[#E5EAF1] bg-white px-3 py-2 text-xs text-slate-900 dark:border-[#1E3557] dark:bg-[#091830] dark:text-white"
                />
                {modeKoneksi === 'gas' && !gasUrl.trim() && (
                  <p className="mt-1 text-[11px] text-amber-600 dark:text-amber-400">
                    Masukkan URL Web App GAS (/exec) yang aktif, atau pilih Engine Lokal Terintegrasi jika belum memakai GAS.
                  </p>
                )}
              </div>
              <div className="flex flex-wrap gap-2 pt-2">
                <button
                  type="button"
                  onClick={handleTestGas}
                  disabled={testingGas || !gasUrl}
                  className="rounded-lg border border-pintu-primary px-4 py-2 text-xs font-semibold text-pintu-ink hover:bg-slate-50 disabled:opacity-40 dark:border-pintu-accent dark:text-pintu-accent-dark dark:hover:bg-slate-800"
                >
                  {testingGas ? 'Menguji...' : 'Uji Koneksi Endpoint GAS'}
                </button>
                <button
                  type="submit"
                  disabled={!isAdmin || savingConfig}
                  className="rounded-lg bg-pintu-primary px-5 py-2 text-xs font-semibold text-pintu-on-primary hover:bg-pintu-secondary disabled:opacity-50"
                >
                  {savingConfig ? 'Menyimpan...' : 'Simpan Konfigurasi'}
                </button>
              </div>
            </form>

            {/* Pengiriman Email Server (Gmail SMTP — Kredensial disimpan di Environment Variables server) */}
            {isAdmin && (
              <div className="space-y-3 rounded-xl border border-[#E5EAF1] bg-white p-5 dark:border-[#1E3557] dark:bg-[#0C1E3A]">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h2 className="flex items-center gap-2 font-display text-base font-semibold text-slate-900 dark:text-white">
                      <Mail className="h-4 w-4 text-pintu-accent" />
                      Pengiriman Email (Gmail SMTP Server)
                    </h2>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      Digunakan untuk kode verifikasi <strong>Lupa Password</strong> dan <strong>Email Persetujuan Akun</strong>.
                    </p>
                  </div>
                  <span
                    className={`rounded-md px-2.5 py-1 text-[11px] font-semibold ${
                      smtpStatus?.configured
                        ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/70 dark:text-emerald-300'
                        : 'bg-amber-100 text-amber-900 dark:bg-amber-950/60 dark:text-amber-200'
                    }`}
                  >
                    {smtpStatus?.configured ? 'Siap Digunakan' : 'Menunggu Konfigurasi Env'}
                  </span>
                </div>

                {smtpStatus?.configured ? (
                  <p className="text-xs text-slate-600 dark:text-slate-300">
                    Pengirim aktif: <strong className="font-mono-tabular">{smtpStatus.senderMasked}</strong> ({smtpStatus.host}:{smtpStatus.port}).
                  </p>
                ) : (
                  <div className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2.5 text-xs text-amber-900 dark:border-amber-700/70 dark:bg-amber-950/40 dark:text-amber-200">
                    Atur variabel berikut di <strong>Environment Variables / Secrets server</strong> (bukan di halaman ini):{' '}
                    <code className="font-mono-tabular font-semibold">
                      {(smtpStatus?.missingVars && smtpStatus.missingVars.length > 0
                        ? smtpStatus.missingVars
                        : ['SMTP_USER', 'SMTP_APP_PASSWORD']
                      ).join(', ')}
                    </code>
                    . Selama belum diatur, mode Google Apps Script tetap otomatis memakai fallback <code>MailApp</code>.
                  </div>
                )}

                <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
                  <input
                    type="email"
                    value={smtpTestEmail}
                    onChange={(e) => setSmtpTestEmail(e.target.value)}
                    placeholder="Email tujuan uji coba..."
                    className="h-9 flex-1 rounded-lg border border-[#E5EAF1] bg-[#F3F5F9] px-3 text-xs text-slate-900 outline-none focus:border-pintu-primary focus:bg-white dark:border-[#1E3557] dark:bg-[#091830] dark:text-white dark:focus:border-pintu-accent"
                  />
                  <button
                    type="button"
                    disabled={smtpTesting || !smtpStatus?.configured}
                    onClick={handleTestSmtpEmail}
                    className="inline-flex h-9 shrink-0 items-center justify-center gap-1.5 rounded-lg bg-pintu-primary px-4 text-xs font-semibold text-pintu-on-primary transition hover:bg-pintu-secondary disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    <Mail className="h-3.5 w-3.5" />
                    {smtpTesting ? 'Mengirim...' : 'Kirim Email Uji Coba'}
                  </button>
                </div>
              </div>
            )}

            {/* Code Viewer untuk 7 file Google Apps Script */}
            <div className="space-y-3 rounded-xl border border-[#E5EAF1] bg-white p-5 dark:border-[#1E3557] dark:bg-[#0C1E3A]">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
                    Kode Google Apps Script Siap Salin
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Salin ke script.google.com, tekan Simpan (Ctrl+S), lalu perbarui deployment ke New version.
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    onClick={handleReloadGasBundle}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-[#E5EAF1] bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-[#1E3557] dark:bg-[#091830] dark:text-slate-200 dark:hover:bg-slate-800"
                  >
                    <RefreshCw className="h-3.5 w-3.5" />
                    Muat Ulang
                  </button>
                  {currentGasScript && (
                    <>
                      <button
                        type="button"
                        onClick={() => handleDownloadGasFile(currentGasScript.name, currentGasScript.content)}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-[#E5EAF1] bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-[#1E3557] dark:bg-[#091830] dark:text-slate-200 dark:hover:bg-slate-800"
                      >
                        <Download className="h-3.5 w-3.5" />
                        Unduh
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          navigator.clipboard.writeText(currentGasScript.content);
                          setCopiedFile(currentGasScript.name);
                          setTimeout(() => setCopiedFile(''), 2000);
                        }}
                        className="inline-flex items-center gap-1.5 rounded-lg bg-pintu-primary px-3 py-1.5 text-xs font-semibold text-pintu-on-primary hover:bg-pintu-secondary"
                      >
                        {copiedFile === currentGasScript.name ? <Check className="h-3.5 w-3.5" /> : <ClipboardCopy className="h-3.5 w-3.5" />}
                        {copiedFile === currentGasScript.name ? 'Tersalin' : 'Salin Kode'}
                      </button>
                    </>
                  )}
                </div>
              </div>
              {currentGasScript?.name === '03_AuthService.gs' && (
                <div
                  className={`flex items-center gap-2 rounded-lg border px-3 py-2 text-[11px] font-medium ${
                    currentGasScript.content.includes('function cekKuotaDanIzinEmail()')
                      ? 'border-emerald-300 bg-emerald-50 text-emerald-900 dark:border-emerald-700/70 dark:bg-emerald-950/40 dark:text-emerald-200'
                      : 'border-amber-300 bg-amber-50 text-amber-900 dark:border-amber-700/70 dark:bg-amber-950/40 dark:text-amber-200'
                  }`}
                >
                  {currentGasScript.content.includes('function cekKuotaDanIzinEmail()') ? (
                    <>
                      <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
                      <span>
                        Skrip ini sudah versi terbaru (memuat fungsi <code>cekKuotaDanIzinEmail</code> dan pencatatan audit reset password).
                      </span>
                    </>
                  ) : (
                    <>
                      <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                      <span>
                        Skrip yang termuat masih versi lama (belum memiliki fungsi <code>cekKuotaDanIzinEmail</code>). Klik Muat Ulang atau sinkronkan/publish ulang aplikasi terlebih dahulu.
                      </span>
                    </>
                  )}
                </div>
              )}
              <div className="flex flex-wrap gap-1.5">
                {gasBundle.map((f) => (
                  <button
                    key={f.name}
                    type="button"
                    onClick={() => setSelectedGasFile(f.name)}
                    className={`rounded-md px-2.5 py-1 font-mono-tabular text-[11px] font-medium ${
                      selectedGasFile === f.name
                        ? 'bg-pintu-accent font-semibold text-pintu-on-accent'
                        : 'bg-[#F3F5F9] text-slate-600 hover:bg-slate-200 dark:bg-[#091830] dark:text-slate-300 dark:hover:bg-slate-800'
                    }`}
                  >
                    {f.name}
                  </button>
                ))}
              </div>
              <pre className="max-h-72 overflow-auto rounded-xl border border-[#E5EAF1] bg-slate-950 p-3 font-mono-tabular text-[11px] leading-relaxed text-slate-100 dark:border-[#1E3557]">
                {currentGasScript?.content || 'Memuat berkas skrip GAS...'}
              </pre>
            </div>
          </div>
        </div>
      )}

      {/* 2. Kelola User & Audit */}
      {pengaturanSubmenu === 'user-audit' && (
        <div className="space-y-4 lg:space-y-6">
          {/* Insightful KPI Summary Cards */}
          <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4 sm:gap-3">
            <button
              type="button"
              onClick={() => {
                setUserAuditMobileTab('users');
                setUserStatusFilter('Semua');
              }}
              className={`rounded-xl border p-3.5 text-left transition ${
                userStatusFilter === 'Semua' && userAuditMobileTab === 'users'
                  ? 'border-pintu-primary bg-pintu-primary/5 dark:border-pintu-accent dark:bg-pintu-accent/10'
                  : 'border-[#E5EAF1] bg-white dark:border-[#1E3557] dark:bg-[#0C1E3A]'
              }`}
            >
              <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">Total Akun</p>
              <p className="font-mono-tabular mt-1 text-xl font-bold text-slate-900 dark:text-white">
                {userStats.total}
              </p>
              <p className="mt-0.5 text-[10px] text-slate-500 dark:text-slate-400">Terdaftar di sistem</p>
            </button>

            <button
              type="button"
              onClick={() => {
                setUserAuditMobileTab('users');
                setUserStatusFilter('Aktif');
              }}
              className={`rounded-xl border p-3.5 text-left transition ${
                userStatusFilter === 'Aktif'
                  ? 'border-emerald-500 bg-emerald-50/70 dark:border-emerald-500/70 dark:bg-emerald-950/30'
                  : 'border-[#E5EAF1] bg-white dark:border-[#1E3557] dark:bg-[#0C1E3A]'
              }`}
            >
              <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">Akun Aktif</p>
              <p className="font-mono-tabular mt-1 text-xl font-bold text-emerald-700 dark:text-emerald-400">
                {userStats.active}
              </p>
              <p className="mt-0.5 text-[10px] text-slate-500 dark:text-slate-400">Siap akses layanan</p>
            </button>

            <button
              type="button"
              onClick={() => {
                setUserAuditMobileTab('users');
                setUserStatusFilter('Menunggu Persetujuan');
              }}
              className={`rounded-xl border p-3.5 text-left transition ${
                userStatusFilter === 'Menunggu Persetujuan'
                  ? 'border-amber-500 bg-amber-50/80 dark:border-amber-500/70 dark:bg-amber-950/30'
                  : userStats.pending > 0
                    ? 'border-amber-300 bg-amber-50/40 dark:border-amber-700/60 dark:bg-amber-950/20'
                    : 'border-[#E5EAF1] bg-white dark:border-[#1E3557] dark:bg-[#0C1E3A]'
              }`}
            >
              <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">Menunggu Aktivasi</p>
              <p className="font-mono-tabular mt-1 text-xl font-bold text-amber-600 dark:text-amber-400">
                {userStats.pending}
              </p>
              <p className="mt-0.5 text-[10px] text-slate-500 dark:text-slate-400">
                {userStats.inactive > 0 ? `${userStats.inactive} nonaktif` : 'Persetujuan Admin'}
              </p>
            </button>

            <button
              type="button"
              onClick={() => setUserAuditMobileTab('audit')}
              className={`rounded-xl border p-3.5 text-left transition ${
                userAuditMobileTab === 'audit'
                  ? 'border-pintu-primary bg-pintu-primary/5 md:border-[#E5EAF1] md:bg-white dark:border-pintu-accent dark:bg-pintu-accent/10 md:dark:border-[#1E3557] md:dark:bg-[#0C1E3A]'
                  : 'border-[#E5EAF1] bg-white dark:border-[#1E3557] dark:bg-[#0C1E3A]'
              }`}
            >
              <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">Jejak Audit</p>
              <p className="font-mono-tabular mt-1 text-xl font-bold text-pintu-ink dark:text-pintu-accent-dark">
                {snapshot.auditLogs.length + snapshot.authLogs.length}
              </p>
              <p className="mt-0.5 text-[10px] text-slate-500 dark:text-slate-400">
                {snapshot.auditLogs.length} transaksi · {snapshot.authLogs.length} autentikasi
              </p>
            </button>
          </div>

          {/* Mobile Segmented Switcher */}
          <div className="grid grid-cols-2 gap-1.5 rounded-2xl border border-[#E5EAF1] bg-white p-1.5 md:hidden dark:border-[#1E3557] dark:bg-[#0C1E3A]">
            <button
              type="button"
              onClick={() => setUserAuditMobileTab('users')}
              className={`inline-flex min-h-[42px] items-center justify-center gap-1.5 rounded-xl px-3 text-xs font-semibold transition ${
                userAuditMobileTab === 'users'
                  ? 'bg-pintu-primary text-pintu-on-primary shadow-xs dark:bg-pintu-accent dark:text-pintu-on-accent'
                  : 'text-slate-600 dark:text-slate-300'
              }`}
            >
              <UserCheck className="h-4 w-4" />
              Akun ({filteredUsers.length})
            </button>
            <button
              type="button"
              onClick={() => setUserAuditMobileTab('audit')}
              className={`inline-flex min-h-[42px] items-center justify-center gap-1.5 rounded-xl px-3 text-xs font-semibold transition ${
                userAuditMobileTab === 'audit'
                  ? 'bg-pintu-primary text-pintu-on-primary shadow-xs dark:bg-pintu-accent dark:text-pintu-on-accent'
                  : 'text-slate-600 dark:text-slate-300'
              }`}
            >
              <History className="h-4 w-4" />
              Jejak Audit ({filteredAuditLogs.length + filteredAuthLogs.length})
            </button>
          </div>

          {/* Panel 1: Manajemen Akun & Multi-Role RBAC */}
          <div
            className={`${userAuditMobileTab === 'users' ? 'block' : 'hidden md:block'} rounded-xl border border-[#E5EAF1] bg-white p-4 lg:p-5 dark:border-[#1E3557] dark:bg-[#0C1E3A]`}
          >
            <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <h2 className="flex items-center gap-2 font-display text-base font-semibold text-slate-900 dark:text-white">
                  <UserCheck className="h-4 w-4 text-pintu-accent" />
                  Manajemen Akun &amp; Multi-Role RBAC ({filteredUsers.length} Akun)
                </h2>
                <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                  Perekaman, perubahan data, pengaturan peran, dan penghapusan akun pengguna hanya dapat dilakukan oleh Admin.
                </p>
              </div>
              {isAdmin && (
                <div className="flex flex-wrap items-center gap-2">
                  {syncPreviewItems.length > 0 && (
                    <button
                      type="button"
                      onClick={() => setSyncModalOpen(true)}
                      className="inline-flex min-h-[40px] shrink-0 items-center justify-center gap-1.5 rounded-xl border border-amber-300 bg-amber-50 px-3.5 py-2 text-xs font-semibold text-amber-900 transition hover:bg-amber-100 dark:border-amber-700/70 dark:bg-amber-950/50 dark:text-amber-200 dark:hover:bg-amber-900/50"
                    >
                      <RefreshCw className="h-3.5 w-3.5" />
                      Sinkronkan dari Data Pegawai ({syncPreviewItems.length})
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={openCreateUserModal}
                    className="inline-flex min-h-[40px] shrink-0 items-center justify-center gap-1.5 rounded-xl bg-pintu-primary px-3.5 py-2 text-xs font-semibold text-pintu-on-primary transition hover:bg-pintu-secondary dark:bg-pintu-accent dark:text-pintu-on-accent dark:hover:opacity-90"
                  >
                    <UserPlus className="h-3.5 w-3.5" />
                    Rekam User
                  </button>
                </div>
              )}
            </div>

            {/* Search & Status Filter Strip */}
            <div className="mb-3 flex flex-col gap-2.5 lg:flex-row lg:items-center lg:justify-between">
              <div className="relative flex-1 lg:max-w-sm">
                <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <input
                  type="search"
                  value={userSearch}
                  onChange={(e) => {
                    setUserSearch(e.target.value);
                    setUserPage(1);
                  }}
                  placeholder="Cari nama, NIP, username, email, atau unit..."
                  className="h-10 w-full rounded-xl border border-[#E5EAF1] bg-[#F3F5F9] pr-3 pl-9 text-xs text-slate-900 outline-none focus:border-pintu-primary focus:bg-white dark:border-[#1E3557] dark:bg-[#091830] dark:text-white dark:focus:border-pintu-accent"
                />
              </div>
              <div className="flex gap-1.5 overflow-x-auto pb-1 lg:pb-0">
                {(
                  [
                    { id: 'Semua', label: 'Semua' },
                    { id: 'Aktif', label: 'Aktif' },
                    { id: 'Menunggu Persetujuan', label: 'Menunggu' },
                    { id: 'Nonaktif', label: 'Nonaktif' },
                  ] as const
                ).map((st) => (
                  <button
                    key={st.id}
                    type="button"
                    onClick={() => {
                      setUserStatusFilter(st.id);
                      setUserPage(1);
                    }}
                    className={`min-h-[34px] shrink-0 rounded-lg px-3 text-xs font-medium whitespace-nowrap transition ${
                      userStatusFilter === st.id
                        ? 'bg-pintu-primary text-pintu-on-primary dark:bg-pintu-accent dark:text-pintu-on-accent'
                        : 'border border-[#E5EAF1] bg-white text-slate-600 dark:border-[#1E3557] dark:bg-[#091830] dark:text-slate-300'
                    }`}
                  >
                    {st.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Filter Koneksi Data Pegawai & Kepegawaian */}
            <div className="mb-4 flex gap-1.5 overflow-x-auto pb-1">
              {(
                [
                  { id: 'Semua', label: `Semua Koneksi (${snapshot.users.length})` },
                  { id: 'linked', label: `Terhubung Pegawai (${userLinkCounts.linked})` },
                  { id: 'non-asn', label: `Non-ASN / Honorer (${userLinkCounts.nonAsn})` },
                  { id: 'unlinked', label: `Belum Terhubung (${userLinkCounts.unlinked})` },
                ] as const
              ).map((lf) => (
                <button
                  key={lf.id}
                  type="button"
                  onClick={() => {
                    setUserLinkFilter(lf.id);
                    setUserPage(1);
                  }}
                  className={`min-h-[30px] shrink-0 rounded-lg px-2.5 text-[11px] font-medium whitespace-nowrap transition ${
                    userLinkFilter === lf.id
                      ? 'bg-[#E9EFF8] text-pintu-ink ring-1 ring-pintu-primary/30 dark:bg-[#152A4A] dark:text-pintu-accent-dark dark:ring-pintu-accent/40'
                      : 'border border-[#E5EAF1] bg-white text-slate-500 hover:text-slate-800 dark:border-[#1E3557] dark:bg-[#091830] dark:text-slate-400 dark:hover:text-slate-200'
                  }`}
                >
                  {lf.label}
                </button>
              ))}
            </div>

            {/* Mobile User Cards */}
            <div className="space-y-3 md:hidden">
              {pagedUsers.rows.length === 0 ? (
                <div className="rounded-xl border border-[#E5EAF1] bg-[#F3F5F9] px-4 py-8 text-center text-xs text-slate-500 dark:border-[#1E3557] dark:bg-[#091830] dark:text-slate-400">
                  Tidak ada akun yang sesuai filter pencarian.
                </div>
              ) : (
                pagedUsers.rows.map((u) => {
                  const unitName = snapshot.unitKerja.find((uk) => uk.unitId === u.unitId)?.kodeUnit || u.unitId;
                  const isSelf = currentUser?.userId === u.userId;
                  const isRoleExpanded = expandedRoleUserId === u.userId;
                  const linkInfo = computeUserPegawaiLinkStatus(u, pegawaiByNip);
                  const initials = (u.nama || 'US')
                    .split(' ')
                    .filter(Boolean)
                    .slice(0, 2)
                    .map((w) => w[0])
                    .join('')
                    .toUpperCase();

                  return (
                    <div
                      key={u.userId}
                      className="space-y-3 rounded-2xl border border-[#E5EAF1] bg-[#F8FAFC] p-3.5 dark:border-[#1E3557] dark:bg-[#091830]"
                    >
                      <div className="flex items-start justify-between gap-2.5">
                        <div className="flex min-w-0 flex-1 items-start gap-2.5">
                          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-pintu-primary text-xs font-bold text-pintu-accent">
                            {initials}
                          </span>
                          <div className="min-w-0 flex-1">
                            <p className="truncate text-sm font-bold text-slate-900 dark:text-white">{u.nama}</p>
                            <p className="font-mono-tabular truncate text-[11px] text-slate-500 dark:text-slate-400">
                              @{u.username} · {unitName}
                            </p>
                          </div>
                        </div>
                        <StatusLabel status={u.statusAkun} />
                      </div>

                      <div className="space-y-1.5 rounded-xl bg-white px-3 py-2 text-[11px] text-slate-600 dark:bg-[#0C1E3A] dark:text-slate-300">
                        <p className="font-medium text-slate-800 dark:text-slate-100">{u.jabatan}</p>
                        <p className="font-mono-tabular truncate text-slate-500 dark:text-slate-400">
                          {u.nip && u.nip !== '-' ? `NIP ${u.nip} · ` : ''}
                          {u.email}
                        </p>
                        <div>
                          <span className={`inline-flex items-center rounded-md px-2 py-0.5 text-[10px] font-semibold ${linkInfo.badgeClass}`}>
                            {linkInfo.label}
                          </span>
                        </div>
                      </div>

                      {/* Active Roles & Collapsible Role Editor */}
                      <div className="space-y-2">
                        <div className="flex items-center justify-between gap-2">
                          <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                            <Shield className="h-3.5 w-3.5 text-pintu-accent" />
                            Peran Aktif ({u.roles.length})
                          </span>
                          {isAdmin && (
                            <button
                              type="button"
                              onClick={() => setExpandedRoleUserId(isRoleExpanded ? null : u.userId)}
                              className="inline-flex min-h-[34px] items-center gap-1 rounded-lg border border-[#E5EAF1] bg-white px-2.5 text-[11px] font-semibold text-pintu-ink dark:border-[#1E3557] dark:bg-[#0C1E3A] dark:text-pintu-accent-dark"
                            >
                              {isRoleExpanded ? 'Selesai' : 'Atur Peran'}
                              {isRoleExpanded ? (
                                <ChevronUp className="h-3.5 w-3.5" />
                              ) : (
                                <ChevronDown className="h-3.5 w-3.5" />
                              )}
                            </button>
                          )}
                        </div>

                        {!isRoleExpanded ? (
                          <div className="flex flex-wrap gap-1.5">
                            {u.roles.length === 0 ? (
                              <span className="text-[11px] text-slate-600 dark:text-slate-400">Belum ada peran</span>
                            ) : (
                              u.roles.map((r) => (
                                <span
                                  key={r}
                                  className="rounded-lg bg-pintu-primary/10 px-2.5 py-1 text-[11px] font-semibold text-pintu-ink dark:bg-pintu-accent/15 dark:text-pintu-accent-dark"
                                >
                                  {r}
                                </span>
                              ))
                            )}
                          </div>
                        ) : (
                          <div className="grid grid-cols-2 gap-1.5 pt-0.5">
                            {ALL_ROLES.filter((r) => r !== 'Sekelik').map((role) => {
                              const active = u.roles.includes(role);
                              return (
                                <button
                                  key={role}
                                  type="button"
                                  disabled={!isAdmin || busyUserId === u.userId}
                                  onClick={() => handleToggleUserRole(u.userId, u.roles, role)}
                                  className={`flex min-h-[38px] items-center justify-between gap-1.5 rounded-xl px-2.5 text-left text-[11px] font-medium transition disabled:opacity-50 ${
                                    active
                                      ? 'bg-pintu-primary text-pintu-on-primary dark:bg-pintu-accent dark:text-pintu-on-accent'
                                      : 'border border-[#E5EAF1] bg-white text-slate-600 dark:border-[#1E3557] dark:bg-[#0C1E3A] dark:text-slate-300'
                                  }`}
                                >
                                  <span className="truncate">{role}</span>
                                  {active && <Check className="h-3.5 w-3.5 shrink-0" />}
                                </button>
                              );
                            })}
                          </div>
                        )}
                      </div>

                      {/* Admin Action Row */}
                      {isAdmin && (
                        <div className="grid grid-cols-3 gap-2 border-t border-[#E5EAF1] pt-2.5 dark:border-[#1E3557]">
                          <button
                            type="button"
                            disabled={busyUserId === u.userId}
                            onClick={() => openEditUserModal(u)}
                            className="inline-flex min-h-[38px] items-center justify-center gap-1 rounded-xl border border-pintu-primary bg-white px-2 text-xs font-semibold text-pintu-ink transition disabled:opacity-50 dark:border-pintu-accent dark:bg-[#0C1E3A] dark:text-pintu-accent-dark"
                          >
                            <Pencil className="h-3.5 w-3.5" />
                            Ubah
                          </button>
                          {u.statusAkun !== 'Aktif' ? (
                            <button
                              type="button"
                              disabled={busyUserId === u.userId}
                              onClick={() => handleUserStatus(u.userId, 'Aktif')}
                              className="inline-flex min-h-[38px] items-center justify-center rounded-xl bg-emerald-600 px-2 text-xs font-semibold text-white transition disabled:opacity-60"
                            >
                              {busyUserId === u.userId ? '...' : 'Aktifkan'}
                            </button>
                          ) : (
                            <button
                              type="button"
                              disabled={isSelf || busyUserId === u.userId}
                              onClick={() => handleUserStatus(u.userId, 'Nonaktif')}
                              className="inline-flex min-h-[38px] items-center justify-center rounded-xl border border-amber-500 bg-white px-2 text-xs font-medium text-amber-700 transition disabled:opacity-40 dark:bg-[#0C1E3A] dark:text-amber-300"
                            >
                              {busyUserId === u.userId ? '...' : 'Nonaktif'}
                            </button>
                          )}
                          <button
                            type="button"
                            disabled={isSelf}
                            onClick={() => setDeleteTargetUser(u)}
                            className="inline-flex min-h-[38px] items-center justify-center gap-1 rounded-xl bg-rose-600 px-2 text-xs font-semibold text-white transition disabled:opacity-40"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                            Hapus
                          </button>
                        </div>
                      )}
                    </div>
                  );
                })
              )}
            </div>

            {/* Desktop User Table */}
            <div className="hidden overflow-x-auto md:block">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-[#E5EAF1] text-slate-500 dark:border-[#1E3557] dark:text-slate-400">
                    <th className="py-2 pr-3 font-medium">Pegawai</th>
                    <th className="py-2 pr-3 font-medium">Status</th>
                    <th className="py-2 pr-3 font-medium">Peran (Multi-Role)</th>
                    {isAdmin && <th className="py-2 font-medium">Aksi</th>}
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E5EAF1] dark:divide-[#1E3557]">
                  {pagedUsers.rows.length === 0 ? (
                    <tr>
                      <td colSpan={isAdmin ? 4 : 3} className="py-8 text-center text-slate-500">
                        Tidak ada akun yang sesuai filter pencarian.
                      </td>
                    </tr>
                  ) : (
                    pagedUsers.rows.map((u) => {
                      const unitName = snapshot.unitKerja.find((uk) => uk.unitId === u.unitId)?.kodeUnit || u.unitId;
                      const isSelf = currentUser?.userId === u.userId;
                      const linkInfo = computeUserPegawaiLinkStatus(u, pegawaiByNip);
                      return (
                        <tr key={u.userId}>
                          <td className="py-3 pr-3 align-top">
                            <p className="font-semibold text-slate-900 dark:text-white">{u.nama}</p>
                            <p className="font-mono-tabular text-[11px] text-slate-500 dark:text-slate-400">
                              {u.username} · {u.email}
                            </p>
                            <p className="text-[11px] text-slate-500 dark:text-slate-400">
                              {u.jabatan} · {unitName}
                              {u.nip && u.nip !== '-' ? ` · NIP ${u.nip}` : ''}
                            </p>
                            <div className="mt-1">
                              <span className={`inline-flex items-center rounded-md px-2 py-0.5 text-[10px] font-semibold ${linkInfo.badgeClass}`}>
                                {linkInfo.label}
                              </span>
                            </div>
                          </td>
                          <td className="py-3 pr-3 align-top">
                            <StatusLabel status={u.statusAkun} />
                          </td>
                          <td className="py-3 pr-3 align-top">
                            <div className="flex max-w-md flex-wrap gap-1">
                              {ALL_ROLES.filter((r) => r !== 'Sekelik').map((role) => {
                                const active = u.roles.includes(role);
                                return (
                                  <button
                                    key={role}
                                    type="button"
                                    disabled={!isAdmin || busyUserId === u.userId}
                                    onClick={() => handleToggleUserRole(u.userId, u.roles, role)}
                                    className={`rounded px-2 py-0.5 text-[10px] font-medium transition disabled:cursor-default disabled:opacity-60 ${
                                      active
                                        ? 'bg-pintu-primary text-pintu-on-primary'
                                        : 'border border-[#E5EAF1] text-slate-500 hover:bg-slate-100 dark:border-[#1E3557] dark:text-slate-300 dark:hover:bg-slate-800'
                                    }`}
                                  >
                                    {role}
                                  </button>
                                );
                              })}
                            </div>
                          </td>
                          {isAdmin && (
                            <td className="py-3 align-top">
                              <div className="flex flex-wrap items-center gap-1.5">
                                <button
                                  type="button"
                                  disabled={busyUserId === u.userId}
                                  onClick={() => openEditUserModal(u)}
                                  className="inline-flex items-center gap-1 rounded border border-pintu-primary px-2.5 py-1 text-[11px] font-semibold text-pintu-ink transition hover:bg-slate-100 disabled:opacity-50 dark:border-pintu-accent dark:text-pintu-accent-dark dark:hover:bg-slate-800"
                                >
                                  <Pencil className="h-3 w-3" />
                                  Ubah
                                </button>
                                {u.statusAkun !== 'Aktif' ? (
                                  <button
                                    type="button"
                                    disabled={busyUserId === u.userId}
                                    onClick={() => handleUserStatus(u.userId, 'Aktif')}
                                    className="rounded bg-emerald-600 px-2.5 py-1 text-[11px] font-semibold text-white transition hover:bg-emerald-700 disabled:opacity-60"
                                  >
                                    {busyUserId === u.userId ? 'Memproses...' : 'Setujui / Aktifkan'}
                                  </button>
                                ) : (
                                  <button
                                    type="button"
                                    disabled={isSelf || busyUserId === u.userId}
                                    onClick={() => handleUserStatus(u.userId, 'Nonaktif')}
                                    title={isSelf ? 'Tidak dapat menonaktifkan akun sendiri' : 'Nonaktifkan akun'}
                                    className="rounded border border-amber-500 px-2.5 py-1 text-[11px] font-medium text-amber-700 transition hover:bg-amber-50 disabled:cursor-not-allowed disabled:opacity-40 dark:text-amber-300 dark:hover:bg-amber-950/30"
                                  >
                                    {busyUserId === u.userId ? 'Memproses...' : 'Nonaktifkan'}
                                  </button>
                                )}
                                <button
                                  type="button"
                                  disabled={isSelf}
                                  onClick={() => setDeleteTargetUser(u)}
                                  title={isSelf ? 'Tidak dapat menghapus akun sendiri' : 'Hapus akun pengguna'}
                                  className="inline-flex items-center gap-1 rounded bg-rose-600 px-2.5 py-1 text-[11px] font-semibold text-white transition hover:bg-rose-700 disabled:cursor-not-allowed disabled:opacity-40"
                                >
                                  <Trash2 className="h-3 w-3" />
                                  Hapus
                                </button>
                              </div>
                            </td>
                          )}
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>

            <div className="mt-4">
              <PaginationControls
                page={pagedUsers.safePage}
                totalPages={pagedUsers.totalPages}
                totalItems={filteredUsers.length}
                onPageChange={setUserPage}
              />
            </div>
          </div>

          {/* Panel 2: Jejak Audit Transaksi */}
          <div
            className={`${userAuditMobileTab === 'audit' ? 'block' : 'hidden md:block'} rounded-xl border border-[#E5EAF1] bg-white p-4 lg:p-5 dark:border-[#1E3557] dark:bg-[#0C1E3A]`}
          >
            <div className="mb-4 flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
              <div>
                <h2 className="flex items-center gap-2 font-display text-base font-semibold text-slate-900 dark:text-white">
                  <History className="h-4 w-4 text-pintu-accent" />
                  Jejak Audit Transaksi ({filteredAuditLogs.length} Log)
                </h2>
                <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                  Riwayat perubahan data dan aktivitas operasional pada seluruh modul PINTU
                </p>
              </div>
              <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
                <div className="relative">
                  <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
                  <input
                    type="search"
                    value={auditSearch}
                    onChange={(e) => {
                      setAuditSearch(e.target.value);
                      setAuditPage(1);
                    }}
                    placeholder="Cari aktor, aksi, ringkasan..."
                    className="h-9 w-full rounded-xl border border-[#E5EAF1] bg-[#F3F5F9] pr-3 pl-9 text-xs text-slate-900 outline-none focus:border-pintu-primary focus:bg-white sm:w-56 dark:border-[#1E3557] dark:bg-[#091830] dark:text-white dark:focus:border-pintu-accent"
                  />
                </div>
                <select
                  value={auditModuleFilter}
                  onChange={(e) => {
                    setAuditModuleFilter(e.target.value);
                    setAuditPage(1);
                  }}
                  className="h-9 rounded-xl border border-[#E5EAF1] bg-white px-3 text-xs text-slate-900 dark:border-[#1E3557] dark:bg-[#091830] dark:text-white"
                >
                  <option value="ALL">Semua Modul</option>
                  {auditModules.map((m) => (
                    <option key={m} value={m}>
                      {m}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  onClick={handleRefreshAuditLogs}
                  disabled={refreshingLogs}
                  className="inline-flex h-9 shrink-0 items-center justify-center gap-1.5 rounded-xl border border-[#E5EAF1] bg-white px-3 text-xs font-semibold text-pintu-ink transition hover:bg-slate-50 disabled:opacity-60 dark:border-[#1E3557] dark:bg-[#091830] dark:text-pintu-accent-dark dark:hover:bg-[#112645]"
                >
                  <RefreshCw className={`h-3.5 w-3.5 ${refreshingLogs ? 'animate-spin' : ''}`} />
                  Muat Ulang
                </button>
              </div>
            </div>

            {/* Mobile Audit Timeline Cards */}
            <div className="space-y-2.5 md:hidden">
              {pagedAudit.rows.length === 0 ? (
                <div className="rounded-xl border border-[#E5EAF1] bg-[#F3F5F9] px-4 py-8 text-center text-xs text-slate-500 dark:border-[#1E3557] dark:bg-[#091830] dark:text-slate-400">
                  Belum ada catatan audit yang sesuai filter.
                </div>
              ) : (
                pagedAudit.rows.map((log) => (
                  <div
                    key={log.logId}
                    className="space-y-2 rounded-2xl border border-[#E5EAF1] bg-[#F8FAFC] p-3.5 dark:border-[#1E3557] dark:bg-[#091830]"
                  >
                    <div className="flex items-center justify-between gap-2 text-[11px]">
                      <div className="flex min-w-0 items-center gap-1.5">
                        <span className="truncate font-semibold text-pintu-ink dark:text-pintu-accent-dark">
                          {log.module}
                        </span>
                        <span className="text-slate-300 dark:text-slate-600">·</span>
                        <span className="font-mono-tabular truncate font-bold text-slate-700 dark:text-slate-200">
                          {log.action}
                        </span>
                      </div>
                      <span className="font-mono-tabular shrink-0 text-[10px] text-slate-500 dark:text-slate-400">
                        {log.timestamp.slice(0, 16).replace('T', ' ')}
                      </span>
                    </div>
                    <p className="text-xs leading-relaxed text-slate-800 dark:text-slate-100">{log.summary}</p>
                    <div className="flex items-center justify-between gap-2 border-t border-[#E5EAF1] pt-2 text-[11px] text-slate-500 dark:border-[#1E3557] dark:text-slate-400">
                      <span className="truncate font-medium text-slate-700 dark:text-slate-300">
                        Oleh: {log.actorName}
                      </span>
                      <span className="font-mono-tabular shrink-0 text-[10px]">{log.targetId}</span>
                    </div>
                  </div>
                ))
              )}
            </div>

            {/* Desktop Audit Table */}
            <div className="hidden overflow-x-auto md:block">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-[#E5EAF1] text-slate-500 dark:border-[#1E3557] dark:text-slate-400">
                    <th className="py-2 pr-3">Waktu</th>
                    <th className="py-2 pr-3">Aktor</th>
                    <th className="py-2 pr-3">Modul</th>
                    <th className="py-2 pr-3">Aksi</th>
                    <th className="py-2">Ringkasan</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E5EAF1] dark:divide-[#1E3557]">
                  {pagedAudit.rows.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="py-8 text-center text-slate-500">
                        Belum ada catatan audit yang sesuai filter.
                      </td>
                    </tr>
                  ) : (
                    pagedAudit.rows.map((log) => (
                      <tr key={log.logId}>
                        <td className="font-mono-tabular whitespace-nowrap py-2.5 pr-3 text-[11px]">
                          {log.timestamp.slice(0, 19).replace('T', ' ')}
                        </td>
                        <td className="py-2.5 pr-3 font-medium text-slate-900 dark:text-white">{log.actorName}</td>
                        <td className="py-2.5 pr-3">{log.module}</td>
                        <td className="font-mono-tabular py-2.5 pr-3 font-semibold">{log.action}</td>
                        <td className="py-2.5 text-slate-600 dark:text-slate-300">{log.summary}</td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
            <div className="mt-3">
              <PaginationControls
                page={pagedAudit.safePage}
                totalPages={pagedAudit.totalPages}
                totalItems={filteredAuditLogs.length}
                onPageChange={setAuditPage}
              />
            </div>
          </div>

          {/* Panel 3: Log Autentikasi, Reset Password & Pengiriman Email */}
          <div
            className={`${userAuditMobileTab === 'audit' ? 'block' : 'hidden md:block'} rounded-xl border border-[#E5EAF1] bg-white p-4 lg:p-5 dark:border-[#1E3557] dark:bg-[#0C1E3A]`}
          >
            <div className="mb-4 flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
              <div>
                <h2 className="flex items-center gap-2 font-display text-base font-semibold text-slate-900 dark:text-white">
                  <Shield className="h-4 w-4 text-pintu-accent" />
                  Log Autentikasi &amp; Reset Password ({filteredAuthLogs.length} Log)
                </h2>
                <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                  Riwayat login, persetujuan akun, permintaan lupa password, serta status pengiriman email verifikasi.
                </p>
              </div>
              <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
                <div className="relative">
                  <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
                  <input
                    type="search"
                    value={authLogSearch}
                    onChange={(e) => {
                      setAuthLogSearch(e.target.value);
                      setAuthLogPage(1);
                    }}
                    placeholder="Cari email, username, keterangan..."
                    className="h-9 w-full rounded-xl border border-[#E5EAF1] bg-[#F3F5F9] pr-3 pl-9 text-xs text-slate-900 outline-none focus:border-pintu-primary focus:bg-white sm:w-56 dark:border-[#1E3557] dark:bg-[#091830] dark:text-white dark:focus:border-pintu-accent"
                  />
                </div>
                <select
                  value={authLogFilter}
                  onChange={(e) => {
                    setAuthLogFilter(e.target.value as 'ALL' | 'RESET' | 'FAILED');
                    setAuthLogPage(1);
                  }}
                  className="h-9 rounded-xl border border-[#E5EAF1] bg-white px-3 text-xs text-slate-900 dark:border-[#1E3557] dark:bg-[#091830] dark:text-white"
                >
                  <option value="ALL">Semua Kejadian</option>
                  <option value="RESET">Reset Password Saja</option>
                  <option value="FAILED">Gagal / Ditolak</option>
                </select>
                <button
                  type="button"
                  onClick={handleRefreshAuditLogs}
                  disabled={refreshingLogs}
                  className="inline-flex h-9 shrink-0 items-center justify-center gap-1.5 rounded-xl border border-[#E5EAF1] bg-white px-3 text-xs font-semibold text-pintu-ink transition hover:bg-slate-50 disabled:opacity-60 dark:border-[#1E3557] dark:bg-[#091830] dark:text-pintu-accent-dark dark:hover:bg-[#112645]"
                >
                  <RefreshCw className={`h-3.5 w-3.5 ${refreshingLogs ? 'animate-spin' : ''}`} />
                  Muat Ulang
                </button>
              </div>
            </div>

            {snapshot.config.modeKoneksi !== 'gas' && (
              <div className="mb-3 flex items-start gap-2.5 rounded-xl border border-amber-300 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-900 dark:border-amber-700/70 dark:bg-amber-950/40 dark:text-amber-200">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-700 dark:text-amber-400" />
                <p>
                  Aplikasi saat ini berjalan dalam <strong>mode Lokal / Sandbox</strong>, sehingga email kode verifikasi reset kata sandi tidak dikirim otomatis. Hubungkan backend <strong>Google Apps Script</strong> di submenu Konfigurasi untuk mengaktifkan pengiriman email, atau ubah kata sandi pengguna langsung melalui tombol <strong>Ubah</strong> di tabel akun di atas.
                </p>
              </div>
            )}

            {/* Mobile Auth Log Cards */}
            <div className="space-y-2.5 md:hidden">
              {pagedAuthLogs.rows.length === 0 ? (
                <div className="rounded-xl border border-[#E5EAF1] bg-[#F3F5F9] px-4 py-8 text-center text-xs text-slate-500 dark:border-[#1E3557] dark:bg-[#091830] dark:text-slate-400">
                  Belum ada log autentikasi atau reset password yang sesuai filter.
                </div>
              ) : (
                pagedAuthLogs.rows.map((log) => (
                  <div
                    key={log.authId}
                    className="space-y-2 rounded-2xl border border-[#E5EAF1] bg-[#F8FAFC] p-3.5 dark:border-[#1E3557] dark:bg-[#091830]"
                  >
                    <div className="flex items-center justify-between gap-2 text-[11px]">
                      <span className="font-mono-tabular truncate font-bold text-pintu-ink dark:text-pintu-accent-dark">
                        {log.event}
                      </span>
                      <span
                        className={`shrink-0 rounded-md px-2 py-0.5 text-[10px] font-semibold ${
                          log.success
                            ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/70 dark:text-emerald-300'
                            : 'bg-rose-100 text-rose-800 dark:bg-rose-950/70 dark:text-rose-300'
                        }`}
                      >
                        {log.success ? 'Berhasil' : 'Gagal'}
                      </span>
                    </div>
                    <p className="text-xs leading-relaxed text-slate-800 dark:text-slate-100">{log.note || '-'}</p>
                    <div className="flex items-center justify-between gap-2 border-t border-[#E5EAF1] pt-2 text-[11px] text-slate-500 dark:border-[#1E3557] dark:text-slate-400">
                      <span className="truncate font-medium text-slate-700 dark:text-slate-300">{log.username}</span>
                      <span className="font-mono-tabular shrink-0 text-[10px]">
                        {String(log.timestamp || '').slice(0, 16).replace('T', ' ')}
                      </span>
                    </div>
                  </div>
                ))
              )}
            </div>

            {/* Desktop Auth Log Table */}
            <div className="hidden overflow-x-auto md:block">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-[#E5EAF1] text-slate-500 dark:border-[#1E3557] dark:text-slate-400">
                    <th className="py-2 pr-3">Waktu</th>
                    <th className="py-2 pr-3">Akun / Email</th>
                    <th className="py-2 pr-3">Kejadian</th>
                    <th className="py-2 pr-3">Status</th>
                    <th className="py-2">Keterangan</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E5EAF1] dark:divide-[#1E3557]">
                  {pagedAuthLogs.rows.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="py-8 text-center text-slate-500 dark:text-slate-400">
                        Belum ada log autentikasi atau reset password yang sesuai filter.
                      </td>
                    </tr>
                  ) : (
                    pagedAuthLogs.rows.map((log) => (
                      <tr key={log.authId}>
                        <td className="font-mono-tabular whitespace-nowrap py-2.5 pr-3 text-[11px]">
                          {String(log.timestamp || '').slice(0, 19).replace('T', ' ')}
                        </td>
                        <td className="py-2.5 pr-3 font-medium text-slate-900 dark:text-white">{log.username}</td>
                        <td className="font-mono-tabular py-2.5 pr-3 font-semibold text-pintu-ink dark:text-pintu-accent-dark">
                          {log.event}
                        </td>
                        <td className="py-2.5 pr-3">
                          <span
                            className={`inline-flex rounded-md px-2 py-0.5 text-[10px] font-semibold ${
                              log.success
                                ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/70 dark:text-emerald-300'
                                : 'bg-rose-100 text-rose-800 dark:bg-rose-950/70 dark:text-rose-300'
                            }`}
                          >
                            {log.success ? 'Berhasil' : 'Gagal'}
                          </span>
                        </td>
                        <td className="py-2.5 text-slate-700 dark:text-slate-300">{log.note || '-'}</td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
            <div className="mt-3">
              <PaginationControls
                page={pagedAuthLogs.safePage}
                totalPages={pagedAuthLogs.totalPages}
                totalItems={filteredAuthLogs.length}
                onPageChange={setAuthLogPage}
              />
            </div>
          </div>
        </div>
      )}

      {/* 3. Kendaraan, Peralatan & Driver */}
      {pengaturanSubmenu === 'kendaraan-peralatan' && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          {/* Master Kendaraan Dinas (R/U/H) */}
          <div className="space-y-4 rounded-xl border border-[#E5EAF1] bg-white p-5 dark:border-[#1E3557] dark:bg-[#0C1E3A]">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">Master Kendaraan Dinas</h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Rekam, ubah, atau hapus armada kendaraan operasional kantor.
                </p>
              </div>
              <span className="font-mono-tabular rounded-md bg-slate-100 px-2.5 py-1 text-[11px] font-semibold text-slate-700 dark:bg-slate-800 dark:text-slate-200">
                {snapshot.kendaraan.length} Unit
              </span>
            </div>

            {snapshot.kendaraan.length === 0 ? (
              <div className="rounded-lg border border-dashed border-[#E5EAF1] px-4 py-6 text-center text-xs text-slate-500 dark:border-[#1E3557] dark:text-slate-400">
                Belum ada data kendaraan dinas. Gunakan form di bawah untuk merekam armada pertama.
              </div>
            ) : (
              <>
                <div className="space-y-2 text-xs">
                  {pagedKendaraan.rows.map((k) => {
                  const statusTone =
                    k.status === 'Tersedia'
                      ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300'
                      : k.status === 'Digunakan'
                        ? 'bg-sky-100 text-sky-800 dark:bg-sky-950/60 dark:text-sky-300'
                        : 'bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300';
                  const isBeingEdited = editingCar?.kendaraanId === k.kendaraanId;
                  return (
                    <div
                      key={k.kendaraanId}
                      className={`flex flex-col gap-2.5 rounded-lg border p-3 transition sm:flex-row sm:items-center sm:justify-between ${
                        isBeingEdited
                          ? 'border-pintu-primary bg-pintu-primary/5 dark:border-pintu-accent dark:bg-pintu-accent/10'
                          : 'border-[#E5EAF1] dark:border-[#1E3557]'
                      }`}
                    >
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="font-mono-tabular rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-semibold text-slate-700 dark:bg-slate-800 dark:text-slate-200">
                            {k.kode}
                          </span>
                          <strong className="font-mono-tabular text-slate-900 dark:text-white">{k.nopol}</strong>
                          <span className={`rounded px-2 py-0.5 text-[10px] font-semibold ${statusTone}`}>
                            {k.status}
                          </span>
                        </div>
                        <p className="mt-0.5 text-[11px] text-slate-600 dark:text-slate-300">
                          {k.merkJenis} · Kapasitas {k.kapasitas} org · {k.konsumsiBbmKmPerLiter} km/L
                        </p>
                      </div>
                      <div className="flex shrink-0 items-center gap-2">
                        <button
                          type="button"
                          onClick={() => startEditCar(k)}
                          className="inline-flex min-h-[34px] items-center gap-1 rounded-md border border-[#E5EAF1] px-2.5 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-50 dark:border-[#1E3557] dark:text-slate-200 dark:hover:bg-slate-800"
                        >
                          <Pencil className="h-3 w-3" /> Ubah
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            setDeleteMasterTarget({
                              collection: 'kendaraan',
                              idField: 'kendaraanId',
                              idValue: k.kendaraanId,
                              title: `${k.nopol} · ${k.merkJenis}`,
                              subtitle: `Kode ${k.kode} · Kapasitas ${k.kapasitas} orang · Status ${k.status}`,
                              label: 'Kendaraan Dinas',
                            })
                          }
                          className="inline-flex min-h-[34px] items-center gap-1 rounded-md border border-rose-200 px-2.5 py-1 text-[11px] font-medium text-rose-600 hover:bg-rose-50 dark:border-rose-900/50 dark:text-rose-400 dark:hover:bg-rose-950/40"
                        >
                          <Trash2 className="h-3 w-3" /> Hapus
                        </button>
                      </div>
                    </div>
                  );
                  })}
                </div>
                <PaginationControls
                  page={pagedKendaraan.safePage}
                  totalPages={pagedKendaraan.totalPages}
                  totalItems={snapshot.kendaraan.length}
                  onPageChange={setKendaraanPage}
                />
              </>
            )}

            <form
              onSubmit={handleSubmitCar}
              className="space-y-3 border-t border-[#E5EAF1] pt-3 dark:border-[#1E3557]"
            >
              <div className="flex items-center justify-between gap-2">
                <p className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                  {editingCar ? `Ubah Kendaraan: ${editingCar.nopol}` : 'Rekam Kendaraan Dinas Baru'}
                </p>
                {editingCar && (
                  <button
                    type="button"
                    onClick={resetCarForm}
                    className="text-[11px] font-medium text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200"
                  >
                    Batal Ubah
                  </button>
                )}
              </div>
              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-12">
                <div className="sm:col-span-4">
                  <label className="mb-1 block text-[11px] font-medium text-slate-600 dark:text-slate-300">
                    Kode Unit
                  </label>
                  <input
                    type="text"
                    value={carKode}
                    onChange={(e) => setCarKode(e.target.value)}
                    placeholder={`MOB-${snapshot.kendaraan.length + 1}`}
                    className="font-mono-tabular w-full rounded-lg border border-[#E5EAF1] bg-white px-2.5 py-2 text-xs uppercase text-slate-900 dark:border-[#1E3557] dark:bg-[#091830] dark:text-white"
                  />
                </div>
                <div className="sm:col-span-4">
                  <label className="mb-1 block text-[11px] font-medium text-slate-600 dark:text-slate-300">
                    No. Polisi <span className="text-rose-500">*</span>
                  </label>
                  <input
                    type="text"
                    required
                    value={carNopol}
                    onChange={(e) => setCarNopol(e.target.value)}
                    placeholder="BE xxxx YY"
                    className="font-mono-tabular w-full rounded-lg border border-[#E5EAF1] bg-white px-2.5 py-2 text-xs uppercase text-slate-900 dark:border-[#1E3557] dark:bg-[#091830] dark:text-white"
                  />
                </div>
                <div className="sm:col-span-4">
                  <label className="mb-1 block text-[11px] font-medium text-slate-600 dark:text-slate-300">
                    Status Armada
                  </label>
                  <select
                    value={carStatus}
                    onChange={(e) => setCarStatus(e.target.value as Kendaraan['status'])}
                    className="w-full rounded-lg border border-[#E5EAF1] bg-white px-2.5 py-2 text-xs text-slate-900 dark:border-[#1E3557] dark:bg-[#091830] dark:text-white"
                  >
                    <option value="Tersedia">Tersedia</option>
                    <option value="Digunakan">Digunakan</option>
                    <option value="Perawatan">Perawatan</option>
                  </select>
                </div>
                <div className="sm:col-span-6">
                  <label className="mb-1 block text-[11px] font-medium text-slate-600 dark:text-slate-300">
                    Merk &amp; Jenis Kendaraan <span className="text-rose-500">*</span>
                  </label>
                  <input
                    type="text"
                    required
                    value={carMerk}
                    onChange={(e) => setCarMerk(e.target.value)}
                    placeholder="Contoh: Toyota Innova Zenix"
                    className="w-full rounded-lg border border-[#E5EAF1] bg-white px-2.5 py-2 text-xs text-slate-900 dark:border-[#1E3557] dark:bg-[#091830] dark:text-white"
                  />
                </div>
                <div className="sm:col-span-3">
                  <label className="mb-1 block text-[11px] font-medium text-slate-600 dark:text-slate-300">
                    Kapasitas (Org)
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={50}
                    value={carKapasitas}
                    onChange={(e) => setCarKapasitas(Number(e.target.value))}
                    className="font-mono-tabular w-full rounded-lg border border-[#E5EAF1] bg-white px-2.5 py-2 text-xs text-slate-900 dark:border-[#1E3557] dark:bg-[#091830] dark:text-white"
                  />
                </div>
                <div className="sm:col-span-3">
                  <label className="mb-1 block text-[11px] font-medium text-slate-600 dark:text-slate-300">
                    BBM (km/L)
                  </label>
                  <input
                    type="number"
                    min={1}
                    step="0.1"
                    value={carBbm}
                    onChange={(e) => setCarBbm(Number(e.target.value))}
                    className="font-mono-tabular w-full rounded-lg border border-[#E5EAF1] bg-white px-2.5 py-2 text-xs text-slate-900 dark:border-[#1E3557] dark:bg-[#091830] dark:text-white"
                  />
                </div>
              </div>
              <div className="flex flex-wrap justify-end gap-2">
                {editingCar && (
                  <button
                    type="button"
                    disabled={carSubmitting}
                    onClick={resetCarForm}
                    className="rounded-lg border border-[#E5EAF1] px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-[#1E3557] dark:text-slate-200 dark:hover:bg-slate-800"
                  >
                    Batal
                  </button>
                )}
                <button
                  type="submit"
                  disabled={carSubmitting}
                  className="inline-flex min-h-[36px] items-center gap-1 rounded-lg bg-pintu-primary px-3.5 py-1.5 text-xs font-semibold text-pintu-on-primary transition hover:bg-pintu-secondary disabled:opacity-50"
                >
                  {editingCar ? (
                    <>
                      <Check className="h-3.5 w-3.5" />
                      {carSubmitting ? 'Menyimpan...' : 'Simpan Perubahan'}
                    </>
                  ) : (
                    <>
                      <Plus className="h-3.5 w-3.5" />
                      {carSubmitting ? 'Menyimpan...' : 'Tambah Kendaraan'}
                    </>
                  )}
                </button>
              </div>
            </form>
          </div>

          {/* Master Peralatan Elektronik (R/U/H) */}
          <div className="space-y-4 rounded-xl border border-[#E5EAF1] bg-white p-5 dark:border-[#1E3557] dark:bg-[#0C1E3A]">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">Master Peralatan Elektronik</h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Rekam, ubah, atau hapus inventaris perangkat peminjaman acara.
                </p>
              </div>
              <span className="font-mono-tabular rounded-md bg-slate-100 px-2.5 py-1 text-[11px] font-semibold text-slate-700 dark:bg-slate-800 dark:text-slate-200">
                {hasAlatFilter ? `${filteredPeralatan.length} / ${snapshot.peralatan.length} Alat` : `${snapshot.peralatan.length} Alat`}
              </span>
            </div>

            {snapshot.peralatan.length > 0 && (
              <div className="space-y-2.5 rounded-xl border border-[#E5EAF1] bg-[#F8FAFC] p-3 dark:border-[#1E3557] dark:bg-[#091830]/60">
                {/* Baris 1: Pencarian + Tombol Filter mobile */}
                <div className="flex items-center gap-2">
                  <div className="relative flex-1">
                    <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
                    <input
                      type="text"
                      inputMode="search"
                      aria-label="Cari peralatan elektronik"
                      value={alatSearch}
                      onChange={(e) => {
                        setAlatSearch(e.target.value);
                        setAlatPage(1);
                      }}
                      placeholder="Cari kode atau nama alat..."
                      className={`h-10 w-full rounded-xl border border-[#E5EAF1] bg-white pl-9 text-xs text-slate-900 placeholder:text-slate-400 outline-none transition focus:border-pintu-primary focus:ring-2 focus:ring-pintu-primary/15 dark:border-[#1E3557] dark:bg-[#0C1E3A] dark:text-white dark:placeholder:text-slate-500 dark:focus:border-pintu-accent dark:focus:ring-pintu-accent/20 ${
                        alatSearch ? 'pr-9' : 'pr-3'
                      }`}
                    />
                    {alatSearch && (
                      <button
                        type="button"
                        onClick={() => {
                          setAlatSearch('');
                          setAlatPage(1);
                        }}
                        aria-label="Hapus pencarian peralatan"
                        className="absolute top-1/2 right-1.5 inline-flex h-7 w-7 -translate-y-1/2 items-center justify-center rounded-lg text-slate-400 transition hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200"
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                  <button
                    type="button"
                    aria-expanded={alatFilterOpen}
                    aria-controls="alat-advanced-filters"
                    onClick={() => setAlatFilterOpen((prev) => !prev)}
                    className={`inline-flex h-10 shrink-0 items-center gap-1.5 rounded-xl border px-3 text-xs font-medium transition md:hidden ${
                      alatFilterOpen || activeAlatAdvancedFilterCount > 0
                        ? 'border-pintu-primary bg-pintu-primary/10 text-pintu-ink dark:border-pintu-accent dark:bg-pintu-accent/15 dark:text-pintu-accent-dark'
                        : 'border-[#E5EAF1] bg-white text-slate-700 hover:bg-slate-50 dark:border-[#1E3557] dark:bg-[#0C1E3A] dark:text-slate-200 dark:hover:bg-slate-800'
                    }`}
                  >
                    <SlidersHorizontal className="h-3.5 w-3.5" />
                    <span>Filter</span>
                    {activeAlatAdvancedFilterCount > 0 && (
                      <span className="font-mono-tabular inline-flex h-4 min-w-[16px] items-center justify-center rounded-full bg-pintu-primary px-1 text-[10px] font-bold text-pintu-on-primary dark:bg-pintu-accent dark:text-[#091830]">
                        {activeAlatAdvancedFilterCount}
                      </span>
                    )}
                  </button>
                </div>

                {/* Baris 2: Segmented Status (1-tap di Web & PWA) + Dropdown Kategori & Kondisi */}
                <div className="flex flex-col gap-2.5 md:flex-row md:items-end md:gap-3">
                  <div className="min-w-0 md:shrink-0">
                    <span className="mb-1 hidden text-[10px] font-semibold tracking-wider text-slate-500 uppercase md:block dark:text-slate-400">
                      Status
                    </span>
                    <div
                      role="group"
                      aria-label="Filter status ketersediaan peralatan"
                      className="flex items-center gap-1 overflow-x-auto rounded-xl bg-[#EAF0F7] p-1 dark:bg-[#061124]"
                    >
                      {(
                        [
                          { id: 'ALL', label: 'Semua', count: snapshot.peralatan.length },
                          { id: 'Tersedia', label: 'Tersedia', count: alatCounts.status.Tersedia },
                          { id: 'Dipinjam', label: 'Dipinjam', count: alatCounts.status.Dipinjam },
                        ] as const
                      ).map((opt) => {
                        const isActive = alatStatusFilter === opt.id;
                        return (
                          <button
                            key={opt.id}
                            type="button"
                            aria-pressed={isActive}
                            onClick={() => {
                              setAlatStatusFilter(opt.id);
                              setAlatPage(1);
                            }}
                            className={`inline-flex min-h-[34px] flex-1 items-center justify-center gap-1.5 whitespace-nowrap rounded-lg px-2.5 text-xs font-medium transition md:flex-none md:min-h-[32px] md:px-3 ${
                              isActive
                                ? 'bg-white font-semibold text-pintu-primary shadow-sm ring-1 ring-[#E5EAF1] dark:bg-[#0C1E3A] dark:text-pintu-accent-dark dark:ring-[#29436E]'
                                : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
                            }`}
                          >
                            <span>{opt.label}</span>
                            <span
                              className={`font-mono-tabular text-[10px] ${
                                isActive
                                  ? 'text-pintu-primary/80 dark:text-pintu-accent-dark/80'
                                  : 'text-slate-500 dark:text-slate-400'
                              }`}
                            >
                              {opt.count}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Dropdown berlabel: selalu terlihat di desktop, dapat dibuka/tutup di mobile PWA */}
                  <div
                    id="alat-advanced-filters"
                    className={`${
                      alatFilterOpen ? 'grid' : 'hidden'
                    } flex-1 grid-cols-1 gap-2 sm:grid-cols-2 md:grid`}
                  >
                    <label className="block min-w-0">
                      <span className="mb-1 block text-[10px] font-semibold tracking-wider text-slate-500 uppercase dark:text-slate-400">
                        Kategori
                      </span>
                      <div className="relative">
                        <select
                          aria-label="Filter kategori master peralatan"
                          value={alatKategoriFilter}
                          onChange={(e) => {
                            setAlatKategoriFilter(e.target.value as 'ALL' | PeralatanElektronik['kategori']);
                            setAlatPage(1);
                          }}
                          className="h-10 w-full appearance-none rounded-xl border border-[#E5EAF1] bg-white pr-8 pl-3 text-xs font-medium text-slate-700 outline-none transition focus:border-pintu-primary focus:ring-2 focus:ring-pintu-primary/15 dark:border-[#1E3557] dark:bg-[#0C1E3A] dark:text-slate-200 dark:focus:border-pintu-accent dark:focus:ring-pintu-accent/20"
                        >
                          <option value="ALL">Semua Kategori ({snapshot.peralatan.length})</option>
                          <option value="Laptop">Laptop ({alatCounts.kategori.Laptop})</option>
                          <option value="Kamera">Kamera ({alatCounts.kategori.Kamera})</option>
                          <option value="Proyektor">Proyektor ({alatCounts.kategori.Proyektor})</option>
                          <option value="Audio">Audio ({alatCounts.kategori.Audio})</option>
                          <option value="Lainnya">Lainnya ({alatCounts.kategori.Lainnya})</option>
                        </select>
                        <ChevronDown className="pointer-events-none absolute top-1/2 right-2.5 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                      </div>
                    </label>
                    <label className="block min-w-0">
                      <span className="mb-1 block text-[10px] font-semibold tracking-wider text-slate-500 uppercase dark:text-slate-400">
                        Kondisi
                      </span>
                      <div className="relative">
                        <select
                          aria-label="Filter kondisi master peralatan"
                          value={alatKondisiFilter}
                          onChange={(e) => {
                            setAlatKondisiFilter(e.target.value as 'ALL' | PeralatanElektronik['kondisi']);
                            setAlatPage(1);
                          }}
                          className="h-10 w-full appearance-none rounded-xl border border-[#E5EAF1] bg-white pr-8 pl-3 text-xs font-medium text-slate-700 outline-none transition focus:border-pintu-primary focus:ring-2 focus:ring-pintu-primary/15 dark:border-[#1E3557] dark:bg-[#0C1E3A] dark:text-slate-200 dark:focus:border-pintu-accent dark:focus:ring-pintu-accent/20"
                        >
                          <option value="ALL">Semua Kondisi ({snapshot.peralatan.length})</option>
                          <option value="Baik">Baik ({alatCounts.kondisi.Baik})</option>
                          <option value="Perbaikan">Perbaikan ({alatCounts.kondisi.Perbaikan})</option>
                        </select>
                        <ChevronDown className="pointer-events-none absolute top-1/2 right-2.5 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                      </div>
                    </label>
                  </div>
                </div>

                {/* Baris 3: Ringkasan filter aktif & tombol hapus per filter */}
                {hasAlatFilter && (
                  <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#E5EAF1] pt-2 dark:border-[#1E3557]">
                    <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                      <span className="text-slate-500 dark:text-slate-400">Filter aktif:</span>
                      {alatSearch.trim() && (
                        <button
                          type="button"
                          onClick={() => {
                            setAlatSearch('');
                            setAlatPage(1);
                          }}
                          className="inline-flex min-h-[26px] items-center gap-1 rounded-md border border-[#E5EAF1] bg-white px-2 py-0.5 font-medium text-slate-700 transition hover:border-rose-300 hover:bg-rose-50 hover:text-rose-700 dark:border-[#243B61] dark:bg-[#0C1E3A] dark:text-slate-200 dark:hover:border-rose-900/60 dark:hover:bg-rose-950/40 dark:hover:text-rose-300"
                        >
                          <span className="max-w-[140px] truncate">“{alatSearch.trim()}”</span>
                          <X className="h-3 w-3 shrink-0" />
                        </button>
                      )}
                      {alatStatusFilter !== 'ALL' && (
                        <button
                          type="button"
                          onClick={() => {
                            setAlatStatusFilter('ALL');
                            setAlatPage(1);
                          }}
                          className="inline-flex min-h-[26px] items-center gap-1 rounded-md border border-[#E5EAF1] bg-white px-2 py-0.5 font-medium text-slate-700 transition hover:border-rose-300 hover:bg-rose-50 hover:text-rose-700 dark:border-[#243B61] dark:bg-[#0C1E3A] dark:text-slate-200 dark:hover:border-rose-900/60 dark:hover:bg-rose-950/40 dark:hover:text-rose-300"
                        >
                          <span>Status: {alatStatusFilter}</span>
                          <X className="h-3 w-3 shrink-0" />
                        </button>
                      )}
                      {alatKategoriFilter !== 'ALL' && (
                        <button
                          type="button"
                          onClick={() => {
                            setAlatKategoriFilter('ALL');
                            setAlatPage(1);
                          }}
                          className="inline-flex min-h-[26px] items-center gap-1 rounded-md border border-[#E5EAF1] bg-white px-2 py-0.5 font-medium text-slate-700 transition hover:border-rose-300 hover:bg-rose-50 hover:text-rose-700 dark:border-[#243B61] dark:bg-[#0C1E3A] dark:text-slate-200 dark:hover:border-rose-900/60 dark:hover:bg-rose-950/40 dark:hover:text-rose-300"
                        >
                          <span>Kategori: {alatKategoriFilter}</span>
                          <X className="h-3 w-3 shrink-0" />
                        </button>
                      )}
                      {alatKondisiFilter !== 'ALL' && (
                        <button
                          type="button"
                          onClick={() => {
                            setAlatKondisiFilter('ALL');
                            setAlatPage(1);
                          }}
                          className="inline-flex min-h-[26px] items-center gap-1 rounded-md border border-[#E5EAF1] bg-white px-2 py-0.5 font-medium text-slate-700 transition hover:border-rose-300 hover:bg-rose-50 hover:text-rose-700 dark:border-[#243B61] dark:bg-[#0C1E3A] dark:text-slate-200 dark:hover:border-rose-900/60 dark:hover:bg-rose-950/40 dark:hover:text-rose-300"
                        >
                          <span>Kondisi: {alatKondisiFilter}</span>
                          <X className="h-3 w-3 shrink-0" />
                        </button>
                      )}
                    </div>
                    <button
                      type="button"
                      onClick={resetAlatFilters}
                      className="inline-flex min-h-[28px] shrink-0 items-center gap-1 rounded-md px-2 py-1 text-[11px] font-semibold text-pintu-ink transition hover:bg-slate-200/70 dark:text-pintu-accent-dark dark:hover:bg-slate-800/80"
                    >
                      <RotateCcw className="h-3 w-3" />
                      Reset Semua
                    </button>
                  </div>
                )}
              </div>
            )}

            {snapshot.peralatan.length === 0 ? (
              <div className="rounded-lg border border-dashed border-[#E5EAF1] px-4 py-6 text-center text-xs text-slate-500 dark:border-[#1E3557] dark:text-slate-400">
                Belum ada data peralatan elektronik. Gunakan form di bawah untuk merekam peralatan pertama.
              </div>
            ) : filteredPeralatan.length === 0 ? (
              <div className="rounded-lg border border-dashed border-[#E5EAF1] px-4 py-6 text-center text-xs text-slate-500 dark:border-[#1E3557] dark:text-slate-400">
                <p>Tidak ada peralatan elektronik yang sesuai dengan pencarian atau filter.</p>
                <button
                  type="button"
                  onClick={resetAlatFilters}
                  className="mt-2 inline-flex items-center gap-1 rounded-md border border-[#E5EAF1] bg-white px-2.5 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-50 dark:border-[#1E3557] dark:bg-[#091830] dark:text-slate-200 dark:hover:bg-slate-800"
                >
                  <RotateCcw className="h-3 w-3" />
                  Tampilkan Semua
                </button>
              </div>
            ) : (
              <>
                <div className="space-y-2 text-xs">
                  {pagedPeralatan.rows.map((a) => {
                    const statusTone =
                      a.status === 'Tersedia'
                        ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300'
                        : 'bg-sky-100 text-sky-800 dark:bg-sky-950/60 dark:text-sky-300';
                    const kondisiTone =
                      a.kondisi === 'Baik'
                        ? 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-200'
                        : 'bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300';
                    const isBeingEdited = editingAlat?.alatId === a.alatId;
                    return (
                      <div
                        key={a.alatId}
                        className={`flex flex-col gap-2.5 rounded-lg border p-3 transition sm:flex-row sm:items-center sm:justify-between ${
                          isBeingEdited
                            ? 'border-pintu-primary bg-pintu-primary/5 dark:border-pintu-accent dark:bg-pintu-accent/10'
                            : 'border-[#E5EAF1] dark:border-[#1E3557]'
                        }`}
                      >
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="font-mono-tabular rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-semibold text-slate-700 dark:bg-slate-800 dark:text-slate-200">
                              {a.kode}
                            </span>
                            <strong className="text-slate-900 dark:text-white">{a.namaAlat}</strong>
                          </div>
                          <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[10px]">
                            <span className="rounded bg-indigo-50 px-2 py-0.5 font-medium text-indigo-700 dark:bg-indigo-950/50 dark:text-indigo-300">
                              {a.kategori}
                            </span>
                            <span className={`rounded px-2 py-0.5 font-semibold ${kondisiTone}`}>
                              Kondisi: {a.kondisi}
                            </span>
                            <span className={`rounded px-2 py-0.5 font-semibold ${statusTone}`}>
                              {a.status}
                            </span>
                          </div>
                        </div>
                        <div className="flex shrink-0 items-center gap-2">
                          <button
                            type="button"
                            onClick={() => startEditAlat(a)}
                            className="inline-flex min-h-[34px] items-center gap-1 rounded-md border border-[#E5EAF1] px-2.5 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-50 dark:border-[#1E3557] dark:text-slate-200 dark:hover:bg-slate-800"
                          >
                            <Pencil className="h-3 w-3" /> Ubah
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              setDeleteMasterTarget({
                                collection: 'peralatan',
                                idField: 'alatId',
                                idValue: a.alatId,
                                title: a.namaAlat,
                                subtitle: `Kode ${a.kode} · Kategori ${a.kategori} · Kondisi ${a.kondisi}`,
                                label: 'Peralatan Elektronik',
                              })
                            }
                            className="inline-flex min-h-[34px] items-center gap-1 rounded-md border border-rose-200 px-2.5 py-1 text-[11px] font-medium text-rose-600 hover:bg-rose-50 dark:border-rose-900/50 dark:text-rose-400 dark:hover:bg-rose-950/40"
                          >
                            <Trash2 className="h-3 w-3" /> Hapus
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
                <PaginationControls
                  page={pagedPeralatan.safePage}
                  totalPages={pagedPeralatan.totalPages}
                  totalItems={filteredPeralatan.length}
                  onPageChange={setAlatPage}
                />
              </>
            )}

            <form
              onSubmit={handleSubmitAlat}
              className="space-y-3 border-t border-[#E5EAF1] pt-3 dark:border-[#1E3557]"
            >
              <div className="flex items-center justify-between gap-2">
                <p className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                  {editingAlat ? `Ubah Peralatan: ${editingAlat.namaAlat}` : 'Rekam Peralatan Elektronik Baru'}
                </p>
                {editingAlat && (
                  <button
                    type="button"
                    onClick={resetAlatForm}
                    className="text-[11px] font-medium text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200"
                  >
                    Batal Ubah
                  </button>
                )}
              </div>
              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-12">
                <div className="sm:col-span-4">
                  <label className="mb-1 block text-[11px] font-medium text-slate-600 dark:text-slate-300">
                    Kode Alat
                  </label>
                  <input
                    type="text"
                    value={alatKode}
                    onChange={(e) => setAlatKode(e.target.value)}
                    placeholder={`ELK-${snapshot.peralatan.length + 1}`}
                    className="font-mono-tabular w-full rounded-lg border border-[#E5EAF1] bg-white px-2.5 py-2 text-xs uppercase text-slate-900 dark:border-[#1E3557] dark:bg-[#091830] dark:text-white"
                  />
                </div>
                <div className="sm:col-span-4">
                  <label className="mb-1 block text-[11px] font-medium text-slate-600 dark:text-slate-300">
                    Kategori
                  </label>
                  <select
                    value={alatKat}
                    onChange={(e) => setAlatKat(e.target.value as PeralatanElektronik['kategori'])}
                    className="w-full rounded-lg border border-[#E5EAF1] bg-white px-2.5 py-2 text-xs text-slate-900 dark:border-[#1E3557] dark:bg-[#091830] dark:text-white"
                  >
                    <option value="Laptop">Laptop</option>
                    <option value="Kamera">Kamera</option>
                    <option value="Proyektor">Proyektor</option>
                    <option value="Audio">Audio</option>
                    <option value="Lainnya">Lainnya</option>
                  </select>
                </div>
                <div className="sm:col-span-4">
                  <label className="mb-1 block text-[11px] font-medium text-slate-600 dark:text-slate-300">
                    Kondisi
                  </label>
                  <select
                    value={alatKondisi}
                    onChange={(e) => setAlatKondisi(e.target.value as PeralatanElektronik['kondisi'])}
                    className="w-full rounded-lg border border-[#E5EAF1] bg-white px-2.5 py-2 text-xs text-slate-900 dark:border-[#1E3557] dark:bg-[#091830] dark:text-white"
                  >
                    <option value="Baik">Baik</option>
                    <option value="Perbaikan">Perbaikan</option>
                  </select>
                </div>
                <div className="sm:col-span-8">
                  <label className="mb-1 block text-[11px] font-medium text-slate-600 dark:text-slate-300">
                    Nama &amp; Tipe Peralatan <span className="text-rose-500">*</span>
                  </label>
                  <input
                    type="text"
                    required
                    value={alatNama}
                    onChange={(e) => setAlatNama(e.target.value)}
                    placeholder="Contoh: Proyektor Epson EB-X500"
                    className="w-full rounded-lg border border-[#E5EAF1] bg-white px-2.5 py-2 text-xs text-slate-900 dark:border-[#1E3557] dark:bg-[#091830] dark:text-white"
                  />
                </div>
                <div className="sm:col-span-4">
                  <label className="mb-1 block text-[11px] font-medium text-slate-600 dark:text-slate-300">
                    Status Ketersediaan
                  </label>
                  <select
                    value={alatStatus}
                    onChange={(e) => setAlatStatus(e.target.value as PeralatanElektronik['status'])}
                    className="w-full rounded-lg border border-[#E5EAF1] bg-white px-2.5 py-2 text-xs text-slate-900 dark:border-[#1E3557] dark:bg-[#091830] dark:text-white"
                  >
                    <option value="Tersedia">Tersedia</option>
                    <option value="Dipinjam">Dipinjam</option>
                  </select>
                </div>
              </div>
              <div className="flex flex-wrap justify-end gap-2">
                {editingAlat && (
                  <button
                    type="button"
                    disabled={alatSubmitting}
                    onClick={resetAlatForm}
                    className="rounded-lg border border-[#E5EAF1] px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-[#1E3557] dark:text-slate-200 dark:hover:bg-slate-800"
                  >
                    Batal
                  </button>
                )}
                <button
                  type="submit"
                  disabled={alatSubmitting}
                  className="inline-flex min-h-[36px] items-center gap-1 rounded-lg bg-pintu-primary px-3.5 py-1.5 text-xs font-semibold text-pintu-on-primary transition hover:bg-pintu-secondary disabled:opacity-50"
                >
                  {editingAlat ? (
                    <>
                      <Check className="h-3.5 w-3.5" />
                      {alatSubmitting ? 'Menyimpan...' : 'Simpan Perubahan'}
                    </>
                  ) : (
                    <>
                      <Plus className="h-3.5 w-3.5" />
                      {alatSubmitting ? 'Menyimpan...' : 'Tambah Peralatan'}
                    </>
                  )}
                </button>
              </div>
            </form>
          </div>

          <div className="space-y-4 rounded-xl border border-[#E5EAF1] bg-white p-5 lg:col-span-2 dark:border-[#1E3557] dark:bg-[#0C1E3A]">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
                  Master Driver / Pengemudi Dinas
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Rekam, ubah, atau hapus daftar pengemudi kendaraan dinas yang muncul pada penugasan peminjaman armada.
                </p>
              </div>
              <span className="font-mono-tabular rounded-md bg-slate-100 px-2.5 py-1 text-[11px] font-semibold text-slate-700 dark:bg-slate-800 dark:text-slate-200">
                {snapshot.drivers.length} Driver
              </span>
            </div>

            {snapshot.drivers.length === 0 ? (
              <div className="rounded-lg border border-dashed border-[#E5EAF1] px-4 py-6 text-center text-xs text-slate-500 dark:border-[#1E3557] dark:text-slate-400">
                Belum ada data driver tercatat. Gunakan form di bawah ini untuk merekam driver pertama.
              </div>
            ) : (
              <>
                <div className="grid grid-cols-1 gap-2.5 text-xs sm:grid-cols-2">
                  {pagedDrivers.rows.map((drv) => {
                  const statusTone =
                    drv.status === 'Siaga'
                      ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300'
                      : drv.status === 'Bertugas'
                        ? 'bg-sky-100 text-sky-800 dark:bg-sky-950/60 dark:text-sky-300'
                        : 'bg-rose-100 text-rose-800 dark:bg-rose-950/60 dark:text-rose-300';
                  const isBeingEdited = editingDriver?.driverId === drv.driverId;
                  return (
                    <div
                      key={drv.driverId}
                      className={`flex items-center justify-between gap-3 rounded-lg border p-3 transition ${
                        isBeingEdited
                          ? 'border-pintu-primary bg-pintu-primary/5 dark:border-pintu-accent dark:bg-pintu-accent/10'
                          : 'border-[#E5EAF1] dark:border-[#1E3557]'
                      }`}
                    >
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="truncate font-semibold text-slate-900 dark:text-white">{drv.nama}</span>
                          <span className={`rounded px-2 py-0.5 text-[10px] font-semibold ${statusTone}`}>
                            {drv.status}
                          </span>
                        </div>
                        <p className="font-mono-tabular mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                          WA: {drv.noWa || '-'}
                        </p>
                      </div>
                      <div className="flex shrink-0 items-center gap-2">
                        <button
                          type="button"
                          onClick={() => startEditDriver(drv)}
                          className="inline-flex items-center gap-1 rounded-md border border-[#E5EAF1] px-2.5 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-50 dark:border-[#1E3557] dark:text-slate-200 dark:hover:bg-slate-800"
                        >
                          <Pencil className="h-3 w-3" /> Ubah
                        </button>
                        <button
                          type="button"
                          onClick={() => setDeleteTargetDriver(drv)}
                          className="inline-flex items-center gap-1 rounded-md border border-rose-200 px-2.5 py-1 text-[11px] font-medium text-rose-600 hover:bg-rose-50 dark:border-rose-900/50 dark:text-rose-400 dark:hover:bg-rose-950/40"
                        >
                          <Trash2 className="h-3 w-3" /> Hapus
                        </button>
                      </div>
                    </div>
                  );
                  })}
                </div>
                <PaginationControls
                  page={pagedDrivers.safePage}
                  totalPages={pagedDrivers.totalPages}
                  totalItems={snapshot.drivers.length}
                  onPageChange={setDriverPage}
                />
              </>
            )}

            <form
              onSubmit={handleSubmitDriver}
              className="space-y-3 border-t border-[#E5EAF1] pt-3 dark:border-[#1E3557]"
            >
              <div className="flex items-center justify-between gap-2">
                <p className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                  {editingDriver ? `Ubah Data Driver: ${editingDriver.nama}` : 'Rekam Driver Baru'}
                </p>
                {editingDriver && (
                  <button
                    type="button"
                    onClick={resetDriverForm}
                    className="text-[11px] font-medium text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200"
                  >
                    Batal Ubah
                  </button>
                )}
              </div>
              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-12">
                <div className="sm:col-span-5">
                  <label className="mb-1 block text-[11px] font-medium text-slate-600 dark:text-slate-300">
                    Nama Driver <span className="text-rose-500">*</span>
                  </label>
                  <input
                    type="text"
                    required
                    value={driverNama}
                    onChange={(e) => setDriverNama(e.target.value)}
                    placeholder="Nama lengkap pengemudi"
                    className="w-full rounded-lg border border-[#E5EAF1] bg-white px-2.5 py-1.5 text-xs text-slate-900 dark:border-[#1E3557] dark:bg-[#091830] dark:text-white"
                  />
                </div>
                <div className="sm:col-span-4">
                  <label className="mb-1 block text-[11px] font-medium text-slate-600 dark:text-slate-300">
                    Nomor WhatsApp <span className="text-rose-500">*</span>
                  </label>
                  <input
                    type="tel"
                    required
                    value={driverNoWa}
                    onChange={(e) => setDriverNoWa(e.target.value)}
                    placeholder="08xxxxxxxxxx"
                    className="font-mono-tabular w-full rounded-lg border border-[#E5EAF1] bg-white px-2.5 py-1.5 text-xs text-slate-900 dark:border-[#1E3557] dark:bg-[#091830] dark:text-white"
                  />
                </div>
                <div className="sm:col-span-3">
                  <label className="mb-1 block text-[11px] font-medium text-slate-600 dark:text-slate-300">
                    Status Driver
                  </label>
                  <select
                    value={driverStatus}
                    onChange={(e) => setDriverStatus(e.target.value as Driver['status'])}
                    className="w-full rounded-lg border border-[#E5EAF1] bg-white px-2.5 py-1.5 text-xs text-slate-900 dark:border-[#1E3557] dark:bg-[#091830] dark:text-white"
                  >
                    <option value="Siaga">Siaga</option>
                    <option value="Bertugas">Bertugas</option>
                    <option value="Izin">Izin</option>
                  </select>
                </div>
              </div>
              <div className="flex flex-wrap justify-end gap-2">
                {editingDriver && (
                  <button
                    type="button"
                    disabled={driverSubmitting}
                    onClick={resetDriverForm}
                    className="rounded-lg border border-[#E5EAF1] px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-[#1E3557] dark:text-slate-200 dark:hover:bg-slate-800"
                  >
                    Batal
                  </button>
                )}
                <button
                  type="submit"
                  disabled={driverSubmitting}
                  className="inline-flex items-center gap-1 rounded-lg bg-pintu-primary px-3.5 py-1.5 text-xs font-semibold text-pintu-on-primary transition hover:bg-pintu-secondary disabled:opacity-50"
                >
                  {editingDriver ? (
                    <>
                      <Check className="h-3.5 w-3.5" />
                      {driverSubmitting ? 'Menyimpan...' : 'Simpan Perubahan'}
                    </>
                  ) : (
                    <>
                      <Plus className="h-3.5 w-3.5" />
                      {driverSubmitting ? 'Menyimpan...' : 'Tambah Driver'}
                    </>
                  )}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* 4. Stok ATK */}
      {pengaturanSubmenu === 'stok-atk' && (
        <div className="space-y-4 rounded-xl border border-[#E5EAF1] bg-white p-5 dark:border-[#1E3557] dark:bg-[#0C1E3A]">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">Perekaman Master &amp; Stok ATK</h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Rekam, ubah, perbarui saldo stok, atau hapus daftar barang alat tulis kantor.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={downloadAtkTemplate}
                className="inline-flex min-h-[34px] items-center gap-1.5 rounded-lg border border-[#E5EAF1] bg-white px-2.5 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-50 dark:border-[#1E3557] dark:bg-[#091830] dark:text-slate-200 dark:hover:bg-slate-800"
              >
                <Download className="h-3.5 w-3.5" />
                Template Excel
              </button>
              {snapshot.atkMaster.length > 0 && (
                <button
                  type="button"
                  onClick={() => exportAtkWorkbook(snapshot.atkMaster)}
                  className="inline-flex min-h-[34px] items-center gap-1.5 rounded-lg border border-[#E5EAF1] bg-white px-2.5 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-50 dark:border-[#1E3557] dark:bg-[#091830] dark:text-slate-200 dark:hover:bg-slate-800"
                >
                  <FileSpreadsheet className="h-3.5 w-3.5" />
                  Ekspor Excel
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  resetAtkImport();
                  setAtkImportOpen(true);
                }}
                className="inline-flex min-h-[34px] items-center gap-1.5 rounded-lg bg-pintu-primary px-3 py-1 text-[11px] font-semibold text-pintu-on-primary transition hover:bg-pintu-secondary"
              >
                <Upload className="h-3.5 w-3.5" />
                Impor Massal Excel
              </button>
              <span className="font-mono-tabular rounded-md bg-slate-100 px-2.5 py-1 text-[11px] font-semibold text-slate-700 dark:bg-slate-800 dark:text-slate-200">
                {snapshot.atkMaster.length} Item
              </span>
            </div>
          </div>

          {snapshot.atkMaster.length === 0 ? (
            <div className="rounded-lg border border-dashed border-[#E5EAF1] px-4 py-6 text-center text-xs text-slate-500 dark:border-[#1E3557] dark:text-slate-400">
              Belum ada data item ATK. Gunakan form di bawah untuk merekam item pertama.
            </div>
          ) : (
            <>
              <div className="grid grid-cols-1 gap-2.5 text-xs sm:grid-cols-2">
                {pagedAtk.rows.map((m) => {
                const isLowStock = m.stokSaatIni <= m.stokMinimal;
                const isBeingEdited = editingAtk?.atkId === m.atkId;
                return (
                  <div
                    key={m.atkId}
                    className={`flex flex-col justify-between gap-3 rounded-lg border p-3 transition sm:flex-row sm:items-center ${
                      isBeingEdited
                        ? 'border-pintu-primary bg-pintu-primary/5 dark:border-pintu-accent dark:bg-pintu-accent/10'
                        : 'border-[#E5EAF1] dark:border-[#1E3557]'
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="font-mono-tabular rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-semibold text-slate-700 dark:bg-slate-800 dark:text-slate-200">
                          {m.kode}
                        </span>
                        <p className="font-semibold text-slate-900 dark:text-white">{m.namaBarang}</p>
                        {isLowStock && (
                          <span className="rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-semibold text-amber-800 dark:bg-amber-950/60 dark:text-amber-300">
                            Stok Menipis
                          </span>
                        )}
                      </div>
                      <p className="font-mono-tabular mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                        Stok: {m.stokSaatIni} {m.satuan} · Min: {m.stokMinimal} {m.satuan}
                      </p>
                    </div>
                    <div className="flex flex-wrap shrink-0 items-center gap-1.5">
                      <button
                        type="button"
                        disabled={busyAtkStockId === m.atkId}
                        onClick={() => handleQuickAddAtkStock(m)}
                        className="inline-flex min-h-[34px] items-center rounded-md border border-pintu-primary px-2.5 py-1 text-[11px] font-medium text-pintu-ink hover:bg-slate-50 disabled:opacity-50 dark:border-pintu-accent dark:text-pintu-accent-dark dark:hover:bg-slate-800"
                      >
                        {busyAtkStockId === m.atkId ? '...' : '+10 Stok'}
                      </button>
                      <button
                        type="button"
                        onClick={() => startEditAtk(m)}
                        className="inline-flex min-h-[34px] items-center gap-1 rounded-md border border-[#E5EAF1] px-2.5 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-50 dark:border-[#1E3557] dark:text-slate-200 dark:hover:bg-slate-800"
                      >
                        <Pencil className="h-3 w-3" /> Ubah
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          setDeleteMasterTarget({
                            collection: 'atkMaster',
                            idField: 'atkId',
                            idValue: m.atkId,
                            title: `${m.kode} — ${m.namaBarang}`,
                            subtitle: `Stok saat ini: ${m.stokSaatIni} ${m.satuan} (Min: ${m.stokMinimal})`,
                            label: 'Item ATK',
                          })
                        }
                        className="inline-flex min-h-[34px] items-center gap-1 rounded-md border border-rose-200 px-2.5 py-1 text-[11px] font-medium text-rose-600 hover:bg-rose-50 dark:border-rose-900/50 dark:text-rose-400 dark:hover:bg-rose-950/40"
                      >
                        <Trash2 className="h-3 w-3" /> Hapus
                      </button>
                    </div>
                  </div>
                );
                })}
              </div>
              <PaginationControls
                page={pagedAtk.safePage}
                totalPages={pagedAtk.totalPages}
                totalItems={snapshot.atkMaster.length}
                onPageChange={setAtkPage}
              />
            </>
          )}

          <form
            onSubmit={handleSubmitAtk}
            className="space-y-3 border-t border-[#E5EAF1] pt-3 dark:border-[#1E3557]"
          >
            <div className="flex items-center justify-between gap-2">
              <p className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                {editingAtk ? `Ubah Item ATK: ${editingAtk.namaBarang}` : 'Rekam Item ATK Baru'}
              </p>
              {editingAtk && (
                <button
                  type="button"
                  onClick={resetAtkForm}
                  className="text-[11px] font-medium text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200"
                >
                  Batal Ubah
                </button>
              )}
            </div>
            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-12">
              <div className="sm:col-span-2">
                <label className="mb-1 block text-[11px] font-medium text-slate-600 dark:text-slate-300">
                  Kode ATK
                </label>
                <input
                  type="text"
                  value={atkKode}
                  onChange={(e) => setAtkKode(e.target.value)}
                  placeholder={`ATK-${snapshot.atkMaster.length + 1}`}
                  className="font-mono-tabular w-full rounded-lg border border-[#E5EAF1] bg-white px-2.5 py-2 text-xs uppercase text-slate-900 dark:border-[#1E3557] dark:bg-[#091830] dark:text-white"
                />
              </div>
              <div className="sm:col-span-4">
                <label className="mb-1 block text-[11px] font-medium text-slate-600 dark:text-slate-300">
                  Nama Barang ATK <span className="text-rose-500">*</span>
                </label>
                <input
                  type="text"
                  required
                  value={atkNama}
                  onChange={(e) => setAtkNama(e.target.value)}
                  placeholder="Contoh: Kertas HVS A4 80gr"
                  className="w-full rounded-lg border border-[#E5EAF1] bg-white px-2.5 py-2 text-xs text-slate-900 dark:border-[#1E3557] dark:bg-[#091830] dark:text-white"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="mb-1 block text-[11px] font-medium text-slate-600 dark:text-slate-300">
                  Satuan <span className="text-rose-500">*</span>
                </label>
                <input
                  type="text"
                  required
                  value={atkSatuan}
                  onChange={(e) => setAtkSatuan(e.target.value)}
                  placeholder="Rim / Box / Pcs"
                  className="w-full rounded-lg border border-[#E5EAF1] bg-white px-2.5 py-2 text-xs text-slate-900 dark:border-[#1E3557] dark:bg-[#091830] dark:text-white"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="mb-1 block text-[11px] font-medium text-slate-600 dark:text-slate-300">
                  Stok Saat Ini
                </label>
                <input
                  type="number"
                  min={0}
                  value={atkStok}
                  onChange={(e) => setAtkStok(Number(e.target.value))}
                  className="font-mono-tabular w-full rounded-lg border border-[#E5EAF1] bg-white px-2.5 py-2 text-xs text-slate-900 dark:border-[#1E3557] dark:bg-[#091830] dark:text-white"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="mb-1 block text-[11px] font-medium text-slate-600 dark:text-slate-300">
                  Stok Minimal
                </label>
                <input
                  type="number"
                  min={0}
                  value={atkStokMin}
                  onChange={(e) => setAtkStokMin(Number(e.target.value))}
                  className="font-mono-tabular w-full rounded-lg border border-[#E5EAF1] bg-white px-2.5 py-2 text-xs text-slate-900 dark:border-[#1E3557] dark:bg-[#091830] dark:text-white"
                />
              </div>
            </div>
            <div className="flex flex-wrap justify-end gap-2">
              {editingAtk && (
                <button
                  type="button"
                  disabled={atkSubmitting}
                  onClick={resetAtkForm}
                  className="rounded-lg border border-[#E5EAF1] px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-[#1E3557] dark:text-slate-200 dark:hover:bg-slate-800"
                >
                  Batal
                </button>
              )}
              <button
                type="submit"
                disabled={atkSubmitting}
                className="inline-flex min-h-[36px] items-center gap-1 rounded-lg bg-pintu-primary px-3.5 py-1.5 text-xs font-semibold text-pintu-on-primary transition hover:bg-pintu-secondary disabled:opacity-50"
              >
                {editingAtk ? (
                  <>
                    <Check className="h-3.5 w-3.5" />
                    {atkSubmitting ? 'Menyimpan...' : 'Simpan Perubahan'}
                  </>
                ) : (
                  <>
                    <Plus className="h-3.5 w-3.5" />
                    {atkSubmitting ? 'Menyimpan...' : 'Simpan Item ATK'}
                  </>
                )}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* 5. Rumah Dinas Master */}
      {pengaturanSubmenu === 'rumah-dinas-master' && (
        <div className="space-y-4 rounded-xl border border-[#E5EAF1] bg-white p-5 dark:border-[#1E3557] dark:bg-[#0C1E3A]">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">Perekaman Daftar Rumah Dinas</h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Rekam, ubah, atau hapus master unit rumah dinas beserta tipe dan kondisi hunian.
              </p>
            </div>
            <span className="font-mono-tabular rounded-md bg-slate-100 px-2.5 py-1 text-[11px] font-semibold text-slate-700 dark:bg-slate-800 dark:text-slate-200">
              {snapshot.rumahDinas.length} Unit
            </span>
          </div>

          {snapshot.rumahDinas.length === 0 ? (
            <div className="rounded-lg border border-dashed border-[#E5EAF1] px-4 py-6 text-center text-xs text-slate-500 dark:border-[#1E3557] dark:text-slate-400">
              Belum ada data rumah dinas. Gunakan form di bawah untuk merekam unit pertama.
            </div>
          ) : (
            <>
              <div className="space-y-2 text-xs">
                {pagedRumdin.rows.map((r) => {
                const statusTone =
                  r.statusKondisi === 'Baik/Layak Huni' || r.statusKondisi === 'Layak Huni'
                    ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300'
                    : r.statusKondisi === 'Rusak Berat'
                      ? 'bg-rose-100 text-rose-800 dark:bg-rose-950/60 dark:text-rose-300'
                      : 'bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300';
                const isBeingEdited = editingRumdin?.rumdinId === r.rumdinId;
                return (
                  <div
                    key={r.rumdinId}
                    className={`flex flex-col gap-2.5 rounded-lg border p-3 transition sm:flex-row sm:items-center sm:justify-between ${
                      isBeingEdited
                        ? 'border-pintu-primary bg-pintu-primary/5 dark:border-pintu-accent dark:bg-pintu-accent/10'
                        : 'border-[#E5EAF1] dark:border-[#1E3557]'
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="font-mono-tabular rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-semibold text-slate-700 dark:bg-slate-800 dark:text-slate-200">
                          {r.kodeRumah}
                        </span>
                        <p className="font-semibold text-slate-900 dark:text-white">{r.namaRumah}</p>
                        <span className="rounded bg-indigo-50 px-2 py-0.5 text-[10px] font-medium text-indigo-700 dark:bg-indigo-950/50 dark:text-indigo-300">
                          {r.tipe}
                        </span>
                        <span className={`rounded px-2 py-0.5 text-[10px] font-semibold ${statusTone}`}>
                          {r.statusKondisi}
                        </span>
                      </div>
                      <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">{r.alamat}</p>
                    </div>
                    <div className="flex shrink-0 items-center gap-2">
                      <button
                        type="button"
                        onClick={() => startEditRumdin(r)}
                        className="inline-flex min-h-[34px] items-center gap-1 rounded-md border border-[#E5EAF1] px-2.5 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-50 dark:border-[#1E3557] dark:text-slate-200 dark:hover:bg-slate-800"
                      >
                        <Pencil className="h-3 w-3" /> Ubah
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          setDeleteMasterTarget({
                            collection: 'rumahDinas',
                            idField: 'rumdinId',
                            idValue: r.rumdinId,
                            title: `${r.kodeRumah} — ${r.namaRumah}`,
                            subtitle: `${r.tipe} · ${r.alamat}`,
                            label: 'Rumah Dinas',
                          })
                        }
                        className="inline-flex min-h-[34px] items-center gap-1 rounded-md border border-rose-200 px-2.5 py-1 text-[11px] font-medium text-rose-600 hover:bg-rose-50 dark:border-rose-900/50 dark:text-rose-400 dark:hover:bg-rose-950/40"
                      >
                        <Trash2 className="h-3 w-3" /> Hapus
                      </button>
                    </div>
                  </div>
                );
                })}
              </div>
              <PaginationControls
                page={pagedRumdin.safePage}
                totalPages={pagedRumdin.totalPages}
                totalItems={snapshot.rumahDinas.length}
                onPageChange={setRumdinPage}
              />
            </>
          )}

          <form
            onSubmit={handleSubmitRumdin}
            className="space-y-3 border-t border-[#E5EAF1] pt-3 dark:border-[#1E3557]"
          >
            <div className="flex items-center justify-between gap-2">
              <p className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                {editingRumdin ? `Ubah Rumah Dinas: ${editingRumdin.namaRumah}` : 'Rekam Rumah Dinas Baru'}
              </p>
              {editingRumdin && (
                <button
                  type="button"
                  onClick={resetRumdinForm}
                  className="text-[11px] font-medium text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200"
                >
                  Batal Ubah
                </button>
              )}
            </div>
            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-12">
              <div className="sm:col-span-2">
                <label className="mb-1 block text-[11px] font-medium text-slate-600 dark:text-slate-300">
                  Kode Rumah
                </label>
                <input
                  type="text"
                  value={rumdinKode}
                  onChange={(e) => setRumdinKode(e.target.value)}
                  placeholder={`RD-${snapshot.rumahDinas.length + 1}`}
                  className="font-mono-tabular w-full rounded-lg border border-[#E5EAF1] bg-white px-2.5 py-2 text-xs uppercase text-slate-900 dark:border-[#1E3557] dark:bg-[#091830] dark:text-white"
                />
              </div>
              <div className="sm:col-span-4">
                <label className="mb-1 block text-[11px] font-medium text-slate-600 dark:text-slate-300">
                  Nama Rumah Dinas <span className="text-rose-500">*</span>
                </label>
                <input
                  type="text"
                  required
                  value={rumdinNama}
                  onChange={(e) => setRumdinNama(e.target.value)}
                  placeholder="Contoh: Rumah Dinas Pahoman 01"
                  className="w-full rounded-lg border border-[#E5EAF1] bg-white px-2.5 py-2 text-xs text-slate-900 dark:border-[#1E3557] dark:bg-[#091830] dark:text-white"
                />
              </div>
              <div className="sm:col-span-3">
                <label className="mb-1 block text-[11px] font-medium text-slate-600 dark:text-slate-300">
                  Tipe / Luas
                </label>
                <input
                  type="text"
                  value={rumdinTipe}
                  onChange={(e) => setRumdinTipe(e.target.value)}
                  placeholder="Tipe C / 90 m²"
                  className="w-full rounded-lg border border-[#E5EAF1] bg-white px-2.5 py-2 text-xs text-slate-900 dark:border-[#1E3557] dark:bg-[#091830] dark:text-white"
                />
              </div>
              <div className="sm:col-span-3">
                <label className="mb-1 block text-[11px] font-medium text-slate-600 dark:text-slate-300">
                  Status Kondisi
                </label>
                <select
                  value={rumdinStatusKondisi}
                  onChange={(e) => setRumdinStatusKondisi(e.target.value as RumahDinas['statusKondisi'])}
                  className="w-full rounded-lg border border-[#E5EAF1] bg-white px-2.5 py-2 text-xs text-slate-900 dark:border-[#1E3557] dark:bg-[#091830] dark:text-white"
                >
                  <option value="Baik/Layak Huni">Baik/Layak Huni</option>
                  <option value="Rusak Ringan">Rusak Ringan</option>
                  <option value="Rusak Berat">Rusak Berat</option>
                </select>
              </div>
              <div className="sm:col-span-12">
                <label className="mb-1 block text-[11px] font-medium text-slate-600 dark:text-slate-300">
                  Alamat Lengkap
                </label>
                <input
                  type="text"
                  value={rumdinAlamat}
                  onChange={(e) => setRumdinAlamat(e.target.value)}
                  placeholder="Alamat lengkap rumah dinas"
                  className="w-full rounded-lg border border-[#E5EAF1] bg-white px-2.5 py-2 text-xs text-slate-900 dark:border-[#1E3557] dark:bg-[#091830] dark:text-white"
                />
              </div>
            </div>
            <div className="flex flex-wrap justify-end gap-2">
              {editingRumdin && (
                <button
                  type="button"
                  disabled={rumdinSubmitting}
                  onClick={resetRumdinForm}
                  className="rounded-lg border border-[#E5EAF1] px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-[#1E3557] dark:text-slate-200 dark:hover:bg-slate-800"
                >
                  Batal
                </button>
              )}
              <button
                type="submit"
                disabled={rumdinSubmitting}
                className="inline-flex min-h-[36px] items-center gap-1 rounded-lg bg-pintu-primary px-3.5 py-1.5 text-xs font-semibold text-pintu-on-primary transition hover:bg-pintu-secondary disabled:opacity-50"
              >
                {editingRumdin ? (
                  <>
                    <Check className="h-3.5 w-3.5" />
                    {rumdinSubmitting ? 'Menyimpan...' : 'Simpan Perubahan'}
                  </>
                ) : (
                  <>
                    <Plus className="h-3.5 w-3.5" />
                    {rumdinSubmitting ? 'Menyimpan...' : 'Tambah Rumah Dinas'}
                  </>
                )}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* 6. Kategori Agenda */}
      {pengaturanSubmenu === 'kategori-agenda' && (
        <div className="space-y-4 rounded-xl border border-[#E5EAF1] bg-white p-5 dark:border-[#1E3557] dark:bg-[#0C1E3A]">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">Perekaman Kategori Kegiatan / Agenda</h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Rekam, ubah, atau hapus kategori label warna kegiatan pada kalender &amp; rekam agenda.
              </p>
            </div>
            <span className="font-mono-tabular rounded-md bg-slate-100 px-2.5 py-1 text-[11px] font-semibold text-slate-700 dark:bg-slate-800 dark:text-slate-200">
              {snapshot.kategoriKegiatan.length} Kategori
            </span>
          </div>

          {snapshot.kategoriKegiatan.length === 0 ? (
            <div className="rounded-lg border border-dashed border-[#E5EAF1] px-4 py-6 text-center text-xs text-slate-500 dark:border-[#1E3557] dark:text-slate-400">
              Belum ada kategori agenda. Gunakan form di bawah untuk merekam kategori pertama.
            </div>
          ) : (
            <>
              <div className="space-y-2 text-xs">
                {pagedKategori.rows.map((k) => {
                const isBeingEdited = editingKat?.kategoriId === k.kategoriId;
                return (
                  <div
                    key={k.kategoriId}
                    className={`flex flex-col gap-2.5 rounded-lg border p-3 transition sm:flex-row sm:items-center sm:justify-between ${
                      isBeingEdited
                        ? 'border-pintu-primary bg-pintu-primary/5 dark:border-pintu-accent dark:bg-pintu-accent/10'
                        : 'border-[#E5EAF1] dark:border-[#1E3557]'
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2 font-medium text-slate-900 dark:text-white">
                        <span className="h-3.5 w-3.5 shrink-0 rounded-sm border border-black/10" style={{ backgroundColor: k.kodeWarna }} />
                        <span className="font-semibold">{k.namaKategori}</span>
                        <span className="font-mono-tabular rounded bg-slate-100 px-1.5 py-0.5 text-[10px] text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                          {k.kodeWarna}
                        </span>
                      </div>
                      {k.deskripsi && (
                        <p className="mt-0.5 pl-5.5 text-[11px] text-slate-500 dark:text-slate-400">{k.deskripsi}</p>
                      )}
                    </div>
                    <div className="flex shrink-0 items-center gap-2">
                      <button
                        type="button"
                        onClick={() => startEditKat(k)}
                        className="inline-flex min-h-[34px] items-center gap-1 rounded-md border border-[#E5EAF1] px-2.5 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-50 dark:border-[#1E3557] dark:text-slate-200 dark:hover:bg-slate-800"
                      >
                        <Pencil className="h-3 w-3" /> Ubah
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          setDeleteMasterTarget({
                            collection: 'kategoriKegiatan',
                            idField: 'kategoriId',
                            idValue: k.kategoriId,
                            title: k.namaKategori,
                            subtitle: k.deskripsi || `Warna badge ${k.kodeWarna}`,
                            label: 'Kategori Agenda',
                          })
                        }
                        className="inline-flex min-h-[34px] items-center gap-1 rounded-md border border-rose-200 px-2.5 py-1 text-[11px] font-medium text-rose-600 hover:bg-rose-50 dark:border-rose-900/50 dark:text-rose-400 dark:hover:bg-rose-950/40"
                      >
                        <Trash2 className="h-3 w-3" /> Hapus
                      </button>
                    </div>
                  </div>
                );
                })}
              </div>
              <PaginationControls
                page={pagedKategori.safePage}
                totalPages={pagedKategori.totalPages}
                totalItems={snapshot.kategoriKegiatan.length}
                onPageChange={setKategoriPage}
              />
            </>
          )}

          <form
            onSubmit={handleSubmitKat}
            className="space-y-3 border-t border-[#E5EAF1] pt-3 dark:border-[#1E3557]"
          >
            <div className="flex items-center justify-between gap-2">
              <p className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                {editingKat ? `Ubah Kategori: ${editingKat.namaKategori}` : 'Rekam Kategori Kegiatan Baru'}
              </p>
              {editingKat && (
                <button
                  type="button"
                  onClick={resetKatForm}
                  className="text-[11px] font-medium text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200"
                >
                  Batal Ubah
                </button>
              )}
            </div>
            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-12">
              <div className="sm:col-span-2">
                <label className="mb-1 block text-[11px] font-medium text-slate-600 dark:text-slate-300">
                  Warna Label
                </label>
                <div className="flex items-center gap-2">
                  <input
                    type="color"
                    value={katWarna}
                    onChange={(e) => setKatWarna(e.target.value)}
                    className="h-9 w-12 cursor-pointer rounded border border-[#E5EAF1] bg-white dark:border-[#1E3557] dark:bg-[#091830]"
                  />
                  <span className="font-mono-tabular text-[11px] text-slate-500 dark:text-slate-400">{katWarna}</span>
                </div>
              </div>
              <div className="sm:col-span-5">
                <label className="mb-1 block text-[11px] font-medium text-slate-600 dark:text-slate-300">
                  Nama Kategori Kegiatan <span className="text-rose-500">*</span>
                </label>
                <input
                  type="text"
                  required
                  value={katNama}
                  onChange={(e) => setKatNama(e.target.value)}
                  placeholder="Contoh: Rapat Koordinasi / Kunjungan Kerja"
                  className="w-full rounded-lg border border-[#E5EAF1] bg-white px-3 py-2 text-xs text-slate-900 dark:border-[#1E3557] dark:bg-[#091830] dark:text-white"
                />
              </div>
              <div className="sm:col-span-5">
                <label className="mb-1 block text-[11px] font-medium text-slate-600 dark:text-slate-300">
                  Deskripsi (Opsional)
                </label>
                <input
                  type="text"
                  value={katDeskripsi}
                  onChange={(e) => setKatDeskripsi(e.target.value)}
                  placeholder="Keterangan singkat penggunaan kategori"
                  className="w-full rounded-lg border border-[#E5EAF1] bg-white px-3 py-2 text-xs text-slate-900 dark:border-[#1E3557] dark:bg-[#091830] dark:text-white"
                />
              </div>
            </div>
            <div className="flex flex-wrap justify-end gap-2">
              {editingKat && (
                <button
                  type="button"
                  disabled={katSubmitting}
                  onClick={resetKatForm}
                  className="rounded-lg border border-[#E5EAF1] px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-[#1E3557] dark:text-slate-200 dark:hover:bg-slate-800"
                >
                  Batal
                </button>
              )}
              <button
                type="submit"
                disabled={katSubmitting}
                className="inline-flex min-h-[36px] items-center gap-1 rounded-lg bg-pintu-primary px-4 py-1.5 text-xs font-semibold text-pintu-on-primary transition hover:bg-pintu-secondary disabled:opacity-50"
              >
                {editingKat ? (
                  <>
                    <Check className="h-3.5 w-3.5" />
                    {katSubmitting ? 'Menyimpan...' : 'Simpan Perubahan'}
                  </>
                ) : (
                  <>
                    <Plus className="h-3.5 w-3.5" />
                    {katSubmitting ? 'Menyimpan...' : 'Simpan Kategori'}
                  </>
                )}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* 7. Daftar Ruangan */}
      {pengaturanSubmenu === 'daftar-ruangan' && (
        <div className="space-y-4 rounded-xl border border-[#E5EAF1] bg-white p-5 dark:border-[#1E3557] dark:bg-[#0C1E3A]">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">Perekaman Daftar Ruangan Rapat</h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Rekam, ubah, atau hapus ruang pertemuan fisik maupun virtual default untuk penjadwalan agenda.
              </p>
            </div>
            <span className="font-mono-tabular rounded-md bg-slate-100 px-2.5 py-1 text-[11px] font-semibold text-slate-700 dark:bg-slate-800 dark:text-slate-200">
              {snapshot.ruangan.length} Ruangan
            </span>
          </div>

          {snapshot.ruangan.length === 0 ? (
            <div className="rounded-lg border border-dashed border-[#E5EAF1] px-4 py-6 text-center text-xs text-slate-500 dark:border-[#1E3557] dark:text-slate-400">
              Belum ada data ruangan rapat. Gunakan form di bawah untuk merekam ruangan pertama.
            </div>
          ) : (
            <div className="space-y-2 text-xs">
              {snapshot.ruangan.map((r) => {
                const isBeingEdited = editingRoom?.ruanganId === r.ruanganId;
                return (
                  <div
                    key={r.ruanganId}
                    className={`flex flex-col gap-2.5 rounded-lg border p-3 transition sm:flex-row sm:items-center sm:justify-between ${
                      isBeingEdited
                        ? 'border-pintu-primary bg-pintu-primary/5 dark:border-pintu-accent dark:bg-pintu-accent/10'
                        : 'border-[#E5EAF1] dark:border-[#1E3557]'
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <strong className="text-slate-900 dark:text-white">{r.namaRuangan}</strong>
                        {r.isVirtualDefault && (
                          <span className="rounded bg-sky-100 px-2 py-0.5 text-[10px] font-semibold text-sky-800 dark:bg-sky-950/60 dark:text-sky-300">
                            Virtual Default
                          </span>
                        )}
                      </div>
                      <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                        Kapasitas {r.kapasitas} orang · {r.lokasi}
                      </p>
                    </div>
                    <div className="flex shrink-0 items-center gap-2">
                      <button
                        type="button"
                        onClick={() => startEditRoom(r)}
                        className="inline-flex min-h-[34px] items-center gap-1 rounded-md border border-[#E5EAF1] px-2.5 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-50 dark:border-[#1E3557] dark:text-slate-200 dark:hover:bg-slate-800"
                      >
                        <Pencil className="h-3 w-3" /> Ubah
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          setDeleteMasterTarget({
                            collection: 'ruangan',
                            idField: 'ruanganId',
                            idValue: r.ruanganId,
                            title: r.namaRuangan,
                            subtitle: `Kapasitas ${r.kapasitas} orang · ${r.lokasi}`,
                            label: 'Ruangan Rapat',
                          })
                        }
                        className="inline-flex min-h-[34px] items-center gap-1 rounded-md border border-rose-200 px-2.5 py-1 text-[11px] font-medium text-rose-600 hover:bg-rose-50 dark:border-rose-900/50 dark:text-rose-400 dark:hover:bg-rose-950/40"
                      >
                        <Trash2 className="h-3 w-3" /> Hapus
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          <form
            onSubmit={handleSubmitRoom}
            className="space-y-3 border-t border-[#E5EAF1] pt-3 dark:border-[#1E3557]"
          >
            <div className="flex items-center justify-between gap-2">
              <p className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                {editingRoom ? `Ubah Ruangan: ${editingRoom.namaRuangan}` : 'Rekam Ruangan Rapat Baru'}
              </p>
              {editingRoom && (
                <button
                  type="button"
                  onClick={resetRoomForm}
                  className="text-[11px] font-medium text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200"
                >
                  Batal Ubah
                </button>
              )}
            </div>
            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-12">
              <div className="sm:col-span-5">
                <label className="mb-1 block text-[11px] font-medium text-slate-600 dark:text-slate-300">
                  Nama Ruangan <span className="text-rose-500">*</span>
                </label>
                <input
                  type="text"
                  required
                  value={roomNama}
                  onChange={(e) => setRoomNama(e.target.value)}
                  placeholder="Contoh: Ruang Rapat Rafflesia"
                  className="w-full rounded-lg border border-[#E5EAF1] bg-white px-3 py-2 text-xs text-slate-900 dark:border-[#1E3557] dark:bg-[#091830] dark:text-white"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="mb-1 block text-[11px] font-medium text-slate-600 dark:text-slate-300">
                  Kapasitas (Org)
                </label>
                <input
                  type="number"
                  min={1}
                  max={1000}
                  value={roomKap}
                  onChange={(e) => setRoomKap(Number(e.target.value))}
                  className="font-mono-tabular w-full rounded-lg border border-[#E5EAF1] bg-white px-2.5 py-2 text-xs text-slate-900 dark:border-[#1E3557] dark:bg-[#091830] dark:text-white"
                />
              </div>
              <div className="sm:col-span-5">
                <label className="mb-1 block text-[11px] font-medium text-slate-600 dark:text-slate-300">
                  Lokasi Lantai / Gedung
                </label>
                <input
                  type="text"
                  value={roomLokasi}
                  onChange={(e) => setRoomLokasi(e.target.value)}
                  placeholder="Contoh: Lantai 2 Gedung Utama"
                  className="w-full rounded-lg border border-[#E5EAF1] bg-white px-3 py-2 text-xs text-slate-900 dark:border-[#1E3557] dark:bg-[#091830] dark:text-white"
                />
              </div>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <label className="inline-flex cursor-pointer items-center gap-2 text-xs text-slate-700 dark:text-slate-300">
                <input
                  type="checkbox"
                  checked={roomVirtualDefault}
                  onChange={(e) => setRoomVirtualDefault(e.target.checked)}
                  className="h-4 w-4 rounded border-slate-300 text-pintu-primary"
                />
                Tandai sebagai ruangan rapat daring (Virtual Default)
              </label>
              <div className="flex flex-wrap gap-2">
                {editingRoom && (
                  <button
                    type="button"
                    disabled={roomSubmitting}
                    onClick={resetRoomForm}
                    className="rounded-lg border border-[#E5EAF1] px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-[#1E3557] dark:text-slate-200 dark:hover:bg-slate-800"
                  >
                    Batal
                  </button>
                )}
                <button
                  type="submit"
                  disabled={roomSubmitting}
                  className="inline-flex min-h-[36px] items-center gap-1 rounded-lg bg-pintu-primary px-4 py-1.5 text-xs font-semibold text-pintu-on-primary transition hover:bg-pintu-secondary disabled:opacity-50"
                >
                  {editingRoom ? (
                    <>
                      <Check className="h-3.5 w-3.5" />
                      {roomSubmitting ? 'Menyimpan...' : 'Simpan Perubahan'}
                    </>
                  ) : (
                    <>
                      <Plus className="h-3.5 w-3.5" />
                      {roomSubmitting ? 'Menyimpan...' : 'Simpan Ruangan'}
                    </>
                  )}
                </button>
              </div>
            </div>
          </form>
        </div>
      )}

      {/* 8. Nomor WA Pelaksana TURT, Pejabat Penandatangan & Struktur Organisasi */}
      {pengaturanSubmenu === 'wa-organisasi' && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            <div className="space-y-4 rounded-xl border border-[#E5EAF1] bg-white p-5 dark:border-[#1E3557] dark:bg-[#0C1E3A]">
              <div>
                <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
                  Nomor WhatsApp Pelaksana TURT
                </h2>
                <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                  Nama dan jabatan petugas terhubung langsung ke Data Pegawai sebagai single source.
                </p>
              </div>
              <div className="space-y-2 text-xs">
                {snapshot.config.waContacts.length === 0 ? (
                  <p className="rounded-lg border border-dashed border-[#E5EAF1] px-3 py-4 text-center text-slate-500 dark:border-[#1E3557] dark:text-slate-400">
                    Belum ada kontak WA Pelaksana TURT tersimpan.
                  </p>
                ) : (
                  snapshot.config.waContacts.map((w) => {
                    const isLinked = Boolean(findMatchingPegawai(pegawaiPickerList, null, w.nama));
                    return (
                      <div key={w.id} className="flex items-start justify-between gap-2 rounded-lg border border-[#E5EAF1] p-2.5 dark:border-[#1E3557]">
                        <div className="min-w-0">
                          <p className="font-semibold text-slate-900 dark:text-white">{w.nama} (Pelaksana TURT)</p>
                          <p className="font-mono-tabular text-slate-500 dark:text-slate-400">{w.noWa} · {w.jabatan}</p>
                          {!isLinked && (
                            <p className="mt-0.5 text-[11px] text-amber-700 dark:text-amber-300">
                              Belum tertaut Data Pegawai
                            </p>
                          )}
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            const next = snapshot.config.waContacts.filter((x) => x.id !== w.id);
                            performAction('updateConfig', { waContacts: next })
                              .then(() => notify('success', 'Kontak WA dihapus.'))
                              .catch((err) => notify('error', err instanceof Error ? err.message : 'Gagal menghapus kontak WA.'));
                          }}
                          className="shrink-0 font-medium text-rose-600 hover:underline dark:text-rose-400"
                        >
                          Hapus
                        </button>
                      </div>
                    );
                  })
                )}
              </div>
              <div className="space-y-3 border-t border-[#E5EAF1] pt-3 dark:border-[#1E3557]">
                <PegawaiSelectField
                  pegawaiList={pegawaiPickerList}
                  value={newWaPegawaiId}
                  onChange={handleSelectWaPegawai}
                  label="Nama Petugas (Data Pegawai)"
                  allowEmpty
                  emptyOptionLabel="-- Pilih Petugas dari Data Pegawai --"
                  searchPlaceholder="Cari nama, NIP, atau jabatan petugas..."
                  onEmptyAction={() => setActiveMenu('kehadiran-pegawai')}
                  compact
                />
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  <div>
                    <label className="mb-1 block text-[11px] font-medium text-slate-600 dark:text-slate-300">
                      No WA (628xxx)
                    </label>
                    <input
                      type="text"
                      value={newWaNo}
                      onChange={(e) => setNewWaNo(e.target.value)}
                      placeholder="Contoh: 6281234567890"
                      className="font-mono-tabular min-h-[38px] w-full rounded-lg border border-[#E5EAF1] bg-white px-2.5 py-1.5 text-xs text-slate-900 sm:min-h-0 dark:border-[#1E3557] dark:bg-[#091830] dark:text-white"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-[11px] font-medium text-slate-600 dark:text-slate-300">
                      Jabatan
                    </label>
                    <input
                      type="text"
                      readOnly
                      value={newWaJabatan}
                      placeholder="Terisi saat pegawai dipilih"
                      className="min-h-[38px] w-full rounded-lg border border-[#E5EAF1] bg-slate-50 px-2.5 py-1.5 text-xs text-slate-700 sm:min-h-0 dark:border-[#1E3557] dark:bg-[#081326] dark:text-slate-200"
                    />
                  </div>
                </div>
                <button
                  type="button"
                  disabled={pegawaiPickerList.length === 0}
                  onClick={() => {
                    if (!newWaPegawaiId || !newWaNama.trim()) {
                      notify('error', 'Pilih nama petugas terlebih dahulu dari Data Pegawai.');
                      return;
                    }
                    if (!newWaNo.trim()) {
                      notify('error', 'Nomor WhatsApp petugas wajib diisi.');
                      return;
                    }
                    const next = [
                      ...snapshot.config.waContacts,
                      {
                        id: `wa-${Date.now()}`,
                        nama: newWaNama.trim(),
                        jabatan: newWaJabatan.trim() || 'Pelaksana TURT',
                        peran: 'Pelaksana TURT' as const,
                        noWa: newWaNo.trim(),
                      },
                    ];
                    performAction('updateConfig', { waContacts: next })
                      .then(() => {
                        setNewWaPegawaiId('');
                        setNewWaNama('');
                        setNewWaNo('');
                        setNewWaJabatan('');
                        notify('success', 'Kontak WA Pelaksana TURT ditambahkan.');
                      })
                      .catch((err) => notify('error', err instanceof Error ? err.message : 'Gagal menyimpan kontak WA.'));
                  }}
                  className="min-h-[40px] rounded-lg bg-pintu-primary px-4 py-2 text-xs font-semibold text-pintu-on-primary transition hover:bg-pintu-secondary disabled:cursor-not-allowed disabled:opacity-50 sm:min-h-0"
                >
                  Simpan Kontak WA
                </button>
              </div>
            </div>

            <div className="space-y-4 rounded-xl border border-[#E5EAF1] bg-white p-5 dark:border-[#1E3557] dark:bg-[#0C1E3A]">
              <div>
                <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
                  Pejabat Penandatangan Laporan PDF
                </h2>
                <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                  Pilih pejabat dari Data Pegawai agar nama dan NIP selalu konsisten di seluruh laporan PDF.
                </p>
              </div>
              <div className="space-y-3 text-xs">
                <PegawaiSelectField
                  pegawaiList={pegawaiPickerList}
                  value={signerPegawaiId}
                  onChange={handleSelectSignerPegawai}
                  label="Nama Pejabat Penandatangan (Data Pegawai)"
                  allowEmpty
                  emptyOptionLabel="-- Pilih Pejabat dari Data Pegawai --"
                  searchPlaceholder="Cari nama, NIP, atau jabatan pejabat..."
                  onEmptyAction={() => setActiveMenu('kehadiran-pegawai')}
                />
                {!signerPegawaiId && signerNama.trim() && (
                  <p className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-[11px] text-amber-800 dark:border-amber-800/60 dark:bg-amber-950/40 dark:text-amber-200">
                    Nilai saat ini ({signerNama}) belum terhubung ke Data Pegawai. Pilih pejabat dari Data Pegawai untuk menyinkronkan nama dan NIP.
                  </p>
                )}
                <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                  <div>
                    <label className="mb-1 block text-[11px] font-medium text-slate-600 dark:text-slate-300">
                      Jabatan Penandatangan
                    </label>
                    <input
                      type="text"
                      value={signerJabatan}
                      onChange={(e) => setSignerJabatan(e.target.value)}
                      placeholder="Contoh: Kepala Bagian Umum / Plh."
                      className="min-h-[38px] w-full rounded-lg border border-[#E5EAF1] bg-white px-3 py-2 text-xs text-slate-900 sm:min-h-0 dark:border-[#1E3557] dark:bg-[#091830] dark:text-white"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-[11px] font-medium text-slate-600 dark:text-slate-300">
                      NIP Pejabat
                    </label>
                    <input
                      type="text"
                      readOnly
                      value={signerNip}
                      placeholder="Terisi otomatis"
                      className="font-mono-tabular min-h-[38px] w-full rounded-lg border border-[#E5EAF1] bg-slate-50 px-3 py-2 text-xs text-slate-700 sm:min-h-0 dark:border-[#1E3557] dark:bg-[#081326] dark:text-slate-200"
                    />
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    if (!signerNama.trim()) {
                      notify('error', 'Pilih pejabat penandatangan dari Data Pegawai terlebih dahulu.');
                      return;
                    }
                    performAction('updateConfig', {
                      pejabatPenandatanganNama: signerNama.trim(),
                      pejabatPenandatanganNip: signerNip.trim() || '-',
                      pejabatPenandatanganJabatan: signerJabatan.trim(),
                    })
                      .then(() => notify('success', 'Pejabat penandatangan laporan diperbarui.'))
                      .catch((err) => notify('error', err instanceof Error ? err.message : 'Gagal memperbarui penandatangan.'));
                  }}
                  className="min-h-[40px] rounded-lg bg-pintu-primary px-4 py-2 text-xs font-semibold text-pintu-on-primary transition hover:bg-pintu-secondary sm:min-h-0"
                >
                  Simpan Penandatangan
                </button>
              </div>
            </div>
          </div>

          {/* Struktur Unit Kerja & Pimpinan Aktif (Fleksibel untuk Replikasi) */}
          <div className="rounded-xl border border-[#E5EAF1] bg-white p-4 sm:p-5 dark:border-[#1E3557] dark:bg-[#0C1E3A]">
            <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div className="min-w-0">
                <h2 className="flex items-center gap-2 font-display text-base font-semibold text-slate-900 dark:text-white">
                  <Building2 className="h-4 w-4 shrink-0 text-pintu-accent" />
                  <span>Struktur Unit Kerja &amp; Pimpinan Aktif ({snapshot.unitKerja.length} Unit)</span>
                </h2>
                <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                  Kelola unit kerja dan pimpinan aktif agar struktur organisasi fleksibel direplikasi pada satuan kerja atau instansi lain.
                </p>
              </div>
              {isAdmin && (
                <button
                  type="button"
                  onClick={openCreateUnitModal}
                  className="inline-flex min-h-[42px] w-full shrink-0 items-center justify-center gap-1.5 rounded-lg bg-pintu-primary px-3.5 py-2 text-xs font-semibold text-pintu-on-primary transition hover:bg-pintu-secondary sm:min-h-0 sm:w-auto dark:bg-pintu-accent dark:text-pintu-on-accent dark:hover:opacity-90"
                >
                  <Plus className="h-3.5 w-3.5" />
                  Rekam Unit &amp; Pimpinan
                </button>
              )}
            </div>

            {/* Mobile Card List */}
            <div className="space-y-3 md:hidden">
              {snapshot.unitKerja.map((u) => (
                <div
                  key={u.unitId}
                  className="rounded-xl border border-[#E5EAF1] bg-[#FAFBFD] p-3.5 dark:border-[#1E3557] dark:bg-[#091830]"
                >
                  <div className="flex items-center justify-between gap-2 text-[11px] text-slate-500 dark:text-slate-400">
                    <span className="font-mono-tabular font-bold text-pintu-ink dark:text-pintu-accent-dark">
                      {u.kodeUnit}
                    </span>
                    <span>Pimpinan Tk. {u.tingkatPimpinan}</span>
                  </div>

                  <p className="mt-1 text-sm font-semibold leading-snug text-slate-900 dark:text-white">
                    {u.namaUnit}
                  </p>

                  <div className="mt-2.5 border-t border-[#E5EAF1] pt-2.5 dark:border-[#1E3557]">
                    <p className="text-[10px] font-medium text-slate-500 dark:text-slate-400">
                      Pimpinan Aktif
                    </p>
                    <p className="mt-0.5 text-xs font-semibold text-slate-800 dark:text-slate-100">
                      {u.namaPimpinan}
                    </p>
                    <p className="mt-0.5 text-[11px] text-slate-600 dark:text-slate-300">
                      {u.jabatanPimpinan}
                    </p>
                    <p className="font-mono-tabular mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                      NIP: {u.nipPimpinan || '-'}
                    </p>
                    {!findMatchingPegawai(pegawaiPickerList, u.nipPimpinan, u.namaPimpinan) && (
                      <p className="mt-1 text-[11px] text-amber-700 dark:text-amber-300">
                        Belum tertaut Data Pegawai
                      </p>
                    )}
                  </div>

                  {isAdmin && (
                    <div className="mt-3 grid grid-cols-2 gap-2 border-t border-[#E5EAF1] pt-3 dark:border-[#1E3557]">
                      <button
                        type="button"
                        onClick={() => openEditUnitModal(u)}
                        className="inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-lg border border-pintu-primary px-3 py-1.5 text-xs font-semibold text-pintu-ink transition hover:bg-slate-100 dark:border-pintu-accent dark:text-pintu-accent-dark dark:hover:bg-slate-800"
                      >
                        <Pencil className="h-3.5 w-3.5" />
                        Ubah
                      </button>
                      <button
                        type="button"
                        disabled={snapshot.unitKerja.length <= 1}
                        onClick={() => setDeleteTargetUnit(u)}
                        title={
                          snapshot.unitKerja.length <= 1
                            ? 'Minimal 1 unit kerja harus dipertahankan'
                            : 'Hapus unit kerja'
                        }
                        className="inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-lg bg-rose-600 px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-rose-700 disabled:cursor-not-allowed disabled:opacity-40"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                        Hapus
                      </button>
                    </div>
                  )}
                </div>
              ))}
            </div>

            {/* Desktop Table */}
            <div className="hidden overflow-x-auto md:block">
              <table className="w-full min-w-[700px] text-left text-xs">
                <thead>
                  <tr className="border-b border-[#E5EAF1] text-slate-500 dark:border-[#1E3557] dark:text-slate-400">
                    <th className="py-2 pr-3 font-medium">Kode &amp; Tingkat</th>
                    <th className="py-2 pr-3 font-medium">Nama Unit Kerja</th>
                    <th className="py-2 pr-3 font-medium">Pimpinan Aktif</th>
                    <th className="py-2 pr-3 font-medium">Jabatan &amp; NIP</th>
                    {isAdmin && <th className="py-2 font-medium">Aksi</th>}
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E5EAF1] dark:divide-[#1E3557]">
                  {snapshot.unitKerja.map((u) => (
                    <tr key={u.unitId}>
                      <td className="py-3 pr-3 align-top">
                        <span className="font-mono-tabular inline-block rounded bg-pintu-primary/10 px-2 py-0.5 text-[11px] font-bold text-pintu-ink dark:bg-pintu-accent/20 dark:text-pintu-accent-dark">
                          {u.kodeUnit}
                        </span>
                        <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
                          Pimpinan Tk. {u.tingkatPimpinan}
                        </p>
                      </td>
                      <td className="py-3 pr-3 align-top font-semibold text-slate-900 dark:text-white">
                        {u.namaUnit}
                      </td>
                      <td className="py-3 pr-3 align-top font-medium text-slate-800 dark:text-slate-200">
                        <p>{u.namaPimpinan}</p>
                        {!findMatchingPegawai(pegawaiPickerList, u.nipPimpinan, u.namaPimpinan) && (
                          <p className="mt-0.5 text-[11px] font-normal text-amber-700 dark:text-amber-300">
                            Belum tertaut Data Pegawai
                          </p>
                        )}
                      </td>
                      <td className="py-3 pr-3 align-top">
                        <p className="text-slate-700 dark:text-slate-300">{u.jabatanPimpinan}</p>
                        <p className="font-mono-tabular text-[11px] text-slate-500 dark:text-slate-400">
                          NIP: {u.nipPimpinan || '-'}
                        </p>
                      </td>
                      {isAdmin && (
                        <td className="py-3 align-top">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => openEditUnitModal(u)}
                              className="inline-flex items-center gap-1 rounded border border-pintu-primary px-2.5 py-1 text-[11px] font-semibold text-pintu-ink transition hover:bg-slate-100 dark:border-pintu-accent dark:text-pintu-accent-dark dark:hover:bg-slate-800"
                            >
                              <Pencil className="h-3 w-3" />
                              Ubah
                            </button>
                            <button
                              type="button"
                              disabled={snapshot.unitKerja.length <= 1}
                              onClick={() => setDeleteTargetUnit(u)}
                              title={
                                snapshot.unitKerja.length <= 1
                                  ? 'Minimal 1 unit kerja harus dipertahankan'
                                  : 'Hapus unit kerja'
                              }
                              className="inline-flex items-center gap-1 rounded bg-rose-600 px-2.5 py-1 text-[11px] font-semibold text-white transition hover:bg-rose-700 disabled:cursor-not-allowed disabled:opacity-40"
                            >
                              <Trash2 className="h-3 w-3" />
                              Hapus
                            </button>
                          </div>
                        </td>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* 8b. Portal Aplikasi Terkait */}
      {pengaturanSubmenu === 'portal-aplikasi' && (
        <div className="space-y-6">
          <div className="rounded-xl border border-[#E5EAF1] bg-white p-5 dark:border-[#1E3557] dark:bg-[#0C1E3A]">
            <div className="flex flex-col gap-3 border-b border-[#E5EAF1] pb-4 sm:flex-row sm:items-center sm:justify-between dark:border-[#1E3557]">
              <div>
                <h2 className="flex items-center gap-2 font-display text-base font-semibold text-slate-900 dark:text-white">
                  <LayoutGrid className="h-4 w-4 text-pintu-ink dark:text-pintu-accent-dark" />
                  Portal Aplikasi Terkait (Pintasan Beranda)
                </h2>
                <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                  Tautkan web app lain seperti AKSARA, SAKTI, OM-SPAN, atau aplikasi internal Kanwil agar muncul sebagai kartu pintasan di Dashboard/Beranda.
                </p>
              </div>
            </div>

            {!isAdmin ? (
              <div className="mt-4 rounded-xl border border-amber-200 bg-amber-50 p-4 text-xs text-amber-800 dark:border-amber-800 dark:bg-amber-950/50 dark:text-amber-200">
                Hanya akun dengan peran <strong>Admin</strong> yang dapat menambah atau mengubah daftar tautan aplikasi terkait.
              </div>
            ) : (
              <div className="mt-5 grid grid-cols-1 gap-6 lg:grid-cols-12">
                {/* Form Tambah / Ubah Tautan Aplikasi */}
                <form
                  onSubmit={async (e) => {
                    e.preventDefault();
                    const cleanNama = portalAppNama.trim();
                    const cleanUrl = portalAppUrl.trim();
                    if (!cleanNama || !cleanUrl) {
                      notify('error', 'Nama aplikasi dan URL Web App wajib diisi.');
                      return;
                    }
                    let validatedUrl = '';
                    try {
                      const parsed = new URL(cleanUrl);
                      if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
                        validatedUrl = parsed.toString();
                      }
                    } catch {
                      validatedUrl = '';
                    }
                    if (!validatedUrl) {
                      notify('error', 'URL Web App harus diawali https:// atau http:// yang valid.');
                      return;
                    }

                    const currentList = snapshot.config.portalAplikasi || [];
                    const entry: PortalAppLink = {
                      id: editingPortalApp ? editingPortalApp.id : `APP-${Date.now()}`,
                      nama: cleanNama,
                      url: validatedUrl,
                      kategori: portalAppKategori,
                      ikon: portalAppIkon,
                      warna: portalAppWarna,
                      deskripsi: portalAppDeskripsi.trim(),
                      aktif: portalAppAktif,
                      tampilUntukTamu: portalAppTamu,
                    };
                    const nextList = editingPortalApp
                      ? currentList.map((item) => (item.id === editingPortalApp.id ? entry : item))
                      : [...currentList, entry];

                    setPortalAppSaving(true);
                    try {
                      await performAction('updateConfig', { portalAplikasi: nextList });
                      notify(
                        'success',
                        editingPortalApp
                          ? `Pintasan "${cleanNama}" berhasil diperbarui.`
                          : `Pintasan "${cleanNama}" berhasil ditambahkan ke Portal Beranda.`,
                      );
                      setEditingPortalApp(null);
                      setPortalAppNama('');
                      setPortalAppUrl('');
                      setPortalAppKategori('Persuratan & Tata Usaha');
                      setPortalAppIkon('auto');
                      setPortalAppWarna('auto');
                      setPortalAppDeskripsi('');
                      setPortalAppAktif(true);
                      setPortalAppTamu(false);
                    } catch (err) {
                      notify('error', err instanceof Error ? err.message : 'Gagal menyimpan tautan aplikasi.');
                    } finally {
                      setPortalAppSaving(false);
                    }
                  }}
                  className="space-y-3.5 rounded-xl border border-[#E5EAF1] bg-[#F8FAFC] p-4 text-xs lg:col-span-5 dark:border-[#1E3557] dark:bg-[#091830]"
                >
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="font-semibold text-slate-900 dark:text-white">
                      {editingPortalApp ? `Ubah Pintasan: ${editingPortalApp.nama}` : 'Tambah Tautan Aplikasi Baru'}
                    </h3>
                  </div>

                  {!editingPortalApp && (
                    <div className="space-y-1.5">
                      <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                        Isi Cepat Template Populer:
                      </p>
                      <div className="flex flex-wrap gap-1.5">
                        {[
                          {
                            nama: 'Web App AKSARA',
                            kategori: 'Persuratan & Tata Usaha' as PortalAppKategori,
                            ikon: 'file-text' as PortalAppIconKey,
                            deskripsi: 'Aplikasi Kearsipan, Persuratan & Tata Usaha Kanwil DJPb',
                          },
                          {
                            nama: 'OM-SPAN',
                            kategori: 'Keuangan & Anggaran' as PortalAppKategori,
                            ikon: 'landmark' as PortalAppIconKey,
                            deskripsi: 'Online Monitoring Sistem Perbendaharaan dan Anggaran Negara',
                          },
                          {
                            nama: 'SAKTI',
                            kategori: 'Keuangan & Anggaran' as PortalAppKategori,
                            ikon: 'bar-chart' as PortalAppIconKey,
                            deskripsi: 'Sistem Aplikasi Keuangan Tingkat Instansi',
                          },
                          {
                            nama: 'e-Kinerja BKN',
                            kategori: 'Kepegawaian & Kinerja' as PortalAppKategori,
                            ikon: 'briefcase' as PortalAppIconKey,
                            deskripsi: 'Pengelolaan Kinerja & SKP Pegawai ASN',
                          },
                        ].map((preset) => (
                          <button
                            key={preset.nama}
                            type="button"
                            onClick={() => {
                              setPortalAppNama(preset.nama);
                              setPortalAppKategori(preset.kategori);
                              setPortalAppIkon(preset.ikon);
                              setPortalAppWarna('auto');
                              setPortalAppDeskripsi(preset.deskripsi);
                            }}
                            className="rounded-md border border-[#E5EAF1] bg-white px-2.5 py-1 text-[11px] font-medium text-slate-700 transition hover:border-pintu-primary hover:text-pintu-ink dark:border-[#1E3557] dark:bg-[#0C1E3A] dark:text-slate-200 dark:hover:border-pintu-accent"
                          >
                            + {preset.nama}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}

                  <div>
                    <label className="mb-1 block font-medium text-slate-700 dark:text-slate-200">
                      Nama Aplikasi <span className="text-rose-500">*</span>
                    </label>
                    <input
                      type="text"
                      required
                      maxLength={80}
                      value={portalAppNama}
                      onChange={(e) => setPortalAppNama(e.target.value)}
                      placeholder="Contoh: Web App AKSARA"
                      className="min-h-[38px] w-full rounded-lg border border-[#E5EAF1] bg-white px-3 py-1.5 text-xs text-slate-900 dark:border-[#1E3557] dark:bg-[#0C1E3A] dark:text-white"
                    />
                  </div>

                  <div>
                    <label className="mb-1 block font-medium text-slate-700 dark:text-slate-200">
                      URL Web App <span className="text-rose-500">*</span>
                    </label>
                    <input
                      type="url"
                      required
                      value={portalAppUrl}
                      onChange={(e) => setPortalAppUrl(e.target.value)}
                      placeholder="https://script.google.com/... atau https://..."
                      className="min-h-[38px] w-full rounded-lg border border-[#E5EAF1] bg-white px-3 py-1.5 text-xs text-slate-900 dark:border-[#1E3557] dark:bg-[#0C1E3A] dark:text-white"
                    />
                  </div>

                  <div>
                    <label className="mb-1 block font-medium text-slate-700 dark:text-slate-200">
                      Kategori Layanan
                    </label>
                    <select
                      value={portalAppKategori}
                      onChange={(e) => setPortalAppKategori(e.target.value as PortalAppKategori)}
                      className="min-h-[38px] w-full rounded-lg border border-[#E5EAF1] bg-white px-3 py-1.5 text-xs text-slate-900 dark:border-[#1E3557] dark:bg-[#0C1E3A] dark:text-white"
                    >
                      <option value="Persuratan & Tata Usaha">Persuratan &amp; Tata Usaha</option>
                      <option value="Keuangan & Anggaran">Keuangan &amp; Anggaran</option>
                      <option value="Kepegawaian & Kinerja">Kepegawaian &amp; Kinerja</option>
                      <option value="Layanan Internal">Layanan Internal</option>
                      <option value="Aplikasi Lainnya">Aplikasi Lainnya</option>
                    </select>
                  </div>

                  <div>
                    <label className="mb-1.5 block font-medium text-slate-700 dark:text-slate-200">
                      Ikon Kartu Pintasan
                    </label>
                    <div className="grid grid-cols-4 gap-1.5 sm:grid-cols-4">
                      {PORTAL_APP_ICON_OPTIONS.map((opt) => {
                        const OptIcon = opt.icon;
                        const active = portalAppIkon === opt.key;
                        return (
                          <button
                            key={opt.key}
                            type="button"
                            onClick={() => setPortalAppIkon(opt.key)}
                            title={opt.label}
                            className={`flex flex-col items-center justify-center gap-1 rounded-lg border px-1.5 py-2 text-[10px] font-medium transition ${
                              active
                                ? 'border-pintu-primary bg-white text-pintu-ink dark:border-pintu-accent dark:bg-[#0C1E3A] dark:text-pintu-accent'
                                : 'border-[#E5EAF1] bg-white/70 text-slate-600 hover:border-slate-300 dark:border-[#1E3557] dark:bg-[#0C1E3A]/60 dark:text-slate-300 dark:hover:border-slate-600'
                            }`}
                          >
                            <OptIcon className="h-3.5 w-3.5 shrink-0" />
                            <span className="max-w-full truncate">{opt.label}</span>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <div>
                    <label className="mb-1.5 block font-medium text-slate-700 dark:text-slate-200">
                      Warna Background Kartu
                    </label>
                    <div className="grid grid-cols-4 gap-1.5">
                      {PORTAL_APP_COLOR_OPTIONS.map((opt) => {
                        const active = portalAppWarna === opt.key;
                        return (
                          <button
                            key={opt.key}
                            type="button"
                            onClick={() => setPortalAppWarna(opt.key)}
                            title={opt.label}
                            className={`flex items-center gap-1.5 rounded-lg border px-2 py-1.5 text-[11px] font-medium transition ${
                              active
                                ? 'border-pintu-primary bg-white text-pintu-ink shadow-xs dark:border-pintu-accent dark:bg-[#0C1E3A] dark:text-pintu-accent'
                                : 'border-[#E5EAF1] bg-white/70 text-slate-600 hover:border-slate-300 dark:border-[#1E3557] dark:bg-[#0C1E3A]/60 dark:text-slate-300 dark:hover:border-slate-600'
                            }`}
                          >
                            <span className={`h-3.5 w-3.5 shrink-0 rounded-full ${opt.swatchClass}`} />
                            <span className="truncate">{opt.label}</span>
                          </button>
                        );
                      })}
                    </div>
                    {(() => {
                      const PreviewIcon = resolvePortalAppIcon(portalAppIkon, portalAppKategori);
                      const previewTheme = resolvePortalAppTheme(portalAppWarna, portalAppKategori);
                      return (
                        <div className={`mt-2.5 flex items-center gap-2.5 rounded-xl border p-2.5 transition ${previewTheme.cardClass}`}>
                          <div className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg ${previewTheme.iconBoxClass}`}>
                            <PreviewIcon className="h-4 w-4" />
                          </div>
                          <div className="min-w-0 flex-1">
                            <p className="truncate text-xs font-semibold text-slate-900 dark:text-white">
                              {portalAppNama.trim() || 'Pratinjau Kartu Aplikasi'}
                            </p>
                            <p className={`truncate text-[10px] font-medium ${previewTheme.metaTextClass}`}>
                              {portalAppKategori}
                            </p>
                          </div>
                        </div>
                      );
                    })()}
                  </div>

                  <div>
                    <label className="mb-1 block font-medium text-slate-700 dark:text-slate-200">
                      Deskripsi Singkat (Opsional)
                    </label>
                    <textarea
                      rows={2}
                      maxLength={160}
                      value={portalAppDeskripsi}
                      onChange={(e) => setPortalAppDeskripsi(e.target.value)}
                      placeholder="Contoh: Sistem persuratan, disposisi, dan arsip digital Kanwil"
                      className="w-full rounded-lg border border-[#E5EAF1] bg-white px-3 py-1.5 text-xs text-slate-900 dark:border-[#1E3557] dark:bg-[#0C1E3A] dark:text-white"
                    />
                  </div>

                  <div className="space-y-2 pt-1">
                    <label className="flex cursor-pointer items-center gap-2 text-xs text-slate-700 dark:text-slate-300">
                      <input
                        type="checkbox"
                        checked={portalAppAktif}
                        onChange={(e) => setPortalAppAktif(e.target.checked)}
                        className="h-4 w-4 rounded border-slate-300 text-pintu-primary"
                      />
                      Aktif dan tampilkan di kartu Portal Dashboard
                    </label>
                    <label className="flex cursor-pointer items-center gap-2 text-xs text-slate-700 dark:text-slate-300">
                      <input
                        type="checkbox"
                        checked={portalAppTamu}
                        onChange={(e) => setPortalAppTamu(e.target.checked)}
                        className="h-4 w-4 rounded border-slate-300 text-pintu-primary"
                      />
                      Juga tampilkan pada Mode Tamu (Sekelik)
                    </label>
                  </div>

                  <div className="flex flex-wrap justify-end gap-2 pt-2">
                    {editingPortalApp && (
                      <button
                        type="button"
                        onClick={() => {
                          setEditingPortalApp(null);
                          setPortalAppNama('');
                          setPortalAppUrl('');
                          setPortalAppKategori('Persuratan & Tata Usaha');
                          setPortalAppIkon('auto');
                          setPortalAppWarna('auto');
                          setPortalAppDeskripsi('');
                          setPortalAppAktif(true);
                          setPortalAppTamu(false);
                        }}
                        className="min-h-[36px] rounded-lg border border-[#E5EAF1] px-3 py-1.5 font-medium text-slate-700 hover:bg-slate-100 dark:border-[#1E3557] dark:text-slate-200 dark:hover:bg-slate-800"
                      >
                        Batal
                      </button>
                    )}
                    <button
                      type="submit"
                      disabled={portalAppSaving}
                      className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg bg-pintu-primary px-4 py-1.5 font-semibold text-pintu-on-primary transition hover:bg-pintu-secondary disabled:opacity-50"
                    >
                      {editingPortalApp ? <Check className="h-3.5 w-3.5" /> : <Plus className="h-3.5 w-3.5 text-pintu-accent" />}
                      {portalAppSaving ? 'Menyimpan...' : editingPortalApp ? 'Simpan Perubahan' : 'Tambahkan Aplikasi'}
                    </button>
                  </div>
                </form>

                {/* Daftar Aplikasi Terkait */}
                <div className="space-y-3 lg:col-span-7">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h3 className="text-xs font-semibold text-slate-900 dark:text-white">
                      Daftar Tautan Terdaftar ({(snapshot.config.portalAplikasi || []).length})
                    </h3>
                    {(snapshot.config.portalAplikasi || []).length > 1 && (
                      <span className="text-[11px] text-slate-500 dark:text-slate-400">
                        Seret kartu atau gunakan tombol panah untuk mengatur urutan
                      </span>
                    )}
                  </div>

                  {(snapshot.config.portalAplikasi || []).length === 0 ? (
                    <div className="rounded-xl border border-dashed border-[#E5EAF1] bg-[#F8FAFC] p-8 text-center text-xs text-slate-500 dark:border-[#1E3557] dark:bg-[#091830] dark:text-slate-400">
                      Belum ada aplikasi terkait yang ditambahkan. Pilih template cepat di sebelah kiri (mis. Web App AKSARA) lalu tempelkan URL aplikasinya.
                    </div>
                  ) : (
                    <div className="space-y-2.5">
                      {(snapshot.config.portalAplikasi || []).map((app, index, arr) => {
                        const AppIcon = resolvePortalAppIcon(app.ikon, app.kategori);
                        const appTheme = resolvePortalAppTheme(app.warna, app.kategori);
                        const isDragging = draggingPortalId === app.id;
                        const isDragTarget =
                          dragOverPortalId === app.id &&
                          draggingPortalId &&
                          draggingPortalId !== app.id;
                        const saveReordered = (nextList: PortalAppLink[]) => {
                          performAction('updateConfig', { portalAplikasi: nextList })
                            .then(() =>
                              notify('success', 'Urutan kartu Portal Aplikasi Terkait diperbarui.'),
                            )
                            .catch((err) =>
                              notify(
                                'error',
                                err instanceof Error ? err.message : 'Gagal memperbarui urutan aplikasi.',
                              ),
                            );
                        };
                        return (
                          <div
                            key={app.id}
                            draggable={arr.length > 1}
                            onDragStart={(e) => {
                              setDraggingPortalId(app.id);
                              e.dataTransfer.effectAllowed = 'move';
                              e.dataTransfer.setData('text/plain', app.id);
                            }}
                            onDragOver={(e) => {
                              if (arr.length <= 1) return;
                              e.preventDefault();
                              e.dataTransfer.dropEffect = 'move';
                              if (dragOverPortalId !== app.id) setDragOverPortalId(app.id);
                            }}
                            onDragLeave={() => {
                              if (dragOverPortalId === app.id) setDragOverPortalId(null);
                            }}
                            onDrop={(e) => {
                              e.preventDefault();
                              if (draggingPortalId && draggingPortalId !== app.id) {
                                saveReordered(
                                  reorderPortalAppsList(arr, draggingPortalId, app.id),
                                );
                              }
                              setDraggingPortalId(null);
                              setDragOverPortalId(null);
                            }}
                            onDragEnd={() => {
                              setDraggingPortalId(null);
                              setDragOverPortalId(null);
                            }}
                            className={`flex flex-col justify-between gap-3 rounded-xl border p-3.5 transition sm:flex-row sm:items-center ${
                              isDragging
                                ? 'border-pintu-primary bg-[#F8FAFC] opacity-45 dark:border-pintu-accent dark:bg-[#091830]'
                                : isDragTarget
                                  ? 'border-dashed border-pintu-primary bg-[#F4F8FC] dark:border-pintu-accent dark:bg-[#102648]'
                                  : appTheme.cardClass
                            }`}
                          >
                            <div className="flex min-w-0 flex-1 items-start gap-2.5 text-xs">
                              {arr.length > 1 && (
                                <span
                                  title="Seret untuk mengurutkan"
                                  className="mt-2 hidden shrink-0 cursor-grab text-slate-400 active:cursor-grabbing sm:inline-flex"
                                >
                                  <GripVertical className="h-4 w-4" />
                                </span>
                              )}
                              <div className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg ${appTheme.iconBoxClass}`}>
                                <AppIcon className="h-4 w-4" />
                              </div>
                              <div className="min-w-0 flex-1 space-y-1">
                                <div className="flex flex-wrap items-center gap-2">
                                  <span className="font-semibold text-slate-900 dark:text-white">
                                    {app.nama}
                                  </span>
                                  <span
                                    className={`text-[11px] font-semibold ${
                                      app.aktif !== false
                                        ? 'text-emerald-700 dark:text-emerald-300'
                                        : 'text-slate-500 dark:text-slate-400'
                                    }`}
                                  >
                                    · {app.aktif !== false ? 'Aktif' : 'Nonaktif'}
                                  </span>
                                  {app.tampilUntukTamu && (
                                    <span className="text-[11px] text-sky-700 dark:text-sky-300">
                                      · Publik (Sekelik)
                                    </span>
                                  )}
                                </div>
                                <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                                  {app.kategori}
                                </p>
                                {app.deskripsi && (
                                  <p className="text-[11px] text-slate-600 dark:text-slate-300">
                                    {app.deskripsi}
                                  </p>
                                )}
                                <p className="truncate font-mono text-[11px] text-pintu-ink dark:text-pintu-accent-dark">
                                  {app.url}
                                </p>
                              </div>
                            </div>

                            <div className="flex shrink-0 flex-wrap items-center gap-1.5">
                              {arr.length > 1 && (
                                <>
                                  <button
                                    type="button"
                                    disabled={index === 0}
                                    onClick={() =>
                                      saveReordered(
                                        reorderPortalAppsList(arr, app.id, arr[index - 1].id),
                                      )
                                    }
                                    title="Geser ke atas"
                                    aria-label={`Geser ${app.nama} ke atas`}
                                    className="inline-flex min-h-[32px] items-center justify-center rounded-lg border border-[#E5EAF1] bg-white px-2 py-1 text-slate-600 transition hover:bg-slate-50 disabled:opacity-35 dark:border-[#1E3557] dark:bg-[#0C1E3A] dark:text-slate-300"
                                  >
                                    <ArrowUp className="h-3.5 w-3.5" />
                                  </button>
                                  <button
                                    type="button"
                                    disabled={index === arr.length - 1}
                                    onClick={() =>
                                      saveReordered(
                                        reorderPortalAppsList(arr, app.id, arr[index + 1].id),
                                      )
                                    }
                                    title="Geser ke bawah"
                                    aria-label={`Geser ${app.nama} ke bawah`}
                                    className="inline-flex min-h-[32px] items-center justify-center rounded-lg border border-[#E5EAF1] bg-white px-2 py-1 text-slate-600 transition hover:bg-slate-50 disabled:opacity-35 dark:border-[#1E3557] dark:bg-[#0C1E3A] dark:text-slate-300"
                                  >
                                    <ArrowDown className="h-3.5 w-3.5" />
                                  </button>
                                </>
                              )}
                              <a
                                href={safeExternalUrl(app.url) || '#'}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex min-h-[32px] items-center gap-1 rounded-lg border border-[#E5EAF1] bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-700 transition hover:bg-slate-50 dark:border-[#1E3557] dark:bg-[#0C1E3A] dark:text-slate-200 dark:hover:bg-[#102648]"
                              >
                                <ExternalLink className="h-3 w-3" />
                                Buka
                              </a>
                              <button
                                type="button"
                                onClick={() => {
                                  const nextList = arr.map((item) =>
                                    item.id === app.id ? { ...item, aktif: item.aktif === false } : item,
                                  );
                                  performAction('updateConfig', { portalAplikasi: nextList })
                                    .then(() =>
                                      notify(
                                        'success',
                                        `Pintasan "${app.nama}" ${app.aktif === false ? 'diaktifkan' : 'dinonaktifkan'}.`,
                                      ),
                                    )
                                    .catch((err) =>
                                      notify('error', err instanceof Error ? err.message : 'Gagal mengubah status tautan.'),
                                    );
                                }}
                                className="min-h-[32px] rounded-lg border border-[#E5EAF1] bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-700 transition hover:bg-slate-50 dark:border-[#1E3557] dark:bg-[#0C1E3A] dark:text-slate-200 dark:hover:bg-[#102648]"
                              >
                                {app.aktif !== false ? 'Nonaktifkan' : 'Aktifkan'}
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setEditingPortalApp(app);
                                  setPortalAppNama(app.nama);
                                  setPortalAppUrl(app.url);
                                  setPortalAppKategori(app.kategori);
                                  setPortalAppIkon(app.ikon || 'auto');
                                  setPortalAppWarna(app.warna || 'auto');
                                  setPortalAppDeskripsi(app.deskripsi || '');
                                  setPortalAppAktif(app.aktif !== false);
                                  setPortalAppTamu(Boolean(app.tampilUntukTamu));
                                }}
                                className="inline-flex min-h-[32px] items-center gap-1 rounded-lg border border-pintu-primary bg-white/80 px-2.5 py-1 text-[11px] font-semibold text-pintu-ink transition hover:bg-white dark:border-pintu-accent dark:bg-[#0C1E3A]/80 dark:text-pintu-accent-dark dark:hover:bg-slate-800"
                              >
                                <Pencil className="h-3 w-3" />
                                Ubah
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  const nextList = arr.filter((item) => item.id !== app.id);
                                  performAction('updateConfig', { portalAplikasi: nextList })
                                    .then(() => {
                                      if (editingPortalApp?.id === app.id) {
                                        setEditingPortalApp(null);
                                        setPortalAppNama('');
                                        setPortalAppUrl('');
                                        setPortalAppIkon('auto');
                                        setPortalAppWarna('auto');
                                        setPortalAppDeskripsi('');
                                      }
                                      notify('success', `Pintasan "${app.nama}" dihapus.`);
                                    })
                                    .catch((err) =>
                                      notify('error', err instanceof Error ? err.message : 'Gagal menghapus tautan.'),
                                    );
                                }}
                                className="inline-flex min-h-[32px] items-center gap-1 rounded-lg bg-rose-600 px-2.5 py-1 text-[11px] font-semibold text-white transition hover:bg-rose-700"
                              >
                                <Trash2 className="h-3 w-3" />
                                Hapus
                              </button>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* 8c. Google Alerts RSS */}
      {pengaturanSubmenu === 'google-alerts-rss' && (
        <GoogleAlertsRssSettings canManage={isAdmin || canManageMedia(currentUser)} />
      )}

      {/* 9. Pencadangan Data CSV/JSON */}
      {pengaturanSubmenu === 'backup-data' && (
        <div className="space-y-5 rounded-xl border border-[#E5EAF1] bg-white p-5 dark:border-[#1E3557] dark:bg-[#0C1E3A]">
          <div className="flex flex-col gap-2 border-b border-[#E5EAF1] pb-4 sm:flex-row sm:items-center sm:justify-between dark:border-[#1E3557]">
            <div>
              <h2 className="flex items-center gap-2 font-display text-base font-semibold text-slate-900 dark:text-white">
                <Database className="h-4 w-4 text-pintu-accent" />
                Pencadangan Data Terpusat (Ekspor JSON &amp; CSV)
              </h2>
              <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                Pilih periode data yang akan dicadangkan agar arsip JSON &amp; CSV memiliki rentang waktu yang jelas dan terverifikasi.
              </p>
            </div>
            <div className="inline-flex items-center gap-1.5 rounded-lg bg-[#F3F5F9] px-3 py-1.5 text-[11px] font-medium text-slate-700 dark:bg-[#091830] dark:text-slate-200">
              <Clock className="h-3.5 w-3.5 text-pintu-accent" />
              <span>
                Data terakhir disinkron: {formatTanggalIndo(snapshot.lastSyncedAt.slice(0, 10))}{' '}
                {new Date(snapshot.lastSyncedAt).toLocaleTimeString('id-ID', {
                  hour: '2-digit',
                  minute: '2-digit',
                })}{' '}
                WIB
              </span>
            </div>
          </div>

          {/* Pemilihan Periode Pencadangan */}
          <div className="space-y-3 rounded-xl border border-[#E5EAF1] bg-[#F8FAFC] p-4 dark:border-[#1E3557] dark:bg-[#091830]">
            <div className="flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex items-center gap-2 text-xs font-semibold text-slate-800 dark:text-slate-100">
                <CalendarRange className="h-4 w-4 text-pintu-ink dark:text-pintu-accent-dark" />
                <span>Periode Data Pencadangan / Backup</span>
              </div>
              <span className="font-mono-tabular text-xs font-semibold text-pintu-ink dark:text-pintu-accent-dark">
                {resolvedBackupPeriod.label}: {resolvedBackupPeriod.dateRangeText}
              </span>
            </div>

            <div className="flex flex-wrap gap-2">
              {(
                [
                  { id: 'semua', label: 'Semua Periode' },
                  { id: 'bulan-ini', label: 'Bulan Ini' },
                  { id: 'triwulan-ini', label: 'Triwulan Ini' },
                  { id: 'tahun-ini', label: 'Tahun Berjalan' },
                  { id: 'kustom', label: 'Rentang Tanggal Kustom' },
                ] as Array<{ id: BackupPeriodMode; label: string }>
              ).map((opt) => {
                const active = backupPeriodMode === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setBackupPeriodMode(opt.id)}
                    className={`rounded-lg px-3 py-1.5 text-xs font-medium transition ${
                      active
                        ? 'bg-pintu-primary text-pintu-on-primary dark:bg-pintu-accent dark:text-pintu-on-accent'
                        : 'border border-[#E5EAF1] bg-white text-slate-700 hover:bg-slate-100 dark:border-[#1E3557] dark:bg-[#0C1E3A] dark:text-slate-200 dark:hover:bg-slate-800'
                    }`}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>

            {backupPeriodMode === 'kustom' && (
              <div className="grid grid-cols-1 gap-3 pt-1 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-[11px] font-medium text-slate-600 dark:text-slate-300">
                    Dari Tanggal
                  </label>
                  <input
                    type="date"
                    value={backupStartDate}
                    onChange={(e) => setBackupStartDate(e.target.value)}
                    className="font-mono-tabular w-full rounded-lg border border-[#E5EAF1] bg-white px-3 py-2 text-xs text-slate-900 dark:border-[#1E3557] dark:bg-[#0C1E3A] dark:text-white"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-[11px] font-medium text-slate-600 dark:text-slate-300">
                    Sampai Tanggal
                  </label>
                  <input
                    type="date"
                    value={backupEndDate}
                    onChange={(e) => setBackupEndDate(e.target.value)}
                    className="font-mono-tabular w-full rounded-lg border border-[#E5EAF1] bg-white px-3 py-2 text-xs text-slate-900 dark:border-[#1E3557] dark:bg-[#0C1E3A] dark:text-white"
                  />
                </div>
                {!resolvedBackupPeriod.isValid && (
                  <p className="text-[11px] font-medium text-rose-600 sm:col-span-2 dark:text-rose-400">
                    Tanggal mulai harus lebih awal atau sama dengan tanggal akhir periode.
                  </p>
                )}
              </div>
            )}

            {/* Ringkasan Cakupan Record dalam Periode Terpilih */}
            <div className="grid grid-cols-2 gap-2.5 pt-2 sm:grid-cols-3 lg:grid-cols-6">
              {[
                {
                  label: 'Agenda',
                  count: periodBackupPreview.metadata.ringkasanJumlahData.agenda,
                  total: snapshot.agenda.length,
                },
                {
                  label: 'Peminjaman',
                  count: periodBackupPreview.metadata.ringkasanJumlahData.peminjaman,
                  total: snapshot.peminjaman.length,
                },
                {
                  label: 'Permintaan ATK',
                  count: periodBackupPreview.metadata.ringkasanJumlahData.permintaanAtk,
                  total: snapshot.permintaanAtk.length,
                },
                {
                  label: 'Cuti / Lembur',
                  count:
                    periodBackupPreview.metadata.ringkasanJumlahData.ketidakhadiran +
                    periodBackupPreview.metadata.ringkasanJumlahData.pengajuanLembur,
                  total: snapshot.ketidakhadiran.length + snapshot.pengajuanLembur.length,
                },
                {
                  label: 'Rencana / Revisi / Realisasi',
                  count:
                    periodBackupPreview.metadata.ringkasanJumlahData.rencanaBelanja +
                    periodBackupPreview.metadata.ringkasanJumlahData.revisiBelanja +
                    periodBackupPreview.metadata.ringkasanJumlahData.realisasiBelanja,
                  total:
                    snapshot.rencanaBelanja.length +
                    (snapshot.revisiBelanja || []).length +
                    snapshot.realisasiBelanja.length,
                },
                {
                  label: 'Log Audit',
                  count: periodBackupPreview.metadata.ringkasanJumlahData.auditLogs,
                  total: snapshot.auditLogs.length,
                },
              ].map((item) => (
                <div
                  key={item.label}
                  className="rounded-lg border border-[#E5EAF1] bg-white px-3 py-2 dark:border-[#1E3557] dark:bg-[#0C1E3A]"
                >
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">{item.label}</p>
                  <p className="font-mono-tabular mt-0.5 text-sm font-bold text-slate-900 dark:text-white">
                    {item.count}
                    <span className="text-[11px] font-normal text-slate-600 dark:text-slate-400"> / {item.total}</span>
                  </p>
                </div>
              ))}
            </div>

            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              File backup <strong>.JSON</strong> menyertakan metadata periode pencadangan (<code>backupMetadata</code>), data master referensi (unit kerja, user, ruangan, armada, rumah dinas, stok ATK), serta seluruh transaksi operasional pada periode terpilih.
            </p>
          </div>

          {/* Tombol Ekspor */}
          <div className="flex flex-wrap gap-2.5">
            <button
              type="button"
              onClick={exportFullJson}
              className="inline-flex items-center gap-2 rounded-lg bg-pintu-primary px-4 py-2.5 text-xs font-semibold text-pintu-on-primary hover:bg-pintu-secondary"
            >
              <Download className="h-4 w-4 text-pintu-accent" />
              Unduh Backup (.JSON) · {resolvedBackupPeriod.label}
            </button>
            <button
              type="button"
              onClick={() =>
                exportPeriodCsv(
                  'Agenda',
                  periodBackupPreview.filteredSnapshot.agenda as unknown as Array<Record<string, unknown>>,
                  'Agenda',
                )
              }
              className="inline-flex items-center gap-2 rounded-lg border border-[#E5EAF1] px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-[#1E3557] dark:text-slate-200 dark:hover:bg-slate-800"
            >
              CSV Agenda ({periodBackupPreview.filteredSnapshot.agenda.length})
            </button>
            <button
              type="button"
              onClick={() =>
                exportPeriodCsv(
                  'Peminjaman',
                  periodBackupPreview.filteredSnapshot.peminjaman as unknown as Array<Record<string, unknown>>,
                  'Peminjaman',
                )
              }
              className="inline-flex items-center gap-2 rounded-lg border border-[#E5EAF1] px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-[#1E3557] dark:text-slate-200 dark:hover:bg-slate-800"
            >
              CSV Peminjaman ({periodBackupPreview.filteredSnapshot.peminjaman.length})
            </button>
            <button
              type="button"
              onClick={() =>
                exportPeriodCsv(
                  'Lembur',
                  periodBackupPreview.filteredSnapshot.pengajuanLembur as unknown as Array<Record<string, unknown>>,
                  'Pengajuan Lembur',
                )
              }
              className="inline-flex items-center gap-2 rounded-lg border border-[#E5EAF1] px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-[#1E3557] dark:text-slate-200 dark:hover:bg-slate-800"
            >
              CSV Lembur ({periodBackupPreview.filteredSnapshot.pengajuanLembur.length})
            </button>
            <button
              type="button"
              onClick={() =>
                exportPeriodCsv(
                  'RevisiBelanja',
                  (periodBackupPreview.filteredSnapshot.revisiBelanja || []) as unknown as Array<
                    Record<string, unknown>
                  >,
                  'Revisi Belanja',
                )
              }
              className="inline-flex items-center gap-2 rounded-lg border border-[#E5EAF1] px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-[#1E3557] dark:text-slate-200 dark:hover:bg-slate-800"
            >
              CSV Revisi Belanja ({(periodBackupPreview.filteredSnapshot.revisiBelanja || []).length})
            </button>
            <button
              type="button"
              onClick={() =>
                exportPeriodCsv(
                  'RealisasiBelanja',
                  periodBackupPreview.filteredSnapshot.realisasiBelanja as unknown as Array<Record<string, unknown>>,
                  'Realisasi Belanja',
                )
              }
              className="inline-flex items-center gap-2 rounded-lg border border-[#E5EAF1] px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-[#1E3557] dark:text-slate-200 dark:hover:bg-slate-800"
            >
              CSV Realisasi Belanja ({periodBackupPreview.filteredSnapshot.realisasiBelanja.length})
            </button>
            <button
              type="button"
              onClick={() =>
                exportPeriodCsv(
                  'ATK',
                  snapshot.atkMaster as unknown as Array<Record<string, unknown>>,
                  'Stok ATK',
                  true,
                )
              }
              className="inline-flex items-center gap-2 rounded-lg border border-[#E5EAF1] px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-[#1E3557] dark:text-slate-200 dark:hover:bg-slate-800"
            >
              CSV Stok ATK Master ({snapshot.atkMaster.length})
            </button>
            <button
              type="button"
              onClick={() =>
                exportPeriodCsv(
                  'AuditLog',
                  periodBackupPreview.filteredSnapshot.auditLogs as unknown as Array<Record<string, unknown>>,
                  'Audit Trail',
                )
              }
              className="inline-flex items-center gap-2 rounded-lg border border-[#E5EAF1] px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-[#1E3557] dark:text-slate-200 dark:hover:bg-slate-800"
            >
              CSV Audit Trail ({periodBackupPreview.filteredSnapshot.auditLogs.length})
            </button>
          </div>

          {lastBackupInfo && (
            <div className="flex flex-col gap-1 rounded-lg border border-emerald-200 bg-emerald-50/70 px-4 py-3 text-xs text-emerald-950 sm:flex-row sm:items-center sm:justify-between dark:border-emerald-800/70 dark:bg-emerald-950/30 dark:text-emerald-200">
              <div className="flex items-center gap-2">
                <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
                <span>
                  <strong>Pencadangan Terakhir:</strong> {lastBackupInfo.detail} · Periode{' '}
                  <strong>{lastBackupInfo.dateRangeText}</strong>
                </span>
              </div>
              <span className="font-mono-tabular text-[11px] text-emerald-800 dark:text-emerald-300">
                {formatTanggalIndo(lastBackupInfo.timestamp.slice(0, 10))}{' '}
                {new Date(lastBackupInfo.timestamp).toLocaleTimeString('id-ID', {
                  hour: '2-digit',
                  minute: '2-digit',
                })}{' '}
                WIB · oleh {lastBackupInfo.exportedBy}
              </span>
            </div>
          )}
        </div>
      )}

      {/* 10. Panduan Setup Non-Programmer & Checklist Pengujian */}
      {pengaturanSubmenu === 'panduan-setup' && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          <div className="space-y-4 rounded-xl border border-[#E5EAF1] bg-white p-5 text-xs leading-relaxed dark:border-[#1E3557] dark:bg-[#0C1E3A]">
            <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
              Panduan Setup Google Sheets & GAS (Untuk Non-Programmer)
            </h2>
            <ol className="list-decimal space-y-2.5 pl-4 text-slate-700 dark:text-slate-300">
              <li>
                Buka{' '}
                <a
                  href="https://script.google.com"
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 font-semibold text-pintu-ink underline dark:text-pintu-accent-dark"
                >
                  script.google.com <ExternalLink className="h-3 w-3" />
                </a>{' '}
                menggunakan akun Google dinas/unit kerja Anda, lalu klik <strong>New Project</strong>.
              </li>
              <li>
                Buka tab <strong>Konfigurasi & GAS</strong> di menu Pengaturan ini. Buat 7 file script di editor Apps Script sesuai nama file (`01_Config`, `02_DatabaseRepo`, ..., `07_SetupSheets`), lalu salin dan tempelkan isinya.
              </li>
              <li>
                Pilih fungsi <strong>setupAllDatabases</strong> pada toolbar atas Apps Script, lalu klik <strong>Run</strong> (setujui izin Google Sheets & Google Drive saat diminta). Sistem otomatis membuat <strong>6 Google Spreadsheet</strong> beserta seluruh kolom dan folder Drive privat!
              </li>
              <li>
                Klik <strong>Deploy → New Deployment → Web App</strong>, atur <em>Execute as: Me</em> dan <em>Who has access: Anyone</em>, lalu salin URL <code>.../exec</code> yang muncul.
              </li>
              <li>
                Tempelkan URL tersebut di tab <strong>Konfigurasi & GAS</strong>, klik <strong>Uji Koneksi Endpoint GAS</strong>, ubah Mode menjadi <strong>Langsung Koneksi Endpoint GAS</strong>, lalu klik Simpan.
              </li>
              <li>
                <strong>Aktifkan Web Push VAPID &amp; Pengingat Agenda Pimpinan Otomatis:</strong> atur Environment Variables <code>VAPID_PUBLIC_KEY</code>, <code>VAPID_PRIVATE_KEY</code>, dan <code>PUSH_CRON_SECRET</code> di server/Vercel. Di editor Apps Script, jalankan satu kali fungsi <code>setupAgendaPushTrigger(&apos;https://&lt;domain-anda&gt;/api/push-cron&apos;, &apos;&lt;PUSH_CRON_SECRET&gt;&apos;)</code> agar pengingat H-1 (16:00 WIB) dan 45 menit sebelum Agenda Pimpinan berjalan otomatis setiap 15 menit.
              </li>
            </ol>
          </div>

          <div className="space-y-3 rounded-xl border border-[#E5EAF1] bg-white p-5 text-xs dark:border-[#1E3557] dark:bg-[#0C1E3A]">
            <h2 className="flex items-center gap-2 font-display text-base font-semibold text-slate-900 dark:text-white">
              <CheckCircle2 className="h-4 w-4 text-emerald-600" />
              Checklist Pengujian Fungsional PINTU
            </h2>
            <div className="space-y-2">
              {TEST_CHECKLIST.map((item, idx) => (
                <label
                  key={idx}
                  className="flex cursor-pointer items-start gap-2.5 rounded-lg border border-[#E5EAF1] p-2.5 hover:bg-slate-50 dark:border-[#1E3557] dark:hover:bg-slate-800/40"
                >
                  <input
                    type="checkbox"
                    checked={Boolean(checkedTests[idx])}
                    onChange={(e) => setCheckedTests((prev) => ({ ...prev, [idx]: e.target.checked }))}
                    className="mt-0.5 h-4 w-4 rounded border-slate-300 text-pintu-primary"
                  />
                  <span className={checkedTests[idx] ? 'line-through text-slate-500 dark:text-slate-400' : 'text-slate-700 dark:text-slate-200'}>
                    {idx + 1}. {item}
                  </span>
                </label>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Modal Rekam / Ubah User (Khusus Admin) */}
      <ModalShell
        open={userModalOpen}
        onClose={() => {
          if (!userSubmitting) {
            setUserModalOpen(false);
            setEditingUser(null);
          }
        }}
        title={editingUser ? `Ubah Data User: ${editingUser.nama}` : 'Rekam Akun Pengguna Baru'}
        subtitle={
          editingUser
            ? 'Perbarui profil, unit kerja, status akun, peran RBAC, atau atur ulang kata sandi.'
            : 'Tambahkan akun pegawai baru ke dalam sistem PINTU beserta peran aksesnya.'
        }
        maxWidthClass="max-w-2xl"
      >
        <form onSubmit={handleSubmitUserForm} className="space-y-4 text-xs">
          {/* Jenis Kepegawaian & Pemilih Data Pegawai */}
          <div className="space-y-2.5 rounded-xl border border-[#E5EAF1] bg-[#F8FAFC] p-3 dark:border-[#1E3557] dark:bg-[#091830]">
            <div>
              <label className="mb-1.5 block font-medium text-slate-700 dark:text-slate-300">
                Jenis Kepegawaian
              </label>
              <div className="grid grid-cols-2 gap-1.5 rounded-lg border border-[#E5EAF1] bg-white p-1 dark:border-[#1E3557] dark:bg-[#0C1E3A]">
                {(['ASN', 'Non-ASN / Honorer'] as const).map((jenis) => {
                  const active = userJenisKepegawaian === jenis;
                  return (
                    <button
                      key={jenis}
                      type="button"
                      onClick={() => setUserJenisKepegawaian(jenis)}
                      className={`min-h-[34px] rounded-md px-3 text-[11px] font-semibold transition ${
                        active
                          ? 'bg-pintu-primary text-pintu-on-primary dark:bg-pintu-accent dark:text-pintu-on-accent'
                          : 'text-slate-600 hover:bg-slate-50 dark:text-slate-300 dark:hover:bg-slate-800/50'
                      }`}
                    >
                      {jenis}
                    </button>
                  );
                })}
              </div>
            </div>

            {userJenisKepegawaian === 'ASN' ? (
              pegawaiPickerList.length > 0 && (
                <div>
                  <label className="mb-1 block font-medium text-slate-700 dark:text-slate-300">
                    Ambil dari Data Pegawai (Opsional)
                  </label>
                  <select
                    defaultValue=""
                    onChange={(e) => {
                      handlePickPegawaiForUser(e.target.value);
                      e.target.value = '';
                    }}
                    className="w-full rounded-lg border border-[#E5EAF1] bg-white px-3 py-2 text-xs text-slate-900 dark:border-[#1E3557] dark:bg-[#0C1E3A] dark:text-white"
                  >
                    <option value="">— Pilih pegawai untuk isi otomatis NIP, Nama, Jabatan &amp; Unit —</option>
                    {pegawaiPickerList.map((p) => (
                      <option key={p.pegawaiId} value={p.pegawaiId}>
                        {p.nama} — NIP {p.nip} ({p.unitKerja || '-'})
                      </option>
                    ))}
                  </select>
                </div>
              )
            ) : (
              <p className="text-[11px] leading-relaxed text-slate-600 dark:text-slate-300">
                Akun Non-ASN / Honorer dikecualikan dari pencocokan NIP wajib dan tidak akan ditimpa saat sinkronisasi Data Pegawai.
              </p>
            )}
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block font-medium text-slate-700 dark:text-slate-300">
                Nama Lengkap &amp; Gelar <span className="text-rose-500">*</span>
              </label>
              <input
                type="text"
                required
                value={userNama}
                onChange={(e) => setUserNama(e.target.value)}
                placeholder="Contoh: Budi Santoso, S.E."
                className="w-full rounded-lg border border-[#E5EAF1] px-3 py-2 text-xs dark:border-[#1E3557] dark:bg-[#091830]"
              />
            </div>

            <div>
              <label className="mb-1 block font-medium text-slate-700 dark:text-slate-300">
                Username <span className="text-rose-500">*</span>
              </label>
              <input
                type="text"
                required
                value={userUsername}
                onChange={(e) => setUserUsername(e.target.value)}
                placeholder="Contoh: budi.santoso"
                className="font-mono-tabular w-full rounded-lg border border-[#E5EAF1] px-3 py-2 text-xs dark:border-[#1E3557] dark:bg-[#091830]"
              />
            </div>

            <div>
              <label className="mb-1 block font-medium text-slate-700 dark:text-slate-300">
                Email Dinas <span className="text-rose-500">*</span>
              </label>
              <input
                type="email"
                required
                value={userEmail}
                onChange={(e) => setUserEmail(e.target.value)}
                placeholder="nama@gmail.com"
                className="w-full rounded-lg border border-[#E5EAF1] px-3 py-2 text-xs dark:border-[#1E3557] dark:bg-[#091830]"
              />
            </div>

            <div>
              <label className="mb-1 block font-medium text-slate-700 dark:text-slate-300">NIP</label>
              <input
                type="text"
                value={userNip}
                onChange={(e) => setUserNip(e.target.value)}
                placeholder="18 digit NIP"
                className="font-mono-tabular w-full rounded-lg border border-[#E5EAF1] px-3 py-2 text-xs dark:border-[#1E3557] dark:bg-[#091830]"
              />
            </div>

            <div>
              <label className="mb-1 block font-medium text-slate-700 dark:text-slate-300">Jabatan</label>
              <input
                type="text"
                value={userJabatan}
                onChange={(e) => setUserJabatan(e.target.value)}
                placeholder="Jabatan struktural / fungsional"
                className="w-full rounded-lg border border-[#E5EAF1] px-3 py-2 text-xs dark:border-[#1E3557] dark:bg-[#091830]"
              />
            </div>

            <div>
              <label className="mb-1 block font-medium text-slate-700 dark:text-slate-300">Unit Kerja</label>
              <select
                value={userUnitId}
                onChange={(e) => setUserUnitId(e.target.value)}
                className="w-full rounded-lg border border-[#E5EAF1] bg-white px-3 py-2 text-xs dark:border-[#1E3557] dark:bg-[#091830]"
              >
                {snapshot.unitKerja.map((u) => (
                  <option key={u.unitId} value={u.unitId}>
                    [{u.kodeUnit}] {u.namaUnit}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="mb-1 block font-medium text-slate-700 dark:text-slate-300">Nomor WhatsApp</label>
              <input
                type="text"
                value={userNoWa}
                onChange={(e) => setUserNoWa(e.target.value)}
                placeholder="62812xxxxxxxx"
                className="font-mono-tabular w-full rounded-lg border border-[#E5EAF1] px-3 py-2 text-xs dark:border-[#1E3557] dark:bg-[#091830]"
              />
            </div>

            <div>
              <label className="mb-1 block font-medium text-slate-700 dark:text-slate-300">Status Akun</label>
              <select
                value={userStatus}
                onChange={(e) => setUserStatus(e.target.value as UserAccount['statusAkun'])}
                className="w-full rounded-lg border border-[#E5EAF1] bg-white px-3 py-2 text-xs dark:border-[#1E3557] dark:bg-[#091830]"
              >
                <option value="Aktif">Aktif</option>
                <option value="Menunggu Persetujuan">Menunggu Persetujuan</option>
                <option value="Nonaktif">Nonaktif</option>
              </select>
            </div>
          </div>

          <div>
            <label className="mb-1 block font-medium text-slate-700 dark:text-slate-300">
              {editingUser
                ? 'Kata Sandi Baru (Opsional, kosongkan jika tidak ingin mengubah)'
                : 'Kata Sandi Awal (Minimal 6 karakter) *'}
            </label>
            <div className="relative">
              <input
                type={showUserPassword ? 'text' : 'password'}
                required={!editingUser}
                minLength={editingUser ? undefined : 6}
                value={userPassword}
                onChange={(e) => setUserPassword(e.target.value)}
                placeholder={editingUser ? 'Isi minimal 6 karakter untuk reset password' : 'Minimal 6 karakter'}
                className="w-full rounded-lg border border-[#E5EAF1] py-2 pl-3 pr-10 text-xs dark:border-[#1E3557] dark:bg-[#091830]"
              />
              <button
                type="button"
                onClick={() => setShowUserPassword((prev) => !prev)}
                aria-label={showUserPassword ? 'Sembunyikan kata sandi' : 'Lihat kata sandi'}
                title={showUserPassword ? 'Sembunyikan kata sandi' : 'Lihat kata sandi'}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 transition hover:text-slate-700 dark:hover:text-slate-200"
              >
                {showUserPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>
          </div>

          <div>
            <label className="mb-1.5 block font-medium text-slate-700 dark:text-slate-300">
              Peran Pengguna (Multi-Role RBAC) <span className="text-rose-500">*</span>
            </label>
            <div className="flex flex-wrap gap-1.5 rounded-lg border border-[#E5EAF1] bg-[#F8FAFC] p-3 dark:border-[#1E3557] dark:bg-[#091830]">
              {ALL_ROLES.filter((r) => r !== 'Sekelik').map((role) => {
                const selected = userRoles.includes(role);
                return (
                  <button
                    key={role}
                    type="button"
                    onClick={() => handleToggleFormRole(role)}
                    className={`rounded-md px-2.5 py-1 text-[11px] font-medium transition ${
                      selected
                        ? 'bg-pintu-primary text-pintu-on-primary dark:bg-pintu-accent dark:text-pintu-on-accent'
                        : 'border border-[#E5EAF1] bg-white text-slate-600 hover:bg-slate-100 dark:border-[#1E3557] dark:bg-[#0C1E3A] dark:text-slate-300'
                    }`}
                  >
                    {role}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="flex justify-end gap-2 border-t border-[#E5EAF1] pt-3 dark:border-[#1E3557]">
            <button
              type="button"
              disabled={userSubmitting}
              onClick={() => {
                setUserModalOpen(false);
                setEditingUser(null);
              }}
              className="rounded-lg border border-[#E5EAF1] px-4 py-2 font-medium text-slate-700 hover:bg-slate-50 dark:border-[#1E3557] dark:text-slate-200 dark:hover:bg-slate-800"
            >
              Batal
            </button>
            <button
              type="submit"
              disabled={userSubmitting}
              className="rounded-lg bg-pintu-primary px-4 py-2 font-semibold text-pintu-on-primary transition hover:bg-pintu-secondary disabled:opacity-50"
            >
              {userSubmitting ? 'Menyimpan...' : editingUser ? 'Simpan Perubahan' : 'Rekam User'}
            </button>
          </div>
        </form>
      </ModalShell>

      <PegawaiSyncPreviewModal
        open={syncModalOpen}
        onClose={() => setSyncModalOpen(false)}
        items={syncPreviewItems}
        nonAsnCount={nonAsnUserCount}
        submitting={syncingUsers}
        onConfirm={handleConfirmSyncUsers}
      />

      {/* Modal Konfirmasi Hapus User (Khusus Admin) */}
      <ModalShell
        open={Boolean(deleteTargetUser)}
        onClose={() => {
          if (!userSubmitting) setDeleteTargetUser(null);
        }}
        title="Konfirmasi Hapus Akun Pengguna"
        subtitle="Tindakan ini akan menghapus akun dan kredensial akses dari sistem."
        maxWidthClass="max-w-md"
      >
        {deleteTargetUser && (
          <div className="space-y-4 text-xs">
            <div className="rounded-lg border border-rose-200 bg-rose-50 p-3 dark:border-rose-900/50 dark:bg-rose-950/30">
              <p className="font-semibold text-rose-900 dark:text-rose-200">{deleteTargetUser.nama}</p>
              <p className="font-mono-tabular mt-0.5 text-[11px] text-rose-700 dark:text-rose-300">
                {deleteTargetUser.username} · {deleteTargetUser.email}
              </p>
            </div>
            <p className="text-slate-600 dark:text-slate-300">
              Apakah Anda yakin ingin menghapus akun pengguna ini secara permanen?
            </p>
            <div className="flex justify-end gap-2 border-t border-[#E5EAF1] pt-3 dark:border-[#1E3557]">
              <button
                type="button"
                disabled={userSubmitting}
                onClick={() => setDeleteTargetUser(null)}
                className="rounded-lg border border-[#E5EAF1] px-4 py-2 font-medium text-slate-700 hover:bg-slate-50 dark:border-[#1E3557] dark:text-slate-200 dark:hover:bg-slate-800"
              >
                Batal
              </button>
              <button
                type="button"
                disabled={userSubmitting}
                onClick={handleConfirmDeleteUser}
                className="rounded-lg bg-rose-600 px-4 py-2 font-semibold text-white transition hover:bg-rose-700 disabled:opacity-50"
              >
                {userSubmitting ? 'Menghapus...' : 'Hapus Akun'}
              </button>
            </div>
          </div>
        )}
      </ModalShell>

      {/* Modal Rekam / Ubah Struktur Unit Kerja & Pimpinan Aktif */}
      <ModalShell
        open={unitModalOpen}
        onClose={() => {
          if (!unitSubmitting) {
            setUnitModalOpen(false);
            setEditingUnit(null);
          }
        }}
        title={
          editingUnit
            ? `Ubah Unit Kerja: [${editingUnit.kodeUnit}] ${editingUnit.namaUnit}`
            : 'Rekam Unit Kerja & Pimpinan Aktif Baru'
        }
        subtitle="Perubahan struktur unit dan pimpinan otomatis diterapkan ke menu Rekam Agenda, Dashboard, Belanja, Kehadiran, dan Ruang Pimpinan."
        maxWidthClass="max-w-xl"
      >
        <form onSubmit={handleSubmitUnitForm} className="space-y-4 text-xs">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block font-medium text-slate-700 dark:text-slate-300">
                Kode Unit <span className="text-rose-500">*</span>
              </label>
              <input
                type="text"
                required
                value={unitKode}
                onChange={(e) => setUnitKode(e.target.value)}
                placeholder="Contoh: KANWIL / UMUM / PPA-I"
                className="font-mono-tabular w-full rounded-lg border border-[#E5EAF1] px-3 py-2 text-xs uppercase dark:border-[#1E3557] dark:bg-[#091830]"
              />
            </div>

            <div>
              <label className="mb-1 block font-medium text-slate-700 dark:text-slate-300">
                Tingkat Pimpinan <span className="text-rose-500">*</span>
              </label>
              <select
                value={unitTingkat}
                onChange={(e) => setUnitTingkat(Number(e.target.value) === 1 ? 1 : 2)}
                className="w-full rounded-lg border border-[#E5EAF1] bg-white px-3 py-2 text-xs dark:border-[#1E3557] dark:bg-[#091830]"
              >
                <option value={1}>Tingkat 1 (Pimpinan Utama / Eselon II)</option>
                <option value={2}>Tingkat 2 (Kepala Bidang / Bagian / KPPN / Eselon III)</option>
              </select>
            </div>

            <div className="sm:col-span-2">
              <label className="mb-1 block font-medium text-slate-700 dark:text-slate-300">
                Nama Unit Kerja <span className="text-rose-500">*</span>
              </label>
              <input
                type="text"
                required
                value={unitNama}
                onChange={(e) => setUnitNama(e.target.value)}
                placeholder="Contoh: Bagian Umum / Bidang Pembinaan Pelaksanaan Anggaran I"
                className="w-full rounded-lg border border-[#E5EAF1] px-3 py-2 text-xs dark:border-[#1E3557] dark:bg-[#091830]"
              />
            </div>

            <div className="sm:col-span-2">
              <PegawaiSelectField
                pegawaiList={pegawaiPickerList}
                value={unitPimpinanPegawaiId}
                onChange={handleSelectUnitPimpinan}
                label="Nama Pimpinan Aktif (Data Pegawai)"
                required={!unitNamaPimpinan.trim()}
                allowEmpty={Boolean(editingUnit && unitNamaPimpinan.trim())}
                emptyOptionLabel="-- Pilih Pimpinan dari Data Pegawai --"
                searchPlaceholder="Cari nama, NIP, jabatan, atau unit pimpinan..."
                onEmptyAction={() => {
                  setUnitModalOpen(false);
                  setActiveMenu('kehadiran-pegawai');
                }}
              />
              {!unitPimpinanPegawaiId && editingUnit && unitNamaPimpinan.trim() && (
                <p className="mt-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-[11px] text-amber-800 dark:border-amber-800/60 dark:bg-amber-950/40 dark:text-amber-200">
                  Pimpinan saat ini ({unitNamaPimpinan}) belum terhubung ke Data Pegawai. Pilih dari daftar di atas untuk menyinkronkan nama dan NIP.
                </p>
              )}
            </div>

            <div>
              <label className="mb-1 block font-medium text-slate-700 dark:text-slate-300">
                NIP Pimpinan
              </label>
              <input
                type="text"
                readOnly
                value={unitNipPimpinan}
                placeholder="Terisi otomatis"
                className="font-mono-tabular w-full rounded-lg border border-[#E5EAF1] bg-slate-50 px-3 py-2 text-xs text-slate-700 dark:border-[#1E3557] dark:bg-[#081326] dark:text-slate-200"
              />
            </div>

            <div>
              <label className="mb-1 block font-medium text-slate-700 dark:text-slate-300">
                Jabatan Pimpinan
              </label>
              <input
                type="text"
                value={unitJabatanPimpinan}
                onChange={(e) => setUnitJabatanPimpinan(e.target.value)}
                placeholder="Contoh: Kepala Bagian Umum"
                className="w-full rounded-lg border border-[#E5EAF1] px-3 py-2 text-xs dark:border-[#1E3557] dark:bg-[#091830]"
              />
            </div>
          </div>

          <div className="flex justify-end gap-2 border-t border-[#E5EAF1] pt-3 dark:border-[#1E3557]">
            <button
              type="button"
              disabled={unitSubmitting}
              onClick={() => {
                setUnitModalOpen(false);
                setEditingUnit(null);
              }}
              className="rounded-lg border border-[#E5EAF1] px-4 py-2 font-medium text-slate-700 hover:bg-slate-50 dark:border-[#1E3557] dark:text-slate-200 dark:hover:bg-slate-800"
            >
              Batal
            </button>
            <button
              type="submit"
              disabled={unitSubmitting}
              className="rounded-lg bg-pintu-primary px-4 py-2 font-semibold text-pintu-on-primary transition hover:bg-pintu-secondary disabled:opacity-50"
            >
              {unitSubmitting ? 'Menyimpan...' : editingUnit ? 'Simpan Perubahan' : 'Rekam Unit'}
            </button>
          </div>
        </form>
      </ModalShell>

      {/* Modal Konfirmasi Hapus Unit Kerja */}
      <ModalShell
        open={Boolean(deleteTargetUnit)}
        onClose={() => {
          if (!unitSubmitting) setDeleteTargetUnit(null);
        }}
        title="Konfirmasi Hapus Unit Kerja"
        subtitle="Pastikan data unit kerja tidak lagi diperlukan dalam struktur organisasi aktif."
        maxWidthClass="max-w-md"
      >
        {deleteTargetUnit && (
          <div className="space-y-4 text-xs">
            <div className="rounded-lg border border-rose-200 bg-rose-50 p-3 dark:border-rose-900/50 dark:bg-rose-950/30">
              <p className="font-semibold text-rose-900 dark:text-rose-200">
                [{deleteTargetUnit.kodeUnit}] {deleteTargetUnit.namaUnit}
              </p>
              <p className="mt-0.5 text-[11px] text-rose-700 dark:text-rose-300">
                Pimpinan: {deleteTargetUnit.namaPimpinan}
              </p>
            </div>
            <p className="text-slate-600 dark:text-slate-300">
              Apakah Anda yakin ingin menghapus unit kerja ini dari struktur organisasi?
            </p>
            <div className="flex justify-end gap-2 border-t border-[#E5EAF1] pt-3 dark:border-[#1E3557]">
              <button
                type="button"
                disabled={unitSubmitting}
                onClick={() => setDeleteTargetUnit(null)}
                className="rounded-lg border border-[#E5EAF1] px-4 py-2 font-medium text-slate-700 hover:bg-slate-50 dark:border-[#1E3557] dark:text-slate-200 dark:hover:bg-slate-800"
              >
                Batal
              </button>
              <button
                type="button"
                disabled={unitSubmitting}
                onClick={handleConfirmDeleteUnit}
                className="rounded-lg bg-rose-600 px-4 py-2 font-semibold text-white transition hover:bg-rose-700 disabled:opacity-50"
              >
                {unitSubmitting ? 'Menghapus...' : 'Hapus Unit'}
              </button>
            </div>
          </div>
        )}
      </ModalShell>

      {/* Modal Konfirmasi Hapus Driver */}
      <ModalShell
        open={Boolean(deleteTargetDriver)}
        onClose={() => {
          if (!driverSubmitting) setDeleteTargetDriver(null);
        }}
        title="Konfirmasi Hapus Driver"
        subtitle="Pastikan driver tidak sedang ditugaskan pada peminjaman kendaraan aktif."
        maxWidthClass="max-w-md"
      >
        {deleteTargetDriver && (
          <div className="space-y-4 text-xs">
            <div className="rounded-lg border border-rose-200 bg-rose-50 p-3 dark:border-rose-900/50 dark:bg-rose-950/30">
              <p className="font-semibold text-rose-900 dark:text-rose-200">{deleteTargetDriver.nama}</p>
              <p className="font-mono-tabular mt-0.5 text-[11px] text-rose-700 dark:text-rose-300">
                WA: {deleteTargetDriver.noWa || '-'} · Status: {deleteTargetDriver.status}
              </p>
            </div>
            <p className="text-slate-600 dark:text-slate-300">
              Apakah Anda yakin ingin menghapus data driver ini dari daftar master?
            </p>
            <div className="flex justify-end gap-2 border-t border-[#E5EAF1] pt-3 dark:border-[#1E3557]">
              <button
                type="button"
                disabled={driverSubmitting}
                onClick={() => setDeleteTargetDriver(null)}
                className="rounded-lg border border-[#E5EAF1] px-4 py-2 font-medium text-slate-700 hover:bg-slate-50 dark:border-[#1E3557] dark:text-slate-200 dark:hover:bg-slate-800"
              >
                Batal
              </button>
              <button
                type="button"
                disabled={driverSubmitting}
                onClick={handleConfirmDeleteDriver}
                className="rounded-lg bg-rose-600 px-4 py-2 font-semibold text-white transition hover:bg-rose-700 disabled:opacity-50"
              >
                {driverSubmitting ? 'Menghapus...' : 'Hapus Driver'}
              </button>
            </div>
          </div>
        )}
      </ModalShell>
      {/* Modal Konfirmasi Hapus Data Master (Kendaraan, Peralatan, ATK, Rumah Dinas, Kategori, Ruangan) */}
      <ModalShell
        open={Boolean(deleteMasterTarget)}
        onClose={() => {
          if (!deletingMaster) setDeleteMasterTarget(null);
        }}
        title={deleteMasterTarget ? `Konfirmasi Hapus ${deleteMasterTarget.label}` : 'Konfirmasi Hapus Data'}
        subtitle="Pastikan data master ini tidak lagi digunakan pada transaksi aktif."
        maxWidthClass="max-w-md"
      >
        {deleteMasterTarget && (
          <div className="space-y-4 text-xs">
            <div className="rounded-lg border border-rose-200 bg-rose-50 p-3 dark:border-rose-900/50 dark:bg-rose-950/30">
              <p className="font-semibold text-rose-900 dark:text-rose-200">{deleteMasterTarget.title}</p>
              <p className="mt-0.5 text-[11px] text-rose-700 dark:text-rose-300">{deleteMasterTarget.subtitle}</p>
            </div>
            <p className="text-slate-600 dark:text-slate-300">
              Apakah Anda yakin ingin menghapus data {deleteMasterTarget.label.toLowerCase()} ini dari daftar master?
            </p>
            <div className="flex justify-end gap-2 border-t border-[#E5EAF1] pt-3 dark:border-[#1E3557]">
              <button
                type="button"
                disabled={deletingMaster}
                onClick={() => setDeleteMasterTarget(null)}
                className="rounded-lg border border-[#E5EAF1] px-4 py-2 font-medium text-slate-700 hover:bg-slate-50 dark:border-[#1E3557] dark:text-slate-200 dark:hover:bg-slate-800"
              >
                Batal
              </button>
              <button
                type="button"
                disabled={deletingMaster}
                onClick={handleConfirmDeleteMaster}
                className="rounded-lg bg-rose-600 px-4 py-2 font-semibold text-white transition hover:bg-rose-700 disabled:opacity-50"
              >
                {deletingMaster ? 'Menghapus...' : `Hapus ${deleteMasterTarget.label}`}
              </button>
            </div>
          </div>
        )}
      </ModalShell>

      {/* Modal Impor Massal Stok ATK dari Excel */}
      <ModalShell
        open={atkImportOpen}
        onClose={() => {
          if (atkImportSubmitting) return;
          setAtkImportOpen(false);
          resetAtkImport();
        }}
        title="Impor Massal Stok ATK dari Excel"
        subtitle="Unggah file .xlsx, .xls, atau .csv untuk menambah item baru atau memperbarui saldo stok ATK sekaligus."
        maxWidthClass="max-w-3xl"
      >
        <div className="space-y-4 text-xs">
          {/* Panduan & Unduh Template + Input File */}
          <div className="flex flex-col gap-3 rounded-xl border border-[#E5EAF1] bg-[#F8FAFC] p-3.5 sm:flex-row sm:items-center sm:justify-between dark:border-[#1E3557] dark:bg-[#091830]">
            <div className="space-y-1">
              <p className="font-semibold text-slate-900 dark:text-white">
                Format Kolom Disarankan
              </p>
              <p className="text-[11px] text-slate-600 dark:text-slate-300">
                <span className="font-mono-tabular font-medium">Kode ATK</span>,{' '}
                <span className="font-mono-tabular font-medium">Nama Barang ATK</span> (wajib),{' '}
                <span className="font-mono-tabular font-medium">Satuan</span>,{' '}
                <span className="font-mono-tabular font-medium">Stok Saat Ini</span>,{' '}
                <span className="font-mono-tabular font-medium">Stok Minimal</span>.
              </p>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Jika Kode ATK kosong, sistem otomatis mencocokkan nama barang atau membuat kode baru.
              </p>
            </div>
            <div className="flex shrink-0 flex-wrap gap-2">
              <button
                type="button"
                onClick={downloadAtkTemplate}
                className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-[#E5EAF1] bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-[#1E3557] dark:bg-[#0C1E3A] dark:text-slate-200 dark:hover:bg-slate-800"
              >
                <Download className="h-3.5 w-3.5" />
                Unduh Template
              </button>
              <label className="inline-flex min-h-[36px] cursor-pointer items-center gap-1.5 rounded-lg bg-pintu-primary px-3 py-1.5 text-xs font-semibold text-pintu-on-primary transition hover:bg-pintu-secondary">
                <Upload className="h-3.5 w-3.5" />
                {atkImportParsing ? 'Membaca...' : atkImportFileName ? 'Ganti File Excel' : 'Pilih File Excel'}
                <input
                  type="file"
                  accept=".xlsx,.xls,.csv,.tsv"
                  disabled={atkImportParsing || atkImportSubmitting}
                  onChange={handleAtkExcelFileChange}
                  className="hidden"
                />
              </label>
            </div>
          </div>

          {atkImportFileName && (
            <p className="text-[11px] text-slate-600 dark:text-slate-300">
              File dipilih: <span className="font-semibold text-slate-900 dark:text-white">{atkImportFileName}</span>
              {atkImportResult ? ` (Sheet: ${atkImportResult.sheetName})` : ''}
            </p>
          )}

          {atkImportError && (
            <div className="flex items-start gap-2 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2.5 text-xs text-rose-700 dark:border-rose-900/50 dark:bg-rose-950/40 dark:text-rose-300">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
              <p>{atkImportError}</p>
            </div>
          )}

          {atkImportResult && (
            <>
              {/* Mode Pembaruan Stok */}
              <div className="space-y-2 rounded-xl border border-[#E5EAF1] p-3 dark:border-[#1E3557]">
                <p className="font-semibold text-slate-900 dark:text-white">
                  Mode Pembaruan untuk Item ATK yang Sudah Ada
                </p>
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  <button
                    type="button"
                    onClick={() => setAtkImportMode('set')}
                    className={`rounded-lg border p-2.5 text-left transition ${
                      atkImportMode === 'set'
                        ? 'border-pintu-primary bg-pintu-primary/5 ring-1 ring-pintu-primary/25 dark:border-pintu-accent dark:bg-pintu-accent/10'
                        : 'border-[#E5EAF1] hover:bg-slate-50 dark:border-[#1E3557] dark:hover:bg-slate-800/40'
                    }`}
                  >
                    <p className="font-semibold text-slate-900 dark:text-white">
                      Ganti / Set Saldo Stok
                    </p>
                    <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                      Cocok untuk stok opname. Saldo diganti persis sesuai angka di file Excel.
                    </p>
                  </button>
                  <button
                    type="button"
                    onClick={() => setAtkImportMode('add')}
                    className={`rounded-lg border p-2.5 text-left transition ${
                      atkImportMode === 'add'
                        ? 'border-pintu-primary bg-pintu-primary/5 ring-1 ring-pintu-primary/25 dark:border-pintu-accent dark:bg-pintu-accent/10'
                        : 'border-[#E5EAF1] hover:bg-slate-50 dark:border-[#1E3557] dark:hover:bg-slate-800/40'
                    }`}
                  >
                    <p className="font-semibold text-slate-900 dark:text-white">
                      Tambahkan ke Stok Saat Ini
                    </p>
                    <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                      Cocok untuk barang masuk. Angka di Excel ditambahkan ke saldo saat ini.
                    </p>
                  </button>
                </div>
              </div>

              {/* Ringkasan */}
              <div className="grid grid-cols-3 gap-2">
                <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 dark:border-emerald-900/50 dark:bg-emerald-950/35">
                  <p className="text-[11px] text-emerald-700 dark:text-emerald-300">Item Baru</p>
                  <p className="font-mono-tabular text-base font-bold text-emerald-800 dark:text-emerald-200">
                    {atkImportResult.addCount}
                  </p>
                </div>
                <div className="rounded-lg border border-sky-200 bg-sky-50 px-3 py-2 dark:border-sky-900/50 dark:bg-sky-950/35">
                  <p className="text-[11px] text-sky-700 dark:text-sky-300">Perbarui Item</p>
                  <p className="font-mono-tabular text-base font-bold text-sky-800 dark:text-sky-200">
                    {atkImportResult.updateCount}
                  </p>
                </div>
                <div className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 dark:border-amber-900/50 dark:bg-amber-950/35">
                  <p className="text-[11px] text-amber-700 dark:text-amber-300">Dilewati</p>
                  <p className="font-mono-tabular text-base font-bold text-amber-800 dark:text-amber-200">
                    {atkImportResult.skipCount}
                  </p>
                </div>
              </div>

              {atkImportResult.warnings.length > 0 && (
                <div className="max-h-28 space-y-1 overflow-y-auto rounded-lg border border-amber-200 bg-amber-50/70 px-3 py-2 text-[11px] text-amber-800 dark:border-amber-900/50 dark:bg-amber-950/35 dark:text-amber-200">
                  {atkImportResult.warnings.slice(0, 20).map((w, idx) => (
                    <p key={idx}>• {w}</p>
                  ))}
                  {atkImportResult.warnings.length > 20 && (
                    <p className="font-medium">...dan {atkImportResult.warnings.length - 20} catatan lainnya.</p>
                  )}
                </div>
              )}

              {/* Pratinjau Tabel */}
              {atkImportResult.rows.length > 0 && (
                <div className="max-h-72 overflow-auto rounded-xl border border-[#E5EAF1] dark:border-[#1E3557]">
                  <table className="w-full text-left text-[11px]">
                    <thead className="sticky top-0 bg-slate-50 text-slate-600 dark:bg-[#091830] dark:text-slate-300">
                      <tr className="border-b border-[#E5EAF1] dark:border-[#1E3557]">
                        <th className="px-2.5 py-2 font-semibold">Baris</th>
                        <th className="px-2.5 py-2 font-semibold">Aksi</th>
                        <th className="px-2.5 py-2 font-semibold">Kode</th>
                        <th className="px-2.5 py-2 font-semibold">Nama Barang ATK</th>
                        <th className="px-2.5 py-2 font-semibold">Satuan</th>
                        <th className="px-2.5 py-2 text-right font-semibold">Stok</th>
                        <th className="px-2.5 py-2 text-right font-semibold">Min</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#E5EAF1] dark:divide-[#1E3557]">
                      {atkImportResult.rows.slice(0, 100).map((row) => {
                        const finalStok =
                          row.action === 'update' && atkImportMode === 'add'
                            ? (row.existingStok || 0) + row.stokSaatIni
                            : row.stokSaatIni;
                        return (
                          <tr key={`${row.rowNumber}-${row.kode}`} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                            <td className="font-mono-tabular px-2.5 py-2 text-slate-500">{row.rowNumber}</td>
                            <td className="px-2.5 py-2">
                              <span
                                className={`inline-block rounded px-1.5 py-0.5 text-[10px] font-semibold ${
                                  row.action === 'add'
                                    ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300'
                                    : 'bg-sky-100 text-sky-800 dark:bg-sky-950/60 dark:text-sky-300'
                                }`}
                              >
                                {row.action === 'add' ? 'Baru' : 'Update'}
                              </span>
                            </td>
                            <td className="font-mono-tabular px-2.5 py-2 font-medium text-slate-700 dark:text-slate-200">
                              {row.kode}
                            </td>
                            <td className="px-2.5 py-2 font-medium text-slate-900 dark:text-white">
                              {row.namaBarang}
                            </td>
                            <td className="px-2.5 py-2 text-slate-600 dark:text-slate-300">{row.satuan}</td>
                            <td className="font-mono-tabular whitespace-nowrap px-2.5 py-2 text-right font-semibold text-slate-900 dark:text-white">
                              {row.action === 'update' ? (
                                <span>
                                  <span className="font-normal text-slate-400">{row.existingStok ?? 0} →</span>{' '}
                                  {finalStok}
                                </span>
                              ) : (
                                finalStok
                              )}
                            </td>
                            <td className="font-mono-tabular px-2.5 py-2 text-right text-slate-600 dark:text-slate-300">
                              {row.stokMinimal}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                  {atkImportResult.rows.length > 100 && (
                    <p className="border-t border-[#E5EAF1] bg-slate-50 px-3 py-2 text-center text-[11px] text-slate-500 dark:border-[#1E3557] dark:bg-[#091830] dark:text-slate-400">
                      Menampilkan 100 dari {atkImportResult.rows.length} baris. Seluruh baris tetap akan disimpan.
                    </p>
                  )}
                </div>
              )}
            </>
          )}

          <div className="flex flex-wrap justify-end gap-2 border-t border-[#E5EAF1] pt-3 dark:border-[#1E3557]">
            <button
              type="button"
              disabled={atkImportSubmitting}
              onClick={() => {
                setAtkImportOpen(false);
                resetAtkImport();
              }}
              className="rounded-lg border border-[#E5EAF1] px-4 py-2 font-medium text-slate-700 hover:bg-slate-50 dark:border-[#1E3557] dark:text-slate-200 dark:hover:bg-slate-800"
            >
              Batal
            </button>
            <button
              type="button"
              disabled={
                atkImportSubmitting ||
                atkImportParsing ||
                !atkImportResult ||
                atkImportResult.rows.length === 0
              }
              onClick={handleConfirmAtkBulkImport}
              className="inline-flex items-center gap-1.5 rounded-lg bg-pintu-primary px-4 py-2 font-semibold text-pintu-on-primary transition hover:bg-pintu-secondary disabled:opacity-50"
            >
              <CheckCircle2 className="h-3.5 w-3.5" />
              {atkImportSubmitting
                ? 'Menyimpan...'
                : atkImportResult && atkImportResult.rows.length > 0
                  ? `Simpan ${atkImportResult.rows.length} Item ke Master ATK`
                  : 'Simpan ke Master ATK'}
            </button>
          </div>
        </div>
      </ModalShell>
    </div>
  );
};

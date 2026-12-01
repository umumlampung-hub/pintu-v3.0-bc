import React, { useEffect, useMemo, useState } from 'react';
import {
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
  History,
  Monitor,
  Moon,
  Palette,
  Pencil,
  PlugZap,
  Plus,
  RotateCcw,
  Search,
  Shield,
  Sun,
  Trash2,
  UserCheck,
  UserPlus,
} from 'lucide-react';
import { ModalShell, PaginationControls, StatusLabel } from '../components/CommonUI';
import { usePintu } from '../context/PintuContext';
import { fetchGasScriptBundle, testGasEndpoint } from '../services/pintuApi';
import type { Driver, PengaturanSubmenuId, ThemeMode, UnitKerja, UserAccount, UserRole } from '../types/pintu';
import {
  buildPeriodFilteredBackup,
  resolveBackupPeriod,
  type BackupPeriodMode,
  type LastBackupRecord,
} from '../utils/backup';
import { downloadCsv, formatTanggalIndo, getTodayWib, paginateList } from '../utils/formatters';
import { ALL_ROLES, hasRole } from '../utils/rbac';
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
  { id: 'backup-data', label: 'Pencadangan Data' },
  { id: 'panduan-setup', label: 'Panduan & Checklist' },
];

export const PengaturanView: React.FC = () => {
  const {
    snapshot,
    currentUser,
    pengaturanSubmenu,
    setPengaturanSubmenu,
    themeMode,
    setThemeMode,
    resolvedTheme,
    systemPrefersDark,
    setColorThemePreview,
    performAction,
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

  // User & Audit filtering & mobile layout state
  const [auditPage, setAuditPage] = useState(1);
  const [userAuditMobileTab, setUserAuditMobileTab] = useState<'users' | 'audit'>('users');
  const [userSearch, setUserSearch] = useState('');
  const [userStatusFilter, setUserStatusFilter] = useState<'Semua' | 'Aktif' | 'Menunggu Persetujuan' | 'Nonaktif'>('Semua');
  const [expandedRoleUserId, setExpandedRoleUserId] = useState<string | null>(null);
  const [auditSearch, setAuditSearch] = useState('');
  const [auditModuleFilter, setAuditModuleFilter] = useState('ALL');

  // Master inputs
  const [newCarNopol, setNewCarNopol] = useState('');
  const [newCarMerk, setNewCarMerk] = useState('');
  const [newAlatNama, setNewAlatNama] = useState('');
  const [newAlatKat, setNewAlatKat] = useState<'Laptop' | 'Kamera' | 'Proyektor' | 'Audio'>('Laptop');
  const [editingDriver, setEditingDriver] = useState<Driver | null>(null);
  const [deleteTargetDriver, setDeleteTargetDriver] = useState<Driver | null>(null);
  const [driverNama, setDriverNama] = useState('');
  const [driverNoWa, setDriverNoWa] = useState('');
  const [driverStatus, setDriverStatus] = useState<Driver['status']>('Siaga');
  const [driverSubmitting, setDriverSubmitting] = useState(false);
  const [newAtkKode, setNewAtkKode] = useState('');
  const [newAtkNama, setNewAtkNama] = useState('');
  const [newAtkSatuan, setNewAtkSatuan] = useState('Rim');
  const [newAtkStok, setNewAtkStok] = useState(20);
  const [newRumdinKode, setNewRumdinKode] = useState('');
  const [newRumdinNama, setNewRumdinNama] = useState('');
  const [newRumdinAlamat, setNewRumdinAlamat] = useState('');
  const [newKatNama, setNewKatNama] = useState('');
  const [newKatWarna, setNewKatWarna] = useState('#092653');
  const [newRoomNama, setNewRoomNama] = useState('');
  const [newRoomKap, setNewRoomKap] = useState(20);
  const [newRoomLokasi, setNewRoomLokasi] = useState('');

  // WA & Penandatangan
  const [signerNama, setSignerNama] = useState(snapshot.config.pejabatPenandatanganNama);
  const [signerNip, setSignerNip] = useState(snapshot.config.pejabatPenandatanganNip);
  const [signerJabatan, setSignerJabatan] = useState(snapshot.config.pejabatPenandatanganJabatan);
  const [newWaNama, setNewWaNama] = useState('');
  const [newWaJabatan, setNewWaJabatan] = useState('');
  const [newWaNo, setNewWaNo] = useState('');
  const [newWaPeran, setNewWaPeran] = useState<'Pelaksana TURT' | 'Approver'>('Pelaksana TURT');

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
  const [userJabatan, setUserJabatan] = useState('');
  const [userUnitId, setUserUnitId] = useState('UNIT-UMUM');
  const [userNoWa, setUserNoWa] = useState('');
  const [userStatus, setUserStatus] = useState<UserAccount['statusAkun']>('Aktif');
  const [userRoles, setUserRoles] = useState<UserRole[]>(['Pegawai']);
  const [userPassword, setUserPassword] = useState('');

  // Modal Rekam / Ubah / Hapus Struktur Unit Kerja & Pimpinan Aktif
  const [unitModalOpen, setUnitModalOpen] = useState(false);
  const [editingUnit, setEditingUnit] = useState<UnitKerja | null>(null);
  const [deleteTargetUnit, setDeleteTargetUnit] = useState<UnitKerja | null>(null);
  const [unitSubmitting, setUnitSubmitting] = useState(false);
  const [unitKode, setUnitKode] = useState('');
  const [unitNama, setUnitNama] = useState('');
  const [unitTingkat, setUnitTingkat] = useState<1 | 2>(2);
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
        notify('success', 'Endpoint Google Apps Script merespons aktif dan siap digunakan!');
      } else {
        notify('error', res.error || 'Endpoint GAS gagal diuji.');
      }
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Gagal menguji koneksi GAS.');
    } finally {
      setTestingGas(false);
    }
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
    setBusyUserId(userId);
    try {
      await performAction('manageUser', { mode: 'update', userId, statusAkun });
      notify('success', `Status akun diperbarui menjadi ${statusAkun}.`);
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
    setUserJabatan('Pelaksana');
    setUserUnitId(snapshot.unitKerja[0]?.unitId || 'UNIT-UMUM');
    setUserNoWa('');
    setUserStatus('Aktif');
    setUserRoles(['Pegawai']);
    setUserPassword('');
    setUserModalOpen(true);
  };

  const openEditUserModal = (user: UserAccount) => {
    if (!isAdmin) {
      notify('error', 'Hanya Admin yang dapat mengubah akun pengguna.');
      return;
    }
    setEditingUser(user);
    setUserNama(user.nama);
    setUserUsername(user.username);
    setUserEmail(user.email);
    setUserNip(user.nip || '');
    setUserJabatan(user.jabatan || '');
    setUserUnitId(user.unitId || snapshot.unitKerja[0]?.unitId || 'UNIT-UMUM');
    setUserNoWa(user.noWa || '');
    setUserStatus(user.statusAkun);
    setUserRoles(user.roles.length > 0 ? user.roles : ['Pegawai']);
    setUserPassword('');
    setUserModalOpen(true);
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
    if (!userNama.trim() || !userUsername.trim() || !userEmail.trim()) {
      notify('error', 'Nama, username, dan email wajib diisi.');
      return;
    }
    if (userRoles.length === 0) {
      notify('error', 'Pilih minimal 1 peran untuk pengguna.');
      return;
    }
    if (!editingUser && userPassword.length < 6) {
      notify('error', 'Kata sandi wajib diisi minimal 6 karakter.');
      return;
    }
    if (editingUser && userPassword.length > 0 && userPassword.length < 6) {
      notify('error', 'Kata sandi baru minimal 6 karakter.');
      return;
    }

    setUserSubmitting(true);
    try {
      if (editingUser) {
        await performAction('manageUser', {
          mode: 'update',
          userId: editingUser.userId,
          nama: userNama.trim(),
          username: userUsername.trim().toLowerCase(),
          email: userEmail.trim().toLowerCase(),
          nip: userNip.trim() || '-',
          jabatan: userJabatan.trim() || 'Pegawai',
          unitId: userUnitId,
          noWa: userNoWa.trim(),
          statusAkun: userStatus,
          roles: userRoles,
          ...(userPassword ? { newPassword: userPassword } : {}),
        });
        notify('success', `Data pengguna ${userNama.trim()} berhasil diperbarui.`);
      } else {
        await performAction('manageUser', {
          mode: 'create',
          nama: userNama.trim(),
          username: userUsername.trim().toLowerCase(),
          email: userEmail.trim().toLowerCase(),
          nip: userNip.trim() || '-',
          jabatan: userJabatan.trim() || 'Pegawai',
          unitId: userUnitId,
          noWa: userNoWa.trim() || undefined,
          statusAkun: userStatus,
          roles: userRoles,
          password: userPassword,
        });
        notify('success', `Akun pengguna ${userNama.trim()} berhasil direkam.`);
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

  const openCreateUnitModal = () => {
    if (!isAdmin) {
      notify('error', 'Hanya Admin yang dapat merekam unit kerja baru.');
      return;
    }
    setEditingUnit(null);
    setUnitKode('');
    setUnitNama('');
    setUnitTingkat(2);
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
    setEditingUnit(unit);
    setUnitKode(unit.kodeUnit);
    setUnitNama(unit.namaUnit);
    setUnitTingkat(unit.tingkatPimpinan);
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
      notify('error', 'Kode unit, nama unit kerja, dan nama pimpinan aktif wajib diisi.');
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

  const addMaster = async (collection: string, idField: string, record: Record<string, unknown>, label: string) => {
    try {
      await performAction('saveMasterRecord', { collection, op: 'add', idField, record });
      notify('success', `${label} berhasil ditambahkan.`);
    } catch (err) {
      notify('error', err instanceof Error ? err.message : `Gagal menambah ${label}.`);
    }
  };

  const deleteMaster = async (collection: string, idField: string, idValue: string, label: string) => {
    try {
      await performAction('saveMasterRecord', { collection, op: 'delete', idField, idValue });
      notify('success', `${label} berhasil dihapus.`);
    } catch (err) {
      notify('error', err instanceof Error ? err.message : `Gagal menghapus ${label}.`);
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

  const filteredUsers = useMemo(() => {
    const q = userSearch.trim().toLowerCase();
    return snapshot.users.filter((u) => {
      if (userStatusFilter !== 'Semua' && u.statusAkun !== userStatusFilter) return false;
      if (!q) return true;
      const unitCode = snapshot.unitKerja.find((uk) => uk.unitId === u.unitId)?.kodeUnit || u.unitId;
      return (
        u.nama.toLowerCase().includes(q) ||
        u.username.toLowerCase().includes(q) ||
        u.email.toLowerCase().includes(q) ||
        u.jabatan.toLowerCase().includes(q) ||
        unitCode.toLowerCase().includes(q)
      );
    });
  }, [snapshot.users, snapshot.unitKerja, userSearch, userStatusFilter]);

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

  const pagedAudit = paginateList(filteredAuditLogs, auditPage, 10);
  const currentGasScript = gasBundle.find((f) => f.name === selectedGasFile);

  const TEST_CHECKLIST = [
    'Buka aplikasi sebagai Mode Tamu Sekelik dan pastikan hanya menu Dashboard yang dapat diakses serta hanya menampilkan Agenda Hari Ini dan Agenda Mendatang tanpa login.',
    'Klik Login, aktifkan akun Admin awal jika belum diatur, dan uji masuk dengan akun Admin / Sespri1 / TURT / Approver yang telah dibuat.',
    'Uji Rekam Agenda Cepat (<10 detik), uji deteksi bentrok pimpinan/ruangan, dan uji centang "Alokasi Mobil Dinas".',
    'Uji Pengajuan Peminjaman Kendaraan & Peralatan (multi-hari), persetujuan Approver, penugasan driver, dan tombol WhatsApp Gateway.',
    'Uji Permintaan ATK dan pastikan setelah Approver menyetujui, saldo stok master ATK langsung berkurang otomatis.',
    'Uji Permohonan Rumah Dinas dan pastikan Approver tidak bisa menyetujui 2 penghuni aktif di rumah & periode yang sama.',
    'Uji Manajemen Kehadiran (Cuti/DL & Plh/Plt) serta klik Kartu Ketersediaan Pegawai di Dashboard.',
    'Uji Manajemen Belanja (Rencana & Realisasi Triwulanan) dan periksa grafik serapan di Dashboard.',
    'Uji Ruang Pimpinan (Morning Brief, Delegasi Hadir, dan Notulensi Tindak Lanjut) serta Lonceng Notifikasi.',
    'Uji Cetak Laporan PDF ber-Kop Kemenkeu/Kanwil DJPb Lampung (Agenda, Peminjaman, ATK, Kehadiran, Belanja, dan Rencana Belanja).',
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

            {/* Code Viewer untuk 7 file Google Apps Script */}
            <div className="space-y-3 rounded-xl border border-[#E5EAF1] bg-white p-5 dark:border-[#1E3557] dark:bg-[#0C1E3A]">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
                    Kode Google Apps Script Siap Salin
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Salin ke script.google.com lalu jalankan setupAllDatabases()
                  </p>
                </div>
                {currentGasScript && (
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
                )}
              </div>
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
                {snapshot.auditLogs.length}
              </p>
              <p className="mt-0.5 text-[10px] text-slate-500 dark:text-slate-400">Catatan aktivitas</p>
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
              Jejak Audit ({filteredAuditLogs.length})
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
                <button
                  type="button"
                  onClick={openCreateUserModal}
                  className="inline-flex min-h-[40px] shrink-0 items-center justify-center gap-1.5 rounded-xl bg-pintu-primary px-3.5 py-2 text-xs font-semibold text-pintu-on-primary transition hover:bg-pintu-secondary dark:bg-pintu-accent dark:text-pintu-on-accent dark:hover:opacity-90"
                >
                  <UserPlus className="h-3.5 w-3.5" />
                  Rekam User
                </button>
              )}
            </div>

            {/* Search & Status Filter Strip */}
            <div className="mb-4 flex flex-col gap-2.5 lg:flex-row lg:items-center lg:justify-between">
              <div className="relative flex-1 lg:max-w-sm">
                <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <input
                  type="search"
                  value={userSearch}
                  onChange={(e) => setUserSearch(e.target.value)}
                  placeholder="Cari nama, username, email, atau unit..."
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
                    onClick={() => setUserStatusFilter(st.id)}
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

            {/* Mobile User Cards */}
            <div className="space-y-3 md:hidden">
              {filteredUsers.length === 0 ? (
                <div className="rounded-xl border border-[#E5EAF1] bg-[#F3F5F9] px-4 py-8 text-center text-xs text-slate-500 dark:border-[#1E3557] dark:bg-[#091830] dark:text-slate-400">
                  Tidak ada akun yang sesuai filter pencarian.
                </div>
              ) : (
                filteredUsers.map((u) => {
                  const unitName = snapshot.unitKerja.find((uk) => uk.unitId === u.unitId)?.kodeUnit || u.unitId;
                  const isSelf = currentUser?.userId === u.userId;
                  const isRoleExpanded = expandedRoleUserId === u.userId;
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

                      <div className="space-y-0.5 rounded-xl bg-white px-3 py-2 text-[11px] text-slate-600 dark:bg-[#0C1E3A] dark:text-slate-300">
                        <p className="font-medium text-slate-800 dark:text-slate-100">{u.jabatan}</p>
                        <p className="font-mono-tabular truncate text-slate-500 dark:text-slate-400">{u.email}</p>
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
                              <span className="text-[11px] text-slate-400">Belum ada peran</span>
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
                  {filteredUsers.length === 0 ? (
                    <tr>
                      <td colSpan={isAdmin ? 4 : 3} className="py-8 text-center text-slate-500">
                        Tidak ada akun yang sesuai filter pencarian.
                      </td>
                    </tr>
                  ) : (
                    filteredUsers.map((u) => {
                      const unitName = snapshot.unitKerja.find((uk) => uk.unitId === u.unitId)?.kodeUnit || u.unitId;
                      const isSelf = currentUser?.userId === u.userId;
                      return (
                        <tr key={u.userId}>
                          <td className="py-3 pr-3 align-top">
                            <p className="font-semibold text-slate-900 dark:text-white">{u.nama}</p>
                            <p className="font-mono-tabular text-[11px] text-slate-500 dark:text-slate-400">
                              {u.username} · {u.email}
                            </p>
                            <p className="text-[11px] text-slate-500 dark:text-slate-400">
                              {u.jabatan} · {unitName}
                            </p>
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
        </div>
      )}

      {/* 3. Kendaraan, Peralatan & Driver */}
      {pengaturanSubmenu === 'kendaraan-peralatan' && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          <div className="space-y-3 rounded-xl border border-[#E5EAF1] bg-white p-5 dark:border-[#1E3557] dark:bg-[#0C1E3A]">
            <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">Master Kendaraan Dinas</h2>
            <div className="space-y-2 text-xs">
              {snapshot.kendaraan.map((k) => (
                <div key={k.kendaraanId} className="flex items-center justify-between rounded-lg border border-[#E5EAF1] p-2.5 dark:border-[#1E3557]">
                  <span>
                    <strong className="font-mono-tabular">{k.nopol}</strong> · {k.merkJenis}
                  </span>
                  <button
                    type="button"
                    onClick={() => deleteMaster('kendaraan', 'kendaraanId', k.kendaraanId, 'Kendaraan')}
                    className="text-rose-600 hover:underline dark:text-rose-400"
                  >
                    Hapus
                  </button>
                </div>
              ))}
            </div>
            <div className="flex flex-wrap gap-2 pt-2">
              <input
                type="text"
                value={newCarNopol}
                onChange={(e) => setNewCarNopol(e.target.value)}
                placeholder="No. Polisi (BE xxxx)"
                className="w-36 rounded-lg border border-[#E5EAF1] bg-white px-2.5 py-1.5 text-xs text-slate-900 dark:border-[#1E3557] dark:bg-[#091830] dark:text-white"
              />
              <input
                type="text"
                value={newCarMerk}
                onChange={(e) => setNewCarMerk(e.target.value)}
                placeholder="Merk & Jenis Kendaraan"
                className="flex-1 rounded-lg border border-[#E5EAF1] bg-white px-2.5 py-1.5 text-xs text-slate-900 dark:border-[#1E3557] dark:bg-[#091830] dark:text-white"
              />
              <button
                type="button"
                onClick={() => {
                  if (!newCarNopol || !newCarMerk) return;
                  addMaster(
                    'kendaraan',
                    'kendaraanId',
                    {
                      kendaraanId: `KND-${Date.now()}`,
                      kode: `MOB-${snapshot.kendaraan.length + 1}`,
                      nopol: newCarNopol,
                      merkJenis: newCarMerk,
                      kapasitas: 7,
                      status: 'Tersedia',
                      konsumsiBbmKmPerLiter: 13.5,
                    },
                    'Kendaraan',
                  );
                  setNewCarNopol('');
                  setNewCarMerk('');
                }}
                className="inline-flex items-center gap-1 rounded-lg bg-pintu-primary px-3 py-1.5 text-xs font-semibold text-pintu-on-primary hover:bg-pintu-secondary"
              >
                <Plus className="h-3.5 w-3.5" /> Tambah
              </button>
            </div>
          </div>

          <div className="space-y-3 rounded-xl border border-[#E5EAF1] bg-white p-5 dark:border-[#1E3557] dark:bg-[#0C1E3A]">
            <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">Master Peralatan Elektronik</h2>
            <div className="space-y-2 text-xs">
              {snapshot.peralatan.map((a) => (
                <div key={a.alatId} className="flex items-center justify-between rounded-lg border border-[#E5EAF1] p-2.5 dark:border-[#1E3557]">
                  <span>
                    <strong>{a.namaAlat}</strong> [{a.kategori}]
                  </span>
                  <button
                    type="button"
                    onClick={() => deleteMaster('peralatan', 'alatId', a.alatId, 'Peralatan')}
                    className="text-rose-600 hover:underline dark:text-rose-400"
                  >
                    Hapus
                  </button>
                </div>
              ))}
            </div>
            <div className="flex flex-wrap gap-2 pt-2">
              <select
                value={newAlatKat}
                onChange={(e) => setNewAlatKat(e.target.value as typeof newAlatKat)}
                className="rounded-lg border border-[#E5EAF1] bg-white px-2.5 py-1.5 text-xs text-slate-900 dark:border-[#1E3557] dark:bg-[#091830] dark:text-white"
              >
                <option value="Laptop">Laptop</option>
                <option value="Kamera">Kamera</option>
                <option value="Proyektor">Proyektor</option>
                <option value="Audio">Audio</option>
              </select>
              <input
                type="text"
                value={newAlatNama}
                onChange={(e) => setNewAlatNama(e.target.value)}
                placeholder="Nama & Tipe Peralatan"
                className="flex-1 rounded-lg border border-[#E5EAF1] bg-white px-2.5 py-1.5 text-xs text-slate-900 dark:border-[#1E3557] dark:bg-[#091830] dark:text-white"
              />
              <button
                type="button"
                onClick={() => {
                  if (!newAlatNama) return;
                  addMaster(
                    'peralatan',
                    'alatId',
                    {
                      alatId: `ALT-${Date.now()}`,
                      kode: `ELK-${snapshot.peralatan.length + 1}`,
                      namaAlat: newAlatNama,
                      kategori: newAlatKat,
                      kondisi: 'Baik',
                      status: 'Tersedia',
                    },
                    'Peralatan',
                  );
                  setNewAlatNama('');
                }}
                className="inline-flex items-center gap-1 rounded-lg bg-pintu-primary px-3 py-1.5 text-xs font-semibold text-pintu-on-primary hover:bg-pintu-secondary"
              >
                <Plus className="h-3.5 w-3.5" /> Tambah
              </button>
            </div>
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
              <div className="grid grid-cols-1 gap-2.5 text-xs sm:grid-cols-2">
                {snapshot.drivers.map((drv) => {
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
          <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">Perekaman Master &amp; Stok ATK</h2>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            {snapshot.atkMaster.map((m) => (
              <div key={m.atkId} className="flex items-center justify-between rounded-lg border border-[#E5EAF1] p-3 text-xs dark:border-[#1E3557]">
                <div>
                  <p className="font-semibold text-slate-900 dark:text-white">{m.namaBarang}</p>
                  <p className="font-mono-tabular text-slate-500 dark:text-slate-400">
                    Stok: {m.stokSaatIni} {m.satuan} (Min: {m.stokMinimal})
                  </p>
                </div>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      performAction('saveMasterRecord', {
                        collection: 'atkMaster',
                        op: 'update',
                        idField: 'atkId',
                        idValue: m.atkId,
                        record: { stokSaatIni: m.stokSaatIni + 10 },
                      }).then(() => notify('success', 'Stok +10 ditambahkan.'))
                    }
                    className="rounded border border-pintu-primary px-2 py-1 text-[11px] font-medium text-pintu-ink hover:bg-slate-50 dark:border-pintu-accent dark:text-pintu-accent-dark dark:hover:bg-slate-800"
                  >
                    +10 Stok
                  </button>
                  <button
                    type="button"
                    onClick={() => deleteMaster('atkMaster', 'atkId', m.atkId, 'Item ATK')}
                    className="text-rose-600 hover:underline dark:text-rose-400"
                  >
                    Hapus
                  </button>
                </div>
              </div>
            ))}
          </div>
          <div className="flex flex-wrap gap-2 border-t border-[#E5EAF1] pt-3 dark:border-[#1E3557]">
            <input
              type="text"
              value={newAtkKode}
              onChange={(e) => setNewAtkKode(e.target.value)}
              placeholder="Kode (ATK-XX)"
              className="w-28 rounded-lg border border-[#E5EAF1] bg-white px-2.5 py-1.5 text-xs text-slate-900 dark:border-[#1E3557] dark:bg-[#091830] dark:text-white"
            />
            <input
              type="text"
              value={newAtkNama}
              onChange={(e) => setNewAtkNama(e.target.value)}
              placeholder="Nama Barang ATK"
              className="flex-1 rounded-lg border border-[#E5EAF1] bg-white px-2.5 py-1.5 text-xs text-slate-900 dark:border-[#1E3557] dark:bg-[#091830] dark:text-white"
            />
            <input
              type="text"
              value={newAtkSatuan}
              onChange={(e) => setNewAtkSatuan(e.target.value)}
              placeholder="Satuan"
              className="w-24 rounded-lg border border-[#E5EAF1] bg-white px-2.5 py-1.5 text-xs text-slate-900 dark:border-[#1E3557] dark:bg-[#091830] dark:text-white"
            />
            <input
              type="number"
              value={newAtkStok}
              onChange={(e) => setNewAtkStok(Number(e.target.value))}
              className="font-mono-tabular w-20 rounded-lg border border-[#E5EAF1] bg-white px-2.5 py-1.5 text-xs text-slate-900 dark:border-[#1E3557] dark:bg-[#091830] dark:text-white"
            />
            <button
              type="button"
              onClick={() => {
                if (!newAtkNama) return;
                addMaster(
                  'atkMaster',
                  'atkId',
                  {
                    atkId: `ATK-${Date.now()}`,
                    kode: newAtkKode || `ATK-${Date.now()}`,
                    namaBarang: newAtkNama,
                    satuan: newAtkSatuan,
                    stokSaatIni: newAtkStok,
                    stokMinimal: 5,
                  },
                  'Master ATK',
                );
                setNewAtkNama('');
                setNewAtkKode('');
              }}
              className="rounded-lg bg-pintu-primary px-3.5 py-1.5 text-xs font-semibold text-pintu-on-primary hover:bg-pintu-secondary"
            >
              Simpan Item ATK
            </button>
          </div>
        </div>
      )}

      {/* 5. Rumah Dinas Master */}
      {pengaturanSubmenu === 'rumah-dinas-master' && (
        <div className="space-y-4 rounded-xl border border-[#E5EAF1] bg-white p-5 dark:border-[#1E3557] dark:bg-[#0C1E3A]">
          <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">Perekaman Daftar Rumah Dinas</h2>
          <div className="space-y-2 text-xs">
            {snapshot.rumahDinas.map((r) => (
              <div key={r.rumdinId} className="flex items-center justify-between rounded-lg border border-[#E5EAF1] p-3 dark:border-[#1E3557]">
                <div>
                  <p className="font-semibold text-slate-900 dark:text-white">
                    {r.kodeRumah} — {r.namaRumah}
                  </p>
                  <p className="text-slate-500 dark:text-slate-400">{r.alamat}</p>
                </div>
                <button
                  type="button"
                  onClick={() => deleteMaster('rumahDinas', 'rumdinId', r.rumdinId, 'Rumah Dinas')}
                  className="text-rose-600 hover:underline dark:text-rose-400"
                >
                  Hapus
                </button>
              </div>
            ))}
          </div>
          <div className="flex flex-wrap gap-2 border-t border-[#E5EAF1] pt-3 dark:border-[#1E3557]">
            <input
              type="text"
              value={newRumdinKode}
              onChange={(e) => setNewRumdinKode(e.target.value)}
              placeholder="Kode (RD-07)"
              className="w-28 rounded-lg border border-[#E5EAF1] bg-white px-2.5 py-1.5 text-xs text-slate-900 dark:border-[#1E3557] dark:bg-[#091830] dark:text-white"
            />
            <input
              type="text"
              value={newRumdinNama}
              onChange={(e) => setNewRumdinNama(e.target.value)}
              placeholder="Nama Rumah Dinas"
              className="flex-1 rounded-lg border border-[#E5EAF1] bg-white px-2.5 py-1.5 text-xs text-slate-900 dark:border-[#1E3557] dark:bg-[#091830] dark:text-white"
            />
            <input
              type="text"
              value={newRumdinAlamat}
              onChange={(e) => setNewRumdinAlamat(e.target.value)}
              placeholder="Alamat Lengkap"
              className="flex-1 rounded-lg border border-[#E5EAF1] bg-white px-2.5 py-1.5 text-xs text-slate-900 dark:border-[#1E3557] dark:bg-[#091830] dark:text-white"
            />
            <button
              type="button"
              onClick={() => {
                if (!newRumdinNama) return;
                addMaster(
                  'rumahDinas',
                  'rumdinId',
                  {
                    rumdinId: `RMD-${Date.now()}`,
                    kodeRumah: newRumdinKode || `RD-${snapshot.rumahDinas.length + 1}`,
                    namaRumah: newRumdinNama,
                    alamat: newRumdinAlamat || 'Bandar Lampung',
                    tipe: 'Tipe C / 90 m²',
                    statusKondisi: 'Layak Huni',
                  },
                  'Rumah Dinas',
                );
                setNewRumdinKode('');
                setNewRumdinNama('');
                setNewRumdinAlamat('');
              }}
              className="rounded-lg bg-pintu-primary px-3.5 py-1.5 text-xs font-semibold text-pintu-on-primary hover:bg-pintu-secondary"
            >
              Tambah Rumah Dinas
            </button>
          </div>
        </div>
      )}

      {/* 6. Kategori Agenda */}
      {pengaturanSubmenu === 'kategori-agenda' && (
        <div className="space-y-4 rounded-xl border border-[#E5EAF1] bg-white p-5 dark:border-[#1E3557] dark:bg-[#0C1E3A]">
          <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">Perekaman Kategori Kegiatan / Agenda</h2>
          <div className="space-y-2 text-xs">
            {snapshot.kategoriKegiatan.map((k) => (
              <div key={k.kategoriId} className="flex items-center justify-between rounded-lg border border-[#E5EAF1] p-3 dark:border-[#1E3557]">
                <span className="flex items-center gap-2 font-medium text-slate-900 dark:text-white">
                  <span className="h-3 w-3 rounded-sm" style={{ backgroundColor: k.kodeWarna }} />
                  {k.namaKategori}
                </span>
                <button
                  type="button"
                  onClick={() => deleteMaster('kategoriKegiatan', 'kategoriId', k.kategoriId, 'Kategori')}
                  className="text-rose-600 hover:underline dark:text-rose-400"
                >
                  Hapus
                </button>
              </div>
            ))}
          </div>
          <div className="flex flex-wrap gap-2 pt-2">
            <input
              type="color"
              value={newKatWarna}
              onChange={(e) => setNewKatWarna(e.target.value)}
              className="h-9 w-12 rounded border border-[#E5EAF1] bg-white dark:border-[#1E3557] dark:bg-[#091830]"
            />
            <input
              type="text"
              value={newKatNama}
              onChange={(e) => setNewKatNama(e.target.value)}
              placeholder="Nama Kategori Kegiatan Baru"
              className="flex-1 rounded-lg border border-[#E5EAF1] bg-white px-3 py-1.5 text-xs text-slate-900 dark:border-[#1E3557] dark:bg-[#091830] dark:text-white"
            />
            <button
              type="button"
              onClick={() => {
                if (!newKatNama) return;
                addMaster(
                  'kategoriKegiatan',
                  'kategoriId',
                  { kategoriId: `KAT-${Date.now()}`, namaKategori: newKatNama, kodeWarna: newKatWarna, deskripsi: '' },
                  'Kategori',
                );
                setNewKatNama('');
              }}
              className="rounded-lg bg-pintu-primary px-4 py-1.5 text-xs font-semibold text-pintu-on-primary hover:bg-pintu-secondary"
            >
              Simpan Kategori
            </button>
          </div>
        </div>
      )}

      {/* 7. Daftar Ruangan */}
      {pengaturanSubmenu === 'daftar-ruangan' && (
        <div className="space-y-4 rounded-xl border border-[#E5EAF1] bg-white p-5 dark:border-[#1E3557] dark:bg-[#0C1E3A]">
          <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">Perekaman Daftar Ruangan Rapat</h2>
          <div className="space-y-2 text-xs">
            {snapshot.ruangan.map((r) => (
              <div key={r.ruanganId} className="flex items-center justify-between rounded-lg border border-[#E5EAF1] p-3 dark:border-[#1E3557]">
                <span>
                  <strong>{r.namaRuangan}</strong> · Kapasitas {r.kapasitas} orang · {r.lokasi}
                </span>
                <button
                  type="button"
                  onClick={() => deleteMaster('ruangan', 'ruanganId', r.ruanganId, 'Ruangan')}
                  className="text-rose-600 hover:underline dark:text-rose-400"
                >
                  Hapus
                </button>
              </div>
            ))}
          </div>
          <div className="flex flex-wrap gap-2 pt-2">
            <input
              type="text"
              value={newRoomNama}
              onChange={(e) => setNewRoomNama(e.target.value)}
              placeholder="Nama Ruangan"
              className="flex-1 rounded-lg border border-[#E5EAF1] bg-white px-3 py-1.5 text-xs text-slate-900 dark:border-[#1E3557] dark:bg-[#091830] dark:text-white"
            />
            <input
              type="number"
              value={newRoomKap}
              onChange={(e) => setNewRoomKap(Number(e.target.value))}
              className="font-mono-tabular w-24 rounded-lg border border-[#E5EAF1] bg-white px-2.5 py-1.5 text-xs text-slate-900 dark:border-[#1E3557] dark:bg-[#091830] dark:text-white"
            />
            <input
              type="text"
              value={newRoomLokasi}
              onChange={(e) => setNewRoomLokasi(e.target.value)}
              placeholder="Lokasi Lantai / Gedung"
              className="flex-1 rounded-lg border border-[#E5EAF1] bg-white px-3 py-1.5 text-xs text-slate-900 dark:border-[#1E3557] dark:bg-[#091830] dark:text-white"
            />
            <button
              type="button"
              onClick={() => {
                if (!newRoomNama) return;
                addMaster(
                  'ruangan',
                  'ruanganId',
                  {
                    ruanganId: `RNG-${Date.now()}`,
                    namaRuangan: newRoomNama,
                    kapasitas: newRoomKap,
                    lokasi: newRoomLokasi || 'Gedung Utama',
                    isVirtualDefault: false,
                  },
                  'Ruangan',
                );
                setNewRoomNama('');
                setNewRoomLokasi('');
              }}
              className="rounded-lg bg-pintu-primary px-4 py-1.5 text-xs font-semibold text-pintu-on-primary hover:bg-pintu-secondary"
            >
              Simpan Ruangan
            </button>
          </div>
        </div>
      )}

      {/* 8. Nomor WA TURT/Approver, Pejabat Penandatangan & Struktur Organisasi */}
      {pengaturanSubmenu === 'wa-organisasi' && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            <div className="space-y-4 rounded-xl border border-[#E5EAF1] bg-white p-5 dark:border-[#1E3557] dark:bg-[#0C1E3A]">
              <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
                Nomor WhatsApp Pelaksana TURT / Approver
              </h2>
              <div className="space-y-2 text-xs">
                {snapshot.config.waContacts.map((w) => (
                  <div key={w.id} className="flex items-center justify-between rounded-lg border border-[#E5EAF1] p-2.5 dark:border-[#1E3557]">
                    <div>
                      <p className="font-semibold text-slate-900 dark:text-white">{w.nama} ({w.peran})</p>
                      <p className="font-mono-tabular text-slate-500 dark:text-slate-400">{w.noWa} · {w.jabatan}</p>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        const next = snapshot.config.waContacts.filter((x) => x.id !== w.id);
                        performAction('updateConfig', { waContacts: next })
                          .then(() => notify('success', 'Kontak WA dihapus.'))
                          .catch((err) => notify('error', err instanceof Error ? err.message : 'Gagal menghapus kontak WA.'));
                      }}
                      className="text-rose-600 hover:underline dark:text-rose-400"
                    >
                      Hapus
                    </button>
                  </div>
                ))}
              </div>
              <div className="grid grid-cols-2 gap-2 pt-2">
                <input
                  type="text"
                  value={newWaNama}
                  onChange={(e) => setNewWaNama(e.target.value)}
                  placeholder="Nama Petugas"
                  className="rounded-lg border border-[#E5EAF1] bg-white px-2.5 py-1.5 text-xs text-slate-900 dark:border-[#1E3557] dark:bg-[#091830] dark:text-white"
                />
                <input
                  type="text"
                  value={newWaNo}
                  onChange={(e) => setNewWaNo(e.target.value)}
                  placeholder="No WA (628xxx)"
                  className="font-mono-tabular rounded-lg border border-[#E5EAF1] bg-white px-2.5 py-1.5 text-xs text-slate-900 dark:border-[#1E3557] dark:bg-[#091830] dark:text-white"
                />
                <input
                  type="text"
                  value={newWaJabatan}
                  onChange={(e) => setNewWaJabatan(e.target.value)}
                  placeholder="Jabatan"
                  className="rounded-lg border border-[#E5EAF1] bg-white px-2.5 py-1.5 text-xs text-slate-900 dark:border-[#1E3557] dark:bg-[#091830] dark:text-white"
                />
                <select
                  value={newWaPeran}
                  onChange={(e) => setNewWaPeran(e.target.value as typeof newWaPeran)}
                  className="rounded-lg border border-[#E5EAF1] bg-white px-2.5 py-1.5 text-xs text-slate-900 dark:border-[#1E3557] dark:bg-[#091830] dark:text-white"
                >
                  <option value="Pelaksana TURT">Pelaksana TURT</option>
                  <option value="Approver">Approver</option>
                </select>
              </div>
              <button
                type="button"
                onClick={() => {
                  if (!newWaNama || !newWaNo) return;
                  const next = [
                    ...snapshot.config.waContacts,
                    { id: `wa-${Date.now()}`, nama: newWaNama, jabatan: newWaJabatan, peran: newWaPeran, noWa: newWaNo },
                  ];
                  performAction('updateConfig', { waContacts: next })
                    .then(() => {
                      setNewWaNama('');
                      setNewWaNo('');
                      setNewWaJabatan('');
                      notify('success', 'Kontak WA TURT/Approver ditambahkan.');
                    })
                    .catch((err) => notify('error', err instanceof Error ? err.message : 'Gagal menyimpan kontak WA.'));
                }}
                className="rounded-lg bg-pintu-primary px-4 py-2 text-xs font-semibold text-pintu-on-primary hover:bg-pintu-secondary"
              >
                Simpan Kontak WA
              </button>
            </div>

            <div className="space-y-4 rounded-xl border border-[#E5EAF1] bg-white p-5 dark:border-[#1E3557] dark:bg-[#0C1E3A]">
              <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
                Pejabat Penandatangan Laporan PDF
              </h2>
              <div className="space-y-2.5 text-xs">
                <input
                  type="text"
                  value={signerJabatan}
                  onChange={(e) => setSignerJabatan(e.target.value)}
                  placeholder="Jabatan Penandatangan"
                  className="w-full rounded-lg border border-[#E5EAF1] bg-white px-3 py-2 text-slate-900 dark:border-[#1E3557] dark:bg-[#091830] dark:text-white"
                />
                <input
                  type="text"
                  value={signerNama}
                  onChange={(e) => setSignerNama(e.target.value)}
                  placeholder="Nama Pejabat"
                  className="w-full rounded-lg border border-[#E5EAF1] bg-white px-3 py-2 text-slate-900 dark:border-[#1E3557] dark:bg-[#091830] dark:text-white"
                />
                <input
                  type="text"
                  value={signerNip}
                  onChange={(e) => setSignerNip(e.target.value)}
                  placeholder="NIP Pejabat"
                  className="font-mono-tabular w-full rounded-lg border border-[#E5EAF1] bg-white px-3 py-2 text-slate-900 dark:border-[#1E3557] dark:bg-[#091830] dark:text-white"
                />
                <button
                  type="button"
                  onClick={() =>
                    performAction('updateConfig', {
                      pejabatPenandatanganNama: signerNama,
                      pejabatPenandatanganNip: signerNip,
                      pejabatPenandatanganJabatan: signerJabatan,
                    })
                      .then(() => notify('success', 'Pejabat penandatangan laporan diperbarui.'))
                      .catch((err) => notify('error', err instanceof Error ? err.message : 'Gagal memperbarui penandatangan.'))
                  }
                  className="rounded-lg bg-pintu-primary px-4 py-2 text-xs font-semibold text-pintu-on-primary hover:bg-pintu-secondary"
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
                        {u.namaPimpinan}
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
                    <span className="text-[11px] font-normal text-slate-400"> / {item.total}</span>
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
                  <span className={checkedTests[idx] ? 'line-through text-slate-400' : 'text-slate-700 dark:text-slate-200'}>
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
                placeholder="nama@kemenkeu.go.id"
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
            <input
              type="password"
              required={!editingUser}
              minLength={editingUser ? undefined : 6}
              value={userPassword}
              onChange={(e) => setUserPassword(e.target.value)}
              placeholder={editingUser ? 'Isi minimal 6 karakter untuk reset password' : 'Minimal 6 karakter'}
              className="w-full rounded-lg border border-[#E5EAF1] px-3 py-2 text-xs dark:border-[#1E3557] dark:bg-[#091830]"
            />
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

            <div>
              <label className="mb-1 block font-medium text-slate-700 dark:text-slate-300">
                Nama Pimpinan Aktif <span className="text-rose-500">*</span>
              </label>
              <input
                type="text"
                required
                value={unitNamaPimpinan}
                onChange={(e) => setUnitNamaPimpinan(e.target.value)}
                placeholder="Nama lengkap & gelar pimpinan"
                className="w-full rounded-lg border border-[#E5EAF1] px-3 py-2 text-xs dark:border-[#1E3557] dark:bg-[#091830]"
              />
            </div>

            <div>
              <label className="mb-1 block font-medium text-slate-700 dark:text-slate-300">NIP Pimpinan</label>
              <input
                type="text"
                value={unitNipPimpinan}
                onChange={(e) => setUnitNipPimpinan(e.target.value)}
                placeholder="18 digit NIP"
                className="font-mono-tabular w-full rounded-lg border border-[#E5EAF1] px-3 py-2 text-xs dark:border-[#1E3557] dark:bg-[#091830]"
              />
            </div>

            <div className="sm:col-span-2">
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
    </div>
  );
};

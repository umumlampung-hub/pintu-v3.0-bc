import React, { useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  Trash2,
  Upload,
  UserPlus,
  Users,
} from 'lucide-react';
import { usePintu } from '../context/PintuContext';
import type { PegawaiRecord, UserRole } from '../types/pintu';
import { formatTanggalIndo } from '../utils/formatters';
import {
  downloadPegawaiTemplateWorkbook,
  exportPegawaiWorkbook,
  parsePegawaiSpreadsheet,
  type ParsedPegawaiRow,
} from '../utils/pegawaiParser';
import {
  buildUserByNipMap,
  computePegawaiToUserSyncPreview,
  computePegawaiUserLinkStatus,
  isNonAsnUser,
  resolveUnitIdForPegawai,
  suggestUsernameFromNama,
} from '../utils/pegawaiUserLink';
import { ALL_ROLES, hasRole } from '../utils/rbac';
import { ModalShell, PaginationControls } from './CommonUI';
import { PegawaiSyncPreviewModal } from './PegawaiSyncPreviewModal';

interface ManualPegawaiDraft {
  draftId: string;
  nama: string;
  nip: string;
  tanggalLahir: string;
  pangkatGol: string;
  unitId: string;
  unitKerjaCustom: string;
  pendidikanTerakhir: string;
  eselon: string;
  jabatan: string;
}

const PANGKAT_GOL_OPTIONS = [
  'Juru Muda (I/a)',
  'Juru Muda Tk. I (I/b)',
  'Juru (I/c)',
  'Juru Tk. I (I/d)',
  'Pengatur Muda (II/a)',
  'Pengatur Muda Tk. I (II/b)',
  'Pengatur (II/c)',
  'Pengatur Tk. I (II/d)',
  'Penata Muda (III/a)',
  'Penata Muda Tk. I (III/b)',
  'Penata (III/c)',
  'Penata Tk. I (III/d)',
  'Pembina (IV/a)',
  'Pembina Tk. I (IV/b)',
  'Pembina Utama Muda (IV/c)',
  'Pembina Utama Madya (IV/d)',
  'Pembina Utama (IV/e)',
  'PPPK / Non-PNS',
];

const PENDIDIKAN_OPTIONS = ['SMA / SMK', 'D-I', 'D-III', 'D-IV / S1', 'S1 Akuntansi', 'S1 Ekonomi', 'S1 Hukum', 'S1 Manajemen', 'S2', 'S3'];

const ESELON_OPTIONS = ['Eselon II', 'Eselon III', 'Eselon IV', 'JFT / Fungsional', 'Non-Eselon', 'Eselon I'];

function getEselonRank(rawEselon?: string): number {
  const val = String(rawEselon || '')
    .trim()
    .toLowerCase()
    .replace(/\s+/g, ' ');

  if (!val || val === '-' || val.includes('non-eselon') || val.includes('non eselon') || val.includes('noneselon') || val.includes('pelaksana')) {
    return 5;
  }
  if (val.includes('jft') || val.includes('fungsional') || /^jf(\b|[\s/-])/.test(val)) {
    return 4;
  }
  if (/\beselon\s*(iv|4)\b/.test(val) || /^iv([./\s-]?[ab])?$/.test(val) || val.includes('eselon iv') || val.includes('eselon 4')) {
    return 3;
  }
  if (/\beselon\s*(iii|3)\b/.test(val) || /^iii([./\s-]?[ab])?$/.test(val) || val.includes('eselon iii') || val.includes('eselon 3')) {
    return 2;
  }
  if (/\beselon\s*(ii|2)\b/.test(val) || /^ii([./\s-]?[ab])?$/.test(val) || val.includes('eselon ii') || val.includes('eselon 2')) {
    return 1;
  }
  if (/\beselon\s*(i|1)\b/.test(val) || /^i([./\s-]?[ab])?$/.test(val) || val.includes('eselon i') || val.includes('eselon 1')) {
    return 0;
  }
  return 6;
}

function createEmptyDraft(defaultUnitId: string): ManualPegawaiDraft {
  return {
    draftId: `DRF-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    nama: '',
    nip: '',
    tanggalLahir: '',
    pangkatGol: '',
    unitId: defaultUnitId,
    unitKerjaCustom: '',
    pendidikanTerakhir: '',
    eselon: 'Non-Eselon',
    jabatan: '',
  };
}

export const PegawaiManagerSection: React.FC = () => {
  const { snapshot, currentUser, performAction, notify } = usePintu();
  const canManageSdm = hasRole(currentUser, 'Admin', 'Pelaksana SDM dan Kinerja');
  const isAdmin = hasRole(currentUser, 'Admin');
  const defaultUnitId = snapshot.unitKerja[1]?.unitId || snapshot.unitKerja[0]?.unitId || '';

  const [inputMode, setInputMode] = useState<'excel' | 'manual'>('excel');

  // Excel upload states
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [selectedFileName, setSelectedFileName] = useState('');
  const [parseWarnings, setParseWarnings] = useState<string[]>([]);
  const [parsedRows, setParsedRows] = useState<ParsedPegawaiRow[]>([]);
  const [parsing, setParsing] = useState(false);
  const [isDragActive, setIsDragActive] = useState(false);

  // Manual form (< 5 data: 1..4 rows)
  const [manualRows, setManualRows] = useState<ManualPegawaiDraft[]>(() => [createEmptyDraft(defaultUnitId)]);

  // Table & filter states
  const [searchTerm, setSearchTerm] = useState('');
  const [unitFilter, setUnitFilter] = useState('ALL');
  const [accountFilter, setAccountFilter] = useState<'ALL' | 'has-account' | 'needs-sync' | 'no-account'>('ALL');
  const [page, setPage] = useState(1);
  const [saving, setSaving] = useState(false);

  // Sync & Admin-only Create Account states
  const [syncModalOpen, setSyncModalOpen] = useState(false);
  const [syncingUsers, setSyncingUsers] = useState(false);
  const [createAccountPegawai, setCreateAccountPegawai] = useState<PegawaiRecord | null>(null);
  const [accUsername, setAccUsername] = useState('');
  const [accEmail, setAccEmail] = useState('');
  const [accNoWa, setAccNoWa] = useState('');
  const [accPassword, setAccPassword] = useState('');
  const [accRoles, setAccRoles] = useState<UserRole[]>(['Pegawai']);
  const [accSubmitting, setAccSubmitting] = useState(false);

  // Edit modal states
  const [editingPegawai, setEditingPegawai] = useState<PegawaiRecord | null>(null);
  const [editForm, setEditForm] = useState({
    nama: '',
    nip: '',
    tanggalLahir: '',
    pangkatGol: '',
    unitId: '',
    unitKerja: '',
    pendidikanTerakhir: '',
    eselon: 'Non-Eselon',
    jabatan: '',
  });

  const pegawaiList = useMemo(() => snapshot.dataPegawai || [], [snapshot.dataPegawai]);

  const userByNip = useMemo(() => buildUserByNipMap(snapshot.users), [snapshot.users]);

  const nonAsnUserCount = useMemo(
    () => snapshot.users.filter((u) => isNonAsnUser(u)).length,
    [snapshot.users],
  );

  const syncPreviewItems = useMemo(
    () => computePegawaiToUserSyncPreview(pegawaiList, snapshot.users, snapshot.unitKerja),
    [pegawaiList, snapshot.users, snapshot.unitKerja],
  );

  const accountCounts = useMemo(() => {
    let linked = 0;
    let needsSync = 0;
    let noAccount = 0;
    for (const p of pegawaiList) {
      const info = computePegawaiUserLinkStatus(p, userByNip, snapshot.unitKerja);
      if (info.status === 'linked') linked += 1;
      else if (info.status === 'needs-sync') needsSync += 1;
      else noAccount += 1;
    }
    return { linked, needsSync, noAccount };
  }, [pegawaiList, userByNip, snapshot.unitKerja]);

  const existingNipSet = useMemo(
    () => new Set(pegawaiList.map((p) => String(p.nip || '').trim())),
    [pegawaiList],
  );

  const validParsedRows = useMemo(() => parsedRows.filter((r) => r.isValid), [parsedRows]);

  const filteredPegawai = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return [...pegawaiList]
      .sort((a, b) => {
        const rankDiff = getEselonRank(a.eselon) - getEselonRank(b.eselon);
        if (rankDiff !== 0) return rankDiff;
        return a.nama.localeCompare(b.nama, 'id');
      })
      .filter((p) => {
        if (unitFilter !== 'ALL' && p.unitId !== unitFilter && p.unitKerja !== unitFilter) {
          return false;
        }
        if (accountFilter !== 'ALL') {
          const link = computePegawaiUserLinkStatus(p, userByNip, snapshot.unitKerja);
          if (accountFilter === 'has-account' && link.status === 'no-account') return false;
          if (accountFilter === 'needs-sync' && link.status !== 'needs-sync') return false;
          if (accountFilter === 'no-account' && link.status !== 'no-account') return false;
        }
        if (!q) return true;
        return (
          p.nama.toLowerCase().includes(q) ||
          p.nip.toLowerCase().includes(q) ||
          p.jabatan.toLowerCase().includes(q) ||
          p.pangkatGol.toLowerCase().includes(q) ||
          p.unitKerja.toLowerCase().includes(q) ||
          p.pendidikanTerakhir.toLowerCase().includes(q) ||
          p.eselon.toLowerCase().includes(q)
        );
      });
  }, [pegawaiList, searchTerm, unitFilter, accountFilter, userByNip, snapshot.unitKerja]);

  const pageSize = 10;
  const totalPages = Math.max(1, Math.ceil(filteredPegawai.length / pageSize));
  const safePage = Math.min(page, totalPages);
  const pagedPegawai = useMemo(
    () => filteredPegawai.slice((safePage - 1) * pageSize, safePage * pageSize),
    [filteredPegawai, safePage],
  );

  const stats = useMemo(() => {
    const unitCount = new Set(pegawaiList.map((p) => p.unitKerja).filter(Boolean)).size;
    const strukturalCount = pegawaiList.filter((p) =>
      /^eselon\s+[ivx1-4]/i.test(String(p.eselon || '').trim()),
    ).length;
    return {
      total: pegawaiList.length,
      unitCount,
      strukturalCount,
    };
  }, [pegawaiList]);

  const handleExcelFile = async (file: File | undefined) => {
    if (!file) return;
    setParsing(true);
    setSelectedFileName(file.name);
    setParseWarnings([]);
    try {
      const result = await parsePegawaiSpreadsheet(file, snapshot.unitKerja);
      setParsedRows(result.rows);
      setParseWarnings(result.warnings);
      const validCount = result.rows.filter((r) => r.isValid).length;
      notify(
        'info',
        `File "${file.name}" terbaca: ${validCount} dari ${result.rows.length} baris siap disimpan.`,
      );
    } catch (err) {
      setParsedRows([]);
      notify('error', err instanceof Error ? err.message : 'Gagal membaca file Excel data pegawai.');
    } finally {
      setParsing(false);
    }
  };

  const handleSaveParsedExcel = async () => {
    if (!canManageSdm) return;
    if (validParsedRows.length === 0) {
      notify('error', 'Tidak ada baris data pegawai valid yang dapat disimpan.');
      return;
    }
    setSaving(true);
    try {
      const res = await performAction<{ insertedCount?: number; updatedCount?: number }>('savePegawaiBatch', {
        items: validParsedRows.map((r) => ({
          nama: r.nama,
          nip: r.nip,
          tanggalLahir: r.tanggalLahir,
          pangkatGol: r.pangkatGol,
          unitId: r.unitId,
          unitKerja: r.unitKerja,
          pendidikanTerakhir: r.pendidikanTerakhir,
          eselon: r.eselon,
          jabatan: r.jabatan,
        })),
      });
      const ins = res?.insertedCount ?? validParsedRows.length;
      const upd = res?.updatedCount ?? 0;
      notify(
        'success',
        `Data pegawai tersimpan: ${ins} pegawai baru${upd > 0 ? `, ${upd} data diperbarui` : ''}.`,
      );
      setParsedRows([]);
      setSelectedFileName('');
      setParseWarnings([]);
      if (fileInputRef.current) fileInputRef.current.value = '';
      setPage(1);
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Gagal menyimpan data pegawai dari Excel.');
    } finally {
      setSaving(false);
    }
  };

  const updateManualRow = (draftId: string, patch: Partial<ManualPegawaiDraft>) => {
    setManualRows((prev) => prev.map((r) => (r.draftId === draftId ? { ...r, ...patch } : r)));
  };

  const handleAddManualRow = () => {
    if (manualRows.length >= 4) {
      notify('info', 'Form manual maksimal 4 pegawai sekaligus. Untuk 5 pegawai atau lebih, gunakan Unggah File Excel.');
      return;
    }
    setManualRows((prev) => [...prev, createEmptyDraft(defaultUnitId)]);
  };

  const handleRemoveManualRow = (draftId: string) => {
    if (manualRows.length <= 1) return;
    setManualRows((prev) => prev.filter((r) => r.draftId !== draftId));
  };

  const handleSubmitManual = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canManageSdm) return;

    const prepared = manualRows.map((row) => {
      const matchedUnit = snapshot.unitKerja.find((u) => u.unitId === row.unitId);
      const unitKerja =
        row.unitId === '__CUSTOM__'
          ? row.unitKerjaCustom.trim()
          : matchedUnit?.namaUnit || row.unitKerjaCustom.trim();
      return {
        nama: row.nama.trim(),
        nip: row.nip.trim().replace(/[\s.-]/g, ''),
        tanggalLahir: row.tanggalLahir,
        pangkatGol: row.pangkatGol.trim(),
        unitId: row.unitId === '__CUSTOM__' ? '' : row.unitId,
        unitKerja,
        pendidikanTerakhir: row.pendidikanTerakhir.trim(),
        eselon: row.eselon.trim() || 'Non-Eselon',
        jabatan: row.jabatan.trim(),
      };
    });

    const invalidIdx = prepared.findIndex((p) => !p.nama || !p.nip || !p.unitKerja || !p.jabatan);
    if (invalidIdx !== -1) {
      notify('error', `Baris #${invalidIdx + 1}: Nama, NIP, Unit Kerja, dan Jabatan wajib diisi.`);
      return;
    }

    setSaving(true);
    try {
      const res = await performAction<{ insertedCount?: number; updatedCount?: number }>('savePegawaiBatch', {
        items: prepared,
      });
      const ins = res?.insertedCount ?? prepared.length;
      const upd = res?.updatedCount ?? 0;
      notify(
        'success',
        `Berhasil merekam ${ins} pegawai baru${upd > 0 ? ` dan memperbarui ${upd} pegawai` : ''}.`,
      );
      setManualRows([createEmptyDraft(defaultUnitId)]);
      setPage(1);
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Gagal menyimpan data pegawai.');
    } finally {
      setSaving(false);
    }
  };

  const openEditModal = (p: PegawaiRecord) => {
    setEditingPegawai(p);
    setEditForm({
      nama: p.nama,
      nip: p.nip,
      tanggalLahir: p.tanggalLahir || '',
      pangkatGol: p.pangkatGol || '',
      unitId: p.unitId || '',
      unitKerja: p.unitKerja || '',
      pendidikanTerakhir: p.pendidikanTerakhir || '',
      eselon: p.eselon || 'Non-Eselon',
      jabatan: p.jabatan || '',
    });
  };

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingPegawai) return;
    setSaving(true);
    try {
      const matchedUnit = snapshot.unitKerja.find((u) => u.unitId === editForm.unitId);
      await performAction('updatePegawai', {
        pegawaiId: editingPegawai.pegawaiId,
        updates: {
          nama: editForm.nama.trim(),
          nip: editForm.nip.trim(),
          tanggalLahir: editForm.tanggalLahir,
          pangkatGol: editForm.pangkatGol.trim(),
          unitId: editForm.unitId === '__CUSTOM__' ? '' : editForm.unitId,
          unitKerja:
            editForm.unitId === '__CUSTOM__'
              ? editForm.unitKerja.trim()
              : matchedUnit?.namaUnit || editForm.unitKerja.trim(),
          pendidikanTerakhir: editForm.pendidikanTerakhir.trim(),
          eselon: editForm.eselon.trim() || 'Non-Eselon',
          jabatan: editForm.jabatan.trim(),
        },
      });
      notify('success', `Data pegawai ${editForm.nama} diperbarui.`);
      setEditingPegawai(null);
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Gagal memperbarui data pegawai.');
    } finally {
      setSaving(false);
    }
  };

  const handleDeletePegawai = async (p: PegawaiRecord) => {
    if (!canManageSdm) return;
    try {
      await performAction('deletePegawai', { pegawaiId: p.pegawaiId });
      notify('success', `Data pegawai ${p.nama} dihapus.`);
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Gagal menghapus data pegawai.');
    }
  };

  const handleConfirmSyncUsers = async () => {
    if (!isAdmin) return;
    setSyncingUsers(true);
    try {
      const res = (await performAction('syncUsersFromPegawai', {})) as {
        syncedCount?: number;
        skippedNonAsnCount?: number;
      } | null;
      const synced = res?.syncedCount ?? 0;
      const skippedNonAsn = res?.skippedNonAsnCount ?? 0;
      notify(
        'success',
        synced > 0
          ? `Berhasil menyinkronkan ${synced} akun ASN dari Data Pegawai${skippedNonAsn > 0 ? ` (${skippedNonAsn} Non-ASN dilewati)` : ''}.`
          : 'Semua akun ASN sudah selaras dengan Data Pegawai.',
      );
      setSyncModalOpen(false);
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Gagal menyinkronkan profil user.');
    } finally {
      setSyncingUsers(false);
    }
  };

  const openCreateAccountModal = (p: PegawaiRecord) => {
    if (!isAdmin) return;
    setCreateAccountPegawai(p);
    setAccUsername(suggestUsernameFromNama(p.nama));
    setAccEmail('');
    setAccNoWa('');
    setAccPassword('');
    setAccRoles(['Pegawai']);
  };

  const handleToggleAccRole = (role: UserRole) => {
    setAccRoles((prev) => (prev.includes(role) ? prev.filter((r) => r !== role) : [...prev, role]));
  };

  const handleSubmitCreateAccount = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isAdmin || !createAccountPegawai) return;
    if (!accUsername.trim() || !accEmail.trim()) {
      notify('error', 'Username dan email dinas wajib diisi.');
      return;
    }
    if (accPassword.length < 6) {
      notify('error', 'Kata sandi awal minimal 6 karakter.');
      return;
    }
    if (accRoles.length === 0) {
      notify('error', 'Pilih minimal 1 peran untuk akun pengguna.');
      return;
    }
    setAccSubmitting(true);
    try {
      const resolvedUnitId =
        resolveUnitIdForPegawai(createAccountPegawai, snapshot.unitKerja) ||
        snapshot.unitKerja[0]?.unitId ||
        'UNIT-UMUM';
      await performAction('manageUser', {
        mode: 'create',
        nama: createAccountPegawai.nama.trim(),
        username: accUsername.trim().toLowerCase(),
        email: accEmail.trim().toLowerCase(),
        nip: createAccountPegawai.nip.trim(),
        jenisKepegawaian: 'ASN',
        jabatan: createAccountPegawai.jabatan.trim() || 'Pegawai',
        unitId: resolvedUnitId,
        noWa: accNoWa.trim() || undefined,
        statusAkun: 'Aktif',
        roles: accRoles,
        password: accPassword,
      });
      notify('success', `Akun PINTU untuk ${createAccountPegawai.nama} berhasil dibuat dan terhubung.`);
      setCreateAccountPegawai(null);
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Gagal membuat akun pengguna.');
    } finally {
      setAccSubmitting(false);
    }
  };

  return (
    <div className="min-w-0 space-y-4 sm:space-y-5">
      {/* KPI Strip */}
      <div className="grid min-w-0 grid-cols-3 gap-2 sm:gap-3">
        <div className="min-w-0 rounded-xl border border-[#E5EAF1] bg-white p-3 sm:p-4 dark:border-[#1E3557] dark:bg-[#0C1E3A]">
          <p className="truncate text-[10px] font-semibold tracking-wide text-slate-500 uppercase sm:text-[11px] dark:text-slate-400">
            Total Pegawai
          </p>
          <p className="font-mono-tabular mt-1 text-xl font-bold text-slate-900 sm:text-2xl dark:text-white">
            {stats.total}
          </p>
        </div>
        <div className="min-w-0 rounded-xl border border-[#E5EAF1] bg-white p-3 sm:p-4 dark:border-[#1E3557] dark:bg-[#0C1E3A]">
          <p className="truncate text-[10px] font-semibold tracking-wide text-slate-500 uppercase sm:text-[11px] dark:text-slate-400">
            Unit Kerja
          </p>
          <p className="font-mono-tabular mt-1 text-xl font-bold text-pintu-ink sm:text-2xl dark:text-pintu-accent-dark">
            {stats.unitCount}
          </p>
        </div>
        <div className="min-w-0 rounded-xl border border-[#E5EAF1] bg-white p-3 sm:p-4 dark:border-[#1E3557] dark:bg-[#0C1E3A]">
          <p className="truncate text-[10px] font-semibold tracking-wide text-slate-500 uppercase sm:text-[11px] dark:text-slate-400">
            Struktural
          </p>
          <p className="font-mono-tabular mt-1 text-xl font-bold text-emerald-700 sm:text-2xl dark:text-emerald-400">
            {stats.strukturalCount}
          </p>
        </div>
      </div>

      {/* Mode Switcher: Unggah Excel vs Form Input (< 5 pegawai) */}
      {canManageSdm && (
        <div className="min-w-0 overflow-hidden rounded-xl border border-[#E5EAF1] bg-white p-4 sm:p-5 dark:border-[#1E3557] dark:bg-[#0C1E3A]">
          <div className="mb-4 flex min-w-0 flex-col gap-3 border-b border-[#E5EAF1] pb-4 lg:flex-row lg:items-center lg:justify-between dark:border-[#1E3557]">
            <div className="min-w-0 flex-1">
              <h2 className="font-display text-base font-bold text-slate-900 dark:text-white">
                Metode Perekaman Data Pegawai
              </h2>
              <p className="mt-0.5 text-xs leading-relaxed text-slate-500 dark:text-slate-400">
                Unggah file Excel untuk perekaman massal (≥ 5 pegawai), atau gunakan form pengisian langsung untuk kurang dari 5 pegawai.
              </p>
            </div>
            <div className="grid w-full min-w-0 grid-cols-2 gap-1.5 rounded-lg bg-[#F3F5F9] p-1 lg:w-auto lg:shrink-0 dark:bg-[#091830]">
              <button
                type="button"
                onClick={() => setInputMode('excel')}
                className={`inline-flex min-h-[42px] min-w-0 items-center justify-center gap-1.5 rounded-md px-2.5 py-2 text-xs font-semibold transition sm:min-h-[38px] sm:px-3.5 ${
                  inputMode === 'excel'
                    ? 'bg-pintu-primary text-pintu-on-primary'
                    : 'text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white'
                }`}
              >
                <FileSpreadsheet className="h-3.5 w-3.5 shrink-0" />
                <span className="truncate">Unggah Excel</span>
              </button>
              <button
                type="button"
                onClick={() => setInputMode('manual')}
                className={`inline-flex min-h-[42px] min-w-0 items-center justify-center gap-1.5 rounded-md px-2.5 py-2 text-xs font-semibold transition sm:min-h-[38px] sm:px-3.5 ${
                  inputMode === 'manual'
                    ? 'bg-pintu-primary text-pintu-on-primary'
                    : 'text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white'
                }`}
              >
                <UserPlus className="h-3.5 w-3.5 shrink-0" />
                <span className="truncate">Form Input (&lt; 5)</span>
              </button>
            </div>
          </div>

          {inputMode === 'excel' ? (
            <div className="min-w-0 space-y-4">
              <div
                onDragOver={(e) => {
                  e.preventDefault();
                  setIsDragActive(true);
                }}
                onDragLeave={() => setIsDragActive(false)}
                onDrop={(e) => {
                  e.preventDefault();
                  setIsDragActive(false);
                  const dropped = e.dataTransfer.files?.[0];
                  if (dropped) handleExcelFile(dropped);
                }}
                className={`flex w-full min-w-0 max-w-full flex-col gap-4 overflow-hidden rounded-xl border border-dashed p-4 transition sm:flex-row sm:items-center sm:justify-between sm:p-5 ${
                  isDragActive
                    ? 'border-pintu-primary bg-pintu-primary/5 dark:border-pintu-accent dark:bg-pintu-accent/10'
                    : 'border-slate-300 bg-[#F3F5F9]/75 dark:border-[#1E3557] dark:bg-[#091830]/75'
                }`}
              >
                <div className="flex min-w-0 flex-1 items-start gap-3">
                  <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-[#E5EAF1] bg-white text-pintu-ink dark:border-[#1E3557] dark:bg-[#0C1E3A] dark:text-pintu-accent-dark">
                    <FileSpreadsheet className="h-5 w-5" />
                  </div>
                  <div className="min-w-0 flex-1 space-y-1">
                    <p className="text-xs font-bold text-slate-900 sm:text-sm dark:text-white">
                      Pilih File Excel Data Pegawai (.xlsx, .xls, .csv)
                    </p>
                    <p className="text-[11px] leading-relaxed break-words text-slate-600 dark:text-slate-300">
                      Kolom: Nama, NIP, Tanggal Lahir, Pangkat/Gol, Unit Kerja, Pendidikan Terakhir, Eselon, Jabatan.
                      NIP yang sudah terdaftar otomatis diperbarui.
                    </p>
                    {selectedFileName && (
                      <p className="truncate pt-0.5 text-[11px] font-semibold text-pintu-ink dark:text-pintu-accent-dark">
                        File terpilih: {selectedFileName}
                      </p>
                    )}
                  </div>
                </div>

                <div className="grid w-full min-w-0 grid-cols-1 gap-2 sm:flex sm:w-auto sm:shrink-0 sm:items-center">
                  <label className="inline-flex min-h-[44px] w-full cursor-pointer items-center justify-center gap-2 rounded-lg bg-pintu-primary px-4 py-2 text-xs font-semibold whitespace-nowrap text-pintu-on-primary transition hover:bg-pintu-secondary sm:min-h-[38px] sm:w-auto">
                    <Upload className="h-4 w-4 shrink-0 text-pintu-accent" />
                    <span>{parsing ? 'Membaca File...' : 'Pilih File Excel'}</span>
                    <input
                      ref={fileInputRef}
                      type="file"
                      accept=".xlsx,.xls,.csv,.tsv"
                      onChange={(e) => handleExcelFile(e.target.files?.[0])}
                      className="sr-only"
                    />
                  </label>
                  <button
                    type="button"
                    onClick={downloadPegawaiTemplateWorkbook}
                    className="inline-flex min-h-[44px] w-full items-center justify-center gap-1.5 rounded-lg border border-[#E5EAF1] bg-white px-3.5 py-2 text-xs font-semibold whitespace-nowrap text-slate-700 transition hover:bg-slate-50 sm:min-h-[38px] sm:w-auto dark:border-[#1E3557] dark:bg-[#0C1E3A] dark:text-slate-200 dark:hover:bg-slate-800"
                  >
                    <Download className="h-3.5 w-3.5 shrink-0 text-pintu-ink dark:text-pintu-accent-dark" />
                    <span>Unduh Template .XLSX</span>
                  </button>
                </div>
              </div>

              {parseWarnings.length > 0 && (
                <div className="min-w-0 rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs break-words text-amber-800 dark:border-amber-800 dark:bg-amber-950/50 dark:text-amber-200">
                  {parseWarnings.map((w, i) => (
                    <p key={i}>{w}</p>
                  ))}
                </div>
              )}

              {parsedRows.length > 0 && (
                <div className="min-w-0 max-w-full space-y-3 overflow-hidden rounded-xl border border-[#E5EAF1] bg-white p-3.5 sm:p-4 dark:border-[#1E3557] dark:bg-[#091830]">
                  <div className="flex min-w-0 flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-xs font-bold text-slate-900 dark:text-white">
                        Pratinjau: {selectedFileName}
                      </p>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400">
                        {validParsedRows.length} baris valid dari total {parsedRows.length} baris terbaca
                      </p>
                    </div>
                    <div className="grid w-full grid-cols-2 gap-2 sm:flex sm:w-auto sm:shrink-0 sm:items-center">
                      <button
                        type="button"
                        onClick={() => {
                          setParsedRows([]);
                          setSelectedFileName('');
                          setParseWarnings([]);
                          if (fileInputRef.current) fileInputRef.current.value = '';
                        }}
                        className="min-h-[40px] rounded-lg border border-[#E5EAF1] px-3 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-50 sm:min-h-0 dark:border-[#1E3557] dark:text-slate-300 dark:hover:bg-slate-800"
                      >
                        Batal
                      </button>
                      <button
                        type="button"
                        disabled={saving || validParsedRows.length === 0}
                        onClick={handleSaveParsedExcel}
                        className="inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-lg bg-emerald-600 px-3.5 py-1.5 text-xs font-semibold whitespace-nowrap text-white hover:bg-emerald-700 disabled:opacity-50 sm:min-h-0"
                      >
                        <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
                        <span>{saving ? 'Menyimpan...' : `Simpan ${validParsedRows.length} Data`}</span>
                      </button>
                    </div>
                  </div>

                  <div className="max-h-80 w-full min-w-0 overflow-auto rounded-lg border border-[#E5EAF1] dark:border-[#1E3557]">
                    <table className="w-full text-left text-[11px]">
                      <thead className="sticky top-0 bg-[#F3F5F9] text-slate-600 dark:bg-[#0C1E3A] dark:text-slate-300">
                        <tr>
                          <th className="px-2.5 py-2 font-semibold">Baris</th>
                          <th className="px-2.5 py-2 font-semibold">Nama</th>
                          <th className="px-2.5 py-2 font-semibold">NIP</th>
                          <th className="px-2.5 py-2 font-semibold">Tgl Lahir</th>
                          <th className="px-2.5 py-2 font-semibold">Pangkat/Gol</th>
                          <th className="px-2.5 py-2 font-semibold">Unit Kerja</th>
                          <th className="px-2.5 py-2 font-semibold">Pendidikan</th>
                          <th className="px-2.5 py-2 font-semibold">Eselon</th>
                          <th className="px-2.5 py-2 font-semibold">Jabatan</th>
                          <th className="px-2.5 py-2 font-semibold">Status</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#E5EAF1] dark:divide-[#1E3557]">
                        {parsedRows.map((row) => {
                          const isUpdate = existingNipSet.has(row.nip);
                          return (
                            <tr key={row.rowNumber} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                              <td className="font-mono-tabular px-2.5 py-2 text-slate-500">{row.rowNumber}</td>
                              <td className="px-2.5 py-2 font-medium text-slate-900 dark:text-white">{row.nama || '-'}</td>
                              <td className="font-mono-tabular px-2.5 py-2 text-slate-700 dark:text-slate-200">{row.nip || '-'}</td>
                              <td className="font-mono-tabular px-2.5 py-2 whitespace-nowrap text-slate-600 dark:text-slate-300">
                                {row.tanggalLahir || '-'}
                              </td>
                              <td className="px-2.5 py-2 text-slate-700 dark:text-slate-200">{row.pangkatGol || '-'}</td>
                              <td className="px-2.5 py-2 text-slate-700 dark:text-slate-200">{row.unitKerja || '-'}</td>
                              <td className="px-2.5 py-2 text-slate-700 dark:text-slate-200">{row.pendidikanTerakhir || '-'}</td>
                              <td className="px-2.5 py-2 text-slate-700 dark:text-slate-200">{row.eselon || '-'}</td>
                              <td className="px-2.5 py-2 text-slate-700 dark:text-slate-200">{row.jabatan || '-'}</td>
                              <td className="px-2.5 py-2 whitespace-nowrap">
                                {row.isValid ? (
                                  <span className="inline-flex items-center gap-1 rounded bg-emerald-50 px-2 py-0.5 text-[10px] font-semibold text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300">
                                    <CheckCircle2 className="h-3 w-3" />
                                    {isUpdate ? 'Perbarui NIP' : 'Valid'}
                                  </span>
                                ) : (
                                  <span className="inline-flex items-center gap-1 rounded bg-rose-50 px-2 py-0.5 text-[10px] font-semibold text-rose-700 dark:bg-rose-950/60 dark:text-rose-300">
                                    <AlertCircle className="h-3 w-3" />
                                    {row.errors.join(', ')}
                                  </span>
                                )}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
            </div>
          ) : (
            <form onSubmit={handleSubmitManual} className="min-w-0 space-y-4">
              <div className="flex min-w-0 flex-col gap-2.5 rounded-lg bg-[#F3F5F9] px-3.5 py-2.5 text-xs text-slate-600 sm:flex-row sm:items-center sm:justify-between dark:bg-[#091830] dark:text-slate-300">
                <span className="min-w-0 leading-relaxed">
                  Form pengisian cepat untuk perekaman <strong>1 s.d. 4 data pegawai</strong>. Untuk 5 pegawai atau lebih, gunakan tab <strong>Unggah Excel</strong>.
                </span>
                <button
                  type="button"
                  onClick={handleAddManualRow}
                  disabled={manualRows.length >= 4}
                  className="inline-flex min-h-[38px] w-full shrink-0 items-center justify-center gap-1 rounded-md border border-pintu-primary px-3 py-1.5 text-[11px] font-semibold whitespace-nowrap text-pintu-ink hover:bg-white disabled:opacity-40 sm:min-h-0 sm:w-auto dark:border-pintu-accent dark:text-pintu-accent-dark dark:hover:bg-[#0C1E3A]"
                >
                  <Plus className="h-3.5 w-3.5" />
                  Tambah Baris ({manualRows.length}/4)
                </button>
              </div>

              <div className="min-w-0 space-y-4">
                {manualRows.map((row, idx) => (
                  <div
                    key={row.draftId}
                    className="min-w-0 rounded-xl border border-[#E5EAF1] bg-[#F8FAFC] p-3.5 sm:p-4 dark:border-[#1E3557] dark:bg-[#091830]"
                  >
                    <div className="mb-3 flex items-center justify-between border-b border-[#E5EAF1] pb-2 dark:border-[#1E3557]">
                      <span className="text-xs font-bold text-slate-800 dark:text-slate-100">
                        Data Pegawai #{idx + 1}
                      </span>
                      {manualRows.length > 1 && (
                        <button
                          type="button"
                          onClick={() => handleRemoveManualRow(row.draftId)}
                          className="inline-flex items-center gap-1 text-[11px] font-medium text-rose-600 hover:underline dark:text-rose-400"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                          Hapus Baris
                        </button>
                      )}
                    </div>

                    <div className="grid min-w-0 grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
                      <div className="min-w-0">
                        <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                          Nama *
                        </label>
                        <input
                          type="text"
                          required
                          value={row.nama}
                          onChange={(e) => updateManualRow(row.draftId, { nama: e.target.value })}
                          placeholder="Nama lengkap & gelar"
                          className="w-full min-w-0 max-w-full rounded-lg border border-[#E5EAF1] bg-white px-3 py-2 text-xs text-slate-900 dark:border-[#1E3557] dark:bg-[#0C1E3A] dark:text-white"
                        />
                      </div>

                      <div className="min-w-0">
                        <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                          NIP *
                        </label>
                        <input
                          type="text"
                          required
                          value={row.nip}
                          onChange={(e) => updateManualRow(row.draftId, { nip: e.target.value })}
                          placeholder="199002142014022001"
                          className="font-mono-tabular w-full min-w-0 max-w-full rounded-lg border border-[#E5EAF1] bg-white px-3 py-2 text-xs text-slate-900 dark:border-[#1E3557] dark:bg-[#0C1E3A] dark:text-white"
                        />
                      </div>

                      <div className="min-w-0">
                        <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                          Tanggal Lahir
                        </label>
                        <input
                          type="date"
                          value={row.tanggalLahir}
                          onChange={(e) => updateManualRow(row.draftId, { tanggalLahir: e.target.value })}
                          className="font-mono-tabular w-full min-w-0 max-w-full rounded-lg border border-[#E5EAF1] bg-white px-3 py-2 text-xs text-slate-900 dark:border-[#1E3557] dark:bg-[#0C1E3A] dark:text-white"
                        />
                      </div>

                      <div className="min-w-0">
                        <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                          Pangkat/Gol
                        </label>
                        <input
                          type="text"
                          list="pangkat-gol-list"
                          value={row.pangkatGol}
                          onChange={(e) => updateManualRow(row.draftId, { pangkatGol: e.target.value })}
                          placeholder="Contoh: Penata (III/c)"
                          className="w-full min-w-0 max-w-full rounded-lg border border-[#E5EAF1] bg-white px-3 py-2 text-xs text-slate-900 dark:border-[#1E3557] dark:bg-[#0C1E3A] dark:text-white"
                        />
                      </div>

                      <div className="min-w-0">
                        <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                          Unit Kerja *
                        </label>
                        <select
                          value={row.unitId}
                          onChange={(e) => updateManualRow(row.draftId, { unitId: e.target.value })}
                          className="w-full min-w-0 max-w-full truncate rounded-lg border border-[#E5EAF1] bg-white px-3 py-2 text-xs text-slate-900 dark:border-[#1E3557] dark:bg-[#0C1E3A] dark:text-white"
                        >
                          {snapshot.unitKerja.map((u) => (
                            <option key={u.unitId} value={u.unitId}>
                              {u.namaUnit}
                            </option>
                          ))}
                          <option value="__CUSTOM__">Unit Kerja Lainnya (Ketik Manual)</option>
                        </select>
                        {row.unitId === '__CUSTOM__' && (
                          <input
                            type="text"
                            required
                            value={row.unitKerjaCustom}
                            onChange={(e) => updateManualRow(row.draftId, { unitKerjaCustom: e.target.value })}
                            placeholder="Nama unit kerja"
                            className="mt-1.5 w-full min-w-0 max-w-full rounded-lg border border-[#E5EAF1] bg-white px-3 py-1.5 text-xs text-slate-900 dark:border-[#1E3557] dark:bg-[#0C1E3A] dark:text-white"
                          />
                        )}
                      </div>

                      <div className="min-w-0">
                        <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                          Pendidikan Terakhir
                        </label>
                        <input
                          type="text"
                          list="pendidikan-terakhir-list"
                          value={row.pendidikanTerakhir}
                          onChange={(e) => updateManualRow(row.draftId, { pendidikanTerakhir: e.target.value })}
                          placeholder="Contoh: S1 Akuntansi"
                          className="w-full min-w-0 max-w-full rounded-lg border border-[#E5EAF1] bg-white px-3 py-2 text-xs text-slate-900 dark:border-[#1E3557] dark:bg-[#0C1E3A] dark:text-white"
                        />
                      </div>

                      <div className="min-w-0">
                        <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                          Eselon
                        </label>
                        <select
                          value={row.eselon}
                          onChange={(e) => updateManualRow(row.draftId, { eselon: e.target.value })}
                          className="w-full min-w-0 max-w-full truncate rounded-lg border border-[#E5EAF1] bg-white px-3 py-2 text-xs text-slate-900 dark:border-[#1E3557] dark:bg-[#0C1E3A] dark:text-white"
                        >
                          {ESELON_OPTIONS.map((es) => (
                            <option key={es} value={es}>
                              {es}
                            </option>
                          ))}
                        </select>
                      </div>

                      <div className="min-w-0">
                        <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                          Jabatan *
                        </label>
                        <input
                          type="text"
                          required
                          value={row.jabatan}
                          onChange={(e) => updateManualRow(row.draftId, { jabatan: e.target.value })}
                          placeholder="Contoh: Analis Pelaksanaan Anggaran"
                          className="w-full min-w-0 max-w-full rounded-lg border border-[#E5EAF1] bg-white px-3 py-2 text-xs text-slate-900 dark:border-[#1E3557] dark:bg-[#0C1E3A] dark:text-white"
                        />
                      </div>
                    </div>
                  </div>
                ))}
              </div>

              <div className="flex justify-end">
                <button
                  type="submit"
                  disabled={saving}
                  className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-lg bg-pintu-primary px-5 py-2.5 text-xs font-semibold text-pintu-on-primary hover:bg-pintu-secondary disabled:opacity-50 sm:min-h-0 sm:w-auto"
                >
                  <CheckCircle2 className="h-4 w-4 text-pintu-accent" />
                  {saving ? 'Menyimpan...' : `Simpan ${manualRows.length} Data Pegawai`}
                </button>
              </div>
            </form>
          )}
        </div>
      )}

      <datalist id="pangkat-gol-list">
        {PANGKAT_GOL_OPTIONS.map((p) => (
          <option key={p} value={p} />
        ))}
      </datalist>
      <datalist id="pendidikan-terakhir-list">
        {PENDIDIKAN_OPTIONS.map((p) => (
          <option key={p} value={p} />
        ))}
      </datalist>

      {/* Daftar Pegawai Tersimpan */}
      <div className="min-w-0 overflow-hidden rounded-xl border border-[#E5EAF1] bg-white p-4 sm:p-5 dark:border-[#1E3557] dark:bg-[#0C1E3A]">
        <div className="mb-4 flex min-w-0 flex-col gap-3 lg:flex-row lg:items-start lg:justify-between">
          <div className="min-w-0 space-y-0.5">
            <div className="flex min-w-0 items-center gap-2">
              <Users className="h-4 w-4 shrink-0 text-pintu-ink dark:text-pintu-accent-dark" />
              <h2 className="font-display truncate text-base font-bold text-slate-900 dark:text-white">
                Database Pegawai Kanwil ({filteredPegawai.length})
              </h2>
            </div>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              Koneksi akun: {accountCounts.linked} terhubung · {accountCounts.needsSync} perlu sinkron · {accountCounts.noAccount} belum punya akun
              {nonAsnUserCount > 0 ? ` (${nonAsnUserCount} akun Non-ASN / Honorer dilewati)` : ''}
            </p>
          </div>

          <div className="grid w-full min-w-0 grid-cols-1 gap-2 sm:flex sm:w-auto sm:flex-wrap sm:items-center">
            <div className="relative w-full min-w-0 sm:w-52">
              <Search className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                value={searchTerm}
                onChange={(e) => {
                  setSearchTerm(e.target.value);
                  setPage(1);
                }}
                placeholder="Cari nama, NIP, jabatan..."
                className="w-full min-w-0 max-w-full rounded-lg border border-[#E5EAF1] bg-white py-2 pr-3 pl-8 text-xs text-slate-900 sm:py-1.5 dark:border-[#1E3557] dark:bg-[#091830] dark:text-white"
              />
            </div>

            <select
              value={unitFilter}
              onChange={(e) => {
                setUnitFilter(e.target.value);
                setPage(1);
              }}
              className="w-full min-w-0 max-w-full truncate rounded-lg border border-[#E5EAF1] bg-white px-2.5 py-2 text-xs text-slate-900 sm:w-44 sm:py-1.5 dark:border-[#1E3557] dark:bg-[#091830] dark:text-white"
            >
              <option value="ALL">Semua Unit Kerja</option>
              {snapshot.unitKerja.map((u) => (
                <option key={u.unitId} value={u.unitId}>
                  {u.namaUnit}
                </option>
              ))}
            </select>

            <select
              value={accountFilter}
              onChange={(e) => {
                setAccountFilter(e.target.value as 'ALL' | 'has-account' | 'needs-sync' | 'no-account');
                setPage(1);
              }}
              className="w-full min-w-0 max-w-full truncate rounded-lg border border-[#E5EAF1] bg-white px-2.5 py-2 text-xs text-slate-900 sm:w-44 sm:py-1.5 dark:border-[#1E3557] dark:bg-[#091830] dark:text-white"
            >
              <option value="ALL">Semua Status Akun</option>
              <option value="has-account">Sudah Punya Akun</option>
              <option value="needs-sync">Perlu Sinkron</option>
              <option value="no-account">Belum Punya Akun</option>
            </select>

            {isAdmin && syncPreviewItems.length > 0 && (
              <button
                type="button"
                onClick={() => setSyncModalOpen(true)}
                className="inline-flex min-h-[38px] w-full items-center justify-center gap-1.5 rounded-lg border border-amber-300 bg-amber-50 px-3 py-1.5 text-xs font-semibold whitespace-nowrap text-amber-900 hover:bg-amber-100 sm:min-h-0 sm:w-auto dark:border-amber-700/70 dark:bg-amber-950/50 dark:text-amber-200 dark:hover:bg-amber-900/50"
              >
                <RefreshCw className="h-3.5 w-3.5 shrink-0" />
                Sinkronkan Profil User ({syncPreviewItems.length})
              </button>
            )}

            {pegawaiList.length > 0 && (
              <button
                type="button"
                onClick={() => exportPegawaiWorkbook(filteredPegawai)}
                className="inline-flex min-h-[38px] w-full items-center justify-center gap-1.5 rounded-lg border border-[#E5EAF1] px-3 py-1.5 text-xs font-semibold whitespace-nowrap text-slate-700 hover:bg-slate-50 sm:min-h-0 sm:w-auto dark:border-[#1E3557] dark:text-slate-200 dark:hover:bg-slate-800"
              >
                <Download className="h-3.5 w-3.5 shrink-0" />
                Ekspor .XLSX
              </button>
            )}
          </div>
        </div>

        {/* Mobile Card List (PWA) */}
        <div className="space-y-2.5 md:hidden">
          {pagedPegawai.length === 0 ? (
            <div className="rounded-lg border border-[#E5EAF1] bg-[#F8FAFC] px-4 py-8 text-center text-xs text-slate-500 dark:border-[#1E3557] dark:bg-[#091830] dark:text-slate-400">
              {pegawaiList.length === 0
                ? 'Belum ada data pegawai tersimpan. Silakan unggah file Excel atau isi form di atas.'
                : 'Tidak ada data pegawai yang cocok dengan filter pencarian.'}
            </div>
          ) : (
            pagedPegawai.map((p) => {
              const linkInfo = computePegawaiUserLinkStatus(p, userByNip, snapshot.unitKerja);
              return (
                <div
                  key={p.pegawaiId}
                  className="min-w-0 rounded-xl border border-[#E5EAF1] bg-[#F8FAFC] p-3.5 dark:border-[#1E3557] dark:bg-[#091830]"
                >
                  <div className="flex min-w-0 items-start justify-between gap-2">
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-semibold text-slate-900 dark:text-white">{p.nama}</p>
                      <p className="font-mono-tabular text-[11px] text-slate-500 dark:text-slate-400">
                        NIP {p.nip}
                      </p>
                    </div>
                    <span className="shrink-0 text-[11px] font-semibold text-pintu-ink dark:text-pintu-accent-dark">
                      {p.eselon || 'Non-Eselon'}
                    </span>
                  </div>

                  <div className="mt-2 space-y-1 text-xs text-slate-700 dark:text-slate-200">
                    <p className="font-medium break-words text-slate-800 dark:text-slate-100">{p.jabatan || '-'}</p>
                    <p className="text-[11px] break-words text-slate-500 dark:text-slate-400">
                      {p.unitKerja || '-'}
                      {p.pangkatGol ? ` · ${p.pangkatGol}` : ''}
                      {p.pendidikanTerakhir ? ` · ${p.pendidikanTerakhir}` : ''}
                      {p.tanggalLahir ? ` · Lahir ${formatTanggalIndo(p.tanggalLahir)}` : ''}
                    </p>
                    <div className="flex flex-wrap items-center gap-1.5 pt-1">
                      <span className={`inline-flex items-center rounded-md px-2 py-0.5 text-[10px] font-semibold ${linkInfo.badgeClass}`}>
                        {linkInfo.label}
                      </span>
                      {linkInfo.matchedUser && (
                        <span className="font-mono-tabular text-[10px] text-slate-500 dark:text-slate-400">
                          @{linkInfo.matchedUser.username}
                        </span>
                      )}
                    </div>
                  </div>

                  {(canManageSdm || (isAdmin && linkInfo.status === 'no-account')) && (
                    <div className="mt-3 flex flex-wrap items-center justify-end gap-3 border-t border-[#E5EAF1] pt-2.5 dark:border-[#1E3557]">
                      {isAdmin && linkInfo.status === 'no-account' && (
                        <button
                          type="button"
                          onClick={() => openCreateAccountModal(p)}
                          className="inline-flex min-h-[34px] items-center gap-1 text-xs font-semibold text-emerald-700 hover:underline dark:text-emerald-400"
                        >
                          <UserPlus className="h-3.5 w-3.5" />
                          Buat Akun
                        </button>
                      )}
                      {canManageSdm && (
                        <>
                          <button
                            type="button"
                            onClick={() => openEditModal(p)}
                            className="inline-flex min-h-[34px] items-center gap-1 text-xs font-semibold text-pintu-ink hover:underline dark:text-pintu-accent-dark"
                          >
                            <Pencil className="h-3.5 w-3.5" />
                            Ubah
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDeletePegawai(p)}
                            className="inline-flex min-h-[34px] items-center gap-1 text-xs font-semibold text-rose-600 hover:underline dark:text-rose-400"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                            Hapus
                          </button>
                        </>
                      )}
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>

        {/* Desktop Table */}
        <div className="hidden min-w-0 overflow-x-auto md:block">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-[#E5EAF1] text-slate-500 dark:border-[#1E3557] dark:text-slate-400">
                <th className="py-2.5 pr-3 font-medium">Nama &amp; NIP</th>
                <th className="py-2.5 pr-3 font-medium">Tgl Lahir</th>
                <th className="py-2.5 pr-3 font-medium">Pangkat/Gol</th>
                <th className="py-2.5 pr-3 font-medium">Unit Kerja</th>
                <th className="py-2.5 pr-3 font-medium">Pendidikan</th>
                <th className="py-2.5 pr-3 font-medium">Eselon</th>
                <th className="py-2.5 pr-3 font-medium">Jabatan</th>
                <th className="py-2.5 pr-3 font-medium">Akun PINTU</th>
                {canManageSdm && <th className="py-2.5 text-right font-medium">Aksi</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E5EAF1] dark:divide-[#1E3557]">
              {pagedPegawai.length === 0 ? (
                <tr>
                  <td colSpan={canManageSdm ? 9 : 8} className="py-8 text-center text-slate-500 dark:text-slate-400">
                    {pegawaiList.length === 0
                      ? 'Belum ada data pegawai tersimpan. Silakan unggah file Excel atau isi form di atas.'
                      : 'Tidak ada data pegawai yang cocok dengan filter pencarian.'}
                  </td>
                </tr>
              ) : (
                pagedPegawai.map((p) => {
                  const linkInfo = computePegawaiUserLinkStatus(p, userByNip, snapshot.unitKerja);
                  return (
                    <tr key={p.pegawaiId} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                      <td className="py-3 pr-3">
                        <p className="font-semibold text-slate-900 dark:text-white">{p.nama}</p>
                        <p className="font-mono-tabular text-[11px] text-slate-500 dark:text-slate-400">
                          NIP {p.nip}
                        </p>
                      </td>
                      <td className="font-mono-tabular whitespace-nowrap py-3 pr-3 text-slate-700 dark:text-slate-300">
                        {p.tanggalLahir ? formatTanggalIndo(p.tanggalLahir) : '-'}
                      </td>
                      <td className="py-3 pr-3 text-slate-700 dark:text-slate-200">{p.pangkatGol || '-'}</td>
                      <td className="py-3 pr-3 text-slate-700 dark:text-slate-200">{p.unitKerja || '-'}</td>
                      <td className="py-3 pr-3 text-slate-700 dark:text-slate-200">{p.pendidikanTerakhir || '-'}</td>
                      <td className="py-3 pr-3 whitespace-nowrap">
                        <span className="rounded bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-700 dark:bg-[#091830] dark:text-slate-300">
                          {p.eselon || 'Non-Eselon'}
                        </span>
                      </td>
                      <td className="py-3 pr-3 text-slate-800 dark:text-slate-100">{p.jabatan || '-'}</td>
                      <td className="py-3 pr-3 whitespace-nowrap">
                        <div className="flex flex-col items-start gap-0.5">
                          <span className={`inline-flex items-center rounded-md px-2 py-0.5 text-[10px] font-semibold ${linkInfo.badgeClass}`}>
                            {linkInfo.label}
                          </span>
                          {linkInfo.matchedUser && (
                            <span className="font-mono-tabular text-[10px] text-slate-500 dark:text-slate-400">
                              @{linkInfo.matchedUser.username}
                            </span>
                          )}
                        </div>
                      </td>
                      {canManageSdm && (
                        <td className="py-3 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-2">
                            {isAdmin && linkInfo.status === 'no-account' && (
                              <button
                                type="button"
                                onClick={() => openCreateAccountModal(p)}
                                className="inline-flex items-center gap-1 text-emerald-700 hover:underline dark:text-emerald-400"
                              >
                                <UserPlus className="h-3.5 w-3.5" />
                                Buat Akun
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => openEditModal(p)}
                              className="inline-flex items-center gap-1 text-pintu-ink hover:underline dark:text-pintu-accent-dark"
                            >
                              <Pencil className="h-3.5 w-3.5" />
                              Ubah
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDeletePegawai(p)}
                              className="inline-flex items-center gap-1 text-rose-600 hover:underline dark:text-rose-400"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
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

        <PaginationControls
          page={safePage}
          totalPages={totalPages}
          totalItems={filteredPegawai.length}
          onPageChange={setPage}
        />
      </div>

      {/* Modal Ubah Data Pegawai */}
      <ModalShell
        open={Boolean(editingPegawai)}
        onClose={() => setEditingPegawai(null)}
        title="Ubah Data Pegawai"
        subtitle={editingPegawai ? `NIP ${editingPegawai.nip}` : undefined}
        maxWidthClass="max-w-2xl"
      >
        <form onSubmit={handleSaveEdit} className="min-w-0 space-y-4">
          <div className="grid min-w-0 grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="min-w-0">
              <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">Nama *</label>
              <input
                type="text"
                required
                value={editForm.nama}
                onChange={(e) => setEditForm((f) => ({ ...f, nama: e.target.value }))}
                className="w-full min-w-0 max-w-full rounded-lg border border-[#E5EAF1] bg-white px-3 py-2 text-xs text-slate-900 dark:border-[#1E3557] dark:bg-[#091830] dark:text-white"
              />
            </div>
            <div className="min-w-0">
              <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">NIP *</label>
              <input
                type="text"
                required
                value={editForm.nip}
                onChange={(e) => setEditForm((f) => ({ ...f, nip: e.target.value }))}
                className="font-mono-tabular w-full min-w-0 max-w-full rounded-lg border border-[#E5EAF1] bg-white px-3 py-2 text-xs text-slate-900 dark:border-[#1E3557] dark:bg-[#091830] dark:text-white"
              />
            </div>
            <div className="min-w-0">
              <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">Tanggal Lahir</label>
              <input
                type="date"
                value={editForm.tanggalLahir}
                onChange={(e) => setEditForm((f) => ({ ...f, tanggalLahir: e.target.value }))}
                className="font-mono-tabular w-full min-w-0 max-w-full rounded-lg border border-[#E5EAF1] bg-white px-3 py-2 text-xs text-slate-900 dark:border-[#1E3557] dark:bg-[#091830] dark:text-white"
              />
            </div>
            <div className="min-w-0">
              <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">Pangkat/Gol</label>
              <input
                type="text"
                list="pangkat-gol-list"
                value={editForm.pangkatGol}
                onChange={(e) => setEditForm((f) => ({ ...f, pangkatGol: e.target.value }))}
                className="w-full min-w-0 max-w-full rounded-lg border border-[#E5EAF1] bg-white px-3 py-2 text-xs text-slate-900 dark:border-[#1E3557] dark:bg-[#091830] dark:text-white"
              />
            </div>
            <div className="min-w-0">
              <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">Unit Kerja *</label>
              <select
                value={editForm.unitId || '__CUSTOM__'}
                onChange={(e) => setEditForm((f) => ({ ...f, unitId: e.target.value }))}
                className="w-full min-w-0 max-w-full truncate rounded-lg border border-[#E5EAF1] bg-white px-3 py-2 text-xs text-slate-900 dark:border-[#1E3557] dark:bg-[#091830] dark:text-white"
              >
                {snapshot.unitKerja.map((u) => (
                  <option key={u.unitId} value={u.unitId}>
                    {u.namaUnit}
                  </option>
                ))}
                <option value="__CUSTOM__">Unit Kerja Lainnya (Manual)</option>
              </select>
              {(!editForm.unitId || editForm.unitId === '__CUSTOM__') && (
                <input
                  type="text"
                  required
                  value={editForm.unitKerja}
                  onChange={(e) => setEditForm((f) => ({ ...f, unitKerja: e.target.value }))}
                  className="mt-1.5 w-full min-w-0 max-w-full rounded-lg border border-[#E5EAF1] bg-white px-3 py-1.5 text-xs text-slate-900 dark:border-[#1E3557] dark:bg-[#091830] dark:text-white"
                />
              )}
            </div>
            <div className="min-w-0">
              <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                Pendidikan Terakhir
              </label>
              <input
                type="text"
                list="pendidikan-terakhir-list"
                value={editForm.pendidikanTerakhir}
                onChange={(e) => setEditForm((f) => ({ ...f, pendidikanTerakhir: e.target.value }))}
                className="w-full min-w-0 max-w-full rounded-lg border border-[#E5EAF1] bg-white px-3 py-2 text-xs text-slate-900 dark:border-[#1E3557] dark:bg-[#091830] dark:text-white"
              />
            </div>
            <div className="min-w-0">
              <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">Eselon</label>
              <select
                value={editForm.eselon}
                onChange={(e) => setEditForm((f) => ({ ...f, eselon: e.target.value }))}
                className="w-full min-w-0 max-w-full truncate rounded-lg border border-[#E5EAF1] bg-white px-3 py-2 text-xs text-slate-900 dark:border-[#1E3557] dark:bg-[#091830] dark:text-white"
              >
                {ESELON_OPTIONS.map((es) => (
                  <option key={es} value={es}>
                    {es}
                  </option>
                ))}
              </select>
            </div>
            <div className="min-w-0">
              <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">Jabatan *</label>
              <input
                type="text"
                required
                value={editForm.jabatan}
                onChange={(e) => setEditForm((f) => ({ ...f, jabatan: e.target.value }))}
                className="w-full min-w-0 max-w-full rounded-lg border border-[#E5EAF1] bg-white px-3 py-2 text-xs text-slate-900 dark:border-[#1E3557] dark:bg-[#091830] dark:text-white"
              />
            </div>
          </div>

          <div className="flex justify-end gap-2 border-t border-[#E5EAF1] pt-3 dark:border-[#1E3557]">
            <button
              type="button"
              onClick={() => setEditingPegawai(null)}
              className="rounded-lg border border-[#E5EAF1] px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-[#1E3557] dark:text-slate-200 dark:hover:bg-slate-800"
            >
              Batal
            </button>
            <button
              type="submit"
              disabled={saving}
              className="rounded-lg bg-pintu-primary px-4 py-2 text-xs font-semibold text-pintu-on-primary hover:bg-pintu-secondary disabled:opacity-50"
            >
              {saving ? 'Menyimpan...' : 'Simpan Perubahan'}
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

      {/* Modal Buat Akun User dari Data Pegawai (Khusus Admin) */}
      <ModalShell
        open={Boolean(createAccountPegawai)}
        onClose={() => {
          if (!accSubmitting) setCreateAccountPegawai(null);
        }}
        title="Buat Akun PINTU dari Data Pegawai"
        subtitle={
          createAccountPegawai
            ? `${createAccountPegawai.nama} · NIP ${createAccountPegawai.nip}`
            : undefined
        }
        maxWidthClass="max-w-xl"
      >
        {createAccountPegawai && (
          <form onSubmit={handleSubmitCreateAccount} className="space-y-4 text-xs">
            <div className="rounded-xl border border-[#E5EAF1] bg-[#F8FAFC] p-3 text-[11px] text-slate-600 dark:border-[#1E3557] dark:bg-[#091830] dark:text-slate-300">
              <p className="font-semibold text-slate-900 dark:text-white">{createAccountPegawai.nama}</p>
              <p className="mt-0.5">
                {createAccountPegawai.jabatan || '-'} · {createAccountPegawai.unitKerja || '-'}
              </p>
              <p className="font-mono-tabular mt-0.5 text-slate-500 dark:text-slate-400">
                Jenis: ASN · NIP {createAccountPegawai.nip}
              </p>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1 block font-medium text-slate-700 dark:text-slate-300">
                  Username <span className="text-rose-500">*</span>
                </label>
                <input
                  type="text"
                  required
                  value={accUsername}
                  onChange={(e) => setAccUsername(e.target.value)}
                  placeholder="contoh: budi.santoso"
                  className="font-mono-tabular w-full rounded-lg border border-[#E5EAF1] bg-white px-3 py-2 text-xs text-slate-900 dark:border-[#1E3557] dark:bg-[#091830] dark:text-white"
                />
              </div>
              <div>
                <label className="mb-1 block font-medium text-slate-700 dark:text-slate-300">
                  Email Dinas <span className="text-rose-500">*</span>
                </label>
                <input
                  type="email"
                  required
                  value={accEmail}
                  onChange={(e) => setAccEmail(e.target.value)}
                  placeholder="nama@kemenkeu.go.id"
                  className="w-full rounded-lg border border-[#E5EAF1] bg-white px-3 py-2 text-xs text-slate-900 dark:border-[#1E3557] dark:bg-[#091830] dark:text-white"
                />
              </div>
              <div>
                <label className="mb-1 block font-medium text-slate-700 dark:text-slate-300">
                  Kata Sandi Awal (min. 6) <span className="text-rose-500">*</span>
                </label>
                <input
                  type="password"
                  required
                  minLength={6}
                  value={accPassword}
                  onChange={(e) => setAccPassword(e.target.value)}
                  placeholder="Minimal 6 karakter"
                  className="w-full rounded-lg border border-[#E5EAF1] bg-white px-3 py-2 text-xs text-slate-900 dark:border-[#1E3557] dark:bg-[#091830] dark:text-white"
                />
              </div>
              <div>
                <label className="mb-1 block font-medium text-slate-700 dark:text-slate-300">
                  Nomor WhatsApp (Opsional)
                </label>
                <input
                  type="text"
                  value={accNoWa}
                  onChange={(e) => setAccNoWa(e.target.value)}
                  placeholder="62812xxxxxxxx"
                  className="font-mono-tabular w-full rounded-lg border border-[#E5EAF1] bg-white px-3 py-2 text-xs text-slate-900 dark:border-[#1E3557] dark:bg-[#091830] dark:text-white"
                />
              </div>
            </div>

            <div>
              <label className="mb-1.5 block font-medium text-slate-700 dark:text-slate-300">
                Peran Pengguna (RBAC) <span className="text-rose-500">*</span>
              </label>
              <div className="flex flex-wrap gap-1.5 rounded-lg border border-[#E5EAF1] bg-[#F8FAFC] p-3 dark:border-[#1E3557] dark:bg-[#091830]">
                {ALL_ROLES.filter((r) => r !== 'Sekelik').map((role) => {
                  const selected = accRoles.includes(role);
                  return (
                    <button
                      key={role}
                      type="button"
                      onClick={() => handleToggleAccRole(role)}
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
                disabled={accSubmitting}
                onClick={() => setCreateAccountPegawai(null)}
                className="rounded-lg border border-[#E5EAF1] px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-[#1E3557] dark:text-slate-200 dark:hover:bg-slate-800"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={accSubmitting}
                className="rounded-lg bg-pintu-primary px-4 py-2 text-xs font-semibold text-pintu-on-primary hover:bg-pintu-secondary disabled:opacity-50"
              >
                {accSubmitting ? 'Membuat Akun...' : 'Buat Akun'}
              </button>
            </div>
          </form>
        )}
      </ModalShell>
    </div>
  );
};

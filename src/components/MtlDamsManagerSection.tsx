import React, { useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Calendar,
  CheckCircle2,
  Clock,
  Download,
  ExternalLink,
  Eye,
  FileSpreadsheet,
  FileUp,
  ListChecks,
  Loader2,
  Pencil,
  Plus,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import type { MtlDamsRecord, UnitKerja } from '../types/pintu';
import { formatTanggalIndo, getTodayWib, paginateList } from '../utils/formatters';
import {
  MTL_PROGRESS_PRESETS,
  downloadMtlDamsTemplateWorkbook,
  exportMtlDamsWorkbook,
  extractMtlProgressPercent,
  isMtlOverdue,
  parseMtlDamsSpreadsheet,
  resolveMtlProgressBadgeClass,
  resolveMtlProgressCategory,
  sanitizeMtlHttpUrl,
  type ParsedMtlDamsImportResult,
} from '../utils/mtlDamsExcel';
import { ModalShell, PaginationControls } from './CommonUI';

interface MtlDamsManagerSectionProps {
  records: MtlDamsRecord[];
  unitKerja: UnitKerja[];
  canManage: boolean;
  onSaveRecords: (next: MtlDamsRecord[]) => Promise<void>;
  notify: (type: 'success' | 'error' | 'info', message: string) => void;
}

interface MtlFormState {
  idMtl: string;
  sumberMtl: string;
  perihalMtl: string;
  uraianMtl: string;
  parameterPenyelesaian: string;
  uicUtama: string;
  uicPendukung: string;
  batasWaktu: string;
  progress: string;
  tautanDokumen: string;
}

const EMPTY_FORM: MtlFormState = {
  idMtl: '',
  sumberMtl: '',
  perihalMtl: '',
  uraianMtl: '',
  parameterPenyelesaian: '',
  uicUtama: '',
  uicPendukung: '',
  batasWaktu: '',
  progress: 'Belum Dimulai',
  tautanDokumen: '',
};

type StatusFilterKey = 'semua' | 'selesai' | 'proses' | 'belum' | 'overdue';

const PROGRESS_BAR_CLASS = {
  selesai: 'bg-emerald-500 dark:bg-emerald-400',
  proses: 'bg-sky-500 dark:bg-sky-400',
  belum: 'bg-slate-400 dark:bg-slate-500',
} as const;

export const MtlDamsManagerSection: React.FC<MtlDamsManagerSectionProps> = ({
  records,
  unitKerja,
  canManage,
  onSaveRecords,
  notify,
}) => {
  const todayIso = useMemo(() => getTodayWib(), []);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [searchText, setSearchText] = useState('');
  const [statusFilter, setStatusFilter] = useState<StatusFilterKey>('semua');
  const [uicFilter, setUicFilter] = useState('Semua');
  const [page, setPage] = useState(1);

  const [formOpen, setFormOpen] = useState(false);
  const [editingRecord, setEditingRecord] = useState<MtlDamsRecord | null>(null);
  const [formState, setFormState] = useState<MtlFormState>(EMPTY_FORM);
  const [isSaving, setIsSaving] = useState(false);

  const [detailRecord, setDetailRecord] = useState<MtlDamsRecord | null>(null);
  const [deletingRecord, setDeletingRecord] = useState<MtlDamsRecord | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);

  const [importPreview, setImportPreview] = useState<ParsedMtlDamsImportResult | null>(null);
  const [isParsingFile, setIsParsingFile] = useState(false);
  const [isImporting, setIsImporting] = useState(false);

  const unitSuggestions = useMemo(() => {
    const set = new Set<string>();
    unitKerja.forEach((u) => {
      if (u?.namaUnit) set.add(u.namaUnit);
    });
    records.forEach((r) => {
      if (r.uicUtama) set.add(r.uicUtama);
    });
    return Array.from(set).sort((a, b) => a.localeCompare(b, 'id'));
  }, [unitKerja, records]);

  const uicFilterOptions = useMemo(() => {
    const set = new Set<string>();
    records.forEach((r) => {
      const val = String(r.uicUtama || '').trim();
      if (val) set.add(val);
    });
    return Array.from(set).sort((a, b) => a.localeCompare(b, 'id'));
  }, [records]);

  const existingKeySet = useMemo(() => {
    const s = new Set<string>();
    records.forEach((r) => s.add(r.idMtl.trim().toLowerCase()));
    return s;
  }, [records]);

  const stats = useMemo(() => {
    let selesai = 0;
    let proses = 0;
    let belum = 0;
    let overdue = 0;
    for (const r of records) {
      const cat = resolveMtlProgressCategory(r.progress);
      if (cat === 'selesai') selesai += 1;
      else if (cat === 'proses') proses += 1;
      else belum += 1;
      if (isMtlOverdue(r, todayIso)) overdue += 1;
    }
    return { total: records.length, selesai, proses, belum, overdue };
  }, [records, todayIso]);

  const filteredRecords = useMemo(() => {
    const q = searchText.trim().toLowerCase();
    return [...records]
      .filter((r) => {
        if (uicFilter !== 'Semua' && (r.uicUtama || '') !== uicFilter) {
          return false;
        }
        const cat = resolveMtlProgressCategory(r.progress);
        const overdue = isMtlOverdue(r, todayIso);
        if (statusFilter === 'selesai' && cat !== 'selesai') return false;
        if (statusFilter === 'proses' && cat !== 'proses') return false;
        if (statusFilter === 'belum' && cat !== 'belum') return false;
        if (statusFilter === 'overdue' && !overdue) return false;
        if (!q) return true;
        const haystack = [
          r.idMtl,
          r.sumberMtl,
          r.perihalMtl,
          r.uraianMtl,
          r.parameterPenyelesaian,
          r.uicUtama,
          r.uicPendukung || '',
          r.progress,
        ]
          .join(' ')
          .toLowerCase();
        return haystack.includes(q);
      })
      .sort((a, b) => {
        const aOverdue = isMtlOverdue(a, todayIso) ? 0 : 1;
        const bOverdue = isMtlOverdue(b, todayIso) ? 0 : 1;
        if (aOverdue !== bOverdue) return aOverdue - bOverdue;
        const aDone = resolveMtlProgressCategory(a.progress) === 'selesai' ? 1 : 0;
        const bDone = resolveMtlProgressCategory(b.progress) === 'selesai' ? 1 : 0;
        if (aDone !== bDone) return aDone - bDone;
        if (a.batasWaktu && b.batasWaktu) return a.batasWaktu.localeCompare(b.batasWaktu);
        if (a.batasWaktu) return -1;
        if (b.batasWaktu) return 1;
        return a.idMtl.localeCompare(b.idMtl, 'id');
      });
  }, [records, searchText, statusFilter, uicFilter, todayIso]);

  const paged = useMemo(() => paginateList(filteredRecords, page, 10), [filteredRecords, page]);

  const resetFilters = () => {
    setSearchText('');
    setStatusFilter('semua');
    setUicFilter('Semua');
    setPage(1);
  };

  const openCreateModal = () => {
    setEditingRecord(null);
    setFormState(EMPTY_FORM);
    setFormOpen(true);
  };

  const openEditModal = (rec: MtlDamsRecord) => {
    setEditingRecord(rec);
    setFormState({
      idMtl: rec.idMtl,
      sumberMtl: rec.sumberMtl,
      perihalMtl: rec.perihalMtl,
      uraianMtl: rec.uraianMtl || '',
      parameterPenyelesaian: rec.parameterPenyelesaian || '',
      uicUtama: rec.uicUtama || '',
      uicPendukung: rec.uicPendukung || '',
      batasWaktu: rec.batasWaktu || '',
      progress: rec.progress || 'Belum Dimulai',
      tautanDokumen: rec.tautanDokumen || '',
    });
    setFormOpen(true);
  };

  const handleSubmitForm = async (e: React.FormEvent) => {
    e.preventDefault();
    const idMtl = formState.idMtl.trim();
    const sumberMtl = formState.sumberMtl.trim();
    const perihalMtl = formState.perihalMtl.trim();
    if (!idMtl || !sumberMtl || !perihalMtl) {
      notify('error', 'ID MTL, Sumber MTL, dan Perihal MTL wajib diisi.');
      return;
    }
    const rawUrl = formState.tautanDokumen.trim();
    const safeUrl = rawUrl ? sanitizeMtlHttpUrl(rawUrl) : '';
    if (rawUrl && !safeUrl) {
      notify('error', 'Tautan Dokumen Pendukung harus diawali https:// atau http://.');
      return;
    }
    const duplicate = records.find(
      (r) =>
        r.idMtl.trim().toLowerCase() === idMtl.toLowerCase() &&
        (!editingRecord || r.id !== editingRecord.id),
    );
    if (duplicate) {
      notify('error', `ID MTL "${idMtl}" sudah terdaftar. Gunakan ID lain atau ubah data yang ada.`);
      return;
    }

    const nextItem: MtlDamsRecord = {
      id:
        editingRecord?.id ||
        `MTL-${idMtl.replace(/[^a-zA-Z0-9_-]/g, '') || Date.now()}`,
      idMtl: idMtl.slice(0, 80),
      sumberMtl: sumberMtl.slice(0, 120),
      perihalMtl: perihalMtl.slice(0, 250),
      uraianMtl: formState.uraianMtl.trim().slice(0, 2000),
      parameterPenyelesaian: formState.parameterPenyelesaian.trim().slice(0, 1000),
      uicUtama: formState.uicUtama.trim().slice(0, 120),
      ...(formState.uicPendukung.trim()
        ? { uicPendukung: formState.uicPendukung.trim().slice(0, 240) }
        : {}),
      ...(formState.batasWaktu.trim() ? { batasWaktu: formState.batasWaktu.trim() } : {}),
      progress: (formState.progress.trim() || 'Belum Dimulai').slice(0, 120),
      ...(safeUrl ? { tautanDokumen: safeUrl } : {}),
      updatedAt: new Date().toISOString(),
    };

    const nextList = editingRecord
      ? records.map((r) => (r.id === editingRecord.id ? nextItem : r))
      : [nextItem, ...records];

    setIsSaving(true);
    try {
      await onSaveRecords(nextList);
      notify(
        'success',
        editingRecord
          ? `Data MTL DAMS "${idMtl}" berhasil diperbarui.`
          : `Data MTL DAMS "${idMtl}" berhasil ditambahkan.`,
      );
      setFormOpen(false);
      setEditingRecord(null);
      setPage(1);
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Gagal menyimpan data MTL DAMS.');
    } finally {
      setIsSaving(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deletingRecord) return;
    setIsDeleting(true);
    try {
      const nextList = records.filter((r) => r.id !== deletingRecord.id);
      await onSaveRecords(nextList);
      notify('success', `Data MTL DAMS "${deletingRecord.idMtl}" telah dihapus.`);
      if (detailRecord?.id === deletingRecord.id) setDetailRecord(null);
      setDeletingRecord(null);
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Gagal menghapus data MTL DAMS.');
    } finally {
      setIsDeleting(false);
    }
  };

  const handlePickExcel = () => {
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
      fileInputRef.current.click();
    }
  };

  const handleExcelFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setIsParsingFile(true);
    try {
      const parsed = await parseMtlDamsSpreadsheet(file);
      if (parsed.rows.length === 0) {
        notify('error', 'Tidak ada baris data yang ditemukan pada file Excel tersebut.');
        return;
      }
      setImportPreview(parsed);
    } catch (err) {
      notify(
        'error',
        err instanceof Error ? err.message : 'Gagal membaca file Excel MTL DAMS.',
      );
    } finally {
      setIsParsingFile(false);
    }
  };

  const handleConfirmImport = async () => {
    if (!importPreview || importPreview.validRecords.length === 0) return;
    setIsImporting(true);
    try {
      const map = new Map<string, MtlDamsRecord>();
      records.forEach((r) => map.set(r.idMtl.trim().toLowerCase(), r));
      let addedCount = 0;
      let updatedCount = 0;
      for (const incoming of importPreview.validRecords) {
        const key = incoming.idMtl.trim().toLowerCase();
        const prev = map.get(key);
        if (prev) {
          updatedCount += 1;
          map.set(key, { ...incoming, id: prev.id });
        } else {
          addedCount += 1;
          map.set(key, incoming);
        }
      }
      const merged = Array.from(map.values());
      await onSaveRecords(merged);
      notify(
        'success',
        `Impor Excel selesai: ${addedCount} data baru ditambahkan, ${updatedCount} data diperbarui.`,
      );
      setImportPreview(null);
      setPage(1);
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Gagal menyimpan hasil impor Excel.');
    } finally {
      setIsImporting(false);
    }
  };

  const hasActiveFilter =
    searchText.trim() !== '' || statusFilter !== 'semua' || uicFilter !== 'Semua';

  const previewSummary = useMemo(() => {
    if (!importPreview) return { tambah: 0, perbarui: 0 };
    const seen = new Set<string>();
    let tambah = 0;
    let perbarui = 0;
    for (const r of importPreview.validRecords) {
      const key = r.idMtl.trim().toLowerCase();
      if (existingKeySet.has(key) || seen.has(key)) perbarui += 1;
      else tambah += 1;
      seen.add(key);
    }
    return { tambah, perbarui };
  }, [importPreview, existingKeySet]);

  return (
    <div className="space-y-4">
      <input
        ref={fileInputRef}
        type="file"
        accept=".xlsx,.xls,.csv"
        onChange={handleExcelFileChange}
        className="hidden"
        aria-hidden="true"
      />

      {/* Ringkasan KPI */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <div className="rounded-xl border border-[#E5EAF1] bg-white p-3.5 sm:p-4 dark:border-[#243B61] dark:bg-[#0F1F38]">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
              Total MTL DAMS
            </span>
            <ListChecks className="h-4 w-4 text-pintu-ink dark:text-pintu-accent-dark" />
          </div>
          <p className="mt-1.5 font-mono-tabular text-2xl font-bold text-slate-900 dark:text-white">
            {stats.total}
          </p>
          <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
            {stats.belum} belum dimulai
          </p>
        </div>

        <div className="rounded-xl border border-[#E5EAF1] bg-white p-3.5 sm:p-4 dark:border-[#243B61] dark:bg-[#0F1F38]">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
              Selesai
            </span>
            <CheckCircle2 className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
          </div>
          <p className="mt-1.5 font-mono-tabular text-2xl font-bold text-emerald-700 dark:text-emerald-300">
            {stats.selesai}
          </p>
          <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
            {stats.total > 0 ? `${Math.round((stats.selesai / stats.total) * 100)}% tuntas` : 'Belum ada data'}
          </p>
        </div>

        <div className="rounded-xl border border-[#E5EAF1] bg-white p-3.5 sm:p-4 dark:border-[#243B61] dark:bg-[#0F1F38]">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
              Dalam Proses
            </span>
            <Clock className="h-4 w-4 text-sky-600 dark:text-sky-400" />
          </div>
          <p className="mt-1.5 font-mono-tabular text-2xl font-bold text-sky-700 dark:text-sky-300">
            {stats.proses}
          </p>
          <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
            Sedang ditindaklanjuti
          </p>
        </div>

        <div className="rounded-xl border border-[#E5EAF1] bg-white p-3.5 sm:p-4 dark:border-[#243B61] dark:bg-[#0F1F38]">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
              Melewati Batas
            </span>
            <AlertTriangle className="h-4 w-4 text-rose-600 dark:text-rose-400" />
          </div>
          <p className="mt-1.5 font-mono-tabular text-2xl font-bold text-rose-700 dark:text-rose-300">
            {stats.overdue}
          </p>
          <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
            Perlu atensi segera
          </p>
        </div>
      </div>

      {/* Toolbar Aksi & Filter */}
      <div className="space-y-3 rounded-2xl border border-[#E5EAF1] bg-white p-3.5 sm:p-4 dark:border-[#243B61] dark:bg-[#0F1F38]">
        <div className="flex flex-col gap-2.5 lg:flex-row lg:items-center lg:justify-between">
          <div>
            <h2 className="font-display text-sm font-bold text-slate-900 sm:text-base dark:text-white">
              Daftar Tindak Lanjut MTL DAMS
            </h2>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              Kelola langsung melalui form input terstruktur atau unggah file Excel sesuai template resmi.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={downloadMtlDamsTemplateWorkbook}
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-[#E5EAF1] bg-[#F8FAFC] px-3 text-xs font-semibold text-slate-700 transition hover:bg-slate-100 whitespace-nowrap dark:border-[#243B61] dark:bg-[#0A162B] dark:text-slate-200 dark:hover:bg-[#152A4A]"
            >
              <FileSpreadsheet className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
              Unduh Template
            </button>

            {records.length > 0 && (
              <button
                type="button"
                onClick={() => exportMtlDamsWorkbook(filteredRecords.length > 0 ? filteredRecords : records)}
                className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-[#E5EAF1] bg-[#F8FAFC] px-3 text-xs font-semibold text-slate-700 transition hover:bg-slate-100 whitespace-nowrap dark:border-[#243B61] dark:bg-[#0A162B] dark:text-slate-200 dark:hover:bg-[#152A4A]"
              >
                <Download className="h-4 w-4 text-sky-600 dark:text-sky-400" />
                Ekspor .XLSX
              </button>
            )}

            {canManage && (
              <>
                <button
                  type="button"
                  onClick={handlePickExcel}
                  disabled={isParsingFile}
                  className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-emerald-300 bg-emerald-50 px-3.5 text-xs font-semibold text-emerald-800 transition hover:bg-emerald-100 disabled:opacity-60 whitespace-nowrap dark:border-emerald-700/70 dark:bg-emerald-950/50 dark:text-emerald-200 dark:hover:bg-emerald-900/50"
                >
                  {isParsingFile ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <FileUp className="h-4 w-4" />
                  )}
                  Unggah Excel MTL DAMS
                </button>
                <button
                  type="button"
                  onClick={openCreateModal}
                  className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg bg-pintu-primary px-3.5 text-xs font-semibold text-pintu-on-primary shadow-xs transition hover:bg-pintu-secondary whitespace-nowrap"
                >
                  <Plus className="h-4 w-4 text-pintu-accent" />
                  Tambah MTL DAMS
                </button>
              </>
            )}
          </div>
        </div>

        {/* Pencarian & Filter */}
        <div className="grid grid-cols-1 gap-2.5 border-t border-[#E5EAF1] pt-3 sm:grid-cols-12 dark:border-[#243B61]">
          <div className="relative sm:col-span-6">
            <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={searchText}
              onChange={(e) => {
                setSearchText(e.target.value);
                setPage(1);
              }}
              placeholder="Cari ID MTL, sumber, perihal, uraian, parameter, atau UIC..."
              aria-label="Cari data MTL DAMS"
              className="min-h-[40px] w-full rounded-lg border border-[#E5EAF1] bg-[#F8FAFC] py-2 pr-9 pl-9 text-xs text-slate-900 outline-none focus:border-pintu-primary dark:border-[#243B61] dark:bg-[#0A162B] dark:text-slate-100 dark:focus:border-pintu-accent"
            />
            {searchText && (
              <button
                type="button"
                onClick={() => {
                  setSearchText('');
                  setPage(1);
                }}
                aria-label="Bersihkan pencarian"
                className="absolute top-1/2 right-2 flex h-7 w-7 -translate-y-1/2 items-center justify-center rounded-md text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>

          <div className="sm:col-span-3">
            <select
              value={statusFilter}
              onChange={(e) => {
                setStatusFilter(e.target.value as StatusFilterKey);
                setPage(1);
              }}
              aria-label="Filter status progress MTL DAMS"
              className="min-h-[40px] w-full rounded-lg border border-[#E5EAF1] bg-[#F8FAFC] px-3 text-xs text-slate-900 outline-none focus:border-pintu-primary dark:border-[#243B61] dark:bg-[#0A162B] dark:text-slate-100 dark:focus:border-pintu-accent"
            >
              <option value="semua">Semua Status ({stats.total})</option>
              <option value="belum">Belum Dimulai ({stats.belum})</option>
              <option value="proses">Dalam Proses ({stats.proses})</option>
              <option value="selesai">Selesai ({stats.selesai})</option>
              <option value="overdue">Melewati Batas ({stats.overdue})</option>
            </select>
          </div>

          <div className="flex gap-2 sm:col-span-3">
            <select
              value={uicFilter}
              onChange={(e) => {
                setUicFilter(e.target.value);
                setPage(1);
              }}
              aria-label="Filter UIC Utama MTL DAMS"
              className="min-h-[40px] w-full rounded-lg border border-[#E5EAF1] bg-[#F8FAFC] px-3 text-xs text-slate-900 outline-none focus:border-pintu-primary dark:border-[#243B61] dark:bg-[#0A162B] dark:text-slate-100 dark:focus:border-pintu-accent"
            >
              <option value="Semua">Semua UIC Utama</option>
              {uicFilterOptions.map((u) => (
                <option key={u} value={u}>
                  {u}
                </option>
              ))}
            </select>
            {hasActiveFilter && (
              <button
                type="button"
                onClick={resetFilters}
                title="Reset filter"
                className="inline-flex h-[40px] shrink-0 items-center justify-center rounded-lg border border-[#E5EAF1] bg-white px-2.5 text-xs font-semibold text-slate-600 transition hover:bg-slate-50 dark:border-[#243B61] dark:bg-[#0A162B] dark:text-slate-300 dark:hover:bg-[#152A4A]"
              >
                Reset
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Konten Tabel / Kartu */}
      <div className="rounded-2xl border border-[#E5EAF1] bg-white p-3.5 sm:p-5 dark:border-[#243B61] dark:bg-[#0F1F38]">
        {filteredRecords.length === 0 ? (
          <div className="flex flex-col items-center justify-center px-4 py-12 text-center">
            <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-slate-100 text-slate-500 dark:bg-[#152A4A] dark:text-slate-300">
              <ListChecks className="h-6 w-6" />
            </div>
            <h3 className="mt-3 font-display text-sm font-bold text-slate-900 dark:text-white">
              {records.length === 0
                ? 'Belum ada data MTL DAMS'
                : 'Tidak ada data yang cocok dengan filter'}
            </h3>
            <p className="mt-1 max-w-md text-xs text-slate-500 dark:text-slate-400">
              {records.length === 0
                ? 'Tambahkan item tindak lanjut menggunakan form input atau unggah file Excel MTL DAMS sesuai template.'
                : 'Ubah kata kunci pencarian atau reset filter untuk melihat seluruh data MTL DAMS.'}
            </p>
            <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
              {records.length === 0 && canManage ? (
                <>
                  <button
                    type="button"
                    onClick={openCreateModal}
                    className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg bg-pintu-primary px-4 text-xs font-semibold text-pintu-on-primary transition hover:bg-pintu-secondary"
                  >
                    <Plus className="h-4 w-4 text-pintu-accent" />
                    Input MTL Pertama
                  </button>
                  <button
                    type="button"
                    onClick={handlePickExcel}
                    className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-emerald-300 bg-emerald-50 px-4 text-xs font-semibold text-emerald-800 transition hover:bg-emerald-100 dark:border-emerald-700/70 dark:bg-emerald-950/50 dark:text-emerald-200"
                  >
                    <FileUp className="h-4 w-4" />
                    Unggah Excel
                  </button>
                </>
              ) : (
                hasActiveFilter && (
                  <button
                    type="button"
                    onClick={resetFilters}
                    className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-[#E5EAF1] px-3.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-[#243B61] dark:text-slate-200 dark:hover:bg-[#152A4A]"
                  >
                    Reset Filter
                  </button>
                )
              )}
            </div>
          </div>
        ) : (
          <div className="space-y-4">
            {/* Desktop Table */}
            <div className="hidden overflow-x-auto md:block">
              <table className="w-full border-collapse text-left text-xs">
                <thead>
                  <tr className="border-b border-[#E5EAF1] text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:border-[#243B61] dark:text-slate-400">
                    <th className="py-2.5 pr-3 whitespace-nowrap">ID &amp; Sumber MTL</th>
                    <th className="py-2.5 pr-3 min-w-[220px]">Perihal &amp; Uraian</th>
                    <th className="py-2.5 pr-3 min-w-[160px]">Parameter Penyelesaian</th>
                    <th className="py-2.5 pr-3 whitespace-nowrap">UIC</th>
                    <th className="py-2.5 pr-3 whitespace-nowrap">Batas Waktu</th>
                    <th className="py-2.5 pr-3 whitespace-nowrap min-w-[150px]">Progress</th>
                    <th className="py-2.5 pr-3 whitespace-nowrap">Dokumen</th>
                    <th className="py-2.5 text-right whitespace-nowrap">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E5EAF1] dark:divide-[#1E3557]">
                  {paged.rows.map((rec) => {
                    const cat = resolveMtlProgressCategory(rec.progress);
                    const pct = extractMtlProgressPercent(rec.progress);
                    const overdue = isMtlOverdue(rec, todayIso);
                    const safeUrl = sanitizeMtlHttpUrl(rec.tautanDokumen);
                    return (
                      <tr
                        key={rec.id}
                        className="align-top transition hover:bg-[#F8FAFC] dark:hover:bg-[#152A4A]/40"
                      >
                        <td className="py-3 pr-3 whitespace-nowrap">
                          <div className="font-mono-tabular font-bold text-slate-900 dark:text-white">
                            {rec.idMtl}
                          </div>
                          <div className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                            {rec.sumberMtl}
                          </div>
                        </td>
                        <td className="py-3 pr-3 max-w-[280px]">
                          <div className="font-semibold text-slate-900 line-clamp-2 dark:text-white">
                            {rec.perihalMtl}
                          </div>
                          {rec.uraianMtl && (
                            <p className="mt-0.5 text-[11px] text-slate-500 line-clamp-2 dark:text-slate-400">
                              {rec.uraianMtl}
                            </p>
                          )}
                        </td>
                        <td className="py-3 pr-3 max-w-[220px] text-[11px] text-slate-600 dark:text-slate-300">
                          {rec.parameterPenyelesaian ? (
                            <p className="line-clamp-3">{rec.parameterPenyelesaian}</p>
                          ) : (
                            <span className="text-slate-400">-</span>
                          )}
                        </td>
                        <td className="py-3 pr-3 max-w-[180px]">
                          <div className="font-medium text-slate-800 dark:text-slate-200">
                            {rec.uicUtama || '-'}
                          </div>
                          {rec.uicPendukung && (
                            <div className="mt-0.5 text-[11px] text-slate-500 line-clamp-2 dark:text-slate-400">
                              Pendukung: {rec.uicPendukung}
                            </div>
                          )}
                        </td>
                        <td className="py-3 pr-3 whitespace-nowrap">
                          {rec.batasWaktu ? (
                            <div
                              className={`inline-flex items-center gap-1 font-mono-tabular ${
                                overdue
                                  ? 'font-bold text-rose-700 dark:text-rose-300'
                                  : 'text-slate-700 dark:text-slate-200'
                              }`}
                            >
                              <Calendar className="h-3.5 w-3.5 shrink-0" />
                              {formatTanggalIndo(rec.batasWaktu)}
                            </div>
                          ) : (
                            <span className="text-slate-400">-</span>
                          )}
                          {overdue && (
                            <div className="mt-0.5 text-[10px] font-semibold text-rose-600 dark:text-rose-400">
                              Melewati batas
                            </div>
                          )}
                        </td>
                        <td className="py-3 pr-3">
                          <span
                            className={`inline-flex rounded-md px-2 py-0.5 text-[11px] font-semibold ${resolveMtlProgressBadgeClass(cat, overdue)}`}
                          >
                            {rec.progress}
                          </span>
                          {pct !== null && (
                            <div className="mt-1.5 flex items-center gap-1.5">
                              <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-slate-200 dark:bg-[#1E3557]">
                                <div
                                  className={`h-full rounded-full transition-all ${PROGRESS_BAR_CLASS[cat]}`}
                                  style={{ width: `${pct}%` }}
                                />
                              </div>
                              <span className="font-mono-tabular text-[10px] font-semibold text-slate-500 dark:text-slate-400">
                                {pct}%
                              </span>
                            </div>
                          )}
                        </td>
                        <td className="py-3 pr-3 whitespace-nowrap">
                          {safeUrl ? (
                            <a
                              href={safeUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 rounded-md border border-[#E5EAF1] bg-[#F8FAFC] px-2.5 py-1 text-[11px] font-semibold text-pintu-ink transition hover:border-pintu-primary dark:border-[#243B61] dark:bg-[#0A162B] dark:text-pintu-accent-dark dark:hover:border-pintu-accent"
                            >
                              <ExternalLink className="h-3 w-3" />
                              Buka
                            </a>
                          ) : (
                            <span className="text-slate-400">-</span>
                          )}
                        </td>
                        <td className="py-3 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => setDetailRecord(rec)}
                              title="Lihat detail MTL"
                              aria-label={`Lihat detail ${rec.idMtl}`}
                              className="flex h-8 w-8 items-center justify-center rounded-lg border border-[#E5EAF1] text-slate-600 transition hover:bg-slate-100 hover:text-slate-900 dark:border-[#243B61] dark:text-slate-300 dark:hover:bg-[#152A4A] dark:hover:text-white"
                            >
                              <Eye className="h-3.5 w-3.5" />
                            </button>
                            {canManage && (
                              <>
                                <button
                                  type="button"
                                  onClick={() => openEditModal(rec)}
                                  title="Ubah MTL"
                                  aria-label={`Ubah ${rec.idMtl}`}
                                  className="flex h-8 w-8 items-center justify-center rounded-lg border border-[#E5EAF1] text-slate-600 transition hover:bg-slate-100 hover:text-pintu-ink dark:border-[#243B61] dark:text-slate-300 dark:hover:bg-[#152A4A] dark:hover:text-pintu-accent"
                                >
                                  <Pencil className="h-3.5 w-3.5" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setDeletingRecord(rec)}
                                  title="Hapus MTL"
                                  aria-label={`Hapus ${rec.idMtl}`}
                                  className="flex h-8 w-8 items-center justify-center rounded-lg border border-[#E5EAF1] text-rose-600 transition hover:bg-rose-50 dark:border-[#243B61] dark:text-rose-400 dark:hover:bg-rose-950/50"
                                >
                                  <Trash2 className="h-3.5 w-3.5" />
                                </button>
                              </>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {/* Mobile Cards */}
            <div className="space-y-2.5 md:hidden">
              {paged.rows.map((rec) => {
                const cat = resolveMtlProgressCategory(rec.progress);
                const pct = extractMtlProgressPercent(rec.progress);
                const overdue = isMtlOverdue(rec, todayIso);
                const safeUrl = sanitizeMtlHttpUrl(rec.tautanDokumen);
                return (
                  <div
                    key={rec.id}
                    className="space-y-2.5 rounded-xl border border-[#E5EAF1] bg-[#F8FAFC] p-3.5 dark:border-[#243B61] dark:bg-[#0A162B]"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="font-mono-tabular text-xs font-bold text-slate-900 dark:text-white">
                          {rec.idMtl}
                        </p>
                        <p className="text-[11px] text-slate-500 dark:text-slate-400">
                          {rec.sumberMtl}
                        </p>
                      </div>
                      <span
                        className={`shrink-0 rounded-md px-2 py-0.5 text-[11px] font-semibold ${resolveMtlProgressBadgeClass(cat, overdue)}`}
                      >
                        {rec.progress}
                      </span>
                    </div>

                    <div>
                      <p className="text-xs font-semibold text-slate-900 dark:text-white">
                        {rec.perihalMtl}
                      </p>
                      {rec.uraianMtl && (
                        <p className="mt-0.5 text-[11px] text-slate-500 line-clamp-2 dark:text-slate-400">
                          {rec.uraianMtl}
                        </p>
                      )}
                    </div>

                    {pct !== null && (
                      <div className="flex items-center gap-2">
                        <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-slate-200 dark:bg-[#1E3557]">
                          <div
                            className={`h-full rounded-full ${PROGRESS_BAR_CLASS[cat]}`}
                            style={{ width: `${pct}%` }}
                          />
                        </div>
                        <span className="font-mono-tabular text-[10px] font-semibold text-slate-500 dark:text-slate-400">
                          {pct}%
                        </span>
                      </div>
                    )}

                    <div className="grid grid-cols-2 gap-2 text-[11px] text-slate-600 dark:text-slate-300">
                      <div>
                        <span className="text-slate-400">UIC Utama:</span>{' '}
                        <span className="font-medium">{rec.uicUtama || '-'}</span>
                      </div>
                      <div className={overdue ? 'font-semibold text-rose-600 dark:text-rose-400' : ''}>
                        <span className={overdue ? '' : 'text-slate-400'}>Batas:</span>{' '}
                        {rec.batasWaktu ? formatTanggalIndo(rec.batasWaktu) : '-'}
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 border-t border-[#E5EAF1] pt-2.5 dark:border-[#1E3557]">
                      <button
                        type="button"
                        onClick={() => setDetailRecord(rec)}
                        className="inline-flex min-h-[36px] flex-1 items-center justify-center gap-1 rounded-lg border border-[#E5EAF1] bg-white px-2.5 text-[11px] font-semibold text-slate-700 dark:border-[#243B61] dark:bg-[#0F1F38] dark:text-slate-200"
                      >
                        <Eye className="h-3.5 w-3.5" />
                        Detail
                      </button>
                      {safeUrl && (
                        <a
                          href={safeUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex min-h-[36px] flex-1 items-center justify-center gap-1 rounded-lg border border-[#E5EAF1] bg-white px-2.5 text-[11px] font-semibold text-pintu-ink dark:border-[#243B61] dark:bg-[#0F1F38] dark:text-pintu-accent-dark"
                        >
                          <ExternalLink className="h-3.5 w-3.5" />
                          Dokumen
                        </a>
                      )}
                      {canManage && (
                        <>
                          <button
                            type="button"
                            onClick={() => openEditModal(rec)}
                            aria-label={`Ubah ${rec.idMtl}`}
                            className="inline-flex h-[36px] w-[36px] items-center justify-center rounded-lg border border-[#E5EAF1] bg-white text-slate-700 dark:border-[#243B61] dark:bg-[#0F1F38] dark:text-slate-200"
                          >
                            <Pencil className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setDeletingRecord(rec)}
                            aria-label={`Hapus ${rec.idMtl}`}
                            className="inline-flex h-[36px] w-[36px] items-center justify-center rounded-lg border border-[#E5EAF1] bg-white text-rose-600 dark:border-[#243B61] dark:bg-[#0F1F38] dark:text-rose-400"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>

            <PaginationControls
              page={paged.safePage}
              totalPages={paged.totalPages}
              totalItems={filteredRecords.length}
              onPageChange={setPage}
            />
          </div>
        )}
      </div>

      {/* Modal Form Input Tambah / Ubah MTL DAMS */}
      <ModalShell
        open={formOpen}
        onClose={() => !isSaving && setFormOpen(false)}
        title={editingRecord ? `Ubah MTL DAMS — ${editingRecord.idMtl}` : 'Tambah Data MTL DAMS'}
        subtitle="Isi formulir Matriks Tindak Lanjut (MTL) DAMS secara lengkap."
        maxWidthClass="max-w-3xl"
      >
        <form onSubmit={handleSubmitForm} className="space-y-4">
          <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-200">
                1. ID MTL <span className="text-rose-600">*</span>
              </label>
              <input
                type="text"
                required
                value={formState.idMtl}
                onChange={(e) => setFormState((s) => ({ ...s, idMtl: e.target.value }))}
                placeholder="Contoh: DAMS-2026-001"
                className="min-h-[40px] w-full rounded-lg border border-[#E5EAF1] bg-[#F8FAFC] px-3 text-xs text-slate-900 outline-none focus:border-pintu-primary dark:border-[#243B61] dark:bg-[#091830] dark:text-white dark:focus:border-pintu-accent"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-200">
                2. Sumber MTL <span className="text-rose-600">*</span>
              </label>
              <input
                type="text"
                required
                value={formState.sumberMtl}
                onChange={(e) => setFormState((s) => ({ ...s, sumberMtl: e.target.value }))}
                placeholder="Contoh: Kantor Pusat DJPb / Itjen Kemenkeu"
                className="min-h-[40px] w-full rounded-lg border border-[#E5EAF1] bg-[#F8FAFC] px-3 text-xs text-slate-900 outline-none focus:border-pintu-primary dark:border-[#243B61] dark:bg-[#091830] dark:text-white dark:focus:border-pintu-accent"
              />
            </div>
          </div>

          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-200">
              3. Perihal MTL <span className="text-rose-600">*</span>
            </label>
            <input
              type="text"
              required
              value={formState.perihalMtl}
              onChange={(e) => setFormState((s) => ({ ...s, perihalMtl: e.target.value }))}
              placeholder="Ringkasan pokok tindak lanjut MTL DAMS"
              className="min-h-[40px] w-full rounded-lg border border-[#E5EAF1] bg-[#F8FAFC] px-3 text-xs text-slate-900 outline-none focus:border-pintu-primary dark:border-[#243B61] dark:bg-[#091830] dark:text-white dark:focus:border-pintu-accent"
            />
          </div>

          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-200">
              4. Uraian MTL
            </label>
            <textarea
              rows={3}
              value={formState.uraianMtl}
              onChange={(e) => setFormState((s) => ({ ...s, uraianMtl: e.target.value }))}
              placeholder="Penjelasan rinci rekomendasi atau tindak lanjut yang harus dipenuhi"
              className="w-full rounded-lg border border-[#E5EAF1] bg-[#F8FAFC] px-3 py-2 text-xs text-slate-900 outline-none focus:border-pintu-primary dark:border-[#243B61] dark:bg-[#091830] dark:text-white dark:focus:border-pintu-accent"
            />
          </div>

          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-200">
              5. Parameter Penyelesaian
            </label>
            <textarea
              rows={2}
              value={formState.parameterPenyelesaian}
              onChange={(e) =>
                setFormState((s) => ({ ...s, parameterPenyelesaian: e.target.value }))
              }
              placeholder="Kriteria atau eviden yang harus dipenuhi agar MTL dinyatakan selesai"
              className="w-full rounded-lg border border-[#E5EAF1] bg-[#F8FAFC] px-3 py-2 text-xs text-slate-900 outline-none focus:border-pintu-primary dark:border-[#243B61] dark:bg-[#091830] dark:text-white dark:focus:border-pintu-accent"
            />
          </div>

          <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-200">
                6. UIC Utama
              </label>
              <input
                type="text"
                list="mtl-dams-uic-list"
                value={formState.uicUtama}
                onChange={(e) => setFormState((s) => ({ ...s, uicUtama: e.target.value }))}
                placeholder="Pilih atau ketik unit penanggung jawab"
                className="min-h-[40px] w-full rounded-lg border border-[#E5EAF1] bg-[#F8FAFC] px-3 text-xs text-slate-900 outline-none focus:border-pintu-primary dark:border-[#243B61] dark:bg-[#091830] dark:text-white dark:focus:border-pintu-accent"
              />
              <datalist id="mtl-dams-uic-list">
                {unitSuggestions.map((u) => (
                  <option key={u} value={u} />
                ))}
              </datalist>
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-200">
                7. UIC Pendukung
              </label>
              <input
                type="text"
                value={formState.uicPendukung}
                onChange={(e) => setFormState((s) => ({ ...s, uicPendukung: e.target.value }))}
                placeholder="Pisahkan dengan koma jika lebih dari satu"
                className="min-h-[40px] w-full rounded-lg border border-[#E5EAF1] bg-[#F8FAFC] px-3 text-xs text-slate-900 outline-none focus:border-pintu-primary dark:border-[#243B61] dark:bg-[#091830] dark:text-white dark:focus:border-pintu-accent"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-200">
                8. Batas Waktu
              </label>
              <input
                type="date"
                value={formState.batasWaktu}
                onChange={(e) => setFormState((s) => ({ ...s, batasWaktu: e.target.value }))}
                className="min-h-[40px] w-full rounded-lg border border-[#E5EAF1] bg-[#F8FAFC] px-3 text-xs text-slate-900 outline-none focus:border-pintu-primary dark:border-[#243B61] dark:bg-[#091830] dark:text-white dark:focus:border-pintu-accent"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-200">
                9. Progress
              </label>
              <input
                type="text"
                list="mtl-dams-progress-presets"
                value={formState.progress}
                onChange={(e) => setFormState((s) => ({ ...s, progress: e.target.value }))}
                placeholder="Contoh: Dalam Proses atau 75%"
                className="min-h-[40px] w-full rounded-lg border border-[#E5EAF1] bg-[#F8FAFC] px-3 text-xs text-slate-900 outline-none focus:border-pintu-primary dark:border-[#243B61] dark:bg-[#091830] dark:text-white dark:focus:border-pintu-accent"
              />
              <datalist id="mtl-dams-progress-presets">
                {MTL_PROGRESS_PRESETS.map((p) => (
                  <option key={p} value={p} />
                ))}
              </datalist>
              <div className="mt-1.5 flex flex-wrap gap-1.5">
                {MTL_PROGRESS_PRESETS.map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => setFormState((s) => ({ ...s, progress: preset }))}
                    className={`rounded-md border px-2 py-0.5 text-[10px] font-semibold transition ${
                      formState.progress === preset
                        ? 'border-pintu-primary bg-pintu-primary text-pintu-on-primary dark:border-pintu-accent dark:bg-pintu-accent dark:text-pintu-on-accent'
                        : 'border-[#E5EAF1] bg-white text-slate-600 hover:bg-slate-50 dark:border-[#243B61] dark:bg-[#091830] dark:text-slate-300'
                    }`}
                  >
                    {preset}
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-200">
              10. Tautan Dokumen Pendukung
            </label>
            <input
              type="url"
              value={formState.tautanDokumen}
              onChange={(e) => setFormState((s) => ({ ...s, tautanDokumen: e.target.value }))}
              placeholder="https://... (opsional)"
              className="min-h-[40px] w-full rounded-lg border border-[#E5EAF1] bg-[#F8FAFC] px-3 text-xs text-slate-900 outline-none focus:border-pintu-primary dark:border-[#243B61] dark:bg-[#091830] dark:text-white dark:focus:border-pintu-accent"
            />
            <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
              Opsional. Hanya menerima URL valid diawali https:// atau http://.
            </p>
          </div>

          <div className="flex flex-wrap items-center justify-end gap-2 border-t border-[#E5EAF1] pt-4 dark:border-[#1E3557]">
            <button
              type="button"
              disabled={isSaving}
              onClick={() => setFormOpen(false)}
              className="min-h-[40px] rounded-lg border border-[#E5EAF1] bg-white px-4 text-xs font-semibold text-slate-700 transition hover:bg-slate-50 dark:border-[#243B61] dark:bg-[#091830] dark:text-slate-200"
            >
              Batal
            </button>
            <button
              type="submit"
              disabled={isSaving}
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg bg-pintu-primary px-5 text-xs font-semibold text-pintu-on-primary shadow-xs transition hover:bg-pintu-secondary disabled:opacity-60"
            >
              {isSaving && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              {editingRecord ? 'Simpan Perubahan' : 'Simpan Data MTL'}
            </button>
          </div>
        </form>
      </ModalShell>

      {/* Modal Detail MTL DAMS */}
      <ModalShell
        open={Boolean(detailRecord)}
        onClose={() => setDetailRecord(null)}
        title={detailRecord ? `Detail MTL DAMS — ${detailRecord.idMtl}` : 'Detail MTL DAMS'}
        subtitle={detailRecord?.sumberMtl}
        maxWidthClass="max-w-2xl"
      >
        {detailRecord && (() => {
          const cat = resolveMtlProgressCategory(detailRecord.progress);
          const overdue = isMtlOverdue(detailRecord, todayIso);
          const safeUrl = sanitizeMtlHttpUrl(detailRecord.tautanDokumen);
          return (
            <div className="space-y-4 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#E5EAF1] bg-[#F8FAFC] p-3.5 dark:border-[#243B61] dark:bg-[#091830]">
                <div>
                  <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                    Progress Saat Ini
                  </span>
                  <div className="mt-1">
                    <span
                      className={`inline-flex rounded-md px-2.5 py-0.5 text-xs font-semibold ${resolveMtlProgressBadgeClass(cat, overdue)}`}
                    >
                      {detailRecord.progress}
                    </span>
                  </div>
                </div>
                <div className="text-right">
                  <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                    Batas Waktu
                  </span>
                  <div
                    className={`mt-1 font-mono-tabular font-bold ${
                      overdue ? 'text-rose-700 dark:text-rose-300' : 'text-slate-900 dark:text-white'
                    }`}
                  >
                    {detailRecord.batasWaktu ? formatTanggalIndo(detailRecord.batasWaktu) : '-'}
                  </div>
                </div>
              </div>

              <dl className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div className="sm:col-span-2">
                  <dt className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                    Perihal MTL
                  </dt>
                  <dd className="mt-0.5 text-sm font-bold text-slate-900 dark:text-white">
                    {detailRecord.perihalMtl}
                  </dd>
                </div>
                <div className="sm:col-span-2">
                  <dt className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                    Uraian MTL
                  </dt>
                  <dd className="mt-0.5 whitespace-pre-wrap text-slate-700 dark:text-slate-200">
                    {detailRecord.uraianMtl || '-'}
                  </dd>
                </div>
                <div className="sm:col-span-2">
                  <dt className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                    Parameter Penyelesaian
                  </dt>
                  <dd className="mt-0.5 whitespace-pre-wrap text-slate-700 dark:text-slate-200">
                    {detailRecord.parameterPenyelesaian || '-'}
                  </dd>
                </div>
                <div>
                  <dt className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                    UIC Utama
                  </dt>
                  <dd className="mt-0.5 font-medium text-slate-900 dark:text-white">
                    {detailRecord.uicUtama || '-'}
                  </dd>
                </div>
                <div>
                  <dt className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                    UIC Pendukung
                  </dt>
                  <dd className="mt-0.5 text-slate-700 dark:text-slate-200">
                    {detailRecord.uicPendukung || '-'}
                  </dd>
                </div>
                <div className="sm:col-span-2">
                  <dt className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                    Tautan Dokumen Pendukung
                  </dt>
                  <dd className="mt-1">
                    {safeUrl ? (
                      <a
                        href={safeUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1.5 rounded-lg border border-[#E5EAF1] bg-[#F8FAFC] px-3 py-2 text-xs font-semibold text-pintu-ink transition hover:border-pintu-primary dark:border-[#243B61] dark:bg-[#091830] dark:text-pintu-accent-dark"
                      >
                        <ExternalLink className="h-3.5 w-3.5 shrink-0" />
                        <span className="break-all">{safeUrl}</span>
                      </a>
                    ) : (
                      <span className="text-slate-400">Tidak ada tautan</span>
                    )}
                  </dd>
                </div>
              </dl>

              <div className="flex items-center justify-end gap-2 border-t border-[#E5EAF1] pt-3 dark:border-[#1E3557]">
                {canManage && (
                  <button
                    type="button"
                    onClick={() => {
                      const target = detailRecord;
                      setDetailRecord(null);
                      openEditModal(target);
                    }}
                    className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg bg-pintu-primary px-4 text-xs font-semibold text-pintu-on-primary transition hover:bg-pintu-secondary"
                  >
                    <Pencil className="h-3.5 w-3.5" />
                    Ubah Data
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setDetailRecord(null)}
                  className="min-h-[38px] rounded-lg border border-[#E5EAF1] px-4 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-[#243B61] dark:text-slate-200 dark:hover:bg-[#152A4A]"
                >
                  Tutup
                </button>
              </div>
            </div>
          );
        })()}
      </ModalShell>

      {/* Modal Preview Impor Excel */}
      <ModalShell
        open={Boolean(importPreview)}
        onClose={() => !isImporting && setImportPreview(null)}
        title="Pratinjau Impor Excel MTL DAMS"
        subtitle={importPreview ? `Sheet: ${importPreview.sheetName}` : undefined}
        maxWidthClass="max-w-4xl"
      >
        {importPreview && (
          <div className="space-y-4">
            <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
              <div className="rounded-lg border border-[#E5EAF1] bg-[#F8FAFC] p-3 dark:border-[#243B61] dark:bg-[#091830]">
                <div className="text-[11px] text-slate-500 dark:text-slate-400">Baris Terbaca</div>
                <div className="mt-0.5 font-mono-tabular text-lg font-bold text-slate-900 dark:text-white">
                  {importPreview.rows.length}
                </div>
              </div>
              <div className="rounded-lg border border-emerald-200 bg-emerald-50 p-3 dark:border-emerald-800/60 dark:bg-emerald-950/40">
                <div className="text-[11px] text-emerald-700 dark:text-emerald-300">Data Baru</div>
                <div className="mt-0.5 font-mono-tabular text-lg font-bold text-emerald-800 dark:text-emerald-200">
                  {previewSummary.tambah}
                </div>
              </div>
              <div className="rounded-lg border border-sky-200 bg-sky-50 p-3 dark:border-sky-800/60 dark:bg-sky-950/40">
                <div className="text-[11px] text-sky-700 dark:text-sky-300">Perbarui ID MTL</div>
                <div className="mt-0.5 font-mono-tabular text-lg font-bold text-sky-800 dark:text-sky-200">
                  {previewSummary.perbarui}
                </div>
              </div>
              <div className="rounded-lg border border-rose-200 bg-rose-50 p-3 dark:border-rose-800/60 dark:bg-rose-950/40">
                <div className="text-[11px] text-rose-700 dark:text-rose-300">Baris Bermasalah</div>
                <div className="mt-0.5 font-mono-tabular text-lg font-bold text-rose-800 dark:text-rose-200">
                  {importPreview.errorCount}
                </div>
              </div>
            </div>

            <div className="max-h-[340px] overflow-auto rounded-xl border border-[#E5EAF1] dark:border-[#243B61]">
              <table className="w-full border-collapse text-left text-xs">
                <thead className="sticky top-0 bg-slate-100 text-[11px] font-semibold text-slate-600 dark:bg-[#152A4A] dark:text-slate-200">
                  <tr>
                    <th className="px-3 py-2 whitespace-nowrap">Baris</th>
                    <th className="px-3 py-2 whitespace-nowrap">Aksi</th>
                    <th className="px-3 py-2 whitespace-nowrap">ID MTL</th>
                    <th className="px-3 py-2 whitespace-nowrap">Sumber</th>
                    <th className="px-3 py-2 min-w-[180px]">Perihal</th>
                    <th className="px-3 py-2 whitespace-nowrap">Batas Waktu</th>
                    <th className="px-3 py-2 whitespace-nowrap">Progress</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E5EAF1] dark:divide-[#1E3557]">
                  {importPreview.rows.map((row) => {
                    const isUpdate =
                      row.isValid &&
                      existingKeySet.has(row.rawPreview.idMtl.trim().toLowerCase());
                    return (
                      <tr
                        key={row.rowNumber}
                        className={row.isValid ? '' : 'bg-rose-50/70 dark:bg-rose-950/30'}
                      >
                        <td className="px-3 py-2 font-mono-tabular text-slate-500">
                          {row.rowNumber}
                        </td>
                        <td className="px-3 py-2 whitespace-nowrap">
                          {!row.isValid ? (
                            <span className="rounded bg-rose-100 px-1.5 py-0.5 text-[10px] font-semibold text-rose-800 dark:bg-rose-900/60 dark:text-rose-200">
                              Error
                            </span>
                          ) : isUpdate ? (
                            <span className="rounded bg-sky-100 px-1.5 py-0.5 text-[10px] font-semibold text-sky-800 dark:bg-sky-900/60 dark:text-sky-200">
                              Perbarui
                            </span>
                          ) : (
                            <span className="rounded bg-emerald-100 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-800 dark:bg-emerald-900/60 dark:text-emerald-200">
                              Baru
                            </span>
                          )}
                        </td>
                        <td className="px-3 py-2 font-mono-tabular font-semibold">
                          {row.rawPreview.idMtl || '-'}
                        </td>
                        <td className="px-3 py-2">{row.rawPreview.sumberMtl || '-'}</td>
                        <td className="px-3 py-2">
                          <div>{row.rawPreview.perihalMtl || '-'}</div>
                          {row.errors.length > 0 && (
                            <div className="mt-0.5 text-[11px] font-medium text-rose-700 dark:text-rose-300">
                              {row.errors.join(' · ')}
                            </div>
                          )}
                        </td>
                        <td className="px-3 py-2 font-mono-tabular whitespace-nowrap">
                          {row.rawPreview.batasWaktu || '-'}
                        </td>
                        <td className="px-3 py-2 whitespace-nowrap">
                          {row.rawPreview.progress || '-'}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {importPreview.errorCount > 0 && (
              <p className="text-[11px] text-amber-700 dark:text-amber-300">
                Baris bermasalah akan dilewati otomatis. Hanya {importPreview.validRecords.length}{' '}
                data valid yang akan disimpan.
              </p>
            )}

            <div className="flex flex-wrap items-center justify-end gap-2 border-t border-[#E5EAF1] pt-3 dark:border-[#1E3557]">
              <button
                type="button"
                disabled={isImporting}
                onClick={() => setImportPreview(null)}
                className="min-h-[40px] rounded-lg border border-[#E5EAF1] bg-white px-4 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-[#243B61] dark:bg-[#091830] dark:text-slate-200"
              >
                Batal
              </button>
              <button
                type="button"
                disabled={isImporting || importPreview.validRecords.length === 0}
                onClick={handleConfirmImport}
                className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg bg-emerald-600 px-5 text-xs font-semibold text-white transition hover:bg-emerald-700 disabled:opacity-50"
              >
                {isImporting && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                Simpan {importPreview.validRecords.length} Data Valid
              </button>
            </div>
          </div>
        )}
      </ModalShell>

      {/* Modal Konfirmasi Hapus */}
      <ModalShell
        open={Boolean(deletingRecord)}
        onClose={() => !isDeleting && setDeletingRecord(null)}
        title="Hapus Data MTL DAMS"
        maxWidthClass="max-w-md"
      >
        {deletingRecord && (
          <div className="space-y-4 text-xs">
            <p className="text-slate-700 dark:text-slate-200">
              Apakah Anda yakin ingin menghapus data MTL DAMS{' '}
              <strong className="font-mono-tabular">{deletingRecord.idMtl}</strong> (
              {deletingRecord.perihalMtl})?
            </p>
            <div className="flex items-center justify-end gap-2 border-t border-[#E5EAF1] pt-3 dark:border-[#1E3557]">
              <button
                type="button"
                disabled={isDeleting}
                onClick={() => setDeletingRecord(null)}
                className="min-h-[38px] rounded-lg border border-[#E5EAF1] px-4 font-semibold text-slate-700 hover:bg-slate-50 dark:border-[#243B61] dark:text-slate-200"
              >
                Batal
              </button>
              <button
                type="button"
                disabled={isDeleting}
                onClick={handleConfirmDelete}
                className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg bg-rose-600 px-4 font-semibold text-white transition hover:bg-rose-700 disabled:opacity-60"
              >
                {isDeleting && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                Hapus
              </button>
            </div>
          </div>
        )}
      </ModalShell>
    </div>
  );
};

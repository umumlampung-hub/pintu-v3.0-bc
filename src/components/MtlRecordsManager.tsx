import React, { useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowUpDown,
  Calendar,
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
import type { UnitKerja } from '../types/pintu';
import { formatTanggalIndo, getTodayWib, paginateList } from '../utils/formatters';
import {
  MTL_PROGRESS_PRESETS,
  extractMtlProgressPercent,
  isMtlOverdue,
  resolveMtlProgressCategory,
  sanitizeMtlHttpUrl,
  type MtlProgressCategory,
} from '../utils/mtlDamsExcel';
import { ModalShell, PaginationControls } from './CommonUI';

export interface MtlNormalizedRecord {
  id: string;
  idMtl: string;
  sumberMtl: string;
  perihalMtl: string;
  detailText: string; // Uraian MTL (DAMS) or Tindak Lanjut MTL (DKRO)
  parameterPenyelesaian: string;
  uicUtama: string;
  uicPendukung?: string;
  batasWaktu?: string;
  progress: string;
  tautanDokumen?: string;
  updatedAt: string;
}

export interface MtlNormalizedImportRow {
  rowNumber: number;
  record: MtlNormalizedRecord | null;
  rawPreview: {
    idMtl: string;
    sumberMtl: string;
    perihalMtl: string;
    batasWaktu: string;
    progress: string;
  };
  errors: string[];
  isValid: boolean;
}

export interface MtlNormalizedImportResult {
  rows: MtlNormalizedImportRow[];
  validRecords: MtlNormalizedRecord[];
  errorCount: number;
  sheetName: string;
}

export interface MtlManagerConfig {
  shortName: string;
  idPrefix: string;
  icon: React.FC<{ className?: string }>;
  emptyTitle: string;
  emptySubtitle: string;
  searchPlaceholder: string;
  detailFieldLabel: string;
  detailFieldShort: string;
  detailFieldPlaceholder: string;
  progressFieldLabel: string;
  urlFieldLabel: string;
  idPlaceholder: string;
  sumberPlaceholder: string;
  perihalPlaceholder: string;
  formSubtitle: string;
  importTitle: string;
  deleteTitle: string;
  templateFileHint: string;
}

interface MtlRecordsManagerProps {
  config: MtlManagerConfig;
  records: MtlNormalizedRecord[];
  unitKerja: UnitKerja[];
  canManage: boolean;
  onSaveRecords: (next: MtlNormalizedRecord[]) => Promise<void>;
  onParseFile: (file: File) => Promise<MtlNormalizedImportResult>;
  onDownloadTemplate: () => void;
  onExportWorkbook: (rows: MtlNormalizedRecord[]) => void;
  notify: (type: 'success' | 'error' | 'info', message: string) => void;
}

interface MtlFormState {
  idMtl: string;
  sumberMtl: string;
  perihalMtl: string;
  detailText: string;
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
  detailText: '',
  parameterPenyelesaian: '',
  uicUtama: '',
  uicPendukung: '',
  batasWaktu: '',
  progress: 'Belum Dimulai',
  tautanDokumen: '',
};

type StatusFilterKey = 'semua' | 'overdue' | 'belum' | 'proses' | 'selesai';
type SortModeKey = 'prioritas' | 'deadline' | 'id' | 'terbaru';
type PreviewTabKey = 'semua' | 'baru' | 'perbarui' | 'error';

const STATUS_DOT_CLASS: Record<MtlProgressCategory | 'overdue', string> = {
  selesai: 'bg-emerald-500 dark:bg-emerald-400',
  overdue: 'bg-rose-500 dark:bg-rose-400',
  proses: 'bg-sky-500 dark:bg-sky-400',
  belum: 'bg-slate-400 dark:bg-slate-500',
};

const STATUS_TEXT_CLASS: Record<MtlProgressCategory | 'overdue', string> = {
  selesai: 'text-emerald-700 dark:text-emerald-300',
  overdue: 'text-rose-700 dark:text-rose-300',
  proses: 'text-sky-700 dark:text-sky-300',
  belum: 'text-slate-600 dark:text-slate-300',
};

const CARD_ACCENT_BORDER_CLASS: Record<MtlProgressCategory | 'overdue', string> = {
  selesai: 'border-l-emerald-500 dark:border-l-emerald-400',
  overdue: 'border-l-rose-500 dark:border-l-rose-400',
  proses: 'border-l-sky-500 dark:border-l-sky-400',
  belum: 'border-l-slate-300 dark:border-l-slate-600',
};

function getDeadlineHint(
  batasWaktu: string | undefined,
  category: MtlProgressCategory,
  todayIso: string,
): { label: string; isUrgent: boolean; isOverdue: boolean } | null {
  if (!batasWaktu || !/^\d{4}-\d{2}-\d{2}$/.test(batasWaktu)) return null;
  if (category === 'selesai') return null;
  const targetMs = new Date(`${batasWaktu}T00:00:00Z`).getTime();
  const todayMs = new Date(`${todayIso}T00:00:00Z`).getTime();
  if (Number.isNaN(targetMs) || Number.isNaN(todayMs)) return null;
  const diffDays = Math.round((targetMs - todayMs) / 86400000);
  if (diffDays < 0) {
    return { label: `Telat ${Math.abs(diffDays)} hari`, isUrgent: true, isOverdue: true };
  }
  if (diffDays === 0) {
    return { label: 'Jatuh tempo hari ini', isUrgent: true, isOverdue: false };
  }
  if (diffDays <= 7) {
    return { label: `Sisa ${diffDays} hari`, isUrgent: true, isOverdue: false };
  }
  return { label: `Sisa ${diffDays} hari`, isUrgent: false, isOverdue: false };
}

function resolveVisualTone(
  record: Pick<MtlNormalizedRecord, 'batasWaktu' | 'progress'>,
  todayIso: string,
): { tone: MtlProgressCategory | 'overdue'; cat: MtlProgressCategory; overdue: boolean } {
  const cat = resolveMtlProgressCategory(record.progress);
  const overdue = isMtlOverdue(record, todayIso);
  if (cat === 'selesai') return { tone: 'selesai', cat, overdue: false };
  if (overdue) return { tone: 'overdue', cat, overdue: true };
  return { tone: cat, cat, overdue: false };
}

export const MtlRecordsManager: React.FC<MtlRecordsManagerProps> = ({
  config,
  records,
  unitKerja,
  canManage,
  onSaveRecords,
  onParseFile,
  onDownloadTemplate,
  onExportWorkbook,
  notify,
}) => {
  const todayIso = useMemo(() => getTodayWib(), []);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const Icon = config.icon || ListChecks;

  const [searchText, setSearchText] = useState('');
  const [statusFilter, setStatusFilter] = useState<StatusFilterKey>('semua');
  const [uicFilter, setUicFilter] = useState('Semua');
  const [sortMode, setSortMode] = useState<SortModeKey>('prioritas');
  const [page, setPage] = useState(1);

  const [formOpen, setFormOpen] = useState(false);
  const [editingRecord, setEditingRecord] = useState<MtlNormalizedRecord | null>(null);
  const [formState, setFormState] = useState<MtlFormState>(EMPTY_FORM);
  const [isSaving, setIsSaving] = useState(false);

  const [detailRecord, setDetailRecord] = useState<MtlNormalizedRecord | null>(null);
  const [deletingRecord, setDeletingRecord] = useState<MtlNormalizedRecord | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);

  const [importPreview, setImportPreview] = useState<MtlNormalizedImportResult | null>(null);
  const [previewTab, setPreviewTab] = useState<PreviewTabKey>('semua');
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
    const completionPct = records.length > 0 ? Math.round((selesai / records.length) * 100) : 0;
    const processPct = records.length > 0 ? Math.round((proses / records.length) * 100) : 0;
    const pendingPct = Math.max(0, 100 - completionPct - processPct);
    return { total: records.length, selesai, proses, belum, overdue, completionPct, processPct, pendingPct };
  }, [records, todayIso]);

  const filteredRecords = useMemo(() => {
    const q = searchText.trim().toLowerCase();
    const list = records.filter((r) => {
      if (uicFilter !== 'Semua' && (r.uicUtama || '') !== uicFilter) return false;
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
        r.detailText,
        r.parameterPenyelesaian,
        r.uicUtama,
        r.uicPendukung || '',
        r.progress,
      ]
        .join(' ')
        .toLowerCase();
      return haystack.includes(q);
    });

    return list.sort((a, b) => {
      if (sortMode === 'id') return a.idMtl.localeCompare(b.idMtl, 'id');
      if (sortMode === 'terbaru') return (b.updatedAt || '').localeCompare(a.updatedAt || '');
      if (sortMode === 'deadline') {
        if (a.batasWaktu && b.batasWaktu) return a.batasWaktu.localeCompare(b.batasWaktu);
        if (a.batasWaktu) return -1;
        if (b.batasWaktu) return 1;
        return a.idMtl.localeCompare(b.idMtl, 'id');
      }
      // prioritas: overdue dulu, lalu belum selesai dengan deadline terdekat, lalu selesai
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
  }, [records, searchText, statusFilter, uicFilter, sortMode, todayIso]);

  const paged = useMemo(() => paginateList(filteredRecords, page, 10), [filteredRecords, page]);

  const hasActiveFilter =
    searchText.trim() !== '' || statusFilter !== 'semua' || uicFilter !== 'Semua';

  const resetFilters = () => {
    setSearchText('');
    setStatusFilter('semua');
    setUicFilter('Semua');
    setSortMode('prioritas');
    setPage(1);
  };

  const toggleKpiFilter = (key: StatusFilterKey) => {
    setStatusFilter((prev) => (prev === key ? 'semua' : key));
    setPage(1);
  };

  const openCreateModal = () => {
    setEditingRecord(null);
    setFormState(EMPTY_FORM);
    setFormOpen(true);
  };

  const openEditModal = (rec: MtlNormalizedRecord) => {
    setEditingRecord(rec);
    setFormState({
      idMtl: rec.idMtl,
      sumberMtl: rec.sumberMtl,
      perihalMtl: rec.perihalMtl,
      detailText: rec.detailText || '',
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
      notify('error', `${config.urlFieldLabel} harus diawali https:// atau http://.`);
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

    const nextItem: MtlNormalizedRecord = {
      id:
        editingRecord?.id ||
        `${config.idPrefix}-${idMtl.replace(/[^a-zA-Z0-9_-]/g, '') || Date.now()}`,
      idMtl: idMtl.slice(0, 80),
      sumberMtl: sumberMtl.slice(0, 120),
      perihalMtl: perihalMtl.slice(0, 250),
      detailText: formState.detailText.trim().slice(0, 2000),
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
          ? `Data ${config.shortName} "${idMtl}" berhasil diperbarui.`
          : `Data ${config.shortName} "${idMtl}" berhasil ditambahkan.`,
      );
      setFormOpen(false);
      setEditingRecord(null);
      setPage(1);
    } catch (err) {
      notify('error', err instanceof Error ? err.message : `Gagal menyimpan data ${config.shortName}.`);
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
      notify('success', `Data ${config.shortName} "${deletingRecord.idMtl}" telah dihapus.`);
      if (detailRecord?.id === deletingRecord.id) setDetailRecord(null);
      setDeletingRecord(null);
    } catch (err) {
      notify('error', err instanceof Error ? err.message : `Gagal menghapus data ${config.shortName}.`);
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
      const parsed = await onParseFile(file);
      if (parsed.rows.length === 0) {
        notify('error', 'Tidak ada baris data yang ditemukan pada file Excel tersebut.');
        return;
      }
      setPreviewTab(parsed.errorCount > 0 ? 'error' : 'semua');
      setImportPreview(parsed);
    } catch (err) {
      notify(
        'error',
        err instanceof Error ? err.message : `Gagal membaca file Excel ${config.shortName}.`,
      );
    } finally {
      setIsParsingFile(false);
    }
  };

  const handleConfirmImport = async () => {
    if (!importPreview || importPreview.validRecords.length === 0) return;
    setIsImporting(true);
    try {
      const map = new Map<string, MtlNormalizedRecord>();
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
      await onSaveRecords(Array.from(map.values()));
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

  const previewRowsFiltered = useMemo(() => {
    if (!importPreview) return [];
    return importPreview.rows.filter((row) => {
      if (previewTab === 'error') return !row.isValid;
      if (previewTab === 'baru') {
        return row.isValid && !existingKeySet.has(row.rawPreview.idMtl.trim().toLowerCase());
      }
      if (previewTab === 'perbarui') {
        return row.isValid && existingKeySet.has(row.rawPreview.idMtl.trim().toLowerCase());
      }
      return true;
    });
  }, [importPreview, previewTab, existingKeySet]);

  const kpiCards: Array<{
    key: StatusFilterKey;
    label: string;
    value: number;
    hint: string;
    valueClass: string;
    dotClass: string;
    activeRing: string;
  }> = [
    {
      key: 'semua',
      label: `Total ${config.shortName}`,
      value: stats.total,
      hint: stats.total > 0 ? `${stats.completionPct}% selesai` : 'Belum ada data',
      valueClass: 'text-slate-900 dark:text-white',
      dotClass: 'bg-pintu-primary dark:bg-pintu-accent',
      activeRing: 'border-pintu-primary ring-2 ring-pintu-primary/15 dark:border-pintu-accent dark:ring-pintu-accent/20',
    },
    {
      key: 'selesai',
      label: 'Selesai',
      value: stats.selesai,
      hint: stats.total > 0 ? `${stats.selesai} dari ${stats.total} tuntas` : 'Tindak lanjut tuntas',
      valueClass: 'text-emerald-700 dark:text-emerald-300',
      dotClass: 'bg-emerald-500 dark:bg-emerald-400',
      activeRing: 'border-emerald-500 ring-2 ring-emerald-500/20 dark:border-emerald-400',
    },
    {
      key: 'proses',
      label: 'Dalam Proses',
      value: stats.proses,
      hint: `${stats.belum} belum dimulai`,
      valueClass: 'text-sky-700 dark:text-sky-300',
      dotClass: 'bg-sky-500 dark:bg-sky-400',
      activeRing: 'border-sky-500 ring-2 ring-sky-500/20 dark:border-sky-400',
    },
    {
      key: 'overdue',
      label: 'Melewati Batas',
      value: stats.overdue,
      hint: stats.overdue > 0 ? 'Klik untuk tindak lanjuti' : 'Semua tepat waktu',
      valueClass: stats.overdue > 0 ? 'text-rose-700 dark:text-rose-300' : 'text-slate-700 dark:text-slate-200',
      dotClass: stats.overdue > 0 ? 'bg-rose-500 dark:bg-rose-400' : 'bg-slate-300 dark:bg-slate-600',
      activeRing: 'border-rose-500 ring-2 ring-rose-500/20 dark:border-rose-400',
    },
  ];

  const statusTabs: Array<{ key: StatusFilterKey; label: string; count: number }> = [
    { key: 'semua', label: 'Semua', count: stats.total },
    { key: 'overdue', label: 'Perlu Atensi', count: stats.overdue },
    { key: 'belum', label: 'Belum Dimulai', count: stats.belum },
    { key: 'proses', label: 'Dalam Proses', count: stats.proses },
    { key: 'selesai', label: 'Selesai', count: stats.selesai },
  ];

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

      {/* Ringkasan KPI Interaktif (ketuk untuk filter cepat) */}
      <div className="grid grid-cols-2 gap-2.5 sm:gap-3 lg:grid-cols-4">
        {kpiCards.map((card) => {
          const isActive = statusFilter === card.key;
          return (
            <button
              key={card.key}
              type="button"
              onClick={() => toggleKpiFilter(card.key)}
              aria-pressed={isActive}
              className={`group rounded-2xl border bg-white p-4 text-left transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-pintu-primary dark:bg-[#0F1F38] ${
                isActive
                  ? card.activeRing
                  : 'border-[#E5EAF1] hover:border-slate-300 dark:border-[#243B61] dark:hover:border-[#345485]'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="truncate text-xs font-medium text-slate-600 dark:text-slate-300">
                  {card.label}
                </span>
                <span className={`h-2 w-2 shrink-0 rounded-full ${card.dotClass}`} />
              </div>
              <p className={`mt-2 font-mono-tabular text-2xl font-bold leading-none sm:text-[28px] ${card.valueClass}`}>
                {card.value}
              </p>
              <p className="mt-2 truncate text-[11px] text-slate-500 dark:text-slate-400">
                {card.hint}
              </p>
            </button>
          );
        })}
      </div>

      {/* Ringkasan Progress Keseluruhan */}
      {records.length > 0 && (
        <div className="rounded-2xl border border-[#E5EAF1] bg-white px-4 py-3.5 sm:px-5 dark:border-[#243B61] dark:bg-[#0F1F38]">
          <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1.5 text-xs">
            <div className="flex items-center gap-2 font-semibold text-slate-800 dark:text-slate-100">
              <span>Tingkat Penyelesaian</span>
              <span className="font-mono-tabular text-emerald-700 dark:text-emerald-300">
                {stats.completionPct}%
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-slate-600 dark:text-slate-300">
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2 w-2 rounded-full bg-emerald-500 dark:bg-emerald-400" />
                Selesai ({stats.selesai})
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2 w-2 rounded-full bg-sky-500 dark:bg-sky-400" />
                Dalam Proses ({stats.proses})
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2 w-2 rounded-full bg-slate-300 dark:bg-slate-600" />
                Belum Dimulai ({stats.belum})
              </span>
            </div>
          </div>
          <div className="mt-2.5 flex h-2 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-[#1A2F50]">
            {stats.completionPct > 0 && (
              <div
                className="h-full bg-emerald-500 transition-all duration-300 dark:bg-emerald-400"
                style={{ width: `${stats.completionPct}%` }}
                title={`Selesai: ${stats.completionPct}%`}
              />
            )}
            {stats.processPct > 0 && (
              <div
                className="h-full bg-sky-500 transition-all duration-300 dark:bg-sky-400"
                style={{ width: `${stats.processPct}%` }}
                title={`Dalam Proses: ${stats.processPct}%`}
              />
            )}
          </div>
        </div>
      )}

      {/* Panel Daftar Data (Toolbar Aksi + Filter + Tabel/Kartu) */}
      <section className="rounded-2xl border border-[#E5EAF1] bg-white dark:border-[#243B61] dark:bg-[#0F1F38]">
        {/* Header & Tombol Aksi */}
        <div className="space-y-3 border-b border-[#E5EAF1] p-4 sm:p-5 dark:border-[#243B61]">
          <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
            <div className="min-w-0">
              <div className="flex flex-wrap items-baseline gap-x-2">
                <h2 className="font-display text-base font-bold text-slate-900 dark:text-white">
                  Daftar Tindak Lanjut {config.shortName}
                </h2>
                <span className="font-mono-tabular text-xs text-slate-500 dark:text-slate-400">
                  · {filteredRecords.length} data
                </span>
              </div>
              <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                Ketuk baris untuk melihat detail lengkap, atau gunakan tombol di samping untuk input &amp; impor Excel.
              </p>
            </div>

            {/* Aksi Desktop */}
            <div className="hidden flex-wrap items-center gap-2 sm:flex shrink-0">
              <button
                type="button"
                onClick={onDownloadTemplate}
                className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-[#E5EAF1] bg-white px-3 text-xs font-semibold text-slate-700 transition hover:bg-slate-50 whitespace-nowrap dark:border-[#243B61] dark:bg-[#0A162B] dark:text-slate-200 dark:hover:bg-[#152A4A]"
              >
                <FileSpreadsheet className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
                Template
              </button>

              {records.length > 0 && (
                <button
                  type="button"
                  onClick={() => onExportWorkbook(filteredRecords.length > 0 ? filteredRecords : records)}
                  className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-[#E5EAF1] bg-white px-3 text-xs font-semibold text-slate-700 transition hover:bg-slate-50 whitespace-nowrap dark:border-[#243B61] dark:bg-[#0A162B] dark:text-slate-200 dark:hover:bg-[#152A4A]"
                >
                  <Download className="h-4 w-4 text-sky-600 dark:text-sky-400" />
                  Ekspor
                </button>
              )}

              {canManage && (
                <>
                  <span className="mx-0.5 h-6 w-px bg-[#E5EAF1] dark:bg-[#243B61]" aria-hidden="true" />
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
                    Unggah Excel
                  </button>
                  <button
                    type="button"
                    onClick={openCreateModal}
                    className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg bg-pintu-primary px-4 text-xs font-semibold text-pintu-on-primary shadow-xs transition hover:bg-pintu-secondary active:scale-[0.99] whitespace-nowrap"
                  >
                    <Plus className="h-4 w-4 text-pintu-accent" />
                    Tambah Data
                  </button>
                </>
              )}
            </div>

            {/* Aksi Mobile / PWA (target sentuh 44px nyaman) */}
            <div className="space-y-2 sm:hidden">
              {canManage && (
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={openCreateModal}
                    className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl bg-pintu-primary px-3 text-xs font-semibold text-pintu-on-primary shadow-xs active:scale-[0.98]"
                  >
                    <Plus className="h-4 w-4 text-pintu-accent" />
                    Tambah Data
                  </button>
                  <button
                    type="button"
                    onClick={handlePickExcel}
                    disabled={isParsingFile}
                    className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl border border-emerald-300 bg-emerald-50 px-3 text-xs font-semibold text-emerald-800 disabled:opacity-60 active:scale-[0.98] dark:border-emerald-700/70 dark:bg-emerald-950/50 dark:text-emerald-200"
                  >
                    {isParsingFile ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <FileUp className="h-4 w-4" />
                    )}
                    Unggah Excel
                  </button>
                </div>
              )}
              <div className={`grid gap-2 ${records.length > 0 ? 'grid-cols-2' : 'grid-cols-1'}`}>
                <button
                  type="button"
                  onClick={onDownloadTemplate}
                  className="inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-lg border border-[#E5EAF1] bg-[#F8FAFC] px-3 text-xs font-medium text-slate-700 dark:border-[#243B61] dark:bg-[#0A162B] dark:text-slate-200"
                >
                  <FileSpreadsheet className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
                  Unduh Template
                </button>
                {records.length > 0 && (
                  <button
                    type="button"
                    onClick={() => onExportWorkbook(filteredRecords.length > 0 ? filteredRecords : records)}
                    className="inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-lg border border-[#E5EAF1] bg-[#F8FAFC] px-3 text-xs font-medium text-slate-700 dark:border-[#243B61] dark:bg-[#0A162B] dark:text-slate-200"
                  >
                    <Download className="h-3.5 w-3.5 text-sky-600 dark:text-sky-400" />
                    Ekspor .XLSX
                  </button>
                )}
              </div>
            </div>
          </div>

          {/* Filter Tab Segmented Status */}
          <div
            role="tablist"
            aria-label={`Filter status ${config.shortName}`}
            className="-mx-1 flex snap-x snap-mandatory items-center gap-1 overflow-x-auto rounded-xl bg-[#F3F5F9] p-1 sm:mx-0 sm:inline-flex dark:bg-[#0A162B]"
          >
            {statusTabs.map((tab) => {
              const active = statusFilter === tab.key;
              return (
                <button
                  key={tab.key}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => {
                    setStatusFilter(tab.key);
                    setPage(1);
                  }}
                  className={`inline-flex min-h-[38px] shrink-0 snap-start items-center gap-1.5 rounded-lg px-3 text-xs font-semibold transition whitespace-nowrap sm:min-h-[34px] ${
                    active
                      ? 'bg-white text-slate-900 shadow-xs dark:bg-[#1A3359] dark:text-white'
                      : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100'
                  }`}
                >
                  <span>{tab.label}</span>
                  <span
                    className={`font-mono-tabular text-[11px] ${
                      tab.key === 'overdue' && tab.count > 0
                        ? 'font-bold text-rose-600 dark:text-rose-400'
                        : 'text-slate-400 dark:text-slate-500'
                    }`}
                  >
                    {tab.count}
                  </span>
                </button>
              );
            })}
          </div>

          {/* Baris Pencarian, Filter UIC & Urutan */}
          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-12">
            <div className="relative sm:col-span-6">
              <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                value={searchText}
                onChange={(e) => {
                  setSearchText(e.target.value);
                  setPage(1);
                }}
                placeholder={config.searchPlaceholder}
                aria-label={`Cari data ${config.shortName}`}
                className="min-h-[42px] w-full rounded-lg border border-[#E5EAF1] bg-[#F8FAFC] py-2 pr-9 pl-9 text-xs text-slate-900 outline-none focus:border-pintu-primary sm:min-h-[40px] dark:border-[#243B61] dark:bg-[#0A162B] dark:text-slate-100 dark:focus:border-pintu-accent"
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
                value={uicFilter}
                onChange={(e) => {
                  setUicFilter(e.target.value);
                  setPage(1);
                }}
                aria-label={`Filter UIC Utama ${config.shortName}`}
                className="min-h-[42px] w-full rounded-lg border border-[#E5EAF1] bg-[#F8FAFC] px-3 text-xs text-slate-900 outline-none focus:border-pintu-primary sm:min-h-[40px] dark:border-[#243B61] dark:bg-[#0A162B] dark:text-slate-100 dark:focus:border-pintu-accent"
              >
                <option value="Semua">Semua UIC Utama</option>
                {uicFilterOptions.map((u) => (
                  <option key={u} value={u}>
                    {u}
                  </option>
                ))}
              </select>
            </div>

            <div className="flex gap-2 sm:col-span-3">
              <div className="relative flex-1">
                <ArrowUpDown className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                <select
                  value={sortMode}
                  onChange={(e) => {
                    setSortMode(e.target.value as SortModeKey);
                    setPage(1);
                  }}
                  aria-label={`Urutkan data ${config.shortName}`}
                  className="min-h-[42px] w-full rounded-lg border border-[#E5EAF1] bg-[#F8FAFC] pr-2.5 pl-8 text-xs text-slate-900 outline-none focus:border-pintu-primary sm:min-h-[40px] dark:border-[#243B61] dark:bg-[#0A162B] dark:text-slate-100 dark:focus:border-pintu-accent"
                >
                  <option value="prioritas">Prioritas &amp; Tenggat</option>
                  <option value="deadline">Batas Waktu Terdekat</option>
                  <option value="id">ID MTL (A–Z)</option>
                  <option value="terbaru">Terbaru Diperbarui</option>
                </select>
              </div>
              {hasActiveFilter && (
                <button
                  type="button"
                  onClick={resetFilters}
                  className="inline-flex min-h-[42px] shrink-0 items-center justify-center rounded-lg border border-[#E5EAF1] bg-white px-3 text-xs font-semibold text-slate-600 transition hover:bg-slate-50 sm:min-h-[40px] dark:border-[#243B61] dark:bg-[#0A162B] dark:text-slate-300 dark:hover:bg-[#152A4A]"
                >
                  Reset
                </button>
              )}
            </div>
          </div>
        </div>

        {/* Area Konten: Kosong / Tabel Desktop / Kartu PWA */}
        <div className="p-4 sm:p-5">
          {filteredRecords.length === 0 ? (
            <div className="flex flex-col items-center justify-center px-4 py-12 text-center">
              <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-[#F3F5F9] text-slate-500 dark:bg-[#152A4A] dark:text-slate-300">
                <Icon className="h-6 w-6" />
              </div>
              <h3 className="mt-3.5 font-display text-sm font-bold text-slate-900 dark:text-white">
                {records.length === 0 ? config.emptyTitle : 'Tidak ada data yang cocok'}
              </h3>
              <p className="mt-1 max-w-md text-xs leading-relaxed text-slate-500 dark:text-slate-400">
                {records.length === 0
                  ? config.emptySubtitle
                  : 'Coba ubah kata kunci pencarian, status, atau pilihan UIC Utama untuk menampilkan data lainnya.'}
              </p>
              <div className="mt-5 flex flex-wrap items-center justify-center gap-2">
                {records.length === 0 && canManage ? (
                  <>
                    <button
                      type="button"
                      onClick={openCreateModal}
                      className="inline-flex min-h-[42px] items-center gap-1.5 rounded-lg bg-pintu-primary px-4 text-xs font-semibold text-pintu-on-primary transition hover:bg-pintu-secondary"
                    >
                      <Plus className="h-4 w-4 text-pintu-accent" />
                      Input Data Pertama
                    </button>
                    <button
                      type="button"
                      onClick={handlePickExcel}
                      className="inline-flex min-h-[42px] items-center gap-1.5 rounded-lg border border-emerald-300 bg-emerald-50 px-4 text-xs font-semibold text-emerald-800 transition hover:bg-emerald-100 dark:border-emerald-700/70 dark:bg-emerald-950/50 dark:text-emerald-200"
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
                      className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-[#E5EAF1] px-4 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-[#243B61] dark:text-slate-200 dark:hover:bg-[#152A4A]"
                    >
                      Tampilkan Semua Data
                    </button>
                  )
                )}
              </div>
            </div>
          ) : (
            <div className="space-y-4">
              {/* Tabel Desktop Rapi (6 kolom lega tanpa scroll horizontal di laptop) */}
              <div className="hidden lg:block">
                <table className="w-full table-fixed border-collapse text-left text-xs">
                  <thead>
                    <tr className="border-b border-[#E5EAF1] text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:border-[#243B61] dark:text-slate-400">
                      <th className="w-[33%] pb-3 pr-4">ID &amp; Perihal MTL</th>
                      <th className="w-[18%] pb-3 pr-4">UIC &amp; Batas Waktu</th>
                      <th className="w-[18%] pb-3 pr-4">Parameter</th>
                      <th className="w-[15%] pb-3 pr-4">{config.progressFieldLabel}</th>
                      <th className="w-[7%] pb-3 pr-2 text-center">Bukti</th>
                      <th className="w-[9%] pb-3 text-right">Aksi</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E5EAF1] dark:divide-[#1E3557]">
                    {paged.rows.map((rec) => {
                      const { tone, cat } = resolveVisualTone(rec, todayIso);
                      const pct = extractMtlProgressPercent(rec.progress);
                      const deadlineHint = getDeadlineHint(rec.batasWaktu, cat, todayIso);
                      const safeUrl = sanitizeMtlHttpUrl(rec.tautanDokumen);
                      return (
                        <tr
                          key={rec.id}
                          className="group align-top transition-colors hover:bg-[#F8FAFC] dark:hover:bg-[#152A4A]/40"
                        >
                          <td className="py-3.5 pr-4">
                            <button
                              type="button"
                              onClick={() => setDetailRecord(rec)}
                              className="w-full text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-pintu-primary rounded"
                            >
                              <div className="flex flex-wrap items-center gap-x-1.5 text-[11px] text-slate-500 dark:text-slate-400">
                                <span className="font-mono-tabular font-semibold text-pintu-ink dark:text-pintu-accent-dark">
                                  {rec.idMtl}
                                </span>
                                <span aria-hidden="true">·</span>
                                <span className="truncate">{rec.sumberMtl}</span>
                              </div>
                              <p className="mt-1 font-semibold leading-snug text-slate-900 line-clamp-2 group-hover:text-pintu-ink dark:text-white dark:group-hover:text-pintu-accent-dark">
                                {rec.perihalMtl}
                              </p>
                              {rec.detailText && (
                                <p className="mt-1 text-[11px] leading-relaxed text-slate-500 line-clamp-1 dark:text-slate-400">
                                  {rec.detailText}
                                </p>
                              )}
                            </button>
                          </td>

                          <td className="py-3.5 pr-4">
                            <div className="font-medium text-slate-800 line-clamp-1 dark:text-slate-100">
                              {rec.uicUtama || '-'}
                            </div>
                            {rec.uicPendukung && (
                              <div className="mt-0.5 text-[11px] text-slate-500 line-clamp-1 dark:text-slate-400" title={rec.uicPendukung}>
                                + {rec.uicPendukung}
                              </div>
                            )}
                            {rec.batasWaktu ? (
                              <div className="mt-1.5 flex flex-col gap-0.5">
                                <span className="inline-flex items-center gap-1 font-mono-tabular text-[11px] text-slate-700 dark:text-slate-300">
                                  <Calendar className="h-3 w-3 shrink-0 text-slate-400" />
                                  {formatTanggalIndo(rec.batasWaktu)}
                                </span>
                                {deadlineHint && (
                                  <span
                                    className={`text-[11px] font-medium ${
                                      deadlineHint.isOverdue
                                        ? 'text-rose-600 dark:text-rose-400'
                                        : deadlineHint.isUrgent
                                          ? 'text-amber-700 dark:text-amber-400'
                                          : 'text-slate-500 dark:text-slate-400'
                                    }`}
                                  >
                                    {deadlineHint.label}
                                  </span>
                                )}
                              </div>
                            ) : (
                              <span className="mt-1.5 block text-[11px] text-slate-400">Tanpa tenggat</span>
                            )}
                          </td>

                          <td className="py-3.5 pr-4 text-[11px] leading-relaxed text-slate-600 dark:text-slate-300">
                            {rec.parameterPenyelesaian ? (
                              <p className="line-clamp-3">{rec.parameterPenyelesaian}</p>
                            ) : (
                              <span className="text-slate-400">-</span>
                            )}
                          </td>

                          <td className="py-3.5 pr-4">
                            <div className={`inline-flex items-center gap-1.5 text-xs font-semibold ${STATUS_TEXT_CLASS[tone]}`}>
                              <span className={`h-2 w-2 shrink-0 rounded-full ${STATUS_DOT_CLASS[tone]}`} />
                              <span className="line-clamp-1">{rec.progress}</span>
                            </div>
                            {pct !== null && (
                              <div className="mt-2 flex items-center gap-2">
                                <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-slate-200 dark:bg-[#1E3557]">
                                  <div
                                    className={`h-full rounded-full transition-all ${STATUS_DOT_CLASS[tone]}`}
                                    style={{ width: `${pct}%` }}
                                  />
                                </div>
                                <span className="font-mono-tabular text-[11px] text-slate-500 dark:text-slate-400">
                                  {pct}%
                                </span>
                              </div>
                            )}
                          </td>

                          <td className="py-3.5 pr-2 text-center">
                            {safeUrl ? (
                              <a
                                href={safeUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                title="Buka dokumen pendukung"
                                aria-label={`Buka dokumen ${rec.idMtl}`}
                                className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-[#E5EAF1] bg-white text-pintu-ink transition hover:border-pintu-primary dark:border-[#243B61] dark:bg-[#0A162B] dark:text-pintu-accent-dark dark:hover:border-pintu-accent"
                              >
                                <ExternalLink className="h-3.5 w-3.5" />
                              </a>
                            ) : (
                              <span className="text-slate-300 dark:text-slate-600">—</span>
                            )}
                          </td>

                          <td className="py-3.5 text-right whitespace-nowrap">
                            <div className="inline-flex items-center justify-end gap-1">
                              <button
                                type="button"
                                onClick={() => setDetailRecord(rec)}
                                title="Lihat detail"
                                aria-label={`Detail ${rec.idMtl}`}
                                className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-500 transition hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-[#152A4A] dark:hover:text-white"
                              >
                                <Eye className="h-4 w-4" />
                              </button>
                              {canManage && (
                                <>
                                  <button
                                    type="button"
                                    onClick={() => openEditModal(rec)}
                                    title="Ubah data"
                                    aria-label={`Ubah ${rec.idMtl}`}
                                    className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-500 transition hover:bg-slate-100 hover:text-pintu-ink dark:text-slate-400 dark:hover:bg-[#152A4A] dark:hover:text-pintu-accent"
                                  >
                                    <Pencil className="h-3.5 w-3.5" />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setDeletingRecord(rec)}
                                    title="Hapus data"
                                    aria-label={`Hapus ${rec.idMtl}`}
                                    className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-400 transition hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-950/50 dark:hover:text-rose-400"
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

              {/* Kartu Mobile / Tablet / PWA */}
              <div className="grid grid-cols-1 gap-3 md:grid-cols-2 lg:hidden">
                {paged.rows.map((rec) => {
                  const { tone, cat } = resolveVisualTone(rec, todayIso);
                  const pct = extractMtlProgressPercent(rec.progress);
                  const deadlineHint = getDeadlineHint(rec.batasWaktu, cat, todayIso);
                  const safeUrl = sanitizeMtlHttpUrl(rec.tautanDokumen);
                  return (
                    <article
                      key={rec.id}
                      className={`flex flex-col rounded-xl border border-[#E5EAF1] border-l-4 bg-white p-4 shadow-2xs transition dark:border-[#243B61] dark:bg-[#0A162B] ${CARD_ACCENT_BORDER_CLASS[tone]}`}
                    >
                      {/* Baris atas unboxed metadata */}
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0 text-[11px] text-slate-500 dark:text-slate-400">
                          <span className="font-mono-tabular font-bold text-pintu-ink dark:text-pintu-accent-dark">
                            {rec.idMtl}
                          </span>
                          <span className="mx-1.5" aria-hidden="true">·</span>
                          <span className="break-words">{rec.sumberMtl}</span>
                        </div>
                        <span className={`inline-flex shrink-0 items-center gap-1.5 text-[11px] font-semibold ${STATUS_TEXT_CLASS[tone]}`}>
                          <span className={`h-2 w-2 rounded-full ${STATUS_DOT_CLASS[tone]}`} />
                          {rec.progress}
                        </span>
                      </div>

                      {/* Judul tappable untuk buka Detail */}
                      <button
                        type="button"
                        onClick={() => setDetailRecord(rec)}
                        className="mt-2 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-pintu-primary rounded"
                      >
                        <h3 className="text-sm font-bold leading-snug text-slate-900 dark:text-white">
                          {rec.perihalMtl}
                        </h3>
                        {rec.detailText && (
                          <p className="mt-1 text-xs leading-relaxed text-slate-500 line-clamp-2 dark:text-slate-400">
                            {rec.detailText}
                          </p>
                        )}
                      </button>

                      {/* Progress bar */}
                      {pct !== null && (
                        <div className="mt-3 flex items-center gap-2.5">
                          <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-slate-200 dark:bg-[#1E3557]">
                            <div
                              className={`h-full rounded-full ${STATUS_DOT_CLASS[tone]}`}
                              style={{ width: `${pct}%` }}
                            />
                          </div>
                          <span className="font-mono-tabular text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                            {pct}%
                          </span>
                        </div>
                      )}

                      {/* Info UIC & Batas Waktu */}
                      <div className="mt-3 grid grid-cols-2 gap-3 border-t border-[#E5EAF1] pt-3 text-xs dark:border-[#1E3557]">
                        <div className="min-w-0">
                          <span className="block text-[10px] font-medium uppercase tracking-wide text-slate-400">
                            UIC Utama
                          </span>
                          <span className="mt-0.5 block truncate font-medium text-slate-800 dark:text-slate-200">
                            {rec.uicUtama || '-'}
                          </span>
                        </div>
                        <div className="min-w-0">
                          <span className="block text-[10px] font-medium uppercase tracking-wide text-slate-400">
                            Batas Waktu
                          </span>
                          <span className="mt-0.5 block truncate font-mono-tabular font-medium text-slate-800 dark:text-slate-200">
                            {rec.batasWaktu ? formatTanggalIndo(rec.batasWaktu) : '-'}
                          </span>
                          {deadlineHint && (
                            <span
                              className={`block text-[10px] font-semibold ${
                                deadlineHint.isOverdue
                                  ? 'text-rose-600 dark:text-rose-400'
                                  : deadlineHint.isUrgent
                                    ? 'text-amber-700 dark:text-amber-400'
                                    : 'text-slate-500 dark:text-slate-400'
                              }`}
                            >
                              {deadlineHint.label}
                            </span>
                          )}
                        </div>
                      </div>

                      {/* Aksi nyaman sentuh (44px) */}
                      <div className="mt-3 flex items-center gap-2 border-t border-[#E5EAF1] pt-3 dark:border-[#1E3557]">
                        <button
                          type="button"
                          onClick={() => setDetailRecord(rec)}
                          className="inline-flex min-h-[44px] flex-1 items-center justify-center gap-1.5 rounded-lg border border-[#E5EAF1] bg-[#F8FAFC] px-3 text-xs font-semibold text-slate-700 active:scale-[0.98] dark:border-[#243B61] dark:bg-[#0F1F38] dark:text-slate-200"
                        >
                          <Eye className="h-4 w-4" />
                          Detail
                        </button>
                        {safeUrl && (
                          <a
                            href={safeUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex min-h-[44px] flex-1 items-center justify-center gap-1.5 rounded-lg border border-[#E5EAF1] bg-[#F8FAFC] px-3 text-xs font-semibold text-pintu-ink active:scale-[0.98] dark:border-[#243B61] dark:bg-[#0F1F38] dark:text-pintu-accent-dark"
                          >
                            <ExternalLink className="h-4 w-4" />
                            Dokumen
                          </a>
                        )}
                        {canManage && (
                          <>
                            <button
                              type="button"
                              onClick={() => openEditModal(rec)}
                              aria-label={`Ubah ${rec.idMtl}`}
                              className="inline-flex h-[44px] w-[44px] shrink-0 items-center justify-center rounded-lg border border-[#E5EAF1] bg-[#F8FAFC] text-slate-700 active:scale-[0.98] dark:border-[#243B61] dark:bg-[#0F1F38] dark:text-slate-200"
                            >
                              <Pencil className="h-4 w-4" />
                            </button>
                            <button
                              type="button"
                              onClick={() => setDeletingRecord(rec)}
                              aria-label={`Hapus ${rec.idMtl}`}
                              className="inline-flex h-[44px] w-[44px] shrink-0 items-center justify-center rounded-lg border border-[#E5EAF1] bg-[#F8FAFC] text-rose-600 active:scale-[0.98] dark:border-[#243B61] dark:bg-[#0F1F38] dark:text-rose-400"
                            >
                              <Trash2 className="h-4 w-4" />
                            </button>
                          </>
                        )}
                      </div>
                    </article>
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
      </section>

      {/* Modal Form Input Tambah / Ubah (dikelompokkan menjadi 3 bagian rapi) */}
      <ModalShell
        open={formOpen}
        onClose={() => !isSaving && setFormOpen(false)}
        title={
          editingRecord
            ? `Ubah ${config.shortName} — ${editingRecord.idMtl}`
            : `Tambah Data ${config.shortName}`
        }
        subtitle={config.formSubtitle}
        maxWidthClass="max-w-3xl"
      >
        <form onSubmit={handleSubmitForm} className="space-y-5">
          {/* Bagian A */}
          <fieldset className="space-y-3 rounded-xl border border-[#E5EAF1] bg-[#F8FAFC]/70 p-4 dark:border-[#1E3557] dark:bg-[#091830]/60">
            <legend className="px-1.5 text-[11px] font-bold uppercase tracking-wide text-pintu-ink dark:text-pintu-accent-dark">
              Identitas &amp; Pokok MTL
            </legend>
            <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
              <div>
                <label className="mb-1.5 block text-xs font-semibold text-slate-700 dark:text-slate-200">
                  1. ID MTL <span className="text-rose-600">*</span>
                </label>
                <input
                  type="text"
                  required
                  value={formState.idMtl}
                  onChange={(e) => setFormState((s) => ({ ...s, idMtl: e.target.value }))}
                  placeholder={config.idPlaceholder}
                  className="min-h-[44px] w-full rounded-lg border border-[#E5EAF1] bg-white px-3 text-xs text-slate-900 outline-none focus:border-pintu-primary sm:min-h-[40px] dark:border-[#243B61] dark:bg-[#0C1E3A] dark:text-white dark:focus:border-pintu-accent"
                />
              </div>
              <div>
                <label className="mb-1.5 block text-xs font-semibold text-slate-700 dark:text-slate-200">
                  2. Sumber MTL <span className="text-rose-600">*</span>
                </label>
                <input
                  type="text"
                  required
                  value={formState.sumberMtl}
                  onChange={(e) => setFormState((s) => ({ ...s, sumberMtl: e.target.value }))}
                  placeholder={config.sumberPlaceholder}
                  className="min-h-[44px] w-full rounded-lg border border-[#E5EAF1] bg-white px-3 text-xs text-slate-900 outline-none focus:border-pintu-primary sm:min-h-[40px] dark:border-[#243B61] dark:bg-[#0C1E3A] dark:text-white dark:focus:border-pintu-accent"
                />
              </div>
            </div>
            <div>
              <label className="mb-1.5 block text-xs font-semibold text-slate-700 dark:text-slate-200">
                3. Perihal MTL <span className="text-rose-600">*</span>
              </label>
              <input
                type="text"
                required
                value={formState.perihalMtl}
                onChange={(e) => setFormState((s) => ({ ...s, perihalMtl: e.target.value }))}
                placeholder={config.perihalPlaceholder}
                className="min-h-[44px] w-full rounded-lg border border-[#E5EAF1] bg-white px-3 text-xs text-slate-900 outline-none focus:border-pintu-primary sm:min-h-[40px] dark:border-[#243B61] dark:bg-[#0C1E3A] dark:text-white dark:focus:border-pintu-accent"
              />
            </div>
          </fieldset>

          {/* Bagian B */}
          <fieldset className="space-y-3 rounded-xl border border-[#E5EAF1] bg-[#F8FAFC]/70 p-4 dark:border-[#1E3557] dark:bg-[#091830]/60">
            <legend className="px-1.5 text-[11px] font-bold uppercase tracking-wide text-pintu-ink dark:text-pintu-accent-dark">
              Rincian &amp; Parameter Penyelesaian
            </legend>
            <div>
              <label className="mb-1.5 block text-xs font-semibold text-slate-700 dark:text-slate-200">
                4. {config.detailFieldLabel}
              </label>
              <textarea
                rows={3}
                value={formState.detailText}
                onChange={(e) => setFormState((s) => ({ ...s, detailText: e.target.value }))}
                placeholder={config.detailFieldPlaceholder}
                className="w-full rounded-lg border border-[#E5EAF1] bg-white px-3 py-2.5 text-xs text-slate-900 outline-none focus:border-pintu-primary dark:border-[#243B61] dark:bg-[#0C1E3A] dark:text-white dark:focus:border-pintu-accent"
              />
            </div>
            <div>
              <label className="mb-1.5 block text-xs font-semibold text-slate-700 dark:text-slate-200">
                5. Parameter Penyelesaian
              </label>
              <textarea
                rows={2}
                value={formState.parameterPenyelesaian}
                onChange={(e) =>
                  setFormState((s) => ({ ...s, parameterPenyelesaian: e.target.value }))
                }
                placeholder="Kriteria atau eviden yang harus dipenuhi agar MTL dinyatakan selesai"
                className="w-full rounded-lg border border-[#E5EAF1] bg-white px-3 py-2.5 text-xs text-slate-900 outline-none focus:border-pintu-primary dark:border-[#243B61] dark:bg-[#0C1E3A] dark:text-white dark:focus:border-pintu-accent"
              />
            </div>
          </fieldset>

          {/* Bagian C */}
          <fieldset className="space-y-3 rounded-xl border border-[#E5EAF1] bg-[#F8FAFC]/70 p-4 dark:border-[#1E3557] dark:bg-[#091830]/60">
            <legend className="px-1.5 text-[11px] font-bold uppercase tracking-wide text-pintu-ink dark:text-pintu-accent-dark">
              Penanggung Jawab, Jadwal &amp; Eviden
            </legend>
            <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
              <div>
                <label className="mb-1.5 block text-xs font-semibold text-slate-700 dark:text-slate-200">
                  6. UIC Utama
                </label>
                <input
                  type="text"
                  list={`mtl-uic-list-${config.idPrefix}`}
                  value={formState.uicUtama}
                  onChange={(e) => setFormState((s) => ({ ...s, uicUtama: e.target.value }))}
                  placeholder="Pilih atau ketik unit utama"
                  className="min-h-[44px] w-full rounded-lg border border-[#E5EAF1] bg-white px-3 text-xs text-slate-900 outline-none focus:border-pintu-primary sm:min-h-[40px] dark:border-[#243B61] dark:bg-[#0C1E3A] dark:text-white dark:focus:border-pintu-accent"
                />
                <datalist id={`mtl-uic-list-${config.idPrefix}`}>
                  {unitSuggestions.map((u) => (
                    <option key={u} value={u} />
                  ))}
                </datalist>
              </div>
              <div>
                <label className="mb-1.5 block text-xs font-semibold text-slate-700 dark:text-slate-200">
                  7. UIC Pendukung
                </label>
                <input
                  type="text"
                  value={formState.uicPendukung}
                  onChange={(e) => setFormState((s) => ({ ...s, uicPendukung: e.target.value }))}
                  placeholder="Pisahkan koma jika lebih dari satu"
                  className="min-h-[44px] w-full rounded-lg border border-[#E5EAF1] bg-white px-3 text-xs text-slate-900 outline-none focus:border-pintu-primary sm:min-h-[40px] dark:border-[#243B61] dark:bg-[#0C1E3A] dark:text-white dark:focus:border-pintu-accent"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
              <div>
                <label className="mb-1.5 block text-xs font-semibold text-slate-700 dark:text-slate-200">
                  8. Batas Waktu
                </label>
                <input
                  type="date"
                  value={formState.batasWaktu}
                  onChange={(e) => setFormState((s) => ({ ...s, batasWaktu: e.target.value }))}
                  className="min-h-[44px] w-full rounded-lg border border-[#E5EAF1] bg-white px-3 text-xs text-slate-900 outline-none focus:border-pintu-primary sm:min-h-[40px] dark:border-[#243B61] dark:bg-[#0C1E3A] dark:text-white dark:focus:border-pintu-accent"
                />
              </div>
              <div>
                <label className="mb-1.5 block text-xs font-semibold text-slate-700 dark:text-slate-200">
                  9. {config.progressFieldLabel}
                </label>
                <input
                  type="text"
                  list={`mtl-progress-list-${config.idPrefix}`}
                  value={formState.progress}
                  onChange={(e) => setFormState((s) => ({ ...s, progress: e.target.value }))}
                  placeholder="Contoh: Dalam Proses atau 75%"
                  className="min-h-[44px] w-full rounded-lg border border-[#E5EAF1] bg-white px-3 text-xs text-slate-900 outline-none focus:border-pintu-primary sm:min-h-[40px] dark:border-[#243B61] dark:bg-[#0C1E3A] dark:text-white dark:focus:border-pintu-accent"
                />
                <datalist id={`mtl-progress-list-${config.idPrefix}`}>
                  {MTL_PROGRESS_PRESETS.map((p) => (
                    <option key={p} value={p} />
                  ))}
                </datalist>
              </div>
            </div>

            <div className="flex flex-wrap gap-1.5">
              {MTL_PROGRESS_PRESETS.map((preset) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => setFormState((s) => ({ ...s, progress: preset }))}
                  className={`min-h-[34px] rounded-lg border px-2.5 text-[11px] font-semibold transition ${
                    formState.progress === preset
                      ? 'border-pintu-primary bg-pintu-primary text-pintu-on-primary dark:border-pintu-accent dark:bg-pintu-accent dark:text-pintu-on-accent'
                      : 'border-[#E5EAF1] bg-white text-slate-600 hover:bg-slate-50 dark:border-[#243B61] dark:bg-[#0C1E3A] dark:text-slate-300'
                  }`}
                >
                  {preset}
                </button>
              ))}
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-semibold text-slate-700 dark:text-slate-200">
                10. {config.urlFieldLabel}
              </label>
              <input
                type="url"
                value={formState.tautanDokumen}
                onChange={(e) => setFormState((s) => ({ ...s, tautanDokumen: e.target.value }))}
                placeholder="https://... (opsional)"
                className="min-h-[44px] w-full rounded-lg border border-[#E5EAF1] bg-white px-3 text-xs text-slate-900 outline-none focus:border-pintu-primary sm:min-h-[40px] dark:border-[#243B61] dark:bg-[#0C1E3A] dark:text-white dark:focus:border-pintu-accent"
              />
              <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
                Opsional. Gunakan URL lengkap diawali https:// atau http://.
              </p>
            </div>
          </fieldset>

          <div className="flex flex-col-reverse gap-2 border-t border-[#E5EAF1] pt-4 sm:flex-row sm:items-center sm:justify-end dark:border-[#1E3557]">
            <button
              type="button"
              disabled={isSaving}
              onClick={() => setFormOpen(false)}
              className="min-h-[44px] rounded-lg border border-[#E5EAF1] bg-white px-4 text-xs font-semibold text-slate-700 transition hover:bg-slate-50 sm:min-h-[40px] dark:border-[#243B61] dark:bg-[#091830] dark:text-slate-200"
            >
              Batal
            </button>
            <button
              type="submit"
              disabled={isSaving}
              className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-lg bg-pintu-primary px-5 text-xs font-semibold text-pintu-on-primary shadow-xs transition hover:bg-pintu-secondary disabled:opacity-60 sm:min-h-[40px]"
            >
              {isSaving && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              {editingRecord ? 'Simpan Perubahan' : 'Simpan Data MTL'}
            </button>
          </div>
        </form>
      </ModalShell>

      {/* Modal Detail Lengkap */}
      <ModalShell
        open={Boolean(detailRecord)}
        onClose={() => setDetailRecord(null)}
        title={detailRecord ? `Detail ${config.shortName} — ${detailRecord.idMtl}` : `Detail ${config.shortName}`}
        subtitle={detailRecord?.sumberMtl}
        maxWidthClass="max-w-2xl"
      >
        {detailRecord && (() => {
          const { tone, cat } = resolveVisualTone(detailRecord, todayIso);
          const pct = extractMtlProgressPercent(detailRecord.progress);
          const deadlineHint = getDeadlineHint(detailRecord.batasWaktu, cat, todayIso);
          const safeUrl = sanitizeMtlHttpUrl(detailRecord.tautanDokumen);
          return (
            <div className="space-y-4 text-xs">
              {/* Strip Ringkasan */}
              <div className="grid grid-cols-1 gap-3 rounded-xl border border-[#E5EAF1] bg-[#F8FAFC] p-4 sm:grid-cols-2 dark:border-[#243B61] dark:bg-[#091830]">
                <div>
                  <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                    {config.progressFieldLabel}
                  </span>
                  <div className={`mt-1 inline-flex items-center gap-1.5 text-sm font-bold ${STATUS_TEXT_CLASS[tone]}`}>
                    <span className={`h-2.5 w-2.5 rounded-full ${STATUS_DOT_CLASS[tone]}`} />
                    {detailRecord.progress}
                  </div>
                  {pct !== null && (
                    <div className="mt-2 flex items-center gap-2">
                      <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-slate-200 dark:bg-[#1E3557]">
                        <div className={`h-full rounded-full ${STATUS_DOT_CLASS[tone]}`} style={{ width: `${pct}%` }} />
                      </div>
                      <span className="font-mono-tabular text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                        {pct}%
                      </span>
                    </div>
                  )}
                </div>
                <div className="sm:border-l sm:border-[#E5EAF1] sm:pl-4 dark:sm:border-[#1E3557]">
                  <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                    Batas Waktu
                  </span>
                  <div className="mt-1 font-mono-tabular text-sm font-bold text-slate-900 dark:text-white">
                    {detailRecord.batasWaktu ? formatTanggalIndo(detailRecord.batasWaktu) : 'Tanpa tenggat'}
                  </div>
                  {deadlineHint && (
                    <p
                      className={`mt-0.5 text-[11px] font-semibold ${
                        deadlineHint.isOverdue
                          ? 'text-rose-600 dark:text-rose-400'
                          : deadlineHint.isUrgent
                            ? 'text-amber-700 dark:text-amber-400'
                            : 'text-slate-500 dark:text-slate-400'
                      }`}
                    >
                      {deadlineHint.label}
                    </p>
                  )}
                </div>
              </div>

              <div className="space-y-3">
                <div>
                  <h4 className="text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                    Perihal MTL
                  </h4>
                  <p className="mt-1 text-sm font-bold leading-snug text-slate-900 dark:text-white">
                    {detailRecord.perihalMtl}
                  </p>
                </div>

                <div className="rounded-xl border border-[#E5EAF1] p-3.5 dark:border-[#1E3557]">
                  <h4 className="text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                    {config.detailFieldLabel}
                  </h4>
                  <p className="mt-1 whitespace-pre-wrap leading-relaxed text-slate-700 dark:text-slate-200">
                    {detailRecord.detailText || '-'}
                  </p>
                </div>

                <div className="rounded-xl border border-[#E5EAF1] p-3.5 dark:border-[#1E3557]">
                  <h4 className="text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                    Parameter Penyelesaian
                  </h4>
                  <p className="mt-1 whitespace-pre-wrap leading-relaxed text-slate-700 dark:text-slate-200">
                    {detailRecord.parameterPenyelesaian || '-'}
                  </p>
                </div>

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div className="rounded-xl border border-[#E5EAF1] p-3.5 dark:border-[#1E3557]">
                    <h4 className="text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                      UIC Utama
                    </h4>
                    <p className="mt-1 font-semibold text-slate-900 dark:text-white">
                      {detailRecord.uicUtama || '-'}
                    </p>
                  </div>
                  <div className="rounded-xl border border-[#E5EAF1] p-3.5 dark:border-[#1E3557]">
                    <h4 className="text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                      UIC Pendukung
                    </h4>
                    <p className="mt-1 text-slate-700 dark:text-slate-200">
                      {detailRecord.uicPendukung || '-'}
                    </p>
                  </div>
                </div>

                <div className="rounded-xl border border-[#E5EAF1] p-3.5 dark:border-[#1E3557]">
                  <h4 className="text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                    {config.urlFieldLabel}
                  </h4>
                  <div className="mt-1.5">
                    {safeUrl ? (
                      <a
                        href={safeUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex min-h-[40px] items-center gap-2 rounded-lg border border-[#E5EAF1] bg-[#F8FAFC] px-3.5 py-2 text-xs font-semibold text-pintu-ink transition hover:border-pintu-primary dark:border-[#243B61] dark:bg-[#091830] dark:text-pintu-accent-dark"
                      >
                        <ExternalLink className="h-4 w-4 shrink-0" />
                        <span className="break-all">{safeUrl}</span>
                      </a>
                    ) : (
                      <span className="text-slate-400">Tidak ada tautan dokumen pendukung</span>
                    )}
                  </div>
                </div>
              </div>

              <div className="flex flex-col-reverse gap-2 border-t border-[#E5EAF1] pt-3 sm:flex-row sm:items-center sm:justify-between dark:border-[#1E3557]">
                <span className="text-[11px] text-slate-400">
                  {detailRecord.updatedAt
                    ? `Diperbarui ${formatTanggalIndo(detailRecord.updatedAt.slice(0, 10))}`
                    : ''}
                </span>
                <div className="flex items-center justify-end gap-2">
                  {canManage && (
                    <button
                      type="button"
                      onClick={() => {
                        const target = detailRecord;
                        setDetailRecord(null);
                        openEditModal(target);
                      }}
                      className="inline-flex min-h-[42px] items-center gap-1.5 rounded-lg bg-pintu-primary px-4 text-xs font-semibold text-pintu-on-primary transition hover:bg-pintu-secondary sm:min-h-[38px]"
                    >
                      <Pencil className="h-3.5 w-3.5" />
                      Ubah Data
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setDetailRecord(null)}
                    className="min-h-[42px] rounded-lg border border-[#E5EAF1] px-4 text-xs font-semibold text-slate-700 hover:bg-slate-50 sm:min-h-[38px] dark:border-[#243B61] dark:text-slate-200 dark:hover:bg-[#152A4A]"
                  >
                    Tutup
                  </button>
                </div>
              </div>
            </div>
          );
        })()}
      </ModalShell>

      {/* Modal Preview Impor Excel dengan Filter Tab Valid/Error */}
      <ModalShell
        open={Boolean(importPreview)}
        onClose={() => !isImporting && setImportPreview(null)}
        title={config.importTitle}
        subtitle={importPreview ? `Sheet: ${importPreview.sheetName}` : undefined}
        maxWidthClass="max-w-4xl"
      >
        {importPreview && (
          <div className="space-y-4">
            <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
              <button
                type="button"
                onClick={() => setPreviewTab('semua')}
                className={`rounded-xl border p-3 text-left transition ${
                  previewTab === 'semua'
                    ? 'border-pintu-primary ring-2 ring-pintu-primary/15 dark:border-pintu-accent'
                    : 'border-[#E5EAF1] bg-[#F8FAFC] dark:border-[#243B61] dark:bg-[#091830]'
                }`}
              >
                <div className="text-[11px] text-slate-500 dark:text-slate-400">Baris Terbaca</div>
                <div className="mt-0.5 font-mono-tabular text-lg font-bold text-slate-900 dark:text-white">
                  {importPreview.rows.length}
                </div>
              </button>
              <button
                type="button"
                onClick={() => setPreviewTab('baru')}
                className={`rounded-xl border p-3 text-left transition ${
                  previewTab === 'baru'
                    ? 'border-emerald-500 ring-2 ring-emerald-500/20'
                    : 'border-emerald-200 bg-emerald-50 dark:border-emerald-800/60 dark:bg-emerald-950/40'
                }`}
              >
                <div className="text-[11px] text-emerald-700 dark:text-emerald-300">Data Baru</div>
                <div className="mt-0.5 font-mono-tabular text-lg font-bold text-emerald-800 dark:text-emerald-200">
                  {previewSummary.tambah}
                </div>
              </button>
              <button
                type="button"
                onClick={() => setPreviewTab('perbarui')}
                className={`rounded-xl border p-3 text-left transition ${
                  previewTab === 'perbarui'
                    ? 'border-sky-500 ring-2 ring-sky-500/20'
                    : 'border-sky-200 bg-sky-50 dark:border-sky-800/60 dark:bg-sky-950/40'
                }`}
              >
                <div className="text-[11px] text-sky-700 dark:text-sky-300">Perbarui ID MTL</div>
                <div className="mt-0.5 font-mono-tabular text-lg font-bold text-sky-800 dark:text-sky-200">
                  {previewSummary.perbarui}
                </div>
              </button>
              <button
                type="button"
                onClick={() => setPreviewTab('error')}
                className={`rounded-xl border p-3 text-left transition ${
                  previewTab === 'error'
                    ? 'border-rose-500 ring-2 ring-rose-500/20'
                    : 'border-rose-200 bg-rose-50 dark:border-rose-800/60 dark:bg-rose-950/40'
                }`}
              >
                <div className="text-[11px] text-rose-700 dark:text-rose-300">Baris Bermasalah</div>
                <div className="mt-0.5 font-mono-tabular text-lg font-bold text-rose-800 dark:text-rose-200">
                  {importPreview.errorCount}
                </div>
              </button>
            </div>

            <div className="max-h-[340px] overflow-auto rounded-xl border border-[#E5EAF1] dark:border-[#243B61]">
              <table className="w-full border-collapse text-left text-xs">
                <thead className="sticky top-0 bg-slate-100 text-[11px] font-semibold text-slate-600 dark:bg-[#152A4A] dark:text-slate-200">
                  <tr>
                    <th className="px-3 py-2.5 whitespace-nowrap">Baris</th>
                    <th className="px-3 py-2.5 whitespace-nowrap">Status</th>
                    <th className="px-3 py-2.5 whitespace-nowrap">ID MTL</th>
                    <th className="px-3 py-2.5 whitespace-nowrap">Sumber</th>
                    <th className="px-3 py-2.5 min-w-[200px]">Perihal</th>
                    <th className="px-3 py-2.5 whitespace-nowrap">Batas Waktu</th>
                    <th className="px-3 py-2.5 whitespace-nowrap">{config.progressFieldLabel}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E5EAF1] dark:divide-[#1E3557]">
                  {previewRowsFiltered.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="px-4 py-8 text-center text-slate-500 dark:text-slate-400">
                        Tidak ada baris pada filter ini.
                      </td>
                    </tr>
                  ) : (
                    previewRowsFiltered.map((row) => {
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
                              <span className="font-semibold text-rose-700 dark:text-rose-300">
                                Error
                              </span>
                            ) : isUpdate ? (
                              <span className="font-semibold text-sky-700 dark:text-sky-300">
                                Perbarui
                              </span>
                            ) : (
                              <span className="font-semibold text-emerald-700 dark:text-emerald-300">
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
                    })
                  )}
                </tbody>
              </table>
            </div>

            {importPreview.errorCount > 0 && (
              <p className="inline-flex items-center gap-1.5 text-[11px] text-amber-700 dark:text-amber-300">
                <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                Baris bermasalah dilewati otomatis. Hanya {importPreview.validRecords.length} data valid yang akan disimpan.
              </p>
            )}

            <div className="flex flex-col-reverse gap-2 border-t border-[#E5EAF1] pt-3 sm:flex-row sm:items-center sm:justify-end dark:border-[#1E3557]">
              <button
                type="button"
                disabled={isImporting}
                onClick={() => setImportPreview(null)}
                className="min-h-[42px] rounded-lg border border-[#E5EAF1] bg-white px-4 text-xs font-semibold text-slate-700 hover:bg-slate-50 sm:min-h-[40px] dark:border-[#243B61] dark:bg-[#091830] dark:text-slate-200"
              >
                Batal
              </button>
              <button
                type="button"
                disabled={isImporting || importPreview.validRecords.length === 0}
                onClick={handleConfirmImport}
                className="inline-flex min-h-[42px] items-center justify-center gap-1.5 rounded-lg bg-emerald-600 px-5 text-xs font-semibold text-white transition hover:bg-emerald-700 disabled:opacity-50 sm:min-h-[40px]"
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
        title={config.deleteTitle}
        maxWidthClass="max-w-md"
      >
        {deletingRecord && (
          <div className="space-y-4 text-xs">
            <p className="leading-relaxed text-slate-700 dark:text-slate-200">
              Apakah Anda yakin ingin menghapus data {config.shortName}{' '}
              <strong className="font-mono-tabular">{deletingRecord.idMtl}</strong> (
              {deletingRecord.perihalMtl})? Tindakan ini tidak dapat dibatalkan.
            </p>
            <div className="flex flex-col-reverse gap-2 border-t border-[#E5EAF1] pt-3 sm:flex-row sm:items-center sm:justify-end dark:border-[#1E3557]">
              <button
                type="button"
                disabled={isDeleting}
                onClick={() => setDeletingRecord(null)}
                className="min-h-[42px] rounded-lg border border-[#E5EAF1] px-4 font-semibold text-slate-700 hover:bg-slate-50 sm:min-h-[38px] dark:border-[#243B61] dark:text-slate-200"
              >
                Batal
              </button>
              <button
                type="button"
                disabled={isDeleting}
                onClick={handleConfirmDelete}
                className="inline-flex min-h-[42px] items-center justify-center gap-1.5 rounded-lg bg-rose-600 px-4 font-semibold text-white transition hover:bg-rose-700 disabled:opacity-60 sm:min-h-[38px]"
              >
                {isDeleting && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                Hapus Permanen
              </button>
            </div>
          </div>
        )}
      </ModalShell>
    </div>
  );
};

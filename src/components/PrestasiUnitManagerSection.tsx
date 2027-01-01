import React, { useMemo, useRef, useState } from 'react';
import {
  Award,
  Check,
  ChevronDown,
  ExternalLink,
  Loader2,
  Pencil,
  Plus,
  RotateCcw,
  Trash2,
} from 'lucide-react';
import type { PrestasiUnitRecord } from '../types/pintu';
import { paginateList, safeExternalUrl } from '../utils/formatters';
import {
  getTingkatBadgeClass,
  makePrestasiRecordId,
  PRESTASI_KATEGORI_SUGGESTIONS,
  PRESTASI_PERINGKAT_SUGGESTIONS,
  PRESTASI_TINGKAT_OPTIONS,
  sortPrestasiRecords,
} from '../utils/prestasiUnit';
import { ModalShell, PaginationControls } from './CommonUI';

interface PrestasiUnitManagerSectionProps {
  records: PrestasiUnitRecord[];
  canManage: boolean;
  onSaveRecords: (nextRecords: PrestasiUnitRecord[]) => Promise<void>;
  notify: (type: 'success' | 'error' | 'info', message: string) => void;
}

export const PrestasiUnitManagerSection: React.FC<PrestasiUnitManagerSectionProps> = ({
  records,
  canManage,
  onSaveRecords,
  notify,
}) => {
  const formRef = useRef<HTMLFormElement | null>(null);
  const currentYear = new Date().getFullYear();

  const [editingRecord, setEditingRecord] = useState<PrestasiUnitRecord | null>(null);
  const [formTahun, setFormTahun] = useState<string>(String(currentYear));
  const [formNama, setFormNama] = useState('');
  const [formPeringkat, setFormPeringkat] = useState('');
  const [formTingkat, setFormTingkat] = useState<string>('Nasional');
  const [formKategori, setFormKategori] = useState('');
  const [formBuktiUrl, setFormBuktiUrl] = useState('');
  const [isSaving, setIsSaving] = useState(false);

  const [filterTahun, setFilterTahun] = useState<string>('ALL');
  const [filterTingkat, setFilterTingkat] = useState<string>('ALL');
  const [page, setPage] = useState(1);
  const [deleteTarget, setDeleteTarget] = useState<PrestasiUnitRecord | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);

  const sortedRecords = useMemo(() => sortPrestasiRecords(records), [records]);

  const availableYears = useMemo(() => {
    const counts = new Map<number, number>();
    for (const r of sortedRecords) {
      counts.set(r.tahun, (counts.get(r.tahun) || 0) + 1);
    }
    return Array.from(counts.entries()).sort((a, b) => b[0] - a[0]);
  }, [sortedRecords]);

  const availableTingkat = useMemo(() => {
    const counts = new Map<string, number>();
    for (const t of PRESTASI_TINGKAT_OPTIONS) {
      counts.set(t, 0);
    }
    for (const r of sortedRecords) {
      const key = r.tingkat || 'Lainnya';
      counts.set(key, (counts.get(key) || 0) + 1);
    }
    return Array.from(counts.entries()).filter(
      ([label, count]) => count > 0 || (PRESTASI_TINGKAT_OPTIONS as readonly string[]).includes(label),
    );
  }, [sortedRecords]);

  const hasFilter = filterTahun !== 'ALL' || filterTingkat !== 'ALL';

  const filteredRecords = useMemo(() => {
    return sortedRecords.filter((r) => {
      if (filterTahun !== 'ALL' && String(r.tahun) !== filterTahun) return false;
      if (filterTingkat !== 'ALL' && r.tingkat !== filterTingkat) return false;
      return true;
    });
  }, [sortedRecords, filterTahun, filterTingkat]);

  const pagedRecords = useMemo(
    () => paginateList(filteredRecords, page, 10),
    [filteredRecords, page],
  );

  const resetForm = () => {
    setEditingRecord(null);
    setFormTahun(String(currentYear));
    setFormNama('');
    setFormPeringkat('');
    setFormTingkat('Nasional');
    setFormKategori('');
    setFormBuktiUrl('');
  };

  const resetFilters = () => {
    setFilterTahun('ALL');
    setFilterTingkat('ALL');
    setPage(1);
  };

  const startEdit = (record: PrestasiUnitRecord) => {
    setEditingRecord(record);
    setFormTahun(String(record.tahun));
    setFormNama(record.namaPrestasi);
    setFormPeringkat(record.peringkat);
    setFormTingkat(record.tingkat);
    setFormKategori(record.kategori);
    setFormBuktiUrl(record.tautanBuktiDukung || '');
    setTimeout(() => {
      formRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, 50);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canManage) return;

    const tahunNum = Number(formTahun.trim());
    const cleanNama = formNama.trim();
    const cleanPeringkat = formPeringkat.trim();
    const cleanTingkat = formTingkat.trim();
    const cleanKategori = formKategori.trim();
    const cleanBukti = formBuktiUrl.trim();

    if (!Number.isInteger(tahunNum) || tahunNum < 2000 || tahunNum > 2100) {
      notify('error', 'Tahun harus berupa angka antara 2000 sampai 2100.');
      return;
    }
    if (!cleanNama || !cleanPeringkat || !cleanTingkat || !cleanKategori) {
      notify('error', 'Nama Prestasi, Peringkat, Tingkat, dan Kategori wajib diisi.');
      return;
    }

    let validatedBukti: string | undefined;
    if (cleanBukti) {
      const safe = safeExternalUrl(cleanBukti);
      if (!safe) {
        notify('error', 'Tautan Bukti Dukung harus berupa URL yang diawali https:// atau http://.');
        return;
      }
      validatedBukti = safe;
    }

    const entry: PrestasiUnitRecord = {
      id: editingRecord ? editingRecord.id : makePrestasiRecordId(),
      tahun: tahunNum,
      namaPrestasi: cleanNama,
      peringkat: cleanPeringkat,
      tingkat: cleanTingkat,
      kategori: cleanKategori,
      ...(validatedBukti ? { tautanBuktiDukung: validatedBukti } : {}),
      updatedAt: new Date().toISOString(),
    };

    const nextRecords = sortPrestasiRecords(
      editingRecord
        ? records.map((r) => (r.id === editingRecord.id ? entry : r))
        : [...records, entry],
    );

    setIsSaving(true);
    try {
      await onSaveRecords(nextRecords);
      notify(
        'success',
        editingRecord
          ? `Data prestasi "${cleanNama}" berhasil diperbarui.`
          : `Prestasi "${cleanNama}" berhasil direkam.`,
      );
      resetForm();
      if (!editingRecord) {
        setPage(1);
      }
    } catch (err) {
      notify(
        'error',
        err instanceof Error ? err.message : 'Gagal menyimpan data prestasi unit.',
      );
    } finally {
      setIsSaving(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget || !canManage) return;
    const targetName = deleteTarget.namaPrestasi;
    const nextRecords = records.filter((r) => r.id !== deleteTarget.id);
    setIsDeleting(true);
    try {
      await onSaveRecords(nextRecords);
      if (editingRecord?.id === deleteTarget.id) {
        resetForm();
      }
      notify('success', `Data prestasi "${targetName}" telah dihapus.`);
      setDeleteTarget(null);
    } catch (err) {
      notify(
        'error',
        err instanceof Error ? err.message : 'Gagal menghapus data prestasi unit.',
      );
    } finally {
      setIsDeleting(false);
    }
  };

  return (
    <div className="space-y-4">
      {/* Form Perekaman Prestasi Unit */}
      {canManage && (
        <form
          ref={formRef}
          onSubmit={handleSubmit}
          className="space-y-4 rounded-xl border border-[#E5EAF1] bg-white p-4 sm:p-5 dark:border-[#243B61] dark:bg-[#0F1F38]"
        >
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div>
              <h2 className="font-display text-sm font-semibold text-slate-900 sm:text-base dark:text-white">
                {editingRecord
                  ? `Ubah Prestasi Unit: ${editingRecord.namaPrestasi}`
                  : 'Form Perekaman Prestasi Unit'}
              </h2>
              <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                Catat capaian penghargaan dan prestasi Kanwil DJPb beserta tautan bukti dukungnya.
              </p>
            </div>
            {editingRecord && (
              <button
                type="button"
                disabled={isSaving}
                onClick={resetForm}
                className="inline-flex min-h-[34px] items-center rounded-lg border border-[#E5EAF1] bg-white px-3 text-xs font-medium text-slate-700 transition hover:bg-slate-50 disabled:opacity-50 dark:border-[#243B61] dark:bg-[#0A162B] dark:text-slate-200 dark:hover:bg-[#152A4A]"
              >
                Batal Ubah
              </button>
            )}
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-12">
            <label className="block sm:col-span-2">
              <span className="mb-1 block text-[11px] font-semibold text-slate-700 dark:text-slate-200">
                Tahun <span className="text-rose-500">*</span>
              </span>
              <input
                type="number"
                required
                min={2000}
                max={2100}
                step={1}
                value={formTahun}
                onChange={(e) => setFormTahun(e.target.value)}
                placeholder="2026"
                className="font-mono-tabular h-10 w-full rounded-lg border border-[#E5EAF1] bg-[#F8FAFC] px-3 text-xs text-slate-900 outline-none transition focus:border-pintu-primary focus:bg-white focus:ring-2 focus:ring-pintu-primary/15 dark:border-[#243B61] dark:bg-[#0A162B] dark:text-white dark:focus:border-pintu-accent dark:focus:ring-pintu-accent/20"
              />
            </label>

            <label className="block sm:col-span-6">
              <span className="mb-1 block text-[11px] font-semibold text-slate-700 dark:text-slate-200">
                Nama Prestasi <span className="text-rose-500">*</span>
              </span>
              <input
                type="text"
                required
                maxLength={200}
                value={formNama}
                onChange={(e) => setFormNama(e.target.value)}
                placeholder="Contoh: Kanwil DJPb Terbaik Pengelolaan Kinerja"
                className="h-10 w-full rounded-lg border border-[#E5EAF1] bg-[#F8FAFC] px-3 text-xs text-slate-900 outline-none transition focus:border-pintu-primary focus:bg-white focus:ring-2 focus:ring-pintu-primary/15 dark:border-[#243B61] dark:bg-[#0A162B] dark:text-white dark:focus:border-pintu-accent dark:focus:ring-pintu-accent/20"
              />
            </label>

            <label className="block sm:col-span-4">
              <span className="mb-1 block text-[11px] font-semibold text-slate-700 dark:text-slate-200">
                Peringkat <span className="text-rose-500">*</span>
              </span>
              <input
                type="text"
                required
                maxLength={100}
                list="prestasi-peringkat-options"
                value={formPeringkat}
                onChange={(e) => setFormPeringkat(e.target.value)}
                placeholder="Contoh: Juara 1 / Terbaik I"
                className="h-10 w-full rounded-lg border border-[#E5EAF1] bg-[#F8FAFC] px-3 text-xs text-slate-900 outline-none transition focus:border-pintu-primary focus:bg-white focus:ring-2 focus:ring-pintu-primary/15 dark:border-[#243B61] dark:bg-[#0A162B] dark:text-white dark:focus:border-pintu-accent dark:focus:ring-pintu-accent/20"
              />
              <datalist id="prestasi-peringkat-options">
                {PRESTASI_PERINGKAT_SUGGESTIONS.map((opt) => (
                  <option key={opt} value={opt} />
                ))}
              </datalist>
            </label>

            <label className="block sm:col-span-4">
              <span className="mb-1 block text-[11px] font-semibold text-slate-700 dark:text-slate-200">
                Tingkat <span className="text-rose-500">*</span>
              </span>
              <div className="relative">
                <select
                  required
                  value={formTingkat}
                  onChange={(e) => setFormTingkat(e.target.value)}
                  className="h-10 w-full appearance-none rounded-lg border border-[#E5EAF1] bg-[#F8FAFC] pr-8 pl-3 text-xs text-slate-900 outline-none transition focus:border-pintu-primary focus:bg-white focus:ring-2 focus:ring-pintu-primary/15 dark:border-[#243B61] dark:bg-[#0A162B] dark:text-white dark:focus:border-pintu-accent dark:focus:ring-pintu-accent/20"
                >
                  {PRESTASI_TINGKAT_OPTIONS.map((t) => (
                    <option key={t} value={t}>
                      {t}
                    </option>
                  ))}
                  {!(PRESTASI_TINGKAT_OPTIONS as readonly string[]).includes(formTingkat) && formTingkat && (
                    <option value={formTingkat}>{formTingkat}</option>
                  )}
                </select>
                <ChevronDown className="pointer-events-none absolute top-1/2 right-2.5 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
              </div>
            </label>

            <label className="block sm:col-span-4">
              <span className="mb-1 block text-[11px] font-semibold text-slate-700 dark:text-slate-200">
                Kategori <span className="text-rose-500">*</span>
              </span>
              <input
                type="text"
                required
                maxLength={100}
                list="prestasi-kategori-options"
                value={formKategori}
                onChange={(e) => setFormKategori(e.target.value)}
                placeholder="Contoh: Kinerja Organisasi"
                className="h-10 w-full rounded-lg border border-[#E5EAF1] bg-[#F8FAFC] px-3 text-xs text-slate-900 outline-none transition focus:border-pintu-primary focus:bg-white focus:ring-2 focus:ring-pintu-primary/15 dark:border-[#243B61] dark:bg-[#0A162B] dark:text-white dark:focus:border-pintu-accent dark:focus:ring-pintu-accent/20"
              />
              <datalist id="prestasi-kategori-options">
                {PRESTASI_KATEGORI_SUGGESTIONS.map((opt) => (
                  <option key={opt} value={opt} />
                ))}
              </datalist>
            </label>

            <label className="block sm:col-span-4">
              <span className="mb-1 block text-[11px] font-semibold text-slate-700 dark:text-slate-200">
                Tautan Bukti Dukung <span className="font-normal text-slate-400">(Opsional)</span>
              </span>
              <input
                type="url"
                maxLength={1000}
                value={formBuktiUrl}
                onChange={(e) => setFormBuktiUrl(e.target.value)}
                placeholder="https://drive.google.com/..."
                className="h-10 w-full rounded-lg border border-[#E5EAF1] bg-[#F8FAFC] px-3 text-xs text-slate-900 outline-none transition focus:border-pintu-primary focus:bg-white focus:ring-2 focus:ring-pintu-primary/15 dark:border-[#243B61] dark:bg-[#0A162B] dark:text-white dark:focus:border-pintu-accent dark:focus:ring-pintu-accent/20"
              />
            </label>
          </div>

          <div className="flex flex-wrap items-center justify-end gap-2 border-t border-[#E5EAF1] pt-3 dark:border-[#243B61]">
            {editingRecord && (
              <button
                type="button"
                disabled={isSaving}
                onClick={resetForm}
                className="inline-flex min-h-[40px] items-center rounded-lg border border-[#E5EAF1] px-3.5 text-xs font-medium text-slate-700 transition hover:bg-slate-50 disabled:opacity-50 dark:border-[#243B61] dark:text-slate-200 dark:hover:bg-[#152A4A]"
              >
                Batal
              </button>
            )}
            <button
              type="submit"
              disabled={isSaving}
              className="inline-flex min-h-[40px] w-full items-center justify-center gap-1.5 rounded-lg bg-pintu-primary px-4 text-xs font-semibold text-pintu-on-primary shadow-xs transition hover:bg-pintu-secondary disabled:opacity-50 sm:w-auto dark:bg-pintu-accent dark:text-pintu-on-accent dark:hover:bg-[#E5B852]"
            >
              {isSaving ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : editingRecord ? (
                <Check className="h-4 w-4" />
              ) : (
                <Plus className="h-4 w-4" />
              )}
              {isSaving
                ? 'Menyimpan...'
                : editingRecord
                  ? 'Simpan Perubahan'
                  : 'Simpan Prestasi'}
            </button>
          </div>
        </form>
      )}

      {/* Filter Tahun & Tingkat (di atas card data prestasi) */}
      <div className="rounded-xl border border-[#E5EAF1] bg-white p-3.5 sm:p-4 dark:border-[#243B61] dark:bg-[#0F1F38]">
        <div className="flex flex-col gap-2.5 sm:flex-row sm:items-end sm:justify-between">
          <div className="grid flex-1 grid-cols-1 gap-2.5 sm:max-w-lg sm:grid-cols-2">
            <label className="block min-w-0">
              <span className="mb-1 block text-[10px] font-semibold tracking-wider text-slate-500 uppercase dark:text-slate-400">
                Filter Tahun
              </span>
              <div className="relative">
                <select
                  aria-label="Filter tahun prestasi unit"
                  value={filterTahun}
                  onChange={(e) => {
                    setFilterTahun(e.target.value);
                    setPage(1);
                  }}
                  className="h-10 w-full appearance-none rounded-lg border border-[#E5EAF1] bg-[#F8FAFC] pr-8 pl-3 text-xs font-medium text-slate-800 outline-none transition focus:border-pintu-primary focus:bg-white dark:border-[#243B61] dark:bg-[#0A162B] dark:text-slate-100 dark:focus:border-pintu-accent"
                >
                  <option value="ALL">Semua Tahun ({sortedRecords.length})</option>
                  {availableYears.map(([yr, cnt]) => (
                    <option key={yr} value={String(yr)}>
                      {yr} ({cnt})
                    </option>
                  ))}
                </select>
                <ChevronDown className="pointer-events-none absolute top-1/2 right-2.5 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
              </div>
            </label>

            <label className="block min-w-0">
              <span className="mb-1 block text-[10px] font-semibold tracking-wider text-slate-500 uppercase dark:text-slate-400">
                Filter Tingkat
              </span>
              <div className="relative">
                <select
                  aria-label="Filter tingkat prestasi unit"
                  value={filterTingkat}
                  onChange={(e) => {
                    setFilterTingkat(e.target.value);
                    setPage(1);
                  }}
                  className="h-10 w-full appearance-none rounded-lg border border-[#E5EAF1] bg-[#F8FAFC] pr-8 pl-3 text-xs font-medium text-slate-800 outline-none transition focus:border-pintu-primary focus:bg-white dark:border-[#243B61] dark:bg-[#0A162B] dark:text-slate-100 dark:focus:border-pintu-accent"
                >
                  <option value="ALL">Semua Tingkat ({sortedRecords.length})</option>
                  {availableTingkat.map(([label, cnt]) => (
                    <option key={label} value={label}>
                      {label} ({cnt})
                    </option>
                  ))}
                </select>
                <ChevronDown className="pointer-events-none absolute top-1/2 right-2.5 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
              </div>
            </label>
          </div>

          {hasFilter && (
            <button
              type="button"
              onClick={resetFilters}
              className="inline-flex min-h-[38px] shrink-0 items-center justify-center gap-1.5 rounded-lg border border-[#E5EAF1] bg-[#F8FAFC] px-3 text-xs font-semibold text-pintu-ink transition hover:bg-slate-100 sm:self-end dark:border-[#243B61] dark:bg-[#0A162B] dark:text-pintu-accent-dark dark:hover:bg-[#152A4A]"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              Reset Filter
            </button>
          )}
        </div>
      </div>

      {/* Card Data Prestasi Unit */}
      <div className="space-y-4 rounded-xl border border-[#E5EAF1] bg-white p-4 sm:p-5 dark:border-[#243B61] dark:bg-[#0F1F38]">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Award className="h-4.5 w-4.5 shrink-0 text-pintu-accent" />
            <h2 className="font-display text-sm font-semibold text-slate-900 sm:text-base dark:text-white">
              Data Prestasi Unit
            </h2>
          </div>
          <span className="font-mono-tabular rounded-md bg-slate-100 px-2.5 py-1 text-[11px] font-semibold text-slate-700 dark:bg-slate-800 dark:text-slate-200">
            {hasFilter
              ? `${filteredRecords.length} / ${sortedRecords.length} Prestasi`
              : `${sortedRecords.length} Prestasi`}
          </span>
        </div>

        {sortedRecords.length === 0 ? (
          <div className="rounded-lg border border-dashed border-[#D7E0EC] bg-[#F8FAFC] px-4 py-8 text-center text-xs text-slate-500 dark:border-[#243B61] dark:bg-[#0A162B] dark:text-slate-400">
            Belum ada data prestasi unit yang direkam. Gunakan form di atas untuk menambahkan capaian prestasi pertama.
          </div>
        ) : filteredRecords.length === 0 ? (
          <div className="rounded-lg border border-dashed border-[#D7E0EC] bg-[#F8FAFC] px-4 py-8 text-center text-xs text-slate-500 dark:border-[#243B61] dark:bg-[#0A162B] dark:text-slate-400">
            <p>Tidak ada data prestasi yang sesuai dengan filter Tahun atau Tingkat yang dipilih.</p>
            <button
              type="button"
              onClick={resetFilters}
              className="mt-2.5 inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-[#E5EAF1] bg-white px-3 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-[#243B61] dark:bg-[#0F1F38] dark:text-slate-200 dark:hover:bg-[#152A4A]"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              Tampilkan Semua
            </button>
          </div>
        ) : (
          <>
            {/* Tabel Desktop */}
            <div className="hidden overflow-x-auto rounded-lg border border-[#E5EAF1] md:block dark:border-[#243B61]">
              <table className="w-full min-w-[720px] border-collapse text-left text-xs">
                <thead>
                  <tr className="border-b border-[#E5EAF1] bg-[#F8FAFC] text-[11px] font-semibold text-slate-600 uppercase dark:border-[#243B61] dark:bg-[#0A162B] dark:text-slate-300">
                    <th className="px-3.5 py-2.5 whitespace-nowrap">Tahun</th>
                    <th className="px-3.5 py-2.5">Nama Prestasi</th>
                    <th className="px-3.5 py-2.5 whitespace-nowrap">Peringkat</th>
                    <th className="px-3.5 py-2.5 whitespace-nowrap">Tingkat</th>
                    <th className="px-3.5 py-2.5 whitespace-nowrap">Kategori</th>
                    <th className="px-3.5 py-2.5 whitespace-nowrap">Bukti Dukung</th>
                    {canManage && <th className="px-3.5 py-2.5 text-right whitespace-nowrap">Aksi</th>}
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E5EAF1] dark:divide-[#243B61]">
                  {pagedRecords.rows.map((r) => {
                    const safeUrl = safeExternalUrl(r.tautanBuktiDukung);
                    const isEditing = editingRecord?.id === r.id;
                    return (
                      <tr
                        key={r.id}
                        className={`transition ${
                          isEditing
                            ? 'bg-pintu-primary/5 dark:bg-pintu-accent/10'
                            : 'hover:bg-slate-50/80 dark:hover:bg-[#152A4A]/50'
                        }`}
                      >
                        <td className="font-mono-tabular px-3.5 py-3 font-semibold text-slate-900 whitespace-nowrap dark:text-white">
                          {r.tahun}
                        </td>
                        <td className="px-3.5 py-3 font-medium text-slate-900 dark:text-slate-100">
                          {r.namaPrestasi}
                        </td>
                        <td className="px-3.5 py-3 text-slate-700 whitespace-nowrap dark:text-slate-200">
                          {r.peringkat}
                        </td>
                        <td className="px-3.5 py-3 whitespace-nowrap">
                          <span className={`inline-flex rounded px-2 py-0.5 text-[10px] font-semibold ${getTingkatBadgeClass(r.tingkat)}`}>
                            {r.tingkat}
                          </span>
                        </td>
                        <td className="px-3.5 py-3 text-slate-600 whitespace-nowrap dark:text-slate-300">
                          {r.kategori}
                        </td>
                        <td className="px-3.5 py-3 whitespace-nowrap">
                          {safeUrl ? (
                            <a
                              href={safeUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 rounded-md border border-[#E5EAF1] bg-white px-2.5 py-1 text-[11px] font-semibold text-pintu-ink transition hover:border-pintu-primary hover:bg-pintu-primary/5 dark:border-[#243B61] dark:bg-[#0A162B] dark:text-pintu-accent-dark dark:hover:border-pintu-accent"
                            >
                              <ExternalLink className="h-3 w-3" />
                              Buka Bukti
                            </a>
                          ) : (
                            <span className="text-[11px] text-slate-400">-</span>
                          )}
                        </td>
                        {canManage && (
                          <td className="px-3.5 py-3 text-right whitespace-nowrap">
                            <div className="inline-flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => startEdit(r)}
                                className="inline-flex min-h-[32px] items-center gap-1 rounded-md border border-[#E5EAF1] bg-white px-2.5 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-50 dark:border-[#243B61] dark:bg-[#0A162B] dark:text-slate-200 dark:hover:bg-[#152A4A]"
                              >
                                <Pencil className="h-3 w-3" />
                                Ubah
                              </button>
                              <button
                                type="button"
                                onClick={() => setDeleteTarget(r)}
                                className="inline-flex min-h-[32px] items-center gap-1 rounded-md border border-rose-200 bg-white px-2.5 py-1 text-[11px] font-medium text-rose-600 hover:bg-rose-50 dark:border-rose-900/50 dark:bg-[#0A162B] dark:text-rose-400 dark:hover:bg-rose-950/40"
                              >
                                <Trash2 className="h-3 w-3" />
                                Hapus
                              </button>
                            </div>
                          </td>
                        )}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {/* Kartu Mobile / PWA */}
            <div className="space-y-2.5 md:hidden">
              {pagedRecords.rows.map((r) => {
                const safeUrl = safeExternalUrl(r.tautanBuktiDukung);
                const isEditing = editingRecord?.id === r.id;
                return (
                  <div
                    key={r.id}
                    className={`space-y-2.5 rounded-lg border p-3.5 text-xs transition ${
                      isEditing
                        ? 'border-pintu-primary bg-pintu-primary/5 dark:border-pintu-accent dark:bg-pintu-accent/10'
                        : 'border-[#E5EAF1] bg-[#F8FAFC]/60 dark:border-[#243B61] dark:bg-[#0A162B]/60'
                    }`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="font-mono-tabular rounded bg-slate-200/80 px-1.5 py-0.5 text-[10px] font-bold text-slate-800 dark:bg-slate-800 dark:text-slate-100">
                          {r.tahun}
                        </span>
                        <span className={`rounded px-2 py-0.5 text-[10px] font-semibold ${getTingkatBadgeClass(r.tingkat)}`}>
                          {r.tingkat}
                        </span>
                      </div>
                      <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                        {r.kategori}
                      </span>
                    </div>

                    <div>
                      <p className="font-semibold text-slate-900 dark:text-white">{r.namaPrestasi}</p>
                      <p className="mt-0.5 text-[11px] text-slate-600 dark:text-slate-300">
                        Peringkat: <strong className="text-slate-800 dark:text-slate-100">{r.peringkat}</strong>
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#E5EAF1] pt-2 dark:border-[#243B61]">
                      {safeUrl ? (
                        <a
                          href={safeUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex min-h-[36px] items-center gap-1 rounded-md border border-[#E5EAF1] bg-white px-2.5 text-[11px] font-semibold text-pintu-ink dark:border-[#243B61] dark:bg-[#0F1F38] dark:text-pintu-accent-dark"
                        >
                          <ExternalLink className="h-3.5 w-3.5" />
                          Buka Bukti
                        </a>
                      ) : (
                        <span className="text-[11px] text-slate-400">Tanpa tautan bukti</span>
                      )}

                      {canManage && (
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => startEdit(r)}
                            className="inline-flex min-h-[36px] items-center gap-1 rounded-md border border-[#E5EAF1] bg-white px-2.5 text-[11px] font-medium text-slate-700 dark:border-[#243B61] dark:bg-[#0F1F38] dark:text-slate-200"
                          >
                            <Pencil className="h-3.5 w-3.5" />
                            Ubah
                          </button>
                          <button
                            type="button"
                            onClick={() => setDeleteTarget(r)}
                            className="inline-flex min-h-[36px] items-center gap-1 rounded-md border border-rose-200 bg-white px-2.5 text-[11px] font-medium text-rose-600 dark:border-rose-900/50 dark:bg-[#0F1F38] dark:text-rose-400"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                            Hapus
                          </button>
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>

            <PaginationControls
              page={pagedRecords.safePage}
              totalPages={pagedRecords.totalPages}
              totalItems={filteredRecords.length}
              pageSize={10}
              onPageChange={setPage}
            />
          </>
        )}
      </div>

      {/* Modal Konfirmasi Hapus */}
      <ModalShell
        open={Boolean(deleteTarget)}
        title="Hapus Data Prestasi Unit?"
        onClose={() => {
          if (!isDeleting) setDeleteTarget(null);
        }}
        maxWidthClass="max-w-md"
      >
        {deleteTarget && (
          <div className="space-y-4 text-xs text-slate-600 dark:text-slate-300">
            <p>
              Anda akan menghapus data prestasi{' '}
              <strong className="text-slate-900 dark:text-white">
                {deleteTarget.namaPrestasi} ({deleteTarget.tahun})
              </strong>
              . Tindakan ini tidak dapat dibatalkan.
            </p>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                disabled={isDeleting}
                onClick={() => setDeleteTarget(null)}
                className="min-h-[38px] rounded-lg border border-[#E5EAF1] px-3.5 font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50 dark:border-[#243B61] dark:text-slate-200 dark:hover:bg-[#152A4A]"
              >
                Batal
              </button>
              <button
                type="button"
                disabled={isDeleting}
                onClick={handleConfirmDelete}
                className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg bg-rose-600 px-3.5 font-semibold text-white hover:bg-rose-700 disabled:opacity-50"
              >
                {isDeleting ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Trash2 className="h-3.5 w-3.5" />}
                {isDeleting ? 'Menghapus...' : 'Hapus'}
              </button>
            </div>
          </div>
        )}
      </ModalShell>
    </div>
  );
};

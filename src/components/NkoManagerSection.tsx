import React, { useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  Award,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Download,
  FileSpreadsheet,
  Pencil,
  Plus,
  Trash2,
  Upload,
} from 'lucide-react';
import type { NkoRecord, NkoTriwulan, NkoUnitJenis } from '../types/pintu';
import {
  computeNkoPredikat,
  DEFAULT_KANWIL_UNIT_NAME,
  DEFAULT_KPPN_SUGGESTIONS,
  downloadNkoTemplateXlsx,
  exportNkoXlsx,
  formatNkoScore,
  makeNkoCompositeKey,
  makeNkoRecordId,
  NKO_MAX_SCORE,
  NKO_PERSPECTIVE_MAX,
  NKO_TRIWULAN_OPTIONS,
  NKO_UNIT_JENIS_OPTIONS,
  type ParsedNkoImportResult,
  parseFlexibleNumber,
  parseNkoImportFile,
  sortNkoRecords,
  upsertNkoRecords,
} from '../utils/nkoExcel';
import { paginateList } from '../utils/formatters';
import { ModalShell, PaginationControls } from './CommonUI';

interface NkoManagerSectionProps {
  records: NkoRecord[];
  onSaveRecords: (nextRecords: NkoRecord[]) => Promise<void>;
  notify: (type: 'success' | 'error' | 'info', message: string) => void;
  defaultExpanded?: boolean;
}

interface NkoFormState {
  id?: string;
  tahun: string;
  triwulan: NkoTriwulan;
  jenisUnit: NkoUnitJenis;
  namaUnit: string;
  skorNko: string;
  target: string;
  stakeholder: string;
  customer: string;
  internalProcess: string;
  learningGrowth: string;
  catatan: string;
}

function createInitialFormState(jenisUnit: NkoUnitJenis = 'Kanwil'): NkoFormState {
  return {
    tahun: String(new Date().getFullYear()),
    triwulan: 'TW I',
    jenisUnit,
    namaUnit: jenisUnit === 'Kanwil' ? DEFAULT_KANWIL_UNIT_NAME : '',
    skorNko: '',
    target: '100',
    stakeholder: '',
    customer: '',
    internalProcess: '',
    learningGrowth: '',
    catatan: '',
  };
}

export const NkoManagerSection: React.FC<NkoManagerSectionProps> = ({
  records,
  onSaveRecords,
  notify,
  defaultExpanded = false,
}) => {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [expanded, setExpanded] = useState(defaultExpanded);
  const [filterYear, setFilterYear] = useState<string>('ALL');
  const [filterJenis, setFilterJenis] = useState<'ALL' | NkoUnitJenis>('ALL');
  const [tablePage, setTablePage] = useState(1);

  const [formOpen, setFormOpen] = useState(false);
  const [formState, setFormState] = useState<NkoFormState>(() => createInitialFormState('Kanwil'));
  const [formError, setFormError] = useState('');
  const [editingKey, setEditingKey] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);

  const [deleteTarget, setDeleteTarget] = useState<NkoRecord | null>(null);

  const [isParsingExcel, setIsParsingExcel] = useState(false);
  const [importPreview, setImportPreview] = useState<ParsedNkoImportResult | null>(null);
  const [importFileName, setImportFileName] = useState('');

  const sortedRecords = useMemo(() => sortNkoRecords(records), [records]);

  const availableYears = useMemo(() => {
    const yrs = new Set<number>();
    for (const r of sortedRecords) yrs.add(r.tahun);
    return Array.from(yrs).sort((a, b) => b - a);
  }, [sortedRecords]);

  const filteredRecords = useMemo(() => {
    return sortedRecords.filter((r) => {
      if (filterYear !== 'ALL' && String(r.tahun) !== filterYear) return false;
      if (filterJenis !== 'ALL' && r.jenisUnit !== filterJenis) return false;
      return true;
    });
  }, [sortedRecords, filterYear, filterJenis]);

  const paginatedRecords = useMemo(
    () => paginateList(filteredRecords, tablePage, 10),
    [filteredRecords, tablePage],
  );

  const latestKanwil = useMemo(
    () => sortedRecords.find((r) => r.jenisUnit === 'Kanwil') || null,
    [sortedRecords],
  );

  const kppnCount = useMemo(
    () => new Set(sortedRecords.filter((r) => r.jenisUnit === 'KPPN').map((r) => r.namaUnit)).size,
    [sortedRecords],
  );

  const openCreateForm = (jenis: NkoUnitJenis = 'Kanwil') => {
    setEditingKey(null);
    setFormError('');
    setFormState(createInitialFormState(jenis));
    setFormOpen(true);
  };

  const openEditForm = (rec: NkoRecord) => {
    setEditingKey(makeNkoCompositeKey(rec));
    setFormError('');
    setFormState({
      id: rec.id,
      tahun: String(rec.tahun),
      triwulan: rec.triwulan,
      jenisUnit: rec.jenisUnit,
      namaUnit: rec.namaUnit,
      skorNko: String(rec.skorNko),
      target: String(rec.target ?? 100),
      stakeholder: rec.perspektif.stakeholder !== null ? String(rec.perspektif.stakeholder) : '',
      customer: rec.perspektif.customer !== null ? String(rec.perspektif.customer) : '',
      internalProcess:
        rec.perspektif.internalProcess !== null ? String(rec.perspektif.internalProcess) : '',
      learningGrowth:
        rec.perspektif.learningGrowth !== null ? String(rec.perspektif.learningGrowth) : '',
      catatan: rec.catatan || '',
    });
    setFormOpen(true);
  };

  const handleSubmitForm = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError('');

    const tahunNum = Number(formState.tahun);
    if (!Number.isInteger(tahunNum) || tahunNum < 2000 || tahunNum > 2100) {
      setFormError('Tahun harus berupa angka 4 digit (2000–2100).');
      return;
    }
    const namaUnit = formState.namaUnit.trim();
    if (!namaUnit) {
      setFormError('Nama unit wajib diisi.');
      return;
    }
    const skorNko = parseFlexibleNumber(formState.skorNko);
    if (skorNko === null || skorNko < 0 || skorNko > NKO_MAX_SCORE) {
      setFormError(`Skor NKO wajib diisi dengan angka antara 0 hingga ${NKO_MAX_SCORE}.`);
      return;
    }
    const targetParsed = parseFlexibleNumber(formState.target);
    const target =
      formState.target.trim() === ''
        ? 100
        : targetParsed !== null && targetParsed > 0 && targetParsed <= NKO_MAX_SCORE
          ? targetParsed
          : null;
    if (target === null) {
      setFormError(`Target harus angka antara 1 hingga ${NKO_MAX_SCORE}.`);
      return;
    }

    const parseOpt = (raw: string, label: string, max: number): number | null | 'INVALID' => {
      if (raw.trim() === '') return null;
      const n = parseFlexibleNumber(raw);
      if (n === null || n < 0 || n > max) {
        setFormError(`Skor perspektif ${label} harus angka 0–${max} atau dikosongkan.`);
        return 'INVALID';
      }
      return n;
    };

    const stakeholder = parseOpt(
      formState.stakeholder,
      'Stakeholder',
      NKO_PERSPECTIVE_MAX.stakeholder,
    );
    if (stakeholder === 'INVALID') return;
    const customer = parseOpt(formState.customer, 'Customer', NKO_PERSPECTIVE_MAX.customer);
    if (customer === 'INVALID') return;
    const internalProcess = parseOpt(
      formState.internalProcess,
      'Internal Process',
      NKO_PERSPECTIVE_MAX.internalProcess,
    );
    if (internalProcess === 'INVALID') return;
    const learningGrowth = parseOpt(
      formState.learningGrowth,
      'Learning and Growth',
      NKO_PERSPECTIVE_MAX.learningGrowth,
    );
    if (learningGrowth === 'INVALID') return;

    const newRec: NkoRecord = {
      id:
        formState.id ||
        makeNkoRecordId({
          tahun: tahunNum,
          triwulan: formState.triwulan,
          jenisUnit: formState.jenisUnit,
          namaUnit,
        }),
      tahun: tahunNum,
      triwulan: formState.triwulan,
      jenisUnit: formState.jenisUnit,
      namaUnit: namaUnit.slice(0, 100),
      skorNko,
      target,
      perspektif: {
        stakeholder,
        customer,
        internalProcess,
        learningGrowth,
      },
      ...(formState.catatan.trim() ? { catatan: formState.catatan.trim().slice(0, 240) } : {}),
      updatedAt: new Date().toISOString(),
    };

    const baseList = editingKey
      ? records.filter((r) => makeNkoCompositeKey(r) !== editingKey)
      : records;
    const { merged, updated } = upsertNkoRecords(baseList, [newRec]);

    setIsSaving(true);
    try {
      await onSaveRecords(merged);
      notify(
        'success',
        editingKey || updated > 0
          ? `Data NKO ${newRec.namaUnit} (${newRec.triwulan} ${newRec.tahun}) berhasil diperbarui.`
          : `Data NKO ${newRec.namaUnit} (${newRec.triwulan} ${newRec.tahun}) berhasil ditambahkan.`,
      );
      setFormOpen(false);
      setExpanded(true);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Gagal menyimpan data NKO.');
    } finally {
      setIsSaving(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setIsSaving(true);
    try {
      const targetKey = makeNkoCompositeKey(deleteTarget);
      const next = records.filter((r) => makeNkoCompositeKey(r) !== targetKey);
      await onSaveRecords(next);
      notify(
        'success',
        `Data NKO ${deleteTarget.namaUnit} (${deleteTarget.triwulan} ${deleteTarget.tahun}) dihapus.`,
      );
      setDeleteTarget(null);
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Gagal menghapus data NKO.');
    } finally {
      setIsSaving(false);
    }
  };

  const handleExcelFileSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setIsParsingExcel(true);
    try {
      const result = await parseNkoImportFile(file);
      if (result.rows.length === 0) {
        notify('error', 'File Excel tidak berisi baris data NKO untuk diimpor.');
        return;
      }
      setImportFileName(file.name);
      setImportPreview(result);
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Gagal membaca file Excel NKO.');
    } finally {
      setIsParsingExcel(false);
    }
  };

  const handleConfirmImport = async () => {
    if (!importPreview || importPreview.validRecords.length === 0) return;
    setIsSaving(true);
    try {
      const { merged, added, updated } = upsertNkoRecords(records, importPreview.validRecords);
      await onSaveRecords(merged);
      notify(
        'success',
        `Impor NKO selesai: ${added} data baru ditambahkan, ${updated} data diperbarui.`,
      );
      setImportPreview(null);
      setImportFileName('');
      setExpanded(true);
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Gagal menyimpan hasil impor NKO.');
    } finally {
      setIsSaving(false);
    }
  };

  const handleDownloadTemplate = () => {
    try {
      downloadNkoTemplateXlsx();
      notify('info', 'Template Excel NKO (Template_NKO_PINTU.xlsx) berhasil diunduh.');
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Gagal membuat template Excel.');
    }
  };

  const handleExport = () => {
    if (sortedRecords.length === 0) {
      notify('info', 'Belum ada data NKO untuk diekspor.');
      return;
    }
    try {
      exportNkoXlsx(sortedRecords);
      notify('success', 'Data NKO berhasil diekspor ke file Excel.');
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Gagal mengekspor data NKO.');
    }
  };

  return (
    <section
      id="kelola-data-nko"
      aria-label="Kelola Data Nilai Kinerja Organisasi (NKO)"
      className="rounded-xl border border-[#E5EAF1] bg-white transition-colors dark:border-[#243B61] dark:bg-[#0F1F38]"
    >
      {/* Header Ringkas */}
      <div className="flex flex-col gap-3 p-3.5 sm:p-4 lg:flex-row lg:items-center lg:justify-between">
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <Award className="h-4 w-4 shrink-0 text-pintu-ink dark:text-pintu-accent-dark" />
            <h2 className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100">
              Data Infografis NKO (Kanwil &amp; KPPN)
            </h2>
            <span className="rounded-md bg-slate-100 px-2 py-0.5 text-[11px] font-semibold text-slate-700 font-mono-tabular dark:bg-[#152A4A] dark:text-slate-200">
              {sortedRecords.length} entri
            </span>
          </div>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-300">
            {latestKanwil ? (
              <>
                Terbaru Kanwil:{' '}
                <strong className="font-mono-tabular text-slate-800 dark:text-slate-100">
                  {formatNkoScore(latestKanwil.skorNko)}
                </strong>{' '}
                ({latestKanwil.triwulan} {latestKanwil.tahun})
                {kppnCount > 0 ? ` · ${kppnCount} KPPN tercatat` : ''}. Ditampilkan khusus di Dashboard
                Pimpinan, SDM &amp; Kinerja, dan Admin.
              </>
            ) : (
              'Kelola skor NKO triwulanan Kanwil & KPPN beserta 4 perspektif melalui form atau impor template Excel.'
            )}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <input
            ref={fileInputRef}
            type="file"
            accept=".xlsx,.xls,.csv"
            onChange={handleExcelFileSelected}
            className="hidden"
          />
          <button
            type="button"
            onClick={handleDownloadTemplate}
            className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-[#E5EAF1] bg-white px-3 text-xs font-semibold text-slate-700 transition hover:bg-slate-50 dark:border-[#243B61] dark:bg-[#0A162B] dark:text-slate-200 dark:hover:bg-[#152A4A]"
          >
            <Download className="h-3.5 w-3.5" />
            Template Excel
          </button>
          <button
            type="button"
            disabled={isParsingExcel}
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-[#E5EAF1] bg-white px-3 text-xs font-semibold text-slate-700 transition hover:bg-slate-50 disabled:opacity-50 dark:border-[#243B61] dark:bg-[#0A162B] dark:text-slate-200 dark:hover:bg-[#152A4A]"
          >
            <Upload className="h-3.5 w-3.5" />
            {isParsingExcel ? 'Membaca...' : 'Impor Excel'}
          </button>
          <button
            type="button"
            onClick={() => openCreateForm('Kanwil')}
            className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg bg-pintu-primary px-3.5 text-xs font-semibold text-pintu-on-primary shadow-xs transition hover:bg-pintu-secondary active:scale-[0.98]"
          >
            <Plus className="h-3.5 w-3.5 text-pintu-accent" />
            Input NKO
          </button>
          <button
            type="button"
            onClick={() => setExpanded((v) => !v)}
            aria-expanded={expanded}
            className="inline-flex min-h-[38px] items-center gap-1 rounded-lg border border-[#E5EAF1] bg-[#F8FAFC] px-2.5 text-xs font-semibold text-slate-600 transition hover:text-slate-900 dark:border-[#243B61] dark:bg-[#0A162B] dark:text-slate-300 dark:hover:text-white"
          >
            {expanded ? (
              <>
                Tutup
                <ChevronUp className="h-3.5 w-3.5" />
              </>
            ) : (
              <>
                Daftar
                <ChevronDown className="h-3.5 w-3.5" />
              </>
            )}
          </button>
        </div>
      </div>

      {/* Tabel Data Tersimpan (Collapsible) */}
      {expanded && (
        <div className="border-t border-[#E5EAF1] p-3.5 sm:p-4 dark:border-[#243B61]">
          <div className="mb-3 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex flex-wrap items-center gap-2">
              <select
                value={filterYear}
                onChange={(e) => {
                  setFilterYear(e.target.value);
                  setTablePage(1);
                }}
                aria-label="Filter tahun NKO"
                className="min-h-[36px] rounded-lg border border-[#E5EAF1] bg-[#F8FAFC] px-2.5 text-xs font-semibold text-slate-700 outline-none focus:border-pintu-primary dark:border-[#243B61] dark:bg-[#0A162B] dark:text-slate-200 dark:focus:border-pintu-accent"
              >
                <option value="ALL">Semua Tahun</option>
                {availableYears.map((yr) => (
                  <option key={yr} value={String(yr)}>
                    {yr}
                  </option>
                ))}
              </select>
              <select
                value={filterJenis}
                onChange={(e) => {
                  setFilterJenis(e.target.value as 'ALL' | NkoUnitJenis);
                  setTablePage(1);
                }}
                aria-label="Filter jenis unit NKO"
                className="min-h-[36px] rounded-lg border border-[#E5EAF1] bg-[#F8FAFC] px-2.5 text-xs font-semibold text-slate-700 outline-none focus:border-pintu-primary dark:border-[#243B61] dark:bg-[#0A162B] dark:text-slate-200 dark:focus:border-pintu-accent"
              >
                <option value="ALL">Kanwil &amp; KPPN</option>
                <option value="Kanwil">Kanwil saja</option>
                <option value="KPPN">KPPN saja</option>
              </select>
            </div>
            {sortedRecords.length > 0 && (
              <button
                type="button"
                onClick={handleExport}
                className="inline-flex min-h-[36px] items-center justify-center gap-1.5 rounded-lg border border-[#E5EAF1] bg-white px-3 text-xs font-semibold text-slate-700 transition hover:bg-slate-50 dark:border-[#243B61] dark:bg-[#0A162B] dark:text-slate-200 dark:hover:bg-[#152A4A]"
              >
                <FileSpreadsheet className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
                Ekspor Excel
              </button>
            )}
          </div>

          {filteredRecords.length === 0 ? (
            <div className="rounded-xl border border-dashed border-[#CBD5E1] bg-[#F8FAFC] px-4 py-8 text-center dark:border-[#2A456F] dark:bg-[#0A162B]">
              <p className="text-xs font-semibold text-slate-700 dark:text-slate-200">
                Belum ada data NKO pada filter ini
              </p>
              <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
                Tambahkan melalui tombol &ldquo;Input NKO&rdquo; atau unggah file Excel menggunakan
                template resmi.
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto rounded-lg border border-[#E5EAF1] dark:border-[#243B61]">
              <table className="w-full min-w-[760px] text-left text-xs">
                <thead className="bg-[#F8FAFC] text-[11px] font-semibold text-slate-600 dark:bg-[#0A162B] dark:text-slate-300">
                  <tr>
                    <th className="px-3 py-2.5">Periode</th>
                    <th className="px-3 py-2.5">Unit</th>
                    <th className="px-3 py-2.5 text-right">NKO /120</th>
                    <th className="px-3 py-2.5">Predikat</th>
                    <th className="px-3 py-2.5 text-right">Stakeholder /36</th>
                    <th className="px-3 py-2.5 text-right">Customer /24</th>
                    <th className="px-3 py-2.5 text-right">Internal /30</th>
                    <th className="px-3 py-2.5 text-right">L&amp;G /30</th>
                    <th className="px-3 py-2.5 text-right">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E5EAF1] dark:divide-[#243B61]">
                  {paginatedRecords.rows.map((rec) => {
                    const pred = computeNkoPredikat(rec.skorNko);
                    return (
                      <tr
                        key={rec.id}
                        className="bg-white transition hover:bg-[#F8FAFC] dark:bg-[#0F1F38] dark:hover:bg-[#152A4A]/60"
                      >
                        <td className="px-3 py-2.5 whitespace-nowrap font-mono-tabular text-slate-700 dark:text-slate-200">
                          {rec.triwulan} {rec.tahun}
                        </td>
                        <td className="px-3 py-2.5">
                          <div className="font-semibold text-slate-900 dark:text-slate-100">
                            {rec.namaUnit}
                          </div>
                          <div className="text-[11px] text-slate-500 dark:text-slate-400">
                            {rec.jenisUnit}
                            {rec.catatan ? ` · ${rec.catatan}` : ''}
                          </div>
                        </td>
                        <td className="px-3 py-2.5 text-right font-mono-tabular font-semibold text-slate-900 dark:text-white">
                          {formatNkoScore(rec.skorNko)}
                          <div className="text-[10px] font-normal text-slate-500 dark:text-slate-400">
                            Target {formatNkoScore(rec.target)}
                          </div>
                        </td>
                        <td className="px-3 py-2.5 whitespace-nowrap">
                          <span
                            className={`inline-flex items-center rounded-md px-2 py-0.5 text-[11px] font-semibold ${pred.badgeClass}`}
                          >
                            {pred.label}
                          </span>
                        </td>
                        <td className="px-3 py-2.5 text-right font-mono-tabular text-slate-700 dark:text-slate-300">
                          {formatNkoScore(rec.perspektif.stakeholder)}
                        </td>
                        <td className="px-3 py-2.5 text-right font-mono-tabular text-slate-700 dark:text-slate-300">
                          {formatNkoScore(rec.perspektif.customer)}
                        </td>
                        <td className="px-3 py-2.5 text-right font-mono-tabular text-slate-700 dark:text-slate-300">
                          {formatNkoScore(rec.perspektif.internalProcess)}
                        </td>
                        <td className="px-3 py-2.5 text-right font-mono-tabular text-slate-700 dark:text-slate-300">
                          {formatNkoScore(rec.perspektif.learningGrowth)}
                        </td>
                        <td className="px-3 py-2.5 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => openEditForm(rec)}
                              aria-label={`Edit NKO ${rec.namaUnit} ${rec.triwulan} ${rec.tahun}`}
                              className="rounded-md p-1.5 text-slate-500 transition hover:bg-slate-100 hover:text-pintu-ink dark:text-slate-300 dark:hover:bg-[#1E355B] dark:hover:text-pintu-accent-dark"
                            >
                              <Pencil className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => setDeleteTarget(rec)}
                              aria-label={`Hapus NKO ${rec.namaUnit} ${rec.triwulan} ${rec.tahun}`}
                              className="rounded-md p-1.5 text-slate-500 transition hover:bg-rose-50 hover:text-rose-600 dark:text-slate-300 dark:hover:bg-rose-950/50 dark:hover:text-rose-300"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}

          {filteredRecords.length > 0 && (
            <div className="mt-3">
              <PaginationControls
                page={paginatedRecords.safePage}
                totalPages={paginatedRecords.totalPages}
                totalItems={filteredRecords.length}
                onPageChange={setTablePage}
              />
            </div>
          )}
        </div>
      )}

      {/* Modal Form Input / Edit NKO */}
      <ModalShell
        open={formOpen}
        onClose={() => !isSaving && setFormOpen(false)}
        title={editingKey ? 'Edit Data NKO Triwulanan' : 'Input Data NKO Triwulanan'}
        subtitle="Masukkan skor NKO Kanwil atau KPPN beserta rincian 4 perspektif Balanced Scorecard."
        maxWidthClass="max-w-xl"
      >
        <form onSubmit={handleSubmitForm} className="space-y-4 text-xs">
          {formError && (
            <div className="flex items-start gap-2 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-rose-800 dark:border-rose-800/60 dark:bg-rose-950/40 dark:text-rose-200">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{formError}</span>
            </div>
          )}

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <label className="space-y-1">
              <span className="font-semibold text-slate-700 dark:text-slate-200">Tahun</span>
              <input
                type="number"
                min={2000}
                max={2100}
                required
                value={formState.tahun}
                onChange={(e) => setFormState((s) => ({ ...s, tahun: e.target.value }))}
                className="min-h-[40px] w-full rounded-lg border border-[#E5EAF1] bg-[#F8FAFC] px-3 font-mono-tabular text-slate-900 outline-none focus:border-pintu-primary dark:border-[#243B61] dark:bg-[#0A162B] dark:text-slate-100 dark:focus:border-pintu-accent"
              />
            </label>
            <label className="space-y-1">
              <span className="font-semibold text-slate-700 dark:text-slate-200">Triwulan</span>
              <select
                value={formState.triwulan}
                onChange={(e) =>
                  setFormState((s) => ({ ...s, triwulan: e.target.value as NkoTriwulan }))
                }
                className="min-h-[40px] w-full rounded-lg border border-[#E5EAF1] bg-[#F8FAFC] px-3 text-slate-900 outline-none focus:border-pintu-primary dark:border-[#243B61] dark:bg-[#0A162B] dark:text-slate-100 dark:focus:border-pintu-accent"
              >
                {NKO_TRIWULAN_OPTIONS.map((tw) => (
                  <option key={tw} value={tw}>
                    {tw}
                  </option>
                ))}
              </select>
            </label>
            <label className="space-y-1">
              <span className="font-semibold text-slate-700 dark:text-slate-200">Jenis Unit</span>
              <select
                value={formState.jenisUnit}
                onChange={(e) => {
                  const nextJenis = e.target.value as NkoUnitJenis;
                  setFormState((s) => ({
                    ...s,
                    jenisUnit: nextJenis,
                    namaUnit:
                      nextJenis === 'Kanwil'
                        ? DEFAULT_KANWIL_UNIT_NAME
                        : s.namaUnit === DEFAULT_KANWIL_UNIT_NAME
                          ? ''
                          : s.namaUnit,
                  }));
                }}
                className="min-h-[40px] w-full rounded-lg border border-[#E5EAF1] bg-[#F8FAFC] px-3 text-slate-900 outline-none focus:border-pintu-primary dark:border-[#243B61] dark:bg-[#0A162B] dark:text-slate-100 dark:focus:border-pintu-accent"
              >
                {NKO_UNIT_JENIS_OPTIONS.map((j) => (
                  <option key={j} value={j}>
                    {j}
                  </option>
                ))}
              </select>
            </label>
          </div>

          <label className="block space-y-1">
            <span className="font-semibold text-slate-700 dark:text-slate-200">Nama Unit</span>
            <input
              type="text"
              required
              list="nko-unit-suggestions"
              value={formState.namaUnit}
              onChange={(e) => setFormState((s) => ({ ...s, namaUnit: e.target.value }))}
              placeholder={
                formState.jenisUnit === 'Kanwil'
                  ? DEFAULT_KANWIL_UNIT_NAME
                  : 'Contoh: KPPN Bandar Lampung'
              }
              className="min-h-[40px] w-full rounded-lg border border-[#E5EAF1] bg-[#F8FAFC] px-3 text-slate-900 outline-none focus:border-pintu-primary dark:border-[#243B61] dark:bg-[#0A162B] dark:text-slate-100 dark:focus:border-pintu-accent"
            />
            <datalist id="nko-unit-suggestions">
              <option value={DEFAULT_KANWIL_UNIT_NAME} />
              {DEFAULT_KPPN_SUGGESTIONS.map((name) => (
                <option key={name} value={name} />
              ))}
            </datalist>
          </label>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <label className="space-y-1">
              <span className="font-semibold text-slate-700 dark:text-slate-200">
                Skor NKO (0–{NKO_MAX_SCORE}) *
              </span>
              <input
                type="text"
                inputMode="decimal"
                required
                value={formState.skorNko}
                onChange={(e) => setFormState((s) => ({ ...s, skorNko: e.target.value }))}
                placeholder="Contoh: 108,45"
                className="min-h-[40px] w-full rounded-lg border border-[#E5EAF1] bg-[#F8FAFC] px-3 font-mono-tabular text-slate-900 outline-none focus:border-pintu-primary dark:border-[#243B61] dark:bg-[#0A162B] dark:text-slate-100 dark:focus:border-pintu-accent"
              />
            </label>
            <label className="space-y-1">
              <span className="font-semibold text-slate-700 dark:text-slate-200">
                Target (Default 100, maks. {NKO_MAX_SCORE})
              </span>
              <input
                type="text"
                inputMode="decimal"
                value={formState.target}
                onChange={(e) => setFormState((s) => ({ ...s, target: e.target.value }))}
                placeholder="100"
                className="min-h-[40px] w-full rounded-lg border border-[#E5EAF1] bg-[#F8FAFC] px-3 font-mono-tabular text-slate-900 outline-none focus:border-pintu-primary dark:border-[#243B61] dark:bg-[#0A162B] dark:text-slate-100 dark:focus:border-pintu-accent"
              />
            </label>
          </div>

          <div className="border-t border-[#E5EAF1] pt-3 dark:border-[#243B61]">
            <p className="mb-2 text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
              Rincian Skor per Perspektif (Opsional · Total maks. {NKO_MAX_SCORE})
            </p>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <label className="space-y-1">
                <span className="font-semibold text-slate-700 dark:text-slate-200">
                  Stakeholder (0–{NKO_PERSPECTIVE_MAX.stakeholder})
                </span>
                <input
                  type="text"
                  inputMode="decimal"
                  value={formState.stakeholder}
                  onChange={(e) => setFormState((s) => ({ ...s, stakeholder: e.target.value }))}
                  placeholder="Contoh: 32,80"
                  className="min-h-[38px] w-full rounded-lg border border-[#E5EAF1] bg-[#F8FAFC] px-3 font-mono-tabular text-slate-900 outline-none focus:border-pintu-primary dark:border-[#243B61] dark:bg-[#0A162B] dark:text-slate-100 dark:focus:border-pintu-accent"
                />
              </label>
              <label className="space-y-1">
                <span className="font-semibold text-slate-700 dark:text-slate-200">
                  Customer (0–{NKO_PERSPECTIVE_MAX.customer})
                </span>
                <input
                  type="text"
                  inputMode="decimal"
                  value={formState.customer}
                  onChange={(e) => setFormState((s) => ({ ...s, customer: e.target.value }))}
                  placeholder="Contoh: 21,60"
                  className="min-h-[38px] w-full rounded-lg border border-[#E5EAF1] bg-[#F8FAFC] px-3 font-mono-tabular text-slate-900 outline-none focus:border-pintu-primary dark:border-[#243B61] dark:bg-[#0A162B] dark:text-slate-100 dark:focus:border-pintu-accent"
                />
              </label>
              <label className="space-y-1">
                <span className="font-semibold text-slate-700 dark:text-slate-200">
                  Internal Process (0–{NKO_PERSPECTIVE_MAX.internalProcess})
                </span>
                <input
                  type="text"
                  inputMode="decimal"
                  value={formState.internalProcess}
                  onChange={(e) =>
                    setFormState((s) => ({ ...s, internalProcess: e.target.value }))
                  }
                  placeholder="Contoh: 27,15"
                  className="min-h-[38px] w-full rounded-lg border border-[#E5EAF1] bg-[#F8FAFC] px-3 font-mono-tabular text-slate-900 outline-none focus:border-pintu-primary dark:border-[#243B61] dark:bg-[#0A162B] dark:text-slate-100 dark:focus:border-pintu-accent"
                />
              </label>
              <label className="space-y-1">
                <span className="font-semibold text-slate-700 dark:text-slate-200">
                  Learning and Growth (0–{NKO_PERSPECTIVE_MAX.learningGrowth})
                </span>
                <input
                  type="text"
                  inputMode="decimal"
                  value={formState.learningGrowth}
                  onChange={(e) => setFormState((s) => ({ ...s, learningGrowth: e.target.value }))}
                  placeholder="Contoh: 26,90"
                  className="min-h-[38px] w-full rounded-lg border border-[#E5EAF1] bg-[#F8FAFC] px-3 font-mono-tabular text-slate-900 outline-none focus:border-pintu-primary dark:border-[#243B61] dark:bg-[#0A162B] dark:text-slate-100 dark:focus:border-pintu-accent"
                />
              </label>
            </div>
            {(() => {
              const vals = [
                parseFlexibleNumber(formState.stakeholder),
                parseFlexibleNumber(formState.customer),
                parseFlexibleNumber(formState.internalProcess),
                parseFlexibleNumber(formState.learningGrowth),
              ];
              const filled = vals.filter((v): v is number => v !== null);
              if (filled.length === 0) return null;
              const sum = Math.round(filled.reduce((a, b) => a + b, 0) * 100) / 100;
              const over = sum > NKO_MAX_SCORE;
              return (
                <p
                  className={`mt-2 text-[11px] font-medium font-mono-tabular ${
                    over
                      ? 'text-rose-700 dark:text-rose-300'
                      : 'text-slate-500 dark:text-slate-400'
                  }`}
                >
                  Akumulasi perspektif terisi ({filled.length}/4): {formatNkoScore(sum)} /{' '}
                  {NKO_MAX_SCORE}
                  {over ? ' — melebihi batas maksimal 120.' : ''}
                </p>
              );
            })()}
          </div>

          <label className="block space-y-1">
            <span className="font-semibold text-slate-700 dark:text-slate-200">
              Catatan Singkat (Opsional)
            </span>
            <input
              type="text"
              maxLength={240}
              value={formState.catatan}
              onChange={(e) => setFormState((s) => ({ ...s, catatan: e.target.value }))}
              placeholder="Contoh: Realisasi triwulanan terverifikasi"
              className="min-h-[38px] w-full rounded-lg border border-[#E5EAF1] bg-[#F8FAFC] px-3 text-slate-900 outline-none focus:border-pintu-primary dark:border-[#243B61] dark:bg-[#0A162B] dark:text-slate-100 dark:focus:border-pintu-accent"
            />
          </label>

          <div className="flex justify-end gap-2 border-t border-[#E5EAF1] pt-3 dark:border-[#243B61]">
            <button
              type="button"
              disabled={isSaving}
              onClick={() => setFormOpen(false)}
              className="min-h-[40px] rounded-lg border border-[#E5EAF1] px-4 font-semibold text-slate-600 transition hover:bg-slate-50 dark:border-[#243B61] dark:text-slate-300 dark:hover:bg-[#152A4A]"
            >
              Batal
            </button>
            <button
              type="submit"
              disabled={isSaving}
              className="min-h-[40px] rounded-lg bg-pintu-primary px-4 font-semibold text-pintu-on-primary transition hover:bg-pintu-secondary disabled:opacity-50"
            >
              {isSaving ? 'Menyimpan...' : editingKey ? 'Simpan Perubahan' : 'Simpan Data NKO'}
            </button>
          </div>
        </form>
      </ModalShell>

      {/* Modal Pratinjau Impor Excel */}
      <ModalShell
        open={Boolean(importPreview)}
        onClose={() => !isSaving && setImportPreview(null)}
        title="Pratinjau Impor Data NKO"
        subtitle={
          importPreview
            ? `File: ${importFileName} · Sheet: ${importPreview.sheetName}`
            : undefined
        }
        maxWidthClass="max-w-3xl"
      >
        {importPreview && (
          <div className="space-y-4 text-xs">
            <div className="flex flex-wrap items-center gap-3 rounded-lg border border-[#E5EAF1] bg-[#F8FAFC] px-3.5 py-2.5 dark:border-[#243B61] dark:bg-[#0A162B]">
              <span className="inline-flex items-center gap-1.5 font-semibold text-emerald-700 dark:text-emerald-300">
                <CheckCircle2 className="h-4 w-4" />
                {importPreview.validRecords.length} baris valid
              </span>
              {importPreview.errorCount > 0 && (
                <span className="inline-flex items-center gap-1.5 font-semibold text-rose-700 dark:text-rose-300">
                  <AlertCircle className="h-4 w-4" />
                  {importPreview.errorCount} baris perlu diperbaiki
                </span>
              )}
              <span className="text-slate-500 dark:text-slate-400">
                Kombinasi Tahun + Triwulan + Unit yang sama akan diperbarui otomatis.
              </span>
            </div>

            <div className="max-h-72 overflow-auto rounded-lg border border-[#E5EAF1] dark:border-[#243B61]">
              <table className="w-full min-w-[640px] text-left text-[11px]">
                <thead className="sticky top-0 bg-[#F8FAFC] font-semibold text-slate-600 dark:bg-[#0A162B] dark:text-slate-300">
                  <tr>
                    <th className="px-2.5 py-2">Baris</th>
                    <th className="px-2.5 py-2">Periode</th>
                    <th className="px-2.5 py-2">Unit</th>
                    <th className="px-2.5 py-2 text-right">NKO</th>
                    <th className="px-2.5 py-2 text-right">Perspektif (S/C/I/L)</th>
                    <th className="px-2.5 py-2">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E5EAF1] dark:divide-[#243B61]">
                  {importPreview.rows.map((row) => (
                    <tr
                      key={row.rowNumber}
                      className={
                        row.isValid
                          ? 'bg-white dark:bg-[#0F1F38]'
                          : 'bg-rose-50/70 dark:bg-rose-950/30'
                      }
                    >
                      <td className="px-2.5 py-2 font-mono-tabular text-slate-500 dark:text-slate-400">
                        #{row.rowNumber}
                      </td>
                      <td className="px-2.5 py-2 whitespace-nowrap text-slate-800 dark:text-slate-200">
                        {row.record
                          ? `${row.record.triwulan} ${row.record.tahun}`
                          : `${row.rawPreview.triwulan} ${row.rawPreview.tahun}`}
                      </td>
                      <td className="px-2.5 py-2 text-slate-800 dark:text-slate-100">
                        <div className="font-semibold">
                          {row.record ? row.record.namaUnit : row.rawPreview.namaUnit || '—'}
                        </div>
                        <div className="text-[10px] text-slate-500 dark:text-slate-400">
                          {row.record ? row.record.jenisUnit : row.rawPreview.jenisUnit || '—'}
                        </div>
                      </td>
                      <td className="px-2.5 py-2 text-right font-mono-tabular font-semibold text-slate-900 dark:text-white">
                        {row.record ? formatNkoScore(row.record.skorNko) : row.rawPreview.skorNko}
                      </td>
                      <td className="px-2.5 py-2 text-right font-mono-tabular text-slate-600 dark:text-slate-300">
                        {row.record
                          ? [
                              formatNkoScore(row.record.perspektif.stakeholder),
                              formatNkoScore(row.record.perspektif.customer),
                              formatNkoScore(row.record.perspektif.internalProcess),
                              formatNkoScore(row.record.perspektif.learningGrowth),
                            ].join(' / ')
                          : '—'}
                      </td>
                      <td className="px-2.5 py-2">
                        {row.isValid ? (
                          <span className="font-semibold text-emerald-700 dark:text-emerald-300">
                            Valid
                          </span>
                        ) : (
                          <span className="text-rose-700 dark:text-rose-300">
                            {row.errors.join(' ')}
                          </span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="flex justify-end gap-2 border-t border-[#E5EAF1] pt-3 dark:border-[#243B61]">
              <button
                type="button"
                disabled={isSaving}
                onClick={() => setImportPreview(null)}
                className="min-h-[40px] rounded-lg border border-[#E5EAF1] px-4 font-semibold text-slate-600 transition hover:bg-slate-50 dark:border-[#243B61] dark:text-slate-300 dark:hover:bg-[#152A4A]"
              >
                Batal
              </button>
              <button
                type="button"
                disabled={isSaving || importPreview.validRecords.length === 0}
                onClick={() => void handleConfirmImport()}
                className="min-h-[40px] rounded-lg bg-pintu-primary px-4 font-semibold text-pintu-on-primary transition hover:bg-pintu-secondary disabled:opacity-50"
              >
                {isSaving
                  ? 'Mengimpor...'
                  : `Simpan ${importPreview.validRecords.length} Data Valid`}
              </button>
            </div>
          </div>
        )}
      </ModalShell>

      {/* Modal Konfirmasi Hapus */}
      <ModalShell
        open={Boolean(deleteTarget)}
        onClose={() => !isSaving && setDeleteTarget(null)}
        title="Hapus Data NKO"
        maxWidthClass="max-w-md"
      >
        <div className="space-y-4 text-xs">
          <p className="leading-relaxed text-slate-600 dark:text-slate-300">
            Hapus data NKO{' '}
            <strong className="text-slate-900 dark:text-white">
              {deleteTarget?.namaUnit} ({deleteTarget?.triwulan} {deleteTarget?.tahun})
            </strong>
            ? Tindakan ini akan memperbarui infografis NKO di Dashboard.
          </p>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              disabled={isSaving}
              onClick={() => setDeleteTarget(null)}
              className="min-h-[40px] rounded-lg border border-[#E5EAF1] px-4 font-semibold text-slate-600 transition hover:bg-slate-50 dark:border-[#243B61] dark:text-slate-300 dark:hover:bg-[#152A4A]"
            >
              Batal
            </button>
            <button
              type="button"
              disabled={isSaving}
              onClick={() => void handleConfirmDelete()}
              className="min-h-[40px] rounded-lg bg-rose-600 px-4 font-semibold text-white transition hover:bg-rose-700 disabled:opacity-50"
            >
              {isSaving ? 'Menghapus...' : 'Ya, Hapus'}
            </button>
          </div>
        </div>
      </ModalShell>
    </section>
  );
};

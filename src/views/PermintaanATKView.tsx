import React, { useEffect, useState } from 'react';
import { AlertCircle, ArrowLeft, ArrowRight, CheckCircle2, Package, Plus, RotateCcw, Trash2 } from 'lucide-react';
import { ModalShell, PaginationControls, StatusLabel } from '../components/CommonUI';
import {
  FORM_INPUT_CLASS,
  FORM_LABEL_CLASS,
  FORM_SELECT_CLASS,
  FormStepper,
  type FormStepItem,
} from '../components/FormStepper';
import { usePintu } from '../context/PintuContext';
import { useFormDraft } from '../hooks/useFormDraft';
import type { PermintaanATKItem } from '../types/pintu';
import { formatTanggalIndo, paginateList } from '../utils/formatters';
import { canApproveTransactions, hasRole } from '../utils/rbac';

const ATK_STEPS: FormStepItem[] = [
  { id: 'items', label: 'Pilih Barang & Jumlah', shortLabel: 'Pilih Barang' },
  { id: 'details', label: 'Keperluan & Konfirmasi', shortLabel: 'Keperluan' },
];

export const PermintaanATKView: React.FC = () => {
  const { snapshot, currentUser, performAction, notify } = usePintu();
  const [page, setPage] = useState(1);
  const [formOpen, setFormOpen] = useState(false);
  const [formStep, setFormStep] = useState(0);
  const [maxStep, setMaxStep] = useState(0);

  const [selectedItems, setSelectedItems] = useState<PermintaanATKItem[]>([
    {
      atkId: snapshot.atkMaster[0]?.atkId || '',
      namaBarang: snapshot.atkMaster[0]?.namaBarang || '',
      satuan: snapshot.atkMaster[0]?.satuan || 'Pcs',
      jumlah: 1,
    },
  ]);
  const [keperluan, setKeperluan] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const atkDraft = useFormDraft<{ items: PermintaanATKItem[]; keperluan: string }>({
    formKey: 'permintaan-atk',
    userId: currentUser?.userId,
    enabled: formOpen,
    value: { items: selectedItems, keperluan },
    hasContent: (val) => Boolean(val.keperluan.trim()) || val.items.length > 1 || val.items.some((i) => Number(i.jumlah) > 1),
    onRestore: (draft) => {
      if (Array.isArray(draft.items) && draft.items.length > 0) setSelectedItems(draft.items);
      if (typeof draft.keperluan === 'string') setKeperluan(draft.keperluan);
    },
  });

  const canApprove = canApproveTransactions(currentUser);
  const canTurtProcess = hasRole(currentUser, 'Pelaksana TURT', 'Admin');
  const canSubmit = hasRole(
    currentUser,
    'Admin',
    'Pegawai',
    'Pimpinan Tingkat 1',
    'Pimpinan Tingkat 2',
    'Sekretaris Pimpinan Tingkat 1',
    'Sekretaris Pimpinan Tingkat 2',
    'Pelaksana TURT',
  );

  useEffect(() => {
    const first = snapshot.atkMaster[0];
    if (!first) return;
    setSelectedItems((prev) => {
      if (prev.length === 0) {
        return [{ atkId: first.atkId, namaBarang: first.namaBarang, satuan: first.satuan, jumlah: 1 }];
      }
      if (prev.some((it) => !it.atkId)) {
        return prev.map((it) =>
          it.atkId
            ? it
            : { atkId: first.atkId, namaBarang: first.namaBarang, satuan: first.satuan, jumlah: it.jumlah || 1 },
        );
      }
      return prev;
    });
  }, [snapshot.atkMaster]);

  const paged = paginateList(snapshot.permintaanAtk, page, 10);

  const handleAddRow = () => {
    const first = snapshot.atkMaster[0];
    if (!first) return;
    setSelectedItems((prev) => [
      ...prev,
      { atkId: first.atkId, namaBarang: first.namaBarang, satuan: first.satuan, jumlah: 1 },
    ]);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const validItems = selectedItems.filter((it) => Boolean(it.atkId) && Number(it.jumlah) > 0);
    if (validItems.length === 0) {
      notify('error', 'Pilih minimal 1 item ATK yang valid.');
      return;
    }
    setSubmitting(true);
    try {
      await performAction('createAtkRequest', { items: validItems, keperluan });
      notify('success', 'Permintaan ATK berhasil diajukan.');
      atkDraft.clearDraft();
      setFormOpen(false);
      setFormStep(0);
      setMaxStep(0);
      setKeperluan('');
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Gagal mengirim permintaan ATK.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleApproval = async (reqId: string, decision: 'Disetujui' | 'Ditolak' | 'Selesai') => {
    try {
      await performAction('approveAtkRequest', { reqId, decision });
      notify(
        'success',
        decision === 'Disetujui'
          ? 'Permintaan ATK disetujui & stok otomatis berkurang.'
          : `Status permintaan ATK diubah menjadi ${decision}.`,
      );
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Gagal memproses permintaan ATK.');
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-4 rounded-xl border border-[#E5EAF1] bg-white p-5 sm:flex-row sm:items-center sm:justify-between dark:border-[#1E3557] dark:bg-[#0C1E3A]">
        <div className="min-w-0 flex-1">
          <h1 className="font-display text-xl font-bold text-slate-900 dark:text-white">
            Permintaan ATK & Perlengkapan Kantor
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Persetujuan Pelaksana TURT otomatis mengurangi saldo stok master ATK secara atomik
          </p>
        </div>
        {canSubmit && (
          <button
            type="button"
            onClick={() => setFormOpen(true)}
            className="inline-flex shrink-0 items-center gap-2 self-start rounded-lg bg-pintu-primary px-4 py-2.5 text-xs font-semibold whitespace-nowrap text-pintu-on-primary hover:bg-pintu-secondary sm:self-auto"
          >
            <Plus className="h-4 w-4 shrink-0 text-pintu-accent" />
            Ajukan Permintaan ATK
          </button>
        )}
      </div>

      {/* Stok ATK Ringkas */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {snapshot.atkMaster.map((m) => {
          const low = m.stokSaatIni <= m.stokMinimal;
          return (
            <div
              key={m.atkId}
              className="rounded-xl border border-[#E5EAF1] bg-white p-4 dark:border-[#1E3557] dark:bg-[#0C1E3A]"
            >
              <div className="flex items-start justify-between gap-2">
                <p className="text-xs font-semibold text-slate-900 dark:text-white">{m.namaBarang}</p>
                {low ? (
                  <AlertCircle className="h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />
                ) : (
                  <Package className="h-4 w-4 shrink-0 text-pintu-ink dark:text-pintu-accent-dark" />
                )}
              </div>
              <p className="font-mono-tabular mt-2 text-2xl font-bold text-slate-900 dark:text-white">
                {m.stokSaatIni}{' '}
                <span className="text-xs font-normal text-slate-500 dark:text-slate-400">{m.satuan}</span>
              </p>
              <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                Stok min: {m.stokMinimal} {m.satuan}
              </p>
            </div>
          );
        })}
      </div>

      {/* Tabel Riwayat Permintaan */}
      <div className="min-w-0 rounded-xl border border-[#E5EAF1] bg-white p-4 sm:p-5 dark:border-[#1E3557] dark:bg-[#0C1E3A]">
        <h2 className="mb-4 font-display text-base font-semibold text-slate-900 dark:text-white">
          Daftar Permohonan ATK
        </h2>

        {/* Mobile PWA Card List */}
        <div className="space-y-3 md:hidden">
          {paged.rows.length === 0 ? (
            <div className="rounded-xl border border-[#E5EAF1] bg-[#F8FAFC] px-4 py-8 text-center text-xs text-slate-500 dark:border-[#1E3557] dark:bg-[#091830] dark:text-slate-400">
              Belum ada data permohonan ATK.
            </div>
          ) : (
            paged.rows.map((req) => {
              const hasAction =
                (req.status === 'Menunggu' && canApprove) || (req.status === 'Disetujui' && canTurtProcess);
              return (
                <div
                  key={req.reqId}
                  className="min-w-0 rounded-xl border border-[#E5EAF1] bg-[#F8FAFC] p-3.5 dark:border-[#1E3557] dark:bg-[#091830]"
                >
                  <div className="flex min-w-0 items-start justify-between gap-2.5">
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-semibold break-words text-slate-900 dark:text-white">
                        {req.namaPemohon}
                      </p>
                      <p className="font-mono-tabular mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                        {req.reqId} · {formatTanggalIndo(req.tanggal)}
                      </p>
                    </div>
                    <div className="shrink-0">
                      <StatusLabel status={req.status} />
                    </div>
                  </div>

                  <div className="mt-2.5 rounded-lg border border-[#E5EAF1] bg-white p-2.5 text-xs dark:border-[#1E3557] dark:bg-[#0C1E3A]">
                    <p className="mb-1.5 text-[10px] font-semibold tracking-wide text-slate-500 uppercase dark:text-slate-400">
                      Rincian Item
                    </p>
                    <ul className="space-y-1">
                      {req.items.map((it, idx) => (
                        <li key={idx} className="flex items-center justify-between gap-2">
                          <span className="min-w-0 break-words text-slate-700 dark:text-slate-200">{it.namaBarang}</span>
                          <span className="font-mono-tabular shrink-0 font-semibold text-slate-900 dark:text-white">
                            {it.jumlah} {it.satuan}
                          </span>
                        </li>
                      ))}
                    </ul>
                  </div>

                  <div className="mt-2.5 text-xs">
                    <span className="text-slate-500 dark:text-slate-400">Keperluan: </span>
                    <span className="break-words text-slate-800 dark:text-slate-200">{req.keperluan}</span>
                  </div>

                  {hasAction && (
                    <div className="mt-3 flex flex-col gap-2 border-t border-[#E5EAF1] pt-2.5 dark:border-[#1E3557]">
                      {req.status === 'Menunggu' && canApprove && (
                        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                          <button
                            type="button"
                            onClick={() => handleApproval(req.reqId, 'Disetujui')}
                            className="inline-flex min-h-[44px] w-full items-center justify-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-2 text-xs font-semibold text-white hover:bg-emerald-700"
                          >
                            <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
                            Setujui &amp; Potong Stok
                          </button>
                          <button
                            type="button"
                            onClick={() => handleApproval(req.reqId, 'Ditolak')}
                            className="inline-flex min-h-[44px] w-full items-center justify-center rounded-lg bg-rose-600 px-3 py-2 text-xs font-semibold text-white hover:bg-rose-700"
                          >
                            Tolak
                          </button>
                        </div>
                      )}
                      {req.status === 'Disetujui' && canTurtProcess && (
                        <button
                          type="button"
                          onClick={() => handleApproval(req.reqId, 'Selesai')}
                          className="inline-flex min-h-[44px] w-full items-center justify-center rounded-lg bg-pintu-primary px-3 py-2 text-xs font-semibold text-pintu-on-primary hover:bg-pintu-secondary"
                        >
                          Serahkan (Selesai)
                        </button>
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
                <th className="py-2.5 pr-4 font-medium">ID / Tanggal</th>
                <th className="py-2.5 pr-4 font-medium">Pemohon</th>
                <th className="py-2.5 pr-4 font-medium">Rincian Item</th>
                <th className="py-2.5 pr-4 font-medium">Keperluan</th>
                <th className="py-2.5 pr-4 font-medium">Status</th>
                <th className="py-2.5 font-medium">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E5EAF1] dark:divide-[#1E3557]">
              {paged.rows.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-8 text-center text-slate-500 dark:text-slate-400">
                    Belum ada data permohonan ATK.
                  </td>
                </tr>
              ) : (
                paged.rows.map((req) => (
                  <tr key={req.reqId} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                    <td className="py-3 pr-4">
                      <p className="font-mono-tabular font-semibold text-slate-900 dark:text-white">{req.reqId}</p>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400">{formatTanggalIndo(req.tanggal)}</p>
                    </td>
                    <td className="py-3 pr-4 font-medium text-slate-900 dark:text-white">{req.namaPemohon}</td>
                    <td className="py-3 pr-4 text-slate-700 dark:text-slate-200">
                      <ul className="space-y-0.5">
                        {req.items.map((it, idx) => (
                          <li key={idx} className="font-mono-tabular">
                            {it.namaBarang}: <strong>{it.jumlah}</strong> {it.satuan}
                          </li>
                        ))}
                      </ul>
                    </td>
                    <td className="py-3 pr-4 text-slate-600 dark:text-slate-300">{req.keperluan}</td>
                    <td className="py-3 pr-4">
                      <StatusLabel status={req.status} />
                    </td>
                    <td className="py-3">
                      <div className="flex flex-wrap gap-1.5">
                        {req.status === 'Menunggu' && canApprove && (
                          <>
                            <button
                              type="button"
                              onClick={() => handleApproval(req.reqId, 'Disetujui')}
                              className="inline-flex items-center gap-1 rounded-md bg-emerald-600 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-emerald-700"
                            >
                              <CheckCircle2 className="h-3 w-3" />
                              Setujui & Potong Stok
                            </button>
                            <button
                              type="button"
                              onClick={() => handleApproval(req.reqId, 'Ditolak')}
                              className="rounded-md bg-rose-600 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-rose-700"
                            >
                              Tolak
                            </button>
                          </>
                        )}
                        {req.status === 'Disetujui' && canTurtProcess && (
                          <button
                            type="button"
                            onClick={() => handleApproval(req.reqId, 'Selesai')}
                            className="rounded-md bg-pintu-primary px-2.5 py-1 text-[11px] font-semibold text-pintu-on-primary hover:bg-pintu-secondary"
                          >
                            Serahkan (Selesai)
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
        <PaginationControls
          page={paged.safePage}
          totalPages={paged.totalPages}
          totalItems={snapshot.permintaanAtk.length}
          onPageChange={setPage}
        />
      </div>

      <ModalShell
        open={formOpen}
        onClose={() => setFormOpen(false)}
        title="Form Permohonan Permintaan ATK"
        subtitle="Pilih barang pada langkah 1 lalu isi keperluan pada langkah 2"
        maxWidthClass="max-w-xl"
      >
        <form onSubmit={handleSubmit} className="space-y-4">
          <FormStepper
            steps={ATK_STEPS}
            currentStep={formStep}
            maxUnlockedStep={maxStep}
            onStepChange={setFormStep}
          />

          {atkDraft.restoredAt && (
            <div className="flex items-center justify-between gap-2 rounded-xl border border-amber-200 bg-amber-50/90 px-3 py-2 text-[11px] text-amber-900 dark:border-amber-800/60 dark:bg-amber-950/35 dark:text-amber-200">
              <span>Draf offline tersimpan otomatis dipulihkan.</span>
              <button
                type="button"
                onClick={() => {
                  atkDraft.clearDraft();
                  const first = snapshot.atkMaster[0];
                  setSelectedItems(
                    first ? [{ atkId: first.atkId, namaBarang: first.namaBarang, satuan: first.satuan, jumlah: 1 }] : [],
                  );
                  setKeperluan('');
                  setFormStep(0);
                  setMaxStep(0);
                }}
                className="inline-flex shrink-0 items-center gap-1 font-semibold hover:underline"
              >
                <RotateCcw className="h-3 w-3" />
                Buang Draf
              </button>
            </div>
          )}

          {formStep === 0 && (
            <div className="space-y-3">
              {selectedItems.map((row, idx) => (
                <div key={idx} className="flex flex-wrap items-center gap-2">
                  <select
                    value={row.atkId}
                    onChange={(e) => {
                      const m = snapshot.atkMaster.find((x) => x.atkId === e.target.value);
                      if (!m) return;
                      setSelectedItems((prev) =>
                        prev.map((it, i) =>
                          i === idx
                            ? { ...it, atkId: m.atkId, namaBarang: m.namaBarang, satuan: m.satuan }
                            : it,
                        ),
                      );
                    }}
                    className={`${FORM_SELECT_CLASS} min-w-[180px] flex-1`}
                  >
                    {snapshot.atkMaster.map((m) => (
                      <option key={m.atkId} value={m.atkId}>
                        {m.namaBarang} (Sisa: {m.stokSaatIni} {m.satuan})
                      </option>
                    ))}
                  </select>
                  <input
                    type="number"
                    min={1}
                    required
                    value={row.jumlah}
                    onChange={(e) =>
                      setSelectedItems((prev) =>
                        prev.map((it, i) => (i === idx ? { ...it, jumlah: Number(e.target.value) } : it)),
                      )
                    }
                    className={`${FORM_INPUT_CLASS} font-mono-tabular w-20`}
                  />
                  {selectedItems.length > 1 && (
                    <button
                      type="button"
                      onClick={() => setSelectedItems((prev) => prev.filter((_, i) => i !== idx))}
                      className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl border border-rose-200 text-rose-600 hover:bg-rose-50 sm:min-h-[40px] sm:min-w-[40px] dark:border-rose-900 dark:text-rose-400 dark:hover:bg-rose-950/50"
                      aria-label="Hapus baris ATK"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  )}
                </div>
              ))}
              <button
                type="button"
                onClick={handleAddRow}
                className="inline-flex min-h-[36px] items-center gap-1.5 text-xs font-semibold text-pintu-ink hover:underline dark:text-pintu-accent-dark"
              >
                <Plus className="h-3.5 w-3.5" />
                Tambah Baris ATK
              </button>
            </div>
          )}

          {formStep === 1 && (
            <div className="space-y-4">
              <div className="rounded-xl border border-[#E5EAF1] bg-[#F8FAFC] p-3 text-xs dark:border-[#1E3557] dark:bg-[#091830]">
                <p className="mb-1.5 font-semibold text-slate-700 dark:text-slate-200">
                  Ringkasan Permintaan ({selectedItems.filter((i) => i.atkId && Number(i.jumlah) > 0).length} item)
                </p>
                <ul className="space-y-1 text-slate-600 dark:text-slate-300">
                  {selectedItems
                    .filter((i) => i.atkId && Number(i.jumlah) > 0)
                    .map((it, i) => (
                      <li key={i} className="flex items-center justify-between gap-2">
                        <span className="truncate">{it.namaBarang}</span>
                        <span className="font-mono-tabular shrink-0 font-semibold">
                          {it.jumlah} {it.satuan}
                        </span>
                      </li>
                    ))}
                </ul>
              </div>

              <div>
                <label className={FORM_LABEL_CLASS}>Keperluan Penggunaan</label>
                <input
                  type="text"
                  required
                  value={keperluan}
                  onChange={(e) => setKeperluan(e.target.value)}
                  placeholder="Contoh: Operasional bulanan Bidang PPA I"
                  className={FORM_INPUT_CLASS}
                />
              </div>
            </div>
          )}

          <div className="flex items-center justify-between gap-2.5 border-t border-[#E5EAF1] pt-4 dark:border-[#1E3557]">
            {formStep === 0 ? (
              <button
                type="button"
                onClick={() => setFormOpen(false)}
                className="min-h-[44px] rounded-xl border border-[#E5EAF1] px-4 text-sm font-medium text-slate-700 hover:bg-slate-50 sm:min-h-[40px] dark:border-[#1E3557] dark:text-slate-200 dark:hover:bg-slate-800"
              >
                Batal
              </button>
            ) : (
              <button
                type="button"
                onClick={() => setFormStep(0)}
                className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-[#E5EAF1] px-4 text-sm font-medium text-slate-700 hover:bg-slate-50 sm:min-h-[40px] dark:border-[#1E3557] dark:text-slate-200 dark:hover:bg-slate-800"
              >
                <ArrowLeft className="h-4 w-4" />
                Kembali
              </button>
            )}

            {formStep === 0 ? (
              <button
                type="button"
                onClick={() => {
                  const hasValid = selectedItems.some((it) => Boolean(it.atkId) && Number(it.jumlah) > 0);
                  if (!hasValid) {
                    notify('error', 'Pilih minimal 1 item ATK dengan jumlah valid.');
                    return;
                  }
                  setMaxStep(1);
                  setFormStep(1);
                }}
                className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl bg-pintu-primary px-5 text-sm font-semibold text-pintu-on-primary hover:bg-pintu-secondary sm:min-h-[40px]"
              >
                Lanjut
                <ArrowRight className="h-4 w-4" />
              </button>
            ) : (
              <button
                type="submit"
                disabled={submitting}
                className="min-h-[44px] rounded-xl bg-pintu-primary px-5 text-sm font-semibold text-pintu-on-primary hover:bg-pintu-secondary disabled:opacity-50 sm:min-h-[40px]"
              >
                {submitting ? 'Mengirim...' : 'Kirim Permintaan'}
              </button>
            )}
          </div>
        </form>
      </ModalShell>
    </div>
  );
};

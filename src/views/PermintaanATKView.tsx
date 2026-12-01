import React, { useState } from 'react';
import { AlertCircle, CheckCircle2, Package, Plus, Trash2 } from 'lucide-react';
import { ModalShell, PaginationControls, StatusLabel } from '../components/CommonUI';
import { usePintu } from '../context/PintuContext';
import type { PermintaanATKItem } from '../types/pintu';
import { formatTanggalIndo, paginateList } from '../utils/formatters';
import { canApproveTransactions, hasRole } from '../utils/rbac';

export const PermintaanATKView: React.FC = () => {
  const { snapshot, currentUser, performAction, notify } = usePintu();
  const [page, setPage] = useState(1);
  const [formOpen, setFormOpen] = useState(false);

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

  const canApprove = canApproveTransactions(currentUser);
  const canTurtProcess = hasRole(currentUser, 'Pelaksana TURT', 'Admin');
  const canSubmit = hasRole(
    currentUser,
    'Admin',
    'Pegawai',
    'Sekretaris Pimpinan Tingkat 1',
    'Sekretaris Pimpinan Tingkat 2',
    'Pelaksana TURT',
    'Approver',
  );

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
    setSubmitting(true);
    try {
      await performAction('createAtkRequest', { items: selectedItems, keperluan });
      notify('success', 'Permintaan ATK berhasil diajukan.');
      setFormOpen(false);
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
            Persetujuan Approver otomatis mengurangi saldo stok master ATK secara atomik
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
      <div className="rounded-xl border border-[#E5EAF1] bg-white p-5 dark:border-[#1E3557] dark:bg-[#0C1E3A]">
        <h2 className="mb-4 font-display text-base font-semibold text-slate-900 dark:text-white">
          Daftar Permohonan ATK
        </h2>
        <div className="overflow-x-auto">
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
              {paged.rows.map((req) => (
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
              ))}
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
        title="Form Permohonan Permintaan ATK (< 10 Detik)"
        subtitle="Pilih barang dan jumlah kebutuhan unit kerja"
        maxWidthClass="max-w-xl"
      >
        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="space-y-2.5">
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
                  className="min-w-[200px] flex-1 rounded-lg border border-[#E5EAF1] bg-white px-3 py-2 text-xs text-slate-900 dark:border-[#1E3557] dark:bg-[#091830] dark:text-white"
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
                  className="font-mono-tabular w-20 rounded-lg border border-[#E5EAF1] bg-white px-2.5 py-2 text-xs text-slate-900 dark:border-[#1E3557] dark:bg-[#091830] dark:text-white"
                />
                {selectedItems.length > 1 && (
                  <button
                    type="button"
                    onClick={() => setSelectedItems((prev) => prev.filter((_, i) => i !== idx))}
                    className="rounded-lg border border-rose-200 p-2 text-rose-600 hover:bg-rose-50 dark:border-rose-900 dark:text-rose-400 dark:hover:bg-rose-950/50"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>
            ))}
            <button
              type="button"
              onClick={handleAddRow}
              className="text-xs font-semibold text-pintu-ink hover:underline dark:text-pintu-accent-dark"
            >
              + Tambah Baris ATK
            </button>
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
              Keperluan Penggunaan
            </label>
            <input
              type="text"
              required
              value={keperluan}
              onChange={(e) => setKeperluan(e.target.value)}
              placeholder="Contoh: Operasional bulanan Bidang PPA I"
              className="w-full rounded-lg border border-[#E5EAF1] bg-white px-3 py-2 text-sm text-slate-900 dark:border-[#1E3557] dark:bg-[#091830] dark:text-white"
            />
          </div>

          <div className="flex justify-end gap-2.5 border-t border-[#E5EAF1] pt-4 dark:border-[#1E3557]">
            <button
              type="button"
              onClick={() => setFormOpen(false)}
              className="rounded-lg border border-[#E5EAF1] px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 dark:border-[#1E3557] dark:text-slate-200 dark:hover:bg-slate-800"
            >
              Batal
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="rounded-lg bg-pintu-primary px-5 py-2 text-sm font-semibold text-pintu-on-primary hover:bg-pintu-secondary disabled:opacity-50"
            >
              {submitting ? 'Mengirim...' : 'Kirim Permintaan'}
            </button>
          </div>
        </form>
      </ModalShell>
    </div>
  );
};

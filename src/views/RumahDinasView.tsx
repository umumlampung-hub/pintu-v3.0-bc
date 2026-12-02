import React, { useState } from 'react';
import { CheckCircle2, Home, Plus } from 'lucide-react';
import { ModalShell, PaginationControls, StatusLabel } from '../components/CommonUI';
import { usePintu } from '../context/PintuContext';
import { addDaysIso, formatTanggalIndo, getTodayWib, paginateList } from '../utils/formatters';
import { canApproveTransactions, hasRole } from '../utils/rbac';

export const RumahDinasView: React.FC = () => {
  const { snapshot, currentUser, performAction, notify } = usePintu();
  const today = getTodayWib();

  const [page, setPage] = useState(1);
  const [formOpen, setFormOpen] = useState(false);
  const [rumdinId, setRumdinId] = useState(snapshot.rumahDinas[3]?.rumdinId || snapshot.rumahDinas[0]?.rumdinId || '');
  const [tanggalMasuk, setTanggalMasuk] = useState(today);
  const [tanggalKeluar, setTanggalKeluar] = useState(addDaysIso(today, 365));
  const [keperluan, setKeperluan] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const canApprove = canApproveTransactions(currentUser);
  const canTurt = hasRole(currentUser, 'Pelaksana TURT', 'Admin');
  const canRequest = hasRole(
    currentUser,
    'Admin',
    'Pegawai',
    'Pelaksana TURT',
    'Approver',
    'Sekretaris Pimpinan Tingkat 1',
    'Sekretaris Pimpinan Tingkat 2',
  );

  const paged = paginateList(snapshot.hunianRumdin, page, 10);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const rd = snapshot.rumahDinas.find((r) => r.rumdinId === rumdinId);
    if (!rd) return;
    setSubmitting(true);
    try {
      await performAction('createRumdinRequest', {
        rumdinId: rd.rumdinId,
        namaRumah: rd.namaRumah,
        tanggalMasuk,
        tanggalKeluar,
        keperluan,
      });
      notify('success', `Permohonan penghunian ${rd.namaRumah} berhasil dikirim.`);
      setFormOpen(false);
      setKeperluan('');
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Gagal mengajukan penghunian.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleDecision = async (hunianId: string, decision: 'Aktif' | 'Ditolak' | 'Selesai') => {
    try {
      await performAction('approveRumdin', { hunianId, decision });
      notify('success', `Status penghunian diperbarui menjadi ${decision}.`);
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Gagal memproses hunian.');
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-4 rounded-xl border border-[#E5EAF1] bg-white p-5 sm:flex-row sm:items-center sm:justify-between dark:border-[#1E3557] dark:bg-[#0C1E3A]">
        <div className="min-w-0 flex-1">
          <h1 className="font-display text-xl font-bold text-slate-900 dark:text-white">
            Permohonan & Penghunian Rumah Dinas
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Validasi anti-bentrok hunian aktif per unit rumah dinas Kementerian Keuangan
          </p>
        </div>
        {canRequest && (
          <button
            type="button"
            onClick={() => setFormOpen(true)}
            className="inline-flex shrink-0 items-center gap-2 self-start rounded-lg bg-pintu-primary px-4 py-2.5 text-xs font-semibold whitespace-nowrap text-pintu-on-primary hover:bg-pintu-secondary sm:self-auto"
          >
            <Plus className="h-4 w-4 shrink-0 text-pintu-accent" />
            Ajukan Penghunian Rumdin
          </button>
        )}
      </div>

      {/* Katalog Unit Rumah Dinas */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {snapshot.rumahDinas.map((rd) => {
          const occupant = snapshot.hunianRumdin.find((h) => h.rumdinId === rd.rumdinId && h.status === 'Aktif');
          return (
            <div
              key={rd.rumdinId}
              className="rounded-xl border border-[#E5EAF1] bg-white p-4 dark:border-[#1E3557] dark:bg-[#0C1E3A]"
            >
              <div className="flex items-start justify-between gap-2">
                <div>
                  <p className="font-mono-tabular text-[11px] font-semibold text-pintu-ink dark:text-pintu-accent-dark">{rd.kodeRumah}</p>
                  <p className="font-display text-sm font-semibold text-slate-900 dark:text-white">{rd.namaRumah}</p>
                </div>
                <Home className="h-4 w-4 text-pintu-ink dark:text-pintu-accent-dark" />
              </div>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">{rd.alamat}</p>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">{rd.tipe}</p>
              <div className="mt-3 flex items-center justify-between border-t border-[#E5EAF1] pt-3 text-xs dark:border-[#1E3557]">
                {occupant ? (
                  <span className="truncate font-medium text-slate-800 dark:text-slate-200">
                    Penghuni: {occupant.namaPenghuni}
                  </span>
                ) : (
                  <span className="font-medium text-emerald-700 dark:text-emerald-400">
                    {rd.statusKondisi === 'Renovasi' ? 'Dalam Renovasi' : 'Kosong / Tersedia'}
                  </span>
                )}
                <StatusLabel status={occupant ? 'Aktif' : rd.statusKondisi} />
              </div>
            </div>
          );
        })}
      </div>

      {/* Tabel Permohonan & Riwayat Hunian */}
      <div className="min-w-0 rounded-xl border border-[#E5EAF1] bg-white p-4 sm:p-5 dark:border-[#1E3557] dark:bg-[#0C1E3A]">
        <h2 className="mb-4 font-display text-base font-semibold text-slate-900 dark:text-white">
          Daftar Permohonan &amp; Riwayat Penghunian
        </h2>

        {/* Mobile PWA Card List */}
        <div className="space-y-3 md:hidden">
          {paged.rows.length === 0 ? (
            <div className="rounded-xl border border-[#E5EAF1] bg-[#F8FAFC] px-4 py-8 text-center text-xs text-slate-500 dark:border-[#1E3557] dark:bg-[#091830] dark:text-slate-400">
              Belum ada data permohonan atau riwayat penghunian rumah dinas.
            </div>
          ) : (
            paged.rows.map((h) => {
              const showWaitActions = h.status === 'Menunggu' && canApprove;
              const showActiveActions = h.status === 'Aktif' && (canApprove || canTurt);
              return (
                <div
                  key={h.hunianId}
                  className="min-w-0 rounded-xl border border-[#E5EAF1] bg-[#F8FAFC] p-3.5 dark:border-[#1E3557] dark:bg-[#091830]"
                >
                  <div className="flex min-w-0 items-start justify-between gap-2.5">
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-semibold break-words text-slate-900 dark:text-white">{h.namaRumah}</p>
                      <p className="font-mono-tabular mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                        {h.hunianId}
                      </p>
                    </div>
                    <div className="shrink-0">
                      <StatusLabel status={h.status} />
                    </div>
                  </div>

                  <div className="mt-2.5 space-y-1.5 border-t border-[#E5EAF1] pt-2.5 text-xs dark:border-[#1E3557]">
                    <div className="flex items-start justify-between gap-2">
                      <span className="shrink-0 text-slate-500 dark:text-slate-400">Pemohon</span>
                      <div className="min-w-0 text-right">
                        <p className="font-medium text-slate-900 dark:text-white">{h.namaPenghuni}</p>
                        <p className="font-mono-tabular text-[11px] text-slate-500 dark:text-slate-400">
                          NIP {h.nipPenghuni}
                        </p>
                      </div>
                    </div>
                    <div className="flex items-start justify-between gap-2">
                      <span className="shrink-0 text-slate-500 dark:text-slate-400">Periode</span>
                      <span className="font-mono-tabular text-right text-slate-700 dark:text-slate-200">
                        {formatTanggalIndo(h.tanggalMasuk)} – {formatTanggalIndo(h.tanggalKeluar)}
                      </span>
                    </div>
                    <div className="flex items-start justify-between gap-2">
                      <span className="shrink-0 text-slate-500 dark:text-slate-400">Keperluan</span>
                      <span className="text-right break-words text-slate-700 dark:text-slate-200">{h.keperluan}</span>
                    </div>
                  </div>

                  {(showWaitActions || showActiveActions) && (
                    <div className="mt-3 flex flex-col gap-2 border-t border-[#E5EAF1] pt-2.5 dark:border-[#1E3557]">
                      {showWaitActions && (
                        <div className="grid grid-cols-2 gap-2">
                          <button
                            type="button"
                            onClick={() => handleDecision(h.hunianId, 'Aktif')}
                            className="inline-flex min-h-[44px] w-full items-center justify-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-2 text-xs font-semibold text-white hover:bg-emerald-700"
                          >
                            <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
                            Setujui Hunian
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDecision(h.hunianId, 'Ditolak')}
                            className="inline-flex min-h-[44px] w-full items-center justify-center rounded-lg bg-rose-600 px-3 py-2 text-xs font-semibold text-white hover:bg-rose-700"
                          >
                            Tolak
                          </button>
                        </div>
                      )}
                      {showActiveActions && (
                        <button
                          type="button"
                          onClick={() => handleDecision(h.hunianId, 'Selesai')}
                          className="inline-flex min-h-[44px] w-full items-center justify-center rounded-lg border border-pintu-primary bg-white px-3 py-2 text-xs font-semibold text-pintu-ink hover:bg-slate-50 dark:border-pintu-accent dark:bg-[#0C1E3A] dark:text-pintu-accent-dark dark:hover:bg-slate-800/40"
                        >
                          Serah Terima Keluar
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
                <th className="py-2.5 pr-4 font-medium">ID</th>
                <th className="py-2.5 pr-4 font-medium">Unit Rumah Dinas</th>
                <th className="py-2.5 pr-4 font-medium">Pegawai / Pemohon</th>
                <th className="py-2.5 pr-4 font-medium">Periode Huni</th>
                <th className="py-2.5 pr-4 font-medium">Keperluan</th>
                <th className="py-2.5 pr-4 font-medium">Status</th>
                <th className="py-2.5 font-medium">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E5EAF1] dark:divide-[#1E3557]">
              {paged.rows.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-8 text-center text-slate-500 dark:text-slate-400">
                    Belum ada data permohonan atau riwayat penghunian rumah dinas.
                  </td>
                </tr>
              ) : (
                paged.rows.map((h) => (
                  <tr key={h.hunianId} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                    <td className="font-mono-tabular py-3 pr-4 font-semibold text-slate-900 dark:text-white">
                      {h.hunianId}
                    </td>
                    <td className="py-3 pr-4 font-medium text-slate-900 dark:text-white">{h.namaRumah}</td>
                    <td className="py-3 pr-4 text-slate-800 dark:text-slate-200">
                      <p>{h.namaPenghuni}</p>
                      <p className="font-mono-tabular text-[11px] text-slate-500 dark:text-slate-400">
                        NIP {h.nipPenghuni}
                      </p>
                    </td>
                    <td className="font-mono-tabular whitespace-nowrap py-3 pr-4 text-slate-700 dark:text-slate-300">
                      {formatTanggalIndo(h.tanggalMasuk)} – {formatTanggalIndo(h.tanggalKeluar)}
                    </td>
                    <td className="py-3 pr-4 text-slate-600 dark:text-slate-300">{h.keperluan}</td>
                    <td className="py-3 pr-4">
                      <StatusLabel status={h.status} />
                    </td>
                    <td className="py-3">
                      <div className="flex flex-wrap gap-1.5">
                        {h.status === 'Menunggu' && canApprove && (
                          <>
                            <button
                              type="button"
                              onClick={() => handleDecision(h.hunianId, 'Aktif')}
                              className="inline-flex items-center gap-1 rounded-md bg-emerald-600 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-emerald-700"
                            >
                              <CheckCircle2 className="h-3 w-3" />
                              Setujui Hunian
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDecision(h.hunianId, 'Ditolak')}
                              className="rounded-md bg-rose-600 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-rose-700"
                            >
                              Tolak
                            </button>
                          </>
                        )}
                        {h.status === 'Aktif' && (canApprove || canTurt) && (
                          <button
                            type="button"
                            onClick={() => handleDecision(h.hunianId, 'Selesai')}
                            className="rounded-md border border-pintu-primary px-2.5 py-1 text-[11px] font-medium text-pintu-ink hover:bg-slate-50 dark:border-pintu-accent dark:text-pintu-accent-dark dark:hover:bg-slate-800/40"
                          >
                            Serah Terima Keluar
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
          totalItems={snapshot.hunianRumdin.length}
          onPageChange={setPage}
        />
      </div>

      <ModalShell
        open={formOpen}
        onClose={() => setFormOpen(false)}
        title="Permohonan Penghunian Rumah Dinas (< 10 Detik)"
        subtitle="Sistem memvalidasi unit tidak sedang dihuni aktif pada rentang tanggal yang diajukan"
        maxWidthClass="max-w-lg"
      >
        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
              Pilih Rumah Dinas
            </label>
            <select
              value={rumdinId}
              onChange={(e) => setRumdinId(e.target.value)}
              className="w-full rounded-lg border border-[#E5EAF1] bg-white px-3 py-2 text-sm text-slate-900 dark:border-[#1E3557] dark:bg-[#091830] dark:text-white"
            >
              {snapshot.rumahDinas.map((rd) => (
                <option key={rd.rumdinId} value={rd.rumdinId}>
                  {rd.kodeRumah} — {rd.namaRumah} ({rd.statusKondisi})
                </option>
              ))}
            </select>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                Tanggal Masuk
              </label>
              <input
                type="date"
                required
                value={tanggalMasuk}
                onChange={(e) => setTanggalMasuk(e.target.value)}
                className="font-mono-tabular w-full rounded-lg border border-[#E5EAF1] bg-white px-3 py-2 text-xs text-slate-900 dark:border-[#1E3557] dark:bg-[#091830] dark:text-white"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                Estimasi Tanggal Keluar
              </label>
              <input
                type="date"
                required
                min={tanggalMasuk}
                value={tanggalKeluar}
                onChange={(e) => setTanggalKeluar(e.target.value)}
                className="font-mono-tabular w-full rounded-lg border border-[#E5EAF1] bg-white px-3 py-2 text-xs text-slate-900 dark:border-[#1E3557] dark:bg-[#091830] dark:text-white"
              />
            </div>
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
              Alasan / Keperluan Penempatan
            </label>
            <input
              type="text"
              required
              value={keperluan}
              onChange={(e) => setKeperluan(e.target.value)}
              placeholder="Contoh: Penempatan pegawai mutasi baru dari KPPN"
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
              {submitting ? 'Mengirim...' : 'Kirim Permohonan'}
            </button>
          </div>
        </form>
      </ModalShell>
    </div>
  );
};

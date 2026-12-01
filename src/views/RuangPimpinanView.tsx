import React, { useMemo, useState } from 'react';
import { CheckSquare, Crown, Forward, NotebookPen } from 'lucide-react';
import { ModalShell, StatusLabel } from '../components/CommonUI';
import { usePintu } from '../context/PintuContext';
import type { AgendaItem } from '../types/pintu';
import { addDaysIso, formatRentangJamWib, formatTanggalIndo, getTodayWib } from '../utils/formatters';
import { hasRole } from '../utils/rbac';

export const RuangPimpinanView: React.FC = () => {
  const { snapshot, currentUser, performAction, notify, setSelectedAgendaDetail } = usePintu();
  const today = getTodayWib();
  const tomorrow = addDaysIso(today, 1);

  const [delegateAgenda, setDelegateAgenda] = useState<AgendaItem | null>(null);
  const [delegasiUnitId, setDelegasiUnitId] = useState('UNIT-UMUM');
  const [notesAgenda, setNotesAgenda] = useState<AgendaItem | null>(null);
  const [notulensi, setNotulensi] = useState('');
  const [tindakLanjut, setTindakLanjut] = useState('');
  const [statusTindakLanjut, setStatusTindakLanjut] = useState<'Belum' | 'Proses' | 'Selesai'>('Proses');

  const canDelegate = hasRole(currentUser, 'Admin', 'Pimpinan Tingkat 1', 'Sekretaris Pimpinan Tingkat 1');
  const canEditNotes = hasRole(
    currentUser,
    'Admin',
    'Pimpinan Tingkat 1',
    'Pimpinan Tingkat 2',
    'Sekretaris Pimpinan Tingkat 1',
    'Sekretaris Pimpinan Tingkat 2',
  );

  const morningBrief = useMemo(() => {
    return snapshot.agenda
      .filter((a) => (a.tanggal === today || a.tanggal === tomorrow) && a.status !== 'Dibatalkan')
      .sort((a, b) => (a.tanggal + a.jamMulai).localeCompare(b.tanggal + b.jamMulai));
  }, [snapshot.agenda, today, tomorrow]);

  const followUps = useMemo(() => {
    return snapshot.agenda.filter((a) => a.notulensi || a.tindakLanjut);
  }, [snapshot.agenda]);

  const handleSaveDelegation = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!delegateAgenda) return;
    const unit = snapshot.unitKerja.find((u) => u.unitId === delegasiUnitId);
    try {
      await performAction('updateAgendaStatus', {
        agendaId: delegateAgenda.agendaId,
        updates: {
          delegasiUnitId,
          delegasiNama: unit ? `${unit.jabatanPimpinan} (${unit.namaPimpinan})` : delegasiUnitId,
        },
      });
      notify('success', 'Delegasi kehadiran pimpinan berhasil ditetapkan.');
      setDelegateAgenda(null);
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Gagal menetapkan delegasi.');
    }
  };

  const handleSaveNotes = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!notesAgenda) return;
    try {
      await performAction('updateAgendaStatus', {
        agendaId: notesAgenda.agendaId,
        updates: { notulensi, tindakLanjut, statusTindakLanjut },
      });
      notify('success', 'Notulensi & tindak lanjut rapat berhasil disimpan.');
      setNotesAgenda(null);
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Gagal menyimpan notulensi.');
    }
  };

  return (
    <div className="space-y-6">
      <div className="rounded-xl border border-[#E5EAF1] bg-pintu-primary p-6 text-pintu-on-primary dark:border-[#1E3557]">
        <div className="flex items-center gap-2 text-xs font-semibold text-pintu-accent">
          <Crown className="h-4 w-4" />
          <span>Ruang Eksekutif Pimpinan</span>
        </div>
        <h1 className="font-display mt-1 text-xl font-bold text-pintu-on-primary">
          Morning Brief, Delegasi Kehadiran & Pemantauan Tindak Lanjut
        </h1>
        <p className="mt-1 text-xs text-pintu-on-primary-muted">
          Ringkasan agenda hari ini ({formatTanggalIndo(today)}) dan besok ({formatTanggalIndo(tomorrow)})
        </p>
      </div>

      {/* Morning Brief Hari Ini & H+1 */}
      <div className="rounded-xl border border-[#E5EAF1] bg-white p-5 dark:border-[#1E3557] dark:bg-[#0C1E3A]">
        <h2 className="mb-4 font-display text-base font-semibold text-slate-900 dark:text-white">
          Morning Brief Hari Ini & H+1 ({morningBrief.length} Kegiatan)
        </h2>
        <div className="space-y-3">
          {morningBrief.length === 0 ? (
            <p className="py-6 text-center text-xs text-slate-500">Tidak ada agenda hari ini maupun besok.</p>
          ) : (
            morningBrief.map((ag) => (
              <div
                key={ag.agendaId}
                className="flex flex-col justify-between gap-3 rounded-xl border border-[#E5EAF1] p-4 sm:flex-row sm:items-center dark:border-[#1E3557]"
              >
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                    <span className="font-mono-tabular font-semibold text-pintu-ink dark:text-pintu-accent-dark">
                      {ag.tanggal === today ? 'HARI INI' : 'BESOK (H+1)'} · {formatRentangJamWib(ag.jamMulai, ag.jamSelesai)}
                    </span>
                    <span>·</span>
                    <span>{ag.namaPimpinan}</span>
                    <span>·</span>
                    <span>{ag.lokasi}</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setSelectedAgendaDetail(ag)}
                    className="text-left font-display text-sm font-semibold text-slate-900 hover:underline dark:text-white"
                  >
                    {ag.judul}
                  </button>
                  {ag.delegasiNama && (
                    <p className="text-xs font-medium text-amber-700 dark:text-amber-300">
                      Disposisi Hadir: {ag.delegasiNama}
                    </p>
                  )}
                  {ag.catatanDisposisi && (
                    <p className="text-xs text-slate-600 dark:text-slate-300">
                      <span className="font-semibold text-slate-800 dark:text-slate-200">Catatan / Disposisi:</span>{' '}
                      {ag.catatanDisposisi}
                    </p>
                  )}
                </div>
                <div className="flex shrink-0 flex-wrap items-center gap-2">
                  <StatusLabel status={ag.prioritas} />
                  {canDelegate && (
                    <button
                      type="button"
                      onClick={() => {
                        setDelegateAgenda(ag);
                        setDelegasiUnitId(ag.delegasiUnitId || 'UNIT-UMUM');
                      }}
                      className="inline-flex items-center gap-1 rounded-lg border border-pintu-primary px-3 py-1.5 text-xs font-medium text-pintu-ink hover:bg-slate-50 dark:border-pintu-accent dark:text-pintu-accent-dark dark:hover:bg-slate-800/40"
                    >
                      <Forward className="h-3.5 w-3.5" />
                      Delegasikan
                    </button>
                  )}
                  {canEditNotes && (
                    <button
                      type="button"
                      onClick={() => {
                        setNotesAgenda(ag);
                        setNotulensi(ag.notulensi || '');
                        setTindakLanjut(ag.tindakLanjut || '');
                        setStatusTindakLanjut(ag.statusTindakLanjut || 'Proses');
                      }}
                      className="inline-flex items-center gap-1 rounded-lg bg-pintu-primary px-3 py-1.5 text-xs font-semibold text-pintu-on-primary hover:bg-pintu-secondary"
                    >
                      <NotebookPen className="h-3.5 w-3.5" />
                      Notulensi
                    </button>
                  )}
                </div>
              </div>
            ))
          )}
        </div>
      </div>

      {/* Pemantauan Notulensi & Tindak Lanjut */}
      <div className="rounded-xl border border-[#E5EAF1] bg-white p-5 dark:border-[#1E3557] dark:bg-[#0C1E3A]">
        <h2 className="mb-4 flex items-center gap-2 font-display text-base font-semibold text-slate-900 dark:text-white">
          <CheckSquare className="h-4 w-4 text-pintu-ink dark:text-pintu-accent-dark" />
          Pemantauan Notulensi & Tindak Lanjut Rapat
        </h2>
        <div className="space-y-3">
          {followUps.map((ag) => (
            <div
              key={ag.agendaId}
              className="rounded-xl border border-[#E5EAF1] bg-[#F3F5F9] p-4 text-xs dark:border-[#1E3557] dark:bg-[#091830]"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="font-semibold text-slate-900 dark:text-white">
                  {ag.judul} ({formatTanggalIndo(ag.tanggal)})
                </p>
                <StatusLabel status={ag.statusTindakLanjut || 'Proses'} />
              </div>
              {ag.notulensi && <p className="mt-2 text-slate-600 dark:text-slate-300">Notulensi: {ag.notulensi}</p>}
              {ag.tindakLanjut && (
                <p className="mt-1 font-medium text-pintu-ink dark:text-pintu-accent-dark">
                  Tindak Lanjut: {ag.tindakLanjut}
                </p>
              )}
            </div>
          ))}
        </div>
      </div>

      <ModalShell
        open={Boolean(delegateAgenda)}
        onClose={() => setDelegateAgenda(null)}
        title="Delegasi Hadir Kegiatan Pimpinan"
        subtitle={delegateAgenda?.judul}
        maxWidthClass="max-w-md"
      >
        <form onSubmit={handleSaveDelegation} className="space-y-4">
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
              Pilih Pejabat Pimpinan Tingkat 2 Pengganti
            </label>
            <select
              value={delegasiUnitId}
              onChange={(e) => setDelegasiUnitId(e.target.value)}
              className="w-full rounded-lg border border-[#E5EAF1] bg-white px-3 py-2 text-sm text-slate-900 dark:border-[#1E3557] dark:bg-[#091830] dark:text-white"
            >
              {snapshot.unitKerja
                .filter((u) => u.tingkatPimpinan === 2)
                .map((u) => (
                  <option key={u.unitId} value={u.unitId}>
                    {u.jabatanPimpinan} — {u.namaPimpinan}
                  </option>
                ))}
            </select>
          </div>
          <div className="flex justify-end gap-2 border-t border-[#E5EAF1] pt-3 dark:border-[#1E3557]">
            <button
              type="button"
              onClick={() => setDelegateAgenda(null)}
              className="rounded-lg border border-[#E5EAF1] px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-[#1E3557] dark:text-slate-200 dark:hover:bg-slate-800"
            >
              Batal
            </button>
            <button
              type="submit"
              className="rounded-lg bg-pintu-primary px-4 py-2 text-xs font-semibold text-pintu-on-primary hover:bg-pintu-secondary"
            >
              Tetapkan Delegasi
            </button>
          </div>
        </form>
      </ModalShell>

      <ModalShell
        open={Boolean(notesAgenda)}
        onClose={() => setNotesAgenda(null)}
        title="Notulensi Singkat & Tindak Lanjut Rapat"
        subtitle={notesAgenda?.judul}
        maxWidthClass="max-w-lg"
      >
        <form onSubmit={handleSaveNotes} className="space-y-3.5">
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">Notulensi Singkat</label>
            <textarea
              rows={3}
              required
              value={notulensi}
              onChange={(e) => setNotulensi(e.target.value)}
              className="w-full rounded-lg border border-[#E5EAF1] bg-white px-3 py-2 text-sm text-slate-900 dark:border-[#1E3557] dark:bg-[#091830] dark:text-white"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">Arahan Tindak Lanjut</label>
            <textarea
              rows={2}
              required
              value={tindakLanjut}
              onChange={(e) => setTindakLanjut(e.target.value)}
              className="w-full rounded-lg border border-[#E5EAF1] bg-white px-3 py-2 text-sm text-slate-900 dark:border-[#1E3557] dark:bg-[#091830] dark:text-white"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">Status Tindak Lanjut</label>
            <select
              value={statusTindakLanjut}
              onChange={(e) => setStatusTindakLanjut(e.target.value as typeof statusTindakLanjut)}
              className="w-full rounded-lg border border-[#E5EAF1] bg-white px-3 py-2 text-sm text-slate-900 dark:border-[#1E3557] dark:bg-[#091830] dark:text-white"
            >
              <option value="Belum">Belum</option>
              <option value="Proses">Proses</option>
              <option value="Selesai">Selesai</option>
            </select>
          </div>
          <div className="flex justify-end gap-2 border-t border-[#E5EAF1] pt-3 dark:border-[#1E3557]">
            <button
              type="button"
              onClick={() => setNotesAgenda(null)}
              className="rounded-lg border border-[#E5EAF1] px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-[#1E3557] dark:text-slate-200 dark:hover:bg-slate-800"
            >
              Batal
            </button>
            <button
              type="submit"
              className="rounded-lg bg-pintu-primary px-4 py-2 text-xs font-semibold text-pintu-on-primary hover:bg-pintu-secondary"
            >
              Simpan Notulensi
            </button>
          </div>
        </form>
      </ModalShell>
    </div>
  );
};

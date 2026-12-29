import React, { useEffect, useState } from 'react';
import {
  Calendar,
  Car,
  CheckCircle2,
  Clock,
  Copy,
  Edit3,
  ExternalLink,
  FileText,
  Forward,
  MapPin,
  PauseCircle,
  RotateCcw,
  Trash2,
  User,
  Video,
  XCircle,
} from 'lucide-react';
import { usePintu } from '../context/PintuContext';
import {
  formatRentangJamWib,
  formatTanggalIndo,
  getApproverActionLabel,
  resolveAgendaRecorderName,
  resolveApproverName,
  safeExternalUrl,
} from '../utils/formatters';
import {
  canManageAgendaFlags,
  hasRole,
  isAgendaInUserUnit,
  isSekelikGuest,
  isSekpim2AgendaScopedToUnit,
} from '../utils/rbac';
import { ModalShell, StatusLabel } from './CommonUI';

export const AgendaDetailModal: React.FC = () => {
  const {
    selectedAgendaDetail,
    setSelectedAgendaDetail,
    snapshot,
    currentUser,
    performAction,
    notify,
    setEditingAgenda,
    setActiveMenu,
  } = usePintu();

  const [delegateOpen, setDelegateOpen] = useState(false);
  const [delegasiUnitId, setDelegasiUnitId] = useState('');
  const [savingDelegation, setSavingDelegation] = useState(false);

  const unit2List = snapshot.unitKerja.filter((u) => u.tingkatPimpinan === 2);

  useEffect(() => {
    setDelegateOpen(false);
    setDelegasiUnitId(selectedAgendaDetail?.delegasiUnitId || unit2List[0]?.unitId || 'UNIT-UMUM');
  }, [selectedAgendaDetail?.agendaId, selectedAgendaDetail?.delegasiUnitId]);

  if (!selectedAgendaDetail) return null;

  const agenda =
    snapshot.agenda.find((a) => a.agendaId === selectedAgendaDetail.agendaId) || selectedAgendaDetail;
  const isSekelik = isSekelikGuest(currentUser);
  const canManage =
    canManageAgendaFlags(currentUser) &&
    (!isSekpim2AgendaScopedToUnit(currentUser) ||
      isAgendaInUserUnit(agenda, currentUser, snapshot.unitKerja));

  const tier1UnitIds = new Set(
    snapshot.unitKerja.filter((u) => u.tingkatPimpinan === 1).map((u) => u.unitId),
  );
  const tier1Users = snapshot.users.filter((u) => u.roles.includes('Pimpinan Tingkat 1'));
  const tier1UserIds = new Set(tier1Users.map((u) => u.userId));
  const tier1Names = new Set([
    ...snapshot.unitKerja
      .filter((u) => u.tingkatPimpinan === 1)
      .map((u) => u.namaPimpinan.trim().toLowerCase()),
    ...tier1Users.map((u) => u.nama.trim().toLowerCase()),
  ]);
  if (currentUser && hasRole(currentUser, 'Pimpinan Tingkat 1')) {
    tier1UserIds.add(currentUser.userId);
    if (currentUser.unitId) tier1UnitIds.add(currentUser.unitId);
    tier1Names.add(currentUser.nama.trim().toLowerCase());
  }

  const isLedByTier1 =
    tier1UnitIds.has(agenda.pimpinanId) ||
    tier1UserIds.has(agenda.pimpinanId) ||
    tier1Names.has(agenda.namaPimpinan.trim().toLowerCase());

  const canDelegateAgenda =
    hasRole(currentUser, 'Pimpinan Tingkat 1', 'Sekretaris Pimpinan Tingkat 1') && isLedByTier1;

  const linkedCar = agenda.peminjamanMobilId
    ? snapshot.peminjaman.find((p) => p.pinjamId === agenda.peminjamanMobilId)
    : undefined;
  const kategori = snapshot.kategoriKegiatan.find((k) => k.kategoriId === agenda.kategoriId);

  const handleFlag = async (status: string) => {
    try {
      await performAction('updateAgendaStatus', { agendaId: agenda.agendaId, updates: { status } });
      notify('success', `Status agenda diubah menjadi "${status}".`);
      setSelectedAgendaDetail({ ...agenda, status: status as typeof agenda.status });
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Gagal mengubah status.');
    }
  };

  const handleSaveDelegation = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingDelegation(true);
    try {
      const unit = snapshot.unitKerja.find((u) => u.unitId === delegasiUnitId);
      const nextDelegasiNama = delegasiUnitId
        ? unit
          ? `${unit.jabatanPimpinan} (${unit.namaPimpinan})`
          : delegasiUnitId
        : '';
      await performAction('updateAgendaStatus', {
        agendaId: agenda.agendaId,
        updates: {
          delegasiUnitId: delegasiUnitId || '',
          delegasiNama: nextDelegasiNama,
        },
      });
      setSelectedAgendaDetail({
        ...agenda,
        delegasiUnitId: delegasiUnitId || '',
        delegasiNama: nextDelegasiNama,
      });
      notify(
        'success',
        delegasiUnitId
          ? `Agenda berhasil didelegasikan kepada ${nextDelegasiNama}.`
          : 'Delegasi kehadiran agenda dibatalkan.',
      );
      setDelegateOpen(false);
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Gagal menetapkan delegasi.');
    } finally {
      setSavingDelegation(false);
    }
  };

  const handleDuplicateTomorrow = async () => {
    try {
      await performAction('duplicateAgendaTomorrow', { agendaId: agenda.agendaId });
      notify('success', 'Agenda berhasil diduplikasi ke hari berikutnya.');
      setSelectedAgendaDetail(null);
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Gagal menduplikasi agenda.');
    }
  };

  const handleDelete = async () => {
    try {
      await performAction('deleteAgenda', { agendaId: agenda.agendaId });
      notify('success', 'Agenda berhasil dihapus.');
      setSelectedAgendaDetail(null);
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Gagal menghapus agenda.');
    }
  };

  return (
    <ModalShell
      open={Boolean(selectedAgendaDetail)}
      onClose={() => setSelectedAgendaDetail(null)}
      title={agenda.judul}
      subtitle={`${kategori?.namaKategori || 'Agenda Kantor'} · ID ${agenda.agendaId} · Direkam oleh ${resolveAgendaRecorderName(agenda, snapshot.users, currentUser)}`}
      maxWidthClass="max-w-2xl"
    >
      <div className="space-y-5">
        <div className="flex flex-wrap items-center gap-2">
          <StatusLabel status={agenda.status} animated />
          <StatusLabel status={agenda.prioritas} />
          {agenda.delegasiNama && (
            <span className="text-xs font-medium text-amber-700 dark:text-amber-300">
              · Didelegasikan kepada {agenda.delegasiNama}
            </span>
          )}
        </div>

        <div className="grid grid-cols-1 gap-4 rounded-xl border border-[#E5EAF1] bg-[#F3F5F9] p-4 text-sm sm:grid-cols-2 dark:border-[#1E3557] dark:bg-[#091830]">
          <div className="flex items-start gap-2.5">
            <Calendar className="mt-0.5 h-4 w-4 text-pintu-ink dark:text-pintu-accent-dark" />
            <div>
              <p className="text-xs text-slate-500 dark:text-slate-400">Tanggal</p>
              <p className="font-medium text-slate-900 dark:text-white">{formatTanggalIndo(agenda.tanggal, true)}</p>
            </div>
          </div>
          <div className="flex items-start gap-2.5">
            <Clock className="mt-0.5 h-4 w-4 text-pintu-ink dark:text-pintu-accent-dark" />
            <div>
              <p className="text-xs text-slate-500 dark:text-slate-400">Waktu (WIB)</p>
              <p className="font-mono-tabular font-medium text-slate-900 dark:text-white">
                {formatRentangJamWib(agenda.jamMulai, agenda.jamSelesai)}
              </p>
            </div>
          </div>
          <div className="flex items-start gap-2.5">
            <User className="mt-0.5 h-4 w-4 text-pintu-ink dark:text-pintu-accent-dark" />
            <div>
              <p className="text-xs text-slate-500 dark:text-slate-400">Pimpinan / Penanggung Jawab</p>
              <p className="font-medium text-slate-900 dark:text-white">{agenda.namaPimpinan}</p>
            </div>
          </div>
          <div className="flex items-start gap-2.5">
            <MapPin className="mt-0.5 h-4 w-4 text-pintu-ink dark:text-pintu-accent-dark" />
            <div>
              <p className="text-xs text-slate-500 dark:text-slate-400">Lokasi / Ruangan</p>
              <p className="font-medium text-slate-900 dark:text-white">{agenda.lokasi}</p>
            </div>
          </div>
        </div>

        {!isSekelik && (safeExternalUrl(agenda.linkMeeting) || safeExternalUrl(agenda.linkBahan)) && (
          <div className="flex flex-wrap gap-2.5">
            {safeExternalUrl(agenda.linkMeeting) && (
              <a
                href={safeExternalUrl(agenda.linkMeeting)}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-2 rounded-lg bg-pintu-primary px-4 py-2 text-xs font-semibold text-pintu-on-primary hover:bg-pintu-secondary"
              >
                <Video className="h-4 w-4" />
                Buka Tautan Virtual Meeting
                <ExternalLink className="h-3.5 w-3.5" />
              </a>
            )}
            {safeExternalUrl(agenda.linkBahan) && (
              <a
                href={safeExternalUrl(agenda.linkBahan)}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-2 rounded-lg border border-pintu-primary px-4 py-2 text-xs font-semibold text-pintu-ink hover:bg-slate-50 dark:border-pintu-accent dark:text-pintu-accent-dark dark:hover:bg-slate-800"
              >
                <FileText className="h-4 w-4" />
                Buka Tautan Bahan Rapat
                <ExternalLink className="h-3.5 w-3.5" />
              </a>
            )}
          </div>
        )}

        {!isSekelik && (
          <div className="rounded-xl border border-[#E5EAF1] p-4 dark:border-[#1E3557]">
            <p className="flex items-center gap-2 text-xs font-semibold text-slate-800 dark:text-slate-200">
              <Car className="h-4 w-4 text-pintu-accent" />
              Status Fasilitas Mobil Dinas Terhubung
            </p>
            {linkedCar ? (
              <div className="mt-2 space-y-1 text-xs text-slate-600 dark:text-slate-300">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span>
                    Armada: <strong className="text-slate-900 dark:text-white">{linkedCar.namaAset}</strong>
                    {linkedCar.namaDriver
                      ? ` · Driver: ${linkedCar.namaDriver}`
                      : linkedCar.perluSupir === false
                        ? ' · Tanpa Supir'
                        : ''}
                  </span>
                  <StatusLabel status={linkedCar.status} />
                </div>
                {(() => {
                  const carApprover = resolveApproverName(linkedCar, snapshot.users, currentUser);
                  if (!carApprover || linkedCar.status === 'Menunggu') return null;
                  return (
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">
                      {getApproverActionLabel(linkedCar.status)}:{' '}
                      <span className="font-medium text-slate-700 dark:text-slate-200">{carApprover}</span>
                    </p>
                  );
                })()}
              </div>
            ) : (
              <p className="mt-1.5 text-xs text-slate-500 dark:text-slate-400">
                {agenda.butuhMobil ? 'Menunggu alokasi kendaraan oleh Pelaksana TURT.' : 'Agenda ini tidak memerlukan fasilitas mobil dinas.'}
              </p>
            )}
          </div>
        )}

        {!isSekelik && agenda.catatanDisposisi && (
          <div className="rounded-xl border border-amber-200/80 bg-amber-50/70 p-4 text-xs dark:border-amber-500/30 dark:bg-amber-950/25">
            <p className="font-semibold text-amber-900 dark:text-amber-300">
              Catatan / Disposisi Arahan Pimpinan
            </p>
            <p className="mt-1 whitespace-pre-line leading-relaxed text-slate-700 dark:text-slate-200">
              {agenda.catatanDisposisi}
            </p>
          </div>
        )}

        {!isSekelik && (agenda.notulensi || agenda.tindakLanjut) && (
          <div className="space-y-2 rounded-xl border border-[#E5EAF1] p-4 text-xs dark:border-[#1E3557]">
            {agenda.notulensi && (
              <div>
                <p className="font-semibold text-slate-800 dark:text-slate-200">Notulensi Singkat</p>
                <p className="mt-1 text-slate-600 dark:text-slate-300">{agenda.notulensi}</p>
              </div>
            )}
            {agenda.tindakLanjut && (
              <div className="pt-2">
                <p className="font-semibold text-slate-800 dark:text-slate-200">
                  Tindak Lanjut ({agenda.statusTindakLanjut || 'Belum'})
                </p>
                <p className="mt-1 text-slate-600 dark:text-slate-300">{agenda.tindakLanjut}</p>
              </div>
            )}
          </div>
        )}

        {canDelegateAgenda && delegateOpen && (
          <form
            onSubmit={handleSaveDelegation}
            className="space-y-3 rounded-xl border border-pintu-primary/25 bg-[#F3F5F9] p-4 dark:border-pintu-accent/30 dark:bg-[#091830]"
          >
            <div>
              <label className="mb-1.5 block text-xs font-semibold text-slate-900 dark:text-white">
                Delegasikan Kehadiran ke Pejabat Pimpinan Tingkat 2
              </label>
              <select
                value={delegasiUnitId}
                onChange={(e) => setDelegasiUnitId(e.target.value)}
                className="w-full rounded-lg border border-[#E5EAF1] bg-white px-3 py-2 text-xs text-slate-900 dark:border-[#1E3557] dark:bg-[#0C1E3A] dark:text-white"
              >
                {unit2List.map((u) => (
                  <option key={u.unitId} value={u.unitId}>
                    {u.jabatanPimpinan} — {u.namaPimpinan}
                  </option>
                ))}
                {agenda.delegasiUnitId && <option value="">-- Batalkan Delegasi (Hadir Definitif) --</option>}
              </select>
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setDelegateOpen(false)}
                className="rounded-lg border border-[#E5EAF1] bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-[#1E3557] dark:bg-[#0C1E3A] dark:text-slate-200"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={savingDelegation}
                className="inline-flex items-center gap-1.5 rounded-lg bg-pintu-primary px-3.5 py-1.5 text-xs font-semibold text-pintu-on-primary hover:bg-pintu-secondary disabled:opacity-60"
              >
                <Forward className="h-3.5 w-3.5 text-pintu-accent" />
                {savingDelegation ? 'Menyimpan...' : 'Simpan Delegasi'}
              </button>
            </div>
          </form>
        )}

        {(canManage || canDelegateAgenda) && (
          <div className="space-y-2.5 border-t border-[#E5EAF1] pt-4 dark:border-[#1E3557]">
            <p className="text-xs font-semibold text-slate-700 dark:text-slate-300">
              {canManage ? 'Aksi Cepat Pimpinan / Sekretaris / Admin' : 'Disposisi & Delegasi Pimpinan'}
            </p>
            <div className="flex flex-wrap gap-2">
              {canDelegateAgenda && (
                <button
                  type="button"
                  onClick={() => {
                    setDelegasiUnitId(agenda.delegasiUnitId || unit2List[0]?.unitId || 'UNIT-UMUM');
                    setDelegateOpen((v) => !v);
                  }}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-pintu-primary px-3 py-1.5 text-xs font-semibold text-pintu-on-primary hover:bg-pintu-secondary"
                >
                  <Forward className="h-3.5 w-3.5 text-pintu-accent" />
                  Delegasikan
                </button>
              )}
              {canManage && (
                <>
                  <button
                    type="button"
                    onClick={() => handleFlag('Selesai')}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700"
                  >
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    Selesai
                  </button>
                  <button
                    type="button"
                    onClick={() => handleFlag('Ditunda')}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-amber-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-amber-700"
                  >
                    <PauseCircle className="h-3.5 w-3.5" />
                    Tunda
                  </button>
                  <button
                    type="button"
                    onClick={() => handleFlag('Dibatalkan')}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-slate-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-slate-700"
                  >
                    <XCircle className="h-3.5 w-3.5" />
                    Batal
                  </button>
                  <button
                    type="button"
                    onClick={() => handleFlag('Terjadwal')}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-[#E5EAF1] px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-[#1E3557] dark:text-slate-200"
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                    Reset
                  </button>
                  <button
                    type="button"
                    onClick={handleDuplicateTomorrow}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-pintu-primary px-3 py-1.5 text-xs font-medium text-pintu-ink hover:bg-slate-50 dark:border-pintu-accent dark:text-pintu-accent-dark dark:hover:bg-slate-800"
                  >
                    <Copy className="h-3.5 w-3.5" />
                    Duplikasi ke Besok
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setEditingAgenda(agenda);
                      setSelectedAgendaDetail(null);
                      setActiveMenu('rekam-agenda');
                    }}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-[#E5EAF1] px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-[#1E3557] dark:text-slate-200"
                  >
                    <Edit3 className="h-3.5 w-3.5" />
                    Edit
                  </button>
                  <button
                    type="button"
                    onClick={handleDelete}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-rose-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-rose-700"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    Hapus
                  </button>
                </>
              )}
            </div>
          </div>
        )}

        <div className="flex justify-end border-t border-[#E5EAF1] pt-3 dark:border-[#1E3557]">
          <button
            type="button"
            onClick={() => setSelectedAgendaDetail(null)}
            className="rounded-lg border border-[#E5EAF1] px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-[#1E3557] dark:text-slate-200"
          >
            Batal / Tutup
          </button>
        </div>
      </div>
    </ModalShell>
  );
};

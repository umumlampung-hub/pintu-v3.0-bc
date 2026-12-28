import React, { useMemo, useState } from 'react';
import { Car, Check, CheckSquare, ChevronDown, ChevronUp, Copy, Crown, Forward, NotebookPen, Send } from 'lucide-react';
import { ModalShell, PaginationControls, StatusLabel } from '../components/CommonUI';
import { MediaExecutiveDashboard } from '../components/MediaExecutiveDashboard';
import { MtlExecutiveDashboard } from '../components/MtlExecutiveDashboard';
import { usePintu } from '../context/PintuContext';
import type { AgendaItem, PeminjamanAset } from '../types/pintu';
import { getVehicleAvailability } from '../utils/availability';
import { computeExpiryAlerts } from '../utils/expiryRadar';
import {
  addDaysIso,
  buildWhatsAppLink,
  formatRentangJamWib,
  formatTanggalIndo,
  getTodayWib,
  paginateList,
} from '../utils/formatters';
import { buildMorningBriefText, copyTextToClipboard } from '../utils/morningBrief';
import {
  canViewMediaDashboard,
  canViewMtlDashboard,
  canViewNko,
  hasRole,
  isAgendaInUserUnit,
  isSekpim2AgendaScopedToUnit,
} from '../utils/rbac';

export const RuangPimpinanView: React.FC = () => {
  const { snapshot, currentUser, performAction, notify, setSelectedAgendaDetail } = usePintu();
  const today = getTodayWib();
  const tomorrow = addDaysIso(today, 1);

  const [delegateAgenda, setDelegateAgenda] = useState<AgendaItem | null>(null);
  const [delegasiUnitId, setDelegasiUnitId] = useState('UNIT-UMUM');
  const [vehicleAction, setVehicleAction] = useState<'keep' | 'change' | 'cancel'>('keep');
  const [newKendaraanId, setNewKendaraanId] = useState('');
  const [vehicleNote, setVehicleNote] = useState('');
  const [notesAgenda, setNotesAgenda] = useState<AgendaItem | null>(null);
  const [notulensi, setNotulensi] = useState('');
  const [tindakLanjut, setTindakLanjut] = useState('');
  const [statusTindakLanjut, setStatusTindakLanjut] = useState<'Belum' | 'Proses' | 'Selesai'>('Proses');

  // Generator Morning Brief 1-Klik
  const [briefPanelOpen, setBriefPanelOpen] = useState(false);
  const [includeTomorrow, setIncludeTomorrow] = useState(true);
  const [includeSdm, setIncludeSdm] = useState(true);
  const [includePendingAndExpiry, setIncludePendingAndExpiry] = useState(true);
  const [includeMtlAndNko, setIncludeMtlAndNko] = useState(true);
  const [selectedWaContactId, setSelectedWaContactId] = useState('');
  const [briefCopied, setBriefCopied] = useState(false);
  const [followUpPage, setFollowUpPage] = useState(1);

  const canDelegate = hasRole(currentUser, 'Admin', 'Pimpinan Tingkat 1', 'Sekretaris Pimpinan Tingkat 1');
  const canGenerateBrief = hasRole(
    currentUser,
    'Admin',
    'Pimpinan Tingkat 1',
    'Pimpinan Tingkat 2',
    'Sekretaris Pimpinan Tingkat 1',
    'Sekretaris Pimpinan Tingkat 2',
  );
  const canEditNotes = hasRole(
    currentUser,
    'Admin',
    'Pimpinan Tingkat 1',
    'Pimpinan Tingkat 2',
    'Sekretaris Pimpinan Tingkat 1',
    'Sekretaris Pimpinan Tingkat 2',
  );
  const isNotesScopedToUnit =
    isSekpim2AgendaScopedToUnit(currentUser) &&
    !hasRole(currentUser, 'Pimpinan Tingkat 1', 'Pimpinan Tingkat 2');
  const canEditNotesForAgenda = (ag: AgendaItem) =>
    canEditNotes && (!isNotesScopedToUnit || isAgendaInUserUnit(ag, currentUser, snapshot.unitKerja));
  const canViewExecutiveBrief = canGenerateBrief;
  const canShowMtlDashboard = canViewMtlDashboard(currentUser);
  const canViewMtlOrNko = canShowMtlDashboard || canViewNko(currentUser);

  const morningBrief = useMemo(() => {
    return snapshot.agenda
      .filter((a) => (a.tanggal === today || a.tanggal === tomorrow) && a.status !== 'Dibatalkan')
      .sort((a, b) => (a.tanggal + a.jamMulai).localeCompare(b.tanggal + b.jamMulai));
  }, [snapshot.agenda, today, tomorrow]);

  const followUps = useMemo(() => {
    return snapshot.agenda.filter((a) => a.notulensi || a.tindakLanjut);
  }, [snapshot.agenda]);

  const pagedFollowUps = paginateList(followUps, followUpPage, 10);

  const urgentExpiryCount = useMemo(
    () => computeExpiryAlerts(snapshot, currentUser, today).length,
    [snapshot, currentUser, today],
  );

  const briefText = useMemo(
    () =>
      buildMorningBriefText(snapshot, today, {
        includeTomorrow,
        includeSdm,
        includePendingAndExpiry,
        includeMtlAndNko: canViewMtlOrNko && includeMtlAndNko,
        currentUser,
        urgentExpiryCount,
      }),
    [
      snapshot,
      today,
      includeTomorrow,
      includeSdm,
      includePendingAndExpiry,
      canViewMtlOrNko,
      includeMtlAndNko,
      currentUser,
      urgentExpiryCount,
    ],
  );

  const whatsappBriefHref = useMemo(() => {
    const contact = (snapshot.config.waContacts || []).find((c) => c.id === selectedWaContactId);
    if (contact?.noWa) {
      return buildWhatsAppLink(contact.noWa, briefText);
    }
    return `https://wa.me/?text=${encodeURIComponent(briefText)}`;
  }, [snapshot.config.waContacts, selectedWaContactId, briefText]);

  const handleCopyBrief = async () => {
    const ok = await copyTextToClipboard(briefText);
    if (ok) {
      setBriefCopied(true);
      notify('success', 'Ringkasan Morning Brief berhasil disalin ke papan klip.');
      setTimeout(() => setBriefCopied(false), 2000);
    } else {
      notify('error', 'Browser memblokir akses papan klip. Gunakan pratinjau untuk menyalin teks secara manual.');
      setBriefPanelOpen(true);
    }
  };

  const getActiveLinkedLoan = (ag: AgendaItem | null): PeminjamanAset | null => {
    if (!ag?.peminjamanMobilId) return null;
    const found = snapshot.peminjaman.find(
      (ln) => ln.pinjamId === ag.peminjamanMobilId && ln.jenisAset === 'Kendaraan',
    );
    if (!found || ['Ditolak', 'Dibatalkan', 'Selesai'].includes(found.status)) return null;
    return found;
  };

  const delegateLinkedLoan = useMemo(
    () => getActiveLinkedLoan(delegateAgenda),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [delegateAgenda, snapshot.peminjaman],
  );

  const sharedLoanAgendaCount = useMemo(() => {
    if (!delegateLinkedLoan) return 0;
    return snapshot.agenda.filter((a) => a.peminjamanMobilId === delegateLinkedLoan.pinjamId).length;
  }, [delegateLinkedLoan, snapshot.agenda]);

  const delegateVehicleOptions = useMemo(() => {
    if (!delegateLinkedLoan) return [];
    return getVehicleAvailability(snapshot, {
      tanggalMulai: delegateLinkedLoan.tanggalMulai,
      tanggalSelesai: delegateLinkedLoan.tanggalSelesai,
      jamMulai: delegateLinkedLoan.jamMulai,
      jamSelesai: delegateLinkedLoan.jamSelesai,
    });
  }, [delegateLinkedLoan, snapshot]);

  const hasAvailableReplacementVehicle = useMemo(
    () =>
      delegateVehicleOptions.some(
        (item) => item.vehicle.kendaraanId !== delegateLinkedLoan?.asetId && item.status === 'Tersedia',
      ),
    [delegateVehicleOptions, delegateLinkedLoan],
  );

  const handleSaveDelegation = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!delegateAgenda) return;
    if (delegateLinkedLoan && vehicleAction === 'change' && !newKendaraanId) {
      notify('error', 'Pilih unit kendaraan pengganti terlebih dahulu.');
      return;
    }
    const unit = snapshot.unitKerja.find((u) => u.unitId === delegasiUnitId);
    const effectiveAction = delegateLinkedLoan ? vehicleAction : 'keep';
    try {
      await performAction('updateAgendaStatus', {
        agendaId: delegateAgenda.agendaId,
        updates: {
          delegasiUnitId,
          delegasiNama: unit ? `${unit.jabatanPimpinan} (${unit.namaPimpinan})` : delegasiUnitId,
        },
        vehicleAction: effectiveAction,
        newKendaraanId: effectiveAction === 'change' ? newKendaraanId : undefined,
        vehicleNote: effectiveAction !== 'keep' ? vehicleNote.trim() : undefined,
      });
      if (effectiveAction === 'cancel') {
        notify('success', 'Delegasi ditetapkan dan peminjaman kendaraan berhasil dibatalkan.');
      } else if (effectiveAction === 'change') {
        const pickedVeh = snapshot.kendaraan.find((k) => k.kendaraanId === newKendaraanId);
        notify(
          'success',
          `Delegasi ditetapkan dan kendaraan diganti ke ${pickedVeh ? `${pickedVeh.merkJenis} (${pickedVeh.nopol})` : newKendaraanId}.`,
        );
      } else {
        notify('success', 'Delegasi kehadiran pimpinan berhasil ditetapkan.');
      }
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

  if (!canViewExecutiveBrief && canShowMtlDashboard) {
    return (
      <div className="space-y-6">
        <div className="flex flex-col gap-2 rounded-xl border border-[#E5EAF1] bg-pintu-primary p-6 text-pintu-on-primary dark:border-[#1E3557]">
          <div className="flex items-center gap-2 text-xs font-semibold text-pintu-accent">
            <Crown className="h-4 w-4 shrink-0" />
            <span>Ruang Pimpinan</span>
          </div>
          <h1 className="font-display mt-1 text-xl font-bold text-pintu-on-primary">
            Dashboard Monitoring MTL DAMS &amp; MTL DKRO
          </h1>
          <p className="text-xs text-pintu-on-primary-muted">
            Ringkasan eksekutif dan infografis progres tindak lanjut DAMS &amp; DKRO untuk Pelaksana SDM dan Kinerja.
          </p>
        </div>

        <MtlExecutiveDashboard
          damsRecords={snapshot.config.mtlDamsRecords || []}
          dkroRecords={snapshot.config.mtlDkroRecords || []}
          unitKerja={snapshot.unitKerja || []}
          currentUser={currentUser}
          appName={snapshot.config.namaAplikasi}
          onNotify={notify}
        />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 rounded-xl border border-[#E5EAF1] bg-pintu-primary p-6 text-pintu-on-primary lg:flex-row lg:items-center lg:justify-between dark:border-[#1E3557]">
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2 text-xs font-semibold text-pintu-accent">
            <Crown className="h-4 w-4 shrink-0" />
            <span>Ruang Eksekutif Pimpinan</span>
          </div>
          <h1 className="font-display mt-1 text-xl font-bold text-pintu-on-primary">
            Morning Brief, Delegasi Kehadiran &amp; Pemantauan Tindak Lanjut
          </h1>
          <p className="mt-1 text-xs text-pintu-on-primary-muted">
            Ringkasan agenda hari ini ({formatTanggalIndo(today)}) dan besok ({formatTanggalIndo(tomorrow)})
          </p>
        </div>

        {canGenerateBrief && (
          <div className="flex shrink-0 flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleCopyBrief}
              className="inline-flex min-h-[40px] items-center gap-2 rounded-lg bg-pintu-accent px-4 py-2 text-xs font-bold whitespace-nowrap text-pintu-on-accent transition hover:opacity-90"
            >
              {briefCopied ? <Check className="h-4 w-4 shrink-0" /> : <Copy className="h-4 w-4 shrink-0" />}
              {briefCopied ? 'Brief Tersalin' : 'Salin Morning Brief'}
            </button>
            <button
              type="button"
              onClick={() => setBriefPanelOpen((v) => !v)}
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-current/25 bg-pintu-on-primary-surface px-3.5 py-2 text-xs font-semibold whitespace-nowrap text-pintu-on-primary transition hover:opacity-90"
            >
              <Send className="h-3.5 w-3.5 shrink-0" />
              Pratinjau &amp; WA
              {briefPanelOpen ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
            </button>
          </div>
        )}
      </div>

      {/* Generator Morning Brief Siap Bagikan */}
      {canGenerateBrief && briefPanelOpen && (
        <div className="rounded-xl border border-[#E5EAF1] bg-white p-5 dark:border-[#1E3557] dark:bg-[#0C1E3A]">
          <div className="flex flex-col gap-3 border-b border-[#E5EAF1] pb-4 sm:flex-row sm:items-center sm:justify-between dark:border-[#1E3557]">
            <div>
              <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
                Generator Morning Brief Siap Bagikan
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Susun ringkasan eksekutif otomatis untuk dibagikan ke WhatsApp pimpinan atau email internal
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={handleCopyBrief}
                className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg bg-pintu-primary px-3.5 py-1.5 text-xs font-semibold text-pintu-on-primary hover:bg-pintu-secondary"
              >
                {briefCopied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                {briefCopied ? 'Tersalin' : 'Salin Teks Brief'}
              </button>
              <a
                href={whatsappBriefHref}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg bg-emerald-600 px-3.5 py-1.5 text-xs font-semibold text-white transition hover:bg-emerald-700"
              >
                <Send className="h-3.5 w-3.5" />
                Kirim via WhatsApp
              </a>
            </div>
          </div>

          <div className="mt-4 grid grid-cols-1 gap-4 lg:grid-cols-3">
            <div className="space-y-3 text-xs">
              <p className="font-semibold text-slate-900 dark:text-white">Komponen Ringkasan</p>
              <label className="flex cursor-pointer items-start gap-2 rounded-lg border border-[#E5EAF1] bg-[#F8FAFC] p-2.5 dark:border-[#1E3557] dark:bg-[#091830]">
                <input
                  type="checkbox"
                  checked={includeTomorrow}
                  onChange={(e) => setIncludeTomorrow(e.target.checked)}
                  className="mt-0.5 h-4 w-4 rounded border-slate-300 text-pintu-primary"
                />
                <span className="text-slate-700 dark:text-slate-200">
                  Sertakan Agenda Besok (H+1)
                </span>
              </label>
              <label className="flex cursor-pointer items-start gap-2 rounded-lg border border-[#E5EAF1] bg-[#F8FAFC] p-2.5 dark:border-[#1E3557] dark:bg-[#091830]">
                <input
                  type="checkbox"
                  checked={includeSdm}
                  onChange={(e) => setIncludeSdm(e.target.checked)}
                  className="mt-0.5 h-4 w-4 rounded border-slate-300 text-pintu-primary"
                />
                <span className="text-slate-700 dark:text-slate-200">
                  Sertakan Pejabat Plh/Plt &amp; Kehadiran Pegawai
                </span>
              </label>
              <label className="flex cursor-pointer items-start gap-2 rounded-lg border border-[#E5EAF1] bg-[#F8FAFC] p-2.5 dark:border-[#1E3557] dark:bg-[#091830]">
                <input
                  type="checkbox"
                  checked={includePendingAndExpiry}
                  onChange={(e) => setIncludePendingAndExpiry(e.target.checked)}
                  className="mt-0.5 h-4 w-4 rounded border-slate-300 text-pintu-primary"
                />
                <span className="text-slate-700 dark:text-slate-200">
                  Sertakan Persetujuan Tertunda &amp; Pengingat Masa Berlaku
                </span>
              </label>

              {canViewMtlOrNko && (
                <label className="flex cursor-pointer items-start gap-2 rounded-lg border border-[#E5EAF1] bg-[#F8FAFC] p-2.5 dark:border-[#1E3557] dark:bg-[#091830]">
                  <input
                    type="checkbox"
                    checked={includeMtlAndNko}
                    onChange={(e) => setIncludeMtlAndNko(e.target.checked)}
                    className="mt-0.5 h-4 w-4 rounded border-slate-300 text-pintu-primary"
                  />
                  <span className="text-slate-700 dark:text-slate-200">
                    Sertakan Pengingat MTL &amp; Sorotan NKO
                  </span>
                </label>
              )}

              <div>
                <label className="mb-1 block font-medium text-slate-700 dark:text-slate-300">
                  Tujuan Kontak WhatsApp
                </label>
                <select
                  value={selectedWaContactId}
                  onChange={(e) => setSelectedWaContactId(e.target.value)}
                  className="min-h-[38px] w-full rounded-lg border border-[#E5EAF1] bg-white px-2.5 py-1.5 text-xs text-slate-900 dark:border-[#1E3557] dark:bg-[#091830] dark:text-white"
                >
                  <option value="">Pilih kontak/grup di WhatsApp</option>
                  {(snapshot.config.waContacts || []).map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.nama} ({c.jabatan})
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="lg:col-span-2">
              <label className="mb-1.5 block text-xs font-semibold text-slate-900 dark:text-white">
                Pratinjau Teks Morning Brief
              </label>
              <textarea
                readOnly
                rows={12}
                value={briefText}
                className="font-mono-tabular w-full rounded-lg border border-[#E5EAF1] bg-[#F8FAFC] p-3 text-xs leading-relaxed text-slate-800 dark:border-[#1E3557] dark:bg-[#091830] dark:text-slate-200"
              />
            </div>
          </div>
        </div>
      )}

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
                  {(() => {
                    const activeLoan = getActiveLinkedLoan(ag);
                    if (!activeLoan) return null;
                    return (
                      <p className="inline-flex items-center gap-1.5 text-xs text-slate-600 dark:text-slate-300">
                        <Car className="h-3.5 w-3.5 shrink-0 text-pintu-ink dark:text-pintu-accent-dark" />
                        <span>
                          Mobil dinas: <strong className="font-semibold text-slate-800 dark:text-slate-100">{activeLoan.namaAset}</strong>
                          {activeLoan.namaDriver ? ` · Supir: ${activeLoan.namaDriver}` : ''}
                        </span>
                      </p>
                    );
                  })()}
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
                        setVehicleAction('keep');
                        setNewKendaraanId('');
                        setVehicleNote('');
                      }}
                      className="inline-flex items-center gap-1 rounded-lg border border-pintu-primary px-3 py-1.5 text-xs font-medium text-pintu-ink hover:bg-slate-50 dark:border-pintu-accent dark:text-pintu-accent-dark dark:hover:bg-slate-800/40"
                    >
                      <Forward className="h-3.5 w-3.5" />
                      Delegasikan
                    </button>
                  )}
                  {canEditNotesForAgenda(ag) && (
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
          {pagedFollowUps.rows.length === 0 ? (
            <p className="rounded-xl border border-dashed border-[#E5EAF1] py-8 text-center text-xs text-slate-600 dark:border-[#1E3557] dark:text-slate-400">
              Belum ada catatan notulensi atau tindak lanjut rapat yang terekam.
            </p>
          ) : (
            pagedFollowUps.rows.map((ag) => (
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
            ))
          )}
        </div>
        {followUps.length > 10 && (
          <div className="mt-4">
            <PaginationControls
              page={pagedFollowUps.safePage}
              totalPages={pagedFollowUps.totalPages}
              totalItems={followUps.length}
              onPageChange={setFollowUpPage}
            />
          </div>
        )}
      </div>

      {/* Dashboard & Infografis Monitoring MTL DAMS & DKRO (khusus Pimpinan 1, Pimpinan 2 sesuai unit, & Pelaksana SDM dan Kinerja) */}
      {canShowMtlDashboard && (
        <MtlExecutiveDashboard
          damsRecords={snapshot.config.mtlDamsRecords || []}
          dkroRecords={snapshot.config.mtlDkroRecords || []}
          unitKerja={snapshot.unitKerja || []}
          currentUser={currentUser}
          appName={snapshot.config.namaAplikasi}
          onNotify={notify}
        />
      )}

      {canViewMediaDashboard(currentUser) && (
        <MediaExecutiveDashboard
          beritaRecords={snapshot.config.mediaBeritaRecords || []}
          kontenRecords={snapshot.config.kontenRencanaRecords || []}
          aiNarratives={snapshot.config.mediaAiNarratives}
          appName={snapshot.config.namaAplikasi}
          onNotify={notify}
        />
      )}

      <ModalShell
        open={Boolean(delegateAgenda)}
        onClose={() => setDelegateAgenda(null)}
        title="Delegasi Hadir Kegiatan Pimpinan"
        subtitle={delegateAgenda?.judul}
        maxWidthClass="max-w-lg"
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

          {delegateLinkedLoan && (
            <div className="space-y-3 rounded-xl border border-[#E5EAF1] bg-[#F8FAFC] p-3.5 dark:border-[#1E3557] dark:bg-[#091830]">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="space-y-0.5">
                  <p className="flex items-center gap-1.5 text-xs font-semibold text-slate-900 dark:text-white">
                    <Car className="h-3.5 w-3.5 shrink-0 text-pintu-ink dark:text-pintu-accent-dark" />
                    Fasilitas Kendaraan Terkait
                  </p>
                  <p className="text-xs font-medium text-slate-800 dark:text-slate-200">
                    {delegateLinkedLoan.namaAset}
                  </p>
                  <p className="font-mono-tabular text-[11px] text-slate-500 dark:text-slate-400">
                    {delegateLinkedLoan.tanggalMulai === delegateLinkedLoan.tanggalSelesai
                      ? formatTanggalIndo(delegateLinkedLoan.tanggalMulai)
                      : `${formatTanggalIndo(delegateLinkedLoan.tanggalMulai)} – ${formatTanggalIndo(delegateLinkedLoan.tanggalSelesai)}`}{' '}
                    · {formatRentangJamWib(delegateLinkedLoan.jamMulai, delegateLinkedLoan.jamSelesai)}
                    {delegateLinkedLoan.namaDriver ? ` · Supir: ${delegateLinkedLoan.namaDriver}` : ''}
                  </p>
                </div>
                <StatusLabel status={delegateLinkedLoan.status} />
              </div>

              {sharedLoanAgendaCount > 1 && (
                <p className="rounded-lg border border-amber-200 bg-amber-50 px-2.5 py-1.5 text-[11px] text-amber-800 dark:border-amber-900/50 dark:bg-amber-950/30 dark:text-amber-200">
                  Peminjaman kendaraan ini terhubung ke {sharedLoanAgendaCount} agenda (multi-hari). Perubahan akan berlaku untuk seluruh agenda terkait.
                </p>
              )}

              <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                {[
                  {
                    value: 'keep' as const,
                    label: 'Tetap pakai',
                    desc: 'Pertahankan unit saat ini',
                  },
                  {
                    value: 'change' as const,
                    label: 'Ganti unit',
                    desc: 'Pindah ke mobil tersedia',
                  },
                  {
                    value: 'cancel' as const,
                    label: 'Batalkan',
                    desc: 'Lepas pinjaman mobil',
                  },
                ].map((opt) => {
                  const active = vehicleAction === opt.value;
                  return (
                    <label
                      key={opt.value}
                      className={`flex cursor-pointer flex-col rounded-lg border px-2.5 py-2 text-xs transition ${
                        active
                          ? opt.value === 'cancel'
                            ? 'border-rose-500 bg-rose-50 text-rose-900 dark:border-rose-500 dark:bg-rose-950/40 dark:text-rose-100'
                            : 'border-pintu-primary bg-white text-pintu-ink shadow-sm dark:border-pintu-accent dark:bg-[#0C1E3A] dark:text-pintu-accent-dark'
                          : 'border-[#E5EAF1] bg-white text-slate-700 hover:bg-slate-50 dark:border-[#1E3557] dark:bg-[#0C1E3A] dark:text-slate-300'
                      }`}
                    >
                      <span className="flex items-center gap-1.5 font-semibold">
                        <input
                          type="radio"
                          name="delegateVehicleAction"
                          value={opt.value}
                          checked={active}
                          onChange={() => {
                            setVehicleAction(opt.value);
                            if (opt.value !== 'change') setNewKendaraanId('');
                          }}
                          className="h-3.5 w-3.5 accent-pintu-primary"
                        />
                        {opt.label}
                      </span>
                      <span className="mt-0.5 pl-5 text-[11px] opacity-80">{opt.desc}</span>
                    </label>
                  );
                })}
              </div>

              {vehicleAction === 'change' && (
                <div className="space-y-1.5">
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                    Pilih Kendaraan Dinas Pengganti
                  </label>
                  <select
                    required
                    value={newKendaraanId}
                    onChange={(e) => setNewKendaraanId(e.target.value)}
                    className="w-full rounded-lg border border-[#E5EAF1] bg-white px-3 py-2 text-xs text-slate-900 dark:border-[#1E3557] dark:bg-[#0C1E3A] dark:text-white"
                  >
                    <option value="">-- Pilih mobil dinas pengganti --</option>
                    {delegateVehicleOptions.map((item) => {
                      const isCurrent = item.vehicle.kendaraanId === delegateLinkedLoan.asetId;
                      const isAvailable = !isCurrent && item.status === 'Tersedia';
                      return (
                        <option
                          key={item.vehicle.kendaraanId}
                          value={item.vehicle.kendaraanId}
                          disabled={!isAvailable}
                        >
                          {item.vehicle.merkJenis} ({item.vehicle.nopol}) —{' '}
                          {isCurrent ? 'Unit saat ini' : item.status}
                        </option>
                      );
                    })}
                  </select>
                  {!hasAvailableReplacementVehicle && (
                    <p className="text-[11px] text-amber-700 dark:text-amber-300">
                      Tidak ada kendaraan lain yang tersedia pada jadwal tersebut. Anda dapat memilih Tetap pakai atau Batalkan.
                    </p>
                  )}
                </div>
              )}

              {vehicleAction !== 'keep' && (
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                    Catatan untuk Pelaksana TURT (opsional)
                  </label>
                  <input
                    type="text"
                    value={vehicleNote}
                    onChange={(e) => setVehicleNote(e.target.value)}
                    placeholder={
                      vehicleAction === 'cancel'
                        ? 'Mis. Pimpinan Tk. 2 menggunakan kendaraan dinas sendiri'
                        : 'Mis. Penyesuaian kapasitas penumpang / supir'
                    }
                    className="w-full rounded-lg border border-[#E5EAF1] bg-white px-3 py-2 text-xs text-slate-900 placeholder:text-slate-400 dark:border-[#1E3557] dark:bg-[#0C1E3A] dark:text-white"
                  />
                  <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
                    Notifikasi perubahan akan otomatis dikirim ke Pelaksana TURT dan Admin.
                  </p>
                </div>
              )}
            </div>
          )}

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
              disabled={Boolean(delegateLinkedLoan && vehicleAction === 'change' && !newKendaraanId)}
              className="rounded-lg bg-pintu-primary px-4 py-2 text-xs font-semibold text-pintu-on-primary hover:bg-pintu-secondary disabled:cursor-not-allowed disabled:opacity-50"
            >
              {delegateLinkedLoan && vehicleAction === 'cancel'
                ? 'Delegasikan & Batalkan Mobil'
                : delegateLinkedLoan && vehicleAction === 'change'
                  ? 'Delegasikan & Ganti Mobil'
                  : 'Tetapkan Delegasi'}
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

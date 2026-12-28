import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  CalendarPlus,
  Car,
  CheckCircle2,
  Edit3,
  Laptop,
  X,
} from 'lucide-react';
import { FormAssetAvailabilityStrip, FormRoomAvailabilityPanel } from '../components/AvailabilityWidget';
import { ModalShell } from '../components/CommonUI';
import {
  FORM_INPUT_CLASS,
  FORM_LABEL_CLASS,
  FORM_SELECT_CLASS,
  FORM_TEXTAREA_CLASS,
  FormStepper,
  SegmentedChoice,
} from '../components/FormStepper';
import { usePintu } from '../context/PintuContext';
import type { AgendaPrioritas } from '../types/pintu';
import {
  getEquipmentAvailability,
  getVehicleAvailability,
  isFlexibleExternalRoom,
} from '../utils/availability';
import { formatTanggalIndo, getTodayWib } from '../utils/formatters';
import { isAgendaInUserUnit, isSekpim2AgendaScopedToUnit } from '../utils/rbac';

const AGENDA_STEPS = [
  { id: 'info', label: 'Info & Jadwal', shortLabel: 'Jadwal' },
  { id: 'lokasi', label: 'Lokasi & Tautan', shortLabel: 'Lokasi' },
  { id: 'fasilitas', label: 'Fasilitas & Catatan', shortLabel: 'Fasilitas' },
];

interface LoanDraft {
  jenisAset: 'Kendaraan' | 'Peralatan';
  asetId: string;
  namaAset: string;
  tanggalMulai: string;
  tanggalSelesai: string;
  jamMulai: string;
  jamSelesai: string;
  tujuan: string;
  penumpang: number;
  keperluan: string;
}

function toMins(hhmm: string): number {
  const [h, m] = String(hhmm || '00:00').split(':').map(Number);
  return (h || 0) * 60 + (m || 0);
}

export const RekamAgendaView: React.FC = () => {
  const {
    snapshot,
    currentUser,
    performAction,
    notify,
    editingAgenda,
    setEditingAgenda,
    setActiveMenu,
    setPeminjamanPrefill,
  } = usePintu();
  const today = getTodayWib();
  const isAgendaScopedToUnit = isSekpim2AgendaScopedToUnit(currentUser);
  const scopedUnitId = isAgendaScopedToUnit ? String(currentUser?.unitId || '').trim() : '';
  const allowedUnitOptions = useMemo(() => {
    if (!isAgendaScopedToUnit) return snapshot.unitKerja;
    return snapshot.unitKerja.filter((u) => u.unitId === scopedUnitId);
  }, [isAgendaScopedToUnit, scopedUnitId, snapshot.unitKerja]);
  const isForeignEditBlocked =
    isAgendaScopedToUnit &&
    Boolean(editingAgenda) &&
    !isAgendaInUserUnit(editingAgenda, currentUser, snapshot.unitKerja);
  const defaultPimpinanId = isAgendaScopedToUnit
    ? scopedUnitId
    : editingAgenda?.pimpinanId || snapshot.unitKerja[0]?.unitId || 'UNIT-KANWIL';

  const [judul, setJudul] = useState(editingAgenda?.judul || '');
  const [isMultiDay, setIsMultiDay] = useState(false);
  const [tanggalMulai, setTanggalMulai] = useState(editingAgenda?.tanggal || today);
  const [tanggalSelesai, setTanggalSelesai] = useState(editingAgenda?.tanggal || today);
  const [jamMulai, setJamMulai] = useState(editingAgenda?.jamMulai || '09:00');
  const [jamSelesai, setJamSelesai] = useState(editingAgenda?.jamSelesai || '11:00');
  const [kategoriId, setKategoriId] = useState(editingAgenda?.kategoriId || snapshot.kategoriKegiatan[0]?.kategoriId || '');
  const [pimpinanId, setPimpinanId] = useState(defaultPimpinanId);
  const [ruanganId, setRuanganId] = useState(editingAgenda?.ruanganId || snapshot.ruangan[0]?.ruanganId || '');
  const [lokasiCustom, setLokasiCustom] = useState(editingAgenda?.lokasi || snapshot.ruangan[0]?.namaRuangan || '');
  const [linkMeeting, setLinkMeeting] = useState(editingAgenda?.linkMeeting || '');
  const [linkBahan, setLinkBahan] = useState(editingAgenda?.linkBahan || '');
  const [prioritas, setPrioritas] = useState<AgendaPrioritas>(editingAgenda?.prioritas || 'Sedang');
  const [catatanDisposisi, setCatatanDisposisi] = useState(editingAgenda?.catatanDisposisi || '');
  const [butuhMobil, setButuhMobil] = useState(editingAgenda?.butuhMobil || false);
  const [butuhPeralatan, setButuhPeralatan] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [currentStep, setCurrentStep] = useState(0);
  const [maxUnlockedStep, setMaxUnlockedStep] = useState(editingAgenda ? 2 : 0);

  // Pop-up Pengajuan Peminjaman Kendaraan / Peralatan saat checkbox dicentang
  const [loanModalOpen, setLoanModalOpen] = useState(false);
  const [loanDraft, setLoanDraft] = useState<LoanDraft | null>(null);
  const [loanJenisAset, setLoanJenisAset] = useState<'Kendaraan' | 'Peralatan'>('Kendaraan');
  const [loanAsetId, setLoanAsetId] = useState(snapshot.kendaraan[0]?.kendaraanId || '');
  const [loanTglMulai, setLoanTglMulai] = useState(editingAgenda?.tanggal || today);
  const [loanTglSelesai, setLoanTglSelesai] = useState(editingAgenda?.tanggal || today);
  const [loanJamMulai, setLoanJamMulai] = useState(editingAgenda?.jamMulai || '09:00');
  const [loanJamSelesai, setLoanJamSelesai] = useState(editingAgenda?.jamSelesai || '11:00');
  const [loanTujuan, setLoanTujuan] = useState('');
  const [loanPenumpang, setLoanPenumpang] = useState(3);
  const [loanKeperluan, setLoanKeperluan] = useState('');

  const selectedRoom = snapshot.ruangan.find((r) => r.ruanganId === ruanganId);
  const isFlexibleRoom = !ruanganId || isFlexibleExternalRoom(selectedRoom);
  const effectiveLokasi = lokasiCustom || selectedRoom?.namaRuangan || '';
  const isVirtual =
    Boolean(selectedRoom?.isVirtualDefault) ||
    /virtual|zoom|teams/i.test(effectiveLokasi);

  // Deteksi konflik real-time di frontend sebelum submit
  const liveConflict = useMemo(() => {
    if (toMins(jamSelesai) <= toMins(jamMulai)) {
      return 'Jam selesai harus lebih besar dari jam mulai.';
    }
    const endDate = isMultiDay ? tanggalSelesai : tanggalMulai;
    const start = new Date(`${tanggalMulai}T00:00:00Z`);
    const end = new Date(`${endDate}T00:00:00Z`);
    if (end < start) return 'Tanggal selesai tidak boleh sebelum tanggal mulai.';

    const diffDays = Math.round((end.getTime() - start.getTime()) / (86400 * 1000)) + 1;
    if (diffDays > 31) return 'Mode multi-hari maksimal 31 hari berturut-turut.';

    for (const ag of snapshot.agenda) {
      if (editingAgenda && ag.agendaId === editingAgenda.agendaId) continue;
      if (ag.status === 'Dibatalkan' || ag.status === 'Ditunda') continue;
      if (ag.tanggal < tanggalMulai || ag.tanggal > endDate) continue;
      const overlaps = toMins(jamMulai) < toMins(ag.jamSelesai) && toMins(ag.jamMulai) < toMins(jamSelesai);
      if (!overlaps) continue;

      if (ag.pimpinanId === pimpinanId) {
        return `Bentrok jadwal pimpinan pada ${ag.tanggal} (${ag.jamMulai}–${ag.jamSelesai}): "${ag.judul}"`;
      }
      const agVirt = ag.isVirtual || /virtual|zoom|teams/i.test(ag.lokasi);
      const agRoom = snapshot.ruangan.find((r) => r.ruanganId === ag.ruanganId);
      const agFlexible = !ag.ruanganId || isFlexibleExternalRoom(agRoom);
      if (!isVirtual && !agVirt && !isFlexibleRoom && !agFlexible && ag.ruanganId === ruanganId) {
        return `Bentrok ruang rapat "${ag.lokasi}" pada ${ag.tanggal} (${ag.jamMulai}–${ag.jamSelesai})`;
      }
    }
    return null;
  }, [snapshot.agenda, snapshot.ruangan, editingAgenda, tanggalMulai, tanggalSelesai, isMultiDay, jamMulai, jamSelesai, pimpinanId, ruanganId, isVirtual, isFlexibleRoom]);

  const scheduleConflict = useMemo(() => {
    if (toMins(jamSelesai) <= toMins(jamMulai)) {
      return 'Jam selesai harus lebih besar dari jam mulai.';
    }
    const endDate = isMultiDay ? tanggalSelesai : tanggalMulai;
    const start = new Date(`${tanggalMulai}T00:00:00Z`);
    const end = new Date(`${endDate}T00:00:00Z`);
    if (end < start) return 'Tanggal selesai tidak boleh sebelum tanggal mulai.';
    const diffDays = Math.round((end.getTime() - start.getTime()) / (86400 * 1000)) + 1;
    if (diffDays > 31) return 'Mode multi-hari maksimal 31 hari berturut-turut.';
    for (const ag of snapshot.agenda) {
      if (editingAgenda && ag.agendaId === editingAgenda.agendaId) continue;
      if (ag.status === 'Dibatalkan' || ag.status === 'Ditunda') continue;
      if (ag.tanggal < tanggalMulai || ag.tanggal > endDate) continue;
      const overlaps = toMins(jamMulai) < toMins(ag.jamSelesai) && toMins(ag.jamMulai) < toMins(jamSelesai);
      if (overlaps && ag.pimpinanId === pimpinanId) {
        return `Bentrok jadwal pimpinan pada ${ag.tanggal} (${ag.jamMulai}–${ag.jamSelesai}): "${ag.judul}"`;
      }
    }
    return null;
  }, [snapshot.agenda, editingAgenda, tanggalMulai, tanggalSelesai, isMultiDay, jamMulai, jamSelesai, pimpinanId]);

  const selectedPimpinanName =
    snapshot.unitKerja.find((u) => u.unitId === pimpinanId)?.namaPimpinan || 'Pimpinan Kanwil';

  const handleNextStep = () => {
    if (currentStep === 0) {
      if (!judul.trim()) {
        notify('error', 'Judul / Nama Kegiatan wajib diisi terlebih dahulu.');
        return;
      }
      if (!tanggalMulai || (isMultiDay && !tanggalSelesai) || !jamMulai || !jamSelesai) {
        notify('error', 'Tanggal dan jam kegiatan wajib diisi lengkap.');
        return;
      }
      if (scheduleConflict) {
        notify('error', scheduleConflict);
        return;
      }
      setCurrentStep(1);
      setMaxUnlockedStep((prev) => Math.max(prev, 1));
      return;
    }
    if (currentStep === 1) {
      if (!lokasiCustom.trim()) {
        notify('error', 'Pilih ruangan atau isi detail lokasi kegiatan terlebih dahulu.');
        return;
      }
      if (liveConflict) {
        notify('error', liveConflict);
        return;
      }
      setCurrentStep(2);
      setMaxUnlockedStep((prev) => Math.max(prev, 2));
    }
  };

  const findFirstAvailableAssetId = (
    jenis: 'Kendaraan' | 'Peralatan',
    range: { tanggalMulai: string; tanggalSelesai: string; jamMulai: string; jamSelesai: string },
  ): string => {
    if (jenis === 'Kendaraan') {
      const list = getVehicleAvailability(snapshot, range);
      return (
        list.find((v) => v.status === 'Tersedia')?.vehicle.kendaraanId ||
        list.find((v) => v.status !== 'Perawatan')?.vehicle.kendaraanId ||
        snapshot.kendaraan[0]?.kendaraanId ||
        ''
      );
    }
    const list = getEquipmentAvailability(snapshot, range);
    return (
      list.find((e) => e.status === 'Tersedia')?.equipment.alatId ||
      list.find((e) => e.status !== 'Perbaikan')?.equipment.alatId ||
      snapshot.peralatan[0]?.alatId ||
      ''
    );
  };

  const loanAssetOptions = useMemo(() => {
    if (loanJenisAset === 'Kendaraan') {
      return snapshot.kendaraan.map((k) => ({
        id: k.kendaraanId,
        label: `${k.merkJenis} (${k.nopol}) · Kap ${k.kapasitas} org · ${k.status}`,
        shortLabel: `${k.merkJenis} (${k.nopol})`,
      }));
    }
    return snapshot.peralatan.map((e) => ({
      id: e.alatId,
      label: `${e.namaAlat} (${e.kategori}) · ${e.status}`,
      shortLabel: `${e.namaAlat} (${e.kategori})`,
    }));
  }, [loanJenisAset, snapshot.kendaraan, snapshot.peralatan]);

  const checkLoanDraftConflict = (draft: {
    jenisAset: 'Kendaraan' | 'Peralatan';
    asetId: string;
    tanggalMulai: string;
    tanggalSelesai: string;
    jamMulai: string;
    jamSelesai: string;
  }): string | null => {
    if (!draft.asetId) {
      return `Pilih unit ${draft.jenisAset === 'Kendaraan' ? 'kendaraan dinas' : 'peralatan'} terlebih dahulu.`;
    }
    if (!draft.tanggalMulai || !draft.tanggalSelesai || !draft.jamMulai || !draft.jamSelesai) {
      return 'Tanggal dan jam peminjaman wajib diisi lengkap.';
    }
    if (toMins(draft.jamSelesai) <= toMins(draft.jamMulai)) {
      return 'Jam selesai peminjaman harus lebih besar dari jam mulai.';
    }
    if (draft.tanggalSelesai < draft.tanggalMulai) {
      return 'Tanggal selesai peminjaman tidak boleh sebelum tanggal mulai.';
    }
    if (draft.jenisAset === 'Kendaraan') {
      const veh = snapshot.kendaraan.find((k) => k.kendaraanId === draft.asetId);
      if (!veh) return 'Unit kendaraan yang dipilih tidak ditemukan.';
      if (veh.status === 'Perawatan') {
        return `${veh.merkJenis} (${veh.nopol}) sedang dalam status Perawatan dan tidak dapat dipilih.`;
      }
    } else {
      const eq = snapshot.peralatan.find((e) => e.alatId === draft.asetId);
      if (!eq) return 'Unit peralatan yang dipilih tidak ditemukan.';
      if (eq.kondisi === 'Perbaikan') {
        return `${eq.namaAlat} sedang dalam kondisi Perbaikan dan tidak dapat dipilih.`;
      }
      const sipConflict = (snapshot.sipLaptop || []).find((s) => {
        if (s.alatId !== draft.asetId || s.status !== 'Aktif') return false;
        const sipStart = s.tanggalMulai || '1900-01-01';
        const sipEnd = s.tanggalBerakhir || '9999-12-31';
        return draft.tanggalMulai <= sipEnd && draft.tanggalSelesai >= sipStart;
      });
      if (sipConflict) {
        return `${eq.namaAlat} sedang dipinjam melalui SIP Laptop aktif oleh ${sipConflict.namaPeminjam}${sipConflict.nomorSip ? ` (${sipConflict.nomorSip})` : ''}.`;
      }
    }
    const conflict = snapshot.peminjaman.find((ln) => {
      if (ln.jenisAset !== draft.jenisAset || ln.asetId !== draft.asetId) return false;
      if (['Ditolak', 'Dibatalkan', 'Selesai'].includes(ln.status)) return false;
      const dateOverlap = draft.tanggalMulai <= ln.tanggalSelesai && draft.tanggalSelesai >= ln.tanggalMulai;
      if (!dateOverlap) return false;
      return toMins(draft.jamMulai) < toMins(ln.jamSelesai) && toMins(ln.jamMulai) < toMins(draft.jamSelesai);
    });
    if (conflict) {
      return `Bentrok dengan peminjaman "${conflict.keperluan}" oleh ${conflict.namaPemohon} (${conflict.tanggalMulai} ${conflict.jamMulai}–${conflict.jamSelesai}).`;
    }
    return null;
  };

  const loanConflict = useMemo(() => {
    if (!loanModalOpen) return null;
    return checkLoanDraftConflict({
      jenisAset: loanJenisAset,
      asetId: loanAsetId,
      tanggalMulai: loanTglMulai,
      tanggalSelesai: loanTglSelesai,
      jamMulai: loanJamMulai,
      jamSelesai: loanJamSelesai,
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    loanModalOpen,
    loanJenisAset,
    loanAsetId,
    loanTglMulai,
    loanTglSelesai,
    loanJamMulai,
    loanJamSelesai,
    snapshot.kendaraan,
    snapshot.peralatan,
    snapshot.sipLaptop,
    snapshot.peminjaman,
  ]);

  const loanDraftMismatch = useMemo(() => {
    if (!loanDraft) return false;
    const endDate = isMultiDay ? tanggalSelesai : tanggalMulai;
    return (
      loanDraft.tanggalMulai !== tanggalMulai ||
      loanDraft.tanggalSelesai !== endDate ||
      loanDraft.jamMulai !== jamMulai ||
      loanDraft.jamSelesai !== jamSelesai
    );
  }, [loanDraft, tanggalMulai, tanggalSelesai, isMultiDay, jamMulai, jamSelesai]);

  const openLoanModalWithPrefill = () => {
    if (loanDraft) {
      setLoanJenisAset(loanDraft.jenisAset);
      setLoanAsetId(loanDraft.asetId);
      setLoanTglMulai(loanDraft.tanggalMulai);
      setLoanTglSelesai(loanDraft.tanggalSelesai);
      setLoanJamMulai(loanDraft.jamMulai);
      setLoanJamSelesai(loanDraft.jamSelesai);
      setLoanTujuan(loanDraft.tujuan);
      setLoanPenumpang(loanDraft.penumpang);
      setLoanKeperluan(loanDraft.keperluan);
    } else {
      const endDate = isMultiDay ? tanggalSelesai : tanggalMulai;
      const defaultId = findFirstAvailableAssetId('Kendaraan', {
        tanggalMulai,
        tanggalSelesai: endDate,
        jamMulai,
        jamSelesai,
      });
      setLoanJenisAset('Kendaraan');
      setLoanAsetId(defaultId);
      setLoanTglMulai(tanggalMulai);
      setLoanTglSelesai(endDate);
      setLoanJamMulai(jamMulai);
      setLoanJamSelesai(jamSelesai);
      setLoanTujuan(effectiveLokasi || '');
      setLoanPenumpang(3);
      setLoanKeperluan(judul ? `Alokasi Agenda: ${judul}` : '');
    }
    setLoanModalOpen(true);
  };

  const handleCloseLoanModal = () => {
    setLoanModalOpen(false);
    if (!loanDraft) {
      setButuhMobil(false);
    }
  };

  const handleSaveLoanDraft = (e: React.FormEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (loanConflict) {
      notify('error', loanConflict);
      return;
    }
    if (!loanAsetId) {
      notify('error', 'Pilih unit kendaraan atau peralatan terlebih dahulu.');
      return;
    }
    const chosen = loanAssetOptions.find((o) => o.id === loanAsetId);
    setLoanDraft({
      jenisAset: loanJenisAset,
      asetId: loanAsetId,
      namaAset: chosen?.shortLabel || loanAsetId,
      tanggalMulai: loanTglMulai,
      tanggalSelesai: loanTglSelesai,
      jamMulai: loanJamMulai,
      jamSelesai: loanJamSelesai,
      tujuan: loanTujuan.trim(),
      penumpang: Math.max(1, Number(loanPenumpang) || 1),
      keperluan: loanKeperluan.trim(),
    });
    setButuhMobil(true);
    setLoanModalOpen(false);
    notify('success', 'Data pengajuan peminjaman kendaraan/peralatan siap disimpan bersama agenda.');
  };

  const handleClose = () => {
    setEditingAgenda(null);
    setActiveMenu('dashboard');
  };

  const submitAgenda = async () => {
    if (submitting) return;
    if (!judul.trim()) {
      setCurrentStep(0);
      notify('error', 'Judul / Nama Kegiatan wajib diisi terlebih dahulu.');
      return;
    }
    if (!tanggalMulai || (isMultiDay && !tanggalSelesai) || !jamMulai || !jamSelesai) {
      setCurrentStep(0);
      notify('error', 'Tanggal dan jam kegiatan wajib diisi lengkap.');
      return;
    }
    if (!lokasiCustom.trim()) {
      setCurrentStep(1);
      notify('error', 'Pilih ruangan atau isi detail lokasi kegiatan terlebih dahulu.');
      return;
    }
    if (liveConflict) {
      notify('error', liveConflict);
      return;
    }
    if (butuhMobil && !editingAgenda) {
      if (!loanDraft) {
        openLoanModalWithPrefill();
        return;
      }
      const draftErr = checkLoanDraftConflict(loanDraft);
      if (draftErr) {
        notify('error', draftErr);
        openLoanModalWithPrefill();
        return;
      }
    }
    if (isAgendaScopedToUnit && (!scopedUnitId || allowedUnitOptions.length === 0)) {
      notify('error', 'Akun Sekretaris Pimpinan Tingkat 2 belum terhubung ke unit kerja yang valid.');
      return;
    }
    if (isForeignEditBlocked) {
      notify('error', 'Anda hanya dapat mengubah agenda bagian/bidang Anda sendiri.');
      return;
    }
    const effectivePimpinanId = isAgendaScopedToUnit ? scopedUnitId : pimpinanId;
    const unit = snapshot.unitKerja.find((u) => u.unitId === effectivePimpinanId);
    setSubmitting(true);
    try {
      await performAction('saveAgenda', {
        agendaId: editingAgenda?.agendaId,
        judul: judul.trim(),
        tanggal: tanggalMulai,
        tanggalMulai,
        tanggalSelesai: isMultiDay ? tanggalSelesai : tanggalMulai,
        jamMulai,
        jamSelesai,
        kategoriId,
        pimpinanId: effectivePimpinanId,
        namaPimpinan: unit?.namaPimpinan || 'Pimpinan Kanwil',
        unitId: unit?.unitId || effectivePimpinanId || 'UNIT-KANWIL',
        ruanganId,
        lokasi: effectiveLokasi.trim(),
        isVirtual,
        linkMeeting,
        linkBahan,
        prioritas,
        catatanDisposisi: catatanDisposisi.trim(),
        butuhMobil,
        loanDetails: butuhMobil ? loanDraft : undefined,
      });
      notify(
        'success',
        editingAgenda
          ? 'Agenda berhasil diperbarui.'
          : butuhMobil
            ? `Agenda & Alokasi ${loanDraft?.jenisAset === 'Peralatan' ? 'Peralatan' : 'Mobil Dinas'} berhasil direkam.`
            : 'Agenda berhasil direkam.',
      );
      setEditingAgenda(null);
      setActiveMenu('dashboard');
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Gagal menyimpan agenda.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (currentStep < 2) {
      handleNextStep();
      return;
    }
    await submitAgenda();
  };

  if (isForeignEditBlocked || (isAgendaScopedToUnit && allowedUnitOptions.length === 0)) {
    return (
      <div className="mx-auto max-w-2xl rounded-2xl border border-amber-200 bg-amber-50 p-6 text-sm text-amber-900 dark:border-amber-500/30 dark:bg-amber-950/30 dark:text-amber-200">
        <p className="font-semibold">Akses Perekaman Agenda Dibatasi</p>
        <p className="mt-1 text-xs leading-relaxed">
          {isForeignEditBlocked
            ? 'Role Sekretaris Pimpinan Tingkat 2 hanya dapat mengubah agenda milik bagian/bidangnya sendiri.'
            : 'Akun Anda belum terhubung ke unit kerja yang valid. Hubungi Admin untuk menetapkan unit kerja.'}
        </p>
        <button
          type="button"
          onClick={handleClose}
          className="mt-4 inline-flex min-h-[40px] items-center rounded-xl border border-amber-300 bg-white px-4 text-xs font-semibold text-amber-900 hover:bg-amber-100 dark:border-amber-500/40 dark:bg-[#0C1E3A] dark:text-amber-200"
        >
          Kembali ke Beranda
        </button>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-3xl rounded-2xl border border-[#E5EAF1] bg-white p-4 sm:p-6 dark:border-[#1E3557] dark:bg-[#0C1E3A]">
      <div className="flex items-start justify-between gap-4">
        <div className="min-w-0">
          <h1 className="font-display text-lg font-bold text-slate-900 sm:text-xl dark:text-white">
            {editingAgenda ? 'Ubah Agenda Pimpinan' : 'Rekam Agenda Pimpinan'}
          </h1>
          <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
            Validasi anti-bentrok otomatis pimpinan, ruangan, multi-hari s.d. 31 hari &amp; mobil dinas
          </p>
        </div>
        <button
          type="button"
          onClick={handleClose}
          aria-label="Tutup form rekam agenda"
          className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-[#E5EAF1] text-slate-500 hover:bg-slate-100 dark:border-[#1E3557] dark:text-slate-300 dark:hover:bg-slate-800"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      <div className="mt-4 border-b border-[#E5EAF1] pb-4 dark:border-[#1E3557]">
        <FormStepper
          steps={AGENDA_STEPS}
          currentStep={currentStep}
          onStepChange={(next) => setCurrentStep(next)}
          allowJump={Boolean(editingAgenda)}
          maxUnlockedStep={maxUnlockedStep}
        />
      </div>

      <form onSubmit={handleSubmit} className="mt-5 space-y-4">
        {/* STEP 1: INFO & JADWAL */}
        {currentStep === 0 && (
          <div className="space-y-4">
            {scheduleConflict ? (
              <div className="flex items-start gap-2.5 rounded-xl border border-rose-200 bg-rose-50 p-3.5 text-xs text-rose-800 dark:border-rose-800 dark:bg-rose-950/60 dark:text-rose-200">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                <span>{scheduleConflict}</span>
              </div>
            ) : (
              <div className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-xs text-emerald-800 dark:border-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-200">
                <CheckCircle2 className="h-4 w-4 shrink-0" />
                <span>Jadwal pimpinan bebas bentrok dan siap dilanjutkan.</span>
              </div>
            )}

            <div>
              <label className={FORM_LABEL_CLASS}>
                Judul / Nama Kegiatan <span className="text-rose-500">*</span>
              </label>
              <input
                type="text"
                required
                value={judul}
                onChange={(e) => setJudul(e.target.value)}
                placeholder="Contoh: Rapat Koordinasi Evaluasi Penyaluran DAK Fisik"
                className={FORM_INPUT_CLASS}
              />
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label className={FORM_LABEL_CLASS}>
                  Pejabat Pimpinan <span className="text-rose-500">*</span>
                </label>
                <select
                  value={isAgendaScopedToUnit ? scopedUnitId : pimpinanId}
                  onChange={(e) => setPimpinanId(e.target.value)}
                  disabled={isAgendaScopedToUnit}
                  className={`${FORM_SELECT_CLASS} ${isAgendaScopedToUnit ? 'cursor-not-allowed opacity-80' : ''}`}
                >
                  {allowedUnitOptions.map((u) => (
                    <option key={u.unitId} value={u.unitId}>
                      {u.namaPimpinan} ({u.kodeUnit})
                    </option>
                  ))}
                </select>
                {isAgendaScopedToUnit && (
                  <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
                    Terkunci ke bagian/bidang Anda sendiri.
                  </p>
                )}
              </div>
              <div>
                <label className={FORM_LABEL_CLASS}>Kategori Kegiatan</label>
                <select
                  value={kategoriId}
                  onChange={(e) => setKategoriId(e.target.value)}
                  className={FORM_SELECT_CLASS}
                >
                  {snapshot.kategoriKegiatan.length === 0 && (
                    <option value="">Umum (Belum ada master kategori)</option>
                  )}
                  {snapshot.kategoriKegiatan.map((k) => (
                    <option key={k.kategoriId} value={k.kategoriId}>
                      {k.namaKategori}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {!editingAgenda && (
              <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-medium text-slate-700 dark:text-slate-300">
                <input
                  type="checkbox"
                  checked={isMultiDay}
                  onChange={(e) => {
                    setIsMultiDay(e.target.checked);
                    if (!e.target.checked) setTanggalSelesai(tanggalMulai);
                  }}
                  className="h-4 w-4 rounded border-slate-300 accent-pintu-primary"
                />
                Aktifkan Mode Multi-Hari (maksimal 31 hari berturut-turut)
              </label>
            )}

            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 sm:gap-4">
              <div className={isMultiDay ? '' : 'col-span-2 sm:col-span-2'}>
                <label className={FORM_LABEL_CLASS}>
                  {isMultiDay ? 'Tanggal Mulai' : 'Tanggal Kegiatan'}{' '}
                  <span className="text-rose-500">*</span>
                </label>
                <input
                  type="date"
                  required
                  value={tanggalMulai}
                  onChange={(e) => {
                    setTanggalMulai(e.target.value);
                    if (!isMultiDay || tanggalSelesai < e.target.value) {
                      setTanggalSelesai(e.target.value);
                    }
                  }}
                  className={`font-mono-tabular ${FORM_INPUT_CLASS}`}
                />
              </div>
              {isMultiDay && (
                <div>
                  <label className={FORM_LABEL_CLASS}>
                    Tanggal Selesai <span className="text-rose-500">*</span>
                  </label>
                  <input
                    type="date"
                    required
                    min={tanggalMulai}
                    value={tanggalSelesai}
                    onChange={(e) => setTanggalSelesai(e.target.value)}
                    className={`font-mono-tabular ${FORM_INPUT_CLASS}`}
                  />
                </div>
              )}
              <div>
                <label className={FORM_LABEL_CLASS}>
                  Jam Mulai <span className="text-rose-500">*</span>
                </label>
                <input
                  type="time"
                  required
                  value={jamMulai}
                  onChange={(e) => setJamMulai(e.target.value)}
                  className={`font-mono-tabular ${FORM_INPUT_CLASS}`}
                />
              </div>
              <div>
                <label className={FORM_LABEL_CLASS}>
                  Jam Selesai <span className="text-rose-500">*</span>
                </label>
                <input
                  type="time"
                  required
                  value={jamSelesai}
                  onChange={(e) => setJamSelesai(e.target.value)}
                  className={`font-mono-tabular ${FORM_INPUT_CLASS}`}
                />
              </div>
            </div>
          </div>
        )}

        {/* STEP 2: LOKASI & TAUTAN */}
        {currentStep === 1 && (
          <div className="space-y-4">
            {liveConflict ? (
              <div className="flex items-start gap-2.5 rounded-xl border border-rose-200 bg-rose-50 p-3.5 text-xs text-rose-800 dark:border-rose-800 dark:bg-rose-950/60 dark:text-rose-200">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                <span>{liveConflict}</span>
              </div>
            ) : (
              <div className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-xs text-emerald-800 dark:border-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-200">
                <CheckCircle2 className="h-4 w-4 shrink-0" />
                <span>Slot pimpinan &amp; ruangan bebas bentrok.</span>
              </div>
            )}

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label className={FORM_LABEL_CLASS}>Ruangan / Mode Pertemuan</label>
                <select
                  value={ruanganId}
                  onChange={(e) => {
                    const nextId = e.target.value;
                    setRuanganId(nextId);
                    const r = snapshot.ruangan.find((x) => x.ruanganId === nextId);
                    if (r) setLokasiCustom(r.namaRuangan);
                  }}
                  className={FORM_SELECT_CLASS}
                >
                  {snapshot.ruangan.length === 0 && (
                    <option value="">Lokasi Manual (Tambah master di Pengaturan)</option>
                  )}
                  {snapshot.ruangan.map((r) => (
                    <option key={r.ruanganId} value={r.ruanganId}>
                      {r.namaRuangan} ({r.kapasitas} org)
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className={FORM_LABEL_CLASS}>
                  Detail Lokasi / Alamat Luar Kantor <span className="text-rose-500">*</span>
                </label>
                <input
                  type="text"
                  required
                  value={lokasiCustom}
                  onChange={(e) => setLokasiCustom(e.target.value)}
                  placeholder="Contoh: Ruang Rapat Kepala Kanwil / Zoom / KPPN Metro"
                  className={FORM_INPUT_CLASS}
                />
              </div>
            </div>

            <FormRoomAvailabilityPanel
              tanggalMulai={tanggalMulai}
              tanggalSelesai={isMultiDay ? tanggalSelesai : tanggalMulai}
              jamMulai={jamMulai}
              jamSelesai={jamSelesai}
              selectedRuanganId={ruanganId}
              excludeAgendaId={editingAgenda?.agendaId}
              onSelectRoom={(nextId, namaRuangan) => {
                setRuanganId(nextId);
                setLokasiCustom(namaRuangan);
              }}
            />

            <div>
              <span className={FORM_LABEL_CLASS}>Prioritas Kegiatan</span>
              <SegmentedChoice<AgendaPrioritas>
                ariaLabel="Prioritas Kegiatan"
                value={prioritas}
                onChange={setPrioritas}
                options={[
                  {
                    value: 'Tinggi',
                    label: 'Tinggi',
                    hint: 'Wajib Pimpinan 1',
                    dotClass: 'bg-rose-500',
                    activeClass:
                      'border-rose-600 bg-rose-600 text-white shadow-xs dark:border-rose-500 dark:bg-rose-500',
                  },
                  {
                    value: 'Sedang',
                    label: 'Sedang',
                    hint: 'Dapat Diwakilkan',
                    dotClass: 'bg-amber-500',
                  },
                  {
                    value: 'Rendah',
                    label: 'Rendah',
                    hint: 'Internal',
                    dotClass: 'bg-slate-400',
                  },
                ]}
              />
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label className={FORM_LABEL_CLASS}>Tautan Virtual Meeting (Opsional)</label>
                <input
                  type="url"
                  value={linkMeeting}
                  onChange={(e) => setLinkMeeting(e.target.value)}
                  placeholder="https://zoom.us/..."
                  className={FORM_INPUT_CLASS}
                />
              </div>
              <div>
                <label className={FORM_LABEL_CLASS}>Tautan Bahan Rapat (Opsional)</label>
                <input
                  type="url"
                  value={linkBahan}
                  onChange={(e) => setLinkBahan(e.target.value)}
                  placeholder="https://drive.google.com/..."
                  className={FORM_INPUT_CLASS}
                />
              </div>
            </div>
          </div>
        )}

        {/* STEP 3: FASILITAS & CATATAN */}
        {currentStep === 2 && (
          <div className="space-y-4">
            {/* Compact summary review before saving */}
            <div className="rounded-xl border border-[#E5EAF1] bg-[#F8FAFC] p-3.5 text-xs dark:border-[#243B61] dark:bg-[#0A162B]">
              <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                Ringkasan Agenda
              </p>
              <p className="mt-0.5 text-sm font-semibold text-slate-900 dark:text-white">
                {judul || '(Tanpa judul)'}
              </p>
              <p className="mt-1 text-slate-600 dark:text-slate-300">
                {selectedPimpinanName} ·{' '}
                <span className="font-mono-tabular">
                  {formatTanggalIndo(tanggalMulai)}
                  {isMultiDay && tanggalSelesai !== tanggalMulai
                    ? ` – ${formatTanggalIndo(tanggalSelesai)}`
                    : ''}{' '}
                  ({jamMulai}–{jamSelesai})
                </span>
              </p>
              <p className="mt-0.5 text-slate-600 dark:text-slate-300">
                Lokasi: <strong className="text-slate-800 dark:text-slate-100">{effectiveLokasi || '-'}</strong> · Prioritas {prioritas}
              </p>
            </div>

            <div>
              <label htmlFor="agenda-catatan-disposisi" className={FORM_LABEL_CLASS}>
                Catatan / Disposisi Arahan Pimpinan (Opsional)
              </label>
              <textarea
                id="agenda-catatan-disposisi"
                rows={3}
                value={catatanDisposisi}
                onChange={(e) => setCatatanDisposisi(e.target.value)}
                placeholder="Contoh: Mohon menyiapkan bahan paparan realisasi APBN dan dikoordinasikan bersama unit terkait..."
                className={FORM_TEXTAREA_CLASS}
              />
              <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
                Catatan tambahan ini hanya ditampilkan untuk pengguna internal.
              </p>
            </div>

            {!editingAgenda && (
              <div className="space-y-2.5 rounded-xl border border-[#E5EAF1] bg-[#F3F5F9] p-3.5 dark:border-[#1E3557] dark:bg-[#091830]">
                <label className="flex cursor-pointer items-center gap-2.5 text-xs font-medium text-slate-800 dark:text-slate-200">
                  <input
                    type="checkbox"
                    checked={butuhMobil}
                    onChange={(e) => {
                      const checked = e.target.checked;
                      if (checked) {
                        setButuhMobil(true);
                        openLoanModalWithPrefill();
                      } else {
                        setButuhMobil(false);
                        setLoanDraft(null);
                      }
                    }}
                    className="h-4 w-4 rounded border-slate-300 accent-pintu-primary"
                  />
                  <Car className="h-4 w-4 shrink-0 text-pintu-ink dark:text-pintu-accent-dark" />
                  <span>
                    Alokasi Mobil Dinas Terintegrasi (otomatis cek armada tersedia &amp; disetujui)
                  </span>
                </label>

                {butuhMobil && loanDraft && (
                  <div className="space-y-2 rounded-lg bg-white px-3 py-2 text-xs dark:bg-[#0C1E3A]">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="min-w-0">
                        <p className="font-semibold text-pintu-ink dark:text-pintu-accent-dark">
                          {loanDraft.jenisAset}: {loanDraft.namaAset}
                        </p>
                        <p className="text-[11px] text-slate-500 dark:text-slate-400">
                          {loanDraft.tanggalMulai}
                          {loanDraft.tanggalSelesai !== loanDraft.tanggalMulai
                            ? ` s.d. ${loanDraft.tanggalSelesai}`
                            : ''}{' '}
                          · {loanDraft.jamMulai}–{loanDraft.jamSelesai} · Tujuan: {loanDraft.tujuan}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={openLoanModalWithPrefill}
                        className="inline-flex shrink-0 items-center gap-1 rounded-md border border-[#E5EAF1] px-2.5 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-50 dark:border-[#1E3557] dark:text-slate-200 dark:hover:bg-slate-800"
                      >
                        <Edit3 className="h-3 w-3" />
                        Ubah Pengajuan
                      </button>
                    </div>
                    {loanDraftMismatch && (
                      <p className="rounded-md border border-amber-200 bg-amber-50 px-2.5 py-1.5 text-[11px] text-amber-800 dark:border-amber-800/60 dark:bg-amber-950/40 dark:text-amber-200">
                        Jadwal peminjaman berbeda dengan jadwal agenda saat ini. Klik <strong>Ubah Pengajuan</strong> bila ingin menyesuaikan.
                      </p>
                    )}
                  </div>
                )}

                <label className="flex cursor-pointer items-center gap-2.5 border-t border-[#E5EAF1] pt-2.5 text-xs font-medium text-slate-800 dark:border-[#1E3557] dark:text-slate-200">
                  <input
                    type="checkbox"
                    checked={butuhPeralatan}
                    onChange={(e) => {
                      const checked = e.target.checked;
                      setButuhPeralatan(checked);
                      if (checked) {
                        setPeminjamanPrefill({
                          jenisAset: 'Peralatan',
                          tanggalMulai,
                          tanggalSelesai: isMultiDay ? tanggalSelesai : tanggalMulai,
                          jamMulai,
                          jamSelesai,
                          tujuan: effectiveLokasi || '',
                          keperluan: judul.trim() ? `Kebutuhan Peralatan Agenda: ${judul.trim()}` : '',
                          openForm: true,
                        });
                        setActiveMenu('peminjaman');
                      }
                    }}
                    className="h-4 w-4 rounded border-slate-300 accent-pintu-primary"
                  />
                  <Laptop className="h-4 w-4 shrink-0 text-pintu-ink dark:text-pintu-accent-dark" />
                  <span>
                    Kebutuhan Peralatan (cek peralatan tersedia &amp; alihkan ke formulir peminjaman)
                  </span>
                </label>
              </div>
            )}
          </div>
        )}

        {/* Sticky action bar so Batal / Kembali / Lanjut / Simpan are always visible */}
        <div className="sticky bottom-[calc(4.1rem+env(safe-area-inset-bottom))] z-10 -mx-4 flex flex-wrap items-center justify-between gap-2 rounded-b-2xl border-t border-[#E5EAF1] bg-white/95 px-4 py-3 backdrop-blur-sm sm:-mx-6 sm:px-6 lg:bottom-0 dark:border-[#1E3557] dark:bg-[#0C1E3A]/95">
          <div className="flex items-center gap-2">
            {currentStep > 0 ? (
              <button
                type="button"
                onClick={() => setCurrentStep((prev) => Math.max(0, prev - 1))}
                className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl border border-[#E5EAF1] bg-white px-3.5 text-xs font-semibold text-slate-700 transition hover:bg-slate-50 sm:min-h-[38px] dark:border-[#243B61] dark:bg-[#0A162B] dark:text-slate-200 dark:hover:bg-[#132645]"
              >
                <ArrowLeft className="h-3.5 w-3.5" />
                Kembali
              </button>
            ) : (
              <button
                type="button"
                onClick={handleClose}
                className="min-h-[42px] rounded-xl border border-[#E5EAF1] bg-white px-4 text-xs font-semibold text-slate-700 transition hover:bg-slate-50 sm:min-h-[38px] dark:border-[#243B61] dark:bg-[#0A162B] dark:text-slate-200 dark:hover:bg-[#132645]"
              >
                Batal
              </button>
            )}
          </div>

          <div className="flex items-center gap-2">
            {editingAgenda && currentStep < 2 && (
              <button
                key="btn-quick-save-edit"
                type="button"
                onClick={() => void submitAgenda()}
                disabled={submitting || Boolean(liveConflict)}
                className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl border border-pintu-primary/30 bg-pintu-primary/8 px-3.5 text-xs font-semibold text-pintu-ink transition hover:bg-pintu-primary/15 disabled:opacity-50 sm:min-h-[38px] dark:border-pintu-accent/40 dark:bg-pintu-accent/15 dark:text-pintu-accent-dark"
              >
                {submitting ? 'Menyimpan...' : 'Simpan'}
              </button>
            )}

            {currentStep < 2 ? (
              <button
                key="btn-next-step"
                type="button"
                onClick={handleNextStep}
                className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl bg-pintu-primary px-5 text-xs font-semibold text-pintu-on-primary transition hover:bg-pintu-secondary sm:min-h-[38px]"
              >
                <span>{currentStep === 0 ? 'Lanjut Lokasi' : 'Lanjut Fasilitas'}</span>
                <ArrowRight className="h-3.5 w-3.5" />
              </button>
            ) : (
              <button
                key="btn-submit-agenda"
                type="submit"
                disabled={submitting || Boolean(liveConflict)}
                className="inline-flex min-h-[42px] items-center gap-2 rounded-xl bg-pintu-primary px-5 text-xs font-semibold text-pintu-on-primary transition hover:bg-pintu-secondary disabled:opacity-50 sm:min-h-[38px]"
              >
                <CalendarPlus className="h-4 w-4 text-pintu-accent" />
                {submitting
                  ? 'Menyimpan...'
                  : editingAgenda
                    ? 'Simpan Perubahan'
                    : 'Simpan Agenda'}
              </button>
            )}
          </div>
        </div>
      </form>

      {/* Pop-up Form Pengajuan Peminjaman Kendaraan / Peralatan */}
      <ModalShell
        open={loanModalOpen}
        onClose={handleCloseLoanModal}
        title="Pengajuan Peminjaman Kendaraan / Peralatan"
        subtitle="Terintegrasi langsung dengan agenda pimpinan yang sedang direkam"
        maxWidthClass="max-w-xl"
      >
        <form onSubmit={handleSaveLoanDraft} className="space-y-4">
          {loanConflict && (
            <div className="flex items-start gap-2 rounded-lg border border-rose-200 bg-rose-50 p-3 text-xs text-rose-800 dark:border-rose-800 dark:bg-rose-950/60 dark:text-rose-200">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{loanConflict}</span>
            </div>
          )}

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                Jenis Fasilitas
              </label>
              <select
                value={loanJenisAset}
                onChange={(e) => {
                  const j = e.target.value as 'Kendaraan' | 'Peralatan';
                  setLoanJenisAset(j);
                  setLoanAsetId(
                    findFirstAvailableAssetId(j, {
                      tanggalMulai: loanTglMulai,
                      tanggalSelesai: loanTglSelesai,
                      jamMulai: loanJamMulai,
                      jamSelesai: loanJamSelesai,
                    }),
                  );
                }}
                className="w-full rounded-lg border border-[#E5EAF1] bg-white px-3 py-2 text-sm text-slate-900 dark:border-[#1E3557] dark:bg-[#091830] dark:text-white"
              >
                <option value="Kendaraan">Kendaraan Dinas</option>
                <option value="Peralatan">Peralatan Elektronik (Laptop/Kamera/Proyektor)</option>
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                Pilih Unit
              </label>
              <select
                value={loanAsetId}
                onChange={(e) => setLoanAsetId(e.target.value)}
                className="w-full rounded-lg border border-[#E5EAF1] bg-white px-3 py-2 text-sm text-slate-900 dark:border-[#1E3557] dark:bg-[#091830] dark:text-white"
              >
                {loanAssetOptions.map((o) => (
                  <option key={o.id} value={o.id}>
                    {o.label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">Tgl Mulai</label>
              <input
                type="date"
                required
                value={loanTglMulai}
                onChange={(e) => {
                  setLoanTglMulai(e.target.value);
                  if (loanTglSelesai < e.target.value) setLoanTglSelesai(e.target.value);
                }}
                className="font-mono-tabular w-full rounded-lg border border-[#E5EAF1] bg-white px-2.5 py-2 text-xs text-slate-900 dark:border-[#1E3557] dark:bg-[#091830] dark:text-white"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">Tgl Selesai</label>
              <input
                type="date"
                required
                min={loanTglMulai}
                value={loanTglSelesai}
                onChange={(e) => setLoanTglSelesai(e.target.value)}
                className="font-mono-tabular w-full rounded-lg border border-[#E5EAF1] bg-white px-2.5 py-2 text-xs text-slate-900 dark:border-[#1E3557] dark:bg-[#091830] dark:text-white"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">Jam Mulai</label>
              <input
                type="time"
                required
                value={loanJamMulai}
                onChange={(e) => setLoanJamMulai(e.target.value)}
                className="font-mono-tabular w-full rounded-lg border border-[#E5EAF1] bg-white px-2.5 py-2 text-xs text-slate-900 dark:border-[#1E3557] dark:bg-[#091830] dark:text-white"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">Jam Selesai</label>
              <input
                type="time"
                required
                value={loanJamSelesai}
                onChange={(e) => setLoanJamSelesai(e.target.value)}
                className="font-mono-tabular w-full rounded-lg border border-[#E5EAF1] bg-white px-2.5 py-2 text-xs text-slate-900 dark:border-[#1E3557] dark:bg-[#091830] dark:text-white"
              />
            </div>
          </div>

          <FormAssetAvailabilityStrip
            jenisAset={loanJenisAset}
            selectedAsetId={loanAsetId}
            tanggalMulai={loanTglMulai}
            tanggalSelesai={loanTglSelesai}
            jamMulai={loanJamMulai}
            jamSelesai={loanJamSelesai}
            onSelectAsetId={(id) => setLoanAsetId(id)}
          />

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div className="sm:col-span-2">
              <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                Tujuan / Lokasi Penggunaan
              </label>
              <input
                type="text"
                required
                value={loanTujuan}
                onChange={(e) => setLoanTujuan(e.target.value)}
                placeholder="Contoh: KPPN Metro / Kantor Gubernur Lampung"
                className="w-full rounded-lg border border-[#E5EAF1] bg-white px-3 py-2 text-sm text-slate-900 dark:border-[#1E3557] dark:bg-[#091830] dark:text-white"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                Jml Penumpang/Pengguna
              </label>
              <input
                type="number"
                min={1}
                max={20}
                value={loanPenumpang}
                onChange={(e) => setLoanPenumpang(Math.max(1, Number(e.target.value) || 1))}
                className="font-mono-tabular w-full rounded-lg border border-[#E5EAF1] bg-white px-3 py-2 text-sm text-slate-900 dark:border-[#1E3557] dark:bg-[#091830] dark:text-white"
              />
            </div>
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
              Keperluan Dinas
            </label>
            <input
              type="text"
              required
              value={loanKeperluan}
              onChange={(e) => setLoanKeperluan(e.target.value)}
              placeholder="Contoh: Kunjungan Kerja & Rakor Pelaksanaan Anggaran"
              className="w-full rounded-lg border border-[#E5EAF1] bg-white px-3 py-2 text-sm text-slate-900 dark:border-[#1E3557] dark:bg-[#091830] dark:text-white"
            />
          </div>

          <div className="flex justify-end gap-2.5 border-t border-[#E5EAF1] pt-4 dark:border-[#1E3557]">
            <button
              type="button"
              onClick={handleCloseLoanModal}
              className="rounded-lg border border-[#E5EAF1] px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-[#1E3557] dark:text-slate-200 dark:hover:bg-slate-800"
            >
              Batal
            </button>
            <button
              type="submit"
              disabled={Boolean(loanConflict)}
              className="rounded-lg bg-pintu-primary px-5 py-2 text-xs font-semibold text-pintu-on-primary hover:bg-pintu-secondary disabled:opacity-50"
            >
              Simpan Pengajuan Peminjaman
            </button>
          </div>
        </form>
      </ModalShell>
    </div>
  );
};

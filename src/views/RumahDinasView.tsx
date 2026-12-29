import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Building2,
  CheckCircle2,
  ClipboardPlus,
  Download,
  Eye,
  FileText,
  Home,
  Pencil,
  Plus,
  RotateCcw,
  Search,
  Trash2,
  Upload,
  Users,
} from 'lucide-react';
import { ModalShell, PaginationControls, StatusLabel } from '../components/CommonUI';
import {
  FORM_INPUT_CLASS,
  FORM_LABEL_CLASS,
  FORM_SELECT_CLASS,
  FormStepper,
  type FormStepItem,
} from '../components/FormStepper';
import { PegawaiSelectField } from '../components/PegawaiSelectField';
import { usePintu } from '../context/PintuContext';
import { useFormDraft } from '../hooks/useFormDraft';
import { callPintuApi } from '../services/pintuApi';
import type { HunianRumdin } from '../types/pintu';
import {
  addDaysIso,
  formatTanggalIndo,
  getApproverActionLabel,
  getTodayWib,
  paginateList,
  resolveApproverName,
} from '../utils/formatters';
import { canApproveTransactions, hasRole } from '../utils/rbac';

const RUMDIN_REQUEST_STEPS: FormStepItem[] = [
  { id: 'unit', label: 'Unit & Jadwal Huni', shortLabel: 'Unit & Jadwal' },
  { id: 'reason', label: 'Keperluan & Konfirmasi', shortLabel: 'Keperluan' },
];

const MAX_SIP_FILE_BYTES = 3 * 1024 * 1024;

export const RumahDinasView: React.FC = () => {
  const { snapshot, currentUser, token, performAction, notify, setActiveMenu } = usePintu();
  const today = getTodayWib();

  const [page, setPage] = useState(1);
  const [rumdinPage, setRumdinPage] = useState(1);
  const [rumdinSearch, setRumdinSearch] = useState('');
  const [filterKondisi, setFilterKondisi] = useState<
    'ALL' | 'Baik/Layak Huni' | 'Rusak Ringan' | 'Rusak Berat' | 'Renovasi'
  >('ALL');
  const [filterPenghunian, setFilterPenghunian] = useState<'ALL' | 'Dihuni' | 'Kosong'>('ALL');

  // Form Permohonan Penghunian (Pegawai)
  const [formOpen, setFormOpen] = useState(false);
  const [formStep, setFormStep] = useState(0);
  const [maxStep, setMaxStep] = useState(0);
  const [rumdinId, setRumdinId] = useState(snapshot.rumahDinas[3]?.rumdinId || snapshot.rumahDinas[0]?.rumdinId || '');
  const [tanggalMasuk, setTanggalMasuk] = useState(today);
  const [tanggalKeluar, setTanggalKeluar] = useState(addDaysIso(today, 365));
  const [keperluan, setKeperluan] = useState('');

  const rumdinDraft = useFormDraft<{
    rumdinId: string;
    tanggalMasuk: string;
    tanggalKeluar: string;
    keperluan: string;
  }>({
    formKey: 'permohonan-rumdin',
    userId: currentUser?.userId,
    enabled: formOpen,
    value: { rumdinId, tanggalMasuk, tanggalKeluar, keperluan },
    hasContent: (val) => Boolean(val.keperluan.trim()),
    onRestore: (draft) => {
      if (draft.rumdinId) setRumdinId(draft.rumdinId);
      if (draft.tanggalMasuk) setTanggalMasuk(draft.tanggalMasuk);
      if (draft.tanggalKeluar) setTanggalKeluar(draft.tanggalKeluar);
      if (typeof draft.keperluan === 'string') setKeperluan(draft.keperluan);
    },
  });

  // Form Rekam / Ubah Riwayat & Permohonan Penghunian Rumah Dinas (Khusus Pelaksana TURT & Admin)
  const [historyFormOpen, setHistoryFormOpen] = useState(false);
  const [editingHunian, setEditingHunian] = useState<HunianRumdin | null>(null);
  const [histRumdinId, setHistRumdinId] = useState(snapshot.rumahDinas[0]?.rumdinId || '');
  const [histStatus, setHistStatus] = useState<HunianRumdin['status']>('Aktif');
  const [histSumberPenghuni, setHistSumberPenghuni] = useState<'pegawai' | 'eksternal'>('pegawai');
  const [histPegawaiId, setHistPegawaiId] = useState(snapshot.dataPegawai?.[0]?.pegawaiId || '');
  const [histNamaEksternal, setHistNamaEksternal] = useState('');
  const [histNipEksternal, setHistNipEksternal] = useState('');
  const [histInstansiEksternal, setHistInstansiEksternal] = useState('');
  const [histNomorSip, setHistNomorSip] = useState('');
  const [histSipMulai, setHistSipMulai] = useState(today);
  const [histSipSampai, setHistSipSampai] = useState(addDaysIso(today, 365));
  const [histKeterangan, setHistKeterangan] = useState('');
  const [histNamaDokumenSip, setHistNamaDokumenSip] = useState('');
  const [histDocDataUrlSip, setHistDocDataUrlSip] = useState('');
  const [histRemoveSipDoc, setHistRemoveSipDoc] = useState(false);

  // Konfirmasi Hapus Data Permohonan / Riwayat Penghunian
  const [deleteTargetHunian, setDeleteTargetHunian] = useState<HunianRumdin | null>(null);
  const [deletingHunian, setDeletingHunian] = useState(false);

  // Preview / Unduh Dokumen SIP
  const [sipPreview, setSipPreview] = useState<{ fileName: string; dataUrl: string; title: string } | null>(null);
  const [loadingSipId, setLoadingSipId] = useState<string | null>(null);

  const [submitting, setSubmitting] = useState(false);

  const canApprove = canApproveTransactions(currentUser);
  const canTurt = hasRole(currentUser, 'Pelaksana TURT', 'Admin');
  const canRequest = hasRole(
    currentUser,
    'Admin',
    'Pegawai',
    'Pimpinan Tingkat 1',
    'Pimpinan Tingkat 2',
    'Pelaksana TURT',
    'Sekretaris Pimpinan Tingkat 1',
    'Sekretaris Pimpinan Tingkat 2',
  );

  const sortedPegawai = useMemo(() => {
    return [...(snapshot.dataPegawai || [])].sort((a, b) => a.nama.localeCompare(b.nama, 'id'));
  }, [snapshot.dataPegawai]);

  useEffect(() => {
    if (!histRumdinId && snapshot.rumahDinas.length > 0) {
      setHistRumdinId(snapshot.rumahDinas[0].rumdinId);
    }
  }, [snapshot.rumahDinas, histRumdinId]);

  useEffect(() => {
    if (sortedPegawai.length === 0) {
      setHistPegawaiId('');
      return;
    }
    if (!sortedPegawai.some((p) => p.pegawaiId === histPegawaiId)) {
      setHistPegawaiId(sortedPegawai[0].pegawaiId);
    }
  }, [sortedPegawai, histPegawaiId]);

  const activeOccupantByRumdinId = useMemo(() => {
    const map = new Map<string, HunianRumdin>();
    for (const h of snapshot.hunianRumdin) {
      if (h.status === 'Aktif' && !map.has(h.rumdinId)) {
        map.set(h.rumdinId, h);
      }
    }
    return map;
  }, [snapshot.hunianRumdin]);

  const rumdinStats = useMemo(() => {
    let dihuni = 0;
    let hasRenovasi = false;
    for (const rd of snapshot.rumahDinas) {
      if (activeOccupantByRumdinId.has(rd.rumdinId)) dihuni++;
      if (rd.statusKondisi === 'Renovasi') hasRenovasi = true;
    }
    const total = snapshot.rumahDinas.length;
    return {
      total,
      dihuni,
      kosong: Math.max(0, total - dihuni),
      hasRenovasi,
    };
  }, [snapshot.rumahDinas, activeOccupantByRumdinId]);

  const filteredRumahDinas = useMemo(() => {
    const q = rumdinSearch.trim().toLowerCase();
    return snapshot.rumahDinas.filter((rd) => {
      if (filterKondisi !== 'ALL') {
        if (filterKondisi === 'Baik/Layak Huni') {
          if (rd.statusKondisi !== 'Baik/Layak Huni' && rd.statusKondisi !== 'Layak Huni') {
            return false;
          }
        } else if (rd.statusKondisi !== filterKondisi) {
          return false;
        }
      }

      const occupant = activeOccupantByRumdinId.get(rd.rumdinId);
      if (filterPenghunian === 'Dihuni' && !occupant) return false;
      if (filterPenghunian === 'Kosong' && occupant) return false;

      if (!q) return true;
      return (
        rd.kodeRumah.toLowerCase().includes(q) ||
        rd.namaRumah.toLowerCase().includes(q) ||
        rd.alamat.toLowerCase().includes(q) ||
        rd.tipe.toLowerCase().includes(q) ||
        (occupant?.namaPenghuni || '').toLowerCase().includes(q)
      );
    });
  }, [snapshot.rumahDinas, activeOccupantByRumdinId, filterKondisi, filterPenghunian, rumdinSearch]);

  const pagedRumdin = paginateList(filteredRumahDinas, rumdinPage, 10);
  const hasActiveRumdinFilter =
    rumdinSearch.trim() !== '' || filterKondisi !== 'ALL' || filterPenghunian !== 'ALL';

  const resetRumdinFilters = () => {
    setRumdinSearch('');
    setFilterKondisi('ALL');
    setFilterPenghunian('ALL');
    setRumdinPage(1);
  };

  const paged = paginateList(snapshot.hunianRumdin, page, 10);

  const openHistoryModal = (presetRumdinId?: string) => {
    if (!canTurt) return;
    setEditingHunian(null);
    setHistRumdinId(presetRumdinId || snapshot.rumahDinas[0]?.rumdinId || '');
    setHistStatus('Aktif');
    setHistSumberPenghuni(sortedPegawai.length > 0 ? 'pegawai' : 'eksternal');
    setHistPegawaiId(sortedPegawai[0]?.pegawaiId || '');
    setHistNamaEksternal('');
    setHistNipEksternal('');
    setHistInstansiEksternal('');
    setHistNomorSip('');
    setHistSipMulai(today);
    setHistSipSampai(addDaysIso(today, 365));
    setHistKeterangan('');
    setHistNamaDokumenSip('');
    setHistDocDataUrlSip('');
    setHistRemoveSipDoc(false);
    setHistoryFormOpen(true);
  };

  const openEditHunianModal = (h: HunianRumdin) => {
    if (!canTurt) return;
    setEditingHunian(h);
    setHistRumdinId(h.rumdinId);
    setHistStatus(h.status);

    const normalizedNip = (h.nipPenghuni || '').replace(/[\s.\-/]/g, '').toLowerCase();
    const matchedPegawai =
      h.sumberPenghuni === 'eksternal'
        ? null
        : sortedPegawai.find((p) => p.pegawaiId === h.penghuniId) ||
          (normalizedNip && normalizedNip !== ''
            ? sortedPegawai.find((p) => p.nip.replace(/[\s.\-/]/g, '').toLowerCase() === normalizedNip)
            : null) ||
          sortedPegawai.find((p) => p.nama.trim().toLowerCase() === h.namaPenghuni.trim().toLowerCase()) ||
          null;

    if (matchedPegawai) {
      setHistSumberPenghuni('pegawai');
      setHistPegawaiId(matchedPegawai.pegawaiId);
      setHistNamaEksternal('');
      setHistNipEksternal('');
      setHistInstansiEksternal('');
    } else {
      setHistSumberPenghuni('eksternal');
      setHistPegawaiId(sortedPegawai[0]?.pegawaiId || '');
      setHistNamaEksternal(h.namaPenghuni || '');
      setHistNipEksternal(h.nipPenghuni && h.nipPenghuni !== '-' ? h.nipPenghuni : '');
      setHistInstansiEksternal(h.instansiPenghuni || '');
    }

    setHistNomorSip(h.nomorSip || '');
    setHistSipMulai(h.sipBerlakuMulai || h.tanggalMasuk || today);
    setHistSipSampai(h.sipBerlakuSampai || h.tanggalKeluar || addDaysIso(today, 365));
    setHistKeterangan(h.keperluan || '');
    setHistNamaDokumenSip(h.namaDokumenSip || '');
    setHistDocDataUrlSip('');
    setHistRemoveSipDoc(false);
    setHistoryFormOpen(true);
  };

  const handleSipFileChange = (file: File | undefined) => {
    if (!file) return;
    if (file.size > MAX_SIP_FILE_BYTES) {
      notify('error', 'Ukuran dokumen SIP maksimal 3 MB.');
      return;
    }
    setHistNamaDokumenSip(file.name);
    setHistRemoveSipDoc(false);
    const reader = new FileReader();
    reader.onload = () => setHistDocDataUrlSip(String(reader.result || ''));
    reader.readAsDataURL(file);
  };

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
      rumdinDraft.clearDraft();
      setFormOpen(false);
      setFormStep(0);
      setMaxStep(0);
      setKeperluan('');
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Gagal mengajukan penghunian.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleSubmitHistory = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canTurt) return;
    const rd = snapshot.rumahDinas.find((r) => r.rumdinId === histRumdinId);
    if (!rd) {
      notify('error', 'Pilih unit rumah dinas terlebih dahulu.');
      return;
    }

    let payloadPenghuni: {
      penghuniId: string;
      namaPenghuni: string;
      nipPenghuni: string;
      unitId: string;
      instansiPenghuni?: string;
    };

    if (histSumberPenghuni === 'pegawai') {
      const pgw = sortedPegawai.find((p) => p.pegawaiId === histPegawaiId);
      if (!pgw) {
        notify('error', 'Pilih nama penghuni dari Database Pegawai atau beralih ke mode Pihak Eksternal.');
        return;
      }
      payloadPenghuni = {
        penghuniId: pgw.pegawaiId,
        namaPenghuni: pgw.nama,
        nipPenghuni: pgw.nip || '-',
        unitId: pgw.unitId || pgw.unitKerja || 'UNIT-UMUM',
      };
    } else {
      const namaEks = histNamaEksternal.trim();
      if (!namaEks) {
        notify('error', 'Masukkan nama lengkap penghuni pihak eksternal.');
        return;
      }
      payloadPenghuni = {
        penghuniId: `EXT-${Date.now()}`,
        namaPenghuni: namaEks,
        nipPenghuni: histNipEksternal.trim() || '-',
        unitId: 'EKSTERNAL',
        instansiPenghuni: histInstansiEksternal.trim(),
      };
    }

    if (!histSipMulai || !histSipSampai || histSipSampai < histSipMulai) {
      notify('error', 'Masa berlaku SIP tidak valid. Tanggal berakhir harus sama atau setelah tanggal mulai.');
      return;
    }

    setSubmitting(true);
    try {
      if (editingHunian) {
        await performAction('updateRumdinRecord', {
          hunianId: editingHunian.hunianId,
          rumdinId: rd.rumdinId,
          status: histStatus,
          sumberPenghuni: histSumberPenghuni,
          ...payloadPenghuni,
          nomorSip: histNomorSip.trim(),
          sipBerlakuMulai: histSipMulai,
          sipBerlakuSampai: histSipSampai,
          tanggalMasuk: histSipMulai,
          tanggalKeluar: histSipSampai,
          keperluan: histKeterangan.trim(),
          namaDokumenSip: histRemoveSipDoc ? '' : histNamaDokumenSip,
          docDataUrlSip: histDocDataUrlSip,
          removeSipDoc: histRemoveSipDoc,
        });
        notify('success', `Data penghunian ${rd.namaRumah} (${payloadPenghuni.namaPenghuni}) berhasil diperbarui.`);
        setHistoryFormOpen(false);
        setEditingHunian(null);
      } else {
        await performAction('recordRumdinHistory', {
          rumdinId: rd.rumdinId,
          status: histStatus === 'Selesai' ? 'Selesai' : 'Aktif',
          sumberPenghuni: histSumberPenghuni,
          ...payloadPenghuni,
          nomorSip: histNomorSip.trim(),
          sipBerlakuMulai: histSipMulai,
          sipBerlakuSampai: histSipSampai,
          tanggalMasuk: histSipMulai,
          tanggalKeluar: histSipSampai,
          keperluan: histKeterangan.trim(),
          namaDokumenSip: histNamaDokumenSip,
          docDataUrlSip: histDocDataUrlSip,
        });
        notify('success', `Riwayat penghunian ${rd.namaRumah} (${payloadPenghuni.namaPenghuni}) berhasil direkam.`);
        setHistoryFormOpen(false);
        setPage(1);
      }
    } catch (err) {
      notify(
        'error',
        err instanceof Error
          ? err.message
          : editingHunian
            ? 'Gagal memperbarui data penghunian rumah dinas.'
            : 'Gagal merekam riwayat penghunian rumah dinas.',
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleConfirmDeleteHunian = async () => {
    if (!deleteTargetHunian || !canTurt) return;
    setDeletingHunian(true);
    try {
      await performAction('deleteRumdinRecord', { hunianId: deleteTargetHunian.hunianId });
      notify(
        'success',
        `Data penghunian ${deleteTargetHunian.namaRumah} (${deleteTargetHunian.namaPenghuni}) berhasil dihapus.`,
      );
      setDeleteTargetHunian(null);
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Gagal menghapus data penghunian.');
    } finally {
      setDeletingHunian(false);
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

  const handleOpenSipDocument = async (h: HunianRumdin) => {
    const fallbackName = h.namaDokumenSip || `Dokumen_SIP_${h.hunianId}.pdf`;
    if (h.docDataUrlSip) {
      setSipPreview({
        fileName: fallbackName,
        dataUrl: h.docDataUrlSip,
        title: `${h.namaRumah} · ${h.namaPenghuni}`,
      });
      return;
    }

    const fileId = h.docDriveIdSip || h.hunianId;
    if (!token) {
      notify('error', 'Sesi login diperlukan untuk membuka dokumen SIP.');
      return;
    }

    setLoadingSipId(h.hunianId);
    try {
      const res = await callPintuApi<{ fileName?: string; dataUrl?: string }>(
        'getPrivateFile',
        { fileId },
        token,
      );
      if (res?.dataUrl) {
        setSipPreview({
          fileName: res.fileName || fallbackName,
          dataUrl: res.dataUrl,
          title: `${h.namaRumah} · ${h.namaPenghuni}`,
        });
      } else {
        notify('error', 'Dokumen SIP tidak ditemukan.');
      }
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Gagal memuat dokumen SIP.');
    } finally {
      setLoadingSipId(null);
    }
  };

  const triggerDownloadDataUrl = (dataUrl: string, fileName: string) => {
    const a = document.createElement('a');
    a.href = dataUrl;
    a.download = fileName;
    a.click();
  };

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-col gap-4 rounded-xl border border-[#E5EAF1] bg-white p-4 sm:p-5 lg:flex-row lg:items-center lg:justify-between dark:border-[#1E3557] dark:bg-[#0C1E3A]">
        <div className="min-w-0 flex-1">
          <h1 className="font-display text-xl font-bold text-slate-900 dark:text-white">
            Permohonan &amp; Penghunian Rumah Dinas
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Validasi anti-bentrok hunian aktif per unit rumah dinas Kementerian Keuangan
          </p>
        </div>
        {(canTurt || canRequest) && (
          <div className="grid grid-cols-1 gap-2 sm:flex sm:flex-wrap sm:items-center">
            {canTurt && (
              <button
                type="button"
                onClick={() => openHistoryModal()}
                className="inline-flex min-h-[44px] w-full shrink-0 items-center justify-center gap-2 rounded-lg bg-pintu-primary px-4 py-2.5 text-xs font-semibold whitespace-nowrap text-pintu-on-primary hover:bg-pintu-secondary sm:min-h-0 sm:w-auto"
              >
                <ClipboardPlus className="h-4 w-4 shrink-0 text-pintu-accent" />
                Rekam Riwayat Penghunian
              </button>
            )}
            {canRequest && (
              <button
                type="button"
                onClick={() => setFormOpen(true)}
                className={`inline-flex min-h-[44px] w-full shrink-0 items-center justify-center gap-2 rounded-lg px-4 py-2.5 text-xs font-semibold whitespace-nowrap sm:min-h-0 sm:w-auto ${
                  canTurt
                    ? 'border border-pintu-primary bg-white text-pintu-ink hover:bg-slate-50 dark:border-pintu-accent dark:bg-[#091830] dark:text-pintu-accent-dark dark:hover:bg-slate-800'
                    : 'bg-pintu-primary text-pintu-on-primary hover:bg-pintu-secondary'
                }`}
              >
                <Plus className={`h-4 w-4 shrink-0 ${canTurt ? '' : 'text-pintu-accent'}`} />
                Ajukan Penghunian Rumdin
              </button>
            )}
          </div>
        )}
      </div>

      {/* Daftar Rumah Dinas (Filter Kondisi, Status Penghunian & Paginasi 10 Data/Halaman) */}
      <div className="min-w-0 rounded-xl border border-[#E5EAF1] bg-white p-4 sm:p-5 dark:border-[#1E3557] dark:bg-[#0C1E3A]">
        <div className="mb-4 flex flex-col gap-3 border-b border-[#E5EAF1] pb-4 dark:border-[#1E3557]">
          <div className="flex flex-col gap-1 sm:flex-row sm:items-baseline sm:justify-between">
            <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
              Daftar Rumah Dinas
            </h2>
            <p className="tabular-nums text-xs text-slate-500 dark:text-slate-400">
              Menampilkan {filteredRumahDinas.length} dari {rumdinStats.total} unit · {rumdinStats.dihuni} dihuni ·{' '}
              {rumdinStats.kosong} kosong
            </p>
          </div>

          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:flex lg:flex-wrap lg:items-center">
            <div className="relative min-w-0 sm:col-span-2 lg:min-w-[220px] lg:flex-1">
              <Search className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                value={rumdinSearch}
                onChange={(e) => {
                  setRumdinSearch(e.target.value);
                  setRumdinPage(1);
                }}
                aria-label="Cari rumah dinas"
                placeholder="Cari kode, nama unit, alamat, atau penghuni..."
                className="min-h-[42px] w-full rounded-lg border border-[#E5EAF1] bg-[#F8FAFC] py-2 pr-3 pl-9 text-xs text-slate-900 sm:min-h-0 dark:border-[#1E3557] dark:bg-[#091830] dark:text-white"
              />
            </div>

            <div className="min-w-0 lg:w-48">
              <select
                value={filterKondisi}
                onChange={(e) => {
                  setFilterKondisi(
                    e.target.value as 'ALL' | 'Baik/Layak Huni' | 'Rusak Ringan' | 'Rusak Berat' | 'Renovasi',
                  );
                  setRumdinPage(1);
                }}
                aria-label="Filter kondisi rumah dinas"
                className="min-h-[42px] w-full rounded-lg border border-[#E5EAF1] bg-white px-3 py-2 text-xs text-slate-900 sm:min-h-0 dark:border-[#1E3557] dark:bg-[#091830] dark:text-white"
              >
                <option value="ALL">Semua Kondisi</option>
                <option value="Baik/Layak Huni">Baik / Layak Huni</option>
                <option value="Rusak Ringan">Rusak Ringan</option>
                <option value="Rusak Berat">Rusak Berat</option>
                {rumdinStats.hasRenovasi && <option value="Renovasi">Dalam Renovasi</option>}
              </select>
            </div>

            <div className="min-w-0 lg:w-52">
              <select
                value={filterPenghunian}
                onChange={(e) => {
                  setFilterPenghunian(e.target.value as 'ALL' | 'Dihuni' | 'Kosong');
                  setRumdinPage(1);
                }}
                aria-label="Filter status penghunian rumah dinas"
                className="min-h-[42px] w-full rounded-lg border border-[#E5EAF1] bg-white px-3 py-2 text-xs text-slate-900 sm:min-h-0 dark:border-[#1E3557] dark:bg-[#091830] dark:text-white"
              >
                <option value="ALL">Semua Status Penghunian</option>
                <option value="Dihuni">Dihuni (Aktif)</option>
                <option value="Kosong">Kosong / Belum Dihuni</option>
              </select>
            </div>

            {hasActiveRumdinFilter && (
              <button
                type="button"
                onClick={resetRumdinFilters}
                className="inline-flex min-h-[42px] shrink-0 items-center justify-center gap-1.5 rounded-lg border border-[#E5EAF1] bg-[#F8FAFC] px-3 py-2 text-xs font-medium whitespace-nowrap text-slate-700 transition hover:bg-slate-100 sm:col-span-2 sm:min-h-0 lg:col-span-1 dark:border-[#1E3557] dark:bg-[#091830] dark:text-slate-200 dark:hover:bg-slate-800"
              >
                <RotateCcw className="h-3.5 w-3.5 shrink-0" />
                Reset Filter
              </button>
            )}
          </div>
        </div>

        {snapshot.rumahDinas.length === 0 ? (
          <div className="rounded-xl border border-dashed border-[#E5EAF1] bg-[#F8FAFC] px-4 py-8 text-center text-xs text-slate-500 dark:border-[#1E3557] dark:bg-[#091830] dark:text-slate-400">
            Belum ada data unit rumah dinas tercatat di master Pengaturan.
          </div>
        ) : filteredRumahDinas.length === 0 ? (
          <div className="flex flex-col items-center gap-3 rounded-xl border border-dashed border-[#E5EAF1] bg-[#F8FAFC] px-4 py-8 text-center dark:border-[#1E3557] dark:bg-[#091830]">
            <p className="text-xs text-slate-600 dark:text-slate-300">
              Tidak ada rumah dinas yang sesuai dengan filter kondisi atau status penghunian saat ini.
            </p>
            <button
              type="button"
              onClick={resetRumdinFilters}
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg bg-pintu-primary px-3.5 py-1.5 text-xs font-semibold text-pintu-on-primary hover:bg-pintu-secondary sm:min-h-0"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              Tampilkan Semua Unit
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {pagedRumdin.rows.map((rd) => {
              const occupant = activeOccupantByRumdinId.get(rd.rumdinId);
              const sipEnd = occupant?.sipBerlakuSampai || occupant?.tanggalKeluar;
              return (
                <div
                  key={rd.rumdinId}
                  className="flex flex-col justify-between rounded-lg bg-[#F3F5F9]/90 p-3.5 dark:bg-[#091830]"
                >
                  <div>
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="font-mono-tabular text-[11px] font-semibold text-pintu-ink dark:text-pintu-accent-dark">
                          {rd.kodeRumah}
                        </p>
                        <p className="font-display text-sm font-semibold text-slate-900 dark:text-white">
                          {rd.namaRumah}
                        </p>
                      </div>
                      <Home className="h-4 w-4 shrink-0 text-pintu-ink dark:text-pintu-accent-dark" />
                    </div>
                    <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">{rd.alamat}</p>
                    <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                      {rd.tipe}
                      {occupant ? ` · Kondisi: ${rd.statusKondisi}` : ''}
                    </p>
                  </div>
                  <div className="mt-3 flex items-center justify-between gap-2 border-t border-[#E5EAF1] pt-3 text-xs dark:border-[#1E3557]">
                    {occupant ? (
                      <div className="min-w-0">
                        <p className="truncate font-medium text-slate-800 dark:text-slate-200">
                          Penghuni: {occupant.namaPenghuni}
                        </p>
                        {(occupant.nomorSip || occupant.sipBerlakuSampai) && sipEnd && (
                          <p className="font-mono-tabular truncate text-[11px] text-slate-500 dark:text-slate-400">
                            SIP s.d. {formatTanggalIndo(sipEnd)}
                          </p>
                        )}
                      </div>
                    ) : (
                      <span
                        className={`font-medium ${
                          rd.statusKondisi === 'Rusak Berat'
                            ? 'text-rose-700 dark:text-rose-400'
                            : rd.statusKondisi === 'Rusak Ringan' || rd.statusKondisi === 'Renovasi'
                              ? 'text-amber-700 dark:text-amber-400'
                              : 'text-emerald-700 dark:text-emerald-400'
                        }`}
                      >
                        {rd.statusKondisi === 'Renovasi'
                          ? 'Dalam Renovasi'
                          : rd.statusKondisi === 'Rusak Berat'
                            ? 'Rusak Berat'
                            : rd.statusKondisi === 'Rusak Ringan'
                              ? 'Rusak Ringan'
                              : 'Kosong / Tersedia'}
                      </span>
                    )}
                    <StatusLabel status={occupant ? 'Aktif' : rd.statusKondisi} />
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {filteredRumahDinas.length > 0 && (
          <div className="mt-4">
            <PaginationControls
              page={pagedRumdin.safePage}
              totalPages={pagedRumdin.totalPages}
              totalItems={filteredRumahDinas.length}
              onPageChange={setRumdinPage}
            />
          </div>
        )}
      </div>

      {/* Tabel Permohonan & Riwayat Hunian */}
      <div className="min-w-0 rounded-xl border border-[#E5EAF1] bg-white p-4 sm:p-5 dark:border-[#1E3557] dark:bg-[#0C1E3A]">
        <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
            Daftar Permohonan &amp; Riwayat Penghunian
          </h2>
          {canTurt && (
            <button
              type="button"
              onClick={() => openHistoryModal()}
              className="inline-flex min-h-[40px] w-full items-center justify-center gap-1.5 rounded-lg border border-pintu-primary bg-[#F8FAFC] px-3 py-1.5 text-xs font-semibold text-pintu-ink hover:bg-slate-100 sm:min-h-0 sm:w-auto dark:border-pintu-accent dark:bg-[#091830] dark:text-pintu-accent-dark dark:hover:bg-slate-800"
            >
              <ClipboardPlus className="h-3.5 w-3.5 shrink-0" />
              Rekam Riwayat (SIP)
            </button>
          )}
        </div>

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
              const hasSipDoc = Boolean(h.docDataUrlSip || h.docDriveIdSip);
              const sipStart = h.sipBerlakuMulai || h.tanggalMasuk;
              const sipEnd = h.sipBerlakuSampai || h.tanggalKeluar;
              const approverName = resolveApproverName(h, snapshot.users, currentUser);
              const approverLabel = getApproverActionLabel(h.status);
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
                        {h.nomorSip ? ` · SIP ${h.nomorSip}` : ''}
                      </p>
                    </div>
                    <div className="shrink-0">
                      <StatusLabel status={h.status} />
                    </div>
                  </div>

                  <div className="mt-2.5 space-y-1.5 border-t border-[#E5EAF1] pt-2.5 text-xs dark:border-[#1E3557]">
                    <div className="flex items-start justify-between gap-2">
                      <span className="shrink-0 text-slate-500 dark:text-slate-400">Penghuni</span>
                      <div className="min-w-0 text-right">
                        <p className="font-medium text-slate-900 dark:text-white">{h.namaPenghuni}</p>
                        <p className="font-mono-tabular text-[11px] text-slate-500 dark:text-slate-400">
                          {h.sumberPenghuni === 'eksternal'
                            ? `Pihak Eksternal${h.instansiPenghuni ? ` · ${h.instansiPenghuni}` : ''}${h.nipPenghuni && h.nipPenghuni !== '-' ? ` · ID ${h.nipPenghuni}` : ''}`
                            : `NIP ${h.nipPenghuni}`}
                        </p>
                      </div>
                    </div>
                    <div className="flex items-start justify-between gap-2">
                      <span className="shrink-0 text-slate-500 dark:text-slate-400">
                        {h.sipBerlakuMulai || h.nomorSip ? 'Masa SIP' : 'Periode'}
                      </span>
                      <span className="font-mono-tabular text-right text-slate-700 dark:text-slate-200">
                        {formatTanggalIndo(sipStart)} – {formatTanggalIndo(sipEnd)}
                      </span>
                    </div>
                    <div className="flex items-start justify-between gap-2">
                      <span className="shrink-0 text-slate-500 dark:text-slate-400">Keterangan</span>
                      <span className="text-right break-words text-slate-700 dark:text-slate-200">{h.keperluan}</span>
                    </div>
                    {approverName && h.status !== 'Menunggu' && (
                      <div className="flex items-start justify-between gap-2">
                        <span className="shrink-0 text-slate-500 dark:text-slate-400">{approverLabel}</span>
                        <span className="text-right font-medium text-slate-800 dark:text-slate-200">
                          {approverName}
                        </span>
                      </div>
                    )}
                    {h.namaDokumenSip && !hasSipDoc && (
                      <div className="flex items-start justify-between gap-2">
                        <span className="shrink-0 text-slate-500 dark:text-slate-400">Dokumen SIP</span>
                        <span className="text-right break-words text-slate-600 dark:text-slate-300">
                          {h.namaDokumenSip}
                        </span>
                      </div>
                    )}
                  </div>

                  {(hasSipDoc || showWaitActions || showActiveActions || canTurt) && (
                    <div className="mt-3 flex flex-col gap-2 border-t border-[#E5EAF1] pt-2.5 dark:border-[#1E3557]">
                      {hasSipDoc && (
                        <button
                          type="button"
                          disabled={loadingSipId === h.hunianId}
                          onClick={() => handleOpenSipDocument(h)}
                          className="inline-flex min-h-[44px] w-full items-center justify-center gap-1.5 rounded-lg border border-[#E5EAF1] bg-white px-3 py-2 text-xs font-semibold text-pintu-ink hover:bg-slate-50 disabled:opacity-50 dark:border-[#1E3557] dark:bg-[#0C1E3A] dark:text-pintu-accent-dark dark:hover:bg-slate-800"
                        >
                          <Eye className="h-3.5 w-3.5 shrink-0" />
                          {loadingSipId === h.hunianId
                            ? 'Memuat Dokumen SIP...'
                            : `Lihat Dokumen SIP${h.namaDokumenSip ? ` (${h.namaDokumenSip})` : ''}`}
                        </button>
                      )}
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
                      {canTurt && (
                        <div className="grid grid-cols-2 gap-2">
                          <button
                            type="button"
                            onClick={() => openEditHunianModal(h)}
                            className="inline-flex min-h-[44px] w-full items-center justify-center gap-1.5 rounded-lg border border-pintu-primary bg-white px-3 py-2 text-xs font-semibold text-pintu-ink hover:bg-slate-50 dark:border-pintu-accent dark:bg-[#0C1E3A] dark:text-pintu-accent-dark dark:hover:bg-slate-800"
                          >
                            <Pencil className="h-3.5 w-3.5 shrink-0" />
                            Ubah
                          </button>
                          <button
                            type="button"
                            onClick={() => setDeleteTargetHunian(h)}
                            className="inline-flex min-h-[44px] w-full items-center justify-center gap-1.5 rounded-lg bg-rose-600 px-3 py-2 text-xs font-semibold text-white hover:bg-rose-700"
                          >
                            <Trash2 className="h-3.5 w-3.5 shrink-0" />
                            Hapus
                          </button>
                        </div>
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
                <th className="py-2.5 pr-4 font-medium">ID &amp; SIP</th>
                <th className="py-2.5 pr-4 font-medium">Unit Rumah Dinas</th>
                <th className="py-2.5 pr-4 font-medium">Penghuni / Pemohon</th>
                <th className="py-2.5 pr-4 font-medium">Masa Berlaku / Huni</th>
                <th className="py-2.5 pr-4 font-medium">Keterangan &amp; Dokumen</th>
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
                paged.rows.map((h) => {
                  const hasSipDoc = Boolean(h.docDataUrlSip || h.docDriveIdSip);
                  const sipStart = h.sipBerlakuMulai || h.tanggalMasuk;
                  const sipEnd = h.sipBerlakuSampai || h.tanggalKeluar;
                  const approverName = resolveApproverName(h, snapshot.users, currentUser);
                  return (
                    <tr key={h.hunianId} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                      <td className="py-3 pr-4">
                        <p className="font-mono-tabular font-semibold text-slate-900 dark:text-white">{h.hunianId}</p>
                        {h.nomorSip && (
                          <p className="font-mono-tabular text-[11px] text-slate-500 dark:text-slate-400">
                            SIP {h.nomorSip}
                          </p>
                        )}
                      </td>
                      <td className="py-3 pr-4 font-medium text-slate-900 dark:text-white">{h.namaRumah}</td>
                      <td className="py-3 pr-4 text-slate-800 dark:text-slate-200">
                        <p className="font-medium">{h.namaPenghuni}</p>
                        <p className="font-mono-tabular text-[11px] text-slate-500 dark:text-slate-400">
                          {h.sumberPenghuni === 'eksternal'
                            ? `Eksternal${h.instansiPenghuni ? ` · ${h.instansiPenghuni}` : ''}${h.nipPenghuni && h.nipPenghuni !== '-' ? ` · ${h.nipPenghuni}` : ''}`
                            : `NIP ${h.nipPenghuni}`}
                        </p>
                      </td>
                      <td className="font-mono-tabular whitespace-nowrap py-3 pr-4 text-slate-700 dark:text-slate-300">
                        {formatTanggalIndo(sipStart)} – {formatTanggalIndo(sipEnd)}
                      </td>
                      <td className="py-3 pr-4 text-slate-600 dark:text-slate-300">
                        <p>{h.keperluan}</p>
                        {hasSipDoc ? (
                          <button
                            type="button"
                            disabled={loadingSipId === h.hunianId}
                            onClick={() => handleOpenSipDocument(h)}
                            className="mt-1 inline-flex items-center gap-1 text-[11px] font-semibold text-pintu-ink hover:underline disabled:opacity-50 dark:text-pintu-accent-dark"
                          >
                            <FileText className="h-3 w-3" />
                            {loadingSipId === h.hunianId ? 'Memuat...' : h.namaDokumenSip || 'Lihat Dokumen SIP'}
                          </button>
                        ) : h.namaDokumenSip ? (
                          <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                            SIP: {h.namaDokumenSip}
                          </p>
                        ) : null}
                      </td>
                      <td className="py-3 pr-4">
                        <StatusLabel status={h.status} />
                        {approverName && h.status !== 'Menunggu' && (
                          <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
                            {getApproverActionLabel(h.status)}: <span className="font-medium text-slate-700 dark:text-slate-200">{approverName}</span>
                          </p>
                        )}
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
                          {canTurt && (
                            <>
                              <button
                                type="button"
                                onClick={() => openEditHunianModal(h)}
                                className="inline-flex items-center gap-1 rounded-md border border-pintu-primary px-2.5 py-1 text-[11px] font-semibold text-pintu-ink hover:bg-slate-50 dark:border-pintu-accent dark:text-pintu-accent-dark dark:hover:bg-slate-800"
                              >
                                <Pencil className="h-3 w-3 shrink-0" />
                                Ubah
                              </button>
                              <button
                                type="button"
                                onClick={() => setDeleteTargetHunian(h)}
                                className="inline-flex items-center gap-1 rounded-md bg-rose-600 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-rose-700"
                              >
                                <Trash2 className="h-3 w-3 shrink-0" />
                                Hapus
                              </button>
                            </>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })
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

      {/* Modal Ajukan Permohonan Penghunian */}
      <ModalShell
        open={formOpen}
        onClose={() => setFormOpen(false)}
        title="Permohonan Penghunian Rumah Dinas"
        subtitle="Sistem memvalidasi unit tidak sedang dihuni aktif pada rentang tanggal yang diajukan"
        maxWidthClass="max-w-lg"
      >
        <form onSubmit={handleSubmit} className="space-y-4">
          <FormStepper
            steps={RUMDIN_REQUEST_STEPS}
            currentStep={formStep}
            maxUnlockedStep={maxStep}
            onStepChange={setFormStep}
          />

          {rumdinDraft.restoredAt && (
            <div className="flex items-center justify-between gap-2 rounded-xl border border-amber-200 bg-amber-50/90 px-3 py-2 text-[11px] text-amber-900 dark:border-amber-800/60 dark:bg-amber-950/35 dark:text-amber-200">
              <span>Draf offline tersimpan otomatis dipulihkan.</span>
              <button
                type="button"
                onClick={() => {
                  rumdinDraft.clearDraft();
                  setTanggalMasuk(today);
                  setTanggalKeluar(addDaysIso(today, 365));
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
            <div className="space-y-3.5">
              <div>
                <label className={FORM_LABEL_CLASS}>Pilih Rumah Dinas</label>
                <select
                  value={rumdinId}
                  onChange={(e) => setRumdinId(e.target.value)}
                  className={FORM_SELECT_CLASS}
                >
                  {snapshot.rumahDinas.map((rd) => (
                    <option key={rd.rumdinId} value={rd.rumdinId}>
                      {rd.kodeRumah} — {rd.namaRumah} ({rd.statusKondisi})
                    </option>
                  ))}
                </select>
              </div>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className={FORM_LABEL_CLASS}>Tanggal Masuk</label>
                  <input
                    type="date"
                    required
                    value={tanggalMasuk}
                    onChange={(e) => {
                      setTanggalMasuk(e.target.value);
                      if (tanggalKeluar < e.target.value) setTanggalKeluar(e.target.value);
                    }}
                    className={`${FORM_INPUT_CLASS} font-mono-tabular`}
                  />
                </div>
                <div>
                  <label className={FORM_LABEL_CLASS}>Estimasi Tanggal Keluar</label>
                  <input
                    type="date"
                    required
                    min={tanggalMasuk}
                    value={tanggalKeluar}
                    onChange={(e) => setTanggalKeluar(e.target.value)}
                    className={`${FORM_INPUT_CLASS} font-mono-tabular`}
                  />
                </div>
              </div>
            </div>
          )}

          {formStep === 1 && (
            <div className="space-y-4">
              {(() => {
                const chosen = snapshot.rumahDinas.find((r) => r.rumdinId === rumdinId);
                return (
                  <div className="rounded-xl border border-[#E5EAF1] bg-[#F8FAFC] p-3 text-xs dark:border-[#1E3557] dark:bg-[#091830]">
                    <p className="font-semibold text-slate-800 dark:text-white">
                      {chosen ? `${chosen.kodeRumah} — ${chosen.namaRumah}` : 'Unit Rumah Dinas'}
                    </p>
                    <p className="font-mono-tabular mt-0.5 text-slate-600 dark:text-slate-300">
                      {formatTanggalIndo(tanggalMasuk)} s.d. {formatTanggalIndo(tanggalKeluar)}
                    </p>
                  </div>
                );
              })()}
              <div>
                <label className={FORM_LABEL_CLASS}>Alasan / Keperluan Penempatan</label>
                <input
                  type="text"
                  required
                  value={keperluan}
                  onChange={(e) => setKeperluan(e.target.value)}
                  placeholder="Contoh: Penempatan pegawai mutasi baru dari KPPN"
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
                  if (!rumdinId) {
                    notify('error', 'Pilih unit rumah dinas terlebih dahulu.');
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
                {submitting ? 'Mengirim...' : 'Kirim Permohonan'}
              </button>
            )}
          </div>
        </form>
      </ModalShell>

      {/* Modal Rekam / Ubah Riwayat & Permohonan Penghunian Rumah Dinas (Khusus Pelaksana TURT & Admin) */}
      <ModalShell
        open={historyFormOpen && canTurt}
        onClose={() => {
          setHistoryFormOpen(false);
          setEditingHunian(null);
        }}
        title={
          editingHunian
            ? 'Ubah Data Penghunian Rumah Dinas'
            : 'Rekam Riwayat Penghunian Rumah Dinas'
        }
        subtitle={
          editingHunian
            ? `Perbarui rincian penghunian, masa berlaku SIP, status, atau dokumen untuk ${editingHunian.hunianId}`
            : 'Pencatatan rumah dinas yang sudah dihuni beserta masa berlaku & dokumen SIP (TURT / Admin)'
        }
        maxWidthClass="max-w-xl"
      >
        <form onSubmit={handleSubmitHistory} className="space-y-4">
          {/* 1. Data Rumah Dinas (dari Pengaturan) */}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div className="sm:col-span-2">
              <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                Unit Rumah Dinas (Master Pengaturan) *
              </label>
              <select
                required
                value={histRumdinId}
                onChange={(e) => setHistRumdinId(e.target.value)}
                disabled={snapshot.rumahDinas.length === 0}
                className="min-h-[44px] w-full rounded-lg border border-[#E5EAF1] bg-white px-3 py-2 text-sm text-slate-900 disabled:opacity-60 sm:min-h-0 dark:border-[#1E3557] dark:bg-[#091830] dark:text-white"
              >
                {snapshot.rumahDinas.length === 0 ? (
                  <option value="">-- Belum ada data rumah dinas di Pengaturan --</option>
                ) : (
                  snapshot.rumahDinas.map((rd) => (
                    <option key={rd.rumdinId} value={rd.rumdinId}>
                      {rd.kodeRumah} — {rd.namaRumah} ({rd.statusKondisi})
                    </option>
                  ))
                )}
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                Status Penghunian
              </label>
              <select
                value={histStatus}
                onChange={(e) => setHistStatus(e.target.value as HunianRumdin['status'])}
                className="min-h-[44px] w-full rounded-lg border border-[#E5EAF1] bg-white px-3 py-2 text-sm text-slate-900 sm:min-h-0 dark:border-[#1E3557] dark:bg-[#091830] dark:text-white"
              >
                {editingHunian && <option value="Menunggu">Menunggu</option>}
                <option value="Aktif">Sedang Dihuni (Aktif)</option>
                <option value="Selesai">Riwayat Selesai</option>
                {editingHunian && <option value="Ditolak">Ditolak</option>}
              </select>
            </div>
          </div>

          {/* 2. Nama Penghuni: Database Pegawai atau Manual Eksternal */}
          <div className="space-y-3 rounded-xl border border-[#E5EAF1] bg-[#F8FAFC] p-3.5 dark:border-[#1E3557] dark:bg-[#091830]">
            <div>
              <span className="mb-1.5 block text-xs font-medium text-slate-700 dark:text-slate-300">
                Sumber Data Penghuni *
              </span>
              <div className="grid grid-cols-1 gap-1.5 rounded-lg bg-[#E5EAF1]/70 p-1 sm:grid-cols-2 dark:bg-[#0C1E3A]">
                <button
                  type="button"
                  onClick={() => setHistSumberPenghuni('pegawai')}
                  className={`inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-md px-3 py-2 text-xs font-semibold transition sm:min-h-[38px] ${
                    histSumberPenghuni === 'pegawai'
                      ? 'bg-pintu-primary text-pintu-on-primary shadow-sm'
                      : 'text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white'
                  }`}
                >
                  <Users className="h-3.5 w-3.5 shrink-0" />
                  Database Pegawai
                </button>
                <button
                  type="button"
                  onClick={() => setHistSumberPenghuni('eksternal')}
                  className={`inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-md px-3 py-2 text-xs font-semibold transition sm:min-h-[38px] ${
                    histSumberPenghuni === 'eksternal'
                      ? 'bg-pintu-primary text-pintu-on-primary shadow-sm'
                      : 'text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white'
                  }`}
                >
                  <Building2 className="h-3.5 w-3.5 shrink-0" />
                  Pihak Eksternal (Manual)
                </button>
              </div>
            </div>

            {histSumberPenghuni === 'pegawai' ? (
              <PegawaiSelectField
                pegawaiList={sortedPegawai}
                value={histPegawaiId}
                onChange={(nextId) => setHistPegawaiId(nextId)}
                label="Pilih Nama Penghuni (Data Pegawai)"
                required
                emptyMessage="Data Pegawai di Manajemen Kehadiran masih kosong. Gunakan mode Pihak Eksternal (Manual) atau unggah data pegawai terlebih dahulu."
                emptyActionLabel="Buka Data Pegawai"
                onEmptyAction={() => {
                  setHistoryFormOpen(false);
                  setActiveMenu('kehadiran-pegawai');
                }}
              />
            ) : (
              <div className="space-y-3">
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                    Nama Lengkap Penghuni (Eksternal) *
                  </label>
                  <input
                    type="text"
                    required
                    value={histNamaEksternal}
                    onChange={(e) => setHistNamaEksternal(e.target.value)}
                    placeholder="Contoh: Drs. Ahmad Fauzi (Eks Pejabat / Pihak Eksternal)"
                    className="min-h-[44px] w-full rounded-lg border border-[#E5EAF1] bg-white px-3 py-2 text-sm text-slate-900 sm:min-h-0 dark:border-[#1E3557] dark:bg-[#0C1E3A] dark:text-white"
                  />
                </div>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div>
                    <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                      NIP / NIK / Nomor Identitas (Opsional)
                    </label>
                    <input
                      type="text"
                      value={histNipEksternal}
                      onChange={(e) => setHistNipEksternal(e.target.value)}
                      placeholder="Contoh: 19650817..."
                      className="font-mono-tabular min-h-[44px] w-full rounded-lg border border-[#E5EAF1] bg-white px-3 py-2 text-xs text-slate-900 sm:min-h-0 dark:border-[#1E3557] dark:bg-[#0C1E3A] dark:text-white"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                      Instansi / Asal (Opsional)
                    </label>
                    <input
                      type="text"
                      value={histInstansiEksternal}
                      onChange={(e) => setHistInstansiEksternal(e.target.value)}
                      placeholder="Contoh: Kanwil DJKN / Pensiunan"
                      className="min-h-[44px] w-full rounded-lg border border-[#E5EAF1] bg-white px-3 py-2 text-xs text-slate-900 sm:min-h-0 dark:border-[#1E3557] dark:bg-[#0C1E3A] dark:text-white"
                    />
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* 3. Masa Berlaku SIP */}
          <div className="space-y-3">
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                Nomor SIP (Opsional)
              </label>
              <input
                type="text"
                value={histNomorSip}
                onChange={(e) => setHistNomorSip(e.target.value)}
                placeholder="Contoh: SIP-012/WPB.08/2025"
                className="font-mono-tabular min-h-[44px] w-full rounded-lg border border-[#E5EAF1] bg-white px-3 py-2 text-xs text-slate-900 sm:min-h-0 dark:border-[#1E3557] dark:bg-[#091830] dark:text-white"
              />
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Masa Berlaku SIP Mulai *
                </label>
                <input
                  type="date"
                  required
                  value={histSipMulai}
                  onChange={(e) => {
                    const nextStart = e.target.value;
                    setHistSipMulai(nextStart);
                    if (histSipSampai < nextStart) setHistSipSampai(nextStart);
                  }}
                  className="font-mono-tabular min-h-[44px] w-full rounded-lg border border-[#E5EAF1] bg-white px-3 py-2 text-xs text-slate-900 sm:min-h-0 dark:border-[#1E3557] dark:bg-[#091830] dark:text-white"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Masa Berlaku SIP Sampai *
                </label>
                <input
                  type="date"
                  required
                  min={histSipMulai}
                  value={histSipSampai}
                  onChange={(e) => setHistSipSampai(e.target.value)}
                  className="font-mono-tabular min-h-[44px] w-full rounded-lg border border-[#E5EAF1] bg-white px-3 py-2 text-xs text-slate-900 sm:min-h-0 dark:border-[#1E3557] dark:bg-[#091830] dark:text-white"
                />
              </div>
            </div>
          </div>

          {/* 4. Unggah Dokumen SIP */}
          <div>
            <label className="mb-1.5 block text-xs font-medium text-slate-700 dark:text-slate-300">
              Unggah Dokumen SIP (PDF, JPG, PNG · maks. 3 MB)
            </label>
            {histNamaDokumenSip ? (
              <div className="flex items-center justify-between gap-2 rounded-xl border border-emerald-200 bg-emerald-50/70 p-3 text-xs dark:border-emerald-800/60 dark:bg-emerald-950/30">
                <div className="flex min-w-0 items-center gap-2">
                  <FileText className="h-4 w-4 shrink-0 text-emerald-700 dark:text-emerald-400" />
                  <div className="min-w-0">
                    <p className="truncate font-semibold text-slate-900 dark:text-white">{histNamaDokumenSip}</p>
                    <p className="text-[11px] text-emerald-700 dark:text-emerald-300">
                      {histDocDataUrlSip ? 'Dokumen SIP baru siap disimpan' : 'Dokumen SIP tersimpan'}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setHistNamaDokumenSip('');
                    setHistDocDataUrlSip('');
                    if (editingHunian && (editingHunian.docDataUrlSip || editingHunian.docDriveIdSip || editingHunian.namaDokumenSip)) {
                      setHistRemoveSipDoc(true);
                    }
                  }}
                  aria-label="Hapus dokumen SIP"
                  className="inline-flex min-h-[38px] shrink-0 items-center gap-1 rounded-lg border border-rose-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-rose-700 hover:bg-rose-50 dark:border-rose-900 dark:bg-[#091830] dark:text-rose-300"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  Hapus
                </button>
              </div>
            ) : (
              <label className="flex min-h-[60px] w-full cursor-pointer items-center justify-center gap-2.5 rounded-xl border border-dashed border-slate-300 bg-[#F8FAFC] px-4 py-3 text-xs font-medium text-slate-700 transition hover:border-pintu-primary hover:bg-slate-50 dark:border-[#1E3557] dark:bg-[#091830] dark:text-slate-200 dark:hover:border-pintu-accent">
                <Upload className="h-4 w-4 shrink-0 text-pintu-ink dark:text-pintu-accent-dark" />
                <span className="text-center">Pilih / Ketuk untuk Unggah Dokumen SIP</span>
                <input
                  type="file"
                  accept=".pdf,.jpg,.jpeg,.png"
                  onChange={(e) => handleSipFileChange(e.target.files?.[0])}
                  className="sr-only"
                />
              </label>
            )}
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
              Catatan / Keterangan Tambahan (Opsional)
            </label>
            <input
              type="text"
              value={histKeterangan}
              onChange={(e) => setHistKeterangan(e.target.value)}
              placeholder="Contoh: Penempatan rumah dinas sesuai SK SIP"
              className="min-h-[44px] w-full rounded-lg border border-[#E5EAF1] bg-white px-3 py-2 text-sm text-slate-900 sm:min-h-0 dark:border-[#1E3557] dark:bg-[#091830] dark:text-white"
            />
          </div>

          <div className="grid grid-cols-2 gap-2.5 border-t border-[#E5EAF1] pt-4 sm:flex sm:justify-end dark:border-[#1E3557]">
            <button
              type="button"
              onClick={() => {
                setHistoryFormOpen(false);
                setEditingHunian(null);
              }}
              className="min-h-[44px] rounded-lg border border-[#E5EAF1] px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 sm:min-h-0 dark:border-[#1E3557] dark:text-slate-200 dark:hover:bg-slate-800"
            >
              Batal
            </button>
            <button
              type="submit"
              disabled={
                submitting ||
                !histRumdinId ||
                (histSumberPenghuni === 'pegawai' ? !histPegawaiId : !histNamaEksternal.trim())
              }
              className="min-h-[44px] rounded-lg bg-pintu-primary px-5 py-2 text-sm font-semibold text-pintu-on-primary hover:bg-pintu-secondary disabled:opacity-50 sm:min-h-0"
            >
              {submitting
                ? 'Menyimpan...'
                : editingHunian
                  ? 'Simpan Perubahan'
                  : 'Simpan Riwayat'}
            </button>
          </div>
        </form>
      </ModalShell>

      {/* Modal Konfirmasi Hapus Permohonan / Riwayat Penghunian */}
      <ModalShell
        open={Boolean(deleteTargetHunian) && canTurt}
        onClose={() => {
          if (!deletingHunian) setDeleteTargetHunian(null);
        }}
        title="Hapus Data Penghunian Rumah Dinas?"
        subtitle="Tindakan ini akan menghapus data secara permanen dari Daftar Permohonan & Riwayat Penghunian."
        maxWidthClass="max-w-md"
      >
        {deleteTargetHunian && (
          <div className="space-y-4 text-xs">
            <div className="space-y-1.5 rounded-xl border border-[#E5EAF1] bg-[#F8FAFC] p-3.5 dark:border-[#1E3557] dark:bg-[#091830]">
              <p className="font-mono-tabular font-semibold text-pintu-ink dark:text-pintu-accent-dark">
                {deleteTargetHunian.hunianId}
                {deleteTargetHunian.nomorSip ? ` · SIP ${deleteTargetHunian.nomorSip}` : ''}
              </p>
              <p className="text-sm font-semibold text-slate-900 dark:text-white">
                {deleteTargetHunian.namaRumah}
              </p>
              <p className="text-slate-700 dark:text-slate-200">
                Penghuni: <span className="font-medium">{deleteTargetHunian.namaPenghuni}</span>
              </p>
              <p className="font-mono-tabular text-slate-500 dark:text-slate-400">
                Periode:{' '}
                {formatTanggalIndo(deleteTargetHunian.sipBerlakuMulai || deleteTargetHunian.tanggalMasuk)}{' '}
                –{' '}
                {formatTanggalIndo(deleteTargetHunian.sipBerlakuSampai || deleteTargetHunian.tanggalKeluar)}{' '}
                · Status: {deleteTargetHunian.status}
              </p>
            </div>
            <div className="grid grid-cols-2 gap-2.5 border-t border-[#E5EAF1] pt-3 sm:flex sm:justify-end dark:border-[#1E3557]">
              <button
                type="button"
                disabled={deletingHunian}
                onClick={() => setDeleteTargetHunian(null)}
                className="min-h-[44px] rounded-lg border border-[#E5EAF1] px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50 sm:min-h-0 dark:border-[#1E3557] dark:text-slate-200 dark:hover:bg-slate-800"
              >
                Batal
              </button>
              <button
                type="button"
                disabled={deletingHunian}
                onClick={handleConfirmDeleteHunian}
                className="min-h-[44px] rounded-lg bg-rose-600 px-4 py-2 text-xs font-semibold text-white hover:bg-rose-700 disabled:opacity-50 sm:min-h-0"
              >
                {deletingHunian ? 'Menghapus...' : 'Hapus Permanen'}
              </button>
            </div>
          </div>
        )}
      </ModalShell>

      {/* Modal Pratinjau & Unduh Dokumen SIP */}
      <ModalShell
        open={Boolean(sipPreview)}
        onClose={() => setSipPreview(null)}
        title="Dokumen Surat Izin Penghunian (SIP)"
        subtitle={sipPreview?.title}
        maxWidthClass="max-w-2xl"
      >
        {sipPreview && (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#E5EAF1] bg-[#F8FAFC] px-3.5 py-2.5 text-xs dark:border-[#1E3557] dark:bg-[#091830]">
              <span className="min-w-0 truncate font-medium text-slate-800 dark:text-slate-100">
                {sipPreview.fileName}
              </span>
              <button
                type="button"
                onClick={() => triggerDownloadDataUrl(sipPreview.dataUrl, sipPreview.fileName)}
                className="inline-flex min-h-[40px] shrink-0 items-center gap-1.5 rounded-lg bg-pintu-primary px-3.5 py-1.5 text-xs font-semibold text-pintu-on-primary hover:bg-pintu-secondary sm:min-h-0"
              >
                <Download className="h-3.5 w-3.5 shrink-0" />
                Unduh Dokumen
              </button>
            </div>

            {sipPreview.dataUrl.startsWith('data:image/') ? (
              <div className="overflow-hidden rounded-xl border border-[#E5EAF1] bg-slate-100 dark:border-[#1E3557] dark:bg-[#091830]">
                <img
                  src={sipPreview.dataUrl}
                  alt={sipPreview.fileName}
                  loading="lazy"
                  decoding="async"
                  className="mx-auto max-h-[60vh] w-auto object-contain"
                />
              </div>
            ) : sipPreview.dataUrl.startsWith('data:application/pdf') ? (
              <iframe
                src={sipPreview.dataUrl}
                title={sipPreview.fileName}
                className="h-[60vh] w-full rounded-xl border border-[#E5EAF1] dark:border-[#1E3557]"
              />
            ) : (
              <p className="rounded-xl border border-[#E5EAF1] bg-[#F8FAFC] p-6 text-center text-xs text-slate-600 dark:border-[#1E3557] dark:bg-[#091830] dark:text-slate-300">
                Pratinjau langsung tidak tersedia untuk format berkas ini. Silakan tekan tombol{' '}
                <strong>Unduh Dokumen</strong> di atas.
              </p>
            )}
          </div>
        )}
      </ModalShell>
    </div>
  );
};

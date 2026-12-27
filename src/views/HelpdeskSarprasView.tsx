import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  BarChart3,
  BellRing,
  Camera,
  CheckCircle2,
  ClipboardList,
  Clock,
  Eye,
  MessageCircle,
  PieChart,
  Plus,
  RotateCcw,
  Search,
  Trash2,
  Volume2,
  VolumeX,
  Wrench,
  X,
} from 'lucide-react';
import { ModalShell, PaginationControls, StatusLabel } from '../components/CommonUI';
import {
  FORM_INPUT_CLASS,
  FORM_LABEL_CLASS,
  FORM_SELECT_CLASS,
  FORM_TEXTAREA_CLASS,
  FormStepper,
  SegmentedChoice,
} from '../components/FormStepper';
import { usePintu } from '../context/PintuContext';
import { useWebPush } from '../hooks/useWebPush';
import { callPintuApi } from '../services/pintuApi';
import type {
  HelpdeskKategori,
  HelpdeskPrioritas,
  HelpdeskSarprasTicket,
  HelpdeskStatus,
} from '../types/pintu';
import { formatTanggalIndo, paginateList } from '../utils/formatters';
import { compressPhotoFileToWebp } from '../utils/pdfSource';
import { hasRole } from '../utils/rbac';

const HELPDESK_CATEGORIES: HelpdeskKategori[] = [
  'Gedung & Bangunan',
  'AC & Pendingin',
  'Listrik & Penerangan',
  'Rumah Dinas',
  'Air & Sanitasi',
  'Jaringan & Sarana Lainnya',
];

const HELPDESK_PRIORITIES: HelpdeskPrioritas[] = ['Normal', 'Mendesak', 'Darurat'];

const HELPDESK_STATUSES: HelpdeskStatus[] = [
  'Baru',
  'Diproses',
  'Menunggu Suku Cadang',
  'Selesai',
  'Ditolak',
];

type StatusFilterOption = 'Semua' | 'Dalam Penanganan' | HelpdeskStatus;

const STATUS_FILTER_TABS: ReadonlyArray<{ value: StatusFilterOption; label: string }> = [
  { value: 'Semua', label: 'Semua' },
  { value: 'Baru', label: 'Menunggu (Baru)' },
  { value: 'Dalam Penanganan', label: 'Dalam Penanganan' },
  { value: 'Diproses', label: 'Diproses' },
  { value: 'Menunggu Suku Cadang', label: 'Menunggu Suku Cadang' },
  { value: 'Selesai', label: 'Selesai' },
  { value: 'Ditolak', label: 'Ditolak' },
];

function formatWaLink(raw: string): string {
  const digits = String(raw || '').replace(/[^0-9]/g, '');
  if (!digits) return '';
  if (digits.startsWith('0')) return `62${digits.slice(1)}`;
  if (digits.startsWith('8')) return `62${digits}`;
  return digits;
}

export const HelpdeskSarprasView: React.FC = () => {
  const {
    snapshot,
    currentUser,
    token,
    performAction,
    notify,
    pendingFocusRecordId,
    clearPendingFocusRecordId,
  } = usePintu();
  const canSubmitHelpdesk = hasRole(currentUser, 'Pegawai', 'Pimpinan Tingkat 1', 'Pimpinan Tingkat 2');
  const canConfirmHelpdesk = hasRole(currentUser, 'Pelaksana TURT');
  const webPush = useWebPush();

  const tickets = useMemo(
    () =>
      [...(snapshot.helpdeskSarpras || [])].sort((a, b) =>
        String(b.createdAt || '').localeCompare(String(a.createdAt || '')),
      ),
    [snapshot.helpdeskSarpras],
  );

  const unitMap = useMemo(
    () => new Map(snapshot.unitKerja.map((u) => [u.unitId, u.namaUnit])),
    [snapshot.unitKerja],
  );

  // Filters & Pagination
  const [statusFilter, setStatusFilter] = useState<StatusFilterOption>('Semua');
  const [kategoriFilter, setKategoriFilter] = useState<'Semua' | HelpdeskKategori>('Semua');
  const [prioritasFilter, setPrioritasFilter] = useState<'Semua' | HelpdeskPrioritas>('Semua');
  const [onlyMine, setOnlyMine] = useState(false);
  const [searchText, setSearchText] = useState('');
  const [page, setPage] = useState(1);

  // Create Ticket Modal State
  const [formOpen, setFormOpen] = useState(false);
  const [ticketStep, setTicketStep] = useState(0);
  const [ticketMaxStep, setTicketMaxStep] = useState(0);
  const [kategori, setKategori] = useState<HelpdeskKategori>('AC & Pendingin');
  const [prioritas, setPrioritas] = useState<HelpdeskPrioritas>('Normal');
  const [rumdinId, setRumdinId] = useState('');
  const [lokasi, setLokasi] = useState('');
  const [judul, setJudul] = useState('');
  const [deskripsi, setDeskripsi] = useState('');
  const [noWaPelapor, setNoWaPelapor] = useState(currentUser?.noWa || '');
  const [fotoNama, setFotoNama] = useState('');
  const [fotoDataUrl, setFotoDataUrl] = useState('');
  const [submitting, setSubmitting] = useState(false);

  // Detail & Tindak Lanjut Modal State
  const [selectedTicket, setSelectedTicket] = useState<HelpdeskSarprasTicket | null>(null);
  const [editStatus, setEditStatus] = useState<HelpdeskStatus>('Diproses');
  const [editPetugas, setEditPetugas] = useState('');
  const [editEstimasi, setEditEstimasi] = useState('');
  const [editCatatan, setEditCatatan] = useState('');
  const [savingUpdate, setSavingUpdate] = useState(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [loadedPrivateFotoUrl, setLoadedPrivateFotoUrl] = useState('');
  const [loadingPrivateFoto, setLoadingPrivateFoto] = useState(false);

  useEffect(() => {
    setNoWaPelapor((prev) => prev || currentUser?.noWa || '');
  }, [currentUser?.noWa]);

  useEffect(() => {
    if (!pendingFocusRecordId) return;
    const matched = tickets.find((t) => t.tiketId === pendingFocusRecordId);
    if (matched) {
      setSelectedTicket(matched);
      clearPendingFocusRecordId();
    }
  }, [pendingFocusRecordId, tickets, clearPendingFocusRecordId]);

  useEffect(() => {
    if (!selectedTicket) {
      setLoadedPrivateFotoUrl('');
      setLoadingPrivateFoto(false);
      setConfirmDeleteId(null);
      return;
    }
    setEditStatus(selectedTicket.status);
    setEditPetugas(selectedTicket.namaPetugas || currentUser?.nama || '');
    setEditEstimasi(selectedTicket.estimasiSelesai || '');
    setEditCatatan(selectedTicket.catatanPenanganan || '');
    setConfirmDeleteId(null);

    if (selectedTicket.fotoDataUrl) {
      setLoadedPrivateFotoUrl(selectedTicket.fotoDataUrl);
      setLoadingPrivateFoto(false);
      return;
    }
    if (selectedTicket.fotoDriveId && token) {
      let active = true;
      setLoadingPrivateFoto(true);
      callPintuApi<{ dataUrl?: string }>(
        'getPrivateFile',
        { fileId: selectedTicket.fotoDriveId },
        token,
      )
        .then((res) => {
          if (active && res?.dataUrl) setLoadedPrivateFotoUrl(res.dataUrl);
        })
        .catch(() => {
          if (active) setLoadedPrivateFotoUrl('');
        })
        .finally(() => {
          if (active) setLoadingPrivateFoto(false);
        });
      return () => {
        active = false;
      };
    }
    setLoadedPrivateFotoUrl('');
    setLoadingPrivateFoto(false);
  }, [selectedTicket, currentUser?.nama, token]);

  const counts = useMemo(() => {
    const byStatus: Record<HelpdeskStatus, number> = {
      Baru: 0,
      Diproses: 0,
      'Menunggu Suku Cadang': 0,
      Selesai: 0,
      Ditolak: 0,
    };
    for (const t of tickets) {
      byStatus[t.status] = (byStatus[t.status] || 0) + 1;
    }
    const activeHandling = byStatus.Diproses + byStatus['Menunggu Suku Cadang'];
    return {
      total: tickets.length,
      baru: byStatus.Baru,
      activeHandling,
      selesai: byStatus.Selesai,
      byStatus,
    };
  }, [tickets]);

  const statusChartData = useMemo(() => {
    const total = counts.total;
    const rawBuckets: Array<{
      key: StatusFilterOption;
      label: string;
      hint: string;
      count: number;
      color: string;
      dotClass: string;
      textClass: string;
    }> = [
      {
        key: 'Baru',
        label: 'Menunggu',
        hint: 'Laporan baru menunggu respon TURT',
        count: counts.baru,
        color: '#D97706',
        dotClass: 'bg-amber-500',
        textClass: 'text-amber-700 dark:text-amber-300',
      },
      {
        key: 'Dalam Penanganan',
        label: 'Diproses',
        hint: 'Sedang ditangani / tunggu suku cadang',
        count: counts.activeHandling,
        color: '#2563EB',
        dotClass: 'bg-blue-600',
        textClass: 'text-blue-700 dark:text-blue-300',
      },
      {
        key: 'Selesai',
        label: 'Selesai',
        hint: 'Perbaikan telah tuntas',
        count: counts.selesai,
        color: '#16A34A',
        dotClass: 'bg-emerald-600',
        textClass: 'text-emerald-700 dark:text-emerald-300',
      },
    ];

    if (counts.byStatus.Ditolak > 0) {
      rawBuckets.push({
        key: 'Ditolak',
        label: 'Ditolak',
        hint: 'Tidak dapat diproses / duplikat',
        count: counts.byStatus.Ditolak,
        color: '#DC2626',
        dotClass: 'bg-rose-600',
        textClass: 'text-rose-700 dark:text-rose-300',
      });
    }

    const buckets = rawBuckets.map((b) => ({
      ...b,
      pct: total > 0 ? Math.round((b.count / total) * 100) : 0,
    }));

    const radius = 64;
    const circumference = 2 * Math.PI * radius;
    let cumulative = 0;
    const segments =
      total === 0
        ? []
        : buckets
            .filter((b) => b.count > 0)
            .map((b) => {
              const fraction = b.count / total;
              const segmentLen = fraction * circumference;
              const dashOffset = -cumulative * circumference;
              cumulative += fraction;
              return {
                ...b,
                dashArray: `${segmentLen} ${circumference}`,
                dashOffset,
              };
            });

    const activeBucket =
      buckets.find(
        (b) =>
          b.key === statusFilter ||
          (b.key === 'Dalam Penanganan' &&
            (statusFilter === 'Diproses' || statusFilter === 'Menunggu Suku Cadang')),
      ) || null;

    const completionRate = total > 0 ? Math.round((counts.selesai / total) * 100) : 0;

    return {
      total,
      radius,
      buckets,
      segments,
      activeBucket,
      completionRate,
    };
  }, [counts, statusFilter]);

  const categoryBreakdown = useMemo(() => {
    const totalAll = tickets.length;
    return HELPDESK_CATEGORIES.map((kat) => {
      const group = tickets.filter((t) => t.kategori === kat);
      const menunggu = group.filter((t) => t.status === 'Baru').length;
      const diproses = group.filter(
        (t) => t.status === 'Diproses' || t.status === 'Menunggu Suku Cadang',
      ).length;
      const selesai = group.filter((t) => t.status === 'Selesai').length;
      const total = group.length;
      const pct = totalAll > 0 ? Math.round((total / totalAll) * 100) : 0;
      return {
        kategori: kat,
        total,
        menunggu,
        diproses,
        selesai,
        pct,
      };
    }).sort((a, b) => b.total - a.total);
  }, [tickets]);

  const filteredTickets = useMemo(() => {
    const q = searchText.trim().toLowerCase();
    return tickets.filter((t) => {
      if (statusFilter === 'Dalam Penanganan') {
        if (t.status !== 'Diproses' && t.status !== 'Menunggu Suku Cadang') return false;
      } else if (statusFilter !== 'Semua' && t.status !== statusFilter) {
        return false;
      }
      if (kategoriFilter !== 'Semua' && t.kategori !== kategoriFilter) return false;
      if (prioritasFilter !== 'Semua' && t.prioritas !== prioritasFilter) return false;
      if (onlyMine && currentUser && t.pelaporId !== currentUser.userId) return false;
      if (q) {
        const hay = `${t.nomorTiket} ${t.judul} ${t.deskripsi} ${t.lokasi} ${t.kategori} ${t.namaPelapor} ${t.namaPetugas || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [tickets, statusFilter, kategoriFilter, prioritasFilter, onlyMine, currentUser, searchText]);

  const hasActiveFilter =
    statusFilter !== 'Semua' ||
    kategoriFilter !== 'Semua' ||
    prioritasFilter !== 'Semua' ||
    onlyMine ||
    searchText.trim() !== '';

  const resetFilters = () => {
    setStatusFilter('Semua');
    setKategoriFilter('Semua');
    setPrioritasFilter('Semua');
    setOnlyMine(false);
    setSearchText('');
    setPage(1);
  };

  const paged = paginateList(filteredTickets, page, 10);

  const handlePhotoSelect = async (file?: File | null) => {
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      notify('error', 'Lampiran foto harus berupa gambar (JPG, PNG, atau WebP).');
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      notify('error', 'Ukuran foto awal maksimal 5 MB.');
      return;
    }
    try {
      const compressedWebp = await compressPhotoFileToWebp(file, 1280);
      const baseName = file.name.replace(/\.[^.]+$/, '') || 'helpdesk_foto';
      setFotoNama(`${baseName}.webp`);
      setFotoDataUrl(compressedWebp);
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Gagal memproses gambar lampiran.');
    }
  };

  const resetCreateForm = () => {
    setKategori('AC & Pendingin');
    setPrioritas('Normal');
    setRumdinId('');
    setLokasi('');
    setJudul('');
    setDeskripsi('');
    setNoWaPelapor(currentUser?.noWa || '');
    setFotoNama('');
    setFotoDataUrl('');
    setTicketStep(0);
    setTicketMaxStep(0);
  };

  const handleNextTicketStep = () => {
    if (!lokasi.trim()) {
      notify('error', 'Lokasi spesifik kerusakan wajib diisi terlebih dahulu.');
      return;
    }
    setTicketStep(1);
    setTicketMaxStep(1);
  };

  const handleSubmitTicket = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!lokasi.trim() || !judul.trim() || !deskripsi.trim()) {
      notify('error', 'Lokasi, judul keluhan, dan deskripsi kerusakan wajib diisi.');
      return;
    }
    setSubmitting(true);
    try {
      await performAction('createHelpdeskSarpras', {
        kategori,
        prioritas,
        rumdinId: kategori === 'Rumah Dinas' ? rumdinId : '',
        lokasi: lokasi.trim(),
        judul: judul.trim(),
        deskripsi: deskripsi.trim(),
        noWaPelapor: noWaPelapor.trim(),
        fotoNama,
        fotoDataUrl,
      });
      notify('success', 'Laporan kerusakan sarpras berhasil dikirim ke Bagian Umum / TURT.');
      setFormOpen(false);
      resetCreateForm();
      setPage(1);
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Gagal mengirim laporan Helpdesk Sarpras.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleSaveStatusUpdate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedTicket) return;
    setSavingUpdate(true);
    try {
      const updated = (await performAction('updateHelpdeskSarprasStatus', {
        tiketId: selectedTicket.tiketId,
        status: editStatus,
        namaPetugas: editPetugas.trim() || currentUser?.nama || '',
        estimasiSelesai: editEstimasi.trim(),
        catatanPenanganan: editCatatan.trim(),
      })) as HelpdeskSarprasTicket;
      setSelectedTicket(updated);
      notify('success', `Status tiket ${selectedTicket.nomorTiket} diperbarui menjadi ${editStatus}.`);
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Gagal memperbarui tindak lanjut tiket.');
    } finally {
      setSavingUpdate(false);
    }
  };

  const handleDeleteTicket = async (tiket: HelpdeskSarprasTicket) => {
    setDeleting(true);
    try {
      await performAction('deleteHelpdeskSarpras', { tiketId: tiket.tiketId });
      notify('success', `Tiket ${tiket.nomorTiket} berhasil dihapus.`);
      setSelectedTicket(null);
      setConfirmDeleteId(null);
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Gagal menghapus tiket Helpdesk Sarpras.');
    } finally {
      setDeleting(false);
    }
  };

  const canDeleteSelected = Boolean(
    selectedTicket &&
      (canConfirmHelpdesk ||
        (canSubmitHelpdesk &&
          selectedTicket.pelaporId === currentUser?.userId &&
          selectedTicket.status === 'Baru')),
  );

  return (
    <div className="space-y-5">
      {/* Header Banner */}
      <div className="flex flex-col gap-4 rounded-xl border border-[#E5EAF1] bg-white p-5 sm:flex-row sm:items-center sm:justify-between dark:border-[#1E3557] dark:bg-[#0C1E3A]">
        <div className="min-w-0 flex-1">
          <h1 className="font-display text-xl font-bold text-slate-900 dark:text-white">
            Helpdesk Perbaikan Sarpras
          </h1>
          <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
            Pelaporan kerusakan sarpras oleh Pegawai / Pimpinan Tingkat 1 &amp; 2 serta konfirmasi tindak lanjut perbaikan oleh Pelaksana TURT
          </p>
        </div>
        {canSubmitHelpdesk && (
          <button
            type="button"
            onClick={() => setFormOpen(true)}
            className="inline-flex min-h-[40px] shrink-0 items-center justify-center gap-2 self-start rounded-lg bg-pintu-primary px-4 py-2 text-xs font-semibold whitespace-nowrap text-pintu-on-primary transition hover:bg-pintu-secondary sm:min-h-0 sm:self-auto"
          >
            <Plus className="h-4 w-4 shrink-0 text-pintu-accent" />
            Lapor Kerusakan
          </button>
        )}
      </div>

      {/* Pelaksana TURT Push Notification Status & Quick Activation */}
      {canConfirmHelpdesk && webPush.supported && (
        <div className="flex flex-col gap-3 rounded-xl border border-[#E5EAF1] bg-white px-4 py-3 sm:flex-row sm:items-center sm:justify-between dark:border-[#1E3557] dark:bg-[#0C1E3A]">
          <div className="flex min-w-0 items-start gap-2.5 sm:items-center">
            <BellRing
              className={`mt-0.5 h-4 w-4 shrink-0 sm:mt-0 ${
                webPush.isSubscribed
                  ? 'text-emerald-600 dark:text-emerald-400'
                  : 'text-amber-600 dark:text-amber-400'
              }`}
            />
            <div className="min-w-0 text-xs">
              {webPush.isSubscribed ? (
                <p className="font-medium text-slate-800 dark:text-slate-100">
                  Push Notifikasi Helpdesk Sarpras aktif untuk Pelaksana TURT — laporan kerusakan baru &amp; pengingat tiket dikirim otomatis ke perangkat ini.
                </p>
              ) : webPush.iosNeedsInstall ? (
                <p className="font-medium text-slate-700 dark:text-slate-200">
                  Di iPhone/iPad, pasang PINTU ke Layar Utama (Share → Add to Home Screen) untuk mengaktifkan Push Notifikasi Helpdesk Sarpras bagi Pelaksana TURT.
                </p>
              ) : webPush.permission === 'denied' ? (
                <p className="font-medium text-rose-700 dark:text-rose-300">
                  Izin notifikasi browser diblokir. Izinkan notifikasi di pengaturan situs agar Pelaksana TURT dapat menerima Push Notifikasi Helpdesk Sarpras.
                </p>
              ) : (
                <p className="font-medium text-slate-700 dark:text-slate-200">
                  Aktifkan Push Notifikasi perangkat agar Pelaksana TURT langsung mendapat peringatan saat ada laporan kerusakan atau tiket mendesak.
                </p>
              )}
            </div>
          </div>

          {!webPush.iosNeedsInstall && webPush.permission !== 'denied' && (
            <div className="flex shrink-0 flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => webPush.toggleSound()}
                title={webPush.soundEnabled ? 'Senyapkan suara notifikasi' : 'Aktifkan suara notifikasi'}
                className="inline-flex min-h-[34px] items-center gap-1.5 rounded-lg border border-[#E5EAF1] bg-[#F8FAFC] px-3 py-1.5 text-[11px] font-semibold whitespace-nowrap text-slate-700 transition hover:bg-slate-100 sm:min-h-0 dark:border-[#1E3557] dark:bg-[#091830] dark:text-slate-200 dark:hover:bg-[#102648]"
              >
                {webPush.soundEnabled ? (
                  <>
                    <Volume2 className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
                    Suara Aktif
                  </>
                ) : (
                  <>
                    <VolumeX className="h-3.5 w-3.5 text-slate-400" />
                    Suara Senyap
                  </>
                )}
              </button>
              {webPush.isSubscribed ? (
                <button
                  type="button"
                  disabled={webPush.busy}
                  onClick={() => void webPush.sendTestPush()}
                  className="min-h-[34px] rounded-lg border border-[#E5EAF1] bg-[#F8FAFC] px-3 py-1.5 text-[11px] font-semibold whitespace-nowrap text-slate-700 transition hover:bg-slate-100 disabled:opacity-50 sm:min-h-0 dark:border-[#1E3557] dark:bg-[#091830] dark:text-slate-200 dark:hover:bg-[#102648]"
                >
                  {webPush.busy ? 'Mengirim...' : 'Kirim Uji Push'}
                </button>
              ) : (
                <button
                  type="button"
                  disabled={webPush.busy}
                  onClick={() => void webPush.enablePush()}
                  className="min-h-[36px] rounded-lg bg-pintu-primary px-3.5 py-1.5 text-[11px] font-semibold whitespace-nowrap text-pintu-on-primary transition hover:bg-pintu-secondary disabled:opacity-50 sm:min-h-0"
                >
                  {webPush.busy ? 'Mengaktifkan...' : 'Aktifkan Notifikasi Push'}
                </button>
              )}
            </div>
          )}
        </div>
      )}

      {/* KPI Summary Strip */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <div className="rounded-xl border border-[#E5EAF1] bg-white p-4 dark:border-[#1E3557] dark:bg-[#0C1E3A]">
          <div className="flex items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
            <span>Total Laporan</span>
            <ClipboardList className="h-4 w-4 shrink-0 text-pintu-ink dark:text-pintu-accent-dark" />
          </div>
          <p className="font-mono-tabular mt-2 text-2xl font-bold text-slate-900 dark:text-white">
            {counts.total}
          </p>
          <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">Tiket terekam</p>
        </div>

        <div className="rounded-xl border border-[#E5EAF1] bg-white p-4 dark:border-[#1E3557] dark:bg-[#0C1E3A]">
          <div className="flex items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
            <span>Laporan Baru</span>
            <AlertTriangle className="h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />
          </div>
          <p className="font-mono-tabular mt-2 text-2xl font-bold text-amber-700 dark:text-amber-300">
            {counts.baru}
          </p>
          <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">Menunggu respon TURT</p>
        </div>

        <div className="rounded-xl border border-[#E5EAF1] bg-white p-4 dark:border-[#1E3557] dark:bg-[#0C1E3A]">
          <div className="flex items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
            <span>Dalam Penanganan</span>
            <Wrench className="h-4 w-4 shrink-0 text-blue-600 dark:text-blue-400" />
          </div>
          <p className="font-mono-tabular mt-2 text-2xl font-bold text-blue-700 dark:text-blue-300">
            {counts.activeHandling}
          </p>
          <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">Diproses / tunggu suku cadang</p>
        </div>

        <div className="rounded-xl border border-[#E5EAF1] bg-white p-4 dark:border-[#1E3557] dark:bg-[#0C1E3A]">
          <div className="flex items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
            <span>Perbaikan Selesai</span>
            <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
          </div>
          <p className="font-mono-tabular mt-2 text-2xl font-bold text-emerald-700 dark:text-emerald-300">
            {counts.selesai}
          </p>
          <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">Tuntas ditangani</p>
        </div>
      </div>

      {/* Executive Monitoring Charts: Status Summary & Category Breakdown */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        {/* Donut Chart: Ringkasan Status Tiket */}
        <div className="min-w-0 rounded-xl border border-[#E5EAF1] bg-white p-4 sm:p-5 dark:border-[#1E3557] dark:bg-[#0C1E3A]">
          <div className="mb-4 flex items-start justify-between gap-2">
            <div>
              <h2 className="flex items-center gap-2 font-display text-base font-semibold text-slate-900 dark:text-white">
                <PieChart className="h-4 w-4 shrink-0 text-pintu-ink dark:text-pintu-accent-dark" />
                Ringkasan Status Tiket Helpdesk
              </h2>
              <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                Ketuk segmen atau status untuk memfilter daftar tiket di bawah
              </p>
            </div>
            {statusFilter !== 'Semua' && (
              <button
                type="button"
                onClick={() => {
                  setStatusFilter('Semua');
                  setPage(1);
                }}
                className="min-h-[32px] shrink-0 rounded-lg border border-[#E5EAF1] px-2.5 py-1 text-[11px] font-semibold text-slate-600 transition hover:bg-slate-50 dark:border-[#1E3557] dark:text-slate-300 dark:hover:bg-slate-800"
              >
                Semua Status
              </button>
            )}
          </div>

          {statusChartData.total === 0 ? (
            <div className="rounded-xl border border-dashed border-[#E5EAF1] py-10 text-center text-xs text-slate-500 dark:border-[#1E3557] dark:text-slate-400">
              Belum ada data tiket helpdesk untuk divisualisasikan.
            </div>
          ) : (
            <div className="flex flex-col items-center gap-5 sm:flex-row sm:items-center">
              <div className="relative flex h-44 w-44 shrink-0 items-center justify-center">
                <svg viewBox="0 0 180 180" className="h-full w-full -rotate-90" aria-label="Grafik ringkasan status tiket helpdesk">
                  <circle
                    cx="90"
                    cy="90"
                    r={statusChartData.radius}
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="22"
                    className="text-slate-100 dark:text-slate-800"
                  />
                  {statusChartData.segments.map((seg) => {
                    const isSelected = statusChartData.activeBucket?.key === seg.key;
                    const isDimmed = Boolean(statusChartData.activeBucket && !isSelected);
                    return (
                      <circle
                        key={seg.key}
                        cx="90"
                        cy="90"
                        r={statusChartData.radius}
                        fill="none"
                        stroke={seg.color}
                        strokeWidth={isSelected ? 26 : 22}
                        strokeDasharray={seg.dashArray}
                        strokeDashoffset={seg.dashOffset}
                        strokeLinecap="butt"
                        opacity={isDimmed ? 0.25 : 1}
                        className="cursor-pointer transition-all duration-200"
                        onClick={() => {
                          setStatusFilter((prev) => (prev === seg.key ? 'Semua' : seg.key));
                          setPage(1);
                        }}
                      />
                    );
                  })}
                </svg>

                <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center px-5 text-center">
                  {statusChartData.activeBucket ? (
                    <>
                      <span className="font-mono-tabular text-2xl font-bold text-slate-900 dark:text-white">
                        {statusChartData.activeBucket.pct}%
                      </span>
                      <span className="mt-0.5 text-[11px] font-semibold text-slate-700 dark:text-slate-200">
                        {statusChartData.activeBucket.label}
                      </span>
                      <span className="font-mono-tabular text-[10px] text-slate-500 dark:text-slate-400">
                        {statusChartData.activeBucket.count} tiket
                      </span>
                    </>
                  ) : (
                    <>
                      <span className="font-mono-tabular text-2xl font-bold text-slate-900 dark:text-white">
                        {statusChartData.total}
                      </span>
                      <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                        Total Tiket
                      </span>
                      <span className="font-mono-tabular text-[10px] font-semibold text-emerald-700 dark:text-emerald-300">
                        {statusChartData.completionRate}% selesai
                      </span>
                    </>
                  )}
                </div>
              </div>

              <div className="w-full min-w-0 flex-1 space-y-2">
                {statusChartData.buckets.map((bucket) => {
                  const isActive = statusChartData.activeBucket?.key === bucket.key;
                  return (
                    <button
                      key={bucket.key}
                      type="button"
                      onClick={() => {
                        setStatusFilter((prev) => (prev === bucket.key ? 'Semua' : bucket.key));
                        setPage(1);
                      }}
                      className={`flex w-full items-center justify-between gap-3 rounded-lg border px-3 py-2 text-left transition ${
                        isActive
                          ? 'border-pintu-primary bg-[#F4F8FC] dark:border-pintu-accent dark:bg-[#102648]'
                          : 'border-[#E5EAF1] bg-[#F8FAFC] hover:bg-slate-100/80 dark:border-[#1E3557] dark:bg-[#091830] dark:hover:bg-[#102648]/60'
                      }`}
                    >
                      <div className="flex min-w-0 items-center gap-2.5">
                        <span className={`h-2.5 w-2.5 shrink-0 rounded-full ${bucket.dotClass}`} />
                        <div className="min-w-0">
                          <p className="text-xs font-semibold text-slate-900 dark:text-white">
                            {bucket.label}
                          </p>
                          <p className="truncate text-[10px] text-slate-500 dark:text-slate-400">
                            {bucket.hint}
                          </p>
                        </div>
                      </div>
                      <div className="shrink-0 text-right">
                        <p className={`font-mono-tabular text-xs font-bold ${bucket.textClass}`}>
                          {bucket.count} tiket
                        </p>
                        <p className="font-mono-tabular text-[10px] text-slate-500 dark:text-slate-400">
                          {bucket.pct}%
                        </p>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </div>

        {/* Horizontal Progress Breakdown: Kategori Kerusakan */}
        <div className="min-w-0 rounded-xl border border-[#E5EAF1] bg-white p-4 sm:p-5 dark:border-[#1E3557] dark:bg-[#0C1E3A]">
          <div className="mb-4 flex items-start justify-between gap-2">
            <div>
              <h2 className="flex items-center gap-2 font-display text-base font-semibold text-slate-900 dark:text-white">
                <BarChart3 className="h-4 w-4 shrink-0 text-pintu-ink dark:text-pintu-accent-dark" />
                Sebaran Laporan per Kategori Sarpras
              </h2>
              <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                Ketuk kategori untuk melihat laporan terkait secara cepat
              </p>
            </div>
            {kategoriFilter !== 'Semua' && (
              <button
                type="button"
                onClick={() => {
                  setKategoriFilter('Semua');
                  setPage(1);
                }}
                className="min-h-[32px] shrink-0 rounded-lg border border-[#E5EAF1] px-2.5 py-1 text-[11px] font-semibold text-slate-600 transition hover:bg-slate-50 dark:border-[#1E3557] dark:text-slate-300 dark:hover:bg-slate-800"
              >
                Semua Kategori
              </button>
            )}
          </div>

          {tickets.length === 0 ? (
            <div className="rounded-xl border border-dashed border-[#E5EAF1] py-10 text-center text-xs text-slate-500 dark:border-[#1E3557] dark:text-slate-400">
              Belum ada distribusi kategori kerusakan yang terekam.
            </div>
          ) : (
            <div className="space-y-2.5">
              {categoryBreakdown.map((item) => {
                const isSelected = kategoriFilter === item.kategori;
                const menungguW = item.total > 0 ? (item.menunggu / item.total) * 100 : 0;
                const diprosesW = item.total > 0 ? (item.diproses / item.total) * 100 : 0;
                const selesaiW = item.total > 0 ? (item.selesai / item.total) * 100 : 0;
                return (
                  <button
                    key={item.kategori}
                    type="button"
                    onClick={() => {
                      setKategoriFilter((prev) => (prev === item.kategori ? 'Semua' : item.kategori));
                      setPage(1);
                    }}
                    className={`block w-full rounded-lg border px-3 py-2 text-left transition ${
                      isSelected
                        ? 'border-pintu-primary bg-[#F4F8FC] dark:border-pintu-accent dark:bg-[#102648]'
                        : 'border-transparent hover:bg-slate-50 dark:hover:bg-[#102648]/40'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span className="truncate font-semibold text-slate-800 dark:text-slate-100">
                        {item.kategori}
                      </span>
                      <span className="font-mono-tabular shrink-0 text-[11px] text-slate-600 dark:text-slate-300">
                        <strong className="text-slate-900 dark:text-white">{item.total}</strong> ({item.pct}%)
                      </span>
                    </div>

                    <div className="mt-1.5 flex h-2 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                      {item.total > 0 && (
                        <>
                          {menungguW > 0 && (
                            <div
                              style={{ width: `${menungguW}%` }}
                              className="h-full bg-amber-500 transition-all"
                              title={`Menunggu: ${item.menunggu}`}
                            />
                          )}
                          {diprosesW > 0 && (
                            <div
                              style={{ width: `${diprosesW}%` }}
                              className="h-full bg-blue-600 transition-all"
                              title={`Diproses: ${item.diproses}`}
                            />
                          )}
                          {selesaiW > 0 && (
                            <div
                              style={{ width: `${selesaiW}%` }}
                              className="h-full bg-emerald-600 transition-all"
                              title={`Selesai: ${item.selesai}`}
                            />
                          )}
                        </>
                      )}
                    </div>

                    {item.total > 0 && (
                      <div className="font-mono-tabular mt-1 flex flex-wrap gap-x-3 text-[10px] text-slate-500 dark:text-slate-400">
                        <span className="text-amber-700 dark:text-amber-300">
                          Menunggu {item.menunggu}
                        </span>
                        <span className="text-blue-700 dark:text-blue-300">
                          Diproses {item.diproses}
                        </span>
                        <span className="text-emerald-700 dark:text-emerald-300">
                          Selesai {item.selesai}
                        </span>
                      </div>
                    )}
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* Ticket List Panel */}
      <div className="space-y-4 rounded-xl border border-[#E5EAF1] bg-white p-4 sm:p-5 dark:border-[#1E3557] dark:bg-[#0C1E3A]">
        {/* Segmented Status Tabs */}
        <div className="flex flex-wrap items-center gap-1 rounded-lg bg-[#F3F5F9] p-1 dark:bg-[#091830]">
          {STATUS_FILTER_TABS.map((tab) => {
            const active = statusFilter === tab.value;
            const count =
              tab.value === 'Semua'
                ? counts.total
                : tab.value === 'Dalam Penanganan'
                  ? counts.activeHandling
                  : counts.byStatus[tab.value] || 0;
            return (
              <button
                key={tab.value}
                type="button"
                onClick={() => {
                  setStatusFilter(tab.value);
                  setPage(1);
                }}
                className={`min-h-[36px] rounded-md px-2.5 py-1 text-xs font-medium whitespace-nowrap transition sm:min-h-0 ${
                  active
                    ? 'bg-pintu-primary text-pintu-on-primary shadow-xs dark:bg-pintu-accent dark:text-pintu-on-accent'
                    : 'text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white'
                }`}
              >
                {tab.label}
                <span className="font-mono-tabular ml-1 opacity-80">({count})</span>
              </button>
            );
          })}
        </div>

        {/* Search & Filters */}
        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:flex lg:flex-wrap lg:items-center">
          <div className="relative min-w-0 sm:col-span-2 lg:min-w-[220px] lg:flex-1">
            <Search className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={searchText}
              onChange={(e) => {
                setSearchText(e.target.value);
                setPage(1);
              }}
              aria-label="Cari tiket helpdesk sarpras"
              placeholder="Cari nomor tiket, keluhan, lokasi, atau pelapor..."
              className="min-h-[40px] w-full rounded-lg border border-[#E5EAF1] bg-[#F8FAFC] py-2 pr-8 pl-9 text-xs text-slate-900 sm:min-h-0 dark:border-[#1E3557] dark:bg-[#091830] dark:text-white"
            />
            {searchText && (
              <button
                type="button"
                onClick={() => {
                  setSearchText('');
                  setPage(1);
                }}
                aria-label="Hapus pencarian"
                className="absolute top-1/2 right-2.5 -translate-y-1/2 rounded p-0.5 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>

          <select
            value={kategoriFilter}
            onChange={(e) => {
              setKategoriFilter(e.target.value as 'Semua' | HelpdeskKategori);
              setPage(1);
            }}
            aria-label="Filter kategori sarpras"
            className="min-h-[40px] rounded-lg border border-[#E5EAF1] bg-white px-3 py-2 text-xs text-slate-900 sm:min-h-0 lg:w-52 dark:border-[#1E3557] dark:bg-[#091830] dark:text-white"
          >
            <option value="Semua">Semua Kategori</option>
            {HELPDESK_CATEGORIES.map((kat) => (
              <option key={kat} value={kat}>
                {kat}
              </option>
            ))}
          </select>

          <select
            value={prioritasFilter}
            onChange={(e) => {
              setPrioritasFilter(e.target.value as 'Semua' | HelpdeskPrioritas);
              setPage(1);
            }}
            aria-label="Filter prioritas kerusakan"
            className="min-h-[40px] rounded-lg border border-[#E5EAF1] bg-white px-3 py-2 text-xs text-slate-900 sm:min-h-0 lg:w-40 dark:border-[#1E3557] dark:bg-[#091830] dark:text-white"
          >
            <option value="Semua">Semua Prioritas</option>
            {HELPDESK_PRIORITIES.map((p) => (
              <option key={p} value={p}>
                {p}
              </option>
            ))}
          </select>

          {canSubmitHelpdesk && (
            <button
              type="button"
              onClick={() => {
                setOnlyMine((v) => !v);
                setPage(1);
              }}
              className={`min-h-[40px] rounded-lg border px-3 py-2 text-xs font-medium whitespace-nowrap transition sm:min-h-0 ${
                onlyMine
                  ? 'border-pintu-primary bg-pintu-primary/10 text-pintu-ink dark:border-pintu-accent dark:bg-pintu-accent/15 dark:text-pintu-accent'
                  : 'border-[#E5EAF1] bg-[#F8FAFC] text-slate-700 hover:bg-slate-100 dark:border-[#1E3557] dark:bg-[#091830] dark:text-slate-200 dark:hover:bg-slate-800'
              }`}
            >
              Laporan Saya
            </button>
          )}

          {hasActiveFilter && (
            <button
              type="button"
              onClick={resetFilters}
              className="inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-lg border border-[#E5EAF1] bg-[#F8FAFC] px-3 py-2 text-xs font-medium whitespace-nowrap text-slate-700 transition hover:bg-slate-100 sm:min-h-0 dark:border-[#1E3557] dark:bg-[#091830] dark:text-slate-200 dark:hover:bg-slate-800"
            >
              <RotateCcw className="h-3.5 w-3.5 shrink-0" />
              Reset
            </button>
          )}
        </div>

        {/* Empty / Table / Mobile List */}
        {tickets.length === 0 ? (
          <div className="flex flex-col items-center gap-3 rounded-xl border border-dashed border-[#E5EAF1] bg-[#F8FAFC] px-4 py-10 text-center dark:border-[#1E3557] dark:bg-[#091830]">
            <Wrench className="h-7 w-7 text-slate-400" />
            <div className="space-y-1">
              <p className="text-sm font-semibold text-slate-800 dark:text-white">
                Belum ada laporan perbaikan sarpras
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {canSubmitHelpdesk
                  ? 'Laporkan kerusakan gedung, AC, kelistrikan, air, atau rumah dinas agar segera ditindaklanjuti Pelaksana TURT.'
                  : 'Menunggu pengajuan laporan kerusakan sarpras dari Pegawai untuk ditindaklanjuti.'}
              </p>
            </div>
            {canSubmitHelpdesk && (
              <button
                type="button"
                onClick={() => setFormOpen(true)}
                className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg bg-pintu-primary px-4 py-2 text-xs font-semibold text-pintu-on-primary transition hover:bg-pintu-secondary sm:min-h-0"
              >
                <Plus className="h-3.5 w-3.5 text-pintu-accent" />
                Buat Laporan Pertama
              </button>
            )}
          </div>
        ) : filteredTickets.length === 0 ? (
          <div className="flex flex-col items-center gap-3 rounded-xl border border-dashed border-[#E5EAF1] bg-[#F8FAFC] px-4 py-8 text-center dark:border-[#1E3557] dark:bg-[#091830]">
            <p className="text-xs text-slate-600 dark:text-slate-300">
              Tidak ada tiket helpdesk yang sesuai dengan filter atau kata kunci saat ini.
            </p>
            <button
              type="button"
              onClick={resetFilters}
              className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg bg-pintu-primary px-3.5 py-1.5 text-xs font-semibold text-pintu-on-primary hover:bg-pintu-secondary sm:min-h-0"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              Tampilkan Semua Tiket
            </button>
          </div>
        ) : (
          <>
            {/* Desktop Table */}
            <div className="hidden overflow-x-auto md:block">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-[#E5EAF1] text-[11px] font-semibold text-slate-500 dark:border-[#1E3557] dark:text-slate-400">
                    <th className="py-2.5 pr-3">Tiket &amp; Tanggal</th>
                    <th className="px-3 py-2.5">Kategori &amp; Lokasi</th>
                    <th className="px-3 py-2.5">Keluhan &amp; Pelapor</th>
                    <th className="px-3 py-2.5">Prioritas</th>
                    <th className="px-3 py-2.5">Status</th>
                    <th className="py-2.5 pl-3 text-right">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E5EAF1] dark:divide-[#1E3557]">
                  {paged.rows.map((t) => (
                    <tr
                      key={t.tiketId}
                      className="transition-colors hover:bg-slate-50/80 dark:hover:bg-[#102648]/40"
                    >
                      <td className="py-3 pr-3 align-top whitespace-nowrap">
                        <p className="font-mono-tabular font-semibold text-pintu-ink dark:text-pintu-accent-dark">
                          {t.nomorTiket}
                        </p>
                        <p className="font-mono-tabular mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                          {formatTanggalIndo(t.tanggalLapor)}
                        </p>
                      </td>
                      <td className="px-3 py-3 align-top">
                        <p className="font-medium text-slate-900 dark:text-white">{t.kategori}</p>
                        <p className="mt-0.5 max-w-[210px] truncate text-[11px] text-slate-500 dark:text-slate-400">
                          {t.lokasi}
                        </p>
                      </td>
                      <td className="px-3 py-3 align-top">
                        <p className="max-w-[260px] truncate font-semibold text-slate-900 dark:text-white">
                          {t.judul}
                        </p>
                        <p className="mt-0.5 max-w-[260px] truncate text-[11px] text-slate-500 dark:text-slate-400">
                          {t.namaPelapor}
                          {unitMap.get(t.unitId) ? ` · ${unitMap.get(t.unitId)}` : ''}
                        </p>
                      </td>
                      <td className="px-3 py-3 align-top whitespace-nowrap">
                        <StatusLabel status={t.prioritas} />
                      </td>
                      <td className="px-3 py-3 align-top">
                        <StatusLabel status={t.status} />
                        {t.namaPetugas && (
                          <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
                            Petugas: {t.namaPetugas}
                          </p>
                        )}
                      </td>
                      <td className="py-3 pl-3 text-right align-top whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => setSelectedTicket(t)}
                          className="inline-flex items-center gap-1 rounded-lg border border-[#E5EAF1] bg-white px-2.5 py-1.5 text-[11px] font-semibold text-slate-700 transition hover:bg-slate-50 dark:border-[#1E3557] dark:bg-[#091830] dark:text-slate-200 dark:hover:bg-[#102648]"
                        >
                          <Eye className="h-3.5 w-3.5" />
                          {canConfirmHelpdesk ? 'Tindak Lanjuti' : 'Detail'}
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* Mobile Card List */}
            <div className="divide-y divide-[#E5EAF1] md:hidden dark:divide-[#1E3557]">
              {paged.rows.map((t) => (
                <div key={t.tiketId} className="space-y-2 py-3.5 first:pt-1 last:pb-1">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="font-mono-tabular text-[11px] font-semibold text-pintu-ink dark:text-pintu-accent-dark">
                        {t.nomorTiket} · {formatTanggalIndo(t.tanggalLapor)}
                      </p>
                      <p className="mt-0.5 text-sm font-semibold text-slate-900 dark:text-white">
                        {t.judul}
                      </p>
                    </div>
                    <StatusLabel status={t.status} />
                  </div>
                  <p className="text-xs text-slate-600 dark:text-slate-300">
                    {t.kategori} · {t.lokasi}
                  </p>
                  <div className="flex items-center justify-between gap-2 pt-1">
                    <div className="flex items-center gap-2 text-[11px] text-slate-500 dark:text-slate-400">
                      <StatusLabel status={t.prioritas} />
                      <span className="truncate">{t.namaPelapor}</span>
                    </div>
                    <button
                      type="button"
                      onClick={() => setSelectedTicket(t)}
                      className="inline-flex min-h-[36px] shrink-0 items-center gap-1 rounded-lg border border-[#E5EAF1] bg-white px-3 py-1 text-xs font-semibold text-slate-700 dark:border-[#1E3557] dark:bg-[#091830] dark:text-slate-200"
                    >
                      <Eye className="h-3.5 w-3.5" />
                      {canConfirmHelpdesk ? 'Proses' : 'Detail'}
                    </button>
                  </div>
                </div>
              ))}
            </div>

            <PaginationControls
              page={paged.safePage}
              totalPages={paged.totalPages}
              totalItems={filteredTickets.length}
              onPageChange={setPage}
            />
          </>
        )}
      </div>

      {/* Modal Form Lapor Kerusakan (2-Langkah Bottom Sheet) */}
      <ModalShell
        open={formOpen}
        onClose={() => {
          setFormOpen(false);
          resetCreateForm();
        }}
        title="Lapor Kerusakan Sarana & Prasarana"
        subtitle={
          ticketStep === 0
            ? 'Tentukan jenis, tingkat urgensi, dan lokasi kerusakan.'
            : 'Lengkapi detail kondisi, foto opsional, dan kontak WhatsApp.'
        }
        stickyHeaderExtra={
          <FormStepper
            steps={[
              { id: 'lokasi', label: 'Kategori, Urgensi & Lokasi', shortLabel: 'Lokasi & Urgensi' },
              { id: 'detail', label: 'Detail & Kontak', shortLabel: 'Detail & Foto' },
            ]}
            currentStep={ticketStep}
            onStepChange={(next) => setTicketStep(next)}
            maxUnlockedStep={ticketMaxStep}
          />
        }
        footer={
          <div className="flex items-center justify-between gap-2">
            {ticketStep > 0 ? (
              <button
                type="button"
                onClick={() => setTicketStep(0)}
                className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl border border-[#DCE3EE] bg-white px-3.5 text-xs font-semibold text-slate-700 transition hover:bg-slate-50 sm:min-h-[38px] dark:border-[#243B61] dark:bg-[#0A162B] dark:text-slate-200 dark:hover:bg-[#132645]"
              >
                <ArrowLeft className="h-3.5 w-3.5" />
                Kembali
              </button>
            ) : (
              <button
                type="button"
                onClick={() => {
                  setFormOpen(false);
                  resetCreateForm();
                }}
                className="min-h-[42px] rounded-xl border border-[#DCE3EE] bg-white px-4 text-xs font-semibold text-slate-700 transition hover:bg-slate-50 sm:min-h-[38px] dark:border-[#243B61] dark:bg-[#0A162B] dark:text-slate-200 dark:hover:bg-[#132645]"
              >
                Batal
              </button>
            )}

            {ticketStep === 0 ? (
              <button
                type="button"
                onClick={handleNextTicketStep}
                className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl bg-pintu-primary px-5 text-xs font-semibold text-pintu-on-primary transition hover:bg-pintu-secondary sm:min-h-[38px]"
              >
                <span>Lanjut Detail</span>
                <ArrowRight className="h-3.5 w-3.5" />
              </button>
            ) : (
              <button
                type="submit"
                form="form-helpdesk-sarpras"
                disabled={submitting}
                className="min-h-[42px] rounded-xl bg-pintu-primary px-5 text-xs font-semibold text-pintu-on-primary transition hover:bg-pintu-secondary disabled:opacity-50 sm:min-h-[38px]"
              >
                {submitting ? 'Mengirim...' : 'Kirim Laporan'}
              </button>
            )}
          </div>
        }
      >
        <form id="form-helpdesk-sarpras" onSubmit={handleSubmitTicket} className="space-y-4">
          {ticketStep === 0 && (
            <div className="space-y-4">
              <div>
                <label className={FORM_LABEL_CLASS}>
                  Kategori Kerusakan <span className="text-rose-500">*</span>
                </label>
                <select
                  value={kategori}
                  onChange={(e) => {
                    const next = e.target.value as HelpdeskKategori;
                    setKategori(next);
                    if (next !== 'Rumah Dinas') setRumdinId('');
                  }}
                  className={FORM_SELECT_CLASS}
                >
                  {HELPDESK_CATEGORIES.map((k) => (
                    <option key={k} value={k}>
                      {k}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <span className={FORM_LABEL_CLASS}>
                  Tingkat Urgensi <span className="text-rose-500">*</span>
                </span>
                <SegmentedChoice<HelpdeskPrioritas>
                  ariaLabel="Tingkat Urgensi"
                  value={prioritas}
                  onChange={setPrioritas}
                  options={[
                    {
                      value: 'Normal',
                      label: 'Normal',
                      hint: 'Perawatan rutin',
                      dotClass: 'bg-emerald-500',
                    },
                    {
                      value: 'Mendesak',
                      label: 'Mendesak',
                      hint: 'Ganggu operasional',
                      dotClass: 'bg-amber-500',
                      activeClass:
                        'border-amber-500 bg-amber-500 text-white shadow-xs dark:border-amber-400 dark:bg-amber-400 dark:text-slate-950',
                    },
                    {
                      value: 'Darurat',
                      label: 'Darurat',
                      hint: 'Risiko bahaya',
                      dotClass: 'bg-rose-500',
                      activeClass:
                        'border-rose-600 bg-rose-600 text-white shadow-xs dark:border-rose-500 dark:bg-rose-500',
                    },
                  ]}
                />
              </div>

              {kategori === 'Rumah Dinas' && snapshot.rumahDinas.length > 0 && (
                <div>
                  <label className={FORM_LABEL_CLASS}>Pilih Unit Rumah Dinas (Opsional)</label>
                  <select
                    value={rumdinId}
                    onChange={(e) => {
                      const id = e.target.value;
                      setRumdinId(id);
                      const found = snapshot.rumahDinas.find((r) => r.rumdinId === id);
                      if (found) {
                        setLokasi(`${found.namaRumah} (${found.alamat})`);
                      }
                    }}
                    className={FORM_SELECT_CLASS}
                  >
                    <option value="">-- Pilih unit atau isi lokasi manual di bawah --</option>
                    {snapshot.rumahDinas.map((r) => (
                      <option key={r.rumdinId} value={r.rumdinId}>
                        {r.kodeRumah} · {r.namaRumah} ({r.alamat})
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <div>
                <label className={FORM_LABEL_CLASS}>
                  Lokasi Spesifik <span className="text-rose-500">*</span>
                </label>
                <input
                  type="text"
                  required
                  list="helpdesk-room-suggestions"
                  value={lokasi}
                  onChange={(e) => setLokasi(e.target.value)}
                  placeholder="Contoh: Ruang Bidang PPA I Lt. 2 / Aula / Rumdin 03"
                  className={FORM_INPUT_CLASS}
                />
                <datalist id="helpdesk-room-suggestions">
                  {snapshot.ruangan.map((r) => (
                    <option key={r.ruanganId} value={`${r.namaRuangan} (${r.lokasi})`} />
                  ))}
                </datalist>
              </div>
            </div>
          )}

          {ticketStep === 1 && (
            <div className="space-y-4">
              {/* Compact preview of Step 1 */}
              <div className="rounded-xl border border-[#E5EAF1] bg-[#F8FAFC] px-3.5 py-2.5 text-xs dark:border-[#243B61] dark:bg-[#0A162B]">
                <p className="font-semibold text-slate-900 dark:text-white">
                  {kategori} · Urgensi {prioritas}
                </p>
                <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                  Lokasi: {lokasi || '-'}
                </p>
              </div>

              <div>
                <label className={FORM_LABEL_CLASS}>
                  Judul Singkat Kerusakan <span className="text-rose-500">*</span>
                </label>
                <input
                  type="text"
                  required
                  value={judul}
                  onChange={(e) => setJudul(e.target.value)}
                  placeholder="Contoh: AC Ruang Rapat tidak dingin dan meneteskan air"
                  className={FORM_INPUT_CLASS}
                />
              </div>

              <div>
                <label className={FORM_LABEL_CLASS}>
                  Deskripsi Detail &amp; Kondisi <span className="text-rose-500">*</span>
                </label>
                <textarea
                  required
                  rows={3}
                  value={deskripsi}
                  onChange={(e) => setDeskripsi(e.target.value)}
                  placeholder="Jelaskan kondisi kerusakan, sejak kapan terjadi, dan dampaknya..."
                  className={FORM_TEXTAREA_CLASS}
                />
              </div>

              <div>
                <label className={FORM_LABEL_CLASS}>
                  No. WhatsApp Pelapor (Opsional, untuk koordinasi)
                </label>
                <input
                  type="tel"
                  value={noWaPelapor}
                  onChange={(e) => setNoWaPelapor(e.target.value)}
                  placeholder="08xx / 628xx"
                  className={`font-mono-tabular ${FORM_INPUT_CLASS}`}
                />
              </div>

              <div>
                <label className={FORM_LABEL_CLASS}>
                  Lampiran Foto Kerusakan (Opsional, maks. 2 MB)
                </label>
                <div className="flex flex-wrap items-center gap-3">
                  <label className="inline-flex min-h-[42px] cursor-pointer items-center gap-2 rounded-xl border border-[#DCE3EE] bg-[#F8FAFC] px-3.5 text-xs font-semibold text-slate-700 transition hover:bg-slate-100 sm:min-h-[38px] dark:border-[#243B61] dark:bg-[#0A162B] dark:text-slate-200 dark:hover:bg-[#132645]">
                    <Camera className="h-4 w-4 shrink-0" />
                    <span>{fotoNama ? 'Ganti Foto' : 'Pilih Foto'}</span>
                    <input
                      type="file"
                      accept="image/jpeg,image/png,image/webp"
                      className="hidden"
                      onChange={(e) => handlePhotoSelect(e.target.files?.[0])}
                    />
                  </label>
                  {fotoNama && (
                    <div className="flex items-center gap-2 text-[11px] text-slate-600 dark:text-slate-300">
                      <span className="max-w-[200px] truncate">{fotoNama}</span>
                      <button
                        type="button"
                        onClick={() => {
                          setFotoNama('');
                          setFotoDataUrl('');
                        }}
                        className="font-semibold text-rose-600 hover:underline dark:text-rose-400"
                      >
                        Hapus
                      </button>
                    </div>
                  )}
                </div>
                {fotoDataUrl && (
                  <img
                    src={fotoDataUrl}
                    alt="Pratinjau foto kerusakan"
                    loading="lazy"
                    decoding="async"
                    className="mt-2.5 max-h-44 rounded-xl border border-[#E5EAF1] object-contain dark:border-[#243B61]"
                  />
                )}
              </div>
            </div>
          )}
        </form>
      </ModalShell>

      {/* Modal Detail & Tindak Lanjut */}
      <ModalShell
        open={Boolean(selectedTicket)}
        onClose={() => setSelectedTicket(null)}
        title={selectedTicket ? `${selectedTicket.nomorTiket} · ${selectedTicket.judul}` : 'Detail Tiket'}
        subtitle={selectedTicket ? `${selectedTicket.kategori} · ${selectedTicket.lokasi}` : undefined}
      >
        {selectedTicket && (
          <div className="space-y-4 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E5EAF1] pb-3 dark:border-[#1E3557]">
              <div className="flex flex-wrap items-center gap-2">
                <StatusLabel status={selectedTicket.status} />
                <StatusLabel status={selectedTicket.prioritas} />
              </div>
              <span className="font-mono-tabular text-[11px] text-slate-500 dark:text-slate-400">
                Dilaporkan {formatTanggalIndo(selectedTicket.tanggalLapor)}
              </span>
            </div>

            <dl className="divide-y divide-[#E5EAF1] dark:divide-[#1E3557]">
              <div className="flex justify-between gap-4 py-2">
                <dt className="text-slate-500 dark:text-slate-400">Pelapor</dt>
                <dd className="text-right font-medium text-slate-900 dark:text-white">
                  {selectedTicket.namaPelapor}
                  {unitMap.get(selectedTicket.unitId) ? ` · ${unitMap.get(selectedTicket.unitId)}` : ''}
                </dd>
              </div>
              <div className="flex justify-between gap-4 py-2">
                <dt className="text-slate-500 dark:text-slate-400">Lokasi Kerusakan</dt>
                <dd className="text-right font-medium text-slate-900 dark:text-white">{selectedTicket.lokasi}</dd>
              </div>
              {selectedTicket.noWaPelapor && (
                <div className="flex items-center justify-between gap-4 py-2">
                  <dt className="text-slate-500 dark:text-slate-400">Kontak WhatsApp</dt>
                  <dd className="text-right">
                    <a
                      href={`https://wa.me/${formatWaLink(selectedTicket.noWaPelapor)}`}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 font-medium text-emerald-700 hover:underline dark:text-emerald-400"
                    >
                      <MessageCircle className="h-3.5 w-3.5" />
                      {selectedTicket.noWaPelapor}
                    </a>
                  </dd>
                </div>
              )}
              <div className="py-2.5">
                <dt className="mb-1 text-slate-500 dark:text-slate-400">Uraian Kerusakan</dt>
                <dd className="whitespace-pre-line text-slate-800 dark:text-slate-200">
                  {selectedTicket.deskripsi}
                </dd>
              </div>
              {selectedTicket.namaPetugas && (
                <div className="flex justify-between gap-4 py-2">
                  <dt className="text-slate-500 dark:text-slate-400">Petugas Penanganan</dt>
                  <dd className="text-right font-medium text-slate-900 dark:text-white">
                    {selectedTicket.namaPetugas}
                  </dd>
                </div>
              )}
              {selectedTicket.estimasiSelesai && (
                <div className="flex justify-between gap-4 py-2">
                  <dt className="text-slate-500 dark:text-slate-400">Estimasi Selesai</dt>
                  <dd className="font-mono-tabular text-right font-medium text-slate-900 dark:text-white">
                    {formatTanggalIndo(selectedTicket.estimasiSelesai)}
                  </dd>
                </div>
              )}
              {selectedTicket.tanggalSelesai && (
                <div className="flex justify-between gap-4 py-2">
                  <dt className="text-slate-500 dark:text-slate-400">Tanggal Selesai</dt>
                  <dd className="font-mono-tabular text-right font-medium text-emerald-700 dark:text-emerald-300">
                    {formatTanggalIndo(selectedTicket.tanggalSelesai)}
                  </dd>
                </div>
              )}
              {selectedTicket.catatanPenanganan && (
                <div className="py-2.5">
                  <dt className="mb-1 text-slate-500 dark:text-slate-400">Catatan Penanganan TURT</dt>
                  <dd className="whitespace-pre-line text-slate-800 dark:text-slate-200">
                    {selectedTicket.catatanPenanganan}
                  </dd>
                </div>
              )}
            </dl>

            {(loadingPrivateFoto || loadedPrivateFotoUrl) && (
              <div className="space-y-1.5 border-t border-[#E5EAF1] pt-3 dark:border-[#1E3557]">
                <p className="font-semibold text-slate-700 dark:text-slate-200">Foto Lampiran</p>
                {loadingPrivateFoto ? (
                  <div className="flex items-center gap-2 text-slate-500 dark:text-slate-400">
                    <Clock className="h-3.5 w-3.5 animate-spin" />
                    Memuat foto lampiran...
                  </div>
                ) : (
                  <img
                    src={loadedPrivateFotoUrl}
                    alt={selectedTicket.fotoNama || 'Foto kerusakan sarpras'}
                    loading="lazy"
                    decoding="async"
                    className="max-h-60 rounded-lg border border-[#E5EAF1] object-contain dark:border-[#1E3557]"
                  />
                )}
              </div>
            )}

            {/* Form Tindak Lanjut khusus Pelaksana TURT */}
            {canConfirmHelpdesk && (
              <form
                onSubmit={handleSaveStatusUpdate}
                className="space-y-3 rounded-xl border border-[#E5EAF1] bg-[#F8FAFC] p-4 dark:border-[#1E3557] dark:bg-[#091830]"
              >
                <p className="font-semibold text-slate-900 dark:text-white">
                  Konfirmasi &amp; Pembaruan Tindak Lanjut (Pelaksana TURT)
                </p>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                  <div>
                    <label className="mb-1 block text-[11px] font-medium text-slate-600 dark:text-slate-300">
                      Status Penanganan
                    </label>
                    <select
                      value={editStatus}
                      onChange={(e) => setEditStatus(e.target.value as HelpdeskStatus)}
                      className="min-h-[38px] w-full rounded-lg border border-[#E5EAF1] bg-white px-2.5 py-1.5 text-xs text-slate-900 sm:min-h-0 dark:border-[#1E3557] dark:bg-[#0C1E3A] dark:text-white"
                    >
                      {HELPDESK_STATUSES.map((st) => (
                        <option key={st} value={st}>
                          {st}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="mb-1 block text-[11px] font-medium text-slate-600 dark:text-slate-300">
                      Petugas / Teknisi
                    </label>
                    <input
                      type="text"
                      list="helpdesk-pegawai-datalist"
                      value={editPetugas}
                      onChange={(e) => setEditPetugas(e.target.value)}
                      placeholder="Pilih dari Data Pegawai / ketik vendor"
                      className="min-h-[38px] w-full rounded-lg border border-[#E5EAF1] bg-white px-2.5 py-1.5 text-xs text-slate-900 sm:min-h-0 dark:border-[#1E3557] dark:bg-[#0C1E3A] dark:text-white"
                    />
                    <datalist id="helpdesk-pegawai-datalist">
                      {[...(snapshot.dataPegawai || [])]
                        .sort((a, b) => a.nama.localeCompare(b.nama, 'id'))
                        .map((p) => (
                          <option
                            key={p.pegawaiId}
                            value={p.nama}
                          >
                            {`${p.jabatan || ''}${p.nip && p.nip !== '-' ? ` · NIP ${p.nip}` : ''}`.trim()}
                          </option>
                        ))}
                    </datalist>
                    {(snapshot.dataPegawai || []).length > 0 && (
                      <select
                        defaultValue=""
                        onChange={(e) => {
                          if (e.target.value) setEditPetugas(e.target.value);
                          e.target.value = '';
                        }}
                        className="mt-1.5 min-h-[34px] w-full rounded-lg border border-[#E5EAF1] bg-white px-2 py-1 text-[11px] text-slate-700 sm:min-h-0 dark:border-[#1E3557] dark:bg-[#0C1E3A] dark:text-slate-200"
                      >
                        <option value="">— Pilih dari Data Pegawai —</option>
                        {[...(snapshot.dataPegawai || [])]
                          .sort((a, b) => a.nama.localeCompare(b.nama, 'id'))
                          .map((p) => (
                            <option key={p.pegawaiId} value={p.nama}>
                              {p.nama}
                              {p.nip && p.nip !== '-' ? ` (NIP ${p.nip})` : ''}
                            </option>
                          ))}
                      </select>
                    )}
                  </div>

                  <div>
                    <label className="mb-1 block text-[11px] font-medium text-slate-600 dark:text-slate-300">
                      Estimasi Selesai
                    </label>
                    <input
                      type="date"
                      value={editEstimasi}
                      onChange={(e) => setEditEstimasi(e.target.value)}
                      className="min-h-[38px] w-full rounded-lg border border-[#E5EAF1] bg-white px-2.5 py-1.5 text-xs text-slate-900 sm:min-h-0 dark:border-[#1E3557] dark:bg-[#0C1E3A] dark:text-white"
                    />
                  </div>
                </div>

                <div>
                  <label className="mb-1 block text-[11px] font-medium text-slate-600 dark:text-slate-300">
                    Catatan Penanganan / Hasil Perbaikan
                  </label>
                  <textarea
                    rows={2}
                    value={editCatatan}
                    onChange={(e) => setEditCatatan(e.target.value)}
                    placeholder="Contoh: Teknisi AC sudah membersihkan drainase & isi freon..."
                    className="w-full rounded-lg border border-[#E5EAF1] bg-white px-2.5 py-1.5 text-xs text-slate-900 dark:border-[#1E3557] dark:bg-[#0C1E3A] dark:text-white"
                  />
                </div>

                <div className="flex justify-end">
                  <button
                    type="submit"
                    disabled={savingUpdate}
                    className="min-h-[36px] rounded-lg bg-pintu-primary px-4 py-1.5 font-semibold text-pintu-on-primary transition hover:bg-pintu-secondary disabled:opacity-50 sm:min-h-0"
                  >
                    {savingUpdate ? 'Menyimpan...' : 'Simpan Tindak Lanjut'}
                  </button>
                </div>
              </form>
            )}

            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#E5EAF1] pt-3 dark:border-[#1E3557]">
              {canDeleteSelected ? (
                confirmDeleteId === selectedTicket.tiketId ? (
                  <div className="flex items-center gap-2">
                    <span className="text-[11px] font-medium text-rose-600 dark:text-rose-400">
                      Yakin hapus tiket ini?
                    </span>
                    <button
                      type="button"
                      disabled={deleting}
                      onClick={() => void handleDeleteTicket(selectedTicket)}
                      className="rounded-lg bg-rose-600 px-3 py-1.5 font-semibold text-white hover:bg-rose-700 disabled:opacity-50"
                    >
                      {deleting ? 'Menghapus...' : 'Ya, Hapus'}
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteId(null)}
                      className="rounded-lg border border-[#E5EAF1] px-2.5 py-1.5 text-slate-600 hover:bg-slate-50 dark:border-[#1E3557] dark:text-slate-300"
                    >
                      Batal
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => setConfirmDeleteId(selectedTicket.tiketId)}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-rose-200 px-3 py-1.5 font-medium text-rose-600 hover:bg-rose-50 dark:border-rose-900/60 dark:text-rose-400 dark:hover:bg-rose-950/30"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    Hapus Tiket
                  </button>
                )
              ) : (
                <span />
              )}

              <button
                type="button"
                onClick={() => setSelectedTicket(null)}
                className="rounded-lg border border-[#E5EAF1] px-4 py-1.5 font-medium text-slate-700 hover:bg-slate-50 dark:border-[#1E3557] dark:text-slate-200 dark:hover:bg-slate-800"
              >
                Tutup
              </button>
            </div>
          </div>
        )}
      </ModalShell>
    </div>
  );
};

import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Car,
  CheckCircle2,
  ClipboardCheck,
  ClipboardPlus,
  Download,
  Edit3,
  Eye,
  FileText,
  Fuel,
  Laptop,
  MessageCircle,
  Plus,
  RotateCcw,
  Search,
  Trash2,
  Upload,
  UserCheck,
  Users,
  X,
} from 'lucide-react';
import { FormAssetAvailabilityStrip, RealTimeAvailabilityWidget } from '../components/AvailabilityWidget';
import { ModalShell, PaginationControls, StatusLabel } from '../components/CommonUI';
import {
  FORM_INPUT_CLASS,
  FORM_LABEL_CLASS,
  FORM_SELECT_CLASS,
  FormStepper,
  SegmentedChoice,
  type FormStepItem,
} from '../components/FormStepper';
import { PegawaiSelectField } from '../components/PegawaiSelectField';
import { usePintu } from '../context/PintuContext';
import { clearStoredDraft, useFormDraft } from '../hooks/useFormDraft';
import { callPintuApi } from '../services/pintuApi';
import type {
  Kendaraan,
  PemeliharaanJenis,
  PemeliharaanKendaraanBbm,
  PeminjamanAset,
  SipLaptopRecord,
  SipLaptopStatus,
} from '../types/pintu';
import { getEquipmentAvailability, getVehicleAvailability } from '../utils/availability';
import {
  buildWhatsAppLink,
  formatRentangJamWib,
  formatRupiah,
  formatTanggalIndo,
  getApproverActionLabel,
  getTodayWib,
  paginateList,
  resolveApproverName,
} from '../utils/formatters';
import { canAccessMenu, canApproveTransactions, hasRole } from '../utils/rbac';

const MAX_SIP_FILE_BYTES = 3 * 1024 * 1024;

const JENIS_PEMELIHARAAN_OPTIONS: PemeliharaanJenis[] = [
  'Pengisian BBM',
  'Servis Berkala',
  'Perbaikan',
  'Pajak / KIR',
  'Cuci & Kebersihan',
];

const JENIS_BBM_OPTIONS = ['Pertamax', 'Pertamax Turbo', 'Pertalite', 'Dexlite', 'Pertamina Dex', 'Solar / Biosolar'];

const LOAN_STEPS: FormStepItem[] = [
  { id: 'asset', label: 'Pilih Fasilitas', shortLabel: 'Fasilitas' },
  { id: 'schedule', label: 'Jadwal & Ketersediaan', shortLabel: 'Jadwal' },
  { id: 'details', label: 'Tujuan & Keperluan', shortLabel: 'Tujuan' },
];

export const PeminjamanView: React.FC = () => {
  const { snapshot, currentUser, token, performAction, notify, setActiveMenu, peminjamanPrefill, setPeminjamanPrefill } =
    usePintu();
  const today = getTodayWib();

  const [subTab, setSubTab] = useState<'permohonan' | 'ketersediaan' | 'sip-laptop' | 'pemeliharaan'>('permohonan');
  const [page, setPage] = useState(1);
  const [formOpen, setFormOpen] = useState(false);
  const [approvalTarget, setApprovalTarget] = useState<PeminjamanAset | null>(null);

  // Form Pengajuan
  const [formStep, setFormStep] = useState(0);
  const [maxStep, setMaxStep] = useState(0);
  const [jenisAset, setJenisAset] = useState<'Kendaraan' | 'Peralatan'>('Kendaraan');
  const [asetId, setAsetId] = useState<string>(snapshot.kendaraan[0]?.kendaraanId || '');
  const [selectedEquipmentIds, setSelectedEquipmentIds] = useState<string[]>([]);
  const [tanggalMulai, setTanggalMulai] = useState(today);
  const [tanggalSelesai, setTanggalSelesai] = useState(today);
  const [jamMulai, setJamMulai] = useState('08:00');
  const [jamSelesai, setJamSelesai] = useState('17:00');
  const [tujuan, setTujuan] = useState('');
  const [keperluan, setKeperluan] = useState('');
  const [penumpang, setPenumpang] = useState(3);
  const [perluSupir, setPerluSupir] = useState(true);
  const [submitting, setSubmitting] = useState(false);

  const loanDraft = useFormDraft<{
    jenisAset: 'Kendaraan' | 'Peralatan';
    asetId: string;
    selectedEquipmentIds: string[];
    tanggalMulai: string;
    tanggalSelesai: string;
    jamMulai: string;
    jamSelesai: string;
    tujuan: string;
    keperluan: string;
    penumpang: number;
    perluSupir: boolean;
  }>({
    formKey: 'peminjaman-aset',
    userId: currentUser?.userId,
    enabled: formOpen,
    value: {
      jenisAset,
      asetId,
      selectedEquipmentIds,
      tanggalMulai,
      tanggalSelesai,
      jamMulai,
      jamSelesai,
      tujuan,
      keperluan,
      penumpang,
      perluSupir,
    },
    hasContent: (val) =>
      Boolean(val.tujuan.trim()) ||
      Boolean(val.keperluan.trim()) ||
      val.selectedEquipmentIds.length > 0,
    onRestore: (draft) => {
      if (draft.jenisAset) setJenisAset(draft.jenisAset);
      if (draft.asetId) setAsetId(draft.asetId);
      if (Array.isArray(draft.selectedEquipmentIds)) setSelectedEquipmentIds(draft.selectedEquipmentIds);
      if (draft.tanggalMulai) setTanggalMulai(draft.tanggalMulai);
      if (draft.tanggalSelesai) setTanggalSelesai(draft.tanggalSelesai);
      if (draft.jamMulai) setJamMulai(draft.jamMulai);
      if (draft.jamSelesai) setJamSelesai(draft.jamSelesai);
      if (typeof draft.tujuan === 'string') setTujuan(draft.tujuan);
      if (typeof draft.keperluan === 'string') setKeperluan(draft.keperluan);
      if (typeof draft.penumpang === 'number') setPenumpang(draft.penumpang);
      if (typeof draft.perluSupir === 'boolean') setPerluSupir(draft.perluSupir);
    },
  });

  // Approval state
  const [driverId, setDriverId] = useState(snapshot.drivers[0]?.driverId || '');
  const [catatanApprover, setCatatanApprover] = useState('');
  const [kmAwal, setKmAwal] = useState<number>(0);
  const [kmAkhir, setKmAkhir] = useState<number>(0);
  const [bbmLiter, setBbmLiter] = useState<number>(0);

  // Pemeliharaan Kendaraan dan BBM (khusus Admin & Pelaksana TURT)
  const [mntFilterKendaraan, setMntFilterKendaraan] = useState<string>('ALL');
  const [mntFilterJenis, setMntFilterJenis] = useState<string>('ALL');
  const [mntPage, setMntPage] = useState(1);
  const [mntModalOpen, setMntModalOpen] = useState(false);
  const [editingMnt, setEditingMnt] = useState<PemeliharaanKendaraanBbm | null>(null);
  const [mntKendaraanId, setMntKendaraanId] = useState(snapshot.kendaraan[0]?.kendaraanId || '');
  const [mntTanggal, setMntTanggal] = useState(today);
  const [mntJenisKegiatan, setMntJenisKegiatan] = useState<PemeliharaanJenis>('Pengisian BBM');
  const [mntOdometerKm, setMntOdometerKm] = useState<number>(0);
  const [mntLiterBbm, setMntLiterBbm] = useState<string>('');
  const [mntJenisBbm, setMntJenisBbm] = useState<string>('Pertamax');
  const [mntBiayaRp, setMntBiayaRp] = useState<number>(0);
  const [mntBengkelSpbu, setMntBengkelSpbu] = useState<string>('');
  const [mntServisBerikutnyaKm, setMntServisBerikutnyaKm] = useState<string>('');
  const [mntStatusKendaraan, setMntStatusKendaraan] = useState<string>('');
  const [mntKeterangan, setMntKeterangan] = useState<string>('');

  // Riwayat SIP Laptop (Peminjaman Jangka Panjang Pegawai)
  const [sipSearch, setSipSearch] = useState('');
  const [sipFilterStatus, setSipFilterStatus] = useState<'ALL' | SipLaptopStatus>('ALL');
  const [sipPage, setSipPage] = useState(1);
  const [sipModalOpen, setSipModalOpen] = useState(false);
  const [editingSip, setEditingSip] = useState<SipLaptopRecord | null>(null);
  const [sipAlatId, setSipAlatId] = useState('');
  const [sipManualNamaLaptop, setSipManualNamaLaptop] = useState('');
  const [sipManualKodeAset, setSipManualKodeAset] = useState('');
  const [sipSpesifikasiSn, setSipSpesifikasiSn] = useState('');
  const [sipSumberPeminjam, setSipSumberPeminjam] = useState<'pegawai' | 'manual'>('pegawai');
  const [sipPegawaiId, setSipPegawaiId] = useState('');
  const [sipManualNama, setSipManualNama] = useState('');
  const [sipManualNip, setSipManualNip] = useState('');
  const [sipManualJabatan, setSipManualJabatan] = useState('');
  const [sipManualUnitId, setSipManualUnitId] = useState(snapshot.unitKerja[0]?.unitId || 'UNIT-UMUM');
  const [sipNomor, setSipNomor] = useState('');
  const [sipTglMulai, setSipTglMulai] = useState(today);
  const [sipTanpaBatasAkhir, setSipTanpaBatasAkhir] = useState(true);
  const [sipTglBerakhir, setSipTglBerakhir] = useState('');
  const [sipTglKembali, setSipTglKembali] = useState(today);
  const [sipStatus, setSipStatus] = useState<SipLaptopStatus>('Aktif');
  const [sipKondisiPinjam, setSipKondisiPinjam] = useState<'Baik' | 'Perbaikan'>('Baik');
  const [sipKondisiKembali, setSipKondisiKembali] = useState('Baik');
  const [sipKeperluan, setSipKeperluan] = useState('');
  const [sipCatatan, setSipCatatan] = useState('');
  const [sipNamaDokumen, setSipNamaDokumen] = useState('');
  const [sipDocDataUrl, setSipDocDataUrl] = useState<string | undefined>(undefined);

  // Return SIP Laptop & Pratinjau Dokumen SIP
  const [sipReturnTarget, setSipReturnTarget] = useState<SipLaptopRecord | null>(null);
  const [sipReturnTanggal, setSipReturnTanggal] = useState(today);
  const [sipReturnKondisi, setSipReturnKondisi] = useState<'Baik' | 'Perbaikan'>('Baik');
  const [sipReturnCatatan, setSipReturnCatatan] = useState('');
  const [sipPreview, setSipPreview] = useState<{ fileName: string; dataUrl: string; title: string } | null>(null);
  const [loadingSipDocId, setLoadingSipDocId] = useState<string | null>(null);

  const canManageTurt = hasRole(currentUser, 'Admin', 'Pelaksana TURT');
  const activeSubTab =
    !canManageTurt && subTab === 'pemeliharaan' ? 'permohonan' : subTab;
  const canApprove = canApproveTransactions(currentUser);
  const canRequest = hasRole(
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
    if (!peminjamanPrefill) return;
    setSubTab('permohonan');
    const nextJenis = peminjamanPrefill.jenisAset || 'Peralatan';
    setJenisAset(nextJenis);
    if (nextJenis === 'Kendaraan') {
      setAsetId(peminjamanPrefill.asetId || '');
      setPerluSupir(true);
    } else {
      setSelectedEquipmentIds(peminjamanPrefill.asetId ? [peminjamanPrefill.asetId] : []);
      setAsetId(peminjamanPrefill.asetId || '');
    }
    if (peminjamanPrefill.tanggalMulai) setTanggalMulai(peminjamanPrefill.tanggalMulai);
    if (peminjamanPrefill.tanggalSelesai) setTanggalSelesai(peminjamanPrefill.tanggalSelesai);
    if (peminjamanPrefill.jamMulai) setJamMulai(peminjamanPrefill.jamMulai);
    if (peminjamanPrefill.jamSelesai) setJamSelesai(peminjamanPrefill.jamSelesai);
    if (peminjamanPrefill.tujuan !== undefined) setTujuan(peminjamanPrefill.tujuan);
    if (peminjamanPrefill.keperluan !== undefined) setKeperluan(peminjamanPrefill.keperluan);
    if (peminjamanPrefill.openForm !== false && canRequest) {
      clearStoredDraft('peminjaman-aset', currentUser?.userId);
      setFormStep(0);
      setMaxStep(0);
      setFormOpen(true);
    }
    setPeminjamanPrefill(null);
  }, [
    peminjamanPrefill,
    setPeminjamanPrefill,
    canRequest,
    currentUser?.userId,
    snapshot.kendaraan,
    snapshot.peralatan,
  ]);

  const unitLabelMap = useMemo(() => {
    const map: Record<string, string> = {};
    for (const u of snapshot.unitKerja) {
      map[u.unitId] = u.kodeUnit ? `${u.kodeUnit} · ${u.namaUnit}` : u.namaUnit;
    }
    return map;
  }, [snapshot.unitKerja]);

  const sortedPegawai = useMemo(() => {
    return [...(snapshot.dataPegawai || [])].sort((a, b) => a.nama.localeCompare(b.nama, 'id'));
  }, [snapshot.dataPegawai]);

  const laptopMasterList = useMemo(() => {
    const laptops = snapshot.peralatan.filter((p) => p.kategori === 'Laptop');
    return laptops.length > 0 ? laptops : snapshot.peralatan;
  }, [snapshot.peralatan]);

  const sipLaptopLogs = useMemo(() => {
    const list = snapshot.sipLaptop || [];
    return [...list].sort((a, b) => {
      if (a.status === 'Aktif' && b.status !== 'Aktif') return -1;
      if (a.status !== 'Aktif' && b.status === 'Aktif') return 1;
      const keyB = `${String(b.tanggalMulai || '')}${String(b.createdAt || '')}`;
      const keyA = `${String(a.tanggalMulai || '')}${String(a.createdAt || '')}`;
      return keyB.localeCompare(keyA);
    });
  }, [snapshot.sipLaptop]);

  const filteredSipLaptop = useMemo(() => {
    const q = sipSearch.trim().toLowerCase();
    return sipLaptopLogs.filter((s) => {
      if (sipFilterStatus !== 'ALL' && s.status !== sipFilterStatus) return false;
      if (!q) return true;
      return (
        String(s.namaLaptop || '').toLowerCase().includes(q) ||
        String(s.kodeAset || '').toLowerCase().includes(q) ||
        String(s.spesifikasiAtauSn || '').toLowerCase().includes(q) ||
        String(s.namaPeminjam || '').toLowerCase().includes(q) ||
        String(s.nipPeminjam || '').toLowerCase().includes(q) ||
        String(s.nomorSip || '').toLowerCase().includes(q) ||
        String(s.keperluan || '').toLowerCase().includes(q)
      );
    });
  }, [sipLaptopLogs, sipFilterStatus, sipSearch]);

  const pagedSipLaptop = paginateList(filteredSipLaptop, sipPage, 10);

  const sipStats = useMemo(() => {
    const activeSet = new Set(sipLaptopLogs.filter((s) => s.status === 'Aktif').map((s) => s.alatId));
    const aktif = sipLaptopLogs.filter((s) => s.status === 'Aktif').length;
    const dikembalikan = sipLaptopLogs.filter((s) => s.status === 'Dikembalikan').length;
    const availableMaster = laptopMasterList.filter(
      (l) => l.status !== 'Dipinjam' && l.kondisi !== 'Perbaikan' && !activeSet.has(l.alatId),
    ).length;
    return {
      total: sipLaptopLogs.length,
      aktif,
      dikembalikan,
      availableMaster,
      masterTotal: laptopMasterList.length,
    };
  }, [sipLaptopLogs, laptopMasterList]);

  const formSlotRange = useMemo(
    () => ({ tanggalMulai, tanggalSelesai, jamMulai, jamSelesai }),
    [tanggalMulai, tanggalSelesai, jamMulai, jamSelesai],
  );

  const availableVehicles = useMemo(
    () => getVehicleAvailability(snapshot, formSlotRange).filter((v) => v.status === 'Tersedia'),
    [snapshot, formSlotRange],
  );

  const availableEquipment = useMemo(
    () => getEquipmentAvailability(snapshot, formSlotRange).filter((e) => e.status === 'Tersedia'),
    [snapshot, formSlotRange],
  );

  const assetOptions = useMemo(() => {
    if (jenisAset === 'Kendaraan') {
      return availableVehicles.map(({ vehicle: k }) => ({
        id: k.kendaraanId,
        label: `${k.merkJenis} (${k.nopol})`,
      }));
    }
    return availableEquipment.map(({ equipment: a }) => ({
      id: a.alatId,
      label: `${a.namaAlat} [${a.kategori}]`,
    }));
  }, [jenisAset, availableVehicles, availableEquipment]);

  useEffect(() => {
    if (!formOpen) return;
    if (jenisAset === 'Kendaraan') {
      const valid = assetOptions.some((o) => o.id === asetId);
      if (!valid) {
        const nextId = assetOptions[0]?.id || '';
        if (nextId !== asetId) setAsetId(nextId);
      }
      return;
    }
    const validIds = new Set(assetOptions.map((o) => o.id));
    setSelectedEquipmentIds((prev) => {
      const filtered = prev.filter((id) => validIds.has(id));
      return filtered.length === prev.length ? prev : filtered;
    });
  }, [formOpen, jenisAset, assetOptions, asetId]);

  const kendaraanById = useMemo(() => {
    const map = new Map<string, Kendaraan>();
    for (const k of snapshot.kendaraan) {
      map.set(k.kendaraanId, k);
    }
    return map;
  }, [snapshot.kendaraan]);

  const peralatanById = useMemo(() => {
    const map = new Map<string, (typeof snapshot.peralatan)[number]>();
    for (const a of snapshot.peralatan) {
      map.set(a.alatId, a);
    }
    return map;
  }, [snapshot.peralatan]);

  const sipByAlatId = useMemo(() => {
    const map = new Map<string, SipLaptopRecord>();
    for (const s of sipLaptopLogs) {
      if (s.alatId && !map.has(s.alatId)) {
        map.set(s.alatId, s);
      }
    }
    return map;
  }, [sipLaptopLogs]);

  const formatNupLabel = (raw: string): string => {
    const clean = raw.trim();
    if (!clean) return '';
    return /^nup\b/i.test(clean) ? clean : `NUP: ${clean}`;
  };

  const resolveLoanNupLabel = (ln: PeminjamanAset): string => {
    if (ln.jenisAset === 'Kendaraan') {
      const kode = String(kendaraanById.get(ln.asetId)?.kode ?? '').trim();
      return kode ? formatNupLabel(kode) : '';
    }
    const eq = peralatanById.get(ln.asetId);
    const sip = sipByAlatId.get(ln.asetId);
    const kode = String(eq?.kode ?? sip?.kodeAset ?? '').trim();
    const specRaw = String(sip?.spesifikasiAtauSn ?? '').trim();
    const nupMatch = specRaw ? specRaw.match(/\bNUP\s*[:#-]?\s*[A-Za-z0-9./-]+/i) : null;
    const sipNup = nupMatch ? nupMatch[0].trim() : '';

    if (sipNup && kode) {
      const normKode = kode.toLowerCase();
      const normSip = sipNup.toLowerCase();
      if (normSip.includes(normKode) || normKode.includes(normSip)) {
        return formatNupLabel(sipNup);
      }
      return `${formatNupLabel(sipNup)} · ${kode}`;
    }
    if (sipNup) return formatNupLabel(sipNup);
    return kode ? formatNupLabel(kode) : '';
  };

  const [kendaraanStatusPage, setKendaraanStatusPage] = useState(1);
  const [peralatanStatusPage, setPeralatanStatusPage] = useState(1);
  const [peralatanSearch, setPeralatanSearch] = useState('');
  const [peralatanKategoriFilter, setPeralatanKategoriFilter] = useState<'ALL' | 'Laptop' | 'Kamera' | 'Proyektor' | 'Audio' | 'Lainnya'>('ALL');
  const [peralatanStatusFilter, setPeralatanStatusFilter] = useState<'ALL' | 'Tersedia' | 'Dipinjam'>('ALL');
  const [peralatanKondisiFilter, setPeralatanKondisiFilter] = useState<'ALL' | 'Baik' | 'Perbaikan'>('ALL');

  const sortedLoans = useMemo(() => {
    return [...snapshot.peminjaman].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }, [snapshot.peminjaman]);

  const enrichedPeralatan = useMemo(() => {
    return snapshot.peralatan.map((a) => {
      const activeEqLoan = snapshot.peminjaman.find(
        (ln) =>
          ln.jenisAset === 'Peralatan' &&
          ln.asetId === a.alatId &&
          (ln.status === 'Digunakan' || ln.status === 'Disetujui'),
      );
      const activeSipEq = (snapshot.sipLaptop || []).find(
        (s) => s.alatId === a.alatId && s.status === 'Aktif',
      );
      const resolvedEqStatus: 'Dipinjam' | 'Tersedia' =
        a.status === 'Dipinjam' || Boolean(activeEqLoan) || Boolean(activeSipEq) ? 'Dipinjam' : 'Tersedia';
      return { item: a, activeEqLoan, activeSipEq, resolvedEqStatus };
    });
  }, [snapshot.peralatan, snapshot.peminjaman, snapshot.sipLaptop]);

  const hasPeralatanFilter =
    peralatanSearch.trim().length > 0 ||
    peralatanKategoriFilter !== 'ALL' ||
    peralatanStatusFilter !== 'ALL' ||
    peralatanKondisiFilter !== 'ALL';

  const filteredPeralatanStatus = useMemo(() => {
    const q = peralatanSearch.trim().toLowerCase();
    return enrichedPeralatan.filter(({ item: a, activeSipEq, resolvedEqStatus }) => {
      if (peralatanKategoriFilter !== 'ALL' && a.kategori !== peralatanKategoriFilter) return false;
      if (peralatanStatusFilter !== 'ALL' && resolvedEqStatus !== peralatanStatusFilter) return false;
      if (peralatanKondisiFilter !== 'ALL' && a.kondisi !== peralatanKondisiFilter) return false;
      if (!q) return true;
      return (
        String(a.namaAlat ?? '').toLowerCase().includes(q) ||
        String(a.kode ?? '').toLowerCase().includes(q) ||
        String(a.kategori ?? '').toLowerCase().includes(q) ||
        String(a.kondisi ?? '').toLowerCase().includes(q) ||
        String(resolvedEqStatus ?? '').toLowerCase().includes(q) ||
        String(activeSipEq?.namaPeminjam ?? '').toLowerCase().includes(q) ||
        String(activeSipEq?.nomorSip ?? '').toLowerCase().includes(q)
      );
    });
  }, [enrichedPeralatan, peralatanSearch, peralatanKategoriFilter, peralatanStatusFilter, peralatanKondisiFilter]);

  const resetPeralatanFilters = () => {
    setPeralatanSearch('');
    setPeralatanKategoriFilter('ALL');
    setPeralatanStatusFilter('ALL');
    setPeralatanKondisiFilter('ALL');
    setPeralatanStatusPage(1);
  };

  const paged = paginateList(sortedLoans, page, 10);
  const pagedKendaraanStatus = paginateList(snapshot.kendaraan, kendaraanStatusPage, 10);
  const pagedPeralatanStatus = paginateList(filteredPeralatanStatus, peralatanStatusPage, 10);

  const kpiStats = useMemo(() => {
    const carActive = snapshot.peminjaman.filter(
      (p) => p.jenisAset === 'Kendaraan' && ['Disetujui', 'Digunakan'].includes(p.status),
    ).length;
    const eqLoanActive = snapshot.peminjaman.filter(
      (p) => p.jenisAset === 'Peralatan' && ['Disetujui', 'Digunakan'].includes(p.status),
    ).length;
    const sipActive = (snapshot.sipLaptop || []).filter((s) => s.status === 'Aktif').length;
    const waiting = snapshot.peminjaman.filter((p) => p.status === 'Menunggu').length;
    return { carActive, eqActive: eqLoanActive + sipActive, sipActive, waiting, total: snapshot.peminjaman.length };
  }, [snapshot.peminjaman, snapshot.sipLaptop]);

  const toggleEquipmentId = (id: string) => {
    setSelectedEquipmentIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id],
    );
  };

  const handleSubmitLoan = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      if (jenisAset === 'Peralatan') {
        const chosenItems = selectedEquipmentIds
          .map((id) => assetOptions.find((o) => o.id === id))
          .filter((o): o is { id: string; label: string } => Boolean(o));
        if (chosenItems.length === 0) {
          notify('error', 'Pilih minimal 1 peralatan yang akan dipinjam.');
          return;
        }
        if (chosenItems.length === 1) {
          const created = await performAction<PeminjamanAset>('createLoan', {
            jenisAset,
            asetId: chosenItems[0].id,
            namaAset: chosenItems[0].label,
            tanggalMulai,
            tanggalSelesai,
            jamMulai,
            jamSelesai,
            tujuan,
            keperluan,
            penumpang,
          });
          notify('success', `Permohonan ${created.namaAset} berhasil dikirim.`);
        } else {
          const createdRes = await performAction<PeminjamanAset | PeminjamanAset[]>('createLoan', {
            jenisAset,
            asetId: chosenItems[0].id,
            namaAset: chosenItems[0].label,
            asetItems: chosenItems.map((c) => ({ asetId: c.id, namaAset: c.label })),
            tanggalMulai,
            tanggalSelesai,
            jamMulai,
            jamSelesai,
            tujuan,
            keperluan,
            penumpang,
          });
          if (!Array.isArray(createdRes)) {
            for (let i = 1; i < chosenItems.length; i++) {
              await performAction<PeminjamanAset>('createLoan', {
                jenisAset,
                asetId: chosenItems[i].id,
                namaAset: chosenItems[i].label,
                tanggalMulai,
                tanggalSelesai,
                jamMulai,
                jamSelesai,
                tujuan,
                keperluan,
                penumpang,
              });
            }
          }
          notify(
            'success',
            `Permohonan ${chosenItems.length} peralatan (${chosenItems.map((c) => c.label).join(', ')}) berhasil dikirim.`,
          );
        }
      } else {
        const chosen = assetOptions.find((o) => o.id === asetId) || assetOptions[0];
        if (!chosen) {
          notify('error', 'Pilih unit kendaraan terlebih dahulu.');
          return;
        }
        const created = await performAction<PeminjamanAset>('createLoan', {
          jenisAset,
          asetId: chosen.id,
          namaAset: chosen.label,
          tanggalMulai,
          tanggalSelesai,
          jamMulai,
          jamSelesai,
          tujuan,
          keperluan,
          penumpang,
          perluSupir,
        });
        notify('success', `Permohonan ${created.namaAset} berhasil dikirim.`);
      }
      loanDraft.clearDraft();
      setFormOpen(false);
      setFormStep(0);
      setMaxStep(0);
      setSelectedEquipmentIds([]);
      setPerluSupir(true);
      setTujuan('');
      setKeperluan('');
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Gagal mengajukan peminjaman.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleProcessApproval = async (nextStatus: PeminjamanAset['status']) => {
    if (!approvalTarget) return;
    setSubmitting(true);
    try {
      await performAction('approveLoan', {
        pinjamId: approvalTarget.pinjamId,
        updates: {
          status: nextStatus,
          driverId: approvalTarget.jenisAset === 'Kendaraan' ? driverId : undefined,
          catatanApprover,
          kmAwal: kmAwal || undefined,
          kmAkhir: kmAkhir || undefined,
          bbmLiter: bbmLiter || undefined,
        },
      });
      notify('success', `Status peminjaman diperbarui menjadi ${nextStatus}.`);
      setApprovalTarget(null);
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Gagal memperbarui peminjaman.');
    } finally {
      setSubmitting(false);
    }
  };

  const maintenanceLogs = useMemo(() => {
    const list = snapshot.pemeliharaanKendaraan || [];
    return [...list].sort((a, b) => (b.tanggal + b.createdAt).localeCompare(a.tanggal + a.createdAt));
  }, [snapshot.pemeliharaanKendaraan]);

  const filteredMaintenance = useMemo(() => {
    return maintenanceLogs.filter((m) => {
      if (mntFilterKendaraan !== 'ALL' && m.kendaraanId !== mntFilterKendaraan) return false;
      if (mntFilterJenis !== 'ALL' && m.jenisKegiatan !== mntFilterJenis) return false;
      return true;
    });
  }, [maintenanceLogs, mntFilterKendaraan, mntFilterJenis]);

  const pagedMaintenance = paginateList(filteredMaintenance, mntPage, 10);

  const maintenanceStats = useMemo(() => {
    const totalBiaya = maintenanceLogs.reduce((sum, m) => sum + (Number(m.biayaRp) || 0), 0);
    const totalLiterLog = maintenanceLogs.reduce((sum, m) => sum + (Number(m.literBbm) || 0), 0);
    const totalServis = maintenanceLogs.filter(
      (m) => m.jenisKegiatan === 'Servis Berkala' || m.jenisKegiatan === 'Perbaikan',
    ).length;
    const inMaintenanceCount = snapshot.kendaraan.filter((k) => k.status === 'Perawatan').length;
    return { totalBiaya, totalLiterLog, totalServis, inMaintenanceCount };
  }, [maintenanceLogs, snapshot.kendaraan]);

  const vehicleSummaryMap = useMemo(() => {
    const result: Record<
      string,
      { lastOdo: number; totalLiter: number; totalBiaya: number; nextServiceKm?: number }
    > = {};
    for (const veh of snapshot.kendaraan) {
      const mLogs = maintenanceLogs.filter((m) => m.kendaraanId === veh.kendaraanId);
      const loanLogs = snapshot.peminjaman.filter(
        (l) => l.jenisAset === 'Kendaraan' && l.asetId === veh.kendaraanId,
      );
      const maxMntOdo = mLogs.reduce((mx, m) => Math.max(mx, Number(m.odometerKm) || 0), 0);
      const maxLoanOdo = loanLogs.reduce((mx, l) => Math.max(mx, Number(l.kmAkhir) || 0), 0);
      const totalLiterMnt = mLogs.reduce((sum, m) => sum + (Number(m.literBbm) || 0), 0);
      const totalLiterLoan = loanLogs.reduce((sum, l) => sum + (Number(l.bbmLiter) || 0), 0);
      const totalBiaya = mLogs.reduce((sum, m) => sum + (Number(m.biayaRp) || 0), 0);
      const latestWithService = mLogs.find((m) => m.servisBerikutnyaKm && m.servisBerikutnyaKm > 0);
      result[veh.kendaraanId] = {
        lastOdo: Math.max(maxMntOdo, maxLoanOdo),
        totalLiter: Number((totalLiterMnt + totalLiterLoan).toFixed(1)),
        totalBiaya,
        nextServiceKm: latestWithService?.servisBerikutnyaKm,
      };
    }
    return result;
  }, [snapshot.kendaraan, snapshot.peminjaman, maintenanceLogs]);

  const openNewMaintenanceModal = (presetKendaraanId?: string) => {
    const targetVehId = presetKendaraanId || snapshot.kendaraan[0]?.kendaraanId || '';
    const vInfo = vehicleSummaryMap[targetVehId];
    setEditingMnt(null);
    setMntKendaraanId(targetVehId);
    setMntTanggal(today);
    setMntJenisKegiatan('Pengisian BBM');
    setMntOdometerKm(vInfo?.lastOdo || 0);
    setMntLiterBbm('');
    setMntJenisBbm('Pertamax');
    setMntBiayaRp(0);
    setMntBengkelSpbu('');
    setMntServisBerikutnyaKm('');
    setMntStatusKendaraan('');
    setMntKeterangan('');
    setMntModalOpen(true);
  };

  const openEditMaintenanceModal = (rec: PemeliharaanKendaraanBbm) => {
    setEditingMnt(rec);
    setMntKendaraanId(rec.kendaraanId);
    setMntTanggal(rec.tanggal);
    setMntJenisKegiatan(rec.jenisKegiatan);
    setMntOdometerKm(rec.odometerKm || 0);
    setMntLiterBbm(rec.literBbm !== undefined ? String(rec.literBbm) : '');
    setMntJenisBbm(rec.jenisBbm || 'Pertamax');
    setMntBiayaRp(rec.biayaRp || 0);
    setMntBengkelSpbu(rec.bengkelAtauSpbu || '');
    setMntServisBerikutnyaKm(rec.servisBerikutnyaKm !== undefined ? String(rec.servisBerikutnyaKm) : '');
    setMntStatusKendaraan('');
    setMntKeterangan(rec.keterangan || '');
    setMntModalOpen(true);
  };

  const handleSaveMaintenance = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      await performAction('savePemeliharaanKendaraan', {
        maintenanceId: editingMnt?.maintenanceId,
        kendaraanId: mntKendaraanId,
        tanggal: mntTanggal,
        jenisKegiatan: mntJenisKegiatan,
        odometerKm: mntOdometerKm,
        literBbm: mntJenisKegiatan === 'Pengisian BBM' && mntLiterBbm !== '' ? Number(mntLiterBbm) : undefined,
        jenisBbm: mntJenisKegiatan === 'Pengisian BBM' ? mntJenisBbm : undefined,
        biayaRp: mntBiayaRp,
        bengkelAtauSpbu: mntBengkelSpbu,
        servisBerikutnyaKm:
          (mntJenisKegiatan === 'Servis Berkala' || mntJenisKegiatan === 'Perbaikan') &&
          mntServisBerikutnyaKm !== ''
            ? Number(mntServisBerikutnyaKm)
            : undefined,
        statusKendaraan: mntStatusKendaraan || undefined,
        keterangan: mntKeterangan,
      });
      notify(
        'success',
        editingMnt ? 'Catatan pemeliharaan & BBM berhasil diperbarui.' : 'Catatan pemeliharaan & BBM berhasil disimpan.',
      );
      setMntModalOpen(false);
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Gagal menyimpan catatan pemeliharaan.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleDeleteMaintenance = async (rec: PemeliharaanKendaraanBbm) => {
    try {
      await performAction('deletePemeliharaanKendaraan', { maintenanceId: rec.maintenanceId });
      notify('success', `Catatan ${rec.jenisKegiatan} (${rec.namaKendaraan}) dihapus.`);
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Gagal menghapus catatan pemeliharaan.');
    }
  };

  const handleToggleVehicleStatus = async (veh: Kendaraan) => {
    const nextStatus: Kendaraan['status'] = veh.status === 'Perawatan' ? 'Tersedia' : 'Perawatan';
    try {
      await performAction('saveMasterRecord', {
        collection: 'kendaraan',
        op: 'update',
        idField: 'kendaraanId',
        idValue: veh.kendaraanId,
        record: { status: nextStatus },
      });
      notify('success', `Status ${veh.merkJenis} diperbarui menjadi ${nextStatus}.`);
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Gagal memperbarui status kendaraan.');
    }
  };

  const openNewSipLaptopModal = () => {
    if (!canManageTurt) return;
    const activeLaptopIds = new Set(sipLaptopLogs.filter((s) => s.status === 'Aktif').map((s) => s.alatId));
    const defaultLaptop =
      laptopMasterList.find((l) => l.status !== 'Dipinjam' && l.kondisi !== 'Perbaikan' && !activeLaptopIds.has(l.alatId)) ||
      laptopMasterList[0];

    setEditingSip(null);
    setSipAlatId(defaultLaptop ? defaultLaptop.alatId : '__MANUAL__');
    setSipManualNamaLaptop('');
    setSipManualKodeAset('');
    setSipSpesifikasiSn('');
    setSipSumberPeminjam(sortedPegawai.length > 0 ? 'pegawai' : 'manual');
    setSipPegawaiId(sortedPegawai[0]?.pegawaiId || '');
    setSipManualNama('');
    setSipManualNip('');
    setSipManualJabatan('');
    setSipManualUnitId(snapshot.unitKerja[0]?.unitId || 'UNIT-UMUM');
    setSipNomor('');
    setSipTglMulai(today);
    setSipTanpaBatasAkhir(true);
    setSipTglBerakhir('');
    setSipTglKembali(today);
    setSipStatus('Aktif');
    setSipKondisiPinjam(defaultLaptop?.kondisi === 'Perbaikan' ? 'Perbaikan' : 'Baik');
    setSipKondisiKembali('Baik');
    setSipKeperluan('');
    setSipCatatan('');
    setSipNamaDokumen('');
    setSipDocDataUrl(undefined);
    setSipModalOpen(true);
  };

  const openEditSipLaptopModal = (rec: SipLaptopRecord) => {
    if (!canManageTurt) return;
    const matchedMaster = snapshot.peralatan.find((p) => p.alatId === rec.alatId);
    const matchedPegawai = sortedPegawai.find(
      (p) => p.pegawaiId === rec.peminjamId || (rec.nipPeminjam && rec.nipPeminjam !== '-' && p.nip === rec.nipPeminjam),
    );

    setEditingSip(rec);
    setSipAlatId(matchedMaster ? matchedMaster.alatId : '__MANUAL__');
    setSipManualNamaLaptop(matchedMaster ? '' : rec.namaLaptop);
    setSipManualKodeAset(matchedMaster ? '' : rec.kodeAset || '');
    setSipSpesifikasiSn(rec.spesifikasiAtauSn || '');
    setSipSumberPeminjam(matchedPegawai ? 'pegawai' : 'manual');
    setSipPegawaiId(matchedPegawai?.pegawaiId || sortedPegawai[0]?.pegawaiId || '');
    setSipManualNama(matchedPegawai ? '' : rec.namaPeminjam);
    setSipManualNip(matchedPegawai ? '' : rec.nipPeminjam || '');
    setSipManualJabatan(matchedPegawai ? '' : rec.jabatanPeminjam || '');
    setSipManualUnitId(rec.unitId || snapshot.unitKerja[0]?.unitId || 'UNIT-UMUM');
    setSipNomor(rec.nomorSip || '');
    setSipTglMulai(rec.tanggalMulai);
    setSipTanpaBatasAkhir(!rec.tanggalBerakhir);
    setSipTglBerakhir(rec.tanggalBerakhir || '');
    setSipTglKembali(rec.tanggalKembali || today);
    setSipStatus(rec.status);
    setSipKondisiPinjam(rec.kondisiPinjam === 'Perbaikan' ? 'Perbaikan' : 'Baik');
    setSipKondisiKembali(rec.kondisiKembali || 'Baik');
    setSipKeperluan(rec.keperluan || '');
    setSipCatatan(rec.catatan || '');
    setSipNamaDokumen(rec.namaDokumenSip || '');
    setSipDocDataUrl(undefined);
    setSipModalOpen(true);
  };

  const handleSipFileChange = (file: File | undefined) => {
    if (!file) return;
    if (file.size > MAX_SIP_FILE_BYTES) {
      notify('error', 'Ukuran dokumen SIP maksimal 3 MB.');
      return;
    }
    setSipNamaDokumen(file.name);
    const reader = new FileReader();
    reader.onload = () => setSipDocDataUrl(String(reader.result || ''));
    reader.readAsDataURL(file);
  };

  const handleSaveSipLaptop = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canManageTurt) return;

    const isManualLaptop = sipAlatId === '__MANUAL__' || !sipAlatId;
    const masterEq = isManualLaptop ? undefined : snapshot.peralatan.find((p) => p.alatId === sipAlatId);
    const resolvedNamaLaptop = isManualLaptop ? sipManualNamaLaptop.trim() : masterEq?.namaAlat || '';
    if (!resolvedNamaLaptop) {
      notify('error', 'Pilih unit laptop atau isi nama perangkat laptop secara manual.');
      return;
    }

    let peminjamPayload: {
      peminjamId: string;
      namaPeminjam: string;
      nipPeminjam: string;
      jabatanPeminjam: string;
      unitId: string;
    };

    if (sipSumberPeminjam === 'pegawai') {
      const pgw = sortedPegawai.find((p) => p.pegawaiId === sipPegawaiId);
      if (!pgw) {
        notify('error', 'Pilih pegawai dari Database Pegawai atau gunakan Input Manual.');
        return;
      }
      peminjamPayload = {
        peminjamId: pgw.pegawaiId,
        namaPeminjam: pgw.nama,
        nipPeminjam: pgw.nip || '-',
        jabatanPeminjam: pgw.jabatan || '',
        unitId: pgw.unitId || pgw.unitKerja || 'UNIT-UMUM',
      };
    } else {
      const namaManual = sipManualNama.trim();
      if (!namaManual) {
        notify('error', 'Nama lengkap pegawai pemegang laptop wajib diisi.');
        return;
      }
      peminjamPayload = {
        peminjamId: editingSip?.peminjamId || `PGW-MAN-${Date.now()}`,
        namaPeminjam: namaManual,
        nipPeminjam: sipManualNip.trim() || '-',
        jabatanPeminjam: sipManualJabatan.trim(),
        unitId: sipManualUnitId || 'UNIT-UMUM',
      };
    }

    const effectiveEnd = sipTanpaBatasAkhir ? '' : sipTglBerakhir.trim();
    if (effectiveEnd && effectiveEnd < sipTglMulai) {
      notify('error', 'Tanggal berakhir SIP tidak boleh lebih awal dari tanggal mulai.');
      return;
    }
    if (!sipKeperluan.trim()) {
      notify('error', 'Uraian keperluan kerja wajib diisi.');
      return;
    }

    setSubmitting(true);
    try {
      await performAction('saveSipLaptop', {
        sipId: editingSip?.sipId,
        alatId: isManualLaptop ? (editingSip && !snapshot.peralatan.some((p) => p.alatId === editingSip.alatId) ? editingSip.alatId : '') : masterEq?.alatId,
        kodeAset: isManualLaptop ? sipManualKodeAset.trim() : masterEq?.kode || '',
        namaLaptop: resolvedNamaLaptop,
        spesifikasiAtauSn: sipSpesifikasiSn.trim(),
        ...peminjamPayload,
        nomorSip: sipNomor.trim(),
        tanggalMulai: sipTglMulai,
        tanggalBerakhir: effectiveEnd,
        tanggalKembali: sipStatus === 'Dikembalikan' ? sipTglKembali : '',
        keperluan: sipKeperluan.trim(),
        kondisiPinjam: sipKondisiPinjam,
        kondisiKembali: sipStatus === 'Dikembalikan' ? sipKondisiKembali : '',
        status: sipStatus,
        namaDokumenSip: sipNamaDokumen,
        ...(sipDocDataUrl !== undefined ? { docDataUrlSip: sipDocDataUrl } : {}),
        catatan: sipCatatan.trim(),
      });
      notify(
        'success',
        editingSip
          ? `Riwayat SIP Laptop ${resolvedNamaLaptop} berhasil diperbarui.`
          : `SIP Laptop ${resolvedNamaLaptop} (${peminjamPayload.namaPeminjam}) berhasil direkam.`,
      );
      setSipModalOpen(false);
      if (sipFilterStatus !== 'ALL' && sipFilterStatus !== sipStatus) {
        setSipFilterStatus('ALL');
      }
      if (sipSearch.trim()) {
        setSipSearch('');
      }
      setSipPage(1);
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Gagal menyimpan Riwayat SIP Laptop.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleConfirmReturnSip = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canManageTurt || !sipReturnTarget) return;
    if (sipReturnTanggal < sipReturnTarget.tanggalMulai) {
      notify('error', 'Tanggal pengembalian tidak boleh lebih awal dari tanggal mulai SIP.');
      return;
    }
    setSubmitting(true);
    try {
      await performAction('returnSipLaptop', {
        sipId: sipReturnTarget.sipId,
        tanggalKembali: sipReturnTanggal,
        kondisiKembali: sipReturnKondisi,
        catatan: sipReturnCatatan.trim(),
      });
      notify('success', `Laptop ${sipReturnTarget.namaLaptop} dicatat sudah dikembalikan.`);
      setSipReturnTarget(null);
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Gagal memproses pengembalian laptop.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleDeleteSipLaptop = async (rec: SipLaptopRecord) => {
    if (!canManageTurt) return;
    try {
      await performAction('deleteSipLaptop', { sipId: rec.sipId });
      notify('success', `Riwayat SIP Laptop ${rec.namaLaptop} (${rec.namaPeminjam}) dihapus.`);
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Gagal menghapus Riwayat SIP Laptop.');
    }
  };

  const handleOpenSipDocument = async (rec: SipLaptopRecord) => {
    const fallbackName = rec.namaDokumenSip || `Dokumen_SIP_Laptop_${rec.sipId}.pdf`;
    if (rec.docDataUrlSip) {
      setSipPreview({
        fileName: fallbackName,
        dataUrl: rec.docDataUrlSip,
        title: `${rec.namaLaptop} · ${rec.namaPeminjam}`,
      });
      return;
    }
    const fileId = rec.docDriveIdSip || rec.sipId;
    if (!token) {
      notify('error', 'Sesi login diperlukan untuk membuka dokumen SIP.');
      return;
    }
    setLoadingSipDocId(rec.sipId);
    try {
      const res = await callPintuApi<{ fileName?: string; dataUrl?: string }>('getPrivateFile', { fileId }, token);
      if (res?.dataUrl) {
        setSipPreview({
          fileName: res.fileName || fallbackName,
          dataUrl: res.dataUrl,
          title: `${rec.namaLaptop} · ${rec.namaPeminjam}`,
        });
      } else {
        notify('error', 'Dokumen SIP tidak ditemukan.');
      }
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Gagal memuat dokumen SIP.');
    } finally {
      setLoadingSipDocId(null);
    }
  };

  const triggerDownloadDataUrl = (dataUrl: string, fileName: string) => {
    const a = document.createElement('a');
    a.href = dataUrl;
    a.download = fileName;
    a.click();
  };

  const turtWaContact = snapshot.config.waContacts[0];

  return (
    <div className="space-y-5">
      {/* Header + KPI */}
      <div className="flex flex-col gap-4 rounded-xl border border-[#E5EAF1] bg-white p-5 sm:flex-row sm:items-center sm:justify-between dark:border-[#1E3557] dark:bg-[#0C1E3A]">
        <div className="min-w-0 flex-1">
          <h1 className="font-display text-xl font-bold text-slate-900 dark:text-white">
            Peminjaman Kendaraan & Peralatan Elektronik
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Validasi anti-bentrok multi-hari, penugasan driver, dan integrasi WhatsApp Gateway
          </p>
        </div>
        {canRequest && (
          <button
            type="button"
            onClick={() => {
              setJenisAset('Kendaraan');
              setAsetId(snapshot.kendaraan[0]?.kendaraanId || '');
              setSelectedEquipmentIds([]);
              setPerluSupir(true);
              setFormOpen(true);
            }}
            className="inline-flex shrink-0 items-center gap-2 self-start rounded-lg bg-pintu-primary px-4 py-2.5 text-xs font-semibold whitespace-nowrap text-pintu-on-primary hover:bg-pintu-secondary sm:self-auto"
          >
            <Plus className="h-4 w-4 shrink-0 text-pintu-accent" />
            Ajukan Peminjaman
          </button>
        )}
      </div>

      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <div className="rounded-xl border border-[#E5EAF1] bg-white p-4 dark:border-[#1E3557] dark:bg-[#0C1E3A]">
          <p className="text-xs text-slate-500 dark:text-slate-400">Mobil Sedang Aktif</p>
          <p className="font-mono-tabular mt-1 text-2xl font-bold text-slate-900 dark:text-white">{kpiStats.carActive}</p>
        </div>
        <div className="rounded-xl border border-[#E5EAF1] bg-white p-4 dark:border-[#1E3557] dark:bg-[#0C1E3A]">
          <p className="text-xs text-slate-500 dark:text-slate-400">Peralatan Dipinjam</p>
          <p className="font-mono-tabular mt-1 text-2xl font-bold text-slate-900 dark:text-white">{kpiStats.eqActive}</p>
          {kpiStats.sipActive > 0 && (
            <p className="font-mono-tabular mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
              Termasuk {kpiStats.sipActive} SIP Laptop aktif
            </p>
          )}
        </div>
        <div className="rounded-xl border border-[#E5EAF1] bg-white p-4 dark:border-[#1E3557] dark:bg-[#0C1E3A]">
          <p className="text-xs text-slate-500 dark:text-slate-400">Menunggu Persetujuan</p>
          <p className="font-mono-tabular mt-1 text-2xl font-bold text-amber-600 dark:text-amber-400">{kpiStats.waiting}</p>
        </div>
        <div className="rounded-xl border border-[#E5EAF1] bg-white p-4 dark:border-[#1E3557] dark:bg-[#0C1E3A]">
          <p className="text-xs text-slate-500 dark:text-slate-400">Total Transaksi</p>
          <p className="font-mono-tabular mt-1 text-2xl font-bold text-slate-900 dark:text-white">{kpiStats.total}</p>
        </div>
      </div>

      {/* Widget Ketersediaan Aset & Ruangan Real-Time Sebelum Mengajukan */}
      <RealTimeAvailabilityWidget
        defaultCategory="semua"
        collapsible
        defaultExpanded
        canRequestLoan={canRequest}
        canBookAgenda={canAccessMenu(currentUser, 'rekam-agenda')}
        onPickAsset={(payload) => {
          setJenisAset(payload.jenisAset);
          setAsetId(payload.asetId);
          setSelectedEquipmentIds(payload.jenisAset === 'Peralatan' ? [payload.asetId] : []);
          setPerluSupir(true);
          setTanggalMulai(payload.tanggalMulai);
          setTanggalSelesai(payload.tanggalSelesai);
          setJamMulai(payload.jamMulai);
          setJamSelesai(payload.jamSelesai);
          setFormOpen(true);
        }}
        onPickRoom={() => setActiveMenu('rekam-agenda')}
      />

      {/* Sub-Tab Terpadu */}
      <div className="grid grid-cols-1 gap-1.5 rounded-xl border border-[#E5EAF1] bg-white p-1.5 sm:flex sm:flex-wrap dark:border-[#1E3557] dark:bg-[#0C1E3A]">
        {[
          { id: 'permohonan' as const, label: 'Daftar Permohonan & Approval' },
          { id: 'ketersediaan' as const, label: 'Status Ketersediaan Armada & Alat' },
          { id: 'sip-laptop' as const, label: 'Riwayat SIP Laptop' },
          ...(canManageTurt
            ? [{ id: 'pemeliharaan' as const, label: 'Pemeliharaan Kendaraan dan BBM' }]
            : []),
        ].map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setSubTab(t.id)}
            className={`min-h-[42px] rounded-lg px-4 py-2 text-left text-xs font-semibold transition sm:min-h-0 sm:text-center ${
              activeSubTab === t.id
                ? 'bg-pintu-primary text-pintu-on-primary'
                : 'text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {activeSubTab === 'permohonan' && (
        <div className="min-w-0 rounded-xl border border-[#E5EAF1] bg-white p-4 sm:p-5 dark:border-[#1E3557] dark:bg-[#0C1E3A]">
          {/* Mobile PWA Card List */}
          <div className="space-y-3 md:hidden">
            {paged.rows.length === 0 ? (
              <div className="rounded-xl border border-[#E5EAF1] bg-[#F8FAFC] px-4 py-8 text-center text-xs text-slate-500 dark:border-[#1E3557] dark:bg-[#091830] dark:text-slate-400">
                Belum ada data permohonan peminjaman kendaraan atau peralatan.
              </div>
            ) : (
              paged.rows.map((ln) => {
                const showProcess = canApprove || canManageTurt;
                const showWa = Boolean(turtWaContact);
                const approverName = resolveApproverName(ln, snapshot.users, currentUser);
                const assetNupLabel = resolveLoanNupLabel(ln);
                return (
                  <div
                    key={ln.pinjamId}
                    className="min-w-0 rounded-xl border border-[#E5EAF1] bg-[#F8FAFC] p-3.5 dark:border-[#1E3557] dark:bg-[#091830]"
                  >
                    <div className="flex min-w-0 items-start justify-between gap-2.5">
                      <div className="min-w-0 flex-1">
                        <p className="text-sm font-semibold break-words text-slate-900 dark:text-white">{ln.namaAset}</p>
                        {assetNupLabel && (
                          <p className="font-mono-tabular mt-0.5 text-[11px] font-medium text-slate-600 dark:text-slate-300">
                            {assetNupLabel}
                          </p>
                        )}
                        <p className="font-mono-tabular mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                          {ln.pinjamId} · {ln.jenisAset}
                        </p>
                      </div>
                      <div className="shrink-0">
                        <StatusLabel status={ln.status} />
                      </div>
                    </div>

                    <div className="mt-2.5 space-y-1.5 border-t border-[#E5EAF1] pt-2.5 text-xs dark:border-[#1E3557]">
                      <div className="flex items-start justify-between gap-2">
                        <span className="shrink-0 text-slate-500 dark:text-slate-400">Pemohon</span>
                        <span className="text-right font-medium text-slate-900 dark:text-white">{ln.namaPemohon}</span>
                      </div>
                      <div className="flex items-start justify-between gap-2">
                        <span className="shrink-0 text-slate-500 dark:text-slate-400">Jadwal</span>
                        <span className="font-mono-tabular text-right text-slate-700 dark:text-slate-200">
                          {formatTanggalIndo(ln.tanggalMulai)}
                          {ln.tanggalSelesai !== ln.tanggalMulai ? ` – ${formatTanggalIndo(ln.tanggalSelesai)}` : ''}
                          <span className="block text-[11px] text-slate-500 dark:text-slate-400">
                            {formatRentangJamWib(ln.jamMulai, ln.jamSelesai)}
                          </span>
                        </span>
                      </div>
                      <div className="flex items-start justify-between gap-2">
                        <span className="shrink-0 text-slate-500 dark:text-slate-400">Tujuan</span>
                        <span className="text-right break-words text-slate-700 dark:text-slate-200">{ln.tujuan}</span>
                      </div>
                      {ln.namaDriver ? (
                        <div className="flex items-start justify-between gap-2">
                          <span className="shrink-0 text-slate-500 dark:text-slate-400">Driver</span>
                          <span className="text-right font-medium text-slate-800 dark:text-slate-200">
                            {ln.namaDriver}
                          </span>
                        </div>
                      ) : ln.jenisAset === 'Kendaraan' ? (
                        <div className="flex items-start justify-between gap-2">
                          <span className="shrink-0 text-slate-500 dark:text-slate-400">Kebutuhan Supir</span>
                          <span
                            className={`text-right font-medium ${
                              ln.perluSupir === false
                                ? 'text-sky-700 dark:text-sky-300'
                                : 'text-slate-700 dark:text-slate-200'
                            }`}
                          >
                            {ln.perluSupir === false ? 'Tanpa Supir (Bawa Sendiri)' : 'Dengan Supir'}
                          </span>
                        </div>
                      ) : null}
                      {approverName && ln.status !== 'Menunggu' && (
                        <div className="flex items-start justify-between gap-2">
                          <span className="shrink-0 text-slate-500 dark:text-slate-400">
                            {getApproverActionLabel(ln.status)}
                          </span>
                          <span className="text-right font-medium text-slate-800 dark:text-slate-200">
                            {approverName}
                          </span>
                        </div>
                      )}
                      {ln.catatanApprover && (
                        <div className="flex items-start justify-between gap-2">
                          <span className="shrink-0 text-slate-500 dark:text-slate-400">Catatan</span>
                          <span className="text-right break-words text-slate-600 dark:text-slate-300">
                            {ln.catatanApprover}
                          </span>
                        </div>
                      )}
                    </div>

                    {(showProcess || showWa) && (
                      <div
                        className={`mt-3 grid gap-2 border-t border-[#E5EAF1] pt-2.5 dark:border-[#1E3557] ${
                          showProcess && showWa ? 'grid-cols-2' : 'grid-cols-1'
                        }`}
                      >
                        {showProcess && (
                          <button
                            type="button"
                            onClick={() => {
                              setApprovalTarget(ln);
                              setDriverId(
                                ln.driverId ||
                                  (ln.jenisAset === 'Kendaraan' && ln.perluSupir === false
                                    ? ''
                                    : snapshot.drivers[0]?.driverId || ''),
                              );
                              setCatatanApprover(ln.catatanApprover || '');
                              setKmAwal(ln.kmAwal || 0);
                              setKmAkhir(ln.kmAkhir || 0);
                              setBbmLiter(ln.bbmLiter || 0);
                            }}
                            className="inline-flex min-h-[44px] w-full items-center justify-center rounded-lg bg-pintu-primary px-3 py-2 text-xs font-semibold text-pintu-on-primary hover:bg-pintu-secondary"
                          >
                            Proses
                          </button>
                        )}
                        {turtWaContact && (
                          <a
                            href={buildWhatsAppLink(
                              turtWaContact.noWa,
                              `[PINTU] Notifikasi Peminjaman ${ln.pinjamId}\nAset: ${ln.namaAset}\nPemohon: ${ln.namaPemohon}\nTanggal: ${ln.tanggalMulai} (${formatRentangJamWib(ln.jamMulai, ln.jamSelesai)})\nTujuan: ${ln.tujuan}${ln.jenisAset === 'Kendaraan' ? `\nSupir: ${ln.perluSupir === false ? 'Tanpa Supir (Bawa Sendiri)' : ln.namaDriver || 'Dengan Supir'}` : ''}\nStatus: ${ln.status}${approverName && ln.status !== 'Menunggu' ? `\n${getApproverActionLabel(ln.status)}: ${approverName}` : ''}`,
                            )}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex min-h-[44px] w-full items-center justify-center gap-1.5 rounded-lg border border-emerald-600 bg-white px-3 py-2 text-xs font-semibold text-emerald-700 hover:bg-emerald-50 dark:bg-[#0C1E3A] dark:text-emerald-400"
                          >
                            <MessageCircle className="h-3.5 w-3.5 shrink-0" />
                            WA TURT
                          </a>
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
                  <th className="py-2.5 pr-4 font-medium">ID / Jenis</th>
                  <th className="py-2.5 pr-4 font-medium">Aset Dipinjam</th>
                  <th className="py-2.5 pr-4 font-medium">Pemohon</th>
                  <th className="py-2.5 pr-4 font-medium">Jadwal</th>
                  <th className="py-2.5 pr-4 font-medium">Tujuan & Driver</th>
                  <th className="py-2.5 pr-4 font-medium">Status</th>
                  <th className="py-2.5 font-medium">Aksi & WhatsApp</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E5EAF1] dark:divide-[#1E3557]">
                {paged.rows.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="py-8 text-center text-slate-500 dark:text-slate-400">
                      Belum ada data permohonan peminjaman kendaraan atau peralatan.
                    </td>
                  </tr>
                ) : (
                  paged.rows.map((ln) => {
                    const approverName = resolveApproverName(ln, snapshot.users, currentUser);
                    const assetNupLabel = resolveLoanNupLabel(ln);
                    return (
                    <tr key={ln.pinjamId} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                      <td className="py-3 pr-4">
                        <p className="font-mono-tabular font-semibold text-slate-900 dark:text-white">{ln.pinjamId}</p>
                        <p className="text-[11px] text-slate-500 dark:text-slate-400">{ln.jenisAset}</p>
                      </td>
                      <td className="py-3 pr-4">
                        <p className="font-medium text-slate-900 dark:text-white">{ln.namaAset}</p>
                        {assetNupLabel && (
                          <p className="font-mono-tabular mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                            {assetNupLabel}
                          </p>
                        )}
                      </td>
                      <td className="py-3 pr-4 text-slate-700 dark:text-slate-200">{ln.namaPemohon}</td>
                      <td className="font-mono-tabular whitespace-nowrap py-3 pr-4 text-slate-700 dark:text-slate-300">
                        {formatTanggalIndo(ln.tanggalMulai)}
                        {ln.tanggalSelesai !== ln.tanggalMulai ? ` – ${formatTanggalIndo(ln.tanggalSelesai)}` : ''}
                        <div className="text-[11px] text-slate-500 dark:text-slate-400">
                          {formatRentangJamWib(ln.jamMulai, ln.jamSelesai)}
                        </div>
                      </td>
                      <td className="py-3 pr-4 text-slate-700 dark:text-slate-200">
                        <p>{ln.tujuan}</p>
                        {ln.namaDriver ? (
                          <p className="text-[11px] text-slate-500 dark:text-slate-400">Driver: {ln.namaDriver}</p>
                        ) : ln.jenisAset === 'Kendaraan' ? (
                          <p
                            className={`text-[11px] ${
                              ln.perluSupir === false
                                ? 'font-medium text-sky-700 dark:text-sky-300'
                                : 'text-slate-500 dark:text-slate-400'
                            }`}
                          >
                            {ln.perluSupir === false ? 'Tanpa Supir (Bawa Sendiri)' : 'Dengan Supir'}
                          </p>
                        ) : null}
                      </td>
                      <td className="py-3 pr-4">
                        <StatusLabel status={ln.status} />
                        {approverName && ln.status !== 'Menunggu' && (
                          <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
                            {getApproverActionLabel(ln.status)}:{' '}
                            <span className="font-medium text-slate-700 dark:text-slate-200">{approverName}</span>
                          </p>
                        )}
                      </td>
                      <td className="py-3">
                        <div className="flex flex-wrap items-center gap-1.5">
                          {(canApprove || canManageTurt) && (
                            <button
                              type="button"
                              onClick={() => {
                                setApprovalTarget(ln);
                                setDriverId(
                                  ln.driverId ||
                                    (ln.jenisAset === 'Kendaraan' && ln.perluSupir === false
                                      ? ''
                                      : snapshot.drivers[0]?.driverId || ''),
                                );
                                setCatatanApprover(ln.catatanApprover || '');
                                setKmAwal(ln.kmAwal || 0);
                                setKmAkhir(ln.kmAkhir || 0);
                                setBbmLiter(ln.bbmLiter || 0);
                              }}
                              className="rounded-md bg-pintu-primary px-2.5 py-1 text-[11px] font-semibold text-pintu-on-primary hover:bg-pintu-secondary"
                            >
                              Proses
                            </button>
                          )}
                          {turtWaContact && (
                            <a
                              href={buildWhatsAppLink(
                                turtWaContact.noWa,
                                `[PINTU] Notifikasi Peminjaman ${ln.pinjamId}\nAset: ${ln.namaAset}\nPemohon: ${ln.namaPemohon}\nTanggal: ${ln.tanggalMulai} (${formatRentangJamWib(ln.jamMulai, ln.jamSelesai)})\nTujuan: ${ln.tujuan}${ln.jenisAset === 'Kendaraan' ? `\nSupir: ${ln.perluSupir === false ? 'Tanpa Supir (Bawa Sendiri)' : ln.namaDriver || 'Dengan Supir'}` : ''}\nStatus: ${ln.status}${approverName && ln.status !== 'Menunggu' ? `\n${getApproverActionLabel(ln.status)}: ${approverName}` : ''}`,
                              )}
                              target="_blank"
                              rel="noreferrer"
                              className="inline-flex items-center gap-1 rounded-md border border-emerald-600 px-2 py-1 text-[11px] font-medium text-emerald-700 hover:bg-emerald-50 dark:text-emerald-400"
                            >
                              <MessageCircle className="h-3 w-3" />
                              WA TURT
                            </a>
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
            totalItems={sortedLoans.length}
            onPageChange={setPage}
          />
        </div>
      )}

      {activeSubTab === 'ketersediaan' && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          <div className="flex flex-col justify-between gap-4 rounded-xl border border-[#E5EAF1] bg-white p-5 dark:border-[#1E3557] dark:bg-[#0C1E3A]">
            <div>
              <h2 className="mb-3 flex items-center gap-2 font-display text-sm font-semibold text-slate-900 dark:text-white">
                <Car className="h-4 w-4 text-pintu-ink dark:text-pintu-accent-dark" />
                Armada Kendaraan Dinas
              </h2>
              {snapshot.kendaraan.length === 0 ? (
                <p className="rounded-lg border border-dashed border-[#E5EAF1] px-4 py-6 text-center text-xs text-slate-500 dark:border-[#1E3557] dark:text-slate-400">
                  Belum ada data kendaraan dinas.
                </p>
              ) : (
                <div className="space-y-2.5">
                  {pagedKendaraanStatus.rows.map((k) => {
                    const activeLoan = snapshot.peminjaman.find(
                      (ln) =>
                        ln.jenisAset === 'Kendaraan' &&
                        ln.asetId === k.kendaraanId &&
                        (ln.status === 'Digunakan' || ln.status === 'Disetujui'),
                    );
                    const resolvedStatus =
                      k.status === 'Perawatan'
                        ? 'Perawatan'
                        : k.status === 'Digunakan' || Boolean(activeLoan)
                          ? 'Digunakan'
                          : 'Tersedia';
                    return (
                      <div
                        key={k.kendaraanId}
                        className="flex items-center justify-between gap-3 rounded-lg border border-[#E5EAF1] p-3 text-xs dark:border-[#1E3557]"
                      >
                        <div className="min-w-0">
                          <p className="font-semibold text-slate-900 dark:text-white">{k.merkJenis}</p>
                          <p className="font-mono-tabular text-slate-500 dark:text-slate-400">
                            {k.nopol} · Kapasitas {k.kapasitas} orang · {k.konsumsiBbmKmPerLiter} km/L
                          </p>
                          {resolvedStatus === 'Digunakan' && activeLoan && (
                            <p className="mt-0.5 truncate text-[11px] text-blue-700 dark:text-blue-300">
                              Pemohon: {activeLoan.namaPemohon} · {activeLoan.tujuan}
                            </p>
                          )}
                        </div>
                        <StatusLabel status={resolvedStatus} />
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
            <PaginationControls
              page={pagedKendaraanStatus.safePage}
              totalPages={pagedKendaraanStatus.totalPages}
              totalItems={snapshot.kendaraan.length}
              onPageChange={setKendaraanStatusPage}
            />
          </div>

          <div className="flex flex-col justify-between gap-4 rounded-xl border border-[#E5EAF1] bg-white p-5 dark:border-[#1E3557] dark:bg-[#0C1E3A]">
            <div>
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                <h2 className="flex items-center gap-2 font-display text-sm font-semibold text-slate-900 dark:text-white">
                  <Laptop className="h-4 w-4 text-pintu-ink dark:text-pintu-accent-dark" />
                  Peralatan Elektronik
                </h2>
                <span className="font-mono-tabular text-[11px] font-medium text-slate-500 dark:text-slate-400">
                  {hasPeralatanFilter
                    ? `${filteredPeralatanStatus.length} / ${snapshot.peralatan.length} Alat`
                    : `${snapshot.peralatan.length} Alat`}
                </span>
              </div>

              {snapshot.peralatan.length > 0 && (
                <div className="mb-3 space-y-2">
                  <div className="relative">
                    <Search className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                    <input
                      type="search"
                      value={peralatanSearch}
                      onChange={(e) => {
                        setPeralatanSearch(e.target.value);
                        setPeralatanStatusPage(1);
                      }}
                      placeholder="Cari kode, nama alat, kategori, atau peminjam SIP..."
                      className="h-9 w-full rounded-lg border border-[#E5EAF1] bg-[#F3F5F9] pr-8 pl-8 text-xs text-slate-900 outline-none focus:border-pintu-primary focus:bg-white dark:border-[#1E3557] dark:bg-[#091830] dark:text-white dark:focus:border-pintu-accent"
                    />
                    {peralatanSearch && (
                      <button
                        type="button"
                        onClick={() => {
                          setPeralatanSearch('');
                          setPeralatanStatusPage(1);
                        }}
                        aria-label="Hapus pencarian peralatan"
                        className="absolute top-1/2 right-2.5 -translate-y-1/2 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                    <select
                      aria-label="Filter kategori peralatan"
                      value={peralatanKategoriFilter}
                      onChange={(e) => {
                        setPeralatanKategoriFilter(e.target.value as typeof peralatanKategoriFilter);
                        setPeralatanStatusPage(1);
                      }}
                      className="h-9 w-full rounded-lg border border-[#E5EAF1] bg-white px-2.5 text-xs text-slate-700 outline-none focus:border-pintu-primary dark:border-[#1E3557] dark:bg-[#091830] dark:text-slate-200 dark:focus:border-pintu-accent"
                    >
                      <option value="ALL">Semua Kategori</option>
                      <option value="Laptop">Laptop</option>
                      <option value="Kamera">Kamera</option>
                      <option value="Proyektor">Proyektor</option>
                      <option value="Audio">Audio</option>
                      <option value="Lainnya">Lainnya</option>
                    </select>
                    <select
                      aria-label="Filter status peralatan"
                      value={peralatanStatusFilter}
                      onChange={(e) => {
                        setPeralatanStatusFilter(e.target.value as typeof peralatanStatusFilter);
                        setPeralatanStatusPage(1);
                      }}
                      className="h-9 w-full rounded-lg border border-[#E5EAF1] bg-white px-2.5 text-xs text-slate-700 outline-none focus:border-pintu-primary dark:border-[#1E3557] dark:bg-[#091830] dark:text-slate-200 dark:focus:border-pintu-accent"
                    >
                      <option value="ALL">Semua Status</option>
                      <option value="Tersedia">Tersedia</option>
                      <option value="Dipinjam">Dipinjam</option>
                    </select>
                    <select
                      aria-label="Filter kondisi peralatan"
                      value={peralatanKondisiFilter}
                      onChange={(e) => {
                        setPeralatanKondisiFilter(e.target.value as typeof peralatanKondisiFilter);
                        setPeralatanStatusPage(1);
                      }}
                      className="h-9 w-full rounded-lg border border-[#E5EAF1] bg-white px-2.5 text-xs text-slate-700 outline-none focus:border-pintu-primary dark:border-[#1E3557] dark:bg-[#091830] dark:text-slate-200 dark:focus:border-pintu-accent"
                    >
                      <option value="ALL">Semua Kondisi</option>
                      <option value="Baik">Baik</option>
                      <option value="Perbaikan">Perbaikan</option>
                    </select>
                  </div>
                  {hasPeralatanFilter && (
                    <div className="flex justify-end">
                      <button
                        type="button"
                        onClick={resetPeralatanFilters}
                        className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-[11px] font-medium text-pintu-ink hover:bg-slate-100 dark:text-pintu-accent-dark dark:hover:bg-slate-800/60"
                      >
                        <RotateCcw className="h-3 w-3" />
                        Reset Filter
                      </button>
                    </div>
                  )}
                </div>
              )}

              {snapshot.peralatan.length === 0 ? (
                <p className="rounded-lg border border-dashed border-[#E5EAF1] px-4 py-6 text-center text-xs text-slate-500 dark:border-[#1E3557] dark:text-slate-400">
                  Belum ada data peralatan elektronik.
                </p>
              ) : filteredPeralatanStatus.length === 0 ? (
                <div className="rounded-lg border border-dashed border-[#E5EAF1] px-4 py-6 text-center text-xs text-slate-500 dark:border-[#1E3557] dark:text-slate-400">
                  <p>Tidak ada peralatan elektronik yang sesuai dengan pencarian atau filter.</p>
                  <button
                    type="button"
                    onClick={resetPeralatanFilters}
                    className="mt-2 inline-flex items-center gap-1 rounded-md border border-[#E5EAF1] bg-white px-2.5 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-50 dark:border-[#1E3557] dark:bg-[#091830] dark:text-slate-200 dark:hover:bg-slate-800"
                  >
                    <RotateCcw className="h-3 w-3" />
                    Tampilkan Semua
                  </button>
                </div>
              ) : (
                <div className="space-y-2.5">
                  {pagedPeralatanStatus.rows.map(({ item: a, activeSipEq, resolvedEqStatus }) => (
                    <div
                      key={a.alatId}
                      className="flex items-center justify-between gap-3 rounded-lg border border-[#E5EAF1] p-3 text-xs dark:border-[#1E3557]"
                    >
                      <div className="min-w-0">
                        <p className="font-semibold text-slate-900 dark:text-white">{a.namaAlat}</p>
                        <p className="text-slate-500 dark:text-slate-400">
                          {a.kode} · Kategori: {a.kategori} · Kondisi: {a.kondisi}
                        </p>
                        {activeSipEq && (
                          <p className="mt-0.5 truncate text-[11px] text-blue-700 dark:text-blue-300">
                            SIP Jangka Panjang · {activeSipEq.namaPeminjam}
                            {activeSipEq.nomorSip ? ` (${activeSipEq.nomorSip})` : ''}
                          </p>
                        )}
                      </div>
                      <StatusLabel status={resolvedEqStatus} />
                    </div>
                  ))}
                </div>
              )}
            </div>
            <PaginationControls
              page={pagedPeralatanStatus.safePage}
              totalPages={pagedPeralatanStatus.totalPages}
              totalItems={filteredPeralatanStatus.length}
              onPageChange={setPeralatanStatusPage}
            />
          </div>

          <div className="rounded-xl border border-[#E5EAF1] bg-white p-5 lg:col-span-2 dark:border-[#1E3557] dark:bg-[#0C1E3A]">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <h2 className="flex items-center gap-2 font-display text-sm font-semibold text-slate-900 dark:text-white">
                <Users className="h-4 w-4 text-pintu-ink dark:text-pintu-accent-dark" />
                Data Driver / Pengemudi Dinas
              </h2>
              <span className="font-mono-tabular text-[11px] font-medium text-slate-500 dark:text-slate-400">
                {snapshot.drivers.length} Driver
              </span>
            </div>
            {snapshot.drivers.length === 0 ? (
              <p className="rounded-lg border border-dashed border-[#E5EAF1] px-4 py-6 text-center text-xs text-slate-500 dark:border-[#1E3557] dark:text-slate-400">
                Belum ada data driver tercatat. Pengelolaan data driver tersedia di menu Pengaturan → Kendaraan, Alat &amp; Driver.
              </p>
            ) : (
              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                {snapshot.drivers.map((d) => {
                  const activeDrvLoan = snapshot.peminjaman.find(
                    (ln) =>
                      ln.jenisAset === 'Kendaraan' &&
                      ln.driverId === d.driverId &&
                      (ln.status === 'Digunakan' || ln.status === 'Disetujui'),
                  );
                  const resolvedDriverStatus =
                    d.status === 'Izin'
                      ? 'Izin'
                      : d.status === 'Bertugas' || Boolean(activeDrvLoan)
                        ? 'Bertugas'
                        : 'Siaga';
                  return (
                    <div
                      key={d.driverId}
                      className="flex items-center justify-between gap-3 rounded-lg border border-[#E5EAF1] p-3 text-xs dark:border-[#1E3557]"
                    >
                      <div className="min-w-0">
                        <p className="truncate font-semibold text-slate-900 dark:text-white">{d.nama}</p>
                        <p className="font-mono-tabular text-slate-500 dark:text-slate-400">
                          WA: {d.noWa || '-'}
                        </p>
                        {resolvedDriverStatus === 'Bertugas' && activeDrvLoan && (
                          <p className="mt-0.5 truncate text-[11px] text-blue-700 dark:text-blue-300">
                            Tugas: {activeDrvLoan.namaAset} · {activeDrvLoan.tujuan}
                          </p>
                        )}
                      </div>
                      <StatusLabel status={resolvedDriverStatus} />
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {activeSubTab === 'sip-laptop' && (
        <div className="space-y-5">
          {/* Header Tab Riwayat SIP Laptop */}
          <div className="flex flex-col gap-3 rounded-xl border border-[#E5EAF1] bg-white p-4 sm:flex-row sm:items-center sm:justify-between sm:p-5 dark:border-[#1E3557] dark:bg-[#0C1E3A]">
            <div className="min-w-0 flex-1">
              <h2 className="flex items-center gap-2 font-display text-base font-semibold text-slate-900 dark:text-white">
                <Laptop className="h-4 w-4 shrink-0 text-pintu-ink dark:text-pintu-accent-dark" />
                Riwayat SIP Laptop (Peminjaman Jangka Panjang)
              </h2>
              <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                Pencatatan Surat Izin Pemakaian (SIP) laptop inventaris untuk mendukung penugasan jangka panjang pegawai
              </p>
            </div>
            {canManageTurt && (
              <button
                type="button"
                onClick={openNewSipLaptopModal}
                className="inline-flex min-h-[44px] w-full shrink-0 items-center justify-center gap-2 rounded-lg bg-pintu-primary px-4 py-2 text-xs font-semibold whitespace-nowrap text-pintu-on-primary hover:bg-pintu-secondary sm:min-h-0 sm:w-auto"
              >
                <ClipboardPlus className="h-4 w-4 shrink-0 text-pintu-accent" />
                Rekam SIP Laptop
              </button>
            )}
          </div>

          {/* Ringkasan KPI SIP Laptop */}
          <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
            <div className="rounded-xl border border-[#E5EAF1] bg-white p-4 dark:border-[#1E3557] dark:bg-[#0C1E3A]">
              <p className="text-xs text-slate-500 dark:text-slate-400">Total Riwayat SIP</p>
              <p className="font-mono-tabular mt-1 text-2xl font-bold text-slate-900 dark:text-white">{sipStats.total}</p>
            </div>
            <div className="rounded-xl border border-[#E5EAF1] bg-white p-4 dark:border-[#1E3557] dark:bg-[#0C1E3A]">
              <p className="text-xs text-slate-500 dark:text-slate-400">SIP Aktif (Digunakan)</p>
              <p className="font-mono-tabular mt-1 text-2xl font-bold text-pintu-ink dark:text-pintu-accent-dark">
                {sipStats.aktif}
              </p>
            </div>
            <div className="rounded-xl border border-[#E5EAF1] bg-white p-4 dark:border-[#1E3557] dark:bg-[#0C1E3A]">
              <p className="text-xs text-slate-500 dark:text-slate-400">Sudah Dikembalikan</p>
              <p className="font-mono-tabular mt-1 text-2xl font-bold text-emerald-700 dark:text-emerald-400">
                {sipStats.dikembalikan}
              </p>
            </div>
            <div className="rounded-xl border border-[#E5EAF1] bg-white p-4 dark:border-[#1E3557] dark:bg-[#0C1E3A]">
              <p className="text-xs text-slate-500 dark:text-slate-400">Laptop Master Siap Pakai</p>
              <p className="font-mono-tabular mt-1 text-2xl font-bold text-slate-900 dark:text-white">
                {sipStats.availableMaster}
                <span className="ml-1 text-xs font-medium text-slate-600 dark:text-slate-400">/ {sipStats.masterTotal}</span>
              </p>
            </div>
          </div>

          {/* Filter & Daftar Riwayat SIP Laptop */}
          <div className="min-w-0 rounded-xl border border-[#E5EAF1] bg-white p-4 sm:p-5 dark:border-[#1E3557] dark:bg-[#0C1E3A]">
            <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div className="relative min-w-0 flex-1 sm:max-w-sm">
                <Search className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                <input
                  type="text"
                  value={sipSearch}
                  onChange={(e) => {
                    setSipSearch(e.target.value);
                    setSipPage(1);
                  }}
                  placeholder="Cari nomor SIP, nama laptop, NUP/SN, pegawai, atau NIP..."
                  className="min-h-[42px] w-full rounded-lg border border-[#E5EAF1] bg-[#F8FAFC] py-2 pr-3 pl-9 text-xs text-slate-900 sm:min-h-0 dark:border-[#1E3557] dark:bg-[#091830] dark:text-white"
                />
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <select
                  value={sipFilterStatus}
                  onChange={(e) => {
                    setSipFilterStatus(e.target.value as 'ALL' | SipLaptopStatus);
                    setSipPage(1);
                  }}
                  aria-label="Filter status SIP Laptop"
                  className="min-h-[42px] rounded-lg border border-[#E5EAF1] bg-white px-3 py-2 text-xs text-slate-900 sm:min-h-0 dark:border-[#1E3557] dark:bg-[#091830] dark:text-white"
                >
                  <option value="ALL">Semua Status SIP</option>
                  <option value="Aktif">Aktif (Dipinjam)</option>
                  <option value="Dikembalikan">Dikembalikan</option>
                  <option value="Berakhir">Berakhir</option>
                </select>
              </div>
            </div>

            {/* Mobile Card List */}
            <div className="space-y-3 md:hidden">
              {pagedSipLaptop.rows.length === 0 ? (
                <div className="rounded-xl border border-[#E5EAF1] bg-[#F8FAFC] px-4 py-8 text-center text-xs text-slate-500 dark:border-[#1E3557] dark:bg-[#091830] dark:text-slate-400">
                  Belum ada riwayat SIP laptop yang tercatat.
                </div>
              ) : (
                pagedSipLaptop.rows.map((rec) => {
                  const hasDoc = Boolean(rec.docDataUrlSip || rec.docDriveIdSip || rec.namaDokumenSip);
                  const canViewDoc =
                    hasDoc &&
                    (hasRole(currentUser, 'Admin', 'Pimpinan Tingkat 1', 'Pelaksana SDM dan Kinerja', 'Pelaksana TURT') ||
                      rec.peminjamId === currentUser?.userId ||
                      (currentUser?.nip && currentUser.nip !== '-' && rec.nipPeminjam === currentUser.nip));
                  const unitLabel = unitLabelMap[rec.unitId] || rec.unitId || '-';
                  return (
                    <div
                      key={rec.sipId}
                      className="rounded-xl border border-[#E5EAF1] bg-[#F8FAFC] p-3.5 text-xs dark:border-[#1E3557] dark:bg-[#091830]"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <p className="font-mono-tabular truncate text-[11px] font-semibold text-pintu-ink dark:text-pintu-accent-dark">
                            {rec.nomorSip || rec.sipId}
                          </p>
                          <p className="mt-0.5 font-semibold text-slate-900 dark:text-white">{rec.namaLaptop}</p>
                        </div>
                        <StatusLabel status={rec.status} />
                      </div>
                      <p className="mt-1 text-[11px] text-slate-600 dark:text-slate-300">
                        {[rec.kodeAset, rec.spesifikasiAtauSn].filter(Boolean).join(' · ') || 'Inventaris Kantor'}
                      </p>
                      <div className="mt-2 border-t border-[#E5EAF1] pt-2 dark:border-[#1E3557]">
                        <p className="font-semibold text-slate-900 dark:text-white">{rec.namaPeminjam}</p>
                        <p className="font-mono-tabular text-[11px] text-slate-500 dark:text-slate-400">
                          {[rec.nipPeminjam && rec.nipPeminjam !== '-' ? `NIP ${rec.nipPeminjam}` : '', rec.jabatanPeminjam, unitLabel]
                            .filter(Boolean)
                            .join(' · ')}
                        </p>
                      </div>
                      <div className="mt-2 space-y-0.5 text-[11px] text-slate-600 dark:text-slate-300">
                        <p className="font-mono-tabular">
                          Mulai {formatTanggalIndo(rec.tanggalMulai)} ·{' '}
                          {rec.tanggalBerakhir ? `s.d. ${formatTanggalIndo(rec.tanggalBerakhir)}` : 'Selama masa tugas'}
                        </p>
                        {rec.tanggalKembali && (
                          <p className="font-mono-tabular text-emerald-700 dark:text-emerald-400">
                            Dikembalikan {formatTanggalIndo(rec.tanggalKembali)}
                            {rec.kondisiKembali ? ` (${rec.kondisiKembali})` : ''}
                          </p>
                        )}
                        <p className="text-slate-500 dark:text-slate-400">{rec.keperluan}</p>
                      </div>
                      {(canViewDoc || canManageTurt) && (
                        <div className="mt-3 flex flex-wrap gap-2 border-t border-[#E5EAF1] pt-2.5 dark:border-[#1E3557]">
                          {canViewDoc && (
                            <button
                              type="button"
                              disabled={loadingSipDocId === rec.sipId}
                              onClick={() => handleOpenSipDocument(rec)}
                              className="inline-flex min-h-[38px] items-center gap-1 rounded-lg border border-[#E5EAF1] bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50 dark:border-[#1E3557] dark:bg-[#0C1E3A] dark:text-slate-200"
                            >
                              <Eye className="h-3.5 w-3.5" />
                              {loadingSipDocId === rec.sipId ? 'Memuat...' : 'Dokumen SIP'}
                            </button>
                          )}
                          {canManageTurt && rec.status === 'Aktif' && (
                            <button
                              type="button"
                              onClick={() => {
                                setSipReturnTarget(rec);
                                setSipReturnTanggal(today);
                                setSipReturnKondisi('Baik');
                                setSipReturnCatatan('');
                              }}
                              className="inline-flex min-h-[38px] items-center gap-1 rounded-lg bg-emerald-600 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-emerald-700"
                            >
                              <RotateCcw className="h-3.5 w-3.5" />
                              Kembalikan
                            </button>
                          )}
                          {canManageTurt && (
                            <>
                              <button
                                type="button"
                                onClick={() => openEditSipLaptopModal(rec)}
                                className="inline-flex min-h-[38px] items-center gap-1 rounded-lg border border-[#E5EAF1] bg-white px-2.5 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-50 dark:border-[#1E3557] dark:bg-[#0C1E3A] dark:text-slate-200"
                              >
                                <Edit3 className="h-3.5 w-3.5" />
                                Ubah
                              </button>
                              <button
                                type="button"
                                onClick={() => handleDeleteSipLaptop(rec)}
                                className="inline-flex min-h-[38px] items-center gap-1 rounded-lg border border-rose-200 bg-white px-2.5 py-1 text-[11px] font-medium text-rose-700 hover:bg-rose-50 dark:border-rose-900 dark:bg-[#0C1E3A] dark:text-rose-300"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                                Hapus
                              </button>
                            </>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })
              )}
            </div>

            {/* Desktop Table */}
            <div className="hidden overflow-x-auto md:block">
              <table className="w-full min-w-[920px] text-left text-xs">
                <thead>
                  <tr className="border-b border-[#E5EAF1] text-slate-500 dark:border-[#1E3557] dark:text-slate-400">
                    <th className="py-2.5 pr-3 font-medium">Nomor SIP</th>
                    <th className="py-2.5 pr-3 font-medium">Perangkat Laptop</th>
                    <th className="py-2.5 pr-3 font-medium">Pemegang / Pegawai</th>
                    <th className="py-2.5 pr-3 font-medium">Masa Berlaku &amp; Keperluan</th>
                    <th className="py-2.5 pr-3 font-medium">Status</th>
                    <th className="py-2.5 text-right font-medium">Dokumen &amp; Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E5EAF1] dark:divide-[#1E3557]">
                  {pagedSipLaptop.rows.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="py-8 text-center text-slate-500 dark:text-slate-400">
                        Belum ada riwayat SIP laptop yang sesuai filter.
                      </td>
                    </tr>
                  ) : (
                    pagedSipLaptop.rows.map((rec) => {
                      const hasDoc = Boolean(rec.docDataUrlSip || rec.docDriveIdSip || rec.namaDokumenSip);
                      const canViewDoc =
                        hasDoc &&
                        (hasRole(currentUser, 'Admin', 'Pimpinan Tingkat 1', 'Pelaksana SDM dan Kinerja', 'Pelaksana TURT') ||
                          rec.peminjamId === currentUser?.userId ||
                          (currentUser?.nip && currentUser.nip !== '-' && rec.nipPeminjam === currentUser.nip));
                      const unitLabel = unitLabelMap[rec.unitId] || rec.unitId || '-';
                      return (
                        <tr key={rec.sipId} className="hover:bg-[#F8FAFC] dark:hover:bg-[#091830]/60">
                          <td className="py-3 pr-3 align-top whitespace-nowrap">
                            <p className="font-mono-tabular font-semibold text-pintu-ink dark:text-pintu-accent-dark">
                              {rec.nomorSip || 'Tanpa No. SIP'}
                            </p>
                            <p className="font-mono-tabular text-[11px] text-slate-600 dark:text-slate-400">{rec.sipId}</p>
                          </td>
                          <td className="py-3 pr-3 align-top">
                            <p className="font-semibold text-slate-900 dark:text-white">{rec.namaLaptop}</p>
                            <p className="font-mono-tabular text-[11px] text-slate-500 dark:text-slate-400">
                              {[rec.kodeAset, rec.spesifikasiAtauSn, rec.kondisiPinjam ? `Kondisi ${rec.kondisiPinjam}` : '']
                                .filter(Boolean)
                                .join(' · ') || 'Inventaris Kantor'}
                            </p>
                          </td>
                          <td className="py-3 pr-3 align-top">
                            <p className="font-semibold text-slate-900 dark:text-white">{rec.namaPeminjam}</p>
                            <p className="font-mono-tabular text-[11px] text-slate-500 dark:text-slate-400">
                              {[rec.nipPeminjam && rec.nipPeminjam !== '-' ? `NIP ${rec.nipPeminjam}` : '', rec.jabatanPeminjam]
                                .filter(Boolean)
                                .join(' · ') || unitLabel}
                            </p>
                            <p className="text-[11px] text-slate-500 dark:text-slate-400">{unitLabel}</p>
                          </td>
                          <td className="max-w-xs py-3 pr-3 align-top">
                            <p className="font-mono-tabular font-medium text-slate-800 dark:text-slate-200">
                              {formatTanggalIndo(rec.tanggalMulai)} ·{' '}
                              {rec.tanggalBerakhir ? `s.d. ${formatTanggalIndo(rec.tanggalBerakhir)}` : 'Selama masa tugas'}
                            </p>
                            {rec.tanggalKembali && (
                              <p className="font-mono-tabular text-[11px] text-emerald-700 dark:text-emerald-400">
                                Kembali {formatTanggalIndo(rec.tanggalKembali)}
                                {rec.kondisiKembali ? ` (${rec.kondisiKembali})` : ''}
                              </p>
                            )}
                            <p className="mt-0.5 line-clamp-2 text-[11px] text-slate-500 dark:text-slate-400">
                              {rec.keperluan}
                              {rec.catatan ? ` · ${rec.catatan}` : ''}
                            </p>
                          </td>
                          <td className="py-3 pr-3 align-top">
                            <StatusLabel status={rec.status} />
                          </td>
                          <td className="py-3 text-right align-top">
                            <div className="inline-flex flex-wrap items-center justify-end gap-1.5">
                              {canViewDoc && (
                                <button
                                  type="button"
                                  disabled={loadingSipDocId === rec.sipId}
                                  onClick={() => handleOpenSipDocument(rec)}
                                  title={rec.namaDokumenSip || 'Lihat dokumen SIP'}
                                  className="inline-flex items-center gap-1 rounded-md border border-[#E5EAF1] px-2 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50 dark:border-[#1E3557] dark:text-slate-200 dark:hover:bg-slate-800"
                                >
                                  <Eye className="h-3 w-3" />
                                  {loadingSipDocId === rec.sipId ? '...' : 'SIP'}
                                </button>
                              )}
                              {canManageTurt && rec.status === 'Aktif' && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setSipReturnTarget(rec);
                                    setSipReturnTanggal(today);
                                    setSipReturnKondisi('Baik');
                                    setSipReturnCatatan('');
                                  }}
                                  className="inline-flex items-center gap-1 rounded-md bg-emerald-600 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-emerald-700"
                                >
                                  <RotateCcw className="h-3 w-3" />
                                  Kembalikan
                                </button>
                              )}
                              {canManageTurt && (
                                <>
                                  <button
                                    type="button"
                                    onClick={() => openEditSipLaptopModal(rec)}
                                    title="Ubah data SIP Laptop"
                                    className="inline-flex items-center gap-1 rounded-md border border-[#E5EAF1] px-2 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-50 dark:border-[#1E3557] dark:text-slate-200 dark:hover:bg-slate-800"
                                  >
                                    <Edit3 className="h-3 w-3" />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => handleDeleteSipLaptop(rec)}
                                    title="Hapus riwayat SIP Laptop"
                                    className="inline-flex items-center gap-1 rounded-md border border-rose-200 px-2 py-1 text-[11px] font-medium text-rose-700 hover:bg-rose-50 dark:border-rose-900 dark:text-rose-300 dark:hover:bg-rose-950/40"
                                  >
                                    <Trash2 className="h-3 w-3" />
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
              page={pagedSipLaptop.safePage}
              totalPages={pagedSipLaptop.totalPages}
              totalItems={filteredSipLaptop.length}
              onPageChange={setSipPage}
            />
          </div>
        </div>
      )}

      {activeSubTab === 'pemeliharaan' && canManageTurt && (
        <div className="space-y-5">
          {/* Header aksi tab Pemeliharaan & BBM */}
          <div className="flex flex-col gap-3 rounded-xl border border-[#E5EAF1] bg-white p-5 sm:flex-row sm:items-center sm:justify-between dark:border-[#1E3557] dark:bg-[#0C1E3A]">
            <div className="min-w-0 flex-1">
              <h2 className="flex items-center gap-2 font-display text-base font-semibold text-slate-900 dark:text-white">
                <Fuel className="h-4 w-4 shrink-0 text-pintu-ink dark:text-pintu-accent-dark" />
                Pemeliharaan Kendaraan Dinas &amp; Konsumsi BBM
              </h2>
              <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                Pencatatan pengisian BBM SPBU, servis berkala, perbaikan, pajak/KIR, dan kondisi armada operasional TURT
              </p>
            </div>
            <button
              type="button"
              onClick={() => openNewMaintenanceModal()}
              className="inline-flex shrink-0 items-center gap-2 self-start rounded-lg bg-pintu-primary px-4 py-2 text-xs font-semibold whitespace-nowrap text-pintu-on-primary hover:bg-pintu-secondary sm:self-auto"
            >
              <Plus className="h-4 w-4 shrink-0 text-pintu-accent" />
              Catat Pemeliharaan / BBM
            </button>
          </div>

          {/* 4 Ringkasan KPI Pemeliharaan & BBM */}
          <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
            <div className="rounded-xl border border-[#E5EAF1] bg-white p-4 dark:border-[#1E3557] dark:bg-[#0C1E3A]">
              <p className="text-xs text-slate-500 dark:text-slate-400">Total Biaya Pemeliharaan &amp; BBM</p>
              <p className="font-mono-tabular mt-1 text-xl font-bold text-slate-900 dark:text-white">
                {formatRupiah(maintenanceStats.totalBiaya)}
              </p>
            </div>
            <div className="rounded-xl border border-[#E5EAF1] bg-white p-4 dark:border-[#1E3557] dark:bg-[#0C1E3A]">
              <p className="text-xs text-slate-500 dark:text-slate-400">Total Pengisian BBM Tercatat</p>
              <p className="font-mono-tabular mt-1 text-xl font-bold text-pintu-ink dark:text-pintu-accent-dark">
                {maintenanceStats.totalLiterLog.toFixed(1)} L
              </p>
            </div>
            <div className="rounded-xl border border-[#E5EAF1] bg-white p-4 dark:border-[#1E3557] dark:bg-[#0C1E3A]">
              <p className="text-xs text-slate-500 dark:text-slate-400">Servis &amp; Perbaikan</p>
              <p className="font-mono-tabular mt-1 text-xl font-bold text-slate-900 dark:text-white">
                {maintenanceStats.totalServis} kali
              </p>
            </div>
            <div className="rounded-xl border border-[#E5EAF1] bg-white p-4 dark:border-[#1E3557] dark:bg-[#0C1E3A]">
              <p className="text-xs text-slate-500 dark:text-slate-400">Armada Status Perawatan</p>
              <p className="font-mono-tabular mt-1 text-xl font-bold text-amber-600 dark:text-amber-400">
                {maintenanceStats.inMaintenanceCount} unit
              </p>
            </div>
          </div>

          {/* Ringkasan Kondisi & BBM Per Armada */}
          <div className="rounded-xl border border-[#E5EAF1] bg-white p-5 dark:border-[#1E3557] dark:bg-[#0C1E3A]">
            <h3 className="mb-3 font-display text-sm font-semibold text-slate-900 dark:text-white">
              Monitoring Kondisi, Odometer &amp; BBM per Armada
            </h3>
            <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
              {snapshot.kendaraan.map((veh) => {
                const stats = vehicleSummaryMap[veh.kendaraanId] || {
                  lastOdo: 0,
                  totalLiter: 0,
                  totalBiaya: 0,
                };
                return (
                  <div
                    key={veh.kendaraanId}
                    className="flex flex-col justify-between gap-3 rounded-xl border border-[#E5EAF1] bg-[#F3F5F9]/60 p-4 text-xs dark:border-[#1E3557] dark:bg-[#091830]"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <p className="truncate font-semibold text-slate-900 dark:text-white">{veh.merkJenis}</p>
                        <p className="font-mono-tabular text-[11px] text-slate-500 dark:text-slate-400">
                          {veh.nopol} · {veh.kode} · Standar {veh.konsumsiBbmKmPerLiter} km/L
                        </p>
                      </div>
                      <StatusLabel status={veh.status} />
                    </div>

                    <div className="grid grid-cols-3 gap-2 rounded-lg bg-white p-2.5 dark:bg-[#0C1E3A]">
                      <div>
                        <p className="text-[10px] text-slate-500 dark:text-slate-400">Odometer Akhir</p>
                        <p className="font-mono-tabular font-semibold text-slate-900 dark:text-white">
                          {stats.lastOdo > 0 ? `${stats.lastOdo.toLocaleString('id-ID')} km` : '-'}
                        </p>
                      </div>
                      <div>
                        <p className="text-[10px] text-slate-500 dark:text-slate-400">Total BBM</p>
                        <p className="font-mono-tabular font-semibold text-pintu-ink dark:text-pintu-accent-dark">
                          {stats.totalLiter} L
                        </p>
                      </div>
                      <div>
                        <p className="text-[10px] text-slate-500 dark:text-slate-400">Biaya Log</p>
                        <p className="font-mono-tabular font-semibold text-slate-900 dark:text-white">
                          {formatRupiah(stats.totalBiaya)}
                        </p>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-[11px] text-slate-500 dark:text-slate-400">
                        {stats.nextServiceKm
                          ? `Servis berikutnya: ${stats.nextServiceKm.toLocaleString('id-ID')} km`
                          : 'Belum ada target servis berikutnya'}
                      </span>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => handleToggleVehicleStatus(veh)}
                          className={`rounded-md border px-2.5 py-1 text-[11px] font-medium transition ${
                            veh.status === 'Perawatan'
                              ? 'border-emerald-600 text-emerald-700 hover:bg-emerald-50 dark:text-emerald-300 dark:hover:bg-emerald-950/50'
                              : 'border-amber-600 text-amber-700 hover:bg-amber-50 dark:text-amber-300 dark:hover:bg-amber-950/50'
                          }`}
                        >
                          {veh.status === 'Perawatan' ? 'Selesai Perawatan' : 'Tandai Perawatan'}
                        </button>
                        <button
                          type="button"
                          onClick={() => openNewMaintenanceModal(veh.kendaraanId)}
                          className="rounded-md bg-pintu-primary px-2.5 py-1 text-[11px] font-semibold text-pintu-on-primary hover:bg-pintu-secondary"
                        >
                          + Catat
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Tabel Riwayat Pemeliharaan & Pengisian BBM */}
          <div className="min-w-0 rounded-xl border border-[#E5EAF1] bg-white p-4 sm:p-5 dark:border-[#1E3557] dark:bg-[#0C1E3A]">
            <div className="mb-4 flex flex-col gap-3 border-b border-[#E5EAF1] pb-4 sm:flex-row sm:items-center sm:justify-between dark:border-[#1E3557]">
              <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-white">
                Riwayat Pemeliharaan &amp; Pengisian BBM
              </h3>
              <div className="grid grid-cols-1 gap-2 sm:flex sm:flex-wrap">
                <select
                  value={mntFilterKendaraan}
                  onChange={(e) => {
                    setMntFilterKendaraan(e.target.value);
                    setMntPage(1);
                  }}
                  className="min-h-[40px] w-full rounded-lg border border-[#E5EAF1] bg-white px-3 py-1.5 text-xs text-slate-900 sm:min-h-0 sm:w-auto dark:border-[#1E3557] dark:bg-[#091830] dark:text-white"
                >
                  <option value="ALL">Semua Armada</option>
                  {snapshot.kendaraan.map((k) => (
                    <option key={k.kendaraanId} value={k.kendaraanId}>
                      {k.merkJenis} ({k.nopol})
                    </option>
                  ))}
                </select>
                <select
                  value={mntFilterJenis}
                  onChange={(e) => {
                    setMntFilterJenis(e.target.value);
                    setMntPage(1);
                  }}
                  className="min-h-[40px] w-full rounded-lg border border-[#E5EAF1] bg-white px-3 py-1.5 text-xs text-slate-900 sm:min-h-0 sm:w-auto dark:border-[#1E3557] dark:bg-[#091830] dark:text-white"
                >
                  <option value="ALL">Semua Jenis Kegiatan</option>
                  {JENIS_PEMELIHARAAN_OPTIONS.map((j) => (
                    <option key={j} value={j}>
                      {j}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {/* Mobile PWA Card List */}
            <div className="space-y-3 md:hidden">
              {pagedMaintenance.rows.length === 0 ? (
                <div className="rounded-xl border border-[#E5EAF1] bg-[#F8FAFC] px-4 py-8 text-center text-xs text-slate-500 dark:border-[#1E3557] dark:bg-[#091830] dark:text-slate-400">
                  Belum ada catatan pemeliharaan kendaraan atau pengisian BBM sesuai filter.
                </div>
              ) : (
                pagedMaintenance.rows.map((rec) => (
                  <div
                    key={rec.maintenanceId}
                    className="min-w-0 rounded-xl border border-[#E5EAF1] bg-[#F8FAFC] p-3.5 dark:border-[#1E3557] dark:bg-[#091830]"
                  >
                    <div className="flex min-w-0 items-start justify-between gap-2.5">
                      <div className="min-w-0 flex-1">
                        <p className="text-sm font-semibold break-words text-slate-900 dark:text-white">
                          {rec.namaKendaraan}
                        </p>
                        <p className="font-mono-tabular mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                          {formatTanggalIndo(rec.tanggal)} · {rec.maintenanceId}
                        </p>
                      </div>
                      <div className="shrink-0">
                        <StatusLabel status={rec.jenisKegiatan} />
                      </div>
                    </div>

                    <div className="mt-2.5 grid grid-cols-3 gap-2 rounded-lg border border-[#E5EAF1] bg-white p-2.5 text-xs dark:border-[#1E3557] dark:bg-[#0C1E3A]">
                      <div className="min-w-0">
                        <p className="text-[10px] text-slate-500 dark:text-slate-400">Biaya</p>
                        <p className="font-mono-tabular mt-0.5 truncate font-semibold text-slate-900 dark:text-white">
                          {formatRupiah(Number(rec.biayaRp) || 0)}
                        </p>
                      </div>
                      <div className="min-w-0">
                        <p className="text-[10px] text-slate-500 dark:text-slate-400">Odometer</p>
                        <p className="font-mono-tabular mt-0.5 truncate font-medium text-slate-800 dark:text-slate-200">
                          {Number(rec.odometerKm || 0).toLocaleString('id-ID')} km
                        </p>
                      </div>
                      <div className="min-w-0">
                        <p className="text-[10px] text-slate-500 dark:text-slate-400">
                          {rec.literBbm ? 'Volume BBM' : 'Servis Next'}
                        </p>
                        <p className="font-mono-tabular mt-0.5 truncate font-medium text-slate-800 dark:text-slate-200">
                          {rec.literBbm
                            ? `${rec.literBbm} L${rec.jenisBbm ? ` · ${rec.jenisBbm}` : ''}`
                            : rec.servisBerikutnyaKm
                              ? `${Number(rec.servisBerikutnyaKm).toLocaleString('id-ID')} km`
                              : '-'}
                        </p>
                      </div>
                    </div>

                    <div className="mt-2.5 space-y-1 text-xs">
                      <p className="text-slate-700 dark:text-slate-200">
                        <span className="text-slate-500 dark:text-slate-400">SPBU / Bengkel: </span>
                        <span className="font-medium break-words">{rec.bengkelAtauSpbu || '-'}</span>
                      </p>
                      {rec.keterangan && (
                        <p className="break-words text-[11px] text-slate-600 dark:text-slate-300">{rec.keterangan}</p>
                      )}
                    </div>

                    <div className="mt-3 grid grid-cols-2 gap-2 border-t border-[#E5EAF1] pt-2.5 dark:border-[#1E3557]">
                      <button
                        type="button"
                        onClick={() => openEditMaintenanceModal(rec)}
                        aria-label={`Ubah catatan ${rec.maintenanceId}`}
                        className="inline-flex min-h-[44px] w-full items-center justify-center gap-1.5 rounded-lg border border-[#E5EAF1] bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-[#1E3557] dark:bg-[#0C1E3A] dark:text-slate-200 dark:hover:bg-slate-800"
                      >
                        <Edit3 className="h-3.5 w-3.5 shrink-0" />
                        Ubah
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDeleteMaintenance(rec)}
                        aria-label={`Hapus catatan ${rec.maintenanceId}`}
                        className="inline-flex min-h-[44px] w-full items-center justify-center gap-1.5 rounded-lg border border-rose-200 bg-white px-3 py-2 text-xs font-semibold text-rose-700 hover:bg-rose-50 dark:border-rose-900 dark:bg-[#0C1E3A] dark:text-rose-300 dark:hover:bg-rose-950/50"
                      >
                        <Trash2 className="h-3.5 w-3.5 shrink-0" />
                        Hapus
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>

            {/* Desktop Table */}
            <div className="hidden min-w-0 overflow-x-auto md:block">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-[#E5EAF1] text-slate-500 dark:border-[#1E3557] dark:text-slate-400">
                    <th className="py-2.5 pr-4 font-medium">Tanggal</th>
                    <th className="py-2.5 pr-4 font-medium">Kendaraan</th>
                    <th className="py-2.5 pr-4 font-medium">Jenis Kegiatan</th>
                    <th className="py-2.5 pr-4 font-medium">Odometer</th>
                    <th className="py-2.5 pr-4 font-medium">BBM</th>
                    <th className="py-2.5 pr-4 font-medium">Biaya</th>
                    <th className="py-2.5 pr-4 font-medium">SPBU / Bengkel &amp; Keterangan</th>
                    <th className="py-2.5 font-medium">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E5EAF1] dark:divide-[#1E3557]">
                  {pagedMaintenance.rows.length === 0 ? (
                    <tr>
                      <td colSpan={8} className="py-8 text-center text-slate-500">
                        Belum ada catatan pemeliharaan kendaraan atau pengisian BBM sesuai filter.
                      </td>
                    </tr>
                  ) : (
                    pagedMaintenance.rows.map((rec) => (
                      <tr key={rec.maintenanceId} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                        <td className="font-mono-tabular whitespace-nowrap py-3 pr-4">
                          <p className="font-medium text-slate-900 dark:text-white">{formatTanggalIndo(rec.tanggal)}</p>
                          <p className="text-[11px] text-slate-500">{rec.maintenanceId}</p>
                        </td>
                        <td className="py-3 pr-4 font-medium text-slate-900 dark:text-white">{rec.namaKendaraan}</td>
                        <td className="py-3 pr-4">
                          <StatusLabel status={rec.jenisKegiatan} />
                        </td>
                        <td className="font-mono-tabular whitespace-nowrap py-3 pr-4 text-slate-800 dark:text-slate-200">
                          <p>{Number(rec.odometerKm || 0).toLocaleString('id-ID')} km</p>
                          {rec.servisBerikutnyaKm ? (
                            <p className="text-[11px] text-slate-500 dark:text-slate-400">
                              Next: {Number(rec.servisBerikutnyaKm).toLocaleString('id-ID')} km
                            </p>
                          ) : null}
                        </td>
                        <td className="font-mono-tabular whitespace-nowrap py-3 pr-4 text-slate-700 dark:text-slate-200">
                          {rec.literBbm ? (
                            <span>
                              {rec.literBbm} L{rec.jenisBbm ? ` · ${rec.jenisBbm}` : ''}
                            </span>
                          ) : (
                            <span className="text-slate-600 dark:text-slate-400">-</span>
                          )}
                        </td>
                        <td className="font-mono-tabular whitespace-nowrap py-3 pr-4 font-semibold text-slate-900 dark:text-white">
                          {formatRupiah(Number(rec.biayaRp) || 0)}
                        </td>
                        <td className="py-3 pr-4">
                          <p className="font-medium text-slate-800 dark:text-slate-200">{rec.bengkelAtauSpbu}</p>
                          {rec.keterangan && (
                            <p className="max-w-[260px] truncate text-[11px] text-slate-500 dark:text-slate-400">
                              {rec.keterangan}
                            </p>
                          )}
                        </td>
                        <td className="py-3">
                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => openEditMaintenanceModal(rec)}
                              aria-label={`Ubah catatan ${rec.maintenanceId}`}
                              className="inline-flex items-center gap-1 rounded-md border border-[#E5EAF1] px-2 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-50 dark:border-[#1E3557] dark:text-slate-200 dark:hover:bg-slate-800"
                            >
                              <Edit3 className="h-3 w-3" />
                              Ubah
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDeleteMaintenance(rec)}
                              aria-label={`Hapus catatan ${rec.maintenanceId}`}
                              className="inline-flex items-center gap-1 rounded-md border border-rose-200 px-2 py-1 text-[11px] font-medium text-rose-700 hover:bg-rose-50 dark:border-rose-900 dark:text-rose-300 dark:hover:bg-rose-950/50"
                            >
                              <Trash2 className="h-3 w-3" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>

            <PaginationControls
              page={pagedMaintenance.safePage}
              totalPages={pagedMaintenance.totalPages}
              totalItems={filteredMaintenance.length}
              onPageChange={setMntPage}
            />
          </div>
        </div>
      )}

      {/* Modal Form Pengajuan Multi-Step + Draft Offline PWA */}
      <ModalShell
        open={formOpen}
        onClose={() => setFormOpen(false)}
        title="Pengajuan Peminjaman Kendaraan / Peralatan"
        subtitle="Validasi anti-bentrok multi-hari s.d. 31 hari berturut-turut"
        maxWidthClass="max-w-xl"
      >
        <form onSubmit={handleSubmitLoan} className="space-y-4">
          <FormStepper
            steps={LOAN_STEPS}
            currentStep={formStep}
            maxUnlockedStep={maxStep}
            onStepChange={setFormStep}
          />

          {loanDraft.restoredAt && (
            <div className="flex items-center justify-between gap-2 rounded-xl border border-amber-200 bg-amber-50/90 px-3 py-2 text-[11px] text-amber-900 dark:border-amber-800/60 dark:bg-amber-950/35 dark:text-amber-200">
              <span>Draf offline tersimpan otomatis dipulihkan.</span>
              <button
                type="button"
                onClick={() => {
                  loanDraft.clearDraft();
                  setSelectedEquipmentIds([]);
                  setTanggalMulai(today);
                  setTanggalSelesai(today);
                  setJamMulai('08:00');
                  setJamSelesai('17:00');
                  setTujuan('');
                  setKeperluan('');
                  setPenumpang(3);
                  setPerluSupir(true);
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
            <div className="space-y-4">
              <div>
                <label className={FORM_LABEL_CLASS}>Jenis Fasilitas</label>
                <SegmentedChoice
                  ariaLabel="Jenis Fasilitas"
                  value={jenisAset}
                  onChange={(j) => {
                    setJenisAset(j);
                    if (j === 'Kendaraan') {
                      setAsetId(availableVehicles[0]?.vehicle.kendaraanId || '');
                      setPerluSupir(true);
                    } else {
                      setAsetId(availableEquipment[0]?.equipment.alatId || '');
                    }
                  }}
                  options={[
                    { value: 'Kendaraan', label: 'Kendaraan Dinas', hint: 'Armada operasional' },
                    { value: 'Peralatan', label: 'Peralatan', hint: 'Laptop, kamera, dll.' },
                  ]}
                />
              </div>

              {jenisAset === 'Kendaraan' ? (
                <div className="space-y-3.5">
                  <div>
                    <label className={FORM_LABEL_CLASS}>Pilih Unit Kendaraan (Tersedia)</label>
                    <select
                      value={asetId}
                      onChange={(e) => setAsetId(e.target.value)}
                      className={FORM_SELECT_CLASS}
                    >
                      {assetOptions.length === 0 && (
                        <option value="">
                          {snapshot.kendaraan.length === 0
                            ? 'Belum ada master kendaraan'
                            : 'Tidak ada kendaraan berstatus Tersedia'}
                        </option>
                      )}
                      {assetOptions.map((o) => (
                        <option key={o.id} value={o.id}>
                          {o.label}
                        </option>
                      ))}
                    </select>
                    {snapshot.kendaraan.length > 0 && assetOptions.length === 0 && (
                      <p className="mt-1.5 text-[11px] text-amber-700 dark:text-amber-300">
                        Seluruh kendaraan sedang digunakan/dalam perawatan pada jadwal saat ini. Klik Lanjut untuk memilih tanggal atau jam lain.
                      </p>
                    )}
                  </div>
                  <div>
                    <label className={FORM_LABEL_CLASS}>Kebutuhan Supir</label>
                    <SegmentedChoice
                      ariaLabel="Kebutuhan Supir"
                      value={perluSupir ? 'dengan' : 'tanpa'}
                      onChange={(v) => setPerluSupir(v === 'dengan')}
                      options={[
                        { value: 'dengan', label: 'Dengan Supir', hint: 'Penugasan driver TURT' },
                        { value: 'tanpa', label: 'Tanpa Supir', hint: 'Dikemudikan sendiri' },
                      ]}
                    />
                  </div>
                </div>
              ) : (
                <div>
                  <div className="mb-1.5 flex items-center justify-between gap-2">
                    <label className="block text-xs font-semibold text-slate-700 dark:text-slate-200">
                      Peralatan Dipilih ({selectedEquipmentIds.length})
                    </label>
                    {selectedEquipmentIds.length > 0 && (
                      <button
                        type="button"
                        onClick={() => setSelectedEquipmentIds([])}
                        className="text-[11px] font-medium text-rose-600 hover:underline dark:text-rose-400"
                      >
                        Kosongkan pilihan
                      </button>
                    )}
                  </div>
                  {selectedEquipmentIds.length > 0 && (
                    <div className="mb-2 flex flex-wrap gap-1.5 rounded-xl border border-[#E5EAF1] bg-[#F8FAFC] p-2 dark:border-[#1E3557] dark:bg-[#091830]">
                      {selectedEquipmentIds.map((id) => {
                        const opt = assetOptions.find((o) => o.id === id);
                        return (
                          <span
                            key={id}
                            className="inline-flex items-center gap-1.5 rounded-md border border-pintu-primary/30 bg-white px-2.5 py-1 text-xs font-medium text-slate-800 dark:border-pintu-accent/40 dark:bg-[#0C1E3A] dark:text-slate-100"
                          >
                            <span>{opt?.label || id}</span>
                            <button
                              type="button"
                              onClick={() => toggleEquipmentId(id)}
                              aria-label={`Hapus ${opt?.label || id}`}
                              className="text-slate-400 hover:text-rose-600 dark:hover:text-rose-400"
                            >
                              <X className="h-3.5 w-3.5" />
                            </button>
                          </span>
                        );
                      })}
                    </div>
                  )}
                  <p className="rounded-xl border border-dashed border-[#DCE3EE] bg-[#F8FAFC] px-3 py-2 text-xs text-slate-500 dark:border-[#243B61] dark:bg-[#091830] dark:text-slate-400">
                    Hanya peralatan berstatus Tersedia yang ditampilkan. Centang 1 atau lebih peralatan pada langkah Jadwal &amp; Ketersediaan berikutnya, atau langsung pilih di sini:
                  </p>
                  {assetOptions.length === 0 ? (
                    <div className="mt-2 rounded-xl border border-dashed border-[#DCE3EE] bg-[#F8FAFC] px-3 py-4 text-center text-xs text-slate-500 dark:border-[#243B61] dark:bg-[#091830] dark:text-slate-400">
                      {snapshot.peralatan.length === 0
                        ? 'Belum ada data peralatan elektronik.'
                        : 'Tidak ada peralatan berstatus Tersedia pada jadwal saat ini. Klik Lanjut untuk memilih tanggal atau jam lain.'}
                    </div>
                  ) : (
                    <div className="mt-2 grid max-h-44 grid-cols-1 gap-1.5 overflow-y-auto sm:grid-cols-2">
                      {assetOptions.map((o) => {
                        const checked = selectedEquipmentIds.includes(o.id);
                        return (
                          <button
                            key={o.id}
                            type="button"
                            onClick={() => toggleEquipmentId(o.id)}
                            className={`flex min-h-[40px] items-center gap-2 rounded-xl border px-3 py-2 text-left text-xs font-medium transition ${
                              checked
                                ? 'border-pintu-primary bg-pintu-primary/8 text-pintu-ink dark:border-pintu-accent dark:bg-pintu-accent/15 dark:text-pintu-accent-dark'
                                : 'border-[#E5EAF1] bg-white text-slate-700 hover:bg-slate-50 dark:border-[#1E3557] dark:bg-[#0A162B] dark:text-slate-200'
                            }`}
                          >
                            <Laptop className="h-3.5 w-3.5 shrink-0" />
                            <span className="truncate">{o.label}</span>
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          {formStep === 1 && (
            <div className="space-y-4">
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                <div>
                  <label className={FORM_LABEL_CLASS}>Tgl Mulai</label>
                  <input
                    type="date"
                    required
                    value={tanggalMulai}
                    onChange={(e) => {
                      setTanggalMulai(e.target.value);
                      if (tanggalSelesai < e.target.value) setTanggalSelesai(e.target.value);
                    }}
                    className={`${FORM_INPUT_CLASS} font-mono-tabular px-2.5 text-xs`}
                  />
                </div>
                <div>
                  <label className={FORM_LABEL_CLASS}>Tgl Selesai</label>
                  <input
                    type="date"
                    required
                    min={tanggalMulai}
                    value={tanggalSelesai}
                    onChange={(e) => setTanggalSelesai(e.target.value)}
                    className={`${FORM_INPUT_CLASS} font-mono-tabular px-2.5 text-xs`}
                  />
                </div>
                <div>
                  <label className={FORM_LABEL_CLASS}>Jam Mulai</label>
                  <input
                    type="time"
                    required
                    value={jamMulai}
                    onChange={(e) => setJamMulai(e.target.value)}
                    className={`${FORM_INPUT_CLASS} font-mono-tabular px-2.5 text-xs`}
                  />
                </div>
                <div>
                  <label className={FORM_LABEL_CLASS}>Jam Selesai</label>
                  <input
                    type="time"
                    required
                    value={jamSelesai}
                    onChange={(e) => setJamSelesai(e.target.value)}
                    className={`${FORM_INPUT_CLASS} font-mono-tabular px-2.5 text-xs`}
                  />
                </div>
              </div>

              <FormAssetAvailabilityStrip
                jenisAset={jenisAset}
                selectedAsetId={asetId}
                multiSelect={jenisAset === 'Peralatan'}
                onlyAvailable
                selectedAsetIds={selectedEquipmentIds}
                tanggalMulai={tanggalMulai}
                tanggalSelesai={tanggalSelesai}
                jamMulai={jamMulai}
                jamSelesai={jamSelesai}
                onSelectAsetId={(id) => setAsetId(id)}
                onToggleAsetId={toggleEquipmentId}
              />
            </div>
          )}

          {formStep === 2 && (
            <div className="space-y-4">
              <div className="rounded-xl border border-[#E5EAF1] bg-[#F8FAFC] p-3 text-xs dark:border-[#1E3557] dark:bg-[#091830]">
                <p className="font-semibold text-slate-800 dark:text-white">
                  {jenisAset === 'Kendaraan'
                    ? assetOptions.find((o) => o.id === asetId)?.label || 'Kendaraan Dinas'
                    : `${selectedEquipmentIds.length} Peralatan dipilih`}
                  {jenisAset === 'Kendaraan' ? ` · ${perluSupir ? 'Dengan Supir' : 'Tanpa Supir'}` : ''}
                </p>
                <p className="font-mono-tabular mt-0.5 text-slate-600 dark:text-slate-300">
                  {formatTanggalIndo(tanggalMulai)}
                  {tanggalSelesai !== tanggalMulai ? ` s.d. ${formatTanggalIndo(tanggalSelesai)}` : ''} · {jamMulai}–{jamSelesai} WIB
                </p>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <div className="sm:col-span-2">
                  <label className={FORM_LABEL_CLASS}>Tujuan / Lokasi Penggunaan</label>
                  <input
                    type="text"
                    required
                    value={tujuan}
                    onChange={(e) => setTujuan(e.target.value)}
                    placeholder="Contoh: KPPN Kotabumi / Aula Kanwil"
                    className={FORM_INPUT_CLASS}
                  />
                </div>
                <div>
                  <label className={FORM_LABEL_CLASS}>Jml Penumpang</label>
                  <input
                    type="number"
                    min={1}
                    max={20}
                    value={penumpang}
                    onChange={(e) => setPenumpang(Number(e.target.value))}
                    className={`${FORM_INPUT_CLASS} font-mono-tabular`}
                  />
                </div>
              </div>

              <div>
                <label className={FORM_LABEL_CLASS}>Keperluan Dinas</label>
                <input
                  type="text"
                  required
                  value={keperluan}
                  onChange={(e) => setKeperluan(e.target.value)}
                  placeholder="Contoh: Monev Penyaluran Dana Desa & Dokumentasi"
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
                onClick={() => setFormStep((s) => Math.max(0, s - 1))}
                className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-[#E5EAF1] px-4 text-sm font-medium text-slate-700 hover:bg-slate-50 sm:min-h-[40px] dark:border-[#1E3557] dark:text-slate-200 dark:hover:bg-slate-800"
              >
                <ArrowLeft className="h-4 w-4" />
                Kembali
              </button>
            )}

            {formStep < 2 ? (
              <button
                type="button"
                onClick={() => {
                  if (formStep === 0) {
                    if (jenisAset === 'Kendaraan' && assetOptions.length > 0 && !asetId) {
                      notify('error', 'Pilih unit kendaraan terlebih dahulu.');
                      return;
                    }
                    setMaxStep((m) => Math.max(m, 1));
                    setFormStep(1);
                    return;
                  }
                  if (jenisAset === 'Kendaraan' && (!asetId || !assetOptions.some((o) => o.id === asetId))) {
                    notify('error', 'Tidak ada kendaraan berstatus Tersedia pada jadwal ini. Pilih jadwal lain.');
                    return;
                  }
                  if (jenisAset === 'Peralatan' && selectedEquipmentIds.length === 0) {
                    notify('error', 'Pilih minimal 1 peralatan berstatus Tersedia sebelum melanjutkan.');
                    return;
                  }
                  if (!tanggalMulai || !tanggalSelesai || tanggalSelesai < tanggalMulai) {
                    notify('error', 'Periksa rentang tanggal peminjaman.');
                    return;
                  }
                  if (jamSelesai <= jamMulai) {
                    notify('error', 'Jam selesai harus lebih akhir dari jam mulai.');
                    return;
                  }
                  setMaxStep(2);
                  setFormStep(2);
                }}
                className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl bg-pintu-primary px-5 text-sm font-semibold text-pintu-on-primary hover:bg-pintu-secondary sm:min-h-[40px]"
              >
                Lanjut
                <ArrowRight className="h-4 w-4" />
              </button>
            ) : (
              <button
                type="submit"
                disabled={submitting || (jenisAset === 'Peralatan' && selectedEquipmentIds.length === 0)}
                className="min-h-[44px] rounded-xl bg-pintu-primary px-5 text-sm font-semibold text-pintu-on-primary hover:bg-pintu-secondary disabled:opacity-50 sm:min-h-[40px]"
              >
                {submitting
                  ? 'Mengajukan...'
                  : jenisAset === 'Peralatan' && selectedEquipmentIds.length > 1
                    ? `Kirim (${selectedEquipmentIds.length} Peralatan)`
                    : 'Kirim Permohonan'}
              </button>
            )}
          </div>
        </form>
      </ModalShell>

      {/* Modal Approval & Penugasan Driver + WA Gateway */}
      <ModalShell
        open={Boolean(approvalTarget)}
        onClose={() => setApprovalTarget(null)}
        title={`Proses Peminjaman ${approvalTarget?.pinjamId || ''}`}
        subtitle={approvalTarget ? `${approvalTarget.namaAset} · Pemohon: ${approvalTarget.namaPemohon}` : ''}
        maxWidthClass="max-w-lg"
      >
        {approvalTarget && (
          <div className="space-y-4 text-xs">
            {(() => {
              const targetApprover = resolveApproverName(approvalTarget, snapshot.users, currentUser);
              if (!targetApprover || approvalTarget.status === 'Menunggu') return null;
              return (
                <div className="flex items-center justify-between gap-2 rounded-lg border border-[#E5EAF1] bg-[#F8FAFC] px-3 py-2 dark:border-[#243B61] dark:bg-[#0A162B]">
                  <span className="text-slate-600 dark:text-slate-300">
                    {getApproverActionLabel(approvalTarget.status)}
                  </span>
                  <span className="font-semibold text-slate-900 dark:text-slate-100">
                    {targetApprover}
                  </span>
                </div>
              );
            })()}
            {approvalTarget.jenisAset === 'Kendaraan' && (
              <>
                <div className="flex items-center justify-between gap-2 rounded-lg border border-[#E5EAF1] bg-[#F8FAFC] px-3 py-2 dark:border-[#243B61] dark:bg-[#0A162B]">
                  <span className="text-slate-600 dark:text-slate-300">Permintaan Pemohon</span>
                  <span
                    className={`font-semibold ${
                      approvalTarget.perluSupir === false
                        ? 'text-sky-700 dark:text-sky-300'
                        : 'text-slate-900 dark:text-slate-100'
                    }`}
                  >
                    {approvalTarget.perluSupir === false ? 'Tanpa Supir (Bawa Sendiri)' : 'Dengan Supir'}
                  </span>
                </div>
                <div>
                  <label className="mb-1 block font-medium text-slate-700 dark:text-slate-300">Tugaskan Driver</label>
                  <select
                    value={driverId}
                    onChange={(e) => setDriverId(e.target.value)}
                    className="w-full rounded-lg border border-[#E5EAF1] bg-white px-3 py-2 text-sm text-slate-900 dark:border-[#243B61] dark:bg-[#0A162B] dark:text-slate-100"
                  >
                    <option value="">Tanpa Driver (Bawa Sendiri)</option>
                    {snapshot.drivers.map((d) => (
                      <option key={d.driverId} value={d.driverId}>
                        {d.nama} ({d.status})
                      </option>
                    ))}
                  </select>
                </div>
                <div className="grid grid-cols-3 gap-2.5">
                  <div>
                    <label className="mb-1 block font-medium text-slate-700 dark:text-slate-300">KM Awal</label>
                    <input
                      type="number"
                      value={kmAwal}
                      onChange={(e) => setKmAwal(Number(e.target.value))}
                      className="font-mono-tabular w-full rounded-lg border border-[#E5EAF1] bg-white px-2.5 py-1.5 text-slate-900 dark:border-[#1E3557] dark:bg-[#091830] dark:text-white"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block font-medium text-slate-700 dark:text-slate-300">KM Akhir</label>
                    <input
                      type="number"
                      value={kmAkhir}
                      onChange={(e) => setKmAkhir(Number(e.target.value))}
                      className="font-mono-tabular w-full rounded-lg border border-[#E5EAF1] bg-white px-2.5 py-1.5 text-slate-900 dark:border-[#1E3557] dark:bg-[#091830] dark:text-white"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block font-medium text-slate-700 dark:text-slate-300">BBM (Liter)</label>
                    <input
                      type="number"
                      step="0.1"
                      value={bbmLiter}
                      onChange={(e) => setBbmLiter(Number(e.target.value))}
                      className="font-mono-tabular w-full rounded-lg border border-[#E5EAF1] bg-white px-2.5 py-1.5 text-slate-900 dark:border-[#1E3557] dark:bg-[#091830] dark:text-white"
                    />
                  </div>
                </div>
              </>
            )}

            <div>
              <label className="mb-1 block font-medium text-slate-700 dark:text-slate-300">
                Catatan Persetujuan / Operasional
              </label>
              <input
                type="text"
                value={catatanApprover}
                onChange={(e) => setCatatanApprover(e.target.value)}
                placeholder="Catatan untuk pemohon / driver"
                className="w-full rounded-lg border border-[#E5EAF1] bg-white px-3 py-2 text-sm text-slate-900 dark:border-[#1E3557] dark:bg-[#091830] dark:text-white"
              />
            </div>

            <div className="flex flex-wrap gap-2 pt-1">
              {canApprove && (
                <>
                  <button
                    type="button"
                    disabled={submitting}
                    onClick={() => handleProcessApproval('Disetujui')}
                    className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-3.5 py-2 font-semibold text-white hover:bg-emerald-700"
                  >
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    Setujui
                  </button>
                  <button
                    type="button"
                    disabled={submitting}
                    onClick={() => handleProcessApproval('Ditolak')}
                    className="rounded-lg bg-rose-600 px-3.5 py-2 font-semibold text-white hover:bg-rose-700"
                  >
                    Tolak
                  </button>
                </>
              )}
              {canManageTurt && (
                <>
                  <button
                    type="button"
                    disabled={submitting}
                    onClick={() => handleProcessApproval('Digunakan')}
                    className="rounded-lg bg-pintu-primary px-3.5 py-2 font-semibold text-pintu-on-primary hover:bg-pintu-secondary"
                  >
                    Tandai Sedang Digunakan
                  </button>
                  <button
                    type="button"
                    disabled={submitting}
                    onClick={() => handleProcessApproval('Selesai')}
                    className="rounded-lg border border-pintu-primary px-3.5 py-2 font-semibold text-pintu-ink hover:bg-slate-50 dark:border-pintu-accent dark:text-pintu-accent-dark dark:hover:bg-slate-800/40"
                  >
                    Selesaikan & Catat KM/BBM
                  </button>
                </>
              )}
            </div>

            {/* Tombol Kirim WA ke Pemohon & Driver */}
            <div className="flex flex-wrap gap-2 border-t border-[#E5EAF1] pt-3 dark:border-[#1E3557]">
              {approvalTarget.noWaPemohon && (
                <a
                  href={buildWhatsAppLink(
                    approvalTarget.noWaPemohon,
                    `[PINTU] Halo ${approvalTarget.namaPemohon}, permohonan ${approvalTarget.namaAset} (${approvalTarget.tanggalMulai}) statusnya: ${approvalTarget.status}.`,
                  )}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-600 px-3 py-1.5 font-medium text-emerald-700 dark:text-emerald-400"
                >
                  <MessageCircle className="h-3.5 w-3.5" />
                  Kirim WA ke Pemohon
                </a>
              )}
              {approvalTarget.jenisAset === 'Kendaraan' &&
                driverId &&
                snapshot.drivers.find((d) => d.driverId === driverId)?.noWa && (
                  <a
                    href={buildWhatsAppLink(
                      snapshot.drivers.find((d) => d.driverId === driverId)!.noWa,
                      `[PINTU Penugasan Driver] Mohon bersiap mengantar ${approvalTarget.namaPemohon} ke ${approvalTarget.tujuan} pada ${approvalTarget.tanggalMulai} pukul ${formatRentangJamWib(approvalTarget.jamMulai, approvalTarget.jamSelesai)} dengan ${approvalTarget.namaAset}.`,
                    )}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1.5 rounded-lg border border-pintu-primary px-3 py-1.5 font-medium text-pintu-ink dark:border-pintu-accent dark:text-pintu-accent-dark"
                  >
                    <MessageCircle className="h-3.5 w-3.5" />
                    Kirim Penugasan WA ke Driver
                  </a>
                )}
            </div>

            <div className="flex justify-end border-t border-[#E5EAF1] pt-3 dark:border-[#1E3557]">
              <button
                type="button"
                onClick={() => setApprovalTarget(null)}
                className="rounded-lg border border-[#E5EAF1] px-4 py-2 font-medium text-slate-700 hover:bg-slate-50 dark:border-[#1E3557] dark:text-slate-200 dark:hover:bg-slate-800"
              >
                Batal
              </button>
            </div>
          </div>
        )}
      </ModalShell>

      {/* Modal Catat / Ubah Pemeliharaan Kendaraan & BBM */}
      <ModalShell
        open={mntModalOpen && canManageTurt}
        onClose={() => setMntModalOpen(false)}
        title={editingMnt ? 'Ubah Catatan Pemeliharaan & BBM' : 'Catat Pemeliharaan Kendaraan & BBM'}
        subtitle="Pencatatan operasional armada khusus Admin dan Pelaksana TURT"
        maxWidthClass="max-w-xl"
      >
        <form onSubmit={handleSaveMaintenance} className="space-y-4">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                Kendaraan Dinas
              </label>
              <select
                required
                value={mntKendaraanId}
                onChange={(e) => setMntKendaraanId(e.target.value)}
                className="w-full rounded-lg border border-[#E5EAF1] bg-white px-3 py-2 text-sm dark:border-[#1E3557] dark:bg-[#091830] dark:text-white"
              >
                {snapshot.kendaraan.map((k) => (
                  <option key={k.kendaraanId} value={k.kendaraanId}>
                    {k.merkJenis} ({k.nopol})
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                Jenis Kegiatan
              </label>
              <select
                value={mntJenisKegiatan}
                onChange={(e) => setMntJenisKegiatan(e.target.value as PemeliharaanJenis)}
                className="w-full rounded-lg border border-[#E5EAF1] bg-white px-3 py-2 text-sm dark:border-[#1E3557] dark:bg-[#091830] dark:text-white"
              >
                {JENIS_PEMELIHARAAN_OPTIONS.map((j) => (
                  <option key={j} value={j}>
                    {j}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">Tanggal</label>
              <input
                type="date"
                required
                value={mntTanggal}
                onChange={(e) => setMntTanggal(e.target.value)}
                className="font-mono-tabular w-full rounded-lg border border-[#E5EAF1] bg-white px-3 py-2 text-sm dark:border-[#1E3557] dark:bg-[#091830] dark:text-white"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                Odometer (KM)
              </label>
              <input
                type="number"
                required
                min={0}
                value={mntOdometerKm}
                onChange={(e) => setMntOdometerKm(Number(e.target.value))}
                className="font-mono-tabular w-full rounded-lg border border-[#E5EAF1] bg-white px-3 py-2 text-sm dark:border-[#1E3557] dark:bg-[#091830] dark:text-white"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">Biaya (Rp)</label>
              <input
                type="number"
                required
                min={0}
                step={500}
                value={mntBiayaRp}
                onChange={(e) => setMntBiayaRp(Number(e.target.value))}
                className="font-mono-tabular w-full rounded-lg border border-[#E5EAF1] bg-white px-3 py-2 text-sm dark:border-[#1E3557] dark:bg-[#091830] dark:text-white"
              />
            </div>
          </div>

          {mntJenisKegiatan === 'Pengisian BBM' && (
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Volume BBM (Liter)
                </label>
                <input
                  type="number"
                  required
                  min={0.1}
                  step="0.1"
                  value={mntLiterBbm}
                  onChange={(e) => setMntLiterBbm(e.target.value)}
                  placeholder="Contoh: 35.5"
                  className="font-mono-tabular w-full rounded-lg border border-[#E5EAF1] bg-white px-3 py-2 text-sm dark:border-[#1E3557] dark:bg-[#091830] dark:text-white"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">Jenis BBM</label>
                <select
                  value={mntJenisBbm}
                  onChange={(e) => setMntJenisBbm(e.target.value)}
                  className="w-full rounded-lg border border-[#E5EAF1] bg-white px-3 py-2 text-sm dark:border-[#1E3557] dark:bg-[#091830] dark:text-white"
                >
                  {JENIS_BBM_OPTIONS.map((b) => (
                    <option key={b} value={b}>
                      {b}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          )}

          {(mntJenisKegiatan === 'Servis Berkala' || mntJenisKegiatan === 'Perbaikan') && (
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                Target Servis Berikutnya (KM) — Opsional
              </label>
              <input
                type="number"
                min={0}
                value={mntServisBerikutnyaKm}
                onChange={(e) => setMntServisBerikutnyaKm(e.target.value)}
                placeholder="Contoh: 50000"
                className="font-mono-tabular w-full rounded-lg border border-[#E5EAF1] bg-white px-3 py-2 text-sm dark:border-[#1E3557] dark:bg-[#091830] dark:text-white"
              />
            </div>
          )}

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                SPBU / Bengkel / Instansi
              </label>
              <input
                type="text"
                required
                value={mntBengkelSpbu}
                onChange={(e) => setMntBengkelSpbu(e.target.value)}
                placeholder="Contoh: SPBU 24.351.30 / Auto2000 Radin Intan"
                className="w-full rounded-lg border border-[#E5EAF1] bg-white px-3 py-2 text-sm dark:border-[#1E3557] dark:bg-[#091830] dark:text-white"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                Ubah Status Kendaraan
              </label>
              <select
                value={mntStatusKendaraan}
                onChange={(e) => setMntStatusKendaraan(e.target.value)}
                className="w-full rounded-lg border border-[#E5EAF1] bg-white px-3 py-2 text-sm dark:border-[#1E3557] dark:bg-[#091830] dark:text-white"
              >
                <option value="">Tetap seperti saat ini</option>
                <option value="Tersedia">Tersedia (Siap Pakai)</option>
                <option value="Perawatan">Perawatan (Di Bengkel)</option>
                <option value="Digunakan">Digunakan</option>
              </select>
            </div>
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
              Keterangan / Rincian Pekerjaan
            </label>
            <input
              type="text"
              value={mntKeterangan}
              onChange={(e) => setMntKeterangan(e.target.value)}
              placeholder="Contoh: Ganti oli mesin, filter AC, atau pengisian penuh pasca dinas luar"
              className="w-full rounded-lg border border-[#E5EAF1] bg-white px-3 py-2 text-sm dark:border-[#1E3557] dark:bg-[#091830] dark:text-white"
            />
          </div>

          <div className="flex justify-end gap-2.5 border-t border-[#E5EAF1] pt-4 dark:border-[#1E3557]">
            <button
              type="button"
              onClick={() => setMntModalOpen(false)}
              className="rounded-lg border border-[#E5EAF1] px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-[#1E3557] dark:text-slate-200 dark:hover:bg-slate-800"
            >
              Batal
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="rounded-lg bg-pintu-primary px-5 py-2 text-xs font-semibold text-pintu-on-primary hover:bg-pintu-secondary disabled:opacity-50"
            >
              {submitting ? 'Menyimpan...' : editingMnt ? 'Simpan Perubahan' : 'Simpan Catatan'}
            </button>
          </div>
        </form>
      </ModalShell>

      {/* Modal Rekam / Ubah Riwayat SIP Laptop (Khusus Admin & Pelaksana TURT) */}
      <ModalShell
        open={sipModalOpen && canManageTurt}
        onClose={() => setSipModalOpen(false)}
        title={editingSip ? 'Ubah Riwayat SIP Laptop' : 'Rekam SIP Laptop Jangka Panjang'}
        subtitle="Pencatatan pemegang laptop inventaris kantor untuk kebutuhan penugasan jangka panjang pegawai"
        maxWidthClass="max-w-xl"
      >
        <form onSubmit={handleSaveSipLaptop} className="space-y-4">
          {/* 1. Data Perangkat Laptop */}
          <div className="space-y-3 rounded-xl border border-[#E5EAF1] bg-[#F8FAFC] p-3.5 dark:border-[#1E3557] dark:bg-[#091830]">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <div className="sm:col-span-2">
                <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Perangkat Laptop (Master Peralatan) *
                </label>
                <select
                  value={sipAlatId}
                  onChange={(e) => {
                    const nextId = e.target.value;
                    setSipAlatId(nextId);
                    const eq = snapshot.peralatan.find((p) => p.alatId === nextId);
                    if (eq) {
                      setSipKondisiPinjam(eq.kondisi);
                    }
                  }}
                  className="min-h-[44px] w-full rounded-lg border border-[#E5EAF1] bg-white px-3 py-2 text-xs text-slate-900 sm:min-h-0 dark:border-[#1E3557] dark:bg-[#0C1E3A] dark:text-white"
                >
                  {laptopMasterList.map((eq) => {
                    const activeHolder = sipLaptopLogs.find(
                      (s) => s.alatId === eq.alatId && s.status === 'Aktif' && s.sipId !== editingSip?.sipId,
                    );
                    return (
                      <option key={eq.alatId} value={eq.alatId}>
                        {eq.kode} — {eq.namaAlat} ({activeHolder ? `SIP Aktif: ${activeHolder.namaPeminjam}` : eq.status})
                      </option>
                    );
                  })}
                  <option value="__MANUAL__">+ Input Manual (Belum Terdaftar di Master Peralatan)</option>
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Status SIP
                </label>
                <select
                  value={sipStatus}
                  onChange={(e) => setSipStatus(e.target.value as SipLaptopStatus)}
                  className="min-h-[44px] w-full rounded-lg border border-[#E5EAF1] bg-white px-3 py-2 text-xs text-slate-900 sm:min-h-0 dark:border-[#1E3557] dark:bg-[#0C1E3A] dark:text-white"
                >
                  <option value="Aktif">Aktif (Dipinjam)</option>
                  <option value="Dikembalikan">Dikembalikan</option>
                  <option value="Berakhir">Berakhir</option>
                </select>
              </div>
            </div>

            {sipAlatId === '__MANUAL__' && (
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <div className="sm:col-span-2">
                  <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                    Nama / Tipe Laptop *
                  </label>
                  <input
                    type="text"
                    required
                    value={sipManualNamaLaptop}
                    onChange={(e) => setSipManualNamaLaptop(e.target.value)}
                    placeholder="Contoh: Lenovo ThinkPad X1 Carbon Gen 11"
                    className="min-h-[44px] w-full rounded-lg border border-[#E5EAF1] bg-white px-3 py-2 text-xs text-slate-900 sm:min-h-0 dark:border-[#1E3557] dark:bg-[#0C1E3A] dark:text-white"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                    Kode BMN / Inventaris
                  </label>
                  <input
                    type="text"
                    value={sipManualKodeAset}
                    onChange={(e) => setSipManualKodeAset(e.target.value)}
                    placeholder="Contoh: 3100102003"
                    className="font-mono-tabular min-h-[44px] w-full rounded-lg border border-[#E5EAF1] bg-white px-3 py-2 text-xs text-slate-900 sm:min-h-0 dark:border-[#1E3557] dark:bg-[#0C1E3A] dark:text-white"
                  />
                </div>
              </div>
            )}

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <div className="sm:col-span-2">
                <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                  NUP / Serial Number / Kelengkapan (Opsional)
                </label>
                <input
                  type="text"
                  value={sipSpesifikasiSn}
                  onChange={(e) => setSipSpesifikasiSn(e.target.value)}
                  placeholder="Contoh: NUP 04 · SN PF3ABCD · Charger + Tas"
                  className="font-mono-tabular min-h-[44px] w-full rounded-lg border border-[#E5EAF1] bg-white px-3 py-2 text-xs text-slate-900 sm:min-h-0 dark:border-[#1E3557] dark:bg-[#0C1E3A] dark:text-white"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Kondisi Awal Unit
                </label>
                <select
                  value={sipKondisiPinjam}
                  onChange={(e) => setSipKondisiPinjam(e.target.value as 'Baik' | 'Perbaikan')}
                  className="min-h-[44px] w-full rounded-lg border border-[#E5EAF1] bg-white px-3 py-2 text-xs text-slate-900 sm:min-h-0 dark:border-[#1E3557] dark:bg-[#0C1E3A] dark:text-white"
                >
                  <option value="Baik">Baik</option>
                  <option value="Perbaikan">Perlu Perbaikan</option>
                </select>
              </div>
            </div>
          </div>

          {/* 2. Data Pegawai Pemegang Laptop */}
          <div className="space-y-3 rounded-xl border border-[#E5EAF1] bg-[#F8FAFC] p-3.5 dark:border-[#1E3557] dark:bg-[#091830]">
            <div>
              <span className="mb-1.5 block text-xs font-medium text-slate-700 dark:text-slate-300">
                Pegawai Pemegang Laptop *
              </span>
              <div className="grid grid-cols-1 gap-1.5 rounded-lg bg-[#E5EAF1]/70 p-1 sm:grid-cols-2 dark:bg-[#0C1E3A]">
                <button
                  type="button"
                  onClick={() => setSipSumberPeminjam('pegawai')}
                  className={`inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold transition sm:min-h-[36px] ${
                    sipSumberPeminjam === 'pegawai'
                      ? 'bg-pintu-primary text-pintu-on-primary shadow-sm'
                      : 'text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white'
                  }`}
                >
                  <Users className="h-3.5 w-3.5 shrink-0" />
                  Database Pegawai
                </button>
                <button
                  type="button"
                  onClick={() => setSipSumberPeminjam('manual')}
                  className={`inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold transition sm:min-h-[36px] ${
                    sipSumberPeminjam === 'manual'
                      ? 'bg-pintu-primary text-pintu-on-primary shadow-sm'
                      : 'text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white'
                  }`}
                >
                  <UserCheck className="h-3.5 w-3.5 shrink-0" />
                  Input Manual Pegawai
                </button>
              </div>
            </div>

            {sipSumberPeminjam === 'pegawai' ? (
              <PegawaiSelectField
                pegawaiList={sortedPegawai}
                value={sipPegawaiId}
                onChange={(nextId) => setSipPegawaiId(nextId)}
                label="Pilih Pegawai (Data Pegawai)"
                required
                emptyMessage="Data Pegawai di Manajemen Kehadiran masih kosong. Gunakan mode Input Manual Pegawai (Non-ASN / Pihak Luar) atau unggah data pegawai terlebih dahulu."
                emptyActionLabel="Buka Data Pegawai"
                onEmptyAction={() => {
                  setSipModalOpen(false);
                  setActiveMenu('kehadiran-pegawai');
                }}
              />
            ) : (
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                    Nama Lengkap Pegawai *
                  </label>
                  <input
                    type="text"
                    required
                    value={sipManualNama}
                    onChange={(e) => setSipManualNama(e.target.value)}
                    placeholder="Contoh: Budi Santoso"
                    className="min-h-[42px] w-full rounded-lg border border-[#E5EAF1] bg-white px-3 py-2 text-xs text-slate-900 sm:min-h-0 dark:border-[#1E3557] dark:bg-[#0C1E3A] dark:text-white"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                    NIP (Opsional)
                  </label>
                  <input
                    type="text"
                    value={sipManualNip}
                    onChange={(e) => setSipManualNip(e.target.value)}
                    placeholder="Contoh: 199001012015021001"
                    className="font-mono-tabular min-h-[42px] w-full rounded-lg border border-[#E5EAF1] bg-white px-3 py-2 text-xs text-slate-900 sm:min-h-0 dark:border-[#1E3557] dark:bg-[#0C1E3A] dark:text-white"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                    Jabatan (Opsional)
                  </label>
                  <input
                    type="text"
                    value={sipManualJabatan}
                    onChange={(e) => setSipManualJabatan(e.target.value)}
                    placeholder="Contoh: Analis Pengelolaan APBN"
                    className="min-h-[42px] w-full rounded-lg border border-[#E5EAF1] bg-white px-3 py-2 text-xs text-slate-900 sm:min-h-0 dark:border-[#1E3557] dark:bg-[#0C1E3A] dark:text-white"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                    Bidang / Bagian
                  </label>
                  <select
                    value={sipManualUnitId}
                    onChange={(e) => setSipManualUnitId(e.target.value)}
                    className="min-h-[42px] w-full rounded-lg border border-[#E5EAF1] bg-white px-3 py-2 text-xs text-slate-900 sm:min-h-0 dark:border-[#1E3557] dark:bg-[#0C1E3A] dark:text-white"
                  >
                    {snapshot.unitKerja.map((u) => (
                      <option key={u.unitId} value={u.unitId}>
                        {u.kodeUnit} — {u.namaUnit}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            )}
          </div>

          {/* 3. Nomor SIP & Masa Berlaku */}
          <div className="space-y-3">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Nomor SIP / BAST (Opsional)
                </label>
                <input
                  type="text"
                  value={sipNomor}
                  onChange={(e) => setSipNomor(e.target.value)}
                  placeholder="Contoh: SIP-BMN-014/WPB.08/2026"
                  className="font-mono-tabular min-h-[42px] w-full rounded-lg border border-[#E5EAF1] bg-white px-3 py-2 text-xs text-slate-900 sm:min-h-0 dark:border-[#1E3557] dark:bg-[#091830] dark:text-white"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Tanggal Mulai / Penyerahan *
                </label>
                <input
                  type="date"
                  required
                  value={sipTglMulai}
                  onChange={(e) => {
                    const nextStart = e.target.value;
                    setSipTglMulai(nextStart);
                    if (sipTglBerakhir && sipTglBerakhir < nextStart) setSipTglBerakhir(nextStart);
                  }}
                  className="font-mono-tabular min-h-[42px] w-full rounded-lg border border-[#E5EAF1] bg-white px-3 py-2 text-xs text-slate-900 sm:min-h-0 dark:border-[#1E3557] dark:bg-[#091830] dark:text-white"
                />
              </div>
            </div>

            <div className="rounded-lg border border-[#E5EAF1] bg-[#F8FAFC] p-3 dark:border-[#1E3557] dark:bg-[#091830]">
              <label className="flex cursor-pointer items-center gap-2 text-xs font-medium text-slate-700 dark:text-slate-200">
                <input
                  type="checkbox"
                  checked={sipTanpaBatasAkhir}
                  onChange={(e) => setSipTanpaBatasAkhir(e.target.checked)}
                  className="h-4 w-4 rounded border-slate-300 text-pintu-primary"
                />
                Berlaku selama masa penugasan / jabatan (tanpa tanggal berakhir tetap)
              </label>
              {!sipTanpaBatasAkhir && (
                <div className="mt-2.5">
                  <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                    Tanggal Berakhir SIP / Target Pengembalian *
                  </label>
                  <input
                    type="date"
                    required
                    min={sipTglMulai}
                    value={sipTglBerakhir}
                    onChange={(e) => setSipTglBerakhir(e.target.value)}
                    className="font-mono-tabular min-h-[42px] w-full rounded-lg border border-[#E5EAF1] bg-white px-3 py-2 text-xs text-slate-900 sm:min-h-0 dark:border-[#1E3557] dark:bg-[#0C1E3A] dark:text-white"
                  />
                </div>
              )}
            </div>

            {sipStatus === 'Dikembalikan' && (
              <div className="grid grid-cols-1 gap-3 rounded-lg border border-emerald-200 bg-emerald-50/60 p-3 sm:grid-cols-2 dark:border-emerald-900 dark:bg-emerald-950/25">
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                    Tanggal Dikembalikan *
                  </label>
                  <input
                    type="date"
                    required
                    min={sipTglMulai}
                    value={sipTglKembali}
                    onChange={(e) => setSipTglKembali(e.target.value)}
                    className="font-mono-tabular min-h-[40px] w-full rounded-lg border border-[#E5EAF1] bg-white px-3 py-2 text-xs text-slate-900 sm:min-h-0 dark:border-[#1E3557] dark:bg-[#091830] dark:text-white"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                    Kondisi Saat Dikembalikan
                  </label>
                  <select
                    value={sipKondisiKembali}
                    onChange={(e) => setSipKondisiKembali(e.target.value)}
                    className="min-h-[40px] w-full rounded-lg border border-[#E5EAF1] bg-white px-3 py-2 text-xs text-slate-900 sm:min-h-0 dark:border-[#1E3557] dark:bg-[#091830] dark:text-white"
                  >
                    <option value="Baik">Baik / Lengkap</option>
                    <option value="Perbaikan">Perlu Perbaikan</option>
                  </select>
                </div>
              </div>
            )}
          </div>

          {/* 4. Keperluan Kerja & Dokumen SIP */}
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
              Keperluan Pekerjaan / Penugasan *
            </label>
            <input
              type="text"
              required
              value={sipKeperluan}
              onChange={(e) => setSipKeperluan(e.target.value)}
              placeholder="Contoh: Dukungan pekerjaan analisis & penyusunan Kajian Fiskal Regional"
              className="min-h-[42px] w-full rounded-lg border border-[#E5EAF1] bg-white px-3 py-2 text-xs text-slate-900 sm:min-h-0 dark:border-[#1E3557] dark:bg-[#091830] dark:text-white"
            />
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-medium text-slate-700 dark:text-slate-300">
              Unggah Dokumen SIP / BAST (PDF, JPG, PNG · maks. 3 MB, opsional)
            </label>
            {sipNamaDokumen ? (
              <div className="flex items-center justify-between gap-2 rounded-xl border border-emerald-200 bg-emerald-50/70 p-3 text-xs dark:border-emerald-800/60 dark:bg-emerald-950/30">
                <div className="flex min-w-0 items-center gap-2">
                  <FileText className="h-4 w-4 shrink-0 text-emerald-700 dark:text-emerald-400" />
                  <div className="min-w-0">
                    <p className="truncate font-semibold text-slate-900 dark:text-white">{sipNamaDokumen}</p>
                    <p className="text-[11px] text-emerald-700 dark:text-emerald-300">Dokumen SIP siap disimpan</p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setSipNamaDokumen('');
                    setSipDocDataUrl('');
                  }}
                  aria-label="Hapus dokumen SIP"
                  className="inline-flex min-h-[36px] shrink-0 items-center gap-1 rounded-lg border border-rose-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-rose-700 hover:bg-rose-50 dark:border-rose-900 dark:bg-[#091830] dark:text-rose-300"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  Hapus
                </button>
              </div>
            ) : (
              <label className="flex min-h-[56px] w-full cursor-pointer items-center justify-center gap-2.5 rounded-xl border border-dashed border-slate-300 bg-[#F8FAFC] px-4 py-3 text-xs font-medium text-slate-700 transition hover:border-pintu-primary hover:bg-slate-50 dark:border-[#1E3557] dark:bg-[#091830] dark:text-slate-200 dark:hover:border-pintu-accent">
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
              Catatan Tambahan (Opsional)
            </label>
            <input
              type="text"
              value={sipCatatan}
              onChange={(e) => setSipCatatan(e.target.value)}
              placeholder="Contoh: Disertai adaptor daya original dan tas laptop"
              className="min-h-[42px] w-full rounded-lg border border-[#E5EAF1] bg-white px-3 py-2 text-xs text-slate-900 sm:min-h-0 dark:border-[#1E3557] dark:bg-[#091830] dark:text-white"
            />
          </div>

          <div className="flex justify-end gap-2.5 border-t border-[#E5EAF1] pt-4 dark:border-[#1E3557]">
            <button
              type="button"
              onClick={() => setSipModalOpen(false)}
              className="min-h-[42px] rounded-lg border border-[#E5EAF1] px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 sm:min-h-0 dark:border-[#1E3557] dark:text-slate-200 dark:hover:bg-slate-800"
            >
              Batal
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="inline-flex min-h-[42px] items-center gap-1.5 rounded-lg bg-pintu-primary px-5 py-2 text-xs font-semibold text-pintu-on-primary hover:bg-pintu-secondary disabled:opacity-50 sm:min-h-0"
            >
              <ClipboardCheck className="h-3.5 w-3.5" />
              {submitting ? 'Menyimpan...' : editingSip ? 'Simpan Perubahan' : 'Simpan SIP Laptop'}
            </button>
          </div>
        </form>
      </ModalShell>

      {/* Modal Pengembalian SIP Laptop */}
      <ModalShell
        open={Boolean(sipReturnTarget) && canManageTurt}
        onClose={() => setSipReturnTarget(null)}
        title="Pengembalian Laptop SIP"
        subtitle={sipReturnTarget ? `${sipReturnTarget.namaLaptop} · ${sipReturnTarget.namaPeminjam}` : ''}
        maxWidthClass="max-w-md"
      >
        {sipReturnTarget && (
          <form onSubmit={handleConfirmReturnSip} className="space-y-4">
            <div className="rounded-lg border border-[#E5EAF1] bg-[#F8FAFC] p-3 text-xs dark:border-[#1E3557] dark:bg-[#091830]">
              <p className="font-mono-tabular font-semibold text-pintu-ink dark:text-pintu-accent-dark">
                {sipReturnTarget.nomorSip || sipReturnTarget.sipId}
              </p>
              <p className="mt-0.5 text-slate-600 dark:text-slate-300">
                Dipinjam sejak {formatTanggalIndo(sipReturnTarget.tanggalMulai)}
              </p>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Tanggal Pengembalian *
                </label>
                <input
                  type="date"
                  required
                  min={sipReturnTarget.tanggalMulai}
                  value={sipReturnTanggal}
                  onChange={(e) => setSipReturnTanggal(e.target.value)}
                  className="font-mono-tabular min-h-[42px] w-full rounded-lg border border-[#E5EAF1] bg-white px-3 py-2 text-xs text-slate-900 sm:min-h-0 dark:border-[#1E3557] dark:bg-[#091830] dark:text-white"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Kondisi Saat Dikembalikan
                </label>
                <select
                  value={sipReturnKondisi}
                  onChange={(e) => setSipReturnKondisi(e.target.value as 'Baik' | 'Perbaikan')}
                  className="min-h-[42px] w-full rounded-lg border border-[#E5EAF1] bg-white px-3 py-2 text-xs text-slate-900 sm:min-h-0 dark:border-[#1E3557] dark:bg-[#091830] dark:text-white"
                >
                  <option value="Baik">Baik / Lengkap</option>
                  <option value="Perbaikan">Perlu Perbaikan</option>
                </select>
              </div>
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                Catatan Pengembalian (Opsional)
              </label>
              <input
                type="text"
                value={sipReturnCatatan}
                onChange={(e) => setSipReturnCatatan(e.target.value)}
                placeholder="Contoh: Unit, charger, dan tas lengkap"
                className="min-h-[42px] w-full rounded-lg border border-[#E5EAF1] bg-white px-3 py-2 text-xs text-slate-900 sm:min-h-0 dark:border-[#1E3557] dark:bg-[#091830] dark:text-white"
              />
            </div>

            <div className="flex justify-end gap-2.5 border-t border-[#E5EAF1] pt-3 dark:border-[#1E3557]">
              <button
                type="button"
                onClick={() => setSipReturnTarget(null)}
                className="rounded-lg border border-[#E5EAF1] px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-[#1E3557] dark:text-slate-200 dark:hover:bg-slate-800"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={submitting}
                className="rounded-lg bg-emerald-600 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
              >
                {submitting ? 'Memproses...' : 'Konfirmasi Pengembalian'}
              </button>
            </div>
          </form>
        )}
      </ModalShell>

      {/* Modal Pratinjau & Unduh Dokumen SIP Laptop */}
      <ModalShell
        open={Boolean(sipPreview)}
        onClose={() => setSipPreview(null)}
        title="Dokumen Surat Izin Pemakaian (SIP) Laptop"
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
                className="inline-flex min-h-[38px] shrink-0 items-center gap-1.5 rounded-lg bg-pintu-primary px-3.5 py-1.5 text-xs font-semibold text-pintu-on-primary hover:bg-pintu-secondary sm:min-h-0"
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
                  className="max-h-[65vh] w-full object-contain"
                />
              </div>
            ) : (
              <iframe
                title={sipPreview.fileName}
                src={sipPreview.dataUrl}
                className="h-[65vh] w-full rounded-xl border border-[#E5EAF1] bg-white dark:border-[#1E3557]"
              />
            )}
          </div>
        )}
      </ModalShell>
    </div>
  );
};

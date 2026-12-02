import React, { useMemo, useState } from 'react';
import {
  Car,
  CheckCircle2,
  Edit3,
  Fuel,
  Laptop,
  MessageCircle,
  Plus,
  Trash2,
  Users,
} from 'lucide-react';
import { FormAssetAvailabilityStrip, RealTimeAvailabilityWidget } from '../components/AvailabilityWidget';
import { ModalShell, PaginationControls, StatusLabel } from '../components/CommonUI';
import { usePintu } from '../context/PintuContext';
import type { Kendaraan, PemeliharaanJenis, PemeliharaanKendaraanBbm, PeminjamanAset } from '../types/pintu';
import {
  buildWhatsAppLink,
  formatRentangJamWib,
  formatRupiah,
  formatTanggalIndo,
  getTodayWib,
  paginateList,
} from '../utils/formatters';
import { canAccessMenu, canApproveTransactions, hasRole } from '../utils/rbac';

const JENIS_PEMELIHARAAN_OPTIONS: PemeliharaanJenis[] = [
  'Pengisian BBM',
  'Servis Berkala',
  'Perbaikan',
  'Pajak / KIR',
  'Cuci & Kebersihan',
];

const JENIS_BBM_OPTIONS = ['Pertamax', 'Pertamax Turbo', 'Pertalite', 'Dexlite', 'Pertamina Dex', 'Solar / Biosolar'];

export const PeminjamanView: React.FC = () => {
  const { snapshot, currentUser, performAction, notify, setActiveMenu } = usePintu();
  const today = getTodayWib();

  const [subTab, setSubTab] = useState<'permohonan' | 'ketersediaan' | 'pemeliharaan'>('permohonan');
  const [page, setPage] = useState(1);
  const [formOpen, setFormOpen] = useState(false);
  const [approvalTarget, setApprovalTarget] = useState<PeminjamanAset | null>(null);

  // Form Pengajuan
  const [jenisAset, setJenisAset] = useState<'Kendaraan' | 'Peralatan'>('Kendaraan');
  const [asetId, setAsetId] = useState<string>(snapshot.kendaraan[0]?.kendaraanId || '');
  const [tanggalMulai, setTanggalMulai] = useState(today);
  const [tanggalSelesai, setTanggalSelesai] = useState(today);
  const [jamMulai, setJamMulai] = useState('08:00');
  const [jamSelesai, setJamSelesai] = useState('17:00');
  const [tujuan, setTujuan] = useState('');
  const [keperluan, setKeperluan] = useState('');
  const [penumpang, setPenumpang] = useState(3);
  const [submitting, setSubmitting] = useState(false);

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

  const canManageTurt = hasRole(currentUser, 'Admin', 'Pelaksana TURT');
  const activeSubTab =
    !canManageTurt && subTab === 'pemeliharaan' ? 'permohonan' : subTab;
  const canApprove = canApproveTransactions(currentUser);
  const canRequest = hasRole(
    currentUser,
    'Admin',
    'Pegawai',
    'Sekretaris Pimpinan Tingkat 1',
    'Sekretaris Pimpinan Tingkat 2',
    'Pelaksana TURT',
    'Approver',
  );

  const assetOptions = useMemo(() => {
    if (jenisAset === 'Kendaraan') {
      return snapshot.kendaraan.map((k) => ({ id: k.kendaraanId, label: `${k.merkJenis} (${k.nopol})` }));
    }
    return snapshot.peralatan.map((a) => ({ id: a.alatId, label: `${a.namaAlat} [${a.kategori}]` }));
  }, [jenisAset, snapshot.kendaraan, snapshot.peralatan]);

  const sortedLoans = useMemo(() => {
    return [...snapshot.peminjaman].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }, [snapshot.peminjaman]);

  const paged = paginateList(sortedLoans, page, 10);

  const kpiStats = useMemo(() => {
    const carActive = snapshot.peminjaman.filter(
      (p) => p.jenisAset === 'Kendaraan' && ['Disetujui', 'Digunakan'].includes(p.status),
    ).length;
    const eqActive = snapshot.peminjaman.filter(
      (p) => p.jenisAset === 'Peralatan' && ['Disetujui', 'Digunakan'].includes(p.status),
    ).length;
    const waiting = snapshot.peminjaman.filter((p) => p.status === 'Menunggu').length;
    return { carActive, eqActive, waiting, total: snapshot.peminjaman.length };
  }, [snapshot.peminjaman]);

  const handleSubmitLoan = async (e: React.FormEvent) => {
    e.preventDefault();
    const chosen = assetOptions.find((o) => o.id === asetId) || assetOptions[0];
    if (!chosen) return;
    setSubmitting(true);
    try {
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
      });
      notify('success', `Permohonan ${created.namaAset} berhasil dikirim.`);
      setFormOpen(false);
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
                return (
                  <div
                    key={ln.pinjamId}
                    className="min-w-0 rounded-xl border border-[#E5EAF1] bg-[#F8FAFC] p-3.5 dark:border-[#1E3557] dark:bg-[#091830]"
                  >
                    <div className="flex min-w-0 items-start justify-between gap-2.5">
                      <div className="min-w-0 flex-1">
                        <p className="text-sm font-semibold break-words text-slate-900 dark:text-white">{ln.namaAset}</p>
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
                      {ln.namaDriver && (
                        <div className="flex items-start justify-between gap-2">
                          <span className="shrink-0 text-slate-500 dark:text-slate-400">Driver</span>
                          <span className="text-right font-medium text-slate-800 dark:text-slate-200">
                            {ln.namaDriver}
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
                              setDriverId(ln.driverId || snapshot.drivers[0]?.driverId || '');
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
                              `[PINTU] Notifikasi Peminjaman ${ln.pinjamId}\nAset: ${ln.namaAset}\nPemohon: ${ln.namaPemohon}\nTanggal: ${ln.tanggalMulai} (${formatRentangJamWib(ln.jamMulai, ln.jamSelesai)})\nTujuan: ${ln.tujuan}\nStatus: ${ln.status}`,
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
                  paged.rows.map((ln) => (
                    <tr key={ln.pinjamId} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                      <td className="py-3 pr-4">
                        <p className="font-mono-tabular font-semibold text-slate-900 dark:text-white">{ln.pinjamId}</p>
                        <p className="text-[11px] text-slate-500 dark:text-slate-400">{ln.jenisAset}</p>
                      </td>
                      <td className="py-3 pr-4 font-medium text-slate-900 dark:text-white">{ln.namaAset}</td>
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
                        {ln.namaDriver && (
                          <p className="text-[11px] text-slate-500 dark:text-slate-400">Driver: {ln.namaDriver}</p>
                        )}
                      </td>
                      <td className="py-3 pr-4">
                        <StatusLabel status={ln.status} />
                      </td>
                      <td className="py-3">
                        <div className="flex flex-wrap items-center gap-1.5">
                          {(canApprove || canManageTurt) && (
                            <button
                              type="button"
                              onClick={() => {
                                setApprovalTarget(ln);
                                setDriverId(ln.driverId || snapshot.drivers[0]?.driverId || '');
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
                                `[PINTU] Notifikasi Peminjaman ${ln.pinjamId}\nAset: ${ln.namaAset}\nPemohon: ${ln.namaPemohon}\nTanggal: ${ln.tanggalMulai} (${formatRentangJamWib(ln.jamMulai, ln.jamSelesai)})\nTujuan: ${ln.tujuan}\nStatus: ${ln.status}`,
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
                  ))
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
          <div className="rounded-xl border border-[#E5EAF1] bg-white p-5 dark:border-[#1E3557] dark:bg-[#0C1E3A]">
            <h2 className="mb-3 flex items-center gap-2 font-display text-sm font-semibold text-slate-900 dark:text-white">
              <Car className="h-4 w-4 text-pintu-ink dark:text-pintu-accent-dark" />
              Armada Kendaraan Dinas
            </h2>
            <div className="space-y-2.5">
              {snapshot.kendaraan.map((k) => {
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
          </div>

          <div className="rounded-xl border border-[#E5EAF1] bg-white p-5 dark:border-[#1E3557] dark:bg-[#0C1E3A]">
            <h2 className="mb-3 flex items-center gap-2 font-display text-sm font-semibold text-slate-900 dark:text-white">
              <Laptop className="h-4 w-4 text-pintu-ink dark:text-pintu-accent-dark" />
              Peralatan Elektronik
            </h2>
            <div className="space-y-2.5">
              {snapshot.peralatan.map((a) => {
                const activeEqLoan = snapshot.peminjaman.find(
                  (ln) =>
                    ln.jenisAset === 'Peralatan' &&
                    ln.asetId === a.alatId &&
                    (ln.status === 'Digunakan' || ln.status === 'Disetujui'),
                );
                const resolvedEqStatus =
                  a.status === 'Dipinjam' || Boolean(activeEqLoan) ? 'Dipinjam' : 'Tersedia';
                return (
                  <div
                    key={a.alatId}
                    className="flex items-center justify-between gap-3 rounded-lg border border-[#E5EAF1] p-3 text-xs dark:border-[#1E3557]"
                  >
                    <div className="min-w-0">
                      <p className="font-semibold text-slate-900 dark:text-white">{a.namaAlat}</p>
                      <p className="text-slate-500 dark:text-slate-400">
                        {a.kode} · Kategori: {a.kategori} · Kondisi: {a.kondisi}
                      </p>
                    </div>
                    <StatusLabel status={resolvedEqStatus} />
                  </div>
                );
              })}
            </div>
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
                            <span className="text-slate-400 dark:text-slate-500">-</span>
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

      {/* Modal Form Pengajuan (< 10 detik) */}
      <ModalShell
        open={formOpen}
        onClose={() => setFormOpen(false)}
        title="Pengajuan Peminjaman Kendaraan / Peralatan"
        subtitle="Validasi anti-bentrok multi-hari s.d. 31 hari berturut-turut"
        maxWidthClass="max-w-xl"
      >
        <form onSubmit={handleSubmitLoan} className="space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">Jenis Fasilitas</label>
              <select
                value={jenisAset}
                onChange={(e) => {
                  const j = e.target.value as 'Kendaraan' | 'Peralatan';
                  setJenisAset(j);
                  setAsetId(
                    j === 'Kendaraan'
                      ? snapshot.kendaraan[0]?.kendaraanId || ''
                      : snapshot.peralatan[0]?.alatId || '',
                  );
                }}
                className="w-full rounded-lg border border-[#E5EAF1] bg-white px-3 py-2 text-sm text-slate-900 dark:border-[#1E3557] dark:bg-[#091830] dark:text-white"
              >
                <option value="Kendaraan">Kendaraan Dinas</option>
                <option value="Peralatan">Peralatan Elektronik (Laptop/Kamera/Proyektor)</option>
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">Pilih Unit</label>
              <select
                value={asetId}
                onChange={(e) => setAsetId(e.target.value)}
                className="w-full rounded-lg border border-[#E5EAF1] bg-white px-3 py-2 text-sm text-slate-900 dark:border-[#1E3557] dark:bg-[#091830] dark:text-white"
              >
                {assetOptions.map((o) => (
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
                value={tanggalMulai}
                onChange={(e) => {
                  setTanggalMulai(e.target.value);
                  if (tanggalSelesai < e.target.value) setTanggalSelesai(e.target.value);
                }}
                className="font-mono-tabular w-full rounded-lg border border-[#E5EAF1] bg-white px-2.5 py-2 text-xs text-slate-900 dark:border-[#1E3557] dark:bg-[#091830] dark:text-white"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">Tgl Selesai</label>
              <input
                type="date"
                required
                min={tanggalMulai}
                value={tanggalSelesai}
                onChange={(e) => setTanggalSelesai(e.target.value)}
                className="font-mono-tabular w-full rounded-lg border border-[#E5EAF1] bg-white px-2.5 py-2 text-xs text-slate-900 dark:border-[#1E3557] dark:bg-[#091830] dark:text-white"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">Jam Mulai</label>
              <input
                type="time"
                required
                value={jamMulai}
                onChange={(e) => setJamMulai(e.target.value)}
                className="font-mono-tabular w-full rounded-lg border border-[#E5EAF1] bg-white px-2.5 py-2 text-xs text-slate-900 dark:border-[#1E3557] dark:bg-[#091830] dark:text-white"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">Jam Selesai</label>
              <input
                type="time"
                required
                value={jamSelesai}
                onChange={(e) => setJamSelesai(e.target.value)}
                className="font-mono-tabular w-full rounded-lg border border-[#E5EAF1] bg-white px-2.5 py-2 text-xs text-slate-900 dark:border-[#1E3557] dark:bg-[#091830] dark:text-white"
              />
            </div>
          </div>

          <FormAssetAvailabilityStrip
            jenisAset={jenisAset}
            selectedAsetId={asetId}
            tanggalMulai={tanggalMulai}
            tanggalSelesai={tanggalSelesai}
            jamMulai={jamMulai}
            jamSelesai={jamSelesai}
            onSelectAsetId={(id) => setAsetId(id)}
          />

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div className="sm:col-span-2">
              <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                Tujuan / Lokasi Penggunaan
              </label>
              <input
                type="text"
                required
                value={tujuan}
                onChange={(e) => setTujuan(e.target.value)}
                placeholder="Contoh: KPPN Kotabumi / Aula Kanwil"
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
                value={penumpang}
                onChange={(e) => setPenumpang(Number(e.target.value))}
                className="font-mono-tabular w-full rounded-lg border border-[#E5EAF1] bg-white px-3 py-2 text-sm text-slate-900 dark:border-[#1E3557] dark:bg-[#091830] dark:text-white"
              />
            </div>
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">Keperluan Dinas</label>
            <input
              type="text"
              required
              value={keperluan}
              onChange={(e) => setKeperluan(e.target.value)}
              placeholder="Contoh: Monev Penyaluran Dana Desa & Dokumentasi"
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
              {submitting ? 'Mengajukan...' : 'Kirim Permohonan'}
            </button>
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
            {approvalTarget.jenisAset === 'Kendaraan' && (
              <>
                <div>
                  <label className="mb-1 block font-medium text-slate-700 dark:text-slate-300">Tugaskan Driver</label>
                  <select
                    value={driverId}
                    onChange={(e) => setDriverId(e.target.value)}
                    className="w-full rounded-lg border border-[#E5EAF1] bg-white px-3 py-2 text-sm text-slate-900 dark:border-[#1E3557] dark:bg-[#091830] dark:text-white"
                  >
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
    </div>
  );
};

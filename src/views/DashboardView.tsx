import React, { useMemo, useState } from 'react';
import {
  Building,
  Calendar,
  CalendarPlus,
  Car,
  Check,
  ChevronRight,
  Clock,
  Copy,
  Fuel,
  Home,
  MapPin,
  TrendingUp,
  UserCheck,
  Users,
} from 'lucide-react';
import { RealTimeAvailabilityWidget } from '../components/AvailabilityWidget';
import { BudgetInfographicCard } from '../components/BudgetInfographicCard';
import { ModalShell, PaginationControls, StatusLabel } from '../components/CommonUI';
import { ExpiryRadarCard } from '../components/ExpiryRadarCard';
import { MobileDashboardView } from '../components/MobileDashboardView';
import { NkoInfographicCard } from '../components/NkoInfographicCard';
import { PegawaiInfographicCard } from '../components/PegawaiInfographicCard';
import { PengumumanCard } from '../components/PengumumanCard';
import { PortalAplikasiCard } from '../components/PortalAplikasiCard';
import { TurtActionQueueCard } from '../components/TurtActionQueueCard';
import { usePintu } from '../context/PintuContext';
import type { HunianRumdin } from '../types/pintu';
import {
  computeJenisBelanjaTriwulanSummary,
  getAvailableBudgetYears,
} from '../utils/budget';
import {
  canAccessExpiryRadar,
  canAccessMtlRadar,
  computeExpiryAlerts,
  computeMtlRadarSummary,
} from '../utils/expiryRadar';
import {
  addDaysIso,
  formatRentangJamWib,
  formatRupiah,
  formatTanggalIndo,
  getTodayWib,
  getWeekBoundsWib,
  paginateList,
  resolveAgendaRecorderName,
} from '../utils/formatters';
import { buildMorningBriefText, copyTextToClipboard } from '../utils/morningBrief';
import {
  canAccessMenu,
  canManageNko,
  canManagePengumuman,
  canViewNko,
  hasRole,
  isSekelikGuest,
} from '../utils/rbac';

export const DashboardView: React.FC = () => {
  const {
    snapshot,
    currentUser,
    notify,
    performAction,
    setSelectedAgendaDetail,
    setActiveMenu,
    setPengaturanSubmenu,
    pendingFocusRecordId,
    clearPendingFocusRecordId,
  } = usePintu();
  const isSekelik = isSekelikGuest(currentUser);
  const isAdmin = hasRole(currentUser, 'Admin');
  const canManageInfo = canManagePengumuman(currentUser);
  const today = getTodayWib();
  const { monday, sunday } = getWeekBoundsWib(today);
  const currentMonthPrefix = today.slice(0, 7);

  const [agendaStatusFilter, setAgendaStatusFilter] = useState<'Semua' | 'Aktif' | 'Selesai' | 'Ditunda' | 'Dibatalkan'>('Semua');
  const [upcomingPage, setUpcomingPage] = useState(1);
  const [rumdinPage, setRumdinPage] = useState(1);
  const [staffModalOpen, setStaffModalOpen] = useState(false);
  const [selectedHunianDetail, setSelectedHunianDetail] = useState<HunianRumdin | null>(null);

  // Filter Belanja
  const [belanjaPeriod, setBelanjaPeriod] = useState<'Bulanan' | 'Triwulan' | 'Semester' | 'Tahunan'>('Triwulan');
  const [belanjaUnitFilter, setBelanjaUnitFilter] = useState<string>('ALL');
  const [selectedJenisYear, setSelectedJenisYear] = useState<number | null>(null);
  const [selectedCumulativeTw, setSelectedCumulativeTw] = useState<1 | 2 | 3 | 4>(() => {
    const q = Math.ceil((new Date().getMonth() + 1) / 3);
    return (q >= 1 && q <= 4 ? q : 4) as 1 | 2 | 3 | 4;
  });

  const todayAgendas = useMemo(() => {
    return snapshot.agenda
      .filter((a) => a.tanggal === today)
      .sort((a, b) => a.jamMulai.localeCompare(b.jamMulai));
  }, [snapshot.agenda, today]);

  const filteredTodayAgendas = useMemo(() => {
    return todayAgendas.filter((a) => {
      if (agendaStatusFilter === 'Semua') return true;
      if (agendaStatusFilter === 'Aktif') return a.status === 'Terjadwal' || a.status === 'Berlangsung';
      return a.status === agendaStatusFilter;
    });
  }, [todayAgendas, agendaStatusFilter]);

  const weekCount = useMemo(() => {
    return snapshot.agenda.filter(
      (a) => a.tanggal >= monday && a.tanggal <= sunday && a.status !== 'Dibatalkan',
    ).length;
  }, [snapshot.agenda, monday, sunday]);

  const monthCount = useMemo(() => {
    return snapshot.agenda.filter(
      (a) => a.tanggal.startsWith(currentMonthPrefix) && a.status !== 'Dibatalkan',
    ).length;
  }, [snapshot.agenda, currentMonthPrefix]);

  const activeVehicleLoans = useMemo(() => {
    return snapshot.peminjaman.filter(
      (p) => p.jenisAset === 'Kendaraan' && ['Menunggu', 'Disetujui', 'Digunakan'].includes(p.status),
    ).length;
  }, [snapshot.peminjaman]);

  const upcomingAgendas = useMemo(() => {
    const start = addDaysIso(today, 1);
    const end = addDaysIso(today, 7);
    return snapshot.agenda
      .filter((a) => a.tanggal >= start && a.tanggal <= end)
      .sort((a, b) => (a.tanggal + a.jamMulai).localeCompare(b.tanggal + b.jamMulai));
  }, [snapshot.agenda, today]);

  const pagedUpcoming = paginateList(upcomingAgendas, upcomingPage, 10);

  // Pegawai Cuti/DL/Diklat & Plh/Plt hari berjalan
  const todayAbsences = useMemo(() => {
    return snapshot.ketidakhadiran.filter((k) => k.tanggalMulai <= today && k.tanggalSelesai >= today);
  }, [snapshot.ketidakhadiran, today]);

  const todayPlh = useMemo(() => {
    return snapshot.penunjukanPlh.filter((p) => p.tanggalMulai <= today && p.tanggalSelesai >= today);
  }, [snapshot.penunjukanPlh, today]);

  const availableBudgetYears = useMemo(
    () =>
      getAvailableBudgetYears(
        snapshot.rencanaBelanja,
        snapshot.realisasiBelanja,
        snapshot.revisiBelanja,
        snapshot.paguDokumen,
        snapshot.paguBelanja,
      ),
    [snapshot.rencanaBelanja, snapshot.realisasiBelanja, snapshot.revisiBelanja, snapshot.paguDokumen, snapshot.paguBelanja],
  );

  const activeJenisYear =
    selectedJenisYear && availableBudgetYears.includes(selectedJenisYear)
      ? selectedJenisYear
      : availableYearsOrFallback(availableBudgetYears);

  function availableYearsOrFallback(years: number[]) {
    return years[0] || new Date().getFullYear();
  }

  // Analitik singkat Belanja (menggunakan Pagu Efektif sesuai Default Pagu aktif)
  const belanjaSummary = useMemo(() => {
    const unit2List = snapshot.unitKerja.filter((u) => u.tingkatPimpinan === 2);
    const currentMonth = new Date().getMonth() + 1;
    const currentTw = Math.min(4, Math.max(1, Math.ceil(currentMonth / 3))) as 1 | 2 | 3 | 4;
    const currentSem = currentMonth <= 6 ? 1 : 2;
    const targetTw = (
      belanjaPeriod === 'Triwulan' ? currentTw : belanjaPeriod === 'Semester' ? (currentSem === 1 ? 2 : 4) : 4
    ) as 1 | 2 | 3 | 4;

    const filterRealisasiByPeriod = (unitId?: string) =>
      snapshot.realisasiBelanja.filter((r) => {
        if (Number(r.tahun) !== activeJenisYear) return false;
        if (unitId && r.unitId !== unitId) return false;
        if (!unitId && belanjaUnitFilter !== 'ALL' && r.unitId !== belanjaUnitFilter) return false;
        if (belanjaPeriod === 'Bulanan') return Number(r.bulan) === currentMonth;
        if (belanjaPeriod === 'Triwulan') return Number(r.triwulan) <= currentTw;
        if (belanjaPeriod === 'Semester') return currentSem === 1 ? Number(r.triwulan) <= 2 : Number(r.triwulan) <= 4;
        return true;
      });

    const getPaguEfektifUnit = (unitId?: string) => {
      const unitScope = unitId || (belanjaUnitFilter !== 'ALL' ? belanjaUnitFilter : 'ALL');
      const summary = computeJenisBelanjaTriwulanSummary({
        rencanaBelanja: snapshot.rencanaBelanja,
        paguBelanja: snapshot.paguBelanja,
        revisiBelanja: snapshot.revisiBelanja,
        realisasiBelanja: snapshot.realisasiBelanja,
        paguDokumen: snapshot.paguDokumen,
        defaultPaguByYear: snapshot.config.defaultPaguByYear,
        tahun: activeJenisYear,
        unitId: unitScope,
      });
      return summary.totalByTw[targetTw].paguEfektif;
    };

    const totalPagu = getPaguEfektifUnit();
    const totalRealisasi = filterRealisasiByPeriod().reduce((acc, r) => acc + (Number(r.nominalRealisasi) || 0), 0);
    const persen = totalPagu > 0 ? Number(((totalRealisasi / totalPagu) * 100).toFixed(1)) : 0;

    const byUnit = unit2List
      .filter((u) => belanjaUnitFilter === 'ALL' || u.unitId === belanjaUnitFilter)
      .map((u) => {
        const pagu = getPaguEfektifUnit(u.unitId);
        const real = filterRealisasiByPeriod(u.unitId).reduce((a, b) => a + (Number(b.nominalRealisasi) || 0), 0);
        return { unit: u, pagu, real, pct: pagu > 0 ? Number(((real / pagu) * 100).toFixed(1)) : 0 };
      });

    return { totalPagu, totalRealisasi, persen, byUnit };
  }, [
    snapshot.rencanaBelanja,
    snapshot.paguBelanja,
    snapshot.revisiBelanja,
    snapshot.realisasiBelanja,
    snapshot.paguDokumen,
    snapshot.config.defaultPaguByYear,
    snapshot.unitKerja,
    belanjaPeriod,
    belanjaUnitFilter,
    activeJenisYear,
  ]);

  const jenisBelanjaTriwulanSummary = useMemo(
    () =>
      computeJenisBelanjaTriwulanSummary({
        rencanaBelanja: snapshot.rencanaBelanja,
        paguBelanja: snapshot.paguBelanja,
        revisiBelanja: snapshot.revisiBelanja,
        realisasiBelanja: snapshot.realisasiBelanja,
        paguDokumen: snapshot.paguDokumen,
        defaultPaguByYear: snapshot.config.defaultPaguByYear,
        tahun: activeJenisYear,
      }),
    [
      snapshot.rencanaBelanja,
      snapshot.paguBelanja,
      snapshot.revisiBelanja,
      snapshot.realisasiBelanja,
      snapshot.paguDokumen,
      snapshot.config.defaultPaguByYear,
      activeJenisYear,
    ],
  );

  // Informasi Penggunaan Kendaraan
  const vehicleInsights = useMemo(() => {
    const carLoans = snapshot.peminjaman
      .filter((p) => p.jenisAset === 'Kendaraan' && p.status !== 'Ditolak' && p.status !== 'Dibatalkan')
      .sort((a, b) => (b.createdAt || b.tanggalMulai).localeCompare(a.createdAt || a.tanggalMulai));
    const byCar: Record<string, number> = {};
    const byDest: Record<string, number> = {};
    let totalKm = 0;
    let totalBbm = 0;

    for (const loan of carLoans) {
      if (loan.namaAset) {
        byCar[loan.namaAset] = (byCar[loan.namaAset] || 0) + 1;
      }
      if (loan.tujuan) {
        byDest[loan.tujuan] = (byDest[loan.tujuan] || 0) + 1;
      }
      if (loan.kmAkhir && loan.kmAwal && loan.kmAkhir > loan.kmAwal) {
        totalKm += loan.kmAkhir - loan.kmAwal;
      }
      if (loan.bbmLiter && loan.bbmLiter > 0) {
        totalBbm += loan.bbmLiter;
      }
    }

    const topCar = Object.entries(byCar).sort((a, b) => b[1] - a[1])[0];
    const topDest = Object.entries(byDest).sort((a, b) => b[1] - a[1])[0];
    const hasEfficiency = totalBbm > 0 && totalKm > 0;

    return {
      hasTopCar: Boolean(topCar),
      topCar: topCar ? `${topCar[0]} (${topCar[1]}x)` : 'Belum ada data',
      hasTopDest: Boolean(topDest),
      topDest: topDest ? `${topDest[0]} (${topDest[1]}x)` : 'Belum ada data',
      hasLatestReason: Boolean(carLoans[0]?.keperluan),
      latestReason: carLoans[0]?.keperluan || 'Belum ada data',
      hasEfficiency,
      efficiency: hasEfficiency ? `${(totalKm / totalBbm).toFixed(1)} km/liter` : 'Belum ada data',
    };
  }, [snapshot.peminjaman]);

  // Showcase Rumah Dinas
  const rumdinStats = useMemo(() => {
    const activeOccupants = snapshot.hunianRumdin.filter((h) => h.status === 'Aktif');
    const totalLayak =
      snapshot.rumahDinas.filter((r) => r.statusKondisi === 'Baik/Layak Huni' || r.statusKondisi === 'Layak Huni').length || 1;
    const occupancyPct = Math.min(100, Math.round((activeOccupants.length / totalLayak) * 100));
    return { activeOccupants, totalUnits: snapshot.rumahDinas.length, occupancyPct };
  }, [snapshot.hunianRumdin, snapshot.rumahDinas]);
  const pagedRumdin = paginateList(rumdinStats.activeOccupants, rumdinPage, 5);

  const canRecordAgenda = canAccessMenu(currentUser, 'rekam-agenda');
  const canViewKalender = canAccessMenu(currentUser, 'kalender');
  const canViewExpiryRadar = canAccessExpiryRadar(currentUser);
  const canViewMtlRadar = canAccessMtlRadar(currentUser);
  const canGenerateBrief = hasRole(
    currentUser,
    'Admin',
    'Pimpinan Tingkat 1',
    'Pimpinan Tingkat 2',
    'Sekretaris Pimpinan Tingkat 1',
    'Sekretaris Pimpinan Tingkat 2',
  );
  const [briefCopied, setBriefCopied] = useState(false);

  const expiryAlerts = useMemo(
    () => (canViewExpiryRadar ? computeExpiryAlerts(snapshot, currentUser, today) : []),
    [canViewExpiryRadar, snapshot, currentUser, today],
  );
  const mtlRadarSummary = useMemo(
    () => computeMtlRadarSummary(snapshot, currentUser, today),
    [snapshot, currentUser, today],
  );

  const handleCopyDashboardBrief = async () => {
    const text = buildMorningBriefText(snapshot, today, {
      includeTomorrow: true,
      includeSdm: true,
      includePendingAndExpiry: true,
      includeMtlAndNko: true,
      currentUser,
      urgentExpiryCount: expiryAlerts.length,
    });
    const ok = await copyTextToClipboard(text);
    if (ok) {
      setBriefCopied(true);
      notify('success', 'Morning Brief hari ini berhasil disalin ke papan klip.');
      setTimeout(() => setBriefCopied(false), 2000);
    } else {
      notify('error', 'Gagal menyalin otomatis. Buka Ruang Pimpinan untuk menyalin teks brief.');
    }
  };

  const selectedRumahInfo = useMemo(() => {
    if (!selectedHunianDetail) return null;
    return snapshot.rumahDinas.find((r) => r.rumdinId === selectedHunianDetail.rumdinId) || null;
  }, [selectedHunianDetail, snapshot.rumahDinas]);

  const selectedHunianUnit = useMemo(() => {
    if (!selectedHunianDetail) return null;
    return snapshot.unitKerja.find((u) => u.unitId === selectedHunianDetail.unitId) || null;
  }, [selectedHunianDetail, snapshot.unitKerja]);

  return (
    <>
      <div className="lg:hidden">
        <MobileDashboardView onOpenStaffModal={() => setStaffModalOpen(true)} />
      </div>

      <div className="hidden space-y-6 lg:block">
        {/* Top Banner Greeting */}
        <div className="flex flex-col gap-4 rounded-2xl border border-[#E5EAF1] bg-pintu-primary p-6 text-pintu-on-primary sm:flex-row sm:items-center sm:justify-between dark:border-[#1E3557]">
        <div className="min-w-0 flex-1 space-y-1">
          <p className="text-xs font-medium text-pintu-accent">
            {snapshot.config.namaInstansi} · {formatTanggalIndo(today, true)}
          </p>
          <h1 className="font-display text-2xl font-bold tracking-tight text-pintu-on-primary">
            {currentUser ? `Selamat bertugas, ${currentUser.nama}` : 'Selamat datang di Portal PINTU'}
          </h1>
          <p className="text-xs text-pintu-on-primary-muted">
            {isSekelik
              ? 'Satu Pintu, Semua Terbantu — Informasi agenda pimpinan hari ini dan agenda mendatang secara terpadu.'
              : 'Satu Pintu, Semua Terbantu — Pemantauan agenda pimpinan, armada, ATK, SDM, anggaran, dan rumah dinas secara terpadu.'}
          </p>
        </div>
        <div className="flex shrink-0 flex-wrap items-center gap-2.5 sm:flex-nowrap">
          {canRecordAgenda && (
            <button
              type="button"
              onClick={() => setActiveMenu('rekam-agenda')}
              className="inline-flex shrink-0 items-center gap-2 rounded-lg bg-pintu-accent px-4 py-2.5 text-xs font-bold whitespace-nowrap text-pintu-on-accent transition hover:opacity-90"
            >
              <CalendarPlus className="h-4 w-4 shrink-0" />
              Rekam Agenda Cepat
            </button>
          )}
          {canViewKalender && (
            <button
              type="button"
              onClick={() => setActiveMenu('kalender')}
              className="inline-flex shrink-0 items-center gap-2 rounded-lg border border-current/25 bg-pintu-on-primary-surface px-4 py-2.5 text-xs font-semibold whitespace-nowrap text-pintu-on-primary transition hover:opacity-90"
            >
              <Calendar className="h-4 w-4 shrink-0" />
              Lihat Kalender
            </button>
          )}
        </div>
      </div>

      {/* Papan Pengumuman & Himbauan Internal (Non-Tamu) */}
      <PengumumanCard
        pengumumanList={snapshot.pengumuman || []}
        isSekelik={isSekelik}
        canManage={canManageInfo}
        pendingFocusRecordId={pendingFocusRecordId}
        onClearFocusRecordId={clearPendingFocusRecordId}
        onCreate={async (formPayload) => {
          await performAction('createPengumuman', formPayload as unknown as Record<string, unknown>);
          notify(
            'success',
            formPayload.kirimNotifikasi
              ? 'Pengumuman diterbitkan dan notifikasi dikirim ke seluruh pegawai.'
              : 'Pengumuman berhasil diterbitkan.',
          );
        }}
        onUpdate={async (formPayload) => {
          await performAction('updatePengumuman', formPayload as unknown as Record<string, unknown>);
          notify('success', 'Pengumuman berhasil diperbarui.');
        }}
        onDelete={async (pengumumanId) => {
          await performAction('deletePengumuman', { pengumumanId });
          notify('success', 'Pengumuman dihapus.');
        }}
      />

      {/* Antrean Layanan Bagian Umum khusus Pelaksana TURT */}
      {!isSekelik && hasRole(currentUser, 'Pelaksana TURT') && (
        <TurtActionQueueCard snapshot={snapshot} onNavigateMenu={setActiveMenu} />
      )}

      {/* KPI Cards */}
      <div className={`grid grid-cols-1 gap-4 sm:grid-cols-2 ${isSekelik ? '' : 'xl:grid-cols-4'}`}>
        <div className="rounded-xl border border-[#E5EAF1] bg-white p-5 transition-colors duration-200 dark:border-[#243B61] dark:bg-[#0F1F38]">
          <div className="flex items-center justify-between text-xs font-medium text-slate-500 dark:text-slate-300">
            <span>Agenda Hari Ini</span>
            <Clock className="h-4 w-4 text-pintu-ink dark:text-pintu-accent-dark" />
          </div>
          <p className="font-mono-tabular mt-2 text-3xl font-bold text-slate-900 dark:text-slate-100">
            {todayAgendas.filter((a) => a.status !== 'Dibatalkan').length}
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            {todayAgendas.filter((a) => a.status === 'Berlangsung').length} sedang berlangsung
          </p>
        </div>

        {isSekelik ? (
          <div className="rounded-xl border border-[#E5EAF1] bg-white p-5 transition-colors duration-200 dark:border-[#243B61] dark:bg-[#0F1F38]">
            <div className="flex items-center justify-between text-xs font-medium text-slate-500 dark:text-slate-300">
              <span>Agenda Mendatang (H+1 s.d. H+7)</span>
              <Calendar className="h-4 w-4 text-pintu-ink dark:text-pintu-accent-dark" />
            </div>
            <p className="font-mono-tabular mt-2 text-3xl font-bold text-slate-900 dark:text-slate-100">
              {upcomingAgendas.filter((a) => a.status !== 'Dibatalkan').length}
            </p>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              {formatTanggalIndo(addDaysIso(today, 1))} – {formatTanggalIndo(addDaysIso(today, 7))}
            </p>
          </div>
        ) : (
          <>
            <div className="rounded-xl border border-[#E5EAF1] bg-white p-5 transition-colors duration-200 dark:border-[#243B61] dark:bg-[#0F1F38]">
              <div className="flex items-center justify-between text-xs font-medium text-slate-500 dark:text-slate-300">
                <span>Total Minggu Ini</span>
                <Calendar className="h-4 w-4 text-pintu-ink dark:text-pintu-accent-dark" />
              </div>
              <p className="font-mono-tabular mt-2 text-3xl font-bold text-slate-900 dark:text-slate-100">{weekCount}</p>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                Senin–Minggu ({formatTanggalIndo(monday)} – {formatTanggalIndo(sunday)})
              </p>
            </div>

            <div className="rounded-xl border border-[#E5EAF1] bg-white p-5 transition-colors duration-200 dark:border-[#243B61] dark:bg-[#0F1F38]">
              <div className="flex items-center justify-between text-xs font-medium text-slate-500 dark:text-slate-300">
                <span>Total Bulan Ini</span>
                <TrendingUp className="h-4 w-4 text-pintu-ink dark:text-pintu-accent-dark" />
              </div>
              <p className="font-mono-tabular mt-2 text-3xl font-bold text-slate-900 dark:text-slate-100">{monthCount}</p>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                Tidak menghitung agenda dibatalkan
              </p>
            </div>

            <div className="rounded-xl border border-[#E5EAF1] bg-white p-5 transition-colors duration-200 dark:border-[#243B61] dark:bg-[#0F1F38]">
              <div className="flex items-center justify-between text-xs font-medium text-slate-500 dark:text-slate-300">
                <span>Peminjaman Kendaraan</span>
                <Car className="h-4 w-4 text-pintu-ink dark:text-pintu-accent-dark" />
              </div>
              <p className="font-mono-tabular mt-2 text-3xl font-bold text-slate-900 dark:text-slate-100">
                {activeVehicleLoans}
              </p>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                Dari {snapshot.kendaraan.length} armada dinas Kanwil
              </p>
            </div>
          </>
        )}
      </div>

      {/* Ringkasan Ketersediaan Aset & Ruangan Real-Time */}
      {!isSekelik && (
        <RealTimeAvailabilityWidget
          compact
          collapsible
          defaultExpanded={false}
          canRequestLoan={canAccessMenu(currentUser, 'peminjaman')}
          canBookAgenda={canRecordAgenda}
          onPickAsset={() => setActiveMenu('peminjaman')}
          onPickRoom={() => setActiveMenu('rekam-agenda')}
        />
      )}

      {/* Main Grid: Agenda Hari Ini + Ketersediaan Pegawai & Plh */}
      <div className={`grid grid-cols-1 gap-6 ${isSekelik ? '' : 'xl:grid-cols-3'}`}>
        <div className={`${isSekelik ? '' : 'xl:col-span-2 '}rounded-xl border border-[#E5EAF1] bg-white p-5 transition-colors duration-200 dark:border-[#243B61] dark:bg-[#0F1F38]`}>
          <div className="flex flex-col gap-3 border-b border-[#E5EAF1] pb-4 sm:flex-row sm:items-center sm:justify-between dark:border-[#243B61]">
            <div className="min-w-0 flex-1">
              <h2 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
                Agenda Hari Ini
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-300">
                Susunan kronologis kegiatan hari berjalan · Klik item untuk detail &amp; aksi
              </p>
            </div>
            <div className="flex shrink-0 flex-wrap items-center gap-2">
              {canGenerateBrief && (
                <button
                  type="button"
                  onClick={handleCopyDashboardBrief}
                  className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-[#E5EAF1] bg-[#F8FAFC] px-2.5 py-1.5 text-xs font-semibold whitespace-nowrap text-pintu-ink transition hover:bg-slate-100 dark:border-[#29436E] dark:bg-[#152A4A] dark:text-pintu-accent-dark dark:hover:bg-[#1B355C]"
                >
                  {briefCopied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                  {briefCopied ? 'Brief Tersalin' : 'Salin Brief'}
                </button>
              )}
              <div className="flex shrink-0 flex-wrap gap-1 rounded-lg bg-[#F3F5F9] p-1 sm:flex-nowrap dark:bg-[#0A162B]">
                {(['Semua', 'Aktif', 'Selesai', 'Ditunda', 'Dibatalkan'] as const).map((tab) => (
                  <button
                    key={tab}
                    type="button"
                    onClick={() => setAgendaStatusFilter(tab)}
                    className={`shrink-0 rounded-md px-2.5 py-1 text-xs font-medium whitespace-nowrap transition ${
                      agendaStatusFilter === tab
                        ? 'bg-pintu-primary text-pintu-on-primary dark:bg-pintu-accent dark:text-pintu-on-accent'
                        : 'text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-slate-100'
                    }`}
                  >
                    {tab}
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div className="divide-y divide-[#E5EAF1] dark:divide-[#243B61]">
            {filteredTodayAgendas.length === 0 ? (
              <div className="py-10 text-center text-xs text-slate-500 dark:text-slate-400">
                Tidak ada agenda dengan filter "{agendaStatusFilter}" pada hari ini.
              </div>
            ) : (
              filteredTodayAgendas.map((ag) => (
                <button
                  key={ag.agendaId}
                  type="button"
                  onClick={() => setSelectedAgendaDetail(ag)}
                  className="flex w-full flex-col justify-between gap-2 rounded-lg px-2 py-3.5 text-left transition hover:bg-slate-50/80 sm:flex-row sm:items-center dark:hover:bg-[#152A4A]/70"
                >
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-300">
                      <span className="font-mono-tabular font-semibold text-pintu-ink dark:text-pintu-accent-dark">
                        {formatRentangJamWib(ag.jamMulai, ag.jamSelesai)}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span>{ag.namaPimpinan}</span>
                      <span aria-hidden="true">·</span>
                      <span className="inline-flex items-center gap-1">
                        <MapPin className="h-3 w-3" />
                        {ag.lokasi}
                      </span>
                    </div>
                    <p className="text-sm font-medium text-slate-900 dark:text-slate-100">{ag.judul}</p>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">
                      Direkam oleh{' '}
                      <span className="font-medium text-slate-700 dark:text-slate-200">
                        {resolveAgendaRecorderName(ag, snapshot.users, currentUser)}
                      </span>
                    </p>
                  </div>
                  <div className="flex shrink-0 items-center gap-2">
                    <StatusLabel status={ag.prioritas} />
                    <StatusLabel status={ag.status} animated />
                  </div>
                </button>
              ))
            )}
          </div>
        </div>

        {/* Card Cuti / DL & Plh / Plt + Kendaraan Insights */}
        {!isSekelik && (
          <div className="space-y-6">
            <button
              type="button"
              onClick={() => setStaffModalOpen(true)}
              className="w-full cursor-pointer rounded-xl border border-[#E5EAF1] bg-white p-5 text-left transition-colors duration-200 hover:border-pintu-primary dark:border-[#243B61] dark:bg-[#0F1F38] dark:hover:border-pintu-accent"
            >
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <h2 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
                  Ketersediaan Pegawai &amp; Plh/Plt
                </h2>
                <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-300">
                  Ringkasan pegawai cuti/dinas luar &amp; pejabat pengganti hari ini
                </p>
              </div>
              <Users className="h-4 w-4 shrink-0 text-pintu-ink dark:text-pintu-accent-dark" />
            </div>

            <div className="mt-4 grid grid-cols-2 gap-3">
              <div className="rounded-lg border border-transparent bg-[#F3F5F9] p-3 dark:border-[#29436E] dark:bg-[#152A4A]">
                <p className="text-[11px] text-slate-500 dark:text-slate-300">Cuti / DL / Diklat</p>
                <p className="font-mono-tabular mt-1 text-2xl font-bold text-slate-900 dark:text-slate-100">
                  {todayAbsences.length}
                </p>
              </div>
              <div className="rounded-lg border border-transparent bg-[#F3F5F9] p-3 dark:border-[#29436E] dark:bg-[#152A4A]">
                <p className="text-[11px] text-slate-500 dark:text-slate-300">Plh / Plt Aktif</p>
                <p className="font-mono-tabular mt-1 text-2xl font-bold text-pintu-ink dark:text-pintu-accent-dark">
                  {todayPlh.length}
                </p>
              </div>
            </div>

            {todayPlh.length > 0 && (
              <div className="mt-4 space-y-2 border-t border-[#E5EAF1] pt-3 dark:border-[#243B61]">
                <p className="text-[11px] font-semibold tracking-wide text-pintu-ink uppercase dark:text-pintu-accent-dark">
                  Pejabat Plh / Plt Aktif
                </p>
                <div className="space-y-1.5">
                  {todayPlh.slice(0, 2).map((plh) => (
                    <div key={plh.plhId} className="rounded-lg border border-transparent bg-[#F3F5F9] px-3 py-2 dark:border-[#29436E]/70 dark:bg-[#152A4A]">
                      <div className="flex items-center justify-between gap-2">
                        <span className="truncate text-xs font-semibold text-slate-900 dark:text-slate-100">
                          {plh.namaPejabatPlh}
                        </span>
                        <StatusLabel status={plh.jenis} />
                      </div>
                      <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-300">
                        {plh.jenis} {plh.jabatanDefinitif}
                      </p>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {todayAbsences.length > 0 && (
              <div className="mt-3 space-y-2 border-t border-[#E5EAF1] pt-3 dark:border-[#243B61]">
                <p className="text-[11px] font-semibold tracking-wide text-slate-500 uppercase dark:text-slate-300">
                  Cuti / Dinas Luar / Diklat
                </p>
                <div className="space-y-1.5">
                  {todayAbsences.slice(0, 2).map((abs) => (
                    <div key={abs.absenId} className="rounded-lg border border-transparent bg-[#F3F5F9] px-3 py-2 dark:border-[#29436E]/70 dark:bg-[#152A4A]">
                      <div className="flex items-center justify-between gap-2">
                        <span className="truncate text-xs font-semibold text-slate-900 dark:text-slate-100">
                          {abs.namaPegawai}
                        </span>
                        <StatusLabel status={abs.jenis} />
                      </div>
                      <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-300">
                        {abs.lokasiTujuan}
                      </p>
                    </div>
                  ))}
                </div>
              </div>
            )}

            <div className="mt-3 flex items-center justify-between border-t border-[#E5EAF1] pt-3 text-[11px] font-semibold text-pintu-ink dark:border-[#243B61] dark:text-pintu-accent-dark">
              <span>Lihat semua rincian &amp; surat tugas</span>
              <ChevronRight className="h-3.5 w-3.5" />
            </div>
          </button>

          {/* Informasi Penggunaan Kendaraan */}
          <div className="rounded-xl border border-[#E5EAF1] bg-white p-5 transition-colors duration-200 dark:border-[#243B61] dark:bg-[#0F1F38]">
            <div className="flex items-center justify-between">
              <h2 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
                Informasi Kendaraan Dinas
              </h2>
              <Fuel className="h-4 w-4 text-pintu-ink dark:text-pintu-accent-dark" />
            </div>
            <dl className="mt-3 space-y-2.5 text-xs">
              <div className="flex justify-between gap-2 border-b border-[#E5EAF1] pb-2 dark:border-[#243B61]">
                <dt className="text-slate-500 dark:text-slate-300">Armada Terbanyak Dipinjam</dt>
                <dd
                  className={`text-right font-medium ${
                    vehicleInsights.hasTopCar
                      ? 'text-slate-900 dark:text-slate-100'
                      : 'text-slate-600 dark:text-slate-400'
                  }`}
                >
                  {vehicleInsights.topCar}
                </dd>
              </div>
              <div className="flex justify-between gap-2 border-b border-[#E5EAF1] pb-2 dark:border-[#243B61]">
                <dt className="text-slate-500 dark:text-slate-300">Daerah Tujuan Terbanyak</dt>
                <dd
                  className={`text-right font-medium ${
                    vehicleInsights.hasTopDest
                      ? 'text-slate-900 dark:text-slate-100'
                      : 'text-slate-600 dark:text-slate-400'
                  }`}
                >
                  {vehicleInsights.topDest}
                </dd>
              </div>
              <div className="flex justify-between gap-2 border-b border-[#E5EAF1] pb-2 dark:border-[#243B61]">
                <dt className="text-slate-500 dark:text-slate-300">Alasan Penggunaan Terkini</dt>
                <dd
                  title={vehicleInsights.latestReason}
                  className={`max-w-[180px] truncate text-right font-medium ${
                    vehicleInsights.hasLatestReason
                      ? 'text-slate-900 dark:text-slate-100'
                      : 'text-slate-600 dark:text-slate-400'
                  }`}
                >
                  {vehicleInsights.latestReason}
                </dd>
              </div>
              <div className="flex justify-between gap-2">
                <dt className="text-slate-500 dark:text-slate-300">Efisiensi BBM Rata-rata</dt>
                <dd
                  className={
                    vehicleInsights.hasEfficiency
                      ? 'font-mono-tabular font-semibold text-emerald-700 dark:text-emerald-300'
                      : 'text-right font-medium text-slate-600 dark:text-slate-400'
                  }
                >
                  {vehicleInsights.efficiency}
                </dd>
              </div>
            </dl>
          </div>
          </div>
        )}
      </div>

      {/* Agenda Mendatang H+1 s.d. H+7 */}
      <div className="rounded-xl border border-[#E5EAF1] bg-white p-5 transition-colors duration-200 dark:border-[#243B61] dark:bg-[#0F1F38]">
        <div className="mb-4 flex items-center justify-between">
          <div>
            <h2 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
              Agenda Mendatang (H+1 s.d. H+7)
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-300">
              Jadwal kegiatan 7 hari ke depan dengan paginasi 10 item per halaman
            </p>
          </div>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-[#E5EAF1] text-slate-500 dark:border-[#243B61] dark:text-slate-300">
                <th className="py-2.5 pr-4 font-medium">Tanggal</th>
                <th className="py-2.5 pr-4 font-medium">Waktu</th>
                <th className="py-2.5 pr-4 font-medium">Kegiatan</th>
                <th className="py-2.5 pr-4 font-medium">Pimpinan</th>
                <th className="py-2.5 pr-4 font-medium">Lokasi</th>
                <th className="py-2.5 font-medium">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E5EAF1] dark:divide-[#243B61]">
              {pagedUpcoming.rows.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-8 text-center text-slate-500 dark:text-slate-400">
                    Tidak ada agenda terjadwal dalam 7 hari ke depan.
                  </td>
                </tr>
              ) : (
                pagedUpcoming.rows.map((ag) => (
                  <tr
                    key={ag.agendaId}
                    onClick={() => setSelectedAgendaDetail(ag)}
                    className="cursor-pointer transition hover:bg-slate-50 dark:hover:bg-[#152A4A]/70"
                  >
                    <td className="font-mono-tabular whitespace-nowrap py-3 pr-4 font-medium text-slate-800 dark:text-slate-200">
                      {formatTanggalIndo(ag.tanggal)}
                    </td>
                    <td className="font-mono-tabular whitespace-nowrap py-3 pr-4 text-slate-700 dark:text-slate-300">
                      {formatRentangJamWib(ag.jamMulai, ag.jamSelesai)}
                    </td>
                    <td className="py-3 pr-4">
                      <p className="font-medium text-slate-900 dark:text-slate-100">{ag.judul}</p>
                      <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                        Direkam oleh{' '}
                        <span className="font-medium text-slate-700 dark:text-slate-200">
                          {resolveAgendaRecorderName(ag, snapshot.users, currentUser)}
                        </span>
                      </p>
                    </td>
                    <td className="py-3 pr-4 text-slate-600 dark:text-slate-300">{ag.namaPimpinan}</td>
                    <td className="py-3 pr-4 text-slate-600 dark:text-slate-300">{ag.lokasi}</td>
                    <td className="py-3">
                      <StatusLabel status={ag.status} />
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
        <PaginationControls
          page={pagedUpcoming.safePage}
          totalPages={pagedUpcoming.totalPages}
          totalItems={upcomingAgendas.length}
          onPageChange={setUpcomingPage}
        />
      </div>

      {/* Portal Aplikasi Terkait (Pintasan Web App Kanwil seperti AKSARA, SAKTI, OM-SPAN) */}
      <PortalAplikasiCard
        apps={snapshot.config.portalAplikasi || []}
        isAdmin={isAdmin}
        isSekelik={isSekelik}
        onManageLinks={() => {
          setPengaturanSubmenu('portal-aplikasi');
          setActiveMenu('pengaturan');
        }}
        onReorderApps={
          isAdmin
            ? (nextApps) => {
                performAction('updateConfig', { portalAplikasi: nextApps })
                  .then(() => notify('success', 'Urutan kartu Portal Aplikasi Terkait diperbarui.'))
                  .catch((err) =>
                    notify('error', err instanceof Error ? err.message : 'Gagal memperbarui urutan aplikasi.'),
                  );
              }
            : undefined
        }
      />

      {/* Pengingat Masa Berlaku & Showcase Belanja + Rumah Dinas */}
      {!isSekelik && (
        <>
          {canViewMtlRadar && (
            <ExpiryRadarCard
              summary={mtlRadarSummary}
              todayWib={today}
              appName={snapshot.config.namaAplikasi}
              onNotify={notify}
              onNavigateMenu={setActiveMenu}
            />
          )}

          <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <div className="lg:col-span-2 rounded-xl border border-[#E5EAF1] bg-white p-5 transition-colors duration-200 dark:border-[#243B61] dark:bg-[#0F1F38]">
          <div className="flex flex-col gap-3 border-b border-[#E5EAF1] pb-4 sm:flex-row sm:items-center sm:justify-between dark:border-[#243B61]">
            <div className="min-w-0 flex-1">
              <h2 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
                Rencana dan Realisasi Belanja
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-300">
                Realisasi {formatRupiah(belanjaSummary.totalRealisasi)} dari Pagu {formatRupiah(belanjaSummary.totalPagu)} ({belanjaSummary.persen}%)
              </p>
            </div>
            <div className="flex shrink-0 flex-wrap gap-2 sm:flex-nowrap">
              <select
                value={belanjaPeriod}
                onChange={(e) => setBelanjaPeriod(e.target.value as typeof belanjaPeriod)}
                className="rounded-lg border border-[#E5EAF1] bg-white px-2.5 py-1.5 text-xs text-slate-900 dark:border-[#29436E] dark:bg-[#0A162B] dark:text-slate-100"
              >
                <option value="Bulanan">Bulanan</option>
                <option value="Triwulan">Triwulan</option>
                <option value="Semester">Semester</option>
                <option value="Tahunan">Tahunan</option>
              </select>
              <select
                value={belanjaUnitFilter}
                onChange={(e) => setBelanjaUnitFilter(e.target.value)}
                className="max-w-[200px] rounded-lg border border-[#E5EAF1] bg-white px-2.5 py-1.5 text-xs text-slate-900 dark:border-[#29436E] dark:bg-[#0A162B] dark:text-slate-100"
              >
                <option value="ALL">Semua Unit Eselon III</option>
                {snapshot.unitKerja
                  .filter((u) => u.tingkatPimpinan === 2)
                  .map((u) => (
                    <option key={u.unitId} value={u.unitId}>
                      {u.kodeUnit} — {u.namaUnit}
                    </option>
                  ))}
              </select>
            </div>
          </div>

          <div className="mt-4 space-y-3">
            {belanjaSummary.byUnit.map((row) => (
              <div key={row.unit.unitId} className="space-y-1">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-medium text-slate-800 dark:text-slate-200">{row.unit.namaUnit}</span>
                  <span className="font-mono-tabular text-slate-600 dark:text-slate-300">
                    {formatRupiah(row.real)} / {formatRupiah(row.pagu)} ({row.pct}%)
                  </span>
                </div>
                <div className="h-2 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-[#193054]">
                  <div
                    className="h-full rounded-full bg-pintu-primary dark:bg-pintu-accent"
                    style={{ width: `${Math.min(100, row.pct)}%` }}
                  />
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Showcase Penghunian Rumah Dinas */}
        <div className="flex flex-col rounded-xl border border-[#E5EAF1] bg-white p-5 transition-colors duration-200 dark:border-[#243B61] dark:bg-[#0F1F38]">
          <div className="flex items-start justify-between gap-3 border-b border-[#E5EAF1] pb-4 dark:border-[#243B61]">
            <div className="min-w-0 flex-1">
              <h2 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
                Penghunian Rumah Dinas
              </h2>
              <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-300">
                Tingkat hunian{' '}
                <span className="font-mono-tabular font-semibold text-slate-700 dark:text-slate-100">
                  {rumdinStats.occupancyPct}%
                </span>{' '}
                ({rumdinStats.activeOccupants.length}/{rumdinStats.totalUnits} unit)
              </p>
              <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-[#193054]">
                <div
                  className="h-full rounded-full bg-pintu-primary transition-all dark:bg-pintu-accent"
                  style={{ width: `${rumdinStats.occupancyPct}%` }}
                />
              </div>
            </div>
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-pintu-primary/5 text-pintu-ink dark:bg-pintu-accent/15 dark:text-pintu-accent-dark">
              <Home className="h-4 w-4" />
            </div>
          </div>

          <div className="mt-3 flex-1 space-y-2 text-xs">
            {rumdinStats.activeOccupants.length === 0 ? (
              <p className="py-6 text-center text-slate-500 dark:text-slate-400">Belum ada penghuni aktif tercatat.</p>
            ) : (
              pagedRumdin.rows.map((h) => (
                <button
                  key={h.hunianId}
                  type="button"
                  onClick={() => setSelectedHunianDetail(h)}
                  className="group flex w-full items-center justify-between gap-3 rounded-lg border border-transparent bg-[#F3F5F9] px-3 py-2.5 text-left transition hover:bg-slate-200/75 dark:border-[#29436E]/70 dark:bg-[#152A4A] dark:hover:bg-[#1B355C]"
                >
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-semibold text-slate-900 dark:text-slate-100">{h.namaRumah}</p>
                    <p className="mt-0.5 truncate text-[11px] text-slate-500 dark:text-slate-300">
                      {h.namaPenghuni}
                    </p>
                  </div>
                  <div className="flex shrink-0 items-center gap-1.5">
                    <StatusLabel status="Aktif" />
                    <ChevronRight className="h-3.5 w-3.5 text-slate-400 transition-transform group-hover:translate-x-0.5 group-hover:text-pintu-ink dark:text-slate-300 dark:group-hover:text-pintu-accent-dark" />
                  </div>
                </button>
              ))
            )}
          </div>

          {rumdinStats.activeOccupants.length > 5 && (
            <div className="mt-3">
              <PaginationControls
                compact
                page={pagedRumdin.safePage}
                totalPages={pagedRumdin.totalPages}
                totalItems={rumdinStats.activeOccupants.length}
                pageSize={5}
                onPageChange={setRumdinPage}
              />
            </div>
          )}

          {rumdinStats.activeOccupants.length > 0 && (
            <p className={`mt-3 text-[11px] text-slate-500 dark:text-slate-300 ${rumdinStats.activeOccupants.length <= 5 ? 'border-t border-[#E5EAF1] pt-2.5 dark:border-[#243B61]' : ''}`}>
              Klik salah satu unit rumah dinas untuk melihat rincian penghunian
            </p>
          )}
        </div>
      </div>

      {/* Infografis Pagu, Realisasi & Tingkat Penyerapan per Jenis Belanja (Akumulatif Triwulanan) */}
      <BudgetInfographicCard
        summary={jenisBelanjaTriwulanSummary}
        activeYear={activeJenisYear}
        availableYears={availableBudgetYears}
        onChangeYear={setSelectedJenisYear}
        selectedTw={selectedCumulativeTw}
        onSelectTw={setSelectedCumulativeTw}
      />

      {/* Infografis Nilai Kinerja Organisasi (NKO) - Khusus Pimpinan, SDM & Kinerja, dan Admin */}
      {canViewNko(currentUser) && (
        <NkoInfographicCard
          records={snapshot.config.nkoRecords || []}
          canManage={canManageNko(currentUser)}
          onOpenManager={() => setActiveMenu('kinerja-dokumen')}
        />
      )}

      {/* Infografis Data Pegawai (sumber: Manajemen Kehadiran -> Unggah Data Pegawai) */}
      <PegawaiInfographicCard
        records={snapshot.dataPegawai || []}
        unitKerjaList={snapshot.unitKerja}
        canManagePegawai={canAccessMenu(currentUser, 'kehadiran-pegawai')}
        onNavigateToUpload={() => setActiveMenu('kehadiran-pegawai')}
      />
        </>
      )}
      </div>

      {/* Modal Detail Cuti/DL & Plh/Plt */}
      {!isSekelik && (
        <>
          <ModalShell
        open={staffModalOpen}
        onClose={() => setStaffModalOpen(false)}
        title="Rincian Pegawai Cuti/Izin/DL & Pejabat Plh/Plt Hari Ini"
        subtitle={formatTanggalIndo(today, true)}
        maxWidthClass="max-w-2xl"
      >
        <div className="space-y-5 text-xs">
          <div>
            <h3 className="flex items-center gap-1.5 font-semibold text-slate-900 dark:text-white">
              <UserCheck className="h-4 w-4 text-pintu-ink dark:text-pintu-accent-dark" />
              Pejabat Pelaksana Harian (Plh) / Plt Aktif
            </h3>
            <div className="mt-2 space-y-2">
              {todayPlh.length === 0 ? (
                <p className="text-slate-500 dark:text-slate-400">Tidak ada penunjukan Plh/Plt aktif hari ini.</p>
              ) : (
                todayPlh.map((plh) => (
                  <div
                    key={plh.plhId}
                    className="rounded-lg border border-[#E5EAF1] bg-[#F3F5F9] p-3 dark:border-[#1E3557] dark:bg-[#091830]"
                  >
                    <p className="font-semibold text-slate-900 dark:text-white">
                      {plh.jenis} {plh.jabatanDefinitif}: {plh.namaPejabatPlh}
                    </p>
                    <p className="mt-0.5 text-slate-600 dark:text-slate-300">
                      Menggantikan {plh.namaPejabatDefinitif} · {formatTanggalIndo(plh.tanggalMulai)} s.d.{' '}
                      {formatTanggalIndo(plh.tanggalSelesai)} · Surat: {plh.nomorSurat}
                    </p>
                  </div>
                ))
              )}
            </div>
          </div>

          <div>
            <h3 className="flex items-center gap-1.5 font-semibold text-slate-900 dark:text-white">
              <Building className="h-4 w-4 text-pintu-ink dark:text-pintu-accent-dark" />
              Pegawai Cuti / Izin / Diklat / Dinas Luar
            </h3>
            {todayAbsences.length === 0 ? (
              <p className="mt-2 text-slate-500">Seluruh pegawai hadir di kantor hari ini.</p>
            ) : (
              <div className="mt-2 space-y-2">
                {todayAbsences.map((abs) => {
                  const unitName = snapshot.unitKerja.find((u) => u.unitId === abs.unitId)?.namaUnit;
                  return (
                    <div
                      key={abs.absenId}
                      className="flex items-start justify-between gap-3 rounded-lg border border-[#E5EAF1] p-3 dark:border-[#1E3557]"
                    >
                      <div className="space-y-0.5">
                        <p className="font-semibold text-slate-900 dark:text-white">{abs.namaPegawai}</p>
                        {unitName && (
                          <p className="text-[11px] text-slate-500 dark:text-slate-400">{unitName}</p>
                        )}
                        <p className="text-slate-600 dark:text-slate-300">
                          Tujuan: {abs.lokasiTujuan} ·{' '}
                          <span className="font-mono-tabular">
                            {formatTanggalIndo(abs.tanggalMulai)}–{formatTanggalIndo(abs.tanggalSelesai)}
                          </span>
                        </p>
                        {abs.keterangan && (
                          <p className="text-[11px] text-slate-500 dark:text-slate-400">{abs.keterangan}</p>
                        )}
                      </div>
                      <StatusLabel status={abs.jenis} />
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          <div className="flex justify-between border-t border-[#E5EAF1] pt-3 dark:border-[#1E3557]">
            {canAccessMenu(currentUser, 'kehadiran-cuti') ? (
              <button
                type="button"
                onClick={() => {
                  setStaffModalOpen(false);
                  setActiveMenu('kehadiran-cuti');
                }}
                className="rounded-lg bg-pintu-primary px-3.5 py-2 font-semibold text-pintu-on-primary hover:bg-pintu-secondary"
              >
                Kelola Kehadiran & Plh
              </button>
            ) : (
              <span />
            )}
            <button
              type="button"
              onClick={() => setStaffModalOpen(false)}
              className="rounded-lg border border-[#E5EAF1] px-4 py-2 font-medium text-slate-700 hover:bg-slate-50 dark:border-[#1E3557] dark:text-slate-200 dark:hover:bg-slate-800"
            >
              Tutup
            </button>
          </div>
        </div>
      </ModalShell>

      {/* Modal Detail Penghunian Rumah Dinas */}
      <ModalShell
        open={Boolean(selectedHunianDetail)}
        onClose={() => setSelectedHunianDetail(null)}
        title={selectedHunianDetail ? selectedHunianDetail.namaRumah : 'Detail Penghunian Rumah Dinas'}
        subtitle={
          selectedRumahInfo
            ? `${selectedRumahInfo.kodeRumah} · ${selectedRumahInfo.tipe}`
            : 'Informasi Penghunian Rumah Dinas Kanwil'
        }
        maxWidthClass="max-w-xl"
      >
        {selectedHunianDetail && (
          <div className="space-y-4 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-[#F3F5F9] p-3.5 dark:bg-[#091830]">
              <div>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">Penghuni Saat Ini</p>
                <p className="mt-0.5 text-sm font-semibold text-slate-900 dark:text-white">
                  {selectedHunianDetail.namaPenghuni}
                </p>
                {selectedHunianUnit && (
                  <p className="text-[11px] text-slate-600 dark:text-slate-300">{selectedHunianUnit.namaUnit}</p>
                )}
              </div>
              <div className="flex items-center gap-2">
                {selectedRumahInfo && <StatusLabel status={selectedRumahInfo.statusKondisi} />}
                <StatusLabel status={selectedHunianDetail.status} />
              </div>
            </div>

            <dl className="divide-y divide-[#E5EAF1] dark:divide-[#1E3557]">
              {selectedRumahInfo && (
                <>
                  <div className="flex justify-between gap-4 py-2.5">
                    <dt className="text-slate-500 dark:text-slate-400">Kode & Tipe Unit</dt>
                    <dd className="text-right font-medium text-slate-900 dark:text-white">
                      {selectedRumahInfo.kodeRumah} · {selectedRumahInfo.tipe}
                    </dd>
                  </div>
                  <div className="flex justify-between gap-4 py-2.5">
                    <dt className="shrink-0 text-slate-500 dark:text-slate-400">Alamat Rumah Dinas</dt>
                    <dd className="text-right font-medium text-slate-900 dark:text-white">
                      {selectedRumahInfo.alamat}
                    </dd>
                  </div>
                </>
              )}
              {selectedHunianDetail.nipPenghuni && selectedHunianDetail.nipPenghuni !== '***' && (
                <div className="flex justify-between gap-4 py-2.5">
                  <dt className="text-slate-500 dark:text-slate-400">NIP Penghuni</dt>
                  <dd className="font-mono-tabular text-right font-medium text-slate-900 dark:text-white">
                    {selectedHunianDetail.nipPenghuni}
                  </dd>
                </div>
              )}
              <div className="flex justify-between gap-4 py-2.5">
                <dt className="text-slate-500 dark:text-slate-400">Periode Penempatan</dt>
                <dd className="font-mono-tabular text-right font-medium text-slate-900 dark:text-white">
                  {formatTanggalIndo(selectedHunianDetail.tanggalMasuk)} s.d.{' '}
                  {formatTanggalIndo(selectedHunianDetail.tanggalKeluar)}
                </dd>
              </div>
              <div className="flex justify-between gap-4 py-2.5">
                <dt className="shrink-0 text-slate-500 dark:text-slate-400">Keperluan / Dasar Penempatan</dt>
                <dd className="text-right font-medium text-slate-900 dark:text-white">
                  {selectedHunianDetail.keperluan || '-'}
                </dd>
              </div>
              {selectedHunianDetail.catatanApprover && (
                <div className="flex justify-between gap-4 py-2.5">
                  <dt className="shrink-0 text-slate-500 dark:text-slate-400">Catatan Persetujuan</dt>
                  <dd className="text-right font-medium text-slate-700 dark:text-slate-200">
                    {selectedHunianDetail.catatanApprover}
                  </dd>
                </div>
              )}
            </dl>

            <div className="flex justify-between border-t border-[#E5EAF1] pt-3 dark:border-[#1E3557]">
              {canAccessMenu(currentUser, 'rumah-dinas') ? (
                <button
                  type="button"
                  onClick={() => {
                    setSelectedHunianDetail(null);
                    setActiveMenu('rumah-dinas');
                  }}
                  className="rounded-lg bg-pintu-primary px-3.5 py-2 font-semibold text-pintu-on-primary hover:bg-pintu-secondary"
                >
                  Kelola Rumah Dinas
                </button>
              ) : (
                <span />
              )}
              <button
                type="button"
                onClick={() => setSelectedHunianDetail(null)}
                className="rounded-lg border border-[#E5EAF1] px-4 py-2 font-medium text-slate-700 hover:bg-slate-50 dark:border-[#1E3557] dark:text-slate-200 dark:hover:bg-slate-800"
              >
                Tutup
              </button>
            </div>
          </div>
        )}
      </ModalShell>
        </>
      )}
    </>
  );
};

import React, { useMemo, useState } from 'react';
import {
  Award,
  BarChart3,
  CalendarDays,
  Car,
  Clock,
  Laptop,
  Monitor,
  PieChart,
  Route,
} from 'lucide-react';
import { usePintu } from '../context/PintuContext';
import { addDaysIso, durationHours, getTodayWib } from '../utils/formatters';

type PeriodKey = 'mingguan' | 'bulanan' | '6bulan' | '1tahun' | 'semua';

const PERIOD_OPTIONS: { id: PeriodKey; label: string }[] = [
  { id: 'mingguan', label: 'Mingguan' },
  { id: 'bulanan', label: 'Bulanan' },
  { id: '6bulan', label: '6 Bulan' },
  { id: '1tahun', label: '1 Tahun' },
  { id: 'semua', label: 'Semua' },
];

const WEEKDAY_LABELS = [
  { dayIndex: 1, short: 'Sen', full: 'Senin' },
  { dayIndex: 2, short: 'Sel', full: 'Selasa' },
  { dayIndex: 3, short: 'Rab', full: 'Rabu' },
  { dayIndex: 4, short: 'Kam', full: 'Kamis' },
  { dayIndex: 5, short: 'Jum', full: 'Jumat' },
  { dayIndex: 6, short: 'Sab', full: 'Sabtu' },
  { dayIndex: 0, short: 'Min', full: 'Minggu' },
];

function getWeekdayFromIso(isoDate: string): number | null {
  const parts = String(isoDate || '').split('-').map(Number);
  if (parts.length !== 3 || parts.some(Number.isNaN)) return null;
  const d = new Date(Date.UTC(parts[0], parts[1] - 1, parts[2]));
  return Number.isNaN(d.getTime()) ? null : d.getUTCDay();
}

export const AnalitikView: React.FC = () => {
  const { snapshot } = usePintu();
  const today = getTodayWib();
  const [period, setPeriod] = useState<PeriodKey>('bulanan');
  const [selectedCatId, setSelectedCatId] = useState<string | null>(null);
  const [selectedWeekday, setSelectedWeekday] = useState<number | null>(null);

  const minDate = useMemo(() => {
    if (period === 'mingguan') return addDaysIso(today, -7);
    if (period === 'bulanan') return addDaysIso(today, -30);
    if (period === '6bulan') return addDaysIso(today, -180);
    if (period === '1tahun') return addDaysIso(today, -365);
    return '1900-01-01';
  }, [period, today]);

  const filteredAgendas = useMemo(() => {
    return snapshot.agenda.filter(
      (a) => a.status !== 'Dibatalkan' && (period === 'semua' || a.tanggal >= minDate),
    );
  }, [snapshot.agenda, period, minDate]);

  const filteredLoans = useMemo(() => {
    return snapshot.peminjaman.filter(
      (p) => p.status !== 'Ditolak' && p.status !== 'Dibatalkan' && (period === 'semua' || p.tanggalMulai >= minDate),
    );
  }, [snapshot.peminjaman, period, minDate]);

  const totalAgendaHours = useMemo(() => {
    return Number(
      filteredAgendas.reduce((sum, a) => sum + durationHours(a.jamMulai, a.jamSelesai), 0).toFixed(1),
    );
  }, [filteredAgendas]);

  const avgDurationHours = useMemo(() => {
    if (filteredAgendas.length === 0) return 0;
    return Number((totalAgendaHours / filteredAgendas.length).toFixed(1));
  }, [totalAgendaHours, filteredAgendas.length]);

  const meetingModeStats = useMemo(() => {
    const virtualCount = filteredAgendas.filter((a) => a.isVirtual).length;
    const onsiteCount = filteredAgendas.length - virtualCount;
    const total = filteredAgendas.length || 1;
    const virtualPct = filteredAgendas.length ? Math.round((virtualCount / total) * 100) : 0;
    const onsitePct = filteredAgendas.length ? 100 - virtualPct : 0;
    return { virtualCount, onsiteCount, virtualPct, onsitePct };
  }, [filteredAgendas]);

  const carLoanCount = filteredLoans.filter((l) => l.jenisAset === 'Kendaraan').length;
  const eqLoanCount = filteredLoans.filter((l) => l.jenisAset === 'Peralatan').length;

  // Beban waktu pimpinan tingkat 1 & 2
  const leaderLoad = useMemo(() => {
    const map: Record<string, { nama: string; kode: string; tingkat: number; hours: number; count: number }> = {};
    for (const u of snapshot.unitKerja) {
      map[u.unitId] = {
        nama: u.namaPimpinan,
        kode: u.kodeUnit,
        tingkat: u.tingkatPimpinan,
        hours: 0,
        count: 0,
      };
    }
    for (const a of filteredAgendas) {
      if (!map[a.pimpinanId]) {
        map[a.pimpinanId] = { nama: a.namaPimpinan, kode: a.unitId, tingkat: 2, hours: 0, count: 0 };
      }
      map[a.pimpinanId].hours += durationHours(a.jamMulai, a.jamSelesai);
      map[a.pimpinanId].count += 1;
    }
    const list = Object.values(map).sort((a, b) => b.hours - a.hours || b.count - a.count);
    const maxHours = Math.max(1, ...list.map((x) => x.hours));
    const totalHours = list.reduce((sum, x) => sum + x.hours, 0) || 1;
    return { list, maxHours, totalHours };
  }, [snapshot.unitKerja, filteredAgendas]);

  // Pola beban per hari kerja (Senin - Minggu)
  const weekdayLoad = useMemo(() => {
    const map: Record<number, { hours: number; count: number }> = {
      0: { hours: 0, count: 0 },
      1: { hours: 0, count: 0 },
      2: { hours: 0, count: 0 },
      3: { hours: 0, count: 0 },
      4: { hours: 0, count: 0 },
      5: { hours: 0, count: 0 },
      6: { hours: 0, count: 0 },
    };
    for (const a of filteredAgendas) {
      const wd = getWeekdayFromIso(a.tanggal);
      if (wd === null) continue;
      map[wd].hours += durationHours(a.jamMulai, a.jamSelesai);
      map[wd].count += 1;
    }
    const items = WEEKDAY_LABELS.map((w) => ({
      ...w,
      hours: Number(map[w.dayIndex].hours.toFixed(1)),
      count: map[w.dayIndex].count,
    }));
    const maxHours = Math.max(1, ...items.map((x) => x.hours));
    const peakDay = [...items].sort((a, b) => b.hours - a.hours || b.count - a.count)[0];
    return { items, maxHours, peakDay };
  }, [filteredAgendas]);

  // Distribusi kategori (untuk Donut Chart SVG + Legend)
  const categoryDist = useMemo(() => {
    const total = filteredAgendas.length;
    const raw = snapshot.kategoriKegiatan.map((k) => {
      const matched = filteredAgendas.filter((a) => a.kategoriId === k.kategoriId);
      const count = matched.length;
      const hours = Number(
        matched.reduce((sum, a) => sum + durationHours(a.jamMulai, a.jamSelesai), 0).toFixed(1),
      );
      const pct = total > 0 ? Math.round((count / total) * 100) : 0;
      return { ...k, count, hours, pct };
    });
    return raw.sort((a, b) => b.count - a.count || b.hours - a.hours);
  }, [snapshot.kategoriKegiatan, filteredAgendas]);

  const donutSegments = useMemo(() => {
    const total = categoryDist.reduce((sum, c) => sum + c.count, 0);
    const radius = 64;
    const circumference = 2 * Math.PI * radius;
    if (total === 0) {
      return { radius, circumference, segments: [] as Array<{ kategoriId: string; color: string; dashArray: string; dashOffset: number }> };
    }
    let cumulative = 0;
    const segments = categoryDist
      .filter((c) => c.count > 0)
      .map((c) => {
        const fraction = c.count / total;
        const segmentLen = fraction * circumference;
        const dashOffset = -cumulative * circumference;
        cumulative += fraction;
        return {
          kategoriId: c.kategoriId,
          color: c.kodeWarna || '#0F4C81',
          dashArray: `${segmentLen} ${circumference}`,
          dashOffset,
        };
      });
    return { radius, circumference, segments };
  }, [categoryDist]);

  const activeCategory = useMemo(() => {
    if (!selectedCatId) return null;
    return categoryDist.find((c) => c.kategoriId === selectedCatId) || null;
  }, [categoryDist, selectedCatId]);

  const activeWeekday = useMemo(() => {
    if (selectedWeekday !== null) {
      return weekdayLoad.items.find((w) => w.dayIndex === selectedWeekday) || null;
    }
    return weekdayLoad.peakDay && weekdayLoad.peakDay.count > 0 ? weekdayLoad.peakDay : null;
  }, [weekdayLoad, selectedWeekday]);

  // Pemanfaatan kendaraan dinas
  const vehicleUsage = useMemo(() => {
    const rows = snapshot.kendaraan.map((veh) => {
      const loans = filteredLoans.filter((l) => l.jenisAset === 'Kendaraan' && l.asetId === veh.kendaraanId);
      const km = loans.reduce((sum, l) => {
        if (l.kmAkhir && l.kmAwal && l.kmAkhir > l.kmAwal) return sum + (l.kmAkhir - l.kmAwal);
        return sum + 35;
      }, 0);
      const bbm = loans.reduce((sum, l) => sum + (l.bbmLiter || 0), 0);
      return {
        ...veh,
        frekuensi: loans.length,
        jarakKm: km,
        bbmLiter: Number(bbm.toFixed(1)),
      };
    });
    const sorted = [...rows].sort((a, b) => b.frekuensi - a.frekuensi || b.jarakKm - a.jarakKm);
    const maxFreq = Math.max(1, ...sorted.map((r) => r.frekuensi));
    const totalKm = sorted.reduce((sum, r) => sum + r.jarakKm, 0);
    const totalBbm = Number(sorted.reduce((sum, r) => sum + r.bbmLiter, 0).toFixed(1));
    return { rows: sorted, maxFreq, totalKm, totalBbm };
  }, [snapshot.kendaraan, filteredLoans]);

  // Pemanfaatan peralatan elektronik (Top 5 paling sering dipakai/dipinjam)
  const equipmentUsage = useMemo(() => {
    const rows = snapshot.peralatan.map((eq) => {
      const loans = filteredLoans.filter((l) => l.jenisAset === 'Peralatan' && l.asetId === eq.alatId);
      return {
        ...eq,
        frekuensi: loans.length,
      };
    });
    const topUsed = [...rows]
      .filter((r) => r.frekuensi > 0)
      .sort((a, b) => b.frekuensi - a.frekuensi || a.namaAlat.localeCompare(b.namaAlat, 'id'))
      .slice(0, 5);
    const maxFreq = Math.max(1, ...topUsed.map((r) => r.frekuensi));
    return { rows: topUsed, maxFreq, totalUnits: rows.length };
  }, [snapshot.peralatan, filteredLoans]);

  const topLeader = leaderLoad.list[0];

  return (
    <div className="space-y-5">
      {/* Header + Period Filter (Touch-friendly PWA) */}
      <div className="flex flex-col gap-4 rounded-xl border border-[#E5EAF1] bg-white p-4 sm:p-5 lg:flex-row lg:items-center lg:justify-between dark:border-[#1E3557] dark:bg-[#0C1E3A]">
        <div className="min-w-0 flex-1">
          <h1 className="font-display text-xl font-bold text-slate-900 dark:text-white">
            Analitik Beban Waktu &amp; Pemanfaatan Aset
          </h1>
          <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
            Infografis distribusi jam agenda pimpinan, ritme harian, kategori kegiatan, serta utilitas armada &amp; peralatan
          </p>
        </div>

        <div className="-mx-1 overflow-x-auto px-1 pb-0.5 sm:mx-0 sm:px-0 sm:pb-0">
          <div className="inline-flex min-w-full gap-1 rounded-xl bg-[#F3F5F9] p-1 sm:min-w-0 dark:bg-[#091830]">
            {PERIOD_OPTIONS.map((p) => (
              <button
                key={p.id}
                type="button"
                onClick={() => setPeriod(p.id)}
                className={`min-h-[40px] flex-1 shrink-0 rounded-lg px-3 py-1.5 text-xs font-semibold whitespace-nowrap transition sm:min-h-0 sm:flex-initial ${
                  period === p.id
                    ? 'bg-pintu-primary text-pintu-on-primary shadow-sm'
                    : 'text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white'
                }`}
              >
                {p.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* 4 Compact Infographic KPI Tiles */}
      <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
        <div className="rounded-xl border border-[#E5EAF1] bg-white p-4 dark:border-[#1E3557] dark:bg-[#0C1E3A]">
          <div className="flex items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
            <span className="truncate font-medium">Total Jam Agenda</span>
            <Clock className="h-4 w-4 shrink-0 text-pintu-ink dark:text-pintu-accent-dark" />
          </div>
          <p className="font-mono-tabular mt-2 text-2xl font-bold text-slate-900 sm:text-3xl dark:text-white">
            {totalAgendaHours} <span className="text-xs font-normal text-slate-500 dark:text-slate-400">jam</span>
          </p>
          <p className="font-mono-tabular mt-1 text-[11px] text-slate-500 dark:text-slate-400">
            {filteredAgendas.length} agenda · rata-rata {avgDurationHours} jam
          </p>
        </div>

        <div className="rounded-xl border border-[#E5EAF1] bg-white p-4 dark:border-[#1E3557] dark:bg-[#0C1E3A]">
          <div className="flex items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
            <span className="truncate font-medium">Puncak Beban</span>
            <Award className="h-4 w-4 shrink-0 text-pintu-accent" />
          </div>
          <p className="font-mono-tabular mt-2 truncate text-xl font-bold text-slate-900 sm:text-2xl dark:text-white">
            {topLeader && topLeader.count > 0 ? `${topLeader.hours.toFixed(1)} jam` : '0 jam'}
          </p>
          <p className="mt-1 truncate text-[11px] text-slate-500 dark:text-slate-400">
            {topLeader && topLeader.count > 0
              ? `${topLeader.kode} · ${topLeader.count} kegiatan`
              : 'Belum ada agenda pada periode ini'}
          </p>
        </div>

        <div className="rounded-xl border border-[#E5EAF1] bg-white p-4 dark:border-[#1E3557] dark:bg-[#0C1E3A]">
          <div className="flex items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
            <span className="truncate font-medium">Armada Dinas</span>
            <Car className="h-4 w-4 shrink-0 text-pintu-ink dark:text-pintu-accent-dark" />
          </div>
          <p className="font-mono-tabular mt-2 text-2xl font-bold text-slate-900 sm:text-3xl dark:text-white">
            {carLoanCount} <span className="text-xs font-normal text-slate-500 dark:text-slate-400">trip</span>
          </p>
          <p className="font-mono-tabular mt-1 text-[11px] text-slate-500 dark:text-slate-400">
            {vehicleUsage.totalKm.toLocaleString('id-ID')} km · {vehicleUsage.totalBbm} L BBM
          </p>
        </div>

        <div className="rounded-xl border border-[#E5EAF1] bg-white p-4 dark:border-[#1E3557] dark:bg-[#0C1E3A]">
          <div className="flex items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
            <span className="truncate font-medium">Peralatan Kantor</span>
            <Laptop className="h-4 w-4 shrink-0 text-pintu-ink dark:text-pintu-accent-dark" />
          </div>
          <p className="font-mono-tabular mt-2 text-2xl font-bold text-slate-900 sm:text-3xl dark:text-white">
            {eqLoanCount} <span className="text-xs font-normal text-slate-500 dark:text-slate-400">pinjam</span>
          </p>
          <p className="font-mono-tabular mt-1 text-[11px] text-slate-500 dark:text-slate-400">
            {snapshot.peralatan.length} unit inventaris tercatat
          </p>
        </div>
      </div>

      {/* Infographic Row 1: Donut Kategori + Ritme Harian & Proporsi Virtual/Tatap Muka */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        {/* Donut Chart: Distribusi Kategori Kegiatan */}
        <div className="min-w-0 rounded-xl border border-[#E5EAF1] bg-white p-4 sm:p-5 dark:border-[#1E3557] dark:bg-[#0C1E3A]">
          <div className="mb-4 flex items-center justify-between gap-2">
            <div>
              <h2 className="flex items-center gap-2 font-display text-base font-semibold text-slate-900 dark:text-white">
                <PieChart className="h-4 w-4 shrink-0 text-pintu-ink dark:text-pintu-accent-dark" />
                Proporsi Kategori Kegiatan
              </h2>
              <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                Ketuk kategori untuk menyorot porsi jam &amp; jumlah agenda
              </p>
            </div>
            {selectedCatId && (
              <button
                type="button"
                onClick={() => setSelectedCatId(null)}
                className="min-h-[34px] shrink-0 rounded-lg border border-[#E5EAF1] px-2.5 py-1 text-[11px] font-semibold text-slate-600 hover:bg-slate-50 dark:border-[#1E3557] dark:text-slate-300 dark:hover:bg-slate-800"
              >
                Reset
              </button>
            )}
          </div>

          {filteredAgendas.length === 0 ? (
            <div className="rounded-xl border border-dashed border-[#E5EAF1] py-10 text-center text-xs text-slate-500 dark:border-[#1E3557] dark:text-slate-400">
              Belum ada kegiatan pada rentang waktu ini untuk divisualisasikan.
            </div>
          ) : (
            <div className="flex flex-col items-center gap-5 sm:flex-row sm:items-center">
              {/* SVG Donut Chart */}
              <div className="relative flex h-44 w-44 shrink-0 items-center justify-center">
                <svg viewBox="0 0 180 180" className="h-full w-full -rotate-90">
                  <circle
                    cx="90"
                    cy="90"
                    r={donutSegments.radius}
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="22"
                    className="text-slate-100 dark:text-slate-800"
                  />
                  {donutSegments.segments.map((seg) => {
                    const isDimmed = Boolean(selectedCatId && selectedCatId !== seg.kategoriId);
                    return (
                      <circle
                        key={seg.kategoriId}
                        cx="90"
                        cy="90"
                        r={donutSegments.radius}
                        fill="none"
                        stroke={seg.color}
                        strokeWidth={selectedCatId === seg.kategoriId ? 26 : 22}
                        strokeDasharray={seg.dashArray}
                        strokeDashoffset={seg.dashOffset}
                        strokeLinecap="butt"
                        opacity={isDimmed ? 0.25 : 1}
                        className="cursor-pointer transition-all duration-200"
                        onClick={() =>
                          setSelectedCatId((prev) => (prev === seg.kategoriId ? null : seg.kategoriId))
                        }
                      />
                    );
                  })}
                </svg>
                <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center px-6 text-center">
                  {activeCategory ? (
                    <>
                      <span className="font-mono-tabular text-2xl font-bold text-slate-900 dark:text-white">
                        {activeCategory.pct}%
                      </span>
                      <span className="mt-0.5 line-clamp-1 text-[11px] font-semibold text-slate-700 dark:text-slate-200">
                        {activeCategory.namaKategori}
                      </span>
                      <span className="font-mono-tabular text-[10px] text-slate-500 dark:text-slate-400">
                        {activeCategory.hours} jam · {activeCategory.count}x
                      </span>
                    </>
                  ) : (
                    <>
                      <span className="font-mono-tabular text-2xl font-bold text-slate-900 dark:text-white">
                        {filteredAgendas.length}
                      </span>
                      <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400">Total Agenda</span>
                      <span className="font-mono-tabular text-[10px] font-semibold text-pintu-ink dark:text-pintu-accent-dark">
                        {totalAgendaHours} jam
                      </span>
                    </>
                  )}
                </div>
              </div>

              {/* Interactive Legend List */}
              <div className="w-full min-w-0 flex-1 space-y-1.5">
                {categoryDist.map((cat) => {
                  const isActive = selectedCatId === cat.kategoriId;
                  return (
                    <button
                      key={cat.kategoriId}
                      type="button"
                      onClick={() =>
                        setSelectedCatId((prev) => (prev === cat.kategoriId ? null : cat.kategoriId))
                      }
                      className={`flex min-h-[42px] w-full items-center justify-between gap-2 rounded-lg border px-3 py-2 text-left text-xs transition sm:min-h-0 ${
                        isActive
                          ? 'border-pintu-primary bg-[#F8FAFC] dark:border-pintu-accent dark:bg-[#091830]'
                          : 'border-transparent hover:bg-[#F8FAFC] dark:hover:bg-[#091830]'
                      }`}
                    >
                      <span className="flex min-w-0 items-center gap-2">
                        <span
                          className="h-3 w-3 shrink-0 rounded-sm"
                          style={{ backgroundColor: cat.kodeWarna || '#0F4C81' }}
                        />
                        <span className="truncate font-medium text-slate-800 dark:text-slate-200">
                          {cat.namaKategori}
                        </span>
                      </span>
                      <span className="font-mono-tabular shrink-0 text-[11px] font-semibold text-slate-700 dark:text-slate-300">
                        {cat.count} ({cat.pct}%)
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </div>

        {/* Column Bar Infographic: Ritme Beban Harian & Rasio Format Pertemuan */}
        <div className="min-w-0 rounded-xl border border-[#E5EAF1] bg-white p-4 sm:p-5 dark:border-[#1E3557] dark:bg-[#0C1E3A]">
          <div className="mb-4 flex items-start justify-between gap-2">
            <div>
              <h2 className="flex items-center gap-2 font-display text-base font-semibold text-slate-900 dark:text-white">
                <CalendarDays className="h-4 w-4 shrink-0 text-pintu-ink dark:text-pintu-accent-dark" />
                Ritme Beban Waktu per Hari
              </h2>
              <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                {activeWeekday
                  ? `${activeWeekday.full}: ${activeWeekday.hours} jam (${activeWeekday.count} kegiatan)`
                  : 'Distribusi jam kegiatan sepanjang hari kerja'}
              </p>
            </div>
            {weekdayLoad.peakDay && weekdayLoad.peakDay.count > 0 && (
              <span className="font-mono-tabular shrink-0 text-[11px] font-semibold text-pintu-ink dark:text-pintu-accent-dark">
                Tersibuk: {weekdayLoad.peakDay.full}
              </span>
            )}
          </div>

          {/* Interactive 7-Day Vertical Column Chart */}
          <div className="rounded-xl border border-[#E5EAF1] bg-[#F8FAFC] p-3.5 dark:border-[#1E3557] dark:bg-[#091830]">
            <div className="grid h-40 grid-cols-7 items-end gap-1.5 sm:gap-2.5">
              {weekdayLoad.items.map((w) => {
                const heightPct = w.hours > 0 ? Math.max(10, Math.round((w.hours / weekdayLoad.maxHours) * 100)) : 4;
                const isPeak = weekdayLoad.peakDay?.dayIndex === w.dayIndex && w.hours > 0;
                const isSelected = selectedWeekday === w.dayIndex;
                return (
                  <button
                    key={w.dayIndex}
                    type="button"
                    onClick={() =>
                      setSelectedWeekday((prev) => (prev === w.dayIndex ? null : w.dayIndex))
                    }
                    className="group flex h-full flex-col items-center justify-end gap-1.5 focus:outline-none"
                  >
                    <span className="font-mono-tabular text-[10px] font-semibold text-slate-600 dark:text-slate-300">
                      {w.hours > 0 ? `${w.hours}j` : '0'}
                    </span>
                    <div className="flex w-full flex-1 items-end justify-center">
                      <div
                        className={`w-full max-w-[32px] rounded-t-md transition-all duration-200 ${
                          w.hours === 0
                            ? 'bg-slate-200 dark:bg-slate-800'
                            : isSelected || isPeak
                              ? 'bg-pintu-accent'
                              : 'bg-pintu-primary group-hover:bg-pintu-secondary dark:bg-blue-500'
                        }`}
                        style={{ height: `${heightPct}%` }}
                      />
                    </div>
                    <span
                      className={`text-[11px] font-semibold ${
                        isSelected || isPeak
                          ? 'text-pintu-ink dark:text-pintu-accent-dark'
                          : 'text-slate-500 dark:text-slate-400'
                      }`}
                    >
                      {w.short}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Stacked Bar: Proporsi Virtual vs Tatap Muka */}
          <div className="mt-4 space-y-2 border-t border-[#E5EAF1] pt-3.5 dark:border-[#1E3557]">
            <div className="flex items-center justify-between text-xs">
              <span className="flex items-center gap-1.5 font-medium text-slate-700 dark:text-slate-200">
                <Monitor className="h-3.5 w-3.5 text-blue-600 dark:text-blue-400" />
                Rasio Format Pertemuan
              </span>
              <span className="font-mono-tabular text-[11px] text-slate-500 dark:text-slate-400">
                Tatap Muka {meetingModeStats.onsitePct}% · Virtual {meetingModeStats.virtualPct}%
              </span>
            </div>
            <div className="flex h-3 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
              {meetingModeStats.onsitePct > 0 && (
                <div
                  className="h-full bg-pintu-primary transition-all dark:bg-blue-500"
                  style={{ width: `${meetingModeStats.onsitePct}%` }}
                />
              )}
              {meetingModeStats.virtualPct > 0 && (
                <div
                  className="h-full bg-pintu-accent transition-all"
                  style={{ width: `${meetingModeStats.virtualPct}%` }}
                />
              )}
            </div>
            <div className="flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400">
              <span className="font-mono-tabular">
                Tatap Muka: <strong className="text-slate-800 dark:text-slate-200">{meetingModeStats.onsiteCount}</strong> kegiatan
              </span>
              <span className="font-mono-tabular">
                Virtual / Daring: <strong className="text-slate-800 dark:text-slate-200">{meetingModeStats.virtualCount}</strong> kegiatan
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* Infographic Row 2: Ranked Beban Waktu Pimpinan Tingkat 1 & 2 */}
      <div className="min-w-0 rounded-xl border border-[#E5EAF1] bg-white p-4 sm:p-5 dark:border-[#1E3557] dark:bg-[#0C1E3A]">
        <div className="mb-4 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="flex items-center gap-2 font-display text-base font-semibold text-slate-900 dark:text-white">
              <BarChart3 className="h-4 w-4 shrink-0 text-pintu-ink dark:text-pintu-accent-dark" />
              Peringkat Beban Waktu Agenda Pimpinan Tingkat 1 &amp; 2
            </h2>
            <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
              Perbandingan durasi agenda dan porsi beban antar pimpinan unit kerja
            </p>
          </div>
          <div className="flex items-center gap-4 text-[11px] text-slate-600 dark:text-slate-300">
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-sm bg-pintu-accent" />
              Pimpinan Tk. 1
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-sm bg-pintu-primary dark:bg-blue-500" />
              Pimpinan Tk. 2
            </span>
          </div>
        </div>

        {leaderLoad.list.length === 0 ? (
          <p className="py-8 text-center text-xs text-slate-500 dark:text-slate-400">
            Belum ada data pimpinan atau unit kerja.
          </p>
        ) : (
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
            {leaderLoad.list.map((item, idx) => {
              const barPct = item.hours > 0 ? Math.max(4, Math.round((item.hours / leaderLoad.maxHours) * 100)) : 0;
              const sharePct = filteredAgendas.length > 0 ? Math.round((item.hours / leaderLoad.totalHours) * 100) : 0;
              return (
                <div
                  key={`${item.kode}-${idx}`}
                  className="min-w-0 rounded-xl border border-[#E5EAF1] bg-[#F8FAFC] p-3.5 dark:border-[#1E3557] dark:bg-[#091830]"
                >
                  <div className="flex items-start justify-between gap-2.5">
                    <div className="flex min-w-0 flex-1 items-start gap-2.5">
                      <span className="font-mono-tabular flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-[#E5EAF1] bg-white text-xs font-bold text-slate-700 dark:border-[#1E3557] dark:bg-[#0C1E3A] dark:text-slate-200">
                        {idx + 1}
                      </span>
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-xs font-semibold text-slate-900 dark:text-white">{item.nama}</p>
                        <p className="text-[11px] text-slate-500 dark:text-slate-400">
                          {item.kode} · {item.tingkat === 1 ? 'Pimpinan Tingkat 1' : 'Pimpinan Tingkat 2'}
                        </p>
                      </div>
                    </div>
                    <div className="shrink-0 text-right">
                      <p className="font-mono-tabular text-sm font-bold text-pintu-ink dark:text-pintu-accent-dark">
                        {item.hours.toFixed(1)} jam
                      </p>
                      <p className="font-mono-tabular text-[11px] text-slate-500 dark:text-slate-400">
                        {item.count} agenda · {sharePct}%
                      </p>
                    </div>
                  </div>
                  <div className="mt-2.5 h-2.5 w-full overflow-hidden rounded-full bg-slate-200/80 dark:bg-slate-800">
                    <div
                      className={`h-full rounded-full transition-all duration-300 ${
                        item.tingkat === 1 ? 'bg-pintu-accent' : 'bg-pintu-primary dark:bg-blue-500'
                      }`}
                      style={{ width: `${barPct}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Infographic Row 3: Pemanfaatan Armada Kendaraan & Peralatan */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">
        {/* Armada Kendaraan (2/3 width on desktop, Card Infographics on Mobile PWA) */}
        <div className="min-w-0 rounded-xl border border-[#E5EAF1] bg-white p-4 sm:p-5 lg:col-span-2 dark:border-[#1E3557] dark:bg-[#0C1E3A]">
          <div className="mb-4 flex items-center justify-between gap-2">
            <div>
              <h2 className="flex items-center gap-2 font-display text-base font-semibold text-slate-900 dark:text-white">
                <Route className="h-4 w-4 shrink-0 text-pintu-ink dark:text-pintu-accent-dark" />
                Pemanfaatan Kendaraan Dinas
              </h2>
              <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                Frekuensi pemakaian, estimasi/riwayat jarak tempuh, dan konsumsi BBM tercatat
              </p>
            </div>
          </div>

          {/* Mobile PWA Infographic Cards */}
          <div className="space-y-2.5 md:hidden">
            {vehicleUsage.rows.length === 0 ? (
              <p className="rounded-xl border border-[#E5EAF1] bg-[#F8FAFC] py-8 text-center text-xs text-slate-500 dark:border-[#1E3557] dark:bg-[#091830] dark:text-slate-400">
                Belum ada data armada kendaraan dinas.
              </p>
            ) : (
              vehicleUsage.rows.map((row) => {
                const utilPct = row.frekuensi > 0 ? Math.max(8, Math.round((row.frekuensi / vehicleUsage.maxFreq) * 100)) : 0;
                return (
                  <div
                    key={row.kendaraanId}
                    className="min-w-0 rounded-xl border border-[#E5EAF1] bg-[#F8FAFC] p-3.5 dark:border-[#1E3557] dark:bg-[#091830]"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="truncate text-sm font-semibold text-slate-900 dark:text-white">{row.merkJenis}</p>
                        <p className="font-mono-tabular text-[11px] text-slate-500 dark:text-slate-400">{row.nopol}</p>
                      </div>
                      <span className="font-mono-tabular shrink-0 text-xs font-bold text-pintu-ink dark:text-pintu-accent-dark">
                        {row.frekuensi}x pakai
                      </span>
                    </div>
                    <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800">
                      <div
                        className="h-full rounded-full bg-pintu-primary dark:bg-blue-500"
                        style={{ width: `${utilPct}%` }}
                      />
                    </div>
                    <div className="mt-2.5 grid grid-cols-3 gap-2 rounded-lg border border-[#E5EAF1] bg-white p-2 text-xs dark:border-[#1E3557] dark:bg-[#0C1E3A]">
                      <div>
                        <p className="text-[10px] text-slate-500 dark:text-slate-400">Frekuensi</p>
                        <p className="font-mono-tabular font-semibold text-slate-900 dark:text-white">{row.frekuensi}x</p>
                      </div>
                      <div>
                        <p className="text-[10px] text-slate-500 dark:text-slate-400">Jarak</p>
                        <p className="font-mono-tabular font-semibold text-slate-900 dark:text-white">
                          {row.jarakKm.toLocaleString('id-ID')} km
                        </p>
                      </div>
                      <div>
                        <p className="text-[10px] text-slate-500 dark:text-slate-400">BBM</p>
                        <p className="font-mono-tabular font-semibold text-slate-900 dark:text-white">{row.bbmLiter} L</p>
                      </div>
                    </div>
                  </div>
                );
              })
            )}
          </div>

          {/* Desktop Table with Utilization Bar */}
          <div className="hidden min-w-0 overflow-x-auto md:block">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-[#E5EAF1] text-slate-500 dark:border-[#1E3557] dark:text-slate-400">
                  <th className="py-2.5 pr-4 font-medium">Nopol</th>
                  <th className="py-2.5 pr-4 font-medium">Kendaraan</th>
                  <th className="py-2.5 pr-4 font-medium">Grafik Utilitas</th>
                  <th className="py-2.5 pr-4 text-right font-medium">Frekuensi</th>
                  <th className="py-2.5 pr-4 text-right font-medium">Total Jarak</th>
                  <th className="py-2.5 text-right font-medium">BBM</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E5EAF1] dark:divide-[#1E3557]">
                {vehicleUsage.rows.map((row) => {
                  const utilPct = row.frekuensi > 0 ? Math.max(8, Math.round((row.frekuensi / vehicleUsage.maxFreq) * 100)) : 0;
                  return (
                    <tr key={row.kendaraanId}>
                      <td className="font-mono-tabular py-3 pr-4 font-semibold text-slate-900 dark:text-white">
                        {row.nopol}
                      </td>
                      <td className="py-3 pr-4 font-medium text-slate-900 dark:text-white">{row.merkJenis}</td>
                      <td className="w-36 py-3 pr-4">
                        <div className="h-2 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                          <div
                            className="h-full rounded-full bg-pintu-primary dark:bg-blue-500"
                            style={{ width: `${utilPct}%` }}
                          />
                        </div>
                      </td>
                      <td className="font-mono-tabular py-3 pr-4 text-right font-semibold text-slate-800 dark:text-slate-200">
                        {row.frekuensi}x
                      </td>
                      <td className="font-mono-tabular py-3 pr-4 text-right text-slate-700 dark:text-slate-200">
                        {row.jarakKm.toLocaleString('id-ID')} km
                      </td>
                      <td className="font-mono-tabular py-3 text-right text-slate-700 dark:text-slate-200">
                        {row.bbmLiter} L
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>

        {/* Utilitas Peralatan Kantor Infographic (Top 5 Paling Sering Dipakai/Dipinjam) */}
        <div className="min-w-0 rounded-xl border border-[#E5EAF1] bg-white p-4 sm:p-5 dark:border-[#1E3557] dark:bg-[#0C1E3A]">
          <div className="mb-4 flex items-start justify-between gap-2">
            <div className="min-w-0">
              <h2 className="flex items-center gap-2 font-display text-base font-semibold text-slate-900 dark:text-white">
                <Laptop className="h-4 w-4 shrink-0 text-pintu-ink dark:text-pintu-accent-dark" />
                Utilitas Peralatan
              </h2>
              <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                5 jenis peralatan yang paling sering dipakai/dipinjam
              </p>
            </div>
            {equipmentUsage.rows.length > 0 && (
              <span className="font-mono-tabular shrink-0 text-[11px] font-medium text-slate-500 dark:text-slate-400">
                Top {equipmentUsage.rows.length} / {equipmentUsage.totalUnits} unit
              </span>
            )}
          </div>

          {equipmentUsage.totalUnits === 0 ? (
            <p className="py-8 text-center text-xs text-slate-500 dark:text-slate-400">
              Belum ada data peralatan elektronik.
            </p>
          ) : equipmentUsage.rows.length === 0 ? (
            <div className="rounded-xl border border-dashed border-[#E5EAF1] bg-[#F8FAFC] px-4 py-8 text-center text-xs text-slate-500 dark:border-[#1E3557] dark:bg-[#091830] dark:text-slate-400">
              Belum ada peminjaman peralatan pada periode ini.
            </div>
          ) : (
            <div className="space-y-3.5">
              {equipmentUsage.rows.map((eq, idx) => {
                const pct = Math.max(8, Math.round((eq.frekuensi / equipmentUsage.maxFreq) * 100));
                return (
                  <div key={eq.alatId} className="space-y-1.5 text-xs">
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex min-w-0 items-start gap-2.5">
                        <span className="font-mono-tabular mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-md bg-[#F3F5F9] text-[11px] font-bold text-slate-700 dark:bg-[#091830] dark:text-slate-200">
                          {idx + 1}
                        </span>
                        <div className="min-w-0">
                          <p className="truncate font-medium text-slate-800 dark:text-slate-200">{eq.namaAlat}</p>
                          <p className="text-[11px] text-slate-500 dark:text-slate-400">
                            {eq.kategori} · {eq.kode}
                          </p>
                        </div>
                      </div>
                      <span className="font-mono-tabular shrink-0 font-semibold text-pintu-ink dark:text-pintu-accent-dark">
                        {eq.frekuensi}x
                      </span>
                    </div>
                    <div className="h-2 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                      <div
                        className="h-full rounded-full bg-pintu-accent transition-all duration-300"
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

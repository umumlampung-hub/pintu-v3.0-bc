import React, { useMemo, useState } from 'react';
import { BarChart3, Car, Clock, Laptop } from 'lucide-react';
import { usePintu } from '../context/PintuContext';
import { addDaysIso, durationHours, getTodayWib } from '../utils/formatters';

type PeriodKey = 'mingguan' | 'bulanan' | '6bulan' | '1tahun' | 'semua';

export const AnalitikView: React.FC = () => {
  const { snapshot } = usePintu();
  const today = getTodayWib();
  const [period, setPeriod] = useState<PeriodKey>('bulanan');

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
    const list = Object.values(map).sort((a, b) => b.hours - a.hours);
    const maxHours = Math.max(1, ...list.map((x) => x.hours));
    return { list, maxHours };
  }, [snapshot.unitKerja, filteredAgendas]);

  // Distribusi kategori
  const categoryDist = useMemo(() => {
    const total = filteredAgendas.length || 1;
    return snapshot.kategoriKegiatan.map((k) => {
      const count = filteredAgendas.filter((a) => a.kategoriId === k.kategoriId).length;
      const pct = Math.round((count / total) * 100);
      return { ...k, count, pct };
    });
  }, [snapshot.kategoriKegiatan, filteredAgendas]);

  // Pemanfaatan kendaraan dinas
  const vehicleUsageTable = useMemo(() => {
    return snapshot.kendaraan.map((veh) => {
      const loans = filteredLoans.filter((l) => l.jenisAset === 'Kendaraan' && l.asetId === veh.kendaraanId);
      const km = loans.reduce((sum, l) => {
        if (l.kmAkhir && l.kmAwal && l.kmAkhir > l.kmAwal) return sum + (l.kmAkhir - l.kmAwal);
        return sum + 35; // estimasi standar perjalanan dinas jika KM belum ditutup
      }, 0);
      const bbm = loans.reduce((sum, l) => sum + (l.bbmLiter || 0), 0);
      return {
        ...veh,
        frekuensi: loans.length,
        jarakKm: km,
        bbmLiter: Number(bbm.toFixed(1)),
      };
    });
  }, [snapshot.kendaraan, filteredLoans]);

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 rounded-xl border border-[#E5EAF1] bg-white p-5 md:flex-row md:items-center md:justify-between dark:border-[#1E3557] dark:bg-[#0C1E3A]">
        <div className="min-w-0 flex-1">
          <h1 className="font-display text-xl font-bold text-slate-900 dark:text-white">
            Analitik Beban Waktu Kegiatan & Pemanfaatan Aset
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Analisis jam agenda pimpinan, kategori kegiatan, serta frekuensi dan jarak tempuh kendaraan dinas
          </p>
        </div>
        <div className="flex shrink-0 flex-wrap gap-1 rounded-lg bg-[#F3F5F9] p-1 sm:flex-nowrap dark:bg-[#091830]">
          {[
            { id: 'mingguan' as PeriodKey, label: 'Mingguan' },
            { id: 'bulanan' as PeriodKey, label: 'Bulanan' },
            { id: '6bulan' as PeriodKey, label: '6 Bulan' },
            { id: '1tahun' as PeriodKey, label: '1 Tahun' },
            { id: 'semua' as PeriodKey, label: 'Semua' },
          ].map((p) => (
            <button
              key={p.id}
              type="button"
              onClick={() => setPeriod(p.id)}
              className={`shrink-0 rounded-md px-3 py-1.5 text-xs font-medium whitespace-nowrap transition ${
                period === p.id
                  ? 'bg-pintu-primary text-pintu-on-primary'
                  : 'text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white'
              }`}
            >
              {p.label}
            </button>
          ))}
        </div>
      </div>

      {/* 3 KPI Cards */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <div className="rounded-xl border border-[#E5EAF1] bg-white p-5 dark:border-[#1E3557] dark:bg-[#0C1E3A]">
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
            <span>Total Jam Agenda</span>
            <Clock className="h-4 w-4 text-pintu-ink dark:text-pintu-accent-dark" />
          </div>
          <p className="font-mono-tabular mt-2 text-3xl font-bold text-slate-900 dark:text-white">
            {totalAgendaHours} <span className="text-sm font-normal">jam</span>
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">{filteredAgendas.length} kegiatan terjadwal/selesai</p>
        </div>

        <div className="rounded-xl border border-[#E5EAF1] bg-white p-5 dark:border-[#1E3557] dark:bg-[#0C1E3A]">
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
            <span>Peminjaman Kendaraan</span>
            <Car className="h-4 w-4 text-pintu-ink dark:text-pintu-accent-dark" />
          </div>
          <p className="font-mono-tabular mt-2 text-3xl font-bold text-slate-900 dark:text-white">{carLoanCount}</p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">Perjalanan dinas pada periode terpilih</p>
        </div>

        <div className="rounded-xl border border-[#E5EAF1] bg-white p-5 dark:border-[#1E3557] dark:bg-[#0C1E3A]">
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
            <span>Peminjaman Peralatan</span>
            <Laptop className="h-4 w-4 text-pintu-ink dark:text-pintu-accent-dark" />
          </div>
          <p className="font-mono-tabular mt-2 text-3xl font-bold text-slate-900 dark:text-white">{eqLoanCount}</p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">Laptop, kamera, proyektor & audio</p>
        </div>
      </div>

      {/* Beban Waktu Pimpinan & Distribusi Kategori */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <div className="rounded-xl border border-[#E5EAF1] bg-white p-5 dark:border-[#1E3557] dark:bg-[#0C1E3A]">
          <h2 className="mb-4 flex items-center gap-2 font-display text-base font-semibold text-slate-900 dark:text-white">
            <BarChart3 className="h-4 w-4 text-pintu-ink dark:text-pintu-accent-dark" />
            Beban Waktu Agenda Pimpinan Tingkat 1 & 2
          </h2>
          <div className="space-y-3.5">
            {leaderLoad.list.map((item) => (
              <div key={item.kode} className="space-y-1 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <span className="truncate font-medium text-slate-800 dark:text-slate-200">
                    [{item.kode}] {item.nama}
                  </span>
                  <span className="font-mono-tabular shrink-0 font-semibold text-pintu-ink dark:text-pintu-accent-dark">
                    {item.hours.toFixed(1)} jam ({item.count} agenda)
                  </span>
                </div>
                <div className="h-2.5 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                  <div
                    className={`h-full rounded-full ${item.tingkat === 1 ? 'bg-pintu-accent' : 'bg-pintu-primary dark:bg-blue-500'}`}
                    style={{ width: `${Math.round((item.hours / leaderLoad.maxHours) * 100)}%` }}
                  />
                </div>
              </div>
            ))}
          </div>
        </div>

        <div className="rounded-xl border border-[#E5EAF1] bg-white p-5 dark:border-[#1E3557] dark:bg-[#0C1E3A]">
          <h2 className="mb-4 font-display text-base font-semibold text-slate-900 dark:text-white">
            Distribusi Agenda Berdasarkan Kategori
          </h2>
          <div className="space-y-3">
            {categoryDist.map((cat) => (
              <div key={cat.kategoriId} className="space-y-1 text-xs">
                <div className="flex items-center justify-between">
                  <span className="flex items-center gap-2 font-medium text-slate-800 dark:text-slate-200">
                    <span className="inline-block h-2.5 w-2.5 rounded-sm" style={{ backgroundColor: cat.kodeWarna }} />
                    {cat.namaKategori}
                  </span>
                  <span className="font-mono-tabular text-slate-600 dark:text-slate-300">
                    {cat.count} kegiatan ({cat.pct}%)
                  </span>
                </div>
                <div className="h-2 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                  <div
                    className="h-full rounded-full"
                    style={{ width: `${cat.pct}%`, backgroundColor: cat.kodeWarna }}
                  />
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Tabel Pemanfaatan Kendaraan Dinas */}
      <div className="rounded-xl border border-[#E5EAF1] bg-white p-5 dark:border-[#1E3557] dark:bg-[#0C1E3A]">
        <h2 className="mb-4 font-display text-base font-semibold text-slate-900 dark:text-white">
          Pemanfaatan Kendaraan Dinas (Frekuensi & Jarak Tempuh)
        </h2>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-[#E5EAF1] text-slate-500 dark:border-[#1E3557] dark:text-slate-400">
                <th className="py-2.5 pr-4 font-medium">Kode / Nopol</th>
                <th className="py-2.5 pr-4 font-medium">Kendaraan</th>
                <th className="py-2.5 pr-4 text-right font-medium">Frekuensi Pakai</th>
                <th className="py-2.5 pr-4 text-right font-medium">Total Jarak (KM)</th>
                <th className="py-2.5 text-right font-medium">BBM Tercatat (Liter)</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E5EAF1] dark:divide-[#1E3557]">
              {vehicleUsageTable.map((row) => (
                <tr key={row.kendaraanId}>
                  <td className="font-mono-tabular py-3 pr-4 font-semibold text-slate-900 dark:text-white">{row.nopol}</td>
                  <td className="py-3 pr-4 font-medium text-slate-900 dark:text-white">{row.merkJenis}</td>
                  <td className="font-mono-tabular py-3 pr-4 text-right text-slate-700 dark:text-slate-200">{row.frekuensi}x</td>
                  <td className="font-mono-tabular py-3 pr-4 text-right text-slate-700 dark:text-slate-200">{row.jarakKm.toLocaleString('id-ID')} km</td>
                  <td className="font-mono-tabular py-3 text-right text-slate-700 dark:text-slate-200">{row.bbmLiter} L</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};

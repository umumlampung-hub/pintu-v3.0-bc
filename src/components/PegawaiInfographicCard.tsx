import React, { useMemo, useState } from 'react';
import {
  Award,
  Briefcase,
  GraduationCap,
  Upload,
  Users,
} from 'lucide-react';
import type { PegawaiRecord, UnitKerja } from '../types/pintu';
import { computePegawaiDemographics } from '../utils/pegawaiStats';

interface PegawaiInfographicCardProps {
  records: PegawaiRecord[];
  unitKerjaList: UnitKerja[];
  canManagePegawai?: boolean;
  onNavigateToUpload?: () => void;
  compact?: boolean;
}

const ESELON_BAR_CLASSES: Record<string, string> = {
  II: 'bg-pintu-primary dark:bg-pintu-accent',
  III: 'bg-indigo-600 dark:bg-indigo-400',
  IV: 'bg-sky-600 dark:bg-sky-400',
  JF: 'bg-emerald-600 dark:bg-emerald-400',
  Pelaksana: 'bg-slate-500 dark:bg-slate-400',
};

const PENDIDIKAN_BAR_CLASSES: Record<string, string> = {
  SMA: 'bg-slate-500 dark:bg-slate-400',
  'D-I': 'bg-cyan-600 dark:bg-cyan-400',
  'D-III': 'bg-teal-600 dark:bg-teal-400',
  'D-IV/S1': 'bg-sky-600 dark:bg-sky-400',
  S2: 'bg-pintu-primary dark:bg-pintu-accent',
  S3: 'bg-emerald-600 dark:bg-emerald-400',
};

const PANGKAT_META: Record<string, { sublabel: string; barClass: string }> = {
  'Gol II': {
    sublabel: 'Pengatur (II/a–II/d)',
    barClass: 'bg-teal-600 dark:bg-teal-400',
  },
  'Gol III': {
    sublabel: 'Penata (III/a–III/d)',
    barClass: 'bg-sky-600 dark:bg-sky-400',
  },
  'Gol IV': {
    sublabel: 'Pembina (IV/a–IV/e)',
    barClass: 'bg-pintu-primary dark:bg-pintu-accent',
  },
};

export const PegawaiInfographicCard: React.FC<PegawaiInfographicCardProps> = ({
  records,
  unitKerjaList,
  canManagePegawai = false,
  onNavigateToUpload,
  compact = false,
}) => {
  const [selectedUnit, setSelectedUnit] = useState<string>('ALL');

  const unitOptions = useMemo(() => {
    const map = new Map<string, string>();
    for (const u of unitKerjaList) {
      map.set(u.unitId, u.namaUnit);
    }
    const used = new Map<string, string>();
    for (const r of records) {
      const key = r.unitId || r.unitKerja;
      if (!key) continue;
      const label = (r.unitId && map.get(r.unitId)) || r.unitKerja || key;
      if (!used.has(key)) used.set(key, label);
    }
    return Array.from(used.entries()).map(([id, label]) => ({ id, label }));
  }, [records, unitKerjaList]);

  const filteredRecords = useMemo(() => {
    if (selectedUnit === 'ALL') return records;
    return records.filter((r) => (r.unitId || r.unitKerja) === selectedUnit);
  }, [records, selectedUnit]);

  const demographics = useMemo(
    () => computePegawaiDemographics(filteredRecords),
    [filteredRecords],
  );

  const priaBucket = demographics.gender[0];
  const wanitaBucket = demographics.gender[1];

  const maxEselonCount = useMemo(
    () => Math.max(1, ...demographics.eselon.map((b) => b.count)),
    [demographics.eselon],
  );
  const maxPendidikanCount = useMemo(
    () => Math.max(1, ...demographics.pendidikan.map((b) => b.count)),
    [demographics.pendidikan],
  );
  const maxPangkatCount = useMemo(
    () => Math.max(1, ...demographics.pangkat.map((b) => b.count)),
    [demographics.pangkat],
  );

  // SVG Donut Geometry untuk Jenis Kelamin
  const donutGeom = useMemo(() => {
    const size = compact ? 104 : 116;
    const strokeWidth = 14;
    const radius = (size - strokeWidth) / 2;
    const circumference = 2 * Math.PI * radius;
    const classified = demographics.genderClassifiedTotal;
    const priaRatio = classified > 0 ? priaBucket.count / classified : 0;
    const wanitaRatio = classified > 0 ? wanitaBucket.count / classified : 0;
    const priaLen = circumference * priaRatio;
    const wanitaLen = circumference * wanitaRatio;

    return {
      size,
      strokeWidth,
      radius,
      circumference,
      priaLen,
      wanitaLen,
    };
  }, [compact, demographics.genderClassifiedTotal, priaBucket.count, wanitaBucket.count]);

  return (
    <section
      aria-label="Infografis Data Pegawai Kanwil"
      className="rounded-xl border border-[#E5EAF1] bg-white p-4 sm:p-5 dark:border-[#1E3557] dark:bg-[#0C1E3A]"
    >
      {/* Header */}
      <div className="flex flex-col gap-3 border-b border-[#E5EAF1] pb-4 lg:flex-row lg:items-center lg:justify-between dark:border-[#1E3557]">
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <Users className="h-4 w-4 shrink-0 text-pintu-ink dark:text-pintu-accent-dark" />
            <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
              Infografis Profil Pegawai
            </h2>
          </div>
          <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
            Sumber: Manajemen Kehadiran · Unggah Data Pegawai ·{' '}
            <span className="font-mono-tabular font-semibold text-slate-700 dark:text-slate-200">
              {demographics.total} pegawai
            </span>
            {selectedUnit !== 'ALL' ? ` dari total ${records.length}` : ''}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {records.length > 0 && unitOptions.length > 1 && (
            <select
              aria-label="Filter unit kerja infografis pegawai"
              value={selectedUnit}
              onChange={(e) => setSelectedUnit(e.target.value)}
              className="min-h-[36px] w-full max-w-full truncate rounded-lg border border-[#E5EAF1] bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 sm:w-auto sm:max-w-[240px] dark:border-[#1E3557] dark:bg-[#091830] dark:text-slate-200"
            >
              <option value="ALL">Semua Unit Kerja ({records.length})</option>
              {unitOptions.map((u) => (
                <option key={u.id} value={u.id}>
                  {u.label}
                </option>
              ))}
            </select>
          )}
          {canManagePegawai && onNavigateToUpload && (
            <button
              type="button"
              onClick={onNavigateToUpload}
              className="inline-flex min-h-[36px] shrink-0 items-center gap-1.5 rounded-lg border border-[#E5EAF1] bg-[#FAFBFD] px-3 py-1.5 text-xs font-semibold whitespace-nowrap text-slate-700 transition hover:bg-slate-100 dark:border-[#1E3557] dark:bg-[#091830] dark:text-slate-200 dark:hover:bg-[#13294B]"
            >
              <Upload className="h-3.5 w-3.5 text-pintu-ink dark:text-pintu-accent-dark" />
              Kelola Data Pegawai
            </button>
          )}
        </div>
      </div>

      {/* Empty State */}
      {records.length === 0 ? (
        <div className="mt-4 flex flex-col items-center justify-center rounded-xl border border-dashed border-[#DFE4EC] bg-[#FAFBFD] px-4 py-8 text-center dark:border-[#1E3557] dark:bg-[#091830]">
          <Users className="h-7 w-7 text-slate-400 dark:text-slate-500" />
          <p className="mt-2.5 text-sm font-semibold text-slate-800 dark:text-slate-100">
            Belum ada data pegawai terunggah
          </p>
          <p className="mt-1 max-w-md text-xs leading-relaxed text-slate-500 dark:text-slate-400">
            Infografis jenis kelamin, eselon, pendidikan, dan pangkat otomatis tersaji setelah data pegawai diunggah melalui submenu{' '}
            <strong className="font-semibold text-slate-700 dark:text-slate-200">
              Unggah Data Pegawai
            </strong>{' '}
            pada menu Manajemen Kehadiran.
          </p>
          {canManagePegawai && onNavigateToUpload && (
            <button
              type="button"
              onClick={onNavigateToUpload}
              className="mt-4 inline-flex min-h-[40px] items-center gap-2 rounded-lg bg-pintu-primary px-4 py-2 text-xs font-semibold text-pintu-on-primary transition hover:bg-pintu-secondary"
            >
              <Upload className="h-3.5 w-3.5 text-pintu-accent" />
              Buka Unggah Data Pegawai
            </button>
          )}
        </div>
      ) : (
        <div className="mt-4 space-y-4">
          {/* Top Executive Insight Strip */}
          <div className="grid grid-cols-1 divide-y divide-[#E5EAF1] rounded-xl border border-[#E5EAF1] bg-[#F8FAFC] md:grid-cols-3 md:divide-x md:divide-y-0 dark:divide-[#1E3557] dark:border-[#1E3557] dark:bg-[#091830]">
            <div className="p-3.5 sm:p-4">
              <p className="text-[11px] font-semibold tracking-wide text-slate-500 uppercase dark:text-slate-400">
                Total SDM Terdata
              </p>
              <div className="mt-1 flex items-baseline gap-2">
                <span className="font-mono-tabular text-2xl font-bold text-slate-900 dark:text-white">
                  {demographics.total}
                </span>
                <span className="text-xs text-slate-500 dark:text-slate-400">pegawai</span>
              </div>
              <p className="mt-1 text-[11px] text-slate-600 dark:text-slate-300">
                <span className="font-mono-tabular font-semibold">
                  {demographics.insights.strukturalCount}
                </span>{' '}
                Struktural ({demographics.insights.strukturalPct}%) ·{' '}
                <span className="font-mono-tabular font-semibold">
                  {Math.max(0, demographics.total - demographics.insights.strukturalCount)}
                </span>{' '}
                JF &amp; Pelaksana
              </p>
            </div>

            <div className="p-3.5 sm:p-4">
              <p className="text-[11px] font-semibold tracking-wide text-slate-500 uppercase dark:text-slate-400">
                Proporsi Gender
              </p>
              <div className="mt-1 flex items-baseline justify-between gap-2">
                <span className="font-mono-tabular text-sm font-bold text-sky-700 dark:text-sky-300">
                  Pria {priaBucket.count} ({priaBucket.percent}%)
                </span>
                <span className="font-mono-tabular text-sm font-bold text-amber-700 dark:text-amber-300">
                  Wanita {wanitaBucket.count} ({wanitaBucket.percent}%)
                </span>
              </div>
              <div className="mt-2 flex h-2.5 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800">
                <div
                  className="bg-sky-600 transition-all duration-500 dark:bg-sky-400"
                  style={{ width: `${priaBucket.percent}%` }}
                  title={`Pria: ${priaBucket.count} (${priaBucket.percent}%)`}
                />
                <div
                  className="bg-amber-500 transition-all duration-500 dark:bg-amber-400"
                  style={{ width: `${wanitaBucket.percent}%` }}
                  title={`Wanita: ${wanitaBucket.count} (${wanitaBucket.percent}%)`}
                />
              </div>
            </div>

            <div className="p-3.5 sm:p-4">
              <p className="text-[11px] font-semibold tracking-wide text-slate-500 uppercase dark:text-slate-400">
                Sorotan Profil Utama
              </p>
              <div className="mt-1 space-y-1 text-xs text-slate-700 dark:text-slate-200">
                <p className="truncate">
                  Pendidikan dominan:{' '}
                  <strong className="font-mono-tabular text-slate-900 dark:text-white">
                    {demographics.insights.dominantPendidikan
                      ? `${demographics.insights.dominantPendidikan.label} (${demographics.insights.dominantPendidikan.percent}%)`
                      : '-'}
                  </strong>
                </p>
                <p className="truncate text-[11px] text-slate-600 dark:text-slate-300">
                  Pangkat terbanyak:{' '}
                  <strong className="font-mono-tabular text-slate-800 dark:text-slate-100">
                    {demographics.insights.dominantPangkat
                      ? `${demographics.insights.dominantPangkat.label} (${demographics.insights.dominantPangkat.percent}%)`
                      : '-'}
                  </strong>{' '}
                  · S1/D-IV ke atas:{' '}
                  <strong className="font-mono-tabular">
                    {demographics.insights.sarjanaPlusPct}%
                  </strong>
                </p>
              </div>
            </div>
          </div>

          {/* 4-Panel Demographic Breakdown Grid */}
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            {/* 1. Jenis Kelamin */}
            <div className="flex flex-col justify-between rounded-xl border border-[#E5EAF1] bg-[#FAFBFD] p-4 dark:border-[#1E3557] dark:bg-[#091830]">
              <div className="flex items-center justify-between gap-2">
                <h3 className="flex items-center gap-1.5 text-xs font-bold tracking-wide text-slate-800 uppercase dark:text-slate-100">
                  <Users className="h-3.5 w-3.5 text-sky-600 dark:text-sky-400" />
                  Jenis Kelamin
                </h3>
                <span className="font-mono-tabular text-[11px] text-slate-500 dark:text-slate-400">
                  Pria vs Wanita
                </span>
              </div>

              <div className="mt-3 flex flex-col items-center gap-4 sm:flex-row">
                <div
                  className="relative flex shrink-0 items-center justify-center"
                  style={{ width: donutGeom.size, height: donutGeom.size }}
                >
                  <svg
                    width={donutGeom.size}
                    height={donutGeom.size}
                    viewBox={`0 0 ${donutGeom.size} ${donutGeom.size}`}
                    className="-rotate-90"
                    role="img"
                    aria-label={`Komposisi jenis kelamin: Pria ${priaBucket.count}, Wanita ${wanitaBucket.count}`}
                  >
                    <circle
                      cx={donutGeom.size / 2}
                      cy={donutGeom.size / 2}
                      r={donutGeom.radius}
                      fill="none"
                      strokeWidth={donutGeom.strokeWidth}
                      className="stroke-slate-200 dark:stroke-slate-800"
                    />
                    {donutGeom.priaLen > 0 && (
                      <circle
                        cx={donutGeom.size / 2}
                        cy={donutGeom.size / 2}
                        r={donutGeom.radius}
                        fill="none"
                        strokeWidth={donutGeom.strokeWidth}
                        strokeDasharray={`${donutGeom.priaLen} ${donutGeom.circumference}`}
                        strokeDashoffset={0}
                        className="stroke-sky-600 transition-all duration-500 dark:stroke-sky-400"
                      />
                    )}
                    {donutGeom.wanitaLen > 0 && (
                      <circle
                        cx={donutGeom.size / 2}
                        cy={donutGeom.size / 2}
                        r={donutGeom.radius}
                        fill="none"
                        strokeWidth={donutGeom.strokeWidth}
                        strokeDasharray={`${donutGeom.wanitaLen} ${donutGeom.circumference}`}
                        strokeDashoffset={-donutGeom.priaLen}
                        className="stroke-amber-500 transition-all duration-500 dark:stroke-amber-400"
                      />
                    )}
                  </svg>
                  <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center">
                    <span className="font-mono-tabular text-base font-bold text-slate-900 dark:text-white">
                      {demographics.genderClassifiedTotal}
                    </span>
                    <span className="text-[10px] text-slate-500 dark:text-slate-400">terdata</span>
                  </div>
                </div>

                <div className="w-full min-w-0 flex-1 space-y-3">
                  {demographics.gender.map((item) => {
                    const isPria = item.key === 'Pria';
                    return (
                      <div key={item.key} className="space-y-1">
                        <div className="flex items-center justify-between text-xs">
                          <span className="inline-flex items-center gap-2 font-semibold text-slate-800 dark:text-slate-100">
                            <span
                              className={`h-2.5 w-2.5 rounded-full ${
                                isPria
                                  ? 'bg-sky-600 dark:bg-sky-400'
                                  : 'bg-amber-500 dark:bg-amber-400'
                              }`}
                            />
                            {item.label}
                          </span>
                          <span className="font-mono-tabular font-semibold text-slate-900 dark:text-white">
                            {item.count}{' '}
                            <span className="font-normal text-slate-500 dark:text-slate-400">
                              ({item.percent}%)
                            </span>
                          </span>
                        </div>
                        <div className="h-2 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800">
                          <div
                            className={`h-full rounded-full transition-all duration-500 ${
                              isPria
                                ? 'bg-sky-600 dark:bg-sky-400'
                                : 'bg-amber-500 dark:bg-amber-400'
                            }`}
                            style={{ width: `${item.percent}%` }}
                          />
                        </div>
                      </div>
                    );
                  })}
                  {demographics.genderUnclassified > 0 && (
                    <p className="text-[10px] text-slate-500 dark:text-slate-400">
                      {demographics.genderUnclassified} pegawai belum memiliki NIP 18 digit baku untuk deteksi otomatis.
                    </p>
                  )}
                </div>
              </div>
            </div>

            {/* 2. Eselon & Jabatan */}
            <div className="flex flex-col justify-between rounded-xl border border-[#E5EAF1] bg-[#FAFBFD] p-4 dark:border-[#1E3557] dark:bg-[#091830]">
              <div className="flex items-center justify-between gap-2">
                <h3 className="flex items-center gap-1.5 text-xs font-bold tracking-wide text-slate-800 uppercase dark:text-slate-100">
                  <Briefcase className="h-3.5 w-3.5 text-pintu-ink dark:text-pintu-accent-dark" />
                  Eselon &amp; Jabatan
                </h3>
                <span className="font-mono-tabular text-[11px] text-slate-500 dark:text-slate-400">
                  II · III · IV · JF · Pelaksana
                </span>
              </div>

              <div className="mt-3 space-y-2.5">
                {demographics.eselon.map((item) => {
                  const barWidth =
                    item.count > 0 ? Math.max(6, Math.round((item.count / maxEselonCount) * 100)) : 0;
                  return (
                    <div key={item.key} className="space-y-1">
                      <div className="flex items-center justify-between gap-2 text-xs">
                        <span className="font-medium text-slate-700 dark:text-slate-200">
                          {item.label}
                        </span>
                        <span className="font-mono-tabular font-semibold text-slate-900 dark:text-white">
                          {item.count}{' '}
                          <span className="font-normal text-slate-500 dark:text-slate-400">
                            ({item.percent}%)
                          </span>
                        </span>
                      </div>
                      <div className="h-2 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800">
                        <div
                          className={`h-full rounded-full transition-all duration-500 ${
                            ESELON_BAR_CLASSES[item.key] || 'bg-slate-500'
                          }`}
                          style={{ width: `${barWidth}%` }}
                        />
                      </div>
                    </div>
                  );
                })}
                {demographics.eselonUnclassified > 0 && (
                  <p className="pt-0.5 text-[10px] text-slate-500 dark:text-slate-400">
                    +{demographics.eselonUnclassified} kategori jabatan lainnya
                  </p>
                )}
              </div>
            </div>

            {/* 3. Jenjang Pendidikan */}
            <div className="flex flex-col justify-between rounded-xl border border-[#E5EAF1] bg-[#FAFBFD] p-4 dark:border-[#1E3557] dark:bg-[#091830]">
              <div className="flex items-center justify-between gap-2">
                <h3 className="flex items-center gap-1.5 text-xs font-bold tracking-wide text-slate-800 uppercase dark:text-slate-100">
                  <GraduationCap className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
                  Jenjang Pendidikan
                </h3>
                <span className="font-mono-tabular text-[11px] text-slate-500 dark:text-slate-400">
                  S1/D-IV+: {demographics.insights.sarjanaPlusCount} org
                </span>
              </div>

              <div className="mt-3 space-y-2">
                {demographics.pendidikan.map((item) => {
                  const barWidth =
                    item.count > 0
                      ? Math.max(6, Math.round((item.count / maxPendidikanCount) * 100))
                      : 0;
                  const isTop =
                    demographics.insights.dominantPendidikan?.key === item.key && item.count > 0;
                  return (
                    <div key={item.key} className="grid grid-cols-[64px_1fr_76px] items-center gap-2.5 text-xs">
                      <span
                        className={`truncate ${
                          isTop
                            ? 'font-bold text-slate-900 dark:text-white'
                            : 'font-medium text-slate-700 dark:text-slate-200'
                        }`}
                      >
                        {item.label}
                      </span>
                      <div className="h-2.5 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800">
                        <div
                          className={`h-full rounded-full transition-all duration-500 ${
                            PENDIDIKAN_BAR_CLASSES[item.key] || 'bg-sky-600'
                          }`}
                          style={{ width: `${barWidth}%` }}
                        />
                      </div>
                      <span className="font-mono-tabular text-right text-[11px] font-semibold text-slate-900 dark:text-white">
                        {item.count}{' '}
                        <span className="font-normal text-slate-500 dark:text-slate-400">
                          ({item.percent}%)
                        </span>
                      </span>
                    </div>
                  );
                })}
                {demographics.pendidikanUnclassified > 0 && (
                  <p className="pt-0.5 text-[10px] text-slate-500 dark:text-slate-400">
                    {demographics.pendidikanUnclassified} pegawai belum mencantumkan jenjang pendidikan standar.
                  </p>
                )}
              </div>
            </div>

            {/* 4. Pangkat / Golongan */}
            <div className="flex flex-col justify-between rounded-xl border border-[#E5EAF1] bg-[#FAFBFD] p-4 dark:border-[#1E3557] dark:bg-[#091830]">
              <div className="flex items-center justify-between gap-2">
                <h3 className="flex items-center gap-1.5 text-xs font-bold tracking-wide text-slate-800 uppercase dark:text-slate-100">
                  <Award className="h-3.5 w-3.5 text-amber-600 dark:text-amber-400" />
                  Pangkat / Golongan
                </h3>
                <span className="font-mono-tabular text-[11px] text-slate-500 dark:text-slate-400">
                  Gol II · Gol III · Gol IV
                </span>
              </div>

              <div className="mt-3 space-y-3">
                {demographics.pangkat.map((item) => {
                  const meta = PANGKAT_META[item.key];
                  const barWidth =
                    item.count > 0 ? Math.max(6, Math.round((item.count / maxPangkatCount) * 100)) : 0;
                  return (
                    <div key={item.key} className="space-y-1">
                      <div className="flex items-baseline justify-between gap-2">
                        <div className="min-w-0">
                          <span className="text-xs font-semibold text-slate-900 dark:text-white">
                            {item.label}
                          </span>
                          {meta && (
                            <span className="ml-1.5 text-[11px] text-slate-500 dark:text-slate-400">
                              {meta.sublabel}
                            </span>
                          )}
                        </div>
                        <span className="font-mono-tabular shrink-0 text-xs font-semibold text-slate-900 dark:text-white">
                          {item.count}{' '}
                          <span className="font-normal text-slate-500 dark:text-slate-400">
                            ({item.percent}%)
                          </span>
                        </span>
                      </div>
                      <div className="h-2.5 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800">
                        <div
                          className={`h-full rounded-full transition-all duration-500 ${
                            meta?.barClass || 'bg-sky-600'
                          }`}
                          style={{ width: `${barWidth}%` }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>

              <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-[#E5EAF1] pt-2.5 text-[11px] text-slate-500 dark:border-[#1E3557] dark:text-slate-400">
                <span>
                  Mayoritas:{' '}
                  <strong className="font-mono-tabular text-slate-800 dark:text-slate-100">
                    {demographics.insights.dominantPangkat
                      ? `${demographics.insights.dominantPangkat.label} (${demographics.insights.dominantPangkat.count} org)`
                      : 'Belum tersedia'}
                  </strong>
                </span>
                {demographics.pangkatOther > 0 && (
                  <span className="font-mono-tabular">
                    Lainnya/Gol I/PPPK: {demographics.pangkatOther} org
                  </span>
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </section>
  );
};

import type { JenisBelanjaKode, RealisasiBelanja, RencanaBelanja, RevisiBelanja } from '../types/pintu';

export type TriwulanNumber = 1 | 2 | 3 | 4;

export interface JenisBelanjaMetaItem {
  kode: JenisBelanjaKode;
  nama: string;
  label: string;
  placeholderAkun: string;
  badgeClass: string;
  barClass: string;
}

export const JENIS_BELANJA_META: JenisBelanjaMetaItem[] = [
  {
    kode: '51',
    nama: 'Belanja Pegawai',
    label: '51 - Belanja Pegawai',
    placeholderAkun: 'Contoh: 511111 - Belanja Gaji Pokok PNS',
    badgeClass: 'bg-sky-100 text-sky-900 dark:bg-sky-900/40 dark:text-sky-200',
    barClass: 'bg-sky-600 dark:bg-sky-400',
  },
  {
    kode: '52',
    nama: 'Belanja Barang',
    label: '52 - Belanja Barang',
    placeholderAkun: 'Contoh: 521111 - Belanja Keperluan Perkantoran',
    badgeClass: 'bg-pintu-primary/10 text-pintu-ink dark:bg-pintu-accent/20 dark:text-pintu-accent-dark',
    barClass: 'bg-pintu-primary dark:bg-pintu-accent',
  },
  {
    kode: '53',
    nama: 'Belanja Modal',
    label: '53 - Belanja Modal',
    placeholderAkun: 'Contoh: 532111 - Belanja Modal Peralatan dan Mesin',
    badgeClass: 'bg-emerald-100 text-emerald-900 dark:bg-emerald-900/40 dark:text-emerald-200',
    barClass: 'bg-emerald-600 dark:bg-emerald-400',
  },
];

export const TRIWULAN_LIST: readonly TriwulanNumber[] = [1, 2, 3, 4] as const;

export const TRIWULAN_ROMAN: Record<TriwulanNumber, string> = {
  1: 'I',
  2: 'II',
  3: 'III',
  4: 'IV',
};

export const BULAN_NAMES: readonly string[] = [
  'Januari',
  'Februari',
  'Maret',
  'April',
  'Mei',
  'Juni',
  'Juli',
  'Agustus',
  'September',
  'Oktober',
  'November',
  'Desember',
] as const;

export const BULAN_SHORT_NAMES: readonly string[] = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'Mei',
  'Jun',
  'Jul',
  'Agu',
  'Sep',
  'Okt',
  'Nov',
  'Des',
] as const;

export function formatBulanNama(bulan?: number): string {
  const m = Number(bulan);
  if (m >= 1 && m <= 12) {
    return BULAN_NAMES[Math.round(m) - 1];
  }
  return '';
}

export interface TriwulanCellStat {
  /** Pagu awal DIPA (TW I) yang dibekukan sebagai baseline awal tahun */
  paguAwal: number;
  /** Revisi neto (+/-) khusus pada TW bersangkutan */
  revisiTriwulan: number;
  /** Akumulasi revisi neto (+/-) dari TW I s.d. TW bersangkutan */
  akumulasiRevisi: number;
  /** Pagu efektif berlaku s.d. TW bersangkutan = max(0, paguAwal + akumulasiRevisi) */
  paguEfektif: number;
  /** Pagu berjalan pada TW bersangkutan = (Sisa TW sebelumnya) + Revisi TW bersangkutan */
  pagu: number;
  /** Realisasi yang terjadi khusus pada TW bersangkutan */
  realisasiTriwulan: number;
  /** Akumulasi realisasi dari TW I s.d. TW bersangkutan */
  akumulasiRealisasi: number;
  /** Sisa pagu setelah dikurangi realisasi TW bersangkutan (= max(0, pagu - realisasiTriwulan)) */
  sisa: number;
  /** Tingkat penyerapan = (akumulasiRealisasi / paguEfektif) * 100 */
  persen: number;
  /** Alias kompatibilitas untuk akumulasiRealisasi */
  realisasi: number;
}

export interface JenisBelanjaTriwulanSummary {
  byJenisAndTw: Record<JenisBelanjaKode, Record<TriwulanNumber, TriwulanCellStat>>;
  totalByTw: Record<TriwulanNumber, TriwulanCellStat>;
}

export function resolveJenisBelanjaKode(akunBelanja?: string, explicitJenis?: string): JenisBelanjaKode {
  if (explicitJenis === '51' || explicitJenis === '52' || explicitJenis === '53') {
    return explicitJenis;
  }
  const prefix = String(akunBelanja || '').trim().slice(0, 2);
  if (prefix === '51' || prefix === '52' || prefix === '53') {
    return prefix;
  }
  return '52';
}

export function formatJenisBelanjaLabel(kode?: string): string {
  const found = JENIS_BELANJA_META.find((j) => j.kode === kode);
  return found ? found.label : kode ? String(kode) : '';
}

export function resolveRealisasiTriwulan(item: Pick<RealisasiBelanja, 'triwulan' | 'bulan'>): TriwulanNumber {
  const tw = Number(item.triwulan);
  if (tw === 1 || tw === 2 || tw === 3 || tw === 4) {
    return tw;
  }
  const bulan = Number(item.bulan);
  if (bulan >= 1 && bulan <= 12) {
    return Math.ceil(bulan / 3) as TriwulanNumber;
  }
  return 1;
}

export function getSignedRevisiNominal(rev: Pick<RevisiBelanja, 'jenisRevisi' | 'nominalRevisi'>): number {
  const absVal = Math.abs(Number(rev.nominalRevisi) || 0);
  return rev.jenisRevisi === 'Pengurangan' ? -absVal : absVal;
}

export function getAvailableBudgetYears(
  rencanaBelanja: RencanaBelanja[],
  realisasiBelanja: RealisasiBelanja[],
  revisiBelanja: RevisiBelanja[] = [],
): number[] {
  const years = new Set<number>();
  for (const r of rencanaBelanja) {
    if (r.tahun) years.add(Number(r.tahun));
  }
  for (const r of realisasiBelanja) {
    if (r.tahun) years.add(Number(r.tahun));
  }
  for (const r of revisiBelanja) {
    if (r.tahun) years.add(Number(r.tahun));
  }
  if (years.size === 0) {
    years.add(new Date().getFullYear());
  }
  return Array.from(years).sort((a, b) => b - a);
}

function makeEmptyCell(): TriwulanCellStat {
  return {
    paguAwal: 0,
    revisiTriwulan: 0,
    akumulasiRevisi: 0,
    paguEfektif: 0,
    pagu: 0,
    realisasiTriwulan: 0,
    akumulasiRealisasi: 0,
    sisa: 0,
    persen: 0,
    realisasi: 0,
  };
}

/**
 * Menghitung ringkasan akumulatif TW I s.d. TW IV per jenis belanja (51, 52, 53)
 * dengan dukungan revisi anggaran (+/-) di triwulan terjadinya:
 * - Pagu Awal TW I dibekukan sebagai baseline awal tahun.
 * - Pagu TW n = max(0, Sisa TW (n-1) + Revisi Neto TW n).
 * - Pagu Efektif s.d. TW n = max(0, Pagu Awal TW I + Akumulasi Revisi s.d. TW n).
 * - Tingkat Penyerapan TW n = (Akumulasi Realisasi s.d. TW n / Pagu Efektif s.d. TW n) * 100.
 */
export function computeJenisBelanjaTriwulanSummary(params: {
  rencanaBelanja: RencanaBelanja[];
  realisasiBelanja: RealisasiBelanja[];
  revisiBelanja?: RevisiBelanja[];
  tahun: number;
  unitId?: string;
}): JenisBelanjaTriwulanSummary {
  const { rencanaBelanja, realisasiBelanja, revisiBelanja = [], tahun, unitId } = params;
  const rencanaById = new Map<string, RencanaBelanja>();
  for (const r of rencanaBelanja) {
    rencanaById.set(r.rencanaId, r);
  }

  const matchesUnit = (itemUnitId?: string) => !unitId || unitId === 'ALL' || itemUnitId === unitId;

  const rencanaYear = rencanaBelanja.filter(
    (r) => Number(r.tahun) === tahun && matchesUnit(r.unitId),
  );
  const revisiYear = revisiBelanja.filter(
    (r) => Number(r.tahun) === tahun && matchesUnit(r.unitId),
  );
  const realisasiYear = realisasiBelanja.filter(
    (r) => Number(r.tahun) === tahun && matchesUnit(r.unitId),
  );

  const extractAkunCode = (v?: string) => {
    const m = String(v || '').match(/\b(5[123]\d{4})\b/);
    return m ? m[1] : String(v || '').trim().toLowerCase();
  };
  const normUraian = (v?: string) =>
    String(v || '')
      .toLowerCase()
      .replace(/\s+/g, ' ')
      .trim();
  const makeScopeKey = (r: RencanaBelanja) =>
    `${r.unitId}::${resolveJenisBelanjaKode(r.akunBelanja, r.jenisBelanja)}::${extractAkunCode(r.akunBelanja)}::${normUraian(r.uraian)}`;

  const pokOrLegacyBaselineScopes = new Set<string>();
  for (const r of rencanaYear) {
    if (Number(r.triwulan) === 1 && (!r.bulan || r.rencanaId.startsWith('RNC-POK-'))) {
      pokOrLegacyBaselineScopes.add(makeScopeKey(r));
    }
  }

  const countedManualJanScopes = new Set<string>();
  const paguAwalByJenis: Record<JenisBelanjaKode, number> = {
    '51': 0,
    '52': 0,
    '53': 0,
  };

  for (const r of rencanaYear) {
    if (Number(r.triwulan) !== 1) continue;
    const isPokOrLegacy = !r.bulan || r.rencanaId.startsWith('RNC-POK-');
    const scopeKey = makeScopeKey(r);
    if (isPokOrLegacy) {
      const kode = resolveJenisBelanjaKode(r.akunBelanja, r.jenisBelanja);
      paguAwalByJenis[kode] += Number(r.pagu) || 0;
    } else if (
      Number(r.bulan) === 1 &&
      !pokOrLegacyBaselineScopes.has(scopeKey) &&
      !countedManualJanScopes.has(scopeKey)
    ) {
      countedManualJanScopes.add(scopeKey);
      const kode = resolveJenisBelanjaKode(r.akunBelanja, r.jenisBelanja);
      paguAwalByJenis[kode] += Number(r.pagu) || 0;
    }
  }

  const revisiPerTwByJenis: Record<JenisBelanjaKode, Record<TriwulanNumber, number>> = {
    '51': { 1: 0, 2: 0, 3: 0, 4: 0 },
    '52': { 1: 0, 2: 0, 3: 0, 4: 0 },
    '53': { 1: 0, 2: 0, 3: 0, 4: 0 },
  };

  for (const rev of revisiYear) {
    const kode = resolveJenisBelanjaKode(rev.akunBelanja, rev.jenisBelanja);
    const tw = Number(rev.triwulan);
    const safeTw: TriwulanNumber = tw === 1 || tw === 2 || tw === 3 || tw === 4 ? tw : 1;
    revisiPerTwByJenis[kode][safeTw] += getSignedRevisiNominal(rev);
  }

  const realisasiPerTwByJenis: Record<JenisBelanjaKode, Record<TriwulanNumber, number>> = {
    '51': { 1: 0, 2: 0, 3: 0, 4: 0 },
    '52': { 1: 0, 2: 0, 3: 0, 4: 0 },
    '53': { 1: 0, 2: 0, 3: 0, 4: 0 },
  };

  for (const r of realisasiYear) {
    const linked = rencanaById.get(r.rencanaId);
    const kode = resolveJenisBelanjaKode(
      r.akunBelanja || linked?.akunBelanja,
      r.jenisBelanja || linked?.jenisBelanja,
    );
    const tw = resolveRealisasiTriwulan(r);
    realisasiPerTwByJenis[kode][tw] += Number(r.nominalRealisasi) || 0;
  }

  const byJenisAndTw: Record<JenisBelanjaKode, Record<TriwulanNumber, TriwulanCellStat>> = {
    '51': { 1: makeEmptyCell(), 2: makeEmptyCell(), 3: makeEmptyCell(), 4: makeEmptyCell() },
    '52': { 1: makeEmptyCell(), 2: makeEmptyCell(), 3: makeEmptyCell(), 4: makeEmptyCell() },
    '53': { 1: makeEmptyCell(), 2: makeEmptyCell(), 3: makeEmptyCell(), 4: makeEmptyCell() },
  };

  for (const meta of JENIS_BELANJA_META) {
    const kode = meta.kode;
    const paguAwal = paguAwalByJenis[kode];
    let prevSisa = paguAwal;
    let akumulasiRevisi = 0;
    let akumulasiRealisasi = 0;

    for (const tw of TRIWULAN_LIST) {
      const revisiTw = revisiPerTwByJenis[kode][tw];
      akumulasiRevisi += revisiTw;
      const paguEfektif = Math.max(0, paguAwal + akumulasiRevisi);
      const paguBerjalan = Math.max(0, prevSisa + revisiTw);

      const realTw = realisasiPerTwByJenis[kode][tw];
      akumulasiRealisasi += realTw;
      const sisa = Math.max(0, paguBerjalan - realTw);
      const persen = paguEfektif > 0 ? Number(((akumulasiRealisasi / paguEfektif) * 100).toFixed(1)) : 0;

      byJenisAndTw[kode][tw] = {
        paguAwal,
        revisiTriwulan: revisiTw,
        akumulasiRevisi,
        paguEfektif,
        pagu: paguBerjalan,
        realisasiTriwulan: realTw,
        akumulasiRealisasi,
        sisa,
        persen,
        realisasi: akumulasiRealisasi,
      };

      prevSisa = sisa;
    }
  }

  const totalPaguAwal =
    paguAwalByJenis['51'] + paguAwalByJenis['52'] + paguAwalByJenis['53'];

  const totalByTw: Record<TriwulanNumber, TriwulanCellStat> = {
    1: makeEmptyCell(),
    2: makeEmptyCell(),
    3: makeEmptyCell(),
    4: makeEmptyCell(),
  };

  for (const tw of TRIWULAN_LIST) {
    const sumRevisiTw =
      byJenisAndTw['51'][tw].revisiTriwulan +
      byJenisAndTw['52'][tw].revisiTriwulan +
      byJenisAndTw['53'][tw].revisiTriwulan;
    const sumAkumRevisi =
      byJenisAndTw['51'][tw].akumulasiRevisi +
      byJenisAndTw['52'][tw].akumulasiRevisi +
      byJenisAndTw['53'][tw].akumulasiRevisi;
    const sumPaguEfektif = Math.max(0, totalPaguAwal + sumAkumRevisi);
    const sumPagu =
      byJenisAndTw['51'][tw].pagu +
      byJenisAndTw['52'][tw].pagu +
      byJenisAndTw['53'][tw].pagu;
    const sumRealTw =
      byJenisAndTw['51'][tw].realisasiTriwulan +
      byJenisAndTw['52'][tw].realisasiTriwulan +
      byJenisAndTw['53'][tw].realisasiTriwulan;
    const sumAkumulasi =
      byJenisAndTw['51'][tw].akumulasiRealisasi +
      byJenisAndTw['52'][tw].akumulasiRealisasi +
      byJenisAndTw['53'][tw].akumulasiRealisasi;
    const sumSisa =
      byJenisAndTw['51'][tw].sisa +
      byJenisAndTw['52'][tw].sisa +
      byJenisAndTw['53'][tw].sisa;
    const totalPersen =
      sumPaguEfektif > 0 ? Number(((sumAkumulasi / sumPaguEfektif) * 100).toFixed(1)) : 0;

    totalByTw[tw] = {
      paguAwal: totalPaguAwal,
      revisiTriwulan: sumRevisiTw,
      akumulasiRevisi: sumAkumRevisi,
      paguEfektif: sumPaguEfektif,
      pagu: sumPagu,
      realisasiTriwulan: sumRealTw,
      akumulasiRealisasi: sumAkumulasi,
      sisa: sumSisa,
      persen: totalPersen,
      realisasi: sumAkumulasi,
    };
  }

  return { byJenisAndTw, totalByTw };
}

export interface MonthlyEffectivePaguResult {
  paguAwal: number;
  akumulasiRevisi: number;
  paguEfektif: number;
  realisasiSebelumBulan: number;
  realisasiBulanIni: number;
  paguTersedia: number;
  scopeLabel: 'Output & Akun POK' | 'Akun Belanja' | 'Unit & Jenis Belanja';
}

function extractAkunCodeForMatch(val?: string): string {
  const m = String(val || '').match(/\b(5[123]\d{4})\b/);
  return m ? m[1] : String(val || '').toLowerCase().replace(/\s+/g, ' ').trim();
}

function normalizeTextForMatch(val?: string): string {
  return String(val || '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

function resolveRevisiBulan(rev: Pick<RevisiBelanja, 'tanggalRevisi' | 'triwulan'>): number {
  const iso = String(rev.tanggalRevisi || '');
  const m = iso.match(/^\d{4}-(\d{2})-\d{2}/);
  if (m) {
    const monthNum = Number(m[1]);
    if (monthNum >= 1 && monthNum <= 12) return monthNum;
  }
  const tw = Number(rev.triwulan);
  if (tw >= 1 && tw <= 4) return (tw - 1) * 3 + 1;
  return 1;
}

function resolveRealisasiBulan(r: Pick<RealisasiBelanja, 'bulan' | 'triwulan'>): number {
  const bln = Number(r.bulan);
  if (bln >= 1 && bln <= 12) return Math.round(bln);
  const tw = Number(r.triwulan);
  if (tw >= 1 && tw <= 4) return (tw - 1) * 3 + 1;
  return 1;
}

/**
 * Menghitung pagu efektif yang tersedia untuk digunakan pada bulan tertentu (1..12)
 * berdasarkan baseline Pagu Awal (TW I / POK), akumulasi revisi (+/-) s.d. bulan target,
 * dan dikurangi akumulasi realisasi sebelum bulan target.
 */
export function computeMonthlyEffectivePagu(params: {
  rencanaBelanja: RencanaBelanja[];
  revisiBelanja?: RevisiBelanja[];
  realisasiBelanja: RealisasiBelanja[];
  tahun: number;
  bulan: number;
  unitId: string;
  jenisBelanja: JenisBelanjaKode | string;
  akunBelanja?: string;
  uraian?: string;
}): MonthlyEffectivePaguResult {
  const {
    rencanaBelanja,
    revisiBelanja = [],
    realisasiBelanja,
    tahun,
    bulan,
    unitId,
    jenisBelanja,
    akunBelanja = '',
    uraian = '',
  } = params;

  const targetBulan = Math.min(12, Math.max(1, Math.round(Number(bulan) || 1)));
  const targetKode = resolveJenisBelanjaKode(akunBelanja, jenisBelanja);
  const targetAkunCode = extractAkunCodeForMatch(akunBelanja);
  const targetUraianNorm = normalizeTextForMatch(uraian);

  const rencanaById = new Map<string, RencanaBelanja>();
  for (const r of rencanaBelanja) {
    rencanaById.set(r.rencanaId, r);
  }

  const baseCandidates = rencanaBelanja.filter((r) => {
    if (Number(r.tahun) !== Number(tahun)) return false;
    if (r.unitId !== unitId) return false;
    if (resolveJenisBelanjaKode(r.akunBelanja, r.jenisBelanja) !== targetKode) return false;
    return Number(r.triwulan) === 1 && (!r.bulan || r.rencanaId.startsWith('RNC-POK-') || Number(r.bulan) === 1);
  });

  // Deduplicate manual Jan entry when POK/legacy baseline exists for same output+akun
  const baselineItems: RencanaBelanja[] = [];
  const seenBaseKeys = new Set<string>();
  const pokOrLegacy = baseCandidates.filter((r) => !r.bulan || r.rencanaId.startsWith('RNC-POK-'));
  const manualJan = baseCandidates.filter((r) => r.bulan === 1 && !r.rencanaId.startsWith('RNC-POK-'));
  for (const r of [...pokOrLegacy, ...manualJan]) {
    const key = `${extractAkunCodeForMatch(r.akunBelanja)}::${normalizeTextForMatch(r.uraian)}`;
    if (!r.bulan || r.rencanaId.startsWith('RNC-POK-')) {
      seenBaseKeys.add(key);
      baselineItems.push(r);
    } else if (!seenBaseKeys.has(key)) {
      seenBaseKeys.add(key);
      baselineItems.push(r);
    }
  }

  const matchedExact =
    targetAkunCode && targetUraianNorm
      ? baselineItems.filter(
          (r) =>
            extractAkunCodeForMatch(r.akunBelanja) === targetAkunCode &&
            normalizeTextForMatch(r.uraian) === targetUraianNorm,
        )
      : [];

  const matchedAkun =
    matchedExact.length === 0 && targetAkunCode
      ? baselineItems.filter((r) => extractAkunCodeForMatch(r.akunBelanja) === targetAkunCode)
      : [];

  let scopeLabel: MonthlyEffectivePaguResult['scopeLabel'] = 'Unit & Jenis Belanja';
  let scopedBaselines = baselineItems;
  if (matchedExact.length > 0) {
    scopeLabel = 'Output & Akun POK';
    scopedBaselines = matchedExact;
  } else if (matchedAkun.length > 0) {
    scopeLabel = 'Akun Belanja';
    scopedBaselines = matchedAkun;
  }

  const paguAwal = scopedBaselines.reduce((acc, r) => acc + (Number(r.pagu) || 0), 0);

  const revisiMatching = revisiBelanja.filter((rev) => {
    if (Number(rev.tahun) !== Number(tahun)) return false;
    if (rev.unitId !== unitId) return false;
    if (resolveJenisBelanjaKode(rev.akunBelanja, rev.jenisBelanja) !== targetKode) return false;
    if (resolveRevisiBulan(rev) > targetBulan) return false;
    if (scopeLabel === 'Output & Akun POK') {
      const revAkun = extractAkunCodeForMatch(rev.akunBelanja);
      if (revAkun !== targetAkunCode) return false;
      const revUraian = normalizeTextForMatch(rev.uraian);
      return !revUraian || revUraian === targetUraianNorm;
    }
    if (scopeLabel === 'Akun Belanja') {
      return extractAkunCodeForMatch(rev.akunBelanja) === targetAkunCode;
    }
    return true;
  });

  const akumulasiRevisi = revisiMatching.reduce((acc, rev) => acc + getSignedRevisiNominal(rev), 0);
  const paguEfektif = Math.max(0, paguAwal + akumulasiRevisi);

  const realisasiMatching = realisasiBelanja.filter((r) => {
    if (Number(r.tahun) !== Number(tahun)) return false;
    if (r.unitId !== unitId) return false;
    const linked = rencanaById.get(r.rencanaId);
    const rKode = resolveJenisBelanjaKode(r.akunBelanja || linked?.akunBelanja, r.jenisBelanja || linked?.jenisBelanja);
    if (rKode !== targetKode) return false;
    if (scopeLabel === 'Output & Akun POK') {
      const rAkun = extractAkunCodeForMatch(r.akunBelanja || linked?.akunBelanja);
      if (rAkun !== targetAkunCode) return false;
      const linkedUraian = normalizeTextForMatch(linked?.uraian);
      return !linkedUraian || linkedUraian === targetUraianNorm;
    }
    if (scopeLabel === 'Akun Belanja') {
      const rAkun = extractAkunCodeForMatch(r.akunBelanja || linked?.akunBelanja);
      return rAkun === targetAkunCode;
    }
    return true;
  });

  let realisasiSebelumBulan = 0;
  let realisasiBulanIni = 0;
  for (const r of realisasiMatching) {
    const bln = resolveRealisasiBulan(r);
    const nom = Number(r.nominalRealisasi) || 0;
    if (bln < targetBulan) {
      realisasiSebelumBulan += nom;
    } else if (bln === targetBulan) {
      realisasiBulanIni += nom;
    }
  }

  const paguTersedia = Math.max(0, paguEfektif - realisasiSebelumBulan);

  return {
    paguAwal,
    akumulasiRevisi,
    paguEfektif,
    realisasiSebelumBulan,
    realisasiBulanIni,
    paguTersedia,
    scopeLabel,
  };
}

export interface MonthlyJenisCellStat {
  paguAwal: number;
  akumulasiRevisi: number;
  paguEfektif: number;
  realisasiBulan: number;
  realisasiAkumulatifLalu: number;
  akumulasiRealisasi: number;
  sisa: number;
  persen: number;
}

export interface MonthlyStatPoint {
  bulan: number;
  namaBulan: string;
  shortNama: string;
  triwulan: TriwulanNumber;
  paguAwal: number;
  revisiBulan: number;
  akumulasiRevisi: number;
  paguEfektif: number;
  realisasiBulan: number;
  realisasiAkumulatifLalu: number;
  akumulasiRealisasi: number;
  sisaSiapPakaiBulanIni: number;
  sisa: number;
  persen: number;
  byJenis: Record<JenisBelanjaKode, MonthlyJenisCellStat>;
}

export interface MonthlyOutputDetailRow {
  key: string;
  unitId: string;
  jenisBelanja: JenisBelanjaKode;
  uraian: string;
  akunBelanja: string;
  paguAwal: number;
  akumulasiRevisi: number;
  paguEfektif: number;
  realisasiAkumulatifLalu: number;
  realisasiBulanIni: number;
  akumulasiRealisasi: number;
  persenPenyerapan: number;
  sisaPagu: number;
}

export interface MonthlyBudgetReport {
  months: MonthlyStatPoint[];
  selectedMonthStat: MonthlyStatPoint;
  rows: MonthlyOutputDetailRow[];
  totals: {
    paguAwal: number;
    akumulasiRevisi: number;
    paguEfektif: number;
    realisasiAkumulatifLalu: number;
    realisasiBulanIni: number;
    akumulasiRealisasi: number;
    persenPenyerapan: number;
    sisaPagu: number;
  };
}

/**
 * Menghitung ringkasan kinerja penyerapan anggaran bulanan (Jan–Des)
 * serta rincian sisa pagu efektif dan realisasi per Uraian Kegiatan/Output & Akun Belanja
 * pada bulan, triwulan, tahun, dan unit kerja terpilih.
 */
export function computeMonthlyBudgetReport(params: {
  rencanaBelanja: RencanaBelanja[];
  realisasiBelanja: RealisasiBelanja[];
  revisiBelanja?: RevisiBelanja[];
  tahun: number;
  bulan: number;
  unitId?: string;
}): MonthlyBudgetReport {
  const { rencanaBelanja, realisasiBelanja, revisiBelanja = [], tahun, bulan, unitId } = params;
  const targetBulan = Math.min(12, Math.max(1, Math.round(Number(bulan) || 1)));
  const matchesUnit = (itemUnitId?: string) => !unitId || unitId === 'ALL' || itemUnitId === unitId;

  const rencanaById = new Map<string, RencanaBelanja>();
  for (const r of rencanaBelanja) {
    rencanaById.set(r.rencanaId, r);
  }

  const rencanaYear = rencanaBelanja.filter((r) => Number(r.tahun) === Number(tahun) && matchesUnit(r.unitId));
  const revisiYear = revisiBelanja.filter((r) => Number(r.tahun) === Number(tahun) && matchesUnit(r.unitId));
  const realisasiYear = realisasiBelanja.filter((r) => Number(r.tahun) === Number(tahun) && matchesUnit(r.unitId));

  // 1. Deduplicate baseline Pagu Awal
  const makeScopeKey = (r: RencanaBelanja) =>
    `${r.unitId}::${resolveJenisBelanjaKode(r.akunBelanja, r.jenisBelanja)}::${extractAkunCodeForMatch(r.akunBelanja)}::${normalizeTextForMatch(r.uraian)}`;

  const pokOrLegacyScopes = new Set<string>();
  const hasPokForUnitJenis = new Set<string>();
  for (const r of rencanaYear) {
    const isPokOrLegacy = !r.bulan || r.rencanaId.startsWith('RNC-POK-');
    if (Number(r.triwulan) === 1 && isPokOrLegacy) {
      pokOrLegacyScopes.add(makeScopeKey(r));
    }
    if (r.rencanaId.startsWith('RNC-POK-')) {
      hasPokForUnitJenis.add(`${r.unitId}::${resolveJenisBelanjaKode(r.akunBelanja, r.jenisBelanja)}`);
    }
  }

  const countedManualJanScopes = new Set<string>();
  const baselineRencana: RencanaBelanja[] = [];
  const paguAwalByJenis: Record<JenisBelanjaKode, number> = { '51': 0, '52': 0, '53': 0 };

  for (const r of rencanaYear) {
    if (Number(r.triwulan) !== 1) continue;
    const isPokOrLegacy = !r.bulan || r.rencanaId.startsWith('RNC-POK-');
    const scopeKey = makeScopeKey(r);
    if (isPokOrLegacy) {
      baselineRencana.push(r);
      const kode = resolveJenisBelanjaKode(r.akunBelanja, r.jenisBelanja);
      paguAwalByJenis[kode] += Number(r.pagu) || 0;
    } else if (
      Number(r.bulan) === 1 &&
      !pokOrLegacyScopes.has(scopeKey) &&
      !countedManualJanScopes.has(scopeKey)
    ) {
      countedManualJanScopes.add(scopeKey);
      baselineRencana.push(r);
      const kode = resolveJenisBelanjaKode(r.akunBelanja, r.jenisBelanja);
      paguAwalByJenis[kode] += Number(r.pagu) || 0;
    }
  }

  // 2. Aggregate revisi & realisasi per month (1..12) and jenis (51/52/53)
  const makeEmptyMonthArray = (): Record<JenisBelanjaKode, number[]> => ({
    '51': Array(13).fill(0),
    '52': Array(13).fill(0),
    '53': Array(13).fill(0),
  });
  const revisiByJenisMonth = makeEmptyMonthArray();
  const realisasiByJenisMonth = makeEmptyMonthArray();

  for (const rev of revisiYear) {
    const kode = resolveJenisBelanjaKode(rev.akunBelanja, rev.jenisBelanja);
    const bln = resolveRevisiBulan(rev);
    revisiByJenisMonth[kode][bln] += getSignedRevisiNominal(rev);
  }

  for (const r of realisasiYear) {
    const linked = rencanaById.get(r.rencanaId);
    const kode = resolveJenisBelanjaKode(
      r.akunBelanja || linked?.akunBelanja,
      r.jenisBelanja || linked?.jenisBelanja,
    );
    const bln = resolveRealisasiBulan(r);
    realisasiByJenisMonth[kode][bln] += Number(r.nominalRealisasi) || 0;
  }

  const months: MonthlyStatPoint[] = [];
  const runningRev: Record<JenisBelanjaKode, number> = { '51': 0, '52': 0, '53': 0 };
  const runningReal: Record<JenisBelanjaKode, number> = { '51': 0, '52': 0, '53': 0 };
  const totalPaguAwal = paguAwalByJenis['51'] + paguAwalByJenis['52'] + paguAwalByJenis['53'];

  for (let m = 1; m <= 12; m++) {
    let revisiBulanTotal = 0;
    let akumulasiRevisiTotal = 0;
    let realisasiBulanTotal = 0;
    let realisasiLaluTotal = 0;
    let akumulasiRealisasiTotal = 0;

    const byJenis = {} as Record<JenisBelanjaKode, MonthlyJenisCellStat>;

    for (const meta of JENIS_BELANJA_META) {
      const k = meta.kode;
      const revBulan = revisiByJenisMonth[k][m];
      const realBulan = realisasiByJenisMonth[k][m];
      const realLalu = runningReal[k];

      runningRev[k] += revBulan;
      runningReal[k] += realBulan;

      const paguAwal = paguAwalByJenis[k];
      const paguEfektif = Math.max(0, paguAwal + runningRev[k]);
      const sisa = Math.max(0, paguEfektif - runningReal[k]);
      const persen = paguEfektif > 0 ? Number(((runningReal[k] / paguEfektif) * 100).toFixed(1)) : 0;

      byJenis[k] = {
        paguAwal,
        akumulasiRevisi: runningRev[k],
        paguEfektif,
        realisasiBulan: realBulan,
        realisasiAkumulatifLalu: realLalu,
        akumulasiRealisasi: runningReal[k],
        sisa,
        persen,
      };

      revisiBulanTotal += revBulan;
      akumulasiRevisiTotal += runningRev[k];
      realisasiBulanTotal += realBulan;
      realisasiLaluTotal += realLalu;
      akumulasiRealisasiTotal += runningReal[k];
    }

    const totalPaguEfektif = Math.max(0, totalPaguAwal + akumulasiRevisiTotal);
    const totalSisaSiapPakai = Math.max(0, totalPaguEfektif - realisasiLaluTotal);
    const totalSisa = Math.max(0, totalPaguEfektif - akumulasiRealisasiTotal);
    const totalPersen =
      totalPaguEfektif > 0 ? Number(((akumulasiRealisasiTotal / totalPaguEfektif) * 100).toFixed(1)) : 0;

    months.push({
      bulan: m,
      namaBulan: BULAN_NAMES[m - 1],
      shortNama: BULAN_SHORT_NAMES[m - 1],
      triwulan: Math.ceil(m / 3) as TriwulanNumber,
      paguAwal: totalPaguAwal,
      revisiBulan: revisiBulanTotal,
      akumulasiRevisi: akumulasiRevisiTotal,
      paguEfektif: totalPaguEfektif,
      realisasiBulan: realisasiBulanTotal,
      realisasiAkumulatifLalu: realisasiLaluTotal,
      akumulasiRealisasi: akumulasiRealisasiTotal,
      sisaSiapPakaiBulanIni: totalSisaSiapPakai,
      sisa: totalSisa,
      persen: totalPersen,
      byJenis,
    });
  }

  // 3. Build Detail Rows (per Uraian Kegiatan/Output & Akun Belanja) up to targetBulan
  const rowMap = new Map<
    string,
    {
      key: string;
      unitId: string;
      jenisBelanja: JenisBelanjaKode;
      uraian: string;
      akunBelanja: string;
      akunCode: string;
      uraianNorm: string;
      paguAwal: number;
      akumulasiRevisi: number;
      realisasiAkumulatifLalu: number;
      realisasiBulanIni: number;
    }
  >();

  for (const r of baselineRencana) {
    const jenis = resolveJenisBelanjaKode(r.akunBelanja, r.jenisBelanja);
    const akunCode = extractAkunCodeForMatch(r.akunBelanja);
    const uraianNorm = normalizeTextForMatch(r.uraian);
    const key = `${r.unitId}::${jenis}::${akunCode}::${uraianNorm}`;
    const existing = rowMap.get(key);
    if (existing) {
      existing.paguAwal += Number(r.pagu) || 0;
    } else {
      rowMap.set(key, {
        key,
        unitId: r.unitId,
        jenisBelanja: jenis,
        uraian: r.uraian || r.akunBelanja || '-',
        akunBelanja: r.akunBelanja || '-',
        akunCode,
        uraianNorm,
        paguAwal: Number(r.pagu) || 0,
        akumulasiRevisi: 0,
        realisasiAkumulatifLalu: 0,
        realisasiBulanIni: 0,
      });
    }
  }

  const findTargetRow = (
    uId: string,
    jenis: JenisBelanjaKode,
    akunStr: string,
    uraianStr: string,
  ) => {
    const aCode = extractAkunCodeForMatch(akunStr);
    const uNorm = normalizeTextForMatch(uraianStr);
    if (aCode && uNorm) {
      const exact = rowMap.get(`${uId}::${jenis}::${aCode}::${uNorm}`);
      if (exact) return exact;
    }
    if (aCode) {
      for (const row of rowMap.values()) {
        if (row.unitId === uId && row.jenisBelanja === jenis && row.akunCode === aCode) {
          return row;
        }
      }
    }
    // Seed carry-over compatibility: when a unit+jenis uses legacy quarterly seed (non-POK),
    // attach TW II-IV transactions/revisions to the unit+jenis TW I baseline so row sums reconcile 100%.
    if (!hasPokForUnitJenis.has(`${uId}::${jenis}`)) {
      for (const row of rowMap.values()) {
        if (row.unitId === uId && row.jenisBelanja === jenis) {
          return row;
        }
      }
    }
    return undefined;
  };

  for (const rev of revisiYear) {
    if (resolveRevisiBulan(rev) > targetBulan) continue;
    const jenis = resolveJenisBelanjaKode(rev.akunBelanja, rev.jenisBelanja);
    const akunStr = rev.akunBelanja || '';
    const uraianStr = rev.uraian || '';
    let target = findTargetRow(rev.unitId, jenis, akunStr, uraianStr);
    if (!target) {
      const aCode = extractAkunCodeForMatch(akunStr);
      const uNorm = normalizeTextForMatch(uraianStr || rev.keterangan || akunStr);
      const key = `${rev.unitId}::${jenis}::${aCode}::${uNorm}`;
      target = {
        key,
        unitId: rev.unitId,
        jenisBelanja: jenis,
        uraian: uraianStr || rev.keterangan || akunStr || '-',
        akunBelanja: akunStr || '-',
        akunCode: aCode,
        uraianNorm: uNorm,
        paguAwal: 0,
        akumulasiRevisi: 0,
        realisasiAkumulatifLalu: 0,
        realisasiBulanIni: 0,
      };
      rowMap.set(key, target);
    }
    target.akumulasiRevisi += getSignedRevisiNominal(rev);
  }

  for (const r of realisasiYear) {
    const bln = resolveRealisasiBulan(r);
    if (bln > targetBulan) continue;
    const linked = rencanaById.get(r.rencanaId);
    const akunStr = r.akunBelanja || linked?.akunBelanja || '';
    const jenis = resolveJenisBelanjaKode(akunStr, r.jenisBelanja || linked?.jenisBelanja);
    const uraianStr = linked?.uraian || '';
    let target = findTargetRow(r.unitId, jenis, akunStr, uraianStr);
    if (!target) {
      const aCode = extractAkunCodeForMatch(akunStr);
      const uNorm = normalizeTextForMatch(uraianStr || r.keterangan || akunStr);
      const key = `${r.unitId}::${jenis}::${aCode}::${uNorm}`;
      target = {
        key,
        unitId: r.unitId,
        jenisBelanja: jenis,
        uraian: uraianStr || r.keterangan || akunStr || '-',
        akunBelanja: akunStr || '-',
        akunCode: aCode,
        uraianNorm: uNorm,
        paguAwal: 0,
        akumulasiRevisi: 0,
        realisasiAkumulatifLalu: 0,
        realisasiBulanIni: 0,
      };
      rowMap.set(key, target);
    }
    const nom = Number(r.nominalRealisasi) || 0;
    if (bln < targetBulan) {
      target.realisasiAkumulatifLalu += nom;
    } else if (bln === targetBulan) {
      target.realisasiBulanIni += nom;
    }
  }

  const rows: MonthlyOutputDetailRow[] = Array.from(rowMap.values())
    .map((item) => {
      const paguEfektif = Math.max(0, item.paguAwal + item.akumulasiRevisi);
      const akumulasiRealisasi = item.realisasiAkumulatifLalu + item.realisasiBulanIni;
      // Untuk dasar penyusunan rencana belanja bulan M:
      // Persentase & Sisa Pagu dihitung dari Pagu Efektif s.d. bulan M dikurangi Realisasi Akumulatif s.d. bulan lalu (M - 1)
      const persenPenyerapan =
        paguEfektif > 0 ? Number(((item.realisasiAkumulatifLalu / paguEfektif) * 100).toFixed(1)) : 0;
      const sisaPagu = Math.max(0, paguEfektif - item.realisasiAkumulatifLalu);
      return {
        key: item.key,
        unitId: item.unitId,
        jenisBelanja: item.jenisBelanja,
        uraian: item.uraian,
        akunBelanja: item.akunBelanja,
        paguAwal: item.paguAwal,
        akumulasiRevisi: item.akumulasiRevisi,
        paguEfektif,
        realisasiAkumulatifLalu: item.realisasiAkumulatifLalu,
        realisasiBulanIni: item.realisasiBulanIni,
        akumulasiRealisasi,
        persenPenyerapan,
        sisaPagu,
      };
    })
    .sort((a, b) => {
      if (a.jenisBelanja !== b.jenisBelanja) {
        return a.jenisBelanja.localeCompare(b.jenisBelanja);
      }
      if (b.paguEfektif !== a.paguEfektif) {
        return b.paguEfektif - a.paguEfektif;
      }
      return a.uraian.localeCompare(b.uraian, 'id');
    });

  const selectedMonthStat = months[targetBulan - 1];
  const totPaguEfektif = rows.reduce((s, r) => s + r.paguEfektif, 0);
  const totRealLalu = rows.reduce((s, r) => s + r.realisasiAkumulatifLalu, 0);
  const totRealIni = rows.reduce((s, r) => s + r.realisasiBulanIni, 0);
  const totAkum = totRealLalu + totRealIni;
  const totSisa = rows.reduce((s, r) => s + r.sisaPagu, 0);
  const totPersen = totPaguEfektif > 0 ? Number(((totRealLalu / totPaguEfektif) * 100).toFixed(1)) : 0;

  return {
    months,
    selectedMonthStat,
    rows,
    totals: {
      paguAwal: rows.reduce((s, r) => s + r.paguAwal, 0),
      akumulasiRevisi: rows.reduce((s, r) => s + r.akumulasiRevisi, 0),
      paguEfektif: totPaguEfektif,
      realisasiAkumulatifLalu: totRealLalu,
      realisasiBulanIni: totRealIni,
      akumulasiRealisasi: totAkum,
      persenPenyerapan: totPersen,
      sisaPagu: totSisa,
    },
  };
}

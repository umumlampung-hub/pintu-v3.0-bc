import type { PegawaiRecord } from '../types/pintu';

export type GenderCategory = 'Pria' | 'Wanita';
export type EselonCategory = 'II' | 'III' | 'IV' | 'JF' | 'Pelaksana';
export type PendidikanCategory = 'SMA' | 'D-I' | 'D-III' | 'D-IV/S1' | 'S2' | 'S3';
export type PangkatCategory = 'Gol II' | 'Gol III' | 'Gol IV';
export type GenerasiCategory = 'Baby Boomer' | 'Gen X' | 'Milenial' | 'Gen Z';

export interface DemographicBucket<T extends string> {
  key: T;
  label: string;
  count: number;
  percent: number;
}

export interface GenerasiBucket extends DemographicBucket<GenerasiCategory> {
  yearRange: string;
}

export interface PegawaiDemographics {
  total: number;
  gender: DemographicBucket<GenderCategory>[];
  genderClassifiedTotal: number;
  genderUnclassified: number;
  eselon: DemographicBucket<EselonCategory>[];
  eselonUnclassified: number;
  pendidikan: DemographicBucket<PendidikanCategory>[];
  pendidikanUnclassified: number;
  pangkat: DemographicBucket<PangkatCategory>[];
  pangkatOther: number;
  generasi: GenerasiBucket[];
  generasiClassifiedTotal: number;
  generasiUnclassified: number;
  insights: {
    dominantPendidikan: DemographicBucket<PendidikanCategory> | null;
    dominantPangkat: DemographicBucket<PangkatCategory> | null;
    dominantEselon: DemographicBucket<EselonCategory> | null;
    dominantGenerasi: GenerasiBucket | null;
    avgAge: number | null;
    sarjanaPlusCount: number;
    sarjanaPlusPct: number;
    strukturalCount: number;
    strukturalPct: number;
  };
}

function pct(count: number, total: number): number {
  if (total <= 0 || count <= 0) return 0;
  return Number(((count / total) * 100).toFixed(1));
}

export function classifyPegawaiGender(nip?: string): GenderCategory | null {
  const digits = String(nip || '').replace(/\D/g, '');
  // Format baku NIP PNS 18 digit: YYYYMMDD (0..7) + YYYYMM (8..13) + JenisKelamin (14: '1'=Pria, '2'=Wanita) + NNN (15..17)
  if (digits.length >= 18) {
    const code = digits.charAt(14);
    if (code === '1') return 'Pria';
    if (code === '2') return 'Wanita';
  }
  return null;
}

export function classifyPegawaiEselon(
  rawEselon?: string,
  rawJabatan?: string,
): EselonCategory | null {
  const es = String(rawEselon || '')
    .trim()
    .toLowerCase()
    .replace(/\s+/g, ' ');
  const jab = String(rawJabatan || '')
    .trim()
    .toLowerCase()
    .replace(/\s+/g, ' ');

  // 1. Eselon eksplisit (cek IV -> III -> II agar tidak terjadi bentrok substring)
  if (
    /\b(eselon\s*)?(iv|4)\b/.test(es) ||
    /^iv([./\s-]?[ab])?$/.test(es) ||
    es.includes('pengawas')
  ) {
    return 'IV';
  }
  if (
    /\b(eselon\s*)?(iii|3)\b/.test(es) ||
    /^iii([./\s-]?[ab])?$/.test(es) ||
    es.includes('administrator')
  ) {
    return 'III';
  }
  if (
    /\b(eselon\s*)?(ii|2)\b/.test(es) ||
    /^ii([./\s-]?[ab])?$/.test(es) ||
    es.includes('jpt')
  ) {
    return 'II';
  }
  if (/\b(eselon\s*)?(i|1)\b/.test(es) || /^i([./\s-]?[ab])?$/.test(es)) {
    return null;
  }

  // 2. JF / Pelaksana eksplisit di kolom Eselon
  if (es.includes('jft') || es.includes('fungsional') || /\bjf\b/.test(es)) {
    return 'JF';
  }
  if (/\bpelaksana\b/.test(es)) {
    return 'Pelaksana';
  }

  // 3. Jika kolom Eselon bernilai Non-Eselon / kosong / '-', deteksi dari nama Jabatan
  const isNonEselon =
    !es ||
    es === '-' ||
    es.includes('non-eselon') ||
    es.includes('non eselon') ||
    es.includes('noneselon');

  if (isNonEselon) {
    if (
      jab.includes('kepala subbagian') ||
      jab.includes('kasubbag') ||
      jab.includes('kepala seksi') ||
      jab.includes('kasi')
    ) {
      return 'IV';
    }
    if (
      jab.includes('kepala bidang') ||
      jab.includes('kabid') ||
      jab.includes('kepala bagian') ||
      jab.includes('kabag') ||
      jab.includes('kepala kppn')
    ) {
      return 'III';
    }
    if (jab.includes('kepala kantor wilayah') || jab.includes('kakanwil')) {
      return 'II';
    }

    const explicitFungsional =
      /\b(jf|jft|fungsional|analis|pranata|ptpn|pembina teknis|penilai|auditor|arsiparis|perencana|pustakawan|penyuluh|asesor|statistisi|widyaiswara|terampil|mahir|penyelia|ahli pertama|ahli muda|ahli madya|ahli utama)\b/.test(
        jab,
      );

    if (/\bpelaksana\b/.test(jab) && !jab.includes('fungsional') && !/\bjft?\b/.test(jab)) {
      return 'Pelaksana';
    }
    if (explicitFungsional) {
      return 'JF';
    }
    if (
      /\b(pelaksana|pengadministrasi|pengolah|pramu|pengemudi|sekretaris|operator|petugas|pppk|ppnpn|tenaga)\b/.test(
        jab,
      )
    ) {
      return 'Pelaksana';
    }
    return 'Pelaksana';
  }

  return null;
}

export function classifyPegawaiPendidikan(rawPendidikan?: string): PendidikanCategory | null {
  const val = String(rawPendidikan || '')
    .trim()
    .toLowerCase()
    .replace(/\s+/g, ' ');
  if (!val || val === '-') return null;

  // Cek urutan spesifik: S3 -> S2 -> D-IV/S1 -> D-III -> D-I -> SMA
  if (/\b(s[\s.-]?3|strata[\s-]?3|doktor|ph\.?\s*d)\b/.test(val)) {
    return 'S3';
  }
  if (
    /\b(s[\s.-]?2|strata[\s-]?2|magister|master|m\.?\s*(ak|si|e|h|m|kom|ap|pd|sc|ba|stat|hum|kn|p))\b/.test(
      val,
    )
  ) {
    return 'S2';
  }
  if (
    /\b(d[\s.-]?(iv|4)|diploma[\s-]?(iv|4)|div|s[\s.-]?1|strata[\s-]?1|sarjana|s\.?\s*(e|ak|h|kom|sos|psi|si|ap|pd|t|stat|ip|pt|tr|hum|farm|ked))\b/.test(
      val,
    ) ||
    val.includes('d-iv') ||
    val.includes('d4')
  ) {
    return 'D-IV/S1';
  }
  if (
    /\b(d[\s.-]?(iii|3)|diploma[\s-]?(iii|3)|diii|ahli[\s-]?madya|a\.?\s*md)\b/.test(val) ||
    val.includes('d-iii') ||
    val.includes('d3')
  ) {
    return 'D-III';
  }
  if (
    /\b(d[\s.-]?(i|1)|diploma[\s-]?(i|1)|di)\b/.test(val) ||
    val.includes('d-i') ||
    val === 'd1'
  ) {
    return 'D-I';
  }
  if (
    /\b(sma|smk|slta|ma|man|stm|smea|smu|smip|sederajat|paket[\s-]?c|spmk)\b/.test(val)
  ) {
    return 'SMA';
  }

  return null;
}

export function classifyPegawaiPangkat(rawPangkat?: string): PangkatCategory | null {
  const val = String(rawPangkat || '')
    .trim()
    .toLowerCase()
    .replace(/\s+/g, ' ');
  if (!val || val === '-') return null;

  // Cek IV -> III -> II agar tidak bentrok substring romawi
  if (
    /\b(iv\s*[/.\s-]?[a-e]|gol(ongan)?\s*(iv|4)\b|pembina|4\s*[/.\s-]?[a-e])\b/.test(val) ||
    /\(iv\//.test(val)
  ) {
    return 'Gol IV';
  }
  if (
    /\b(iii\s*[/.\s-]?[a-d]|gol(ongan)?\s*(iii|3)\b|penata|3\s*[/.\s-]?[a-d])\b/.test(val) ||
    /\(iii\//.test(val)
  ) {
    return 'Gol III';
  }
  if (
    /\b(ii\s*[/.\s-]?[a-d]|gol(ongan)?\s*(ii|2)\b|pengatur|2\s*[/.\s-]?[a-d])\b/.test(val) ||
    /\(ii\//.test(val)
  ) {
    return 'Gol II';
  }

  return null;
}

export function extractPegawaiBirthYear(tanggalLahir?: string, nip?: string): number | null {
  const rawDate = String(tanggalLahir || '').trim();
  if (rawDate) {
    const isoMatch = rawDate.match(/^(\d{4})[-/]/);
    if (isoMatch) {
      const yr = Number(isoMatch[1]);
      if (yr >= 1940 && yr <= 2015) return yr;
    }
    const dmyMatch = rawDate.match(/[-/.](\d{4})$/);
    if (dmyMatch) {
      const yr = Number(dmyMatch[1]);
      if (yr >= 1940 && yr <= 2015) return yr;
    }
    const anyYear = rawDate.match(/\b(19\d{2}|20[01]\d)\b/);
    if (anyYear) {
      const yr = Number(anyYear[1]);
      if (yr >= 1940 && yr <= 2015) return yr;
    }
  }

  // Fallback: 4 digit awal NIP PNS 18 digit merupakan tahun lahir (YYYYMMDD...)
  const digits = String(nip || '').replace(/\D/g, '');
  if (digits.length >= 18) {
    const yr = Number(digits.slice(0, 4));
    if (yr >= 1940 && yr <= 2015) return yr;
  }

  return null;
}

export function classifyPegawaiGenerasi(
  tanggalLahir?: string,
  nip?: string,
): GenerasiCategory | null {
  const birthYear = extractPegawaiBirthYear(tanggalLahir, nip);
  if (!birthYear) return null;

  if (birthYear <= 1964) return 'Baby Boomer';
  if (birthYear <= 1980) return 'Gen X';
  if (birthYear <= 1996) return 'Milenial';
  return 'Gen Z';
}

export function computePegawaiDemographics(records: PegawaiRecord[]): PegawaiDemographics {
  const total = records.length;

  const genderCounts: Record<GenderCategory, number> = { Pria: 0, Wanita: 0 };
  let genderUnclassified = 0;

  const eselonCounts: Record<EselonCategory, number> = {
    II: 0,
    III: 0,
    IV: 0,
    JF: 0,
    Pelaksana: 0,
  };
  let eselonUnclassified = 0;

  const pendidikanCounts: Record<PendidikanCategory, number> = {
    SMA: 0,
    'D-I': 0,
    'D-III': 0,
    'D-IV/S1': 0,
    S2: 0,
    S3: 0,
  };
  let pendidikanUnclassified = 0;

  const pangkatCounts: Record<PangkatCategory, number> = {
    'Gol II': 0,
    'Gol III': 0,
    'Gol IV': 0,
  };
  let pangkatOther = 0;

  const generasiCounts: Record<GenerasiCategory, number> = {
    'Baby Boomer': 0,
    'Gen X': 0,
    Milenial: 0,
    'Gen Z': 0,
  };
  let generasiUnclassified = 0;
  let ageSum = 0;
  let ageCount = 0;
  const currentYear = new Date().getFullYear();

  for (const row of records) {
    const g = classifyPegawaiGender(row.nip);
    if (g) genderCounts[g] += 1;
    else genderUnclassified += 1;

    const es = classifyPegawaiEselon(row.eselon, row.jabatan);
    if (es) eselonCounts[es] += 1;
    else eselonUnclassified += 1;

    const pd = classifyPegawaiPendidikan(row.pendidikanTerakhir);
    if (pd) pendidikanCounts[pd] += 1;
    else pendidikanUnclassified += 1;

    const pg = classifyPegawaiPangkat(row.pangkatGol);
    if (pg) pangkatCounts[pg] += 1;
    else pangkatOther += 1;

    const birthYear = extractPegawaiBirthYear(row.tanggalLahir, row.nip);
    const gen = classifyPegawaiGenerasi(row.tanggalLahir, row.nip);
    if (gen) generasiCounts[gen] += 1;
    else generasiUnclassified += 1;

    if (birthYear && currentYear >= birthYear) {
      ageSum += currentYear - birthYear;
      ageCount += 1;
    }
  }

  const genderClassifiedTotal = genderCounts.Pria + genderCounts.Wanita;
  const gender: DemographicBucket<GenderCategory>[] = [
    {
      key: 'Pria',
      label: 'Pria',
      count: genderCounts.Pria,
      percent: pct(genderCounts.Pria, genderClassifiedTotal || total),
    },
    {
      key: 'Wanita',
      label: 'Wanita',
      count: genderCounts.Wanita,
      percent: pct(genderCounts.Wanita, genderClassifiedTotal || total),
    },
  ];

  const eselonMeta: Array<{ key: EselonCategory; label: string }> = [
    { key: 'II', label: 'Eselon II' },
    { key: 'III', label: 'Eselon III' },
    { key: 'IV', label: 'Eselon IV' },
    { key: 'JF', label: 'JF (Fungsional)' },
    { key: 'Pelaksana', label: 'Pelaksana' },
  ];
  const eselon: DemographicBucket<EselonCategory>[] = eselonMeta.map((item) => ({
    key: item.key,
    label: item.label,
    count: eselonCounts[item.key],
    percent: pct(eselonCounts[item.key], total),
  }));

  const pendidikanOrder: PendidikanCategory[] = ['SMA', 'D-I', 'D-III', 'D-IV/S1', 'S2', 'S3'];
  const pendidikan: DemographicBucket<PendidikanCategory>[] = pendidikanOrder.map((key) => ({
    key,
    label: key,
    count: pendidikanCounts[key],
    percent: pct(pendidikanCounts[key], total),
  }));

  const pangkatOrder: PangkatCategory[] = ['Gol II', 'Gol III', 'Gol IV'];
  const pangkat: DemographicBucket<PangkatCategory>[] = pangkatOrder.map((key) => ({
    key,
    label: key,
    count: pangkatCounts[key],
    percent: pct(pangkatCounts[key], total),
  }));

  const generasiClassifiedTotal =
    generasiCounts['Baby Boomer'] +
    generasiCounts['Gen X'] +
    generasiCounts.Milenial +
    generasiCounts['Gen Z'];

  const generasiMeta: Array<{ key: GenerasiCategory; label: string; yearRange: string }> = [
    { key: 'Baby Boomer', label: 'Baby Boomer', yearRange: '≤ 1964' },
    { key: 'Gen X', label: 'Gen X', yearRange: '1965–1980' },
    { key: 'Milenial', label: 'Milenial (Gen Y)', yearRange: '1981–1996' },
    { key: 'Gen Z', label: 'Gen Z', yearRange: '≥ 1997' },
  ];
  const generasi: GenerasiBucket[] = generasiMeta.map((item) => ({
    key: item.key,
    label: item.label,
    yearRange: item.yearRange,
    count: generasiCounts[item.key],
    percent: pct(generasiCounts[item.key], generasiClassifiedTotal || total),
  }));

  const dominantPendidikan =
    [...pendidikan].filter((b) => b.count > 0).sort((a, b) => b.count - a.count)[0] || null;
  const dominantPangkat =
    [...pangkat].filter((b) => b.count > 0).sort((a, b) => b.count - a.count)[0] || null;
  const dominantEselon =
    [...eselon].filter((b) => b.count > 0).sort((a, b) => b.count - a.count)[0] || null;
  const dominantGenerasi =
    [...generasi].filter((b) => b.count > 0).sort((a, b) => b.count - a.count)[0] || null;
  const avgAge = ageCount > 0 ? Number((ageSum / ageCount).toFixed(1)) : null;

  const sarjanaPlusCount =
    pendidikanCounts['D-IV/S1'] + pendidikanCounts.S2 + pendidikanCounts.S3;
  const strukturalCount = eselonCounts.II + eselonCounts.III + eselonCounts.IV;

  return {
    total,
    gender,
    genderClassifiedTotal,
    genderUnclassified,
    eselon,
    eselonUnclassified,
    pendidikan,
    pendidikanUnclassified,
    pangkat,
    pangkatOther,
    generasi,
    generasiClassifiedTotal,
    generasiUnclassified,
    insights: {
      dominantPendidikan,
      dominantPangkat,
      dominantEselon,
      dominantGenerasi,
      avgAge,
      sarjanaPlusCount,
      sarjanaPlusPct: pct(sarjanaPlusCount, total),
      strukturalCount,
      strukturalPct: pct(strukturalCount, total),
    },
  };
}

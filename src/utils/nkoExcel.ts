import * as XLSX from 'xlsx';
import type { NkoPerspectiveScores, NkoRecord, NkoTriwulan, NkoUnitJenis } from '../types/pintu';

export const NKO_TRIWULAN_OPTIONS: NkoTriwulan[] = ['TW I', 'TW II', 'TW III', 'TW IV'];
export const NKO_UNIT_JENIS_OPTIONS: NkoUnitJenis[] = ['Kanwil', 'KPPN'];

export const NKO_MAX_SCORE = 120;
export const NKO_PERSPECTIVE_MAX: Record<keyof NkoPerspectiveScores, number> = {
  stakeholder: 36,
  customer: 24,
  internalProcess: 30,
  learningGrowth: 30,
};

export const DEFAULT_KANWIL_UNIT_NAME = 'Kanwil DJPb Provinsi Lampung';
export const DEFAULT_KPPN_SUGGESTIONS: string[] = [
  'KPPN Bandar Lampung',
  'KPPN Metro',
  'KPPN Kotabumi',
  'KPPN Liwa',
];

export interface NkoPredikatMeta {
  label: 'Istimewa' | 'Sangat Baik' | 'Baik' | 'Cukup' | 'Kurang';
  badgeClass: string;
  textClass: string;
  barClass: string;
}

export interface ParsedNkoRow {
  rowNumber: number;
  record: NkoRecord | null;
  rawPreview: {
    tahun: string;
    triwulan: string;
    jenisUnit: string;
    namaUnit: string;
    skorNko: string;
    target: string;
    stakeholder: string;
    customer: string;
    internalProcess: string;
    learningGrowth: string;
    catatan: string;
  };
  errors: string[];
  isValid: boolean;
}

export interface ParsedNkoImportResult {
  rows: ParsedNkoRow[];
  validRecords: NkoRecord[];
  errorCount: number;
  sheetName: string;
}

const TW_ORDER: Record<NkoTriwulan, number> = {
  'TW I': 1,
  'TW II': 2,
  'TW III': 3,
  'TW IV': 4,
};

export function getTriwulanOrder(tw: NkoTriwulan): number {
  return TW_ORDER[tw] || 0;
}

export function computeNkoPredikat(score: number): NkoPredikatMeta {
  if (score >= 110) {
    return {
      label: 'Istimewa',
      badgeClass:
        'bg-emerald-50 text-emerald-800 ring-1 ring-emerald-200 dark:bg-emerald-950/50 dark:text-emerald-200 dark:ring-emerald-700/60',
      textClass: 'text-emerald-700 dark:text-emerald-300',
      barClass: 'bg-emerald-600 dark:bg-emerald-400',
    };
  }
  if (score >= 100) {
    return {
      label: 'Sangat Baik',
      badgeClass:
        'bg-sky-50 text-sky-800 ring-1 ring-sky-200 dark:bg-sky-950/50 dark:text-sky-200 dark:ring-sky-700/60',
      textClass: 'text-sky-700 dark:text-sky-300',
      barClass: 'bg-pintu-primary dark:bg-sky-400',
    };
  }
  if (score >= 90) {
    return {
      label: 'Baik',
      badgeClass:
        'bg-indigo-50 text-indigo-800 ring-1 ring-indigo-200 dark:bg-indigo-950/50 dark:text-indigo-200 dark:ring-indigo-700/60',
      textClass: 'text-indigo-700 dark:text-indigo-300',
      barClass: 'bg-indigo-600 dark:bg-indigo-400',
    };
  }
  if (score >= 80) {
    return {
      label: 'Cukup',
      badgeClass:
        'bg-amber-50 text-amber-800 ring-1 ring-amber-200 dark:bg-amber-950/50 dark:text-amber-200 dark:ring-amber-700/60',
      textClass: 'text-amber-700 dark:text-amber-300',
      barClass: 'bg-amber-500 dark:bg-amber-400',
    };
  }
  return {
    label: 'Kurang',
    badgeClass:
      'bg-rose-50 text-rose-800 ring-1 ring-rose-200 dark:bg-rose-950/50 dark:text-rose-200 dark:ring-rose-700/60',
    textClass: 'text-rose-700 dark:text-rose-300',
    barClass: 'bg-rose-600 dark:bg-rose-400',
  };
}

export function formatNkoScore(val: number | null | undefined): string {
  if (val === null || val === undefined || !Number.isFinite(val)) return '—';
  return val.toLocaleString('id-ID', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

export function parseFlexibleNumber(raw: unknown): number | null {
  if (raw === null || raw === undefined || raw === '') return null;
  if (typeof raw === 'number') {
    return Number.isFinite(raw) ? Math.round(raw * 100) / 100 : null;
  }
  let s = String(raw).trim();
  if (!s || s === '-' || s === '—') return null;
  s = s.replace(/%/g, '').replace(/\s+/g, '');
  // Handle Indonesian/European format (1.234,56 or 108,45) vs dot decimal (108.45)
  if (s.includes(',') && s.includes('.')) {
    if (s.lastIndexOf(',') > s.lastIndexOf('.')) {
      s = s.replace(/\./g, '').replace(',', '.');
    } else {
      s = s.replace(/,/g, '');
    }
  } else if (s.includes(',')) {
    s = s.replace(',', '.');
  }
  const num = Number(s);
  if (!Number.isFinite(num)) return null;
  return Math.round(num * 100) / 100;
}

export function normalizeTriwulan(raw: unknown): NkoTriwulan | null {
  const s = String(raw || '')
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!s) return null;
  if (
    s === 'TW I' ||
    s === 'TWI' ||
    s === 'TW 1' ||
    s === 'TW1' ||
    s === 'TRIWULAN I' ||
    s === 'TRIWULAN 1' ||
    s === 'Q1' ||
    s === '1'
  ) {
    return 'TW I';
  }
  if (
    s === 'TW II' ||
    s === 'TWII' ||
    s === 'TW 2' ||
    s === 'TW2' ||
    s === 'TRIWULAN II' ||
    s === 'TRIWULAN 2' ||
    s === 'Q2' ||
    s === '2'
  ) {
    return 'TW II';
  }
  if (
    s === 'TW III' ||
    s === 'TWIII' ||
    s === 'TW 3' ||
    s === 'TW3' ||
    s === 'TRIWULAN III' ||
    s === 'TRIWULAN 3' ||
    s === 'Q3' ||
    s === '3'
  ) {
    return 'TW III';
  }
  if (
    s === 'TW IV' ||
    s === 'TWIV' ||
    s === 'TW 4' ||
    s === 'TW4' ||
    s === 'TRIWULAN IV' ||
    s === 'TRIWULAN 4' ||
    s === 'Q4' ||
    s === '4'
  ) {
    return 'TW IV';
  }
  return null;
}

export function normalizeJenisUnit(raw: unknown): NkoUnitJenis | null {
  const s = String(raw || '')
    .toLowerCase()
    .trim();
  if (!s) return null;
  if (s.includes('kanwil')) return 'Kanwil';
  if (s.includes('kppn')) return 'KPPN';
  return null;
}

export function makeNkoCompositeKey(
  rec: Pick<NkoRecord, 'tahun' | 'triwulan' | 'jenisUnit' | 'namaUnit'>,
): string {
  return `${rec.tahun}|${rec.triwulan}|${rec.jenisUnit}|${rec.namaUnit.trim().toLowerCase()}`;
}

export function makeNkoRecordId(
  rec: Pick<NkoRecord, 'tahun' | 'triwulan' | 'jenisUnit' | 'namaUnit'>,
): string {
  const twSlug = rec.triwulan.replace(/\s+/g, '');
  const unitSlug = rec.namaUnit
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 24);
  return `NKO-${rec.tahun}-${twSlug}-${rec.jenisUnit.toUpperCase()}-${unitSlug || 'UNIT'}`;
}

export function sanitizeNkoRecords(raw: unknown): NkoRecord[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Map<string, NkoRecord>();
  for (let i = 0; i < raw.length; i++) {
    const item = raw[i];
    if (!item || typeof item !== 'object') continue;
    const obj = item as Partial<NkoRecord> & { perspektif?: Partial<NkoPerspectiveScores> };
    const tahunNum = Number(obj.tahun);
    const triwulan = normalizeTriwulan(obj.triwulan);
    const jenisUnit = normalizeJenisUnit(obj.jenisUnit);
    const namaUnit = String(obj.namaUnit || '').trim().slice(0, 100);
    const skorNko = parseFlexibleNumber(obj.skorNko);
    if (
      !Number.isInteger(tahunNum) ||
      tahunNum < 2000 ||
      tahunNum > 2100 ||
      !triwulan ||
      !jenisUnit ||
      !namaUnit ||
      skorNko === null ||
      skorNko < 0 ||
      skorNko > NKO_MAX_SCORE
    ) {
      continue;
    }
    const rawTarget = parseFlexibleNumber(obj.target);
    const target = rawTarget !== null && rawTarget > 0 && rawTarget <= NKO_MAX_SCORE ? rawTarget : 100;
    const rawPersp: Partial<NkoPerspectiveScores> =
      obj.perspektif && typeof obj.perspektif === 'object' ? obj.perspektif : {};
    const clampPersp = (v: unknown, max: number): number | null => {
      const n = parseFlexibleNumber(v);
      if (n === null || n < 0 || n > max) return null;
      return n;
    };
    const catatan = String(obj.catatan || '').trim().slice(0, 240);
    const rec: NkoRecord = {
      id: String(obj.id || makeNkoRecordId({ tahun: tahunNum, triwulan, jenisUnit, namaUnit })).trim(),
      tahun: tahunNum,
      triwulan,
      jenisUnit,
      namaUnit,
      skorNko,
      target,
      perspektif: {
        stakeholder: clampPersp(rawPersp.stakeholder, NKO_PERSPECTIVE_MAX.stakeholder),
        customer: clampPersp(rawPersp.customer, NKO_PERSPECTIVE_MAX.customer),
        internalProcess: clampPersp(rawPersp.internalProcess, NKO_PERSPECTIVE_MAX.internalProcess),
        learningGrowth: clampPersp(rawPersp.learningGrowth, NKO_PERSPECTIVE_MAX.learningGrowth),
      },
      ...(catatan ? { catatan } : {}),
      updatedAt: String(obj.updatedAt || new Date().toISOString()),
    };
    seen.set(makeNkoCompositeKey(rec), rec);
  }
  return sortNkoRecords(Array.from(seen.values()));
}

export function sortNkoRecords(records: NkoRecord[]): NkoRecord[] {
  return [...records].sort((a, b) => {
    if (b.tahun !== a.tahun) return b.tahun - a.tahun;
    const twDiff = getTriwulanOrder(b.triwulan) - getTriwulanOrder(a.triwulan);
    if (twDiff !== 0) return twDiff;
    if (a.jenisUnit !== b.jenisUnit) return a.jenisUnit === 'Kanwil' ? -1 : 1;
    if (b.skorNko !== a.skorNko) return b.skorNko - a.skorNko;
    return a.namaUnit.localeCompare(b.namaUnit, 'id');
  });
}

export function upsertNkoRecords(
  existing: NkoRecord[],
  incoming: NkoRecord[],
): { merged: NkoRecord[]; added: number; updated: number } {
  const map = new Map<string, NkoRecord>();
  for (const r of existing) {
    map.set(makeNkoCompositeKey(r), r);
  }
  let added = 0;
  let updated = 0;
  for (const r of incoming) {
    const key = makeNkoCompositeKey(r);
    if (map.has(key)) {
      const prev = map.get(key)!;
      map.set(key, { ...r, id: prev.id || r.id, updatedAt: new Date().toISOString() });
      updated += 1;
    } else {
      map.set(key, { ...r, updatedAt: r.updatedAt || new Date().toISOString() });
      added += 1;
    }
  }
  return {
    merged: sortNkoRecords(Array.from(map.values())),
    added,
    updated,
  };
}

function normalizeHeader(raw: unknown): string {
  return String(raw || '')
    .toLowerCase()
    .replace(/[^a-z0-9]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

interface ColumnMap {
  tahun: number;
  triwulan: number;
  jenisUnit: number;
  namaUnit: number;
  skorNko: number;
  target: number;
  stakeholder: number;
  customer: number;
  internalProcess: number;
  learningGrowth: number;
  catatan: number;
}

function detectHeaderRow(matrix: unknown[][]): { headerIndex: number; cols: ColumnMap } | null {
  const maxScan = Math.min(matrix.length, 10);
  for (let r = 0; r < maxScan; r++) {
    const row = Array.isArray(matrix[r]) ? matrix[r] : [];
    const cols: ColumnMap = {
      tahun: -1,
      triwulan: -1,
      jenisUnit: -1,
      namaUnit: -1,
      skorNko: -1,
      target: -1,
      stakeholder: -1,
      customer: -1,
      internalProcess: -1,
      learningGrowth: -1,
      catatan: -1,
    };
    for (let c = 0; c < row.length; c++) {
      const h = normalizeHeader(row[c]);
      if (!h) continue;
      if (cols.tahun === -1 && (h === 'tahun' || h === 'year' || h.includes('tahun anggaran'))) {
        cols.tahun = c;
      } else if (cols.triwulan === -1 && (h.includes('triwulan') || h === 'tw' || h.includes('kuartal') || h === 'quarter')) {
        cols.triwulan = c;
      } else if (cols.jenisUnit === -1 && (h.includes('jenis unit') || h === 'jenis' || h === 'tipe unit' || h === 'level')) {
        cols.jenisUnit = c;
      } else if (cols.namaUnit === -1 && (h.includes('nama unit') || h === 'unit' || h.includes('satker') || h.includes('kantor'))) {
        cols.namaUnit = c;
      } else if (cols.skorNko === -1 && (h.includes('skor nko') || h === 'nko' || h.includes('nilai nko') || h === 'nilai kinerja')) {
        cols.skorNko = c;
      } else if (cols.target === -1 && h.includes('target')) {
        cols.target = c;
      } else if (cols.stakeholder === -1 && h.includes('stakeholder')) {
        cols.stakeholder = c;
      } else if (cols.customer === -1 && (h.includes('customer') || h.includes('pelanggan'))) {
        cols.customer = c;
      } else if (
        cols.internalProcess === -1 &&
        (h.includes('internal process') || h.includes('internal') || h.includes('proses internal'))
      ) {
        cols.internalProcess = c;
      } else if (
        cols.learningGrowth === -1 &&
        (h.includes('learning') || h.includes('growth') || h.includes('pembelajaran'))
      ) {
        cols.learningGrowth = c;
      } else if (cols.catatan === -1 && (h.includes('catatan') || h.includes('keterangan') || h.includes('notes'))) {
        cols.catatan = c;
      }
    }
    if (cols.tahun !== -1 && cols.triwulan !== -1 && cols.skorNko !== -1 && cols.namaUnit !== -1) {
      return { headerIndex: r, cols };
    }
  }
  return null;
}

export function parseNkoWorkbookBuffer(buffer: ArrayBuffer | Uint8Array): ParsedNkoImportResult {
  const wb = XLSX.read(buffer, { type: 'array' });
  const preferredSheet =
    wb.SheetNames.find((n) => n.toLowerCase().includes('data_nko') || n.toLowerCase().includes('nko')) ||
    wb.SheetNames[0];
  if (!preferredSheet) {
    throw new Error('File Excel tidak memiliki sheet yang dapat dibaca.');
  }
  const sheet = wb.Sheets[preferredSheet];
  const matrix = XLSX.utils.sheet_to_json<unknown[]>(sheet, { header: 1, defval: '' });
  const detected = detectHeaderRow(matrix);
  if (!detected) {
    throw new Error(
      'Format kolom tidak dikenali. Gunakan template Excel NKO dengan kolom minimal: Tahun, Triwulan, Jenis Unit, Nama Unit, dan Skor NKO.',
    );
  }

  const { headerIndex, cols } = detected;
  const rows: ParsedNkoRow[] = [];
  const validRecords: NkoRecord[] = [];
  let errorCount = 0;

  for (let i = headerIndex + 1; i < matrix.length; i++) {
    const rawRow = Array.isArray(matrix[i]) ? matrix[i] : [];
    const getCell = (idx: number) => (idx >= 0 && idx < rawRow.length ? rawRow[idx] : '');
    const isEmpty = [
      getCell(cols.tahun),
      getCell(cols.triwulan),
      getCell(cols.jenisUnit),
      getCell(cols.namaUnit),
      getCell(cols.skorNko),
    ].every((v) => String(v ?? '').trim() === '');
    if (isEmpty) continue;

    const rawPreview = {
      tahun: String(getCell(cols.tahun) ?? '').trim(),
      triwulan: String(getCell(cols.triwulan) ?? '').trim(),
      jenisUnit: String(getCell(cols.jenisUnit) ?? '').trim(),
      namaUnit: String(getCell(cols.namaUnit) ?? '').trim(),
      skorNko: String(getCell(cols.skorNko) ?? '').trim(),
      target: cols.target >= 0 ? String(getCell(cols.target) ?? '').trim() : '',
      stakeholder: cols.stakeholder >= 0 ? String(getCell(cols.stakeholder) ?? '').trim() : '',
      customer: cols.customer >= 0 ? String(getCell(cols.customer) ?? '').trim() : '',
      internalProcess: cols.internalProcess >= 0 ? String(getCell(cols.internalProcess) ?? '').trim() : '',
      learningGrowth: cols.learningGrowth >= 0 ? String(getCell(cols.learningGrowth) ?? '').trim() : '',
      catatan: cols.catatan >= 0 ? String(getCell(cols.catatan) ?? '').trim() : '',
    };

    const errors: string[] = [];
    const tahunNum = Number(rawPreview.tahun.replace(/[^0-9]/g, ''));
    if (!Number.isInteger(tahunNum) || tahunNum < 2000 || tahunNum > 2100) {
      errors.push('Tahun harus berupa angka 4 digit (2000–2100).');
    }

    const triwulan = normalizeTriwulan(getCell(cols.triwulan));
    if (!triwulan) {
      errors.push('Triwulan harus TW I, TW II, TW III, atau TW IV.');
    }

    const namaUnit = rawPreview.namaUnit.slice(0, 100);
    if (!namaUnit) {
      errors.push('Nama Unit wajib diisi.');
    }

    let jenisUnit = normalizeJenisUnit(getCell(cols.jenisUnit));
    if (!jenisUnit && namaUnit) {
      jenisUnit = normalizeJenisUnit(namaUnit);
    }
    if (!jenisUnit) {
      errors.push('Jenis Unit harus Kanwil atau KPPN.');
    }

    const skorNko = parseFlexibleNumber(getCell(cols.skorNko));
    if (skorNko === null || skorNko < 0 || skorNko > NKO_MAX_SCORE) {
      errors.push(`Skor NKO harus angka antara 0 hingga ${NKO_MAX_SCORE}.`);
    }

    const parsedTarget = cols.target >= 0 ? parseFlexibleNumber(getCell(cols.target)) : null;
    const target =
      parsedTarget !== null
        ? parsedTarget > 0 && parsedTarget <= NKO_MAX_SCORE
          ? parsedTarget
          : (errors.push(`Target harus antara 1 hingga ${NKO_MAX_SCORE}.`), 100)
        : 100;

    const parseOptionalPersp = (idx: number, label: string, max: number): number | null => {
      if (idx < 0) return null;
      const cell = getCell(idx);
      if (String(cell ?? '').trim() === '' || String(cell ?? '').trim() === '-') return null;
      const val = parseFlexibleNumber(cell);
      if (val === null || val < 0 || val > max) {
        errors.push(`Skor perspektif ${label} harus angka 0–${max} atau dikosongkan.`);
        return null;
      }
      return val;
    };

    const stakeholder = parseOptionalPersp(
      cols.stakeholder,
      'Stakeholder',
      NKO_PERSPECTIVE_MAX.stakeholder,
    );
    const customer = parseOptionalPersp(
      cols.customer,
      'Customer',
      NKO_PERSPECTIVE_MAX.customer,
    );
    const internalProcess = parseOptionalPersp(
      cols.internalProcess,
      'Internal Process',
      NKO_PERSPECTIVE_MAX.internalProcess,
    );
    const learningGrowth = parseOptionalPersp(
      cols.learningGrowth,
      'Learning and Growth',
      NKO_PERSPECTIVE_MAX.learningGrowth,
    );

    if (errors.length === 0 && triwulan && jenisUnit && skorNko !== null) {
      const record: NkoRecord = {
        id: makeNkoRecordId({ tahun: tahunNum, triwulan, jenisUnit, namaUnit }),
        tahun: tahunNum,
        triwulan,
        jenisUnit,
        namaUnit,
        skorNko,
        target,
        perspektif: {
          stakeholder,
          customer,
          internalProcess,
          learningGrowth,
        },
        ...(rawPreview.catatan ? { catatan: rawPreview.catatan.slice(0, 240) } : {}),
        updatedAt: new Date().toISOString(),
      };
      validRecords.push(record);
      rows.push({
        rowNumber: i + 1,
        record,
        rawPreview,
        errors: [],
        isValid: true,
      });
    } else {
      errorCount += 1;
      rows.push({
        rowNumber: i + 1,
        record: null,
        rawPreview,
        errors,
        isValid: false,
      });
    }
  }

  return {
    rows,
    validRecords,
    errorCount,
    sheetName: preferredSheet,
  };
}

export async function parseNkoImportFile(file: File): Promise<ParsedNkoImportResult> {
  const ext = file.name.toLowerCase();
  if (!ext.endsWith('.xlsx') && !ext.endsWith('.xls') && !ext.endsWith('.csv')) {
    throw new Error('Format file harus .xlsx, .xls, atau .csv.');
  }
  const buffer = await file.arrayBuffer();
  return parseNkoWorkbookBuffer(buffer);
}

export function downloadNkoTemplateXlsx(): void {
  const currentYear = new Date().getFullYear();
  const dataAoa = [
    [
      'Tahun',
      'Triwulan',
      'Jenis Unit',
      'Nama Unit',
      'Skor NKO',
      'Target',
      'Stakeholder',
      'Customer',
      'Internal Process',
      'Learning and Growth',
      'Catatan',
    ],
    [
      currentYear,
      'TW I',
      'Kanwil',
      DEFAULT_KANWIL_UNIT_NAME,
      108.45,
      100,
      32.8,
      21.6,
      27.15,
      26.9,
      'Contoh data — silakan ganti dengan nilai resmi',
    ],
    [
      currentYear,
      'TW I',
      'KPPN',
      'KPPN Bandar Lampung',
      109.8,
      100,
      33.2,
      21.9,
      27.5,
      27.2,
      'Contoh data KPPN',
    ],
    [
      currentYear,
      'TW I',
      'KPPN',
      'KPPN Metro',
      107.35,
      100,
      32.4,
      21.4,
      26.85,
      26.7,
      'Contoh data KPPN',
    ],
  ];

  const guideAoa = [
    ['PANDUAN PENGISIAN TEMPLATE NKO PINTU'],
    ['Kolom', 'Wajib', 'Keterangan / Contoh'],
    ['Tahun', 'Ya', 'Angka 4 digit, misal: 2025 atau 2026'],
    ['Triwulan', 'Ya', 'Pilih salah satu: TW I, TW II, TW III, TW IV'],
    ['Jenis Unit', 'Ya', 'Pilih salah satu: Kanwil atau KPPN'],
    ['Nama Unit', 'Ya', 'Contoh: Kanwil DJPb Provinsi Lampung / KPPN Bandar Lampung'],
    ['Skor NKO', 'Ya', 'Angka 0–120 (desimal boleh titik 108.45 atau koma 108,45)'],
    ['Target', 'Tidak', 'Angka >0–120; default 100 apabila dikosongkan'],
    ['Stakeholder', 'Tidak', 'Skor perspektif Stakeholder (maks. 36)'],
    ['Customer', 'Tidak', 'Skor perspektif Customer (maks. 24)'],
    ['Internal Process', 'Tidak', 'Skor perspektif Internal Process (maks. 30)'],
    ['Learning and Growth', 'Tidak', 'Skor perspektif Learning and Growth (maks. 30)'],
    ['Catatan', 'Tidak', 'Keterangan singkat capaian (maks. 240 karakter)'],
    [''],
    ['Catatan Impor:'],
    ['Nilai maksimal total NKO adalah 120 (36 + 24 + 30 + 30).'],
    ['Data dengan kombinasi Tahun + Triwulan + Jenis Unit + Nama Unit yang sama akan diperbarui (upsert).'],
  ];

  const wb = XLSX.utils.book_new();
  const wsData = XLSX.utils.aoa_to_sheet(dataAoa);
  wsData['!cols'] = [
    { wch: 8 },
    { wch: 10 },
    { wch: 12 },
    { wch: 28 },
    { wch: 12 },
    { wch: 10 },
    { wch: 14 },
    { wch: 14 },
    { wch: 17 },
    { wch: 20 },
    { wch: 36 },
  ];
  XLSX.utils.book_append_sheet(wb, wsData, 'Data_NKO');

  const wsGuide = XLSX.utils.aoa_to_sheet(guideAoa);
  wsGuide['!cols'] = [{ wch: 24 }, { wch: 10 }, { wch: 62 }];
  XLSX.utils.book_append_sheet(wb, wsGuide, 'Panduan');

  XLSX.writeFile(wb, 'Template_NKO_PINTU.xlsx');
}

export function exportNkoXlsx(records: NkoRecord[]): void {
  const sorted = sortNkoRecords(records);
  const rows = sorted.map((r) => ({
    Tahun: r.tahun,
    Triwulan: r.triwulan,
    'Jenis Unit': r.jenisUnit,
    'Nama Unit': r.namaUnit,
    'Skor NKO': r.skorNko,
    Target: r.target,
    Predikat: computeNkoPredikat(r.skorNko).label,
    Stakeholder: r.perspektif.stakeholder ?? '',
    Customer: r.perspektif.customer ?? '',
    'Internal Process': r.perspektif.internalProcess ?? '',
    'Learning and Growth': r.perspektif.learningGrowth ?? '',
    Catatan: r.catatan || '',
  }));
  const wb = XLSX.utils.book_new();
  const ws = XLSX.utils.json_to_sheet(rows);
  ws['!cols'] = [
    { wch: 8 },
    { wch: 10 },
    { wch: 12 },
    { wch: 28 },
    { wch: 12 },
    { wch: 10 },
    { wch: 14 },
    { wch: 14 },
    { wch: 14 },
    { wch: 17 },
    { wch: 20 },
    { wch: 34 },
  ];
  XLSX.utils.book_append_sheet(wb, ws, 'Data_NKO');
  XLSX.writeFile(wb, `Data_NKO_PINTU_${new Date().toISOString().slice(0, 10)}.xlsx`);
}

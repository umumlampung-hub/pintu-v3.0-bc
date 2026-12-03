import * as XLSX from 'xlsx';
import * as pdfjsLib from 'pdfjs-dist/legacy/build/pdf.mjs';
import type {
  JenisBelanjaKode,
  JenisRevisiBelanja,
  PaguBelanjaItem,
  RencanaBelanja,
  RevisiBelanja,
  UnitKerja,
} from '../types/pintu';
import { getSignedRevisiNominal, resolveJenisBelanjaKode } from './budget';

if (typeof window !== 'undefined' && pdfjsLib.GlobalWorkerOptions) {
  pdfjsLib.GlobalWorkerOptions.workerSrc = new URL(
    'pdfjs-dist/legacy/build/pdf.worker.min.mjs',
    import.meta.url,
  ).href;
}

export type PokImportMode = 'rencana' | 'revisi';
export type PokRevisiInterpretMode = 'compare-pagu' | 'direct-delta';

export interface PokColumnMapping {
  uraian?: string;
  akun?: string;
  namaAkun?: string;
  unit?: string;
  jenisBelanja?: string;
  paguAwal?: string;
  paguRevisi?: string;
  targetRealisasi?: string;
  jenisRevisi?: string;
  keterangan?: string;
}

export interface ParsedPokRow {
  rowNumber: number;
  selected: boolean;
  valid: boolean;
  statusNote: string;
  unitId: string;
  unitLabel: string;
  jenisBelanja: JenisBelanjaKode;
  akunKode: string;
  akunBelanja: string;
  uraian: string;
  paguAwal: number;
  paguRevisi: number;
  targetRealisasi: number;
  jenisRevisi: JenisRevisiBelanja;
  nominalRevisi: number;
  keterangan: string;
}

export interface PokParseResult {
  sheetName: string;
  sheetNames: string[];
  headerRowIndex: number;
  detectedColumns: PokColumnMapping;
  detectedMeta?: string;
  detectedTahun?: number;
  detectedBulan?: number;
  detectedNomorSpDipa?: string;
  rows: ParsedPokRow[];
}

export interface PokParseOptions {
  fileName: string;
  sheetName?: string;
  importMode: PokImportMode;
  revisiInterpretMode: PokRevisiInterpretMode;
  preserveAllPositiveAccounts?: boolean;
  defaultUnitId: string;
  defaultTargetPct: number;
  tahun: number;
  unitKerja: UnitKerja[];
  existingRencana: RencanaBelanja[];
  existingPagu?: PaguBelanjaItem[];
  existingRevisi?: RevisiBelanja[];
}

export interface ParsedFaRealisasiRow {
  rowNumber: number;
  selected: boolean;
  valid: boolean;
  statusNote: string;
  unitId: string;
  unitLabel: string;
  rencanaId: string;
  matchType: 'exact-pagu' | 'exact-rencana' | 'akun-only' | 'default';
  jenisBelanja: JenisBelanjaKode;
  akunKode: string;
  akunBelanja: string;
  uraian: string;
  nominalRealisasi: number;
  itemDetails: string[];
  keterangan: string;
}

export interface FaRealisasiParseResult {
  sheetName: string;
  detectedMeta?: string;
  detectedTahun?: number;
  detectedBulan?: number;
  pdfReportedGrandTotal?: number;
  skippedZeroCount: number;
  rows: ParsedFaRealisasiRow[];
}

export interface FaRealisasiParseOptions {
  fileName: string;
  defaultUnitId: string;
  tahun: number;
  unitKerja: UnitKerja[];
  existingRencana: RencanaBelanja[];
  existingPagu?: PaguBelanjaItem[];
  existingRevisi?: RevisiBelanja[];
}

function normalizeHeader(value: unknown): string {
  return String(value ?? '')
    .toLowerCase()
    .replace(/[\r\n]+/g, ' ')
    .replace(/[^a-z0-9\s/+()-]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function normalizeText(value: unknown): string {
  return String(value ?? '')
    .replace(/[\r\n]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function extractAccountCode(raw: unknown): string {
  const str = normalizeText(raw);
  if (!str) return '';
  const sixDigit = str.match(/\b(5[123]\d{4})\b/);
  if (sixDigit) return sixDigit[1];
  const compact = str.replace(/\s+/g, '');
  const compactMatch = compact.match(/^(5[123]\d{4})/);
  if (compactMatch) return compactMatch[1];
  return '';
}

export function parseMoneyValue(raw: unknown): number | null {
  if (raw === null || raw === undefined || raw === '') return null;
  if (typeof raw === 'number') {
    return Number.isFinite(raw) ? Math.round(raw) : null;
  }
  let text = String(raw).trim();
  if (!text || text === '-' || text === '–' || text === '—') return null;

  let negative = false;
  if (/^\(.*\)$/.test(text)) {
    negative = true;
    text = text.slice(1, -1).trim();
  }
  if (/^[-−]/.test(text)) {
    negative = true;
    text = text.replace(/^[-−]\s*/, '');
  }

  text = text.replace(/rp/gi, '').replace(/\s+/g, '').replace(/[^0-9.,]/g, '');
  if (!text) return null;

  const hasDot = text.includes('.');
  const hasComma = text.includes(',');

  let numeric = 0;
  if (hasDot && hasComma) {
    const lastDot = text.lastIndexOf('.');
    const lastComma = text.lastIndexOf(',');
    if (lastComma > lastDot) {
      const cleaned = text.replace(/\./g, '').replace(',', '.');
      numeric = Number.parseFloat(cleaned);
    } else {
      const cleaned = text.replace(/,/g, '');
      numeric = Number.parseFloat(cleaned);
    }
  } else if (hasDot) {
    const parts = text.split('.');
    if (parts.length > 2 || (parts.length === 2 && parts[1].length === 3)) {
      numeric = Number.parseFloat(text.replace(/\./g, ''));
    } else {
      numeric = Number.parseFloat(text);
    }
  } else if (hasComma) {
    const parts = text.split(',');
    if (parts.length > 2 || (parts.length === 2 && parts[1].length === 3)) {
      numeric = Number.parseFloat(text.replace(/,/g, ''));
    } else {
      numeric = Number.parseFloat(text.replace(',', '.'));
    }
  } else {
    numeric = Number.parseFloat(text);
  }

  if (!Number.isFinite(numeric)) return null;
  const rounded = Math.round(numeric);
  return negative ? -Math.abs(rounded) : rounded;
}

function detectCsvDelimiter(text: string): string {
  const firstLines = text.split(/\r?\n/).slice(0, 8).join('\n');
  const semiCount = (firstLines.match(/;/g) || []).length;
  const commaCount = (firstLines.match(/,/g) || []).length;
  const tabCount = (firstLines.match(/\t/g) || []).length;
  if (tabCount > semiCount && tabCount > commaCount) return '\t';
  if (semiCount >= commaCount && semiCount > 0) return ';';
  return ',';
}

function matchColumnRole(
  headerNorm: string,
  candidates: string[],
  excludes: string[] = [],
): number {
  if (!headerNorm) return 0;
  if (excludes.some((ex) => headerNorm.includes(ex))) return 0;
  for (let i = 0; i < candidates.length; i++) {
    const cand = candidates[i];
    if (headerNorm === cand) return 100 - i;
    if (headerNorm.includes(cand)) return 60 - i;
  }
  return 0;
}

interface DetectedHeaderInfo {
  headerRowIndex: number;
  colIndices: {
    uraian: number;
    akun: number;
    namaAkun: number;
    unit: number;
    jenisBelanja: number;
    paguAwal: number;
    paguRevisi: number;
    targetRealisasi: number;
    jenisRevisi: number;
    keterangan: number;
  };
  detectedColumns: PokColumnMapping;
}

function detectHeaderInfo(matrix: unknown[][]): DetectedHeaderInfo {
  let bestScore = -1;
  let bestResult: DetectedHeaderInfo = {
    headerRowIndex: 0,
    colIndices: {
      uraian: -1,
      akun: -1,
      namaAkun: -1,
      unit: -1,
      jenisBelanja: -1,
      paguAwal: -1,
      paguRevisi: -1,
      targetRealisasi: -1,
      jenisRevisi: -1,
      keterangan: -1,
    },
    detectedColumns: {},
  };

  const maxScan = Math.min(matrix.length, 30);
  for (let r = 0; r < maxScan; r++) {
    const row = matrix[r] || [];
    const normCells = row.map((c) => normalizeHeader(c));
    if (normCells.filter(Boolean).length < 2) continue;

    const pickBestCol = (candidates: string[], excludes: string[] = [], blocked: Set<number>): number => {
      let bestCol = -1;
      let bestColScore = 0;
      for (let c = 0; c < normCells.length; c++) {
        if (blocked.has(c)) continue;
        const sc = matchColumnRole(normCells[c], candidates, excludes);
        if (sc > bestColScore) {
          bestColScore = sc;
          bestCol = c;
        }
      }
      return bestCol;
    };

    const blocked = new Set<number>();
    const akun = pickBestCol(
      ['akun belanja', 'kode akun', 'kd akun', 'kode mak', 'akun', 'mak', 'kode rekening', 'rekening'],
      ['nama akun', 'uraian akun'],
      blocked,
    );
    if (akun !== -1) blocked.add(akun);

    const namaAkun = pickBestCol(
      ['nama akun', 'uraian akun', 'deskripsi akun', 'nama rekening'],
      [],
      blocked,
    );
    if (namaAkun !== -1) blocked.add(namaAkun);

    const uraian = pickBestCol(
      [
        'nama kegiatan',
        'uraian kegiatan',
        'uraian output',
        'kegiatan / output',
        'kegiatan/output',
        'kegiatan',
        'uraian',
        'subkomponen',
        'komponen',
        'nama output',
        'output',
        'kro',
        'deskripsi',
      ],
      ['uraian akun', 'uraian revisi'],
      blocked,
    );
    if (uraian !== -1) blocked.add(uraian);

    const paguRevisi = pickBestCol(
      [
        'pagu revisi',
        'pagu menjadi',
        'menjadi',
        'nominal revisi',
        'nilai revisi',
        'revisi pagu',
        'selisih revisi',
        'selisih',
        'perubahan pagu',
        'revisi (+/-)',
        'revisi',
      ],
      ['jenis revisi', 'sifat revisi', 'nomor', 'tanggal', 'lock'],
      blocked,
    );
    if (paguRevisi !== -1) blocked.add(paguRevisi);

    const paguAwal = pickBestCol(
      [
        'pagu awal',
        'pagu semula',
        'semula',
        'pagu dipa',
        'pagu anggaran',
        'pagu (rp)',
        'jumlah pagu',
        'pagu',
        'anggaran',
        'jumlah biaya',
      ],
      ['revisi', 'menjadi', 'target', 'realisasi', 'sisa', 'lock'],
      blocked,
    );
    if (paguAwal !== -1) blocked.add(paguAwal);

    const targetRealisasi = pickBestCol(
      ['target realisasi', 'target tw', 'target', 'rencana penarikan'],
      [],
      blocked,
    );
    if (targetRealisasi !== -1) blocked.add(targetRealisasi);

    const jenisRevisi = pickBestCol(
      ['jenis revisi', 'sifat revisi', 'tipe revisi', 'jenis perubahan'],
      [],
      blocked,
    );
    if (jenisRevisi !== -1) blocked.add(jenisRevisi);

    const jenisBelanja = pickBestCol(['jenis belanja', 'kode jenis', 'jenis'], ['jenis revisi'], blocked);
    if (jenisBelanja !== -1) blocked.add(jenisBelanja);

    const unit = pickBestCol(
      ['unit kerja', 'kode unit', 'unit', 'bagian', 'bidang', 'eselon iii'],
      [],
      blocked,
    );
    if (unit !== -1) blocked.add(unit);

    const keterangan = pickBestCol(
      ['keterangan', 'catatan', 'dasar revisi', 'uraian revisi'],
      [],
      blocked,
    );

    const score =
      (akun !== -1 ? 4 : 0) +
      (uraian !== -1 ? 4 : 0) +
      (paguAwal !== -1 ? 3 : 0) +
      (paguRevisi !== -1 ? 3 : 0) +
      (unit !== -1 ? 1 : 0) +
      (namaAkun !== -1 ? 1 : 0);

    if (score > bestScore && (akun !== -1 || uraian !== -1) && (paguAwal !== -1 || paguRevisi !== -1)) {
      bestScore = score;
      const rawCell = (idx: number) => (idx >= 0 ? normalizeText(row[idx]) : undefined);
      bestResult = {
        headerRowIndex: r,
        colIndices: {
          uraian,
          akun,
          namaAkun,
          unit,
          jenisBelanja,
          paguAwal,
          paguRevisi,
          targetRealisasi,
          jenisRevisi,
          keterangan,
        },
        detectedColumns: {
          uraian: rawCell(uraian),
          akun: rawCell(akun),
          namaAkun: rawCell(namaAkun),
          unit: rawCell(unit),
          jenisBelanja: rawCell(jenisBelanja),
          paguAwal: rawCell(paguAwal),
          paguRevisi: rawCell(paguRevisi),
          targetRealisasi: rawCell(targetRealisasi),
          jenisRevisi: rawCell(jenisRevisi),
          keterangan: rawCell(keterangan),
        },
      };
    }
  }

  return bestResult;
}

function resolveUnitFromCell(
  rawUnit: string,
  unitKerja: UnitKerja[],
  defaultUnitId: string,
): { unitId: string; unitLabel: string } {
  const clean = normalizeText(rawUnit);
  if (clean) {
    const low = clean.toLowerCase();
    const matched = unitKerja.find(
      (u) =>
        u.unitId.toLowerCase() === low ||
        u.kodeUnit.toLowerCase() === low ||
        u.namaUnit.toLowerCase() === low ||
        u.namaUnit.toLowerCase().includes(low) ||
        low.includes(u.kodeUnit.toLowerCase()),
    );
    if (matched) {
      return { unitId: matched.unitId, unitLabel: matched.kodeUnit || matched.namaUnit };
    }
  }
  const fallback = unitKerja.find((u) => u.unitId === defaultUnitId);
  return {
    unitId: defaultUnitId,
    unitLabel: fallback?.kodeUnit || fallback?.namaUnit || defaultUnitId,
  };
}

function lookupExistingPaguForAccount(params: {
  akunKode: string;
  akunFull: string;
  uraian: string;
  unitId: string;
  tahun: number;
  existingRencana: RencanaBelanja[];
  existingPagu?: PaguBelanjaItem[];
  existingRevisi: RevisiBelanja[];
}): number | null {
  const { akunKode, akunFull, uraian, unitId, tahun, existingRencana, existingPagu = [], existingRevisi } = params;
  const normUraian = normalizeHeader(uraian);
  const normAkunFull = normalizeHeader(akunFull);

  const matchesAccount = (itemAkun: string) => {
    const itemCode = extractAccountCode(itemAkun);
    if (akunKode && itemCode) return itemCode === akunKode;
    return normalizeHeader(itemAkun) === normAkunFull;
  };

  const allYearPagu = existingPagu.filter((p) => Number(p.tahun) === tahun);
  const yearPagu = allYearPagu.filter((p) => p.unitId === unitId);
  const yearRencana = existingRencana.filter(
    (r) => Number(r.tahun) === tahun && r.unitId === unitId,
  );
  if (allYearPagu.length === 0 && yearRencana.length === 0) return null;

  const unitPaguMatches = yearPagu.filter((p) => matchesAccount(p.akunBelanja));
  const crossUnitPaguMatches =
    unitPaguMatches.length === 0 && normUraian
      ? allYearPagu.filter(
          (p) => matchesAccount(p.akunBelanja) && normalizeHeader(p.uraian) === normUraian,
        )
      : [];
  const paguAccountMatches =
    unitPaguMatches.length > 0 ? unitPaguMatches : crossUnitPaguMatches;
  const matchedUnitIds = new Set(
    unitPaguMatches.length > 0
      ? [unitId]
      : crossUnitPaguMatches.length > 0
        ? crossUnitPaguMatches.map((p) => p.unitId)
        : [unitId],
  );

  const allAccountMatches = yearRencana.filter((r) => matchesAccount(r.akunBelanja));
  const pokBaselineMatches = allAccountMatches.filter(
    (r) => r.rencanaId.startsWith('RNC-POK-') || !r.bulan,
  );
  const tw1Matches = allAccountMatches.filter((r) => Number(r.triwulan) === 1);

  type CandidateItem = { uraian: string; triwulan: number; pagu: number };
  let candidates: CandidateItem[];
  let usingPokBaseline = false;

  if (paguAccountMatches.length > 0) {
    candidates = paguAccountMatches.map((p) => ({
      uraian: p.uraian,
      triwulan: Number(p.triwulan) || 1,
      pagu: Number(p.pagu) || 0,
    }));
  } else if (allYearPagu.length > 0) {
    return null;
  } else if (pokBaselineMatches.length > 0) {
    usingPokBaseline = true;
    candidates = pokBaselineMatches.map((r) => ({
      uraian: r.uraian,
      triwulan: Number(r.triwulan) || 1,
      pagu: Number(r.pagu) || 0,
    }));
  } else if (tw1Matches.length > 0) {
    candidates = tw1Matches.map((r) => ({
      uraian: r.uraian,
      triwulan: Number(r.triwulan) || 1,
      pagu: Number(r.pagu) || 0,
    }));
  } else {
    candidates = allAccountMatches.map((r) => ({
      uraian: r.uraian,
      triwulan: Number(r.triwulan) || 1,
      pagu: Number(r.pagu) || 0,
    }));
  }

  if (candidates.length === 0) return null;

  const exactUraian = normUraian
    ? candidates.filter((r) => normalizeHeader(r.uraian) === normUraian)
    : [];

  // Prevent summing unrelated activities that share the same 6-digit account (e.g. 521211 across 15 outputs)
  if (exactUraian.length === 0 && (candidates.length > 1 || Boolean(normUraian))) {
    return null;
  }

  let matchedRows = exactUraian.length > 0 ? exactUraian : candidates;
  if (usingPokBaseline && matchedRows.length > 1) {
    const minTw = Math.min(...matchedRows.map((r) => Math.max(1, Math.min(4, Number(r.triwulan) || 1))));
    matchedRows = matchedRows.filter((r) => Math.max(1, Math.min(4, Number(r.triwulan) || 1)) === minTw);
  }
  const basePagu = matchedRows.reduce((sum, r) => sum + (Number(r.pagu) || 0), 0);

  const priorRevNet = existingRevisi
    .filter(
      (rev) =>
        Number(rev.tahun) === tahun &&
        matchedUnitIds.has(rev.unitId) &&
        matchesAccount(rev.akunBelanja) &&
        (!normUraian || !rev.uraian || normalizeHeader(rev.uraian) === normUraian),
    )
    .reduce((sum, rev) => sum + getSignedRevisiNominal(rev), 0);

  return Math.max(0, basePagu + priorRevNet);
}

interface HierarchyContext {
  program: string;
  kegiatan: string;
  output: string;
  subOutput: string;
  komponen: string;
  subKomponen: string;
}

function buildHierarchyActivityName(ctx: HierarchyContext): string {
  const isGenericSub = /tanpa sub\s*komponen/i.test(ctx.subKomponen);
  const isGenericKomp = /tidak ada komponen/i.test(ctx.komponen);
  const baseOut =
    ctx.subOutput ||
    (!isGenericKomp ? ctx.komponen : '') ||
    ctx.output ||
    ctx.kegiatan ||
    ctx.program;

  let detail = '';
  if (!isGenericSub && ctx.subKomponen) {
    detail = ctx.subKomponen;
  } else if (!isGenericKomp && ctx.komponen) {
    detail = ctx.komponen;
  }

  if (detail && baseOut && !detail.toLowerCase().includes(baseOut.toLowerCase())) {
    return `${baseOut} — ${detail}`;
  }
  return detail || baseOut || '-';
}

function updateHierarchyContext(ctx: HierarchyContext, text: string): boolean {
  const t = normalizeText(text);
  if (!t) return false;

  // 1. Item detail (e.g. "000005. CTK Seminar Kit")
  if (/^\d{5,6}\./.test(t)) return true;
  // 2. Account row handled separately ("521211 Belanja Bahan")
  if (/^5[123]\d{4}\b/.test(t)) return false;
  // 3. Summary row
  if (/^jumlah\s+seluruhnya\b/i.test(t)) return true;

  // 4. SubKomponen: "100.0B ..." or "002.0A ..." or "100.XC ..."
  if (/^\d{3}\.[0-9A-Z]{2}\b/i.test(t)) {
    ctx.subKomponen = t.replace(/^\d{3}\.[0-9A-Z]{2}\s*/i, '').trim();
    return true;
  }
  // 5. Komponen: "100 Tidak Ada Komponen", "002 Operasional..."
  if (/^\d{3}\s+/.test(t)) {
    ctx.komponen = t.replace(/^\d{3}\s+/, '').trim();
    ctx.subKomponen = '';
    return true;
  }
  // 6. SubOutput (RO): "BMB.001 ...", "EBA.994 ...", "EBD.Z26 ..."
  if (/^[A-Z]{3}\.[0-9A-Z]{3}\b/.test(t)) {
    ctx.subOutput = t.replace(/^[A-Z]{3}\.[0-9A-Z]{3}\s*/, '').trim();
    ctx.komponen = '';
    ctx.subKomponen = '';
    return true;
  }
  // 7. Kegiatan: "CD.6212 ...", "WA.4715 ..."
  if (/^[A-Z]{2}\.\d{4}\b/.test(t)) {
    ctx.kegiatan = t;
    ctx.output = '';
    ctx.subOutput = '';
    ctx.komponen = '';
    ctx.subKomponen = '';
    return true;
  }
  // 8. Output (KRO): "BMB Komunikasi Publik", "EBA Layanan Dukungan..."
  if (/^[A-Z]{3}\s+[A-Za-z]/.test(t)) {
    ctx.output = t.replace(/^[A-Z]{3}\s+/, '').trim();
    ctx.subOutput = '';
    ctx.komponen = '';
    ctx.subKomponen = '';
    return true;
  }
  // 9. Program: "CD Program ...", "WA Program ..." or "WAProgram ..."
  if (/^[A-Z]{2}\s*Program\b/i.test(t)) {
    ctx.program = t;
    ctx.kegiatan = '';
    ctx.output = '';
    ctx.subOutput = '';
    ctx.komponen = '';
    ctx.subKomponen = '';
    return true;
  }
  return false;
}

function buildFinalRow(params: {
  rowNumber: number;
  uraian: string;
  akunKode: string;
  akunBelanja: string;
  explicitJenis?: JenisBelanjaKode;
  unitId: string;
  unitLabel: string;
  parsedPaguAwal: number | null;
  parsedPaguRevisi: number | null;
  parsedTarget: number | null;
  rawJenisRevisi: string;
  rawKeterangan: string;
  options: PokParseOptions;
}): ParsedPokRow {
  const {
    rowNumber,
    uraian,
    akunKode,
    akunBelanja,
    explicitJenis,
    unitId,
    unitLabel,
    parsedPaguAwal,
    parsedPaguRevisi,
    parsedTarget,
    rawJenisRevisi,
    rawKeterangan,
    options,
  } = params;

  const jenisBelanja = resolveJenisBelanjaKode(akunKode || akunBelanja, explicitJenis);
  const targetPctRatio = Math.max(1, Math.min(100, options.defaultTargetPct || 100)) / 100;

  if (options.importMode === 'rencana') {
    const paguNominal = Math.max(
      0,
      parsedPaguRevisi !== null && parsedPaguAwal === null ? parsedPaguRevisi : parsedPaguAwal ?? 0,
    );
    const targetNominal =
      parsedTarget !== null && parsedTarget > 0
        ? parsedTarget
        : Math.round(paguNominal * targetPctRatio);
    const valid = Boolean(uraian) && paguNominal > 0;
    return {
      rowNumber,
      selected: valid,
      valid,
      statusNote: !uraian
        ? 'Nama Kegiatan / Uraian kosong'
        : paguNominal <= 0
          ? 'Pagu Rp 0 (dilewati)'
          : 'Siap diimpor ke Rencana Belanja',
      unitId,
      unitLabel,
      jenisBelanja,
      akunKode,
      akunBelanja,
      uraian: uraian || '-',
      paguAwal: paguNominal,
      paguRevisi: parsedPaguRevisi ?? paguNominal,
      targetRealisasi: targetNominal,
      jenisRevisi: 'Penambahan',
      nominalRevisi: 0,
      keterangan: rawKeterangan || `Impor POK (${options.fileName})`,
    };
  }

  // Mode: revisi (+/-)
  let paguAwal = 0;
  let paguRevisi = 0;
  let delta = 0;
  let jenisRevisi: JenisRevisiBelanja = 'Penambahan';
  let nominalRevisi = 0;
  let statusNote = '';

  if (options.revisiInterpretMode === 'compare-pagu') {
    const hasTwoCols = parsedPaguAwal !== null && parsedPaguRevisi !== null;
    if (hasTwoCols) {
      paguAwal = parsedPaguAwal ?? 0;
      paguRevisi = parsedPaguRevisi ?? 0;
      delta = paguRevisi - paguAwal;
      if (options.preserveAllPositiveAccounts) {
        statusNote =
          delta === 0
            ? 'Menggantikan Pagu Awal per akun (nilai tetap)'
            : delta > 0
              ? 'Menggantikan Pagu Awal per akun (+selisih)'
              : 'Menggantikan Pagu Awal per akun (−selisih)';
      } else {
        statusNote =
          delta === 0
            ? 'Tidak ada selisih (Pagu tetap)'
            : delta > 0
              ? 'Selisih dari kolom Pagu Awal & Pagu Revisi (+)'
              : 'Selisih dari kolom Pagu Awal & Pagu Revisi (−)';
      }
    } else {
      const targetPagu = parsedPaguRevisi ?? parsedPaguAwal;
      if (targetPagu === null) {
        return {
          rowNumber,
          selected: false,
          valid: false,
          statusNote: 'Nominal pagu tidak ditemukan',
          unitId,
          unitLabel,
          jenisBelanja,
          akunKode,
          akunBelanja,
          uraian: uraian || '-',
          paguAwal: 0,
          paguRevisi: 0,
          targetRealisasi: 0,
          jenisRevisi: 'Penambahan',
          nominalRevisi: 0,
          keterangan: rawKeterangan,
        };
      }
      const matchedExisting = lookupExistingPaguForAccount({
        akunKode,
        akunFull: akunBelanja,
        uraian,
        unitId,
        tahun: options.tahun,
        existingRencana: options.existingRencana,
        existingPagu: options.existingPagu,
        existingRevisi: options.existingRevisi || [],
      });
      paguAwal = matchedExisting ?? 0;
      paguRevisi = targetPagu;
      delta = paguRevisi - paguAwal;
      if (options.preserveAllPositiveAccounts) {
        if (paguRevisi <= 0 && delta === 0) {
          statusNote = 'Pagu Rp 0 (dilewati)';
        } else if (matchedExisting === null) {
          statusNote = 'Akun baru FA Detail Revisi (mengisi Daftar Pagu)';
        } else if (delta === 0) {
          statusNote = 'Menggantikan Pagu Awal per akun (nilai tetap)';
        } else if (delta > 0) {
          statusNote = 'Menggantikan Pagu Awal per akun (+selisih)';
        } else {
          statusNote = 'Menggantikan Pagu Awal per akun (−selisih)';
        }
      } else {
        statusNote =
          matchedExisting !== null
            ? delta === 0
              ? 'Sama dengan pagu eksisting (tidak berubah)'
              : 'Dibandingkan dengan pagu eksisting di sistem'
            : 'Akun/kegiatan baru (dibandingkan Pagu Awal Rp 0)';
      }
    }

    if (delta < 0) {
      jenisRevisi = 'Pengurangan';
      nominalRevisi = Math.abs(delta);
    } else {
      jenisRevisi = 'Penambahan';
      nominalRevisi = delta;
    }
  } else {
    const rawDelta = parsedPaguRevisi !== null ? parsedPaguRevisi : parsedPaguAwal ?? 0;
    const explicitMinus =
      /kurang|efisiensi|blokir|minus|pengurangan|^-/i.test(rawJenisRevisi) || rawDelta < 0;
    jenisRevisi = explicitMinus ? 'Pengurangan' : 'Penambahan';
    nominalRevisi = Math.abs(rawDelta);
    paguAwal = parsedPaguAwal !== null && parsedPaguRevisi !== null ? parsedPaguAwal : 0;
    paguRevisi = nominalRevisi;
    statusNote =
      nominalRevisi > 0
        ? `Revisi langsung (${jenisRevisi === 'Pengurangan' ? '−' : '+'})`
        : 'Nominal revisi Rp 0 (dilewati)';
  }

  const valid = options.preserveAllPositiveAccounts
    ? Boolean(uraian) && (paguRevisi > 0 || nominalRevisi > 0)
    : nominalRevisi > 0;
  return {
    rowNumber,
    selected: valid,
    valid,
    statusNote,
    unitId,
    unitLabel,
    jenisBelanja,
    akunKode,
    akunBelanja,
    uraian: uraian || '-',
    paguAwal,
    paguRevisi,
    targetRealisasi: 0,
    jenisRevisi,
    nominalRevisi,
    keterangan:
      rawKeterangan ||
      (uraian ? `Revisi POK: ${uraian}` : `Impor Revisi POK (${options.fileName})`),
  };
}

interface PdfTextToken {
  x: number;
  y: number;
  w: number;
  str: string;
}

export async function parsePokPdf(
  buffer: ArrayBuffer,
  options: PokParseOptions,
): Promise<PokParseResult> {
  const loadingTask = pdfjsLib.getDocument({
    data: new Uint8Array(buffer.slice(0)),
    useSystemFonts: true,
    disableWorker: typeof window === 'undefined',
  } as Parameters<typeof pdfjsLib.getDocument>[0]);
  const doc = await loadingTask.promise;

  if (doc.numPages === 0) {
    throw new Error('Dokumen PDF kosong atau tidak memiliki halaman.');
  }

  let detectedMeta = '';
  let detectedTahun: number | undefined;
  let detectedBulan: number | undefined;
  let detectedNomorSpDipa: string | undefined;
  let paguColMinX = 335;
  let paguColMaxX = 425;
  let uraianMaxX = 335;
  let detectedPaguHeader = 'Pagu Revisi';
  let hasHeader = false;

  const ctx: HierarchyContext = {
    program: '',
    kegiatan: '',
    output: '',
    subOutput: '',
    komponen: '',
    subKomponen: '',
  };

  const rows: ParsedPokRow[] = [];
  let rowSeq = 1;
  const fallbackUnit = options.unitKerja.find((u) => u.unitId === options.defaultUnitId);
  const unitLabel = fallbackUnit?.kodeUnit || fallbackUnit?.namaUnit || options.defaultUnitId;

  const MONTH_MAP: Record<string, number> = {
    januari: 1,
    februari: 2,
    pebruari: 2,
    maret: 3,
    april: 4,
    mei: 5,
    juni: 6,
    juli: 7,
    agustus: 8,
    september: 9,
    oktober: 10,
    november: 11,
    nopember: 11,
    desember: 12,
  };

  for (let p = 1; p <= doc.numPages; p++) {
    const page = await doc.getPage(p);
    const vp = page.getViewport({ scale: 1 });
    const content = await page.getTextContent();

    const tokens: PdfTextToken[] = [];
    for (const rawItem of content.items) {
      if (!('str' in rawItem) || !rawItem.str || !rawItem.str.trim()) continue;
      const m = pdfjsLib.Util.transform(vp.transform, rawItem.transform);
      tokens.push({
        x: m[4],
        y: m[5],
        w: rawItem.width || 0,
        str: rawItem.str.trim(),
      });
    }

    if (p === 1) {
      const topTokens = tokens.filter((t) => t.y < 155).sort((a, b) => a.y - b.y || a.x - b.x);
      const fullTopText = topTokens.map((t) => t.str).join(' ');
      const taMatch = fullTopText.match(/\bTA\s*(20\d{2})\b/i);
      if (taMatch) {
        detectedTahun = Number(taMatch[1]);
      }
      const satkerLabelToken = topTokens.find((t) => /^Satuan Kerja/i.test(t.str));
      const satkerLineText = satkerLabelToken
        ? topTokens
            .filter((t) => Math.abs(t.y - satkerLabelToken.y) <= 3)
            .map((t) => t.str)
            .join(' ')
        : '';
      const satkerMatch = satkerLineText.match(/Satuan Kerja\s*:\s*(.+?)(?:\s+Hal\s+\d|$)/i);
      const periodeMatch = fullTopText.match(/Periode\s+([A-Za-z]+)\s+(20\d{2})/i);
      if (periodeMatch) {
        const monthKey = periodeMatch[1].toLowerCase();
        if (MONTH_MAP[monthKey]) {
          detectedBulan = MONTH_MAP[monthKey];
        }
        if (!detectedTahun) {
          detectedTahun = Number(periodeMatch[2]);
        }
      }
      const spDipaMatch = fullTopText.match(
        /\b(SP\s*DIPA[-\s.:]*[0-9]{3}\.[0-9]{2}\.[0-9]\.[0-9]{6}\/\d{4}(?:\s*(?:Rev\.?|Revisi)\s*[0-9]+)?)/i,
      );
      if (spDipaMatch) {
        detectedNomorSpDipa = normalizeText(spDipaMatch[1]);
      }
      const metaParts = [
        satkerMatch ? `Satker ${normalizeText(satkerMatch[1])}` : '',
        periodeMatch ? normalizeText(periodeMatch[0]) : '',
      ].filter(Boolean);
      detectedMeta = metaParts.join(' · ');
    }

    // Locate header columns dynamically per page (or inherit from page 1)
    const paguHeaderToken = tokens.find((t) =>
      /^(Pagu Revisi|Pagu Awal|Pagu DIPA|Pagu)$/i.test(t.str),
    );
    const lockHeaderToken = tokens.find((t) => /^Lock Pagu$/i.test(t.str));

    if (paguHeaderToken) {
      hasHeader = true;
      detectedPaguHeader = paguHeaderToken.str;
      paguColMinX = Math.max(200, paguHeaderToken.x - 22);
      uraianMaxX = paguColMinX;
      paguColMaxX = lockHeaderToken
        ? lockHeaderToken.x - 4
        : paguHeaderToken.x + Math.max(65, paguHeaderToken.w + 30);
    }

    const minY = paguHeaderToken ? paguHeaderToken.y + 12 : 155;
    const footerToken = tokens.find((t) => t.str.startsWith('*Lock Pagu') || /^Hal \d+ dari \d+/i.test(t.str) && t.y > vp.height - 40);
    const maxY = footerToken ? footerToken.y - 4 : vp.height - 18;

    const bodyTokens = tokens.filter((t) => t.y >= minY && t.y <= maxY);
    bodyTokens.sort((a, b) => a.y - b.y || a.x - b.x);

    const lines: { y: number; items: PdfTextToken[] }[] = [];
    for (const tk of bodyTokens) {
      const last = lines[lines.length - 1];
      if (last && Math.abs(last.y - tk.y) <= 2.5) {
        last.items.push(tk);
      } else {
        lines.push({ y: tk.y, items: [tk] });
      }
    }

    interface MergedPdfLine {
      y: number;
      descParts: PdfTextToken[];
      paguStr: string;
    }

    const merged: MergedPdfLine[] = [];
    for (const ln of lines) {
      ln.items.sort((a, b) => a.x - b.x);
      const paguToken = ln.items.find(
        (i) => i.x >= paguColMinX && i.x <= paguColMaxX && /^[-−(]?[\d.,]+\)?$/.test(i.str),
      );
      const descItems = ln.items.filter((i) => i.x < uraianMaxX);
      if (paguToken) {
        merged.push({ y: ln.y, descParts: descItems, paguStr: paguToken.str });
      } else if (descItems.length > 0) {
        merged.push({ y: ln.y, descParts: descItems, paguStr: '' });
      }
    }

    const resolved: { text: string; pagu: number }[] = [];
    for (let idx = 0; idx < merged.length; idx++) {
      const cur = merged[idx];
      if (!cur.paguStr) {
        const next = merged[idx + 1];
        const prev = merged[idx - 1];
        if (next && next.paguStr && Math.abs(next.y - cur.y) <= 8) {
          next.descParts = [...cur.descParts, ...next.descParts];
        } else if (prev && prev.paguStr && Math.abs(cur.y - prev.y) <= 8 && resolved.length > 0) {
          resolved[resolved.length - 1].text = normalizeText(
            `${resolved[resolved.length - 1].text} ${cur.descParts.map((d) => d.str).join(' ')}`,
          );
        }
        continue;
      }

      // Sort by X ascending so code token (leftmost) always precedes wrapped description lines!
      const orderedParts = [...cur.descParts].sort((a, b) => a.x - b.x || a.y - b.y);
      const text = normalizeText(orderedParts.map((d) => d.str).join(' '));
      const paguVal = parseMoneyValue(cur.paguStr) ?? 0;
      resolved.push({ text, pagu: paguVal });
    }

    for (const r of resolved) {
      if (updateHierarchyContext(ctx, r.text)) {
        continue;
      }
      const akunMatch = r.text.match(/^(5[123]\d{4})\s+(.+)$/);
      if (akunMatch) {
        const akunKode = akunMatch[1];
        const namaAkun = normalizeText(akunMatch[2]);
        const akunBelanja = `${akunKode} - ${namaAkun}`;
        const namaKegiatan = buildHierarchyActivityName(ctx);
        const rowYearOptions = detectedTahun ? { ...options, tahun: detectedTahun } : options;
        const targetYear = rowYearOptions.tahun;

        const normNamaKegiatan = normalizeHeader(namaKegiatan);
        const matchedPaguExisting = (options.existingPagu || []).filter((item) => {
          if (Number(item.tahun) !== Number(targetYear)) return false;
          if (extractAccountCode(item.akunBelanja) !== akunKode) return false;
          return !normNamaKegiatan || normalizeHeader(item.uraian) === normNamaKegiatan;
        });
        const matchedExisting = options.existingRencana.filter((item) => {
          if (Number(item.tahun) !== Number(targetYear)) return false;
          if (extractAccountCode(item.akunBelanja) !== akunKode) return false;
          return !normNamaKegiatan || normalizeHeader(item.uraian) === normNamaKegiatan;
        });
        const pokMatches = matchedExisting.filter(
          (item) => item.rencanaId.startsWith('RNC-POK-') || !item.bulan,
        );
        const unitPool =
          matchedPaguExisting.length > 0
            ? matchedPaguExisting
            : pokMatches.length > 0
              ? pokMatches
              : matchedExisting;
        const distinctUnits = Array.from(new Set(unitPool.map((item) => item.unitId).filter(Boolean)));
        const resolvedUnitId = distinctUnits.length === 1 ? distinctUnits[0] : options.defaultUnitId;
        const resolvedUnitObj = options.unitKerja.find((u) => u.unitId === resolvedUnitId);
        const resolvedUnitLabel =
          resolvedUnitObj?.kodeUnit || resolvedUnitObj?.namaUnit || unitLabel;

        rows.push(
          buildFinalRow({
            rowNumber: rowSeq++,
            uraian: namaKegiatan,
            akunKode,
            akunBelanja,
            unitId: resolvedUnitId,
            unitLabel: resolvedUnitLabel,
            parsedPaguAwal: /pagu revisi/i.test(detectedPaguHeader) ? null : r.pagu,
            parsedPaguRevisi: /pagu revisi/i.test(detectedPaguHeader) ? r.pagu : null,
            parsedTarget: null,
            rawJenisRevisi: '',
            rawKeterangan: `${ctx.kegiatan ? ctx.kegiatan + ' · ' : ''}${namaKegiatan}`,
            options: rowYearOptions,
          }),
        );
      }
    }
  }

  if (!hasHeader && rows.length === 0) {
    throw new Error(
      'Format PDF tidak dikenali sebagai Laporan Ketersediaan Dana Detail / POK SAKTI (header Pagu/Uraian tidak ditemukan).',
    );
  }

  return {
    sheetName: `PDF (${doc.numPages} Halaman)`,
    sheetNames: [`PDF (${doc.numPages} Halaman)`],
    headerRowIndex: 1,
    detectedColumns: {
      uraian: 'Uraian (16 Segmen Kegiatan/SubKomponen)',
      akun: 'Akun (6 Digit 5xxxxx)',
      paguRevisi: /pagu revisi/i.test(detectedPaguHeader) ? detectedPaguHeader : undefined,
      paguAwal: !/pagu revisi/i.test(detectedPaguHeader) ? detectedPaguHeader : undefined,
    },
    detectedMeta: detectedMeta || undefined,
    detectedTahun,
    detectedBulan,
    detectedNomorSpDipa,
    rows,
  };
}

export async function parseFaDetail16Pdf(
  buffer: ArrayBuffer,
  options: PokParseOptions,
): Promise<PokParseResult> {
  if (!options.fileName.toLowerCase().endsWith('.pdf')) {
    throw new Error('File harus berformat PDF FA Detail 16 (.pdf).');
  }
  return parsePokPdf(buffer, options);
}

const PDF_MONTH_MAP: Record<string, number> = {
  januari: 1,
  februari: 2,
  pebruari: 2,
  maret: 3,
  april: 4,
  mei: 5,
  juni: 6,
  juli: 7,
  agustus: 8,
  september: 9,
  oktober: 10,
  november: 11,
  nopember: 11,
  desember: 12,
};

function findCombinedHeaderToken(
  tokens: PdfTextToken[],
  fullPattern: RegExp,
  firstPartPattern: RegExp,
  secondPartPattern: RegExp,
): PdfTextToken | undefined {
  const direct = tokens.find((t) => fullPattern.test(normalizeText(t.str)));
  if (direct) return direct;
  const sorted = [...tokens].sort((a, b) => a.y - b.y || a.x - b.x);
  for (let i = 0; i < sorted.length - 1; i++) {
    const a = sorted[i];
    if (!firstPartPattern.test(normalizeText(a.str))) continue;
    for (let j = i + 1; j < sorted.length; j++) {
      const b = sorted[j];
      if (Math.abs(b.y - a.y) > 4) break;
      const gap = b.x - (a.x + a.w);
      if (gap >= -2 && gap <= 24 && secondPartPattern.test(normalizeText(b.str))) {
        return {
          x: a.x,
          y: Math.min(a.y, b.y),
          w: b.x + b.w - a.x,
          str: `${normalizeText(a.str)} ${normalizeText(b.str)}`,
        };
      }
    }
  }
  return undefined;
}

export async function parseFaDetailRealisasiPdf(
  buffer: ArrayBuffer,
  options: FaRealisasiParseOptions,
): Promise<FaRealisasiParseResult> {
  if (!options.fileName.toLowerCase().endsWith('.pdf')) {
    throw new Error('File harus berformat PDF Laporan Realisasi FA Detail (.pdf).');
  }

  const loadingTask = pdfjsLib.getDocument({
    data: new Uint8Array(buffer.slice(0)),
    useSystemFonts: true,
    disableWorker: typeof window === 'undefined',
  } as Parameters<typeof pdfjsLib.getDocument>[0]);
  const doc = await loadingTask.promise;

  if (doc.numPages === 0) {
    throw new Error('Dokumen PDF kosong atau tidak memiliki halaman.');
  }

  let detectedMeta = '';
  let detectedTahun: number | undefined;
  let detectedBulan: number | undefined;
  let pdfReportedGrandTotal: number | undefined;

  let uraianMaxX = 335;
  let periodeIniMinX = 505;
  let periodeIniMaxX = 595;
  let hasHeader = false;

  const ctx: HierarchyContext = {
    program: '',
    kegiatan: '',
    output: '',
    subOutput: '',
    komponen: '',
    subKomponen: '',
  };

  const rows: ParsedFaRealisasiRow[] = [];
  let activeAccountEntry: ParsedFaRealisasiRow | null = null;
  let rowSeq = 1;
  let skippedZeroCount = 0;

  const fallbackUnit = options.unitKerja.find((u) => u.unitId === options.defaultUnitId);
  const defaultUnitLabel = fallbackUnit?.kodeUnit || fallbackUnit?.namaUnit || options.defaultUnitId;

  for (let p = 1; p <= doc.numPages; p++) {
    const page = await doc.getPage(p);
    const vp = page.getViewport({ scale: 1 });
    const content = await page.getTextContent();

    const tokens: PdfTextToken[] = [];
    for (const rawItem of content.items) {
      if (!('str' in rawItem) || !rawItem.str || !rawItem.str.trim()) continue;
      const m = pdfjsLib.Util.transform(vp.transform, rawItem.transform);
      tokens.push({
        x: m[4],
        y: m[5],
        w: rawItem.width || 0,
        str: rawItem.str.trim(),
      });
    }

    if (p === 1) {
      const topTokens = tokens.filter((t) => t.y < 155).sort((a, b) => a.y - b.y || a.x - b.x);
      const fullTopText = topTokens.map((t) => t.str).join(' ');
      const taMatch = fullTopText.match(/\bTA\s*(20\d{2})\b/i);
      if (taMatch) {
        detectedTahun = Number(taMatch[1]);
      }
      const periodeMatch = fullTopText.match(/Periode\s+([A-Za-z]+)\s+(20\d{2})/i);
      if (periodeMatch) {
        const monthKey = periodeMatch[1].toLowerCase();
        if (PDF_MONTH_MAP[monthKey]) {
          detectedBulan = PDF_MONTH_MAP[monthKey];
        }
        if (!detectedTahun) {
          detectedTahun = Number(periodeMatch[2]);
        }
      }
      const satkerLabelToken = topTokens.find((t) => /^Satuan Kerja/i.test(t.str));
      const satkerLineText = satkerLabelToken
        ? topTokens
            .filter((t) => Math.abs(t.y - satkerLabelToken.y) <= 3)
            .map((t) => t.str)
            .join(' ')
        : '';
      const satkerMatch = satkerLineText.match(/Satuan Kerja\s*:\s*(.+?)(?:\s+Hal\s+\d|$)/i);
      detectedMeta = [
        satkerMatch ? `Satker ${normalizeText(satkerMatch[1])}` : '',
        periodeMatch ? normalizeText(periodeMatch[0]) : '',
      ]
        .filter(Boolean)
        .join(' · ');
    }

    const headerBandTokens = tokens.filter((t) => t.y >= 100 && t.y <= 185);
    const paguHeaderToken = headerBandTokens.find((t) =>
      /^(Pagu Revisi|Pagu Awal|Pagu DIPA|Pagu)$/i.test(normalizeText(t.str)),
    );
    const periodeLaluToken = findCombinedHeaderToken(
      headerBandTokens,
      /^Periode\s+Lalu$/i,
      /^Periode$/i,
      /^Lalu$/i,
    );
    const periodeIniToken = findCombinedHeaderToken(
      headerBandTokens,
      /^Periode\s+Ini$/i,
      /^Periode$/i,
      /^Ini$/i,
    );
    const sdPeriodeToken = findCombinedHeaderToken(
      headerBandTokens,
      /^s\.?\s*d\.?\s*Periode$/i,
      /^s\.?\s*d\.?$/i,
      /^Periode$/i,
    );

    if (periodeIniToken) {
      hasHeader = true;
      if (paguHeaderToken) {
        uraianMaxX = Math.max(180, paguHeaderToken.x - 22);
      }
      const iniCenter = periodeIniToken.x + periodeIniToken.w / 2;
      const laluCenter = periodeLaluToken
        ? periodeLaluToken.x + periodeLaluToken.w / 2
        : periodeIniToken.x - 70;
      const sdCenter = sdPeriodeToken
        ? sdPeriodeToken.x + sdPeriodeToken.w / 2
        : periodeIniToken.x + periodeIniToken.w + 65;

      periodeIniMinX = (laluCenter + iniCenter) / 2;
      periodeIniMaxX = (iniCenter + sdCenter) / 2;
    }

    const minY = periodeIniToken
      ? periodeIniToken.y + 10
      : paguHeaderToken
        ? paguHeaderToken.y + 18
        : 155;
    const footerToken = tokens.find(
      (t) =>
        t.str.startsWith('*Lock Pagu') ||
        t.str.startsWith('*SPM Koreksi') ||
        (/^Hal \d+ dari \d+/i.test(t.str) && t.y > vp.height - 40),
    );
    const maxY = footerToken ? footerToken.y - 4 : vp.height - 18;

    const bodyTokens = tokens.filter((t) => t.y >= minY && t.y <= maxY);
    bodyTokens.sort((a, b) => a.y - b.y || a.x - b.x);

    const lines: { y: number; items: PdfTextToken[] }[] = [];
    for (const tk of bodyTokens) {
      const last = lines[lines.length - 1];
      if (last && Math.abs(last.y - tk.y) <= 2.5) {
        last.items.push(tk);
      } else {
        lines.push({ y: tk.y, items: [tk] });
      }
    }

    interface MergedRealisasiLine {
      y: number;
      descParts: PdfTextToken[];
      periodeIniStr: string;
    }

    const merged: MergedRealisasiLine[] = [];
    for (const ln of lines) {
      ln.items.sort((a, b) => a.x - b.x);
      const numericCandidates = ln.items.filter(
        (i) => i.x >= uraianMaxX && /^[-−(]?[\d.,]+\)?$/.test(i.str),
      );
      const periodeIniTokenLine = numericCandidates.find((i) => {
        const centerX = i.x + i.w / 2;
        return centerX >= periodeIniMinX && centerX <= periodeIniMaxX;
      });
      const descItems = ln.items.filter((i) => i.x < uraianMaxX);
      if (periodeIniTokenLine) {
        merged.push({
          y: ln.y,
          descParts: descItems,
          periodeIniStr: periodeIniTokenLine.str,
        });
      } else if (descItems.length > 0) {
        merged.push({
          y: ln.y,
          descParts: descItems,
          periodeIniStr: '',
        });
      }
    }

    const resolved: { text: string; periodeIni: number }[] = [];
    for (let idx = 0; idx < merged.length; idx++) {
      const cur = merged[idx];
      if (!cur.periodeIniStr) {
        const next = merged[idx + 1];
        const prev = merged[idx - 1];
        if (next && next.periodeIniStr && Math.abs(next.y - cur.y) <= 10) {
          next.descParts = [...cur.descParts, ...next.descParts];
        } else if (prev && prev.periodeIniStr && Math.abs(cur.y - prev.y) <= 10 && resolved.length > 0) {
          resolved[resolved.length - 1].text = normalizeText(
            `${resolved[resolved.length - 1].text} ${cur.descParts.map((d) => d.str).join(' ')}`,
          );
        }
        continue;
      }

      const orderedParts = [...cur.descParts].sort((a, b) => a.x - b.x || a.y - b.y);
      const text = normalizeText(orderedParts.map((d) => d.str).join(' '));
      const periodeIniVal = parseMoneyValue(cur.periodeIniStr) ?? 0;
      resolved.push({ text, periodeIni: periodeIniVal });
    }

    const targetYear = detectedTahun || options.tahun;

    for (const r of resolved) {
      if (/^jumlah\s+seluruhnya\b/i.test(r.text)) {
        pdfReportedGrandTotal = r.periodeIni;
        activeAccountEntry = null;
        continue;
      }

      // Item detail line (e.g., "000288. Konsumsi Makan")
      if (/^\d{5,6}\./.test(r.text)) {
        if (activeAccountEntry && r.periodeIni > 0) {
          if (!activeAccountEntry.itemDetails.includes(r.text)) {
            activeAccountEntry.itemDetails.push(r.text);
            activeAccountEntry.keterangan = activeAccountEntry.itemDetails.join('; ');
          }
        }
        continue;
      }

      if (updateHierarchyContext(ctx, r.text)) {
        activeAccountEntry = null;
        continue;
      }

      const akunMatch = r.text.match(/^(5[123]\d{4})\s+(.+)$/);
      if (akunMatch) {
        if (r.periodeIni <= 0) {
          activeAccountEntry = null;
          skippedZeroCount++;
          continue;
        }

        const akunKode = akunMatch[1];
        const namaAkun = normalizeText(akunMatch[2]);
        const akunBelanja = `${akunKode} - ${namaAkun}`;
        const namaKegiatan = buildHierarchyActivityName(ctx);
        const normNamaKegiatan = normalizeHeader(namaKegiatan);
        const nominalRealisasi = Math.round(r.periodeIni);

        // Match Unit Kerja & Referensi Rencana/Pagu Belanja (Exact Akun + Uraian first)
        const matchedPaguExact = (options.existingPagu || []).filter(
          (p) =>
            Number(p.tahun) === Number(targetYear) &&
            extractAccountCode(p.akunBelanja) === akunKode &&
            (!normNamaKegiatan || normalizeHeader(p.uraian) === normNamaKegiatan),
        );
        const matchedRevFaExact = (options.existingRevisi || []).filter(
          (rev) =>
            Number(rev.tahun) === Number(targetYear) &&
            extractAccountCode(rev.akunBelanja) === akunKode &&
            (!normNamaKegiatan || normalizeHeader(rev.uraian) === normNamaKegiatan),
        );
        const matchedRncExact = options.existingRencana.filter(
          (item) =>
            Number(item.tahun) === Number(targetYear) &&
            extractAccountCode(item.akunBelanja) === akunKode &&
            (!normNamaKegiatan || normalizeHeader(item.uraian) === normNamaKegiatan),
        );

        let resolvedUnitId = options.defaultUnitId;
        let resolvedRencanaId = '';
        let matchType: ParsedFaRealisasiRow['matchType'] = 'default';

        if (matchedPaguExact.length > 0) {
          const distinctPaguUnits = Array.from(
            new Set(matchedPaguExact.map((item) => item.unitId).filter(Boolean)),
          );
          if (distinctPaguUnits.length === 1) {
            resolvedUnitId = distinctPaguUnits[0];
          }
          resolvedRencanaId = matchedPaguExact[0].paguId;
          matchType = 'exact-pagu';
        } else if (matchedRevFaExact.length > 0) {
          const distinctRevUnits = Array.from(
            new Set(matchedRevFaExact.map((item) => item.unitId).filter(Boolean)),
          );
          if (distinctRevUnits.length === 1) {
            resolvedUnitId = distinctRevUnits[0];
          }
          resolvedRencanaId = matchedRevFaExact[0].revisiId;
          matchType = 'exact-pagu';
        } else if (matchedRncExact.length > 0) {
          const distinctRncUnits = Array.from(
            new Set(matchedRncExact.map((item) => item.unitId).filter(Boolean)),
          );
          if (distinctRncUnits.length === 1) {
            resolvedUnitId = distinctRncUnits[0];
          }
          resolvedRencanaId = matchedRncExact[0].rencanaId;
          matchType = 'exact-rencana';
        } else {
          const akunPaguFallback = (options.existingPagu || []).filter(
            (p) => Number(p.tahun) === Number(targetYear) && extractAccountCode(p.akunBelanja) === akunKode,
          );
          const akunRncFallback = options.existingRencana.filter(
            (rItem) =>
              Number(rItem.tahun) === Number(targetYear) &&
              extractAccountCode(rItem.akunBelanja) === akunKode,
          );
          const fallbackPool = akunPaguFallback.length > 0 ? akunPaguFallback : akunRncFallback;
          const fallbackUnits = Array.from(
            new Set(fallbackPool.map((item) => item.unitId).filter(Boolean)),
          );
          if (fallbackUnits.length === 1) {
            resolvedUnitId = fallbackUnits[0];
            resolvedRencanaId =
              'paguId' in fallbackPool[0]
                ? fallbackPool[0].paguId
                : fallbackPool[0].rencanaId;
            matchType = 'akun-only';
          }
        }

        const resolvedUnitObj = options.unitKerja.find((u) => u.unitId === resolvedUnitId);
        const resolvedUnitLabel =
          resolvedUnitObj?.kodeUnit || resolvedUnitObj?.namaUnit || defaultUnitLabel;
        const statusNote =
          matchType === 'exact-pagu'
            ? `Cocok dengan Pagu (${resolvedUnitLabel})`
            : matchType === 'exact-rencana'
              ? `Cocok dengan Rencana (${resolvedUnitLabel})`
              : matchType === 'akun-only'
                ? `Cocok per Akun (${resolvedUnitLabel})`
                : `Unit default (${resolvedUnitLabel}) — periksa unit bila perlu`;

        const entry: ParsedFaRealisasiRow = {
          rowNumber: rowSeq++,
          selected: true,
          valid: true,
          statusNote,
          unitId: resolvedUnitId,
          unitLabel: resolvedUnitLabel,
          rencanaId: resolvedRencanaId,
          matchType,
          jenisBelanja: resolveJenisBelanjaKode(akunKode, undefined),
          akunKode,
          akunBelanja,
          uraian: namaKegiatan,
          nominalRealisasi,
          itemDetails: [],
          keterangan: `Realisasi FA Detail · ${namaKegiatan}`,
        };
        rows.push(entry);
        activeAccountEntry = entry;
      }
    }
  }

  if (!hasHeader && rows.length === 0) {
    throw new Error(
      'Format PDF tidak dikenali sebagai Laporan Realisasi SP2D / FA Detail 16 SAKTI (kolom "Periode Ini" tidak ditemukan).',
    );
  }

  return {
    sheetName: `PDF (${doc.numPages} Halaman)`,
    detectedMeta: detectedMeta || undefined,
    detectedTahun,
    detectedBulan,
    pdfReportedGrandTotal,
    skippedZeroCount,
    rows,
  };
}

export async function parsePokFile(
  buffer: ArrayBuffer,
  options: PokParseOptions,
): Promise<PokParseResult> {
  if (options.fileName.toLowerCase().endsWith('.pdf')) {
    return parsePokPdf(buffer, options);
  }
  return parsePokWorkbook(buffer, options);
}

export function parsePokWorkbook(
  buffer: ArrayBuffer,
  options: PokParseOptions,
): PokParseResult {
  const lowerName = options.fileName.toLowerCase();
  let workbook: XLSX.WorkBook;

  if (lowerName.endsWith('.csv') || lowerName.endsWith('.tsv') || lowerName.endsWith('.txt')) {
    const decoded = new TextDecoder('utf-8').decode(new Uint8Array(buffer)).replace(/^\uFEFF/, '');
    const delimiter = lowerName.endsWith('.tsv') ? '\t' : detectCsvDelimiter(decoded);
    workbook = XLSX.read(decoded, { type: 'string', FS: delimiter, raw: false });
  } else {
    workbook = XLSX.read(new Uint8Array(buffer), { type: 'array', raw: false });
  }

  const sheetNames = workbook.SheetNames || [];
  if (sheetNames.length === 0) {
    throw new Error('File POK tidak memiliki sheet/lembar kerja yang dapat dibaca.');
  }

  const activeSheet =
    options.sheetName && sheetNames.includes(options.sheetName) ? options.sheetName : sheetNames[0];
  const sheet = workbook.Sheets[activeSheet];
  const matrix = XLSX.utils.sheet_to_json<unknown[]>(sheet, {
    header: 1,
    defval: '',
    blankrows: false,
  });

  if (matrix.length === 0) {
    throw new Error('Lembar kerja POK kosong.');
  }

  const headerInfo = detectHeaderInfo(matrix);
  const { colIndices, headerRowIndex, detectedColumns } = headerInfo;

  if (colIndices.akun === -1 && colIndices.uraian === -1) {
    throw new Error(
      'Kolom POK tidak dikenali. Pastikan file memiliki header seperti "Nama Kegiatan", "Akun", dan "Pagu" / "Pagu Revisi".',
    );
  }
  if (colIndices.paguAwal === -1 && colIndices.paguRevisi === -1) {
    throw new Error(
      'Kolom nominal anggaran tidak ditemukan. Sertakan minimal kolom "Pagu" atau "Pagu Revisi".',
    );
  }

  const isSingleUraianHierarchy = colIndices.akun === -1 && colIndices.uraian !== -1;
  const hierarchyCtx: HierarchyContext = {
    program: '',
    kegiatan: '',
    output: '',
    subOutput: '',
    komponen: '',
    subKomponen: '',
  };

  const rows: ParsedPokRow[] = [];
  let lastActivityContext = '';

  for (let r = headerRowIndex + 1; r < matrix.length; r++) {
    const row = matrix[r] || [];
    const getCell = (idx: number) => (idx >= 0 ? normalizeText(row[idx]) : '');

    const rawUraian = getCell(colIndices.uraian);
    const rawAkun = getCell(colIndices.akun);
    const rawNamaAkun = getCell(colIndices.namaAkun);
    const rawUnit = getCell(colIndices.unit);
    const rawJenisBelanja = getCell(colIndices.jenisBelanja);
    const rawJenisRevisi = getCell(colIndices.jenisRevisi);
    const rawKeterangan = getCell(colIndices.keterangan);

    const parsedPaguAwal = colIndices.paguAwal >= 0 ? parseMoneyValue(row[colIndices.paguAwal]) : null;
    const parsedPaguRevisi =
      colIndices.paguRevisi >= 0 ? parseMoneyValue(row[colIndices.paguRevisi]) : null;
    const parsedTarget =
      colIndices.targetRealisasi >= 0 ? parseMoneyValue(row[colIndices.targetRealisasi]) : null;

    if (!rawUraian && !rawAkun && parsedPaguAwal === null && parsedPaguRevisi === null) {
      continue;
    }

    const { unitId, unitLabel } = resolveUnitFromCell(rawUnit, options.unitKerja, options.defaultUnitId);
    const explicitJenis =
      rawJenisBelanja === '51' || rawJenisBelanja === '52' || rawJenisBelanja === '53'
        ? rawJenisBelanja
        : undefined;

    // Handle single-column SAKTI FA Detail 16-Segmen Excel export
    if (isSingleUraianHierarchy) {
      if (updateHierarchyContext(hierarchyCtx, rawUraian)) {
        continue;
      }
      const inlineAkunMatch = rawUraian.match(/^(5[123]\d{4})\s+(.+)$/);
      if (inlineAkunMatch) {
        const akunKode = inlineAkunMatch[1];
        const akunBelanja = `${akunKode} - ${normalizeText(inlineAkunMatch[2])}`;
        const namaKegiatan = buildHierarchyActivityName(hierarchyCtx);
        rows.push(
          buildFinalRow({
            rowNumber: r + 1,
            uraian: namaKegiatan,
            akunKode,
            akunBelanja,
            explicitJenis,
            unitId,
            unitLabel,
            parsedPaguAwal,
            parsedPaguRevisi,
            parsedTarget,
            rawJenisRevisi,
            rawKeterangan,
            options,
          }),
        );
      }
      continue;
    }

    const combinedTextLow = `${rawUraian} ${rawAkun}`.toLowerCase();
    const akunKode = extractAccountCode(rawAkun);

    if (
      !akunKode &&
      /\b(jumlah|total|subtotal|sub total|grand total)\b/i.test(combinedTextLow)
    ) {
      continue;
    }

    // Handle SAKTI POK hierarchical parent row (e.g., Activity / Output / Component row before 6-digit accounts)
    if (!akunKode && rawUraian && (!rawAkun || rawAkun.length <= 12)) {
      lastActivityContext = rawUraian;
      if (colIndices.akun >= 0) {
        continue;
      }
    }

    const effectiveUraian = rawUraian || lastActivityContext;
    if (rawUraian && akunKode) {
      lastActivityContext = rawUraian;
    }

    let akunBelanja = rawAkun;
    if (rawAkun && rawNamaAkun && !rawAkun.toLowerCase().includes(rawNamaAkun.toLowerCase())) {
      akunBelanja = `${rawAkun} - ${rawNamaAkun}`;
    } else if (!rawAkun && rawNamaAkun) {
      akunBelanja = rawNamaAkun;
    }

    if (!akunBelanja) {
      rows.push({
        rowNumber: r + 1,
        selected: false,
        valid: false,
        statusNote: 'Kolom Akun Belanja kosong',
        unitId,
        unitLabel,
        jenisBelanja: resolveJenisBelanjaKode('', explicitJenis),
        akunKode: '',
        akunBelanja: '-',
        uraian: effectiveUraian || '-',
        paguAwal: parsedPaguAwal ?? 0,
        paguRevisi: parsedPaguRevisi ?? 0,
        targetRealisasi: parsedTarget ?? 0,
        jenisRevisi: 'Penambahan',
        nominalRevisi: 0,
        keterangan: rawKeterangan,
      });
      continue;
    }

    rows.push(
      buildFinalRow({
        rowNumber: r + 1,
        uraian: effectiveUraian,
        akunKode,
        akunBelanja,
        explicitJenis,
        unitId,
        unitLabel,
        parsedPaguAwal,
        parsedPaguRevisi,
        parsedTarget,
        rawJenisRevisi,
        rawKeterangan,
        options,
      }),
    );
  }

  return {
    sheetName: activeSheet,
    sheetNames,
    headerRowIndex: headerRowIndex + 1,
    detectedColumns,
    rows,
  };
}

export function buildPokTemplateRows(mode: PokImportMode, unitKerja: UnitKerja[]): Array<Record<string, string | number>> {
  const unit2 = unitKerja.filter((u) => u.tingkatPimpinan === 2);
  const u1 = unit2[0]?.kodeUnit || 'UMUM';
  const u2 = unit2[1]?.kodeUnit || 'PPA-I';
  const u3 = unit2[2]?.kodeUnit || 'PPA-II';

  if (mode === 'rencana') {
    return [
      {
        'Unit Kerja': u1,
        'Nama Kegiatan': 'Pembayaran Gaji dan Tunjangan Pegawai',
        'Akun': '511111 - Belanja Gaji Pokok PNS',
        'Pagu Awal': 650000000,
        'Target Realisasi': 650000000,
        'Keterangan': 'POK Awal Tahun Anggaran',
      },
      {
        'Unit Kerja': u1,
        'Nama Kegiatan': 'Operasional Perkantoran & Pemeliharaan Gedung',
        'Akun': '521111 - Belanja Keperluan Perkantoran',
        'Pagu Awal': 240000000,
        'Target Realisasi': 230000000,
        'Keterangan': 'POK Awal Tahun Anggaran',
      },
      {
        'Unit Kerja': u2,
        'Nama Kegiatan': 'Koordinasi & Asistensi Penyaluran TKD',
        'Akun': '524111 - Belanja Perjalanan Dinas Biasa',
        'Pagu Awal': 185000000,
        'Target Realisasi': 180000000,
        'Keterangan': 'POK Awal Tahun Anggaran',
      },
      {
        'Unit Kerja': u3,
        'Nama Kegiatan': 'Pengadaan Perangkat Kerja & Infrastruktur TI',
        'Akun': '532111 - Belanja Modal Peralatan dan Mesin',
        'Pagu Awal': 320000000,
        'Target Realisasi': 320000000,
        'Keterangan': 'POK Awal Tahun Anggaran',
      },
    ];
  }

  return [
    {
      'Unit Kerja': u1,
      'Nama Kegiatan': 'Penambahan Dukungan Pemeliharaan Gedung Kantor',
      'Akun': '523111 - Belanja Pemeliharaan Gedung dan Bangunan',
      'Pagu Awal': 120000000,
      'Pagu Revisi': 195000000,
      'Keterangan': 'Revisi penambahan pagu pemeliharaan gedung',
    },
    {
      'Unit Kerja': u2,
      'Nama Kegiatan': 'Efisiensi Perjalanan Dinas Biasa',
      'Akun': '524111 - Belanja Perjalanan Dinas Biasa',
      'Pagu Awal': 185000000,
      'Pagu Revisi': 135000000,
      'Keterangan': 'Revisi pengurangan / efisiensi anggaran perjalanan dinas',
    },
    {
      'Unit Kerja': u3,
      'Nama Kegiatan': 'Optimalisasi Belanja Modal Peralatan Kerja',
      'Akun': '532111 - Belanja Modal Peralatan dan Mesin',
      'Pagu Awal': 320000000,
      'Pagu Revisi': 360000000,
      'Keterangan': 'Penambahan perangkat kerja ruang rapat',
    },
  ];
}

export function buildPokTemplateWorkbook(mode: PokImportMode, unitKerja: UnitKerja[]): Uint8Array {
  const rows = buildPokTemplateRows(mode, unitKerja);
  const ws = XLSX.utils.json_to_sheet(rows);
  ws['!cols'] = [
    { wch: 14 },
    { wch: 44 },
    { wch: 38 },
    { wch: 18 },
    { wch: 18 },
    { wch: 36 },
  ];
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, mode === 'rencana' ? 'POK_Rencana' : 'POK_Revisi');
  const out = XLSX.write(wb, { type: 'array', bookType: 'xlsx' }) as ArrayBuffer | Uint8Array;
  return out instanceof Uint8Array ? out : new Uint8Array(out);
}

export function buildPokTemplateCsv(mode: PokImportMode, unitKerja: UnitKerja[]): string {
  const rows = buildPokTemplateRows(mode, unitKerja);
  const ws = XLSX.utils.json_to_sheet(rows);
  return XLSX.utils.sheet_to_csv(ws, { FS: ';' });
}

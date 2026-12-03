import type {
  JenisBelanjaKode,
  PaguBelanjaItem,
  PaguDokumenRecord,
  RealisasiBelanja,
  RencanaBelanja,
  RevisiBelanja,
  UnitKerja,
} from '../types/pintu';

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

export interface PaguDokumenDisplayItem extends PaguDokumenRecord {
  isPersisted: boolean;
  legacyKey?: string;
  paguIds?: string[];
  rencanaIds?: string[];
  revisiIds?: string[];
}

function makeLegacyAwalKey(
  r: Pick<RencanaBelanja | PaguBelanjaItem, 'tahun' | 'nomorDokumen' | 'tanggalDokumen'>,
): string {
  return `${Number(r.tahun) || 0}::${String(r.nomorDokumen || '').trim().toLowerCase()}::${String(r.tanggalDokumen || '').trim()}`;
}

function stableShortHash(input: string): string {
  let h = 2166136261;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0).toString(36).toUpperCase();
}

export function isFaDetailRencanaRecord(
  r: Pick<RencanaBelanja, 'sourceType' | 'batchId'>,
  paguDokumen: PaguDokumenRecord[] = [],
): boolean {
  if (r.sourceType === 'fa-detail-16') return true;
  const batchId = String(r.batchId || '').trim();
  if (!batchId) return false;
  if (batchId.startsWith('PAGU-DOC-')) return true;
  return paguDokumen.some((d) => String(d.dokumenId || '').trim() === batchId);
}

export function isFaDetailRevisiRecord(
  rev: Pick<RevisiBelanja, 'revisiId' | 'sourceType' | 'batchId' | 'pagu'>,
  paguDokumen: PaguDokumenRecord[] = [],
): boolean {
  if (rev.sourceType === 'fa-detail-16') return true;
  if (String(rev.revisiId || '').startsWith('REV-FA-')) return true;
  const hasNumericPagu =
    rev.pagu !== undefined &&
    rev.pagu !== null &&
    String(rev.pagu).trim() !== '' &&
    Number.isFinite(Number(rev.pagu));
  if (hasNumericPagu && rev.batchId) {
    return paguDokumen.some(
      (d) =>
        String(d.dokumenId || '').trim() === String(rev.batchId || '').trim() &&
        d.jenisData === 'Revisi',
    );
  }
  return false;
}

interface MergedPaguBelanjaItem extends PaguBelanjaItem {
  legacyRencanaId?: string;
  legacyRevisiId?: string;
}

export function splitMonthlyRencanaAndLegacyPagu(
  rencanaBelanja: RencanaBelanja[] = [],
  paguDokumen: PaguDokumenRecord[] = [],
): {
  monthlyRencana: RencanaBelanja[];
  legacyFaPagu: MergedPaguBelanjaItem[];
} {
  const monthlyRencana: RencanaBelanja[] = [];
  const legacyFaPagu: MergedPaguBelanjaItem[] = [];
  for (const r of rencanaBelanja) {
    if (isFaDetailRencanaRecord(r, paguDokumen)) {
      legacyFaPagu.push({
        paguId: r.rencanaId,
        legacyRencanaId: r.rencanaId,
        tahun: r.tahun,
        triwulan: r.triwulan,
        bulan: r.bulan,
        unitId: r.unitId,
        jenisBelanja: r.jenisBelanja,
        akunBelanja: r.akunBelanja,
        uraian: r.uraian,
        pagu: r.pagu,
        tanggalDokumen: r.tanggalDokumen,
        nomorDokumen: r.nomorDokumen,
        batchId: r.batchId,
        sourceType: 'fa-detail-16',
        updatedAt: r.updatedAt,
      });
    } else {
      monthlyRencana.push(r);
    }
  }
  return { monthlyRencana, legacyFaPagu };
}

export function splitRevisiDeltaAndFaSnapshots(
  revisiBelanja: RevisiBelanja[] = [],
  paguDokumen: PaguDokumenRecord[] = [],
): {
  deltaRevisi: RevisiBelanja[];
  faRevisiSnapshots: MergedPaguBelanjaItem[];
} {
  const deltaRevisi: RevisiBelanja[] = [];
  const faRevisiSnapshots: MergedPaguBelanjaItem[] = [];

  for (const rev of revisiBelanja) {
    if (isFaDetailRevisiRecord(rev, paguDokumen)) {
      const hasNumericPagu =
        rev.pagu !== undefined &&
        rev.pagu !== null &&
        String(rev.pagu).trim() !== '' &&
        Number.isFinite(Number(rev.pagu));
      const paguVal = hasNumericPagu
        ? Math.max(0, Number(rev.pagu) || 0)
        : Math.max(0, Number(rev.nominalRevisi) || 0);
      faRevisiSnapshots.push({
        paguId: rev.revisiId,
        legacyRevisiId: rev.revisiId,
        tahun: rev.tahun,
        triwulan: rev.triwulan,
        bulan: rev.bulan,
        unitId: rev.unitId,
        jenisBelanja: rev.jenisBelanja,
        akunBelanja: rev.akunBelanja,
        uraian: rev.uraian || rev.akunBelanja || '-',
        pagu: paguVal,
        tanggalDokumen: rev.tanggalRevisi,
        nomorDokumen: rev.nomorDokumen,
        batchId: rev.batchId,
        sourceType: 'fa-detail-16',
        updatedAt: rev.createdAt,
      });
    } else {
      deltaRevisi.push(rev);
    }
  }

  return { deltaRevisi, faRevisiSnapshots };
}

function mergePaguBelanjaSources(
  paguBelanja: PaguBelanjaItem[] = [],
  legacyFaPagu: MergedPaguBelanjaItem[] = [],
): MergedPaguBelanjaItem[] {
  const seenIds = new Set<string>();
  const merged: MergedPaguBelanjaItem[] = [];
  for (const p of paguBelanja) {
    if (!p?.paguId || seenIds.has(p.paguId)) continue;
    seenIds.add(p.paguId);
    merged.push(p);
  }
  for (const leg of legacyFaPagu) {
    if (!leg?.paguId || seenIds.has(leg.paguId)) continue;
    seenIds.add(leg.paguId);
    merged.push(leg);
  }
  return merged;
}

function makeLegacyRevKey(
  rev: Pick<RevisiBelanja, 'revisiId' | 'tahun' | 'revisiKe' | 'nomorDokumen' | 'tanggalRevisi' | 'kategoriRevisi' | 'jenisRevisi'>,
): string {
  const isPokRev = String(rev.revisiId || '').startsWith('REV-POK-');
  const hasGroupMeta = Boolean(rev.revisiKe || rev.nomorDokumen || isPokRev);
  if (!hasGroupMeta) {
    return `SINGLE::${rev.revisiId}`;
  }
  return `${Number(rev.tahun) || 0}::${rev.revisiKe || ''}::${String(rev.nomorDokumen || '').trim().toLowerCase()}::${String(rev.tanggalRevisi || '').trim()}::${String(rev.kategoriRevisi || rev.jenisRevisi || '').trim().toLowerCase()}`;
}

function comparePaguDocsChronological(a: PaguDokumenDisplayItem, b: PaguDokumenDisplayItem): number {
  const yrDiff = (Number(a.tahun) || 0) - (Number(b.tahun) || 0);
  if (yrDiff !== 0) return yrDiff;
  if (a.jenisData !== b.jenisData) {
    return a.jenisData === 'Pagu Awal' ? -1 : 1;
  }
  if (a.jenisData === 'Revisi' && b.jenisData === 'Revisi') {
    const revA = Number(a.revisiKe) || 0;
    const revB = Number(b.revisiKe) || 0;
    if (revA !== revB && (revA > 0 || revB > 0)) return revA - revB;
  }
  const tglDiff = String(a.tanggal || '').localeCompare(String(b.tanggal || ''));
  if (tglDiff !== 0) return tglDiff;
  return String(a.createdAt || '').localeCompare(String(b.createdAt || ''));
}

export function buildPaguHistoryList(params: {
  paguDokumen?: PaguDokumenRecord[];
  paguBelanja?: PaguBelanjaItem[];
  rencanaBelanja?: RencanaBelanja[];
  revisiBelanja?: RevisiBelanja[];
}): PaguDokumenDisplayItem[] {
  const { paguDokumen = [], paguBelanja = [], rencanaBelanja = [], revisiBelanja = [] } = params;
  const items: PaguDokumenDisplayItem[] = [];
  const persistedIds = new Set<string>();
  const paguIdsByBatch = new Map<string, string[]>();
  const rencanaIdsByBatch = new Map<string, string[]>();
  const revisiIdsByBatch = new Map<string, string[]>();

  const pushMapId = (map: Map<string, string[]>, batchId: string, id: string) => {
    if (!batchId || !id) return;
    const arr = map.get(batchId);
    if (arr) arr.push(id);
    else map.set(batchId, [id]);
  };

  for (const p of paguBelanja) {
    const bId = String(p.batchId || '').trim();
    if (bId && p.paguId) pushMapId(paguIdsByBatch, bId, p.paguId);
  }
  for (const r of rencanaBelanja) {
    const bId = String(r.batchId || '').trim();
    if (bId && r.rencanaId) pushMapId(rencanaIdsByBatch, bId, r.rencanaId);
  }
  for (const rev of revisiBelanja) {
    const bId = String(rev.batchId || '').trim();
    if (bId && rev.revisiId) pushMapId(revisiIdsByBatch, bId, rev.revisiId);
  }

  for (const doc of paguDokumen) {
    const docId = String(doc?.dokumenId || '').trim();
    if (!docId) continue;
    persistedIds.add(docId);
    items.push({
      ...doc,
      dokumenId: docId,
      tahun: Number(doc.tahun) || new Date().getFullYear(),
      bulan: Number(doc.bulan) || 1,
      paguTotal: Number(doc.paguTotal) || 0,
      netRevisi: doc.netRevisi !== undefined ? Number(doc.netRevisi) : undefined,
      revisiKe: doc.revisiKe !== undefined && Number(doc.revisiKe) > 0 ? Number(doc.revisiKe) : undefined,
      isPersisted: true,
      paguIds: paguIdsByBatch.get(docId) || [],
      rencanaIds: rencanaIdsByBatch.get(docId) || [],
      revisiIds: revisiIdsByBatch.get(docId) || [],
    });
  }

  // Synthesize legacy PaguBelanja / RNC-POK-* Pagu Awal rows that are not covered by paguDokumen
  const legacyAwalGroups = new Map<
    string,
    { rows: Array<PaguBelanjaItem | RencanaBelanja>; paguIds: string[]; rencanaIds: string[] }
  >();
  for (const p of paguBelanja) {
    const bId = String(p.batchId || '').trim();
    if (bId && persistedIds.has(bId)) continue;
    const key = bId ? `BATCH::${bId}` : makeLegacyAwalKey(p);
    const entry = legacyAwalGroups.get(key) || { rows: [], paguIds: [], rencanaIds: [] };
    entry.rows.push(p);
    if (p.paguId) entry.paguIds.push(p.paguId);
    legacyAwalGroups.set(key, entry);
  }
  for (const r of rencanaBelanja) {
    if (!r.rencanaId.startsWith('RNC-POK-') && !isFaDetailRencanaRecord(r, paguDokumen)) continue;
    const bId = String(r.batchId || '').trim();
    if (bId && persistedIds.has(bId)) continue;
    const key = bId ? `BATCH::${bId}` : makeLegacyAwalKey(r);
    const entry = legacyAwalGroups.get(key) || { rows: [], paguIds: [], rencanaIds: [] };
    entry.rows.push(r);
    if (r.rencanaId) entry.rencanaIds.push(r.rencanaId);
    legacyAwalGroups.set(key, entry);
  }

  for (const [legacyKey, entry] of legacyAwalGroups.entries()) {
    const group = entry.rows;
    const first = group[0];
    const yr = Number(first.tahun) || new Date().getFullYear();
    const bln = Number(first.bulan) || ((Number(first.triwulan) || 1) - 1) * 3 + 1;
    const tgl = first.tanggalDokumen || String(first.updatedAt || '').slice(0, 10) || `${yr}-01-01`;
    const totalPagu = group.reduce((sum, r) => sum + (Number(r.pagu) || 0), 0);
    const firstBatchId = String(first.batchId || '').trim();
    items.push({
      dokumenId: firstBatchId || `LEGACY-AWAL-${yr}-${stableShortHash(legacyKey)}`,
      tahun: yr,
      bulan: bln,
      tanggal: tgl,
      nomorDokumen: first.nomorDokumen || 'DIPA / POK Awal',
      jenisData: 'Pagu Awal',
      jenisRevisi: '-',
      revisiKe: undefined,
      paguTotal: totalPagu,
      jumlahAkun: group.length,
      createdAt: first.updatedAt || `${tgl}T00:00:00.000Z`,
      isPersisted: false,
      legacyKey,
      paguIds: entry.paguIds,
      rencanaIds: entry.rencanaIds,
      revisiIds: [],
    });
  }

  // Compute Pagu Awal baseline by year to estimate paguTotal for legacy revisions
  const awalTotalByYear = new Map<number, number>();
  for (const item of items) {
    if (item.jenisData === 'Pagu Awal') {
      awalTotalByYear.set(item.tahun, (awalTotalByYear.get(item.tahun) || 0) + item.paguTotal);
    }
  }

  // Synthesize legacy RevisiBelanja groups not covered by paguDokumen
  const legacyRevGroups = new Map<string, RevisiBelanja[]>();
  for (const rev of revisiBelanja) {
    const bId = String(rev.batchId || '').trim();
    if (bId && persistedIds.has(bId)) continue;
    const key = bId ? `BATCH::${bId}` : makeLegacyRevKey(rev);
    const list = legacyRevGroups.get(key);
    if (list) list.push(rev);
    else legacyRevGroups.set(key, [rev]);
  }

  const legacyRevItems: Array<{ item: PaguDokumenDisplayItem; snapshotTotal: number | null }> = [];
  for (const [legacyKey, group] of legacyRevGroups.entries()) {
    const first = group[0];
    const yr = Number(first.tahun) || new Date().getFullYear();
    const bln = resolveRevisiBulan(first);
    const netRevisi = group.reduce((sum, rev) => sum + getSignedRevisiNominal(rev), 0);
    const firstBatchId = String(first.batchId || '').trim();
    const isFaSnapshotGroup = group.every((g) => isFaDetailRevisiRecord(g, paguDokumen));
    const snapshotTotal = isFaSnapshotGroup
      ? group.reduce(
          (sum, rev) =>
            sum +
            (rev.pagu !== undefined && String(rev.pagu).trim() !== ''
              ? Number(rev.pagu) || 0
              : Number(rev.nominalRevisi) || 0),
          0,
        )
      : null;
    legacyRevItems.push({
      snapshotTotal,
      item: {
        dokumenId: firstBatchId || `LEGACY-REV-${yr}-${stableShortHash(legacyKey)}`,
        tahun: yr,
        bulan: bln,
        tanggal: first.tanggalRevisi || `${yr}-01-01`,
        nomorDokumen: first.nomorDokumen || '-',
        jenisData: 'Revisi',
        jenisRevisi: first.kategoriRevisi || first.jenisRevisi || 'Revisi',
        revisiKe: first.revisiKe && Number(first.revisiKe) > 0 ? Number(first.revisiKe) : undefined,
        paguTotal: snapshotTotal ?? 0,
        netRevisi,
        jumlahAkun: group.length,
        createdBy: first.createdBy,
        createdAt: first.createdAt || `${first.tanggalRevisi || yr + '-01-01'}T00:00:00.000Z`,
        isPersisted: false,
        legacyKey,
        paguIds: firstBatchId ? paguIdsByBatch.get(firstBatchId) || [] : [],
        rencanaIds: firstBatchId ? rencanaIdsByBatch.get(firstBatchId) || [] : [],
        revisiIds: group.map((g) => g.revisiId).filter(Boolean),
      },
    });
  }

  legacyRevItems.sort((a, b) => comparePaguDocsChronological(a.item, b.item));
  const runningYearNet = new Map<number, number>();
  for (const { item, snapshotTotal } of legacyRevItems) {
    const prevNet = runningYearNet.get(item.tahun) || 0;
    const nextNet = prevNet + (item.netRevisi || 0);
    runningYearNet.set(item.tahun, nextNet);
    if (snapshotTotal === null) {
      const baseAwal = awalTotalByYear.get(item.tahun) || 0;
      item.paguTotal = Math.max(0, baseAwal + nextNet);
    }
    items.push(item);
  }

  // Return newest first for history table
  return items.sort((a, b) => comparePaguDocsChronological(b, a));
}

export function resolveActiveBudgetSlice(params: {
  rencanaBelanja: RencanaBelanja[];
  paguBelanja?: PaguBelanjaItem[];
  revisiBelanja?: RevisiBelanja[];
  paguDokumen?: PaguDokumenRecord[];
  defaultPaguByYear?: Record<string, string>;
  tahun: number;
}): {
  rencanaBelanja: RencanaBelanja[];
  paguBelanja: MergedPaguBelanjaItem[];
  revisiBelanja: RevisiBelanja[];
  activeDoc: PaguDokumenDisplayItem | null;
} {
  const {
    rencanaBelanja,
    paguBelanja = [],
    revisiBelanja = [],
    paguDokumen = [],
    defaultPaguByYear,
    tahun,
  } = params;
  const targetYear = Number(tahun);
  const { monthlyRencana, legacyFaPagu } = splitMonthlyRencanaAndLegacyPagu(rencanaBelanja, paguDokumen);
  const { deltaRevisi, faRevisiSnapshots } = splitRevisiDeltaAndFaSnapshots(revisiBelanja, paguDokumen);
  const allPagu = mergePaguBelanjaSources(paguBelanja, [...legacyFaPagu, ...faRevisiSnapshots]);

  const yearDocs = buildPaguHistoryList({
    paguDokumen,
    paguBelanja,
    rencanaBelanja,
    revisiBelanja,
  })
    .filter((d) => Number(d.tahun) === targetYear)
    .sort(comparePaguDocsChronological);

  if (yearDocs.length === 0) {
    return { rencanaBelanja: monthlyRencana, paguBelanja: allPagu, revisiBelanja: deltaRevisi, activeDoc: null };
  }

  const activeDocId = defaultPaguByYear?.[String(targetYear)];
  const explicitIdx = activeDocId ? yearDocs.findIndex((d) => d.dokumenId === activeDocId) : -1;
  const effectiveIdx = explicitIdx !== -1 ? explicitIdx : yearDocs.length - 1;
  const activeDoc = explicitIdx !== -1 ? yearDocs[explicitIdx] : null;
  const targetDoc = yearDocs[effectiveIdx];
  const yearAwalDocs = yearDocs.filter((d) => d.jenisData === 'Pagu Awal');
  const persistedDocIdSet = new Set(yearDocs.filter((d) => d.isPersisted).map((d) => d.dokumenId));

  const matchesDocPagu = (
    doc: PaguDokumenDisplayItem | null,
    item: Pick<RencanaBelanja | PaguBelanjaItem, 'tahun' | 'batchId' | 'nomorDokumen' | 'tanggalDokumen'>,
  ) => {
    if (!doc) return false;
    const itemBatch = String(item.batchId || '').trim();
    const docId = String(doc.dokumenId || '').trim();
    if (doc.isPersisted) {
      if (itemBatch && itemBatch === docId) return true;
      // Safe fallback for legacy/untagged Pagu Awal rows recorded before batchId column existed
      if (
        doc.jenisData === 'Pagu Awal' &&
        (!itemBatch || !persistedDocIdSet.has(itemBatch))
      ) {
        const docNomor = String(doc.nomorDokumen || '').trim().toLowerCase();
        const itemNomor = String(item.nomorDokumen || '').trim().toLowerCase();
        if (docNomor && docNomor !== '-' && itemNomor && docNomor === itemNomor) {
          return true;
        }
        if (yearAwalDocs.length === 1 && !itemBatch) {
          return true;
        }
      }
      return false;
    }
    const key = itemBatch ? `BATCH::${itemBatch}` : makeLegacyAwalKey(item);
    return key === doc.legacyKey || (Boolean(doc.legacyKey) && key === doc.legacyKey);
  };

  // Jika dokumen target memiliki snapshot per akun (Pagu Awal di PaguBelanja atau FA Detail Revisi di RevisiBelanja),
  // gunakan nilai pagu dokumen tersebut secara langsung (menggantikan Pagu Awal per akun, tanpa +/- delta).
  const targetSnapshotPagu = allPagu.filter(
    (p) => Number(p.tahun) === targetYear && matchesDocPagu(targetDoc, p),
  );

  if (targetSnapshotPagu.length > 0) {
    const filteredPagu = allPagu.filter((p) => {
      if (Number(p.tahun) !== targetYear) return true;
      return matchesDocPagu(targetDoc, p);
    });
    const filteredRencana = monthlyRencana.filter((r) => {
      if (Number(r.tahun) !== targetYear) return true;
      if (!r.rencanaId.startsWith('RNC-POK-')) return true;
      return targetDoc.jenisData === 'Pagu Awal' && matchesDocPagu(targetDoc, r);
    });
    const filteredRevisi = deltaRevisi.filter((rev) => Number(rev.tahun) !== targetYear);
    return {
      rencanaBelanja: filteredRencana,
      paguBelanja: filteredPagu,
      revisiBelanja: filteredRevisi,
      activeDoc,
    };
  }

  // Fallback untuk dokumen revisi berbasis delta/manual (tanpa snapshot FA Detail tersendiri):
  // cari baseline snapshot terdekat sebelumnya (FA Detail Revisi atau Pagu Awal) + akumulasi revisi delta setelahnya.
  let baseSnapshotIdx = -1;
  for (let i = effectiveIdx; i >= 0; i--) {
    const docCandidate = yearDocs[i];
    const hasOwnSnapshot = allPagu.some(
      (p) => Number(p.tahun) === targetYear && matchesDocPagu(docCandidate, p),
    );
    if (hasOwnSnapshot || docCandidate.jenisData === 'Pagu Awal') {
      baseSnapshotIdx = i;
      break;
    }
  }
  if (baseSnapshotIdx === -1) {
    baseSnapshotIdx = yearDocs.findIndex((d) => d.jenisData === 'Pagu Awal');
  }
  const baseDoc = baseSnapshotIdx !== -1 ? yearDocs[baseSnapshotIdx] : null;

  const filteredPagu = allPagu.filter((p) => {
    if (Number(p.tahun) !== targetYear) return true;
    return matchesDocPagu(baseDoc, p);
  });

  const filteredRencana = monthlyRencana.filter((r) => {
    if (Number(r.tahun) !== targetYear) return true;
    if (!r.rencanaId.startsWith('RNC-POK-')) return true;
    return matchesDocPagu(baseDoc, r);
  });

  let filteredRevisi: RevisiBelanja[];
  if (targetDoc.jenisData === 'Pagu Awal') {
    filteredRevisi = deltaRevisi.filter((rev) => Number(rev.tahun) !== targetYear);
  } else {
    const startIdx = baseSnapshotIdx !== -1 && baseSnapshotIdx < effectiveIdx ? baseSnapshotIdx + 1 : 0;
    const activeRevDocs = yearDocs
      .slice(startIdx, effectiveIdx + 1)
      .filter((d) => d.jenisData === 'Revisi');
    const allowedBatchIds = new Set(
      activeRevDocs.filter((d) => d.isPersisted).map((d) => d.dokumenId),
    );
    const allowedLegacyKeys = new Set(
      activeRevDocs.filter((d) => !d.isPersisted && d.legacyKey).map((d) => d.legacyKey as string),
    );

    filteredRevisi = deltaRevisi.filter((rev) => {
      if (Number(rev.tahun) !== targetYear) return true;
      if (rev.batchId && allowedBatchIds.has(rev.batchId)) return true;
      if (!rev.batchId || !paguDokumen.some((d) => d.dokumenId === rev.batchId)) {
        const key = rev.batchId ? `BATCH::${rev.batchId}` : makeLegacyRevKey(rev);
        return allowedLegacyKeys.has(key);
      }
      return false;
    });
  }

  return {
    rencanaBelanja: filteredRencana,
    paguBelanja: filteredPagu,
    revisiBelanja: filteredRevisi,
    activeDoc,
  };
}

export function getAvailableBudgetYears(
  rencanaBelanja: RencanaBelanja[],
  realisasiBelanja: RealisasiBelanja[],
  revisiBelanja: RevisiBelanja[] = [],
  paguDokumen: PaguDokumenRecord[] = [],
  paguBelanja: PaguBelanjaItem[] = [],
): number[] {
  const years = new Set<number>();
  for (const r of rencanaBelanja) {
    if (r.tahun) years.add(Number(r.tahun));
  }
  for (const p of paguBelanja) {
    if (p.tahun) years.add(Number(p.tahun));
  }
  for (const r of realisasiBelanja) {
    if (r.tahun) years.add(Number(r.tahun));
  }
  for (const r of revisiBelanja) {
    if (r.tahun) years.add(Number(r.tahun));
  }
  for (const d of paguDokumen) {
    if (d.tahun) years.add(Number(d.tahun));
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
  paguBelanja?: PaguBelanjaItem[];
  realisasiBelanja: RealisasiBelanja[];
  revisiBelanja?: RevisiBelanja[];
  paguDokumen?: PaguDokumenRecord[];
  defaultPaguByYear?: Record<string, string>;
  tahun: number;
  unitId?: string;
}): JenisBelanjaTriwulanSummary {
  const {
    rencanaBelanja: rawRencana,
    paguBelanja: rawPagu = [],
    realisasiBelanja,
    revisiBelanja: rawRevisi = [],
    paguDokumen,
    defaultPaguByYear,
    tahun,
    unitId,
  } = params;
  const { rencanaBelanja, paguBelanja, revisiBelanja } = resolveActiveBudgetSlice({
    rencanaBelanja: rawRencana,
    paguBelanja: rawPagu,
    revisiBelanja: rawRevisi,
    paguDokumen,
    defaultPaguByYear,
    tahun,
  });
  const refById = new Map<string, Pick<RencanaBelanja, 'akunBelanja' | 'jenisBelanja' | 'uraian'>>();
  for (const r of rawRencana) {
    refById.set(r.rencanaId, r);
  }
  for (const p of rawPagu) {
    if (!refById.has(p.paguId)) {
      refById.set(p.paguId, p);
    }
  }
  for (const rev of rawRevisi) {
    if (rev.revisiId && !refById.has(rev.revisiId)) {
      refById.set(rev.revisiId, {
        akunBelanja: rev.akunBelanja,
        jenisBelanja: rev.jenisBelanja,
        uraian: rev.uraian || rev.akunBelanja || '',
      });
    }
  }

  const matchesUnit = (itemUnitId?: string) => !unitId || unitId === 'ALL' || itemUnitId === unitId;
  const hasAuthoritativePaguForYear = paguBelanja.some((p) => Number(p.tahun) === Number(tahun));

  const paguYear = paguBelanja.filter(
    (p) => Number(p.tahun) === tahun && matchesUnit(p.unitId),
  );
  const rencanaYear = rencanaBelanja.filter(
    (r) => Number(r.tahun) === tahun && matchesUnit(r.unitId),
  );
  const revisiYear = revisiBelanja.filter(
    (r) => Number(r.tahun) === tahun && matchesUnit(r.unitId),
  );
  const realisasiYear = realisasiBelanja.filter(
    (r) => Number(r.tahun) === tahun && matchesUnit(r.unitId),
  );

  const { baselineItems: legacyBaseline } = hasAuthoritativePaguForYear
    ? { baselineItems: [] as RencanaBelanja[] }
    : selectBaselineRencanaRows(rencanaYear, paguYear);
  const paguAwalByJenis: Record<JenisBelanjaKode, number> = {
    '51': 0,
    '52': 0,
    '53': 0,
  };

  for (const p of paguYear) {
    const kode = resolveJenisBelanjaKode(p.akunBelanja, p.jenisBelanja);
    paguAwalByJenis[kode] += Number(p.pagu) || 0;
  }
  for (const r of legacyBaseline) {
    const kode = resolveJenisBelanjaKode(r.akunBelanja, r.jenisBelanja);
    paguAwalByJenis[kode] += Number(r.pagu) || 0;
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
    const linked = refById.get(r.rencanaId);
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

function makeBaselineScopeKey(
  r: Pick<RencanaBelanja | PaguBelanjaItem, 'unitId' | 'akunBelanja' | 'jenisBelanja' | 'uraian'>,
): string {
  return `${r.unitId}::${resolveJenisBelanjaKode(r.akunBelanja, r.jenisBelanja)}::${extractAkunCodeForMatch(r.akunBelanja)}::${normalizeTextForMatch(r.uraian)}`;
}

/**
 * Memilih baris baseline Pagu Awal dari daftar rencana belanja tahun berjalan (hanya untuk fallback/legacy):
 * - Jika sudah ada baris pada tabel PaguBelanja (FA Detail), rencana bulanan manual tidak dijumlahkan ulang sebagai Pagu Awal.
 * - Memprioritaskan baris POK/legacy (!bulan atau RNC-POK-*) pada triwulan paling awal per scope yang belum ada di PaguBelanja.
 * - Jika belum ada PaguBelanja maupun POK/legacy sama sekali, fallback ke rencana manual bulan Januari (TW I).
 */
function selectBaselineRencanaRows(
  rencanaList: RencanaBelanja[],
  paguBelanjaList: PaguBelanjaItem[] = [],
): {
  baselineItems: RencanaBelanja[];
  hasPokForUnitJenis: Set<string>;
} {
  const byScope = new Map<string, RencanaBelanja[]>();
  const hasPokForUnitJenis = new Set<string>();
  const paguScopes = new Set<string>();

  for (const p of paguBelanjaList) {
    hasPokForUnitJenis.add(`${p.unitId}::${resolveJenisBelanjaKode(p.akunBelanja, p.jenisBelanja)}`);
    paguScopes.add(makeBaselineScopeKey(p));
  }

  for (const r of rencanaList) {
    if (r.rencanaId.startsWith('RNC-POK-')) {
      hasPokForUnitJenis.add(`${r.unitId}::${resolveJenisBelanjaKode(r.akunBelanja, r.jenisBelanja)}`);
    }
    const key = makeBaselineScopeKey(r);
    const list = byScope.get(key);
    if (list) {
      list.push(r);
    } else {
      byScope.set(key, [r]);
    }
  }

  const baselineItems: RencanaBelanja[] = [];

  if (paguBelanjaList.length > 0) {
    return { baselineItems, hasPokForUnitJenis };
  }

  for (const [scopeKey, rows] of byScope.entries()) {
    if (paguScopes.has(scopeKey)) {
      continue;
    }
    const pokOrLegacy = rows.filter((r) => !r.bulan || r.rencanaId.startsWith('RNC-POK-'));
    if (pokOrLegacy.length > 0) {
      let minTw = 4;
      for (const r of pokOrLegacy) {
        const tw = Number(r.triwulan);
        const safeTw = tw >= 1 && tw <= 4 ? tw : 1;
        if (safeTw < minTw) minTw = safeTw;
      }
      for (const r of pokOrLegacy) {
        const tw = Number(r.triwulan);
        const safeTw = tw >= 1 && tw <= 4 ? tw : 1;
        if (safeTw === minTw) {
          baselineItems.push(r);
        }
      }
      continue;
    }

    const manualJan = rows.find((r) => Number(r.triwulan) === 1 && Number(r.bulan) === 1);
    if (manualJan) {
      baselineItems.push(manualJan);
    }
  }

  return { baselineItems, hasPokForUnitJenis };
}

function resolveRevisiBulan(rev: Pick<RevisiBelanja, 'bulan' | 'tanggalRevisi' | 'triwulan'>): number {
  const explicit = Number(rev.bulan);
  if (explicit >= 1 && explicit <= 12) return Math.round(explicit);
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

export interface DaftarPaguBelanjaItem {
  key: string;
  tahun: number;
  unitId: string;
  jenisBelanja: JenisBelanjaKode;
  akunBelanja: string;
  akunKode: string;
  uraian: string;
  paguAwal: number;
  netRevisi: number;
  pagu: number;
  paguIds: string[];
  rencanaIds: string[];
  revisiIds: string[];
}

/**
 * Menyusun Daftar Pagu Belanja per Unit Kerja, Jenis/Akun & Uraian
 * berdasarkan dokumen Pagu Awal (FA Detail / PaguBelanja) + akumulasi revisi yang aktif sesuai pilihan Pagu Default.
 */
export function buildDaftarPaguBelanja(params: {
  rencanaBelanja: RencanaBelanja[];
  paguBelanja?: PaguBelanjaItem[];
  revisiBelanja?: RevisiBelanja[];
  paguDokumen?: PaguDokumenRecord[];
  defaultPaguByYear?: Record<string, string>;
  tahun: number;
}): {
  items: DaftarPaguBelanjaItem[];
  activeDoc: PaguDokumenDisplayItem | null;
} {
  const {
    rencanaBelanja: rawRencana,
    paguBelanja: rawPagu = [],
    revisiBelanja: rawRevisi = [],
    paguDokumen,
    defaultPaguByYear,
    tahun,
  } = params;

  const targetYear = Number(tahun);
  const activeSlice = resolveActiveBudgetSlice({
    rencanaBelanja: rawRencana,
    paguBelanja: rawPagu,
    revisiBelanja: rawRevisi,
    paguDokumen,
    defaultPaguByYear,
    tahun: targetYear,
  });

  const yearPagu = activeSlice.paguBelanja.filter((p) => Number(p.tahun) === targetYear);
  const yearRencana = activeSlice.rencanaBelanja.filter((r) => Number(r.tahun) === targetYear);
  const yearRevisi = activeSlice.revisiBelanja.filter((rev) => Number(rev.tahun) === targetYear);
  const { baselineItems: legacyBaseline } = selectBaselineRencanaRows(yearRencana, yearPagu);

  const rowMap = new Map<string, DaftarPaguBelanjaItem & { uraianNorm: string }>();

  const upsertBaselineRow = (row: {
    unitId: string;
    jenisBelanja?: JenisBelanjaKode | string;
    akunBelanja: string;
    uraian: string;
    pagu: number;
    paguId?: string;
    rencanaId?: string;
    revisiId?: string;
  }) => {
    const jenis = resolveJenisBelanjaKode(row.akunBelanja, row.jenisBelanja);
    const akunKode = extractAkunCodeForMatch(row.akunBelanja);
    const uraianNorm = normalizeTextForMatch(row.uraian);
    const key = `${row.unitId}::${jenis}::${akunKode}::${uraianNorm}`;
    const existing = rowMap.get(key);
    if (existing) {
      existing.paguAwal += Number(row.pagu) || 0;
      if (row.paguId && !existing.paguIds.includes(row.paguId)) {
        existing.paguIds.push(row.paguId);
      }
      if (row.rencanaId && !existing.rencanaIds.includes(row.rencanaId)) {
        existing.rencanaIds.push(row.rencanaId);
      }
      if (row.revisiId && !existing.revisiIds.includes(row.revisiId)) {
        existing.revisiIds.push(row.revisiId);
      }
    } else {
      rowMap.set(key, {
        key,
        tahun: targetYear,
        unitId: row.unitId,
        jenisBelanja: jenis,
        akunBelanja: row.akunBelanja || '-',
        akunKode,
        uraian: row.uraian || row.akunBelanja || '-',
        uraianNorm,
        paguAwal: Number(row.pagu) || 0,
        netRevisi: 0,
        pagu: Number(row.pagu) || 0,
        paguIds: row.paguId ? [row.paguId] : [],
        rencanaIds: row.rencanaId ? [row.rencanaId] : [],
        revisiIds: row.revisiId ? [row.revisiId] : [],
      });
    }
  };

  for (const p of yearPagu) {
    upsertBaselineRow({
      unitId: p.unitId,
      jenisBelanja: p.jenisBelanja,
      akunBelanja: p.akunBelanja,
      uraian: p.uraian,
      pagu: p.pagu,
      paguId: p.legacyRencanaId || p.legacyRevisiId ? undefined : p.paguId,
      rencanaId: p.legacyRencanaId,
      revisiId: p.legacyRevisiId,
    });
  }

  for (const r of legacyBaseline) {
    upsertBaselineRow({
      unitId: r.unitId,
      jenisBelanja: r.jenisBelanja,
      akunBelanja: r.akunBelanja,
      uraian: r.uraian,
      pagu: r.pagu,
      rencanaId: r.rencanaId,
    });
  }

  for (const rev of yearRevisi) {
    const jenis = resolveJenisBelanjaKode(rev.akunBelanja, rev.jenisBelanja);
    const akunStr = rev.akunBelanja || '';
    const akunKode = extractAkunCodeForMatch(akunStr);
    const uraianStr = rev.uraian || '';
    const uraianNorm = normalizeTextForMatch(uraianStr);
    const exactKey = `${rev.unitId}::${jenis}::${akunKode}::${uraianNorm}`;
    let target = rowMap.get(exactKey);

    if (!target && akunKode && !uraianNorm) {
      const sameAccount = Array.from(rowMap.values()).filter(
        (item) => item.unitId === rev.unitId && item.jenisBelanja === jenis && item.akunKode === akunKode,
      );
      if (sameAccount.length === 1) {
        target = sameAccount[0];
      }
    }

    if (!target) {
      const fallbackUraian = uraianStr || rev.keterangan || akunStr || '-';
      const fallbackNorm = normalizeTextForMatch(fallbackUraian);
      const key = `${rev.unitId}::${jenis}::${akunKode}::${fallbackNorm}`;
      target = rowMap.get(key);
      if (!target) {
        target = {
          key,
          tahun: targetYear,
          unitId: rev.unitId,
          jenisBelanja: jenis,
          akunBelanja: akunStr || '-',
          akunKode,
          uraian: fallbackUraian,
          uraianNorm: fallbackNorm,
          paguAwal: 0,
          netRevisi: 0,
          pagu: 0,
          paguIds: [],
          rencanaIds: [],
          revisiIds: [],
        };
        rowMap.set(key, target);
      }
    }

    target.netRevisi += getSignedRevisiNominal(rev);
    if (!target.revisiIds.includes(rev.revisiId)) {
      target.revisiIds.push(rev.revisiId);
    }
  }

  const items: DaftarPaguBelanjaItem[] = Array.from(rowMap.values())
    .map(({ uraianNorm: _uraianNorm, ...item }) => ({
      ...item,
      pagu: Math.max(0, item.paguAwal + item.netRevisi),
    }))
    .sort((a, b) => {
      if (a.jenisBelanja !== b.jenisBelanja) {
        return a.jenisBelanja.localeCompare(b.jenisBelanja);
      }
      const codeCmp = a.akunKode.localeCompare(b.akunKode);
      if (codeCmp !== 0) return codeCmp;
      const uraianCmp = a.uraian.localeCompare(b.uraian, 'id');
      if (uraianCmp !== 0) return uraianCmp;
      return a.unitId.localeCompare(b.unitId);
    });

  return {
    items,
    activeDoc: activeSlice.activeDoc,
  };
}

/**
 * Menghitung pagu efektif yang tersedia untuk digunakan pada bulan tertentu (1..12)
 * berdasarkan angka kolom Pagu pada Daftar Pagu Belanja (sesuai pilihan Default aktif)
 * dikurangi akumulasi realisasi sebelum bulan target.
 */
export function computeMonthlyEffectivePagu(params: {
  rencanaBelanja: RencanaBelanja[];
  paguBelanja?: PaguBelanjaItem[];
  revisiBelanja?: RevisiBelanja[];
  realisasiBelanja: RealisasiBelanja[];
  paguDokumen?: PaguDokumenRecord[];
  defaultPaguByYear?: Record<string, string>;
  tahun: number;
  bulan: number;
  unitId: string;
  jenisBelanja: JenisBelanjaKode | string;
  akunBelanja?: string;
  uraian?: string;
}): MonthlyEffectivePaguResult {
  const {
    rencanaBelanja: rawRencana,
    paguBelanja: rawPagu = [],
    revisiBelanja: rawRevisi = [],
    realisasiBelanja,
    paguDokumen,
    defaultPaguByYear,
    tahun,
    bulan,
    unitId,
    jenisBelanja,
    akunBelanja = '',
    uraian = '',
  } = params;

  const { items: daftarPaguItems } = buildDaftarPaguBelanja({
    rencanaBelanja: rawRencana,
    paguBelanja: rawPagu,
    revisiBelanja: rawRevisi,
    paguDokumen,
    defaultPaguByYear,
    tahun,
  });

  const targetBulan = Math.min(12, Math.max(1, Math.round(Number(bulan) || 1)));
  const targetKode = resolveJenisBelanjaKode(akunBelanja, jenisBelanja);
  const targetAkunCode = extractAkunCodeForMatch(akunBelanja);
  const targetUraianNorm = normalizeTextForMatch(uraian);

  const refById = new Map<string, Pick<RencanaBelanja, 'akunBelanja' | 'jenisBelanja' | 'uraian'>>();
  for (const r of rawRencana) {
    refById.set(r.rencanaId, r);
  }
  for (const p of rawPagu) {
    if (!refById.has(p.paguId)) {
      refById.set(p.paguId, p);
    }
  }
  for (const rev of rawRevisi) {
    if (rev.revisiId && !refById.has(rev.revisiId)) {
      refById.set(rev.revisiId, {
        akunBelanja: rev.akunBelanja,
        jenisBelanja: rev.jenisBelanja,
        uraian: rev.uraian || rev.akunBelanja || '',
      });
    }
  }

  const unitJenisItems = daftarPaguItems.filter(
    (item) => item.unitId === unitId && item.jenisBelanja === targetKode,
  );

  const matchedExact =
    targetAkunCode && targetUraianNorm
      ? unitJenisItems.filter(
          (item) =>
            item.akunKode === targetAkunCode &&
            normalizeTextForMatch(item.uraian) === targetUraianNorm,
        )
      : [];

  const matchedAkun =
    matchedExact.length === 0 && targetAkunCode
      ? unitJenisItems.filter((item) => item.akunKode === targetAkunCode)
      : [];

  let scopeLabel: MonthlyEffectivePaguResult['scopeLabel'] = 'Unit & Jenis Belanja';
  let scopedItems = unitJenisItems;
  if (matchedExact.length > 0) {
    scopeLabel = 'Output & Akun POK';
    scopedItems = matchedExact;
  } else if (matchedAkun.length > 0) {
    scopeLabel = 'Akun Belanja';
    scopedItems = matchedAkun;
  }

  const paguAwal = scopedItems.reduce((acc, item) => acc + item.paguAwal, 0);
  const akumulasiRevisi = scopedItems.reduce((acc, item) => acc + item.netRevisi, 0);
  const paguEfektif = scopedItems.reduce((acc, item) => acc + item.pagu, 0);

  const realisasiMatching = realisasiBelanja.filter((r) => {
    if (Number(r.tahun) !== Number(tahun)) return false;
    if (r.unitId !== unitId) return false;
    const linked = refById.get(r.rencanaId);
    const rKode = resolveJenisBelanjaKode(r.akunBelanja || linked?.akunBelanja, r.jenisBelanja || linked?.jenisBelanja);
    if (rKode !== targetKode) return false;
    if (scopeLabel === 'Output & Akun POK') {
      const rAkun = extractAkunCodeForMatch(r.akunBelanja || linked?.akunBelanja);
      if (rAkun !== targetAkunCode) return false;
      const linkedUraian = normalizeTextForMatch(r.uraian || linked?.uraian);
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
  paguBelanja?: PaguBelanjaItem[];
  realisasiBelanja: RealisasiBelanja[];
  revisiBelanja?: RevisiBelanja[];
  paguDokumen?: PaguDokumenRecord[];
  defaultPaguByYear?: Record<string, string>;
  tahun: number;
  bulan: number;
  unitId?: string;
}): MonthlyBudgetReport {
  const {
    rencanaBelanja: rawRencana,
    paguBelanja: rawPagu = [],
    realisasiBelanja,
    revisiBelanja: rawRevisi = [],
    paguDokumen,
    defaultPaguByYear,
    tahun,
    bulan,
    unitId,
  } = params;
  const { rencanaBelanja, paguBelanja, revisiBelanja } = resolveActiveBudgetSlice({
    rencanaBelanja: rawRencana,
    paguBelanja: rawPagu,
    revisiBelanja: rawRevisi,
    paguDokumen,
    defaultPaguByYear,
    tahun,
  });
  const targetBulan = Math.min(12, Math.max(1, Math.round(Number(bulan) || 1)));
  const matchesUnit = (itemUnitId?: string) => !unitId || unitId === 'ALL' || itemUnitId === unitId;

  const refById = new Map<string, Pick<RencanaBelanja, 'akunBelanja' | 'jenisBelanja' | 'uraian'>>();
  for (const r of rawRencana) {
    refById.set(r.rencanaId, r);
  }
  for (const p of rawPagu) {
    if (!refById.has(p.paguId)) {
      refById.set(p.paguId, p);
    }
  }
  for (const rev of rawRevisi) {
    if (rev.revisiId && !refById.has(rev.revisiId)) {
      refById.set(rev.revisiId, {
        akunBelanja: rev.akunBelanja,
        jenisBelanja: rev.jenisBelanja,
        uraian: rev.uraian || rev.akunBelanja || '',
      });
    }
  }

  const hasAuthoritativePaguForYear = paguBelanja.some((p) => Number(p.tahun) === Number(tahun));
  const paguYear = paguBelanja.filter((p) => Number(p.tahun) === Number(tahun) && matchesUnit(p.unitId));
  const rencanaYear = rencanaBelanja.filter((r) => Number(r.tahun) === Number(tahun) && matchesUnit(r.unitId));
  const revisiYear = revisiBelanja.filter((r) => Number(r.tahun) === Number(tahun) && matchesUnit(r.unitId));
  const realisasiYear = realisasiBelanja.filter((r) => Number(r.tahun) === Number(tahun) && matchesUnit(r.unitId));

  // 1. Deduplicate baseline Pagu Awal
  const { baselineItems: selectedLegacyBaseline, hasPokForUnitJenis } = selectBaselineRencanaRows(
    rencanaYear,
    paguYear,
  );
  const legacyBaseline = hasAuthoritativePaguForYear ? [] : selectedLegacyBaseline;
  const paguAwalByJenis: Record<JenisBelanjaKode, number> = { '51': 0, '52': 0, '53': 0 };

  for (const p of paguYear) {
    const kode = resolveJenisBelanjaKode(p.akunBelanja, p.jenisBelanja);
    paguAwalByJenis[kode] += Number(p.pagu) || 0;
  }
  for (const r of legacyBaseline) {
    const kode = resolveJenisBelanjaKode(r.akunBelanja, r.jenisBelanja);
    paguAwalByJenis[kode] += Number(r.pagu) || 0;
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
    const linked = refById.get(r.rencanaId);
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

  const addBaselineDetailRow = (r: {
    unitId: string;
    jenisBelanja?: JenisBelanjaKode | string;
    akunBelanja: string;
    uraian: string;
    pagu: number;
  }) => {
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
  };

  for (const p of paguYear) {
    addBaselineDetailRow(p);
  }
  for (const r of legacyBaseline) {
    addBaselineDetailRow(r);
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
    if (!hasAuthoritativePaguForYear && !hasPokForUnitJenis.has(`${uId}::${jenis}`)) {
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
    const linked = refById.get(r.rencanaId);
    const akunStr = r.akunBelanja || linked?.akunBelanja || '';
    const jenis = resolveJenisBelanjaKode(akunStr, r.jenisBelanja || linked?.jenisBelanja);
    const uraianStr = r.uraian || linked?.uraian || '';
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

export type ComparisonPeriodMode = 'bulanan' | 'triwulan' | 'semester' | 'tahunan';
export type SemesterNumber = 1 | 2;

export interface RencanaVsRealisasiBucket {
  key: string;
  label: string;
  shortLabel: string;
  subLabel?: string;
  rencana: number;
  realisasi: number;
  selisih: number;
  capaianPersen: number;
  monthNumber?: number;
  unitId?: string;
}

export interface RencanaVsRealisasiJenisStat {
  kode: JenisBelanjaKode;
  nama: string;
  rencana: number;
  realisasi: number;
  selisih: number;
  capaianPersen: number;
}

export interface RencanaVsRealisasiUnitStat {
  unitId: string;
  kodeUnit: string;
  namaUnit: string;
  rencana: number;
  realisasi: number;
  selisih: number;
  capaianPersen: number;
}

export interface RencanaVsRealisasiReport {
  periodeMode: ComparisonPeriodMode;
  periodeLabel: string;
  chartTitle: string;
  chartSubtitle: string;
  summary: {
    totalRencana: number;
    totalRealisasi: number;
    selisih: number;
    capaianPersen: number;
    rencanaCount: number;
    realisasiCount: number;
    statusLabel: string;
  };
  buckets: RencanaVsRealisasiBucket[];
  byJenis: RencanaVsRealisasiJenisStat[];
  byUnit: RencanaVsRealisasiUnitStat[];
}

function resolveRencanaBulan(r: Pick<RencanaBelanja, 'bulan' | 'triwulan'>): number {
  const bln = Number(r.bulan);
  if (bln >= 1 && bln <= 12) return Math.round(bln);
  const tw = Number(r.triwulan);
  if (tw >= 1 && tw <= 4) return (tw - 1) * 3 + 1;
  return 1;
}

function computeCapaianPersen(rencana: number, realisasi: number): number {
  if (rencana <= 0) return 0;
  return Number(((realisasi / rencana) * 100).toFixed(1));
}

export function computeRencanaVsRealisasiReport(params: {
  rencanaBelanja: RencanaBelanja[];
  realisasiBelanja: RealisasiBelanja[];
  paguBelanja?: PaguBelanjaItem[];
  revisiBelanja?: RevisiBelanja[];
  paguDokumen?: PaguDokumenRecord[];
  unitKerja: UnitKerja[];
  tahun: number;
  periodeMode: ComparisonPeriodMode;
  bulan: number;
  triwulan: TriwulanNumber;
  semester: SemesterNumber;
  unitId?: string;
}): RencanaVsRealisasiReport {
  const {
    rencanaBelanja,
    realisasiBelanja,
    paguBelanja = [],
    revisiBelanja = [],
    paguDokumen = [],
    unitKerja,
    tahun,
    periodeMode,
    bulan,
    triwulan,
    semester,
    unitId,
  } = params;

  const safeBulan = Math.min(12, Math.max(1, Math.round(Number(bulan) || 1)));
  const safeTw = (triwulan >= 1 && triwulan <= 4 ? triwulan : 1) as TriwulanNumber;
  const safeSemester: SemesterNumber = semester === 2 ? 2 : 1;
  const isAllUnits = !unitId || unitId === 'ALL';
  const matchesUnit = (itemUnitId?: string) => isAllUnits || itemUnitId === unitId;

  const refById = new Map<string, Pick<RencanaBelanja, 'akunBelanja' | 'jenisBelanja' | 'uraian'>>();
  for (const r of rencanaBelanja) {
    refById.set(r.rencanaId, r);
  }
  for (const p of paguBelanja) {
    if (!refById.has(p.paguId)) {
      refById.set(p.paguId, p);
    }
  }
  for (const rev of revisiBelanja) {
    if (rev.revisiId && !refById.has(rev.revisiId)) {
      refById.set(rev.revisiId, {
        akunBelanja: rev.akunBelanja,
        jenisBelanja: rev.jenisBelanja,
        uraian: rev.uraian || rev.akunBelanja || '',
      });
    }
  }

  let activeMonths: number[];
  let periodeLabel: string;
  if (periodeMode === 'bulanan') {
    activeMonths = [safeBulan];
    periodeLabel = `${BULAN_NAMES[safeBulan - 1]} ${tahun}`;
  } else if (periodeMode === 'triwulan') {
    const startM = (safeTw - 1) * 3 + 1;
    activeMonths = [startM, startM + 1, startM + 2];
    periodeLabel = `Triwulan ${TRIWULAN_ROMAN[safeTw]} (${BULAN_SHORT_NAMES[startM - 1]}–${BULAN_SHORT_NAMES[startM + 1]}) ${tahun}`;
  } else if (periodeMode === 'semester') {
    activeMonths = safeSemester === 1 ? [1, 2, 3, 4, 5, 6] : [7, 8, 9, 10, 11, 12];
    periodeLabel =
      safeSemester === 1 ? `Semester I (Jan–Jun) ${tahun}` : `Semester II (Jul–Des) ${tahun}`;
  } else {
    activeMonths = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12];
    periodeLabel = `Tahunan (Jan–Des) ${tahun}`;
  }

  const monthSet = new Set(activeMonths);

  const rencanaInPeriodAllUnits = rencanaBelanja.filter((r) => {
    if (isFaDetailRencanaRecord(r, paguDokumen)) return false;
    if (Number(r.tahun) !== Number(tahun)) return false;
    return monthSet.has(resolveRencanaBulan(r));
  });

  const realisasiInPeriodAllUnits = realisasiBelanja.filter((r) => {
    if (Number(r.tahun) !== Number(tahun)) return false;
    return monthSet.has(resolveRealisasiBulan(r));
  });

  const rencanaFiltered = rencanaInPeriodAllUnits.filter((r) => matchesUnit(r.unitId));
  const realisasiFiltered = realisasiInPeriodAllUnits.filter((r) => matchesUnit(r.unitId));

  let totalRencana = 0;
  let totalRealisasi = 0;

  const jenisAcc: Record<JenisBelanjaKode, { rencana: number; realisasi: number }> = {
    '51': { rencana: 0, realisasi: 0 },
    '52': { rencana: 0, realisasi: 0 },
    '53': { rencana: 0, realisasi: 0 },
  };

  const monthAcc = new Map<number, { rencana: number; realisasi: number }>();
  for (const m of activeMonths) {
    monthAcc.set(m, { rencana: 0, realisasi: 0 });
  }

  for (const r of rencanaFiltered) {
    const val = Number(r.targetRealisasi) || 0;
    const kode = resolveJenisBelanjaKode(r.akunBelanja, r.jenisBelanja);
    const bln = resolveRencanaBulan(r);
    totalRencana += val;
    jenisAcc[kode].rencana += val;
    const mEntry = monthAcc.get(bln);
    if (mEntry) mEntry.rencana += val;
  }

  for (const r of realisasiFiltered) {
    const val = Number(r.nominalRealisasi) || 0;
    const linked = refById.get(r.rencanaId);
    const kode = resolveJenisBelanjaKode(
      r.akunBelanja || linked?.akunBelanja,
      r.jenisBelanja || linked?.jenisBelanja,
    );
    const bln = resolveRealisasiBulan(r);
    totalRealisasi += val;
    jenisAcc[kode].realisasi += val;
    const mEntry = monthAcc.get(bln);
    if (mEntry) mEntry.realisasi += val;
  }

  const tingkat2Units = unitKerja.filter((u) => u.tingkatPimpinan === 2);
  const baseUnitList = tingkat2Units.length > 0 ? tingkat2Units : unitKerja;
  const unitAcc = new Map<
    string,
    { unitId: string; kodeUnit: string; namaUnit: string; rencana: number; realisasi: number }
  >();
  for (const u of baseUnitList) {
    unitAcc.set(u.unitId, {
      unitId: u.unitId,
      kodeUnit: u.kodeUnit || u.unitId,
      namaUnit: u.namaUnit || u.unitId,
      rencana: 0,
      realisasi: 0,
    });
  }

  for (const r of rencanaInPeriodAllUnits) {
    const val = Number(r.targetRealisasi) || 0;
    const existing = unitAcc.get(r.unitId);
    if (existing) {
      existing.rencana += val;
    } else {
      unitAcc.set(r.unitId, {
        unitId: r.unitId,
        kodeUnit: r.unitId,
        namaUnit: r.unitId,
        rencana: val,
        realisasi: 0,
      });
    }
  }

  for (const r of realisasiInPeriodAllUnits) {
    const val = Number(r.nominalRealisasi) || 0;
    const existing = unitAcc.get(r.unitId);
    if (existing) {
      existing.realisasi += val;
    } else {
      unitAcc.set(r.unitId, {
        unitId: r.unitId,
        kodeUnit: r.unitId,
        namaUnit: r.unitId,
        rencana: 0,
        realisasi: val,
      });
    }
  }

  const byJenis: RencanaVsRealisasiJenisStat[] = JENIS_BELANJA_META.map((meta) => {
    const entry = jenisAcc[meta.kode];
    return {
      kode: meta.kode,
      nama: meta.nama,
      rencana: entry.rencana,
      realisasi: entry.realisasi,
      selisih: entry.realisasi - entry.rencana,
      capaianPersen: computeCapaianPersen(entry.rencana, entry.realisasi),
    };
  });

  const byUnit: RencanaVsRealisasiUnitStat[] = Array.from(unitAcc.values())
    .map((u) => ({
      ...u,
      selisih: u.realisasi - u.rencana,
      capaianPersen: computeCapaianPersen(u.rencana, u.realisasi),
    }))
    .sort((a, b) => {
      const aMax = Math.max(a.rencana, a.realisasi);
      const bMax = Math.max(b.rencana, b.realisasi);
      if (bMax !== aMax) return bMax - aMax;
      return a.kodeUnit.localeCompare(b.kodeUnit);
    });

  let buckets: RencanaVsRealisasiBucket[];
  let chartTitle: string;
  let chartSubtitle: string;

  if (periodeMode === 'bulanan') {
    if (isAllUnits) {
      buckets = byUnit.map((u) => ({
        key: u.unitId,
        label: u.namaUnit,
        shortLabel: u.kodeUnit,
        subLabel: u.namaUnit,
        rencana: u.rencana,
        realisasi: u.realisasi,
        selisih: u.selisih,
        capaianPersen: u.capaianPersen,
        unitId: u.unitId,
      }));
      chartTitle = `Komparasi per Unit Kerja (${BULAN_NAMES[safeBulan - 1]} ${tahun})`;
      chartSubtitle = 'Target rencana vs realisasi aktual pada setiap Unit Kerja Pimpinan Tingkat 2';
    } else {
      const unitObj = unitKerja.find((u) => u.unitId === unitId);
      buckets = byJenis.map((j) => ({
        key: j.kode,
        label: `${j.kode} · ${j.nama}`,
        shortLabel: `${j.kode} ${j.nama.replace('Belanja ', '')}`,
        rencana: j.rencana,
        realisasi: j.realisasi,
        selisih: j.selisih,
        capaianPersen: j.capaianPersen,
      }));
      chartTitle = `Komparasi per Jenis Belanja (${BULAN_NAMES[safeBulan - 1]} ${tahun})`;
      chartSubtitle = `Target rencana vs realisasi pada ${unitObj?.namaUnit || unitId}`;
    }
  } else {
    buckets = activeMonths.map((m) => {
      const entry = monthAcc.get(m) || { rencana: 0, realisasi: 0 };
      const tw = Math.ceil(m / 3) as TriwulanNumber;
      return {
        key: `M-${m}`,
        label: `${BULAN_NAMES[m - 1]} ${tahun}`,
        shortLabel: BULAN_SHORT_NAMES[m - 1],
        subLabel: `TW ${TRIWULAN_ROMAN[tw]}`,
        rencana: entry.rencana,
        realisasi: entry.realisasi,
        selisih: entry.realisasi - entry.rencana,
        capaianPersen: computeCapaianPersen(entry.rencana, entry.realisasi),
        monthNumber: m,
      };
    });
    chartTitle =
      periodeMode === 'triwulan'
        ? `Komparasi Bulanan Triwulan ${TRIWULAN_ROMAN[safeTw]} (${tahun})`
        : periodeMode === 'semester'
          ? `Komparasi Bulanan Semester ${safeSemester === 1 ? 'I' : 'II'} (${tahun})`
          : `Komparasi Bulanan Sepanjang Tahun ${tahun}`;
    chartSubtitle =
      'Perbandingan batang Target Rencana Belanja vs Realisasi Belanja aktual pada periode terpilih';
  }

  const selisih = totalRealisasi - totalRencana;
  const capaianPersen = computeCapaianPersen(totalRencana, totalRealisasi);
  let statusLabel: string;
  if (totalRencana <= 0) {
    statusLabel = totalRealisasi > 0 ? 'Realisasi Tanpa Target Rencana' : 'Belum Ada Target Rencana';
  } else if (capaianPersen >= 100) {
    statusLabel = capaianPersen > 105 ? 'Melampaui Rencana' : 'Sesuai Rencana';
  } else if (capaianPersen >= 85) {
    statusLabel = 'Mendekati Rencana';
  } else {
    statusLabel = 'Di Bawah Rencana';
  }

  return {
    periodeMode,
    periodeLabel,
    chartTitle,
    chartSubtitle,
    summary: {
      totalRencana,
      totalRealisasi,
      selisih,
      capaianPersen,
      rencanaCount: rencanaFiltered.length,
      realisasiCount: realisasiFiltered.length,
      statusLabel,
    },
    buckets,
    byJenis,
    byUnit,
  };
}

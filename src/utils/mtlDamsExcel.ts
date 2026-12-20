import * as XLSX from 'xlsx';
import type { MtlDamsRecord } from '../types/pintu';

export const MTL_PROGRESS_PRESETS = [
  'Belum Dimulai',
  'Dalam Proses',
  'Menunggu Verifikasi',
  'Selesai',
] as const;

export type MtlProgressCategory = 'selesai' | 'proses' | 'belum';

export interface ParsedMtlDamsRow {
  rowNumber: number;
  record: MtlDamsRecord | null;
  rawPreview: {
    idMtl: string;
    sumberMtl: string;
    perihalMtl: string;
    uraianMtl: string;
    parameterPenyelesaian: string;
    uicUtama: string;
    uicPendukung: string;
    batasWaktu: string;
    progress: string;
    tautanDokumen: string;
  };
  errors: string[];
  isValid: boolean;
}

export interface ParsedMtlDamsImportResult {
  rows: ParsedMtlDamsRow[];
  validRecords: MtlDamsRecord[];
  errorCount: number;
  sheetName: string;
}

export function sanitizeMtlHttpUrl(raw?: string | null): string {
  const s = String(raw || '').trim();
  if (!s) return '';
  try {
    const parsed = new URL(s);
    if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
      return parsed.toString();
    }
    return '';
  } catch {
    return '';
  }
}

export function normalizeMtlDateCell(raw: unknown): string {
  if (raw === null || raw === undefined) return '';
  if (raw instanceof Date && !Number.isNaN(raw.getTime())) {
    const y = raw.getFullYear();
    const m = String(raw.getMonth() + 1).padStart(2, '0');
    const d = String(raw.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  }
  if (typeof raw === 'number' && Number.isFinite(raw) && raw > 20000 && raw < 80000) {
    const parsed = XLSX.SSF.parse_date_code(raw);
    if (parsed && parsed.y && parsed.m && parsed.d) {
      return `${String(parsed.y).padStart(4, '0')}-${String(parsed.m).padStart(2, '0')}-${String(parsed.d).padStart(2, '0')}`;
    }
  }
  const s = String(raw).trim();
  if (!s || s === '-') return '';
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;
  const isoPrefix = s.match(/^(\d{4}-\d{2}-\d{2})T/);
  if (isoPrefix) return isoPrefix[1];
  const dmy = s.match(/^(\d{1,2})[/\-.](\d{1,2})[/\-.](\d{4})$/);
  if (dmy) {
    const day = Number(dmy[1]);
    const month = Number(dmy[2]);
    const year = Number(dmy[3]);
    if (month >= 1 && month <= 12 && day >= 1 && day <= 31 && year >= 2000 && year <= 2100) {
      return `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
    }
  }
  return '';
}

export function extractMtlProgressPercent(progress?: string | null): number | null {
  const s = String(progress || '').trim();
  if (!s) return 0;
  const pctMatch = s.match(/(\d+(?:[.,]\d+)?)\s*%/);
  if (pctMatch) {
    const val = Number(pctMatch[1].replace(',', '.'));
    if (Number.isFinite(val)) return Math.max(0, Math.min(100, Math.round(val)));
  }
  if (/^\d+(?:[.,]\d+)?$/.test(s)) {
    const num = Number(s.replace(',', '.'));
    if (Number.isFinite(num)) {
      if (num > 0 && num <= 1) return Math.round(num * 100);
      return Math.max(0, Math.min(100, Math.round(num)));
    }
  }
  const lower = s.toLowerCase();
  if (
    lower.includes('selesai') ||
    lower.includes('tuntas') ||
    lower.includes('closed') ||
    lower.includes('done') ||
    lower.includes('tindak lanjut selesai')
  ) {
    return 100;
  }
  if (lower.includes('verifikasi') || lower.includes('review')) return 85;
  if (
    lower.includes('proses') ||
    lower.includes('progress') ||
    lower.includes('berjalan') ||
    lower.includes('sebagian') ||
    lower.includes('ongoing')
  ) {
    return 50;
  }
  if (lower.includes('belum')) return 0;
  return null;
}

export function resolveMtlProgressCategory(progress?: string | null): MtlProgressCategory {
  const pct = extractMtlProgressPercent(progress);
  const lower = String(progress || '').trim().toLowerCase();
  if (pct !== null) {
    if (pct >= 100) return 'selesai';
    if (pct > 0) return 'proses';
    return 'belum';
  }
  if (lower.includes('selesai') || lower.includes('tuntas') || lower.includes('closed') || lower.includes('done')) {
    return 'selesai';
  }
  if (lower && !lower.includes('belum')) return 'proses';
  return 'belum';
}

export function isMtlOverdue(record: Pick<MtlDamsRecord, 'batasWaktu' | 'progress'>, todayIso: string): boolean {
  const deadline = String(record.batasWaktu || '').trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(deadline)) return false;
  if (resolveMtlProgressCategory(record.progress) === 'selesai') return false;
  return deadline < todayIso;
}

export function resolveMtlProgressBadgeClass(category: MtlProgressCategory, overdue: boolean): string {
  if (category === 'selesai') {
    return 'bg-emerald-50 text-emerald-800 ring-1 ring-emerald-200 dark:bg-emerald-950/50 dark:text-emerald-200 dark:ring-emerald-700/60';
  }
  if (overdue) {
    return 'bg-rose-50 text-rose-800 ring-1 ring-rose-200 dark:bg-rose-950/50 dark:text-rose-200 dark:ring-rose-700/60';
  }
  if (category === 'proses') {
    return 'bg-sky-50 text-sky-800 ring-1 ring-sky-200 dark:bg-sky-950/50 dark:text-sky-200 dark:ring-sky-700/60';
  }
  return 'bg-slate-100 text-slate-700 ring-1 ring-slate-200 dark:bg-[#152A4A] dark:text-slate-200 dark:ring-[#2A456F]';
}

export function sanitizeMtlDamsRecords(list: unknown): MtlDamsRecord[] {
  if (!Array.isArray(list)) return [];
  const dedup = new Map<string, MtlDamsRecord>();
  list.forEach((rawItem, idx) => {
    if (!rawItem || typeof rawItem !== 'object') return;
    const item = rawItem as Partial<MtlDamsRecord>;
    const idMtl = String(item.idMtl || '').trim().slice(0, 80);
    const sumberMtl = String(item.sumberMtl || '').trim().slice(0, 120);
    const perihalMtl = String(item.perihalMtl || '').trim().slice(0, 250);
    if (!idMtl || !sumberMtl || !perihalMtl) return;
    const batasWaktu = normalizeMtlDateCell(item.batasWaktu);
    const tautanDokumen = sanitizeMtlHttpUrl(item.tautanDokumen);
    const progress = String(item.progress || 'Belum Dimulai').trim().slice(0, 120) || 'Belum Dimulai';
    const key = idMtl.toLowerCase();
    dedup.set(key, {
      id: String(item.id || `MTL-${idMtl.replace(/[^a-zA-Z0-9_-]/g, '') || idx + 1}`).trim(),
      idMtl,
      sumberMtl,
      perihalMtl,
      uraianMtl: String(item.uraianMtl || '').trim().slice(0, 2000),
      parameterPenyelesaian: String(item.parameterPenyelesaian || '').trim().slice(0, 1000),
      uicUtama: String(item.uicUtama || '').trim().slice(0, 120),
      ...(String(item.uicPendukung || '').trim()
        ? { uicPendukung: String(item.uicPendukung).trim().slice(0, 240) }
        : {}),
      ...(batasWaktu ? { batasWaktu } : {}),
      progress,
      ...(tautanDokumen ? { tautanDokumen } : {}),
      updatedAt: String(item.updatedAt || new Date().toISOString()),
    });
  });
  return Array.from(dedup.values());
}

const HEADER_ALIASES: Record<keyof ParsedMtlDamsRow['rawPreview'], string[]> = {
  idMtl: ['id mtl', 'idmtl', 'kode mtl', 'no mtl', 'id'],
  sumberMtl: ['sumber mtl', 'sumbermtl', 'sumber', 'asal mtl'],
  perihalMtl: ['perihal mtl', 'perihalmtl', 'perihal', 'judul mtl', 'judul'],
  uraianMtl: ['uraian mtl', 'uraianmtl', 'uraian', 'deskripsi', 'rekomendasi', 'temuan'],
  parameterPenyelesaian: [
    'parameter penyelesaian',
    'parameterpenyelesaian',
    'parameter',
    'kriteria penyelesaian',
    'indikator penyelesaian',
    'eviden wajib',
  ],
  uicUtama: ['uic utama', 'uicutama', 'uic', 'unit utama', 'pic utama', 'penanggung jawab'],
  uicPendukung: ['uic pendukung', 'uicpendukung', 'unit pendukung', 'pic pendukung'],
  batasWaktu: ['batas waktu', 'bataswaktu', 'deadline', 'target waktu', 'jatuh tempo', 'tgl batas'],
  progress: ['progress', 'progres', 'status', 'capaian', 'persentase', 'perkembangan'],
  tautanDokumen: [
    'tautan dokumen pendukung',
    'tautan dokumen',
    'tautan',
    'link dokumen pendukung',
    'link dokumen',
    'link eviden',
    'url dokumen',
    'link',
    'url',
  ],
};

function normalizeHeader(h: string): string {
  return String(h || '')
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function matchHeaderKey(header: string): keyof ParsedMtlDamsRow['rawPreview'] | null {
  const norm = normalizeHeader(header);
  if (!norm) return null;
  for (const [key, aliases] of Object.entries(HEADER_ALIASES) as Array<
    [keyof ParsedMtlDamsRow['rawPreview'], string[]]
  >) {
    if (aliases.includes(norm)) return key;
  }
  for (const [key, aliases] of Object.entries(HEADER_ALIASES) as Array<
    [keyof ParsedMtlDamsRow['rawPreview'], string[]]
  >) {
    if (aliases.some((alias) => norm.includes(alias))) return key;
  }
  return null;
}

export async function parseMtlDamsSpreadsheet(file: File): Promise<ParsedMtlDamsImportResult> {
  const buf = await file.arrayBuffer();
  const wb = XLSX.read(buf, { type: 'array', cellDates: true });
  const sheetName =
    wb.SheetNames.find((name) => name.toLowerCase().includes('mtl') || name.toLowerCase().includes('dams')) ||
    wb.SheetNames[0];
  if (!sheetName) {
    throw new Error('File Excel tidak memiliki sheet yang dapat dibaca.');
  }
  const sheet = wb.Sheets[sheetName];
  const matrix = XLSX.utils.sheet_to_json<unknown[]>(sheet, { header: 1, defval: '' });
  if (matrix.length === 0) {
    throw new Error('Sheet Excel kosong.');
  }

  let headerRowIdx = -1;
  let colMap = new Map<keyof ParsedMtlDamsRow['rawPreview'], number>();

  for (let r = 0; r < Math.min(matrix.length, 10); r++) {
    const row = Array.isArray(matrix[r]) ? matrix[r] : [];
    const map = new Map<keyof ParsedMtlDamsRow['rawPreview'], number>();
    row.forEach((cell, c) => {
      const key = matchHeaderKey(String(cell || ''));
      if (key && !map.has(key)) {
        map.set(key, c);
      }
    });
    if (map.has('idMtl') && (map.has('perihalMtl') || map.has('sumberMtl'))) {
      headerRowIdx = r;
      colMap = map;
      break;
    }
  }

  if (headerRowIdx === -1) {
    throw new Error(
      'Header kolom tidak ditemukan. Pastikan terdapat kolom ID MTL, Sumber MTL, Perihal MTL, dst. sesuai template.',
    );
  }

  const rows: ParsedMtlDamsRow[] = [];
  const validRecords: MtlDamsRecord[] = [];
  const nowIso = new Date().toISOString();

  for (let r = headerRowIdx + 1; r < matrix.length; r++) {
    const arr = Array.isArray(matrix[r]) ? matrix[r] : [];
    const readCell = (key: keyof ParsedMtlDamsRow['rawPreview']): unknown => {
      const c = colMap.get(key);
      return c === undefined ? '' : arr[c];
    };
    const rawId = String(readCell('idMtl') ?? '').trim();
    const rawSumber = String(readCell('sumberMtl') ?? '').trim();
    const rawPerihal = String(readCell('perihalMtl') ?? '').trim();
    const rawUraian = String(readCell('uraianMtl') ?? '').trim();
    const rawParam = String(readCell('parameterPenyelesaian') ?? '').trim();
    const rawUicUtama = String(readCell('uicUtama') ?? '').trim();
    const rawUicPendukung = String(readCell('uicPendukung') ?? '').trim();
    const rawBatasRaw = readCell('batasWaktu');
    const rawBatasText =
      rawBatasRaw instanceof Date
        ? normalizeMtlDateCell(rawBatasRaw)
        : String(rawBatasRaw ?? '').trim();
    const rawProgressCell = readCell('progress');
    let rawProgress = String(rawProgressCell ?? '').trim();
    if (typeof rawProgressCell === 'number' && Number.isFinite(rawProgressCell)) {
      rawProgress =
        rawProgressCell > 0 && rawProgressCell <= 1
          ? `${Math.round(rawProgressCell * 100)}%`
          : `${Math.round(rawProgressCell)}%`;
    }
    const rawTautan = String(readCell('tautanDokumen') ?? '').trim();

    const isBlankRow =
      !rawId &&
      !rawSumber &&
      !rawPerihal &&
      !rawUraian &&
      !rawParam &&
      !rawUicUtama &&
      !rawUicPendukung &&
      !rawBatasText &&
      !rawProgress &&
      !rawTautan;
    if (isBlankRow) continue;

    const errors: string[] = [];
    if (!rawId) errors.push('ID MTL wajib diisi');
    if (!rawSumber) errors.push('Sumber MTL wajib diisi');
    if (!rawPerihal) errors.push('Perihal MTL wajib diisi');

    const normalizedDate = normalizeMtlDateCell(rawBatasRaw);
    if (rawBatasText && rawBatasText !== '-' && !normalizedDate) {
      errors.push('Format Batas Waktu tidak valid (gunakan YYYY-MM-DD atau DD/MM/YYYY)');
    }

    const sanitizedUrl = rawTautan && rawTautan !== '-' ? sanitizeMtlHttpUrl(rawTautan) : '';
    if (rawTautan && rawTautan !== '-' && !sanitizedUrl) {
      errors.push('Tautan Dokumen harus diawali http:// atau https://');
    }

    const finalProgress = rawProgress || 'Belum Dimulai';
    const record: MtlDamsRecord | null =
      errors.length === 0
        ? {
            id: `MTL-${rawId.replace(/[^a-zA-Z0-9_-]/g, '') || r + 1}`,
            idMtl: rawId.slice(0, 80),
            sumberMtl: rawSumber.slice(0, 120),
            perihalMtl: rawPerihal.slice(0, 250),
            uraianMtl: rawUraian.slice(0, 2000),
            parameterPenyelesaian: rawParam.slice(0, 1000),
            uicUtama: rawUicUtama.slice(0, 120),
            ...(rawUicPendukung ? { uicPendukung: rawUicPendukung.slice(0, 240) } : {}),
            ...(normalizedDate ? { batasWaktu: normalizedDate } : {}),
            progress: finalProgress.slice(0, 120),
            ...(sanitizedUrl ? { tautanDokumen: sanitizedUrl } : {}),
            updatedAt: nowIso,
          }
        : null;

    if (record) validRecords.push(record);
    rows.push({
      rowNumber: r + 1,
      record,
      rawPreview: {
        idMtl: rawId,
        sumberMtl: rawSumber,
        perihalMtl: rawPerihal,
        uraianMtl: rawUraian,
        parameterPenyelesaian: rawParam,
        uicUtama: rawUicUtama,
        uicPendukung: rawUicPendukung,
        batasWaktu: normalizedDate || rawBatasText,
        progress: finalProgress,
        tautanDokumen: sanitizedUrl || rawTautan,
      },
      errors,
      isValid: errors.length === 0,
    });
  }

  return {
    rows,
    validRecords,
    errorCount: rows.filter((row) => !row.isValid).length,
    sheetName,
  };
}

const TEMPLATE_HEADERS = [
  'ID MTL',
  'Sumber MTL',
  'Perihal MTL',
  'Uraian MTL',
  'Parameter Penyelesaian',
  'UIC Utama',
  'UIC Pendukung',
  'Batas Waktu',
  'Progress',
  'Tautan Dokumen Pendukung',
];

export function downloadMtlDamsTemplateWorkbook(): void {
  const sampleRows = [
    [
      'DAMS-2026-001',
      'Kantor Pusat DJPb',
      'Pemenuhan Dokumen Pengawasan Kinerja TW II',
      'Menyampaikan rekapitulasi tindak lanjut rekomendasi atas evaluasi capaian IKU triwulan II.',
      'Laporan rekapitulasi dan bukti dukung telah diunggah dan diverifikasi.',
      'Bagian Umum',
      'Bidang PPA I, Bidang SKKI',
      '2026-12-31',
      'Dalam Proses',
      'https://drive.google.com/drive/folders/contoh-eviden-01',
    ],
    [
      'DAMS-2026-002',
      'Itjen Kemenkeu',
      'Pemutakhiran Data Inventaris BMN',
      'Melengkapi dokumentasi verifikasi kondisi barang milik negara hasil opname fisik.',
      'Berita acara opname fisik dan update SIMAN telah selesai 100%.',
      'Bagian Umum',
      'Subbagian Keuangan',
      '2026-11-30',
      'Selesai',
      'https://drive.google.com/drive/folders/contoh-eviden-02',
    ],
  ];

  const guideRows = [
    ['Kolom', 'Keterangan Pengisian'],
    ['ID MTL', 'Wajib. Kode unik tindak lanjut (jika ID MTL sama saat unggah ulang, data akan diperbarui otomatis).'],
    ['Sumber MTL', 'Wajib. Contoh: Kantor Pusat DJPb, Itjen Kemenkeu, BPK, APIP, dll.'],
    ['Perihal MTL', 'Wajib. Ringkasan judul/pokok tindak lanjut MTL DAMS.'],
    ['Uraian MTL', 'Opsional. Penjelasan rinci rekomendasi atau tindak lanjut yang harus dipenuhi.'],
    ['Parameter Penyelesaian', 'Opsional. Kriteria/bukti yang harus dipenuhi agar MTL dinyatakan selesai.'],
    ['UIC Utama', 'Opsional. Unit penanggung jawab utama.'],
    ['UIC Pendukung', 'Opsional. Unit pendukung (bisa dipisah koma jika lebih dari satu).'],
    ['Batas Waktu', 'Opsional. Format YYYY-MM-DD (contoh: 2026-12-31) atau DD/MM/YYYY.'],
    ['Progress', 'Opsional. Contoh: Belum Dimulai, Dalam Proses, Menunggu Verifikasi, Selesai, atau persentase seperti 75%.'],
    ['Tautan Dokumen Pendukung', 'Opsional. URL valid diawali https:// atau http:// menuju dokumen eviden.'],
  ];

  const wsMain = XLSX.utils.aoa_to_sheet([TEMPLATE_HEADERS, ...sampleRows]);
  wsMain['!cols'] = [
    { wch: 16 },
    { wch: 20 },
    { wch: 34 },
    { wch: 44 },
    { wch: 36 },
    { wch: 18 },
    { wch: 24 },
    { wch: 14 },
    { wch: 18 },
    { wch: 38 },
  ];

  const wsGuide = XLSX.utils.aoa_to_sheet(guideRows);
  wsGuide['!cols'] = [{ wch: 26 }, { wch: 76 }];

  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, wsMain, 'MTL DAMS');
  XLSX.utils.book_append_sheet(wb, wsGuide, 'Petunjuk');
  XLSX.writeFile(wb, 'Template_MTL_DAMS.xlsx');
}

export function exportMtlDamsWorkbook(records: MtlDamsRecord[]): void {
  const dataRows = records.map((r) => [
    r.idMtl,
    r.sumberMtl,
    r.perihalMtl,
    r.uraianMtl || '',
    r.parameterPenyelesaian || '',
    r.uicUtama || '',
    r.uicPendukung || '',
    r.batasWaktu || '',
    r.progress || '',
    r.tautanDokumen || '',
  ]);
  const ws = XLSX.utils.aoa_to_sheet([TEMPLATE_HEADERS, ...dataRows]);
  ws['!cols'] = [
    { wch: 16 },
    { wch: 20 },
    { wch: 34 },
    { wch: 44 },
    { wch: 36 },
    { wch: 18 },
    { wch: 24 },
    { wch: 14 },
    { wch: 18 },
    { wch: 38 },
  ];
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'MTL DAMS');
  const stamp = new Date().toISOString().slice(0, 10);
  XLSX.writeFile(wb, `Monitoring_MTL_DAMS_${stamp}.xlsx`);
}

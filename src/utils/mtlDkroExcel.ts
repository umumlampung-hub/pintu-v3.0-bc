import * as XLSX from 'xlsx';
import type { MtlDkroRecord } from '../types/pintu';
import {
  MTL_PROGRESS_PRESETS,
  extractMtlProgressPercent,
  isMtlOverdue,
  normalizeMtlDateCell,
  resolveMtlProgressBadgeClass,
  resolveMtlProgressCategory,
  sanitizeMtlHttpUrl,
} from './mtlDamsExcel';

export {
  MTL_PROGRESS_PRESETS,
  extractMtlProgressPercent,
  isMtlOverdue,
  normalizeMtlDateCell,
  resolveMtlProgressBadgeClass,
  resolveMtlProgressCategory,
  sanitizeMtlHttpUrl,
};

export interface ParsedMtlDkroRow {
  rowNumber: number;
  record: MtlDkroRecord | null;
  rawPreview: {
    idMtl: string;
    sumberMtl: string;
    perihalMtl: string;
    tindakLanjutMtl: string;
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

export interface ParsedMtlDkroImportResult {
  rows: ParsedMtlDkroRow[];
  validRecords: MtlDkroRecord[];
  errorCount: number;
  sheetName: string;
}

export function sanitizeMtlDkroRecords(list: unknown): MtlDkroRecord[] {
  if (!Array.isArray(list)) return [];
  const dedup = new Map<string, MtlDkroRecord>();
  list.forEach((rawItem, idx) => {
    if (!rawItem || typeof rawItem !== 'object') return;
    const item = rawItem as Partial<MtlDkroRecord>;
    const idMtl = String(item.idMtl || '').trim().slice(0, 80);
    const sumberMtl = String(item.sumberMtl || '').trim().slice(0, 120);
    const perihalMtl = String(item.perihalMtl || '').trim().slice(0, 250);
    if (!idMtl || !sumberMtl || !perihalMtl) return;
    const batasWaktu = normalizeMtlDateCell(item.batasWaktu);
    const tautanDokumen = sanitizeMtlHttpUrl(item.tautanDokumen);
    const progress = String(item.progress || 'Belum Dimulai').trim().slice(0, 120) || 'Belum Dimulai';
    const key = idMtl.toLowerCase();
    dedup.set(key, {
      id: String(item.id || `DKRO-${idMtl.replace(/[^a-zA-Z0-9_-]/g, '') || idx + 1}`).trim(),
      idMtl,
      sumberMtl,
      perihalMtl,
      tindakLanjutMtl: String(item.tindakLanjutMtl || '').trim().slice(0, 2000),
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

const DKRO_HEADER_ALIASES: Record<keyof ParsedMtlDkroRow['rawPreview'], string[]> = {
  idMtl: ['id mtl', 'idmtl', 'kode mtl', 'no mtl', 'id'],
  sumberMtl: ['sumber mtl', 'sumbermtl', 'sumber', 'asal mtl'],
  perihalMtl: ['perihal mtl', 'perihalmtl', 'perihal', 'judul mtl', 'judul'],
  tindakLanjutMtl: [
    'tindak lanjut mtl',
    'tindaklanjutmtl',
    'tindak lanjut',
    'uraian tindak lanjut',
    'uraian mtl',
    'uraian',
    'rencana aksi',
  ],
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
  progress: ['progress mtl', 'progres mtl', 'progress', 'progres', 'status', 'capaian', 'persentase'],
  tautanDokumen: [
    'tautan url dokumen pendukung',
    'url dokumen pendukung',
    'tautan dokumen pendukung',
    'tautan dokumen',
    'link dokumen pendukung',
    'link dokumen',
    'link eviden',
    'url dokumen',
    'tautan',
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

function matchHeaderKey(header: string): keyof ParsedMtlDkroRow['rawPreview'] | null {
  const norm = normalizeHeader(header);
  if (!norm) return null;
  for (const [key, aliases] of Object.entries(DKRO_HEADER_ALIASES) as Array<
    [keyof ParsedMtlDkroRow['rawPreview'], string[]]
  >) {
    if (aliases.includes(norm)) return key;
  }
  for (const [key, aliases] of Object.entries(DKRO_HEADER_ALIASES) as Array<
    [keyof ParsedMtlDkroRow['rawPreview'], string[]]
  >) {
    if (aliases.some((alias) => norm.includes(alias))) return key;
  }
  return null;
}

export async function parseMtlDkroSpreadsheet(file: File): Promise<ParsedMtlDkroImportResult> {
  const buf = await file.arrayBuffer();
  const wb = XLSX.read(buf, { type: 'array', cellDates: true });
  const sheetName =
    wb.SheetNames.find((name) => name.toLowerCase().includes('dkro') || name.toLowerCase().includes('mtl')) ||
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
  let colMap = new Map<keyof ParsedMtlDkroRow['rawPreview'], number>();

  for (let r = 0; r < Math.min(matrix.length, 10); r++) {
    const row = Array.isArray(matrix[r]) ? matrix[r] : [];
    const map = new Map<keyof ParsedMtlDkroRow['rawPreview'], number>();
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

  const rows: ParsedMtlDkroRow[] = [];
  const validRecords: MtlDkroRecord[] = [];
  const nowIso = new Date().toISOString();

  for (let r = headerRowIdx + 1; r < matrix.length; r++) {
    const arr = Array.isArray(matrix[r]) ? matrix[r] : [];
    const readCell = (key: keyof ParsedMtlDkroRow['rawPreview']): unknown => {
      const c = colMap.get(key);
      return c === undefined ? '' : arr[c];
    };
    const rawId = String(readCell('idMtl') ?? '').trim();
    const rawSumber = String(readCell('sumberMtl') ?? '').trim();
    const rawPerihal = String(readCell('perihalMtl') ?? '').trim();
    const rawTindakLanjut = String(readCell('tindakLanjutMtl') ?? '').trim();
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
      !rawTindakLanjut &&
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
      errors.push('Tautan URL Dokumen harus diawali http:// atau https://');
    }

    const finalProgress = rawProgress || 'Belum Dimulai';
    const record: MtlDkroRecord | null =
      errors.length === 0
        ? {
            id: `DKRO-${rawId.replace(/[^a-zA-Z0-9_-]/g, '') || r + 1}`,
            idMtl: rawId.slice(0, 80),
            sumberMtl: rawSumber.slice(0, 120),
            perihalMtl: rawPerihal.slice(0, 250),
            tindakLanjutMtl: rawTindakLanjut.slice(0, 2000),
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
        tindakLanjutMtl: rawTindakLanjut,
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

const DKRO_TEMPLATE_HEADERS = [
  'ID MTL',
  'Sumber MTL',
  'Perihal MTL',
  'Tindak Lanjut MTL',
  'Parameter Penyelesaian',
  'UIC Utama',
  'UIC Pendukung',
  'Batas Waktu',
  'Progress MTL',
  'Tautan URL Dokumen Pendukung',
];

export function downloadMtlDkroTemplateWorkbook(): void {
  const sampleRows = [
    [
      'DKRO-2026-001',
      'Kantor Pusat DJPb',
      'Penguatan Monitoring Mitigasi Risiko Operasional TW II',
      'Melakukan pembaruan register risiko dan menyampaikan laporan pemantauan rencana mitigasi kepada tim DKRO.',
      'Register risiko terbaru dan berita acara reviu mitigasi telah disahkan.',
      'Bidang SKKI',
      'Bagian Umum, Bidang PPA I',
      '2026-12-31',
      'Dalam Proses',
      'https://drive.google.com/drive/folders/contoh-dkro-01',
    ],
    [
      'DKRO-2026-002',
      'Unit Kepatuhan Internal',
      'Tindak Lanjut Evaluasi Pengendalian Intern',
      'Menyelesaikan pemutakhiran SOP layanan dan bukti sosialisasi internal.',
      'SOP revisi telah ditetapkan dan daftar hadir sosialisasi terarsip.',
      'Bagian Umum',
      'Subbagian Kepegawaian',
      '2026-11-30',
      'Selesai',
      'https://drive.google.com/drive/folders/contoh-dkro-02',
    ],
  ];

  const guideRows = [
    ['Kolom', 'Keterangan Pengisian'],
    ['ID MTL', 'Wajib. Kode unik tindak lanjut (jika ID MTL sama saat unggah ulang, data akan diperbarui otomatis).'],
    ['Sumber MTL', 'Wajib. Contoh: Kantor Pusat DJPb, DKRO, UKI, Itjen Kemenkeu, dll.'],
    ['Perihal MTL', 'Wajib. Ringkasan judul/pokok tindak lanjut MTL DKRO.'],
    ['Tindak Lanjut MTL', 'Opsional. Uraian rencana aksi atau tindak lanjut yang dilakukan.'],
    ['Parameter Penyelesaian', 'Opsional. Kriteria/bukti yang harus dipenuhi agar MTL dinyatakan selesai.'],
    ['UIC Utama', 'Opsional. Unit penanggung jawab utama.'],
    ['UIC Pendukung', 'Opsional. Unit pendukung (bisa dipisah koma jika lebih dari satu).'],
    ['Batas Waktu', 'Opsional. Format YYYY-MM-DD (contoh: 2026-12-31) atau DD/MM/YYYY.'],
    ['Progress MTL', 'Opsional. Contoh: Belum Dimulai, Dalam Proses, Menunggu Verifikasi, Selesai, atau persentase seperti 75%.'],
    ['Tautan URL Dokumen Pendukung', 'Opsional. URL valid diawali https:// atau http:// menuju dokumen eviden.'],
  ];

  const wsMain = XLSX.utils.aoa_to_sheet([DKRO_TEMPLATE_HEADERS, ...sampleRows]);
  wsMain['!cols'] = [
    { wch: 16 },
    { wch: 22 },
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
  wsGuide['!cols'] = [{ wch: 30 }, { wch: 76 }];

  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, wsMain, 'MTL DKRO');
  XLSX.utils.book_append_sheet(wb, wsGuide, 'Petunjuk');
  XLSX.writeFile(wb, 'Template_MTL_DKRO.xlsx');
}

export function exportMtlDkroWorkbook(records: MtlDkroRecord[]): void {
  const dataRows = records.map((r) => [
    r.idMtl,
    r.sumberMtl,
    r.perihalMtl,
    r.tindakLanjutMtl || '',
    r.parameterPenyelesaian || '',
    r.uicUtama || '',
    r.uicPendukung || '',
    r.batasWaktu || '',
    r.progress || '',
    r.tautanDokumen || '',
  ]);
  const ws = XLSX.utils.aoa_to_sheet([DKRO_TEMPLATE_HEADERS, ...dataRows]);
  ws['!cols'] = [
    { wch: 16 },
    { wch: 22 },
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
  XLSX.utils.book_append_sheet(wb, ws, 'MTL DKRO');
  const stamp = new Date().toISOString().slice(0, 10);
  XLSX.writeFile(wb, `Monitoring_MTL_DKRO_${stamp}.xlsx`);
}

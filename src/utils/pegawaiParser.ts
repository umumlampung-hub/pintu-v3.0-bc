import * as XLSX from 'xlsx';
import type { PegawaiRecord, UnitKerja } from '../types/pintu';

export interface ParsedPegawaiRow {
  rowNumber: number;
  nama: string;
  nip: string;
  tanggalLahir: string;
  pangkatGol: string;
  unitId: string;
  unitKerja: string;
  pendidikanTerakhir: string;
  eselon: string;
  jabatan: string;
  errors: string[];
  isValid: boolean;
}

const MONTH_ID_MAP: Record<string, number> = {
  jan: 1,
  januari: 1,
  january: 1,
  feb: 2,
  februari: 2,
  february: 2,
  mar: 3,
  maret: 3,
  march: 3,
  apr: 4,
  april: 4,
  mei: 5,
  may: 5,
  jun: 6,
  juni: 6,
  june: 6,
  jul: 7,
  juli: 7,
  july: 7,
  agu: 8,
  agt: 8,
  agustus: 8,
  aug: 8,
  august: 8,
  sep: 9,
  sept: 9,
  september: 9,
  okt: 10,
  oktober: 10,
  oct: 10,
  october: 10,
  nov: 11,
  november: 11,
  des: 12,
  desember: 12,
  dec: 12,
  december: 12,
};

function normalizeHeaderKey(raw: unknown): string {
  return String(raw || '')
    .toLowerCase()
    .replace(/[^a-z0-9]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function cleanNip(raw: unknown): string {
  if (raw === null || raw === undefined) return '';
  let str = String(raw).trim();
  if (str.startsWith("'")) str = str.slice(1).trim();
  // Hilangkan spasi/tanda hubung jika NIP diformat dengan pemisah
  const digitsOnly = str.replace(/[\s.-]/g, '');
  if (/^\d{8,24}$/.test(digitsOnly)) return digitsOnly;
  return str;
}

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

export function normalizeBirthDate(raw: unknown): string {
  if (raw === null || raw === undefined || raw === '') return '';

  if (raw instanceof Date && !Number.isNaN(raw.getTime())) {
    return `${raw.getFullYear()}-${pad2(raw.getMonth() + 1)}-${pad2(raw.getDate())}`;
  }

  if (typeof raw === 'number' && Number.isFinite(raw) && raw > 1000 && raw < 100000) {
    const parsed = XLSX.SSF.parse_date_code(raw);
    if (parsed && parsed.y && parsed.m && parsed.d) {
      return `${parsed.y}-${pad2(parsed.m)}-${pad2(parsed.d)}`;
    }
  }

  const str = String(raw).trim();
  if (!str) return '';

  // Numeric string Excel serial
  if (/^\d{4,5}(\.\d+)?$/.test(str)) {
    const num = Number(str);
    if (num > 1000 && num < 100000) {
      const parsed = XLSX.SSF.parse_date_code(num);
      if (parsed && parsed.y && parsed.m && parsed.d) {
        return `${parsed.y}-${pad2(parsed.m)}-${pad2(parsed.d)}`;
      }
    }
  }

  // YYYY-MM-DD atau YYYY/MM/DD
  const isoMatch = str.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})$/);
  if (isoMatch) {
    return `${isoMatch[1]}-${pad2(Number(isoMatch[2]))}-${pad2(Number(isoMatch[3]))}`;
  }

  // DD/MM/YYYY atau DD-MM-YYYY
  const dmyMatch = str.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})$/);
  if (dmyMatch) {
    const day = Number(dmyMatch[1]);
    const month = Number(dmyMatch[2]);
    const year = Number(dmyMatch[3]);
    if (month >= 1 && month <= 12 && day >= 1 && day <= 31) {
      return `${year}-${pad2(month)}-${pad2(day)}`;
    }
  }

  // "12 Agustus 1990" atau "12-Agu-1990"
  const textMatch = str.match(/^(\d{1,2})[\s-]+([A-Za-z]+)[\s-]+(\d{4})$/);
  if (textMatch) {
    const day = Number(textMatch[1]);
    const mNum = MONTH_ID_MAP[textMatch[2].toLowerCase()];
    const year = Number(textMatch[3]);
    if (mNum && day >= 1 && day <= 31) {
      return `${year}-${pad2(mNum)}-${pad2(day)}`;
    }
  }

  return str;
}

export function resolveUnitKerjaMatch(
  rawUnit: string,
  unitKerjaList: UnitKerja[],
): { unitId: string; unitKerja: string } {
  const cleaned = String(rawUnit || '').trim();
  if (!cleaned) {
    return { unitId: '', unitKerja: '' };
  }
  const low = cleaned.toLowerCase();
  const matched = unitKerjaList.find((u) => {
    const uId = u.unitId.toLowerCase();
    const kode = u.kodeUnit.toLowerCase();
    const nama = u.namaUnit.toLowerCase();
    return uId === low || kode === low || nama === low || nama.includes(low) || low.includes(kode);
  });
  if (matched) {
    return { unitId: matched.unitId, unitKerja: matched.namaUnit };
  }
  return { unitId: '', unitKerja: cleaned };
}

type FieldKey =
  | 'nama'
  | 'nip'
  | 'tanggalLahir'
  | 'pangkatGol'
  | 'unitKerja'
  | 'pendidikanTerakhir'
  | 'eselon'
  | 'jabatan';

const HEADER_ALIASES: Record<FieldKey, string[]> = {
  nama: ['nama', 'nama pegawai', 'nama lengkap', 'pegawai'],
  nip: ['nip', 'nip pegawai', 'nomor induk pegawai', 'nip baru'],
  tanggalLahir: ['tanggal lahir', 'tgl lahir', 'tanggal_lahir', 'tgl_lahir', 'ttl', 'lahir'],
  pangkatGol: ['pangkat gol', 'pangkat golongan', 'pangkat', 'golongan', 'gol', 'pangkat/gol'],
  unitKerja: ['unit kerja', 'unit', 'bidang', 'bagian', 'bidang bagian', 'satuan kerja', 'unit_kerja'],
  pendidikanTerakhir: ['pendidikan terakhir', 'pendidikan', 'jenjang pendidikan', 'ijazah terakhir', 'pendidikan_terakhir'],
  eselon: ['eselon', 'tingkat eselon', 'jabatan eselon'],
  jabatan: ['jabatan', 'nama jabatan', 'posisi'],
};

function matchHeaderField(headerCell: unknown): FieldKey | null {
  const norm = normalizeHeaderKey(headerCell);
  if (!norm) return null;
  for (const key of Object.keys(HEADER_ALIASES) as FieldKey[]) {
    if (HEADER_ALIASES[key].some((alias) => normalizeHeaderKey(alias) === norm)) {
      return key;
    }
  }
  for (const key of Object.keys(HEADER_ALIASES) as FieldKey[]) {
    if (HEADER_ALIASES[key].some((alias) => norm.includes(normalizeHeaderKey(alias)))) {
      return key;
    }
  }
  return null;
}

export async function parsePegawaiSpreadsheet(
  file: File,
  unitKerjaList: UnitKerja[],
): Promise<{ rows: ParsedPegawaiRow[]; sheetName: string; warnings: string[] }> {
  const warnings: string[] = [];
  const lower = file.name.toLowerCase();
  const buffer = await file.arrayBuffer();

  let workbook: XLSX.WorkBook;
  if (lower.endsWith('.csv') || lower.endsWith('.tsv')) {
    const decoded = new TextDecoder('utf-8').decode(buffer);
    const delimiter = decoded.includes(';') && !decoded.includes(',') ? ';' : undefined;
    workbook = XLSX.read(decoded, { type: 'string', FS: delimiter, raw: false });
  } else {
    workbook = XLSX.read(new Uint8Array(buffer), { type: 'array', cellDates: true, raw: false });
  }

  const sheetName = workbook.SheetNames[0];
  if (!sheetName) {
    throw new Error('File Excel tidak memiliki sheet yang dapat dibaca.');
  }
  const sheet = workbook.Sheets[sheetName];
  const matrix = XLSX.utils.sheet_to_json<unknown[]>(sheet, {
    header: 1,
    defval: '',
    blankrows: false,
  });

  if (matrix.length === 0) {
    throw new Error('Isi file Excel kosong.');
  }

  let headerRowIdx = -1;
  let columnMap: Partial<Record<FieldKey, number>> = {};

  for (let r = 0; r < Math.min(10, matrix.length); r++) {
    const row = matrix[r] || [];
    const candidateMap: Partial<Record<FieldKey, number>> = {};
    row.forEach((cell, cIdx) => {
      const matched = matchHeaderField(cell);
      if (matched && candidateMap[matched] === undefined) {
        candidateMap[matched] = cIdx;
      }
    });
    if (candidateMap.nama !== undefined && (candidateMap.nip !== undefined || Object.keys(candidateMap).length >= 3)) {
      headerRowIdx = r;
      columnMap = candidateMap;
      break;
    }
  }

  if (headerRowIdx === -1) {
    // Fallback ke urutan kolom standar 8 kolom jika header tidak eksplisit
    headerRowIdx = 0;
    columnMap = {
      nama: 0,
      nip: 1,
      tanggalLahir: 2,
      pangkatGol: 3,
      unitKerja: 4,
      pendidikanTerakhir: 5,
      eselon: 6,
      jabatan: 7,
    };
    warnings.push(
      'Header kolom standar tidak terdeteksi otomatis; digunakan urutan kolom baku (Nama, NIP, Tanggal Lahir, Pangkat/Gol, Unit Kerja, Pendidikan Terakhir, Eselon, Jabatan).',
    );
  }

  const rows: ParsedPegawaiRow[] = [];
  for (let r = headerRowIdx + 1; r < matrix.length; r++) {
    const rawRow = matrix[r] || [];
    const nonEmpty = rawRow.some((cell) => String(cell ?? '').trim() !== '');
    if (!nonEmpty) continue;

    const getVal = (field: FieldKey): unknown => {
      const idx = columnMap[field];
      return idx !== undefined ? rawRow[idx] : '';
    };

    const nama = String(getVal('nama') ?? '').trim();
    const nip = cleanNip(getVal('nip'));
    const tanggalLahir = normalizeBirthDate(getVal('tanggalLahir'));
    const pangkatGol = String(getVal('pangkatGol') ?? '').trim();
    const rawUnit = String(getVal('unitKerja') ?? '').trim();
    const resolvedUnit = resolveUnitKerjaMatch(rawUnit, unitKerjaList);
    const pendidikanTerakhir = String(getVal('pendidikanTerakhir') ?? '').trim();
    const eselon = String(getVal('eselon') ?? '').trim() || 'Non-Eselon';
    const jabatan = String(getVal('jabatan') ?? '').trim();

    const errors: string[] = [];
    if (!nama) errors.push('Nama kosong');
    if (!nip) errors.push('NIP kosong');
    if (!jabatan) errors.push('Jabatan kosong');

    rows.push({
      rowNumber: r + 1,
      nama,
      nip,
      tanggalLahir,
      pangkatGol,
      unitId: resolvedUnit.unitId,
      unitKerja: resolvedUnit.unitKerja || rawUnit,
      pendidikanTerakhir,
      eselon,
      jabatan,
      errors,
      isValid: errors.length === 0,
    });
  }

  if (rows.length === 0) {
    throw new Error('Tidak ditemukan baris data pegawai di bawah baris header.');
  }

  return { rows, sheetName, warnings };
}

export function downloadPegawaiTemplateWorkbook(): void {
  const sampleRows = [
    {
      Nama: 'Arif Hidayat, S.E.',
      NIP: '199311202018011001',
      'Tanggal Lahir': '1993-11-20',
      'Pangkat/Gol': 'Penata Muda Tk. I (III/b)',
      'Unit Kerja': 'Bidang Pembinaan Pelaksanaan Anggaran I (PPA I)',
      'Pendidikan Terakhir': 'S1 Akuntansi',
      Eselon: 'Non-Eselon',
      Jabatan: 'Analis Pelaksanaan Anggaran',
    },
    {
      Nama: 'Maya Sari Dewi, S.Psi.',
      NIP: '199002142014022001',
      'Tanggal Lahir': '1990-02-14',
      'Pangkat/Gol': 'Penata (III/c)',
      'Unit Kerja': 'Bagian Umum',
      'Pendidikan Terakhir': 'S1 Psikologi',
      Eselon: 'Non-Eselon',
      Jabatan: 'Pelaksana Subbagian Kepegawaian',
    },
  ];

  const ws = XLSX.utils.json_to_sheet(sampleRows);
  ws['!cols'] = [
    { wch: 28 },
    { wch: 22 },
    { wch: 15 },
    { wch: 26 },
    { wch: 46 },
    { wch: 22 },
    { wch: 14 },
    { wch: 32 },
  ];
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'DataPegawai');
  const out = XLSX.write(wb, { type: 'array', bookType: 'xlsx' }) as ArrayBuffer;
  const blob = new Blob([out], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = 'Template_Data_Pegawai_PINTU.xlsx';
  a.click();
  URL.revokeObjectURL(url);
}

export function exportPegawaiWorkbook(records: PegawaiRecord[]): void {
  const exportRows = records.map((p, idx) => ({
    No: idx + 1,
    Nama: p.nama,
    NIP: p.nip,
    'Tanggal Lahir': p.tanggalLahir,
    'Pangkat/Gol': p.pangkatGol,
    'Unit Kerja': p.unitKerja,
    'Pendidikan Terakhir': p.pendidikanTerakhir,
    Eselon: p.eselon,
    Jabatan: p.jabatan,
  }));
  const ws = XLSX.utils.json_to_sheet(exportRows);
  ws['!cols'] = [
    { wch: 5 },
    { wch: 28 },
    { wch: 22 },
    { wch: 15 },
    { wch: 26 },
    { wch: 44 },
    { wch: 22 },
    { wch: 14 },
    { wch: 32 },
  ];
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'DataPegawai');
  const out = XLSX.write(wb, { type: 'array', bookType: 'xlsx' }) as ArrayBuffer;
  const blob = new Blob([out], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `Data_Pegawai_PINTU_${new Date().toISOString().slice(0, 10)}.xlsx`;
  a.click();
  URL.revokeObjectURL(url);
}

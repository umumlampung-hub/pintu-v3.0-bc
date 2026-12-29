import * as XLSX from 'xlsx';
import type { ATKMasterItem } from '../types/pintu';

export type AtkStockImportMode = 'set' | 'add';

export interface ParsedAtkImportRow {
  rowNumber: number;
  kode: string;
  namaBarang: string;
  satuan: string;
  stokSaatIni: number;
  stokMinimal: number;
  hasStokMinimal: boolean;
  action: 'add' | 'update';
  matchedAtkId?: string;
  existingStok?: number;
  existingStokMinimal?: number;
  existingKode?: string;
}

export interface ParsedAtkWorkbookResult {
  sheetName: string;
  rows: ParsedAtkImportRow[];
  warnings: string[];
  totalDataRows: number;
  addCount: number;
  updateCount: number;
  skipCount: number;
}

function normalizeHeader(raw: unknown): string {
  return String(raw ?? '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

function parseNonNegativeNumber(raw: unknown): { value: number; valid: boolean; empty: boolean } {
  if (raw === null || raw === undefined) return { value: 0, valid: true, empty: true };
  if (typeof raw === 'number') {
    if (!Number.isFinite(raw)) return { value: 0, valid: false, empty: false };
    return { value: Math.max(0, Math.round(raw)), valid: raw >= 0, empty: false };
  }
  const str = String(raw).trim();
  if (!str) return { value: 0, valid: true, empty: true };
  // Handle thousand separators like "1.250" or "1,250" cleanly
  const cleaned = str.replace(/\s+/g, '').replace(/[Rp]/gi, '');
  let normalized = cleaned;
  if (/^\d{1,3}(\.\d{3})+(,\d+)?$/.test(cleaned)) {
    normalized = cleaned.replace(/\./g, '').replace(',', '.');
  } else if (/^\d{1,3}(,\d{3})+(\.\d+)?$/.test(cleaned)) {
    normalized = cleaned.replace(/,/g, '');
  } else {
    normalized = cleaned.replace(',', '.');
  }
  const num = Number(normalized);
  if (!Number.isFinite(num)) return { value: 0, valid: false, empty: false };
  return { value: Math.max(0, Math.round(num)), valid: num >= 0, empty: false };
}

function findHeaderRow(matrix: unknown[][]): {
  headerIndex: number;
  colKode: number;
  colNama: number;
  colSatuan: number;
  colStok: number;
  colStokMin: number;
} | null {
  const maxScan = Math.min(matrix.length, 10);
  for (let r = 0; r < maxScan; r++) {
    const row = matrix[r] || [];
    let colKode = -1;
    let colNama = -1;
    let colSatuan = -1;
    let colStok = -1;
    let colStokMin = -1;

    for (let c = 0; c < row.length; c++) {
      const h = normalizeHeader(row[c]);
      if (!h) continue;
      if (colKode === -1 && /^(kode|kode atk|kode barang|code|id barang)$/.test(h)) {
        colKode = c;
      } else if (
        colNama === -1 &&
        /(nama barang|nama atk|nama item|uraian barang|uraian|^nama$|^barang$|^item$)/.test(h)
      ) {
        colNama = c;
      } else if (colSatuan === -1 && /^(satuan|unit|kemasan|uom)$/.test(h)) {
        colSatuan = c;
      } else if (
        colStokMin === -1 &&
        /(stok minimal|stok min|saldo minimal|saldo min|minimum|batas minimal|^min$)/.test(h)
      ) {
        colStokMin = c;
      } else if (
        colStok === -1 &&
        /(stok saat ini|stok akhir|stok masuk|saldo stok|^stok$|^saldo$|^qty$|^jumlah$|jumlah stok)/.test(h)
      ) {
        colStok = c;
      }
    }

    if (colNama !== -1) {
      return { headerIndex: r, colKode, colNama, colSatuan, colStok, colStokMin };
    }
  }
  return null;
}

function generateNextKode(usedCodes: Set<string>, seed: number): string {
  let num = seed;
  while (num < seed + 5000) {
    const candidate = `ATK-${String(num).padStart(3, '0')}`;
    if (!usedCodes.has(candidate.toLowerCase())) {
      usedCodes.add(candidate.toLowerCase());
      return candidate;
    }
    num++;
  }
  const fallback = `ATK-${Date.now()}`;
  usedCodes.add(fallback.toLowerCase());
  return fallback;
}

export async function parseAtkSpreadsheet(
  file: File,
  existingItems: ATKMasterItem[],
): Promise<ParsedAtkWorkbookResult> {
  const lowerName = file.name.toLowerCase();
  if (
    !lowerName.endsWith('.xlsx') &&
    !lowerName.endsWith('.xls') &&
    !lowerName.endsWith('.csv') &&
    !lowerName.endsWith('.tsv')
  ) {
    throw new Error('Format file harus berupa Excel (.xlsx / .xls) atau CSV (.csv / .tsv).');
  }

  const buffer = await file.arrayBuffer();
  const workbook = XLSX.read(buffer, { type: 'array' });
  const sheetName = workbook.SheetNames[0];
  if (!sheetName) {
    throw new Error('File Excel tidak memiliki sheet yang dapat dibaca.');
  }

  const worksheet = workbook.Sheets[sheetName];
  const matrix = XLSX.utils.sheet_to_json<unknown[]>(worksheet, { header: 1, defval: '' });
  if (!matrix || matrix.length === 0) {
    throw new Error('File Excel kosong.');
  }

  const header = findHeaderRow(matrix);
  if (!header) {
    throw new Error(
      'Header kolom tidak dikenali. Pastikan minimal terdapat kolom "Nama Barang ATK" (disarankan: Kode ATK, Nama Barang ATK, Satuan, Stok Saat Ini, Stok Minimal).',
    );
  }

  const byKode = new Map<string, ATKMasterItem>();
  const byNama = new Map<string, ATKMasterItem>();
  const usedCodes = new Set<string>();

  for (const item of existingItems) {
    const k = String(item.kode ?? '').trim().toLowerCase();
    const n = String(item.namaBarang ?? '').trim().toLowerCase();
    if (k) {
      byKode.set(k, item);
      usedCodes.add(k);
    }
    if (n) byNama.set(n, item);
  }

  // Reserve explicit codes present in the uploaded file so auto-generated codes never collide with them
  if (header.colKode >= 0) {
    for (let r = header.headerIndex + 1; r < matrix.length; r++) {
      const explicitKode = String((matrix[r] || [])[header.colKode] ?? '').trim().toLowerCase();
      if (explicitKode) usedCodes.add(explicitKode);
    }
  }

  const rows: ParsedAtkImportRow[] = [];
  const warnings: string[] = [];
  const seenKeysInFile = new Map<string, number>();
  let totalDataRows = 0;
  let skipCount = 0;
  let nextKodeSeed = existingItems.length + 1;

  for (let r = header.headerIndex + 1; r < matrix.length; r++) {
    const rawRow = matrix[r] || [];
    const excelRowNum = r + 1;
    const rawKode = header.colKode >= 0 ? String(rawRow[header.colKode] ?? '').trim() : '';
    const rawNama = header.colNama >= 0 ? String(rawRow[header.colNama] ?? '').trim() : '';
    const rawSatuan = header.colSatuan >= 0 ? String(rawRow[header.colSatuan] ?? '').trim() : '';
    const rawStok = header.colStok >= 0 ? rawRow[header.colStok] : '';
    const rawStokMin = header.colStokMin >= 0 ? rawRow[header.colStokMin] : '';

    // Skip completely empty rows silently
    if (!rawKode && !rawNama && !rawSatuan && String(rawStok ?? '').trim() === '' && String(rawStokMin ?? '').trim() === '') {
      continue;
    }

    totalDataRows++;

    if (!rawNama) {
      skipCount++;
      warnings.push(`Baris ${excelRowNum}: Dilewati karena nama barang ATK kosong.`);
      continue;
    }

    const parsedStok = parseNonNegativeNumber(rawStok);
    if (!parsedStok.valid) {
      skipCount++;
      warnings.push(`Baris ${excelRowNum} (${rawNama}): Dilewati karena nilai stok tidak valid atau negatif.`);
      continue;
    }

    const parsedStokMin = parseNonNegativeNumber(rawStokMin);
    if (!parsedStokMin.valid) {
      skipCount++;
      warnings.push(`Baris ${excelRowNum} (${rawNama}): Dilewati karena nilai stok minimal tidak valid atau negatif.`);
      continue;
    }

    const cleanKodeUpper = rawKode.toUpperCase();
    const matched =
      (cleanKodeUpper ? byKode.get(cleanKodeUpper.toLowerCase()) : undefined) ||
      (!cleanKodeUpper ? byNama.get(rawNama.toLowerCase()) : undefined);

    const dedupeKey = matched
      ? `id:${matched.atkId}`
      : cleanKodeUpper
        ? `kode:${cleanKodeUpper.toLowerCase()}`
        : `nama:${rawNama.toLowerCase()}`;

    const prevIndex = seenKeysInFile.get(dedupeKey);
    if (prevIndex !== undefined) {
      warnings.push(
        `Baris ${excelRowNum} (${rawNama}): Duplikat dengan baris ${rows[prevIndex].rowNumber} di file ini, data baris terakhir dipakai.`,
      );
      const prevRow = rows[prevIndex];
      rows[prevIndex] = {
        ...prevRow,
        rowNumber: excelRowNum,
        kode: matched ? prevRow.kode : cleanKodeUpper || prevRow.kode,
        namaBarang: rawNama,
        satuan: rawSatuan || prevRow.satuan,
        stokSaatIni: parsedStok.value,
        stokMinimal: parsedStokMin.empty ? prevRow.stokMinimal : parsedStokMin.value,
        hasStokMinimal: prevRow.hasStokMinimal || !parsedStokMin.empty,
      };
      continue;
    }

    const resolvedKode = matched
      ? String(matched.kode || cleanKodeUpper).trim().toUpperCase()
      : cleanKodeUpper || generateNextKode(usedCodes, nextKodeSeed++);
    if (resolvedKode) usedCodes.add(resolvedKode.toLowerCase());

    const rowObj: ParsedAtkImportRow = {
      rowNumber: excelRowNum,
      kode: resolvedKode,
      namaBarang: rawNama,
      satuan: rawSatuan || (matched ? String(matched.satuan || 'Pcs') : 'Pcs'),
      stokSaatIni: parsedStok.value,
      stokMinimal: parsedStokMin.empty
        ? matched
          ? Number(matched.stokMinimal) || 0
          : 0
        : parsedStokMin.value,
      hasStokMinimal: !parsedStokMin.empty,
      action: matched ? 'update' : 'add',
      matchedAtkId: matched?.atkId,
      existingStok: matched ? Number(matched.stokSaatIni) || 0 : undefined,
      existingStokMinimal: matched ? Number(matched.stokMinimal) || 0 : undefined,
      existingKode: matched ? String(matched.kode || '') : undefined,
    };

    seenKeysInFile.set(dedupeKey, rows.length);
    rows.push(rowObj);
  }

  const addCount = rows.filter((x) => x.action === 'add').length;
  const updateCount = rows.filter((x) => x.action === 'update').length;

  return {
    sheetName,
    rows,
    warnings,
    totalDataRows,
    addCount,
    updateCount,
    skipCount,
  };
}

function triggerWorkbookDownload(wb: XLSX.WorkBook, filename: string): void {
  const out = XLSX.write(wb, { type: 'array', bookType: 'xlsx' }) as ArrayBuffer;
  const blob = new Blob([out], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

export function downloadAtkTemplate(): void {
  const sampleRows = [
    {
      'Kode ATK': 'ATK-001',
      'Nama Barang ATK': 'Kertas HVS A4 80gr',
      Satuan: 'Rim',
      'Stok Saat Ini': 50,
      'Stok Minimal': 10,
    },
    {
      'Kode ATK': 'ATK-002',
      'Nama Barang ATK': 'Tinta Printer Hitam',
      Satuan: 'Botol',
      'Stok Saat Ini': 12,
      'Stok Minimal': 4,
    },
    {
      'Kode ATK': '',
      'Nama Barang ATK': 'Pulpen Gel Hitam',
      Satuan: 'Box',
      'Stok Saat Ini': 20,
      'Stok Minimal': 5,
    },
  ];
  const ws = XLSX.utils.json_to_sheet(sampleRows);
  ws['!cols'] = [{ wch: 14 }, { wch: 32 }, { wch: 12 }, { wch: 16 }, { wch: 16 }];
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'StokATK');
  triggerWorkbookDownload(wb, 'Template_Stok_ATK_PINTU.xlsx');
}

export function exportAtkWorkbook(items: ATKMasterItem[]): void {
  const exportRows = items.map((m) => ({
    'Kode ATK': String(m.kode ?? ''),
    'Nama Barang ATK': String(m.namaBarang ?? ''),
    Satuan: String(m.satuan ?? 'Pcs'),
    'Stok Saat Ini': Number(m.stokSaatIni) || 0,
    'Stok Minimal': Number(m.stokMinimal) || 0,
  }));
  const ws = XLSX.utils.json_to_sheet(exportRows);
  ws['!cols'] = [{ wch: 14 }, { wch: 32 }, { wch: 12 }, { wch: 16 }, { wch: 16 }];
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'StokATK');
  triggerWorkbookDownload(wb, `Stok_ATK_PINTU_${new Date().toISOString().slice(0, 10)}.xlsx`);
}

import type { PrestasiUnitRecord } from '../types/pintu';
import { safeExternalUrl } from './formatters';

export const PRESTASI_TINGKAT_OPTIONS = [
  'Internasional',
  'Nasional',
  'Kementerian / Lembaga',
  'Regional',
  'Provinsi / Daerah',
  'Internal',
] as const;

export const PRESTASI_PERINGKAT_SUGGESTIONS = [
  'Juara 1 / Terbaik I',
  'Juara 2 / Terbaik II',
  'Juara 3 / Terbaik III',
  'Harapan I',
  'Harapan II',
  'Harapan III',
  'Penghargaan Khusus',
  'Predikat / Sertifikasi',
  'Finalis',
] as const;

export const PRESTASI_KATEGORI_SUGGESTIONS = [
  'Kinerja Organisasi',
  'Pelayanan Publik',
  'Inovasi & Digitalisasi',
  'Keuangan & Akuntansi',
  'SDM & Tata Kelola',
  'Kehumasan & Media',
  'Kepatuhan & Integritas',
  'Lainnya',
] as const;

export function makePrestasiRecordId(): string {
  return `PRST-${Date.now()}-${Math.random().toString(36).slice(2, 6).toUpperCase()}`;
}

export function sortPrestasiRecords(list: PrestasiUnitRecord[]): PrestasiUnitRecord[] {
  return [...list].sort((a, b) => {
    if (b.tahun !== a.tahun) return b.tahun - a.tahun;
    const tA = String(a.updatedAt || '');
    const tB = String(b.updatedAt || '');
    if (tB !== tA) return tB.localeCompare(tA);
    return a.namaPrestasi.localeCompare(b.namaPrestasi, 'id');
  });
}

export function sanitizePrestasiUnitRecords(list: unknown): PrestasiUnitRecord[] {
  if (!Array.isArray(list)) return [];
  const dedup = new Map<string, PrestasiUnitRecord>();
  const nowIso = new Date().toISOString();

  for (let i = 0; i < list.length; i++) {
    const raw = list[i];
    if (!raw || typeof raw !== 'object') continue;
    const item = raw as Partial<PrestasiUnitRecord>;
    const namaPrestasi = String(item.namaPrestasi ?? '').trim().slice(0, 200);
    const tahunNum = Number(item.tahun);
    if (!namaPrestasi || !Number.isInteger(tahunNum) || tahunNum < 2000 || tahunNum > 2100) {
      continue;
    }
    const id = String(item.id ?? '').trim().slice(0, 80) || `PRST-${tahunNum}-${i + 1}`;
    const peringkat = String(item.peringkat ?? '').trim().slice(0, 100);
    const tingkat = String(item.tingkat ?? '').trim().slice(0, 80) || 'Nasional';
    const kategori = String(item.kategori ?? '').trim().slice(0, 100) || 'Kinerja Organisasi';
    const validUrl = safeExternalUrl(item.tautanBuktiDukung ? String(item.tautanBuktiDukung) : undefined);

    dedup.set(id, {
      id,
      tahun: tahunNum,
      namaPrestasi,
      peringkat,
      tingkat,
      kategori,
      ...(validUrl ? { tautanBuktiDukung: validUrl } : {}),
      updatedAt: String(item.updatedAt || nowIso).trim() || nowIso,
    });
  }

  return sortPrestasiRecords(Array.from(dedup.values()));
}

export function getTingkatBadgeClass(tingkat: string): string {
  switch (tingkat) {
    case 'Internasional':
      return 'bg-purple-100 text-purple-800 dark:bg-purple-950/60 dark:text-purple-300';
    case 'Nasional':
      return 'bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300';
    case 'Kementerian / Lembaga':
      return 'bg-sky-100 text-sky-800 dark:bg-sky-950/60 dark:text-sky-300';
    case 'Regional':
      return 'bg-indigo-100 text-indigo-800 dark:bg-indigo-950/60 dark:text-indigo-300';
    case 'Provinsi / Daerah':
      return 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300';
    default:
      return 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-200';
  }
}

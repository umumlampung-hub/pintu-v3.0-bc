import type { PengumumanItem, PengumumanKategori } from '../types/pintu';

export const PENGUMUMAN_KATEGORI_LIST: PengumumanKategori[] = [
  'Pengumuman',
  'Himbauan',
  'Informasi Layanan',
  'Urgent',
];

const KATEGORI_PRIORITY: Record<PengumumanKategori, number> = {
  Urgent: 0,
  Himbauan: 1,
  Pengumuman: 2,
  'Informasi Layanan': 3,
};

export function sanitizePengumumanUrl(rawUrl?: string): string {
  const clean = String(rawUrl || '').trim();
  if (!clean) return '';
  try {
    const parsed = new URL(clean);
    if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
      return parsed.toString();
    }
    return '';
  } catch {
    return '';
  }
}

export function isPengumumanAktifSekarang(item: PengumumanItem, todayWib: string): boolean {
  if (!item || item.aktif === false) return false;
  const start = String(item.tanggalMulai || '').trim();
  const end = String(item.tanggalSelesai || '').trim();
  if (start && start > todayWib) return false;
  if (end && end < todayWib) return false;
  return true;
}

export function getPengumumanStatusTayang(
  item: PengumumanItem,
  todayWib: string,
): 'Tayang' | 'Terjadwal' | 'Berakhir' | 'Nonaktif' {
  if (!item || item.aktif === false) return 'Nonaktif';
  const start = String(item.tanggalMulai || '').trim();
  const end = String(item.tanggalSelesai || '').trim();
  if (start && start > todayWib) return 'Terjadwal';
  if (end && end < todayWib) return 'Berakhir';
  return 'Tayang';
}

export function sortPengumumanList(list: PengumumanItem[]): PengumumanItem[] {
  return [...(list || [])].sort((a, b) => {
    const pinDiff = Number(Boolean(b.disematkan)) - Number(Boolean(a.disematkan));
    if (pinDiff !== 0) return pinDiff;
    const prioA = KATEGORI_PRIORITY[a.kategori] ?? 9;
    const prioB = KATEGORI_PRIORITY[b.kategori] ?? 9;
    if (prioA !== prioB) return prioA - prioB;
    const startCmp = String(b.tanggalMulai || '').localeCompare(String(a.tanggalMulai || ''));
    if (startCmp !== 0) return startCmp;
    return String(b.createdAt || '').localeCompare(String(a.createdAt || ''));
  });
}

export interface PengumumanVisualStyle {
  containerClass: string;
  iconBoxClass: string;
  labelClass: string;
  dotActiveClass: string;
}

export function getPengumumanKategoriStyle(kategori: PengumumanKategori): PengumumanVisualStyle {
  switch (kategori) {
    case 'Urgent':
      return {
        containerClass:
          'border-rose-200/90 bg-gradient-to-br from-rose-50/95 via-white to-rose-50/40 dark:border-rose-800/60 dark:from-rose-950/55 dark:via-[#161935] dark:to-[#0C1E3A]',
        iconBoxClass:
          'bg-rose-600 text-white shadow-sm dark:bg-rose-500/25 dark:text-rose-300 dark:ring-1 dark:ring-rose-400/35',
        labelClass: 'text-rose-700 dark:text-rose-300',
        dotActiveClass: 'bg-rose-600 dark:bg-rose-400',
      };
    case 'Himbauan':
      return {
        containerClass:
          'border-amber-200/90 bg-gradient-to-br from-amber-50/95 via-white to-amber-50/40 dark:border-amber-800/55 dark:from-amber-950/50 dark:via-[#1B223B] dark:to-[#0C1E3A]',
        iconBoxClass:
          'bg-amber-600 text-white shadow-sm dark:bg-amber-500/25 dark:text-amber-300 dark:ring-1 dark:ring-amber-400/35',
        labelClass: 'text-amber-800 dark:text-amber-300',
        dotActiveClass: 'bg-amber-600 dark:bg-amber-400',
      };
    case 'Informasi Layanan':
      return {
        containerClass:
          'border-emerald-200/90 bg-gradient-to-br from-emerald-50/90 via-white to-teal-50/35 dark:border-emerald-800/60 dark:from-emerald-950/50 dark:via-[#0E243C] dark:to-[#0C1E3A]',
        iconBoxClass:
          'bg-emerald-600 text-white shadow-sm dark:bg-emerald-500/25 dark:text-emerald-300 dark:ring-1 dark:ring-emerald-400/35',
        labelClass: 'text-emerald-800 dark:text-emerald-300',
        dotActiveClass: 'bg-emerald-600 dark:bg-emerald-400',
      };
    default:
      return {
        containerClass:
          'border-sky-200/90 bg-gradient-to-br from-sky-50/90 via-white to-blue-50/40 dark:border-sky-800/60 dark:from-sky-950/55 dark:via-[#0D2345] dark:to-[#0C1E3A]',
        iconBoxClass:
          'bg-sky-600 text-white shadow-sm dark:bg-sky-500/25 dark:text-sky-300 dark:ring-1 dark:ring-sky-400/35',
        labelClass: 'text-sky-800 dark:text-sky-300',
        dotActiveClass: 'bg-sky-600 dark:bg-sky-400',
      };
  }
}

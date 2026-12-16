import type { PengumumanItem, PengumumanKategori } from '../types/pintu';

export const PENGUMUMAN_KATEGORI_LIST: PengumumanKategori[] = [
  'Pengumuman Resmi',
  'Himbauan',
  'Agenda Penting',
  'Info Kepegawaian',
  'Informasi Layanan',
  'Urgent',
];

export function normalizePengumumanKategori(raw?: string): PengumumanKategori {
  const clean = String(raw || '').trim();
  if (!clean || clean === 'Pengumuman') return 'Pengumuman Resmi';
  if (PENGUMUMAN_KATEGORI_LIST.includes(clean as PengumumanKategori)) {
    return clean as PengumumanKategori;
  }
  return 'Pengumuman Resmi';
}

const KATEGORI_PRIORITY: Record<PengumumanKategori, number> = {
  Urgent: 0,
  'Agenda Penting': 1,
  'Pengumuman Resmi': 2,
  Himbauan: 3,
  'Info Kepegawaian': 4,
  'Informasi Layanan': 5,
  Pengumuman: 2,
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
    const prioA = KATEGORI_PRIORITY[normalizePengumumanKategori(a.kategori)] ?? 9;
    const prioB = KATEGORI_PRIORITY[normalizePengumumanKategori(b.kategori)] ?? 9;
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
  coverBgClass: string;
  overlayClass: string;
}

export function getPengumumanKategoriStyle(kategori: PengumumanKategori): PengumumanVisualStyle {
  const normalized = normalizePengumumanKategori(kategori);
  switch (normalized) {
    case 'Urgent':
      return {
        containerClass:
          'border-rose-200/90 bg-gradient-to-br from-rose-50/95 via-white to-rose-50/40 dark:border-rose-800/60 dark:from-rose-950/55 dark:via-[#161935] dark:to-[#0C1E3A]',
        iconBoxClass:
          'bg-rose-600 text-white shadow-sm dark:bg-rose-500/25 dark:text-rose-300 dark:ring-1 dark:ring-rose-400/35',
        labelClass: 'text-rose-700 dark:text-rose-300',
        dotActiveClass: 'bg-rose-600 dark:bg-rose-400',
        coverBgClass: 'bg-rose-900',
        overlayClass: 'from-rose-950/90 via-rose-900/55 to-rose-800/35',
      };
    case 'Himbauan':
      return {
        containerClass:
          'border-amber-200/90 bg-gradient-to-br from-amber-50/95 via-white to-amber-50/40 dark:border-amber-800/55 dark:from-amber-950/50 dark:via-[#1B223B] dark:to-[#0C1E3A]',
        iconBoxClass:
          'bg-amber-600 text-white shadow-sm dark:bg-amber-500/25 dark:text-amber-300 dark:ring-1 dark:ring-amber-400/35',
        labelClass: 'text-amber-800 dark:text-amber-300',
        dotActiveClass: 'bg-amber-600 dark:bg-amber-400',
        coverBgClass: 'bg-[#4B3404]',
        overlayClass: 'from-[#422D03]/90 via-[#6E4D08]/50 to-[#8A5A00]/30',
      };
    case 'Agenda Penting':
      return {
        containerClass:
          'border-indigo-200/90 bg-gradient-to-br from-indigo-50/95 via-white to-violet-50/40 dark:border-indigo-800/60 dark:from-indigo-950/55 dark:via-[#131F44] dark:to-[#0C1E3A]',
        iconBoxClass:
          'bg-indigo-600 text-white shadow-sm dark:bg-indigo-500/25 dark:text-indigo-300 dark:ring-1 dark:ring-indigo-400/35',
        labelClass: 'text-indigo-800 dark:text-indigo-300',
        dotActiveClass: 'bg-indigo-600 dark:bg-indigo-400',
        coverBgClass: 'bg-indigo-950',
        overlayClass: 'from-indigo-950/90 via-indigo-900/55 to-violet-900/35',
      };
    case 'Info Kepegawaian':
      return {
        containerClass:
          'border-teal-200/90 bg-gradient-to-br from-teal-50/90 via-white to-cyan-50/35 dark:border-teal-800/60 dark:from-teal-950/50 dark:via-[#0E243C] dark:to-[#0C1E3A]',
        iconBoxClass:
          'bg-teal-600 text-white shadow-sm dark:bg-teal-500/25 dark:text-teal-300 dark:ring-1 dark:ring-teal-400/35',
        labelClass: 'text-teal-800 dark:text-teal-300',
        dotActiveClass: 'bg-teal-600 dark:bg-teal-400',
        coverBgClass: 'bg-[#073B42]',
        overlayClass: 'from-[#05353C]/90 via-[#0B5661]/55 to-teal-800/35',
      };
    case 'Informasi Layanan':
      return {
        containerClass:
          'border-emerald-200/90 bg-gradient-to-br from-emerald-50/90 via-white to-emerald-50/35 dark:border-emerald-800/60 dark:from-emerald-950/50 dark:via-[#0E243C] dark:to-[#0C1E3A]',
        iconBoxClass:
          'bg-emerald-600 text-white shadow-sm dark:bg-emerald-500/25 dark:text-emerald-300 dark:ring-1 dark:ring-emerald-400/35',
        labelClass: 'text-emerald-800 dark:text-emerald-300',
        dotActiveClass: 'bg-emerald-600 dark:bg-emerald-400',
        coverBgClass: 'bg-emerald-950',
        overlayClass: 'from-emerald-950/90 via-emerald-900/55 to-emerald-800/35',
      };
    default:
      return {
        containerClass:
          'border-sky-200/90 bg-gradient-to-br from-sky-50/90 via-white to-blue-50/40 dark:border-sky-800/60 dark:from-sky-950/55 dark:via-[#0D2345] dark:to-[#0C1E3A]',
        iconBoxClass:
          'bg-sky-600 text-white shadow-sm dark:bg-sky-500/25 dark:text-sky-300 dark:ring-1 dark:ring-sky-400/35',
        labelClass: 'text-sky-800 dark:text-sky-300',
        dotActiveClass: 'bg-sky-600 dark:bg-sky-400',
        coverBgClass: 'bg-pintu-primary',
        overlayClass: 'from-[#092653]/90 via-[#0C3570]/55 to-[#164A8E]/35',
      };
  }
}

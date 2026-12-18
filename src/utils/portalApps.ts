import React from 'react';
import {
  BarChart3,
  BookOpen,
  Briefcase,
  FileText,
  Globe,
  Landmark,
  Layers,
  ShieldCheck,
  Sparkles,
  Users,
  Wrench,
} from 'lucide-react';
import type {
  KinerjaLinkKategori,
  PortalAppColorKey,
  PortalAppIconKey,
  PortalAppKategori,
} from '../types/pintu';

export interface PortalAppIconOption {
  key: PortalAppIconKey;
  label: string;
  icon: React.FC<{ className?: string }>;
}

export const PORTAL_APP_ICON_OPTIONS: PortalAppIconOption[] = [
  { key: 'auto', label: 'Otomatis', icon: Sparkles },
  { key: 'file-text', label: 'Surat/Arsip', icon: FileText },
  { key: 'landmark', label: 'Keuangan', icon: Landmark },
  { key: 'users', label: 'Pegawai', icon: Users },
  { key: 'layers', label: 'Layanan', icon: Layers },
  { key: 'globe', label: 'Web Portal', icon: Globe },
  { key: 'book-open', label: 'Referensi', icon: BookOpen },
  { key: 'shield-check', label: 'Kepatuhan', icon: ShieldCheck },
  { key: 'briefcase', label: 'Kinerja', icon: Briefcase },
  { key: 'wrench', label: 'Sarpras', icon: Wrench },
  { key: 'bar-chart', label: 'Analitik', icon: BarChart3 },
];

export const VALID_PORTAL_ICON_KEYS: PortalAppIconKey[] = PORTAL_APP_ICON_OPTIONS.map((o) => o.key);

export interface PortalAppColorOption {
  key: PortalAppColorKey;
  label: string;
  swatchClass: string;
}

export const PORTAL_APP_COLOR_OPTIONS: PortalAppColorOption[] = [
  {
    key: 'auto',
    label: 'Otomatis',
    swatchClass: 'bg-gradient-to-br from-sky-500 via-emerald-500 to-amber-500',
  },
  { key: 'blue', label: 'Biru', swatchClass: 'bg-sky-600' },
  { key: 'emerald', label: 'Hijau', swatchClass: 'bg-emerald-600' },
  { key: 'amber', label: 'Emas', swatchClass: 'bg-amber-600' },
  { key: 'indigo', label: 'Indigo', swatchClass: 'bg-indigo-600' },
  { key: 'teal', label: 'Teal', swatchClass: 'bg-teal-600' },
  { key: 'rose', label: 'Merah', swatchClass: 'bg-rose-600' },
  { key: 'slate', label: 'Netral', swatchClass: 'bg-slate-600' },
];

export const VALID_PORTAL_COLOR_KEYS: PortalAppColorKey[] = PORTAL_APP_COLOR_OPTIONS.map(
  (o) => o.key,
);

export interface PortalAppThemeClasses {
  resolvedColor: Exclude<PortalAppColorKey, 'auto'>;
  cardClass: string;
  iconBoxClass: string;
  titleHoverClass: string;
  metaTextClass: string;
  externalIconClass: string;
}

const PORTAL_APP_THEME_MAP: Record<Exclude<PortalAppColorKey, 'auto'>, PortalAppThemeClasses> = {
  blue: {
    resolvedColor: 'blue',
    cardClass:
      'border-sky-200/90 bg-gradient-to-br from-sky-100/85 via-blue-50/70 to-white hover:border-sky-400 hover:from-sky-100 hover:via-blue-50/90 hover:to-sky-50/40 dark:border-sky-500/35 dark:from-[#122D54] dark:via-[#112546] dark:to-[#0F1F38] dark:hover:border-sky-400/65 dark:hover:from-[#163663]',
    iconBoxClass:
      'bg-sky-600 text-white shadow-sm dark:bg-sky-500/20 dark:text-sky-200 dark:ring-1 dark:ring-sky-400/45',
    titleHoverClass: 'group-hover:text-sky-900 dark:group-hover:text-sky-200',
    metaTextClass: 'text-sky-800/85 dark:text-sky-200/90',
    externalIconClass: 'text-sky-600/75 group-hover:text-sky-700 dark:text-sky-300/80 dark:group-hover:text-sky-200',
  },
  emerald: {
    resolvedColor: 'emerald',
    cardClass:
      'border-emerald-200/90 bg-gradient-to-br from-emerald-100/80 via-teal-50/65 to-white hover:border-emerald-400 hover:from-emerald-100 hover:via-teal-50/85 hover:to-emerald-50/40 dark:border-emerald-500/35 dark:from-[#103431] dark:via-[#10293B] dark:to-[#0F1F38] dark:hover:border-emerald-400/65 dark:hover:from-[#14403C]',
    iconBoxClass:
      'bg-emerald-600 text-white shadow-sm dark:bg-emerald-500/20 dark:text-emerald-200 dark:ring-1 dark:ring-emerald-400/45',
    titleHoverClass: 'group-hover:text-emerald-900 dark:group-hover:text-emerald-200',
    metaTextClass: 'text-emerald-800/85 dark:text-emerald-200/90',
    externalIconClass:
      'text-emerald-600/75 group-hover:text-emerald-700 dark:text-emerald-300/80 dark:group-hover:text-emerald-200',
  },
  amber: {
    resolvedColor: 'amber',
    cardClass:
      'border-amber-200/90 bg-gradient-to-br from-amber-100/80 via-orange-50/60 to-white hover:border-amber-400 hover:from-amber-100 hover:via-orange-50/85 hover:to-amber-50/40 dark:border-amber-500/35 dark:from-[#322612] dark:via-[#1F253D] dark:to-[#0F1F38] dark:hover:border-amber-400/65 dark:hover:from-[#3E2F16]',
    iconBoxClass:
      'bg-amber-600 text-white shadow-sm dark:bg-amber-500/20 dark:text-amber-200 dark:ring-1 dark:ring-amber-400/45',
    titleHoverClass: 'group-hover:text-amber-900 dark:group-hover:text-amber-200',
    metaTextClass: 'text-amber-800/85 dark:text-amber-200/90',
    externalIconClass:
      'text-amber-600/75 group-hover:text-amber-700 dark:text-amber-300/80 dark:group-hover:text-amber-200',
  },
  indigo: {
    resolvedColor: 'indigo',
    cardClass:
      'border-indigo-200/90 bg-gradient-to-br from-indigo-100/80 via-slate-50/70 to-white hover:border-indigo-400 hover:from-indigo-100 hover:via-indigo-50/80 hover:to-white dark:border-indigo-400/35 dark:from-[#1E2554] dark:via-[#162348] dark:to-[#0F1F38] dark:hover:border-indigo-400/65 dark:hover:from-[#252D63]',
    iconBoxClass:
      'bg-indigo-600 text-white shadow-sm dark:bg-indigo-500/20 dark:text-indigo-200 dark:ring-1 dark:ring-indigo-400/45',
    titleHoverClass: 'group-hover:text-indigo-900 dark:group-hover:text-indigo-200',
    metaTextClass: 'text-indigo-800/85 dark:text-indigo-200/90',
    externalIconClass:
      'text-indigo-600/75 group-hover:text-indigo-700 dark:text-indigo-300/80 dark:group-hover:text-indigo-200',
  },
  teal: {
    resolvedColor: 'teal',
    cardClass:
      'border-teal-200/90 bg-gradient-to-br from-teal-100/80 via-cyan-50/65 to-white hover:border-teal-400 hover:from-teal-100 hover:via-cyan-50/85 hover:to-teal-50/40 dark:border-teal-500/35 dark:from-[#0E333F] dark:via-[#102840] dark:to-[#0F1F38] dark:hover:border-teal-400/65 dark:hover:from-[#12404E]',
    iconBoxClass:
      'bg-teal-600 text-white shadow-sm dark:bg-teal-500/20 dark:text-teal-200 dark:ring-1 dark:ring-teal-400/45',
    titleHoverClass: 'group-hover:text-teal-900 dark:group-hover:text-teal-200',
    metaTextClass: 'text-teal-800/85 dark:text-teal-200/90',
    externalIconClass:
      'text-teal-600/75 group-hover:text-teal-700 dark:text-teal-300/80 dark:group-hover:text-teal-200',
  },
  rose: {
    resolvedColor: 'rose',
    cardClass:
      'border-rose-200/90 bg-gradient-to-br from-rose-100/75 via-pink-50/60 to-white hover:border-rose-400 hover:from-rose-100 hover:via-rose-50/80 hover:to-white dark:border-rose-500/35 dark:from-[#33192C] dark:via-[#1E1D3B] dark:to-[#0F1F38] dark:hover:border-rose-400/65 dark:hover:from-[#402037]',
    iconBoxClass:
      'bg-rose-600 text-white shadow-sm dark:bg-rose-500/20 dark:text-rose-200 dark:ring-1 dark:ring-rose-400/45',
    titleHoverClass: 'group-hover:text-rose-900 dark:group-hover:text-rose-200',
    metaTextClass: 'text-rose-800/85 dark:text-rose-200/90',
    externalIconClass:
      'text-rose-600/75 group-hover:text-rose-700 dark:text-rose-300/80 dark:group-hover:text-rose-200',
  },
  slate: {
    resolvedColor: 'slate',
    cardClass:
      'border-slate-200 bg-gradient-to-br from-slate-100/90 via-slate-50 to-white hover:border-slate-400 hover:from-slate-100 hover:via-slate-100/70 hover:to-white dark:border-slate-600/60 dark:from-[#1B2C4A] dark:via-[#142542] dark:to-[#0F1F38] dark:hover:border-slate-400/70 dark:hover:from-[#213558]',
    iconBoxClass:
      'bg-slate-700 text-white shadow-sm dark:bg-slate-600/50 dark:text-slate-100 dark:ring-1 dark:ring-slate-400/35',
    titleHoverClass: 'group-hover:text-slate-950 dark:group-hover:text-white',
    metaTextClass: 'text-slate-600 dark:text-slate-300',
    externalIconClass:
      'text-slate-500 group-hover:text-slate-800 dark:text-slate-300 dark:group-hover:text-slate-100',
  },
};

export function resolvePortalAppTheme(
  warna: PortalAppColorKey | undefined,
  kategori: PortalAppKategori | KinerjaLinkKategori | string,
): PortalAppThemeClasses {
  if (warna && warna !== 'auto' && warna in PORTAL_APP_THEME_MAP) {
    return PORTAL_APP_THEME_MAP[warna];
  }
  switch (kategori) {
    case 'Persuratan & Tata Usaha':
    case 'Perjanjian Kinerja':
      return PORTAL_APP_THEME_MAP.blue;
    case 'Keuangan & Anggaran':
    case 'SKP & e-Kinerja':
      return PORTAL_APP_THEME_MAP.emerald;
    case 'Kepegawaian & Kinerja':
    case 'Eviden IKU':
      return PORTAL_APP_THEME_MAP.amber;
    case 'Layanan Internal':
    case 'Laporan Kinerja':
      return PORTAL_APP_THEME_MAP.indigo;
    case 'Dialog Kinerja':
    case 'MTL DAMS':
      return PORTAL_APP_THEME_MAP.teal;
    case 'MTL DKRO':
      return PORTAL_APP_THEME_MAP.blue;
    case 'Prestasi Unit':
      return PORTAL_APP_THEME_MAP.rose;
    case 'Referensi & Template':
      return PORTAL_APP_THEME_MAP.slate;
    default:
      return PORTAL_APP_THEME_MAP.teal;
  }
}

export function resolvePortalAppIcon(
  ikon: PortalAppIconKey | undefined,
  kategori: PortalAppKategori | KinerjaLinkKategori | string,
): React.FC<{ className?: string }> {
  if (ikon && ikon !== 'auto') {
    const found = PORTAL_APP_ICON_OPTIONS.find((opt) => opt.key === ikon);
    if (found) return found.icon;
  }
  switch (kategori) {
    case 'Persuratan & Tata Usaha':
    case 'Perjanjian Kinerja':
      return FileText;
    case 'Keuangan & Anggaran':
      return Landmark;
    case 'Kepegawaian & Kinerja':
    case 'SKP & e-Kinerja':
      return Users;
    case 'Eviden IKU':
    case 'MTL DAMS':
    case 'MTL DKRO':
      return BarChart3;
    case 'Laporan Kinerja':
      return Briefcase;
    case 'Prestasi Unit':
      return ShieldCheck;
    case 'Dialog Kinerja':
      return Layers;
    case 'Referensi & Template':
      return BookOpen;
    case 'Layanan Internal':
      return Layers;
    default:
      return Globe;
  }
}

export function reorderPortalAppsList<T extends { id: string }>(
  fullList: T[],
  draggedId: string,
  targetId: string,
): T[] {
  if (!draggedId || !targetId || draggedId === targetId) return fullList;
  const fromIdx = fullList.findIndex((item) => item.id === draggedId);
  const toIdx = fullList.findIndex((item) => item.id === targetId);
  if (fromIdx === -1 || toIdx === -1) return fullList;
  const next = [...fullList];
  const [moved] = next.splice(fromIdx, 1);
  next.splice(toIdx, 0, moved);
  return next;
}

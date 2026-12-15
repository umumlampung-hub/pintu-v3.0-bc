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
import type { PortalAppIconKey, PortalAppKategori } from '../types/pintu';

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

export function resolvePortalAppIcon(
  ikon: PortalAppIconKey | undefined,
  kategori: PortalAppKategori,
): React.FC<{ className?: string }> {
  if (ikon && ikon !== 'auto') {
    const found = PORTAL_APP_ICON_OPTIONS.find((opt) => opt.key === ikon);
    if (found) return found.icon;
  }
  switch (kategori) {
    case 'Persuratan & Tata Usaha':
      return FileText;
    case 'Keuangan & Anggaran':
      return Landmark;
    case 'Kepegawaian & Kinerja':
      return Users;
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

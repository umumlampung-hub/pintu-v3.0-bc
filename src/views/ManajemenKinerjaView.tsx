import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowUpRight,
  Award,
  BarChart3,
  BookOpen,
  Building2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  ClipboardCheck,
  Clock,
  Download,
  ExternalLink,
  Eye,
  EyeOff,
  FileText,
  FolderOpen,
  GripVertical,
  ImagePlus,
  Layers,
  ListChecks,
  Loader2,
  MoreVertical,
  Pencil,
  Plus,
  Search,
  Sparkles,
  Star,
  Trash2,
  Upload,
  Users,
  X,
} from 'lucide-react';
import { MenuLoadingFallback, ModalShell, PaginationControls } from '../components/CommonUI';
import { PdfReportViewerModal, ReportCoverThumbnail } from '../components/PdfReportViewerModal';
import { usePintu } from '../context/PintuContext';
import type {
  KinerjaDokumenBagian,
  KinerjaLinkKategori,
  KinerjaPegawaiSubkategori,
  KinerjaSharepointLink,
  KinerjaSubmenuKey,
  MenuId,
  PortalAppColorKey,
  PortalAppIconKey,
} from '../types/pintu';
import { paginateList } from '../utils/formatters';
import {
  compressCoverImageFile,
  extractPdfFirstPageThumbnail,
  parsePdfReportUrl,
  triggerPdfDownload,
} from '../utils/pdfSource';
import { getPengumumanKategoriStyle } from '../utils/pengumuman';
import {
  PORTAL_APP_COLOR_OPTIONS,
  PORTAL_APP_ICON_OPTIONS,
  reorderPortalAppsList,
  resolvePortalAppIcon,
  resolvePortalAppTheme,
} from '../utils/portalApps';
import { canManageKinerjaLinks } from '../utils/rbac';

const KINERJA_KATEGORI_LIST: KinerjaLinkKategori[] = [
  'Eviden IKU',
  'SKP & e-Kinerja',
  'Perjanjian Kinerja',
  'Laporan Kinerja',
  'Dialog Kinerja',
  'MTL DAMS',
  'MTL DKRO',
  'Prestasi Unit',
  'Referensi & Template',
  'Lainnya',
];

interface SubmenuMeta {
  key: KinerjaSubmenuKey;
  menuId: MenuId;
  label: string;
  shortLabel: string;
  title: string;
  subtitle: string;
  defaultKategori: KinerjaLinkKategori;
  icon: React.FC<{ className?: string }>;
}

const SUBMENU_CONFIGS: SubmenuMeta[] = [
  {
    key: 'dokumen-kinerja',
    menuId: 'kinerja-dokumen',
    label: 'Dokumen Kinerja',
    shortLabel: 'Dokumen',
    title: 'Dokumen Kinerja',
    subtitle: 'Repositori tautan OneDrive & Google Drive untuk dokumen kinerja organisasi dan 6 subkategori pegawai.',
    defaultKategori: 'Eviden IKU',
    icon: FolderOpen,
  },
  {
    key: 'laporan',
    menuId: 'kinerja-laporan',
    label: 'Laporan',
    shortLabel: 'Laporan PDF',
    title: 'Laporan Kinerja (PDF)',
    subtitle: 'Galeri dokumen laporan kinerja dengan Cover Laporan yang dapat dibaca di PDF Viewer atau diunduh.',
    defaultKategori: 'Laporan Kinerja',
    icon: FileText,
  },
  {
    key: 'mtl-dams',
    menuId: 'kinerja-mtl-dams',
    label: 'Monitoring MTL DAMS',
    shortLabel: 'MTL DAMS',
    title: 'Monitoring MTL DAMS',
    subtitle: 'Pintasan folder kerja OneDrive dan Google Drive untuk pemantauan Matriks Tindak Lanjut (MTL) DAMS.',
    defaultKategori: 'MTL DAMS',
    icon: ListChecks,
  },
  {
    key: 'mtl-dkro',
    menuId: 'kinerja-mtl-dkro',
    label: 'Monitoring MTL DKRO',
    shortLabel: 'MTL DKRO',
    title: 'Monitoring MTL DKRO',
    subtitle: 'Pintasan folder kerja OneDrive dan Google Drive untuk pemantauan Matriks Tindak Lanjut (MTL) DKRO.',
    defaultKategori: 'MTL DKRO',
    icon: ClipboardCheck,
  },
  {
    key: 'prestasi-unit',
    menuId: 'kinerja-prestasi',
    label: 'Prestasi Unit',
    shortLabel: 'Prestasi',
    title: 'Prestasi Unit',
    subtitle: 'Dokumentasi tautan piagam penghargaan, capaian kinerja terbaik, serta portofolio prestasi Kanwil DJPb.',
    defaultKategori: 'Prestasi Unit',
    icon: Award,
  },
];

interface PegawaiSubkategoriMeta {
  key: KinerjaPegawaiSubkategori;
  shortLabel: string;
  description: string;
  defaultKategori: KinerjaLinkKategori;
  icon: React.FC<{ className?: string }>;
  iconBoxClass: string;
}

const PEGAWAI_SUBKATEGORI_CONFIGS: PegawaiSubkategoriMeta[] = [
  {
    key: 'Manual IKU/IKI Utama',
    shortLabel: 'Manual IKU/IKI',
    description: 'Pedoman definisi operasional, formula, dan target Indikator Kinerja Utama / Individu Utama.',
    defaultKategori: 'Eviden IKU',
    icon: BookOpen,
    iconBoxClass: 'bg-sky-600/10 text-sky-700 dark:bg-sky-500/20 dark:text-sky-300',
  },
  {
    key: 'Katalog dan Manual IKI Tambahan',
    shortLabel: 'IKI Tambahan',
    description: 'Katalog dan panduan penyusunan Indikator Kinerja Individu (IKI) tambahan pegawai.',
    defaultKategori: 'Referensi & Template',
    icon: Layers,
    iconBoxClass: 'bg-indigo-600/10 text-indigo-700 dark:bg-indigo-500/20 dark:text-indigo-300',
  },
  {
    key: 'SKP',
    shortLabel: 'SKP',
    description: 'Dokumen perencanaan, kontrak, penilaian, dan eviden Sasaran Kinerja Pegawai (SKP).',
    defaultKategori: 'SKP & e-Kinerja',
    icon: ClipboardCheck,
    iconBoxClass: 'bg-emerald-600/10 text-emerald-700 dark:bg-emerald-500/20 dark:text-emerald-300',
  },
  {
    key: 'HEK/DEK',
    shortLabel: 'HEK/DEK',
    description: 'Arsip Hasil Evaluasi Kinerja (HEK) serta catatan Dialog Evaluasi Kinerja (DEK) pegawai.',
    defaultKategori: 'Dialog Kinerja',
    icon: Users,
    iconBoxClass: 'bg-teal-600/10 text-teal-700 dark:bg-teal-500/20 dark:text-teal-300',
  },
  {
    key: 'Laporan Capaian Kinerja',
    shortLabel: 'Lap. Capaian',
    description: 'Tautan folder laporan capaian kinerja pegawai triwulanan, semesteran, dan tahunan.',
    defaultKategori: 'Laporan Kinerja',
    icon: BarChart3,
    iconBoxClass: 'bg-amber-600/10 text-amber-700 dark:bg-amber-500/20 dark:text-amber-300',
  },
  {
    key: 'Individual Performance Report',
    shortLabel: 'IPR',
    description: 'Repositori Individual Performance Report (IPR) dan rekap capaian individu pegawai.',
    defaultKategori: 'Prestasi Unit',
    icon: Award,
    iconBoxClass: 'bg-rose-600/10 text-rose-700 dark:bg-rose-500/20 dark:text-rose-300',
  },
];

interface PresetTemplate {
  label: string;
  nama: string;
  submenu: KinerjaSubmenuKey;
  bagian?: KinerjaDokumenBagian;
  subkategori?: KinerjaPegawaiSubkategori;
  kategori: KinerjaLinkKategori;
  ikon: PortalAppIconKey;
  warna: PortalAppColorKey;
  deskripsi: string;
}

const PRESET_TEMPLATES: PresetTemplate[] = [
  {
    label: 'Folder IKU Organisasi',
    nama: 'Eviden Capaian IKU Organisasi',
    submenu: 'dokumen-kinerja',
    bagian: 'organisasi',
    kategori: 'Eviden IKU',
    ikon: 'bar-chart',
    warna: 'blue',
    deskripsi: 'Tautan OneDrive / Google Drive bukti dukung capaian IKU Kemenkeu-Two & Three.',
  },
  {
    label: 'Perjanjian Kinerja',
    nama: 'Perjanjian Kinerja & Adendum',
    submenu: 'dokumen-kinerja',
    bagian: 'organisasi',
    kategori: 'Perjanjian Kinerja',
    ikon: 'file-text',
    warna: 'amber',
    deskripsi: 'Arsip Perjanjian Kinerja organisasi dan dokumen adendum tahun berjalan.',
  },
  {
    label: 'Manual IKU/IKI Utama',
    nama: 'Manual IKU & IKI Utama Pegawai',
    submenu: 'dokumen-kinerja',
    bagian: 'pegawai',
    subkategori: 'Manual IKU/IKI Utama',
    kategori: 'Eviden IKU',
    ikon: 'book-open',
    warna: 'blue',
    deskripsi: 'Tautan OneDrive / Google Drive manual indikator kinerja utama pegawai.',
  },
  {
    label: 'Manual IKI Tambahan',
    nama: 'Katalog & Manual IKI Tambahan',
    submenu: 'dokumen-kinerja',
    bagian: 'pegawai',
    subkategori: 'Katalog dan Manual IKI Tambahan',
    kategori: 'Referensi & Template',
    ikon: 'layers',
    warna: 'indigo',
    deskripsi: 'Folder katalog dan manual Indikator Kinerja Individu tambahan pegawai.',
  },
  {
    label: 'Dokumen SKP',
    nama: 'Folder SKP & e-Kinerja Pegawai',
    submenu: 'dokumen-kinerja',
    bagian: 'pegawai',
    subkategori: 'SKP',
    kategori: 'SKP & e-Kinerja',
    ikon: 'users',
    warna: 'emerald',
    deskripsi: 'Folder unggah SKP dan eviden kinerja individu pegawai pada OneDrive / GDrive.',
  },
  {
    label: 'Arsip HEK/DEK',
    nama: 'Folder HEK & DEK Pegawai',
    submenu: 'dokumen-kinerja',
    bagian: 'pegawai',
    subkategori: 'HEK/DEK',
    kategori: 'Dialog Kinerja',
    ikon: 'briefcase',
    warna: 'teal',
    deskripsi: 'Dokumentasi Hasil Evaluasi Kinerja dan Dialog Evaluasi Kinerja pegawai.',
  },
  {
    label: 'Laporan Capaian Kinerja',
    nama: 'Laporan Capaian Kinerja Pegawai',
    submenu: 'dokumen-kinerja',
    bagian: 'pegawai',
    subkategori: 'Laporan Capaian Kinerja',
    kategori: 'Laporan Kinerja',
    ikon: 'bar-chart',
    warna: 'amber',
    deskripsi: 'Folder laporan capaian kinerja pegawai per periode pada OneDrive / GDrive.',
  },
  {
    label: 'Individual Performance Report',
    nama: 'Arsip Individual Performance Report (IPR)',
    submenu: 'dokumen-kinerja',
    bagian: 'pegawai',
    subkategori: 'Individual Performance Report',
    kategori: 'Prestasi Unit',
    ikon: 'file-text',
    warna: 'rose',
    deskripsi: 'Tautan direktori Individual Performance Report pegawai Kanwil DJPb.',
  },
  {
    label: 'Laporan Kinerja (LAKIN)',
    nama: 'Laporan Kinerja Tahunan & Triwulanan',
    submenu: 'laporan',
    kategori: 'Laporan Kinerja',
    ikon: 'briefcase',
    warna: 'indigo',
    deskripsi: 'Folder draf, bahan penyusunan, dan dokumen final Laporan Kinerja Kanwil.',
  },
  {
    label: 'Matriks MTL DAMS',
    nama: 'Spreadsheet & Eviden MTL DAMS',
    submenu: 'mtl-dams',
    kategori: 'MTL DAMS',
    ikon: 'bar-chart',
    warna: 'teal',
    deskripsi: 'Lembar kerja monitoring progres dan folder bukti tindak lanjut MTL DAMS.',
  },
  {
    label: 'Matriks MTL DKRO',
    nama: 'Spreadsheet & Eviden MTL DKRO',
    submenu: 'mtl-dkro',
    kategori: 'MTL DKRO',
    ikon: 'layers',
    warna: 'blue',
    deskripsi: 'Folder pemantauan rencana aksi dan bukti tindak lanjut MTL DKRO.',
  },
  {
    label: 'Arsip Penghargaan Unit',
    nama: 'Piagam & Dokumentasi Prestasi Unit',
    submenu: 'prestasi-unit',
    kategori: 'Prestasi Unit',
    ikon: 'shield-check',
    warna: 'rose',
    deskripsi: 'Koleksi sertifikat penghargaan, inovasi layanan, dan prestasi tingkat kantor.',
  },
];

interface KinerjaQuickPrefs {
  pinnedIds: string[];
  recentIds: string[];
}

function resolveLinkSubmenu(item: KinerjaSharepointLink): KinerjaSubmenuKey {
  return item.submenu || 'dokumen-kinerja';
}

function resolveLinkBagian(item: KinerjaSharepointLink): KinerjaDokumenBagian {
  if (item.bagian === 'organisasi' || item.bagian === 'pegawai') return item.bagian;
  return item.kategori === 'SKP & e-Kinerja' ? 'pegawai' : 'organisasi';
}

function resolveLinkPegawaiSubkategori(item: KinerjaSharepointLink): KinerjaPegawaiSubkategori {
  if (item.subkategori && PEGAWAI_SUBKATEGORI_CONFIGS.some((s) => s.key === item.subkategori)) {
    return item.subkategori;
  }
  if (item.kategori === 'Dialog Kinerja') return 'HEK/DEK';
  if (item.kategori === 'Laporan Kinerja') return 'Laporan Capaian Kinerja';
  return 'SKP';
}

function getStorageProviderInfo(rawUrl: string): { provider: string; host: string } {
  try {
    const parsed = new URL(rawUrl);
    const host = parsed.hostname.replace(/^www\./i, '');
    const lower = host.toLowerCase();
    if (lower.includes('onedrive') || lower === '1drv.ms') {
      return { provider: 'OneDrive', host };
    }
    if (lower.includes('sharepoint')) {
      return { provider: 'SharePoint', host };
    }
    if (lower.includes('drive.google') || lower.includes('docs.google')) {
      return { provider: 'Google Drive', host };
    }
    return { provider: host, host };
  } catch {
    return { provider: 'Tautan Cloud', host: 'Cloud Drive' };
  }
}

function resolvePengumumanStyleFromColor(color: Exclude<PortalAppColorKey, 'auto'>) {
  switch (color) {
    case 'rose':
      return getPengumumanKategoriStyle('Urgent');
    case 'amber':
      return getPengumumanKategoriStyle('Himbauan');
    case 'indigo':
      return getPengumumanKategoriStyle('Agenda Penting');
    case 'teal':
      return getPengumumanKategoriStyle('Info Kepegawaian');
    case 'emerald':
      return getPengumumanKategoriStyle('Informasi Layanan');
    case 'slate':
      return {
        containerClass:
          'border-slate-200/90 bg-gradient-to-br from-slate-100/90 via-white to-slate-50/40 dark:border-slate-600/60 dark:from-[#1B2C4A] dark:via-[#142542] dark:to-[#0F1F38]',
        iconBoxClass:
          'bg-slate-700 text-white shadow-sm dark:bg-slate-600/50 dark:text-slate-100 dark:ring-1 dark:ring-slate-400/35',
        labelClass: 'text-slate-700 dark:text-slate-200',
        dotActiveClass: 'bg-slate-600 dark:bg-slate-400',
        coverBgClass: 'bg-slate-800',
        overlayClass: 'from-slate-950/90 via-slate-800/60 to-slate-700/35',
      };
    case 'blue':
    default:
      return getPengumumanKategoriStyle('Pengumuman Resmi');
  }
}

export interface ManajemenKinerjaViewProps {
  mode?: KinerjaSubmenuKey;
}

export const ManajemenKinerjaView: React.FC<ManajemenKinerjaViewProps> = ({
  mode = 'dokumen-kinerja',
}) => {
  const { snapshot, currentUser, token, isLoading, performAction, notify, setActiveMenu } = usePintu();
  const canManage = canManageKinerjaLinks(currentUser);
  const allLinks = snapshot.config.kinerjaLinks || [];
  const quickPrefsKey = `pintu_kinerja_quick_${currentUser?.userId || 'guest'}`;

  const activeMeta = useMemo(
    () => SUBMENU_CONFIGS.find((s) => s.key === mode) || SUBMENU_CONFIGS[0],
    [mode],
  );

  const [searchText, setSearchText] = useState('');
  const [selectedKategori, setSelectedKategori] = useState<'Semua' | KinerjaLinkKategori>('Semua');
  const [selectedPegawaiSubkat, setSelectedPegawaiSubkat] = useState<'Semua' | KinerjaPegawaiSubkategori>('Semua');
  const [showInactive, setShowInactive] = useState(false);
  const [listPage, setListPage] = useState(1);
  const [orgPage, setOrgPage] = useState(1);

  const [quickPrefs, setQuickPrefs] = useState<KinerjaQuickPrefs>({ pinnedIds: [], recentIds: [] });

  useEffect(() => {
    try {
      const raw = localStorage.getItem(quickPrefsKey);
      if (!raw) {
        setQuickPrefs({ pinnedIds: [], recentIds: [] });
        return;
      }
      const parsed = JSON.parse(raw) as Partial<KinerjaQuickPrefs>;
      setQuickPrefs({
        pinnedIds: Array.isArray(parsed.pinnedIds) ? parsed.pinnedIds.slice(0, 8) : [],
        recentIds: Array.isArray(parsed.recentIds) ? parsed.recentIds.slice(0, 6) : [],
      });
    } catch {
      setQuickPrefs({ pinnedIds: [], recentIds: [] });
    }
  }, [quickPrefsKey]);

  const persistQuickPrefs = (next: KinerjaQuickPrefs) => {
    setQuickPrefs(next);
    try {
      localStorage.setItem(quickPrefsKey, JSON.stringify(next));
    } catch {
      // ignore storage quota errors
    }
  };

  const recordRecentAccess = (id: string) => {
    if (!id) return;
    const nextRecent = [id, ...quickPrefs.recentIds.filter((x) => x !== id)].slice(0, 4);
    persistQuickPrefs({ ...quickPrefs, recentIds: nextRecent });
  };

  const togglePinItem = (id: string, e?: React.MouseEvent) => {
    if (e) {
      e.preventDefault();
      e.stopPropagation();
    }
    const exists = quickPrefs.pinnedIds.includes(id);
    const nextPinned = exists
      ? quickPrefs.pinnedIds.filter((x) => x !== id)
      : [id, ...quickPrefs.pinnedIds].slice(0, 6);
    persistQuickPrefs({ ...quickPrefs, pinnedIds: nextPinned });
  };

  const [draggingId, setDraggingId] = useState<string | null>(null);
  const [dragOverId, setDragOverId] = useState<string | null>(null);

  const [formModalOpen, setFormModalOpen] = useState(false);
  const [editingItem, setEditingItem] = useState<KinerjaSharepointLink | null>(null);
  const [formNama, setFormNama] = useState('');
  const [formUrl, setFormUrl] = useState('');
  const [formSubmenu, setFormSubmenu] = useState<KinerjaSubmenuKey>(mode);
  const [formBagian, setFormBagian] = useState<KinerjaDokumenBagian>('organisasi');
  const [formSubkategori, setFormSubkategori] = useState<KinerjaPegawaiSubkategori>('Manual IKU/IKI Utama');
  const [formCoverUrl, setFormCoverUrl] = useState('');
  const [formPeriode, setFormPeriode] = useState('');
  const [formKategori, setFormKategori] = useState<KinerjaLinkKategori>(activeMeta.defaultKategori);
  const [formDeskripsi, setFormDeskripsi] = useState('');
  const [formIkon, setFormIkon] = useState<PortalAppIconKey>('auto');
  const [formWarna, setFormWarna] = useState<PortalAppColorKey>('auto');
  const [formAktif, setFormAktif] = useState(true);
  const [isExtractingCover, setIsExtractingCover] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [collapsedPegawaiSubkats, setCollapsedPegawaiSubkats] = useState<Record<string, boolean>>({});

  const [viewingReport, setViewingReport] = useState<KinerjaSharepointLink | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<KinerjaSharepointLink | null>(null);
  const [openActionMenuId, setOpenActionMenuId] = useState<string | null>(null);

  useEffect(() => {
    if (!openActionMenuId) return;
    const handleOutside = (e: PointerEvent) => {
      const target = e.target as HTMLElement | null;
      if (target?.closest('[data-kinerja-action-menu]')) return;
      setOpenActionMenuId(null);
    };
    const handleEscape = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpenActionMenuId(null);
    };
    document.addEventListener('pointerdown', handleOutside);
    document.addEventListener('keydown', handleEscape);
    return () => {
      document.removeEventListener('pointerdown', handleOutside);
      document.removeEventListener('keydown', handleEscape);
    };
  }, [openActionMenuId]);

  const openPdfReport = (item: KinerjaSharepointLink) => {
    recordRecentAccess(item.id);
    setViewingReport(item);
  };

  // Ringkasan insight lintas seluruh submenu Manajemen Kinerja
  const insights = useMemo(() => {
    const counts: Record<KinerjaSubmenuKey, number> = {
      'dokumen-kinerja': 0,
      laporan: 0,
      'mtl-dams': 0,
      'mtl-dkro': 0,
      'prestasi-unit': 0,
    };
    let docOrg = 0;
    let docPegawai = 0;
    const filledPegawaiSubkats = new Set<KinerjaPegawaiSubkategori>();
    let latestReportPeriode = '';
    let oneDriveCount = 0;
    let gDriveCount = 0;

    for (const item of allLinks) {
      if (!item || item.aktif === false) continue;
      const sub = resolveLinkSubmenu(item);
      counts[sub] += 1;
      if (sub === 'dokumen-kinerja') {
        if (resolveLinkBagian(item) === 'pegawai') {
          docPegawai += 1;
          filledPegawaiSubkats.add(resolveLinkPegawaiSubkategori(item));
        } else {
          docOrg += 1;
        }
      } else if (sub === 'laporan' && !latestReportPeriode && item.periode) {
        latestReportPeriode = item.periode;
      }
      const prov = getStorageProviderInfo(item.url).provider;
      if (prov === 'OneDrive' || prov === 'SharePoint') oneDriveCount += 1;
      if (prov === 'Google Drive') gDriveCount += 1;
    }

    const totalActive =
      counts['dokumen-kinerja'] +
      counts.laporan +
      counts['mtl-dams'] +
      counts['mtl-dkro'] +
      counts['prestasi-unit'];

    return {
      counts,
      totalActive,
      docOrg,
      docPegawai,
      filledPegawaiSubkatCount: filledPegawaiSubkats.size,
      latestReportPeriode,
      oneDriveCount,
      gDriveCount,
    };
  }, [allLinks]);

  const submenuAllLinks = useMemo(
    () => allLinks.filter((item) => item && resolveLinkSubmenu(item) === mode),
    [allLinks, mode],
  );

  const inactiveCount = useMemo(
    () => submenuAllLinks.filter((item) => item.aktif === false).length,
    [submenuAllLinks],
  );

  const baseVisibleLinks = useMemo(
    () =>
      submenuAllLinks.filter((item) => {
        if (item.aktif !== false) return true;
        return canManage && showInactive;
      }),
    [submenuAllLinks, canManage, showInactive],
  );

  const availableCategories = useMemo(() => {
    const used = new Set(baseVisibleLinks.map((item) => item.kategori));
    return KINERJA_KATEGORI_LIST.filter((kat) => used.has(kat));
  }, [baseVisibleLinks]);

  const effectiveSelectedKategori =
    selectedKategori === 'Semua' || availableCategories.includes(selectedKategori)
      ? selectedKategori
      : 'Semua';

  const matchesSearchQuery = (item: KinerjaSharepointLink, q: string) =>
    item.nama.toLowerCase().includes(q) ||
    item.kategori.toLowerCase().includes(q) ||
    (item.subkategori || '').toLowerCase().includes(q) ||
    (item.periode || '').toLowerCase().includes(q) ||
    item.deskripsi.toLowerCase().includes(q) ||
    item.url.toLowerCase().includes(q);

  const filteredLinks = useMemo(() => {
    const q = searchText.trim().toLowerCase();
    return baseVisibleLinks.filter((item) => {
      if (effectiveSelectedKategori !== 'Semua' && item.kategori !== effectiveSelectedKategori) {
        return false;
      }
      if (!q) return true;
      return matchesSearchQuery(item, q);
    });
  }, [baseVisibleLinks, effectiveSelectedKategori, searchText]);

  useEffect(() => {
    setListPage(1);
    setOrgPage(1);
  }, [mode, searchText, effectiveSelectedKategori, showInactive]);

  const pagedFilteredLinks = paginateList(filteredLinks, listPage, 10);

  // Pencarian lintas submenu lain agar user PWA tidak perlu berpindah-pindah tab saat mencari
  const crossSubmenuMatches = useMemo(() => {
    const q = searchText.trim().toLowerCase();
    if (!q) return [];
    return allLinks
      .filter((item) => item && item.aktif !== false && resolveLinkSubmenu(item) !== mode)
      .filter((item) => matchesSearchQuery(item, q))
      .slice(0, 6);
  }, [allLinks, mode, searchText]);

  const quickAccessItems = useMemo(() => {
    const activeMap = new Map<string, KinerjaSharepointLink>();
    for (const item of allLinks) {
      if (item && item.aktif !== false) activeMap.set(item.id, item);
    }
    const orderedIds = [
      ...quickPrefs.pinnedIds,
      ...quickPrefs.recentIds.filter((id) => !quickPrefs.pinnedIds.includes(id)),
    ];
    return orderedIds
      .map((id) => ({
        item: activeMap.get(id),
        isPinned: quickPrefs.pinnedIds.includes(id),
      }))
      .filter((entry): entry is { item: KinerjaSharepointLink; isPinned: boolean } => Boolean(entry.item))
      .slice(0, 6);
  }, [allLinks, quickPrefs]);

  const organisasiLinks = useMemo(
    () => filteredLinks.filter((item) => resolveLinkBagian(item) === 'organisasi'),
    [filteredLinks],
  );
  const pagedOrganisasiLinks = paginateList(organisasiLinks, orgPage, 10);

  const pegawaiLinks = useMemo(
    () => filteredLinks.filter((item) => resolveLinkBagian(item) === 'pegawai'),
    [filteredLinks],
  );

  const pegawaiLinksBySubkategori = useMemo(() => {
    const grouped = new Map<KinerjaPegawaiSubkategori, KinerjaSharepointLink[]>();
    for (const cfg of PEGAWAI_SUBKATEGORI_CONFIGS) {
      grouped.set(cfg.key, []);
    }
    for (const item of pegawaiLinks) {
      const key = resolveLinkPegawaiSubkategori(item);
      grouped.get(key)?.push(item);
    }
    return grouped;
  }, [pegawaiLinks]);

  const canReorder = Boolean(
    canManage && !searchText.trim() && effectiveSelectedKategori === 'Semua' && submenuAllLinks.length > 1,
  );

  const saveLinksList = async (nextList: KinerjaSharepointLink[], successMsg: string) => {
    setIsSaving(true);
    try {
      await performAction('updateConfig', { kinerjaLinks: nextList });
      notify('success', successMsg);
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Gagal menyimpan daftar kartu tautan kinerja.');
      throw err;
    } finally {
      setIsSaving(false);
    }
  };

  const openCreateModal = (options?: {
    preset?: PresetTemplate;
    submenu?: KinerjaSubmenuKey;
    bagian?: KinerjaDokumenBagian;
    subkategori?: KinerjaPegawaiSubkategori;
  }) => {
    const preset = options?.preset;
    const targetSubmenu = preset?.submenu || options?.submenu || mode;
    const targetMeta = SUBMENU_CONFIGS.find((s) => s.key === targetSubmenu) || activeMeta;
    const targetBagian: KinerjaDokumenBagian =
      preset?.bagian || options?.bagian || 'organisasi';
    const targetSubkategori: KinerjaPegawaiSubkategori =
      preset?.subkategori || options?.subkategori || 'Manual IKU/IKI Utama';
    const targetSubkatMeta = PEGAWAI_SUBKATEGORI_CONFIGS.find((s) => s.key === targetSubkategori);

    setEditingItem(null);
    setFormNama(preset ? preset.nama : '');
    setFormUrl('');
    setFormSubmenu(targetSubmenu);
    setFormBagian(targetBagian);
    setFormSubkategori(targetSubkategori);
    setFormCoverUrl('');
    setFormPeriode('');
    setFormKategori(
      preset
        ? preset.kategori
        : targetSubmenu === 'dokumen-kinerja' && targetBagian === 'pegawai'
          ? (targetSubkatMeta?.defaultKategori || 'SKP & e-Kinerja')
          : targetMeta.defaultKategori,
    );
    setFormDeskripsi(preset ? preset.deskripsi : '');
    setFormIkon(preset ? preset.ikon : 'auto');
    setFormWarna(preset ? preset.warna : 'auto');
    setFormAktif(true);
    setFormModalOpen(true);
  };

  const openEditModal = (item: KinerjaSharepointLink) => {
    setEditingItem(item);
    setFormNama(item.nama);
    setFormUrl(item.url);
    setFormSubmenu(resolveLinkSubmenu(item));
    setFormBagian(resolveLinkBagian(item));
    setFormSubkategori(resolveLinkPegawaiSubkategori(item));
    setFormCoverUrl(item.coverUrl || '');
    setFormPeriode(item.periode || '');
    setFormKategori(item.kategori);
    setFormDeskripsi(item.deskripsi || '');
    setFormIkon(item.ikon || 'auto');
    setFormWarna(item.warna || 'auto');
    setFormAktif(item.aktif !== false);
    setFormModalOpen(true);
  };

  const handleUploadCoverImage = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setIsExtractingCover(true);
    try {
      const compressed = await compressCoverImageFile(file);
      setFormCoverUrl(compressed);
      notify('success', 'Gambar cover laporan berhasil dimuat.');
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Gagal memproses gambar cover.');
    } finally {
      setIsExtractingCover(false);
    }
  };

  const handleExtractCoverFromLocalPdf = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (!file.name.toLowerCase().endsWith('.pdf') && file.type !== 'application/pdf') {
      notify('error', 'Pilih file berformat .pdf untuk mengambil cover halaman pertama.');
      return;
    }
    setIsExtractingCover(true);
    try {
      const buffer = await file.arrayBuffer();
      const thumbDataUrl = await extractPdfFirstPageThumbnail(buffer);
      setFormCoverUrl(thumbDataUrl);
      if (!formNama.trim()) {
        setFormNama(file.name.replace(/\.pdf$/i, '').replace(/[_-]+/g, ' ').trim().slice(0, 90));
      }
      notify('success', 'Cover laporan berhasil diambil dari halaman pertama PDF.');
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Gagal mengekstrak halaman pertama PDF.');
    } finally {
      setIsExtractingCover(false);
    }
  };

  const handleExtractCoverFromUrl = async () => {
    const clean = formUrl.trim();
    if (!clean) {
      notify('error', 'Masukkan URL file PDF terlebih dahulu.');
      return;
    }
    const parsed = parsePdfReportUrl(clean);
    if (parsed.autoCoverUrl) {
      setFormCoverUrl(parsed.autoCoverUrl);
      notify('success', 'Thumbnail cover otomatis dari Google Drive berhasil diterapkan.');
      return;
    }
    setIsExtractingCover(true);
    try {
      const thumb = await extractPdfFirstPageThumbnail(parsed.embedUrl || clean);
      setFormCoverUrl(thumb);
      notify('success', 'Cover laporan berhasil diekstrak dari halaman pertama URL PDF.');
    } catch {
      notify(
        'info',
        'Server URL PDF membatasi pembacaan langsung (CORS). Silakan unggah gambar cover atau ekstrak dari file PDF lokal.',
      );
    } finally {
      setIsExtractingCover(false);
    }
  };

  const handleSubmitForm = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanNama = formNama.trim();
    const cleanUrl = formUrl.trim();
    if (!cleanNama || !cleanUrl) {
      notify('error', 'Nama kartu dan tautan file/folder wajib diisi.');
      return;
    }
    let validatedUrl = '';
    try {
      const parsed = new URL(cleanUrl);
      if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
        validatedUrl = parsed.toString();
      }
    } catch {
      validatedUrl = '';
    }
    if (!validatedUrl) {
      notify('error', 'URL harus diawali https:// atau http:// yang valid.');
      return;
    }

    const cleanCover = formCoverUrl.trim();
    let validatedCover: string | undefined;
    if (cleanCover) {
      if (
        /^data:image\/(jpeg|jpg|png|webp|gif);base64,[A-Za-z0-9+/=]+$/i.test(cleanCover) ||
        cleanCover.startsWith('drive:') ||
        (cleanCover.startsWith('/') && !cleanCover.startsWith('//'))
      ) {
        validatedCover = cleanCover;
      } else if (cleanCover.startsWith('data:')) {
        notify('error', 'Gambar cover harus berformat JPG, PNG, WebP, atau GIF.');
        return;
      } else {
        try {
          const parsedCover = new URL(cleanCover);
          if (parsedCover.protocol === 'http:' || parsedCover.protocol === 'https:') {
            validatedCover = parsedCover.toString();
          }
        } catch {
          notify('error', 'URL gambar cover tidak valid.');
          return;
        }
      }
    }

    const cleanPeriode = formPeriode.trim().slice(0, 60);

    const entry: KinerjaSharepointLink = {
      id: editingItem ? editingItem.id : `KNR-${Date.now()}`,
      nama: cleanNama,
      url: validatedUrl,
      submenu: formSubmenu,
      ...(formSubmenu === 'dokumen-kinerja' ? { bagian: formBagian } : {}),
      ...(formSubmenu === 'dokumen-kinerja' && formBagian === 'pegawai'
        ? { subkategori: formSubkategori }
        : {}),
      ...(validatedCover ? { coverUrl: validatedCover } : {}),
      ...(cleanPeriode ? { periode: cleanPeriode } : {}),
      kategori: formKategori,
      deskripsi: formDeskripsi.trim(),
      ikon: formIkon,
      warna: formWarna,
      aktif: formAktif,
    };

    const nextList = editingItem
      ? allLinks.map((item) => (item.id === editingItem.id ? entry : item))
      : [...allLinks, entry];

    try {
      await saveLinksList(
        nextList,
        editingItem
          ? `"${cleanNama}" berhasil diperbarui.`
          : formSubmenu === 'laporan'
            ? `Laporan PDF "${cleanNama}" berhasil diunggah.`
            : `Kartu "${cleanNama}" berhasil ditambahkan.`,
      );
      setFormModalOpen(false);
    } catch {
      // ditangani di saveLinksList
    }
  };

  const handleToggleAktif = async (item: KinerjaSharepointLink) => {
    const nextAktif = item.aktif === false;
    const nextList = allLinks.map((it) => (it.id === item.id ? { ...it, aktif: nextAktif } : it));
    try {
      await saveLinksList(
        nextList,
        nextAktif
          ? `Kartu "${item.nama}" diaktifkan kembali.`
          : `Kartu "${item.nama}" disembunyikan dari pegawai.`,
      );
    } catch {
      // ditangani
    }
  };

  const handleMoveInGroup = async (
    id: string,
    direction: 'prev' | 'next',
    groupItems: KinerjaSharepointLink[],
  ) => {
    const groupIdx = groupItems.findIndex((it) => it.id === id);
    if (groupIdx === -1) return;
    const swapIdx = direction === 'prev' ? groupIdx - 1 : groupIdx + 1;
    if (swapIdx < 0 || swapIdx >= groupItems.length) return;

    const neighborId = groupItems[swapIdx].id;
    const fullA = allLinks.findIndex((it) => it.id === id);
    const fullB = allLinks.findIndex((it) => it.id === neighborId);
    if (fullA === -1 || fullB === -1) return;

    const nextList = [...allLinks];
    const temp = nextList[fullA];
    nextList[fullA] = nextList[fullB];
    nextList[fullB] = temp;

    try {
      await saveLinksList(nextList, 'Urutan kartu berhasil diperbarui.');
    } catch {
      // ditangani
    }
  };

  const handleDropReorder = async (
    targetId: string,
    allowedGroupIds: Set<string>,
  ) => {
    if (!canReorder || !draggingId || draggingId === targetId || !allowedGroupIds.has(draggingId)) {
      setDraggingId(null);
      setDragOverId(null);
      return;
    }
    const reordered = reorderPortalAppsList(allLinks, draggingId, targetId);
    setDraggingId(null);
    setDragOverId(null);
    try {
      await saveLinksList(reordered, 'Urutan kartu berhasil diperbarui.');
    } catch {
      // ditangani
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    const targetName = deleteTarget.nama;
    const nextList = allLinks.filter((it) => it.id !== deleteTarget.id);
    try {
      await saveLinksList(nextList, `Kartu "${targetName}" telah dihapus.`);
      setDeleteTarget(null);
    } catch {
      // ditangani
    }
  };

  const handleSwitchSubmenu = (sub: SubmenuMeta) => {
    setSearchText('');
    setSelectedKategori('Semua');
    setSelectedPegawaiSubkat('Semua');
    setActiveMenu(sub.menuId);
  };

  const renderDokumenKinerjaGrid = (
    items: KinerjaSharepointLink[],
    emptyConfig: {
      title: string;
      description: string;
      buttonLabel: string;
      bagian?: KinerjaDokumenBagian;
      presets: PresetTemplate[];
    },
  ) => {
    const groupIds = new Set(items.map((it) => it.id));

    if (items.length === 0) {
      return (
        <div className="rounded-xl border border-dashed border-[#D7E0EC] bg-[#F8FAFC] p-5 text-center dark:border-[#243B61] dark:bg-[#0A162B]">
          <p className="text-sm font-semibold text-slate-800 dark:text-slate-100">{emptyConfig.title}</p>
          <p className="mx-auto mt-1 max-w-lg text-xs leading-relaxed text-slate-500 dark:text-slate-300">
            {canManage
              ? emptyConfig.description
              : 'Daftar tautan OneDrive atau Google Drive pada bagian ini belum ditambahkan oleh Admin atau Pelaksana SDM dan Kinerja.'}
          </p>
          {canManage && (
            <div className="mt-4 flex flex-col items-center gap-3">
              <button
                type="button"
                onClick={() =>
                  openCreateModal({
                    submenu: mode,
                    bagian: emptyConfig.bagian,
                  })
                }
                className="inline-flex min-h-[42px] items-center gap-1.5 rounded-lg bg-pintu-primary px-4 text-xs font-semibold text-pintu-on-primary shadow-xs transition hover:bg-pintu-secondary whitespace-nowrap"
              >
                <Plus className="h-4 w-4 text-pintu-accent" />
                {emptyConfig.buttonLabel}
              </button>
              {emptyConfig.presets.length > 0 && (
                <div className="flex flex-wrap justify-center gap-1.5">
                  {emptyConfig.presets.map((preset) => (
                    <button
                      key={preset.label}
                      type="button"
                      onClick={() => openCreateModal({ preset })}
                      className="min-h-[36px] rounded-lg border border-[#E5EAF1] bg-white px-3 text-[11px] font-semibold text-slate-700 transition hover:border-pintu-primary hover:text-pintu-ink dark:border-[#243B61] dark:bg-[#0F1F38] dark:text-slate-200 dark:hover:border-pintu-accent"
                    >
                      + {preset.label}
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      );
    }

    return (
      <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 sm:gap-3 lg:grid-cols-4 lg:gap-3.5">
        {items.map((item, idx) => {
          const Icon = resolvePortalAppIcon(item.ikon, item.kategori);
          const theme = resolvePortalAppTheme(item.warna, item.kategori);
          const pengumumanStyle = resolvePengumumanStyleFromColor(theme.resolvedColor);
          const storageInfo = getStorageProviderInfo(item.url);
          const isInactive = item.aktif === false;
          const isPinned = quickPrefs.pinnedIds.includes(item.id);
          const isMenuOpen = openActionMenuId === item.id;
          const isDragging = draggingId === item.id;
          const isDragTarget =
            dragOverId === item.id && draggingId && draggingId !== item.id && groupIds.has(draggingId);

          return (
            <div
              key={item.id}
              draggable={canReorder}
              onDragStart={(e) => {
                if (!canReorder) return;
                setDraggingId(item.id);
                e.dataTransfer.effectAllowed = 'move';
                e.dataTransfer.setData('text/plain', item.id);
              }}
              onDragOver={(e) => {
                if (!canReorder || !draggingId || !groupIds.has(draggingId)) return;
                e.preventDefault();
                e.dataTransfer.dropEffect = 'move';
                if (dragOverId !== item.id) setDragOverId(item.id);
              }}
              onDragLeave={() => {
                if (dragOverId === item.id) setDragOverId(null);
              }}
              onDrop={(e) => {
                if (!canReorder) return;
                e.preventDefault();
                void handleDropReorder(item.id, groupIds);
              }}
              onDragEnd={() => {
                setDraggingId(null);
                setDragOverId(null);
              }}
              className="group relative"
            >
              {/* Card Tautan Rasio 16:9 (2 Card Per Baris di PWA Mobile, 3-4 di Web) */}
              <div
                className={`flex aspect-[16/9] w-full flex-col overflow-hidden rounded-xl border text-left shadow-xs transition duration-150 hover:-translate-y-0.5 active:scale-[0.98] sm:rounded-2xl ${
                  isDragging
                    ? 'border-pintu-primary opacity-45 dark:border-pintu-accent'
                    : isDragTarget
                      ? 'border-dashed border-pintu-primary bg-[#F4F8FC] dark:border-pintu-accent dark:bg-[#152A4A]'
                      : pengumumanStyle.containerClass
                } ${isInactive ? 'opacity-65' : ''}`}
              >
                <a
                  href={item.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  draggable={false}
                  onClick={() => recordRecentAccess(item.id)}
                  title={item.deskripsi ? `${item.nama} — ${item.deskripsi}` : item.nama}
                  className="flex min-h-0 flex-1 flex-col"
                >
                  {/* Pita Visual Kategori */}
                  <div
                    className={`relative h-7 w-full shrink-0 overflow-hidden sm:h-9 lg:h-10 ${pengumumanStyle.coverBgClass}`}
                  >
                    <img
                      src="/assets/kanwil-lampung.webp"
                      alt={item.nama}
                      loading="lazy"
                      decoding="async"
                      referrerPolicy="no-referrer"
                      className="h-full w-full object-cover opacity-55 transition duration-200 group-hover:scale-105"
                    />
                    <div className={`absolute inset-0 bg-gradient-to-r ${pengumumanStyle.overlayClass}`} />
                    <div
                      className={`relative z-10 flex h-full items-center gap-1.5 px-2.5 sm:px-3 ${
                        canManage ? 'pr-14 sm:pr-18' : 'pr-8 sm:pr-10'
                      }`}
                    >
                      <span className="flex min-w-0 items-center gap-1 text-[10px] font-bold text-white sm:gap-1.5 sm:text-[11px]">
                        {canReorder && (
                          <GripVertical className="hidden h-3 w-3 shrink-0 cursor-grab text-white/75 lg:inline-block" />
                        )}
                        <Icon className="h-3 w-3 shrink-0 text-white/95 sm:h-3.5 sm:w-3.5" />
                        <span className="truncate">{item.kategori}</span>
                      </span>
                    </div>
                  </div>

                  {/* Isi Card Ringkas (Judul, Deskripsi di Desktop, Penyedia & Buka) */}
                  <div className="flex min-h-0 flex-1 flex-col justify-between px-2.5 py-1.5 sm:px-3 sm:py-2 lg:px-3.5 lg:py-2.5">
                    <div className="min-w-0 space-y-1">
                      <h4 className="line-clamp-2 text-[11px] font-bold leading-tight text-slate-900 group-hover:underline sm:text-[12.5px] sm:leading-snug lg:text-[13px] dark:text-slate-100">
                        {item.nama}
                      </h4>
                      {item.deskripsi && (
                        <p className="hidden text-[11px] leading-snug text-slate-600 lg:line-clamp-1 dark:text-slate-300">
                          {item.deskripsi}
                        </p>
                      )}
                    </div>

                    <div className="flex items-center justify-between gap-1.5 text-[9.5px] sm:text-[10.5px] lg:text-[11px]">
                      <span className="truncate font-medium text-slate-500 dark:text-slate-300">
                        {storageInfo.provider}
                        {isInactive ? ' · Nonaktif' : ''}
                      </span>
                      <span
                        className={`inline-flex shrink-0 items-center gap-0.5 font-semibold whitespace-nowrap ${pengumumanStyle.labelClass}`}
                      >
                        Buka
                        <ArrowUpRight className="h-3 w-3" />
                      </span>
                    </div>
                  </div>
                </a>
              </div>

              {/* Aksi Pojok Kanan Atas (Favorit & Menu Kelola Terintegrasi) */}
              <div
                data-kinerja-action-menu
                className="absolute top-0 right-1 z-20 flex h-7 items-center sm:top-0.5 sm:right-1.5 sm:h-8 lg:top-1"
              >
                <button
                  type="button"
                  onClick={(e) => togglePinItem(item.id, e)}
                  aria-label={isPinned ? `Hapus ${item.nama} dari favorit` : `Sematkan ${item.nama} ke favorit`}
                  title={isPinned ? 'Hapus dari favorit' : 'Simpan ke Akses Cepat'}
                  className="flex h-7 w-7 items-center justify-center rounded-md text-white/90 transition hover:bg-white/15 hover:text-amber-300 sm:h-8 sm:w-8 sm:rounded-lg"
                >
                  <Star className={`h-3 w-3 sm:h-3.5 sm:w-3.5 ${isPinned ? 'fill-amber-400 text-amber-300' : ''}`} />
                </button>

                {canManage && (
                  <button
                    type="button"
                    disabled={isSaving}
                    onClick={(e) => {
                      e.preventDefault();
                      e.stopPropagation();
                      setOpenActionMenuId((prev) => (prev === item.id ? null : item.id));
                    }}
                    aria-label={`Kelola ${item.nama}`}
                    aria-haspopup="menu"
                    aria-expanded={isMenuOpen}
                    title="Opsi kelola kartu"
                    className="flex h-7 w-7 items-center justify-center rounded-md text-white/90 transition hover:bg-white/15 hover:text-white disabled:opacity-40 sm:h-8 sm:w-8 sm:rounded-lg"
                  >
                    <MoreVertical className="h-3.5 w-3.5" />
                  </button>
                )}

                {canManage && isMenuOpen && (
                  <div
                    role="menu"
                    className="absolute top-8 right-0 z-30 w-44 rounded-xl border border-[#E5EAF1] bg-white p-1.5 shadow-lg sm:top-9 sm:w-48 dark:border-[#29436E] dark:bg-[#0F1F38]"
                  >
                    <button
                      type="button"
                      role="menuitem"
                      disabled={isSaving}
                      onClick={() => {
                        setOpenActionMenuId(null);
                        openEditModal(item);
                      }}
                      className="flex min-h-[40px] w-full items-center gap-2 rounded-lg px-2.5 text-left text-xs font-semibold text-slate-700 transition hover:bg-[#F3F5F9] whitespace-nowrap sm:min-h-[34px] dark:text-slate-100 dark:hover:bg-[#152A4A]"
                    >
                      <Pencil className="h-3.5 w-3.5 shrink-0 text-pintu-ink dark:text-pintu-accent-dark" />
                      Ubah Tautan
                    </button>

                    {items.length > 1 && (
                      <>
                        <button
                          type="button"
                          role="menuitem"
                          disabled={isSaving || idx <= 0}
                          onClick={() => {
                            setOpenActionMenuId(null);
                            void handleMoveInGroup(item.id, 'prev', items);
                          }}
                          className="flex min-h-[40px] w-full items-center gap-2 rounded-lg px-2.5 text-left text-xs font-medium text-slate-700 transition hover:bg-[#F3F5F9] disabled:opacity-40 whitespace-nowrap sm:min-h-[34px] dark:text-slate-200 dark:hover:bg-[#152A4A]"
                        >
                          <ChevronLeft className="h-3.5 w-3.5 shrink-0" />
                          Geser Lebih Awal
                        </button>
                        <button
                          type="button"
                          role="menuitem"
                          disabled={isSaving || idx >= items.length - 1}
                          onClick={() => {
                            setOpenActionMenuId(null);
                            void handleMoveInGroup(item.id, 'next', items);
                          }}
                          className="flex min-h-[40px] w-full items-center gap-2 rounded-lg px-2.5 text-left text-xs font-medium text-slate-700 transition hover:bg-[#F3F5F9] disabled:opacity-40 whitespace-nowrap sm:min-h-[34px] dark:text-slate-200 dark:hover:bg-[#152A4A]"
                        >
                          <ChevronRight className="h-3.5 w-3.5 shrink-0" />
                          Geser Lebih Akhir
                        </button>
                      </>
                    )}

                    <button
                      type="button"
                      role="menuitem"
                      disabled={isSaving}
                      onClick={() => {
                        setOpenActionMenuId(null);
                        void handleToggleAktif(item);
                      }}
                      className="flex min-h-[40px] w-full items-center gap-2 rounded-lg px-2.5 text-left text-xs font-medium text-slate-700 transition hover:bg-[#F3F5F9] whitespace-nowrap sm:min-h-[34px] dark:text-slate-200 dark:hover:bg-[#152A4A]"
                    >
                      {isInactive ? (
                        <>
                          <Eye className="h-3.5 w-3.5 shrink-0" />
                          Tampilkan Kartu
                        </>
                      ) : (
                        <>
                          <EyeOff className="h-3.5 w-3.5 shrink-0" />
                          Sembunyikan Kartu
                        </>
                      )}
                    </button>

                    <div className="my-1 border-t border-[#E5EAF1] dark:border-[#243B61]" />

                    <button
                      type="button"
                      role="menuitem"
                      disabled={isSaving}
                      onClick={() => {
                        setOpenActionMenuId(null);
                        setDeleteTarget(item);
                      }}
                      className="flex min-h-[40px] w-full items-center gap-2 rounded-lg px-2.5 text-left text-xs font-semibold text-rose-600 transition hover:bg-rose-50 whitespace-nowrap sm:min-h-[34px] dark:text-rose-300 dark:hover:bg-rose-950/50"
                    >
                      <Trash2 className="h-3.5 w-3.5 shrink-0" />
                      Hapus Kartu
                    </button>
                  </div>
                )}
              </div>
            </div>
          );
        })}
      </div>
    );
  };

  const renderSmall16x9Grid = (
    items: KinerjaSharepointLink[],
    emptyConfig: {
      title: string;
      description: string;
      buttonLabel: string;
      bagian?: KinerjaDokumenBagian;
      presets: PresetTemplate[];
    },
  ) => {
    const groupIds = new Set(items.map((it) => it.id));

    if (items.length === 0) {
      return (
        <div className="rounded-xl border border-dashed border-[#D7E0EC] bg-[#F8FAFC] p-5 text-center dark:border-[#243B61] dark:bg-[#0A162B]">
          <p className="text-sm font-semibold text-slate-800 dark:text-slate-100">{emptyConfig.title}</p>
          <p className="mx-auto mt-1 max-w-lg text-xs leading-relaxed text-slate-500 dark:text-slate-300">
            {canManage
              ? emptyConfig.description
              : 'Daftar tautan OneDrive atau Google Drive pada bagian ini belum ditambahkan oleh Admin atau Pelaksana SDM dan Kinerja.'}
          </p>
          {canManage && (
            <div className="mt-4 flex flex-col items-center gap-3">
              <button
                type="button"
                onClick={() =>
                  openCreateModal({
                    submenu: mode,
                    bagian: emptyConfig.bagian,
                  })
                }
                className="inline-flex min-h-[42px] items-center gap-1.5 rounded-lg bg-pintu-primary px-4 text-xs font-semibold text-pintu-on-primary shadow-xs transition hover:bg-pintu-secondary whitespace-nowrap"
              >
                <Plus className="h-4 w-4 text-pintu-accent" />
                {emptyConfig.buttonLabel}
              </button>
              {emptyConfig.presets.length > 0 && (
                <div className="flex flex-wrap justify-center gap-1.5">
                  {emptyConfig.presets.map((preset) => (
                    <button
                      key={preset.label}
                      type="button"
                      onClick={() => openCreateModal({ preset })}
                      className="min-h-[36px] rounded-lg border border-[#E5EAF1] bg-white px-3 text-[11px] font-semibold text-slate-700 transition hover:border-pintu-primary hover:text-pintu-ink dark:border-[#243B61] dark:bg-[#0F1F38] dark:text-slate-200 dark:hover:border-pintu-accent"
                    >
                      + {preset.label}
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      );
    }

    return (
      <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 sm:gap-4 xl:grid-cols-3">
        {items.map((item, idx) => {
          const Icon = resolvePortalAppIcon(item.ikon, item.kategori);
          const theme = resolvePortalAppTheme(item.warna, item.kategori);
          const storageInfo = getStorageProviderInfo(item.url);
          const isInactive = item.aktif === false;
          const isPinned = quickPrefs.pinnedIds.includes(item.id);
          const isDragging = draggingId === item.id;
          const isDragTarget =
            dragOverId === item.id && draggingId && draggingId !== item.id && groupIds.has(draggingId);

          return (
            <div
              key={item.id}
              draggable={canReorder}
              onDragStart={(e) => {
                if (!canReorder) return;
                setDraggingId(item.id);
                e.dataTransfer.effectAllowed = 'move';
                e.dataTransfer.setData('text/plain', item.id);
              }}
              onDragOver={(e) => {
                if (!canReorder || !draggingId || !groupIds.has(draggingId)) return;
                e.preventDefault();
                e.dataTransfer.dropEffect = 'move';
                if (dragOverId !== item.id) setDragOverId(item.id);
              }}
              onDragLeave={() => {
                if (dragOverId === item.id) setDragOverId(null);
              }}
              onDrop={(e) => {
                if (!canReorder) return;
                e.preventDefault();
                void handleDropReorder(item.id, groupIds);
              }}
              onDragEnd={() => {
                setDraggingId(null);
                setDragOverId(null);
              }}
              className={`group relative flex min-h-[156px] w-full flex-col justify-between overflow-hidden rounded-xl border p-3.5 transition duration-150 active:scale-[0.99] sm:aspect-video sm:min-h-0 sm:p-4 motion-safe:hover:-translate-y-0.5 ${
                isDragging
                  ? 'border-pintu-primary opacity-45 dark:border-pintu-accent'
                  : isDragTarget
                    ? 'border-dashed border-pintu-primary bg-[#F4F8FC] dark:border-pintu-accent dark:bg-[#152A4A]'
                    : theme.cardClass
              } ${isInactive ? 'opacity-65' : ''}`}
            >
              <a
                href={item.url}
                target="_blank"
                rel="noopener noreferrer"
                draggable={false}
                onClick={() => recordRecentAccess(item.id)}
                title={item.deskripsi ? `${item.nama} — ${item.deskripsi}` : item.nama}
                className="flex min-h-0 flex-1 flex-col justify-between gap-2"
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex min-w-0 items-center gap-2.5">
                    {canReorder && (
                      <span
                        title="Seret kartu untuk mengubah urutan"
                        className="hidden shrink-0 cursor-grab text-slate-400/80 transition group-hover:text-slate-600 active:cursor-grabbing sm:inline-flex dark:text-slate-400 dark:group-hover:text-slate-200"
                      >
                        <GripVertical className="h-3.5 w-3.5" />
                      </span>
                    )}
                    <div
                      className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg transition-transform duration-150 motion-safe:group-hover:scale-105 ${theme.iconBoxClass}`}
                    >
                      <Icon className="h-4.5 w-4.5" />
                    </div>
                    <p className={`truncate text-[11px] font-semibold ${theme.metaTextClass}`}>
                      {item.kategori} · {storageInfo.provider}
                      {isInactive ? ' · Nonaktif' : ''}
                    </p>
                  </div>

                  <div className="flex shrink-0 items-center gap-1">
                    <button
                      type="button"
                      onClick={(e) => togglePinItem(item.id, e)}
                      aria-label={isPinned ? `Hapus ${item.nama} dari favorit` : `Sematkan ${item.nama} ke favorit`}
                      title={isPinned ? 'Hapus dari favorit' : 'Simpan ke Akses Cepat'}
                      className="flex h-9 w-9 items-center justify-center rounded-lg text-slate-400 transition hover:bg-white/70 hover:text-amber-500 sm:h-7 sm:w-7 dark:hover:bg-white/10"
                    >
                      <Star className={`h-4 w-4 sm:h-3.5 sm:w-3.5 ${isPinned ? 'fill-amber-400 text-amber-500' : ''}`} />
                    </button>
                    <ExternalLink
                      className={`h-4 w-4 shrink-0 transition-transform duration-150 group-hover:translate-x-0.5 group-hover:-translate-y-0.5 ${theme.externalIconClass}`}
                    />
                  </div>
                </div>

                <div className="min-w-0">
                  <p
                    className={`line-clamp-2 text-sm font-bold leading-snug text-slate-900 transition-colors dark:text-slate-100 ${theme.titleHoverClass}`}
                  >
                    {item.nama}
                  </p>
                  {item.deskripsi && (
                    <p className="mt-1 line-clamp-1 text-[11px] leading-snug text-slate-600 dark:text-slate-300">
                      {item.deskripsi}
                    </p>
                  )}
                </div>
              </a>

              {canManage ? (
                <div className="mt-2 flex shrink-0 items-center justify-between gap-1 border-t border-slate-200/70 pt-1.5 text-[11px] dark:border-white/10">
                  <div className="flex items-center gap-0.5">
                    <button
                      type="button"
                      disabled={isSaving || idx <= 0}
                      onClick={() => void handleMoveInGroup(item.id, 'prev', items)}
                      title="Geser lebih awal"
                      aria-label={`Geser ${item.nama} ke kiri`}
                      className="flex h-9 w-9 items-center justify-center rounded-md text-slate-600 transition hover:bg-white/80 disabled:opacity-35 sm:h-7 sm:w-7 dark:text-slate-300 dark:hover:bg-white/10"
                    >
                      <ChevronLeft className="h-4 w-4 sm:h-3.5 sm:w-3.5" />
                    </button>
                    <button
                      type="button"
                      disabled={isSaving || idx >= items.length - 1}
                      onClick={() => void handleMoveInGroup(item.id, 'next', items)}
                      title="Geser lebih akhir"
                      aria-label={`Geser ${item.nama} ke kanan`}
                      className="flex h-9 w-9 items-center justify-center rounded-md text-slate-600 transition hover:bg-white/80 disabled:opacity-35 sm:h-7 sm:w-7 dark:text-slate-300 dark:hover:bg-white/10"
                    >
                      <ChevronRight className="h-4 w-4 sm:h-3.5 sm:w-3.5" />
                    </button>
                    <button
                      type="button"
                      disabled={isSaving}
                      onClick={() => void handleToggleAktif(item)}
                      title={isInactive ? 'Aktifkan kartu' : 'Sembunyikan kartu'}
                      aria-label={isInactive ? `Aktifkan ${item.nama}` : `Sembunyikan ${item.nama}`}
                      className="flex h-9 w-9 items-center justify-center rounded-md text-slate-600 transition hover:bg-white/80 disabled:opacity-40 sm:h-7 sm:w-7 dark:text-slate-300 dark:hover:bg-white/10"
                    >
                      {isInactive ? (
                        <Eye className="h-4 w-4 sm:h-3.5 sm:w-3.5" />
                      ) : (
                        <EyeOff className="h-4 w-4 sm:h-3.5 sm:w-3.5" />
                      )}
                    </button>
                  </div>

                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      disabled={isSaving}
                      onClick={() => openEditModal(item)}
                      className="inline-flex h-9 items-center gap-1 rounded-md px-2.5 font-semibold text-pintu-ink transition hover:bg-white/80 disabled:opacity-40 whitespace-nowrap sm:h-7 sm:px-2 dark:text-pintu-accent-dark dark:hover:bg-white/10"
                    >
                      <Pencil className="h-3.5 w-3.5 sm:h-3 sm:w-3" />
                      Ubah
                    </button>
                    <button
                      type="button"
                      disabled={isSaving}
                      onClick={() => setDeleteTarget(item)}
                      title="Hapus kartu"
                      aria-label={`Hapus ${item.nama}`}
                      className="inline-flex h-9 w-9 items-center justify-center rounded-md font-semibold text-rose-600 transition hover:bg-rose-50 disabled:opacity-40 sm:h-7 sm:w-auto sm:px-2 dark:text-rose-300 dark:hover:bg-rose-950/50"
                    >
                      <Trash2 className="h-3.5 w-3.5 sm:h-3 sm:w-3" />
                    </button>
                  </div>
                </div>
              ) : (
                <a
                  href={item.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={() => recordRecentAccess(item.id)}
                  className="mt-2 flex min-h-[34px] shrink-0 items-center justify-between gap-2 border-t border-slate-200/60 pt-1.5 text-[11px] font-medium text-slate-500 transition group-hover:text-slate-800 dark:border-white/10 dark:text-slate-400 dark:group-hover:text-slate-200"
                >
                  <span className="truncate">{storageInfo.host}</span>
                  <span className="inline-flex shrink-0 items-center gap-1 font-semibold whitespace-nowrap">
                    Buka Tautan
                    <ArrowUpRight className="h-3.5 w-3.5" />
                  </span>
                </a>
              )}
            </div>
          );
        })}
      </div>
    );
  };

  const ActiveSubmenuIcon = activeMeta.icon;
  const presetsForCurrentSubmenu = PRESET_TEMPLATES.filter((p) => p.submenu === mode);

  if (isLoading && allLinks.length === 0) {
    return <MenuLoadingFallback />;
  }

  return (
    <div className="space-y-4 sm:space-y-5">
      {/* Header Page */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0">
          <p className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
            Manajemen Kinerja · {activeMeta.label}
          </p>
          <h1 className="mt-0.5 flex items-center gap-2 font-display text-lg font-bold text-slate-900 sm:text-xl dark:text-white">
            <ActiveSubmenuIcon className="h-5 w-5 shrink-0 text-pintu-ink dark:text-pintu-accent-dark" />
            {activeMeta.title}
          </h1>
          <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">{activeMeta.subtitle}</p>
        </div>

        {canManage && (
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {inactiveCount > 0 && (
              <button
                type="button"
                onClick={() => setShowInactive((v) => !v)}
                className="inline-flex min-h-[42px] items-center gap-1.5 rounded-lg border border-[#E5EAF1] bg-white px-3 text-xs font-semibold text-slate-700 transition hover:bg-slate-50 whitespace-nowrap sm:min-h-[40px] dark:border-[#243B61] dark:bg-[#0F1F38] dark:text-slate-200 dark:hover:bg-[#152A4A]"
              >
                {showInactive ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                {showInactive ? 'Sembunyikan Nonaktif' : `Nonaktif (${inactiveCount})`}
              </button>
            )}
            <button
              type="button"
              onClick={() => openCreateModal({ submenu: mode })}
              className="inline-flex min-h-[42px] flex-1 items-center justify-center gap-1.5 rounded-lg bg-pintu-primary px-4 text-xs font-semibold text-pintu-on-primary shadow-xs transition hover:bg-pintu-secondary active:scale-[0.98] whitespace-nowrap sm:min-h-[40px] sm:flex-none"
            >
              {mode === 'laporan' ? (
                <Upload className="h-4 w-4 text-pintu-accent" />
              ) : (
                <Plus className="h-4 w-4 text-pintu-accent" />
              )}
              {mode === 'laporan' ? 'Unggah Laporan PDF' : 'Tambah Tautan'}
            </button>
          </div>
        )}
      </div>

      {/* Insight Overview Strip (4 Kartu Ringkas & Interaktif untuk PWA) */}
      <div className="grid grid-cols-2 gap-2.5 lg:grid-cols-4 lg:gap-3">
        <button
          type="button"
          onClick={() => handleSwitchSubmenu(SUBMENU_CONFIGS[0])}
          className={`flex flex-col justify-between rounded-xl border p-3.5 text-left transition active:scale-[0.99] ${
            mode === 'dokumen-kinerja'
              ? 'border-pintu-primary/50 bg-[#F4F8FC] dark:border-pintu-accent/60 dark:bg-[#13294B]'
              : 'border-[#E5EAF1] bg-white hover:border-slate-300 dark:border-[#243B61] dark:bg-[#0F1F38] dark:hover:border-[#36568A]'
          }`}
        >
          <div className="flex items-center justify-between gap-2">
            <span className="truncate text-[11px] font-semibold text-slate-600 dark:text-slate-300">
              Dokumen Kinerja
            </span>
            <FolderOpen className="h-4 w-4 shrink-0 text-sky-600 dark:text-sky-400" />
          </div>
          <div className="mt-2">
            <p className="font-mono-tabular text-xl font-bold text-slate-900 dark:text-white">
              {insights.counts['dokumen-kinerja']}
              <span className="ml-1 text-xs font-medium text-slate-500 dark:text-slate-400">tautan</span>
            </p>
            <p className="mt-0.5 truncate text-[11px] text-slate-500 dark:text-slate-400">
              {insights.docOrg} Org · {insights.docPegawai} Pegawai ({insights.filledPegawaiSubkatCount}/6 kat.)
            </p>
          </div>
        </button>

        <button
          type="button"
          onClick={() => handleSwitchSubmenu(SUBMENU_CONFIGS[1])}
          className={`flex flex-col justify-between rounded-xl border p-3.5 text-left transition active:scale-[0.99] ${
            mode === 'laporan'
              ? 'border-pintu-primary/50 bg-[#F4F8FC] dark:border-pintu-accent/60 dark:bg-[#13294B]'
              : 'border-[#E5EAF1] bg-white hover:border-slate-300 dark:border-[#243B61] dark:bg-[#0F1F38] dark:hover:border-[#36568A]'
          }`}
        >
          <div className="flex items-center justify-between gap-2">
            <span className="truncate text-[11px] font-semibold text-slate-600 dark:text-slate-300">
              Laporan PDF
            </span>
            <FileText className="h-4 w-4 shrink-0 text-indigo-600 dark:text-indigo-400" />
          </div>
          <div className="mt-2">
            <p className="font-mono-tabular text-xl font-bold text-slate-900 dark:text-white">
              {insights.counts.laporan}
              <span className="ml-1 text-xs font-medium text-slate-500 dark:text-slate-400">dokumen</span>
            </p>
            <p className="mt-0.5 truncate text-[11px] text-slate-500 dark:text-slate-400">
              {insights.latestReportPeriode
                ? `Terbaru: ${insights.latestReportPeriode}`
                : 'Baca langsung & unduh PDF'}
            </p>
          </div>
        </button>

        <button
          type="button"
          onClick={() =>
            handleSwitchSubmenu(
              mode === 'mtl-dams' ? SUBMENU_CONFIGS[3] : SUBMENU_CONFIGS[2],
            )
          }
          className={`flex flex-col justify-between rounded-xl border p-3.5 text-left transition active:scale-[0.99] ${
            mode === 'mtl-dams' || mode === 'mtl-dkro'
              ? 'border-pintu-primary/50 bg-[#F4F8FC] dark:border-pintu-accent/60 dark:bg-[#13294B]'
              : 'border-[#E5EAF1] bg-white hover:border-slate-300 dark:border-[#243B61] dark:bg-[#0F1F38] dark:hover:border-[#36568A]'
          }`}
        >
          <div className="flex items-center justify-between gap-2">
            <span className="truncate text-[11px] font-semibold text-slate-600 dark:text-slate-300">
              Monitoring MTL
            </span>
            <ListChecks className="h-4 w-4 shrink-0 text-teal-600 dark:text-teal-400" />
          </div>
          <div className="mt-2">
            <p className="font-mono-tabular text-xl font-bold text-slate-900 dark:text-white">
              {insights.counts['mtl-dams'] + insights.counts['mtl-dkro']}
              <span className="ml-1 text-xs font-medium text-slate-500 dark:text-slate-400">panel</span>
            </p>
            <p className="mt-0.5 truncate text-[11px] text-slate-500 dark:text-slate-400">
              {insights.counts['mtl-dams']} DAMS · {insights.counts['mtl-dkro']} DKRO
            </p>
          </div>
        </button>

        <button
          type="button"
          onClick={() => handleSwitchSubmenu(SUBMENU_CONFIGS[4])}
          className={`flex flex-col justify-between rounded-xl border p-3.5 text-left transition active:scale-[0.99] ${
            mode === 'prestasi-unit'
              ? 'border-pintu-primary/50 bg-[#F4F8FC] dark:border-pintu-accent/60 dark:bg-[#13294B]'
              : 'border-[#E5EAF1] bg-white hover:border-slate-300 dark:border-[#243B61] dark:bg-[#0F1F38] dark:hover:border-[#36568A]'
          }`}
        >
          <div className="flex items-center justify-between gap-2">
            <span className="truncate text-[11px] font-semibold text-slate-600 dark:text-slate-300">
              Prestasi &amp; Cloud
            </span>
            <Award className="h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />
          </div>
          <div className="mt-2">
            <p className="font-mono-tabular text-xl font-bold text-slate-900 dark:text-white">
              {insights.counts['prestasi-unit']}
              <span className="ml-1 text-xs font-medium text-slate-500 dark:text-slate-400">arsip</span>
            </p>
            <p className="mt-0.5 truncate text-[11px] text-slate-500 dark:text-slate-400">
              {insights.totalActive === 0
                ? 'Belum ada repositori aktif'
                : `${insights.oneDriveCount} OneDrive · ${insights.gDriveCount} GDrive`}
            </p>
          </div>
        </button>
      </div>

      {/* Submenu Switcher Rail (Single-row horizontal snap scroll di PWA, wrap di layar besar) */}
      <div
        role="tablist"
        aria-label="Submenu Manajemen Kinerja"
        className="flex snap-x snap-mandatory items-center gap-1.5 overflow-x-auto rounded-xl border border-[#E5EAF1] bg-white p-1.5 sm:flex-wrap dark:border-[#243B61] dark:bg-[#0F1F38]"
      >
        {SUBMENU_CONFIGS.map((sub) => {
          const SubIcon = sub.icon;
          const isActive = sub.key === mode;
          const count = insights.counts[sub.key];
          return (
            <button
              key={sub.key}
              type="button"
              role="tab"
              aria-selected={isActive}
              onClick={() => handleSwitchSubmenu(sub)}
              className={`inline-flex min-h-[40px] shrink-0 snap-start items-center gap-2 rounded-lg px-3.5 text-xs font-semibold transition whitespace-nowrap ${
                isActive
                  ? 'bg-pintu-primary text-pintu-on-primary shadow-xs dark:bg-pintu-accent dark:text-pintu-on-accent'
                  : 'text-slate-600 hover:bg-[#F3F5F9] hover:text-slate-900 dark:text-slate-300 dark:hover:bg-[#152A4A] dark:hover:text-white'
              }`}
            >
              <SubIcon className="h-3.5 w-3.5 shrink-0" />
              <span className="sm:hidden">{sub.shortLabel}</span>
              <span className="hidden sm:inline">{sub.label}</span>
              {count > 0 && (
                <span
                  className={`font-mono-tabular text-[11px] ${
                    isActive ? 'opacity-85' : 'text-slate-600 dark:text-slate-300'
                  }`}
                >
                  ({count})
                </span>
              )}
            </button>
          );
        })}
      </div>

      {/* Pencarian Terpadu Lintas Submenu + Filter Kategori */}
      <div className="space-y-2.5 rounded-xl border border-[#E5EAF1] bg-white p-3.5 sm:p-4 dark:border-[#243B61] dark:bg-[#0F1F38]">
        <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={searchText}
              onChange={(e) => setSearchText(e.target.value)}
              placeholder="Cari dokumen kinerja, SKP, LAKIN PDF, MTL, atau tautan OneDrive/GDrive..."
              aria-label="Cari di seluruh menu Manajemen Kinerja"
              className="min-h-[44px] w-full rounded-lg border border-[#E5EAF1] bg-[#F8FAFC] py-2 pr-9 pl-9 text-xs text-slate-900 outline-none focus:border-pintu-primary sm:min-h-[40px] dark:border-[#243B61] dark:bg-[#0A162B] dark:text-slate-100 dark:focus:border-pintu-accent"
            />
            {searchText && (
              <button
                type="button"
                onClick={() => setSearchText('')}
                aria-label="Bersihkan pencarian"
                className="absolute top-1/2 right-2 flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-md text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
              >
                <X className="h-4 w-4" />
              </button>
            )}
          </div>

          {availableCategories.length > 1 && (
            <div className="flex snap-x items-center gap-1.5 overflow-x-auto pb-0.5 sm:max-w-md sm:pb-0">
              <button
                type="button"
                onClick={() => setSelectedKategori('Semua')}
                className={`min-h-[38px] shrink-0 snap-start rounded-lg px-3 text-xs font-semibold transition whitespace-nowrap ${
                  effectiveSelectedKategori === 'Semua'
                    ? 'bg-pintu-primary text-pintu-on-primary dark:bg-pintu-accent dark:text-pintu-on-accent'
                    : 'bg-[#F3F5F9] text-slate-700 hover:bg-slate-200/70 dark:bg-[#0A162B] dark:text-slate-300 dark:hover:bg-[#152A4A]'
                }`}
              >
                Semua ({baseVisibleLinks.length})
              </button>
              {availableCategories.map((kat) => (
                <button
                  key={kat}
                  type="button"
                  onClick={() => setSelectedKategori(kat)}
                  className={`min-h-[38px] shrink-0 snap-start rounded-lg px-3 text-xs font-semibold transition whitespace-nowrap ${
                    effectiveSelectedKategori === kat
                      ? 'bg-pintu-primary text-pintu-on-primary dark:bg-pintu-accent dark:text-pintu-on-accent'
                      : 'bg-[#F3F5F9] text-slate-700 hover:bg-slate-200/70 dark:bg-[#0A162B] dark:text-slate-300 dark:hover:bg-[#152A4A]'
                  }`}
                >
                  {kat}
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Hasil Lintas Submenu saat user mencari kata kunci */}
        {crossSubmenuMatches.length > 0 && (
          <div className="border-t border-[#E5EAF1] pt-2.5 dark:border-[#243B61]">
            <p className="mb-2 text-[11px] font-semibold text-slate-600 dark:text-slate-300">
              Ditemukan juga di submenu lain ({crossSubmenuMatches.length})
            </p>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
              {crossSubmenuMatches.map((match) => {
                const subMeta = SUBMENU_CONFIGS.find((s) => s.key === resolveLinkSubmenu(match)) || SUBMENU_CONFIGS[0];
                const isPdfReport = subMeta.key === 'laporan';
                const provider = getStorageProviderInfo(match.url).provider;
                return isPdfReport ? (
                  <button
                    key={match.id}
                    type="button"
                    onClick={() => openPdfReport(match)}
                    className="flex min-h-[46px] items-center justify-between gap-2 rounded-lg border border-[#E5EAF1] bg-[#F8FAFC] px-3 py-2 text-left transition hover:border-pintu-primary dark:border-[#243B61] dark:bg-[#0A162B] dark:hover:border-pintu-accent"
                  >
                    <div className="min-w-0">
                      <p className="truncate text-xs font-semibold text-slate-900 dark:text-white">{match.nama}</p>
                      <p className="truncate text-[11px] text-slate-500 dark:text-slate-400">
                        {subMeta.label} · PDF Viewer
                      </p>
                    </div>
                    <span className="inline-flex shrink-0 items-center gap-1 text-[11px] font-semibold text-pintu-ink dark:text-pintu-accent">
                      <Eye className="h-3.5 w-3.5" />
                      Baca
                    </span>
                  </button>
                ) : (
                  <a
                    key={match.id}
                    href={match.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    onClick={() => recordRecentAccess(match.id)}
                    className="flex min-h-[46px] items-center justify-between gap-2 rounded-lg border border-[#E5EAF1] bg-[#F8FAFC] px-3 py-2 text-left transition hover:border-pintu-primary dark:border-[#243B61] dark:bg-[#0A162B] dark:hover:border-pintu-accent"
                  >
                    <div className="min-w-0">
                      <p className="truncate text-xs font-semibold text-slate-900 dark:text-white">{match.nama}</p>
                      <p className="truncate text-[11px] text-slate-500 dark:text-slate-400">
                        {subMeta.label} · {provider}
                      </p>
                    </div>
                    <ArrowUpRight className="h-4 w-4 shrink-0 text-pintu-ink dark:text-pintu-accent" />
                  </a>
                );
              })}
            </div>
          </div>
        )}
      </div>

      {/* Akses Cepat Saya (Favorit & Baru Dibuka untuk 1-tap PWA Resume) */}
      {quickAccessItems.length > 0 && !searchText.trim() && (
        <section className="space-y-2">
          <div className="flex items-center justify-between gap-2">
            <h2 className="flex items-center gap-1.5 text-xs font-bold text-slate-700 dark:text-slate-200">
              <Clock className="h-3.5 w-3.5 text-pintu-ink dark:text-pintu-accent" />
              Akses Cepat Anda (Favorit &amp; Baru Dibuka)
            </h2>
            <span className="text-[11px] text-slate-500 dark:text-slate-400">
              Geser untuk lihat semua
            </span>
          </div>
          <div className="-mx-1 flex snap-x snap-mandatory gap-2.5 overflow-x-auto px-1 pb-1">
            {quickAccessItems.map(({ item, isPinned }) => {
              const subMeta = SUBMENU_CONFIGS.find((s) => s.key === resolveLinkSubmenu(item)) || SUBMENU_CONFIGS[0];
              const isReport = subMeta.key === 'laporan';
              const provider = getStorageProviderInfo(item.url).provider;

              if (isReport) {
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => openPdfReport(item)}
                    className="flex min-h-[56px] w-60 shrink-0 snap-start items-center justify-between gap-2.5 rounded-xl border border-[#E5EAF1] bg-white px-3.5 py-2.5 text-left transition hover:border-pintu-primary active:scale-[0.99] dark:border-[#243B61] dark:bg-[#0F1F38] dark:hover:border-pintu-accent"
                  >
                    <div className="min-w-0">
                      <p className="flex items-center gap-1 truncate text-[11px] text-slate-500 dark:text-slate-400">
                        {isPinned && <Star className="h-3 w-3 shrink-0 fill-amber-400 text-amber-500" />}
                        <span className="truncate">{subMeta.shortLabel} · PDF</span>
                      </p>
                      <p className="truncate text-xs font-bold text-slate-900 dark:text-white">{item.nama}</p>
                    </div>
                    <Eye className="h-4 w-4 shrink-0 text-pintu-ink dark:text-pintu-accent" />
                  </button>
                );
              }

              return (
                <a
                  key={item.id}
                  href={item.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={() => recordRecentAccess(item.id)}
                  className="flex min-h-[56px] w-60 shrink-0 snap-start items-center justify-between gap-2.5 rounded-xl border border-[#E5EAF1] bg-white px-3.5 py-2.5 text-left transition hover:border-pintu-primary active:scale-[0.99] dark:border-[#243B61] dark:bg-[#0F1F38] dark:hover:border-pintu-accent"
                >
                  <div className="min-w-0">
                    <p className="flex items-center gap-1 truncate text-[11px] text-slate-500 dark:text-slate-400">
                      {isPinned && <Star className="h-3 w-3 shrink-0 fill-amber-400 text-amber-500" />}
                      <span className="truncate">{subMeta.shortLabel} · {provider}</span>
                    </p>
                    <p className="truncate text-xs font-bold text-slate-900 dark:text-white">{item.nama}</p>
                  </div>
                  <ExternalLink className="h-4 w-4 shrink-0 text-pintu-ink dark:text-pintu-accent" />
                </a>
              );
            })}
          </div>
        </section>
      )}

      {/* KONTEN UTAMA BERDASARKAN SUBMENU */}
      {mode === 'dokumen-kinerja' ? (
        <div className="space-y-6">
          {/* Card Besar 1: Dokumen Kinerja Organisasi */}
          <section className="rounded-2xl border border-[#E5EAF1] bg-white p-4 transition-colors duration-200 sm:p-6 dark:border-[#243B61] dark:bg-[#0F1F38]">
            <div className="mb-4 flex flex-col gap-3 border-b border-[#E5EAF1] pb-4 sm:flex-row sm:items-center sm:justify-between dark:border-[#243B61]">
              <div className="flex min-w-0 items-start gap-3">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-sky-600/10 text-sky-700 dark:bg-sky-500/20 dark:text-sky-300">
                  <Building2 className="h-5 w-5" />
                </div>
                <div className="min-w-0">
                  <div className="flex flex-wrap items-baseline gap-x-2">
                    <h2 className="font-display text-base font-bold text-slate-900 sm:text-lg dark:text-white">
                      Dokumen Kinerja Organisasi
                    </h2>
                    <span className="font-mono-tabular text-xs font-medium text-slate-500 dark:text-slate-400">
                      · {organisasiLinks.length} tautan
                    </span>
                  </div>
                  <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                    Perjanjian Kinerja, Eviden IKU Organisasi, Renstra, Kontrak Kinerja, dan dokumen kinerja tingkat kantor
                  </p>
                </div>
              </div>

              {canManage && (
                <button
                  type="button"
                  onClick={() =>
                    openCreateModal({ submenu: 'dokumen-kinerja', bagian: 'organisasi' })
                  }
                  className="inline-flex min-h-[40px] shrink-0 items-center justify-center gap-1.5 rounded-lg border border-[#E5EAF1] bg-[#F8FAFC] px-3.5 text-xs font-semibold text-pintu-ink transition hover:border-pintu-primary hover:bg-white whitespace-nowrap dark:border-[#243B61] dark:bg-[#0A162B] dark:text-pintu-accent-dark dark:hover:border-pintu-accent"
                >
                  <Plus className="h-3.5 w-3.5" />
                  Tambah Tautan Organisasi
                </button>
              )}
            </div>

            {renderDokumenKinerjaGrid(pagedOrganisasiLinks.rows, {
              title: searchText || effectiveSelectedKategori !== 'Semua'
                ? 'Tidak ada tautan Dokumen Kinerja Organisasi yang cocok'
                : 'Belum Ada Kartu Tautan Dokumen Kinerja Organisasi',
              description:
                'Tambahkan kartu tautan berisi link OneDrive atau Google Drive untuk dokumen kinerja tingkat organisasi.',
              buttonLabel: 'Tambah Kartu Organisasi',
              bagian: 'organisasi',
              presets: PRESET_TEMPLATES.filter(
                (p) => p.submenu === 'dokumen-kinerja' && p.bagian === 'organisasi',
              ),
            })}
            {organisasiLinks.length > 10 && (
              <div className="mt-4">
                <PaginationControls
                  page={pagedOrganisasiLinks.safePage}
                  totalPages={pagedOrganisasiLinks.totalPages}
                  totalItems={organisasiLinks.length}
                  onPageChange={setOrgPage}
                />
              </div>
            )}
          </section>

          {/* Card Besar 2: Dokumen Kinerja Pegawai (6 Card Subkategori + Filter Fokus Cepat PWA) */}
          <section className="rounded-2xl border border-[#E5EAF1] bg-white p-4 transition-colors duration-200 sm:p-6 dark:border-[#243B61] dark:bg-[#0F1F38]">
            <div className="mb-4 flex flex-col gap-3 border-b border-[#E5EAF1] pb-4 sm:flex-row sm:items-center sm:justify-between dark:border-[#243B61]">
              <div className="flex min-w-0 items-start gap-3">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-emerald-600/10 text-emerald-700 dark:bg-emerald-500/20 dark:text-emerald-300">
                  <Users className="h-5 w-5" />
                </div>
                <div className="min-w-0">
                  <div className="flex flex-wrap items-baseline gap-x-2">
                    <h2 className="font-display text-base font-bold text-slate-900 sm:text-lg dark:text-white">
                      Dokumen Kinerja Pegawai
                    </h2>
                    <span className="font-mono-tabular text-xs font-medium text-slate-500 dark:text-slate-400">
                      · {insights.filledPegawaiSubkatCount}/6 subkategori terisi · {pegawaiLinks.length} tautan
                    </span>
                  </div>
                  <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                    Pilih subkategori dokumen kinerja individu untuk mengakses kartu tautan menuju OneDrive / Google Drive
                  </p>
                </div>
              </div>

              {canManage && (
                <button
                  type="button"
                  onClick={() =>
                    openCreateModal({ submenu: 'dokumen-kinerja', bagian: 'pegawai' })
                  }
                  className="inline-flex min-h-[40px] shrink-0 items-center justify-center gap-1.5 rounded-lg border border-[#E5EAF1] bg-[#F8FAFC] px-3.5 text-xs font-semibold text-pintu-ink transition hover:border-pintu-primary hover:bg-white whitespace-nowrap dark:border-[#243B61] dark:bg-[#0A162B] dark:text-pintu-accent-dark dark:hover:border-pintu-accent"
                >
                  <Plus className="h-3.5 w-3.5" />
                  Tambah Tautan Pegawai
                </button>
              )}
            </div>

            {/* Segmented Quick-Focus Strip untuk 6 Subkategori Pegawai (Thumb-friendly di PWA) */}
            <div className="mb-4 flex snap-x snap-mandatory items-center gap-1.5 overflow-x-auto pb-1">
              <button
                type="button"
                onClick={() => setSelectedPegawaiSubkat('Semua')}
                className={`min-h-[38px] shrink-0 snap-start rounded-lg px-3 text-xs font-semibold transition whitespace-nowrap ${
                  selectedPegawaiSubkat === 'Semua'
                    ? 'bg-pintu-primary text-pintu-on-primary dark:bg-pintu-accent dark:text-pintu-on-accent'
                    : 'bg-[#F3F5F9] text-slate-700 hover:bg-slate-200/70 dark:bg-[#0A162B] dark:text-slate-300 dark:hover:bg-[#152A4A]'
                }`}
              >
                Semua Subkategori (6)
              </button>
              {PEGAWAI_SUBKATEGORI_CONFIGS.map((subkat) => {
                const count = pegawaiLinksBySubkategori.get(subkat.key)?.length || 0;
                const active = selectedPegawaiSubkat === subkat.key;
                return (
                  <button
                    key={subkat.key}
                    type="button"
                    onClick={() => setSelectedPegawaiSubkat(subkat.key)}
                    className={`min-h-[38px] shrink-0 snap-start rounded-lg px-3 text-xs font-semibold transition whitespace-nowrap ${
                      active
                        ? 'bg-pintu-primary text-pintu-on-primary dark:bg-pintu-accent dark:text-pintu-on-accent'
                        : 'bg-[#F3F5F9] text-slate-700 hover:bg-slate-200/70 dark:bg-[#0A162B] dark:text-slate-300 dark:hover:bg-[#152A4A]'
                    }`}
                  >
                    <span className="sm:hidden">{subkat.shortLabel}</span>
                    <span className="hidden sm:inline">{subkat.key}</span>
                    <span className={`font-mono-tabular ml-1 ${active ? 'opacity-85' : 'text-slate-600 dark:text-slate-300'}`}>
                      ({count})
                    </span>
                  </button>
                );
              })}
            </div>

            {(() => {
              const hasActiveFilter = Boolean(searchText.trim() || effectiveSelectedKategori !== 'Semua');
              const baseSubkats =
                selectedPegawaiSubkat === 'Semua'
                  ? PEGAWAI_SUBKATEGORI_CONFIGS
                  : PEGAWAI_SUBKATEGORI_CONFIGS.filter((cfg) => cfg.key === selectedPegawaiSubkat);

              const subkatsToShow = hasActiveFilter
                ? baseSubkats.filter((cfg) => (pegawaiLinksBySubkategori.get(cfg.key)?.length || 0) > 0)
                : baseSubkats;

              if (subkatsToShow.length === 0) {
                return (
                  <div className="rounded-xl border border-dashed border-[#D7E0EC] bg-[#F8FAFC] p-5 text-center dark:border-[#243B61] dark:bg-[#0A162B]">
                    <p className="text-sm font-semibold text-slate-800 dark:text-slate-100">
                      Tidak ada tautan Dokumen Kinerja Pegawai yang cocok
                    </p>
                    <p className="mx-auto mt-1 max-w-lg text-xs leading-relaxed text-slate-500 dark:text-slate-300">
                      Ubah kata kunci pencarian atau pilih kategori lain untuk menampilkan subkategori dokumen kinerja pegawai.
                    </p>
                  </div>
                );
              }

              return (
                <div className="divide-y divide-[#E5EAF1] dark:divide-[#243B61]">
                  {subkatsToShow.map((subkat) => {
                    const SubkatIcon = subkat.icon;
                    const subkatItems = pegawaiLinksBySubkategori.get(subkat.key) || [];
                    const isCollapsed = Boolean(collapsedPegawaiSubkats[subkat.key]);

                    return (
                      <div key={subkat.key} className="py-4 first:pt-1 last:pb-0">
                        <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
                          <button
                            type="button"
                            onClick={() =>
                              setCollapsedPegawaiSubkats((prev) => ({
                                ...prev,
                                [subkat.key]: !prev[subkat.key],
                              }))
                            }
                            aria-expanded={!isCollapsed}
                            className="flex min-h-[44px] min-w-0 flex-1 items-start gap-3 text-left"
                          >
                            <div
                              className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg ${subkat.iconBoxClass}`}
                            >
                              <SubkatIcon className="h-4.5 w-4.5" />
                            </div>
                            <div className="min-w-0 flex-1">
                              <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                                <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                                  {subkat.key}
                                </h3>
                                <span className="font-mono-tabular text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                                  · {subkatItems.length} tautan
                                </span>
                              </div>
                              <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                                {subkat.description}
                              </p>
                            </div>
                          </button>

                          <div className="flex shrink-0 items-center gap-1.5 self-end sm:self-center">
                            {canManage && (
                              <button
                                type="button"
                                onClick={() =>
                                  openCreateModal({
                                    submenu: 'dokumen-kinerja',
                                    bagian: 'pegawai',
                                    subkategori: subkat.key,
                                  })
                                }
                                className="inline-flex min-h-[38px] items-center gap-1 rounded-lg border border-[#E5EAF1] bg-[#F8FAFC] px-3 text-[11px] font-semibold text-pintu-ink transition hover:border-pintu-primary hover:bg-white whitespace-nowrap sm:min-h-[32px] dark:border-[#243B61] dark:bg-[#0A162B] dark:text-pintu-accent-dark dark:hover:border-pintu-accent"
                              >
                                <Plus className="h-3.5 w-3.5" />
                                Tambah Tautan
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() =>
                                setCollapsedPegawaiSubkats((prev) => ({
                                  ...prev,
                                  [subkat.key]: !prev[subkat.key],
                                }))
                              }
                              aria-label={
                                isCollapsed ? `Tampilkan ${subkat.key}` : `Ciutkan ${subkat.key}`
                              }
                              title={isCollapsed ? 'Tampilkan kartu tautan' : 'Ciutkan'}
                              className="flex h-9 w-9 items-center justify-center rounded-lg border border-[#E5EAF1] bg-[#F8FAFC] text-slate-500 transition hover:text-slate-800 sm:h-8 sm:w-8 dark:border-[#243B61] dark:bg-[#0A162B] dark:text-slate-300 dark:hover:text-white"
                            >
                              {isCollapsed ? (
                                <ChevronDown className="h-4 w-4" />
                              ) : (
                                <ChevronUp className="h-4 w-4" />
                              )}
                            </button>
                          </div>
                        </div>

                        {!isCollapsed && (
                          <div className="mt-3">
                            {subkatItems.length === 0 ? (
                              <div className="flex flex-col items-start justify-between gap-2 rounded-xl border border-dashed border-[#D7E0EC] bg-[#F8FAFC] px-3.5 py-2.5 sm:flex-row sm:items-center dark:border-[#243B61] dark:bg-[#0A162B]">
                                <p className="text-xs text-slate-500 dark:text-slate-400">
                                  {canManage
                                    ? `Belum ada kartu tautan OneDrive / Google Drive untuk subkategori ${subkat.key}.`
                                    : `Tautan ${subkat.key} belum tersedia saat ini.`}
                                </p>
                                {canManage && (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      openCreateModal({
                                        submenu: 'dokumen-kinerja',
                                        bagian: 'pegawai',
                                        subkategori: subkat.key,
                                      })
                                    }
                                    className="inline-flex min-h-[36px] shrink-0 items-center gap-1 rounded-lg bg-pintu-primary px-3 text-[11px] font-semibold text-pintu-on-primary transition hover:bg-pintu-secondary whitespace-nowrap"
                                  >
                                    <Plus className="h-3.5 w-3.5 text-pintu-accent" />
                                    Tambah ke {subkat.shortLabel}
                                  </button>
                                )}
                              </div>
                            ) : (
                              renderDokumenKinerjaGrid(subkatItems, {
                                title: '',
                                description: '',
                                buttonLabel: 'Tambah Tautan',
                                bagian: 'pegawai',
                                presets: [],
                              })
                            )}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              );
            })()}
          </section>
        </div>
      ) : mode === 'laporan' ? (
        <section className="rounded-2xl border border-[#E5EAF1] bg-white p-3.5 transition-colors duration-200 sm:p-6 dark:border-[#243B61] dark:bg-[#0F1F38]">
          <div className="mb-4 flex flex-col gap-2 border-b border-[#E5EAF1] pb-3.5 sm:flex-row sm:items-center sm:justify-between sm:pb-4 dark:border-[#243B61]">
            <div className="flex min-w-0 items-start gap-3 sm:items-center">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-pintu-primary/10 text-pintu-ink dark:bg-pintu-accent/15 dark:text-pintu-accent-dark">
                <FileText className="h-5 w-5" />
              </div>
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-baseline justify-between gap-x-2 gap-y-0.5 sm:justify-start">
                  <h2 className="font-display text-base font-bold text-slate-900 sm:text-lg dark:text-white">
                    Galeri Laporan Kinerja
                  </h2>
                  <span className="font-mono-tabular text-xs font-semibold text-pintu-ink dark:text-pintu-accent-dark">
                    {filteredLinks.length} laporan PDF
                  </span>
                </div>
                <p className="mt-0.5 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
                  Ketuk sampul atau Baca PDF untuk pratinjau langsung, atau ikon unduh untuk menyimpan dokumen
                </p>
              </div>
            </div>

            {canManage && (
              <p className="shrink-0 text-[11px] font-medium text-slate-600 dark:text-slate-300">
                Pengelola: Admin &amp; Pelaksana SDM dan Kinerja
              </p>
            )}
          </div>

          {filteredLinks.length === 0 ? (
            <div className="rounded-xl border border-dashed border-[#D7E0EC] bg-[#F8FAFC] p-6 text-center dark:border-[#243B61] dark:bg-[#0A162B]">
              <p className="text-sm font-semibold text-slate-800 dark:text-slate-100">
                {searchText || effectiveSelectedKategori !== 'Semua'
                  ? 'Tidak ada laporan PDF yang sesuai pencarian'
                  : 'Belum Ada Laporan Kinerja (PDF) yang Diunggah'}
              </p>
              <p className="mx-auto mt-1 max-w-lg text-xs leading-relaxed text-slate-600 dark:text-slate-300">
                {canManage
                  ? 'Unggah dokumen laporan dengan memasukkan URL lokasi file PDF (Google Drive, OneDrive, SharePoint, atau URL PDF langsung) beserta thumbnail cover laporan.'
                  : 'Daftar laporan kinerja berformat PDF belum ditambahkan oleh Admin atau Pelaksana SDM dan Kinerja.'}
              </p>
              {canManage && (
                <div className="mt-4 flex flex-wrap justify-center gap-2">
                  <button
                    type="button"
                    onClick={() => openCreateModal({ submenu: 'laporan' })}
                    className="inline-flex min-h-[42px] items-center gap-1.5 rounded-lg bg-pintu-primary px-4 text-xs font-semibold text-pintu-on-primary shadow-xs transition hover:bg-pintu-secondary whitespace-nowrap"
                  >
                    <Upload className="h-4 w-4 text-pintu-accent" />
                    Unggah Laporan PDF Pertama
                  </button>
                </div>
              )}
            </div>
          ) : (
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-2 sm:gap-5 lg:grid-cols-3 xl:grid-cols-4">
              {pagedFilteredLinks.rows.map((item, idx) => {
                const globalIdx = (pagedFilteredLinks.safePage - 1) * 10 + idx;
                const parsedSource = parsePdfReportUrl(item.url);
                const isInactive = item.aktif === false;
                const isPinned = quickPrefs.pinnedIds.includes(item.id);
                const isMenuOpen = openActionMenuId === item.id;
                const groupIds = new Set(filteredLinks.map((it) => it.id));
                const isDragging = draggingId === item.id;
                const isDragTarget =
                  dragOverId === item.id && draggingId && draggingId !== item.id && groupIds.has(draggingId);

                return (
                  <article
                    key={item.id}
                    draggable={canReorder}
                    onDragStart={(e) => {
                      if (!canReorder) return;
                      setDraggingId(item.id);
                      e.dataTransfer.effectAllowed = 'move';
                      e.dataTransfer.setData('text/plain', item.id);
                    }}
                    onDragOver={(e) => {
                      if (!canReorder || !draggingId || !groupIds.has(draggingId)) return;
                      e.preventDefault();
                      e.dataTransfer.dropEffect = 'move';
                      if (dragOverId !== item.id) setDragOverId(item.id);
                    }}
                    onDragLeave={() => {
                      if (dragOverId === item.id) setDragOverId(null);
                    }}
                    onDrop={(e) => {
                      if (!canReorder) return;
                      e.preventDefault();
                      void handleDropReorder(item.id, groupIds);
                    }}
                    onDragEnd={() => {
                      setDraggingId(null);
                      setDragOverId(null);
                    }}
                    className={`group relative flex flex-col rounded-xl border bg-white transition duration-150 motion-safe:hover:-translate-y-0.5 dark:bg-[#0A162B] ${
                      isMenuOpen ? 'z-20' : ''
                    } ${
                      isDragging
                        ? 'border-pintu-primary opacity-45 dark:border-pintu-accent'
                        : isDragTarget
                          ? 'border-dashed border-pintu-primary dark:border-pintu-accent'
                          : 'border-[#E5EAF1] hover:border-pintu-primary/50 hover:shadow-md dark:border-[#243B61] dark:hover:border-pintu-accent/55'
                    } ${isInactive ? 'opacity-65' : ''}`}
                  >
                    {/* Sampul Laporan Rasio 4:5 (2 kolom di PWA, 3-4 kolom di Web) */}
                    <button
                      type="button"
                      onClick={() => openPdfReport(item)}
                      className="relative aspect-[4/5] w-full shrink-0 overflow-hidden rounded-t-[11px] border-b border-[#E5EAF1] text-left focus-visible:outline-2 focus-visible:outline-pintu-primary dark:border-[#243B61]"
                    >
                      <ReportCoverThumbnail item={item} token={token} />
                      <span className="pointer-events-none absolute inset-0 hidden items-center justify-center bg-slate-950/0 opacity-0 transition duration-200 sm:flex group-hover:bg-slate-950/35 group-hover:opacity-100">
                        <span className="inline-flex items-center gap-1.5 rounded-lg bg-white/95 px-3 py-1.5 text-xs font-bold text-slate-900 shadow-md">
                          <Eye className="h-3.5 w-3.5 text-pintu-primary" />
                          Buka PDF Viewer
                        </span>
                      </span>
                    </button>

                    {/* Info, Insight & Aksi Laporan */}
                    <div className="flex min-w-0 flex-1 flex-col justify-between p-2.5 sm:p-4">
                      <div>
                        <div className="flex items-start justify-between gap-1">
                          <div className="min-w-0">
                            <p className="truncate text-[10.5px] font-semibold text-pintu-ink sm:text-[11px] dark:text-pintu-accent-dark">
                              {item.periode || item.kategori}
                              {isInactive ? ' · Nonaktif' : ''}
                            </p>
                          </div>

                          <div
                            data-kinerja-action-menu
                            className="relative -mt-1 -mr-1 flex shrink-0 items-center"
                          >
                            <button
                              type="button"
                              onClick={(e) => togglePinItem(item.id, e)}
                              aria-label={isPinned ? `Hapus ${item.nama} dari favorit` : `Sematkan ${item.nama} ke favorit`}
                              title={isPinned ? 'Hapus dari favorit' : 'Simpan ke Akses Cepat'}
                              className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-500 transition hover:bg-slate-100 hover:text-amber-500 sm:h-7 sm:w-7 dark:text-slate-400 dark:hover:bg-[#152A4A]"
                            >
                              <Star className={`h-3.5 w-3.5 ${isPinned ? 'fill-amber-400 text-amber-500' : ''}`} />
                            </button>

                            {canManage && (
                              <button
                                type="button"
                                disabled={isSaving}
                                onClick={(e) => {
                                  e.preventDefault();
                                  e.stopPropagation();
                                  setOpenActionMenuId((prev) => (prev === item.id ? null : item.id));
                                }}
                                aria-label={`Kelola ${item.nama}`}
                                aria-haspopup="menu"
                                aria-expanded={isMenuOpen}
                                title="Kelola laporan"
                                className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-600 transition hover:bg-slate-100 hover:text-slate-900 disabled:opacity-40 sm:hidden dark:text-slate-300 dark:hover:bg-[#152A4A] dark:hover:text-white"
                              >
                                <MoreVertical className="h-4 w-4" />
                              </button>
                            )}

                            {canManage && isMenuOpen && (
                              <div
                                role="menu"
                                className="absolute top-9 right-0 z-30 w-44 rounded-xl border border-[#E5EAF1] bg-white p-1.5 shadow-xl sm:hidden dark:border-[#29436E] dark:bg-[#0F1F38]"
                              >
                                <button
                                  type="button"
                                  role="menuitem"
                                  disabled={isSaving}
                                  onClick={() => {
                                    setOpenActionMenuId(null);
                                    openEditModal(item);
                                  }}
                                  className="flex min-h-[40px] w-full items-center gap-2 rounded-lg px-2.5 text-left text-xs font-semibold text-slate-700 transition hover:bg-[#F3F5F9] whitespace-nowrap dark:text-slate-100 dark:hover:bg-[#152A4A]"
                                >
                                  <Pencil className="h-3.5 w-3.5 shrink-0 text-pintu-ink dark:text-pintu-accent-dark" />
                                  Ubah Laporan
                                </button>

                                {filteredLinks.length > 1 && (
                                  <>
                                    <button
                                      type="button"
                                      role="menuitem"
                                      disabled={isSaving || globalIdx <= 0}
                                      onClick={() => {
                                        setOpenActionMenuId(null);
                                        void handleMoveInGroup(item.id, 'prev', filteredLinks);
                                      }}
                                      className="flex min-h-[40px] w-full items-center gap-2 rounded-lg px-2.5 text-left text-xs font-medium text-slate-700 transition hover:bg-[#F3F5F9] disabled:opacity-40 whitespace-nowrap dark:text-slate-200 dark:hover:bg-[#152A4A]"
                                    >
                                      <ChevronLeft className="h-3.5 w-3.5 shrink-0" />
                                      Geser Lebih Awal
                                    </button>
                                    <button
                                      type="button"
                                      role="menuitem"
                                      disabled={isSaving || globalIdx >= filteredLinks.length - 1}
                                      onClick={() => {
                                        setOpenActionMenuId(null);
                                        void handleMoveInGroup(item.id, 'next', filteredLinks);
                                      }}
                                      className="flex min-h-[40px] w-full items-center gap-2 rounded-lg px-2.5 text-left text-xs font-medium text-slate-700 transition hover:bg-[#F3F5F9] disabled:opacity-40 whitespace-nowrap dark:text-slate-200 dark:hover:bg-[#152A4A]"
                                    >
                                      <ChevronRight className="h-3.5 w-3.5 shrink-0" />
                                      Geser Lebih Akhir
                                    </button>
                                  </>
                                )}

                                <button
                                  type="button"
                                  role="menuitem"
                                  disabled={isSaving}
                                  onClick={() => {
                                    setOpenActionMenuId(null);
                                    void handleToggleAktif(item);
                                  }}
                                  className="flex min-h-[40px] w-full items-center gap-2 rounded-lg px-2.5 text-left text-xs font-medium text-slate-700 transition hover:bg-[#F3F5F9] whitespace-nowrap dark:text-slate-200 dark:hover:bg-[#152A4A]"
                                >
                                  {isInactive ? (
                                    <>
                                      <Eye className="h-3.5 w-3.5 shrink-0" />
                                      Aktifkan Laporan
                                    </>
                                  ) : (
                                    <>
                                      <EyeOff className="h-3.5 w-3.5 shrink-0" />
                                      Sembunyikan Laporan
                                    </>
                                  )}
                                </button>

                                <div className="my-1 border-t border-[#E5EAF1] dark:border-[#243B61]" />

                                <button
                                  type="button"
                                  role="menuitem"
                                  disabled={isSaving}
                                  onClick={() => {
                                    setOpenActionMenuId(null);
                                    setDeleteTarget(item);
                                  }}
                                  className="flex min-h-[40px] w-full items-center gap-2 rounded-lg px-2.5 text-left text-xs font-semibold text-rose-600 transition hover:bg-rose-50 whitespace-nowrap dark:text-rose-300 dark:hover:bg-rose-950/50"
                                >
                                  <Trash2 className="h-3.5 w-3.5 shrink-0" />
                                  Hapus Laporan
                                </button>
                              </div>
                            )}
                          </div>
                        </div>

                        <h3
                          title={item.nama}
                          className="mt-0.5 line-clamp-2 text-[13px] font-bold leading-snug text-slate-900 sm:text-sm dark:text-white"
                        >
                          {item.nama}
                        </h3>

                        <p className="mt-1 truncate text-[10.5px] font-medium text-slate-600 sm:text-[11px] dark:text-slate-400">
                          {item.kategori} · {parsedSource.providerLabel}
                        </p>

                        {item.deskripsi && (
                          <p className="mt-1 line-clamp-1 text-[11px] leading-relaxed text-slate-600 sm:line-clamp-2 sm:text-xs dark:text-slate-300">
                            {item.deskripsi}
                          </p>
                        )}
                      </div>

                      <div className="mt-2.5 space-y-2 sm:mt-3">
                        <div className="flex items-center gap-1.5 sm:gap-2">
                          <button
                            type="button"
                            onClick={() => openPdfReport(item)}
                            className="inline-flex min-h-[42px] flex-1 items-center justify-center gap-1.5 rounded-lg bg-pintu-primary px-2 text-[11.5px] font-semibold text-pintu-on-primary transition hover:bg-pintu-secondary active:scale-[0.98] whitespace-nowrap sm:min-h-[36px] sm:px-3 sm:text-xs"
                          >
                            <Eye className="h-3.5 w-3.5 shrink-0 text-pintu-accent" />
                            <span>Baca PDF</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => triggerPdfDownload(item.url, item.nama)}
                            title="Unduh PDF"
                            aria-label={`Unduh PDF ${item.nama}`}
                            className="inline-flex min-h-[42px] w-11 shrink-0 items-center justify-center gap-1 rounded-lg border border-[#E5EAF1] bg-[#F8FAFC] text-xs font-semibold text-slate-700 transition hover:border-pintu-primary hover:bg-white whitespace-nowrap sm:min-h-[36px] sm:w-auto sm:px-3 dark:border-[#243B61] dark:bg-[#0F1F38] dark:text-slate-200 dark:hover:border-pintu-accent"
                          >
                            <Download className="h-3.5 w-3.5 shrink-0" />
                            <span className="hidden sm:inline">Unduh</span>
                          </button>
                        </div>

                        {canManage && (
                          <div className="hidden items-center justify-between gap-1 border-t border-[#E5EAF1] pt-2 text-[11px] sm:flex dark:border-[#243B61]">
                            <div className="flex items-center gap-0.5">
                              <button
                                type="button"
                                disabled={isSaving || globalIdx <= 0}
                                onClick={() => void handleMoveInGroup(item.id, 'prev', filteredLinks)}
                                title="Geser lebih awal"
                                aria-label={`Geser ${item.nama} ke kiri`}
                                className="flex h-7 w-7 items-center justify-center rounded-md text-slate-600 transition hover:bg-slate-100 disabled:opacity-35 dark:text-slate-300 dark:hover:bg-[#152A4A]"
                              >
                                <ChevronLeft className="h-3.5 w-3.5" />
                              </button>
                              <button
                                type="button"
                                disabled={isSaving || globalIdx >= filteredLinks.length - 1}
                                onClick={() => void handleMoveInGroup(item.id, 'next', filteredLinks)}
                                title="Geser lebih akhir"
                                aria-label={`Geser ${item.nama} ke kanan`}
                                className="flex h-7 w-7 items-center justify-center rounded-md text-slate-600 transition hover:bg-slate-100 disabled:opacity-35 dark:text-slate-300 dark:hover:bg-[#152A4A]"
                              >
                                <ChevronRight className="h-3.5 w-3.5" />
                              </button>
                              <button
                                type="button"
                                disabled={isSaving}
                                onClick={() => void handleToggleAktif(item)}
                                title={isInactive ? 'Aktifkan laporan' : 'Sembunyikan laporan'}
                                aria-label={isInactive ? `Aktifkan ${item.nama}` : `Sembunyikan ${item.nama}`}
                                className="flex h-7 w-7 items-center justify-center rounded-md text-slate-600 transition hover:bg-slate-100 disabled:opacity-40 dark:text-slate-300 dark:hover:bg-[#152A4A]"
                              >
                                {isInactive ? (
                                  <Eye className="h-3.5 w-3.5" />
                                ) : (
                                  <EyeOff className="h-3.5 w-3.5" />
                                )}
                              </button>
                            </div>

                            <div className="flex items-center gap-1">
                              <button
                                type="button"
                                disabled={isSaving}
                                onClick={() => openEditModal(item)}
                                className="inline-flex h-7 items-center gap-1 rounded-md px-2 font-semibold text-pintu-ink transition hover:bg-slate-100 disabled:opacity-40 whitespace-nowrap dark:text-pintu-accent-dark dark:hover:bg-[#152A4A]"
                              >
                                <Pencil className="h-3 w-3" />
                                Ubah
                              </button>
                              <button
                                type="button"
                                disabled={isSaving}
                                onClick={() => setDeleteTarget(item)}
                                title="Hapus laporan"
                                aria-label={`Hapus ${item.nama}`}
                                className="inline-flex h-7 items-center justify-center rounded-md px-2 font-semibold text-rose-600 transition hover:bg-rose-50 disabled:opacity-40 dark:text-rose-300 dark:hover:bg-rose-950/50"
                              >
                                <Trash2 className="h-3 w-3" />
                              </button>
                            </div>
                          </div>
                        )}
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
          {filteredLinks.length > 10 && (
            <div className="mt-4">
              <PaginationControls
                page={pagedFilteredLinks.safePage}
                totalPages={pagedFilteredLinks.totalPages}
                totalItems={filteredLinks.length}
                onPageChange={setListPage}
              />
            </div>
          )}
        </section>
      ) : (
        <section className="rounded-2xl border border-[#E5EAF1] bg-white p-4 transition-colors duration-200 sm:p-6 dark:border-[#243B61] dark:bg-[#0F1F38]">
          <div className="mb-4 flex flex-col gap-2 border-b border-[#E5EAF1] pb-4 sm:flex-row sm:items-center sm:justify-between dark:border-[#243B61]">
            <div className="flex min-w-0 items-center gap-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-pintu-primary/10 text-pintu-ink dark:bg-pintu-accent/15 dark:text-pintu-accent-dark">
                <ActiveSubmenuIcon className="h-5 w-5" />
              </div>
              <div className="min-w-0">
                <div className="flex flex-wrap items-baseline gap-x-2">
                  <h2 className="font-display text-base font-bold text-slate-900 sm:text-lg dark:text-white">
                    Daftar Tautan {activeMeta.label}
                  </h2>
                  <span className="font-mono-tabular text-xs font-medium text-slate-500 dark:text-slate-400">
                    · {filteredLinks.length} tautan
                  </span>
                </div>
                <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                  Ketuk kartu untuk langsung menuju folder OneDrive, Google Drive, atau SharePoint terkait
                </p>
              </div>
            </div>

            {canManage && (
              <p className="shrink-0 text-[11px] font-medium text-slate-500 dark:text-slate-400">
                Pengelola: Admin &amp; Pelaksana SDM dan Kinerja
              </p>
            )}
          </div>

          {renderSmall16x9Grid(pagedFilteredLinks.rows, {
            title: searchText || effectiveSelectedKategori !== 'Semua'
              ? `Tidak ada tautan ${activeMeta.label} yang sesuai pencarian`
              : `Belum Ada Kartu Tautan ${activeMeta.label}`,
            description: `Tambahkan kartu pintasan OneDrive atau Google Drive untuk submenu ${activeMeta.label} agar mudah diakses seluruh pegawai.`,
            buttonLabel: `Tambah Tautan ${activeMeta.shortLabel}`,
            presets: presetsForCurrentSubmenu,
          })}
          {filteredLinks.length > 10 && (
            <div className="mt-4">
              <PaginationControls
                page={pagedFilteredLinks.safePage}
                totalPages={pagedFilteredLinks.totalPages}
                totalItems={filteredLinks.length}
                onPageChange={setListPage}
              />
            </div>
          )}
        </section>
      )}

      {/* Modal Tambah / Ubah Kartu / Unggah Laporan PDF */}
      <ModalShell
        open={formModalOpen}
        onClose={() => !isSaving && !isExtractingCover && setFormModalOpen(false)}
        title={
          editingItem
            ? `Ubah ${formSubmenu === 'laporan' ? 'Laporan PDF' : 'Kartu'}: ${editingItem.nama}`
            : formSubmenu === 'laporan'
              ? 'Unggah Dokumen Laporan Kinerja (PDF)'
              : 'Tambah Kartu Tautan Kinerja'
        }
        subtitle={
          formSubmenu === 'laporan'
            ? 'Masukkan URL lokasi file PDF laporan dan pasang Cover Laporan sebagai thumbnail.'
            : 'Simpan tautan OneDrive, Google Drive, atau SharePoint dalam kartu rasio 16:9.'
        }
        maxWidthClass="max-w-xl"
      >
        <form onSubmit={handleSubmitForm} className="space-y-3.5 text-xs">
          {!editingItem && PRESET_TEMPLATES.filter((p) => p.submenu === formSubmenu).length > 0 && (
            <div className="space-y-1.5">
              <p className="text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                Templat Cepat (opsional):
              </p>
              <div className="flex flex-wrap gap-1.5">
                {PRESET_TEMPLATES.filter((p) => p.submenu === formSubmenu).map((preset) => (
                  <button
                    key={preset.label}
                    type="button"
                    onClick={() => {
                      setFormNama(preset.nama);
                      setFormSubmenu(preset.submenu);
                      if (preset.bagian) setFormBagian(preset.bagian);
                      if (preset.subkategori) setFormSubkategori(preset.subkategori);
                      setFormKategori(preset.kategori);
                      setFormIkon(preset.ikon);
                      setFormWarna(preset.warna);
                      setFormDeskripsi(preset.deskripsi);
                    }}
                    className="rounded-lg border border-[#E5EAF1] bg-[#F8FAFC] px-2.5 py-1.5 text-[11px] font-medium text-slate-700 transition hover:border-pintu-primary dark:border-[#243B61] dark:bg-[#0A162B] dark:text-slate-200"
                  >
                    {preset.label}
                  </button>
                ))}
              </div>
            </div>
          )}

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block font-semibold text-slate-700 dark:text-slate-200">
                Submenu Kinerja
              </label>
              <select
                value={formSubmenu}
                onChange={(e) => {
                  const nextSub = e.target.value as KinerjaSubmenuKey;
                  setFormSubmenu(nextSub);
                  const foundMeta = SUBMENU_CONFIGS.find((s) => s.key === nextSub);
                  if (foundMeta && !editingItem) {
                    setFormKategori(foundMeta.defaultKategori);
                  }
                }}
                className="min-h-[40px] w-full rounded-lg border border-[#E5EAF1] bg-white px-3 py-2 text-slate-900 outline-none focus:border-pintu-primary dark:border-[#243B61] dark:bg-[#0A162B] dark:text-white dark:focus:border-pintu-accent"
              >
                {SUBMENU_CONFIGS.map((sub) => (
                  <option key={sub.key} value={sub.key}>
                    {sub.label}
                  </option>
                ))}
              </select>
            </div>

            {formSubmenu === 'dokumen-kinerja' ? (
              <div>
                <label className="mb-1 block font-semibold text-slate-700 dark:text-slate-200">
                  Penempatan Card Besar
                </label>
                <select
                  value={formBagian}
                  onChange={(e) => setFormBagian(e.target.value as KinerjaDokumenBagian)}
                  className="min-h-[40px] w-full rounded-lg border border-[#E5EAF1] bg-white px-3 py-2 text-slate-900 outline-none focus:border-pintu-primary dark:border-[#243B61] dark:bg-[#0A162B] dark:text-white dark:focus:border-pintu-accent"
                >
                  <option value="organisasi">Dokumen Kinerja Organisasi</option>
                  <option value="pegawai">Dokumen Kinerja Pegawai</option>
                </select>
              </div>
            ) : (
              <div>
                <label className="mb-1 block font-semibold text-slate-700 dark:text-slate-200">
                  Kategori {formSubmenu === 'laporan' ? 'Laporan' : 'Tautan'}
                </label>
                <select
                  value={formKategori}
                  onChange={(e) => setFormKategori(e.target.value as KinerjaLinkKategori)}
                  className="min-h-[40px] w-full rounded-lg border border-[#E5EAF1] bg-white px-3 py-2 text-slate-900 outline-none focus:border-pintu-primary dark:border-[#243B61] dark:bg-[#0A162B] dark:text-white dark:focus:border-pintu-accent"
                >
                  {KINERJA_KATEGORI_LIST.map((kat) => (
                    <option key={kat} value={kat}>
                      {kat}
                    </option>
                  ))}
                </select>
              </div>
            )}
          </div>

          {formSubmenu === 'dokumen-kinerja' && formBagian === 'pegawai' && (
            <div>
              <label className="mb-1 block font-semibold text-slate-700 dark:text-slate-200">
                Subkategori Dokumen Kinerja Pegawai <span className="text-rose-500">*</span>
              </label>
              <select
                value={formSubkategori}
                onChange={(e) => {
                  const nextSubkat = e.target.value as KinerjaPegawaiSubkategori;
                  setFormSubkategori(nextSubkat);
                  const foundMeta = PEGAWAI_SUBKATEGORI_CONFIGS.find((s) => s.key === nextSubkat);
                  if (foundMeta && !editingItem) {
                    setFormKategori(foundMeta.defaultKategori);
                  }
                }}
                className="min-h-[40px] w-full rounded-lg border border-[#E5EAF1] bg-white px-3 py-2 text-slate-900 outline-none focus:border-pintu-primary dark:border-[#243B61] dark:bg-[#0A162B] dark:text-white dark:focus:border-pintu-accent"
              >
                {PEGAWAI_SUBKATEGORI_CONFIGS.map((subkat) => (
                  <option key={subkat.key} value={subkat.key}>
                    {subkat.key}
                  </option>
                ))}
              </select>
            </div>
          )}

          <div className={formSubmenu === 'laporan' ? 'grid grid-cols-1 gap-3 sm:grid-cols-3' : ''}>
            <div className={formSubmenu === 'laporan' ? 'sm:col-span-2' : ''}>
              <label className="mb-1 block font-semibold text-slate-700 dark:text-slate-200">
                {formSubmenu === 'laporan' ? 'Judul Laporan Kinerja' : 'Nama Kartu Pintasan'}{' '}
                <span className="text-rose-500">*</span>
              </label>
              <input
                type="text"
                required
                maxLength={90}
                value={formNama}
                onChange={(e) => setFormNama(e.target.value)}
                placeholder={
                  formSubmenu === 'laporan'
                    ? 'Contoh: Laporan Kinerja (LAKIN) Kanwil DJPb Lampung 2026'
                    : 'Contoh: Folder Eviden IKU Triwulan I'
                }
                className="min-h-[40px] w-full rounded-lg border border-[#E5EAF1] bg-white px-3 py-2 text-slate-900 outline-none focus:border-pintu-primary dark:border-[#243B61] dark:bg-[#0A162B] dark:text-white dark:focus:border-pintu-accent"
              />
            </div>

            {formSubmenu === 'laporan' && (
              <div>
                <label className="mb-1 block font-semibold text-slate-700 dark:text-slate-200">
                  Periode / Tahun
                </label>
                <input
                  type="text"
                  maxLength={60}
                  value={formPeriode}
                  onChange={(e) => setFormPeriode(e.target.value)}
                  placeholder="Contoh: TA 2026 / TW I"
                  className="min-h-[40px] w-full rounded-lg border border-[#E5EAF1] bg-white px-3 py-2 text-slate-900 outline-none focus:border-pintu-primary dark:border-[#243B61] dark:bg-[#0A162B] dark:text-white dark:focus:border-pintu-accent"
                />
              </div>
            )}
          </div>

          <div>
            <div className="mb-1 flex items-center justify-between gap-2">
              <label className="font-semibold text-slate-700 dark:text-slate-200">
                {formSubmenu === 'laporan'
                  ? 'URL File PDF Laporan'
                  : 'Tautan OneDrive / Google Drive / SharePoint'}{' '}
                <span className="text-rose-500">*</span>
              </label>
              {formSubmenu === 'laporan' && formUrl.trim() && (
                <span className="text-[11px] font-medium text-pintu-ink dark:text-pintu-accent">
                  Sumber: {parsePdfReportUrl(formUrl).providerLabel}
                </span>
              )}
            </div>
            <input
              type="url"
              required
              value={formUrl}
              onChange={(e) => setFormUrl(e.target.value)}
              placeholder={
                formSubmenu === 'laporan'
                  ? 'https://drive.google.com/file/d/.../view atau https://.../laporan.pdf'
                  : 'https://onedrive.live.com/... atau https://drive.google.com/...'
              }
              className="min-h-[40px] w-full rounded-lg border border-[#E5EAF1] bg-white px-3 py-2 text-slate-900 outline-none focus:border-pintu-primary dark:border-[#243B61] dark:bg-[#0A162B] dark:text-white dark:focus:border-pintu-accent"
            />
          </div>

          {/* Konfigurasi Cover Thumbnail (Khusus Submenu Laporan) */}
          {formSubmenu === 'laporan' && (
            <div className="rounded-xl border border-[#E5EAF1] bg-[#F8FAFC] p-3.5 dark:border-[#243B61] dark:bg-[#0A162B]">
              <div className="mb-2.5 flex items-center justify-between gap-2">
                <p className="font-semibold text-slate-800 dark:text-slate-100">
                  Cover Laporan (Thumbnail)
                </p>
                {formCoverUrl && (
                  <button
                    type="button"
                    onClick={() => setFormCoverUrl('')}
                    className="text-[11px] font-semibold text-rose-600 hover:underline dark:text-rose-300"
                  >
                    Hapus Cover Kustom
                  </button>
                )}
              </div>

              <div className="flex flex-col gap-3 sm:flex-row sm:items-start">
                <div className="mx-auto aspect-[3/4] w-28 shrink-0 overflow-hidden rounded-lg border border-[#E5EAF1] bg-white shadow-xs sm:mx-0 dark:border-[#243B61] dark:bg-[#0F1F38]">
                  <ReportCoverThumbnail
                    token={token}
                    item={{
                      id: editingItem?.id || 'PREVIEW',
                      nama: formNama.trim() || 'Judul Laporan Kinerja',
                      url: formUrl.trim() || 'https://drive.google.com',
                      coverUrl: formCoverUrl.trim() || undefined,
                      periode: formPeriode.trim() || undefined,
                      kategori: formKategori,
                      deskripsi: formDeskripsi,
                      ikon: formIkon,
                      warna: formWarna,
                      aktif: true,
                    }}
                  />
                </div>

                <div className="min-w-0 flex-1 space-y-2.5">
                  <div className="flex flex-wrap gap-2">
                    <label className="inline-flex min-h-[36px] cursor-pointer items-center gap-1.5 rounded-lg border border-[#E5EAF1] bg-white px-3 text-[11px] font-semibold text-slate-700 transition hover:border-pintu-primary dark:border-[#243B61] dark:bg-[#0F1F38] dark:text-slate-200">
                      <ImagePlus className="h-3.5 w-3.5 text-pintu-ink dark:text-pintu-accent" />
                      <span>Unggah Gambar Cover</span>
                      <input
                        type="file"
                        accept="image/jpeg,image/png,image/webp"
                        disabled={isExtractingCover}
                        onChange={(e) => void handleUploadCoverImage(e)}
                        className="sr-only"
                      />
                    </label>

                    <label className="inline-flex min-h-[36px] cursor-pointer items-center gap-1.5 rounded-lg border border-[#E5EAF1] bg-white px-3 text-[11px] font-semibold text-slate-700 transition hover:border-pintu-primary dark:border-[#243B61] dark:bg-[#0F1F38] dark:text-slate-200">
                      {isExtractingCover ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <FileText className="h-3.5 w-3.5 text-rose-600 dark:text-rose-400" />
                      )}
                      <span>Ekstrak Cover dari PDF Lokal</span>
                      <input
                        type="file"
                        accept=".pdf,application/pdf"
                        disabled={isExtractingCover}
                        onChange={(e) => void handleExtractCoverFromLocalPdf(e)}
                        className="sr-only"
                      />
                    </label>

                    {formUrl.trim() && (
                      <button
                        type="button"
                        disabled={isExtractingCover}
                        onClick={() => void handleExtractCoverFromUrl()}
                        className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-[#E5EAF1] bg-white px-3 text-[11px] font-semibold text-slate-700 transition hover:border-pintu-primary disabled:opacity-50 dark:border-[#243B61] dark:bg-[#0F1F38] dark:text-slate-200"
                      >
                        <Sparkles className="h-3.5 w-3.5 text-amber-500" />
                        <span>Ambil Cover dari URL PDF</span>
                      </button>
                    )}
                  </div>

                  <div>
                    <input
                      type="text"
                      value={formCoverUrl.startsWith('data:image/') ? '[Gambar Cover Terunggah]' : formCoverUrl}
                      onChange={(e) => {
                        const v = e.target.value;
                        if (v !== '[Gambar Cover Terunggah]') setFormCoverUrl(v);
                      }}
                      readOnly={formCoverUrl.startsWith('data:image/')}
                      placeholder="Atau tempel URL gambar cover (https://...) — opsional"
                      className="min-h-[36px] w-full rounded-lg border border-[#E5EAF1] bg-white px-3 py-1.5 text-[11px] text-slate-900 outline-none focus:border-pintu-primary dark:border-[#243B61] dark:bg-[#0F1F38] dark:text-white dark:focus:border-pintu-accent"
                    />
                    <p className="mt-1 text-[11px] leading-snug text-slate-500 dark:text-slate-400">
                      Jika dikosongkan, tautan Google Drive otomatis memakai thumbnail PDF Drive atau cover standar Kanwil DJPb.
                    </p>
                  </div>
                </div>
              </div>
            </div>
          )}

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            {formSubmenu === 'dokumen-kinerja' && (
              <div>
                <label className="mb-1 block font-semibold text-slate-700 dark:text-slate-200">
                  Kategori Kinerja
                </label>
                <select
                  value={formKategori}
                  onChange={(e) => setFormKategori(e.target.value as KinerjaLinkKategori)}
                  className="min-h-[40px] w-full rounded-lg border border-[#E5EAF1] bg-white px-3 py-2 text-slate-900 outline-none focus:border-pintu-primary dark:border-[#243B61] dark:bg-[#0A162B] dark:text-white dark:focus:border-pintu-accent"
                >
                  {KINERJA_KATEGORI_LIST.map((kat) => (
                    <option key={kat} value={kat}>
                      {kat}
                    </option>
                  ))}
                </select>
              </div>
            )}

            <div className={formSubmenu === 'dokumen-kinerja' ? '' : 'sm:col-span-2'}>
              <label className="mb-1 block font-semibold text-slate-700 dark:text-slate-200">Ikon Kartu</label>
              <select
                value={formIkon}
                onChange={(e) => setFormIkon(e.target.value as PortalAppIconKey)}
                className="min-h-[40px] w-full rounded-lg border border-[#E5EAF1] bg-white px-3 py-2 text-slate-900 outline-none focus:border-pintu-primary dark:border-[#243B61] dark:bg-[#0A162B] dark:text-white dark:focus:border-pintu-accent"
              >
                {PORTAL_APP_ICON_OPTIONS.map((opt) => (
                  <option key={opt.key} value={opt.key}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label className="mb-1.5 block font-semibold text-slate-700 dark:text-slate-200">Warna Kartu</label>
            <div className="flex flex-wrap gap-2">
              {PORTAL_APP_COLOR_OPTIONS.map((c) => {
                const selected = formWarna === c.key;
                return (
                  <button
                    key={c.key}
                    type="button"
                    onClick={() => setFormWarna(c.key)}
                    className={`inline-flex min-h-[34px] items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-[11px] font-medium transition ${
                      selected
                        ? 'border-pintu-primary bg-pintu-primary/10 text-pintu-ink dark:border-pintu-accent dark:bg-pintu-accent/20 dark:text-pintu-accent-dark'
                        : 'border-[#E5EAF1] bg-[#F8FAFC] text-slate-600 dark:border-[#243B61] dark:bg-[#0A162B] dark:text-slate-300'
                    }`}
                  >
                    <span className={`h-3 w-3 rounded-full ${c.swatchClass}`} />
                    {c.label}
                  </button>
                );
              })}
            </div>
          </div>

          <div>
            <label className="mb-1 block font-semibold text-slate-700 dark:text-slate-200">
              {formSubmenu === 'laporan' ? 'Ringkasan Isi Laporan (opsional)' : 'Deskripsi Singkat (opsional)'}
            </label>
            <textarea
              rows={2}
              maxLength={200}
              value={formDeskripsi}
              onChange={(e) => setFormDeskripsi(e.target.value)}
              placeholder={
                formSubmenu === 'laporan'
                  ? 'Contoh: Laporan capaian indikator kinerja utama dan evaluasi anggaran tahun berjalan.'
                  : 'Contoh: Unggah dokumen PDF eviden sesuai penamaan bidang masing-masing.'
              }
              className="w-full rounded-lg border border-[#E5EAF1] bg-white px-3 py-2 text-slate-900 outline-none focus:border-pintu-primary dark:border-[#243B61] dark:bg-[#0A162B] dark:text-white dark:focus:border-pintu-accent"
            />
          </div>

          <label className="flex min-h-[42px] cursor-pointer items-center gap-2 rounded-lg border border-[#E5EAF1] bg-[#F8FAFC] px-3 py-2.5 dark:border-[#243B61] dark:bg-[#0A162B]">
            <input
              type="checkbox"
              checked={formAktif}
              onChange={(e) => setFormAktif(e.target.checked)}
              className="h-4 w-4 rounded border-slate-300 text-pintu-primary focus:ring-pintu-primary"
            />
            <span className="font-medium text-slate-700 dark:text-slate-200">
              Aktif dan tampilkan untuk seluruh pegawai internal
            </span>
          </label>

          <div className="flex justify-end gap-2 border-t border-[#E5EAF1] pt-3 dark:border-[#243B61]">
            <button
              type="button"
              disabled={isSaving || isExtractingCover}
              onClick={() => setFormModalOpen(false)}
              className="min-h-[40px] rounded-lg border border-[#E5EAF1] px-4 font-semibold text-slate-600 transition hover:bg-slate-50 dark:border-[#243B61] dark:text-slate-300 dark:hover:bg-[#152A4A]"
            >
              Batal
            </button>
            <button
              type="submit"
              disabled={isSaving || isExtractingCover}
              className="min-h-[40px] rounded-lg bg-pintu-primary px-4 font-semibold text-pintu-on-primary transition hover:bg-pintu-secondary disabled:opacity-50"
            >
              {isSaving
                ? 'Menyimpan...'
                : editingItem
                  ? 'Simpan Perubahan'
                  : formSubmenu === 'laporan'
                    ? 'Simpan & Terbitkan Laporan'
                    : 'Tambahkan Kartu'}
            </button>
          </div>
        </form>
      </ModalShell>

      {/* PDF Viewer Modal */}
      <PdfReportViewerModal report={viewingReport} onClose={() => setViewingReport(null)} />

      {/* Modal Konfirmasi Hapus */}
      <ModalShell
        open={Boolean(deleteTarget)}
        onClose={() => !isSaving && setDeleteTarget(null)}
        title="Hapus Item Manajemen Kinerja"
        maxWidthClass="max-w-md"
      >
        <div className="space-y-4 text-xs">
          <p className="leading-relaxed text-slate-600 dark:text-slate-300">
            Apakah Anda yakin ingin menghapus{' '}
            <strong className="text-slate-900 dark:text-white">"{deleteTarget?.nama}"</strong>? File atau folder asli
            di OneDrive / Google Drive tidak akan terhapus, hanya daftar pada menu Manajemen Kinerja PINTU.
          </p>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              disabled={isSaving}
              onClick={() => setDeleteTarget(null)}
              className="min-h-[40px] rounded-lg border border-[#E5EAF1] px-4 font-semibold text-slate-600 transition hover:bg-slate-50 dark:border-[#243B61] dark:text-slate-300 dark:hover:bg-[#152A4A]"
            >
              Batal
            </button>
            <button
              type="button"
              disabled={isSaving}
              onClick={() => void handleConfirmDelete()}
              className="min-h-[40px] rounded-lg bg-rose-600 px-4 font-semibold text-white transition hover:bg-rose-700 disabled:opacity-50"
            >
              {isSaving ? 'Menghapus...' : 'Ya, Hapus'}
            </button>
          </div>
        </div>
      </ModalShell>
    </div>
  );
};

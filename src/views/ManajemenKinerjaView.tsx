import React, { useMemo, useState } from 'react';
import {
  ArrowUpRight,
  Award,
  Building2,
  ChevronLeft,
  ChevronRight,
  ClipboardCheck,
  ExternalLink,
  Eye,
  EyeOff,
  FileText,
  FolderOpen,
  FolderUp,
  GripVertical,
  ListChecks,
  Pencil,
  Plus,
  Search,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import { ModalShell } from '../components/CommonUI';
import { usePintu } from '../context/PintuContext';
import type {
  KinerjaDokumenBagian,
  KinerjaLinkKategori,
  KinerjaSharepointLink,
  KinerjaSubmenuKey,
  MenuId,
  PortalAppColorKey,
  PortalAppIconKey,
} from '../types/pintu';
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
  guideTitle: string;
  guideText: string;
  defaultKategori: KinerjaLinkKategori;
  icon: React.FC<{ className?: string }>;
}

const SUBMENU_CONFIGS: SubmenuMeta[] = [
  {
    key: 'dokumen-kinerja',
    menuId: 'kinerja-dokumen',
    label: 'Dokumen Kinerja',
    shortLabel: 'Dokumen Kinerja',
    title: 'Dokumen Kinerja',
    subtitle: 'Repositori tautan OneDrive dan Google Drive untuk dokumen kinerja organisasi serta dokumen kinerja pegawai.',
    guideTitle: 'Akses Tautan Dokumen Kinerja Organisasi & Pegawai',
    guideText:
      'Pilih kartu 16:9 pada bagian Dokumen Kinerja Organisasi atau Dokumen Kinerja Pegawai untuk langsung membuka folder OneDrive / Google Drive di tab baru.',
    defaultKategori: 'Eviden IKU',
    icon: FolderOpen,
  },
  {
    key: 'laporan',
    menuId: 'kinerja-laporan',
    label: 'Laporan',
    shortLabel: 'Laporan',
    title: 'Laporan Kinerja',
    subtitle: 'Kumpulan tautan OneDrive dan Google Drive untuk penyusunan, arsip, serta penyampaian laporan kinerja unit.',
    guideTitle: 'Akses Folder Laporan Kinerja (LAKIN & Capaian IKU)',
    guideText:
      'Klik kartu tautan 16:9 di bawah ini untuk membuka folder laporan kinerja triwulanan, tahunan, maupun bahan laporan pimpinan.',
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
    guideTitle: 'Pemantauan Matriks Tindak Lanjut (MTL) DAMS',
    guideText:
      'Gunakan kartu pintasan di bawah ini untuk mengakses lembar kerja pemantauan, progres tindak lanjut, dan bukti dukung DAMS.',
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
    guideTitle: 'Pemantauan Matriks Tindak Lanjut (MTL) DKRO',
    guideText:
      'Akses direktori pemantauan tindak lanjut hasil Dialog Kinerja dan Risiko Organisasi (DKRO) beserta eviden penyelesaiannya.',
    defaultKategori: 'MTL DKRO',
    icon: ClipboardCheck,
  },
  {
    key: 'prestasi-unit',
    menuId: 'kinerja-prestasi',
    label: 'Prestasi Unit',
    shortLabel: 'Prestasi Unit',
    title: 'Prestasi Unit',
    subtitle: 'Dokumentasi tautan piagam penghargaan, capaian kinerja terbaik, serta portofolio prestasi Kanwil DJPb.',
    guideTitle: 'Etalase Tautan Arsip Prestasi & Penghargaan Unit',
    guideText:
      'Buka kartu tautan OneDrive / Google Drive untuk melihat atau mengunggah sertifikat penghargaan, dokumentasi inovasi, dan rekap prestasi unit.',
    defaultKategori: 'Prestasi Unit',
    icon: Award,
  },
];

interface PresetTemplate {
  label: string;
  nama: string;
  submenu: KinerjaSubmenuKey;
  bagian?: KinerjaDokumenBagian;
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
    label: 'Dokumen SKP Pegawai',
    nama: 'Folder SKP & e-Kinerja Pegawai',
    submenu: 'dokumen-kinerja',
    bagian: 'pegawai',
    kategori: 'SKP & e-Kinerja',
    ikon: 'users',
    warna: 'emerald',
    deskripsi: 'Folder unggah SKP, evaluasi kinerja berkala, dan eviden kinerja individu pegawai.',
  },
  {
    label: 'Dialog Kinerja Individu',
    nama: 'Arsip Dialog Kinerja Pegawai',
    submenu: 'dokumen-kinerja',
    bagian: 'pegawai',
    kategori: 'Dialog Kinerja',
    ikon: 'briefcase',
    warna: 'teal',
    deskripsi: 'Dokumentasi catatan pembinaan dan dialog kinerja individu pada OneDrive / GDrive.',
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

function resolveLinkSubmenu(item: KinerjaSharepointLink): KinerjaSubmenuKey {
  return item.submenu || 'dokumen-kinerja';
}

function resolveLinkBagian(item: KinerjaSharepointLink): KinerjaDokumenBagian {
  if (item.bagian === 'organisasi' || item.bagian === 'pegawai') return item.bagian;
  return item.kategori === 'SKP & e-Kinerja' ? 'pegawai' : 'organisasi';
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

export interface ManajemenKinerjaViewProps {
  mode?: KinerjaSubmenuKey;
}

export const ManajemenKinerjaView: React.FC<ManajemenKinerjaViewProps> = ({
  mode = 'dokumen-kinerja',
}) => {
  const { snapshot, currentUser, performAction, notify, setActiveMenu } = usePintu();
  const canManage = canManageKinerjaLinks(currentUser);
  const allLinks = snapshot.config.kinerjaLinks || [];

  const activeMeta = useMemo(
    () => SUBMENU_CONFIGS.find((s) => s.key === mode) || SUBMENU_CONFIGS[0],
    [mode],
  );

  const [searchText, setSearchText] = useState('');
  const [selectedKategori, setSelectedKategori] = useState<'Semua' | KinerjaLinkKategori>('Semua');
  const [showInactive, setShowInactive] = useState(false);

  const [draggingId, setDraggingId] = useState<string | null>(null);
  const [dragOverId, setDragOverId] = useState<string | null>(null);

  const [formModalOpen, setFormModalOpen] = useState(false);
  const [editingItem, setEditingItem] = useState<KinerjaSharepointLink | null>(null);
  const [formNama, setFormNama] = useState('');
  const [formUrl, setFormUrl] = useState('');
  const [formSubmenu, setFormSubmenu] = useState<KinerjaSubmenuKey>(mode);
  const [formBagian, setFormBagian] = useState<KinerjaDokumenBagian>('organisasi');
  const [formKategori, setFormKategori] = useState<KinerjaLinkKategori>(activeMeta.defaultKategori);
  const [formDeskripsi, setFormDeskripsi] = useState('');
  const [formIkon, setFormIkon] = useState<PortalAppIconKey>('auto');
  const [formWarna, setFormWarna] = useState<PortalAppColorKey>('auto');
  const [formAktif, setFormAktif] = useState(true);
  const [isSaving, setIsSaving] = useState(false);

  const [deleteTarget, setDeleteTarget] = useState<KinerjaSharepointLink | null>(null);

  // Hitung jumlah tautan aktif per submenu untuk navigasi tab atas
  const submenuActiveCounts = useMemo(() => {
    const counts: Record<KinerjaSubmenuKey, number> = {
      'dokumen-kinerja': 0,
      laporan: 0,
      'mtl-dams': 0,
      'mtl-dkro': 0,
      'prestasi-unit': 0,
    };
    for (const item of allLinks) {
      if (!item || item.aktif === false) continue;
      counts[resolveLinkSubmenu(item)] += 1;
    }
    return counts;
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

  const filteredLinks = useMemo(() => {
    const q = searchText.trim().toLowerCase();
    return baseVisibleLinks.filter((item) => {
      if (effectiveSelectedKategori !== 'Semua' && item.kategori !== effectiveSelectedKategori) {
        return false;
      }
      if (!q) return true;
      return (
        item.nama.toLowerCase().includes(q) ||
        item.kategori.toLowerCase().includes(q) ||
        item.deskripsi.toLowerCase().includes(q) ||
        item.url.toLowerCase().includes(q)
      );
    });
  }, [baseVisibleLinks, effectiveSelectedKategori, searchText]);

  const organisasiLinks = useMemo(
    () => filteredLinks.filter((item) => resolveLinkBagian(item) === 'organisasi'),
    [filteredLinks],
  );

  const pegawaiLinks = useMemo(
    () => filteredLinks.filter((item) => resolveLinkBagian(item) === 'pegawai'),
    [filteredLinks],
  );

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
  }) => {
    const preset = options?.preset;
    const targetSubmenu = preset?.submenu || options?.submenu || mode;
    const targetMeta = SUBMENU_CONFIGS.find((s) => s.key === targetSubmenu) || activeMeta;
    const targetBagian: KinerjaDokumenBagian =
      preset?.bagian || options?.bagian || 'organisasi';

    setEditingItem(null);
    setFormNama(preset ? preset.nama : '');
    setFormUrl('');
    setFormSubmenu(targetSubmenu);
    setFormBagian(targetBagian);
    setFormKategori(
      preset
        ? preset.kategori
        : targetSubmenu === 'dokumen-kinerja' && targetBagian === 'pegawai'
          ? 'SKP & e-Kinerja'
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
    setFormKategori(item.kategori);
    setFormDeskripsi(item.deskripsi || '');
    setFormIkon(item.ikon || 'auto');
    setFormWarna(item.warna || 'auto');
    setFormAktif(item.aktif !== false);
    setFormModalOpen(true);
  };

  const handleSubmitForm = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanNama = formNama.trim();
    const cleanUrl = formUrl.trim();
    if (!cleanNama || !cleanUrl) {
      notify('error', 'Nama kartu dan tautan OneDrive/Google Drive wajib diisi.');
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
      notify('error', 'Tautan harus diawali https:// atau http:// yang valid.');
      return;
    }

    const entry: KinerjaSharepointLink = {
      id: editingItem ? editingItem.id : `KNR-${Date.now()}`,
      nama: cleanNama,
      url: validatedUrl,
      submenu: formSubmenu,
      ...(formSubmenu === 'dokumen-kinerja' ? { bagian: formBagian } : {}),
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
          ? `Kartu "${cleanNama}" berhasil diperbarui.`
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
    setActiveMenu(sub.menuId);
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
                className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg bg-pintu-primary px-4 text-xs font-semibold text-pintu-on-primary shadow-xs transition hover:bg-pintu-secondary whitespace-nowrap"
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
                      className="min-h-[32px] rounded-lg border border-[#E5EAF1] bg-white px-3 text-[11px] font-semibold text-slate-700 transition hover:border-pintu-primary hover:text-pintu-ink dark:border-[#243B61] dark:bg-[#0F1F38] dark:text-slate-200 dark:hover:border-pintu-accent"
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
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
        {items.map((item, idx) => {
          const Icon = resolvePortalAppIcon(item.ikon, item.kategori);
          const theme = resolvePortalAppTheme(item.warna, item.kategori);
          const storageInfo = getStorageProviderInfo(item.url);
          const isInactive = item.aktif === false;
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
              className={`group relative flex aspect-video w-full flex-col justify-between overflow-hidden rounded-xl border p-3.5 transition duration-150 motion-safe:hover:-translate-y-0.5 sm:p-4 ${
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
                      className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg transition-transform duration-150 motion-safe:group-hover:scale-105 sm:h-9 sm:w-9 ${theme.iconBoxClass}`}
                    >
                      <Icon className="h-4 w-4 sm:h-4.5 sm:w-4.5" />
                    </div>
                    <p className={`truncate text-[11px] font-semibold ${theme.metaTextClass}`}>
                      {item.kategori} · {storageInfo.provider}
                      {isInactive ? ' · Nonaktif' : ''}
                    </p>
                  </div>
                  <ExternalLink
                    className={`h-4 w-4 shrink-0 transition-transform duration-150 group-hover:translate-x-0.5 group-hover:-translate-y-0.5 ${theme.externalIconClass}`}
                  />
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
                      className="flex h-7 w-7 items-center justify-center rounded-md text-slate-600 transition hover:bg-white/80 disabled:opacity-35 dark:text-slate-300 dark:hover:bg-white/10"
                    >
                      <ChevronLeft className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      disabled={isSaving || idx >= items.length - 1}
                      onClick={() => void handleMoveInGroup(item.id, 'next', items)}
                      title="Geser lebih akhir"
                      aria-label={`Geser ${item.nama} ke kanan`}
                      className="flex h-7 w-7 items-center justify-center rounded-md text-slate-600 transition hover:bg-white/80 disabled:opacity-35 dark:text-slate-300 dark:hover:bg-white/10"
                    >
                      <ChevronRight className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      disabled={isSaving}
                      onClick={() => void handleToggleAktif(item)}
                      title={isInactive ? 'Aktifkan kartu' : 'Sembunyikan kartu'}
                      aria-label={isInactive ? `Aktifkan ${item.nama}` : `Sembunyikan ${item.nama}`}
                      className="flex h-7 w-7 items-center justify-center rounded-md text-slate-600 transition hover:bg-white/80 disabled:opacity-40 dark:text-slate-300 dark:hover:bg-white/10"
                    >
                      {isInactive ? <Eye className="h-3.5 w-3.5" /> : <EyeOff className="h-3.5 w-3.5" />}
                    </button>
                  </div>

                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      disabled={isSaving}
                      onClick={() => openEditModal(item)}
                      className="inline-flex h-7 items-center gap-1 rounded-md px-2 font-semibold text-pintu-ink transition hover:bg-white/80 disabled:opacity-40 whitespace-nowrap dark:text-pintu-accent-dark dark:hover:bg-white/10"
                    >
                      <Pencil className="h-3 w-3" />
                      Ubah
                    </button>
                    <button
                      type="button"
                      disabled={isSaving}
                      onClick={() => setDeleteTarget(item)}
                      title="Hapus kartu"
                      aria-label={`Hapus ${item.nama}`}
                      className="inline-flex h-7 items-center gap-1 rounded-md px-2 font-semibold text-rose-600 transition hover:bg-rose-50 disabled:opacity-40 whitespace-nowrap dark:text-rose-300 dark:hover:bg-rose-950/50"
                    >
                      <Trash2 className="h-3 w-3" />
                    </button>
                  </div>
                </div>
              ) : (
                <a
                  href={item.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="mt-2 flex shrink-0 items-center justify-between gap-2 border-t border-slate-200/60 pt-1.5 text-[11px] font-medium text-slate-500 transition group-hover:text-slate-800 dark:border-white/10 dark:text-slate-400 dark:group-hover:text-slate-200"
                >
                  <span className="truncate">{storageInfo.host}</span>
                  <span className="inline-flex shrink-0 items-center gap-1 font-semibold whitespace-nowrap">
                    Buka Tautan
                    <ArrowUpRight className="h-3 w-3" />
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

  return (
    <div className="space-y-5">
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
                className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-[#E5EAF1] bg-white px-3 text-xs font-semibold text-slate-700 transition hover:bg-slate-50 whitespace-nowrap dark:border-[#243B61] dark:bg-[#0F1F38] dark:text-slate-200 dark:hover:bg-[#152A4A]"
              >
                {showInactive ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                {showInactive ? 'Sembunyikan Nonaktif' : `Nonaktif (${inactiveCount})`}
              </button>
            )}
            <button
              type="button"
              onClick={() => openCreateModal({ submenu: mode })}
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg bg-pintu-primary px-4 text-xs font-semibold text-pintu-on-primary shadow-xs transition hover:bg-pintu-secondary active:scale-[0.98] whitespace-nowrap"
            >
              <Plus className="h-4 w-4 text-pintu-accent" />
              Tambah Tautan
            </button>
          </div>
        )}
      </div>

      {/* Submenu Switcher Bar (5 Submenu Manajemen Kinerja) */}
      <div
        role="tablist"
        aria-label="Submenu Manajemen Kinerja"
        className="flex flex-wrap items-center gap-1.5 rounded-xl border border-[#E5EAF1] bg-white p-1.5 transition-colors duration-200 dark:border-[#243B61] dark:bg-[#0F1F38]"
      >
        {SUBMENU_CONFIGS.map((sub) => {
          const SubIcon = sub.icon;
          const isActive = sub.key === mode;
          const count = submenuActiveCounts[sub.key];
          return (
            <button
              key={sub.key}
              type="button"
              role="tab"
              aria-selected={isActive}
              onClick={() => handleSwitchSubmenu(sub)}
              className={`inline-flex min-h-[38px] items-center gap-2 rounded-lg px-3.5 text-xs font-semibold transition whitespace-nowrap shrink-0 ${
                isActive
                  ? 'bg-pintu-primary text-pintu-on-primary shadow-xs dark:bg-pintu-accent dark:text-pintu-on-accent'
                  : 'text-slate-600 hover:bg-[#F3F5F9] hover:text-slate-900 dark:text-slate-300 dark:hover:bg-[#152A4A] dark:hover:text-white'
              }`}
            >
              <SubIcon className="h-3.5 w-3.5 shrink-0" />
              <span>{sub.label}</span>
              {count > 0 && (
                <span
                  className={`font-mono-tabular text-[11px] ${
                    isActive ? 'opacity-85' : 'text-slate-400 dark:text-slate-400'
                  }`}
                >
                  ({count})
                </span>
              )}
            </button>
          );
        })}
      </div>

      {/* Panduan Ringkas & Pencarian */}
      <div className="flex flex-col gap-3 rounded-xl border border-[#E5EAF1] bg-white p-4 transition-colors duration-200 lg:flex-row lg:items-center lg:justify-between dark:border-[#243B61] dark:bg-[#0F1F38]">
        <div className="flex items-start gap-3">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-pintu-primary/10 text-pintu-ink dark:bg-pintu-accent/15 dark:text-pintu-accent-dark">
            <FolderUp className="h-4.5 w-4.5" />
          </div>
          <div className="min-w-0 text-xs">
            <p className="font-semibold text-slate-900 dark:text-slate-100">{activeMeta.guideTitle}</p>
            <p className="mt-0.5 leading-relaxed text-slate-600 dark:text-slate-300">{activeMeta.guideText}</p>
          </div>
        </div>

        <div className="flex flex-col gap-2 sm:flex-row sm:items-center lg:shrink-0">
          {baseVisibleLinks.length > 0 && (
            <div className="relative w-full sm:w-64">
              <Search className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                value={searchText}
                onChange={(e) => setSearchText(e.target.value)}
                placeholder="Cari tautan OneDrive / GDrive..."
                aria-label="Cari kartu tautan manajemen kinerja"
                className="min-h-[38px] w-full rounded-lg border border-[#E5EAF1] bg-[#F8FAFC] py-1.5 pr-8 pl-8.5 text-xs text-slate-900 outline-none focus:border-pintu-primary dark:border-[#243B61] dark:bg-[#0A162B] dark:text-slate-100 dark:focus:border-pintu-accent"
              />
              {searchText && (
                <button
                  type="button"
                  onClick={() => setSearchText('')}
                  aria-label="Bersihkan pencarian"
                  className="absolute top-1/2 right-2.5 -translate-y-1/2 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Filter Kategori (hanya tampil jika ada >1 kategori aktif pada submenu ini) */}
      {availableCategories.length > 1 && (
        <div className="flex flex-wrap items-center gap-1.5 rounded-xl border border-[#E5EAF1] bg-white px-3.5 py-2.5 dark:border-[#243B61] dark:bg-[#0F1F38]">
          <button
            type="button"
            onClick={() => setSelectedKategori('Semua')}
            className={`min-h-[34px] rounded-lg px-3 text-xs font-semibold transition whitespace-nowrap ${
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
              className={`min-h-[34px] rounded-lg px-3 text-xs font-semibold transition whitespace-nowrap ${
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

      {/* KONTEN UTAMA BERDASARKAN SUBMENU */}
      {mode === 'dokumen-kinerja' ? (
        <div className="space-y-6">
          {/* Card Besar 1: Dokumen Kinerja Organisasi */}
          <section className="rounded-2xl border border-[#E5EAF1] bg-white p-5 transition-colors duration-200 sm:p-6 dark:border-[#243B61] dark:bg-[#0F1F38]">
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
                  className="inline-flex min-h-[38px] shrink-0 items-center gap-1.5 rounded-lg border border-[#E5EAF1] bg-[#F8FAFC] px-3.5 text-xs font-semibold text-pintu-ink transition hover:border-pintu-primary hover:bg-white whitespace-nowrap dark:border-[#243B61] dark:bg-[#0A162B] dark:text-pintu-accent-dark dark:hover:border-pintu-accent"
                >
                  <Plus className="h-3.5 w-3.5" />
                  Tambah Tautan Organisasi
                </button>
              )}
            </div>

            {renderSmall16x9Grid(organisasiLinks, {
              title: searchText || effectiveSelectedKategori !== 'Semua'
                ? 'Tidak ada tautan Dokumen Kinerja Organisasi yang cocok'
                : 'Belum Ada Kartu Tautan Dokumen Kinerja Organisasi',
              description:
                'Tambahkan kartu 16:9 berisi tautan OneDrive atau Google Drive untuk dokumen kinerja tingkat organisasi.',
              buttonLabel: 'Tambah Kartu Organisasi',
              bagian: 'organisasi',
              presets: PRESET_TEMPLATES.filter(
                (p) => p.submenu === 'dokumen-kinerja' && p.bagian === 'organisasi',
              ),
            })}
          </section>

          {/* Card Besar 2: Dokumen Kinerja Pegawai */}
          <section className="rounded-2xl border border-[#E5EAF1] bg-white p-5 transition-colors duration-200 sm:p-6 dark:border-[#243B61] dark:bg-[#0F1F38]">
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
                      · {pegawaiLinks.length} tautan
                    </span>
                  </div>
                  <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                    Folder SKP, e-Kinerja, evaluasi berkala, eviden capaian individu, dan dialog kinerja pegawai
                  </p>
                </div>
              </div>

              {canManage && (
                <button
                  type="button"
                  onClick={() =>
                    openCreateModal({ submenu: 'dokumen-kinerja', bagian: 'pegawai' })
                  }
                  className="inline-flex min-h-[38px] shrink-0 items-center gap-1.5 rounded-lg border border-[#E5EAF1] bg-[#F8FAFC] px-3.5 text-xs font-semibold text-pintu-ink transition hover:border-pintu-primary hover:bg-white whitespace-nowrap dark:border-[#243B61] dark:bg-[#0A162B] dark:text-pintu-accent-dark dark:hover:border-pintu-accent"
                >
                  <Plus className="h-3.5 w-3.5" />
                  Tambah Tautan Pegawai
                </button>
              )}
            </div>

            {renderSmall16x9Grid(pegawaiLinks, {
              title: searchText || effectiveSelectedKategori !== 'Semua'
                ? 'Tidak ada tautan Dokumen Kinerja Pegawai yang cocok'
                : 'Belum Ada Kartu Tautan Dokumen Kinerja Pegawai',
              description:
                'Tambahkan kartu 16:9 berisi tautan OneDrive atau Google Drive agar pegawai dapat langsung mengunggah SKP dan eviden kinerja individu.',
              buttonLabel: 'Tambah Kartu Pegawai',
              bagian: 'pegawai',
              presets: PRESET_TEMPLATES.filter(
                (p) => p.submenu === 'dokumen-kinerja' && p.bagian === 'pegawai',
              ),
            })}
          </section>
        </div>
      ) : (
        <section className="rounded-2xl border border-[#E5EAF1] bg-white p-5 transition-colors duration-200 sm:p-6 dark:border-[#243B61] dark:bg-[#0F1F38]">
          <div className="mb-4 flex flex-col gap-3 border-b border-[#E5EAF1] pb-4 sm:flex-row sm:items-center sm:justify-between dark:border-[#243B61]">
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
                  Klik kartu 16:9 untuk menuju folder OneDrive, Google Drive, atau SharePoint terkait
                </p>
              </div>
            </div>

            {canManage && (
              <p className="shrink-0 text-[11px] font-medium text-slate-500 dark:text-slate-400">
                Pengelola: Admin &amp; Pelaksana SDM dan Kinerja
              </p>
            )}
          </div>

          {renderSmall16x9Grid(filteredLinks, {
            title: searchText || effectiveSelectedKategori !== 'Semua'
              ? `Tidak ada tautan ${activeMeta.label} yang sesuai pencarian`
              : `Belum Ada Kartu Tautan ${activeMeta.label}`,
            description: `Tambahkan kartu pintasan OneDrive atau Google Drive untuk submenu ${activeMeta.label} agar mudah diakses seluruh pegawai.`,
            buttonLabel: `Tambah Tautan ${activeMeta.shortLabel}`,
            presets: presetsForCurrentSubmenu,
          })}
        </section>
      )}

      {/* Modal Tambah / Ubah Kartu Tautan OneDrive / Google Drive / SharePoint */}
      <ModalShell
        open={formModalOpen}
        onClose={() => !isSaving && setFormModalOpen(false)}
        title={editingItem ? `Ubah Kartu: ${editingItem.nama}` : 'Tambah Kartu Tautan Kinerja'}
        subtitle="Simpan tautan OneDrive, Google Drive, atau SharePoint dalam kartu rasio 16:9."
        maxWidthClass="max-w-lg"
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
                      setFormKategori(preset.kategori);
                      setFormIkon(preset.ikon);
                      setFormWarna(preset.warna);
                      setFormDeskripsi(preset.deskripsi);
                    }}
                    className="rounded-lg border border-[#E5EAF1] bg-[#F8FAFC] px-2.5 py-1 text-[11px] font-medium text-slate-700 transition hover:border-pintu-primary dark:border-[#243B61] dark:bg-[#0A162B] dark:text-slate-200"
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
                className="w-full rounded-lg border border-[#E5EAF1] bg-white px-3 py-2 text-slate-900 outline-none focus:border-pintu-primary dark:border-[#243B61] dark:bg-[#0A162B] dark:text-white dark:focus:border-pintu-accent"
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
                  className="w-full rounded-lg border border-[#E5EAF1] bg-white px-3 py-2 text-slate-900 outline-none focus:border-pintu-primary dark:border-[#243B61] dark:bg-[#0A162B] dark:text-white dark:focus:border-pintu-accent"
                >
                  <option value="organisasi">Dokumen Kinerja Organisasi</option>
                  <option value="pegawai">Dokumen Kinerja Pegawai</option>
                </select>
              </div>
            ) : (
              <div>
                <label className="mb-1 block font-semibold text-slate-700 dark:text-slate-200">
                  Kategori Tautan
                </label>
                <select
                  value={formKategori}
                  onChange={(e) => setFormKategori(e.target.value as KinerjaLinkKategori)}
                  className="w-full rounded-lg border border-[#E5EAF1] bg-white px-3 py-2 text-slate-900 outline-none focus:border-pintu-primary dark:border-[#243B61] dark:bg-[#0A162B] dark:text-white dark:focus:border-pintu-accent"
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

          <div>
            <label className="mb-1 block font-semibold text-slate-700 dark:text-slate-200">
              Nama Kartu Pintasan <span className="text-rose-500">*</span>
            </label>
            <input
              type="text"
              required
              maxLength={90}
              value={formNama}
              onChange={(e) => setFormNama(e.target.value)}
              placeholder="Contoh: Folder Eviden IKU Triwulan I"
              className="w-full rounded-lg border border-[#E5EAF1] bg-white px-3 py-2 text-slate-900 outline-none focus:border-pintu-primary dark:border-[#243B61] dark:bg-[#0A162B] dark:text-white dark:focus:border-pintu-accent"
            />
          </div>

          <div>
            <label className="mb-1 block font-semibold text-slate-700 dark:text-slate-200">
              Tautan OneDrive / Google Drive / SharePoint <span className="text-rose-500">*</span>
            </label>
            <input
              type="url"
              required
              value={formUrl}
              onChange={(e) => setFormUrl(e.target.value)}
              placeholder="https://onedrive.live.com/... atau https://drive.google.com/..."
              className="w-full rounded-lg border border-[#E5EAF1] bg-white px-3 py-2 text-slate-900 outline-none focus:border-pintu-primary dark:border-[#243B61] dark:bg-[#0A162B] dark:text-white dark:focus:border-pintu-accent"
            />
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            {formSubmenu === 'dokumen-kinerja' && (
              <div>
                <label className="mb-1 block font-semibold text-slate-700 dark:text-slate-200">
                  Kategori Kinerja
                </label>
                <select
                  value={formKategori}
                  onChange={(e) => setFormKategori(e.target.value as KinerjaLinkKategori)}
                  className="w-full rounded-lg border border-[#E5EAF1] bg-white px-3 py-2 text-slate-900 outline-none focus:border-pintu-primary dark:border-[#243B61] dark:bg-[#0A162B] dark:text-white dark:focus:border-pintu-accent"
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
                className="w-full rounded-lg border border-[#E5EAF1] bg-white px-3 py-2 text-slate-900 outline-none focus:border-pintu-primary dark:border-[#243B61] dark:bg-[#0A162B] dark:text-white dark:focus:border-pintu-accent"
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
                    className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-[11px] font-medium transition ${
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
              Deskripsi Singkat (opsional)
            </label>
            <textarea
              rows={2}
              maxLength={200}
              value={formDeskripsi}
              onChange={(e) => setFormDeskripsi(e.target.value)}
              placeholder="Contoh: Unggah dokumen PDF eviden sesuai penamaan bidang masing-masing."
              className="w-full rounded-lg border border-[#E5EAF1] bg-white px-3 py-2 text-slate-900 outline-none focus:border-pintu-primary dark:border-[#243B61] dark:bg-[#0A162B] dark:text-white dark:focus:border-pintu-accent"
            />
          </div>

          <label className="flex cursor-pointer items-center gap-2 rounded-lg border border-[#E5EAF1] bg-[#F8FAFC] px-3 py-2.5 dark:border-[#243B61] dark:bg-[#0A162B]">
            <input
              type="checkbox"
              checked={formAktif}
              onChange={(e) => setFormAktif(e.target.checked)}
              className="h-4 w-4 rounded border-slate-300 text-pintu-primary focus:ring-pintu-primary"
            />
            <span className="font-medium text-slate-700 dark:text-slate-200">
              Aktif dan tampilkan kartu ini untuk seluruh pegawai internal
            </span>
          </label>

          <div className="flex justify-end gap-2 border-t border-[#E5EAF1] pt-3 dark:border-[#243B61]">
            <button
              type="button"
              disabled={isSaving}
              onClick={() => setFormModalOpen(false)}
              className="min-h-[38px] rounded-lg border border-[#E5EAF1] px-4 font-semibold text-slate-600 transition hover:bg-slate-50 dark:border-[#243B61] dark:text-slate-300 dark:hover:bg-[#152A4A]"
            >
              Batal
            </button>
            <button
              type="submit"
              disabled={isSaving}
              className="min-h-[38px] rounded-lg bg-pintu-primary px-4 font-semibold text-pintu-on-primary transition hover:bg-pintu-secondary disabled:opacity-50"
            >
              {isSaving ? 'Menyimpan...' : editingItem ? 'Simpan Perubahan' : 'Tambahkan Kartu'}
            </button>
          </div>
        </form>
      </ModalShell>

      {/* Modal Konfirmasi Hapus */}
      <ModalShell
        open={Boolean(deleteTarget)}
        onClose={() => !isSaving && setDeleteTarget(null)}
        title="Hapus Kartu Tautan Kinerja"
        maxWidthClass="max-w-md"
      >
        <div className="space-y-4 text-xs">
          <p className="leading-relaxed text-slate-600 dark:text-slate-300">
            Apakah Anda yakin ingin menghapus kartu pintasan{' '}
            <strong className="text-slate-900 dark:text-white">"{deleteTarget?.nama}"</strong>? Folder asli di
            OneDrive / Google Drive tidak akan terhapus, hanya pintasan pada menu Manajemen Kinerja PINTU.
          </p>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              disabled={isSaving}
              onClick={() => setDeleteTarget(null)}
              className="min-h-[38px] rounded-lg border border-[#E5EAF1] px-4 font-semibold text-slate-600 transition hover:bg-slate-50 dark:border-[#243B61] dark:text-slate-300 dark:hover:bg-[#152A4A]"
            >
              Batal
            </button>
            <button
              type="button"
              disabled={isSaving}
              onClick={() => void handleConfirmDelete()}
              className="min-h-[38px] rounded-lg bg-rose-600 px-4 font-semibold text-white transition hover:bg-rose-700 disabled:opacity-50"
            >
              {isSaving ? 'Menghapus...' : 'Ya, Hapus Kartu'}
            </button>
          </div>
        </div>
      </ModalShell>
    </div>
  );
};

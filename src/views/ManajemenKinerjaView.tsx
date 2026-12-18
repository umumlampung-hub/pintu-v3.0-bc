import React, { useMemo, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  Eye,
  EyeOff,
  FolderUp,
  GripVertical,
  Pencil,
  Plus,
  Search,
  Target,
  Trash2,
  X,
} from 'lucide-react';
import { ModalShell } from '../components/CommonUI';
import { usePintu } from '../context/PintuContext';
import type {
  KinerjaLinkKategori,
  KinerjaSharepointLink,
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
  'Referensi & Template',
  'Lainnya',
];

const KINERJA_PRESET_TEMPLATES: Array<{
  label: string;
  nama: string;
  kategori: KinerjaLinkKategori;
  ikon: PortalAppIconKey;
  warna: PortalAppColorKey;
  deskripsi: string;
}> = [
  {
    label: 'Folder Eviden IKU',
    nama: 'Unggah Eviden Capaian IKU',
    kategori: 'Eviden IKU',
    ikon: 'bar-chart',
    warna: 'blue',
    deskripsi: 'Folder SharePoint untuk mengunggah bukti dukung capaian IKU triwulanan.',
  },
  {
    label: 'Folder SKP & e-Kinerja',
    nama: 'Dokumen SKP & Penilaian Kinerja',
    kategori: 'SKP & e-Kinerja',
    ikon: 'users',
    warna: 'emerald',
    deskripsi: 'Ruang unggah dokumen SKP, evaluasi berkala, dan eviden kinerja pegawai.',
  },
  {
    label: 'Perjanjian Kinerja',
    nama: 'Perjanjian Kinerja & Adendum',
    kategori: 'Perjanjian Kinerja',
    ikon: 'file-text',
    warna: 'amber',
    deskripsi: 'Arsip dan unggah dokumen Perjanjian Kinerja Kemenkeu-Three & Four.',
  },
  {
    label: 'Laporan & Dialog Kinerja',
    nama: 'Bahan Dialog & Laporan Kinerja',
    kategori: 'Laporan Kinerja',
    ikon: 'briefcase',
    warna: 'indigo',
    deskripsi: 'Folder unggah materi Dialog Kinerja Organisasi (DKO) dan laporan capaian.',
  },
];

function getHostnameLabel(rawUrl: string): string {
  try {
    const parsed = new URL(rawUrl);
    return parsed.hostname.replace(/^www\./i, '');
  } catch {
    return 'SharePoint';
  }
}

export const ManajemenKinerjaView: React.FC = () => {
  const { snapshot, currentUser, performAction, notify } = usePintu();
  const canManage = canManageKinerjaLinks(currentUser);
  const allLinks = snapshot.config.kinerjaLinks || [];

  const [searchText, setSearchText] = useState('');
  const [selectedKategori, setSelectedKategori] = useState<'Semua' | KinerjaLinkKategori>('Semua');
  const [showInactive, setShowInactive] = useState(false);

  const [draggingId, setDraggingId] = useState<string | null>(null);
  const [dragOverId, setDragOverId] = useState<string | null>(null);

  const [formModalOpen, setFormModalOpen] = useState(false);
  const [editingItem, setEditingItem] = useState<KinerjaSharepointLink | null>(null);
  const [formNama, setFormNama] = useState('');
  const [formUrl, setFormUrl] = useState('');
  const [formKategori, setFormKategori] = useState<KinerjaLinkKategori>('Eviden IKU');
  const [formDeskripsi, setFormDeskripsi] = useState('');
  const [formIkon, setFormIkon] = useState<PortalAppIconKey>('auto');
  const [formWarna, setFormWarna] = useState<PortalAppColorKey>('auto');
  const [formAktif, setFormAktif] = useState(true);
  const [isSaving, setIsSaving] = useState(false);

  const [deleteTarget, setDeleteTarget] = useState<KinerjaSharepointLink | null>(null);

  const inactiveCount = useMemo(
    () => allLinks.filter((item) => item.aktif === false).length,
    [allLinks],
  );

  const baseVisibleLinks = useMemo(
    () =>
      allLinks.filter((item) => {
        if (!item) return false;
        if (item.aktif !== false) return true;
        return canManage && showInactive;
      }),
    [allLinks, canManage, showInactive],
  );

  const availableCategories = useMemo(() => {
    const used = new Set(baseVisibleLinks.map((item) => item.kategori));
    return KINERJA_KATEGORI_LIST.filter((kat) => used.has(kat));
  }, [baseVisibleLinks]);

  const filteredLinks = useMemo(() => {
    const q = searchText.trim().toLowerCase();
    return baseVisibleLinks.filter((item) => {
      if (selectedKategori !== 'Semua' && item.kategori !== selectedKategori) return false;
      if (!q) return true;
      return (
        item.nama.toLowerCase().includes(q) ||
        item.kategori.toLowerCase().includes(q) ||
        item.deskripsi.toLowerCase().includes(q) ||
        item.url.toLowerCase().includes(q)
      );
    });
  }, [baseVisibleLinks, selectedKategori, searchText]);

  const canReorder = Boolean(
    canManage && !searchText.trim() && selectedKategori === 'Semua' && allLinks.length > 1,
  );

  const saveLinksList = async (nextList: KinerjaSharepointLink[], successMsg: string) => {
    setIsSaving(true);
    try {
      await performAction('updateConfig', { kinerjaLinks: nextList });
      notify('success', successMsg);
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Gagal menyimpan daftar kartu SharePoint.');
      throw err;
    } finally {
      setIsSaving(false);
    }
  };

  const openCreateModal = (preset?: (typeof KINERJA_PRESET_TEMPLATES)[number]) => {
    setEditingItem(null);
    setFormNama(preset ? preset.nama : '');
    setFormUrl('');
    setFormKategori(preset ? preset.kategori : 'Eviden IKU');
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
      notify('error', 'Nama kartu dan tautan SharePoint wajib diisi.');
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
      notify('error', 'Tautan SharePoint harus diawali https:// atau http:// yang valid.');
      return;
    }

    const entry: KinerjaSharepointLink = {
      id: editingItem ? editingItem.id : `KNR-${Date.now()}`,
      nama: cleanNama,
      url: validatedUrl,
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
      // handled in saveLinksList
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
      // handled
    }
  };

  const handleMoveItem = async (id: string, direction: 'prev' | 'next') => {
    const idx = allLinks.findIndex((it) => it.id === id);
    if (idx === -1) return;
    const targetIdx = direction === 'prev' ? idx - 1 : idx + 1;
    if (targetIdx < 0 || targetIdx >= allLinks.length) return;
    const nextList = [...allLinks];
    const [moved] = nextList.splice(idx, 1);
    nextList.splice(targetIdx, 0, moved);
    try {
      await saveLinksList(nextList, 'Urutan kartu Manajemen Kinerja berhasil diperbarui.');
    } catch {
      // handled
    }
  };

  const handleDropReorder = async (targetId: string) => {
    if (!canReorder || !draggingId || draggingId === targetId) {
      setDraggingId(null);
      setDragOverId(null);
      return;
    }
    const reordered = reorderPortalAppsList(allLinks, draggingId, targetId);
    setDraggingId(null);
    setDragOverId(null);
    try {
      await saveLinksList(reordered, 'Urutan kartu Manajemen Kinerja berhasil diperbarui.');
    } catch {
      // handled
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
      // handled
    }
  };

  return (
    <div className="space-y-5">
      {/* Header Page */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0">
          <h1 className="flex items-center gap-2 font-display text-lg font-bold text-slate-900 sm:text-xl dark:text-white">
            <Target className="h-5 w-5 shrink-0 text-pintu-ink dark:text-pintu-accent-dark" />
            Manajemen Kinerja
          </h1>
          <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
            Pintasan folder SharePoint untuk mengunggah eviden capaian IKU, SKP, dan dokumen kinerja pegawai
          </p>
        </div>

        {canManage && (
          <div className="flex flex-wrap items-center gap-2">
            {inactiveCount > 0 && (
              <button
                type="button"
                onClick={() => setShowInactive((v) => !v)}
                className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-[#E5EAF1] bg-white px-3 text-xs font-semibold text-slate-700 transition hover:bg-slate-50 dark:border-[#243B61] dark:bg-[#0F1F38] dark:text-slate-200 dark:hover:bg-[#152A4A]"
              >
                {showInactive ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                {showInactive ? 'Sembunyikan Nonaktif' : `Tampilkan Nonaktif (${inactiveCount})`}
              </button>
            )}
            <button
              type="button"
              onClick={() => openCreateModal()}
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg bg-pintu-primary px-4 text-xs font-semibold text-pintu-on-primary shadow-xs transition hover:bg-pintu-secondary active:scale-[0.98]"
            >
              <Plus className="h-4 w-4 text-pintu-accent" />
              Tambah Kartu SharePoint
            </button>
          </div>
        )}
      </div>

      {/* Panduan Ringkas Unggah SharePoint */}
      <div className="flex flex-col gap-2 rounded-xl border border-[#E5EAF1] bg-white p-4 transition-colors duration-200 sm:flex-row sm:items-center sm:justify-between dark:border-[#243B61] dark:bg-[#0F1F38]">
        <div className="flex items-start gap-3">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-pintu-primary/10 text-pintu-ink dark:bg-pintu-accent/15 dark:text-pintu-accent-dark">
            <FolderUp className="h-4.5 w-4.5" />
          </div>
          <div className="min-w-0 text-xs">
            <p className="font-semibold text-slate-900 dark:text-slate-100">
              Akses Folder Unggah Dokumen Kinerja di SharePoint
            </p>
            <p className="mt-0.5 leading-relaxed text-slate-600 dark:text-slate-300">
              Klik salah satu kartu pintasan untuk membuka tautan SharePoint di tab baru. Gunakan akun Microsoft 365
              Kementerian Keuangan apabila diminta autentikasi saat mengunggah dokumen.
            </p>
          </div>
        </div>
        {canManage && (
          <p className="shrink-0 text-[11px] font-medium text-slate-500 dark:text-slate-400">
            Pengelola: Admin &amp; Pelaksana SDM dan Kinerja
          </p>
        )}
      </div>

      {/* Filter & Search Bar */}
      {baseVisibleLinks.length > 0 && (
        <div className="flex flex-col gap-3 rounded-xl border border-[#E5EAF1] bg-white p-3.5 transition-colors duration-200 sm:flex-row sm:items-center sm:justify-between dark:border-[#243B61] dark:bg-[#0F1F38]">
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => setSelectedKategori('Semua')}
              className={`min-h-[34px] rounded-lg px-3 text-xs font-semibold transition ${
                selectedKategori === 'Semua'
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
                className={`min-h-[34px] rounded-lg px-3 text-xs font-semibold transition ${
                  selectedKategori === kat
                    ? 'bg-pintu-primary text-pintu-on-primary dark:bg-pintu-accent dark:text-pintu-on-accent'
                    : 'bg-[#F3F5F9] text-slate-700 hover:bg-slate-200/70 dark:bg-[#0A162B] dark:text-slate-300 dark:hover:bg-[#152A4A]'
                }`}
              >
                {kat}
              </button>
            ))}
          </div>

          <div className="relative w-full sm:w-64">
            <Search className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={searchText}
              onChange={(e) => setSearchText(e.target.value)}
              placeholder="Cari folder atau dokumen..."
              aria-label="Cari kartu manajemen kinerja"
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
        </div>
      )}

      {/* Grid Kartu SharePoint */}
      {baseVisibleLinks.length === 0 ? (
        <div className="rounded-xl border border-dashed border-[#E5EAF1] bg-white p-6 transition-colors duration-200 sm:p-8 dark:border-[#243B61] dark:bg-[#0F1F38]">
          <div className="mx-auto max-w-xl text-center">
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-pintu-primary/10 text-pintu-ink dark:bg-pintu-accent/15 dark:text-pintu-accent-dark">
              <Target className="h-6 w-6" />
            </div>
            <h2 className="mt-3 font-display text-base font-bold text-slate-900 dark:text-white">
              Belum Ada Kartu Tautan SharePoint
            </h2>
            <p className="mt-1 text-xs leading-relaxed text-slate-500 dark:text-slate-300">
              {canManage
                ? 'Tambahkan pintasan folder SharePoint atau OneDrive agar pegawai dapat langsung menuju lokasi unggah eviden IKU, SKP, dan dokumen kinerja lainnya.'
                : 'Daftar pintasan folder SharePoint kinerja belum ditambahkan oleh Admin atau Pelaksana SDM dan Kinerja.'}
            </p>
            {canManage && (
              <div className="mt-5 space-y-3">
                <button
                  type="button"
                  onClick={() => openCreateModal()}
                  className="inline-flex min-h-[42px] items-center gap-2 rounded-lg bg-pintu-primary px-4 text-xs font-semibold text-pintu-on-primary shadow-xs transition hover:bg-pintu-secondary"
                >
                  <Plus className="h-4 w-4 text-pintu-accent" />
                  Tambah Kartu SharePoint Pertama
                </button>
                <div className="pt-2">
                  <p className="mb-2 text-[11px] font-medium text-slate-500 dark:text-slate-400">
                    Atau gunakan templat cepat:
                  </p>
                  <div className="flex flex-wrap justify-center gap-2">
                    {KINERJA_PRESET_TEMPLATES.map((preset) => (
                      <button
                        key={preset.label}
                        type="button"
                        onClick={() => openCreateModal(preset)}
                        className="min-h-[34px] rounded-lg border border-[#E5EAF1] bg-[#F8FAFC] px-3 text-[11px] font-semibold text-slate-700 transition hover:border-pintu-primary hover:text-pintu-ink dark:border-[#243B61] dark:bg-[#0A162B] dark:text-slate-200 dark:hover:border-pintu-accent"
                      >
                        + {preset.label}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      ) : filteredLinks.length === 0 ? (
        <div className="rounded-xl border border-dashed border-[#E5EAF1] bg-white py-10 text-center text-xs text-slate-500 dark:border-[#243B61] dark:bg-[#0F1F38] dark:text-slate-300">
          Tidak ada kartu tautan kinerja yang sesuai dengan filter atau pencarian Anda.
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {filteredLinks.map((item) => {
            const Icon = resolvePortalAppIcon(item.ikon, item.kategori);
            const theme = resolvePortalAppTheme(item.warna, item.kategori);
            const hostLabel = getHostnameLabel(item.url);
            const isInactive = item.aktif === false;
            const isDragging = draggingId === item.id;
            const isDragTarget = dragOverId === item.id && draggingId && draggingId !== item.id;
            const fullIdx = allLinks.findIndex((it) => it.id === item.id);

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
                  if (!canReorder) return;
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
                  void handleDropReorder(item.id);
                }}
                onDragEnd={() => {
                  setDraggingId(null);
                  setDragOverId(null);
                }}
                className={`group flex flex-col justify-between rounded-xl border transition duration-150 motion-safe:hover:-translate-y-0.5 ${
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
                  className="flex flex-1 items-start justify-between gap-3 p-4"
                >
                  <div className="flex min-w-0 flex-1 items-start gap-3">
                    {canReorder && (
                      <span
                        title="Seret kartu untuk mengubah urutan"
                        className="mt-2 hidden shrink-0 cursor-grab text-slate-400/75 transition group-hover:text-slate-600 active:cursor-grabbing sm:inline-flex dark:text-slate-400 dark:group-hover:text-slate-200"
                      >
                        <GripVertical className="h-4 w-4" />
                      </span>
                    )}
                    <div
                      className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl transition-transform duration-150 motion-safe:group-hover:scale-105 ${theme.iconBoxClass}`}
                    >
                      <Icon className="h-5 w-5" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <p
                        className={`text-sm font-bold leading-snug text-slate-900 transition-colors dark:text-slate-100 ${theme.titleHoverClass}`}
                      >
                        {item.nama}
                      </p>
                      <p className={`mt-0.5 truncate text-[11px] font-medium ${theme.metaTextClass}`}>
                        {item.kategori} · {hostLabel}
                        {isInactive ? ' · Nonaktif' : ''}
                      </p>
                      {item.deskripsi && (
                        <p className="mt-1.5 line-clamp-2 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
                          {item.deskripsi}
                        </p>
                      )}
                    </div>
                  </div>
                  <ExternalLink
                    className={`mt-0.5 h-4 w-4 shrink-0 transition-transform duration-150 group-hover:translate-x-0.5 group-hover:-translate-y-0.5 ${theme.externalIconClass}`}
                  />
                </a>

                {canManage && (
                  <div className="flex items-center justify-between gap-2 border-t border-slate-200/70 px-3.5 py-2 text-[11px] dark:border-white/10">
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        disabled={isSaving || fullIdx <= 0}
                        onClick={() => void handleMoveItem(item.id, 'prev')}
                        title="Geser lebih awal"
                        aria-label={`Geser ${item.nama} ke kiri`}
                        className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-600 transition hover:bg-white/80 disabled:opacity-35 dark:text-slate-300 dark:hover:bg-white/10"
                      >
                        <ChevronLeft className="h-4 w-4" />
                      </button>
                      <button
                        type="button"
                        disabled={isSaving || fullIdx === -1 || fullIdx >= allLinks.length - 1}
                        onClick={() => void handleMoveItem(item.id, 'next')}
                        title="Geser lebih akhir"
                        aria-label={`Geser ${item.nama} ke kanan`}
                        className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-600 transition hover:bg-white/80 disabled:opacity-35 dark:text-slate-300 dark:hover:bg-white/10"
                      >
                        <ChevronRight className="h-4 w-4" />
                      </button>
                      <button
                        type="button"
                        disabled={isSaving}
                        onClick={() => void handleToggleAktif(item)}
                        title={isInactive ? 'Aktifkan kartu' : 'Nonaktifkan (sembunyikan)'}
                        className="inline-flex h-8 items-center gap-1 rounded-lg px-2 font-medium text-slate-600 transition hover:bg-white/80 disabled:opacity-40 dark:text-slate-300 dark:hover:bg-white/10"
                      >
                        {isInactive ? <Eye className="h-3.5 w-3.5" /> : <EyeOff className="h-3.5 w-3.5" />}
                        <span>{isInactive ? 'Aktifkan' : 'Sembunyikan'}</span>
                      </button>
                    </div>

                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        disabled={isSaving}
                        onClick={() => openEditModal(item)}
                        className="inline-flex h-8 items-center gap-1 rounded-lg px-2.5 font-semibold text-pintu-ink transition hover:bg-white/80 disabled:opacity-40 dark:text-pintu-accent-dark dark:hover:bg-white/10"
                      >
                        <Pencil className="h-3.5 w-3.5" />
                        Ubah
                      </button>
                      <button
                        type="button"
                        disabled={isSaving}
                        onClick={() => setDeleteTarget(item)}
                        className="inline-flex h-8 items-center gap-1 rounded-lg px-2.5 font-semibold text-rose-600 transition hover:bg-rose-50 disabled:opacity-40 dark:text-rose-300 dark:hover:bg-rose-950/50"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                        Hapus
                      </button>
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* Modal Tambah / Ubah Kartu Tautan SharePoint */}
      <ModalShell
        open={formModalOpen}
        onClose={() => !isSaving && setFormModalOpen(false)}
        title={editingItem ? `Ubah Kartu: ${editingItem.nama}` : 'Tambah Kartu Tautan SharePoint'}
        subtitle="Kelola pintasan folder SharePoint / OneDrive pada menu Manajemen Kinerja."
        maxWidthClass="max-w-lg"
      >
        <form onSubmit={handleSubmitForm} className="space-y-3.5 text-xs">
          {!editingItem && (
            <div className="space-y-1.5">
              <p className="text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                Templat Cepat (opsional):
              </p>
              <div className="flex flex-wrap gap-1.5">
                {KINERJA_PRESET_TEMPLATES.map((preset) => (
                  <button
                    key={preset.label}
                    type="button"
                    onClick={() => {
                      setFormNama(preset.nama);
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
              placeholder="Contoh: Unggah Eviden IKU Triwulan I"
              className="w-full rounded-lg border border-[#E5EAF1] bg-white px-3 py-2 text-slate-900 outline-none focus:border-pintu-primary dark:border-[#243B61] dark:bg-[#0A162B] dark:text-white dark:focus:border-pintu-accent"
            />
          </div>

          <div>
            <label className="mb-1 block font-semibold text-slate-700 dark:text-slate-200">
              Tautan SharePoint / OneDrive <span className="text-rose-500">*</span>
            </label>
            <input
              type="url"
              required
              value={formUrl}
              onChange={(e) => setFormUrl(e.target.value)}
              placeholder="https://kemenkeugoid.sharepoint.com/..."
              className="w-full rounded-lg border border-[#E5EAF1] bg-white px-3 py-2 text-slate-900 outline-none focus:border-pintu-primary dark:border-[#243B61] dark:bg-[#0A162B] dark:text-white dark:focus:border-pintu-accent"
            />
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block font-semibold text-slate-700 dark:text-slate-200">Kategori Kinerja</label>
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

            <div>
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
              Deskripsi / Petunjuk Unggah (opsional)
            </label>
            <textarea
              rows={2}
              maxLength={200}
              value={formDeskripsi}
              onChange={(e) => setFormDeskripsi(e.target.value)}
              placeholder="Contoh: Unggah PDF eviden IKU sesuai format penamaan bidang masing-masing."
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
        title="Hapus Kartu Tautan SharePoint"
        maxWidthClass="max-w-md"
      >
        <div className="space-y-4 text-xs">
          <p className="leading-relaxed text-slate-600 dark:text-slate-300">
            Apakah Anda yakin ingin menghapus kartu pintasan{' '}
            <strong className="text-slate-900 dark:text-white">"{deleteTarget?.nama}"</strong>? Folder asli di
            SharePoint tidak akan terhapus, hanya pintasan pada menu Manajemen Kinerja PINTU.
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

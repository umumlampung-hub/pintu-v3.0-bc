import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Bell,
  BellRing,
  Calendar,
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  Info,
  LayoutGrid,
  Link2,
  List,
  Megaphone,
  Paperclip,
  Pencil,
  Pin,
  PinOff,
  Plus,
  Search,
  Settings2,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import { ModalShell, PaginationControls } from './CommonUI';
import type { PengumumanItem, PengumumanKategori } from '../types/pintu';
import { formatTanggalIndo, getTodayWib, paginateList } from '../utils/formatters';
import {
  getPengumumanKategoriStyle,
  getPengumumanStatusTayang,
  isPengumumanAktifSekarang,
  normalizePengumumanKategori,
  PENGUMUMAN_KATEGORI_LIST,
  sanitizePengumumanUrl,
  sortPengumumanList,
} from '../utils/pengumuman';

export interface PengumumanFormPayload {
  pengumumanId?: string;
  judul: string;
  isi: string;
  kategori: PengumumanKategori;
  tanggalMulai: string;
  tanggalSelesai?: string;
  disematkan: boolean;
  tautanLampiran?: string;
  labelLampiran?: string;
  aktif: boolean;
  kirimNotifikasi: boolean;
}

interface PengumumanCardProps {
  pengumumanList: PengumumanItem[];
  isSekelik: boolean;
  canManage: boolean;
  compact?: boolean;
  pendingFocusRecordId?: string;
  onClearFocusRecordId?: () => void;
  onCreate: (payload: PengumumanFormPayload) => Promise<void>;
  onUpdate: (payload: Partial<PengumumanFormPayload> & { pengumumanId: string }) => Promise<void>;
  onDelete: (pengumumanId: string) => Promise<void>;
}

function getKategoriIcon(kategori: PengumumanKategori): React.FC<{ className?: string }> {
  switch (normalizePengumumanKategori(kategori)) {
    case 'Urgent':
      return AlertTriangle;
    case 'Himbauan':
      return BellRing;
    case 'Agenda Penting':
      return Calendar;
    case 'Info Kepegawaian':
      return Users;
    case 'Informasi Layanan':
      return Info;
    default:
      return Megaphone;
  }
}

export const PengumumanCard: React.FC<PengumumanCardProps> = ({
  pengumumanList,
  isSekelik,
  canManage,
  compact = false,
  pendingFocusRecordId = '',
  onClearFocusRecordId,
  onCreate,
  onUpdate,
  onDelete,
}) => {
  const today = getTodayWib();
  const [viewMode, setViewMode] = useState<'carousel' | 'ringkas'>('carousel');
  const [selectedCategoryFilter, setSelectedCategoryFilter] = useState<'Semua' | PengumumanKategori>('Semua');
  const webCarouselRef = useRef<HTMLDivElement | null>(null);
  const [detailItem, setDetailItem] = useState<PengumumanItem | null>(null);
  const [archiveModalOpen, setArchiveModalOpen] = useState(false);
  const [archiveFilter, setArchiveFilter] = useState<'tayang' | 'semua' | 'sematkan'>('tayang');
  const [archiveCategoryFilter, setArchiveCategoryFilter] = useState<'Semua' | PengumumanKategori>('Semua');
  const [archiveSearch, setArchiveSearch] = useState('');
  const [archivePage, setArchivePage] = useState(1);

  // Form Buat / Edit
  const [formModalOpen, setFormModalOpen] = useState(false);
  const [editingItem, setEditingItem] = useState<PengumumanItem | null>(null);
  const [formJudul, setFormJudul] = useState('');
  const [formIsi, setFormIsi] = useState('');
  const [formKategori, setFormKategori] = useState<PengumumanKategori>('Pengumuman Resmi');
  const [formMulai, setFormMulai] = useState(today);
  const [formSelesai, setFormSelesai] = useState('');
  const [formPin, setFormPin] = useState(false);
  const [formLampiranUrl, setFormLampiranUrl] = useState('');
  const [formLampiranLabel, setFormLampiranLabel] = useState('');
  const [formAktif, setFormAktif] = useState(true);
  const [formKirimNotif, setFormKirimNotif] = useState(true);
  const [formSaving, setFormSaving] = useState(false);
  const [formError, setFormError] = useState('');

  const allSorted = useMemo(() => sortPengumumanList(pengumumanList || []), [pengumumanList]);

  const activeItems = useMemo(
    () => allSorted.filter((item) => isPengumumanAktifSekarang(item, today)),
    [allSorted, today],
  );

  const activeCategoryCounts = useMemo(() => {
    const counts: Record<PengumumanKategori, number> = {
      'Pengumuman Resmi': 0,
      Himbauan: 0,
      'Agenda Penting': 0,
      'Info Kepegawaian': 0,
      'Informasi Layanan': 0,
      Urgent: 0,
      Pengumuman: 0,
    };
    for (const item of activeItems) {
      const norm = normalizePengumumanKategori(item.kategori);
      counts[norm] = (counts[norm] || 0) + 1;
    }
    return counts;
  }, [activeItems]);

  const filteredActiveItems = useMemo(() => {
    if (selectedCategoryFilter === 'Semua') return activeItems;
    return activeItems.filter(
      (item) => normalizePengumumanKategori(item.kategori) === selectedCategoryFilter,
    );
  }, [activeItems, selectedCategoryFilter]);

  useEffect(() => {
    if (webCarouselRef.current) {
      webCarouselRef.current.scrollTo({ left: 0, behavior: 'smooth' });
    }
  }, [selectedCategoryFilter]);

  // Deep-link otomatis saat notifikasi in-app atau web push diklik (hanya pada instance yang tampil di viewport)
  useEffect(() => {
    if (isSekelik || !pendingFocusRecordId) return;
    const isDesktopViewport =
      typeof window !== 'undefined' && typeof window.matchMedia === 'function'
        ? window.matchMedia('(min-width: 1024px)').matches
        : true;
    const isThisInstanceVisible = compact ? !isDesktopViewport : isDesktopViewport;
    if (!isThisInstanceVisible) return;
    const matched = allSorted.find((p) => p.pengumumanId === pendingFocusRecordId);
    if (matched) {
      setDetailItem(matched);
      onClearFocusRecordId?.();
    }
  }, [isSekelik, compact, pendingFocusRecordId, allSorted, onClearFocusRecordId]);

  const filteredArchive = useMemo(() => {
    const q = archiveSearch.trim().toLowerCase();
    return allSorted.filter((item) => {
      if (archiveFilter === 'tayang' && !isPengumumanAktifSekarang(item, today)) return false;
      if (archiveFilter === 'sematkan' && !item.disematkan) return false;
      const normKat = normalizePengumumanKategori(item.kategori);
      if (archiveCategoryFilter !== 'Semua' && normKat !== archiveCategoryFilter) return false;
      if (!q) return true;
      return (
        item.judul.toLowerCase().includes(q) ||
        item.isi.toLowerCase().includes(q) ||
        normKat.toLowerCase().includes(q) ||
        item.dibuatOlehNama.toLowerCase().includes(q)
      );
    });
  }, [allSorted, archiveFilter, archiveCategoryFilter, archiveSearch, today]);

  const pagedArchive = paginateList(filteredArchive, archivePage, 10);

  useEffect(() => {
    setArchivePage(1);
  }, [archiveFilter, archiveCategoryFilter, archiveSearch, archiveModalOpen]);

  if (isSekelik) {
    return null;
  }

  if (activeItems.length === 0 && !canManage) {
    return null;
  }

  const openCreateForm = () => {
    setEditingItem(null);
    setFormJudul('');
    setFormIsi('');
    setFormKategori('Pengumuman Resmi');
    setFormMulai(getTodayWib());
    setFormSelesai('');
    setFormPin(false);
    setFormLampiranUrl('');
    setFormLampiranLabel('');
    setFormAktif(true);
    setFormKirimNotif(true);
    setFormError('');
    setFormModalOpen(true);
  };

  const openEditForm = (item: PengumumanItem) => {
    setEditingItem(item);
    setFormJudul(item.judul);
    setFormIsi(item.isi);
    setFormKategori(normalizePengumumanKategori(item.kategori));
    setFormMulai(item.tanggalMulai || getTodayWib());
    setFormSelesai(item.tanggalSelesai || '');
    setFormPin(Boolean(item.disematkan));
    setFormLampiranUrl(item.tautanLampiran || '');
    setFormLampiranLabel(item.labelLampiran || '');
    setFormAktif(item.aktif !== false);
    setFormKirimNotif(false);
    setFormError('');
    setFormModalOpen(true);
  };

  const handleSubmitForm = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError('');
    const judul = formJudul.trim();
    const isi = formIsi.trim();
    if (!judul) {
      setFormError('Judul pengumuman wajib diisi.');
      return;
    }
    if (!isi) {
      setFormError('Isi pengumuman atau himbauan wajib diisi.');
      return;
    }
    if (formSelesai && formSelesai < formMulai) {
      setFormError('Tanggal berakhir tayang tidak boleh lebih awal dari tanggal mulai.');
      return;
    }
    const rawLink = formLampiranUrl.trim();
    let safeLink: string | undefined;
    if (rawLink) {
      safeLink = sanitizePengumumanUrl(rawLink);
      if (!safeLink) {
        setFormError('Tautan lampiran harus diawali https:// atau http:// yang valid.');
        return;
      }
    }

    setFormSaving(true);
    try {
      if (editingItem) {
        await onUpdate({
          pengumumanId: editingItem.pengumumanId,
          judul,
          isi,
          kategori: formKategori,
          tanggalMulai: formMulai,
          tanggalSelesai: formSelesai.trim(),
          disematkan: formPin,
          tautanLampiran: safeLink || '',
          labelLampiran: formLampiranLabel.trim(),
          aktif: formAktif,
          kirimNotifikasi: formKirimNotif,
        });
      } else {
        await onCreate({
          judul,
          isi,
          kategori: formKategori,
          tanggalMulai: formMulai,
          tanggalSelesai: formSelesai.trim() || undefined,
          disematkan: formPin,
          tautanLampiran: safeLink,
          labelLampiran: formLampiranLabel.trim() || undefined,
          aktif: formAktif,
          kirimNotifikasi: formKirimNotif,
        });
      }
      setFormModalOpen(false);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Gagal menyimpan pengumuman.');
    } finally {
      setFormSaving(false);
    }
  };

  const handleTogglePin = async (item: PengumumanItem) => {
    await onUpdate({
      pengumumanId: item.pengumumanId,
      disematkan: !item.disematkan,
    });
    if (detailItem?.pengumumanId === item.pengumumanId) {
      setDetailItem({ ...item, disematkan: !item.disematkan });
    }
  };

  const handleDelete = async (item: PengumumanItem) => {
    await onDelete(item.pengumumanId);
    if (detailItem?.pengumumanId === item.pengumumanId) {
      setDetailItem(null);
    }
  };

  const scrollWebCarousel = (direction: -1 | 1) => {
    const el = webCarouselRef.current;
    if (!el) return;
    const step = Math.max(256, Math.floor(el.clientWidth * 0.72));
    el.scrollBy({ left: direction * step, behavior: 'smooth' });
  };

  const detailSafeUrl = detailItem ? sanitizePengumumanUrl(detailItem.tautanLampiran) : '';
  const detailActiveIdx = detailItem
    ? filteredActiveItems.findIndex((p) => p.pengumumanId === detailItem.pengumumanId)
    : -1;

  return (
    <>
      {compact ? (
        <section className="space-y-2.5">
          {/* PWA Header Row (Agenda Hari Ini Style) */}
          <div className="flex items-center justify-between gap-2">
            <h3 className="font-display text-base font-bold whitespace-nowrap text-slate-900 dark:text-slate-100">
              Pengumuman ({activeItems.length})
            </h3>
            <div className="flex shrink-0 items-center gap-1.5">
              {filteredActiveItems.length > 1 && (
                <button
                  type="button"
                  onClick={() => setViewMode((v) => (v === 'carousel' ? 'ringkas' : 'carousel'))}
                  aria-label={viewMode === 'carousel' ? 'Tampilan daftar ringkas' : 'Tampilan kartu carousel'}
                  title={viewMode === 'carousel' ? 'Ubah ke daftar ringkas' : 'Ubah ke kartu carousel'}
                  className="inline-flex h-[34px] w-[34px] shrink-0 items-center justify-center rounded-lg border border-[#E5EAF1] bg-white text-slate-700 transition active:scale-[0.98] dark:border-[#243B61] dark:bg-[#0F1F38] dark:text-slate-200 dark:hover:bg-[#152A4A]"
                >
                  {viewMode === 'carousel' ? (
                    <List className="h-4 w-4 shrink-0" />
                  ) : (
                    <LayoutGrid className="h-4 w-4 shrink-0" />
                  )}
                </button>
              )}
              {allSorted.length > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    setArchiveFilter(activeItems.length > 0 ? 'tayang' : 'semua');
                    setArchiveCategoryFilter(selectedCategoryFilter);
                    setArchiveModalOpen(true);
                  }}
                  className="inline-flex h-[34px] shrink-0 items-center gap-1 rounded-lg border border-[#E5EAF1] bg-white px-2.5 text-[11px] font-semibold whitespace-nowrap text-pintu-ink transition active:scale-[0.98] dark:border-[#243B61] dark:bg-[#0F1F38] dark:text-pintu-accent-dark dark:hover:bg-[#152A4A]"
                >
                  {canManage && <Settings2 className="h-3.5 w-3.5 shrink-0" />}
                  {canManage ? 'Kelola' : `Semua (${allSorted.length})`}
                </button>
              )}
              {canManage && (
                <button
                  type="button"
                  onClick={openCreateForm}
                  className="inline-flex h-[34px] shrink-0 items-center gap-1 rounded-lg bg-pintu-primary px-2.5 text-[11px] font-semibold whitespace-nowrap text-pintu-on-primary transition active:scale-[0.98]"
                >
                  <Plus className="h-3.5 w-3.5 shrink-0 text-pintu-accent" />
                  Buat
                </button>
              )}
            </div>
          </div>

          {/* Horizontal Swipeable Category Filter Bar */}
          {activeItems.length > 0 && (
            <div
              className="-mx-4 flex items-center gap-1.5 overflow-x-auto px-4 pb-0.5"
              role="group"
              aria-label="Filter kategori pengumuman"
            >
              <button
                type="button"
                onClick={() => setSelectedCategoryFilter('Semua')}
                className={`inline-flex min-h-[32px] shrink-0 items-center gap-1 rounded-lg border px-2.5 text-[11px] font-semibold whitespace-nowrap transition ${
                  selectedCategoryFilter === 'Semua'
                    ? 'border-pintu-primary bg-pintu-primary text-pintu-on-primary dark:border-pintu-accent dark:bg-pintu-accent dark:text-pintu-on-accent'
                    : 'border-[#E5EAF1] bg-white text-slate-700 dark:border-[#243B61] dark:bg-[#0F1F38] dark:text-slate-200'
                }`}
              >
                Semua ({activeItems.length})
              </button>
              {PENGUMUMAN_KATEGORI_LIST.map((kat) => {
                const count = activeCategoryCounts[kat] || 0;
                const isSelected = selectedCategoryFilter === kat;
                return (
                  <button
                    key={kat}
                    type="button"
                    onClick={() => setSelectedCategoryFilter(isSelected ? 'Semua' : kat)}
                    className={`inline-flex min-h-[32px] shrink-0 items-center gap-1 rounded-lg border px-2.5 text-[11px] font-semibold whitespace-nowrap transition ${
                      isSelected
                        ? 'border-pintu-primary bg-pintu-primary text-pintu-on-primary dark:border-pintu-accent dark:bg-pintu-accent dark:text-pintu-on-accent'
                        : count > 0
                          ? 'border-[#E5EAF1] bg-white text-slate-700 dark:border-[#243B61] dark:bg-[#0F1F38] dark:text-slate-200'
                          : 'border-[#E5EAF1]/70 bg-white/60 text-slate-400 dark:border-[#243B61]/70 dark:bg-[#0F1F38]/60 dark:text-slate-400'
                    }`}
                  >
                    <span>{kat}</span>
                    {count > 0 && <span className="font-mono-tabular opacity-85">({count})</span>}
                  </button>
                );
              })}
            </div>
          )}

          {/* PWA Empty / Carousel / Ringkas Content */}
          {activeItems.length === 0 ? (
            <div className="rounded-2xl border border-[#E5EAF1] bg-white px-4 py-5 text-xs transition-colors duration-200 dark:border-[#243B61] dark:bg-[#0F1F38]">
              <p className="font-semibold text-slate-800 dark:text-slate-100">
                Belum ada pengumuman aktif saat ini
              </p>
              <p className="mt-1 text-slate-500 dark:text-slate-300">
                Terbitkan pengumuman resmi, himbauan, agenda penting, atau info kepegawaian untuk seluruh pegawai.
              </p>
            </div>
          ) : filteredActiveItems.length === 0 ? (
            <div className="flex items-center justify-between gap-3 rounded-2xl border border-[#E5EAF1] bg-white px-4 py-4 text-xs transition-colors duration-200 dark:border-[#243B61] dark:bg-[#0F1F38]">
              <span className="text-slate-600 dark:text-slate-300">
                Belum ada info pada kategori <strong className="text-slate-900 dark:text-slate-100">{selectedCategoryFilter}</strong>.
              </span>
              <button
                type="button"
                onClick={() => setSelectedCategoryFilter('Semua')}
                className="shrink-0 font-semibold whitespace-nowrap text-pintu-ink dark:text-pintu-accent-dark"
              >
                Lihat Semua
              </button>
            </div>
          ) : viewMode === 'carousel' ? (
            <div className="-mx-4 flex snap-x snap-mandatory gap-3 overflow-x-auto px-4 pb-1">
              {filteredActiveItems.map((item) => {
                const Icon = getKategoriIcon(item.kategori);
                const itemStyle = getPengumumanKategoriStyle(item.kategori);
                const safeUrl = sanitizePengumumanUrl(item.tautanLampiran);
                const normKat = normalizePengumumanKategori(item.kategori);
                return (
                  <button
                    key={item.pengumumanId}
                    type="button"
                    onClick={() => setDetailItem(item)}
                    className={`flex aspect-[16/9] w-[236px] shrink-0 snap-start flex-col overflow-hidden rounded-2xl border text-left shadow-xs transition active:scale-[0.98] ${itemStyle.containerClass}`}
                  >
                    {/* Visual Cover Band (Agenda Hari Ini Style) */}
                    <div className={`relative h-[46px] w-full shrink-0 overflow-hidden ${itemStyle.coverBgClass}`}>
                      <img
                        src="/assets/kanwil-lampung.webp"
                        alt={item.judul}
                        loading="lazy"
                        decoding="async"
                        referrerPolicy="no-referrer"
                        className="h-full w-full object-cover opacity-55"
                      />
                      <div className={`absolute inset-0 bg-gradient-to-r ${itemStyle.overlayClass}`} />
                      <div className="relative z-10 flex h-full items-center justify-between gap-2 px-3">
                        <span className="flex min-w-0 items-center gap-1.5 text-[11px] font-bold text-white">
                          <Icon className="h-3.5 w-3.5 shrink-0 text-white/95" />
                          <span className="truncate">{normKat}</span>
                        </span>
                        <span className="flex shrink-0 items-center gap-1.5 text-white/90">
                          {safeUrl && <Paperclip className="h-3 w-3 shrink-0" />}
                          {item.disematkan && (
                            <Pin className="h-3.5 w-3.5 shrink-0 text-pintu-accent" />
                          )}
                        </span>
                      </div>
                    </div>

                    {/* Compact Card Body */}
                    <div className="flex min-h-0 flex-1 flex-col justify-between px-3 py-2">
                      <h4 className="line-clamp-2 text-[12.5px] font-bold leading-snug text-slate-900 dark:text-slate-100">
                        {item.judul}
                      </h4>
                      <div className="flex items-center justify-between gap-2 text-[10px]">
                        <span className="truncate font-medium text-slate-500 dark:text-slate-300">
                          {formatTanggalIndo(item.tanggalMulai)}
                        </span>
                        <span className={`inline-flex shrink-0 items-center gap-0.5 font-semibold ${itemStyle.labelClass}`}>
                          Detail
                          <ChevronRight className="h-3 w-3" />
                        </span>
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          ) : (
            <div className="space-y-2">
              {filteredActiveItems.map((item) => {
                const Icon = getKategoriIcon(item.kategori);
                const itemStyle = getPengumumanKategoriStyle(item.kategori);
                const safeUrl = sanitizePengumumanUrl(item.tautanLampiran);
                return (
                  <button
                    key={item.pengumumanId}
                    type="button"
                    onClick={() => setDetailItem(item)}
                    className={`flex w-full items-center gap-3 rounded-2xl border p-3 text-left shadow-xs transition active:scale-[0.99] ${itemStyle.containerClass}`}
                  >
                    <div
                      className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${itemStyle.iconBoxClass}`}
                    >
                      <Icon className="h-4.5 w-4.5" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5 text-[10px] font-semibold">
                        <span className={itemStyle.labelClass}>
                          {normalizePengumumanKategori(item.kategori)}
                        </span>
                        {item.disematkan && (
                          <Pin className="h-2.5 w-2.5 shrink-0 text-pintu-ink dark:text-pintu-accent-dark" />
                        )}
                        <span className="text-slate-400" aria-hidden="true">·</span>
                        <span className="font-normal text-slate-500 dark:text-slate-300">
                          {formatTanggalIndo(item.tanggalMulai)}
                        </span>
                        {safeUrl && <Paperclip className="h-2.5 w-2.5 shrink-0 text-slate-500 dark:text-slate-300" />}
                      </div>
                      <p className="mt-0.5 truncate text-xs font-bold text-slate-900 dark:text-slate-100">
                        {item.judul}
                      </p>
                    </div>
                    <ChevronRight className="h-4 w-4 shrink-0 text-slate-400" />
                  </button>
                );
              })}
            </div>
          )}
        </section>
      ) : (
        <section className="rounded-xl border border-[#E5EAF1] bg-white p-4 transition-colors duration-200 sm:p-5 dark:border-[#243B61] dark:bg-[#0F1F38]">
          {/* Header Bar */}
          <div className="flex flex-col gap-2.5 border-b border-[#E5EAF1] pb-3.5 sm:flex-row sm:items-center sm:justify-between dark:border-[#243B61]">
            <div className="min-w-0 flex-1">
              <h2 className="flex items-center gap-2 font-display text-base font-semibold text-slate-900 dark:text-slate-100">
                <Megaphone className="h-4 w-4 shrink-0 text-pintu-ink dark:text-pintu-accent-dark" />
                Pengumuman &amp; Himbauan
              </h2>
              <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                {activeItems.length > 0
                  ? selectedCategoryFilter === 'Semua'
                    ? `${activeItems.length} informasi aktif sedang tayang untuk seluruh pegawai`
                    : `${filteredActiveItems.length} dari ${activeItems.length} informasi aktif pada kategori ${selectedCategoryFilter}`
                  : 'Belum ada pengumuman atau himbauan yang sedang tayang'}
              </p>
            </div>

            <div className="flex shrink-0 flex-wrap items-center gap-2">
              {filteredActiveItems.length > 1 && (
                <div className="inline-flex items-center rounded-lg border border-[#E5EAF1] bg-[#F8FAFC] p-0.5 dark:border-[#243B61] dark:bg-[#0A162B]">
                  <button
                    type="button"
                    onClick={() => setViewMode('carousel')}
                    className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-[11px] font-semibold whitespace-nowrap transition ${
                      viewMode === 'carousel'
                        ? 'bg-white text-pintu-ink shadow-xs dark:bg-[#152A4A] dark:text-pintu-accent-dark'
                        : 'text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-slate-100'
                    }`}
                  >
                    Carousel
                  </button>
                  <button
                    type="button"
                    onClick={() => setViewMode('ringkas')}
                    className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-[11px] font-semibold whitespace-nowrap transition ${
                      viewMode === 'ringkas'
                        ? 'bg-white text-pintu-ink shadow-xs dark:bg-[#152A4A] dark:text-pintu-accent-dark'
                        : 'text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-slate-100'
                    }`}
                  >
                    <List className="h-3 w-3 shrink-0" />
                    Ringkas
                  </button>
                </div>
              )}

              {allSorted.length > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    setArchiveFilter(activeItems.length > 0 ? 'tayang' : 'semua');
                    setArchiveCategoryFilter(selectedCategoryFilter);
                    setArchiveModalOpen(true);
                  }}
                  className="inline-flex min-h-[34px] shrink-0 items-center gap-1.5 rounded-lg border border-[#E5EAF1] bg-[#F8FAFC] px-3 py-1.5 text-xs font-semibold whitespace-nowrap text-slate-700 transition hover:bg-slate-100 sm:min-h-0 dark:border-[#29436E] dark:bg-[#152A4A] dark:text-slate-100 dark:hover:bg-[#1B355C]"
                >
                  {canManage ? <Settings2 className="h-3.5 w-3.5 shrink-0" /> : <List className="h-3.5 w-3.5 shrink-0" />}
                  {canManage ? `Kelola (${allSorted.length})` : `Semua (${allSorted.length})`}
                </button>
              )}

              {canManage && (
                <button
                  type="button"
                  onClick={openCreateForm}
                  className="inline-flex min-h-[34px] shrink-0 items-center gap-1.5 rounded-lg bg-pintu-primary px-3 py-1.5 text-xs font-semibold whitespace-nowrap text-pintu-on-primary transition hover:bg-pintu-secondary sm:min-h-0"
                >
                  <Plus className="h-3.5 w-3.5 shrink-0 text-pintu-accent" />
                  Buat Pengumuman
                </button>
              )}
            </div>
          </div>

          {/* Filter Kategori Pengumuman */}
          {activeItems.length > 0 && (
            <div className="mt-3 flex items-center justify-between gap-2">
              <div
                className="flex flex-wrap items-center gap-1.5"
                role="group"
                aria-label="Filter kategori pengumuman"
              >
                <button
                  type="button"
                  onClick={() => setSelectedCategoryFilter('Semua')}
                  className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-[11px] font-semibold whitespace-nowrap transition ${
                    selectedCategoryFilter === 'Semua'
                      ? 'border-pintu-primary bg-pintu-primary text-pintu-on-primary dark:border-pintu-accent dark:bg-pintu-accent dark:text-pintu-on-accent'
                      : 'border-[#E5EAF1] bg-[#F8FAFC] text-slate-700 hover:bg-slate-100 dark:border-[#29436E] dark:bg-[#152A4A] dark:text-slate-200 dark:hover:bg-[#1B355C]'
                  }`}
                >
                  Semua ({activeItems.length})
                </button>
                {PENGUMUMAN_KATEGORI_LIST.map((kat) => {
                  const count = activeCategoryCounts[kat] || 0;
                  const isSelected = selectedCategoryFilter === kat;
                  return (
                    <button
                      key={kat}
                      type="button"
                      onClick={() => setSelectedCategoryFilter(isSelected ? 'Semua' : kat)}
                      className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-[11px] font-semibold whitespace-nowrap transition ${
                        isSelected
                          ? 'border-pintu-primary bg-pintu-primary text-pintu-on-primary dark:border-pintu-accent dark:bg-pintu-accent dark:text-pintu-on-accent'
                          : count > 0
                            ? 'border-[#E5EAF1] bg-[#F8FAFC] text-slate-700 hover:bg-slate-100 dark:border-[#29436E] dark:bg-[#152A4A] dark:text-slate-200 dark:hover:bg-[#1B355C]'
                            : 'border-[#E5EAF1]/70 bg-transparent text-slate-600 hover:border-[#E5EAF1] hover:text-slate-900 dark:border-[#243B61]/80 dark:text-slate-300 dark:hover:text-slate-100'
                      }`}
                    >
                      <span>{kat}</span>
                      {count > 0 && <span className="font-mono-tabular opacity-85">({count})</span>}
                    </button>
                  );
                })}
              </div>

              {viewMode === 'carousel' && filteredActiveItems.length > 1 && (
                <div className="hidden shrink-0 items-center gap-1 sm:flex">
                  <button
                    type="button"
                    onClick={() => scrollWebCarousel(-1)}
                    aria-label="Geser carousel ke kiri"
                    title="Geser ke kiri"
                    className="flex h-7 w-7 items-center justify-center rounded-lg border border-[#E5EAF1] bg-[#F8FAFC] text-slate-600 transition hover:bg-slate-100 hover:text-slate-900 dark:border-[#29436E] dark:bg-[#152A4A] dark:text-slate-200 dark:hover:bg-[#1B355C] dark:hover:text-slate-100"
                  >
                    <ChevronLeft className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => scrollWebCarousel(1)}
                    aria-label="Geser carousel ke kanan"
                    title="Geser ke kanan"
                    className="flex h-7 w-7 items-center justify-center rounded-lg border border-[#E5EAF1] bg-[#F8FAFC] text-slate-600 transition hover:bg-slate-100 hover:text-slate-900 dark:border-[#29436E] dark:bg-[#152A4A] dark:text-slate-200 dark:hover:bg-[#1B355C] dark:hover:text-slate-100"
                  >
                    <ChevronRight className="h-3.5 w-3.5" />
                  </button>
                </div>
              )}
            </div>
          )}

          {/* Empty State / Filter Empty */}
          {activeItems.length === 0 ? (
            <div className="mt-4 flex flex-col items-start justify-between gap-3 rounded-xl border border-dashed border-[#E5EAF1] bg-[#F8FAFC] p-4 sm:flex-row sm:items-center dark:border-[#243B61] dark:bg-[#0A162B]">
              <div className="space-y-0.5 text-xs">
                <p className="font-semibold text-slate-800 dark:text-slate-100">
                  Papan Pengumuman &amp; Himbauan Siap Digunakan
                </p>
                <p className="text-slate-500 dark:text-slate-300">
                  Terbitkan pengumuman resmi, himbauan, agenda penting, atau info kepegawaian untuk seluruh pegawai (tidak tampil di Mode Tamu Sekelik) lengkap dengan notifikasi In-App &amp; Web Push.
                </p>
              </div>
              {allSorted.length > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    setArchiveFilter('semua');
                    setArchiveCategoryFilter('Semua');
                    setArchiveModalOpen(true);
                  }}
                  className="shrink-0 text-xs font-semibold whitespace-nowrap text-pintu-ink hover:underline dark:text-pintu-accent-dark"
                >
                  Lihat Arsip ({allSorted.length})
                </button>
              )}
            </div>
          ) : filteredActiveItems.length === 0 ? (
            <div className="mt-4 flex flex-col items-start justify-between gap-3 rounded-xl border border-dashed border-[#E5EAF1] bg-[#F8FAFC] p-4 text-xs sm:flex-row sm:items-center dark:border-[#243B61] dark:bg-[#0A162B]">
              <p className="text-slate-600 dark:text-slate-300">
                Belum ada pengumuman aktif untuk kategori <strong className="text-slate-900 dark:text-slate-100">{selectedCategoryFilter}</strong>.
              </p>
              <button
                type="button"
                onClick={() => setSelectedCategoryFilter('Semua')}
                className="shrink-0 font-semibold whitespace-nowrap text-pintu-ink hover:underline dark:text-pintu-accent-dark"
              >
                Tampilkan Semua Kategori
              </button>
            </div>
          ) : viewMode === 'carousel' ? (
            /* Carousel Card 16:9 Horizontal (Seragam dengan Gaya Carousel PWA) */
            <div
              ref={webCarouselRef}
              className="mt-4 flex snap-x snap-mandatory gap-3 overflow-x-auto pb-1 scroll-smooth"
            >
              {filteredActiveItems.map((item) => {
                const Icon = getKategoriIcon(item.kategori);
                const itemStyle = getPengumumanKategoriStyle(item.kategori);
                const safeUrl = sanitizePengumumanUrl(item.tautanLampiran);
                const normKat = normalizePengumumanKategori(item.kategori);
                return (
                  <button
                    key={item.pengumumanId}
                    type="button"
                    onClick={() => setDetailItem(item)}
                    className={`group flex aspect-[16/9] w-[236px] shrink-0 snap-start flex-col overflow-hidden rounded-2xl border text-left shadow-xs transition duration-150 hover:-translate-y-0.5 active:scale-[0.98] sm:w-[248px] ${itemStyle.containerClass}`}
                  >
                    {/* Visual Cover Band */}
                    <div className={`relative h-[46px] w-full shrink-0 overflow-hidden ${itemStyle.coverBgClass}`}>
                      <img
                        src="/assets/kanwil-lampung.webp"
                        alt={item.judul}
                        loading="lazy"
                        decoding="async"
                        referrerPolicy="no-referrer"
                        className="h-full w-full object-cover opacity-55 transition duration-200 group-hover:scale-105"
                      />
                      <div className={`absolute inset-0 bg-gradient-to-r ${itemStyle.overlayClass}`} />
                      <div className="relative z-10 flex h-full items-center justify-between gap-2 px-3">
                        <span className="flex min-w-0 items-center gap-1.5 text-[11px] font-bold text-white">
                          <Icon className="h-3.5 w-3.5 shrink-0 text-white/95" />
                          <span className="truncate">{normKat}</span>
                        </span>
                        <span className="flex shrink-0 items-center gap-1.5 text-white/90">
                          {safeUrl && <Paperclip className="h-3 w-3 shrink-0" />}
                          {item.disematkan && (
                            <Pin className="h-3.5 w-3.5 shrink-0 text-pintu-accent" />
                          )}
                        </span>
                      </div>
                    </div>

                    {/* Compact Card Body */}
                    <div className="flex min-h-0 flex-1 flex-col justify-between px-3 py-2">
                      <h4 className="line-clamp-2 text-[12.5px] font-bold leading-snug text-slate-900 group-hover:underline dark:text-slate-100">
                        {item.judul}
                      </h4>
                      <div className="flex items-center justify-between gap-2 text-[10px]">
                        <span className="truncate font-medium text-slate-500 dark:text-slate-300">
                          {formatTanggalIndo(item.tanggalMulai)}
                        </span>
                        <span className={`inline-flex shrink-0 items-center gap-0.5 font-semibold ${itemStyle.labelClass}`}>
                          Detail
                          <ChevronRight className="h-3 w-3" />
                        </span>
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          ) : (
            /* Daftar Ringkas View */
            <div className="mt-4 space-y-2">
              {filteredActiveItems.map((item) => {
                const Icon = getKategoriIcon(item.kategori);
                const itemStyle = getPengumumanKategoriStyle(item.kategori);
                const safeUrl = sanitizePengumumanUrl(item.tautanLampiran);
                return (
                  <button
                    key={item.pengumumanId}
                    type="button"
                    onClick={() => setDetailItem(item)}
                    className={`flex w-full items-start justify-between gap-3 rounded-xl border p-3 text-left transition hover:opacity-95 ${itemStyle.containerClass}`}
                  >
                    <div className="flex min-w-0 flex-1 items-start gap-3">
                      <div
                        className={`mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg ${itemStyle.iconBoxClass}`}
                      >
                        <Icon className="h-4 w-4" />
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-x-2 text-[11px] font-semibold">
                          <span className={itemStyle.labelClass}>
                            {normalizePengumumanKategori(item.kategori)}
                          </span>
                          {item.disematkan && (
                            <>
                              <span className="text-slate-400" aria-hidden="true">·</span>
                              <span className="inline-flex items-center gap-1 text-pintu-ink dark:text-pintu-accent-dark">
                                <Pin className="h-3 w-3" />
                                Disematkan
                              </span>
                            </>
                          )}
                          <span className="text-slate-400" aria-hidden="true">·</span>
                          <span className="font-normal text-slate-500 dark:text-slate-300">
                            {formatTanggalIndo(item.tanggalMulai)}
                          </span>
                          {safeUrl && (
                            <>
                              <span className="text-slate-400" aria-hidden="true">·</span>
                              <span className="inline-flex items-center gap-0.5 font-normal text-slate-600 dark:text-slate-200">
                                <Paperclip className="h-3 w-3" />
                                Lampiran
                              </span>
                            </>
                          )}
                        </div>
                        <p className="mt-0.5 truncate text-xs font-bold text-slate-900 sm:text-sm dark:text-slate-100">
                          {item.judul}
                        </p>
                        <p className="mt-0.5 line-clamp-1 text-xs text-slate-600 dark:text-slate-300">
                          {item.isi}
                        </p>
                      </div>
                    </div>
                    <ChevronRight className="mt-2 h-4 w-4 shrink-0 text-slate-400" />
                  </button>
                );
              })}
            </div>
          )}
        </section>
      )}

      {/* Modal Detail Pengumuman */}
      <ModalShell
        open={Boolean(detailItem)}
        onClose={() => setDetailItem(null)}
        title={detailItem?.judul || 'Detail Pengumuman'}
        subtitle={
          detailItem
            ? `${normalizePengumumanKategori(detailItem.kategori)}${detailItem.disematkan ? ' · Disematkan' : ''} · Oleh ${detailItem.dibuatOlehNama}${detailItem.dibuatOlehRole ? ` (${detailItem.dibuatOlehRole})` : ''}`
            : undefined
        }
        maxWidthClass="max-w-2xl"
      >
        {detailItem && (
          <div className="space-y-4 text-xs">
            <div className={`rounded-xl border p-4 ${getPengumumanKategoriStyle(detailItem.kategori).containerClass}`}>
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] font-medium text-slate-600 dark:text-slate-300">
                <span className={`font-bold ${getPengumumanKategoriStyle(detailItem.kategori).labelClass}`}>
                  {normalizePengumumanKategori(detailItem.kategori)}
                </span>
                <span aria-hidden="true">·</span>
                <span className="inline-flex items-center gap-1">
                  <Calendar className="h-3.5 w-3.5 shrink-0" />
                  Tayang: {formatTanggalIndo(detailItem.tanggalMulai)}
                  {detailItem.tanggalSelesai
                    ? ` s.d. ${formatTanggalIndo(detailItem.tanggalSelesai)}`
                    : ' (Berlaku seterusnya)'}
                </span>
                <span aria-hidden="true">·</span>
                <span>
                  Status: {getPengumumanStatusTayang(detailItem, today)}
                </span>
              </div>

              <div className="mt-3 whitespace-pre-line text-sm leading-relaxed text-slate-800 dark:text-slate-100">
                {detailItem.isi}
              </div>
            </div>

            {detailSafeUrl && (
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#E5EAF1] bg-[#F8FAFC] p-3.5 dark:border-[#29436E] dark:bg-[#152A4A]">
                <div className="flex min-w-0 items-center gap-2.5">
                  <Link2 className="h-4 w-4 shrink-0 text-pintu-ink dark:text-pintu-accent-dark" />
                  <div className="min-w-0">
                    <p className="font-semibold text-slate-800 dark:text-slate-100">
                      {detailItem.labelLampiran || 'Tautan / Dokumen Lampiran'}
                    </p>
                    <p className="truncate font-mono text-[11px] text-slate-500 dark:text-slate-400">
                      {detailSafeUrl}
                    </p>
                  </div>
                </div>
                <a
                  href={detailSafeUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex min-h-[36px] shrink-0 items-center gap-1.5 rounded-lg bg-pintu-primary px-3.5 py-1.5 text-xs font-semibold whitespace-nowrap text-pintu-on-primary transition hover:bg-pintu-secondary"
                >
                  Buka Lampiran
                  <ExternalLink className="h-3.5 w-3.5 text-pintu-accent" />
                </a>
              </div>
            )}

            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              Target tampilan: Seluruh peran internal PINTU (tidak ditampilkan pada Mode Tamu Sekelik).
            </p>

            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#E5EAF1] pt-3 dark:border-[#243B61]">
              <div className="flex items-center gap-1.5">
                {detailActiveIdx !== -1 && filteredActiveItems.length > 1 && (
                  <>
                    <button
                      type="button"
                      onClick={() => {
                        const prevIdx =
                          (detailActiveIdx - 1 + filteredActiveItems.length) % filteredActiveItems.length;
                        setDetailItem(filteredActiveItems[prevIdx]);
                      }}
                      className="inline-flex min-h-[34px] items-center gap-1 rounded-lg border border-[#E5EAF1] px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-[#29436E] dark:text-slate-200 dark:hover:bg-[#152A4A]"
                    >
                      <ChevronLeft className="h-3.5 w-3.5" />
                      Sebelumnya
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        const nextIdx = (detailActiveIdx + 1) % filteredActiveItems.length;
                        setDetailItem(filteredActiveItems[nextIdx]);
                      }}
                      className="inline-flex min-h-[34px] items-center gap-1 rounded-lg border border-[#E5EAF1] px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-[#29436E] dark:text-slate-200 dark:hover:bg-[#152A4A]"
                    >
                      Berikutnya
                      <ChevronRight className="h-3.5 w-3.5" />
                    </button>
                  </>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {canManage && (
                  <>
                    <button
                      type="button"
                      onClick={() => handleTogglePin(detailItem)}
                      className="inline-flex min-h-[34px] items-center gap-1 rounded-lg border border-[#E5EAF1] px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-[#29436E] dark:text-slate-200 dark:hover:bg-[#152A4A]"
                    >
                      {detailItem.disematkan ? (
                        <>
                          <PinOff className="h-3.5 w-3.5" />
                          Lepas Sematan
                        </>
                      ) : (
                        <>
                          <Pin className="h-3.5 w-3.5" />
                          Sematkan
                        </>
                      )}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        const target = detailItem;
                        setDetailItem(null);
                        openEditForm(target);
                      }}
                      className="inline-flex min-h-[34px] items-center gap-1 rounded-lg border border-pintu-primary px-3 py-1.5 text-xs font-semibold text-pintu-ink hover:bg-slate-50 dark:border-pintu-accent dark:text-pintu-accent-dark dark:hover:bg-slate-800"
                    >
                      <Pencil className="h-3.5 w-3.5" />
                      Edit
                    </button>
                  </>
                )}
                <button
                  type="button"
                  onClick={() => setDetailItem(null)}
                  className="min-h-[34px] rounded-lg bg-pintu-primary px-3.5 py-1.5 text-xs font-semibold text-pintu-on-primary hover:bg-pintu-secondary"
                >
                  Tutup
                </button>
              </div>
            </div>
          </div>
        )}
      </ModalShell>

      {/* Modal Kelola & Arsip Semua Pengumuman */}
      <ModalShell
        open={archiveModalOpen}
        onClose={() => setArchiveModalOpen(false)}
        title={canManage ? 'Kelola & Arsip Pengumuman' : 'Arsip Pengumuman & Himbauan'}
        subtitle="Daftar pengumuman aktif, terjadwal, dan arsip masa tayang sebelumnya (tidak tampil di Mode Tamu)."
        maxWidthClass="max-w-3xl"
      >
        <div className="space-y-4 text-xs">
          <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
            <div className="inline-flex flex-wrap items-center gap-1 rounded-lg border border-[#E5EAF1] bg-[#F8FAFC] p-1 dark:border-[#243B61] dark:bg-[#0A162B]">
              {(
                [
                  { id: 'tayang', label: `Sedang Tayang (${activeItems.length})` },
                  { id: 'semua', label: `Semua (${allSorted.length})` },
                  {
                    id: 'sematkan',
                    label: `Disematkan (${allSorted.filter((p) => p.disematkan).length})`,
                  },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setArchiveFilter(tab.id)}
                  className={`rounded-md px-2.5 py-1 text-[11px] font-semibold whitespace-nowrap transition ${
                    archiveFilter === tab.id
                      ? 'bg-white text-pintu-ink shadow-xs dark:bg-[#152A4A] dark:text-pintu-accent-dark'
                      : 'text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-slate-100'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <select
                aria-label="Filter kategori pengumuman"
                value={archiveCategoryFilter}
                onChange={(e) =>
                  setArchiveCategoryFilter(e.target.value as 'Semua' | PengumumanKategori)
                }
                className="min-h-[34px] rounded-lg border border-[#E5EAF1] bg-white px-2.5 py-1 text-xs font-medium text-slate-800 dark:border-[#243B61] dark:bg-[#0A162B] dark:text-slate-100"
              >
                <option value="Semua">Semua Kategori</option>
                {PENGUMUMAN_KATEGORI_LIST.map((kat) => (
                  <option key={kat} value={kat}>
                    {kat}
                  </option>
                ))}
              </select>

              <div className="relative min-w-[160px] flex-1">
                <Search className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                <input
                  type="text"
                  value={archiveSearch}
                  onChange={(e) => setArchiveSearch(e.target.value)}
                  placeholder="Cari judul / isi..."
                  className="min-h-[34px] w-full rounded-lg border border-[#E5EAF1] bg-white py-1 pr-7 pl-8 text-xs text-slate-900 dark:border-[#243B61] dark:bg-[#0A162B] dark:text-slate-100"
                />
                {archiveSearch && (
                  <button
                    type="button"
                    onClick={() => setArchiveSearch('')}
                    aria-label="Hapus pencarian"
                    className="absolute top-1/2 right-2 -translate-y-1/2 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>

              {canManage && (
                <button
                  type="button"
                  onClick={() => {
                    setArchiveModalOpen(false);
                    openCreateForm();
                  }}
                  className="inline-flex min-h-[34px] shrink-0 items-center gap-1 rounded-lg bg-pintu-primary px-3 py-1.5 text-xs font-semibold whitespace-nowrap text-pintu-on-primary hover:bg-pintu-secondary"
                >
                  <Plus className="h-3.5 w-3.5 text-pintu-accent" />
                  Buat Baru
                </button>
              )}
            </div>
          </div>

          {filteredArchive.length === 0 ? (
            <div className="space-y-2 rounded-xl border border-dashed border-[#E5EAF1] py-8 text-center text-slate-500 dark:border-[#243B61] dark:text-slate-300">
              <p>Tidak ada pengumuman yang cocok dengan filter ini.</p>
              {(archiveCategoryFilter !== 'Semua' || archiveSearch || archiveFilter !== 'semua') && (
                <button
                  type="button"
                  onClick={() => {
                    setArchiveFilter('semua');
                    setArchiveCategoryFilter('Semua');
                    setArchiveSearch('');
                  }}
                  className="font-semibold text-pintu-ink hover:underline dark:text-pintu-accent-dark"
                >
                  Reset Filter
                </button>
              )}
            </div>
          ) : (
            <div className="space-y-2.5">
              {pagedArchive.rows.map((item) => {
                const statusTayang = getPengumumanStatusTayang(item, today);
                const style = getPengumumanKategoriStyle(item.kategori);
                return (
                  <div
                    key={item.pengumumanId}
                    className="flex flex-col justify-between gap-3 rounded-xl border border-[#E5EAF1] bg-[#F8FAFC] p-3.5 sm:flex-row sm:items-center dark:border-[#29436E] dark:bg-[#152A4A]"
                  >
                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] font-semibold">
                        <span className={style.labelClass}>
                          {normalizePengumumanKategori(item.kategori)}
                        </span>
                        <span className="text-slate-400" aria-hidden="true">·</span>
                        <span
                          className={
                            statusTayang === 'Tayang'
                              ? 'text-emerald-700 dark:text-emerald-300'
                              : statusTayang === 'Terjadwal'
                                ? 'text-sky-700 dark:text-sky-300'
                                : 'text-slate-500 dark:text-slate-300'
                          }
                        >
                          {statusTayang}
                        </span>
                        {item.disematkan && (
                          <>
                            <span className="text-slate-400" aria-hidden="true">·</span>
                            <span className="inline-flex items-center gap-0.5 text-pintu-ink dark:text-pintu-accent-dark">
                              <Pin className="h-3 w-3" />
                              Disematkan
                            </span>
                          </>
                        )}
                        <span className="text-slate-400" aria-hidden="true">·</span>
                        <span className="font-normal text-slate-500 dark:text-slate-300">
                          {formatTanggalIndo(item.tanggalMulai)}
                          {item.tanggalSelesai ? ` – ${formatTanggalIndo(item.tanggalSelesai)}` : ''}
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          setArchiveModalOpen(false);
                          setDetailItem(item);
                        }}
                        className="block truncate text-left text-sm font-semibold text-slate-900 hover:underline dark:text-slate-100"
                      >
                        {item.judul}
                      </button>
                      <p className="line-clamp-1 text-slate-600 dark:text-slate-300">{item.isi}</p>
                    </div>

                    <div className="flex shrink-0 flex-wrap items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => {
                          setArchiveModalOpen(false);
                          setDetailItem(item);
                        }}
                        className="min-h-[32px] rounded-lg border border-[#E5EAF1] bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-50 dark:border-[#243B61] dark:bg-[#0F1F38] dark:text-slate-200 dark:hover:bg-[#1B355C]"
                      >
                        Detail
                      </button>
                      {canManage && (
                        <>
                          <button
                            type="button"
                            onClick={() => handleTogglePin(item)}
                            title={item.disematkan ? 'Lepas sematan' : 'Sematkan'}
                            className="inline-flex min-h-[32px] items-center gap-1 rounded-lg border border-[#E5EAF1] bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-50 dark:border-[#243B61] dark:bg-[#0F1F38] dark:text-slate-200 dark:hover:bg-[#1B355C]"
                          >
                            {item.disematkan ? <PinOff className="h-3 w-3" /> : <Pin className="h-3 w-3" />}
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              onUpdate({
                                pengumumanId: item.pengumumanId,
                                aktif: item.aktif === false,
                              })
                            }
                            className="min-h-[32px] rounded-lg border border-[#E5EAF1] bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-50 dark:border-[#243B61] dark:bg-[#0F1F38] dark:text-slate-200 dark:hover:bg-[#1B355C]"
                          >
                            {item.aktif !== false ? 'Nonaktifkan' : 'Aktifkan'}
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setArchiveModalOpen(false);
                              openEditForm(item);
                            }}
                            className="inline-flex min-h-[32px] items-center gap-1 rounded-lg border border-pintu-primary px-2.5 py-1 text-[11px] font-semibold text-pintu-ink hover:bg-slate-100 dark:border-pintu-accent dark:text-pintu-accent-dark dark:hover:bg-[#1B355C]"
                          >
                            <Pencil className="h-3 w-3" />
                            Edit
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDelete(item)}
                            className="inline-flex min-h-[32px] items-center gap-1 rounded-lg bg-rose-600 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-rose-700"
                          >
                            <Trash2 className="h-3 w-3" />
                            Hapus
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                );
              })}
              {filteredArchive.length > 10 && (
                <div className="pt-2">
                  <PaginationControls
                    page={pagedArchive.safePage}
                    totalPages={pagedArchive.totalPages}
                    totalItems={filteredArchive.length}
                    onPageChange={setArchivePage}
                  />
                </div>
              )}
            </div>
          )}
        </div>
      </ModalShell>

      {/* Modal Form Buat / Edit Pengumuman */}
      <ModalShell
        open={formModalOpen}
        onClose={() => setFormModalOpen(false)}
        title={editingItem ? 'Edit Pengumuman / Himbauan' : 'Buat Pengumuman / Himbauan Baru'}
        subtitle="Pengelola: Admin, Pelaksana TURT, Pelaksana Keuangan, dan Pelaksana SDM dan Kinerja."
        maxWidthClass="max-w-xl"
      >
        <form onSubmit={handleSubmitForm} className="space-y-3.5 text-xs">
          {formError && (
            <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-rose-700 dark:border-rose-500/40 dark:bg-rose-950/50 dark:text-rose-200">
              {formError}
            </div>
          )}

          <div>
            <label className="mb-1 block font-semibold text-slate-700 dark:text-slate-200">
              Judul Pengumuman <span className="text-rose-500">*</span>
            </label>
            <input
              type="text"
              required
              maxLength={140}
              value={formJudul}
              onChange={(e) => setFormJudul(e.target.value)}
              placeholder="Contoh: Himbauan Batas Waktu Penyampaian LPJ Bendahara"
              className="min-h-[38px] w-full rounded-lg border border-[#E5EAF1] bg-white px-3 py-1.5 text-xs text-slate-900 dark:border-[#243B61] dark:bg-[#0A162B] dark:text-slate-100"
            />
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div>
              <label className="mb-1 block font-semibold text-slate-700 dark:text-slate-200">
                Kategori
              </label>
              <select
                value={formKategori}
                onChange={(e) => setFormKategori(e.target.value as PengumumanKategori)}
                className="min-h-[38px] w-full rounded-lg border border-[#E5EAF1] bg-white px-3 py-1.5 text-xs text-slate-900 dark:border-[#243B61] dark:bg-[#0A162B] dark:text-slate-100"
              >
                {PENGUMUMAN_KATEGORI_LIST.map((kat) => (
                  <option key={kat} value={kat}>
                    {kat}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-1 block font-semibold text-slate-700 dark:text-slate-200">
                Mulai Tayang <span className="text-rose-500">*</span>
              </label>
              <input
                type="date"
                required
                value={formMulai}
                onChange={(e) => setFormMulai(e.target.value)}
                className="min-h-[38px] w-full rounded-lg border border-[#E5EAF1] bg-white px-3 py-1.5 text-xs text-slate-900 dark:border-[#243B61] dark:bg-[#0A162B] dark:text-slate-100"
              />
            </div>
            <div>
              <label className="mb-1 block font-semibold text-slate-700 dark:text-slate-200">
                Berakhir (Opsional)
              </label>
              <input
                type="date"
                value={formSelesai}
                min={formMulai}
                onChange={(e) => setFormSelesai(e.target.value)}
                className="min-h-[38px] w-full rounded-lg border border-[#E5EAF1] bg-white px-3 py-1.5 text-xs text-slate-900 dark:border-[#243B61] dark:bg-[#0A162B] dark:text-slate-100"
              />
            </div>
          </div>

          <div>
            <label className="mb-1 block font-semibold text-slate-700 dark:text-slate-200">
              Isi Pengumuman / Himbauan <span className="text-rose-500">*</span>
            </label>
            <textarea
              rows={4}
              required
              maxLength={3000}
              value={formIsi}
              onChange={(e) => setFormIsi(e.target.value)}
              placeholder="Tuliskan isi lengkap pengumuman, instruksi, atau himbauan kedinasan..."
              className="w-full rounded-lg border border-[#E5EAF1] bg-white px-3 py-2 text-xs text-slate-900 dark:border-[#243B61] dark:bg-[#0A162B] dark:text-slate-100"
            />
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block font-semibold text-slate-700 dark:text-slate-200">
                Tautan Lampiran (Opsional)
              </label>
              <input
                type="url"
                value={formLampiranUrl}
                onChange={(e) => setFormLampiranUrl(e.target.value)}
                placeholder="https://drive.google.com/..."
                className="min-h-[38px] w-full rounded-lg border border-[#E5EAF1] bg-white px-3 py-1.5 text-xs text-slate-900 dark:border-[#243B61] dark:bg-[#0A162B] dark:text-slate-100"
              />
            </div>
            <div>
              <label className="mb-1 block font-semibold text-slate-700 dark:text-slate-200">
                Label Tombol Lampiran (Opsional)
              </label>
              <input
                type="text"
                maxLength={60}
                value={formLampiranLabel}
                onChange={(e) => setFormLampiranLabel(e.target.value)}
                placeholder="Mis: Unduh Surat Edaran"
                className="min-h-[38px] w-full rounded-lg border border-[#E5EAF1] bg-white px-3 py-1.5 text-xs text-slate-900 dark:border-[#243B61] dark:bg-[#0A162B] dark:text-slate-100"
              />
            </div>
          </div>

          <div className="space-y-2 rounded-xl border border-[#E5EAF1] bg-[#F8FAFC] p-3 dark:border-[#243B61] dark:bg-[#0A162B]">
            <label className="flex cursor-pointer items-center gap-2 text-slate-700 dark:text-slate-200">
              <input
                type="checkbox"
                checked={formPin}
                onChange={(e) => setFormPin(e.target.checked)}
                className="h-4 w-4 rounded border-slate-300 text-pintu-primary"
              />
              <span className="font-medium">Sematkan di posisi teratas (Pin)</span>
            </label>
            <label className="flex cursor-pointer items-center gap-2 text-slate-700 dark:text-slate-200">
              <input
                type="checkbox"
                checked={formAktif}
                onChange={(e) => setFormAktif(e.target.checked)}
                className="h-4 w-4 rounded border-slate-300 text-pintu-primary"
              />
              <span className="font-medium">Aktif dan tayangkan sesuai rentang tanggal</span>
            </label>
            <label className="flex cursor-pointer items-center gap-2 text-slate-700 dark:text-slate-200">
              <input
                type="checkbox"
                checked={formKirimNotif}
                onChange={(e) => setFormKirimNotif(e.target.checked)}
                className="h-4 w-4 rounded border-slate-300 text-pintu-primary"
              />
              <span className="inline-flex items-center gap-1 font-medium">
                <Bell className="h-3.5 w-3.5 text-pintu-ink dark:text-pintu-accent-dark" />
                {editingItem
                  ? 'Kirim ulang notifikasi In-App & Web Push saat disimpan'
                  : 'Kirim notifikasi In-App & Web Push ke seluruh pegawai'}
              </span>
            </label>
            <p className="pt-1 text-[11px] text-slate-500 dark:text-slate-400">
              Target Tampilan: Seluruh role internal (Admin, Pimpinan, Sekretaris, Pelaksana, Approver, Pegawai). Tidak tampil pada Mode Tamu (Sekelik).
            </p>
          </div>

          <div className="flex justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={() => setFormModalOpen(false)}
              className="min-h-[38px] rounded-lg border border-[#E5EAF1] px-4 py-1.5 font-medium text-slate-700 hover:bg-slate-50 dark:border-[#29436E] dark:text-slate-200 dark:hover:bg-[#152A4A]"
            >
              Batal
            </button>
            <button
              type="submit"
              disabled={formSaving}
              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg bg-pintu-primary px-4 py-1.5 font-semibold text-pintu-on-primary transition hover:bg-pintu-secondary disabled:opacity-50"
            >
              <Megaphone className="h-3.5 w-3.5 text-pintu-accent" />
              {formSaving
                ? 'Menyimpan...'
                : editingItem
                  ? 'Simpan Perubahan'
                  : 'Terbitkan Pengumuman'}
            </button>
          </div>
        </form>
      </ModalShell>
    </>
  );
};

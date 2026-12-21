import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowRight,
  Bookmark,
  Briefcase,
  Calendar,
  CalendarDays,
  CalendarPlus,
  Car,
  Check,
  ChevronRight,
  Clock,
  Copy,
  LogIn,
  MapPin,
  Package,
  Search,
  SlidersHorizontal,
  Users,
  Wallet,
} from 'lucide-react';
import { usePintu } from '../context/PintuContext';
import type { AgendaItem, MenuId } from '../types/pintu';
import {
  canAccessExpiryRadar,
  canAccessMtlRadar,
  computeExpiryAlerts,
  computeMtlRadarSummary,
} from '../utils/expiryRadar';
import {
  addDaysIso,
  formatRentangJamWib,
  formatTanggalIndo,
  getGreetingWib,
  getTodayWib,
  resolveAgendaRecorderName,
} from '../utils/formatters';
import { buildMorningBriefText, copyTextToClipboard } from '../utils/morningBrief';
import { canAccessMenu, canManageNko, canManagePengumuman, canViewNko, hasRole, isSekelikGuest } from '../utils/rbac';
import { ExpiryRadarCard } from './ExpiryRadarCard';
import { NkoInfographicCard } from './NkoInfographicCard';
import { PegawaiInfographicCard } from './PegawaiInfographicCard';
import { PengumumanCard } from './PengumumanCard';
import { PortalAplikasiCard } from './PortalAplikasiCard';
import { TurtActionQueueCard } from './TurtActionQueueCard';
import { UserAvatar } from './UserAvatar';

interface MobileDashboardViewProps {
  onOpenStaffModal: () => void;
}

type FeedCategory = 'mendatang' | 'sdm';

export const MobileDashboardView: React.FC<MobileDashboardViewProps> = ({
  onOpenStaffModal,
}) => {
  const {
    snapshot,
    currentUser,
    token,
    notify,
    performAction,
    setActiveMenu,
    setPengaturanSubmenu,
    setSelectedAgendaDetail,
    setAuthModalMode,
    pendingFocusRecordId,
    clearPendingFocusRecordId,
  } = usePintu();

  const isSekelik = isSekelikGuest(currentUser);
  const isAdmin = hasRole(currentUser, 'Admin');
  const canManageInfo = canManagePengumuman(currentUser);
  const canViewExpiryRadar = canAccessExpiryRadar(currentUser);
  const canViewMtlRadar = canAccessMtlRadar(currentUser);
  const canGenerateBrief = hasRole(
    currentUser,
    'Admin',
    'Pimpinan Tingkat 1',
    'Pimpinan Tingkat 2',
    'Sekretaris Pimpinan Tingkat 1',
    'Sekretaris Pimpinan Tingkat 2',
  );
  const [briefCopied, setBriefCopied] = useState(false);
  const [now, setNow] = useState(() => new Date());
  const today = getTodayWib();

  const expiryAlerts = useMemo(
    () => (canViewExpiryRadar ? computeExpiryAlerts(snapshot, currentUser, today) : []),
    [canViewExpiryRadar, snapshot, currentUser, today],
  );
  const mtlRadarSummary = useMemo(
    () => computeMtlRadarSummary(snapshot, currentUser, today),
    [snapshot, currentUser, today],
  );

  const handleCopyMobileBrief = async () => {
    const text = buildMorningBriefText(snapshot, today, {
      includeTomorrow: true,
      includeSdm: true,
      includePendingAndExpiry: true,
      includeMtlAndNko: true,
      currentUser,
      urgentExpiryCount: expiryAlerts.length,
    });
    const ok = await copyTextToClipboard(text);
    if (ok) {
      setBriefCopied(true);
      notify('success', 'Morning Brief berhasil disalin.');
      setTimeout(() => setBriefCopied(false), 2000);
    } else {
      notify('error', 'Gagal menyalin otomatis. Buka Ruang Pimpinan untuk pratinjau teks.');
    }
  };

  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), 30000);
    return () => clearInterval(timer);
  }, []);

  const [mobileSearch, setMobileSearch] = useState('');
  const [heroSlide, setHeroSlide] = useState(0);
  const [statusFilterOpen, setStatusFilterOpen] = useState(false);
  const [agendaFilter, setAgendaFilter] = useState<'Semua' | 'Aktif' | 'Selesai'>('Semua');
  const [feedCategory, setFeedCategory] = useState<FeedCategory>('mendatang');
  const [pinnedIds, setPinnedIds] = useState<string[]>([]);

  const togglePin = (id: string, e: React.MouseEvent) => {
    e.stopPropagation();
    setPinnedIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  const todayAgendas = useMemo(() => {
    return snapshot.agenda
      .filter((a) => a.tanggal === today)
      .filter((a) => {
        if (agendaFilter === 'Semua') return true;
        if (agendaFilter === 'Aktif') return a.status === 'Terjadwal' || a.status === 'Berlangsung';
        return a.status === 'Selesai';
      })
      .sort((a, b) => a.jamMulai.localeCompare(b.jamMulai));
  }, [snapshot.agenda, today, agendaFilter]);

  const upcomingAgendas = useMemo(() => {
    const start = addDaysIso(today, 1);
    const end = addDaysIso(today, 7);
    return snapshot.agenda
      .filter((a) => a.tanggal >= start && a.tanggal <= end)
      .sort((a, b) => (a.tanggal + a.jamMulai).localeCompare(b.tanggal + b.jamMulai));
  }, [snapshot.agenda, today]);

  const activeVehicleLoans = useMemo(() => {
    return snapshot.peminjaman.filter(
      (p) => p.jenisAset === 'Kendaraan' && ['Menunggu', 'Disetujui', 'Digunakan'].includes(p.status),
    );
  }, [snapshot.peminjaman]);

  const todayAbsences = useMemo(() => {
    return snapshot.ketidakhadiran.filter((k) => k.tanggalMulai <= today && k.tanggalSelesai >= today);
  }, [snapshot.ketidakhadiran, today]);

  const todayPlh = useMemo(() => {
    return snapshot.penunjukanPlh.filter((p) => p.tanggalMulai <= today && p.tanggalSelesai >= today);
  }, [snapshot.penunjukanPlh, today]);

  const searchResults = useMemo(() => {
    const q = mobileSearch.trim().toLowerCase();
    if (!q) return [];
    const maxDate = addDaysIso(today, 7);
    return snapshot.agenda
      .filter((a) => {
        if (isSekelik && (a.tanggal < today || a.tanggal > maxDate)) return false;
        return (
          a.judul.toLowerCase().includes(q) ||
          a.namaPimpinan.toLowerCase().includes(q) ||
          a.lokasi.toLowerCase().includes(q)
        );
      })
      .slice(0, 5);
  }, [mobileSearch, snapshot.agenda, isSekelik, today]);

  const heroSlides = useMemo(() => {
    const baseSlides: Array<{
      title: string;
      subtitle: string;
      ctaLabel: string;
      action: () => void;
    }> = isSekelik
      ? [
          {
            title: 'Agenda Pimpinan Terpadu',
            subtitle: `${todayAgendas.length} kegiatan hari ini dan ${upcomingAgendas.length} agenda 7 hari ke depan.`,
            ctaLabel: 'Lihat Hari Ini',
            action: () => {
              setAgendaFilter('Semua');
              document.getElementById('mobile-featured-agenda')?.scrollIntoView({ behavior: 'smooth' });
            },
          },
          {
            title: 'Akses Layanan Internal',
            subtitle: 'Masuk dengan akun pegawai untuk mengakses peminjaman, ATK, dan manajemen anggaran.',
            ctaLabel: 'Masuk Akun',
            action: () => setAuthModalMode('login'),
          },
        ]
      : [
          {
            title: 'Satu Pintu, Semua Terbantu',
            subtitle: `${todayAgendas.length} agenda hari ini · ${activeVehicleLoans.length} armada dinas sedang bertugas.`,
            ctaLabel: canAccessMenu(currentUser, 'rekam-agenda') ? 'Rekam Agenda' : 'Buka Kalender',
            action: () =>
              setActiveMenu(canAccessMenu(currentUser, 'rekam-agenda') ? 'rekam-agenda' : 'kalender'),
          },
          {
            title: 'Layanan Umum & Armada',
            subtitle: 'Ajukan peminjaman kendaraan dinas, peralatan kantor, dan permintaan ATK dalam satu ketukan.',
            ctaLabel: 'Ajukan Layanan',
            action: () => setActiveMenu(canAccessMenu(currentUser, 'peminjaman') ? 'peminjaman' : 'atk'),
          },
          {
            title: 'Monitoring Anggaran DIPA',
            subtitle: 'Pantau realisasi bulanan, revisi pagu (+/-), serta rincian sisa pagu efektif tiap bidang.',
            ctaLabel: 'Lihat Ringkasan',
            action: () =>
              setActiveMenu(
                canAccessMenu(currentUser, 'belanja-ringkasan')
                  ? 'belanja-ringkasan'
                  : canAccessMenu(currentUser, 'belanja-rencana')
                    ? 'belanja-rencana'
                    : 'kalender',
              ),
          },
          ...(canAccessMenu(currentUser, 'kinerja-dokumen')
            ? [
                {
                  title: 'Manajemen Kinerja & Laporan',
                  subtitle: `${(snapshot.config.kinerjaLinks || []).filter((k) => k && k.aktif !== false).length} tautan dokumen kinerja, 6 subkategori pegawai, dan galeri PDF Viewer.`,
                  ctaLabel: 'Buka Kinerja',
                  action: () => setActiveMenu('kinerja-dokumen'),
                },
              ]
            : []),
        ];

    return baseSlides;
  }, [
    isSekelik,
    todayAgendas.length,
    upcomingAgendas.length,
    activeVehicleLoans.length,
    snapshot.config.kinerjaLinks,
    currentUser,
    setActiveMenu,
    setAuthModalMode,
  ]);

  const activeSlide = heroSlides[heroSlide % heroSlides.length] || heroSlides[0];

  const quickTiles = useMemo(() => {
    if (isSekelik) {
      return [
        {
          id: 'today',
          label: 'Hari Ini',
          icon: Clock,
          badge: String(todayAgendas.length),
          onClick: () =>
            document.getElementById('mobile-featured-agenda')?.scrollIntoView({ behavior: 'smooth' }),
        },
        {
          id: 'upcoming',
          label: 'Mendatang',
          icon: CalendarDays,
          badge: String(upcomingAgendas.length),
          onClick: () =>
            document.getElementById('mobile-feed-section')?.scrollIntoView({ behavior: 'smooth' }),
        },
        {
          id: 'login',
          label: 'Masuk Akun',
          icon: LogIn,
          badge: undefined,
          onClick: () => setAuthModalMode('login'),
        },
      ];
    }

    const candidates: Array<{
      id: string;
      menu?: MenuId;
      label: string;
      icon: React.FC<{ className?: string }>;
      badge?: string;
      onClick: () => void;
    }> = [
      {
        id: 'kalender',
        menu: 'kalender',
        label: 'Kalender',
        icon: Calendar,
        onClick: () => setActiveMenu('kalender'),
      },
      {
        id: 'peminjaman',
        menu: 'peminjaman',
        label: 'Peminjaman',
        icon: Car,
        badge: activeVehicleLoans.length > 0 ? String(activeVehicleLoans.length) : undefined,
        onClick: () => setActiveMenu('peminjaman'),
      },
      {
        id: 'atk',
        menu: 'atk',
        label: 'Minta ATK',
        icon: Package,
        onClick: () => setActiveMenu('atk'),
      },
      {
        id: 'belanja-rencana',
        menu: 'belanja-rencana',
        label: 'Belanja',
        icon: Wallet,
        onClick: () => setActiveMenu('belanja-rencana'),
      },
      {
        id: 'rekam-agenda',
        menu: 'rekam-agenda',
        label: 'Rekam Agenda',
        icon: CalendarPlus,
        onClick: () => setActiveMenu('rekam-agenda'),
      },
    ];

    const accessible = candidates.filter((c) => !c.menu || canAccessMenu(currentUser, c.menu));
    return accessible.slice(0, 3);
  }, [
    isSekelik,
    todayAgendas.length,
    upcomingAgendas.length,
    activeVehicleLoans.length,
    currentUser,
    setActiveMenu,
    setAuthModalMode,
  ]);

  const feedCategories = useMemo(() => {
    if (isSekelik) {
      return [];
    }
    return [
      { id: 'mendatang' as FeedCategory, label: `Agenda H+1–7 (${upcomingAgendas.length})` },
      { id: 'sdm' as FeedCategory, label: `Pegawai & Plh (${todayPlh.length + todayAbsences.length})` },
    ];
  }, [isSekelik, upcomingAgendas.length, todayPlh.length, todayAbsences.length]);

  interface FeedRow {
    id: string;
    category: string;
    title: string;
    subtitle: string;
    footer?: string;
    metric: string;
    icon: React.FC<{ className?: string }>;
    toneClass: string;
    onClick: () => void;
  }

  const feedRows: FeedRow[] = useMemo(() => {
    const list: FeedRow[] = [];

    if (isSekelik || feedCategory === 'mendatang') {
      for (const ag of upcomingAgendas.slice(0, isSekelik ? 6 : 5)) {
        list.push({
          id: `ag-${ag.agendaId}`,
          category: formatTanggalIndo(ag.tanggal),
          title: ag.judul,
          subtitle: isSekelik
            ? `${formatRentangJamWib(ag.jamMulai, ag.jamSelesai)} · ${ag.lokasi}`
            : `${formatRentangJamWib(ag.jamMulai, ag.jamSelesai)} · ${ag.namaPimpinan}`,
          footer: `Direkam oleh ${resolveAgendaRecorderName(ag, snapshot.users, currentUser)}`,
          metric: ag.status,
          icon: CalendarDays,
          toneClass: 'bg-pintu-primary/10 text-pintu-ink dark:bg-pintu-accent/18 dark:text-pintu-accent-dark',
          onClick: () => setSelectedAgendaDetail(ag),
        });
      }
      return list;
    }

    if (feedCategory === 'sdm') {
      for (const plh of todayPlh.slice(0, 5)) {
        list.push({
          id: `plh-${plh.plhId}`,
          category: `Penunjukan ${plh.jenis}`,
          title: plh.namaPejabatPlh,
          subtitle: `${plh.jenis} ${plh.jabatanDefinitif}`,
          metric: 'Aktif',
          icon: Briefcase,
          toneClass: 'bg-indigo-100 text-indigo-800 dark:bg-indigo-500/20 dark:text-indigo-200',
          onClick: onOpenStaffModal,
        });
      }
      for (const abs of todayAbsences.slice(0, 5)) {
        list.push({
          id: `abs-${abs.absenId}`,
          category: abs.jenis,
          title: abs.namaPegawai,
          subtitle: abs.lokasiTujuan,
          metric: formatTanggalIndo(abs.tanggalSelesai),
          icon: Users,
          toneClass: 'bg-rose-100 text-rose-800 dark:bg-rose-500/20 dark:text-rose-200',
          onClick: onOpenStaffModal,
        });
      }
    }

    return list;
  }, [
    isSekelik,
    feedCategory,
    upcomingAgendas,
    todayPlh,
    todayAbsences,
    snapshot.users,
    currentUser,
    setSelectedAgendaDetail,
    onOpenStaffModal,
  ]);

  const greetingPrefix = getGreetingWib(now);

  const greetingName = useMemo(() => {
    if (!currentUser?.nama) return 'Sekelik';
    const first = currentUser.nama.split(',')[0].trim().split(' ');
    return first.slice(0, 2).join(' ');
  }, [currentUser]);

  const openAgendaCard = (ag: AgendaItem) => {
    setSelectedAgendaDetail(ag);
  };

  return (
    <div className="space-y-5">
      {/* 1. Reference-Inspired Compact Greeting Strip */}
      <div className="flex items-center justify-between gap-3">
        <button
          type="button"
          onClick={() => setAuthModalMode(currentUser ? 'profile' : 'login')}
          className="flex min-w-0 flex-1 items-center gap-3 text-left"
        >
          <span className="flex h-11 w-11 shrink-0 items-center justify-center overflow-hidden rounded-full border border-[#E5EAF1] bg-pintu-primary text-xs font-bold text-pintu-accent shadow-xs dark:border-[#1E3557]">
            {currentUser ? (
              <UserAvatar
                avatarUrl={currentUser.avatarUrl}
                nama={currentUser.nama}
                token={token}
                className="h-full w-full object-cover"
              />
            ) : (
              <img
                src="/assets/emblem-pintu.webp"
                alt="PINTU"
                width={28}
                height={28}
                decoding="async"
                referrerPolicy="no-referrer"
                className="h-7 w-7 object-contain"
              />
            )}
          </span>
          <div className="min-w-0 flex-1">
            <p className="truncate font-display text-base font-bold text-slate-900 dark:text-slate-100">
              {greetingPrefix}, {greetingName}
            </p>
            <p className="truncate text-xs text-slate-500 dark:text-slate-300">
              {formatTanggalIndo(today, true)}
            </p>
          </div>
        </button>

        {!currentUser && (
          <button
            type="button"
            onClick={() => setAuthModalMode('login')}
            className="inline-flex min-h-[40px] shrink-0 items-center gap-1.5 rounded-xl bg-pintu-primary px-3.5 text-xs font-semibold text-pintu-on-primary shadow-xs dark:bg-pintu-accent dark:text-pintu-on-accent"
          >
            <LogIn className="h-3.5 w-3.5" />
            Masuk
          </button>
        )}
      </div>

      {/* 2. Search Bar + Solid Filter Square Button */}
      <div className="relative">
        <div className="flex items-center gap-2.5">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="search"
              value={mobileSearch}
              onChange={(e) => setMobileSearch(e.target.value)}
              placeholder="Cari agenda pimpinan atau lokasi..."
              className="h-12 w-full rounded-2xl border border-[#E5EAF1] bg-white pr-3.5 pl-10 text-xs text-slate-900 shadow-xs outline-none transition-colors duration-200 focus:border-pintu-primary dark:border-[#243B61] dark:bg-[#0F1F38] dark:text-slate-100 dark:focus:border-pintu-accent"
            />
          </div>
          <button
            type="button"
            onClick={() => setStatusFilterOpen((v) => !v)}
            aria-label="Filter status agenda"
            className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-pintu-primary text-pintu-on-primary shadow-xs transition active:scale-[0.97] dark:bg-pintu-accent dark:text-pintu-on-accent"
          >
            <SlidersHorizontal className="h-4 w-4" />
          </button>
        </div>

        {/* Live Search Dropdown */}
        {searchResults.length > 0 && (
          <div className="absolute right-0 left-0 top-14 z-30 overflow-hidden rounded-2xl border border-[#E5EAF1] bg-white shadow-lg dark:border-[#243B61] dark:bg-[#0F1F38]">
            {searchResults.map((ag) => (
              <button
                key={ag.agendaId}
                type="button"
                onClick={() => {
                  openAgendaCard(ag);
                  setMobileSearch('');
                }}
                className="flex w-full flex-col gap-0.5 border-b border-[#E5EAF1] px-4 py-3 text-left text-xs last:border-b-0 hover:bg-slate-50 dark:border-[#243B61] dark:hover:bg-[#152A4A]"
              >
                <span className="font-semibold text-slate-900 dark:text-slate-100">{ag.judul}</span>
                <span className="text-[11px] text-slate-500 dark:text-slate-300">
                  {formatTanggalIndo(ag.tanggal)} · {formatRentangJamWib(ag.jamMulai, ag.jamSelesai)} · {ag.lokasi}
                </span>
              </button>
            ))}
          </div>
        )}

        {/* Quick Status Filter Strip when Filter Button Tapped */}
        {statusFilterOpen && (
          <div className="mt-2.5 flex items-center gap-1.5 overflow-x-auto rounded-2xl border border-[#E5EAF1] bg-white p-1.5 dark:border-[#243B61] dark:bg-[#0F1F38]">
            {(['Semua', 'Aktif', 'Selesai'] as const).map((st) => (
              <button
                key={st}
                type="button"
                onClick={() => setAgendaFilter(st)}
                className={`min-h-[36px] flex-1 rounded-xl px-3 text-xs font-medium whitespace-nowrap transition ${
                  agendaFilter === st
                    ? 'bg-pintu-primary text-pintu-on-primary dark:bg-pintu-accent dark:text-pintu-on-accent'
                    : 'text-slate-600 dark:text-slate-300'
                }`}
              >
                Agenda: {st}
              </button>
            ))}
          </div>
        )}
      </div>

      {/* 3. Featured Dark Hero Card with Photo Scrim, CTA & Slide Dots */}
      <div className="relative overflow-hidden rounded-3xl bg-pintu-primary shadow-sm">
        <img
          src="/assets/kanwil-lampung.webp"
          alt="Kantor Wilayah DJPb Provinsi Lampung"
          decoding="async"
          referrerPolicy="no-referrer"
          className="absolute inset-0 h-full w-full object-cover opacity-35"
        />
        <div className="absolute inset-0 bg-gradient-to-r from-[#092653]/95 via-[#092653]/85 to-[#092653]/55" />
        <div className="relative z-10 p-5">
          <p className="text-[11px] font-medium text-pintu-accent">
            {snapshot.config.namaInstansi}
          </p>
          <h2 className="mt-1 font-display text-lg font-bold leading-snug text-white">
            {activeSlide.title}
          </h2>
          <p className="mt-1 max-w-[92%] text-xs leading-relaxed text-slate-200">
            {activeSlide.subtitle}
          </p>

          <div className="mt-4 flex items-center justify-between gap-3">
            <button
              type="button"
              onClick={activeSlide.action}
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-full bg-pintu-accent px-4 py-2 text-xs font-bold text-pintu-on-accent shadow-sm transition active:scale-[0.98]"
            >
              {activeSlide.ctaLabel}
              <ArrowRight className="h-3.5 w-3.5" />
            </button>

            <div className="flex items-center gap-1.5" role="tablist" aria-label="Slide banner">
              {heroSlides.map((_, idx) => {
                const isActive = idx === heroSlide % heroSlides.length;
                return (
                  <button
                    key={idx}
                    type="button"
                    aria-label={`Slide ${idx + 1}`}
                    onClick={() => setHeroSlide(idx)}
                    className={`h-2 rounded-full transition-all ${
                      isActive ? 'w-5 bg-white' : 'w-2 bg-white/45'
                    }`}
                  />
                );
              })}
            </div>
          </div>
        </div>
      </div>

      {/* 4. Three Quick-Action Rounded Tiles */}
      <div className="grid grid-cols-3 gap-2.5">
        {quickTiles.map((tile) => {
          const Icon = tile.icon;
          return (
            <button
              key={tile.id}
              type="button"
              onClick={tile.onClick}
              className="relative flex min-h-[92px] flex-col items-center justify-center gap-2 rounded-2xl border border-[#E5EAF1] bg-white p-3 text-center shadow-xs transition active:scale-[0.98] dark:border-[#243B61] dark:bg-[#0F1F38]"
            >
              {tile.badge && (
                <span className="font-mono-tabular absolute top-2 right-2 rounded-full bg-pintu-accent px-1.5 py-0.5 text-[10px] font-bold text-pintu-on-accent">
                  {tile.badge}
                </span>
              )}
              <span className="flex h-10 w-10 items-center justify-center rounded-full bg-[#F3F5F9] text-pintu-ink dark:bg-[#152A4A] dark:text-pintu-accent-dark">
                <Icon className="h-4.5 w-4.5" />
              </span>
              <span className="w-full truncate text-xs font-semibold text-slate-800 dark:text-slate-100">
                {tile.label}
              </span>
            </button>
          );
        })}
      </div>

      <PengumumanCard
        compact
        pengumumanList={snapshot.pengumuman || []}
        isSekelik={isSekelik}
        canManage={canManageInfo}
        pendingFocusRecordId={pendingFocusRecordId}
        onClearFocusRecordId={clearPendingFocusRecordId}
        onCreate={async (formPayload) => {
          await performAction('createPengumuman', formPayload as unknown as Record<string, unknown>);
          notify(
            'success',
            formPayload.kirimNotifikasi
              ? 'Pengumuman diterbitkan dan notifikasi dikirim ke seluruh pegawai.'
              : 'Pengumuman berhasil diterbitkan.',
          );
        }}
        onUpdate={async (formPayload) => {
          await performAction('updatePengumuman', formPayload as unknown as Record<string, unknown>);
          notify('success', 'Pengumuman berhasil diperbarui.');
        }}
        onDelete={async (pengumumanId) => {
          await performAction('deletePengumuman', { pengumumanId });
          notify('success', 'Pengumuman dihapus.');
        }}
      />

      {/* Antrean Layanan Bagian Umum khusus Pelaksana TURT */}
      {!isSekelik && hasRole(currentUser, 'Pelaksana TURT') && (
        <TurtActionQueueCard compact snapshot={snapshot} onNavigateMenu={setActiveMenu} />
      )}

      {/* 5. Horizontal Featured Carousel: Agenda Hari Ini */}
      <section id="mobile-featured-agenda" className="space-y-3">
        <div className="flex items-center justify-between gap-2">
          <h3 className="font-display text-base font-bold text-slate-900 dark:text-slate-100">
            Agenda Hari Ini ({todayAgendas.length})
          </h3>
          <div className="flex items-center gap-2">
            {canGenerateBrief && (
              <button
                type="button"
                onClick={handleCopyMobileBrief}
                className="inline-flex min-h-[36px] items-center gap-1 rounded-lg border border-[#E5EAF1] bg-white px-2.5 text-[11px] font-semibold text-pintu-ink dark:border-[#243B61] dark:bg-[#0F1F38] dark:text-pintu-accent-dark"
              >
                {briefCopied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                {briefCopied ? 'Tersalin' : 'Brief'}
              </button>
            )}
            {canAccessMenu(currentUser, 'kalender') && (
              <button
                type="button"
                onClick={() => setActiveMenu('kalender')}
                className="inline-flex min-h-[36px] items-center gap-0.5 text-xs font-semibold text-pintu-ink dark:text-pintu-accent-dark"
              >
                Lihat Semua
                <ChevronRight className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
        </div>

        {todayAgendas.length === 0 ? (
          <div className="rounded-2xl border border-[#E5EAF1] bg-white px-4 py-7 text-center text-xs text-slate-500 dark:border-[#243B61] dark:bg-[#0F1F38] dark:text-slate-300">
            Tidak ada agenda pimpinan dengan filter "{agendaFilter}" hari ini.
          </div>
        ) : (
          <div className="-mx-4 flex snap-x snap-mandatory gap-3 overflow-x-auto px-4 pb-1">
            {todayAgendas.map((ag) => {
              const isPinned = pinnedIds.includes(ag.agendaId);
              const isCancelled = ag.status === 'Dibatalkan';
              const cardTheme = isCancelled
                ? {
                    card: 'border-slate-200 bg-slate-100/90 opacity-85 dark:border-slate-700/80 dark:bg-slate-900/75',
                    coverBg: 'bg-slate-700',
                    overlay: 'from-slate-950/80 via-slate-900/35 to-transparent',
                    divider: 'border-b border-slate-300 dark:border-slate-700',
                    statusText: 'text-slate-500 dark:text-slate-300',
                    priorityText: 'text-slate-500 dark:text-slate-300',
                    dot: 'bg-slate-400',
                    metaText: 'text-slate-500 dark:text-slate-300',
                    pimpinanText: 'text-slate-600 dark:text-slate-200',
                  }
                : ag.prioritas === 'Tinggi'
                  ? {
                      card: 'border-[#D9AA43]/70 bg-gradient-to-b from-[#FFF9EB] to-[#FEF1CF] dark:border-[#D9AA43]/55 dark:from-[#2F230D] dark:to-[#1C160A]',
                      coverBg: 'bg-[#4B3404]',
                      overlay: 'from-[#422D03]/85 via-[#6E4D08]/30 to-transparent',
                      divider: 'border-b-2 border-[#D9AA43]',
                      statusText: 'text-[#8A5A00] dark:text-[#F8D37A]',
                      priorityText: 'text-[#9A6300] dark:text-[#F8D37A]',
                      dot: 'bg-[#D9AA43]',
                      metaText: 'text-[#6B4E16] dark:text-amber-200/90',
                      pimpinanText: 'text-[#523A0D] dark:text-amber-50',
                    }
                  : ag.prioritas === 'Rendah'
                    ? {
                        card: 'border-teal-300/80 bg-gradient-to-b from-[#EFFBFA] to-[#D9F4F2] dark:border-teal-500/45 dark:from-[#0E363E] dark:to-[#0A2229]',
                        coverBg: 'bg-[#073B42]',
                        overlay: 'from-[#05353C]/85 via-[#0B5661]/30 to-transparent',
                        divider: 'border-b-2 border-teal-500 dark:border-teal-400',
                        statusText: 'text-teal-800 dark:text-teal-200',
                        priorityText: 'text-teal-800 dark:text-teal-200',
                        dot: 'bg-teal-500 dark:bg-teal-400',
                        metaText: 'text-teal-900/75 dark:text-teal-200/90',
                        pimpinanText: 'text-teal-950 dark:text-teal-50',
                      }
                    : {
                        card: 'border-[#E5EAF1] bg-white dark:border-[#243B61] dark:bg-[#0F1F38]',
                        coverBg: 'bg-pintu-primary',
                        overlay: 'from-slate-950/75 via-slate-950/20 to-transparent',
                        divider: '',
                        statusText: 'text-pintu-ink dark:text-pintu-accent-dark',
                        priorityText: 'text-slate-500 dark:text-slate-300',
                        dot: 'bg-pintu-primary dark:bg-pintu-accent',
                        metaText: 'text-slate-500 dark:text-slate-300',
                        pimpinanText: 'text-slate-600 dark:text-slate-200',
                      };

              return (
                <div
                  key={ag.agendaId}
                  onClick={() => openAgendaCard(ag)}
                  role="button"
                  tabIndex={0}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') openAgendaCard(ag);
                  }}
                  className={`flex aspect-[16/11] w-[256px] shrink-0 snap-start flex-col overflow-hidden rounded-2xl border text-left shadow-xs transition active:scale-[0.99] ${cardTheme.card}`}
                >
                  {/* Visual Cover Band */}
                  <div className={`relative h-[52px] w-full shrink-0 overflow-hidden ${cardTheme.coverBg} ${cardTheme.divider}`}>
                    <img
                      src="/assets/kanwil-lampung.webp"
                      alt={ag.judul}
                      loading="lazy"
                      decoding="async"
                      referrerPolicy="no-referrer"
                      className="h-full w-full object-cover opacity-70"
                    />
                    <div className={`absolute inset-0 bg-gradient-to-r ${cardTheme.overlay}`} />
                    <div className="relative z-10 flex h-full items-center justify-between gap-2 px-3">
                      <span className="font-mono-tabular truncate text-xs font-bold text-white drop-shadow-xs">
                        {formatRentangJamWib(ag.jamMulai, ag.jamSelesai)}
                      </span>
                      <button
                        type="button"
                        aria-label="Simpan agenda"
                        onClick={(e) => togglePin(ag.agendaId, e)}
                        className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-white/85 text-slate-800 backdrop-blur-sm transition dark:bg-[#0A162B]/85 dark:text-slate-100"
                      >
                        <Bookmark
                          className={`h-3.5 w-3.5 ${isPinned ? 'fill-pintu-accent text-pintu-accent' : ''}`}
                        />
                      </button>
                    </div>
                  </div>

                  {/* Compact Card Body */}
                  <div className="flex min-h-0 flex-1 flex-col justify-between px-3 py-2.5">
                    <div className="space-y-1">
                      <div className="flex items-center justify-between gap-2 text-[10.5px]">
                        <span className={`truncate font-semibold ${cardTheme.statusText}`}>
                          {ag.status}
                        </span>
                        <span className={`inline-flex shrink-0 items-center gap-1 font-semibold ${cardTheme.priorityText}`}>
                          <span className={`h-1.5 w-1.5 rounded-full ${cardTheme.dot}`} />
                          {ag.prioritas}
                        </span>
                      </div>
                      <h4 className="line-clamp-2 text-[13px] font-bold leading-snug text-slate-900 dark:text-slate-100">
                        {ag.judul}
                      </h4>
                    </div>

                    <div className="space-y-0.5 text-[10.5px]">
                      <div className={`flex items-center gap-1 ${cardTheme.metaText}`}>
                        <MapPin className="h-3 w-3 shrink-0 opacity-80" />
                        <span className="truncate">{ag.lokasi}</span>
                      </div>
                      <p className={`truncate font-medium ${cardTheme.pimpinanText}`}>
                        {ag.namaPimpinan}
                      </p>
                      <p className={`truncate text-[10px] ${cardTheme.metaText}`}>
                        Direkam oleh{' '}
                        <span className="font-semibold">
                          {resolveAgendaRecorderName(ag, snapshot.users, currentUser)}
                        </span>
                      </p>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* 6. Ringkasan Agenda Mendatang & Info Harian Pegawai */}
      <section id="mobile-feed-section" className="space-y-3">
        <div className="flex items-center justify-between gap-2">
          <h3 className="font-display text-base font-bold text-slate-900 dark:text-slate-100">
            {feedCategory === 'sdm' ? 'Pegawai & Plh Hari Ini' : 'Agenda Mendatang (H+1–7)'}
          </h3>
          {canAccessMenu(currentUser, 'kalender') && (
            <button
              type="button"
              onClick={() => setActiveMenu('kalender')}
              className="inline-flex min-h-[44px] items-center gap-0.5 text-xs font-semibold text-pintu-ink dark:text-pintu-accent-dark"
            >
              Lihat Semua
              <ChevronRight className="h-3.5 w-3.5" />
            </button>
          )}
        </div>

        {/* Segmented Filter: Jadwal Mendatang vs Pegawai & Plh */}
        {!isSekelik && feedCategories.length > 0 && (
          <div className="grid grid-cols-2 gap-1.5 rounded-2xl border border-[#E5EAF1] bg-white p-1 transition-colors duration-200 dark:border-[#243B61] dark:bg-[#0F1F38]">
            {feedCategories.map((cat) => {
              const active = feedCategory === cat.id;
              return (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => setFeedCategory(cat.id)}
                  className={`min-h-[40px] rounded-xl px-3 text-xs font-semibold whitespace-nowrap transition ${
                    active
                      ? 'bg-pintu-primary text-pintu-on-primary shadow-xs dark:bg-pintu-accent dark:text-pintu-on-accent'
                      : 'text-slate-600 dark:text-slate-200'
                  }`}
                >
                  {cat.label}
                </button>
              );
            })}
          </div>
        )}

        {/* Vertical Compact Schedule / Staff Rows */}
        <div className="space-y-2.5">
          {feedRows.length === 0 ? (
            <div className="rounded-2xl border border-[#E5EAF1] bg-white px-4 py-6 text-center text-xs text-slate-500 transition-colors duration-200 dark:border-[#243B61] dark:bg-[#0F1F38] dark:text-slate-300">
              {feedCategory === 'sdm'
                ? 'Semua pegawai hadir bertugas dan tidak ada penunjukan Plh/Plt hari ini.'
                : 'Belum ada agenda mendatang dalam 7 hari ke depan.'}
            </div>
          ) : (
            feedRows.map((item) => {
              const Icon = item.icon;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={item.onClick}
                  className="flex min-h-[68px] w-full items-center gap-3.5 rounded-2xl border border-[#E5EAF1] bg-white p-3 text-left shadow-xs transition active:scale-[0.99] dark:border-[#243B61] dark:bg-[#0F1F38] dark:hover:border-[#2F4D7B] dark:hover:bg-[#152A4A]"
                >
                  <div
                    className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl ${item.toneClass}`}
                  >
                    <Icon className="h-5 w-5" />
                  </div>
                  <div className="min-w-0 flex-1 space-y-0.5">
                    <div className="flex items-center justify-between gap-2 text-[11px]">
                      <span className="truncate font-medium text-slate-500 dark:text-slate-400">
                        {item.category}
                      </span>
                      <span className="font-mono-tabular shrink-0 font-semibold text-pintu-ink dark:text-pintu-accent-dark">
                        {item.metric}
                      </span>
                    </div>
                    <p className="truncate text-sm font-bold text-slate-900 dark:text-slate-100">
                      {item.title}
                    </p>
                    <p className="truncate text-xs text-slate-500 dark:text-slate-300">
                      {item.subtitle}
                    </p>
                    {item.footer && (
                      <p className="truncate text-[11px] text-slate-500 dark:text-slate-400">
                        {item.footer}
                      </p>
                    )}
                  </div>
                  <ChevronRight className="h-4 w-4 shrink-0 text-slate-400 dark:text-slate-400" />
                </button>
              );
            })
          )}
        </div>
      </section>

      <PortalAplikasiCard
        compact
        apps={snapshot.config.portalAplikasi || []}
        isAdmin={isAdmin}
        isSekelik={isSekelik}
        onManageLinks={() => {
          setPengaturanSubmenu('portal-aplikasi');
          setActiveMenu('pengaturan');
        }}
        onReorderApps={
          isAdmin
            ? (nextApps) => {
                performAction('updateConfig', { portalAplikasi: nextApps })
                  .then(() => notify('success', 'Urutan kartu Portal Aplikasi Terkait diperbarui.'))
                  .catch((err) =>
                    notify('error', err instanceof Error ? err.message : 'Gagal memperbarui urutan aplikasi.'),
                  );
              }
            : undefined
        }
      />

      {!isSekelik && (
        <>
          {canViewMtlRadar && (
            <ExpiryRadarCard
              compact
              summary={mtlRadarSummary}
              todayWib={today}
              appName={snapshot.config.namaAplikasi}
              onNotify={notify}
              onNavigateMenu={setActiveMenu}
            />
          )}

          {canViewNko(currentUser) && (
            <NkoInfographicCard
              compact
              records={snapshot.config.nkoRecords || []}
              canManage={canManageNko(currentUser)}
              onOpenManager={() => setActiveMenu('kinerja-dokumen')}
            />
          )}

          <PegawaiInfographicCard
            compact
            records={snapshot.dataPegawai || []}
            unitKerjaList={snapshot.unitKerja}
            canManagePegawai={canAccessMenu(currentUser, 'kehadiran-pegawai')}
            onNavigateToUpload={() => setActiveMenu('kehadiran-pegawai')}
          />
        </>
      )}
    </div>
  );
};

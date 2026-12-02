import React, { useMemo, useState } from 'react';
import {
  ArrowRight,
  BarChart3,
  Bookmark,
  Briefcase,
  Building2,
  Calendar,
  CalendarDays,
  CalendarPlus,
  Car,
  ChevronRight,
  Clock,
  Fuel,
  Home,
  LogIn,
  MapPin,
  Package,
  Search,
  SlidersHorizontal,
  Users,
  Wallet,
} from 'lucide-react';
import { usePintu } from '../context/PintuContext';
import type { AgendaItem, HunianRumdin, MenuId } from '../types/pintu';
import { addDaysIso, formatRentangJamWib, formatRupiahCompact, formatTanggalIndo, getTodayWib } from '../utils/formatters';
import { canAccessMenu, isSekelikGuest } from '../utils/rbac';
import { RealTimeAvailabilityWidget } from './AvailabilityWidget';
import { UserAvatar } from './UserAvatar';

interface MobileDashboardViewProps {
  onOpenStaffModal: () => void;
  onSelectHunian: (h: HunianRumdin) => void;
}

type FeedCategory = 'semua' | 'mendatang' | 'aset' | 'sdm' | 'rumdin' | 'anggaran';

export const MobileDashboardView: React.FC<MobileDashboardViewProps> = ({
  onOpenStaffModal,
  onSelectHunian,
}) => {
  const {
    snapshot,
    currentUser,
    token,
    setActiveMenu,
    setSelectedAgendaDetail,
    setAuthModalMode,
  } = usePintu();

  const isSekelik = isSekelikGuest(currentUser);
  const today = getTodayWib();

  const [mobileSearch, setMobileSearch] = useState('');
  const [heroSlide, setHeroSlide] = useState(0);
  const [statusFilterOpen, setStatusFilterOpen] = useState(false);
  const [agendaFilter, setAgendaFilter] = useState<'Semua' | 'Aktif' | 'Selesai'>('Semua');
  const [feedCategory, setFeedCategory] = useState<FeedCategory>('semua');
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

  const pendingAtk = useMemo(() => {
    return snapshot.permintaanAtk.filter((r) => r.status === 'Menunggu' || r.status === 'Disetujui');
  }, [snapshot.permintaanAtk]);

  const todayAbsences = useMemo(() => {
    return snapshot.ketidakhadiran.filter((k) => k.tanggalMulai <= today && k.tanggalSelesai >= today);
  }, [snapshot.ketidakhadiran, today]);

  const todayPlh = useMemo(() => {
    return snapshot.penunjukanPlh.filter((p) => p.tanggalMulai <= today && p.tanggalSelesai >= today);
  }, [snapshot.penunjukanPlh, today]);

  const activeRumdin = useMemo(() => {
    return snapshot.hunianRumdin.filter((h) => h.status === 'Aktif');
  }, [snapshot.hunianRumdin]);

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
        ];

    return baseSlides;
  }, [
    isSekelik,
    todayAgendas.length,
    upcomingAgendas.length,
    activeVehicleLoans.length,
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
      return [
        { id: 'semua' as FeedCategory, label: 'Semua Mendatang' },
        { id: 'mendatang' as FeedCategory, label: 'Besok (H+1)' },
      ];
    }
    const tabs: Array<{ id: FeedCategory; label: string }> = [
      { id: 'semua', label: 'Semua' },
      { id: 'mendatang', label: 'Agenda H+1–7' },
    ];
    if (canAccessMenu(currentUser, 'peminjaman') || canAccessMenu(currentUser, 'atk')) {
      tabs.push({ id: 'aset', label: 'Armada & ATK' });
    }
    tabs.push({ id: 'sdm', label: 'Pegawai & Plh' });
    tabs.push({ id: 'rumdin', label: 'Rumah Dinas' });
    if (
      canAccessMenu(currentUser, 'belanja-ringkasan') ||
      canAccessMenu(currentUser, 'belanja-rencana')
    ) {
      tabs.push({ id: 'anggaran', label: 'Anggaran' });
    }
    return tabs;
  }, [isSekelik, currentUser]);

  interface FeedRow {
    id: string;
    category: string;
    title: string;
    subtitle: string;
    metric: string;
    icon: React.FC<{ className?: string }>;
    toneClass: string;
    onClick: () => void;
  }

  const feedRows: FeedRow[] = useMemo(() => {
    const list: FeedRow[] = [];

    if (isSekelik) {
      const tomorrow = addDaysIso(today, 1);
      const source =
        feedCategory === 'mendatang'
          ? upcomingAgendas.filter((a) => a.tanggal === tomorrow)
          : upcomingAgendas;

      for (const ag of source.slice(0, 8)) {
        list.push({
          id: ag.agendaId,
          category: formatTanggalIndo(ag.tanggal),
          title: ag.judul,
          subtitle: `${formatRentangJamWib(ag.jamMulai, ag.jamSelesai)} · ${ag.lokasi}`,
          metric: ag.status,
          icon: CalendarDays,
          toneClass: 'bg-pintu-primary/10 text-pintu-ink dark:bg-pintu-accent/15 dark:text-pintu-accent-dark',
          onClick: () => setSelectedAgendaDetail(ag),
        });
      }
      return list;
    }

    if (feedCategory === 'semua' || feedCategory === 'mendatang') {
      for (const ag of upcomingAgendas.slice(0, feedCategory === 'mendatang' ? 8 : 3)) {
        list.push({
          id: `ag-${ag.agendaId}`,
          category: `Agenda · ${formatTanggalIndo(ag.tanggal)}`,
          title: ag.judul,
          subtitle: `${formatRentangJamWib(ag.jamMulai, ag.jamSelesai)} · ${ag.namaPimpinan}`,
          metric: ag.status,
          icon: CalendarDays,
          toneClass: 'bg-pintu-primary/10 text-pintu-ink dark:bg-pintu-accent/15 dark:text-pintu-accent-dark',
          onClick: () => setSelectedAgendaDetail(ag),
        });
      }
    }

    if (
      (feedCategory === 'semua' || feedCategory === 'aset') &&
      (canAccessMenu(currentUser, 'peminjaman') || canAccessMenu(currentUser, 'atk'))
    ) {
      for (const p of activeVehicleLoans.slice(0, feedCategory === 'aset' ? 6 : 2)) {
        list.push({
          id: `pjm-${p.pinjamId}`,
          category: 'Peminjaman Armada',
          title: p.namaAset,
          subtitle: `${p.tujuan} · ${p.namaPemohon}`,
          metric: p.status,
          icon: Car,
          toneClass: 'bg-sky-100 text-sky-800 dark:bg-sky-900/40 dark:text-sky-300',
          onClick: () => setActiveMenu('peminjaman'),
        });
      }
      for (const req of pendingAtk.slice(0, feedCategory === 'aset' ? 4 : 1)) {
        list.push({
          id: `atk-${req.reqId}`,
          category: 'Permintaan ATK',
          title: req.items.map((i) => i.namaBarang).join(', '),
          subtitle: `${req.namaPemohon} · ${req.keperluan}`,
          metric: req.status,
          icon: Package,
          toneClass: 'bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-300',
          onClick: () => setActiveMenu('atk'),
        });
      }
    }

    if (feedCategory === 'semua' || feedCategory === 'sdm') {
      for (const plh of todayPlh.slice(0, feedCategory === 'sdm' ? 5 : 2)) {
        list.push({
          id: `plh-${plh.plhId}`,
          category: `Penunjukan ${plh.jenis}`,
          title: plh.namaPejabatPlh,
          subtitle: `${plh.jenis} ${plh.jabatanDefinitif}`,
          metric: 'Aktif',
          icon: Briefcase,
          toneClass: 'bg-indigo-100 text-indigo-800 dark:bg-indigo-900/40 dark:text-indigo-300',
          onClick: onOpenStaffModal,
        });
      }
      for (const abs of todayAbsences.slice(0, feedCategory === 'sdm' ? 5 : 2)) {
        list.push({
          id: `abs-${abs.absenId}`,
          category: abs.jenis,
          title: abs.namaPegawai,
          subtitle: abs.lokasiTujuan,
          metric: formatTanggalIndo(abs.tanggalSelesai),
          icon: Users,
          toneClass: 'bg-rose-100 text-rose-800 dark:bg-rose-900/40 dark:text-rose-300',
          onClick: onOpenStaffModal,
        });
      }
    }

    if (feedCategory === 'semua' || feedCategory === 'rumdin') {
      for (const h of activeRumdin.slice(0, feedCategory === 'rumdin' ? 6 : 2)) {
        list.push({
          id: `rum-${h.hunianId}`,
          category: 'Rumah Dinas',
          title: h.namaRumah,
          subtitle: h.namaPenghuni,
          metric: h.status,
          icon: Home,
          toneClass: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-900/40 dark:text-emerald-300',
          onClick: () => onSelectHunian(h),
        });
      }
    }

    if (
      (feedCategory === 'semua' || feedCategory === 'anggaran') &&
      (canAccessMenu(currentUser, 'belanja-ringkasan') ||
        canAccessMenu(currentUser, 'belanja-rencana'))
    ) {
      const targetMenu: MenuId = canAccessMenu(currentUser, 'belanja-ringkasan')
        ? 'belanja-ringkasan'
        : 'belanja-rencana';
      for (const b of snapshot.realisasiBelanja.slice(0, feedCategory === 'anggaran' ? 6 : 2)) {
        const unit = snapshot.unitKerja.find((u) => u.unitId === b.unitId);
        list.push({
          id: `rls-${b.realisasiId}`,
          category: `Realisasi · ${unit?.kodeUnit || b.unitId}`,
          title: b.keterangan,
          subtitle: b.akunBelanja || `TW ${b.triwulan} · Bulan ${b.bulan}`,
          metric: formatRupiahCompact(b.nominalRealisasi),
          icon: BarChart3,
          toneClass: 'bg-amber-100 text-amber-900 dark:bg-amber-900/40 dark:text-amber-300',
          onClick: () => setActiveMenu(targetMenu),
        });
      }
    }

    return list;
  }, [
    isSekelik,
    feedCategory,
    today,
    upcomingAgendas,
    activeVehicleLoans,
    pendingAtk,
    todayPlh,
    todayAbsences,
    activeRumdin,
    snapshot.realisasiBelanja,
    snapshot.unitKerja,
    currentUser,
    setSelectedAgendaDetail,
    setActiveMenu,
    onOpenStaffModal,
    onSelectHunian,
  ]);

  const greetingName = useMemo(() => {
    if (!currentUser?.nama) return 'Tamu PINTU';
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
                src="/assets/aistudio/Golden_Octagonal_Portal_Emblem_c263009d.png"
                alt="PINTU"
                referrerPolicy="no-referrer"
                className="h-7 w-7 object-contain"
              />
            )}
          </span>
          <div className="min-w-0 flex-1">
            <p className="truncate font-display text-base font-bold text-slate-900 dark:text-white">
              Halo, {greetingName}
            </p>
            <p className="truncate text-xs text-slate-500 dark:text-slate-400">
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
              className="h-12 w-full rounded-2xl border border-[#E5EAF1] bg-white pr-3.5 pl-10 text-xs text-slate-900 shadow-xs outline-none focus:border-pintu-primary dark:border-[#1E3557] dark:bg-[#0C1E3A] dark:text-white dark:focus:border-pintu-accent"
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
          <div className="absolute right-0 left-0 top-14 z-30 overflow-hidden rounded-2xl border border-[#E5EAF1] bg-white shadow-lg dark:border-[#1E3557] dark:bg-[#0C1E3A]">
            {searchResults.map((ag) => (
              <button
                key={ag.agendaId}
                type="button"
                onClick={() => {
                  openAgendaCard(ag);
                  setMobileSearch('');
                }}
                className="flex w-full flex-col gap-0.5 border-b border-[#E5EAF1] px-4 py-3 text-left text-xs last:border-b-0 hover:bg-slate-50 dark:border-[#1E3557] dark:hover:bg-slate-800/50"
              >
                <span className="font-semibold text-slate-900 dark:text-white">{ag.judul}</span>
                <span className="text-[11px] text-slate-500 dark:text-slate-400">
                  {formatTanggalIndo(ag.tanggal)} · {formatRentangJamWib(ag.jamMulai, ag.jamSelesai)} · {ag.lokasi}
                </span>
              </button>
            ))}
          </div>
        )}

        {/* Quick Status Filter Strip when Filter Button Tapped */}
        {statusFilterOpen && (
          <div className="mt-2.5 flex items-center gap-1.5 overflow-x-auto rounded-2xl border border-[#E5EAF1] bg-white p-1.5 dark:border-[#1E3557] dark:bg-[#0C1E3A]">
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
          src="/assets/aistudio/Kanwil_DJPb_Kantor_1aba552d.jpg"
          alt="Kantor Wilayah DJPb Provinsi Lampung"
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
              className="relative flex min-h-[92px] flex-col items-center justify-center gap-2 rounded-2xl border border-[#E5EAF1] bg-white p-3 text-center shadow-xs transition active:scale-[0.98] dark:border-[#1E3557] dark:bg-[#0C1E3A]"
            >
              {tile.badge && (
                <span className="font-mono-tabular absolute top-2 right-2 rounded-full bg-pintu-accent px-1.5 py-0.5 text-[10px] font-bold text-pintu-on-accent">
                  {tile.badge}
                </span>
              )}
              <span className="flex h-10 w-10 items-center justify-center rounded-full bg-[#F3F5F9] text-pintu-ink dark:bg-[#091830] dark:text-pintu-accent-dark">
                <Icon className="h-4.5 w-4.5" />
              </span>
              <span className="w-full truncate text-xs font-semibold text-slate-800 dark:text-slate-100">
                {tile.label}
              </span>
            </button>
          );
        })}
      </div>

      {/* 5. Horizontal Featured Carousel: Agenda Hari Ini */}
      <section id="mobile-featured-agenda" className="space-y-3">
        <div className="flex items-center justify-between gap-2">
          <h3 className="font-display text-base font-bold text-slate-900 dark:text-white">
            Agenda Hari Ini ({todayAgendas.length})
          </h3>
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

        {todayAgendas.length === 0 ? (
          <div className="rounded-2xl border border-[#E5EAF1] bg-white px-4 py-7 text-center text-xs text-slate-500 dark:border-[#1E3557] dark:bg-[#0C1E3A] dark:text-slate-400">
            Tidak ada agenda pimpinan dengan filter "{agendaFilter}" hari ini.
          </div>
        ) : (
          <div className="-mx-4 flex snap-x snap-mandatory gap-3 overflow-x-auto px-4 pb-1">
            {todayAgendas.map((ag) => {
              const isPinned = pinnedIds.includes(ag.agendaId);
              const isCancelled = ag.status === 'Dibatalkan';
              const cardTheme = isCancelled
                ? {
                    card: 'border-slate-200 bg-slate-100/90 opacity-80 dark:border-slate-700 dark:bg-slate-900/65',
                    coverBg: 'bg-slate-700',
                    overlay: 'from-slate-950/80 via-slate-900/35 to-transparent',
                    divider: 'border-b border-slate-300 dark:border-slate-700',
                    statusText: 'text-slate-500 dark:text-slate-400',
                    priorityText: 'text-slate-500 dark:text-slate-400',
                    dot: 'bg-slate-400',
                    metaText: 'text-slate-500 dark:text-slate-400',
                    pimpinanText: 'text-slate-600 dark:text-slate-300',
                  }
                : ag.prioritas === 'Tinggi'
                  ? {
                      card: 'border-[#D9AA43]/70 bg-gradient-to-b from-[#FFF9EB] to-[#FEF1CF] dark:border-[#D9AA43]/55 dark:from-[#2B210B] dark:to-[#1E1706]',
                      coverBg: 'bg-[#4B3404]',
                      overlay: 'from-[#422D03]/85 via-[#6E4D08]/30 to-transparent',
                      divider: 'border-b-2 border-[#D9AA43]',
                      statusText: 'text-[#8A5A00] dark:text-[#F5CC6E]',
                      priorityText: 'text-[#9A6300] dark:text-[#F5CC6E]',
                      dot: 'bg-[#D9AA43]',
                      metaText: 'text-[#6B4E16] dark:text-amber-100/80',
                      pimpinanText: 'text-[#523A0D] dark:text-amber-50',
                    }
                  : ag.prioritas === 'Rendah'
                    ? {
                        card: 'border-teal-300/80 bg-gradient-to-b from-[#EFFBFA] to-[#D9F4F2] dark:border-teal-600/50 dark:from-[#092C33] dark:to-[#062026]',
                        coverBg: 'bg-[#073B42]',
                        overlay: 'from-[#05353C]/85 via-[#0B5661]/30 to-transparent',
                        divider: 'border-b-2 border-teal-500 dark:border-teal-400',
                        statusText: 'text-teal-800 dark:text-teal-300',
                        priorityText: 'text-teal-800 dark:text-teal-300',
                        dot: 'bg-teal-500 dark:bg-teal-400',
                        metaText: 'text-teal-900/75 dark:text-teal-100/80',
                        pimpinanText: 'text-teal-950 dark:text-teal-50',
                      }
                    : {
                        card: 'border-[#E5EAF1] bg-white dark:border-[#1E3557] dark:bg-[#0C1E3A]',
                        coverBg: 'bg-pintu-primary',
                        overlay: 'from-slate-950/75 via-slate-950/20 to-transparent',
                        divider: '',
                        statusText: 'text-pintu-ink dark:text-pintu-accent-dark',
                        priorityText: 'text-slate-500 dark:text-slate-400',
                        dot: 'bg-pintu-primary dark:bg-pintu-accent',
                        metaText: 'text-slate-500 dark:text-slate-400',
                        pimpinanText: 'text-slate-600 dark:text-slate-300',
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
                  className={`w-[268px] shrink-0 snap-start overflow-hidden rounded-2xl border text-left shadow-xs transition active:scale-[0.99] ${cardTheme.card}`}
                >
                  {/* Visual Cover */}
                  <div className={`relative h-28 overflow-hidden ${cardTheme.coverBg} ${cardTheme.divider}`}>
                    <img
                      src="/assets/aistudio/Kanwil_DJPb_Kantor_1aba552d.jpg"
                      alt={ag.judul}
                      referrerPolicy="no-referrer"
                      className="h-full w-full object-cover opacity-80"
                    />
                    <div className={`absolute inset-0 bg-gradient-to-t ${cardTheme.overlay}`} />
                    <button
                      type="button"
                      aria-label="Simpan agenda"
                      onClick={(e) => togglePin(ag.agendaId, e)}
                      className="absolute top-2.5 right-2.5 flex h-9 w-9 items-center justify-center rounded-full bg-white/85 text-slate-800 backdrop-blur-sm transition dark:bg-slate-900/80 dark:text-white"
                    >
                      <Bookmark
                        className={`h-4 w-4 ${isPinned ? 'fill-pintu-accent text-pintu-accent' : ''}`}
                      />
                    </button>
                    <span className="font-mono-tabular absolute bottom-2.5 left-3 text-xs font-semibold text-white">
                      {formatRentangJamWib(ag.jamMulai, ag.jamSelesai)}
                    </span>
                  </div>

                  {/* Card Body */}
                  <div className="space-y-1.5 p-3.5">
                    <div className="flex items-center justify-between gap-2 text-[11px]">
                      <span className={`truncate font-semibold ${cardTheme.statusText}`}>
                        {ag.status}
                      </span>
                      <span className={`inline-flex shrink-0 items-center gap-1 font-semibold ${cardTheme.priorityText}`}>
                        <span className={`h-1.5 w-1.5 rounded-full ${cardTheme.dot}`} />
                        {ag.prioritas}
                      </span>
                    </div>
                    <h4 className="line-clamp-2 min-h-[36px] text-sm font-bold leading-snug text-slate-900 dark:text-white">
                      {ag.judul}
                    </h4>
                    <div className={`flex items-center gap-1.5 pt-0.5 text-[11px] ${cardTheme.metaText}`}>
                      <MapPin className="h-3.5 w-3.5 shrink-0 opacity-80" />
                      <span className="truncate">{ag.lokasi}</span>
                    </div>
                    <p className={`truncate text-[11px] font-medium ${cardTheme.pimpinanText}`}>
                      {ag.namaPimpinan}
                    </p>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* 6. Filter Tabs + Vertical Cards Feed */}
      <section id="mobile-feed-section" className="space-y-3">
        <div className="flex items-center justify-between gap-2">
          <h3 className="font-display text-base font-bold text-slate-900 dark:text-white">
            {isSekelik ? 'Agenda Mendatang (H+1 s.d. H+7)' : 'Eksplorasi Layanan & Jadwal'}
          </h3>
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

        {/* Horizontal Interactive Category Filter Buttons */}
        <div className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1">
          {feedCategories.map((cat) => {
            const active = feedCategory === cat.id;
            return (
              <button
                key={cat.id}
                type="button"
                onClick={() => setFeedCategory(cat.id)}
                className={`min-h-[38px] shrink-0 rounded-full px-4 text-xs font-semibold whitespace-nowrap transition ${
                  active
                    ? 'bg-pintu-primary text-pintu-on-primary shadow-xs dark:bg-pintu-accent dark:text-pintu-on-accent'
                    : 'border border-[#E5EAF1] bg-white text-slate-700 dark:border-[#1E3557] dark:bg-[#0C1E3A] dark:text-slate-200'
                }`}
              >
                {cat.label}
              </button>
            );
          })}
        </div>

        {/* Vertical Thumbnail List Cards */}
        <div className="space-y-2.5">
          {feedRows.length === 0 ? (
            <div className="rounded-2xl border border-[#E5EAF1] bg-white px-4 py-7 text-center text-xs text-slate-500 dark:border-[#1E3557] dark:bg-[#0C1E3A] dark:text-slate-400">
              Belum ada data untuk kategori ini.
            </div>
          ) : (
            feedRows.map((item) => {
              const Icon = item.icon;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={item.onClick}
                  className="flex w-full items-center gap-3.5 rounded-2xl border border-[#E5EAF1] bg-white p-3 text-left shadow-xs transition active:scale-[0.99] dark:border-[#1E3557] dark:bg-[#0C1E3A]"
                >
                  <div
                    className={`flex h-14 w-14 shrink-0 items-center justify-center rounded-xl ${item.toneClass}`}
                  >
                    <Icon className="h-6 w-6" />
                  </div>
                  <div className="min-w-0 flex-1 space-y-0.5">
                    <div className="flex items-center justify-between gap-2 text-[11px]">
                      <span className="truncate font-semibold uppercase tracking-wide text-slate-400 dark:text-slate-400">
                        {item.category}
                      </span>
                      <span className="font-mono-tabular shrink-0 font-semibold text-pintu-ink dark:text-pintu-accent-dark">
                        {item.metric}
                      </span>
                    </div>
                    <p className="truncate text-sm font-bold text-slate-900 dark:text-white">
                      {item.title}
                    </p>
                    <p className="truncate text-xs text-slate-500 dark:text-slate-400">
                      {item.subtitle}
                    </p>
                  </div>
                  <ChevronRight className="h-4 w-4 shrink-0 text-slate-400" />
                </button>
              );
            })
          )}
        </div>
      </section>

      {/* Ketersediaan Aset & Ruangan Real-Time (Mobile) */}
      {!isSekelik && (
        <RealTimeAvailabilityWidget
          compact
          collapsible
          defaultExpanded={false}
          canRequestLoan={canAccessMenu(currentUser, 'peminjaman')}
          canBookAgenda={canAccessMenu(currentUser, 'rekam-agenda')}
          onPickAsset={() => setActiveMenu('peminjaman')}
          onPickRoom={() => setActiveMenu('rekam-agenda')}
        />
      )}

      {/* Quick Vehicle Fuel Efficiency Footer Card for Non-Sekelik */}
      {!isSekelik && canAccessMenu(currentUser, 'peminjaman') && (
        <button
          type="button"
          onClick={() => setActiveMenu('peminjaman')}
          className="flex w-full items-center justify-between gap-3 rounded-2xl border border-[#E5EAF1] bg-white p-4 text-left shadow-xs dark:border-[#1E3557] dark:bg-[#0C1E3A]"
        >
          <div className="flex items-center gap-3">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-emerald-100 text-emerald-800 dark:bg-emerald-900/40 dark:text-emerald-300">
              <Fuel className="h-5 w-5" />
            </span>
            <div>
              <p className="text-xs font-bold text-slate-900 dark:text-white">
                Monitoring Armada &amp; BBM
              </p>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                {snapshot.kendaraan.length} unit kendaraan dinas · {activeVehicleLoans.length} aktif bertugas
              </p>
            </div>
          </div>
          <Building2 className="h-4 w-4 shrink-0 text-slate-400" />
        </button>
      )}
    </div>
  );
};

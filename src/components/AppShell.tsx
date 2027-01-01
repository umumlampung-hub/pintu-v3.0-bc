import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeftRight,
  Award,
  BarChart3,
  Bell,
  BellRing,
  Briefcase,
  Building2,
  CalendarClock,
  CalendarDays,
  CalendarPlus,
  Car,
  ChevronDown,
  ChevronRight,
  ClipboardCheck,
  Clock,
  Compass,
  Crown,
  FileSpreadsheet,
  FileText,
  FolderOpen,
  Home,
  Layers,
  LayoutDashboard,
  LayoutGrid,
  ListChecks,
  LogIn,
  Menu,
  Moon,
  Newspaper,
  Package,
  Printer,
  RefreshCw,
  Search,
  Send,
  Settings,
  Sun,
  Target,
  UserCheck,
  UserCircle2,
  Users,
  Wallet,
  Wrench,
  X,
} from 'lucide-react';
import { usePintu } from '../context/PintuContext';
import { useWebPush } from '../hooks/useWebPush';
import type { MenuId, PengaturanSubmenuId } from '../types/pintu';
import {
  getQuickAvailabilityWindow,
  getRoomAvailability,
  getVehicleAvailability,
} from '../utils/availability';
import { formatClockWib, formatRentangJamWib, formatTanggalIndo, addDaysIso, getTodayWib } from '../utils/formatters';
import { isPushApiSupported } from '../utils/pushNotifications';
import { canAccessMenu, getEffectiveRoles, hasRole, isNotificationVisibleForActiveRole, isSekelikGuest } from '../utils/rbac';
import { RealTimeAvailabilityWidget } from './AvailabilityWidget';
import { BackToTopButton } from './BackToTopButton';
import { ModalShell } from './CommonUI';
import { DemoModeBar } from './DemoTourOverlay';
import { PullToRefresh } from './PullToRefresh';
import { PwaMotionEnhancer } from './PwaMotionEnhancer';
import { UserAvatar } from './UserAvatar';

const PENGATURAN_ITEMS: Array<{ id: PengaturanSubmenuId; label: string }> = [
  { id: 'konfigurasi', label: 'Konfigurasi Aplikasi & GAS' },
  { id: 'user-audit', label: 'Kelola User & Audit' },
  { id: 'kendaraan-peralatan', label: 'Kendaraan, Peralatan & Driver' },
  { id: 'stok-atk', label: 'Perekaman Stok ATK' },
  { id: 'rumah-dinas-master', label: 'Perekaman Rumah Dinas' },
  { id: 'kategori-agenda', label: 'Kategori Kegiatan/Agenda' },
  { id: 'daftar-ruangan', label: 'Daftar Ruangan' },
  { id: 'wa-organisasi', label: 'WA TURT, Penandatangan & Unit' },
  { id: 'portal-aplikasi', label: 'Portal Aplikasi Terkait' },
  { id: 'google-alerts-rss', label: 'Google Alerts RSS' },
  { id: 'backup-data', label: 'Pencadangan Data (CSV/JSON)' },
  { id: 'panduan-setup', label: 'Panduan Setup & Uji' },
];

export const AppShell: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const {
    snapshot,
    currentUser,
    token,
    activeMenu,
    setActiveMenu,
    pengaturanSubmenu,
    setPengaturanSubmenu,
    themeMode,
    isDark,
    toggleTheme,
    searchQuery,
    setSearchQuery,
    setSelectedAgendaDetail,
    setPendingFocusRecordId,
    setAuthModalMode,
    refreshData,
    isSyncing,
    syncError,
    performAction,
    pushSyncStatus,
    pushSyncError,
    retryPushSync,
    isDemoMode,
    startDemoMode,
  } = usePintu();

  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [mobileDrawerOpen, setMobileDrawerOpen] = useState(false);
  const [mobileMenuSheetOpen, setMobileMenuSheetOpen] = useState(false);
  const [availabilityModalOpen, setAvailabilityModalOpen] = useState(false);
  const [openGroups, setOpenGroups] = useState<Record<string, boolean>>({
    layananUmum: false,
    kehadiran: false,
    kinerja: false,
    belanja: false,
    pengaturan: false,
  });
  const [notifOpen, setNotifOpen] = useState(false);
  const [now, setNow] = useState(() => new Date());
  const { isSubscribed: isPushSubscribed, permission: pushPermission } = useWebPush();

  useEffect(() => {
    const t = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(t);
  }, []);

  useEffect(() => {
    if (activeMenu === 'manajemen-kinerja' || activeMenu.startsWith('kinerja-')) {
      setOpenGroups((prev) => (prev.kinerja ? prev : { ...prev, kinerja: true }));
    }
  }, [activeMenu]);

  const { dateText, timeText } = formatClockWib(now);
  const effectiveRoles = getEffectiveRoles(currentUser);
  const activeRole = effectiveRoles[0] || 'Sekelik';
  const isAdmin = hasRole(currentUser, 'Admin');

  const userUnit = useMemo(() => {
    if (!currentUser) return snapshot.config.namaInstansi;
    const found = snapshot.unitKerja.find((u) => u.unitId === currentUser.unitId);
    return found ? `${snapshot.config.namaInstansi} · ${found.namaUnit}` : snapshot.config.namaInstansi;
  }, [currentUser, snapshot.unitKerja, snapshot.config.namaInstansi]);

  const visibleNotifications = useMemo(() => {
    if (!currentUser) return [];
    return snapshot.notifications.filter((n) => isNotificationVisibleForActiveRole(n, currentUser));
  }, [snapshot.notifications, currentUser]);

  const unreadCount = useMemo(() => {
    if (!currentUser) return 0;
    return visibleNotifications.filter((n) => !Array.isArray(n.isReadBy) || !n.isReadBy.includes(currentUser.userId)).length;
  }, [visibleNotifications, currentUser]);

  const isSekelik = isSekelikGuest(currentUser);

  const searchMatches = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return [];
    const today = getTodayWib();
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
      .slice(0, 6);
  }, [searchQuery, snapshot.agenda, isSekelik]);

  const layananSummary = useMemo(() => {
    if (isSekelik) {
      return {
        freeRooms: 0,
        totalRooms: 0,
        freeVehicles: 0,
        totalVehicles: 0,
        activeLoans: 0,
        pendingAtk: 0,
        activeRumdin: 0,
        openHelpdesk: 0,
        todayAbsences: 0,
        todayPlh: 0,
        kinerjaDokumenCount: 0,
        kinerjaLaporanCount: 0,
        kinerjaMtlDamsCount: 0,
        kinerjaMtlDkroCount: 0,
        kinerjaPrestasiCount: 0,
        realisasiCount: 0,
      };
    }
    const today = getTodayWib();
    const nowWindow = getQuickAvailabilityWindow('now');
    const physicalRooms = getRoomAvailability(snapshot, nowWindow).filter((r) => r.status !== 'Virtual' && r.status !== 'Fleksibel');
    const vehicles = getVehicleAvailability(snapshot, nowWindow);
    const activeKinerjaLinks = (snapshot.config.kinerjaLinks || []).filter((k) => k && k.aktif !== false);
    const countSub = (sub: string) =>
      activeKinerjaLinks.filter((k) => (k.submenu || 'dokumen-kinerja') === sub).length;
    return {
      freeRooms: physicalRooms.filter((r) => r.status === 'Tersedia').length,
      totalRooms: physicalRooms.length,
      freeVehicles: vehicles.filter((v) => v.status === 'Tersedia').length,
      totalVehicles: vehicles.length,
      activeLoans: snapshot.peminjaman.filter((p) =>
        ['Menunggu', 'Disetujui', 'Digunakan'].includes(p.status),
      ).length,
      pendingAtk: snapshot.permintaanAtk.filter((r) => r.status === 'Menunggu' || r.status === 'Disetujui').length,
      activeRumdin: snapshot.hunianRumdin.filter((h) => h.status === 'Aktif').length,
      openHelpdesk: (snapshot.helpdeskSarpras || []).filter((h) =>
        ['Baru', 'Diproses', 'Menunggu Suku Cadang'].includes(h.status),
      ).length,
      todayAbsences: snapshot.ketidakhadiran.filter((k) => k.tanggalMulai <= today && k.tanggalSelesai >= today).length,
      todayPlh: snapshot.penunjukanPlh.filter((p) => p.tanggalMulai <= today && p.tanggalSelesai >= today).length,
      kinerjaDokumenCount: countSub('dokumen-kinerja'),
      kinerjaLaporanCount: countSub('laporan'),
      kinerjaMtlDamsCount: (snapshot.config.mtlDamsRecords || []).length,
      kinerjaMtlDkroCount: (snapshot.config.mtlDkroRecords || []).length,
      kinerjaPrestasiCount: (snapshot.config.prestasiUnitRecords || []).length,
      realisasiCount: snapshot.realisasiBelanja.length,
    };
  }, [isSekelik, snapshot]);

  const navClick = (menu: MenuId) => {
    setActiveMenu(menu);
    setMobileDrawerOpen(false);
    setMobileMenuSheetOpen(false);
  };

  const toggleGroup = (key: string) => {
    setOpenGroups((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const renderSidebarContent = (isMobile = false) => (
    <div className="flex h-full flex-col bg-pintu-primary text-pintu-on-primary transition-colors">
      <div className="flex h-[calc(68px+env(safe-area-inset-top))] shrink-0 items-center gap-3 border-b border-white/15 px-4 pt-[env(safe-area-inset-top)]">
        <img
          src="/assets/emblem-pintu.webp"
          alt="Logo PINTU"
          width={40}
          height={40}
          decoding="async"
          referrerPolicy="no-referrer"
          className="h-10 w-10 shrink-0 rounded-xl border border-pintu-accent/40 object-contain"
        />
        {(sidebarOpen || isMobile) && (
          <div className="min-w-0">
            <p className="font-display text-lg font-bold leading-tight tracking-tight text-pintu-on-primary">PINTU</p>
            <p className="truncate text-[11px] font-medium text-pintu-accent">{snapshot.config.tagline}</p>
          </div>
        )}
      </div>

      <nav className="flex-1 space-y-1 overflow-y-auto px-2.5 py-3 text-xs font-medium">
        {[
          { id: 'dashboard' as MenuId, label: 'Dashboard', icon: LayoutDashboard },
          { id: 'kalender' as MenuId, label: 'Kalender Pimpinan', icon: CalendarDays },
          { id: 'ruang-pimpinan' as MenuId, label: 'Ruang Pimpinan', icon: Crown },
          { id: 'analitik' as MenuId, label: 'Analitik Beban Waktu', icon: BarChart3 },
          { id: 'rekam-agenda' as MenuId, label: 'Rekam Agenda', icon: CalendarPlus },
        ]
          .filter((item) => canAccessMenu(currentUser, item.id))
          .map((item) => {
            const Icon = item.icon;
            const active = activeMenu === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => navClick(item.id)}
                className={`flex w-full items-center gap-3 rounded-lg px-3 py-2.5 transition-colors whitespace-nowrap ${
                  active
                    ? 'bg-pintu-secondary text-pintu-accent'
                    : 'text-pintu-on-primary-muted hover:bg-pintu-on-primary-surface hover:text-pintu-on-primary'
                }`}
              >
                <Icon className="h-4 w-4 shrink-0" />
                {(sidebarOpen || isMobile) && <span className="truncate">{item.label}</span>}
              </button>
            );
          })}

        {(canAccessMenu(currentUser, 'peminjaman') ||
          canAccessMenu(currentUser, 'atk') ||
          canAccessMenu(currentUser, 'rumah-dinas') ||
          canAccessMenu(currentUser, 'helpdesk-sarpras') ||
          canAccessMenu(currentUser, 'analisis-media') ||
          canAccessMenu(currentUser, 'usulan-konten') ||
          canAccessMenu(currentUser, 'kehadiran-lembur')) && (
          <div className="pt-1">
            <button
              type="button"
              onClick={() => toggleGroup('layananUmum')}
              className="flex w-full items-center justify-between gap-2 rounded-lg px-3 py-2.5 text-pintu-on-primary-muted hover:bg-pintu-on-primary-surface hover:text-pintu-on-primary whitespace-nowrap"
            >
              <span className="flex items-center gap-3 truncate">
                <Layers className="h-4 w-4 shrink-0" />
                {(sidebarOpen || isMobile) && <span className="truncate">Layanan Bagian Umum</span>}
              </span>
              {(sidebarOpen || isMobile) &&
                (openGroups.layananUmum ? <ChevronDown className="h-3.5 w-3.5" /> : <ChevronRight className="h-3.5 w-3.5" />)}
            </button>
            {(sidebarOpen || isMobile) && openGroups.layananUmum && (
              <div className="mt-1 space-y-1 pl-6">
                {canAccessMenu(currentUser, 'peminjaman') && (
                  <button
                    type="button"
                    onClick={() => navClick('peminjaman')}
                    className={`flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left transition ${
                      activeMenu === 'peminjaman' ? 'bg-pintu-secondary text-pintu-accent' : 'text-pintu-on-primary-muted hover:bg-pintu-on-primary-surface hover:text-pintu-on-primary'
                    }`}
                  >
                    <Car className="h-3.5 w-3.5 shrink-0" />
                    <span className="truncate">Kendaraan & Peralatan</span>
                  </button>
                )}
                {canAccessMenu(currentUser, 'atk') && (
                  <button
                    type="button"
                    onClick={() => navClick('atk')}
                    className={`flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left transition ${
                      activeMenu === 'atk' ? 'bg-pintu-secondary text-pintu-accent' : 'text-pintu-on-primary-muted hover:bg-pintu-on-primary-surface hover:text-pintu-on-primary'
                    }`}
                  >
                    <Package className="h-3.5 w-3.5 shrink-0" />
                    <span className="truncate">Permintaan ATK</span>
                  </button>
                )}
                {canAccessMenu(currentUser, 'rumah-dinas') && (
                  <button
                    type="button"
                    onClick={() => navClick('rumah-dinas')}
                    className={`flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left transition ${
                      activeMenu === 'rumah-dinas' ? 'bg-pintu-secondary text-pintu-accent' : 'text-pintu-on-primary-muted hover:bg-pintu-on-primary-surface hover:text-pintu-on-primary'
                    }`}
                  >
                    <Home className="h-3.5 w-3.5 shrink-0" />
                    <span className="truncate">Permohonan Rumah Dinas</span>
                  </button>
                )}
                {canAccessMenu(currentUser, 'helpdesk-sarpras') && (
                  <button
                    type="button"
                    onClick={() => navClick('helpdesk-sarpras')}
                    className={`flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left transition ${
                      activeMenu === 'helpdesk-sarpras' ? 'bg-pintu-secondary text-pintu-accent' : 'text-pintu-on-primary-muted hover:bg-pintu-on-primary-surface hover:text-pintu-on-primary'
                    }`}
                  >
                    <Wrench className="h-3.5 w-3.5 shrink-0" />
                    <span className="truncate">Helpdesk Sarpras</span>
                  </button>
                )}
                {canAccessMenu(currentUser, 'analisis-media') && (
                  <button
                    type="button"
                    onClick={() => navClick('analisis-media')}
                    className={`flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left transition ${
                      activeMenu === 'analisis-media' ? 'bg-pintu-secondary text-pintu-accent' : 'text-pintu-on-primary-muted hover:bg-pintu-on-primary-surface hover:text-pintu-on-primary'
                    }`}
                  >
                    <Newspaper className="h-3.5 w-3.5 shrink-0" />
                    <span className="truncate">Analisis Media</span>
                  </button>
                )}
                {canAccessMenu(currentUser, 'usulan-konten') && (
                  <button
                    type="button"
                    onClick={() => navClick('usulan-konten')}
                    className={`flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left transition ${
                      activeMenu === 'usulan-konten' ? 'bg-pintu-secondary text-pintu-accent' : 'text-pintu-on-primary-muted hover:bg-pintu-on-primary-surface hover:text-pintu-on-primary'
                    }`}
                  >
                    <Send className="h-3.5 w-3.5 shrink-0" />
                    <span className="truncate">Usulan Konten Medsos</span>
                  </button>
                )}
                {canAccessMenu(currentUser, 'kehadiran-lembur') && (
                  <button
                    type="button"
                    onClick={() => navClick('kehadiran-lembur')}
                    className={`flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left transition ${
                      activeMenu === 'kehadiran-lembur' ? 'bg-pintu-secondary text-pintu-accent' : 'text-pintu-on-primary-muted hover:bg-pintu-on-primary-surface hover:text-pintu-on-primary'
                    }`}
                  >
                    <Clock className="h-3.5 w-3.5 shrink-0" />
                    <span className="truncate">Pengajuan Lembur</span>
                  </button>
                )}
              </div>
            )}
          </div>
        )}

        {(canAccessMenu(currentUser, 'kehadiran-cuti') ||
          canAccessMenu(currentUser, 'kehadiran-plh') ||
          canAccessMenu(currentUser, 'kehadiran-pegawai')) && (
          <div className="pt-1">
            <button
              type="button"
              onClick={() => toggleGroup('kehadiran')}
              className="flex w-full items-center justify-between gap-2 rounded-lg px-3 py-2.5 text-pintu-on-primary-muted hover:bg-pintu-on-primary-surface hover:text-pintu-on-primary whitespace-nowrap"
            >
              <span className="flex items-center gap-3 truncate">
                <Users className="h-4 w-4 shrink-0" />
                {(sidebarOpen || isMobile) && <span className="truncate">Manajemen Kehadiran</span>}
              </span>
              {(sidebarOpen || isMobile) &&
                (openGroups.kehadiran ? <ChevronDown className="h-3.5 w-3.5" /> : <ChevronRight className="h-3.5 w-3.5" />)}
            </button>
            {(sidebarOpen || isMobile) && openGroups.kehadiran && (
              <div className="mt-1 space-y-1 pl-6">
                {canAccessMenu(currentUser, 'kehadiran-cuti') && (
                  <button
                    type="button"
                    onClick={() => navClick('kehadiran-cuti')}
                    className={`flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left transition ${
                      activeMenu === 'kehadiran-cuti' ? 'bg-pintu-secondary text-pintu-accent' : 'text-pintu-on-primary-muted hover:bg-pintu-on-primary-surface hover:text-pintu-on-primary'
                    }`}
                  >
                    <Briefcase className="h-3.5 w-3.5 shrink-0" />
                    <span className="truncate">Cuti / Diklat / Dinas Luar</span>
                  </button>
                )}
                {canAccessMenu(currentUser, 'kehadiran-plh') && (
                  <button
                    type="button"
                    onClick={() => navClick('kehadiran-plh')}
                    className={`flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left transition ${
                      activeMenu === 'kehadiran-plh' ? 'bg-pintu-secondary text-pintu-accent' : 'text-pintu-on-primary-muted hover:bg-pintu-on-primary-surface hover:text-pintu-on-primary'
                    }`}
                  >
                    <UserCheck className="h-3.5 w-3.5 shrink-0" />
                    <span className="truncate">Penunjukan Plh / Plt</span>
                  </button>
                )}
                {canAccessMenu(currentUser, 'kehadiran-pegawai') && (
                  <button
                    type="button"
                    onClick={() => navClick('kehadiran-pegawai')}
                    className={`flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left transition ${
                      activeMenu === 'kehadiran-pegawai' ? 'bg-pintu-secondary text-pintu-accent' : 'text-pintu-on-primary-muted hover:bg-pintu-on-primary-surface hover:text-pintu-on-primary'
                    }`}
                  >
                    <FileSpreadsheet className="h-3.5 w-3.5 shrink-0" />
                    <span className="truncate">Unggah Data Pegawai</span>
                  </button>
                )}
              </div>
            )}
          </div>
        )}

        {(canAccessMenu(currentUser, 'kinerja-dokumen') ||
          canAccessMenu(currentUser, 'kinerja-laporan') ||
          canAccessMenu(currentUser, 'kinerja-mtl-dams') ||
          canAccessMenu(currentUser, 'kinerja-mtl-dkro') ||
          canAccessMenu(currentUser, 'kinerja-prestasi') ||
          canAccessMenu(currentUser, 'manajemen-kinerja')) && (
          <div className="pt-1">
            <button
              type="button"
              onClick={() => {
                if (!sidebarOpen && !isMobile) {
                  setSidebarOpen(true);
                  setOpenGroups((prev) => ({ ...prev, kinerja: true }));
                } else {
                  toggleGroup('kinerja');
                }
              }}
              className="flex w-full items-center justify-between gap-2 rounded-lg px-3 py-2.5 text-pintu-on-primary-muted hover:bg-pintu-on-primary-surface hover:text-pintu-on-primary whitespace-nowrap"
            >
              <span className="flex items-center gap-3 truncate">
                <Target className="h-4 w-4 shrink-0" />
                {(sidebarOpen || isMobile) && <span className="truncate">Manajemen Kinerja</span>}
              </span>
              {(sidebarOpen || isMobile) &&
                (openGroups.kinerja ? <ChevronDown className="h-3.5 w-3.5" /> : <ChevronRight className="h-3.5 w-3.5" />)}
            </button>
            {(sidebarOpen || isMobile) && openGroups.kinerja && (
              <div className="mt-1 space-y-1 pl-6">
                {canAccessMenu(currentUser, 'kinerja-dokumen') && (
                  <button
                    type="button"
                    onClick={() => navClick('kinerja-dokumen')}
                    className={`flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left transition ${
                      activeMenu === 'kinerja-dokumen' || activeMenu === 'manajemen-kinerja'
                        ? 'bg-pintu-secondary text-pintu-accent'
                        : 'text-pintu-on-primary-muted hover:bg-pintu-on-primary-surface hover:text-pintu-on-primary'
                    }`}
                  >
                    <FolderOpen className="h-3.5 w-3.5 shrink-0" />
                    <span className="truncate">Dokumen Kinerja</span>
                  </button>
                )}
                {canAccessMenu(currentUser, 'kinerja-laporan') && (
                  <button
                    type="button"
                    onClick={() => navClick('kinerja-laporan')}
                    className={`flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left transition ${
                      activeMenu === 'kinerja-laporan'
                        ? 'bg-pintu-secondary text-pintu-accent'
                        : 'text-pintu-on-primary-muted hover:bg-pintu-on-primary-surface hover:text-pintu-on-primary'
                    }`}
                  >
                    <FileText className="h-3.5 w-3.5 shrink-0" />
                    <span className="truncate">Laporan</span>
                  </button>
                )}
                {canAccessMenu(currentUser, 'kinerja-mtl-dams') && (
                  <button
                    type="button"
                    onClick={() => navClick('kinerja-mtl-dams')}
                    className={`flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left transition ${
                      activeMenu === 'kinerja-mtl-dams'
                        ? 'bg-pintu-secondary text-pintu-accent'
                        : 'text-pintu-on-primary-muted hover:bg-pintu-on-primary-surface hover:text-pintu-on-primary'
                    }`}
                  >
                    <ListChecks className="h-3.5 w-3.5 shrink-0" />
                    <span className="truncate">Monitoring MTL DAMS</span>
                  </button>
                )}
                {canAccessMenu(currentUser, 'kinerja-mtl-dkro') && (
                  <button
                    type="button"
                    onClick={() => navClick('kinerja-mtl-dkro')}
                    className={`flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left transition ${
                      activeMenu === 'kinerja-mtl-dkro'
                        ? 'bg-pintu-secondary text-pintu-accent'
                        : 'text-pintu-on-primary-muted hover:bg-pintu-on-primary-surface hover:text-pintu-on-primary'
                    }`}
                  >
                    <ClipboardCheck className="h-3.5 w-3.5 shrink-0" />
                    <span className="truncate">Monitoring MTL DKRO</span>
                  </button>
                )}
                {canAccessMenu(currentUser, 'kinerja-prestasi') && (
                  <button
                    type="button"
                    onClick={() => navClick('kinerja-prestasi')}
                    className={`flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left transition ${
                      activeMenu === 'kinerja-prestasi'
                        ? 'bg-pintu-secondary text-pintu-accent'
                        : 'text-pintu-on-primary-muted hover:bg-pintu-on-primary-surface hover:text-pintu-on-primary'
                    }`}
                  >
                    <Award className="h-3.5 w-3.5 shrink-0" />
                    <span className="truncate">Prestasi Unit</span>
                  </button>
                )}
              </div>
            )}
          </div>
        )}

        {(canAccessMenu(currentUser, 'belanja-ringkasan') ||
          canAccessMenu(currentUser, 'belanja-rencana') ||
          canAccessMenu(currentUser, 'belanja-revisi') ||
          canAccessMenu(currentUser, 'belanja-realisasi')) && (
          <div className="pt-1">
            <button
              type="button"
              onClick={() => toggleGroup('belanja')}
              className="flex w-full items-center justify-between gap-2 rounded-lg px-3 py-2.5 text-pintu-on-primary-muted hover:bg-pintu-on-primary-surface hover:text-pintu-on-primary whitespace-nowrap"
            >
              <span className="flex items-center gap-3 truncate">
                <Wallet className="h-4 w-4 shrink-0" />
                {(sidebarOpen || isMobile) && <span className="truncate">Manajemen Belanja</span>}
              </span>
              {(sidebarOpen || isMobile) &&
                (openGroups.belanja ? <ChevronDown className="h-3.5 w-3.5" /> : <ChevronRight className="h-3.5 w-3.5" />)}
            </button>
            {(sidebarOpen || isMobile) && openGroups.belanja && (
              <div className="mt-1 space-y-1 pl-6">
                {canAccessMenu(currentUser, 'belanja-rencana') && (
                  <button
                    type="button"
                    onClick={() => navClick('belanja-rencana')}
                    className={`flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left transition ${
                      activeMenu === 'belanja-rencana' ? 'bg-pintu-secondary text-pintu-accent' : 'text-pintu-on-primary-muted hover:bg-pintu-on-primary-surface hover:text-pintu-on-primary'
                    }`}
                  >
                    <FileSpreadsheet className="h-3.5 w-3.5 shrink-0" />
                    <span className="truncate">Rekam Rencana Belanja</span>
                  </button>
                )}
                {canAccessMenu(currentUser, 'belanja-revisi') && (
                  <button
                    type="button"
                    onClick={() => navClick('belanja-revisi')}
                    className={`flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left transition ${
                      activeMenu === 'belanja-revisi' ? 'bg-pintu-secondary text-pintu-accent' : 'text-pintu-on-primary-muted hover:bg-pintu-on-primary-surface hover:text-pintu-on-primary'
                    }`}
                  >
                    <ArrowLeftRight className="h-3.5 w-3.5 shrink-0" />
                    <span className="truncate">Rekam Pagu/Revisi Pagu</span>
                  </button>
                )}
                {canAccessMenu(currentUser, 'belanja-realisasi') && (
                  <button
                    type="button"
                    onClick={() => navClick('belanja-realisasi')}
                    className={`flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left transition ${
                      activeMenu === 'belanja-realisasi' ? 'bg-pintu-secondary text-pintu-accent' : 'text-pintu-on-primary-muted hover:bg-pintu-on-primary-surface hover:text-pintu-on-primary'
                    }`}
                  >
                    <Building2 className="h-3.5 w-3.5 shrink-0" />
                    <span className="truncate">Rekam Realisasi Belanja</span>
                  </button>
                )}
                {canAccessMenu(currentUser, 'belanja-ringkasan') && (
                  <button
                    type="button"
                    onClick={() => navClick('belanja-ringkasan')}
                    className={`flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left transition ${
                      activeMenu === 'belanja-ringkasan' ? 'bg-pintu-secondary text-pintu-accent' : 'text-pintu-on-primary-muted hover:bg-pintu-on-primary-surface hover:text-pintu-on-primary'
                    }`}
                  >
                    <BarChart3 className="h-3.5 w-3.5 shrink-0" />
                    <span className="truncate">Ringkasan Pagu &amp; Penyerapan</span>
                  </button>
                )}
              </div>
            )}
          </div>
        )}

        {canAccessMenu(currentUser, 'laporan') && (
          <div className="pt-1">
            <button
              type="button"
              onClick={() => navClick('laporan')}
              className={`flex w-full items-center gap-3 rounded-lg px-3 py-2.5 transition-colors whitespace-nowrap ${
                activeMenu === 'laporan'
                  ? 'bg-pintu-secondary text-pintu-accent'
                  : 'text-pintu-on-primary-muted hover:bg-pintu-on-primary-surface hover:text-pintu-on-primary'
              }`}
            >
              <Printer className="h-4 w-4 shrink-0" />
              {(sidebarOpen || isMobile) && <span className="truncate">Cetak Laporan PDF</span>}
            </button>
          </div>
        )}

        {canAccessMenu(currentUser, 'pengaturan') && (
          <div className="pt-1">
            <button
              type="button"
              onClick={() => toggleGroup('pengaturan')}
              className="flex w-full items-center justify-between gap-2 rounded-lg px-3 py-2.5 text-pintu-on-primary-muted hover:bg-pintu-on-primary-surface hover:text-pintu-on-primary whitespace-nowrap"
            >
              <span className="flex items-center gap-3 truncate">
                <Settings className="h-4 w-4 shrink-0" />
                {(sidebarOpen || isMobile) && <span className="truncate">Pengaturan</span>}
              </span>
              {(sidebarOpen || isMobile) &&
                (openGroups.pengaturan ? <ChevronDown className="h-3.5 w-3.5" /> : <ChevronRight className="h-3.5 w-3.5" />)}
            </button>
            {(sidebarOpen || isMobile) && openGroups.pengaturan && (
              <div className="mt-1 space-y-1 pl-6">
                {PENGATURAN_ITEMS.map((sub) => (
                  <button
                    key={sub.id}
                    type="button"
                    onClick={() => {
                      setPengaturanSubmenu(sub.id);
                      navClick('pengaturan');
                    }}
                    className={`flex w-full items-center rounded-lg px-3 py-1.5 text-left transition ${
                      activeMenu === 'pengaturan' && pengaturanSubmenu === sub.id
                        ? 'bg-pintu-secondary text-pintu-accent'
                        : 'text-pintu-on-primary-muted hover:bg-pintu-on-primary-surface hover:text-pintu-on-primary'
                    }`}
                  >
                    <span className="truncate">{sub.label}</span>
                  </button>
                ))}
              </div>
            )}
          </div>
        )}
      </nav>

      <div className="border-t border-white/15 p-3">
        {(sidebarOpen || isMobile) && (
          <div className="text-[11px] leading-snug text-pintu-on-primary-muted">
            <p className="font-medium text-pintu-on-primary">{snapshot.config.namaInstansi}</p>
            <p className="opacity-80">Copyright@2027-Pintu v3.0</p>
          </div>
        )}
      </div>
    </div>
  );

  return (
    <div className="flex min-h-screen bg-[#F3F5F9] text-slate-900 transition-colors duration-200 dark:bg-[#081326] dark:text-slate-100">
      {/* Desktop Collapsible Sidebar */}
      <aside
        className={`no-print hidden shrink-0 transition-all duration-200 lg:block ${
          sidebarOpen ? 'w-64' : 'w-[72px]'
        }`}
      >
        <div className="sticky top-0 h-screen">{renderSidebarContent(false)}</div>
      </aside>

      {/* Mobile Drawer */}
      {mobileDrawerOpen && (
        <div className="no-print fixed inset-0 z-50 flex lg:hidden">
          <div className="animate-modal-backdrop fixed inset-0 bg-slate-950/55" onClick={() => setMobileDrawerOpen(false)} />
          <div className="animate-drawer-blur-in relative z-10 h-full w-72 max-w-[85vw]">{renderSidebarContent(true)}</div>
        </div>
      )}

      <div className="flex min-w-0 flex-1 flex-col">
        {/* Header Bar */}
        <header className="no-print sticky top-0 z-30 border-b border-[#E5EAF1] bg-white/95 pt-[calc(0.5rem+env(safe-area-inset-top))] pr-[max(1rem,env(safe-area-inset-right))] pb-2 pl-[max(1rem,env(safe-area-inset-left))] backdrop-blur-sm transition-colors duration-200 dark:border-[#243B61] dark:bg-[#0F1F38]/95 lg:flex lg:h-[calc(68px+env(safe-area-inset-top))] lg:items-center lg:px-6 lg:pt-[env(safe-area-inset-top)] lg:pb-0">
          <div className="flex w-full items-center justify-between gap-2.5 md:gap-3">
            <div className="flex min-w-0 flex-1 items-center gap-2.5 lg:gap-3">
              <button
                type="button"
                onClick={() => {
                  if (window.innerWidth < 1024) {
                    setMobileMenuSheetOpen((v) => !v);
                  } else {
                    setSidebarOpen((v) => !v);
                  }
                }}
                aria-label="Buka atau tutup menu navigasi"
                className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-[#E5EAF1] text-slate-700 transition hover:bg-slate-100 dark:border-[#1E3557] dark:text-slate-200 dark:hover:bg-slate-800 lg:h-9 lg:w-9 lg:rounded-lg"
              >
                <Menu className="h-4 w-4" />
              </button>
              <div className="min-w-0 flex-1">
                <p className="truncate text-xs font-semibold text-pintu-ink dark:text-pintu-accent-dark">
                  {userUnit}
                </p>
                <p className="font-mono-tabular truncate text-[11px] text-slate-500 dark:text-slate-400">
                  {dateText} · {timeText}
                </p>
              </div>
            </div>

            {/* Search Box (Desktop / Tablet; Mobile dashboard includes native search) */}
            <div className="relative hidden md:block md:w-48 md:shrink-0 lg:w-56 xl:w-72">
              <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Cari agenda pimpinan atau lokasi..."
                className="w-full rounded-lg border border-[#E5EAF1] bg-[#F3F5F9] py-2 pr-3 pl-9 text-xs text-slate-900 outline-none focus:border-pintu-primary focus:bg-white dark:border-[#1E3557] dark:bg-[#091830] dark:text-white dark:focus:border-pintu-accent"
              />
              {searchMatches.length > 0 && (
                <div className="absolute right-0 left-0 top-full z-40 mt-1.5 overflow-hidden rounded-xl border border-[#E5EAF1] bg-white shadow-lg dark:border-[#1E3557] dark:bg-[#0C1E3A]">
                  {searchMatches.map((ag) => (
                    <button
                      key={ag.agendaId}
                      type="button"
                      onClick={() => {
                        setSelectedAgendaDetail(ag);
                        setSearchQuery('');
                      }}
                      className="flex w-full flex-col gap-0.5 border-b border-[#E5EAF1] px-3.5 py-2.5 text-left text-xs last:border-b-0 hover:bg-slate-50 dark:border-[#1E3557] dark:hover:bg-slate-800/60"
                    >
                      <span className="font-medium text-slate-900 dark:text-white">{ag.judul}</span>
                      <span className="text-[11px] text-slate-500 dark:text-slate-400">
                        {formatTanggalIndo(ag.tanggal)} · {formatRentangJamWib(ag.jamMulai, ag.jamSelesai)} · {ag.lokasi}
                      </span>
                    </button>
                  ))}
                </div>
              )}
            </div>

            {/* Right Controls */}
            <div className="order-2 flex shrink-0 items-center gap-2 whitespace-nowrap md:order-3">
              {isAdmin && (
                <button
                  type="button"
                  onClick={() => refreshData(false)}
                  title="Sinkronkan Database"
                  className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-lg border border-[#E5EAF1] px-2.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-[#1E3557] dark:text-slate-200 dark:hover:bg-slate-800"
                >
                  <RefreshCw className={`h-3.5 w-3.5 ${isSyncing ? 'animate-spin text-pintu-accent' : ''}`} />
                  <span className="hidden sm:inline">Sinkronkan</span>
                </button>
              )}

              <button
                type="button"
                onClick={toggleTheme}
                title={
                  themeMode === 'system'
                    ? `Mode Sistem (${isDark ? 'Gelap' : 'Terang'}) · Klik untuk beralih`
                    : isDark
                      ? 'Mode Gelap · Klik untuk beralih ke Terang'
                      : 'Mode Terang · Klik untuk beralih ke Gelap'
                }
                aria-label="Ubah mode terang atau gelap"
                className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-[#E5EAF1] text-slate-700 hover:bg-slate-50 dark:border-[#1E3557] dark:text-slate-200 dark:hover:bg-slate-800"
              >
                {isDark ? <Sun className="h-4 w-4 text-pintu-accent" /> : <Moon className="h-4 w-4" />}
              </button>

              {currentUser && (
                <div className="relative shrink-0">
                  <button
                    type="button"
                    onClick={() => setNotifOpen((v) => !v)}
                    aria-label="Notifikasi"
                    className="relative flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-[#E5EAF1] text-slate-700 hover:bg-slate-50 dark:border-[#1E3557] dark:text-slate-200 dark:hover:bg-slate-800"
                  >
                    <Bell className="h-4 w-4" />
                    {unreadCount > 0 && (
                      <span className="font-mono-tabular absolute -top-1 -right-1 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-rose-600 px-1 text-[10px] font-bold text-white">
                        {unreadCount}
                      </span>
                    )}
                  </button>
                  {notifOpen && (
                    <div className="animate-modal-blur-in absolute right-0 top-full z-40 mt-2 w-80 overflow-hidden rounded-xl border border-[#E5EAF1] bg-white shadow-xl dark:border-[#1E3557] dark:bg-[#0C1E3A]">
                      <div className="flex items-center justify-between border-b border-[#E5EAF1] px-4 py-2.5 dark:border-[#1E3557]">
                        <span className="text-xs font-semibold text-slate-900 dark:text-white">
                          Notifikasi ({unreadCount} baru)
                        </span>
                        {unreadCount > 0 && (
                          <button
                            type="button"
                            onClick={() => performAction('markNotificationsRead', { notifIds: [] })}
                            className="text-[11px] font-medium text-pintu-ink hover:underline dark:text-pintu-accent-dark"
                          >
                            Tandai semua terbaca
                          </button>
                        )}
                      </div>
                      <div className="max-h-72 overflow-y-auto">
                        {visibleNotifications.length === 0 ? (
                          <p className="p-4 text-center text-xs text-slate-500 dark:text-slate-400">Belum ada notifikasi.</p>
                        ) : (
                          visibleNotifications.slice(0, 12).map((n) => {
                            const isRead = Array.isArray(n.isReadBy) && n.isReadBy.includes(currentUser.userId);
                            return (
                              <button
                                key={n.notifId}
                                type="button"
                                onClick={() => {
                                  setNotifOpen(false);
                                  performAction('markNotificationsRead', { notifIds: [n.notifId] }).catch(() => {});
                                  if (canAccessMenu(currentUser, n.targetTab)) {
                                    setActiveMenu(n.targetTab);
                                  }
                                  if (n.targetRecordId) {
                                    setPendingFocusRecordId(n.targetRecordId);
                                    const linkedAgenda = snapshot.agenda.find((a) => a.agendaId === n.targetRecordId);
                                    if (linkedAgenda) {
                                      setSelectedAgendaDetail(linkedAgenda);
                                    }
                                  }
                                }}
                                className={`flex w-full flex-col gap-0.5 border-b border-[#E5EAF1] px-4 py-2.5 text-left text-xs last:border-b-0 hover:bg-slate-50 dark:border-[#1E3557] dark:hover:bg-slate-800/60 ${
                                  !isRead ? 'bg-blue-50/50 dark:bg-blue-950/30' : ''
                                }`}
                              >
                                <span className="font-semibold text-slate-900 dark:text-white">{n.title}</span>
                                <span className="text-[11px] text-slate-600 dark:text-slate-300">{n.message}</span>
                              </button>
                            );
                          })
                        )}
                      </div>
                      {pushSyncStatus === 'error' && (
                        <div className="border-t border-rose-200 bg-rose-50 px-4 py-2 dark:border-rose-900/60 dark:bg-rose-950/40">
                          <p className="text-[11px] font-medium text-rose-800 dark:text-rose-200">
                            {pushSyncError || 'Sinkronisasi peran notifikasi push tertunda.'}
                          </p>
                          <button
                            type="button"
                            onClick={() => void retryPushSync()}
                            className="mt-1 inline-flex items-center gap-1 text-[11px] font-semibold text-rose-700 hover:underline dark:text-rose-300"
                          >
                            <RefreshCw className="h-3 w-3" />
                            Sinkronkan Ulang Peran Push
                          </button>
                        </div>
                      )}
                      {isPushApiSupported() && !isPushSubscribed && pushPermission !== 'denied' && (
                        <div className="border-t border-[#E5EAF1] bg-[#F8FAFC] px-4 py-2 dark:border-[#1E3557] dark:bg-[#091830]">
                          <button
                            type="button"
                            onClick={() => {
                              setNotifOpen(false);
                              setAuthModalMode('profile');
                            }}
                            className="flex w-full items-center justify-between gap-2 text-[11px] font-semibold text-pintu-ink hover:underline dark:text-pintu-accent"
                          >
                            <span className="inline-flex items-center gap-1.5">
                              <BellRing className="h-3.5 w-3.5" />
                              Aktifkan notifikasi perangkat (Web/PWA)
                            </span>
                            <span>→</span>
                          </button>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              )}

              {currentUser ? (
                <button
                  type="button"
                  onClick={() => setAuthModalMode('profile')}
                  title={`${currentUser.nama} · ${activeRole}`}
                  className="hidden h-10 shrink-0 items-center gap-2 rounded-lg border border-[#E5EAF1] bg-white px-2.5 text-left transition hover:bg-slate-50 sm:inline-flex dark:border-[#1E3557] dark:bg-[#091830] dark:hover:bg-slate-800"
                >
                  <span className="flex h-7 w-7 shrink-0 items-center justify-center overflow-hidden rounded-full bg-pintu-primary text-[10px] font-bold text-pintu-accent">
                    <UserAvatar
                      avatarUrl={currentUser.avatarUrl}
                      nama={currentUser.nama}
                      token={token}
                      className="h-full w-full object-cover"
                    />
                  </span>
                  <span className="hidden min-w-0 flex-col items-start leading-tight sm:flex">
                    <span className="max-w-[145px] truncate text-xs font-semibold text-slate-800 dark:text-white">
                      {currentUser.nama}
                    </span>
                    <span className="max-w-[145px] truncate text-[10px] font-medium text-slate-500 dark:text-pintu-accent/90">
                      {activeRole}
                    </span>
                  </span>
                </button>
              ) : (
                <div className="hidden shrink-0 items-center gap-1.5 sm:inline-flex">
                  <button
                    type="button"
                    onClick={() => startDemoMode('Pimpinan Tingkat 1', true)}
                    className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-lg border border-[#E5EAF1] bg-white px-3 text-xs font-semibold text-pintu-ink transition hover:bg-slate-50 whitespace-nowrap dark:border-[#243B61] dark:bg-[#0A162B] dark:text-pintu-accent dark:hover:bg-[#132645]"
                  >
                    <Compass className="h-3.5 w-3.5" />
                    <span>Tur Demo</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setAuthModalMode('login')}
                    className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-lg bg-pintu-primary px-3.5 text-xs font-semibold text-pintu-on-primary transition hover:bg-pintu-secondary whitespace-nowrap"
                  >
                    <LogIn className="h-3.5 w-3.5 text-pintu-accent" />
                    <span>Login / Masuk</span>
                  </button>
                </div>
              )}
            </div>
          </div>
        </header>

        {/* Demo Mode Bar + Guided Tour Card */}
        {isDemoMode && <DemoModeBar />}

        {/* Main Viewport */}
        <PullToRefresh
          onRefresh={() => refreshData(true)}
          disabled={mobileMenuSheetOpen || mobileDrawerOpen || availabilityModalOpen || notifOpen}
          syncError={syncError}
          lastSyncedAt={snapshot.lastSyncedAt}
        >
          <main className="mx-auto w-full min-w-0 max-w-[1440px] flex-1 pt-4 pr-[max(1rem,env(safe-area-inset-right))] pb-[calc(5.75rem+env(safe-area-inset-bottom))] pl-[max(1rem,env(safe-area-inset-left))] lg:p-6">
            {syncError && (
              <div
                role="alert"
                className="mb-4 flex flex-col justify-between gap-2 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs text-rose-800 sm:flex-row sm:items-center dark:border-rose-800/70 dark:bg-rose-950/40 dark:text-rose-200"
              >
                <span>Gagal menyinkronkan data terbaru: {syncError}</span>
                <button
                  type="button"
                  disabled={isSyncing}
                  onClick={() => void refreshData(false)}
                  className="inline-flex min-h-[34px] shrink-0 items-center justify-center gap-1.5 rounded-lg border border-rose-300 bg-white px-3 font-semibold text-rose-800 transition hover:bg-rose-100 disabled:opacity-50 dark:border-rose-700 dark:bg-rose-900/40 dark:text-rose-100 dark:hover:bg-rose-900/60"
                >
                  <RefreshCw className={`h-3.5 w-3.5 ${isSyncing ? 'animate-spin' : ''}`} />
                  {isSyncing ? 'Memuat...' : 'Muat Ulang Data'}
                </button>
              </div>
            )}
            {children}
          </main>
        </PullToRefresh>

        {/* Footer (Desktop) */}
        <footer className="no-print hidden border-t border-[#E5EAF1] bg-white px-6 py-3 text-xs text-slate-500 transition-colors duration-200 dark:border-[#243B61] dark:bg-[#0F1F38] dark:text-slate-400 lg:block">
          <div className="mx-auto flex max-w-[1440px] flex-wrap items-center justify-between gap-2">
            <span>Kantor Wilayah DJPb Provinsi Lampung · Mode Aktif: {activeRole}</span>
            <span>Copyright@2027-Pintu v3.0</span>
          </div>
        </footer>
      </div>

      {/* Mobile Bottom Sheet Menu Drawer */}
      {mobileMenuSheetOpen && (
        <div className="no-print fixed inset-0 z-50 flex flex-col justify-end lg:hidden">
          <div
            className="animate-modal-backdrop fixed inset-0 bg-slate-950/55"
            onClick={() => setMobileMenuSheetOpen(false)}
          />
          <div className="animate-sheet-blur-in relative z-10 flex max-h-[calc(100dvh-env(safe-area-inset-top)-0.75rem)] flex-col rounded-t-3xl border-t border-[#E5EAF1] bg-white pb-[env(safe-area-inset-bottom)] shadow-2xl dark:border-[#1E3557] dark:bg-[#0C1E3A]">
            <div className="flex justify-center pt-2.5 pb-1">
              <span className="h-1 w-10 rounded-full bg-slate-300 dark:bg-slate-600" />
            </div>
            <div className="flex items-center justify-between border-b border-[#E5EAF1] px-5 py-3 dark:border-[#1E3557]">
              <div className="flex min-w-0 items-center gap-3">
                <img
                  src="/assets/emblem-pintu.webp"
                  alt="PINTU"
                  width={36}
                  height={36}
                  loading="lazy"
                  decoding="async"
                  referrerPolicy="no-referrer"
                  className="h-9 w-9 shrink-0 rounded-xl border border-pintu-accent/40 object-contain"
                />
                <div className="min-w-0">
                  <p className="truncate font-display text-sm font-bold text-slate-900 dark:text-white">
                    Menu Layanan PINTU
                  </p>
                  <p className="truncate text-[11px] text-slate-500 dark:text-slate-400">
                    {currentUser ? `${currentUser.nama} · ${activeRole}` : 'Mode Tamu (Sekelik)'}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setMobileMenuSheetOpen(false)}
                aria-label="Tutup menu layanan"
                className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-slate-500 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="flex-1 space-y-5 overflow-y-auto px-5 py-4">
              {isSekelik ? (
                <div className="space-y-3">
                  <div className="rounded-2xl border border-[#E5EAF1] bg-[#F3F5F9] p-4 text-xs leading-relaxed text-slate-600 dark:border-[#1E3557] dark:bg-[#091830] dark:text-slate-300">
                    <p className="font-semibold text-slate-900 dark:text-white">Mode Tamu (Sekelik)</p>
                    <p className="mt-1">
                      Anda dapat melihat informasi agenda pimpinan hari ini dan jadwal 7 hari mendatang pada halaman Beranda. Masuk dengan akun pegawai untuk mengakses seluruh layanan internal.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setMobileMenuSheetOpen(false);
                      setAuthModalMode('login');
                    }}
                    className="flex min-h-[46px] w-full items-center justify-center gap-2 rounded-2xl bg-pintu-primary px-4 text-xs font-bold text-pintu-on-primary shadow-xs dark:bg-pintu-accent dark:text-pintu-on-accent"
                  >
                    <LogIn className="h-4 w-4" />
                    Masuk Akun Pegawai
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setMobileMenuSheetOpen(false);
                      startDemoMode('Pimpinan Tingkat 1', true);
                    }}
                    className="flex min-h-[46px] w-full items-center justify-center gap-2 rounded-2xl border border-[#E5EAF1] bg-white px-4 text-xs font-bold text-pintu-ink shadow-xs dark:border-[#243B61] dark:bg-[#0A162B] dark:text-pintu-accent"
                  >
                    <Compass className="h-4 w-4" />
                    Coba Tur / Demo Interaktif
                  </button>
                </div>
              ) : (
                <>
                  {/* Akses Cepat Ketersediaan Aset & Ruangan Real-Time */}
                  <button
                    type="button"
                    onClick={() => {
                      setMobileMenuSheetOpen(false);
                      setAvailabilityModalOpen(true);
                    }}
                    className="flex min-h-[58px] w-full items-center justify-between gap-3 rounded-2xl border border-[#E5EAF1] bg-[#F3F5F9] px-4 py-3 text-left transition active:scale-[0.99] dark:border-[#1E3557] dark:bg-[#091830]"
                  >
                    <div className="flex min-w-0 items-center gap-3">
                      <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-pintu-primary text-pintu-accent dark:bg-pintu-accent dark:text-pintu-on-accent">
                        <CalendarClock className="h-5 w-5" />
                      </span>
                      <div className="min-w-0">
                        <p className="truncate text-xs font-bold text-slate-900 dark:text-white">
                          Cek Ketersediaan Aset &amp; Ruangan
                        </p>
                        <p className="font-mono-tabular truncate text-[11px] text-slate-500 dark:text-slate-400">
                          {layananSummary.freeRooms}/{layananSummary.totalRooms} ruang bebas · {layananSummary.freeVehicles}/{layananSummary.totalVehicles} armada siap
                        </p>
                      </div>
                    </div>
                    <ChevronRight className="h-4 w-4 shrink-0 text-slate-400" />
                  </button>

                  {/* Menu Utama */}
                  <div className="space-y-2">
                    <p className="text-[11px] font-bold tracking-wide text-slate-600 uppercase dark:text-slate-400">Navigasi Utama</p>
                    <div className="grid grid-cols-2 gap-2">
                      {[
                        { id: 'dashboard' as MenuId, label: 'Beranda', icon: LayoutDashboard },
                        { id: 'kalender' as MenuId, label: 'Kalender', icon: CalendarDays },
                        { id: 'ruang-pimpinan' as MenuId, label: 'Ruang Pimpinan', icon: Crown },
                        { id: 'analitik' as MenuId, label: 'Analitik Waktu', icon: BarChart3 },
                        { id: 'rekam-agenda' as MenuId, label: 'Rekam Agenda', icon: CalendarPlus },
                        { id: 'laporan' as MenuId, label: 'Cetak PDF', icon: Printer },
                      ]
                        .filter((item) => canAccessMenu(currentUser, item.id))
                        .map((item) => {
                          const Icon = item.icon;
                          const active = activeMenu === item.id;
                          return (
                            <button
                              key={item.id}
                              type="button"
                              onClick={() => navClick(item.id)}
                              className={`flex min-h-[46px] items-center gap-2.5 rounded-2xl border px-3.5 text-left text-xs font-semibold transition ${
                                active
                                  ? 'border-pintu-primary bg-pintu-primary text-pintu-on-primary dark:border-pintu-accent dark:bg-pintu-accent dark:text-pintu-on-accent'
                                  : 'border-[#E5EAF1] bg-[#F3F5F9] text-slate-800 dark:border-[#1E3557] dark:bg-[#091830] dark:text-slate-100'
                              }`}
                            >
                              <Icon className="h-4 w-4 shrink-0" />
                              <span className="truncate">{item.label}</span>
                            </button>
                          );
                        })}
                    </div>
                  </div>

                  {/* Layanan Bagian Umum & Kehadiran */}
                  {(canAccessMenu(currentUser, 'peminjaman') ||
                    canAccessMenu(currentUser, 'atk') ||
                    canAccessMenu(currentUser, 'rumah-dinas') ||
                    canAccessMenu(currentUser, 'helpdesk-sarpras') ||
                    canAccessMenu(currentUser, 'analisis-media') ||
                    canAccessMenu(currentUser, 'usulan-konten') ||
                    canAccessMenu(currentUser, 'kehadiran-lembur') ||
                    canAccessMenu(currentUser, 'kehadiran-cuti') ||
                    canAccessMenu(currentUser, 'kehadiran-plh') ||
                    canAccessMenu(currentUser, 'kehadiran-pegawai')) && (
                    <div className="space-y-2">
                      <p className="text-[11px] font-bold tracking-wide text-slate-600 uppercase dark:text-slate-400">
                        Layanan Umum &amp; Kehadiran
                      </p>
                      <div className="grid grid-cols-2 gap-2">
                        {[
                          {
                            id: 'peminjaman' as MenuId,
                            label: 'Armada & Alat',
                            meta: layananSummary.activeLoans > 0 ? `${layananSummary.activeLoans} aktif` : undefined,
                            icon: Car,
                          },
                          {
                            id: 'atk' as MenuId,
                            label: 'Permintaan ATK',
                            meta: layananSummary.pendingAtk > 0 ? `${layananSummary.pendingAtk} diproses` : undefined,
                            icon: Package,
                          },
                          {
                            id: 'rumah-dinas' as MenuId,
                            label: 'Rumah Dinas',
                            meta: layananSummary.activeRumdin > 0 ? `${layananSummary.activeRumdin} hunian aktif` : undefined,
                            icon: Home,
                          },
                          {
                            id: 'helpdesk-sarpras' as MenuId,
                            label: 'Helpdesk Sarpras',
                            meta: layananSummary.openHelpdesk > 0 ? `${layananSummary.openHelpdesk} terbuka` : undefined,
                            icon: Wrench,
                          },
                          {
                            id: 'analisis-media' as MenuId,
                            label: 'Analisis Media',
                            icon: Newspaper,
                          },
                          {
                            id: 'usulan-konten' as MenuId,
                            label: 'Usulan Konten',
                            icon: Send,
                          },
                          { id: 'kehadiran-lembur' as MenuId, label: 'Pengajuan Lembur', icon: Clock },
                          {
                            id: 'kehadiran-cuti' as MenuId,
                            label: 'Cuti / DL',
                            meta: layananSummary.todayAbsences > 0 ? `${layananSummary.todayAbsences} hari ini` : undefined,
                            icon: Briefcase,
                          },
                          {
                            id: 'kehadiran-plh' as MenuId,
                            label: 'Plh / Plt',
                            meta: layananSummary.todayPlh > 0 ? `${layananSummary.todayPlh} aktif` : undefined,
                            icon: UserCheck,
                          },
                          { id: 'kehadiran-pegawai' as MenuId, label: 'Data Pegawai', icon: FileSpreadsheet },
                        ]
                          .filter((item) => canAccessMenu(currentUser, item.id))
                          .map((item) => {
                            const Icon = item.icon;
                            const active = activeMenu === item.id;
                            return (
                              <button
                                key={item.id}
                                type="button"
                                onClick={() => navClick(item.id)}
                                className={`flex min-h-[52px] items-center gap-2.5 rounded-2xl border px-3.5 py-2 text-left transition ${
                                  active
                                    ? 'border-pintu-primary bg-pintu-primary text-pintu-on-primary dark:border-pintu-accent dark:bg-pintu-accent dark:text-pintu-on-accent'
                                    : 'border-[#E5EAF1] bg-[#F3F5F9] text-slate-800 dark:border-[#1E3557] dark:bg-[#091830] dark:text-slate-100'
                                }`}
                              >
                                <Icon className="h-4 w-4 shrink-0" />
                                <div className="min-w-0 flex-1">
                                  <p className="truncate text-xs font-semibold">{item.label}</p>
                                  {item.meta && (
                                    <p
                                      className={`font-mono-tabular truncate text-[10px] ${
                                        active ? 'opacity-85' : 'text-slate-500 dark:text-slate-400'
                                      }`}
                                    >
                                      {item.meta}
                                    </p>
                                  )}
                                </div>
                              </button>
                            );
                          })}
                      </div>
                    </div>
                  )}

                  {/* Manajemen Kinerja */}
                  {(canAccessMenu(currentUser, 'kinerja-dokumen') ||
                    canAccessMenu(currentUser, 'kinerja-laporan') ||
                    canAccessMenu(currentUser, 'kinerja-mtl-dams') ||
                    canAccessMenu(currentUser, 'kinerja-mtl-dkro') ||
                    canAccessMenu(currentUser, 'kinerja-prestasi')) && (
                    <div className="space-y-2">
                      <p className="text-[11px] font-bold tracking-wide text-slate-600 uppercase dark:text-slate-400">
                        Manajemen Kinerja
                      </p>
                      <div className="grid grid-cols-2 gap-2">
                        {[
                          {
                            id: 'kinerja-dokumen' as MenuId,
                            label: 'Dokumen Kinerja',
                            meta: layananSummary.kinerjaDokumenCount > 0 ? `${layananSummary.kinerjaDokumenCount} tautan` : undefined,
                            icon: FolderOpen,
                          },
                          {
                            id: 'kinerja-laporan' as MenuId,
                            label: 'Laporan',
                            meta: layananSummary.kinerjaLaporanCount > 0 ? `${layananSummary.kinerjaLaporanCount} tautan` : undefined,
                            icon: FileText,
                          },
                          {
                            id: 'kinerja-mtl-dams' as MenuId,
                            label: 'Monitoring MTL DAMS',
                            meta: layananSummary.kinerjaMtlDamsCount > 0 ? `${layananSummary.kinerjaMtlDamsCount} MTL` : undefined,
                            icon: ListChecks,
                          },
                          {
                            id: 'kinerja-mtl-dkro' as MenuId,
                            label: 'Monitoring MTL DKRO',
                            meta: layananSummary.kinerjaMtlDkroCount > 0 ? `${layananSummary.kinerjaMtlDkroCount} MTL` : undefined,
                            icon: ClipboardCheck,
                          },
                          {
                            id: 'kinerja-prestasi' as MenuId,
                            label: 'Prestasi Unit',
                            meta: layananSummary.kinerjaPrestasiCount > 0 ? `${layananSummary.kinerjaPrestasiCount} prestasi` : undefined,
                            icon: Award,
                          },
                        ]
                          .filter((item) => canAccessMenu(currentUser, item.id))
                          .map((item) => {
                            const Icon = item.icon;
                            const active =
                              activeMenu === item.id ||
                              (item.id === 'kinerja-dokumen' && activeMenu === 'manajemen-kinerja');
                            return (
                              <button
                                key={item.id}
                                type="button"
                                onClick={() => navClick(item.id)}
                                className={`flex min-h-[52px] items-center gap-2.5 rounded-2xl border px-3.5 py-2 text-left transition ${
                                  active
                                    ? 'border-pintu-primary bg-pintu-primary text-pintu-on-primary dark:border-pintu-accent dark:bg-pintu-accent dark:text-pintu-on-accent'
                                    : 'border-[#E5EAF1] bg-[#F3F5F9] text-slate-800 dark:border-[#1E3557] dark:bg-[#091830] dark:text-slate-100'
                                }`}
                              >
                                <Icon className="h-4 w-4 shrink-0" />
                                <div className="min-w-0 flex-1">
                                  <p className="truncate text-xs font-semibold">{item.label}</p>
                                  {item.meta && (
                                    <p
                                      className={`font-mono-tabular truncate text-[10px] ${
                                        active ? 'opacity-85' : 'text-slate-500 dark:text-slate-400'
                                      }`}
                                    >
                                      {item.meta}
                                    </p>
                                  )}
                                </div>
                              </button>
                            );
                          })}
                      </div>
                    </div>
                  )}

                  {/* Manajemen Belanja */}
                  {(canAccessMenu(currentUser, 'belanja-ringkasan') ||
                    canAccessMenu(currentUser, 'belanja-rencana') ||
                    canAccessMenu(currentUser, 'belanja-revisi') ||
                    canAccessMenu(currentUser, 'belanja-realisasi')) && (
                    <div className="space-y-2">
                      <p className="text-[11px] font-bold tracking-wide text-slate-600 uppercase dark:text-slate-400">
                        Manajemen Belanja
                      </p>
                      <div className="grid grid-cols-2 gap-2">
                        {[
                          { id: 'belanja-rencana' as MenuId, label: 'Rencana Belanja', icon: FileSpreadsheet },
                          { id: 'belanja-revisi' as MenuId, label: 'Pagu / Revisi Pagu', icon: ArrowLeftRight },
                          {
                            id: 'belanja-realisasi' as MenuId,
                            label: 'Realisasi Belanja',
                            meta: layananSummary.realisasiCount > 0 ? `${layananSummary.realisasiCount} entri` : undefined,
                            icon: Building2,
                          },
                          { id: 'belanja-ringkasan' as MenuId, label: 'Ringkasan Pagu', icon: BarChart3 },
                        ]
                          .filter((item) => canAccessMenu(currentUser, item.id))
                          .map((item) => {
                            const Icon = item.icon;
                            const active = activeMenu === item.id;
                            return (
                              <button
                                key={item.id}
                                type="button"
                                onClick={() => navClick(item.id)}
                                className={`flex min-h-[52px] items-center gap-2.5 rounded-2xl border px-3.5 py-2 text-left transition ${
                                  active
                                    ? 'border-pintu-primary bg-pintu-primary text-pintu-on-primary dark:border-pintu-accent dark:bg-pintu-accent dark:text-pintu-on-accent'
                                    : 'border-[#E5EAF1] bg-[#F3F5F9] text-slate-800 dark:border-[#1E3557] dark:bg-[#091830] dark:text-slate-100'
                                }`}
                              >
                                <Icon className="h-4 w-4 shrink-0" />
                                <div className="min-w-0 flex-1">
                                  <p className="truncate text-xs font-semibold">{item.label}</p>
                                  {item.meta && (
                                    <p
                                      className={`font-mono-tabular truncate text-[10px] ${
                                        active ? 'opacity-85' : 'text-slate-500 dark:text-slate-400'
                                      }`}
                                    >
                                      {item.meta}
                                    </p>
                                  )}
                                </div>
                              </button>
                            );
                          })}
                      </div>
                    </div>
                  )}

                  {/* Pengaturan */}
                  {canAccessMenu(currentUser, 'pengaturan') && (
                    <div className="space-y-2">
                      <p className="text-[11px] font-bold tracking-wide text-slate-600 uppercase dark:text-slate-400">
                        Pengaturan Sistem
                      </p>
                      <div className="grid grid-cols-2 gap-2">
                        {PENGATURAN_ITEMS.map((sub) => {
                          const active = activeMenu === 'pengaturan' && pengaturanSubmenu === sub.id;
                          return (
                            <button
                              key={sub.id}
                              type="button"
                              onClick={() => {
                                setPengaturanSubmenu(sub.id);
                                navClick('pengaturan');
                              }}
                              className={`flex min-h-[44px] items-center gap-2 rounded-2xl border px-3 text-left text-[11px] font-semibold transition ${
                                active
                                  ? 'border-pintu-primary bg-pintu-primary text-pintu-on-primary dark:border-pintu-accent dark:bg-pintu-accent dark:text-pintu-on-accent'
                                  : 'border-[#E5EAF1] bg-[#F3F5F9] text-slate-700 dark:border-[#1E3557] dark:bg-[#091830] dark:text-slate-200'
                              }`}
                            >
                              <Settings className="h-3.5 w-3.5 shrink-0" />
                              <span className="truncate">{sub.label}</span>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}
                </>
              )}

              {/* Instansi Footer */}
              <div className="border-t border-[#E5EAF1] pt-3 dark:border-[#1E3557]">
                <div className="flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400">
                  <span>{snapshot.config.namaInstansi}</span>
                  <span>PINTU v3.0</span>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Fixed Mobile Bottom Navigation Bar */}
      <nav
        aria-label="Navigasi bawah mobile"
        className="no-print fixed right-0 bottom-0 left-0 z-40 grid min-h-[64px] grid-cols-4 border-t border-[#E5EAF1] bg-white/95 pt-1.5 pr-[max(0.5rem,env(safe-area-inset-right))] pb-[max(0.5rem,env(safe-area-inset-bottom))] pl-[max(0.5rem,env(safe-area-inset-left))] backdrop-blur-md lg:hidden dark:border-[#1E3557] dark:bg-[#0C1E3A]/95"
      >
        <button
          type="button"
          onClick={() => navClick('dashboard')}
          className={`flex flex-col items-center justify-center gap-0.5 text-[11px] font-semibold transition ${
            activeMenu === 'dashboard' && !mobileMenuSheetOpen
              ? 'text-pintu-ink dark:text-pintu-accent-dark'
              : 'text-slate-500 dark:text-slate-400'
          }`}
        >
          <span
            className={`flex h-7 w-11 items-center justify-center rounded-full transition ${
              activeMenu === 'dashboard' && !mobileMenuSheetOpen
                ? 'bg-pintu-primary/12 text-pintu-ink dark:bg-pintu-accent/20 dark:text-pintu-accent-dark'
                : ''
            }`}
          >
            <Home className="h-4.5 w-4.5" />
          </span>
          <span>Beranda</span>
        </button>

        <button
          type="button"
          onClick={() => {
            if (isSekelik || !canAccessMenu(currentUser, 'kalender')) {
              navClick('dashboard');
              setTimeout(() => {
                document.getElementById('mobile-featured-agenda')?.scrollIntoView({ behavior: 'smooth' });
              }, 80);
            } else {
              navClick('kalender');
            }
          }}
          className={`flex flex-col items-center justify-center gap-0.5 text-[11px] font-semibold transition ${
            activeMenu === 'kalender' && !mobileMenuSheetOpen
              ? 'text-pintu-ink dark:text-pintu-accent-dark'
              : 'text-slate-500 dark:text-slate-400'
          }`}
        >
          <span
            className={`flex h-7 w-11 items-center justify-center rounded-full transition ${
              activeMenu === 'kalender' && !mobileMenuSheetOpen
                ? 'bg-pintu-primary/12 text-pintu-ink dark:bg-pintu-accent/20 dark:text-pintu-accent-dark'
                : ''
            }`}
          >
            <CalendarDays className="h-4.5 w-4.5" />
          </span>
          <span>{isSekelik ? 'Agenda' : 'Kalender'}</span>
        </button>

        <button
          type="button"
          onClick={() => setMobileMenuSheetOpen((v) => !v)}
          className={`flex flex-col items-center justify-center gap-0.5 text-[11px] font-semibold transition ${
            mobileMenuSheetOpen || (activeMenu !== 'dashboard' && activeMenu !== 'kalender')
              ? 'text-pintu-ink dark:text-pintu-accent-dark'
              : 'text-slate-500 dark:text-slate-400'
          }`}
        >
          <span
            className={`flex h-7 w-11 items-center justify-center rounded-full transition ${
              mobileMenuSheetOpen || (activeMenu !== 'dashboard' && activeMenu !== 'kalender')
                ? 'bg-pintu-primary/12 text-pintu-ink dark:bg-pintu-accent/20 dark:text-pintu-accent-dark'
                : ''
            }`}
          >
            <LayoutGrid className="h-4.5 w-4.5" />
          </span>
          <span>{isSekelik ? 'Info' : 'Layanan'}</span>
        </button>

        <button
          type="button"
          onClick={() => {
            setMobileMenuSheetOpen(false);
            setAuthModalMode(currentUser ? 'profile' : 'login');
          }}
          className="flex flex-col items-center justify-center gap-0.5 text-[11px] font-semibold text-slate-500 transition dark:text-slate-400"
        >
          <span className="flex h-7 w-11 items-center justify-center rounded-full">
            {currentUser ? <UserCircle2 className="h-4.5 w-4.5" /> : <LogIn className="h-4.5 w-4.5" />}
          </span>
          <span>{currentUser ? 'Profil' : 'Masuk'}</span>
        </button>
      </nav>

      {/* Modal Cek Ketersediaan Aset & Ruangan Real-Time (Dari Menu Layanan PWA) */}
      <ModalShell
        open={availabilityModalOpen && !isSekelik}
        onClose={() => setAvailabilityModalOpen(false)}
        title="Ketersediaan Aset & Ruangan Real-Time"
        subtitle="Pantau ruang rapat, kendaraan dinas, peralatan, dan driver siaga sebelum mengajukan layanan."
        maxWidthClass="max-w-3xl"
      >
        <RealTimeAvailabilityWidget
          compact
          collapsible={false}
          defaultExpanded
          canRequestLoan={canAccessMenu(currentUser, 'peminjaman')}
          canBookAgenda={canAccessMenu(currentUser, 'rekam-agenda')}
          onPickAsset={() => {
            setAvailabilityModalOpen(false);
            navClick('peminjaman');
          }}
          onPickRoom={() => {
            setAvailabilityModalOpen(false);
            navClick('rekam-agenda');
          }}
        />
      </ModalShell>

      <PwaMotionEnhancer routeKey={activeMenu} />
      <BackToTopButton disabled={mobileMenuSheetOpen || mobileDrawerOpen || availabilityModalOpen || notifOpen} />
    </div>
  );
};

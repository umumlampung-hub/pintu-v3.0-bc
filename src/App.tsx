import React, { useEffect, useState } from 'react';
import { CheckCircle2, Info, X, XCircle } from 'lucide-react';
import { AgendaDetailModal } from './components/AgendaDetailModal';
import { AppShell } from './components/AppShell';
import { AuthModals } from './components/AuthModals';
import { OfflineIndicator, SplashScreen } from './components/CommonUI';
import { PintuProvider, usePintu } from './context/PintuContext';
import { canAccessMenu } from './utils/rbac';
import { AnalitikView } from './views/AnalitikView';
import { BelanjaView } from './views/BelanjaView';
import { CetakLaporanView } from './views/CetakLaporanView';
import { DashboardView } from './views/DashboardView';
import { KalenderView } from './views/KalenderView';
import { KehadiranView } from './views/KehadiranView';
import { PeminjamanView } from './views/PeminjamanView';
import { PengaturanView } from './views/PengaturanView';
import { PermintaanATKView } from './views/PermintaanATKView';
import { RekamAgendaView } from './views/RekamAgendaView';
import { RuangPimpinanView } from './views/RuangPimpinanView';
import { RumahDinasView } from './views/RumahDinasView';

const PintuWorkspace: React.FC = () => {
  const { activeMenu, currentUser, toasts, dismissToast } = usePintu();
  const [showSplash, setShowSplash] = useState(true);

  useEffect(() => {
    const t = setTimeout(() => setShowSplash(false), 950);
    return () => clearTimeout(t);
  }, []);

  const renderView = () => {
    if (!canAccessMenu(currentUser, activeMenu)) {
      return <DashboardView />;
    }
    switch (activeMenu) {
      case 'dashboard':
        return <DashboardView />;
      case 'kalender':
        return <KalenderView />;
      case 'ruang-pimpinan':
        return <RuangPimpinanView />;
      case 'analitik':
        return <AnalitikView />;
      case 'rekam-agenda':
        return <RekamAgendaView />;
      case 'peminjaman':
        return <PeminjamanView />;
      case 'atk':
        return <PermintaanATKView />;
      case 'kehadiran-cuti':
        return <KehadiranView mode="cuti" />;
      case 'kehadiran-plh':
        return <KehadiranView mode="plh" />;
      case 'kehadiran-lembur':
        return <KehadiranView mode="lembur" />;
      case 'kehadiran-pegawai':
        return <KehadiranView mode="pegawai" />;
      case 'belanja-ringkasan':
        return <BelanjaView mode="ringkasan" />;
      case 'belanja-rencana':
        return <BelanjaView mode="rencana" />;
      case 'belanja-revisi':
        return <BelanjaView mode="revisi" />;
      case 'belanja-realisasi':
        return <BelanjaView mode="realisasi" />;
      case 'rumah-dinas':
        return <RumahDinasView />;
      case 'laporan':
        return <CetakLaporanView />;
      case 'pengaturan':
        return <PengaturanView />;
      default:
        return <DashboardView />;
    }
  };

  return (
    <>
      <SplashScreen visible={showSplash} />
      <AppShell>{renderView()}</AppShell>
      <AgendaDetailModal />
      <AuthModals />
      <OfflineIndicator />

      {/* Toast Container */}
      <div className="no-print fixed right-[max(1rem,env(safe-area-inset-right))] bottom-[calc(5rem+env(safe-area-inset-bottom))] z-[60] flex max-w-sm flex-col gap-2 lg:right-4 lg:bottom-4">
        {toasts.map((t) => (
          <div
            key={t.id}
            className={`flex items-start gap-2.5 rounded-xl border px-4 py-3 text-xs font-medium shadow-lg ${
              t.type === 'success'
                ? 'border-emerald-200 bg-emerald-50 text-emerald-900 dark:border-emerald-800 dark:bg-emerald-950 dark:text-emerald-100'
                : t.type === 'error'
                  ? 'border-rose-200 bg-rose-50 text-rose-900 dark:border-rose-800 dark:bg-rose-950 dark:text-rose-100'
                  : 'border-blue-200 bg-blue-50 text-blue-900 dark:border-blue-800 dark:bg-blue-950 dark:text-blue-100'
            }`}
          >
            {t.type === 'success' && <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />}
            {t.type === 'error' && <XCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" />}
            {t.type === 'info' && <Info className="mt-0.5 h-4 w-4 shrink-0 text-blue-600" />}
            <span className="flex-1">{t.text}</span>
            <button type="button" onClick={() => dismissToast(t.id)} aria-label="Tutup notifikasi">
              <X className="h-3.5 w-3.5 opacity-60 hover:opacity-100" />
            </button>
          </div>
        ))}
      </div>
    </>
  );
};

class PintuErrorBoundary extends React.Component<
  { children: React.ReactNode },
  { hasError: boolean; errorMessage: string }
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, errorMessage: '' };
  }

  static getDerivedStateFromError(error: Error) {
    return {
      hasError: true,
      errorMessage: error?.message || 'Terjadi kesalahan saat memuat antarmuka aplikasi.',
    };
  }

  handleResetAndReload = async () => {
    try {
      [
        'pintu_offline_cache_v3',
        'pintu_session_token_v3',
        'pintu_session_user_v3',
        'pintu_color_theme_v3',
      ].forEach((k) => localStorage.removeItem(k));
    } catch {
      // ignore storage errors
    }
    try {
      if ('serviceWorker' in navigator && navigator.serviceWorker.getRegistrations) {
        const regs = await navigator.serviceWorker.getRegistrations();
        await Promise.all(regs.map((r) => r.unregister()));
      }
      if ('caches' in window && caches.keys) {
        const keys = await caches.keys();
        await Promise.all(keys.map((k) => caches.delete(k)));
      }
    } catch {
      // ignore sw cleanup errors
    }
    window.location.reload();
  };

  render() {
    if (this.state.hasError) {
      return (
        <div className="flex min-h-screen items-center justify-center bg-[#F3F5F9] p-6 text-slate-900 dark:bg-[#061224] dark:text-slate-100">
          <div className="w-full max-w-md rounded-2xl border border-[#E5EAF1] bg-white p-6 text-center shadow-xl dark:border-[#1E3557] dark:bg-[#0C1E3A]">
            <h1 className="font-display text-lg font-bold text-slate-900 dark:text-white">
              Aplikasi PINTU Perlu Dimuat Ulang
            </h1>
            <p className="mt-2 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
              Terdeteksi gangguan tampilan atau cache versi lama di browser ({this.state.errorMessage}). Klik tombol di
              bawah untuk membersihkan cache lokal dan memuat ulang aplikasi.
            </p>
            <div className="mt-5 flex justify-center gap-2.5">
              <button
                type="button"
                onClick={this.handleResetAndReload}
                className="rounded-lg bg-[#092653] px-4 py-2 text-xs font-semibold text-white hover:bg-[#183D6B]"
              >
                Bersihkan Cache &amp; Muat Ulang
              </button>
            </div>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

export default function App() {
  return (
    <PintuErrorBoundary>
      <PintuProvider>
        <PintuWorkspace />
      </PintuProvider>
    </PintuErrorBoundary>
  );
}

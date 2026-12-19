import React, { useMemo, useState } from 'react';
import { ArrowRight, Car, CheckCircle2, Home, Package, Wrench } from 'lucide-react';
import type { MenuId, PintuDatabaseSnapshot } from '../types/pintu';

type QueueStatusFilter = 'menunggu' | 'berjalan' | 'selesai' | 'semua';

interface TurtActionQueueCardProps {
  snapshot: PintuDatabaseSnapshot;
  onNavigateMenu: (menu: MenuId) => void;
  compact?: boolean;
}

export const TurtActionQueueCard: React.FC<TurtActionQueueCardProps> = ({
  snapshot,
  onNavigateMenu,
  compact = false,
}) => {
  const [statusFilter, setStatusFilter] = useState<QueueStatusFilter>('menunggu');

  const counts = useMemo(() => {
    const loans = snapshot.peminjaman || [];
    const atk = snapshot.permintaanAtk || [];
    const rumdin = snapshot.hunianRumdin || [];
    const helpdesk = snapshot.helpdeskSarpras || [];

    const loanWaiting = loans.filter((p) => p.status === 'Menunggu').length;
    const loanActive = loans.filter((p) => p.status === 'Disetujui' || p.status === 'Digunakan').length;
    const loanDone = loans.filter((p) => p.status === 'Selesai').length;

    const atkWaiting = atk.filter((a) => a.status === 'Menunggu').length;
    const atkActive = atk.filter((a) => a.status === 'Disetujui').length;
    const atkDone = atk.filter((a) => a.status === 'Selesai').length;

    const rumdinWaiting = rumdin.filter((h) => h.status === 'Menunggu').length;
    const rumdinActive = rumdin.filter((h) => h.status === 'Aktif').length;
    const rumdinDone = rumdin.filter((h) => h.status === 'Selesai').length;

    const hlpWaiting = helpdesk.filter((t) => t.status === 'Baru').length;
    const hlpActive = helpdesk.filter(
      (t) => t.status === 'Diproses' || t.status === 'Menunggu Suku Cadang',
    ).length;
    const hlpDone = helpdesk.filter((t) => t.status === 'Selesai').length;
    const hlpUrgentOpen = helpdesk.filter(
      (t) =>
        (t.status === 'Baru' || t.status === 'Diproses' || t.status === 'Menunggu Suku Cadang') &&
        (t.prioritas === 'Darurat' || t.prioritas === 'Mendesak'),
    ).length;

    return {
      loans: { waiting: loanWaiting, active: loanActive, done: loanDone, all: loans.length },
      atk: { waiting: atkWaiting, active: atkActive, done: atkDone, all: atk.length },
      rumdin: { waiting: rumdinWaiting, active: rumdinActive, done: rumdinDone, all: rumdin.length },
      helpdesk: {
        waiting: hlpWaiting,
        active: hlpActive,
        done: hlpDone,
        all: helpdesk.length,
        urgentOpen: hlpUrgentOpen,
      },
      totals: {
        menunggu: loanWaiting + atkWaiting + rumdinWaiting + hlpWaiting,
        berjalan: loanActive + atkActive + rumdinActive + hlpActive,
        selesai: loanDone + atkDone + rumdinDone + hlpDone,
        semua: loans.length + atk.length + rumdin.length + helpdesk.length,
      },
    };
  }, [snapshot.peminjaman, snapshot.permintaanAtk, snapshot.hunianRumdin, snapshot.helpdeskSarpras]);

  const filterOptions: Array<{ id: QueueStatusFilter; label: string; total: number }> = [
    { id: 'menunggu', label: 'Menunggu', total: counts.totals.menunggu },
    { id: 'berjalan', label: 'Diproses', total: counts.totals.berjalan },
    { id: 'selesai', label: 'Selesai', total: counts.totals.selesai },
    { id: 'semua', label: 'Semua', total: counts.totals.semua },
  ];

  const items: Array<{
    id: MenuId;
    label: string;
    count: number;
    helper: string;
    highlight: 'none' | 'active' | 'done' | 'urgent';
    icon: React.ComponentType<{ className?: string }>;
  }> = useMemo(() => {
    const pick = (bucket: { waiting: number; active: number; done: number; all: number }) => {
      if (statusFilter === 'menunggu') return bucket.waiting;
      if (statusFilter === 'berjalan') return bucket.active;
      if (statusFilter === 'selesai') return bucket.done;
      return bucket.all;
    };

    const loanCount = pick(counts.loans);
    const atkCount = pick(counts.atk);
    const rumdinCount = pick(counts.rumdin);
    const hlpCount = pick(counts.helpdesk);

    const resolveTone = (count: number, isUrgent = false): 'none' | 'active' | 'done' | 'urgent' => {
      if (isUrgent) return 'urgent';
      if (count <= 0) return 'none';
      if (statusFilter === 'selesai') return 'done';
      if (statusFilter === 'menunggu' || statusFilter === 'berjalan') return 'active';
      return 'none';
    };

    const hlpUrgent =
      (statusFilter === 'menunggu' || statusFilter === 'berjalan' || statusFilter === 'semua') &&
      counts.helpdesk.urgentOpen > 0;

    return [
      {
        id: 'peminjaman',
        label: 'Peminjaman Aset',
        count: loanCount,
        helper:
          statusFilter === 'menunggu'
            ? loanCount > 0
              ? 'Menunggu persetujuan'
              : 'Tidak ada antrean'
            : statusFilter === 'berjalan'
              ? loanCount > 0
                ? 'Disetujui / digunakan'
                : 'Tidak ada yang aktif'
              : statusFilter === 'selesai'
                ? loanCount > 0
                  ? 'Riwayat selesai'
                  : 'Belum ada selesai'
                : counts.loans.waiting > 0
                  ? `${counts.loans.waiting} menunggu`
                  : `${counts.loans.active} aktif`,
        highlight: resolveTone(loanCount),
        icon: Car,
      },
      {
        id: 'atk',
        label: 'Permintaan ATK',
        count: atkCount,
        helper:
          statusFilter === 'menunggu'
            ? counts.atk.active > 0
              ? `${counts.atk.active} siap serah terima`
              : atkCount > 0
                ? 'Menunggu persetujuan'
                : 'Tidak ada antrean'
            : statusFilter === 'berjalan'
              ? atkCount > 0
                ? 'Siap diserahterimakan'
                : 'Tidak ada proses'
              : statusFilter === 'selesai'
                ? atkCount > 0
                  ? 'Sudah diserahkan'
                  : 'Belum ada selesai'
                : counts.atk.waiting > 0
                  ? `${counts.atk.waiting} menunggu`
                  : `${counts.atk.active} siap serah terima`,
        highlight: resolveTone(atkCount),
        icon: Package,
      },
      {
        id: 'rumah-dinas',
        label: 'Rumah Dinas',
        count: rumdinCount,
        helper:
          statusFilter === 'menunggu'
            ? rumdinCount > 0
              ? 'Menunggu persetujuan'
              : 'Tidak ada antrean'
            : statusFilter === 'berjalan'
              ? rumdinCount > 0
                ? 'Hunian aktif'
                : 'Tidak ada hunian aktif'
              : statusFilter === 'selesai'
                ? rumdinCount > 0
                  ? 'Riwayat selesai'
                  : 'Belum ada selesai'
                : counts.rumdin.waiting > 0
                  ? `${counts.rumdin.waiting} menunggu`
                  : `${counts.rumdin.active} aktif`,
        highlight: resolveTone(rumdinCount),
        icon: Home,
      },
      {
        id: 'helpdesk-sarpras',
        label: 'Helpdesk Sarpras',
        count: hlpCount,
        helper: hlpUrgent
          ? `${counts.helpdesk.urgentOpen} mendesak/darurat`
          : statusFilter === 'menunggu'
            ? counts.helpdesk.active > 0
              ? `${counts.helpdesk.active} sedang diproses`
              : hlpCount > 0
                ? 'Laporan baru masuk'
                : 'Tidak ada tiket baru'
            : statusFilter === 'berjalan'
              ? hlpCount > 0
                ? 'Diproses / suku cadang'
                : 'Tidak ada tiket aktif'
              : statusFilter === 'selesai'
                ? hlpCount > 0
                  ? 'Tiket selesai'
                  : 'Belum ada selesai'
                : counts.helpdesk.waiting > 0
                  ? `${counts.helpdesk.waiting} tiket baru`
                  : `${counts.helpdesk.active} diproses`,
        highlight: resolveTone(hlpCount, hlpUrgent),
        icon: Wrench,
      },
    ];
  }, [counts, statusFilter]);

  const activeTotal = counts.totals[statusFilter];
  const subtitleText =
    statusFilter === 'menunggu'
      ? activeTotal > 0
        ? `${activeTotal} permohonan/laporan menunggu tindakan awal Pelaksana TURT`
        : 'Semua antrean menunggu sudah tertangani.'
      : statusFilter === 'berjalan'
        ? activeTotal > 0
          ? `${activeTotal} layanan sedang aktif atau dalam proses tindak lanjut`
          : 'Tidak ada layanan yang sedang diproses saat ini.'
        : statusFilter === 'selesai'
          ? activeTotal > 0
            ? `${activeTotal} layanan telah diselesaikan`
            : 'Belum ada layanan dengan status selesai.'
          : `${activeTotal} total catatan layanan Bagian Umum`;

  return (
    <div
      className={`rounded-xl border border-[#E5EAF1] bg-white transition-colors duration-200 dark:border-[#243B61] dark:bg-[#0F1F38] ${
        compact ? 'p-3.5' : 'p-5'
      }`}
    >
      <div
        className={`flex flex-col gap-3 ${
          compact ? 'mb-2.5' : 'mb-3.5 lg:flex-row lg:items-center lg:justify-between'
        }`}
      >
        <div className="flex min-w-0 items-start justify-between gap-2">
          <div className="min-w-0">
            <h2
              className={`font-display font-semibold text-slate-900 dark:text-slate-100 ${
                compact ? 'text-sm' : 'text-base'
              }`}
            >
              Antrean Layanan Bagian Umum
            </h2>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">{subtitleText}</p>
          </div>
          {statusFilter === 'menunggu' && activeTotal === 0 && (
            <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-emerald-600 dark:text-emerald-400 lg:hidden" />
          )}
        </div>

        <div
          role="group"
          aria-label="Filter status layanan Bagian Umum"
          className={`grid shrink-0 grid-cols-4 gap-1 rounded-lg border border-[#E5EAF1] bg-[#F8FAFC] p-1 dark:border-[#1E3557] dark:bg-[#091830] ${
            compact ? 'w-full' : 'w-full sm:w-auto sm:inline-grid'
          }`}
        >
          {filterOptions.map((opt) => {
            const active = statusFilter === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                aria-pressed={active}
                onClick={() => setStatusFilter(opt.id)}
                className={`inline-flex items-center justify-center rounded-md font-semibold whitespace-nowrap transition ${
                  compact
                    ? 'min-h-[42px] flex-col gap-0.5 px-1 py-1 text-[10px] leading-tight'
                    : 'min-h-[32px] gap-1 px-2 text-[11px] sm:min-h-[30px] sm:px-2.5'
                } ${
                  active
                    ? 'bg-pintu-primary text-pintu-on-primary shadow-xs dark:bg-pintu-accent dark:text-pintu-on-accent'
                    : 'text-slate-600 hover:bg-white hover:text-slate-900 dark:text-slate-300 dark:hover:bg-[#132645] dark:hover:text-white'
                }`}
              >
                <span className="truncate">{opt.label}</span>
                <span
                  className={`font-mono-tabular ${compact ? 'text-[11px] font-bold' : 'text-[10px]'} ${
                    active ? 'opacity-90' : 'text-slate-500 dark:text-slate-400'
                  }`}
                >
                  {opt.total}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      <div className={`grid gap-2.5 ${compact ? 'grid-cols-2' : 'grid-cols-1 sm:grid-cols-2 xl:grid-cols-4'}`}>
        {items.map((item) => {
          const Icon = item.icon;
          const toneClasses =
            item.highlight === 'urgent'
              ? 'border-rose-300 bg-rose-50/70 hover:bg-rose-50 dark:border-rose-800/80 dark:bg-rose-950/30 dark:hover:bg-rose-950/50'
              : item.highlight === 'active'
                ? 'border-amber-300/90 bg-amber-50/60 hover:bg-amber-50 dark:border-amber-700/70 dark:bg-amber-950/25 dark:hover:bg-amber-950/40'
                : item.highlight === 'done'
                  ? 'border-emerald-200 bg-emerald-50/50 hover:bg-emerald-50 dark:border-emerald-800/60 dark:bg-emerald-950/20 dark:hover:bg-emerald-950/35'
                  : 'border-[#E5EAF1] bg-[#F8FAFC] hover:bg-slate-100 dark:border-[#1E3557] dark:bg-[#091830] dark:hover:bg-[#132645]';

          const iconClasses =
            item.highlight === 'urgent'
              ? 'text-rose-600 dark:text-rose-400'
              : item.highlight === 'active'
                ? 'text-amber-700 dark:text-amber-400'
                : item.highlight === 'done'
                  ? 'text-emerald-700 dark:text-emerald-400'
                  : 'text-slate-500 dark:text-slate-400';

          const countClasses =
            item.highlight === 'urgent'
              ? 'text-rose-700 dark:text-rose-300'
              : item.highlight === 'active'
                ? 'text-amber-800 dark:text-amber-300'
                : item.highlight === 'done'
                  ? 'text-emerald-800 dark:text-emerald-300'
                  : 'text-slate-800 dark:text-slate-100';

          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onNavigateMenu(item.id)}
              className={`group flex flex-col justify-between rounded-lg border text-left transition ${
                compact ? 'p-2.5' : 'p-3.5'
              } ${toneClasses}`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex min-w-0 items-center gap-1.5 text-[11px] font-semibold text-slate-700 dark:text-slate-200">
                  <Icon className={`h-3.5 w-3.5 shrink-0 ${iconClasses}`} />
                  <span className="truncate">{item.label}</span>
                </span>
                <ArrowRight className="h-3.5 w-3.5 shrink-0 text-slate-400 transition-transform group-hover:translate-x-0.5 dark:text-slate-500" />
              </div>
              <div className="mt-2 flex items-baseline justify-between gap-2">
                <span className={`font-mono-tabular font-bold ${compact ? 'text-xl' : 'text-2xl'} ${countClasses}`}>
                  {item.count}
                </span>
                <span
                  className={`truncate text-[10px] font-medium ${
                    item.highlight === 'urgent'
                      ? 'text-rose-700 dark:text-rose-300'
                      : 'text-slate-600 dark:text-slate-400'
                  }`}
                >
                  {item.helper}
                </span>
              </div>
            </button>
          );
        })}
      </div>
    </div>
  );
};

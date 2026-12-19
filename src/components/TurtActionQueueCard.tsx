import React from 'react';
import { ArrowRight, Car, CheckCircle2, Home, Package, Wrench } from 'lucide-react';
import type { MenuId, PintuDatabaseSnapshot } from '../types/pintu';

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
  const pendingLoans = snapshot.peminjaman.filter((p) => p.status === 'Menunggu').length;
  const pendingAtk = snapshot.permintaanAtk.filter((a) => a.status === 'Menunggu').length;
  const approvedAtkHandover = snapshot.permintaanAtk.filter((a) => a.status === 'Disetujui').length;
  const pendingRumdin = snapshot.hunianRumdin.filter((h) => h.status === 'Menunggu').length;
  const helpdeskList = snapshot.helpdeskSarpras || [];
  const newHelpdesk = helpdeskList.filter((t) => t.status === 'Baru').length;
  const inProgressHelpdesk = helpdeskList.filter(
    (t) => t.status === 'Diproses' || t.status === 'Menunggu Suku Cadang',
  ).length;
  const urgentHelpdesk = helpdeskList.filter(
    (t) =>
      (t.status === 'Baru' || t.status === 'Diproses' || t.status === 'Menunggu Suku Cadang') &&
      (t.prioritas === 'Darurat' || t.prioritas === 'Mendesak'),
  ).length;

  const totalActionable = pendingLoans + pendingAtk + approvedAtkHandover + pendingRumdin + newHelpdesk;

  const items: Array<{
    id: MenuId;
    label: string;
    count: number;
    helper: string;
    urgent?: boolean;
    icon: React.ComponentType<{ className?: string }>;
  }> = [
    {
      id: 'peminjaman',
      label: 'Peminjaman Aset',
      count: pendingLoans,
      helper: pendingLoans > 0 ? 'Menunggu persetujuan' : 'Tidak ada antrean',
      icon: Car,
    },
    {
      id: 'atk',
      label: 'Permintaan ATK',
      count: pendingAtk,
      helper:
        approvedAtkHandover > 0
          ? `${approvedAtkHandover} siap diserahterimakan`
          : pendingAtk > 0
            ? 'Menunggu persetujuan'
            : 'Tidak ada antrean',
      icon: Package,
    },
    {
      id: 'rumah-dinas',
      label: 'Rumah Dinas',
      count: pendingRumdin,
      helper: pendingRumdin > 0 ? 'Menunggu persetujuan' : 'Tidak ada antrean',
      icon: Home,
    },
    {
      id: 'helpdesk-sarpras',
      label: 'Helpdesk Sarpras',
      count: newHelpdesk,
      helper:
        urgentHelpdesk > 0
          ? `${urgentHelpdesk} mendesak/darurat`
          : inProgressHelpdesk > 0
            ? `${inProgressHelpdesk} sedang diproses`
            : newHelpdesk > 0
              ? 'Laporan baru masuk'
              : 'Tidak ada tiket baru',
      urgent: urgentHelpdesk > 0,
      icon: Wrench,
    },
  ];

  return (
    <div
      className={`rounded-xl border border-[#E5EAF1] bg-white transition-colors duration-200 dark:border-[#243B61] dark:bg-[#0F1F38] ${
        compact ? 'p-3.5' : 'p-5'
      }`}
    >
      <div className={`flex items-center justify-between gap-3 ${compact ? 'mb-2.5' : 'mb-3.5'}`}>
        <div className="min-w-0">
          <h2
            className={`font-display font-semibold text-slate-900 dark:text-slate-100 ${
              compact ? 'text-sm' : 'text-base'
            }`}
          >
            Antrean Layanan Bagian Umum
          </h2>
          <p className="text-[11px] text-slate-500 dark:text-slate-400">
            {totalActionable > 0
              ? `${totalActionable} tindak lanjut menunggu penanganan Pelaksana TURT`
              : 'Semua antrean layanan Bagian Umum sudah tertangani.'}
          </p>
        </div>
        {totalActionable === 0 && (
          <CheckCircle2 className="h-5 w-5 shrink-0 text-emerald-600 dark:text-emerald-400" />
        )}
      </div>

      <div className={`grid gap-2.5 ${compact ? 'grid-cols-2' : 'grid-cols-1 sm:grid-cols-2 xl:grid-cols-4'}`}>
        {items.map((item) => {
          const Icon = item.icon;
          const hasWork = item.count > 0 || item.urgent;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onNavigateMenu(item.id)}
              className={`group flex flex-col justify-between rounded-lg border text-left transition ${
                compact ? 'p-2.5' : 'p-3.5'
              } ${
                item.urgent
                  ? 'border-rose-300 bg-rose-50/70 hover:bg-rose-50 dark:border-rose-800/80 dark:bg-rose-950/30 dark:hover:bg-rose-950/50'
                  : hasWork
                    ? 'border-amber-300/90 bg-amber-50/60 hover:bg-amber-50 dark:border-amber-700/70 dark:bg-amber-950/25 dark:hover:bg-amber-950/40'
                    : 'border-[#E5EAF1] bg-[#F8FAFC] hover:bg-slate-100 dark:border-[#1E3557] dark:bg-[#091830] dark:hover:bg-[#132645]'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-slate-700 dark:text-slate-200">
                  <Icon
                    className={`h-3.5 w-3.5 shrink-0 ${
                      item.urgent
                        ? 'text-rose-600 dark:text-rose-400'
                        : hasWork
                          ? 'text-amber-700 dark:text-amber-400'
                          : 'text-slate-500 dark:text-slate-400'
                    }`}
                  />
                  <span className="truncate">{item.label}</span>
                </span>
                <ArrowRight className="h-3.5 w-3.5 shrink-0 text-slate-400 transition-transform group-hover:translate-x-0.5 dark:text-slate-500" />
              </div>
              <div className="mt-2 flex items-baseline justify-between gap-2">
                <span
                  className={`font-mono-tabular font-bold ${compact ? 'text-xl' : 'text-2xl'} ${
                    item.urgent
                      ? 'text-rose-700 dark:text-rose-300'
                      : hasWork
                        ? 'text-amber-800 dark:text-amber-300'
                        : 'text-slate-800 dark:text-slate-100'
                  }`}
                >
                  {item.count}
                </span>
                <span
                  className={`truncate text-[10px] font-medium ${
                    item.urgent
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

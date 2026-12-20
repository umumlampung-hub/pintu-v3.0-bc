import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  BarChart3,
  Building2,
  Calendar,
  Check,
  Copy,
  ExternalLink,
  Eye,
  Lightbulb,
  Search,
  Send,
  X,
} from 'lucide-react';
import type { MtlDamsRecord, MtlDkroRecord, UnitKerja, UserAccount } from '../types/pintu';
import { formatTanggalIndo, getTodayWib, paginateList } from '../utils/formatters';
import { buildMtlWhatsAppReminderText, copyTextToClipboard } from '../utils/morningBrief';
import { resolveMtlUnitRelation, type MtlUnitRelation } from '../utils/mtlAccess';
import {
  extractMtlProgressPercent,
  isMtlOverdue,
  resolveMtlProgressCategory,
  sanitizeMtlHttpUrl,
  type MtlProgressCategory,
} from '../utils/mtlDamsExcel';
import { isMtlScopedToUnit } from '../utils/rbac';
import { ModalShell, PaginationControls } from './CommonUI';

interface MtlExecutiveDashboardProps {
  damsRecords: MtlDamsRecord[];
  dkroRecords: MtlDkroRecord[];
  unitKerja: UnitKerja[];
  currentUser: UserAccount | null;
  appName?: string;
  onNotify?: (type: 'success' | 'error' | 'info', message: string) => void;
}

type SourceFilter = 'semua' | 'dams' | 'dkro';
type ListFilter = 'atensi' | 'semua' | 'overdue' | 'proses' | 'belum' | 'selesai';

interface CombinedMtlItem {
  key: string;
  source: 'DAMS' | 'DKRO';
  idMtl: string;
  sumberMtl: string;
  perihalMtl: string;
  detailLabel: string;
  detailText: string;
  parameterPenyelesaian: string;
  uicUtama: string;
  uicPendukung?: string;
  batasWaktu?: string;
  progress: string;
  tautanDokumen?: string;
  updatedAt: string;
  cat: MtlProgressCategory;
  pct: number | null;
  overdue: boolean;
  daysLeft: number | null;
  unitRelation: MtlUnitRelation;
}

const TONE_DOT = {
  selesai: 'bg-emerald-500 dark:bg-emerald-400',
  overdue: 'bg-rose-500 dark:bg-rose-400',
  proses: 'bg-sky-500 dark:bg-sky-400',
  belum: 'bg-slate-400 dark:bg-slate-500',
} as const;

const TONE_TEXT = {
  selesai: 'text-emerald-700 dark:text-emerald-300',
  overdue: 'text-rose-700 dark:text-rose-300',
  proses: 'text-sky-700 dark:text-sky-300',
  belum: 'text-slate-600 dark:text-slate-300',
} as const;

const CARD_LEFT = {
  selesai: 'border-l-emerald-500 dark:border-l-emerald-400',
  overdue: 'border-l-rose-500 dark:border-l-rose-400',
  proses: 'border-l-sky-500 dark:border-l-sky-400',
  belum: 'border-l-slate-300 dark:border-l-slate-600',
} as const;

function computeDaysLeft(batasWaktu: string | undefined, todayIso: string): number | null {
  if (!batasWaktu || !/^\d{4}-\d{2}-\d{2}$/.test(batasWaktu)) return null;
  const t = new Date(`${batasWaktu}T00:00:00Z`).getTime();
  const n = new Date(`${todayIso}T00:00:00Z`).getTime();
  if (Number.isNaN(t) || Number.isNaN(n)) return null;
  return Math.round((t - n) / 86400000);
}

function summarize(items: CombinedMtlItem[]) {
  let selesai = 0;
  let proses = 0;
  let belum = 0;
  let overdue = 0;
  let dueSoon = 0;
  let pctSum = 0;
  let pctCount = 0;
  for (const it of items) {
    if (it.cat === 'selesai') selesai += 1;
    else if (it.cat === 'proses') proses += 1;
    else belum += 1;
    if (it.overdue) overdue += 1;
    else if (it.cat !== 'selesai' && it.daysLeft !== null && it.daysLeft >= 0 && it.daysLeft <= 7) {
      dueSoon += 1;
    }
    if (it.pct !== null) {
      pctSum += it.pct;
      pctCount += 1;
    }
  }
  const total = items.length;
  const selesaiPct = total > 0 ? Math.round((selesai / total) * 100) : 0;
  const prosesPct = total > 0 ? Math.round((proses / total) * 100) : 0;
  const belumPct = total > 0 ? Math.max(0, 100 - selesaiPct - prosesPct) : 0;
  const avgPct = pctCount > 0 ? Math.round(pctSum / pctCount) : 0;
  return { total, selesai, proses, belum, overdue, dueSoon, selesaiPct, prosesPct, belumPct, avgPct };
}

function relationLabel(rel: MtlUnitRelation): string {
  if (rel === 'keduanya') return 'UIC Utama & Pendukung';
  if (rel === 'utama') return 'UIC Utama';
  if (rel === 'pendukung') return 'UIC Pendukung';
  return '';
}

function deadlineLabel(item: CombinedMtlItem): { text: string; cls: string } | null {
  if (item.cat === 'selesai' || item.daysLeft === null) return null;
  if (item.daysLeft < 0) {
    return { text: `Telat ${Math.abs(item.daysLeft)} hari`, cls: 'text-rose-600 dark:text-rose-400' };
  }
  if (item.daysLeft === 0) {
    return { text: 'Hari ini', cls: 'text-rose-600 dark:text-rose-400' };
  }
  if (item.daysLeft <= 7) {
    return { text: `Sisa ${item.daysLeft} hari`, cls: 'text-amber-700 dark:text-amber-400' };
  }
  return { text: `Sisa ${item.daysLeft} hari`, cls: 'text-slate-500 dark:text-slate-400' };
}

export const MtlExecutiveDashboard: React.FC<MtlExecutiveDashboardProps> = ({
  damsRecords,
  dkroRecords,
  unitKerja,
  currentUser,
  appName,
  onNotify,
}) => {
  const todayIso = useMemo(() => getTodayWib(), []);
  const scopedToUnit = useMemo(() => isMtlScopedToUnit(currentUser), [currentUser]);
  const myUnit = useMemo(
    () => (scopedToUnit ? unitKerja.find((u) => u.unitId === currentUser?.unitId) || null : null),
    [scopedToUnit, unitKerja, currentUser],
  );

  const [sourceFilter, setSourceFilter] = useState<SourceFilter>('semua');
  const [listFilter, setListFilter] = useState<ListFilter>('atensi');
  const [selectedUic, setSelectedUic] = useState<string>('Semua');
  const [searchText, setSearchText] = useState('');
  const [page, setPage] = useState(1);
  const [detailItem, setDetailItem] = useState<CombinedMtlItem | null>(null);
  const [waCopied, setWaCopied] = useState(false);

  const allItems = useMemo<CombinedMtlItem[]>(() => {
    const out: CombinedMtlItem[] = [];
    for (const r of damsRecords) {
      const unitRelation = scopedToUnit ? resolveMtlUnitRelation(r, myUnit) : null;
      if (scopedToUnit && unitRelation === null) continue;
      const cat = resolveMtlProgressCategory(r.progress);
      out.push({
        key: `DAMS-${r.id}`,
        source: 'DAMS',
        idMtl: r.idMtl,
        sumberMtl: r.sumberMtl,
        perihalMtl: r.perihalMtl,
        detailLabel: 'Uraian MTL',
        detailText: r.uraianMtl || '',
        parameterPenyelesaian: r.parameterPenyelesaian || '',
        uicUtama: r.uicUtama || '',
        uicPendukung: r.uicPendukung,
        batasWaktu: r.batasWaktu,
        progress: r.progress || 'Belum Dimulai',
        tautanDokumen: r.tautanDokumen,
        updatedAt: r.updatedAt,
        cat,
        pct: extractMtlProgressPercent(r.progress),
        overdue: isMtlOverdue(r, todayIso),
        daysLeft: computeDaysLeft(r.batasWaktu, todayIso),
        unitRelation,
      });
    }
    for (const r of dkroRecords) {
      const unitRelation = scopedToUnit ? resolveMtlUnitRelation(r, myUnit) : null;
      if (scopedToUnit && unitRelation === null) continue;
      const cat = resolveMtlProgressCategory(r.progress);
      out.push({
        key: `DKRO-${r.id}`,
        source: 'DKRO',
        idMtl: r.idMtl,
        sumberMtl: r.sumberMtl,
        perihalMtl: r.perihalMtl,
        detailLabel: 'Tindak Lanjut MTL',
        detailText: r.tindakLanjutMtl || '',
        parameterPenyelesaian: r.parameterPenyelesaian || '',
        uicUtama: r.uicUtama || '',
        uicPendukung: r.uicPendukung,
        batasWaktu: r.batasWaktu,
        progress: r.progress || 'Belum Dimulai',
        tautanDokumen: r.tautanDokumen,
        updatedAt: r.updatedAt,
        cat,
        pct: extractMtlProgressPercent(r.progress),
        overdue: isMtlOverdue(r, todayIso),
        daysLeft: computeDaysLeft(r.batasWaktu, todayIso),
        unitRelation,
      });
    }
    return out;
  }, [damsRecords, dkroRecords, scopedToUnit, myUnit, todayIso]);

  const damsItems = useMemo(() => allItems.filter((i) => i.source === 'DAMS'), [allItems]);
  const dkroItems = useMemo(() => allItems.filter((i) => i.source === 'DKRO'), [allItems]);

  const activeItems = useMemo(() => {
    if (sourceFilter === 'dams') return damsItems;
    if (sourceFilter === 'dkro') return dkroItems;
    return allItems;
  }, [sourceFilter, allItems, damsItems, dkroItems]);

  const overallStats = useMemo(() => summarize(activeItems), [activeItems]);
  const damsStats = useMemo(() => summarize(damsItems), [damsItems]);
  const dkroStats = useMemo(() => summarize(dkroItems), [dkroItems]);

  const roleBreakdown = useMemo(() => {
    let utama = 0;
    let pendukung = 0;
    let keduanya = 0;
    let utamaDone = 0;
    let pendukungDone = 0;
    for (const it of activeItems) {
      if (it.unitRelation === 'keduanya') {
        keduanya += 1;
        if (it.cat === 'selesai') {
          utamaDone += 1;
          pendukungDone += 1;
        }
      } else if (it.unitRelation === 'utama') {
        utama += 1;
        if (it.cat === 'selesai') utamaDone += 1;
      } else if (it.unitRelation === 'pendukung') {
        pendukung += 1;
        if (it.cat === 'selesai') pendukungDone += 1;
      }
    }
    return {
      utama,
      pendukung,
      keduanya,
      utamaTotal: utama + keduanya,
      pendukungTotal: pendukung + keduanya,
      utamaDone,
      pendukungDone,
    };
  }, [activeItems]);

  const uicBreakdown = useMemo(() => {
    const map = new Map<
      string,
      { name: string; total: number; selesai: number; proses: number; belum: number; overdue: number }
    >();
    for (const it of activeItems) {
      const name = it.uicUtama.trim() || 'Belum Ditentukan';
      const entry = map.get(name) || { name, total: 0, selesai: 0, proses: 0, belum: 0, overdue: 0 };
      entry.total += 1;
      if (it.cat === 'selesai') entry.selesai += 1;
      else if (it.cat === 'proses') entry.proses += 1;
      else entry.belum += 1;
      if (it.overdue) entry.overdue += 1;
      map.set(name, entry);
    }
    return Array.from(map.values())
      .map((u) => ({
        ...u,
        selesaiPct: u.total > 0 ? Math.round((u.selesai / u.total) * 100) : 0,
        prosesPct: u.total > 0 ? Math.round((u.proses / u.total) * 100) : 0,
      }))
      .sort((a, b) => b.overdue - a.overdue || b.total - a.total || a.name.localeCompare(b.name, 'id'));
  }, [activeItems]);

  const insights = useMemo(() => {
    const list: string[] = [];
    if (overallStats.total === 0) {
      return [
        scopedToUnit
          ? 'Saat ini belum ada data MTL DAMS maupun MTL DKRO yang melibatkan unit Anda sebagai UIC Utama atau UIC Pendukung.'
          : 'Belum ada data MTL DAMS atau MTL DKRO yang tercatat. Data akan tampil otomatis setelah diinput oleh Pelaksana SDM dan Kinerja.',
      ];
    }

    if (overallStats.selesaiPct >= 80) {
      list.push(
        `Ketuntasan sangat baik (${overallStats.selesaiPct}%). ${overallStats.selesai} dari ${overallStats.total} item MTL telah selesai ditindaklanjuti.`,
      );
    } else if (overallStats.selesaiPct >= 50) {
      list.push(
        `Ketuntasan berada pada level moderat (${overallStats.selesaiPct}%). Masih terdapat ${overallStats.proses + overallStats.belum} item aktif yang memerlukan pengawalan penyelesaian.`,
      );
    } else {
      list.push(
        `Ketuntasan masih rendah (${overallStats.selesaiPct}%). Diperlukan percepatan koordinasi untuk ${overallStats.proses + overallStats.belum} item MTL yang belum selesai.`,
      );
    }

    if (overallStats.overdue > 0 || overallStats.dueSoon > 0) {
      const parts: string[] = [];
      if (overallStats.overdue > 0) parts.push(`${overallStats.overdue} melewati batas waktu`);
      if (overallStats.dueSoon > 0) parts.push(`${overallStats.dueSoon} jatuh tempo dalam 7 hari ke depan`);
      list.push(`Perlu atensi segera: ${parts.join(' dan ')}.`);
    } else if (overallStats.selesai < overallStats.total) {
      list.push('Tidak ada item MTL yang melewati batas waktu saat ini; seluruh tindak lanjut aktif masih sesuai jadwal.');
    }

    if (scopedToUnit) {
      list.push(
        `Peran unit Anda: ${roleBreakdown.utamaTotal} item sebagai UIC Utama (${roleBreakdown.utamaDone} selesai) dan ${roleBreakdown.pendukungTotal} item sebagai UIC Pendukung (${roleBreakdown.pendukungDone} selesai).`,
      );
    } else {
      const highestOverdue = uicBreakdown.find((u) => u.overdue > 0 && u.name !== 'Belum Ditentukan');
      if (highestOverdue) {
        list.push(
          `Unit dengan keterlambatan terbanyak: ${highestOverdue.name} (${highestOverdue.overdue} item melewati batas dari total ${highestOverdue.total} MTL).`,
        );
      } else {
        const topDone = [...uicBreakdown]
          .filter((u) => u.total > 0 && u.name !== 'Belum Ditentukan')
          .sort((a, b) => b.selesaiPct - a.selesaiPct || b.total - a.total)[0];
        if (topDone) {
          list.push(
            `Progres terbaik saat ini: ${topDone.name} dengan capaian ${topDone.selesaiPct}% (${topDone.selesai}/${topDone.total} selesai).`,
          );
        }
      }
    }
    return list;
  }, [overallStats, scopedToUnit, roleBreakdown, uicBreakdown]);

  const listItems = useMemo(() => {
    const q = searchText.trim().toLowerCase();
    return activeItems
      .filter((it) => {
        if (selectedUic !== 'Semua' && (it.uicUtama.trim() || 'Belum Ditentukan') !== selectedUic) {
          return false;
        }
        if (listFilter === 'overdue' && !it.overdue) return false;
        if (listFilter === 'atensi') {
          const needsAttention =
            it.overdue || (it.cat !== 'selesai' && it.daysLeft !== null && it.daysLeft <= 14);
          if (!needsAttention && it.cat === 'selesai') return false;
          if (!needsAttention && overallStats.overdue + overallStats.dueSoon > 0) return false;
        }
        if (listFilter === 'proses' && it.cat !== 'proses') return false;
        if (listFilter === 'belum' && it.cat !== 'belum') return false;
        if (listFilter === 'selesai' && it.cat !== 'selesai') return false;
        if (!q) return true;
        return [
          it.source,
          it.idMtl,
          it.sumberMtl,
          it.perihalMtl,
          it.detailText,
          it.uicUtama,
          it.uicPendukung || '',
          it.progress,
        ]
          .join(' ')
          .toLowerCase()
          .includes(q);
      })
      .sort((a, b) => {
        const ao = a.overdue ? 0 : 1;
        const bo = b.overdue ? 0 : 1;
        if (ao !== bo) return ao - bo;
        const ad = a.cat === 'selesai' ? 1 : 0;
        const bd = b.cat === 'selesai' ? 1 : 0;
        if (ad !== bd) return ad - bd;
        if (a.batasWaktu && b.batasWaktu) return a.batasWaktu.localeCompare(b.batasWaktu);
        if (a.batasWaktu) return -1;
        if (b.batasWaktu) return 1;
        return a.idMtl.localeCompare(b.idMtl, 'id');
      });
  }, [activeItems, selectedUic, listFilter, searchText, overallStats.overdue, overallStats.dueSoon]);

  const paged = useMemo(() => paginateList(listItems, page, 10), [listItems, page]);

  // Donut SVG geometry (radius 44, circumference ≈ 276.46)
  const radius = 44;
  const circ = 2 * Math.PI * radius;
  const selesaiDash = (overallStats.selesaiPct / 100) * circ;
  const prosesDash = (overallStats.prosesPct / 100) * circ;

  const hasFilter = selectedUic !== 'Semua' || searchText.trim() !== '';

  const scopeLabel = scopedToUnit
    ? myUnit?.namaUnit || 'Unit belum terpetakan'
    : 'Seluruh Unit Kerja Kanwil DJPb Provinsi Lampung';

  const waReminderText = useMemo(
    () =>
      buildMtlWhatsAppReminderText({
        items: activeItems,
        todayWib: todayIso,
        scopeLabel,
        appName,
      }),
    [activeItems, todayIso, scopeLabel, appName],
  );

  const waReminderHref = useMemo(
    () => `https://wa.me/?text=${encodeURIComponent(waReminderText)}`,
    [waReminderText],
  );

  const handleCopyWaReminder = async () => {
    const ok = await copyTextToClipboard(waReminderText);
    if (ok) {
      setWaCopied(true);
      onNotify?.('success', 'Pengingat tenggat MTL untuk WhatsApp berhasil disalin.');
      setTimeout(() => setWaCopied(false), 2000);
    } else {
      onNotify?.('error', 'Browser memblokir salin otomatis. Gunakan tombol Kirim WA.');
    }
  };

  return (
    <section className="space-y-4">
      {/* Header Bagian Dashboard MTL */}
      <div className="flex flex-col gap-3 rounded-2xl border border-[#E5EAF1] bg-white p-4 lg:flex-row lg:items-center lg:justify-between sm:p-5 dark:border-[#243B61] dark:bg-[#0F1F38]">
        <div className="min-w-0">
          <div className="flex items-center gap-2 text-xs font-semibold text-pintu-ink dark:text-pintu-accent-dark">
            <BarChart3 className="h-4 w-4 shrink-0" />
            <span>Dashboard &amp; Infografis Tindak Lanjut</span>
          </div>
          <h2 className="mt-1 font-display text-lg font-bold text-slate-900 dark:text-white">
            Monitoring MTL DAMS &amp; MTL DKRO
          </h2>
          <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
            {scopedToUnit
              ? `Cakupan unit Anda (UIC Utama & Pendukung): ${scopeLabel} · Baca-saja, pembaruan oleh SDM & Kinerja`
              : `Cakupan: ${scopeLabel}`}
          </p>
        </div>

        <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center lg:justify-end">
          {/* Tombol Pengingat WhatsApp */}
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleCopyWaReminder}
              className="inline-flex min-h-[42px] items-center justify-center gap-1.5 rounded-xl border border-[#E5EAF1] bg-white px-3.5 text-xs font-semibold whitespace-nowrap text-slate-800 transition hover:bg-[#F3F5F9] sm:min-h-[38px] dark:border-[#29436E] dark:bg-[#0A162B] dark:text-slate-100 dark:hover:bg-[#13294B]"
            >
              {waCopied ? (
                <Check className="h-3.5 w-3.5 shrink-0 text-emerald-600 dark:text-emerald-400" />
              ) : (
                <Copy className="h-3.5 w-3.5 shrink-0" />
              )}
              {waCopied ? 'Tersalin' : 'Salin Pengingat WA'}
            </button>
            <a
              href={waReminderHref}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex min-h-[42px] items-center justify-center gap-1.5 rounded-xl bg-emerald-600 px-3.5 text-xs font-semibold whitespace-nowrap text-white transition hover:bg-emerald-700 sm:min-h-[38px]"
            >
              <Send className="h-3.5 w-3.5 shrink-0" />
              Kirim WA
            </a>
          </div>

          {/* Segmented Source Toggle */}
          <div
            role="tablist"
            aria-label="Pilih sumber MTL"
            className="inline-flex shrink-0 self-start rounded-xl bg-[#F3F5F9] p-1 sm:self-auto dark:bg-[#0A162B]"
          >
            {(
              [
                { key: 'semua', label: 'Semua' },
                { key: 'dams', label: `DAMS (${damsItems.length})` },
                { key: 'dkro', label: `DKRO (${dkroItems.length})` },
              ] as const
            ).map((tab) => {
              const active = sourceFilter === tab.key;
              return (
                <button
                  key={tab.key}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => {
                    setSourceFilter(tab.key);
                    setSelectedUic('Semua');
                    setPage(1);
                  }}
                  className={`min-h-[40px] rounded-lg px-3.5 text-xs font-semibold transition whitespace-nowrap sm:min-h-[34px] ${
                    active
                      ? 'bg-white text-slate-900 shadow-xs dark:bg-[#1A3359] dark:text-white'
                      : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white'
                  }`}
                >
                  {tab.label}
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* Hero Infografis: Donut Progress + 4 KPI Interaktif */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        <div className="flex flex-col items-center justify-center rounded-2xl border border-[#E5EAF1] bg-white p-5 sm:flex-row sm:justify-start sm:gap-6 lg:col-span-5 dark:border-[#243B61] dark:bg-[#0F1F38]">
          <div className="relative h-32 w-32 shrink-0">
            <svg viewBox="0 0 112 112" className="h-full w-full -rotate-90" role="img" aria-label={`Tingkat penyelesaian ${overallStats.selesaiPct}%`}>
              <circle
                cx="56"
                cy="56"
                r={radius}
                fill="none"
                strokeWidth="12"
                className="stroke-slate-100 dark:stroke-[#1A2F50]"
              />
              {overallStats.selesaiPct > 0 && (
                <circle
                  cx="56"
                  cy="56"
                  r={radius}
                  fill="none"
                  strokeWidth="12"
                  strokeDasharray={`${selesaiDash} ${circ}`}
                  strokeLinecap="butt"
                  className="stroke-emerald-500 transition-all duration-500 dark:stroke-emerald-400"
                />
              )}
              {overallStats.prosesPct > 0 && (
                <circle
                  cx="56"
                  cy="56"
                  r={radius}
                  fill="none"
                  strokeWidth="12"
                  strokeDasharray={`${prosesDash} ${circ}`}
                  strokeDashoffset={-selesaiDash}
                  strokeLinecap="butt"
                  className="stroke-sky-500 transition-all duration-500 dark:stroke-sky-400"
                />
              )}
            </svg>
            <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
              <span className="font-mono-tabular text-2xl font-bold text-slate-900 dark:text-white">
                {overallStats.selesaiPct}%
              </span>
              <span className="text-[10px] font-medium text-slate-500 dark:text-slate-400">
                Tuntas
              </span>
            </div>
          </div>

          <div className="mt-4 w-full space-y-2 text-xs sm:mt-0">
            <p className="font-display text-sm font-bold text-slate-900 dark:text-white">
              Komposisi Status MTL
            </p>
            <div className="space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-2 text-slate-600 dark:text-slate-300">
                  <span className="h-2.5 w-2.5 rounded-full bg-emerald-500 dark:bg-emerald-400" />
                  Selesai
                </span>
                <span className="font-mono-tabular font-semibold text-slate-900 dark:text-white">
                  {overallStats.selesai} ({overallStats.selesaiPct}%)
                </span>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-2 text-slate-600 dark:text-slate-300">
                  <span className="h-2.5 w-2.5 rounded-full bg-sky-500 dark:bg-sky-400" />
                  Dalam Proses
                </span>
                <span className="font-mono-tabular font-semibold text-slate-900 dark:text-white">
                  {overallStats.proses} ({overallStats.prosesPct}%)
                </span>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-2 text-slate-600 dark:text-slate-300">
                  <span className="h-2.5 w-2.5 rounded-full bg-slate-300 dark:bg-slate-600" />
                  Belum Dimulai
                </span>
                <span className="font-mono-tabular font-semibold text-slate-900 dark:text-white">
                  {overallStats.belum} ({overallStats.belumPct}%)
                </span>
              </div>
            </div>
            <p className="border-t border-[#E5EAF1] pt-2 text-[11px] text-slate-500 dark:border-[#1E3557] dark:text-slate-400">
              Rata-rata capaian progres: <strong className="font-mono-tabular text-slate-800 dark:text-slate-100">{overallStats.avgPct}%</strong>
            </p>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-3 lg:col-span-7">
          <button
            type="button"
            onClick={() => {
              setListFilter('semua');
              setPage(1);
            }}
            className={`rounded-2xl border bg-white p-4 text-left transition dark:bg-[#0F1F38] ${
              listFilter === 'semua'
                ? 'border-pintu-primary ring-2 ring-pintu-primary/15 dark:border-pintu-accent'
                : 'border-[#E5EAF1] hover:border-slate-300 dark:border-[#243B61]'
            }`}
          >
            <span className="text-xs font-medium text-slate-500 dark:text-slate-400">Total MTL</span>
            <p className="mt-1.5 font-mono-tabular text-3xl font-bold text-slate-900 dark:text-white">
              {overallStats.total}
            </p>
            <p className="mt-1.5 text-[11px] text-slate-500 dark:text-slate-400">
              {damsItems.length} DAMS · {dkroItems.length} DKRO
            </p>
          </button>

          <button
            type="button"
            onClick={() => {
              setListFilter('selesai');
              setPage(1);
            }}
            className={`rounded-2xl border bg-white p-4 text-left transition dark:bg-[#0F1F38] ${
              listFilter === 'selesai'
                ? 'border-emerald-500 ring-2 ring-emerald-500/20 dark:border-emerald-400'
                : 'border-[#E5EAF1] hover:border-slate-300 dark:border-[#243B61]'
            }`}
          >
            <span className="text-xs font-medium text-slate-500 dark:text-slate-400">Selesai</span>
            <p className="mt-1.5 font-mono-tabular text-3xl font-bold text-emerald-700 dark:text-emerald-300">
              {overallStats.selesai}
            </p>
            <p className="mt-1.5 text-[11px] text-slate-500 dark:text-slate-400">
              {overallStats.selesaiPct}% telah tuntas
            </p>
          </button>

          <button
            type="button"
            onClick={() => {
              setListFilter('proses');
              setPage(1);
            }}
            className={`rounded-2xl border bg-white p-4 text-left transition dark:bg-[#0F1F38] ${
              listFilter === 'proses'
                ? 'border-sky-500 ring-2 ring-sky-500/20 dark:border-sky-400'
                : 'border-[#E5EAF1] hover:border-slate-300 dark:border-[#243B61]'
            }`}
          >
            <span className="text-xs font-medium text-slate-500 dark:text-slate-400">Dalam Proses</span>
            <p className="mt-1.5 font-mono-tabular text-3xl font-bold text-sky-700 dark:text-sky-300">
              {overallStats.proses}
            </p>
            <p className="mt-1.5 text-[11px] text-slate-500 dark:text-slate-400">
              {overallStats.belum} belum dimulai
            </p>
          </button>

          <button
            type="button"
            onClick={() => {
              setListFilter('overdue');
              setPage(1);
            }}
            className={`rounded-2xl border bg-white p-4 text-left transition dark:bg-[#0F1F38] ${
              listFilter === 'overdue'
                ? 'border-rose-500 ring-2 ring-rose-500/20 dark:border-rose-400'
                : 'border-[#E5EAF1] hover:border-slate-300 dark:border-[#243B61]'
            }`}
          >
            <span className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-500 dark:text-slate-400">
              {overallStats.overdue > 0 && <AlertTriangle className="h-3.5 w-3.5 text-rose-500" />}
              Melewati Batas
            </span>
            <p
              className={`mt-1.5 font-mono-tabular text-3xl font-bold ${
                overallStats.overdue > 0
                  ? 'text-rose-700 dark:text-rose-300'
                  : 'text-slate-800 dark:text-slate-100'
              }`}
            >
              {overallStats.overdue}
            </p>
            <p className="mt-1.5 text-[11px] text-slate-500 dark:text-slate-400">
              {overallStats.dueSoon > 0 ? `${overallStats.dueSoon} tenggat ≤ 7 hari` : 'Tidak ada tenggat dekat'}
            </p>
          </button>
        </div>
      </div>

      {/* Perbandingan DAMS vs DKRO + Insight + Distribusi UIC / Peran Unit */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        {/* Perbandingan MTL DAMS vs MTL DKRO + Insight */}
        <div className="space-y-4 lg:col-span-5">
          <div className="rounded-2xl border border-[#E5EAF1] bg-white p-4 sm:p-5 dark:border-[#243B61] dark:bg-[#0F1F38]">
            <h3 className="font-display text-sm font-bold text-slate-900 dark:text-white">
              Perbandingan MTL DAMS vs DKRO
            </h3>
            <div className="mt-3.5 space-y-4">
              {[
                { key: 'dams' as const, label: 'MTL DAMS', st: damsStats },
                { key: 'dkro' as const, label: 'MTL DKRO', st: dkroStats },
              ].map(({ key, label, st }) => (
                <div key={key} className="space-y-1.5">
                  <div className="flex items-baseline justify-between gap-2 text-xs">
                    <button
                      type="button"
                      onClick={() => {
                        setSourceFilter((prev) => (prev === key ? 'semua' : key));
                        setPage(1);
                      }}
                      className="font-semibold text-slate-800 hover:text-pintu-ink dark:text-slate-100 dark:hover:text-pintu-accent-dark"
                    >
                      {label}
                    </button>
                    <span className="font-mono-tabular text-[11px] text-slate-500 dark:text-slate-400">
                      {st.selesai}/{st.total} selesai ({st.selesaiPct}%)
                      {st.overdue > 0 ? ` · ${st.overdue} telat` : ''}
                    </span>
                  </div>
                  <div className="flex h-2.5 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-[#1A2F50]">
                    {st.selesaiPct > 0 && (
                      <div className="h-full bg-emerald-500 dark:bg-emerald-400" style={{ width: `${st.selesaiPct}%` }} />
                    )}
                    {st.prosesPct > 0 && (
                      <div className="h-full bg-sky-500 dark:bg-sky-400" style={{ width: `${st.prosesPct}%` }} />
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="rounded-2xl border border-[#E5EAF1] bg-[#F8FAFC] p-4 sm:p-5 dark:border-[#243B61] dark:bg-[#0A162B]">
            <div className="flex items-center gap-2 text-xs font-bold text-pintu-ink dark:text-pintu-accent-dark">
              <Lightbulb className="h-4 w-4 shrink-0" />
              <span>Insight &amp; Sorotan Kinerja</span>
            </div>
            <ul className="mt-2.5 space-y-2 text-xs leading-relaxed text-slate-700 dark:text-slate-200">
              {insights.map((text, idx) => (
                <li key={idx} className="flex items-start gap-2">
                  <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-pintu-accent" />
                  <span>{text}</span>
                </li>
              ))}
            </ul>
          </div>
        </div>

        {/* Distribusi per UIC Utama (Pimpinan 1 & SDM) ATAU Peran Unit Anda (Pimpinan 2) */}
        <div className="rounded-2xl border border-[#E5EAF1] bg-white p-4 sm:p-5 lg:col-span-7 dark:border-[#243B61] dark:bg-[#0F1F38]">
          {scopedToUnit ? (
            <div className="space-y-4">
              <div>
                <h3 className="flex items-center gap-2 font-display text-sm font-bold text-slate-900 dark:text-white">
                  <Building2 className="h-4 w-4 text-pintu-ink dark:text-pintu-accent-dark" />
                  Peran Unit Anda pada MTL
                </h3>
                <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                  {myUnit?.namaUnit || 'Unit belum terpetakan'}
                </p>
              </div>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div className="rounded-xl border border-[#E5EAF1] bg-[#F8FAFC] p-4 dark:border-[#1E3557] dark:bg-[#0A162B]">
                  <span className="text-xs font-medium text-slate-500 dark:text-slate-400">Sebagai UIC Utama</span>
                  <p className="mt-1 font-mono-tabular text-2xl font-bold text-slate-900 dark:text-white">
                    {roleBreakdown.utamaTotal}
                  </p>
                  <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
                    {roleBreakdown.utamaDone} selesai · {roleBreakdown.utamaTotal - roleBreakdown.utamaDone} aktif
                  </p>
                </div>
                <div className="rounded-xl border border-[#E5EAF1] bg-[#F8FAFC] p-4 dark:border-[#1E3557] dark:bg-[#0A162B]">
                  <span className="text-xs font-medium text-slate-500 dark:text-slate-400">Sebagai UIC Pendukung</span>
                  <p className="mt-1 font-mono-tabular text-2xl font-bold text-slate-900 dark:text-white">
                    {roleBreakdown.pendukungTotal}
                  </p>
                  <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
                    {roleBreakdown.pendukungDone} selesai · {roleBreakdown.pendukungTotal - roleBreakdown.pendukungDone} aktif
                  </p>
                </div>
              </div>
              <p className="text-[11px] leading-relaxed text-slate-500 dark:text-slate-400">
                Sesuai hak akses Pimpinan Tingkat 2, dashboard ini hanya menampilkan tindak lanjut MTL yang mencantumkan unit Anda sebagai UIC Utama maupun UIC Pendukung.
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="flex items-center gap-2 font-display text-sm font-bold text-slate-900 dark:text-white">
                    <Building2 className="h-4 w-4 text-pintu-ink dark:text-pintu-accent-dark" />
                    Distribusi &amp; Progres per UIC Utama
                  </h3>
                  <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                    Klik nama unit untuk memfilter daftar tindak lanjut di bawah.
                  </p>
                </div>
                {selectedUic !== 'Semua' && (
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedUic('Semua');
                      setPage(1);
                    }}
                    className="text-xs font-semibold text-pintu-ink hover:underline dark:text-pintu-accent-dark"
                  >
                    Tampilkan semua unit
                  </button>
                )}
              </div>

              {uicBreakdown.length === 0 ? (
                <p className="py-8 text-center text-xs text-slate-500 dark:text-slate-400">
                  Belum ada distribusi UIC yang dapat ditampilkan.
                </p>
              ) : (
                <div className="space-y-3">
                  {uicBreakdown.slice(0, 8).map((u) => {
                    const active = selectedUic === u.name;
                    return (
                      <button
                        key={u.name}
                        type="button"
                        onClick={() => {
                          setSelectedUic((prev) => (prev === u.name ? 'Semua' : u.name));
                          setListFilter('semua');
                          setPage(1);
                        }}
                        className={`block w-full rounded-xl border p-3 text-left transition ${
                          active
                            ? 'border-pintu-primary bg-pintu-primary/5 dark:border-pintu-accent dark:bg-pintu-accent/10'
                            : 'border-[#E5EAF1] hover:bg-[#F8FAFC] dark:border-[#1E3557] dark:hover:bg-[#152A4A]/40'
                        }`}
                      >
                        <div className="flex flex-wrap items-baseline justify-between gap-2 text-xs">
                          <span className="truncate font-semibold text-slate-900 dark:text-white">
                            {u.name}
                          </span>
                          <span className="font-mono-tabular text-[11px] text-slate-500 dark:text-slate-400">
                            {u.selesai}/{u.total} selesai ({u.selesaiPct}%)
                            {u.overdue > 0 ? (
                              <span className="font-semibold text-rose-600 dark:text-rose-400">
                                {' '}· {u.overdue} telat
                              </span>
                            ) : null}
                          </span>
                        </div>
                        <div className="mt-2 flex h-2 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-[#1A2F50]">
                          {u.selesaiPct > 0 && (
                            <div className="h-full bg-emerald-500 dark:bg-emerald-400" style={{ width: `${u.selesaiPct}%` }} />
                          )}
                          {u.prosesPct > 0 && (
                            <div className="h-full bg-sky-500 dark:bg-sky-400" style={{ width: `${u.prosesPct}%` }} />
                          )}
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Daftar Prioritas Tindak Lanjut */}
      <div className="rounded-2xl border border-[#E5EAF1] bg-white dark:border-[#243B61] dark:bg-[#0F1F38]">
        <div className="space-y-3 border-b border-[#E5EAF1] p-4 sm:p-5 dark:border-[#243B61]">
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h3 className="font-display text-sm font-bold text-slate-900 sm:text-base dark:text-white">
                Daftar Pemantauan MTL {selectedUic !== 'Semua' ? `· ${selectedUic}` : ''}
              </h3>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Menampilkan {listItems.length} data · Ketuk item untuk melihat rincian lengkap dan dokumen pendukung.
              </p>
            </div>
            {hasFilter && (
              <button
                type="button"
                onClick={() => {
                  setSelectedUic('Semua');
                  setSearchText('');
                  setPage(1);
                }}
                className="self-start text-xs font-semibold text-pintu-ink hover:underline sm:self-auto dark:text-pintu-accent-dark"
              >
                Reset filter
              </button>
            )}
          </div>

          <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
            <div className="-mx-1 flex snap-x items-center gap-1 overflow-x-auto rounded-xl bg-[#F3F5F9] p-1 sm:mx-0 dark:bg-[#0A162B]">
              {(
                [
                  { key: 'atensi', label: 'Prioritas' },
                  { key: 'semua', label: 'Semua' },
                  { key: 'overdue', label: 'Terlambat' },
                  { key: 'proses', label: 'Proses' },
                  { key: 'belum', label: 'Belum' },
                  { key: 'selesai', label: 'Selesai' },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.key}
                  type="button"
                  onClick={() => {
                    setListFilter(tab.key);
                    setPage(1);
                  }}
                  className={`min-h-[36px] shrink-0 snap-start rounded-lg px-3 text-xs font-semibold transition whitespace-nowrap sm:min-h-[32px] ${
                    listFilter === tab.key
                      ? 'bg-white text-slate-900 shadow-xs dark:bg-[#1A3359] dark:text-white'
                      : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            <div className="relative w-full sm:w-64">
              <Search className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                value={searchText}
                onChange={(e) => {
                  setSearchText(e.target.value);
                  setPage(1);
                }}
                placeholder="Cari ID, perihal, atau UIC..."
                aria-label="Cari MTL di Ruang Pimpinan"
                className="min-h-[40px] w-full rounded-lg border border-[#E5EAF1] bg-[#F8FAFC] py-1.5 pr-8 pl-8 text-xs text-slate-900 outline-none focus:border-pintu-primary sm:min-h-[36px] dark:border-[#243B61] dark:bg-[#0A162B] dark:text-white dark:focus:border-pintu-accent"
              />
              {searchText && (
                <button
                  type="button"
                  onClick={() => {
                    setSearchText('');
                    setPage(1);
                  }}
                  aria-label="Bersihkan pencarian"
                  className="absolute top-1/2 right-2 flex h-6 w-6 -translate-y-1/2 items-center justify-center text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
            </div>
          </div>
        </div>

        <div className="p-4 sm:p-5">
          {listItems.length === 0 ? (
            <p className="py-10 text-center text-xs text-slate-500 dark:text-slate-400">
              {allItems.length === 0
                ? 'Belum ada data MTL yang tersedia untuk ditampilkan.'
                : 'Tidak ada item MTL yang sesuai dengan filter aktif.'}
            </p>
          ) : (
            <div className="space-y-4">
              {/* Desktop Table */}
              <div className="hidden lg:block">
                <table className="w-full table-fixed border-collapse text-left text-xs">
                  <thead>
                    <tr className="border-b border-[#E5EAF1] text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:border-[#243B61] dark:text-slate-400">
                      <th className="w-[38%] pb-3 pr-4">Jenis, ID &amp; Perihal MTL</th>
                      <th className="w-[22%] pb-3 pr-4">UIC &amp; Batas Waktu</th>
                      <th className="w-[20%] pb-3 pr-4">Progress</th>
                      <th className="w-[10%] pb-3 pr-2 text-center">Bukti</th>
                      <th className="w-[10%] pb-3 text-right">Detail</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E5EAF1] dark:divide-[#1E3557]">
                    {paged.rows.map((item) => {
                      const tone = item.cat === 'selesai' ? 'selesai' : item.overdue ? 'overdue' : item.cat;
                      const dl = deadlineLabel(item);
                      const safeUrl = sanitizeMtlHttpUrl(item.tautanDokumen);
                      return (
                        <tr key={item.key} className="align-top transition hover:bg-[#F8FAFC] dark:hover:bg-[#152A4A]/40">
                          <td className="py-3.5 pr-4">
                            <button type="button" onClick={() => setDetailItem(item)} className="w-full text-left">
                              <div className="flex flex-wrap items-center gap-x-1.5 text-[11px] text-slate-500 dark:text-slate-400">
                                <span className="font-semibold text-slate-700 dark:text-slate-200">{item.source}</span>
                                <span aria-hidden="true">·</span>
                                <span className="font-mono-tabular font-semibold text-pintu-ink dark:text-pintu-accent-dark">{item.idMtl}</span>
                                <span aria-hidden="true">·</span>
                                <span className="truncate">{item.sumberMtl}</span>
                              </div>
                              <p className="mt-1 font-semibold text-slate-900 line-clamp-2 dark:text-white">
                                {item.perihalMtl}
                              </p>
                              {scopedToUnit && item.unitRelation && (
                                <p className="mt-0.5 text-[11px] font-medium text-pintu-ink dark:text-pintu-accent-dark">
                                  {relationLabel(item.unitRelation)}
                                </p>
                              )}
                            </button>
                          </td>
                          <td className="py-3.5 pr-4">
                            <p className="font-medium text-slate-800 line-clamp-1 dark:text-slate-100">
                              {item.uicUtama || '-'}
                            </p>
                            {item.batasWaktu ? (
                              <div className="mt-1 flex flex-col gap-0.5">
                                <span className="inline-flex items-center gap-1 font-mono-tabular text-[11px] text-slate-600 dark:text-slate-300">
                                  <Calendar className="h-3 w-3 text-slate-400" />
                                  {formatTanggalIndo(item.batasWaktu)}
                                </span>
                                {dl && <span className={`text-[11px] font-medium ${dl.cls}`}>{dl.text}</span>}
                              </div>
                            ) : (
                              <span className="mt-1 block text-[11px] text-slate-400">Tanpa tenggat</span>
                            )}
                          </td>
                          <td className="py-3.5 pr-4">
                            <div className={`inline-flex items-center gap-1.5 text-xs font-semibold ${TONE_TEXT[tone]}`}>
                              <span className={`h-2 w-2 rounded-full ${TONE_DOT[tone]}`} />
                              <span className="line-clamp-1">{item.progress}</span>
                            </div>
                            {item.pct !== null && (
                              <div className="mt-2 flex items-center gap-2">
                                <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-slate-200 dark:bg-[#1E3557]">
                                  <div className={`h-full rounded-full ${TONE_DOT[tone]}`} style={{ width: `${item.pct}%` }} />
                                </div>
                                <span className="font-mono-tabular text-[11px] text-slate-500">{item.pct}%</span>
                              </div>
                            )}
                          </td>
                          <td className="py-3.5 pr-2 text-center">
                            {safeUrl ? (
                              <a
                                href={safeUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                aria-label={`Dokumen ${item.idMtl}`}
                                className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-[#E5EAF1] text-pintu-ink transition hover:border-pintu-primary dark:border-[#243B61] dark:text-pintu-accent-dark"
                              >
                                <ExternalLink className="h-3.5 w-3.5" />
                              </a>
                            ) : (
                              <span className="text-slate-300 dark:text-slate-600">—</span>
                            )}
                          </td>
                          <td className="py-3.5 text-right">
                            <button
                              type="button"
                              onClick={() => setDetailItem(item)}
                              className="inline-flex min-h-[34px] items-center gap-1 rounded-lg border border-[#E5EAF1] px-2.5 text-[11px] font-semibold text-slate-700 hover:bg-slate-50 dark:border-[#243B61] dark:text-slate-200 dark:hover:bg-[#152A4A]"
                            >
                              <Eye className="h-3.5 w-3.5" />
                              Lihat
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              {/* Mobile / Tablet PWA Cards */}
              <div className="grid grid-cols-1 gap-3 md:grid-cols-2 lg:hidden">
                {paged.rows.map((item) => {
                  const tone = item.cat === 'selesai' ? 'selesai' : item.overdue ? 'overdue' : item.cat;
                  const dl = deadlineLabel(item);
                  const safeUrl = sanitizeMtlHttpUrl(item.tautanDokumen);
                  return (
                    <article
                      key={item.key}
                      className={`rounded-xl border border-[#E5EAF1] border-l-4 bg-white p-4 dark:border-[#243B61] dark:bg-[#0A162B] ${CARD_LEFT[tone]}`}
                    >
                      <div className="flex items-start justify-between gap-2 text-[11px]">
                        <div className="min-w-0 text-slate-500 dark:text-slate-400">
                          <span className="font-semibold text-slate-700 dark:text-slate-200">{item.source}</span>
                          <span className="mx-1">·</span>
                          <span className="font-mono-tabular font-bold text-pintu-ink dark:text-pintu-accent-dark">{item.idMtl}</span>
                        </div>
                        <span className={`inline-flex shrink-0 items-center gap-1.5 font-semibold ${TONE_TEXT[tone]}`}>
                          <span className={`h-2 w-2 rounded-full ${TONE_DOT[tone]}`} />
                          {item.progress}
                        </span>
                      </div>
                      <button type="button" onClick={() => setDetailItem(item)} className="mt-2 block w-full text-left">
                        <h4 className="text-sm font-bold leading-snug text-slate-900 dark:text-white">
                          {item.perihalMtl}
                        </h4>
                        {scopedToUnit && item.unitRelation && (
                          <p className="mt-0.5 text-[11px] font-medium text-pintu-ink dark:text-pintu-accent-dark">
                            {relationLabel(item.unitRelation)}
                          </p>
                        )}
                      </button>
                      {item.pct !== null && (
                        <div className="mt-2.5 flex items-center gap-2">
                          <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-slate-200 dark:bg-[#1E3557]">
                            <div className={`h-full rounded-full ${TONE_DOT[tone]}`} style={{ width: `${item.pct}%` }} />
                          </div>
                          <span className="font-mono-tabular text-[11px] text-slate-600 dark:text-slate-300">{item.pct}%</span>
                        </div>
                      )}
                      <div className="mt-3 flex items-center justify-between gap-2 border-t border-[#E5EAF1] pt-2.5 text-[11px] dark:border-[#1E3557]">
                        <span className="truncate font-medium text-slate-700 dark:text-slate-200">
                          {item.uicUtama || '-'}
                        </span>
                        <span className={dl ? `font-semibold ${dl.cls}` : 'text-slate-500'}>
                          {item.batasWaktu ? formatTanggalIndo(item.batasWaktu) : '-'}
                          {dl ? ` · ${dl.text}` : ''}
                        </span>
                      </div>
                      <div className="mt-3 flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => setDetailItem(item)}
                          className="inline-flex min-h-[42px] flex-1 items-center justify-center gap-1.5 rounded-lg border border-[#E5EAF1] bg-[#F8FAFC] text-xs font-semibold text-slate-700 dark:border-[#243B61] dark:bg-[#0F1F38] dark:text-slate-200"
                        >
                          <Eye className="h-3.5 w-3.5" />
                          Detail
                        </button>
                        {safeUrl && (
                          <a
                            href={safeUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex min-h-[42px] flex-1 items-center justify-center gap-1.5 rounded-lg border border-[#E5EAF1] bg-[#F8FAFC] text-xs font-semibold text-pintu-ink dark:border-[#243B61] dark:bg-[#0F1F38] dark:text-pintu-accent-dark"
                          >
                            <ExternalLink className="h-3.5 w-3.5" />
                            Dokumen
                          </a>
                        )}
                      </div>
                    </article>
                  );
                })}
              </div>

              <PaginationControls
                page={paged.safePage}
                totalPages={paged.totalPages}
                totalItems={listItems.length}
                onPageChange={setPage}
              />
            </div>
          )}
        </div>
      </div>

      {/* Modal Detail MTL (Read-Only Eksekutif) */}
      <ModalShell
        open={Boolean(detailItem)}
        onClose={() => setDetailItem(null)}
        title={detailItem ? `MTL ${detailItem.source} — ${detailItem.idMtl}` : 'Detail MTL'}
        subtitle={detailItem?.sumberMtl}
        maxWidthClass="max-w-2xl"
      >
        {detailItem && (() => {
          const tone = detailItem.cat === 'selesai' ? 'selesai' : detailItem.overdue ? 'overdue' : detailItem.cat;
          const dl = deadlineLabel(detailItem);
          const safeUrl = sanitizeMtlHttpUrl(detailItem.tautanDokumen);
          return (
            <div className="space-y-4 text-xs">
              <div className="grid grid-cols-1 gap-3 rounded-xl border border-[#E5EAF1] bg-[#F8FAFC] p-4 sm:grid-cols-2 dark:border-[#243B61] dark:bg-[#091830]">
                <div>
                  <span className="text-[11px] text-slate-500 dark:text-slate-400">Progress</span>
                  <div className={`mt-1 inline-flex items-center gap-1.5 text-sm font-bold ${TONE_TEXT[tone]}`}>
                    <span className={`h-2.5 w-2.5 rounded-full ${TONE_DOT[tone]}`} />
                    {detailItem.progress}
                  </div>
                </div>
                <div className="sm:border-l sm:border-[#E5EAF1] sm:pl-4 dark:sm:border-[#1E3557]">
                  <span className="text-[11px] text-slate-500 dark:text-slate-400">Batas Waktu</span>
                  <div className="mt-1 font-mono-tabular text-sm font-bold text-slate-900 dark:text-white">
                    {detailItem.batasWaktu ? formatTanggalIndo(detailItem.batasWaktu) : 'Tanpa tenggat'}
                  </div>
                  {dl && <p className={`mt-0.5 text-[11px] font-semibold ${dl.cls}`}>{dl.text}</p>}
                </div>
              </div>

              <div>
                <h4 className="text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">Perihal MTL</h4>
                <p className="mt-1 text-sm font-bold text-slate-900 dark:text-white">{detailItem.perihalMtl}</p>
              </div>
              <div className="rounded-xl border border-[#E5EAF1] p-3.5 dark:border-[#1E3557]">
                <h4 className="text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">{detailItem.detailLabel}</h4>
                <p className="mt-1 whitespace-pre-wrap leading-relaxed text-slate-700 dark:text-slate-200">{detailItem.detailText || '-'}</p>
              </div>
              <div className="rounded-xl border border-[#E5EAF1] p-3.5 dark:border-[#1E3557]">
                <h4 className="text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">Parameter Penyelesaian</h4>
                <p className="mt-1 whitespace-pre-wrap leading-relaxed text-slate-700 dark:text-slate-200">{detailItem.parameterPenyelesaian || '-'}</p>
              </div>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div className="rounded-xl border border-[#E5EAF1] p-3.5 dark:border-[#1E3557]">
                  <h4 className="text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">UIC Utama</h4>
                  <p className="mt-1 font-semibold text-slate-900 dark:text-white">{detailItem.uicUtama || '-'}</p>
                </div>
                <div className="rounded-xl border border-[#E5EAF1] p-3.5 dark:border-[#1E3557]">
                  <h4 className="text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">UIC Pendukung</h4>
                  <p className="mt-1 text-slate-700 dark:text-slate-200">{detailItem.uicPendukung || '-'}</p>
                </div>
              </div>
              <div className="rounded-xl border border-[#E5EAF1] p-3.5 dark:border-[#1E3557]">
                <h4 className="text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">Dokumen Pendukung</h4>
                <div className="mt-1.5">
                  {safeUrl ? (
                    <a
                      href={safeUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex min-h-[40px] items-center gap-2 rounded-lg border border-[#E5EAF1] bg-[#F8FAFC] px-3.5 py-2 text-xs font-semibold text-pintu-ink hover:border-pintu-primary dark:border-[#243B61] dark:bg-[#091830] dark:text-pintu-accent-dark"
                    >
                      <ExternalLink className="h-4 w-4 shrink-0" />
                      <span className="break-all">{safeUrl}</span>
                    </a>
                  ) : (
                    <span className="text-slate-400">Tidak ada tautan dokumen pendukung</span>
                  )}
                </div>
              </div>

              <div className="flex justify-end border-t border-[#E5EAF1] pt-3 dark:border-[#1E3557]">
                <button
                  type="button"
                  onClick={() => setDetailItem(null)}
                  className="min-h-[40px] rounded-lg border border-[#E5EAF1] px-5 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-[#243B61] dark:text-slate-200 dark:hover:bg-[#152A4A]"
                >
                  Tutup
                </button>
              </div>
            </div>
          );
        })()}
      </ModalShell>
    </section>
  );
};

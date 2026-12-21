import type { PintuDatabaseSnapshot, UserAccount } from '../types/pintu';
import { addDaysIso, formatRentangJamWib, formatTanggalIndo } from './formatters';
import { filterMtlRecordsForUser } from './mtlAccess';
import { resolveMtlProgressCategory } from './mtlDamsExcel';
import {
  formatNkoScore,
  getTriwulanOrder,
  NKO_MAX_SCORE,
  NKO_PERSPECTIVE_MAX,
  sortNkoRecords,
} from './nkoExcel';
import { canViewMtlDashboard, canViewNko } from './rbac';

export interface MorningBriefOptions {
  includeTomorrow: boolean;
  includeSdm: boolean;
  includePendingAndExpiry: boolean;
  includeMtlAndNko?: boolean;
  currentUser?: UserAccount | null;
  urgentExpiryCount?: number;
}

const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

function daysBetweenIso(fromIso: string, toIso: string): number | null {
  if (!ISO_DATE_RE.test(fromIso) || !ISO_DATE_RE.test(toIso)) return null;
  const [fy, fm, fd] = fromIso.split('-').map(Number);
  const [ty, tm, td] = toIso.split('-').map(Number);
  return Math.round((Date.UTC(ty, tm - 1, td) - Date.UTC(fy, fm - 1, fd)) / 86400000);
}

interface UrgentMtlRow {
  source: 'DAMS' | 'DKRO';
  idMtl: string;
  perihalMtl: string;
  uicUtama: string;
  batasWaktu: string;
  progress: string;
  daysLeft: number;
}

function collectUrgentMtlRows(
  snapshot: PintuDatabaseSnapshot,
  user: UserAccount | null | undefined,
  todayWib: string,
): { overdue: number; h3: number; h7: number; totalActive: number; topUrgent: UrgentMtlRow[] } {
  if (!user || !canViewMtlDashboard(user)) {
    return { overdue: 0, h3: 0, h7: 0, totalActive: 0, topUrgent: [] };
  }
  const units = snapshot.unitKerja || [];
  const dams = filterMtlRecordsForUser(snapshot.config.mtlDamsRecords || [], user, units);
  const dkro = filterMtlRecordsForUser(snapshot.config.mtlDkroRecords || [], user, units);

  const urgent: UrgentMtlRow[] = [];
  let overdue = 0;
  let h3 = 0;
  let h7 = 0;
  let totalActive = 0;

  const inspect = (
    source: 'DAMS' | 'DKRO',
    idMtl: string,
    perihalMtl: string,
    uicUtama: string,
    batasWaktu: string | undefined,
    progress: string,
  ) => {
    if (resolveMtlProgressCategory(progress) === 'selesai') return;
    totalActive += 1;
    if (!batasWaktu) return;
    const daysLeft = daysBetweenIso(todayWib, batasWaktu);
    if (daysLeft === null || daysLeft > 7) return;
    if (daysLeft < 0) overdue += 1;
    else if (daysLeft <= 3) h3 += 1;
    else h7 += 1;
    urgent.push({
      source,
      idMtl,
      perihalMtl,
      uicUtama: uicUtama || '—',
      batasWaktu,
      progress: progress || '0%',
      daysLeft,
    });
  };

  for (const r of dams) {
    inspect('DAMS', r.idMtl, r.perihalMtl, r.uicUtama, r.batasWaktu, r.progress);
  }
  for (const r of dkro) {
    inspect('DKRO', r.idMtl, r.perihalMtl, r.uicUtama, r.batasWaktu, r.progress);
  }

  urgent.sort((a, b) => a.daysLeft - b.daysLeft || a.idMtl.localeCompare(b.idMtl, 'id'));
  return { overdue, h3, h7, totalActive, topUrgent: urgent.slice(0, 5) };
}

function formatMtlDaysTag(daysLeft: number): string {
  if (daysLeft < 0) return `Lewat ${Math.abs(daysLeft)} hari`;
  if (daysLeft === 0) return 'Batas hari ini';
  return `H-${daysLeft}`;
}

export function buildMtlWhatsAppReminderText(params: {
  items: Array<{
    source: 'DAMS' | 'DKRO';
    idMtl: string;
    perihalMtl: string;
    uicUtama: string;
    batasWaktu?: string;
    progress: string;
    daysLeft: number | null;
    cat: string;
  }>;
  todayWib: string;
  scopeLabel: string;
  appName?: string;
}): string {
  const activeUrgent = params.items
    .filter((it) => it.cat !== 'selesai' && it.daysLeft !== null && it.daysLeft <= 7)
    .sort((a, b) => (a.daysLeft ?? 999) - (b.daysLeft ?? 999));
  const overdueCount = activeUrgent.filter((it) => (it.daysLeft ?? 0) < 0).length;
  const h3Count = activeUrgent.filter((it) => {
    const d = it.daysLeft ?? 99;
    return d >= 0 && d <= 3;
  }).length;
  const h7Count = activeUrgent.filter((it) => {
    const d = it.daysLeft ?? 99;
    return d > 3 && d <= 7;
  }).length;

  const lines: string[] = [
    `*PENGINGAT TENGGAT MTL DAMS & DKRO*`,
    `Tanggal: ${formatTanggalIndo(params.todayWib, true)}`,
    `Cakupan: ${params.scopeLabel}`,
    '',
  ];

  if (activeUrgent.length === 0) {
    lines.push('Saat ini tidak ada MTL DAMS/DKRO aktif yang lewat batas atau jatuh tempo dalam 7 hari ke depan.');
  } else {
    lines.push(
      `Ringkasan Atensi: *${activeUrgent.length} MTL* (${overdueCount} lewat batas · ${h3Count} batas hari ini/H-3 · ${h7Count} H-4 s.d. H-7)`,
    );
    lines.push('');
    activeUrgent.slice(0, 10).forEach((it, idx) => {
      const tag = it.daysLeft !== null ? formatMtlDaysTag(it.daysLeft) : '';
      lines.push(
        `${idx + 1}. [${it.source}] *${it.idMtl}* — ${it.perihalMtl} (${tag})`,
      );
      lines.push(
        `   UIC: ${it.uicUtama || '—'} | Batas: ${it.batasWaktu ? formatTanggalIndo(it.batasWaktu) : '—'} | Progres: ${it.progress || '0%'}`,
      );
    });
    if (activeUrgent.length > 10) {
      lines.push(`...dan ${activeUrgent.length - 10} MTL prioritas lainnya di Portal ${params.appName || 'PINTU'}.`);
    }
  }

  lines.push('');
  lines.push(`_Mohon tindak lanjut dan pembaruan melalui Pelaksana SDM & Kinerja · Portal ${params.appName || 'PINTU'}_`);
  return lines.join('\n');
}

export function buildMorningBriefText(
  snapshot: PintuDatabaseSnapshot,
  todayWib: string,
  options: MorningBriefOptions,
): string {
  const tomorrowWib = addDaysIso(todayWib, 1);
  const instansi = snapshot.config.namaInstansi || 'Kantor Wilayah DJPb Provinsi Lampung';
  const appName = snapshot.config.namaAplikasi || 'PINTU';
  let nextSectionNum = 1;

  const todayAgendas = snapshot.agenda
    .filter((a) => a.tanggal === todayWib && a.status !== 'Dibatalkan')
    .sort((a, b) => (a.jamMulai || '').localeCompare(b.jamMulai || ''));

  const tomorrowAgendas = snapshot.agenda
    .filter((a) => a.tanggal === tomorrowWib && a.status !== 'Dibatalkan')
    .sort((a, b) => (a.jamMulai || '').localeCompare(b.jamMulai || ''));

  const lines: string[] = [
    `*MORNING BRIEF HARIAN — ${instansi.toUpperCase()}*`,
    `Tanggal: ${formatTanggalIndo(todayWib, true)}`,
    '',
    `*${nextSectionNum}. AGENDA HARI INI (${todayAgendas.length} Kegiatan)*`,
  ];

  if (todayAgendas.length === 0) {
    lines.push('- Tidak ada agenda terjadwal hari ini.');
  } else {
    todayAgendas.forEach((ag, idx) => {
      const jam = formatRentangJamWib(ag.jamMulai, ag.jamSelesai);
      const priorityTag = ag.prioritas === 'Tinggi' ? ' [Prioritas Tinggi]' : '';
      lines.push(`${idx + 1}. *${ag.judul}*${priorityTag}`);
      lines.push(`   Waktu: ${jam} | Pimpinan: ${ag.namaPimpinan}`);
      lines.push(`   Lokasi: ${ag.lokasi}${ag.isVirtual ? ' (Daring)' : ''}`);
      if (ag.delegasiNama) {
        lines.push(`   Disposisi Hadir: ${ag.delegasiNama}`);
      }
    });
  }

  if (options.includeTomorrow) {
    nextSectionNum += 1;
    lines.push('');
    lines.push(`*${nextSectionNum}. AGENDA BESOK / H+1 (${formatTanggalIndo(tomorrowWib)}) — ${tomorrowAgendas.length} Kegiatan*`);
    if (tomorrowAgendas.length === 0) {
      lines.push('- Belum ada agenda terjadwal untuk esok hari.');
    } else {
      tomorrowAgendas.forEach((ag, idx) => {
        const jam = formatRentangJamWib(ag.jamMulai, ag.jamSelesai);
        lines.push(`${idx + 1}. ${ag.judul} (${jam}) · ${ag.namaPimpinan} · ${ag.lokasi}`);
      });
    }
  }

  if (options.includeSdm) {
    nextSectionNum += 1;
    const todayPlh = snapshot.penunjukanPlh.filter(
      (p) => p.tanggalMulai <= todayWib && p.tanggalSelesai >= todayWib,
    );
    const todayAbsences = snapshot.ketidakhadiran.filter(
      (k) => k.tanggalMulai <= todayWib && k.tanggalSelesai >= todayWib,
    );

    lines.push('');
    lines.push(`*${nextSectionNum}. STATUS SDM & PLH/PLT HARI INI*`);
    if (todayPlh.length === 0) {
      lines.push('- Pejabat Plh/Plt Aktif: Nihil.');
    } else {
      todayPlh.forEach((plh) => {
        lines.push(
          `- ${plh.jenis} ${plh.jabatanDefinitif}: ${plh.namaPejabatPlh} (s.d. ${formatTanggalIndo(plh.tanggalSelesai)})`,
        );
      });
    }
    if (todayAbsences.length === 0) {
      lines.push('- Cuti / Izin / Diklat / Dinas Luar: Seluruh pegawai hadir bertugas.');
    } else {
      const grouped = todayAbsences.slice(0, 6).map(
        (abs) => `${abs.namaPegawai} (${abs.jenis} · ${abs.lokasiTujuan})`,
      );
      const extra = todayAbsences.length > 6 ? ` (+${todayAbsences.length - 6} lainnya)` : '';
      lines.push(`- Tidak hadir di kantor (${todayAbsences.length} orang): ${grouped.join('; ')}${extra}`);
    }
  }

  if (options.includePendingAndExpiry) {
    nextSectionNum += 1;
    const pendingLoans = snapshot.peminjaman.filter((p) => p.status === 'Menunggu').length;
    const pendingAtk = snapshot.permintaanAtk.filter((a) => a.status === 'Menunggu').length;
    const pendingRumdin = snapshot.hunianRumdin.filter((h) => h.status === 'Menunggu').length;
    const totalPending = pendingLoans + pendingAtk + pendingRumdin;
    const expiryCount = options.urgentExpiryCount || 0;

    lines.push('');
    lines.push(`*${nextSectionNum}. TINDAK LANJUT & PENGINGAT*`);
    if (totalPending === 0 && expiryCount === 0) {
      lines.push('- Seluruh persetujuan layanan dan pengingat dokumen dalam kondisi aman.');
    } else {
      if (totalPending > 0) {
        const parts: string[] = [];
        if (pendingLoans > 0) parts.push(`${pendingLoans} peminjaman aset`);
        if (pendingAtk > 0) parts.push(`${pendingAtk} permintaan ATK`);
        if (pendingRumdin > 0) parts.push(`${pendingRumdin} permohonan rumah dinas`);
        lines.push(`- Menunggu persetujuan: ${parts.join(', ')}.`);
      }
      if (expiryCount > 0) {
        lines.push(`- Pengingat masa berlaku aset/dokumen: ${expiryCount} item memerlukan perhatian.`);
      }
    }
  }

  if (options.includeMtlAndNko && options.currentUser) {
    const showMtl = canViewMtlDashboard(options.currentUser);
    const showNko = canViewNko(options.currentUser);

    if (showMtl) {
      const mtlSummary = collectUrgentMtlRows(snapshot, options.currentUser, todayWib);
      nextSectionNum += 1;
      lines.push('');
      lines.push(`*${nextSectionNum}. MONITORING MTL DAMS & DKRO*`);
      if (mtlSummary.topUrgent.length === 0) {
        lines.push(
          mtlSummary.totalActive > 0
            ? `- ${mtlSummary.totalActive} MTL aktif, tidak ada yang lewat batas maupun jatuh tempo ≤7 hari.`
            : '- Tidak ada MTL DAMS/DKRO aktif yang memerlukan atensi segera.',
        );
      } else {
        lines.push(
          `- Perlu perhatian: ${mtlSummary.overdue} lewat batas · ${mtlSummary.h3} hari ini/H-3 · ${mtlSummary.h7} H-4 s.d. H-7.`,
        );
        mtlSummary.topUrgent.forEach((it) => {
          lines.push(
            `  • [${it.source}] ${it.idMtl}: ${it.perihalMtl} (${formatMtlDaysTag(it.daysLeft)} · UIC: ${it.uicUtama} · ${it.progress})`,
          );
        });
      }
    }

    if (showNko) {
      const sortedNko = sortNkoRecords(snapshot.config.nkoRecords || []);
      const latestKanwil = sortedNko.find((r) => r.jenisUnit === 'Kanwil') || null;
      if (latestKanwil) {
        nextSectionNum += 1;
        lines.push('');
        lines.push(`*${nextSectionNum}. SOROTAN KINERJA NKO (${latestKanwil.triwulan} ${latestKanwil.tahun})*`);
        const curOrder = getTriwulanOrder(latestKanwil.triwulan);
        const prevKanwil =
          sortedNko.find(
            (r) =>
              r.jenisUnit === 'Kanwil' &&
              (r.tahun < latestKanwil.tahun ||
                (r.tahun === latestKanwil.tahun && getTriwulanOrder(r.triwulan) < curOrder)),
          ) || null;
        const deltaText = prevKanwil
          ? (() => {
              const d = Math.round((latestKanwil.skorNko - prevKanwil.skorNko) * 100) / 100;
              return ` (${d > 0 ? '+' : ''}${formatNkoScore(d)} vs ${prevKanwil.triwulan})`;
            })()
          : '';
        lines.push(
          `- NKO ${latestKanwil.namaUnit}: *${formatNkoScore(latestKanwil.skorNko)}/${NKO_MAX_SCORE}* (target ${formatNkoScore(latestKanwil.target)})${deltaText}.`,
        );

        const perspMeta: Array<{
          key: 'stakeholder' | 'customer' | 'internalProcess' | 'learningGrowth';
          label: string;
          max: number;
        }> = [
          { key: 'stakeholder', label: 'Stakeholder', max: NKO_PERSPECTIVE_MAX.stakeholder },
          { key: 'customer', label: 'Customer', max: NKO_PERSPECTIVE_MAX.customer },
          { key: 'internalProcess', label: 'Internal Process', max: NKO_PERSPECTIVE_MAX.internalProcess },
          { key: 'learningGrowth', label: 'Learning and Growth', max: NKO_PERSPECTIVE_MAX.learningGrowth },
        ];
        const perspList = perspMeta
          .map((p) => {
            const val = latestKanwil.perspektif[p.key];
            if (val === null || !Number.isFinite(val)) return null;
            return { ...p, val, pct: (val / p.max) * 100 };
          })
          .filter((x): x is NonNullable<typeof x> => x !== null)
          .sort((a, b) => a.pct - b.pct);

        if (perspList.length > 0) {
          const w = perspList[0];
          lines.push(
            `- Fokus perspektif: ${w.label} ${formatNkoScore(w.val)}/${w.max} (${w.pct.toFixed(1).replace('.', ',')}%).`,
          );
        }

        const kppnSame = sortedNko.filter(
          (r) =>
            r.jenisUnit === 'KPPN' &&
            r.tahun === latestKanwil.tahun &&
            getTriwulanOrder(r.triwulan) === curOrder,
        );
        if (kppnSame.length > 0) {
          const met = kppnSame.filter((r) => r.skorNko >= r.target).length;
          lines.push(`- KPPN mencapai target: ${met} dari ${kppnSame.length} unit.`);
        }
      }
    }
  }

  lines.push('');
  lines.push(`_Disusun melalui Portal ${appName}_`);
  return lines.join('\n');
}

export async function copyTextToClipboard(text: string): Promise<boolean> {
  if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      // Fall through to execCommand fallback
    }
  }
  if (typeof document === 'undefined') return false;
  const textarea = document.createElement('textarea');
  textarea.value = text;
  textarea.setAttribute('readonly', '');
  textarea.style.position = 'fixed';
  textarea.style.opacity = '0';
  document.body.appendChild(textarea);
  textarea.select();
  let ok = false;
  try {
    ok = document.execCommand('copy');
  } catch {
    ok = false;
  }
  document.body.removeChild(textarea);
  return ok;
}

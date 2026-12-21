import type { MenuId, PintuDatabaseSnapshot, UserAccount } from '../types/pintu';
import { addDaysIso, formatTanggalIndo } from './formatters';
import { filterMtlRecordsForUser, resolveMtlUnitRelation } from './mtlAccess';
import type { MtlUnitRelation } from './mtlAccess';
import { extractMtlProgressPercent, resolveMtlProgressCategory } from './mtlDamsExcel';
import type { MtlProgressCategory } from './mtlDamsExcel';
import { canAccessMenu, hasRole, isSekelikGuest } from './rbac';

export type ExpiryCategory =
  | 'SIP Laptop'
  | 'Rumah Dinas'
  | 'Kendaraan'
  | 'Plh/Plt';

export type ExpiryDocumentType =
  | 'SIP Laptop'
  | 'SIP Rumah Dinas'
  | 'Pajak / KIR Kendaraan'
  | 'Servis Kendaraan'
  | 'Surat Plh/Plt';

export type ExpiryUrgency = 'lewat' | 'segera' | 'mendekati';

export interface ExpiryAlertItem {
  id: string;
  category: ExpiryCategory;
  documentType: ExpiryDocumentType;
  title: string;
  subtitle: string;
  deadlineLabel: string;
  statusText: string;
  urgency: ExpiryUrgency;
  sortWeight: number;
  targetMenu: MenuId;
}

export type MtlRadarSource = 'DAMS' | 'DKRO';

export interface MtlRadarItem {
  id: string;
  source: MtlRadarSource;
  idMtl: string;
  sumberMtl: string;
  perihalMtl: string;
  uicUtama: string;
  uicPendukung: string;
  unitRelation: MtlUnitRelation;
  batasWaktu: string;
  deadlineLabel: string;
  daysLeft: number;
  urgency: ExpiryUrgency;
  statusText: string;
  progress: string;
  progressPercent: number | null;
  progressCategory: MtlProgressCategory;
  targetMenu: MenuId;
}

export interface MtlRadarUnitStat {
  uic: string;
  count: number;
  overdueCount: number;
}

export interface MtlRadarSummary {
  scopeLabel: string;
  isUnitScoped: boolean;
  totalRecords: number;
  completedCount: number;
  inProgressCount: number;
  notStartedCount: number;
  activeCount: number;
  completionRate: number;
  avgActiveProgress: number;
  noDeadlineActiveCount: number;
  damsTotal: number;
  dkroTotal: number;
  damsActive: number;
  dkroActive: number;
  damsUrgent: number;
  dkroUrgent: number;
  overdueCount: number;
  segeraCount: number;
  mendekatiCount: number;
  urgentCount: number;
  urgentItems: MtlRadarItem[];
  topUnits: MtlRadarUnitStat[];
  nextUpcoming: {
    id: string;
    source: MtlRadarSource;
    idMtl: string;
    perihalMtl: string;
    uicUtama: string;
    batasWaktu: string;
    deadlineLabel: string;
    daysLeft: number;
    progress: string;
    progressPercent: number | null;
    targetMenu: MenuId;
  } | null;
  defaultTargetMenu: MenuId;
}

const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

/**
 * Menentukan siapa yang berhak melihat card "Radar Pengingat MTL".
 * Selaras dengan cakupan data di server/engine.ts & filterMtlRecordsForUser:
 * Admin, Pelaksana SDM dan Kinerja, Pimpinan Tingkat 1 (semua data),
 * serta Pimpinan Tingkat 2 (khusus unit kerjanya sebagai UIC Utama/Pendukung).
 */
export function canAccessMtlRadar(user: UserAccount | null): boolean {
  if (isSekelikGuest(user)) return false;
  return hasRole(
    user,
    'Admin',
    'Pelaksana SDM dan Kinerja',
    'Pimpinan Tingkat 1',
    'Pimpinan Tingkat 2',
  );
}

/**
 * Helper pengingat masa berlaku aset/dokumen internal untuk Morning Brief.
 * Tidak lagi mencampurkan NKO maupun MTL agar tidak tumpang tindih dengan
 * card "Radar Pengingat MTL" dan bagian NKO tersendiri di Morning Brief.
 */
export function canAccessExpiryRadar(user: UserAccount | null): boolean {
  if (isSekelikGuest(user)) return false;
  return hasRole(user, 'Admin', 'Pelaksana TURT');
}

export function getAllowedExpiryCategories(user: UserAccount | null): ExpiryCategory[] {
  if (!canAccessExpiryRadar(user)) return [];
  return ['SIP Laptop', 'Rumah Dinas', 'Kendaraan', 'Plh/Plt'];
}

export function diffDaysIso(fromIso: string, toIso: string): number | null {
  const from = String(fromIso || '').trim();
  const to = String(toIso || '').trim();
  if (!ISO_DATE_RE.test(from) || !ISO_DATE_RE.test(to)) return null;
  const [fy, fm, fd] = from.split('-').map(Number);
  const [ty, tm, td] = to.split('-').map(Number);
  const fromMs = Date.UTC(fy, fm - 1, fd);
  const toMs = Date.UTC(ty, tm - 1, td);
  if (Number.isNaN(fromMs) || Number.isNaN(toMs)) return null;
  return Math.round((toMs - fromMs) / 86400000);
}

function formatDayCountdown(daysLeft: number): { urgency: ExpiryUrgency; statusText: string } {
  if (daysLeft < 0) {
    return { urgency: 'lewat', statusText: `Lewat ${Math.abs(daysLeft)} hari` };
  }
  if (daysLeft === 0) {
    return { urgency: 'segera', statusText: 'Berakhir hari ini' };
  }
  if (daysLeft <= 7) {
    return { urgency: 'segera', statusText: `${daysLeft} hari lagi` };
  }
  return { urgency: 'mendekati', statusText: `${daysLeft} hari lagi` };
}

function formatMtlCountdown(daysLeft: number): { urgency: ExpiryUrgency; statusText: string } {
  if (daysLeft < 0) {
    return { urgency: 'lewat', statusText: `Lewat ${Math.abs(daysLeft)} hari` };
  }
  if (daysLeft === 0) {
    return { urgency: 'segera', statusText: 'Batas hari ini' };
  }
  if (daysLeft <= 3) {
    return { urgency: 'segera', statusText: `H-${daysLeft}` };
  }
  return { urgency: 'mendekati', statusText: `H-${daysLeft}` };
}

function resolveMtlTargetMenu(user: UserAccount | null, source: MtlRadarSource): MenuId {
  const managerMenu: MenuId = source === 'DAMS' ? 'kinerja-mtl-dams' : 'kinerja-mtl-dkro';
  if (canAccessMenu(user, managerMenu)) return managerMenu;
  if (canAccessMenu(user, 'ruang-pimpinan')) return 'ruang-pimpinan';
  return 'dashboard';
}

function resolveShortUnitLabel(unitName: string, unitCode?: string): string {
  const paren = unitName.match(/\(([^)]+)\)/);
  if (paren && paren[1]) return paren[1].trim();
  if (unitCode && unitCode.trim()) return unitCode.trim();
  return unitName.trim();
}

export function computeMtlRadarSummary(
  snapshot: PintuDatabaseSnapshot,
  currentUser: UserAccount | null,
  todayWib: string,
): MtlRadarSummary {
  const empty: MtlRadarSummary = {
    scopeLabel: 'DAMS & DKRO',
    isUnitScoped: false,
    totalRecords: 0,
    completedCount: 0,
    inProgressCount: 0,
    notStartedCount: 0,
    activeCount: 0,
    completionRate: 0,
    avgActiveProgress: 0,
    noDeadlineActiveCount: 0,
    damsTotal: 0,
    dkroTotal: 0,
    damsActive: 0,
    dkroActive: 0,
    damsUrgent: 0,
    dkroUrgent: 0,
    overdueCount: 0,
    segeraCount: 0,
    mendekatiCount: 0,
    urgentCount: 0,
    urgentItems: [],
    topUnits: [],
    nextUpcoming: null,
    defaultTargetMenu: 'dashboard',
  };

  if (!canAccessMtlRadar(currentUser)) return empty;

  const unitKerja = snapshot.unitKerja || [];
  const myUnit = unitKerja.find((u) => u.unitId === currentUser?.unitId) || null;
  const isUnitScoped =
    hasRole(currentUser, 'Pimpinan Tingkat 2') &&
    !hasRole(currentUser, 'Admin', 'Pelaksana SDM dan Kinerja', 'Pimpinan Tingkat 1');

  const scopeLabel =
    isUnitScoped && myUnit
      ? `Unit ${resolveShortUnitLabel(myUnit.namaUnit, myUnit.kodeUnit)}`
      : 'DAMS & DKRO';

  const damsList = filterMtlRecordsForUser(
    snapshot.config.mtlDamsRecords || [],
    currentUser,
    unitKerja,
  );
  const dkroList = filterMtlRecordsForUser(
    snapshot.config.mtlDkroRecords || [],
    currentUser,
    unitKerja,
  );

  const damsTarget = resolveMtlTargetMenu(currentUser, 'DAMS');
  const dkroTarget = resolveMtlTargetMenu(currentUser, 'DKRO');
  const defaultTargetMenu: MenuId = canAccessMenu(currentUser, 'ruang-pimpinan')
    ? 'ruang-pimpinan'
    : damsTarget !== 'dashboard'
      ? damsTarget
      : dkroTarget;

  let completedCount = 0;
  let inProgressCount = 0;
  let notStartedCount = 0;
  let activeProgressSum = 0;
  let activeProgressCount = 0;
  let noDeadlineActiveCount = 0;
  let damsActive = 0;
  let dkroActive = 0;
  let damsUrgent = 0;
  let dkroUrgent = 0;
  let overdueCount = 0;
  let segeraCount = 0;
  let mendekatiCount = 0;

  const urgentItems: MtlRadarItem[] = [];
  const unitMap = new Map<string, MtlRadarUnitStat>();
  let nextUpcoming: MtlRadarSummary['nextUpcoming'] = null;

  const inspect = (
    source: MtlRadarSource,
    r: {
      id: string;
      idMtl: string;
      sumberMtl: string;
      perihalMtl: string;
      uicUtama: string;
      uicPendukung?: string;
      batasWaktu?: string;
      progress: string;
    },
    targetMenu: MenuId,
  ) => {
    const progressCategory = resolveMtlProgressCategory(r.progress);
    const progressPercent = extractMtlProgressPercent(r.progress);
    const isCompleted = progressCategory === 'selesai';

    if (isCompleted) {
      completedCount += 1;
      return;
    }

    if (source === 'DAMS') damsActive += 1;
    else dkroActive += 1;

    if (progressCategory === 'proses') inProgressCount += 1;
    else notStartedCount += 1;

    if (progressPercent !== null && Number.isFinite(progressPercent)) {
      activeProgressSum += progressPercent;
      activeProgressCount += 1;
    }

    const batasWaktu = String(r.batasWaktu || '').trim();
    if (!batasWaktu || !ISO_DATE_RE.test(batasWaktu)) {
      noDeadlineActiveCount += 1;
      return;
    }

    const daysLeft = diffDaysIso(todayWib, batasWaktu);
    if (daysLeft === null) {
      noDeadlineActiveCount += 1;
      return;
    }

    if (daysLeft > 7) {
      if (!nextUpcoming || daysLeft < nextUpcoming.daysLeft) {
        nextUpcoming = {
          id: `mtl-${source.toLowerCase()}-${r.id}`,
          source,
          idMtl: r.idMtl,
          perihalMtl: r.perihalMtl,
          uicUtama: r.uicUtama || '—',
          batasWaktu,
          deadlineLabel: formatTanggalIndo(batasWaktu),
          daysLeft,
          progress: r.progress || (progressPercent !== null ? `${progressPercent}%` : '0%'),
          progressPercent,
          targetMenu,
        };
      }
      return;
    }

    const { urgency, statusText } = formatMtlCountdown(daysLeft);
    if (urgency === 'lewat') overdueCount += 1;
    else if (urgency === 'segera') segeraCount += 1;
    else mendekatiCount += 1;

    if (source === 'DAMS') damsUrgent += 1;
    else dkroUrgent += 1;

    const uicKey = String(r.uicUtama || '').trim() || 'Belum ditentukan';
    const existingUnit = unitMap.get(uicKey);
    if (existingUnit) {
      existingUnit.count += 1;
      if (urgency === 'lewat') existingUnit.overdueCount += 1;
    } else {
      unitMap.set(uicKey, {
        uic: uicKey,
        count: 1,
        overdueCount: urgency === 'lewat' ? 1 : 0,
      });
    }

    const unitRelation = isUnitScoped ? resolveMtlUnitRelation(r, myUnit) : null;

    urgentItems.push({
      id: `mtl-${source.toLowerCase()}-${r.id}`,
      source,
      idMtl: r.idMtl,
      sumberMtl: r.sumberMtl || '',
      perihalMtl: r.perihalMtl,
      uicUtama: r.uicUtama || '—',
      uicPendukung: r.uicPendukung || '',
      unitRelation,
      batasWaktu,
      deadlineLabel: formatTanggalIndo(batasWaktu),
      daysLeft,
      urgency,
      statusText,
      progress: r.progress || (progressPercent !== null ? `${progressPercent}%` : '0%'),
      progressPercent,
      progressCategory,
      targetMenu,
    });
  };

  for (const r of damsList) inspect('DAMS', r, damsTarget);
  for (const r of dkroList) inspect('DKRO', r, dkroTarget);

  const urgencyOrder: Record<ExpiryUrgency, number> = {
    lewat: 0,
    segera: 1,
    mendekati: 2,
  };

  urgentItems.sort((a, b) => {
    const urgDiff = urgencyOrder[a.urgency] - urgencyOrder[b.urgency];
    if (urgDiff !== 0) return urgDiff;
    if (a.daysLeft !== b.daysLeft) return a.daysLeft - b.daysLeft;
    const pa = a.progressPercent ?? 0;
    const pb = b.progressPercent ?? 0;
    if (pa !== pb) return pa - pb;
    return a.idMtl.localeCompare(b.idMtl, 'id');
  });

  const topUnits = Array.from(unitMap.values())
    .sort((a, b) => b.overdueCount - a.overdueCount || b.count - a.count || a.uic.localeCompare(b.uic, 'id'))
    .slice(0, 3);

  const totalRecords = damsList.length + dkroList.length;
  const activeCount = totalRecords - completedCount;
  const completionRate = totalRecords > 0 ? Math.round((completedCount / totalRecords) * 100) : 0;
  const avgActiveProgress =
    activeProgressCount > 0 ? Math.round(activeProgressSum / activeProgressCount) : 0;

  return {
    scopeLabel,
    isUnitScoped,
    totalRecords,
    completedCount,
    inProgressCount,
    notStartedCount,
    activeCount,
    completionRate,
    avgActiveProgress,
    noDeadlineActiveCount,
    damsTotal: damsList.length,
    dkroTotal: dkroList.length,
    damsActive,
    dkroActive,
    damsUrgent,
    dkroUrgent,
    overdueCount,
    segeraCount,
    mendekatiCount,
    urgentCount: urgentItems.length,
    urgentItems,
    topUnits,
    nextUpcoming,
    defaultTargetMenu,
  };
}

/**
 * Menghitung pengingat masa berlaku aset & dokumen internal (SIP Laptop,
 * Rumah Dinas, Kendaraan, Plh/Plt) khusus untuk ringkasan Morning Brief.
 */
export function computeExpiryAlerts(
  snapshot: PintuDatabaseSnapshot,
  currentUser: UserAccount | null,
  todayWib: string,
): ExpiryAlertItem[] {
  if (!canAccessExpiryRadar(currentUser)) {
    return [];
  }

  const alerts: ExpiryAlertItem[] = [];
  const plhTargetMenu: MenuId = canAccessMenu(currentUser, 'kehadiran-plh') ? 'kehadiran-plh' : 'dashboard';
  const loanTargetMenu: MenuId = canAccessMenu(currentUser, 'peminjaman') ? 'peminjaman' : 'dashboard';
  const rumdinTargetMenu: MenuId = canAccessMenu(currentUser, 'rumah-dinas') ? 'rumah-dinas' : 'dashboard';

  // 1. SIP Laptop (Aktif dengan tanggal berakhir <= 30 hari / lewat batas)
  for (const sip of snapshot.sipLaptop || []) {
    if (sip.status !== 'Aktif' || !sip.tanggalBerakhir) continue;

    const daysLeft = diffDaysIso(todayWib, sip.tanggalBerakhir);
    if (daysLeft === null || daysLeft > 30) continue;

    const { urgency, statusText } = formatDayCountdown(daysLeft);
    alerts.push({
      id: `sip-laptop-${sip.sipId}`,
      category: 'SIP Laptop',
      documentType: 'SIP Laptop',
      title: `${sip.namaLaptop}${sip.nomorSip ? ` · ${sip.nomorSip}` : ''}`,
      subtitle: `Pemegang: ${sip.namaPeminjam}`,
      deadlineLabel: `Batas ${formatTanggalIndo(sip.tanggalBerakhir)}`,
      statusText,
      urgency,
      sortWeight: daysLeft,
      targetMenu: loanTargetMenu,
    });
  }

  // 2. SIP / Penempatan Rumah Dinas (Aktif dengan batas <= 45 hari / lewat batas)
  for (const h of snapshot.hunianRumdin || []) {
    if (h.status !== 'Aktif') continue;

    const expiryDate = String(h.sipBerlakuSampai || h.tanggalKeluar || '').trim();
    const daysLeft = diffDaysIso(todayWib, expiryDate);
    if (daysLeft === null || daysLeft > 45) continue;

    const { urgency, statusText } = formatDayCountdown(daysLeft);
    alerts.push({
      id: `rumdin-${h.hunianId}`,
      category: 'Rumah Dinas',
      documentType: 'SIP Rumah Dinas',
      title: `${h.namaRumah}${h.nomorSip ? ` · ${h.nomorSip}` : ''}`,
      subtitle: `Penghuni: ${h.namaPenghuni}`,
      deadlineLabel: `Berlaku s.d. ${formatTanggalIndo(expiryDate)}`,
      statusText,
      urgency,
      sortWeight: daysLeft,
      targetMenu: rumdinTargetMenu,
    });
  }

  // 3. Penunjukan Plh / Plt yang aktif dan berakhir dalam <= 3 hari
  for (const plh of snapshot.penunjukanPlh || []) {
    if (!plh.tanggalMulai || !plh.tanggalSelesai) continue;
    if (plh.tanggalMulai > todayWib) continue;
    const daysLeft = diffDaysIso(todayWib, plh.tanggalSelesai);
    if (daysLeft === null || daysLeft < 0 || daysLeft > 3) continue;

    const { urgency, statusText } = formatDayCountdown(daysLeft);
    alerts.push({
      id: `plh-${plh.plhId}`,
      category: 'Plh/Plt',
      documentType: 'Surat Plh/Plt',
      title: `${plh.jenis} ${plh.jabatanDefinitif}`,
      subtitle: `${plh.namaPejabatPlh} (menggantikan ${plh.namaPejabatDefinitif})`,
      deadlineLabel: `Selesai ${formatTanggalIndo(plh.tanggalSelesai)}`,
      statusText,
      urgency,
      sortWeight: daysLeft,
      targetMenu: plhTargetMenu,
    });
  }

  // 4. Kendaraan Dinas: Pajak / KIR Tahunan & Target Servis Odometer
  const logs = snapshot.pemeliharaanKendaraan || [];
  for (const veh of snapshot.kendaraan || []) {
    const vehLogs = logs
      .filter((m) => m.kendaraanId === veh.kendaraanId)
      .sort((a, b) => `${b.tanggal}${b.createdAt}`.localeCompare(`${a.tanggal}${a.createdAt}`));
    if (vehLogs.length === 0) continue;

    const latestNextService = vehLogs.find((m) => Number(m.servisBerikutnyaKm) > 0);
    if (latestNextService && Number(latestNextService.servisBerikutnyaKm) > 0) {
      const targetKm = Number(latestNextService.servisBerikutnyaKm);
      const maxLogKm = Math.max(0, ...vehLogs.map((m) => Number(m.odometerKm) || 0));
      const maxLoanKm = Math.max(
        0,
        ...(snapshot.peminjaman || [])
          .filter((p) => p.jenisAset === 'Kendaraan' && p.asetId === veh.kendaraanId)
          .map((p) => Number(p.kmAkhir) || 0),
      );
      const currentKm = Math.max(maxLogKm, maxLoanKm);
      if (currentKm > 0) {
        const remainingKm = targetKm - currentKm;
        if (remainingKm <= 1000) {
          const urgency: ExpiryUrgency =
            remainingKm <= 0 ? 'lewat' : remainingKm <= 300 ? 'segera' : 'mendekati';
          const statusText =
            remainingKm <= 0
              ? `Lewat ${Math.abs(remainingKm).toLocaleString('id-ID')} km`
              : `Sisa ${remainingKm.toLocaleString('id-ID')} km`;
          alerts.push({
            id: `veh-servis-${veh.kendaraanId}`,
            category: 'Kendaraan',
            documentType: 'Servis Kendaraan',
            title: `${veh.merkJenis} (${veh.nopol})`,
            subtitle: `Servis berkala · Odometer ${currentKm.toLocaleString('id-ID')} km`,
            deadlineLabel: `Target ${targetKm.toLocaleString('id-ID')} km`,
            statusText,
            urgency,
            sortWeight: remainingKm <= 0 ? -5 : remainingKm <= 300 ? 2 : 12,
            targetMenu: loanTargetMenu,
          });
        }
      }
    }

    const latestTax = vehLogs.find((m) => m.jenisKegiatan === 'Pajak / KIR' && ISO_DATE_RE.test(m.tanggal));
    if (latestTax) {
      const nextDue = addDaysIso(latestTax.tanggal, 365);
      const daysLeft = diffDaysIso(todayWib, nextDue);
      if (daysLeft !== null && daysLeft <= 30) {
        const { urgency, statusText } = formatDayCountdown(daysLeft);
        alerts.push({
          id: `veh-pajak-${veh.kendaraanId}`,
          category: 'Kendaraan',
          documentType: 'Pajak / KIR Kendaraan',
          title: `${veh.merkJenis} (${veh.nopol})`,
          subtitle: `Perpanjangan Pajak / KIR (terakhir ${formatTanggalIndo(latestTax.tanggal)})`,
          deadlineLabel: `Jatuh tempo ${formatTanggalIndo(nextDue)}`,
          statusText,
          urgency,
          sortWeight: daysLeft,
          targetMenu: loanTargetMenu,
        });
      }
    }
  }

  const urgencyOrder: Record<ExpiryUrgency, number> = {
    lewat: 0,
    segera: 1,
    mendekati: 2,
  };

  return alerts.sort((a, b) => {
    const urgDiff = urgencyOrder[a.urgency] - urgencyOrder[b.urgency];
    if (urgDiff !== 0) return urgDiff;
    return a.sortWeight - b.sortWeight;
  });
}

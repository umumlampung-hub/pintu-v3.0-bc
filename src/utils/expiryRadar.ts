import type { MenuId, PintuDatabaseSnapshot, UserAccount } from '../types/pintu';
import { addDaysIso, formatTanggalIndo } from './formatters';
import { filterMtlRecordsForUser, resolveMtlUnitRelation } from './mtlAccess';
import { resolveMtlProgressCategory } from './mtlDamsExcel';
import {
  formatNkoScore,
  getTriwulanOrder,
  NKO_MAX_SCORE,
  NKO_PERSPECTIVE_MAX,
  sortNkoRecords,
} from './nkoExcel';
import {
  canAccessMenu,
  canManageNko,
  canViewMtlDashboard,
  canViewNko,
  hasRole,
  isSekelikGuest,
} from './rbac';

export type ExpiryCategory =
  | 'SIP Laptop'
  | 'Rumah Dinas'
  | 'Kendaraan'
  | 'Plh/Plt'
  | 'MTL DAMS'
  | 'MTL DKRO'
  | 'Kinerja NKO';

export type ExpiryDocumentType =
  | 'SIP Laptop'
  | 'SIP Rumah Dinas'
  | 'Pajak / KIR Kendaraan'
  | 'Servis Kendaraan'
  | 'Surat Plh/Plt'
  | 'MTL DAMS'
  | 'MTL DKRO'
  | 'Sorotan NKO';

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

const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

export function canAccessExpiryRadar(user: UserAccount | null): boolean {
  if (isSekelikGuest(user)) return false;
  return (
    hasRole(user, 'Admin', 'Pelaksana TURT') ||
    canViewMtlDashboard(user) ||
    canViewNko(user)
  );
}

export function getAllowedExpiryCategories(user: UserAccount | null): ExpiryCategory[] {
  if (isSekelikGuest(user)) return [];
  const cats: ExpiryCategory[] = [];
  if (hasRole(user, 'Admin', 'Pelaksana TURT')) {
    cats.push('SIP Laptop', 'Rumah Dinas', 'Kendaraan', 'Plh/Plt');
  }
  if (canViewMtlDashboard(user)) {
    cats.push('MTL DAMS', 'MTL DKRO');
  }
  if (canViewNko(user)) {
    cats.push('Kinerja NKO');
  }
  return cats;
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
    return { urgency: 'segera', statusText: `H-${daysLeft} (${daysLeft} hari lagi)` };
  }
  return { urgency: 'mendekati', statusText: `H-${daysLeft} (${daysLeft} hari lagi)` };
}

function relationTag(rel: 'utama' | 'pendukung' | 'keduanya' | null): string {
  if (rel === 'keduanya') return ' · Peran: UIC Utama & Pendukung';
  if (rel === 'utama') return ' · Peran: UIC Utama';
  if (rel === 'pendukung') return ' · Peran: UIC Pendukung';
  return '';
}

export function computeExpiryAlerts(
  snapshot: PintuDatabaseSnapshot,
  currentUser: UserAccount | null,
  todayWib: string,
): ExpiryAlertItem[] {
  if (!canAccessExpiryRadar(currentUser)) {
    return [];
  }

  const alerts: ExpiryAlertItem[] = [];
  const canViewAssets = hasRole(currentUser, 'Admin', 'Pelaksana TURT');
  const canViewMtl = canViewMtlDashboard(currentUser);
  const canViewNkoAlerts = canViewNko(currentUser);

  if (canViewAssets) {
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

      // 4a. Target Servis Odometer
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

      // 4b. Siklus Pajak / KIR Tahunan (365 hari sejak pencatatan terakhir)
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
  }

  // 5. Pengingat Tenggat MTL DAMS & DKRO (khusus Pimpinan 1, Pimpinan 2 sesuai unit, & Pelaksana SDM dan Kinerja)
  if (canViewMtl) {
    const unitKerja = snapshot.unitKerja || [];
    const myUnit = unitKerja.find((u) => u.unitId === currentUser?.unitId) || null;
    const isScopedUnit =
      hasRole(currentUser, 'Pimpinan Tingkat 2') &&
      !hasRole(currentUser, 'Pimpinan Tingkat 1', 'Pelaksana SDM dan Kinerja', 'Admin');
    const mtlTargetMenu: MenuId = canAccessMenu(currentUser, 'ruang-pimpinan')
      ? 'ruang-pimpinan'
      : 'dashboard';

    const damsList = filterMtlRecordsForUser(
      snapshot.config.mtlDamsRecords || [],
      currentUser,
      unitKerja,
    );
    for (const r of damsList) {
      if (resolveMtlProgressCategory(r.progress) === 'selesai') continue;
      if (!r.batasWaktu) continue;
      const daysLeft = diffDaysIso(todayWib, r.batasWaktu);
      if (daysLeft === null || daysLeft > 7) continue;

      const { urgency, statusText } = formatMtlCountdown(daysLeft);
      const rel = isScopedUnit ? resolveMtlUnitRelation(r, myUnit) : null;
      alerts.push({
        id: `mtl-dams-${r.id}`,
        category: 'MTL DAMS',
        documentType: 'MTL DAMS',
        title: `${r.idMtl} — ${r.perihalMtl}`,
        subtitle: `UIC Utama: ${r.uicUtama || '—'} · Progres: ${r.progress || '0%'}${relationTag(rel)}`,
        deadlineLabel: `Batas ${formatTanggalIndo(r.batasWaktu)}`,
        statusText,
        urgency,
        sortWeight: daysLeft,
        targetMenu: mtlTargetMenu,
      });
    }

    const dkroList = filterMtlRecordsForUser(
      snapshot.config.mtlDkroRecords || [],
      currentUser,
      unitKerja,
    );
    for (const r of dkroList) {
      if (resolveMtlProgressCategory(r.progress) === 'selesai') continue;
      if (!r.batasWaktu) continue;
      const daysLeft = diffDaysIso(todayWib, r.batasWaktu);
      if (daysLeft === null || daysLeft > 7) continue;

      const { urgency, statusText } = formatMtlCountdown(daysLeft);
      const rel = isScopedUnit ? resolveMtlUnitRelation(r, myUnit) : null;
      alerts.push({
        id: `mtl-dkro-${r.id}`,
        category: 'MTL DKRO',
        documentType: 'MTL DKRO',
        title: `${r.idMtl} — ${r.perihalMtl}`,
        subtitle: `UIC Utama: ${r.uicUtama || '—'} · Progres: ${r.progress || '0%'}${relationTag(rel)}`,
        deadlineLabel: `Batas ${formatTanggalIndo(r.batasWaktu)}`,
        statusText,
        urgency,
        sortWeight: daysLeft,
        targetMenu: mtlTargetMenu,
      });
    }
  }

  // 6. Sorotan Kinerja NKO (khusus Admin, Pimpinan 1, Pimpinan 2, & Pelaksana SDM dan Kinerja)
  if (canViewNkoAlerts) {
    const sortedNko = sortNkoRecords(snapshot.config.nkoRecords || []);
    const nkoTargetMenu: MenuId = canManageNko(currentUser) ? 'kinerja-dokumen' : 'dashboard';
    const latestKanwil = sortedNko.find((r) => r.jenisUnit === 'Kanwil') || null;
    const benchmarkPct = (100 / NKO_MAX_SCORE) * 100;

    if (latestKanwil) {
      const gap = Math.round((latestKanwil.skorNko - latestKanwil.target) * 100) / 100;
      if (gap < 0) {
        alerts.push({
          id: `nko-kanwil-gap-${latestKanwil.id}`,
          category: 'Kinerja NKO',
          documentType: 'Sorotan NKO',
          title: `NKO ${latestKanwil.namaUnit} (${latestKanwil.triwulan} ${latestKanwil.tahun}) di Bawah Target`,
          subtitle: `Kurang ${formatNkoScore(Math.abs(gap))} poin dari target ${formatNkoScore(latestKanwil.target)}/${NKO_MAX_SCORE}`,
          deadlineLabel: `Capaian ${latestKanwil.triwulan} ${latestKanwil.tahun}`,
          statusText: `${formatNkoScore(latestKanwil.skorNko)} / ${formatNkoScore(latestKanwil.target)}`,
          urgency: 'segera',
          sortWeight: 1,
          targetMenu: nkoTargetMenu,
        });
      }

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
      const perspEntries = perspMeta
        .map((p) => {
          const val = latestKanwil.perspektif[p.key];
          if (val === null || !Number.isFinite(val)) return null;
          return { ...p, val, pct: (val / p.max) * 100 };
        })
        .filter((x): x is NonNullable<typeof x> => x !== null)
        .sort((a, b) => a.pct - b.pct);

      const weakest = perspEntries[0];
      if (weakest && weakest.pct < benchmarkPct) {
        alerts.push({
          id: `nko-persp-${latestKanwil.id}-${weakest.key}`,
          category: 'Kinerja NKO',
          documentType: 'Sorotan NKO',
          title: `Perspektif ${weakest.label} Perlu Perhatian`,
          subtitle: `${latestKanwil.namaUnit} · ${formatNkoScore(weakest.val)}/${weakest.max} (${weakest.pct.toFixed(1).replace('.', ',')}%) — di bawah acuan ${benchmarkPct.toFixed(1).replace('.', ',')}%`,
          deadlineLabel: `Periode ${latestKanwil.triwulan} ${latestKanwil.tahun}`,
          statusText: `${weakest.pct.toFixed(1).replace('.', ',')}%`,
          urgency: 'mendekati',
          sortWeight: 8,
          targetMenu: nkoTargetMenu,
        });
      }
    }

    // Ringkasan KPPN di bawah target pada periode terbaru
    const refPeriod = latestKanwil
      ? { tahun: latestKanwil.tahun, triwulan: latestKanwil.triwulan }
      : sortedNko[0]
        ? { tahun: sortedNko[0].tahun, triwulan: sortedNko[0].triwulan }
        : null;
    if (refPeriod) {
      const kppnPeriod = sortedNko.filter(
        (r) =>
          r.jenisUnit === 'KPPN' &&
          r.tahun === refPeriod.tahun &&
          getTriwulanOrder(r.triwulan) === getTriwulanOrder(refPeriod.triwulan),
      );
      const belowTarget = kppnPeriod
        .filter((r) => r.skorNko < r.target)
        .sort((a, b) => a.skorNko - b.skorNko);
      if (belowTarget.length > 0) {
        const lowest = belowTarget[0];
        alerts.push({
          id: `nko-kppn-below-${refPeriod.tahun}-${refPeriod.triwulan}`,
          category: 'Kinerja NKO',
          documentType: 'Sorotan NKO',
          title: `${belowTarget.length} KPPN di Bawah Target (${refPeriod.triwulan} ${refPeriod.tahun})`,
          subtitle: `Terendah: ${lowest.namaUnit} (${formatNkoScore(lowest.skorNko)}/${formatNkoScore(lowest.target)})`,
          deadlineLabel: `Periode ${refPeriod.triwulan} ${refPeriod.tahun}`,
          statusText: `${belowTarget.length} unit`,
          urgency: 'segera',
          sortWeight: 4,
          targetMenu: nkoTargetMenu,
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

import type { MenuId, PintuDatabaseSnapshot, UserAccount } from '../types/pintu';
import { addDaysIso, formatTanggalIndo } from './formatters';
import { canAccessMenu, hasRole, isSekelikGuest } from './rbac';

export type ExpiryCategory = 'SIP Laptop' | 'Rumah Dinas' | 'Kendaraan' | 'Plh/Plt';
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

const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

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

export function computeExpiryAlerts(
  snapshot: PintuDatabaseSnapshot,
  currentUser: UserAccount | null,
  todayWib: string,
): ExpiryAlertItem[] {
  if (isSekelikGuest(currentUser) || !hasRole(currentUser, 'Admin', 'Pelaksana TURT')) {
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

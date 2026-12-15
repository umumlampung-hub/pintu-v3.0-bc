import type { PintuDatabaseSnapshot } from '../types/pintu';
import { addDaysIso, formatRentangJamWib, formatTanggalIndo } from './formatters';

export interface MorningBriefOptions {
  includeTomorrow: boolean;
  includeSdm: boolean;
  includePendingAndExpiry: boolean;
  urgentExpiryCount?: number;
}

export function buildMorningBriefText(
  snapshot: PintuDatabaseSnapshot,
  todayWib: string,
  options: MorningBriefOptions,
): string {
  const tomorrowWib = addDaysIso(todayWib, 1);
  const instansi = snapshot.config.namaInstansi || 'Kantor Wilayah DJPb Provinsi Lampung';
  const appName = snapshot.config.namaAplikasi || 'PINTU';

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
    `*1. AGENDA HARI INI (${todayAgendas.length} Kegiatan)*`,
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
    lines.push('');
    lines.push(`*2. AGENDA BESOK / H+1 (${formatTanggalIndo(tomorrowWib)}) — ${tomorrowAgendas.length} Kegiatan*`);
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
    const sectionNum = options.includeTomorrow ? 3 : 2;
    const todayPlh = snapshot.penunjukanPlh.filter(
      (p) => p.tanggalMulai <= todayWib && p.tanggalSelesai >= todayWib,
    );
    const todayAbsences = snapshot.ketidakhadiran.filter(
      (k) => k.tanggalMulai <= todayWib && k.tanggalSelesai >= todayWib,
    );

    lines.push('');
    lines.push(`*${sectionNum}. STATUS SDM & PLH/PLT HARI INI*`);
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
    const sectionNum = 2 + (options.includeTomorrow ? 1 : 0) + (options.includeSdm ? 1 : 0);
    const pendingLoans = snapshot.peminjaman.filter((p) => p.status === 'Menunggu').length;
    const pendingAtk = snapshot.permintaanAtk.filter((a) => a.status === 'Menunggu').length;
    const pendingRumdin = snapshot.hunianRumdin.filter((h) => h.status === 'Menunggu').length;
    const totalPending = pendingLoans + pendingAtk + pendingRumdin;
    const expiryCount = options.urgentExpiryCount || 0;

    lines.push('');
    lines.push(`*${sectionNum}. TINDAK LANJUT & PENGINGAT*`);
    if (totalPending === 0 && expiryCount === 0) {
      lines.push('- Seluruh persetujuan layanan dan masa berlaku dokumen dalam kondisi aman.');
    } else {
      if (totalPending > 0) {
        const parts: string[] = [];
        if (pendingLoans > 0) parts.push(`${pendingLoans} peminjaman aset`);
        if (pendingAtk > 0) parts.push(`${pendingAtk} permintaan ATK`);
        if (pendingRumdin > 0) parts.push(`${pendingRumdin} permohonan rumah dinas`);
        lines.push(`- Menunggu persetujuan: ${parts.join(', ')}.`);
      }
      if (expiryCount > 0) {
        lines.push(`- Pengingat masa berlaku (SIP/Kendaraan/Plh): ${expiryCount} item memerlukan perhatian.`);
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

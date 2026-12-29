export function getTodayWib(): string {
  const now = new Date();
  const wib = new Date(now.getTime() + 7 * 60 * 60 * 1000);
  return wib.toISOString().slice(0, 10);
}

export function addDaysIso(dateStr: string, offset: number): string {
  const dt = new Date(`${dateStr}T00:00:00Z`);
  dt.setUTCDate(dt.getUTCDate() + offset);
  return dt.toISOString().slice(0, 10);
}

export function getWeekBoundsWib(baseDateStr?: string): { monday: string; sunday: string } {
  const base = new Date(`${baseDateStr || getTodayWib()}T00:00:00Z`);
  const day = base.getUTCDay(); // 0=Min, 1=Sen, ...
  const diffToMon = day === 0 ? -6 : 1 - day;
  const mon = new Date(base.getTime());
  mon.setUTCDate(base.getUTCDate() + diffToMon);
  const sun = new Date(mon.getTime());
  sun.setUTCDate(mon.getUTCDate() + 6);
  return {
    monday: mon.toISOString().slice(0, 10),
    sunday: sun.toISOString().slice(0, 10),
  };
}

export function formatTanggalIndo(dateStr: string, withWeekday = false): string {
  if (!dateStr) return '-';
  const dt = new Date(`${dateStr}T00:00:00`);
  if (Number.isNaN(dt.getTime())) return dateStr;
  return new Intl.DateTimeFormat('id-ID', {
    weekday: withWeekday ? 'long' : undefined,
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  }).format(dt);
}

export function formatClockWib(date: Date): { dateText: string; timeText: string } {
  const dateText = new Intl.DateTimeFormat('id-ID', {
    timeZone: 'Asia/Jakarta',
    weekday: 'long',
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  }).format(date);
  const timeText = new Intl.DateTimeFormat('id-ID', {
    timeZone: 'Asia/Jakarta',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  })
    .format(date)
    .replace(/\./g, ':');
  return { dateText, timeText: `${timeText} WIB` };
}

export function getGreetingWib(date: Date = new Date()): string {
  const hourStr = new Intl.DateTimeFormat('en-US', {
    timeZone: 'Asia/Jakarta',
    hour: 'numeric',
    hour12: false,
  }).format(date);
  const hour = Number(hourStr) % 24;
  if (hour >= 4 && hour < 11) return 'Selamat Pagi';
  if (hour >= 11 && hour < 15) return 'Selamat Siang';
  if (hour >= 15 && hour < 18) return 'Selamat Sore';
  return 'Selamat Malam';
}

export function formatRupiah(nominal: number): string {
  return new Intl.NumberFormat('id-ID', {
    style: 'currency',
    currency: 'IDR',
    maximumFractionDigits: 0,
  }).format(nominal || 0);
}

export function formatRupiahCompact(nominal: number): string {
  const val = Number(nominal) || 0;
  const abs = Math.abs(val);
  const sign = val < 0 ? '-' : '';
  if (abs >= 1_000_000_000_000) {
    return `${sign}Rp ${(abs / 1_000_000_000_000).toFixed(2).replace('.', ',')} T`;
  }
  if (abs >= 1_000_000_000) {
    return `${sign}Rp ${(abs / 1_000_000_000).toFixed(2).replace('.', ',')} M`;
  }
  if (abs >= 1_000_000) {
    return `${sign}Rp ${(abs / 1_000_000).toFixed(1).replace('.', ',')} Jt`;
  }
  if (abs >= 1_000) {
    return `${sign}Rp ${Math.round(abs / 1_000)} Rb`;
  }
  return `${sign}Rp ${Math.round(abs)}`;
}

export function formatJamWib(rawTime?: string): string {
  const val = String(rawTime || '').trim();
  if (!val) return '--:--';

  if (/^\d{4}-\d{2}-\d{2}T/.test(val)) {
    const dt = new Date(val);
    if (!Number.isNaN(dt.getTime())) {
      return new Intl.DateTimeFormat('en-GB', {
        timeZone: 'Asia/Jakarta',
        hour: '2-digit',
        minute: '2-digit',
        hour12: false,
      })
        .format(dt)
        .replace(/\./g, ':');
    }
  }

  const colonMatch = val.match(/(\d{1,2})[:.](\d{2})(?:[:.]\d{2})?(?:\s*(AM|PM))?/i);
  if (colonMatch) {
    let hour = Number(colonMatch[1]);
    const minute = colonMatch[2];
    const ampm = colonMatch[3]?.toUpperCase();
    if (ampm === 'PM' && hour < 12) hour += 12;
    if (ampm === 'AM' && hour === 12) hour = 0;
    if (!Number.isNaN(hour) && hour >= 0 && hour <= 23) {
      return `${String(hour).padStart(2, '0')}:${minute}`;
    }
  }

  if (/^\d{4}-\d{2}-\d{2}$/.test(val)) {
    return '--:--';
  }
  return val;
}

export function formatRentangJamWib(
  jamMulai?: string,
  jamSelesai?: string,
  withSuffix = true,
): string {
  const start = formatJamWib(jamMulai);
  const end = formatJamWib(jamSelesai);
  if (start === '--:--' && end === '--:--') {
    return withSuffix ? 'Waktu belum tercatat (WIB)' : 'Belum tercatat';
  }
  if (start !== '--:--' && end === '--:--') {
    return withSuffix ? `${start} WIB` : start;
  }
  return withSuffix ? `${start} – ${end} WIB` : `${start} – ${end}`;
}

export function durationHours(jamMulai: string, jamSelesai: string): number {
  const s = formatJamWib(jamMulai);
  const e = formatJamWib(jamSelesai);
  if (s === '--:--' || e === '--:--') return 0;
  const [h1, m1] = s.split(':').map(Number);
  const [h2, m2] = e.split(':').map(Number);
  const diff = (h2 * 60 + m2) - (h1 * 60 + m1);
  return diff > 0 ? Number((diff / 60).toFixed(2)) : 0;
}

export function buildWhatsAppLink(phone: string, message: string): string {
  const clean = String(phone || '').replace(/[^0-9]/g, '');
  const normalized = clean.startsWith('0') ? `62${clean.slice(1)}` : clean;
  return `https://wa.me/${normalized}?text=${encodeURIComponent(message)}`;
}

export function paginateList<T>(items: T[], page: number, pageSize = 10): {
  rows: T[];
  totalPages: number;
  safePage: number;
} {
  const totalPages = Math.max(1, Math.ceil(items.length / pageSize));
  const safePage = Math.min(Math.max(1, page), totalPages);
  const start = (safePage - 1) * pageSize;
  return {
    rows: items.slice(start, start + pageSize),
    totalPages,
    safePage,
  };
}

export function safeExternalUrl(rawUrl?: string): string | undefined {
  const trimmed = String(rawUrl || '').trim();
  if (!trimmed) return undefined;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
      return parsed.toString();
    }
  } catch {
    return undefined;
  }
  return undefined;
}

export function downloadCsv(filename: string, rows: Array<Record<string, unknown>>): void {
  if (!rows.length) return;
  const headers = Object.keys(rows[0]);
  const sanitizeCsvValue = (val: unknown): string => {
    const str = String(val ?? '');
    const neutralized = /^[=+\-@\t\r]/.test(str) ? `'${str}` : str;
    return `"${neutralized.replace(/"/g, '""')}"`;
  };
  const csvLines = [
    headers.join(','),
    ...rows.map((r) => headers.map((h) => sanitizeCsvValue(r[h])).join(',')),
  ];
  const blob = new Blob([`\uFEFF${csvLines.join('\n')}`], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(url);
}

export function resolveAgendaRecorderName(
  agenda: { createdBy?: string; createdByName?: string },
  users: Array<{ userId: string; nama: string }> = [],
  currentUser?: { userId: string; nama: string } | null,
): string {
  const explicit = String(agenda.createdByName || '').trim();
  if (explicit) return explicit;
  const creatorId = String(agenda.createdBy || '').trim();
  if (!creatorId) return '-';
  if (currentUser && currentUser.userId === creatorId && currentUser.nama) {
    return currentUser.nama;
  }
  const matched = users.find((u) => u.userId === creatorId);
  if (matched?.nama) return matched.nama;
  if (creatorId.toUpperCase() === 'SYSTEM' || creatorId.toUpperCase() === 'SYS') {
    return 'Sistem';
  }
  return creatorId;
}

export function resolveApproverName(
  record: { approverId?: string; namaApprover?: string },
  users: Array<{ userId: string; nama: string }> = [],
  currentUser?: { userId: string; nama: string } | null,
): string {
  const explicit = String(record.namaApprover || '').trim();
  if (explicit) return explicit;
  const approverId = String(record.approverId || '').trim();
  if (!approverId) return '';
  if (currentUser && currentUser.userId === approverId && currentUser.nama) {
    return currentUser.nama;
  }
  const matched = users.find((u) => u.userId === approverId);
  if (matched?.nama) return matched.nama;
  if (approverId.toUpperCase() === 'SYSTEM' || approverId.toUpperCase() === 'SYS') {
    return 'Sistem';
  }
  return '';
}

export function getApproverActionLabel(status: string): string {
  if (status === 'Ditolak') return 'Ditolak oleh';
  if (status === 'Dibatalkan') return 'Dibatalkan oleh';
  if (status === 'Disetujui' || status === 'Digunakan' || status === 'Aktif' || status === 'Selesai') {
    return 'Disetujui oleh';
  }
  return 'Diproses oleh';
}

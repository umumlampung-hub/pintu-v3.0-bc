import type {
  AgendaItem,
  Driver,
  Kendaraan,
  PeminjamanAset,
  PeralatanElektronik,
  PintuDatabaseSnapshot,
  Ruangan,
  SipLaptopRecord,
} from '../types/pintu';
import { getTodayWib } from './formatters';

export interface AvailabilityRange {
  tanggalMulai: string;
  tanggalSelesai: string;
  jamMulai: string;
  jamSelesai: string;
  excludeAgendaId?: string;
}

export interface RoomAvailabilityItem {
  room: Ruangan;
  status: 'Tersedia' | 'Terpakai' | 'Virtual' | 'Fleksibel';
  conflicts: AgendaItem[];
}

export function isFlexibleExternalRoom(
  room?: Pick<Ruangan, 'namaRuangan'> | null,
): boolean {
  if (!room) return false;
  return /\blainnya\b|luar\s*kantor|eksternal/i.test(String(room.namaRuangan || ''));
}

export interface VehicleAvailabilityItem {
  vehicle: Kendaraan;
  status: 'Tersedia' | 'Digunakan' | 'Dipesan' | 'Perawatan';
  conflicts: PeminjamanAset[];
}

export interface EquipmentAvailabilityItem {
  equipment: PeralatanElektronik;
  status: 'Tersedia' | 'Dipinjam' | 'Dipesan' | 'Perbaikan';
  conflicts: PeminjamanAset[];
  activeSip?: SipLaptopRecord;
}

export interface DriverAvailabilityItem {
  driver: Driver;
  status: 'Siaga' | 'Bertugas' | 'Izin';
  conflicts: PeminjamanAset[];
}

export function timeToMinutes(hhmm: string): number {
  const [h, m] = String(hhmm || '00:00')
    .trim()
    .slice(0, 5)
    .split(':')
    .map(Number);
  return (Number.isFinite(h) ? h : 0) * 60 + (Number.isFinite(m) ? m : 0);
}

export function getNowWibHHMM(): string {
  try {
    return new Intl.DateTimeFormat('en-GB', {
      timeZone: 'Asia/Jakarta',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    }).format(new Date());
  } catch {
    return '09:00';
  }
}

export function getQuickAvailabilityWindow(preset: 'now' | 'today'): AvailabilityRange {
  const today = getTodayWib();
  if (preset === 'today') {
    return {
      tanggalMulai: today,
      tanggalSelesai: today,
      jamMulai: '08:00',
      jamSelesai: '17:00',
    };
  }
  const nowMins = timeToMinutes(getNowWibHHMM());
  const clampedStart = Math.max(0, Math.min(nowMins, 22 * 60 + 30));
  const clampedEnd = Math.min(23 * 60 + 59, clampedStart + 120);
  const toHHMM = (mins: number) =>
    `${String(Math.floor(mins / 60)).padStart(2, '0')}:${String(mins % 60).padStart(2, '0')}`;

  return {
    tanggalMulai: today,
    tanggalSelesai: today,
    jamMulai: toHHMM(clampedStart),
    jamSelesai: toHHMM(Math.max(clampedStart + 30, clampedEnd)),
  };
}

function isTimeRangeValid(range: AvailabilityRange): boolean {
  if (!range.tanggalMulai || !range.tanggalSelesai) return false;
  if (range.tanggalSelesai < range.tanggalMulai) return false;
  return timeToMinutes(range.jamSelesai) > timeToMinutes(range.jamMulai);
}

function slotsOverlap(
  startA: string,
  endA: string,
  startB: string,
  endB: string,
): boolean {
  return timeToMinutes(startA) < timeToMinutes(endB) && timeToMinutes(startB) < timeToMinutes(endA);
}

export function getRoomAvailability(
  snapshot: Pick<PintuDatabaseSnapshot, 'ruangan' | 'agenda'>,
  range: AvailabilityRange,
): RoomAvailabilityItem[] {
  const valid = isTimeRangeValid(range);
  const activeAgendas = valid
    ? snapshot.agenda.filter((ag) => {
        if (range.excludeAgendaId && ag.agendaId === range.excludeAgendaId) return false;
        if (ag.status === 'Dibatalkan' || ag.status === 'Ditunda') return false;
        if (ag.tanggal < range.tanggalMulai || ag.tanggal > range.tanggalSelesai) return false;
        const agVirtual = ag.isVirtual || /virtual|zoom|teams/i.test(ag.lokasi);
        if (agVirtual) return false;
        return slotsOverlap(range.jamMulai, range.jamSelesai, ag.jamMulai, ag.jamSelesai);
      })
    : [];

  return snapshot.ruangan.map((room) => {
    const isVirtualRoom = room.isVirtualDefault || /virtual|zoom|teams/i.test(room.namaRuangan);
    if (isVirtualRoom) {
      return { room, status: 'Virtual', conflicts: [] };
    }
    if (isFlexibleExternalRoom(room)) {
      return { room, status: 'Fleksibel', conflicts: [] };
    }
    const conflicts = activeAgendas.filter((ag) => ag.ruanganId === room.ruanganId);
    return {
      room,
      status: conflicts.length > 0 ? 'Terpakai' : 'Tersedia',
      conflicts,
    };
  });
}

function getOverlappingLoans(
  peminjaman: PeminjamanAset[],
  jenisAset: 'Kendaraan' | 'Peralatan',
  range: AvailabilityRange,
): PeminjamanAset[] {
  if (!isTimeRangeValid(range)) return [];
  return peminjaman.filter((ln) => {
    if (ln.jenisAset !== jenisAset) return false;
    if (['Ditolak', 'Dibatalkan', 'Selesai'].includes(ln.status)) return false;
    const dateOverlap = range.tanggalMulai <= ln.tanggalSelesai && range.tanggalSelesai >= ln.tanggalMulai;
    if (!dateOverlap) return false;
    return slotsOverlap(range.jamMulai, range.jamSelesai, ln.jamMulai, ln.jamSelesai);
  });
}

export function getVehicleAvailability(
  snapshot: Pick<PintuDatabaseSnapshot, 'kendaraan' | 'peminjaman'>,
  range: AvailabilityRange,
): VehicleAvailabilityItem[] {
  const today = getTodayWib();
  const includesToday = range.tanggalMulai <= today && range.tanggalSelesai >= today;
  const overlapping = getOverlappingLoans(snapshot.peminjaman, 'Kendaraan', range);

  return snapshot.kendaraan.map((vehicle) => {
    if (vehicle.status === 'Perawatan') {
      return { vehicle, status: 'Perawatan', conflicts: [] };
    }
    const conflicts = overlapping.filter((ln) => ln.asetId === vehicle.kendaraanId);
    const hasApprovedOrActive = conflicts.some((ln) => ln.status === 'Disetujui' || ln.status === 'Digunakan');
    if (hasApprovedOrActive) {
      return { vehicle, status: 'Digunakan', conflicts };
    }
    if (conflicts.length > 0) {
      return { vehicle, status: 'Dipesan', conflicts };
    }
    if (includesToday && vehicle.status === 'Digunakan') {
      return { vehicle, status: 'Digunakan', conflicts: [] };
    }
    return { vehicle, status: 'Tersedia', conflicts: [] };
  });
}

export function getEquipmentAvailability(
  snapshot: Pick<PintuDatabaseSnapshot, 'peralatan' | 'peminjaman' | 'sipLaptop'>,
  range: AvailabilityRange,
): EquipmentAvailabilityItem[] {
  const today = getTodayWib();
  const includesToday = range.tanggalMulai <= today && range.tanggalSelesai >= today;
  const overlapping = getOverlappingLoans(snapshot.peminjaman, 'Peralatan', range);
  const activeSips = (snapshot.sipLaptop || []).filter((s) => {
    if (s.status !== 'Aktif' || !s.alatId) return false;
    const sipStart = s.tanggalMulai || '1900-01-01';
    const sipEnd = s.tanggalBerakhir || '9999-12-31';
    return range.tanggalMulai <= sipEnd && range.tanggalSelesai >= sipStart;
  });

  return snapshot.peralatan.map((equipment) => {
    if (equipment.kondisi === 'Perbaikan') {
      return { equipment, status: 'Perbaikan', conflicts: [] };
    }
    const activeSip = activeSips.find((s) => s.alatId === equipment.alatId);
    if (activeSip) {
      return { equipment, status: 'Dipinjam', conflicts: [], activeSip };
    }
    const conflicts = overlapping.filter((ln) => ln.asetId === equipment.alatId);
    const hasApprovedOrActive = conflicts.some((ln) => ln.status === 'Disetujui' || ln.status === 'Digunakan');
    if (hasApprovedOrActive) {
      return { equipment, status: 'Dipinjam', conflicts };
    }
    if (conflicts.length > 0) {
      return { equipment, status: 'Dipesan', conflicts };
    }
    if (includesToday && equipment.status === 'Dipinjam') {
      return { equipment, status: 'Dipinjam', conflicts: [] };
    }
    return { equipment, status: 'Tersedia', conflicts: [] };
  });
}

export function getDriverAvailability(
  snapshot: Pick<PintuDatabaseSnapshot, 'drivers' | 'peminjaman'>,
  range: AvailabilityRange,
): DriverAvailabilityItem[] {
  const today = getTodayWib();
  const includesToday = range.tanggalMulai <= today && range.tanggalSelesai >= today;
  const overlapping = getOverlappingLoans(snapshot.peminjaman, 'Kendaraan', range);

  return snapshot.drivers.map((driver) => {
    if (driver.status === 'Izin') {
      return { driver, status: 'Izin', conflicts: [] };
    }
    const conflicts = overlapping.filter(
      (ln) => ln.driverId === driver.driverId && (ln.status === 'Disetujui' || ln.status === 'Digunakan'),
    );
    if (conflicts.length > 0 || (includesToday && driver.status === 'Bertugas')) {
      return { driver, status: 'Bertugas', conflicts };
    }
    return { driver, status: 'Siaga', conflicts: [] };
  });
}

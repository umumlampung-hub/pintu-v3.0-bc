import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Building2,
  CalendarClock,
  Car,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Laptop,
  Plus,
  RotateCcw,
  Search,
  Users,
  X,
} from 'lucide-react';
import { usePintu } from '../context/PintuContext';
import {
  type AvailabilityRange,
  getDriverAvailability,
  getEquipmentAvailability,
  getQuickAvailabilityWindow,
  getRoomAvailability,
  getVehicleAvailability,
  timeToMinutes,
} from '../utils/availability';
import { formatRentangJamWib, formatTanggalIndo, getTodayWib, paginateList } from '../utils/formatters';
import { PaginationControls, StatusLabel } from './CommonUI';

type WidgetCategory = 'semua' | 'ruangan' | 'kendaraan' | 'peralatan' | 'driver';
type SlotPreset = 'now' | 'today' | 'custom';
type AvailabilityStatusFilter = 'ALL' | 'AVAILABLE' | 'BUSY' | 'UNAVAILABLE';

interface RealTimeAvailabilityWidgetProps {
  defaultCategory?: WidgetCategory;
  compact?: boolean;
  collapsible?: boolean;
  defaultExpanded?: boolean;
  canRequestLoan?: boolean;
  canBookAgenda?: boolean;
  onPickAsset?: (payload: {
    jenisAset: 'Kendaraan' | 'Peralatan';
    asetId: string;
    tanggalMulai: string;
    tanggalSelesai: string;
    jamMulai: string;
    jamSelesai: string;
  }) => void;
  onPickRoom?: (payload: {
    ruanganId: string;
    tanggalMulai: string;
    tanggalSelesai: string;
    jamMulai: string;
    jamSelesai: string;
  }) => void;
}

export const RealTimeAvailabilityWidget: React.FC<RealTimeAvailabilityWidgetProps> = ({
  defaultCategory = 'semua',
  compact = false,
  collapsible = false,
  defaultExpanded = true,
  canRequestLoan = false,
  canBookAgenda = false,
  onPickAsset,
  onPickRoom,
}) => {
  const { snapshot } = usePintu();
  const today = getTodayWib();

  const [expanded, setExpanded] = useState(defaultExpanded);
  const [category, setCategory] = useState<WidgetCategory>(defaultCategory);
  const [preset, setPreset] = useState<SlotPreset>('now');
  const [customStartDate, setCustomStartDate] = useState(today);
  const [customEndDate, setCustomEndDate] = useState(today);
  const [customStartTime, setCustomStartTime] = useState('09:00');
  const [customEndTime, setCustomEndTime] = useState('12:00');

  const activeRange: AvailabilityRange = useMemo(() => {
    if (preset === 'custom') {
      return {
        tanggalMulai: customStartDate,
        tanggalSelesai: customEndDate < customStartDate ? customStartDate : customEndDate,
        jamMulai: customStartTime,
        jamSelesai: customEndTime,
      };
    }
    return getQuickAvailabilityWindow(preset);
  }, [preset, customStartDate, customEndDate, customStartTime, customEndTime]);

  const invalidCustomRange =
    preset === 'custom' &&
    (customEndDate < customStartDate ||
      timeToMinutes(customEndTime) <= timeToMinutes(customStartTime));

  const rooms = useMemo(
    () => getRoomAvailability(snapshot, activeRange),
    [snapshot, activeRange],
  );
  const vehicles = useMemo(
    () => getVehicleAvailability(snapshot, activeRange),
    [snapshot, activeRange],
  );
  const equipments = useMemo(
    () => getEquipmentAvailability(snapshot, activeRange),
    [snapshot, activeRange],
  );
  const drivers = useMemo(
    () => getDriverAvailability(snapshot, activeRange),
    [snapshot, activeRange],
  );

  const physicalRooms = rooms.filter((r) => r.status !== 'Virtual' && r.status !== 'Fleksibel');
  const freePhysicalRoomsCount = physicalRooms.filter((r) => r.status === 'Tersedia').length;
  const freeVehiclesCount = vehicles.filter((v) => v.status === 'Tersedia').length;
  const freeEquipmentCount = equipments.filter((e) => e.status === 'Tersedia').length;
  const standbyDriversCount = drivers.filter((d) => d.status === 'Siaga').length;

  const [vehiclePage, setVehiclePage] = useState(1);
  const [roomPage, setRoomPage] = useState(1);
  const [equipmentPage, setEquipmentPage] = useState(1);
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<AvailabilityStatusFilter>('ALL');
  const [equipmentCategoryFilter, setEquipmentCategoryFilter] = useState<string>('ALL');

  const equipmentCategories = useMemo(
    () => Array.from(new Set(equipments.map((e) => e.equipment.kategori).filter(Boolean))),
    [equipments],
  );

  const resetPages = () => {
    setVehiclePage(1);
    setRoomPage(1);
    setEquipmentPage(1);
  };

  const resetFilters = () => {
    setSearchQuery('');
    setStatusFilter('ALL');
    setEquipmentCategoryFilter('ALL');
    resetPages();
  };

  const matchesStatusFilter = (status: string): boolean => {
    if (statusFilter === 'ALL') return true;
    if (statusFilter === 'AVAILABLE') {
      return status === 'Tersedia' || status === 'Siaga' || status === 'Virtual' || status === 'Fleksibel';
    }
    if (statusFilter === 'BUSY') {
      return status === 'Terpakai' || status === 'Dipinjam' || status === 'Bertugas' || status === 'Digunakan';
    }
    return status === 'Perawatan' || status === 'Perbaikan' || status === 'Izin';
  };

  const q = searchQuery.trim().toLowerCase();
  const hasActiveFilter =
    q.length > 0 || statusFilter !== 'ALL' || equipmentCategoryFilter !== 'ALL';

  const norm = (val: unknown): string => String(val ?? '').toLowerCase();

  const filteredVehicles = useMemo(() => {
    return vehicles.filter((item) => {
      if (!matchesStatusFilter(item.status)) return false;
      if (!q) return true;
      const conflictText = item.conflicts
        .map((c) => `${String(c.namaPemohon ?? '')} ${String(c.tujuan ?? '')}`)
        .join(' ')
        .toLowerCase();
      return (
        norm(item.vehicle.merkJenis).includes(q) ||
        norm(item.vehicle.nopol).includes(q) ||
        norm(item.vehicle.kapasitas).includes(q) ||
        norm(item.status).includes(q) ||
        conflictText.includes(q)
      );
    });
  }, [vehicles, q, statusFilter]);

  const filteredRooms = useMemo(() => {
    return rooms.filter((item) => {
      if (!matchesStatusFilter(item.status)) return false;
      if (!q) return true;
      const conflictText = item.conflicts
        .map((c) => String(c.judul ?? ''))
        .join(' ')
        .toLowerCase();
      return (
        norm(item.room.namaRuangan).includes(q) ||
        norm(item.room.lokasi).includes(q) ||
        norm(item.room.kapasitas).includes(q) ||
        norm(item.status).includes(q) ||
        conflictText.includes(q)
      );
    });
  }, [rooms, q, statusFilter]);

  const filteredEquipments = useMemo(() => {
    return equipments.filter((item) => {
      if (equipmentCategoryFilter !== 'ALL' && item.equipment.kategori !== equipmentCategoryFilter) return false;
      if (!matchesStatusFilter(item.status)) return false;
      if (!q) return true;
      const conflictText = item.conflicts
        .map((c) => String(c.namaPemohon ?? ''))
        .join(' ')
        .toLowerCase();
      return (
        norm(item.equipment.namaAlat).includes(q) ||
        norm(item.equipment.kode).includes(q) ||
        norm(item.equipment.kategori).includes(q) ||
        norm(item.equipment.kondisi).includes(q) ||
        norm(item.status).includes(q) ||
        norm(item.activeSip?.namaPeminjam).includes(q) ||
        norm(item.activeSip?.nomorSip).includes(q) ||
        conflictText.includes(q)
      );
    });
  }, [equipments, q, statusFilter, equipmentCategoryFilter]);

  const filteredDrivers = useMemo(() => {
    return drivers.filter((item) => {
      if (!matchesStatusFilter(item.status)) return false;
      if (!q) return true;
      const conflictText = item.conflicts
        .map((c) => `${String(c.namaAset ?? '')} ${String(c.tujuan ?? '')}`)
        .join(' ')
        .toLowerCase();
      return (
        norm(item.driver.nama).includes(q) ||
        norm(item.driver.noWa).includes(q) ||
        norm(item.status).includes(q) ||
        conflictText.includes(q)
      );
    });
  }, [drivers, q, statusFilter]);

  const isCompactAllPreview = compact && category === 'semua' && !hasActiveFilter;
  const pagedVehicles = useMemo(() => paginateList(filteredVehicles, vehiclePage, 10), [filteredVehicles, vehiclePage]);
  const pagedRooms = useMemo(() => paginateList(filteredRooms, roomPage, 10), [filteredRooms, roomPage]);
  const pagedEquipments = useMemo(
    () => paginateList(filteredEquipments, equipmentPage, 10),
    [filteredEquipments, equipmentPage],
  );

  const showRoomSection = category === 'semua' || category === 'ruangan';
  const showVehicleSection = category === 'semua' || category === 'kendaraan';
  const showEquipmentSection = category === 'semua' || category === 'peralatan';
  const showDriverSection = category === 'semua' || category === 'driver';

  const summaryCards: Array<{
    id: WidgetCategory;
    label: string;
    available: number;
    total: number;
    unitLabel: string;
    icon: React.FC<{ className?: string }>;
  }> = [
    {
      id: 'ruangan',
      label: 'Ruang Rapat',
      available: freePhysicalRoomsCount,
      total: physicalRooms.length,
      unitLabel: 'Tersedia',
      icon: Building2,
    },
    {
      id: 'kendaraan',
      label: 'Kendaraan Dinas',
      available: freeVehiclesCount,
      total: vehicles.length,
      unitLabel: 'Tersedia',
      icon: Car,
    },
    {
      id: 'peralatan',
      label: 'Peralatan Elektronik',
      available: freeEquipmentCount,
      total: equipments.length,
      unitLabel: 'Tersedia',
      icon: Laptop,
    },
    {
      id: 'driver',
      label: 'Driver / Pengemudi',
      available: standbyDriversCount,
      total: drivers.length,
      unitLabel: 'Siaga',
      icon: Users,
    },
  ];

  const handleOpenRoom = (ruanganId: string) => {
    if (!onPickRoom) return;
    onPickRoom({
      ruanganId,
      tanggalMulai: activeRange.tanggalMulai,
      tanggalSelesai: activeRange.tanggalSelesai,
      jamMulai: activeRange.jamMulai,
      jamSelesai: activeRange.jamSelesai,
    });
  };

  const handleOpenAsset = (jenisAset: 'Kendaraan' | 'Peralatan', asetId: string) => {
    if (!onPickAsset) return;
    onPickAsset({
      jenisAset,
      asetId,
      tanggalMulai: activeRange.tanggalMulai,
      tanggalSelesai: activeRange.tanggalSelesai,
      jamMulai: activeRange.jamMulai,
      jamSelesai: activeRange.jamSelesai,
    });
  };

  return (
    <section className="rounded-xl border border-[#E5EAF1] bg-white p-4 transition-colors duration-200 sm:p-5 dark:border-[#243B61] dark:bg-[#0F1F38]">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <CalendarClock className="h-4 w-4 shrink-0 text-pintu-ink dark:text-pintu-accent-dark" />
            <h2 className="font-display text-sm font-semibold text-slate-900 sm:text-base dark:text-slate-100">
              Ketersediaan Aset &amp; Ruangan Real-Time
            </h2>
            <span className="inline-flex items-center gap-1 rounded-md border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[10px] font-semibold text-emerald-700 dark:border-emerald-500/40 dark:bg-emerald-950/60 dark:text-emerald-200">
              <span className="h-1.5 w-1.5 rounded-full bg-emerald-500 dark:bg-emerald-400" />
              Cek Langsung Sebelum Mengajukan
            </span>
          </div>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            Slot dicek:{' '}
            <span className="font-mono-tabular font-semibold text-slate-700 dark:text-slate-200">
              {formatTanggalIndo(activeRange.tanggalMulai)}
              {activeRange.tanggalSelesai !== activeRange.tanggalMulai
                ? ` – ${formatTanggalIndo(activeRange.tanggalSelesai)}`
                : ''}{' '}
              ({formatRentangJamWib(activeRange.jamMulai, activeRange.jamSelesai)})
            </span>
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {([
            { id: 'now' as const, label: 'Saat Ini' },
            { id: 'today' as const, label: 'Hari Ini (08–17)' },
            { id: 'custom' as const, label: 'Pilih Jadwal' },
          ]).map((btn) => (
            <button
              key={btn.id}
              type="button"
              onClick={() => {
                setPreset(btn.id);
                if (!expanded) setExpanded(true);
              }}
              className={`rounded-lg px-2.5 py-1.5 text-[11px] font-semibold transition ${
                preset === btn.id
                  ? 'bg-pintu-primary text-pintu-on-primary'
                  : 'border border-[#E5EAF1] bg-[#F3F5F9] text-slate-700 hover:bg-slate-200/70 dark:border-[#29436E] dark:bg-[#152A4A] dark:text-slate-200 dark:hover:bg-[#1B355C]'
              }`}
            >
              {btn.label}
            </button>
          ))}
          {collapsible && (
            <button
              type="button"
              onClick={() => setExpanded((prev) => !prev)}
              aria-expanded={expanded}
              className="inline-flex items-center gap-1 rounded-lg border border-[#E5EAF1] px-2.5 py-1.5 text-[11px] font-medium text-slate-600 hover:bg-slate-50 dark:border-[#29436E] dark:bg-[#152A4A] dark:text-slate-200 dark:hover:bg-[#1B355C]"
            >
              {expanded ? (
                <>
                  Ringkas
                  <ChevronUp className="h-3.5 w-3.5" />
                </>
              ) : (
                <>
                  Rincian
                  <ChevronDown className="h-3.5 w-3.5" />
                </>
              )}
            </button>
          )}
        </div>
      </div>

      {/* Custom date & time slot checker */}
      {preset === 'custom' && (
        <div className="mt-3 grid grid-cols-2 gap-2.5 rounded-xl border border-[#E5EAF1] bg-[#F3F5F9] p-3 sm:grid-cols-4 dark:border-[#243B61] dark:bg-[#0A162B]">
          <div>
            <label className="mb-1 block text-[11px] font-medium text-slate-600 dark:text-slate-300">
              Tgl Mulai
            </label>
            <input
              type="date"
              value={customStartDate}
              onChange={(e) => {
                setCustomStartDate(e.target.value);
                if (customEndDate < e.target.value) setCustomEndDate(e.target.value);
              }}
              className="font-mono-tabular w-full rounded-lg border border-[#E5EAF1] bg-white px-2.5 py-1.5 text-xs text-slate-900 dark:border-[#29436E] dark:bg-[#152A4A] dark:text-slate-100"
            />
          </div>
          <div>
            <label className="mb-1 block text-[11px] font-medium text-slate-600 dark:text-slate-300">
              Tgl Selesai
            </label>
            <input
              type="date"
              min={customStartDate}
              value={customEndDate}
              onChange={(e) => setCustomEndDate(e.target.value)}
              className="font-mono-tabular w-full rounded-lg border border-[#E5EAF1] bg-white px-2.5 py-1.5 text-xs text-slate-900 dark:border-[#29436E] dark:bg-[#152A4A] dark:text-slate-100"
            />
          </div>
          <div>
            <label className="mb-1 block text-[11px] font-medium text-slate-600 dark:text-slate-300">
              Jam Mulai
            </label>
            <input
              type="time"
              value={customStartTime}
              onChange={(e) => setCustomStartTime(e.target.value)}
              className="font-mono-tabular w-full rounded-lg border border-[#E5EAF1] bg-white px-2.5 py-1.5 text-xs text-slate-900 dark:border-[#29436E] dark:bg-[#152A4A] dark:text-slate-100"
            />
          </div>
          <div>
            <label className="mb-1 block text-[11px] font-medium text-slate-600 dark:text-slate-300">
              Jam Selesai
            </label>
            <input
              type="time"
              value={customEndTime}
              onChange={(e) => setCustomEndTime(e.target.value)}
              className="font-mono-tabular w-full rounded-lg border border-[#E5EAF1] bg-white px-2.5 py-1.5 text-xs text-slate-900 dark:border-[#29436E] dark:bg-[#152A4A] dark:text-slate-100"
            />
          </div>
          {invalidCustomRange && (
            <p className="col-span-full text-[11px] font-medium text-rose-600 dark:text-rose-300">
              Jam selesai harus lebih besar dari jam mulai dan tanggal selesai tidak sebelum tanggal mulai.
            </p>
          )}
        </div>
      )}

      {/* 4 Summary Tiles */}
      <div className="mt-3 grid grid-cols-2 gap-2.5 lg:grid-cols-4">
        {summaryCards.map((card) => {
          const Icon = card.icon;
          const isSelected = category === card.id;
          return (
            <button
              key={card.id}
              type="button"
              onClick={() => {
                setCategory((prev) => (prev === card.id ? 'semua' : card.id));
                if (!expanded) setExpanded(true);
              }}
              className={`rounded-xl border p-3 text-left transition ${
                isSelected
                  ? 'border-pintu-primary bg-pintu-primary/5 dark:border-pintu-accent dark:bg-pintu-accent/12'
                  : 'border-[#E5EAF1] bg-[#F3F5F9]/80 hover:border-slate-300 dark:border-[#29436E] dark:bg-[#152A4A] dark:hover:border-[#36568A]'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="truncate text-[11px] font-medium text-slate-600 dark:text-slate-300">
                  {card.label}
                </span>
                <Icon className="h-3.5 w-3.5 shrink-0 text-pintu-ink dark:text-pintu-accent-dark" />
              </div>
              <div className="mt-1.5 flex items-baseline gap-1.5">
                <span className="font-mono-tabular text-lg font-bold text-slate-900 dark:text-slate-100">
                  {card.available}
                </span>
                <span className="font-mono-tabular text-[11px] text-slate-500 dark:text-slate-300">
                  / {card.total} {card.unitLabel}
                </span>
              </div>
            </button>
          );
        })}
      </div>

      {expanded && (
        <div className="mt-4 space-y-4">
          {/* Category Filter Strip + Search & Status Filter */}
          <div className="space-y-2.5 border-b border-[#E5EAF1] pb-3 dark:border-[#243B61]">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap gap-1.5">
                {([
                  { id: 'semua' as const, label: 'Semua' },
                  { id: 'kendaraan' as const, label: `Kendaraan (${freeVehiclesCount}/${vehicles.length})` },
                  { id: 'peralatan' as const, label: `Peralatan (${freeEquipmentCount}/${equipments.length})` },
                  { id: 'ruangan' as const, label: `Ruang Rapat (${freePhysicalRoomsCount}/${physicalRooms.length})` },
                  { id: 'driver' as const, label: `Driver (${standbyDriversCount}/${drivers.length})` },
                ]).map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => {
                      setCategory(tab.id);
                      resetPages();
                    }}
                    className={`rounded-lg px-2.5 py-1 text-[11px] font-semibold transition ${
                      category === tab.id
                        ? 'bg-pintu-primary text-pintu-on-primary dark:bg-pintu-accent dark:text-pintu-on-accent'
                        : 'text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-[#152A4A]'
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>
              {hasActiveFilter && (
                <button
                  type="button"
                  onClick={resetFilters}
                  className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-[11px] font-medium text-pintu-ink hover:bg-slate-100 dark:text-pintu-accent-dark dark:hover:bg-[#152A4A]"
                >
                  <RotateCcw className="h-3 w-3" />
                  Reset Filter
                </button>
              )}
            </div>

            <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
              <div className="relative flex-1">
                <Search className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                <input
                  type="search"
                  value={searchQuery}
                  onChange={(e) => {
                    setSearchQuery(e.target.value);
                    resetPages();
                  }}
                  placeholder="Cari kendaraan, nopol, ruangan, alat, kode, driver, atau peminjam..."
                  className="h-9 w-full rounded-lg border border-[#E5EAF1] bg-[#F3F5F9] pr-8 pl-8 text-xs text-slate-900 outline-none focus:border-pintu-primary focus:bg-white dark:border-[#29436E] dark:bg-[#0A162B] dark:text-slate-100 dark:focus:border-pintu-accent"
                />
                {searchQuery && (
                  <button
                    type="button"
                    onClick={() => {
                      setSearchQuery('');
                      resetPages();
                    }}
                    aria-label="Hapus pencarian ketersediaan"
                    className="absolute top-1/2 right-2.5 -translate-y-1/2 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>
              <select
                aria-label="Filter status ketersediaan"
                value={statusFilter}
                onChange={(e) => {
                  setStatusFilter(e.target.value as AvailabilityStatusFilter);
                  resetPages();
                }}
                className="h-9 rounded-lg border border-[#E5EAF1] bg-white px-2.5 text-xs text-slate-700 outline-none focus:border-pintu-primary sm:w-52 dark:border-[#29436E] dark:bg-[#0A162B] dark:text-slate-200 dark:focus:border-pintu-accent"
              >
                <option value="ALL">Semua Status</option>
                <option value="AVAILABLE">Tersedia / Siaga / Fleksibel</option>
                <option value="BUSY">Terpakai / Dipinjam / Bertugas</option>
                <option value="UNAVAILABLE">Perawatan / Perbaikan / Izin</option>
              </select>
            </div>
          </div>

          <div className={`grid grid-cols-1 gap-4 ${compact ? 'lg:grid-cols-2' : 'xl:grid-cols-2'}`}>
            {/* Kendaraan */}
            {showVehicleSection && (
              <div className="flex flex-col justify-between gap-3 rounded-xl border border-[#E5EAF1] p-3.5 dark:border-[#243B61] dark:bg-[#0A162B]/65">
                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="flex items-center gap-1.5 text-xs font-semibold text-slate-900 dark:text-slate-100">
                      <Car className="h-3.5 w-3.5 text-pintu-ink dark:text-pintu-accent-dark" />
                      Kendaraan Dinas
                    </h3>
                    <span className="font-mono-tabular text-[11px] text-slate-500 dark:text-slate-400">
                      {hasActiveFilter ? `${filteredVehicles.length} / ${vehicles.length} unit` : `${freeVehiclesCount} siap pakai`}
                    </span>
                  </div>
                  {vehicles.length === 0 ? (
                    <p className="py-3 text-center text-xs text-slate-500 dark:text-slate-400">
                      Belum ada master kendaraan dinas.
                    </p>
                  ) : filteredVehicles.length === 0 ? (
                    <p className="py-3 text-center text-xs text-slate-500 dark:text-slate-400">
                      Tidak ada kendaraan yang sesuai pencarian/filter.
                    </p>
                  ) : (
                    <div className="space-y-2">
                      {(isCompactAllPreview ? filteredVehicles.slice(0, 4) : pagedVehicles.rows).map((item) => {
                        const conflict = item.conflicts[0];
                        const isFree = item.status === 'Tersedia';
                        return (
                          <div
                            key={item.vehicle.kendaraanId}
                            className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-transparent bg-[#F3F5F9] px-3 py-2 text-xs dark:border-[#29436E] dark:bg-[#152A4A]"
                          >
                            <div className="min-w-0 flex-1">
                              <p className="truncate font-semibold text-slate-900 dark:text-slate-100">
                                {item.vehicle.merkJenis}
                              </p>
                              <p className="font-mono-tabular text-[11px] text-slate-500 dark:text-slate-300">
                                {item.vehicle.nopol} · Kap {item.vehicle.kapasitas} org
                              </p>
                              {conflict && (
                                <p className="mt-0.5 truncate text-[11px] text-amber-700 dark:text-amber-300">
                                  {formatRentangJamWib(conflict.jamMulai, conflict.jamSelesai)} · {conflict.namaPemohon} ({conflict.tujuan})
                                </p>
                              )}
                            </div>
                            <div className="flex shrink-0 items-center gap-2">
                              <StatusLabel status={item.status} />
                              {isFree && canRequestLoan && onPickAsset && (
                                <button
                                  type="button"
                                  onClick={() => handleOpenAsset('Kendaraan', item.vehicle.kendaraanId)}
                                  className="inline-flex items-center gap-1 rounded-md bg-pintu-primary px-2.5 py-1 text-[11px] font-semibold text-pintu-on-primary hover:bg-pintu-secondary"
                                >
                                  <Plus className="h-3 w-3 text-pintu-accent" />
                                  Ajukan
                                </button>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
                {!isCompactAllPreview && (
                  <PaginationControls
                    page={pagedVehicles.safePage}
                    totalPages={pagedVehicles.totalPages}
                    totalItems={filteredVehicles.length}
                    onPageChange={setVehiclePage}
                  />
                )}
              </div>
            )}

            {/* Ruangan Rapat */}
            {showRoomSection && (
              <div className="flex flex-col justify-between gap-3 rounded-xl border border-[#E5EAF1] p-3.5 dark:border-[#243B61] dark:bg-[#0A162B]/65">
                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="flex items-center gap-1.5 text-xs font-semibold text-slate-900 dark:text-slate-100">
                      <Building2 className="h-3.5 w-3.5 text-pintu-ink dark:text-pintu-accent-dark" />
                      Ruangan Rapat &amp; Pertemuan
                    </h3>
                    <span className="font-mono-tabular text-[11px] text-slate-500 dark:text-slate-400">
                      {hasActiveFilter ? `${filteredRooms.length} / ${rooms.length} ruang` : `${freePhysicalRoomsCount} ruang fisik bebas`}
                    </span>
                  </div>
                  {rooms.length === 0 ? (
                    <p className="py-3 text-center text-xs text-slate-500 dark:text-slate-400">
                      Belum ada master ruangan rapat.
                    </p>
                  ) : filteredRooms.length === 0 ? (
                    <p className="py-3 text-center text-xs text-slate-500 dark:text-slate-400">
                      Tidak ada ruangan yang sesuai pencarian/filter.
                    </p>
                  ) : (
                    <div className="space-y-2">
                      {(isCompactAllPreview ? filteredRooms.slice(0, 4) : pagedRooms.rows).map((item) => {
                        const conflict = item.conflicts[0];
                        const canBookThisRoom = (item.status === 'Tersedia' || item.status === 'Virtual' || item.status === 'Fleksibel') && canBookAgenda && onPickRoom;
                        return (
                          <div
                            key={item.room.ruanganId}
                            className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-transparent bg-[#F3F5F9] px-3 py-2 text-xs dark:border-[#29436E] dark:bg-[#152A4A]"
                          >
                            <div className="min-w-0 flex-1">
                              <p className="truncate font-semibold text-slate-900 dark:text-slate-100">
                                {item.room.namaRuangan}
                              </p>
                              <p className="text-[11px] text-slate-500 dark:text-slate-300">
                                Kapasitas {item.room.kapasitas} org · {item.room.lokasi || 'Kanwil DJPb'}
                              </p>
                              {conflict && (
                                <p className="mt-0.5 truncate text-[11px] text-rose-700 dark:text-rose-300">
                                  {formatRentangJamWib(conflict.jamMulai, conflict.jamSelesai)} · {conflict.judul}
                                </p>
                              )}
                            </div>
                            <div className="flex shrink-0 items-center gap-2">
                              <StatusLabel status={item.status} />
                              {canBookThisRoom && (
                                <button
                                  type="button"
                                  onClick={() => handleOpenRoom(item.room.ruanganId)}
                                  className="inline-flex items-center gap-1 rounded-md border border-[#E5EAF1] bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-50 dark:border-[#243B61] dark:bg-[#0F1F38] dark:text-slate-200 dark:hover:bg-[#1B355C]"
                                >
                                  Pakai
                                </button>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
                {!isCompactAllPreview && (
                  <PaginationControls
                    page={pagedRooms.safePage}
                    totalPages={pagedRooms.totalPages}
                    totalItems={filteredRooms.length}
                    onPageChange={setRoomPage}
                  />
                )}
              </div>
            )}

            {/* Peralatan Elektronik */}
            {showEquipmentSection && (
              <div className="flex flex-col justify-between gap-3 rounded-xl border border-[#E5EAF1] p-3.5 dark:border-[#243B61] dark:bg-[#0A162B]/65">
                <div className="space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h3 className="flex items-center gap-1.5 text-xs font-semibold text-slate-900 dark:text-slate-100">
                      <Laptop className="h-3.5 w-3.5 text-pintu-ink dark:text-pintu-accent-dark" />
                      Peralatan Elektronik
                    </h3>
                    <div className="flex items-center gap-2">
                      {equipmentCategories.length > 1 && (
                        <select
                          aria-label="Filter kategori peralatan elektronik"
                          value={equipmentCategoryFilter}
                          onChange={(e) => {
                            setEquipmentCategoryFilter(e.target.value);
                            setEquipmentPage(1);
                          }}
                          className="h-7 rounded-md border border-[#E5EAF1] bg-white px-2 text-[11px] text-slate-700 outline-none focus:border-pintu-primary dark:border-[#29436E] dark:bg-[#0A162B] dark:text-slate-200 dark:focus:border-pintu-accent"
                        >
                          <option value="ALL">Semua Kategori</option>
                          {equipmentCategories.map((cat) => (
                            <option key={cat} value={cat}>
                              {cat}
                            </option>
                          ))}
                        </select>
                      )}
                      <span className="font-mono-tabular text-[11px] text-slate-500 dark:text-slate-400">
                        {hasActiveFilter ? `${filteredEquipments.length} / ${equipments.length} alat` : `${freeEquipmentCount} tersedia`}
                      </span>
                    </div>
                  </div>
                  {equipments.length === 0 ? (
                    <p className="py-3 text-center text-xs text-slate-500 dark:text-slate-400">
                      Belum ada master peralatan elektronik.
                    </p>
                  ) : filteredEquipments.length === 0 ? (
                    <p className="py-3 text-center text-xs text-slate-500 dark:text-slate-400">
                      Tidak ada peralatan yang sesuai pencarian/filter.
                    </p>
                  ) : (
                    <div className="space-y-2">
                      {(isCompactAllPreview ? filteredEquipments.slice(0, 4) : pagedEquipments.rows).map((item) => {
                        const conflict = item.conflicts[0];
                        const isFree = item.status === 'Tersedia';
                        return (
                          <div
                            key={item.equipment.alatId}
                            className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-transparent bg-[#F3F5F9] px-3 py-2 text-xs dark:border-[#29436E] dark:bg-[#152A4A]"
                          >
                            <div className="min-w-0 flex-1">
                              <p className="truncate font-semibold text-slate-900 dark:text-slate-100">
                                {item.equipment.namaAlat}
                              </p>
                              <p className="text-[11px] text-slate-500 dark:text-slate-300">
                                {item.equipment.kode} · {item.equipment.kategori} · Kondisi {item.equipment.kondisi}
                              </p>
                              {item.activeSip ? (
                                <p className="mt-0.5 truncate text-[11px] text-blue-700 dark:text-sky-300">
                                  SIP Jangka Panjang · {item.activeSip.namaPeminjam}
                                  {item.activeSip.nomorSip ? ` (${item.activeSip.nomorSip})` : ''}
                                </p>
                              ) : (
                                conflict && (
                                  <p className="mt-0.5 truncate text-[11px] text-amber-700 dark:text-amber-300">
                                    {formatRentangJamWib(conflict.jamMulai, conflict.jamSelesai)} · {conflict.namaPemohon}
                                  </p>
                                )
                              )}
                            </div>
                            <div className="flex shrink-0 items-center gap-2">
                              <StatusLabel status={item.status} />
                              {isFree && canRequestLoan && onPickAsset && (
                                <button
                                  type="button"
                                  onClick={() => handleOpenAsset('Peralatan', item.equipment.alatId)}
                                  className="inline-flex items-center gap-1 rounded-md bg-pintu-primary px-2.5 py-1 text-[11px] font-semibold text-pintu-on-primary hover:bg-pintu-secondary"
                                >
                                  <Plus className="h-3 w-3 text-pintu-accent" />
                                  Ajukan
                                </button>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
                {!isCompactAllPreview && (
                  <PaginationControls
                    page={pagedEquipments.safePage}
                    totalPages={pagedEquipments.totalPages}
                    totalItems={filteredEquipments.length}
                    onPageChange={setEquipmentPage}
                  />
                )}
              </div>
            )}

            {/* Driver */}
            {showDriverSection && (
              <div className="space-y-2 rounded-xl border border-[#E5EAF1] p-3.5 dark:border-[#243B61] dark:bg-[#0A162B]/65">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="flex items-center gap-1.5 text-xs font-semibold text-slate-900 dark:text-slate-100">
                    <Users className="h-3.5 w-3.5 text-pintu-ink dark:text-pintu-accent-dark" />
                    Driver / Pengemudi Dinas
                  </h3>
                  <span className="font-mono-tabular text-[11px] text-slate-500 dark:text-slate-400">
                    {hasActiveFilter ? `${filteredDrivers.length} / ${drivers.length} driver` : `${standbyDriversCount} siaga`}
                  </span>
                </div>
                {drivers.length === 0 ? (
                  <p className="py-3 text-center text-xs text-slate-500 dark:text-slate-400">
                    Belum ada data driver tercatat.
                  </p>
                ) : filteredDrivers.length === 0 ? (
                  <p className="py-3 text-center text-xs text-slate-500 dark:text-slate-400">
                    Tidak ada driver yang sesuai pencarian/filter.
                  </p>
                ) : (
                  <div className="space-y-2">
                    {(isCompactAllPreview ? filteredDrivers.slice(0, 4) : filteredDrivers).map((item) => {
                      const conflict = item.conflicts[0];
                      return (
                        <div
                          key={item.driver.driverId}
                          className="flex items-center justify-between gap-2 rounded-lg border border-transparent bg-[#F3F5F9] px-3 py-2 text-xs dark:border-[#29436E] dark:bg-[#152A4A]"
                        >
                          <div className="min-w-0 flex-1">
                            <p className="truncate font-semibold text-slate-900 dark:text-slate-100">
                              {item.driver.nama}
                            </p>
                            <p className="font-mono-tabular text-[11px] text-slate-500 dark:text-slate-300">
                              WA: {item.driver.noWa || '-'}
                            </p>
                            {conflict && (
                              <p className="mt-0.5 truncate text-[11px] text-blue-700 dark:text-sky-300">
                                {formatRentangJamWib(conflict.jamMulai, conflict.jamSelesai)} · {conflict.namaAset} ({conflict.tujuan})
                              </p>
                            )}
                          </div>
                          <StatusLabel status={item.status} />
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      )}
    </section>
  );
};

interface FormRoomAvailabilityPanelProps {
  tanggalMulai: string;
  tanggalSelesai: string;
  jamMulai: string;
  jamSelesai: string;
  selectedRuanganId: string;
  excludeAgendaId?: string;
  onSelectRoom: (ruanganId: string, namaRuangan: string) => void;
}

export const FormRoomAvailabilityPanel: React.FC<FormRoomAvailabilityPanelProps> = ({
  tanggalMulai,
  tanggalSelesai,
  jamMulai,
  jamSelesai,
  selectedRuanganId,
  excludeAgendaId,
  onSelectRoom,
}) => {
  const { snapshot } = usePintu();
  const rooms = useMemo(
    () =>
      getRoomAvailability(snapshot, {
        tanggalMulai,
        tanggalSelesai,
        jamMulai,
        jamSelesai,
        excludeAgendaId,
      }),
    [snapshot, tanggalMulai, tanggalSelesai, jamMulai, jamSelesai, excludeAgendaId],
  );

  if (rooms.length === 0) return null;

  const freeCount = rooms.filter((r) => r.status === 'Tersedia').length;
  const physicalCount = rooms.filter((r) => r.status !== 'Virtual' && r.status !== 'Fleksibel').length;

  return (
    <div className="rounded-xl border border-[#E5EAF1] bg-[#F3F5F9]/80 p-3.5 dark:border-[#243B61] dark:bg-[#0A162B]">
      <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1.5">
          <Building2 className="h-3.5 w-3.5 text-pintu-ink dark:text-pintu-accent-dark" />
          <span className="text-xs font-semibold text-slate-900 dark:text-slate-100">
            Ketersediaan Ruangan pada Slot Dipilih
          </span>
        </div>
        <span className="font-mono-tabular text-[11px] font-medium text-slate-600 dark:text-slate-300">
          {freeCount}/{physicalCount} ruang fisik tersedia
        </span>
      </div>

      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
        {rooms.map((item) => {
          const active = item.room.ruanganId === selectedRuanganId;
          const conflict = item.conflicts[0];
          const isBusy = item.status === 'Terpakai';
          return (
            <button
              key={item.room.ruanganId}
              type="button"
              onClick={() => onSelectRoom(item.room.ruanganId, item.room.namaRuangan)}
              className={`flex items-start justify-between gap-2 rounded-lg border px-3 py-2 text-left text-xs transition ${
                active
                  ? 'border-pintu-primary bg-white ring-1 ring-pintu-primary/30 dark:border-pintu-accent dark:bg-[#152A4A] dark:ring-pintu-accent/35'
                  : isBusy
                    ? 'border-rose-200/80 bg-rose-50/50 hover:border-rose-300 dark:border-rose-500/40 dark:bg-rose-950/35'
                    : 'border-[#E5EAF1] bg-white hover:border-slate-300 dark:border-[#29436E] dark:bg-[#0F1F38] dark:hover:border-[#36568A]'
              }`}
            >
              <div className="min-w-0 flex-1">
                <p className="truncate font-semibold text-slate-900 dark:text-slate-100">
                  {item.room.namaRuangan}
                </p>
                <p className="text-[11px] text-slate-500 dark:text-slate-300">
                  Kapasitas {item.room.kapasitas} org
                </p>
                {conflict && (
                  <p className="mt-0.5 truncate text-[10px] font-medium text-rose-700 dark:text-rose-300">
                    Dipakai {formatRentangJamWib(conflict.jamMulai, conflict.jamSelesai)}: {conflict.judul}
                  </p>
                )}
              </div>
              <StatusLabel status={item.status} />
            </button>
          );
        })}
      </div>
    </div>
  );
};

interface FormAssetAvailabilityStripProps {
  jenisAset: 'Kendaraan' | 'Peralatan';
  selectedAsetId: string;
  selectedAsetIds?: string[];
  multiSelect?: boolean;
  onlyAvailable?: boolean;
  tanggalMulai: string;
  tanggalSelesai: string;
  jamMulai: string;
  jamSelesai: string;
  onSelectAsetId: (asetId: string) => void;
  onToggleAsetId?: (asetId: string) => void;
}

export const FormAssetAvailabilityStrip: React.FC<FormAssetAvailabilityStripProps> = ({
  jenisAset,
  selectedAsetId,
  selectedAsetIds = [],
  multiSelect = false,
  onlyAvailable = false,
  tanggalMulai,
  tanggalSelesai,
  jamMulai,
  jamSelesai,
  onSelectAsetId,
  onToggleAsetId,
}) => {
  const { snapshot } = usePintu();
  const [kategoriFilter, setKategoriFilter] = useState<string>('ALL');
  const range: AvailabilityRange = { tanggalMulai, tanggalSelesai, jamMulai, jamSelesai };

  const items = useMemo(() => {
    if (jenisAset === 'Kendaraan') {
      return getVehicleAvailability(snapshot, range).map((v) => ({
        id: v.vehicle.kendaraanId,
        name: v.vehicle.merkJenis,
        meta: `${v.vehicle.nopol} · ${v.vehicle.kapasitas} org`,
        kategori: 'Kendaraan',
        status: v.status,
        conflict: v.conflicts[0],
      }));
    }
    return getEquipmentAvailability(snapshot, range).map((e) => ({
      id: e.equipment.alatId,
      name: e.equipment.namaAlat,
      meta: `${e.equipment.kode} · ${e.equipment.kategori}`,
      kategori: e.equipment.kategori,
      status: e.status,
      conflict: e.conflicts[0],
    }));
  }, [jenisAset, snapshot, tanggalMulai, tanggalSelesai, jamMulai, jamSelesai]);

  const poolItems = useMemo(() => {
    if (onlyAvailable) return items.filter((x) => x.status === 'Tersedia');
    return items;
  }, [onlyAvailable, items]);

  const equipmentCategories = useMemo(() => {
    if (jenisAset !== 'Peralatan') return [];
    const cats = Array.from(new Set(poolItems.map((x) => x.kategori).filter(Boolean)));
    return cats;
  }, [jenisAset, poolItems]);

  const activeCategory =
    jenisAset === 'Peralatan' && kategoriFilter !== 'ALL' && equipmentCategories.includes(kategoriFilter)
      ? kategoriFilter
      : 'ALL';

  const visibleItems = useMemo(() => {
    if (jenisAset !== 'Peralatan' || activeCategory === 'ALL') return poolItems;
    return poolItems.filter((x) => x.kategori === activeCategory);
  }, [jenisAset, activeCategory, poolItems]);

  const selectedItems = useMemo(() => {
    if (multiSelect) {
      const idSet = new Set(selectedAsetIds);
      return items.filter((x) => idSet.has(x.id));
    }
    return items.filter((x) => x.id === selectedAsetId);
  }, [multiSelect, selectedAsetIds, selectedAsetId, items]);

  const unavailableSelected = selectedItems.filter((x) => x.status !== 'Tersedia');
  const freeItems = items.filter((x) => x.status === 'Tersedia');

  return (
    <div className="space-y-2.5 rounded-xl border border-[#E5EAF1] bg-[#F3F5F9]/80 p-3.5 dark:border-[#243B61] dark:bg-[#0A162B]">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-xs font-semibold text-slate-900 dark:text-slate-100">
          {multiSelect
            ? 'Pilih & Cek Ketersediaan Peralatan (bisa lebih dari 1 jenis/unit)'
            : `Cek Ketersediaan ${jenisAset === 'Kendaraan' ? 'Armada' : 'Peralatan'} pada Jadwal Dipilih`}
        </span>
        <span className="font-mono-tabular text-[11px] font-medium text-slate-600 dark:text-slate-300">
          {freeItems.length}/{items.length} unit tersedia
        </span>
      </div>

      {multiSelect && equipmentCategories.length > 1 && (
        <div className="flex flex-wrap items-center gap-1.5">
          {['ALL', ...equipmentCategories].map((cat) => (
            <button
              key={cat}
              type="button"
              onClick={() => setKategoriFilter(cat)}
              className={`rounded-md px-2.5 py-1 text-[11px] font-medium transition ${
                activeCategory === cat
                  ? 'bg-pintu-primary text-pintu-on-primary'
                  : 'border border-[#E5EAF1] bg-white text-slate-600 hover:bg-slate-50 dark:border-[#29436E] dark:bg-[#152A4A] dark:text-slate-200 dark:hover:bg-[#1B355C]'
              }`}
            >
              {cat === 'ALL' ? `Semua (${poolItems.length})` : cat}
            </button>
          ))}
        </div>
      )}

      {multiSelect ? (
        selectedItems.length > 0 && (
          <div
            className={`flex items-start gap-2 rounded-lg border p-2.5 text-xs ${
              unavailableSelected.length === 0
                ? 'border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-500/40 dark:bg-emerald-950/50 dark:text-emerald-200'
                : 'border-amber-200 bg-amber-50 text-amber-800 dark:border-amber-500/40 dark:bg-amber-950/50 dark:text-amber-200'
            }`}
          >
            {unavailableSelected.length === 0 ? (
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
            ) : (
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
            )}
            <div className="min-w-0 flex-1">
              {unavailableSelected.length === 0 ? (
                <p className="font-semibold">
                  {selectedItems.length} peralatan dipilih dan seluruhnya tersedia pada jadwal ini.
                </p>
              ) : (
                <>
                  <p className="font-semibold">
                    {unavailableSelected.length} dari {selectedItems.length} peralatan terpilih sedang tidak tersedia:
                  </p>
                  <ul className="mt-1 space-y-0.5 text-[11px]">
                    {unavailableSelected.map((u) => (
                      <li key={u.id}>
                        • <span className="font-semibold">{u.name}</span> ({u.status}
                        {u.conflict
                          ? ` — bentrok ${formatRentangJamWib(u.conflict.jamMulai, u.conflict.jamSelesai)} oleh ${u.conflict.namaPemohon}`
                          : ''}
                        )
                      </li>
                    ))}
                  </ul>
                </>
              )}
            </div>
          </div>
        )
      ) : (
        selectedItems[0] && (
          <div
            className={`flex items-start gap-2 rounded-lg border p-2.5 text-xs ${
              selectedItems[0].status === 'Tersedia'
                ? 'border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-500/40 dark:bg-emerald-950/50 dark:text-emerald-200'
                : 'border-amber-200 bg-amber-50 text-amber-800 dark:border-amber-500/40 dark:bg-amber-950/50 dark:text-amber-200'
            }`}
          >
            {selectedItems[0].status === 'Tersedia' ? (
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
            ) : (
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
            )}
            <div className="min-w-0 flex-1">
              <p className="font-semibold">
                {selectedItems[0].name}: {selectedItems[0].status}
              </p>
              {selectedItems[0].conflict ? (
                <p className="mt-0.5 text-[11px]">
                  Bentrok slot {formatRentangJamWib(selectedItems[0].conflict.jamMulai, selectedItems[0].conflict.jamSelesai)} oleh{' '}
                  {selectedItems[0].conflict.namaPemohon} ({selectedItems[0].conflict.status}).
                </p>
              ) : selectedItems[0].status === 'Perawatan' || selectedItems[0].status === 'Perbaikan' ? (
                <p className="mt-0.5 text-[11px]">
                  Unit sedang dalam {selectedItems[0].status.toLowerCase()}, pilih unit lain yang berstatus Tersedia di bawah.
                </p>
              ) : null}
            </div>
          </div>
        )
      )}

      {visibleItems.length === 0 ? (
        <div className="rounded-lg border border-dashed border-[#DCE3EE] bg-white px-3 py-4 text-center text-xs text-slate-500 dark:border-[#29436E] dark:bg-[#0F1F38] dark:text-slate-300">
          Tidak ada {jenisAset === 'Kendaraan' ? 'kendaraan' : 'peralatan'} berstatus Tersedia pada jadwal yang dipilih.
        </div>
      ) : (
        <div className="grid max-h-56 grid-cols-1 gap-1.5 overflow-y-auto pr-0.5 sm:grid-cols-2">
          {visibleItems.map((item) => {
            const active = multiSelect ? selectedAsetIds.includes(item.id) : item.id === selectedAsetId;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => (multiSelect && onToggleAsetId ? onToggleAsetId(item.id) : onSelectAsetId(item.id))}
                className={`flex items-center justify-between gap-2 rounded-lg border px-2.5 py-2 text-left text-xs transition ${
                  active
                    ? 'border-pintu-primary bg-white ring-1 ring-pintu-primary/30 dark:border-pintu-accent dark:bg-[#152A4A] dark:ring-pintu-accent/35'
                    : 'border-[#E5EAF1] bg-white hover:border-slate-300 dark:border-[#29436E] dark:bg-[#0F1F38] dark:hover:border-[#36568A]'
                }`}
              >
                <div className="flex min-w-0 flex-1 items-center gap-2">
                  {multiSelect && (
                    <span
                      className={`flex h-4 w-4 shrink-0 items-center justify-center rounded border ${
                        active
                          ? 'border-pintu-primary bg-pintu-primary text-pintu-on-primary dark:border-pintu-accent dark:bg-pintu-accent dark:text-pintu-on-accent'
                          : 'border-slate-300 bg-white dark:border-[#29436E] dark:bg-[#0A162B]'
                      }`}
                    >
                      {active && <Check className="h-3 w-3" />}
                    </span>
                  )}
                  <div className="min-w-0">
                    <p className="truncate font-semibold text-slate-900 dark:text-slate-100">{item.name}</p>
                    <p className="truncate text-[10px] text-slate-500 dark:text-slate-300">{item.meta}</p>
                  </div>
                </div>
                <StatusLabel status={item.status} />
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
};

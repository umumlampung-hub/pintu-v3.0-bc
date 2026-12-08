import React, { useMemo, useState } from 'react';
import { Calendar as CalendarIcon, ChevronLeft, ChevronRight, List } from 'lucide-react';
import { PaginationControls, StatusLabel } from '../components/CommonUI';
import { usePintu } from '../context/PintuContext';
import { formatJamWib, formatRentangJamWib, formatTanggalIndo, getTodayWib, paginateList } from '../utils/formatters';

export const KalenderView: React.FC = () => {
  const { snapshot, setSelectedAgendaDetail } = usePintu();
  const today = getTodayWib();

  const [viewMode, setViewMode] = useState<'grid' | 'list'>('grid');
  const [selectedMonth, setSelectedMonth] = useState<string>(today.slice(0, 7)); // YYYY-MM
  const [selectedDate, setSelectedDate] = useState<string>(today);
  const [pimpinanFilter, setPimpinanFilter] = useState<string>('ALL');
  const [priorityFilter, setPriorityFilter] = useState<string>('ALL');
  const [page, setPage] = useState(1);

  const shiftMonth = (delta: number) => {
    const [y, m] = selectedMonth.split('-').map(Number);
    const dt = new Date(Date.UTC(y, m - 1 + delta, 1));
    const nextMonth = dt.toISOString().slice(0, 7);
    setSelectedMonth(nextMonth);
    setSelectedDate(nextMonth === today.slice(0, 7) ? today : `${nextMonth}-01`);
    setPage(1);
  };

  const monthLabel = useMemo(() => {
    const [y, m] = selectedMonth.split('-').map(Number);
    return new Intl.DateTimeFormat('id-ID', { month: 'long', year: 'numeric' }).format(
      new Date(Date.UTC(y, m - 1, 1)),
    );
  }, [selectedMonth]);

  const filteredAgendas = useMemo(() => {
    return snapshot.agenda
      .filter((a) => {
        if (!a.tanggal.startsWith(selectedMonth)) return false;
        if (pimpinanFilter !== 'ALL' && a.pimpinanId !== pimpinanFilter) return false;
        if (priorityFilter === 'Dibatalkan') return a.status === 'Dibatalkan';
        if (priorityFilter !== 'ALL') return a.prioritas === priorityFilter && a.status !== 'Dibatalkan';
        return true;
      })
      .sort((a, b) => (a.tanggal + a.jamMulai).localeCompare(b.tanggal + b.jamMulai));
  }, [snapshot.agenda, selectedMonth, pimpinanFilter, priorityFilter]);

  const paged = paginateList(filteredAgendas, page, 10);

  // Build calendar cells for selectedMonth
  const calendarCells = useMemo(() => {
    const [y, m] = selectedMonth.split('-').map(Number);
    const firstDay = new Date(Date.UTC(y, m - 1, 1));
    const daysInMonth = new Date(Date.UTC(y, m, 0)).getUTCDate();
    const startWeekday = (firstDay.getUTCDay() + 6) % 7; // Senin = 0

    const cells: Array<{ dateStr: string | null; dayNum: number | null }> = [];
    for (let i = 0; i < startWeekday; i++) cells.push({ dateStr: null, dayNum: null });
    for (let d = 1; d <= daysInMonth; d++) {
      const dd = String(d).padStart(2, '0');
      cells.push({ dateStr: `${selectedMonth}-${dd}`, dayNum: d });
    }
    while (cells.length % 7 !== 0) cells.push({ dateStr: null, dayNum: null });
    return cells;
  }, [selectedMonth]);

  const selectedDateAgendas = useMemo(() => {
    return filteredAgendas.filter((a) => a.tanggal === selectedDate);
  }, [filteredAgendas, selectedDate]);

  const getAgendaBadgeClass = (status: string, prioritas: string) => {
    if (status === 'Dibatalkan') return 'bg-slate-200 text-slate-600 dark:bg-slate-700 dark:text-slate-300';
    if (prioritas === 'Tinggi') return 'bg-rose-600 text-white';
    if (prioritas === 'Sedang') return 'bg-blue-600 text-white';
    return 'bg-emerald-600 text-white';
  };

  const getAgendaDotClass = (status: string, prioritas: string) => {
    if (status === 'Dibatalkan') return 'bg-slate-400';
    if (prioritas === 'Tinggi') return 'bg-rose-500';
    if (prioritas === 'Sedang') return 'bg-blue-500';
    return 'bg-emerald-500';
  };

  return (
    <div className="space-y-4 lg:space-y-5">
      <div className="flex flex-col gap-3 rounded-xl border border-[#E5EAF1] bg-white p-4 sm:flex-row sm:items-center sm:justify-between lg:p-5 dark:border-[#1E3557] dark:bg-[#0C1E3A]">
        <div className="min-w-0 flex-1">
          <h1 className="font-display text-lg font-bold text-slate-900 lg:text-xl dark:text-white">
            Kalender Pimpinan
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Visualisasi jadwal pimpinan bulanan dan daftar tabel terpadu
          </p>
        </div>

        <div className="flex shrink-0 items-center gap-2">
          <div className="grid w-full grid-cols-2 rounded-lg bg-[#F3F5F9] p-1 sm:flex sm:w-auto dark:bg-[#091830]">
            <button
              type="button"
              onClick={() => setViewMode('grid')}
              className={`inline-flex min-h-[36px] shrink-0 items-center justify-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium whitespace-nowrap ${
                viewMode === 'grid'
                  ? 'bg-pintu-primary text-pintu-on-primary'
                  : 'text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white'
              }`}
            >
              <CalendarIcon className="h-3.5 w-3.5 shrink-0" />
              Kalender Grid
            </button>
            <button
              type="button"
              onClick={() => setViewMode('list')}
              className={`inline-flex min-h-[36px] shrink-0 items-center justify-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium whitespace-nowrap ${
                viewMode === 'list'
                  ? 'bg-pintu-primary text-pintu-on-primary'
                  : 'text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white'
              }`}
            >
              <List className="h-3.5 w-3.5 shrink-0" />
              Daftar Tabel
            </button>
          </div>
        </div>
      </div>

      {/* Multi-Filter & Navigasi Bulan Cepat */}
      <div className="flex flex-col gap-3 rounded-xl border border-[#E5EAF1] bg-white p-3.5 lg:flex-row lg:flex-wrap lg:items-center lg:justify-between lg:p-4 dark:border-[#1E3557] dark:bg-[#0C1E3A]">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => shiftMonth(-1)}
              aria-label="Bulan sebelumnya"
              className="inline-flex h-9 items-center gap-1 rounded-lg border border-[#E5EAF1] px-2.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-[#1E3557] dark:text-slate-200 dark:hover:bg-slate-800"
            >
              <ChevronLeft className="h-4 w-4" />
              <span className="hidden sm:inline">Sebelumnya</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setSelectedMonth(today.slice(0, 7));
                setSelectedDate(today);
              }}
              className="h-9 rounded-lg bg-pintu-primary px-3 text-xs font-semibold text-pintu-on-primary hover:bg-pintu-secondary"
            >
              Hari Ini
            </button>
            <button
              type="button"
              onClick={() => shiftMonth(1)}
              aria-label="Bulan berikutnya"
              className="inline-flex h-9 items-center gap-1 rounded-lg border border-[#E5EAF1] px-2.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-[#1E3557] dark:text-slate-200 dark:hover:bg-slate-800"
            >
              <span className="hidden sm:inline">Berikutnya</span>
              <ChevronRight className="h-4 w-4" />
            </button>
          </div>
          <span className="font-display text-sm font-bold text-slate-900 lg:ml-2 dark:text-white">{monthLabel}</span>
        </div>

        <div className="grid grid-cols-1 gap-2 sm:grid-cols-3 lg:flex lg:flex-wrap lg:items-center">
          <input
            type="month"
            value={selectedMonth}
            onChange={(e) => {
              const val = e.target.value;
              setSelectedMonth(val);
              if (val) setSelectedDate(val === today.slice(0, 7) ? today : `${val}-01`);
            }}
            className="h-9 w-full rounded-lg border border-[#E5EAF1] bg-white px-2.5 text-xs text-slate-900 lg:w-auto dark:border-[#1E3557] dark:bg-[#091830] dark:text-white"
          />
          <select
            value={pimpinanFilter}
            onChange={(e) => setPimpinanFilter(e.target.value)}
            className="h-9 w-full rounded-lg border border-[#E5EAF1] bg-white px-2.5 text-xs text-slate-900 lg:w-auto dark:border-[#1E3557] dark:bg-[#091830] dark:text-white"
          >
            <option value="ALL">Semua Pimpinan</option>
            {snapshot.unitKerja.map((u) => (
              <option key={u.unitId} value={u.unitId}>
                {u.namaPimpinan} ({u.kodeUnit})
              </option>
            ))}
          </select>
          <select
            value={priorityFilter}
            onChange={(e) => setPriorityFilter(e.target.value)}
            className="h-9 w-full rounded-lg border border-[#E5EAF1] bg-white px-2.5 text-xs text-slate-900 lg:w-auto dark:border-[#1E3557] dark:bg-[#091830] dark:text-white"
          >
            <option value="ALL">Semua Prioritas</option>
            <option value="Tinggi">Prioritas Tinggi (Merah)</option>
            <option value="Sedang">Prioritas Sedang (Biru)</option>
            <option value="Rendah">Prioritas Rendah (Hijau)</option>
            <option value="Dibatalkan">Dibatalkan (Abu-abu)</option>
          </select>
        </div>
      </div>

      {viewMode === 'grid' ? (
        <>
          {/* Mobile 1:1 Aspect-Ratio Calendar Grid + Selected Day Agenda Panel */}
          <div className="space-y-4 md:hidden">
            <div className="overflow-hidden rounded-2xl border border-[#E5EAF1] bg-white shadow-xs dark:border-[#1E3557] dark:bg-[#0C1E3A]">
              <div className="grid grid-cols-7 border-b border-[#E5EAF1] bg-[#F3F5F9] text-center text-[11px] font-semibold text-slate-600 dark:border-[#1E3557] dark:bg-[#091830] dark:text-slate-300">
                {['Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab', 'Min'].map((day) => (
                  <div key={day} className="py-2">
                    {day}
                  </div>
                ))}
              </div>
              <div className="grid grid-cols-7 gap-px bg-[#E5EAF1] dark:bg-[#1E3557]">
                {calendarCells.map((cell, idx) => {
                  const dayAgendas = cell.dateStr
                    ? filteredAgendas.filter((a) => a.tanggal === cell.dateStr)
                    : [];
                  const isToday = cell.dateStr === today;
                  const isSelected = Boolean(cell.dateStr && cell.dateStr === selectedDate);

                  if (!cell.dateStr || !cell.dayNum) {
                    return (
                      <div
                        key={idx}
                        className="aspect-square bg-slate-50/75 dark:bg-[#081529]"
                      />
                    );
                  }

                  return (
                    <button
                      key={idx}
                      type="button"
                      onClick={() => setSelectedDate(cell.dateStr!)}
                      className={`relative flex aspect-square flex-col items-center justify-between p-1.5 text-center transition ${
                        isSelected
                          ? 'bg-pintu-primary/10 ring-2 ring-inset ring-pintu-primary dark:bg-pintu-accent/15 dark:ring-pintu-accent'
                          : isToday
                            ? 'bg-amber-50/70 dark:bg-amber-950/25'
                            : 'bg-white active:bg-slate-50 dark:bg-[#0C1E3A] dark:active:bg-slate-800/60'
                      }`}
                    >
                      <span
                        className={`font-mono-tabular inline-flex h-6 w-6 items-center justify-center rounded-full text-xs font-semibold ${
                          isToday
                            ? 'bg-pintu-primary text-pintu-accent'
                            : isSelected
                              ? 'text-pintu-ink dark:text-pintu-accent-dark'
                              : 'text-slate-800 dark:text-slate-200'
                        }`}
                      >
                        {cell.dayNum}
                      </span>

                      <div className="flex h-3.5 items-center justify-center gap-1">
                        {dayAgendas.slice(0, 3).map((ag) => (
                          <span
                            key={ag.agendaId}
                            className={`h-1.5 w-1.5 rounded-full ${getAgendaDotClass(ag.status, ag.prioritas)}`}
                          />
                        ))}
                        {dayAgendas.length > 3 && (
                          <span className="font-mono-tabular text-[9px] font-bold text-pintu-ink dark:text-pintu-accent-dark">
                            +{dayAgendas.length - 3}
                          </span>
                        )}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Selected Day Agenda Details on Mobile */}
            <div className="rounded-2xl border border-[#E5EAF1] bg-white p-4 shadow-xs dark:border-[#1E3557] dark:bg-[#0C1E3A]">
              <div className="mb-3 flex items-center justify-between gap-2">
                <div>
                  <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-600 dark:text-slate-400">
                    Agenda Tanggal Terpilih
                  </p>
                  <h2 className="font-display text-sm font-bold text-slate-900 dark:text-white">
                    {formatTanggalIndo(selectedDate, true)}
                  </h2>
                </div>
                <span className="font-mono-tabular rounded-lg bg-[#F3F5F9] px-2.5 py-1 text-xs font-bold text-pintu-ink dark:bg-[#091830] dark:text-pintu-accent-dark">
                  {selectedDateAgendas.length} agenda
                </span>
              </div>

              {selectedDateAgendas.length === 0 ? (
                <p className="rounded-xl bg-[#F3F5F9] px-3 py-5 text-center text-xs text-slate-500 dark:bg-[#091830] dark:text-slate-400">
                  Tidak ada agenda terjadwal pada tanggal ini.
                </p>
              ) : (
                <div className="space-y-2.5">
                  {selectedDateAgendas.map((ag) => (
                    <button
                      key={ag.agendaId}
                      type="button"
                      onClick={() => setSelectedAgendaDetail(ag)}
                      className="flex w-full items-start justify-between gap-3 rounded-xl border border-[#E5EAF1] bg-[#F8FAFC] p-3 text-left transition active:scale-[0.99] dark:border-[#1E3557] dark:bg-[#091830]"
                    >
                      <div className="min-w-0 flex-1 space-y-1">
                        <div className="flex items-center gap-2">
                          <span
                            className={`h-2 w-2 shrink-0 rounded-full ${getAgendaDotClass(ag.status, ag.prioritas)}`}
                          />
                          <span className="font-mono-tabular text-[11px] font-semibold text-pintu-ink dark:text-pintu-accent-dark">
                            {formatRentangJamWib(ag.jamMulai, ag.jamSelesai)}
                          </span>
                        </div>
                        <p className="text-xs font-bold leading-snug text-slate-900 dark:text-white">
                          {ag.judul}
                        </p>
                        <p className="truncate text-[11px] text-slate-500 dark:text-slate-400">
                          {ag.namaPimpinan} · {ag.lokasi}
                        </p>
                      </div>
                      <StatusLabel status={ag.status} />
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* Desktop Calendar Grid */}
          <div className="hidden overflow-hidden rounded-xl border border-[#E5EAF1] bg-white md:block dark:border-[#1E3557] dark:bg-[#0C1E3A]">
            <div className="grid grid-cols-7 border-b border-[#E5EAF1] bg-[#F3F5F9] text-center text-xs font-semibold text-slate-600 dark:border-[#1E3557] dark:bg-[#091830] dark:text-slate-300">
              {['Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab', 'Min'].map((day) => (
                <div key={day} className="py-2.5">
                  {day}
                </div>
              ))}
            </div>
            <div className="grid grid-cols-7 divide-x divide-y divide-[#E5EAF1] dark:divide-[#1E3557]">
              {calendarCells.map((cell, idx) => {
                const dayAgendas = cell.dateStr
                  ? filteredAgendas.filter((a) => a.tanggal === cell.dateStr)
                  : [];
                const isToday = cell.dateStr === today;
                return (
                  <div
                    key={idx}
                    className={`min-h-[115px] p-2 ${
                      cell.dateStr
                        ? isToday
                          ? 'bg-amber-50/50 dark:bg-amber-950/20'
                          : 'bg-white dark:bg-[#0C1E3A]'
                        : 'bg-slate-50/60 dark:bg-[#081529]'
                    }`}
                  >
                    {cell.dayNum && (
                      <div className="mb-1 flex items-center justify-between">
                        <span
                          className={`font-mono-tabular inline-flex h-6 w-6 items-center justify-center rounded-full text-xs font-semibold ${
                            isToday ? 'bg-pintu-primary text-pintu-accent' : 'text-slate-700 dark:text-slate-300'
                          }`}
                        >
                          {cell.dayNum}
                        </span>
                        {dayAgendas.length > 0 && (
                          <span className="font-mono-tabular text-[10px] text-slate-600 dark:text-slate-400">{dayAgendas.length}</span>
                        )}
                      </div>
                    )}
                    <div className="space-y-1">
                      {dayAgendas.slice(0, 3).map((ag) => (
                        <button
                          key={ag.agendaId}
                          type="button"
                          onClick={() => setSelectedAgendaDetail(ag)}
                          className={`block w-full truncate rounded px-1.5 py-0.5 text-left text-[10px] font-medium transition hover:opacity-90 ${getAgendaBadgeClass(
                            ag.status,
                            ag.prioritas,
                          )}`}
                          title={`${formatRentangJamWib(ag.jamMulai, ag.jamSelesai)} · ${ag.judul}`}
                        >
                          {formatJamWib(ag.jamMulai)} {ag.judul}
                        </button>
                      ))}
                      {dayAgendas.length > 3 && (
                        <button
                          type="button"
                          onClick={() => setViewMode('list')}
                          className="text-[10px] font-medium text-pintu-ink hover:underline dark:text-pintu-accent-dark"
                        >
                          +{dayAgendas.length - 3} lainnya
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </>
      ) : (
        <div className="rounded-xl border border-[#E5EAF1] bg-white p-5 dark:border-[#1E3557] dark:bg-[#0C1E3A]">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-[#E5EAF1] text-slate-500 dark:border-[#1E3557] dark:text-slate-400">
                  <th className="py-2.5 pr-4 font-medium">Tanggal</th>
                  <th className="py-2.5 pr-4 font-medium">Waktu</th>
                  <th className="py-2.5 pr-4 font-medium">Judul Agenda</th>
                  <th className="py-2.5 pr-4 font-medium">Pimpinan</th>
                  <th className="py-2.5 pr-4 font-medium">Lokasi</th>
                  <th className="py-2.5 pr-4 font-medium">Prioritas</th>
                  <th className="py-2.5 font-medium">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E5EAF1] dark:divide-[#1E3557]">
                {paged.rows.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="py-8 text-center text-slate-500">
                      Tidak ada agenda sesuai filter bulan ini.
                    </td>
                  </tr>
                ) : (
                  paged.rows.map((ag) => (
                    <tr
                      key={ag.agendaId}
                      onClick={() => setSelectedAgendaDetail(ag)}
                      className="cursor-pointer hover:bg-slate-50 dark:hover:bg-slate-800/40"
                    >
                      <td className="font-mono-tabular whitespace-nowrap py-3 pr-4 text-slate-700 dark:text-slate-200">{formatTanggalIndo(ag.tanggal)}</td>
                      <td className="font-mono-tabular whitespace-nowrap py-3 pr-4 text-slate-700 dark:text-slate-300">
                        {formatRentangJamWib(ag.jamMulai, ag.jamSelesai)}
                      </td>
                      <td className="py-3 pr-4 font-medium text-slate-900 dark:text-white">{ag.judul}</td>
                      <td className="py-3 pr-4 text-slate-700 dark:text-slate-300">{ag.namaPimpinan}</td>
                      <td className="py-3 pr-4 text-slate-700 dark:text-slate-300">{ag.lokasi}</td>
                      <td className="py-3 pr-4">
                        <StatusLabel status={ag.prioritas} />
                      </td>
                      <td className="py-3">
                        <StatusLabel status={ag.status} />
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
          <PaginationControls
            page={paged.safePage}
            totalPages={paged.totalPages}
            totalItems={filteredAgendas.length}
            onPageChange={setPage}
          />
        </div>
      )}
    </div>
  );
};

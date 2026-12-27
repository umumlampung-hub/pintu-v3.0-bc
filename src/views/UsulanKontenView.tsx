import React, { useMemo, useState } from 'react';
import {
  AlertCircle,
  CalendarDays,
  ExternalLink,
  Link2,
  Pencil,
  Plus,
  Search,
  Send,
  Trash2,
} from 'lucide-react';
import { ModalShell, PaginationControls } from '../components/CommonUI';
import { usePintu } from '../context/PintuContext';
import type { KontenChannel, KontenRencanaRecord, KontenStatus } from '../types/pintu';
import { formatTanggalIndo, getTodayWib, paginateList } from '../utils/formatters';
import { KONTEN_CHANNELS, KONTEN_STATUSES, sanitizeMediaHttpUrl } from '../utils/mediaAnalysis';
import { canProposeKonten, isAgendaInUserUnit } from '../utils/rbac';

const STATUS_DOT_CLASS: Record<KontenStatus, string> = {
  Usulan: 'bg-indigo-500 dark:bg-indigo-400',
  'Perlu Revisi': 'bg-rose-500 dark:bg-rose-400',
  Rencana: 'bg-slate-400 dark:bg-slate-500',
  Produksi: 'bg-sky-500 dark:bg-sky-400',
  Review: 'bg-amber-500 dark:bg-amber-400',
  Tayang: 'bg-emerald-500 dark:bg-emerald-400',
};

const STATUS_TEXT_CLASS: Record<KontenStatus, string> = {
  Usulan: 'text-indigo-700 dark:text-indigo-300',
  'Perlu Revisi': 'text-rose-700 dark:text-rose-300',
  Rencana: 'text-slate-600 dark:text-slate-300',
  Produksi: 'text-sky-700 dark:text-sky-300',
  Review: 'text-amber-700 dark:text-amber-300',
  Tayang: 'text-emerald-700 dark:text-emerald-300',
};

export const UsulanKontenView: React.FC = () => {
  const { snapshot, currentUser, performAction, notify } = usePintu();
  const allowed = canProposeKonten(currentUser);
  const todayWib = getTodayWib();

  const myProposals = useMemo(() => {
    const all = snapshot.config.kontenRencanaRecords || [];
    const uid = currentUser?.userId;
    return all
      .filter((k) => !uid || k.pengusulUserId === uid)
      .sort((a, b) => (b.updatedAt || b.tanggalRencana).localeCompare(a.updatedAt || a.tanggalRencana));
  }, [snapshot.config.kontenRencanaRecords, currentUser?.userId]);

  const agendaList = useMemo(() => {
    const items = snapshot.agenda || [];
    return [...items]
      .filter(
        (a) =>
          a.agendaId &&
          a.judul &&
          isAgendaInUserUnit(a, currentUser, snapshot.unitKerja || []),
      )
      .sort((a, b) => b.tanggal.localeCompare(a.tanggal))
      .slice(0, 60);
  }, [snapshot.agenda, snapshot.unitKerja, currentUser]);

  const agendaById = useMemo(() => {
    const map = new Map<string, { judul: string; tanggal: string }>();
    for (const a of snapshot.agenda || []) {
      map.set(a.agendaId, { judul: a.judul, tanggal: a.tanggal });
    }
    return map;
  }, [snapshot.agenda]);

  const counts = useMemo(() => {
    let usulan = 0;
    let revisi = 0;
    let diproses = 0;
    let tayang = 0;
    for (const k of myProposals) {
      if (k.status === 'Usulan') usulan += 1;
      else if (k.status === 'Perlu Revisi') revisi += 1;
      else if (k.status === 'Tayang') tayang += 1;
      else diproses += 1;
    }
    return { usulan, revisi, diproses, tayang };
  }, [myProposals]);

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'Semua' | KontenStatus>('Semua');
  const [page, setPage] = useState(1);

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<KontenRencanaRecord | null>(null);
  const [deleting, setDeleting] = useState<KontenRencanaRecord | null>(null);

  const [judul, setJudul] = useState('');
  const [kanal, setKanal] = useState<KontenChannel>('Instagram');
  const [tanggalRencana, setTanggalRencana] = useState(todayWib);
  const [tautanBahan, setTautanBahan] = useState('');
  const [catatan, setCatatan] = useState('');
  const [linkedAgendaId, setLinkedAgendaId] = useState('');
  const [saving, setSaving] = useState(false);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return myProposals.filter((k) => {
      if (statusFilter !== 'Semua' && k.status !== statusFilter) return false;
      if (!q) return true;
      const ag = k.linkedAgendaId ? agendaById.get(k.linkedAgendaId) : undefined;
      return (
        k.judul.toLowerCase().includes(q) ||
        k.kanal.toLowerCase().includes(q) ||
        (k.catatan || '').toLowerCase().includes(q) ||
        (ag?.judul || '').toLowerCase().includes(q)
      );
    });
  }, [myProposals, search, statusFilter, agendaById]);

  const paginated = useMemo(() => paginateList(filtered, page, 8), [filtered, page]);

  const openCreateModal = () => {
    setEditing(null);
    setJudul('');
    setKanal('Instagram');
    setTanggalRencana(todayWib);
    setTautanBahan('');
    setCatatan('');
    setLinkedAgendaId('');
    setModalOpen(true);
  };

  const openEditModal = (item: KontenRencanaRecord) => {
    setEditing(item);
    setJudul(item.judul);
    setKanal(item.kanal);
    setTanggalRencana(item.tanggalRencana);
    setTautanBahan(item.tautanBahan || '');
    setCatatan(item.catatan || '');
    setLinkedAgendaId(item.linkedAgendaId || '');
    setModalOpen(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanJudul = judul.trim();
    if (!cleanJudul || !tanggalRencana) {
      notify('error', 'Judul konten dan usulan tanggal tayang wajib diisi.');
      return;
    }
    const rawBahan = tautanBahan.trim();
    const cleanBahan = rawBahan ? sanitizeMediaHttpUrl(rawBahan) : '';
    if (rawBahan && !cleanBahan) {
      notify('error', 'Tautan bahan konten harus diawali https:// atau http:// yang valid.');
      return;
    }

    setSaving(true);
    try {
      await performAction('submitKontenUsulan', {
        ...(editing ? { id: editing.id } : {}),
        judul: cleanJudul,
        kanal,
        tanggalRencana,
        tautanBahan: cleanBahan,
        catatan: catatan.trim(),
        linkedAgendaId: linkedAgendaId.trim(),
      });
      notify(
        'success',
        editing
          ? 'Usulan konten diperbarui dan dikirim ulang ke Pelaksana TURT.'
          : 'Usulan konten berhasil dikirim ke Pelaksana TURT.',
      );
      setModalOpen(false);
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Gagal mengirim usulan konten.');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!deleting) return;
    setSaving(true);
    try {
      await performAction('deleteKontenUsulan', { id: deleting.id });
      notify('success', 'Usulan konten berhasil dihapus.');
      setDeleting(null);
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Gagal menghapus usulan konten.');
    } finally {
      setSaving(false);
    }
  };

  if (!allowed) {
    return (
      <div className="rounded-2xl border border-[#E5EAF1] bg-white p-6 text-sm text-slate-600 dark:border-[#243B61] dark:bg-[#0F1F38] dark:text-slate-300">
        Menu <strong>Usulan Konten Medsos</strong> hanya dapat diakses oleh role{' '}
        <strong>Sekretaris Pimpinan Tingkat 2</strong>.
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {/* Header halaman */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="font-display text-xl font-bold text-slate-900 dark:text-white">
            Usulan Konten Medsos
          </h1>
          <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
            Ajukan ide konten beserta tautan bahan (Google Drive, SharePoint, atau Canva) kepada Pelaksana TURT.
          </p>
        </div>

        <button
          type="button"
          onClick={openCreateModal}
          className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl bg-pintu-primary px-4 text-xs font-semibold text-pintu-on-primary transition hover:bg-pintu-secondary sm:min-h-[38px]"
        >
          <Plus className="h-4 w-4" />
          Usulkan Konten
        </button>
      </div>

      {/* Ringkasan KPI singkat */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <div className="rounded-2xl border border-[#E5EAF1] bg-white p-4 dark:border-[#243B61] dark:bg-[#0F1F38]">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Menunggu Tinjauan</p>
          <p className="font-mono-tabular mt-1 text-2xl font-bold text-indigo-700 dark:text-indigo-300">
            {counts.usulan}
          </p>
        </div>
        <div className="rounded-2xl border border-[#E5EAF1] bg-white p-4 dark:border-[#243B61] dark:bg-[#0F1F38]">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Perlu Revisi</p>
          <p className="font-mono-tabular mt-1 text-2xl font-bold text-rose-700 dark:text-rose-300">
            {counts.revisi}
          </p>
        </div>
        <div className="rounded-2xl border border-[#E5EAF1] bg-white p-4 dark:border-[#243B61] dark:bg-[#0F1F38]">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Diproses TURT</p>
          <p className="font-mono-tabular mt-1 text-2xl font-bold text-sky-700 dark:text-sky-300">
            {counts.diproses}
          </p>
        </div>
        <div className="rounded-2xl border border-[#E5EAF1] bg-white p-4 dark:border-[#243B61] dark:bg-[#0F1F38]">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Sudah Tayang</p>
          <p className="font-mono-tabular mt-1 text-2xl font-bold text-emerald-700 dark:text-emerald-300">
            {counts.tayang}
          </p>
        </div>
      </div>

      {/* Daftar usulan */}
      <section className="overflow-hidden rounded-2xl border border-[#E5EAF1] bg-white dark:border-[#243B61] dark:bg-[#0F1F38]">
        <div className="flex flex-col gap-2.5 border-b border-[#E5EAF1] p-4 sm:flex-row sm:items-center dark:border-[#243B61]">
          <div className="relative min-w-0 flex-1">
            <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
              placeholder="Cari judul konten, kanal, atau draft caption..."
              className="min-h-[42px] w-full rounded-xl border border-[#E5EAF1] bg-[#F8FAFC] pr-3 pl-9 text-xs text-slate-900 placeholder:text-slate-400 focus:border-pintu-primary focus:outline-none sm:min-h-[38px] dark:border-[#243B61] dark:bg-[#0A162B] dark:text-slate-100"
            />
          </div>
          <select
            value={statusFilter}
            onChange={(e) => {
              setStatusFilter(e.target.value as 'Semua' | KontenStatus);
              setPage(1);
            }}
            aria-label="Filter status usulan"
            className="min-h-[42px] rounded-xl border border-[#E5EAF1] bg-white px-3 text-xs text-slate-900 sm:min-h-[38px] dark:border-[#243B61] dark:bg-[#0A162B] dark:text-slate-100"
          >
            <option value="Semua">Semua Status</option>
            {KONTEN_STATUSES.map((st) => (
              <option key={st} value={st}>
                {st}
              </option>
            ))}
          </select>
        </div>

        {paginated.rows.length === 0 ? (
          <div className="flex flex-col items-center gap-2.5 px-4 py-12 text-center">
            <Send className="h-7 w-7 text-slate-300 dark:text-slate-600" />
            <p className="text-xs text-slate-600 dark:text-slate-300">
              {myProposals.length === 0
                ? 'Belum ada usulan konten yang Anda ajukan.'
                : 'Tidak ada usulan konten yang sesuai pencarian atau filter.'}
            </p>
            {myProposals.length === 0 && (
              <button
                type="button"
                onClick={openCreateModal}
                className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl bg-pintu-primary px-4 text-xs font-semibold text-pintu-on-primary transition hover:bg-pintu-secondary"
              >
                <Plus className="h-3.5 w-3.5" />
                Buat Usulan Pertama
              </button>
            )}
          </div>
        ) : (
          <div className="divide-y divide-[#E5EAF1] dark:divide-[#243B61]">
            {paginated.rows.map((k) => {
              const safeBahan = sanitizeMediaHttpUrl(k.tautanBahan);
              const safePub = sanitizeMediaHttpUrl(k.tautanPublikasi);
              const linkedAgenda = k.linkedAgendaId ? agendaById.get(k.linkedAgendaId) : undefined;
              const isEditable = k.status === 'Usulan' || k.status === 'Perlu Revisi';

              return (
                <div
                  key={k.id}
                  className="flex flex-col gap-3 px-4 py-4 sm:flex-row sm:items-start sm:justify-between sm:px-5"
                >
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                      <span className="inline-flex items-center gap-1.5 font-semibold">
                        <span className={`h-2 w-2 rounded-full ${STATUS_DOT_CLASS[k.status]}`} />
                        <span className={STATUS_TEXT_CLASS[k.status]}>{k.status}</span>
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className="inline-flex items-center gap-1 font-mono-tabular">
                        <CalendarDays className="h-3 w-3" />
                        {formatTanggalIndo(k.tanggalRencana)}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className="font-medium text-slate-700 dark:text-slate-200">{k.kanal}</span>
                    </div>

                    <p className="text-sm font-semibold leading-snug text-slate-900 dark:text-slate-100">
                      {k.judul}
                    </p>

                    {linkedAgenda && (
                      <p className="text-[11px] text-slate-500 dark:text-slate-400">
                        Agenda: <span className="font-medium text-slate-700 dark:text-slate-300">{linkedAgenda.judul}</span> ({formatTanggalIndo(linkedAgenda.tanggal)})
                      </p>
                    )}

                    {k.catatan && (
                      <p className="line-clamp-2 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
                        {k.catatan}
                      </p>
                    )}

                    {k.catatanRevisi && (
                      <div className="mt-2 flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-800 dark:border-rose-900/60 dark:bg-rose-950/40 dark:text-rose-200">
                        <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600 dark:text-rose-400" />
                        <div className="min-w-0">
                          <span className="font-semibold">Catatan Revisi TURT: </span>
                          <span>{k.catatanRevisi}</span>
                        </div>
                      </div>
                    )}
                  </div>

                  <div className="flex shrink-0 flex-wrap items-center gap-1.5 sm:justify-end">
                    {safeBahan && (
                      <a
                        href={safeBahan}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-[#E5EAF1] bg-white px-3 text-xs font-medium text-slate-700 transition hover:bg-slate-50 sm:min-h-[34px] dark:border-[#243B61] dark:bg-[#152A4A] dark:text-slate-200"
                      >
                        <Link2 className="h-3.5 w-3.5" />
                        Buka Bahan
                      </a>
                    )}
                    {safePub && (
                      <a
                        href={safePub}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-emerald-200 bg-emerald-50 px-3 text-xs font-semibold text-emerald-700 transition hover:bg-emerald-100 sm:min-h-[34px] dark:border-emerald-900/60 dark:bg-emerald-950/40 dark:text-emerald-300"
                      >
                        <ExternalLink className="h-3.5 w-3.5" />
                        Lihat Publikasi
                      </a>
                    )}
                    {isEditable ? (
                      <>
                        <button
                          type="button"
                          onClick={() => openEditModal(k)}
                          className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-[#E5EAF1] bg-white px-3 text-xs font-semibold text-slate-700 transition hover:bg-slate-50 sm:min-h-[34px] dark:border-[#243B61] dark:bg-[#152A4A] dark:text-slate-200"
                        >
                          <Pencil className="h-3.5 w-3.5" />
                          {k.status === 'Perlu Revisi' ? 'Revisi & Kirim' : 'Ubah'}
                        </button>
                        <button
                          type="button"
                          onClick={() => setDeleting(k)}
                          aria-label="Hapus usulan konten"
                          className="inline-flex min-h-[40px] min-w-[40px] items-center justify-center rounded-xl border border-[#E5EAF1] bg-white text-rose-600 transition hover:bg-rose-50 sm:min-h-[34px] sm:min-w-[34px] dark:border-[#243B61] dark:bg-[#152A4A] dark:text-rose-400"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </>
                    ) : (
                      <span className="px-2 text-[11px] font-medium text-slate-400 dark:text-slate-500">
                        {k.status === 'Tayang' ? 'Selesai tayang' : 'Diproses TURT'}
                      </span>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {paginated.totalPages > 1 && (
          <div className="border-t border-[#E5EAF1] px-4 py-3 dark:border-[#243B61]">
            <PaginationControls
              page={paginated.safePage}
              totalPages={paginated.totalPages}
              totalItems={filtered.length}
              pageSize={8}
              onPageChange={setPage}
            />
          </div>
        )}
      </section>

      {/* MODAL FORM USULAN KONTEN */}
      <ModalShell
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={
          editing
            ? editing.status === 'Perlu Revisi'
              ? 'Perbaiki & Kirim Ulang Usulan'
              : 'Ubah Usulan Konten'
            : 'Usulkan Konten Medsos Baru'
        }
        subtitle="Pelaksana TURT akan menerima notifikasi otomatis untuk meninjau dan menjadwalkan konten ini."
        maxWidthClass="max-w-2xl"
      >
        <form onSubmit={handleSubmit} className="space-y-4">
          {editing?.catatanRevisi && (
            <div className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2.5 text-xs text-rose-800 dark:border-rose-900/60 dark:bg-rose-950/40 dark:text-rose-200">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600 dark:text-rose-400" />
              <div>
                <p className="font-semibold">Catatan Revisi dari Pelaksana TURT:</p>
                <p className="mt-0.5">{editing.catatanRevisi}</p>
              </div>
            </div>
          )}

          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-200">
              Judul / Tema Konten <span className="text-rose-500">*</span>
            </label>
            <input
              type="text"
              required
              maxLength={240}
              value={judul}
              onChange={(e) => setJudul(e.target.value)}
              placeholder="Contoh: Dokumentasi Kunjungan Kerja Kepala Bidang ke KPPN"
              className="min-h-[44px] w-full rounded-xl border border-[#E5EAF1] bg-white px-3 text-sm text-slate-900 sm:min-h-[42px] dark:border-[#243B61] dark:bg-[#0A162B] dark:text-white"
            />
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-200">
                Kanal Target
              </label>
              <select
                value={kanal}
                onChange={(e) => setKanal(e.target.value as KontenChannel)}
                className="min-h-[44px] w-full rounded-xl border border-[#E5EAF1] bg-white px-3 text-sm text-slate-900 sm:min-h-[42px] dark:border-[#243B61] dark:bg-[#0A162B] dark:text-white"
              >
                {KONTEN_CHANNELS.map((ch) => (
                  <option key={ch} value={ch}>
                    {ch}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-200">
                Usulan Tanggal Tayang <span className="text-rose-500">*</span>
              </label>
              <input
                type="date"
                required
                value={tanggalRencana}
                onChange={(e) => setTanggalRencana(e.target.value)}
                className="min-h-[44px] w-full rounded-xl border border-[#E5EAF1] bg-white px-3 text-sm text-slate-900 sm:min-h-[42px] dark:border-[#243B61] dark:bg-[#0A162B] dark:text-white"
              />
            </div>
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-200">
              Tautan Bahan (Google Drive / SharePoint / Canva)
            </label>
            <input
              type="url"
              value={tautanBahan}
              onChange={(e) => setTautanBahan(e.target.value)}
              placeholder="https://drive.google.com/drive/folders/..."
              className="min-h-[44px] w-full rounded-xl border border-[#E5EAF1] bg-white px-3 text-sm text-slate-900 sm:min-h-[42px] dark:border-[#243B61] dark:bg-[#0A162B] dark:text-white"
            />
            <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
              Pastikan akses tautan disetel agar dapat dibuka oleh Pelaksana TURT.
            </p>
          </div>

          {agendaList.length > 0 && (
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-200">
                Tautkan ke Agenda Pimpinan (Opsional)
              </label>
              <select
                value={linkedAgendaId}
                onChange={(e) => setLinkedAgendaId(e.target.value)}
                className="min-h-[44px] w-full rounded-xl border border-[#E5EAF1] bg-white px-3 text-xs text-slate-900 sm:min-h-[42px] dark:border-[#243B61] dark:bg-[#0A162B] dark:text-white"
              >
                <option value="">-- Tidak tertaut ke agenda tertentu --</option>
                {agendaList.map((a) => (
                  <option key={a.agendaId} value={a.agendaId}>
                    {formatTanggalIndo(a.tanggal)} · {a.judul.slice(0, 72)}
                  </option>
                ))}
              </select>
            </div>
          )}

          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-200">
              Draft Caption / Pesan Utama
            </label>
            <textarea
              rows={4}
              maxLength={1500}
              value={catatan}
              onChange={(e) => setCatatan(e.target.value)}
              placeholder="Tuliskan pesan utama, poin penting kegiatan, narasumber, atau usulan caption media sosial..."
              className="w-full rounded-xl border border-[#E5EAF1] bg-white px-3 py-2.5 text-sm text-slate-900 dark:border-[#243B61] dark:bg-[#0A162B] dark:text-white"
            />
            <p className="mt-1 text-right font-mono-tabular text-[11px] text-slate-400">
              {catatan.length}/1500
            </p>
          </div>

          <div className="flex flex-col-reverse gap-2 border-t border-[#E5EAF1] pt-3 sm:flex-row sm:justify-end dark:border-[#243B61]">
            <button
              type="button"
              onClick={() => setModalOpen(false)}
              className="min-h-[44px] rounded-xl border border-[#E5EAF1] px-4 text-xs font-semibold text-slate-700 hover:bg-slate-50 sm:min-h-[40px] dark:border-[#243B61] dark:text-slate-200 dark:hover:bg-slate-800"
            >
              Batal
            </button>
            <button
              type="submit"
              disabled={saving}
              className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl bg-pintu-primary px-4 text-xs font-semibold text-pintu-on-primary transition hover:bg-pintu-secondary disabled:opacity-60 sm:min-h-[40px]"
            >
              <Send className="h-3.5 w-3.5" />
              {saving ? 'Mengirim...' : editing ? 'Kirim Ulang Usulan' : 'Kirim Usulan'}
            </button>
          </div>
        </form>
      </ModalShell>

      {/* KONFIRMASI HAPUS USULAN */}
      <ModalShell
        open={Boolean(deleting)}
        onClose={() => setDeleting(null)}
        title="Hapus Usulan Konten"
        subtitle={deleting?.judul}
        maxWidthClass="max-w-md"
      >
        <div className="space-y-4">
          <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-300">
            Usulan konten ini akan dihapus permanen dan tidak lagi muncul di antrean Pelaksana TURT.
          </p>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setDeleting(null)}
              className="min-h-[42px] rounded-xl border border-[#E5EAF1] px-4 text-xs font-semibold text-slate-700 sm:min-h-[38px] dark:border-[#243B61] dark:text-slate-200"
            >
              Batal
            </button>
            <button
              type="button"
              disabled={saving}
              onClick={handleDelete}
              className="min-h-[42px] rounded-xl bg-rose-600 px-4 text-xs font-semibold text-white hover:bg-rose-700 disabled:opacity-60 sm:min-h-[38px]"
            >
              {saving ? 'Menghapus...' : 'Hapus'}
            </button>
          </div>
        </div>
      </ModalShell>
    </div>
  );
};

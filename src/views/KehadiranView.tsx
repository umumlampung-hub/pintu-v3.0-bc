import React, { Suspense, useEffect, useMemo, useState } from 'react';
import { Briefcase, CheckCircle2, Clock, FileSpreadsheet, Plus, UserCheck } from 'lucide-react';
import { MenuLoadingFallback, ModalShell, PaginationControls, StatusLabel } from '../components/CommonUI';
import { usePintu } from '../context/PintuContext';

const PegawaiManagerSection = React.lazy(() =>
  import('../components/PegawaiManagerSection').then((m) => ({ default: m.PegawaiManagerSection })),
);
import { formatRentangJamWib, formatTanggalIndo, getTodayWib, paginateList } from '../utils/formatters';
import { canAccessMenu, hasRole } from '../utils/rbac';

const MAX_DOC_FILE_BYTES = 3 * 1024 * 1024;

function calcDurationHours(jamMulai: string, jamSelesai: string): number {
  const [h1, m1] = jamMulai.split(':').map(Number);
  const [h2, m2] = jamSelesai.split(':').map(Number);
  const diff = ((h2 || 0) * 60 + (m2 || 0)) - ((h1 || 0) * 60 + (m1 || 0));
  return diff > 0 ? Number((diff / 60).toFixed(2)) : 0;
}

export const KehadiranView: React.FC<{ mode: 'cuti' | 'plh' | 'lembur' | 'pegawai' }> = ({ mode }) => {
  const { snapshot, currentUser, performAction, notify, setActiveMenu } = usePintu();
  const today = getTodayWib();

  const [page, setPage] = useState(1);
  const [formOpen, setFormOpen] = useState(false);

  // Cuti/DL form (referensi dari Database Pegawai)
  const [pegawaiId, setPegawaiId] = useState(snapshot.dataPegawai?.[0]?.pegawaiId || '');
  const [jenisAbsen, setJenisAbsen] = useState<'Cuti' | 'Izin' | 'Diklat' | 'Dinas Luar'>('Dinas Luar');
  const [tglMulai, setTglMulai] = useState(today);
  const [tglSelesai, setTglSelesai] = useState(today);
  const [lokasiTujuan, setLokasiTujuan] = useState('');
  const [keterangan, setKeterangan] = useState('');
  const [namaDokumen, setNamaDokumen] = useState('');
  const [docDataUrl, setDocDataUrl] = useState('');

  // Plh/Plt form (referensi dari Database Pegawai)
  const [defPegawaiId, setDefPegawaiId] = useState(snapshot.dataPegawai?.[0]?.pegawaiId || '');
  const [plhPegawaiId, setPlhPegawaiId] = useState(snapshot.dataPegawai?.[0]?.pegawaiId || '');
  const [jenisPlh, setJenisPlh] = useState<'Plh' | 'Plt'>('Plh');
  const [nomorSurat, setNomorSurat] = useState('');
  const [catatanPlh, setCatatanPlh] = useState('');

  // Lembur form
  const [lemburPegawaiId, setLemburPegawaiId] = useState(currentUser?.userId || '');
  const [lemburTanggal, setLemburTanggal] = useState(today);
  const [lemburJamMulai, setLemburJamMulai] = useState('17:00');
  const [lemburJamSelesai, setLemburJamSelesai] = useState('19:30');
  const [lemburUraian, setLemburUraian] = useState('');
  const [lemburOutput, setLemburOutput] = useState('');
  const [lemburNamaDokumen, setLemburNamaDokumen] = useState('');
  const [lemburDocDataUrl, setLemburDocDataUrl] = useState('');
  const [confirmingId, setConfirmingId] = useState<string | null>(null);

  const [submitting, setSubmitting] = useState(false);

  const canManageSdm = hasRole(currentUser, 'Admin', 'Pelaksana SDM dan Kinerja');
  const canSubmitLembur = hasRole(
    currentUser,
    'Pegawai',
    'Pimpinan Tingkat 1',
    'Pimpinan Tingkat 2',
    'Admin',
    'Pelaksana TURT',
    'Sekretaris Pimpinan Tingkat 1',
    'Sekretaris Pimpinan Tingkat 2',
    'Pelaksana SDM dan Kinerja',
  );

  const lemburList = useMemo(() => {
    const all = snapshot.pengajuanLembur || [];
    if (canManageSdm || !currentUser) return all;
    return all.filter((l) => l.pegawaiId === currentUser.userId);
  }, [snapshot.pengajuanLembur, canManageSdm, currentUser]);

  const lemburStats = useMemo(() => {
    const diajukan = lemburList.filter((l) => l.status === 'Diajukan').length;
    const terkonfirmasi = lemburList.filter((l) => l.status === 'Terkonfirmasi').length;
    return { total: lemburList.length, diajukan, terkonfirmasi };
  }, [lemburList]);

  const durasiLemburJam = useMemo(
    () => calcDurationHours(lemburJamMulai, lemburJamSelesai),
    [lemburJamMulai, lemburJamSelesai],
  );

  const pagedAbsen = paginateList(snapshot.ketidakhadiran, page, 10);
  const pagedPlh = paginateList(snapshot.penunjukanPlh, page, 10);
  const pagedLembur = paginateList(lemburList, page, 10);

  const handleFileChange = (file: File | undefined) => {
    if (!file) return;
    if (file.size > MAX_DOC_FILE_BYTES) {
      notify('error', 'Ukuran dokumen lampiran maksimal 3 MB.');
      return;
    }
    setNamaDokumen(file.name);
    const reader = new FileReader();
    reader.onload = () => setDocDataUrl(String(reader.result || ''));
    reader.readAsDataURL(file);
  };

  const handleLemburFileChange = (file: File | undefined) => {
    if (!file) return;
    if (file.size > MAX_DOC_FILE_BYTES) {
      notify('error', 'Ukuran dokumen lembur maksimal 3 MB.');
      return;
    }
    setLemburNamaDokumen(file.name);
    const reader = new FileReader();
    reader.onload = () => setLemburDocDataUrl(String(reader.result || ''));
    reader.readAsDataURL(file);
  };

  const pegawaiDbOptions = useMemo(() => {
    return [...(snapshot.dataPegawai || [])].sort((a, b) => a.nama.localeCompare(b.nama, 'id'));
  }, [snapshot.dataPegawai]);

  useEffect(() => {
    if (pegawaiDbOptions.length === 0) {
      setPegawaiId('');
      setDefPegawaiId('');
      setPlhPegawaiId('');
      return;
    }
    const firstId = pegawaiDbOptions[0].pegawaiId;
    if (!pegawaiDbOptions.some((p) => p.pegawaiId === pegawaiId)) {
      setPegawaiId(firstId);
    }
    if (!pegawaiDbOptions.some((p) => p.pegawaiId === defPegawaiId)) {
      setDefPegawaiId(firstId);
    }
    if (!pegawaiDbOptions.some((p) => p.pegawaiId === plhPegawaiId)) {
      setPlhPegawaiId(firstId);
    }
  }, [pegawaiDbOptions, pegawaiId, defPegawaiId, plhPegawaiId]);

  const handleSubmitAbsen = async (e: React.FormEvent) => {
    e.preventDefault();
    const pgw = pegawaiDbOptions.find((p) => p.pegawaiId === pegawaiId);
    if (!pgw) {
      notify('error', 'Data pegawai belum dipilih atau Database Pegawai masih kosong.');
      return;
    }
    setSubmitting(true);
    try {
      await performAction('createKetidakhadiran', {
        pegawaiId: pgw.pegawaiId,
        namaPegawai: pgw.nama,
        nip: pgw.nip || '-',
        unitId: pgw.unitId || pgw.unitKerja || 'UNIT-UMUM',
        jenis: jenisAbsen,
        tanggalMulai: tglMulai,
        tanggalSelesai: tglSelesai,
        lokasiTujuan,
        keterangan,
        namaDokumen,
        docDataUrl,
      });
      notify('success', `Data ${jenisAbsen} pegawai berhasil direkam.`);
      setFormOpen(false);
      setLokasiTujuan('');
      setKeterangan('');
      setNamaDokumen('');
      setDocDataUrl('');
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Gagal merekam ketidakhadiran.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleSubmitPlh = async (e: React.FormEvent) => {
    e.preventDefault();
    const defPegawai = pegawaiDbOptions.find((p) => p.pegawaiId === defPegawaiId);
    const plhPegawai = pegawaiDbOptions.find((p) => p.pegawaiId === plhPegawaiId);
    if (!defPegawai || !plhPegawai) {
      notify('error', 'Pilih Jabatan/Unit Definitif dan Pejabat Pengganti dari Database Pegawai terlebih dahulu.');
      return;
    }
    setSubmitting(true);
    try {
      await performAction('createPlh', {
        pejabatDefinitifId: defPegawai.pegawaiId,
        namaPejabatDefinitif: defPegawai.nama,
        jabatanDefinitif: defPegawai.jabatan || defPegawai.unitKerja || 'Pejabat Definitif',
        pejabatPlhId: plhPegawai.pegawaiId,
        namaPejabatPlh: plhPegawai.nama,
        jenis: jenisPlh,
        unitId: defPegawai.unitId || defPegawai.unitKerja || 'UNIT-UMUM',
        tanggalMulai: tglMulai,
        tanggalSelesai: tglSelesai,
        nomorSurat,
        namaDokumen,
        docDataUrl,
        catatan: catatanPlh,
      });
      notify('success', `Penunjukan ${jenisPlh} berhasil dicatat.`);
      setFormOpen(false);
      setNomorSurat('');
      setCatatanPlh('');
      setNamaDokumen('');
      setDocDataUrl('');
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Gagal mencatat Plh/Plt.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleSubmitLembur = async (e: React.FormEvent) => {
    e.preventDefault();
    if (durasiLemburJam <= 0) {
      notify('error', 'Jam selesai lembur harus lebih besar dari jam mulai.');
      return;
    }
    setSubmitting(true);
    try {
      await performAction('createLembur', {
        pegawaiId: canManageSdm ? (lemburPegawaiId || currentUser?.userId) : currentUser?.userId,
        tanggal: lemburTanggal,
        jamMulai: lemburJamMulai,
        jamSelesai: lemburJamSelesai,
        uraianTugas: lemburUraian,
        outputLembur: lemburOutput,
        namaDokumen: lemburNamaDokumen,
        docDataUrl: lemburDocDataUrl,
      });
      notify('success', 'Pengajuan lembur berhasil dikirim dengan status Diajukan.');
      setLemburUraian('');
      setLemburOutput('');
      setLemburNamaDokumen('');
      setLemburDocDataUrl('');
      setPage(1);
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Gagal mengirim pengajuan lembur.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleConfirmLembur = async (lemburId: string) => {
    setConfirmingId(lemburId);
    try {
      await performAction('confirmLembur', { lemburId });
      notify('success', 'Pengajuan lembur berhasil dikonfirmasi (Terkonfirmasi).');
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Gagal mengonfirmasi pengajuan lembur.');
    } finally {
      setConfirmingId(null);
    }
  };

  return (
    <div className="min-w-0 space-y-5">
      <div className="flex min-w-0 flex-col gap-4 rounded-xl border border-[#E5EAF1] bg-white p-4 sm:p-5 lg:flex-row lg:items-center lg:justify-between dark:border-[#1E3557] dark:bg-[#0C1E3A]">
        <div className="min-w-0 flex-1">
          <h1 className="font-display text-lg font-bold text-slate-900 sm:text-xl dark:text-white">
            {mode === 'cuti'
              ? 'Manajemen Cuti, Izin, Diklat & Dinas Luar'
              : mode === 'plh'
                ? 'Penunjukan Pejabat Plh & Plt'
                : mode === 'pegawai'
                  ? 'Unggah & Kelola Data Pegawai'
                  : 'Pengajuan Lembur Pegawai'}
          </h1>
          <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
            {mode === 'lembur'
              ? 'Formulir pengajuan lembur pegawai dan konfirmasi persetujuan oleh Pelaksana SDM dan Kinerja'
              : mode === 'pegawai'
                ? 'Impor massal file Excel atau perekaman cepat form (< 5 pegawai) oleh Pelaksana SDM dan Kinerja'
                : 'Pencatatan ketersediaan pegawai real-time dan delegasi pejabat pengganti harian terdokumentasi'}
          </p>
        </div>

        {mode !== 'lembur' && (
          <div className="flex w-full min-w-0 flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center lg:w-auto lg:shrink-0">
            <div className="grid w-full min-w-0 grid-cols-1 gap-1 rounded-lg bg-[#F3F5F9] p-1 sm:inline-flex sm:w-auto sm:flex-wrap dark:bg-[#091830]">
              {canAccessMenu(currentUser, 'kehadiran-cuti') && (
                <button
                  type="button"
                  onClick={() => {
                    setPage(1);
                    setActiveMenu('kehadiran-cuti');
                  }}
                  className={`inline-flex min-h-[40px] min-w-0 items-center justify-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium whitespace-nowrap transition sm:min-h-0 sm:justify-start ${
                    mode === 'cuti'
                      ? 'bg-pintu-primary text-pintu-on-primary'
                      : 'text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white'
                  }`}
                >
                  <Briefcase className="h-3.5 w-3.5 shrink-0" />
                  <span className="truncate">Cuti / Diklat / DL</span>
                </button>
              )}
              {canAccessMenu(currentUser, 'kehadiran-plh') && (
                <button
                  type="button"
                  onClick={() => {
                    setPage(1);
                    setActiveMenu('kehadiran-plh');
                  }}
                  className={`inline-flex min-h-[40px] min-w-0 items-center justify-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium whitespace-nowrap transition sm:min-h-0 sm:justify-start ${
                    mode === 'plh'
                      ? 'bg-pintu-primary text-pintu-on-primary'
                      : 'text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white'
                  }`}
                >
                  <UserCheck className="h-3.5 w-3.5 shrink-0" />
                  <span className="truncate">Pejabat Plh / Plt</span>
                </button>
              )}
              {canAccessMenu(currentUser, 'kehadiran-pegawai') && (
                <button
                  type="button"
                  onClick={() => {
                    setPage(1);
                    setActiveMenu('kehadiran-pegawai');
                  }}
                  className={`inline-flex min-h-[40px] min-w-0 items-center justify-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium whitespace-nowrap transition sm:min-h-0 sm:justify-start ${
                    mode === 'pegawai'
                      ? 'bg-pintu-primary text-pintu-on-primary'
                      : 'text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white'
                  }`}
                >
                  <FileSpreadsheet className="h-3.5 w-3.5 shrink-0" />
                  <span className="truncate">Unggah Data Pegawai</span>
                </button>
              )}
            </div>
            {canManageSdm && mode !== 'pegawai' && (
              <button
                type="button"
                onClick={() => setFormOpen(true)}
                className="inline-flex min-h-[42px] w-full shrink-0 items-center justify-center gap-2 rounded-lg bg-pintu-primary px-4 py-2 text-xs font-semibold whitespace-nowrap text-pintu-on-primary hover:bg-pintu-secondary sm:min-h-0 sm:w-auto"
              >
                <Plus className="h-4 w-4 shrink-0 text-pintu-accent" />
                {mode === 'cuti' ? 'Rekam Cuti / DL' : 'Rekam Penunjukan Plh/Plt'}
              </button>
            )}
          </div>
        )}
      </div>

      {mode === 'pegawai' ? (
        <Suspense fallback={<MenuLoadingFallback label="Memuat database pegawai..." />}>
          <PegawaiManagerSection />
        </Suspense>
      ) : mode === 'cuti' ? (
        <div className="rounded-xl border border-[#E5EAF1] bg-white p-5 dark:border-[#1E3557] dark:bg-[#0C1E3A]">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-[#E5EAF1] text-slate-500 dark:border-[#1E3557] dark:text-slate-400">
                  <th className="py-2.5 pr-4 font-medium">Pegawai</th>
                  <th className="py-2.5 pr-4 font-medium">Jenis</th>
                  <th className="py-2.5 pr-4 font-medium">Periode</th>
                  <th className="py-2.5 pr-4 font-medium">Lokasi / Tujuan</th>
                  <th className="py-2.5 pr-4 font-medium">Keterangan</th>
                  <th className="py-2.5 font-medium">Dokumen</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E5EAF1] dark:divide-[#1E3557]">
                {pagedAbsen.rows.map((a) => (
                  <tr key={a.absenId} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                    <td className="py-3 pr-4">
                      <p className="font-semibold text-slate-900 dark:text-white">{a.namaPegawai}</p>
                      <p className="font-mono-tabular text-[11px] text-slate-500 dark:text-slate-400">NIP {a.nip}</p>
                    </td>
                    <td className="py-3 pr-4">
                      <StatusLabel status={a.jenis} />
                    </td>
                    <td className="font-mono-tabular whitespace-nowrap py-3 pr-4 text-slate-700 dark:text-slate-300">
                      {formatTanggalIndo(a.tanggalMulai)} – {formatTanggalIndo(a.tanggalSelesai)}
                    </td>
                    <td className="py-3 pr-4 text-slate-700 dark:text-slate-200">{a.lokasiTujuan}</td>
                    <td className="py-3 pr-4 text-slate-600 dark:text-slate-300">{a.keterangan}</td>
                    <td className="py-3 font-medium text-pintu-ink dark:text-pintu-accent-dark">
                      {a.namaDokumen || '-'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <PaginationControls
            page={pagedAbsen.safePage}
            totalPages={pagedAbsen.totalPages}
            totalItems={snapshot.ketidakhadiran.length}
            onPageChange={setPage}
          />
        </div>
      ) : mode === 'plh' ? (
        <div className="rounded-xl border border-[#E5EAF1] bg-white p-5 dark:border-[#1E3557] dark:bg-[#0C1E3A]">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-[#E5EAF1] text-slate-500 dark:border-[#1E3557] dark:text-slate-400">
                  <th className="py-2.5 pr-4 font-medium">Jenis & Jabatan</th>
                  <th className="py-2.5 pr-4 font-medium">Pejabat Definitif</th>
                  <th className="py-2.5 pr-4 font-medium">Pejabat Pengganti</th>
                  <th className="py-2.5 pr-4 font-medium">Masa Berlaku</th>
                  <th className="py-2.5 font-medium">Nomor Surat</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E5EAF1] dark:divide-[#1E3557]">
                {pagedPlh.rows.map((p) => (
                  <tr key={p.plhId} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                    <td className="py-3 pr-4">
                      <StatusLabel status={p.jenis} />
                      <p className="mt-1 font-medium text-slate-900 dark:text-white">{p.jabatanDefinitif}</p>
                    </td>
                    <td className="py-3 pr-4 text-slate-700 dark:text-slate-200">{p.namaPejabatDefinitif}</td>
                    <td className="py-3 pr-4 font-semibold text-pintu-ink dark:text-pintu-accent-dark">
                      {p.namaPejabatPlh}
                    </td>
                    <td className="font-mono-tabular whitespace-nowrap py-3 pr-4 text-slate-700 dark:text-slate-300">
                      {formatTanggalIndo(p.tanggalMulai)} – {formatTanggalIndo(p.tanggalSelesai)}
                    </td>
                    <td className="font-mono-tabular py-3 text-slate-700 dark:text-slate-200">{p.nomorSurat}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <PaginationControls
            page={pagedPlh.safePage}
            totalPages={pagedPlh.totalPages}
            totalItems={snapshot.penunjukanPlh.length}
            onPageChange={setPage}
          />
        </div>
      ) : (
        <div className="space-y-5">
          {canSubmitLembur && (
            <div className="rounded-xl border border-[#E5EAF1] bg-white p-5 dark:border-[#1E3557] dark:bg-[#0C1E3A]">
              <div className="mb-4 flex flex-wrap items-center justify-between gap-2 border-b border-[#E5EAF1] pb-3 dark:border-[#1E3557]">
                <div>
                  <h2 className="font-display text-sm font-bold text-slate-900 dark:text-white">
                    Form Pengajuan Lembur Pegawai
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Isi rincian waktu dan pekerjaan lembur untuk diajukan kepada Pelaksana SDM dan Kinerja
                  </p>
                </div>
                <span className="font-mono-tabular rounded-lg border border-[#E5EAF1] bg-[#F3F5F9] px-3 py-1 text-xs font-semibold text-pintu-ink dark:border-[#1E3557] dark:bg-[#091830] dark:text-pintu-accent-dark">
                  Durasi: {durasiLemburJam > 0 ? `${durasiLemburJam} jam` : 'Jam tidak valid'}
                </span>
              </div>

              <form onSubmit={handleSubmitLembur} className="space-y-4">
                <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 lg:grid-cols-4">
                  <div>
                    <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                      Nama Pegawai
                    </label>
                    {canManageSdm && snapshot.users.length > 0 ? (
                      <select
                        value={lemburPegawaiId || currentUser?.userId || ''}
                        onChange={(e) => setLemburPegawaiId(e.target.value)}
                        className="w-full rounded-lg border border-[#E5EAF1] bg-white px-3 py-2 text-xs text-slate-900 dark:border-[#1E3557] dark:bg-[#091830] dark:text-white"
                      >
                        {snapshot.users.map((u) => (
                          <option key={u.userId} value={u.userId}>
                            {u.nama} ({u.jabatan})
                          </option>
                        ))}
                      </select>
                    ) : (
                      <input
                        type="text"
                        readOnly
                        value={currentUser ? `${currentUser.nama} (${currentUser.nip})` : '-'}
                        className="w-full rounded-lg border border-[#E5EAF1] bg-[#F3F5F9] px-3 py-2 text-xs font-medium text-slate-700 dark:border-[#1E3557] dark:bg-[#091830] dark:text-slate-200"
                      />
                    )}
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                      Tanggal Lembur
                    </label>
                    <input
                      type="date"
                      required
                      value={lemburTanggal}
                      onChange={(e) => setLemburTanggal(e.target.value)}
                      className="font-mono-tabular w-full rounded-lg border border-[#E5EAF1] bg-white px-3 py-2 text-xs text-slate-900 dark:border-[#1E3557] dark:bg-[#091830] dark:text-white"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                      Jam Mulai
                    </label>
                    <input
                      type="time"
                      required
                      value={lemburJamMulai}
                      onChange={(e) => setLemburJamMulai(e.target.value)}
                      className="font-mono-tabular w-full rounded-lg border border-[#E5EAF1] bg-white px-3 py-2 text-xs text-slate-900 dark:border-[#1E3557] dark:bg-[#091830] dark:text-white"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                      Jam Selesai
                    </label>
                    <input
                      type="time"
                      required
                      value={lemburJamSelesai}
                      onChange={(e) => setLemburJamSelesai(e.target.value)}
                      className="font-mono-tabular w-full rounded-lg border border-[#E5EAF1] bg-white px-3 py-2 text-xs text-slate-900 dark:border-[#1E3557] dark:bg-[#091830] dark:text-white"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 gap-3.5 md:grid-cols-3">
                  <div className="md:col-span-2">
                    <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                      Uraian Pekerjaan Lembur
                    </label>
                    <input
                      type="text"
                      required
                      value={lemburUraian}
                      onChange={(e) => setLemburUraian(e.target.value)}
                      placeholder="Contoh: Penyelesaian rekonsiliasi LKPP dan penyusunan laporan realisasi"
                      className="w-full rounded-lg border border-[#E5EAF1] bg-white px-3 py-2 text-sm text-slate-900 dark:border-[#1E3557] dark:bg-[#091830] dark:text-white"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                      Target Output (Opsional)
                    </label>
                    <input
                      type="text"
                      value={lemburOutput}
                      onChange={(e) => setLemburOutput(e.target.value)}
                      placeholder="Contoh: Dokumen BA Rekonsiliasi"
                      className="w-full rounded-lg border border-[#E5EAF1] bg-white px-3 py-2 text-sm text-slate-900 dark:border-[#1E3557] dark:bg-[#091830] dark:text-white"
                    />
                  </div>
                </div>

                <div className="flex flex-col gap-3 border-t border-[#E5EAF1] pt-3 sm:flex-row sm:items-center sm:justify-between dark:border-[#1E3557]">
                  <div className="flex-1">
                    <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                      Lampiran Surat Perintah / Bukti Dukung (Opsional)
                    </label>
                    <input
                      type="file"
                      accept=".pdf,.jpg,.jpeg,.png"
                      onChange={(e) => handleLemburFileChange(e.target.files?.[0])}
                      className="w-full max-w-md rounded-lg border border-[#E5EAF1] px-2.5 py-1.5 text-xs text-slate-700 dark:border-[#1E3557] dark:bg-[#091830] dark:text-slate-200"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={submitting || durasiLemburJam <= 0}
                    className="inline-flex shrink-0 items-center justify-center gap-2 rounded-lg bg-pintu-primary px-5 py-2.5 text-xs font-semibold text-pintu-on-primary transition hover:bg-pintu-secondary disabled:opacity-50"
                  >
                    <Plus className="h-4 w-4 text-pintu-accent" />
                    {submitting ? 'Mengajukan...' : 'Ajukan Lembur'}
                  </button>
                </div>
              </form>
            </div>
          )}

          <div className="rounded-xl border border-[#E5EAF1] bg-white p-5 dark:border-[#1E3557] dark:bg-[#0C1E3A]">
            <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
              <h2 className="font-display text-sm font-bold text-slate-900 dark:text-white">
                Daftar Pengajuan Lembur
              </h2>
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <span className="rounded-md bg-slate-100 px-2.5 py-1 font-medium text-slate-700 dark:bg-slate-800 dark:text-slate-300">
                  Total: {lemburStats.total}
                </span>
                <span className="rounded-md bg-amber-50 px-2.5 py-1 font-medium text-amber-700 dark:bg-amber-950/60 dark:text-amber-300">
                  Diajukan: {lemburStats.diajukan}
                </span>
                <span className="rounded-md bg-emerald-50 px-2.5 py-1 font-medium text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300">
                  Terkonfirmasi: {lemburStats.terkonfirmasi}
                </span>
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-[#E5EAF1] text-slate-500 dark:border-[#1E3557] dark:text-slate-400">
                    <th className="py-2.5 pr-4 font-medium">Pegawai</th>
                    <th className="py-2.5 pr-4 font-medium">Tanggal & Waktu</th>
                    <th className="py-2.5 pr-4 font-medium">Uraian Tugas & Output</th>
                    <th className="py-2.5 pr-4 font-medium">Status</th>
                    {canManageSdm && <th className="py-2.5 text-right font-medium">Aksi SDM</th>}
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E5EAF1] dark:divide-[#1E3557]">
                  {pagedLembur.rows.length === 0 ? (
                    <tr>
                      <td colSpan={canManageSdm ? 5 : 4} className="py-8 text-center text-slate-500 dark:text-slate-400">
                        Belum ada data pengajuan lembur.
                      </td>
                    </tr>
                  ) : (
                    pagedLembur.rows.map((l) => (
                      <tr key={l.lemburId} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                        <td className="py-3 pr-4">
                          <p className="font-semibold text-slate-900 dark:text-white">{l.namaPegawai}</p>
                          <p className="font-mono-tabular text-[11px] text-slate-500">NIP {l.nip}</p>
                        </td>
                        <td className="py-3 pr-4 whitespace-nowrap">
                          <p className="font-medium text-slate-900 dark:text-white">{formatTanggalIndo(l.tanggal)}</p>
                          <p className="font-mono-tabular text-[11px] text-slate-500">
                            {formatRentangJamWib(l.jamMulai, l.jamSelesai)} ({l.durasiJam} jam)
                          </p>
                        </td>
                        <td className="py-3 pr-4">
                          <p className="font-medium text-slate-800 dark:text-slate-200">{l.uraianTugas}</p>
                          {l.outputLembur && (
                            <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                              Output: {l.outputLembur}
                            </p>
                          )}
                          {l.namaDokumen && (
                            <p className="mt-0.5 text-[11px] font-medium text-pintu-ink dark:text-pintu-accent-dark">
                              Lampiran: {l.namaDokumen}
                            </p>
                          )}
                        </td>
                        <td className="py-3 pr-4">
                          <StatusLabel status={l.status} />
                          {l.status === 'Terkonfirmasi' && l.namaKonfirmator && (
                            <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
                              Oleh {l.namaKonfirmator}
                            </p>
                          )}
                        </td>
                        {canManageSdm && (
                          <td className="py-3 text-right">
                            {l.status === 'Diajukan' ? (
                              <button
                                type="button"
                                disabled={confirmingId === l.lemburId}
                                onClick={() => handleConfirmLembur(l.lemburId)}
                                className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-emerald-700 disabled:opacity-50"
                              >
                                <CheckCircle2 className="h-3.5 w-3.5" />
                                {confirmingId === l.lemburId ? 'Memproses...' : 'Konfirm'}
                              </button>
                            ) : (
                              <span className="text-[11px] font-medium text-emerald-600 dark:text-emerald-400">
                                Sudah dikonfirmasi
                              </span>
                            )}
                          </td>
                        )}
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
            <PaginationControls
              page={pagedLembur.safePage}
              totalPages={pagedLembur.totalPages}
              totalItems={lemburList.length}
              onPageChange={setPage}
            />
          </div>
        </div>
      )}

      <ModalShell
        open={formOpen}
        onClose={() => setFormOpen(false)}
        title={mode === 'cuti' ? 'Rekam Pegawai Cuti / Izin / Diklat / DL' : 'Rekam Penunjukan Pejabat Plh / Plt'}
        subtitle="Formulir cepat kurang dari 10 detik"
        maxWidthClass="max-w-lg"
      >
        {mode === 'cuti' ? (
          <form onSubmit={handleSubmitAbsen} className="space-y-3.5">
            {pegawaiDbOptions.length === 0 && (
              <div className="flex flex-col gap-2 rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-800 dark:border-amber-800/60 dark:bg-amber-950/40 dark:text-amber-200">
                <p>
                  Database Pegawai masih kosong. Silakan input atau unggah data pegawai terlebih dahulu di submenu{' '}
                  <strong>Unggah Data Pegawai</strong>.
                </p>
                <button
                  type="button"
                  onClick={() => {
                    setFormOpen(false);
                    setActiveMenu('kehadiran-pegawai');
                  }}
                  className="self-start rounded-md bg-amber-600 px-3 py-1 text-[11px] font-semibold text-white hover:bg-amber-700"
                >
                  Buka Unggah Data Pegawai
                </button>
              </div>
            )}
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Pegawai (Database Pegawai)
                </label>
                <select
                  required
                  value={pegawaiId}
                  onChange={(e) => setPegawaiId(e.target.value)}
                  disabled={pegawaiDbOptions.length === 0}
                  className="w-full rounded-lg border border-[#E5EAF1] bg-white px-3 py-2 text-xs text-slate-900 disabled:opacity-60 dark:border-[#1E3557] dark:bg-[#091830] dark:text-white"
                >
                  {pegawaiDbOptions.length === 0 ? (
                    <option value="">-- Database Pegawai masih kosong --</option>
                  ) : (
                    pegawaiDbOptions.map((p) => (
                      <option key={p.pegawaiId} value={p.pegawaiId}>
                        {p.nama}
                        {p.jabatan ? ` — ${p.jabatan}` : ''}
                        {p.unitKerja ? ` (${p.unitKerja})` : ''}
                      </option>
                    ))
                  )}
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">Jenis Status</label>
                <select
                  value={jenisAbsen}
                  onChange={(e) => setJenisAbsen(e.target.value as typeof jenisAbsen)}
                  className="w-full rounded-lg border border-[#E5EAF1] bg-white px-3 py-2 text-xs text-slate-900 dark:border-[#1E3557] dark:bg-[#091830] dark:text-white"
                >
                  <option value="Dinas Luar">Dinas Luar</option>
                  <option value="Diklat">Diklat / Pelatihan</option>
                  <option value="Cuti">Cuti</option>
                  <option value="Izin">Izin</option>
                </select>
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">Tanggal Mulai</label>
                <input
                  type="date"
                  required
                  value={tglMulai}
                  onChange={(e) => {
                    const nextStart = e.target.value;
                    setTglMulai(nextStart);
                    if (tglSelesai < nextStart) setTglSelesai(nextStart);
                  }}
                  className="font-mono-tabular w-full rounded-lg border border-[#E5EAF1] bg-white px-3 py-2 text-xs text-slate-900 dark:border-[#1E3557] dark:bg-[#091830] dark:text-white"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">Tanggal Selesai</label>
                <input
                  type="date"
                  required
                  min={tglMulai}
                  value={tglSelesai}
                  onChange={(e) => setTglSelesai(e.target.value)}
                  className="font-mono-tabular w-full rounded-lg border border-[#E5EAF1] bg-white px-3 py-2 text-xs text-slate-900 dark:border-[#1E3557] dark:bg-[#091830] dark:text-white"
                />
              </div>
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">Lokasi / Tujuan</label>
              <input
                type="text"
                required
                value={lokasiTujuan}
                onChange={(e) => setLokasiTujuan(e.target.value)}
                placeholder="Contoh: KPPN Kotabumi / Jakarta"
                className="w-full rounded-lg border border-[#E5EAF1] bg-white px-3 py-2 text-sm text-slate-900 dark:border-[#1E3557] dark:bg-[#091830] dark:text-white"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                Keterangan & Surat Tugas
              </label>
              <input
                type="text"
                required
                value={keterangan}
                onChange={(e) => setKeterangan(e.target.value)}
                placeholder="Uraian kegiatan / nomor surat tugas"
                className="mb-2 w-full rounded-lg border border-[#E5EAF1] bg-white px-3 py-2 text-sm text-slate-900 dark:border-[#1E3557] dark:bg-[#091830] dark:text-white"
              />
              <input
                type="file"
                accept=".pdf,.jpg,.jpeg,.png"
                onChange={(e) => handleFileChange(e.target.files?.[0])}
                className="w-full rounded-lg border border-[#E5EAF1] px-2.5 py-1.5 text-xs text-slate-700 dark:border-[#1E3557] dark:bg-[#091830] dark:text-slate-200"
              />
            </div>
            <div className="flex justify-end gap-2 border-t border-[#E5EAF1] pt-3 dark:border-[#1E3557]">
              <button
                type="button"
                onClick={() => setFormOpen(false)}
                className="rounded-lg border border-[#E5EAF1] px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-[#1E3557] dark:text-slate-200 dark:hover:bg-slate-800"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={submitting || pegawaiDbOptions.length === 0}
                className="rounded-lg bg-pintu-primary px-4 py-2 text-xs font-semibold text-pintu-on-primary hover:bg-pintu-secondary disabled:opacity-50"
              >
                Simpan Data
              </button>
            </div>
          </form>
        ) : (
          <form onSubmit={handleSubmitPlh} className="space-y-3.5">
            {pegawaiDbOptions.length === 0 && (
              <div className="flex flex-col gap-2 rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-800 dark:border-amber-800/60 dark:bg-amber-950/40 dark:text-amber-200">
                <p>
                  Database Pegawai masih kosong. Silakan input atau unggah data pegawai terlebih dahulu di submenu{' '}
                  <strong>Unggah Data Pegawai</strong>.
                </p>
                <button
                  type="button"
                  onClick={() => {
                    setFormOpen(false);
                    setActiveMenu('kehadiran-pegawai');
                  }}
                  className="self-start rounded-md bg-amber-600 px-3 py-1 text-[11px] font-semibold text-white hover:bg-amber-700"
                >
                  Buka Unggah Data Pegawai
                </button>
              </div>
            )}
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Jabatan / Unit Definitif (Database Pegawai)
                </label>
                <select
                  required
                  value={defPegawaiId}
                  onChange={(e) => setDefPegawaiId(e.target.value)}
                  disabled={pegawaiDbOptions.length === 0}
                  className="w-full rounded-lg border border-[#E5EAF1] bg-white px-3 py-2 text-xs text-slate-900 disabled:opacity-60 dark:border-[#1E3557] dark:bg-[#091830] dark:text-white"
                >
                  {pegawaiDbOptions.length === 0 ? (
                    <option value="">-- Database Pegawai masih kosong --</option>
                  ) : (
                    pegawaiDbOptions.map((p) => (
                      <option key={p.pegawaiId} value={p.pegawaiId}>
                        {p.jabatan || p.unitKerja || 'Pegawai'}
                        {p.unitKerja ? ` · ${p.unitKerja}` : ''} ({p.nama})
                      </option>
                    ))
                  )}
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Jenis Penunjukan
                </label>
                <select
                  value={jenisPlh}
                  onChange={(e) => setJenisPlh(e.target.value as 'Plh' | 'Plt')}
                  className="w-full rounded-lg border border-[#E5EAF1] bg-white px-3 py-2 text-xs text-slate-900 dark:border-[#1E3557] dark:bg-[#091830] dark:text-white"
                >
                  <option value="Plh">Plh (Pelaksana Harian)</option>
                  <option value="Plt">Plt (Pelaksana Tugas)</option>
                </select>
              </div>
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                Pejabat Pengganti yang Ditunjuk (Database Pegawai)
              </label>
              <select
                required
                value={plhPegawaiId}
                onChange={(e) => setPlhPegawaiId(e.target.value)}
                disabled={pegawaiDbOptions.length === 0}
                className="w-full rounded-lg border border-[#E5EAF1] bg-white px-3 py-2 text-xs text-slate-900 disabled:opacity-60 dark:border-[#1E3557] dark:bg-[#091830] dark:text-white"
              >
                {pegawaiDbOptions.length === 0 ? (
                  <option value="">-- Database Pegawai masih kosong --</option>
                ) : (
                  pegawaiDbOptions.map((p) => (
                    <option key={p.pegawaiId} value={p.pegawaiId}>
                      {p.nama}
                      {p.jabatan ? ` — ${p.jabatan}` : ''}
                      {p.unitKerja ? ` (${p.unitKerja})` : ''}
                    </option>
                  ))
                )}
              </select>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Berlaku Mulai
                </label>
                <input
                  type="date"
                  required
                  value={tglMulai}
                  onChange={(e) => setTglMulai(e.target.value)}
                  className="font-mono-tabular w-full rounded-lg border border-[#E5EAF1] bg-white px-3 py-2 text-xs text-slate-900 dark:border-[#1E3557] dark:bg-[#091830] dark:text-white"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Berlaku Sampai
                </label>
                <input
                  type="date"
                  required
                  min={tglMulai}
                  value={tglSelesai}
                  onChange={(e) => setTglSelesai(e.target.value)}
                  className="font-mono-tabular w-full rounded-lg border border-[#E5EAF1] bg-white px-3 py-2 text-xs text-slate-900 dark:border-[#1E3557] dark:bg-[#091830] dark:text-white"
                />
              </div>
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                Nomor Surat Perintah (PRIN)
              </label>
              <input
                type="text"
                required
                value={nomorSurat}
                onChange={(e) => setNomorSurat(e.target.value)}
                placeholder="Contoh: PRIN-052/WPB.08/2026"
                className="w-full rounded-lg border border-[#E5EAF1] bg-white px-3 py-2 text-sm text-slate-900 dark:border-[#1E3557] dark:bg-[#091830] dark:text-white"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                Catatan / Lampiran Surat
              </label>
              <input
                type="text"
                value={catatanPlh}
                onChange={(e) => setCatatanPlh(e.target.value)}
                placeholder="Catatan ruang lingkup tugas Plh/Plt"
                className="mb-2 w-full rounded-lg border border-[#E5EAF1] bg-white px-3 py-2 text-sm text-slate-900 dark:border-[#1E3557] dark:bg-[#091830] dark:text-white"
              />
              <input
                type="file"
                accept=".pdf,.jpg,.jpeg,.png"
                onChange={(e) => handleFileChange(e.target.files?.[0])}
                className="w-full rounded-lg border border-[#E5EAF1] px-2.5 py-1.5 text-xs text-slate-700 dark:border-[#1E3557] dark:bg-[#091830] dark:text-slate-200"
              />
            </div>
            <div className="flex justify-end gap-2 border-t border-[#E5EAF1] pt-3 dark:border-[#1E3557]">
              <button
                type="button"
                onClick={() => setFormOpen(false)}
                className="rounded-lg border border-[#E5EAF1] px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-[#1E3557] dark:text-slate-200 dark:hover:bg-slate-800"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={submitting || pegawaiDbOptions.length === 0}
                className="rounded-lg bg-pintu-primary px-4 py-2 text-xs font-semibold text-pintu-on-primary hover:bg-pintu-secondary disabled:opacity-50"
              >
                Simpan Penunjukan
              </button>
            </div>
          </form>
        )}
      </ModalShell>
    </div>
  );
};

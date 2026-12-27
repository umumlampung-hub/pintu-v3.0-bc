import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  ArrowLeftRight,
  BarChart3,
  Building2,
  CheckCircle2,
  Download,
  Edit3,
  FileSpreadsheet,
  FileText,
  Info,
  MinusCircle,
  Plus,
  PlusCircle,
  Save,
  Search,
  Trash2,
  Upload,
} from 'lucide-react';
import { ModalShell, PaginationControls } from '../components/CommonUI';
import { MonthlyRealisasiSummary } from '../components/MonthlyRealisasiSummary';
import { usePintu } from '../context/PintuContext';
import type { JenisBelanjaKode, JenisRevisiBelanja, RealisasiBelanja, RencanaBelanja, RevisiBelanja } from '../types/pintu';
import {
  buildDaftarPaguBelanja,
  buildPaguHistoryList,
  BULAN_NAMES,
  computeJenisBelanjaTriwulanSummary,
  computeMonthlyBudgetReport,
  computeMonthlyEffectivePagu,
  formatBulanNama,
  formatJenisBelanjaLabel,
  getAvailableBudgetYears,
  isFaDetailRencanaRecord,
  isFaDetailRevisiRecord,
  JENIS_BELANJA_META,
  resolveActiveBudgetSlice,
  resolveJenisBelanjaKode,
  TRIWULAN_ROMAN,
  type DaftarPaguBelanjaItem,
  type PaguDokumenDisplayItem,
} from '../utils/budget';
import { formatRupiah, formatTanggalIndo, getTodayWib, paginateList } from '../utils/formatters';
import type {
  FaRealisasiParseResult,
  ParsedFaRealisasiRow,
  ParsedPokRow,
  ParsedRencanaExcelRow,
  PokImportMode,
  PokParseResult,
  PokRevisiInterpretMode,
  RencanaExcelParseResult,
  RencanaExcelTemplateFormat,
} from '../utils/pokParser';
import { canAccessMenu, hasRole, isRencanaInUserUnit, isSekpim2RencanaScopedToUnit } from '../utils/rbac';

export const BelanjaView: React.FC<{ mode: 'ringkasan' | 'rencana' | 'revisi' | 'realisasi' }> = ({ mode }) => {
  const { snapshot, currentUser, performAction, notify, setActiveMenu } = usePintu();
  const currentYear = new Date().getFullYear();
  const todayWib = getTodayWib();

  const [page, setPage] = useState(1);
  const [unitFilter, setUnitFilter] = useState('ALL');
  const [selectedBudgetYear, setSelectedBudgetYear] = useState<number | null>(null);
  const [bulanFilter, setBulanFilter] = useState<'ALL' | number>('ALL');
  const [selectedSummaryBulan, setSelectedSummaryBulan] = useState<number>(() => new Date().getMonth() + 1);
  const [selectedCumulativeTw, setSelectedCumulativeTw] = useState<1 | 2 | 3 | 4>(() => {
    const q = Math.ceil((new Date().getMonth() + 1) / 3);
    return (q >= 1 && q <= 4 ? q : 4) as 1 | 2 | 3 | 4;
  });
  const [formOpen, setFormOpen] = useState(false);

  // Form Rencana (Bulanan)
  const [tahun, setTahun] = useState(currentYear);
  const [bulanRencana, setBulanRencana] = useState<number>(() => new Date().getMonth() + 1);
  const [triwulan, setTriwulan] = useState<1 | 2 | 3 | 4>(() => {
    const q = Math.ceil((new Date().getMonth() + 1) / 3);
    return (q >= 1 && q <= 4 ? q : 1) as 1 | 2 | 3 | 4;
  });
  const [unitId, setUnitId] = useState('UNIT-UMUM');
  const [jenisBelanja, setJenisBelanja] = useState<JenisBelanjaKode>('52');
  const [akunBelanja, setAkunBelanja] = useState('');
  const [uraian, setUraian] = useState('');
  const [selectedPokRefKey, setSelectedPokRefKey] = useState('');
  const [pagu, setPagu] = useState<number>(0);
  const [targetRealisasi, setTargetRealisasi] = useState<number>(0);

  // Form Revisi (+/-)
  const [revTahun, setRevTahun] = useState(currentYear);
  const [revTriwulan, setRevTriwulan] = useState<1 | 2 | 3 | 4>(() => {
    const q = Math.ceil((new Date().getMonth() + 1) / 3);
    return (q >= 1 && q <= 4 ? q : 2) as 1 | 2 | 3 | 4;
  });
  const [revTanggal, setRevTanggal] = useState(todayWib);
  const [revUnitId, setRevUnitId] = useState('UNIT-UMUM');
  const [revJenisBelanja, setRevJenisBelanja] = useState<JenisBelanjaKode>('52');
  const [revAkunBelanja, setRevAkunBelanja] = useState('');
  const [revUraian, setRevUraian] = useState('');
  const [revJenisRevisi, setRevJenisRevisi] = useState<JenisRevisiBelanja>('Penambahan');
  const [revNominal, setRevNominal] = useState<number>(0);
  const [revNomorDokumen, setRevNomorDokumen] = useState('');
  const [revKeterangan, setRevKeterangan] = useState('');

  // Form Realisasi
  const [rencanaId, setRencanaId] = useState('');
  const [realisasiJenisBelanja, setRealisasiJenisBelanja] = useState('');
  const [realisasiAkunBelanja, setRealisasiAkunBelanja] = useState('');
  const [realisasiTriwulan, setRealisasiTriwulan] = useState<1 | 2 | 3 | 4>(() => {
    const q = Math.ceil((new Date().getMonth() + 1) / 3);
    return (q >= 1 && q <= 4 ? q : 1) as 1 | 2 | 3 | 4;
  });
  const [bulan, setBulan] = useState(new Date().getMonth() + 1);
  const [nominalRealisasi, setNominalRealisasi] = useState<number>(0);
  const [keterangan, setKeterangan] = useState('');
  const [submitting, setSubmitting] = useState(false);

  // Modal Unggah POK (Excel / CSV)
  const [pokOpen, setPokOpen] = useState(false);
  const [pokImportMode, setPokImportMode] = useState<PokImportMode>('rencana');
  const [pokRevisiInterpretMode, setPokRevisiInterpretMode] =
    useState<PokRevisiInterpretMode>('compare-pagu');
  const [pokTahun, setPokTahun] = useState(currentYear);
  const [pokTriwulan, setPokTriwulan] = useState<1 | 2 | 3 | 4>(1);
  const [pokTanggalRevisi, setPokTanggalRevisi] = useState(todayWib);
  const [pokDefaultUnitId, setPokDefaultUnitId] = useState('UNIT-UMUM');
  const [pokTargetPct, setPokTargetPct] = useState(100);
  const [pokDuplicateStrategy, setPokDuplicateStrategy] = useState<'upsert' | 'append'>('upsert');
  const [pokNomorDokumen, setPokNomorDokumen] = useState('');
  const [pokFileName, setPokFileName] = useState('');
  const [pokFileBuffer, setPokFileBuffer] = useState<ArrayBuffer | null>(null);
  const [pokSheetName, setPokSheetName] = useState('');
  const [pokParseResult, setPokParseResult] = useState<PokParseResult | null>(null);
  const [pokRows, setPokRows] = useState<ParsedPokRow[]>([]);
  const [pokParseError, setPokParseError] = useState('');
  const [pokParsing, setPokParsing] = useState(false);
  const [pokSubmitting, setPokSubmitting] = useState(false);

  // Edit Unit Kerja pada Daftar Rencana Belanja Bulanan (khusus Pelaksana Keuangan)
  const [editUnitTarget, setEditUnitTarget] = useState<RencanaBelanja | null>(null);
  const [editUnitId, setEditUnitId] = useState('UNIT-UMUM');
  const [editUnitSubmitting, setEditUnitSubmitting] = useState(false);
  const [editingRencanaId, setEditingRencanaId] = useState<string | null>(null);
  const [editingRealisasiId, setEditingRealisasiId] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<{
    kind: 'rencana' | 'realisasi';
    id: string;
    title: string;
    subtitle: string;
    amount: number;
  } | null>(null);
  const [deletingRecord, setDeletingRecord] = useState(false);

  // Form Perekaman Pagu Awal & Revisi Pagu via PDF FA Detail 16
  type FaJenisData = 'Pagu Awal' | 'Revisi';
  type FaJenisRevisi = 'Revisi DIPA' | 'Revisi POK' | 'Penambahan' | 'Pengurangan' | 'Pergeseran';
  const [faTahun, setFaTahun] = useState<number>(currentYear);
  const [faBulan, setFaBulan] = useState<number>(() => new Date().getMonth() + 1);
  const [faTanggal, setFaTanggal] = useState<string>(todayWib);
  const [faJenisData, setFaJenisData] = useState<FaJenisData>('Pagu Awal');
  const [faRevisiKe, setFaRevisiKe] = useState<number>(1);
  const [faJenisRevisi, setFaJenisRevisi] = useState<FaJenisRevisi>('Revisi DIPA');
  const [faNomorSpDipa, setFaNomorSpDipa] = useState<string>('');
  const [faDefaultUnitId, setFaDefaultUnitId] = useState<string>('UNIT-UMUM');
  const [faFileName, setFaFileName] = useState<string>('');
  const [faFileBuffer, setFaFileBuffer] = useState<ArrayBuffer | null>(null);
  const [faParseResult, setFaParseResult] = useState<PokParseResult | null>(null);
  const [faRows, setFaRows] = useState<ParsedPokRow[]>([]);
  const [faParseError, setFaParseError] = useState<string>('');
  const [faParsing, setFaParsing] = useState<boolean>(false);
  const [faSubmitting, setFaSubmitting] = useState<boolean>(false);
  const [selectedDefaultDocId, setSelectedDefaultDocId] = useState<string>('');
  const [savingDefaultPagu, setSavingDefaultPagu] = useState<boolean>(false);
  const [paguListPage, setPaguListPage] = useState<number>(1);
  const [paguListSearch, setPaguListSearch] = useState<string>('');
  const [savingPaguItemKey, setSavingPaguItemKey] = useState<string | null>(null);

  // Modal Unggah PDF FA Detail Realisasi (Periode Ini)
  const [realisasiFaOpen, setRealisasiFaOpen] = useState(false);
  const [realisasiFaTahun, setRealisasiFaTahun] = useState<number>(currentYear);
  const [realisasiFaBulan, setRealisasiFaBulan] = useState<number>(() => new Date().getMonth() + 1);
  const [realisasiFaDefaultUnitId, setRealisasiFaDefaultUnitId] = useState<string>('UNIT-UMUM');
  const [realisasiFaFileName, setRealisasiFaFileName] = useState<string>('');
  const [realisasiFaFileBuffer, setRealisasiFaFileBuffer] = useState<ArrayBuffer | null>(null);
  const [realisasiFaParseResult, setRealisasiFaParseResult] = useState<FaRealisasiParseResult | null>(null);
  const [realisasiFaRows, setRealisasiFaRows] = useState<ParsedFaRealisasiRow[]>([]);
  const [realisasiFaParseError, setRealisasiFaParseError] = useState<string>('');
  const [realisasiFaParsing, setRealisasiFaParsing] = useState<boolean>(false);
  const [realisasiFaSubmitting, setRealisasiFaSubmitting] = useState<boolean>(false);
  const [realisasiFaSearch, setRealisasiFaSearch] = useState<string>('');

  // Modal Unggah & Template Excel Rencana Belanja
  const [rencanaXlsOpen, setRencanaXlsOpen] = useState(false);
  const [rencanaXlsTahun, setRencanaXlsTahun] = useState<number>(currentYear);
  const [rencanaXlsFormat, setRencanaXlsFormat] = useState<RencanaExcelTemplateFormat>('matrix-12');
  const [rencanaXlsBulan, setRencanaXlsBulan] = useState<number>(() => new Date().getMonth() + 1);
  const [rencanaXlsTriwulan, setRencanaXlsTriwulan] = useState<1 | 2 | 3 | 4>(() => {
    const q = Math.ceil((new Date().getMonth() + 1) / 3);
    return (q >= 1 && q <= 4 ? q : 1) as 1 | 2 | 3 | 4;
  });
  const [rencanaXlsTemplateUnitFilter, setRencanaXlsTemplateUnitFilter] = useState<string>('ALL');
  const [rencanaXlsDefaultUnitId, setRencanaXlsDefaultUnitId] = useState<string>('UNIT-UMUM');
  const [rencanaXlsDuplicateStrategy, setRencanaXlsDuplicateStrategy] = useState<'upsert' | 'append'>('upsert');
  const [rencanaXlsFileName, setRencanaXlsFileName] = useState<string>('');
  const [rencanaXlsFileBuffer, setRencanaXlsFileBuffer] = useState<ArrayBuffer | null>(null);
  const [rencanaXlsSheetName, setRencanaXlsSheetName] = useState<string>('');
  const [rencanaXlsParseResult, setRencanaXlsParseResult] = useState<RencanaExcelParseResult | null>(null);
  const [rencanaXlsRows, setRencanaXlsRows] = useState<ParsedRencanaExcelRow[]>([]);
  const [rencanaXlsParseError, setRencanaXlsParseError] = useState<string>('');
  const [rencanaXlsParsing, setRencanaXlsParsing] = useState<boolean>(false);
  const [rencanaXlsSubmitting, setRencanaXlsSubmitting] = useState<boolean>(false);
  const [rencanaXlsSearch, setRencanaXlsSearch] = useState<string>('');
  const [rencanaXlsFilterBulan, setRencanaXlsFilterBulan] = useState<'ALL' | number>('ALL');

  const canManageKeuangan = hasRole(currentUser, 'Admin', 'Pelaksana Keuangan');
  const canEditRencanaUnit = hasRole(currentUser, 'Pelaksana Keuangan');
  const canManageRencana = canManageKeuangan || hasRole(currentUser, 'Sekretaris Pimpinan Tingkat 2');
  const isRencanaScopedToUnit = isSekpim2RencanaScopedToUnit(currentUser);
  const scopedRencanaUnitId = isRencanaScopedToUnit ? String(currentUser?.unitId || '').trim() : '';
  const canModifyRencanaRow = (row: RencanaBelanja) =>
    canManageKeuangan ||
    (canManageRencana && (!isRencanaScopedToUnit || isRencanaInUserUnit(row, currentUser)));
  const canManageCurrentMode =
    mode === 'rencana' ? canManageRencana : mode === 'revisi' || mode === 'realisasi' ? canManageKeuangan : false;
  const canViewRingkasanTab = canAccessMenu(currentUser, 'belanja-ringkasan');
  const canViewRencanaTab = canAccessMenu(currentUser, 'belanja-rencana');
  const canViewRevisiTab = canAccessMenu(currentUser, 'belanja-revisi');
  const canViewRealisasiTab = canAccessMenu(currentUser, 'belanja-realisasi');
  const unit2List = snapshot.unitKerja.filter((u) => u.tingkatPimpinan === 2);
  const allowedRencanaUnits = useMemo(() => {
    if (!isRencanaScopedToUnit) return unit2List;
    const own = snapshot.unitKerja.filter((u) => u.unitId === scopedRencanaUnitId);
    return own.length > 0 ? own : unit2List.filter((u) => u.unitId === scopedRencanaUnitId);
  }, [isRencanaScopedToUnit, scopedRencanaUnitId, snapshot.unitKerja, unit2List]);
  const revisiList = useMemo(() => snapshot.revisiBelanja || [], [snapshot.revisiBelanja]);
  const paguBelanjaList = useMemo(() => snapshot.paguBelanja || [], [snapshot.paguBelanja]);
  const paguDokumenList = useMemo(() => snapshot.paguDokumen || [], [snapshot.paguDokumen]);
  const defaultPaguByYear = useMemo(
    () => snapshot.config.defaultPaguByYear || {},
    [snapshot.config.defaultPaguByYear],
  );

  const availableYears = useMemo(
    () =>
      getAvailableBudgetYears(
        snapshot.rencanaBelanja,
        snapshot.realisasiBelanja,
        revisiList,
        paguDokumenList,
        paguBelanjaList,
      ),
    [snapshot.rencanaBelanja, snapshot.realisasiBelanja, revisiList, paguDokumenList, paguBelanjaList],
  );

  const activeBudgetYear =
    selectedBudgetYear && availableYears.includes(selectedBudgetYear)
      ? selectedBudgetYear
      : availableYears[0];

  const savedDefaultDocId = defaultPaguByYear[String(activeBudgetYear)] || '';

  useEffect(() => {
    setSelectedDefaultDocId(savedDefaultDocId);
  }, [activeBudgetYear, savedDefaultDocId]);

  const paguHistoryForYear = useMemo(() => {
    return buildPaguHistoryList({
      paguDokumen: paguDokumenList,
      rencanaBelanja: snapshot.rencanaBelanja,
      paguBelanja: paguBelanjaList,
      revisiBelanja: revisiList,
    }).filter((doc) => {
      if (Number(doc.tahun) !== Number(activeBudgetYear)) return false;
      if (bulanFilter !== 'ALL' && Number(doc.bulan) !== bulanFilter) return false;
      return true;
    });
  }, [paguDokumenList, snapshot.rencanaBelanja, paguBelanjaList, revisiList, activeBudgetYear, bulanFilter]);

  const activeBudgetSliceForForm = useMemo(
    () =>
      resolveActiveBudgetSlice({
        rencanaBelanja: snapshot.rencanaBelanja,
        paguBelanja: paguBelanjaList,
        revisiBelanja: revisiList,
        paguDokumen: paguDokumenList,
        defaultPaguByYear,
        tahun,
      }),
    [snapshot.rencanaBelanja, paguBelanjaList, revisiList, paguDokumenList, defaultPaguByYear, tahun],
  );

  const activeBudgetSliceForYear = useMemo(
    () =>
      resolveActiveBudgetSlice({
        rencanaBelanja: snapshot.rencanaBelanja,
        paguBelanja: paguBelanjaList,
        revisiBelanja: revisiList,
        paguDokumen: paguDokumenList,
        defaultPaguByYear,
        tahun: activeBudgetYear,
      }),
    [snapshot.rencanaBelanja, paguBelanjaList, revisiList, paguDokumenList, defaultPaguByYear, activeBudgetYear],
  );

  const monthlyBudgetReport = useMemo(
    () =>
      computeMonthlyBudgetReport({
        rencanaBelanja: snapshot.rencanaBelanja,
        paguBelanja: paguBelanjaList,
        revisiBelanja: revisiList,
        realisasiBelanja: snapshot.realisasiBelanja,
        paguDokumen: paguDokumenList,
        defaultPaguByYear,
        tahun: activeBudgetYear,
        bulan: selectedSummaryBulan,
        unitId: unitFilter,
      }),
    [
      snapshot.rencanaBelanja,
      paguBelanjaList,
      revisiList,
      snapshot.realisasiBelanja,
      paguDokumenList,
      defaultPaguByYear,
      activeBudgetYear,
      selectedSummaryBulan,
      unitFilter,
    ],
  );

  const handleChangeSummaryBulan = (nextBulan: number) => {
    const safeBulan = Math.min(12, Math.max(1, Math.round(nextBulan || 1)));
    setSelectedSummaryBulan(safeBulan);
    setSelectedCumulativeTw(Math.ceil(safeBulan / 3) as 1 | 2 | 3 | 4);
    setPage(1);
  };

  const handleChangeSummaryTw = (nextTw: 1 | 2 | 3 | 4) => {
    setSelectedCumulativeTw(nextTw);
    if (Math.ceil(selectedSummaryBulan / 3) !== nextTw) {
      setSelectedSummaryBulan(nextTw * 3);
    }
    setPage(1);
  };

  interface PokUraianRefOption {
    key: string;
    tahun: number;
    unitId: string;
    unitKode: string;
    jenisBelanja: JenisBelanjaKode;
    akunBelanja: string;
    uraian: string;
    sourceLabel: 'POK Pagu' | 'POK Revisi' | 'DIPA/Rencana';
  }

  const pokReferenceOptions = useMemo(() => {
    const buildList = (filterByYear: boolean): PokUraianRefOption[] => {
      const map = new Map<string, PokUraianRefOption>();
      const addItem = (item: Omit<PokUraianRefOption, 'key' | 'unitKode'>) => {
        if (isRencanaScopedToUnit && (!scopedRencanaUnitId || item.unitId !== scopedRencanaUnitId)) return;
        const uraianTrimmed = item.uraian.trim();
        if (!uraianTrimmed) return;
        const unitObj = snapshot.unitKerja.find((u) => u.unitId === item.unitId);
        const unitKode = unitObj?.kodeUnit || item.unitId;
        const dedupKey = `${item.tahun}::${item.unitId}::${item.jenisBelanja}::${item.akunBelanja.trim().toLowerCase()}::${uraianTrimmed.toLowerCase()}`;
        if (!map.has(dedupKey)) {
          map.set(dedupKey, {
            ...item,
            uraian: uraianTrimmed,
            unitKode,
            key: dedupKey,
          });
        }
      };

      // 1. Prioritaskan Daftar Pagu Belanja (FA Detail / POK Pagu Awal sesuai Pagu Default aktif)
      for (const p of activeBudgetSliceForForm.paguBelanja) {
        const rowTahun = Number(p.tahun) || tahun;
        if (filterByYear && rowTahun !== Number(tahun)) continue;
        addItem({
          tahun: rowTahun,
          unitId: p.unitId,
          jenisBelanja: resolveJenisBelanjaKode(p.akunBelanja, p.jenisBelanja),
          akunBelanja: p.akunBelanja || '',
          uraian: p.uraian || '',
          sourceLabel: 'POK Pagu',
        });
      }

      // 1b. Fallback legacy POK Pagu pada RencanaBelanja (hanya jika tahun tersebut belum memiliki PaguBelanja FA Detail)
      for (const r of activeBudgetSliceForForm.rencanaBelanja) {
        const rowTahun = Number(r.tahun) || tahun;
        if (filterByYear && rowTahun !== Number(tahun)) continue;
        const hasAuthoritativePaguForRowYear = activeBudgetSliceForForm.paguBelanja.some(
          (p) => Number(p.tahun) === rowTahun,
        );
        if (hasAuthoritativePaguForRowYear) continue;
        const isPok = r.rencanaId.startsWith('RNC-POK-') || isFaDetailRencanaRecord(r, paguDokumenList);
        if (!isPok && r.bulan) continue;
        addItem({
          tahun: rowTahun,
          unitId: r.unitId,
          jenisBelanja: resolveJenisBelanjaKode(r.akunBelanja, r.jenisBelanja),
          akunBelanja: r.akunBelanja || '',
          uraian: r.uraian || '',
          sourceLabel: isPok ? 'POK Pagu' : 'DIPA/Rencana',
        });
      }

      // 2. POK Revisi / catatan revisi yang termasuk dalam Pagu Default aktif
      for (const rev of activeBudgetSliceForForm.revisiBelanja) {
        const rowTahun = Number(rev.tahun) || tahun;
        if (filterByYear && rowTahun !== Number(tahun)) continue;
        if (!rev.uraian) continue;
        const isPokRev = rev.revisiId.startsWith('REV-POK-');
        addItem({
          tahun: rowTahun,
          unitId: rev.unitId,
          jenisBelanja: resolveJenisBelanjaKode(rev.akunBelanja, rev.jenisBelanja),
          akunBelanja: rev.akunBelanja || '',
          uraian: rev.uraian,
          sourceLabel: isPokRev ? 'POK Revisi' : 'POK Revisi',
        });
      }

      // 3. Rencana bulanan yang sudah ada jika belum tercakup
      for (const r of activeBudgetSliceForForm.rencanaBelanja) {
        const rowTahun = Number(r.tahun) || tahun;
        if (filterByYear && rowTahun !== Number(tahun)) continue;
        addItem({
          tahun: rowTahun,
          unitId: r.unitId,
          jenisBelanja: resolveJenisBelanjaKode(r.akunBelanja, r.jenisBelanja),
          akunBelanja: r.akunBelanja || '',
          uraian: r.uraian || '',
          sourceLabel: r.rencanaId.startsWith('RNC-POK-') ? 'POK Pagu' : 'DIPA/Rencana',
        });
      }

      return Array.from(map.values()).sort((a, b) => {
        const aUnitMatch = a.unitId === unitId ? 0 : 1;
        const bUnitMatch = b.unitId === unitId ? 0 : 1;
        if (aUnitMatch !== bUnitMatch) return aUnitMatch - bUnitMatch;
        return a.uraian.localeCompare(b.uraian, 'id');
      });
    };

    const yearScoped = buildList(true);
    return yearScoped.length > 0 ? yearScoped : buildList(false);
  }, [activeBudgetSliceForForm, paguDokumenList, snapshot.unitKerja, tahun, unitId, isRencanaScopedToUnit, scopedRencanaUnitId]);

  const monthlyPaguInfo = useMemo(
    () =>
      computeMonthlyEffectivePagu({
        rencanaBelanja: snapshot.rencanaBelanja,
        paguBelanja: paguBelanjaList,
        revisiBelanja: revisiList,
        realisasiBelanja: snapshot.realisasiBelanja,
        paguDokumen: paguDokumenList,
        defaultPaguByYear,
        tahun,
        bulan: bulanRencana,
        unitId,
        jenisBelanja,
        akunBelanja,
        uraian,
      }),
    [
      snapshot.rencanaBelanja,
      paguBelanjaList,
      revisiList,
      snapshot.realisasiBelanja,
      paguDokumenList,
      defaultPaguByYear,
      tahun,
      bulanRencana,
      unitId,
      jenisBelanja,
      akunBelanja,
      uraian,
    ],
  );

  useEffect(() => {
    if (formOpen && mode === 'rencana' && !editingRencanaId) {
      setPagu(monthlyPaguInfo.paguTersedia);
    }
  }, [formOpen, mode, editingRencanaId, monthlyPaguInfo.paguTersedia]);

  const revisiSimulation = useMemo(() => {
    const summary = computeJenisBelanjaTriwulanSummary({
      rencanaBelanja: snapshot.rencanaBelanja,
      paguBelanja: paguBelanjaList,
      revisiBelanja: revisiList,
      realisasiBelanja: snapshot.realisasiBelanja,
      paguDokumen: paguDokumenList,
      defaultPaguByYear,
      tahun: revTahun,
      unitId: revUnitId,
    });
    const currentCell = summary.byJenisAndTw[revJenisBelanja][revTriwulan];
    const delta = revJenisRevisi === 'Pengurangan' ? -Math.abs(revNominal || 0) : Math.abs(revNominal || 0);
    return {
      paguBerjalanSebelum: currentCell.pagu,
      paguBerjalanSesudah: currentCell.pagu + delta,
      paguEfektifSebelum: currentCell.paguEfektif,
      paguEfektifSesudah: currentCell.paguEfektif + delta,
      delta,
    };
  }, [
    snapshot.rencanaBelanja,
    paguBelanjaList,
    revisiList,
    snapshot.realisasiBelanja,
    paguDokumenList,
    defaultPaguByYear,
    revTahun,
    revUnitId,
    revJenisBelanja,
    revTriwulan,
    revJenisRevisi,
    revNominal,
  ]);

  const suggestedAkunOptions = useMemo(() => {
    const seen = new Set<string>();
    for (const p of activeBudgetSliceForYear.paguBelanja) {
      const kode = resolveJenisBelanjaKode(p.akunBelanja, p.jenisBelanja);
      if (kode === revJenisBelanja && (p.unitId === revUnitId || unitFilter === 'ALL')) {
        if (p.akunBelanja) seen.add(p.akunBelanja);
      }
    }
    for (const r of activeBudgetSliceForYear.rencanaBelanja) {
      const kode = resolveJenisBelanjaKode(r.akunBelanja, r.jenisBelanja);
      if (kode === revJenisBelanja && (r.unitId === revUnitId || unitFilter === 'ALL')) {
        if (r.akunBelanja) seen.add(r.akunBelanja);
      }
    }
    return Array.from(seen);
  }, [activeBudgetSliceForYear.paguBelanja, activeBudgetSliceForYear.rencanaBelanja, revJenisBelanja, revUnitId, unitFilter]);

  const filteredRencana = useMemo(() => {
    return activeBudgetSliceForYear.rencanaBelanja.filter((r) => {
      if (isFaDetailRencanaRecord(r, paguDokumenList)) return false;
      if (Number(r.tahun) !== Number(activeBudgetYear)) return false;
      if (unitFilter !== 'ALL' && r.unitId !== unitFilter) return false;
      if (bulanFilter !== 'ALL' && Number(r.bulan) !== bulanFilter) return false;
      return true;
    });
  }, [activeBudgetSliceForYear.rencanaBelanja, paguDokumenList, activeBudgetYear, unitFilter, bulanFilter]);

  const filteredRealisasi = useMemo(() => {
    return snapshot.realisasiBelanja.filter((r) => {
      if (Number(r.tahun) !== Number(activeBudgetYear)) return false;
      if (unitFilter !== 'ALL' && r.unitId !== unitFilter) return false;
      if (bulanFilter !== 'ALL') {
        const itemBulan =
          Number(r.bulan) >= 1 && Number(r.bulan) <= 12
            ? Number(r.bulan)
            : (Number(r.triwulan) - 1) * 3 + 1;
        if (itemBulan !== bulanFilter) return false;
      }
      return true;
    });
  }, [snapshot.realisasiBelanja, unitFilter, activeBudgetYear, bulanFilter]);

  const daftarPaguResult = useMemo(
    () =>
      buildDaftarPaguBelanja({
        rencanaBelanja: snapshot.rencanaBelanja,
        paguBelanja: paguBelanjaList,
        revisiBelanja: revisiList,
        paguDokumen: paguDokumenList,
        defaultPaguByYear,
        tahun: activeBudgetYear,
      }),
    [snapshot.rencanaBelanja, paguBelanjaList, revisiList, paguDokumenList, defaultPaguByYear, activeBudgetYear],
  );

  const filteredDaftarPagu = useMemo(() => {
    const q = paguListSearch.trim().toLowerCase();
    return daftarPaguResult.items.filter((item) => {
      if (unitFilter !== 'ALL' && item.unitId !== unitFilter) return false;
      if (!q) return true;
      const unitObj = snapshot.unitKerja.find((u) => u.unitId === item.unitId);
      const haystack = `${item.akunBelanja} ${item.uraian} ${unitObj?.namaUnit || ''} ${unitObj?.kodeUnit || ''}`.toLowerCase();
      return haystack.includes(q);
    });
  }, [daftarPaguResult.items, unitFilter, paguListSearch, snapshot.unitKerja]);

  const totalDaftarPagu = useMemo(
    () => filteredDaftarPagu.reduce((sum, item) => sum + item.pagu, 0),
    [filteredDaftarPagu],
  );

  const pagedRencana = paginateList(filteredRencana, page, 10);
  const pagedPaguHistory = paginateList(paguHistoryForYear, page, 10);
  const pagedDaftarPagu = paginateList(filteredDaftarPagu, paguListPage, 10);
  const pagedRealisasi = paginateList(filteredRealisasi, page, 10);

  const selectedJenisMeta =
    JENIS_BELANJA_META.find((j) => j.kode === jenisBelanja) || JENIS_BELANJA_META[1];
  const selectedRevJenisMeta =
    JENIS_BELANJA_META.find((j) => j.kode === revJenisBelanja) || JENIS_BELANJA_META[1];

  const realisasiReferenceOptions = useMemo(() => {
    const items: Array<{
      id: string;
      tahun: number;
      triwulan: 1 | 2 | 3 | 4;
      bulan?: number;
      unitId: string;
      jenisBelanja?: JenisBelanjaKode;
      akunBelanja: string;
      uraian: string;
      sourceTag: string;
    }> = [];

    for (const r of snapshot.rencanaBelanja) {
      if (isFaDetailRencanaRecord(r, paguDokumenList)) continue;
      const bulanText = r.bulan ? `${formatBulanNama(r.bulan)} ` : '';
      items.push({
        id: r.rencanaId,
        tahun: r.tahun,
        triwulan: r.triwulan,
        bulan: r.bulan,
        unitId: r.unitId,
        jenisBelanja: resolveJenisBelanjaKode(r.akunBelanja, r.jenisBelanja),
        akunBelanja: r.akunBelanja,
        uraian: r.uraian,
        sourceTag: `${bulanText}TW ${r.triwulan} ${r.tahun}`,
      });
    }

    for (const p of paguBelanjaList) {
      items.push({
        id: p.paguId,
        tahun: p.tahun,
        triwulan: p.triwulan,
        bulan: p.bulan,
        unitId: p.unitId,
        jenisBelanja: resolveJenisBelanjaKode(p.akunBelanja, p.jenisBelanja),
        akunBelanja: p.akunBelanja,
        uraian: p.uraian,
        sourceTag: `Pagu POK ${p.tahun}`,
      });
    }

    for (const rev of revisiList) {
      if (!isFaDetailRevisiRecord(rev, paguDokumenList)) continue;
      items.push({
        id: rev.revisiId,
        tahun: rev.tahun,
        triwulan: rev.triwulan,
        bulan: rev.bulan,
        unitId: rev.unitId,
        jenisBelanja: resolveJenisBelanjaKode(rev.akunBelanja, rev.jenisBelanja),
        akunBelanja: rev.akunBelanja,
        uraian: rev.uraian || rev.akunBelanja,
        sourceTag: `Revisi POK${rev.revisiKe ? ` Ke-${rev.revisiKe}` : ''} ${rev.tahun}`,
      });
    }

    return items;
  }, [snapshot.rencanaBelanja, paguBelanjaList, revisiList, paguDokumenList]);

  const handleSelectReferensiRencana = (nextRencanaId: string) => {
    setRencanaId(nextRencanaId);
    const found = realisasiReferenceOptions.find((r) => r.id === nextRencanaId);
    if (found) {
      const kode = resolveJenisBelanjaKode(found.akunBelanja, found.jenisBelanja);
      setRealisasiJenisBelanja(formatJenisBelanjaLabel(kode));
      setRealisasiAkunBelanja(found.akunBelanja);
      if (found.bulan && found.bulan >= 1 && found.bulan <= 12) {
        setBulan(found.bulan);
        setRealisasiTriwulan(Math.ceil(found.bulan / 3) as 1 | 2 | 3 | 4);
      } else if (found.triwulan >= 1 && found.triwulan <= 4) {
        setRealisasiTriwulan(found.triwulan);
        const minMonth = (found.triwulan - 1) * 3 + 1;
        const maxMonth = found.triwulan * 3;
        if (bulan < minMonth || bulan > maxMonth) {
          setBulan(maxMonth);
        }
      }
    } else {
      setRealisasiJenisBelanja('');
      setRealisasiAkunBelanja('');
    }
  };

  const handleRencanaBulanChange = (nextBulan: number) => {
    const safeBulan = Math.min(12, Math.max(1, Math.round(nextBulan || 1)));
    setBulanRencana(safeBulan);
    setTriwulan(Math.ceil(safeBulan / 3) as 1 | 2 | 3 | 4);
  };

  const handleRencanaTriwulanChange = (nextTw: 1 | 2 | 3 | 4) => {
    setTriwulan(nextTw);
    if (Math.ceil(bulanRencana / 3) !== nextTw) {
      setBulanRencana((nextTw - 1) * 3 + 1);
    }
  };

  const handleSelectPokReference = (refKey: string) => {
    setSelectedPokRefKey(refKey);
    if (!refKey) return;
    const match = pokReferenceOptions.find((opt) => opt.key === refKey);
    if (!match) return;
    if (match.tahun) setTahun(match.tahun);
    setUnitId(isRencanaScopedToUnit && scopedRencanaUnitId ? scopedRencanaUnitId : match.unitId);
    setJenisBelanja(match.jenisBelanja);
    setAkunBelanja(match.akunBelanja);
    setUraian(match.uraian);
  };

  const handleUraianInputChange = (val: string) => {
    setUraian(val);
    const trimmedLower = val.trim().toLowerCase();
    if (!trimmedLower) {
      setSelectedPokRefKey('');
      return;
    }
    const exactMatch =
      pokReferenceOptions.find(
        (opt) => opt.uraian.toLowerCase() === trimmedLower && opt.unitId === unitId,
      ) || pokReferenceOptions.find((opt) => opt.uraian.toLowerCase() === trimmedLower);
    if (exactMatch) {
      setSelectedPokRefKey(exactMatch.key);
      if (exactMatch.tahun) setTahun(exactMatch.tahun);
      setUnitId(isRencanaScopedToUnit && scopedRencanaUnitId ? scopedRencanaUnitId : exactMatch.unitId);
      setJenisBelanja(exactMatch.jenisBelanja);
      if (exactMatch.akunBelanja) {
        setAkunBelanja(exactMatch.akunBelanja);
      }
    } else {
      setSelectedPokRefKey('');
    }
  };

  const handleBulanChange = (rawVal: number) => {
    const safeBulan = Math.min(12, Math.max(1, Math.round(rawVal || 1)));
    setBulan(safeBulan);
    setRealisasiTriwulan(Math.ceil(safeBulan / 3) as 1 | 2 | 3 | 4);
  };

  const handleOpenForm = () => {
    setEditingRencanaId(null);
    setEditingRealisasiId(null);
    if (mode === 'rencana') {
      const defaultMonth = new Date().getMonth() + 1;
      setTahun(activeBudgetYear);
      setBulanRencana(defaultMonth);
      setTriwulan(Math.ceil(defaultMonth / 3) as 1 | 2 | 3 | 4);
      setUnitId(
        isRencanaScopedToUnit
          ? scopedRencanaUnitId
          : unitFilter !== 'ALL'
            ? unitFilter
            : 'UNIT-UMUM',
      );
      setJenisBelanja('52');
      setAkunBelanja('');
      setUraian('');
      setSelectedPokRefKey('');
      setTargetRealisasi(0);
    } else if (mode === 'revisi') {
      setRevTahun(activeBudgetYear);
      setRevTriwulan(selectedCumulativeTw);
      setRevTanggal(todayWib);
      setRevUnitId(unitFilter !== 'ALL' ? unitFilter : 'UNIT-UMUM');
      setRevJenisBelanja('52');
      setRevAkunBelanja('');
      setRevUraian('');
      setRevJenisRevisi('Penambahan');
      setRevNominal(0);
      setRevNomorDokumen('');
      setRevKeterangan('');
    } else {
      setRencanaId('');
      setRealisasiJenisBelanja('');
      setRealisasiAkunBelanja('');
      setBulan(selectedSummaryBulan);
      setRealisasiTriwulan(selectedCumulativeTw);
      setNominalRealisasi(0);
      setKeterangan('');
    }
    setFormOpen(true);
  };

  const reparsePokFile = async (overrides?: {
    buffer?: ArrayBuffer | null;
    fileName?: string;
    sheetName?: string;
    importMode?: PokImportMode;
    revisiInterpretMode?: PokRevisiInterpretMode;
    defaultUnitId?: string;
    targetPct?: number;
    tahun?: number;
    syncDetectedYear?: boolean;
  }) => {
    const buf = overrides?.buffer !== undefined ? overrides.buffer : pokFileBuffer;
    const fName = overrides?.fileName ?? pokFileName;
    if (!buf || !fName) return;
    setPokParsing(true);
    try {
      const { parsePokFile } = await import('../utils/pokParser');
      const result = await parsePokFile(buf, {
        fileName: fName,
        sheetName: overrides?.sheetName !== undefined ? overrides.sheetName : pokSheetName || undefined,
        importMode: overrides?.importMode ?? pokImportMode,
        revisiInterpretMode: overrides?.revisiInterpretMode ?? pokRevisiInterpretMode,
        defaultUnitId: overrides?.defaultUnitId ?? pokDefaultUnitId,
        defaultTargetPct: overrides?.targetPct ?? pokTargetPct,
        tahun: overrides?.tahun ?? pokTahun,
        unitKerja: snapshot.unitKerja,
        existingRencana: snapshot.rencanaBelanja,
        existingPagu: paguBelanjaList,
        existingRevisi: revisiList,
      });
      if (overrides?.syncDetectedYear && result.detectedTahun) {
        setPokTahun(result.detectedTahun);
      }
      setPokParseResult(result);
      setPokSheetName(result.sheetName);
      setPokRows(result.rows);
      setPokParseError('');
    } catch (err) {
      setPokParseResult(null);
      setPokRows([]);
      setPokParseError(err instanceof Error ? err.message : 'Gagal membaca file POK.');
    } finally {
      setPokParsing(false);
    }
  };

  const handleOpenPokModal = () => {
    const initialMode: PokImportMode = mode === 'revisi' ? 'revisi' : 'rencana';
    const initialTw: 1 | 2 | 3 | 4 = initialMode === 'rencana' ? 1 : selectedCumulativeTw;
    const initialUnit = unitFilter !== 'ALL' ? unitFilter : 'UNIT-UMUM';
    setPokImportMode(initialMode);
    setPokTahun(activeBudgetYear);
    setPokTriwulan(initialTw);
    setPokTanggalRevisi(todayWib);
    setPokDefaultUnitId(initialUnit);
    setPokNomorDokumen('');
    setPokFileName('');
    setPokFileBuffer(null);
    setPokSheetName('');
    setPokParseResult(null);
    setPokRows([]);
    setPokParseError('');
    setPokParsing(false);
    setPokOpen(true);
  };

  const handlePokFileSelect = async (file: File | undefined) => {
    if (!file) return;
    try {
      const buffer = await file.arrayBuffer();
      setPokFileName(file.name);
      setPokFileBuffer(buffer);
      await reparsePokFile({ buffer, fileName: file.name, sheetName: '', syncDetectedYear: true });
    } catch (err) {
      setPokParseError(err instanceof Error ? err.message : 'Tidak dapat membaca file yang dipilih.');
    }
  };

  const handleChangePokRowUnit = (rowNumber: number, nextUnitId: string) => {
    const unitObj = unit2List.find((u) => u.unitId === nextUnitId);
    const nextLabel = unitObj?.kodeUnit || unitObj?.namaUnit || nextUnitId;
    setPokRows((prev) =>
      prev.map((row) =>
        row.rowNumber === rowNumber ? { ...row, unitId: nextUnitId, unitLabel: nextLabel } : row,
      ),
    );
  };

  const handleApplyDefaultUnitToAllPokRows = () => {
    const unitObj = unit2List.find((u) => u.unitId === pokDefaultUnitId);
    const nextLabel = unitObj?.kodeUnit || unitObj?.namaUnit || pokDefaultUnitId;
    setPokRows((prev) => prev.map((row) => ({ ...row, unitId: pokDefaultUnitId, unitLabel: nextLabel })));
  };

  const handleDownloadPokTemplate = async (format: 'xlsx' | 'csv') => {
    const { buildPokTemplateCsv, buildPokTemplateWorkbook } = await import('../utils/pokParser');
    if (format === 'xlsx') {
      const bytes = buildPokTemplateWorkbook(pokImportMode, snapshot.unitKerja);
      const copy = new Uint8Array(bytes.length);
      copy.set(bytes);
      const blob = new Blob([copy.buffer], {
        type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = pokImportMode === 'rencana' ? 'Template_POK_Rencana.xlsx' : 'Template_POK_Revisi.xlsx';
      a.click();
      URL.revokeObjectURL(url);
      return;
    }
    const csv = buildPokTemplateCsv(pokImportMode, snapshot.unitKerja);
    const blob = new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = pokImportMode === 'rencana' ? 'Template_POK_Rencana.csv' : 'Template_POK_Revisi.csv';
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleTogglePokRow = (rowNumber: number) => {
    setPokRows((prev) =>
      prev.map((row) =>
        row.rowNumber === rowNumber && row.valid ? { ...row, selected: !row.selected } : row,
      ),
    );
  };

  const handleToggleAllPokValid = (checked: boolean) => {
    setPokRows((prev) => prev.map((row) => (row.valid ? { ...row, selected: checked } : row)));
  };

  const pokSummaryStats = useMemo(() => {
    let validCount = 0;
    let selectedCount = 0;
    let skippedCount = 0;
    let totalPagu = 0;
    let totalAdd = 0;
    let totalSub = 0;
    for (const r of pokRows) {
      if (!r.valid) {
        skippedCount++;
        continue;
      }
      validCount++;
      if (!r.selected) continue;
      selectedCount++;
      totalPagu += r.paguAwal;
      if (r.jenisRevisi === 'Pengurangan') {
        totalSub += r.nominalRevisi;
      } else {
        totalAdd += r.nominalRevisi;
      }
    }
    return {
      totalRows: pokRows.length,
      validCount,
      selectedCount,
      skippedCount,
      totalPagu,
      totalAdd,
      totalSub,
      netRevisi: totalAdd - totalSub,
    };
  }, [pokRows]);

  const handleSubmitPokImport = async () => {
    const selectedRows = pokRows.filter((r) => r.valid && r.selected);
    if (selectedRows.length === 0) {
      notify('error', 'Pilih minimal 1 baris data POK yang valid untuk diimpor.');
      return;
    }
    setPokSubmitting(true);
    try {
      const isFaDetailUpload =
        pokFileName.toLowerCase().endsWith('.pdf') || Boolean(pokParseResult?.sheetName.startsWith('PDF'));
      const payloadItems =
        pokImportMode === 'rencana'
          ? selectedRows.map((r) => ({
              unitId: r.unitId,
              jenisBelanja: r.jenisBelanja,
              akunBelanja: r.akunBelanja,
              uraian: r.uraian,
              pagu: r.paguAwal,
              targetRealisasi: r.targetRealisasi,
            }))
          : selectedRows.map((r) => ({
              unitId: r.unitId,
              jenisBelanja: r.jenisBelanja,
              akunBelanja: r.akunBelanja,
              uraian: r.uraian,
              ...(isFaDetailUpload ? { pagu: r.paguRevisi } : {}),
              jenisRevisi: r.jenisRevisi,
              nominalRevisi: r.nominalRevisi,
              keterangan: r.keterangan,
            }));

      const res = (await performAction('importPokBelanja', {
        importMode: pokImportMode,
        sourceType: isFaDetailUpload ? 'fa-detail-16' : 'pok',
        tahun: pokTahun,
        triwulan: pokTriwulan,
        tanggalRevisi: pokTanggalRevisi,
        nomorDokumen: pokNomorDokumen,
        ...(isFaDetailUpload && pokImportMode === 'revisi'
          ? { paguTotalDokumen: selectedRows.reduce((s, r) => s + r.paguRevisi, 0) }
          : {}),
        defaultUnitId: pokDefaultUnitId,
        duplicateStrategy: pokDuplicateStrategy,
        items: payloadItems,
      })) as { insertedCount?: number; updatedCount?: number; netNominal?: number } | undefined;

      if (pokImportMode === 'rencana') {
        if (isFaDetailUpload) {
          notify(
            'success',
            `Data FA Detail TA ${pokTahun} berhasil dimasukkan ke Daftar Pagu Belanja: ${res?.insertedCount ?? selectedRows.length} baru, ${res?.updatedCount ?? 0} diperbarui.`,
          );
        } else {
          notify(
            'success',
            `Impor POK Rencana TW ${TRIWULAN_ROMAN[pokTriwulan]} TA ${pokTahun} selesai: ${res?.insertedCount ?? selectedRows.length} baru, ${res?.updatedCount ?? 0} diperbarui.`,
          );
        }
        setActiveMenu('belanja-rencana');
      } else {
        notify(
          'success',
          `Impor POK Revisi TW ${TRIWULAN_ROMAN[pokTriwulan]} TA ${pokTahun} selesai: ${res?.insertedCount ?? selectedRows.length} akun direkam.`,
        );
        setActiveMenu('belanja-revisi');
      }
      setPokOpen(false);
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Gagal mengimpor data POK.');
    } finally {
      setPokSubmitting(false);
    }
  };

  const handleOpenEditRencana = (item: RencanaBelanja) => {
    if (isRencanaScopedToUnit && !isRencanaInUserUnit(item, currentUser)) {
      notify('error', 'Anda hanya dapat mengubah rencana belanja unit kerja Anda sendiri.');
      return;
    }
    const itemBulan =
      item.bulan && item.bulan >= 1 && item.bulan <= 12
        ? item.bulan
        : Math.min(12, Math.max(1, ((item.triwulan || 1) - 1) * 3 + 1));
    setEditingRencanaId(item.rencanaId);
    setEditingRealisasiId(null);
    setTahun(item.tahun || activeBudgetYear);
    setBulanRencana(itemBulan);
    setTriwulan((item.triwulan || Math.ceil(itemBulan / 3)) as 1 | 2 | 3 | 4);
    setUnitId(
      isRencanaScopedToUnit && scopedRencanaUnitId
        ? scopedRencanaUnitId
        : item.unitId || unit2List[0]?.unitId || 'UNIT-UMUM',
    );
    setJenisBelanja(resolveJenisBelanjaKode(item.akunBelanja, item.jenisBelanja));
    setAkunBelanja(item.akunBelanja || '');
    setUraian(item.uraian || '');
    setSelectedPokRefKey('');
    setPagu(Number(item.pagu || 0));
    setTargetRealisasi(Number(item.targetRealisasi || 0));
    setFormOpen(true);
  };

  const handleSaveRencana = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    if (isRencanaScopedToUnit && !scopedRencanaUnitId) {
      notify('error', 'Akun Sekretaris Pimpinan Tingkat 2 belum memiliki unit kerja yang valid.');
      setSubmitting(false);
      return;
    }
    const effectiveRencanaUnitId = isRencanaScopedToUnit ? scopedRencanaUnitId : unitId;
    try {
      const computedTw = Math.ceil(bulanRencana / 3) as 1 | 2 | 3 | 4;
      if (editingRencanaId) {
        await performAction('updateRencanaBelanja', {
          rencanaId: editingRencanaId,
          tahun,
          triwulan: computedTw,
          bulan: bulanRencana,
          unitId: effectiveRencanaUnitId,
          jenisBelanja,
          akunBelanja,
          uraian,
          pagu,
          targetRealisasi,
        });
        notify('success', `Rencana belanja bulan ${formatBulanNama(bulanRencana)} ${tahun} berhasil diperbarui.`);
      } else {
        await performAction('saveRencanaBelanja', {
          tahun,
          triwulan: computedTw,
          bulan: bulanRencana,
          unitId: effectiveRencanaUnitId,
          jenisBelanja,
          akunBelanja,
          uraian,
          pagu,
          targetRealisasi,
        });
        notify('success', `Rencana belanja bulan ${formatBulanNama(bulanRencana)} ${tahun} berhasil direkam.`);
      }
      setFormOpen(false);
      setEditingRencanaId(null);
      setUraian('');
      setSelectedPokRefKey('');
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Gagal menyimpan rencana belanja.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleOpenEditRencanaUnit = (item: RencanaBelanja) => {
    setEditUnitTarget(item);
    setEditUnitId(item.unitId || unit2List[0]?.unitId || 'UNIT-UMUM');
  };

  const handleSaveEditRencanaUnit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editUnitTarget || !editUnitId) return;
    if (editUnitId === editUnitTarget.unitId) {
      setEditUnitTarget(null);
      return;
    }
    setEditUnitSubmitting(true);
    try {
      await performAction('updateRencanaBelanjaUnit', {
        rencanaId: editUnitTarget.rencanaId,
        unitId: editUnitId,
      });
      const nextUnitObj = snapshot.unitKerja.find((u) => u.unitId === editUnitId);
      notify(
        'success',
        `Unit kerja rencana belanja berhasil diubah menjadi ${nextUnitObj?.namaUnit || editUnitId}.`,
      );
      setEditUnitTarget(null);
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Gagal mengubah unit kerja rencana belanja.');
    } finally {
      setEditUnitSubmitting(false);
    }
  };

  const handleChangeDaftarPaguUnit = async (item: DaftarPaguBelanjaItem, nextUnitId: string) => {
    if (!canEditRencanaUnit) {
      notify('error', 'Fitur edit Unit Kerja hanya dapat dilakukan oleh Pelaksana Keuangan.');
      return;
    }
    if (!nextUnitId || nextUnitId === item.unitId) return;

    const normText = (val?: string) => String(val || '').toLowerCase().replace(/\s+/g, ' ').trim();
    const extractCode = (val?: string) => {
      const m = String(val || '').match(/\b(5[123]\d{4})\b/);
      return m ? m[1] : normText(val);
    };
    const itemUraianNorm = normText(item.uraian);
    const matchingYearRevisiIds = revisiList
      .filter((rev) => {
        if (Number(rev.tahun) !== Number(item.tahun)) return false;
        if (rev.unitId !== item.unitId) return false;
        if (item.akunKode && extractCode(rev.akunBelanja) !== item.akunKode) return false;
        const revUraian = normText(rev.uraian);
        return !revUraian || !itemUraianNorm || revUraian === itemUraianNorm;
      })
      .map((rev) => rev.revisiId);
    const mergedRevisiIds = Array.from(new Set([...item.revisiIds, ...matchingYearRevisiIds]));

    setSavingPaguItemKey(item.key);
    try {
      await performAction('updatePaguBelanjaUnit', {
        paguIds: item.paguIds,
        rencanaIds: item.rencanaIds,
        revisiIds: mergedRevisiIds,
        unitId: nextUnitId,
        label: `${item.akunBelanja} · ${item.uraian}`,
      });
      const nextUnitObj = snapshot.unitKerja.find((u) => u.unitId === nextUnitId);
      notify(
        'success',
        `Unit kerja untuk ${item.akunBelanja} diubah menjadi ${nextUnitObj?.namaUnit || nextUnitId}.`,
      );
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Gagal mengubah unit kerja daftar pagu.');
    } finally {
      setSavingPaguItemKey(null);
    }
  };

  const handleSaveRevisi = async (e: React.FormEvent) => {
    e.preventDefault();
    if (revNominal <= 0) {
      notify('error', 'Nominal revisi harus lebih besar dari Rp 0.');
      return;
    }
    if (revJenisRevisi === 'Pengurangan' && revisiSimulation.paguBerjalanSesudah < 0) {
      notify('error', 'Nominal pengurangan melebihi sisa pagu berjalan pada triwulan & unit tersebut.');
      return;
    }
    setSubmitting(true);
    try {
      await performAction('saveRevisiBelanja', {
        tahun: revTahun,
        triwulan: revTriwulan,
        tanggalRevisi: revTanggal,
        unitId: revUnitId,
        jenisBelanja: revJenisBelanja,
        akunBelanja: revAkunBelanja,
        uraian: revUraian,
        jenisRevisi: revJenisRevisi,
        nominalRevisi: revNominal,
        nomorDokumen: revNomorDokumen,
        keterangan: revKeterangan,
      });
      notify(
        'success',
        `Revisi ${revJenisRevisi.toLowerCase()} pagu TW ${TRIWULAN_ROMAN[revTriwulan]} berhasil dicatat.`,
      );
      setFormOpen(false);
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Gagal menyimpan revisi anggaran.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleDeleteRevisi = async (revisiId: string) => {
    try {
      await performAction('deleteRevisiBelanja', { revisiId });
      notify('success', 'Data revisi anggaran berhasil dihapus.');
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Gagal menghapus data revisi.');
    }
  };

  // --- Handlers Form FA Detail 16 (Pagu Awal & Revisi Pagu) ---
  const isFaRevisiFieldsActive = faJenisData === 'Revisi' && canManageKeuangan;
  const faDerivedTriwulan = Math.ceil(Math.min(12, Math.max(1, faBulan || 1)) / 3) as 1 | 2 | 3 | 4;

  const suggestedNextRevisiKe = useMemo(() => {
    let maxKe = 0;
    for (const doc of paguDokumenList) {
      if (Number(doc.tahun) === Number(faTahun) && doc.jenisData === 'Revisi') {
        const k = Number(doc.revisiKe) || 0;
        if (k > maxKe) maxKe = k;
      }
    }
    for (const rev of revisiList) {
      if (Number(rev.tahun) === Number(faTahun)) {
        const k = Number(rev.revisiKe) || 0;
        if (k > maxKe) maxKe = k;
      }
    }
    return maxKe + 1;
  }, [paguDokumenList, revisiList, faTahun]);

  const reparseFaDetail16File = async (overrides?: {
    buffer?: ArrayBuffer | null;
    fileName?: string;
    jenisData?: 'Pagu Awal' | 'Revisi';
    defaultUnitId?: string;
    tahun?: number;
    revisiKe?: number;
    syncDetectedMeta?: boolean;
  }) => {
    const buf = overrides?.buffer !== undefined ? overrides.buffer : faFileBuffer;
    const fName = overrides?.fileName ?? faFileName;
    if (!buf || !fName) return;
    const targetJenisData = overrides?.jenisData ?? faJenisData;
    const targetMode: PokImportMode = targetJenisData === 'Revisi' ? 'revisi' : 'rencana';
    const targetTahun = overrides?.tahun ?? faTahun;
    const activeSliceForUpload = resolveActiveBudgetSlice({
      rencanaBelanja: snapshot.rencanaBelanja,
      paguBelanja: paguBelanjaList,
      revisiBelanja: revisiList,
      paguDokumen: paguDokumenList,
      defaultPaguByYear,
      tahun: targetTahun,
    });
    setFaParsing(true);
    try {
      const { parseFaDetail16Pdf } = await import('../utils/pokParser');
      const result = await parseFaDetail16Pdf(buf, {
        fileName: fName,
        importMode: targetMode,
        revisiInterpretMode: 'compare-pagu',
        preserveAllPositiveAccounts: targetMode === 'revisi',
        defaultUnitId: overrides?.defaultUnitId ?? faDefaultUnitId,
        defaultTargetPct: 100,
        tahun: targetTahun,
        unitKerja: snapshot.unitKerja,
        existingRencana: activeSliceForUpload.rencanaBelanja,
        existingPagu: activeSliceForUpload.paguBelanja,
        existingRevisi: activeSliceForUpload.revisiBelanja,
      });
      let finalResult = result;
      if (overrides?.syncDetectedMeta) {
        if (result.detectedTahun) setFaTahun(result.detectedTahun);
        if (result.detectedBulan) setFaBulan(result.detectedBulan);
        if (result.detectedNomorSpDipa) {
          setFaNomorSpDipa(result.detectedNomorSpDipa);
        }
        if (
          targetMode === 'revisi' &&
          result.detectedTahun &&
          result.detectedTahun !== targetTahun
        ) {
          const detectedSlice = resolveActiveBudgetSlice({
            rencanaBelanja: snapshot.rencanaBelanja,
            paguBelanja: paguBelanjaList,
            revisiBelanja: revisiList,
            paguDokumen: paguDokumenList,
            defaultPaguByYear,
            tahun: result.detectedTahun,
          });
          finalResult = await parseFaDetail16Pdf(buf, {
            fileName: fName,
            importMode: targetMode,
            revisiInterpretMode: 'compare-pagu',
            preserveAllPositiveAccounts: true,
            defaultUnitId: overrides?.defaultUnitId ?? faDefaultUnitId,
            defaultTargetPct: 100,
            tahun: result.detectedTahun,
            unitKerja: snapshot.unitKerja,
            existingRencana: detectedSlice.rencanaBelanja,
            existingPagu: detectedSlice.paguBelanja,
            existingRevisi: detectedSlice.revisiBelanja,
          });
        }
      }
      setFaParseResult(finalResult);
      setFaRows(finalResult.rows);
      setFaParseError('');
    } catch (err) {
      setFaParseResult(null);
      setFaRows([]);
      setFaParseError(err instanceof Error ? err.message : 'Gagal membaca PDF FA Detail 16.');
    } finally {
      setFaParsing(false);
    }
  };

  const handleFaJenisDataChange = (nextJenis: 'Pagu Awal' | 'Revisi') => {
    setFaJenisData(nextJenis);
    if (nextJenis === 'Revisi') {
      setFaRevisiKe(suggestedNextRevisiKe);
    }
    if (faFileBuffer) {
      void reparseFaDetail16File({ jenisData: nextJenis });
    }
  };

  const handleFaFileSelect = async (file: File | undefined) => {
    if (!file) return;
    if (!file.name.toLowerCase().endsWith('.pdf')) {
      setFaParseError('File unggahan harus berupa PDF FA Detail 16 (.pdf).');
      return;
    }
    try {
      const buffer = await file.arrayBuffer();
      setFaFileName(file.name);
      setFaFileBuffer(buffer);
      await reparseFaDetail16File({
        buffer,
        fileName: file.name,
        syncDetectedMeta: true,
      });
    } catch (err) {
      setFaParseError(err instanceof Error ? err.message : 'Tidak dapat membaca file PDF yang dipilih.');
    }
  };

  const handleChangeFaRowUnit = (rowNumber: number, nextUnitId: string) => {
    const unitObj = unit2List.find((u) => u.unitId === nextUnitId);
    const nextLabel = unitObj?.kodeUnit || unitObj?.namaUnit || nextUnitId;
    setFaRows((prev) =>
      prev.map((row) =>
        row.rowNumber === rowNumber ? { ...row, unitId: nextUnitId, unitLabel: nextLabel } : row,
      ),
    );
  };

  const handleApplyDefaultUnitToAllFaRows = () => {
    const unitObj = unit2List.find((u) => u.unitId === faDefaultUnitId);
    const nextLabel = unitObj?.kodeUnit || unitObj?.namaUnit || faDefaultUnitId;
    setFaRows((prev) => prev.map((row) => ({ ...row, unitId: faDefaultUnitId, unitLabel: nextLabel })));
  };

  const handleToggleFaRow = (rowNumber: number) => {
    setFaRows((prev) =>
      prev.map((row) =>
        row.rowNumber === rowNumber && row.valid ? { ...row, selected: !row.selected } : row,
      ),
    );
  };

  const handleToggleAllFaValid = (checked: boolean) => {
    setFaRows((prev) => prev.map((row) => (row.valid ? { ...row, selected: checked } : row)));
  };

  const handleResetFaForm = () => {
    setFaFileName('');
    setFaFileBuffer(null);
    setFaParseResult(null);
    setFaRows([]);
    setFaParseError('');
  };

  const faSummaryStats = useMemo(() => {
    let validCount = 0;
    let selectedCount = 0;
    let skippedCount = 0;
    let totalPagu = 0;
    let totalPdfRevisiPagu = 0;
    let totalAdd = 0;
    let totalSub = 0;
    for (const r of faRows) {
      if (!r.valid) {
        skippedCount++;
        continue;
      }
      validCount++;
      if (!r.selected) continue;
      selectedCount++;
      totalPagu += r.paguAwal;
      totalPdfRevisiPagu += r.paguRevisi;
      if (r.jenisRevisi === 'Pengurangan') {
        totalSub += r.nominalRevisi;
      } else {
        totalAdd += r.nominalRevisi;
      }
    }
    return {
      totalRows: faRows.length,
      validCount,
      selectedCount,
      skippedCount,
      totalPagu,
      totalPdfRevisiPagu,
      totalAdd,
      totalSub,
      netRevisi: totalAdd - totalSub,
    };
  }, [faRows]);

  const handleSubmitFaDetail16 = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canManageKeuangan) {
      notify('error', 'Anda tidak memiliki hak akses untuk merekam data Pagu/Revisi Pagu.');
      return;
    }
    if (!faTahun || faTahun < 2000) {
      notify('error', 'Isi Tahun Anggaran dengan benar.');
      return;
    }
    if (!faTanggal) {
      notify('error', 'Isi Tanggal perekaman terlebih dahulu.');
      return;
    }
    if (!faNomorSpDipa.trim()) {
      notify('error', 'Nomor SP DIPA wajib diisi.');
      return;
    }
    if (faJenisData === 'Revisi') {
      if (!faRevisiKe || faRevisiKe < 1) {
        notify('error', 'Isi Revisi Keberapa (minimal 1).');
        return;
      }
      if (!faJenisRevisi) {
        notify('error', 'Pilih Jenis Revisi terlebih dahulu.');
        return;
      }
    }
    const selectedRows = faRows.filter((r) => r.valid && r.selected);
    if (selectedRows.length === 0) {
      notify('error', 'Unggah PDF FA Detail 16 dan pilih minimal 1 baris akun valid.');
      return;
    }

    const importMode: PokImportMode = faJenisData === 'Revisi' ? 'revisi' : 'rencana';
    const safeBulan = Math.min(12, Math.max(1, Math.round(faBulan || 1)));
    const safeTw = Math.ceil(safeBulan / 3) as 1 | 2 | 3 | 4;
    const paguTotalDokumen =
      importMode === 'rencana' ? faSummaryStats.totalPagu : faSummaryStats.totalPdfRevisiPagu;

    setFaSubmitting(true);
    try {
      const payloadItems =
        importMode === 'rencana'
          ? selectedRows.map((r) => ({
              unitId: r.unitId,
              jenisBelanja: r.jenisBelanja,
              akunBelanja: r.akunBelanja,
              uraian: r.uraian,
              pagu: r.paguAwal,
              targetRealisasi: r.targetRealisasi,
            }))
          : selectedRows.map((r) => ({
              unitId: r.unitId,
              jenisBelanja: r.jenisBelanja,
              akunBelanja: r.akunBelanja,
              uraian: r.uraian,
              pagu: r.paguRevisi,
              jenisRevisi: r.jenisRevisi,
              nominalRevisi: r.nominalRevisi,
              revisiKe: faRevisiKe,
              kategoriRevisi: faJenisRevisi,
              keterangan: `${faJenisRevisi} Ke-${faRevisiKe} · ${r.uraian}`,
            }));

      const res = (await performAction('importPokBelanja', {
        importMode,
        sourceType: 'fa-detail-16',
        tahun: faTahun,
        bulan: safeBulan,
        triwulan: safeTw,
        tanggalDokumen: faTanggal,
        tanggalRevisi: faTanggal,
        nomorDokumen: faNomorSpDipa.trim(),
        revisiKe: importMode === 'revisi' ? faRevisiKe : undefined,
        kategoriRevisi: importMode === 'revisi' ? faJenisRevisi : undefined,
        paguTotalDokumen,
        ...(importMode === 'revisi' ? { netRevisiDokumen: faSummaryStats.netRevisi } : {}),
        defaultUnitId: faDefaultUnitId,
        duplicateStrategy: 'upsert',
        items: payloadItems,
      })) as { insertedCount?: number; updatedCount?: number } | undefined;

      setSelectedBudgetYear(faTahun);
      setPage(1);
      if (importMode === 'rencana') {
        notify(
          'success',
          `Pagu Awal FA Detail 16 TA ${faTahun} (${faNomorSpDipa.trim()}) berhasil direkam: ${res?.insertedCount ?? selectedRows.length} akun. Centang Default dan klik Simpan untuk mengaktifkan.`,
        );
      } else {
        notify(
          'success',
          `Revisi Pagu ke-${faRevisiKe} (${faJenisRevisi}) TA ${faTahun} berhasil direkam: ${res?.insertedCount ?? selectedRows.length} akun. Centang Default dan klik Simpan untuk mengaktifkan.`,
        );
      }
      handleResetFaForm();
      setFaNomorSpDipa('');
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Gagal menyimpan data FA Detail 16.');
    } finally {
      setFaSubmitting(false);
    }
  };

  const handleToggleDefaultPaguDoc = (dokumenId: string) => {
    if (!canManageKeuangan) return;
    setSelectedDefaultDocId((prev) => (prev === dokumenId ? '' : dokumenId));
  };

  const handleSaveDefaultPagu = async () => {
    if (!canManageKeuangan) {
      notify('error', 'Hanya Admin atau Pelaksana Keuangan yang dapat menetapkan Pagu Default.');
      return;
    }
    if (!selectedDefaultDocId) {
      notify('error', 'Pilih terlebih dahulu baris pagu pada kolom Default.');
      return;
    }
    const targetDoc = paguHistoryForYear.find((d) => d.dokumenId === selectedDefaultDocId);
    const label = targetDoc
      ? `${targetDoc.jenisData}${targetDoc.revisiKe ? ` Ke-${targetDoc.revisiKe}` : ''} (${targetDoc.nomorDokumen})`
      : selectedDefaultDocId;
    setSavingDefaultPagu(true);
    try {
      await performAction('setDefaultPagu', {
        tahun: activeBudgetYear,
        dokumenId: selectedDefaultDocId,
        label,
      });
      notify(
        'success',
        `Pagu Default TA ${activeBudgetYear} (${label}) berhasil disimpan dan diaktifkan untuk perhitungan rencana & realisasi belanja.`,
      );
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Gagal menyimpan pilihan Pagu Default.');
    } finally {
      setSavingDefaultPagu(false);
    }
  };

  const handleDeletePaguHistoryDoc = async (doc: PaguDokumenDisplayItem) => {
    if (!canManageKeuangan) return;
    const paguIds = doc.paguIds || [];
    const rencanaIds = doc.rencanaIds || [];
    const revisiIds = doc.revisiIds || [];
    const canDelete =
      doc.isPersisted || paguIds.length > 0 || rencanaIds.length > 0 || revisiIds.length > 0;
    if (!canDelete) {
      notify('error', 'Data riwayat pagu ini tidak memiliki referensi baris yang dapat dihapus.');
      return;
    }
    const label = `${doc.jenisData}${doc.revisiKe ? ` Ke-${doc.revisiKe}` : ''} (${doc.nomorDokumen || '-'})`;
    try {
      await performAction('deletePaguDokumen', {
        dokumenId: doc.dokumenId,
        isPersisted: doc.isPersisted,
        tahun: doc.tahun,
        paguIds,
        rencanaIds,
        revisiIds,
        label,
      });
      if (selectedDefaultDocId === doc.dokumenId) {
        setSelectedDefaultDocId('');
      }
      notify('success', `Riwayat ${label} berhasil dihapus.`);
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Gagal menghapus riwayat pagu.');
    }
  };

  // --- Unggah PDF FA Detail Realisasi Belanja (Periode Ini) ---
  const reparseRealisasiFaFile = async (overrides?: {
    buffer?: ArrayBuffer | null;
    fileName?: string;
    defaultUnitId?: string;
    tahun?: number;
    syncDetectedMeta?: boolean;
  }) => {
    const buf = overrides?.buffer !== undefined ? overrides.buffer : realisasiFaFileBuffer;
    const fName = overrides?.fileName ?? realisasiFaFileName;
    if (!buf || !fName) return;
    const targetTahun = overrides?.tahun ?? realisasiFaTahun;
    const targetDefaultUnit = overrides?.defaultUnitId ?? realisasiFaDefaultUnitId;
    const activeSliceForUpload = resolveActiveBudgetSlice({
      rencanaBelanja: snapshot.rencanaBelanja,
      paguBelanja: paguBelanjaList,
      revisiBelanja: revisiList,
      paguDokumen: paguDokumenList,
      defaultPaguByYear,
      tahun: targetTahun,
    });
    setRealisasiFaParsing(true);
    try {
      const { parseFaDetailRealisasiPdf } = await import('../utils/pokParser');
      const result = await parseFaDetailRealisasiPdf(buf, {
        fileName: fName,
        defaultUnitId: targetDefaultUnit,
        tahun: targetTahun,
        unitKerja: snapshot.unitKerja,
        existingRencana: activeSliceForUpload.rencanaBelanja,
        existingPagu: activeSliceForUpload.paguBelanja,
        existingRevisi: activeSliceForUpload.revisiBelanja,
      });
      let finalResult = result;
      if (overrides?.syncDetectedMeta) {
        if (result.detectedTahun) setRealisasiFaTahun(result.detectedTahun);
        if (result.detectedBulan) setRealisasiFaBulan(result.detectedBulan);
        if (result.detectedTahun && result.detectedTahun !== targetTahun) {
          const detectedSlice = resolveActiveBudgetSlice({
            rencanaBelanja: snapshot.rencanaBelanja,
            paguBelanja: paguBelanjaList,
            revisiBelanja: revisiList,
            paguDokumen: paguDokumenList,
            defaultPaguByYear,
            tahun: result.detectedTahun,
          });
          finalResult = await parseFaDetailRealisasiPdf(buf, {
            fileName: fName,
            defaultUnitId: targetDefaultUnit,
            tahun: result.detectedTahun,
            unitKerja: snapshot.unitKerja,
            existingRencana: detectedSlice.rencanaBelanja,
            existingPagu: detectedSlice.paguBelanja,
            existingRevisi: detectedSlice.revisiBelanja,
          });
        }
      }
      setRealisasiFaParseResult(finalResult);
      setRealisasiFaRows(finalResult.rows);
      setRealisasiFaParseError('');
    } catch (err) {
      setRealisasiFaParseResult(null);
      setRealisasiFaRows([]);
      setRealisasiFaParseError(
        err instanceof Error ? err.message : 'Gagal membaca PDF FA Detail Realisasi.',
      );
    } finally {
      setRealisasiFaParsing(false);
    }
  };

  const handleOpenRealisasiFaModal = () => {
    const initialUnit = unitFilter !== 'ALL' ? unitFilter : 'UNIT-UMUM';
    const initialBulan =
      bulanFilter !== 'ALL' ? bulanFilter : new Date().getMonth() + 1;
    setRealisasiFaTahun(activeBudgetYear);
    setRealisasiFaBulan(initialBulan);
    setRealisasiFaDefaultUnitId(initialUnit);
    setRealisasiFaFileName('');
    setRealisasiFaFileBuffer(null);
    setRealisasiFaParseResult(null);
    setRealisasiFaRows([]);
    setRealisasiFaParseError('');
    setRealisasiFaParsing(false);
    setRealisasiFaSearch('');
    setRealisasiFaOpen(true);
  };

  const handleRealisasiFaFileSelect = async (file: File | undefined) => {
    if (!file) return;
    if (!file.name.toLowerCase().endsWith('.pdf')) {
      setRealisasiFaParseError('File unggahan harus berupa PDF FA Detail (.pdf).');
      return;
    }
    try {
      const buffer = await file.arrayBuffer();
      setRealisasiFaFileName(file.name);
      setRealisasiFaFileBuffer(buffer);
      await reparseRealisasiFaFile({
        buffer,
        fileName: file.name,
        syncDetectedMeta: true,
      });
    } catch (err) {
      setRealisasiFaParseError(
        err instanceof Error ? err.message : 'Tidak dapat membaca file PDF yang dipilih.',
      );
    }
  };

  const handleChangeRealisasiFaRowUnit = (rowNumber: number, nextUnitId: string) => {
    const unitObj = unit2List.find((u) => u.unitId === nextUnitId);
    const nextLabel = unitObj?.kodeUnit || unitObj?.namaUnit || nextUnitId;
    setRealisasiFaRows((prev) =>
      prev.map((row) =>
        row.rowNumber === rowNumber ? { ...row, unitId: nextUnitId, unitLabel: nextLabel } : row,
      ),
    );
  };

  const handleApplyDefaultUnitToAllRealisasiFaRows = () => {
    const unitObj = unit2List.find((u) => u.unitId === realisasiFaDefaultUnitId);
    const nextLabel = unitObj?.kodeUnit || unitObj?.namaUnit || realisasiFaDefaultUnitId;
    setRealisasiFaRows((prev) =>
      prev.map((row) => ({
        ...row,
        unitId: realisasiFaDefaultUnitId,
        unitLabel: nextLabel,
      })),
    );
  };

  const handleToggleRealisasiFaRow = (rowNumber: number) => {
    setRealisasiFaRows((prev) =>
      prev.map((row) =>
        row.rowNumber === rowNumber && row.valid ? { ...row, selected: !row.selected } : row,
      ),
    );
  };

  const handleToggleAllRealisasiFaValid = (checked: boolean) => {
    setRealisasiFaRows((prev) => prev.map((row) => (row.valid ? { ...row, selected: checked } : row)));
  };

  const realisasiFaSummaryStats = useMemo(() => {
    let validCount = 0;
    let selectedCount = 0;
    let totalSelectedNominal = 0;
    for (const r of realisasiFaRows) {
      if (!r.valid) continue;
      validCount++;
      if (!r.selected) continue;
      selectedCount++;
      totalSelectedNominal += r.nominalRealisasi;
    }
    return {
      validCount,
      selectedCount,
      totalSelectedNominal,
      skippedZeroCount: realisasiFaParseResult?.skippedZeroCount || 0,
    };
  }, [realisasiFaRows, realisasiFaParseResult]);

  const existingFaBatchCountForSelectedMonth = useMemo(() => {
    return snapshot.realisasiBelanja.filter((r) => {
      const isFa =
        r.sourceType === 'fa-detail-16' ||
        String(r.batchId || '').startsWith('RLS-FA-') ||
        String(r.realisasiId || '').startsWith('RLS-FA-');
      if (!isFa) return false;
      const rBulan = Number(r.bulan) || ((Number(r.triwulan) || 1) - 1) * 3 + 1;
      return Number(r.tahun) === Number(realisasiFaTahun) && rBulan === Number(realisasiFaBulan);
    }).length;
  }, [snapshot.realisasiBelanja, realisasiFaTahun, realisasiFaBulan]);

  const filteredRealisasiFaRows = useMemo(() => {
    const q = realisasiFaSearch.trim().toLowerCase();
    if (!q) return realisasiFaRows;
    return realisasiFaRows.filter((r) => {
      const hay = `${r.akunBelanja} ${r.uraian} ${r.keterangan} ${r.unitLabel}`.toLowerCase();
      return hay.includes(q);
    });
  }, [realisasiFaRows, realisasiFaSearch]);

  const handleSubmitRealisasiFaImport = async () => {
    if (!canManageKeuangan) {
      notify('error', 'Anda tidak memiliki hak akses untuk mengimpor realisasi belanja.');
      return;
    }
    const selectedRows = realisasiFaRows.filter((r) => r.valid && r.selected && r.nominalRealisasi > 0);
    if (selectedRows.length === 0) {
      notify('error', 'Pilih minimal 1 baris akun realisasi FA Detail (> Rp 0) sebelum menyimpan.');
      return;
    }
    const safeBulan = Math.min(12, Math.max(1, Math.round(realisasiFaBulan || 1)));
    setRealisasiFaSubmitting(true);
    try {
      const res = (await performAction('importFaRealisasi', {
        tahun: realisasiFaTahun,
        bulan: safeBulan,
        items: selectedRows.map((r) => ({
          rencanaId: r.rencanaId,
          unitId: r.unitId,
          jenisBelanja: r.jenisBelanja,
          akunBelanja: r.akunBelanja,
          uraian: r.uraian,
          nominalRealisasi: r.nominalRealisasi,
          keterangan: r.keterangan,
        })),
      })) as { insertedCount?: number; replacedCount?: number; totalNominal?: number } | undefined;

      setSelectedBudgetYear(realisasiFaTahun);
      if (bulanFilter !== 'ALL' && bulanFilter !== safeBulan) {
        setBulanFilter(safeBulan);
      }
      setPage(1);
      setRealisasiFaOpen(false);
      const inserted = res?.insertedCount ?? selectedRows.length;
      const replaced = res?.replacedCount ?? 0;
      const totalAmt = res?.totalNominal ?? realisasiFaSummaryStats.totalSelectedNominal;
      const bulanNama = formatBulanNama(safeBulan) || `Bulan ${safeBulan}`;
      notify(
        'success',
        `Realisasi FA Detail ${bulanNama} ${realisasiFaTahun} berhasil direkam: ${inserted} akun (${formatRupiah(totalAmt)})${
          replaced > 0 ? `, menggantikan ${replaced} data batch FA sebelumnya` : ''
        }.`,
      );
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Gagal menyimpan realisasi FA Detail.');
    } finally {
      setRealisasiFaSubmitting(false);
    }
  };

  // --- Unggah Excel Rencana Belanja & Unduh Template Terisi Otomatis ---
  const templatePaguCountForModal = useMemo(() => {
    const res = buildDaftarPaguBelanja({
      rencanaBelanja: snapshot.rencanaBelanja,
      paguBelanja: paguBelanjaList,
      revisiBelanja: revisiList,
      paguDokumen: paguDokumenList,
      defaultPaguByYear,
      tahun: rencanaXlsTahun,
    });
    if (rencanaXlsTemplateUnitFilter === 'ALL') return res.items.length;
    return res.items.filter((item) => item.unitId === rencanaXlsTemplateUnitFilter).length;
  }, [
    snapshot.rencanaBelanja,
    paguBelanjaList,
    revisiList,
    paguDokumenList,
    defaultPaguByYear,
    rencanaXlsTahun,
    rencanaXlsTemplateUnitFilter,
  ]);

  const handleOpenRencanaXlsModal = () => {
    const fallbackUnit = isRencanaScopedToUnit
      ? scopedRencanaUnitId
      : unitFilter !== 'ALL'
        ? unitFilter
        : currentUser?.unitId && unit2List.some((u) => u.unitId === currentUser.unitId)
          ? currentUser.unitId
          : unit2List[0]?.unitId || 'UNIT-UMUM';
    const initialTemplateScope = isRencanaScopedToUnit
      ? scopedRencanaUnitId
      : unitFilter !== 'ALL'
        ? unitFilter
        : currentUser?.unitId &&
            !canManageKeuangan &&
            unit2List.some((u) => u.unitId === currentUser.unitId)
          ? currentUser.unitId
          : 'ALL';
    const initialBulan = bulanFilter !== 'ALL' ? bulanFilter : new Date().getMonth() + 1;
    const initialTw = Math.min(4, Math.max(1, Math.ceil(initialBulan / 3))) as 1 | 2 | 3 | 4;
    setRencanaXlsTahun(activeBudgetYear);
    setRencanaXlsFormat('matrix-12');
    setRencanaXlsBulan(initialBulan);
    setRencanaXlsTriwulan(initialTw);
    setRencanaXlsTemplateUnitFilter(initialTemplateScope);
    setRencanaXlsDefaultUnitId(fallbackUnit);
    setRencanaXlsDuplicateStrategy('upsert');
    setRencanaXlsFileName('');
    setRencanaXlsFileBuffer(null);
    setRencanaXlsSheetName('');
    setRencanaXlsParseResult(null);
    setRencanaXlsRows([]);
    setRencanaXlsParseError('');
    setRencanaXlsParsing(false);
    setRencanaXlsSearch('');
    setRencanaXlsFilterBulan('ALL');
    setRencanaXlsOpen(true);
  };

  const handleDownloadRencanaTemplate = async () => {
    try {
      const daftarPagu = buildDaftarPaguBelanja({
        rencanaBelanja: snapshot.rencanaBelanja,
        paguBelanja: paguBelanjaList,
        revisiBelanja: revisiList,
        paguDokumen: paguDokumenList,
        defaultPaguByYear,
        tahun: rencanaXlsTahun,
      });
      const { buildRencanaExcelTemplateWorkbook } = await import('../utils/pokParser');
      const bytes = buildRencanaExcelTemplateWorkbook({
        tahun: rencanaXlsTahun,
        format: rencanaXlsFormat,
        bulan: rencanaXlsBulan,
        triwulan: rencanaXlsTriwulan,
        unitFilter: rencanaXlsTemplateUnitFilter,
        unitKerja: snapshot.unitKerja,
        daftarPaguItems: daftarPagu.items,
        existingRencana: snapshot.rencanaBelanja,
        paguDokumen: paguDokumenList,
      });
      const blob = new Blob([bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer], {
        type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      const unitCode =
        rencanaXlsTemplateUnitFilter !== 'ALL'
          ? `_${(snapshot.unitKerja.find((u) => u.unitId === rencanaXlsTemplateUnitFilter)?.kodeUnit || rencanaXlsTemplateUnitFilter).replace(/[^a-zA-Z0-9_-]/g, '')}`
          : '';
      const modeSuffix =
        rencanaXlsFormat === 'single-month'
          ? `_${(formatBulanNama(rencanaXlsBulan) || `Bln${rencanaXlsBulan}`).replace(/\s+/g, '')}`
          : rencanaXlsFormat === 'quarterly-3'
            ? `_TW${TRIWULAN_ROMAN[rencanaXlsTriwulan]}`
            : '_12Bulan';
      a.href = url;
      a.download = `Template_Rencana_Belanja_${rencanaXlsTahun}${modeSuffix}${unitCode}.xlsx`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      notify(
        'success',
        templatePaguCountForModal > 0
          ? `Template Excel terisi ${templatePaguCountForModal} baris Daftar Pagu Default TA ${rencanaXlsTahun} berhasil diunduh.`
          : `Template contoh Rencana Belanja TA ${rencanaXlsTahun} berhasil diunduh.`,
      );
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Gagal membuat file template Excel.');
    }
  };

  const reparseRencanaExcelFile = async (overrides?: {
    buffer?: ArrayBuffer | null;
    fileName?: string;
    sheetName?: string;
    tahun?: number;
    defaultBulan?: number;
    defaultUnitId?: string;
    syncDetectedYear?: boolean;
  }) => {
    const buf = overrides?.buffer !== undefined ? overrides.buffer : rencanaXlsFileBuffer;
    const fName = overrides?.fileName ?? rencanaXlsFileName;
    if (!buf || !fName) return;

    const targetTahun = overrides?.tahun ?? rencanaXlsTahun;
    const targetBulan = overrides?.defaultBulan ?? rencanaXlsBulan;
    const targetUnit = overrides?.defaultUnitId ?? rencanaXlsDefaultUnitId;
    const targetSheet = overrides?.sheetName !== undefined ? overrides.sheetName : rencanaXlsSheetName || undefined;

    setRencanaXlsParsing(true);
    try {
      const { parseRencanaExcelFile } = await import('../utils/pokParser');
      const runParseForYear = (yr: number) => {
        const daftarPagu = buildDaftarPaguBelanja({
          rencanaBelanja: snapshot.rencanaBelanja,
          paguBelanja: paguBelanjaList,
          revisiBelanja: revisiList,
          paguDokumen: paguDokumenList,
          defaultPaguByYear,
          tahun: yr,
        });
        return parseRencanaExcelFile(buf, {
          fileName: fName,
          sheetName: targetSheet,
          tahun: yr,
          defaultBulan: targetBulan,
          defaultUnitId: targetUnit,
          unitKerja: snapshot.unitKerja,
          daftarPaguItems: daftarPagu.items,
          existingRencana: snapshot.rencanaBelanja,
          existingPagu: paguBelanjaList,
          existingRevisi: revisiList,
          realisasiBelanja: snapshot.realisasiBelanja,
          paguDokumen: paguDokumenList,
          defaultPaguByYear,
        });
      };

      let result = runParseForYear(targetTahun);
      if (overrides?.syncDetectedYear && result.detectedTahun && result.detectedTahun !== targetTahun) {
        setRencanaXlsTahun(result.detectedTahun);
        result = runParseForYear(result.detectedTahun);
      }

      const scopedRows =
        isRencanaScopedToUnit && scopedRencanaUnitId
          ? result.rows.map((row) =>
              row.unitId !== scopedRencanaUnitId
                ? {
                    ...row,
                    valid: false,
                    selected: false,
                    statusNote: 'Di luar unit kerja Anda (hanya boleh unit sendiri).',
                  }
                : row,
            )
          : result.rows;
      setRencanaXlsSheetName(result.sheetName);
      setRencanaXlsParseResult(result);
      setRencanaXlsRows(scopedRows);
      setRencanaXlsParseError('');
      setRencanaXlsFilterBulan('ALL');
    } catch (err) {
      setRencanaXlsParseResult(null);
      setRencanaXlsRows([]);
      setRencanaXlsParseError(
        err instanceof Error ? err.message : 'Gagal membaca file Excel rencana belanja.',
      );
    } finally {
      setRencanaXlsParsing(false);
    }
  };

  const handleRencanaXlsFileSelect = async (file: File | undefined) => {
    if (!file) return;
    const lower = file.name.toLowerCase();
    if (!lower.endsWith('.xlsx') && !lower.endsWith('.xls') && !lower.endsWith('.csv') && !lower.endsWith('.tsv')) {
      setRencanaXlsParseError('Format file harus berupa Excel (.xlsx / .xls) atau CSV (.csv).');
      return;
    }
    try {
      const buffer = await file.arrayBuffer();
      setRencanaXlsFileName(file.name);
      setRencanaXlsFileBuffer(buffer);
      setRencanaXlsSheetName('');
      await reparseRencanaExcelFile({
        buffer,
        fileName: file.name,
        sheetName: '',
        syncDetectedYear: true,
      });
    } catch (err) {
      setRencanaXlsParseError(
        err instanceof Error ? err.message : 'Tidak dapat membaca file Excel yang dipilih.',
      );
    }
  };

  const handleChangeRencanaXlsRowUnit = (rowNumber: number, nextUnitId: string) => {
    if (isRencanaScopedToUnit && nextUnitId !== scopedRencanaUnitId) return;
    const unitObj = unit2List.find((u) => u.unitId === nextUnitId);
    const nextLabel = unitObj?.kodeUnit || unitObj?.namaUnit || nextUnitId;
    setRencanaXlsRows((prev) =>
      prev.map((row) =>
        row.rowNumber === rowNumber ? { ...row, unitId: nextUnitId, unitLabel: nextLabel } : row,
      ),
    );
  };

  const handleApplyDefaultUnitToAllRencanaXlsRows = () => {
    if (isRencanaScopedToUnit) return;
    const unitObj = unit2List.find((u) => u.unitId === rencanaXlsDefaultUnitId);
    const nextLabel = unitObj?.kodeUnit || unitObj?.namaUnit || rencanaXlsDefaultUnitId;
    setRencanaXlsRows((prev) =>
      prev.map((row) => ({
        ...row,
        unitId: rencanaXlsDefaultUnitId,
        unitLabel: nextLabel,
      })),
    );
  };

  const handleToggleRencanaXlsRow = (rowNumber: number) => {
    setRencanaXlsRows((prev) =>
      prev.map((row) =>
        row.rowNumber === rowNumber && row.valid ? { ...row, selected: !row.selected } : row,
      ),
    );
  };

  const handleToggleAllRencanaXlsValid = (checked: boolean) => {
    setRencanaXlsRows((prev) => prev.map((row) => (row.valid ? { ...row, selected: checked } : row)));
  };

  const rencanaXlsSummaryStats = useMemo(() => {
    let validCount = 0;
    let selectedCount = 0;
    let totalTargetNominal = 0;
    let overPaguSelectedCount = 0;
    for (const r of rencanaXlsRows) {
      if (!r.valid) continue;
      validCount++;
      if (!r.selected) continue;
      selectedCount++;
      totalTargetNominal += r.targetRealisasi;
      if (r.isOverPagu) overPaguSelectedCount++;
    }
    return {
      validCount,
      selectedCount,
      totalTargetNominal,
      overPaguSelectedCount,
      skippedZeroCount: rencanaXlsParseResult?.skippedZeroCount || 0,
    };
  }, [rencanaXlsRows, rencanaXlsParseResult]);

  const filteredRencanaXlsRows = useMemo(() => {
    const q = rencanaXlsSearch.trim().toLowerCase();
    return rencanaXlsRows.filter((r) => {
      if (rencanaXlsFilterBulan !== 'ALL' && r.bulan !== rencanaXlsFilterBulan) return false;
      if (!q) return true;
      const bulanNama = (formatBulanNama(r.bulan) || '').toLowerCase();
      const hay = `${r.akunBelanja} ${r.uraian} ${r.unitLabel} ${bulanNama} ${r.statusNote}`.toLowerCase();
      return hay.includes(q);
    });
  }, [rencanaXlsRows, rencanaXlsSearch, rencanaXlsFilterBulan]);

  const handleSubmitRencanaXlsImport = async () => {
    if (!canManageRencana) {
      notify('error', 'Anda tidak memiliki hak akses untuk mengimpor rencana belanja.');
      return;
    }
    if (isRencanaScopedToUnit && !scopedRencanaUnitId) {
      notify('error', 'Akun Sekretaris Pimpinan Tingkat 2 belum memiliki unit kerja yang valid.');
      return;
    }
    const selectedRows = rencanaXlsRows.filter(
      (r) =>
        r.valid &&
        r.selected &&
        r.targetRealisasi > 0 &&
        (!isRencanaScopedToUnit || r.unitId === scopedRencanaUnitId),
    );
    if (selectedRows.length === 0) {
      notify('error', 'Pilih minimal 1 baris rencana belanja (> Rp 0) pada unit kerja Anda sebelum menyimpan.');
      return;
    }
    setRencanaXlsSubmitting(true);
    try {
      const res = (await performAction('importRencanaExcel', {
        tahun: rencanaXlsTahun,
        defaultUnitId: isRencanaScopedToUnit ? scopedRencanaUnitId : rencanaXlsDefaultUnitId,
        duplicateStrategy: rencanaXlsDuplicateStrategy,
        items: selectedRows.map((r) => ({
          tahun: r.tahun || rencanaXlsTahun,
          bulan: r.bulan,
          unitId: isRencanaScopedToUnit ? scopedRencanaUnitId : r.unitId,
          jenisBelanja: r.jenisBelanja,
          akunBelanja: r.akunBelanja,
          uraian: r.uraian,
          pagu: r.paguEfektif > 0 ? r.paguEfektif : r.targetRealisasi,
          targetRealisasi: r.targetRealisasi,
        })),
      })) as { insertedCount?: number; updatedCount?: number; totalTarget?: number } | undefined;

      setSelectedBudgetYear(rencanaXlsTahun);
      setPage(1);
      setRencanaXlsOpen(false);
      const inserted = res?.insertedCount ?? 0;
      const updated = res?.updatedCount ?? 0;
      const totalAmt = res?.totalTarget ?? rencanaXlsSummaryStats.totalTargetNominal;
      notify(
        'success',
        `Rencana belanja Excel TA ${rencanaXlsTahun} berhasil disimpan: ${inserted} baru${
          updated > 0 ? `, ${updated} diperbarui` : ''
        } (Total Target ${formatRupiah(totalAmt)}).`,
      );
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Gagal menyimpan rencana belanja Excel.');
    } finally {
      setRencanaXlsSubmitting(false);
    }
  };

  const handleOpenEditRealisasi = (item: RealisasiBelanja) => {
    const refRnc = realisasiReferenceOptions.find((r) => r.id === item.rencanaId);
    const akunText = item.akunBelanja || refRnc?.akunBelanja || '';
    const kodeJenis = resolveJenisBelanjaKode(akunText, item.jenisBelanja || refRnc?.jenisBelanja);
    const itemBulan = item.bulan && item.bulan >= 1 && item.bulan <= 12 ? item.bulan : 1;
    setEditingRealisasiId(item.realisasiId);
    setEditingRencanaId(null);
    setRencanaId(item.rencanaId || '');
    setRealisasiJenisBelanja(formatJenisBelanjaLabel(kodeJenis));
    setRealisasiAkunBelanja(akunText);
    setBulan(itemBulan);
    setRealisasiTriwulan((item.triwulan || Math.ceil(itemBulan / 3)) as 1 | 2 | 3 | 4);
    setNominalRealisasi(Number(item.nominalRealisasi || 0));
    setKeterangan(item.keterangan || '');
    setFormOpen(true);
  };

  const handleSaveRealisasi = async (e: React.FormEvent) => {
    e.preventDefault();
    const rnc = realisasiReferenceOptions.find((r) => r.id === rencanaId);
    const existingRealisasi = editingRealisasiId
      ? snapshot.realisasiBelanja.find((item) => item.realisasiId === editingRealisasiId)
      : undefined;
    if (!rnc && !existingRealisasi) {
      notify('error', 'Pilih Referensi Rencana / Pagu Belanja terlebih dahulu.');
      return;
    }
    const resolvedAkun = realisasiAkunBelanja || rnc?.akunBelanja || existingRealisasi?.akunBelanja || '';
    const kodeJenis = resolveJenisBelanjaKode(resolvedAkun, rnc?.jenisBelanja || existingRealisasi?.jenisBelanja);
    setSubmitting(true);
    try {
      if (editingRealisasiId) {
        await performAction('updateRealisasiBelanja', {
          realisasiId: editingRealisasiId,
          rencanaId: rnc?.id || rencanaId || existingRealisasi?.rencanaId || '',
          tahun: rnc?.tahun || existingRealisasi?.tahun || currentYear,
          triwulan: realisasiTriwulan,
          bulan,
          unitId: rnc?.unitId || existingRealisasi?.unitId || unitId,
          jenisBelanja: kodeJenis,
          akunBelanja: resolvedAkun,
          nominalRealisasi,
          keterangan,
        });
        notify('success', 'Transaksi realisasi belanja berhasil diperbarui.');
      } else if (rnc) {
        await performAction('saveRealisasiBelanja', {
          rencanaId: rnc.id,
          tahun: rnc.tahun || currentYear,
          triwulan: realisasiTriwulan,
          bulan,
          unitId: rnc.unitId || unitId,
          jenisBelanja: kodeJenis,
          akunBelanja: resolvedAkun,
          nominalRealisasi,
          keterangan,
        });
        notify('success', 'Realisasi belanja berhasil dicatat.');
      }
      setFormOpen(false);
      setEditingRealisasiId(null);
      setRencanaId('');
      setRealisasiJenisBelanja('');
      setRealisasiAkunBelanja('');
      setKeterangan('');
      setNominalRealisasi(0);
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Gagal menyimpan realisasi.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleConfirmDeleteRecord = async () => {
    if (!deleteTarget) return;
    setDeletingRecord(true);
    try {
      if (deleteTarget.kind === 'rencana') {
        await performAction('deleteRencanaBelanja', { rencanaId: deleteTarget.id });
        notify('success', 'Rencana belanja berhasil dihapus.');
      } else {
        await performAction('deleteRealisasiBelanja', { realisasiId: deleteTarget.id });
        notify('success', 'Transaksi realisasi belanja berhasil dihapus.');
      }
      setDeleteTarget(null);
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Gagal menghapus data belanja.');
    } finally {
      setDeletingRecord(false);
    }
  };

  const headerTitle =
    mode === 'ringkasan'
      ? 'Ringkasan Akumulatif Pagu, Revisi & Penyerapan Bulanan'
      : mode === 'rencana'
        ? 'Rekam Rencana Belanja Bulanan'
        : mode === 'revisi'
          ? 'Rekam Pagu/Revisi Pagu'
          : 'Rekam Realisasi Belanja Unit Kerja';

  const headerSubtitle =
    mode === 'ringkasan'
      ? 'Infografis kinerja penyerapan anggaran bulanan serta rincian pagu efektif, realisasi akumulatif, dan sisa pagu per Bagian/Bidang'
      : mode === 'rencana'
        ? 'Daftar rencana belanja bulanan per Unit Kerja Pimpinan Tingkat 2'
        : mode === 'revisi'
          ? 'Perekaman Pagu Awal dan Revisi Pagu via PDF FA Detail 16, pemilihan Pagu Default, serta daftar pagu belanja per Unit Kerja'
          : 'Riwayat transaksi pencairan realisasi belanja per Unit Kerja Pimpinan Tingkat 2';

  const actionButtonLabel =
    mode === 'rencana' ? 'Tambah Rencana' : mode === 'revisi' ? 'Catat Revisi Manual (+/-)' : 'Catat Realisasi';

  const filterPeriodeLabel = `${bulanFilter === 'ALL' ? 'Semua Bulan' : `Bulan ${formatBulanNama(bulanFilter)}`} · TA ${activeBudgetYear}`;

  const renderDaftarPaguBelanjaCard = () => {
    const activeDoc = daftarPaguResult.activeDoc;
    const activeSourceLabel = activeDoc
      ? `Pagu Default aktif: ${activeDoc.jenisData}${activeDoc.revisiKe ? ` Ke-${activeDoc.revisiKe}` : ''} (${activeDoc.nomorDokumen || '-'})`
      : 'Belum ada Pagu Default dipilih (menampilkan pagu terkini hasil unggahan)';

    const emptyDaftarPaguMessage =
      daftarPaguResult.items.length > 0 && filteredDaftarPagu.length === 0
        ? 'Tidak ada akun pagu yang cocok dengan filter unit kerja atau kata kunci pencarian.'
        : activeDoc && (Number(activeDoc.jumlahAkun) > 0 || Number(activeDoc.paguTotal) > 0)
          ? `Dokumen ${activeDoc.jenisData}${activeDoc.revisiKe ? ` Ke-${activeDoc.revisiKe}` : ''} (${activeDoc.nomorDokumen || '-'}) tercatat senilai ${formatRupiah(activeDoc.paguTotal)}, namun rincian per akunnya tidak ditemukan di tabel database PaguBelanja / RevisiBelanja. Pastikan backend/Google Apps Script terbaru sudah diterapkan lalu unggah ulang PDF FA Detail 16 jika diperlukan.`
          : `Belum ada data pagu belanja untuk TA ${activeBudgetYear}. Unggah PDF FA Detail 16 (Pagu Awal) untuk mengisi daftar pagu otomatis.`;

    return (
      <div className="rounded-xl border border-[#E5EAF1] bg-white p-4 sm:p-5 dark:border-[#1E3557] dark:bg-[#0C1E3A]">
        <div className="mb-3 flex flex-col gap-3 border-b border-[#E5EAF1] pb-3 lg:flex-row lg:items-center lg:justify-between dark:border-[#1E3557]">
          <div className="min-w-0">
            <h2 className="font-display text-sm font-semibold text-slate-900 dark:text-white">
              Daftar Pagu Belanja
            </h2>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              TA {activeBudgetYear} · {activeSourceLabel}
            </p>
          </div>

          <div className="flex w-full flex-col gap-2.5 sm:w-auto sm:flex-row sm:items-center">
            <div className="relative w-full min-w-0 sm:w-[240px]">
              <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400 md:left-2.5 md:h-3.5 md:w-3.5" />
              <input
                type="text"
                value={paguListSearch}
                onChange={(e) => {
                  setPaguListSearch(e.target.value);
                  setPaguListPage(1);
                }}
                placeholder="Cari akun, uraian, atau unit..."
                className="min-h-[44px] w-full rounded-lg border border-[#E5EAF1] bg-[#FAFBFD] py-2 pr-3 pl-9 text-sm text-slate-900 placeholder:text-slate-400 focus:border-pintu-primary focus:outline-none md:min-h-[36px] md:py-1.5 md:pl-8 md:text-xs dark:border-[#1E3557] dark:bg-[#091830] dark:text-white"
              />
            </div>
            <div className="flex items-center justify-between gap-3 rounded-lg border border-[#E5EAF1] bg-[#FAFBFD] px-3 py-2 sm:block sm:py-1.5 sm:text-right dark:border-[#1E3557] dark:bg-[#091830]">
              <p className="text-[11px] text-slate-500 sm:text-[10px] dark:text-slate-400">
                Total Pagu ({filteredDaftarPagu.length} item)
              </p>
              <p className="font-mono-tabular text-xs font-bold text-pintu-ink dark:text-pintu-accent-dark">
                {formatRupiah(totalDaftarPagu)}
              </p>
            </div>
          </div>
        </div>

        <div className="space-y-3 md:hidden">
          {pagedDaftarPagu.rows.length === 0 ? (
            <div className="rounded-xl border border-dashed border-[#DFE4EC] px-4 py-8 text-center text-xs text-slate-500 dark:border-[#1E3557] dark:text-slate-400">
              {emptyDaftarPaguMessage}
            </div>
          ) : (
            pagedDaftarPagu.rows.map((item) => {
              const unit = snapshot.unitKerja.find((u) => u.unitId === item.unitId);
              const isSaving = savingPaguItemKey === item.key;
              return (
                <div
                  key={item.key}
                  className="rounded-xl border border-[#E5EAF1] bg-[#FAFBFD] p-3.5 dark:border-[#1E3557] dark:bg-[#091830]"
                >
                  <div className="mb-2.5">
                    <div className="mb-1 flex items-center justify-between gap-2">
                      <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                        Unit Kerja
                      </p>
                      {isSaving && (
                        <span className="text-[11px] font-medium text-pintu-ink dark:text-pintu-accent-dark">
                          Menyimpan...
                        </span>
                      )}
                    </div>
                    {canEditRencanaUnit ? (
                      <select
                        value={item.unitId}
                        disabled={isSaving}
                        onChange={(e) => void handleChangeDaftarPaguUnit(item, e.target.value)}
                        aria-label={`Ubah unit kerja ${item.akunBelanja}`}
                        className="min-h-[44px] w-full rounded-lg border border-[#E5EAF1] bg-white px-3 py-2 text-sm font-medium text-slate-900 disabled:opacity-60 dark:border-[#1E3557] dark:bg-[#0C1E3A] dark:text-white"
                      >
                        {unit2List.map((u) => (
                          <option key={u.unitId} value={u.unitId}>
                            {u.kodeUnit} — {u.namaUnit}
                          </option>
                        ))}
                        {!unit2List.some((u) => u.unitId === item.unitId) && (
                          <option value={item.unitId}>{unit?.namaUnit || item.unitId}</option>
                        )}
                      </select>
                    ) : (
                      <p className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                        {unit?.namaUnit || item.unitId}
                      </p>
                    )}
                  </div>

                  <div className="border-t border-[#E5EAF1] pt-2.5 dark:border-[#1E3557]">
                    <p className="text-[11px] font-semibold text-pintu-ink dark:text-pintu-accent-dark">
                      {formatJenisBelanjaLabel(item.jenisBelanja)}
                    </p>
                    <p className="mt-0.5 text-xs font-semibold text-slate-900 dark:text-white">
                      {item.akunBelanja}
                    </p>
                    <p className="mt-0.5 text-[11px] leading-relaxed text-slate-500 dark:text-slate-400">
                      {item.uraian}
                    </p>
                  </div>

                  <div className="mt-2.5 flex items-center justify-between border-t border-[#E5EAF1] pt-2.5 dark:border-[#1E3557]">
                    <span className="text-[11px] text-slate-500 dark:text-slate-400">Pagu</span>
                    <div className="text-right">
                      <p className="font-mono-tabular text-xs font-bold text-slate-900 dark:text-white">
                        {formatRupiah(item.pagu)}
                      </p>
                      {item.netRevisi !== 0 && (
                        <p className="font-mono-tabular text-[10px] text-slate-500 dark:text-slate-400">
                          Awal: {formatRupiah(item.paguAwal)} · Revisi:{' '}
                          <span
                            className={
                              item.netRevisi < 0
                                ? 'text-amber-700 dark:text-amber-300'
                                : 'text-emerald-700 dark:text-emerald-400'
                            }
                          >
                            {item.netRevisi < 0 ? '−' : '+'}
                            {formatRupiah(Math.abs(item.netRevisi))}
                          </span>
                        </p>
                      )}
                    </div>
                  </div>
                </div>
              );
            })
          )}
        </div>

        <div className="hidden overflow-x-auto md:block">
          <table className="w-full min-w-[760px] text-left text-xs">
            <thead>
              <tr className="border-b border-[#E5EAF1] text-slate-500 dark:border-[#1E3557] dark:text-slate-400">
                <th className="w-[260px] py-2.5 pr-4 font-medium">Unit Kerja</th>
                <th className="py-2.5 pr-4 font-medium">Jenis / Akun &amp; Uraian</th>
                <th className="w-[180px] py-2.5 text-right font-medium">Pagu</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E5EAF1] dark:divide-[#1E3557]">
              {pagedDaftarPagu.rows.length === 0 ? (
                <tr>
                  <td colSpan={3} className="py-8 text-center text-slate-500 dark:text-slate-400">
                    {emptyDaftarPaguMessage}
                  </td>
                </tr>
              ) : (
                pagedDaftarPagu.rows.map((item) => {
                  const unit = snapshot.unitKerja.find((u) => u.unitId === item.unitId);
                  const isSaving = savingPaguItemKey === item.key;
                  return (
                    <tr key={item.key} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                      <td className="py-3 pr-4 align-top">
                        {canEditRencanaUnit ? (
                          <select
                            value={item.unitId}
                            disabled={isSaving}
                            onChange={(e) => void handleChangeDaftarPaguUnit(item, e.target.value)}
                            aria-label={`Ubah unit kerja ${item.akunBelanja}`}
                            className="w-full max-w-[245px] rounded-lg border border-[#E5EAF1] bg-white px-2.5 py-1.5 text-xs font-medium text-slate-800 transition hover:border-pintu-primary focus:border-pintu-primary focus:outline-none disabled:opacity-60 dark:border-[#1E3557] dark:bg-[#091830] dark:text-slate-100"
                          >
                            {unit2List.map((u) => (
                              <option key={u.unitId} value={u.unitId}>
                                {u.kodeUnit} — {u.namaUnit}
                              </option>
                            ))}
                            {!unit2List.some((u) => u.unitId === item.unitId) && (
                              <option value={item.unitId}>{unit?.namaUnit || item.unitId}</option>
                            )}
                          </select>
                        ) : (
                          <span className="font-medium text-slate-700 dark:text-slate-200">
                            {unit?.namaUnit || item.unitId}
                          </span>
                        )}
                      </td>
                      <td className="py-3 pr-4 align-top">
                        <p className="text-[11px] font-semibold text-pintu-ink dark:text-pintu-accent-dark">
                          {formatJenisBelanjaLabel(item.jenisBelanja)}
                        </p>
                        <p className="font-medium text-slate-900 dark:text-white">{item.akunBelanja}</p>
                        <p className="text-[11px] text-slate-500 dark:text-slate-400">{item.uraian}</p>
                      </td>
                      <td className="font-mono-tabular py-3 text-right align-top">
                        <p className="font-bold text-slate-900 dark:text-white">
                          {formatRupiah(item.pagu)}
                        </p>
                        {item.netRevisi !== 0 && (
                          <p className="mt-0.5 text-[10px] text-slate-500 dark:text-slate-400">
                            Awal: {formatRupiah(item.paguAwal)} ·{' '}
                            <span
                              className={
                                item.netRevisi < 0
                                  ? 'font-semibold text-amber-700 dark:text-amber-300'
                                  : 'font-semibold text-emerald-700 dark:text-emerald-400'
                              }
                            >
                              {item.netRevisi < 0 ? '−' : '+'}
                              {formatRupiah(Math.abs(item.netRevisi))}
                            </span>
                          </p>
                        )}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        <PaginationControls
          page={pagedDaftarPagu.safePage}
          totalPages={pagedDaftarPagu.totalPages}
          totalItems={filteredDaftarPagu.length}
          onPageChange={setPaguListPage}
        />
      </div>
    );
  };

  const HeaderModeIcon =
    mode === 'ringkasan'
      ? BarChart3
      : mode === 'revisi'
        ? ArrowLeftRight
        : mode === 'realisasi'
          ? Building2
          : FileSpreadsheet;

  const headerContextSummary =
    mode === 'rencana'
      ? `${filteredRencana.length} rencana · ${filterPeriodeLabel}`
      : mode === 'realisasi'
        ? `${filteredRealisasi.length} transaksi · ${filterPeriodeLabel}`
        : mode === 'revisi'
          ? `${paguHistoryForYear.length} dokumen · TA ${activeBudgetYear}`
          : `Akumulatif · TA ${activeBudgetYear}`;

  return (
    <div className="space-y-4 sm:space-y-5">
      <div className="overflow-hidden rounded-xl border border-[#E5EAF1] bg-white dark:border-[#1E3557] dark:bg-[#0C1E3A]">
        {/* Tier 1: Title Identity & Primary Actions */}
        <div className="flex flex-col gap-4 p-4 sm:flex-row sm:items-start sm:justify-between sm:p-5">
          <div className="flex min-w-0 flex-1 items-start gap-3.5">
            <div className="hidden h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-[#E5EAF1] bg-[#F8FAFC] text-pintu-ink sm:flex dark:border-[#1E3557] dark:bg-[#091830] dark:text-pintu-accent-dark">
              <HeaderModeIcon className="h-5 w-5" />
            </div>
            <div className="min-w-0 flex-1">
              <h1 className="font-display text-lg font-bold tracking-tight text-slate-900 sm:text-xl dark:text-white">
                {headerTitle}
              </h1>
              <p className="mt-1 max-w-3xl text-xs leading-relaxed text-slate-500 dark:text-slate-400">
                {headerSubtitle}
              </p>
            </div>
          </div>

          {canManageCurrentMode && mode !== 'ringkasan' && (
            <div className="flex w-full shrink-0 flex-wrap items-center gap-2 sm:w-auto sm:flex-nowrap">
              {mode === 'rencana' && (
                <button
                  type="button"
                  onClick={handleOpenRencanaXlsModal}
                  className="inline-flex min-h-[42px] flex-1 items-center justify-center gap-2 rounded-lg border border-[#E5EAF1] bg-white px-3.5 py-2 text-xs font-semibold whitespace-nowrap text-slate-800 transition hover:bg-slate-50 sm:min-h-[38px] sm:flex-initial dark:border-[#1E3557] dark:bg-[#091830] dark:text-slate-100 dark:hover:bg-[#13294B]"
                >
                  <FileSpreadsheet className="h-4 w-4 shrink-0 text-pintu-ink dark:text-pintu-accent-dark" />
                  Unggah Excel
                </button>
              )}
              {mode === 'realisasi' && (
                <button
                  type="button"
                  onClick={handleOpenRealisasiFaModal}
                  className="inline-flex min-h-[42px] flex-1 items-center justify-center gap-2 rounded-lg border border-[#E5EAF1] bg-white px-3.5 py-2 text-xs font-semibold whitespace-nowrap text-slate-800 transition hover:bg-slate-50 sm:min-h-[38px] sm:flex-initial dark:border-[#1E3557] dark:bg-[#091830] dark:text-slate-100 dark:hover:bg-[#13294B]"
                >
                  <Upload className="h-4 w-4 shrink-0 text-pintu-ink dark:text-pintu-accent-dark" />
                  Unggah FA Detail
                </button>
              )}
              <button
                type="button"
                onClick={handleOpenForm}
                className="inline-flex min-h-[42px] flex-1 items-center justify-center gap-2 rounded-lg bg-pintu-primary px-4 py-2 text-xs font-semibold whitespace-nowrap text-pintu-on-primary transition hover:bg-pintu-secondary sm:min-h-[38px] sm:flex-initial"
              >
                <Plus className="h-4 w-4 shrink-0 text-pintu-accent" />
                {actionButtonLabel}
              </button>
            </div>
          )}
        </div>

        {/* Tier 2: Module Sub-Tab Navigation & Live Period Summary */}
        {(canViewRencanaTab || canViewRevisiTab || canViewRealisasiTab || canViewRingkasanTab) && (
          <div className="flex flex-col gap-2.5 border-t border-[#E5EAF1] bg-[#FAFBFD] px-4 py-2.5 sm:px-5 lg:flex-row lg:items-center lg:justify-between dark:border-[#1E3557] dark:bg-[#091830]/75">
            <div className="grid w-full min-w-0 grid-cols-2 gap-1.5 rounded-xl border border-[#E5EAF1] bg-white p-1 sm:inline-flex sm:w-auto sm:flex-wrap sm:gap-1 sm:rounded-lg dark:border-[#1E3557] dark:bg-[#0C1E3A]">
              {canViewRencanaTab && (
                <button
                  type="button"
                  onClick={() => {
                    setPage(1);
                    setActiveMenu('belanja-rencana');
                  }}
                  className={`inline-flex min-h-[38px] min-w-0 shrink-0 items-center justify-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-medium whitespace-nowrap transition sm:min-h-[32px] sm:rounded-md sm:px-3 ${
                    mode === 'rencana'
                      ? 'bg-pintu-primary text-pintu-on-primary shadow-xs dark:bg-pintu-accent dark:text-pintu-on-accent'
                      : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-slate-800/60 dark:hover:text-white'
                  }`}
                >
                  <FileSpreadsheet className="h-3.5 w-3.5 shrink-0" />
                  <span className="truncate">Rencana Belanja</span>
                </button>
              )}
              {canViewRevisiTab && (
                <button
                  type="button"
                  onClick={() => {
                    setPage(1);
                    setActiveMenu('belanja-revisi');
                  }}
                  className={`inline-flex min-h-[38px] min-w-0 shrink-0 items-center justify-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-medium whitespace-nowrap transition sm:min-h-[32px] sm:rounded-md sm:px-3 ${
                    mode === 'revisi'
                      ? 'bg-pintu-primary text-pintu-on-primary shadow-xs dark:bg-pintu-accent dark:text-pintu-on-accent'
                      : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-slate-800/60 dark:hover:text-white'
                  }`}
                >
                  <ArrowLeftRight className="h-3.5 w-3.5 shrink-0" />
                  <span className="truncate">Pagu / Revisi Pagu</span>
                </button>
              )}
              {canViewRealisasiTab && (
                <button
                  type="button"
                  onClick={() => {
                    setPage(1);
                    setActiveMenu('belanja-realisasi');
                  }}
                  className={`inline-flex min-h-[38px] min-w-0 shrink-0 items-center justify-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-medium whitespace-nowrap transition sm:min-h-[32px] sm:rounded-md sm:px-3 ${
                    mode === 'realisasi'
                      ? 'bg-pintu-primary text-pintu-on-primary shadow-xs dark:bg-pintu-accent dark:text-pintu-on-accent'
                      : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-slate-800/60 dark:hover:text-white'
                  }`}
                >
                  <Building2 className="h-3.5 w-3.5 shrink-0" />
                  <span className="truncate">Realisasi Belanja</span>
                </button>
              )}
              {canViewRingkasanTab && (
                <button
                  type="button"
                  onClick={() => {
                    setPage(1);
                    setActiveMenu('belanja-ringkasan');
                  }}
                  className={`inline-flex min-h-[38px] min-w-0 shrink-0 items-center justify-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-medium whitespace-nowrap transition sm:min-h-[32px] sm:rounded-md sm:px-3 ${
                    mode === 'ringkasan'
                      ? 'bg-pintu-primary text-pintu-on-primary shadow-xs dark:bg-pintu-accent dark:text-pintu-on-accent'
                      : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-slate-800/60 dark:hover:text-white'
                  }`}
                >
                  <BarChart3 className="h-3.5 w-3.5 shrink-0" />
                  <span className="truncate">Ringkasan</span>
                </button>
              )}
            </div>

            <span className="font-mono-tabular hidden shrink-0 text-[11px] font-medium text-slate-500 lg:inline dark:text-slate-400">
              {headerContextSummary}
            </span>
          </div>
        )}
      </div>

      {mode !== 'ringkasan' && (
        <div className="flex flex-col gap-3 rounded-xl border border-[#E5EAF1] bg-white p-4 sm:px-5 sm:py-3.5 xl:flex-row xl:items-center xl:justify-between dark:border-[#1E3557] dark:bg-[#0C1E3A]">
          <span className="min-w-0 text-xs font-medium text-slate-600 dark:text-slate-300">
            Filter Unit Kerja Pimpinan Tingkat 2, Bulan &amp; Tahun
          </span>
          <div className="grid w-full min-w-0 grid-cols-2 gap-2 sm:flex sm:w-auto sm:flex-wrap sm:items-center">
            <select
              aria-label="Filter Unit Kerja Pimpinan Tingkat 2"
              value={unitFilter}
              onChange={(e) => {
                setUnitFilter(e.target.value);
                setPage(1);
                setPaguListPage(1);
              }}
              className="col-span-2 min-h-[44px] w-full min-w-0 truncate rounded-lg border border-[#E5EAF1] bg-white px-3 py-2 text-sm text-slate-900 sm:col-span-1 sm:min-h-[36px] sm:w-auto sm:max-w-[260px] sm:py-1.5 sm:text-xs dark:border-[#1E3557] dark:bg-[#091830] dark:text-white"
            >
              <option value="ALL">Semua Unit Kerja Tingkat 2</option>
              {unit2List.map((u) => (
                <option key={u.unitId} value={u.unitId}>
                  {u.namaUnit}
                </option>
              ))}
            </select>
            <select
              aria-label="Filter Bulan"
              value={bulanFilter}
              onChange={(e) => {
                const v = e.target.value;
                setBulanFilter(v === 'ALL' ? 'ALL' : Number(v));
                setPage(1);
              }}
              className="min-h-[44px] w-full min-w-0 rounded-lg border border-[#E5EAF1] bg-white px-3 py-2 text-sm font-medium text-slate-900 sm:min-h-[36px] sm:w-auto sm:py-1.5 sm:text-xs dark:border-[#1E3557] dark:bg-[#091830] dark:text-white"
            >
              <option value="ALL">Semua Bulan</option>
              {BULAN_NAMES.map((namaBln, idx) => (
                <option key={namaBln} value={idx + 1}>
                  {namaBln}
                </option>
              ))}
            </select>
            <select
              aria-label="Filter Tahun Anggaran"
              value={activeBudgetYear}
              onChange={(e) => {
                setSelectedBudgetYear(Number(e.target.value));
                setPage(1);
                setPaguListPage(1);
              }}
              className="font-mono-tabular min-h-[44px] w-full min-w-0 rounded-lg border border-[#E5EAF1] bg-white px-3 py-2 text-sm font-medium text-slate-900 sm:min-h-[36px] sm:w-auto sm:py-1.5 sm:text-xs dark:border-[#1E3557] dark:bg-[#091830] dark:text-white"
            >
              {availableYears.map((yr) => (
                <option key={yr} value={yr}>
                  TA {yr}
                </option>
              ))}
            </select>
          </div>
        </div>
      )}

      {mode === 'ringkasan' ? (
        <MonthlyRealisasiSummary
          report={monthlyBudgetReport}
          rencanaBelanja={snapshot.rencanaBelanja}
          realisasiBelanja={snapshot.realisasiBelanja}
          paguBelanja={paguBelanjaList}
          revisiBelanja={revisiList}
          paguDokumen={paguDokumenList}
          tahun={activeBudgetYear}
          availableYears={availableYears}
          onChangeTahun={(yr) => {
            setSelectedBudgetYear(yr);
            setPage(1);
          }}
          triwulan={selectedCumulativeTw}
          onChangeTriwulan={handleChangeSummaryTw}
          bulan={selectedSummaryBulan}
          onChangeBulan={handleChangeSummaryBulan}
          unitFilter={unitFilter}
          unitList={unit2List}
          onChangeUnitFilter={(uid) => {
            setUnitFilter(uid);
            setPage(1);
          }}
        />
      ) : mode === 'rencana' ? (
        <div className="space-y-4 sm:space-y-5">
          <div className="rounded-xl border border-[#E5EAF1] bg-white p-4 sm:p-5 dark:border-[#1E3557] dark:bg-[#0C1E3A]">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2 border-b border-[#E5EAF1] pb-3 dark:border-[#1E3557]">
              <div className="min-w-0">
                <h2 className="font-display text-sm font-semibold text-slate-900 dark:text-white">
                  Daftar Rencana Belanja Bulanan
                </h2>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">{filterPeriodeLabel}</p>
              </div>
              <span className="font-mono-tabular text-xs font-medium text-slate-500 dark:text-slate-400">
                {filteredRencana.length} rencana belanja
              </span>
            </div>

            <div className="space-y-3 md:hidden">
              {pagedRencana.rows.length === 0 ? (
                <div className="rounded-xl border border-dashed border-[#DFE4EC] px-4 py-8 text-center text-xs text-slate-500 dark:border-[#1E3557] dark:text-slate-400">
                  Belum ada data rencana belanja untuk {filterPeriodeLabel}.
                </div>
              ) : (
                pagedRencana.rows.map((r) => {
                  const unit = snapshot.unitKerja.find((u) => u.unitId === r.unitId);
                  const jenisKode = resolveJenisBelanjaKode(r.akunBelanja, r.jenisBelanja);
                  const bulanLabel = r.bulan ? formatBulanNama(r.bulan) : '';
                  const periodeLabel = bulanLabel
                    ? `${bulanLabel} (TW ${r.triwulan})`
                    : `TW ${r.triwulan}${r.rencanaId.startsWith('RNC-POK-') ? ' (POK)' : ''}`;
                  return (
                    <div
                      key={r.rencanaId}
                      className="rounded-xl border border-[#E5EAF1] bg-[#FAFBFD] p-3.5 dark:border-[#1E3557] dark:bg-[#091830]"
                    >
                      <div className="flex items-center justify-between gap-2 text-[11px] text-slate-500 dark:text-slate-400">
                        <span className="font-mono-tabular font-semibold text-slate-700 dark:text-slate-200">
                          {r.tahun} · {periodeLabel}
                          {r.sourceType === 'excel' ? ' · Excel' : ''}
                        </span>
                        <span className="truncate font-medium text-pintu-ink dark:text-pintu-accent-dark">
                          {unit?.kodeUnit || r.unitId}
                        </span>
                      </div>
                      <p className="mt-1.5 text-[11px] font-semibold text-pintu-ink dark:text-pintu-accent-dark">
                        {formatJenisBelanjaLabel(jenisKode)}
                      </p>
                      <p className="mt-0.5 text-xs font-semibold text-slate-900 dark:text-white">{r.akunBelanja}</p>
                      {r.uraian && (
                        <p className="mt-0.5 text-[11px] leading-relaxed text-slate-500 dark:text-slate-400">
                          {r.uraian}
                        </p>
                      )}
                      <div className="mt-3 grid grid-cols-2 gap-3 border-t border-[#E5EAF1] pt-2.5 dark:border-[#1E3557]">
                        <div>
                          <p className="text-[10px] text-slate-500 dark:text-slate-400">Pagu</p>
                          <p className="font-mono-tabular mt-0.5 text-xs font-semibold text-slate-800 dark:text-slate-200">
                            {formatRupiah(r.pagu)}
                          </p>
                        </div>
                        <div className="text-right">
                          <p className="text-[10px] text-slate-500 dark:text-slate-400">Target Realisasi</p>
                          <p className="font-mono-tabular mt-0.5 text-xs font-bold text-pintu-ink dark:text-pintu-accent-dark">
                            {formatRupiah(r.targetRealisasi)}
                          </p>
                        </div>
                      </div>
                      {(canManageRencana || canEditRencanaUnit) && (
                        <div className="mt-2.5 flex flex-wrap justify-end gap-1.5 border-t border-[#E5EAF1] pt-2.5 dark:border-[#1E3557]">
                          {canEditRencanaUnit && (
                            <button
                              type="button"
                              onClick={() => handleOpenEditRencanaUnit(r)}
                              className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-[#E5EAF1] bg-white px-3 py-1.5 text-[11px] font-semibold text-slate-700 hover:bg-slate-50 dark:border-[#1E3557] dark:bg-[#0C1E3A] dark:text-slate-200 dark:hover:bg-slate-800"
                            >
                              <Building2 className="h-3.5 w-3.5" />
                              Edit Unit
                            </button>
                          )}
                          {canModifyRencanaRow(r) && (
                            <>
                              <button
                                type="button"
                                onClick={() => handleOpenEditRencana(r)}
                                className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-[#E5EAF1] bg-white px-3 py-1.5 text-[11px] font-semibold text-slate-700 hover:bg-slate-50 dark:border-[#1E3557] dark:bg-[#0C1E3A] dark:text-slate-200 dark:hover:bg-slate-800"
                              >
                                <Edit3 className="h-3.5 w-3.5" />
                                Ubah
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  setDeleteTarget({
                                    kind: 'rencana',
                                    id: r.rencanaId,
                                    title: r.akunBelanja || r.uraian || r.rencanaId,
                                    subtitle: `${r.tahun} · ${periodeLabel} · ${unit?.namaUnit || r.unitId}${r.uraian ? ` · ${r.uraian}` : ''}`,
                                    amount: r.targetRealisasi || r.pagu,
                                  })
                                }
                                className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-rose-200 bg-white px-3 py-1.5 text-[11px] font-semibold text-rose-600 hover:bg-rose-50 dark:border-rose-800/70 dark:bg-[#0C1E3A] dark:text-rose-400 dark:hover:bg-rose-950/40"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                                Hapus
                              </button>
                            </>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })
              )}
            </div>

            <div className="hidden overflow-x-auto md:block">
              <table className="w-full min-w-[720px] text-left text-xs">
                <thead>
                  <tr className="border-b border-[#E5EAF1] text-slate-500 dark:border-[#1E3557] dark:text-slate-400">
                    <th className="py-2.5 pr-4 font-medium">Tahun / Periode</th>
                    <th className="py-2.5 pr-4 font-medium">Unit Kerja</th>
                    <th className="py-2.5 pr-4 font-medium">Jenis / Akun &amp; Uraian</th>
                    <th className="py-2.5 pr-4 text-right font-medium">Pagu</th>
                    <th className="py-2.5 text-right font-medium">Target Realisasi</th>
                    {(canManageRencana || canEditRencanaUnit) && (
                      <th className="py-2.5 pl-4 text-right font-medium">Aksi</th>
                    )}
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E5EAF1] dark:divide-[#1E3557]">
                  {pagedRencana.rows.length === 0 ? (
                    <tr>
                      <td
                        colSpan={canManageRencana || canEditRencanaUnit ? 6 : 5}
                        className="py-8 text-center text-slate-500 dark:text-slate-400"
                      >
                        Belum ada data rencana belanja untuk {filterPeriodeLabel}.
                      </td>
                    </tr>
                  ) : (
                    pagedRencana.rows.map((r) => {
                      const unit = snapshot.unitKerja.find((u) => u.unitId === r.unitId);
                      const jenisKode = resolveJenisBelanjaKode(r.akunBelanja, r.jenisBelanja);
                      const bulanLabel = r.bulan ? formatBulanNama(r.bulan) : '';
                      const periodeLabel = bulanLabel
                        ? `${bulanLabel} (TW ${r.triwulan})`
                        : `TW ${r.triwulan}${r.rencanaId.startsWith('RNC-POK-') ? ' (POK)' : ''}`;
                      return (
                        <tr key={r.rencanaId} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                          <td className="font-mono-tabular py-3 pr-4 font-semibold text-slate-900 dark:text-white">
                            <span>
                              {r.tahun} · {periodeLabel}
                            </span>
                            {r.sourceType === 'excel' && (
                              <p className="font-sans text-[10px] font-normal text-slate-500 dark:text-slate-400">
                                Impor Excel
                              </p>
                            )}
                          </td>
                          <td className="py-3 pr-4 text-slate-700 dark:text-slate-200">{unit?.namaUnit || r.unitId}</td>
                          <td className="py-3 pr-4">
                            <p className="text-[11px] font-semibold text-pintu-ink dark:text-pintu-accent-dark">
                              {formatJenisBelanjaLabel(jenisKode)}
                            </p>
                            <p className="font-medium text-slate-900 dark:text-white">{r.akunBelanja}</p>
                            <p className="text-[11px] text-slate-500 dark:text-slate-400">{r.uraian}</p>
                          </td>
                          <td className="font-mono-tabular py-3 pr-4 text-right font-medium text-slate-800 dark:text-slate-200">
                            {formatRupiah(r.pagu)}
                          </td>
                          <td className="font-mono-tabular py-3 text-right font-semibold text-pintu-ink dark:text-pintu-accent-dark">
                            {formatRupiah(r.targetRealisasi)}
                          </td>
                          {(canManageRencana || canEditRencanaUnit) && (
                            <td className="py-3 pl-4 text-right">
                              <div className="inline-flex items-center justify-end gap-1.5">
                                {canEditRencanaUnit && (
                                  <button
                                    type="button"
                                    onClick={() => handleOpenEditRencanaUnit(r)}
                                    title="Edit unit kerja rencana belanja"
                                    className="inline-flex items-center gap-1 rounded-md border border-[#E5EAF1] px-2.5 py-1 text-[11px] font-semibold whitespace-nowrap text-slate-700 hover:bg-slate-50 dark:border-[#1E3557] dark:text-slate-200 dark:hover:bg-slate-800"
                                  >
                                    <Building2 className="h-3 w-3" />
                                    Edit Unit
                                  </button>
                                )}
                                {canModifyRencanaRow(r) && (
                                  <>
                                    <button
                                      type="button"
                                      onClick={() => handleOpenEditRencana(r)}
                                      title="Ubah rencana belanja"
                                      className="inline-flex items-center gap-1 rounded-md border border-[#E5EAF1] px-2.5 py-1 text-[11px] font-semibold whitespace-nowrap text-slate-700 hover:bg-slate-50 dark:border-[#1E3557] dark:text-slate-200 dark:hover:bg-slate-800"
                                    >
                                      <Edit3 className="h-3 w-3" />
                                      Ubah
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() =>
                                        setDeleteTarget({
                                          kind: 'rencana',
                                          id: r.rencanaId,
                                          title: r.akunBelanja || r.uraian || r.rencanaId,
                                          subtitle: `${r.tahun} · ${periodeLabel} · ${unit?.namaUnit || r.unitId}${r.uraian ? ` · ${r.uraian}` : ''}`,
                                          amount: r.targetRealisasi || r.pagu,
                                        })
                                      }
                                      title="Hapus rencana belanja"
                                      className="inline-flex items-center gap-1 rounded-md border border-rose-200 px-2.5 py-1 text-[11px] font-semibold whitespace-nowrap text-rose-600 hover:bg-rose-50 dark:border-rose-800/70 dark:text-rose-400 dark:hover:bg-rose-950/40"
                                    >
                                      <Trash2 className="h-3 w-3" />
                                      Hapus
                                    </button>
                                  </>
                                )}
                              </div>
                            </td>
                          )}
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
            <PaginationControls
              page={pagedRencana.safePage}
              totalPages={pagedRencana.totalPages}
              totalItems={filteredRencana.length}
              onPageChange={setPage}
            />
          </div>

          {renderDaftarPaguBelanjaCard()}
        </div>
      ) : mode === 'revisi' ? (
        <div className="space-y-4 sm:space-y-5">
          {canManageKeuangan && (
            <form
              onSubmit={handleSubmitFaDetail16}
              className="space-y-4 rounded-xl border border-[#E5EAF1] bg-white p-4 sm:p-5 dark:border-[#1E3557] dark:bg-[#0C1E3A]"
            >
              <div className="flex flex-col gap-2 border-b border-[#E5EAF1] pb-3 sm:flex-row sm:items-start sm:justify-between dark:border-[#1E3557]">
                <div className="flex min-w-0 items-start gap-2.5">
                  <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-pintu-primary/10 text-pintu-ink dark:bg-pintu-accent/20 dark:text-pintu-accent-dark">
                    <FileText className="h-4 w-4" />
                  </div>
                  <div className="min-w-0">
                    <h2 className="font-display text-sm font-semibold text-slate-900 dark:text-white">
                      Form Perekaman Pagu Awal &amp; Revisi Pagu (Unggah PDF FA Detail 16)
                    </h2>
                    <p className="text-[11px] leading-relaxed text-slate-500 dark:text-slate-400">
                      Lengkapi metadata dokumen SP DIPA dan unggah PDF Laporan Ketersediaan Dana Detail (FA Detail 16 Segmen SAKTI).
                    </p>
                  </div>
                </div>
                <span className="font-mono-tabular self-start rounded-md bg-[#F3F5F9] px-2.5 py-1 text-[11px] font-semibold whitespace-nowrap text-slate-700 dark:bg-[#091830] dark:text-slate-200">
                  Periode: {formatBulanNama(faBulan)} {faTahun} (TW {TRIWULAN_ROMAN[faDerivedTriwulan]})
                </span>
              </div>

              <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                    Tahun <span className="text-rose-500">*</span>
                  </label>
                  <input
                    type="number"
                    required
                    min={2020}
                    max={2100}
                    value={faTahun}
                    onChange={(e) => {
                      const yr = Number(e.target.value) || currentYear;
                      setFaTahun(yr);
                      if (faFileBuffer) void reparseFaDetail16File({ tahun: yr });
                    }}
                    className="font-mono-tabular min-h-[44px] w-full rounded-lg border border-[#E5EAF1] bg-white px-3 py-2 text-sm text-slate-900 md:min-h-[38px] md:text-xs dark:border-[#1E3557] dark:bg-[#091830] dark:text-white"
                  />
                </div>

                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                    Bulan <span className="text-rose-500">*</span>
                  </label>
                  <select
                    required
                    value={faBulan}
                    onChange={(e) => setFaBulan(Number(e.target.value))}
                    className="min-h-[44px] w-full rounded-lg border border-[#E5EAF1] bg-white px-3 py-2 text-sm text-slate-900 md:min-h-[38px] md:text-xs dark:border-[#1E3557] dark:bg-[#091830] dark:text-white"
                  >
                    {BULAN_NAMES.map((namaBln, idx) => (
                      <option key={namaBln} value={idx + 1}>
                        {namaBln} (TW {TRIWULAN_ROMAN[Math.ceil((idx + 1) / 3) as 1 | 2 | 3 | 4]})
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                    Tanggal <span className="text-rose-500">*</span>
                  </label>
                  <input
                    type="date"
                    required
                    value={faTanggal}
                    onChange={(e) => setFaTanggal(e.target.value)}
                    className="font-mono-tabular min-h-[44px] w-full rounded-lg border border-[#E5EAF1] bg-white px-3 py-2 text-sm text-slate-900 md:min-h-[38px] md:text-xs dark:border-[#1E3557] dark:bg-[#091830] dark:text-white"
                  />
                </div>

                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                    Jenis Data <span className="text-rose-500">*</span>
                  </label>
                  <select
                    required
                    value={faJenisData}
                    onChange={(e) => handleFaJenisDataChange(e.target.value as 'Pagu Awal' | 'Revisi')}
                    className="min-h-[44px] w-full rounded-lg border border-[#E5EAF1] bg-white px-3 py-2 text-sm font-semibold text-slate-900 md:min-h-[38px] md:text-xs dark:border-[#1E3557] dark:bg-[#091830] dark:text-white"
                  >
                    <option value="Pagu Awal">Pagu Awal</option>
                    <option value="Revisi">Revisi</option>
                  </select>
                </div>

                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                    Revisi Keberapa {isFaRevisiFieldsActive && <span className="text-rose-500">*</span>}
                  </label>
                  <input
                    type="number"
                    min={1}
                    disabled={!isFaRevisiFieldsActive}
                    required={isFaRevisiFieldsActive}
                    value={isFaRevisiFieldsActive ? faRevisiKe : ''}
                    placeholder={isFaRevisiFieldsActive ? 'Contoh: 1' : 'Hanya aktif untuk Revisi'}
                    onChange={(e) => setFaRevisiKe(Math.max(1, Number(e.target.value) || 1))}
                    className="font-mono-tabular min-h-[44px] w-full rounded-lg border border-[#E5EAF1] bg-white px-3 py-2 text-sm text-slate-900 disabled:cursor-not-allowed disabled:bg-slate-100 disabled:text-slate-400 md:min-h-[38px] md:text-xs dark:border-[#1E3557] dark:bg-[#091830] dark:text-white dark:disabled:bg-[#091830]/50 dark:disabled:text-slate-500"
                  />
                  {!isFaRevisiFieldsActive && (
                    <p className="mt-1 text-[10px] text-slate-600 dark:text-slate-400">
                      Aktif jika memilih &ldquo;Revisi&rdquo;
                    </p>
                  )}
                </div>

                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                    Jenis Revisi {isFaRevisiFieldsActive && <span className="text-rose-500">*</span>}
                  </label>
                  <select
                    disabled={!isFaRevisiFieldsActive}
                    required={isFaRevisiFieldsActive}
                    value={isFaRevisiFieldsActive ? faJenisRevisi : ''}
                    onChange={(e) => setFaJenisRevisi(e.target.value as FaJenisRevisi)}
                    className="min-h-[44px] w-full rounded-lg border border-[#E5EAF1] bg-white px-3 py-2 text-sm text-slate-900 disabled:cursor-not-allowed disabled:bg-slate-100 disabled:text-slate-400 md:min-h-[38px] md:text-xs dark:border-[#1E3557] dark:bg-[#091830] dark:text-white dark:disabled:bg-[#091830]/50 dark:disabled:text-slate-500"
                  >
                    {!isFaRevisiFieldsActive && <option value="">-- Aktif untuk Revisi --</option>}
                    <option value="Revisi DIPA">Revisi DIPA</option>
                    <option value="Revisi POK">Revisi POK (Pergeseran Internal)</option>
                    <option value="Penambahan">Penambahan Pagu (+)</option>
                    <option value="Pengurangan">Pengurangan / Efisiensi (−)</option>
                    <option value="Pergeseran">Pergeseran Anggaran (+/-)</option>
                  </select>
                  {!isFaRevisiFieldsActive && (
                    <p className="mt-1 text-[10px] text-slate-600 dark:text-slate-400">
                      Aktif jika memilih &ldquo;Revisi&rdquo;
                    </p>
                  )}
                </div>

                <div className="col-span-2 lg:col-span-1">
                  <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                    Unit Kerja Default
                  </label>
                  <select
                    value={faDefaultUnitId}
                    onChange={(e) => {
                      const nextUnit = e.target.value;
                      setFaDefaultUnitId(nextUnit);
                      if (faFileBuffer) void reparseFaDetail16File({ defaultUnitId: nextUnit });
                    }}
                    className="min-h-[44px] w-full rounded-lg border border-[#E5EAF1] bg-white px-3 py-2 text-sm text-slate-900 md:min-h-[38px] md:text-xs dark:border-[#1E3557] dark:bg-[#091830] dark:text-white"
                  >
                    {unit2List.map((u) => (
                      <option key={u.unitId} value={u.unitId}>
                        {u.kodeUnit} — {u.namaUnit}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="col-span-2 lg:col-span-1">
                  <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                    Nomor SP DIPA <span className="text-rose-500">*</span>
                  </label>
                  <input
                    type="text"
                    required
                    value={faNomorSpDipa}
                    onChange={(e) => setFaNomorSpDipa(e.target.value)}
                    placeholder="Contoh: SP DIPA-015.08.2.527012/2026"
                    className="font-mono-tabular min-h-[44px] w-full rounded-lg border border-[#E5EAF1] bg-white px-3 py-2 text-sm text-slate-900 md:min-h-[38px] md:text-xs dark:border-[#1E3557] dark:bg-[#091830] dark:text-white"
                  />
                </div>
              </div>

              {isFaRevisiFieldsActive && (
                <div className="flex items-start gap-2 rounded-lg border border-sky-200 bg-sky-50/70 px-3.5 py-2.5 text-[11px] leading-relaxed text-sky-900 dark:border-sky-800/60 dark:bg-sky-950/30 dark:text-sky-200">
                  <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-sky-700 dark:text-sky-300" />
                  <span>
                    <strong>Mode Pengganti Pagu per Akun:</strong> Nilai pagu pada PDF FA Detail Pagu Revisi akan{' '}
                    <strong>menggantikan nilai Pagu Awal per akun</strong> di tabel Daftar Pagu Belanja saat dokumen ini dicentang sebagai Default (tidak ditambahkan atau dikurangkan ke Pagu Awal).
                  </span>
                </div>
              )}

              <div className="flex flex-col gap-3 rounded-xl border border-dashed border-[#CBD5E1] bg-[#FAFBFD] p-4 sm:flex-row sm:items-center sm:justify-between dark:border-[#2A4A77] dark:bg-[#091830]">
                <div className="min-w-0 w-full space-y-1.5">
                  <p className="text-xs font-semibold text-slate-900 dark:text-white">
                    Unggah PDF FA Detail 16 (.pdf)
                  </p>
                  <p className="text-[11px] leading-relaxed text-slate-500 dark:text-slate-400">
                    {faJenisData === 'Pagu Awal'
                      ? 'Membaca seluruh akun 6 digit (5xxxxx) beserta hierarki output/komponen pada PDF FA Detail 16 sebagai baseline Pagu Awal.'
                      : 'Membaca nilai pagu terbaru setiap akun pada PDF FA Detail 16 Revisi untuk menggantikan Pagu Awal per akun (beserta info selisih terhadap pagu aktif).'}
                  </p>
                  <div className="flex flex-col items-stretch gap-2 pt-1 sm:flex-row sm:flex-wrap sm:items-center">
                    <label className="inline-flex min-h-[44px] cursor-pointer items-center justify-center gap-1.5 rounded-lg bg-pintu-primary px-4 py-2 text-xs font-semibold text-pintu-on-primary hover:bg-pintu-secondary sm:min-h-[38px]">
                      <Upload className="h-4 w-4 shrink-0 text-pintu-accent sm:h-3.5 sm:w-3.5" />
                      {faParsing ? 'Membaca PDF...' : faFileName ? 'Ganti PDF FA Detail 16' : 'Pilih PDF FA Detail 16'}
                      <input
                        type="file"
                        accept=".pdf,application/pdf"
                        className="hidden"
                        onChange={(e) => {
                          void handleFaFileSelect(e.target.files?.[0]);
                          e.target.value = '';
                        }}
                      />
                    </label>
                    {faFileName && (
                      <span className="inline-flex min-h-[38px] max-w-full items-center gap-1.5 rounded-md bg-white px-2.5 py-1.5 text-[11px] font-medium text-slate-700 ring-1 ring-[#E5EAF1] dark:bg-[#0C1E3A] dark:text-slate-200 dark:ring-[#1E3557]">
                        <FileText className="h-3.5 w-3.5 shrink-0 text-pintu-ink dark:text-pintu-accent-dark" />
                        <span className="truncate">{faFileName}</span>
                      </span>
                    )}
                    {faFileName && (
                      <button
                        type="button"
                        onClick={handleResetFaForm}
                        className="inline-flex min-h-[40px] items-center justify-center rounded-lg border border-[#E5EAF1] px-3 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-100 hover:text-slate-900 sm:min-h-0 sm:border-0 sm:px-2 sm:py-1 sm:text-[11px] dark:border-[#1E3557] dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-white"
                      >
                        Bersihkan File
                      </button>
                    )}
                  </div>
                </div>
              </div>

              {faParseError && (
                <div className="flex items-start gap-2 rounded-lg border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-800 dark:border-rose-800/60 dark:bg-rose-950/40 dark:text-rose-200">
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                  <span>{faParseError}</span>
                </div>
              )}

              {faParseResult && (
                <div className="space-y-3">
                  <div className="flex flex-col gap-2.5 rounded-lg border border-[#E5EAF1] bg-[#F8FAFC] px-3.5 py-2.5 text-[11px] lg:flex-row lg:items-center lg:justify-between dark:border-[#1E3557] dark:bg-[#091830]">
                    <div className="flex flex-wrap items-center gap-2 text-slate-600 dark:text-slate-300">
                      <span className="font-semibold text-slate-800 dark:text-white">
                        {faParseResult.sheetName}:
                      </span>
                      {faParseResult.detectedMeta && (
                        <span className="rounded bg-pintu-primary/10 px-2 py-0.5 font-medium text-pintu-ink dark:bg-pintu-accent/20 dark:text-pintu-accent-dark">
                          {faParseResult.detectedMeta}
                        </span>
                      )}
                      <button
                        type="button"
                        onClick={handleApplyDefaultUnitToAllFaRows}
                        className="inline-flex min-h-[38px] items-center rounded-md border border-[#E5EAF1] bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-100 sm:min-h-0 sm:px-2 sm:py-0.5 sm:text-[10px] dark:border-[#1E3557] dark:bg-[#0C1E3A] dark:text-slate-200 dark:hover:bg-slate-800"
                      >
                        Terapkan Unit Default ke Semua
                      </button>
                    </div>

                    <div className="font-mono-tabular flex flex-wrap items-center gap-x-3 gap-y-1">
                      <span className="inline-flex items-center gap-1 font-semibold text-emerald-700 dark:text-emerald-400">
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        {faSummaryStats.selectedCount} / {faSummaryStats.validCount} siap direkam
                      </span>
                      {faSummaryStats.skippedCount > 0 && (
                        <span className="text-slate-500 dark:text-slate-400">
                          ({faSummaryStats.skippedCount} Rp 0 / dilewati)
                        </span>
                      )}
                      {faJenisData === 'Pagu Awal' ? (
                        <span className="font-bold text-slate-900 dark:text-white">
                          Total Pagu Awal: {formatRupiah(faSummaryStats.totalPagu)}
                        </span>
                      ) : (
                        <>
                          <span className="font-bold text-slate-900 dark:text-white">
                            Total Pagu Revisi: {formatRupiah(faSummaryStats.totalPdfRevisiPagu)}
                          </span>
                          <span
                            className={`font-semibold ${
                              faSummaryStats.netRevisi < 0
                                ? 'text-amber-700 dark:text-amber-300'
                                : 'text-emerald-700 dark:text-emerald-400'
                            }`}
                          >
                            (Selisih: {faSummaryStats.netRevisi < 0 ? '−' : '+'}
                            {formatRupiah(Math.abs(faSummaryStats.netRevisi))})
                          </span>
                        </>
                      )}
                    </div>
                  </div>

                  {/* Preview FA Detail 16 — Mobile Card View */}
                  <div className="space-y-2.5 md:hidden">
                    {faRows.length === 0 ? (
                      <div className="rounded-xl border border-dashed border-[#DFE4EC] px-4 py-6 text-center text-xs text-slate-500 dark:border-[#1E3557] dark:text-slate-400">
                        Tidak ada baris akun belanja (5xxxxx) yang ditemukan pada PDF FA Detail 16 ini.
                      </div>
                    ) : (
                      <>
                        <label className="flex min-h-[44px] cursor-pointer items-center justify-between gap-2 rounded-lg border border-[#E5EAF1] bg-[#FAFBFD] px-3 py-2 text-xs font-semibold text-slate-700 dark:border-[#1E3557] dark:bg-[#091830] dark:text-slate-200">
                          <span>Pilih Semua Baris Valid ({faSummaryStats.validCount})</span>
                          <input
                            type="checkbox"
                            aria-label="Pilih semua baris valid FA Detail 16"
                            checked={
                              faSummaryStats.validCount > 0 &&
                              faSummaryStats.selectedCount === faSummaryStats.validCount
                            }
                            onChange={(e) => handleToggleAllFaValid(e.target.checked)}
                            className="h-5 w-5 accent-pintu-primary"
                          />
                        </label>
                        <div className="max-h-[420px] space-y-2.5 overflow-y-auto pr-0.5">
                          {faRows.map((row) => (
                            <div
                              key={row.rowNumber}
                              className={`rounded-xl border p-3 ${
                                row.valid
                                  ? 'border-[#E5EAF1] bg-[#FAFBFD] dark:border-[#1E3557] dark:bg-[#091830]'
                                  : 'border-[#E5EAF1] bg-slate-50/80 opacity-65 dark:border-[#1E3557] dark:bg-[#091830]/50'
                              }`}
                            >
                              <div className="flex items-start justify-between gap-2">
                                <div className="min-w-0">
                                  <p className="text-[11px] font-semibold text-pintu-ink dark:text-pintu-accent-dark">
                                    Jenis {row.jenisBelanja}
                                  </p>
                                  <p className="mt-0.5 text-xs font-semibold text-slate-900 dark:text-white">
                                    {row.akunBelanja}
                                  </p>
                                </div>
                                <label className="flex min-h-[40px] min-w-[40px] cursor-pointer items-center justify-center rounded-lg border border-[#E5EAF1] bg-white dark:border-[#1E3557] dark:bg-[#0C1E3A]">
                                  <input
                                    type="checkbox"
                                    aria-label={`Pilih baris ${row.akunBelanja}`}
                                    disabled={!row.valid}
                                    checked={row.selected}
                                    onChange={() => handleToggleFaRow(row.rowNumber)}
                                    className="h-5 w-5 accent-pintu-primary"
                                  />
                                </label>
                              </div>

                              <p className="mt-1 text-[11px] leading-relaxed text-slate-600 dark:text-slate-300">
                                {row.uraian}
                              </p>

                              <div className="mt-2.5">
                                <select
                                  aria-label={`Unit kerja baris ${row.rowNumber}`}
                                  value={row.unitId}
                                  onChange={(e) => handleChangeFaRowUnit(row.rowNumber, e.target.value)}
                                  className="min-h-[42px] w-full rounded-lg border border-[#E5EAF1] bg-white px-2.5 py-1.5 text-sm font-medium text-slate-800 dark:border-[#1E3557] dark:bg-[#0C1E3A] dark:text-slate-200"
                                >
                                  {unit2List.map((u) => (
                                    <option key={u.unitId} value={u.unitId}>
                                      {u.kodeUnit} — {u.namaUnit}
                                    </option>
                                  ))}
                                </select>
                              </div>

                              {faJenisData === 'Pagu Awal' ? (
                                <div className="mt-2.5 flex items-center justify-between border-t border-[#E5EAF1] pt-2 dark:border-[#1E3557]">
                                  <span className="text-[11px] text-slate-500 dark:text-slate-400">
                                    Pagu Awal
                                  </span>
                                  <span className="font-mono-tabular text-xs font-bold text-slate-900 dark:text-white">
                                    {formatRupiah(row.paguAwal)}
                                  </span>
                                </div>
                              ) : (
                                <div className="mt-2.5 grid grid-cols-3 gap-2 border-t border-[#E5EAF1] pt-2 text-[11px] dark:border-[#1E3557]">
                                  <div>
                                    <p className="text-[10px] text-slate-500 dark:text-slate-400">Sblm</p>
                                    <p className="font-mono-tabular font-medium text-slate-700 dark:text-slate-300">
                                      {formatRupiah(row.paguAwal)}
                                    </p>
                                  </div>
                                  <div>
                                    <p className="text-[10px] text-slate-500 dark:text-slate-400">FA 16</p>
                                    <p className="font-mono-tabular font-semibold text-slate-900 dark:text-white">
                                      {formatRupiah(row.paguRevisi)}
                                    </p>
                                  </div>
                                  <div className="text-right">
                                    <p className="text-[10px] text-slate-500 dark:text-slate-400">Selisih</p>
                                    <p
                                      className={`font-mono-tabular font-bold ${
                                        !row.valid || row.nominalRevisi === 0
                                          ? 'text-slate-600 dark:text-slate-400'
                                          : row.jenisRevisi === 'Pengurangan'
                                            ? 'text-amber-700 dark:text-amber-300'
                                            : 'text-emerald-700 dark:text-emerald-400'
                                      }`}
                                    >
                                      {row.valid
                                        ? row.nominalRevisi === 0
                                          ? 'Tetap (Rp 0)'
                                          : `${row.jenisRevisi === 'Pengurangan' ? '−' : '+'}${formatRupiah(row.nominalRevisi)}`
                                        : 'Rp 0'}
                                    </p>
                                  </div>
                                </div>
                              )}
                              <p className="mt-1.5 text-[10px] text-slate-500 dark:text-slate-400">
                                {row.statusNote}
                              </p>
                            </div>
                          ))}
                        </div>
                      </>
                    )}
                  </div>

                  {/* Preview FA Detail 16 — Desktop Table View */}
                  <div className="hidden max-h-72 overflow-auto rounded-xl border border-[#E5EAF1] md:block dark:border-[#1E3557]">
                    <table className="w-full text-left text-[11px]">
                      <thead className="sticky top-0 bg-[#F3F5F9] text-slate-600 dark:bg-[#091830] dark:text-slate-300">
                        <tr>
                          <th className="px-3 py-2">
                            <input
                              type="checkbox"
                              aria-label="Pilih semua baris valid FA Detail 16"
                              checked={
                                faSummaryStats.validCount > 0 &&
                                faSummaryStats.selectedCount === faSummaryStats.validCount
                              }
                              onChange={(e) => handleToggleAllFaValid(e.target.checked)}
                            />
                          </th>
                          <th className="px-2 py-2 font-medium">Unit Kerja</th>
                          <th className="px-2 py-2 font-medium">Akun &amp; Jenis</th>
                          <th className="px-2 py-2 font-medium">Nama Kegiatan / Output</th>
                          {faJenisData === 'Pagu Awal' ? (
                            <th className="px-2 py-2 text-right font-medium">Pagu Awal (Rp)</th>
                          ) : (
                            <>
                              <th className="px-2 py-2 text-right font-medium">Pagu Sebelumnya</th>
                              <th className="px-2 py-2 text-right font-medium">Pagu FA Detail 16</th>
                              <th className="px-2 py-2 text-right font-medium">Selisih (+/-)</th>
                            </>
                          )}
                          <th className="px-3 py-2 font-medium">Status</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#E5EAF1] bg-white dark:divide-[#1E3557] dark:bg-[#0C1E3A]">
                        {faRows.length === 0 ? (
                          <tr>
                            <td
                              colSpan={faJenisData === 'Pagu Awal' ? 6 : 8}
                              className="px-3 py-6 text-center text-slate-500 dark:text-slate-400"
                            >
                              Tidak ada baris akun belanja (5xxxxx) yang ditemukan pada PDF FA Detail 16 ini.
                            </td>
                          </tr>
                        ) : (
                          faRows.map((row) => (
                            <tr
                              key={row.rowNumber}
                              className={
                                row.valid
                                  ? 'hover:bg-slate-50/70 dark:hover:bg-slate-800/40'
                                  : 'bg-slate-50/70 opacity-65 dark:bg-[#091830]/60'
                              }
                            >
                              <td className="px-3 py-2 align-top">
                                <input
                                  type="checkbox"
                                  disabled={!row.valid}
                                  checked={row.selected}
                                  onChange={() => handleToggleFaRow(row.rowNumber)}
                                />
                              </td>
                              <td className="px-2 py-2 align-top">
                                <select
                                  aria-label={`Unit kerja baris ${row.rowNumber}`}
                                  value={row.unitId}
                                  onChange={(e) => handleChangeFaRowUnit(row.rowNumber, e.target.value)}
                                  className="rounded border border-[#E5EAF1] bg-white px-1.5 py-0.5 text-[10px] font-medium text-slate-800 dark:border-[#1E3557] dark:bg-[#091830] dark:text-slate-200"
                                >
                                  {unit2List.map((u) => (
                                    <option key={u.unitId} value={u.unitId}>
                                      {u.kodeUnit}
                                    </option>
                                  ))}
                                </select>
                              </td>
                              <td className="px-2 py-2 align-top">
                                <span className="inline-block rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-semibold text-pintu-ink dark:bg-[#091830] dark:text-pintu-accent-dark">
                                  {row.jenisBelanja}
                                </span>
                                <p className="mt-0.5 font-medium text-slate-900 dark:text-white">{row.akunBelanja}</p>
                              </td>
                              <td className="max-w-xs px-2 py-2 align-top text-slate-700 dark:text-slate-200">
                                {row.uraian}
                              </td>
                              {faJenisData === 'Pagu Awal' ? (
                                <td className="font-mono-tabular px-2 py-2 text-right align-top font-semibold text-slate-900 dark:text-white">
                                  {formatRupiah(row.paguAwal)}
                                </td>
                              ) : (
                                <>
                                  <td className="font-mono-tabular px-2 py-2 text-right align-top text-slate-600 dark:text-slate-300">
                                    {formatRupiah(row.paguAwal)}
                                  </td>
                                  <td className="font-mono-tabular px-2 py-2 text-right align-top text-slate-900 dark:text-white">
                                    {formatRupiah(row.paguRevisi)}
                                  </td>
                                  <td
                                    className={`font-mono-tabular px-2 py-2 text-right align-top font-semibold ${
                                      !row.valid || row.nominalRevisi === 0
                                        ? 'text-slate-600 dark:text-slate-400'
                                        : row.jenisRevisi === 'Pengurangan'
                                          ? 'text-amber-700 dark:text-amber-300'
                                          : 'text-emerald-700 dark:text-emerald-400'
                                    }`}
                                  >
                                    {row.valid
                                      ? row.nominalRevisi === 0
                                        ? 'Tetap (Rp 0)'
                                        : `${row.jenisRevisi === 'Pengurangan' ? '−' : '+'}${formatRupiah(row.nominalRevisi)}`
                                      : 'Rp 0'}
                                  </td>
                                </>
                              )}
                              <td className="px-3 py-2 align-top text-slate-500 dark:text-slate-400">
                                {row.statusNote}
                              </td>
                            </tr>
                          ))
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}

              <div className="flex flex-wrap items-center justify-end gap-2 border-t border-[#E5EAF1] pt-3 dark:border-[#1E3557]">
                <button
                  type="submit"
                  disabled={faSubmitting || faParsing || faSummaryStats.selectedCount === 0}
                  className="inline-flex min-h-[44px] w-full items-center justify-center gap-1.5 rounded-lg bg-pintu-primary px-4 py-2 text-xs font-semibold text-pintu-on-primary hover:bg-pintu-secondary disabled:opacity-50 sm:min-h-[38px] sm:w-auto"
                >
                  <Upload className="h-4 w-4 shrink-0 text-pintu-accent sm:h-3.5 sm:w-3.5" />
                  {faSubmitting
                    ? 'Menyimpan...'
                    : faJenisData === 'Pagu Awal'
                      ? `Simpan Pagu Awal (${faSummaryStats.selectedCount} Akun)`
                      : `Simpan Revisi ke-${faRevisiKe} (${faSummaryStats.selectedCount} Akun)`}
                </button>
              </div>
            </form>
          )}

          <div className="rounded-xl border border-[#E5EAF1] bg-white p-4 sm:p-5 dark:border-[#1E3557] dark:bg-[#0C1E3A]">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-3 border-b border-[#E5EAF1] pb-3 dark:border-[#1E3557]">
              <div className="min-w-0">
                <h2 className="font-display text-sm font-semibold text-slate-900 dark:text-white">
                  Riwayat Perekaman Pagu Awal dan Revisi
                </h2>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  {filterPeriodeLabel} · Beri tanda centang pada kolom Default lalu klik Simpan untuk mengaktifkan pagu dalam perhitungan rencana &amp; realisasi belanja.
                </p>
              </div>
              {canManageKeuangan && (
                <button
                  type="button"
                  onClick={() => void handleSaveDefaultPagu()}
                  disabled={savingDefaultPagu || !selectedDefaultDocId}
                  className="hidden min-h-[36px] items-center gap-1.5 rounded-lg bg-pintu-primary px-4 py-1.5 text-xs font-semibold text-pintu-on-primary transition hover:bg-pintu-secondary disabled:cursor-not-allowed disabled:opacity-45 sm:inline-flex"
                >
                  <Save className="h-3.5 w-3.5 text-pintu-accent" />
                  {savingDefaultPagu ? 'Menyimpan...' : 'Simpan'}
                </button>
              )}
            </div>

            <div className="space-y-3 md:hidden">
              {pagedPaguHistory.rows.length === 0 ? (
                <div className="rounded-xl border border-dashed border-[#DFE4EC] px-4 py-8 text-center text-xs text-slate-500 dark:border-[#1E3557] dark:text-slate-400">
                  Belum ada riwayat perekaman Pagu Awal atau Revisi untuk {filterPeriodeLabel}.
                </div>
              ) : (
                pagedPaguHistory.rows.map((doc) => {
                  const isChecked = selectedDefaultDocId === doc.dokumenId;
                  const isSavedActive = savedDefaultDocId === doc.dokumenId;
                  const isAwal = doc.jenisData === 'Pagu Awal';
                  return (
                    <div
                      key={doc.dokumenId}
                      className={`rounded-xl border p-3.5 transition ${
                        isChecked
                          ? 'border-pintu-primary bg-pintu-primary/5 dark:border-pintu-accent dark:bg-pintu-accent/10'
                          : 'border-[#E5EAF1] bg-[#FAFBFD] dark:border-[#1E3557] dark:bg-[#091830]'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <p className="font-mono-tabular text-xs font-bold text-slate-900 dark:text-white">
                            TA {doc.tahun} · {formatTanggalIndo(doc.tanggal)}
                          </p>
                          <p className="font-mono-tabular mt-0.5 text-[11px] font-medium break-words text-slate-600 dark:text-slate-300">
                            {doc.nomorDokumen || '-'}
                          </p>
                        </div>
                        <label className="inline-flex min-h-[44px] shrink-0 cursor-pointer items-center gap-2 rounded-lg border border-[#E5EAF1] bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 dark:border-[#1E3557] dark:bg-[#0C1E3A] dark:text-slate-200">
                          <input
                            type="checkbox"
                            aria-label={`Pilih default ${doc.nomorDokumen}`}
                            disabled={!canManageKeuangan}
                            checked={isChecked}
                            onChange={() => handleToggleDefaultPaguDoc(doc.dokumenId)}
                            className="h-5 w-5 accent-pintu-primary"
                          />
                          Default
                        </label>
                      </div>

                      <div className="mt-2.5 grid grid-cols-3 gap-2 border-t border-[#E5EAF1] pt-2.5 text-[11px] dark:border-[#1E3557]">
                        <div>
                          <p className="text-[10px] text-slate-500 dark:text-slate-400">Jenis Data</p>
                          <p className="mt-0.5 font-semibold text-slate-900 dark:text-white">
                            {doc.jenisData}
                          </p>
                        </div>
                        <div>
                          <p className="text-[10px] text-slate-500 dark:text-slate-400">Jenis Revisi</p>
                          <p className="mt-0.5 font-medium text-slate-700 dark:text-slate-200">
                            {isAwal ? '-' : doc.jenisRevisi || '-'}
                          </p>
                        </div>
                        <div>
                          <p className="text-[10px] text-slate-500 dark:text-slate-400">Revisi Ke</p>
                          <p className="font-mono-tabular mt-0.5 font-semibold text-slate-800 dark:text-slate-200">
                            {isAwal || !doc.revisiKe ? '-' : `Ke-${doc.revisiKe}`}
                          </p>
                        </div>
                      </div>

                      <div className="mt-2.5 flex items-center justify-between gap-2 border-t border-[#E5EAF1] pt-2.5 dark:border-[#1E3557]">
                        <div>
                          <p className="text-[10px] text-slate-500 dark:text-slate-400">Pagu Total</p>
                          <p className="font-mono-tabular text-xs font-bold text-slate-900 dark:text-white">
                            {formatRupiah(doc.paguTotal)}
                          </p>
                          {!isAwal && doc.netRevisi !== undefined && doc.netRevisi !== 0 && (
                            <p
                              className={`font-mono-tabular text-[10px] font-semibold ${
                                doc.netRevisi < 0
                                  ? 'text-amber-700 dark:text-amber-300'
                                  : 'text-emerald-700 dark:text-emerald-400'
                              }`}
                            >
                              Selisih: {doc.netRevisi < 0 ? '−' : '+'}
                              {formatRupiah(Math.abs(doc.netRevisi))}
                            </p>
                          )}
                        </div>
                        <div className="flex items-center gap-2">
                          {isSavedActive && (
                            <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-700 dark:text-emerald-400">
                              <CheckCircle2 className="h-3.5 w-3.5" />
                              Aktif
                            </span>
                          )}
                          {canManageKeuangan &&
                            (doc.isPersisted ||
                              (doc.paguIds && doc.paguIds.length > 0) ||
                              (doc.rencanaIds && doc.rencanaIds.length > 0) ||
                              (doc.revisiIds && doc.revisiIds.length > 0)) && (
                              <button
                                type="button"
                                onClick={() => void handleDeletePaguHistoryDoc(doc)}
                                className="inline-flex min-h-[40px] items-center gap-1 rounded-lg border border-rose-200 px-3 py-1.5 text-[11px] font-semibold text-rose-700 hover:bg-rose-50 dark:border-rose-800/60 dark:text-rose-300 dark:hover:bg-rose-950/40"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                                Hapus
                              </button>
                            )}
                        </div>
                      </div>
                    </div>
                  );
                })
              )}
            </div>

            <div className="hidden overflow-x-auto md:block">
              <table className="w-full min-w-[820px] text-left text-xs">
                <thead>
                  <tr className="border-b border-[#E5EAF1] text-slate-500 dark:border-[#1E3557] dark:text-slate-400">
                    <th className="py-2.5 pr-4 font-medium">Tahun dan Tanggal</th>
                    <th className="py-2.5 pr-4 font-medium">Nomor SP DIPA</th>
                    <th className="py-2.5 pr-4 font-medium">Jenis Data</th>
                    <th className="py-2.5 pr-4 font-medium">Jenis Revisi</th>
                    <th className="py-2.5 pr-4 font-medium">Revisi Ke</th>
                    <th className="py-2.5 pr-4 text-right font-medium">Pagu Total</th>
                    <th className="py-2.5 pr-3 text-center font-medium">Default</th>
                    {canManageKeuangan && <th className="py-2.5 text-right font-medium">Aksi</th>}
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E5EAF1] dark:divide-[#1E3557]">
                  {pagedPaguHistory.rows.length === 0 ? (
                    <tr>
                      <td
                        colSpan={canManageKeuangan ? 8 : 7}
                        className="py-8 text-center text-slate-500 dark:text-slate-400"
                      >
                        Belum ada riwayat perekaman Pagu Awal atau Revisi untuk {filterPeriodeLabel}.
                      </td>
                    </tr>
                  ) : (
                    pagedPaguHistory.rows.map((doc) => {
                      const isChecked = selectedDefaultDocId === doc.dokumenId;
                      const isSavedActive = savedDefaultDocId === doc.dokumenId;
                      const isAwal = doc.jenisData === 'Pagu Awal';
                      return (
                        <tr
                          key={doc.dokumenId}
                          className={`transition ${
                            isChecked
                              ? 'bg-pintu-primary/[0.04] dark:bg-pintu-accent/10'
                              : 'hover:bg-slate-50/70 dark:hover:bg-slate-800/40'
                          }`}
                        >
                          <td className="font-mono-tabular py-3 pr-4 align-middle">
                            <p className="font-semibold text-slate-900 dark:text-white">
                              TA {doc.tahun} · {formatTanggalIndo(doc.tanggal)}
                            </p>
                            <p className="text-[11px] text-slate-500 dark:text-slate-400">
                              {formatBulanNama(doc.bulan) || 'Januari'}
                            </p>
                          </td>
                          <td className="font-mono-tabular py-3 pr-4 align-middle font-medium text-slate-800 dark:text-slate-200">
                            {doc.nomorDokumen || '-'}
                          </td>
                          <td className="py-3 pr-4 align-middle">
                            <span
                              className={`inline-flex items-center rounded-md px-2 py-0.5 text-[11px] font-semibold ${
                                isAwal
                                  ? 'bg-pintu-primary/10 text-pintu-ink dark:bg-pintu-accent/20 dark:text-pintu-accent-dark'
                                  : 'bg-sky-100 text-sky-900 dark:bg-sky-900/40 dark:text-sky-200'
                              }`}
                            >
                              {doc.jenisData}
                            </span>
                          </td>
                          <td className="py-3 pr-4 align-middle text-slate-700 dark:text-slate-200">
                            {isAwal ? '-' : doc.jenisRevisi || '-'}
                          </td>
                          <td className="font-mono-tabular py-3 pr-4 align-middle font-semibold text-slate-800 dark:text-slate-200">
                            {isAwal || !doc.revisiKe ? '-' : `Revisi Ke-${doc.revisiKe}`}
                          </td>
                          <td className="font-mono-tabular py-3 pr-4 text-right align-middle">
                            <p className="font-bold text-slate-900 dark:text-white">
                              {formatRupiah(doc.paguTotal)}
                            </p>
                            {!isAwal && doc.netRevisi !== undefined && doc.netRevisi !== 0 && (
                              <p
                                className={`text-[10px] font-semibold ${
                                  doc.netRevisi < 0
                                    ? 'text-amber-700 dark:text-amber-300'
                                    : 'text-emerald-700 dark:text-emerald-400'
                                }`}
                              >
                                {doc.netRevisi < 0 ? '−' : '+'}
                                {formatRupiah(Math.abs(doc.netRevisi))}
                              </p>
                            )}
                          </td>
                          <td className="py-3 pr-3 text-center align-middle">
                            <div className="inline-flex flex-col items-center gap-1">
                              <input
                                type="checkbox"
                                aria-label={`Jadikan ${doc.jenisData} ${doc.nomorDokumen} sebagai Default`}
                                disabled={!canManageKeuangan}
                                checked={isChecked}
                                onChange={() => handleToggleDefaultPaguDoc(doc.dokumenId)}
                                className="h-4 w-4 cursor-pointer accent-pintu-primary disabled:cursor-not-allowed"
                              />
                              {isSavedActive && (
                                <span className="inline-flex items-center gap-0.5 text-[10px] font-semibold text-emerald-700 dark:text-emerald-400">
                                  <CheckCircle2 className="h-3 w-3" />
                                  Aktif
                                </span>
                              )}
                            </div>
                          </td>
                          {canManageKeuangan && (
                            <td className="py-3 text-right align-middle">
                              {doc.isPersisted ||
                              (doc.paguIds && doc.paguIds.length > 0) ||
                              (doc.rencanaIds && doc.rencanaIds.length > 0) ||
                              (doc.revisiIds && doc.revisiIds.length > 0) ? (
                                <button
                                  type="button"
                                  onClick={() => void handleDeletePaguHistoryDoc(doc)}
                                  title="Hapus dokumen riwayat pagu"
                                  className="inline-flex items-center gap-1 rounded-md border border-rose-200 px-2 py-1 text-[11px] font-medium text-rose-700 hover:bg-rose-50 dark:border-rose-800/60 dark:text-rose-300 dark:hover:bg-rose-950/40"
                                >
                                  <Trash2 className="h-3 w-3" />
                                  Hapus
                                </button>
                              ) : (
                                <span className="text-[10px] text-slate-600 dark:text-slate-400">-</span>
                              )}
                            </td>
                          )}
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>

            <div className="mt-3 flex flex-col gap-2.5 border-t border-[#E5EAF1] pt-3 text-[11px] text-slate-500 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between dark:border-[#1E3557] dark:text-slate-400">
              <span>
                {!selectedDefaultDocId
                  ? 'Pilih dan beri tanda centang pada kolom Default untuk mengaktifkan tombol Simpan.'
                  : selectedDefaultDocId === savedDefaultDocId
                    ? 'Pagu dengan tanda centang saat ini sedang aktif digunakan dalam perhitungan rencana dan realisasi belanja.'
                    : 'Pilihan Default baru siap disimpan. Klik tombol Simpan untuk mengaktifkan perhitungan pagu terpilih.'}
              </span>
              {canManageKeuangan && (
                <button
                  type="button"
                  onClick={() => void handleSaveDefaultPagu()}
                  disabled={savingDefaultPagu || !selectedDefaultDocId}
                  className="inline-flex min-h-[44px] w-full items-center justify-center gap-1.5 rounded-lg bg-pintu-primary px-4 py-2 text-xs font-semibold text-pintu-on-primary transition hover:bg-pintu-secondary disabled:cursor-not-allowed disabled:opacity-45 sm:min-h-[34px] sm:w-auto sm:px-3.5 sm:py-1.5"
                >
                  <Save className="h-4 w-4 text-pintu-accent sm:h-3.5 sm:w-3.5" />
                  {savingDefaultPagu ? 'Menyimpan...' : 'Simpan'}
                </button>
              )}
            </div>

            <PaginationControls
              page={pagedPaguHistory.safePage}
              totalPages={pagedPaguHistory.totalPages}
              totalItems={paguHistoryForYear.length}
              onPageChange={setPage}
            />
          </div>

          {renderDaftarPaguBelanjaCard()}
        </div>
      ) : (
        <div className="rounded-xl border border-[#E5EAF1] bg-white p-4 sm:p-5 dark:border-[#1E3557] dark:bg-[#0C1E3A]">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2 border-b border-[#E5EAF1] pb-3 dark:border-[#1E3557]">
            <div className="min-w-0">
              <h2 className="font-display text-sm font-semibold text-slate-900 dark:text-white">
                Riwayat Transaksi Realisasi Belanja
              </h2>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Catatan pencairan realisasi · {filterPeriodeLabel}
              </p>
            </div>
            <span className="font-mono-tabular text-xs font-medium text-slate-500 dark:text-slate-400">
              {filteredRealisasi.length} transaksi
            </span>
          </div>

          <div className="space-y-3 md:hidden">
            {pagedRealisasi.rows.length === 0 ? (
              <div className="rounded-xl border border-dashed border-[#DFE4EC] px-4 py-8 text-center text-xs text-slate-500 dark:border-[#1E3557] dark:text-slate-400">
                Belum ada catatan transaksi realisasi untuk {filterPeriodeLabel}.
              </div>
            ) : (
              pagedRealisasi.rows.map((r) => {
                    const unit = snapshot.unitKerja.find((u) => u.unitId === r.unitId);
                    const refRnc = realisasiReferenceOptions.find((x) => x.id === r.rencanaId);
                    const akunText = r.akunBelanja || refRnc?.akunBelanja || '-';
                    const uraianText = refRnc?.uraian || r.uraian || '';
                    const isFaSource =
                      r.sourceType === 'fa-detail-16' ||
                      String(r.batchId || '').startsWith('RLS-FA-') ||
                      String(r.realisasiId || '').startsWith('RLS-FA-');
                    const jenisKode = resolveJenisBelanjaKode(akunText, r.jenisBelanja || refRnc?.jenisBelanja);
                    return (
                      <div
                        key={r.realisasiId}
                        className="rounded-xl border border-[#E5EAF1] bg-[#FAFBFD] p-3.5 dark:border-[#1E3557] dark:bg-[#091830]"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <p className="font-mono-tabular text-[11px] font-semibold text-slate-700 dark:text-slate-200">
                              {r.tahun} · {formatBulanNama(r.bulan) || `Bulan ${r.bulan}`} (TW {r.triwulan})
                              {isFaSource ? ' · FA Detail' : ''}
                            </p>
                            <p className="truncate text-[11px] font-medium text-pintu-ink dark:text-pintu-accent-dark">
                              {unit?.namaUnit || r.unitId}
                            </p>
                          </div>
                          <span className="font-mono-tabular shrink-0 text-xs font-bold text-emerald-700 dark:text-emerald-400">
                            {formatRupiah(r.nominalRealisasi)}
                          </span>
                        </div>
                        <p className="mt-2 text-[11px] font-semibold text-pintu-ink dark:text-pintu-accent-dark">
                          {formatJenisBelanjaLabel(jenisKode)}
                        </p>
                        <p className="mt-0.5 text-xs font-semibold text-slate-900 dark:text-white">{akunText}</p>
                        {uraianText && (
                          <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">{uraianText}</p>
                        )}
                    {r.keterangan && (
                      <p className="mt-2 border-t border-[#E5EAF1] pt-2 text-[11px] text-slate-600 dark:border-[#1E3557] dark:text-slate-300">
                        {r.keterangan}
                      </p>
                    )}
                    {canManageKeuangan && (
                      <div className="mt-2.5 flex flex-wrap justify-end gap-1.5 border-t border-[#E5EAF1] pt-2.5 dark:border-[#1E3557]">
                        <button
                          type="button"
                          onClick={() => handleOpenEditRealisasi(r)}
                          className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-[#E5EAF1] bg-white px-3 py-1.5 text-[11px] font-semibold text-slate-700 hover:bg-slate-50 dark:border-[#1E3557] dark:bg-[#0C1E3A] dark:text-slate-200 dark:hover:bg-slate-800"
                        >
                          <Edit3 className="h-3.5 w-3.5" />
                          Ubah
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            setDeleteTarget({
                              kind: 'realisasi',
                              id: r.realisasiId,
                              title: akunText,
                              subtitle: `${r.tahun} · ${formatBulanNama(r.bulan) || `Bulan ${r.bulan}`} (TW ${r.triwulan}) · ${unit?.namaUnit || r.unitId}${r.keterangan ? ` · ${r.keterangan}` : ''}`,
                              amount: r.nominalRealisasi,
                            })
                          }
                          className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-rose-200 bg-white px-3 py-1.5 text-[11px] font-semibold text-rose-600 hover:bg-rose-50 dark:border-rose-800/70 dark:bg-[#0C1E3A] dark:text-rose-400 dark:hover:bg-rose-950/40"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                          Hapus
                        </button>
                      </div>
                    )}
                  </div>
                );
              })
            )}
          </div>

          <div className="hidden overflow-x-auto md:block">
            <table className="w-full min-w-[720px] text-left text-xs">
              <thead>
                <tr className="border-b border-[#E5EAF1] text-slate-500 dark:border-[#1E3557] dark:text-slate-400">
                  <th className="py-2.5 pr-4 font-medium">Periode</th>
                  <th className="py-2.5 pr-4 font-medium">Unit Kerja</th>
                  <th className="py-2.5 pr-4 font-medium">Jenis &amp; Akun Belanja</th>
                  <th className="py-2.5 pr-4 font-medium">Keterangan</th>
                  <th className="py-2.5 text-right font-medium">Nominal Realisasi</th>
                  {canManageKeuangan && <th className="py-2.5 pl-4 text-right font-medium">Aksi</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E5EAF1] dark:divide-[#1E3557]">
                {pagedRealisasi.rows.length === 0 ? (
                  <tr>
                    <td
                      colSpan={canManageKeuangan ? 6 : 5}
                      className="py-8 text-center text-slate-500 dark:text-slate-400"
                    >
                      Belum ada catatan transaksi realisasi untuk {filterPeriodeLabel}.
                    </td>
                  </tr>
                ) : (
                  pagedRealisasi.rows.map((r) => {
                    const unit = snapshot.unitKerja.find((u) => u.unitId === r.unitId);
                    const refRnc = realisasiReferenceOptions.find((x) => x.id === r.rencanaId);
                    const akunText = r.akunBelanja || refRnc?.akunBelanja || '-';
                    const uraianText = refRnc?.uraian || r.uraian || '';
                    const isFaSource =
                      r.sourceType === 'fa-detail-16' ||
                      String(r.batchId || '').startsWith('RLS-FA-') ||
                      String(r.realisasiId || '').startsWith('RLS-FA-');
                    const jenisKode = resolveJenisBelanjaKode(akunText, r.jenisBelanja || refRnc?.jenisBelanja);
                    return (
                      <tr key={r.realisasiId} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                        <td className="font-mono-tabular py-3 pr-4 font-semibold text-slate-900 dark:text-white">
                          <span>
                            {r.tahun} · {formatBulanNama(r.bulan) || `Bulan ${r.bulan}`} (TW {r.triwulan})
                          </span>
                          {isFaSource && (
                            <p className="font-sans text-[10px] font-medium text-pintu-ink dark:text-pintu-accent-dark">
                              Impor FA Detail
                            </p>
                          )}
                        </td>
                        <td className="py-3 pr-4 text-slate-700 dark:text-slate-200">{unit?.namaUnit || r.unitId}</td>
                        <td className="py-3 pr-4">
                          <p className="text-[11px] font-semibold text-pintu-ink dark:text-pintu-accent-dark">
                            {formatJenisBelanjaLabel(jenisKode)}
                          </p>
                          <p className="font-medium text-slate-900 dark:text-white">{akunText}</p>
                          {uraianText && (
                            <p className="text-[11px] text-slate-500 dark:text-slate-400">{uraianText}</p>
                          )}
                        </td>
                        <td className="max-w-xs py-3 pr-4 text-slate-700 dark:text-slate-200">{r.keterangan}</td>
                        <td className="font-mono-tabular py-3 text-right font-semibold text-emerald-700 dark:text-emerald-400">
                          {formatRupiah(r.nominalRealisasi)}
                        </td>
                        {canManageKeuangan && (
                          <td className="py-3 pl-4 text-right">
                            <div className="inline-flex items-center justify-end gap-1.5">
                              <button
                                type="button"
                                onClick={() => handleOpenEditRealisasi(r)}
                                title="Ubah transaksi realisasi"
                                className="inline-flex items-center gap-1 rounded-md border border-[#E5EAF1] px-2.5 py-1 text-[11px] font-semibold whitespace-nowrap text-slate-700 hover:bg-slate-50 dark:border-[#1E3557] dark:text-slate-200 dark:hover:bg-slate-800"
                              >
                                <Edit3 className="h-3 w-3" />
                                Ubah
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  setDeleteTarget({
                                    kind: 'realisasi',
                                    id: r.realisasiId,
                                    title: akunText,
                                    subtitle: `${r.tahun} · ${formatBulanNama(r.bulan) || `Bulan ${r.bulan}`} (TW ${r.triwulan}) · ${unit?.namaUnit || r.unitId}${r.keterangan ? ` · ${r.keterangan}` : ''}`,
                                    amount: r.nominalRealisasi,
                                  })
                                }
                                title="Hapus transaksi realisasi"
                                className="inline-flex items-center gap-1 rounded-md border border-rose-200 px-2.5 py-1 text-[11px] font-semibold whitespace-nowrap text-rose-600 hover:bg-rose-50 dark:border-rose-800/70 dark:text-rose-400 dark:hover:bg-rose-950/40"
                              >
                                <Trash2 className="h-3 w-3" />
                                Hapus
                              </button>
                            </div>
                          </td>
                        )}
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
          <PaginationControls
            page={pagedRealisasi.safePage}
            totalPages={pagedRealisasi.totalPages}
            totalItems={filteredRealisasi.length}
            onPageChange={setPage}
          />
        </div>
      )}

      <ModalShell
        open={formOpen}
        onClose={() => {
          setFormOpen(false);
          setEditingRencanaId(null);
          setEditingRealisasiId(null);
        }}
        title={
          mode === 'rencana'
            ? editingRencanaId
              ? 'Ubah Rencana Belanja Bulanan'
              : 'Rekam Rencana Belanja Bulanan'
            : mode === 'revisi'
              ? 'Rekam Revisi Anggaran Manual (+/-)'
              : editingRealisasiId
                ? 'Ubah Realisasi Belanja'
                : 'Rekam Realisasi Belanja'
        }
        maxWidthClass="max-w-lg"
      >
        {mode === 'rencana' ? (
          <form onSubmit={handleSaveRencana} className="space-y-3.5">
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">Tahun</label>
                <input
                  type="number"
                  value={tahun}
                  onChange={(e) => setTahun(Number(e.target.value))}
                  className="font-mono-tabular w-full rounded-lg border border-[#E5EAF1] bg-white px-3 py-2 text-xs text-slate-900 dark:border-[#1E3557] dark:bg-[#091830] dark:text-white"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">Bulan</label>
                <select
                  value={bulanRencana}
                  onChange={(e) => handleRencanaBulanChange(Number(e.target.value))}
                  className="w-full rounded-lg border border-[#E5EAF1] bg-white px-2.5 py-2 text-xs text-slate-900 dark:border-[#1E3557] dark:bg-[#091830] dark:text-white"
                >
                  {BULAN_NAMES.map((namaBln, idx) => (
                    <option key={namaBln} value={idx + 1}>
                      {namaBln}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">Triwulan</label>
                <select
                  value={triwulan}
                  onChange={(e) => handleRencanaTriwulanChange(Number(e.target.value) as 1 | 2 | 3 | 4)}
                  className="w-full rounded-lg border border-[#E5EAF1] bg-white px-2.5 py-2 text-xs text-slate-900 dark:border-[#1E3557] dark:bg-[#091830] dark:text-white"
                >
                  <option value={1}>Triwulan I</option>
                  <option value={2}>Triwulan II</option>
                  <option value={3}>Triwulan III</option>
                  <option value={4}>Triwulan IV</option>
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">Unit Kerja</label>
                <select
                  value={isRencanaScopedToUnit ? scopedRencanaUnitId : unitId}
                  onChange={(e) => setUnitId(e.target.value)}
                  disabled={isRencanaScopedToUnit}
                  className={`w-full rounded-lg border border-[#E5EAF1] bg-white px-2 py-2 text-xs text-slate-900 dark:border-[#1E3557] dark:bg-[#091830] dark:text-white ${
                    isRencanaScopedToUnit ? 'cursor-not-allowed opacity-80' : ''
                  }`}
                >
                  {allowedRencanaUnits.map((u) => (
                    <option key={u.unitId} value={u.unitId}>
                      {u.kodeUnit}
                    </option>
                  ))}
                </select>
                {isRencanaScopedToUnit && (
                  <p className="mt-1 text-[10px] text-slate-500 dark:text-slate-400">
                    Terkunci ke unit Anda
                  </p>
                )}
              </div>
            </div>

            {pokReferenceOptions.length > 0 && (
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Referensi Output / Kegiatan (Dokumen POK Pagu &amp; Revisi)
                </label>
                <select
                  value={selectedPokRefKey}
                  onChange={(e) => handleSelectPokReference(e.target.value)}
                  className="w-full rounded-lg border border-[#E5EAF1] bg-[#F8FAFC] px-3 py-2 text-xs text-slate-900 dark:border-[#1E3557] dark:bg-[#091830] dark:text-white"
                >
                  <option value="">-- Pilih dari referensi output/kegiatan POK (opsional) --</option>
                  {pokReferenceOptions.map((opt) => (
                    <option key={opt.key} value={opt.key}>
                      [{opt.sourceLabel}{opt.tahun !== tahun ? ` ${opt.tahun}` : ''}] {opt.unitKode} · {opt.akunBelanja || `Jenis ${opt.jenisBelanja}`} — {opt.uraian}
                    </option>
                  ))}
                </select>
              </div>
            )}

            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">Jenis Belanja</label>
              <select
                required
                value={jenisBelanja}
                onChange={(e) => setJenisBelanja(e.target.value as JenisBelanjaKode)}
                className="w-full rounded-lg border border-[#E5EAF1] bg-white px-3 py-2 text-sm text-slate-900 dark:border-[#1E3557] dark:bg-[#091830] dark:text-white"
              >
                {JENIS_BELANJA_META.map((opt) => (
                  <option key={opt.kode} value={opt.kode}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">Akun Belanja</label>
              <input
                type="text"
                required
                value={akunBelanja}
                onChange={(e) => setAkunBelanja(e.target.value)}
                placeholder={selectedJenisMeta.placeholderAkun}
                className="w-full rounded-lg border border-[#E5EAF1] bg-white px-3 py-2 text-sm text-slate-900 dark:border-[#1E3557] dark:bg-[#091830] dark:text-white"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                Uraian Kegiatan / Output
              </label>
              <input
                type="text"
                required
                list="pok-uraian-options"
                value={uraian}
                onChange={(e) => handleUraianInputChange(e.target.value)}
                placeholder="Ketik atau pilih referensi output/kegiatan dari POK"
                className="w-full rounded-lg border border-[#E5EAF1] bg-white px-3 py-2 text-sm text-slate-900 dark:border-[#1E3557] dark:bg-[#091830] dark:text-white"
              />
              <datalist id="pok-uraian-options">
                {pokReferenceOptions.map((opt) => (
                  <option key={opt.key} value={opt.uraian}>
                    {opt.unitKode} · {opt.akunBelanja} ({opt.sourceLabel})
                  </option>
                ))}
              </datalist>
            </div>
            <div className="space-y-2">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                    Pagu Efektif {formatBulanNama(bulanRencana)} (Rp)
                  </label>
                  <input
                    type="number"
                    required
                    value={pagu}
                    onChange={(e) => setPagu(Number(e.target.value))}
                    className="font-mono-tabular w-full rounded-lg border border-[#E5EAF1] bg-white px-3 py-2 text-xs text-slate-900 dark:border-[#1E3557] dark:bg-[#091830] dark:text-white"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                    Target Realisasi Bulan Ini (Rp)
                  </label>
                  <input
                    type="number"
                    required
                    value={targetRealisasi}
                    onChange={(e) => setTargetRealisasi(Number(e.target.value))}
                    className="font-mono-tabular w-full rounded-lg border border-[#E5EAF1] bg-white px-3 py-2 text-xs text-slate-900 dark:border-[#1E3557] dark:bg-[#091830] dark:text-white"
                  />
                </div>
              </div>
              <div className="flex items-start gap-2 rounded-lg border border-blue-200 bg-blue-50/70 px-3 py-2 text-[11px] leading-relaxed text-blue-900 dark:border-blue-800/70 dark:bg-blue-950/40 dark:text-blue-200">
                <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-blue-600 dark:text-blue-400" />
                <div className="w-full space-y-1">
                  <p>
                    <strong>Formulasi Pagu Efektif Bulan {formatBulanNama(bulanRencana)} {tahun}:</strong> Kotak pagu terisi otomatis dari kolom <strong>Pagu</strong> pada <strong>Daftar Pagu Belanja</strong> (sesuai Pagu Default aktif) dikurangi realisasi sebelum bulan {formatBulanNama(bulanRencana)} ({monthlyPaguInfo.scopeLabel}).
                  </p>
                  <div className="grid grid-cols-2 gap-x-4 gap-y-0.5 border-t border-blue-200/70 pt-1 text-[11px] dark:border-blue-800/60">
                    <span>Pagu Daftar Belanja: <strong className="font-mono-tabular">{formatRupiah(monthlyPaguInfo.paguEfektif)}</strong></span>
                    <span>
                      (Awal {formatRupiah(monthlyPaguInfo.paguAwal)} · Revisi{' '}
                      <strong className="font-mono-tabular">
                        {monthlyPaguInfo.akumulasiRevisi > 0 ? '+' : monthlyPaguInfo.akumulasiRevisi < 0 ? '-' : ''}
                        {formatRupiah(Math.abs(monthlyPaguInfo.akumulasiRevisi))}
                      </strong>)
                    </span>
                    <span>Realisasi Sblm {formatBulanNama(bulanRencana)}: <strong className="font-mono-tabular">{formatRupiah(monthlyPaguInfo.realisasiSebelumBulan)}</strong></span>
                    <span>Pagu Tersedia: <strong className="font-mono-tabular">{formatRupiah(monthlyPaguInfo.paguTersedia)}</strong></span>
                  </div>
                </div>
              </div>
            </div>
            <div className="flex justify-end gap-2 border-t border-[#E5EAF1] pt-3 dark:border-[#1E3557]">
              <button
                type="button"
                onClick={() => {
                  setFormOpen(false);
                  setEditingRencanaId(null);
                }}
                className="rounded-lg border border-[#E5EAF1] px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-[#1E3557] dark:text-slate-200 dark:hover:bg-slate-800"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={submitting}
                className="rounded-lg bg-pintu-primary px-4 py-2 text-xs font-semibold text-pintu-on-primary hover:bg-pintu-secondary disabled:opacity-50"
              >
                {submitting ? 'Menyimpan...' : editingRencanaId ? 'Simpan Perubahan' : 'Simpan Rencana'}
              </button>
            </div>
          </form>
        ) : mode === 'revisi' ? (
          <form onSubmit={handleSaveRevisi} className="space-y-3.5">
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">Tahun</label>
                <input
                  type="number"
                  value={revTahun}
                  onChange={(e) => setRevTahun(Number(e.target.value))}
                  className="font-mono-tabular w-full rounded-lg border border-[#E5EAF1] bg-white px-2.5 py-2 text-xs text-slate-900 dark:border-[#1E3557] dark:bg-[#091830] dark:text-white"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">Triwulan</label>
                <select
                  value={revTriwulan}
                  onChange={(e) => setRevTriwulan(Number(e.target.value) as 1 | 2 | 3 | 4)}
                  className="w-full rounded-lg border border-[#E5EAF1] bg-white px-2.5 py-2 text-xs text-slate-900 dark:border-[#1E3557] dark:bg-[#091830] dark:text-white"
                >
                  <option value={1}>TW I</option>
                  <option value={2}>TW II</option>
                  <option value={3}>TW III</option>
                  <option value={4}>TW IV</option>
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">Tanggal Revisi</label>
                <input
                  type="date"
                  required
                  value={revTanggal}
                  onChange={(e) => setRevTanggal(e.target.value)}
                  className="font-mono-tabular w-full rounded-lg border border-[#E5EAF1] bg-white px-2 py-2 text-xs text-slate-900 dark:border-[#1E3557] dark:bg-[#091830] dark:text-white"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">Unit Kerja</label>
                <select
                  value={revUnitId}
                  onChange={(e) => setRevUnitId(e.target.value)}
                  className="w-full rounded-lg border border-[#E5EAF1] bg-white px-2 py-2 text-xs text-slate-900 dark:border-[#1E3557] dark:bg-[#091830] dark:text-white"
                >
                  {unit2List.map((u) => (
                    <option key={u.unitId} value={u.unitId}>
                      {u.kodeUnit}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-medium text-slate-700 dark:text-slate-300">
                Jenis Perubahan Revisi
              </label>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setRevJenisRevisi('Penambahan')}
                  className={`flex items-center justify-center gap-1.5 rounded-lg border px-3 py-2 text-xs font-semibold transition ${
                    revJenisRevisi === 'Penambahan'
                      ? 'border-emerald-500 bg-emerald-50 text-emerald-900 dark:border-emerald-500 dark:bg-emerald-950/50 dark:text-emerald-200'
                      : 'border-[#E5EAF1] bg-white text-slate-600 hover:bg-slate-50 dark:border-[#1E3557] dark:bg-[#091830] dark:text-slate-300'
                  }`}
                >
                  <PlusCircle className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
                  Penambahan Pagu (+)
                </button>
                <button
                  type="button"
                  onClick={() => setRevJenisRevisi('Pengurangan')}
                  className={`flex items-center justify-center gap-1.5 rounded-lg border px-3 py-2 text-xs font-semibold transition ${
                    revJenisRevisi === 'Pengurangan'
                      ? 'border-amber-500 bg-amber-50 text-amber-900 dark:border-amber-500 dark:bg-amber-950/50 dark:text-amber-200'
                      : 'border-[#E5EAF1] bg-white text-slate-600 hover:bg-slate-50 dark:border-[#1E3557] dark:bg-[#091830] dark:text-slate-300'
                  }`}
                >
                  <MinusCircle className="h-4 w-4 text-amber-600 dark:text-amber-400" />
                  Pengurangan / Efisiensi (−)
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">Jenis Belanja</label>
                <select
                  required
                  value={revJenisBelanja}
                  onChange={(e) => setRevJenisBelanja(e.target.value as JenisBelanjaKode)}
                  className="w-full rounded-lg border border-[#E5EAF1] bg-white px-3 py-2 text-xs text-slate-900 dark:border-[#1E3557] dark:bg-[#091830] dark:text-white"
                >
                  {JENIS_BELANJA_META.map((opt) => (
                    <option key={opt.kode} value={opt.kode}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Nominal Revisi (Rp)
                </label>
                <input
                  type="number"
                  required
                  min={1}
                  value={revNominal}
                  onChange={(e) => setRevNominal(Number(e.target.value))}
                  className="font-mono-tabular w-full rounded-lg border border-[#E5EAF1] bg-white px-3 py-2 text-xs text-slate-900 dark:border-[#1E3557] dark:bg-[#091830] dark:text-white"
                />
              </div>
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">Akun Belanja</label>
              <input
                type="text"
                required
                list="revisi-akun-options"
                value={revAkunBelanja}
                onChange={(e) => setRevAkunBelanja(e.target.value)}
                placeholder={selectedRevJenisMeta.placeholderAkun}
                className="w-full rounded-lg border border-[#E5EAF1] bg-white px-3 py-2 text-xs text-slate-900 dark:border-[#1E3557] dark:bg-[#091830] dark:text-white"
              />
              <datalist id="revisi-akun-options">
                {suggestedAkunOptions.map((akun) => (
                  <option key={akun} value={akun} />
                ))}
              </datalist>
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                Nama Kegiatan / Output (Opsional)
              </label>
              <input
                type="text"
                value={revUraian}
                onChange={(e) => setRevUraian(e.target.value)}
                placeholder="Contoh: Operasional Perkantoran & Pemeliharaan Gedung"
                className="w-full rounded-lg border border-[#E5EAF1] bg-white px-3 py-2 text-xs text-slate-900 dark:border-[#1E3557] dark:bg-[#091830] dark:text-white"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                Nomor Dokumen / SP DIPA Revisi (Opsional)
              </label>
              <input
                type="text"
                value={revNomorDokumen}
                onChange={(e) => setRevNomorDokumen(e.target.value)}
                placeholder="Contoh: SP DIPA-015.08.2.527012/2026 Rev.01"
                className="w-full rounded-lg border border-[#E5EAF1] bg-white px-3 py-2 text-xs text-slate-900 dark:border-[#1E3557] dark:bg-[#091830] dark:text-white"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                Keterangan / Dasar Revisi
              </label>
              <input
                type="text"
                required
                value={revKeterangan}
                onChange={(e) => setRevKeterangan(e.target.value)}
                placeholder="Contoh: Tambahan pagu pemeliharaan atau efisiensi perjalanan dinas"
                className="w-full rounded-lg border border-[#E5EAF1] bg-white px-3 py-2 text-xs text-slate-900 dark:border-[#1E3557] dark:bg-[#091830] dark:text-white"
              />
            </div>

            <div className="rounded-lg border border-[#E5EAF1] bg-[#F8FAFC] p-3 text-[11px] dark:border-[#1E3557] dark:bg-[#091830]">
              <p className="font-semibold text-slate-800 dark:text-slate-200">
                Simulasi Dampak pada TW {TRIWULAN_ROMAN[revTriwulan]} ({revUnitId} · Jenis {revJenisBelanja})
              </p>
              <div className="mt-1.5 space-y-1">
                <div className="flex justify-between gap-2">
                  <span className="text-slate-500 dark:text-slate-400">Pagu Berjalan Sebelum Revisi</span>
                  <span className="font-mono-tabular text-slate-700 dark:text-slate-300">
                    {formatRupiah(revisiSimulation.paguBerjalanSebelum)}
                  </span>
                </div>
                <div className="flex justify-between gap-2">
                  <span className="text-slate-500 dark:text-slate-400">Dampak Revisi</span>
                  <span
                    className={`font-mono-tabular font-semibold ${
                      revisiSimulation.delta < 0
                        ? 'text-amber-700 dark:text-amber-300'
                        : 'text-emerald-700 dark:text-emerald-400'
                    }`}
                  >
                    {revisiSimulation.delta < 0 ? '−' : '+'}
                    {formatRupiah(Math.abs(revisiSimulation.delta))}
                  </span>
                </div>
                <div className="flex justify-between gap-2 border-t border-[#E5EAF1] pt-1 dark:border-[#1E3557]">
                  <span className="font-medium text-slate-700 dark:text-slate-200">Pagu Berjalan Setelah Revisi</span>
                  <span
                    className={`font-mono-tabular font-bold ${
                      revisiSimulation.paguBerjalanSesudah < 0
                        ? 'text-rose-600 dark:text-rose-400'
                        : 'text-slate-900 dark:text-white'
                    }`}
                  >
                    {formatRupiah(revisiSimulation.paguBerjalanSesudah)}
                  </span>
                </div>
                <div className="flex justify-between gap-2">
                  <span className="text-slate-500 dark:text-slate-400">Pagu Efektif Setelah Revisi</span>
                  <span className="font-mono-tabular font-semibold text-pintu-ink dark:text-pintu-accent-dark">
                    {formatRupiah(revisiSimulation.paguEfektifSesudah)}
                  </span>
                </div>
              </div>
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
                disabled={submitting}
                className="rounded-lg bg-pintu-primary px-4 py-2 text-xs font-semibold text-pintu-on-primary hover:bg-pintu-secondary disabled:opacity-50"
              >
                Simpan Revisi
              </button>
            </div>
          </form>
        ) : (
          <form onSubmit={handleSaveRealisasi} className="space-y-3.5">
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                Referensi Rencana / Pagu Belanja
              </label>
              <select
                required
                value={rencanaId}
                onChange={(e) => handleSelectReferensiRencana(e.target.value)}
                className="w-full rounded-lg border border-[#E5EAF1] bg-white px-3 py-2 text-xs text-slate-900 dark:border-[#1E3557] dark:bg-[#091830] dark:text-white"
              >
                <option value="">-- Pilih Uraian Kegiatan / Output --</option>
                {rencanaId && !realisasiReferenceOptions.some((r) => r.id === rencanaId) && (
                  <option value={rencanaId}>{realisasiAkunBelanja || rencanaId} (Referensi tersimpan)</option>
                )}
                {realisasiReferenceOptions.map((r) => {
                  const unitCode = snapshot.unitKerja.find((u) => u.unitId === r.unitId)?.kodeUnit || r.unitId;
                  return (
                    <option key={r.id} value={r.id}>
                      {r.uraian} ({unitCode} · {r.sourceTag})
                    </option>
                  );
                })}
              </select>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">Jenis Belanja</label>
                <input
                  type="text"
                  readOnly
                  value={realisasiJenisBelanja}
                  placeholder="Terisi otomatis dari rencana belanja"
                  className="w-full rounded-lg border border-[#E5EAF1] bg-[#F3F5F9] px-3 py-2 text-xs font-medium text-slate-700 dark:border-[#1E3557] dark:bg-[#091830]/70 dark:text-slate-200"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">Akun Belanja</label>
                <input
                  type="text"
                  readOnly
                  value={realisasiAkunBelanja}
                  placeholder="Terisi otomatis dari rencana belanja"
                  className="w-full rounded-lg border border-[#E5EAF1] bg-[#F3F5F9] px-3 py-2 text-xs font-medium text-slate-700 dark:border-[#1E3557] dark:bg-[#091830]/70 dark:text-slate-200"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Triwulan Realisasi
                </label>
                <select
                  value={realisasiTriwulan}
                  onChange={(e) => setRealisasiTriwulan(Number(e.target.value) as 1 | 2 | 3 | 4)}
                  className="w-full rounded-lg border border-[#E5EAF1] bg-white px-2.5 py-2 text-xs text-slate-900 dark:border-[#1E3557] dark:bg-[#091830] dark:text-white"
                >
                  <option value={1}>Triwulan I</option>
                  <option value={2}>Triwulan II</option>
                  <option value={3}>Triwulan III</option>
                  <option value={4}>Triwulan IV</option>
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Bulan (1–12)
                </label>
                <input
                  type="number"
                  min={1}
                  max={12}
                  value={bulan}
                  onChange={(e) => handleBulanChange(Number(e.target.value))}
                  className="font-mono-tabular w-full rounded-lg border border-[#E5EAF1] bg-white px-3 py-2 text-xs text-slate-900 dark:border-[#1E3557] dark:bg-[#091830] dark:text-white"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Nominal Realisasi (Rp)
                </label>
                <input
                  type="number"
                  required
                  min={1}
                  value={nominalRealisasi}
                  onChange={(e) => setNominalRealisasi(Number(e.target.value))}
                  className="font-mono-tabular w-full rounded-lg border border-[#E5EAF1] bg-white px-3 py-2 text-xs text-slate-900 dark:border-[#1E3557] dark:bg-[#091830] dark:text-white"
                />
              </div>
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                Keterangan Realisasi
              </label>
              <input
                type="text"
                required
                value={keterangan}
                onChange={(e) => setKeterangan(e.target.value)}
                placeholder="Contoh: Pembayaran SP2D LS / UP bulan berjalan"
                className="w-full rounded-lg border border-[#E5EAF1] bg-white px-3 py-2 text-sm text-slate-900 dark:border-[#1E3557] dark:bg-[#091830] dark:text-white"
              />
            </div>
            <div className="flex justify-end gap-2 border-t border-[#E5EAF1] pt-3 dark:border-[#1E3557]">
              <button
                type="button"
                onClick={() => {
                  setFormOpen(false);
                  setEditingRealisasiId(null);
                }}
                className="rounded-lg border border-[#E5EAF1] px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-[#1E3557] dark:text-slate-200 dark:hover:bg-slate-800"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={submitting}
                className="rounded-lg bg-pintu-primary px-4 py-2 text-xs font-semibold text-pintu-on-primary hover:bg-pintu-secondary disabled:opacity-50"
              >
                {submitting ? 'Menyimpan...' : editingRealisasiId ? 'Simpan Perubahan' : 'Simpan Realisasi'}
              </button>
            </div>
          </form>
        )}
      </ModalShell>

      <ModalShell
        open={pokOpen}
        onClose={() => setPokOpen(false)}
        title="Unggah File POK (PDF SAKTI / Excel / CSV) — Impor Massal Pagu & Pagu Revisi"
        maxWidthClass="max-w-5xl"
      >
        <div className="space-y-4">
          {/* 1. Target Perekaman */}
          <div className={`grid grid-cols-1 gap-3 ${canManageKeuangan ? 'sm:grid-cols-2' : ''}`}>
            <button
              type="button"
              onClick={() => {
                setPokImportMode('rencana');
                setPokTriwulan(1);
                if (pokFileBuffer) void reparsePokFile({ importMode: 'rencana' });
              }}
              className={`flex items-start gap-2.5 rounded-xl border p-3 text-left transition ${
                pokImportMode === 'rencana'
                  ? 'border-pintu-primary bg-pintu-primary/5 dark:border-pintu-accent dark:bg-pintu-accent/10'
                  : 'border-[#E5EAF1] bg-white hover:bg-slate-50 dark:border-[#1E3557] dark:bg-[#091830]'
              }`}
            >
              <FileSpreadsheet className="mt-0.5 h-4 w-4 shrink-0 text-pintu-ink dark:text-pintu-accent-dark" />
              <div>
                <p className="text-xs font-bold text-slate-900 dark:text-white">
                  Rekam Pagu Awal / Rencana Belanja
                </p>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  File PDF FA Detail 16 dimasukkan ke tabel Daftar Pagu Belanja; Excel/CSV ke Rencana Belanja.
                </p>
              </div>
            </button>

            {canManageKeuangan && (
              <button
                type="button"
                onClick={() => {
                  setPokImportMode('revisi');
                  if (pokFileBuffer) void reparsePokFile({ importMode: 'revisi' });
                }}
                className={`flex items-start gap-2.5 rounded-xl border p-3 text-left transition ${
                  pokImportMode === 'revisi'
                    ? 'border-pintu-primary bg-pintu-primary/5 dark:border-pintu-accent dark:bg-pintu-accent/10'
                    : 'border-[#E5EAF1] bg-white hover:bg-slate-50 dark:border-[#1E3557] dark:bg-[#091830]'
                }`}
              >
                <ArrowLeftRight className="mt-0.5 h-4 w-4 shrink-0 text-pintu-ink dark:text-pintu-accent-dark" />
                <div>
                  <p className="text-xs font-bold text-slate-900 dark:text-white">
                    Rekam Pagu Revisi (+/-) per Triwulan
                  </p>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    Menghitung selisih Pagu Revisi vs Pagu Awal (atau nilai selisih langsung) lalu mencatat revisi (+/-).
                  </p>
                </div>
              </button>
            )}
          </div>

          {/* 2. Parameter Umum */}
          <div className="grid grid-cols-2 gap-3 rounded-xl border border-[#E5EAF1] bg-[#F8FAFC] p-3.5 sm:grid-cols-4 dark:border-[#1E3557] dark:bg-[#091830]">
            <div>
              <label className="mb-1 block text-[11px] font-medium text-slate-600 dark:text-slate-300">
                Tahun Anggaran
              </label>
              <input
                type="number"
                value={pokTahun}
                onChange={(e) => {
                  const yr = Number(e.target.value) || currentYear;
                  setPokTahun(yr);
                  if (pokFileBuffer) void reparsePokFile({ tahun: yr });
                }}
                className="font-mono-tabular w-full rounded-lg border border-[#E5EAF1] bg-white px-2.5 py-1.5 text-xs text-slate-900 dark:border-[#1E3557] dark:bg-[#0C1E3A] dark:text-white"
              />
            </div>

            <div>
              <label className="mb-1 block text-[11px] font-medium text-slate-600 dark:text-slate-300">
                Triwulan Target
              </label>
              <select
                value={pokTriwulan}
                onChange={(e) => setPokTriwulan(Number(e.target.value) as 1 | 2 | 3 | 4)}
                className="w-full rounded-lg border border-[#E5EAF1] bg-white px-2.5 py-1.5 text-xs text-slate-900 dark:border-[#1E3557] dark:bg-[#0C1E3A] dark:text-white"
              >
                <option value={1}>Triwulan I</option>
                <option value={2}>Triwulan II</option>
                <option value={3}>Triwulan III</option>
                <option value={4}>Triwulan IV</option>
              </select>
            </div>

            <div>
              <label className="mb-1 block text-[11px] font-medium text-slate-600 dark:text-slate-300">
                Unit Kerja Default (jika tidak ada di file)
              </label>
              <select
                value={pokDefaultUnitId}
                onChange={(e) => {
                  const u = e.target.value;
                  setPokDefaultUnitId(u);
                  if (pokFileBuffer) void reparsePokFile({ defaultUnitId: u });
                }}
                className="w-full rounded-lg border border-[#E5EAF1] bg-white px-2.5 py-1.5 text-xs text-slate-900 dark:border-[#1E3557] dark:bg-[#0C1E3A] dark:text-white"
              >
                {unit2List.map((u) => (
                  <option key={u.unitId} value={u.unitId}>
                    {u.kodeUnit} — {u.namaUnit}
                  </option>
                ))}
              </select>
            </div>

            {pokImportMode === 'rencana' ? (
              <div>
                <label className="mb-1 block text-[11px] font-medium text-slate-600 dark:text-slate-300">
                  Target Realisasi Default (%)
                </label>
                <input
                  type="number"
                  min={1}
                  max={100}
                  value={pokTargetPct}
                  onChange={(e) => {
                    const pct = Number(e.target.value) || 100;
                    setPokTargetPct(pct);
                    if (pokFileBuffer) void reparsePokFile({ targetPct: pct });
                  }}
                  className="font-mono-tabular w-full rounded-lg border border-[#E5EAF1] bg-white px-2.5 py-1.5 text-xs text-slate-900 dark:border-[#1E3557] dark:bg-[#0C1E3A] dark:text-white"
                />
              </div>
            ) : (
              <div>
                <label className="mb-1 block text-[11px] font-medium text-slate-600 dark:text-slate-300">
                  Tanggal Revisi
                </label>
                <input
                  type="date"
                  value={pokTanggalRevisi}
                  onChange={(e) => setPokTanggalRevisi(e.target.value)}
                  className="font-mono-tabular w-full rounded-lg border border-[#E5EAF1] bg-white px-2.5 py-1.5 text-xs text-slate-900 dark:border-[#1E3557] dark:bg-[#0C1E3A] dark:text-white"
                />
              </div>
            )}

            {pokImportMode === 'rencana' ? (
              <div className="col-span-2 sm:col-span-4">
                <label className="mb-1 block text-[11px] font-medium text-slate-600 dark:text-slate-300">
                  Penanganan Duplikat (Akun &amp; Kegiatan Sama pada Tahun/TW/Unit yang Sama)
                </label>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => setPokDuplicateStrategy('upsert')}
                    className={`rounded-lg px-3 py-1.5 text-[11px] font-medium transition ${
                      pokDuplicateStrategy === 'upsert'
                        ? 'bg-pintu-primary text-pintu-on-primary'
                        : 'border border-[#E5EAF1] bg-white text-slate-700 dark:border-[#1E3557] dark:bg-[#0C1E3A] dark:text-slate-200'
                    }`}
                  >
                    Perbarui Otomatis jika Sudah Ada (Cegah Duplikat)
                  </button>
                  <button
                    type="button"
                    onClick={() => setPokDuplicateStrategy('append')}
                    className={`rounded-lg px-3 py-1.5 text-[11px] font-medium transition ${
                      pokDuplicateStrategy === 'append'
                        ? 'bg-pintu-primary text-pintu-on-primary'
                        : 'border border-[#E5EAF1] bg-white text-slate-700 dark:border-[#1E3557] dark:bg-[#0C1E3A] dark:text-slate-200'
                    }`}
                  >
                    Tambahkan Semua Sebagai Baris Baru
                  </button>
                </div>
              </div>
            ) : (
              <>
                <div className="col-span-2">
                  <label className="mb-1 block text-[11px] font-medium text-slate-600 dark:text-slate-300">
                    Metode Pembacaan Nominal Revisi pada File POK
                  </label>
                  <select
                    value={pokRevisiInterpretMode}
                    onChange={(e) => {
                      const m = e.target.value as PokRevisiInterpretMode;
                      setPokRevisiInterpretMode(m);
                      if (pokFileBuffer) void reparsePokFile({ revisiInterpretMode: m });
                    }}
                    className="w-full rounded-lg border border-[#E5EAF1] bg-white px-2.5 py-1.5 text-xs text-slate-900 dark:border-[#1E3557] dark:bg-[#0C1E3A] dark:text-white"
                  >
                    <option value="compare-pagu">
                      Bandingkan Pagu Revisi vs Pagu Awal (Hitung Selisih + / − Otomatis)
                    </option>
                    <option value="direct-delta">
                      Nilai pada Kolom File adalah Nominal Selisih Revisi Langsung (+ / −)
                    </option>
                  </select>
                </div>
                <div className="col-span-2">
                  <label className="mb-1 block text-[11px] font-medium text-slate-600 dark:text-slate-300">
                    Nomor Dokumen / SP DIPA Revisi (Opsional)
                  </label>
                  <input
                    type="text"
                    value={pokNomorDokumen}
                    onChange={(e) => setPokNomorDokumen(e.target.value)}
                    placeholder="Contoh: SP DIPA-015.08.2.527012/2026 Rev.02"
                    className="w-full rounded-lg border border-[#E5EAF1] bg-white px-2.5 py-1.5 text-xs text-slate-900 dark:border-[#1E3557] dark:bg-[#0C1E3A] dark:text-white"
                  />
                </div>
              </>
            )}
          </div>

          {/* 3. Upload File & Template */}
          <div className="flex flex-col gap-3 rounded-xl border border-dashed border-[#CBD5E1] bg-white p-4 sm:flex-row sm:items-center sm:justify-between dark:border-[#2A4A77] dark:bg-[#0C1E3A]">
            <div className="space-y-1">
              <p className="text-xs font-semibold text-slate-900 dark:text-white">
                Pilih File POK (.pdf, .xlsx, .xls, atau .csv)
              </p>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Mendukung langsung PDF <strong>Laporan Ketersediaan Dana Detail / FA Detail 16 Segmen (SAKTI)</strong> maupun file Excel/CSV POK dengan kolom Nama Kegiatan, Akun, dan Pagu/Pagu Revisi.
              </p>
              <div className="flex flex-wrap items-center gap-2 pt-1">
                <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-pintu-primary px-3.5 py-1.5 text-xs font-semibold text-pintu-on-primary hover:bg-pintu-secondary">
                  <Upload className="h-3.5 w-3.5 text-pintu-accent" />
                  {pokParsing ? 'Membaca file...' : pokFileName ? 'Ganti File POK' : 'Pilih File POK'}
                  <input
                    type="file"
                    accept=".pdf,.xlsx,.xls,.csv,.tsv"
                    className="hidden"
                    onChange={(e) => {
                      void handlePokFileSelect(e.target.files?.[0]);
                      e.target.value = '';
                    }}
                  />
                </label>
                {pokFileName && (
                  <span className="rounded-md bg-slate-100 px-2.5 py-1 text-[11px] font-medium text-slate-700 dark:bg-[#091830] dark:text-slate-200">
                    {pokFileName}
                  </span>
                )}
                {pokParseResult && pokParseResult.sheetNames.length > 1 && (
                  <select
                    aria-label="Pilih Sheet Excel"
                    value={pokSheetName}
                    onChange={(e) => {
                      const nextSheet = e.target.value;
                      setPokSheetName(nextSheet);
                      void reparsePokFile({ sheetName: nextSheet });
                    }}
                    className="rounded-lg border border-[#E5EAF1] bg-white px-2.5 py-1 text-[11px] text-slate-800 dark:border-[#1E3557] dark:bg-[#091830] dark:text-white"
                  >
                    {pokParseResult.sheetNames.map((s) => (
                      <option key={s} value={s}>
                        Sheet: {s}
                      </option>
                    ))}
                  </select>
                )}
              </div>
            </div>

            <div className="flex shrink-0 flex-wrap gap-2">
              <button
                type="button"
                onClick={() => handleDownloadPokTemplate('xlsx')}
                className="inline-flex items-center gap-1.5 rounded-lg border border-[#E5EAF1] px-3 py-1.5 text-[11px] font-medium text-slate-700 hover:bg-slate-50 dark:border-[#1E3557] dark:text-slate-200 dark:hover:bg-slate-800"
              >
                <Download className="h-3.5 w-3.5" />
                Template .XLSX
              </button>
              <button
                type="button"
                onClick={() => handleDownloadPokTemplate('csv')}
                className="inline-flex items-center gap-1.5 rounded-lg border border-[#E5EAF1] px-3 py-1.5 text-[11px] font-medium text-slate-700 hover:bg-slate-50 dark:border-[#1E3557] dark:text-slate-200 dark:hover:bg-slate-800"
              >
                <Download className="h-3.5 w-3.5" />
                Template .CSV
              </button>
            </div>
          </div>

          {pokParseError && (
            <div className="flex items-start gap-2 rounded-lg border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-800 dark:border-rose-800/60 dark:bg-rose-950/40 dark:text-rose-200">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{pokParseError}</span>
            </div>
          )}

          {/* 4. Pratinjau Hasil Pembacaan */}
          {pokParseResult && (
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#E5EAF1] bg-[#F8FAFC] px-3.5 py-2.5 text-[11px] dark:border-[#1E3557] dark:bg-[#091830]">
                <div className="flex flex-wrap items-center gap-2 text-slate-600 dark:text-slate-300">
                  <span className="font-semibold text-slate-800 dark:text-white">
                    {pokParseResult.sheetName.startsWith('PDF')
                      ? `${pokParseResult.sheetName}:`
                      : `Header Baris #${pokParseResult.headerRowIndex}:`}
                  </span>
                  {pokParseResult.detectedMeta && (
                    <span className="rounded bg-pintu-primary/10 px-2 py-0.5 font-medium text-pintu-ink dark:bg-pintu-accent/20 dark:text-pintu-accent-dark">
                      {pokParseResult.detectedMeta}
                    </span>
                  )}
                  {pokParseResult.detectedColumns.uraian && (
                    <span className="rounded bg-white px-2 py-0.5 dark:bg-[#0C1E3A]">
                      Kegiatan: <strong>{pokParseResult.detectedColumns.uraian}</strong>
                    </span>
                  )}
                  {pokParseResult.detectedColumns.akun && (
                    <span className="rounded bg-white px-2 py-0.5 dark:bg-[#0C1E3A]">
                      Akun: <strong>{pokParseResult.detectedColumns.akun}</strong>
                    </span>
                  )}
                  {pokParseResult.detectedColumns.paguAwal && (
                    <span className="rounded bg-white px-2 py-0.5 dark:bg-[#0C1E3A]">
                      Pagu: <strong>{pokParseResult.detectedColumns.paguAwal}</strong>
                    </span>
                  )}
                  {pokParseResult.detectedColumns.paguRevisi && (
                    <span className="rounded bg-white px-2 py-0.5 dark:bg-[#0C1E3A]">
                      Pagu Revisi: <strong>{pokParseResult.detectedColumns.paguRevisi}</strong>
                    </span>
                  )}
                  <button
                    type="button"
                    onClick={handleApplyDefaultUnitToAllPokRows}
                    className="rounded border border-[#E5EAF1] bg-white px-2 py-0.5 text-[10px] font-semibold text-slate-700 hover:bg-slate-100 dark:border-[#1E3557] dark:bg-[#0C1E3A] dark:text-slate-200 dark:hover:bg-slate-800"
                  >
                    Terapkan Unit Default ke Semua
                  </button>
                </div>

                <div className="font-mono-tabular flex flex-wrap items-center gap-3">
                  <span className="inline-flex items-center gap-1 font-semibold text-emerald-700 dark:text-emerald-400">
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    {pokSummaryStats.selectedCount} / {pokSummaryStats.validCount} siap impor
                  </span>
                  {pokSummaryStats.skippedCount > 0 && (
                    <span className="text-slate-500 dark:text-slate-400">
                      ({pokSummaryStats.skippedCount} dilewati)
                    </span>
                  )}
                  {pokImportMode === 'rencana' ? (
                    <span className="font-bold text-slate-900 dark:text-white">
                      Total: {formatRupiah(pokSummaryStats.totalPagu)}
                    </span>
                  ) : (
                    <span
                      className={`font-bold ${
                        pokSummaryStats.netRevisi < 0
                          ? 'text-amber-700 dark:text-amber-300'
                          : 'text-emerald-700 dark:text-emerald-400'
                      }`}
                    >
                      Neto Revisi: {pokSummaryStats.netRevisi < 0 ? '−' : '+'}
                      {formatRupiah(Math.abs(pokSummaryStats.netRevisi))}
                    </span>
                  )}
                </div>
              </div>

              <div className="max-h-72 overflow-auto rounded-xl border border-[#E5EAF1] dark:border-[#1E3557]">
                <table className="w-full text-left text-[11px]">
                  <thead className="sticky top-0 bg-[#F3F5F9] text-slate-600 dark:bg-[#091830] dark:text-slate-300">
                    <tr>
                      <th className="px-3 py-2">
                        <input
                          type="checkbox"
                          aria-label="Pilih semua baris valid"
                          checked={
                            pokSummaryStats.validCount > 0 &&
                            pokSummaryStats.selectedCount === pokSummaryStats.validCount
                          }
                          onChange={(e) => handleToggleAllPokValid(e.target.checked)}
                        />
                      </th>
                      <th className="px-2 py-2 font-medium">Unit</th>
                      <th className="px-2 py-2 font-medium">Akun &amp; Jenis</th>
                      <th className="px-2 py-2 font-medium">Nama Kegiatan / Output</th>
                      {pokImportMode === 'rencana' ? (
                        <>
                          <th className="px-2 py-2 text-right font-medium">Pagu (Rp)</th>
                          <th className="px-2 py-2 text-right font-medium">Target TW</th>
                        </>
                      ) : (
                        <>
                          <th className="px-2 py-2 text-right font-medium">Pagu Awal</th>
                          <th className="px-2 py-2 text-right font-medium">Pagu Revisi</th>
                          <th className="px-2 py-2 text-right font-medium">Selisih (+/-)</th>
                        </>
                      )}
                      <th className="px-3 py-2 font-medium">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E5EAF1] bg-white dark:divide-[#1E3557] dark:bg-[#0C1E3A]">
                    {pokRows.length === 0 ? (
                      <tr>
                        <td
                          colSpan={pokImportMode === 'rencana' ? 7 : 8}
                          className="px-3 py-6 text-center text-slate-500 dark:text-slate-400"
                        >
                          Tidak ada baris akun belanja yang ditemukan pada sheet ini.
                        </td>
                      </tr>
                    ) : (
                      pokRows.map((row) => (
                        <tr
                          key={row.rowNumber}
                          className={
                            row.valid
                              ? 'hover:bg-slate-50/70 dark:hover:bg-slate-800/40'
                              : 'bg-slate-50/70 opacity-65 dark:bg-[#091830]/60'
                          }
                        >
                          <td className="px-3 py-2 align-top">
                            <input
                              type="checkbox"
                              disabled={!row.valid}
                              checked={row.selected}
                              onChange={() => handleTogglePokRow(row.rowNumber)}
                            />
                          </td>
                          <td className="px-2 py-2 align-top">
                            <select
                              aria-label={`Unit kerja baris ${row.rowNumber}`}
                              value={row.unitId}
                              onChange={(e) => handleChangePokRowUnit(row.rowNumber, e.target.value)}
                              className="rounded border border-[#E5EAF1] bg-white px-1.5 py-0.5 text-[10px] font-medium text-slate-800 dark:border-[#1E3557] dark:bg-[#091830] dark:text-slate-200"
                            >
                              {unit2List.map((u) => (
                                <option key={u.unitId} value={u.unitId}>
                                  {u.kodeUnit}
                                </option>
                              ))}
                            </select>
                          </td>
                          <td className="px-2 py-2 align-top">
                            <span className="inline-block rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-semibold text-pintu-ink dark:bg-[#091830] dark:text-pintu-accent-dark">
                              {row.jenisBelanja}
                            </span>
                            <p className="mt-0.5 font-medium text-slate-900 dark:text-white">{row.akunBelanja}</p>
                          </td>
                          <td className="max-w-xs px-2 py-2 align-top text-slate-700 dark:text-slate-200">
                            {row.uraian}
                          </td>
                          {pokImportMode === 'rencana' ? (
                            <>
                              <td className="font-mono-tabular px-2 py-2 text-right align-top font-semibold text-slate-900 dark:text-white">
                                {formatRupiah(row.paguAwal)}
                              </td>
                              <td className="font-mono-tabular px-2 py-2 text-right align-top text-slate-600 dark:text-slate-300">
                                {formatRupiah(row.targetRealisasi)}
                              </td>
                            </>
                          ) : (
                            <>
                              <td className="font-mono-tabular px-2 py-2 text-right align-top text-slate-600 dark:text-slate-300">
                                {formatRupiah(row.paguAwal)}
                              </td>
                              <td className="font-mono-tabular px-2 py-2 text-right align-top text-slate-900 dark:text-white">
                                {formatRupiah(row.paguRevisi)}
                              </td>
                              <td
                                className={`font-mono-tabular px-2 py-2 text-right align-top font-semibold ${
                                  !row.valid
                                    ? 'text-slate-600 dark:text-slate-400'
                                    : row.jenisRevisi === 'Pengurangan'
                                      ? 'text-amber-700 dark:text-amber-300'
                                      : 'text-emerald-700 dark:text-emerald-400'
                                }`}
                              >
                                {row.valid
                                  ? `${row.jenisRevisi === 'Pengurangan' ? '−' : '+'}${formatRupiah(row.nominalRevisi)}`
                                  : 'Rp 0'}
                              </td>
                            </>
                          )}
                          <td className="px-3 py-2 align-top text-slate-500 dark:text-slate-400">
                            {row.statusNote}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          <div className="flex justify-end gap-2 border-t border-[#E5EAF1] pt-3 dark:border-[#1E3557]">
            <button
              type="button"
              onClick={() => setPokOpen(false)}
              className="rounded-lg border border-[#E5EAF1] px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-[#1E3557] dark:text-slate-200 dark:hover:bg-slate-800"
            >
              Batal
            </button>
            <button
              type="button"
              disabled={pokSubmitting || pokSummaryStats.selectedCount === 0}
              onClick={() => void handleSubmitPokImport()}
              className="inline-flex items-center gap-1.5 rounded-lg bg-pintu-primary px-4 py-2 text-xs font-semibold text-pintu-on-primary hover:bg-pintu-secondary disabled:opacity-50"
            >
              <Upload className="h-3.5 w-3.5 text-pintu-accent" />
              {pokSubmitting
                ? 'Menyimpan...'
                : `Impor ${pokSummaryStats.selectedCount} Data ${pokImportMode === 'rencana' ? 'Rencana POK' : 'Revisi POK'}`}
            </button>
          </div>
        </div>
      </ModalShell>

      <ModalShell
        open={Boolean(editUnitTarget)}
        onClose={() => setEditUnitTarget(null)}
        title="Edit Unit Kerja Rencana Belanja"
        subtitle="Penyesuaian unit kerja pemilik anggaran (khusus Pelaksana Keuangan)"
        maxWidthClass="max-w-md"
      >
        {editUnitTarget && (
          <form onSubmit={handleSaveEditRencanaUnit} className="space-y-4">
            <div className="space-y-1.5 rounded-xl border border-[#E5EAF1] bg-[#F3F5F9] p-3.5 text-xs dark:border-[#1E3557] dark:bg-[#091830]">
              <p className="font-mono-tabular font-semibold text-slate-700 dark:text-slate-200">
                {editUnitTarget.tahun} ·{' '}
                {editUnitTarget.bulan
                  ? `${formatBulanNama(editUnitTarget.bulan)} (TW ${editUnitTarget.triwulan})`
                  : `TW ${editUnitTarget.triwulan}${editUnitTarget.rencanaId.startsWith('RNC-POK-') ? ' (POK)' : ''}`}
              </p>
              <p className="font-semibold text-slate-900 dark:text-white">{editUnitTarget.akunBelanja}</p>
              {editUnitTarget.uraian && (
                <p className="text-[11px] text-slate-600 dark:text-slate-300">{editUnitTarget.uraian}</p>
              )}
              <p className="font-mono-tabular text-[11px] font-semibold text-pintu-ink dark:text-pintu-accent-dark">
                Pagu: {formatRupiah(editUnitTarget.pagu)}
              </p>
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                Unit Kerja Pimpinan Tingkat 2
              </label>
              <select
                required
                value={editUnitId}
                onChange={(e) => setEditUnitId(e.target.value)}
                className="w-full rounded-lg border border-[#E5EAF1] bg-white px-3 py-2 text-sm text-slate-900 dark:border-[#1E3557] dark:bg-[#091830] dark:text-white"
              >
                {unit2List.map((u) => (
                  <option key={u.unitId} value={u.unitId}>
                    {u.kodeUnit} — {u.namaUnit}
                  </option>
                ))}
                {!unit2List.some((u) => u.unitId === editUnitTarget.unitId) && (
                  <option value={editUnitTarget.unitId}>{editUnitTarget.unitId}</option>
                )}
              </select>
              <p className="mt-1.5 text-[11px] text-slate-500 dark:text-slate-400">
                Transaksi realisasi yang terhubung ke rencana belanja ini akan otomatis mengikuti unit kerja baru.
              </p>
            </div>

            <div className="flex justify-end gap-2 border-t border-[#E5EAF1] pt-3 dark:border-[#1E3557]">
              <button
                type="button"
                onClick={() => setEditUnitTarget(null)}
                className="rounded-lg border border-[#E5EAF1] px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-[#1E3557] dark:text-slate-200 dark:hover:bg-slate-800"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={editUnitSubmitting || !editUnitId || editUnitId === editUnitTarget.unitId}
                className="rounded-lg bg-pintu-primary px-4 py-2 text-xs font-semibold text-pintu-on-primary hover:bg-pintu-secondary disabled:opacity-50"
              >
                {editUnitSubmitting ? 'Menyimpan...' : 'Simpan Unit Kerja'}
              </button>
            </div>
          </form>
        )}
      </ModalShell>

      <ModalShell
        open={Boolean(deleteTarget)}
        onClose={() => {
          if (!deletingRecord) setDeleteTarget(null);
        }}
        title={
          deleteTarget?.kind === 'rencana'
            ? 'Konfirmasi Hapus Rencana Belanja'
            : 'Konfirmasi Hapus Realisasi Belanja'
        }
        subtitle="Data yang dihapus tidak dapat dikembalikan."
        maxWidthClass="max-w-md"
      >
        {deleteTarget && (
          <div className="space-y-4">
            <div className="space-y-1.5 rounded-xl border border-rose-200 bg-rose-50/70 p-3.5 text-xs dark:border-rose-800/60 dark:bg-rose-950/30">
              <p className="font-semibold text-slate-900 dark:text-white">{deleteTarget.title}</p>
              <p className="text-[11px] text-slate-600 dark:text-slate-300">{deleteTarget.subtitle}</p>
              <p className="font-mono-tabular text-[11px] font-bold text-rose-700 dark:text-rose-300">
                Nominal: {formatRupiah(deleteTarget.amount)}
              </p>
            </div>
            <div className="flex justify-end gap-2 border-t border-[#E5EAF1] pt-3 dark:border-[#1E3557]">
              <button
                type="button"
                disabled={deletingRecord}
                onClick={() => setDeleteTarget(null)}
                className="rounded-lg border border-[#E5EAF1] px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50 dark:border-[#1E3557] dark:text-slate-200 dark:hover:bg-slate-800"
              >
                Batal
              </button>
              <button
                type="button"
                disabled={deletingRecord}
                onClick={() => void handleConfirmDeleteRecord()}
                className="rounded-lg bg-rose-600 px-4 py-2 text-xs font-semibold text-white hover:bg-rose-700 disabled:opacity-50"
              >
                {deletingRecord ? 'Menghapus...' : 'Ya, Hapus Data'}
              </button>
            </div>
          </div>
        )}
      </ModalShell>

      <ModalShell
        open={realisasiFaOpen}
        onClose={() => {
          if (!realisasiFaSubmitting) setRealisasiFaOpen(false);
        }}
        title="Rekam Realisasi Belanja via PDF FA Detail"
        subtitle="Ambil akun, uraian kegiatan/subkomponen, dan realisasi bulanan dari kolom Periode Ini (nilai > Rp 0)"
        maxWidthClass="max-w-5xl"
      >
        <div className="space-y-4">
          <div className="flex items-start gap-2.5 rounded-xl border border-[#E5EAF1] bg-[#F8FAFC] px-3.5 py-2.5 text-[11px] text-slate-600 dark:border-[#1E3557] dark:bg-[#091830] dark:text-slate-300">
            <Info className="mt-0.5 h-4 w-4 shrink-0 text-pintu-ink dark:text-pintu-accent-dark" />
            <p className="leading-relaxed">
              Aplikasi membaca nominal pada kolom <strong>Periode Ini</strong> (hanya akun bernilai{' '}
              <strong>&gt; Rp 0</strong>) di level <strong>Akun + Kegiatan/SubKomponen</strong> dan merangkum rincian
              item positif di kolom <strong>Keterangan</strong>. Mengunggah ulang pada{' '}
              <strong>Tahun &amp; Bulan yang sama</strong> akan menggantikan batch impor FA Detail bulan tersebut
              tanpa menghapus catatan manual.
            </p>
          </div>

          <div className="grid grid-cols-1 gap-3 rounded-xl border border-[#E5EAF1] bg-[#FAFBFD] p-3.5 sm:grid-cols-3 dark:border-[#1E3557] dark:bg-[#091830]">
            <div>
              <label className="mb-1 block text-[11px] font-medium text-slate-600 dark:text-slate-300">
                Tahun Anggaran
              </label>
              <input
                type="number"
                min={2000}
                max={2100}
                value={realisasiFaTahun}
                onChange={(e) => {
                  const yr = Number(e.target.value) || currentYear;
                  setRealisasiFaTahun(yr);
                  if (realisasiFaFileBuffer) void reparseRealisasiFaFile({ tahun: yr });
                }}
                className="font-mono-tabular min-h-[44px] w-full rounded-lg border border-[#E5EAF1] bg-white px-3 py-2 text-sm text-slate-900 sm:min-h-[36px] sm:px-2.5 sm:py-1.5 sm:text-xs dark:border-[#1E3557] dark:bg-[#0C1E3A] dark:text-white"
              />
            </div>

            <div>
              <label className="mb-1 block text-[11px] font-medium text-slate-600 dark:text-slate-300">
                Bulan Realisasi (Periode Ini)
              </label>
              <select
                value={realisasiFaBulan}
                onChange={(e) => setRealisasiFaBulan(Number(e.target.value) || 1)}
                className="min-h-[44px] w-full rounded-lg border border-[#E5EAF1] bg-white px-3 py-2 text-sm text-slate-900 sm:min-h-[36px] sm:px-2.5 sm:py-1.5 sm:text-xs dark:border-[#1E3557] dark:bg-[#0C1E3A] dark:text-white"
              >
                {BULAN_NAMES.map((nama, idx) => {
                  const m = idx + 1;
                  const tw = Math.ceil(m / 3) as 1 | 2 | 3 | 4;
                  return (
                    <option key={nama} value={m}>
                      {nama} (TW {TRIWULAN_ROMAN[tw]})
                    </option>
                  );
                })}
              </select>
            </div>

            <div>
              <label className="mb-1 block text-[11px] font-medium text-slate-600 dark:text-slate-300">
                Unit Kerja Default (jika belum terpetakan)
              </label>
              <select
                value={realisasiFaDefaultUnitId}
                onChange={(e) => {
                  const u = e.target.value;
                  setRealisasiFaDefaultUnitId(u);
                  if (realisasiFaFileBuffer) void reparseRealisasiFaFile({ defaultUnitId: u });
                }}
                className="min-h-[44px] w-full rounded-lg border border-[#E5EAF1] bg-white px-3 py-2 text-sm text-slate-900 sm:min-h-[36px] sm:px-2.5 sm:py-1.5 sm:text-xs dark:border-[#1E3557] dark:bg-[#0C1E3A] dark:text-white"
              >
                {unit2List.map((u) => (
                  <option key={u.unitId} value={u.unitId}>
                    {u.kodeUnit} — {u.namaUnit}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {existingFaBatchCountForSelectedMonth > 0 && (
            <div className="flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50/80 px-3.5 py-2.5 text-xs text-amber-900 dark:border-amber-800/60 dark:bg-amber-950/30 dark:text-amber-200">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>
                Sudah ada <strong>{existingFaBatchCountForSelectedMonth} akun</strong> realisasi hasil impor FA Detail
                pada <strong>{formatBulanNama(realisasiFaBulan) || `Bulan ${realisasiFaBulan}`} {realisasiFaTahun}</strong>.
                Menyimpan unggahan ini akan otomatis menggantikan batch impor bulan tersebut agar tidak terjadi
                duplikasi.
              </span>
            </div>
          )}

          <div className="flex flex-col gap-3 rounded-xl border border-dashed border-[#CBD5E1] bg-white p-4 sm:flex-row sm:items-center sm:justify-between dark:border-[#2A4A77] dark:bg-[#0C1E3A]">
            <div className="space-y-1">
              <p className="text-xs font-semibold text-slate-900 dark:text-white">
                Unggah PDF Laporan Realisasi SP2D / FA Detail (16 Segmen)
              </p>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Unit kerja akan dicocokkan otomatis dengan Daftar Pagu Default TA {realisasiFaTahun} bila akun &amp;
                kegiatan sudah terdaftar.
              </p>
              <div className="flex flex-wrap items-center gap-2 pt-1">
                <label className="inline-flex min-h-[44px] cursor-pointer items-center gap-2 rounded-lg bg-pintu-primary px-4 py-2 text-xs font-semibold whitespace-nowrap text-pintu-on-primary hover:bg-pintu-secondary sm:min-h-0 sm:py-1.5">
                  <Upload className="h-3.5 w-3.5 shrink-0 text-pintu-accent" />
                  {realisasiFaParsing
                    ? 'Membaca PDF...'
                    : realisasiFaFileName
                      ? 'Ganti File PDF FA Detail'
                      : 'Pilih File PDF FA Detail'}
                  <input
                    type="file"
                    accept=".pdf"
                    className="hidden"
                    onChange={(e) => {
                      void handleRealisasiFaFileSelect(e.target.files?.[0]);
                      e.target.value = '';
                    }}
                  />
                </label>
                {realisasiFaFileName && (
                  <span className="inline-flex items-center gap-1.5 rounded-md border border-[#E5EAF1] bg-[#FAFBFD] px-2.5 py-1 text-[11px] font-medium text-slate-700 dark:border-[#1E3557] dark:bg-[#091830] dark:text-slate-200">
                    <FileText className="h-3.5 w-3.5 text-pintu-ink dark:text-pintu-accent-dark" />
                    {realisasiFaFileName}
                  </span>
                )}
              </div>
            </div>
          </div>

          {realisasiFaParseError && (
            <div className="flex items-start gap-2 rounded-lg border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-800 dark:border-rose-800/60 dark:bg-rose-950/40 dark:text-rose-200">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{realisasiFaParseError}</span>
            </div>
          )}

          {realisasiFaParseResult && (
            <div className="space-y-3">
              <div className="flex flex-col gap-2.5 rounded-xl border border-[#E5EAF1] bg-[#FAFBFD] p-3.5 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between dark:border-[#1E3557] dark:bg-[#091830]">
                <div className="space-y-1 text-[11px]">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-semibold text-slate-900 dark:text-white">
                      {realisasiFaParseResult.sheetName}
                    </span>
                    {realisasiFaParseResult.detectedMeta && (
                      <span className="text-slate-600 dark:text-slate-300">
                        · {realisasiFaParseResult.detectedMeta}
                      </span>
                    )}
                  </div>
                  <div className="font-mono-tabular flex flex-wrap items-center gap-x-3 gap-y-1">
                    <span className="inline-flex items-center gap-1 font-semibold text-emerald-700 dark:text-emerald-400">
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      {realisasiFaSummaryStats.selectedCount} / {realisasiFaSummaryStats.validCount} akun (&gt; Rp 0)
                      siap disimpan
                    </span>
                    {realisasiFaSummaryStats.skippedZeroCount > 0 && (
                      <span className="text-slate-500 dark:text-slate-400">
                        · {realisasiFaSummaryStats.skippedZeroCount} akun Rp 0 dilewati
                      </span>
                    )}
                  </div>
                </div>

                <div className="flex flex-col gap-2 sm:items-end">
                  <div className="font-mono-tabular text-xs font-bold text-slate-900 dark:text-white">
                    Total Periode Ini: {formatRupiah(realisasiFaSummaryStats.totalSelectedNominal)}
                  </div>
                  {typeof realisasiFaParseResult.pdfReportedGrandTotal === 'number' && (
                    <p
                      className={`font-mono-tabular text-[11px] font-medium ${
                        realisasiFaSummaryStats.totalSelectedNominal ===
                        realisasiFaParseResult.pdfReportedGrandTotal
                          ? 'text-emerald-700 dark:text-emerald-400'
                          : 'text-amber-700 dark:text-amber-300'
                      }`}
                    >
                      {realisasiFaSummaryStats.totalSelectedNominal ===
                      realisasiFaParseResult.pdfReportedGrandTotal
                        ? `Cocok dengan total PDF (${formatRupiah(realisasiFaParseResult.pdfReportedGrandTotal)})`
                        : `Total JUMLAH SELURUHNYA PDF: ${formatRupiah(realisasiFaParseResult.pdfReportedGrandTotal)}`}
                    </p>
                  )}
                </div>
              </div>

              <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                <div className="relative w-full min-w-0 sm:max-w-xs">
                  <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400 md:left-2.5 md:h-3.5 md:w-3.5" />
                  <input
                    type="text"
                    value={realisasiFaSearch}
                    onChange={(e) => setRealisasiFaSearch(e.target.value)}
                    placeholder="Cari akun, uraian, item, atau unit..."
                    className="min-h-[44px] w-full rounded-lg border border-[#E5EAF1] bg-white py-2 pr-3 pl-9 text-sm text-slate-900 placeholder:text-slate-400 focus:border-pintu-primary focus:outline-none md:min-h-[36px] md:py-1.5 md:pl-8 md:text-xs dark:border-[#1E3557] dark:bg-[#091830] dark:text-white"
                  />
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={handleApplyDefaultUnitToAllRealisasiFaRows}
                    className="inline-flex min-h-[36px] items-center rounded-lg border border-[#E5EAF1] bg-white px-3 py-1.5 text-[11px] font-semibold whitespace-nowrap text-slate-700 hover:bg-slate-50 dark:border-[#1E3557] dark:bg-[#0C1E3A] dark:text-slate-200 dark:hover:bg-slate-800"
                  >
                    Terapkan Unit Default ke Semua
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      handleToggleAllRealisasiFaValid(
                        realisasiFaSummaryStats.selectedCount < realisasiFaSummaryStats.validCount,
                      )
                    }
                    className="inline-flex min-h-[36px] items-center rounded-lg border border-[#E5EAF1] bg-white px-3 py-1.5 text-[11px] font-semibold whitespace-nowrap text-slate-700 hover:bg-slate-50 dark:border-[#1E3557] dark:bg-[#0C1E3A] dark:text-slate-200 dark:hover:bg-slate-800"
                  >
                    {realisasiFaSummaryStats.selectedCount < realisasiFaSummaryStats.validCount
                      ? 'Pilih Semua Akun'
                      : 'Batalkan Semua Pilihan'}
                  </button>
                </div>
              </div>

              {/* Mobile preview cards */}
              <div className="max-h-[46vh] space-y-2.5 overflow-y-auto pr-0.5 md:hidden">
                {filteredRealisasiFaRows.length === 0 ? (
                  <div className="rounded-xl border border-dashed border-[#DFE4EC] px-4 py-6 text-center text-xs text-slate-500 dark:border-[#1E3557] dark:text-slate-400">
                    Tidak ada baris akun yang cocok dengan kata kunci pencarian.
                  </div>
                ) : (
                  filteredRealisasiFaRows.map((row) => (
                    <div
                      key={row.rowNumber}
                      className={`rounded-xl border p-3.5 ${
                        row.selected
                          ? 'border-[#E5EAF1] bg-[#FAFBFD] dark:border-[#1E3557] dark:bg-[#091830]'
                          : 'border-[#E5EAF1] bg-slate-50/70 opacity-65 dark:border-[#1E3557] dark:bg-[#091830]/60'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <label className="flex min-h-[36px] cursor-pointer items-center gap-2 text-xs font-semibold text-slate-900 dark:text-white">
                          <input
                            type="checkbox"
                            checked={row.selected}
                            onChange={() => handleToggleRealisasiFaRow(row.rowNumber)}
                            className="h-4 w-4 rounded border-slate-300 text-pintu-primary"
                          />
                          <span>{row.akunBelanja}</span>
                        </label>
                        <span className="font-mono-tabular shrink-0 text-xs font-bold text-emerald-700 dark:text-emerald-400">
                          {formatRupiah(row.nominalRealisasi)}
                        </span>
                      </div>
                      <p className="mt-1 text-[11px] font-medium text-slate-700 dark:text-slate-200">
                        {row.uraian}
                      </p>
                      <p className="mt-0.5 text-[10px] text-slate-500 dark:text-slate-400">
                        {row.statusNote}
                      </p>
                      <div className="mt-2">
                        <label className="mb-1 block text-[10px] font-medium text-slate-500 dark:text-slate-400">
                          Unit Kerja
                        </label>
                        <select
                          aria-label={`Unit kerja ${row.akunBelanja}`}
                          value={row.unitId}
                          onChange={(e) => handleChangeRealisasiFaRowUnit(row.rowNumber, e.target.value)}
                          className="min-h-[40px] w-full rounded-lg border border-[#E5EAF1] bg-white px-2.5 py-1.5 text-xs text-slate-900 dark:border-[#1E3557] dark:bg-[#0C1E3A] dark:text-white"
                        >
                          {unit2List.map((u) => (
                            <option key={u.unitId} value={u.unitId}>
                              {u.kodeUnit} — {u.namaUnit}
                            </option>
                          ))}
                        </select>
                      </div>
                      {row.keterangan && (
                        <p className="mt-2 border-t border-[#E5EAF1] pt-2 text-[11px] leading-relaxed text-slate-600 dark:border-[#1E3557] dark:text-slate-300">
                          <strong className="text-slate-700 dark:text-slate-200">Keterangan:</strong>{' '}
                          {row.keterangan}
                        </p>
                      )}
                    </div>
                  ))
                )}
              </div>

              {/* Desktop preview table */}
              <div className="hidden max-h-[46vh] overflow-auto rounded-xl border border-[#E5EAF1] md:block dark:border-[#1E3557]">
                <table className="w-full min-w-[780px] text-left text-xs">
                  <thead className="sticky top-0 z-10 border-b border-[#E5EAF1] bg-[#F8FAFC] text-slate-600 dark:border-[#1E3557] dark:bg-[#091830] dark:text-slate-300">
                    <tr>
                      <th className="w-10 px-3 py-2.5 text-center">
                        <input
                          type="checkbox"
                          aria-label="Pilih semua baris realisasi FA"
                          checked={
                            realisasiFaSummaryStats.validCount > 0 &&
                            realisasiFaSummaryStats.selectedCount === realisasiFaSummaryStats.validCount
                          }
                          onChange={(e) => handleToggleAllRealisasiFaValid(e.target.checked)}
                          className="h-3.5 w-3.5 rounded border-slate-300 text-pintu-primary"
                        />
                      </th>
                      <th className="px-3 py-2.5 font-medium">Unit Kerja</th>
                      <th className="px-3 py-2.5 font-medium">Akun &amp; Uraian Kegiatan/SubKomponen</th>
                      <th className="px-3 py-2.5 font-medium">Rincian Item (Keterangan)</th>
                      <th className="px-3 py-2.5 text-right font-medium">Realisasi Periode Ini</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E5EAF1] bg-white dark:divide-[#1E3557] dark:bg-[#0C1E3A]">
                    {filteredRealisasiFaRows.length === 0 ? (
                      <tr>
                        <td colSpan={5} className="py-8 text-center text-slate-500 dark:text-slate-400">
                          Tidak ada baris akun yang cocok dengan kata kunci pencarian.
                        </td>
                      </tr>
                    ) : (
                      filteredRealisasiFaRows.map((row) => (
                        <tr
                          key={row.rowNumber}
                          className={
                            row.selected
                              ? 'hover:bg-slate-50/70 dark:hover:bg-slate-800/40'
                              : 'bg-slate-50/60 opacity-60 dark:bg-slate-900/40'
                          }
                        >
                          <td className="px-3 py-2.5 text-center align-top">
                            <input
                              type="checkbox"
                              checked={row.selected}
                              onChange={() => handleToggleRealisasiFaRow(row.rowNumber)}
                              className="mt-0.5 h-3.5 w-3.5 rounded border-slate-300 text-pintu-primary"
                            />
                          </td>
                          <td className="px-3 py-2.5 align-top">
                            <select
                              aria-label={`Unit kerja ${row.akunBelanja}`}
                              value={row.unitId}
                              onChange={(e) => handleChangeRealisasiFaRowUnit(row.rowNumber, e.target.value)}
                              className="w-44 rounded-lg border border-[#E5EAF1] bg-white px-2 py-1 text-[11px] text-slate-900 dark:border-[#1E3557] dark:bg-[#091830] dark:text-white"
                            >
                              {unit2List.map((u) => (
                                <option key={u.unitId} value={u.unitId}>
                                  {u.kodeUnit} — {u.namaUnit}
                                </option>
                              ))}
                            </select>
                            <p className="mt-1 text-[10px] text-slate-500 dark:text-slate-400">
                              {row.statusNote}
                            </p>
                          </td>
                          <td className="px-3 py-2.5 align-top">
                            <p className="text-[11px] font-semibold text-pintu-ink dark:text-pintu-accent-dark">
                              {formatJenisBelanjaLabel(row.jenisBelanja)}
                            </p>
                            <p className="font-medium text-slate-900 dark:text-white">{row.akunBelanja}</p>
                            <p className="text-[11px] text-slate-500 dark:text-slate-400">{row.uraian}</p>
                          </td>
                          <td className="max-w-xs px-3 py-2.5 align-top text-[11px] leading-relaxed text-slate-700 dark:text-slate-200">
                            {row.keterangan || '-'}
                          </td>
                          <td className="font-mono-tabular px-3 py-2.5 text-right align-top font-semibold text-emerald-700 dark:text-emerald-400">
                            {formatRupiah(row.nominalRealisasi)}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          <div className="flex flex-wrap items-center justify-end gap-2 border-t border-[#E5EAF1] pt-3 dark:border-[#1E3557]">
            <button
              type="button"
              disabled={realisasiFaSubmitting}
              onClick={() => setRealisasiFaOpen(false)}
              className="min-h-[44px] rounded-lg border border-[#E5EAF1] px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50 sm:min-h-0 dark:border-[#1E3557] dark:text-slate-200 dark:hover:bg-slate-800"
            >
              Batal
            </button>
            <button
              type="button"
              disabled={
                realisasiFaSubmitting ||
                realisasiFaParsing ||
                realisasiFaSummaryStats.selectedCount === 0
              }
              onClick={() => void handleSubmitRealisasiFaImport()}
              className="inline-flex min-h-[44px] items-center gap-2 rounded-lg bg-pintu-primary px-4 py-2 text-xs font-semibold whitespace-nowrap text-pintu-on-primary hover:bg-pintu-secondary disabled:opacity-50 sm:min-h-0"
            >
              <Save className="h-3.5 w-3.5 shrink-0 text-pintu-accent" />
              {realisasiFaSubmitting
                ? 'Menyimpan Realisasi...'
                : `Simpan Realisasi FA Detail (${realisasiFaSummaryStats.selectedCount} Akun)`}
            </button>
          </div>
        </div>
      </ModalShell>

      <ModalShell
        open={rencanaXlsOpen}
        onClose={() => {
          if (!rencanaXlsSubmitting) setRencanaXlsOpen(false);
        }}
        title="Unggah Rencana Belanja via Excel & Unduh Template"
        subtitle="Unduh template terisi otomatis dari Daftar Pagu Default, lengkapi nominal bulanan, lalu unggah kembali"
        maxWidthClass="max-w-5xl"
      >
        <div className="space-y-4">
          {/* Bagian 1: Unduh Template Excel Terisi Otomatis */}
          <div className="space-y-3 rounded-xl border border-[#E5EAF1] bg-[#F8FAFC] p-3.5 sm:p-4 dark:border-[#1E3557] dark:bg-[#091830]">
            <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
              <div className="space-y-0.5">
                <h3 className="font-display text-xs font-semibold text-slate-900 dark:text-white">
                  1. Unduh Template Excel Terisi Otomatis (dari Daftar Pagu Default)
                </h3>
                <p className="text-[11px] leading-relaxed text-slate-500 dark:text-slate-400">
                  Template berisi kode unit kerja, akun, uraian kegiatan, pagu default, serta target rencana yang
                  sudah tercatat (jika ada). Sheet kedua memuat daftar kode Unit Kerja Pimpinan Tingkat 2.
                </p>
              </div>
              <button
                type="button"
                onClick={() => void handleDownloadRencanaTemplate()}
                className="inline-flex min-h-[44px] shrink-0 items-center justify-center gap-2 rounded-lg border border-[#E5EAF1] bg-white px-4 py-2 text-xs font-semibold whitespace-nowrap text-slate-800 hover:bg-slate-50 sm:min-h-0 sm:py-2 dark:border-[#1E3557] dark:bg-[#0C1E3A] dark:text-slate-100 dark:hover:bg-[#13294B]"
              >
                <Download className="h-3.5 w-3.5 shrink-0 text-pintu-ink dark:text-pintu-accent-dark" />
                Unduh Template (.XLSX)
              </button>
            </div>

            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
              <div>
                <label className="mb-1 block text-[11px] font-medium text-slate-600 dark:text-slate-300">
                  Tahun Anggaran
                </label>
                <input
                  type="number"
                  min={2000}
                  max={2100}
                  value={rencanaXlsTahun}
                  onChange={(e) => {
                    const yr = Number(e.target.value) || currentYear;
                    setRencanaXlsTahun(yr);
                    if (rencanaXlsFileBuffer) void reparseRencanaExcelFile({ tahun: yr });
                  }}
                  className="font-mono-tabular min-h-[44px] w-full rounded-lg border border-[#E5EAF1] bg-white px-3 py-2 text-sm text-slate-900 sm:min-h-[36px] sm:px-2.5 sm:py-1.5 sm:text-xs dark:border-[#1E3557] dark:bg-[#0C1E3A] dark:text-white"
                />
              </div>

              <div>
                <label className="mb-1 block text-[11px] font-medium text-slate-600 dark:text-slate-300">
                  Format Template
                </label>
                <select
                  value={rencanaXlsFormat}
                  onChange={(e) => setRencanaXlsFormat(e.target.value as RencanaExcelTemplateFormat)}
                  className="min-h-[44px] w-full rounded-lg border border-[#E5EAF1] bg-white px-3 py-2 text-sm text-slate-900 sm:min-h-[36px] sm:px-2.5 sm:py-1.5 sm:text-xs dark:border-[#1E3557] dark:bg-[#0C1E3A] dark:text-white"
                >
                  <option value="matrix-12">Matriks 12 Bulan (Jan-Des)</option>
                  <option value="quarterly-3">Per 3 Bulan (Triwulanan)</option>
                  <option value="single-month">Per 1 Bulan</option>
                </select>
              </div>

              <div>
                <label className="mb-1 block text-[11px] font-medium text-slate-600 dark:text-slate-300">
                  Cakupan Unit Kerja Template
                </label>
                <select
                  value={isRencanaScopedToUnit ? scopedRencanaUnitId : rencanaXlsTemplateUnitFilter}
                  onChange={(e) => setRencanaXlsTemplateUnitFilter(e.target.value)}
                  disabled={isRencanaScopedToUnit}
                  className={`min-h-[44px] w-full rounded-lg border border-[#E5EAF1] bg-white px-3 py-2 text-sm text-slate-900 sm:min-h-[36px] sm:px-2.5 sm:py-1.5 sm:text-xs dark:border-[#1E3557] dark:bg-[#0C1E3A] dark:text-white ${
                    isRencanaScopedToUnit ? 'cursor-not-allowed opacity-80' : ''
                  }`}
                >
                  {!isRencanaScopedToUnit && <option value="ALL">Semua Unit Kerja Tingkat 2</option>}
                  {allowedRencanaUnits.map((u) => (
                    <option key={u.unitId} value={u.unitId}>
                      {u.kodeUnit} — {u.namaUnit}
                    </option>
                  ))}
                </select>
              </div>

              {rencanaXlsFormat === 'quarterly-3' ? (
                <div>
                  <label className="mb-1 block text-[11px] font-medium text-slate-600 dark:text-slate-300">
                    Triwulan Template
                  </label>
                  <select
                    value={rencanaXlsTriwulan}
                    onChange={(e) => {
                      const tw = Math.min(4, Math.max(1, Number(e.target.value) || 1)) as 1 | 2 | 3 | 4;
                      setRencanaXlsTriwulan(tw);
                    }}
                    className="min-h-[44px] w-full rounded-lg border border-[#E5EAF1] bg-white px-3 py-2 text-sm text-slate-900 sm:min-h-[36px] sm:px-2.5 sm:py-1.5 sm:text-xs dark:border-[#1E3557] dark:bg-[#0C1E3A] dark:text-white"
                  >
                    <option value={1}>Triwulan I (Jan - Mar)</option>
                    <option value={2}>Triwulan II (Apr - Jun)</option>
                    <option value={3}>Triwulan III (Jul - Sep)</option>
                    <option value={4}>Triwulan IV (Okt - Des)</option>
                  </select>
                </div>
              ) : (
                <div>
                  <label className="mb-1 block text-[11px] font-medium text-slate-600 dark:text-slate-300">
                    {rencanaXlsFormat === 'single-month' ? 'Bulan Template' : 'Bulan Default (jika unggah 1 bulan)'}
                  </label>
                  <select
                    value={rencanaXlsBulan}
                    onChange={(e) => {
                      const bln = Number(e.target.value) || 1;
                      setRencanaXlsBulan(bln);
                      if (rencanaXlsFileBuffer) void reparseRencanaExcelFile({ defaultBulan: bln });
                    }}
                    className="min-h-[44px] w-full rounded-lg border border-[#E5EAF1] bg-white px-3 py-2 text-sm text-slate-900 sm:min-h-[36px] sm:px-2.5 sm:py-1.5 sm:text-xs dark:border-[#1E3557] dark:bg-[#0C1E3A] dark:text-white"
                  >
                    {BULAN_NAMES.map((nama, idx) => {
                      const m = idx + 1;
                      const tw = Math.ceil(m / 3) as 1 | 2 | 3 | 4;
                      return (
                        <option key={nama} value={m}>
                          {nama} (TW {TRIWULAN_ROMAN[tw]})
                        </option>
                      );
                    })}
                  </select>
                </div>
              )}
            </div>

            <p className="font-mono-tabular text-[11px] text-slate-600 dark:text-slate-300">
              {templatePaguCountForModal > 0
                ? `${templatePaguCountForModal} baris akun dari Daftar Pagu Belanja (Default) TA ${rencanaXlsTahun} siap diisi ke template.`
                : `Daftar Pagu Default TA ${rencanaXlsTahun} pada cakupan unit ini masih kosong — template akan menyertakan baris contoh siap edit.`}
            </p>
          </div>

          {/* Bagian 2: Unggah & Pengaturan Pemetaan Excel */}
          <div className="space-y-3 rounded-xl border border-dashed border-[#CBD5E1] bg-white p-3.5 sm:p-4 dark:border-[#2A4A77] dark:bg-[#0C1E3A]">
            <div className="space-y-0.5">
              <h3 className="font-display text-xs font-semibold text-slate-900 dark:text-white">
                2. Unggah File Excel Rencana Belanja (.xlsx / .xls / .csv)
              </h3>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Mendukung format Matriks 12 Bulan (Jan–Des), Per 3 Bulan (Triwulanan), maupun Per 1 Bulan. Sel
                bernilai 0 atau kosong otomatis dilewati.
              </p>
            </div>

            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-[11px] font-medium text-slate-600 dark:text-slate-300">
                  Unit Kerja Default (jika kolom Unit di Excel kosong)
                </label>
                <select
                  value={isRencanaScopedToUnit ? scopedRencanaUnitId : rencanaXlsDefaultUnitId}
                  onChange={(e) => {
                    const u = e.target.value;
                    setRencanaXlsDefaultUnitId(u);
                    if (rencanaXlsFileBuffer) void reparseRencanaExcelFile({ defaultUnitId: u });
                  }}
                  disabled={isRencanaScopedToUnit}
                  className={`min-h-[44px] w-full rounded-lg border border-[#E5EAF1] bg-white px-3 py-2 text-sm text-slate-900 sm:min-h-[36px] sm:px-2.5 sm:py-1.5 sm:text-xs dark:border-[#1E3557] dark:bg-[#091830] dark:text-white ${
                    isRencanaScopedToUnit ? 'cursor-not-allowed opacity-80' : ''
                  }`}
                >
                  {allowedRencanaUnits.map((u) => (
                    <option key={u.unitId} value={u.unitId}>
                      {u.kodeUnit} — {u.namaUnit}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="mb-1 block text-[11px] font-medium text-slate-600 dark:text-slate-300">
                  Penanganan Rencana di Bulan &amp; Akun yang Sama
                </label>
                <select
                  value={rencanaXlsDuplicateStrategy}
                  onChange={(e) => setRencanaXlsDuplicateStrategy(e.target.value as 'upsert' | 'append')}
                  className="min-h-[44px] w-full rounded-lg border border-[#E5EAF1] bg-white px-3 py-2 text-sm text-slate-900 sm:min-h-[36px] sm:px-2.5 sm:py-1.5 sm:text-xs dark:border-[#1E3557] dark:bg-[#091830] dark:text-white"
                >
                  <option value="upsert">Perbarui otomatis jika bulan, unit, &amp; akun sudah ada</option>
                  <option value="append">Tambahkan sebagai baris rencana baru</option>
                </select>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 pt-0.5">
              <label className="inline-flex min-h-[44px] cursor-pointer items-center gap-2 rounded-lg bg-pintu-primary px-4 py-2 text-xs font-semibold whitespace-nowrap text-pintu-on-primary hover:bg-pintu-secondary sm:min-h-0 sm:py-1.5">
                <Upload className="h-3.5 w-3.5 shrink-0 text-pintu-accent" />
                {rencanaXlsParsing
                  ? 'Membaca File Excel...'
                  : rencanaXlsFileName
                    ? 'Ganti File Excel'
                    : 'Pilih File Excel Rencana'}
                <input
                  type="file"
                  accept=".xlsx,.xls,.csv,.tsv"
                  className="hidden"
                  onChange={(e) => {
                    void handleRencanaXlsFileSelect(e.target.files?.[0]);
                    e.target.value = '';
                  }}
                />
              </label>

              {rencanaXlsFileName && (
                <span className="inline-flex items-center gap-1.5 rounded-md border border-[#E5EAF1] bg-[#FAFBFD] px-2.5 py-1 text-[11px] font-medium text-slate-700 dark:border-[#1E3557] dark:bg-[#091830] dark:text-slate-200">
                  <FileSpreadsheet className="h-3.5 w-3.5 text-pintu-ink dark:text-pintu-accent-dark" />
                  {rencanaXlsFileName}
                </span>
              )}

              {rencanaXlsParseResult && rencanaXlsParseResult.sheetNames.length > 1 && (
                <select
                  aria-label="Pilih Sheet Excel"
                  value={rencanaXlsSheetName}
                  onChange={(e) => {
                    const nextSheet = e.target.value;
                    setRencanaXlsSheetName(nextSheet);
                    if (rencanaXlsFileBuffer) void reparseRencanaExcelFile({ sheetName: nextSheet });
                  }}
                  className="min-h-[40px] rounded-lg border border-[#E5EAF1] bg-white px-2.5 py-1 text-xs text-slate-900 sm:min-h-[32px] dark:border-[#1E3557] dark:bg-[#091830] dark:text-white"
                >
                  {rencanaXlsParseResult.sheetNames.map((name) => (
                    <option key={name} value={name}>
                      Sheet: {name}
                    </option>
                  ))}
                </select>
              )}
            </div>
          </div>

          {rencanaXlsParseError && (
            <div className="flex items-start gap-2 rounded-lg border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-800 dark:border-rose-800/60 dark:bg-rose-950/40 dark:text-rose-200">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{rencanaXlsParseError}</span>
            </div>
          )}

          {/* Bagian 3: Pratinjau & Validasi Data Excel */}
          {rencanaXlsParseResult && (
            <div className="space-y-3">
              <div className="flex flex-col gap-2.5 rounded-xl border border-[#E5EAF1] bg-[#FAFBFD] p-3.5 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between dark:border-[#1E3557] dark:bg-[#091830]">
                <div className="space-y-1 text-[11px]">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-semibold text-slate-900 dark:text-white">
                      Sheet: {rencanaXlsParseResult.sheetName}
                    </span>
                    <span className="text-slate-600 dark:text-slate-300">
                      · Mode:{' '}
                      {rencanaXlsParseResult.formatMode === 'matrix-12'
                        ? 'Matriks 12 Bulan'
                        : rencanaXlsParseResult.formatMode === 'quarterly-3'
                          ? 'Per 3 Bulan (Triwulanan)'
                          : 'Per 1 Bulan'}
                    </span>
                    {rencanaXlsParseResult.detectedTahun && (
                      <span className="font-mono-tabular text-slate-600 dark:text-slate-300">
                        · TA {rencanaXlsParseResult.detectedTahun}
                      </span>
                    )}
                  </div>
                  <div className="font-mono-tabular flex flex-wrap items-center gap-x-3 gap-y-1">
                    <span className="inline-flex items-center gap-1 font-semibold text-emerald-700 dark:text-emerald-400">
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      {rencanaXlsSummaryStats.selectedCount} / {rencanaXlsSummaryStats.validCount} item rencana siap
                      disimpan
                    </span>
                    {rencanaXlsSummaryStats.skippedZeroCount > 0 && (
                      <span className="text-slate-500 dark:text-slate-400">
                        · {rencanaXlsSummaryStats.skippedZeroCount} baris kosong/Rp 0 dilewati
                      </span>
                    )}
                  </div>
                </div>

                <div className="flex flex-col gap-1 sm:items-end">
                  <div className="font-mono-tabular text-xs font-bold text-slate-900 dark:text-white">
                    Total Target Realisasi: {formatRupiah(rencanaXlsSummaryStats.totalTargetNominal)}
                  </div>
                  {rencanaXlsSummaryStats.overPaguSelectedCount > 0 && (
                    <p className="font-mono-tabular text-[11px] font-medium text-amber-700 dark:text-amber-300">
                      Perhatian: {rencanaXlsSummaryStats.overPaguSelectedCount} baris melebihi Pagu Efektif
                    </p>
                  )}
                </div>
              </div>

              <div className="flex flex-col gap-2 lg:flex-row lg:items-center lg:justify-between">
                <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
                  <div className="relative w-full min-w-0 sm:w-64">
                    <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400 md:left-2.5 md:h-3.5 md:w-3.5" />
                    <input
                      type="text"
                      value={rencanaXlsSearch}
                      onChange={(e) => setRencanaXlsSearch(e.target.value)}
                      placeholder="Cari akun, uraian, bulan, atau unit..."
                      className="min-h-[44px] w-full rounded-lg border border-[#E5EAF1] bg-white py-2 pr-3 pl-9 text-sm text-slate-900 placeholder:text-slate-400 focus:border-pintu-primary focus:outline-none md:min-h-[36px] md:py-1.5 md:pl-8 md:text-xs dark:border-[#1E3557] dark:bg-[#091830] dark:text-white"
                    />
                  </div>
                  <select
                    aria-label="Filter bulan pratinjau Excel"
                    value={rencanaXlsFilterBulan}
                    onChange={(e) => {
                      const val = e.target.value;
                      setRencanaXlsFilterBulan(val === 'ALL' ? 'ALL' : Number(val));
                    }}
                    className="min-h-[44px] rounded-lg border border-[#E5EAF1] bg-white px-3 py-2 text-sm text-slate-900 sm:min-h-[36px] sm:py-1.5 sm:text-xs dark:border-[#1E3557] dark:bg-[#091830] dark:text-white"
                  >
                    <option value="ALL">Semua Bulan</option>
                    {BULAN_NAMES.map((nama, idx) => (
                      <option key={nama} value={idx + 1}>
                        {nama}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {!isRencanaScopedToUnit && (
                    <button
                      type="button"
                      onClick={handleApplyDefaultUnitToAllRencanaXlsRows}
                      className="inline-flex min-h-[36px] items-center rounded-lg border border-[#E5EAF1] bg-white px-3 py-1.5 text-[11px] font-semibold whitespace-nowrap text-slate-700 hover:bg-slate-50 dark:border-[#1E3557] dark:bg-[#0C1E3A] dark:text-slate-200 dark:hover:bg-slate-800"
                    >
                      Terapkan Unit Default ke Semua
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() =>
                      handleToggleAllRencanaXlsValid(
                        rencanaXlsSummaryStats.selectedCount < rencanaXlsSummaryStats.validCount,
                      )
                    }
                    className="inline-flex min-h-[36px] items-center rounded-lg border border-[#E5EAF1] bg-white px-3 py-1.5 text-[11px] font-semibold whitespace-nowrap text-slate-700 hover:bg-slate-50 dark:border-[#1E3557] dark:bg-[#0C1E3A] dark:text-slate-200 dark:hover:bg-slate-800"
                  >
                    {rencanaXlsSummaryStats.selectedCount < rencanaXlsSummaryStats.validCount
                      ? 'Pilih Semua Item'
                      : 'Batalkan Semua Pilihan'}
                  </button>
                </div>
              </div>

              {/* Mobile preview cards */}
              <div className="max-h-[44vh] space-y-2.5 overflow-y-auto pr-0.5 md:hidden">
                {filteredRencanaXlsRows.length === 0 ? (
                  <div className="rounded-xl border border-dashed border-[#DFE4EC] px-4 py-6 text-center text-xs text-slate-500 dark:border-[#1E3557] dark:text-slate-400">
                    Tidak ada baris rencana belanja Excel yang cocok dengan filter.
                  </div>
                ) : (
                  filteredRencanaXlsRows.map((row) => {
                    const bulanLabel = formatBulanNama(row.bulan) || `Bulan ${row.bulan}`;
                    return (
                      <div
                        key={row.rowNumber}
                        className={`rounded-xl border p-3.5 ${
                          row.selected
                            ? 'border-[#E5EAF1] bg-[#FAFBFD] dark:border-[#1E3557] dark:bg-[#091830]'
                            : 'border-[#E5EAF1] bg-slate-50/70 opacity-65 dark:border-[#1E3557] dark:bg-[#091830]/60'
                        }`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <label className="flex min-h-[36px] cursor-pointer items-center gap-2 text-xs font-semibold text-slate-900 dark:text-white">
                            <input
                              type="checkbox"
                              checked={row.selected}
                              onChange={() => handleToggleRencanaXlsRow(row.rowNumber)}
                              className="h-4 w-4 rounded border-slate-300 text-pintu-primary"
                            />
                            <span>
                              {bulanLabel} (TW {TRIWULAN_ROMAN[row.triwulan]})
                            </span>
                          </label>
                          <span className="font-mono-tabular shrink-0 text-xs font-bold text-pintu-ink dark:text-pintu-accent-dark">
                            {formatRupiah(row.targetRealisasi)}
                          </span>
                        </div>
                        <p className="mt-1 text-xs font-semibold text-slate-900 dark:text-white">
                          {row.akunBelanja}
                        </p>
                        <p className="mt-0.5 text-[11px] text-slate-600 dark:text-slate-300">{row.uraian}</p>
                        <div className="mt-2 grid grid-cols-2 gap-2 border-t border-[#E5EAF1] pt-2 text-[11px] dark:border-[#1E3557]">
                          <div>
                            <span className="text-slate-500 dark:text-slate-400">Pagu Efektif:</span>
                            <p className="font-mono-tabular font-medium text-slate-800 dark:text-slate-200">
                              {row.paguEfektif > 0 ? formatRupiah(row.paguEfektif) : '-'}
                            </p>
                          </div>
                          <div className="text-right">
                            <span className="text-slate-500 dark:text-slate-400">Status:</span>
                            <p
                              className={`font-medium ${
                                row.isOverPagu
                                  ? 'text-amber-700 dark:text-amber-300'
                                  : 'text-slate-600 dark:text-slate-300'
                              }`}
                            >
                              {row.statusNote}
                            </p>
                          </div>
                        </div>
                        <div className="mt-2">
                          <label className="mb-1 block text-[10px] font-medium text-slate-500 dark:text-slate-400">
                            Unit Kerja
                          </label>
                          <select
                            aria-label={`Unit kerja ${row.akunBelanja} ${bulanLabel}`}
                            value={row.unitId}
                            onChange={(e) => handleChangeRencanaXlsRowUnit(row.rowNumber, e.target.value)}
                            disabled={isRencanaScopedToUnit}
                            className={`min-h-[40px] w-full rounded-lg border border-[#E5EAF1] bg-white px-2.5 py-1.5 text-xs text-slate-900 dark:border-[#1E3557] dark:bg-[#0C1E3A] dark:text-white ${
                              isRencanaScopedToUnit ? 'cursor-not-allowed opacity-80' : ''
                            }`}
                          >
                            {unit2List.map((u) => (
                              <option key={u.unitId} value={u.unitId}>
                                {u.kodeUnit} — {u.namaUnit}
                              </option>
                            ))}
                          </select>
                        </div>
                      </div>
                    );
                  })
                )}
              </div>

              {/* Desktop preview table */}
              <div className="hidden max-h-[44vh] overflow-auto rounded-xl border border-[#E5EAF1] md:block dark:border-[#1E3557]">
                <table className="w-full min-w-[820px] text-left text-xs">
                  <thead className="sticky top-0 z-10 border-b border-[#E5EAF1] bg-[#F8FAFC] text-slate-600 dark:border-[#1E3557] dark:bg-[#091830] dark:text-slate-300">
                    <tr>
                      <th className="w-10 px-3 py-2.5 text-center">
                        <input
                          type="checkbox"
                          aria-label="Pilih semua baris rencana Excel"
                          checked={
                            rencanaXlsSummaryStats.validCount > 0 &&
                            rencanaXlsSummaryStats.selectedCount === rencanaXlsSummaryStats.validCount
                          }
                          onChange={(e) => handleToggleAllRencanaXlsValid(e.target.checked)}
                          className="h-3.5 w-3.5 rounded border-slate-300 text-pintu-primary"
                        />
                      </th>
                      <th className="px-3 py-2.5 font-medium">Bulan</th>
                      <th className="px-3 py-2.5 font-medium">Unit Kerja</th>
                      <th className="px-3 py-2.5 font-medium">Akun &amp; Uraian Kegiatan</th>
                      <th className="px-3 py-2.5 text-right font-medium">Pagu Efektif</th>
                      <th className="px-3 py-2.5 text-right font-medium">Target Realisasi</th>
                      <th className="px-3 py-2.5 font-medium">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E5EAF1] bg-white dark:divide-[#1E3557] dark:bg-[#0C1E3A]">
                    {filteredRencanaXlsRows.length === 0 ? (
                      <tr>
                        <td colSpan={7} className="py-8 text-center text-slate-500 dark:text-slate-400">
                          Tidak ada baris rencana belanja Excel yang cocok dengan filter.
                        </td>
                      </tr>
                    ) : (
                      filteredRencanaXlsRows.map((row) => {
                        const bulanLabel = formatBulanNama(row.bulan) || `Bulan ${row.bulan}`;
                        return (
                          <tr
                            key={row.rowNumber}
                            className={
                              row.selected
                                ? 'hover:bg-slate-50/70 dark:hover:bg-slate-800/40'
                                : 'bg-slate-50/60 opacity-60 dark:bg-slate-900/40'
                            }
                          >
                            <td className="px-3 py-2.5 text-center align-top">
                              <input
                                type="checkbox"
                                checked={row.selected}
                                onChange={() => handleToggleRencanaXlsRow(row.rowNumber)}
                                className="mt-0.5 h-3.5 w-3.5 rounded border-slate-300 text-pintu-primary"
                              />
                            </td>
                            <td className="font-mono-tabular px-3 py-2.5 align-top font-semibold whitespace-nowrap text-slate-900 dark:text-white">
                              {bulanLabel}
                              <p className="text-[10px] font-normal text-slate-500 dark:text-slate-400">
                                TW {TRIWULAN_ROMAN[row.triwulan]}
                              </p>
                            </td>
                            <td className="px-3 py-2.5 align-top">
                              <select
                                aria-label={`Unit kerja ${row.akunBelanja} ${bulanLabel}`}
                                value={row.unitId}
                                onChange={(e) => handleChangeRencanaXlsRowUnit(row.rowNumber, e.target.value)}
                                disabled={isRencanaScopedToUnit}
                                className={`w-40 rounded-lg border border-[#E5EAF1] bg-white px-2 py-1 text-[11px] text-slate-900 dark:border-[#1E3557] dark:bg-[#091830] dark:text-white ${
                                  isRencanaScopedToUnit ? 'cursor-not-allowed opacity-80' : ''
                                }`}
                              >
                                {unit2List.map((u) => (
                                  <option key={u.unitId} value={u.unitId}>
                                    {u.kodeUnit} — {u.namaUnit}
                                  </option>
                                ))}
                              </select>
                            </td>
                            <td className="px-3 py-2.5 align-top">
                              <p className="text-[11px] font-semibold text-pintu-ink dark:text-pintu-accent-dark">
                                {formatJenisBelanjaLabel(row.jenisBelanja)}
                              </p>
                              <p className="font-medium text-slate-900 dark:text-white">{row.akunBelanja}</p>
                              <p className="text-[11px] text-slate-500 dark:text-slate-400">{row.uraian}</p>
                            </td>
                            <td className="font-mono-tabular px-3 py-2.5 text-right align-top font-medium whitespace-nowrap text-slate-700 dark:text-slate-200">
                              {row.paguEfektif > 0 ? formatRupiah(row.paguEfektif) : '-'}
                            </td>
                            <td className="font-mono-tabular px-3 py-2.5 text-right align-top font-semibold whitespace-nowrap text-pintu-ink dark:text-pintu-accent-dark">
                              {formatRupiah(row.targetRealisasi)}
                            </td>
                            <td className="px-3 py-2.5 align-top text-[11px]">
                              <span
                                className={
                                  row.isOverPagu
                                    ? 'font-semibold text-amber-700 dark:text-amber-300'
                                    : 'text-slate-600 dark:text-slate-300'
                                }
                              >
                                {row.statusNote}
                              </span>
                            </td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          <div className="flex flex-wrap items-center justify-end gap-2 border-t border-[#E5EAF1] pt-3 dark:border-[#1E3557]">
            <button
              type="button"
              disabled={rencanaXlsSubmitting}
              onClick={() => setRencanaXlsOpen(false)}
              className="min-h-[44px] rounded-lg border border-[#E5EAF1] px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50 sm:min-h-0 dark:border-[#1E3557] dark:text-slate-200 dark:hover:bg-slate-800"
            >
              Batal
            </button>
            <button
              type="button"
              disabled={
                rencanaXlsSubmitting ||
                rencanaXlsParsing ||
                rencanaXlsSummaryStats.selectedCount === 0
              }
              onClick={() => void handleSubmitRencanaXlsImport()}
              className="inline-flex min-h-[44px] items-center gap-2 rounded-lg bg-pintu-primary px-4 py-2 text-xs font-semibold whitespace-nowrap text-pintu-on-primary hover:bg-pintu-secondary disabled:opacity-50 sm:min-h-0"
            >
              <Save className="h-3.5 w-3.5 shrink-0 text-pintu-accent" />
              {rencanaXlsSubmitting
                ? 'Menyimpan Rencana...'
                : `Simpan Rencana Excel (${rencanaXlsSummaryStats.selectedCount} Item)`}
            </button>
          </div>
        </div>
      </ModalShell>
    </div>
  );
};

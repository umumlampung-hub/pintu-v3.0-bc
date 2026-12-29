import React, { useMemo, useState } from 'react';
import { jsPDF } from 'jspdf';
import { ChevronDown, Download, FileText, Printer } from 'lucide-react';
import { usePintu } from '../context/PintuContext';
import {
  BULAN_NAMES,
  computeMonthlyEffectivePagu,
  formatBulanNama,
  getAvailableBudgetYears,
  isFaDetailRencanaRecord,
  resolveActiveBudgetSlice,
  resolveJenisBelanjaKode,
  TRIWULAN_ROMAN,
} from '../utils/budget';
import { addDaysIso, formatRentangJamWib, formatRupiah, formatTanggalIndo, getTodayWib } from '../utils/formatters';
import {
  buildMediaSentimentSynthesis,
  formatMonthLabelIndo,
  type MediaContentRecommendation,
} from '../utils/mediaAnalysis';
import { exportMediaReportPdf } from '../utils/mediaReportPdf';

type ReportType = 'agenda' | 'peminjaman' | 'atk' | 'rencana-belanja' | 'belanja' | 'analisis-media';
type MediaNarrativeSource = 'auto' | 'ai' | 'lokal';

interface ReportRow {
  no: number;
  col1: string;
  col2: string;
  col3: string;
  col4: string;
  col5: string;
  col6: string;
  numericCol6?: number;
}

export const CetakLaporanView: React.FC = () => {
  const { snapshot, notify } = usePintu();
  const today = getTodayWib();

  const [reportType, setReportType] = useState<ReportType>('agenda');
  const [dateStart, setDateStart] = useState(addDaysIso(today, -14));
  const [dateEnd, setDateEnd] = useState(addDaysIso(today, 14));

  const revisiList = useMemo(() => snapshot.revisiBelanja || [], [snapshot.revisiBelanja]);
  const paguBelanjaList = useMemo(() => snapshot.paguBelanja || [], [snapshot.paguBelanja]);
  const availableBudgetYears = useMemo(
    () =>
      getAvailableBudgetYears(
        snapshot.rencanaBelanja,
        snapshot.realisasiBelanja,
        revisiList,
        snapshot.paguDokumen,
        paguBelanjaList,
      ),
    [snapshot.rencanaBelanja, snapshot.realisasiBelanja, revisiList, snapshot.paguDokumen, paguBelanjaList],
  );
  const [selectedTahun, setSelectedTahun] = useState<number | null>(null);
  const [bulanFilter, setBulanFilter] = useState<'ALL' | number>('ALL');
  const [unitFilter, setUnitFilter] = useState<string>('ALL');
  const [mediaMonth, setMediaMonth] = useState<string>(today.slice(0, 7));
  const [mediaNarrativeSource, setMediaNarrativeSource] = useState<MediaNarrativeSource>('auto');

  const activeBudgetYear =
    selectedTahun && availableBudgetYears.includes(selectedTahun)
      ? selectedTahun
      : availableBudgetYears[0];

  const unit2List = useMemo(
    () => snapshot.unitKerja.filter((u) => u.tingkatPimpinan === 2),
    [snapshot.unitKerja],
  );

  const isLandscape = reportType === 'rencana-belanja';
  const isMediaReport = reportType === 'analisis-media';

  const mediaBeritaList = useMemo(() => snapshot.config.mediaBeritaRecords || [], [snapshot.config.mediaBeritaRecords]);
  const mediaKontenList = useMemo(() => snapshot.config.kontenRencanaRecords || [], [snapshot.config.kontenRencanaRecords]);
  const mediaAiMap = useMemo(() => snapshot.config.mediaAiNarratives || {}, [snapshot.config.mediaAiNarratives]);

  const availableMediaMonths = useMemo(() => {
    const set = new Set<string>([today.slice(0, 7)]);
    mediaBeritaList.forEach((b) => {
      const m = String(b.tanggal || '').slice(0, 7);
      if (/^\d{4}-\d{2}$/.test(m)) set.add(m);
    });
    mediaKontenList.forEach((k) => {
      const m = String(k.tanggalRencana || '').slice(0, 7);
      if (/^\d{4}-\d{2}$/.test(m)) set.add(m);
    });
    Object.keys(mediaAiMap).forEach((k) => {
      if (/^\d{4}-\d{2}$/.test(k)) set.add(k);
    });
    return Array.from(set).sort((a, b) => b.localeCompare(a));
  }, [today, mediaBeritaList, mediaKontenList, mediaAiMap]);

  const mediaSynthesis = useMemo(
    () => buildMediaSentimentSynthesis(mediaBeritaList, mediaKontenList, mediaMonth, today),
    [mediaBeritaList, mediaKontenList, mediaMonth, today],
  );

  const activeMediaAiNarrative = mediaAiMap[mediaMonth] || null;
  const useMediaAiNarrative = Boolean(
    activeMediaAiNarrative && (mediaNarrativeSource === 'auto' || mediaNarrativeSource === 'ai'),
  );
  const mediaRecommendations: MediaContentRecommendation[] = useMemo(() => {
    if (useMediaAiNarrative && activeMediaAiNarrative && activeMediaAiNarrative.rekomendasiStrategi.length > 0) {
      return activeMediaAiNarrative.rekomendasiStrategi;
    }
    return mediaSynthesis.rekomendasiStrategi;
  }, [useMediaAiNarrative, activeMediaAiNarrative, mediaSynthesis.rekomendasiStrategi]);

  const mediaPeriodLabel =
    mediaMonth === 'ALL' ? 'Semua Periode (Kumulatif)' : formatMonthLabelIndo(mediaMonth);

  const mediaSourceCaption = useMemo(() => {
    if (useMediaAiNarrative && activeMediaAiNarrative) {
      let generatedLabel = '';
      if (activeMediaAiNarrative.generatedAt) {
        try {
          generatedLabel = `${new Date(activeMediaAiNarrative.generatedAt).toLocaleString('id-ID', {
            day: 'numeric',
            month: 'short',
            year: 'numeric',
            hour: '2-digit',
            minute: '2-digit',
            timeZone: 'Asia/Jakarta',
          })} WIB`;
        } catch {
          generatedLabel = activeMediaAiNarrative.generatedAt;
        }
      }
      return `Sumber Narasi: Narasi AI Tersimpan (${activeMediaAiNarrative.modelLabel}${generatedLabel ? ` · ${generatedLabel}` : ''}${activeMediaAiNarrative.generatedBy ? ` · oleh ${activeMediaAiNarrative.generatedBy}` : ''})`;
    }
    if (mediaNarrativeSource === 'ai' && !activeMediaAiNarrative) {
      return 'Sumber Narasi: Analisis Lokal Otomatis (belum ada Narasi AI tersimpan untuk periode ini)';
    }
    return 'Sumber Narasi: Sintesis Lokal Otomatis (data kliping berita & kalender konten)';
  }, [useMediaAiNarrative, activeMediaAiNarrative, mediaNarrativeSource]);

  const rows: ReportRow[] = useMemo(() => {
    if (reportType === 'analisis-media') return [];
    if (reportType === 'agenda') {
      return snapshot.agenda
        .filter((a) => a.tanggal >= dateStart && a.tanggal <= dateEnd)
        .sort((a, b) => (a.tanggal + a.jamMulai).localeCompare(b.tanggal + b.jamMulai))
        .map((a, idx) => ({
          no: idx + 1,
          col1: formatTanggalIndo(a.tanggal),
          col2: formatRentangJamWib(a.jamMulai, a.jamSelesai),
          col3: a.judul,
          col4: a.namaPimpinan,
          col5: a.lokasi,
          col6: a.status,
        }));
    }
    if (reportType === 'peminjaman') {
      return snapshot.peminjaman
        .filter((p) => p.tanggalMulai >= dateStart && p.tanggalMulai <= dateEnd)
        .map((p, idx) => ({
          no: idx + 1,
          col1: formatTanggalIndo(p.tanggalMulai),
          col2: formatRentangJamWib(p.jamMulai, p.jamSelesai),
          col3: p.namaAset,
          col4: p.namaPemohon,
          col5: p.tujuan,
          col6: p.status,
        }));
    }
    if (reportType === 'atk') {
      return snapshot.permintaanAtk.map((r, idx) => ({
        no: idx + 1,
        col1: formatTanggalIndo(r.tanggal),
        col2: r.reqId,
        col3: r.items.map((i) => `${i.namaBarang} (${i.jumlah} ${i.satuan})`).join(', '),
        col4: r.namaPemohon,
        col5: r.keperluan,
        col6: r.status,
      }));
    }
    if (reportType === 'rencana-belanja') {
      const activeSlice = resolveActiveBudgetSlice({
        rencanaBelanja: snapshot.rencanaBelanja,
        paguBelanja: paguBelanjaList,
        revisiBelanja: revisiList,
        paguDokumen: snapshot.paguDokumen,
        defaultPaguByYear: snapshot.config.defaultPaguByYear,
        tahun: Number(activeBudgetYear),
      });
      const yearUnitFiltered = activeSlice.rencanaBelanja.filter((r) => {
        if (isFaDetailRencanaRecord(r, snapshot.paguDokumen)) return false;
        if (Number(r.tahun) !== Number(activeBudgetYear)) return false;
        if (unitFilter !== 'ALL' && r.unitId !== unitFilter) return false;
        if (bulanFilter !== 'ALL' && Number(r.bulan) !== bulanFilter) return false;
        return true;
      });

      const activePlansOnly = yearUnitFiltered.filter(
        (r) => Boolean(r.bulan) || (Number(r.targetRealisasi) || 0) > 0,
      );
      const sourceRows = activePlansOnly.length > 0 ? activePlansOnly : yearUnitFiltered;

      return [...sourceRows]
        .sort((a, b) => {
          const monthA = a.bulan ? Number(a.bulan) : (Number(a.triwulan) - 1) * 3 + 1;
          const monthB = b.bulan ? Number(b.bulan) : (Number(b.triwulan) - 1) * 3 + 1;
          if (monthA !== monthB) return monthA - monthB;
          const unitCompare = (a.unitId || '').localeCompare(b.unitId || '');
          if (unitCompare !== 0) return unitCompare;
          return (a.akunBelanja || '').localeCompare(b.akunBelanja || '');
        })
        .map((r, idx) => {
          const unit = snapshot.unitKerja.find((u) => u.unitId === r.unitId);
          const hasMonth = Boolean(r.bulan && r.bulan >= 1 && r.bulan <= 12);
          let sisaPagu = Number(r.pagu) || 0;

          if (hasMonth && r.bulan) {
            const info = computeMonthlyEffectivePagu({
              rencanaBelanja: snapshot.rencanaBelanja,
              paguBelanja: paguBelanjaList,
              revisiBelanja: revisiList,
              realisasiBelanja: snapshot.realisasiBelanja,
              paguDokumen: snapshot.paguDokumen,
              defaultPaguByYear: snapshot.config.defaultPaguByYear,
              tahun: Number(r.tahun),
              bulan: Number(r.bulan),
              unitId: r.unitId,
              jenisBelanja: resolveJenisBelanjaKode(r.akunBelanja, r.jenisBelanja),
              akunBelanja: r.akunBelanja,
              uraian: r.uraian,
            });
            if (info.paguAwal > 0 || info.akumulasiRevisi !== 0) {
              sisaPagu = info.paguTersedia;
            }
          }

          const nominalRencana = Number(r.targetRealisasi) || 0;
          const twKey = (r.triwulan >= 1 && r.triwulan <= 4 ? r.triwulan : 1) as 1 | 2 | 3 | 4;
          const bulanLabel = hasMonth ? formatBulanNama(r.bulan) : `TW ${TRIWULAN_ROMAN[twKey]}`;

          return {
            no: idx + 1,
            col1: unit?.namaUnit || unit?.kodeUnit || r.unitId,
            col2: bulanLabel,
            col3: r.akunBelanja || '-',
            col4: r.uraian || '-',
            col5: formatRupiah(sisaPagu),
            col6: formatRupiah(nominalRencana),
            numericCol6: nominalRencana,
          };
        });
    }
    return snapshot.realisasiBelanja.map((b, idx) => {
      const unit = snapshot.unitKerja.find((u) => u.unitId === b.unitId);
      return {
        no: idx + 1,
        col1: `${b.tahun} TW ${b.triwulan}`,
        col2: `Bulan ${b.bulan}`,
        col3: b.keterangan,
        col4: unit?.namaUnit || b.unitId,
        col5: formatRupiah(b.nominalRealisasi),
        col6: 'Tercatat',
      };
    });
  }, [reportType, dateStart, dateEnd, snapshot, activeBudgetYear, bulanFilter, unitFilter, revisiList, paguBelanjaList]);

  const totalNominalRencana = useMemo(() => {
    if (reportType !== 'rencana-belanja') return 0;
    return rows.reduce((sum, r) => sum + (r.numericCol6 || 0), 0);
  }, [reportType, rows]);

  const headers = useMemo(() => {
    if (reportType === 'agenda') return ['No', 'Tanggal', 'Waktu', 'Uraian Agenda', 'Pimpinan', 'Lokasi', 'Status'];
    if (reportType === 'peminjaman') return ['No', 'Tanggal', 'Jam', 'Kendaraan / Peralatan', 'Pemohon', 'Tujuan', 'Status'];
    if (reportType === 'atk') return ['No', 'Tanggal', 'Kode', 'Rincian Item ATK', 'Pemohon', 'Keperluan', 'Status'];
    if (reportType === 'rencana-belanja') {
      return ['No', 'Unit Kerja', 'Bulan', 'Akun', 'Uraian/Kegiatan', 'Sisa Pagu', 'Nominal Rencana Belanja'];
    }
    return ['No', 'Periode', 'Bulan', 'Uraian Realisasi', 'Unit Kerja', 'Nominal', 'Status'];
  }, [reportType]);

  const titleLabel = useMemo(() => {
    if (reportType === 'agenda') return 'LAPORAN JADWAL AGENDA PIMPINAN';
    if (reportType === 'peminjaman') return 'LAPORAN PEMINJAMAN KENDARAAN & PERALATAN';
    if (reportType === 'atk') return 'LAPORAN PERMINTAAN & DISTRIBUSI ATK';
    if (reportType === 'rencana-belanja') return 'LAPORAN RENCANA BELANJA';
    if (reportType === 'analisis-media') return 'LAPORAN ANALISIS MEDIA & REKOMENDASI KONTEN';
    return 'LAPORAN REALISASI BELANJA UNIT KERJA';
  }, [reportType]);

  const subtitleLabel = useMemo(() => {
    if (reportType === 'rencana-belanja') {
      const unitObj = snapshot.unitKerja.find((u) => u.unitId === unitFilter);
      const unitLabel = unitFilter === 'ALL' ? 'Semua Unit Kerja' : unitObj?.namaUnit || unitFilter;
      const bulanLabel = bulanFilter === 'ALL' ? 'Semua Bulan' : `Bulan ${formatBulanNama(bulanFilter)}`;
      return `Tahun Anggaran ${activeBudgetYear} · ${bulanLabel} · ${unitLabel}`;
    }
    if (reportType === 'analisis-media') {
      return `Periode: ${mediaPeriodLabel}`;
    }
    return `Periode: ${formatTanggalIndo(dateStart)} s.d. ${formatTanggalIndo(dateEnd)}`;
  }, [reportType, activeBudgetYear, bulanFilter, unitFilter, snapshot.unitKerja, mediaPeriodLabel, dateStart, dateEnd]);

  const rowsPerPage = isLandscape ? 14 : 20;

  // Paginasi pratinjau halaman resmi
  const pages = useMemo(() => {
    const chunks: Array<ReportRow[]> = [];
    for (let i = 0; i < rows.length; i += rowsPerPage) {
      chunks.push(rows.slice(i, i + rowsPerPage));
    }
    return chunks.length > 0 ? chunks : [[]];
  }, [rows, rowsPerPage]);

  const handleExportPdf = () => {
    if (isMediaReport) {
      try {
        exportMediaReportPdf({
          config: snapshot.config,
          periodLabel: mediaPeriodLabel,
          todayIso: today,
          synthesis: mediaSynthesis,
          activeAiNarrative: activeMediaAiNarrative,
          useAiNarrative: useMediaAiNarrative,
          recommendations: mediaRecommendations,
          sourceCaption: mediaSourceCaption,
          fileSuffix: mediaMonth,
        });
        notify('success', 'Laporan Analisis Media (PDF) berhasil diekspor.');
      } catch (err) {
        notify('error', err instanceof Error ? err.message : 'Gagal membuat PDF Laporan Analisis Media.');
      }
      return;
    }
    try {
      const doc = new jsPDF({
        orientation: isLandscape ? 'landscape' : 'portrait',
        unit: 'mm',
        format: 'a4',
      });
      const pageWidth = doc.internal.pageSize.getWidth();
      const pageHeight = doc.internal.pageSize.getHeight();
      const marginX = 14;
      const usableWidth = pageWidth - marginX * 2;

      const drawLetterheadAndTitle = (includeSubtitle = true) => {
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(11);
        doc.text(snapshot.config.namaKementerian, pageWidth / 2, 15, { align: 'center' });
        doc.setFontSize(10);
        doc.text(snapshot.config.namaEselon1, pageWidth / 2, 20, { align: 'center' });
        doc.setFontSize(11);
        doc.text(snapshot.config.namaInstansi.toUpperCase(), pageWidth / 2, 25, { align: 'center' });
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(8);
        doc.text(snapshot.config.alamatKantor, pageWidth / 2, 30, { align: 'center' });
        doc.setLineWidth(0.7);
        doc.line(marginX, 33, pageWidth - marginX, 33);
        doc.setLineWidth(0.2);
        doc.line(marginX, 34.2, pageWidth - marginX, 34.2);

        doc.setFont('helvetica', 'bold');
        doc.setFontSize(10);
        doc.text(titleLabel, pageWidth / 2, 41, { align: 'center' });
        if (includeSubtitle) {
          doc.setFont('helvetica', 'normal');
          doc.setFontSize(8.5);
          doc.text(subtitleLabel, pageWidth / 2, 46, { align: 'center' });
        }
      };

      const colWidths = isLandscape
        ? [10, 38, 24, 48, 77, 36, 36] // total = 269 mm (297 - 28)
        : [10, 24, 22, 54, 32, 28, 18]; // total = 188 mm
      const colX = [marginX];
      for (let c = 0; c < colWidths.length - 1; c++) colX.push(colX[c] + colWidths[c]);

      const rightAlignedCols = isLandscape ? new Set([5, 6]) : new Set<number>();

      const drawTableHeader = (startY: number) => {
        doc.setFillColor(9, 38, 83);
        doc.rect(marginX, startY - 4.5, usableWidth, 7.5, 'F');
        doc.setTextColor(255, 255, 255);
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(7.5);
        headers.forEach((h, i) => {
          if (rightAlignedCols.has(i)) {
            doc.text(h, colX[i] + colWidths[i] - 1.5, startY + 0.5, { align: 'right' });
          } else {
            doc.text(h, colX[i] + 1.5, startY + 0.5);
          }
        });
        doc.setTextColor(20, 20, 20);
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(7.5);
      };

      if (isLandscape) {
        drawLetterheadAndTitle(true);
        let y = 53;
        drawTableHeader(y);
        y += 3; // bottom of header rect (53 - 4.5 + 7.5 = 56)

        if (rows.length === 0) {
          doc.setDrawColor(203, 213, 225);
          doc.rect(marginX, y, usableWidth, 10, 'S');
          doc.setTextColor(100, 116, 139);
          doc.text('Tidak ada data rencana belanja untuk filter yang dipilih.', pageWidth / 2, y + 6.5, {
            align: 'center',
          });
          doc.setTextColor(20, 20, 20);
          y += 10;
        } else {
          rows.forEach((r, rowIdx) => {
            const vals = [String(r.no), r.col1, r.col2, r.col3, r.col4, r.col5, r.col6];
            const wrappedCols = vals.map((val, ci) => {
              const lines = doc.splitTextToSize(String(val || '-'), colWidths[ci] - 3) as string[];
              return lines.slice(0, 3);
            });
            const maxLines = Math.max(1, ...wrappedCols.map((lines) => lines.length));
            const rowHeight = Math.max(7.5, maxLines * 3.8 + 3);

            if (y + rowHeight > pageHeight - 20) {
              doc.addPage();
              drawLetterheadAndTitle(true);
              y = 53;
              drawTableHeader(y);
              y += 3;
            }

            if (rowIdx % 2 === 1) {
              doc.setFillColor(243, 245, 249);
              doc.rect(marginX, y, usableWidth, rowHeight, 'F');
            }
            doc.setDrawColor(203, 213, 225);
            doc.rect(marginX, y, usableWidth, rowHeight, 'S');
            for (let c = 1; c < colX.length; c++) {
              doc.line(colX[c], y, colX[c], y + rowHeight);
            }

            doc.setTextColor(20, 20, 20);
            doc.setFont('helvetica', 'normal');
            doc.setFontSize(7.5);
            wrappedCols.forEach((lines, ci) => {
              lines.forEach((line, lineIdx) => {
                const textY = y + 4.5 + lineIdx * 3.8;
                if (rightAlignedCols.has(ci)) {
                  doc.text(line, colX[ci] + colWidths[ci] - 1.5, textY, { align: 'right' });
                } else {
                  doc.text(line, colX[ci] + 1.5, textY);
                }
              });
            });

            y += rowHeight;
          });

          // Baris Total Nominal Rencana Belanja
          const totalRowHeight = 8;
          if (y + totalRowHeight > pageHeight - 20) {
            doc.addPage();
            drawLetterheadAndTitle(true);
            y = 53;
            drawTableHeader(y);
            y += 3;
          }
          doc.setFillColor(241, 245, 249);
          doc.setDrawColor(203, 213, 225);
          doc.rect(marginX, y, usableWidth, totalRowHeight, 'FD');
          doc.line(colX[6], y, colX[6], y + totalRowHeight);
          doc.setTextColor(20, 20, 20);
          doc.setFont('helvetica', 'bold');
          doc.setFontSize(7.5);
          doc.text('Total Nominal Rencana Belanja', colX[0] + 2, y + 5.2);
          doc.text(formatRupiah(totalNominalRencana), colX[6] + colWidths[6] - 1.5, y + 5.2, {
            align: 'right',
          });
          doc.setFont('helvetica', 'normal');
          y += totalRowHeight;
        }

        // Blok tanda tangan
        if (y + 38 > pageHeight - 12) {
          doc.addPage();
          y = 24;
        } else {
          y += 8;
        }
        doc.setFontSize(8.5);
        doc.text(`Bandar Lampung, ${formatTanggalIndo(today)}`, pageWidth - 78, y);
        doc.text(snapshot.config.pejabatPenandatanganJabatan, pageWidth - 78, y + 5);
        doc.setFont('helvetica', 'bold');
        doc.text(snapshot.config.pejabatPenandatanganNama, pageWidth - 78, y + 23);
        doc.setFont('helvetica', 'normal');
        doc.text(`NIP ${snapshot.config.pejabatPenandatanganNip}`, pageWidth - 78, y + 28);

        const totalPages = doc.getNumberOfPages();
        for (let p = 1; p <= totalPages; p++) {
          doc.setPage(p);
          doc.setFontSize(7.5);
          doc.setTextColor(100, 116, 139);
          doc.text(
            `Halaman ${p} dari ${totalPages} · Format A4 Landscape · Dicetak melalui PINTU v3.0`,
            marginX,
            pageHeight - 10,
          );
          doc.setTextColor(20, 20, 20);
        }
      } else {
        pages.forEach((chunk, pageIdx) => {
          if (pageIdx > 0) doc.addPage();
          drawLetterheadAndTitle(true);

          let y = 54;
          drawTableHeader(y);

          y += 6;
          doc.setTextColor(20, 20, 20);
          doc.setFont('helvetica', 'normal');
          doc.setFontSize(7.5);

          chunk.forEach((r, rowIdx) => {
            if (rowIdx % 2 === 1) {
              doc.setFillColor(243, 245, 249);
              doc.rect(marginX, y - 3.5, usableWidth, 8, 'F');
            }
            const vals = [String(r.no), r.col1, r.col2, r.col3, r.col4, r.col5, r.col6];
            vals.forEach((val, ci) => {
              const wrapped = doc.splitTextToSize(String(val || '-'), colWidths[ci] - 2);
              doc.text(wrapped[0] || '-', colX[ci] + 1, y + 0.5);
            });
            y += 8;
          });

          // Blok tanda tangan pada halaman terakhir
          if (pageIdx === pages.length - 1) {
            const sigY = Math.min(pageHeight - 49, y + 12);
            doc.setFontSize(8.5);
            doc.text(`Bandar Lampung, ${formatTanggalIndo(today)}`, pageWidth - 75, sigY);
            doc.text(snapshot.config.pejabatPenandatanganJabatan, pageWidth - 75, sigY + 5);
            doc.setFont('helvetica', 'bold');
            doc.text(snapshot.config.pejabatPenandatanganNama, pageWidth - 75, sigY + 24);
            doc.setFont('helvetica', 'normal');
            doc.text(`NIP ${snapshot.config.pejabatPenandatanganNip}`, pageWidth - 75, sigY + 29);
          }

          doc.setFontSize(7.5);
          doc.setTextColor(100, 116, 139);
          doc.text(`Halaman ${pageIdx + 1} dari ${pages.length} · Dicetak melalui PINTU v3.0`, marginX, pageHeight - 10);
          doc.setTextColor(20, 20, 20);
        });
      }

      doc.save(`PINTU_${reportType}_${today}.pdf`);
      notify('success', 'Berkas PDF resmi berhasil diekspor.');
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Gagal membuat PDF.');
    }
  };

  return (
    <div className="min-w-0 space-y-5">
      {isLandscape && (
        <style media="print">{`@page { size: A4 landscape; margin: 10mm; }`}</style>
      )}
      <div className="no-print flex min-w-0 flex-col gap-4 overflow-hidden rounded-xl border border-[#E5EAF1] bg-white p-4 sm:flex-row sm:items-center sm:justify-between sm:p-5 dark:border-[#1E3557] dark:bg-[#0C1E3A]">
        <div className="min-w-0 flex-1">
          <h1 className="font-display text-lg font-bold text-slate-900 sm:text-xl dark:text-white">
            Cetak Laporan Resmi (PDF)
          </h1>
          <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
            Pratinjau Kop Surat Kemenkeu / Kanwil DJPb Lampung ·{' '}
            {isLandscape
              ? 'Format A4 Landscape'
              : isMediaReport
                ? 'Format A4 Portrait · Narasi & Rekomendasi Konten'
                : `Paginasi ${rowsPerPage} baris/hal`}
          </p>
        </div>

        <div className="grid grid-cols-2 gap-2 sm:flex sm:shrink-0 sm:items-center">
          <button
            type="button"
            onClick={handleExportPdf}
            className="inline-flex min-h-[44px] w-full items-center justify-center gap-1.5 rounded-lg bg-pintu-primary px-3 py-2 text-xs font-semibold whitespace-nowrap text-pintu-on-primary hover:bg-pintu-secondary sm:min-h-[38px] sm:w-auto sm:px-4"
          >
            <Download className="h-4 w-4 shrink-0 text-pintu-accent" />
            <span className="truncate">Ekspor PDF{isLandscape ? ' (Landscape)' : ''}</span>
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex min-h-[44px] w-full items-center justify-center gap-1.5 rounded-lg border border-pintu-primary px-3 py-2 text-xs font-semibold whitespace-nowrap text-pintu-ink hover:bg-slate-50 sm:min-h-[38px] sm:w-auto sm:px-4 dark:border-pintu-accent dark:text-pintu-accent-dark dark:hover:bg-slate-800/40"
          >
            <Printer className="h-4 w-4 shrink-0" />
            <span className="truncate">Cetak Browser</span>
          </button>
        </div>
      </div>

      {/* Filter Laporan */}
      <div className="no-print w-full min-w-0 max-w-full overflow-hidden rounded-xl border border-[#E5EAF1] bg-white p-4 text-xs text-slate-700 dark:border-[#1E3557] dark:bg-[#0C1E3A] dark:text-slate-200">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2 border-b border-[#E5EAF1] pb-2.5 dark:border-[#1E3557]">
          <div className="flex min-w-0 items-center gap-2 font-semibold text-slate-800 dark:text-slate-100">
            <FileText className="h-4 w-4 shrink-0 text-pintu-ink dark:text-pintu-accent-dark" />
            <span className="truncate">Parameter &amp; Filter Laporan</span>
          </div>
          <span className="font-mono-tabular shrink-0 rounded-md bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-600 dark:bg-[#091830] dark:text-slate-300">
            {isMediaReport
              ? `${mediaSynthesis.totalBerita} berita · ${mediaRecommendations.length} rekomendasi`
              : `${rows.length} data · ${pages.length} halaman`}
          </span>
        </div>

        <div className="grid w-full min-w-0 grid-cols-[minmax(0,1fr)] gap-3 md:grid-cols-12 md:items-end">
          <div className="w-full min-w-0 max-w-full overflow-hidden md:col-span-5">
            <label className="block w-full min-w-0 max-w-full">
              <span className="mb-1 block text-[11px] font-semibold tracking-wide text-slate-500 uppercase dark:text-slate-400">
                Jenis Laporan
              </span>
              <div className="relative w-full min-w-0 max-w-full overflow-hidden">
                <select
                  value={reportType}
                  onChange={(e) => setReportType(e.target.value as ReportType)}
                  className="min-h-[44px] w-full min-w-0 max-w-full appearance-none truncate rounded-lg border border-[#E5EAF1] bg-white py-2 pr-9 pl-3 text-xs font-medium text-slate-900 focus:border-pintu-primary focus:outline-none sm:min-h-[38px] dark:border-[#1E3557] dark:bg-[#091830] dark:text-white"
                >
                  <option value="agenda">Laporan Agenda Pimpinan</option>
                  <option value="peminjaman">Laporan Peminjaman Kendaraan &amp; Peralatan</option>
                  <option value="atk">Laporan Permintaan ATK</option>
                  <option value="rencana-belanja">Laporan Rencana Belanja</option>
                  <option value="belanja">Laporan Realisasi Belanja</option>
                  <option value="analisis-media">Laporan Analisis Media</option>
                </select>
                <ChevronDown className="pointer-events-none absolute top-1/2 right-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
              </div>
            </label>
          </div>

          {reportType === 'rencana-belanja' ? (
            <div className="grid w-full min-w-0 max-w-full grid-cols-[minmax(0,1fr)_minmax(0,1fr)] gap-2.5 sm:grid-cols-3 md:col-span-7">
              <label className="block min-w-0 max-w-full overflow-hidden">
                <span className="mb-1 block text-[11px] font-semibold tracking-wide text-slate-500 uppercase dark:text-slate-400">
                  Tahun
                </span>
                <div className="relative w-full min-w-0 max-w-full overflow-hidden">
                  <select
                    value={activeBudgetYear}
                    onChange={(e) => setSelectedTahun(Number(e.target.value))}
                    className="font-mono-tabular min-h-[44px] w-full min-w-0 max-w-full appearance-none truncate rounded-lg border border-[#E5EAF1] bg-white py-2 pr-8 pl-2.5 text-xs text-slate-900 focus:border-pintu-primary focus:outline-none sm:min-h-[38px] dark:border-[#1E3557] dark:bg-[#091830] dark:text-white"
                  >
                    {availableBudgetYears.map((yr) => (
                      <option key={yr} value={yr}>
                        {yr}
                      </option>
                    ))}
                  </select>
                  <ChevronDown className="pointer-events-none absolute top-1/2 right-2.5 h-4 w-4 -translate-y-1/2 text-slate-400" />
                </div>
              </label>

              <label className="block min-w-0 max-w-full overflow-hidden">
                <span className="mb-1 block text-[11px] font-semibold tracking-wide text-slate-500 uppercase dark:text-slate-400">
                  Bulan
                </span>
                <div className="relative w-full min-w-0 max-w-full overflow-hidden">
                  <select
                    value={bulanFilter}
                    onChange={(e) => setBulanFilter(e.target.value === 'ALL' ? 'ALL' : Number(e.target.value))}
                    className="min-h-[44px] w-full min-w-0 max-w-full appearance-none truncate rounded-lg border border-[#E5EAF1] bg-white py-2 pr-8 pl-2.5 text-xs text-slate-900 focus:border-pintu-primary focus:outline-none sm:min-h-[38px] dark:border-[#1E3557] dark:bg-[#091830] dark:text-white"
                  >
                    <option value="ALL">Semua Bulan</option>
                    {BULAN_NAMES.map((nama, idx) => (
                      <option key={nama} value={idx + 1}>
                        {nama}
                      </option>
                    ))}
                  </select>
                  <ChevronDown className="pointer-events-none absolute top-1/2 right-2.5 h-4 w-4 -translate-y-1/2 text-slate-400" />
                </div>
              </label>

              <label className="col-span-2 block min-w-0 max-w-full overflow-hidden sm:col-span-1">
                <span className="mb-1 block text-[11px] font-semibold tracking-wide text-slate-500 uppercase dark:text-slate-400">
                  Unit Kerja
                </span>
                <div className="relative w-full min-w-0 max-w-full overflow-hidden">
                  <select
                    value={unitFilter}
                    onChange={(e) => setUnitFilter(e.target.value)}
                    className="min-h-[44px] w-full min-w-0 max-w-full appearance-none truncate rounded-lg border border-[#E5EAF1] bg-white py-2 pr-8 pl-2.5 text-xs text-slate-900 focus:border-pintu-primary focus:outline-none sm:min-h-[38px] dark:border-[#1E3557] dark:bg-[#091830] dark:text-white"
                  >
                    <option value="ALL">Semua Unit Kerja</option>
                    {unit2List.map((u) => (
                      <option key={u.unitId} value={u.unitId}>
                        {u.namaUnit}
                      </option>
                    ))}
                  </select>
                  <ChevronDown className="pointer-events-none absolute top-1/2 right-2.5 h-4 w-4 -translate-y-1/2 text-slate-400" />
                </div>
              </label>
            </div>
          ) : isMediaReport ? (
            <div className="grid w-full min-w-0 max-w-full grid-cols-[minmax(0,1fr)] gap-2.5 sm:grid-cols-2 md:col-span-7">
              <label className="block min-w-0 max-w-full overflow-hidden">
                <span className="mb-1 block text-[11px] font-semibold tracking-wide text-slate-500 uppercase dark:text-slate-400">
                  Periode Analisis Media
                </span>
                <div className="relative w-full min-w-0 max-w-full overflow-hidden">
                  <select
                    value={mediaMonth}
                    onChange={(e) => setMediaMonth(e.target.value)}
                    className="min-h-[44px] w-full min-w-0 max-w-full appearance-none truncate rounded-lg border border-[#E5EAF1] bg-white py-2 pr-8 pl-2.5 text-xs text-slate-900 focus:border-pintu-primary focus:outline-none sm:min-h-[38px] dark:border-[#1E3557] dark:bg-[#091830] dark:text-white"
                  >
                    {availableMediaMonths.map((mk) => (
                      <option key={mk} value={mk}>
                        {formatMonthLabelIndo(mk)}
                        {mediaAiMap[mk] ? ' (Ada Narasi AI)' : ''}
                      </option>
                    ))}
                    <option value="ALL">Semua Periode (Kumulatif)</option>
                  </select>
                  <ChevronDown className="pointer-events-none absolute top-1/2 right-2.5 h-4 w-4 -translate-y-1/2 text-slate-400" />
                </div>
              </label>
              <label className="block min-w-0 max-w-full overflow-hidden">
                <span className="mb-1 block text-[11px] font-semibold tracking-wide text-slate-500 uppercase dark:text-slate-400">
                  Sumber Narasi
                </span>
                <div className="relative w-full min-w-0 max-w-full overflow-hidden">
                  <select
                    value={mediaNarrativeSource}
                    onChange={(e) => setMediaNarrativeSource(e.target.value as MediaNarrativeSource)}
                    className="min-h-[44px] w-full min-w-0 max-w-full appearance-none truncate rounded-lg border border-[#E5EAF1] bg-white py-2 pr-8 pl-2.5 text-xs text-slate-900 focus:border-pintu-primary focus:outline-none sm:min-h-[38px] dark:border-[#1E3557] dark:bg-[#091830] dark:text-white"
                  >
                    <option value="auto">Utamakan AI (fallback lokal)</option>
                    <option value="ai">Narasi AI Tersimpan</option>
                    <option value="lokal">Sintesis Lokal Otomatis</option>
                  </select>
                  <ChevronDown className="pointer-events-none absolute top-1/2 right-2.5 h-4 w-4 -translate-y-1/2 text-slate-400" />
                </div>
              </label>
            </div>
          ) : (
            <div className="grid w-full min-w-0 max-w-full grid-cols-[minmax(0,1fr)] gap-2.5 sm:grid-cols-2 md:col-span-7">
              <label className="block min-w-0 max-w-full overflow-hidden">
                <span className="mb-1 block text-[11px] font-semibold tracking-wide text-slate-500 uppercase dark:text-slate-400">
                  Dari Tanggal
                </span>
                <input
                  type="date"
                  value={dateStart}
                  onChange={(e) => setDateStart(e.target.value)}
                  className="font-mono-tabular min-h-[44px] w-full min-w-0 max-w-full rounded-lg border border-[#E5EAF1] bg-white px-2.5 py-2 text-xs text-slate-900 focus:border-pintu-primary focus:outline-none sm:min-h-[38px] dark:border-[#1E3557] dark:bg-[#091830] dark:text-white"
                />
              </label>
              <label className="block min-w-0 max-w-full overflow-hidden">
                <span className="mb-1 block text-[11px] font-semibold tracking-wide text-slate-500 uppercase dark:text-slate-400">
                  Sampai Tanggal
                </span>
                <input
                  type="date"
                  value={dateEnd}
                  onChange={(e) => setDateEnd(e.target.value)}
                  className="font-mono-tabular min-h-[44px] w-full min-w-0 max-w-full rounded-lg border border-[#E5EAF1] bg-white px-2.5 py-2 text-xs text-slate-900 focus:border-pintu-primary focus:outline-none sm:min-h-[38px] dark:border-[#1E3557] dark:bg-[#091830] dark:text-white"
                />
              </label>
            </div>
          )}
        </div>
      </div>

      {/* Pratinjau Dokumen Resmi */}
      {isMediaReport ? (
        <div className="mx-auto w-full max-w-[900px] min-w-0 space-y-5 rounded-xl border border-[#E5EAF1] bg-white p-4 text-slate-900 shadow-sm sm:p-8 print:border-0 print:p-0 print:shadow-none">
          {/* Kop Surat */}
          <div className="border-b-2 border-slate-900 pb-3 text-center">
            <p className="text-xs font-bold tracking-wide">{snapshot.config.namaKementerian}</p>
            <p className="text-xs font-semibold">{snapshot.config.namaEselon1}</p>
            <p className="text-sm font-bold">{snapshot.config.namaInstansi.toUpperCase()}</p>
            <p className="mt-0.5 text-[11px] text-slate-600">{snapshot.config.alamatKantor}</p>
          </div>

          <div className="text-center">
            <h2 className="text-sm font-bold">{titleLabel}</h2>
            <p className="text-xs text-slate-600">{subtitleLabel}</p>
            <p className="mt-0.5 text-[10px] text-slate-500">{mediaSourceCaption}</p>
          </div>

          {/* Bagian I: Ringkasan Indikator */}
          <div className="space-y-2.5">
            <h3 className="bg-[#092653] px-3 py-1.5 text-[11px] font-bold text-white">
              I. RINGKASAN INDIKATOR PEMBERITAAN
            </h3>
            <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
              <div className="rounded border border-slate-300 bg-slate-50 p-2.5">
                <p className="text-[10px] font-semibold tracking-wide text-slate-500 uppercase">Total Kliping</p>
                <p className="font-mono-tabular mt-0.5 text-sm font-bold text-slate-900">
                  {mediaSynthesis.totalBerita} berita
                </p>
                <p className="text-[10px] text-slate-600">{mediaSynthesis.uniqueMediaCount} media unik</p>
              </div>
              <div className="rounded border border-slate-300 bg-slate-50 p-2.5">
                <p className="text-[10px] font-semibold tracking-wide text-slate-500 uppercase">Skor Sentimen (NSS)</p>
                <p className="font-mono-tabular mt-0.5 text-sm font-bold text-slate-900">
                  {mediaSynthesis.netSentimentScore > 0 ? '+' : ''}
                  {mediaSynthesis.netSentimentScore}
                </p>
                <p className="text-[10px] text-slate-600">Nada: {mediaSynthesis.dominantTone}</p>
              </div>
              <div className="rounded border border-slate-300 bg-slate-50 p-2.5">
                <p className="text-[10px] font-semibold tracking-wide text-slate-500 uppercase">Distribusi</p>
                <p className="font-mono-tabular mt-0.5 text-sm font-bold text-slate-900">
                  {mediaSynthesis.positifPct}% / {mediaSynthesis.netralPct}% / {mediaSynthesis.negatifPct}%
                </p>
                <p className="text-[10px] text-slate-600">
                  Pos {mediaSynthesis.positifCount} · Net {mediaSynthesis.netralCount} · Neg {mediaSynthesis.negatifCount}
                </p>
              </div>
              <div className="rounded border border-slate-300 bg-slate-50 p-2.5">
                <p className="text-[10px] font-semibold tracking-wide text-slate-500 uppercase">Risiko &amp; Triangulasi</p>
                <p className="font-mono-tabular mt-0.5 text-sm font-bold text-slate-900">
                  {mediaSynthesis.highRiskCount} risiko tinggi
                </p>
                <p className="text-[10px] text-slate-600">Triangulasi: {mediaSynthesis.triangulationStrength}</p>
              </div>
            </div>
          </div>

          {/* Bagian II: Narasi Analisis Sentimen & Triangulasi Pemberitaan */}
          <div className="space-y-3 text-xs leading-relaxed text-slate-800">
            <h3 className="bg-[#092653] px-3 py-1.5 text-[11px] font-bold text-white">
              II. NARASI ANALISIS SENTIMEN &amp; TRIANGULASI PEMBERITAAN
            </h3>
            {mediaSynthesis.totalBerita === 0 ? (
              <p className="rounded border border-dashed border-slate-300 p-4 text-center text-xs text-slate-500">
                Belum ada data kliping berita yang terekam pada periode ini sehingga narasi analisis belum dapat disusun.
              </p>
            ) : useMediaAiNarrative && activeMediaAiNarrative ? (
              <div className="space-y-3 text-[11.5px]">
                <div>
                  <p className="font-bold text-[#092653]">Ringkasan Eksekutif</p>
                  <p className="mt-0.5">{activeMediaAiNarrative.ringkasanEksekutif}</p>
                </div>
                <div>
                  <p className="font-bold text-[#092653]">Narasi Sentimen</p>
                  <p className="mt-0.5">{activeMediaAiNarrative.narasiSentimen}</p>
                </div>
                <div>
                  <p className="font-bold text-[#092653]">Catatan Triangulasi Lintas Media</p>
                  <p className="mt-0.5">{activeMediaAiNarrative.catatanTriangulasi}</p>
                </div>
                {activeMediaAiNarrative.sorotanLintasMedia.length > 0 && (
                  <div>
                    <p className="font-bold text-[#092653]">Sorotan Lintas Media</p>
                    <ul className="mt-1 list-disc space-y-0.5 pl-4">
                      {activeMediaAiNarrative.sorotanLintasMedia.map((s, i) => (
                        <li key={i}>{s}</li>
                      ))}
                    </ul>
                  </div>
                )}
                {activeMediaAiNarrative.holdingStatement && (
                  <div className="rounded border border-slate-300 bg-slate-50 p-3">
                    <p className="text-[10px] font-bold tracking-wide text-[#092653] uppercase">
                      Holding Statement (Usulan)
                    </p>
                    <p className="mt-1 italic text-slate-800">{activeMediaAiNarrative.holdingStatement}</p>
                  </div>
                )}
                {activeMediaAiNarrative.prioritasTujuhHari.length > 0 && (
                  <div>
                    <p className="font-bold text-[#092653]">Prioritas Tindak Lanjut 7 Hari</p>
                    <ul className="mt-1 list-disc space-y-0.5 pl-4">
                      {activeMediaAiNarrative.prioritasTujuhHari.map((p, i) => (
                        <li key={i}>{p}</li>
                      ))}
                    </ul>
                  </div>
                )}
                <div className="rounded border border-slate-200 bg-slate-50/70 p-3 space-y-1">
                  <p className="font-bold text-[#092653]">
                    Arah Strategi Komunikasi ({activeMediaAiNarrative.modeLabel})
                  </p>
                  <p><span className="font-semibold">Ringkasan Arah:</span> {activeMediaAiNarrative.ringkasanArah}</p>
                  <p><span className="font-semibold">Nada Komunikasi:</span> {activeMediaAiNarrative.nadaKomunikasi}</p>
                  <p><span className="font-semibold">Ritme Mingguan:</span> {activeMediaAiNarrative.ritmeMingguan}</p>
                  <p><span className="font-semibold">Fokus Audiens:</span> {activeMediaAiNarrative.fokusAudiens}</p>
                  {activeMediaAiNarrative.celahKomunikasi.length > 0 && (
                    <div className="pt-1">
                      <p className="font-semibold">Celah Komunikasi yang Perlu Ditutup:</p>
                      <ul className="mt-0.5 list-disc space-y-0.5 pl-4">
                        {activeMediaAiNarrative.celahKomunikasi.map((c, i) => (
                          <li key={i}>{c}</li>
                        ))}
                      </ul>
                    </div>
                  )}
                </div>
                <p className="text-[10px] text-slate-500">
                  Catatan: Narasi ini merupakan draf berbasis AI ({activeMediaAiNarrative.modelLabel}) yang disusun oleh{' '}
                  {activeMediaAiNarrative.generatedBy || '-'} dan wajib direviu sebelum rilis resmi.
                </p>
              </div>
            ) : (
              <div className="space-y-3 text-[11.5px]">
                {mediaSynthesis.narasiAspek.map((aspek) => (
                  <div key={aspek.key}>
                    <p className="font-bold text-[#092653]">
                      {aspek.nomor}. {aspek.judul} ({aspek.ringkasanLabel})
                    </p>
                    <p className="mt-0.5">{aspek.isi}</p>
                  </div>
                ))}
                {mediaSynthesis.strategiKomunikasi && (
                  <div className="rounded border border-slate-200 bg-slate-50/70 p-3 space-y-1">
                    <p className="font-bold text-[#092653]">
                      Arah Strategi Komunikasi ({mediaSynthesis.strategiKomunikasi.modeLabel})
                    </p>
                    <p><span className="font-semibold">Ringkasan Arah:</span> {mediaSynthesis.strategiKomunikasi.ringkasanArah}</p>
                    <p><span className="font-semibold">Nada Komunikasi:</span> {mediaSynthesis.strategiKomunikasi.nadaKomunikasi}</p>
                    <p><span className="font-semibold">Ritme Mingguan:</span> {mediaSynthesis.strategiKomunikasi.ritmeMingguan}</p>
                    <p><span className="font-semibold">Fokus Audiens:</span> {mediaSynthesis.strategiKomunikasi.fokusAudiens}</p>
                    {mediaSynthesis.strategiKomunikasi.celahKomunikasi.length > 0 && (
                      <div className="pt-1">
                        <p className="font-semibold">Celah Komunikasi yang Perlu Ditutup:</p>
                        <ul className="mt-0.5 list-disc space-y-0.5 pl-4">
                          {mediaSynthesis.strategiKomunikasi.celahKomunikasi.map((c, i) => (
                            <li key={i}>{c}</li>
                          ))}
                        </ul>
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Bagian III: Rekomendasi Konten */}
          <div className="space-y-2.5">
            <h3 className="bg-[#092653] px-3 py-1.5 text-[11px] font-bold text-white">
              III. REKOMENDASI KONTEN &amp; STRATEGI KOMUNIKASI ({mediaRecommendations.length} ITEM)
            </h3>
            {mediaRecommendations.length === 0 ? (
              <p className="rounded border border-dashed border-slate-300 p-4 text-center text-xs text-slate-500">
                Belum ada rekomendasi konten strategis untuk periode ini.
              </p>
            ) : (
              <div className="space-y-2.5">
                {mediaRecommendations.map((rec, idx) => (
                  <div key={rec.id || idx} className="overflow-hidden rounded border border-slate-300 text-[11px] print:break-inside-avoid">
                    <div
                      className={`flex flex-wrap items-center justify-between gap-2 border-b px-3 py-1.5 ${
                        rec.prioritas === 'Tinggi'
                          ? 'border-rose-200 bg-rose-50 text-slate-900'
                          : 'border-slate-200 bg-slate-100 text-slate-900'
                      }`}
                    >
                      <span className="font-bold">
                        {idx + 1}. {rec.judul}
                      </span>
                      <span
                        className={`text-[10px] font-bold uppercase ${
                          rec.prioritas === 'Tinggi' ? 'text-rose-700' : 'text-[#092653]'
                        }`}
                      >
                        Prioritas {rec.prioritas}
                      </span>
                    </div>
                    <div className="space-y-1 p-3 text-slate-800">
                      <p className="text-[10.5px] font-semibold text-slate-600">
                        Pilar: {rec.pilar} · Kanal: {rec.formatKanal} · Target: {rec.targetWaktu}
                        {rec.audiensSasaran ? ` · Audiens: ${rec.audiensSasaran}` : ''}
                      </p>
                      <p><span className="font-semibold">Dasar Data:</span> {rec.alasanData}</p>
                      <p><span className="font-semibold">Sudut Pesan:</span> {rec.sudutPesan}</p>
                      {rec.tujuanKomunikasi && (
                        <p><span className="font-semibold">Tujuan:</span> {rec.tujuanKomunikasi}</p>
                      )}
                      {rec.pesanUtama && rec.pesanUtama.length > 0 && (
                        <div>
                          <span className="font-semibold">Pesan Utama:</span>
                          <ul className="mt-0.5 list-disc space-y-0.5 pl-4">
                            {rec.pesanUtama.map((pm, pi) => (
                              <li key={pi}>{pm}</li>
                            ))}
                          </ul>
                        </div>
                      )}
                      {rec.kpiKeberhasilan && (
                        <p><span className="font-semibold">Indikator / KPI:</span> {rec.kpiKeberhasilan}</p>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="mt-8 flex justify-end text-xs">
            <div className="w-full max-w-[16rem] sm:w-64">
              <p>Bandar Lampung, {formatTanggalIndo(today)}</p>
              <p>{snapshot.config.pejabatPenandatanganJabatan}</p>
              <div className="h-16" />
              <p className="font-bold underline">{snapshot.config.pejabatPenandatanganNama}</p>
              <p className="font-mono-tabular">NIP {snapshot.config.pejabatPenandatanganNip}</p>
            </div>
          </div>

          <div className="flex flex-wrap justify-between gap-1 border-t border-slate-200 pt-2 text-[10px] text-slate-500">
            <span>Dokumen resmi PINTU · {snapshot.config.namaInstansi} · Laporan Analisis Media</span>
            <span>Format A4 Portrait</span>
          </div>
        </div>
      ) : (
      <div className="min-w-0 space-y-6">
        {pages.map((chunk, pageIdx) => (
          <div
            key={pageIdx}
            className={`mx-auto w-full min-w-0 overflow-hidden rounded-xl border border-[#E5EAF1] bg-white p-4 text-slate-900 shadow-sm sm:p-8 print:border-0 print:p-0 print:shadow-none print-page-break ${
              isLandscape ? 'max-w-[1120px]' : 'max-w-[900px]'
            }`}
          >
            {/* Kop Surat */}
            <div className="border-b-2 border-slate-900 pb-3 text-center">
              <p className="text-xs font-bold tracking-wide">{snapshot.config.namaKementerian}</p>
              <p className="text-xs font-semibold">{snapshot.config.namaEselon1}</p>
              <p className="text-sm font-bold">{snapshot.config.namaInstansi.toUpperCase()}</p>
              <p className="mt-0.5 text-[11px] text-slate-600">{snapshot.config.alamatKantor}</p>
            </div>

            <div className="my-4 text-center">
              <h2 className="text-sm font-bold">{titleLabel}</h2>
              <p className="text-xs text-slate-600">{subtitleLabel}</p>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full border-collapse border border-slate-300 text-left text-[11px]">
                <thead>
                  <tr className="bg-[#092653] text-white">
                    {headers.map((h, i) => (
                      <th
                        key={h}
                        className={`border border-slate-300 px-2 py-1.5 font-semibold ${
                          isLandscape && (i === 5 || i === 6) ? 'text-right' : ''
                        }`}
                      >
                        {h}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {chunk.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="border border-slate-300 py-6 text-center text-slate-500">
                        {reportType === 'rencana-belanja'
                          ? 'Tidak ada data rencana belanja untuk filter yang dipilih.'
                          : 'Tidak ada data pada rentang periode yang dipilih.'}
                      </td>
                    </tr>
                  ) : (
                    chunk.map((r, i) => (
                      <tr key={i} className={i % 2 === 1 ? 'bg-slate-50' : ''}>
                        <td className="font-mono-tabular border border-slate-300 px-2 py-1.5">{r.no}</td>
                        <td
                          className={`border border-slate-300 px-2 py-1.5 ${
                            isLandscape ? '' : 'font-mono-tabular whitespace-nowrap'
                          }`}
                        >
                          {r.col1}
                        </td>
                        <td className="font-mono-tabular border border-slate-300 px-2 py-1.5 whitespace-nowrap">
                          {r.col2}
                        </td>
                        <td className="border border-slate-300 px-2 py-1.5">{r.col3}</td>
                        <td className="border border-slate-300 px-2 py-1.5">{r.col4}</td>
                        <td
                          className={`border border-slate-300 px-2 py-1.5 ${
                            isLandscape ? 'font-mono-tabular text-right whitespace-nowrap' : ''
                          }`}
                        >
                          {r.col5}
                        </td>
                        <td
                          className={`border border-slate-300 px-2 py-1.5 ${
                            isLandscape ? 'font-mono-tabular text-right font-semibold whitespace-nowrap' : ''
                          }`}
                        >
                          {r.col6}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
                {reportType === 'rencana-belanja' && chunk.length > 0 && pageIdx === pages.length - 1 && (
                  <tfoot>
                    <tr className="bg-slate-100 font-bold text-slate-900">
                      <td colSpan={6} className="border border-slate-300 px-2 py-1.5">
                        Total Nominal Rencana Belanja
                      </td>
                      <td className="font-mono-tabular border border-slate-300 px-2 py-1.5 text-right whitespace-nowrap">
                        {formatRupiah(totalNominalRencana)}
                      </td>
                    </tr>
                  </tfoot>
                )}
              </table>
            </div>

            {pageIdx === pages.length - 1 && (
              <div className="mt-8 flex justify-end text-xs">
                <div className="w-full max-w-[16rem] sm:w-64">
                  <p>Bandar Lampung, {formatTanggalIndo(today)}</p>
                  <p>{snapshot.config.pejabatPenandatanganJabatan}</p>
                  <div className="h-16" />
                  <p className="font-bold underline">{snapshot.config.pejabatPenandatanganNama}</p>
                  <p className="font-mono-tabular">NIP {snapshot.config.pejabatPenandatanganNip}</p>
                </div>
              </div>
            )}

            <div className="mt-6 flex flex-wrap justify-between gap-1 border-t border-slate-200 pt-2 text-[10px] text-slate-500">
              <span>
                Dokumen resmi PINTU · {snapshot.config.namaInstansi}
                {isLandscape ? ' · A4 Landscape' : ''}
              </span>
              <span className="font-mono-tabular">
                Halaman {pageIdx + 1} dari {pages.length}
              </span>
            </div>
          </div>
        ))}
      </div>
      )}
    </div>
  );
};

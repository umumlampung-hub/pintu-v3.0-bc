import { jsPDF } from 'jspdf';
import type { AppConfiguration, MediaAiNarrativeRecord } from '../types/pintu';
import { formatTanggalIndo } from './formatters';
import type { MediaContentRecommendation, MediaSentimentSynthesis } from './mediaAnalysis';

/** Sanitize Unicode characters unsupported by jsPDF's built-in Helvetica (WinAnsi) font. */
function pdfSafeText(raw: unknown): string {
  return String(raw ?? '')
    .replace(/\u2013|\u2014/g, '-')
    .replace(/\u2018|\u2019/g, "'")
    .replace(/\u201C|\u201D/g, '"')
    .replace(/\u2026/g, '...')
    .replace(/\u2022/g, '-')
    .replace(/\u2192/g, '->')
    .replace(/\u2190/g, '<-')
    .replace(/\u2264/g, '<=')
    .replace(/\u2265/g, '>=')
    .replace(/\u00B7/g, '|')
    .replace(/\u00A0/g, ' ')
    .replace(/[^\x09\x0A\x0D\x20-\x7E\xA1-\xFF]/g, '');
}

export interface MediaReportPdfInput {
  config: AppConfiguration;
  periodLabel: string;
  todayIso: string;
  synthesis: MediaSentimentSynthesis;
  activeAiNarrative: MediaAiNarrativeRecord | null;
  useAiNarrative: boolean;
  recommendations: MediaContentRecommendation[];
  sourceCaption: string;
  fileSuffix: string;
}

export function exportMediaReportPdf(input: MediaReportPdfInput): void {
  const {
    config,
    periodLabel,
    todayIso,
    synthesis,
    activeAiNarrative,
    useAiNarrative,
    recommendations,
    sourceCaption,
    fileSuffix,
  } = input;

  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const marginX = 14;
  const usableWidth = pageWidth - marginX * 2;
  const bottomLimit = pageHeight - 18;
  let y = 15;

  const ensureSpace = (neededMm: number) => {
    if (y + neededMm > bottomLimit) {
      doc.addPage();
      y = 16;
    }
  };

  const drawSectionHeading = (numeral: string, title: string) => {
    ensureSpace(12);
    doc.setFillColor(9, 38, 83);
    doc.rect(marginX, y, usableWidth, 6.8, 'F');
    doc.setTextColor(255, 255, 255);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.5);
    doc.text(pdfSafeText(`${numeral}. ${title}`), marginX + 2.5, y + 4.6);
    doc.setTextColor(20, 20, 20);
    y += 10;
  };

  const drawSubHeading = (title: string) => {
    ensureSpace(7);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.5);
    doc.setTextColor(9, 38, 83);
    doc.text(pdfSafeText(title), marginX, y);
    doc.setTextColor(20, 20, 20);
    y += 4.3;
  };

  const drawParagraph = (text: string, fontSize = 8, lineHeight = 3.9, indent = 0, extraGap = 2.6) => {
    const clean = pdfSafeText(text).trim();
    if (!clean) return;
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(fontSize);
    doc.setTextColor(30, 41, 59);
    const lines = doc.splitTextToSize(clean, usableWidth - indent) as string[];
    for (let i = 0; i < lines.length; i++) {
      ensureSpace(lineHeight + 1);
      doc.text(lines[i], marginX + indent, y);
      y += lineHeight;
    }
    y += extraGap;
  };

  const drawBulletList = (items: string[], fontSize = 7.9, lineHeight = 3.7) => {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(fontSize);
    doc.setTextColor(30, 41, 59);
    items.forEach((raw) => {
      const clean = pdfSafeText(raw).trim();
      if (!clean) return;
      const lines = doc.splitTextToSize(clean, usableWidth - 5) as string[];
      ensureSpace(lineHeight + 1);
      lines.forEach((line, idx) => {
        if (idx > 0) ensureSpace(lineHeight + 1);
        doc.text(idx === 0 ? `- ${line}` : `  ${line}`, marginX + 1.5, y);
        y += lineHeight;
      });
      y += 0.8;
    });
    y += 1.8;
  };

  const drawKeyValueRow = (label: string, value: string) => {
    const cleanVal = pdfSafeText(value).trim();
    if (!cleanVal) return;
    const labelWidth = 36;
    doc.setFontSize(7.8);
    const lines = doc.splitTextToSize(cleanVal, usableWidth - labelWidth - 2) as string[];
    const rowHeight = Math.max(4.5, lines.length * 3.7 + 0.8);
    ensureSpace(rowHeight + 1);
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(51, 65, 85);
    doc.text(pdfSafeText(label), marginX + 1.5, y);
    doc.setFont('helvetica', 'normal');
    doc.setTextColor(30, 41, 59);
    lines.forEach((line, idx) => {
      doc.text(line, marginX + labelWidth, y + idx * 3.7);
    });
    y += rowHeight;
  };

  // Kop Surat
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.text(pdfSafeText(config.namaKementerian), pageWidth / 2, 15, { align: 'center' });
  doc.setFontSize(10);
  doc.text(pdfSafeText(config.namaEselon1), pageWidth / 2, 20, { align: 'center' });
  doc.setFontSize(11);
  doc.text(pdfSafeText(config.namaInstansi.toUpperCase()), pageWidth / 2, 25, { align: 'center' });
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.text(pdfSafeText(config.alamatKantor), pageWidth / 2, 30, { align: 'center' });
  doc.setLineWidth(0.7);
  doc.line(marginX, 33, pageWidth - marginX, 33);
  doc.setLineWidth(0.2);
  doc.line(marginX, 34.2, pageWidth - marginX, 34.2);

  // Title Block
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10.5);
  doc.text('LAPORAN ANALISIS MEDIA & REKOMENDASI KONTEN', pageWidth / 2, 41, { align: 'center' });
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.2);
  doc.setTextColor(71, 85, 105);
  doc.text(pdfSafeText(`Periode: ${periodLabel}`), pageWidth / 2, 45.8, { align: 'center' });
  doc.setFontSize(7.5);
  doc.text(pdfSafeText(sourceCaption), pageWidth / 2, 49.8, { align: 'center' });
  doc.setTextColor(20, 20, 20);
  y = 55;

  // Section I: Ringkasan Indikator Pemberitaan
  drawSectionHeading('I', 'RINGKASAN INDIKATOR PEMBERITAAN');

  const kpiGap = 3;
  const kpiWidth = (usableWidth - kpiGap * 3) / 4;
  const kpiHeight = 16;
  const kpis = [
    {
      label: 'Total Kliping',
      value: `${synthesis.totalBerita} berita`,
      sub: `${synthesis.uniqueMediaCount} media unik`,
    },
    {
      label: 'Skor Sentimen (NSS)',
      value: `${synthesis.netSentimentScore > 0 ? '+' : ''}${synthesis.netSentimentScore}`,
      sub: `Nada: ${synthesis.dominantTone}`,
    },
    {
      label: 'Distribusi Sentimen',
      value: `${synthesis.positifPct}% / ${synthesis.netralPct}% / ${synthesis.negatifPct}%`,
      sub: `Pos ${synthesis.positifCount} | Net ${synthesis.netralCount} | Neg ${synthesis.negatifCount}`,
    },
    {
      label: 'Risiko & Triangulasi',
      value: `${synthesis.highRiskCount} risiko tinggi`,
      sub: `Triangulasi: ${synthesis.triangulationStrength}`,
    },
  ];
  ensureSpace(kpiHeight + 5);
  kpis.forEach((k, idx) => {
    const x = marginX + idx * (kpiWidth + kpiGap);
    doc.setFillColor(248, 250, 252);
    doc.setDrawColor(203, 213, 225);
    doc.rect(x, y, kpiWidth, kpiHeight, 'FD');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(6.6);
    doc.setTextColor(100, 116, 139);
    doc.text(pdfSafeText(k.label.toUpperCase()), x + 2, y + 4.3);
    doc.setFontSize(9);
    doc.setTextColor(15, 23, 42);
    doc.text(pdfSafeText(k.value), x + 2, y + 9.8);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(6.7);
    doc.setTextColor(71, 85, 105);
    const subLines = doc.splitTextToSize(pdfSafeText(k.sub), kpiWidth - 4) as string[];
    doc.text(subLines[0] || '', x + 2, y + 13.7);
  });
  y += kpiHeight + 5.5;

  // Section II: Narasi Analisis Sentimen & Triangulasi Pemberitaan
  drawSectionHeading('II', 'NARASI ANALISIS SENTIMEN & TRIANGULASI PEMBERITAAN');

  if (synthesis.totalBerita === 0) {
    drawParagraph('Belum ada data kliping berita yang terekam pada periode ini sehingga narasi analisis belum dapat disusun.', 8, 4, 0, 3);
  } else if (useAiNarrative && activeAiNarrative) {
    drawSubHeading('Ringkasan Eksekutif');
    drawParagraph(activeAiNarrative.ringkasanEksekutif);

    drawSubHeading('Narasi Sentimen');
    drawParagraph(activeAiNarrative.narasiSentimen);

    drawSubHeading('Catatan Triangulasi Lintas Media');
    drawParagraph(activeAiNarrative.catatanTriangulasi);

    if (activeAiNarrative.sorotanLintasMedia.length > 0) {
      drawSubHeading('Sorotan Lintas Media');
      drawBulletList(activeAiNarrative.sorotanLintasMedia);
    }

    if (activeAiNarrative.holdingStatement) {
      const hsLines = doc.splitTextToSize(pdfSafeText(activeAiNarrative.holdingStatement), usableWidth - 6) as string[];
      const boxH = hsLines.length * 3.8 + 8;
      ensureSpace(boxH + 3);
      doc.setFillColor(248, 250, 252);
      doc.setDrawColor(148, 163, 184);
      doc.rect(marginX, y, usableWidth, boxH, 'FD');
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(7.5);
      doc.setTextColor(9, 38, 83);
      doc.text('HOLDING STATEMENT (USULAN)', marginX + 3, y + 4.5);
      doc.setFont('helvetica', 'italic');
      doc.setFontSize(7.8);
      doc.setTextColor(30, 41, 59);
      hsLines.forEach((line, idx) => {
        doc.text(line, marginX + 3, y + 8.6 + idx * 3.8);
      });
      y += boxH + 4;
    }

    if (activeAiNarrative.prioritasTujuhHari.length > 0) {
      drawSubHeading('Prioritas Tindak Lanjut 7 Hari');
      drawBulletList(activeAiNarrative.prioritasTujuhHari);
    }

    ensureSpace(36);
    drawSubHeading(`Arah Strategi Komunikasi (${pdfSafeText(activeAiNarrative.modeLabel)})`);
    drawKeyValueRow('Ringkasan Arah', activeAiNarrative.ringkasanArah);
    drawKeyValueRow('Nada Komunikasi', activeAiNarrative.nadaKomunikasi);
    drawKeyValueRow('Ritme Mingguan', activeAiNarrative.ritmeMingguan);
    drawKeyValueRow('Fokus Audiens', activeAiNarrative.fokusAudiens);
    if (activeAiNarrative.celahKomunikasi.length > 0) {
      y += 1.5;
      drawSubHeading('Celah Komunikasi yang Perlu Ditutup');
      drawBulletList(activeAiNarrative.celahKomunikasi);
    }
    drawParagraph(
      `Catatan: Narasi ini merupakan draf berbasis AI (${activeAiNarrative.modelLabel}) yang disusun oleh ${activeAiNarrative.generatedBy || '-'} dan wajib direviu sebelum rilis resmi.`,
      7.2,
      3.4,
      0,
      3,
    );
  } else {
    synthesis.narasiAspek.forEach((aspek) => {
      drawSubHeading(`${aspek.nomor}. ${aspek.judul} (${aspek.ringkasanLabel})`);
      drawParagraph(aspek.isi);
    });

    if (synthesis.strategiKomunikasi) {
      const ov = synthesis.strategiKomunikasi;
      ensureSpace(36);
      drawSubHeading(`Arah Strategi Komunikasi (${ov.modeLabel})`);
      drawKeyValueRow('Ringkasan Arah', ov.ringkasanArah);
      drawKeyValueRow('Nada Komunikasi', ov.nadaKomunikasi);
      drawKeyValueRow('Ritme Mingguan', ov.ritmeMingguan);
      drawKeyValueRow('Fokus Audiens', ov.fokusAudiens);
      if (ov.celahKomunikasi.length > 0) {
        y += 1.5;
        drawSubHeading('Celah Komunikasi yang Perlu Ditutup');
        drawBulletList(ov.celahKomunikasi);
      }
    }
  }

  // Section III: Rekomendasi Konten
  // Keep section header attached to at least the first recommendation card (or empty state)
  ensureSpace(recommendations.length > 0 ? 75 : 22);
  drawSectionHeading('III', `REKOMENDASI KONTEN & STRATEGI KOMUNIKASI (${recommendations.length} ITEM)`);

  if (recommendations.length === 0) {
    drawParagraph('Belum ada rekomendasi konten strategis untuk periode ini.', 8, 4, 0, 4);
  } else {
    recommendations.forEach((rec, idx) => {
      const padX = 3;
      const innerWidth = usableWidth - padX * 2;
      const headerWidth = usableWidth - 36; // reserve space for right-aligned priority badge

      // Always set the exact font & size BEFORE calling splitTextToSize so line wrapping matches rendered glyph width
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(8.1);
      const judulLines = doc.splitTextToSize(
        pdfSafeText(`${idx + 1}. ${rec.judul}`),
        headerWidth,
      ) as string[];

      const metaParts = [
        `Pilar: ${rec.pilar}`,
        `Kanal: ${rec.formatKanal}`,
        `Target: ${rec.targetWaktu}`,
      ];
      if (rec.audiensSasaran) metaParts.push(`Audiens: ${rec.audiensSasaran}`);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(7.1);
      const metaLines = doc.splitTextToSize(pdfSafeText(metaParts.join('  |  ')), innerWidth) as string[];

      doc.setFont('helvetica', 'normal');
      doc.setFontSize(7.4);
      const alasanLines = doc.splitTextToSize(pdfSafeText(`Dasar Data: ${rec.alasanData}`), innerWidth) as string[];
      const sudutLines = doc.splitTextToSize(pdfSafeText(`Sudut Pesan: ${rec.sudutPesan}`), innerWidth) as string[];
      const tujuanLines = rec.tujuanKomunikasi
        ? (doc.splitTextToSize(pdfSafeText(`Tujuan: ${rec.tujuanKomunikasi}`), innerWidth) as string[])
        : [];
      const kpiLines = rec.kpiKeberhasilan
        ? (doc.splitTextToSize(pdfSafeText(`Indikator/KPI: ${rec.kpiKeberhasilan}`), innerWidth) as string[])
        : [];

      doc.setFont('helvetica', 'normal');
      doc.setFontSize(7.3);
      const pesanLines =
        rec.pesanUtama && rec.pesanUtama.length > 0
          ? rec.pesanUtama.flatMap((p) =>
              (doc.splitTextToSize(pdfSafeText(`- ${p}`), innerWidth - 2.5) as string[]),
            )
          : [];

      const headerHeight = judulLines.length * 4 + 3.6;
      const bodyHeight =
        3.6 +
        metaLines.length * 3.4 +
        2.6 +
        alasanLines.length * 3.55 + 1.1 +
        sudutLines.length * 3.55 + 1.1 +
        (tujuanLines.length ? tujuanLines.length * 3.55 + 1.1 : 0) +
        (pesanLines.length ? 3.8 + pesanLines.length * 3.4 + 1.2 : 0) +
        (kpiLines.length ? kpiLines.length * 3.55 + 1.1 : 0) +
        2.2;

      ensureSpace(Math.min(headerHeight + bodyHeight + 4.5, 140));

      const cardStartY = y;
      const isUrgent = rec.prioritas === 'Tinggi';

      // Header strip inside card
      doc.setFillColor(isUrgent ? 254 : 241, isUrgent ? 242 : 245, isUrgent ? 242 : 249);
      doc.setDrawColor(isUrgent ? 252 : 203, isUrgent ? 165 : 213, isUrgent ? 165 : 225);
      doc.rect(marginX, y, usableWidth, headerHeight, 'FD');

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(8.1);
      doc.setTextColor(15, 23, 42);
      judulLines.forEach((line, li) => {
        doc.text(line, marginX + padX, y + 4.3 + li * 4);
      });

      // Priority badge text on right
      doc.setFontSize(6.7);
      doc.setTextColor(isUrgent ? 185 : 9, isUrgent ? 28 : 38, isUrgent ? 28 : 83);
      doc.text(pdfSafeText(`PRIORITAS ${rec.prioritas.toUpperCase()}`), pageWidth - marginX - padX, y + 4.3, {
        align: 'right',
      });
      y += headerHeight;

      const bodyStartY = y;
      const bodyStartPage = doc.getNumberOfPages();
      y += 4.2;

      // Wrapped metadata lines inside card
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(7.1);
      doc.setTextColor(71, 85, 105);
      metaLines.forEach((ln) => {
        ensureSpace(4.2);
        doc.text(ln, marginX + padX, y);
        y += 3.4;
      });

      // Subtle inner divider separating metadata from narrative body
      doc.setDrawColor(226, 232, 240);
      doc.setLineWidth(0.2);
      doc.line(marginX + padX, y - 1.2, pageWidth - marginX - padX, y - 1.2);
      y += 2.2;

      const writeCardLines = (lines: string[], extra = 1.1) => {
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(7.4);
        doc.setTextColor(30, 41, 59);
        lines.forEach((ln) => {
          ensureSpace(4.2);
          doc.text(ln, marginX + padX, y);
          y += 3.55;
        });
        y += extra;
      };

      writeCardLines(alasanLines);
      writeCardLines(sudutLines);
      if (tujuanLines.length > 0) writeCardLines(tujuanLines);
      if (pesanLines.length > 0) {
        ensureSpace(4.5);
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(7.2);
        doc.setTextColor(51, 65, 85);
        doc.text('Pesan Utama:', marginX + padX, y);
        y += 3.6;
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(7.3);
        doc.setTextColor(30, 41, 59);
        pesanLines.forEach((ln) => {
          ensureSpace(4);
          doc.text(ln, marginX + padX + 1.5, y);
          y += 3.4;
        });
        y += 1.1;
      }
      if (kpiLines.length > 0) writeCardLines(kpiLines, 1.4);

      const bottomY = y + 0.4;
      doc.setDrawColor(203, 213, 225);
      doc.setLineWidth(0.25);
      if (doc.getNumberOfPages() === bodyStartPage && bottomY > bodyStartY && cardStartY < bodyStartY) {
        doc.rect(marginX, bodyStartY, usableWidth, bottomY - bodyStartY, 'S');
      } else {
        doc.line(marginX, bottomY, pageWidth - marginX, bottomY);
      }
      y = bottomY + 4.4;
    });
  }

  // Official Signature Block
  ensureSpace(42);
  y += 6;
  const sigX = pageWidth - 76;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(20, 20, 20);
  doc.text(pdfSafeText(`Bandar Lampung, ${formatTanggalIndo(todayIso)}`), sigX, y);
  doc.text(pdfSafeText(config.pejabatPenandatanganJabatan), sigX, y + 5);
  doc.setFont('helvetica', 'bold');
  doc.text(pdfSafeText(config.pejabatPenandatanganNama), sigX, y + 24);
  doc.setFont('helvetica', 'normal');
  doc.text(pdfSafeText(`NIP ${config.pejabatPenandatanganNip}`), sigX, y + 29);

  // Page footers with subtle divider rule
  const totalPages = doc.getNumberOfPages();
  for (let p = 1; p <= totalPages; p++) {
    doc.setPage(p);
    doc.setDrawColor(226, 232, 240);
    doc.setLineWidth(0.2);
    doc.line(marginX, pageHeight - 13.5, pageWidth - marginX, pageHeight - 13.5);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.3);
    doc.setTextColor(100, 116, 139);
    doc.text(
      pdfSafeText(`Halaman ${p} dari ${totalPages} | Laporan Analisis Media | Dicetak melalui PINTU v3.0`),
      marginX,
      pageHeight - 9.5,
    );
  }

  doc.save(`PINTU_analisis-media_${fileSuffix}_${todayIso}.pdf`);
}

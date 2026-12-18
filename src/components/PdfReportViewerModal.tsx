import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  ChevronLeft,
  ChevronRight,
  Copy,
  Download,
  ExternalLink,
  FileText,
  Loader2,
  Maximize2,
  Minimize2,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { ModalShell } from './CommonUI';
import type { KinerjaSharepointLink } from '../types/pintu';
import {
  getCachedDriveCover,
  parsePdfReportUrl,
  resolveDriveCoverUrl,
  triggerPdfDownload,
} from '../utils/pdfSource';
import { resolvePortalAppTheme } from '../utils/portalApps';

export const ReportCoverThumbnail: React.FC<{
  item: KinerjaSharepointLink;
  token?: string | null;
  className?: string;
  compact?: boolean;
}> = ({ item, token, className = '', compact = false }) => {
  const parsedSource = useMemo(() => parsePdfReportUrl(item.url), [item.url]);
  const rawCover = (item.coverUrl || '').trim();
  const isDriveRef = rawCover.startsWith('drive:');
  const driveFileId = isDriveRef ? rawCover.slice(6).trim() : '';

  const [resolvedDriveImg, setResolvedDriveImg] = useState<string>(() =>
    driveFileId ? getCachedDriveCover(driveFileId) : '',
  );
  const [failedUrls, setFailedUrls] = useState<Record<string, boolean>>({});

  useEffect(() => {
    if (!driveFileId || !token) {
      setResolvedDriveImg('');
      return;
    }
    const cached = getCachedDriveCover(driveFileId);
    if (cached) {
      setResolvedDriveImg(cached);
      return;
    }
    let active = true;
    resolveDriveCoverUrl(driveFileId, token).then((dataUrl) => {
      if (active && dataUrl) setResolvedDriveImg(dataUrl);
    });
    return () => {
      active = false;
    };
  }, [driveFileId, token]);

  const candidateSrc = isDriveRef
    ? resolvedDriveImg
    : rawCover || parsedSource.autoCoverUrl || '';

  const showImage = Boolean(candidateSrc) && !failedUrls[candidateSrc];
  const theme = resolvePortalAppTheme(item.warna, item.kategori);

  if (showImage) {
    return (
      <div className={`relative h-full w-full overflow-hidden bg-slate-100 dark:bg-[#081529] ${className}`}>
        <img
          src={candidateSrc}
          alt={`Cover ${item.nama}`}
          referrerPolicy="no-referrer"
          loading="lazy"
          onError={() => setFailedUrls((prev) => ({ ...prev, [candidateSrc]: true }))}
          className="h-full w-full object-cover object-top transition-transform duration-300 group-hover:scale-[1.03]"
        />
        <div className="pointer-events-none absolute inset-x-0 bottom-0 h-16 bg-gradient-to-t from-slate-950/80 via-slate-950/25 to-transparent" />
        <div className="pointer-events-none absolute right-2 bottom-2 left-2 flex items-center justify-between gap-1 text-[10px] font-semibold text-white/95">
          {!compact && <span className="truncate">{item.periode || parsedSource.providerLabel}</span>}
          <span className="ml-auto shrink-0 rounded bg-rose-600/90 px-1.5 py-0.5 text-[10px] font-bold tracking-wide text-white">
            PDF
          </span>
        </div>
      </div>
    );
  }

  // Fallback Editorial A4 Report Cover ketika belum ada gambar cover atau gambar eksternal terblokir
  return (
    <div
      className={`relative flex h-full w-full flex-col justify-between overflow-hidden bg-gradient-to-br from-[#092653] via-[#10346A] to-[#081A38] ${
        compact ? 'p-2.5' : 'p-4'
      } text-white ${className}`}
    >
      <div className="pointer-events-none absolute inset-x-0 top-0 h-1 bg-[#D9AA43]" />
      <div className="pointer-events-none absolute -right-8 -bottom-8 h-28 w-28 rounded-full border border-white/10 bg-white/[0.03]" />

      <div className="relative z-10 flex items-start justify-between gap-1.5 pt-0.5">
        {!compact ? (
          <div className="min-w-0">
            <p className="text-[9px] font-bold tracking-wider text-[#D9AA43] uppercase">
              Kanwil DJPb Lampung
            </p>
            <p className="mt-0.5 truncate text-[10px] font-medium text-slate-300">
              {item.kategori}
            </p>
          </div>
        ) : (
          <span className="text-[9px] font-bold tracking-wide text-[#D9AA43] uppercase">DJPb</span>
        )}
        <span className="shrink-0 rounded bg-rose-500/90 px-1.5 py-0.5 text-[9px] font-bold text-white">
          PDF
        </span>
      </div>

      <div className={`relative z-10 my-auto ${compact ? 'py-1' : 'py-3'}`}>
        {!compact && (
          <div
            className={`mb-2.5 inline-flex h-9 w-9 items-center justify-center rounded-lg ${theme.iconBoxClass}`}
          >
            <FileText className="h-4.5 w-4.5" />
          </div>
        )}
        <h4
          className={`${
            compact ? 'line-clamp-3 text-[11px] leading-tight' : 'line-clamp-3 text-sm leading-snug'
          } font-display font-bold text-white`}
        >
          {item.nama}
        </h4>
        {!compact && item.periode && (
          <p className="mt-1.5 text-[11px] font-semibold text-[#D9AA43]">{item.periode}</p>
        )}
      </div>

      {!compact && (
        <div className="relative z-10 flex items-center justify-between border-t border-white/15 pt-2 text-[10px] text-slate-300">
          <span className="truncate">{parsedSource.providerLabel}</span>
          <span className="shrink-0 font-semibold text-white">Buka PDF →</span>
        </div>
      )}
    </div>
  );
};

export const PdfReportViewerModal: React.FC<{
  report: KinerjaSharepointLink | null;
  onClose: () => void;
}> = ({ report, onClose }) => {
  const parsed = useMemo(() => parsePdfReportUrl(report?.url || ''), [report?.url]);

  const [viewerMode, setViewerMode] = useState<'pdfjs' | 'iframe'>('iframe');
  const [pdfLoading, setPdfLoading] = useState(false);
  const [pdfErrorNote, setPdfErrorNote] = useState('');
  const [numPages, setNumPages] = useState(0);
  const [currentPage, setCurrentPage] = useState(1);
  const [zoomScale, setZoomScale] = useState(() =>
    typeof window !== 'undefined' && window.innerWidth < 640
      ? Number(Math.max(0.55, Math.min(0.95, (window.innerWidth - 56) / 612)).toFixed(2))
      : 1.1,
  );
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [linkCopied, setLinkCopied] = useState(false);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const pdfDocRef = useRef<any>(null);

  const handleCopyReportUrl = async () => {
    if (!parsed.originalUrl) return;
    try {
      await navigator.clipboard.writeText(parsed.originalUrl);
      setLinkCopied(true);
      setTimeout(() => setLinkCopied(false), 1800);
    } catch {
      // ignore clipboard restriction
    }
  };

  useEffect(() => {
    let cancelled = false;
    const cleanupDoc = async () => {
      if (pdfDocRef.current) {
        try {
          await pdfDocRef.current.destroy();
        } catch {
          // ignore
        }
        pdfDocRef.current = null;
      }
    };

    if (!report) {
      void cleanupDoc();
      setNumPages(0);
      setCurrentPage(1);
      setPdfErrorNote('');
      setLinkCopied(false);
      return;
    }

    setCurrentPage(1);
    setNumPages(0);
    setZoomScale(
      typeof window !== 'undefined' && window.innerWidth < 640
        ? Number(Math.max(0.55, Math.min(0.95, (window.innerWidth - 56) / 612)).toFixed(2))
        : 1.1,
    );
    setPdfErrorNote('');
    setLinkCopied(false);

    if (!parsed.supportsPdfJs) {
      setViewerMode('iframe');
      setPdfLoading(false);
      return;
    }

    setViewerMode('pdfjs');
    setPdfLoading(true);

    (async () => {
      try {
        await cleanupDoc();
        const pdfjsLib = await import('pdfjs-dist/legacy/build/pdf.mjs');
        if (typeof window !== 'undefined' && pdfjsLib.GlobalWorkerOptions && !pdfjsLib.GlobalWorkerOptions.workerSrc) {
          pdfjsLib.GlobalWorkerOptions.workerSrc = new URL(
            'pdfjs-dist/legacy/build/pdf.worker.min.mjs',
            import.meta.url,
          ).href;
        }
        const task = pdfjsLib.getDocument({ url: parsed.embedUrl });
        const doc = await task.promise;
        if (cancelled) {
          const closable = doc as unknown as { destroy?: () => Promise<void>; cleanup?: () => Promise<void> };
          await (closable.destroy?.() ?? closable.cleanup?.());
          return;
        }
        pdfDocRef.current = doc;
        setNumPages(doc.numPages || 1);
        setCurrentPage(1);
        setPdfLoading(false);
      } catch {
        if (cancelled) return;
        // Fallback otomatis ke iframe embed jika server eksternal membatasi CORS fetch pdfjs
        setViewerMode('iframe');
        setPdfLoading(false);
      }
    })();

    return () => {
      cancelled = true;
      void cleanupDoc();
    };
  }, [report, parsed.supportsPdfJs, parsed.embedUrl]);

  useEffect(() => {
    if (viewerMode !== 'pdfjs' || !pdfDocRef.current || !canvasRef.current || numPages === 0) return;
    let cancelled = false;
    let renderTask: any = null;

    (async () => {
      try {
        const page = await pdfDocRef.current.getPage(currentPage);
        if (cancelled || !canvasRef.current) return;
        const dpr = Math.min(window.devicePixelRatio || 1, 2);
        const viewport = page.getViewport({ scale: zoomScale });
        const canvas = canvasRef.current;
        canvas.width = Math.round(viewport.width * dpr);
        canvas.height = Math.round(viewport.height * dpr);
        canvas.style.width = `${Math.round(viewport.width)}px`;
        canvas.style.height = `${Math.round(viewport.height)}px`;

        const ctx = canvas.getContext('2d');
        if (!ctx) return;
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(0, 0, viewport.width, viewport.height);

        renderTask = page.render({ canvasContext: ctx, viewport, canvas });
        await renderTask.promise;
      } catch {
        if (!cancelled) {
          setPdfErrorNote('Halaman PDF tidak dapat dirender langsung. Beralih ke mode pratinjau bawaan.');
          setViewerMode('iframe');
        }
      }
    })();

    return () => {
      cancelled = true;
      if (renderTask && typeof renderTask.cancel === 'function') {
        try {
          renderTask.cancel();
        } catch {
          // ignore
        }
      }
    };
  }, [viewerMode, currentPage, zoomScale, numPages]);

  return (
    <ModalShell
      open={Boolean(report)}
      onClose={onClose}
      title={report?.nama || 'PDF Viewer Laporan'}
      subtitle={
        report
          ? `${report.kategori}${report.periode ? ` · ${report.periode}` : ''} · ${parsed.providerLabel}`
          : undefined
      }
      maxWidthClass={isFullscreen ? 'max-w-[96vw]' : 'max-w-5xl'}
    >
      {report && (
        <div className="space-y-3">
          {/* Toolbar PDF Viewer (Touch-friendly di mobile PWA) */}
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#E5EAF1] bg-[#F8FAFC] p-2.5 text-xs dark:border-[#243B61] dark:bg-[#0A162B]">
            <div className="flex flex-wrap items-center gap-1.5">
              {viewerMode === 'pdfjs' && numPages > 0 ? (
                <>
                  <button
                    type="button"
                    disabled={currentPage <= 1}
                    onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                    aria-label="Halaman sebelumnya"
                    className="inline-flex h-10 w-10 items-center justify-center rounded-lg border border-[#E5EAF1] bg-white text-slate-700 hover:bg-slate-50 disabled:opacity-40 sm:h-8 sm:w-8 dark:border-[#243B61] dark:bg-[#0F1F38] dark:text-slate-200"
                  >
                    <ChevronLeft className="h-4 w-4" />
                  </button>
                  <span className="font-mono-tabular px-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200">
                    {currentPage}/{numPages}
                  </span>
                  <button
                    type="button"
                    disabled={currentPage >= numPages}
                    onClick={() => setCurrentPage((p) => Math.min(numPages, p + 1))}
                    aria-label="Halaman berikutnya"
                    className="inline-flex h-10 w-10 items-center justify-center rounded-lg border border-[#E5EAF1] bg-white text-slate-700 hover:bg-slate-50 disabled:opacity-40 sm:h-8 sm:w-8 dark:border-[#243B61] dark:bg-[#0F1F38] dark:text-slate-200"
                  >
                    <ChevronRight className="h-4 w-4" />
                  </button>
                  <span className="mx-0.5 h-4 w-px bg-slate-200 dark:bg-[#243B61]" />
                  <button
                    type="button"
                    disabled={zoomScale <= 0.5}
                    onClick={() => setZoomScale((z) => Math.max(0.5, Number((z - 0.15).toFixed(2))))}
                    aria-label="Perkecil"
                    className="inline-flex h-10 w-10 items-center justify-center rounded-lg border border-[#E5EAF1] bg-white text-slate-700 hover:bg-slate-50 disabled:opacity-40 sm:h-8 sm:w-8 dark:border-[#243B61] dark:bg-[#0F1F38] dark:text-slate-200"
                  >
                    <ZoomOut className="h-4 w-4 sm:h-3.5 sm:w-3.5" />
                  </button>
                  <span className="font-mono-tabular min-w-[40px] text-center text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                    {Math.round(zoomScale * 100)}%
                  </span>
                  <button
                    type="button"
                    disabled={zoomScale >= 2.2}
                    onClick={() => setZoomScale((z) => Math.min(2.2, Number((z + 0.15).toFixed(2))))}
                    aria-label="Perbesar"
                    className="inline-flex h-10 w-10 items-center justify-center rounded-lg border border-[#E5EAF1] bg-white text-slate-700 hover:bg-slate-50 disabled:opacity-40 sm:h-8 sm:w-8 dark:border-[#243B61] dark:bg-[#0F1F38] dark:text-slate-200"
                  >
                    <ZoomIn className="h-4 w-4 sm:h-3.5 sm:w-3.5" />
                  </button>
                </>
              ) : (
                <span className="inline-flex items-center gap-1.5 px-1 text-[11px] font-medium text-slate-600 dark:text-slate-300">
                  <FileText className="h-3.5 w-3.5 text-rose-600 dark:text-rose-400" />
                  PDF Viewer · {parsed.providerLabel}
                </span>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
              <button
                type="button"
                onClick={() => void handleCopyReportUrl()}
                aria-label="Salin tautan laporan"
                className="inline-flex h-10 items-center gap-1.5 rounded-lg border border-[#E5EAF1] bg-white px-3 text-[11px] font-semibold text-slate-700 transition hover:bg-slate-50 whitespace-nowrap sm:h-8 dark:border-[#243B61] dark:bg-[#0F1F38] dark:text-slate-200"
              >
                {linkCopied ? <Check className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" /> : <Copy className="h-3.5 w-3.5" />}
                <span>{linkCopied ? 'Tersalin' : 'Salin'}</span>
              </button>

              <button
                type="button"
                onClick={() => setIsFullscreen((v) => !v)}
                aria-label={isFullscreen ? 'Perkecil jendela' : 'Perbesar jendela'}
                className="hidden h-8 items-center gap-1 rounded-lg border border-[#E5EAF1] bg-white px-2.5 text-[11px] font-semibold text-slate-700 transition hover:bg-slate-50 whitespace-nowrap sm:inline-flex dark:border-[#243B61] dark:bg-[#0F1F38] dark:text-slate-200"
              >
                {isFullscreen ? <Minimize2 className="h-3.5 w-3.5" /> : <Maximize2 className="h-3.5 w-3.5" />}
                <span>{isFullscreen ? 'Normal' : 'Layar Penuh'}</span>
              </button>

              <a
                href={parsed.originalUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex h-10 items-center gap-1.5 rounded-lg border border-[#E5EAF1] bg-white px-3 text-[11px] font-semibold text-slate-700 transition hover:bg-slate-50 whitespace-nowrap sm:h-8 dark:border-[#243B61] dark:bg-[#0F1F38] dark:text-slate-200"
              >
                <ExternalLink className="h-3.5 w-3.5" />
                <span>Tab Baru</span>
              </a>

              <button
                type="button"
                onClick={() => triggerPdfDownload(report.url, report.nama)}
                className="inline-flex h-10 items-center gap-1.5 rounded-lg bg-pintu-primary px-3.5 text-[11px] font-semibold text-pintu-on-primary transition hover:bg-pintu-secondary whitespace-nowrap sm:h-8"
              >
                <Download className="h-3.5 w-3.5 text-pintu-accent" />
                <span>Unduh PDF</span>
              </button>
            </div>
          </div>

          {pdfErrorNote && (
            <p className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-[11px] text-amber-800 dark:border-amber-800/60 dark:bg-amber-950/40 dark:text-amber-200">
              {pdfErrorNote}
            </p>
          )}

          {/* Area PDF Viewer */}
          {pdfLoading ? (
            <div className="flex h-[62dvh] flex-col items-center justify-center gap-2 rounded-xl border border-[#E5EAF1] bg-slate-100 text-xs text-slate-600 sm:h-[65vh] dark:border-[#243B61] dark:bg-[#071122] dark:text-slate-300">
              <Loader2 className="h-6 w-6 animate-spin text-pintu-primary dark:text-pintu-accent" />
              <span>Memuat dokumen PDF...</span>
            </div>
          ) : viewerMode === 'pdfjs' && numPages > 0 ? (
            <div
              className={`overflow-auto rounded-xl border border-[#E5EAF1] bg-slate-200/80 p-2.5 text-center sm:p-4 dark:border-[#243B61] dark:bg-[#071122] ${
                isFullscreen ? 'h-[76dvh]' : 'h-[62dvh] sm:h-[65vh]'
              }`}
            >
              <canvas
                ref={canvasRef}
                className="mx-auto rounded-md bg-white shadow-md"
              />
            </div>
          ) : (
            <div className="space-y-2">
              <iframe
                src={parsed.embedUrl}
                title={report.nama}
                allow="autoplay"
                className={`w-full rounded-xl border border-[#E5EAF1] bg-white dark:border-[#243B61] ${
                  isFullscreen ? 'h-[74dvh]' : 'h-[60dvh] sm:h-[64vh]'
                }`}
              />
              <p className="text-[11px] leading-relaxed text-slate-500 dark:text-slate-400">
                Jika pratinjau tidak muncul karena izin akses atau kebijakan login Google Drive / SharePoint pada perangkat mobile, ketuk{' '}
                <strong className="text-slate-700 dark:text-slate-200">Unduh PDF</strong> atau{' '}
                <strong className="text-slate-700 dark:text-slate-200">Tab Baru</strong> di atas.
              </p>
            </div>
          )}
        </div>
      )}
    </ModalShell>
  );
};

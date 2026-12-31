import { callPintuApi } from '../services/pintuApi';

export type PdfSourceKind = 'google-drive' | 'onedrive' | 'sharepoint' | 'direct-pdf' | 'web';

export interface ParsedPdfSource {
  kind: PdfSourceKind;
  providerLabel: string;
  hostLabel: string;
  originalUrl: string;
  embedUrl: string;
  downloadUrl: string;
  autoCoverUrl?: string;
  googleDriveFileId?: string;
  supportsPdfJs: boolean;
}

export function extractGoogleDriveFileId(rawUrl: string): string | null {
  try {
    const parsed = new URL(rawUrl);
    const host = parsed.hostname.toLowerCase();
    if (!host.includes('drive.google.com') && !host.includes('docs.google.com')) {
      return null;
    }
    const pathMatch = parsed.pathname.match(/\/file\/d\/([a-zA-Z0-9_-]+)/);
    if (pathMatch?.[1]) return pathMatch[1];
    const docMatch = parsed.pathname.match(/\/d\/([a-zA-Z0-9_-]+)/);
    if (docMatch?.[1]) return docMatch[1];
    const qId = parsed.searchParams.get('id');
    if (qId && /^[a-zA-Z0-9_-]+$/.test(qId)) return qId;
    return null;
  } catch {
    return null;
  }
}

export function parsePdfReportUrl(rawUrl: string): ParsedPdfSource {
  const cleanUrl = (rawUrl || '').trim();
  if (!cleanUrl) {
    return {
      kind: 'web',
      providerLabel: 'URL PDF',
      hostLabel: '-',
      originalUrl: '',
      embedUrl: '',
      downloadUrl: '',
      supportsPdfJs: false,
    };
  }

  if (cleanUrl.startsWith('data:application/pdf') || cleanUrl.startsWith('blob:')) {
    return {
      kind: 'direct-pdf',
      providerLabel: 'File PDF',
      hostLabel: 'Dokumen PDF',
      originalUrl: cleanUrl,
      embedUrl: cleanUrl,
      downloadUrl: cleanUrl,
      supportsPdfJs: true,
    };
  }

  try {
    const parsed = new URL(cleanUrl, typeof window !== 'undefined' ? window.location.origin : 'https://localhost');
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return {
        kind: 'web',
        providerLabel: 'URL PDF',
        hostLabel: '-',
        originalUrl: '',
        embedUrl: '',
        downloadUrl: '',
        supportsPdfJs: false,
      };
    }
    const host = parsed.hostname.replace(/^www\./i, '');
    const lowerHost = host.toLowerCase();
    const lowerPath = parsed.pathname.toLowerCase();

    const driveId = extractGoogleDriveFileId(parsed.toString());
    if (driveId) {
      return {
        kind: 'google-drive',
        providerLabel: 'Google Drive',
        hostLabel: host,
        originalUrl: parsed.toString(),
        embedUrl: `https://drive.google.com/file/d/${driveId}/preview`,
        downloadUrl: `https://drive.google.com/uc?export=download&id=${driveId}`,
        autoCoverUrl: `https://drive.google.com/thumbnail?id=${driveId}&sz=w800`,
        googleDriveFileId: driveId,
        supportsPdfJs: false,
      };
    }

    if (lowerHost.includes('sharepoint.com')) {
      const downloadParsed = new URL(parsed.toString());
      downloadParsed.searchParams.set('download', '1');
      return {
        kind: 'sharepoint',
        providerLabel: 'SharePoint',
        hostLabel: host,
        originalUrl: parsed.toString(),
        embedUrl: parsed.toString(),
        downloadUrl: downloadParsed.toString(),
        supportsPdfJs: false,
      };
    }

    if (lowerHost.includes('onedrive.live.com') || lowerHost === '1drv.ms') {
      let embedUrl = parsed.toString();
      if (lowerHost.includes('onedrive.live.com') && parsed.pathname.includes('/redir')) {
        const embedParsed = new URL(parsed.toString());
        embedParsed.pathname = embedParsed.pathname.replace('/redir', '/embed');
        embedUrl = embedParsed.toString();
      }
      const downloadParsed = new URL(parsed.toString());
      if (lowerHost.includes('onedrive.live.com')) {
        downloadParsed.searchParams.set('download', '1');
      }
      return {
        kind: 'onedrive',
        providerLabel: 'OneDrive',
        hostLabel: host,
        originalUrl: parsed.toString(),
        embedUrl,
        downloadUrl: downloadParsed.toString(),
        supportsPdfJs: false,
      };
    }

    const isDirectPdf =
      lowerPath.endsWith('.pdf') ||
      parsed.searchParams.get('format')?.toLowerCase() === 'pdf';

    return {
      kind: isDirectPdf ? 'direct-pdf' : 'web',
      providerLabel: isDirectPdf ? 'PDF Langsung' : host,
      hostLabel: host,
      originalUrl: parsed.toString(),
      embedUrl: parsed.toString(),
      downloadUrl: parsed.toString(),
      supportsPdfJs: isDirectPdf,
    };
  } catch {
    return {
      kind: 'web',
      providerLabel: 'URL PDF',
      hostLabel: '-',
      originalUrl: '',
      embedUrl: '',
      downloadUrl: '',
      supportsPdfJs: false,
    };
  }
}

async function loadPdfJs() {
  const pdfjsLib = await import('pdfjs-dist/legacy/build/pdf.mjs');
  if (typeof window !== 'undefined' && pdfjsLib.GlobalWorkerOptions && !pdfjsLib.GlobalWorkerOptions.workerSrc) {
    pdfjsLib.GlobalWorkerOptions.workerSrc = new URL(
      'pdfjs-dist/legacy/build/pdf.worker.min.mjs',
      import.meta.url,
    ).href;
  }
  return pdfjsLib;
}

export async function extractPdfFirstPageThumbnail(source: ArrayBuffer | string): Promise<string> {
  const pdfjsLib = await loadPdfJs();
  const loadingTask =
    typeof source === 'string'
      ? pdfjsLib.getDocument({ url: source })
      : pdfjsLib.getDocument({ data: new Uint8Array(source) });
  const pdfDoc = await loadingTask.promise;
  try {
    const page = await pdfDoc.getPage(1);
    const unscaledViewport = page.getViewport({ scale: 1 });
    const targetWidth = 360;
    const scale = Math.max(0.4, Math.min(2, targetWidth / Math.max(1, unscaledViewport.width)));
    const viewport = page.getViewport({ scale });

    const canvas = document.createElement('canvas');
    canvas.width = Math.round(viewport.width);
    canvas.height = Math.round(viewport.height);
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('Canvas tidak tersedia di browser.');
    }
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    await page.render({ canvasContext: ctx, viewport, canvas } as unknown as Parameters<typeof page.render>[0]).promise;
    return canvas.toDataURL('image/webp', 0.8);
  } finally {
    const closable = pdfDoc as unknown as { destroy?: () => Promise<void>; cleanup?: () => Promise<void> };
    await (closable.destroy?.() ?? closable.cleanup?.());
  }
}

export async function compressCoverImageFile(file: File): Promise<string> {
  if (!file.type.startsWith('image/')) {
    throw new Error('File cover harus berupa gambar (JPG, PNG, atau WebP).');
  }
  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Gagal membaca gambar cover laporan.'));
      el.src = objectUrl;
    });
    const maxWidth = 420;
    const ratio = img.width > maxWidth ? maxWidth / img.width : 1;
    const width = Math.max(1, Math.round(img.width * ratio));
    const height = Math.max(1, Math.round(img.height * ratio));

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas tidak tersedia.');
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, width, height);
    ctx.drawImage(img, 0, 0, width, height);
    return canvas.toDataURL('image/webp', 0.82);
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

export async function compressPhotoFileToWebp(file: File, maxWidth = 1280): Promise<string> {
  if (!file.type.startsWith('image/')) {
    throw new Error('Lampiran foto harus berupa gambar (JPG, PNG, WebP, atau GIF).');
  }
  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Gagal membaca berkas gambar.'));
      el.src = objectUrl;
    });
    const ratio = img.width > maxWidth ? maxWidth / img.width : 1;
    const width = Math.max(1, Math.round(img.width * ratio));
    const height = Math.max(1, Math.round(img.height * ratio));

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas tidak tersedia.');
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, width, height);
    ctx.drawImage(img, 0, 0, width, height);
    let dataUrl = canvas.toDataURL('image/webp', 0.82);
    if (dataUrl.length > 900_000) {
      dataUrl = canvas.toDataURL('image/webp', 0.68);
    }
    return dataUrl;
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

const driveCoverCache = new Map<string, string>();
const driveCoverPending = new Map<string, Promise<string>>();

export function getCachedDriveCover(fileId: string): string {
  return driveCoverCache.get(fileId) || '';
}

export async function resolveDriveCoverUrl(fileId: string, token: string): Promise<string> {
  if (!fileId || !token) return '';
  if (driveCoverCache.has(fileId)) return driveCoverCache.get(fileId) || '';
  const pending = driveCoverPending.get(fileId);
  if (pending) return pending;

  const req = callPintuApi<{ dataUrl?: string }>('getPrivateFile', { fileId }, token)
    .then((res) => {
      const url = typeof res?.dataUrl === 'string' && res.dataUrl.startsWith('data:image/') ? res.dataUrl : '';
      if (url) driveCoverCache.set(fileId, url);
      return url;
    })
    .catch(() => '')
    .finally(() => {
      driveCoverPending.delete(fileId);
    });

  driveCoverPending.set(fileId, req);
  return req;
}

export function triggerPdfDownload(rawUrl: string, title: string): void {
  const parsed = parsePdfReportUrl(rawUrl);
  const targetUrl = parsed.downloadUrl || parsed.originalUrl;
  if (!targetUrl) return;
  const safeBase = (title || 'Laporan-Kinerja')
    .replace(/[^a-zA-Z0-9\s_-]/g, '')
    .trim()
    .replace(/\s+/g, '_')
    .slice(0, 60);
  const a = document.createElement('a');
  a.href = targetUrl;
  if (parsed.kind === 'direct-pdf') {
    a.download = `${safeBase || 'Laporan'}.pdf`;
  }
  a.target = '_blank';
  a.rel = 'noopener noreferrer';
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
}

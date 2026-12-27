import React, { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Check, Move, RotateCcw, RotateCw, X, ZoomIn, ZoomOut } from 'lucide-react';

interface AvatarCropModalProps {
  imageSrc: string;
  fileName?: string;
  confirmLabel?: string;
  busy?: boolean;
  onCancel: () => void;
  onConfirm: (croppedDataUrl: string) => void | Promise<void>;
  onLoadError?: (message: string) => void;
}

const VIEW_SIZE = 272;
const CROP_BOX = 224;
const EXPORT_SIZE = 240;

export const AvatarCropModal: React.FC<AvatarCropModalProps> = ({
  imageSrc,
  fileName,
  confirmLabel = 'Terapkan Foto',
  busy = false,
  onCancel,
  onConfirm,
  onLoadError,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const imgRef = useRef<HTMLImageElement | null>(null);
  const dragRef = useRef<{
    active: boolean;
    pointerId: number;
    startX: number;
    startY: number;
    originPanX: number;
    originPanY: number;
  }>({
    active: false,
    pointerId: -1,
    startX: 0,
    startY: 0,
    originPanX: 0,
    originPanY: 0,
  });

  const [imgReady, setImgReady] = useState(false);
  const [loadFailed, setLoadFailed] = useState(false);
  const [zoom, setZoom] = useState(1);
  const [rotation, setRotation] = useState(0);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [isDragging, setIsDragging] = useState(false);
  const [processing, setProcessing] = useState(false);

  const clampPan = useCallback(
    (nextX: number, nextY: number, z: number, rot: number) => {
      const img = imgRef.current;
      if (!img) return { x: 0, y: 0 };
      const natW = img.naturalWidth || img.width || CROP_BOX;
      const natH = img.naturalHeight || img.height || CROP_BOX;
      const effW = rot % 180 === 0 ? natW : natH;
      const effH = rot % 180 === 0 ? natH : natW;
      const baseScale = Math.max(CROP_BOX / effW, CROP_BOX / effH);
      const totalScale = baseScale * z;
      const drawW = effW * totalScale;
      const drawH = effH * totalScale;
      const maxX = Math.max(0, (drawW - CROP_BOX) / 2);
      const maxY = Math.max(0, (drawH - CROP_BOX) / 2);
      return {
        x: Math.max(-maxX, Math.min(maxX, nextX)),
        y: Math.max(-maxY, Math.min(maxY, nextY)),
      };
    },
    [],
  );

  useEffect(() => {
    setImgReady(false);
    setLoadFailed(false);
    setZoom(1);
    setRotation(0);
    setPan({ x: 0, y: 0 });

    const img = new Image();
    img.onload = () => {
      imgRef.current = img;
      setImgReady(true);
    };
    img.onerror = () => {
      imgRef.current = null;
      setLoadFailed(true);
      onLoadError?.('Format gambar tidak dapat dibaca browser. Gunakan file JPG, PNG, atau WebP.');
    };
    img.src = imageSrc;

    return () => {
      imgRef.current = null;
    };
  }, [imageSrc, onLoadError]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !busy && !processing) {
        onCancel();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [busy, processing, onCancel]);

  useEffect(() => {
    if (!imgReady) return;
    setPan((prev) => clampPan(prev.x, prev.y, zoom, rotation));
  }, [imgReady, zoom, rotation, clampPan]);

  useEffect(() => {
    const canvas = canvasRef.current;
    const img = imgRef.current;
    if (!canvas || !img || !imgReady) return;

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = VIEW_SIZE * dpr;
    canvas.height = VIEW_SIZE * dpr;

    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, VIEW_SIZE, VIEW_SIZE);

    ctx.fillStyle = '#0F172A';
    ctx.fillRect(0, 0, VIEW_SIZE, VIEW_SIZE);

    const natW = img.naturalWidth || img.width || CROP_BOX;
    const natH = img.naturalHeight || img.height || CROP_BOX;
    const effW = rotation % 180 === 0 ? natW : natH;
    const effH = rotation % 180 === 0 ? natH : natW;
    const baseScale = Math.max(CROP_BOX / effW, CROP_BOX / effH);
    const totalScale = baseScale * zoom;
    const clamped = clampPan(pan.x, pan.y, zoom, rotation);

    ctx.save();
    ctx.translate(VIEW_SIZE / 2 + clamped.x, VIEW_SIZE / 2 + clamped.y);
    ctx.rotate((rotation * Math.PI) / 180);
    ctx.scale(totalScale, totalScale);
    ctx.drawImage(img, -natW / 2, -natH / 2, natW, natH);
    ctx.restore();

    const cx = VIEW_SIZE / 2;
    const cy = VIEW_SIZE / 2;
    const radius = CROP_BOX / 2;

    // Dim area outside circular crop mask
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, 0, VIEW_SIZE, VIEW_SIZE);
    ctx.arc(cx, cy, radius, 0, Math.PI * 2, true);
    ctx.fillStyle = 'rgba(7, 17, 36, 0.62)';
    ctx.fill('evenodd');
    ctx.restore();

    // Subtle rule-of-thirds guides inside circle while dragging
    if (isDragging) {
      ctx.save();
      ctx.beginPath();
      ctx.arc(cx, cy, radius, 0, Math.PI * 2);
      ctx.clip();
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.25)';
      ctx.lineWidth = 1;
      const left = cx - radius;
      const top = cy - radius;
      const third = CROP_BOX / 3;
      ctx.beginPath();
      ctx.moveTo(left + third, top);
      ctx.lineTo(left + third, top + CROP_BOX);
      ctx.moveTo(left + third * 2, top);
      ctx.lineTo(left + third * 2, top + CROP_BOX);
      ctx.moveTo(left, top + third);
      ctx.lineTo(left + CROP_BOX, top + third);
      ctx.moveTo(left, top + third * 2);
      ctx.lineTo(left + CROP_BOX, top + third * 2);
      ctx.stroke();
      ctx.restore();
    }

    // Crisp circular crop ring
    ctx.save();
    ctx.beginPath();
    ctx.arc(cx, cy, radius, 0, Math.PI * 2);
    ctx.strokeStyle = 'rgba(217, 170, 67, 0.95)';
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.restore();
  }, [imgReady, zoom, rotation, pan, isDragging, clampPan]);

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!imgReady || busy || processing) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    dragRef.current = {
      active: true,
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      originPanX: pan.x,
      originPanY: pan.y,
    };
    setIsDragging(true);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!dragRef.current.active || dragRef.current.pointerId !== e.pointerId) return;
    const canvas = canvasRef.current;
    const rect = canvas?.getBoundingClientRect();
    const cssScale = rect && rect.width > 0 ? VIEW_SIZE / rect.width : 1;
    const dx = (e.clientX - dragRef.current.startX) * cssScale;
    const dy = (e.clientY - dragRef.current.startY) * cssScale;
    setPan(
      clampPan(dragRef.current.originPanX + dx, dragRef.current.originPanY + dy, zoom, rotation),
    );
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (dragRef.current.pointerId === e.pointerId) {
      dragRef.current.active = false;
      dragRef.current.pointerId = -1;
      setIsDragging(false);
    }
  };

  const handleWheel = (e: React.WheelEvent<HTMLCanvasElement>) => {
    if (!imgReady || busy || processing) return;
    e.preventDefault();
    const delta = e.deltaY < 0 ? 0.1 : -0.1;
    setZoom((prev) => Math.max(1, Math.min(3, Number((prev + delta).toFixed(2)))));
  };

  const handleConfirm = async () => {
    const img = imgRef.current;
    if (!img || !imgReady || busy || processing) return;
    setProcessing(true);
    try {
      const outCanvas = document.createElement('canvas');
      outCanvas.width = EXPORT_SIZE;
      outCanvas.height = EXPORT_SIZE;
      const outCtx = outCanvas.getContext('2d');
      if (!outCtx) {
        onCancel();
        return;
      }

      const natW = img.naturalWidth || img.width || CROP_BOX;
      const natH = img.naturalHeight || img.height || CROP_BOX;
      const effW = rotation % 180 === 0 ? natW : natH;
      const effH = rotation % 180 === 0 ? natH : natW;
      const baseScale = Math.max(CROP_BOX / effW, CROP_BOX / effH);
      const totalScale = baseScale * zoom;
      const clamped = clampPan(pan.x, pan.y, zoom, rotation);
      const exportRatio = EXPORT_SIZE / CROP_BOX;

      outCtx.fillStyle = '#ffffff';
      outCtx.fillRect(0, 0, EXPORT_SIZE, EXPORT_SIZE);
      outCtx.save();
      outCtx.translate(
        EXPORT_SIZE / 2 + clamped.x * exportRatio,
        EXPORT_SIZE / 2 + clamped.y * exportRatio,
      );
      outCtx.rotate((rotation * Math.PI) / 180);
      outCtx.scale(totalScale * exportRatio, totalScale * exportRatio);
      outCtx.drawImage(img, -natW / 2, -natH / 2, natW, natH);
      outCtx.restore();

      let dataUrl = outCanvas.toDataURL('image/webp', 0.82);
      if (dataUrl.length > 42000) {
        dataUrl = outCanvas.toDataURL('image/webp', 0.72);
      }
      await onConfirm(dataUrl);
    } finally {
      setProcessing(false);
    }
  };

  const isDisabled = busy || processing;

  const modalNode = (
    <div
      className="animate-modal-backdrop fixed inset-0 z-[60] flex items-center justify-center overflow-y-auto overscroll-contain bg-slate-950/70 px-3 pt-[max(0.75rem,env(safe-area-inset-top))] pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:p-6"
      role="dialog"
      aria-modal="true"
      aria-label="Potong dan Sesuaikan Foto Profil"
    >
      <div className="animate-modal-blur-in my-auto w-full max-w-[380px] overflow-hidden rounded-[24px] border border-[#E5EAF1] bg-white shadow-2xl dark:border-[#1E3557] dark:bg-[#0C1E3A]">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-[#E5EAF1] px-5 py-3.5 dark:border-[#1E3557]">
          <div className="min-w-0 pr-2">
            <h3 className="font-display truncate text-base font-bold text-slate-900 dark:text-white">
              Sesuaikan Foto Profil
            </h3>
            {fileName && (
              <p className="truncate text-[11px] text-slate-500 dark:text-slate-400">{fileName}</p>
            )}
          </div>
          <button
            type="button"
            disabled={isDisabled}
            onClick={onCancel}
            aria-label="Tutup editor foto"
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-slate-500 transition hover:bg-slate-100 hover:text-slate-900 disabled:opacity-50 dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Crop Canvas Stage */}
        <div className="px-5 pt-4 pb-5">
          {loadFailed ? (
            <div className="rounded-2xl border border-rose-200 bg-rose-50 p-4 text-center text-xs text-rose-700 dark:border-rose-900/50 dark:bg-rose-950/30 dark:text-rose-200">
              Gambar tidak dapat dimuat. Silakan pilih file foto berformat JPG, PNG, atau WebP.
            </div>
          ) : (
            <>
              <div className="flex flex-col items-center">
                <div className="relative w-full max-w-[272px] overflow-hidden rounded-2xl border border-[#E5EAF1] bg-slate-900 shadow-inner dark:border-[#1E3557]">
                  <canvas
                    ref={canvasRef}
                    onPointerDown={handlePointerDown}
                    onPointerMove={handlePointerMove}
                    onPointerUp={handlePointerUp}
                    onPointerCancel={handlePointerUp}
                    onWheel={handleWheel}
                    className="block aspect-square w-full touch-none select-none cursor-grab active:cursor-grabbing"
                  />
                  {!imgReady && (
                    <div className="absolute inset-0 flex items-center justify-center bg-slate-900/80 text-xs text-slate-200">
                      Memuat gambar...
                    </div>
                  )}
                </div>

                <p className="mt-2.5 flex items-center gap-1.5 text-[11px] text-slate-500 dark:text-slate-400">
                  <Move className="h-3.5 w-3.5 shrink-0 text-pintu-accent" />
                  Geser foto untuk mengatur posisi wajah di dalam lingkaran
                </p>
              </div>

              {/* Zoom & Rotate Controls */}
              <div className="mt-4 space-y-3 rounded-2xl border border-[#E5EAF1] bg-[#F8FAFC] p-3 dark:border-[#1E3557] dark:bg-[#091830]">
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={!imgReady || isDisabled || zoom <= 1}
                    onClick={() =>
                      setZoom((z) => Math.max(1, Number((z - 0.15).toFixed(2))))
                    }
                    aria-label="Perkecil foto"
                    className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-[#E5EAF1] bg-white text-slate-700 transition hover:bg-slate-100 disabled:opacity-40 dark:border-[#1E3557] dark:bg-[#0C1E3A] dark:text-slate-200 dark:hover:bg-slate-800"
                  >
                    <ZoomOut className="h-4 w-4" />
                  </button>

                  <div className="flex flex-1 flex-col gap-1 px-1">
                    <div className="flex items-center justify-between text-[11px] font-medium text-slate-600 dark:text-slate-300">
                      <span>Perbesaran</span>
                      <span className="font-mono-tabular">{zoom.toFixed(1)}x</span>
                    </div>
                    <input
                      type="range"
                      min={1}
                      max={3}
                      step={0.05}
                      value={zoom}
                      disabled={!imgReady || isDisabled}
                      onChange={(e) => setZoom(Number(e.target.value))}
                      aria-label="Tingkat perbesaran foto"
                      className="h-2 w-full cursor-pointer accent-pintu-primary dark:accent-pintu-accent"
                    />
                  </div>

                  <button
                    type="button"
                    disabled={!imgReady || isDisabled || zoom >= 3}
                    onClick={() =>
                      setZoom((z) => Math.min(3, Number((z + 0.15).toFixed(2))))
                    }
                    aria-label="Perbesar foto"
                    className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-[#E5EAF1] bg-white text-slate-700 transition hover:bg-slate-100 disabled:opacity-40 dark:border-[#1E3557] dark:bg-[#0C1E3A] dark:text-slate-200 dark:hover:bg-slate-800"
                  >
                    <ZoomIn className="h-4 w-4" />
                  </button>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={!imgReady || isDisabled}
                    onClick={() => setRotation((r) => (r + 90) % 360)}
                    className="inline-flex min-h-[40px] flex-1 items-center justify-center gap-1.5 rounded-xl border border-[#E5EAF1] bg-white px-3 text-xs font-medium text-slate-700 transition hover:bg-slate-100 disabled:opacity-40 dark:border-[#1E3557] dark:bg-[#0C1E3A] dark:text-slate-200 dark:hover:bg-slate-800"
                  >
                    <RotateCw className="h-3.5 w-3.5" />
                    Putar 90°
                  </button>
                  <button
                    type="button"
                    disabled={!imgReady || isDisabled}
                    onClick={() => {
                      setZoom(1);
                      setRotation(0);
                      setPan({ x: 0, y: 0 });
                    }}
                    className="inline-flex min-h-[40px] flex-1 items-center justify-center gap-1.5 rounded-xl border border-[#E5EAF1] bg-white px-3 text-xs font-medium text-slate-700 transition hover:bg-slate-100 disabled:opacity-40 dark:border-[#1E3557] dark:bg-[#0C1E3A] dark:text-slate-200 dark:hover:bg-slate-800"
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                    Reset
                  </button>
                </div>
              </div>
            </>
          )}

          {/* Footer Action Buttons */}
          <div className="mt-4 flex items-center gap-2.5">
            <button
              type="button"
              disabled={isDisabled}
              onClick={onCancel}
              className="inline-flex min-h-[44px] flex-1 items-center justify-center rounded-xl border border-[#DFE4EC] bg-white px-4 text-xs font-semibold text-slate-700 transition hover:bg-slate-50 disabled:opacity-50 dark:border-[#1E3557] dark:bg-[#091830] dark:text-slate-200 dark:hover:bg-slate-800"
            >
              Batal
            </button>
            {!loadFailed && (
              <button
                type="button"
                disabled={!imgReady || isDisabled}
                onClick={handleConfirm}
                className="inline-flex min-h-[44px] flex-1 items-center justify-center gap-1.5 rounded-xl bg-pintu-primary px-4 text-xs font-semibold text-pintu-on-primary shadow-sm transition hover:bg-pintu-secondary disabled:opacity-50 dark:bg-pintu-accent dark:text-pintu-on-accent dark:hover:bg-[#E5B852]"
              >
                <Check className="h-4 w-4" />
                {isDisabled ? 'Menyimpan...' : confirmLabel}
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );

  if (typeof document === 'undefined') return modalNode;
  return createPortal(modalNode, document.body);
};

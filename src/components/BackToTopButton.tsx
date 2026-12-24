import React, { useEffect, useState } from 'react';
import { ArrowUp } from 'lucide-react';

interface BackToTopButtonProps {
  /** True when a drawer, bottom sheet, or modal overlay is open. */
  disabled?: boolean;
}

const SHOW_AFTER_PX = 340;
const CIRCLE_RADIUS = 19;
const CIRCUMFERENCE = 2 * Math.PI * CIRCLE_RADIUS;

function vibrateTap(): void {
  if (typeof navigator === 'undefined' || typeof navigator.vibrate !== 'function') return;
  try {
    navigator.vibrate(10);
  } catch {
    // ignore unsupported haptic errors
  }
}

export const BackToTopButton: React.FC<BackToTopButtonProps> = ({ disabled = false }) => {
  const [visible, setVisible] = useState(false);
  const [progress, setProgress] = useState(0);

  useEffect(() => {
    let rafId = 0;

    const update = () => {
      rafId = 0;
      const y = window.scrollY || document.documentElement.scrollTop || 0;
      const docHeight = Math.max(
        document.documentElement.scrollHeight - window.innerHeight,
        1,
      );
      const pct = Math.min(1, Math.max(0, y / docHeight));
      setProgress(pct);
      setVisible(y >= SHOW_AFTER_PX);
    };

    const onScroll = () => {
      if (!rafId) {
        rafId = window.requestAnimationFrame(update);
      }
    };

    update();
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', onScroll, { passive: true });
    return () => {
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('resize', onScroll);
      if (rafId) window.cancelAnimationFrame(rafId);
    };
  }, []);

  const handleClick = () => {
    vibrateTap();
    const prefersReduced =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    window.scrollTo({
      top: 0,
      behavior: prefersReduced ? 'auto' : 'smooth',
    });
  };

  if (!visible || disabled) return null;

  const dashOffset = CIRCUMFERENCE * (1 - progress);

  return (
    <button
      type="button"
      onClick={handleClick}
      aria-label="Kembali ke atas halaman"
      title="Kembali ke atas"
      className="no-print animate-modal-blur-in fixed right-[max(1rem,env(safe-area-inset-right))] bottom-[calc(5.1rem+env(safe-area-inset-bottom))] z-30 flex h-11 w-11 items-center justify-center rounded-full border border-[#E5EAF1] bg-white/95 text-pintu-ink shadow-lg backdrop-blur-md transition duration-200 hover:-translate-y-0.5 hover:border-pintu-accent/70 hover:shadow-xl active:scale-95 lg:right-6 lg:bottom-6 dark:border-[#243B61] dark:bg-[#0F1F38]/95 dark:text-pintu-accent dark:hover:border-pintu-accent/60"
    >
      <svg
        className="pointer-events-none absolute inset-0 h-full w-full -rotate-90"
        viewBox="0 0 44 44"
        aria-hidden="true"
      >
        <circle
          cx="22"
          cy="22"
          r={CIRCLE_RADIUS}
          fill="none"
          stroke="currentColor"
          strokeOpacity="0.14"
          strokeWidth="2.2"
        />
        <circle
          cx="22"
          cy="22"
          r={CIRCLE_RADIUS}
          fill="none"
          stroke="currentColor"
          strokeWidth="2.2"
          strokeLinecap="round"
          strokeDasharray={CIRCUMFERENCE}
          strokeDashoffset={dashOffset}
          className="text-pintu-accent"
        />
      </svg>
      <ArrowUp className="relative h-4 w-4" />
    </button>
  );
};

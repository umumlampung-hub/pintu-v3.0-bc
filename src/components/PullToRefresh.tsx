import React, { useCallback, useEffect, useRef, useState } from 'react';
import { AlertCircle, ArrowDown, CheckCircle2, RefreshCw, WifiOff } from 'lucide-react';

export type PullRefreshPhase = 'idle' | 'pulling' | 'armed' | 'refreshing' | 'success' | 'offline' | 'error';

interface PullToRefreshProps {
  onRefresh: () => Promise<void>;
  /** True when a drawer, bottom sheet, or shell-level overlay is open. */
  disabled?: boolean;
  /** Latest sync error message from context (used to distinguish success vs error after refresh). */
  syncError?: string | null;
  /** Optional ISO timestamp of the latest sync to show in the success status line. */
  lastSyncedAt?: string;
  children: React.ReactNode;
}

const DEADZONE_PX = 10;
const TRIGGER_THRESHOLD_PX = 64;
const MAX_PULL_PX = 104;
const RESISTANCE = 0.48;
const MIN_REFRESH_MS = 480;
const SUCCESS_HOLD_MS = 950;
const NOTICE_HOLD_MS = 1400;

function vibrateSafe(pattern: number | number[]): void {
  if (typeof navigator === 'undefined' || typeof navigator.vibrate !== 'function') return;
  try {
    navigator.vibrate(pattern);
  } catch {
    // Some browsers silently block vibration outside user gesture or unsupported platforms.
  }
}

function formatWibClock(iso?: string): string {
  const date = iso ? new Date(iso) : new Date();
  if (Number.isNaN(date.getTime())) return '';
  try {
    const formatted = new Intl.DateTimeFormat('id-ID', {
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
      timeZone: 'Asia/Jakarta',
    }).format(date);
    return `${formatted.replace('.', ':')} WIB`;
  } catch {
    return '';
  }
}

function hasScrolledAncestor(target: EventTarget | null): boolean {
  let node = target instanceof HTMLElement ? target : null;
  while (node && node !== document.body && node !== document.documentElement) {
    if (
      node.dataset.noPtr === 'true' ||
      node.getAttribute('role') === 'dialog' ||
      node.getAttribute('aria-modal') === 'true'
    ) {
      return true;
    }
    const style = window.getComputedStyle(node);
    const overflowY = style.overflowY;
    if ((overflowY === 'auto' || overflowY === 'scroll') && node.scrollHeight > node.clientHeight && node.scrollTop > 0) {
      return true;
    }
    node = node.parentElement;
  }
  return false;
}

function shouldIgnoreTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target.isContentEditable) {
    return true;
  }
  if (hasScrolledAncestor(target)) return true;
  // Ignore if any modal/dialog is currently mounted open on screen
  if (document.querySelector('[role="dialog"][aria-modal="true"], [data-ptr-block="true"]')) {
    return true;
  }
  return false;
}

export const PullToRefresh: React.FC<PullToRefreshProps> = ({
  onRefresh,
  disabled = false,
  syncError,
  lastSyncedAt,
  children,
}) => {
  const [phase, setPhase] = useState<PullRefreshPhase>('idle');
  const [statusTime, setStatusTime] = useState('');

  const contentRef = useRef<HTMLDivElement | null>(null);
  const indicatorRef = useRef<HTMLDivElement | null>(null);
  const progressCircleRef = useRef<SVGCircleElement | null>(null);

  const phaseRef = useRef<PullRefreshPhase>('idle');
  const disabledRef = useRef(disabled);
  const syncErrorRef = useRef(syncError);
  const lastSyncedAtRef = useRef(lastSyncedAt);
  const onRefreshRef = useRef(onRefresh);

  const startXRef = useRef(0);
  const startYRef = useRef(0);
  const trackingRef = useRef(false);
  const activePullRef = useRef(false);
  const pullDistanceRef = useRef(0);
  const armedHapticSentRef = useRef(false);
  const resetTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const clearTransformTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    disabledRef.current = disabled;
  }, [disabled]);

  useEffect(() => {
    syncErrorRef.current = syncError;
  }, [syncError]);

  useEffect(() => {
    lastSyncedAtRef.current = lastSyncedAt;
  }, [lastSyncedAt]);

  useEffect(() => {
    onRefreshRef.current = onRefresh;
  }, [onRefresh]);

  const setPhaseSync = useCallback((next: PullRefreshPhase) => {
    phaseRef.current = next;
    setPhase(next);
  }, []);

  const applyVisualOffset = useCallback((distance: number, animate: boolean) => {
    const transition = animate ? 'transform 260ms cubic-bezier(0.22, 1, 0.36, 1), opacity 200ms ease' : 'none';
    const progress = Math.min(1, Math.max(0, distance / TRIGGER_THRESHOLD_PX));

    if (contentRef.current) {
      if (clearTransformTimerRef.current) {
        clearTimeout(clearTransformTimerRef.current);
        clearTransformTimerRef.current = null;
      }
      if (distance > 0) {
        contentRef.current.style.willChange = 'transform';
        contentRef.current.style.transition = animate
          ? 'transform 260ms cubic-bezier(0.22, 1, 0.36, 1)'
          : 'none';
        contentRef.current.style.transform = `translate3d(0, ${distance}px, 0)`;
      } else if (animate && contentRef.current.style.transform) {
        contentRef.current.style.transition = 'transform 260ms cubic-bezier(0.22, 1, 0.36, 1)';
        contentRef.current.style.transform = 'translate3d(0, 0, 0)';
        clearTransformTimerRef.current = setTimeout(() => {
          clearTransformTimerRef.current = null;
          if (contentRef.current && pullDistanceRef.current === 0) {
            contentRef.current.style.transform = '';
            contentRef.current.style.transition = '';
            contentRef.current.style.willChange = '';
          }
        }, 280);
      } else {
        contentRef.current.style.transform = '';
        contentRef.current.style.transition = '';
        contentRef.current.style.willChange = '';
      }
    }

    if (indicatorRef.current) {
      const clampedY = Math.max(-56, distance - 52);
      indicatorRef.current.style.transition = transition;
      indicatorRef.current.style.transform = `translate3d(-50%, ${clampedY}px, 0) scale(${0.86 + progress * 0.14})`;
      indicatorRef.current.style.opacity = distance > 2 ? String(Math.min(1, progress * 1.15)) : '0';
    }

    if (progressCircleRef.current) {
      const circumference = 2 * Math.PI * 10;
      progressCircleRef.current.style.strokeDashoffset = String(circumference * (1 - progress));
    }
  }, []);

  const scheduleResetToIdle = useCallback(
    (delayMs: number) => {
      if (resetTimerRef.current) clearTimeout(resetTimerRef.current);
      resetTimerRef.current = setTimeout(() => {
        resetTimerRef.current = null;
        pullDistanceRef.current = 0;
        applyVisualOffset(0, true);
        setPhaseSync('idle');
      }, delayMs);
    },
    [applyVisualOffset, setPhaseSync],
  );

  const runRefreshCycle = useCallback(async () => {
    if (resetTimerRef.current) {
      clearTimeout(resetTimerRef.current);
      resetTimerRef.current = null;
    }

    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      setPhaseSync('offline');
      pullDistanceRef.current = 56;
      applyVisualOffset(56, true);
      vibrateSafe([24, 40, 24]);
      scheduleResetToIdle(NOTICE_HOLD_MS);
      return;
    }

    setPhaseSync('refreshing');
    pullDistanceRef.current = 58;
    applyVisualOffset(58, true);

    const startedAt = Date.now();
    let threw = false;
    try {
      await onRefreshRef.current();
    } catch {
      threw = true;
    }

    const elapsed = Date.now() - startedAt;
    if (elapsed < MIN_REFRESH_MS) {
      await new Promise((resolve) => setTimeout(resolve, MIN_REFRESH_MS - elapsed));
    }
    // Allow React state flush for syncError / lastSyncedAt updated inside refreshData
    await new Promise((resolve) => setTimeout(resolve, 35));

    if (threw || Boolean(syncErrorRef.current)) {
      setPhaseSync('error');
      vibrateSafe([25, 45, 25]);
      scheduleResetToIdle(NOTICE_HOLD_MS);
      return;
    }

    setStatusTime(formatWibClock(lastSyncedAtRef.current));
    setPhaseSync('success');
    vibrateSafe([10, 36, 14]);
    scheduleResetToIdle(SUCCESS_HOLD_MS);
  }, [applyVisualOffset, scheduleResetToIdle, setPhaseSync]);

  useEffect(() => {
    const onTouchStart = (e: TouchEvent) => {
      if (disabledRef.current) return;
      if (phaseRef.current === 'refreshing') return;
      if (e.touches.length !== 1) {
        trackingRef.current = false;
        return;
      }
      if (window.scrollY > 1) return;
      if (shouldIgnoreTarget(e.target)) return;

      const touch = e.touches[0];
      startXRef.current = touch.clientX;
      startYRef.current = touch.clientY;
      trackingRef.current = true;
      activePullRef.current = false;
      armedHapticSentRef.current = false;
    };

    const onTouchMove = (e: TouchEvent) => {
      if (!trackingRef.current) return;
      if (disabledRef.current || phaseRef.current === 'refreshing' || e.touches.length !== 1) {
        trackingRef.current = false;
        if (activePullRef.current) {
          activePullRef.current = false;
          applyVisualOffset(0, true);
          setPhaseSync('idle');
        }
        return;
      }

      const touch = e.touches[0];
      const dx = touch.clientX - startXRef.current;
      const dy = touch.clientY - startYRef.current;

      if (!activePullRef.current) {
        if (dy < -4 || window.scrollY > 1) {
          trackingRef.current = false;
          return;
        }
        if (Math.abs(dx) > Math.abs(dy) && Math.abs(dx) > 6) {
          trackingRef.current = false;
          return;
        }
        if (dy < DEADZONE_PX) return;
        activePullRef.current = true;
        if (resetTimerRef.current) {
          clearTimeout(resetTimerRef.current);
          resetTimerRef.current = null;
        }
        setPhaseSync('pulling');
      }

      if (dy <= 0) {
        pullDistanceRef.current = 0;
        applyVisualOffset(0, false);
        setPhaseSync('pulling');
        armedHapticSentRef.current = false;
        return;
      }

      if (e.cancelable) {
        e.preventDefault();
      }

      const damped = Math.min(MAX_PULL_PX, (dy - DEADZONE_PX) * RESISTANCE);
      pullDistanceRef.current = damped;
      applyVisualOffset(damped, false);

      if (damped >= TRIGGER_THRESHOLD_PX) {
        if (phaseRef.current !== 'armed') {
          setPhaseSync('armed');
          if (!armedHapticSentRef.current) {
            armedHapticSentRef.current = true;
            vibrateSafe(12);
          }
        }
      } else if (phaseRef.current !== 'pulling') {
        setPhaseSync('pulling');
        armedHapticSentRef.current = false;
      }
    };

    const finishTouch = () => {
      if (!trackingRef.current && !activePullRef.current) return;
      trackingRef.current = false;
      const wasPulling = activePullRef.current;
      activePullRef.current = false;

      if (!wasPulling) return;

      if (pullDistanceRef.current >= TRIGGER_THRESHOLD_PX) {
        void runRefreshCycle();
      } else {
        pullDistanceRef.current = 0;
        applyVisualOffset(0, true);
        setPhaseSync('idle');
      }
    };

    document.addEventListener('touchstart', onTouchStart, { passive: true });
    document.addEventListener('touchmove', onTouchMove, { passive: false });
    document.addEventListener('touchend', finishTouch, { passive: true });
    document.addEventListener('touchcancel', finishTouch, { passive: true });

    return () => {
      document.removeEventListener('touchstart', onTouchStart);
      document.removeEventListener('touchmove', onTouchMove);
      document.removeEventListener('touchend', finishTouch);
      document.removeEventListener('touchcancel', finishTouch);
      if (resetTimerRef.current) clearTimeout(resetTimerRef.current);
      if (clearTransformTimerRef.current) clearTimeout(clearTransformTimerRef.current);
    };
  }, [applyVisualOffset, runRefreshCycle, setPhaseSync]);

  const circumference = 2 * Math.PI * 10;

  const statusText = (() => {
    switch (phase) {
      case 'pulling':
        return 'Tarik untuk menyegarkan';
      case 'armed':
        return 'Lepaskan untuk menyegarkan';
      case 'refreshing':
        return 'Menyinkronkan data...';
      case 'success':
        return statusTime ? `Data terbaru · ${statusTime}` : 'Data terbaru';
      case 'offline':
        return 'Mode offline · data lokal';
      case 'error':
        return 'Gagal menyinkronkan';
      default:
        return '';
    }
  })();

  const isArmed = phase === 'armed';
  const isSuccess = phase === 'success';
  const isOffline = phase === 'offline';
  const isError = phase === 'error';

  return (
    <div className="relative flex min-w-0 flex-1 flex-col">
      {/* Floating Pull-to-Refresh Status Capsule */}
      <div
        ref={indicatorRef}
        aria-live="polite"
        aria-atomic="true"
        style={{ opacity: 0, transform: 'translate3d(-50%, -56px, 0) scale(0.86)' }}
        className={`no-print pointer-events-none fixed top-[calc(3.75rem+env(safe-area-inset-top))] left-1/2 z-40 flex items-center gap-2.5 rounded-2xl border px-3.5 py-2 shadow-lg backdrop-blur-md motion-reduce:transition-none lg:top-[calc(4.5rem+env(safe-area-inset-top))] ${
          isSuccess
            ? 'border-emerald-200 bg-white/95 text-emerald-800 dark:border-emerald-800/70 dark:bg-[#0F1F38]/95 dark:text-emerald-200'
            : isOffline
              ? 'border-amber-200 bg-white/95 text-amber-800 dark:border-amber-800/70 dark:bg-[#0F1F38]/95 dark:text-amber-200'
              : isError
                ? 'border-rose-200 bg-white/95 text-rose-800 dark:border-rose-800/70 dark:bg-[#0F1F38]/95 dark:text-rose-200'
                : isArmed
                  ? 'border-pintu-accent/70 bg-white/95 text-pintu-ink dark:border-pintu-accent/60 dark:bg-[#0F1F38]/95 dark:text-pintu-accent'
                  : 'border-[#E5EAF1] bg-white/95 text-slate-700 dark:border-[#243B61] dark:bg-[#0F1F38]/95 dark:text-slate-200'
        }`}
      >
        <div className="relative flex h-6 w-6 shrink-0 items-center justify-center">
          {(phase === 'pulling' || phase === 'armed') && (
            <>
              <svg className="h-6 w-6 -rotate-90" viewBox="0 0 24 24" aria-hidden="true">
                <circle
                  cx="12"
                  cy="12"
                  r="10"
                  fill="none"
                  stroke="currentColor"
                  strokeOpacity="0.16"
                  strokeWidth="2.2"
                />
                <circle
                  ref={progressCircleRef}
                  cx="12"
                  cy="12"
                  r="10"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2.2"
                  strokeLinecap="round"
                  strokeDasharray={circumference}
                  strokeDashoffset={circumference}
                />
              </svg>
              <ArrowDown
                className={`absolute h-3 w-3 transition-transform duration-200 ${
                  isArmed ? 'rotate-180' : 'rotate-0'
                }`}
              />
            </>
          )}
          {phase === 'refreshing' && <RefreshCw className="h-4 w-4 animate-spin text-pintu-ink dark:text-pintu-accent" />}
          {isSuccess && <CheckCircle2 className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />}
          {isOffline && <WifiOff className="h-4 w-4 text-amber-600 dark:text-amber-400" />}
          {isError && <AlertCircle className="h-4 w-4 text-rose-600 dark:text-rose-400" />}
        </div>

        <span className="font-mono-tabular whitespace-nowrap text-xs font-semibold tracking-tight">
          {statusText}
        </span>
      </div>

      {/* Main Content Shift Wrapper */}
      <div ref={contentRef} className="flex flex-1 flex-col motion-reduce:transform-none">
        {children}
      </div>
    </div>
  );
};

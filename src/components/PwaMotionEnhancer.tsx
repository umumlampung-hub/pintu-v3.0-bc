import { useEffect } from 'react';

interface PwaMotionEnhancerProps {
  /** Keyed by active route/menu so scroll-reveal re-scans when the user switches screens. */
  routeKey: string;
}

const CARD_SELECTOR = [
  '[data-spotlight="true"]',
  'main section.rounded-2xl',
  'main section.rounded-3xl',
  'main article.rounded-2xl',
  'main article.rounded-3xl',
  'main div.rounded-2xl.border',
  'main div.rounded-3xl.border',
].join(', ');

function isEligibleCard(el: HTMLElement): boolean {
  if (el.dataset.noSpotlight === 'true') return false;
  if (el.closest('[role="dialog"], [aria-modal="true"], .no-spotlight')) return false;
  const rect = el.getBoundingClientRect();
  if (rect.width < 110 || rect.height < 48) return false;
  // Avoid adding overlay inside tiny inline chips/badges
  return true;
}

function isEligibleReveal(el: HTMLElement): boolean {
  if (el.dataset.noReveal === 'true') return false;
  if (el.dataset.revealBound === '1') return false;
  if (el.closest('[role="dialog"], [aria-modal="true"], .no-reveal, thead, tbody')) return false;
  // Skip nested cards inside another card that is already being revealed
  const parent = el.parentElement?.closest('[data-reveal-bound="1"]');
  if (parent) return false;
  const rect = el.getBoundingClientRect();
  if (rect.width < 80 || rect.height < 32) return false;
  return true;
}

/**
 * Enhances cards inside <main> with:
 * 1) Pointer/touch-reactive Spotlight Card glow (zero React re-renders)
 * 2) Staggered Scroll Reveal for below-the-fold cards (above-the-fold stays instantly visible)
 */
export function PwaMotionEnhancer({ routeKey }: PwaMotionEnhancerProps): null {
  // 1) Spotlight card delegated pointer tracking
  useEffect(() => {
    const prefersReduced =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    if (prefersReduced) return;

    let activeCard: HTMLElement | null = null;
    let clearTimer: ReturnType<typeof setTimeout> | null = null;

    const clearActive = (delayMs = 0) => {
      if (clearTimer) {
        clearTimeout(clearTimer);
        clearTimer = null;
      }
      const target = activeCard;
      if (!target) return;
      const run = () => {
        target.style.setProperty('--spot-opacity', '0');
        if (activeCard === target) activeCard = null;
      };
      if (delayMs > 0) {
        clearTimer = setTimeout(run, delayMs);
      } else {
        run();
      }
    };

    const updateSpotlight = (e: PointerEvent) => {
      const targetNode = e.target instanceof HTMLElement ? e.target : null;
      if (!targetNode) return;
      const rawCard = targetNode.closest<HTMLElement>(CARD_SELECTOR);
      if (!rawCard || !isEligibleCard(rawCard)) {
        if (activeCard) clearActive(0);
        return;
      }

      if (activeCard && activeCard !== rawCard) {
        activeCard.style.setProperty('--spot-opacity', '0');
      }
      if (clearTimer) {
        clearTimeout(clearTimer);
        clearTimer = null;
      }

      if (!rawCard.classList.contains('pintu-spotlight')) {
        rawCard.classList.add('pintu-spotlight');
        const pos = window.getComputedStyle(rawCard).position;
        if (pos === 'static') {
          rawCard.classList.add('pintu-spotlight-rel');
        }
      }

      const rect = rawCard.getBoundingClientRect();
      const x = e.clientX - rect.left;
      const y = e.clientY - rect.top;
      rawCard.style.setProperty('--spot-x', `${x}px`);
      rawCard.style.setProperty('--spot-y', `${y}px`);
      rawCard.style.setProperty('--spot-opacity', '1');
      activeCard = rawCard;
    };

    const onPointerDown = (e: PointerEvent) => {
      updateSpotlight(e);
    };

    const onPointerMove = (e: PointerEvent) => {
      // On touch devices only glow during active touch drag/tap (not stray scroll end)
      if (e.pointerType === 'touch' && e.pressure === 0) return;
      updateSpotlight(e);
    };

    const onPointerEnd = (e: PointerEvent) => {
      if (e.pointerType === 'touch') {
        clearActive(260);
      } else {
        clearActive(0);
      }
    };

    const onPointerLeaveWindow = () => clearActive(0);

    document.addEventListener('pointerdown', onPointerDown, { passive: true });
    document.addEventListener('pointermove', onPointerMove, { passive: true });
    document.addEventListener('pointerup', onPointerEnd, { passive: true });
    document.addEventListener('pointercancel', onPointerEnd, { passive: true });
    document.addEventListener('mouseleave', onPointerLeaveWindow, { passive: true });

    return () => {
      if (clearTimer) clearTimeout(clearTimer);
      clearActive(0);
      document.removeEventListener('pointerdown', onPointerDown);
      document.removeEventListener('pointermove', onPointerMove);
      document.removeEventListener('pointerup', onPointerEnd);
      document.removeEventListener('pointercancel', onPointerEnd);
      document.removeEventListener('mouseleave', onPointerLeaveWindow);
    };
  }, []);

  // 2) Scroll reveal via IntersectionObserver (re-scans on route changes & dynamic content)
  useEffect(() => {
    const prefersReduced =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    if (prefersReduced || typeof IntersectionObserver === 'undefined') return;

    const mainEl = document.querySelector('main');
    if (!mainEl) return;

    const observed = new Set<HTMLElement>();
    const revealTimers: Array<ReturnType<typeof setTimeout>> = [];

    const revealElement = (el: HTMLElement, delayMs = 0) => {
      el.style.setProperty('--reveal-delay', `${delayMs}ms`);
      el.classList.remove('pintu-reveal-init');
      el.classList.add('pintu-reveal-in');
      observer.unobserve(el);
      observed.delete(el);
      // Clean inline transition classes after animation completes so cards stay razor-sharp
      const t = setTimeout(() => {
        el.classList.remove('pintu-reveal-in');
        el.style.removeProperty('--reveal-delay');
      }, 650 + delayMs);
      revealTimers.push(t);
    };

    const observer = new IntersectionObserver(
      (entries) => {
        let batchIdx = 0;
        for (const entry of entries) {
          if (!entry.isIntersecting) continue;
          const el = entry.target as HTMLElement;
          const delay = Math.min(batchIdx * 50, 220);
          batchIdx += 1;
          revealElement(el, delay);
        }
      },
      { threshold: 0.04, rootMargin: '0px 0px -24px 0px' },
    );

    const scanCards = () => {
      const candidates = mainEl.querySelectorAll<HTMLElement>(CARD_SELECTOR);
      const vh = window.innerHeight || 800;
      candidates.forEach((el) => {
        if (!isEligibleReveal(el)) return;
        el.dataset.revealBound = '1';
        const rect = el.getBoundingClientRect();
        // Keep everything currently in or above the viewport immediately visible
        if (rect.top <= vh * 0.96) {
          return;
        }
        el.classList.add('pintu-reveal-init');
        observed.add(el);
        observer.observe(el);
      });
    };

    // Wait one animation frame for lazy route views to lay out before scanning
    const rafId = window.requestAnimationFrame(scanCards);
    const moTimer: { id: ReturnType<typeof setTimeout> | null } = { id: null };
    const mo = new MutationObserver(() => {
      if (moTimer.id) clearTimeout(moTimer.id);
      moTimer.id = setTimeout(scanCards, 120);
    });
    mo.observe(mainEl, { childList: true, subtree: true });

    // Safety net: reveal any element near/passed viewport on rapid scroll jumps
    const onScrollFallback = () => {
      const vh = window.innerHeight || 800;
      let idx = 0;
      observed.forEach((el) => {
        const rect = el.getBoundingClientRect();
        if (rect.top <= vh * 1.02) {
          revealElement(el, Math.min(idx * 40, 160));
          idx += 1;
        }
      });
    };
    window.addEventListener('scroll', onScrollFallback, { passive: true });

    return () => {
      window.cancelAnimationFrame(rafId);
      if (moTimer.id) clearTimeout(moTimer.id);
      mo.disconnect();
      observer.disconnect();
      window.removeEventListener('scroll', onScrollFallback);
      revealTimers.forEach(clearTimeout);
      observed.forEach((el) => {
        el.classList.remove('pintu-reveal-init', 'pintu-reveal-in');
        el.style.removeProperty('--reveal-delay');
      });
    };
  }, [routeKey]);

  return null;
}

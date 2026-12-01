import { useCallback, useEffect, useRef, type RefObject } from 'react';
import type Lenis from 'lenis';

export interface SmoothSectionSnapOptions {
  lenisRef: RefObject<Lenis | null>;
  enabled: boolean;
  paused: boolean;
  sectionSelector?: string;
  onActiveSectionChange?: (sectionId: string, index: number) => void;
}

export interface SmoothSectionSnapControls {
  glideToElement: (id: string, durationMs?: number) => void;
  stepSection: (dir: 1 | -1) => void;
}

function easeInOutCubic(t: number): number {
  return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
}

function isDesktopSnapViewport(): boolean {
  return typeof window !== 'undefined' && window.innerWidth >= 1024;
}

function getHeaderOffset(): number {
  if (typeof window === 'undefined') return 64;
  return window.innerWidth >= 1024 ? 64 : 60;
}

function getMaxScroll(): number {
  if (typeof window === 'undefined' || typeof document === 'undefined') return 0;
  return Math.max(0, document.documentElement.scrollHeight - window.innerHeight);
}

function isInteractiveScrollExclusion(target: EventTarget | null): boolean {
  if (!(target instanceof Element)) return false;
  return Boolean(target.closest('[data-lenis-prevent], [role="dialog"]'));
}

export function useSmoothSectionSnap(options: SmoothSectionSnapOptions): SmoothSectionSnapControls {
  const { lenisRef, enabled, paused, sectionSelector = '.snap-section', onActiveSectionChange } = options;

  const animatingRef = useRef(false);
  const lockUntilRef = useRef(0);
  const rafIdRef = useRef(0);
  const settleTimerRef = useRef(0);
  const releaseTimerRef = useRef(0);
  const wheelAccumRef = useRef(0);
  const lastWheelAtRef = useRef(0);
  const touchActiveRef = useRef(false);
  const usedTouchRef = useRef(false);
  const touchStartScrollYRef = useRef(0);
  const touchStartIdxRef = useRef(0);
  const lastSectionIdRef = useRef('');

  const enabledRef = useRef(enabled);
  const pausedRef = useRef(paused);
  const onChangeRef = useRef(onActiveSectionChange);

  enabledRef.current = enabled;
  pausedRef.current = paused;
  onChangeRef.current = onActiveSectionChange;

  const getSections = useCallback((): HTMLElement[] => {
    if (typeof document === 'undefined') return [];
    return Array.from(document.querySelectorAll<HTMLElement>(sectionSelector));
  }, [sectionSelector]);

  const currentIndex = useCallback((sections: HTMLElement[]): number => {
    const center = window.scrollY + window.innerHeight * 0.5;
    let bestIdx = 0;
    let bestDist = Infinity;
    for (let i = 0; i < sections.length; i += 1) {
      const rect = sections[i].getBoundingClientRect();
      const secCenter = window.scrollY + rect.top + rect.height * 0.5;
      const dist = Math.abs(secCenter - center);
      if (dist < bestDist) {
        bestDist = dist;
        bestIdx = i;
      }
    }
    return bestIdx;
  }, []);

  const notifyActiveSection = useCallback(() => {
    const sections = getSections();
    if (!sections.length) return;
    const idx = currentIndex(sections);
    const id = sections[idx]?.id ?? '';
    if (id && id !== lastSectionIdRef.current) {
      lastSectionIdRef.current = id;
      onChangeRef.current?.(id, idx);
    }
  }, [currentIndex, getSections]);

  const glideToY = useCallback(
    (rawTargetY: number, durationMs = 720) => {
      if (typeof window === 'undefined' || typeof document === 'undefined') return;
      if (rafIdRef.current) {
        cancelAnimationFrame(rafIdRef.current);
        rafIdRef.current = 0;
      }
      if (settleTimerRef.current) {
        window.clearTimeout(settleTimerRef.current);
        settleTimerRef.current = 0;
      }
      if (releaseTimerRef.current) {
        window.clearTimeout(releaseTimerRef.current);
        releaseTimerRef.current = 0;
      }

      const maxScroll = Math.max(0, document.documentElement.scrollHeight - window.innerHeight);
      const targetY = Math.max(0, Math.min(maxScroll, Math.round(rawTargetY)));
      const startY = window.scrollY;
      const diff = targetY - startY;

      if (!enabledRef.current || Math.abs(diff) < 2) {
        window.scrollTo(0, targetY);
        animatingRef.current = false;
        notifyActiveSection();
        return;
      }

      animatingRef.current = true;
      lockUntilRef.current = performance.now() + durationMs + 140;

      const lenis = lenisRef.current;
      if (lenis) {
        releaseTimerRef.current = window.setTimeout(() => {
          animatingRef.current = false;
          notifyActiveSection();
        }, durationMs + 60);

        lenis.scrollTo(targetY, {
          duration: durationMs / 1000,
          easing: easeInOutCubic,
          force: true,
          lock: true,
          onComplete: () => {
            if (releaseTimerRef.current) {
              window.clearTimeout(releaseTimerRef.current);
              releaseTimerRef.current = 0;
            }
            animatingRef.current = false;
            notifyActiveSection();
          },
        });
        return;
      }

      const startTime = performance.now();
      const step = (now: number) => {
        const elapsed = now - startTime;
        const t = Math.min(1, elapsed / durationMs);
        const eased = easeInOutCubic(t);
        window.scrollTo(0, Math.round(startY + diff * eased));
        if (t < 1) {
          rafIdRef.current = requestAnimationFrame(step);
        } else {
          rafIdRef.current = 0;
          animatingRef.current = false;
          notifyActiveSection();
        }
      };

      rafIdRef.current = requestAnimationFrame(step);
    },
    [lenisRef, notifyActiveSection]
  );

  const getSectionTargetY = useCallback((section: HTMLElement, idx: number): number => {
    if (idx === 0) return 0;
    const offset = getHeaderOffset();
    return section.getBoundingClientRect().top + window.scrollY - offset;
  }, []);

  const stepSection = useCallback(
    (dir: 1 | -1) => {
      const sections = getSections();
      if (!sections.length) return;
      const idx = currentIndex(sections);
      const lastIdx = sections.length - 1;
      const cur = sections[idx];
      const rect = cur.getBoundingClientRect();
      const headerOffset = getHeaderOffset();
      const maxScroll = getMaxScroll();
      const effectiveLastTop = Math.min(getSectionTargetY(sections[lastIdx], lastIdx), maxScroll);

      if (idx === lastIdx && dir > 0) {
        if (window.scrollY >= maxScroll - 4) {
          return;
        }
        if (rect.bottom > window.innerHeight + 16) {
          const delta = Math.min(window.innerHeight * 0.72, maxScroll - window.scrollY);
          glideToY(window.scrollY + delta, 580);
          return;
        }
        glideToY(maxScroll, 560);
        return;
      }

      if (idx === lastIdx && dir < 0) {
        if (window.scrollY > effectiveLastTop + 12) {
          const upTarget =
            window.scrollY - effectiveLastTop > window.innerHeight * 0.9
              ? window.scrollY - window.innerHeight * 0.72
              : effectiveLastTop;
          glideToY(upTarget, 580);
          return;
        }
      }

      // Allow tall lower sections to finish scrolling cleanly before advancing
      if (idx < lastIdx && dir > 0 && rect.bottom > window.innerHeight + 16) {
        const delta = Math.min(window.innerHeight * 0.72, rect.bottom - window.innerHeight);
        glideToY(window.scrollY + delta, 580);
        return;
      }
      if (dir < 0 && rect.top < headerOffset - 16) {
        const upTarget = idx === 0 ? window.scrollY + rect.top : window.scrollY + rect.top - headerOffset;
        glideToY(upTarget, 580);
        return;
      }

      const nextIdx = Math.max(0, Math.min(lastIdx, idx + dir));
      const targetSec = sections[nextIdx];
      glideToY(getSectionTargetY(targetSec, nextIdx), 720);
    },
    [currentIndex, getSectionTargetY, getSections, glideToY]
  );

  const glideToElement = useCallback(
    (id: string, durationMs = 760) => {
      if (typeof document === 'undefined' || typeof window === 'undefined') return;
      if (id === 'top' || id === 'chapter-1') {
        glideToY(0, durationMs);
        return;
      }
      const target = document.getElementById(id);
      if (!target) return;
      const sections = getSections();
      const idx = sections.indexOf(target);
      const headerOffset = idx === 0 ? 0 : getHeaderOffset();
      const topY = target.getBoundingClientRect().top + window.scrollY - headerOffset;
      glideToY(topY, durationMs);
    },
    [getSections, glideToY]
  );

  useEffect(() => {
    if (typeof window === 'undefined' || !enabled) return;

    const scheduleSettle = (delayMs = 140) => {
      if (settleTimerRef.current) {
        window.clearTimeout(settleTimerRef.current);
      }
      settleTimerRef.current = window.setTimeout(() => {
        if (!isDesktopSnapViewport() || pausedRef.current || animatingRef.current || touchActiveRef.current) return;
        const activeTag = (document.activeElement?.tagName ?? '').toUpperCase();
        if (activeTag === 'INPUT' || activeTag === 'TEXTAREA' || activeTag === 'SELECT') return;

        const sections = getSections();
        if (!sections.length) return;

        const lastIdx = sections.length - 1;
        const maxScroll = getMaxScroll();
        const effectiveLastTop = Math.min(getSectionTargetY(sections[lastIdx], lastIdx), maxScroll);

        // Protect footer zone so scrolling into <footer> never snaps back to #workspace-overview
        if (window.scrollY >= maxScroll - 24 || window.scrollY > effectiveLastTop + 8) {
          usedTouchRef.current = false;
          return;
        }

        if (usedTouchRef.current) {
          usedTouchRef.current = false;
          const startIdx = Math.max(0, Math.min(lastIdx, touchStartIdxRef.current));
          const startSec = sections[startIdx];
          const startRect = startSec.getBoundingClientRect();
          const delta = window.scrollY - touchStartScrollYRef.current;
          const threshold = window.innerHeight * 0.14;
          if (startIdx === lastIdx && delta > threshold && window.scrollY < maxScroll - 4) {
            glideToY(maxScroll, 480);
            return;
          }
          if (startRect.height <= window.innerHeight + 28) {
            let targetIdx = currentIndex(sections);
            if (targetIdx === startIdx) {
              if (delta > threshold && startIdx < lastIdx) {
                targetIdx = startIdx + 1;
              } else if (delta < -threshold && startIdx > 0) {
                targetIdx = startIdx - 1;
              }
            }
            const targetY = getSectionTargetY(sections[targetIdx], targetIdx);
            if (Math.abs(targetY - window.scrollY) > 6) {
              glideToY(targetY, 480);
              return;
            }
          }
        }

        const idx = currentIndex(sections);
        const cur = sections[idx];
        const rect = cur.getBoundingClientRect();
        const targetY = getSectionTargetY(cur, idx);
        const deltaTop = targetY - window.scrollY;
        if (rect.height <= window.innerHeight + 28 && Math.abs(deltaTop) > 6 && Math.abs(deltaTop) < window.innerHeight * 0.48) {
          glideToY(targetY, 520);
        }
      }, delayMs);
    };

    const onWheel = (ev: WheelEvent) => {
      if (!isDesktopSnapViewport() || pausedRef.current || ev.ctrlKey || ev.metaKey || isInteractiveScrollExclusion(ev.target)) return;
      const now = performance.now();
      if (animatingRef.current || now < lockUntilRef.current) {
        ev.preventDefault();
        ev.stopImmediatePropagation();
        return;
      }
      if (now - lastWheelAtRef.current > 180) {
        wheelAccumRef.current = 0;
      }
      lastWheelAtRef.current = now;
      wheelAccumRef.current += ev.deltaY;

      if (Math.abs(wheelAccumRef.current) >= 24) {
        const dir: 1 | -1 = wheelAccumRef.current > 0 ? 1 : -1;
        const maxScroll = getMaxScroll();
        if ((dir > 0 && window.scrollY >= maxScroll - 2) || (dir < 0 && window.scrollY <= 1)) {
          wheelAccumRef.current = 0;
          return;
        }
        ev.preventDefault();
        ev.stopImmediatePropagation();
        wheelAccumRef.current = 0;
        stepSection(dir);
      }
    };

    const onKeyDown = (ev: KeyboardEvent) => {
      if (pausedRef.current) return;
      const tag = (document.activeElement?.tagName ?? '').toUpperCase();
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || tag === 'BUTTON' || tag === 'SUMMARY' || tag === 'A') {
        return;
      }
      if (ev.key === 'ArrowDown' || ev.key === 'PageDown') {
        ev.preventDefault();
        stepSection(1);
      } else if (ev.key === 'ArrowUp' || ev.key === 'PageUp') {
        ev.preventDefault();
        stepSection(-1);
      }
    };

    const onTouchStart = () => {
      if (rafIdRef.current) {
        cancelAnimationFrame(rafIdRef.current);
        rafIdRef.current = 0;
        animatingRef.current = false;
      }
      touchActiveRef.current = true;
      usedTouchRef.current = true;
      touchStartScrollYRef.current = window.scrollY;
      const sections = getSections();
      touchStartIdxRef.current = sections.length ? currentIndex(sections) : 0;
      if (settleTimerRef.current) {
        window.clearTimeout(settleTimerRef.current);
        settleTimerRef.current = 0;
      }
    };

    const onTouchEndOrCancel = () => {
      touchActiveRef.current = false;
      scheduleSettle(120);
    };

    let scrollRafPending = false;
    const onScroll = () => {
      if (!scrollRafPending) {
        scrollRafPending = true;
        requestAnimationFrame(() => {
          scrollRafPending = false;
          notifyActiveSection();
        });
      }
      if (!isDesktopSnapViewport() || pausedRef.current || animatingRef.current || touchActiveRef.current) return;
      scheduleSettle(150);
    };

    window.addEventListener('wheel', onWheel, { passive: false, capture: true });
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('touchstart', onTouchStart, { passive: true });
    window.addEventListener('touchend', onTouchEndOrCancel, { passive: true });
    window.addEventListener('touchcancel', onTouchEndOrCancel, { passive: true });
    window.addEventListener('scroll', onScroll, { passive: true });
    notifyActiveSection();

    return () => {
      window.removeEventListener('wheel', onWheel, { capture: true });
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('touchstart', onTouchStart);
      window.removeEventListener('touchend', onTouchEndOrCancel);
      window.removeEventListener('touchcancel', onTouchEndOrCancel);
      window.removeEventListener('scroll', onScroll);
      if (rafIdRef.current) cancelAnimationFrame(rafIdRef.current);
      if (settleTimerRef.current) window.clearTimeout(settleTimerRef.current);
      if (releaseTimerRef.current) window.clearTimeout(releaseTimerRef.current);
      animatingRef.current = false;
    };
  }, [currentIndex, enabled, getSectionTargetY, getSections, glideToY, notifyActiveSection, stepSection]);

  return { glideToElement, stepSection };
}

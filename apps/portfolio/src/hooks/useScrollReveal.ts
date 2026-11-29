import { useEffect } from 'react';

export function useScrollReveal(options: { enabled: boolean; refreshKey: string | number }) {
  const { enabled, refreshKey } = options;

  useEffect(() => {
    if (typeof document === 'undefined' || typeof window === 'undefined') return;
    const targets = Array.from(document.querySelectorAll<HTMLElement>('[data-reveal]'));

    if (!enabled || typeof IntersectionObserver === 'undefined') {
      document.documentElement.classList.remove('reveal-ready');
      for (const el of targets) {
        el.dataset.revealed = 'true';
      }
      return;
    }

    document.documentElement.classList.add('reveal-ready');

    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) {
            (entry.target as HTMLElement).dataset.revealed = 'true';
            observer.unobserve(entry.target);
          }
        }
      },
      {
        rootMargin: '0px 0px -8% 0px',
        threshold: 0.12,
      }
    );

    for (const el of targets) {
      if (el.dataset.revealed === 'true') continue;
      if (el.getBoundingClientRect().top < window.innerHeight * 0.92) {
        el.dataset.revealed = 'true';
      } else {
        observer.observe(el);
      }
    }

    return () => observer.disconnect();
  }, [enabled, refreshKey]);
}

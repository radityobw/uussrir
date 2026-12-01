import { useEffect, useRef, useState, type ReactNode } from 'react';

function prefersReducedMotion(): boolean {
  if (typeof window === 'undefined' || !window.matchMedia) return false;
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

export function ScrollStack({
  items,
  topOffsetPx = 88,
  stackGapPx = 16,
  className = '',
}: {
  items: ReactNode[];
  topOffsetPx?: number;
  stackGapPx?: number;
  className?: string;
}) {
  const cardRefs = useRef<Array<HTMLDivElement | null>>([]);
  const [reduced, setReduced] = useState(() => prefersReducedMotion());

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    const onChange = () => setReduced(mq.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  useEffect(() => {
    const cards = cardRefs.current;
    if (reduced || typeof window === 'undefined') {
      for (const el of cards) {
        if (el) {
          el.style.transform = '';
          el.style.opacity = '';
        }
      }
      return;
    }

    let rafId = 0;
    const updateStack = () => {
      rafId = 0;
      const mobileViewport = window.innerWidth < 768;
      if (mobileViewport) {
        for (const el of cardRefs.current) {
          if (el) {
            el.style.transform = '';
            el.style.opacity = '';
          }
        }
        return;
      }

      const list = cardRefs.current;
      for (let i = 0; i < list.length; i += 1) {
        const cur = list[i];
        if (!cur) continue;
        const next = list[i + 1];
        if (!next) {
          cur.style.transform = 'scale(1)';
          cur.style.opacity = '1';
          continue;
        }
        const curTop = topOffsetPx + i * stackGapPx;
        const nextRect = next.getBoundingClientRect();
        const dist = nextRect.top - curTop;
        const overlap = Math.max(0, Math.min(1, 1 - dist / 240));
        const scale = 1 - overlap * 0.035;
        const opacity = 1 - overlap * 0.14;
        cur.style.transform = `scale(${scale.toFixed(4)})`;
        cur.style.opacity = opacity.toFixed(3);
      }
    };

    const onScrollOrResize = () => {
      if (!rafId) {
        rafId = requestAnimationFrame(updateStack);
      }
    };

    window.addEventListener('scroll', onScrollOrResize, { passive: true });
    window.addEventListener('resize', onScrollOrResize, { passive: true });
    updateStack();

    return () => {
      window.removeEventListener('scroll', onScrollOrResize);
      window.removeEventListener('resize', onScrollOrResize);
      if (rafId) cancelAnimationFrame(rafId);
    };
  }, [items.length, reduced, stackGapPx, topOffsetPx]);

  cardRefs.current = [];

  return (
    <div className={`space-y-4 ${className}`}>
      {items.map((item, idx) => (
        <div
          key={idx}
          ref={(node) => {
            cardRefs.current[idx] = node;
          }}
          className="scroll-stack-card"
          style={
            reduced
              ? undefined
              : {
                  top: `${topOffsetPx + idx * stackGapPx}px`,
                }
          }
        >
          {item}
        </div>
      ))}
    </div>
  );
}

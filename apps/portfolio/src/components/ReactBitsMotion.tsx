import {
  Fragment,
  useEffect,
  useRef,
  useState,
  type AnchorHTMLAttributes,
  type ButtonHTMLAttributes,
  type CSSProperties,
  type HTMLAttributes,
  type MouseEvent,
  type ReactNode,
} from 'react';

function prefersReducedMotion(): boolean {
  if (typeof window === 'undefined' || !window.matchMedia) return false;
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

export function BlurText({
  text,
  className = '',
  wordDelayMs = 45,
  immediate = false,
  as = 'span',
}: {
  text: string;
  className?: string;
  wordDelayMs?: number;
  immediate?: boolean;
  as?: 'span' | 'h1' | 'h2' | 'p';
}) {
  const hostRef = useRef<HTMLSpanElement>(null);
  const [visible, setVisible] = useState(() => immediate || prefersReducedMotion());

  useEffect(() => {
    if (visible) return;
    if (typeof IntersectionObserver === 'undefined') {
      setVisible(true);
      return;
    }
    const el = hostRef.current;
    if (!el) return;
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) {
            setVisible(true);
            observer.disconnect();
          }
        }
      },
      { threshold: 0.15, rootMargin: '0px 0px -6% 0px' }
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, [visible]);

  const words = text.split(/\s+/).filter(Boolean);
  const Tag = as;

  return (
    <Tag ref={hostRef as never} className={className}>
      {words.map((word, idx) => (
        <span
          key={`${word}-${idx}`}
          className={`blur-word${visible ? ' is-visible' : ''}`}
          style={{ '--blur-delay': `${idx * wordDelayMs}ms` } as CSSProperties}
        >
          {word}
          {idx < words.length - 1 ? ' ' : ''}
        </span>
      ))}
    </Tag>
  );
}

export function SplitText({
  text,
  as = 'h2',
  splitType = 'chars',
  delayMs = 24,
  maxStaggerMs = 460,
  immediate = false,
  className = '',
  id,
}: {
  text: string;
  as?: 'h1' | 'h2' | 'h3' | 'span' | 'p';
  splitType?: 'chars' | 'words';
  delayMs?: number;
  maxStaggerMs?: number;
  immediate?: boolean;
  className?: string;
  id?: string;
}) {
  const hostRef = useRef<HTMLElement>(null);
  const [visible, setVisible] = useState(() => prefersReducedMotion());

  useEffect(() => {
    if (prefersReducedMotion()) {
      setVisible(true);
      return;
    }

    if (immediate) {
      setVisible(false);
      const rafId = requestAnimationFrame(() => {
        setVisible(true);
      });
      return () => cancelAnimationFrame(rafId);
    }

    if (typeof IntersectionObserver === 'undefined') {
      setVisible(true);
      return;
    }

    const el = hostRef.current;
    if (!el) return;
    if (el.getBoundingClientRect().top < window.innerHeight * 0.94) {
      const rafId = requestAnimationFrame(() => {
        setVisible(true);
      });
      return () => cancelAnimationFrame(rafId);
    }

    setVisible(false);
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) {
            setVisible(true);
            observer.disconnect();
          }
        }
      },
      { threshold: 0.12, rootMargin: '0px 0px -6% 0px' }
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, [immediate, text]);

  const words = text.split(/\s+/).filter(Boolean);
  const totalUnits =
    splitType === 'words'
      ? words.length
      : words.reduce((sum, word) => sum + Array.from(word).length, 0);
  const stepMs = totalUnits > 1 ? Math.min(delayMs, Math.floor(maxStaggerMs / totalUnits)) : 0;

  let runningIdx = 0;
  const Tag = as;

  return (
    <Tag ref={hostRef as never} id={id} className={className}>
      {words.map((word, wIdx) => {
        if (splitType === 'words') {
          const delay = runningIdx * stepMs;
          runningIdx += 1;
          return (
            <Fragment key={`${wIdx}-${word}`}>
              <span className="split-word-group">
                <span className="split-mask">
                  <span
                    className={`split-unit${visible ? ' is-visible' : ''}`}
                    style={{ '--split-delay': `${delay}ms` } as CSSProperties}
                  >
                    {word}
                  </span>
                </span>
              </span>
              {wIdx < words.length - 1 ? ' ' : ''}
            </Fragment>
          );
        }

        const chars = Array.from(word);
        return (
          <Fragment key={`${wIdx}-${word}`}>
            <span className="split-word-group">
              {chars.map((ch, cIdx) => {
                const delay = runningIdx * stepMs;
                runningIdx += 1;
                return (
                  <span key={`${wIdx}-${cIdx}`} className="split-mask">
                    <span
                      className={`split-unit${visible ? ' is-visible' : ''}`}
                      style={{ '--split-delay': `${delay}ms` } as CSSProperties}
                    >
                      {ch}
                    </span>
                  </span>
                );
              })}
            </span>
            {wIdx < words.length - 1 ? ' ' : ''}
          </Fragment>
        );
      })}
    </Tag>
  );
}

export function FadeContent({
  children,
  text,
  as = 'div',
  blur = true,
  durationMs = 620,
  delayMs = 0,
  initialOpacity = 0,
  immediate = false,
  className = '',
  id,
}: {
  children?: ReactNode;
  text?: string;
  as?: 'div' | 'h1' | 'h2' | 'h3' | 'span' | 'p';
  blur?: boolean;
  durationMs?: number;
  delayMs?: number;
  initialOpacity?: number;
  immediate?: boolean;
  className?: string;
  id?: string;
}) {
  const hostRef = useRef<HTMLElement>(null);
  const [visible, setVisible] = useState(() => prefersReducedMotion());

  useEffect(() => {
    if (prefersReducedMotion()) {
      setVisible(true);
      return;
    }

    if (immediate) {
      setVisible(false);
      const rafId = requestAnimationFrame(() => {
        setVisible(true);
      });
      return () => cancelAnimationFrame(rafId);
    }

    if (typeof IntersectionObserver === 'undefined') {
      setVisible(true);
      return;
    }

    const el = hostRef.current;
    if (!el) return;
    if (el.getBoundingClientRect().top < window.innerHeight * 0.94) {
      const rafId = requestAnimationFrame(() => {
        setVisible(true);
      });
      return () => cancelAnimationFrame(rafId);
    }

    setVisible(false);
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) {
            setVisible(true);
            observer.disconnect();
          }
        }
      },
      { threshold: 0.12, rootMargin: '0px 0px -4% 0px' }
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, [immediate, text]);

  const Tag = as;

  return (
    <Tag
      ref={hostRef as never}
      id={id}
      className={`fade-content${visible ? ' is-visible' : ''} ${className}`}
      style={
        {
          '--fade-duration': `${durationMs}ms`,
          '--fade-delay': `${delayMs}ms`,
          '--fade-initial-opacity': String(initialOpacity),
          '--fade-blur': blur ? '7px' : '0px',
        } as CSSProperties
      }
    >
      {children ?? text}
    </Tag>
  );
}

export function CountUp({
  from = 0,
  to,
  durationMs = 1100,
  suffix = '',
  prefix = '',
  className = '',
}: {
  from?: number;
  to: number;
  durationMs?: number;
  suffix?: string;
  prefix?: string;
  className?: string;
}) {
  const spanRef = useRef<HTMLSpanElement>(null);
  const [value, setValue] = useState(() => (prefersReducedMotion() ? to : from));
  const startedRef = useRef(false);

  useEffect(() => {
    if (prefersReducedMotion()) {
      setValue(to);
      return;
    }

    const startAnimation = () => {
      if (startedRef.current) return;
      startedRef.current = true;
      const startTime = performance.now();
      let rafId = 0;
      const tick = (now: number) => {
        const progress = Math.min(1, (now - startTime) / durationMs);
        const eased = progress === 1 ? 1 : 1 - Math.pow(2, -10 * progress);
        setValue(Math.round(from + (to - from) * eased));
        if (progress < 1) {
          rafId = requestAnimationFrame(tick);
        }
      };
      rafId = requestAnimationFrame(tick);
      return () => cancelAnimationFrame(rafId);
    };

    const el = spanRef.current;
    if (!el || typeof IntersectionObserver === 'undefined') {
      return startAnimation();
    }

    let cleanupAnim: (() => void) | undefined;
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) {
            cleanupAnim = startAnimation();
            observer.disconnect();
          }
        }
      },
      { threshold: 0.2 }
    );
    observer.observe(el);

    return () => {
      observer.disconnect();
      cleanupAnim?.();
    };
  }, [durationMs, from, to]);

  return (
    <span ref={spanRef} className={className}>
      {prefix}
      {value}
      {suffix}
    </span>
  );
}

type SpotlightCardBaseProps = {
  children: ReactNode;
  className?: string;
};

export function SpotlightCard({
  as = 'div',
  children,
  className = '',
  onMouseMove,
  ...rest
}:
  | ({ as?: 'div' } & SpotlightCardBaseProps & HTMLAttributes<HTMLDivElement>)
  | ({ as: 'button' } & SpotlightCardBaseProps & ButtonHTMLAttributes<HTMLButtonElement>)
  | ({ as: 'a' } & SpotlightCardBaseProps & AnchorHTMLAttributes<HTMLAnchorElement>)) {
  const handleMouseMove = (event: MouseEvent<HTMLElement>) => {
    const el = event.currentTarget;
    const rect = el.getBoundingClientRect();
    const x = event.clientX - rect.left;
    const y = event.clientY - rect.top;
    el.style.setProperty('--spot-x', `${x}px`);
    el.style.setProperty('--spot-y', `${y}px`);
    (onMouseMove as ((e: MouseEvent<HTMLElement>) => void) | undefined)?.(event);
  };

  if (as === 'button') {
    const { type = 'button', ...btnRest } = rest as ButtonHTMLAttributes<HTMLButtonElement>;
    return (
      <button
        type={type}
        onMouseMove={handleMouseMove}
        className={`spotlight-card ${className}`}
        {...btnRest}
      >
        {children}
      </button>
    );
  }

  if (as === 'a') {
    return (
      <a
        onMouseMove={handleMouseMove}
        className={`spotlight-card ${className}`}
        {...(rest as AnchorHTMLAttributes<HTMLAnchorElement>)}
      >
        {children}
      </a>
    );
  }

  return (
    <div
      onMouseMove={handleMouseMove}
      className={`spotlight-card ${className}`}
      {...(rest as HTMLAttributes<HTMLDivElement>)}
    >
      {children}
    </div>
  );
}

export function Magnet({
  children,
  maxOffsetPx = 5,
  className = '',
}: {
  children: ReactNode;
  maxOffsetPx?: number;
  className?: string;
}) {
  const [offset, setOffset] = useState({ x: 0, y: 0 });
  const [active, setActive] = useState(false);

  const handleMouseMove = (event: MouseEvent<HTMLSpanElement>) => {
    if (prefersReducedMotion()) return;
    if (typeof window !== 'undefined' && window.matchMedia('(pointer: coarse)').matches) return;
    const rect = event.currentTarget.getBoundingClientRect();
    const relX = (event.clientX - (rect.left + rect.width / 2)) / Math.max(rect.width / 2, 1);
    const relY = (event.clientY - (rect.top + rect.height / 2)) / Math.max(rect.height / 2, 1);
    setActive(true);
    setOffset({
      x: Math.max(-maxOffsetPx, Math.min(maxOffsetPx, relX * maxOffsetPx)),
      y: Math.max(-maxOffsetPx, Math.min(maxOffsetPx, relY * maxOffsetPx)),
    });
  };

  const handleMouseLeave = () => {
    setActive(false);
    setOffset({ x: 0, y: 0 });
  };

  return (
    <span
      onMouseMove={handleMouseMove}
      onMouseLeave={handleMouseLeave}
      className={`inline-block ${className}`}
      style={{
        transform: `translate3d(${offset.x.toFixed(2)}px, ${offset.y.toFixed(2)}px, 0)`,
        transition: active
          ? 'transform 140ms cubic-bezier(0.22, 1, 0.36, 1)'
          : 'transform 380ms cubic-bezier(0.22, 1, 0.36, 1)',
      }}
    >
      {children}
    </span>
  );
}

export function AnimatedContent({
  children,
  delayMs = 0,
  direction = 'up',
  className = '',
}: {
  children: ReactNode;
  delayMs?: number;
  direction?: 'up' | 'fade';
  className?: string;
}) {
  return (
    <div
      data-reveal={direction}
      style={{ '--reveal-delay': `${delayMs}ms` } as CSSProperties}
      className={className}
    >
      {children}
    </div>
  );
}

export function RotatingText({
  texts,
  intervalMs = 2800,
  className = '',
}: {
  texts: string[];
  intervalMs?: number;
  className?: string;
}) {
  const [activeIdx, setActiveIdx] = useState(0);

  useEffect(() => {
    if (prefersReducedMotion() || texts.length <= 1) {
      setActiveIdx(0);
      return;
    }
    const timer = window.setInterval(() => {
      setActiveIdx((prev) => (prev + 1) % texts.length);
    }, intervalMs);
    return () => window.clearInterval(timer);
  }, [intervalMs, texts.length]);

  const current = texts[activeIdx] ?? texts[0] ?? '';

  return (
    <span className={`rotating-text-wrap ${className}`}>
      <span key={`${activeIdx}-${current}`} className="rotating-text-item">
        {current}
      </span>
    </span>
  );
}

export function ShinyText({
  text,
  speedSec = 4.2,
  className = '',
}: {
  text: string;
  speedSec?: number;
  className?: string;
}) {
  return (
    <span
      className={`shiny-text ${className}`}
      style={{ '--shiny-duration': `${speedSec}s` } as CSSProperties}
    >
      {text}
    </span>
  );
}

export function VariableProximity({
  text,
  fromWeight = 420,
  toWeight = 760,
  radius = 110,
  as = 'p',
  className = '',
}: {
  text: string;
  fromWeight?: number;
  toWeight?: number;
  radius?: number;
  as?: 'p' | 'span' | 'div';
  className?: string;
}) {
  const hostRef = useRef<HTMLElement>(null);
  const charRefs = useRef<Array<HTMLSpanElement | null>>([]);
  const rafRef = useRef(0);

  useEffect(() => {
    const host = hostRef.current;
    if (!host || prefersReducedMotion()) return;
    if (typeof window !== 'undefined' && window.matchMedia('(pointer: coarse)').matches) return;

    const resetWeights = () => {
      for (const el of charRefs.current) {
        if (el) {
          el.style.fontVariationSettings = `'wght' ${fromWeight}`;
          el.style.color = '';
        }
      }
    };

    const handlePointerMove = (ev: PointerEvent) => {
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
      const clientX = ev.clientX;
      const clientY = ev.clientY;
      rafRef.current = requestAnimationFrame(() => {
        for (const el of charRefs.current) {
          if (!el) continue;
          const rect = el.getBoundingClientRect();
          const cx = rect.left + rect.width * 0.5;
          const cy = rect.top + rect.height * 0.5;
          const dist = Math.hypot(clientX - cx, clientY - cy);
          if (dist >= radius) {
            el.style.fontVariationSettings = `'wght' ${fromWeight}`;
            el.style.color = '';
          } else {
            const factor = Math.pow(Math.max(0, 1 - dist / radius), 2);
            const nextWeight = Math.round(fromWeight + (toWeight - fromWeight) * factor);
            el.style.fontVariationSettings = `'wght' ${nextWeight}`;
            el.style.color = factor > 0.45 ? '#0D3B66' : '';
          }
        }
      });
    };

    const handlePointerLeave = () => {
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
      resetWeights();
    };

    host.addEventListener('pointermove', handlePointerMove, { passive: true });
    host.addEventListener('pointerleave', handlePointerLeave);
    return () => {
      host.removeEventListener('pointermove', handlePointerMove);
      host.removeEventListener('pointerleave', handlePointerLeave);
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
    };
  }, [fromWeight, radius, text, toWeight]);

  const words = text.split(/\s+/).filter(Boolean);
  let charCounter = 0;
  charRefs.current = [];
  const Tag = as;

  return (
    <Tag ref={hostRef as never} className={className}>
      {words.map((word, wIdx) => {
        const chars = Array.from(word);
        return (
          <Fragment key={`${wIdx}-${word}`}>
            <span className="split-word-group">
              {chars.map((ch, cIdx) => {
                const idx = charCounter;
                charCounter += 1;
                return (
                  <span
                    key={`${wIdx}-${cIdx}`}
                    ref={(node) => {
                      charRefs.current[idx] = node;
                    }}
                    style={{ fontVariationSettings: `'wght' ${fromWeight}` }}
                  >
                    {ch}
                  </span>
                );
              })}
            </span>
            {wIdx < words.length - 1 ? ' ' : ''}
          </Fragment>
        );
      })}
    </Tag>
  );
}

export function ScrollReveal({
  text,
  as = 'p',
  className = '',
}: {
  text: string;
  as?: 'p' | 'div' | 'span';
  className?: string;
}) {
  const hostRef = useRef<HTMLElement>(null);
  const wordRefs = useRef<Array<HTMLSpanElement | null>>([]);
  const [reduced, setReduced] = useState(() => prefersReducedMotion());

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    const onMq = () => setReduced(mq.matches);
    mq.addEventListener('change', onMq);
    return () => mq.removeEventListener('change', onMq);
  }, []);

  useEffect(() => {
    const host = hostRef.current;
    if (!host || reduced || typeof window === 'undefined') {
      for (const el of wordRefs.current) {
        if (el) {
          el.style.opacity = '1';
          el.style.filter = 'none';
          el.style.transform = 'none';
        }
      }
      return;
    }

    let rafId = 0;
    const updateWords = () => {
      rafId = 0;
      const vh = window.innerHeight || 800;
      const rect = host.getBoundingClientRect();
      const startY = vh * 0.94;
      const endY = vh * 0.42;
      const rawProgress = (startY - rect.top) / Math.max(startY - endY, 1);
      const baseProgress = Math.max(0, Math.min(1, rawProgress));
      const list = wordRefs.current;
      const total = Math.max(list.length, 1);

      for (let i = 0; i < list.length; i += 1) {
        const el = list[i];
        if (!el) continue;
        const wordStart = (i / total) * 0.48;
        const local = Math.max(0, Math.min(1, (baseProgress - wordStart) / 0.52));
        el.style.opacity = (0.3 + local * 0.7).toFixed(3);
        el.style.filter = local > 0.96 ? 'none' : `blur(${((1 - local) * 1.6).toFixed(2)}px)`;
        el.style.transform = `translate3d(0, ${((1 - local) * 5).toFixed(2)}px, 0)`;
      }
    };

    const onScrollOrResize = () => {
      if (!rafId) {
        rafId = requestAnimationFrame(updateWords);
      }
    };

    window.addEventListener('scroll', onScrollOrResize, { passive: true });
    window.addEventListener('resize', onScrollOrResize, { passive: true });
    updateWords();

    return () => {
      window.removeEventListener('scroll', onScrollOrResize);
      window.removeEventListener('resize', onScrollOrResize);
      if (rafId) cancelAnimationFrame(rafId);
    };
  }, [reduced, text]);

  const words = text.split(/\s+/).filter(Boolean);
  wordRefs.current = [];
  const Tag = as;

  return (
    <Tag ref={hostRef as never} className={className}>
      {words.map((word, idx) => (
        <span key={`${idx}-${word}`}>
          <span
            ref={(node) => {
              wordRefs.current[idx] = node;
            }}
            className="scroll-reveal-word"
          >
            {word}
          </span>
          {idx < words.length - 1 ? ' ' : ''}
        </span>
      ))}
    </Tag>
  );
}

export function BorderGlow({
  children,
  className = '',
  radiusClass = '',
}: {
  children: ReactNode;
  className?: string;
  radiusClass?: string;
}) {
  const handleMouseMove = (event: MouseEvent<HTMLDivElement>) => {
    const el = event.currentTarget;
    const rect = el.getBoundingClientRect();
    el.style.setProperty('--glow-x', `${event.clientX - rect.left}px`);
    el.style.setProperty('--glow-y', `${event.clientY - rect.top}px`);
  };

  return (
    <div onMouseMove={handleMouseMove} className={`border-glow-shell ${radiusClass} ${className}`}>
      <span aria-hidden="true" className={`border-glow-ring ${radiusClass}`} />
      {children}
    </div>
  );
}

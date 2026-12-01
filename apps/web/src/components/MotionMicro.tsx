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

export function CountUpMetric({
  value,
  durationMs = 560,
  className = '',
}: {
  value: number;
  durationMs?: number;
  className?: string;
}) {
  const [display, setDisplay] = useState(value);

  useEffect(() => {
    if (prefersReducedMotion()) {
      setDisplay(value);
      return;
    }

    const startVal = 0;
    const startTime = performance.now();
    let rafId = 0;

    const tick = (now: number) => {
      const progress = Math.min(1, (now - startTime) / durationMs);
      const eased = 1 - Math.pow(1 - progress, 3);
      setDisplay(Math.round(startVal + (value - startVal) * eased));
      if (progress < 1) {
        rafId = requestAnimationFrame(tick);
      }
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [durationMs, value]);

  return <span className={`font-mono-code ${className}`}>{display}</span>;
}

export function SplitText({
  text,
  as = 'h1',
  splitType = 'chars',
  delayMs = 18,
  maxStaggerMs = 340,
  className = '',
}: {
  text: string;
  as?: 'h1' | 'h2' | 'h3' | 'span' | 'p';
  splitType?: 'chars' | 'words';
  delayMs?: number;
  maxStaggerMs?: number;
  className?: string;
}) {
  const [visible, setVisible] = useState(() => prefersReducedMotion());

  useEffect(() => {
    if (prefersReducedMotion()) {
      setVisible(true);
      return;
    }
    setVisible(false);
    const rafId = requestAnimationFrame(() => {
      setVisible(true);
    });
    return () => cancelAnimationFrame(rafId);
  }, [text]);

  const words = text.split(/\s+/).filter(Boolean);
  const totalUnits =
    splitType === 'words'
      ? words.length
      : words.reduce((sum, word) => sum + Array.from(word).length, 0);
  const stepMs = totalUnits > 1 ? Math.min(delayMs, Math.floor(maxStaggerMs / totalUnits)) : 0;

  let runningIdx = 0;
  const Tag = as;

  return (
    <Tag className={className}>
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
  blur = false,
  durationMs = 520,
  delayMs = 0,
  initialOpacity = 0,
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
  className?: string;
  id?: string;
}) {
  const [visible, setVisible] = useState(() => prefersReducedMotion());

  useEffect(() => {
    if (prefersReducedMotion()) {
      setVisible(true);
      return;
    }
    setVisible(false);
    const rafId = requestAnimationFrame(() => {
      setVisible(true);
    });
    return () => cancelAnimationFrame(rafId);
  }, [text]);

  const Tag = as;

  return (
    <Tag
      id={id}
      className={`fade-content${visible ? ' is-visible' : ''} ${className}`}
      style={
        {
          '--fade-duration': `${durationMs}ms`,
          '--fade-delay': `${delayMs}ms`,
          '--fade-initial-opacity': String(initialOpacity),
          '--fade-blur': blur ? '6px' : '0px',
        } as CSSProperties
      }
    >
      {children ?? text}
    </Tag>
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
  speedSec = 4.4,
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

type WebSpotlightProps = {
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
  | ({ as?: 'div' } & WebSpotlightProps & HTMLAttributes<HTMLDivElement>)
  | ({ as: 'button' } & WebSpotlightProps & ButtonHTMLAttributes<HTMLButtonElement>)
  | ({ as: 'a' } & WebSpotlightProps & AnchorHTMLAttributes<HTMLAnchorElement>)) {
  const handleMouseMove = (event: MouseEvent<HTMLElement>) => {
    const el = event.currentTarget;
    const rect = el.getBoundingClientRect();
    el.style.setProperty('--spot-x', `${event.clientX - rect.left}px`);
    el.style.setProperty('--spot-y', `${event.clientY - rect.top}px`);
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

export function BorderGlow({
  children,
  className = '',
  radiusClass = 'rounded-2xl',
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

export function TabTransition({
  activeKey,
  children,
  className = '',
}: {
  activeKey: string;
  children: ReactNode;
  className?: string;
}) {
  const [displayedKey, setDisplayedKey] = useState(activeKey);
  const [phase, setPhase] = useState<'enter' | 'exiting'>('enter');
  const latestChildrenRef = useRef<ReactNode>(children);
  const snapshotRef = useRef<ReactNode>(children);

  latestChildrenRef.current = children;
  if (activeKey === displayedKey && phase === 'enter') {
    snapshotRef.current = children;
  }

  useEffect(() => {
    if (activeKey === displayedKey) return;
    if (prefersReducedMotion()) {
      snapshotRef.current = latestChildrenRef.current;
      setDisplayedKey(activeKey);
      setPhase('enter');
      return;
    }
    setPhase('exiting');
    const timer = window.setTimeout(() => {
      snapshotRef.current = latestChildrenRef.current;
      setDisplayedKey(activeKey);
      setPhase('enter');
    }, 110);
    return () => window.clearTimeout(timer);
  }, [activeKey, displayedKey]);

  const content = phase === 'exiting' ? snapshotRef.current : children;

  return (
    <div className={`tab-transition-stage ${className}`}>
      <div
        key={displayedKey}
        className={phase === 'exiting' ? 'tab-pane-exiting min-w-0' : 'tab-pane-enter min-w-0'}
      >
        {content}
      </div>
    </div>
  );
}

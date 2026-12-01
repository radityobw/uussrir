import { Suspense, lazy, useEffect, useRef, useState, type CSSProperties } from 'react';
import Lenis from 'lenis';
import {
  ArrowDown,
  ArrowUpRight,
  ChevronDown,
  Globe,
  Lock,
  ShieldCheck,
  X,
} from 'lucide-react';
import { PORTFOLIO_COPY, type Locale } from './data/content';
import { useScrollReveal } from './hooks/useScrollReveal';
import { useSmoothSectionSnap } from './hooks/useSmoothSectionSnap';
import {
  BorderGlow,
  CountUp,
  FadeContent,
  Magnet,
  RotatingText,
  ScrollReveal,
  ShinyText,
  SpotlightCard,
  VariableProximity,
} from './components/ReactBitsMotion';
import { CardNav, type CardNavGroup } from './components/CardNav';
import { ScrollStack } from './components/ScrollStack';

const Logo3DStage = lazy(() => import('./components/Logo3DStage'));

function getWorkspaceUrl(path: string): string {
  const envBase = (import.meta as unknown as { env?: Record<string, string | undefined> }).env?.VITE_APP_BASE_URL;
  if (envBase) return `${envBase.replace(/\/$/, '')}${path}`;
  if (typeof window !== 'undefined') {
    const { hostname, protocol } = window.location;
    if (hostname === 'localhost' || hostname === '127.0.0.1') {
      return `${protocol}//${hostname}:5174${path}`;
    }
    if (hostname === 'stg.uussrir.my.id') {
      return `https://stg-app.uussrir.my.id${path}`;
    }
  }
  return `https://app.uussrir.my.id${path}`;
}

function getApiBaseUrl(): string {
  const envBase = (import.meta as unknown as { env?: Record<string, string | undefined> }).env?.VITE_API_BASE_URL;
  if (envBase) return envBase.replace(/\/$/, '');
  if (typeof window !== 'undefined') {
    const { hostname, protocol } = window.location;
    if (hostname === 'localhost' || hostname === '127.0.0.1') {
      return `${protocol}//${hostname}:8080`;
    }
    if (hostname === 'stg.uussrir.my.id') {
      return 'https://stg-app.uussrir.my.id';
    }
  }
  return 'https://app.uussrir.my.id';
}

interface LivePublicMaterialRecord {
  id: string;
  title: string;
  subject: string;
  description: string;
  contentText: string;
  updatedAt: string;
}

interface PublicMaterialItem {
  id: string;
  grade: string;
  topic: string;
  format: string;
  summary: string;
  contentText: string;
  accessLabel: string;
  isLive?: boolean;
}

const WORKSPACE_CARD_ROUTES = [
  '/teacher/assessments',
  '/teacher/rpm',
  '/teacher/dashboard?ai=1',
  '/teacher/students',
] as const;

function getRedirectTargetPath(): string | null {
  if (typeof window === 'undefined') return null;
  const { pathname, search } = window.location;
  if (pathname === '/join' || pathname === '/login' || pathname.startsWith('/s/')) {
    return `${pathname}${search}`;
  }
  return null;
}

export default function App() {
  const redirectPath = getRedirectTargetPath();
  const [locale, setLocale] = useState<Locale>('id');
  const [activeChapter, setActiveChapter] = useState(0);
  const [activeSectionId, setActiveSectionId] = useState('chapter-1');
  const [inStory, setInStory] = useState(true);
  const [privacyOpen, setPrivacyOpen] = useState(false);
  const [cardNavOpen, setCardNavOpen] = useState(false);
  const [livePublicMaterials, setLivePublicMaterials] = useState<LivePublicMaterialRecord[]>([]);
  const [activePublicMaterial, setActivePublicMaterial] = useState<PublicMaterialItem | null>(null);
  const [privacyPage, setPrivacyPage] = useState(() =>
    typeof window !== 'undefined' && window.location.pathname === '/privacy'
  );
  const [reducedMotion, setReducedMotion] = useState(() =>
    typeof window !== 'undefined' ? window.matchMedia('(prefers-reduced-motion: reduce)').matches : false
  );

  const storyContainerRef = useRef<HTMLDivElement>(null);
  const scrollProgressRef = useRef(0);
  const scrollVelocityRef = useRef(0);
  const progressBarRef = useRef<HTMLDivElement>(null);
  const lenisRef = useRef<Lenis | null>(null);
  const activeChapterRef = useRef(0);
  const inStoryRef = useRef(true);

  useEffect(() => {
    const onPop = () => {
      setPrivacyPage(window.location.pathname === '/privacy');
    };
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);

  useEffect(() => {
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    const onChange = () => setReducedMotion(mq.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  useEffect(() => {
    if (redirectPath || typeof window === 'undefined') return;
    let cancelled = false;
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), 3500);

    fetch(`${getApiBaseUrl()}/api/v1/public/materials`, { signal: controller.signal })
      .then(async (res) => {
        if (!res.ok) return;
        const data = (await res.json()) as { items?: LivePublicMaterialRecord[] };
        if (!cancelled && Array.isArray(data.items) && data.items.length > 0) {
          setLivePublicMaterials(data.items);
        }
      })
      .catch((err) => {
        // Fallback cleanly to curated offline samples when backend is unreachable
        void err;
      })
      .finally(() => {
        window.clearTimeout(timer);
      });

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [redirectPath]);

  useEffect(() => {
    if (!activePublicMaterial && !privacyOpen) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setActivePublicMaterial(null);
        setPrivacyOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [activePublicMaterial, privacyOpen]);

  useEffect(() => {
    if (redirectPath && typeof window !== 'undefined') {
      window.location.replace(getWorkspaceUrl(redirectPath));
    }
  }, [redirectPath]);

  useEffect(() => {
    if (redirectPath || privacyPage || typeof window === 'undefined') return;

    const computeProgress = () => {
      const container = storyContainerRef.current;
      if (!container) return;
      const rect = container.getBoundingClientRect();
      const totalScrollable = Math.max(container.offsetHeight - window.innerHeight, 1);
      const scrolled = Math.min(Math.max(-rect.top, 0), totalScrollable);
      const p = scrolled / totalScrollable;
      scrollProgressRef.current = p;

      if (progressBarRef.current) {
        progressBarRef.current.style.transform = `scaleX(${p})`;
      }

      const nextInStory = rect.bottom > window.innerHeight * 0.35;
      if (inStoryRef.current !== nextInStory) {
        inStoryRef.current = nextInStory;
        setInStory(nextInStory);
      }

      const chapterIdx =
        p < 0.2 ? 0 : p < 0.42 ? 1 : p < 0.65 ? 2 : p < 0.84 ? 3 : 4;
      if (activeChapterRef.current !== chapterIdx) {
        activeChapterRef.current = chapterIdx;
        setActiveChapter(chapterIdx);
      }
    };

    if (reducedMotion) {
      scrollVelocityRef.current = 0;
      window.addEventListener('scroll', computeProgress, { passive: true });
      window.addEventListener('resize', computeProgress, { passive: true });
      computeProgress();
      return () => {
        window.removeEventListener('scroll', computeProgress);
        window.removeEventListener('resize', computeProgress);
      };
    }

    const lenis = new Lenis({
      lerp: 0.08,
      smoothWheel: true,
      wheelMultiplier: 0.92,
      touchMultiplier: 1.4,
    });
    lenisRef.current = lenis;

    lenis.on('scroll', (e) => {
      scrollVelocityRef.current = e.velocity;
      computeProgress();
    });

    let rafId = 0;
    const raf = (time: number) => {
      if (!document.hidden) {
        lenis.raf(time);
      }
      rafId = requestAnimationFrame(raf);
    };
    const onVisibilityChange = () => {
      if (!document.hidden) {
        computeProgress();
      }
    };

    window.addEventListener('resize', computeProgress, { passive: true });
    document.addEventListener('visibilitychange', onVisibilityChange);
    rafId = requestAnimationFrame(raf);
    computeProgress();

    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener('resize', computeProgress);
      document.removeEventListener('visibilitychange', onVisibilityChange);
      lenis.destroy();
      lenisRef.current = null;
    };
  }, [reducedMotion, redirectPath, privacyPage]);

  useEffect(() => {
    const lenis = lenisRef.current;
    if (!lenis) return;
    if (privacyOpen || activePublicMaterial || cardNavOpen) {
      lenis.stop();
    } else {
      lenis.start();
    }
  }, [privacyOpen, activePublicMaterial, cardNavOpen]);

  useScrollReveal({
    enabled: !reducedMotion && !redirectPath && !privacyPage,
    refreshKey: `${locale}-${livePublicMaterials.length}-${privacyPage ? 1 : 0}`,
  });

  const { glideToElement } = useSmoothSectionSnap({
    lenisRef,
    enabled: !reducedMotion && !redirectPath && !privacyPage,
    paused: privacyOpen || Boolean(activePublicMaterial) || cardNavOpen,
    onActiveSectionChange: (sectionId) => {
      setActiveSectionId(sectionId);
    },
  });

  const openPrivacyRoute = () => {
    if (typeof window !== 'undefined') {
      window.history.pushState({}, '', '/privacy');
      window.scrollTo({ top: 0 });
    }
    setPrivacyPage(true);
  };

  const closePrivacyRoute = () => {
    if (typeof window !== 'undefined') {
      window.history.pushState({}, '', '/');
      window.scrollTo({ top: 0 });
    }
    setPrivacyPage(false);
    setPrivacyOpen(false);
  };

  const t = PORTFOLIO_COPY[locale];
  const displayedMaterials: PublicMaterialItem[] =
    livePublicMaterials.length > 0
      ? livePublicMaterials.map((item) => ({
          id: item.id,
          grade: item.subject || 'Bahasa Inggris',
          topic: item.title,
          format: locale === 'id' ? 'Materi Terbuka' : 'Open Material',
          summary: item.description,
          contentText: item.contentText,
          accessLabel: locale === 'id' ? 'Baca Materi' : 'Read Material',
          isLive: true,
        }))
      : t.materialsSection.items.map((item) => ({
          ...item,
          contentText: '',
          isLive: false,
        }));

  if (redirectPath) {
    const targetUrl = getWorkspaceUrl(redirectPath);
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#FAF8F5] px-4 py-10 text-[#1A2433]">
        <div className="w-full max-w-md border border-[#E2D9C8] bg-[#FFFFFF] p-7 text-center">
          <img src="/assets/uussrir-logo-blender.svg" alt="Logo" className="mx-auto h-11 w-11 object-contain" />
          <FadeContent
            as="h1"
            immediate
            text="Mengalihkan ke Ruang Belajar Ibu Uus..."
            className="mt-3 block font-display text-xl font-bold text-[#0D3B66]"
          />
          <p className="mt-2 text-xs leading-relaxed text-[#4B586B]">
            Anda sedang diarahkan menuju halaman tujuan di aplikasi ruang belajar SMP Negeri 4 Kota Serang.
          </p>
          <div className="mt-5 flex flex-col gap-2">
            <a
              href={targetUrl}
              className="inline-flex w-full items-center justify-center gap-1.5 rounded-md bg-[#0D3B66] px-4 py-2.5 text-xs font-semibold text-white hover:bg-[#092B4C]"
            >
              <span>Lanjutkan Sekarang</span>
              <ArrowUpRight className="h-3.5 w-3.5" />
            </a>
            <button
              type="button"
              onClick={closePrivacyRoute}
              className="cursor-pointer rounded-md border border-[#E2D9C8] px-4 py-2 text-xs font-semibold text-[#4B586B] hover:bg-[#F2EDE4]"
            >
              Kembali ke Portofolio
            </button>
          </div>
        </div>
      </div>
    );
  }

  if (privacyPage) {
    return (
      <div className="min-h-screen bg-[#FAF8F5] px-4 py-10 text-[#1A2433] sm:px-6">
        <div className="mx-auto max-w-3xl border border-[#E2D9C8] bg-[#FFFFFF] p-7 sm:p-10">
          <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[#E2D9C8] pb-5">
            <div className="flex items-center gap-3">
              <ShieldCheck className="h-6 w-6 shrink-0 text-[#5F8F72]" />
              <div>
                <FadeContent
                  as="h1"
                  immediate
                  text={t.privacyModal.title}
                  className="block font-display text-2xl font-bold text-[#0D3B66]"
                />
                <p className="text-xs font-semibold text-[#3B664C]">{t.privacyModal.subtitle}</p>
              </div>
            </div>
            <button
              type="button"
              onClick={closePrivacyRoute}
              className="cursor-pointer rounded-md bg-[#0D3B66] px-4 py-2 text-xs font-semibold text-white hover:bg-[#092B4C]"
            >
              {locale === 'id' ? 'Kembali ke Halaman Utama' : 'Back to Home'}
            </button>
          </div>

          <div className="mt-6 divide-y divide-[#E2D9C8] border-y border-[#E2D9C8]">
            {t.privacyModal.points.map((pt) => (
              <div key={pt.label} className="py-4">
                <div className="text-xs font-bold text-[#0D3B66]">{pt.label}</div>
                <p className="mt-1 text-sm leading-relaxed text-[#4B586B]">{pt.text}</p>
              </div>
            ))}
          </div>

          <div className="mt-7 flex flex-wrap items-center justify-between gap-3 text-xs text-[#4B586B]">
            <span>SMP Negeri 4 Kota Serang | uussrir.my.id/privacy</span>
            <button
              type="button"
              onClick={() => setLocale((prev) => (prev === 'id' ? 'en' : 'id'))}
              className="cursor-pointer rounded-md border border-[#E2D9C8] bg-[#FAF8F5] px-3 py-1.5 font-semibold text-[#0D3B66]"
            >
              {locale.toUpperCase()}
            </button>
          </div>
        </div>
      </div>
    );
  }

  const scrollToElement = (id: string) => {
    setCardNavOpen(false);
    glideToElement(id, 760);
  };

  const cardNavGroups: CardNavGroup[] = [
    {
      title: locale === 'id' ? 'Profil & Cerita' : 'Profile & Practice',
      subtitle: locale === 'id' ? 'Perjalanan mengajar sejak 2000 di SMPN 4 Kota Serang.' : 'Teaching experience since 2000 at SMPN 4 Kota Serang.',
      tone: 'cream',
      links: [
        { label: t.nav.philosophy, sectionId: 'chapter-2' },
        { label: t.nav.profile, sectionId: 'educator-profile' },
      ],
    },
    {
      title: locale === 'id' ? 'Sumber Belajar' : 'Study Resources',
      subtitle: locale === 'id' ? 'Bahan ajar terbuka dan struktur kerja guru.' : 'Open study handouts and teaching structure.',
      tone: 'sage',
      links: [
        { label: t.nav.materials, sectionId: 'open-materials' },
        { label: t.nav.workspace, sectionId: 'workspace-overview' },
      ],
    },
    {
      title: locale === 'id' ? 'Akses Portal' : 'Portal Access',
      subtitle: locale === 'id' ? 'Masuk ke Ruang Guru, Portal Siswa, atau Kuis Live.' : 'Sign in to Teacher Workspace, Student Portal, or Live Quiz.',
      tone: 'navy',
      links: [
        { label: t.finalCta.enterWorkspace, href: getWorkspaceUrl('/login') },
        { label: t.finalCta.joinClass, href: getWorkspaceUrl('/join') },
        { label: t.nav.privacy, action: 'privacy' },
      ],
    },
  ];

  return (
    <div className="min-h-screen bg-[#FAF8F5] text-[#1A2433] selection:bg-[#0D3B66] selection:text-white">
      {/* Flush Editorial Masthead Navbar */}
      <header className="fixed top-0 left-0 right-0 z-40 border-b border-[#E2D9C8] bg-[#FAF8F5]/95 backdrop-blur-sm">
        <nav
          aria-label="Primary Navigation"
          className="mx-auto flex max-w-7xl items-center justify-between gap-4 px-4 py-3 sm:px-6"
        >
          <a
            href="#top"
            onClick={(e) => {
              e.preventDefault();
              scrollToElement('top');
            }}
            className="flex items-center gap-3 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0D3B66]"
          >
            <img
              src="/assets/uussrir-logo-blender.svg"
              alt="Logo Uus Sri Rahayuningsih, S.Pd."
              className="h-8 w-8 object-contain"
            />
            <div className="hidden leading-tight sm:block">
              <div className="font-display text-sm font-bold text-[#0D3B66]">
                Uus Sri Rahayuningsih, S.Pd.
              </div>
              <div className="text-[11px] font-medium text-[#6E7A8A]">
                SMP Negeri 4 Kota Serang
              </div>
            </div>
          </a>

          <div className="hidden items-center gap-6 text-sm font-medium text-[#4B586B] lg:flex">
            <button
              type="button"
              onClick={() => scrollToElement('chapter-2')}
              className="cursor-pointer transition-colors hover:text-[#0D3B66]"
            >
              {t.nav.philosophy}
            </button>
            <button
              type="button"
              onClick={() => scrollToElement('educator-profile')}
              className="cursor-pointer transition-colors hover:text-[#0D3B66]"
            >
              {t.nav.profile}
            </button>
            <button
              type="button"
              onClick={() => scrollToElement('open-materials')}
              className="cursor-pointer transition-colors hover:text-[#0D3B66]"
            >
              {t.nav.materials}
            </button>
            <button
              type="button"
              onClick={() => scrollToElement('workspace-overview')}
              className="cursor-pointer transition-colors hover:text-[#0D3B66]"
            >
              {t.nav.workspace}
            </button>
            <button
              type="button"
              onClick={openPrivacyRoute}
              className="cursor-pointer transition-colors hover:text-[#0D3B66]"
            >
              {t.nav.privacy}
            </button>
          </div>

          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={() => setCardNavOpen((v) => !v)}
              aria-expanded={cardNavOpen}
              className={`inline-flex cursor-pointer items-center gap-1 rounded-md border px-2.5 py-1.5 text-xs font-semibold transition-colors ${
                cardNavOpen
                  ? 'border-[#0D3B66] bg-[#EBF3FA] text-[#0D3B66]'
                  : 'border-[#E2D9C8] bg-white text-[#0D3B66] hover:bg-[#F2EDE4]'
              }`}
            >
              <span>{cardNavOpen ? t.nav.closeLabel : t.nav.menuLabel}</span>
              <ChevronDown className={`h-3.5 w-3.5 transition-transform ${cardNavOpen ? 'rotate-180' : ''}`} />
            </button>

            <button
              type="button"
              onClick={() => setLocale((prev) => (prev === 'id' ? 'en' : 'id'))}
              aria-label="Toggle language"
              className="flex cursor-pointer items-center gap-1 rounded-md border border-[#E2D9C8] bg-white px-2.5 py-1.5 text-xs font-semibold text-[#0D3B66] transition-colors hover:bg-[#F2EDE4]"
            >
              <Globe className="h-3.5 w-3.5" />
              <span>{locale.toUpperCase()}</span>
            </button>

            <a
              href={getWorkspaceUrl('/login')}
              className="inline-flex items-center gap-1.5 rounded-md bg-[#0D3B66] px-3.5 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-[#092B4C]"
            >
              <span>{t.nav.loginWorkspace}</span>
              <ArrowUpRight className="h-3.5 w-3.5" />
            </a>
          </div>
        </nav>

        {/* Bottom Hairline Scroll Progress Rule */}
        <div className="h-[2px] w-full overflow-hidden bg-[#E2D9C8]/60">
          <div
            ref={progressBarRef}
            className="h-full w-full origin-left bg-[#0D3B66] will-change-transform"
            style={{ transform: 'scaleX(0)' }}
          />
        </div>
      </header>

      <CardNav
        open={cardNavOpen}
        onClose={() => setCardNavOpen(false)}
        groups={cardNavGroups}
        onNavigateSection={scrollToElement}
        onOpenPrivacy={openPrivacyRoute}
      />

      {/* 3D Scroll Storytelling Region (True Dedicated Split Stage: Zero Canvas-Text Overlap) */}
      <div id="top" ref={storyContainerRef} className="relative bg-[#FAF8F5] pt-14 lg:pt-16">
        {/* Minimal Right Margin Chapter Index */}
        <aside
          aria-label="Chapter Progress"
          className={`fixed right-5 top-1/2 z-30 hidden -translate-y-1/2 flex-col items-end gap-3 transition-opacity duration-300 xl:flex ${
            inStory ? 'opacity-100' : 'pointer-events-none opacity-0'
          }`}
        >
          {t.chapters.map((ch, idx) => {
            const active = activeSectionId === ch.id || (inStory && activeChapter === idx);
            return (
              <button
                key={ch.id}
                type="button"
                onClick={() => scrollToElement(ch.id)}
                title={`${ch.num} ${ch.label}`}
                aria-label={`${ch.num} ${ch.label}`}
                className="group flex cursor-pointer items-center gap-2 py-0.5 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0D3B66]"
              >
                <span
                  className={`text-[11px] font-medium transition-all duration-200 ${
                    active
                      ? 'translate-x-0 text-[#0D3B66] opacity-90'
                      : 'translate-x-1 text-[#4B586B] opacity-0 group-hover:translate-x-0 group-hover:opacity-85'
                  }`}
                >
                  {ch.label}
                </span>
                <span
                  className={`font-mono-code text-[11px] transition-colors ${
                    active ? 'font-bold text-[#0D3B66]' : 'text-[#6E7A8A]/75 group-hover:text-[#0D3B66]'
                  }`}
                >
                  {ch.num}
                </span>
                <span
                  className={`block h-[1.5px] transition-all duration-200 ${
                    active ? 'w-7 bg-[#0D3B66]' : 'w-3 bg-[#C4B7A0] group-hover:w-5 group-hover:bg-[#0D3B66]'
                  }`}
                />
              </button>
            );
          })}
        </aside>

        <div className="mx-auto max-w-7xl lg:grid lg:grid-cols-12 lg:items-start lg:gap-8 lg:px-6">
          {/* Dedicated 3D Stage Column (top studio band on mobile, sticky right 6-col pane on desktop) */}
          <div className="sticky top-14 z-10 h-[38vh] w-full overflow-hidden border-b border-[#E2D9C8] bg-[#FAF8F5] lg:order-2 lg:col-span-6 lg:top-16 lg:h-[calc(100vh-4rem)] lg:border-b-0">
            <Suspense fallback={<div className="h-full w-full" />}>
              <Logo3DStage
                scrollProgressRef={scrollProgressRef}
                scrollVelocityRef={scrollVelocityRef}
                reducedMotion={reducedMotion}
              />
            </Suspense>
          </div>

          {/* Dedicated Editorial Chapters Column (left 6-col lane on desktop) */}
          <div className="relative z-20 px-4 sm:px-6 lg:order-1 lg:col-span-6 lg:px-0">
            {/* CHAPTER 1: HERO */}
            <section
              id="chapter-1"
              className="snap-section flex min-h-[70vh] items-center py-12 lg:min-h-[calc(100vh-4rem)] lg:py-16"
            >
              <div className="w-full max-w-lg">
                <div
                  className="hero-in flex items-center gap-3"
                  style={{ '--reveal-delay': '60ms' } as CSSProperties}
                >
                  <span
                    className="hero-rule-in h-[1.5px] w-7 bg-[#C79A3A]"
                    style={{ '--reveal-delay': '40ms' } as CSSProperties}
                  />
                  <ShinyText
                    text={t.hero.badge}
                    className="text-xs font-semibold tracking-[0.12em] uppercase"
                  />
                </div>

                <FadeContent
                  as="h1"
                  immediate
                  text={t.hero.name}
                  className="font-display hero-in mt-4 block text-4xl font-bold leading-[1.12] tracking-tight text-[#0D3B66] sm:text-5xl"
                />

                <div
                  className="hero-in mt-3 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm font-medium text-[#4B586B]"
                  style={{ '--reveal-delay': '200ms' } as CSSProperties}
                >
                  <span>{t.hero.role}</span>
                  <span aria-hidden="true" className="text-[#C4B7A0]">|</span>
                  <span>{t.hero.school}</span>
                </div>

                <div
                  className="hero-in mt-3 inline-flex flex-wrap items-center gap-2 rounded-md border border-[#E2D9C8] bg-white px-3 py-1.5 text-xs"
                  style={{ '--reveal-delay': '240ms' } as CSSProperties}
                >
                  <span className="font-mono-code font-bold text-[#7A5A12]">
                    {locale === 'id' ? 'Fokus:' : 'Focus:'}
                  </span>
                  <RotatingText
                    texts={t.hero.rotatingPillars}
                    className="font-semibold text-[#0D3B66]"
                  />
                </div>

                <ScrollReveal
                  text={t.hero.lead}
                  className="hero-in mt-5 text-base leading-relaxed text-[#2F3B4C]"
                />

                <div
                  className="hero-in mt-7 flex flex-wrap items-center gap-5"
                  style={{ '--reveal-delay': '340ms' } as CSSProperties}
                >
                  <Magnet>
                    <button
                      type="button"
                      onClick={() => scrollToElement('chapter-2')}
                      className="inline-flex cursor-pointer items-center gap-2 rounded-md bg-[#0D3B66] px-5 py-3 text-sm font-semibold text-white transition-colors hover:bg-[#092B4C]"
                    >
                      <span>{t.hero.primaryCta}</span>
                      <ArrowDown className="h-4 w-4" />
                    </button>
                  </Magnet>
                  <a
                    href={getWorkspaceUrl('/join')}
                    className="inline-flex items-center gap-1.5 border-b border-[#0D3B66]/45 pb-0.5 text-sm font-semibold text-[#0D3B66] transition-colors hover:border-[#0D3B66]"
                  >
                    <span>{t.hero.secondaryCta}</span>
                    <ArrowUpRight className="h-3.5 w-3.5" />
                  </a>
                </div>
              </div>
            </section>

            {/* CHAPTERS 2, 3, 4: Dedicated Left Editorial Column */}
            {t.chapters.slice(1, 4).map((ch) => (
              <section
                key={ch.id}
                id={ch.id}
                className="snap-section flex min-h-[72vh] items-center border-t border-[#E2D9C8]/70 py-14 lg:min-h-[calc(100vh-4rem)] lg:py-16"
              >
                <article data-reveal="up" className="w-full max-w-lg">
                  <div className="flex items-center gap-3 border-b border-[#E2D9C8] pb-3">
                    <span className="font-mono-code text-xs font-bold text-[#7A5A12]">
                      {ch.num}
                    </span>
                    <span className="h-3 w-px bg-[#C4B7A0]" />
                    <ShinyText
                      text={ch.tag}
                      className="text-xs font-semibold tracking-[0.1em] uppercase"
                    />
                  </div>

                  <FadeContent
                    as="h2"
                    text={ch.title}
                    className="font-display mt-4 block text-2xl font-bold leading-snug text-[#0D3B66] sm:text-4xl"
                  />
                  <p className="mt-1.5 text-sm font-medium text-[#7A5A12]">{ch.subtitle}</p>
                  <ScrollReveal
                    text={ch.description}
                    className="mt-4 text-base leading-relaxed text-[#2F3B4C]"
                  />

                  <ul className="mt-6 divide-y divide-[#E6DEC8] border-y border-[#E6DEC8]">
                    {ch.highlights.map((item, idx) => (
                      <li
                        key={item}
                        data-reveal="fade"
                        style={{ '--reveal-delay': `${idx * 70}ms` } as CSSProperties}
                        className="py-2.5 text-sm leading-relaxed text-[#1A2433]"
                      >
                        {item}
                      </li>
                    ))}
                  </ul>
                </article>
              </section>
            ))}

            {/* CHAPTER 5: Unified Emblem Beside Direct Workspace CTA */}
            <section
              id="chapter-5"
              className="snap-section flex min-h-[72vh] items-center border-t border-[#E2D9C8]/70 py-14 lg:min-h-[calc(100vh-4rem)] lg:py-16"
            >
              <BorderGlow className="w-full max-w-xl">
                <SpotlightCard
                  data-reveal="up"
                  className="w-full border border-[#E2D9C8] border-t-2 border-t-[#0D3B66] bg-[#FFFFFF] p-7 sm:p-9"
                >
                  <p className="font-mono-code text-xs font-bold tracking-[0.14em] uppercase">
                    <ShinyText text={t.finalCta.eyebrow} />
                  </p>
                  <FadeContent
                    as="h2"
                    text={t.finalCta.heading}
                    className="font-display mt-2 block text-2xl font-bold text-[#0D3B66] sm:text-3xl"
                  />
                  <p className="mt-3 text-sm leading-relaxed text-[#4B586B] sm:text-base">
                    {t.finalCta.desc}
                  </p>

                  <div className="mt-7 flex flex-wrap items-center gap-3">
                    <Magnet>
                      <a
                        href={getWorkspaceUrl('/login')}
                        className="inline-flex items-center gap-2 rounded-md bg-[#0D3B66] px-5 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-[#092B4C]"
                      >
                        <span>{t.finalCta.enterWorkspace}</span>
                        <ArrowUpRight className="h-4 w-4" />
                      </a>
                    </Magnet>
                    <a
                      href={getWorkspaceUrl('/join')}
                      className="inline-flex items-center gap-2 rounded-md bg-[#D65A71] px-5 py-2.5 text-sm font-semibold text-white transition-opacity hover:opacity-90"
                    >
                      <span>{t.finalCta.joinClass}</span>
                    </a>
                  </div>
                </SpotlightCard>
              </BorderGlow>
            </section>
          </div>
        </div>
      </div>

      {/* SOLID LOWER SECTIONS */}
      <main className="relative z-30 border-t border-[#E2D9C8] bg-[#FFFFFF]">
        {/* Educator Background Ledger */}
        <section id="educator-profile" className="snap-section border-b border-[#E2D9C8] bg-[#FAF8F5] py-20">
          <div className="mx-auto grid max-w-7xl gap-12 px-4 sm:px-6 lg:grid-cols-12">
            <div data-reveal="up" className="lg:col-span-5">
              <p className="font-mono-code text-xs font-bold tracking-[0.12em]">
                <ShinyText text={t.profileSection.eyebrow} />
              </p>
              <FadeContent
                as="h2"
                text={t.profileSection.heading}
                className="font-display mt-2 block text-3xl font-bold leading-snug text-[#0D3B66]"
              />
              <VariableProximity
                text={t.profileSection.bio}
                className="mt-4 text-base leading-relaxed text-[#4B586B]"
              />

              <div className="mt-7 grid grid-cols-3 gap-4 border-t border-[#E2D9C8] pt-5">
                {t.profileSection.stats.map((stat) => (
                  <div key={stat.label} className="min-w-0">
                    <div className="font-mono-code text-2xl font-bold text-[#0D3B66]">
                      <CountUp from={stat.from} to={stat.to} suffix={stat.suffix ?? ''} />
                    </div>
                    <div className="mt-0.5 text-[11px] font-medium text-[#6E7A8A]">
                      {stat.label}
                    </div>
                  </div>
                ))}
              </div>
            </div>

            <div className="lg:col-span-7">
              <dl className="divide-y divide-[#E2D9C8] border-y border-[#E2D9C8]">
                {t.profileSection.credentials.map((cred, idx) => (
                  <div
                    key={cred.title}
                    data-reveal="fade"
                    style={{ '--reveal-delay': `${idx * 65}ms` } as CSSProperties}
                    className="grid gap-1 py-4 sm:grid-cols-12 sm:gap-4"
                  >
                    <dt className="text-xs font-semibold text-[#6E7A8A] uppercase sm:col-span-4">
                      {cred.label}
                    </dt>
                    <dd className="sm:col-span-8">
                      <div className="font-display text-base font-bold text-[#0D3B66]">
                        {cred.title}
                      </div>
                      <p className="mt-1 text-sm leading-relaxed text-[#4B586B]">{cred.detail}</p>
                    </dd>
                  </div>
                ))}
              </dl>
            </div>
          </div>
        </section>

        {/* Public Learning Materials (Hairline Editorial Grid) */}
        <section id="open-materials" className="snap-section mx-auto max-w-7xl px-4 py-20 sm:px-6">
          <div data-reveal="up" className="max-w-2xl">
            <p className="font-mono-code text-xs font-bold tracking-[0.12em]">
              <ShinyText text={t.materialsSection.eyebrow} />
            </p>
            <FadeContent
              as="h2"
              text={t.materialsSection.heading}
              className="font-display mt-2 block text-3xl font-bold text-[#0D3B66]"
            />
            <ScrollReveal text={t.materialsSection.subheading} className="mt-3 text-base text-[#4B586B]" />
          </div>

          <div className="mt-10 grid gap-8 md:grid-cols-3">
            {displayedMaterials.map((item, idx) => (
              <BorderGlow key={item.id} className="flex min-w-0">
                <SpotlightCard
                  as="button"
                  type="button"
                  data-reveal="up"
                  style={{ '--reveal-delay': `${idx * 85}ms` } as CSSProperties}
                  onClick={() => setActivePublicMaterial(item)}
                  className="group flex w-full min-w-0 cursor-pointer flex-col justify-between border border-[#E2D9C8]/80 bg-white p-5 text-left hover:border-[#0D3B66]"
                >
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                      <span className="font-mono-code font-semibold text-[#7A5A12]">
                        {item.grade}
                      </span>
                      <span className="text-[#6E7A8A]">{item.format}</span>
                    </div>
                    <h3 className="font-display mt-3 break-words text-lg font-bold text-[#0D3B66] group-hover:underline">
                      {item.topic}
                    </h3>
                    <p className="mt-2 text-sm leading-relaxed text-[#4B586B]">{item.summary}</p>
                  </div>

                  <div className="mt-5 inline-flex items-center gap-1.5 text-xs font-semibold text-[#0D3B66]">
                    <span>{item.accessLabel}</span>
                    <ArrowUpRight className="h-3.5 w-3.5" />
                  </div>
                </SpotlightCard>
              </BorderGlow>
            ))}
          </div>
        </section>

        {/* Workspace Architecture (Sticky ScrollStack Deck) */}
        <section id="workspace-overview" className="snap-section border-t border-[#E2D9C8] bg-[#FAF8F5] py-20">
          <div className="mx-auto grid max-w-7xl gap-10 px-4 sm:px-6 lg:grid-cols-12">
            <div data-reveal="up" className="lg:col-span-5 lg:sticky lg:top-24 lg:self-start">
              <p className="font-mono-code text-xs font-bold tracking-[0.12em]">
                <ShinyText text={t.workspaceSection.eyebrow} />
              </p>
              <FadeContent
                as="h2"
                text={t.workspaceSection.heading}
                className="font-display mt-2 block text-3xl font-bold text-[#0D3B66]"
              />
              <ScrollReveal text={t.workspaceSection.subheading} className="mt-3 text-base text-[#4B586B]" />
            </div>

            <div className="lg:col-span-7">
              <ScrollStack
                items={t.workspaceSection.cards.map((card, cardIdx) => (
                  <BorderGlow key={card.title}>
                    <SpotlightCard
                      as="a"
                      data-reveal="up"
                      style={{ '--reveal-delay': `${cardIdx * 80}ms` } as CSSProperties}
                      href={getWorkspaceUrl(WORKSPACE_CARD_ROUTES[cardIdx] ?? '/teacher/dashboard')}
                      className="group block border border-[#E2D9C8] bg-white p-6 shadow-xs hover:border-[#0D3B66]"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-3 text-xs">
                          <span className="font-mono-code font-bold text-[#7A5A12]">
                            {String(cardIdx + 1).padStart(2, '0')}
                          </span>
                          <span className="font-semibold text-[#4B586B] uppercase">{card.tag}</span>
                        </div>
                        <ArrowUpRight className="h-4 w-4 text-[#6E7A8A] transition-colors group-hover:text-[#0D3B66]" />
                      </div>
                      <h3 className="font-display mt-2.5 text-lg font-bold text-[#0D3B66] group-hover:underline">
                        {card.title}
                      </h3>
                      <p className="mt-2 text-sm leading-relaxed text-[#4B586B]">{card.desc}</p>
                    </SpotlightCard>
                  </BorderGlow>
                ))}
              />
            </div>
          </div>
        </section>

        {/* Footer */}
        <footer className="border-t border-[#E2D9C8] bg-[#0D3B66] py-10 text-[#F6E8D2]">
          <div
            data-reveal="fade"
            className="mx-auto flex max-w-7xl flex-col items-start justify-between gap-6 px-4 sm:flex-row sm:items-center sm:px-6"
          >
            <div className="flex items-center gap-3">
              <img
                src="/assets/uussrir-logo-blender.svg"
                alt="Uus Teaching Workspace"
                className="h-10 w-10 rounded-md bg-white/95 p-1 object-contain"
              />
              <div>
                <div className="font-display text-base font-bold text-white">
                  Uus Sri Rahayuningsih, S.Pd.
                </div>
                <div className="text-xs text-[#F6E8D2]/85">
                  Guru Bahasa Inggris, SMP Negeri 4 Kota Serang | uussrir.my.id
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-4 text-xs font-medium">
              <button
                type="button"
                onClick={() => setPrivacyOpen(true)}
                className="inline-flex cursor-pointer items-center gap-1.5 rounded-md border border-white/25 px-3 py-1.5 text-white transition-colors hover:bg-white/10"
              >
                <ShieldCheck className="h-4 w-4 text-[#C79A3A]" />
                <span>{t.nav.privacy}</span>
              </button>
              <span className="inline-flex items-center gap-1.5 text-[#F6E8D2]/85">
                <Lock className="h-3.5 w-3.5" />
                <span>{locale === 'id' ? 'Penyimpanan File Aman' : 'Protected File Storage'}: files.uussrir.my.id</span>
              </span>
            </div>
          </div>
        </footer>
      </main>

      {/* UU PDP Privacy Center Modal */}
      {privacyOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="privacy-modal-title"
          onClick={(e) => {
            if (e.target === e.currentTarget) setPrivacyOpen(false);
          }}
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#0D3B66]/60 p-4 backdrop-blur-xs"
        >
          <div
            data-lenis-prevent
            className="max-h-[90vh] w-full max-w-xl overflow-y-auto border border-[#E2D9C8] bg-[#FFFFFF] p-6 shadow-2xl sm:p-8"
          >
            <div className="flex items-start justify-between gap-4">
              <div>
                <FadeContent
                  as="h2"
                  immediate
                  id="privacy-modal-title"
                  text={t.privacyModal.title}
                  className="block font-display text-2xl font-bold text-[#0D3B66]"
                />
                <p className="mt-1 text-xs font-semibold text-[#3B664C]">{t.privacyModal.subtitle}</p>
              </div>
              <button
                type="button"
                onClick={() => setPrivacyOpen(false)}
                aria-label="Close"
                className="cursor-pointer rounded-md p-1.5 text-[#4B586B] hover:bg-[#F2EDE4]"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="mt-5 divide-y divide-[#E2D9C8] border-y border-[#E2D9C8]">
              {t.privacyModal.points.map((pt) => (
                <div key={pt.label} className="py-3.5">
                  <div className="text-xs font-bold text-[#0D3B66]">{pt.label}</div>
                  <p className="mt-1 text-sm leading-relaxed text-[#4B586B]">{pt.text}</p>
                </div>
              ))}
            </div>

            <div className="mt-6 flex justify-end">
              <button
                type="button"
                onClick={() => setPrivacyOpen(false)}
                className="cursor-pointer rounded-md bg-[#0D3B66] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[#092B4C]"
              >
                {t.privacyModal.close}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Open Material Read-Only Modal */}
      {activePublicMaterial && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="public-material-modal-title"
          onClick={(e) => {
            if (e.target === e.currentTarget) setActivePublicMaterial(null);
          }}
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#0D3B66]/60 p-4 backdrop-blur-xs"
        >
          <div
            data-lenis-prevent
            className="max-h-[90vh] w-full max-w-2xl min-w-0 overflow-y-auto border border-[#E2D9C8] bg-[#FFFFFF] p-6 shadow-2xl sm:p-8"
          >
            <div className="flex items-start justify-between gap-4 border-b border-[#E2D9C8] pb-4">
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-3 text-xs">
                  <span className="font-mono-code font-semibold text-[#7A5A12]">
                    {activePublicMaterial.grade}
                  </span>
                  <span className="text-[#3B664C]">
                    {activePublicMaterial.isLive
                      ? locale === 'id'
                        ? 'Materi Terbuka'
                        : 'Open Material'
                      : activePublicMaterial.format}
                  </span>
                </div>
                <FadeContent
                  as="h2"
                  immediate
                  id="public-material-modal-title"
                  text={activePublicMaterial.topic}
                  className="font-display mt-2 block break-words text-2xl font-bold text-[#0D3B66]"
                />
              </div>
              <button
                type="button"
                onClick={() => setActivePublicMaterial(null)}
                aria-label={locale === 'id' ? 'Tutup jendela materi' : 'Close material dialog'}
                className="shrink-0 cursor-pointer rounded-md p-1.5 text-[#4B586B] hover:bg-[#F2EDE4]"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="mt-4 space-y-4">
              {activePublicMaterial.summary && (
                <p className="text-sm leading-relaxed text-[#4B586B]">
                  {activePublicMaterial.summary}
                </p>
              )}

              {activePublicMaterial.contentText.trim() ? (
                <div className="whitespace-pre-wrap break-words border border-[#E2D9C8] bg-[#FAF8F5] p-4 text-sm leading-relaxed text-[#223042]">
                  {activePublicMaterial.contentText}
                </div>
              ) : (
                <div className="border border-[#E2D9C8] bg-[#FAF8F5] p-4 text-sm leading-relaxed text-[#4B586B]">
                  {locale === 'id'
                    ? 'Ringkasan pelajaran terbuka sudah siap dibaca. Untuk mengunduh lembar kerja lengkap dan rekaman audio kelas, silakan masuk ke Portal Siswa.'
                    : 'This open study summary is ready to read. Please sign in to the Student Portal to download full worksheets and class audio recordings.'}
                </div>
              )}
            </div>

            <div className="mt-6 flex flex-wrap items-center justify-end gap-3 border-t border-[#E2D9C8] pt-5">
              <a
                href={getWorkspaceUrl('/student/materials')}
                className="inline-flex items-center gap-1.5 rounded-md border border-[#0D3B66]/35 bg-white px-4 py-2 text-sm font-semibold text-[#0D3B66] hover:bg-[#F2EDE4]"
              >
                <span>{locale === 'id' ? 'Buka di Portal Siswa' : 'Open in Student Portal'}</span>
                <ArrowUpRight className="h-4 w-4" />
              </a>
              <button
                type="button"
                onClick={() => setActivePublicMaterial(null)}
                className="cursor-pointer rounded-md bg-[#0D3B66] px-5 py-2 text-sm font-semibold text-white hover:bg-[#092B4C]"
              >
                {locale === 'id' ? 'Tutup' : 'Close'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

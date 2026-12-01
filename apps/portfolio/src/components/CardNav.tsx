import { useEffect } from 'react';
import { ArrowUpRight, X } from 'lucide-react';

export interface CardNavLink {
  label: string;
  href?: string;
  sectionId?: string;
  action?: 'privacy';
}

export interface CardNavGroup {
  title: string;
  subtitle: string;
  tone: 'cream' | 'navy' | 'sage';
  links: CardNavLink[];
}

export function CardNav({
  open,
  onClose,
  groups,
  onNavigateSection,
  onOpenPrivacy,
}: {
  open: boolean;
  onClose: () => void;
  groups: CardNavGroup[];
  onNavigateSection: (sectionId: string) => void;
  onOpenPrivacy: () => void;
}) {
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-x-0 top-[57px] bottom-0 z-30 lg:top-[61px]"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        className="absolute inset-0 bg-[#0D3B66]/25"
        onClick={onClose}
        aria-hidden="true"
      />
      <div
        role="region"
        aria-label="Navigasi Kartu Portofolio"
        data-lenis-prevent
        className="card-nav-panel relative z-10 max-h-[82vh] overflow-y-auto border-b border-[#E2D9C8] bg-[#FFFFFF] shadow-lg"
      >
        <div className="mx-auto max-w-7xl px-4 py-5 sm:px-6">
          <div className="mb-3 flex items-center justify-between gap-2">
            <span className="font-mono-code text-[11px] font-bold tracking-[0.12em] text-[#7A5A12] uppercase">
              Navigasi Cepat
            </span>
            <button
              type="button"
              onClick={onClose}
              aria-label="Tutup navigasi kartu"
              className="inline-flex cursor-pointer items-center gap-1 rounded-md border border-[#E2D9C8] bg-[#FAF8F5] px-2.5 py-1 text-xs font-semibold text-[#4B586B] hover:text-[#0D3B66]"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>

          <div className="grid gap-3 md:grid-cols-3">
            {groups.map((grp) => {
              const toneClass =
                grp.tone === 'navy'
                  ? 'border-[#0D3B66]/25 bg-[#0D3B66] text-white'
                  : grp.tone === 'sage'
                    ? 'border-[#5F8F72]/35 bg-[#EAF4EE] text-[#1A2433]'
                    : 'border-[#E2D9C8] bg-[#FAF8F5] text-[#1A2433]';

              const subClass =
                grp.tone === 'navy'
                  ? 'text-[#F6E8D2]/85'
                  : 'text-[#4B586B]';

              const linkClass =
                grp.tone === 'navy'
                  ? 'border-white/15 text-white hover:bg-white/10'
                  : 'border-[#E2D9C8] bg-white/80 text-[#0D3B66] hover:border-[#0D3B66]';

              return (
                <div
                  key={grp.title}
                  className={`flex min-w-0 flex-col justify-between rounded-xl border p-4 ${toneClass}`}
                >
                  <div>
                    <div className="font-display text-base font-bold">{grp.title}</div>
                    <p className={`mt-1 text-xs ${subClass}`}>{grp.subtitle}</p>
                  </div>

                  <div className="mt-4 space-y-1.5">
                    {grp.links.map((item) => {
                      if (item.href) {
                        return (
                          <a
                            key={item.label}
                            href={item.href}
                            onClick={onClose}
                            className={`group flex items-center justify-between gap-2 rounded-lg border px-3 py-2 text-xs font-semibold transition-colors ${linkClass}`}
                          >
                            <span className="truncate">{item.label}</span>
                            <ArrowUpRight className="h-3.5 w-3.5 shrink-0 transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5" />
                          </a>
                        );
                      }

                      return (
                        <button
                          key={item.label}
                          type="button"
                          onClick={() => {
                            onClose();
                            if (item.action === 'privacy') {
                              onOpenPrivacy();
                            } else if (item.sectionId) {
                              onNavigateSection(item.sectionId);
                            }
                          }}
                          className={`group flex w-full cursor-pointer items-center justify-between gap-2 rounded-lg border px-3 py-2 text-left text-xs font-semibold transition-colors ${linkClass}`}
                        >
                          <span className="truncate">{item.label}</span>
                          <ArrowUpRight className="h-3.5 w-3.5 shrink-0 transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5" />
                        </button>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}

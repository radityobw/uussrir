import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

describe('Phase 40 Gate: Smooth Lenis Architecture, Synced Editorial Reveals & 3D Intro Choreography', () => {
  const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
  const readRepo = (rel: string) => fs.readFileSync(path.join(repoRoot, rel), 'utf8');

  it('imports lenis CSS in main.tsx and keeps all App.tsx hooks ordered before early returns with GPU progress + modal lock', () => {
    const mainSrc = readRepo('apps/portfolio/src/main.tsx');
    const appSrc = readRepo('apps/portfolio/src/App.tsx');

    expect(mainSrc).toContain("import 'lenis/dist/lenis.css'");

    const redirectIdx = appSrc.indexOf('if (redirectPath)');
    const privacyIdx = appSrc.indexOf('if (privacyPage)');
    const firstEarlyReturn = Math.min(redirectIdx, privacyIdx);
    const lastUseEffect = appSrc.lastIndexOf('useEffect(');
    const revealHookCall = appSrc.indexOf('useScrollReveal(');

    expect(redirectIdx).toBeGreaterThan(0);
    expect(privacyIdx).toBeGreaterThan(0);
    expect(lastUseEffect).toBeLessThan(firstEarlyReturn);
    expect(revealHookCall).toBeGreaterThan(0);
    expect(revealHookCall).toBeLessThan(firstEarlyReturn);

    expect(appSrc).not.toContain('setScrollRatio');
    expect(appSrc).toContain('progressBarRef');
    expect(appSrc).toContain('scaleX(');
    expect(appSrc).toContain('scrollVelocityRef={scrollVelocityRef}');
    expect(appSrc).toContain('lenis.stop()');
    expect(appSrc).toContain('lenis.start()');
    expect(appSrc).toContain('data-lenis-prevent');
  });

  it('implements progressive-enhancement scroll reveal hook and reduced-motion-safe CSS animations', () => {
    const hookSrc = readRepo('apps/portfolio/src/hooks/useScrollReveal.ts');
    const cssSrc = readRepo('apps/portfolio/src/index.css');
    const appSrc = readRepo('apps/portfolio/src/App.tsx');

    expect(hookSrc).toContain('IntersectionObserver');
    expect(hookSrc).toContain("classList.add('reveal-ready')");
    expect(hookSrc).toContain("dataset.revealed = 'true'");

    expect(cssSrc).toContain('@keyframes editorialFadeUp');
    expect(cssSrc).toContain('@keyframes editorialRuleDraw');
    expect(cssSrc).toContain('.hero-in');
    expect(cssSrc).toContain('.hero-rule-in');
    expect(cssSrc).toContain('html.reveal-ready [data-reveal]');
    expect(cssSrc).toContain('prefers-reduced-motion: reduce');

    expect(appSrc).toContain('hero-in');
    expect(appSrc).toContain('hero-rule-in');
    expect(appSrc).toContain('data-reveal="up"');
    expect(appSrc).toContain('data-reveal="fade"');
  });

  it('adds 3D intro settle and clamped Lenis momentum while preserving zero-overlap, ADR-015, and anti-slop rules', () => {
    const choreoSrc = readRepo('apps/portfolio/src/three/logoChoreography.ts');
    const stageSrc = readRepo('apps/portfolio/src/components/Logo3DStage.tsx');
    const webAppSrc = readRepo('apps/web/src/App.tsx');
    const appSrc = readRepo('apps/portfolio/src/App.tsx');
    const hookSrc = readRepo('apps/portfolio/src/hooks/useScrollReveal.ts');
    const cssSrc = readRepo('apps/portfolio/src/index.css');
    const mainSrc = readRepo('apps/portfolio/src/main.tsx');

    expect(choreoSrc).toContain('introEase');
    expect(choreoSrc).toContain('scrollVelocity = 0');
    expect(choreoSrc).toContain('const fitScale =');
    expect(choreoSrc).toContain('const targetX = 0');
    expect(choreoSrc).toContain('const targetY = 0');
    expect(choreoSrc).not.toContain('bubbleForward');

    expect(stageSrc).toContain('scrollVelocityRef');
    expect(stageSrc).toContain('ResizeObserver');
    expect(stageSrc).not.toContain('dragHint');
    expect(stageSrc).not.toContain('fixed inset-0');

    // ADR-015: WebGL/Three/Lenis never enter apps/web
    expect(webAppSrc).not.toContain('lenis');
    expect(webAppSrc).not.toContain("'three'");

    for (const src of [mainSrc, hookSrc, cssSrc, appSrc, stageSrc, choreoSrc]) {
      expect(src).not.toMatch(/[\u2013\u2014]/);
    }
  });
});

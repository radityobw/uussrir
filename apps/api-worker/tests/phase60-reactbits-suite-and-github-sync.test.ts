import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const ROOT_DIR = path.resolve(import.meta.dirname, '../../..');
const readRepo = (relPath: string) => fs.readFileSync(path.join(ROOT_DIR, relPath), 'utf8');

describe('Phase 60 Gate: Complete ReactBits Suite, ScrollStack, CardNav & GitHub Deploy Sync Policy', () => {
  it('loads variable weight axes for Inter, JetBrains Mono, and Lora in both frontends', () => {
    const portHtml = readRepo('apps/portfolio/index.html');
    const webHtml = readRepo('apps/web/index.html');

    for (const html of [portHtml, webHtml]) {
      expect(html).toContain('Inter:wght@300..800');
      expect(html).toContain('JetBrains+Mono:wght@400..700');
      expect(html).toContain('Lora:ital,wght@0,400..700;1,400..600');
    }
  });

  it('implements full ReactBits motion primitives, CardNav, and ScrollStack in apps/portfolio without breaking phase40 hook order or AI-slop rules', () => {
    const rbMotion = readRepo('apps/portfolio/src/components/ReactBitsMotion.tsx');
    const cardNav = readRepo('apps/portfolio/src/components/CardNav.tsx');
    const scrollStack = readRepo('apps/portfolio/src/components/ScrollStack.tsx');
    const portApp = readRepo('apps/portfolio/src/App.tsx');
    const portCss = readRepo('apps/portfolio/src/index.css');
    const portContent = readRepo('apps/portfolio/src/data/content.ts');

    for (const symbol of [
      'export function BlurText',
      'export function SplitText',
      'export function FadeContent',
      'export function RotatingText',
      'export function CountUp',
      'export function VariableProximity',
      'export function ScrollReveal',
      'export function ShinyText',
      'export function SpotlightCard',
      'export function BorderGlow',
      'export function Magnet',
      'export function AnimatedContent',
    ]) {
      expect(rbMotion).toContain(symbol);
    }

    expect(cardNav).toContain('export function CardNav');
    expect(cardNav).toContain('card-nav-panel');
    expect(cardNav).toContain('data-lenis-prevent');
    expect(scrollStack).toContain('export function ScrollStack');
    expect(scrollStack).toContain('scroll-stack-card');

    expect(portApp).toContain('<CardNav');
    expect(portApp).toContain('<ScrollStack');
    expect(portApp).toContain('<RotatingText');
    expect(portApp).toContain('<VariableProximity');
    expect(portApp).toContain('<ScrollReveal');
    expect(portApp).toContain('<ShinyText');
    expect(portApp).toContain('<BorderGlow');
    expect(portApp).toContain('<SpotlightCard');
    expect(portApp).toContain('<CountUp');
    expect(portApp).toContain('<FadeContent');
    expect(portContent).toContain('rotatingPillars');

    expect(portCss).toContain('.shiny-text');
    expect(portCss).toContain('.rotating-text-item');
    expect(portCss).toContain('.scroll-reveal-word');
    expect(portCss).toContain('.border-glow-ring');
    expect(portCss).toContain('.card-nav-panel');
    expect(portCss).toContain('.scroll-stack-card');

    // Guard against AI-slop / phase32 forbidden patterns
    expect(portApp).not.toContain('backdrop-blur-md');
    expect(portApp).not.toContain('CheckCircle2');
    const forbiddenColorRegex = /\b(?:bg|text|from|to|via)-(?:purple|indigo|violet|cyan)-\d{2,3}\b/;
    for (const src of [rbMotion, cardNav, scrollStack, portApp, portCss, portContent]) {
      expect(src).not.toMatch(/[\u2013\u2014]/);
      expect(forbiddenColorRegex.test(src)).toBe(false);
    }
  });

  it('implements calm ReactBits micro-motion in apps/web with ADR-015 isolation and documents GitHub deploy sync rule in AGENTS.md', () => {
    const webMicro = readRepo('apps/web/src/components/MotionMicro.tsx');
    const webApp = readRepo('apps/web/src/App.tsx');
    const webDash = readRepo('apps/web/src/components/TeacherDashboardView.tsx');
    const webCss = readRepo('apps/web/src/index.css');
    const examSrc = readRepo('apps/web/src/components/ExamRunnerView.tsx');
    const agentsMd = readRepo('AGENTS.md');

    for (const symbol of [
      'export function CountUpMetric',
      'export function SplitText',
      'export function FadeContent',
      'export function RotatingText',
      'export function ShinyText',
      'export function SpotlightCard',
      'export function BorderGlow',
    ]) {
      expect(webMicro).toContain(symbol);
    }

    expect(webMicro).not.toContain('lenis');
    expect(webMicro).not.toContain("'three'");
    expect(webApp).toContain('<BorderGlow');
    expect(webApp).toContain('<RotatingText');
    expect(webDash).toContain('<ShinyText');
    expect(webDash).toContain('<BorderGlow');
    expect(webDash).toContain('<SpotlightCard');
    expect(webCss).toContain('.border-glow-ring');
    expect(examSrc).not.toContain('RotatingText');
    expect(examSrc).not.toContain('BorderGlow');

    expect(agentsMd).toContain('Sinkronisasi GitHub Setiap Deploy');
    expect(agentsMd).not.toMatch(/[\u2013\u2014]/);
    for (const src of [webMicro, webApp, webDash, webCss]) {
      expect(src).not.toMatch(/[\u2013\u2014]/);
    }
  });
});

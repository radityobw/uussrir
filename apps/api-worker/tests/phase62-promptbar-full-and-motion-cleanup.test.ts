import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const ROOT_DIR = path.resolve(import.meta.dirname, '../../..');
const readRepo = (relPath: string) => fs.readFileSync(path.join(ROOT_DIR, relPath), 'utf8').replace(/\r\n/g, '\n');

describe('Phase 62 Gate: Motion Cleanup, Zero Trailing Text Blur & Full ReactBits PromptBar Parity', () => {
  it('removes VariableProximity, eliminates trailing word blur traps, and removes redundant motion stacking', () => {
    const portMotion = readRepo('apps/portfolio/src/components/ReactBitsMotion.tsx');
    const webMotion = readRepo('apps/web/src/components/MotionMicro.tsx');
    const portCss = readRepo('apps/portfolio/src/index.css');
    const webCss = readRepo('apps/web/src/index.css');
    const portApp = readRepo('apps/portfolio/src/App.tsx');
    const dashSrc = readRepo('apps/web/src/components/TeacherDashboardView.tsx');

    // VariableProximity fully removed
    expect(portMotion).not.toContain('VariableProximity');
    expect(portMotion).not.toContain('fontVariationSettings');
    expect(portApp).not.toContain('VariableProximity');

    // FadeContent defaults to crisp non-blurred fade and CSS clears filter with filter: none
    expect(portMotion).toContain('blur = false');
    expect(webMotion).toContain('blur = false');
    expect(portCss).toContain('.fade-content.is-visible {\n  opacity: 1;\n  filter: none;');
    expect(webCss).toContain('.fade-content.is-visible {\n  opacity: 1;\n  filter: none;');

    // ScrollReveal keeps words sharp (filter: 'none') and forces completion near bottom of page
    expect(portMotion).not.toContain('blur(${');
    expect(portMotion).toContain('atPageBottom');
    expect(portMotion).toContain('settled');

    // Redundant stacking removed in apps/portfolio & TeacherDashboardView
    expect(portApp).not.toContain('<FadeContent\n                  as="h1"\n                  immediate\n                  text={t.hero.name}\n                  className="font-display hero-in');
    expect(portApp).not.toContain('<ScrollReveal\n                  text={t.hero.lead}');
    expect(portApp).not.toContain('<article data-reveal="up"');
    expect(portApp).not.toContain('<BorderGlow className="w-full max-w-xl">\n                <SpotlightCard');
    expect(dashSrc).not.toContain('<BorderGlow');
    expect(dashSrc).not.toContain('workspace-enter');
  });

  it('implements complete ReactBits PromptBar features (slash commands, @ sources, model picker, effort spark, auto-resize, morphing stop) with layman copy', () => {
    const aiMicro = readRepo('apps/web/src/components/AiCopilotMicro.tsx');
    const aiDock = readRepo('apps/web/src/components/AiCopilotDock.tsx');
    const apiSrc = readRepo('apps/web/src/lib/api.ts');
    const webCss = readRepo('apps/web/src/index.css');

    for (const symbol of [
      'export interface PromptBarCommand',
      'export interface PromptBarSource',
      'export interface PromptBarModel',
      'efforts?: string[]',
      'onEffortChange',
      'maxRows?: number',
      'onStop?: () => void',
      'ai-prompt-bar-spark',
      'ai-prompt-popover',
    ]) {
      expect(aiMicro).toContain(symbol);
    }

    expect(webCss).toContain('.ai-prompt-bar-spark');
    expect(webCss).toContain('.ai-prompt-popover');
    expect(apiSrc).toContain('signal?: AbortSignal');

    for (const feature of [
      'PROMPT_BAR_COMMANDS',
      'PROMPT_BAR_SOURCES',
      'PROMPT_BAR_MODELS',
      'PROMPT_BAR_EFFORTS',
      '/ringkas',
      '/rpm',
      'Singkat',
      'Seimbang',
      'Mendalam',
      'handleStopRequest',
      'AbortController',
      'onSelectAttachSource',
    ]) {
      expect(aiDock).toContain(feature);
    }

    // Preserve layman terminology and ADR-015 / anti-slop rules
    const forbiddenColorRegex = /\b(?:bg|text|from|to|via)-(?:purple|indigo|violet|cyan)-\d{2,3}\b/;
    for (const src of [aiMicro, aiDock, webCss]) {
      expect(src).not.toMatch(/[\u2013\u2014]/);
      expect(src).not.toContain('animate-ping');
      expect(src).not.toContain('blur-3xl');
      expect(forbiddenColorRegex.test(src)).toBe(false);
    }
    expect(aiDock).not.toContain('Tier 0');
    expect(aiDock).not.toContain('Hybrid RAG');
    expect(aiDock).not.toContain('Command Palette');
  });
});

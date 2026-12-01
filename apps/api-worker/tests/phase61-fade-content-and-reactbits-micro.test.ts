import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const ROOT_DIR = path.resolve(import.meta.dirname, '../../..');
const readRepo = (relPath: string) => fs.readFileSync(path.join(ROOT_DIR, relPath), 'utf8');

describe('Phase 61 Gate: FadeContent Headers, Spacing Fix & ReactBits Chatbot/Workspace Micro Section', () => {
  it('switches all headers across apps/portfolio and apps/web to FadeContent and fixes trailing word spaces in SplitText & VariableProximity', () => {
    const portMotion = readRepo('apps/portfolio/src/components/ReactBitsMotion.tsx');
    const webMotion = readRepo('apps/web/src/components/MotionMicro.tsx');
    const portCss = readRepo('apps/portfolio/src/index.css');
    const webCss = readRepo('apps/web/src/index.css');

    // Trailing spaces must live outside inline-block .split-word-group wrappers inside a Fragment
    for (const src of [portMotion, webMotion]) {
      expect(src).toContain('import {');
      expect(src).toContain('Fragment');
      expect(src).toContain('export function FadeContent');
      expect(src).toMatch(/<\/span>\s*\{wIdx < words\.length - 1 \? ' ' : ''\}\s*<\/Fragment>/);
    }

    // SplitText wraps words in Fragment so whitespace outside split-word-group is preserved
    const fragmentMatches = portMotion.match(/<\/Fragment>/g)?.length ?? 0;
    expect(fragmentMatches).toBeGreaterThanOrEqual(2);

    expect(portCss).toContain('.fade-content');
    expect(portCss).toContain('.fade-content.is-visible');
    expect(webCss).toContain('.fade-content');
    expect(webCss).toContain('.fade-content.is-visible');

    const portAppSrc = readRepo('apps/portfolio/src/App.tsx');
    expect(portAppSrc).toContain('<FadeContent');
    expect(portAppSrc).not.toContain('<SplitText');

    const webAppSrc = readRepo('apps/web/src/App.tsx');
    expect(webAppSrc).toContain('<TabTransition activeKey={route}>');
    expect(webAppSrc).not.toContain('<FadeContent');
    expect(webAppSrc).not.toContain('<SplitText');

    const headerFiles = [
      'apps/web/src/components/TeacherDashboardView.tsx',
      'apps/web/src/components/MaterialsVault.tsx',
      'apps/web/src/components/RpmBuilderView.tsx',
      'apps/web/src/components/WordWorkspaceView.tsx',
      'apps/web/src/components/AssessmentLiveView.tsx',
      'apps/web/src/components/StudentsClassesView.tsx',
      'apps/web/src/components/FormsBuilderView.tsx',
      'apps/web/src/components/GradebookView.tsx',
      'apps/web/src/components/SmartTrashView.tsx',
      'apps/web/src/components/AccountSettingsView.tsx',
      'apps/web/src/components/StudentMaterialsView.tsx',
      'apps/web/src/components/StudentActivateView.tsx',
      'apps/web/src/components/PublicFormRunner.tsx',
    ];
    for (const rel of headerFiles) {
      const src = readRepo(rel);
      expect(src).not.toContain('<FadeContent');
      expect(src).not.toContain('<SplitText');
    }

    const examSrc = readRepo('apps/web/src/components/ExamRunnerView.tsx');
    expect(examSrc).not.toContain('FadeContent');
    expect(examSrc).not.toContain('SplitText');
  });

  it('implements all 6 AI Chatbot micro-interactions (RefineFrame, ThoughtLine, VoicePill, PromptBar, CallChip, StatusLine) in AiCopilotDock', () => {
    const aiMicro = readRepo('apps/web/src/components/AiCopilotMicro.tsx');
    const aiDock = readRepo('apps/web/src/components/AiCopilotDock.tsx');
    const webCss = readRepo('apps/web/src/index.css');

    for (const symbol of [
      'export function StatusLine',
      'export function ThoughtLine',
      'export function CallChip',
      'export function RefineFrame',
      'export function VoicePill',
      'export function PromptBar',
    ]) {
      expect(aiMicro).toContain(symbol);
    }

    expect(aiDock).toContain('<StatusLine');
    expect(aiDock).toContain('<ThoughtLine');
    expect(aiDock).toContain('<CallChip');
    expect(aiDock).toContain('<RefineFrame');
    expect(aiDock).toContain('<VoicePill');
    expect(aiDock).toContain('<PromptBar');

    // SlideCommit, PeekRating, and WarmTooltip integrated cleanly inside AI dock too
    expect(aiDock).toContain('<SlideCommit');
    expect(aiDock).toContain('<PeekRating');
    expect(aiDock).toContain('<WarmTooltip');

    for (const cls of [
      '.ai-status-line-item',
      '.ai-thought-shimmer',
      '.ai-call-chip-fill',
      '.ai-call-chip-shake',
      '.ai-refine-sweep',
      '.ai-voice-eq-bar',
      '.ai-prompt-bar',
    ]) {
      expect(webCss).toContain(cls);
    }
  });

  it('implements all 6 Workspace micro-interactions (BranchedMenu, WarmTooltip, HoldButton, PeekRating, SlideCommit, ScrubField) with zero AI-slop and ADR-015 safety', () => {
    const wsMicro = readRepo('apps/web/src/components/WorkspaceMicro.tsx');
    const webApp = readRepo('apps/web/src/App.tsx');
    const dashSrc = readRepo('apps/web/src/components/TeacherDashboardView.tsx');
    const gradeSrc = readRepo('apps/web/src/components/GradebookView.tsx');
    const liveSrc = readRepo('apps/web/src/components/AssessmentLiveView.tsx');
    const trashSrc = readRepo('apps/web/src/components/SmartTrashView.tsx');
    const aiMicro = readRepo('apps/web/src/components/AiCopilotMicro.tsx');
    const webCss = readRepo('apps/web/src/index.css');

    for (const symbol of [
      'export function BranchedMenu',
      'export function WarmTooltip',
      'export function HoldButton',
      'export function PeekRating',
      'export function SlideCommit',
      'export function ScrubField',
    ]) {
      expect(wsMicro).toContain(symbol);
    }

    expect(dashSrc).toContain('<BranchedMenu');
    expect(dashSrc).toContain('<WarmTooltip');
    expect(webApp).toContain('<WarmTooltip');
    expect(gradeSrc).toContain('<ScrubField');
    expect(gradeSrc).toContain('<PeekRating');
    expect(gradeSrc).toContain('<SlideCommit');
    expect(liveSrc).toContain('<ScrubField');
    expect(liveSrc).toContain('<HoldButton');
    expect(trashSrc).toContain('<HoldButton');

    for (const cls of [
      '.ws-branch-panel',
      '.ws-branch-node',
      '.ws-warm-tooltip',
      '.ws-hold-fill',
      '.ws-peek-item',
      '.ws-slide-track',
      '.ws-scrub-field',
    ]) {
      expect(webCss).toContain(cls);
    }

    const forbiddenColorRegex = /\b(?:bg|text|from|to|via)-(?:purple|indigo|violet|cyan)-\d{2,3}\b/;
    for (const src of [wsMicro, aiMicro, webCss]) {
      expect(src).not.toMatch(/[\u2013\u2014]/);
      expect(src).not.toContain('lenis');
      expect(src).not.toContain("'three'");
      expect(src).not.toContain('animate-ping');
      expect(src).not.toContain('blur-3xl');
      expect(forbiddenColorRegex.test(src)).toBe(false);
    }
  });
});

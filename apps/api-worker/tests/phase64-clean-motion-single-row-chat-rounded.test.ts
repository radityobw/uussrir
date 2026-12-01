import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const ROOT_DIR = path.resolve(import.meta.dirname, '../../..');
const readRepo = (relPath: string) => fs.readFileSync(path.join(ROOT_DIR, relPath), 'utf8');

describe('Phase 64 Gate: Clean Motion, Overall Fade Transitions, Single-Row Chatbot Controls & Rounded Cards', () => {
  it('removes CardNav, ScrollStack, and menu redundancy in apps/portfolio while enforcing rounded-2xl cards', () => {
    expect(fs.existsSync(path.join(ROOT_DIR, 'apps/portfolio/src/components/CardNav.tsx'))).toBe(false);
    expect(fs.existsSync(path.join(ROOT_DIR, 'apps/portfolio/src/components/ScrollStack.tsx'))).toBe(false);

    const portApp = readRepo('apps/portfolio/src/App.tsx');
    const portCss = readRepo('apps/portfolio/src/index.css');
    const portContent = readRepo('apps/portfolio/src/data/content.ts');

    for (const removed of ['CardNav', 'ScrollStack', 'cardNavOpen', '<BorderGlow']) {
      expect(portApp).not.toContain(removed);
    }
    expect(portCss).not.toContain('card-nav-panel');
    expect(portCss).not.toContain('scroll-stack-card');
    expect(portContent).not.toContain('menuLabel');

    // Every major card/modal in portfolio uses generous rounded corners
    expect(portApp).toContain('rounded-2xl border border-[#E2D9C8] bg-[#FFFFFF] p-7 text-center');
    expect(portApp).toContain('rounded-2xl border border-[#E2D9C8] bg-[#FFFFFF] p-7 sm:p-10');
    expect(portApp).toContain('rounded-2xl border border-[#E2D9C8]/80 bg-white p-5 text-left');
    expect(portApp).toContain('rounded-2xl border border-[#E2D9C8] bg-white p-6 shadow-xs');

    for (const src of [portApp, portCss, portContent]) {
      expect(src).not.toMatch(/[\u2013\u2014]/);
    }
  });

  it('replaces per-header workspace animations and redundant buttons with overall TabTransition fade in/out', () => {
    const webApp = readRepo('apps/web/src/App.tsx');
    const dashSrc = readRepo('apps/web/src/components/TeacherDashboardView.tsx');

    expect(webApp).toContain('<TabTransition activeKey={route}>');
    expect(webApp).toContain('tab-pane-enter');

    // Step 1 of TeacherDashboardView removes redundant third Dokumen Word button
    expect(dashSrc).not.toContain("onClick={() => onNavigate('/teacher/word')}\n                  className=\"cursor-pointer rounded-xl border border-[#E2D9C8] bg-white px-3.5 py-2 text-xs font-semibold text-[#0D3B66] hover:border-[#0D3B66]\"\n                >\n                  Dokumen Word");

    const workspaceFiles = [
      'apps/web/src/App.tsx',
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
    for (const rel of workspaceFiles) {
      const src = readRepo(rel);
      expect(src).not.toContain('<FadeContent');
      expect(src).not.toContain('<SplitText');
      expect(src).not.toContain('<ShinyText');
      expect(src).not.toContain('<RotatingText');
      expect(src).not.toContain('<BorderGlow');
      expect(src).not.toMatch(/[\u2013\u2014]/);
    }
  });

  it('aligns all PromptBar footer controls into a clean single horizontal row with rounded corners and zero jargon', () => {
    const aiMicro = readRepo('apps/web/src/components/AiCopilotMicro.tsx');
    const aiDock = readRepo('apps/web/src/components/AiCopilotDock.tsx');
    const calWidget = readRepo('apps/web/src/components/CalendarMonthWidget.tsx');
    const wordView = readRepo('apps/web/src/components/WordWorkspaceView.tsx');

    // Single-row flex-nowrap bar & compact h-7 w-7 controls
    expect(aiMicro).toContain('mt-2 flex flex-nowrap items-center justify-between gap-1.5 border-t border-[#F2EDE4] pt-2');
    expect(aiMicro).toContain('flex min-w-0 flex-1 flex-nowrap items-center gap-1');
    expect(aiMicro).toContain('h-7 w-7 shrink-0');

    // Rounded containers
    expect(calWidget).toContain('rounded-2xl bg-white p-6 text-center');
    expect(wordView).toContain('rounded-2xl border border-dashed border-[#C4B7A0] bg-white p-6 text-center');

    for (const src of [aiMicro, aiDock]) {
      expect(src).not.toMatch(/[\u2013\u2014]/);
    }
    expect(aiDock).not.toContain('Tier 0');
    expect(aiDock).not.toContain('Hybrid RAG');
    expect(aiDock).not.toContain('Command Palette');
  });
});

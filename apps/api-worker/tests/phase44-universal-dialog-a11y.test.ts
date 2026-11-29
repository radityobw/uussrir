import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

describe('Phase 44 Gate: Universal Dialog Escape/Backdrop Accessibility & Layman Copy Polish', () => {
  const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
  const readRepo = (rel: string) => fs.readFileSync(path.join(repoRoot, rel), 'utf8');

  it('provides a reusable useEscapeKey hook that listens for Escape and cleans up properly', () => {
    const hookSrc = readRepo('apps/web/src/lib/useEscapeKey.ts');

    expect(hookSrc).toContain('export function useEscapeKey');
    expect(hookSrc).toContain("event.key === 'Escape'");
    expect(hookSrc).toContain("window.addEventListener('keydown'");
    expect(hookSrc).toContain("window.removeEventListener('keydown'");
    expect(hookSrc).not.toMatch(/[\u2013\u2014]/);
  });

  it('ensures every component rendering role="dialog" supports Escape dismiss and upgrades all 7 workspace modals', () => {
    const componentsDir = path.join(repoRoot, 'apps', 'web', 'src', 'components');
    const componentFiles = fs.readdirSync(componentsDir).filter((f) => f.endsWith('.tsx'));

    for (const file of componentFiles) {
      const src = fs.readFileSync(path.join(componentsDir, file), 'utf8');
      if (src.includes('role="dialog"')) {
        expect(src, `${file} renders role="dialog" without useEscapeKey`).toContain('useEscapeKey(');
        expect(src, `${file} renders role="dialog" without backdrop dismiss`).toContain('e.target === e.currentTarget');
      }
    }

    const upgradedViews = [
      'AcademicCalendarPanel.tsx',
      'AssessmentLiveView.tsx',
      'FileExplorerKit.tsx',
      'FormsBuilderView.tsx',
      'GradebookView.tsx',
      'MaterialsVault.tsx',
      'RpmBuilderView.tsx',
      'StudentMaterialsView.tsx',
      'StudentsClassesView.tsx',
      'SmartTrashView.tsx',
      'WordWorkspaceView.tsx',
    ];

    for (const file of upgradedViews) {
      const src = fs.readFileSync(path.join(componentsDir, file), 'utf8');
      expect(src, `${file} should call useEscapeKey`).toContain('useEscapeKey(');
      expect(src, `${file} should dismiss on backdrop click`).toContain('e.target === e.currentTarget');
      expect(src, `${file} should contain zero Unicode dashes`).not.toMatch(/[\u2013\u2014]/);
    }

    const trashSrc = fs.readFileSync(path.join(componentsDir, 'SmartTrashView.tsx'), 'utf8');
    expect(trashSrc).toContain('role="dialog"');
    expect(trashSrc).toContain('aria-modal="true"');

    const calendarSrc = fs.readFileSync(path.join(componentsDir, 'AcademicCalendarPanel.tsx'), 'utf8');
    expect(calendarSrc).not.toContain('API key');
  });
});

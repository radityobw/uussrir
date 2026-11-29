import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

function collectSourceFiles(dir: string): string[] {
  const results: string[] = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...collectSourceFiles(full));
    } else if (/\.(ts|tsx)$/.test(entry.name)) {
      results.push(full);
    }
  }
  return results;
}

describe('Phase 42 Gate: Interactive Question Widgets & Activation WCAG AA, Zero Silent Catches, Direct Node Vitest', () => {
  const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
  const readRepo = (rel: string) => fs.readFileSync(path.join(repoRoot, rel), 'utf8');

  it('contains zero silent empty catches across all apps/web/src TypeScript files', () => {
    const webSrcDir = path.join(repoRoot, 'apps', 'web', 'src');
    const files = collectSourceFiles(webSrcDir);
    expect(files.length).toBeGreaterThan(10);

    const silentCatchRegex = /\.catch\(\(\)\s*=>\s*\{\s*\}\)|catch\s*\{\s*\}/;
    for (const filePath of files) {
      const content = fs.readFileSync(filePath, 'utf8');
      expect(content, `Unexpected silent empty catch in ${filePath}`).not.toMatch(silentCatchRegex);
    }
  });

  it('enforces WCAG 2.1 AA touch targets and 16px mobile inputs on InteractiveQuestionWidgets & StudentActivateView plus liveSyncWarning', () => {
    const widgetsSrc = readRepo('apps/web/src/components/InteractiveQuestionWidgets.tsx');
    const activateSrc = readRepo('apps/web/src/components/StudentActivateView.tsx');
    const liveSrc = readRepo('apps/web/src/components/AssessmentLiveView.tsx');

    expect(widgetsSrc).toContain('min-h-[44px]');
    expect(widgetsSrc).toContain('min-h-[48px]');
    expect(widgetsSrc).toContain('text-base sm:text-sm');
    expect(widgetsSrc).toContain('inline-flex items-center whitespace-nowrap rounded-full');

    expect(activateSrc).toContain('min-h-[44px]');
    expect(activateSrc).toContain('min-h-[48px]');
    expect(activateSrc).toContain('text-base sm:text-sm');

    expect(liveSrc).toContain('liveSyncWarning');
    expect(liveSrc).toContain('Menyambung ulang live...');
  });

  it('invokes vitest.mjs directly via node in verify_phase.ps1 and package.json without Unicode dashes', () => {
    const qaSrc = readRepo('.agents/skills/uussrir-phase-gate-qa/scripts/verify_phase.ps1');
    const pkgSrc = readRepo('package.json');
    const widgetsSrc = readRepo('apps/web/src/components/InteractiveQuestionWidgets.tsx');
    const activateSrc = readRepo('apps/web/src/components/StudentActivateView.tsx');
    const liveSrc = readRepo('apps/web/src/components/AssessmentLiveView.tsx');

    expect(qaSrc).toContain('vitest.mjs');
    expect(qaSrc).not.toContain('vitest.cmd');
    expect(pkgSrc).toContain('node node_modules/vitest/vitest.mjs');

    for (const src of [qaSrc, pkgSrc, widgetsSrc, activateSrc, liveSrc]) {
      expect(src).not.toMatch(/[\u2013\u2014]/);
    }
  });
});

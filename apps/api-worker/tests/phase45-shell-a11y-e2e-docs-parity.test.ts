import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

describe('Phase 45 Gate: Shell Dialog Accessibility, E2E Spec Sync & Operations Docs Parity', () => {
  const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
  const readRepo = (rel: string) => fs.readFileSync(path.join(repoRoot, rel), 'utf8');

  it('gives cmdOpen and mobile drawer Escape + backdrop dismiss in web App.tsx and backdrop dismiss in portfolio App.tsx', () => {
    const webApp = readRepo('apps/web/src/App.tsx');
    const portfolioApp = readRepo('apps/portfolio/src/App.tsx');

    expect(webApp).toContain('aria-label="Cari Menu Cepat"');
    expect(webApp).toContain('setMobileNavOpen(false);');
    expect(webApp).toContain('e.target === e.currentTarget');

    expect(portfolioApp).toContain('if (e.target === e.currentTarget) setPrivacyOpen(false);');
    expect(portfolioApp).toContain('if (e.target === e.currentTarget) setActivePublicMaterial(null);');
  });

  it('syncs Playwright E2E spec, README.md, and .env.example cleanly without Unicode dashes', () => {
    const e2eSrc = readRepo('tests/e2e/workspace.spec.ts');
    const readme = readRepo('README.md');
    const envExample = readRepo('.env.example');
    const webApp = readRepo('apps/web/src/App.tsx');
    const portfolioApp = readRepo('apps/portfolio/src/App.tsx');

    expect(e2eSrc).toContain('/teacher/word');
    expect(e2eSrc).toContain('1440');
    expect(e2eSrc).toContain("'Escape'");

    expect(readme).toContain('pnpm run qa');
    expect(readme).toContain('DEMO_STATE_FILE');
    expect(readme).toContain('20260802');
    expect(envExample).toContain('DEMO_STATE_FILE=');

    for (const src of [e2eSrc, readme, envExample, webApp, portfolioApp]) {
      expect(src).not.toMatch(/[\u2013\u2014]/);
    }
  });
});

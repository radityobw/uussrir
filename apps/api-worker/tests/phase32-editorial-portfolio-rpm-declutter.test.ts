import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

describe('Phase 32 Gate: Editorial Portfolio Redesign & Decluttered Rencana Ajar (RPM + Word)', () => {
  const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
  const readRepo = (rel: string) => fs.readFileSync(path.join(repoRoot, rel), 'utf8');

  it('removes AI-slop pills, drag-hint badge, pattern clutter, and poetic buzzwords from apps/portfolio while preserving routes and 3D emblem', () => {
    const logoStage = readRepo('apps/portfolio/src/components/Logo3DStage.tsx');
    const contentTs = readRepo('apps/portfolio/src/data/content.ts');
    const portfolioApp = readRepo('apps/portfolio/src/App.tsx');
    const portfolioCss = readRepo('apps/portfolio/src/index.css');

    // Removed AI-slop artifacts and copy
    expect(logoStage).not.toContain('dragHint');
    expect(contentTs).not.toContain('Geser emblem 3D untuk memutar');
    expect(contentTs).not.toContain('Buku Terbuka: Literasi Berkelanjutan');
    expect(contentTs).not.toContain('Open Book: Lifelong Literacy');
    expect(contentTs).not.toContain('25+ Years of Inspiring Learning');
    expect(portfolioCss).not.toContain('seigaiha-pattern');
    expect(portfolioApp).not.toContain('seigaiha-pattern');
    expect(portfolioApp).not.toContain('CheckCircle2');
    expect(portfolioApp).not.toContain('backdrop-blur-md');

    // Preserved real identity, 3D stage, and required redirects/privacy
    expect(contentTs).toContain('SMP Negeri 4 Kota Serang');
    expect(contentTs).not.toMatch(/\bNIP\b/);
    expect(portfolioApp).toContain('Logo3DStage');
    expect(portfolioApp).toContain("'/join'");
    expect(portfolioApp).toContain("'/login'");
    expect(portfolioApp).toContain("'/s/'");
    expect(portfolioApp).toContain("'/privacy'");

    for (const src of [logoStage, contentTs, portfolioApp, portfolioCss]) {
      expect(src).not.toMatch(/[\u2013\u2014]/);
    }
  });

  it('declutters RpmBuilderView into 3 focused tabs plus Arsip & Referensi dropdown and Dokumen Word handoff', () => {
    const rpmSrc = readRepo('apps/web/src/components/RpmBuilderView.tsx');

    expect(rpmSrc).toContain('showMoreTabs');
    expect(rpmSrc).toContain('Arsip & Referensi');
    expect(rpmSrc).toContain('showRpmOptions');
    expect(rpmSrc).toContain('Kalender Akademik (1 Tahun)');
    expect(rpmSrc).toContain('Susun RPM');
    expect(rpmSrc).toContain('LKM (Lembar Kerja)');
    expect(rpmSrc).toContain('Buka di Dokumen Word');
    expect(rpmSrc).not.toContain('Pengolah Kata (Mode Word)');
    expect(rpmSrc).toContain('Format &amp; Susunan Bagian RPM (Modular)');
    expect(rpmSrc).not.toContain('Sparkles');
    expect(rpmSrc).not.toMatch(/[\u2013\u2014]/);
  });

  it('streamlines WordProcessorEditor ribbon and keeps Panel Navigasi collapsed by default above the paper fold', () => {
    const wordSrc = readRepo('apps/web/src/components/WordProcessorEditor.tsx');

    expect(wordSrc).toContain('const [showOutline, setShowOutline] = useState(false);');
    expect(wordSrc).toContain("const [openColorMenu, setOpenColorMenu] = useState<null | 'text' | 'highlight'>(null);");
    expect(wordSrc).toContain('Panel Navigasi');
    expect(wordSrc).toContain('Warna Teks');
    expect(wordSrc).toContain('Sorot');
    expect(wordSrc).not.toMatch(/[\u2013\u2014]/);
  });
});

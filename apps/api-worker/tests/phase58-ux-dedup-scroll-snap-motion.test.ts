import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

describe('Phase 58 Gate: UI Redundancy Removal, Smooth Section Snap & ReactBits Motion', () => {
  const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
  const readRepo = (relPath: string) => fs.readFileSync(path.join(repoRoot, relPath), 'utf8');

  it('removes duplicate Mode Word tab from RpmBuilderView and routes handoffs cleanly to /teacher/word', () => {
    const rpmSrc = readRepo('apps/web/src/components/RpmBuilderView.tsx');
    const wsSrc = readRepo('apps/web/src/components/WorksheetBuilderPanel.tsx');
    const wordSrc = readRepo('apps/web/src/components/WordWorkspaceView.tsx');

    expect(rpmSrc).not.toContain('Pengolah Kata (Mode Word)');
    expect(rpmSrc).not.toContain('<WordProcessorEditor');
    expect(rpmSrc).toContain('uussrir_word_handoff');
    expect(rpmSrc).toContain('Buka di Dokumen Word');
    expect(rpmSrc).toContain('-- Pilih RPM Tersimpan --');
    expect(rpmSrc).toContain('<OfflineReconnectBanner');

    expect(wsSrc).toContain('Edit LKM di Dokumen Word');
    expect(wsSrc).not.toContain('Edit LKM di Mode MS Word');

    expect(wordSrc).toContain('uussrir_word_handoff');
    expect(wordSrc).toContain('<OfflineReconnectBanner');
    expect(wordSrc).not.toContain('Dokumen Word (Semua Jenis Naskah)');
  });

  it('eliminates duplicate mobile hamburger, shared sidebar icons, and redundant dashboard/student pills', () => {
    const webApp = readRepo('apps/web/src/App.tsx');
    const dashSrc = readRepo('apps/web/src/components/TeacherDashboardView.tsx');
    const matSrc = readRepo('apps/web/src/components/MaterialsVault.tsx');

    // Only one Menu icon in the teacher workspace shell (the bottom nav "Lainnya" button)
    expect(webApp.match(/<Menu\b/g)?.length ?? 0).toBe(1);
    expect(webApp).toContain('hidden shrink-0 cursor-pointer rounded-lg p-1.5 text-[#0D3B66] hover:bg-[#F2EDE4] md:inline-flex');
    expect(webApp).toContain('<PanelLeftClose');
    expect(webApp).toContain('<PanelLeftOpen');
    expect(webApp).toContain("route: '/teacher/word', icon: FileText");
    expect(webApp).toContain("route: '/teacher/forms', icon: ClipboardList");
    expect(webApp).toContain('<RpmBuilderView onOpenWordStudio={() => navigate(\'/teacher/word\')} />');

    // Student dashboard header already renders displayName + NIS; welcome card shouldn't duplicate them
    expect(webApp).not.toContain('Akun: {displayName}');
    expect(webApp).not.toContain('Buka Materi Kelas');

    // Teacher dashboard welcome banner no longer repeats Kuis/RPM CTA buttons
    expect(dashSrc).not.toContain('Mulai Kuis di Kelas');
    expect(dashSrc).not.toContain('Susun RPM Baru');
    expect(dashSrc).not.toContain('KeyRound');
    expect(dashSrc).toContain('<CountUpMetric');

    expect(matSrc).not.toContain("'Tersambung'");
  });

  it('implements willyoufindus-style smooth section snap and ReactBits editorial primitives in apps/portfolio while preserving ADR-015', () => {
    const snapHook = readRepo('apps/portfolio/src/hooks/useSmoothSectionSnap.ts');
    const rbMotion = readRepo('apps/portfolio/src/components/ReactBitsMotion.tsx');
    const portApp = readRepo('apps/portfolio/src/App.tsx');
    const portContent = readRepo('apps/portfolio/src/data/content.ts');
    const portCss = readRepo('apps/portfolio/src/index.css');
    const webMicro = readRepo('apps/web/src/components/MotionMicro.tsx');
    const webApp = readRepo('apps/web/src/App.tsx');

    expect(snapHook).toContain('easeInOutCubic');
    expect(snapHook).toContain('.snap-section');
    expect(snapHook).toContain('glideToElement');
    expect(snapHook).toContain('stepSection');
    expect(snapHook).toContain('lenisRef');
    expect(snapHook).toContain('ArrowDown');
    expect(snapHook).toContain('PageDown');

    expect(rbMotion).toContain('export function BlurText');
    expect(rbMotion).toContain('export function CountUp');
    expect(rbMotion).toContain('export function SpotlightCard');
    expect(rbMotion).toContain('export function Magnet');
    expect(rbMotion).toContain('export function AnimatedContent');
    expect(rbMotion).toContain('prefers-reduced-motion: reduce');

    expect(portApp).toContain('useSmoothSectionSnap(');
    expect(portApp).toContain('glideToElement(');
    expect(portApp).toContain('snap-section');
    expect(portApp).toContain('FadeContent');
    expect(rbMotion).toContain('export function SplitText');
    expect(rbMotion).toContain('export function FadeContent');
    expect(portApp).toContain('SpotlightCard');
    expect(portApp).toContain('Magnet');
    expect(portApp).toContain('CountUp');
    expect(portApp).toContain('https://stg-app.uussrir.my.id');
    expect(portApp).not.toContain('{t.nav.joinRoom}');
    expect(portApp).not.toContain('enterTeacher');
    expect(portApp).not.toContain('studentPortal');
    expect(portContent).toContain('enterWorkspace');

    expect(portCss).toContain('.snap-section');
    expect(portCss).toContain('.blur-word');
    expect(portCss).toContain('.spotlight-card');

    // ADR-015 isolation + anti-slop guardrails
    expect(webMicro).toContain('CountUpMetric');
    expect(webMicro).not.toContain('lenis');
    expect(webMicro).not.toContain('three');
    expect(webApp).not.toContain('lenis');
    expect(webApp).not.toContain('three');

    const forbiddenColorRegex = /\b(?:bg|text|from|to|via)-(?:purple|indigo|violet|cyan)-\d{2,3}\b/;
    for (const src of [snapHook, rbMotion, portApp, portContent, portCss, webMicro, webApp]) {
      expect(src).not.toMatch(/[\u2013\u2014]/);
      expect(forbiddenColorRegex.test(src)).toBe(false);
    }
  });
});

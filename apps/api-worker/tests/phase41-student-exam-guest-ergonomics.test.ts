import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

describe('Phase 41 Gate: Student Portal, Exam Runner & Public Guest Form WCAG 2.1 AA Ergonomics', () => {
  const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
  const readRepo = (rel: string) => fs.readFileSync(path.join(repoRoot, rel), 'utf8');

  it('hardens ExamRunnerView with offline resilience, 44px touch targets, 16px mobile inputs, and zero empty catches', () => {
    const examSrc = readRepo('apps/web/src/components/ExamRunnerView.tsx');

    expect(examSrc).not.toMatch(/\.catch\(\(\)\s*=>\s*\{\s*\}\)/);
    expect(examSrc).toContain('networkWarning');
    expect(examSrc).toContain("window.addEventListener('online'");
    expect(examSrc).toContain("window.addEventListener('offline'");
    expect(examSrc).toContain('min-h-[44px]');
    expect(examSrc).toContain('text-base sm:text-sm');
    expect(examSrc).toContain('checkPracticeQuestionApi');
    expect(examSrc).toContain('Periksa Jawaban');
    expect(examSrc).not.toMatch(/[\u2013\u2014]/);
  });

  it('upgrades Student Dashboard reconnect, grade/announcement empty states, layman login copy, and real Join errors in App.tsx', () => {
    const appSrc = readRepo('apps/web/src/App.tsx');

    expect(appSrc).toContain('Masuk ke Portal Siswa');
    expect(appSrc).toContain('Coba Sambung Ulang');
    expect(appSrc).toContain('Belum ada nilai resmi yang dibagikan oleh Ibu Uus saat ini.');
    expect(appSrc).toContain('Belum ada pengumuman kelas terbaru dari Ibu Uus.');
    expect(appSrc).not.toContain('dev:api');
    expect(appSrc).toContain('err instanceof ApiProblemError');
    expect(appSrc).toContain('min-h-[48px]');
    expect(appSrc).not.toMatch(/[\u2013\u2014]/);
  });

  it('adds loading, double-submit guard, and 44px WCAG mobile targets to PublicFormRunner while preserving stepper', () => {
    const formSrc = readRepo('apps/web/src/components/PublicFormRunner.tsx');

    expect(formSrc).toContain('Memuat formulir...');
    expect(formSrc).toContain('submitting');
    expect(formSrc).toContain('Mengirim...');
    expect(formSrc).toContain('min-h-[44px]');
    expect(formSrc).toContain('text-base sm:text-sm');
    expect(formSrc).toContain('handleNextSection');
    expect(formSrc).toContain('Bagian');
    expect(formSrc).not.toMatch(/[\u2013\u2014]/);
  });
});

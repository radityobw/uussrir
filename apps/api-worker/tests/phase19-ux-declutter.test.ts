import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

describe('Phase 19 Gate: Calm Senior-Educator UI/UX Declutter & Progressive Disclosure', () => {
  const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
  const readWeb = (relPath: string) => fs.readFileSync(path.join(repoRoot, 'apps', 'web', 'src', relPath), 'utf8');

  it('keeps shell navigation clear with Pengaturan Akun, live search menu, and single Asisten AI toggle', () => {
    const appTsx = readWeb('App.tsx');
    expect(appTsx).toContain("label: 'Pengaturan Akun'");
    expect(appTsx).toContain("'/teacher/settings': 'Pengaturan Akun & Keamanan'");
    expect(appTsx).toContain('cmdQuery');
    expect(appTsx).toContain('Ketik menu yang dicari');
    expect(appTsx).not.toContain('<kbd className="font-mono-code hidden');

    const dashboardTsx = readWeb('components/TeacherDashboardView.tsx');
    expect(dashboardTsx).toContain('Selamat mengajar, Ibu Uus');
    expect(dashboardTsx).toContain('Alur Mengajar Hari Ini');
    expect(dashboardTsx).toContain('Ringkasan Ruang Kerja');
    expect(dashboardTsx).not.toContain('Pilih menu sesuai kebutuhan hari ini');
  });

  it('enforces tabbed clarity and progressive disclosure across Settings, Gradebook, Quizzes, Forms, and Students', () => {
    const settingsTsx = readWeb('components/AccountSettingsView.tsx');
    expect(settingsTsx).toContain('Keamanan &amp; Sandi');
    expect(settingsTsx).toContain('Catatan Offline');
    expect(settingsTsx).toContain('Asisten AI &amp; Riwayat');
    expect(settingsTsx).not.toContain('Verifikasi Akun Ganda');

    const gradesTsx = readWeb('components/GradebookView.tsx');
    expect(gradesTsx).toContain('Rekap Nilai');
    expect(gradesTsx).toContain('Koreksi Foto &amp; Suara');
    expect(gradesTsx).toContain('Bantu Koreksi Esai');
    expect(gradesTsx).toContain('Cari nama siswa, kelas, atau tugas...');

    const quizzesTsx = readWeb('components/AssessmentLiveView.tsx');
    expect(quizzesTsx).toContain('useState(false)');
    expect(quizzesTsx).toContain('showCreatePanel');

    const formsTsx = readWeb('components/FormsBuilderView.tsx');
    expect(formsTsx).toContain('useState(false)');
    expect(formsTsx).toContain('showCreateForm');

    const studentsTsx = readWeb('components/StudentsClassesView.tsx');
    expect(studentsTsx).toContain('useState(false)');
    expect(studentsTsx).toContain('manageStudent');
    expect(studentsTsx).toContain('Kelola Data Siswa');
    expect(studentsTsx).toContain('Cari nama atau NIS siswa...');
  });
});

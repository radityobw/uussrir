import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const ROOT_DIR = path.resolve(import.meta.dirname, '../../..');

describe('Phase 57: Production Auth Route Guards & Removal of Demo Shortcuts', () => {
  it('removes Lihat Ruang Guru, Lihat Portal Siswa, and unauthenticated demo fallbacks from App.tsx', () => {
    const appTsx = fs.readFileSync(path.join(ROOT_DIR, 'apps', 'web', 'src', 'App.tsx'), 'utf8');
    expect(appTsx).not.toContain('Lihat Ruang Guru');
    expect(appTsx).not.toContain('Lihat Portal Siswa');
    expect(appTsx).not.toContain('placeholder="849217"');
    expect(appTsx).not.toContain('Pratinjau Kuis Live PIN');
    expect(appTsx).not.toContain("fullName: 'Siti Aminah'");
    expect(appTsx).toContain('getAuthMeApi()');
    expect(appTsx).toContain("authUser?.role === 'owner'");
    expect(appTsx).toContain('uussrir:auth-expired');
    expect(appTsx).toContain('https://stg.uussrir.my.id/');
  });

  it('dispatches uussrir:auth-expired on 401 and adapts staging links in api.ts', () => {
    const apiTs = fs.readFileSync(path.join(ROOT_DIR, 'apps', 'web', 'src', 'lib', 'api.ts'), 'utf8');
    expect(apiTs).toContain("new CustomEvent('uussrir:auth-expired')");
    expect(apiTs).toContain('stg-app.uussrir.my.id');
    expect(apiTs).toContain('https://stg.uussrir.my.id');
  });

  it('does not fall back to hardcoded demo PIN 849217 on classroom projector view', () => {
    const assessTsx = fs.readFileSync(
      path.join(ROOT_DIR, 'apps', 'web', 'src', 'components', 'AssessmentLiveView.tsx'),
      'utf8'
    );
    expect(assessTsx).not.toContain("activeSession?.roomPin ?? '849217'");
  });
});

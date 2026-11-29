import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

describe('Phase 37 Gate: Optimal Fast QA Gates Configuration & Security Preservation', () => {
  const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
  const readRepo = (rel: string) => fs.readFileSync(path.join(repoRoot, rel), 'utf8');

  it('configures threaded Vitest, cached demo seed hashes, and VITEST-only fast scrypt while keeping production N=16384', () => {
    const vitestCfg = readRepo('apps/api-worker/vitest.config.ts');
    const cryptoSrc = readRepo('packages/validators/src/crypto.ts');
    const seedSrc = readRepo('apps/api-worker/src/store/seed-demo.ts');

    expect(vitestCfg).toContain("pool: 'threads'");
    expect(vitestCfg).toContain('fileParallelism: true');
    expect(cryptoSrc).toContain("process.env.VITEST === 'true' ? 1024 : 16384");
    expect(cryptoSrc).toContain('16384');
    expect(seedSrc).toContain('demoPasswordHashCache');
    expect(seedSrc).toContain('getCachedDemoHash');
  });

  it('uses parallel SHA-256 local-cached Node build runner, single-pass check_ai_slop.ps1, and timed verify_phase.ps1', () => {
    const runnerSrc = readRepo('scripts/run-qa-build.mjs');
    const pkgSrc = readRepo('package.json');
    const slopSrc = readRepo('.agents/skills/anti-ai-slop-editorial/scripts/check_ai_slop.ps1');
    const qaSrc = readRepo('.agents/skills/uussrir-phase-gate-qa/scripts/verify_phase.ps1');

    expect(runnerSrc).toContain('Promise.all');
    expect(runnerSrc).toContain("createHash('sha256')");
    expect(runnerSrc).toContain('local-build-cache.json');
    expect(pkgSrc).toContain('"build": "node scripts/run-qa-build.mjs build"');
    expect(pkgSrc).toContain('"typecheck": "node scripts/run-qa-build.mjs typecheck"');
    expect(pkgSrc).toContain('"qa":');
    expect(slopSrc).toContain('$contentCache');
    expect(slopSrc).toContain('ReadAllText');
    expect(qaSrc).toContain('Stopwatch');
    expect(qaSrc).toContain('ALL PHASE GATE CHECKS PASSED');
    expect(runnerSrc).not.toMatch(/[\u2013\u2014]/);
    expect(slopSrc).not.toMatch(/[\u2013\u2014]/);
    expect(qaSrc).not.toMatch(/[\u2013\u2014]/);
  });
});

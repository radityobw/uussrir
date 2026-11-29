import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { stripUnsafeClientHtml } from '../../web/src/lib/word-html-sanitize.js';

const ROOT_DIR = path.resolve(import.meta.dirname, '../../..');

function collectFilesRecursive(dir: string, exts: string[]): string[] {
  const results: string[] = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.name === 'node_modules' || entry.name === 'dist' || entry.name === '.git') continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...collectFilesRecursive(full, exts));
    } else if (exts.some((ext) => entry.name.endsWith(ext))) {
      results.push(full);
    }
  }
  return results;
}

describe('Phase 46: Audit Log Translation Parity, Word Editor Client XSS Hardening & Monorepo Hygiene', () => {
  it('translates 100% of API and AI Copilot audit actions into jargon-free Indonesian and guards async settings handlers', () => {
    const apiSrcDir = path.join(ROOT_DIR, 'apps', 'api-worker', 'src');
    const apiFiles = collectFilesRecursive(apiSrcDir, ['.ts']);
    const discoveredActions = new Set<string>();

    for (const file of apiFiles) {
      const content = fs.readFileSync(file, 'utf8');
      for (const m of content.matchAll(/\baction:\s*'([A-Z0-9_]+)'/g)) {
        discoveredActions.add(m[1]);
      }
      for (const m of content.matchAll(/\blogMutationAudit\(\s*'([A-Z0-9_]+)'/g)) {
        discoveredActions.add(m[1]);
      }
      for (const m of content.matchAll(/\blogTier2\(\s*'([A-Z0-9_]+)'/g)) {
        discoveredActions.add(m[1]);
      }
    }

    expect(discoveredActions.size).toBeGreaterThanOrEqual(75);

    const settingsPath = path.join(ROOT_DIR, 'apps', 'web', 'src', 'components', 'AccountSettingsView.tsx');
    const settingsSrc = fs.readFileSync(settingsPath, 'utf8');
    expect(settingsSrc).toContain('export function translateAuditAction(');

    const fnStart = settingsSrc.indexOf('export function translateAuditAction(');
    const fnEnd = settingsSrc.indexOf('\nfunction getDraftTypeLabel(', fnStart);
    expect(fnStart).toBeGreaterThan(-1);
    expect(fnEnd).toBeGreaterThan(fnStart);
    const translatorBlock = settingsSrc.slice(fnStart, fnEnd);

    const missingActions: string[] = [];
    for (const action of discoveredActions) {
      if (!translatorBlock.includes(`case '${action}':`)) {
        missingActions.push(action);
      }
    }
    expect(missingActions).toEqual([]);

    const returnLines = Array.from(translatorBlock.matchAll(/return\s+'([^']+)';/g)).map((m) => m[1]);
    expect(returnLines.length).toBeGreaterThanOrEqual(75);
    for (const label of returnLines) {
      expect(label).not.toMatch(/\b(Tier\s*[0-3]|BYOK|SQL|RAG|DAG|M0[1-9])\b/i);
    }

    const deleteProviderIdx = settingsSrc.indexOf('const handleDeleteAiProvider =');
    const deleteProviderEnd = settingsSrc.indexOf('useEffect(() => {', deleteProviderIdx);
    const deleteProviderBlock = settingsSrc.slice(deleteProviderIdx, deleteProviderEnd);
    expect(deleteProviderBlock).toContain('try {');
    expect(deleteProviderBlock).toContain('setErrorMsg(');

    const resolveConflictIdx = settingsSrc.indexOf('const handleResolveConflict =');
    const resolveConflictEnd = settingsSrc.indexOf('const handleWipeDrafts =', resolveConflictIdx);
    const resolveConflictBlock = settingsSrc.slice(resolveConflictIdx, resolveConflictEnd);
    expect(resolveConflictBlock).toContain('try {');
    expect(resolveConflictBlock).toContain('setErrorMsg(');
  });

  it('hardens WordProcessorEditor client sanitizer against obfuscated XSS while preserving rich Word formatting', () => {
    const malicious = [
      '<h1>Rencana Ajar Kelas 8</h1>',
      '<script>alert(1)</script>',
      '<svg onload="alert(2)"><circle cx="5" cy="5" r="5" /></svg>',
      '<iframe srcdoc="<script>alert(3)</script>"></iframe>',
      '<meta http-equiv="refresh" content="0;url=https://evil.example">',
      '<base href="https://evil.example/">',
      '<a href="java\tscript:alert(4)">Klik A</a>',
      '<a href="java&#x09;script:alert(44)">Klik A2</a>',
      '<a href="vbscript:msgbox(5)">Klik B</a>',
      '<img src="data:text/html,<script>alert(6)</script>" alt="BadImg" />',
      '<p style="color: #0D3B66; background-image: url(https://evil.example/x); width: expression(alert(7)); text-align: center;">Paragraf Aman</p>',
      '<hr data-page-break="1" />',
      '<table style="width: 100%; border-collapse: collapse;"><tbody><tr><th colspan="2">Judul</th></tr></tbody></table>',
      '<img src="/assets/logo.png" alt="Logo Sekolah" />',
      '<img src="/api/v1/local-storage/rpm-img.png" alt="Lampiran" />',
      '<a href="https://uussrir.my.id">Portofolio Resmi</a>',
    ].join('\n');

    const cleaned = stripUnsafeClientHtml(malicious);
    const lower = cleaned.toLowerCase();

    expect(lower).not.toContain('<script');
    expect(lower).not.toContain('<svg');
    expect(lower).not.toContain('<iframe');
    expect(lower).not.toContain('<meta');
    expect(lower).not.toContain('<base');
    expect(lower).not.toContain('onload=');
    expect(lower).not.toContain('srcdoc');
    expect(lower).not.toContain('javascript:');
    expect(lower).not.toContain('vbscript:');
    expect(lower).not.toContain('data:text/html');
    expect(lower).not.toContain('expression(');
    expect(lower).not.toContain('url(');

    expect(cleaned).toContain('<h1>Rencana Ajar Kelas 8</h1>');
    expect(cleaned).toContain('color: #0D3B66');
    expect(cleaned).toContain('text-align: center');
    expect(cleaned).toContain('data-page-break="1"');
    expect(cleaned).toContain('<th colspan="2">Judul</th>');
    expect(cleaned).toContain('src="/assets/logo.png"');
    expect(cleaned).toContain('src="/api/v1/local-storage/rpm-img.png"');
    expect(cleaned).toContain('href="https://uussrir.my.id"');

    const editorPath = path.join(ROOT_DIR, 'apps', 'web', 'src', 'components', 'WordProcessorEditor.tsx');
    const editorSrc = fs.readFileSync(editorPath, 'utf8');
    expect(editorSrc).toContain("from '../lib/word-html-sanitize'");
    expect(editorSrc).toContain('stripUnsafeClientHtml(content.richDocumentHtml)');
    expect(editorSrc).toContain('stripUnsafeClientHtml(res.html)');
  });

  it('maintains single monorepo root pnpm-lock.yaml with no orphaned nested lockfiles', () => {
    expect(fs.existsSync(path.join(ROOT_DIR, 'pnpm-lock.yaml'))).toBe(true);

    const nestedLockfiles: string[] = [];
    for (const zone of ['apps', 'packages']) {
      const zoneDir = path.join(ROOT_DIR, zone);
      for (const entry of fs.readdirSync(zoneDir, { withFileTypes: true })) {
        if (!entry.isDirectory()) continue;
        const candidate = path.join(zoneDir, entry.name, 'pnpm-lock.yaml');
        if (fs.existsSync(candidate)) {
          nestedLockfiles.push(candidate);
        }
      }
    }
    expect(nestedLockfiles).toEqual([]);
  });
});

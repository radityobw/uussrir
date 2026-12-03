import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', '..');

function collectTsFiles(dir: string): string[] {
  if (!fs.existsSync(dir)) return [];
  const results: string[] = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...collectTsFiles(full));
    } else if (entry.isFile() && /\.(ts|tsx)$/.test(entry.name)) {
      results.push(full);
    }
  }
  return results;
}

describe('Phase 78 Gate: Custom Toast/Dialog Host & Lag-Free Forms CRUD', () => {
  it('removes every native window.alert/confirm/prompt call across web and portfolio frontends', () => {
    const webFiles = collectTsFiles(path.join(repoRoot, 'apps', 'web', 'src'));
    const portfolioFiles = collectTsFiles(path.join(repoRoot, 'apps', 'portfolio', 'src'));
    const nativeCallRx = /(?:window\.)?(?:prompt|confirm|alert)\s*\(/;

    for (const filePath of [...webFiles, ...portfolioFiles]) {
      const content = fs.readFileSync(filePath, 'utf8');
      const rel = path.relative(repoRoot, filePath);
      expect(content, `${rel} still contains a native browser dialog call`).not.toMatch(nativeCallRx);
    }
  });

  it('provides an imperative workspace feedback bus, accessible portal host, and mounts it in main.tsx', () => {
    const busPath = path.join(repoRoot, 'apps', 'web', 'src', 'lib', 'workspace-feedback.ts');
    const hostPath = path.join(repoRoot, 'apps', 'web', 'src', 'components', 'WorkspaceFeedbackHost.tsx');
    const mainPath = path.join(repoRoot, 'apps', 'web', 'src', 'main.tsx');

    const busSrc = fs.readFileSync(busPath, 'utf8');
    expect(busSrc).toContain('export function showToast');
    expect(busSrc).toContain('export function dismissToast');
    expect(busSrc).toContain('export function openConfirmDialog');
    expect(busSrc).toContain('export function openPromptDialog');

    const hostSrc = fs.readFileSync(hostPath, 'utf8');
    expect(hostSrc).toContain('createPortal(');
    expect(hostSrc).toContain('role="dialog"');
    expect(hostSrc).toContain('aria-modal="true"');
    expect(hostSrc).toContain('useEscapeKey(');
    expect(hostSrc).toContain('e.target === e.currentTarget');
    expect(hostSrc).not.toMatch(/[\u2013\u2014]/);

    const mainSrc = fs.readFileSync(mainPath, 'utf8');
    expect(mainSrc).toContain('<WorkspaceFeedbackHost />');
  });

  it('prevents fixed-positioning trap on .tab-pane-enter and eliminates Forms CRUD menu/editor lag', () => {
    const cssPath = path.join(repoRoot, 'apps', 'web', 'src', 'index.css');
    const cssSrc = fs.readFileSync(cssPath, 'utf8');
    expect(cssSrc).toContain('.tab-pane-enter');
    expect(cssSrc).toContain('animation: tabPaneEnter 200ms cubic-bezier(0.22, 1, 0.36, 1) backwards;');
    expect(cssSrc).toContain('transform: none;');
    expect(cssSrc).toContain('.ws-toast-enter');
    expect(cssSrc).toContain('.ws-dialog-enter');

    const formsPath = path.join(repoRoot, 'apps', 'web', 'src', 'components', 'FormsBuilderView.tsx');
    const formsSrc = fs.readFileSync(formsPath, 'utf8');
    expect(formsSrc).toContain('createPortal(');
    expect(formsSrc).toContain('editorContainerRef.current?.scrollIntoView');
    expect(formsSrc).toContain('if (!isActive)');
    expect(formsSrc).toContain('openConfirmDialog');
    expect(formsSrc).toContain('openPromptDialog');
    expect(formsSrc).toContain('showToast');
    expect(formsSrc).toContain('<span>Pindahkan</span>');
    expect(formsSrc).not.toMatch(/[\u2013\u2014]/);

    const explorerPath = path.join(repoRoot, 'apps', 'web', 'src', 'components', 'FileExplorerKit.tsx');
    const explorerSrc = fs.readFileSync(explorerPath, 'utf8');
    expect(explorerSrc).toContain('createPortal(');
    expect(explorerSrc).toContain('folderMenuRef');
  });
});

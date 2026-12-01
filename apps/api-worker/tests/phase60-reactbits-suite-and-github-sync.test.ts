import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const ROOT_DIR = path.resolve(import.meta.dirname, '../../..');
const readRepo = (relPath: string) => fs.readFileSync(path.join(ROOT_DIR, relPath), 'utf8');

describe('Phase 60 Gate: Complete ReactBits Suite, ScrollStack, CardNav & GitHub Deploy Sync Policy', () => {
  it('loads variable weight axes for Inter, JetBrains Mono, and Lora in both frontends', () => {
    const portHtml = readRepo('apps/portfolio/index.html');
    const webHtml = readRepo('apps/web/index.html');

    for (const html of [portHtml, webHtml]) {
      expect(html).toContain('Inter:wght@300..800');
      expect(html).toContain('JetBrains+Mono:wght@400..700');
      expect(html).toContain('Lora:ital,wght@0,400..700;1,400..600');
    }
  });

  it('implements clean ReactBits motion primitives in apps/portfolio without CardNav/ScrollStack clutter or AI-slop', () => {
    const rbMotion = readRepo('apps/portfolio/src/components/ReactBitsMotion.tsx');
    const portApp = readRepo('apps/portfolio/src/App.tsx');
    const portCss = readRepo('apps/portfolio/src/index.css');
    const portContent = readRepo('apps/portfolio/src/data/content.ts');

    for (const symbol of [
      'export function BlurText',
      'export function SplitText',
      'export function FadeContent',
      'export function RotatingText',
      'export function CountUp',
      'export function ScrollReveal',
      'export function ShinyText',
      'export function SpotlightCard',
      'export function BorderGlow',
      'export function Magnet',
      'export function AnimatedContent',
    ]) {
      expect(rbMotion).toContain(symbol);
    }

    expect(fs.existsSync(path.join(ROOT_DIR, 'apps/portfolio/src/components/CardNav.tsx'))).toBe(false);
    expect(fs.existsSync(path.join(ROOT_DIR, 'apps/portfolio/src/components/ScrollStack.tsx'))).toBe(false);

    expect(portApp).not.toContain('CardNav');
    expect(portApp).not.toContain('ScrollStack');
    expect(portApp).toContain('<RotatingText');
    expect(portApp).toContain('<ScrollReveal');
    expect(portApp).toContain('<ShinyText');
    expect(portApp).toContain('<SpotlightCard');
    expect(portApp).toContain('<CountUp');
    expect(portApp).toContain('<FadeContent');
    expect(portContent).toContain('rotatingPillars');

    expect(portCss).toContain('.shiny-text');
    expect(portCss).toContain('.rotating-text-item');
    expect(portCss).toContain('.scroll-reveal-word');
    expect(portCss).not.toContain('.card-nav-panel');
    expect(portCss).not.toContain('.scroll-stack-card');

    // Guard against AI-slop / phase32 forbidden patterns
    expect(portApp).not.toContain('backdrop-blur-md');
    expect(portApp).not.toContain('CheckCircle2');
    const forbiddenColorRegex = /\b(?:bg|text|from|to|via)-(?:purple|indigo|violet|cyan)-\d{2,3}\b/;
    for (const src of [rbMotion, portApp, portCss, portContent]) {
      expect(src).not.toMatch(/[\u2013\u2014]/);
      expect(forbiddenColorRegex.test(src)).toBe(false);
    }
  });

  it('implements calm overall transition in apps/web with ADR-015 isolation and documents GitHub deploy sync rule in AGENTS.md', () => {
    const webMicro = readRepo('apps/web/src/components/MotionMicro.tsx');
    const webApp = readRepo('apps/web/src/App.tsx');
    const webDash = readRepo('apps/web/src/components/TeacherDashboardView.tsx');
    const webCss = readRepo('apps/web/src/index.css');
    const examSrc = readRepo('apps/web/src/components/ExamRunnerView.tsx');
    const agentsMd = readRepo('AGENTS.md');

    for (const symbol of [
      'export function CountUpMetric',
      'export function SplitText',
      'export function FadeContent',
      'export function RotatingText',
      'export function ShinyText',
      'export function SpotlightCard',
      'export function BorderGlow',
      'export function TabTransition',
    ]) {
      expect(webMicro).toContain(symbol);
    }

    expect(webMicro).not.toContain('lenis');
    expect(webMicro).not.toContain("'three'");
    expect(webApp).toContain('<TabTransition');
    expect(webApp).not.toContain('<BorderGlow');
    expect(webApp).not.toContain('<RotatingText');
    expect(webDash).not.toContain('<ShinyText');
    expect(webDash).toContain('<CountUpMetric');
    expect(webDash).toContain('<SpotlightCard');
    expect(webCss).toContain('.tab-pane-enter');
    expect(examSrc).not.toContain('RotatingText');
    expect(examSrc).not.toContain('BorderGlow');

    expect(agentsMd).toContain('Sinkronisasi GitHub Setiap Deploy');
    expect(agentsMd).toContain('uussrir-github-deploy-sync.md');
    expect(agentsMd).toContain('uussrir-github-deploy-sync');
    expect(agentsMd).not.toMatch(/[\u2013\u2014]/);
    const githubSyncRule = readRepo('.agents/rules/uussrir-github-deploy-sync.md');
    const githubSyncSkill = readRepo('.agents/skills/uussrir-github-deploy-sync/SKILL.md');
    expect(githubSyncRule).toContain('trigger: always_on');
    expect(githubSyncRule).toContain('origin/main');
    expect(githubSyncRule).toContain('origin/dev');
    expect(githubSyncRule).toContain('.github/workflows/deploy-cloudflare.yml');
    expect(githubSyncRule).toContain('Jalur Utama');
    expect(githubSyncSkill).toContain('name: uussrir-github-deploy-sync');
    expect(githubSyncSkill).toContain('origin/main');
    expect(githubSyncSkill).toContain('origin/dev');
    expect(githubSyncSkill).toContain('.github/workflows/deploy-cloudflare.yml');
    expect(githubSyncSkill).toContain('Jalur Utama');
    expect(githubSyncRule).not.toMatch(/[\u2013\u2014]/);
    expect(githubSyncSkill).not.toMatch(/[\u2013\u2014]/);

    const deployWorkflow = readRepo('.github/workflows/deploy-cloudflare.yml');
    expect(deployWorkflow).toContain('check_public_repo_hygiene.ps1');
    expect(deployWorkflow).toContain('Preserving existing Cloudflare Worker secrets');
    expect(deployWorkflow).toContain('apps/files-worker/wrangler.jsonc');
    expect(deployWorkflow).toContain('https://files.uussrir.my.id/healthz');
    expect(deployWorkflow).toContain('https://files.uussrir.my.id/dl/unauth.pdf');
    expect(deployWorkflow).not.toContain('AUTH_SECRET and ENCRYPTION_MASTER_KEY (>=32 chars) must be set in GitHub Secrets');
    expect(deployWorkflow).not.toMatch(/[\u2013\u2014]/);
    for (const src of [webMicro, webApp, webDash, webCss]) {
      expect(src).not.toMatch(/[\u2013\u2014]/);
    }
  });

  it('ships complete repository governance, security policy, release automation, and relative README links', () => {
    const requiredFiles = [
      'VERSION',
      'LICENSE',
      'SECURITY.md',
      'CONTRIBUTING.md',
      'CHANGELOG.md',
      'CITATION.cff',
      '.editorconfig',
      '.gitattributes',
      '.dockerignore',
      '.github/dependabot.yml',
      '.github/secret_scanning.yml',
      '.github/pull_request_template.md',
      '.github/ISSUE_TEMPLATE/bug_report.yml',
      '.github/ISSUE_TEMPLATE/feature_request.yml',
      '.github/ISSUE_TEMPLATE/config.yml',
      '.github/workflows/release.yml',
      'docs/setupcustomemail.md',
      'docs/setupai-byok.md',
    ];

    for (const relPath of requiredFiles) {
      expect(fs.existsSync(path.join(ROOT_DIR, relPath)), `Missing ${relPath}`).toBe(true);
    }

    const version = readRepo('VERSION').trim();
    expect(version).toMatch(/^\d+\.\d+\.\d+$/);

    const citation = readRepo('CITATION.cff');
    expect(citation).toContain(`version: "${version}"`);

    const changelog = readRepo('CHANGELOG.md');
    expect(changelog).toContain(`[${version}]`);

    const readme = readRepo('README.md');
    expect(readme).not.toContain('file:///');

    const license = readRepo('LICENSE');
    expect(license).toContain('Radityo Budi Waskito (radityobw)');
    expect(license).toContain('Non-Commercial');
    expect(license).not.toContain('MIT License');

    const secretGuardRule = readRepo('.agents/rules/uussrir-public-repo-secret-pii-guard.md');
    const secretGuardSkill = readRepo('.agents/skills/uussrir-public-repo-secret-pii-guard/SKILL.md');
    const secretGuardScript = readRepo('.agents/skills/uussrir-public-repo-secret-pii-guard/scripts/check_public_repo_hygiene.ps1');
    const ciWorkflow = readRepo('.github/workflows/ci.yml');
    const releaseWorkflow = readRepo('.github/workflows/release.yml');
    expect(secretGuardRule).toContain('trigger: always_on');
    expect(secretGuardRule).toContain('UU PDP');
    expect(secretGuardSkill).toContain('name: uussrir-public-repo-secret-pii-guard');
    expect(secretGuardScript).toContain('ALL PUBLIC REPO SECRET & PII HYGIENE CHECKS PASSED');
    expect(ciWorkflow).toContain('check_public_repo_hygiene.ps1');
    expect(releaseWorkflow).toContain('publish-ghcr');
    expect(releaseWorkflow).toContain('ghcr.io/radityobw/uussrir');

    expect(readme).toContain('# Bahasa Indonesia');
    expect(readme).toContain('# English');
    expect(readme).toContain('ghcr.io/radityobw/uussrir');

    const bannerPaths = [
      'docs/logo/social-preview-github.png',
      'docs/logo/social-preview-web.png',
      'apps/portfolio/public/assets/social-preview-web.png',
    ];
    for (const bannerRel of bannerPaths) {
      const fullPath = path.join(ROOT_DIR, bannerRel);
      expect(fs.existsSync(fullPath), `Missing banner ${bannerRel}`).toBe(true);
      const pngHeader = fs.readFileSync(fullPath).subarray(0, 4);
      expect(Array.from(pngHeader)).toEqual([0x89, 0x50, 0x4e, 0x47]);
    }
    const portfolioHtml = readRepo('apps/portfolio/index.html');
    expect(portfolioHtml).toContain('https://uussrir.my.id/assets/social-preview-web.png');

    const markdownFiles = [
      'README.md',
      'SECURITY.md',
      'CONTRIBUTING.md',
      'CHANGELOG.md',
      'docs/setupcustomemail.md',
      'docs/setupai-byok.md',
      '.github/pull_request_template.md',
      '.agents/rules/uussrir-public-repo-secret-pii-guard.md',
      '.agents/skills/uussrir-public-repo-secret-pii-guard/SKILL.md',
    ];
    for (const mdPath of markdownFiles) {
      const content = readRepo(mdPath);
      expect(content).not.toMatch(/[\u2013\u2014]/);
    }
  });
});

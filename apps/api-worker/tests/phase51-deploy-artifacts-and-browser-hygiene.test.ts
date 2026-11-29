import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const ROOT_DIR = path.resolve(import.meta.dirname, '../../..');

describe('Phase 51: Deployment Readiness Pack & Browser Form/Autocomplete Hygiene', () => {
  it('includes generated Drizzle PostgreSQL SQL migration files for all workspace tables', () => {
    const drizzleDir = path.join(ROOT_DIR, 'packages', 'db', 'drizzle');
    const journalPath = path.join(drizzleDir, 'meta', '_journal.json');
    expect(fs.existsSync(journalPath)).toBe(true);

    const sqlFiles = fs.readdirSync(drizzleDir).filter((name) => name.endsWith('.sql'));
    expect(sqlFiles.length).toBeGreaterThanOrEqual(1);

    const sqlText = fs.readFileSync(path.join(drizzleDir, sqlFiles[0]), 'utf8');
    expect(sqlText).toContain('CREATE TABLE');
  });

  it('provides cloud static headers/redirects, local & VPS Caddyfiles, Docker Compose override, and deploy scripts', () => {
    const webRedirects = fs.readFileSync(path.join(ROOT_DIR, 'apps', 'web', 'public', '_redirects'), 'utf8');
    expect(webRedirects).toContain('/* /index.html 200');

    const webHeaders = fs.readFileSync(path.join(ROOT_DIR, 'apps', 'web', 'public', '_headers'), 'utf8');
    expect(webHeaders).toContain('X-Frame-Options: DENY');
    expect(webHeaders).toContain('X-Robots-Tag: noindex, nofollow');

    const portfolioRedirects = fs.readFileSync(
      path.join(ROOT_DIR, 'apps', 'portfolio', 'public', '_redirects'),
      'utf8'
    );
    expect(portfolioRedirects).toContain('/join');

    const portfolioHeaders = fs.readFileSync(path.join(ROOT_DIR, 'apps', 'portfolio', 'public', '_headers'), 'utf8');
    expect(portfolioHeaders).toContain('X-Content-Type-Options: nosniff');

    const prodCaddy = fs.readFileSync(path.join(ROOT_DIR, 'infra', 'caddy', 'Caddyfile'), 'utf8');
    expect(prodCaddy).toContain('app.uussrir.my.id');
    expect(prodCaddy).toContain('uussrir.my.id');

    const localCaddy = fs.readFileSync(path.join(ROOT_DIR, 'infra', 'caddy', 'Caddyfile.local'), 'utf8');
    expect(localCaddy).toContain(':80');
    expect(localCaddy).toContain(':4321');
    expect(localCaddy).toContain('reverse_proxy api-worker:8080');

    const composeYml = fs.readFileSync(path.join(ROOT_DIR, 'infra', 'docker', 'docker-compose.yml'), 'utf8');
    expect(composeYml).toContain('CADDYFILE_PATH');
    expect(composeYml).toContain('"4321:4321"');

    const deployPs1 = fs.readFileSync(path.join(ROOT_DIR, 'infra', 'scripts', 'deploy-docker.ps1'), 'utf8');
    expect(deployPs1).toContain('pnpm run db:migrate');
    expect(deployPs1).not.toContain('&&');

    const deploySh = fs.readFileSync(path.join(ROOT_DIR, 'infra', 'scripts', 'deploy-vps.sh'), 'utf8');
    expect(deploySh).toContain('CADDYFILE_PATH=');
    expect(deploySh).toContain('pnpm run db:migrate');
  });

  it('adds autocomplete and id/name attributes across auth, settings, AI copilot dock, and Word workspace inputs', () => {
    const appTsx = fs.readFileSync(path.join(ROOT_DIR, 'apps', 'web', 'src', 'App.tsx'), 'utf8');
    expect(appTsx).toContain('autoComplete="username"');
    expect(appTsx).toContain('autoComplete="current-password"');
    expect(appTsx).toContain('autoComplete="one-time-code"');

    const settingsTsx = fs.readFileSync(
      path.join(ROOT_DIR, 'apps', 'web', 'src', 'components', 'AccountSettingsView.tsx'),
      'utf8'
    );
    expect(settingsTsx).toContain('autoComplete="current-password"');
    expect(settingsTsx).toContain('autoComplete="new-password"');
    expect(settingsTsx).toContain('id="mfa-verify-code"');

    const dockTsx = fs.readFileSync(
      path.join(ROOT_DIR, 'apps', 'web', 'src', 'components', 'AiCopilotDock.tsx'),
      'utf8'
    );
    expect(dockTsx).toContain('id="ai-copilot-prompt"');
    expect(dockTsx).toContain('id="ai-attach-image"');

    const wordWsTsx = fs.readFileSync(
      path.join(ROOT_DIR, 'apps', 'web', 'src', 'components', 'WordWorkspaceView.tsx'),
      'utf8'
    );
    expect(wordWsTsx).toContain('id="word-saved-doc-select"');

    const wordEditorTsx = fs.readFileSync(
      path.join(ROOT_DIR, 'apps', 'web', 'src', 'components', 'WordProcessorEditor.tsx'),
      'utf8'
    );
    expect(wordEditorTsx).toContain('id="word-doc-title"');
    expect(wordEditorTsx).toContain('id="word-paper-size"');
  });
});

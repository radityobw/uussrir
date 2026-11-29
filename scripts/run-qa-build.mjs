import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const cacheDir = path.join(rootDir, '.turbo');
const cacheFile = path.join(cacheDir, 'local-build-cache.json');
const tscBin = path.join(rootDir, 'node_modules', 'typescript', 'bin', 'tsc');

const args = process.argv.slice(2);
const mode = args.includes('typecheck') ? 'typecheck' : 'build';
const force = args.includes('--force');

const PACKAGES = [
  { name: '@uussrir/validators', rel: 'packages/validators', deps: [], kind: 'tsc' },
  { name: '@uussrir/adapters', rel: 'packages/adapters', deps: ['@uussrir/validators'], kind: 'tsc' },
  { name: '@uussrir/db', rel: 'packages/db', deps: ['@uussrir/validators'], kind: 'tsc' },
  { name: '@uussrir/web', rel: 'apps/web', deps: [], kind: 'vite' },
  { name: '@uussrir/portfolio', rel: 'apps/portfolio', deps: [], kind: 'vite' },
  {
    name: '@uussrir/api-worker',
    rel: 'apps/api-worker',
    deps: ['@uussrir/validators', '@uussrir/adapters', '@uussrir/db'],
    kind: 'tsc',
  },
];

const WAVES = [
  ['@uussrir/validators'],
  ['@uussrir/adapters', '@uussrir/db', '@uussrir/web', '@uussrir/portfolio'],
  ['@uussrir/api-worker'],
];

const IGNORE_DIRS = new Set(['node_modules', 'dist', '.turbo', '.git', 'tests']);

function collectFiles(dir, out = []) {
  if (!fs.existsSync(dir)) return out;
  const entries = fs.readdirSync(dir, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name));
  for (const ent of entries) {
    if (IGNORE_DIRS.has(ent.name)) continue;
    if (ent.name.startsWith('.local-demo-state')) continue;
    const full = path.join(dir, ent.name);
    if (ent.isDirectory()) {
      collectFiles(full, out);
    } else if (ent.isFile()) {
      out.push(full);
    }
  }
  return out;
}

function computePackageHash(pkg, depHashes, baseConfigBuf) {
  const pkgDir = path.join(rootDir, pkg.rel);
  const hash = createHash('sha256');
  hash.update(mode);
  hash.update('\0');
  if (baseConfigBuf) hash.update(baseConfigBuf);
  for (const dep of pkg.deps) {
    hash.update(dep);
    hash.update('=');
    hash.update(depHashes.get(dep) ?? '');
    hash.update('\0');
  }

  const staticCandidates = ['package.json', 'tsconfig.json', 'index.html', 'vite.config.ts', 'vite.config.js'];
  for (const name of staticCandidates) {
    const p = path.join(pkgDir, name);
    if (fs.existsSync(p)) {
      hash.update(name);
      hash.update(fs.readFileSync(p));
    }
  }

  for (const sub of ['src', 'public']) {
    const files = collectFiles(path.join(pkgDir, sub));
    for (const file of files) {
      hash.update(path.relative(pkgDir, file));
      hash.update(fs.readFileSync(file));
    }
  }
  return hash.digest('hex');
}

function runNodeScript(scriptPath, scriptArgs, cwd) {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [scriptPath, ...scriptArgs], {
      cwd,
      stdio: ['ignore', 'pipe', 'pipe'],
      windowsHide: true,
    });
    let output = '';
    child.stdout.on('data', (chunk) => {
      output += chunk.toString();
    });
    child.stderr.on('data', (chunk) => {
      output += chunk.toString();
    });
    child.on('error', reject);
    child.on('close', (code) => {
      if (code === 0) resolve(output);
      else reject(new Error(`Command exited ${code} in ${cwd}\n${output.trim()}`));
    });
  });
}

function loadCache() {
  if (!fs.existsSync(cacheFile)) return {};
  try {
    const parsed = JSON.parse(fs.readFileSync(cacheFile, 'utf8'));
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch (err) {
    void err;
    return {};
  }
}

async function runPackage(pkg, pkgHashes, cache) {
  const pkgDir = path.join(rootDir, pkg.rel);
  const cacheKey = `${mode}:${pkg.name}`;
  const currentHash = pkgHashes.get(pkg.name);
  const distDir = path.join(pkgDir, 'dist');
  const distReady = mode !== 'build' || (fs.existsSync(distDir) && fs.readdirSync(distDir).length > 0);

  if (!force && cache[cacheKey] === currentHash && distReady) {
    console.log(`  [CACHED] ${pkg.name} (${mode})`);
    return;
  }

  const started = performance.now();
  if (mode === 'typecheck') {
    const tcArgs = pkg.kind === 'vite' ? ['--noEmit'] : ['--noEmit', '-p', 'tsconfig.json'];
    await runNodeScript(tscBin, tcArgs, pkgDir);
  } else if (pkg.kind === 'tsc') {
    await runNodeScript(tscBin, ['-p', 'tsconfig.json'], pkgDir);
  } else {
    const viteBin = path.join(pkgDir, 'node_modules', 'vite', 'bin', 'vite.js');
    await Promise.all([
      runNodeScript(tscBin, ['--noEmit'], pkgDir),
      runNodeScript(viteBin, ['build'], pkgDir),
    ]);
  }
  cache[cacheKey] = currentHash;
  const elapsed = ((performance.now() - started) / 1000).toFixed(2);
  console.log(`  [BUILT]  ${pkg.name} (${elapsed}s)`);
}

async function main() {
  const startAll = performance.now();
  const cache = loadCache();
  const baseConfigPath = path.join(rootDir, 'tsconfig.base.json');
  const baseConfigBuf = fs.existsSync(baseConfigPath) ? fs.readFileSync(baseConfigPath) : null;

  const pkgMap = new Map(PACKAGES.map((p) => [p.name, p]));
  const pkgHashes = new Map();
  for (const wave of WAVES) {
    for (const name of wave) {
      pkgHashes.set(name, computePackageHash(pkgMap.get(name), pkgHashes, baseConfigBuf));
    }
  }

  for (const wave of WAVES) {
    await Promise.all(wave.map((name) => runPackage(pkgMap.get(name), pkgHashes, cache)));
  }

  fs.mkdirSync(cacheDir, { recursive: true });
  fs.writeFileSync(cacheFile, JSON.stringify(cache, null, 2), 'utf8');
  const totalSec = ((performance.now() - startAll) / 1000).toFixed(2);
  console.log(`Workspace ${mode} completed in ${totalSec}s`);
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : String(err));
  process.exit(1);
});

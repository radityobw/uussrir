# Contributing to Uus Teaching Workspace (`uussrir.my.id`)

Thank you for contributing to **Uus Teaching Workspace** (`uussrir.my.id`), built for **Uus Sri Rahayuningsih, S.Pd.** at SMP Negeri 4 Kota Serang. This guide explains the canonical specification documents, architectural boundaries, QA gates, and mandatory GitHub-Cloudflare synchronization workflow.

---

## 1. Single Source of Truth (SSOT) Specifications

Before changing database tables, routes, security guards, or UI copy, review these canonical documents in `docs/`:

- [`docs/PRD-uussrir.md`](docs/PRD-uussrir.md): Product requirements across M01 to M09 and release milestones.
- [`docs/ADR-uussrir.md`](docs/ADR-uussrir.md): Architecture decisions (including ADR-007 soft delete, ADR-009 Pre-Retrieval RBAC, ADR-013 infra-agnostic portability, and ADR-015 WebGL isolation).
- [`docs/DB-API-SPEC-uussrir.md`](docs/DB-API-SPEC-uussrir.md): PostgreSQL schema, Drizzle migrations, RFC 7807 Problem Details contracts, and endpoint schemas.
- [`docs/SECURITY-THREAT-MODEL-uussrir.md`](docs/SECURITY-THREAT-MODEL-uussrir.md): Threat model (`TM-01` through `TM-18`) and UU PDP safeguards.
- [`AGENTS.md`](AGENTS.md) and `.agents/rules/`: Always-active workspace rules enforced mechanically by CI and Vitest phase gates.

---

## 2. Non-Negotiable Architectural & UX Rules

1. **Zero Unicode Dash & Zero AI Slop:** Never use `U+2014` (em-dash), `U+2013` (en-dash), curly quotes, or zero-width spaces in code, UI, docs, or tests. Use ASCII hyphens `-`, colons, commas, or parentheses.
2. **Infra-Agnostic Portability (ADR-013):** Domain packages (`apps/*`, `packages/db`, `packages/validators`) must not import cloud-vendor SDKs directly. Route external I/O through `@uussrir/adapters` and 12-Factor environment variables.
3. **3D Isolation (ADR-015):** Three.js / WebGL stays strictly inside `apps/portfolio`. Never bundle 3D runtimes into `apps/web` student or exam views.
4. **Full AI Copilot CRUD Parity:** Every new teacher workspace entity must wire into Tier 0/1/2/3 CRUD routing, 1-Click Undo, live `uussrir:workspace-mutated` refresh, and Vitest coverage. See [`.agents/rules/uussrir-ai-copilot-crud.md`](.agents/rules/uussrir-ai-copilot-crud.md).
5. **Layman Indonesian UX:** User-facing copy in `apps/web` and `apps/portfolio` must use clear everyday Indonesian without developer jargon (`RAG`, `DAG`, `BYOK`, `Tier 0-3`, raw `snake_case` enums) and stay free of horizontal overflow from `360px` to `1440px+`.

---

## 3. Local Development & Pre-Flight Verification Gate

Run all checks locally before pushing to `dev` or `main`:

```powershell
# Quick QA gate (Anti-AI-Slop lint + cached build + Vitest suite)
pnpm run qa

# Strict TypeScript typecheck across all workspace packages and apps
pnpm run typecheck

# Security and files-worker sandbox header audit
pnpm run security:scan
```

On Windows PowerShell 5.1, avoid chaining with `&&`; use `; if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }` instead.

---

## 4. Primary GitHub-Push Cloudflare Deployment & Sync

Routine deployments to Cloudflare Workers (`stg-app`/`stg` on `dev`, `app`/`www`/`files` on `main`) run automatically on `git push` via [`.github/workflows/deploy-cloudflare.yml`](.github/workflows/deploy-cloudflare.yml). Only `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID` are required in GitHub Secrets; existing Cloudflare Worker Secrets (`AUTH_SECRET`, `ENCRYPTION_MASTER_KEY`, `FILES_SIGNING_SECRET`, database, and mail secrets) are preserved untouched unless explicitly supplied.

Keep local `wrangler` (`infra/scripts/deploy-cloudflare.ps1`) for initial secret bootstrap, rotation, or emergency recovery, and always commit verified non-secret `wrangler.jsonc` changes to both `origin/main` and `origin/dev`. See [`.agents/rules/uussrir-github-deploy-sync.md`](.agents/rules/uussrir-github-deploy-sync.md) and [`.agents/skills/uussrir-github-deploy-sync/SKILL.md`](.agents/skills/uussrir-github-deploy-sync/SKILL.md).

Never commit `.env`, `.env.cf.secrets`, `.env.files.secrets`, `*.cf-secrets*`, `.cf-assets/`, or `.wrangler/`.

---

## 5. Release & Version Bump Checklist

When preparing a tagged release (`v*`):
1. Update [`VERSION`](VERSION) with the target semantic version (e.g., `2.1.0`).
2. Add a dated entry to [`CHANGELOG.md`](CHANGELOG.md).
3. Update `version` and `date-released` in [`CITATION.cff`](CITATION.cff).
4. Ensure `pnpm run qa` and `pnpm run typecheck` pass cleanly before tagging.

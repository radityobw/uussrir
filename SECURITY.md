# Security Policy

## Supported Versions

| Version | Supported |
| :--- | :--- |
| `2.0.x` | Yes |
| `< 2.0.0` | No (please upgrade to `2.0.0` or newer) |

---

## Reporting a Vulnerability

Please **do not** open public GitHub issues for security vulnerabilities or suspected personal data exposure under UU PDP (UU No. 27 Tahun 2022).

1. Use **GitHub Private Vulnerability Reporting** under the repository **Security** tab (`Security -> Advisories -> Report a vulnerability`), or
2. Contact the maintainer directly at **`radityobudiw@gmail.com`** with reproduction steps, affected routes or files, and impact assessment.

We aim to acknowledge reports within **48 hours** and coordinate a patch release before any public disclosure.

---

## Security Architecture & UU PDP Safeguards

Detailed threat modeling lives in [`docs/SECURITY-THREAT-MODEL-uussrir.md`](docs/SECURITY-THREAT-MODEL-uussrir.md):

- **4-Zone Domain Isolation (`files.uussrir.my.id`):** Downloaded materials and student uploads are served from an isolated asset domain using time-limited HMAC-SHA256 signed URLs with strict headers: `Content-Security-Policy: default-src 'none'; sandbox`, `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: no-referrer`, and `Cache-Control: private, no-store`.
- **Minor Student Protection (UU PDP Article 25):** Student accounts below 18 years old require a recorded parental/guardian consent entry (`consents`) before activation. Public web pages must never expose NIP or full dates of birth.
- **Pre-Retrieval RBAC & Soft Delete:** Active repository queries require `deleted_at IS NULL` (`activeOnly()`), and Hybrid RAG filters `workspaceId`, `deleted_at IS NULL`, and role/class entitlements before ranking or sending context to any LLM.
- **AI Safety Separation:** Class A grading assistance has zero write tools; Class B Assistant CRUD tools are restricted to the Owner role with 1-Click Undo (Tier 1), explicit confirmation (Tier 2), and hard `403` blocks on sensitive operations (`read_byok_keys`, `raw_sql`, `read_audit_logs`, `modify_rbac`, `read_secrets`, `delete_workspace`, `purge_trash_permanently`).
- **Encrypted BYOK & Off-Site Backups:** Personal AI API keys are encrypted at rest with AES-256-GCM (`ENCRYPTION_MASTER_KEY`). Nightly PostgreSQL backups to R2 use authenticated AES-256-GCM encryption via [`infra/scripts/backup-crypto.mjs`](infra/scripts/backup-crypto.mjs) with restore verification drills.

---

## Automated Security Gates

Every push and pull request targeting `dev` or `main` runs checks in [`.github/workflows/ci.yml`](.github/workflows/ci.yml) and [`pnpm run security:scan`](.agents/skills/uussrir-phase-gate-qa/scripts/run_security_scan.ps1):

- **Trivy (`HIGH,CRITICAL`):** Filesystem secret and Dockerfile/misconfiguration scanning.
- **Built-in Secret & Isolation Audit:** Scans domain source for leaked token prefixes and verifies strict CSP sandbox headers on `apps/files-worker`.
- **Anti-AI-Slop & UU PDP Gate:** Checks zero Unicode dashes, zero silent empty catch blocks, zero NIP/birth-date leaks, and layman Indonesian UI compliance.
- **GitHub Secret Scanning Exclusions:** Configured via [`.github/secret_scanning.yml`](.github/secret_scanning.yml) for synthetic test fixtures only.

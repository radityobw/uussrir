---
trigger: model_decision
description: >-
  Enforces ADR-013 infra-agnostic portability across packages/adapters, packages/db, env config,
  Docker Compose parity, and static frontend builds without vendor-locked SDKs.
---

# Infra-Agnostic Portability Rule (`ADR-013`)

1. **Dilarang Direct Cloud Vendor SDK di Kode Domain**:
   - Jangan mengimpor `@neondatabase/serverless`, `@upstash/redis`, `@upstash/qstash` langsung di route handler, Google KMS/Secret Manager SDK, maupun Cloudflare Pages Functions.
   - Seluruh operasi infrastruktur wajib melewati `@uussrir/adapters` (`CacheAdapter`, `JobQueueAdapter`, `S3StorageAdapter`, `CaptchaAdapter`, `EdgeCacheAdapter`, `EmailAdapter`, `EmbeddingAdapter`).

2. **Protokol Standar**:
   - **PostgreSQL**: gunakan driver TCP standar (`postgres.js` + Drizzle ORM via `DATABASE_URL`) dan SQL standar (`pgvector` / `tsvector` opsional atau fallback terindeks).
   - **Cache & Pub/Sub**: gunakan `ioredis` (`REDIS_URL`) atau `MemoryCacheAdapter` di mode tes/lokal.
   - **Job Queue**: pemanggil hanya memanggil `adapters.queue.enqueue(...)`, sedangkan logika bisnis berada pada fungsi murni `executeJob()` agar jalan identik lewat HTTP webhook QStash maupun worker BullMQ/in-memory.
   - **Object Storage**: gunakan AWS SDK v3 S3-compatible (`forcePathStyle` configurable untuk MinIO & R2) lewat `S3StorageAdapter`.
   - **Edge Cache Purge**: panggil `adapters.edgeCache.purgeUrls(...)` setiap materi berubah dari `public` menjadi `private`/`class`/`link` atau dipindahkan ke Trash.

3. **12-Factor & Frontend Statis**:
   - Semua rahasia masuk lewat `process.env` dan divalidasi `EnvSchema` di `@uussrir/validators`.
   - `apps/portfolio` dan `apps/web` harus menghasilkan output SPA/SSG statis murni di `dist/` tanpa runtime serverless terikat ke satu penyedia.

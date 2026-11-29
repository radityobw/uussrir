import { describe, expect, it } from 'vitest';
import {
  DisabledCaptchaAdapter,
  LocalHashEmbeddingAdapter,
  MemoryCacheAdapter,
  MemoryEmailAdapter,
  MemoryJobQueueAdapter,
  MemoryS3StorageAdapter,
  NoopEdgeCacheAdapter,
  type AdapterRegistry,
} from '@uussrir/adapters';
import { hashPassword, parseEnv } from '@uussrir/validators';
import { createApp } from '../src/app.js';
import { createInMemoryWorkspaceStore } from '../src/store/memory-store.js';

const WS_ID = '00000000-0000-4000-8000-000000000010';
const CLASS_8A_ID = '00000000-0000-4000-8000-00000000080a';
const CLASS_8B_ID = '00000000-0000-4000-8000-00000000080b';
const ORIGIN = 'https://app.uussrir.my.id';

async function buildPhase1Harness() {
  const env = parseEnv({
    NODE_ENV: 'test',
    APP_BASE_URL: ORIGIN,
    PUBLIC_PORTFOLIO_URL: 'https://uussrir.my.id',
    ASSET_PUBLIC_BASE_URL: 'https://files.uussrir.my.id',
    PORT: '8080',
    AUTH_SECRET: 'test-auth-secret-32-chars-minimum-len',
    ENCRYPTION_MASTER_KEY: 'test-master-key-32-chars-minimum-len',
    DATABASE_URL: 'postgresql://postgres:postgres@localhost:5432/uussrir',
  });

  const ownerHash = await hashPassword('OwnerPass!2026');
  const studentHash = await hashPassword('StudentPass!2026');

  const storage = new MemoryS3StorageAdapter(env.ASSET_PUBLIC_BASE_URL);
  const edgeCache = new NoopEdgeCacheAdapter();
  const queue = new MemoryJobQueueAdapter(env.AUTH_SECRET);

  const adapters: AdapterRegistry = {
    cache: new MemoryCacheAdapter(),
    queue,
    storage,
    captcha: new DisabledCaptchaAdapter(),
    edgeCache,
    email: new MemoryEmailAdapter(),
    embeddings: new LocalHashEmbeddingAdapter(128),
  };

  const store = createInMemoryWorkspaceStore([
    {
      id: '00000000-0000-4000-8000-000000000001',
      workspaceId: WS_ID,
      role: 'owner',
      username: 'uussrir',
      email: 'uus@uussrir.my.id',
      displayName: 'Uus Sri Rahayuningsih, S.Pd.',
      passwordHash: ownerHash,
      mfaEnabled: false,
      mfaSecretEnc: null,
      mfaSecretIv: null,
    },
    {
      id: '00000000-0000-4000-8000-000000000002',
      workspaceId: WS_ID,
      role: 'student',
      username: '20260801',
      email: null,
      displayName: 'Siti Aminah',
      passwordHash: studentHash,
      mfaEnabled: false,
      mfaSecretEnc: null,
      mfaSecretIv: null,
      enrolledClassIds: [CLASS_8A_ID],
    },
  ]);

  const app = createApp({ env, adapters, store });

  async function loginAs(identifier: string, password: string): Promise<string> {
    const res = await app.request('/api/v1/auth/login', {
      method: 'POST',
      headers: { Origin: ORIGIN, 'Content-Type': 'application/json' },
      body: JSON.stringify({ identifier, password }),
    });
    expect(res.status).toBe(200);
    return res.headers.get('set-cookie')?.split(';')[0] ?? '';
  }

  return { app, storage, edgeCache, queue, store, loginAs };
}

describe('Phase 1 Gate: Upload Security, Edge Purge, Hybrid RAG, & Smart Trash', () => {
  it('rejects spoofed PDF magic bytes & archive bombs, and issues 10-min signed URLs for valid PDFs', async () => {
    const { app, storage, loginAs } = await buildPhase1Harness();
    const ownerCookie = await loginAs('uussrir', 'OwnerPass!2026');

    // 1. Spoofed EXE disguised as PDF must be rejected and removed from storage
    const spoofInit = await app.request('/api/v1/uploads/init', {
      method: 'POST',
      headers: { Origin: ORIGIN, Cookie: ownerCookie, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        filename: 'spoof.pdf',
        mimeType: 'application/pdf',
        sizeBytes: 256,
        category: 'pdf',
      }),
    });
    expect(spoofInit.status).toBe(200);
    const spoofData = (await spoofInit.json()) as { fileId: string; objectKey: string };
    storage.putObjectBytes(spoofData.objectKey, new Uint8Array([0x4d, 0x5a, 0x90, 0x00]), 'application/pdf');

    const spoofComplete = await app.request('/api/v1/uploads/complete', {
      method: 'POST',
      headers: { Origin: ORIGIN, Cookie: ownerCookie, 'Content-Type': 'application/json' },
      body: JSON.stringify({ fileId: spoofData.fileId, objectKey: spoofData.objectKey }),
    });
    expect(spoofComplete.status).toBe(422);
    expect((await spoofComplete.json()).code).toBe('INVALID_FILE_SIGNATURE');
    expect(await storage.headObject(spoofData.objectKey)).toBeNull();

    // 2. Archive bomb (> 100:1 expansion ratio) rejected
    const zipInit = await app.request('/api/v1/uploads/init', {
      method: 'POST',
      headers: { Origin: ORIGIN, Cookie: ownerCookie, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        filename: 'archive.zip',
        mimeType: 'application/zip',
        sizeBytes: 1024,
        category: 'zip',
      }),
    });
    const zipData = (await zipInit.json()) as { fileId: string; objectKey: string };
    storage.putObjectBytes(zipData.objectKey, new Uint8Array([0x50, 0x4b, 0x03, 0x04]), 'application/zip');

    const bombComplete = await app.request('/api/v1/uploads/complete', {
      method: 'POST',
      headers: { Origin: ORIGIN, Cookie: ownerCookie, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        fileId: zipData.fileId,
        objectKey: zipData.objectKey,
        declaredUncompressedBytes: 5 * 1024 * 1024,
      }),
    });
    expect(bombComplete.status).toBe(422);
    expect((await bombComplete.json()).code).toBe('ARCHIVE_BOMB_DETECTED');

    // 3. Real PDF header passes magic-bytes + idempotency + signed GET URL
    const pdfInit = await app.request('/api/v1/uploads/init', {
      method: 'POST',
      headers: { Origin: ORIGIN, Cookie: ownerCookie, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        filename: 'recount-module.pdf',
        mimeType: 'application/pdf',
        sizeBytes: 4096,
        category: 'pdf',
      }),
    });
    const pdfData = (await pdfInit.json()) as { fileId: string; objectKey: string };
    storage.putObjectBytes(
      pdfData.objectKey,
      new Uint8Array(Buffer.from('%PDF-1.7\n1 0 obj\n<< /Type /Catalog >>\n', 'utf8')),
      'application/pdf'
    );

    const pdfComplete = await app.request('/api/v1/uploads/complete', {
      method: 'POST',
      headers: {
        Origin: ORIGIN,
        Cookie: ownerCookie,
        'Idempotency-Key': 'upload-pdf-1',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        fileId: pdfData.fileId,
        objectKey: pdfData.objectKey,
        extractedText: 'Recount text uses past tense verbs to retell chronological events.',
      }),
    });
    expect(pdfComplete.status).toBe(200);
    const completeJson = (await pdfComplete.json()) as { file: { scanStatus: string } };
    expect(completeJson.file.scanStatus).toBe('ready');

    // Create material attached to verified PDF and retrieve signed GET URL
    const matRes = await app.request('/api/v1/materials', {
      method: 'POST',
      headers: { Origin: ORIGIN, Cookie: ownerCookie, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        title: 'Recount Text Guide',
        subject: 'Bahasa Inggris',
        visibility: 'public',
        fileId: pdfData.fileId,
      }),
    });
    expect(matRes.status).toBe(201);
    const createdMat = (await matRes.json()) as { material: { id: string } };

    const signedRes = await app.request(`/api/v1/materials/${createdMat.material.id}/signed-url`, {
      headers: { Cookie: ownerCookie },
    });
    expect(signedRes.status).toBe(200);
    const signedJson = (await signedRes.json()) as { url: string; expiresInSec: number };
    expect(signedJson.url).toContain('files.uussrir.my.id');
    expect(signedJson.expiresInSec).toBe(600);
  });

  it('enforces edge cache purge on public->private transitions, share-link codes, and Pre-Retrieval RBAC on Hybrid RAG', async () => {
    const { app, edgeCache, queue, loginAs } = await buildPhase1Harness();
    const ownerCookie = await loginAs('uussrir', 'OwnerPass!2026');
    const studentCookie = await loginAs('20260801', 'StudentPass!2026');

    async function createAndIndexMaterial(payload: Record<string, unknown>) {
      const res = await app.request('/api/v1/materials', {
        method: 'POST',
        headers: { Origin: ORIGIN, Cookie: ownerCookie, 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      expect(res.status).toBe(201);
      const data = (await res.json()) as { material: { id: string }; ragJobId: string | null };
      if (data.ragJobId) {
        const jobBody = JSON.stringify({
          jobId: data.ragJobId,
          type: 'rag_index',
          payload: { workspaceId: WS_ID, materialId: data.material.id },
        });
        const execRes = await app.request('/internal/jobs/execute', {
          method: 'POST',
          headers: { 'x-job-signature': queue.signForLocalTest(jobBody) },
          body: jobBody,
        });
        expect(execRes.status).toBe(202);
      }
      return data.material.id;
    }

    const publicId = await createAndIndexMaterial({
      title: 'Public Descriptive Vocabulary',
      visibility: 'public',
      contentText: 'Adjectives in descriptive text help portray bright classrooms and diligent students.',
    });
    const class8AId = await createAndIndexMaterial({
      title: 'Class 8A Grammar Drill',
      visibility: 'class',
      classIds: [CLASS_8A_ID],
      contentText: 'Simple present tense uses verb s or es for singular third person subjects.',
    });
    const class8BId = await createAndIndexMaterial({
      title: 'Class 8B Secret Exam Prep',
      visibility: 'class',
      classIds: [CLASS_8B_ID],
      contentText: 'Confidential secret8bquiz items only for class 8B learners.',
    });
    const privateId = await createAndIndexMaterial({
      title: 'Teacher Private Answer Key Notes',
      visibility: 'private',
      contentText: 'Confidential privateanswerkey notes never visible to students in RAG search.',
    });

    // Public -> Private transition purges CDN edge cache immediately
    const patchRes = await app.request(`/api/v1/materials/${publicId}`, {
      method: 'PATCH',
      headers: { Origin: ORIGIN, Cookie: ownerCookie, 'Content-Type': 'application/json' },
      body: JSON.stringify({ visibility: 'class', classIds: [CLASS_8A_ID] }),
    });
    expect(patchRes.status).toBe(200);
    expect(edgeCache.purgedUrls.some((u) => u.includes(publicId))).toBe(true);

    // Share link with access code gate
    const shareRes = await app.request(`/api/v1/materials/${class8AId}/share-links`, {
      method: 'POST',
      headers: { Origin: ORIGIN, Cookie: ownerCookie, 'Content-Type': 'application/json' },
      body: JSON.stringify({ accessCode: 'SMPN4-8A' }),
    });
    expect(shareRes.status).toBe(201);
    const shareJson = (await shareRes.json()) as { token: string };

    const deniedShare = await app.request(`/api/v1/public/share/${shareJson.token}`);
    expect(deniedShare.status).toBe(403);

    const okShare = await app.request(`/api/v1/public/share/${shareJson.token}?code=SMPN4-8A`);
    expect(okShare.status).toBe(200);

    // Pre-Retrieval RBAC: Student in 8A can find Class 8A material, NEVER Class 8B or Private
    const rag8ARes = await app.request('/api/v1/rag/search', {
      method: 'POST',
      headers: { Origin: ORIGIN, Cookie: studentCookie, 'Content-Type': 'application/json' },
      body: JSON.stringify({ query: 'simple present tense singular', topK: 5 }),
    });
    expect(rag8ARes.status).toBe(200);
    const rag8AData = (await rag8ARes.json()) as { citations: Array<{ materialId: string }> };
    expect(rag8AData.citations.some((c) => c.materialId === class8AId)).toBe(true);

    const leakPrivate = await app.request('/api/v1/rag/search', {
      method: 'POST',
      headers: { Origin: ORIGIN, Cookie: studentCookie, 'Content-Type': 'application/json' },
      body: JSON.stringify({ query: 'privateanswerkey confidential secret8bquiz', topK: 10 }),
    });
    expect(leakPrivate.status).toBe(200);
    const leakIds = ((await leakPrivate.json()) as { citations: Array<{ materialId: string }> }).citations.map(
      (c) => c.materialId
    );
    expect(leakIds).not.toContain(privateId);
    expect(leakIds).not.toContain(class8BId);
  });

  it('isolates Smart Trash items from RAG, handles restore collision with rename, and requires literal purge confirmation', async () => {
    const { app, storage, queue, store, loginAs } = await buildPhase1Harness();
    const ownerCookie = await loginAs('uussrir', 'OwnerPass!2026');

    // Create folder "Unit 1", soft-delete it, create new active "Unit 1" (partial unique allows it!)
    const f1Res = await app.request('/api/v1/folders', {
      method: 'POST',
      headers: { Origin: ORIGIN, Cookie: ownerCookie, 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'Unit 1' }),
    });
    expect(f1Res.status).toBe(201);
    const f1 = ((await f1Res.json()) as { folder: { id: string } }).folder;

    const delF1 = await app.request(`/api/v1/folders/${f1.id}`, {
      method: 'DELETE',
      headers: { Origin: ORIGIN, Cookie: ownerCookie },
    });
    expect(delF1.status).toBe(200);
    const delRecordId = ((await delF1.json()) as { trashRecord: { id: string } }).trashRecord.id;

    // Recreate active "Unit 1" without collision
    const f2Res = await app.request('/api/v1/folders', {
      method: 'POST',
      headers: { Origin: ORIGIN, Cookie: ownerCookie, 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'Unit 1' }),
    });
    expect(f2Res.status).toBe(201);

    // Restoring old "Unit 1" with fail returns 409 conflict
    const restoreConflict = await app.request(`/api/v1/trash/${delRecordId}/restore`, {
      method: 'POST',
      headers: { Origin: ORIGIN, Cookie: ownerCookie, 'Content-Type': 'application/json' },
      body: JSON.stringify({ conflictResolution: 'fail' }),
    });
    expect(restoreConflict.status).toBe(409);
    expect((await restoreConflict.json()).code).toBe('RESTORE_NAME_CONFLICT');

    // Restoring with rename succeeds as "Unit 1 (Restored)"
    const restoreRename = await app.request(`/api/v1/trash/${delRecordId}/restore`, {
      method: 'POST',
      headers: { Origin: ORIGIN, Cookie: ownerCookie, 'Content-Type': 'application/json' },
      body: JSON.stringify({ conflictResolution: 'rename' }),
    });
    expect(restoreRename.status).toBe(200);
    expect((await restoreRename.json()).restoredName).toBe('Unit 1 (Restored)');

    // Upload PDF + Material -> Index RAG -> Soft-delete -> Verify excluded from RAG -> Purge removes S3 object
    const initRes = await app.request('/api/v1/uploads/init', {
      method: 'POST',
      headers: { Origin: ORIGIN, Cookie: ownerCookie, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        filename: 'trashing.pdf',
        mimeType: 'application/pdf',
        sizeBytes: 1200,
        category: 'pdf',
      }),
    });
    const initJson = (await initRes.json()) as { fileId: string; objectKey: string };
    storage.putObjectBytes(initJson.objectKey, new Uint8Array(Buffer.from('%PDF-1.7\ntrash test', 'utf8')), 'application/pdf');
    await app.request('/api/v1/uploads/complete', {
      method: 'POST',
      headers: { Origin: ORIGIN, Cookie: ownerCookie, 'Content-Type': 'application/json' },
      body: JSON.stringify({ fileId: initJson.fileId, objectKey: initJson.objectKey }),
    });

    const mRes = await app.request('/api/v1/materials', {
      method: 'POST',
      headers: { Origin: ORIGIN, Cookie: ownerCookie, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        title: 'UniqueTrashedKeywordTopic',
        visibility: 'public',
        fileId: initJson.fileId,
        contentText: 'UniqueTrashedKeywordTopic appears in vocabulary sheet for grade 8.',
      }),
    });
    const mJson = (await mRes.json()) as { material: { id: string }; ragJobId: string };
    const jobPayload = JSON.stringify({
      jobId: mJson.ragJobId,
      type: 'rag_index',
      payload: { workspaceId: WS_ID, materialId: mJson.material.id },
    });
    await app.request('/internal/jobs/execute', {
      method: 'POST',
      headers: { 'x-job-signature': queue.signForLocalTest(jobPayload) },
      body: jobPayload,
    });

    const delMatRes = await app.request(`/api/v1/materials/${mJson.material.id}`, {
      method: 'DELETE',
      headers: { Origin: ORIGIN, Cookie: ownerCookie },
    });
    const matTrashId = ((await delMatRes.json()) as { trashRecord: { id: string } }).trashRecord.id;

    // Soft-deleted material is invisible in RAG search immediately
    const ragDeleted = await app.request('/api/v1/rag/search', {
      method: 'POST',
      headers: { Origin: ORIGIN, Cookie: ownerCookie, 'Content-Type': 'application/json' },
      body: JSON.stringify({ query: 'UniqueTrashedKeywordTopic', topK: 5 }),
    });
    expect((await ragDeleted.json()).citations).toHaveLength(0);

    // Purge without literal HAPUS PERMANEN fails 422
    const badPurge = await app.request(`/api/v1/trash/${matTrashId}/purge`, {
      method: 'DELETE',
      headers: { Origin: ORIGIN, Cookie: ownerCookie, 'Content-Type': 'application/json' },
      body: JSON.stringify({ confirmText: 'hapus' }),
    });
    expect(badPurge.status).toBe(422);

    // Valid purge deletes storage object and appends audit log
    const goodPurge = await app.request(`/api/v1/trash/${matTrashId}/purge`, {
      method: 'DELETE',
      headers: { Origin: ORIGIN, Cookie: ownerCookie, 'Content-Type': 'application/json' },
      body: JSON.stringify({ confirmText: 'HAPUS PERMANEN' }),
    });
    expect(goodPurge.status).toBe(200);
    expect(await storage.headObject(initJson.objectKey)).toBeNull();

    const logs = await store.listAuditLogs(WS_ID, 20);
    expect(logs.some((l) => l.action === 'TRASH_PERMANENT_PURGED' && l.resourceId === mJson.material.id)).toBe(true);
  });
});

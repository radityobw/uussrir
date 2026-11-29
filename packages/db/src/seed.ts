import { hashPassword } from '@uussrir/validators';
import { createDbClient } from './client.js';
import { academicYears, classes, users, workspaces } from './schema/core.js';

async function seed() {
  const databaseUrl = process.env.DATABASE_URL;
  if (!databaseUrl) {
    throw new Error('DATABASE_URL wajib diisi untuk menjalankan seed');
  }

  const { db, sqlClient } = createDbClient(databaseUrl);
  try {
    const [ws] = await db
      .insert(workspaces)
      .values({
        slug: 'uussrir',
        name: 'Uus Teaching Workspace (SMPN 4 Kota Serang)',
        timezone: 'Asia/Jakarta',
        defaultLocale: 'id',
        trashRetentionDays: 30,
      })
      .onConflictDoNothing()
      .returning();

    if (!ws) {
      console.log('Workspace default uussrir sudah tersedia, melewati seed.');
      return;
    }

    const defaultPassword = process.env.SEED_OWNER_PASSWORD ?? 'ChangeMe!2026';
    const passwordHash = await hashPassword(defaultPassword);

    await db.insert(users).values({
      workspaceId: ws.id,
      role: 'owner',
      username: 'uussrir',
      email: 'uus@uussrir.my.id',
      displayName: 'Uus Sri Rahayuningsih, S.Pd.',
      passwordHash,
      mfaEnabled: false,
      status: 'active',
    });

    const [ay] = await db
      .insert(academicYears)
      .values({
        workspaceId: ws.id,
        label: '2026/2027',
        semester: '1',
        isActive: true,
      })
      .returning();

    await db.insert(classes).values({
      workspaceId: ws.id,
      academicYearId: ay.id,
      name: '8A',
      gradeLevel: '8',
    });

    console.log('Seed awal workspace uussrir selesai.');
  } finally {
    await sqlClient.end();
  }
}

seed().catch((err) => {
  console.error(err);
  process.exit(1);
});

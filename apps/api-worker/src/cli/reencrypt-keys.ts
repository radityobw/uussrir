import { pathToFileURL } from 'node:url';
import { aiProviderConfigs, createDbClient, eq, users } from '@uussrir/db';
import { decryptSecret, encryptSecret, type EncryptedSecret } from '@uussrir/validators';

export function reencryptSecretPayload(
  payload: EncryptedSecret,
  oldMasterKey: string,
  newMasterKey: string
): EncryptedSecret {
  const plaintext = decryptSecret(payload, oldMasterKey);
  return encryptSecret(plaintext, newMasterKey);
}

async function main() {
  const dryRun = process.argv.includes('--dry-run');
  const oldKey = process.env.ENCRYPTION_MASTER_KEY;
  const newKey = process.env.ENCRYPTION_MASTER_KEY_NEXT;
  const databaseUrl = process.env.DATABASE_URL;

  if (!oldKey || !newKey || !databaseUrl) {
    console.error('Wajib mengisi ENCRYPTION_MASTER_KEY, ENCRYPTION_MASTER_KEY_NEXT, dan DATABASE_URL.');
    process.exit(1);
  }
  if (oldKey === newKey) {
    console.error('ENCRYPTION_MASTER_KEY_NEXT harus berbeda dari ENCRYPTION_MASTER_KEY saat ini.');
    process.exit(1);
  }

  const { db, sqlClient } = createDbClient(databaseUrl);
  try {
    const result = await db.transaction(async (tx) => {
      const providerRows = await tx.select().from(aiProviderConfigs);
      let rotatedProviders = 0;
      for (const row of providerRows) {
        const nextPayload = reencryptSecretPayload(
          { ciphertext: row.apiKeyCiphertext, iv: row.apiKeyIv },
          oldKey,
          newKey
        );
        if (!dryRun) {
          await tx
            .update(aiProviderConfigs)
            .set({
              apiKeyCiphertext: nextPayload.ciphertext,
              apiKeyIv: nextPayload.iv,
            })
            .where(eq(aiProviderConfigs.id, row.id));
        }
        rotatedProviders++;
      }

      const userRows = await tx.select().from(users);
      let rotatedMfa = 0;
      for (const u of userRows) {
        if (!u.mfaSecretEnc || !u.mfaSecretIv) continue;
        const nextMfa = reencryptSecretPayload(
          { ciphertext: u.mfaSecretEnc, iv: u.mfaSecretIv },
          oldKey,
          newKey
        );
        if (!dryRun) {
          await tx
            .update(users)
            .set({
              mfaSecretEnc: nextMfa.ciphertext,
              mfaSecretIv: nextMfa.iv,
            })
            .where(eq(users.id, u.id));
        }
        rotatedMfa++;
      }

      return { rotatedProviders, rotatedMfa, dryRun };
    });

    console.log(JSON.stringify({ level: 'info', msg: 'Key rotation complete', ...result }));
  } finally {
    await sqlClient.end();
  }
}

const invokedPath = process.argv[1];
if (invokedPath && import.meta.url === pathToFileURL(invokedPath).href) {
  main().catch((err) => {
    console.error(err);
    process.exit(1);
  });
}

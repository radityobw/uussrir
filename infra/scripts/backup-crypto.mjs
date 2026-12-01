import { createCipheriv, createDecipheriv, pbkdf2Sync, randomBytes } from 'node:crypto';
import fs from 'node:fs';

const MAGIC = Buffer.from('UUS1', 'ascii');
const SALT_LEN = 16;
const IV_LEN = 12;
const TAG_LEN = 16;
const HEADER_LEN = MAGIC.length + SALT_LEN + IV_LEN + TAG_LEN;
const PBKDF2_ITERATIONS = 200_000;

function deriveKey(passphrase, salt) {
  return pbkdf2Sync(passphrase, salt, PBKDF2_ITERATIONS, 32, 'sha256');
}

function main() {
  const [, , mode, inputPath, outputPath] = process.argv;
  if ((mode !== 'encrypt' && mode !== 'decrypt') || !inputPath || !outputPath) {
    console.error('Usage: node infra/scripts/backup-crypto.mjs <encrypt|decrypt> <inputPath> <outputPath>');
    process.exit(1);
  }

  const passphrase = (process.env.UUSS_PASS || process.env.BACKUP_ENCRYPTION_PASSPHRASE || '').trim();
  if (passphrase.length < 12) {
    console.error('Backup passphrase wajib minimal 12 karakter.');
    process.exit(1);
  }

  if (mode === 'encrypt') {
    const plain = fs.readFileSync(inputPath);
    const salt = randomBytes(SALT_LEN);
    const iv = randomBytes(IV_LEN);
    const key = deriveKey(passphrase, salt);
    const cipher = createCipheriv('aes-256-gcm', key, iv);
    const encrypted = Buffer.concat([cipher.update(plain), cipher.final()]);
    const authTag = cipher.getAuthTag();
    const out = Buffer.concat([MAGIC, salt, iv, authTag, encrypted]);
    fs.writeFileSync(outputPath, out);
    return;
  }

  const packed = fs.readFileSync(inputPath);
  if (packed.length < HEADER_LEN) {
    console.error('Arsip cadangan terenkripsi terlalu pendek atau rusak.');
    process.exit(1);
  }
  const magic = packed.subarray(0, MAGIC.length);
  if (!magic.equals(MAGIC)) {
    console.error('Header format arsip cadangan tidak dikenali.');
    process.exit(1);
  }

  let offset = MAGIC.length;
  const salt = packed.subarray(offset, offset + SALT_LEN);
  offset += SALT_LEN;
  const iv = packed.subarray(offset, offset + IV_LEN);
  offset += IV_LEN;
  const authTag = packed.subarray(offset, offset + TAG_LEN);
  offset += TAG_LEN;
  const ciphertext = packed.subarray(offset);

  const key = deriveKey(passphrase, salt);
  const decipher = createDecipheriv('aes-256-gcm', key, iv);
  decipher.setAuthTag(authTag);
  const plain = Buffer.concat([decipher.update(ciphertext), decipher.final()]);
  fs.writeFileSync(outputPath, plain);
}

main();

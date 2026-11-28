import crypto from 'crypto';
import dotenv from 'dotenv';

dotenv.config();

const IV_LENGTH = 16;
const SCRYPT_PREFIX = 'scrypt';
const SCRYPT_KEYLEN = 64;

function getEncryptionKey() {
  const rawKey = process.env.ENCRYPTION_KEY || '';
  const keyBuffer = Buffer.from(rawKey, 'hex');
  if (keyBuffer.length !== 32) {
    throw new Error('ENCRYPTION_KEY must be a 64-character hex string (32 bytes)');
  }
  return keyBuffer;
}

export function encrypt(text) {
  if (text === undefined || text === null) return '';
  const key = getEncryptionKey();
  const iv = crypto.randomBytes(IV_LENGTH);
  const cipher = crypto.createCipheriv('aes-256-cbc', key, iv);
  let encrypted = cipher.update(String(text), 'utf8');
  encrypted = Buffer.concat([encrypted, cipher.final()]);
  return `${iv.toString('hex')}:${encrypted.toString('hex')}`;
}

export function decrypt(text) {
  try {
    if (!text) return '';
    const textParts = String(text).split(':');
    if (textParts.length !== 2) return String(text);

    const key = getEncryptionKey();
    const iv = Buffer.from(textParts[0], 'hex');
    const encryptedText = Buffer.from(textParts[1], 'hex');
    if (iv.length !== IV_LENGTH) return String(text);

    const decipher = crypto.createDecipheriv('aes-256-cbc', key, iv);
    let decrypted = decipher.update(encryptedText);
    decrypted = Buffer.concat([decrypted, decipher.final()]);
    return decrypted.toString('utf8');
  } catch (error) {
    console.error('Decryption error:', error);
    throw new Error('Decryption failed');
  }
}

export function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString('hex');
  const derivedKey = crypto.scryptSync(String(password), salt, SCRYPT_KEYLEN).toString('hex');
  return `${SCRYPT_PREFIX}:${salt}:${derivedKey}`;
}

export function verifyPassword(password, storedValue) {
  if (!password || !storedValue) {
    return { valid: false, needsRehash: false };
  }

  const stored = String(storedValue);
  if (stored.startsWith(`${SCRYPT_PREFIX}:`)) {
    const parts = stored.split(':');
    if (parts.length !== 3) {
      return { valid: false, needsRehash: false };
    }
    const [, salt, keyHex] = parts;
    const expectedKey = Buffer.from(keyHex, 'hex');
    const actualKey = crypto.scryptSync(String(password), salt, expectedKey.length);
    const valid =
      expectedKey.length === actualKey.length &&
      crypto.timingSafeEqual(expectedKey, actualKey);
    return { valid, needsRehash: false };
  }

  // Backward-compatible fallback for legacy AES-encrypted passwords
  try {
    const decrypted = decrypt(stored);
    const expectedBuf = Buffer.from(decrypted, 'utf8');
    const actualBuf = Buffer.from(String(password), 'utf8');
    const valid =
      expectedBuf.length === actualBuf.length &&
      crypto.timingSafeEqual(expectedBuf, actualBuf);
    return { valid, needsRehash: valid };
  } catch {
    return { valid: false, needsRehash: false };
  }
}

export default { encrypt, decrypt, hashPassword, verifyPassword };

import crypto from 'node:crypto';

const ALGO = 'aes-256-gcm';
const IV_LEN = 12; // GCM standard
const TAG_LEN = 16;
const PREFIX = 'v1:';

/** Accepts 64 hex chars, or base64 / raw text that is exactly 32 bytes. Fails loudly otherwise. */
export function loadKey(raw = process.env.ENCRYPTION_KEY) {
  if (!raw)
    throw new Error("ENCRYPTION_KEY is not set (generate: node -e \"console.log(require('crypto').randomBytes(32).toString('hex'))\")");
  if (/^[0-9a-fA-F]{64}$/.test(raw)) return Buffer.from(raw, 'hex');
  const b64 = Buffer.from(raw, 'base64');
  if (b64.length === 32 && b64.toString('base64').replace(/=+$/, '') === raw.replace(/=+$/, '')) return b64;
  const utf8 = Buffer.from(raw, 'utf8');
  if (utf8.length === 32) return utf8;
  throw new Error('ENCRYPTION_KEY must be 32 bytes (64 hex chars, base64, or 32 raw characters)');
}

export function encrypt(plain) {
  if (plain === null || plain === undefined || plain === '') return null;
  const iv = crypto.randomBytes(IV_LEN);
  const cipher = crypto.createCipheriv(ALGO, loadKey(), iv);
  const ct = Buffer.concat([cipher.update(String(plain), 'utf8'), cipher.final()]);
  return PREFIX + Buffer.concat([iv, cipher.getAuthTag(), ct]).toString('base64');
}

/** Throws if the data was tampered with or the key is wrong. */
export function decrypt(payload) {
  if (!payload) return null;
  if (!payload.startsWith(PREFIX)) throw new Error('Unrecognised ciphertext format');
  const buf = Buffer.from(payload.slice(PREFIX.length), 'base64');
  const decipher = crypto.createDecipheriv(ALGO, loadKey(), buf.subarray(0, IV_LEN));
  decipher.setAuthTag(buf.subarray(IV_LEN, IV_LEN + TAG_LEN));
  return Buffer.concat([decipher.update(buf.subarray(IV_LEN + TAG_LEN)), decipher.final()]).toString('utf8');
}

export function tryDecrypt(payload) {
  try {
    return decrypt(payload);
  } catch {
    return null;
  }
}

import type { CryptoMeta, WrappedKeyBlob } from "./types";

const PBKDF2_ITERATIONS = 310_000;
const RECOVERY_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

function getSubtle(): SubtleCrypto {
  if (!globalThis.crypto || !globalThis.crypto.subtle) {
    throw new Error("当前浏览器环境不支持 Web Crypto API（请使用 HTTPS 或 localhost）");
  }
  return globalThis.crypto.subtle;
}

function toBase64(bytes: Uint8Array): string {
  let binary = "";
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

function fromBase64(b64: string): Uint8Array {
  const binary = atob(b64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

function randomBytes(length: number): Uint8Array {
  const arr = new Uint8Array(length);
  globalThis.crypto.getRandomValues(arr);
  return arr;
}

/**
 * Generate a high-entropy human-readable Recovery Key: WTP-XXXX-XXXX-XXXX-XXXX-XXXX (~100 bits)
 */
export function generateRecoveryKey(): string {
  const bytes = randomBytes(20);
  const chars: string[] = [];
  for (let i = 0; i < bytes.length; i += 1) {
    chars.push(RECOVERY_ALPHABET[bytes[i] % RECOVERY_ALPHABET.length]);
  }
  const groups: string[] = [];
  for (let i = 0; i < 20; i += 4) {
    groups.push(chars.slice(i, i + 4).join(""));
  }
  return `WTP-${groups.join("-")}`;
}

async function deriveWrappingKey(
  secretText: string,
  salt: Uint8Array,
  iterations: number
): Promise<CryptoKey> {
  const subtle = getSubtle();
  const enc = new TextEncoder();
  const baseKey = await subtle.importKey(
    "raw",
    enc.encode(secretText.trim()),
    "PBKDF2",
    false,
    ["deriveKey"]
  );
  return subtle.deriveKey(
    {
      name: "PBKDF2",
      salt: salt as BufferSource,
      iterations,
      hash: "SHA-256",
    },
    baseKey,
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt", "decrypt"]
  );
}

async function wrapDek(
  rawDek: Uint8Array,
  secretText: string,
  iterations: number
): Promise<WrappedKeyBlob> {
  const subtle = getSubtle();
  const salt = randomBytes(16);
  const iv = randomBytes(12);
  const kek = await deriveWrappingKey(secretText, salt, iterations);
  const encrypted = await subtle.encrypt(
    { name: "AES-GCM", iv: iv as BufferSource },
    kek,
    rawDek as BufferSource
  );
  return {
    salt: toBase64(salt),
    iv: toBase64(iv),
    ciphertext: toBase64(new Uint8Array(encrypted)),
  };
}

async function unwrapDek(
  blob: WrappedKeyBlob,
  secretText: string,
  iterations: number
): Promise<Uint8Array> {
  const subtle = getSubtle();
  const salt = fromBase64(blob.salt);
  const iv = fromBase64(blob.iv);
  const ciphertext = fromBase64(blob.ciphertext);
  const kek = await deriveWrappingKey(secretText, salt, iterations);
  const decrypted = await subtle.decrypt(
    { name: "AES-GCM", iv: iv as BufferSource },
    kek,
    ciphertext as BufferSource
  );
  return new Uint8Array(decrypted);
}

export interface EncryptedEnvelope {
  payload: string;
  cryptoMeta: CryptoMeta;
  rawDek: Uint8Array;
}

/**
 * Encrypt plaintext JSON with a fresh 256-bit DEK wrapped by both passphrase and recovery key.
 */
export async function createEncryptedEnvelope(
  plaintextJson: string,
  passphrase: string,
  recoveryKey: string,
  iterations: number = PBKDF2_ITERATIONS
): Promise<EncryptedEnvelope> {
  const subtle = getSubtle();
  const rawDek = randomBytes(32);
  const dekKey = await subtle.importKey(
    "raw",
    rawDek as BufferSource,
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt"]
  );
  const iv = randomBytes(12);
  const encrypted = await subtle.encrypt(
    { name: "AES-GCM", iv: iv as BufferSource },
    dekKey,
    new TextEncoder().encode(plaintextJson)
  );
  const [wrappedPw, wrappedRk] = await Promise.all([
    wrapDek(rawDek, passphrase, iterations),
    wrapDek(rawDek, recoveryKey, iterations),
  ]);

  return {
    payload: toBase64(new Uint8Array(encrypted)),
    cryptoMeta: {
      version: 1,
      alg: "AES-GCM",
      kdf: "PBKDF2-SHA256",
      iterations,
      iv: toBase64(iv),
      wrapped_dek_pw: wrappedPw,
      wrapped_dek_rk: wrappedRk,
    },
    rawDek,
  };
}

/**
 * Re-encrypt updated plaintext JSON using an already-unlocked DEK (fast, no PBKDF2 re-derivation).
 */
export async function encryptWithExistingDek(
  plaintextJson: string,
  rawDek: Uint8Array,
  existingMeta: CryptoMeta
): Promise<{ payload: string; cryptoMeta: CryptoMeta }> {
  const subtle = getSubtle();
  const dekKey = await subtle.importKey(
    "raw",
    rawDek as BufferSource,
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt"]
  );
  const iv = randomBytes(12);
  const encrypted = await subtle.encrypt(
    { name: "AES-GCM", iv: iv as BufferSource },
    dekKey,
    new TextEncoder().encode(plaintextJson)
  );
  return {
    payload: toBase64(new Uint8Array(encrypted)),
    cryptoMeta: {
      ...existingMeta,
      iv: toBase64(iv),
    },
  };
}

/**
 * Unlock and decrypt payload using either user passphrase or Recovery Key.
 */
export async function decryptEnvelope(
  ciphertextB64: string,
  meta: CryptoMeta,
  secretText: string,
  mode: "passphrase" | "recovery_key" = "passphrase"
): Promise<{ plaintextJson: string; rawDek: Uint8Array }> {
  const subtle = getSubtle();
  const blob = mode === "recovery_key" ? meta.wrapped_dek_rk : meta.wrapped_dek_pw;
  const rawDek = await unwrapDek(blob, secretText, meta.iterations);
  const dekKey = await subtle.importKey(
    "raw",
    rawDek as BufferSource,
    { name: "AES-GCM", length: 256 },
    false,
    ["decrypt"]
  );
  const decrypted = await subtle.decrypt(
    { name: "AES-GCM", iv: fromBase64(meta.iv) as BufferSource },
    dekKey,
    fromBase64(ciphertextB64) as BufferSource
  );
  return {
    plaintextJson: new TextDecoder().decode(decrypted),
    rawDek,
  };
}

"use client";

// Per-file encryption. See docs/encryption.md.
import { b64decode, b64encode, concat, hex, randomBytes, toBytes, utf8, type Bytes } from "./encoding";
import type { VaultKeys } from "./vault-keys";

const TAG = 16;
/** One encrypted segment is exactly one Telegram part (512 KiB). */
export const SEGMENT_CIPHER = 512 * 1024;
export const SEGMENT_PLAIN = SEGMENT_CIPHER - TAG; // 524,272

export type FileCrypto = { key: CryptoKey; nonce: Bytes };

export function cipherSize(plainSize: number) {
  const segments = Math.max(1, Math.ceil(plainSize / SEGMENT_PLAIN));
  return plainSize + segments * TAG;
}

// ── file keys ───────────────────────────────────────────────────────────────

export async function newFileKey(vault: VaultKeys) {
  const raw = randomBytes(32);
  const nonce = randomBytes(8);
  const iv = randomBytes(12);
  const wrapped = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv }, vault.wrapKey, raw));
  const key = await crypto.subtle.importKey("raw", raw, "AES-GCM", false, ["encrypt", "decrypt"]);
  raw.fill(0);
  return {
    fc: { key, nonce } as FileCrypto,
    wrappedKey: `${b64encode(iv)}.${b64encode(wrapped)}`,
    encNonce: b64encode(nonce),
  };
}

export async function openFileKey(vault: VaultKeys, wrappedKey: string, encNonce: string): Promise<FileCrypto> {
  const [iv, ct] = wrappedKey.split(".");
  const raw = new Uint8Array(await crypto.subtle.decrypt({ name: "AES-GCM", iv: b64decode(iv) }, vault.wrapKey, b64decode(ct)));
  const key = await crypto.subtle.importKey("raw", raw, "AES-GCM", false, ["encrypt", "decrypt"]);
  raw.fill(0);
  return { key, nonce: b64decode(encNonce) };
}

// ── segments ────────────────────────────────────────────────────────────────

function segmentIv(nonce: Bytes, index: number): Bytes {
  const iv = new Uint8Array(12);
  iv.set(nonce, 0);
  new DataView(iv.buffer).setUint32(8, index, false);
  return iv;
}

const aad = (isLast: boolean) => new Uint8Array([isLast ? 1 : 0]);

export async function encryptSegment(fc: FileCrypto, index: number, plain: Bytes, isLast: boolean): Promise<Bytes> {
  return new Uint8Array(
    await crypto.subtle.encrypt({ name: "AES-GCM", iv: segmentIv(fc.nonce, index), additionalData: aad(isLast) }, fc.key, plain),
  );
}

export async function decryptSegment(fc: FileCrypto, index: number, cipher: Bytes, isLast: boolean): Promise<Bytes> {
  try {
    return new Uint8Array(
      await crypto.subtle.decrypt({ name: "AES-GCM", iv: segmentIv(fc.nonce, index), additionalData: aad(isLast) }, fc.key, cipher),
    );
  } catch {
    throw new Error(`Decryption failed at segment ${index}: the file is corrupted or was tampered with`);
  }
}

/**
 * Wraps a plaintext sink so it can be fed ciphertext in arbitrary pieces.
 * Splits the stream into 512 KiB frames and decrypts each in order.
 */
export function decryptingSink(fc: FileCrypto, totalCipher: number, sink: (d: Uint8Array) => Promise<void> | void) {
  let pending: Uint8Array[] = [];
  let pendingLen = 0;
  let consumed = 0; // ciphertext bytes already decrypted
  let index = 0;

  async function emit(frameLen: number) {
    const all = concat(...pending);
    const frame = all.subarray(0, frameLen);
    const rest = all.subarray(frameLen);
    pending = rest.length ? [rest] : [];
    pendingLen = rest.length;
    consumed += frameLen;
    await sink(await decryptSegment(fc, index++, toBytes(frame), consumed === totalCipher));
  }

  return {
    async write(piece: Uint8Array) {
      pending.push(piece);
      pendingLen += piece.length;
      while (pendingLen >= SEGMENT_CIPHER && consumed + SEGMENT_CIPHER <= totalCipher) await emit(SEGMENT_CIPHER);
    },
    async finish() {
      if (pendingLen > 0) await emit(pendingLen);
      if (consumed !== totalCipher) throw new Error("Encrypted file is truncated");
    },
  };
}

// ── small blobs (thumbnails) ────────────────────────────────────────────────

export async function encryptBlob(key: CryptoKey, blob: Blob): Promise<Blob> {
  const iv = randomBytes(12);
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv }, key, toBytes(await blob.arrayBuffer())));
  return new Blob([concat(iv, ct)], { type: "application/octet-stream" });
}

export async function decryptBlob(key: CryptoKey, blob: Blob, type: string): Promise<Blob> {
  const data = toBytes(await blob.arrayBuffer());
  const pt = await crypto.subtle.decrypt({ name: "AES-GCM", iv: data.subarray(0, 12) }, key, data.subarray(12));
  return new Blob([pt], { type });
}

// ── names, captions, dedupe ids ─────────────────────────────────────────────

const NAME_PREFIX = "enc:v1:";

export async function encryptName(vault: VaultKeys, name: string): Promise<string> {
  const iv = randomBytes(12);
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv }, vault.nameKey, utf8.encode(name)));
  return `${NAME_PREFIX}${b64encode(iv)}:${b64encode(ct)}`;
}

export async function decryptName(vault: VaultKeys, value: string): Promise<string> {
  if (!value.startsWith(NAME_PREFIX)) return value;
  try {
    const [iv, ct] = value.slice(NAME_PREFIX.length).split(":");
    return utf8.decode(new Uint8Array(await crypto.subtle.decrypt({ name: "AES-GCM", iv: b64decode(iv) }, vault.nameKey, b64decode(ct))));
  } catch {
    return "🔒 (unreadable name)";
  }
}

export async function encryptCaption(vault: VaultKeys, meta: unknown): Promise<string> {
  const iv = randomBytes(12);
  const ct = new Uint8Array(
    await crypto.subtle.encrypt({ name: "AES-GCM", iv }, vault.nameKey, utf8.encode(JSON.stringify(meta))),
  );
  return `#teleshelf v1e ${b64encode(concat(iv, ct))}`;
}

/** Keyed dedupe id: hides the content hash from the server. */
export async function vaultDedupeId(vault: VaultKeys, sha256Hex: string): Promise<string> {
  return hex(new Uint8Array(await crypto.subtle.sign("HMAC", vault.macKey, utf8.encode(sha256Hex))));
}

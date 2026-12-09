"use client";

// Vault key management. See docs/encryption.md.
import { argon2id } from "hash-wasm";
import { b64decode, b64encode, base32Decode, base32Encode, randomBytes, utf8, type Bytes } from "./encoding";

const DK_BYTES = 32;
const RECOVERY_BYTES = 32;
const HKDF_SALT = utf8.encode("tele-shelf/v1");

export type KdfParams = { alg: "argon2id"; memKiB: number; iterations: number; parallelism: number; salt: string };

/** What the server stores (User.vaultKeys). Contains no usable secret. */
export type VaultKeysRecord = {
  v: 1;
  kdf: KdfParams;
  wrappedByPassphrase: string; // iv.ct (DK under KEK_pass)
  wrappedByRecovery: string; // iv.ct (DK under KEK_rec)
  createdAt: string;
};

/** Unlocked, in-memory keys. Non-extractable. */
export type VaultKeys = { wrapKey: CryptoKey; nameKey: CryptoKey; macKey: CryptoKey };

const DEFAULT_KDF = { memKiB: 64 * 1024, iterations: 3, parallelism: 1 };

// ── wrapping helpers ────────────────────────────────────────────────────────

async function aesKey(raw: Bytes, usages: KeyUsage[]) {
  return crypto.subtle.importKey("raw", raw, "AES-GCM", false, usages);
}

async function wrapBytes(kek: CryptoKey, data: Bytes): Promise<string> {
  const iv = randomBytes(12);
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv }, kek, data));
  return `${b64encode(iv)}.${b64encode(ct)}`;
}

async function unwrapBytes(kek: CryptoKey, wrapped: string): Promise<Bytes> {
  const [iv, ct] = wrapped.split(".");
  return new Uint8Array(await crypto.subtle.decrypt({ name: "AES-GCM", iv: b64decode(iv) }, kek, b64decode(ct)));
}

// ── KEKs ────────────────────────────────────────────────────────────────────

async function passphraseKek(passphrase: string, kdf: KdfParams): Promise<CryptoKey> {
  const raw = await argon2id({
    password: passphrase.normalize("NFKC"),
    salt: b64decode(kdf.salt),
    memorySize: kdf.memKiB,
    iterations: kdf.iterations,
    parallelism: kdf.parallelism,
    hashLength: 32,
    outputType: "binary",
  });
  return aesKey(new Uint8Array(raw), ["encrypt", "decrypt"]);
}

async function recoveryKek(recovery: Bytes): Promise<CryptoKey> {
  const base = await crypto.subtle.importKey("raw", recovery, "HKDF", false, ["deriveKey"]);
  return crypto.subtle.deriveKey(
    { name: "HKDF", hash: "SHA-256", salt: HKDF_SALT, info: utf8.encode("recovery-kek") },
    base,
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt", "decrypt"],
  );
}

// ── DK → working keys ───────────────────────────────────────────────────────

async function deriveVaultKeys(dk: Bytes): Promise<VaultKeys> {
  const base = await crypto.subtle.importKey("raw", dk, "HKDF", false, ["deriveKey"]);
  const derive = (info: string, alg: AesKeyGenParams | HmacKeyGenParams, usages: KeyUsage[]) =>
    crypto.subtle.deriveKey({ name: "HKDF", hash: "SHA-256", salt: HKDF_SALT, info: utf8.encode(info) }, base, alg, false, usages);
  const [wrapKey, nameKey, macKey] = await Promise.all([
    derive("wrap-key", { name: "AES-GCM", length: 256 }, ["encrypt", "decrypt"]),
    derive("name-key", { name: "AES-GCM", length: 256 }, ["encrypt", "decrypt"]),
    derive("mac-key", { name: "HMAC", hash: "SHA-256", length: 256 }, ["sign"]),
  ]);
  return { wrapKey, nameKey, macKey };
}

// ── recovery key formatting ─────────────────────────────────────────────────

export function formatRecoveryKey(raw: Uint8Array): string {
  return base32Encode(raw).match(/.{1,4}/g)!.join("-");
}

function parseRecoveryKey(text: string): Bytes {
  return base32Decode(text, RECOVERY_BYTES);
}

// ── public API ──────────────────────────────────────────────────────────────

/** Creates a new vault. Returns the record to store, the recovery key to show once, and unlocked keys. */
export async function createVault(passphrase: string) {
  const dk = randomBytes(DK_BYTES);
  const recovery = randomBytes(RECOVERY_BYTES);
  const kdf: KdfParams = { alg: "argon2id", ...DEFAULT_KDF, salt: b64encode(randomBytes(16)) };

  const [kekPass, kekRec] = await Promise.all([passphraseKek(passphrase, kdf), recoveryKek(recovery)]);
  const record: VaultKeysRecord = {
    v: 1,
    kdf,
    wrappedByPassphrase: await wrapBytes(kekPass, dk),
    wrappedByRecovery: await wrapBytes(kekRec, dk),
    createdAt: new Date().toISOString(),
  };
  const keys = await deriveVaultKeys(dk);
  const recoveryKey = formatRecoveryKey(recovery);
  dk.fill(0);
  recovery.fill(0);
  return { record, recoveryKey, keys };
}

export class WrongSecretError extends Error {}

async function unwrapDk(kek: CryptoKey, wrapped: string): Promise<Bytes> {
  try {
    return await unwrapBytes(kek, wrapped);
  } catch {
    throw new WrongSecretError("Wrong passphrase or recovery key");
  }
}

export async function unlockWithPassphrase(record: VaultKeysRecord, passphrase: string): Promise<VaultKeys> {
  const dk = await unwrapDk(await passphraseKek(passphrase, record.kdf), record.wrappedByPassphrase);
  try {
    return await deriveVaultKeys(dk);
  } finally {
    dk.fill(0);
  }
}

/**
 * Sets a new passphrase, proving access with either the current passphrase
 * or the recovery key. Returns the updated record and unlocked keys.
 */
export async function resetPassphrase(
  record: VaultKeysRecord,
  proof: { passphrase: string } | { recoveryKey: string },
  newPassphrase: string,
) {
  const dk =
    "passphrase" in proof
      ? await unwrapDk(await passphraseKek(proof.passphrase, record.kdf), record.wrappedByPassphrase)
      : await unwrapDk(await recoveryKek(parseRecoveryKey(proof.recoveryKey)), record.wrappedByRecovery);
  try {
    const kdf: KdfParams = { alg: "argon2id", ...DEFAULT_KDF, salt: b64encode(randomBytes(16)) };
    const updated: VaultKeysRecord = {
      ...record,
      kdf,
      wrappedByPassphrase: await wrapBytes(await passphraseKek(newPassphrase, kdf), dk),
    };
    return { record: updated, keys: await deriveVaultKeys(dk) };
  } finally {
    dk.fill(0);
  }
}

"use client";

// Reads stored files, transparently decrypting Vault files.
import type { Api } from "telegram";
import { getAuthorizedClient } from "@/lib/telegram/client";
import { streamFile } from "@/lib/telegram/download";
import { decryptBlob, decryptingSink, openFileKey, type FileCrypto } from "@/lib/crypto/file-crypto";
import { vaultKeys } from "@/stores/vault";
import type { FileDTO } from "@/types";

const keyCache = new WeakMap<object, Map<string, Promise<FileCrypto>>>();

/** File key for a vault file (cached per unlocked session). */
export function fileCrypto(file: FileDTO): Promise<FileCrypto> {
  if (!file.encrypted || !file.wrappedKey || !file.encNonce) throw new Error("Not an encrypted file");
  const vk = vaultKeys(); // throws VAULT_LOCKED
  let perVault = keyCache.get(vk);
  if (!perVault) keyCache.set(vk, (perVault = new Map()));
  let p = perVault.get(file.id);
  if (!p) {
    p = openFileKey(vk, file.wrappedKey, file.encNonce);
    perVault.set(file.id, p);
  }
  return p;
}

/** Bytes transferred from Telegram (ciphertext size for vault files). */
export function storedBytes(file: FileDTO) {
  return file.chunks.reduce((n, c) => n + Number(c.size), 0);
}

/** Streams the file's plaintext to `sink`. `onBytes` counts transferred bytes (see storedBytes). */
export async function streamPlain(
  peer: Api.TypeInputPeer,
  file: FileDTO,
  sink: (d: Uint8Array) => Promise<void> | void,
  onBytes?: (n: number) => void,
  signal?: AbortSignal,
) {
  const client = await getAuthorizedClient();
  if (!file.encrypted) return streamFile(client, peer, file.chunks, sink, onBytes, signal);
  const ds = decryptingSink(await fileCrypto(file), storedBytes(file), sink);
  await streamFile(client, peer, file.chunks, (d) => ds.write(d), onBytes, signal);
  await ds.finish();
}

export async function plainBlob(
  peer: Api.TypeInputPeer,
  file: FileDTO,
  onBytes?: (n: number) => void,
  signal?: AbortSignal,
): Promise<Blob> {
  const parts: Uint8Array[] = [];
  await streamPlain(peer, file, (d) => void parts.push(d), onBytes, signal);
  return new Blob(parts as BlobPart[], { type: file.mimeType });
}

/** For the thumbnail loader: decrypts a vault file's thumbnail. */
export async function decryptThumb(file: FileDTO, blob: Blob): Promise<Blob> {
  return decryptBlob((await fileCrypto(file)).key, blob, "image/webp");
}

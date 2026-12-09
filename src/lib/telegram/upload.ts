"use client";

// Streaming, chunked upload straight from the browser to Telegram.
// Data is read part by part (512 KB, never the whole file in memory) from a
// PartSource, and split into several Telegram documents when larger than
// PARTS_PER_CHUNK parts (FR-F4). Encrypted sources yield one encrypted
// segment per part (docs/encryption.md).
//
// Note: `Buffer` is deliberately NOT imported. GramJS checks `instanceof Buffer`
// against the Buffer that the bundler injects as a global; importing the
// "buffer" package here gives a different class and GramJS rejects it.
import { Api, errors, type TelegramClient } from "telegram";
import { generateRandomLong } from "telegram/Helpers";
import { encryptSegment, SEGMENT_PLAIN, type FileCrypto } from "@/lib/crypto/file-crypto";

export const PART_SIZE = 512 * 1024; // Telegram's max part size
export const PARTS_PER_CHUNK = 3800; // Telegram allows 4000 parts (≈2 GB); keep a margin
export const CHUNK_BYTES = PART_SIZE * PARTS_PER_CHUNK; // ≈1.86 GiB per Telegram document
const BIG_FILE_THRESHOLD = 10 * 1024 * 1024; // above this Telegram requires SaveBigFilePart
const WORKERS = 6; // parallel part uploads

export type UploadedChunk = { index: number; messageId: number; size: number };

type Peer = Api.TypeInputPeer;

/** Where upload bytes come from. Every part except the last is exactly PART_SIZE. */
export type PartSource = {
  totalBytes: number; // bytes that will be uploaded (ciphertext size when encrypted)
  partCount: number;
  readPart: (index: number) => Promise<Uint8Array>;
};

export function plainSource(file: Blob): PartSource {
  return {
    totalBytes: file.size,
    partCount: Math.max(1, Math.ceil(file.size / PART_SIZE)),
    readPart: async (i) => new Uint8Array(await file.slice(i * PART_SIZE, (i + 1) * PART_SIZE).arrayBuffer()),
  };
}

/** Encrypts on the fly: plaintext segment i → ciphertext part i (exactly 512 KiB, except the last). */
export function encryptedSource(file: Blob, fc: FileCrypto): PartSource {
  const partCount = Math.max(1, Math.ceil(file.size / SEGMENT_PLAIN));
  return {
    totalBytes: file.size + partCount * (PART_SIZE - SEGMENT_PLAIN),
    partCount,
    readPart: async (i) => {
      const plain = new Uint8Array(await file.slice(i * SEGMENT_PLAIN, (i + 1) * SEGMENT_PLAIN).arrayBuffer());
      return encryptSegment(fc, i, plain, i === partCount - 1);
    },
  };
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Retries transient failures; honours Telegram FLOOD_WAIT. */
async function withRetry<T>(fn: () => Promise<T>, signal?: AbortSignal, attempts = 5): Promise<T> {
  for (let i = 0; ; i++) {
    signal?.throwIfAborted();
    try {
      return await fn();
    } catch (e) {
      if (e instanceof errors.FloodWaitError) {
        await sleep((e.seconds + 1) * 1000);
        continue; // flood waits don't count as attempts
      }
      if (i >= attempts - 1) throw e;
      await sleep(Math.min(30_000, 1000 * 2 ** i));
    }
  }
}

/** Uploads parts [first, first+count) of a source as one Telegram file. */
async function uploadParts(
  client: TelegramClient,
  source: PartSource,
  first: number,
  count: number,
  chunkBytes: number,
  name: string,
  onBytes: (n: number) => void,
  signal?: AbortSignal,
): Promise<Api.TypeInputFile> {
  const fileId = generateRandomLong();
  const isBig = chunkBytes > BIG_FILE_THRESHOLD;
  let next = 0;

  const worker = async () => {
    for (;;) {
      const part = next++;
      if (part >= count) return;
      signal?.throwIfAborted();
      const data = await source.readPart(first + part);
      const bytes = Buffer.from(data.buffer, data.byteOffset, data.byteLength);
      await withRetry(
        () =>
          client.invoke(
            isBig
              ? new Api.upload.SaveBigFilePart({ fileId, filePart: part, fileTotalParts: count, bytes })
              : new Api.upload.SaveFilePart({ fileId, filePart: part, bytes }),
          ),
        signal,
      );
      onBytes(bytes.length);
    }
  };
  await Promise.all(Array.from({ length: Math.min(WORKERS, count) }, worker));

  return isBig
    ? new Api.InputFileBig({ id: fileId, parts: count, name })
    : new Api.InputFile({ id: fileId, parts: count, name, md5Checksum: "" });
}

/** Sends an uploaded file as a document (forceFile: never recompressed). Returns the message id. */
async function sendDocument(
  client: TelegramClient,
  peer: Peer,
  file: Api.TypeInputFile,
  mimeType: string,
  fileName: string,
  caption: string,
  signal?: AbortSignal,
): Promise<number> {
  const randomId = generateRandomLong();
  const updates = await withRetry(
    () =>
      client.invoke(
        new Api.messages.SendMedia({
          peer,
          media: new Api.InputMediaUploadedDocument({
            file,
            mimeType: mimeType || "application/octet-stream",
            attributes: [new Api.DocumentAttributeFilename({ fileName })],
            forceFile: true,
          }),
          message: caption,
          randomId,
        }),
      ),
    signal,
  );

  if (updates instanceof Api.Updates || updates instanceof Api.UpdatesCombined) {
    for (const u of updates.updates) {
      if (u instanceof Api.UpdateMessageID && u.randomId?.equals(randomId)) return u.id;
    }
    for (const u of updates.updates) {
      if (u instanceof Api.UpdateNewChannelMessage && u.message instanceof Api.Message) return u.message.id;
    }
  }
  throw new Error("Could not determine the uploaded message id");
}

export type UploadOptions = {
  /** Telegram-visible file name for chunk i of count. */
  name: (index: number, count: number) => string;
  /** Telegram-visible mime type. */
  mimeType: string;
  /** Caption for chunk i of count (recovery metadata, see PROJECT_REQUIREMENTS §4). */
  caption: (index: number, count: number) => Promise<string> | string;
  onBytes: (n: number) => void;
  signal?: AbortSignal;
};

export async function uploadToChannel(
  client: TelegramClient,
  peer: Peer,
  source: PartSource,
  opts: UploadOptions,
): Promise<UploadedChunk[]> {
  if (source.totalBytes === 0) throw new Error("Empty files can't be stored in Telegram");
  const count = Math.ceil(source.partCount / PARTS_PER_CHUNK);
  const chunks: UploadedChunk[] = [];

  for (let i = 0; i < count; i++) {
    const first = i * PARTS_PER_CHUNK;
    const parts = Math.min(PARTS_PER_CHUNK, source.partCount - first);
    const bytes = Math.min(CHUNK_BYTES, source.totalBytes - first * PART_SIZE);
    const input = await uploadParts(client, source, first, parts, bytes, opts.name(i, count), opts.onBytes, opts.signal);
    const messageId = await sendDocument(client, peer, input, opts.mimeType, opts.name(i, count), await opts.caption(i, count), opts.signal);
    chunks.push({ index: i, messageId, size: bytes });
  }
  return chunks;
}

/** Uploads a thumbnail (already encrypted, for vault files) as its own small message. */
export async function uploadThumbnail(
  client: TelegramClient,
  peer: Peer,
  blob: Blob,
  opts: { name: string; caption: string; signal?: AbortSignal },
): Promise<number> {
  const [chunk] = await uploadToChannel(client, peer, plainSource(blob), {
    name: () => opts.name,
    mimeType: blob.type || "application/octet-stream",
    caption: () => opts.caption,
    onBytes: () => {},
    signal: opts.signal,
  });
  return chunk.messageId;
}

/** Deletes messages from the storage channel (in batches of 100). */
export async function deleteChannelMessages(client: TelegramClient, peer: Peer, ids: number[]) {
  for (let i = 0; i < ids.length; i += 100) {
    await withRetry(() => client.deleteMessages(peer, ids.slice(i, i + 100), { revoke: true }));
  }
}

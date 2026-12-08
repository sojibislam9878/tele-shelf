"use client";

// Streaming, chunked upload straight from the browser to Telegram.
// Reads the File in 512 KB parts (never the whole file in memory) and splits
// files larger than CHUNK_BYTES into several Telegram documents (FR-F4).
// Note: `Buffer` is deliberately NOT imported. GramJS checks `instanceof Buffer`
// against the Buffer that the bundler injects as a global; importing the
// "buffer" package here gives a different class and GramJS rejects it.
import { Api, errors, type TelegramClient } from "telegram";
import { generateRandomLong } from "telegram/Helpers";

export const PART_SIZE = 512 * 1024; // Telegram's max part size
export const PARTS_PER_CHUNK = 3800; // Telegram allows 4000 parts (≈2 GB); keep a margin
export const CHUNK_BYTES = PART_SIZE * PARTS_PER_CHUNK; // ≈1.86 GiB per Telegram document
const BIG_FILE_THRESHOLD = 10 * 1024 * 1024; // above this Telegram requires SaveBigFilePart
const WORKERS = 6; // parallel part uploads

export type UploadedChunk = { index: number; messageId: number; size: number };

type Peer = Api.TypeInputPeer;

export function chunkCount(size: number) {
  return Math.max(1, Math.ceil(size / CHUNK_BYTES));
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

async function uploadParts(
  client: TelegramClient,
  blob: Blob,
  name: string,
  onBytes: (n: number) => void,
  signal?: AbortSignal,
): Promise<Api.TypeInputFile> {
  const fileId = generateRandomLong();
  const totalParts = Math.ceil(blob.size / PART_SIZE);
  const isBig = blob.size > BIG_FILE_THRESHOLD;
  let next = 0;

  const worker = async () => {
    for (;;) {
      const part = next++;
      if (part >= totalParts) return;
      signal?.throwIfAborted();
      const bytes = Buffer.from(await blob.slice(part * PART_SIZE, (part + 1) * PART_SIZE).arrayBuffer());
      await withRetry(
        () =>
          client.invoke(
            isBig
              ? new Api.upload.SaveBigFilePart({ fileId, filePart: part, fileTotalParts: totalParts, bytes })
              : new Api.upload.SaveFilePart({ fileId, filePart: part, bytes }),
          ),
        signal,
      );
      onBytes(bytes.length);
    }
  };
  await Promise.all(Array.from({ length: Math.min(WORKERS, totalParts) }, worker));

  return isBig
    ? new Api.InputFileBig({ id: fileId, parts: totalParts, name })
    : new Api.InputFile({ id: fileId, parts: totalParts, name, md5Checksum: "" });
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
  /** Caption for chunk i of count (recovery metadata, see PROJECT_REQUIREMENTS §4). */
  caption: (index: number, count: number) => string;
  onBytes: (n: number) => void;
  signal?: AbortSignal;
};

export async function uploadFileToChannel(
  client: TelegramClient,
  peer: Peer,
  file: File,
  opts: UploadOptions,
): Promise<UploadedChunk[]> {
  if (file.size === 0) throw new Error("Empty files can't be stored in Telegram");
  const count = chunkCount(file.size);
  const chunks: UploadedChunk[] = [];

  for (let i = 0; i < count; i++) {
    const blob = file.slice(i * CHUNK_BYTES, (i + 1) * CHUNK_BYTES);
    const name = count > 1 ? `${file.name}.part${i + 1}of${count}` : file.name;
    const input = await uploadParts(client, blob, name, opts.onBytes, opts.signal);
    const messageId = await sendDocument(client, peer, input, file.type, name, opts.caption(i, count), opts.signal);
    chunks.push({ index: i, messageId, size: blob.size });
  }
  return chunks;
}

/** Uploads a thumbnail as its own small message. Returns the message id. */
export async function uploadThumbnail(
  client: TelegramClient,
  peer: Peer,
  blob: Blob,
  sha256: string,
  signal?: AbortSignal,
): Promise<number> {
  const file = new File([blob], `${sha256.slice(0, 16)}.thumb.webp`, { type: "image/webp" });
  const [chunk] = await uploadFileToChannel(client, peer, file, {
    caption: () => `#teleshelf-thumb v1 ${JSON.stringify({ h: sha256 })}`,
    onBytes: () => {},
    signal,
  });
  return chunk.messageId;
}

/** Deletes messages from the storage channel (in batches of 100). */
export async function deleteChannelMessages(client: TelegramClient, peer: Peer, ids: number[]) {
  for (let i = 0; i < ids.length; i += 100) {
    await withRetry(() => client.deleteMessages(peer, ids.slice(i, i + 100), { revoke: true }));
  }
}

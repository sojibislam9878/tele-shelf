"use client";

import bigInt from "big-integer";
import { Api, errors, type TelegramClient } from "telegram";

const REQUEST_SIZE = 512 * 1024; // Telegram max for upload.GetFile
const PARALLEL = 6; // requests in flight per file

export type ChunkRef = { index: number; messageId: number };

type Doc = Api.Document;

function docLocation(doc: Doc) {
  return new Api.InputDocumentFileLocation({
    id: doc.id,
    accessHash: doc.accessHash,
    fileReference: doc.fileReference,
    thumbSize: "",
  });
}

async function getDocuments(client: TelegramClient, peer: Api.TypeInputPeer, ids: number[]): Promise<(Doc | null)[]> {
  const out: (Doc | null)[] = [];
  for (let i = 0; i < ids.length; i += 100) {
    const msgs = await client.getMessages(peer, { ids: ids.slice(i, i + 100) });
    for (const m of msgs) {
      const doc = m?.media instanceof Api.MessageMediaDocument ? m.media.document : undefined;
      out.push(doc instanceof Api.Document ? doc : null);
    }
  }
  return out;
}

/**
 * Downloads one Telegram document with PARALLEL concurrent requests,
 * delivering pieces to `sink` strictly in order. Memory use stays at
 * roughly PARALLEL × 512 KB regardless of file size.
 */
async function streamDocument(
  client: TelegramClient,
  doc: Doc,
  sink: (data: Uint8Array) => Promise<void> | void,
  onBytes?: (n: number) => void,
  signal?: AbortSignal,
) {
  const size = doc.size.toJSNumber();
  const parts = Math.ceil(size / REQUEST_SIZE);
  const location = docLocation(doc);
  let dcId = doc.dcId;

  const fetchPart = async (part: number, attempt = 0): Promise<Uint8Array> => {
    signal?.throwIfAborted();
    try {
      const sender = await client.getSender(dcId);
      const res = await client.invokeWithSender(
        new Api.upload.GetFile({ location, offset: bigInt(part * REQUEST_SIZE), limit: REQUEST_SIZE, precise: false }),
        sender,
      );
      if (!(res instanceof Api.upload.File)) throw new Error("CDN downloads are not supported");
      return res.bytes;
    } catch (e) {
      if (e instanceof errors.FileMigrateError) {
        dcId = e.newDc;
        return fetchPart(part, attempt);
      }
      if (e instanceof errors.FloodWaitError) {
        await new Promise((r) => setTimeout(r, (e.seconds + 1) * 1000));
        return fetchPart(part, attempt);
      }
      if (attempt < 4) {
        await new Promise((r) => setTimeout(r, 1000 * 2 ** attempt));
        return fetchPart(part, attempt + 1);
      }
      throw e;
    }
  };

  // Sliding window: keep up to PARALLEL requests in flight, consume in order.
  const inFlight = new Map<number, Promise<Uint8Array>>();
  let nextToStart = 0;
  for (let part = 0; part < parts; part++) {
    while (nextToStart < parts && inFlight.size < PARALLEL) {
      inFlight.set(nextToStart, fetchPart(nextToStart));
      nextToStart++;
    }
    const data = await inFlight.get(part)!;
    inFlight.delete(part);
    signal?.throwIfAborted();
    await sink(data);
    onBytes?.(data.length);
  }
}

/** Streams a (possibly chunked) file from the storage channel, in order. */
export async function streamFile(
  client: TelegramClient,
  peer: Api.TypeInputPeer,
  chunks: ChunkRef[],
  sink: (data: Uint8Array) => Promise<void> | void,
  onBytes?: (n: number) => void,
  signal?: AbortSignal,
) {
  const ordered = [...chunks].sort((a, b) => a.index - b.index);
  const docs = await getDocuments(client, peer, ordered.map((c) => c.messageId));
  for (const [i, doc] of docs.entries()) {
    if (!doc) throw new Error(`Part ${i + 1} is missing from Telegram (message ${ordered[i].messageId} was deleted?)`);
    await streamDocument(client, doc, sink, onBytes, signal);
  }
}

/** Downloads several small documents (e.g. thumbnails) by message id. */
export async function downloadSmallFiles(
  client: TelegramClient,
  peer: Api.TypeInputPeer,
  messageIds: number[],
  mimeType: string,
): Promise<Map<number, Blob>> {
  const docs = await getDocuments(client, peer, messageIds);
  const result = new Map<number, Blob>();
  await Promise.all(
    docs.map(async (doc, i) => {
      if (!doc) return;
      const parts: Uint8Array[] = [];
      await streamDocument(client, doc, (d) => void parts.push(d));
      result.set(messageIds[i], new Blob(parts as BlobPart[], { type: mimeType }));
    }),
  );
  return result;
}

type SaveFilePickerWindow = Window & {
  showSaveFilePicker?: (opts: { suggestedName?: string }) => Promise<{
    createWritable: () => Promise<{ write: (d: Uint8Array) => Promise<void>; close: () => Promise<void>; abort: () => Promise<void> }>;
  }>;
};

/**
 * Saves a streamed file to disk. Uses the File System Access API (Chrome/Edge)
 * to write straight to disk; otherwise falls back to an in-memory Blob.
 * Must be called directly from a click handler (before any other await).
 */
export async function saveStreamToDisk(
  name: string,
  mimeType: string,
  produce: (sink: (d: Uint8Array) => Promise<void> | void) => Promise<void>,
) {
  const w = window as SaveFilePickerWindow;
  if (w.showSaveFilePicker) {
    let handle;
    try {
      handle = await w.showSaveFilePicker({ suggestedName: name });
    } catch (e) {
      if ((e as DOMException).name === "AbortError") return false; // user cancelled
      throw e;
    }
    const out = await handle.createWritable();
    try {
      await produce((d) => out.write(d));
      await out.close();
    } catch (e) {
      await out.abort().catch(() => {});
      throw e;
    }
    return true;
  }

  const parts: Uint8Array[] = [];
  await produce((d) => {
    parts.push(d);
  });
  const url = URL.createObjectURL(new Blob(parts as BlobPart[], { type: mimeType }));
  const a = Object.assign(document.createElement("a"), { href: url, download: name });
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
  return true;
}

/** Downloads a whole file into a Blob (for previews). */
export async function fileToBlob(
  client: TelegramClient,
  peer: Api.TypeInputPeer,
  chunks: ChunkRef[],
  mimeType: string,
  onBytes?: (n: number) => void,
  signal?: AbortSignal,
): Promise<Blob> {
  const parts: Uint8Array[] = [];
  await streamFile(client, peer, chunks, (d) => void parts.push(d), onBytes, signal);
  return new Blob(parts as BlobPart[], { type: mimeType });
}

/**
 * Downloads only the first `bytes` of each message's document (e.g. to read
 * EXIF, which sits at the start of a JPEG). `bytes` must be a multiple of 4096.
 */
export async function downloadHeads(
  client: TelegramClient,
  peer: Api.TypeInputPeer,
  messageIds: number[],
  bytes = 128 * 1024,
): Promise<Map<number, Blob>> {
  const docs = await getDocuments(client, peer, messageIds);
  const out = new Map<number, Blob>();
  await Promise.all(
    docs.map(async (doc, i) => {
      if (!doc) return;
      let dcId = doc.dcId;
      for (let attempt = 0; attempt < 4; attempt++) {
        try {
          const sender = await client.getSender(dcId);
          const res = await client.invokeWithSender(
            new Api.upload.GetFile({ location: docLocation(doc), offset: bigInt(0), limit: bytes, precise: false }),
            sender,
          );
          if (res instanceof Api.upload.File) out.set(messageIds[i], new Blob([res.bytes as BlobPart]));
          return;
        } catch (e) {
          if (e instanceof errors.FileMigrateError) dcId = e.newDc;
          else if (e instanceof errors.FloodWaitError) await new Promise((r) => setTimeout(r, (e.seconds + 1) * 1000));
          else await new Promise((r) => setTimeout(r, 1000 * 2 ** attempt));
        }
      }
    }),
  );
  return out;
}

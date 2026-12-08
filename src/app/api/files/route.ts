import { z } from "zod";
import { prisma } from "@/lib/db/prisma";
import { assertFolderOwned } from "@/lib/db/folders";
import { handle, HttpError, json, parseBody, requireSession } from "@/lib/api/server";

const Body = z.object({
  folderId: z.string().nullable(),
  name: z.string().trim().min(1).max(1024),
  mimeType: z.string().max(255),
  size: z.string().regex(/^\d+$/),
  sha256: z.string().regex(/^[0-9a-f]{64}$/),
  takenAt: z.iso.datetime().nullable().optional(),
  width: z.number().int().positive().nullable().optional(),
  height: z.number().int().positive().nullable().optional(),
  thumbMsgId: z.number().int().positive().nullable().optional(),
  chunks: z
    .array(z.object({ index: z.number().int().min(0), messageId: z.number().int().positive(), size: z.string().regex(/^\d+$/) }))
    .min(1),
});

// POST /api/files: record a file whose chunks the browser already uploaded to Telegram.
export const POST = handle(async (req: Request) => {
  const s = await requireSession();
  const body = await parseBody(req, Body);
  await assertFolderOwned(s.sub, body.folderId);

  const dupe = await prisma.file.findUnique({ where: { userId_sha256: { userId: s.sub, sha256: body.sha256 } } });
  if (dupe) throw new HttpError(409, "duplicate", "This file is already stored.");

  const file = await prisma.file.create({
    data: {
      userId: s.sub,
      folderId: body.folderId,
      name: body.name,
      mimeType: body.mimeType || "application/octet-stream",
      size: BigInt(body.size),
      sha256: body.sha256,
      // Always set, so the gallery can sort by it (falls back to upload time).
      takenAt: body.takenAt ? new Date(body.takenAt) : new Date(),
      width: body.width ?? null,
      height: body.height ?? null,
      thumbMsgId: body.thumbMsgId ?? null,
      chunks: { create: body.chunks.map((c) => ({ index: c.index, messageId: c.messageId, size: BigInt(c.size) })) },
    },
    include: { chunks: { orderBy: { index: "asc" } } },
  });
  return json({ file }, { status: 201 });
});

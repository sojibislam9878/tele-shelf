import { z } from "zod";
import { prisma } from "@/lib/db/prisma";
import { assertFolderInSpace } from "@/lib/db/folders";
import { handle, HttpError, json, parseBody, requireSession } from "@/lib/api/server";

const Body = z
  .object({
    folderId: z.string().nullable(),
    name: z.string().trim().min(1).max(2048), // vault names arrive encrypted (longer)
    mimeType: z.string().max(255),
    size: z.string().regex(/^\d+$/),
    sha256: z.string().regex(/^[0-9a-f]{64}$/), // vault: keyed HMAC, not the content hash
    takenAt: z.iso.datetime().nullable().optional(),
    width: z.number().int().positive().nullable().optional(),
    height: z.number().int().positive().nullable().optional(),
    thumbMsgId: z.number().int().positive().nullable().optional(),
    encrypted: z.boolean().optional(),
    wrappedKey: z.string().max(512).optional(),
    encNonce: z.string().max(32).optional(),
    latitude: z.number().min(-90).max(90).nullable().optional(),
    longitude: z.number().min(-180).max(180).nullable().optional(),
    city: z.string().max(200).nullable().optional(),
    country: z.string().max(200).nullable().optional(),
    chunks: z
      .array(z.object({ index: z.number().int().min(0), messageId: z.number().int().positive(), size: z.string().regex(/^\d+$/) }))
      .min(1),
  })
  .refine((b) => !b.encrypted || (b.wrappedKey && b.encNonce), { message: "Encrypted files need wrappedKey and encNonce" });

// POST /api/files: record a file whose chunks the browser already uploaded to Telegram.
export const POST = handle(async (req: Request) => {
  const s = await requireSession();
  const body = await parseBody(req, Body);
  const encrypted = body.encrypted ?? false;
  await assertFolderInSpace(s.sub, body.folderId, encrypted);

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
      encrypted,
      wrappedKey: encrypted ? body.wrappedKey : null,
      encNonce: encrypted ? body.encNonce : null,
      // Location is never stored for vault files.
      latitude: encrypted ? null : (body.latitude ?? null),
      longitude: encrypted ? null : (body.longitude ?? null),
      city: encrypted ? null : (body.city ?? null),
      country: encrypted ? null : (body.country ?? null),
      metaScanned: !encrypted && body.mimeType.startsWith("image/"),
      chunks: { create: body.chunks.map((c) => ({ index: c.index, messageId: c.messageId, size: BigInt(c.size) })) },
    },
    include: { chunks: { orderBy: { index: "asc" } } },
  });
  return json({ file }, { status: 201 });
});

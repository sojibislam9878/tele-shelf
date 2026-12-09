import { prisma } from "@/lib/db/prisma";
import { handle, HttpError, json, requireSession } from "@/lib/api/server";

// GET /api/files/check?sha256=<hex>: dedupe check before uploading (FR-F9).
export const GET = handle(async (req: Request) => {
  const s = await requireSession();
  const sha256 = new URL(req.url).searchParams.get("sha256") ?? "";
  if (!/^[0-9a-f]{64}$/.test(sha256)) throw new HttpError(400, "invalid_sha256");
  const file = await prisma.file.findUnique({
    where: { userId_sha256: { userId: s.sub, sha256 } },
    select: { id: true, name: true, folderId: true, deletedAt: true },
  });
  // A file in the Bin counts as existing: re-uploading it restores it instead.
  return json({ exists: !!file, inBin: !!file?.deletedAt, file });
});

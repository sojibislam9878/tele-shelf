import { prisma } from "@/lib/db/prisma";
import { CHUNKS } from "@/lib/db/media";
import { handle, HttpError, json, requireSession } from "@/lib/api/server";

type Ctx = { params: Promise<{ id: string }> };

const MAX = 120;

// GET /api/people/:id/faces: this person's face in each photo (clearest first), to pick a cover.
export const GET = handle(async (_req: Request, { params }: Ctx) => {
  const s = await requireSession();
  const { id } = await params;
  const person = await prisma.person.findFirst({ where: { id, userId: s.sub }, select: { id: true, coverFileId: true } });
  if (!person) throw new HttpError(404, "not_found", "Person not found");
  const faces = await prisma.face.findMany({
    where: { personId: person.id, file: { deletedAt: null } },
    orderBy: { score: "desc" },
    take: MAX * 2, // a photo can hold the same person twice (mirror, poster): keep one each
    select: { box: true, score: true, file: { include: CHUNKS } },
  });
  const seen = new Set<string>();
  const out = faces.filter((f) => !seen.has(f.file.id) && seen.add(f.file.id)).slice(0, MAX);
  return json({ coverFileId: person.coverFileId, faces: out.map((f) => ({ box: f.box, file: f.file })) });
});

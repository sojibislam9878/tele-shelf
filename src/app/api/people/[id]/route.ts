import { z } from "zod";
import { prisma } from "@/lib/db/prisma";
import { handle, HttpError, json, parseBody, requireSession } from "@/lib/api/server";

type Ctx = { params: Promise<{ id: string }> };

async function owned(userId: string, id: string) {
  const person = await prisma.person.findFirst({ where: { id, userId } });
  if (!person) throw new HttpError(404, "not_found", "Person not found");
  return person;
}

export const GET = handle(async (_req: Request, { params }: Ctx) => {
  const s = await requireSession();
  const person = await owned(s.sub, (await params).id);
  const count = await prisma.face.count({ where: { personId: person.id } });
  return json({ person: { id: person.id, name: person.name, hidden: person.hidden, coverFileId: person.coverFileId, count } });
});

const Patch = z.object({
  name: z.string().trim().max(100).nullable().optional(),
  hidden: z.boolean().optional(),
  mergeInto: z.string().optional(), // move all faces to another person, then delete this one
  coverFileId: z.string().nullable().optional(), // a photo they're in; null = automatic
});

export const PATCH = handle(async (req: Request, { params }: Ctx) => {
  const s = await requireSession();
  const person = await owned(s.sub, (await params).id);
  const body = await parseBody(req, Patch);
  if (body.mergeInto) {
    const target = await owned(s.sub, body.mergeInto);
    if (target.id === person.id) throw new HttpError(400, "bad_request", "Can't merge a person into themselves");
    await prisma.$transaction([
      prisma.face.updateMany({ where: { personId: person.id }, data: { personId: target.id } }),
      prisma.person.delete({ where: { id: person.id } }),
    ]);
    return json({ person: target });
  }
  if (body.coverFileId) {
    const inPhoto = await prisma.face.count({ where: { personId: person.id, fileId: body.coverFileId, userId: s.sub } });
    if (!inPhoto) throw new HttpError(400, "bad_request", "That photo doesn't show this person");
  }
  const updated = await prisma.person.update({
    where: { id: person.id },
    data: {
      ...(body.name !== undefined ? { name: body.name || null } : {}),
      ...(body.hidden !== undefined ? { hidden: body.hidden } : {}),
      ...(body.coverFileId !== undefined ? { coverFileId: body.coverFileId } : {}),
    },
  });
  return json({ person: updated });
});

import { z } from "zod";
import { prisma } from "@/lib/db/prisma";
import { handle, HttpError, json, parseBody, requireSession } from "@/lib/api/server";

// GET /api/faces: every face's embedding, photo, quality and person, plus which people the user
// named or hid (those are never merged), for grouping faces in the browser.
export const GET = handle(async () => {
  const s = await requireSession();
  const [faces, people] = await Promise.all([
    prisma.face.findMany({
      where: { userId: s.sub },
      select: { id: true, fileId: true, personId: true, descriptor: true, box: true, score: true },
    }),
    prisma.person.findMany({ where: { userId: s.sub }, select: { id: true, name: true, hidden: true } }),
  ]);
  return json({
    faces: faces.map((f) => ({ ...f, descriptor: Buffer.from(f.descriptor).toString("base64") })),
    people: people.map((p) => ({ id: p.id, anchored: !!p.name || p.hidden })),
  });
});

const Face = z.object({
  box: z.object({ x: z.number(), y: z.number(), w: z.number(), h: z.number(), good: z.boolean().optional() }),
  descriptor: z.string().max(1000), // base64 of 128 float32
  score: z.number().min(0).max(1),
  personId: z.string().nullable(), // existing person
  newPerson: z.string().max(64).nullable(), // client key: faces sharing a key become one new person
});
const Body = z.object({
  results: z.array(z.object({ fileId: z.string(), faces: z.array(Face).max(50) })).max(100),
});

// POST /api/faces { results }: save detected faces and mark the files scanned.
export const POST = handle(async (req: Request) => {
  const s = await requireSession();
  const { results } = await parseBody(req, Body);
  const fileIds = results.map((r) => r.fileId);
  const owned = await prisma.file.count({ where: { id: { in: fileIds }, userId: s.sub, encrypted: false } });
  if (owned !== new Set(fileIds).size) throw new HttpError(404, "not_found", "Some files were not found");

  const existing = new Set(
    (await prisma.person.findMany({ where: { userId: s.sub }, select: { id: true } })).map((p) => p.id),
  );
  const created = new Map<string, string>(); // client key -> new person id

  for (const r of results)
    for (const f of r.faces)
      if (Buffer.from(f.descriptor, "base64").length !== 512) throw new HttpError(400, "bad_request", "Bad face descriptor");

  await prisma.$transaction(
    async (tx) => {
      // One new person per client key.
      const keys = [...new Set(results.flatMap((r) => r.faces.flatMap((f) => (f.newPerson && !f.personId ? [f.newPerson] : []))))];
      for (const key of keys) created.set(key, (await tx.person.create({ data: { userId: s.sub } })).id);

      await tx.face.deleteMany({ where: { fileId: { in: fileIds }, userId: s.sub } }); // rescans replace old faces
      await tx.face.createMany({
        data: results.flatMap((r) =>
          r.faces.map((f) => ({
            userId: s.sub,
            fileId: r.fileId,
            personId: f.personId && existing.has(f.personId) ? f.personId : f.newPerson ? (created.get(f.newPerson) ?? null) : null,
            box: f.box,
            descriptor: Buffer.from(f.descriptor, "base64"),
            score: f.score,
          })),
        ),
      });
      await tx.file.updateMany({ where: { id: { in: fileIds }, userId: s.sub }, data: { facesScanned: true } });
    },
    { timeout: 20_000 },
  );
  return json({ created: Object.fromEntries(created) });
});

import { z } from "zod";
import { prisma } from "@/lib/db/prisma";
import { handle, HttpError, json, parseBody, requireSession } from "@/lib/api/server";

const Body = z.object({
  // Where each face goes: a person id, null (nobody), or "new:<n>" for a person to create.
  moves: z.array(z.object({ faceId: z.string(), to: z.string().max(64).nullable() })).max(20_000),
});

// POST /api/faces/regroup { moves }: apply a regrouping worked out in the browser
// (lib/media/face-groups.ts), then remove people left with no faces. Named and hidden
// people are never removed.
export const POST = handle(async (req: Request) => {
  const s = await requireSession();
  const { moves } = await parseBody(req, Body);
  if (!moves.length) return json({ moved: 0, removed: 0 });

  const faceIds = moves.map((m) => m.faceId);
  const owned = await prisma.face.count({ where: { id: { in: faceIds }, userId: s.sub } });
  if (owned !== new Set(faceIds).size) throw new HttpError(404, "not_found", "Some faces were not found");
  const people = new Set((await prisma.person.findMany({ where: { userId: s.sub }, select: { id: true } })).map((p) => p.id));
  for (const m of moves) {
    if (m.to && !m.to.startsWith("new:") && !people.has(m.to)) throw new HttpError(404, "not_found", "Person not found");
  }

  const result = await prisma.$transaction(
    async (tx) => {
      const created = new Map<string, string>();
      for (const key of new Set(moves.flatMap((m) => (m.to?.startsWith("new:") ? [m.to] : [])))) {
        created.set(key, (await tx.person.create({ data: { userId: s.sub } })).id);
      }
      // One update per destination.
      const byTarget = new Map<string | null, string[]>();
      for (const m of moves) {
        const to = m.to?.startsWith("new:") ? created.get(m.to)! : m.to;
        (byTarget.get(to) ?? byTarget.set(to, []).get(to)!).push(m.faceId);
      }
      for (const [to, ids] of byTarget) {
        await tx.face.updateMany({ where: { id: { in: ids }, userId: s.sub }, data: { personId: to } });
      }
      const removed = await tx.person.deleteMany({ where: { userId: s.sub, name: null, hidden: false, faces: { none: {} } } });
      return { moved: moves.length, created: created.size, removed: removed.count };
    },
    { timeout: 30_000 },
  );
  return json(result);
});

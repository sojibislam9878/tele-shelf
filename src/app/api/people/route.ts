import { prisma } from "@/lib/db/prisma";
import { CHUNKS } from "@/lib/db/media";
import { handle, json, requireSession } from "@/lib/api/server";

// GET /api/people[?hidden=1]: people with how many photos they're in and a cover face.
export const GET = handle(async (req: Request) => {
  const s = await requireSession();
  const showHidden = new URL(req.url).searchParams.get("hidden") === "1";
  const people = await prisma.person.findMany({
    where: { userId: s.sub, hidden: showHidden },
    include: { _count: { select: { faces: { where: { file: { deletedAt: null } } } } } },
  });
  // Cover: the clearest face (highest detection score).
  const covers = await Promise.all(
    people.map((p) =>
      prisma.face.findFirst({
        where: { personId: p.id, file: { deletedAt: null } },
        orderBy: { score: "desc" },
        select: { box: true, file: { include: CHUNKS } },
      }),
    ),
  );
  const out = people
    .map((p, i) => ({ id: p.id, name: p.name, count: p._count.faces, cover: covers[i] }))
    .filter((p) => p.cover && p.count > 0)
    .sort((a, b) => Number(!!b.name) - Number(!!a.name) || b.count - a.count);
  return json({ people: out });
});

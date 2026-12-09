import { z } from "zod";
import { prisma } from "@/lib/db/prisma";
import { handle, json, parseBody, requireSession } from "@/lib/api/server";

const Result = z.object({
  id: z.string(),
  latitude: z.number().min(-90).max(90).nullable(),
  longitude: z.number().min(-180).max(180).nullable(),
  city: z.string().max(200).nullable(),
  country: z.string().max(200).nullable(),
});
const Body = z.object({ results: z.array(Result).max(200) });

// POST /api/meta { results }: store locations read in the browser and mark the files scanned.
export const POST = handle(async (req: Request) => {
  const s = await requireSession();
  const { results } = await parseBody(req, Body);
  await prisma.$transaction(
    results.map((r) =>
      prisma.file.updateMany({
        where: { id: r.id, userId: s.sub, encrypted: false },
        data: { latitude: r.latitude, longitude: r.longitude, city: r.city, country: r.country, metaScanned: true },
      }),
    ),
  );
  return json({ ok: true });
});

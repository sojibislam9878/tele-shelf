import { prisma } from "@/lib/db/prisma";
import { handle, json, requireAdmin } from "@/lib/api/server";

const PAGE = 50;

// GET /api/admin/activity?before=<iso>: newest first, PAGE at a time.
export const GET = handle(async (req: Request) => {
  await requireAdmin();
  const before = new URL(req.url).searchParams.get("before");
  const items = await prisma.activity.findMany({
    where: before ? { createdAt: { lt: new Date(before) } } : undefined,
    orderBy: { createdAt: "desc" },
    take: PAGE + 1,
    select: { id: true, type: true, data: true, createdAt: true },
  });
  const more = items.length > PAGE;
  return json({ items: items.slice(0, PAGE), more });
});

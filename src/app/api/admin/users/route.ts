import { prisma } from "@/lib/db/prisma";
import { handle, json, requireAdmin } from "@/lib/api/server";

// GET /api/admin/users: accounts waiting for verification, oldest first.
export const GET = handle(async () => {
  await requireAdmin();
  const users = await prisma.user.findMany({
    where: { status: "PENDING" },
    orderBy: { createdAt: "asc" },
    select: { id: true, telegramId: true, firstName: true, username: true, createdAt: true },
  });
  return json({ users });
});

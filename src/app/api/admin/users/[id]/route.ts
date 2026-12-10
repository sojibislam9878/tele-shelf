import { z } from "zod";
import { prisma } from "@/lib/db/prisma";
import { handle, HttpError, json, parseBody, requireAdmin } from "@/lib/api/server";

type Ctx = { params: Promise<{ id: string }> };

const Patch = z.object({ status: z.literal("ACTIVE") });

// PATCH /api/admin/users/:id { status: "ACTIVE" }: approve a pending account.
// The user's session picks it up on their next status check.
export const PATCH = handle(async (req: Request, { params }: Ctx) => {
  await requireAdmin();
  const { id } = await params;
  await parseBody(req, Patch);
  const { count } = await prisma.user.updateMany({ where: { id, status: "PENDING" }, data: { status: "ACTIVE" } });
  if (count !== 1) throw new HttpError(404, "not_found", "No pending account with that id.");
  return json({ ok: true });
});

// DELETE /api/admin/users/:id: reject a pending account. Only pending accounts can be removed here.
export const DELETE = handle(async (_req: Request, { params }: Ctx) => {
  await requireAdmin();
  const { id } = await params;
  const { count } = await prisma.user.deleteMany({ where: { id, status: "PENDING" } });
  if (count !== 1) throw new HttpError(404, "not_found", "No pending account with that id.");
  return json({ ok: true });
});

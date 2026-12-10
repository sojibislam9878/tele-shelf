import { z } from "zod";
import { prisma } from "@/lib/db/prisma";
import { activateWithInvite, signIn } from "@/lib/auth/accounts";
import { handle, HttpError, json, parseBody, requireAnySession } from "@/lib/api/server";

const Body = z.object({ code: z.string().trim().min(1).max(64) });

// POST /api/auth/activate: a pending user verifies their account with an invite code.
export const POST = handle(async (req: Request) => {
  const s = await requireAnySession();
  const { code } = await parseBody(req, Body);
  const user = await prisma.$transaction(async (tx) => {
    const current = await tx.user.findUnique({ where: { id: s.sub } });
    if (!current) throw new HttpError(401, "unauthorized");
    if (current.status === "ACTIVE") return current;
    const activated = await activateWithInvite(tx, current.id, code);
    if (!activated) throw new HttpError(400, "invite_invalid", "Invite code is invalid, used, or expired.");
    return activated;
  });
  await signIn(user);
  return json({ status: user.status });
});

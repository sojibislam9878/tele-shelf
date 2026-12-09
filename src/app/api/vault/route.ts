import { z } from "zod";
import { Prisma } from "@/generated/prisma/client";
import { prisma } from "@/lib/db/prisma";
import { handle, HttpError, json, parseBody, requireSession } from "@/lib/api/server";

// The server only stores wrapped keys; it can't decrypt anything (docs/encryption.md).
const Wrapped = z.string().regex(/^[A-Za-z0-9+/=]+\.[A-Za-z0-9+/=]+$/).max(512);
const Record = z.object({
  v: z.literal(1),
  kdf: z.object({
    alg: z.literal("argon2id"),
    memKiB: z.number().int().min(19 * 1024).max(1024 * 1024),
    iterations: z.number().int().min(1).max(20),
    parallelism: z.number().int().min(1).max(8),
    salt: z.string().max(64),
  }),
  wrappedByPassphrase: Wrapped,
  wrappedByRecovery: Wrapped,
  createdAt: z.string().max(40),
});

// GET /api/vault: the wrapped key record, or null if no vault yet.
export const GET = handle(async () => {
  const s = await requireSession();
  const user = await prisma.user.findUnique({ where: { id: s.sub }, select: { vaultKeys: true } });
  return json({ record: user?.vaultKeys ?? null });
});

// POST /api/vault: create the vault (only once).
export const POST = handle(async (req: Request) => {
  const s = await requireSession();
  const record = await parseBody(req, Record);
  const { count } = await prisma.user.updateMany({
    where: { id: s.sub, vaultKeys: { equals: Prisma.DbNull } }, // only if no vault yet
    data: { vaultKeys: record },
  });
  if (!count) throw new HttpError(409, "vault_exists", "A vault already exists for this account.");
  return json({ record }, { status: 201 });
});

// PUT /api/vault: new passphrase. The recovery wrapping can't be changed here.
export const PUT = handle(async (req: Request) => {
  const s = await requireSession();
  const record = await parseBody(req, Record);
  const user = await prisma.user.findUnique({ where: { id: s.sub }, select: { vaultKeys: true } });
  const current = user?.vaultKeys as z.infer<typeof Record> | null;
  if (!current) throw new HttpError(404, "no_vault");
  if (record.wrappedByRecovery !== current.wrappedByRecovery) {
    throw new HttpError(400, "recovery_immutable", "The recovery key wrapping can't be changed.");
  }
  await prisma.user.update({ where: { id: s.sub }, data: { vaultKeys: record } });
  return json({ record });
});

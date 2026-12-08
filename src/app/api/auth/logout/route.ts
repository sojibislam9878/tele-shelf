import { clearSessionCookie } from "@/lib/auth/session";
import { handle, json } from "@/lib/api/server";

export const POST = handle(async () => {
  await clearSessionCookie();
  return json({ ok: true });
});

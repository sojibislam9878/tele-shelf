import "server-only";
import { TelegramClient } from "telegram";
import { StringSession } from "telegram/sessions";

// Telegram production data centres (MTProto over TCP, port 443).
const DC_TCP_ADDRESSES: Record<number, string> = {
  1: "149.154.175.53",
  2: "149.154.167.51",
  3: "149.154.175.100",
  4: "149.154.167.91",
  5: "91.108.56.130",
};

export type TelegramIdentity = {
  telegramId: string;
  firstName: string | null;
  username: string | null;
};

/**
 * FR-A3: proves who the browser is logged in as. The session string is used
 * for one getMe call and then dropped; it is never stored or logged.
 */
export async function verifyTelegramSession(session: string): Promise<TelegramIdentity> {
  const apiId = Number(process.env.NEXT_PUBLIC_TG_API_ID);
  const apiHash = process.env.NEXT_PUBLIC_TG_API_HASH ?? "";
  // A browser session points at Telegram's WebSocket gateway, which refuses
  // raw TCP. Keep the auth key but dial the same DC's official TCP endpoint.
  const stringSession = new StringSession(session);
  const dcIp = DC_TCP_ADDRESSES[stringSession.dcId];
  if (!dcIp) throw new Error(`Unknown Telegram DC ${stringSession.dcId}`);
  stringSession.setDC(stringSession.dcId, dcIp, 443);

  const client = new TelegramClient(stringSession, apiId, apiHash, {
    connectionRetries: 1,
  });
  client.setLogLevel("error" as never);

  const timeout = new Promise<never>((_, reject) =>
    setTimeout(() => reject(new Error("Telegram verification timed out")), 15_000),
  );

  try {
    const me = await Promise.race([
      (async () => {
        await client.connect();
        return client.getMe();
      })(),
      timeout,
    ]);
    return {
      telegramId: me.id.toString(),
      firstName: me.firstName ?? null,
      username: me.username ?? null,
    };
  } finally {
    // destroy() (not disconnect) also stops GramJS's background loops.
    await client.destroy().catch(() => {});
  }
}

"use client";

// Browser-only GramJS client. The Telegram session lives in this browser's
// IndexedDB; it is sent to our server exactly once, at login (FR-A3).
import { Api, TelegramClient } from "telegram";
import { StringSession } from "telegram/sessions";
import { clearAllLocalData, idb, kvDelete, kvGet, kvSet } from "@/lib/storage/idb";

const SESSION_KEY = "tg-session";
const LEGACY_LOCALSTORAGE_KEY = "tele-shelf:tg-session"; // used by the Phase 0.5 spike

function getApiCredentials() {
  const apiId = Number(process.env.NEXT_PUBLIC_TG_API_ID);
  const apiHash = process.env.NEXT_PUBLIC_TG_API_HASH ?? "";
  if (!apiId || !apiHash) {
    throw new Error("Telegram API credentials missing: set NEXT_PUBLIC_TG_API_ID and NEXT_PUBLIC_TG_API_HASH in .env");
  }
  return { apiId, apiHash };
}

export async function loadSession(): Promise<string> {
  // Surface a locked/blocked database instead of treating it as "no session"
  // (which would wrongly send the user to log in again).
  await idb();
  const stored = await kvGet<string>(SESSION_KEY);
  if (stored) return stored;
  // One-time migration from the spike's localStorage session.
  try {
    const legacy = localStorage.getItem(LEGACY_LOCALSTORAGE_KEY);
    if (legacy) {
      await kvSet(SESSION_KEY, legacy);
      localStorage.removeItem(LEGACY_LOCALSTORAGE_KEY);
      return legacy;
    }
  } catch {
    /* ignore */
  }
  return "";
}

export async function saveSession(c: TelegramClient) {
  await kvSet(SESSION_KEY, sessionString(c));
}

export function sessionString(c: TelegramClient): string {
  return (c.session as StringSession).save();
}

let clientPromise: Promise<TelegramClient> | null = null;

/** Connected GramJS client (may or may not be authorized). */
export function getClient(): Promise<TelegramClient> {
  clientPromise ??= (async () => {
    const { apiId, apiHash } = getApiCredentials();
    const c = new TelegramClient(new StringSession(await loadSession()), apiId, apiHash, {
      connectionRetries: 5,
      useWSS: true, // browsers must use secure WebSockets
      // How this login appears in Telegram > Settings > Devices, so people can recognise and end it.
      deviceModel: "Tele-Shelf Web",
      appVersion: "1.0",
    });
    c.setLogLevel("error" as never);
    let timer: ReturnType<typeof setTimeout> | undefined;
    await Promise.race([
      c.connect(),
      new Promise((_, reject) => {
        timer = setTimeout(() => reject(new Error("Could not reach Telegram. Check your connection and retry.")), 30000);
      }),
    ]).finally(() => clearTimeout(timer));
    return c;
  })().catch((e) => {
    clientPromise = null;
    throw e;
  });
  return clientPromise;
}

/** Client that is known to be logged in, or throws "TG_NOT_AUTHORIZED". */
export async function getAuthorizedClient(): Promise<TelegramClient> {
  const c = await getClient();
  if (!(await c.checkAuthorization())) throw new Error("TG_NOT_AUTHORIZED");
  return c;
}

/** Ends the Telegram session (removes it from Telegram → Devices) and clears local state. */
export async function telegramLogout() {
  try {
    const c = await getClient();
    if (await c.checkAuthorization()) await c.invoke(new Api.auth.LogOut());
    await c.destroy();
  } catch {
    /* already gone */
  } finally {
    clientPromise = null;
    await kvDelete(SESSION_KEY);
    await clearAllLocalData(); // cached thumbnails etc.
  }
}

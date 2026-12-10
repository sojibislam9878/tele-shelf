"use client";

import { Api } from "telegram";
import { getAuthorizedClient } from "./client";

export type ResolvedUser = { telegramId: string; firstName: string | null; username: string | null };

/**
 * Looks up a Telegram user by @username (or t.me link) through the admin's own Telegram session,
 * so the ID and name come from Telegram, not from what was typed.
 */
export async function resolveTelegramUser(input: string): Promise<ResolvedUser> {
  const username = input
    .trim()
    .replace(/^https?:\/\/(www\.)?t(elegram)?\.me\//i, "")
    .replace(/^@/, "")
    .split(/[/?]/)[0];
  if (!/^[A-Za-z0-9_]{4,32}$/.test(username)) throw new Error("That isn't a valid Telegram username.");
  const client = await getAuthorizedClient();
  let result: Api.contacts.ResolvedPeer;
  try {
    result = await client.invoke(new Api.contacts.ResolveUsername({ username }));
  } catch {
    throw new Error(`No Telegram user @${username}.`);
  }
  const user = result.users.find((u): u is Api.User => u instanceof Api.User);
  if (!user || !(result.peer instanceof Api.PeerUser)) throw new Error(`@${username} isn't a person (it may be a channel or group).`);
  if (user.bot) throw new Error(`@${username} is a bot.`);
  return {
    telegramId: user.id.toString(),
    firstName: [user.firstName, user.lastName].filter(Boolean).join(" ") || null,
    username: user.username ?? username,
  };
}

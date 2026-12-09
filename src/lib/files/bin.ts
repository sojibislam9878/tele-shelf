"use client";

import type { Api } from "telegram";
import { api } from "@/lib/api/client";
import { getAuthorizedClient } from "@/lib/telegram/client";
import { deleteChannelMessages } from "@/lib/telegram/upload";

/** Deletes Bin files for good: database rows, then their Telegram messages. Returns how many. */
export async function purgeBin(peer: Api.TypeInputPeer, what: { fileIds: string[] } | { all: true } | { expired: true }) {
  let total = 0;
  // The server purges in batches of up to 2000; "all" / "expired" may need several rounds.
  for (;;) {
    const { purged, messageIds } = await api.purgeBin(what);
    if (messageIds.length) await deleteChannelMessages(await getAuthorizedClient(), peer, messageIds);
    total += purged;
    if ("fileIds" in what || purged < 2000) return total;
  }
}

let purgedThisSession = false;

/** On app start: delete anything that's been in the Bin longer than 30 days. */
export async function purgeExpired(peer: Api.TypeInputPeer) {
  if (purgedThisSession) return;
  purgedThisSession = true;
  try {
    await purgeBin(peer, { expired: true });
  } catch (e) {
    console.warn("[bin] expired purge failed:", e);
  }
}

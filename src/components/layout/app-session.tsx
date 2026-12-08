"use client";

import { createContext, use } from "react";
import type { Api } from "telegram";
import type { UserDTO } from "@/types";

export type AppSession = {
  user: UserDTO;
  peer: Api.InputPeerChannel; // the user's storage channel
};

export const AppSessionContext = createContext<AppSession | null>(null);

export function useAppSession(): AppSession {
  const s = use(AppSessionContext);
  if (!s) throw new Error("useAppSession must be used inside the app shell");
  return s;
}

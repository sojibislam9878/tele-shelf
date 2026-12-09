"use client";

// Vault lock state. Unlocked keys live only in memory (never persisted).
import { create } from "zustand";
import { api } from "@/lib/api/client";
import { forgetVaultThumbnails } from "@/lib/media/thumb-loader";
import {
  createVault,
  resetPassphrase,
  unlockWithPassphrase,
  type VaultKeys,
  type VaultKeysRecord,
} from "@/lib/crypto/vault-keys";

export const AUTO_LOCK_MS = 10 * 60 * 1000;

type Status = "unknown" | "none" | "locked" | "unlocked";

type VaultState = {
  status: Status;
  record: VaultKeysRecord | null;
  keys: VaultKeys | null;
  load: () => Promise<void>;
  /** Creates the vault; returns the recovery key to show the user once. */
  setup: (passphrase: string) => Promise<string>;
  unlock: (passphrase: string) => Promise<void>;
  /** New passphrase, proven by current passphrase or recovery key. */
  reset: (proof: { passphrase: string } | { recoveryKey: string }, newPassphrase: string) => Promise<void>;
  lock: () => void;
};

let lastActivity = Date.now();

export const useVault = create<VaultState>((set, get) => ({
  status: "unknown",
  record: null,
  keys: null,

  load: async () => {
    const { record } = await api.vault();
    set((s) => ({ record, status: record ? (s.keys ? "unlocked" : "locked") : "none" }));
  },

  setup: async (passphrase) => {
    const { record, recoveryKey, keys } = await createVault(passphrase);
    await api.createVault(record);
    lastActivity = Date.now();
    set({ record, keys, status: "unlocked" });
    return recoveryKey;
  },

  unlock: async (passphrase) => {
    const record = get().record;
    if (!record) throw new Error("No vault");
    const keys = await unlockWithPassphrase(record, passphrase);
    lastActivity = Date.now();
    set({ keys, status: "unlocked" });
  },

  reset: async (proof, newPassphrase) => {
    const record = get().record;
    if (!record) throw new Error("No vault");
    const { record: updated, keys } = await resetPassphrase(record, proof, newPassphrase);
    await api.updateVault(updated);
    lastActivity = Date.now();
    set({ record: updated, keys, status: "unlocked" });
  },

  lock: () => {
    forgetVaultThumbnails();
    set((s) => ({ keys: null, status: s.record ? "locked" : s.status }));
  },
}));

/** Keys for the unlocked vault, or throws "VAULT_LOCKED". */
export function vaultKeys(): VaultKeys {
  const keys = useVault.getState().keys;
  if (!keys) throw new Error("VAULT_LOCKED");
  return keys;
}

/** Marks activity so the vault doesn't auto-lock while in use (e.g. long uploads). */
export function touchVault() {
  lastActivity = Date.now();
}

// Auto-lock after inactivity.
if (typeof window !== "undefined") {
  for (const ev of ["pointerdown", "keydown", "wheel", "touchstart"]) {
    window.addEventListener(ev, touchVault, { passive: true });
  }
  setInterval(() => {
    if (useVault.getState().status === "unlocked" && Date.now() - lastActivity > AUTO_LOCK_MS) {
      useVault.getState().lock();
    }
  }, 30_000);
}

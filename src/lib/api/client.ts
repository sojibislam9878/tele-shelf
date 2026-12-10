"use client";

import type {
  AlbumDTO,
  CollectionsDTO,
  FaceInput,
  FileDTO,
  FolderContents,
  FolderDTO,
  InviteDTO,
  PendingUserDTO,
  ListFilter,
  PersonDTO,
  PlaceDTO,
  UserDTO,
} from "@/types";
import type { VaultKeysRecord } from "@/lib/crypto/vault-keys";

export type Space = "files" | "vault";

function query(params: Record<string, string | boolean | null | undefined>) {
  const q = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) if (v) q.set(k, v === true ? "1" : String(v));
  return q.toString();
}

export class ApiError extends Error {
  constructor(
    public status: number,
    public code: string,
    message: string,
  ) {
    super(message);
  }
}

async function request<T>(method: string, url: string, body?: unknown): Promise<T> {
  const res = await fetch(url, {
    method,
    headers: body ? { "content-type": "application/json" } : undefined,
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new ApiError(res.status, data.error ?? "error", data.message ?? res.statusText);
  return data as T;
}

export const api = {
  verify: (session: string, inviteCode?: string) =>
    request<{ user: UserDTO }>("POST", "/api/auth/verify", { session, inviteCode }),
  authStatus: () =>
    request<{ status: "PENDING" | "ACTIVE"; firstName: string | null; username: string | null }>("GET", "/api/auth/status"),
  activate: (code: string) => request<{ status: "PENDING" | "ACTIVE" }>("POST", "/api/auth/activate", { code }),
  logout: () => request<{ ok: true }>("POST", "/api/auth/logout"),
  me: () => request<{ user: UserDTO }>("GET", "/api/auth/me"),
  setStorageChannel: (storageChannel: string, storageHash: string) =>
    request<{ user: UserDTO }>("PATCH", "/api/auth/me", { storageChannel, storageHash }),

  folder: (parentId: string | null, space: Space = "files") =>
    request<FolderContents>("GET", `/api/folders?${query({ parentId, space: space === "vault" ? "vault" : null })}`),
  createFolder: (name: string, parentId: string | null, space: Space = "files") =>
    request<{ folder: FolderDTO }>("POST", "/api/folders", { name, parentId, vault: space === "vault" }),
  updateFolder: (id: string, data: { name?: string; parentId?: string | null }) =>
    request<{ folder: FolderDTO }>("PATCH", `/api/folders/${id}`, data),
  deleteFolder: (id: string) => request<{ messageIds: number[] }>("DELETE", `/api/folders/${id}`),

  allFolders: (space: Space = "files") =>
    request<{ folders: { id: string; name: string; parentId: string | null }[] }>(
      "GET",
      `/api/folders/all${space === "vault" ? "?space=vault" : ""}`,
    ),
  ensureFolderPath: (parentId: string | null, path: string[]) =>
    request<{ folderId: string }>("POST", "/api/folders/ensure", { parentId, path }),
  gallery: (cursor: string | null, filter: ListFilter = {}) =>
    request<{ files: FileDTO[]; nextCursor: string | null }>("GET", `/api/gallery?${query({ cursor, ...filter })}`),
  galleryMonths: () => request<{ months: { month: string; count: number }[] }>("GET", "/api/gallery/months"),

  checkFile: (sha256: string) =>
    request<{ exists: boolean; inBin: boolean; file: { id: string; name: string } | null }>(
      "GET",
      `/api/files/check?sha256=${sha256}`,
    ),
  createFile: (data: {
    folderId: string | null;
    name: string;
    mimeType: string;
    size: string;
    sha256: string;
    takenAt?: string | null;
    width?: number | null;
    height?: number | null;
    thumbMsgId?: number | null;
    encrypted?: boolean;
    wrappedKey?: string;
    encNonce?: string;
    latitude?: number | null;
    longitude?: number | null;
    city?: string | null;
    country?: string | null;
    chunks: { index: number; messageId: number; size: string }[];
  }) => request<{ file: FileDTO }>("POST", "/api/files", data),

  bin: (cursor: string | null) =>
    request<{ files: FileDTO[]; total: number; nextCursor: string | null; retentionDays: number }>(
      "GET",
      `/api/bin?${query({ cursor })}`,
    ),
  restoreFromBin: (fileIds: string[], folderId?: string | null) =>
    request<{ restored: number }>("POST", "/api/bin/restore", { fileIds, folderId }),
  purgeBin: (what: { fileIds: string[] } | { all: true } | { expired: true }) =>
    request<{ purged: number; messageIds: number[] }>("POST", "/api/bin/purge", what),

  collections: () => request<CollectionsDTO>("GET", "/api/collections"),

  albums: () => request<{ albums: AlbumDTO[] }>("GET", "/api/albums"),
  album: (id: string) => request<{ album: { id: string; name: string; coverFileId: string | null; count: number } }>("GET", `/api/albums/${id}`),
  createAlbum: (name: string, fileIds: string[] = []) =>
    request<{ album: { id: string; name: string } }>("POST", "/api/albums", { name, fileIds }),
  updateAlbum: (id: string, data: { name?: string; coverFileId?: string | null }) =>
    request<{ album: { id: string } }>("PATCH", `/api/albums/${id}`, data),
  deleteAlbum: (id: string) => request<{ ok: true }>("DELETE", `/api/albums/${id}`),
  addToAlbum: (id: string, fileIds: string[]) => request<{ added: number }>("POST", `/api/albums/${id}/items`, { fileIds }),
  removeFromAlbum: (id: string, fileIds: string[]) =>
    request<{ removed: number }>("DELETE", `/api/albums/${id}/items`, { fileIds }),

  places: () => request<{ places: PlaceDTO[] }>("GET", "/api/places"),
  metaPending: () => request<{ files: FileDTO[]; remaining: number }>("GET", "/api/meta/pending"),
  saveMeta: (
    results: { id: string; latitude: number | null; longitude: number | null; city: string | null; country: string | null }[],
  ) => request<{ ok: true }>("POST", "/api/meta", { results }),

  people: (hidden = false) => request<{ people: PersonDTO[] }>("GET", `/api/people${hidden ? "?hidden=1" : ""}`),
  person: (id: string) =>
    request<{ person: { id: string; name: string | null; hidden: boolean; count: number } }>("GET", `/api/people/${id}`),
  updatePerson: (id: string, data: { name?: string | null; hidden?: boolean; mergeInto?: string }) =>
    request<{ person: { id: string } }>("PATCH", `/api/people/${id}`, data),
  faces: () => request<{ faces: { id: string; personId: string | null; descriptor: string }[] }>("GET", "/api/faces"),
  facesPending: () => request<{ files: FileDTO[]; remaining: number }>("GET", "/api/faces/pending"),
  saveFaces: (results: { fileId: string; faces: FaceInput[] }[]) =>
    request<{ created: Record<string, string> }>("POST", "/api/faces", { results }),

  vault: () => request<{ record: VaultKeysRecord | null }>("GET", "/api/vault"),
  createVault: (record: VaultKeysRecord) => request<{ record: VaultKeysRecord }>("POST", "/api/vault", record),
  updateVault: (record: VaultKeysRecord) => request<{ record: VaultKeysRecord }>("PUT", "/api/vault", record),
  updateFile: (
    id: string,
    data: {
      name?: string;
      folderId?: string | null;
      starred?: boolean;
      archived?: boolean;
      thumbMsgId?: number;
      width?: number;
      height?: number;
      takenAt?: string;
    },
  ) =>
    request<{ file: FileDTO }>("PATCH", `/api/files/${id}`, data),
  deleteFile: (id: string) => request<{ messageIds: number[] }>("DELETE", `/api/files/${id}`),

  invites: () => request<{ invites: InviteDTO[] }>("GET", "/api/admin/invites"),
  createInvite: (note?: string, expiresAt?: string | null) =>
    request<{ invite: InviteDTO }>("POST", "/api/admin/invites", { note, expiresAt }),
  updateInvite: (id: string, data: { note?: string | null; expiresAt?: string | null; regenerate?: boolean }) =>
    request<{ invite: InviteDTO }>("PATCH", `/api/admin/invites/${id}`, data),
  deleteInvite: (id: string) => request<{ ok: true }>("DELETE", `/api/admin/invites/${id}`),
  pendingUsers: () => request<{ users: PendingUserDTO[] }>("GET", "/api/admin/users"),
  approveUser: (id: string) => request<{ ok: true }>("PATCH", `/api/admin/users/${id}`, { status: "ACTIVE" }),
  rejectUser: (id: string) => request<{ ok: true }>("DELETE", `/api/admin/users/${id}`),
};

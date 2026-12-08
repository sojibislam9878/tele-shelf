"use client";

import type { FileDTO, FolderContents, FolderDTO, InviteDTO, UserDTO } from "@/types";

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
  logout: () => request<{ ok: true }>("POST", "/api/auth/logout"),
  me: () => request<{ user: UserDTO }>("GET", "/api/auth/me"),
  setStorageChannel: (storageChannel: string, storageHash: string) =>
    request<{ user: UserDTO }>("PATCH", "/api/auth/me", { storageChannel, storageHash }),

  folder: (parentId: string | null) =>
    request<FolderContents>("GET", `/api/folders${parentId ? `?parentId=${encodeURIComponent(parentId)}` : ""}`),
  createFolder: (name: string, parentId: string | null) =>
    request<{ folder: FolderDTO }>("POST", "/api/folders", { name, parentId }),
  updateFolder: (id: string, data: { name?: string; parentId?: string | null }) =>
    request<{ folder: FolderDTO }>("PATCH", `/api/folders/${id}`, data),
  deleteFolder: (id: string) => request<{ messageIds: number[] }>("DELETE", `/api/folders/${id}`),

  allFolders: () => request<{ folders: { id: string; name: string; parentId: string | null }[] }>("GET", "/api/folders/all"),
  ensureFolderPath: (parentId: string | null, path: string[]) =>
    request<{ folderId: string }>("POST", "/api/folders/ensure", { parentId, path }),
  gallery: (cursor: string | null) =>
    request<{ files: FileDTO[]; nextCursor: string | null }>(
      "GET",
      `/api/gallery${cursor ? `?cursor=${encodeURIComponent(cursor)}` : ""}`,
    ),

  checkFile: (sha256: string) =>
    request<{ exists: boolean; file: { id: string; name: string } | null }>("GET", `/api/files/check?sha256=${sha256}`),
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
    chunks: { index: number; messageId: number; size: string }[];
  }) => request<{ file: FileDTO }>("POST", "/api/files", data),
  updateFile: (
    id: string,
    data: {
      name?: string;
      folderId?: string | null;
      starred?: boolean;
      thumbMsgId?: number;
      width?: number;
      height?: number;
      takenAt?: string;
    },
  ) =>
    request<{ file: FileDTO }>("PATCH", `/api/files/${id}`, data),
  deleteFile: (id: string) => request<{ messageIds: number[] }>("DELETE", `/api/files/${id}`),

  invites: () => request<{ invites: InviteDTO[] }>("GET", "/api/admin/invites"),
  createInvite: (note?: string, expiresInDays?: number) =>
    request<{ invite: InviteDTO }>("POST", "/api/admin/invites", { note, expiresInDays }),
};

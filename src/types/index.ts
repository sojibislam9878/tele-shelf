// Client-side shapes of API responses (BigInt fields arrive as strings).

export type UserDTO = {
  id: string;
  telegramId: string;
  firstName: string | null;
  username: string | null;
  role: "ADMIN" | "USER";
  storageChannel: string | null;
  storageHash: string | null;
};

export type FolderDTO = {
  id: string;
  name: string;
  parentId: string | null;
  createdAt: string;
};

export type ChunkDTO = { index: number; messageId: number; size: string };

export type FileDTO = {
  id: string;
  folderId: string | null;
  name: string;
  mimeType: string;
  size: string;
  sha256: string;
  starred: boolean;
  takenAt: string | null;
  width: number | null;
  height: number | null;
  thumbMsgId: number | null;
  createdAt: string;
  chunks: ChunkDTO[];
};

export type FolderContents = {
  breadcrumbs: { id: string; name: string }[];
  folders: FolderDTO[];
  files: FileDTO[];
};

export type InviteDTO = {
  id: string;
  code: string;
  note: string | null;
  usedById: string | null;
  expiresAt: string | null;
  createdAt: string;
  usedBy: { firstName: string | null; username: string | null } | null;
};

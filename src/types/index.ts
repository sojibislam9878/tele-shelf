// Client-side shapes of API responses (BigInt fields arrive as strings).

export type UserDTO = {
  id: string;
  telegramId: string;
  firstName: string | null;
  username: string | null;
  role: "ADMIN" | "USER";
  status: "PENDING" | "ACTIVE";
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
  archived?: boolean;
  deletedAt?: string | null;
  takenAt: string | null;
  width: number | null;
  height: number | null;
  thumbMsgId: number | null;
  encrypted: boolean;
  wrappedKey: string | null;
  encNonce: string | null;
  latitude?: number | null;
  longitude?: number | null;
  city?: string | null;
  country?: string | null;
  createdAt: string;
  chunks: ChunkDTO[];
};

export type FolderContents = {
  breadcrumbs: { id: string; name: string }[];
  folders: FolderDTO[];
  files: FileDTO[];
};

export type PendingUserDTO = {
  id: string;
  telegramId: string;
  firstName: string | null;
  username: string | null;
  createdAt: string;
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

/** Filters for the shared listing (/api/gallery). */
export type ListFilter = {
  kind?: "media" | "documents" | "all";
  starred?: boolean;
  videos?: boolean;
  archived?: "exclude" | "only";
  screenshots?: boolean;
  album?: string;
  person?: string;
  country?: string;
  city?: string;
  sort?: "taken" | "added";
  before?: string;
};

export type AlbumDTO = { id: string; name: string; count: number; cover: FileDTO | null; updatedAt: string };

export type PlaceDTO = { country: string; city: string | null; count: number; cover: FileDTO | null };

export type FaceBox = { x: number; y: number; w: number; h: number };

export type PersonDTO = { id: string; name: string | null; count: number; cover: { box: FaceBox; file: FileDTO } };

export type FaceInput = {
  box: FaceBox;
  descriptor: string;
  score: number;
  personId: string | null;
  newPerson: string | null;
};

export type CollectionsDTO = {
  favourites: { count: number; cover: FileDTO | null };
  screenshots: { count: number; cover: FileDTO | null };
  documents: { count: number };
  albums: { count: number };
  people: { count: number };
  places: { count: number };
};

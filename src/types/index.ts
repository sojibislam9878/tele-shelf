// Client-side shapes of API responses (BigInt fields arrive as strings).

export type UserDTO = {
  id: string;
  telegramId: string;
  firstName: string | null;
  username: string | null;
  role: "ADMIN" | "USER";
  status: "PENDING" | "ACTIVE" | "SUSPENDED";
  accessUntil: string | null;
  /** In ADMIN_TELEGRAM_IDS: full rights, can't be changed from the app. */
  isOwner?: boolean;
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

export type Access = "PENDING" | "ACTIVE" | "SUSPENDED" | "EXPIRED";

export type AdminUserDTO = {
  id: string;
  telegramId: string;
  firstName: string | null;
  username: string | null;
  role: "ADMIN" | "USER";
  status: "PENDING" | "ACTIVE" | "SUSPENDED";
  accessUntil: string | null;
  createdAt: string;
  invite: { code: string; note: string | null } | null;
  lastActiveAt: string | null;
  access: Access;
  fileCount: number;
  bytes: string;
  isOwner: boolean;
  isMe: boolean;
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

/** Fractions of the thumbnail. `good`: clear enough to start a new person (see lib/media/faces.ts). */
export type FaceBox = { x: number; y: number; w: number; h: number; good?: boolean };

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

export type ActivityDTO = {
  id: string;
  type: string;
  data: Record<string, string | null | undefined> | null;
  createdAt: string;
};

export type AdminStatsDTO = {
  people: { total: number; PENDING: number; ACTIVE: number; SUSPENDED: number; EXPIRED: number; admins: number; activeWeek: number };
  files: {
    count: number;
    bytes: string;
    kinds: Record<"photos" | "videos" | "documents", { count: number; bytes: string }>;
  };
  uploadsThisWeek: number;
  days: { day: string; uploads: number; uploadedBytes: string; storageBytes: string; signups: number }[];
  invites: { total: number; used: number; open: number; expired: number };
};

type CountBytes = { count: number; bytes: string };

/** GET /api/admin/users/:id: one account in detail (counts, sizes, dates; never file names). */
export type AdminUserDetailDTO = {
  user: {
    id: string;
    telegramId: string;
    firstName: string | null;
    username: string | null;
    role: "ADMIN" | "USER";
    status: "PENDING" | "ACTIVE" | "SUSPENDED";
    access: Access;
    accessUntil: string | null;
    lastActiveAt: string | null;
    online: boolean;
    createdAt: string;
    updatedAt: string;
    isOwner: boolean;
    isMe: boolean;
    storageReady: boolean;
    vaultSetUp: boolean;
    invite: { code: string; note: string | null; createdAt: string; expiresAt: string | null } | null;
  };
  storage: {
    count: number;
    bytes: string;
    kinds: { photos: CountBytes; videos: CountBytes; audio: CountBytes; documents: CountBytes };
    vault: CountBytes;
    bin: CountBytes;
    archived: number;
    starred: number;
    largestBytes: string;
    averageBytes: number;
    telegramMessages: number;
    splitFiles: number;
    types: { mime: string; count: number; bytes: string }[];
  };
  timeline: {
    firstUpload: string | null;
    lastUpload: string | null;
    oldestPhoto: string | null;
    newestPhoto: string | null;
    activeDays: number;
    days: { day: string; uploads: number; uploadedBytes: string; storageBytes: string }[];
  };
  library: {
    folders: number;
    vaultFolders: number;
    albums: number;
    albumItems: number;
    people: number;
    namedPeople: number;
    hiddenPeople: number;
    faces: number;
    withLocation: number;
    countries: { country: string; count: number }[];
    cities: number;
  };
  processing: { images: number; metaScanned: number; facesScanned: number; thumbnails: number };
  activity: ActivityDTO[];
  viewerIsOwner: boolean;
};

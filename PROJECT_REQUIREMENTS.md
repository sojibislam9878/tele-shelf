# Tele-Shelf — Project Requirements

> A self-hosted, private photo & file cloud that uses each user's own Telegram account as the storage backend.
> Status: **Phase 2 (encrypted Vault) complete** · Last updated: 2026-12-09

---

## 1. Overview

Tele-Shelf gives you a Google Photos / Google Drive–style experience (folders, gallery, search, backup) while the actual file bytes live in **your own Telegram account**, using Telegram's free cloud storage.

It replaces third-party services like Telefy Cloud with an app we own and control:

- **No third-party server holds your Telegram session.** It stays in your browser or device.
- **No third-party server touches your files.** The browser uploads directly to Telegram.
- **Files are encrypted before upload** (optional per folder, always on in the Vault).
- **No subscription.** The only costs are Vercel and a Postgres database, both of which have free tiers.

## 2. Goals & Non-Goals

### Goals
- Web app first, Android app second.
- Log in with a Telegram phone number only (phone number → code → 2FA password).
- Multi-user: the owner can invite friends, and each user's files live in **their own** Telegram account.
- Organized storage: folders, gallery, search, favourites.
- Client-side encryption, with the key never leaving the user's device.
- Files larger than 2 GB are supported through chunking.
- Android: automatic background backup of the folders the user picks.

### Non-Goals (for now)
- Public sign-up / SaaS business. The app is invite-only.
- Real-time collaboration or shared editing.
- Version history.
- iOS native app (the web app covers iPhone).

## 3. Users & Roles

| Role | Description |
|---|---|
| **Owner / Admin** | Deploys the app, owns the Telegram `api_id`, manages the invite list. |
| **User** (friend) | Logs in with their Telegram number. Sees only their own files. |

- The admin can see user accounts and metadata (counts, sizes) but **cannot read file contents** of encrypted files.
- Access is controlled by an **allowlist / invite codes**. Unknown phone numbers are rejected after Telegram login.

## 4. Architecture

```
┌──────────────────────────── Browser (Next.js client) ────────────────────────────┐
│  GramJS (MTProto over WebSocket) ──────────────► Telegram servers (file bytes)   │
│  WebCrypto (AES-256-GCM) – encrypt/decrypt locally                               │
│  IndexedDB – Telegram session, thumbnail cache, upload queue                     │
│  Web Workers – hashing, encryption, thumbnail generation                         │
└───────────────┬──────────────────────────────────────────────────────────────────┘
                │ HTTPS (metadata only, JSON)
┌───────────────▼───────────── Vercel (Next.js route handlers) ────────────────────┐
│  Auth (JWT httpOnly cookie) · Folders/Files metadata API · Admin/invites         │
│  Prisma ORM                                                                      │
└───────────────┬──────────────────────────────────────────────────────────────────┘
                │
        Postgres (Neon free tier)
```

### Why this design (Vercel constraints)
Vercel serverless functions have a **~4.5 MB request body limit**, **execution time limits**, and **cannot hold persistent MTProto connections**. Because of that:

- **File bytes never pass through Vercel.** The browser talks to Telegram directly with GramJS, the way Telegram Web does.
- **Vercel only handles metadata and auth.**
- **Express is not used.** Next.js route handlers replace it.

### Storage layout in Telegram
- On first login the app creates **one private channel per user**, named `Tele-Shelf Storage`. Only the user is a member.
- **Folders are virtual** and stored in the database, not as separate channels. This avoids Telegram's channel-creation rate limits.
- Each stored file is one Telegram message, or several messages for chunked files.
- **Recoverability:** each message carries a small **encrypted metadata header** (path, name, size, chunk index, file ID) in its caption. If the database is lost, the whole file tree can be **rebuilt by scanning the channel**.

## 5. Tech Stack

| Layer | Choice |
|---|---|
| Framework | Next.js (App Router) + TypeScript |
| UI | Tailwind CSS + shadcn/ui |
| State | Zustand (client), TanStack Query (server state) |
| Telegram | GramJS (`telegram` npm package), browser WebSocket transport |
| Crypto | WebCrypto API (AES-256-GCM, PBKDF2/Argon2 key derivation) |
| Local storage | IndexedDB (via `idb`) |
| DB | PostgreSQL (Neon) + Prisma |
| Auth | Own JWT in httpOnly cookie (`jose`) |
| Hosting | Vercel |
| Android (phase 2) | Capacitor wrapper + native background-backup plugin (Kotlin, WorkManager) |

## 6. Functional Requirements

### 6.1 Authentication
- **FR-A1** The user enters a phone number, then the Telegram login code, then the 2FA password if enabled.
- **FR-A2** The Telegram session string is stored **only in the browser's IndexedDB**.
- **FR-A3** Server verification: after Telegram login, the client sends the session to `/api/auth/verify` **once**. The server calls `getMe`, checks the allowlist, issues a JWT cookie, and **discards the session without storing it**.
- **FR-A4** Logout clears the JWT, IndexedDB, and terminates the Telegram session.
- **FR-A5** The app shows its active Telegram session so users can revoke it from Telegram → Settings → Devices.

### 6.2 Folders & Files
- **FR-F1** Create, rename, move, and delete nested folders.
- **FR-F2** Upload single or multiple files, with drag & drop and folder upload.
- **FR-F3** Upload queue with progress, pause/resume, and retry. The queue survives page reloads (IndexedDB).
- **FR-F4** Files **over 1.9 GB** are split into chunks (one message per chunk) and joined again on download.
- **FR-F5** Download with progress. Resumable for chunked files.
- **FR-F6** Preview images, video (streaming where possible), PDF, and audio.
- **FR-F7** Rename, move, delete, and favourite (star) files.
- **FR-F8** Search by file name. Filter by type and date.
- **FR-F9** Duplicate detection by content hash (SHA-256). An identical file is not uploaded twice.

### 6.3 Gallery
- **FR-G1** A timeline grid of all photos and videos, grouped by date (EXIF date, falling back to upload date).
- **FR-G2** Thumbnails generated client-side (about 256 px WebP), stored in Telegram, and cached in IndexedDB.
- **FR-G3** Lightbox viewer with swipe and keyboard navigation.
- **FR-G4** *(later)* On-device face grouping and albums.

### 6.4 Encryption & Vault
- **FR-E1** A master key is derived from a user passphrase (Argon2id, or PBKDF2 as fallback). The passphrase is never sent anywhere.
- **FR-E2** Each file gets a random file key (AES-256-GCM), wrapped with the master key. Large files are encrypted in segments of about 4 MB.
- **FR-E3** **Vault** folders: always encrypted, including names and sizes. Unlocked with the passphrase or PIN, and auto-locked after inactivity.
- **FR-E4** A recovery key is generated at setup. The user must save it, because without it the files **cannot be recovered**.
- **FR-E5** Normal folders: encryption is optional and decided per folder.

### 6.5 Sharing *(phase 3, needs design)*
- **FR-S1** Share a file with another Tele-Shelf user.
- **FR-S2** Public share links. **Constraint:** recipients can't read the owner's Telegram, so this needs either a temporary decrypted re-upload or a proxy. Vercel limits make this hard, so a design decision is needed later.

### 6.6 Admin
- **FR-AD1** Manage the allowlist and invite codes.
- **FR-AD2** View users (Telegram ID, name, file count, total size). No file contents.

### 6.7 Android *(phase 2)*
- **FR-AN1** A Capacitor app that reuses the web UI.
- **FR-AN2** The user picks the folders to back up (camera, WhatsApp, Downloads, and so on). It requests the needed media permissions and, optionally, full file access (`MANAGE_EXTERNAL_STORAGE`, which may restrict Play Store publishing, so the app can be sideloaded instead).
- **FR-AN3** Background auto-backup (WorkManager), with options for Wi-Fi only and charging only.
- **FR-AN4** Only new or changed files are uploaded (hash-based).

## 7. Non-Functional Requirements

| Area | Requirement |
|---|---|
| **Privacy** | The server never stores Telegram sessions, passphrases, keys, or file bytes. |
| **Security** | httpOnly + Secure + SameSite cookies, CSRF protection, rate limiting on auth routes, input validation (Zod). |
| **Performance** | Parallel chunk uploads with tuned GramJS worker count. Heavy work (hashing, encryption, thumbnails) runs in Web Workers so the UI stays smooth. |
| **Reliability** | Retry with backoff. Telegram `FLOOD_WAIT` errors are handled by waiting the required time. |
| **Recoverability** | The file tree can be rebuilt from the Telegram channel (see §4). |
| **Responsive** | Mobile-first UI, since the web app is used on phones too. |
| **Cost** | Runs on the free tiers of Vercel and Neon for personal and friend usage. |

## 8. Data Model (draft)

```prisma
model User {
  id             String   @id @default(cuid())
  telegramId     BigInt   @unique
  firstName      String?
  username       String?
  role           Role     @default(USER)
  storageChannel BigInt?          // Telegram channel id
  createdAt      DateTime @default(now())
  folders        Folder[]
  files          File[]
}

model Folder {
  id        String   @id @default(cuid())
  userId    String
  parentId  String?
  name      String           // encrypted for vault folders
  isVault   Boolean  @default(false)
  encrypted Boolean  @default(false)
  createdAt DateTime @default(now())
}

model File {
  id          String   @id @default(cuid())
  userId      String
  folderId    String?
  name        String           // encrypted when folder is encrypted
  mimeType    String
  size        BigInt
  sha256      String
  encrypted   Boolean  @default(false)
  wrappedKey  String?          // file key wrapped by master key
  takenAt     DateTime?        // EXIF date
  width       Int?
  height      Int?
  starred     Boolean  @default(false)
  thumbMsgId  Int?
  createdAt   DateTime @default(now())
  chunks      Chunk[]
}

model Chunk {
  id        String @id @default(cuid())
  fileId    String
  index     Int
  messageId Int              // Telegram message id in storage channel
  size      BigInt
}

model Invite {
  id         String    @id @default(cuid())
  code       String    @unique
  phoneHint  String?
  usedById   String?
  expiresAt  DateTime?
}

enum Role { ADMIN USER }
```

## 9. Folder Structure

```
tele-shelf/
├── PROJECT_REQUIREMENTS.md
├── docs/                      # design notes, decisions (ADRs)
├── prisma/                    # schema.prisma, migrations
├── public/                    # static assets, PWA icons
└── src/
    ├── app/
    │   ├── (auth)/login/      # phone → code → 2FA flow
    │   ├── (app)/files/       # file browser
    │   ├── (app)/gallery/     # photo timeline
    │   ├── (app)/vault/       # encrypted vault
    │   ├── (app)/settings/    # account, sessions, encryption, backup
    │   └── api/
    │       ├── auth/          # verify, logout, me
    │       ├── folders/       # folder CRUD
    │       ├── files/         # file metadata CRUD
    │       └── admin/         # invites, users
    ├── components/
    │   ├── ui/                # shadcn primitives
    │   ├── layout/            # shell, sidebar, nav
    │   ├── auth/  files/  gallery/  upload/
    ├── lib/
    │   ├── telegram/          # GramJS client, auth, upload, download, channel
    │   ├── crypto/            # key derivation, AES-GCM segments, key wrapping
    │   ├── media/             # thumbnails, EXIF, hashing
    │   ├── storage/           # IndexedDB wrappers (session, cache, queue)
    │   ├── db/                # Prisma client
    │   └── auth/              # JWT helpers, allowlist
    ├── hooks/                 # React hooks
    ├── stores/                # Zustand stores
    ├── types/                 # shared TS types
    └── workers/               # Web Workers (hash, encrypt, thumbnail)
```

## 10. Configuration (env)

| Variable | Where | Purpose |
|---|---|---|
| `NEXT_PUBLIC_TG_API_ID` | client | Telegram app id (from my.telegram.org). Public by nature, like Telegram Web. |
| `NEXT_PUBLIC_TG_API_HASH` | client | Telegram app hash |
| `DATABASE_URL` | server | Neon Postgres connection |
| `JWT_SECRET` | server | Signs auth cookies |
| `ADMIN_TELEGRAM_IDS` | server | Comma-separated owner/admin IDs |

## 11. Constraints & Risks

| Risk | Mitigation |
|---|---|
| Telegram changes its unlimited-storage policy | Encrypted metadata in captions allows export. Add an "export all" feature. |
| Telegram account banned or deleted for inactivity (6 months default) | Recommend a dedicated account. Show a "last active" reminder. Users should keep important data backed up elsewhere too. |
| `FLOOD_WAIT` / rate limits on heavy uploads | Upload queue with throttling and backoff. |
| Lost passphrase or recovery key | Clear warnings at setup. Encrypted data cannot be recovered without them, by design. |
| Session sent to server during verification (FR-A3) | Sent once over HTTPS and never stored. Alternative to evaluate: Telegram Login Widget. |
| GramJS in the browser needs Node polyfills (Buffer, etc.) | Configure Next.js webpack fallbacks. Verify in an early spike. |

## 12. Milestones

| Phase | Scope |
|---|---|
| **0 — Setup** | Scaffold Next.js, Tailwind, shadcn, Prisma + Neon, lint/format, Vercel deploy. |
| **0.5 — Spike** | Prove that GramJS works in the browser on Next.js: login, upload, and download one file. |
| **1 — MVP (web)** | Auth + allowlist, storage channel, folders, upload/download with chunking, file list, preview. |
| **1.5** | Gallery + thumbnails, search, starring, dedupe. |
| **2 — Encryption** | Passphrase setup, encrypted folders, Vault, recovery key. |
| **3 — Android** | Capacitor app, folder picker, background auto-backup. |
| **4 — Extras** | Sharing, face grouping, albums, PWA offline cache, admin dashboard. |

## 13. Open Questions

1. Server verification (FR-A3) vs. the Telegram Login Widget. Which trade-off do we prefer?
2. Should public share links exist at all, and if so, which design?
3. Should encryption be on by default for all folders, or only for the Vault?
4. Custom domain for the Vercel deployment?

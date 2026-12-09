# Tele-Shelf

A private photo & file cloud that stores your files in **your own Telegram account**. Google Photos–style folders and gallery, with no third-party server holding your session or your files.

See [PROJECT_REQUIREMENTS.md](PROJECT_REQUIREMENTS.md) for the full design.

## How it works

- The **browser** talks to Telegram directly (GramJS over WebSockets). File bytes never pass through our server.
- Files go to a private channel, **"Tele-Shelf Storage"**, in the user's Telegram. Files over ~1.86 GB are split into parts.
- The **server** (Next.js route handlers on Vercel) stores only metadata in Postgres (Neon) via Prisma.
- At login the server checks the Telegram session **once** (`getMe`) and issues its own cookie. The session is never stored.
- Invite-only: admins are set by Telegram ID; everyone else needs an invite code.

## Setup

Requirements: Node 22+, a Telegram account, a free [Neon](https://neon.tech) Postgres database.

1. Install dependencies:
   ```bash
   npm install
   ```
2. Copy the env template and fill it in:
   ```bash
   cp .env.example .env
   ```
   | Variable | Where to get it |
   |---|---|
   | `NEXT_PUBLIC_TG_API_ID` / `NEXT_PUBLIC_TG_API_HASH` | [my.telegram.org](https://my.telegram.org) → API development tools |
   | `DATABASE_URL` | Neon dashboard → Connect |
   | `JWT_SECRET` | `node -e "console.log(require('crypto').randomBytes(48).toString('base64url'))"` |
   | `ADMIN_TELEGRAM_IDS` | Your Telegram user ID (e.g. from @userinfobot) |
3. Create the database tables (use Neon's **direct** connection string, the host without `-pooler`):
   ```bash
   npx prisma migrate deploy
   ```
4. Run:
   ```bash
   npm run dev
   ```
   Open http://localhost:3000. Telegram login works only on `localhost` or HTTPS.

## Stack

Next.js 16 (App Router, Turbopack) · React 19 · TypeScript · Tailwind 4 + shadcn/ui · Prisma 7 + Neon · GramJS · TanStack Query · Zustand

## Status

- ✅ Phase 1: login, storage channel, folders, streaming chunked upload/download, dedupe, preview
- ✅ Phase 1.5: thumbnails, gallery timeline, lightbox, move, folder upload, parallel downloads
- ✅ Phase 2: client-side encryption & Vault (see docs/encryption.md)
- 🧪 Phase 2.5: redesign + collections (Updates, Albums, Documents, Screenshots, Favourites, People, Places; faces and places are computed on-device)
- ⏳ Phase 3: Android app with background backup

<div align="center">

# 🏃‍♂️ SportUp

**The Multi-Sport Social Tracking & Community App**

*Connect. Train. Compete.*

[![Version](https://img.shields.io/badge/Version-1.1.0-FF6B35)](https://github.com/AyariiAsma/SportUp)
[![Expo SDK](https://img.shields.io/badge/Expo-57.0-000020?logo=expo)](https://expo.dev)
[![React Native](https://img.shields.io/badge/React%20Native-0.86-61DAFB?logo=react)](https://reactnative.dev)
[![Fastify](https://img.shields.io/badge/Fastify-4.x-000000?logo=fastify)](https://fastify.dev)
[![Prisma](https://img.shields.io/badge/Prisma-5.x-2D3748?logo=prisma)](https://prisma.io)
[![PostgreSQL](https://img.shields.io/badge/PostgreSQL-blue?logo=postgresql)](https://www.postgresql.org)
[![TypeScript](https://img.shields.io/badge/TypeScript-5.x-3178C6?logo=typescript)](https://www.typescriptlang.org)

</div>

---

## 📖 Overview

**SportUp** is a full-stack, multi-sport social fitness platform built with React Native (Expo SDK 57), Fastify 4, Prisma, PostgreSQL, and TypeScript. Whether you're tracking GPS runs, rides, or hikes, timing a swim or yoga session, logging a football/padel match, finding a training partner, or climbing per-sport leaderboards with transparent points breakdowns, SportUp unifies tracking, community, and fair progression.

---

## ✨ Key Features

### 🏅 Per-Sport Points System & Transparent Breakdown (`v1.1.0`)
- **Single-Source Scoring Engine (`packages/shared/src/config/scoring.ts`):** Pure, unit-tested scoring config across **Running**, **Cycling**, **Hiking**, **Swimming**, **Football**, **Basketball**, **Tennis / Padel**, and **Yoga / Fitness**.
- **Ledger Architecture (`PointsTransaction`):** Every earned point is stored as an auditable ledger row rather than an opaque counter. Editing or deleting an activity automatically voids and recomputes its transactions.
- **Anti-Cheat & Fair Play:** Enforces minimum durations, realistic max speed / vehicle speed & GPS spike rejection, GPS spoofing flags, and daily per-sport point caps.
- **Per-Sport Levels:** Independent progression per sport (`Beginner → Intermediate → Advanced → Elite`) with progress bars and `"How Points Work"` rules table generated directly from the shared config.
- **Activity Breakdown Cards:** Plain-language itemized breakdowns on activity details (`Running · 5.2 km × 10 pts = +52`, `Personal Record = +10`, `Total = 62 pts`).
- **Filtered Leaderboards:** Filter by sport, time period (`Week` / `Month` / `All Time`), and scope (`Global` / `Following`), with your rank pinned at the bottom and tap-to-inspect member sport breakdowns & line items.

### 💬 Private 1-on-1 & Group Conversations (`v1.1.0`)
- **Strict Direct Chat Invariant:** `DIRECT` conversations always contain exactly 2 members and are deduplicated via a sorted unique `directKey` (`POST /api/v1/conversations/direct { userId }`).
- **Multiple Entry Points:** Start or resume a direct chat from athlete **profiles**, the **followers/following list**, **accepted partner requests**, or the inbox **New Message** user search.
- **Inbox & Chat Controls:** Inbox search, unread badges, read receipts, typing indicators, WebSocket real-time delivery with 4s REST polling fallback, plus **Mute**, **Delete Chat (My View)**, **Report**, and **Block/Unblock** controls.
- **Group & Event Chats:** Role-based group chats (`ADMIN` / `MEMBER`) supporting add/remove/leave and auto-created event chats.

### ⌨️ Accessible Forms, Keyboards & RTL Support (`v1.1.0`)
- Shared `<AppTextInput>`, `<FormScreen>`, and `<StickyActionBar>` components across auth, event creation/editing, partner requests, post composer, profile editing, goals, activity logging, and chat.
- Primary actions stay pinned above the software keyboard, tab bar, and device safe area (`softwareKeyboardLayoutMode: "resize"` on Android).
- High-contrast placeholders, multiline auto-grow, clear buttons, `maxFontSizeMultiplier={1.3}`, and RTL layout support (English, French, Arabic).

### 🏃 Multi-Sport Tracking & Events
- **Config-Driven Tracking (`/(app)/track`):** `GPS` mode (Running, Cycling, Hiking), `TIMER` mode (Swimming, Yoga/Fitness), and `MANUAL_SCORE` mode (Football, Basketball, Tennis/Padel).
- **Live GPS Tracker (`/(app)/run/live`):** Real-time distance, pace/speed, kilometer splits, audio cues via `expo-speech`, and offline sync queue.
- **Planned Events & Check-In:** Map/list discovery, multi-step wizard, QR/code attendance check-in, and organizer confirmation.
- **Training Partner Finder (`/api/v1/partners`):** Browse nearby partner requests, request to join, and auto-create a direct chat upon acceptance.
- **Social Feed, Clubs, Segments & Analytics:** Activity cards, `@mentions`, photo uploads, segment matching, personal records, training goals, privacy zones, and role-governed **Clubs**.

### 🏟️ Clubs, Privacy Modes & Per-Sport Participation
- **Discovery & Membership (`/(app)/club`):** **My clubs** and **Discover** views with sport/city/search filters, cursor pagination, and clear empty-state CTAs.
- **Privacy Modes (`ClubPrivacy`):**
  - `OPEN` — anyone can join immediately (`POST /api/v1/clubs/:id/join`).
  - `APPROVAL` — creates a `PENDING` request and notifies club managers until approved or rejected.
  - `INVITE_ONLY` — only club admins/`OWNER`/`SUPER_ADMIN` can invite members (`POST /api/v1/clubs/:id/invite`).
- **Club Roles (`ClubRole`):**
  - `OWNER` — full control (edit club, manage roles/members, create events, post announcements, approve/reject requests); cannot leave without transferring ownership.
  - `CLUB_ADMIN` / `ADMIN` — manage club details, invite/ban/promote/demote members, approve/reject requests, schedule club events, post announcements.
  - `MODERATOR` — approve/reject join requests, post announcements, create club events.
  - `MEMBER` — view club feed, participate in club events & challenges, compete on the club per-sport points leaderboard.
- **Creation Policy (`clubCreationPolicy`):** Configurable setting (`ADMIN_ONLY` default or `ANY_USER_WITH_APPROVAL`). Under `ADMIN_ONLY`, only `SUPER_ADMIN` creates clubs directly; regular users submit a **Request a Club** form (`POST /api/v1/clubs/requests`) for admin approval.
- **Notifications:** Sends in-app notifications for `CLUB_JOIN_REQUEST`, `CLUB_REQUEST_APPROVED`, `CLUB_REQUEST_REJECTED`, `CLUB_EVENT_CREATED`, `CLUB_ANNOUNCEMENT`, `CLUB_CREATION_APPROVED`, and `CLUB_CREATION_REJECTED`.

### 🛡️ Super Admin Console (Mobile & Web) & Moderation
- **DB-Verified RBAC:** Protected routes under `/api/v1/admin/*` verify a user's `role === 'SUPER_ADMIN'` live against PostgreSQL (`requireAdmin`), enforce rate limits, and record every mutation in `AuditLog`.
- **Mobile Admin (`Settings → Administration → Admin Panel`):** Visible only to `SUPER_ADMIN`, with confirmation prompts on every destructive action across Dashboard + Mail Diagnostics, Users & Points Ledger (suspend/unsuspend, promote/demote, force password reset, delete, void points, dry-run recalculation), Clubs (+ Creation Policy & Requests), Sports Registry, Content Moderation Reports, and Audit Log.
- **Web Admin (`apps/web` → Admin tab):** Desktop console connecting to `VITE_API_URL` (configurable API URL at login) with the same `SUPER_ADMIN` role guard.

### 📧 Password Reset by Email (EN / FR / AR)
- 6-digit HMAC-hashed `PasswordResetToken` (`10 min` expiry, max `5` attempts, single use), generic `200` anti-enumeration responses, strict rate limits, full session invalidation across devices upon reset, and explanatory guidance emails for Google-only accounts across localized EN/FR/AR HTML + plain-text templates.

---

## 🛠️ Tech Stack

| Layer | Technologies |
|---|---|
| **Mobile (`apps/mobile`)** | React Native `0.86`, Expo SDK `57`, Expo Router, TypeScript, Zustand, TanStack Query v5, React Hook Form + Zod, Expo Location, Expo Speech, Expo Notifications, React Native Maps, FlashList |
| **API (`apps/api`)** | Fastify 4, TypeScript, Prisma ORM `5.x`, PostgreSQL, `@fastify/jwt`, `@fastify/websocket`, `@fastify/rate-limit`, `@fastify/multipart`, `bcrypt`, `zod`, `sharp` |
| **Web (`apps/web`)** | React 19, Vite 5, Tailwind CSS, Leaflet & OpenStreetMap |
| **Shared (`packages/shared`)** | Zod schemas, TypeScript models, sports & scoring config (`SPORT_REGISTRY`, `SPORT_SCORING_CONFIG`), geodesic & segment math, chat permissions |
| **Cloud & Infra** | PostgreSQL (Local / Neon), Render.com (API), Expo EAS (Android/iOS builds) |

---

## 🗂️ Project Structure

```text
SportUp/
├── apps/
│   ├── mobile/                         # React Native / Expo SDK 57 app (v1.1.0)
│   │   ├── app/
│   │   │   ├── (auth)/                 # login, register, forgot-password, verify-reset-code, reset-password
│   │   │   └── (app)/
│   │   │       ├── (tabs)/             # home, explore, events, feed, leaderboard, profile
│   │   │       ├── admin/              # SUPER_ADMIN console (users, clubs, sports, reports, audit log)
│   │   │       ├── chat/               # inbox, new-direct, new-group, room [id]
│   │   │       ├── points/             # my points overview & dynamic rules screen
│   │   │       ├── run/                # live GPS tracker, history, detail [id] + breakdown
│   │   │       ├── track/              # multi-sport tracker (GPS / Timer / Match Score)
│   │   │       ├── event/              # create, edit, detail, check-in
│   │   │       ├── partners/           # partner finder & requests
│   │   │       ├── club/               # discover/my clubs, detail [id], create/request form
│   │   │       ├── post/               # post composer & detail
│   │   │       ├── profile/            # edit profile, goals, personal records
│   │   │       └── user/               # public athlete profile + Message CTA
│   │   └── src/
│   │       ├── components/common/      # AppTextInput, FormScreen, StickyActionBar, PointsBreakdownCard...
│   │       ├── hooks/                  # useLiveRunTracking...
│   │       ├── services/               # api, admin, auth, activity, points, chat, club, event, partner...
│   │       └── stores/                 # Zustand stores
│   │
│   ├── api/                            # Fastify 4 REST + WebSocket server
│   │   ├── prisma/
│   │   │   ├── migrations/             # Versioned PostgreSQL SQL migrations
│   │   │   ├── schema.prisma           # PostgreSQL models, AuditLog, Club, PointsTransaction...
│   │   │   └── seed.ts                 # Canonical sports + 3 demo clubs
│   │   └── src/
│   │       ├── lib/                    # mailer, requireAdmin, adminBootstrap, clubHelpers...
│   │       ├── modules/                # auth, admin, users, events, runs, points, chat, clubs...
│   │       ├── prisma/autoMigrate.ts   # Runs `prisma migrate deploy` + bootstraps admins & sports
│   │       └── scripts/
│   │           ├── makeAdmin.ts        # CLI to promote an existing user to SUPER_ADMIN
│   │           └── recalculatePoints.ts # Idempotent --dry-run / --apply points migration
│   │
│   └── web/                            # React 19 + Vite web companion + AdminView console
│
└── packages/
    └── shared/                         # Shared Zod schemas, scoring engine, math & types
```

---

## 🚀 Getting Started

### Prerequisites
- **Node.js** >= 20
- **npm** >= 9
- **PostgreSQL** running locally (or Neon connection string)

### 1. Clone & Install
```bash
git clone https://github.com/AyariiAsma/SportUp.git
cd SportUp
npm install
```

### 2. Configure Environment Variables
Create `apps/api/.env` (see [apps/api/.env.example](apps/api/.env.example)):
```env
DATABASE_URL="postgresql://USER:PASSWORD@localhost:5432/sportup"
JWT_SECRET="your-super-secret-jwt-key"
JWT_REFRESH_SECRET="your-super-secret-refresh-key"

# Comma-separated emails promoted to SUPER_ADMIN on startup / signup
ADMIN_EMAILS="admin@yourdomain.com"

# Optional fallback if AppSetting doesn't override ('ADMIN_ONLY' | 'ANY_USER_WITH_APPROVAL')
CLUB_CREATION_POLICY="ADMIN_ONLY"

# Email Provider for Forgot Password (Resend 're_...', Brevo 'xkeysib-...', or SMTP below)
MAIL_PROVIDER_KEY="re_your_api_key"
MAIL_FROM="SportUp <no-reply@yourdomain.com>"
# SMTP fallback via nodemailer (optional instead of MAIL_PROVIDER_KEY):
# SMTP_HOST="smtp.example.com"
# SMTP_PORT=587
# SMTP_USER=""
# SMTP_PASS=""
```

For `apps/web`, optionally set `VITE_API_URL="http://localhost:3000/api/v1"` (defaults to `http://localhost:3000/api/v1`, also editable in the Web Admin sign-in form).

### 3. Run Migrations & Seed Sports + 3 Demo Clubs
```bash
cd apps/api
npx prisma migrate deploy
npx prisma db seed
```
Seeding is idempotent and populates all 9 canonical sports plus 3 demo clubs (`Tunis Morning Runners` `OPEN`, `Sousse Coastal Cyclists` `APPROVAL`, `La Marsa Padel Elite` `INVITE_ONLY`).

### 4. Promote Your First Super Admin (`SUPER_ADMIN`)
Never use a public endpoint to become admin. Provision the first `SUPER_ADMIN` using either:
- **Env Var:** Add the account's email(s) to `ADMIN_EMAILS` (comma-separated) in `apps/api/.env` or Render Environment and restart the API.
- **CLI Script:** Register the user first, then run from the monorepo root:
  ```bash
  npm run make-admin -- you@yourdomain.com
  ```

### 5. Run Locally
```bash
# From the monorepo root
npm run api      # Starts Fastify API on http://localhost:3000
npm run web      # Starts React + Vite Web Companion & Admin Portal
npm run mobile   # Starts Expo dev server
```

---

## 📧 Password Reset Email Setup (Render + Custom Domain DNS)

1. **Startup & Admin Diagnostics:** On startup, the API logs `MAIL provider configured: yes/no (mode=..., from=..., sandboxSender=...)`. Signed-in `SUPER_ADMIN` accounts can also check `GET /api/v1/admin/diagnostics/mail` (or view the Dashboard card in Mobile/Web Admin). Keys are never printed or returned.
2. **Render Environment Variables (`apps/api` service):**
   - Set `MAIL_PROVIDER_KEY` (`re_...` for Resend or `xkeysib-...` for Brevo HTTPS API — recommended on Render free tier where outbound SMTP ports may be blocked; or configure `SMTP_HOST`, `SMTP_PORT=587`, `SMTP_USER`, `SMTP_PASS`).
   - Set `MAIL_FROM` to a verified sender address on your domain, e.g. `SportUp <no-reply@yourdomain.com>`. Avoid leaving `onboarding@resend.dev` in production because sandbox senders can only deliver to your own Resend account email.
   - Set `ADMIN_EMAILS` to your initial super-admin email(s).
3. **DNS Records for Your Domain (SPF / DKIM / DMARC):**
   - Add your sending domain in Resend (or Brevo) and publish the exact DNS records provided in your domain registrar:
     - **SPF (`TXT` record on `@` or `send` subdomain):** e.g. `v=spf1 include:_spf.resend.com ~all` (or merge `include:` into your existing SPF record).
     - **DKIM (`CNAME` / `TXT` record(s)):** 1–3 host/value pairs generated by Resend/Brevo (e.g., `resend._domainkey.yourdomain.com`).
     - **DMARC (`TXT` record on `_dmarc`):** e.g. `v=DMARC1; p=none; rua=mailto:dmarc@yourdomain.com` (recommended for Gmail/Outlook deliverability).
   - Verify the domain shows **Verified** in the provider dashboard before triggering `POST /api/v1/auth/forgot-password` on mobile.

---

## 🧪 Tests, Typecheck & Verification

```bash
# Typecheck all 3 workspaces (packages/shared, apps/api, apps/mobile)
npm run typecheck

# Build packages/shared, apps/api, and apps/web
npm run build
npm run web:build

# Run all 11 automated unit & API integration suites (auth reset, Google auth, admin RBAC, clubs, posts, runs, analytics)
npm test

# Run idempotent points recalculation (dry-run first, then --apply)
cd apps/api && npx tsx src/scripts/recalculatePoints.ts --dry-run
cd apps/api && npx tsx src/scripts/recalculatePoints.ts --apply
```

---

## 📱 Building Mobile Releases (EAS)

Build profiles are configured in `apps/mobile/eas.json` (`EXPO_PUBLIC_API_URL` points to `https://sportup-8icn.onrender.com/api/v1` for `preview` and `production`):

```bash
cd apps/mobile

# Build Android preview APK
npx eas-cli build --platform android --profile preview

# Build production release
npx eas-cli build --platform android --profile production
```

---

## ✅ Mobile UI Verification Checklist (PR Template)

Before shipping mobile UI changes, verify every modified form/screen against:
- [ ] **Smallest supported screen** (e.g., 360px width): no clipped labels, buttons, or overflows
- [ ] **Keyboard open**: focused `<AppTextInput>` scrolls into view and `<StickyActionBar>` remains visible above keyboard & bottom safe area
- [ ] **Long text / 130% font scale**: text wraps cleanly without overlapping or hidden buttons
- [ ] **RTL (Arabic)**: inputs align right and directional layout/icons render properly

---

## ⚠️ Production Deployment Notes (Render + Neon)

- **Render Free-Tier Spin-Down:** `render.yaml` deploys `apps/api` on Render (`https://sportup-8icn.onrender.com`). On the free tier, idle instances spin down after 15 minutes (~30–50s cold start) and close active WebSocket connections. The mobile chat room automatically falls back to 4s REST polling when the WebSocket disconnects.
- **Auto-Migration:** `autoMigrate.ts` runs versioned `npx prisma migrate deploy` (no destructive `--accept-data-loss`), bootstraps `ADMIN_EMAILS`, and idempotently seeds canonical sports on startup.

---

## 📄 License

This project is for educational and personal use. All rights reserved by the SportUp team.

<div align="center">

Built with ❤️ by **Asma** — powered by TypeScript from top to bottom.

</div>

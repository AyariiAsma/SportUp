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
- **Filtered Leaderboards:** Filter by sport, time period (`Week` / `Month` / `All Time`), and scope (`Global` / `City` / `Club` / `Following` / `Near Me`), with anonymous/hidden privacy toggle, your rank pinned at the bottom, and tap-to-inspect member sport breakdowns & line items.

### 💬 Private 1-on-1 & Group Conversations (`v1.1.0`)
- **Strict Direct Chat Invariant:** `DIRECT` conversations always contain exactly 2 members and are deduplicated via a sorted unique `directKey` (`POST /api/v1/conversations/direct { userId }`).
- **Multiple Entry Points:** Start or resume a direct chat from athlete **profiles**, the **followers/following list**, **accepted partner requests**, or the inbox **New Message** user search.
- **Inbox & Chat Controls:** Inbox search, unread badges (`<UnreadBadge>` + app icon count + push notifications), read receipts, delivery states & offline outbox retry, typing indicators, WebSocket real-time delivery with REST polling fallback, plus **Mute**, **Delete Chat (My View)**, **Report**, and **Block/Unblock** controls.
- **Group & Event Chats:** Role-based group chats (`ADMIN` / `MEMBER`) supporting add/remove/leave and auto-created event chats.

### ⌨️ Accessible Forms, Keyboards & RTL Support (`v1.1.0`)
- Shared `<AppTextInput>`, `<FormScreen>`, and `<StickyActionBar>` components across auth, event creation/editing, partner requests, post composer, profile editing, goals, activity logging, and chat.
- Primary actions stay pinned above the software keyboard, tab bar, and device safe area (`softwareKeyboardLayoutMode: "resize"` on Android).
- High-contrast placeholders, multiline auto-grow, clear buttons, `maxFontSizeMultiplier={1.3}`, and RTL layout support (English, French, Arabic).

### 🏃 Multi-Sport Tracking, Reliability & Privacy
- **Config-Driven Tracking (`/(app)/track`):** `GPS` mode (Running, Cycling, Hiking), `TIMER` mode (Swimming, Yoga/Fitness), and `MANUAL_SCORE` mode (Football, Basketball, Tennis/Padel).
- **Reliable Live GPS Tracker (`/(app)/run/live`):** Real-time distance, pace/speed, kilometer splits, audio cues via `expo-speech`, GPS outlier filtering & smoothing, background tracking, crash recovery prompts, offline sync queue with idempotency, and `AppErrorBoundary`.
- **Activity Insights & Sharing (`/(app)/run/[id]`):** Interactive pace & elevation charts, kilometer splits, PR celebration modal, share card generator (`ActivityShareCard`), GPX export, and `.gpx` / `.tcx` / `.fit` / Strava `.zip` activity import.
- **Privacy & Safety:** Home privacy zones ON by default (start/end route trimming), per-activity visibility (`PUBLIC` / `FOLLOWERS` / `PRIVATE`) and map hiding, **Live Beacon** location sharing (`POST /api/v1/beacon`), account data export (`GET /api/v1/privacy/export`), and full account deletion (`DELETE /api/v1/privacy/account`).
- **Events & Partner Finder:** Map/list discovery, recurring events, capacity waitlists, organizer cancellation/reschedule notifications, `"I'm running late"` check-in status, results linked from tracked activities, and partner matching (`POST /api/v1/partners`) that opens direct chats on acceptance.

### 🏟️ Sport Communities, Local Clubs, Challenges & Retention
- **Sport Communities & Local Clubs (`/(app)/club`):** Official `SPORT_COMMUNITY` groups seeded per sport (auto-joined when selecting preferred sports, with leave support) alongside user/admin `LOCAL_CLUB` communities (`My clubs` & `Discover` with search, sport, and city filters).
- **Privacy Modes (`ClubPrivacy`):** `OPEN` (instant join), `APPROVAL` (`PENDING` queue + manager notifications), and `INVITE_ONLY` (manager invites via `POST /api/v1/clubs/:id/invite`).
- **Club Roles (`ClubRole`):** `OWNER`, `CLUB_ADMIN` / `ADMIN`, `MODERATOR`, and `MEMBER`, with role-checked management, club events, announcements, per-sport club leaderboards, and configurable `clubCreationPolicy` (`ADMIN_ONLY` or `ANY_USER_WITH_APPROVAL`).
- **Leaderboards, Goals & Retention:** Global/city/club/following/near-me leaderboards with anonymous/hidden privacy toggle, weekly/monthly goals & streaks, starter challenges, one-tap kudos, localized weekly recap cards, and notification quiet hours.
- **Growth & Optional Pro (`/(app)/premium`, `/(app)/routes/builder`):** Deep-link invites (`/(app)/invite/[type]/[id]`), milestone-gated Play Store review prompts, in-app feedback inbox (`/(app)/settings/feedback` & `/(app)/admin/feedback`), legal pages (`/legal`), custom route builder, and optional RevenueCat premium tier (core tracking, safety/privacy, clubs, chat, and events remain free).

### 🛡️ Super Admin Console (Mobile & Web) & Moderation
- **DB-Verified RBAC:** Protected routes under `/api/v1/admin/*` verify `role === 'SUPER_ADMIN'` live against PostgreSQL (`requireAdmin`), enforce rate limits, and record every mutation in `AuditLog`.
- **Mobile Admin (`Settings → Administration → Admin Panel`):** Visible only to `SUPER_ADMIN`, with confirmation prompts across Dashboard + Mail Diagnostics, Users & Points Ledger (suspend/unsuspend, promote/demote, force password reset, delete, void points, dry-run recalculation), Clubs (+ Creation Policy & Requests), Sports Registry, Content Moderation Reports, Feedback Inbox, Store Checklist, and Audit Log.
- **Web Admin (`apps/web` → Admin tab):** Desktop console connecting to `VITE_API_URL` (configurable API URL at login) with the same `SUPER_ADMIN` role guard.

### 🔐 Authentication & Password Reset by Email (EN / FR / AR)
- **Google Sign-In:** Server-side `idToken` audience verification (`GOOGLE_CLIENT_IDS` / `GOOGLE_WEB_CLIENT_ID`), safe account linking, and Connected Accounts management in Settings.
- **Password Reset by Email:** 6-digit HMAC-hashed `PasswordResetToken` (`10 min` expiry, max `5` attempts, single use), generic `200` anti-enumeration responses, strict rate limits, full session invalidation across devices upon reset, and explanatory guidance emails for Google-only accounts across localized EN/FR/AR HTML + plain-text templates.

---

## 🛠️ Tech Stack

| Layer | Technologies |
|---|---|
| **Mobile (`apps/mobile`)** | React Native `0.86`, Expo SDK `57`, Expo Router, TypeScript, Zustand, TanStack Query v5, React Hook Form + Zod, NetInfo, Expo Location / Task Manager / Image / File System / Document Picker / Speech / Notifications / Store Review, React Native Maps, FlashList |
| **API (`apps/api`)** | Fastify 4, TypeScript, Prisma ORM `5.x`, PostgreSQL, `@fastify/jwt`, `@fastify/websocket`, `@fastify/rate-limit`, `@fastify/multipart`, `bcrypt`, `zod`, `sharp`, `@sentry/node` (optional server error tracking) |
| **Web (`apps/web`)** | React 19, Vite 5, Tailwind CSS, Leaflet & OpenStreetMap |
| **Shared (`packages/shared`)** | Zod schemas, TypeScript models, sports & scoring config (`SPORT_REGISTRY`, `SPORT_SCORING_CONFIG`), geodesic & segment math, `.gpx`/`.tcx`/`.fit` activity parsers, invite links, chat permissions |
| **Cloud & Infra** | PostgreSQL (Local / Neon), Render.com (API), Expo EAS (Android/iOS builds), GitHub Actions (CI + optional Render keep-alive) |

---

## 🗂️ Project Structure

```text
SportUp/
├── .github/workflows/
│   ├── ci.yml                          # PostgreSQL 15 migrations, typecheck, web build, and 18 test suites
│   └── keep-alive.yml                  # Scheduled health ping (when secrets.API_HEALTH_URL is set)
├── apps/
│   ├── mobile/                         # React Native / Expo SDK 57 app (v1.1.0)
│   │   ├── app/
│   │   │   ├── (auth)/                 # welcome, login, register, forgot-password, verify-reset-code, reset-password
│   │   │   └── (app)/
│   │   │       ├── (tabs)/             # home, events, feed, leaderboard, analytics, profile
│   │   │       ├── admin/              # SUPER_ADMIN console (users, clubs, sports, reports, feedback, store checklist, audit log)
│   │   │       ├── chat/               # inbox, new-direct, new-group, room [id] + unread badges & retry outbox
│   │   │       ├── club/               # official sport communities, discover/my local clubs, detail [id], create/request
│   │   │       ├── event/              # create, edit, detail, check-in, results
│   │   │       ├── invite/[type]/[id]  # deep-link resolver for clubs, events & runs
│   │   │       ├── partners/           # partner finder & requests
│   │   │       ├── points/             # my points overview & dynamic rules screen
│   │   │       ├── post/               # post composer
│   │   │       ├── premium/            # optional SportUp Pro plans & restore purchases
│   │   │       ├── profile/            # edit profile, goals, personal records
│   │   │       ├── routes/             # custom route builder
│   │   │       ├── run/                # live GPS tracker, history (+ import), detail [id] (charts, splits, share card)
│   │   │       ├── settings/           # privacy zones, legal docs, feedback form
│   │   │       └── track/              # multi-sport tracker (GPS / Timer / Match Score)
│   │   └── src/
│   │       ├── components/common/      # AppTextInput, FormScreen, StickyActionBar, UnreadBadge, Skeleton, ServerWakeBanner, AppErrorBoundary, CachedImage...
│   │       ├── hooks/                  # useLiveRunTracking...
│   │       ├── services/               # api, admin, auth, activity, beacon, billing, chat, club, event, growth, partner, points, privacy, routeBuilder, telemetry...
│   │       └── stores/                 # auth, location, offlineSync, onboarding, serverStatus, tracking, unread
│   │
│   ├── api/                            # Fastify 4 REST + WebSocket server
│   │   ├── prisma/
│   │   │   ├── migrations/             # 19 versioned PostgreSQL SQL migrations (no destructive db push)
│   │   │   ├── schema.prisma           # PostgreSQL models (AuditLog, Club, ClubMember, PointsTransaction, FeedbackReport...)
│   │   │   └── seed.ts                 # Canonical sports, official sport communities, 3 demo clubs, starter challenges
│   │   └── src/
│   │       ├── lib/                    # mailer, googleAuth, entitlements, push, zipImport, requireAdmin, adminBootstrap, privacyHelpers...
│   │       ├── modules/                # auth, admin, analytics, billing, challenges, chat, clubs, events, growth, kudos, motivation, notifications, partners, points, posts, privacy, rank, reports, routes, runs, segments, sports, users
│   │       ├── prisma/autoMigrate.ts   # In-process versioned SQL migrations (with P3005 recovery) + admin & sports bootstrap
│   │       └── scripts/
│   │           ├── makeAdmin.ts        # CLI to promote an existing user to SUPER_ADMIN
│   │           └── recalculatePoints.ts # Idempotent --dry-run / --apply points migration
│   │
│   └── web/                            # React 19 + Vite web companion + AdminView console
│
└── packages/
    └── shared/                         # Shared Zod schemas, scoring engine, math, parsers, invite links & chat permissions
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

# Google OAuth client IDs accepted for server-side ID token verification
GOOGLE_CLIENT_IDS="web-client-id.apps.googleusercontent.com,android-client-id.apps.googleusercontent.com"
GOOGLE_WEB_CLIENT_ID="web-client-id.apps.googleusercontent.com"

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

# Optional server error tracking & RevenueCat billing
# SENTRY_DSN=""
# REVENUECAT_SECRET_API_KEY=""
# REVENUECAT_WEBHOOK_SECRET=""
```

For `apps/web`, optionally set `VITE_API_URL="http://localhost:3000/api/v1"` (defaults to `http://localhost:3000/api/v1`, also editable in the Web Admin sign-in form).

For `apps/mobile` (`eas.json` / `.env`):
- `EXPO_PUBLIC_API_URL` (set to `https://sportup-8icn.onrender.com/api/v1` in `preview` and `production` EAS profiles)
- Optional RevenueCat mobile SDK keys (`EXPO_PUBLIC_REVENUECAT_ANDROID_KEY`, `EXPO_PUBLIC_REVENUECAT_IOS_KEY`) for in-app purchases in EAS builds.

### 3. Run Migrations & Seed Sports, Communities, Demo Clubs & Challenges
```bash
cd apps/api
npx prisma migrate deploy
npx prisma db seed
```
Seeding is idempotent and populates all 9 canonical sports, official `SPORT_COMMUNITY` clubs for each sport, 3 demo clubs (`Tunis Morning Runners` `OPEN`, `Sousse Coastal Cyclists` `APPROVAL`, `La Marsa Padel Elite` `INVITE_ONLY`), and starter monthly challenges.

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

# Run all automated unit & API integration suites (23 suites / 99 tests)
npm test

# Regenerate or verify the Feature Matrix table in README.md
npm run docs:features
npm run docs:features -- --check

# Run idempotent points recalculation (dry-run first, then --apply)
cd apps/api && npx tsx src/scripts/recalculatePoints.ts --dry-run
cd apps/api && npx tsx src/scripts/recalculatePoints.ts --apply
```

---

## 📱 Building Mobile Releases (EAS)

Build profiles are configured in [apps/mobile/eas.json](apps/mobile/eas.json) (`EXPO_PUBLIC_API_URL` points to `https://sportup-8icn.onrender.com/api/v1` for `preview` and `production`):

```bash
# Build Android preview APK
npm run build:android

# Build production release
npm run build:android:prod
```

---

## ✅ Mobile UI Verification Checklist (PR Template)

Before shipping mobile UI changes, verify every modified form/screen against:
- [ ] **Smallest supported screen** (e.g., 360px width): no clipped labels, buttons, or overflows
- [ ] **Keyboard open**: focused `<AppTextInput>` scrolls into view and `<StickyActionBar>` remains visible above keyboard & bottom safe area
- [ ] **Long text / 130% font scale**: text wraps cleanly without overlapping or hidden buttons
- [ ] **RTL (Arabic)**: inputs align right and directional layout/icons render properly

---

## ⚠️ Production Deployment Notes (Render + Neon) & CI

- **Fast Boot & Render Cold-Start Mitigation:** `apps/api/src/server.ts` binds the HTTP port immediately and answers `200` on `GET /api/v1/health` while `autoMigrate.ts` runs background startup tasks. On the Render free tier, idle instances still spin down unless pinged; `.github/workflows/keep-alive.yml` pings `secrets.API_HEALTH_URL` every 10 minutes, and the mobile app displays `<ServerWakeBanner />` with automatic GET retry during cold starts.
- **Versioned SQL Migrations (No `db push --accept-data-loss`):** `autoMigrate.ts` applies pending SQL files from `apps/api/prisma/migrations/` in-process (avoiding Prisma CLI memory spikes on 512 MB Render instances, recovering failed rows, and baselining legacy `P3005` schemas automatically), then bootstraps `ADMIN_EMAILS` and canonical sports. Take a Neon database branch/snapshot before applying high-risk schema changes.
- **GitHub Actions CI (`.github/workflows/ci.yml`):** Automatically runs `prisma migrate deploy`, `npm run typecheck`, `npm run web:build`, and `npm test` against PostgreSQL 15 on pushes and pull requests to `main`/`master`.

---

## 🚩 Feature Flags

SportUp hides secondary features behind database-backed feature flags so launch UX stays simple without deleting any code, tables, routes, or user data.

### How feature flags work
- **Single source of truth:** `FEATURE_REGISTRY` in [packages/shared/src/config/features.ts](packages/shared/src/config/features.ts) defines every key, label (EN/FR/AR), category, default state, hard (`dependsOn`) and soft (`softDependsOn`) dependencies, `lockedOn` safety locks, and governed screens/routes.
- **Database & API:** Stored in `feature_flags` (seeded idempotently without overwriting admin changes). Served via `GET /api/v1/config/features` (60s in-memory cache, `ETag` / `304`, anonymous users receive only `{ auth: true }`). Enforced per route on the server with `requireFeature(key)` returning `404 { code: "FEATURE_DISABLED" }`.
- **Mobile:** Loaded non-blockingly at startup via `useFeaturesStore` (`AsyncStorage` cache + registry default fallback), gated with `useFeature(key)` / `<FeatureGate>`, and guarded in `apps/mobile/app/(app)/_layout.tsx` so deep links to disabled features redirect to Home.

### How to turn a feature on or off from the admin panel
- **Mobile:** `Settings` → `Admin Panel` → **Feature Flags**.
- **Web:** Sign in as `SUPER_ADMIN` → **Features** tab.
- Every toggle, rollout percentage (`0–100%`), allow/deny user override, preset change, and reset asks for confirmation, shows hard/soft dependency warnings, writes an immutable `AuditLog` entry, and invalidates the server cache immediately. `lockedOn` features (`auth`, `tracking`, `privacy`, `liveBeacon`) cannot be disabled.

### How to add a new feature flag (3 steps)
1. Add the flag definition to `FEATURE_REGISTRY` and `FEATURE_PRESETS` in [packages/shared/src/config/features.ts](packages/shared/src/config/features.ts).
2. Gate the API route with `requireFeature('<key>')` (and mobile UI with `<FeatureGate feature="<key>">` / `useFeature('<key>')`).
3. Run `npm run docs:features` (and add tests) so the Feature Matrix below stays in sync.

### Launch presets
- **MINIMAL:** Core & safety essentials only (`storeReview` OFF).
- **STANDARD:** Core + community + everyday retention (`storeReview` ON).
- **FULL:** All features enabled (including analytics, challenges, import, route builder, and optional premium).

### Feature Matrix

<!-- FEATURE_MATRIX_START -->
| Key | Name | Category | Default | Hard Deps | Soft Deps | Locked | Presets (M/S/F) | Screens & Routes |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| `auth` | Authentication & Profiles | `CORE` | ON | — | — | Yes | ON / ON / ON | `(auth)/*`, `onboarding`, `(app)/location`, `/api/v1/auth/*`, `/api/v1/sports/*` |
| `tracking` | Activity Tracking | `CORE` | ON | — | — | Yes | ON / ON / ON | `(app)/track`, `(app)/run/live`, `(app)/run/history`, `POST /api/v1/runs/sync`, `GET /api/v1/runs/my-runs` |
| `events` | Events & Sessions | `CORE` | ON | — | `points`, `kudos` | No | ON / ON / ON | `(tabs)/index`, `(tabs)/events`, `(app)/event/create`, `/api/v1/events/*`, `POST /api/v1/reports` |
| `chat` | Messages & Chat | `CORE` | ON | — | `notifications` | No | ON / ON / ON | `(tabs) Messages tab`, `(app)/chat/index`, `(app)/chat/[id]`, `/api/v1/chat/*`, `/api/v1/conversations/*` |
| `notifications` | Notifications | `CORE` | ON | — | — | No | ON / ON / ON | `(app)/notifications`, `(app)/settings (Notifications)`, `/api/v1/notifications/*` |
| `points` | Per-Sport Points Ledger | `CORE` | ON | `tracking` | — | No | ON / ON / ON | `(app)/points/index`, `(app)/points/rules`, `(app)/run/[id] (PointsBreakdownCard)`, `GET /api/v1/points/me`, `GET /api/v1/me/points` |
| `privacy` | Privacy, Export & Account Deletion | `SAFETY` | ON | — | — | Yes | ON / ON / ON | `(app)/settings/privacy-zones`, `(app)/settings/legal`, `(app)/settings (Export & Delete Account)`, `/api/v1/privacy/*`, `GET /api/v1/users/me/export` |
| `liveBeacon` | Live Safety Beacon | `SAFETY` | ON | — | — | Yes | ON / ON / ON | `(app)/run/live (Beacon button & modal)`, `/api/v1/beacon/*` |
| `feed` | Social Feed | `COMMUNITY` | ON | — | `tracking`, `events` | No | OFF / ON / ON | `(tabs)/index (Feed segment)`, `(tabs)/feed`, `(app)/post/create`, `/api/v1/posts/*`, `/api/v1/feed/*` |
| `partners` | Training Partners | `COMMUNITY` | ON | — | `chat` | No | OFF / ON / ON | `(tabs)/index (Partners segment)`, `(app)/partners/index`, `(app)/partners/[id]`, `/api/v1/partners/*` |
| `clubs` | Sport Communities & Clubs | `COMMUNITY` | ON | — | `events`, `leaderboard`, `inviteLinks` | No | OFF / ON / ON | `(tabs)/index (Clubs segment)`, `(app)/club/index`, `(app)/club/[id]`, `/api/v1/clubs/*`, `GET /api/v1/me/clubs` |
| `leaderboard` | Leaderboards | `COMMUNITY` | ON | `points` | — | No | OFF / ON / ON | `(tabs)/leaderboard`, `(tabs)/home (Your rank card)`, `(app)/club/[id] (Leaderboard sub-tab)`, `GET /api/v1/leaderboard`, `GET /api/v1/points/leaderboard` |
| `motivation` | Daily Motivation | `RETENTION` | ON | — | — | No | OFF / ON / ON | `(tabs)/home (Daily Motivation card)`, `/api/v1/motivation/*` |
| `goals` | Goals, Streaks & Personal Records | `RETENTION` | ON | `tracking` | `storeReview` | No | OFF / ON / ON | `(app)/profile/goals`, `(app)/profile/personal-records`, `GET /api/v1/analytics/goals`, `POST /api/v1/analytics/goals` |
| `kudos` | Activity Kudos | `RETENTION` | ON | `tracking` | `notifications` | No | OFF / ON / ON | `(app)/run/[id] (Kudos button)`, `(app)/settings (Activity Kudos toggle)`, `POST /api/v1/runs/:id/kudos`, `GET /api/v1/runs/:id/kudos` |
| `challenges` | Challenges & Badges | `RETENTION` | OFF | `tracking`, `points` | `clubs` | No | OFF / OFF / ON | `(app)/challenges/index`, `(app)/settings (Challenge toggle)`, `/api/v1/challenges/*` |
| `weeklyRecap` | Weekly Recap Card & Push | `RETENTION` | OFF | `tracking`, `points` | `analytics`, `notifications` | No | OFF / OFF / ON | `(tabs)/home (WeeklyRecapCard)`, `(tabs)/analytics (WeeklyRecapCard)`, `(app)/settings (Weekly Recap toggle)`, `GET /api/v1/analytics/weekly-recap`, `POST /api/v1/analytics/weekly-recap/dispatch` |
| `analytics` | Performance Analytics | `RETENTION` | OFF | `tracking` | `premium` | No | OFF / OFF / ON | `(tabs)/analytics`, `GET /api/v1/analytics/dashboard` |
| `stravaImport` | GPX / TCX / FIT / Strava Import | `GROWTH` | OFF | `tracking` | `points`, `challenges` | No | OFF / OFF / ON | `(app)/run/history (Import File button)`, `POST /api/v1/runs/import-gpx`, `POST /api/v1/runs/import-file` |
| `shareCards` | Story Share Cards | `GROWTH` | OFF | `tracking` | — | No | OFF / OFF / ON | `(app)/run/[id] (Share Story Card modal)` |
| `inviteLinks` | Invite Deep Links | `GROWTH` | OFF | — | `clubs`, `events`, `chat` | No | OFF / OFF / ON | `(app)/invite/[type]/[id]`, `(tabs)/profile (Invite Friends)`, `(app)/club/[id] (Share)`, `GET /api/v1/growth/invite/:type/:id` |
| `feedbackInbox` | Feedback & Bug Report Inbox | `GROWTH` | OFF | — | — | No | OFF / OFF / ON | `(app)/settings/feedback`, `(app)/admin/feedback`, `POST /api/v1/growth/feedback`, `GET /api/v1/growth/feedback/mine` |
| `storeReview` | In-App Store Review Prompt | `GROWTH` | OFF | — | `events`, `goals` | No | OFF / ON / ON | `(app)/run/live (post-PR/streak prompt)`, `(app)/event/[id] (post-event prompt)`, `POST /api/v1/growth/review-prompt/check` |
| `premium` | SportUp Pro (Optional) | `PREMIUM` | OFF | — | `analytics`, `routeBuilder`, `tracking` | No | OFF / OFF / ON | `(app)/premium/index`, `(app)/settings (SportUp Pro)`, `(tabs)/analytics (ACWR & Heatmap)`, `/api/v1/billing/*`, `GET /api/v1/analytics/premium-insights` |
| `routeBuilder` | Custom Route Builder | `PREMIUM` | OFF | `tracking` | `premium` | No | OFF / OFF / ON | `(app)/routes/builder`, `/api/v1/custom-routes/*` |
<!-- FEATURE_MATRIX_END -->

---

## 🚩 Feature Flags

SportUp hides secondary features behind database-backed feature flags so launch UX stays simple without deleting any code, tables, routes, or user data.

### How feature flags work
- **Single source of truth:** `FEATURE_REGISTRY` in [packages/shared/src/config/features.ts](packages/shared/src/config/features.ts) defines every key, label (EN/FR/AR), category, default state, hard (`dependsOn`) and soft (`softDependsOn`) dependencies, `lockedOn` safety locks, and governed screens/routes.
- **Database & API:** Stored in `feature_flags` (seeded idempotently without overwriting admin changes). Served via `GET /api/v1/config/features` (60s in-memory cache, `ETag` / `304`, anonymous users receive only `{ auth: true }`). Enforced per route on the server with `requireFeature(key)` returning `404 { code: "FEATURE_DISABLED" }`.
- **Mobile:** Loaded non-blockingly at startup via `useFeaturesStore` (`AsyncStorage` cache + registry default fallback), gated with `useFeature(key)` / `<FeatureGate>`, and guarded in `apps/mobile/app/(app)/_layout.tsx` so deep links to disabled features redirect to Home.

### How to turn a feature on or off from the admin panel
- **Mobile:** `Settings` → `Admin Panel` → **Feature Flags**.
- **Web:** Sign in as `SUPER_ADMIN` → **Features** tab.
- Every toggle, rollout percentage (`0–100%`), allow/deny user override, preset change, and reset asks for confirmation, shows hard/soft dependency warnings, writes an immutable `AuditLog` entry, and invalidates the server cache immediately. `lockedOn` features (`auth`, `tracking`, `privacy`, `liveBeacon`) cannot be disabled.

### How to add a new feature flag (3 steps)
1. Add the flag definition to `FEATURE_REGISTRY` and `FEATURE_PRESETS` in [packages/shared/src/config/features.ts](packages/shared/src/config/features.ts).
2. Gate the API route with `requireFeature('<key>')` (and mobile UI with `<FeatureGate feature="<key>">` / `useFeature('<key>')`).
3. Run `npm run docs:features` (and add tests) so the Feature Matrix below stays in sync.

### Launch presets
- **MINIMAL:** Core & safety essentials only (`storeReview` OFF).
- **STANDARD:** Core + community + everyday retention (`storeReview` ON).
- **FULL:** All features enabled (including analytics, challenges, import, route builder, and optional premium).

### Feature Matrix

<!-- FEATURE_MATRIX_START -->
<!-- FEATURE_MATRIX_END -->

---

## 📄 License

This project is for educational and personal use. All rights reserved by the SportUp team.

<div align="center">

Built with ❤️ by **Asma** — powered by TypeScript from top to bottom.

</div>

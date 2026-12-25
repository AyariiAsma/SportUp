<div align="center">

# 🏃‍♂️ SportUp

**The Multi-Sport Social Tracking & Community App**

*Connect. Train. Compete.*

[![Version](https://img.shields.io/badge/Version-1.1.0-FF6B35)](https://github.com/AyariiAsma/SportUp)
[![Expo SDK](https://img.shields.io/badge/Expo-58.0-000020?logo=expo)](https://expo.dev)
[![React Native](https://img.shields.io/badge/React%20Native-0.88-61DAFB?logo=react)](https://reactnative.dev)
[![Fastify](https://img.shields.io/badge/Fastify-4.x-000000?logo=fastify)](https://fastify.dev)
[![Prisma](https://img.shields.io/badge/Prisma-5.x-2D3748?logo=prisma)](https://prisma.io)
[![PostgreSQL](https://img.shields.io/badge/PostgreSQL-blue?logo=postgresql)](https://www.postgresql.org)
[![TypeScript](https://img.shields.io/badge/TypeScript-5.x-3178C6?logo=typescript)](https://www.typescriptlang.org)

</div>

---

## 📖 Overview

**SportUp** is a full-stack, multi-sport social fitness platform built with **React Native (Expo SDK 58)**, **Fastify 4**, **Prisma**, **PostgreSQL**, and **TypeScript**. Athletes can track activities across 8+ sports, discover group events, join sport communities and local clubs, find training partners, chat in real time, set goals, and compete on per-sport leaderboards with an auditable points ledger.

Secondary features are controlled by database-backed **Feature Flags** (`FEATURE_REGISTRY`), allowing a `SUPER_ADMIN` to keep the launch UI simple and turn features on or off without deleting code, tables, or user data.

---

## 🛠️ Tech Stack

| Layer | Technologies |
|---|---|
| **Mobile (`apps/mobile`)** | React Native `0.88.2`, Expo SDK `58`, Expo Router, TypeScript, Zustand, TanStack Query v5, React Hook Form + Zod, NetInfo, Expo Location / Task Manager / Image / File System / Document Picker / Speech / Notifications / Store Review, React Native Maps, FlashList |
| **API (`apps/api`)** | Fastify 4, TypeScript, Prisma ORM `5.x`, PostgreSQL, `@fastify/jwt`, `@fastify/websocket`, `@fastify/rate-limit`, `@fastify/multipart`, `bcrypt`, `zod`, `sharp`, `nodemailer`, `google-auth-library`, `@sentry/node` |
| **Web (`apps/web`)** | React 19, Vite 5, Tailwind CSS, Leaflet & OpenStreetMap (Web Companion + `SUPER_ADMIN` Console) |
| **Shared (`packages/shared`)** | Zod schemas, TypeScript models, `FEATURE_REGISTRY`, `SPORT_REGISTRY`, `SPORT_SCORING_CONFIG`, geodesic & segment math, `.gpx`/`.tcx`/`.fit` parsers, invite links |
| **Infra & CI** | PostgreSQL (Local / Neon), Render.com (API), Expo EAS (Android/iOS builds), GitHub Actions (CI + optional keep-alive) |

---

## 🚦 Live vs Feature-Flagged Features (All 26 Features & How to Use)

Every user-facing capability is mapped to a key in [packages/shared/src/config/features.ts](file:///home/asma/Work/SportUp/packages/shared/src/config/features.ts).
- **Live (ON by default):** Active immediately at launch. Four essential features (`auth`, `tracking`, `privacy`, `liveBeacon`) are **Locked ON** and cannot be disabled.
- **Flagged (OFF by default):** Built and ready in the codebase, hidden at launch, and toggleable anytime by a `SUPER_ADMIN` from **Admin → Feature Flags**.

### 🟢 Live Features (15 ON by Default)

| Feature (`key`) | Status | Description | How to Use |
| --- | --- | --- | --- |
| **Authentication & Profiles** (`auth`) | Live · Locked | Sign up, email/password login (with show/hide password), Google Sign-In, 6-digit email password reset, onboarding, preferred sports, and athlete profiles. | Open app → Sign up / Sign in (or **Continue with Google** / **Forgot Password?**) → complete onboarding & location → view/edit via **Profile** tab. |
| **Activity Tracking** (`tracking`) | Live · Locked | Multi-sport tracking (`GPS` for Running/Cycling/Hiking, `TIMER` for Swimming/Yoga, `MANUAL_SCORE` for Football/Basketball/Tennis/Padel), splits, audio cues, offline sync, crash recovery, and My Activities. | Tap the center **Record** tab button → pick sport & mode → **Start** → **Save** when finished. View history in **Profile → My Activities**. |
| **Privacy, Export & Account Deletion** (`privacy`) | Live · Locked | Home privacy zones (start/end route trimming), default activity visibility (`PUBLIC`/`FOLLOWERS`/`PRIVATE`), JSON data export, legal policies, and full account deletion. | **Profile → Settings** → configure **Privacy Zones**, **Export My Data**, **Legal**, or **Delete Account**. |
| **Live Safety Beacon** (`liveBeacon`) | Live · Locked | Share real-time GPS coordinates during an active workout with up to 3 trusted contacts. | During a live GPS workout on `(app)/run/live`, tap the **Beacon** button and add/notify up to 3 emergency contacts. |
| **Events & Sessions** (`events`) | Live · Toggleable | Create, discover (list/map), join, waitlist, check in (`"I'm running late"`), view weather & results, and auto-create event chats. | Tap **Events** on **Home** or **Explore → Events** → tap an event to join/check in, or **+** to create one. |
| **Messages & Chat** (`chat`) | Live · Toggleable | 1-on-1 direct chats (`directKey` deduplicated) and group/event chats with WebSocket delivery, `<UnreadBadge>`, typing indicators, offline retry, mute, report, and block. | Tap **Messages** tab → tap **New Message** or open a chat from a user profile / accepted partner request. |
| **Notifications** (`notifications`) | Live · Toggleable | In-app notification center, Expo push delivery, deep-link routing to exact posts/events/clubs/chats, category toggles, and quiet hours. | Tap the **Bell** icon on **Home** to view notifications, or manage categories & quiet hours in **Settings → Notifications**. |
| **Per-Sport Points Ledger** (`points`) | Live · Toggleable | Auditable `PointsTransaction` ledger with anti-cheat validation, per-sport levels (`Beginner → Elite`), itemized activity breakdown cards, and transparent scoring rules. | Open any saved activity to view its **Points Breakdown**, or tap **Profile → Points** and **How Points Work**. |
| **Social Feed** (`feed`) | Live · Toggleable | Community posts with photos, likes, comments, and `@mentions`. | View preview on **Home** or open **Explore → Feed** → tap **+** to publish a post or tap a post to comment. |
| **Training Partners** (`partners`) | Live · Toggleable | Discover nearby training partners by sport/level, send/accept partner requests, and jump into direct chat on acceptance. | Tap **Partners** on **Home** or **Explore → Partners** → browse suggestions and tap **Send Request**. |
| **Sport Communities & Clubs** (`clubs`) | Live · Toggleable | Official `SPORT_COMMUNITY` groups (auto-joined per preferred sport) and `LOCAL_CLUB` groups (`OPEN`, `APPROVAL`, `INVITE_ONLY`) with name-only search, sport/city filters, pending approval status, and paginated **See all members**. | Tap **Clubs** on **Home** or **Explore → Clubs** → switch **My Clubs / Discover**, tap a club to join/view announcements, or **+** to create/request a club. |
| **Leaderboards** (`leaderboard`) | Live · Toggleable | Per-sport rankings with **All / Week / Month** switch, **Filter** sheet (**Everyone**, **Following**, **Club** filtered by selected sport), pinned personal rank, and tap-to-inspect points breakdown. | Open **Home → Your Rank** card or **Explore / Profile → Leaderboard** → pick a sport chip and period/filter. |
| **Daily Motivation** (`motivation`) | Live · Toggleable | Daily inspirational athlete quote card with likes on Home. | Visible on the **Home** screen; tap the heart icon to like today's quote. |
| **Goals, Streaks & Personal Records** (`goals`) | Live · Toggleable | Weekly/monthly training goals, streak counters, and automatic Personal Records (computed on sync/edit/delete). | **Profile → Goals** or **Profile → Personal Records** (PR badges also appear on run details). |
| **Activity Kudos** (`kudos`) | Live · Toggleable | One-tap kudos encouragement on completed activities. | Open any activity in **Feed** or **Run Detail** and tap **Kudos**. |

### 🟡 Feature-Flagged Features (11 OFF by Default)

| Feature (`key`) | Status | Description | How to Use (Once Enabled in Admin) |
| --- | --- | --- | --- |
| **Leaderboard Advanced Filters** (`leaderboardAdvancedFilters`) | Flagged (OFF) | Adds **City** and **Near Me** scope controls to the leaderboard screen. | Open **Leaderboard → Filter** to filter rankings by city or nearby athletes. |
| **Challenges & Badges** (`challenges`) | Flagged (OFF) | Monthly distance, elevation, and streak challenges with milestone badges. | Open **Profile → More → Challenges** to join active challenges and track progress. |
| **Weekly Recap Card & Push** (`weeklyRecap`) | Flagged (OFF) | Localized weekly training summary card and scheduled recap push notification. | Appears on **Home** (and **Analytics** if enabled); toggle push in **Settings**. |
| **Performance Analytics** (`analytics`) | Flagged (OFF) | Training dashboard with distance/volume charts and load breakdowns. | Open **Profile → More → Analytics** to inspect weekly/monthly trends. |
| **GPX / TCX / FIT / Strava Import** (`stravaImport`) | Flagged (OFF) | Import external workouts from `.gpx`, `.tcx`, `.fit`, or Strava `.zip` archives. | Open **Profile → My Activities → Import File** and pick a workout file. |
| **Story Share Cards** (`shareCards`) | Flagged (OFF) | Generate shareable workout image cards with route map and stats. | Open any saved activity in **Run Detail** and tap **Share Story Card**. |
| **Invite Deep Links** (`inviteLinks`) | Flagged (OFF) | Shareable deep links (`/(app)/invite/[type]/[id]`) to join clubs, events, or runs. | Tap **Share / Invite** on a club, event, or **Profile → Invite Friends**. |
| **Feedback & Bug Report Inbox** (`feedbackInbox`) | Flagged (OFF) | In-app bug/feedback form for users and triage inbox for `SUPER_ADMIN`. | Users submit via **Settings → Send Feedback**; admins triage in **Admin → Feedback**. |
| **In-App Store Review Prompt** (`storeReview`) | Flagged (OFF) | Milestone-gated Play Store / App Store review prompt after PRs, streaks, or events. | Triggers automatically on eligible milestones (enabled in `STANDARD` and `FULL` presets). |
| **SportUp Pro** (`premium`) | Flagged (OFF) | Optional RevenueCat subscription unlocking ACWR training load and personal heatmap. | Open **Settings / Profile → SportUp Pro** to subscribe or restore purchases. |
| **Custom Route Builder** (`routeBuilder`) | Flagged (OFF) | Tap-to-plan custom GPS waypoint routes with distance and elevation estimates. | Open **Profile → More → Route Builder** to draw and save custom routes. |

---

## 🚩 Feature Flags System & Admin Guide

### How feature flags work
- **Single source of truth:** `FEATURE_REGISTRY` in [packages/shared/src/config/features.ts](file:///home/asma/Work/SportUp/packages/shared/src/config/features.ts) defines each key, localized EN/FR/AR labels, category, default state, hard (`dependsOn`) and soft (`softDependsOn`) dependencies, `lockedOn` locks, and controlled screens/API routes.
- **Database & Server Enforcement:** Stored in `feature_flags` (seeded idempotently without overwriting admin overrides). Served via `GET /api/v1/config/features` (60s in-memory cache + `ETag`, anonymous callers receive `{ auth: true }`) and enforced per route via `requireFeature(key)` returning `404 { code: "FEATURE_DISABLED" }`.
- **Mobile Gating:** Loaded non-blockingly at startup in `useFeaturesStore` (`AsyncStorage` cache + registry defaults), checked via `useFeature(key)` / `<FeatureGate>`, and guarded in [apps/mobile/app/(app)/_layout.tsx](file:///home/asma/Work/SportUp/apps/mobile/app/(app)/_layout.tsx) so deep links to disabled features redirect cleanly to Home.

### How to toggle features from the Admin Panel
- **Mobile:** Sign in as `SUPER_ADMIN` → **Profile → Settings → Administration → Admin Panel → Feature Flags**.
- **Web:** Sign in as `SUPER_ADMIN` in `apps/web` → **Features** tab.
- Supports per-feature toggles, rollout percentage (`0–100%`), allow/deny user IDs, hard/soft dependency warnings, confirmation dialogs, and immutable `AuditLog` history.
- **Launch Presets:**
  - **MINIMAL:** Core & safety essentials only (`storeReview` OFF).
  - **STANDARD:** Core + community + everyday retention (`storeReview` ON).
  - **FULL:** All 26 features enabled.

### How to add a new feature flag (3 steps)
1. Add the key, definition, and preset entries in [packages/shared/src/config/features.ts](file:///home/asma/Work/SportUp/packages/shared/src/config/features.ts).
2. Gate the API route with `requireFeature('<key>')` and the mobile UI with `<FeatureGate feature="<key>">` / `useFeature('<key>')`.
3. Run `npm run docs:features` (and add tests) to regenerate the Feature Matrix below.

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
| `leaderboardAdvancedFilters` | Leaderboard Advanced Filters | `COMMUNITY` | OFF | `leaderboard` | — | No | OFF / OFF / ON | `(tabs)/leaderboard (City & Near Me controls)`, `GET /api/v1/leaderboard?scope=city&nearMe=true` |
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

## 🗂️ Project Structure

```text
SportUp/
├── .github/workflows/
│   ├── ci.yml                          # PostgreSQL 15 migrations, typecheck, web build, docs check & test suites
│   └── keep-alive.yml                  # Scheduled health ping (when secrets.API_HEALTH_URL is set)
├── apps/
│   ├── mobile/                         # React Native / Expo SDK 58 app (v1.1.0)
│   │   ├── app/
│   │   │   ├── _layout.tsx             # Root Stack + AppErrorBoundary & fatal JS startup handler
│   │   │   ├── (auth)/                 # welcome, login, register, forgot-password, verify-reset-code, reset-password
│   │   │   └── (app)/                  # (tabs), admin, chat, club, event, invite, partners, points, post, premium, profile, routes, run, settings, track
│   │   ├── plugins/
│   │   │   └── withDisableMinify.js    # Disables Android release R8 minification in SDK 58 prebuild
│   │   └── src/                        # components/common, hooks, services, stores, i18n (en/fr/ar), theme, utils
│   ├── api/                            # Fastify 4 REST + WebSocket server
│   │   ├── prisma/
│   │   │   ├── migrations/             # 20 versioned PostgreSQL SQL migrations
│   │   │   ├── schema.prisma           # PostgreSQL models
│   │   │   └── seed.ts                 # Idempotent sports, communities, demo clubs & challenges seed
│   │   └── src/
│   │       ├── lib/                    # mailer, googleAuth, entitlements, push, zipImport, requireAdmin, adminBootstrap
│   │       ├── modules/                # auth, admin, analytics, billing, challenges, chat, clubs, config, events, growth, kudos, motivation, notifications, partners, points, posts, privacy, rank, reports, routes, runs, segments, sports, users
│   │       ├── prisma/autoMigrate.ts   # In-process versioned SQL migrations + admin & sports bootstrap
│   │       └── scripts/                # makeAdmin.ts, recalculatePoints.ts, recalculatePersonalRecords.ts
│   └── web/                            # React 19 + Vite web companion + SUPER_ADMIN console
└── packages/
    └── shared/                         # Shared Zod schemas, FEATURE_REGISTRY, scoring engine, math, parsers
```

---

## 🚀 Getting Started

### Prerequisites
- **Node.js** >= 20, **npm** >= 9
- **PostgreSQL** running locally (or Render / Neon connection string)

### 1. Clone & Install
```bash
git clone https://github.com/AyariiAsma/SportUp.git
cd SportUp
npm install
```

### 2. Environment Variables
Create `apps/api/.env` (see [apps/api/.env.example](file:///home/asma/Work/SportUp/apps/api/.env.example)):
```env
DATABASE_URL="postgresql://USER:PASSWORD@localhost:5432/sportup"
JWT_SECRET="your-super-secret-jwt-key"
JWT_REFRESH_SECRET="your-super-secret-refresh-key"

# Comma-separated emails promoted to SUPER_ADMIN on startup / signup
ADMIN_EMAILS="admin@yourdomain.com"

# Google OAuth client IDs accepted for server-side ID token verification
GOOGLE_CLIENT_IDS="web-client-id.apps.googleusercontent.com,android-client-id.apps.googleusercontent.com"
GOOGLE_WEB_CLIENT_ID="web-client-id.apps.googleusercontent.com"

# Email for Forgot Password: Resend ('re_...'), Brevo ('xkeysib-...'), or SMTP below
MAIL_PROVIDER_KEY=""
MAIL_FROM="SportUp <no-reply@yourdomain.com>"
SMTP_HOST="smtp.gmail.com"
SMTP_PORT=587
SMTP_USER=""
SMTP_PASS=""

# Optional: SENTRY_DSN, CLUB_CREATION_POLICY, REVENUECAT_SECRET_API_KEY, REVENUECAT_WEBHOOK_SECRET
```

- **Web (`apps/web`):** optional `VITE_API_URL="http://localhost:3000/api/v1"` (editable in the Web Admin sign-in form).
- **Mobile (`apps/mobile/eas.json` / `.env`):** `EXPO_PUBLIC_API_URL` (`https://sportup-api.onrender.com/api/v1` for `preview`/`production`) and `EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID` for native Google Sign-In in EAS builds.

### 3. Migrate, Seed & Create First Super Admin
```bash
cd apps/api
npx prisma migrate deploy
npx prisma db seed

# Promote an existing registered user to SUPER_ADMIN (never use a public endpoint)
npm run make-admin -- you@yourdomain.com
```

### 4. Run Locally
```bash
npm run api      # Fastify API on http://localhost:3000
npm run web      # React + Vite Web Companion & Admin Portal
npm run mobile   # Expo dev server (Expo Go)
npm run db:studio # Local Prisma Studio on http://localhost:5555
```

---

## 🧪 Tests, Builds & Maintenance Scripts

```bash
# Typecheck all workspaces (packages/shared, apps/api, apps/mobile)
npm run typecheck

# Build shared + API and web
npm run build
npm run web:build

# Run all automated unit & API integration suites
npm test

# Verify or regenerate the Feature Matrix in README.md
npm run docs:features -- --check
npm run docs:features

# Backfill scripts (run --dry-run first)
cd apps/api && npx tsx src/scripts/recalculatePoints.ts --dry-run
cd apps/api && npx tsx src/scripts/recalculatePersonalRecords.ts --dry-run

# Build Android APK / production release via EAS
npm run build:android
npm run build:android:prod
```

---

## ⚠️ Production Deployment Notes (Render + CI)

- **Render API (`sportup-api`):** `server.ts` binds the port immediately and answers `200` on `GET /api/v1/health` while `autoMigrate.ts` applies versioned SQL migrations in-process and bootstraps `ADMIN_EMAILS` and canonical sports.
- **Render Email Setup:** On the Render free tier, use `MAIL_PROVIDER_KEY` (Resend/Brevo HTTPS API) or configured `SMTP_*`, set a verified `MAIL_FROM`, and check status via `GET /api/v1/admin/diagnostics/mail`.
- **Android EAS Release Stability:** [withDisableMinify.js](file:///home/asma/Work/SportUp/apps/mobile/plugins/withDisableMinify.js) sets `android.enableMinifyInReleaseBuilds=false` during SDK 58 prebuild so R8 does not strip native modules.
- **GitHub Actions CI (`.github/workflows/ci.yml`):** Runs `prisma migrate deploy`, `npm run typecheck`, `npm run web:build`, `npm run docs:features -- --check`, and `npm test` against PostgreSQL 15.

---

## 📄 License

This project is for educational and personal use. All rights reserved by the SportUp team.

<div align="center">

Built with ❤️ by **Asma** — powered by TypeScript from top to bottom.

</div>

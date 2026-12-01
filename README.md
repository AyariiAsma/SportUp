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
- **Social Feed, Clubs, Segments & Analytics:** Activity cards, `@mentions`, photo uploads, segment matching, personal records, training goals, and privacy zones.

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
│   │   │   ├── (auth)/                 # login, register
│   │   │   └── (app)/
│   │   │       ├── (tabs)/             # home, explore, events, feed, leaderboard, profile
│   │   │       ├── chat/               # inbox, new-direct, new-group, room [id]
│   │   │       ├── points/             # my points overview & dynamic rules screen
│   │   │       ├── run/                # live GPS tracker, history, detail [id] + breakdown
│   │   │       ├── track/              # multi-sport tracker (GPS / Timer / Match Score)
│   │   │       ├── event/              # create, edit, detail, check-in
│   │   │       ├── partners/           # partner finder & requests
│   │   │       ├── club/               # clubs & club walls
│   │   │       ├── post/               # post composer & detail
│   │   │       ├── profile/            # edit profile, goals, personal records
│   │   │       └── user/               # public athlete profile + Message CTA
│   │   └── src/
│   │       ├── components/common/      # AppTextInput, FormScreen, StickyActionBar, PointsBreakdownCard...
│   │       ├── hooks/                  # useLiveRunTracking...
│   │       ├── services/               # api, auth, activity, points, chat, event, partner...
│   │       └── stores/                 # Zustand stores
│   │
│   ├── api/                            # Fastify 4 REST + WebSocket server
│   │   ├── prisma/schema.prisma        # PostgreSQL models + PointsTransaction ledger
│   │   └── src/
│   │       ├── modules/                # auth, users, events, runs, points, chat, partners, clubs, feed...
│   │       ├── prisma/autoMigrate.ts   # Startup schema & seed sync
│   │       └── scripts/
│   │           └── recalculatePoints.ts # Idempotent --dry-run / --apply points migration
│   │
│   └── web/                            # React 19 + Vite web companion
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
Create `apps/api/.env`:
```env
DATABASE_URL="postgresql://USER:PASSWORD@localhost:5432/sportup"
JWT_SECRET="your-super-secret-jwt-key"
```

### 3. Sync Schema & Seed Sports
```bash
cd apps/api
npx prisma db push
npx prisma db seed
```

### 4. Run Locally
```bash
# From the monorepo root
npm run api      # Starts Fastify API on http://localhost:3000
npm run mobile   # Starts Expo dev server
```

---

## 🧪 Tests, Typecheck & Points Recalculation

```bash
# Typecheck all 3 workspaces (packages/shared, apps/api, apps/mobile)
npm run typecheck

# Run shared scoring engine unit tests
cd packages/shared && npm run build && node --test dist/config/scoring.test.js

# Run API points ledger & leaderboard integration tests
cd apps/api && npx tsx --test src/modules/points/points.routes.test.ts

# Run API direct & group messaging integration tests
cd apps/api && npx tsx --test src/modules/chat/chat.routes.test.ts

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
- **Auto-Migration:** `autoMigrate.ts` runs `prisma db push --accept-data-loss --skip-generate`, verifies critical columns/tables via SQL, and seeds canonical sports on startup.

---

## 📄 License

This project is for educational and personal use. All rights reserved by the SportUp team.

<div align="center">

Built with ❤️ by **Asma** — powered by TypeScript from top to bottom.

</div>

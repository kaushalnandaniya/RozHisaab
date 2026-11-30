# RozHisaab 🎙️🇮🇳

[![CI — Typecheck, Build & Verification](https://github.com/kaushalnandaniya/RozHisaab/actions/workflows/ci.yml/badge.svg)](https://github.com/kaushalnandaniya/RozHisaab/actions/workflows/ci.yml)

> **Voice-First Daily Doorstep Ledger for Indian Households & Local Delivery Vendors**

RozHisaab eliminates month-end billing disputes for everyday Indian doorstep services — milk, 20L water cans (with empty-jar deposit tracking), *presswala* (ironing), domestic help leaves/advances, tiffin, and newspaper — using a **3-second vernacular voice workflow** across **Hindi, Hinglish, Gujarati, Marathi, and English**.

---

## ✨ Key Capabilities

### 1. 🏠 Household Mode (`/household/*`) — *Ghar Ka Hisaab*
- **3-Second Compound Voice Logging:** Speak one natural sentence as the door closes:
  > *"Aaj doodh dedh litre liya, 2 water can aaye aur 1 khali jar wapas diya, aur didi chhutti pe hain."*
- **Atomic Multi-Item Persistence & Batch Undo:** Compound sentences persist atomically inside a single database transaction with a shared `batchId` — saying *"Arrey galat ho gaya, cancel karo"* or tapping **Undo** reverses the entire spoken batch and restores exact water jar balances.
- **Database-Persisted Family Sync & Join by Sync Code:** Manage family members (`FamilyMember`), share your `Household` sync code (e.g. `SHARMA-402`), or join an existing family ledger from `/household/settings`.
- **2-Sided Linked Vendor Confirmation Inbox:** When a local vendor links your flat to your Household Sync Code, their logged deliveries appear in your inbox for **1-tap Confirm & Auto-Log** (idempotently creating a matching `DoorstepEntry`) or **Flag Dispute** with a note.
- **Month-Scoped Ledger, Scannable UPI QR & Printable Receipts (`/household/ledger`, `/household/settle`):** IST month-scoped tally deducting cash advances and recorded `HouseholdPayment`s, with 1-tap WhatsApp summary cards, scannable GPay/PhonePe/Paytm UPI QR codes, downloadable QR PNGs, and printable visual receipts.

### 2. 🛵 Local Vendor Mode (`/vendor/*`) — *Vyapari Console*
- **Voice Route Run:** Log an entire apartment floor in one breath:
  > *"Flat 402 dedh litre, Flat 501 do litre, Flat 104 chhutti"* or *"गुप्ता जी को 2 L दूध extra दिया आज"*
- **1-Tap Bulk "Mark Route Delivered":** Mark all unlogged regular flats delivered in a single atomic transaction (sharing one `batchId` for instant 1-tap/voice undo), automatically skipping flats already logged or on leave for the day.
- **Deterministic Indic Customer Matching:** Exact normalized flat matching (`Flat 40` never matches `Flat 402`) plus Devanagari/Gujarati ↔ Latin phonetic matching (`गुप्ता जी` → `Gupta Ji`, `પટેલ ભાઈ` → `Patel Ji`) with zero ghost-customer fabrication on typos.
- **2-Sided Delivery Verification Badges:** Optionally link any route flat to a resident's Household Sync Code (`🔗 SHARMA-402`) to see live `⏳ Awaiting Confirm`, `✅ Confirmed`, or `⚠️ Disputed` badges on delivery cards.
- **Multi-Route Support (`/vendor/settings`):** Manage multiple societies or towers (`DeliveryRoute`), each with an isolated flat directory and DB-enforced unique flat numbers (`@@unique([routeId, normalizedFlat])`).
- **Event-Sourced Vasooli, UPI QR & Payment History (`/vendor/invoices`):** Customer balances are derived deterministically as `SUM(CustomerDelivery.amount) - SUM(CustomerPayment.amount)` with `rateApplied` snapshotted on every delivery — supporting full & partial UPI/Cash/Bank payments, scannable QR invoices, printable receipts, and payment reversals.
- **Interactive Monthly Delivery Calendar & RWA Export (`/vendor/customers`):** Month-navigable 30-day delivery slip per flat, society RWA CSV export, printable statements, and 1-tap WhatsApp invoices.

### 3. 🔐 Multi-User Isolation, Mobile Fallback & Offline PWA
- **Zero-Dependency Multi-User Auth (`/login`):** Salted `scrypt` password hashing + HMAC-SHA256 signed HTTP-only session cookies isolate every user's `Household` and `VendorBusiness` workspaces, while keeping a **zero-config Demo Workspace** ready immediately with no login required.
- **Cross-Browser Voice & Typed Input:** Primary Web Speech API on Chrome/Edge, automatic `MediaRecorder` → `/api/transcribe` (Groq Whisper) fallback on iOS Safari & Firefox, plus an inline **Type Command** bar that works on 100% of browsers.
- **Installable Offline PWA + Sync Queue:** Includes `192×192` & `512×512` maskable icons, app shortcuts (`/household`, `/vendor`), a caching service worker (`public/sw.js`), and an **IndexedDB offline voice queue** (`src/lib/offline-queue.ts`) that queues voice logs in basements/elevators and auto-flushes when signal returns.

---

## ⚡ Zero-Config Guarantee

- **Works 100% offline / without API keys:**
  - Speech-to-text via the browser's built-in **Web Speech API** (`hi-IN`, `gu-IN`, `mr-IN`, `en-IN`) + inline typed commands.
  - Deterministic offline vernacular NLP engine (`src/lib/nlp/`) supporting Indian colloquial fractions (`dedh`, `dhaai`, `paune do`, `sawa`, `aadha`, `દોઢ`, `અઢી`, `दीड`, `अडीच`) and Devanagari/Gujarati numerals at **sub-1ms p95 latency**.
  - Embedded **SQLite + Prisma** database (`prisma/dev.db`) for instant local dev, plus a ready-to-use **PostgreSQL** schema (`prisma/schema.postgresql.prisma`) for cloud deployment.
- **Optional Cloud AI Enhancements:**
  - `GEMINI_API_KEY` — unlocks persona-scoped Gemini Flash parsing with strict intent validation and offline fallback.
  - `GROQ_API_KEY` — unlocks server-side Groq Whisper transcription (`/api/transcribe`) for iOS Safari / Firefox audio recording fallback.

---

## 🏗️ Bounded-Context Architecture

```mermaid
flowchart LR
  subgraph UI["Next.js App Router (Isolated Route Groups)"]
    AUTH["/login (Sign In / Register / Demo)"]
    HH["/household\n/household/ledger\n/household/settle\n/household/settings"]
    VN["/vendor\n/vendor/customers\n/vendor/invoices\n/vendor/settings"]
  end

  subgraph API["Auth & Persona-Scoped REST APIs"]
    AAPI["/api/auth/* · /api/session"]
    HAPI["/api/household/*\nvoice · entries · vendors · settle · confirmations · profile"]
    VAPI["/api/vendor/*\nvoice · customers · bulk-deliver · payments · profile"]
  end

  subgraph Core["Domain Core"]
    HNLP["nlp/household-parser.ts"]
    VNLP["nlp/vendor-parser.ts"]
    CALC["ledger/calculator.ts\n(Event-Sourced Math)"]
    OFF["offline-queue.ts (IndexedDB)"]
  end

  subgraph DB["SQLite / PostgreSQL + Prisma"]
    ADB["Account · WorkspaceSession"]
    HDB["Household · FamilyMember\nHouseholdVendor · DoorstepEntry\nHouseholdPayment"]
    VDB["VendorBusiness · DeliveryRoute\nRouteCustomer · CustomerDelivery\nCustomerPayment"]
  end

  AUTH --> AAPI --> ADB
  HH --> OFF --> HAPI --> HNLP
  VN --> OFF --> VAPI --> VNLP
  HAPI --> CALC --> HDB
  VAPI --> CALC --> VDB
  VDB -. "Opt-in linkedHouseholdCode" .-> HAPI
```

---

## 🚀 Quick Start

### Option 1: Docker Compose — One-Command Launch (No `.env` or API Keys Needed)

```bash
git clone https://github.com/kaushalnandaniya/RozHisaab.git
cd RozHisaab
docker compose up --build
```

Open **[http://localhost:3000](http://localhost:3000)** in Chrome or Edge. The container automatically initializes SQLite in `/app/data/dev.db`, seeds realistic demo Household & Vendor data, and serves the app on port `3000` with zero secret keys or `.env` file required.

### Option 2: Local Development (Works Without `.env`)

```bash
git clone https://github.com/kaushalnandaniya/RozHisaab.git
cd RozHisaab

# 1. Install dependencies (no .env file required — SQLite defaults automatically)
npm install

# 2. Initialize & seed SQLite database
npm run db:push
npm run db:seed

# 3. Start development server
npm run dev
```

*(Optional: copy `.env.example` to `.env` only if you want to configure optional `GEMINI_API_KEY`, `GROQ_API_KEY`, or custom `DATABASE_URL` / `AUTH_SECRET`.)*

Open **[http://localhost:3000](http://localhost:3000)** (opens the Demo Workspace directly, or visit `/login` to create an isolated private account).

### Option 3: One-Click Cloud Deploy on Render (Docker Blueprint)

[![Deploy to Render](https://render.com/images/deploy-to-render-button.svg)](https://render.com/deploy?repo=https://github.com/kaushalnandaniya/RozHisaab)

Clicking **Deploy to Render** reads [`render.yaml`](render.yaml), builds the production `Dockerfile` on Render's Free tier (Singapore region), auto-generates `AUTH_SECRET`, seeds the demo workspaces on boot, and exposes a live HTTPS URL (required for browser Web Speech API microphone access).

### Option 4: Cloud Deployment with PostgreSQL (Vercel / Railway / Neon / Supabase)

A production PostgreSQL schema is included at `prisma/schema.postgresql.prisma`:

```bash
# 1. Point DATABASE_URL to your managed PostgreSQL instance and set AUTH_SECRET
export DATABASE_URL="postgresql://user:pass@host:5432/rozhisaab?sslmode=require"
export AUTH_SECRET="$(openssl rand -hex 32)"

# 2. Push schema & generate Prisma client against PostgreSQL
npx prisma generate --schema=prisma/schema.postgresql.prisma
npx prisma db push --schema=prisma/schema.postgresql.prisma

# 3. Build & start
npm run build
npm run start
```

### Environment Variables (`.env`)

| Variable | Required | Description |
|---|---|---|
| `DATABASE_URL` | Optional | Defaults to local SQLite (`file:./prisma/dev.db`); set to PostgreSQL URL for managed cloud DB |
| `AUTH_SECRET` | Recommended in Prod | Secret key for signing `rozhisaab_session` HMAC-SHA256 cookies |
| `GEMINI_API_KEY` | Optional | Enables Gemini Flash LLM parsing with offline rule-based fallback |
| `GROQ_API_KEY` | Optional | Enables Groq Whisper server-side STT at `/api/transcribe` (iOS Safari / Firefox fallback) |

---

## 🧪 Verification & Benchmarks

```bash
# Type-check & production build
npx tsc --noEmit
npm run build

# Feature & WhatsApp billing audit suite
npm run test:audit

# 125-utterance Indic NLP accuracy & latency benchmark
npm run test:benchmark

# End-to-end bounded-context isolation, multi-user auth, 2-sided confirmation & bulk-deliver suite
# (Set TEST_BASE_URL=http://localhost:3000 while server is running for live HTTP + cookie tests)
npm run test:isolation
```

- **Intent Accuracy:** 100.0% (125/125) across Hindi/Hinglish, Gujarati, Marathi, and English.
- **Offline Parse Latency (p95):** < 1 ms local deterministic execution.
- **Automated CI:** Every push and PR to `main` runs typecheck, production build, feature audits, 125-utterance NLP benchmarks, and live HTTP E2E isolation tests via GitHub Actions.

---

## 🛠️ Tech Stack

| Layer | Technology |
|---|---|
| **Framework** | Next.js 16 (App Router, Turbopack), React 19, TypeScript 5 |
| **Styling & PWA** | Tailwind CSS 4, Lucide Icons, Web App Manifest, Service Worker, IndexedDB |
| **Auth & Security** | Node `crypto.scrypt` + HMAC-SHA256 Signed HTTP-only Cookies |
| **Database & ORM** | SQLite (Local) / PostgreSQL (Cloud) + Prisma 6 |
| **Speech & Audio** | Web Speech API (`hi-IN`/`gu-IN`/`mr-IN`/`en-IN`), `MediaRecorder` → Groq Whisper fallback, Web Audio API chimes, `SpeechSynthesis` TTS |
| **NLP Engine** | Split Offline Rule-Based Indic Parsers + Optional Gemini 2.0 Flash |
| **Payments & Sharing** | WhatsApp `wa.me` deep links, `upi://pay` protocol, Scannable UPI QR (`qrcode`), Printable Receipts |

---

## 📐 Project Structure

```text
RozHisaab/
├── .github/workflows/ci.yml            # GitHub Actions CI (typecheck, build, audit, benchmark, live E2E)
├── Dockerfile & docker-compose.yml     # Production container setup
├── public/
│   ├── manifest.json                   # Installable PWA manifest + shortcuts
│   ├── sw.js                           # Offline-resilient service worker
│   └── icon-192.png & icon-512.png     # Maskable PWA icons
├── prisma/
│   ├── schema.prisma                   # Bounded-context SQLite schema (Account + Household + Vendor)
│   ├── schema.postgresql.prisma        # Cloud-ready PostgreSQL schema mirror
│   └── seed.ts                         # Zero-config demo household, vendors, route & linked flat
├── scripts/
│   ├── test-isolation.ts               # Bounded-context, multi-user auth, confirmation & bulk E2E suite
│   ├── test-all-features.ts            # Feature & WhatsApp settlement audit suite
│   └── benchmark-suite.ts              # 125-utterance Indic vernacular NLP benchmark
└── src/
    ├── app/
    │   ├── login/                      # Multi-user Sign In, Registration & Demo shortcut
    │   ├── (household)/household/      # Isolated Ghar workspace (/, /ledger, /settle, /settings)
    │   ├── (vendor)/vendor/            # Isolated Vyapari workspace (/, /customers, /invoices, /settings)
    │   ├── api/
    │   │   ├── auth/                   # register, login, logout, me
    │   │   ├── household/              # voice, entries, vendors, settle, confirmations, profile
    │   │   ├── vendor/                 # voice, customers, bulk-deliver, payments, profile
    │   │   ├── transcribe/             # Optional Groq Whisper audio fallback
    │   │   └── session/                # Hardened workspace session pointer
    │   └── page.tsx                    # Dynamic workspace redirect (/ -> /household or /vendor)
    ├── components/
    │   ├── household/                  # HouseholdContext & HouseholdNavbar
    │   ├── vendor/                     # VendorContext & VendorNavbar
    │   └── *.tsx                       # MicButton, UpiQrCard, PwaRegistrar, Dashboards, CalendarModal
    └── lib/
        ├── auth.ts                     # scrypt password hashing + signed HTTP-only session cookies
        ├── offline-queue.ts            # IndexedDB + localStorage offline voice queue
        ├── nlp/                        # shared.ts, household-parser.ts, vendor-parser.ts
        ├── ledger/calculator.ts        # Pure event-sourced balance & settlement math
        ├── db/context.ts               # Multi-user & bounded-context DB resolution helpers
        ├── customer-match.ts           # Deterministic exact-flat & Indic phonetic matcher
        ├── dates.ts                    # Timezone-safe Asia/Kolkata (IST) calendar helpers
        └── persona.ts                  # Persona intent guards & trade metadata
```

---

## 📄 License

MIT License. Built for Bharat by Kaushal Nandaniya.

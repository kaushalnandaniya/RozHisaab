# RozHisaab 🎙️🇮🇳

> **Voice-First Daily Doorstep Ledger for Indian Households & Local Delivery Vendors**

RozHisaab eliminates month-end billing disputes for everyday Indian doorstep services — milk, 20L water cans (with empty-jar deposit tracking), *presswala* (ironing), domestic help leaves/advances, tiffin, and newspaper — using a **3-second vernacular voice workflow** across **Hindi, Hinglish, Gujarati, Marathi, and English**.

---

## ✨ Two Strictly Isolated Workspaces

RozHisaab is architected as two independent bounded contexts — physically separated across Next.js route groups, API endpoints, NLP parsers, and Prisma database models — so household expenses and vendor route receivables never mix.

### 1. 🏠 Household Mode (`/household/*`) — *Ghar Ka Hisaab*
- **3-Second Compound Voice Logging:** Speak one natural sentence as the door closes:
  > *"Aaj doodh dedh litre liya, 2 water can aaye aur 1 khali jar wapas diya, aur didi chhutti pe hain."*
- **Atomic Multi-Item Persistence & Batch Undo:** Compound sentences persist atomically inside a single database transaction with a shared `batchId` — saying *"Arrey galat ho gaya, cancel karo"* or tapping **Undo** reverses the entire spoken batch and restores exact water jar balances.
- **Database-Persisted Family Sync:** Manage family members (`FamilyMember`) and share a `Household` sync code (e.g. `SHARMA-402`) so every doorstep log records who accepted the delivery (`Kaushal`, `Mummy`, `Papa`, etc.).
- **Month-Scoped Ledger & Settlement (`/household/ledger`, `/household/settle`):** IST month-scoped tally deducting cash advances and recorded `HouseholdPayment`s, with 1-tap WhatsApp summary cards and clamped `upi://` payment links.

### 2. 🛵 Local Vendor Mode (`/vendor/*`) — *Vyapari Console*
- **Voice Route Run:** Log an entire apartment floor in one breath:
  > *"Flat 402 dedh litre, Flat 501 do litre, Flat 104 chhutti"* or *"गुप्ता जी को 2 L दूध extra दिया आज"*
- **Deterministic Indic Customer Matching:** Exact normalized flat matching (`Flat 40` never matches `Flat 402`) plus Devanagari/Gujarati ↔ Latin phonetic matching (`गुप्ता जी` → `Gupta Ji`, `પટેલ ભાઈ` → `Patel Ji`) with zero ghost-customer fabrication on typos.
- **Multi-Route Support (`/vendor/settings`):** Manage multiple societies or towers (`DeliveryRoute`), each with an isolated flat directory and DB-enforced unique flat numbers (`@@unique([routeId, normalizedFlat])`).
- **Event-Sourced Vasooli & Payment History (`/vendor/invoices`):** Customer balances are derived deterministically as `SUM(CustomerDelivery.amount) - SUM(CustomerPayment.amount)` with `rateApplied` snapshotted on every delivery — supporting full & partial UPI/Cash/Bank payments, payment reversals, and zero balance drift.
- **Interactive Monthly Delivery Calendar & RWA Export (`/vendor/customers`):** Month-navigable 30-day delivery slip per flat, society RWA CSV export, printable statements, and 1-tap WhatsApp invoices.

---

## ⚡ Zero-Config Guarantee

- **Works 100% offline / without API keys:**
  - Speech-to-text via the browser's built-in **Web Speech API** (`hi-IN`, `gu-IN`, `mr-IN`, `en-IN`).
  - Deterministic offline vernacular NLP engine (`src/lib/nlp/`) supporting Indian colloquial fractions (`dedh`, `dhaai`, `paune do`, `sawa`, `aadha`, `દોઢ`, `અઢી`, `दीड`, `अडीच`) and Devanagari/Gujarati numerals at **sub-1ms p95 latency**.
  - Embedded **SQLite + Prisma** database (`prisma/dev.db`).
- **Optional Cloud AI Enhancements:**
  - `GEMINI_API_KEY` — unlocks persona-scoped Gemini Flash parsing with strict intent validation and offline fallback.
  - `GROQ_API_KEY` — unlocks server-side Groq Whisper transcription (`/api/transcribe`).

---

## 🏗️ Bounded-Context Architecture

```mermaid
flowchart LR
  subgraph UI["Next.js App Router (Isolated Route Groups)"]
    HH["/household\n/household/ledger\n/household/settle\n/household/settings"]
    VN["/vendor\n/vendor/customers\n/vendor/invoices\n/vendor/settings"]
  end

  subgraph API["Persona-Scoped REST APIs"]
    HAPI["/api/household/*\nvoice · entries · vendors · settle · profile"]
    VAPI["/api/vendor/*\nvoice · customers · payments · profile"]
  end

  subgraph Core["Domain Core"]
    HNLP["nlp/household-parser.ts"]
    VNLP["nlp/vendor-parser.ts"]
    CALC["ledger/calculator.ts\n(Event-Sourced Math)"]
  end

  subgraph DB["SQLite + Prisma"]
    HDB["Household · FamilyMember\nHouseholdVendor · DoorstepEntry\nHouseholdPayment"]
    VDB["VendorBusiness · DeliveryRoute\nRouteCustomer · CustomerDelivery\nCustomerPayment"]
  end

  HH --> HAPI --> HNLP
  VN --> VAPI --> VNLP
  HAPI --> CALC --> HDB
  VAPI --> CALC --> VDB
```

---

## 🚀 Quick Start

### Option 1: Docker Compose (Recommended)

```bash
git clone https://github.com/kaushalnandaniya/RozHisaab.git
cd RozHisaab
docker-compose up --build
```

Open **[http://localhost:3000](http://localhost:3000)** in Chrome or Edge.

### Option 2: Local Development

```bash
git clone https://github.com/kaushalnandaniya/RozHisaab.git
cd RozHisaab

# 1. Configure environment
cp .env.example .env

# 2. Install dependencies
npm install

# 3. Initialize & seed SQLite database
npx prisma db push
npx tsx prisma/seed.ts

# 4. Start development server
npm run dev
```

Open **[http://localhost:3000](http://localhost:3000)** in Google Chrome or Microsoft Edge for Web Speech API support.

### Environment Variables (`.env`)

| Variable | Required | Description |
|---|---|---|
| `DATABASE_URL` | Yes | SQLite path (default `file:./dev.db`) |
| `GEMINI_API_KEY` | Optional | Enables Gemini Flash LLM parsing with offline rule-based fallback |
| `GROQ_API_KEY` | Optional | Enables Groq Whisper server-side STT at `/api/transcribe` |

---

## 🧪 Verification & Benchmarks

```bash
# Type-check & production build
npx tsc --noEmit
npm run build

# End-to-end bounded-context isolation & event-sourced API suite
# (Set TEST_BASE_URL=http://localhost:3000 while server is running for live API + route tests)
npx tsx scripts/test-isolation.ts

# Feature & WhatsApp billing audit suite
npx tsx scripts/test-all-features.ts

# 125-utterance Indic NLP accuracy & latency benchmark
npx tsx scripts/benchmark-suite.ts
```

- **Intent Accuracy:** 100.0% (125/125) across Hindi/Hinglish, Gujarati, Marathi, and English.
- **Offline Parse Latency (p95):** < 1 ms local deterministic execution.

---

## 🛠️ Tech Stack

| Layer | Technology |
|---|---|
| **Framework** | Next.js 16 (App Router, Turbopack), React 19, TypeScript 5 |
| **Styling** | Tailwind CSS 4, Lucide Icons |
| **Database & ORM** | SQLite + Prisma 6 (Bounded-Context Schema, Event-Sourced Balances) |
| **Speech & Audio** | Web Speech API (`hi-IN`/`gu-IN`/`mr-IN`/`en-IN`), Web Audio API chimes, `SpeechSynthesis` TTS |
| **NLP Engine** | Split Offline Rule-Based Indic Parsers + Optional Gemini 2.0 Flash |
| **Payments & Sharing** | WhatsApp `wa.me` deep links + UPI `upi://pay` protocol |

---

## 📐 Project Structure

```text
RozHisaab/
├── Dockerfile & docker-compose.yml     # Production container setup
├── prisma/
│   ├── schema.prisma                   # Bounded-context Household & Vendor models
│   └── seed.ts                         # Zero-config demo household, vendors, route & flats
├── scripts/
│   ├── test-isolation.ts               # 3-phase bounded-context & live API E2E suite
│   ├── test-all-features.ts            # Feature & WhatsApp settlement audit suite
│   └── benchmark-suite.ts              # 125-utterance Indic vernacular NLP benchmark
└── src/
    ├── app/
    │   ├── (household)/household/      # Isolated Ghar workspace (/, /ledger, /settle, /settings)
    │   ├── (vendor)/vendor/            # Isolated Vyapari workspace (/, /customers, /invoices, /settings)
    │   ├── api/
    │   │   ├── household/              # voice, entries, vendors, settle, profile
    │   │   ├── vendor/                 # voice, customers, payments, profile
    │   │   └── session/                # active workspace session pointer
    │   └── page.tsx                    # Dynamic workspace redirect (/ -> /household or /vendor)
    ├── components/
    │   ├── household/                  # HouseholdContext & HouseholdNavbar
    │   ├── vendor/                     # VendorContext & VendorNavbar
    │   └── *.tsx                       # MicButton, AudioWaveform, Dashboards, CalendarModal
    └── lib/
        ├── nlp/                        # shared.ts, household-parser.ts, vendor-parser.ts
        ├── ledger/calculator.ts        # Pure event-sourced balance & settlement math
        ├── db/context.ts               # Bounded-context DB bootstrap helpers
        ├── customer-match.ts           # Deterministic exact-flat & Indic phonetic matcher
        ├── dates.ts                    # Timezone-safe Asia/Kolkata (IST) calendar helpers
        └── persona.ts                  # Persona intent guards & trade metadata
```

---

## 📄 License

MIT License. Built for Bharat by Kaushal Nandaniya.

# HealthCatch AI

Personal health tracking, multimodal Gemini clinical guidance, per-mode persistent AI sessions, lab trends, vaccinations, wearables, family profiles, scannable QR health passport, expiring PIN-protected vault sharing, live browser telehealth, PWA offline support, anti-disposable-email protection, and Supabase-backed account governance with 14-day deletion recovery and a multi-admin stealth console — built on React, Vite, FastAPI, Firebase, Supabase, and Vercel Services.

---

## Features & Architecture

### 1. Multimodal AI Health Assistant & Clinical Triage
- **Top-Positioned, Mobile-Responsive AI Chat ([AiAssistantPanel.jsx](frontend/src/components/AiAssistantPanel.jsx), [main.py](backend/main.py))** — placed right at the top of both the Landing Page hero and Dashboard Overview (and first in navigation), powered by Gemini (`gemini-3.5-flash-lite` primary with model fallback chain and built-in offline clinical guidance).
- **Per-Personality Persistent Sessions** — switch seamlessly between **General**, **Symptoms**, **Counselor**, and **Nutrition** personas; each mode maintains its own isolated, persistent conversation history (`localStorage` scoped per UID and mode) and supports file/image/PDF attachments up to 4 MB.
- **Clinical Tools** — symptom urgency triage (`/api/symptom-triage`) with critical red-flag alerts and metabolic/cardio zone calculators (`/api/health-metrics`).

### 2. Personal Health Tracking & Care Hub
- **Overview & Medication Adherence ([DashboardApp.jsx](frontend/src/components/DashboardApp.jsx), [CareHubViews.jsx](frontend/src/components/CareHubViews.jsx))** — track hydration, daily steps, sleep hours, mood, allergies, and medications with per-UID persistence, a rolling 7-day SVG activity chart, timed medicine reminders, snooze/mark-taken actions, refill alerts, and dose-missed tracking.
- **Lab Report Tracking & Trends ([CareHubViews.jsx](frontend/src/components/CareHubViews.jsx), [mvp.js](frontend/src/utils/mvp.js))** — manual entry and AI-assisted OCR/report extraction (`/api/labs/extract`) for Glucose, Cholesterol, HbA1c, TSH, and CBC markers with trend visualizations, reference-range explanations, and medical disclaimers.
- **Vaccination & Preventive-Care Timeline** — immunization records, dose history, and age/gender-aware routine screening recommendations.
- **Family & Caregiver Profiles** — manage health records for dependants or elderly relatives in separate profiles with explicit consent, caregiver roles, and delegated emergency access.
- **Wearable & Device Integrations** — sync workflows, permission management, and conflict detection for **Google Fit / Health Connect**, **Apple HealthKit**, **Fitbit**, **Garmin Connect**, and **Samsung Health**.
- **Calendar & Appointment Reminders** — browser reminder notifications plus `.ics` download, Google Calendar, and Outlook Calendar export for booked specialist visits.

### 3. Medical Vault, Expiring Document Sharing & Telehealth
- **Medical Vault ([DashboardApp.jsx](frontend/src/components/DashboardApp.jsx), [Modals.jsx](frontend/src/components/Modals.jsx))** — responsive card grid with a 2×2 action bar (`Preview`, `Share`, `Download`, `Remove`), file upload, in-app preview (`DocumentPreviewModal`), and original-file download.
- **Secure External Document Sharing ([CareHubViews.jsx](frontend/src/components/CareHubViews.jsx), [main.py](backend/main.py))** — create time-limited, optional PIN-protected, revocable share links (`/api/vault/share`, `/api/vault/share/access`, `/api/vault/share/revoke`) with recipient access audit logs (`/api/vault/share/{share_id}/audit`) and a dedicated `SharedDocumentViewer`.
- **Live Browser Telehealth** — real `getUserMedia` camera/mic controls, screen sharing (`getDisplayMedia`), and editable live visit notes saved directly into Medical Vault.

### 4. Scannable QR Health Passport, PWA Offline Support & Smooth Motion
- **QR Health Passport ([qr.js](frontend/src/utils/qr.js))** — generates a real scannable QR code encoding a compact `?passport=...` URL (patient ID, name, age, DOB, blood group, allergies, and emergency contact) for instant emergency viewing without login.
- **Installable PWA & Offline Shell ([manifest.webmanifest](frontend/public/manifest.webmanifest), [sw.js](frontend/public/sw.js))** — installable web app manifest and service worker (`healthcatch-shell-v1`) for offline access to cached views and local browser notifications.
- **Lightweight Smooth Animations** — `framer-motion` transitions across views and modals tuned for low overhead.

### 5. Verification, Fake-Email Protection & Guest Demo Restrictions
- **Full Profile Gate ([App.jsx](frontend/src/App.jsx), [LandingPage.jsx](frontend/src/components/LandingPage.jsx))** — both Email/Password sign-up and Google Sign-In collect required personal profile details (Full name, Date of birth, Gender, Blood group, and Phone number) synced to Supabase (`hc_accounts`).
- **Multi-Layer Fake / Disposable Email Protection (`/api/auth/check-email`)** — blocks throwaway/burner emails and domain typos using deterministic rules, live DNS MX/A checks, and Gemini AI domain risk screening.
- **Email OTP & Verification** — stateless HMAC-signed 6-digit OTP (`/api/auth/send-otp`, `/api/auth/verify-otp`) via SMTP/Resend with automatic fallback to Firebase built-in email verification (`sendEmailVerification`); Google Sign-In verifies via Firebase Email Link (`sendSignInLinkToEmail`).
- **Guest Demo Limits** — interactive demo caps AI chat at **3 messages** (`DEMO_AI_LIMIT = 3`), gates lab uploads and all **Clinical care** booking/management actions (Specialists, Lab trends, Vaccinations, Medical Vault downloads/shares/removals, Family, Wearables), and prompts users to sign in for full access.

### 6. 14-Day Account Deletion Recovery & Multi-Admin Stealth Console
- **14-Day Deletion Recovery ([AdminConsole.jsx](frontend/src/components/AdminConsole.jsx), [schema.sql](supabase/schema.sql))** — members can delete their account with a 14-day recoverable cooldown lock screen; expired records automatically purge PII (`/api/cron/purge-deleted-accounts`).
- **Multi-Admin Stealth Console** — hidden at `ADMIN_PATH` configured exclusively in `backend/.env` (`POST /api/admin/route-match`, zero public UI links and never compiled into frontend JS), protected by `ADMIN_EMAILS` + Supabase `hc_admins` allowlist and rate-limited server `ADMIN_PASSKEY`, with in-panel management to add or remove additional admin emails (`/api/admin/admins`, `/api/admin/admins/remove`).

---

## Project Structure

```text
HealthCatch-AI/
├── backend/                     # Vercel Service: backend (FastAPI)
│   ├── main.py                  # Chat, triage, metrics, lab OCR, vault sharing, email guard, OTP, Supabase & Admin APIs
│   ├── requirements.txt
│   └── .env.example             # Complete backend secret env template
├── frontend/                    # Vercel Service: frontend (Vite + React)
│   ├── public/
│   │   ├── manifest.webmanifest # Installable PWA manifest
│   │   └── sw.js                # Service worker for offline app shell caching
│   ├── src/
│   │   ├── components/
│   │   │   ├── AdminConsole.jsx     # Lazy-loaded stealth operations ledger, multi-admin manager & inspector
│   │   │   ├── AiAssistantPanel.jsx # Top-positioned AI chat widget with per-mode sessions & demo limit
│   │   │   ├── CareHubViews.jsx     # Lab trends, vaccinations, family, wearables, adherence & shared vault viewer
│   │   │   ├── DashboardApp.jsx     # Workspace UI (19 nav sections, QR passport, Medical Vault & 14d deletion)
│   │   │   ├── LandingPage.jsx      # Landing page with top AI bot, DOB/profile gate & OTP/Google link auth
│   │   │   ├── Modals.jsx           # Telehealth video room, Vault preview/upload, booking, SOS
│   │   │   └── ui.jsx               # Design system components & 7-day SVG activity chart
│   │   ├── utils/
│   │   │   ├── api.js           # Backend API client (chat, labs, vault share, OTP, Supabase account & admin calls)
│   │   │   ├── mvp.js           # Biomarkers, screenings, wearables, calendar (.ics/Google/Outlook) & adherence helpers
│   │   │   ├── qr.js            # Scannable QR Health Passport token encoder/decoder
│   │   │   ├── storage.js       # Per-UID local persistence, demo usage limits, profile hydration & CSV helpers
│   │   │   └── toast.js
│   │   ├── App.jsx              # Verification gate, 14d recovery lock screen, shared passport/doc routes & server-checked admin route
│   │   └── firebase.js          # Runtime Firebase initialization loaded cleanly from backend /api/client-config
│   ├── .env.example             # Optional external API origin note (no secrets or Firebase keys needed in frontend)
│   └── vite.config.js           # Proxies /api to http://127.0.0.1:8000 in local dev
├── supabase/
│   └── schema.sql               # Postgres schema & strict RLS for public.hc_accounts and public.hc_admins
├── vercel.json                  # Vercel Services routing (/api/* -> backend, /* -> frontend)
└── README.md
```

---

## Complete Environment Variables Reference

Copy [backend/.env.example](backend/.env.example) to `backend/.env` for local runs, or add them in [Vercel Dashboard → Project Settings → Environment Variables](https://vercel.com/dashboard). All configuration — including secrets, Firebase Web SDK keys, and `ADMIN_PATH` — lives exclusively in `backend/.env` (no `.env` file is required in `frontend/`).

> **Security Model:** All server secrets (`GEMINI_API_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `OTP_SECRET`, `ADMIN_PASSKEY`, `SMTP_PASS`, etc.) and `ADMIN_PATH` stay strictly on the backend and are never exposed to the browser or bundled into JS assets. Firebase Web SDK keys (`FIREBASE_WEB_API_KEY`, `FIREBASE_AUTH_DOMAIN`, etc.) are stored in `backend/.env`, served to the frontend at runtime via `GET /api/client-config`, and restricted by Firebase Authorized Domains. Set all keys in Vercel with **`Visibility: Secret`** on the backend service.

### Direct Resource Links for Every Key

- **Google Gemini (`GEMINI_API_KEY`)**: [Google AI Studio — API Keys](https://aistudio.google.com/apikey) (Gemini models reference: [ai.google.dev/gemini-api/docs/models](https://ai.google.dev/gemini-api/docs/models))
- **Email OTP — Option A (Recommended on free `.vercel.app` — no custom domain needed): (`SMTP_HOST`, `SMTP_USER`, `SMTP_PASS`)**: [Google Account App Passwords](https://myaccount.google.com/apppasswords) (`smtp.gmail.com`, port `587`) or [Brevo SMTP Keys](https://app.brevo.com/settings/keys/smtp).
- **Email OTP — Option B (`RESEND_API_KEY`, `RESEND_FROM`)**: [Resend API Keys](https://resend.com/api-keys) · [Resend Verified Domains](https://resend.com/domains) *(Note: Resend's free tier requires verifying a custom domain you own — `.vercel.app` subdomains cannot be verified in Resend; if omitted or rejected, the app automatically falls back to SMTP or Firebase built-in Email Verification)*
- **Supabase (`SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`)**: [Vercel Supabase Integration](https://vercel.com/integrations/supabase) · [Supabase Project API Settings](https://supabase.com/dashboard/project/_/settings/api) · [Supabase SQL Editor](https://supabase.com/dashboard/project/_/sql/new)
- **Firebase Auth (`FIREBASE_WEB_API_KEY`, `FIREBASE_AUTH_DOMAIN`, `FIREBASE_PROJECT_ID`, etc.)**: [Firebase Console](https://console.firebase.google.com/) (Project Settings → General → Your Web App; Authentication → Sign-in method; Authentication → Settings → Authorized domains)
- **Vercel Hosting & Services Docs**: [Vercel Dashboard](https://vercel.com/dashboard) · [Vercel Services Documentation](https://vercel.com/docs/services)
- **Random Secret Generation (`OTP_SECRET`, `ADMIN_PASSKEY`, `ADMIN_SECRET`, `CRON_SECRET`)**: Generate locally so secrets never leave your machine:
  ```bash
  python3 -c "import secrets; print(secrets.token_hex(32))"
  ```

### Backend Variables (`backend/.env` / Vercel `Visibility: Secret`)

| Variable | Required | Where to Get It |
| --- | --- | --- |
| `GEMINI_API_KEY` | Recommended | [Google AI Studio API Keys](https://aistudio.google.com/apikey) |
| `GEMINI_MODEL` | Optional | Model ID override (default: `gemini-3.5-flash-lite`) — [Gemini Models](https://ai.google.dev/gemini-api/docs/models) |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `SMTP_FROM` | Recommended | [Google App Passwords](https://myaccount.google.com/apppasswords) or [Brevo SMTP](https://app.brevo.com/settings/keys/smtp) — works on free `.vercel.app` without a custom domain |
| `RESEND_API_KEY` | Optional | [Resend API Keys](https://resend.com/api-keys) — requires your own verified domain (free `.vercel.app` cannot be verified; falls back to SMTP or Firebase email verification) |
| `RESEND_FROM` | Optional | [Resend Domains](https://resend.com/domains) (default: `HealthCatch AI <onboarding@resend.dev>`) |
| `OTP_SECRET` | Optional | Local `secrets.token_hex(32)` — signs 10-minute stateless OTP tokens |
| `SUPABASE_URL` | Required for Admin/14d | [Supabase API Settings](https://supabase.com/dashboard/project/_/settings/api) or [Vercel Supabase Integration](https://vercel.com/integrations/supabase) |
| `SUPABASE_SERVICE_ROLE_KEY` | Required for Admin/14d | [Supabase API Settings (`service_role`)](https://supabase.com/dashboard/project/_/settings/api) |
| `FIREBASE_WEB_API_KEY` | Required for Auth | [Firebase Console → Project Settings → Your Web App](https://console.firebase.google.com/) |
| `FIREBASE_AUTH_DOMAIN` | Required for Auth | Bare domain from Firebase Web SDK config (e.g. `your-app.firebaseapp.com`, no `https://`) |
| `FIREBASE_PROJECT_ID` | Required for Auth | Same Firebase Web SDK config |
| `FIREBASE_STORAGE_BUCKET`, `FIREBASE_MESSAGING_SENDER_ID`, `FIREBASE_APP_ID`, `FIREBASE_MEASUREMENT_ID` | Recommended | Same Firebase Web SDK config (served to browser at runtime via `/api/client-config`) |
| `ADMIN_PATH` | Recommended | Server-only hidden Admin Console route path (default `/__hc-ops-vault`, never exposed in JS bundles) |
| `ADMIN_EMAILS` | Required for Admin | Comma-separated admin email addresses allowed to unlock Admin Console |
| `ADMIN_PASSKEY` | Required for Admin | Local random passphrase checked alongside `ADMIN_EMAILS` |
| `ADMIN_SECRET` | Optional | Local `secrets.token_hex(32)` — signs 30-minute `X-Admin-Session` tokens |
| `CRON_SECRET` | Optional | Local `secrets.token_hex(32)` — protects `GET /api/cron/purge-deleted-accounts` |
| `ALLOWED_ORIGINS` | Optional | Comma-separated origins for CORS when hosting frontend/backend separately |

### Frontend Variables (Optional)

No `frontend/.env` is needed. Leave `VITE_API_URL` unset on Vercel and Vite proxy so requests use same-origin `/api/*` (only set `VITE_API_URL` if hosting the FastAPI backend on a separate external domain).

---

## Cloud Setup Step-by-Step

### Step 1: Supabase Database Setup
1. In **Vercel Integrations**, connect **Supabase** to your project (or grab `SUPABASE_URL` & `SUPABASE_SERVICE_ROLE_KEY` from **Supabase Dashboard → Project Settings → API**).
2. Open **Supabase Dashboard → SQL Editor → New query**.
3. Copy everything from [supabase/schema.sql](supabase/schema.sql) and click **Run**.
4. Verify `public.hc_accounts` and `public.hc_admins` appear under **Table Editor** with RLS enabled (no public policies).

### Step 2: Firebase Authentication Setup (Fixes `auth/unauthorized-domain`)
1. In **Firebase Console → Build → Authentication → Sign-in method**:
   - Enable **Email/Password** **and** enable the **Email link (passwordless sign-in)** toggle inside Email/Password.
   - Enable **Google** provider and choose a project support email.
2. Go to **Authentication → Settings → Authorized domains**:
   - Add your exact production hostname (e.g. `healthcatch-ai.vercel.app`) and any custom domain.
   - Keep `localhost` (add `127.0.0.1` if testing via IP).
   - **Note on `auth/unauthorized-domain`:** Firebase rejects Google popups and email links on ephemeral Vercel preview hostnames (`*-git-*.vercel.app`) unless that exact preview domain is added. Always test auth on your authorized production domain.
3. Make sure none of your `FIREBASE_*` values in `backend/.env` / Vercel contain extra quotes or trailing spaces (`FIREBASE_AUTH_DOMAIN` should be a bare hostname like `my-app.firebaseapp.com`).

### Step 3: Deploy on Vercel (Multi-Service Project)
1. Push this repository to GitHub/GitLab/Bitbucket and import it into Vercel (**Root Directory** = `.`).
2. Add all Backend (`Secret`) variables listed above in **Project Settings → Environment Variables** (keeping sensitive keys & `ADMIN_PATH` backend-only).
3. Deploy and test:
   - Open `https://<your-app>.vercel.app/` (Vite frontend).
   - Open `https://<your-app>.vercel.app/api/health` and verify `"status": "healthy"`, `"api_key_configured": true`, `"otp_email_configured": true`, `"supabase_configured": true`, and `"admin_configured": true`.

---

## Local Installation & Running Guide

### Prerequisites
- **Node.js 20+** and `npm` (on Linux/macOS with Homebrew: `brew install node`)
- **Python 3.11+** with `venv`
- Optional: **Vercel CLI** (`npm i -g vercel`) to test production routing locally

### Method A: Separate Local Terminals (Recommended for Dev)

1. **Install & start Backend (Terminal 1):**
   ```bash
   cd backend
   python3 -m venv venv
   source venv/bin/activate      # Windows PowerShell: venv\Scripts\Activate.ps1
   pip install -r requirements.txt
   cp -n .env.example .env       # Edit backend/.env with your keys (optional for Guest Demo)
   uvicorn main:app --reload --port 8000
   ```

2. **Install & start Frontend (Terminal 2):**
   ```bash
   cd frontend
   npm install
   npm run dev
   ```
   *(All keys, Firebase Web config, and `ADMIN_PATH` are loaded from `backend/.env` automatically via Vite's `/api` proxy.)*

3. **Open the App:**
   - Public app & Guest Demo: `http://localhost:5173`
   - Backend health check (via Vite proxy): `http://localhost:5173/api/health`
   - Vite automatically proxies all `/api/*` requests to `http://127.0.0.1:8000`.

### Method B: Full Multi-Service Emulation with Vercel CLI
```bash
vercel link
vercel env pull
vercel dev
```

### Build & Lint Check
```bash
cd frontend && npm run lint && npm run build
```

---

## How to Access & Use the Stealth Admin Console

The Admin Console has **zero links** in the public UI. It is only reachable by navigating directly to your configured hidden route.

### 1. Required Configuration
Before unlocking the Admin Console, make sure the following are set in `backend/.env` (or Vercel Backend Environment Variables):

- **Supabase (`backend/.env`):**
  - Run [supabase/schema.sql](supabase/schema.sql) once in **Supabase Dashboard → SQL Editor**.
  - Set `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY`.
- **Firebase Auth (`backend/.env`):**
  - Set `FIREBASE_WEB_API_KEY`, `FIREBASE_AUTH_DOMAIN`, `FIREBASE_PROJECT_ID`, `FIREBASE_STORAGE_BUCKET`, `FIREBASE_MESSAGING_SENDER_ID`, `FIREBASE_APP_ID`, and `FIREBASE_MEASUREMENT_ID` in `backend/.env`.
  - Make sure `localhost` / your production domain is added under **Firebase Console → Authentication → Settings → Authorized domains**.
- **Admin Allowlist & Passkey (`backend/.env`):**
  - `ADMIN_EMAILS=you@gmail.com` (comma-separated list of authorized Firebase account emails).
  - `ADMIN_PASSKEY=<strong-random-passphrase>` (generate one locally with `python3 -c "import secrets; print(secrets.token_hex(24))"`).
- **Hidden Route Path (`backend/.env`, optional):**
  - `ADMIN_PATH=/__hc-ops-vault` (default is `/__hc-ops-vault`; change to a custom secret path in production — validated server-side and never included in frontend bundles).

### 2. Opening & Unlocking the Admin Panel
1. **Navigate directly to the hidden URL:**
   - **Local Dev:** `http://localhost:5173/__hc-ops-vault` (or `http://localhost:5173/#/__hc-ops-vault`)
   - **Production:** `https://<your-domain>/<your-ADMIN_PATH>`
2. **Step 1 — Identity Check:** Sign in with Email/Password or Google using an email included in `ADMIN_EMAILS`.
3. **Step 2 — Server Passkey:** Enter your `ADMIN_PASSKEY` and click **Unlock account ledger**.
   - Sessions auto-lock after **30 minutes** (live countdown shown in the header).
   - Brute-force protection locks out an IP for **15 minutes** (`HTTP 429`) after **5 failed unlock attempts**.

### 3. Admin Capabilities & 14-Day Account Deletion
- **Account Ledger & Inspector:** Search by name, email, phone, or UID; filter by status (`All`, `Active`, `14d cooldown`, `Suspended`, `Purged`); sort by recent activity, soonest purge, or name; inspect DOB, age, gender, blood group, phone, auth provider, verification state, and purge date.
- **Multiple Admin Emails:** Bootstrap admins via comma-separated `ADMIN_EMAILS`, and add or remove additional admin emails dynamically from inside the Admin Console (`public.hc_admins` in Supabase).
- **Moderation & Lifecycle Actions:** Mark accounts verified, suspend or restore access, trigger a 14-day deletion cooldown, sweep expired cooldowns (`Sweep expired (14d+)`), or permanently purge PII (`Purge account data`).
- **CSV Export & Audit Log:** Export filtered account rows to CSV and review actions taken during the active admin session.
- **Member Self-Service Deletion Recovery:** Any signed-in member requesting deletion from **Settings → Account deletion** (confirming `DELETE`) enters a 14-day lock screen showing days remaining and a **Recover my account** button. After 14 days, the record is automatically scrubbed and marked `purged`.


# GramSheba

## 🚀 Live Website

[Click Here to Visit GramSheba](https://gramsheba-6gfx.onrender.com)

## 💻 Source Code

This repository contains the complete source code of the GramSheba project.

# GramSheba — Union Parishad Digital Services

GramSheba is a bilingual (Bangla / English) web application and Windows desktop app for Bangladesh Union Parishads. Citizens can apply for certificates, track every step, verify certificates by QR code, view and pay holding tax (sandbox), report local problems and read notices. Officials work through role-based dashboards with deadlines, reminders and escalation.

- **Stack:** React 19 + Vite (frontend), Node.js + Express (REST API), SQLite through **sql.js** (database), Electron (desktop)
- **No Python, no native modules.** Every dependency is plain JavaScript or WebAssembly, so `npm install` works on Windows without Visual Studio or build tools.

---

## 1. Quick start on Windows

1. Install **Node.js 20 LTS or newer** from <https://nodejs.org> (keep the default options).
2. Unzip `GramSheba_Complete_Final_Project.zip` to a folder **without** special characters in the path, e.g. `C:\GramSheba`.
3. Double-click **`start-windows.bat`** and choose:
   - **1 – Web server** (default). It installs packages on first run, starts the server and opens <http://localhost:3000> in your browser. Other PCs on the same network can open `http://<this-PC-IP>:3000`.
   - **2 – Desktop app.** Opens GramSheba in its own window. Data is stored in `%APPDATA%\GramSheba\data`.
   - **3 – Build installer.** Creates `dist-electron\GramSheba Setup 3.0.0.exe`.

The ZIP already contains the built web interface (`client/dist`), so option 1 only needs the small set of server packages.

### Manual commands

```bat
npm install            :: all packages (needed for desktop, development and building)
npm start              :: web server on http://localhost:3000 (uses client/dist)
npm run electron       :: desktop app
npm run dev            :: development: API on :3000 + hot-reloading UI on :5173
npm run build          :: rebuild client/dist after changing the React code
npm test               :: API test suite (17 tests, uses a temporary database)
npm run dist:win       :: Windows installer (NSIS) -> dist-electron\
npm run dist:win:portable  :: single portable .exe
npm run db:init        :: create the database if it does not exist
npm run db:reset       :: back up, then delete the database and uploads and start fresh
```

---

## 2. Demo accounts

On first start with `SEED_DEMO=true` (the default in `.env.example`), GramSheba creates two demo Unions and these accounts. **They are for demonstration only.** Set `SEED_DEMO=false` and delete the `data` folder before real use.

| Role | Mobile | Password | Union |
|---|---|---|---|
| System Administrator | 01700000001 | Admin@1234 | All |
| UP Secretary | 01700000002 | Secretary@1234 | Pubail, Gazipur Sadar |
| UP Chairman | 01700000004 | Chairman@1234 | Pubail |
| Data Entry Operator | 01700000005 | Operator@1234 | Pubail |
| Citizen (verified) | 01700000003 | Citizen@1234 | Pubail |
| Citizen (verified) | 01700000007 | Citizen@1234 | Pubail |
| Citizen (NID pending) | 01700000006 | Citizen@1234 | Pubail |
| UP Secretary / Chairman | 01700000012 / 01700000014 | Secretary@1234 / Chairman@1234 | Subil (second Union) |

The login page shows these as one-click buttons while demo mode is on. Demo data includes applications in every status (one already overdue and escalated), problems, holdings with bills and receipts, notices (one auto-expires at startup) and notifications.

With `SEED_DEMO=false`, only one administrator is created: `ADMIN_PHONE` / `ADMIN_PASSWORD` from `.env`, or a random password printed once in the console. The admin must change it at first login.

---

## 3. Features

**Public website** — landing page with live statistics from the database, services, how it works, certificate verification, application tracking, problem reporting (no account needed), notices with archive, FAQ, emergency helplines; Bangla/English switch; responsive down to 360 px.

**Accounts** — registration with mobile OTP, login with lockout after 5 failed attempts (15 min), password reset by OTP, bcrypt hashing, profile with photo and address, password change, notification preferences, activity history. A verified NID cannot be edited by the citizen. Only an administrator can correct it, with a written reason; the change is audited (NID masked), the citizen is notified and must be verified again.

**Roles** — Citizen, Data Entry Operator, UP Secretary, UP Chairman, System Administrator. Each has its own dashboard and menu. Officials only see their own Union; the admin sees everything.

**Bangladesh administrative hierarchy** — Division → District → Upazila → Union → Ward → Village. Bundled: 8 divisions, 64 districts, 495 upazilas and 4,540 unions with official BBS geocodes and Bangla names (see section 8). Wards default to 9 per Union (Local Government (Union Parishad) Act 2009) and can be changed. Villages are added by Union staff or imported by CSV; the admin can import updated hierarchy JSON. Citizens see their own Union's items plus national items.

**NID verification (manual, document-based)** — citizens upload NID front/back (and optionally a photo); format check (10/13/17 digits), duplicate NID detection, officer decision with remarks, full history. GramSheba does **not** connect to the Election Commission NID server; the screens say so. The code is ready for a future official API (`verification_requests.method`).

**Certificates** — birth, death, character and relationship certificates. Statuses: Draft, Submitted, Pending Verification, Under Review, Verified, Waiting for Chairman Approval, Approved, Rejected, Returned for Correction, Completed. Every step records who did it, when, and remarks. Rejection and return require a reason. Documents are checked by type and content (magic bytes). Approved certificates get a number (GSC-YYYY-NNNNNN), a verification code and a QR code; anyone can verify them at `/verify/<code>`. The certificate page prints on A4 and can be saved as PDF.

**Deadlines, reminders and escalation** — every stage has a deadline (configurable in Admin → System → Settings). Overdue items show red badges at the top of every list. Responsible officials get reminders every 24 h; after one further deadline period the task is escalated to the Chairman, the administrators and an optional escalation email (e.g. the Upazila office). **Work never waits for an email to be opened**: everything stays visible in the dashboards until someone acts.

**Holding tax** — holdings register, yearly bills (single or bulk per fiscal year), arrears, payment history, receipts. Online payment is a **clearly labelled sandbox**: no money moves, the result page says "Sandbox", and receipts carry a SANDBOX stamp. Real payments are recorded by an official as cash at the counter.

**Problems / grievances** — 10 categories, ward, location text, photo, priority with its own deadline, tracking number and QR code, public progress bar, official updates, community support votes, overdue alerts.

**Notices** — create, edit, publish/unpublish, publish and expiry dates, national or Union scope, categories. **Expired notices move to the archive automatically** (checked at startup and every minute) and are never deleted automatically.

**Notifications** — in-app notifications with unread badge; email with an outbox log (queued / sent / failed / not sent), automatic retry up to 5 times and manual retry; SMS through any HTTP gateway when configured.

**Administration** — users and roles, administrative areas, villages, settings, email/SMS logs, audit log of every important action, database backups (automatic daily + manual), download, restore with a safety copy, system monitoring.

**Desktop app** — Electron with `contextIsolation`, no Node integration, sandboxed renderer, a minimal preload bridge (print, save PDF, app info, open data folder), external links opened in the browser, single instance, window size remembered, native print and PDF export, data in the user profile.

---

## 4. How the database works (sql.js)

GramSheba uses **SQLite compiled to WebAssembly (sql.js)** instead of `better-sqlite3`. sql.js needs no compiler and no prebuilt native binary, which was the main source of Windows install failures.

How data is kept safe:

- The database is loaded into memory at start and **written back to disk about 150 ms after every change**.
- Each save is **atomic**: GramSheba writes `gramsheba.sqlite.tmp`, flushes it to disk (fsync), then renames it over the real file, so a crash or power cut never leaves a half-written database. It retries if Windows antivirus briefly locks the file.
- The database is saved again on shutdown (Ctrl+C, window close).
- An **integrity check** runs at start. If the file is damaged, GramSheba restores the newest backup automatically and keeps the damaged file for inspection.
- **Daily automatic backups** are kept in `data/backups` (newest 14 by default). Admins can also create, download and restore backups in Admin → System. A restore validates the file and saves a safety copy first.
- Tested: data written immediately before a forced kill (`SIGKILL`, no shutdown code) was present after restart.

**Limitations you should know:**

- **One server process only.** The database lives in that process's memory. Run one GramSheba server per database. The desktop app allows only one instance. Never point two servers at the same `data` folder.
- Many users can still use one server at the same time (from their browsers on the network). Writes are handled one by one.
- Each save rewrites the whole file. This is fast for a Union-sized database (a few MB to tens of MB). For a national deployment with very large data or several servers, move to PostgreSQL or MySQL. The SQL is standard and all access goes through `server/db/database.js`.
- Uploaded files are stored as files in `data/uploads`, not inside the database. Back up the whole `data` folder.

---

## 5. Configuration

Copy `.env.example` to `.env` (the start script does this). The most important settings:

| Setting | Meaning |
|---|---|
| `PORT`, `HOST` | Web address. `HOST=127.0.0.1` allows this PC only. |
| `PUBLIC_URL` | Address printed in QR codes and emails, e.g. `https://gramsheba.example.gov.bd` |
| `DATA_DIR` | Folder for database, uploads and backups (default `./data`) |
| `SEED_DEMO`, `DEMO_MODE` | Demo data and on-screen demo OTP codes. Set both to `false` in production. |
| `SMTP_*`, `MAIL_FROM` | Outgoing email. Without them, emails are logged as "Not sent". |
| `SMS_API_URL`, `SMS_API_KEY`, `SMS_SENDER_ID` | SMS gateway (generic HTTP JSON). |
| `BACKUP_KEEP`, `MAX_UPLOAD_MB` | Backup retention and upload size limit. |

Deadlines, reminder interval, escalation email and retry count are changed in the app (Admin → System → Settings).

The **desktop app** reads optional settings from `%APPDATA%\GramSheba\gramsheba.env` (same keys).

**Email status meaning:** *Sent* = the SMTP server accepted the email. GramSheba cannot know whether it was delivered to the inbox or read, and never says so. *Not sent (no SMTP)* = saved in the outbox only. *Failed* = the server refused it; GramSheba retries automatically.

**SMS:** GramSheba POSTs `{"api_key","sender_id","to":"8801XXXXXXXXX","message"}` to `SMS_API_URL`. If your provider uses a different format, change `buildRequest()` in `server/services/sms.js`. Without a gateway, OTP codes are shown on screen only when `DEMO_MODE=true`; with `DEMO_MODE=false` and no gateway, OTP-based registration cannot complete — staff can still register citizens directly (Citizens → Register citizen).

---

## 6. Project structure

```
client/            React app (Vite). src/pages/public, src/pages/app, src/components, src/lib, src/styles
client/dist/       Built web interface (included in the ZIP)
server/            Express API
  db/              sql.js wrapper, schema, geo import, demo seed
  routes/          REST endpoints (auth, users, applications, problems, tax, notices, public, dashboard, admin)
  services/        workflow, notifications, mailer, sms, background jobs
  middleware/      auth, uploads, rate limit
  data/geo/        Bangladesh administrative data + licence
shared/            service definitions used by both server and client
electron/          desktop main process + preload
build/             app icons (ico/png)
scripts/           dev runner, Windows exe icon hook
tests/             api.test.js (node:test), e2e.js (Playwright browser checks)
start-windows.bat  Windows launcher
```

Main API groups: `/api/auth`, `/api/me`, `/api/users`, `/api/verifications`, `/api/applications`, `/api/problems`, `/api/tax`, `/api/notices`, `/api/locations`, `/api/verify/:code`, `/api/track/:code`, `/api/dashboard`, `/api/admin/*`. Errors are returned as `{ "error": "...", "error_bn": "..." }`.

---

## 7. Troubleshooting

| Problem | Solution |
|---|---|
| "Node.js is not installed" | Install Node.js 20 LTS from nodejs.org, close and reopen the window. |
| `npm install` fails | Check internet; delete `node_modules` and try again; avoid OneDrive-synced folders and very long paths. |
| "Port 3000 is already in use" | Close the other program, or set `PORT=3001` in `.env`. The desktop app picks a free port automatically. |
| Browser shows a blank page | Run `npm run build` (needs `npm install` first) to rebuild `client/dist`. |
| Other PCs cannot connect | Use `HOST=0.0.0.0`, allow Node.js in Windows Firewall (private networks), open `http://<server-IP>:3000`. |
| OTP code never arrives | No SMS gateway is configured. In demo mode the code is shown on screen. Configure `SMS_API_URL`, or let staff register the citizen. |
| Emails show "Not sent" | SMTP is not configured. Fill `SMTP_HOST`, `SMTP_USER`, `SMTP_PASS`, `MAIL_FROM`, restart, use "Send test email". |
| Forgot admin password | Another admin can reset it in Users. If there is none: stop the server, `npm run db:reset` (backs up first) — this starts a fresh database. |
| Want to start over with demo data | Stop the server and run `npm run db:reset`. A backup is made first. |
| Restore an old backup | Admin → System → Backup & restore → Restore. Or stop the server and copy a file from `data/backups` over `data/gramsheba.sqlite`. |
| Database file damaged | Start the server: it restores the newest backup automatically and keeps the damaged copy (`*.corrupt-*`). |
| Installer build fails on Linux/macOS | NSIS needs Wine outside Windows. Build the installer on Windows. |
| Windows SmartScreen warns about the installer | The installer is not code-signed. Click "More info → Run anyway", or sign it with your organisation's certificate. |

---

## 8. Data, images and licences

- **Administrative data:** [nuhil/bangladesh-geocode](https://github.com/nuhil/bangladesh-geocode) (MIT), based on Bangladesh Bureau of Statistics geocodes. Details and attribution in `server/data/geo/LICENSE-geo.txt`. 6 upazilas have no unions in the source data (mostly urban/metropolitan thanas); GramSheba does not invent any. Villages are not included in any verified open dataset, so they are entered or imported by Union staff.
- **Logo and illustrations:** original artwork made for GramSheba (SVG). No government emblem or flag is used.
- **Hero photo:** `client/public/images/hero-village.jpg` was carried over from the project's previous version (v2). If you do not hold the rights to it, replace it with your own photo of the same size (1600×686) — nothing else needs to change.
- **Fonts:** Inter and Hind Siliguri (SIL Open Font License), bundled locally through @fontsource. Nothing is loaded from external CDNs.

---

## 9. Known limitations

- NID verification is manual. There is no connection to the Election Commission database.
- Online payment is a sandbox. A real payment gateway (bKash/Nagad/SSLCommerz) needs a merchant contract and credentials, and is not included.
- SMS needs a gateway account. The generic request format may need adapting for your provider.
- One server process per database (see section 4).
- Union-level digital signatures are names plus QR verification, not cryptographic signatures.
- The installer is not code-signed, and there is no auto-update.
- Only the four certificate types listed are implemented (trade licence, inheritance certificate and others are not).
- Translations of user-entered content (names, notice text) are not automatic; officials can enter both Bangla and English names where fields allow.

See `TESTING.md` for exactly what was tested and how.

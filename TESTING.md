# GramSheba — Testing report

Version 3.0.0 · tested 12 December 2026

This file records what was actually run, where, and with what result. Anything not listed under "Tested" was **not** tested.

## Test environment

- Linux x64 (cloud build machine), Node.js 22.23, Chromium (Playwright 1.63), Electron 45.7 under a virtual X display
- **No real Windows PC was available.** Windows-specific items are listed separately below.

## 1. Automated API tests — `npm test`

17 tests with Node's built-in test runner (`tests/api.test.js`). Each run starts the real server on a random port with a fresh temporary database and demo data. **Result: 17/17 passed.**

| # | Test | What it checks |
|---|---|---|
| 1 | Administrative hierarchy | 8 divisions, 64 districts, 495 upazilas, 4,540 unions; Bangla names; no orphan records |
| 2 | Login security | wrong password rejected; account locks after 5 failures |
| 3 | Registration | OTP required and checked; duplicate NID rejected; field validation |
| 4 | Profile | editing; identity fields locked after verification; password change; activity history |
| 5 | NID verification | citizen uploads documents → secretary verifies/rejects with remarks; history |
| 6 | Certificate workflow | draft → submit → check → review → verify → chairman approve → certificate number + QR → complete |
| 7 | Public verification | real code shows the certificate with a masked NID; fake code rejected |
| 8 | Return & reject | return needs remarks; resubmission; chairman rejection needs remarks |
| 9 | Permissions | role checks on every action; officials cannot see another Union's records |
| 10 | Problems | guest report; one support vote per person; official update; overdue flag |
| 11 | Holding tax | failed/cancelled sandbox payment never marks a bill paid; cash receipt; bulk bills |
| 12 | Notices | scheduling; expired notices move to the archive automatically and are not deleted |
| 13 | Notifications | without SMTP no email is reported as "sent"; reminder and escalation job notifies chairman and admin |
| 14 | Dashboards | statistics match database counts |
| 15 | Administration | user creation, village CSV import, backup, restore, invalid restore file rejected |
| 16 | NID correction | citizen cannot change a verified NID; admin needs a reason; secretary cannot; audit log masks the NID; verification resets |
| 17 | Persistence | database file on disk is valid SQLite and contains the data |

## 2. Browser end-to-end tests — `tests/e2e.js`

Playwright drives Chromium against a running server with fresh demo data. **Result: 45/45 checks passed, 0 browser console errors.**

Covered: all 9 public pages render; language switch; public verification of a real certificate and rejection of a fake code; public tracking of an application; guest problem report and tracking; full application flow across citizen → operator → secretary → chairman, including the chairman approving through the UI with the confirmation dialog; submit without documents refused; upload of a file whose content does not match its type refused; citizen cannot perform official actions; reject without remarks refused; certificate page shows the QR code; citizen sees "no access" on the admin page and receives 403 from the admin API; tax page shows the sandbox label; verified NID cannot be changed; 9 admin pages load without errors; creating a backup from the UI; no sideways scrolling at 390 px width on the landing page, dashboard and applications list.

How to run it yourself:

```bat
set DATA_DIR=%TEMP%\gs-e2e
set PORT=3300
node server\index.js
:: in a second window:
npm i --no-save playwright
npx playwright install chromium
node tests\e2e.js
```

## 3. Manual and visual checks

Screenshots were taken and reviewed for: the landing page (all sections, desktop), the footer, all five role dashboards, certificate (A4 layout), citizen tax page, System administration tabs, the NID correction dialog, and mobile (390 px) landing, dashboard and applications pages. Issues found and fixed: missing footer styles, KPI cards wrapping awkwardly, status badges overflowing, raw audit codes in activity feeds, one KPI per row on phones, missing `/track/<code>` link support, payment method not translated, no sandbox notice before checkout.

## 4. Persistence and recovery

- **Hard kill:** a notice was created, the server was killed with `SIGKILL` (no shutdown code runs) 0.6 s later, the server was restarted: **the notice was present.**
- Automatic backup was created at startup; manual backup and restore tested through the API test and the UI.

## 5. Email and SMS delivery

- **Without configuration** (default): emails are logged as "Not sent (no SMTP)"; SMS as "not configured"; demo OTP shown only in demo mode. Tested in the API suite.
- **With configuration**, against a local fake SMTP server and a fake HTTP SMS gateway: the test email and escalation emails were delivered and logged as "sent" with the server's message ID; the registration OTP was delivered to the gateway in the documented JSON format and **not** returned in the API response.
- **Bug found and fixed:** a test email was sent twice (automatic send plus manual send overlapping). Each message now has at most one send in progress; the retry job no longer resends expired OTP codes. Re-tested: one SMTP message per email.
- **Not tested:** a real SMTP provider (Gmail, Office 365, etc.) or a real Bangladeshi SMS provider.

## 6. Desktop app (Electron)

Tested on Linux with the real Electron runtime:

- App starts, runs the server in-process on `127.0.0.1`, loads the UI, and creates the database in the user's app data folder.
- Security settings confirmed at runtime: `contextIsolation: true`, `nodeIntegration: false`, `sandbox: true`; the page has no access to `require` or `process`; the bridge exposes only `print`, `savePdf`, `info`, `openDataFolder`.
- PDF generation (`printToPDF`) produced a valid PDF; the app closed cleanly and saved the database.
- **Windows build:** `electron-builder --win dir` succeeded. `GramSheba.exe` contains the GramSheba icon (16–256 px) and version information, checked by reading the exe's resources. The packed `app.asar` holds only runtime packages and **was launched successfully** (it served the UI, the statistics and the location data).

## 7. Not tested (honest list)

- **Running on an actual Windows PC**: `start-windows.bat`, the desktop app on Windows, Windows Firewall prompts, printing to a real printer.
- **The NSIS installer** (`GramSheba Setup 3.0.0.exe`): it could not be built here because building NSIS installers outside Windows needs Wine, which is not available. Run `npm run dist:win` (or option 3 in `start-windows.bat`) on Windows.
- Real SMTP and SMS providers (see section 5).
- Very large data volumes or many simultaneous users (no load testing).
- Browsers other than Chromium (Firefox, Safari, old Android browsers).
- Screen readers. Basic accessibility was built in (labels, focus styles, roles on dialogs and tabs, keyboard use), but no audit with assistive technology was done.

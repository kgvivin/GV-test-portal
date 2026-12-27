# WS Portal — Localhost Run, Test & Bug-Fix Report

**Generated:** 2026-12-20 10:35 IST (`Asia/Kolkata`)  
**Workspace:** `c:\Users\Vivin K G\G V Test portal\GV-test-portal`  
**Target Branch:** `main` (base commit `6662c6d` — *no commit, push, or deploy performed*)

---

## A. Environment & Startup Configuration

- **Operating System:** Windows (`win32`)
- **Node.js Runtime:** `v24.11.1` (`node:sqlite` active; `npm v11.6.2`)
- **Package Entrypoint (`package.json`):** `gv-skill-portal` v1.0.0 (`start: "node server.js"`)
- **Local Env Files Present:** `.env` (`true`), `.env.local` (`true`) — ignored by `.gitignore` (rule `.env*`), contents not read or exposed in logs/reports.
- **Test Isolation:** All automated backend, auth policy, and headless Chromium E2E tests ran exclusively against disposable clones of `gv-portal.sqlite` in the agent scratch directory (`scratch/test-db*`), leaving the primary workspace database untouched.
- **Sandbox Network Note:** Within the restricted Windows agent sandbox (`BypassSandbox: false`), binding `127.0.0.1:3001` returned `listen EACCES` (while `3002` and `3199` bound cleanly). Running outside the sandbox (`BypassSandbox: true`) allowed `npm start` and the E2E server to bind `http://127.0.0.1:3001` normally.

---

## B. Localhost Server Status (`http://127.0.0.1:3001`)

Verified via real `npm start` boot probe (`scratch/test_npm_start.js` with `PORT=3001`, `HOST=127.0.0.1`, isolated `DATA_DIR`):

| Endpoint | HTTP Status | Response Size (bytes) | Notes |
| --- | --- | --- | --- |
| `GET /` | `200` | `743,826` | Served updated `index.html` cleanly |
| `GET /api/health` | `200` | `189` | Valid JSON; reports `sqlite` driver locally |
| `GET /api/auth/health` | `200` | `745` | Valid JSON auth & access policy metadata |
| `GET /manifest.json` | `200` | `1,027` | Valid PWA Web App Manifest JSON |
| `GET /sw.js` | `200` | `3,279` | Service worker asset served cleanly |

---

## C. Feature Testing Matrix (`PASS` / `FAIL` / `NOT TESTED` / `BLOCKED`)

> Strict classification: Only behaviors directly executed against localhost or Node test runners after the final edit are marked `PASS`. External live integrations requiring remote OAuth/network/Postgres are marked `NOT TESTED` or `BLOCKED`.

### 1. Authentication, Institutional Policy & Access Control
| Feature / Check | Status | Verification Evidence |
| --- | --- | --- |
| Institutional Email Policy (`@bitsathy.ac.in` default `INSTITUTIONAL_ONLY`) | **PASS** | `verify_login_access_control.js` (Checks 1–2); E2E Step 1 (`Privacy Dialog` & login note) |
| Student Login Access Control Modes (`INSTITUTIONAL_ONLY`, `INSTITUTIONAL_AND_PERSONAL_APPROVAL`, `INSTITUTIONAL_AND_PERSONAL`) | **PASS** | `verify_login_access_control.js` (Checks 1–7); E2E Step 9 (mode confirmations, warning banner, approve/reject/revoke, audit log) |
| Immediate Session Revocation & Self-Approval Prevention | **PASS** | `verify_login_access_control.js` (Checks 4–5): cookie & Bearer sessions rejected immediately on revocation; UID progress preserved |
| Access Control & Policy Persistence Across Restart | **PASS** | `verify_login_access_control.js` (Check 7) |
| Admin Authentication Separation & Lock Screen | **PASS** | `verify_ws_backend.js` (Admin auth checks); E2E Step 7 (`#admlock-pw` -> Admin Settings, `#admlock-contact` present) |
| Backend RS256 ID Token Signature / Claim Validation | **PASS** | `verify_ws_backend.js` (Check 16: synthetic RS256 JWT + JWK verification enforces `@bitsathy.ac.in`, `email_verified`, `google.com`) |
| Live Google OAuth Redirect / Popup & Firebase SDK CDN (`gstatic.com`) | **NOT TESTED** | Offline Chromium E2E aborts `https://*` requests (`Fetch.enable`); live interactive Google sign-in requires internet & browser OAuth flow |

### 2. Core Curriculum, Workspaces & Code Execution
| Feature / Check | Status | Verification Evidence |
| --- | --- | --- |
| 8 Core Courses Grid (`Aptitude`, `C`, `C++`, `Python`, `Java`, `Linux`, `SQL`, `DSA`; IPR absent) | **PASS** | E2E Steps 2 & 3 (`#home-courses-grid .card` = 8, `[data-open-course="ipr"]` = 0, heading `"All 8 Courses"`) |
| C Programming Roadmap (`C Level 1` hidden, `C Level 2+` open, individual problem cards without `Set` grouping) | **PASS** | E2E Step 3 (`[data-cp-q]` >= 10, `Set N` cards = 0) & inspected screenshot `ws_desktop_roadmap_c.png` |
| Coding Workspace Split Layout, Unified Output/Error Panel & Duplicate Removal | **PASS** | E2E Step 3 (`#ex-sample-pane` = 0, `#rs pre` = 0, `.ws-hd-card` >= 5); inspected `ws_desktop_coding_workspace_after.png` |
| Coding Execution: `Run Code` vs `Submit Answer` & Genuine Test Validation | **PASS** | E2E Step 3 (C compile error diagnostic, C Fibonacci Run -> `0,1,1,2,3,`, `#ex-save` Cloud Save, Submit -> `Completed`) |
| Real Sandbox Runtimes (`C`, `C++`, `Python`, `Java`, `SQL`) | **PASS** | `verify_ws_backend.js` (Check 7: real execution + Python `os`/`open`/`pyodide_ffi` blocked, Java prototype escape blocked, SQL `ATTACH` blocked) |
| JavaScript (`node:vm`) & Disabled Languages (`PHP`, etc.) | **PASS** (Intentionally Disabled) | `verify_ws_backend.js` (Check 7): `/api/code/run` returns HTTP `403` for `javascript`; Practice Arena dropdown restricted to `['c', 'cpp', 'python', 'java', 'sql']` |
| Code Reset Confirmation & Formatter Behavior (`#clr-code`, `#ex-format`) | **PASS** | E2E Step 3 (Cancel keeps editor code; `#ex-format` wired for C/C++/Java and shows unavailability note for Python) |
| DSA 8-Level Curriculum, Coding-Only Enforcement & Live Run | **PASS** | `verify_ws_backend.js` (Check 9); E2E Step 3 (`#dsa-code-run` output verified, zero MCQ labels) & Step 8 |
| SQL 7×3 Levels Unlocked, 3-Column Runner & Confirm Finish Test | **PASS** | `verify_ws_backend.js` (Check 10); E2E Step 5 & Step 8 (`.ws-sql3-shell` 3 columns, Level 1–7 sets open) |
| Aptitude 14 Levels (`1A`–`1N`) Navigation & Metadata | **PASS** | E2E Step 3 (`#top-nav-apt` -> 14 `[data-lv]` level cards -> playlist/video panel) |
| Linux Virtual Terminal (`pwd`, `ls`, `mkdir`, `cd`, `echo`, `cat`) | **PASS** | `verify_ws_backend.js` (Check 13); E2E Step 6 |
| Live Embedded YouTube Video Playback | **NOT TESTED** | Course video buttons, playlists, and Linux lesson links verified; actual `youtube.com` video streaming blocked in offline E2E |

### 3. Dashboard, Practice Arena, Code Library, Notifications & Admin
| Feature / Check | Status | Verification Evidence |
| --- | --- | --- |
| Redesigned Home Dashboard, Compact Hero, Quick Access Cards & Non-Repeating Welcome Toast | **PASS** | E2E Step 2 & Step 4 (`ws-welcome-toast` appears once, clears cleanly, never replays on toggles/navigation); `ws_desktop_home_after.png` |
| Practice Arena Sidebar, Draft Recovery Across Reload, `Save`/`Save As`/`Restore` | **PASS** | E2E Step 4 (`Offline Draft` -> reload -> draft intact -> `Saved to Cloud` -> `Restore Saved` -> `Save As New`); `ws_desktop_practice_codelib.png` |
| Cloud Code Library Search, Language Filter Dropdown, Strict UID Isolation, Delete Toast Auto-Dismiss & Zero Stale State | **PASS** | `verify_ws_backend.js` (Check 11); E2E Step 4 (`#cl-toast-banner` dismissed <5.5s, absent after navigation back, `#cl-export-backup` removed); `ws_desktop_codelibrary_after.png` |
| Themes (`Dark`, `Light`, `Eye Comfort Soft`, `Auto` OS preference) & Sound Effects (`ON`/`OFF`, Volume `55%`, 8 Cues) | **PASS** | E2E Step 2 (`GvpSound` volume/toggle + 8 cues) & `test_cdp_media.js` on real `index.html` (`evCnt: 0 -> 2 -> 4`, `dark <-> light`) |
| Notifications Bell, Announcements, Contact Admin & My Progress | **PASS** | `verify_ws_backend.js` (Check 14); E2E Steps 2, 6, 7 |
| Admin Settings (No Manual Unlocks, Mobile Matrix, UID Migration, Custom Questions CRUD, Pure-Node PDF Import) | **PASS** | `verify_ws_backend.js` (Checks 3, 6, 8, 12, 15, 17); E2E Steps 7 & 8 |
| Mobile UI/UX & Programming Settings Matrix (`320`, `360`, `390`, `430px`) | **PASS** | E2E Step 8 (`global: true`, `allowMobileProgramming: false` default -> videos visible, coding disabled; per-course/level `sql2: false` matrix; desktop unaffected) |
| Live Neon/Vercel PostgreSQL (`DATABASE_URL`), Vercel Blob / `OCR_API_KEY` / `YOUTUBE_API_KEY` | **BLOCKED** | Not executed against live cloud infrastructure during offline localhost audit |

### 4. Automated Test Runs After Final Edit (`All Passed`)
| Suite | Scope | Result | Errors |
| --- | --- | --- | --- |
| `node -c` + `vm.Script` syntax check | All JS backend/frontend files + 2 inline `<script>` blocks in `index.html` | **PASS** | `0` syntax errors |
| `verify_login_access_control.js` | Access control modes, spoofing, self-approval, revocation, restart persistence | **7 / 7 PASS** | `0` failures |
| `verify_ws_backend.js` | AuthZ, sandbox isolation, DSA, SQL, Code Library, Linux, Notifications, PDF import, RS256 | **17 / 17 PASS** | `0` failures |
| `verify_ws_ui_e2e.js` (Chromium CDP `:3001`) | Desktop (`1440×900`, `1366×768`) + Mobile (`320/360/390/430`) UI & flows | **9 / 9 PASS** | `0` console, `0` page, `0` 5xx |
| `test_npm_start.js` (`npm start` `:3001`) | Real process startup + 5 HTTP route probes | **5 / 5 PASS** | HTTP `200` on all 5 routes |

---

## D. Bugs & Issues Found and Fixed (Compared to Commit `6662c6d`)

1. **Code Library Stale Deletion Message & Cluttered Backup Export** (`assets/js/code-library-ui.js`, `index.html`)
   - *Root Cause:* `state.msg` remained populated in module state after deletion and re-rendered when revisiting Code Library; student view also exposed an unnecessary `#cl-export-backup` button.
   - *Fix:* Added auto-dismissing toast timer (`clearTransientMsg()`, `setTransientMsg(text, 3800)`, `#cl-toast-banner`), cleared transient state in `resetState()` / `go()` navigation and `#cl-refresh`, and removed `#cl-export-backup`.
2. **Low-Volume Audio Cues & Missing Volume/Event Controls** (`assets/js/ws-features-ui.js`)
   - *Root Cause:* Audio synthesizer gains (`0.04`–`0.06`) had no volume setting/persistence and missed distinct cues (`click`, `open`, `submit`, `save`, `fail`).
   - *Fix:* Added persistent `ws_sound_volume` (`getSoundVolume()` / `setSoundVolume()`), boosted balanced Web Audio gains (`0.07`–`0.18 * volScale`), added `#ws-sound-pop` controls, and wired all 8 sound cues cleanly.
3. **Coding Workspace Clutter, Duplicate Sample/Error Boxes & C Level 2 Grouping** (`index.html`)
   - *Root Cause:* `rCProg()` grouped questions into `Set 1/2`; `rExam()` showed redundant sample drawer below editor, repeated raw compiler stderr inside `#rs`, included general `foot`, and lacked confirmation before clearing code.
   - *Fix:* Rendered individual challenge cards (`[data-cp-open][data-cp-q]`) while keeping `C Level 1` hidden (`!x.hidden`); removed duplicate `#ex-sample-pane` and `#rs <pre>` dump; added `#ex-format`, `#ex-save` + debounced cloud autosave (`#ex-autosave-pill`), circular `↺ Reset` modal confirmation, `#admlock-contact`, and removed general `foot` from `rExam()`/`rPractice()`.
4. **Light Theme Contrast & System `Auto` Theme Live Updates** (`index.html`)
   - *Root Cause:* Inline `matchMedia` listener variable could be garbage-collected out of block scope and `applyCloudSnapshotToLocal()` rejected `uiPrefs.theme === 'auto'`.
   - *Fix:* Added `bindAutoThemeListeners()` retaining `window.__gvpThemeMqs` on both `prefers-color-scheme: dark` and `light`, preserved `'auto'` in cloud sync prefs (`index.html`), and tuned crisp light-mode CSS tokens (`--bg: #eef1f8`, `--c1: #f9faff`, `--tx: #0f172a`, `--ac2: #5b21b6`).

*(Note: Backend/architecture updates present in working tree from earlier master-phase work—`auth-backend.js`, `central-db.js`, `server.js`, `ws-features-backend.js`, `assets/js/firebase-portal.js`, `assets/css/ws-brand.css`—were preserved and regression-tested cleanly alongside these UI fixes.)*

---

## E. Responsive Layout Verification (`scrollWidth - clientWidth <= 2`)

| Viewport Width | Screens Tested in Headless Chromium | Overflow Status | Visual Screenshot Artifact |
| --- | --- | --- | --- |
| `1440×900` (Desktop) | Login, Home Dashboard, C Roadmap, C Workspace, Python, C++, Java, DSA, Aptitude, Practice Arena, Code Library, SQL 3-Col Lab, Linux Terminal, My Progress, Admin Settings | **0 px overflow (PASS)** | `ws_desktop_home_after.png`, `ws_desktop_roadmap_c.png`, `ws_desktop_coding_workspace_after.png`, `ws_desktop_practice_codelib.png`, `ws_desktop_codelibrary_after.png` |
| `1366×768` (Laptop) | Redesigned Home Dashboard & Quick Access Cards | **<= 2 px overflow (PASS)** | `ws_desktop_1366_after.png` |
| `430×932` (Large Phone) | Mobile Dashboard & Drawer Navigation | **<= 2 px overflow (PASS)** | Tested in E2E Step 8 |
| `390×844` (Phone) | Mobile Dashboard | **<= 2 px overflow (PASS)** | Tested in E2E Step 8 |
| `360×800` (Compact Phone) | Dashboard, C Videos/Exam (OFF & ON), DSA Videos/Workspace, Practice Arena (ON), SQL L1/L2 (ON/OFF matrix), Admin Login Access Control | **<= 2 px overflow (PASS)** | `ws_mobile_home_after.png`, `ws_mobile_exam.png`, `ws_mobile_login_access_admin.png` |
| `320×640` (Small Phone) | Dashboard, Practice Arena (coding ON), C Exam Workspace (coding ON) | **<= 2 px overflow (PASS)** | `ws_mobile_320_after.png` |

---

## F. Data Safety, Backup & Integrity Verification

- **Pre-Fix Backup File:** `backups/gv-portal-backup-pre-localhost-audit-2026-12-20.sqlite`
- **Primary Database SHA-256 (`gv-portal.sqlite`):**  
  `122a9ea1dd81eb81bb72b45c33c8dd9ae592aa52d710d8bf27d89463f08ee1ca`
- **Backup Database SHA-256:**  
  `122a9ea1dd81eb81bb72b45c33c8dd9ae592aa52d710d8bf27d89463f08ee1ca`
- **Checksum Match:** **`true`** (0 bytes altered in production SQLite database).
- **Verified Live Row Counts (`gv-portal.sqlite`):**
  - `portal_users`: `5`
  - `auth_users`: `2`, `auth_sessions`: `2`, `auth_admin_tokens`: `1`, `auth_meta`: `5`, `portal_meta`: `3`
  - `dsa_progress`: `8`, `linux_users`: `7`, `apt_mcq_videos`: `30`
  - `code_library`: `0`, `study_subjects`: `0`, `ws_*` / `auth_fp_tokens`: `0`

---

## G. External Dependencies, Minor UX Observations & Limitations

1. **Offline / Unverified Remote Services:**
   - **Google OAuth & Firebase CDN (`gstatic.com`)** and **YouTube Embeds (`youtube.com`)** require internet access and authorized domain allowlists (`gv-test-portal.vercel.app` / `localhost`).
   - **Remote PostgreSQL (`DATABASE_URL`)**, `OCR_API_KEY`, and `YOUTUBE_API_KEY` were not hit against production cloud services during localhost isolation testing.
2. **Small Observed UI Nuances (Low-Risk, Transparent Notes):**
   - `#ex-format` light-formats indentation and braces without splitting single-line `{ statement; statement; }` onto multiple lines (observed in `ws_desktop_coding_workspace_after.png`); Python intentionally displays an explanatory message instead of reformatting.
   - On `360px` mobile initial login, the temporary 2.9s top-right `Welcome, Vivin KG!` toast briefly overlaps the top-left IST date/clock row until auto-dismissal (`ws_mobile_home_after.png`).
   - In `verify_ws_ui_e2e.js` over HTTP, Chromium CDP `Emulation.setEmulatedMedia` updated `window.matchMedia('(prefers-color-scheme: dark)').matches` to `true` without auto-firing a synthetic `change` event on that target, whereas standalone verification (`test_cdp_media.js` against `index.html`) confirmed native `MediaQueryList` `change` callbacks (`evCnt: 0 -> 2 -> 4`) update `document.body` dark/light mode automatically.

---

## H. Git & Deployment Status

- **Repository Branch & HEAD:** `main` at `6662c6d`
- **Modified Tracked Files (Uncommitted):**
  - `assets/css/ws-brand.css`
  - `assets/js/code-library-ui.js`
  - `assets/js/firebase-portal.js`
  - `assets/js/ws-features-ui.js`
  - `auth-backend.js`
  - `central-db.js`
  - `index.html`
  - `server.js`
  - `ws-features-backend.js`
- **Untracked Report File Added:** `WS_PORTAL_LOCALHOST_TEST_REPORT.md`
- **Whitespace Check:** `git diff --check` exited `0` (clean).
- **Sensitive / DB Exclusions Verified (`git check-ignore -v`):** `.env`, `.env.local`, `gv-portal.sqlite`, and `backups/gv-portal-backup-pre-localhost-audit-2026-12-20.sqlite` are all ignored cleanly by `.gitignore`.
- **Confirmation:** **No `git commit`, no `git push`, no `vercel deploy`, and no Vercel/Firebase production configuration edits were performed.**

---

## I. Final Summary

The WS Portal runs cleanly on `http://127.0.0.1:3001` via `npm start`, passes all **7/7** login access control checks, **17/17** backend/API/sandbox checks, **9/9** desktop & mobile Chromium E2E scenarios (`0` console errors, `0` page errors, `0` 5xx errors), and preserves the real `gv-portal.sqlite` database byte-for-byte against the pre-audit backup. Ready for your review before any Git commit, push, or Vercel deployment approval.
 
 
# GV Skill Portal (Growth Vision) – Project Documentation

**Portal Name:** `GV Skill Portal` (**Growth Vision**)  
**Tagline:** *Learn. Practice. Improve. Achieve.*  
**Updated:** Thursday, 3 December 2026 (`Asia/Kolkata` IST)

---

## 1. Architecture Overview

| File | Purpose |
|---|---|
| `server.js` | Node.js HTTP server (`PORT` / default `3000`), static asset serving with `403` protection for backend modules & `.env` / `*-store.json`, API routing |
| `index.html` | Single-page frontend application (`GV Skill Portal`), bundled libraries, styling, Aptitude 700-MCQ banks, Coding Question banks (C, Python, Java, C++), Student Dashboard, Study Planner UI, Dark Admin Lock Screen & Protected Admin Panel |
| `auth-backend.js` | Student registration, scrypt password hashing/verification, `HttpOnly` HMAC-signed sessions, rate-limited `bitsathy` Security Word password reset, Admin login/logout/bearer tokens, IST Registration Notifications & Login Activity log (`auth-store.json`) |
| `portal-backend.js` | Global manual unlock settings (`unlockPython`, `unlockJava`, `unlockCpp`, `showSchedule`), per-student manual unlocks, Two-Stage Unlock evaluator (`C3` trial challenge & `C2+C3` full unlock), and Admin Video/Resource manager (`portal-store.json`) |
| `planner-backend.js` | Personal Study Planner, Holiday Calendar & College-Day slots, ML/DL/DS progress tracking (`Python Level 3 -> L1; L1 -> L2`), Linux 5-video tracking, and Admin Schedule Editor + Publish state (`planner-store.json`) |
| `ipr-backend.js` | IPR Patent Search assessment data, scoring & admin answer verification (`ipr-store.json`) |
| `apt-mcq-backend.js`, `apt-level-mcq*.js` | Aptitude Level assessments (14 levels × 50 = 700 unique MCQs) and YouTube Video MCQ verification/curation (`apt-mcq-store.json`) |
| `lang-runner.js`, `lang-worker.js`, `lang-java.js` | Isolated Node Worker Thread execution sandbox for Python, Java, and C++ programs |
| `manifest.json`, `sw.js`, `assets/images/*` | PWA configuration (`192x192`, `512x512` icons) and course SVG/JPG visual assets |

---

## 2. Authentication, Security & Roles

- **Password Storage**: Per-user salted `crypto.scryptSync` hashes stored in `auth-store.json` (never exposed over any API).
- **Sessions**: `HttpOnly; SameSite=Lax` signed session cookie (`gvp_sess`).
- **Admin Lock**: Triggered exclusively via footer `🔒 Admin Settings` (below `Developed by Vivin`) -> dark Admin Lock Screen (`#/adminlock`) -> verified against `ADMIN_PASSWORD` / `ADMIN_PASSWORD_HASH` via `/api/ipr/admin/login`.
- **Forgot Password**: Uses registered email + backend-verified Security Word (`bitsathy`) + rate limiting without account enumeration or external OTP/email dependency.
- **Secret Protection**: `.env`, `*-backend.js`, and `*-store.json` are excluded from web static serving (`403 Forbidden` in `server.js`) and `.env` / stores are listed in `.gitignore`.

---

## 3. API Endpoint Reference

### Public & Student Endpoints
- `GET /api/auth/me` — Active session info
- `POST /api/auth/register` — Register student + add IST notification
- `POST /api/auth/login` — Student login + add IST login activity entry
- `POST /api/auth/logout` — Clear session cookie
- `POST /api/auth/forgot-password` — Reset password using Security Word
- `GET /api/progress` / `POST /api/progress/sync` — Sync settings (`unlockPython`, `unlockJava`, `unlockCpp`, `showSchedule`), C2+C3 completion, Trial Challenge status, and course locks
- `POST /api/trial/start` / `POST /api/trial/submit` — Two-Stage Unlock Stage 1 (random C Level 3 question)
- `GET /api/content` — Fetch Admin course video overrides, custom videos, and resource links
- `GET /api/planner`, `POST /api/planner/update`, `POST /api/planner/linux/watch`, `POST /api/planner/task*`, `POST /api/planner/revision/add`, `POST /api/planner/linux/add`
- `POST /api/code/run` / `POST /api/code/test` — Execute Python / Java / C++ code against stdin test cases
- `GET /api/aptitude/mcq/catalog`, `/api/aptitude/mcq`, `/api/aptitude/level/start`, `/api/aptitude/level/submit`

### Protected Admin Endpoints (Requires Admin Session or Bearer Token)
- `GET/POST /api/admin/settings` — Read/update global `unlockPython`, `unlockJava`, `unlockCpp`, and `showSchedule` (`ON/OFF`)
- `GET /api/admin/activity` — Registration notifications, recent successful login activity (IST), and registered students list
- `POST /api/admin/student-access` — Toggle per-student `py`, `java`, `cpp`, or `grantTrial`
- `GET/POST /api/admin/schedule` — Edit schedule fields/slots/tasks and `Save Changes` or `Publish Schedule` (`publish: true`)
- `POST /api/admin/content` — Override course video title/URL; add/remove custom videos and resource links
- `GET /api/ipr/admin/overview`, `POST /api/ipr/admin/verify`, `/api/admin/aptitude/mcq/*`

---

## 4. Local Startup & Testing

```powershell
# Start server on http://localhost:3000 (uses .env for ADMIN_PASSWORD / SESSION_SECRET)
npm start
```

Before pushing to GitHub or deploying to Render:
1. Ensure `.env` and `*-store.json` files remain untracked by Git (`git status --short`).
2. Verify all local tests and visual layouts across Mobile (`390x844`), Tablet (`768x1024`), Laptop (`1280x720`), and Desktop (`1366x900`).
3. Confirm owner image (`assets/images/vivin-owner.jpg`) is placed if desired before publishing.

# GV Skill Portal (Growth Vision) – Project Documentation

**Portal Name:** `GV Skill Portal` (**Growth Vision**)  
**Tagline:** *Learn. Practice. Improve. Achieve.*  
**Updated:** Thursday, 3 December 2026 (`Asia/Kolkata` IST)

---

## 1. Architecture Overview

| File | Purpose |
|---|---|
| `server.js` | Node.js HTTP server (`PORT` / default `3000`), static serving with `403` blocklist for backend files & stores, API routing |
| `index.html` | Single-page frontend styled consistently in Black, White & Lavender (`#8f72ff`), Student Dashboard (6-course grid, clickable Linux Videos card, Placement Package selector), dedicated Linux Videos page, Assessment engines & Protected Admin Panel |
| `auth-backend.js` | Student registration, scrypt password hashing/verification, `HttpOnly` HMAC sessions, rate-limited `bitsathy` Security Word password reset, Admin login/logout & IST Registration/Login Activity logs (`auth-store.json`) |
| `portal-backend.js` | Independent global & per-student unlocks (`unlockPython`, `unlockJava`, `unlockCpp`), Two-Stage Unlock evaluator (`C3` Trial & `C2+C3` Full), and Admin Video/Resource management (`portal-store.json`) |
| `planner-backend.js` | Student Placement Package goal storage (`/api/placement`) and Linux 5-video progress tracking (`/api/linux`, `/api/linux/watch`) backed by `planner-store.json` |
| `ipr-backend.js`, `apt-mcq-backend.js`, `lang-runner.js` | IPR Patent Search evaluation, Aptitude 700-MCQ & video MCQ gating, and isolated code execution worker |

---

## 2. API Endpoint Reference

- **Auth**: `/api/auth/me`, `/api/auth/register`, `/api/auth/login`, `/api/auth/logout`, `/api/auth/forgot-password`
- **Courses & Progress**: `/api/progress`, `/api/progress/sync`, `/api/trial/start`, `/api/trial/submit`, `/api/assess/*`, `/api/code/run`, `/api/code/test`, `/api/aptitude/*`
- **Placement Goals & Linux Videos**: `GET/POST /api/placement`, `GET /api/linux`, `POST /api/linux/watch`
- **Admin (Protected)**: `/api/ipr/admin/login`, `/api/ipr/admin/logout`, `/api/admin/settings`, `/api/admin/student-access`, `/api/admin/activity`, `/api/admin/content`, `/api/admin/aptitude/mcq/*`

---

## 3. Local Startup

```powershell
$env:PORT=3001
npm start
```
Open `http://localhost:3001`.

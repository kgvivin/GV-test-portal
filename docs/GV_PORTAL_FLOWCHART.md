# GV Skill Portal (Growth Vision) – Complete End-to-End Flowchart & Feature Status

**Generated:** Thursday, 3 December 2026 · 6:42 PM IST (`Asia/Kolkata`)  
**Branding:** `GV Skill Portal` (**Growth Vision**) — *"Learn. Practice. Improve. Achieve."*

---

## 1. Student Flow (Steps 1 → 10)

```mermaid
flowchart TD
    S1["1. Open GV Skill Portal (http://localhost:3000)"] --> S2{"2. Auth Screen: Login / Create Account / Forgot Password"}
    S2 -->|Create Account| S2a["POST /api/auth/register (scrypt hash + registrationNotification + HttpOnly Cookie)"]
    S2 -->|Login| S2b["POST /api/auth/login (scrypt verify + loginActivity IST log + HttpOnly Cookie)"]
    S2 -->|Forgot Password| S2c["POST /api/auth/forgot-password (Security Word: bitsathy, rate-limited, no account enum)"]
    S2a --> S3
    S2b --> S3
    S2c --> S2
    S3["3. Student Dashboard: Live Asia/Kolkata Greeting + Clock, 6-Card Course Grid + Linux Videos Grid"] --> S4{"4. Select Track"}
    S4 -->|Aptitude| S4a["14 Levels (1A-1N) -> Watch Required Topic Videos -> Practice Verified MCQs (only if approved) -> Unlock 50-MCQ Level Assessment"]
    S4 -->|C Programming| S4b["Levels 1-6 -> Complete Set -> Auto Unlock Next Set/Level -> Sync C2+C3 Completion"]
    S4 -->|Python / Java / C++| S5{"5. Two-Stage Unlock Check"}
    S5 -->|Locked| S5a["Stage 1 Trial: 1 Random C Level 3 Coding Question -> Pass All Test Cases -> Unlock Level 1 Set 1 Q1"]
    S5a --> S5b["Stage 2 Full Unlock: Complete C Level 2 + C Level 3 OR Admin Per-Student / Global Manual Unlock"]
    S5 -->|Trial Only| S5c["Access Level 1 Set 1 Q1 Only"]
    S5 -->|Full Unlocked| S6["6. Course Video Lesson (In-Portal Embed) + Multi-Set Coding Assessment"]
    S4 -->|IPR| S4c["Patent Search Assessment & Auto/Admin-Verified Review"]
    S4 -->|Linux Videos| S4d["5 Ordered Linux Videos (Watch Lesson In-Portal + Mark Watched Synced to Study Planner)"]
    S6 --> S7["7. Run / Submit Code via JSCPP (C) or Sandboxed Worker (Python/Java/C++)"]
    S7 -->|All Test Cases Pass >= 90%| S8["8. Unlock Next Set / Level + Save Persistently"]
    S3 --> S9["9. Open Study Planner"]
    S9 --> S9a{"Show Schedule ON or OFF?"}
    S9a -->|ON| S9b["View Overview + Live Progress + Timetables + Admin Published Schedule + Tasks + Linux Videos"]
    S9a -->|OFF| S9c["Schedule Hidden (Notice Shown, Data Preserved) + Overview, Tasks & Linux Videos Remain Accessible"]
    S8 --> S10["10. Topbar / Browser Back (popstate) or Logout -> Redirect cleanly"]
```

### Detailed Student Journey

1. **Portal Landing (`/#/`)**: Loads `"Welcome to the Growth Vision Skill Portal"` (`Learn. Practice. Improve. Achieve.`) with clean vertical footer (`Developed by Vivin` above `🔒 Admin Settings`).
2. **Authentication**:
   - **Login**: Validates registered email & scrypt password hash, sets `HttpOnly` session cookie, records student login timestamp (`Asia/Kolkata`) into `loginActivity`.
   - **Create Account**: Validates full name, email, password, stores scrypt hash, creates `registrationNotifications` entry for Admin, auto-logs in student.
   - **Forgot Password**: Validates registered email + backend Security Word (`bitsathy`) + new password match with rate limiting and generic non-enumerating errors.
3. **Student Dashboard (`/#/dashboard`)**:
   - Displays **Live IST Greeting** (`5:00 AM–11:59 AM`: `Good Morning`; `12:00 PM–4:59 PM`: `Good Afternoon`; `5:00 PM–4:59 AM`: `Good Evening` — never `Good Night`), Student Full Name, and 1-second updating `Asia/Kolkata` date/time clock.
   - Displays preserved **6-Card Course Grid**: Aptitude, C Programming, C++, Python, IPR, Java.
   - Displays **Linux Videos** grid directly below with all 5 verified videos in exact order + watch progress.
   - Mobile (`<768px`) restricts view cleanly to Dashboard, Aptitude Portal, Study Planner & Linux Videos.
4. **Course Progression & Two-Stage Programming Unlock**:
   - **Stage 1 Trial**: Passing 1 randomly assigned C Level 3 question unlocks `Level 1 · Set 1 · Question 1` across Python, Java, and C++ persistently.
   - **Stage 2 Full Unlock**: Completing all sets in C Level 2 & Level 3 (or Admin manual unlock global/per-student) unlocks all sets and sequential levels.
5. **In-Portal Videos & Aptitude Gating**:
   - Python/C/Java/C++ and Linux video cards launch in-portal YouTube embeds (`Watch Video Lesson ▶` / `Watch Lesson ▶`) with no external YouTube clutter link.
   - Aptitude **Practice Video MCQs** button renders **only** when the video is marked `approved` and has `questionCount > 0`.
6. **Study Planner & Schedule Visibility**:
   - Respects Admin `Show Schedule: ON/OFF` dynamically while preserving saved timetables/tasks even when OFF.

---

## 2. Admin Flow (Steps 1 → 10)

```mermaid
flowchart TD
    A1["1. Click '🔒 Admin Settings' Below 'Developed by Vivin'"] --> A2["2. Dark Blue/Black & Amber Admin Lock Screen (#/adminlock)"]
    A2 -->|Enter Wrong Password| A2a["401 Unauthorized -> Inline Error Shown (Portal Remains Locked)"]
    A2 -->|Enter Valid ADMIN_PASSWORD| A3["3. POST /api/ipr/admin/login -> Bearer Token Issued -> Redirect to Portal Admin (#/ipradmin)"]
    A3 --> A4["4. Tab 1: Admin Settings"]
    A4 --> A4a["Toggle Python / Java / C++ Manual Unlocks Independently (POST /api/admin/settings)"]
    A4 --> A4b["Toggle Show Schedule ON / OFF Without Deleting Saved Data (POST /api/admin/settings)"]
    A3 --> A5["5. Tab 2: Schedule Editor"]
    A5 --> A5a["Edit Start/End Dates, Priorities, Time Slots, Admin Subject Tasks"]
    A5a -->|Save Changes| A5b["POST /api/admin/schedule (publish: false)"]
    A5a -->|Publish Schedule| A5c["POST /api/admin/schedule (publish: true) -> Visible on Student Study Planner when ON"]
    A3 --> A6["6. Tab 3: Videos & Resources"]
    A6 --> A6a["Override Primary Course Video Titles/URLs OR Add/Remove Custom Videos & Resource Links (/api/admin/content)"]
    A3 --> A7["7. Tab 4: Students & Activity"]
    A7 --> A7a["View New Student Registration Notifications (IST)"]
    A7 --> A7b["View Recent Successful Student Login Activity (IST, No Hashes/Visitor Counts)"]
    A7 --> A7c["Grant/Revoke Per-Student Python / Java / C++ Access (POST /api/admin/student-access)"]
    A3 --> A8["8. Tab 5: IPR Review"]
    A8 --> A8a["Review Unverified IPR Submissions & Answer Keys"]
    A3 --> A9["9. Tab 6: Aptitude Video MCQs"]
    A9 --> A9a["Audit YouTube Metadata, Save Verified Transcripts, Generate/Edit/Publish 30 MCQs"]
    A3 --> A10["10. Click 'Lock Admin' or Back to Dashboard -> POST /api/ipr/admin/logout"]
```

---

## 3. Feature & Functionality Status Matrix

| Feature / Area | Conditional Rule / Scope | Current Status | Notes / Observed Limitations |
|---|---|---|---|
| **Footer Layout & Admin Lock Entry** | `Developed by Vivin` above `🔒 Admin Settings`; opens dark lock screen | **Implemented** | Owner photo displays `assets/images/vivin-owner.jpg` if placed on disk, otherwise shows honest fallback notice inside modal. |
| **Branding & `Asia/Kolkata` Live Welcome** | Growth Vision title + tagline; `Good Morning` / `Good Afternoon` / `Good Evening` + live IST clock | **Implemented** | Zero occurrences of `"Great"` or `"Good Night"`. |
| **Auth, Registration & `bitsathy` Forgot Password** | Scrypt hashes, `HttpOnly` sessions, rate-limited reset via security word | **Implemented** | Uses local JSON store (`auth-store.json`) with configurable persistent directory. |
| **Admin Registration & Login Notifications** | Shows new registrations & recent successful logins in IST | **Implemented** | Excludes passwords, hashes, and public visitor statistics. |
| **Global & Per-Student Course Unlock Toggles** | Independent Python, Java, C++ overrides alongside C2+C3/Trial rules | **Implemented** | Changes reflect cleanly on reload/sync without resetting student progress. |
| **Admin Show Schedule ON/OFF & Publish Schedule** | Hides schedule when OFF while preserving data; publishes edits to students | **Implemented** | Backed by `portal-store.json` + `planner-store.json`. |
| **Admin Video & Resource Management** | Override primary course video title/URL; add/remove videos & resource links | **Implemented** | Persisted in `portal-store.json` `managedContent`. |
| **6-Card Dashboard + Linux 5-Video Grid** | Original 6 cards intact; 5 ordered Linux videos (`YHFzr-akOas`, `rFwdniyo0CM`, `xWF38MY3y6o`, `t9Mw-zrXSao`, `19WOD84JFxA`) | **Implemented** | Watch tracking synced with Study Planner `linuxWatched`. |
| **Aptitude 14 Levels (700 MCQs) & Video MCQ Gating** | 50 MCQs/level; Practice Video MCQs shown only if approved & > 0 Qs | **Implemented** | Unapproved/unseeded videos keep Practice MCQs hidden so no empty page opens. |
| **C Programming Runtime (Levels 1–6)** | Client JSCPP execution sandbox | **Implemented** | Works in browser via bundled JSCPP (`gcc` native compiler not installed on host). |
| **Python / Java / C++ Coding Runtimes** | Sandboxed backend Node Worker (`lang-runner.js` / `lang-worker.js`) | **Partially Implemented** | Host lacks native `python`, `java`, `javac`, `gcc`, `g++`. Python/Java/C++ Level 1–5 execute in JS sandbox (`cpp5` Sets 4–5 References & `cpp6`–`cpp10` OOP/File/Exception levels are blocked by JSCPP parser limits). |
| **Machine Learning / Deep Learning / Data Science Courses** | Requires Python Level 3 -> L1, then L1 -> L2 (no Java L3 req) in Study Planner | **Partially Implemented** | Tracked inside Study Planner external curriculum tracker (interactive coding judge tracks are not built for ML/DL/DS). |
| **UI Back Navigation & Browser History (`popstate`)** | In-app `← Back` + hardware/browser back support | **Implemented** | Clean history stack across views. |
| **PWA Installation & Offline Manifest** | `manifest.json`, `sw.js`, `192x192` & `512x512` icons | **Implemented** | Serves static assets over HTTP/HTTPS; live API calls require active Node backend. |

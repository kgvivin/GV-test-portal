# GV Skill Portal (Growth Vision) – Complete End-to-End Flowchart & Feature Status

**Updated:** Thursday, 3 December 2026 · 7:20 PM IST (`Asia/Kolkata`)  
**Branding:** `GV Skill Portal` (**Growth Vision**) — *"Learn. Practice. Improve. Achieve."*  
**Theme Palette:** Black, White & Existing Lavender (`#8f72ff` / `#5b3fd9` / `#b49eff`)

---

## 1. Student Flow (Steps 1 → 10)

```mermaid
flowchart TD
    S1["1. Open GV Skill Portal (http://localhost:3001)"] --> S2{"2. Auth Screen: Login / Create Account / Forgot Password"}
    S2 -->|Create Account| S2a["POST /api/auth/register (scrypt hash + registrationNotification + HttpOnly Cookie)"]
    S2 -->|Login| S2b["POST /api/auth/login (scrypt verify + loginActivity IST log + HttpOnly Cookie)"]
    S2 -->|Forgot Password| S2c["POST /api/auth/forgot-password (Security Word: bitsathy, rate-limited)"]
    S2a --> S3
    S2b --> S3
    S2c --> S2
    S3["3. Student Dashboard: Live Asia/Kolkata Greeting + Clock, 6-Card Course Grid + Clickable Linux Videos Card + Placement Package Goal"] --> S4{"4. Select Track"}
    S4 -->|Aptitude| S4a["14 Levels (1A-1N) -> Watch Topic Videos -> Verified Practice MCQs (only if approved) -> Unlock 50-MCQ Level Assessment"]
    S4 -->|C Programming| S4b["Levels 1-6 -> Complete Set -> Auto Unlock Next Set/Level -> Sync C2+C3 Completion"]
    S4 -->|Python / Java / C++| S5{"5. Two-Stage Unlock Check"}
    S5 -->|Locked| S5a["Stage 1 Trial (Lavender Card): 1 Random C Level 3 Coding Question -> Pass All Test Cases -> Unlock Level 1 Set 1 Q1"]
    S5a --> S5b["Stage 2 Full Unlock: Complete C Level 2 + C Level 3 OR Admin Global / Per-Student Manual Unlock"]
    S5 -->|Trial Only| S5c["Access Level 1 Set 1 Q1 Only"]
    S5 -->|Full Unlocked| S6["6. Course Video Lesson (In-Portal Embed) + Multi-Set Coding Assessment"]
    S4 -->|IPR| S4c["Patent Search Assessment & Auto/Admin-Verified Review"]
    S4 -->|Linux Videos Card| S4d["Dedicated Linux Videos Page -> 5 Ordered Videos (In-Portal Playback + Preserved URLs + Watch Tracking)"]
    S6 --> S7["7. Run / Submit Code via JSCPP (C) or Sandboxed Worker (Python/Java/C++)"]
    S7 -->|All Test Cases Pass >= 90%| S8["8. Unlock Next Set / Level + Save Persistently"]
    S3 --> S9["9. Choose & Save Preferred Placement Package Goal (Regular 5-7 LPA / Dream Placement / Custom)"]
    S8 --> S10["10. Topbar / Browser Back (popstate) or Logout"]
```

---

## 2. Admin Flow

```mermaid
flowchart TD
    A1["1. Click '🔒 Admin Settings' Below 'Developed by Vivin'"] --> A2["2. Black / White / Lavender Admin Lock Screen (#/adminlock)"]
    A2 -->|Wrong Password| A2a["401 Unauthorized -> Inline Error Shown"]
    A2 -->|Valid ADMIN_PASSWORD| A3["3. POST /api/ipr/admin/login -> Bearer Token Issued -> Protected Admin Panel (#/ipradmin)"]
    A3 --> A4["Tab 1: Admin Settings -> Independent Python / Java / C++ Manual Unlocks"]
    A3 --> A5["Tab 2: Videos & Resources -> Override Course Videos / Add & Remove Videos & Links"]
    A3 --> A6["Tab 3: Students & Activity -> Registration Notifications (IST), Login Activity (IST), Per-Student Unlocks"]
    A3 --> A7["Tab 4: IPR Review -> Verify Unverified Patent Search Fields"]
    A3 --> A8["Tab 5: Aptitude Video MCQs -> Audit Metadata, Upload Transcript Notes, Publish MCQs"]
```

---

## 3. Feature Status Matrix

| Feature / Area | Current Status | Notes |
|---|---|---|
| **Footer Vertical Layout & Admin Lock Screen** | **Implemented** | `Developed by Vivin` above `🔒 Admin Settings`; Lock Screen themed consistently in Black, White & Lavender. |
| **Branding & Live `Asia/Kolkata` Greeting** | **Implemented** | Growth Vision heading & tagline + live IST greeting (`Good Morning` / `Good Afternoon` / `Good Evening`). |
| **Placement Package Goal Selector** | **Implemented** | Preserved per-student choice (`Regular Placement Package – 5 to 7 LPA`, `Dream Placement`, `Super Dream`, Custom). |
| **Clickable Linux Videos Card -> Dedicated Page** | **Implemented** | Appears directly below 6-course grid on desktop & mobile; displays all 5 videos in exact order with in-portal playback. |
| **Python Stage 1 Trial Styling** | **Implemented** | Uses existing portal lavender styling; yellow/gold accents removed across the portal. |
| **Study Schedule & Study Planner** | **Removed** | All scheduling, daily targets, timetables, holidays, and Admin schedule toggles removed per owner specification. |
| **Python / Java / C++ Runtimes** | **Partially Implemented** | Sandboxed execution via Node Worker (`lang-runner.js`); native compilers (`python`, `java`, `gcc`, `g++`) not installed on host. |

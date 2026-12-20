# GV Skill Portal

**GV Skill Portal** (Growth Vision) is a personal learning and assessment portal featuring **7 core courses**:
- **Aptitude**: 14 structured levels (1A–1N) with video lessons, 50-question randomized practice tests, and topic MCQs.
- **C Programming, C++, Python, Java**: Multi-level programming assessments with real code execution, compiler diagnostics, and test case validation.
- **Linux**: Command line & administration video lessons (unlocked after C Level 3 or Admin unlock).
- **Data Structures & Algorithms (DSA)**: 8 structured coding levels with video lessons and programming challenges.

---

## Getting Started

### Option 1: Run with Local Node.js Server (Recommended)
Start the server cleanly on default port `3001` (or set `$env:PORT=<port>`):
```powershell
cd "C:\Users\Vivin K G\G V Test portal\GV-test-portal"
npm start
```
> Keep the terminal window open while using the portal, as closing the terminal stops the local Node.js server.

Then open **http://localhost:3001** (or `http://localhost:PORT`) in Chrome or Edge. Firebase Google Sign-In and backend APIs require running via the Node.js HTTP/HTTPS server rather than `file://`.

### Google OAuth / Firebase Authorized Origins & Redirect URIs
- **Firebase Auth Domain**: `gv-skill-portal.firebaseapp.com`
- **OAuth Redirect URI**: `https://gv-skill-portal.firebaseapp.com/__/auth/handler`
- **Authorized Domains (Firebase Console -> Authentication -> Settings -> Authorized domains)**: `localhost`, `127.0.0.1`, and your Vercel production domain (e.g., `gv-test-portal.vercel.app`).

---

## Authentication & Production Environment Variables
- **Student Sign-In**: Uses Firebase Authentication (**Continue with Google**) restricted strictly to verified institutional **`@bitsathy.ac.in`** accounts, with per-UID cloud sync in Cloud Firestore (`firestore.rules`).
- **Admin Login**: Authenticates via Admin Username + salted `scrypt` password hash verified on the backend (`POST /api/auth/admin-login`), issuing `HttpOnly` server-backed session cookies.
- **Initialize / Reset Admin Password**: `npm run admin:setup -- --username <admin-username> --password <new-password>`

### Required Vercel Environment Variables (`vercel.json`)
- `NODE_ENV`: `production`
- `DATABASE_URL`: PostgreSQL connection string (Neon / Managed Postgres on Vercel)
- `FIREBASE_PROJECT_ID`: `gv-skill-portal`
- `ADMIN_USERNAME`: Configured administrator username
- `ADMIN_PASSWORD_HASH`: Salted `scrypt` hash for administrator authentication (or `ADMIN_PASSWORD`)
- `SESSION_SECRET`: Random session secret in Vercel Environment Variables
- `YOUTUBE_API_KEY`: YouTube Data API v3 key (required for Aptitude playlist metadata retrieval)
- `OCR_API_KEY` / `OCR_API_URL` (optional): External OCR service for image-only scanned PDFs in Admin PDF Question Import

> Ensure your Vercel deployment domain (for example, `gv-test-portal.vercel.app`) is listed under **Firebase Console -> Authentication -> Settings -> Authorized domains**, and Firestore rules from `firestore.rules` are deployed (`firebase deploy --only firestore:rules`).

---

## Project Structure
- [`index.html`](index.html) - Single-page application UI, assessment runners, Firebase login, and Admin Panel.
- [`server.js`](server.js) - HTTP server routing API endpoints, static assets, COOP/security headers, and sensitive-path blocks.
- [`auth-backend.js`](auth-backend.js) - Firebase ID token RS256 verifier, `@bitsathy.ac.in` policy enforcement, and Admin Username authentication.
- [`central-db.js`](central-db.js) - Unified SQLite (local) and PostgreSQL (`DATABASE_URL` on Vercel) persistence layer.
- [`vercel.json`](vercel.json) - Vercel deployment routing, COOP headers, and serverless bundle config.
- [`package.json`](package.json) - Node.js project configuration (`node server.js`) and dependencies.

---
*Developed by Vivin K.G.*


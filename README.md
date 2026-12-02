# GV Skill Portal

**GV Skill Portal** is an online learning, examination, and assessment portal featuring:
- **C Level 2 Assessment**: 56 comprehensive programming questions with in-browser compilation & execution using JSCPP, public/hidden test cases, custom input runner, code editor with syntax autocompletion and bracket matching, timer, score calculation, and level unlocking.
- **C Level 3 Assessment (Arrays)**: 52 array algorithm challenges with automated test case evaluation.
- **IPR Patent Search Assessment**: Multi-section patent search assessment (Sections A–E) referencing Google Patents, Espacenet, and WIPO PATENTSCOPE, with question generators and response saving.

---

## Getting Started

### Option 1: Open Directly in Any Browser
You can open [index.html](file:///c:/Users/Vivin%20K%20G/G%20V%20Test%20portal/index.html) directly in any modern web browser (Chrome, Edge, Firefox, Brave, Safari).

### Option 2: Run with Local Node.js Server
Start the built-in HTTP server on port `3001`:
```powershell
cd "C:\Users\Vivin K G\G V Test portal\GV-test-portal"
$env:PORT=3001
npm start
```
> Keep the terminal window open while using the portal, as closing the terminal stops the local Node.js server.

Then navigate to:
**http://localhost:3001/#/dashboard**

All local server URLs for this setup use port **3001** (for example, `http://localhost:3001`).

---

## Authentication
- **User Email**: `vivinkg@email.com`
- Sessions and progress are automatically saved to `localStorage` under `gvp_vivinkg@email.com`.

---

## Project Structure
- [`index.html`](file:///c:/Users/Vivin%20K%20G/G%20V%20Test%20portal/index.html) - Complete single-page application with styles, problem sets, test runners, and client state.
- [`server.js`](file:///c:/Users/Vivin%20K%20G/G%20V%20Test%20portal/server.js) - Lightweight zero-dependency HTTP server.
- [`package.json`](file:///c:/Users/Vivin%20K%20G/G%20V%20Test%20portal/package.json) - Node.js project configuration and scripts.

---
*Developed by Vivin*

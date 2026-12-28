# WS Portal – Full Audit, Upgrade & Verification Report

**Repository:** `kgvivin/GV-test-portal` (`main`)
**Date:** 2026-12-28

---

## 1. Summary of Completed Upgrades

### A. Code Editor Autocomplete & Specific Error Reporting
- **Autocomplete (`index.html`):**
  - Fixed `acc(it)` by defining `const end = it.end != null ? it.end : we;` so caret-scoped token replacement (`ta.setRangeText(t, start, end, "end")`) works reliably without `ReferenceError`.
  - Bound `mousedown` and `touchstart` with `e.preventDefault()` on `#pop` so blur never dismisses the suggestion popup before insertion, and added `skipAcOnce` so accepted suggestions stay closed cleanly.
  - Expanded `C_FN`, `PY_FN`, and `JAVA_FN` and merged live identifiers/tokens from the current editor buffer (`v = ta.value`) into `openP()` across C, C++, Python, Java, and SQL.
- **Specific Output / Error Panel (`assets/css/ws-brand.css`, `assets/js/dsa-ui.js`, `index.html`):**
  - Scoped `.ws-has-err` CSS hiding to `#out` only so `#diag-panel` and `#er` remain visible inside `.ws-out-box` / `#prac-out-pane`.
  - Simplified `renderStructuredDiagHtml(r, code, lang)` across C, C++, Python, Java, and SQL to display the exact error type, line/column, concise error message, and `Jump to Line N ↗` without verbose `explainDiagDetail` paragraphs or raw traceback dumps.
  - Added `errFallback` in `assets/js/dsa-ui.js` so failed runs never render a blank error box.

### B. Coding Workspace Layout & Finish Session
- **Top Bar (`index.html`, `assets/css/ws-brand.css`):**
  - Added `.ws-ex-prof-pill` on the left showing the active student profile, language + track label, and a **Finish Session** (`#ex-finish-btn`) button on the top-right corner that saves/flushes drafts and returns directly to that course's home screen without showing marks/scores.
- **Right Column:**
  - Placed the Output / Execution Result box directly under **Run Code** and **Submit Answer**.
  - Moved **Custom Testcase (STDIN)** into a collapsible `.ws-custom-tc-drawer` (`#ex-cin-toggle` + `#ex-cin-body`) that stays **closed by default** and opens only when toggled.

### C. Strict Run vs Submit & Testcase Visibility
- Removed `delete att.res[runQi]` and `$("rs").innerHTML = ""` from `run()` and `onEdit` in `rExam()` (`index.html`), and removed `delete SQL_LAB_STATE.submitByQ[targetId]` from `execSqlLab(false)`.
- Clicking **Run Code** never hides or mutates Sample/Hidden Testcase cards; only **Submit Answer** evaluates and updates Pass/Fail testcase states.

### D. Question Bank Audit & +10 Extra Tough Programs (320 Total)
- Audited all existing questions (`310` baseline -> `320` total, `0` errors) and replaced trivial starter problems in `C_L1`, `PY_L1`, `JAVA_L1`, and `CPP_L1` with edge-case-heavy problems + appended **10 extra tough programs** across `C2` (+3), `C3` (+3), `PY_L1` (+2), `JAVA_L1` (+1), and `CPP_L1` (+1):
  - Next Date & Calendar Validator (`DD/MM/YYYY`, leap years, 30/31-day boundaries, Dec->Jan rollover, invalid dates)
  - Single-Character Vowel vs Consonant Strict Validator (rejects multi-char, digits, symbols)
  - Temperature Converter With Absolute-Zero Guard (`C/F/K`, 2-decimal formatting)
  - Decimal Grade Evaluator (decimal boundaries + out-of-range rejection)
  - Shopping Mart Cart Billing (price, qty, discount %, GST %, rounding, negative/range checks)
  - Utility Electricity Slab Billing With Fixed Fee & 15% Surcharge
  - 5-Subject Marks, Decimal Percentage, Pass/Fail & Distinction Evaluator
  - Border Odd-Number Matrix Pattern (`1, 3, 5, 7, ...` perimeter, deterministic `(r+1)*(c+1)` interior) & Odd-Border Ring Sum

| Track | Count |
|---|---:|
| `c1` (hidden) | 10 |
| `c2` (C Level 2) | 59 |
| `c3` (C Level 3) | 55 |
| `c3b`, `c4`, `c5`, `c6` | 10, 10, 10, 6 |
| `py1`–`py6` | 12, 10, 10, 10, 10, 10 |
| `jv1`–`jv5` | 11, 10, 10, 10, 10 |
| `cpp1`–`cpp5` | 11, 10, 10, 10, 6 |
| **Total** | **320** |

### E. Strict Data & History Isolation (New Snippet vs Courses vs Code Library)
- Added isolated `/api/snippets`, `/api/snippets/save`, `/api/snippets/item`, and `/api/snippets/delete` endpoints in `code-library-backend.js` and `server.js` backed by `ws_new_snippets_<studentKey>` in `portal_meta`.
- Updated `rPractice()` in `index.html` to load and save strictly via `/api/snippets*`, preventing any leakage between New Snippet History, Course completions, and Code Library.

---

## 2. Verification Results

- **Syntax & Diff Checks:**
  - `node --check server.js` — PASS (exit 0)
  - `node --check code-library-backend.js` — PASS (exit 0)
  - `node --check sw.js` — PASS (exit 0)
  - `node --check assets/js/dsa-ui.js` — PASS (exit 0)
  - `vm.Script` on `index.html` — `MAIN_SCRIPT_OK`
  - `git diff --check` — PASS (exit 0)
- **Question Bank Validation (`question-bank.js`):** `TOTAL: 320 ERRS: 0`
- **Diagnostics Suite (`test_diagnostics.js`):** `7/7` suites passed
- **Multi-Language Suite (`test_all_languages.js`):** `13/13` passed
- **Backend Suite (`verify_ws_backend.js`):** `17/17` passed
- **Autocomplete & Run-Error E2E (`test_autocomplete_click.js`):** PASS (`0` runtime exceptions)
- **Full Desktop & Mobile UI E2E (`verify_ws_ui_e2e.js`):** `9/9` scenarios passed (`CONSOLE ERRORS: 0`, `PAGE ERRORS: 0`, `SERVER 5xx ERRORS: 0`)

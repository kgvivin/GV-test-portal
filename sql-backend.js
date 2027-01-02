const { DatabaseSync } = require('node:sqlite');
const { getAuthSession } = require('./auth-backend');
const { SQL_LEVEL_DEFS } = require('./sql-questions');
const Scoring = require('./assets/js/scoring');
const { saveSubmittedProgram } = require('./code-library-backend');

const QUESTION_MAP = new Map();
for (const lv of SQL_LEVEL_DEFS) {
  for (const q of lv.qs) {
    QUESTION_MAP.set(q.id, q);
  }
}

function registerSafeFunctions(db) {
  db.function('CALC_DISCOUNT', { deterministic: true }, (price, pct) => {
    const p = Number(price || 0);
    const d = Number(pct || 0);
    return p * (1 - d / 100);
  });
  db.function('SAFE_DIV', { deterministic: true }, (num, den) => {
    const a = Number(num || 0);
    const b = Number(den || 0);
    return b === 0 ? 0 : a / b;
  });
  db.function('MASK_EMAIL', { deterministic: true }, (email) => {
    const s = String(email == null ? '' : email);
    const at = s.indexOf('@');
    if (at <= 1) return '***' + (at >= 0 ? s.slice(at) : '');
    return s[0] + '***' + s.slice(at);
  });
  db.function('GRADE_LABEL', { deterministic: true }, (score) => {
    const n = Number(score || 0);
    if (n >= 90) return 'A';
    if (n >= 80) return 'B';
    if (n >= 70) return 'C';
    return 'D';
  });
}

function validateStudentSql(sql) {
  const s = String(sql || '').trim();
  if (!s) return 'SQL query cannot be empty.';
  if (s.length > 20000) return 'SQL script exceeds 20 KB size limit.';
  const stripped = s.replace(/'(?:''|[^'])*'/g, "''");
  if (/\b(ATTACH|DETACH)\b/i.test(stripped)) {
    return 'ATTACH/DETACH databases are disabled for security.';
  }
  if (/\bload_extension\s*\(/i.test(stripped)) {
    return 'Extension loading is disabled.';
  }
  if (/\bVACUUM\b/i.test(stripped)) {
    return 'VACUUM statements are not permitted.';
  }
  const pragmaMatches = stripped.matchAll(/\bPRAGMA\s+([a-zA-Z0-9_]+)/gi);
  for (const m of pragmaMatches) {
    const name = String(m[1] || '').toLowerCase();
    if (!['table_info', 'foreign_keys', 'index_list', 'index_info'].includes(name)) {
      return `PRAGMA ${m[1]} is restricted in the assessment sandbox.`;
    }
  }
  return null;
}

function splitTopLevelSql(sql) {
  const statements = [];
  let cur = '';
  let inSingle = false;
  let triggerDepth = 0;
  const s = String(sql || '');

  for (let i = 0; i < s.length; i++) {
    const ch = s[i];
    if (ch === "'" && !inSingle) {
      inSingle = true;
      cur += ch;
      continue;
    }
    if (ch === "'" && inSingle) {
      cur += ch;
      if (s[i + 1] === "'") {
        cur += s[++i];
      } else {
        inSingle = false;
      }
      continue;
    }
    if (!inSingle && ch === '-' && s[i + 1] === '-') {
      while (i < s.length && s[i] !== '\n') i++;
      cur += '\n';
      continue;
    }
    if (!inSingle) {
      const slice = s.slice(i);
      if (/^CREATE\s+(?:TEMP\s+|TEMPORARY\s+)?TRIGGER\b/i.test(slice)) {
        triggerDepth = 1;
      } else if (triggerDepth > 0 && /^END\s*;/i.test(slice)) {
        cur += slice.slice(0, slice.indexOf(';') + 1);
        i += slice.indexOf(';');
        statements.push(cur.trim());
        cur = '';
        triggerDepth = 0;
        continue;
      }
      if (ch === ';' && triggerDepth === 0) {
        if (cur.trim()) statements.push(cur.trim());
        cur = '';
        continue;
      }
    }
    cur += ch;
  }
  if (cur.trim()) statements.push(cur.trim());
  return statements;
}

function normalizeRows(rawRows) {
  if (!Array.isArray(rawRows) || !rawRows.length) return { columns: [], rows: [] };
  const columns = Object.keys(rawRows[0]);
  const rows = rawRows.slice(0, 200).map(r => columns.map(c => {
    const v = r[c];
    if (v === null || v === undefined) return null;
    if (typeof v === 'number') return Math.round(v * 10000) / 10000;
    if (typeof v === 'bigint') return Number(v);
    return String(v);
  }));
  return { columns, rows };
}

function runSelectInDb(db, sql) {
  const stmts = splitTopLevelSql(sql);
  if (!stmts.length) throw new Error('No executable SQL statement provided.');
  for (let i = 0; i < stmts.length - 1; i++) {
    db.exec(stmts[i] + ';');
  }
  const last = stmts[stmts.length - 1];
  const stmt = db.prepare(last);
  const colsMeta = stmt.columns ? stmt.columns().map(c => c.name) : [];
  const rawRows = stmt.all();
  const norm = normalizeRows(rawRows);
  return {
    columns: norm.columns.length ? norm.columns : colsMeta,
    rows: norm.rows
  };
}

function executeSingleCase(q, setupSql, candidateSql, isOracle = false) {
  const db = new DatabaseSync(':memory:');
  try {
    db.exec('PRAGMA foreign_keys = ON;');
    registerSafeFunctions(db);
    if (setupSql && setupSql.trim()) db.exec(setupSql);

    if (q.mode === 'select' || q.mode === 'query') {
      return { ok: true, ...runSelectInDb(db, candidateSql) };
    }

    // Script mode (DDL, DML, Triggers, Views, Indexes, Normalization, Transactions)
    db.exec(candidateSql);
    const out = runSelectInDb(db, q.verifySql);

    // Optional constraint / trigger error check
    if (q.checkErrorSql && !isOracle) {
      let threw = false;
      try {
        db.exec(q.checkErrorSql);
      } catch (_) {
        threw = true;
      }
      if (!threw) {
        return {
          ok: false,
          err: 'Constraint or trigger validation failed: invalid operation should have raised an error.',
          columns: out.columns,
          rows: out.rows
        };
      }
    }

    // Optional EXPLAIN QUERY PLAN index verification
    if (q.explainCheckSql && !isOracle) {
      const planRows = db.prepare('EXPLAIN QUERY PLAN ' + q.explainCheckSql).all();
      const details = planRows.map(r => String(r.detail || '')).join(' | ');
      if (!/INDEX/i.test(details)) {
        return {
          ok: false,
          err: `Query optimization check failed: index was not used cleanly (Query Plan: ${details}).`,
          columns: out.columns,
          rows: out.rows
        };
      }
    }

    return { ok: true, ...out };
  } catch (err) {
    const baseMsg = String(err && err.message ? err.message : err);
    const codeTag = (err && err.code) ? `${err.code}: ` : '';
    const detail = (err && err.errstr && !baseMsg.includes(err.errstr)) ? ` (${err.errstr})` : '';
    return { ok: false, err: `${codeTag}${baseMsg}${detail}`, columns: [], rows: [] };
  } finally {
    try { db.close(); } catch (_) { }
  }
}

function tablesMatch(actual, expected, ordered = true) {
  if (!actual || !expected || !actual.ok || !expected.ok) return false;
  if (actual.columns.length !== expected.columns.length) return false;
  for (let i = 0; i < actual.columns.length; i++) {
    if (String(actual.columns[i]).toLowerCase() !== String(expected.columns[i]).toLowerCase()) return false;
  }
  if (actual.rows.length !== expected.rows.length) return false;
  const encode = r => JSON.stringify(r);
  const aList = actual.rows.map(encode);
  const eList = expected.rows.map(encode);
  if (!ordered) {
    aList.sort();
    eList.sort();
  }
  for (let i = 0; i < aList.length; i++) {
    if (aList[i] !== eList[i]) return false;
  }
  return true;
}

function extractSampleTablesAndExpected(q) {
  const seed = q.datasets[0] || '';
  const sampleTables = [];
  const db = new DatabaseSync(':memory:');
  try {
    db.exec('PRAGMA foreign_keys = ON;');
    registerSafeFunctions(db);
    if (seed.trim()) db.exec(seed);
    const tbls = db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' ORDER BY rowid").all();
    for (const t of tbls) {
      const raw = db.prepare(`SELECT * FROM "${t.name.replace(/"/g, '""')}" LIMIT 12`).all();
      const norm = normalizeRows(raw);
      if (!norm.columns.length) {
        const cols = db.prepare(`PRAGMA table_info("${t.name.replace(/"/g, '""')}")`).all().map(c => c.name);
        norm.columns = cols;
      }
      sampleTables.push({ table: t.name, columns: norm.columns, rows: norm.rows });
    }
  } catch (_) { } finally {
    try { db.close(); } catch (_) { }
  }
  const exp = executeSingleCase(q, seed, q.oracleSql, true);
  return {
    sampleTables,
    expectedColumns: exp.columns || [],
    expectedRows: exp.rows || []
  };
}

const PUBLIC_SQL_LEVELS = SQL_LEVEL_DEFS.map(lv => ({
  cat: lv.cat,
  level: lv.level,
  name: lv.name,
  title: lv.title,
  topic: lv.topic,
  dialectNote: lv.dialectNote || '',
  prereqText: lv.prereqText,
  qs: lv.qs.map(q => {
    const ext = extractSampleTablesAndExpected(q);
    return {
      id: q.id,
      level: q.level,
      set: q.set,
      title: q.title,
      topic: q.topic,
      scenario: q.scenario,
      task: q.task,
      schemaDesc: q.schemaDesc,
      sampleDesc: q.sampleDesc,
      expectedDesc: q.expectedDesc,
      tpl: q.tpl,
      mode: q.mode,
      sampleTables: ext.sampleTables,
      expectedColumns: ext.expectedColumns,
      expectedRows: ext.expectedRows
    };
  })
}));

function readJsonBody(req, maxBytes = 64 * 1024) {
  return new Promise((resolve, reject) => {
    let raw = '';
    let sz = 0;
    req.on('data', c => {
      sz += c.length;
      if (sz > maxBytes) { reject(new Error('Request too large')); req.destroy(); return; }
      raw += c;
    });
    req.on('end', () => {
      try { resolve(raw ? JSON.parse(raw) : {}); } catch (_) { reject(new Error('Invalid JSON body')); }
    });
    req.on('error', reject);
  });
}

async function handleSqlRoute(req, reqUrl, res, sendJson) {
  const pathname = reqUrl.pathname;
  if (!pathname.startsWith('/api/sql/')) return false;
  if (pathname.startsWith('/api/sql/lab/')) {
    const { handleSqlLabRoute } = require('./sql-lab-level1');
    return await handleSqlLabRoute(req, reqUrl, res, sendJson);
  }

  if (req.method === 'GET' && pathname === '/api/sql/questions') {
    sendJson(res, 200, { ok: true, engine: 'SQLite 3.50.4 (node:sqlite isolated memory DB)', levels: PUBLIC_SQL_LEVELS });
    return true;
  }

  const sess = await getAuthSession(req);
  if (!sess) {
    sendJson(res, 401, { ok: false, code: 'AUTH_REQUIRED', err: 'Please log in to run or submit SQL queries.' });
    return true;
  }

  if (req.method === 'POST' && pathname === '/api/sql/practice') {
    let body;
    try { body = await readJsonBody(req); } catch (e) {
      sendJson(res, 400, { ok: false, err: e.message || 'Bad JSON' });
      return true;
    }
    const guardErr = validateStudentSql(body.code);
    if (guardErr) {
      sendJson(res, 200, { ok: false, err: guardErr, columns: [], rows: [], rowCount: 0 });
      return true;
    }
    let mdb = null;
    try {
      mdb = new DatabaseSync(':memory:');
      registerSafeFunctions(mdb);
      const stmts = String(body.code || '').split(';').map(s => s.trim()).filter(Boolean);
      let lastCols = [];
      let lastRows = [];
      for (const st of stmts) {
        const prepared = mdb.prepare(st);
        if (/^\s*(SELECT|WITH|PRAGMA|EXPLAIN)\b/i.test(st)) {
          const allRows = prepared.all();
          lastRows = Array.isArray(allRows) ? allRows.slice(0, 200) : [];
          lastCols = lastRows.length ? Object.keys(lastRows[0]) : [];
        } else {
          prepared.run();
          lastCols = ['Status'];
          lastRows = [{ Status: 'Statement executed' }];
        }
      }
      sendJson(res, 200, { ok: true, columns: lastCols, rows: lastRows, rowCount: lastRows.length });
    } catch (e) {
      sendJson(res, 200, { ok: false, err: String(e && e.message ? e.message : e), columns: [], rows: [], rowCount: 0 });
    } finally {
      try { if (mdb) mdb.close(); } catch (_) { }
    }
    return true;
  }

  if (req.method === 'POST' && (pathname === '/api/sql/run' || pathname === '/api/sql/test')) {
    let body;
    try { body = await readJsonBody(req); } catch (e) {
      sendJson(res, 400, { ok: false, err: e.message || 'Bad JSON' });
      return true;
    }
    const q = QUESTION_MAP.get(String(body.qId || ''));
    if (!q) {
      sendJson(res, 404, { ok: false, err: 'SQL question not found.' });
      return true;
    }
    const guardErr = validateStudentSql(body.code);
    if (guardErr) {
      const failHd = [false, false, false, false, false];
      const failEval = Scoring.evaluateQuestionSubmission({ hd: failHd, opOk: false });
      sendJson(res, 200, {
        ok: false,
        err: guardErr,
        columns: [],
        rows: [],
        op: [false],
        hd: failHd,
        hp: 0,
        passedCases: failEval.passedCases,
        totalCases: failEval.totalCases,
        marksPerTestCase: failEval.marksPerCase,
        maxScore: failEval.maxScore,
        score: failEval.score,
        status: failEval.status,
        completed: failEval.completed
      });
      return true;
    }

    if (pathname === '/api/sql/run') {
      const seed = q.datasets[0] || '';
      const act = executeSingleCase(q, seed, body.code, false);
      const exp = executeSingleCase(q, seed, q.oracleSql, true);
      const match = tablesMatch(act, exp, q.ordered !== false);
      sendJson(res, 200, {
        ok: act.ok,
        err: act.err || '',
        match,
        columns: act.columns || [],
        rows: act.rows || [],
        expectedColumns: exp.columns || [],
        expectedRows: exp.rows || []
      });
      return true;
    }

    // /api/sql/test: 1 sample open test case + 5 hidden test cases scored universally (10 marks per passed test case)
    const openSeed = q.datasets[0] || '';
    const openAct = executeSingleCase(q, openSeed, body.code, false);
    const openExp = executeSingleCase(q, openSeed, q.oracleSql, true);
    const opOk = tablesMatch(openAct, openExp, q.ordered !== false);

    const hd = [];
    let firstErr = openAct.ok ? '' : openAct.err;
    for (let i = 1; i <= 5; i++) {
      const s = q.datasets[i] || q.datasets[0] || '';
      const act = executeSingleCase(q, s, body.code, false);
      const exp = executeSingleCase(q, s, q.oracleSql, true);
      if (!act.ok && !firstErr) firstErr = act.err;
      hd.push(tablesMatch(act, exp, q.ordered !== false));
    }
    const qEval = Scoring.evaluateQuestionSubmission({ hd, opOk });
    const sampleCols = Array.isArray(openAct.columns) ? openAct.columns : [];
    const sampleRows = Array.isArray(openAct.rows) ? openAct.rows : [];
    const sqlOutSummary = openAct.ok
      ? (sampleCols.length
          ? `${sampleCols.join(' | ')}\n${sampleRows.slice(0, 10).map(r => (Array.isArray(r) ? r.join(' | ') : '')).join('\n')}`.trim()
          : '(Query executed, 0 columns)')
      : (openAct.err || firstErr || '');
    try {
      await saveSubmittedProgram(sess.uid || sess.email, {
        language: 'sql',
        programKey: q.id,
        courseLevel: `SQL Level ${q.level}`,
        programName: q.title,
        sourceCode: String(body.code || ''),
        latestOutput: sqlOutSummary
      });
    } catch (_) { }
    sendJson(res, 200, {
      ok: true,
      err: firstErr,
      op: [opOk],
      hd,
      hp: qEval.passedCases,
      passedCases: qEval.passedCases,
      totalCases: qEval.totalCases,
      marksPerTestCase: qEval.marksPerCase,
      maxScore: qEval.maxScore,
      score: qEval.score,
      status: qEval.status,
      completed: qEval.completed,
      columns: openAct.columns || [],
      rows: openAct.rows || [],
      expectedColumns: openExp.columns || [],
      expectedRows: openExp.rows || []
    });
    return true;
  }

  return false;
}

function evaluateSqlSet(questionResults) {
  return Scoring.evaluateAssessment(questionResults);
}

module.exports = {
  handleSqlRoute,
  executeSingleCase,
  tablesMatch,
  evaluateSqlSet,
  extractSampleTablesAndExpected,
  validateStudentSql,
  splitTopLevelSql,
  normalizeRows,
  registerSafeFunctions,
  PUBLIC_SQL_LEVELS,
  SQL_LEVEL_DEFS
};

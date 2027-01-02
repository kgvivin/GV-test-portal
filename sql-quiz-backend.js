'use strict';

const db = require('./central-db');
const { getAuthSession } = require('./auth-backend');

const SQL_QUIZ_BANK = [
  { id: 'sqz_1', level: 1, topic: 'DDL Commands', question: 'Which SQL command adds a new column to an existing table?', options: ['ADD COLUMN table_name', 'ALTER TABLE table_name ADD column_name datatype', 'INSERT COLUMN INTO table_name', 'UPDATE TABLE ADD column_name'], answerIndex: 1, explanation: 'ALTER TABLE ... ADD modifies an existing table definition to append a new column.' },
  { id: 'sqz_2', level: 1, topic: 'DML Commands', question: 'Which clause ensures an UPDATE statement modifies only targeted rows?', options: ['GROUP BY', 'HAVING', 'WHERE', 'ORDER BY'], answerIndex: 2, explanation: 'Without a WHERE clause, UPDATE modifies every row in the table.' },
  { id: 'sqz_3', level: 1, topic: 'DQL SELECT & DISTINCT', question: 'How do you retrieve unique department names from the Student table?', options: ['SELECT UNIQUE dept FROM Student;', 'SELECT DISTINCT dept FROM Student;', 'SELECT SINGLE dept FROM Student;', 'SELECT ONLY dept FROM Student;'], answerIndex: 1, explanation: 'SELECT DISTINCT removes duplicate values in the returned result set.' },
  { id: 'sqz_4', level: 2, topic: 'Primary & Foreign Keys', question: 'What does a FOREIGN KEY constraint enforce?', options: ['Automatic sorting of rows', 'Referential integrity between child and parent tables', 'Allows NULL values in primary key', 'Deletes duplicate columns'], answerIndex: 1, explanation: 'A FOREIGN KEY ensures child column values exist in the referenced parent primary/unique key.' },
  { id: 'sqz_5', level: 2, topic: 'Filtering & NULLs', question: 'Which predicate correctly tests whether a bonus column contains NULL?', options: ['bonus = NULL', 'bonus == NULL', 'bonus IS NULL', 'bonus IN (NULL)'], answerIndex: 2, explanation: 'SQL uses three-valued logic; NULL comparisons require IS NULL or IS NOT NULL.' },
  { id: 'sqz_6', level: 2, topic: 'Sorting & CASE', question: 'In SQL, which expression assigns conditional labels inside a SELECT query?', options: ['SWITCH ... END', 'CASE WHEN ... THEN ... ELSE ... END', 'IF ... ELIF ... ENDIF', 'MATCH ... CASE'], answerIndex: 1, explanation: 'Standard SQL uses CASE WHEN condition THEN result ELSE fallback END.' },
  { id: 'sqz_7', level: 3, topic: 'Aggregate Functions', question: 'How does COUNT(bonus) differ from COUNT(*)?', options: ['They always return the same value', 'COUNT(bonus) skips rows where bonus is NULL; COUNT(*) counts all rows', 'COUNT(*) ignores zeros', 'COUNT(bonus) sums numeric bonuses'], answerIndex: 1, explanation: 'COUNT(column) counts only non-NULL values, whereas COUNT(*) counts every row including NULLs.' },
  { id: 'sqz_8', level: 3, topic: 'GROUP BY & HAVING', question: 'Which clause filters groups created by GROUP BY based on aggregate conditions?', options: ['WHERE', 'HAVING', 'ORDER BY', 'LIMIT'], answerIndex: 1, explanation: 'WHERE filters individual rows before grouping; HAVING filters grouped aggregates after GROUP BY.' },
  { id: 'sqz_9', level: 4, topic: 'INNER vs LEFT JOIN', question: 'What does a LEFT JOIN return when a left-table row has no matching right-table row?', options: ['Omits the left row completely', 'Throws a foreign key error', 'Includes the left row with NULL values for right-table columns', 'Duplicates the last matched row'], answerIndex: 2, explanation: 'LEFT JOIN preserves all rows from the left table and fills unmatched right columns with NULL.' },
  { id: 'sqz_10', level: 4, topic: 'SELF JOIN', question: 'When querying an employees table containing id and manager_id, which join matches employees to their managers?', options: ['CROSS JOIN without condition', 'SELF JOIN joining employees e LEFT JOIN employees m ON e.manager_id = m.id', 'UNION ALL', 'FULL CHECK JOIN'], answerIndex: 1, explanation: 'A SELF JOIN aliases the same table twice to relate rows within one table.' },
  { id: 'sqz_11', level: 5, topic: 'Subqueries & EXISTS', question: 'Why is EXISTS often preferred over IN for correlated existence checks?', options: ['EXISTS modifies rows in place', 'EXISTS short-circuits as soon as the first matching row is found', 'IN cannot be used with SELECT', 'EXISTS requires no FROM clause'], answerIndex: 1, explanation: 'EXISTS evaluates to TRUE as soon as one matching subquery row exists and safely avoids NULL traps with NOT EXISTS.' },
  { id: 'sqz_12', level: 5, topic: 'Views & Indexes', question: 'What is the primary benefit of creating an index on a frequently filtered column?', options: ['Compresses VARCHAR strings to 1 byte', 'Speeds up SELECT/WHERE lookups at the cost of extra write/storage overhead', 'Prevents UPDATE statements', 'Automatically normalizes tables to 3NF'], answerIndex: 1, explanation: 'Indexes maintain fast B-tree lookup structures for WHERE/JOIN/ORDER BY predicates.' },
  { id: 'sqz_13', level: 6, topic: 'Triggers & Constraints', question: 'In SQLite/SQL triggers, when does a BEFORE INSERT trigger execute?', options: ['After rows are committed to disk', 'Immediately before a new row is inserted into the table', 'Only when SELECT runs', 'Only after DROP TABLE'], answerIndex: 1, explanation: 'BEFORE INSERT fires prior to row insertion, allowing validation via RAISE(ABORT, ...).' },
  { id: 'sqz_14', level: 6, topic: 'Error Handling', question: 'Which SQLite clause gracefully ignores duplicate key insertion conflicts without aborting?', options: ['ON CONFLICT IGNORE / INSERT OR IGNORE', 'CATCH DUP KEY', 'TRY INSERT', 'SKIP EXCEPTION'], answerIndex: 0, explanation: 'INSERT OR IGNORE / ON CONFLICT DO NOTHING prevents unique constraint errors from failing the statement.' },
  { id: 'sqz_15', level: 7, topic: 'DBMS Normalization (1NF-3NF)', question: 'Which normal form eliminates transitive dependencies of non-key attributes on candidate keys?', options: ['1NF (First Normal Form)', '2NF (Second Normal Form)', '3NF (Third Normal Form)', '0NF (Unnormalized)'], answerIndex: 2, explanation: '3NF requires 2NF plus no transitive dependency (non-prime attribute depending on another non-prime attribute).' },
  { id: 'sqz_16', level: 7, topic: 'ACID Transactions', question: 'Which statement saves all changes made inside an active SQL transaction permanently?', options: ['SAVE', 'COMMIT', 'ROLLBACK', 'RELEASE'], answerIndex: 1, explanation: 'COMMIT finalizes a transaction durably; ROLLBACK undoes uncommitted changes.' },
  { id: 'sqz_17', level: 8, topic: 'Composite Indexes & Views', question: 'Given a composite index ON orders(region, status), which query can best use the leading index column?', options: ['WHERE region = \'North\' AND status = \'PAID\'', 'WHERE SUBSTR(status, 2) = \'A\'', 'ORDER BY RANDOM()', 'SELECT COUNT(*) FROM customers'], answerIndex: 0, explanation: 'Composite indexes follow the leftmost prefix rule, so filtering on region (or region + status) uses the index.' },
  { id: 'sqz_18', level: 9, topic: 'String Formatting Functions', question: 'What does LOWER(SUBSTR(\'ThermalAlpha\', 1, 4)) return in SQL?', options: ['Ther', 'ther', 'THER', 'alph'], answerIndex: 1, explanation: 'SUBSTR(\'ThermalAlpha\', 1, 4) extracts \'Ther\' (1-based start), and LOWER converts it to \'ther\'.' }
];

function buildMergedQuizPool(customQuestions, levelFilter) {
  const pool = SQL_QUIZ_BANK.slice();
  for (const cq of (Array.isArray(customQuestions) ? customQuestions : [])) {
    if (!cq) continue;
    const course = String(cq.course || '').toLowerCase();
    if (course !== 'sql' && course !== 'dbms') continue;
    if (!Array.isArray(cq.options) || cq.options.length < 2) continue;
    let ansIdx = Number(cq.correctIndex);
    if (!Number.isInteger(ansIdx) || ansIdx < 0 || ansIdx >= cq.options.length) {
      const ca = String(cq.correctAnswer || cq.answer || '').trim();
      const hitIdx = cq.options.findIndex(o => String(o).trim().toLowerCase() === ca.toLowerCase());
      const letterIdx = ['A', 'B', 'C', 'D'].indexOf(ca.toUpperCase());
      ansIdx = hitIdx >= 0 ? hitIdx : (letterIdx >= 0 && letterIdx < cq.options.length ? letterIdx : 0);
    }
    pool.push({
      id: String(cq.id),
      level: Math.max(1, Number(cq.level || 1)),
      topic: String(cq.topic || (course === 'dbms' ? 'DBMS' : 'SQL Custom')),
      question: String(cq.description || cq.title || 'SQL Question'),
      options: cq.options.slice(0, 6).map(String),
      answerIndex: ansIdx,
      explanation: String(cq.explanation || 'Admin-imported SQL/DBMS MCQ question.')
    });
  }
  const lv = Number(levelFilter || 0);
  const filtered = lv >= 1 && lv <= 9 ? pool.filter(q => Number(q.level) === lv) : pool;
  return filtered.length ? filtered : pool;
}

function sanitizeQuizQuestion(q, idx) {
  return {
    id: q.id,
    num: idx + 1,
    level: q.level,
    topic: q.topic,
    question: q.question,
    options: Array.isArray(q.options) ? q.options.slice() : []
  };
}

async function handleSqlQuizRoute(req, reqUrl, res, sendJson, readJsonBody) {
  const pathname = reqUrl.pathname;
  if (!pathname.startsWith('/api/sql/lab/quiz')) return false;

  const sess = await getAuthSession(req);
  if (!sess) {
    sendJson(res, 401, { ok: false, code: 'AUTH_REQUIRED', err: 'Please log in to access SQL Quiz.' });
    return true;
  }
  const userKey = db.normalizeStorageKey(sess.uid || sess.username || sess.email);
  const existing = (await db.getPortalUser(userKey).catch(() => null)) || {};
  if (!existing.sqlLab || typeof existing.sqlLab !== 'object') existing.sqlLab = {};
  if (!existing.sqlLab.quiz || typeof existing.sqlLab.quiz !== 'object') {
    existing.sqlLab.quiz = { active: {}, results: {}, history: [] };
  }
  const quizStore = existing.sqlLab.quiz;
  if (!quizStore.active || typeof quizStore.active !== 'object') quizStore.active = {};
  if (!quizStore.results || typeof quizStore.results !== 'object') quizStore.results = {};
  if (!Array.isArray(quizStore.history)) quizStore.history = [];

  if (req.method === 'GET' && pathname === '/api/sql/lab/quiz/status') {
    const scope = String(reqUrl.searchParams.get('scope') || 'all').toLowerCase();
    const customQs = await db.listCustomQuestions().catch(() => []);
    const activeRaw = quizStore.active[scope];
    const active = activeRaw ? {
      attemptId: activeRaw.attemptId,
      scope,
      level: activeRaw.level,
      startedAt: activeRaw.startedAt,
      answers: activeRaw.answers || {},
      curIdx: Number(activeRaw.curIdx || 0),
      questions: (activeRaw.questionIds || []).map((id, i) => {
        const q = buildMergedQuizPool(customQs, activeRaw.level).find(x => x.id === id);
        return q ? sanitizeQuizQuestion(q, i) : null;
      }).filter(Boolean)
    } : null;

    sendJson(res, 200, {
      ok: true,
      scope,
      activeAttempt: active,
      results: quizStore.results,
      history: quizStore.history.slice(0, 20),
      totalBankCount: buildMergedQuizPool(customQs, 0).length
    });
    return true;
  }

  if (req.method === 'POST' && pathname === '/api/sql/lab/quiz/start') {
    let body = {};
    try { body = await readJsonBody(req); } catch (_) { body = {}; }
    const lv = Number(body.level || 0);
    const scope = (lv >= 1 && lv <= 9) ? ('level' + lv) : 'all';
    const restart = !!body.restart;
    const customQs = await db.listCustomQuestions().catch(() => []);
    const pool = buildMergedQuizPool(customQs, lv);

    if (!restart && quizStore.active[scope] && Array.isArray(quizStore.active[scope].questionIds) && quizStore.active[scope].questionIds.length) {
      const att = quizStore.active[scope];
      const qsOut = att.questionIds.map((id, i) => {
        const q = pool.find(x => x.id === id);
        return q ? sanitizeQuizQuestion(q, i) : null;
      }).filter(Boolean);
      sendJson(res, 200, {
        ok: true,
        resumed: true,
        attempt: { attemptId: att.attemptId, scope, level: lv, startedAt: att.startedAt, answers: att.answers || {}, curIdx: Number(att.curIdx || 0), questions: qsOut }
      });
      return true;
    }

    const attempt = {
      attemptId: 'sqz_' + Date.now() + '_' + Math.random().toString(36).slice(2, 7),
      scope,
      level: lv,
      startedAt: Date.now(),
      curIdx: 0,
      answers: {},
      questionIds: pool.map(q => q.id)
    };
    quizStore.active[scope] = attempt;
    await db.savePortalUser(userKey, existing);
    sendJson(res, 200, {
      ok: true,
      resumed: false,
      attempt: {
        attemptId: attempt.attemptId,
        scope,
        level: lv,
        startedAt: attempt.startedAt,
        answers: {},
        curIdx: 0,
        questions: pool.map(sanitizeQuizQuestion)
      }
    });
    return true;
  }

  if (req.method === 'POST' && pathname === '/api/sql/lab/quiz/answer') {
    let body = {};
    try { body = await readJsonBody(req); } catch (e) {
      sendJson(res, 400, { ok: false, err: e.message || 'Bad JSON' });
      return true;
    }
    const scope = String(body.scope || 'all').toLowerCase();
    const att = quizStore.active[scope];
    if (!att || (body.attemptId && att.attemptId !== body.attemptId)) {
      sendJson(res, 409, { ok: false, err: 'No active SQL Quiz attempt found.' });
      return true;
    }
    const qId = String(body.qId || '').trim();
    if (qId && att.questionIds.includes(qId)) {
      if (body.selectedIndex === null || body.selectedIndex === undefined || body.selectedIndex === '') {
        delete att.answers[qId];
      } else {
        const idx = Number(body.selectedIndex);
        if (!Number.isInteger(idx) || idx < 0 || idx > 5) {
          sendJson(res, 400, { ok: false, err: 'Invalid option index.' });
          return true;
        }
        att.answers[qId] = idx;
      }
    }
    if (body.curIdx != null && Number.isInteger(Number(body.curIdx))) {
      att.curIdx = Math.max(0, Number(body.curIdx));
    }
    await db.savePortalUser(userKey, existing);
    sendJson(res, 200, { ok: true, answers: att.answers, curIdx: att.curIdx });
    return true;
  }

  if (req.method === 'POST' && pathname === '/api/sql/lab/quiz/submit') {
    let body = {};
    try { body = await readJsonBody(req); } catch (e) {
      sendJson(res, 400, { ok: false, err: e.message || 'Bad JSON' });
      return true;
    }
    const scope = String(body.scope || 'all').toLowerCase();
    const att = quizStore.active[scope];
    if (!att || (body.attemptId && att.attemptId !== body.attemptId)) {
      const prior = quizStore.history.find(h => h && h.attemptId === body.attemptId);
      if (prior) {
        sendJson(res, 200, { ok: true, duplicate: true, result: prior, results: quizStore.results, history: quizStore.history.slice(0, 20) });
        return true;
      }
      sendJson(res, 409, { ok: false, err: 'Active SQL Quiz attempt not found or already submitted.' });
      return true;
    }

    const customQs = await db.listCustomQuestions().catch(() => []);
    const pool = buildMergedQuizPool(customQs, att.level);
    const mergedAnswers = Object.assign({}, att.answers || {}, (body.answers && typeof body.answers === 'object') ? body.answers : {});

    let correctCount = 0;
    let answeredCount = 0;
    const review = att.questionIds.map((id, i) => {
      const q = pool.find(x => x.id === id);
      if (!q) return null;
      const sel = (mergedAnswers[id] !== undefined && mergedAnswers[id] !== null) ? Number(mergedAnswers[id]) : null;
      if (sel !== null && Number.isInteger(sel)) answeredCount++;
      const isCorrect = sel !== null && sel === q.answerIndex;
      if (isCorrect) correctCount++;
      return {
        num: i + 1,
        id: q.id,
        level: q.level,
        topic: q.topic,
        question: q.question,
        options: q.options,
        selectedIndex: sel,
        selectedOption: (sel !== null && q.options[sel]) ? q.options[sel] : null,
        correctIndex: q.answerIndex,
        correctOption: q.options[q.answerIndex] || '',
        isCorrect,
        explanation: q.explanation || ''
      };
    }).filter(Boolean);

    const totalQuestions = review.length;
    const pct = totalQuestions > 0 ? Math.round((correctCount / totalQuestions) * 1000) / 10 : 0;
    const passed = pct >= 60;
    const resultRecord = {
      attemptId: att.attemptId,
      scope,
      level: att.level,
      totalQuestions,
      answeredCount,
      correctCount,
      incorrectCount: Math.max(0, totalQuestions - correctCount),
      score: correctCount,
      maxScore: totalQuestions,
      pct,
      passed,
      status: passed ? 'PASS' : 'NEEDS REVIEW',
      submittedAt: Date.now(),
      review
    };

    delete quizStore.active[scope];
    quizStore.results[scope] = {
      score: correctCount,
      maxScore: totalQuestions,
      pct,
      passed,
      submittedAt: resultRecord.submittedAt
    };
    quizStore.history.unshift(resultRecord);
    quizStore.history = quizStore.history.slice(0, 20);
    await db.savePortalUser(userKey, existing);

    sendJson(res, 200, {
      ok: true,
      result: resultRecord,
      results: quizStore.results,
      history: quizStore.history.slice(0, 20)
    });
    return true;
  }

  return false;
}

module.exports = {
  SQL_QUIZ_BANK,
  handleSqlQuizRoute
};

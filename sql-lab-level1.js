const { DatabaseSync } = require('node:sqlite');
const { validateStudentSql, splitTopLevelSql, normalizeRows } = require('./sql-backend');
const { saveSubmittedProgram } = require('./code-library-backend');
const { getAuthSession } = require('./auth-backend');
const db = require('./central-db');

const SQL_L1_SET1_DATA = {
  course: 'SQL',
  level: 1,
  levelTitle: 'Level 1 – SQL Foundations',
  sets: [
    {
      setNumber: 1,
      title: 'Set 1 – CREATE TABLE, DDL & DML Commands',
      active: true,
      maxMarks: 40,
      marksPerQuestion: 10,
      sections: [
        {
          id: 'sec1',
          number: 1,
          title: 'Section 1 – CREATE TABLE',
          description: 'Design normalized tables with PRIMARY KEY, NOT NULL, and UNIQUE constraints.',
          questionIds: ['sql_l1_s1_q1', 'sql_l1_s1_q2']
        },
        {
          id: 'sec2',
          number: 2,
          title: 'Section 2 – DDL Commands',
          description: 'Alter existing table structures using ADD, MODIFY COLUMN, and RENAME COLUMN.',
          questionIds: ['sql_l1_s1_q3']
        },
        {
          id: 'sec3',
          number: 3,
          title: 'Section 3 – DML Commands',
          description: 'Insert, update, and delete employee records safely using primary keys.',
          questionIds: ['sql_l1_s1_q4']
        }
      ]
    },
    { setNumber: 2, title: 'Set 2 – SELECT, WHERE & Filtering (Coming Soon)', active: false, maxMarks: 40, sections: [] },
    { setNumber: 3, title: 'Set 3 – Constraints & Foreign Keys (Coming Soon)', active: false, maxMarks: 40, sections: [] },
    { setNumber: 4, title: 'Set 4 – Aggregate Functions & GROUP BY (Coming Soon)', active: false, maxMarks: 40, sections: [] },
    { setNumber: 5, title: 'Set 5 – JOINs & Subqueries (Coming Soon)', active: false, maxMarks: 40, sections: [] }
  ]
};

const QUESTIONS = [
  {
    id: 'sql_l1_s1_q1',
    level: 1,
    set: 1,
    sectionId: 'sec1',
    sectionNumber: 1,
    sectionTitle: 'Section 1 – CREATE TABLE',
    questionNumber: 1,
    marks: 10,
    title: 'CREATE STUDENT TABLE',
    problem: 'Create a table named Student with the following columns:\n\nstudent_id INT PRIMARY KEY\nname VARCHAR(50) NOT NULL\ndepartment VARCHAR(30)\nemail VARCHAR(100) UNIQUE',
    expectedTask: 'Write the SQL CREATE TABLE statement.',
    commands: ['CREATE TABLE', 'PRIMARY KEY', 'NOT NULL', 'UNIQUE'],
    schemaDesc: 'Empty database (no pre-existing tables).',
    openTestDesc: 'Verifies Student table exists with student_id (PRIMARY KEY), name (NOT NULL), department, and email (UNIQUE), and accepts a valid record.',
    tpl: 'CREATE TABLE Student (\n  \n);',
    openSetupSql: '',
    hiddenSetupSql: '',
    evaluate(mdb, isHidden) {
      const cols = mdb.prepare("PRAGMA table_info('Student')").all();
      if (!cols.length) return { passed: false, message: 'Table Student was not created.' };
      const byName = Object.fromEntries(cols.map(c => [String(c.name).toLowerCase(), c]));
      const reqCols = ['student_id', 'name', 'department', 'email'];
      for (const rc of reqCols) {
        if (!byName[rc]) return { passed: false, message: `Missing column "${rc}" in Student table.` };
      }
      if (Number(byName.student_id.pk) !== 1) return { passed: false, message: 'student_id must be PRIMARY KEY.' };
      if (Number(byName.name.notnull) !== 1) return { passed: false, message: 'name must have NOT NULL constraint.' };
      const idxs = mdb.prepare("PRAGMA index_list('Student')").all();
      let emailUnique = false;
      for (const ix of idxs) {
        if (Number(ix.unique) === 1) {
          const ic = mdb.prepare(`PRAGMA index_info('${String(ix.name).replace(/'/g, "''")}')`).all();
          if (ic.length === 1 && String(ic[0].name).toLowerCase() === 'email') emailUnique = true;
        }
      }
      if (!emailUnique) return { passed: false, message: 'email column must have UNIQUE constraint.' };

      // Test valid insert
      mdb.exec("INSERT INTO Student (student_id, name, department, email) VALUES (1, 'Asha', 'CSE', 'asha@example.com');");
      if (isHidden) {
        // Hidden constraint checks: duplicate PK, NULL name, duplicate email
        let pkBlocked = false;
        try { mdb.exec("INSERT INTO Student (student_id, name, department, email) VALUES (1, 'Bala', 'IT', 'bala@example.com');"); } catch (_) { pkBlocked = true; }
        if (!pkBlocked) return { passed: false, message: 'Hidden check failed: duplicate student_id was not rejected by PRIMARY KEY.' };

        let nnBlocked = false;
        try { mdb.exec("INSERT INTO Student (student_id, name, department, email) VALUES (2, NULL, 'IT', 'b2@example.com');"); } catch (_) { nnBlocked = true; }
        if (!nnBlocked) return { passed: false, message: 'Hidden check failed: NULL name was not rejected by NOT NULL.' };

        let uqBlocked = false;
        try { mdb.exec("INSERT INTO Student (student_id, name, department, email) VALUES (3, 'Ravi', 'ECE', 'asha@example.com');"); } catch (_) { uqBlocked = true; }
        if (!uqBlocked) return { passed: false, message: 'Hidden check failed: duplicate email was not rejected by UNIQUE.' };
      }
      const rows = mdb.prepare("PRAGMA table_info('Student')").all().map(c => [c.name, c.type, c.notnull ? 'NOT NULL' : 'NULL', c.pk ? 'PK' : '']);
      return { passed: true, columns: ['Column', 'Type', 'Nullability', 'Key'], rows, message: isHidden ? 'Hidden constraint checks passed.' : 'Student schema & constraints verified.' };
    }
  },
  {
    id: 'sql_l1_s1_q2',
    level: 1,
    set: 1,
    sectionId: 'sec1',
    sectionNumber: 1,
    sectionTitle: 'Section 1 – CREATE TABLE',
    questionNumber: 2,
    marks: 10,
    title: 'CREATE HOSPITAL TABLE',
    problem: 'Create a table named Hospital with the following columns:\n\nhospital_id INT PRIMARY KEY\nhospital_name VARCHAR(100) NOT NULL\nlocation VARCHAR(50)\nphone VARCHAR(15) UNIQUE',
    expectedTask: 'Write the SQL CREATE TABLE statement.',
    commands: ['CREATE TABLE', 'PRIMARY KEY', 'NOT NULL', 'UNIQUE'],
    schemaDesc: 'Empty database (no pre-existing tables).',
    openTestDesc: 'Verifies Hospital table exists with hospital_id (PRIMARY KEY), hospital_name (NOT NULL), location, and phone (UNIQUE).',
    tpl: 'CREATE TABLE Hospital (\n  \n);',
    openSetupSql: '',
    hiddenSetupSql: '',
    evaluate(mdb, isHidden) {
      const cols = mdb.prepare("PRAGMA table_info('Hospital')").all();
      if (!cols.length) return { passed: false, message: 'Table Hospital was not created.' };
      const byName = Object.fromEntries(cols.map(c => [String(c.name).toLowerCase(), c]));
      for (const rc of ['hospital_id', 'hospital_name', 'location', 'phone']) {
        if (!byName[rc]) return { passed: false, message: `Missing column "${rc}" in Hospital table.` };
      }
      if (Number(byName.hospital_id.pk) !== 1) return { passed: false, message: 'hospital_id must be PRIMARY KEY.' };
      if (Number(byName.hospital_name.notnull) !== 1) return { passed: false, message: 'hospital_name must have NOT NULL constraint.' };
      const idxs = mdb.prepare("PRAGMA index_list('Hospital')").all();
      let phoneUnique = false;
      for (const ix of idxs) {
        if (Number(ix.unique) === 1) {
          const ic = mdb.prepare(`PRAGMA index_info('${String(ix.name).replace(/'/g, "''")}')`).all();
          if (ic.length === 1 && String(ic[0].name).toLowerCase() === 'phone') phoneUnique = true;
        }
      }
      if (!phoneUnique) return { passed: false, message: 'phone column must have UNIQUE constraint.' };

      mdb.exec("INSERT INTO Hospital (hospital_id, hospital_name, location, phone) VALUES (1, 'City Care', 'Chennai', '9876543210');");
      if (isHidden) {
        let pkBlocked = false;
        try { mdb.exec("INSERT INTO Hospital (hospital_id, hospital_name, location, phone) VALUES (1, 'Metro', 'Madurai', '9111111111');"); } catch (_) { pkBlocked = true; }
        if (!pkBlocked) return { passed: false, message: 'Hidden check failed: duplicate hospital_id was not rejected by PRIMARY KEY.' };

        let nnBlocked = false;
        try { mdb.exec("INSERT INTO Hospital (hospital_id, hospital_name, location, phone) VALUES (2, NULL, 'Madurai', '9222222222');"); } catch (_) { nnBlocked = true; }
        if (!nnBlocked) return { passed: false, message: 'Hidden check failed: NULL hospital_name was not rejected by NOT NULL.' };

        let uqBlocked = false;
        try { mdb.exec("INSERT INTO Hospital (hospital_id, hospital_name, location, phone) VALUES (3, 'Apollo', 'Coimbatore', '9876543210');"); } catch (_) { uqBlocked = true; }
        if (!uqBlocked) return { passed: false, message: 'Hidden check failed: duplicate phone was not rejected by UNIQUE.' };
      }
      const rows = mdb.prepare("PRAGMA table_info('Hospital')").all().map(c => [c.name, c.type, c.notnull ? 'NOT NULL' : 'NULL', c.pk ? 'PK' : '']);
      return { passed: true, columns: ['Column', 'Type', 'Nullability', 'Key'], rows, message: isHidden ? 'Hidden constraint checks passed.' : 'Hospital schema & constraints verified.' };
    }
  },
  {
    id: 'sql_l1_s1_q3',
    level: 1,
    set: 1,
    sectionId: 'sec2',
    sectionNumber: 2,
    sectionTitle: 'Section 2 – DDL Commands',
    questionNumber: 3,
    marks: 10,
    title: 'MODIFY EMPLOYEE TABLE',
    problem: 'An Employee table already exists with:\n\nemployee_id INT PRIMARY KEY\nname VARCHAR(50)\ndepartment VARCHAR(30)\n\nPerform these operations:\n\n1. Add a salary column with INT data type.\n2. Modify the name column to VARCHAR(100).\n3. Rename the department column to dept_name.',
    expectedTask: 'Write the ALTER TABLE statements to add salary, modify name to VARCHAR(100), and rename department to dept_name.',
    commands: ['ALTER TABLE', 'ADD', 'MODIFY COLUMN', 'RENAME COLUMN'],
    schemaDesc: 'Pre-existing table: Employee (employee_id INT PRIMARY KEY, name VARCHAR(50), department VARCHAR(30)).',
    openTestDesc: 'Verifies final Employee schema has employee_id (PK), name (VARCHAR(100)), dept_name, and salary (INT), and preserves existing rows.',
    tpl: 'ALTER TABLE Employee ADD COLUMN salary INT;\n',
    openSetupSql: "CREATE TABLE Employee (employee_id INT PRIMARY KEY, name VARCHAR(50), department VARCHAR(30)); INSERT INTO Employee VALUES (1, 'Arun', 'Engineering'), (2, 'Bala', 'HR');",
    hiddenSetupSql: "CREATE TABLE Employee (employee_id INT PRIMARY KEY, name VARCHAR(50), department VARCHAR(30)); INSERT INTO Employee VALUES (10, 'Karthik', 'Finance'), (11, 'Divya', 'Operations');",
    evaluate(mdb, isHidden, modCols) {
      const cols = mdb.prepare("PRAGMA table_info('Employee')").all();
      const byName = Object.fromEntries(cols.map(c => [String(c.name).toLowerCase(), c]));
      if (byName.department) return { passed: false, message: 'Column "department" still exists; rename it to "dept_name".' };
      if (!byName.dept_name) return { passed: false, message: 'Missing renamed column "dept_name".' };
      if (!byName.salary) return { passed: false, message: 'Missing added column "salary".' };
      if (!/INT/i.test(String(byName.salary.type || ''))) return { passed: false, message: 'salary column must have INT data type.' };
      const nameType = (modCols && modCols['employee.name']) || String((byName.name && byName.name.type) || '');
      if (!/VARCHAR\s*\(\s*100\s*\)/i.test(nameType)) {
        return { passed: false, message: `Column "name" type is "${nameType || 'unchanged'}"; modify it to VARCHAR(100).` };
      }
      if (isHidden) {
        const cnt = mdb.prepare('SELECT COUNT(*) AS c FROM Employee').get();
        if (!cnt || cnt.c < 2) return { passed: false, message: 'Hidden check failed: pre-existing rows were lost.' };
        mdb.exec("INSERT INTO Employee (employee_id, name, dept_name, salary) VALUES (99, 'LongEmployeeNameTest', 'R&D', 75000);");
      }
      const rows = cols.map(c => [c.name, (modCols && modCols['employee.' + String(c.name).toLowerCase()]) || c.type, c.pk ? 'PK' : '']);
      return { passed: true, columns: ['Column', 'Type', 'Key'], rows, message: isHidden ? 'Hidden schema & data preservation passed.' : 'Employee DDL schema verified.' };
    }
  },
  {
    id: 'sql_l1_s1_q4',
    level: 1,
    set: 1,
    sectionId: 'sec3',
    sectionNumber: 3,
    sectionTitle: 'Section 3 – DML Commands',
    questionNumber: 4,
    marks: 10,
    title: 'MANAGE EMPLOYEE RECORDS',
    problem: 'An Employee table already exists:\n\nemployee_id INT PRIMARY KEY\nname VARCHAR(50)\ndepartment VARCHAR(30)\nsalary INT\n\nInitial sample rows:\n(101, \'Arun\', \'Engineering\', 50000)\n(102, \'Bala\', \'HR\', 40000)\n(103, \'Chitra\', \'Sales\', 45000)\n\nPerform these operations:\n\n1. Insert a new employee record.\n2. Update the salary of employee_id = 101.\n3. Delete employee_id = 102.',
    expectedTask: 'Write INSERT, UPDATE, and DELETE statements and run them against the Employee table.',
    commands: ['INSERT', 'UPDATE', 'DELETE'],
    schemaDesc: 'Pre-existing table: Employee (employee_id INT PRIMARY KEY, name VARCHAR(50), department VARCHAR(30), salary INT) with initial records.',
    openTestDesc: 'Verifies a new employee row was inserted, employee_id 101 salary was updated, and employee_id 102 was deleted.',
    tpl: "INSERT INTO Employee (employee_id, name, department, salary) VALUES (104, 'Divya', 'Marketing', 48000);\n",
    openSetupSql: "CREATE TABLE Employee (employee_id INT PRIMARY KEY, name VARCHAR(50), department VARCHAR(30), salary INT); INSERT INTO Employee VALUES (101, 'Arun', 'Engineering', 50000), (102, 'Bala', 'HR', 40000), (103, 'Chitra', 'Sales', 45000);",
    hiddenSetupSql: "CREATE TABLE Employee (employee_id INT PRIMARY KEY, name VARCHAR(50), department VARCHAR(30), salary INT); INSERT INTO Employee VALUES (101, 'Kiran', 'Finance', 52000), (102, 'Meera', 'Support', 38000), (103, 'Surya', 'Engineering', 61000);",
    evaluate(mdb, isHidden) {
      const r102 = mdb.prepare('SELECT * FROM Employee WHERE employee_id = 102').get();
      if (r102) return { passed: false, message: 'Employee 102 still exists; delete employee_id = 102 using DELETE.' };
      const r101 = mdb.prepare('SELECT salary FROM Employee WHERE employee_id = 101').get();
      if (!r101) return { passed: false, message: 'Employee 101 should exist with an updated salary.' };
      const orig101 = isHidden ? 52000 : 50000;
      if (Number(r101.salary) === orig101) return { passed: false, message: 'Employee 101 salary was not updated.' };
      const extra = mdb.prepare('SELECT * FROM Employee WHERE employee_id NOT IN (101, 102, 103)').all();
      if (!extra.length) return { passed: false, message: 'No new employee record was inserted.' };
      const norm = normalizeRows(mdb.prepare('SELECT employee_id, name, department, salary FROM Employee ORDER BY employee_id').all());
      return { passed: true, columns: norm.columns, rows: norm.rows, message: isHidden ? 'Hidden DML table state verified.' : 'DML operations verified against Employee table.' };
    }
  }
];

const Q_MAP = new Map(QUESTIONS.map(q => [q.id, q]));

function executeLabSql(q, setupSql, studentSql, isHidden) {
  const guardErr = validateStudentSql(studentSql);
  if (guardErr) return { ok: false, passed: false, err: guardErr, columns: [], rows: [] };

  const mdb = new DatabaseSync(':memory:');
  const modCols = {};
  try {
    mdb.exec('PRAGMA foreign_keys = ON;');
    if (setupSql && setupSql.trim()) mdb.exec(setupSql);

    const stmts = splitTopLevelSql(studentSql);
    if (!stmts.length) return { ok: false, passed: false, err: 'No executable SQL statement provided.', columns: [], rows: [] };

    let lastSelect = null;
    for (const st of stmts) {
      // Support standard MySQL-style ALTER TABLE tbl MODIFY [COLUMN] col TYPE on SQLite
      const modMatch = st.match(/^\s*ALTER\s+TABLE\s+([`"\[]?[A-Za-z_][A-Za-z0-9_]*[`"\]]?)\s+MODIFY\s+(?:COLUMN\s+)?([`"\[]?[A-Za-z_][A-Za-z0-9_]*[`"\]]?)\s+(.+)$/is);
      if (modMatch) {
        const tbl = modMatch[1].replace(/[`"\[\]]/g, '');
        const col = modMatch[2].replace(/[`"\[\]]/g, '');
        const newType = modMatch[3].trim();
        const cols = mdb.prepare(`PRAGMA table_info('${tbl.replace(/'/g, "''")}')`).all();
        if (!cols.length) throw new Error(`no such table: ${tbl}`);
        if (!cols.some(c => String(c.name).toLowerCase() === col.toLowerCase())) {
          throw new Error(`no such column: ${col} in table ${tbl}`);
        }
        modCols[`${tbl.toLowerCase()}.${col.toLowerCase()}`] = newType;
        continue;
      }
      if (/^\s*(SELECT|WITH|PRAGMA|EXPLAIN)\b/i.test(st)) {
        const prep = mdb.prepare(st);
        const norm = normalizeRows(prep.all());
        lastSelect = norm;
      } else {
        mdb.exec(st + ';');
      }
    }

    const ev = q.evaluate(mdb, isHidden, modCols);
    const showCols = (ev.columns && ev.columns.length) ? ev.columns : (lastSelect ? lastSelect.columns : []);
    const showRows = (ev.rows && ev.rows.length) ? ev.rows : (lastSelect ? lastSelect.rows : []);
    return {
      ok: true,
      passed: !!ev.passed,
      err: ev.passed ? '' : ev.message,
      message: ev.message,
      columns: showCols,
      rows: showRows
    };
  } catch (e) {
    return { ok: false, passed: false, err: String(e && e.message ? e.message : e), columns: [], rows: [] };
  } finally {
    try { mdb.close(); } catch (_) { }
  }
}

function getPublicSqlLabLevel1(userProg) {
  const savedSet = (userProg && userProg.sqlLab && userProg.sqlLab.level1 && userProg.sqlLab.level1.set1) || {};
  const qSaved = (savedSet.questions && typeof savedSet.questions === 'object') ? savedSet.questions : {};
  let totalScore = 0;
  let passedCount = 0;
  const publicQuestions = QUESTIONS.map(q => {
    const rec = qSaved[q.id] || {};
    const passed = !!rec.passed;
    const score = passed ? 10 : 0;
    if (passed) {
      passedCount++;
      totalScore += 10;
    }
    return {
      id: q.id,
      level: q.level,
      set: q.set,
      sectionId: q.sectionId,
      sectionNumber: q.sectionNumber,
      sectionTitle: q.sectionTitle,
      questionNumber: q.questionNumber,
      marks: q.marks,
      title: q.title,
      problem: q.problem,
      expectedTask: q.expectedTask,
      commands: q.commands,
      schemaDesc: q.schemaDesc,
      openTestDesc: q.openTestDesc,
      tpl: q.tpl,
      savedCode: typeof rec.code === 'string' ? rec.code : null,
      passed,
      score,
      openPassed: !!rec.openPassed,
      hiddenPassed: !!rec.hiddenPassed,
      submittedAt: rec.submittedAt || null
    };
  });
  return {
    course: SQL_L1_SET1_DATA.course,
    level: SQL_L1_SET1_DATA.level,
    levelTitle: SQL_L1_SET1_DATA.levelTitle,
    sets: SQL_L1_SET1_DATA.sets,
    activeSet: 1,
    questions: publicQuestions,
    progress: {
      totalScore,
      maxScore: 40,
      passedCount,
      totalQuestions: QUESTIONS.length,
      finished: passedCount === QUESTIONS.length && totalScore === 40
    }
  };
}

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

async function handleSqlLabRoute(req, reqUrl, res, sendJson) {
  const pathname = reqUrl.pathname;
  if (!pathname.startsWith('/api/sql/lab/')) return false;

  const sess = await getAuthSession(req);
  if (!sess) {
    sendJson(res, 401, { ok: false, code: 'AUTH_REQUIRED', err: 'Please log in to access SQL Lab Level 1.' });
    return true;
  }
  const userKey = db.normalizeStorageKey(sess.uid || sess.username || sess.email);

  if (req.method === 'GET' && pathname === '/api/sql/lab/level1') {
    const existing = await db.getPortalUser(userKey).catch(() => null);
    sendJson(res, 200, { ok: true, data: getPublicSqlLabLevel1(existing) });
    return true;
  }

  if (req.method === 'POST' && (pathname === '/api/sql/lab/run' || pathname === '/api/sql/lab/submit')) {
    let body;
    try { body = await readJsonBody(req); } catch (e) {
      sendJson(res, 400, { ok: false, err: e.message || 'Bad JSON' });
      return true;
    }
    const q = Q_MAP.get(String(body.qId || ''));
    if (!q) {
      sendJson(res, 404, { ok: false, err: 'SQL Lab question not found.' });
      return true;
    }
    const code = String(body.code || '');

    if (pathname === '/api/sql/lab/run') {
      const openRes = executeLabSql(q, q.openSetupSql, code, false);
      sendJson(res, 200, {
        ok: openRes.ok,
        passed: openRes.passed,
        err: openRes.err || '',
        message: openRes.message || '',
        columns: openRes.columns || [],
        rows: openRes.rows || []
      });
      return true;
    }

    // Submit: evaluate Open Test Case AND Hidden Test Case on independent isolated memory DBs
    const openRes = executeLabSql(q, q.openSetupSql, code, false);
    const hiddenRes = openRes.ok ? executeLabSql(q, q.hiddenSetupSql, code, true) : { ok: false, passed: false, err: openRes.err };
    const allPassed = !!(openRes.ok && openRes.passed && hiddenRes.ok && hiddenRes.passed);
    const score = allPassed ? 10 : 0;

    const existing = (await db.getPortalUser(userKey).catch(() => null)) || {};
    if (!existing.sqlLab || typeof existing.sqlLab !== 'object') existing.sqlLab = {};
    if (!existing.sqlLab.level1 || typeof existing.sqlLab.level1 !== 'object') existing.sqlLab.level1 = {};
    if (!existing.sqlLab.level1.set1 || typeof existing.sqlLab.level1.set1 !== 'object') existing.sqlLab.level1.set1 = { questions: {} };
    if (!existing.sqlLab.level1.set1.questions || typeof existing.sqlLab.level1.set1.questions !== 'object') existing.sqlLab.level1.set1.questions = {};

    const prevQ = existing.sqlLab.level1.set1.questions[q.id] || {};
    const keepPassed = !!(prevQ.passed || allPassed);
    existing.sqlLab.level1.set1.questions[q.id] = {
      code,
      passed: keepPassed,
      score: keepPassed ? 10 : 0,
      openPassed: !!(prevQ.openPassed || (openRes.ok && openRes.passed)),
      hiddenPassed: !!(prevQ.hiddenPassed || (hiddenRes.ok && hiddenRes.passed)),
      submittedAt: Date.now()
    };

    let passedCount = 0;
    for (const item of QUESTIONS) {
      if (existing.sqlLab.level1.set1.questions[item.id] && existing.sqlLab.level1.set1.questions[item.id].passed) passedCount++;
    }
    const totalScore = passedCount * 10;
    const finished = passedCount === QUESTIONS.length && totalScore === 40;
    existing.sqlLab.level1.set1.totalScore = totalScore;
    existing.sqlLab.level1.set1.passedCount = passedCount;
    existing.sqlLab.level1.set1.finished = finished;
    existing.sqlLab.level1.set1.updatedAt = Date.now();
    await db.savePortalUser(userKey, existing);

    try {
      await saveSubmittedProgram(userKey, {
        language: 'sql',
        programKey: q.id,
        courseLevel: `SQL Level 1 · Set 1 (${q.sectionTitle})`,
        programName: q.title,
        questionText: q.problem,
        sourceCode: code,
        latestOutput: openRes.err || openRes.message || 'Submitted',
        submissionStatus: 'SUBMITTED',
        completionStatus: allPassed ? 'Completed' : 'NOT PASS'
      });
    } catch (_) { }

    sendJson(res, 200, {
      ok: true,
      qId: q.id,
      passed: allPassed,
      score,
      maxScore: 10,
      openTest: {
        passed: !!(openRes.ok && openRes.passed),
        err: openRes.err || '',
        message: openRes.message || '',
        columns: openRes.columns || [],
        rows: openRes.rows || []
      },
      hiddenTest: {
        passed: !!(hiddenRes.ok && hiddenRes.passed),
        // Never leak hidden test data or expected results; only pass/fail status & safe hint
        status: (hiddenRes.ok && hiddenRes.passed) ? 'Passed ✓' : 'Failed ✗'
      },
      progress: {
        totalScore,
        maxScore: 40,
        passedCount,
        totalQuestions: QUESTIONS.length,
        finished
      }
    });
    return true;
  }

  return false;
}

module.exports = {
  handleSqlLabRoute,
  executeLabSql,
  getPublicSqlLabLevel1,
  QUESTIONS,
  SQL_L1_SET1_DATA
};

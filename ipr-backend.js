const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { getAuthSession, verifyAdminPassword } = require('./auth-backend');

const STORE_PATH = path.join(__dirname, 'ipr-store.json');
const STORE_VERSION = 2;
const IPR_MAX = 84;
const IPR_PASS = 50;
// Marks per scenario: B=12 (3*4 fields=12 Qs, 36m), C=6 (3*3 fields=9 Qs, 18m), D=6 (3*3 fields=9 Qs, 18m), E=4 (3*4 fields=12 Qs, 12m)
const SECTION_WEIGHTS = { B: 12, C: 6, D: 6, E: 4 };

const DATABASES = {
  G: { code: 'G', name: 'Google Patents', url: 'https://patents.google.com', desc: 'Free full-text search, family and citation view.' },
  W: { code: 'W', name: 'WIPO PATENTSCOPE', url: 'https://patentscope.wipo.int', desc: 'PCT international applications and national collections.' },
  E: { code: 'E', name: 'Espacenet', url: 'https://worldwide.espacenet.com', desc: 'EPO database, CPC classification search.' }
};

const FIELDS = {
  dt: ['Date of Application (dd.mm.yyyy)', 'd'],
  st: ['Application Status', 's'],
  pub: ['Date of publication (dd.mm.yyyy)', 'd'],
  gr: ['Date of Grant (dd.mm.yyyy)', 'd'],
  ti: ['Title (UPPER CASE)', 'u'],
  an: ['Application Number', 't'],
  tp: ['Title of the Patent (UPPER CASE)', 'u'],
  ap: ['Application number', 't'],
  dn: ['Device name (UPPER CASE)', 'u'],
  at: ['Application Title (UPPER CASE)', 'u']
};

// Exact 12 unique scenarios across Sections B, C, D, E (42 questions total, 84 marks)
const IPR_SECTIONS = {
  B: [
    { n: 1, db: 'W', given: ['Patent Application: 93420215'], f: [FIELDS.dt, FIELDS.st, FIELDS.pub, FIELDS.ti] },
    { n: 2, db: 'W', given: ['Patent Application: 202141023814'], f: [FIELDS.dt, FIELDS.st, FIELDS.pub, FIELDS.ti] },
    { n: 3, db: 'G', given: ['Patent Application: US15/795,915'], f: [FIELDS.dt, FIELDS.st, FIELDS.gr, FIELDS.ti] }
  ],
  C: [
    { n: 4, db: 'W', given: ['Company Name: Airbus', 'Grant date: 14.08.2012', 'Title description: AIRCRAFT AGAINST A HARD LANDING'], f: [FIELDS.an, FIELDS.ti, FIELDS.st] },
    { n: 5, db: 'E', given: ['Company Name: HCL TECHNOLOGIES LTD', 'Publication date: 02.06.2016', 'Title description: DEVICE OVER AN INTERNET OF THINGS'], f: [FIELDS.an, FIELDS.ti, FIELDS.st] },
    { n: 6, db: 'E', given: ['Company Name: CISCO SYSTEMS INC', 'Publication date range: 09.09.1997 : 10.09.1997', 'Abstract description: cell at the beginning or end of a frame'], f: [FIELDS.an, FIELDS.ti, FIELDS.st] }
  ],
  D: [
    { n: 7, db: 'G', given: ['CPC Classification code: A61B6/0487', 'Country of origin: US', 'Priority date range: 21.11.2006 - 22.11.2006'], f: [FIELDS.tp, FIELDS.ap, FIELDS.st] },
    { n: 8, db: 'G', given: ['CPC Classification code: A01N59/12', 'Country of origin: CU (Cuba)', 'Application date range: 01.06.2016 - 30.09.2016'], f: [FIELDS.tp, FIELDS.ap, FIELDS.st] },
    { n: 9, db: 'W', given: ['CPC Classification code: E04H1/005', 'Country of origin: EP (European Patent Office)', 'Publication date range: 11.10.2006 TO 11.11.2006'], f: [FIELDS.tp, FIELDS.ap, FIELDS.st] }
  ],
  E: [
    { n: 10, db: 'W', given: ['Company name: Pendulum Fitness, Inc.', 'Publication date: 26.02.2002', 'Hint: A mass (bob) attached to a string that swings back and forth under the influence of gravity. It demonstrates simple harmonic motion.'], f: [FIELDS.dn, FIELDS.ap, FIELDS.at, FIELDS.st] },
    { n: 11, db: 'E', given: ['Company name: BLOODLINE TECHNOLOGY', 'Publication date: 30.04.1991', 'Hint: A medical instrument used for listening to internal body sounds, such as heartbeats and lung sounds.'], f: [FIELDS.dn, FIELDS.ap, FIELDS.at, FIELDS.st] },
    { n: 12, db: 'G', given: ['Company name: Xidian University', 'Priority date: 19.08.2015', 'Hint: A tool with two pivoted blades that slide past each other to cut materials. The pivot acts as the fulcrum, making it a lever.'], f: [FIELDS.dn, FIELDS.ap, FIELDS.at, FIELDS.st] }
  ]
};

const DEFAULT_ANSWER_KEY = {
  // Scenario 1 (Sec B, 12m = 4 x 3m): 93420215 (WIPO / EP0573368)
  q1_0: { answer: '27.05.1993', accepted: ['27.05.1993'], verified: true, source: 'WIPO / Google Patents EP0573368B1' },
  q1_1: { answer: 'GRANTED', accepted: ['GRANTED', 'EXPIRED'], verified: true, source: 'WIPO / Google Patents EP0573368B1' },
  q1_2: { answer: '08.12.1993', accepted: ['08.12.1993'], verified: true, source: 'WIPO / Google Patents EP0573368A1' },
  q1_3: { answer: 'QUICK CONNECT ELECTRICAL DISTRIBUTION DEVICE', accepted: ['QUICK CONNECT ELECTRICAL DISTRIBUTION DEVICE'], verified: true, source: 'WIPO / Google Patents EP0573368B1' },

  // Scenario 2 (Sec B, 12m = 4 x 3m): 202141023814 (WIPO) - Unverified
  q2_0: { answer: '', accepted: [], verified: false, source: 'Verification pending - no matching WIPO record confirmed for 202141023814' },
  q2_1: { answer: '', accepted: [], verified: false, source: 'Verification pending - no matching WIPO record confirmed for 202141023814' },
  q2_2: { answer: '', accepted: [], verified: false, source: 'Verification pending - no matching WIPO record confirmed for 202141023814' },
  q2_3: { answer: '', accepted: [], verified: false, source: 'Verification pending - no matching WIPO record confirmed for 202141023814' },

  // Scenario 3 (Sec B, 12m = 4 x 3m): US15/795,915 (Google Patents - US10109548B2)
  q3_0: { answer: '27.10.2017', accepted: ['27.10.2017'], verified: true, source: 'Google Patents US10109548B2' },
  q3_1: { answer: 'GRANTED', accepted: ['GRANTED', 'ACTIVE'], verified: true, source: 'Google Patents US10109548B2' },
  q3_2: { answer: '23.10.2018', accepted: ['23.10.2018'], verified: true, source: 'Google Patents US10109548B2' },
  q3_3: {
    answer: 'PRINTED CIRCUIT MODULE HAVING A SEMICONDUCTOR DEVICE WITH A PROTECTIVE LAYER IN PLACE OF A LOW-RESISTIVITY HANDLE LAYER',
    accepted: [
      'PRINTED CIRCUIT MODULE HAVING A SEMICONDUCTOR DEVICE WITH A PROTECTIVE LAYER IN PLACE OF A LOW-RESISTIVITY HANDLE LAYER',
      'PRINTED CIRCUIT MODULE HAVING A SEMICONDUCTOR DEVICE WITH A PROTECTIVE LAYER IN PLACE OF A LOW RESISTIVITY HANDLE LAYER'
    ],
    verified: true,
    source: 'Google Patents US10109548B2'
  },

  // Scenario 4 (Sec C, 6m = 3 x 2m): Airbus 14.08.2012 (WIPO - US8240615B2 / US12/193,467)
  q4_0: { answer: 'US12/193,467', accepted: ['US12/193,467', '12/193,467', 'US12193467', 'US8240615B2'], verified: true, source: 'WIPO / Google Patents US8240615B2' },
  q4_1: { answer: 'METHOD AND DEVICE FOR AUTOMATICALLY PROTECTING AN AIRCRAFT AGAINST A HARD LANDING', accepted: ['METHOD AND DEVICE FOR AUTOMATICALLY PROTECTING AN AIRCRAFT AGAINST A HARD LANDING'], verified: true, source: 'WIPO / Google Patents US20090050746A1' },
  q4_2: { answer: 'GRANTED', accepted: ['GRANTED', 'ACTIVE'], verified: true, source: 'WIPO / Google Patents US8240615B2' },

  // Scenario 5 (Sec C, 6m = 3 x 2m): HCL Technologies 02.06.2016 (Espacenet - US20160156614A1)
  q5_0: { answer: 'US14/951,535', accepted: ['US14/951,535', '14/951,535', 'US14951535', 'US20160156614A1'], verified: true, source: 'Espacenet / Google Patents US20160156614A1' },
  q5_1: { answer: 'PROVISIONING A DEVICE OVER AN INTERNET OF THINGS', accepted: ['PROVISIONING A DEVICE OVER AN INTERNET OF THINGS'], verified: true, source: 'Espacenet / Google Patents US20160156614A1' },
  q5_2: { answer: 'PUBLISHED', accepted: ['PUBLISHED', 'ABANDONED'], verified: true, source: 'Espacenet / Google Patents US20160156614A1' },

  // Scenario 6 (Sec C, 6m = 3 x 2m): Cisco Systems 09.09.1997 (Espacenet - US5666353A)
  q6_0: { answer: 'US08/408,273', accepted: ['US08/408,273', '08/408,273', 'US08408273', 'US5666353A'], verified: true, source: 'Espacenet / Google Patents US5666353A' },
  q6_1: { answer: 'FRAME BASED TRAFFIC POLICING FOR A DIGITAL SWITCH', accepted: ['FRAME BASED TRAFFIC POLICING FOR A DIGITAL SWITCH'], verified: true, source: 'Espacenet / Google Patents US5666353A' },
  q6_2: { answer: 'GRANTED', accepted: ['GRANTED', 'EXPIRED'], verified: true, source: 'Espacenet / Google Patents US5666353A' },

  // Scenario 7 (Sec D, 6m = 3 x 2m): CPC A61B6/0487 US 21.11.2006 - 22.11.2006 (Google Patents - US8727618B2)
  q7_0: { answer: 'ROBOTIC DEVICE AND METHOD FOR TRAUMA PATIENT DIAGNOSIS AND THERAPY', accepted: ['ROBOTIC DEVICE AND METHOD FOR TRAUMA PATIENT DIAGNOSIS AND THERAPY'], verified: true, source: 'Google Patents US8727618B2' },
  q7_1: { answer: '', accepted: [], verified: false, source: 'Verification pending - US8727618B2 matched; US serial application number requires admin verification' },
  q7_2: { answer: 'GRANTED', accepted: ['GRANTED', 'ACTIVE'], verified: true, source: 'Google Patents US8727618B2' },

  // Scenario 8 (Sec D, 6m = 3 x 2m): CPC A01N59/12 Cuba 01.06.2016 - 30.09.2016 (Google Patents - CU20160146A7)
  q8_0: {
    answer: 'STABLE COMPOSITIONS OF IODINE NOT IN COMPLEX AND METHODS OF USE',
    accepted: [
      'STABLE COMPOSITIONS OF IODINE NOT IN COMPLEX AND METHODS OF USE',
      'STABLE COMPOSITIONS OF UNCOMPLEXED IODINE AND METHODS OF USE'
    ],
    verified: true,
    source: 'Google Patents CU20160146A7'
  },
  q8_1: { answer: '', accepted: [], verified: false, source: 'Verification pending - CU20160146A7 matched; Cuban OCRI application number requires admin verification' },
  q8_2: { answer: '', accepted: [], verified: false, source: 'Verification pending - Cuban OCRI legal status requires admin verification' },

  // Scenario 9 (Sec D, 6m = 3 x 2m): CPC E04H1/005 EP 11.10.2006 - 11.11.2006 (WIPO - EP1709563A1)
  q9_0: {
    answer: 'METHOD OF SUBDIVIDING A PLOT OF LAND FOR HOUSING AND A HOUSING SUBDIVISION SO FORMED',
    accepted: [
      'METHOD OF SUBDIVIDING A PLOT OF LAND FOR HOUSING AND A HOUSING SUBDIVISION SO FORMED',
      'A METHOD OF SUBDIVIDING A PLOT OF LAND FOR HOUSING AND A HOUSING SUBDIVISION SO FORMED'
    ],
    verified: true,
    source: 'WIPO / Google Patents EP1709563A1'
  },
  q9_1: { answer: 'EP05700062A', accepted: ['EP05700062A', 'EP05700062', 'EP20050700062', 'EP1709563A1'], verified: true, source: 'WIPO / Google Patents EP1709563A1' },
  q9_2: { answer: 'PUBLISHED', accepted: ['PUBLISHED', 'WITHDRAWN'], verified: true, source: 'WIPO / Google Patents EP1709563A1' },

  // Scenario 10 (Sec E, 4m = 4 x 1m): Pendulum Fitness, Inc. 26.02.2002 (WIPO - US6350219B1)
  q10_0: { answer: 'PENDULUM', accepted: ['PENDULUM', 'EXERCISE MACHINE', 'VARIABLE RESISTANCE EXERCISE MACHINE'], verified: true, source: 'WIPO / Google Patents US6350219B1' },
  q10_1: { answer: 'US09/346,476', accepted: ['US09/346,476', '09/346,476', 'US09346476', 'US6350219B1'], verified: true, source: 'WIPO / Google Patents US6350219B1' },
  q10_2: { answer: 'VARIABLE RESISTANCE EXERCISE MACHINE', accepted: ['VARIABLE RESISTANCE EXERCISE MACHINE'], verified: true, source: 'WIPO / Google Patents US6350219B1' },
  q10_3: { answer: 'GRANTED', accepted: ['GRANTED', 'EXPIRED'], verified: true, source: 'WIPO / Google Patents US6350219B1' },

  // Scenario 11 (Sec E, 4m = 4 x 1m): Bloodline Technology 30.04.1991 (Espacenet - US5010889A)
  q11_0: { answer: 'STETHOSCOPE', accepted: ['STETHOSCOPE', 'INTELLIGENT STETHOSCOPE'], verified: true, source: 'Espacenet / Google Patents US5010889A' },
  q11_1: { answer: 'US07/153,719', accepted: ['US07/153,719', '07/153,719', 'US07153719', 'US5010889A'], verified: true, source: 'Espacenet / Google Patents US5010889A' },
  q11_2: { answer: 'INTELLIGENT STETHOSCOPE', accepted: ['INTELLIGENT STETHOSCOPE'], verified: true, source: 'Espacenet / Google Patents US5010889A' },
  q11_3: { answer: 'GRANTED', accepted: ['GRANTED', 'EXPIRED'], verified: true, source: 'Espacenet / Google Patents US5010889A' },

  // Scenario 12 (Sec E, 4m = 4 x 1m): Xidian University 19.08.2015 (Google Patents - CN201510512214.1A)
  q12_0: {
    answer: 'SCISSOR-TYPE MATERIAL TRANSPORT DEVICE',
    accepted: ['SCISSOR-TYPE MATERIAL TRANSPORT DEVICE', 'SCISSOR TYPE MATERIAL TRANSPORT DEVICE', 'SCISSORS'],
    verified: true,
    source: 'Google Patents CN201510512214.1A'
  },
  q12_1: {
    answer: 'CN201510512214.1A',
    accepted: ['CN201510512214.1A', 'CN201510512214.1', 'CN201510512214', '201510512214.1A', '201510512214.1'],
    verified: true,
    source: 'Google Patents CN201510512214.1A'
  },
  q12_2: {
    answer: 'DUAL-DEGREE-OF-FREEDOM AUTOMATIC CONTROL SCISSOR-TYPE MATERIAL TRANSPORT DEVICE',
    accepted: [
      'DUAL-DEGREE-OF-FREEDOM AUTOMATIC CONTROL SCISSOR-TYPE MATERIAL TRANSPORT DEVICE',
      'DUAL DEGREE OF FREEDOM AUTOMATIC CONTROL SCISSOR TYPE MATERIAL TRANSPORT DEVICE'
    ],
    verified: true,
    source: 'Google Patents CN201510512214.1A'
  },
  q12_3: { answer: 'GRANTED', accepted: ['GRANTED', 'ACTIVE'], verified: true, source: 'Google Patents CN201510512214.1A' }
};

const adminTokens = new Map();
const TOKEN_TTL_MS = 4 * 60 * 60 * 1000;

function readEnvVar(name) {
  if (process.env[name] && process.env[name].trim()) return process.env[name].trim();
  const envPath = path.join(__dirname, '.env');
  if (fs.existsSync(envPath)) {
    try {
      const lines = fs.readFileSync(envPath, 'utf8').split(/\r?\n/);
      for (const raw of lines) {
        const line = raw.trim();
        if (!line || line.startsWith('#')) continue;
        const eq = line.indexOf('=');
        if (eq <= 0) continue;
        const k = line.slice(0, eq).trim();
        let v = line.slice(eq + 1).trim();
        if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'"))) v = v.slice(1, -1);
        if (k === name && v) return v;
      }
    } catch (_) {
      return '';
    }
  }
  return '';
}

function loadStore() {
  let store = null;
  if (fs.existsSync(STORE_PATH)) {
    try {
      store = JSON.parse(fs.readFileSync(STORE_PATH, 'utf8'));
    } catch (_) {
      store = null;
    }
  }
  if (!store || typeof store !== 'object') store = {};
  if (!Array.isArray(store.attempts)) store.attempts = [];
  if (store.version !== STORE_VERSION || !store.answerKey || typeof store.answerKey !== 'object') {
    store.version = STORE_VERSION;
    store.answerKey = {};
  }
  for (const [k, def] of Object.entries(DEFAULT_ANSWER_KEY)) {
    if (!store.answerKey[k]) {
      store.answerKey[k] = Object.assign({}, def, { accepted: (def.accepted || []).slice() });
    }
  }
  saveStore(store);
  return store;
}

function saveStore(store) {
  fs.writeFileSync(STORE_PATH, JSON.stringify(store, null, 2), 'utf8');
}

const norm = {
  d: (s) => {
    const m = String(s || '').trim().match(/^(\d{1,2})[./-](\d{1,2})[./-](\d{4})$/);
    if (!m) return '';
    const dd = parseInt(m[1], 10);
    const mm = parseInt(m[2], 10);
    const yyyy = parseInt(m[3], 10);
    if (dd < 1 || dd > 31 || mm < 1 || mm > 12) return '';
    return `${dd}.${mm}.${yyyy}`;
  },
  u: (s) => String(s || '').toUpperCase().replace(/[^A-Z0-9]+/g, ' ').trim(),
  t: (s) => String(s || '').toUpperCase().replace(/[^A-Z0-9]/g, '').replace(/^US(?=\d)/, '').replace(/^0+/, ''),
  s: (s) => String(s || '').trim().toUpperCase()
};

const round2 = (n) => Math.round(n * 100) / 100;

function evaluateAnswers(submittedAnswers, store) {
  const ans = submittedAnswers && typeof submittedAnswers === 'object' ? submittedAnswers : {};
  const answerKey = store.answerKey || {};
  const sectionScores = {};
  const questionDetails = [];
  let total = 0;
  let pendingReviewCount = 0;

  for (const sec of ['B', 'C', 'D', 'E']) {
    const qs = IPR_SECTIONS[sec];
    const qWeight = SECTION_WEIGHTS[sec];
    let secGot = 0;
    const secMax = qs.length * qWeight;

    for (const q of qs) {
      const perField = qWeight / q.f.length;
      let qGot = 0;
      const fields = q.f.map((f, idx) => {
        const fk = `q${q.n}_${idx}`;
        const rawGiven = String(ans[fk] || '').trim();
        const entry = answerKey[fk] || { answer: '', accepted: [], verified: false, source: '' };
        const verified = !!entry.verified;
        if (!verified) {
          pendingReviewCount++;
          return {
            fieldKey: fk,
            label: f[0],
            type: f[1],
            given: rawGiven,
            verified: false,
            pendingReview: true,
            correct: false,
            mark: 0,
            maxMark: round2(perField),
            expected: '',
            accepted: []
          };
        }
        const fn = norm[f[1]];
        const normGiven = fn(rawGiven);
        const candidates = [entry.answer, ...(entry.accepted || [])].filter(Boolean);
        const isCorrect = normGiven !== '' && candidates.some((cand) => fn(cand) === normGiven);
        const mark = isCorrect ? perField : 0;
        qGot += mark;
        return {
          fieldKey: fk,
          label: f[0],
          type: f[1],
          given: rawGiven,
          verified: true,
          pendingReview: false,
          correct: isCorrect,
          mark: round2(mark),
          maxMark: round2(perField),
          expected: entry.answer,
          accepted: candidates
        };
      });

      secGot += qGot;
      total += qGot;
      questionDetails.push({
        n: q.n,
        sec,
        db: q.db,
        given: q.given,
        got: round2(qGot),
        max: qWeight,
        hasPending: fields.some((x) => x.pendingReview),
        fields
      });
    }

    sectionScores[sec] = { got: round2(secGot), max: secMax };
  }

  total = round2(total);
  const status = total >= IPR_PASS ? 'PASS' : 'FAIL';
  return { total, max: IPR_MAX, passMark: IPR_PASS, status, pendingReviewCount, sectionScores, questionDetails };
}

function getPublicQuestions() {
  const sections = {};
  for (const sec of ['B', 'C', 'D', 'E']) {
    sections[sec] = IPR_SECTIONS[sec].map((q) => ({
      n: q.n,
      db: q.db,
      marks: SECTION_WEIGHTS[sec],
      given: q.given,
      fields: q.f.map((f, idx) => ({
        key: `q${q.n}_${idx}`,
        label: f[0],
        type: f[1]
      }))
    }));
  }
  return {
    databases: DATABASES,
    sections,
    weights: SECTION_WEIGHTS,
    maxMarks: IPR_MAX,
    passMark: IPR_PASS
  };
}

function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    let body = '';
    req.on('data', (chunk) => {
      body += chunk;
      if (body.length > 512 * 1024) req.destroy(new Error('Payload too large'));
    });
    req.on('end', () => {
      try {
        resolve(JSON.parse(body || '{}'));
      } catch (_) {
        reject(new Error('Invalid JSON payload'));
      }
    });
    req.on('error', reject);
  });
}

function checkAdminAuth(req) {
  const sess = getAuthSession(req);
  if (sess && sess.role === 'admin') return true;
  const auth = req.headers.authorization || '';
  const token = auth.startsWith('Bearer ') ? auth.slice(7).trim() : '';
  if (!token) return false;
  const info = adminTokens.get(token);
  if (!info || Date.now() > info.exp) {
    adminTokens.delete(token);
    return false;
  }
  return true;
}

function verifyPassword(input, expected) {
  if (!input || !expected) return false;
  const a = Buffer.from(String(input), 'utf8');
  const b = Buffer.from(String(expected), 'utf8');
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

loadStore();

async function handleIprRoute(req, reqUrl, res, sendJson) {
  const pathname = reqUrl.pathname;

  if (req.method === 'GET' && pathname === '/api/ipr/questions') {
    sendJson(res, 200, getPublicQuestions());
    return true;
  }

  if (req.method === 'POST' && pathname === '/api/ipr/submit') {
    try {
      const body = await readJsonBody(req);
      const user = String(body.user || 'student').trim().slice(0, 120);
      const answers = body.answers && typeof body.answers === 'object' ? body.answers : {};
      const store = loadStore();
      const evaluated = evaluateAnswers(answers, store);
      const attempt = {
        id: `IPR-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`,
        user,
        at: Date.now(),
        answers,
        total: evaluated.total,
        max: evaluated.max,
        passMark: evaluated.passMark,
        status: evaluated.status,
        pendingReviewCount: evaluated.pendingReviewCount,
        sectionScores: evaluated.sectionScores,
        questionDetails: evaluated.questionDetails
      };
      store.attempts.push(attempt);
      saveStore(store);

      sendJson(res, 200, {
        attemptId: attempt.id,
        total: attempt.total,
        max: attempt.max,
        passMark: attempt.passMark,
        status: attempt.status,
        at: attempt.at
      });
    } catch (err) {
      sendJson(res, 400, { error: true, message: err.message || 'Invalid submission' });
    }
    return true;
  }

  if (req.method === 'POST' && pathname === '/api/ipr/admin/login') {
    try {
      const body = await readJsonBody(req);
      const pwCheck = verifyAdminPassword(body.password || '');
      if (!pwCheck.configured) {
        sendJson(res, 503, { error: true, message: 'Admin password is not configured on the server (set ADMIN_PASSWORD_HASH, ADMIN_PASSWORD, or IPR_ADMIN_PASSWORD).' });
        return true;
      }
      if (!pwCheck.ok) {
        sendJson(res, 401, { error: true, message: 'Incorrect Admin Password.' });
        return true;
      }
      const token = crypto.randomBytes(24).toString('hex');
      adminTokens.set(token, { exp: Date.now() + TOKEN_TTL_MS });
      sendJson(res, 200, { ok: true, token });
    } catch (err) {
      sendJson(res, 400, { error: true, message: err.message || 'Bad request' });
    }
    return true;
  }

  if (req.method === 'POST' && pathname === '/api/ipr/admin/logout') {
    const auth = req.headers.authorization || '';
    const token = auth.startsWith('Bearer ') ? auth.slice(7).trim() : '';
    if (token) adminTokens.delete(token);
    sendJson(res, 200, { ok: true });
    return true;
  }

  if (req.method === 'GET' && pathname === '/api/ipr/admin/overview') {
    if (!checkAdminAuth(req)) {
      sendJson(res, 401, { error: true, message: 'Admin authentication required.' });
      return true;
    }
    const store = loadStore();
    const answerKeys = [];
    for (const sec of ['B', 'C', 'D', 'E']) {
      for (const q of IPR_SECTIONS[sec]) {
        const qWeight = SECTION_WEIGHTS[sec];
        const perField = round2(qWeight / q.f.length);
        answerKeys.push({
          n: q.n,
          sec,
          db: DATABASES[q.db].name,
          marks: qWeight,
          given: q.given,
          fields: q.f.map((f, idx) => {
            const fk = `q${q.n}_${idx}`;
            const entry = store.answerKey[fk] || { answer: '', accepted: [], verified: false, source: '' };
            return {
              key: fk,
              label: f[0],
              type: f[1],
              maxMark: perField,
              answer: entry.answer || '',
              accepted: entry.accepted || [],
              verified: !!entry.verified,
              source: entry.source || ''
            };
          })
        });
      }
    }
    const unverified = answerKeys.flatMap((q) =>
      q.fields.filter((f) => !f.verified).map((f) => ({
        questionNumber: q.n,
        section: q.sec,
        db: q.db,
        given: q.given,
        fieldKey: f.key,
        label: f.label,
        type: f.type,
        source: f.source
      }))
    );
    sendJson(res, 200, {
      maxMarks: IPR_MAX,
      passMark: IPR_PASS,
      answerKeys,
      unverified,
      attempts: store.attempts.slice().reverse()
    });
    return true;
  }

  if (req.method === 'POST' && pathname === '/api/ipr/admin/verify') {
    if (!checkAdminAuth(req)) {
      sendJson(res, 401, { error: true, message: 'Admin authentication required.' });
      return true;
    }
    try {
      const body = await readJsonBody(req);
      const fk = String(body.fieldKey || '').trim();
      const answer = String(body.answer || '').trim();
      if (!DEFAULT_ANSWER_KEY[fk] || !answer) {
        sendJson(res, 400, { error: true, message: 'Valid fieldKey and non-empty answer are required.' });
        return true;
      }
      const extra = Array.isArray(body.accepted)
        ? body.accepted.map((x) => String(x || '').trim()).filter(Boolean)
        : String(body.accepted || '').split('|').map((x) => x.trim()).filter(Boolean);
      const accepted = Array.from(new Set([answer, ...extra]));
      const store = loadStore();
      store.answerKey[fk] = {
        answer,
        accepted,
        verified: true,
        source: String(body.source || 'Verified by Admin').trim()
      };
      store.attempts = store.attempts.map((att) => {
        const re = evaluateAnswers(att.answers || {}, store);
        return Object.assign({}, att, {
          total: re.total,
          status: re.status,
          pendingReviewCount: re.pendingReviewCount,
          sectionScores: re.sectionScores,
          questionDetails: re.questionDetails
        });
      });
      saveStore(store);
      sendJson(res, 200, { ok: true, fieldKey: fk, entry: store.answerKey[fk] });
    } catch (err) {
      sendJson(res, 400, { error: true, message: err.message || 'Failed to save verification' });
    }
    return true;
  }

  return false;
}

module.exports = {
  IPR_SECTIONS,
  DEFAULT_ANSWER_KEY,
  SECTION_WEIGHTS,
  IPR_MAX,
  IPR_PASS,
  handleIprRoute,
  checkAdminAuth,
  evaluateAnswers,
  getPublicQuestions,
  loadStore
};

const fs = require('fs');
const path = require('path');
const https = require('https');
const { getAuthSession, readEnvSetting } = require('./auth-backend');
const { readStore: readPortalStore, PROG_TRACKS } = require('./portal-backend');

const PLANNER_STORE_PATH = path.join(__dirname, 'planner-store.json');

function createDefaultPlanner() {
  return {
    version: 1,
    targetPackage: 'Regular Placement Package (5–7 LPA)',
    startDate: '2026-12-21',
    collegePlanWindow: { start: '2026-12-18', end: '2027-04-17' },
    finalTargetDate: '2027-04-30',
    sourceDocsNotice: 'Note: Second_Year_Action_Plan.pdf and Student Development Plan - S4.xlsx were not present in the local workspace; dates and milestones below reflect your provided S4 schedule.',
    priorities: {
      aptitudeInitialTarget: 4,
      cFocusSeparate: ['c2', 'c3'],
      thirdSlotSubject: 'Revision',
      rotateAfterC3: ['Python', 'Java', 'C++']
    },
    collegeTimetable: {
      collegeHours: '08:45 - 18:00',
      restHours: '18:00 - 19:00',
      slots: [
        { id: 'slot1', start: '19:00', end: '19:45', label: 'Slot 1: Aptitude Only', course: 'Aptitude', type: 'study', lockedSeparate: true },
        { id: 'brk1', start: '19:45', end: '20:00', label: 'Short Break', course: '', type: 'break' },
        { id: 'slot2', start: '20:00', end: '20:45', label: 'Slot 2: C Programming (Level 2 / Level 3)', course: 'C Programming', type: 'study' },
        { id: 'brk2', start: '20:45', end: '21:00', label: 'Short Break', course: '', type: 'break' },
        { id: 'slot3', start: '21:00', end: '21:30', label: 'Slot 3: Third Course / Revision', course: 'Revision', type: 'study', configurable: true }
      ],
      saturdayMode: 'college',
      sundayMode: 'holiday'
    },
    holidayTemplate: {
      eveningPreference: '17:00',
      slots: [
        { id: 'h1', start: '10:00', end: '11:00', label: 'Session 1', subject: '', type: 'study' },
        { id: 'hb1', start: '11:00', end: '11:15', label: 'Break', subject: '', type: 'break' },
        { id: 'h2', start: '11:15', end: '12:15', label: 'Session 2', subject: '', type: 'study' },
        { id: 'h3', start: '12:15', end: '13:00', label: 'Revision / Practice', subject: '', type: 'revision' },
        { id: 'hb2', start: '13:00', end: '14:00', label: 'Lunch & Rest', subject: '', type: 'break' },
        { id: 'h4', start: '14:00', end: '15:00', label: 'Session 3', subject: '', type: 'study' },
        { id: 'hb3', start: '15:00', end: '15:15', label: 'Break', subject: '', type: 'break' },
        { id: 'h5', start: '15:15', end: '16:15', label: 'Session 4', subject: '', type: 'study' },
        { id: 'hb4', start: '16:15', end: '17:00', label: 'Rest / Flexible Evening Break', subject: '', type: 'break' },
        { id: 'h6', start: '17:00', end: '18:00', label: 'Evening Practice Session', subject: '', type: 'practice' },
        { id: 'hb5', start: '18:00', end: '19:00', label: 'Break', subject: '', type: 'break' },
        { id: 'h7', start: '19:00', end: '20:00', label: 'Revision', subject: '', type: 'revision' }
      ]
    },
    holidays: [
      { id: 'hol_ny', start: '2026-12-31', end: '2027-01-04', title: 'Festival Leave (Dec 31 – Jan 4)', availability: 'unavailable', subjects: [], notes: 'Unavailable for study. No tasks scheduled.' },
      { id: 'hol_pongal', start: '2027-01-14', end: '2027-01-18', title: 'Pongal & Thai Poosam Festival Leave', availability: 'pending_subjects', subjects: [], notes: 'Configurable full-day holiday period. Add subjects when ready.' },
      { id: 'hol_feb', start: '2027-02-26', end: '2027-03-02', title: 'Holiday Block (Feb 26 – Mar 2)', availability: 'pending_subjects', subjects: [], notes: 'Potential full-day study availability pending subject list.' },
      { id: 'hol_mar11', start: '2027-03-11', end: '2027-03-11', title: 'Holiday (Mar 11)', availability: 'pending_subjects', subjects: [], notes: 'Potential full-day study availability.' },
      { id: 'hol_mar25', start: '2027-03-25', end: '2027-03-29', title: 'Holiday Block (Mar 25 – Mar 29)', availability: 'pending_subjects', subjects: [], notes: 'Potential full-day study availability pending subject list.' },
      { id: 'hol_apr14', start: '2027-04-14', end: '2027-04-14', title: 'Holiday (Apr 14)', availability: 'pending_subjects', subjects: [], notes: 'Potential full-day study availability.' }
    ],
    milestones: [
      { id: 'ms_py', title: 'Python Levels 1–4', start: '2026-12-19', due: '2027-01-09', done: false },
      { id: 'ms_c', title: 'C Programming Levels 1–5', start: '2026-12-21', due: '2027-02-08', done: false },
      { id: 'ms_java', title: 'Java Levels 1–3', start: '2027-01-23', due: '2027-02-20', done: false },
      { id: 'ms_ds', title: 'Data Structures Levels 1–3', start: '2027-02-13', due: '2027-04-10', done: false },
      { id: 'ms_db', title: 'Database Programming Level 3', start: '2027-02-01', due: '2027-03-13', done: false },
      { id: 'ms_cert', title: 'Technical Certification', start: '2027-03-01', due: '2027-03-30', done: false },
      { id: 'ms_hack', title: 'Hackathon Participation', start: '2027-03-15', due: '2027-04-01', done: false },
      { id: 'ms_cap', title: 'Capstone Project (1)', start: '2027-03-15', due: '2027-04-10', done: false },
      { id: 'ms_nptel', title: 'NPTEL Completion', start: '2027-02-01', due: '2027-04-14', done: false }
    ],
    externalCourseProgress: {
      ds: { doneLevels: 0, targetLevels: 5, targetDate: '2027-04-10', title: 'Data Structures' },
      linux: { doneLevels: 0, targetLevels: 3, targetDate: '2027-03-20', title: 'Linux' },
      db: { doneLevels: 0, targetLevels: 3, targetDate: '2027-03-13', title: 'Database Programming' },
      ml: { doneLevels: 0, targetLevels: 2, targetDate: '2027-04-15', title: 'Machine Learning', prereq: 'Python Level 3 -> ML L1; ML L1 -> ML L2' },
      dl: { doneLevels: 0, targetLevels: 2, targetDate: '2027-04-20', title: 'Deep Learning', prereq: 'Python Level 3 -> DL L1; DL L1 -> DL L2' },
      dsci: { doneLevels: 0, targetLevels: 2, targetDate: '2027-04-25', title: 'Data Science', prereq: 'Python Level 3 -> DS L1; DS L1 -> DS L2' },
      cse_core: { doneLevels: 0, targetLevels: 1, targetDate: '2027-04-15', title: 'CSE Core Concepts' }
    },
    placementReadiness: {
      capstoneDone: false,
      mockInterviewsDone: 0,
      mockInterviewsTarget: 10,
      resumeAtsDone: false,
      behaviouralDone: 0,
      behaviouralTarget: 5,
      cgpa: 0,
      noStandingArrears: true
    },
    tasks: [
      { id: 't_apt_1', title: 'Complete Aptitude Levels 1A–1D videos & MCQs (first 4 levels priority)', course: 'Aptitude', period: 'weekly', targetDate: '2027-01-10', completed: false, completedAt: null, history: [] },
      { id: 't_c2_1', title: 'Practice C Level 2 Loop Constructs (Sets 1–10)', course: 'C Programming', period: 'daily', targetDate: '2026-12-30', completed: false, completedAt: null, history: [] },
      { id: 't_c3_1', title: 'Practice C Level 3 Array Operations (Sets 1–10)', course: 'C Programming', period: 'weekly', targetDate: '2027-01-20', completed: false, completedAt: null, history: [] },
      { id: 't_c3_done', title: 'Complete all C Level 3 levels to unlock Python rotation', course: 'C Programming', period: 'monthly', targetDate: '2027-02-08', completed: false, completedAt: null, history: [] }
    ],
    revisions: [],
    linuxWatched: {},
    linuxLevels: [
      {
        level: 1,
        title: 'Linux Level 1 – CLI Basics & Essential Commands',
        videos: [
          { order: 1, videoId: 'YHFzr-akOas', url: 'https://youtu.be/YHFzr-akOas', title: 'Linux Command Line Tutorial For Beginners 1 - Introduction', channelTitle: 'ProgrammingKnowledge', lang: 'en', duration: '7:58' },
          { order: 2, videoId: 'rFwdniyo0CM', url: 'https://youtu.be/rFwdniyo0CM', title: '30 Essential Linux Commands You Must Know || Linux / Unix for Beginners', channelTitle: 'Sundeep Saradhi Kanthety', lang: 'en-IN', duration: '40:39' }
        ]
      },
      {
        level: 2,
        title: 'Linux Level 2 – Linux Files & Interview Fundamentals',
        videos: [
          { order: 3, videoId: 'xWF38MY3y6o', url: 'https://youtu.be/xWF38MY3y6o', title: 'PART1 - Linux Interview Questions For Beginners for Job and Exam', channelTitle: 'MPrashant Academy', lang: 'en', duration: '36:38' },
          { order: 4, videoId: 't9Mw-zrXSao', url: 'https://youtu.be/t9Mw-zrXSao', title: 'Working with Files in Linux (Basics in Ubuntu)', channelTitle: 'Caleb Curry', lang: 'en', duration: '11:38' }
        ]
      },
      {
        level: 3,
        title: 'Linux Level 3 – Managing Users & Administration',
        videos: [
          { order: 5, videoId: '19WOD84JFxA', url: 'https://youtu.be/19WOD84JFxA', title: 'Linux Crash Course -  Managing Users', channelTitle: 'Learn Linux TV', lang: 'en', duration: '32:59' }
        ]
      }
    ],
    linuxResources: []
  };
}

function readPlannerStore() {
  let base = { users: {}, publishedSchedule: null };
  if (fs.existsSync(PLANNER_STORE_PATH)) {
    try {
      const parsed = JSON.parse(fs.readFileSync(PLANNER_STORE_PATH, 'utf8'));
      if (parsed && typeof parsed === 'object') base = parsed;
    } catch (_) { }
  }
  if (!base.users || typeof base.users !== 'object') base.users = {};
  if (base.publishedSchedule !== undefined && base.publishedSchedule !== null && typeof base.publishedSchedule !== 'object') base.publishedSchedule = null;
  return base;
}

function writePlannerStore(data) {
  fs.writeFileSync(PLANNER_STORE_PATH, JSON.stringify(data, null, 2), 'utf8');
}

function ensureUserPlanner(store, email) {
  const key = String(email || '').trim().toLowerCase();
  if (!store.users[key]) {
    store.users[key] = createDefaultPlanner();
  }
  const pl = store.users[key];
  const def = createDefaultPlanner();
  if (!pl.collegeTimetable || !Array.isArray(pl.collegeTimetable.slots)) pl.collegeTimetable = def.collegeTimetable;
  if (!pl.holidayTemplate || !Array.isArray(pl.holidayTemplate.slots)) pl.holidayTemplate = def.holidayTemplate;
  if (!Array.isArray(pl.holidays)) pl.holidays = def.holidays;
  if (!Array.isArray(pl.milestones)) pl.milestones = def.milestones;
  if (!pl.externalCourseProgress) pl.externalCourseProgress = def.externalCourseProgress;
  if (!pl.placementReadiness) pl.placementReadiness = def.placementReadiness;
  if (!Array.isArray(pl.tasks)) pl.tasks = def.tasks;
  if (!Array.isArray(pl.revisions)) pl.revisions = [];
  if (!Array.isArray(pl.linuxResources)) pl.linuxResources = [];
  if (!pl.linuxWatched || typeof pl.linuxWatched !== 'object') pl.linuxWatched = {};
  if (!Array.isArray(pl.linuxLevels) || !pl.linuxLevels.length) pl.linuxLevels = def.linuxLevels;
  if (!pl.priorities) pl.priorities = def.priorities;
  return pl;
}

function computeCourseProgress(email, planner) {
  const pStore = readPortalStore();
  const u = (pStore.users && pStore.users[email]) || { prog: {}, aptLevels: { watched: {}, results: {} } };
  const unlockPython = !!(pStore.settings && pStore.settings.unlockPython);
  const prog = u.prog || {};
  const countDone = (cat) => Object.keys((prog[cat] && prog[cat].done) || {}).length;
  const sumCats = (cats) => cats.reduce((acc, c) => acc + countDone(c), 0);
  const sumMax = (cats) => cats.reduce((acc, c) => acc + ((PROG_TRACKS[c] && PROG_TRACKS[c].sets) || 0), 0);

  const aptResults = (u.aptLevels && u.aptLevels.results) || {};
  const aptDone = Object.keys(aptResults).length;
  const c2Done = countDone('c2');
  const c2Total = PROG_TRACKS.c2.sets;
  const c3Done = countDone('c3');
  const c3Total = PROG_TRACKS.c3.sets;
  const c46Done = sumCats(['c4', 'c5', 'c6']);
  const c46Total = sumMax(['c4', 'c5', 'c6']);
  const py3Done = countDone('py1') === 5 && countDone('py2') === 5 && countDone('py3') === 5;
  const pyTargetDone = sumCats(['py1', 'py2', 'py3']);
  const pyAllDone = sumCats(['py1', 'py2', 'py3', 'py4', 'py5', 'py6']);
  const javaTargetDone = sumCats(['jv1', 'jv2', 'jv3']);
  const cppTargetDone = sumCats(['cpp1', 'cpp2', 'cpp3']);

  const c3Completed = c3Done >= c3Total;
  const pythonUnlocked = c3Completed || unlockPython;

  const courses = [
    { id: 'apt', name: 'Aptitude', source: 'portal', done: aptDone, target: 14, initialTarget: planner.priorities.aptitudeInitialTarget || 4, unit: 'Levels', targetDate: planner.finalTargetDate, prereq: 'None' },
    { id: 'c2', name: 'C Programming – Level 2', source: 'portal', done: c2Done, target: c2Total, unit: 'Sub-Levels', targetDate: '2027-02-08', prereq: 'C Level 1 (Completed)' },
    { id: 'c3', name: 'C Programming – Level 3', source: 'portal', done: c3Done, target: c3Total, unit: 'Sub-Levels', targetDate: '2027-02-08', prereq: 'C Level 2' },
    { id: 'c_adv', name: 'C Programming – Levels 4–6', source: 'portal', done: c46Done, target: c46Total, unit: 'Sets', targetDate: '2027-02-08', prereq: 'C Level 3' },
    { id: 'python', name: 'Python (Regular Target L1–3 · All 6 Available)', source: 'portal', done: pyTargetDone, target: 15, totalAvailableSets: 30, doneAllSets: pyAllDone, unit: 'Sets (L1–3)', targetDate: '2027-01-09', prereq: pythonUnlocked ? 'Unlocked' : 'C Level 3' },
    { id: 'java', name: 'Java (Regular Target L1–3 · L1–5 Available)', source: 'portal', done: javaTargetDone, target: 15, unit: 'Sets (L1–3)', targetDate: '2027-02-20', prereq: 'None' },
    { id: 'cpp', name: 'C++ (Regular Target L1–3)', source: 'portal', done: cppTargetDone, target: 15, unit: 'Sets (L1–3)', targetDate: '2027-02-20', prereq: 'None' },
    { id: 'ipr', name: 'IPR', source: 'portal', done: 0, target: 1, unit: 'Assessment', targetDate: planner.finalTargetDate, prereq: 'None' }
  ];

  const ext = planner.externalCourseProgress || {};
  Object.entries(ext).forEach(([id, info]) => {
    let prereqText = info.prereq || 'None';
    if (['ml', 'dl', 'dsci'].includes(id)) {
      const doneLv = Math.max(0, Number(info.doneLevels || 0));
      prereqText = py3Done
        ? (doneLv >= 1 ? 'Level 1 Unlocked & Completed ✓ · Level 2 Unlocked ✓' : 'Python Level 3 Completed ✓ -> Level 1 Unlocked (Level 2 unlocks after Level 1)')
        : 'Locked · Complete Python Level 3 first (no Java prerequisite)';
    }
    courses.push({
      id,
      name: info.title,
      source: 'planner',
      done: Math.min(info.targetLevels, Math.max(0, Number(info.doneLevels || 0))),
      target: Number(info.targetLevels || 1),
      unit: 'Levels',
      targetDate: info.targetDate || planner.finalTargetDate,
      prereq: prereqText
    });
  });

  const todayIso = new Date().toISOString().slice(0, 10);
  const targetMs = new Date(planner.finalTargetDate + 'T00:00:00Z').getTime();
  const startMs = new Date(planner.startDate + 'T00:00:00Z').getTime();
  const nowMs = Date.now();
  const daysRemaining = Math.max(0, Math.ceil((targetMs - nowMs) / 86400000));

  const tasks = planner.tasks || [];
  const completedTasks = tasks.filter(t => t.completed).length;
  const remainingTasks = tasks.filter(t => !t.completed).length;
  const delayedTasks = tasks.filter(t => !t.completed && t.targetDate && t.targetDate < todayIso);

  // Actual vs planned % using real completed units & milestones
  const totalCourseUnits = courses.reduce((s, c) => s + c.target, 0) + (planner.milestones || []).length;
  const doneCourseUnits = courses.reduce((s, c) => s + Math.min(c.target, c.done), 0) + (planner.milestones || []).filter(m => m.done).length;
  const actualPct = totalCourseUnits ? Math.round((doneCourseUnits / totalCourseUnits) * 100) : 0;

  let plannedPct = 0;
  if (nowMs > startMs && targetMs > startMs) {
    plannedPct = Math.min(100, Math.round(((nowMs - startMs) / (targetMs - startMs)) * 100));
  }

  let status = 'On Track';
  if (delayedTasks.length > 2 || (plannedPct - actualPct) >= 20) status = 'Behind Schedule';
  else if (delayedTasks.length > 0 || (plannedPct - actualPct) >= 8) status = 'Needs Attention';

  return {
    todayIso,
    daysRemaining,
    plannedPct,
    actualPct,
    doneUnits: doneCourseUnits,
    totalUnits: totalCourseUnits,
    completedTasks,
    remainingTasks,
    delayedTasks,
    status,
    pythonUnlocked,
    c3Completed,
    courses
  };
}

function parseYouTubeVideoId(raw) {
  const s = String(raw || '').trim();
  const m = s.match(/youtu\.be\/([A-Za-z0-9_-]{11})/) ||
    s.match(/[?&]v=([A-Za-z0-9_-]{11})/) ||
    s.match(/youtube\.com\/(?:embed|shorts|live)\/([A-Za-z0-9_-]{11})/) ||
    (/^[A-Za-z0-9_-]{11}$/.test(s) ? [null, s] : null);
  return m ? m[1] : '';
}

function fetchHttpsJson(url) {
  return new Promise((resolve, reject) => {
    const r = https.get(url, { timeout: 9000 }, (res) => {
      let raw = '';
      res.on('data', c => { raw += c; });
      res.on('end', () => {
        try {
          resolve({ status: res.statusCode, data: JSON.parse(raw || '{}') });
        } catch (e) { reject(e); }
      });
    });
    r.on('timeout', () => r.destroy(new Error('YouTube API timeout')));
    r.on('error', reject);
  });
}

function readJsonBody(req, maxBytes = 128 * 1024) {
  return new Promise((resolve, reject) => {
    let raw = '', sz = 0;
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

async function handlePlannerRoute(req, reqUrl, res, sendJson) {
  const pathname = reqUrl.pathname;
  const sess = getAuthSession(req);
  if (!sess) {
    sendJson(res, 401, { ok: false, code: 'AUTH_REQUIRED', err: 'Please sign in to access your study planner.' });
    return true;
  }

  const store = readPlannerStore();
  const planner = ensureUserPlanner(store, sess.email);

  if (req.method === 'GET' && pathname === '/api/planner') {
    const pStore = readPortalStore();
    const showSchedule = !(pStore.settings && pStore.settings.showSchedule === false);
    writePlannerStore(store);
    sendJson(res, 200, {
      ok: true,
      showSchedule,
      publishedSchedule: showSchedule ? (store.publishedSchedule || null) : null,
      planner,
      summary: computeCourseProgress(sess.email, planner)
    });
    return true;
  }

  if (req.method === 'POST' && pathname === '/api/planner/update') {
    const body = await readJsonBody(req);
    if (body.priorities && typeof body.priorities === 'object') {
      if (typeof body.priorities.thirdSlotSubject === 'string') {
        planner.priorities.thirdSlotSubject = body.priorities.thirdSlotSubject.trim().slice(0, 60) || 'Revision';
      }
      if (Number.isFinite(Number(body.priorities.aptitudeInitialTarget))) {
        planner.priorities.aptitudeInitialTarget = Math.max(1, Math.min(14, Number(body.priorities.aptitudeInitialTarget)));
      }
    }
    if (body.collegeTimetable && typeof body.collegeTimetable === 'object') {
      if (Array.isArray(body.collegeTimetable.slots)) {
        planner.collegeTimetable.slots = body.collegeTimetable.slots.slice(0, 12).map((sl, i) => ({
          id: String(sl.id || `slot_${i}`),
          start: String(sl.start || '19:00').slice(0, 10),
          end: String(sl.end || '19:45').slice(0, 10),
          label: String(sl.label || 'Study Slot').slice(0, 80),
          course: sl.id === 'slot1' ? 'Aptitude' : String(sl.course || '').slice(0, 60),
          type: sl.type === 'break' ? 'break' : 'study',
          lockedSeparate: sl.id === 'slot1' || !!sl.lockedSeparate
        }));
      }
      if (typeof body.collegeTimetable.saturdayMode === 'string') planner.collegeTimetable.saturdayMode = body.collegeTimetable.saturdayMode;
      if (typeof body.collegeTimetable.sundayMode === 'string') planner.collegeTimetable.sundayMode = body.collegeTimetable.sundayMode;
    }
    if (body.holidayTemplate && Array.isArray(body.holidayTemplate.slots)) {
      planner.holidayTemplate.slots = body.holidayTemplate.slots.slice(0, 20).map((sl, i) => ({
        id: String(sl.id || `h_${i}`),
        start: String(sl.start || '10:00').slice(0, 10),
        end: String(sl.end || '11:00').slice(0, 10),
        label: String(sl.label || 'Session').slice(0, 80),
        subject: String(sl.subject || '').slice(0, 60),
        type: ['break', 'revision', 'practice'].includes(sl.type) ? sl.type : 'study'
      }));
    }
    if (Array.isArray(body.holidays)) {
      planner.holidays = body.holidays.slice(0, 40).map((h, i) => ({
        id: String(h.id || `hol_${Date.now()}_${i}`),
        start: String(h.start || '').slice(0, 16),
        end: String(h.end || h.start || '').slice(0, 16),
        title: String(h.title || 'Holiday').slice(0, 100),
        availability: ['unavailable', 'pending_subjects', 'available'].includes(h.availability) ? h.availability : 'pending_subjects',
        subjects: Array.isArray(h.subjects) ? h.subjects.map(s => String(s).trim()).filter(Boolean).slice(0, 12) : [],
        notes: String(h.notes || '').slice(0, 200)
      }));
    }
    if (Array.isArray(body.milestones)) {
      planner.milestones = body.milestones.slice(0, 25).map(m => ({
        id: String(m.id || ''),
        title: String(m.title || '').slice(0, 100),
        start: String(m.start || '').slice(0, 16),
        due: String(m.due || '').slice(0, 16),
        done: !!m.done
      }));
    }
    if (body.externalCourseProgress && typeof body.externalCourseProgress === 'object') {
      for (const [k, val] of Object.entries(body.externalCourseProgress)) {
        if (planner.externalCourseProgress[k] && val && typeof val === 'object') {
          const maxL = planner.externalCourseProgress[k].targetLevels;
          planner.externalCourseProgress[k].doneLevels = Math.max(0, Math.min(maxL, Number(val.doneLevels || 0)));
          if (typeof val.targetDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(val.targetDate)) {
            planner.externalCourseProgress[k].targetDate = val.targetDate;
          }
        }
      }
    }
    if (body.placementReadiness && typeof body.placementReadiness === 'object') {
      const pr = body.placementReadiness;
      planner.placementReadiness.capstoneDone = !!pr.capstoneDone;
      planner.placementReadiness.mockInterviewsDone = Math.max(0, Math.min(50, Number(pr.mockInterviewsDone || 0)));
      planner.placementReadiness.resumeAtsDone = !!pr.resumeAtsDone;
      planner.placementReadiness.behaviouralDone = Math.max(0, Math.min(20, Number(pr.behaviouralDone || 0)));
      planner.placementReadiness.cgpa = Math.max(0, Math.min(10, Number(pr.cgpa || 0)));
      planner.placementReadiness.noStandingArrears = !!pr.noStandingArrears;
    }
    writePlannerStore(store);
    sendJson(res, 200, { ok: true, planner, summary: computeCourseProgress(sess.email, planner) });
    return true;
  }

  if (req.method === 'POST' && pathname === '/api/planner/task') {
    const body = await readJsonBody(req);
    const action = String(body.action || 'add');
    if (action === 'add') {
      const title = String(body.title || '').trim().slice(0, 160);
      const course = String(body.course || 'C Programming').trim().slice(0, 60);
      const period = ['daily', 'weekly', 'monthly'].includes(body.period) ? body.period : 'daily';
      const targetDate = String(body.targetDate || planner.finalTargetDate).slice(0, 16);
      if (!title) { sendJson(res, 400, { ok: false, err: 'Task title is required.' }); return true; }
      planner.tasks.push({
        id: `t_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        title,
        course,
        period,
        targetDate,
        completed: false,
        completedAt: null,
        history: []
      });
    } else if (action === 'toggle') {
      const t = planner.tasks.find(x => x.id === body.id);
      if (!t) { sendJson(res, 404, { ok: false, err: 'Task not found.' }); return true; }
      t.completed = !t.completed;
      t.completedAt = t.completed ? new Date().toISOString().slice(0, 10) : null;
    } else if (action === 'reschedule') {
      const t = planner.tasks.find(x => x.id === body.id);
      const newDate = String(body.newDate || '').trim();
      if (!t || !/^\d{4}-\d{2}-\d{2}$/.test(newDate)) {
        sendJson(res, 400, { ok: false, err: 'Valid task and YYYY-MM-DD date required.' });
        return true;
      }
      t.history = Array.isArray(t.history) ? t.history : [];
      t.history.push({ fromDate: t.targetDate, toDate: newDate, at: new Date().toISOString(), reason: String(body.reason || 'Rescheduled').slice(0, 100) });
      t.targetDate = newDate;
    } else if (action === 'delete') {
      planner.tasks = planner.tasks.filter(x => x.id !== body.id);
    }
    writePlannerStore(store);
    sendJson(res, 200, { ok: true, planner, summary: computeCourseProgress(sess.email, planner) });
    return true;
  }

  if (req.method === 'POST' && pathname === '/api/planner/revision') {
    const body = await readJsonBody(req);
    const course = String(body.course || '').trim().slice(0, 60);
    const topic = String(body.topic || '').trim().slice(0, 140);
    const notes = String(body.notes || '').trim().slice(0, 400);
    if (!course || !topic) { sendJson(res, 400, { ok: false, err: 'Course and topic required.' }); return true; }
    planner.revisions.unshift({
      id: `rev_${Date.now()}`,
      date: new Date().toISOString().slice(0, 10),
      course,
      topic,
      notes
    });
    planner.revisions = planner.revisions.slice(0, 100);
    writePlannerStore(store);
    sendJson(res, 200, { ok: true, planner });
    return true;
  }

  // Linux Tamil YouTube resource manager (never fabricates links or comments)
  if (req.method === 'POST' && pathname === '/api/planner/linux-video') {
    const body = await readJsonBody(req);
    const action = String(body.action || 'add');
    if (action === 'toggle-watch') {
      const vid = String(body.videoId || '').trim();
      if (!vid) { sendJson(res, 400, { ok: false, err: 'videoId required.' }); return true; }
      planner.linuxWatched = planner.linuxWatched || {};
      if (planner.linuxWatched[vid]) delete planner.linuxWatched[vid];
      else planner.linuxWatched[vid] = Date.now();
      const doneLv = (planner.linuxLevels || []).filter(lv =>
        Array.isArray(lv.videos) && lv.videos.length > 0 && lv.videos.every(v => !!planner.linuxWatched[v.videoId])
      ).length;
      if (planner.externalCourseProgress && planner.externalCourseProgress.linux) {
        planner.externalCourseProgress.linux.doneLevels = Math.max(planner.externalCourseProgress.linux.doneLevels || 0, doneLv);
      }
      writePlannerStore(store);
      sendJson(res, 200, { ok: true, planner, summary: computeCourseProgress(sess.email, planner) });
      return true;
    }
    if (action === 'delete') {
      planner.linuxResources = planner.linuxResources.filter(v => v.id !== body.id);
      writePlannerStore(store);
      sendJson(res, 200, { ok: true, linuxResources: planner.linuxResources });
      return true;
    }
    const url = String(body.url || '').trim();
    const vid = parseYouTubeVideoId(url);
    if (!vid) {
      sendJson(res, 400, { ok: false, err: 'Enter a valid YouTube video URL or 11-character video ID.' });
      return true;
    }
    let title = String(body.title || '').trim();
    let description = String(body.description || '').trim();
    let channelTitle = '';
    let comments = Array.isArray(body.comments) ? body.comments.map(c => String(c).trim()).filter(Boolean) : [];
    let apiStatus = 'Saved user-provided details';

    const apiKey = readEnvSetting('YOUTUBE_API_KEY');
    if (apiKey) {
      try {
        const vRes = await fetchHttpsJson(`https://www.googleapis.com/youtube/v3/videos?part=snippet&id=${encodeURIComponent(vid)}&key=${encodeURIComponent(apiKey)}`);
        const item = vRes.status === 200 && Array.isArray(vRes.data.items) && vRes.data.items[0];
        if (item && item.snippet) {
          if (!title) title = item.snippet.title || '';
          if (!description) description = item.snippet.description || '';
          channelTitle = item.snippet.channelTitle || '';
          apiStatus = 'Fetched verified YouTube metadata';
        }
        const cRes = await fetchHttpsJson(`https://www.googleapis.com/youtube/v3/commentThreads?part=snippet&maxResults=5&order=relevance&videoId=${encodeURIComponent(vid)}&key=${encodeURIComponent(apiKey)}`);
        if (cRes.status === 200 && Array.isArray(cRes.data.items)) {
          const fetchedComments = cRes.data.items
            .map(it => it.snippet && it.snippet.topLevelComment && it.snippet.topLevelComment.snippet && it.snippet.topLevelComment.snippet.textDisplay)
            .filter(Boolean)
            .map(s => String(s).slice(0, 300));
          comments = [...fetchedComments, ...comments].slice(0, 8);
          if (fetchedComments.length) apiStatus += ' & real comments';
        }
      } catch (_) {
        apiStatus = 'YouTube metadata fetch unavailable; saved provided fields only';
      }
    } else {
      apiStatus = 'YOUTUBE_API_KEY not configured for live comment fetch; saved real user-entered fields only';
    }

    planner.linuxResources.unshift({
      id: `lin_${Date.now()}`,
      videoId: vid,
      url: `https://www.youtube.com/watch?v=${vid}`,
      title: title || `YouTube Linux Video (${vid})`,
      channelTitle,
      description: description.slice(0, 2000),
      comments,
      apiStatus,
      addedAt: new Date().toISOString().slice(0, 10)
    });
    writePlannerStore(store);
    sendJson(res, 200, { ok: true, linuxResources: planner.linuxResources });
    return true;
  }

  return false;
}

async function handleAdminScheduleRoute(req, reqUrl, res, sendJson, isAdminAuthorized) {
  if (reqUrl.pathname !== '/api/admin/schedule') return false;
  if (!isAdminAuthorized || !isAdminAuthorized(req)) {
    sendJson(res, 401, { ok: false, err: 'Admin authentication required.' });
    return true;
  }
  const store = readPlannerStore();
  if (!store.publishedSchedule) {
    const def = createDefaultPlanner();
    store.publishedSchedule = {
      startDate: def.startDate,
      finalTargetDate: def.finalTargetDate,
      priorities: def.priorities,
      collegeTimetable: def.collegeTimetable,
      tasks: def.tasks,
      savedAt: null,
      publishedAt: null
    };
  }
  const pStore = readPortalStore();
  const showSchedule = !(pStore.settings && pStore.settings.showSchedule === false);

  if (req.method === 'GET') {
    writePlannerStore(store);
    sendJson(res, 200, { ok: true, showSchedule, schedule: store.publishedSchedule });
    return true;
  }
  if (req.method === 'POST') {
    const body = await readJsonBody(req);
    const cur = store.publishedSchedule;
    if (typeof body.startDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(body.startDate)) cur.startDate = body.startDate;
    if (typeof body.finalTargetDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(body.finalTargetDate)) cur.finalTargetDate = body.finalTargetDate;
    if (body.priorities && typeof body.priorities === 'object') {
      if (Number.isFinite(Number(body.priorities.aptitudeInitialTarget))) {
        cur.priorities.aptitudeInitialTarget = Math.max(1, Math.min(14, Number(body.priorities.aptitudeInitialTarget)));
      }
      if (typeof body.priorities.thirdSlotSubject === 'string') {
        cur.priorities.thirdSlotSubject = body.priorities.thirdSlotSubject.trim().slice(0, 60) || 'Revision';
      }
    }
    if (body.collegeTimetable && Array.isArray(body.collegeTimetable.slots)) {
      cur.collegeTimetable.slots = body.collegeTimetable.slots.slice(0, 12).map((sl, i) => ({
        id: String(sl.id || `slot_${i}`),
        start: String(sl.start || '19:00').slice(0, 10),
        end: String(sl.end || '19:45').slice(0, 10),
        label: String(sl.label || 'Study Slot').slice(0, 80),
        course: sl.id === 'slot1' ? 'Aptitude' : String(sl.course || '').slice(0, 60),
        type: sl.type === 'break' ? 'break' : 'study',
        lockedSeparate: sl.id === 'slot1' || !!sl.lockedSeparate
      }));
    }
    if (Array.isArray(body.tasks)) {
      cur.tasks = body.tasks.slice(0, 40).map((t, i) => ({
        id: String(t.id || `adm_t_${i}`),
        title: String(t.title || '').trim().slice(0, 160),
        course: String(t.course || 'C Programming').trim().slice(0, 60),
        period: ['daily', 'weekly', 'monthly'].includes(t.period) ? t.period : 'daily',
        targetDate: String(t.targetDate || cur.finalTargetDate).slice(0, 16),
        completed: !!t.completed
      })).filter(t => t.title);
    }
    cur.savedAt = Date.now();
    if (body.publish === true) {
      cur.publishedAt = Date.now();
    }
    writePlannerStore(store);
    sendJson(res, 200, { ok: true, showSchedule, schedule: cur });
    return true;
  }
  return false;
}

module.exports = {
  handlePlannerRoute,
  handleAdminScheduleRoute,
  createDefaultPlanner
};

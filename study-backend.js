const crypto = require('crypto');
const db = require('./central-db');
const { getAuthSession } = require('./auth-backend');

const IST_TZ = 'Asia/Kolkata';

const PREDEFINED_SUBJECTS = [
  'C Programming',
  'Aptitude',
  'Data Structures & Algorithms (DSA)',
  'Python',
  'Java',
  'C++',
  'Linux',
  'Database Programming',
  'SQL / Database Programming',
  'Data Structures',
  'Computational Thinking',
  'Communication',
  'HTML / CSS / JavaScript',
  'NPTEL',
  'Certification',
  'Capstone Project',
  'Language',
  'Hackathon',
  'LeetCode 150',
  'Other Personal Targets'
];

const DEADLINE_CONFLICTS = [
  {
    id: 'conflict_py_l2_l3',
    subject: 'Python',
    summary: 'Python Levels 2 and 3 share the same official deadline (26 December 2026).',
    officialDates: ['2026-12-26', '2026-12-26'],
    recommendation: 'Set staggered personal preparation deadlines (e.g. Level 2 before Level 3) without changing official dates.'
  },
  {
    id: 'conflict_db_l3',
    subject: 'Database Programming',
    summary: 'Database Programming Level 3 shows 13 March 2027 in one roadmap section and 14 April 2027 in another.',
    officialDates: ['2027-03-13', '2027-04-14'],
    recommendation: 'Confirm final date with mentor; aim personal preparation by 13 March 2027 to stay safe.'
  },
  {
    id: 'conflict_db_l2_row',
    subject: 'Database Programming',
    summary: 'Database Programming Level 2 has a combined-row table interpretation requiring mentor clarification (08 April 2027 listed).',
    officialDates: ['2027-04-08'],
    recommendation: 'Verify exact Level 2 scope and cutoff with faculty mentor.'
  },
  {
    id: 'conflict_nptel_sem_end',
    subject: 'NPTEL',
    summary: 'NPTEL course/exam deadline is 14 April 2027 while the Semester IV heading ends on 13 April 2027.',
    officialDates: ['2027-04-14', '2027-04-13'],
    recommendation: 'Finish internal exam preparation ahead of 13 April 2027.'
  },
  {
    id: 'conflict_it_ds_l2',
    subject: 'Data Structures (IT)',
    summary: 'IT-conditional Data Structures Level 2 lists 17 April 2027, after the stated semester end (13 April 2027).',
    officialDates: ['2027-04-17', '2027-04-13'],
    recommendation: 'Kept under Conditional IT-Interested Targets until applicability and exact date are confirmed.'
  }
];

function buildSem4RoadmapSeed(userEmail) {
  const email = String(userEmail || '').trim().toLowerCase();
  const rows = [
    // Section A: All-Department Common Targets
    { id: `rm_${email}_com_ct`, section: 'common', subject: 'Computational Thinking', targetLabel: 'Level 8 (Common Target)', officialDeadline: '2027-02-24' },
    { id: `rm_${email}_com_c`, section: 'common', subject: 'C Programming', targetLabel: 'Level 5 (Common Target)', officialDeadline: '2027-02-08' },
    { id: `rm_${email}_com_apt`, section: 'common', subject: 'Aptitude', targetLabel: 'Level 4 (Common Target)', officialDeadline: '2027-03-15' },
    { id: `rm_${email}_com_comm`, section: 'common', subject: 'Communication', targetLabel: 'Level 3 (Common Target)', officialDeadline: '2027-03-30' },
    { id: `rm_${email}_com_nptel`, section: 'common', subject: 'NPTEL', targetLabel: '1 Course + Exam', officialDeadline: '2027-04-14', conflictNote: 'Conflict: Semester heading ends 13 April 2027 while NPTEL states 14 April 2027.' },
    { id: `rm_${email}_com_cert`, section: 'common', subject: 'Certification', targetLabel: 'Level 1 (Common Target)', officialDeadline: '2027-03-30' },
    { id: `rm_${email}_com_lang`, section: 'common', subject: 'Language', targetLabel: 'Level 1 (Common Target)', officialDeadline: '2027-04-01' },
    { id: `rm_${email}_com_hack`, section: 'common', subject: 'Hackathon', targetLabel: 'Participate in 1 Hackathon', officialDeadline: '2027-04-01' },
    { id: `rm_${email}_com_cap`, section: 'common', subject: 'Capstone Project', targetLabel: '1 Capstone Project', officialDeadline: '2027-04-10' },

    // Section B: CS Cluster Technical Targets
    { id: `rm_${email}_cs_c1`, section: 'cs_cluster', subject: 'C Programming', targetLabel: 'C Programming Level 1', officialDeadline: '2026-12-21' },
    { id: `rm_${email}_cs_c2`, section: 'cs_cluster', subject: 'C Programming', targetLabel: 'C Programming Level 2', officialDeadline: '2026-12-28' },
    { id: `rm_${email}_cs_c3`, section: 'cs_cluster', subject: 'C Programming', targetLabel: 'C Programming Level 3', officialDeadline: '2027-01-11' },
    { id: `rm_${email}_cs_c4`, section: 'cs_cluster', subject: 'C Programming', targetLabel: 'C Programming Level 4', officialDeadline: '2027-01-25' },
    { id: `rm_${email}_cs_c5`, section: 'cs_cluster', subject: 'C Programming', targetLabel: 'C Programming Level 5', officialDeadline: '2027-02-08' },

    { id: `rm_${email}_cs_ct1`, section: 'cs_cluster', subject: 'Computational Thinking', targetLabel: 'Computational Thinking Level 1', officialDeadline: '2026-12-23' },
    { id: `rm_${email}_cs_ct2`, section: 'cs_cluster', subject: 'Computational Thinking', targetLabel: 'Computational Thinking Level 2', officialDeadline: '2026-12-30' },
    { id: `rm_${email}_cs_ct3`, section: 'cs_cluster', subject: 'Computational Thinking', targetLabel: 'Computational Thinking Level 3', officialDeadline: '2027-01-06' },
    { id: `rm_${email}_cs_ct4`, section: 'cs_cluster', subject: 'Computational Thinking', targetLabel: 'Computational Thinking Level 4', officialDeadline: '2027-01-13' },
    { id: `rm_${email}_cs_ct5`, section: 'cs_cluster', subject: 'Computational Thinking', targetLabel: 'Computational Thinking Level 5', officialDeadline: '2027-01-27' },
    { id: `rm_${email}_cs_ct6`, section: 'cs_cluster', subject: 'Computational Thinking', targetLabel: 'Computational Thinking Level 6', officialDeadline: '2027-02-03' },
    { id: `rm_${email}_cs_ct7`, section: 'cs_cluster', subject: 'Computational Thinking', targetLabel: 'Computational Thinking Level 7', officialDeadline: '2027-02-10' },
    { id: `rm_${email}_cs_ct8`, section: 'cs_cluster', subject: 'Computational Thinking', targetLabel: 'Computational Thinking Level 8', officialDeadline: '2027-02-24' },

    { id: `rm_${email}_cs_apt1`, section: 'cs_cluster', subject: 'Aptitude', targetLabel: 'Aptitude Level 1', officialDeadline: '2027-02-15' },
    { id: `rm_${email}_cs_apt2`, section: 'cs_cluster', subject: 'Aptitude', targetLabel: 'Aptitude Level 2', officialDeadline: '2027-02-22' },
    { id: `rm_${email}_cs_apt3`, section: 'cs_cluster', subject: 'Aptitude', targetLabel: 'Aptitude Level 3', officialDeadline: '2027-03-02' },
    { id: `rm_${email}_cs_apt4`, section: 'cs_cluster', subject: 'Aptitude', targetLabel: 'Aptitude Level 4', officialDeadline: '2027-03-15' },

    { id: `rm_${email}_cs_comm1`, section: 'cs_cluster', subject: 'Communication', targetLabel: 'Communication Level 1', officialDeadline: '2027-01-10' },
    { id: `rm_${email}_cs_comm2`, section: 'cs_cluster', subject: 'Communication', targetLabel: 'Communication Level 2', officialDeadline: '2027-02-20' },
    { id: `rm_${email}_cs_comm3`, section: 'cs_cluster', subject: 'Communication', targetLabel: 'Communication Level 3', officialDeadline: '2027-03-30' },

    { id: `rm_${email}_cs_py1`, section: 'cs_cluster', subject: 'Python', targetLabel: 'Python Level 1', officialDeadline: '2026-12-19' },
    { id: `rm_${email}_cs_py2`, section: 'cs_cluster', subject: 'Python', targetLabel: 'Python Level 2', officialDeadline: '2026-12-26', conflictNote: 'Conflict: Python Level 2 and Level 3 share 26 December 2026.' },
    { id: `rm_${email}_cs_py3`, section: 'cs_cluster', subject: 'Python', targetLabel: 'Python Level 3', officialDeadline: '2026-12-26', conflictNote: 'Conflict: Python Level 2 and Level 3 share 26 December 2026.' },
    { id: `rm_${email}_cs_py4`, section: 'cs_cluster', subject: 'Python', targetLabel: 'Python Level 4', officialDeadline: '2027-01-09' },

    { id: `rm_${email}_cs_java1`, section: 'cs_cluster', subject: 'Java', targetLabel: 'Java Level 1', officialDeadline: '2027-01-23' },
    { id: `rm_${email}_cs_java2`, section: 'cs_cluster', subject: 'Java', targetLabel: 'Java Level 2', officialDeadline: '2027-01-30' },
    { id: `rm_${email}_cs_java3`, section: 'cs_cluster', subject: 'Java', targetLabel: 'Java Level 3', officialDeadline: '2027-02-20' },

    { id: `rm_${email}_cs_ds1`, section: 'cs_cluster', subject: 'Data Structures', targetLabel: 'Data Structures Level 1', officialDeadline: '2027-02-13' },
    { id: `rm_${email}_cs_ds2`, section: 'cs_cluster', subject: 'Data Structures', targetLabel: 'Data Structures Level 2', officialDeadline: '2027-03-13' },
    { id: `rm_${email}_cs_ds3`, section: 'cs_cluster', subject: 'Data Structures', targetLabel: 'Data Structures Level 3', officialDeadline: '2027-04-10' },

    { id: `rm_${email}_cs_web1`, section: 'cs_cluster', subject: 'HTML / CSS / JavaScript', targetLabel: 'HTML / CSS / JavaScript Level 1', officialDeadline: '2027-03-22' },

    { id: `rm_${email}_cs_db1`, section: 'cs_cluster', subject: 'Database Programming', targetLabel: 'Database Programming Level 1', officialDeadline: '2027-04-01' },
    { id: `rm_${email}_cs_db2`, section: 'cs_cluster', subject: 'Database Programming', targetLabel: 'Database Programming Level 2', officialDeadline: '2027-04-08', conflictNote: 'Conflict: Combined-row interpretation requires mentor confirmation.' },
    { id: `rm_${email}_cs_db3`, section: 'cs_cluster', subject: 'Database Programming', targetLabel: 'Database Programming Level 3', officialDeadline: '2027-04-14', conflictNote: 'Conflict: 13 March 2027 listed in one section vs 14 April 2027 in another.' },

    // Additional Milestones & Mentor-Confirmation Items (Sections E / Milestones)
    { id: `rm_${email}_ms_cert_enr`, section: 'mentor_confirm', subject: 'Certification', targetLabel: 'Certification Selection & Enrolment', officialDeadline: '2026-12-30' },
    { id: `rm_${email}_ms_cert_done`, section: 'mentor_confirm', subject: 'Certification', targetLabel: 'Certification Level 1 Completion', officialDeadline: '2027-03-30' },
    { id: `rm_${email}_ms_lang1`, section: 'mentor_confirm', subject: 'Language', targetLabel: 'Language Level 1 Completion', officialDeadline: '2027-04-01' },
    { id: `rm_${email}_ms_hack`, section: 'mentor_confirm', subject: 'Hackathon', targetLabel: 'Participate in 1 Internal / External Hackathon', officialDeadline: '2027-04-01' },
    { id: `rm_${email}_ms_cap1`, section: 'mentor_confirm', subject: 'Capstone Project', targetLabel: 'Problem Statement & Team Finalisation', officialDeadline: '2026-12-30' },
    { id: `rm_${email}_ms_cap2`, section: 'mentor_confirm', subject: 'Capstone Project', targetLabel: 'Design / Literature Review', officialDeadline: '2027-01-30' },
    { id: `rm_${email}_ms_cap3`, section: 'mentor_confirm', subject: 'Capstone Project', targetLabel: 'Build and Test', officialDeadline: '2027-03-10' },
    { id: `rm_${email}_ms_cap4`, section: 'mentor_confirm', subject: 'Capstone Project', targetLabel: 'Final Demo and Report', officialDeadline: '2027-04-10' },
    { id: `rm_${email}_ms_nptel1`, section: 'mentor_confirm', subject: 'NPTEL', targetLabel: 'NPTEL Enrolment', officialDeadline: '2027-01-30' },
    { id: `rm_${email}_ms_nptel2`, section: 'mentor_confirm', subject: 'NPTEL', targetLabel: 'NPTEL Course and Exam Completion', officialDeadline: '2027-04-14', conflictNote: 'Conflict: NPTEL lists 14 April 2027 vs semester heading 13 April 2027.' },

    // Section C: Conditional IT-Interested Targets (kept separate; applicable=false until confirmed)
    { id: `rm_${email}_it_lang2`, section: 'it_conditional', subject: 'Java / Python (IT Conditional)', targetLabel: 'Additional Level 2 (Java / Python)', officialDeadline: '2027-02-20', applicable: false, conflictNote: 'Conditional IT-interested requirement; verify applicability with mentor.' },
    { id: `rm_${email}_it_ds2`, section: 'it_conditional', subject: 'Data Structures (IT)', targetLabel: 'IT Data Structures Level 2', officialDeadline: '2027-04-17', applicable: false, conflictNote: 'Conflict: 17 April 2027 falls after stated semester end (13 April 2027).' },
    { id: `rm_${email}_it_lc1`, section: 'it_conditional', subject: 'LeetCode 150', targetLabel: 'Milestone 1 (Cumulative Total: 37 / 150)', officialDeadline: '2027-01-09', applicable: false },
    { id: `rm_${email}_it_lc2`, section: 'it_conditional', subject: 'LeetCode 150', targetLabel: 'Milestone 2 (Cumulative Total: 75 / 150)', officialDeadline: '2027-02-10', applicable: false },
    { id: `rm_${email}_it_lc3`, section: 'it_conditional', subject: 'LeetCode 150', targetLabel: 'Milestone 3 (Cumulative Total: 113 / 150)', officialDeadline: '2027-03-10', applicable: false },
    { id: `rm_${email}_it_lc4`, section: 'it_conditional', subject: 'LeetCode 150', targetLabel: 'Milestone 4 (Cumulative Total: 150 / 150)', officialDeadline: '2027-04-10', applicable: false }
  ];
  return rows.map((r, idx) => Object.assign({
    userEmail: email,
    personalDeadline: '',
    conflictNote: '',
    applicable: true,
    status: 'not_started',
    progressPct: 0,
    notes: '',
    completedDate: '',
    sortOrder: idx + 1
  }, r));
}

function getIstDateKey(ts = Date.now()) {
  try {
    return new Intl.DateTimeFormat('en-CA', {
      timeZone: IST_TZ,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit'
    }).format(new Date(ts));
  } catch (_) {
    return new Date(ts).toISOString().slice(0, 10);
  }
}

function isValidYmd(str) {
  return /^\d{4}-\d{2}-\d{2}$/.test(String(str || '').trim());
}

function addDaysYmd(ymd, deltaDays) {
  const base = Date.parse(ymd + 'T00:00:00Z');
  if (!Number.isFinite(base)) return ymd;
  return new Date(base + deltaDays * 86400000).toISOString().slice(0, 10);
}

function daysBetweenInclusive(startYmd, endYmd) {
  if (!isValidYmd(startYmd) || !isValidYmd(endYmd)) return 1;
  const s = Date.parse(startYmd + 'T00:00:00Z');
  const e = Date.parse(endYmd + 'T00:00:00Z');
  if (e < s) return 1;
  return Math.floor((e - s) / 86400000) + 1;
}

function daysDiff(fromYmd, toYmd) {
  if (!isValidYmd(fromYmd) || !isValidYmd(toYmd)) return 0;
  const a = Date.parse(fromYmd + 'T00:00:00Z');
  const b = Date.parse(toYmd + 'T00:00:00Z');
  return Math.round((b - a) / 86400000);
}

function computeTargetPlanMetrics(t, todayYmd) {
  const planned = Math.max(0, Number(t.plannedQty || 0));
  const completed = Math.max(0, Math.min(planned > 0 ? planned : Number.MAX_SAFE_INTEGER, Number(t.completedQty || 0)));
  const pending = Math.max(0, Number((planned - completed).toFixed(2)));
  const pct = planned > 0 ? Math.min(100, Math.round((completed / planned) * 1000) / 10) : (t.status === 'completed' ? 100 : 0);

  const effStart = isValidYmd(t.startDate) ? t.startDate : (t.targetDate || todayYmd);
  const effEnd = isValidYmd(t.endDate) ? t.endDate : (t.targetDate || effStart);
  const totalDays = daysBetweenInclusive(effStart, effEnd);
  const remAnchor = todayYmd > effStart ? todayYmd : effStart;
  const remainingDays = pending <= 0 ? 0 : (effEnd >= remAnchor ? daysBetweenInclusive(remAnchor, effEnd) : 1);
  const requiredDailyTarget = pending <= 0 ? 0 : Number((pending / Math.max(1, remainingDays)).toFixed(2));
  const weeklyTarget = pending <= 0 ? 0 : Number(Math.min(pending, requiredDailyTarget * Math.min(7, Math.max(1, remainingDays))).toFixed(2));

  const elapsedDays = effStart <= todayYmd ? Math.min(totalDays, daysBetweenInclusive(effStart, todayYmd)) : 0;
  const expectedDoneSoFar = totalDays > 0 ? Number(((planned / totalDays) * elapsedDays).toFixed(2)) : 0;
  const behindSchedule = pending > 0 && effStart <= todayYmd && completed < Math.floor(expectedDoneSoFar);

  let expectedCompletionDate = effEnd;
  if (pending > 0 && effStart <= todayYmd && elapsedDays > 0 && completed > 0) {
    const ratePerDay = completed / elapsedDays;
    if (ratePerDay > 0) {
      const daysNeeded = Math.ceil(pending / ratePerDay);
      expectedCompletionDate = addDaysYmd(todayYmd, daysNeeded);
    }
  }

  let indicator = 'grey';
  if (t.status === 'completed' || (planned > 0 && completed >= planned)) {
    indicator = 'green';
  } else if (t.status === 'carried_forward') {
    indicator = 'grey';
  } else if (effEnd && effEnd < todayYmd) {
    indicator = 'red';
  } else if (effEnd && daysDiff(todayYmd, effEnd) <= 3) {
    indicator = 'orange';
  } else if (effStart > todayYmd || t.status === 'in_progress') {
    indicator = 'lavender';
  }

  return {
    plannedQty: planned,
    completedQty: completed,
    pendingQty: pending,
    completionPct: pct,
    availableDays: totalDays,
    remainingDays,
    requiredDailyTarget,
    weeklyTarget,
    expectedDoneSoFar,
    behindSchedule,
    expectedCompletionDate,
    indicator
  };
}

function getMondayOfWeekYmd(ymd) {
  const d = new Date(ymd + 'T00:00:00Z');
  const day = d.getUTCDay(); // 0=Sun..6=Sat
  const diffToMon = day === 0 ? -6 : (1 - day);
  return addDaysYmd(ymd, diffToMon);
}

function readJsonBody(req, maxBytes = 128 * 1024) {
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

async function resolveOwnerStudentEmail(sess) {
  if (sess && sess.role === 'student' && sess.email) return sess.email.trim().toLowerCase();
  const regSt = await db.getRegistrationStatus();
  if (regSt && regSt.singleStudentEmail) return regSt.singleStudentEmail;
  return sess ? String(sess.email || '').trim().toLowerCase() : '';
}

async function ensureRoadmapSeeded(email) {
  const existing = await db.getStudyRoadmapForUser(email);
  if (!existing.length) {
    await db.seedStudyRoadmapRows(buildSem4RoadmapSeed(email));
    return db.getStudyRoadmapForUser(email);
  }
  return existing;
}

async function buildStudyOverview(email, opts = {}) {
  const todayYmd = getIstDateKey(Date.now());
  const selectedDate = isValidYmd(opts.date) ? String(opts.date) : todayYmd;
  const selectedMonth = /^\d{4}-\d{2}$/.test(String(opts.month || '')) ? String(opts.month) : selectedDate.slice(0, 7);
  const selectedYear = /^\d{4}$/.test(String(opts.year || '')) ? String(opts.year) : selectedMonth.slice(0, 4);

  const [targetsRaw, customSubjects, roadmapRaw, portalRec, linuxRec, dsaMap, prefsRaw] = await Promise.all([
    db.getStudyTargetsForUser(email),
    db.getStudySubjectsForUser(email),
    ensureRoadmapSeeded(email),
    db.getPortalUser(email),
    db.getLinuxUser(email),
    db.getDsaProgressMap(email),
    db.getReminderPrefs(email)
  ]);

  const targets = targetsRaw.map(t => Object.assign({}, t, computeTargetPlanMetrics(t, todayYmd)));
  const activeTargets = targets.filter(t => t.status !== 'carried_forward');

  // A. Daily Tracker (selectedDate)
  const dayTargets = targets.filter(t => {
    if (t.targetDate === selectedDate) return true;
    if (t.startDate && t.endDate && t.startDate <= selectedDate && selectedDate <= t.endDate && t.status !== 'carried_forward') return true;
    return false;
  });
  const dayActive = dayTargets.filter(t => t.status !== 'carried_forward');
  const dayPlanned = dayActive.reduce((s, t) => s + t.plannedQty, 0);
  const dayCompleted = dayActive.reduce((s, t) => s + t.completedQty, 0);
  const dayPending = dayActive.reduce((s, t) => s + t.pendingQty, 0);
  const dayCarryForward = dayActive.reduce((s, t) => s + Number(t.carryForwardQty || 0), 0);
  const dayMinutes = dayTargets.reduce((s, t) => s + Number(t.timeSpentMin || 0), 0);
  const dayPct = dayPlanned > 0 ? Math.min(100, Math.round((dayCompleted / dayPlanned) * 1000) / 10) : 0;

  // Check past un-completed targets before today that haven't been carried forward yet
  const uncarriedPastPending = activeTargets.filter(t => {
    const due = t.endDate || t.targetDate;
    return due && due < todayYmd && t.pendingQty > 0;
  });

  // B. Planned vs Actual (selectedDate & overall by subject)
  const makePlannedActualMap = (list) => {
    const map = {};
    for (const t of list) {
      if (t.status === 'carried_forward') continue;
      if (!map[t.subject]) {
        map[t.subject] = { subject: t.subject, unitType: t.unitType, planned: 0, completed: 0, pending: 0, carryForward: 0, pct: 0 };
      }
      map[t.subject].planned += t.plannedQty;
      map[t.subject].completed += t.completedQty;
      map[t.subject].pending += t.pendingQty;
      map[t.subject].carryForward += Number(t.carryForwardQty || 0);
    }
    return Object.values(map).map(row => {
      row.planned = Number(row.planned.toFixed(2));
      row.completed = Number(row.completed.toFixed(2));
      row.pending = Number(row.pending.toFixed(2));
      row.pct = row.planned > 0 ? Math.min(100, Math.round((row.completed / row.planned) * 1000) / 10) : 0;
      return row;
    });
  };

  // D. Weekly Tracker (7-day Mon..Sun window around selectedDate)
  const weekStart = getMondayOfWeekYmd(selectedDate);
  const weekEnd = addDaysYmd(weekStart, 6);
  const weekDays = [];
  for (let i = 0; i < 7; i++) {
    const dYmd = addDaysYmd(weekStart, i);
    const items = activeTargets.filter(t => t.targetDate === dYmd || (t.startDate && t.endDate && t.startDate <= dYmd && dYmd <= t.endDate));
    const p = items.reduce((s, t) => s + t.plannedQty, 0);
    const c = items.reduce((s, t) => s + t.completedQty, 0);
    weekDays.push({
      date: dYmd,
      planned: Number(p.toFixed(2)),
      completed: Number(c.toFixed(2)),
      pending: Number(Math.max(0, p - c).toFixed(2)),
      count: items.length,
      pct: p > 0 ? Math.min(100, Math.round((c / p) * 1000) / 10) : 0
    });
  }
  const weekTargets = activeTargets.filter(t => {
    const d = t.targetDate || t.endDate || t.startDate;
    return d >= weekStart && d <= weekEnd;
  });
  const weekPlanned = weekTargets.reduce((s, t) => s + t.plannedQty, 0);
  const weekCompleted = weekTargets.reduce((s, t) => s + t.completedQty, 0);
  const weekPending = weekTargets.reduce((s, t) => s + t.pendingQty, 0);
  const weekCarryForward = weekTargets.reduce((s, t) => s + Number(t.carryForwardQty || 0), 0);
  const weekPct = weekPlanned > 0 ? Math.min(100, Math.round((weekCompleted / weekPlanned) * 1000) / 10) : 0;
  const weekMissed = weekTargets.filter(t => {
    const due = t.endDate || t.targetDate;
    return due && due < todayYmd && t.pendingQty > 0;
  });
  const recoveryPlan = weekMissed.map(m => ({
    id: m.id,
    title: m.title,
    subject: m.subject,
    pendingQty: m.pendingQty,
    unitType: m.unitType,
    suggestion: `Carry forward ${m.pendingQty} ${m.unitType} to ${todayYmd} or distribute across the next 3 available days (${Number((m.pendingQty / 3).toFixed(1))}/day).`
  }));

  // Official College Roadmap status enrichment & indicator classification
  const roadmap = roadmapRaw.map(r => {
    const effDeadline = r.personalDeadline || r.officialDeadline;
    let indicator = 'grey';
    if (r.status === 'completed') indicator = 'green';
    else if (effDeadline && effDeadline < todayYmd) indicator = 'red';
    else if (effDeadline && daysDiff(todayYmd, effDeadline) <= 7) indicator = 'orange';
    else if (r.status === 'in_progress' || (effDeadline && effDeadline >= todayYmd)) indicator = 'lavender';
    return Object.assign({}, r, { effectiveDeadline: effDeadline, indicator });
  });

  // E. Monthly Tracker (selectedMonth)
  const monthTargets = activeTargets.filter(t => (t.targetDate || t.endDate || '').startsWith(selectedMonth));
  const monthPlanned = monthTargets.reduce((s, t) => s + t.plannedQty, 0);
  const monthCompleted = monthTargets.reduce((s, t) => s + t.completedQty, 0);
  const monthPending = monthTargets.reduce((s, t) => s + t.pendingQty, 0);
  const monthRoadmap = roadmap.filter(r => r.applicable && (r.effectiveDeadline || '').startsWith(selectedMonth));
  const monthCollegeDone = monthRoadmap.filter(r => r.status === 'completed').length;
  const monthCollegePending = monthRoadmap.filter(r => r.status !== 'completed').length;
  const monthPlacementTargets = monthTargets.filter(t => t.trackType === 'placement');
  const monthPlacementDone = monthPlacementTargets.reduce((s, t) => s + t.completedQty, 0);
  const monthPlacementPlan = monthPlacementTargets.reduce((s, t) => s + t.plannedQty, 0);
  const monthDelayed = monthTargets.filter(t => (t.endDate || t.targetDate) < todayYmd && t.pendingQty > 0);
  const monthPct = (monthPlanned + monthRoadmap.length) > 0
    ? Math.min(100, Math.round(((monthCompleted + monthCollegeDone) / (monthPlanned + monthRoadmap.length)) * 1000) / 10)
    : 0;

  // E2. Yearly Target & Month-wise Calendar Summary (selectedYear)
  const yearTargets = activeTargets.filter(t => (t.targetDate || t.endDate || '').startsWith(selectedYear));
  const yearPlanned = yearTargets.reduce((s, t) => s + t.plannedQty, 0);
  const yearCompleted = yearTargets.reduce((s, t) => s + t.completedQty, 0);
  const yearPending = yearTargets.reduce((s, t) => s + t.pendingQty, 0);
  const yearRoadmap = roadmap.filter(r => r.applicable && (r.effectiveDeadline || '').startsWith(selectedYear));
  const yearCollegeDone = yearRoadmap.filter(r => r.status === 'completed').length;
  const yearMonths = Array.from({ length: 12 }, (_, idx) => {
    const ym = `${selectedYear}-${String(idx + 1).padStart(2, '0')}`;
    const mTrgs = activeTargets.filter(t => (t.targetDate || t.endDate || '').startsWith(ym));
    const mp = mTrgs.reduce((s, t) => s + t.plannedQty, 0);
    const mc = mTrgs.reduce((s, t) => s + t.completedQty, 0);
    const mRm = roadmap.filter(r => r.applicable && (r.effectiveDeadline || '').startsWith(ym));
    const mRmDone = mRm.filter(r => r.status === 'completed').length;
    return {
      month: ym,
      planned: Number(mp.toFixed(2)),
      completed: Number(mc.toFixed(2)),
      collegeTotal: mRm.length,
      collegeCompleted: mRmDone,
      pct: (mp + mRm.length) > 0 ? Math.min(100, Math.round(((mc + mRmDone) / (mp + mRm.length)) * 1000) / 10) : 0
    };
  });
  const yearPct = (yearPlanned + yearRoadmap.length) > 0
    ? Math.min(100, Math.round(((yearCompleted + yearCollegeDone) / (yearPlanned + yearRoadmap.length)) * 1000) / 10)
    : 0;

  // F. Subject-wise Tracker (Official college completion vs personal prep separated)
  const allSubjectNames = [...new Set([...PREDEFINED_SUBJECTS, ...customSubjects.map(s => s.name), ...targets.map(t => t.subject)])];
  const subjectsSummary = allSubjectNames.map(subj => {
    const collegeItems = roadmap.filter(r => r.applicable && r.subject.toLowerCase().includes(subj.toLowerCase()));
    const collegeDone = collegeItems.filter(r => r.status === 'completed').length;
    const personalItems = activeTargets.filter(t => t.subject === subj);
    const personalPlan = personalItems.reduce((s, t) => s + t.plannedQty, 0);
    const personalDone = personalItems.reduce((s, t) => s + t.completedQty, 0);
    const personalPending = personalItems.reduce((s, t) => s + t.pendingQty, 0);
    return {
      subject: subj,
      collegeTotal: collegeItems.length,
      collegeCompleted: collegeDone,
      collegePct: collegeItems.length ? Math.round((collegeDone / collegeItems.length) * 100) : null,
      personalPlanned: Number(personalPlan.toFixed(2)),
      personalCompleted: Number(personalDone.toFixed(2)),
      personalPending: Number(personalPending.toFixed(2)),
      personalPct: personalPlan > 0 ? Math.min(100, Math.round((personalDone / personalPlan) * 1000) / 10) : null
    };
  }).filter(s => s.collegeTotal > 0 || s.personalPlanned > 0 || PREDEFINED_SUBJECTS.includes(s.subject));

  // Part 8: Placement Preparation Tracker (strictly separate from College targets)
  const prog = (portalRec && portalRec.prog) || {};
  const c1Done = Object.keys((prog.c1 && prog.c1.done) || {}).length;
  const c2Done = Object.keys((prog.c2 && prog.c2.done) || {}).length;
  const c3Done = Object.keys((prog.c3 && prog.c3.done) || {}).length;
  const aptResultsCount = Object.keys(((portalRec && portalRec.aptLevels && portalRec.aptLevels.results) || {})).length;
  const aptWatchedCount = Object.keys(((portalRec && portalRec.aptLevels && portalRec.aptLevels.watched) || {})).length;
  const dsaLevelsCompleted = Object.values(dsaMap || {}).filter(v => v && v.assessment && v.assessment.passed).length;
  const linuxWatchedCount = Object.keys((linuxRec && linuxRec.linuxWatched) || {}).length;

  const placementTargets = activeTargets.filter(t => t.trackType === 'placement');
  const sumPlacementBy = (pred) => {
    const rows = placementTargets.filter(pred);
    return {
      planned: Number(rows.reduce((s, t) => s + t.plannedQty, 0).toFixed(2)),
      completed: Number(rows.reduce((s, t) => s + t.completedQty, 0).toFixed(2)),
      pending: Number(rows.reduce((s, t) => s + t.pendingQty, 0).toFixed(2))
    };
  };
  const lcStats = (prefsRaw && prefsRaw.leetcodeStats) || { easy: 0, medium: 0, hard: 0 };
  const lcEasy = Math.max(0, Math.min(80, Number(lcStats.easy || 0)));
  const lcMed = Math.max(0, Math.min(50, Number(lcStats.medium || 0)));
  const lcHard = Math.max(0, Math.min(20, Number(lcStats.hard || 0)));

  const placementPrep = {
    cProgramming: Object.assign(sumPlacementBy(t => t.subject === 'C Programming'), { portalSetsCompleted: c1Done + c2Done + c3Done }),
    aptitude: Object.assign(sumPlacementBy(t => t.subject === 'Aptitude'), { portalLevelsCompleted: aptResultsCount, videosWatched: aptWatchedCount }),
    dsa: Object.assign(sumPlacementBy(t => t.subject.toLowerCase().includes('dsa') || t.subject === 'Data Structures'), { levelsCompleted: dsaLevelsCompleted }),
    revisionSessions: sumPlacementBy(t => (t.unitType === 'sessions' || /revis/i.test(t.title))),
    practiceAssessments: sumPlacementBy(t => (/assess|mock|test|practice/i.test(t.title))),
    linuxVideosWatched: linuxWatchedCount,
    totalPlacementPending: Number(placementTargets.reduce((s, t) => s + t.pendingQty, 0).toFixed(2)),
    leetcode: {
      easy: lcEasy,
      medium: lcMed,
      hard: lcHard,
      total: lcEasy + lcMed + lcHard,
      targetTotal: 150,
      easyTarget: 80,
      mediumTarget: 50,
      hardTarget: 20
    }
  };

  // Part 5: Unified Calendar Events (personal targets + roadmap items)
  const calendarEvents = [
    ...activeTargets.map(t => ({
      id: t.id,
      kind: 'target',
      title: t.title,
      subject: t.subject,
      trackType: t.trackType,
      startDate: t.startDate || t.targetDate,
      endDate: t.endDate || t.targetDate,
      date: t.targetDate || t.endDate,
      status: t.status,
      indicator: t.indicator,
      plannedQty: t.plannedQty,
      completedQty: t.completedQty,
      pendingQty: t.pendingQty,
      unitType: t.unitType
    })),
    ...roadmap.map(r => ({
      id: r.id,
      kind: 'roadmap',
      section: r.section,
      title: r.targetLabel,
      subject: r.subject,
      startDate: r.effectiveDeadline,
      endDate: r.effectiveDeadline,
      date: r.effectiveDeadline,
      officialDeadline: r.officialDeadline,
      personalDeadline: r.personalDeadline,
      applicable: r.applicable,
      status: r.status,
      indicator: r.indicator,
      conflictNote: r.conflictNote
    }))
  ];

  // Part 9: 6 Dashboard Summary Cards (no login/visitor clutter!)
  const applicableRoadmap = roadmap.filter(r => r.applicable && r.section !== 'it_conditional');
  const roadmapCompletedCount = applicableRoadmap.filter(r => r.status === 'completed').length;
  const upcomingDeadlinesCount = calendarEvents.filter(e => e.status !== 'completed' && e.applicable !== false && e.date >= todayYmd && daysDiff(todayYmd, e.date) <= 14).length;
  const totalActivePendingCount = activeTargets.filter(t => t.pendingQty > 0).length + applicableRoadmap.filter(r => r.status !== 'completed').length;
  const allTargetsPct = activeTargets.length
    ? Math.round((activeTargets.reduce((s, t) => s + t.completionPct, 0) / activeTargets.length))
    : 0;
  const collegeOverallPct = applicableRoadmap.length
    ? Math.round((roadmapCompletedCount / applicableRoadmap.length) * 100)
    : 0;

  const summaryCards = {
    todayTarget: { planned: Number(dayPlanned.toFixed(2)), completed: Number(dayCompleted.toFixed(2)), pending: Number(dayPending.toFixed(2)), pct: dayPct, count: dayActive.length },
    completedToday: { count: dayActive.filter(t => t.status === 'completed' || t.pendingQty <= 0).length, qty: Number(dayCompleted.toFixed(2)), minutes: dayMinutes },
    pendingTasks: { count: activeTargets.filter(t => t.pendingQty > 0).length, uncarriedPastCount: uncarriedPastPending.length, totalPendingWithCollege: totalActivePendingCount },
    weeklyProgress: { weekStart, weekEnd, planned: Number(weekPlanned.toFixed(2)), completed: Number(weekCompleted.toFixed(2)), pct: weekPct },
    upcomingDeadlines: { count: upcomingDeadlinesCount, nextEvent: calendarEvents.filter(e => e.status !== 'completed' && e.applicable !== false && e.date >= todayYmd).sort((a, b) => a.date.localeCompare(b.date))[0] || null },
    overallProgress: { studyPct: allTargetsPct, collegePct: collegeOverallPct, collegeCompleted: roadmapCompletedCount, collegeTotal: applicableRoadmap.length }
  };

  return {
    ok: true,
    today: todayYmd,
    selectedDate,
    selectedMonth,
    summaryCards,
    daily: {
      date: selectedDate,
      planned: Number(dayPlanned.toFixed(2)),
      completed: Number(dayCompleted.toFixed(2)),
      pending: Number(dayPending.toFixed(2)),
      carryForward: Number(dayCarryForward.toFixed(2)),
      timeSpentMin: dayMinutes,
      completionPct: dayPct,
      items: dayTargets,
      uncarriedPastPending
    },
    plannedVsActual: {
      dailyBySubject: makePlannedActualMap(dayActive),
      overallBySubject: makePlannedActualMap(activeTargets)
    },
    weekly: {
      weekStart,
      weekEnd,
      planned: Number(weekPlanned.toFixed(2)),
      completed: Number(weekCompleted.toFixed(2)),
      pending: Number(weekPending.toFixed(2)),
      carryForward: Number(weekCarryForward.toFixed(2)),
      completionPct: weekPct,
      days: weekDays,
      bySubject: makePlannedActualMap(weekTargets),
      missedTargets: weekMissed,
      recoveryPlan
    },
    monthly: {
      month: selectedMonth,
      planned: Number(monthPlanned.toFixed(2)),
      completed: Number(monthCompleted.toFixed(2)),
      pending: Number(monthPending.toFixed(2)),
      collegeCompleted: monthCollegeDone,
      collegePending: monthCollegePending,
      placementCompleted: Number(monthPlacementDone.toFixed(2)),
      placementPlanned: Number(monthPlacementPlan.toFixed(2)),
      delayedCount: monthDelayed.length,
      delayedTasks: monthDelayed,
      completionPct: monthPct
    },
    yearly: {
      year: selectedYear,
      planned: Number(yearPlanned.toFixed(2)),
      completed: Number(yearCompleted.toFixed(2)),
      pending: Number(yearPending.toFixed(2)),
      collegeCompleted: yearCollegeDone,
      collegeTotal: yearRoadmap.length,
      completionPct: yearPct,
      months: yearMonths
    },
    subjects: subjectsSummary,
    customSubjects,
    predefinedSubjects: PREDEFINED_SUBJECTS,
    placementPrep,
    roadmap,
    deadlineConflicts: DEADLINE_CONFLICTS,
    calendarEvents,
    targets
  };
}

async function handleStudyRoute(req, reqUrl, res, sendJson) {
  const pathname = reqUrl.pathname;
  if (!pathname.startsWith('/api/study/')) return false;

  const sess = await getAuthSession(req);
  if (!sess) {
    sendJson(res, 401, { ok: false, code: 'AUTH_REQUIRED', err: 'Please sign in to access your study tracker.' });
    return true;
  }
  const email = await resolveOwnerStudentEmail(sess);
  if (!email) {
    sendJson(res, 400, { ok: false, err: 'No student account found.' });
    return true;
  }

  try {
    if (req.method === 'GET' && pathname === '/api/study/overview') {
      const overview = await buildStudyOverview(email, {
        date: reqUrl.searchParams.get('date'),
        month: reqUrl.searchParams.get('month')
      });
      sendJson(res, 200, overview);
      return true;
    }

    if (req.method === 'POST' && pathname === '/api/study/targets') {
      const body = await readJsonBody(req);
      const todayYmd = getIstDateKey(Date.now());
      const title = String(body.title || '').trim().slice(0, 140);
      const subject = String(body.subject || 'Personal').trim().slice(0, 80) || 'Personal';
      if (!title) {
        sendJson(res, 400, { ok: false, err: 'Target name / title is required.' });
        return true;
      }
      const startDate = isValidYmd(body.startDate) ? String(body.startDate) : (isValidYmd(body.targetDate) ? String(body.targetDate) : todayYmd);
      const endDate = isValidYmd(body.endDate) ? String(body.endDate) : (isValidYmd(body.targetDate) ? String(body.targetDate) : startDate);
      const targetDate = isValidYmd(body.targetDate) ? String(body.targetDate) : endDate;

      const carryForwardQty = Math.max(0, Number(body.carryForwardQty || 0));
      const rawNew = body.newPlannedQty != null ? Number(body.newPlannedQty) : Number(body.plannedQty || body.totalWorkload || 1);
      const newPlannedQty = Math.max(0, rawNew);
      const plannedQty = Math.max(0.01, Number((newPlannedQty + carryForwardQty).toFixed(2)));
      const completedQty = Math.max(0, Math.min(plannedQty, Number(body.completedQty || 0)));
      const isDone = body.status === 'completed' || completedQty >= plannedQty;

      const id = 'trg_' + Date.now() + '_' + crypto.randomBytes(3).toString('hex');
      const created = await db.upsertStudyTarget({
        id,
        userEmail: email,
        title,
        subject,
        trackType: String(body.trackType || 'personal'),
        levelTopic: String(body.levelTopic || '').trim().slice(0, 120),
        unitType: String(body.unitType || 'tasks').trim().slice(0, 32),
        plannedQty,
        completedQty,
        carryForwardQty,
        newPlannedQty,
        timeSpentMin: Math.max(0, Number(body.timeSpentMin || 0)),
        startDate,
        endDate: endDate < startDate ? startDate : endDate,
        targetDate,
        originalDate: targetDate,
        completedDate: isDone ? (isValidYmd(body.completedDate) ? body.completedDate : todayYmd) : '',
        priority: ['high', 'medium', 'low'].includes(String(body.priority)) ? String(body.priority) : 'medium',
        status: isDone ? 'completed' : (completedQty > 0 ? 'in_progress' : 'not_started'),
        remarks: String(body.remarks || '').trim().slice(0, 400),
        meta: { dailyTargetHint: body.dailyTarget ? Number(body.dailyTarget) : null }
      });

      const overview = await buildStudyOverview(email, { date: targetDate });
      sendJson(res, 201, { ok: true, target: created, overview });
      return true;
    }

    if ((req.method === 'PATCH' || req.method === 'POST') && pathname === '/api/study/targets/update') {
      const body = await readJsonBody(req);
      const id = String(body.id || '').trim();
      const existing = id ? await db.getStudyTargetById(email, id) : null;
      if (!existing) {
        sendJson(res, 404, { ok: false, err: 'Study target not found.' });
        return true;
      }

      const todayYmd = getIstDateKey(Date.now());
      const nextCarry = body.carryForwardQty != null ? Math.max(0, Number(body.carryForwardQty)) : Number(existing.carryForwardQty || 0);
      let nextNew = existing.newPlannedQty;
      let nextPlanned = existing.plannedQty;
      if (body.newPlannedQty != null) {
        nextNew = Math.max(0, Number(body.newPlannedQty));
        nextPlanned = Math.max(0, Number((nextNew + nextCarry).toFixed(2)));
      } else if (body.plannedQty != null) {
        nextPlanned = Math.max(0, Number(body.plannedQty));
        nextNew = Math.max(0, Number((nextPlanned - nextCarry).toFixed(2)));
      }

      let nextCompleted = body.completedQty != null ? Math.max(0, Number(body.completedQty)) : Number(existing.completedQty || 0);
      if (nextPlanned > 0) nextCompleted = Math.min(nextPlanned, nextCompleted);

      let nextStatus = body.status != null ? String(body.status) : existing.status;
      if (body.status === 'completed') {
        nextCompleted = nextPlanned > 0 ? nextPlanned : Math.max(1, nextCompleted);
        nextStatus = 'completed';
      } else if (nextPlanned > 0 && nextCompleted >= nextPlanned) {
        nextStatus = 'completed';
      } else if (nextStatus === 'completed' && body.completedQty != null && nextCompleted < nextPlanned) {
        nextStatus = nextCompleted > 0 ? 'in_progress' : 'not_started';
      } else if (nextStatus !== 'carried_forward') {
        nextStatus = nextCompleted > 0 ? 'in_progress' : 'not_started';
      }

      const nextTargetDate = isValidYmd(body.targetDate) ? String(body.targetDate) : existing.targetDate;
      const nextStartDate = isValidYmd(body.startDate) ? String(body.startDate) : existing.startDate;
      const nextEndDate = isValidYmd(body.endDate) ? String(body.endDate) : (isValidYmd(body.targetDate) ? String(body.targetDate) : existing.endDate);
      const nextCompletedDate = nextStatus === 'completed'
        ? (existing.completedDate || todayYmd)
        : '';

      const updated = await db.upsertStudyTarget(Object.assign({}, existing, {
        title: body.title != null ? String(body.title).trim().slice(0, 140) || existing.title : existing.title,
        subject: body.subject != null ? String(body.subject).trim().slice(0, 80) || existing.subject : existing.subject,
        levelTopic: body.levelTopic != null ? String(body.levelTopic).trim().slice(0, 120) : existing.levelTopic,
        unitType: body.unitType != null ? String(body.unitType).trim().slice(0, 32) : existing.unitType,
        trackType: body.trackType != null ? String(body.trackType) : existing.trackType,
        plannedQty: nextPlanned,
        completedQty: nextCompleted,
        carryForwardQty: nextCarry,
        newPlannedQty: nextNew,
        timeSpentMin: body.timeSpentMin != null ? Math.max(0, Number(body.timeSpentMin)) : existing.timeSpentMin,
        startDate: nextStartDate,
        endDate: nextEndDate,
        targetDate: nextTargetDate,
        originalDate: existing.originalDate || existing.targetDate,
        completedDate: nextCompletedDate,
        priority: ['high', 'medium', 'low'].includes(String(body.priority)) ? String(body.priority) : existing.priority,
        status: nextStatus,
        remarks: body.remarks != null ? String(body.remarks).trim().slice(0, 400) : existing.remarks
      }));

      // Retire overdue or pending reminders automatically when completed or moved forward
      if (updated.status === 'completed' || updated.targetDate > todayYmd) {
        await db.deleteNotificationsByDedupKeys(email, [`overdue:trg:${updated.id}`, `due:trg:${updated.id}`, `pending:trg:${updated.id}`]);
      }

      if (updated.status === 'completed') {
        await db.upsertNotificationRow({
          id: 'ntf_done_' + crypto.randomBytes(4).toString('hex'),
          userEmail: email,
          category: 'completed',
          dedupKey: `done:trg:${updated.id}`,
          title: `Completed Target: ${updated.title}`,
          body: `${updated.completedQty}/${updated.plannedQty} ${updated.unitType} completed on ${updated.completedDate || todayYmd}.`,
          meta: { subject: updated.subject, relevantDate: updated.completedDate || todayYmd },
          createdAt: Date.now()
        });
      } else if (nextTargetDate !== existing.targetDate) {
        await db.upsertNotificationRow({
          id: 'ntf_mv_' + crypto.randomBytes(4).toString('hex'),
          userEmail: email,
          category: 'plan_update',
          dedupKey: `plan:move:${updated.id}:${updated.targetDate}`,
          title: `Rescheduled: ${updated.title}`,
          body: `Moved from ${existing.targetDate} to ${updated.targetDate} (original date ${updated.originalDate} preserved).`,
          meta: { subject: updated.subject, relevantDate: updated.targetDate },
          createdAt: Date.now()
        });
      }

      const overview = await buildStudyOverview(email, { date: body.viewDate || updated.targetDate, month: body.viewMonth });
      sendJson(res, 200, { ok: true, target: updated, overview });
      return true;
    }

    if (req.method === 'POST' && pathname === '/api/study/targets/carry-forward') {
      const body = await readJsonBody(req);
      const sourceId = String(body.id || '').trim();
      const source = sourceId ? await db.getStudyTargetById(email, sourceId) : null;
      if (!source) {
        sendJson(res, 404, { ok: false, err: 'Source target not found.' });
        return true;
      }
      const pendingQty = Math.max(0, Number((Number(source.plannedQty || 0) - Number(source.completedQty || 0)).toFixed(2)));
      if (pendingQty <= 0) {
        sendJson(res, 400, { ok: false, err: 'No pending work remains to carry forward.' });
        return true;
      }

      const todayYmd = getIstDateKey(Date.now());
      const defaultNextDate = source.targetDate >= todayYmd ? addDaysYmd(source.targetDate, 1) : todayYmd;
      const toDate = isValidYmd(body.toDate) ? String(body.toDate) : defaultNextDate;
      const newPlannedOnNextDay = Math.max(0, Number(body.newPlannedQty != null ? body.newPlannedQty : 0));

      // Check if student selected an existing target on toDate OR wants to merge by same subject if requested
      let destTarget = null;
      if (body.mergeIntoTargetId) {
        destTarget = await db.getStudyTargetById(email, String(body.mergeIntoTargetId));
      } else if (body.mergeSameSubject !== false) {
        const all = await db.getStudyTargetsForUser(email);
        destTarget = all.find(t =>
          t.id !== source.id &&
          t.status !== 'carried_forward' &&
          t.status !== 'completed' &&
          t.targetDate === toDate &&
          t.subject === source.subject
        ) || null;
      }

      let savedDest;
      if (destTarget) {
        const updatedCarry = Number((Number(destTarget.carryForwardQty || 0) + pendingQty).toFixed(2));
        const updatedNew = body.newPlannedQty != null ? newPlannedOnNextDay : Number(destTarget.newPlannedQty || destTarget.plannedQty || 0);
        const totalPlanned = Number((updatedCarry + updatedNew).toFixed(2));
        savedDest = await db.upsertStudyTarget(Object.assign({}, destTarget, {
          carryForwardQty: updatedCarry,
          newPlannedQty: updatedNew,
          plannedQty: totalPlanned,
          originalDate: destTarget.originalDate || source.originalDate || source.targetDate,
          meta: Object.assign({}, destTarget.meta || {}, { carriedFromIds: [...((destTarget.meta && destTarget.meta.carriedFromIds) || []), source.id] }),
          remarks: destTarget.remarks || `Includes ${updatedCarry} carried forward from ${source.originalDate || source.targetDate}`
        }));
      } else {
        const totalPlanned = Number((pendingQty + newPlannedOnNextDay).toFixed(2));
        const destId = 'trg_cf_' + Date.now() + '_' + crypto.randomBytes(3).toString('hex');
        savedDest = await db.upsertStudyTarget({
          id: destId,
          userEmail: email,
          title: body.title ? String(body.title).trim().slice(0, 140) : source.title,
          subject: source.subject,
          trackType: source.trackType,
          levelTopic: source.levelTopic,
          unitType: source.unitType,
          plannedQty: totalPlanned,
          completedQty: 0,
          carryForwardQty: pendingQty,
          newPlannedQty: newPlannedOnNextDay,
          timeSpentMin: 0,
          startDate: toDate,
          endDate: toDate,
          targetDate: toDate,
          originalDate: source.originalDate || source.targetDate,
          completedDate: '',
          priority: source.priority || 'high',
          status: 'not_started',
          remarks: `Carried forward ${pendingQty} from ${source.originalDate || source.targetDate}` + (newPlannedOnNextDay > 0 ? ` + ${newPlannedOnNextDay} new target` : ''),
          meta: { carriedFromId: source.id }
        });
      }

      // Mark source target carried_forward (never deleted, never marked completed!)
      await db.upsertStudyTarget(Object.assign({}, source, {
        status: 'carried_forward',
        meta: Object.assign({}, source.meta || {}, { carriedToDate: toDate, carriedToId: savedDest.id, carriedPendingQty: pendingQty })
      }));

      await db.deleteNotificationsByDedupKeys(email, [`overdue:trg:${source.id}`, `due:trg:${source.id}`]);
      await db.upsertNotificationRow({
        id: 'ntf_cf_' + crypto.randomBytes(4).toString('hex'),
        userEmail: email,
        category: 'plan_update',
        dedupKey: `plan:cf:${source.id}:${toDate}`,
        title: `Carried Forward: ${source.title}`,
        body: `${pendingQty} ${source.unitType} carried forward to ${toDate} (New Total Target: ${savedDest.plannedQty} ${savedDest.unitType}).`,
        meta: { subject: source.subject, relevantDate: toDate },
        createdAt: Date.now()
      });

      const overview = await buildStudyOverview(email, { date: body.viewDate || toDate });
      sendJson(res, 200, { ok: true, destination: savedDest, overview });
      return true;
    }

    if (req.method === 'POST' && pathname === '/api/study/targets/delete') {
      const body = await readJsonBody(req);
      const id = String(body.id || '').trim();
      if (!id) {
        sendJson(res, 400, { ok: false, err: 'Target id required.' });
        return true;
      }
      await db.deleteStudyTarget(email, id);
      await db.deleteNotificationsByDedupKeys(email, [`overdue:trg:${id}`, `due:trg:${id}`, `pending:trg:${id}`, `done:trg:${id}`]);
      const overview = await buildStudyOverview(email, { date: body.viewDate, month: body.viewMonth });
      sendJson(res, 200, { ok: true, overview });
      return true;
    }

    if (req.method === 'POST' && pathname === '/api/study/subjects') {
      const body = await readJsonBody(req);
      const name = String(body.name || '').trim().slice(0, 60);
      const category = ['college', 'placement', 'personal'].includes(String(body.category)) ? String(body.category) : 'personal';
      if (!name || name.length < 2) {
        sendJson(res, 400, { ok: false, err: 'Subject name must be at least 2 characters.' });
        return true;
      }
      const id = 'subj_' + crypto.createHash('sha1').update(email + '|' + name.toLowerCase()).digest('hex').slice(0, 12);
      await db.upsertStudySubject(email, { id, name, category, createdAt: Date.now() });
      const overview = await buildStudyOverview(email, { date: body.viewDate, month: body.viewMonth });
      sendJson(res, 201, { ok: true, overview });
      return true;
    }

    if (req.method === 'POST' && pathname === '/api/study/roadmap/update') {
      const body = await readJsonBody(req);
      const id = String(body.id || '').trim();
      if (!id) {
        sendJson(res, 400, { ok: false, err: 'Roadmap item id is required.' });
        return true;
      }
      const updated = await db.updateStudyRoadmapItem(email, id, {
        personalDeadline: body.personalDeadline != null ? (isValidYmd(body.personalDeadline) || body.personalDeadline === '' ? String(body.personalDeadline) : undefined) : undefined,
        status: ['not_started', 'in_progress', 'completed'].includes(String(body.status)) ? String(body.status) : undefined,
        progressPct: body.progressPct != null ? Number(body.progressPct) : undefined,
        applicable: typeof body.applicable === 'boolean' ? body.applicable : undefined,
        notes: body.notes != null ? String(body.notes).slice(0, 400) : undefined
      });
      if (!updated) {
        sendJson(res, 404, { ok: false, err: 'Roadmap item not found.' });
        return true;
      }
      if (updated.status === 'completed' || (updated.personalDeadline && updated.personalDeadline > getIstDateKey())) {
        await db.deleteNotificationsByDedupKeys(email, [`overdue:rm:${updated.id}`, `deadline:rm:${updated.id}`]);
      }
      if (updated.status === 'completed') {
        await db.upsertNotificationRow({
          id: 'ntf_rmdone_' + crypto.randomBytes(4).toString('hex'),
          userEmail: email,
          category: 'completed',
          dedupKey: `done:rm:${updated.id}`,
          title: `College Milestone Completed: ${updated.subject}`,
          body: `${updated.targetLabel} marked completed (Official deadline: ${updated.officialDeadline}).`,
          meta: { subject: updated.subject, relevantDate: updated.completedDate || getIstDateKey() },
          createdAt: Date.now()
        });
      }
      const overview = await buildStudyOverview(email, { date: body.viewDate, month: body.viewMonth });
      sendJson(res, 200, { ok: true, item: updated, overview });
      return true;
    }

    if (req.method === 'POST' && pathname === '/api/study/leetcode') {
      const body = await readJsonBody(req);
      const curPrefs = (await db.getReminderPrefs(email)) || {};
      const nextStats = {
        easy: Math.max(0, Math.min(80, Math.round(Number(body.easy || 0)))),
        medium: Math.max(0, Math.min(50, Math.round(Number(body.medium || 0)))),
        hard: Math.max(0, Math.min(20, Math.round(Number(body.hard || 0))))
      };
      await db.saveReminderPrefs(email, Object.assign({}, curPrefs, { leetcodeStats: nextStats }));
      const overview = await buildStudyOverview(email, { date: body.viewDate, month: body.viewMonth });
      sendJson(res, 200, { ok: true, overview });
      return true;
    }

    return false;
  } catch (err) {
    console.error('[STUDY BACKEND ERROR]', pathname, err && err.message ? err.message : err);
    sendJson(res, 400, { ok: false, err: err && err.message ? err.message : 'Invalid study tracker request.' });
    return true;
  }
}

module.exports = {
  handleStudyRoute,
  buildStudyOverview,
  ensureRoadmapSeeded,
  computeTargetPlanMetrics,
  getIstDateKey,
  PREDEFINED_SUBJECTS,
  DEADLINE_CONFLICTS
};

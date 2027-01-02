'use strict';

const { getAuthSession, getAdminSession } = require('./auth-backend');
const { loadQuestionBank } = require('./question-bank');
const { buildExpandedSqlCurriculum } = require('./sql-lab-level1');
const { DEFAULT_DSA_LEVELS } = require('./dsa-backend');
const db = require('./central-db');

const TRACK_SPECS = [
  {
    key: 'c',
    name: 'C',
    total: 185,
    cats: ['c1', 'c2', 'c3', 'c3b', 'c4', 'c5', 'c6'],
    tierNames: ['Beginner', 'Basic', 'Intermediate', 'Advanced', 'Expert']
  },
  {
    key: 'python',
    name: 'Python',
    total: 75,
    cats: ['py1', 'py2', 'py3', 'py4', 'py5', 'py6'],
    tierNames: ['Beginner', 'Basic', 'Intermediate', 'Advanced', 'Expert']
  },
  {
    key: 'java',
    name: 'Java',
    total: 62,
    cats: ['jv1', 'jv2', 'jv3', 'jv4', 'jv5'],
    tierNames: ['Beginner', 'Basic', 'Intermediate', 'Advanced', 'Expert']
  },
  {
    key: 'cpp',
    name: 'C++',
    total: 57,
    cats: ['cpp1', 'cpp2', 'cpp3', 'cpp4', 'cpp5'],
    tierNames: ['Beginner', 'Basic', 'Intermediate', 'Advanced', 'Expert']
  },
  {
    key: 'sql',
    name: 'SQL',
    total: 82,
    cats: [],
    tierNames: ['Level 1', 'Level 2', 'Level 3', 'Level 4', 'Level 5', 'Level 6', 'Level 7', 'Level 8', 'Level 9']
  },
  {
    key: 'dsa',
    name: 'DSA',
    total: 18,
    cats: [],
    tierNames: ['Level 1', 'Level 2', 'Level 3', 'Level 4', 'Level 5', 'Level 6', 'Level 7', 'Level 8']
  }
];

function getDynamicTotalPortalQuestions() {
  let sum = 0;
  try {
    const bank = loadQuestionBank();
    const CATS = (bank && bank.CATS) || {};
    for (const spec of TRACK_SPECS) {
      if (spec.cats && spec.cats.length) {
        let trackSum = 0;
        for (const ck of spec.cats) {
          const catObj = CATS[ck];
          if (catObj && !catObj.blocked && Array.isArray(catObj.qs)) {
            trackSum += catObj.qs.filter(Boolean).length;
          }
        }
        sum += trackSum > 0 ? trackSum : spec.total;
      } else if (spec.key === 'sql') {
        const sqlCurr = buildExpandedSqlCurriculum({});
        const sqlSum = (sqlCurr && Array.isArray(sqlCurr.levels))
          ? sqlCurr.levels.reduce((s, lv) => s + Number((lv.progress && lv.progress.totalQuestions) || 0), 0)
          : 0;
        sum += sqlSum > 0 ? sqlSum : spec.total;
      } else if (spec.key === 'dsa') {
        const dsaSum = Array.isArray(DEFAULT_DSA_LEVELS)
          ? DEFAULT_DSA_LEVELS.reduce((s, lv) => s + Number((lv.codingProblems && lv.codingProblems.length) || 0), 0)
          : 0;
        sum += dsaSum > 0 ? dsaSum : spec.total;
      } else {
        sum += spec.total;
      }
    }
  } catch (_) {
    return TRACK_SPECS.reduce((s, t) => s + t.total, 0);
  }
  return sum || TRACK_SPECS.reduce((s, t) => s + t.total, 0);
}

const TOTAL_PORTAL_QUESTIONS = getDynamicTotalPortalQuestions();

function tierForPct(pct, tierNames) {
  if (!Array.isArray(tierNames) || !tierNames.length) return 'Beginner';
  const idx = pct >= 90 ? Math.min(4, tierNames.length - 1)
    : pct >= 65 ? Math.min(3, tierNames.length - 1)
    : pct >= 35 ? Math.min(2, tierNames.length - 1)
    : pct > 0 ? Math.min(1, tierNames.length - 1)
    : 0;
  return tierNames[idx];
}

function dayKey(ts) {
  const d = new Date(Number(ts || Date.now()));
  return d.toISOString().slice(0, 10);
}

function computeStudentAnalytics(studentKey, portalPayload, codeEntries, dsaProgMap) {
  const P = (portalPayload && typeof portalPayload === 'object') ? portalPayload : {};
  const entries = Array.isArray(codeEntries) ? codeEntries : [];
  const dsaMap = (dsaProgMap && typeof dsaProgMap === 'object') ? dsaProgMap : {};
  let CATS = {};
  try {
    const bank = loadQuestionBank();
    if (bank && bank.CATS) CATS = bank.CATS;
  } catch (_) { CATS = {}; }

  const tracks = [];
  const recentCompleted = [];
  const activityByDay = new Map();
  let totalQuestionsAll = 0;
  let totalCompleted = 0;
  let totalAttempted = 0;
  let totalCorrect = 0;
  let totalIncorrect = 0;
  let totalAttempts = 0;
  let lastActivityAt = 0;
  let continueTarget = null;

  const bumpDay = (ts, passed) => {
    const t = Number(ts || 0);
    if (!t) return;
    if (t > lastActivityAt) lastActivityAt = t;
    const dk = dayKey(t);
    const cur = activityByDay.get(dk) || { date: dk, completed: 0, attempts: 0 };
    cur.attempts += 1;
    if (passed) cur.completed += 1;
    activityByDay.set(dk, cur);
  };

  for (const spec of TRACK_SPECS) {
    const solvedKeys = new Set();
    const attemptedKeys = new Set();
    const levels = [];
    let trackTotal = 0;
    let correct = 0;
    let incorrect = 0;
    let attempts = 0;
    let highestLevel = 0;
    let trackLastAt = 0;

    if (spec.key === 'sql') {
      const sqlCurr = buildExpandedSqlCurriculum(P);
      const sqlPassedFlat = (P.sqlLab && P.sqlLab.passed && typeof P.sqlLab.passed === 'object') ? P.sqlLab.passed : {};
      const extraSolvedByQid = new Set();
      for (const [qid, ok] of Object.entries(sqlPassedFlat)) {
        if (ok) extraSolvedByQid.add(String(qid));
      }
      for (const e of entries) {
        if (String(e.language || '').toLowerCase() === 'sql' && !e.isNewSnippetOnly) {
          const pk = String(e.programKey || e.programName || '');
          attemptedKeys.add('sql:' + pk);
          attempts++;
          const ts = Number(e.updatedAt || e.createdAt || 0);
          if (ts > trackLastAt) trackLastAt = ts;
          const isComp = String(e.completionStatus || '').toLowerCase() === 'completed' || String(e.submissionStatus || '').toUpperCase() === 'PASSED';
          if (isComp) {
            extraSolvedByQid.add(pk);
          } else if (String(e.submissionStatus || '').toUpperCase() === 'FAILED') {
            incorrect++;
          }
          bumpDay(ts, isComp);
        }
      }

      let cursorQ = 1;
      for (const lv of (sqlCurr.levels || [])) {
        const lvSolved = new Set();
        const setsOut = [];
        let lvTotal = 0;
        for (const st of (lv.sets || [])) {
          const stQs = Array.isArray(st.questions) ? st.questions : [];
          let stDone = 0;
          for (const sq of stQs) {
            const qid = String(sq.id || '');
            const isSolved = !!(sq.passed || extraSolvedByQid.has(qid));
            if (isSolved) {
              stDone++;
              lvSolved.add(qid);
              if (!solvedKeys.has('sql:' + qid)) {
                solvedKeys.add('sql:' + qid);
                attemptedKeys.add('sql:' + qid);
                correct++;
                attempts++;
                highestLevel = Math.max(highestLevel, Number(lv.level || 1));
                const qTs = Number(sq.submittedAt || trackLastAt || Date.now());
                if (qTs > trackLastAt) trackLastAt = qTs;
                recentCompleted.push({ track: 'SQL', title: sq.title || qid, at: qTs });
              }
            }
          }
          const stTotal = stQs.length;
          lvTotal += stTotal;
          setsOut.push({
            setNumber: Number(st.setNumber || 1),
            title: st.title || ('Set ' + st.setNumber),
            totalQuestions: stTotal,
            completedQuestions: stDone,
            pendingQuestions: Math.max(0, stTotal - stDone),
            completionPct: stTotal > 0 ? Math.round((stDone / stTotal) * 1000) / 10 : 0
          });
        }
        const lvComp = Math.min(lvTotal, lvSolved.size);
        const lvStart = cursorQ;
        const lvEnd = lvTotal > 0 ? (cursorQ + lvTotal - 1) : lvStart;
        if (lvTotal > 0) cursorQ += lvTotal;
        trackTotal += lvTotal;
        levels.push({
          levelNum: Number(lv.level || 1),
          catKey: 'sql' + Number(lv.level || 1),
          title: lv.title || ('SQL Level ' + lv.level),
          topic: lv.topic || lv.subtitle || '',
          qRange: lvTotal > 0 ? ('Q' + lvStart + '–Q' + lvEnd) : '—',
          totalQuestions: lvTotal,
          completedQuestions: lvComp,
          pendingQuestions: Math.max(0, lvTotal - lvComp),
          completionPct: lvTotal > 0 ? Math.round((lvComp / lvTotal) * 1000) / 10 : 0,
          sets: setsOut
        });
      }
      if (!trackTotal) trackTotal = spec.total;
    } else if (spec.key === 'dsa') {
      const allDsaLevels = Array.isArray(DEFAULT_DSA_LEVELS) ? DEFAULT_DSA_LEVELS : [];
      let cursorQ = 1;
      for (const dLv of allDsaLevels) {
        const probs = Array.isArray(dLv.codingProblems) ? dLv.codingProblems : [];
        const lvTotal = probs.length;
        const lvObj = dsaMap[dLv.id] || {};
        const passed = (lvObj && lvObj.passed && typeof lvObj.passed === 'object') ? lvObj.passed : {};
        const lvNum = Number(dLv.levelNum || String(dLv.id || '').replace(/\D+/g, '') || 1);
        let lvComp = 0;
        for (const p of probs) {
          if (passed[p.id]) {
            lvComp++;
            if (!solvedKeys.has('dsa:' + p.id)) {
              solvedKeys.add('dsa:' + p.id);
              attemptedKeys.add('dsa:' + p.id);
              correct++;
              attempts++;
              if (lvNum > highestLevel) highestLevel = lvNum;
              const ts = Number(lvObj.updatedAt || Date.now());
              if (ts > trackLastAt) trackLastAt = ts;
              recentCompleted.push({ track: 'DSA', title: p.title || p.id, at: ts });
              bumpDay(ts, true);
            }
          }
        }
        const lvStart = cursorQ;
        const lvEnd = lvTotal > 0 ? (cursorQ + lvTotal - 1) : lvStart;
        if (lvTotal > 0) cursorQ += lvTotal;
        trackTotal += lvTotal;
        levels.push({
          levelNum: lvNum,
          catKey: dLv.id,
          title: dLv.title || ('Level ' + lvNum),
          topic: Array.isArray(dLv.topics) ? dLv.topics.join(', ') : '',
          qRange: lvTotal > 0 ? ('Q' + lvStart + '–Q' + lvEnd) : '—',
          totalQuestions: lvTotal,
          completedQuestions: lvComp,
          pendingQuestions: Math.max(0, lvTotal - lvComp),
          completionPct: lvTotal > 0 ? Math.round((lvComp / lvTotal) * 1000) / 10 : 0
        });
      }
      if (!trackTotal) trackTotal = spec.total;
    } else {
      const catSet = new Set(spec.cats);
      const solvedByCat = {};
      for (const ck of spec.cats) solvedByCat[ck] = new Set();

      for (const catKey of spec.cats) {
        const catDef = CATS[catKey] || {};
        const catQs = Array.isArray(catDef.qs) ? catDef.qs.filter(Boolean) : [];
        const lvTotal = catQs.length;
        const tr = P[catKey];
        if (tr && typeof tr === 'object') {
          const lvNum = Number((catKey.match(/\d+/) || [1])[0]);
          if (tr.done && typeof tr.done === 'object') {
            for (const [setKey, pctVal] of Object.entries(tr.done)) {
              const sn = Number(setKey);
              if (Number(pctVal) >= 90 && Number.isFinite(sn) && sn >= 1) {
                highestLevel = Math.max(highestLevel, lvNum);
                for (const qOff of [0, 1]) {
                  const qIdx = (sn - 1) * 2 + qOff;
                  if (lvTotal > 0 && qIdx >= lvTotal) continue;
                  const qk = catKey + '_q_' + qIdx;
                  solvedByCat[catKey].add(qk);
                  solvedKeys.add(qk);
                  attemptedKeys.add(qk);
                }
              }
            }
          }
          if (Array.isArray(tr.hist)) {
            for (const h of tr.hist) {
              if (!h || typeof h !== 'object') continue;
              attempts++;
              const passed = String(h.status || '').toUpperCase() === 'PASS' || !!h.elig || Number(h.score || 0) >= 90;
              if (passed) correct++; else incorrect++;
              bumpDay(h.at, passed);
            }
          }
        }
      }

      const clMap = (P._codeLib && typeof P._codeLib === 'object') ? P._codeLib : {};
      const seenEntryKeys = new Set();
      const allCandidateEntries = [...entries];
      for (const [ck, val] of Object.entries(clMap)) {
        if (val && typeof val === 'object') allCandidateEntries.push(val);
      }

      for (const e of allCandidateEntries) {
        if (!e || e.isNewSnippetOnly) continue;
        const pk = String(e.programKey || '');
        const catMatch = spec.cats.find(ck => pk.startsWith(ck + '_q_'));
        const langMatch = String(e.language || '').toLowerCase() === spec.key;
        const fallbackCat = catMatch || (langMatch && catSet.has(String(e.courseLevel || '').toLowerCase()) ? String(e.courseLevel || '').toLowerCase() : '');
        if (!fallbackCat) continue;
        const k = pk || (spec.key + ':' + e.programName);
        if (seenEntryKeys.has(k + '|' + String(e.updatedAt || ''))) continue;
        seenEntryKeys.add(k + '|' + String(e.updatedAt || ''));

        attemptedKeys.add(k);
        attempts++;
        const ts = Number(e.updatedAt || e.createdAt || 0);
        if (ts > trackLastAt) trackLastAt = ts;
        const isComp = String(e.completionStatus || '').toLowerCase() === 'completed';
        if (isComp) {
          if (solvedByCat[fallbackCat]) solvedByCat[fallbackCat].add(k);
          if (!solvedKeys.has(k)) {
            solvedKeys.add(k);
            correct++;
            recentCompleted.push({ track: spec.name, title: e.programName || k, at: ts });
          }
          const lv = Number(e.levelNumber || (fallbackCat.match(/\d+/) || [1])[0]);
          if (lv > highestLevel) highestLevel = lv;
        } else if (String(e.submissionStatus || '').toUpperCase() === 'SUBMITTED') {
          incorrect++;
        }
        bumpDay(ts, isComp);
      }

      let cursorQ = 1;
      for (let li = 0; li < spec.cats.length; li++) {
        const catKey = spec.cats[li];
        const catDef = CATS[catKey] || {};
        const catQs = Array.isArray(catDef.qs) ? catDef.qs.filter(Boolean) : [];
        const lvTotal = catQs.length;
        const lvComp = Math.min(lvTotal, (solvedByCat[catKey] && solvedByCat[catKey].size) || 0);
        const lvPending = Math.max(0, lvTotal - lvComp);
        const lvPct = lvTotal > 0 ? Math.round((lvComp / lvTotal) * 1000) / 10 : 0;
        const lvStart = cursorQ;
        const lvEnd = lvTotal > 0 ? (cursorQ + lvTotal - 1) : lvStart;
        if (lvTotal > 0) cursorQ += lvTotal;
        trackTotal += lvTotal;
        const rawNum = catKey === 'c3b' ? '3B' : String((catKey.match(/\d+/) || [li + 1])[0]);
        levels.push({
          levelNum: catKey === 'c3b' ? 3.5 : Number((catKey.match(/\d+/) || [li + 1])[0]),
          catKey,
          title: catDef.title || catDef.name || (spec.name + ' Level ' + rawNum),
          topic: catDef.topic || catDef.desc || '',
          hidden: !!catDef.hidden,
          qRange: lvTotal > 0 ? ('Q' + lvStart + '–Q' + lvEnd) : '—',
          totalQuestions: lvTotal,
          completedQuestions: lvComp,
          pendingQuestions: lvPending,
          completionPct: lvPct
        });
      }
      if (!trackTotal) trackTotal = spec.total;
    }

    const effectiveTotal = trackTotal || spec.total;
    const completed = Math.min(effectiveTotal, solvedKeys.size);
    const pending = Math.max(0, effectiveTotal - completed);
    const attempted = Math.max(completed, attemptedKeys.size);
    const pct = effectiveTotal > 0 ? Math.round((completed / effectiveTotal) * 1000) / 10 : 0;
    const accPct = (correct + incorrect) > 0 ? Math.round((correct / (correct + incorrect)) * 1000) / 10 : (completed > 0 ? 100 : 0);
    const curLevelLabel = (spec.key === 'sql' || spec.key === 'dsa')
      ? ('Level ' + Math.max(1, Math.min(spec.tierNames.length, highestLevel || 1)))
      : tierForPct(pct, spec.tierNames);

    totalQuestionsAll += effectiveTotal;
    totalCompleted += completed;
    totalAttempted += attempted;
    totalCorrect += correct;
    totalIncorrect += incorrect;
    totalAttempts += Math.max(attempts, completed);

    if (trackLastAt > 0 && (!continueTarget || trackLastAt > continueTarget.at)) {
      continueTarget = { track: spec.key, name: spec.name, level: curLevelLabel, at: trackLastAt };
    }

    tracks.push({
      key: spec.key,
      name: spec.name,
      totalQuestions: effectiveTotal,
      completedQuestions: completed,
      pendingQuestions: pending,
      attemptedQuestions: attempted,
      correctSubmissions: correct,
      incorrectSubmissions: incorrect,
      completionPct: pct,
      accuracyPct: accPct,
      currentLevel: curLevelLabel,
      highestCompletedLevel: highestLevel,
      lastActivityAt: trackLastAt,
      levels
    });
  }

  const grandTotal = totalQuestionsAll || TOTAL_PORTAL_QUESTIONS;
  const overallPct = grandTotal > 0
    ? Math.round((totalCompleted / grandTotal) * 1000) / 10
    : 0;
  const sortedByPct = [...tracks].sort((a, b) => b.completionPct - a.completionPct);
  const mostCompletedTrack = sortedByPct[0] ? sortedByPct[0].name : 'C';
  const leastCompletedTrack = sortedByPct[sortedByPct.length - 1] ? sortedByPct[sortedByPct.length - 1].name : 'DSA';

  // Compute learning streak (consecutive days up to today/yesterday)
  let streakDays = 0;
  const now = Date.now();
  for (let d = 0; d < 60; d++) {
    const dk = dayKey(now - d * 86400000);
    if (activityByDay.has(dk)) streakDays++;
    else if (d > 0) break;
  }

  // Daily (last 7 days), Weekly (last 4 weeks), Monthly (last 3 months)
  const dailyPerformance = [];
  for (let d = 6; d >= 0; d--) {
    const dk = dayKey(now - d * 86400000);
    const rec = activityByDay.get(dk) || { date: dk, completed: 0, attempts: 0 };
    dailyPerformance.push({ label: dk.slice(5), completed: rec.completed, attempts: rec.attempts });
  }
  const weeklyPerformance = [];
  for (let w = 3; w >= 0; w--) {
    let comp = 0, att = 0;
    for (let d = 0; d < 7; d++) {
      const rec = activityByDay.get(dayKey(now - (w * 7 + d) * 86400000));
      if (rec) { comp += rec.completed; att += rec.attempts; }
    }
    weeklyPerformance.push({ label: 'W-' + (w + 1), completed: comp, attempts: att });
  }
  const monthlyPerformance = [];
  for (let m = 2; m >= 0; m--) {
    let comp = 0, att = 0;
    for (let d = 0; d < 30; d++) {
      const rec = activityByDay.get(dayKey(now - (m * 30 + d) * 86400000));
      if (rec) { comp += rec.completed; att += rec.attempts; }
    }
    monthlyPerformance.push({ label: m === 0 ? 'Current' : (m + 'm ago'), completed: comp, attempts: att });
  }

  const successRatePct = (totalCorrect + totalIncorrect) > 0
    ? Math.round((totalCorrect / (totalCorrect + totalIncorrect)) * 1000) / 10
    : (totalCompleted > 0 ? 100 : 0);
  const prevWeekComp = weeklyPerformance[2] ? weeklyPerformance[2].completed : 0;
  const curWeekComp = weeklyPerformance[3] ? weeklyPerformance[3].completed : 0;
  const improvementPct = prevWeekComp > 0 ? Math.round(((curWeekComp - prevWeekComp) / prevWeekComp) * 100) : (curWeekComp > 0 ? 100 : 0);

  const byTrackKey = Object.fromEntries(tracks.map(t => [t.key, t]));
  const achievements = [
    { id: 'first_q', title: 'First Question Solved', desc: 'Complete your first programming question', unlocked: totalCompleted >= 1 },
    { id: 'q_10', title: '10 Questions Completed', desc: 'Solve 10 unique questions across tracks', unlocked: totalCompleted >= 10 },
    { id: 'q_50', title: '50 Questions Completed', desc: 'Solve 50 unique questions across tracks', unlocked: totalCompleted >= 50 },
    { id: 'q_100', title: '100 Questions Completed', desc: 'Solve 100 unique questions across tracks', unlocked: totalCompleted >= 100 },
    { id: 'c_master', title: 'C Master', desc: 'Complete all 185 C Programming questions', unlocked: byTrackKey.c.completedQuestions >= byTrackKey.c.totalQuestions },
    { id: 'py_master', title: 'Python Master', desc: 'Complete all 75 Python questions', unlocked: byTrackKey.python.completedQuestions >= byTrackKey.python.totalQuestions },
    { id: 'jv_master', title: 'Java Master', desc: 'Complete all 62 Java questions', unlocked: byTrackKey.java.completedQuestions >= byTrackKey.java.totalQuestions },
    { id: 'cpp_master', title: 'C++ Master', desc: 'Complete all 57 C++ questions', unlocked: byTrackKey.cpp.completedQuestions >= byTrackKey.cpp.totalQuestions },
    { id: 'sql_master', title: 'SQL Master', desc: 'Complete all ' + byTrackKey.sql.totalQuestions + ' SQL questions', unlocked: byTrackKey.sql.completedQuestions >= byTrackKey.sql.totalQuestions },
    { id: 'dsa_master', title: 'DSA Master', desc: 'Complete all 18 DSA questions', unlocked: byTrackKey.dsa.completedQuestions >= byTrackKey.dsa.totalQuestions },
    { id: 'all_tracks', title: 'All Tracks Completed', desc: 'Complete all ' + grandTotal + ' questions across 6 tracks', unlocked: totalCompleted >= grandTotal }
  ];

  recentCompleted.sort((a, b) => b.at - a.at);

  return {
    totalQuestions: grandTotal,
    totalCompleted,
    totalPending: Math.max(0, grandTotal - totalCompleted),
    totalAttempted,
    totalAttempts,
    correctSubmissions: totalCorrect,
    incorrectSubmissions: totalIncorrect,
    overallPct,
    successRatePct,
    improvementPct,
    learningStreakDays: streakDays,
    totalLearningMinutes: totalAttempts * 6,
    lastActivityAt,
    mostCompletedTrack,
    leastCompletedTrack,
    continueTarget: continueTarget || { track: 'c', name: 'C', level: 'Beginner', at: 0 },
    tracks,
    dailyPerformance,
    weeklyPerformance,
    monthlyPerformance,
    achievements,
    recentlyCompleted: recentCompleted.slice(0, 8)
  };
}

async function handleProgressAnalyticsRoute(req, reqUrl, res, sendJson) {
  const pathname = reqUrl.pathname;
  if (
    pathname !== '/api/progress/analytics' &&
    pathname !== '/api/progress/leaderboard' &&
    pathname !== '/api/admin/analytics'
  ) {
    return false;
  }

  if (req.method === 'GET' && pathname === '/api/progress/analytics') {
    const sess = await getAuthSession(req);
    if (!sess) {
      sendJson(res, 401, { ok: false, code: 'AUTH_REQUIRED', err: 'Please sign in to view analytics.' });
      return true;
    }
    const studentKey = db.normalizeStorageKey(sess.uid || sess.username || sess.email);
    const portalRow = await db.getPortalUser(studentKey);
    const codeEntries = await db.getCodeLibraryEntries(studentKey, '');
    const dsaMap = await db.getDsaProgressMap(studentKey);
    const analytics = computeStudentAnalytics(studentKey, portalRow && portalRow.payload, codeEntries, dsaMap);
    sendJson(res, 200, { ok: true, analytics });
    return true;
  }

  if (req.method === 'GET' && pathname === '/api/progress/leaderboard') {
    const sess = await getAuthSession(req);
    if (!sess) {
      sendJson(res, 401, { ok: false, code: 'AUTH_REQUIRED', err: 'Please sign in to view leaderboard.' });
      return true;
    }
    const myKey = db.normalizeStorageKey(sess.uid || sess.username || sess.email);
    const period = String(reqUrl.searchParams.get('period') || 'all').toLowerCase();
    const trackFilter = String(reqUrl.searchParams.get('track') || 'all').toLowerCase();
    const [allUsers, allPortal, allCodeByUser, allDsaByUser] = await Promise.all([
      db.getAllAuthUsers(),
      db.getAllPortalUsersMap(),
      typeof db.getAllCodeLibraryMap === 'function' ? db.getAllCodeLibraryMap() : Promise.resolve({}),
      typeof db.getAllDsaProgressByUserMap === 'function' ? db.getAllDsaProgressByUserMap() : Promise.resolve({})
    ]);
    const cutoff = period === 'weekly' ? (Date.now() - 7 * 86400000) : period === 'monthly' ? (Date.now() - 30 * 86400000) : 0;

    const rows = [];
    for (const u of allUsers) {
      if (!u || u.deletedAt || u.blocked || u.role === 'admin') continue;
      const sk = db.normalizeStorageKey(u.uid || u.email);
      const em = db.normalizeStorageKey(u.email);
      const portalPayload = allPortal[sk] || allPortal[em] || {};
      const codeEntries = allCodeByUser[sk] || allCodeByUser[em] || [];
      const dsaMap = allDsaByUser[sk] || allDsaByUser[em] || {};
      const an = computeStudentAnalytics(sk, portalPayload, codeEntries, dsaMap);
      if (cutoff && an.lastActivityAt && an.lastActivityAt < cutoff) continue;
      const trk = trackFilter !== 'all' ? an.tracks.find(t => t.key === trackFilter) : null;
      const completed = trk ? trk.completedQuestions : an.totalCompleted;
      const accuracy = trk ? trk.accuracyPct : an.successRatePct;
      const points = completed * 10 + Math.round(accuracy * 0.5);
      rows.push({
        displayName: String(u.displayName || u.name || 'Student').trim() || 'Student',
        completedQuestions: completed,
        accuracyPct: accuracy,
        points,
        isCurrentUser: sk === myKey
      });
    }
    rows.sort((a, b) => b.points - a.points || b.completedQuestions - a.completedQuestions || b.accuracyPct - a.accuracyPct);
    const ranked = rows.slice(0, 25).map((r, i) => Object.assign({ rank: i + 1 }, r));
    sendJson(res, 200, { ok: true, period, track: trackFilter, leaderboard: ranked });
    return true;
  }

  if (req.method === 'GET' && pathname === '/api/admin/analytics') {
    const adminSess = await getAdminSession(req);
    if (!adminSess) {
      sendJson(res, 403, { ok: false, code: 'ADMIN_REQUIRED', err: 'Admin authentication required.' });
      return true;
    }
    const [rawUsers, allPortal, allCodeByUser, allDsaByUser] = await Promise.all([
      db.getAllAuthUsers(),
      db.getAllPortalUsersMap(),
      typeof db.getAllCodeLibraryMap === 'function' ? db.getAllCodeLibraryMap() : Promise.resolve({}),
      typeof db.getAllDsaProgressByUserMap === 'function' ? db.getAllDsaProgressByUserMap() : Promise.resolve({})
    ]);
    const allUsers = rawUsers.filter(u => u && !u.deletedAt && u.role !== 'admin');
    const weekAgo = Date.now() - 7 * 86400000;
    let active7d = 0;
    let totalCompletedQuestions = 0;
    const trackParticipation = Object.fromEntries(TRACK_SPECS.map(t => [t.name, 0]));
    const studentSummaries = [];

    for (const u of allUsers) {
      const sk = db.normalizeStorageKey(u.uid || u.email);
      const em = db.normalizeStorageKey(u.email);
      const portalPayload = allPortal[sk] || allPortal[em] || {};
      const codeEntries = allCodeByUser[sk] || allCodeByUser[em] || [];
      const dsaMap = allDsaByUser[sk] || allDsaByUser[em] || {};
      const an = computeStudentAnalytics(sk, portalPayload, codeEntries, dsaMap);
      const lastActive = Math.max(Number(u.lastLoginAt || 0), Number(an.lastActivityAt || 0));
      if (lastActive >= weekAgo) active7d++;
      totalCompletedQuestions += an.totalCompleted;
      for (const tr of an.tracks) {
        if (tr.attemptedQuestions > 0) trackParticipation[tr.name] = (trackParticipation[tr.name] || 0) + 1;
      }
      studentSummaries.push({
        displayName: String(u.displayName || u.name || 'Student'),
        email: String(u.email || ''),
        completedQuestions: an.totalCompleted,
        overallPct: an.overallPct,
        accuracyPct: an.successRatePct,
        lastActiveAt: lastActive
      });
    }
    studentSummaries.sort((a, b) => b.completedQuestions - a.completedQuestions);

    sendJson(res, 200, {
      ok: true,
      summary: {
        totalRegisteredStudents: allUsers.length,
        activeStudents7d: active7d,
        inactiveStudents: Math.max(0, allUsers.length - active7d),
        totalCompletedQuestions,
        trackParticipation,
        students: studentSummaries.slice(0, 30)
      }
    });
    return true;
  }

  return false;
}

module.exports = {
  TRACK_SPECS,
  TOTAL_PORTAL_QUESTIONS,
  computeStudentAnalytics,
  handleProgressAnalyticsRoute
};

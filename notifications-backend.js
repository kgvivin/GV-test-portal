const crypto = require('crypto');
const db = require('./central-db');
const { getAuthSession } = require('./auth-backend');
const { buildStudyOverview, getIstDateKey } = require('./study-backend');
const { getOrCreateTodayLog, getIstClockParts } = require('./teacher-backend');

const VALID_CATEGORIES = new Set(['reminder', 'deadline', 'overdue', 'completed', 'plan_update']);
const LEGACY_CATEGORY_MAP = {
  announcement: 'plan_update',
  message: 'plan_update',
  study_reminder: 'reminder',
  test_reminder: 'deadline'
};

function normalizeCategory(cat) {
  if (VALID_CATEGORIES.has(cat)) return cat;
  return LEGACY_CATEGORY_MAP[cat] || 'plan_update';
}

function getIstWeekKey(ts = Date.now()) {
  const dateStr = getIstDateKey(ts);
  const d = new Date(dateStr + 'T00:00:00Z');
  const day = d.getUTCDay() || 7;
  d.setUTCDate(d.getUTCDate() + 4 - day);
  const yearStart = new Date(Date.UTC(d.getUTCFullYear(), 0, 1));
  const weekNo = Math.ceil((((d - yearStart) / 86400000) + 1) / 7);
  return `${d.getUTCFullYear()}-W${String(weekNo).padStart(2, '0')}`;
}

function normalizeReminderPrefs(raw) {
  const r = (raw && typeof raw === 'object') ? raw : {};
  const upcomingTests = Array.isArray(r.upcomingTests)
    ? r.upcomingTests
      .filter(t => t && typeof t === 'object' && String(t.title || '').trim())
      .slice(0, 20)
      .map(t => ({
        id: String(t.id || ('ut_' + crypto.createHash('sha1').update(String(t.title) + '|' + String(t.date || '')).digest('hex').slice(0, 10))),
        title: String(t.title).trim().slice(0, 120),
        course: String(t.course || 'General').trim().slice(0, 40),
        date: String(t.date || '').trim().slice(0, 20)
      }))
    : [];
  const next = {
    dailyStudyEnabled: r.dailyStudyEnabled !== false,
    deadlineRemindersEnabled: r.deadlineRemindersEnabled !== false,
    overdueAlertsEnabled: r.overdueAlertsEnabled !== false,
    weeklySummaryEnabled: r.weeklySummaryEnabled !== false,
    studyGoalLabel: String(r.studyGoalLabel || 'Daily Semester IV & Placement Target').trim().slice(0, 120),
    studyTime: /^\d{2}:\d{2}$/.test(String(r.studyTime || '')) ? String(r.studyTime) : '19:00',
    upcomingTests
  };
  if (r.leetcodeStats && typeof r.leetcodeStats === 'object') {
    next.leetcodeStats = r.leetcodeStats;
  }
  return next;
}

function formatIstStamp(ts) {
  try {
    return new Intl.DateTimeFormat('en-IN', {
      timeZone: 'Asia/Kolkata',
      dateStyle: 'medium',
      timeStyle: 'short',
      hour12: true
    }).format(new Date(ts));
  } catch (_) {
    return new Date(ts).toISOString();
  }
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

async function resolveOwnerStudentEmail(sess) {
  if (sess && sess.role === 'student' && sess.email) return sess.email.trim().toLowerCase();
  const regSt = await db.getRegistrationStatus();
  if (regSt && regSt.singleStudentEmail) return regSt.singleStudentEmail;
  return sess ? String(sess.email || '').trim().toLowerCase() : '';
}

function daysBetweenDates(aYmd, bYmd) {
  const a = Date.parse(aYmd + 'T00:00:00Z');
  const b = Date.parse(bYmd + 'T00:00:00Z');
  if (!Number.isFinite(a) || !Number.isFinite(b)) return 999;
  return Math.round((b - a) / 86400000);
}

async function formatNotificationsPayload(email, prefs) {
  const rows = await db.getNotificationsForUser(email, 100);
  const notifications = rows.map(n => {
    const meta = (n.meta && typeof n.meta === 'object') ? n.meta : {};
    const cat = normalizeCategory(n.category);
    const relevantDate = meta.relevantDate || (n.dueAt ? getIstDateKey(n.dueAt) : getIstDateKey(n.createdAt));
    return Object.assign({}, n, {
      category: cat,
      subject: meta.subject || meta.course || 'General',
      relevantDate,
      istTime: formatIstStamp(n.createdAt),
      createdDate: getIstDateKey(n.createdAt)
    });
  });

  const countsByCat = { all: notifications.length, reminder: 0, deadline: 0, overdue: 0, completed: 0, plan_update: 0 };
  let unreadCount = 0;
  for (const n of notifications) {
    if (countsByCat[n.category] != null) countsByCat[n.category]++;
    if (!n.read) unreadCount++;
  }
  return { notifications, unreadCount, countsByCat, reminderPrefs: prefs };
}

async function syncRealNotificationsForUser(rawEmail) {
  const email = String(rawEmail || '').trim().toLowerCase();
  if (!email) return { notifications: [], unreadCount: 0, countsByCat: { all: 0 }, reminderPrefs: normalizeReminderPrefs(null) };

  const userRec = await db.getAuthUser(email);
  const prefs = normalizeReminderPrefs(await db.getReminderPrefs(email));
  const now = Date.now();
  const todayKey = getIstDateKey(now);
  const weekKey = getIstWeekKey(now);
  const monthKey = todayKey.slice(0, 7);

  // Pull real connected tracker & calendar state (also ensures Sem IV roadmap is seeded)
  const overview = await buildStudyOverview(email, { date: todayKey, month: monthKey });
  const staleKeysToDelete = [];

  // 1. One-time student plan welcome update (never login activity)
  if (userRec) {
    await db.upsertNotificationRow({
      id: 'ntf_welcome_' + crypto.randomBytes(4).toString('hex'),
      userEmail: email,
      category: 'plan_update',
      dedupKey: 'plan:sem4_roadmap_ready',
      title: 'Semester IV Roadmap & Study Tracker Ready',
      body: 'Semester IV targets, CS Cluster deadlines, Placement Preparation, and Study Calendar are active and synced across devices.',
      meta: { subject: 'Study Plan', relevantDate: todayKey },
      createdAt: Number(userRec.createdAt || now)
    });
  }

  // 2. Active Daily Pending Tasks & Daily Study Reminder
  const daily = overview.daily || {};
  if (prefs.dailyStudyEnabled) {
    const activeDayItems = (daily.items || []).filter(t => t.status !== 'completed' && t.status !== 'carried_forward');
    if (activeDayItems.length > 0) {
      await db.upsertNotificationRow({
        id: 'ntf_day_' + crypto.randomBytes(4).toString('hex'),
        userEmail: email,
        category: 'reminder',
        dedupKey: `reminder:today:${todayKey}`,
        title: `Today's Study Plan (${daily.completed}/${daily.planned} completed)`,
        body: `${activeDayItems.length} pending target(s) scheduled for ${todayKey}. Daily Goal: ${prefs.studyGoalLabel}.`,
        meta: { subject: activeDayItems[0].subject || 'Daily Target', relevantDate: todayKey },
        createdAt: now,
        updateIfPresent: true
      });
    } else if ((daily.items || []).length === 0) {
      await db.upsertNotificationRow({
        id: 'ntf_day_' + crypto.randomBytes(4).toString('hex'),
        userEmail: email,
        category: 'reminder',
        dedupKey: `reminder:today:${todayKey}`,
        title: `${prefs.studyGoalLabel} (${prefs.studyTime} IST)`,
        body: 'No personal target added for today yet. Add a daily target in My Process Tracker to track planned vs actual work.',
        meta: { subject: 'Daily Study', relevantDate: todayKey },
        createdAt: now
      });
    }
  }

  // 3. Carry-Forward & Overdue Study Target Alerts (retires automatically when completed/rescheduled!)
  for (const t of (overview.targets || [])) {
    const overdueKey = `overdue:trg:${t.id}`;
    const dueKey = `due:trg:${t.id}`;
    if (t.status === 'completed' || t.status === 'carried_forward' || t.pendingQty <= 0) {
      staleKeysToDelete.push(overdueKey, dueKey);
      continue;
    }
    const dueDate = t.endDate || t.targetDate;
    if (!dueDate) continue;
    const diff = daysBetweenDates(todayKey, dueDate);
    if (diff < 0 && prefs.overdueAlertsEnabled) {
      await db.upsertNotificationRow({
        id: 'ntf_ov_' + crypto.randomBytes(4).toString('hex'),
        userEmail: email,
        category: 'overdue',
        dedupKey: overdueKey,
        title: `Overdue Task: ${t.title}`,
        body: `${t.pendingQty} ${t.unitType} remaining from ${dueDate} (Original date: ${t.originalDate || dueDate}). Carry forward to today or mark completed.`,
        meta: { subject: t.subject, relevantDate: dueDate },
        createdAt: now,
        dueAt: Date.parse(dueDate) || null,
        updateIfPresent: true
      });
    } else {
      staleKeysToDelete.push(overdueKey);
      if (diff >= 0 && diff <= 3 && prefs.deadlineRemindersEnabled) {
        await db.upsertNotificationRow({
          id: 'ntf_due_' + crypto.randomBytes(4).toString('hex'),
          userEmail: email,
          category: 'deadline',
          dedupKey: dueKey,
          title: `Upcoming Target Due${diff === 0 ? ' Today' : ` in ${diff} day(s)`}: ${t.title}`,
          body: `${t.pendingQty} ${t.unitType} pending for ${t.subject} by ${dueDate}.`,
          meta: { subject: t.subject, relevantDate: dueDate },
          createdAt: now,
          dueAt: Date.parse(dueDate) || null,
          updateIfPresent: true
        });
      } else {
        staleKeysToDelete.push(dueKey);
      }
    }
  }

  // 4. Carry-forward summary reminder if uncarried past pending targets exist
  const uncarried = (daily.uncarriedPastPending || []);
  if (uncarried.length > 0 && prefs.dailyStudyEnabled) {
    await db.upsertNotificationRow({
      id: 'ntf_cfsum_' + crypto.randomBytes(4).toString('hex'),
      userEmail: email,
      category: 'reminder',
      dedupKey: `reminder:carry_forward:${todayKey}`,
      title: `Carry-Forward Check: ${uncarried.length} Unfinished Target(s)`,
      body: `You have unfinished tasks from previous day(s) ready to carry forward into today's target.`,
      meta: { subject: uncarried[0].subject || 'Carry Forward', relevantDate: todayKey },
      createdAt: now,
      updateIfPresent: true
    });
  } else {
    staleKeysToDelete.push(`reminder:carry_forward:${todayKey}`);
  }

  // 5. College Roadmap Upcoming Deadlines & Overdue Milestones (next 14 days / past due)
  for (const r of (overview.roadmap || [])) {
    if (!r.applicable) continue;
    const ovRmKey = `overdue:rm:${r.id}`;
    const dlRmKey = `deadline:rm:${r.id}`;
    if (r.status === 'completed') {
      staleKeysToDelete.push(ovRmKey, dlRmKey);
      continue;
    }
    const effDate = r.personalDeadline || r.officialDeadline;
    if (!effDate) continue;
    const diff = daysBetweenDates(todayKey, effDate);
    if (diff < 0 && prefs.overdueAlertsEnabled) {
      await db.upsertNotificationRow({
        id: 'ntf_rmov_' + crypto.randomBytes(4).toString('hex'),
        userEmail: email,
        category: 'overdue',
        dedupKey: ovRmKey,
        title: `Overdue College Target: ${r.subject}`,
        body: `${r.targetLabel} passed ${effDate} (Official: ${r.officialDeadline}). Update status or set a personal catch-up date.`,
        meta: { subject: r.subject, relevantDate: effDate },
        createdAt: now,
        dueAt: Date.parse(effDate) || null
      });
    } else if (diff >= 0 && diff <= 14 && prefs.deadlineRemindersEnabled) {
      staleKeysToDelete.push(ovRmKey);
      await db.upsertNotificationRow({
        id: 'ntf_rmdl_' + crypto.randomBytes(4).toString('hex'),
        userEmail: email,
        category: 'deadline',
        dedupKey: dlRmKey,
        title: `Upcoming College Deadline (${diff}d): ${r.targetLabel}`,
        body: `${r.subject} target due on ${effDate} (Official roadmap deadline: ${r.officialDeadline}).`,
        meta: { subject: r.subject, relevantDate: effDate },
        createdAt: now,
        dueAt: Date.parse(effDate) || null,
        updateIfPresent: true
      });
    } else {
      staleKeysToDelete.push(ovRmKey, dlRmKey);
    }
  }

  // 6. Weekly & Monthly Milestone Reminders (respects prefs)
  const weekly = overview.weekly || {};
  if (prefs.weeklySummaryEnabled && weekly.planned > 0 && weekly.pending > 0) {
    await db.upsertNotificationRow({
      id: 'ntf_wk_' + crypto.randomBytes(4).toString('hex'),
      userEmail: email,
      category: 'reminder',
      dedupKey: `reminder:weekly:${weekKey}`,
      title: `Weekly Target Progress: ${weekly.completionPct}% (${weekly.completed}/${weekly.planned})`,
      body: `${weekly.pending} task unit(s) remaining for week ${weekly.weekStart} to ${weekly.weekEnd}.`,
      meta: { subject: 'Weekly Target', relevantDate: weekly.weekEnd },
      createdAt: now,
      updateIfPresent: true
    });
  }

  const monthly = overview.monthly || {};
  if (prefs.weeklySummaryEnabled && (monthly.collegePending > 0 || monthly.pending > 0)) {
    await db.upsertNotificationRow({
      id: 'ntf_mo_' + crypto.randomBytes(4).toString('hex'),
      userEmail: email,
      category: 'reminder',
      dedupKey: `reminder:monthly:${monthKey}`,
      title: `Monthly Target Check (${monthKey}): ${monthly.completionPct}%`,
      body: `College targets this month: ${monthly.collegeCompleted} done, ${monthly.collegePending} pending. Personal tasks pending: ${monthly.pending}.`,
      meta: { subject: 'Monthly Target', relevantDate: `${monthKey}-28` },
      createdAt: now,
      updateIfPresent: true
    });
  }

  // 7. Custom scheduled tests in prefs
  for (const ut of prefs.upcomingTests) {
    await db.upsertNotificationRow({
      id: 'ntf_ut_' + crypto.randomBytes(4).toString('hex'),
      userEmail: email,
      category: 'deadline',
      dedupKey: `test:scheduled:${ut.id}`,
      title: `Scheduled Assessment: ${ut.title}`,
      body: `${ut.course} assessment${ut.date ? ' · Due Date: ' + ut.date : ''}.`,
      meta: { subject: ut.course || 'Assessment', relevantDate: ut.date || todayKey },
      createdAt: now,
      dueAt: ut.date ? Date.parse(ut.date) || null : null
    });
  }

  // 7b. Real Scheduled IST Teacher & Trainer Notifications (6 AM Plan, 7 PM Apt, 9 PM Prog, 10 PM Check-in)
  const istNow = getIstClockParts(now);
  const teacherLog = await getOrCreateTodayLog(email, istNow.dateKey);
  const morningKey = `sched:6am:${istNow.dateKey}`;
  const apt7pmKey = `sched:7pm:${istNow.dateKey}`;
  const prog9pmKey = `sched:9pm:${istNow.dateKey}`;
  const wrap10pmKey = `sched:10pm:${istNow.dateKey}`;

  if (istNow.hour >= 6) {
    await db.upsertNotificationRow({
      id: 'ntf_6am_' + crypto.randomBytes(4).toString('hex'),
      userEmail: email,
      category: 'reminder',
      dedupKey: morningKey,
      title: `6:00 AM Daily Learning Plan (${istNow.dateKey})`,
      body: `Aptitude (7–8 PM): ${teacherLog.aptTopic.topicName} | Programming (9–10 PM): ${teacherLog.progTopic.title}. Are you available for today's evening learning session?`,
      meta: { subject: 'Daily Teacher', relevantDate: istNow.dateKey, slot: '6am_confirm' },
      createdAt: now
    });
  }

  const aptDoneToday = !!(teacherLog.aptSession && teacherLog.aptSession.completedLesson);
  const progDoneToday = !!(teacherLog.progSession && teacherLog.progSession.completedLesson);

  if (istNow.hour >= 19 && !aptDoneToday && teacherLog.aptConfirmStatus !== 'no') {
    await db.upsertNotificationRow({
      id: 'ntf_7pm_' + crypto.randomBytes(4).toString('hex'),
      userEmail: email,
      category: 'reminder',
      dedupKey: apt7pmKey,
      title: `7:00 PM Aptitude Session Reminder: ${teacherLog.aptTopic.topicName}`,
      body: `7:00 PM – 8:00 PM IST Aptitude Trainer is ready (${teacherLog.aptTopic.levelName}). Break follows at 8:00 PM – 9:00 PM IST.`,
      meta: { subject: 'Aptitude', relevantDate: istNow.dateKey, slot: '7pm_apt' },
      createdAt: now
    });
  } else if (aptDoneToday || teacherLog.aptConfirmStatus === 'no') {
    staleKeysToDelete.push(apt7pmKey);
  }

  if (istNow.hour >= 21 && !progDoneToday && teacherLog.progConfirmStatus !== 'no') {
    await db.upsertNotificationRow({
      id: 'ntf_9pm_' + crypto.randomBytes(4).toString('hex'),
      userEmail: email,
      category: 'reminder',
      dedupKey: prog9pmKey,
      title: `9:00 PM Programming Session Reminder: ${teacherLog.progTopic.title}`,
      body: `9:00 PM – 10:00 PM IST Programming Trainer (${teacherLog.progTopic.courseName}) is ready.`,
      meta: { subject: teacherLog.progTopic.courseName, relevantDate: istNow.dateKey, slot: '9pm_prog' },
      createdAt: now
    });
  } else if (progDoneToday || teacherLog.progConfirmStatus === 'no') {
    staleKeysToDelete.push(prog9pmKey);
  }

  if (istNow.hour >= 22 && ((!aptDoneToday && teacherLog.aptConfirmStatus === 'yes') || (!progDoneToday && teacherLog.progConfirmStatus === 'yes'))) {
    await db.upsertNotificationRow({
      id: 'ntf_10pm_' + crypto.randomBytes(4).toString('hex'),
      userEmail: email,
      category: 'reminder',
      dedupKey: wrap10pmKey,
      title: `Session Completion Check-In (${istNow.dateKey})`,
      body: `Did you complete today's lesson and do you need revision? Log your session status inside Personal Teacher.`,
      meta: { subject: 'Daily Check-In', relevantDate: istNow.dateKey, slot: '10pm_checkin' },
      createdAt: now
    });
  } else if (aptDoneToday && progDoneToday) {
    staleKeysToDelete.push(wrap10pmKey);
  }

  if (staleKeysToDelete.length > 0) {
    await db.deleteNotificationsByDedupKeys(email, staleKeysToDelete);
  }

  return formatNotificationsPayload(email, prefs);
}

async function handleNotificationsRoute(req, reqUrl, res, sendJson, isAdminAuthorized) {
  const pathname = reqUrl.pathname;

  if (pathname === '/api/admin/notifications') {
    if (!isAdminAuthorized || !(await isAdminAuthorized(req))) {
      sendJson(res, 401, { ok: false, err: 'Admin authentication required.' });
      return true;
    }
    const targetEmail = await resolveOwnerStudentEmail(await getAuthSession(req));
    if (req.method === 'GET') {
      if (!targetEmail) {
        sendJson(res, 200, { ok: true, studentEmail: '', notifications: [], unreadCount: 0 });
        return true;
      }
      const resData = await syncRealNotificationsForUser(targetEmail);
      sendJson(res, 200, { ok: true, studentEmail: targetEmail, ...resData });
      return true;
    }
    if (req.method === 'POST') {
      if (!targetEmail) {
        sendJson(res, 400, { ok: false, err: 'No student account is registered yet.' });
        return true;
      }
      const body = await readJsonBody(req);
      const category = normalizeCategory(String(body.category || 'plan_update'));
      const title = String(body.title || '').trim().slice(0, 140);
      const msgBody = String(body.body || '').trim().slice(0, 600);
      const dueAt = body.dueDate ? (Date.parse(String(body.dueDate)) || null) : null;
      if (!title || !msgBody) {
        sendJson(res, 400, { ok: false, err: 'Notification title and message body are required.' });
        return true;
      }
      const id = 'ntf_adm_' + Date.now() + '_' + crypto.randomBytes(3).toString('hex');
      await db.upsertNotificationRow({
        id,
        userEmail: targetEmail,
        category,
        dedupKey: body.dedupKey ? String(body.dedupKey).slice(0, 80) : null,
        title,
        body: msgBody,
        meta: { fromAdmin: true, dueDate: body.dueDate || null, subject: 'Portal Update', relevantDate: body.dueDate || getIstDateKey() },
        createdAt: Date.now(),
        dueAt
      });
      const resData = await syncRealNotificationsForUser(targetEmail);
      sendJson(res, 201, { ok: true, id, ...resData });
      return true;
    }
    if (req.method === 'DELETE') {
      const id = reqUrl.searchParams.get('id') || '';
      if (!id) {
        sendJson(res, 400, { ok: false, err: 'Notification id is required.' });
        return true;
      }
      await db.deleteNotificationById(id);
      const resData = targetEmail ? await syncRealNotificationsForUser(targetEmail) : { notifications: [], unreadCount: 0 };
      sendJson(res, 200, { ok: true, ...resData });
      return true;
    }
  }

  if (!pathname.startsWith('/api/notifications')) {
    return false;
  }

  const sess = await getAuthSession(req);
  if (!sess) {
    sendJson(res, 401, { ok: false, code: 'AUTH_REQUIRED', err: 'Please sign in to access notifications.' });
    return true;
  }
  const studentEmail = await resolveOwnerStudentEmail(sess);
  if (!studentEmail) {
    sendJson(res, 200, { ok: true, notifications: [], unreadCount: 0, countsByCat: { all: 0 }, reminderPrefs: normalizeReminderPrefs(null) });
    return true;
  }

  if (req.method === 'GET' && pathname === '/api/notifications') {
    const resData = await syncRealNotificationsForUser(studentEmail);
    sendJson(res, 200, { ok: true, ...resData });
    return true;
  }

  if (req.method === 'POST' && pathname === '/api/notifications/read') {
    const body = await readJsonBody(req);
    if (body.all === true) {
      await db.markAllNotificationsRead(studentEmail);
    } else if (body.id) {
      await db.markNotificationRead(studentEmail, String(body.id));
    } else {
      sendJson(res, 400, { ok: false, err: 'Provide notification id or all: true.' });
      return true;
    }
    const prefs = normalizeReminderPrefs(await db.getReminderPrefs(studentEmail));
    const payload = await formatNotificationsPayload(studentEmail, prefs);
    sendJson(res, 200, { ok: true, ...payload });
    return true;
  }

  if (req.method === 'POST' && pathname === '/api/notifications/clear') {
    const body = await readJsonBody(req);
    if (body.all === true) {
      await db.dismissAllNotifications(studentEmail);
    } else if (body.id) {
      await db.dismissNotificationById(studentEmail, String(body.id));
    } else {
      sendJson(res, 400, { ok: false, err: 'Provide notification id or all: true.' });
      return true;
    }
    const prefs = normalizeReminderPrefs(await db.getReminderPrefs(studentEmail));
    const payload = await formatNotificationsPayload(studentEmail, prefs);
    sendJson(res, 200, { ok: true, ...payload });
    return true;
  }

  if (req.method === 'POST' && pathname === '/api/notifications/preferences') {
    const body = await readJsonBody(req);
    const cur = normalizeReminderPrefs(await db.getReminderPrefs(studentEmail));
    const next = normalizeReminderPrefs(Object.assign({}, cur, body || {}));
    await db.saveReminderPrefs(studentEmail, next);
    const resData = await syncRealNotificationsForUser(studentEmail);
    sendJson(res, 200, { ok: true, ...resData });
    return true;
  }

  return false;
}

let schedulerHandle = null;
function startScheduler() {
  if (schedulerHandle) return schedulerHandle;
  const runTick = async () => {
    try {
      const reg = await db.getRegistrationStatus();
      if (reg && reg.singleStudentEmail) {
        await syncRealNotificationsForUser(reg.singleStudentEmail);
      }
    } catch (_) { }
  };
  schedulerHandle = setInterval(runTick, 60 * 1000);
  if (typeof schedulerHandle.unref === 'function') schedulerHandle.unref();
  setTimeout(runTick, 1500);
  return schedulerHandle;
}

module.exports = {
  handleNotificationsRoute,
  syncRealNotificationsForUser,
  normalizeReminderPrefs,
  startScheduler
};

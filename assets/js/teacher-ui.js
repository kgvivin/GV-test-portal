(function () {
  'use strict';

  let host = {
    getUser: () => null,
    getView: () => 'home',
    go: () => {},
    esc: s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])),
    topbar: () => '',
    foot: '',
    wireTop: () => {},
    runBackendTests: null,
    onStudyRefresh: null
  };

  const state = {
    teacher: {
      loaded: false,
      loading: false,
      data: null,
      activePanel: 'overview', // overview | aptitude | programming
      aptAnswers: {},
      aptReview: null,
      progCode: '',
      progResult: null,
      banner: ''
    },
    dsa: {
      loaded: false,
      loading: false,
      data: null,
      selLevelId: null,
      tab: 'videos', // videos | practice | test
      mcqAns: {},
      mcqRes: null,
      code: '',
      codeRes: null,
      codingPassed: false,
      testAns: {},
      testRes: null,
      calcOpen: false,
      calcExpr: '',
      banner: ''
    }
  };

  async function apiJson(url, opts) {
    const res = await fetch(url, Object.assign({ credentials: 'same-origin' }, opts || {}));
    const data = await res.json().catch(() => ({}));
    return { ok: res.ok && data.ok !== false, status: res.status, data };
  }

  function extractYtId(urlOrId) {
    const s = String(urlOrId || '').trim();
    if (/^[A-Za-z0-9_-]{11}$/.test(s)) return s;
    const m = s.match(/(?:youtube\.com\/(?:watch\?(?:.*&)?v=|embed\/|shorts\/)|youtu\.be\/)([A-Za-z0-9_-]{11})/);
    return m ? m[1] : '';
  }

  function resetState() {
    state.teacher = { loaded: false, loading: false, data: null, activePanel: 'overview', aptAnswers: {}, aptReview: null, progCode: '', progResult: null, banner: '' };
    state.dsa = { loaded: false, loading: false, data: null, selLevelId: null, tab: 'videos', mcqAns: {}, mcqRes: null, code: '', codeRes: null, codingPassed: false, testAns: {}, testRes: null, calcOpen: false, calcExpr: '', banner: '' };
  }

  async function loadTeacherDashboard(force) {
    if (!host.getUser()) return null;
    if (state.teacher.loading && !force) return state.teacher.data;
    state.teacher.loading = true;
    try {
      const r = await apiJson('/api/teacher/dashboard');
      if (r.ok && r.data) {
        state.teacher.loaded = true;
        state.teacher.data = r.data;
        const pEx = r.data.programmingSession && r.data.programmingSession.lesson && r.data.programmingSession.lesson.exercise;
        if (pEx && !state.teacher.progCode) state.teacher.progCode = pEx.starterCode || '';
      }
    } catch (_) { }
    state.teacher.loading = false;
    return state.teacher.data;
  }

  async function loadDsaCurriculum(force) {
    if (!host.getUser()) return null;
    if (state.dsa.loading && !force) return state.dsa.data;
    state.dsa.loading = true;
    try {
      const r = await apiJson('/api/dsa/curriculum');
      if (r.ok && r.data) {
        state.dsa.loaded = true;
        state.dsa.data = r.data;
      }
    } catch (_) { }
    state.dsa.loading = false;
    return state.dsa.data;
  }

  // ===== 1. PERSONAL AI TEACHER & TRAINER SCREEN =====
  function renderTeacherScreen() {
    const app = document.getElementById('app');
    if (!app) return;
    const esc = host.esc;
    if (!state.teacher.loaded && !state.teacher.loading) {
      app.innerHTML = host.topbar('<span>PERSONAL AI TEACHER</span>') + '<div class="wrap"><div class="card"><div class="gvp-loader"></div><p style="text-align:center">Preparing your Daily Learning Plan &amp; AI Teacher Sessions...</p></div></div>' + host.foot;
      host.wireTop();
      loadTeacherDashboard(true).then(() => { if (host.getView() === 'teacher') renderTeacherScreen(); });
      return;
    }

    const d = state.teacher.data || {};
    const clk = d.clock || { dateKey: '', timeStr: '', slotLabel: '', isBreakTime: false };
    const log = d.todayLog || { aptTopic: {}, progTopic: {}, objectives: [], aptConfirmStatus: 'awaiting', progConfirmStatus: 'awaiting', aptSession: {}, progSession: {} };
    const apt = d.aptitudeSession || { guide: { formulas: [] }, questions: [] };
    const prog = d.programmingSession || { lesson: { steps: [], exercise: {} } };
    const panel = state.teacher.activePanel || 'overview';

    const statusTag = (st) => st === 'yes' ? '<span class="tag Completed">Confirmed YES ✓</span>' : (st === 'no' ? '<span class="tag Unlocked">Postponed (NO)</span>' : '<span class="tag InProgress">Awaiting Confirmation</span>');

    const scheduleCards = (d.schedule || []).map(sc =>
      '<div class="gvp-sum-card" style="cursor:default;border-left:4px solid ' + (sc.key === 'break' ? '#64748b' : 'var(--lav)') + '">' +
      '<span class="gvp-sum-lbl">' + esc(sc.time) + '</span>' +
      '<strong style="font-size:14.5px;color:var(--tx)">' + esc(sc.title) + '</strong>' +
      '<span style="font-size:12px;color:var(--mu)">' + esc(sc.desc) + '</span>' +
      '</div>'
    ).join('');

    const confirmCard =
      '<div class="card" style="margin-top:14px;border-left:4px solid var(--lav)">' +
      '<div class="gvp-bar-between"><div><h2 style="margin:0">Morning 6:00 AM Daily Availability Confirmation (' + esc(clk.dateKey) + ')</h2>' +
      '<p style="color:var(--mu);font-size:13px;margin:4px 0 0">Question: <b>"Are you available for today\'s evening learning session?"</b> Confirm or postpone Aptitude (7–8 PM) and Programming (9–10 PM) independently.</p></div>' +
      '<div style="display:flex;gap:6px;flex-wrap:wrap">' +
      '<button type="button" class="btn gvp-xs-btn" data-trn-conf="both:yes">YES (Both)</button>' +
      '<button type="button" class="btn o gvp-xs-btn" data-trn-conf="both:no">NO (Move Pending)</button>' +
      '</div></div>' +
      '<div class="gvp-kpi-row" style="grid-template-columns:repeat(auto-fit,minmax(260px,1fr));margin-top:12px">' +
      '<div class="gvp-kpi"><div class="gvp-bar-between"><b>Aptitude (7:00 PM – 8:00 PM)</b>' + statusTag(log.aptConfirmStatus) + '</div>' +
      '<div style="font-size:13px;margin:4px 0">' + esc(log.aptTopic.topicName || '') + ' (' + esc(log.aptTopic.levelName || '') + ')</div>' +
      '<div style="display:flex;gap:6px;flex-wrap:wrap">' +
      '<button type="button" class="btn gvp-xs-btn" data-trn-conf="aptitude:yes">YES</button>' +
      '<button type="button" class="btn o gvp-xs-btn" data-trn-conf="aptitude:no">NO (Move to Tomorrow)</button>' +
      '<button type="button" class="btn gvp-xs-btn" id="trn-open-apt">Start Aptitude Session →</button>' +
      '</div></div>' +
      '<div class="gvp-kpi"><div class="gvp-bar-between"><b>Programming (9:00 PM – 10:00 PM)</b>' + statusTag(log.progConfirmStatus) + '</div>' +
      '<div style="font-size:13px;margin:4px 0">' + esc(log.progTopic.title || '') + ' (' + esc(log.progTopic.courseName || '') + ')</div>' +
      '<div style="display:flex;gap:6px;flex-wrap:wrap">' +
      '<button type="button" class="btn gvp-xs-btn" data-trn-conf="programming:yes">YES</button>' +
      '<button type="button" class="btn o gvp-xs-btn" data-trn-conf="programming:no">NO (Move to Tomorrow)</button>' +
      '<button type="button" class="btn gvp-xs-btn" id="trn-open-prog">Start Programming Session →</button>' +
      '</div></div>' +
      '</div></div>';

    let sessionBody = '';

    if (panel === 'aptitude') {
      const qsHtml = (apt.questions || []).map((q, idx) =>
        '<div class="tc" style="margin-top:10px">' +
        '<div><b>Q' + (idx + 1) + '.</b> ' + esc(q.question) + ' <span style="font-size:11px;color:var(--mu)">(' + esc(q.difficulty || 'Moderate') + ')</span></div>' +
        '<div style="margin-top:6px;display:flex;flex-direction:column;gap:4px">' +
        (q.options || []).map((opt, oi) =>
          '<label class="gvp-chk-line"><input type="radio" name="ta_' + esc(q.id) + '" value="' + oi + '"' + (Number(state.teacher.aptAnswers[q.id]) === oi ? ' checked' : '') + ' data-ta-qid="' + esc(q.id) + '"> ' + esc(opt) + '</label>'
        ).join('') +
        '</div></div>'
      ).join('');

      const revHtml = state.teacher.aptReview
        ? '<div class="mob-banner" style="margin-top:12px"><b>Practice Evaluation: ' + state.teacher.aptReview.score + ' / ' + state.teacher.aptReview.total + ' (' + state.teacher.aptReview.pct + '%)</b>' +
        (state.teacher.aptReview.needsRevision ? ' · <b>Revision Recommended</b>' : ' · Great understanding!') +
        (state.teacher.aptReview.review || []).map(r =>
          '<div style="margin-top:6px;padding:6px 8px;border-radius:7px;background:var(--c2);border:1px solid var(--bd);font-size:12.5px">' +
          '<b style="color:' + (r.ok ? '#22c55e' : '#ef4444') + '">' + (r.ok ? '✓ Correct' : '✗ Incorrect') + '</b>: ' + esc(r.question) +
          (!r.ok ? ('<div>Your Answer: ' + esc(r.pickedText) + ' · Correct: <b>' + esc(r.correctText) + '</b></div>') : '') +
          '<div style="color:var(--mu);margin-top:2px"><b>Explanation:</b> ' + esc(r.explanation) + '</div></div>'
        ).join('') +
        '</div>'
        : '';

      sessionBody =
        '<div class="card" style="margin-top:14px">' +
        '<div class="gvp-bar-between"><h2>Aptitude Trainer (7:00 PM – 8:00 PM IST): ' + esc(apt.topicName) + '</h2><button type="button" class="btn o gvp-xs-btn" id="trn-back-ov">← Overview</button></div>' +
        '<p style="color:var(--mu);font-size:13px;margin:4px 0">Solved in bank: ' + (apt.solvedCount || 0) + ' / ' + (apt.totalInBank || 0) + ' (completed questions are skipped automatically).</p>' +
        '<div class="gvp-calc-preview"><b>Concept:</b> ' + esc((apt.guide && apt.guide.concept) || '') +
        '<div style="margin-top:6px"><b>Formulas &amp; Rules:</b><ul style="margin:4px 0 6px 18px">' + ((apt.guide && apt.guide.formulas) || []).map(f => '<li>' + esc(f) + '</li>').join('') + '</ul></div>' +
        '<div><b>Worked Example:</b> ' + esc((apt.guide && apt.guide.example) || '') + '</div></div>' +
        '<h3 style="margin-top:12px">Practice Questions</h3>' + qsHtml +
        '<button type="button" class="btn" id="trn-apt-submit" style="margin-top:12px">Check Aptitude Answers</button>' +
        revHtml +
        '<div class="gvp-notif-prefs" style="margin-top:14px"><b>End-of-Session Completion Check-In</b>' +
        '<div style="display:flex;gap:14px;flex-wrap:wrap;margin:8px 0">' +
        '<label class="gvp-chk-line"><input type="checkbox" id="chk-apt-done"' + (log.aptSession.completedLesson ? ' checked' : '') + '> Did you complete today\'s lesson?</label>' +
        '<label class="gvp-chk-line"><input type="checkbox" id="chk-apt-und"' + (log.aptSession.understood ? ' checked' : '') + '> Did you understand the topic?</label>' +
        '<label class="gvp-chk-line"><input type="checkbox" id="chk-apt-rev"' + (log.aptSession.needsRevision ? ' checked' : '') + '> Do you need revision?</label>' +
        '</div><button type="button" class="btn" id="trn-apt-complete">Save Session Completion</button></div>' +
        '</div>';
    } else if (panel === 'programming') {
      const lesson = prog.lesson || {};
      const ex = lesson.exercise || {};
      sessionBody =
        '<div class="card" style="margin-top:14px">' +
        '<div class="gvp-bar-between"><h2>Programming Trainer (9:00 PM – 10:00 PM IST): ' + esc(prog.title) + '</h2><button type="button" class="btn o gvp-xs-btn" id="trn-back-ov">← Overview</button></div>' +
        '<div style="font-size:12.5px;color:var(--lav-tx);margin-top:2px">Course: <b>' + esc(prog.courseName) + '</b> (Verified unlocked under your prerequisite progress)</div>' +
        '<div class="gvp-calc-preview"><b>Step-by-Step Guide:</b><ol style="margin:4px 0 6px 18px">' + (lesson.steps || []).map(s => '<li>' + esc(s) + '</li>').join('') + '</ol>' +
        '<b>Code Example:</b><pre style="margin:6px 0 0;padding:8px;border-radius:7px;background:var(--c1);overflow-x:auto;font-size:12px">' + esc(lesson.codeExample || '') + '</pre></div>' +
        '<h3 style="margin-top:12px">Coding Exercise: ' + esc(ex.title || '') + '</h3>' +
        '<p style="font-size:13px;color:var(--tx);margin:4px 0">' + esc(ex.prompt || '') + '</p>' +
        '<div style="font-size:12px;color:var(--mu);margin-bottom:6px">Sample Input: <code>' + esc(ex.sampleInput || '') + '</code> · Expected Output: <code>' + esc(ex.expectedOutput || '') + '</code></div>' +
        '<textarea id="trn-prog-code" rows="9" style="width:100%;font-family:Consolas,monospace;font-size:13px;padding:10px;border-radius:8px;border:1px solid var(--bd);background:var(--c2)">' + esc(state.teacher.progCode || ex.starterCode || '') + '</textarea>' +
        '<div style="display:flex;gap:8px;margin-top:8px;flex-wrap:wrap">' +
        '<button type="button" class="btn" id="trn-prog-run">Run &amp; Check Exercise</button>' +
        (ex.hint ? '<button type="button" class="btn o" id="trn-prog-hint">Show Hint</button>' : '') +
        '</div>' +
        (state.teacher.progResult ? '<div class="mob-banner" style="margin-top:10px">' + esc(state.teacher.progResult) + '</div>' : '') +
        '<div class="gvp-notif-prefs" style="margin-top:14px"><b>End-of-Session Completion Check-In</b>' +
        '<div style="display:flex;gap:14px;flex-wrap:wrap;margin:8px 0">' +
        '<label class="gvp-chk-line"><input type="checkbox" id="chk-prog-done"' + (log.progSession.completedLesson ? ' checked' : '') + '> Did you complete today\'s lesson?</label>' +
        '<label class="gvp-chk-line"><input type="checkbox" id="chk-prog-und"' + (log.progSession.understood ? ' checked' : '') + '> Did you understand the topic?</label>' +
        '<label class="gvp-chk-line"><input type="checkbox" id="chk-prog-rev"' + (log.progSession.needsRevision ? ' checked' : '') + '> Do you need revision?</label>' +
        '</div><button type="button" class="btn" id="trn-prog-complete">Save Session Completion</button></div>' +
        '</div>';
    } else {
      const notifNote = '<div class="tc" style="margin-top:14px"><b>Real Scheduled Notifications (Asia/Kolkata):</b> Scheduled at 6:00 AM, 7:00 PM, 9:00 PM, and 10:00 PM IST.<div style="font-size:12px;color:var(--mu);margin-top:4px">All scheduled notifications are always saved in your top-right Bell inbox. Optional browser popups require explicit permission and will not fire if your browser is closed or device blocks alerts.</div>' +
        (typeof window !== 'undefined' && 'Notification' in window
          ? '<button type="button" class="btn o gvp-xs-btn" id="trn-req-perm" style="margin-top:8px">' + (Notification.permission === 'granted' ? 'Browser Alerts Enabled ✓' : 'Optional: Enable Browser Notification') + '</button>'
          : '') +
        '</div>';

      sessionBody =
        '<div class="gvp-kpi-row" style="margin-top:14px">' +
        '<div class="gvp-kpi"><span>Weekly Progress</span><b>' + ((d.weeklyProgress && d.weeklyProgress.pct) || 0) + '% (' + ((d.weeklyProgress && d.weeklyProgress.completedSessions) || 0) + '/14)</b></div>' +
        '<div class="gvp-kpi"><span>Monthly Target (' + esc((d.monthlyTargets && d.monthlyTargets.month) || '') + ')</span><b>' + ((d.monthlyTargets && d.monthlyTargets.pct) || 0) + '%</b></div>' +
        '<div class="gvp-kpi"><span>Yearly Progress</span><b>' + ((d.yearlyTargets && d.yearlyTargets.completedSessions) || 0) + ' sessions</b></div>' +
        '<div class="gvp-kpi"><span>Pending Topics</span><b>' + (d.pendingTopics || []).length + '</b></div>' +
        '</div>' +
        '<div class="card" style="margin-top:14px"><h3>Revision Recommendations</h3>' +
        ((d.revisionRecommendations || []).length
          ? d.revisionRecommendations.map(r => '<div class="tc" style="margin-top:6px"><b>' + esc(r.subject) + ' — ' + esc(r.topic) + '</b> <span style="font-size:12px;color:var(--mu)">(' + esc(r.dateKey) + ' · ' + esc(r.reason) + ')</span></div>').join('')
          : '<p style="color:var(--mu);font-size:13px">No weak-topic revision flags yet.</p>') +
        '</div>' +
        '<div class="card" style="margin-top:14px"><h3>Postponed Topics &amp; Rescheduled History</h3>' +
        ((d.postponedTopics || []).length
          ? d.postponedTopics.map(p => '<div class="tc" style="margin-top:6px"><b>' + esc(p.subject) + ':</b> ' + esc(p.topic) + ' · Moved from ' + esc(p.fromDate) + ' → <b>' + esc(p.movedTo) + '</b></div>').join('')
          : '<p style="color:var(--mu);font-size:13px">No postponed sessions recorded.</p>') +
        '</div>' +
        notifNote;
    }

    app.innerHTML = host.topbar('<span>PERSONAL AI TEACHER &amp; STUDY TRAINER</span>') +
      '<div class="wrap">' +
      (state.teacher.banner ? '<div class="mob-banner" style="margin-bottom:10px">' + esc(state.teacher.banner) + '</div>' : '') +
      '<div class="card"><div class="gvp-bar-between"><div><h2 style="margin:0">Personal AI Teacher &amp; Daily Schedule</h2>' +
      '<div style="font-size:13px;color:var(--lav-tx);margin-top:3px"><b>' + esc(clk.slotLabel || '') + '</b> (' + esc(clk.timeStr || '') + ' IST)</div></div>' +
      '<div style="display:flex;gap:6px;flex-wrap:wrap">' +
      '<button type="button" class="btn ' + (panel === 'overview' ? '' : 'o') + ' gvp-xs-btn" data-trn-panel="overview">Schedule Overview</button>' +
      '<button type="button" class="btn ' + (panel === 'aptitude' ? '' : 'o') + ' gvp-xs-btn" data-trn-panel="aptitude">7 PM Aptitude</button>' +
      '<button type="button" class="btn ' + (panel === 'programming' ? '' : 'o') + ' gvp-xs-btn" data-trn-panel="programming">9 PM Programming</button>' +
      '</div></div>' +
      '<div class="gvp-sum-grid" style="margin-top:12px">' + scheduleCards + '</div></div>' +
      confirmCard + sessionBody + '</div>' + host.foot;

    host.wireTop();
    wireTeacherActions();
  }

  function wireTeacherActions() {
    const app = document.getElementById('app');
    if (!app) return;
    app.querySelectorAll('[data-trn-panel]').forEach(b => b.onclick = () => { state.teacher.activePanel = b.dataset.trnPanel; state.teacher.banner = ''; renderTeacherScreen(); });
    if (document.getElementById('trn-open-apt')) document.getElementById('trn-open-apt').onclick = () => { state.teacher.activePanel = 'aptitude'; renderTeacherScreen(); };
    if (document.getElementById('trn-open-prog')) document.getElementById('trn-open-prog').onclick = () => { state.teacher.activePanel = 'programming'; renderTeacherScreen(); };
    if (document.getElementById('trn-back-ov')) document.getElementById('trn-back-ov').onclick = () => { state.teacher.activePanel = 'overview'; renderTeacherScreen(); };

    app.querySelectorAll('[data-trn-conf]').forEach(b => b.onclick = async () => {
      const [subject, decision] = String(b.dataset.trnConf || '').split(':');
      const r = await apiJson('/api/teacher/confirm', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ subject, decision }) });
      if (r.ok && r.data) {
        state.teacher.data = r.data;
        state.teacher.banner = decision === 'yes' ? ('Confirmed ' + subject + ' for tonight ✓') : ('Moved uncompleted ' + subject + ' session to next available day cleanly.');
        if (host.onStudyRefresh) host.onStudyRefresh();
        renderTeacherScreen();
      }
    });

    app.querySelectorAll('[data-ta-qid]').forEach(inp => inp.onchange = () => {
      state.teacher.aptAnswers[inp.dataset.taQid] = Number(inp.value);
    });

    if (document.getElementById('trn-apt-submit')) document.getElementById('trn-apt-submit').onclick = async () => {
      const r = await apiJson('/api/teacher/aptitude/submit', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ answers: state.teacher.aptAnswers }) });
      if (r.ok && r.data) {
        state.teacher.aptReview = r.data;
        if (r.data.todayLog && state.teacher.data) state.teacher.data.todayLog = r.data.todayLog;
        renderTeacherScreen();
      }
    };

    if (document.getElementById('trn-apt-complete')) document.getElementById('trn-apt-complete').onclick = async () => {
      const completedLesson = !!(document.getElementById('chk-apt-done') && document.getElementById('chk-apt-done').checked);
      const understood = !!(document.getElementById('chk-apt-und') && document.getElementById('chk-apt-und').checked);
      const needsRevision = !!(document.getElementById('chk-apt-rev') && document.getElementById('chk-apt-rev').checked);
      const r = await apiJson('/api/teacher/complete', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ subject: 'aptitude', completedLesson, understood, needsRevision }) });
      if (r.ok && r.data) {
        state.teacher.data = r.data;
        state.teacher.banner = 'Aptitude session completion recorded ✓';
        if (host.onStudyRefresh) host.onStudyRefresh();
        renderTeacherScreen();
      }
    };

    if (document.getElementById('trn-prog-code')) document.getElementById('trn-prog-code').oninput = e => {
      state.teacher.progCode = e.target.value;
    };

    if (document.getElementById('trn-prog-hint')) document.getElementById('trn-prog-hint').onclick = () => {
      const ex = (state.teacher.data && state.teacher.data.programmingSession && state.teacher.data.programmingSession.lesson && state.teacher.data.programmingSession.lesson.exercise) || {};
      state.teacher.progResult = 'Hint: ' + (ex.hint || 'Check sample input/output formatting.');
      renderTeacherScreen();
    };

    if (document.getElementById('trn-prog-run')) document.getElementById('trn-prog-run').onclick = async () => {
      const ex = (state.teacher.data && state.teacher.data.programmingSession && state.teacher.data.programmingSession.lesson && state.teacher.data.programmingSession.lesson.exercise) || {};
      const code = state.teacher.progCode || '';
      const runR = await apiJson('/api/code/test', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ lang: ex.lang || 'c', code, inputs: [ex.sampleInput || ''] })
      });
      const res0 = runR.ok && Array.isArray(runR.data.results) ? runR.data.results[0] : { ok: false, err: 'Execution failed' };
      const outClean = String(res0.out || '').trim();
      const expClean = String(ex.expectedOutput || '').trim();
      const passed = !!res0.ok && outClean === expClean;
      const errText = !res0.ok ? (res0.err || 'Compile/runtime error') : (passed ? '' : `Expected "${expClean}" but printed "${outClean}".`);

      const subR = await apiJson('/api/teacher/programming/submit', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ passed, errorText: errText }) });
      state.teacher.progResult = (subR.data && subR.data.feedback) || (passed ? 'Passed ✓' : errText);
      if (subR.data && subR.data.todayLog && state.teacher.data) state.teacher.data.todayLog = subR.data.todayLog;
      renderTeacherScreen();
    };

    if (document.getElementById('trn-prog-complete')) document.getElementById('trn-prog-complete').onclick = async () => {
      const completedLesson = !!(document.getElementById('chk-prog-done') && document.getElementById('chk-prog-done').checked);
      const understood = !!(document.getElementById('chk-prog-und') && document.getElementById('chk-prog-und').checked);
      const needsRevision = !!(document.getElementById('chk-prog-rev') && document.getElementById('chk-prog-rev').checked);
      const r = await apiJson('/api/teacher/complete', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ subject: 'programming', completedLesson, understood, needsRevision }) });
      if (r.ok && r.data) {
        state.teacher.data = r.data;
        state.teacher.banner = 'Programming session completion recorded ✓';
        if (host.onStudyRefresh) host.onStudyRefresh();
        renderTeacherScreen();
      }
    };

    if (document.getElementById('trn-req-perm')) document.getElementById('trn-req-perm').onclick = async () => {
      if (typeof window === 'undefined' || !('Notification' in window)) return;
      try {
        const perm = await Notification.requestPermission();
        state.teacher.banner = perm === 'granted' ? 'Browser alerts enabled ✓' : 'Permission not granted; in-portal Notification Bell remains active.';
        renderTeacherScreen();
      } catch (_) { }
    };
  }

  // ===== 2. DATA STRUCTURES & ALGORITHMS (DSA) COURSE VIEW =====
  function renderDsaScreen() {
    const app = document.getElementById('app');
    if (!app) return;
    const esc = host.esc;
    if (!state.dsa.loaded && !state.dsa.loading) {
      app.innerHTML = host.topbar('<span>DATA STRUCTURES &amp; ALGORITHMS</span>') + '<div class="wrap"><div class="card"><div class="gvp-loader"></div><p style="text-align:center">Loading DSA Course Curriculum...</p></div></div>' + host.foot;
      host.wireTop();
      loadDsaCurriculum(true).then(() => { if (host.getView() === 'dsa') renderDsaScreen(); });
      return;
    }

    const ds = state.dsa.data || { levels: [] };
    const levels = ds.levels || [];
    const selLv = state.dsa.selLevelId ? levels.find(l => l.id === state.dsa.selLevelId) : null;

    // Level View (Videos -> Practice -> Test + Calculator)
    if (selLv) {
      const tab = state.dsa.tab || 'videos';
      const p = selLv.progress || { videosWatched: {}, mcqScore: null, codingPassed: false, assessment: null };
      let tabHtml = '';

      if (tab === 'videos') {
        const vids = selLv.videos || [];
        tabHtml = '<div class="card" style="margin-top:12px"><h3>Video Lessons</h3>' +
          (vids.length
            ? '<div class="cards">' + vids.map(v => {
              const yt = extractYtId(v.url);
              const watched = !!(p.videosWatched && p.videosWatched[v.id]);
              return '<div class="card"><b>' + esc(v.title) + '</b><div style="font-size:12px;color:var(--mu);margin:4px 0 8px">' + esc(v.url) + '</div>' +
                (yt ? '<div class="yt-wrap" style="margin-bottom:8px"><iframe src="https://www.youtube.com/embed/' + encodeURIComponent(yt) + '?rel=0" allowfullscreen></iframe></div>' : '<a class="btn o" href="' + esc(v.url) + '" target="_blank" rel="noopener">Open Video ↗</a>') +
                '<button type="button" class="btn ' + (watched ? 'o' : '') + ' gvp-xs-btn" data-dsa-watch="' + esc(v.id) + '">' + (watched ? 'Watched ✓' : 'Mark Watched') + '</button></div>';
            }).join('') + '</div>'
            : '<p style="color:var(--mu);font-size:13px">No video lessons added for this DSA level yet. Add verified YouTube URLs in <b>Admin Settings → Courses &amp; DSA</b>.</p>') +
          '</div>';
      } else if (tab === 'practice') {
        const mcqs = selLv.practiceMcqs || [];
        const ex = selLv.codingExercise;
        tabHtml =
          '<div class="card" style="margin-top:12px"><h3>Concept Overview</h3><p style="font-size:13.5px;color:var(--mu);margin:4px 0">' + esc(selLv.overview || '') + '</p>' +
          '<div><b>Key Topics:</b> ' + (selLv.topics || []).map(tp => '<span class="tag Unlocked" style="margin:2px">' + esc(tp) + '</span>').join('') + '</div></div>' +
          '<div class="card" style="margin-top:12px"><h3>Practice Questions</h3>' +
          (mcqs.length
            ? mcqs.map((q, qi) =>
              '<div class="tc" style="margin-top:8px"><div><b>Q' + (qi + 1) + '.</b> ' + esc(q.q) + '</div>' +
              q.opts.map((o, oi) => '<label class="gvp-chk-line"><input type="radio" name="dm_' + qi + '" value="' + oi + '"' + (Number(state.dsa.mcqAns[qi]) === oi ? ' checked' : '') + ' data-dsa-mq="' + qi + '"> ' + esc(o) + '</label>').join('') +
              (state.dsa.mcqRes && state.dsa.mcqRes.details && state.dsa.mcqRes.details[qi] ? '<div style="font-size:12px;margin-top:4px;color:' + (state.dsa.mcqRes.details[qi].ok ? '#22c55e' : '#ef4444') + '">' + (state.dsa.mcqRes.details[qi].ok ? '✓ Correct' : '✗ Correct answer: ' + esc(q.opts[state.dsa.mcqRes.details[qi].correctIndex])) + ' — ' + esc(state.dsa.mcqRes.details[qi].explanation) + '</div>' : '') +
              '</div>'
            ).join('') + '<button type="button" class="btn" id="dsa-mcq-check" style="margin-top:10px">Check Practice MCQs</button>'
            : '<p style="color:var(--mu)">No practice MCQs configured yet.</p>') +
          '</div>' +
          (ex ? '<div class="card" style="margin-top:12px"><h3>Coding Exercise: ' + esc(ex.title) + '</h3>' +
            '<p style="font-size:13px">' + esc(ex.prompt) + '</p>' +
            '<div style="font-size:12px;color:var(--mu);margin-bottom:6px">Sample Input: <code>' + esc(ex.sampleInput) + '</code> · Expected Output: <code>' + esc(ex.expectedOutput) + '</code></div>' +
            '<textarea id="dsa-code-inp" rows="9" style="width:100%;font-family:Consolas,monospace;font-size:13px;padding:10px;border-radius:8px;border:1px solid var(--bd);background:var(--c2)">' + esc(state.dsa.code || ex.cTemplate || '') + '</textarea>' +
            '<div style="display:flex;gap:8px;margin-top:8px"><button type="button" class="btn" id="dsa-code-run">Run Coding Exercise</button></div>' +
            (state.dsa.codeRes ? '<div class="mob-banner" style="margin-top:8px">' + esc(state.dsa.codeRes) + '</div>' : '') +
            '</div>' : '');
      } else {
        const mcqs = selLv.practiceMcqs || [];
        const calcHtml = state.dsa.calcOpen
          ? '<div class="card" style="margin:10px 0;max-width:300px"><div class="gvp-bar-between"><b>Test Calculator</b><button type="button" class="btn o gvp-xs-btn" id="dsa-calc-close">✕</button></div>' +
          '<input id="dsa-calc-expr" type="text" placeholder="e.g. 2^10 + 15" value="' + esc(state.dsa.calcExpr || '') + '" style="width:100%;margin-top:6px;padding:6px 8px;border:1px solid var(--bd);border-radius:6px;background:var(--c2)">' +
          '<button type="button" class="btn gvp-xs-btn" id="dsa-calc-eval" style="margin-top:6px">Calculate</button><div id="dsa-calc-out" style="margin-top:4px;font-size:13px;font-weight:700"></div></div>'
          : '';
        tabHtml =
          '<div class="card" style="margin-top:12px"><div class="gvp-bar-between"><h3>Level Assessment Test (' + esc(selLv.title) + ')</h3><button type="button" class="btn o gvp-xs-btn" id="dsa-calc-btn">Calculator</button></div>' +
          calcHtml +
          '<p style="color:var(--mu);font-size:13px">Pass threshold: 60% combining concept MCQs' + (selLv.codingExercise ? ' and coding exercise completion' : '') + '.</p>' +
          mcqs.map((q, qi) =>
            '<div class="tc" style="margin-top:8px"><div><b>Q' + (qi + 1) + '.</b> ' + esc(q.q) + '</div>' +
            q.opts.map((o, oi) => '<label class="gvp-chk-line"><input type="radio" name="dt_' + qi + '" value="' + oi + '"' + (Number(state.dsa.testAns[qi]) === oi ? ' checked' : '') + ' data-dsa-tq="' + qi + '"> ' + esc(o) + '</label>').join('') +
            '</div>'
          ).join('') +
          (selLv.codingExercise ? '<div style="margin-top:8px;font-size:12.5px">Coding Exercise Status: ' + (p.codingPassed || state.dsa.codingPassed ? '<b style="color:#22c55e">Passed ✓</b>' : '<span>Optional in Practice tab (pass adds to total score)</span>') + '</div>' : '') +
          '<button type="button" class="btn" id="dsa-test-submit" style="margin-top:12px">Submit Level Assessment</button>' +
          (p.assessment ? '<div class="mob-banner" style="margin-top:10px">Latest Assessment: <b>' + p.assessment.earned + ' / ' + p.assessment.total + ' (' + p.assessment.pct + '%)</b> · ' + (p.assessment.passed ? 'PASSED ✓ Next level unlocked!' : 'Keep practicing') + '</div>' : '') +
          '</div>';
      }

      app.innerHTML = host.topbar('<span>DSA · ' + esc(selLv.title) + '</span>') +
        '<div class="wrap">' +
        (state.dsa.banner ? '<div class="mob-banner" style="margin-bottom:10px">' + esc(state.dsa.banner) + '</div>' : '') +
        '<div class="apt-head"><button type="button" class="btn o" id="dsa-back-levels">← DSA Levels</button><span class="tag ' + (p.assessment && p.assessment.passed ? 'Completed' : 'Unlocked') + '">' + (p.assessment && p.assessment.passed ? 'Completed ✓' : 'Unlocked') + '</span></div>' +
        '<h2>' + esc(selLv.title) + '</h2>' +
        '<div class="adm-tabs" style="margin-top:10px">' +
        '<button type="button" class="adm-tab' + (tab === 'videos' ? ' on' : '') + '" data-dsa-tab="videos">1. Video Lessons</button>' +
        '<button type="button" class="adm-tab' + (tab === 'practice' ? ' on' : '') + '" data-dsa-tab="practice">2. Practice &amp; Coding</button>' +
        '<button type="button" class="adm-tab' + (tab === 'test' ? ' on' : '') + '" data-dsa-tab="test">3. Assessment Test</button>' +
        '</div>' + tabHtml + '</div>' + host.foot;

      host.wireTop();
      wireDsaActions(selLv);
      return;
    }

    const doneCount = levels.filter(l => l.progress && l.progress.assessment && l.progress.assessment.passed).length;
    app.innerHTML = host.topbar('<span>DATA STRUCTURES &amp; ALGORITHMS (DSA)</span>') +
      '<div class="wrap">' +
      '<div class="apt-head"><button type="button" class="btn o" id="dsa-home">← Home</button><span class="tag Unlocked">' + doneCount + ' / ' + levels.length + ' Levels Completed</span></div>' +
      '<h2>Data Structures and Algorithms (DSA)</h2>' +
      '<p style="color:var(--mu);margin:4px 0 12px">Learn Data Structures, Algorithms and Problem Solving. Course progression: Levels → Videos → Practice → Assessment Test.</p>' +
      (!ds.rootUnlocked ? '<div class="warn" style="margin-bottom:12px">' + esc(ds.lockReason || 'Locked by prerequisite settings.') + '</div>' : '') +
      '<div class="cards" style="grid-template-columns:repeat(auto-fit,minmax(275px,1fr))">' +
      levels.map(lv => {
        const ass = lv.progress && lv.progress.assessment;
        return '<div class="card lang-card">' +
          '<div class="gvp-img-wrap"><img src="assets/images/cat-dsa.svg" alt="' + esc(lv.title) + '" loading="lazy"></div>' +
          '<div class="gvp-bar-between"><h2 style="font-size:16px">' + esc(lv.title) + '</h2><span class="tag ' + (ass && ass.passed ? 'Completed' : lv.unlocked ? 'Unlocked' : 'Locked') + '" style="margin:0">' + (ass && ass.passed ? (ass.pct + '% ✓') : lv.unlocked ? 'Unlocked' : 'Locked') + '</span></div>' +
          '<p style="margin:6px 0 10px;font-size:13px"><b>Topics:</b> ' + esc((lv.topics || []).join(' · ')) + '</p>' +
          (lv.unlocked
            ? '<button type="button" class="btn" data-dsa-open="' + esc(lv.id) + '">Start</button>'
            : '<div style="font-size:12px;color:var(--mu);margin-bottom:8px">' + esc(lv.lockReason) + '</div><button type="button" class="btn" disabled>Locked</button>') +
          '</div>';
      }).join('') +
      '</div></div>' + host.foot;

    host.wireTop();
    if (document.getElementById('dsa-home')) document.getElementById('dsa-home').onclick = () => host.go('home');
    app.querySelectorAll('[data-dsa-open]').forEach(b => b.onclick = () => {
      const id = b.dataset.dsaOpen;
      const lv = levels.find(x => x.id === id);
      state.dsa.selLevelId = id;
      state.dsa.tab = 'videos';
      state.dsa.mcqAns = {};
      state.dsa.mcqRes = null;
      state.dsa.testAns = {};
      state.dsa.codeRes = null;
      state.dsa.codingPassed = !!(lv && lv.progress && lv.progress.codingPassed);
      state.dsa.code = (lv && lv.codingExercise && lv.codingExercise.cTemplate) || '';
      renderDsaScreen();
    });
  }

  function wireDsaActions(selLv) {
    const app = document.getElementById('app');
    if (!app) return;
    if (document.getElementById('dsa-back-levels')) document.getElementById('dsa-back-levels').onclick = () => { state.dsa.selLevelId = null; state.dsa.banner = ''; renderDsaScreen(); };
    app.querySelectorAll('[data-dsa-tab]').forEach(b => b.onclick = () => { state.dsa.tab = b.dataset.dsaTab; renderDsaScreen(); });
    app.querySelectorAll('[data-dsa-watch]').forEach(b => b.onclick = async () => {
      const r = await apiJson('/api/dsa/practice', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ levelId: selLv.id, videoId: b.dataset.dsaWatch }) });
      if (r.ok) { state.dsa.data = r.data; renderDsaScreen(); }
    });
    app.querySelectorAll('[data-dsa-mq]').forEach(inp => inp.onchange = () => { state.dsa.mcqAns[Number(inp.dataset.dsaMq)] = Number(inp.value); });
    if (document.getElementById('dsa-mcq-check')) document.getElementById('dsa-mcq-check').onclick = async () => {
      const answers = (selLv.practiceMcqs || []).map((_, i) => state.dsa.mcqAns[i] != null ? state.dsa.mcqAns[i] : -1);
      const r = await apiJson('/api/dsa/practice', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ levelId: selLv.id, mcqAnswers: answers }) });
      if (r.ok) { state.dsa.mcqRes = r.data; state.dsa.data = r.data; renderDsaScreen(); }
    };
    if (document.getElementById('dsa-code-inp')) document.getElementById('dsa-code-inp').oninput = e => { state.dsa.code = e.target.value; };
    if (document.getElementById('dsa-code-run')) document.getElementById('dsa-code-run').onclick = async () => {
      const ex = selLv.codingExercise;
      if (!ex) return;
      const cases = [{ input: ex.sampleInput || '', expected: ex.expectedOutput || '' }, ...(ex.hiddenTests || []).map(h => ({ input: h.input, expected: h.output }))];
      const runR = await apiJson('/api/code/test', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ lang: 'c', code: state.dsa.code || '', inputs: cases.map(c => c.input) }) });
      const results = (runR.ok && Array.isArray(runR.data.results)) ? runR.data.results : [];
      let passedCnt = 0, firstErr = '';
      results.forEach((res, i) => {
        if (res.ok && String(res.out || '').trim() === String(cases[i].expected || '').trim()) passedCnt++;
        else if (!firstErr) firstErr = res.err || `Case ${i + 1}: expected "${cases[i].expected}", got "${String(res.out || '').trim()}"`;
      });
      const allOk = passedCnt === cases.length && cases.length > 0;
      if (allOk) {
        state.dsa.codingPassed = true;
        await apiJson('/api/dsa/practice', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ levelId: selLv.id, codingPassed: true }) });
        state.dsa.codeRes = `All ${cases.length} test cases passed ✓`;
      } else {
        state.dsa.codeRes = `Passed ${passedCnt}/${cases.length} cases. ${firstErr}`;
      }
      renderDsaScreen();
    };
    app.querySelectorAll('[data-dsa-tq]').forEach(inp => inp.onchange = () => { state.dsa.testAns[Number(inp.dataset.dsaTq)] = Number(inp.value); });
    if (document.getElementById('dsa-test-submit')) document.getElementById('dsa-test-submit').onclick = async () => {
      const answers = (selLv.practiceMcqs || []).map((_, i) => state.dsa.testAns[i] != null ? state.dsa.testAns[i] : -1);
      const r = await apiJson('/api/dsa/assess', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ levelId: selLv.id, mcqAnswers: answers, codingPassed: state.dsa.codingPassed }) });
      if (r.ok) {
        state.dsa.data = r.data;
        state.dsa.banner = r.data.assessment && r.data.assessment.passed ? 'Level passed! Next DSA level unlocked ✓' : 'Assessment scored — score >= 60% to unlock next level.';
        renderDsaScreen();
      }
    };
    if (document.getElementById('dsa-calc-btn')) document.getElementById('dsa-calc-btn').onclick = () => { state.dsa.calcOpen = !state.dsa.calcOpen; renderDsaScreen(); };
    if (document.getElementById('dsa-calc-close')) document.getElementById('dsa-calc-close').onclick = () => { state.dsa.calcOpen = false; renderDsaScreen(); };
    if (document.getElementById('dsa-calc-eval')) document.getElementById('dsa-calc-eval').onclick = () => {
      const raw = (document.getElementById('dsa-calc-expr') && document.getElementById('dsa-calc-expr').value.trim()) || '';
      state.dsa.calcExpr = raw;
      const outEl = document.getElementById('dsa-calc-out');
      if (!outEl) return;
      if (!/^[0-9+\-*/().%\s^]+$/.test(raw)) { outEl.textContent = 'Invalid expression'; return; }
      try {
        const val = Function('"use strict";return (' + raw.replace(/\^/g, '**') + ')')();
        outEl.textContent = Number.isFinite(val) ? '= ' + val : 'Invalid';
      } catch (_) { outEl.textContent = 'Error'; }
    };
  }

  // ===== 3. ABOUT US PAGE =====
  function renderAboutScreen() {
    const app = document.getElementById('app');
    if (!app) return;
    const offers = [
      'Structured Programming Courses',
      'Aptitude Learning',
      'DSA Practice',
      'Video Lessons',
      'Coding Assessments',
      'SQL Practice Environment',
      'Learning Progress Tracking',
      'Daily and Monthly Targets',
      'Study Reminders'
    ];
    app.innerHTML = host.topbar('<span>ABOUT US</span>') +
      '<div class="wrap">' +
      '<div class="apt-head"><button type="button" class="btn o" id="abt-back">← Back</button></div>' +
      '<div class="card" style="border-left:4px solid var(--lav)">' +
      '<div class="gvp-brand-eyebrow">ABOUT GV SKILL PORTAL</div>' +
      '<h1 style="margin:4px 0 8px;font-size:24px">Welcome to the Growth Vision Skill Portal.</h1>' +
      '<p class="gvp-tagline" style="margin:0 0 10px;font-weight:700">Learn. Practice. Improve. Achieve.</p>' +
      '<p style="color:var(--mu);margin:0">A personal learning platform designed to help students develop programming knowledge, aptitude skills and problem-solving abilities.</p>' +
      '</div>' +
      '<div class="card" style="margin-top:14px">' +
      '<h2 style="margin:0 0 8px">Our Mission</h2>' +
      '<p style="color:var(--mu);margin:0">To provide a structured learning environment where students can learn, practise and track their progress through organized courses and assessments.</p>' +
      '</div>' +
      '<div class="card" style="margin-top:14px">' +
      '<h2 style="margin:0 0 10px">What We Offer</h2>' +
      '<div class="gvp-sum-grid">' +
      offers.map(o => '<div class="tc" style="margin:0"><b>' + host.esc(o) + '</b></div>').join('') +
      '</div></div>' +
      '<div class="card" style="margin-top:14px">' +
      '<h2 style="margin:0 0 6px">Created By</h2>' +
      '<div style="font-size:17px;font-weight:800">Vivin</div>' +
      '<div style="color:var(--mu);font-size:13.5px">Developer &amp; Student</div>' +
      '</div></div>' + host.foot;

    host.wireTop();
    if (document.getElementById('abt-back')) document.getElementById('abt-back').onclick = () => host.go(host.getUser() ? 'home' : 'login');
  }

  window.GvpTeacherUI = {
    init(cfg) { host = Object.assign(host, cfg || {}); resetState(); },
    resetState,
    loadTeacherDashboard,
    loadDsaCurriculum,
    renderTeacherScreen,
    renderDsaScreen,
    renderAboutScreen,
    getState: () => state
  };
})();

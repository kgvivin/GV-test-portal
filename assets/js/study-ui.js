(function () {
  'use strict';

  let host = {
    getUser: () => null,
    getUserName: () => '',
    getUserRole: () => 'student',
    getView: () => 'home',
    go: () => {},
    esc: s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])),
    modal: () => {},
    toggleTheme: () => {},
    getTheme: () => 'light',
    doLogout: () => {},
    topbar: () => '',
    foot: '',
    wireTop: () => {}
  };

  const state = {
    notif: {
      loaded: false,
      loading: false,
      open: false,
      prefsOpen: false,
      cat: 'all',
      list: [],
      unreadCount: 0,
      countsByCat: { all: 0, reminder: 0, deadline: 0, overdue: 0, completed: 0, plan_update: 0 },
      prefs: null
    },
    profOpen: false,
    study: {
      loaded: false,
      loading: false,
      overview: null,
      trackerTab: 'daily',
      calMode: 'month',
      selectedDate: '',
      selectedMonth: '',
      roadmapSec: 'all',
      banner: ''
    }
  };

  function getIstToday() {
    try {
      return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
    } catch (_) {
      return new Date().toISOString().slice(0, 10);
    }
  }

  function addDaysYmd(ymd, delta) {
    const t = Date.parse(ymd + 'T00:00:00Z');
    if (!Number.isFinite(t)) return ymd;
    return new Date(t + delta * 86400000).toISOString().slice(0, 10);
  }

  function daysInclusive(a, b) {
    const t1 = Date.parse(a + 'T00:00:00Z');
    const t2 = Date.parse(b + 'T00:00:00Z');
    if (!Number.isFinite(t1) || !Number.isFinite(t2) || t2 < t1) return 1;
    return Math.floor((t2 - t1) / 86400000) + 1;
  }

  async function apiJson(url, opts) {
    const res = await fetch(url, Object.assign({ credentials: 'same-origin' }, opts || {}));
    const data = await res.json().catch(() => ({}));
    return { ok: res.ok && data.ok !== false, status: res.status, data };
  }

  function resetState() {
    const today = getIstToday();
    state.notif = {
      loaded: false, loading: false, open: false, prefsOpen: false, cat: 'all',
      list: [], unreadCount: 0, countsByCat: { all: 0, reminder: 0, deadline: 0, overdue: 0, completed: 0, plan_update: 0 }, prefs: null
    };
    state.profOpen = false;
    state.study = {
      loaded: false, loading: false, overview: null, trackerTab: 'daily', calMode: 'month',
      selectedDate: today, selectedMonth: today.slice(0, 7), roadmapSec: 'all', banner: ''
    };
  }

  // ===== Incremental Header Notification Bell & Profile Dropdown (No full page re-renders!) =====
  let inflightNotif = null;
  async function loadNotifications(force) {
    if (!host.getUser() || (typeof location !== 'undefined' && location.protocol === 'file:')) return state.notif;
    if (inflightNotif && !force) return inflightNotif;
    state.notif.loading = true;
    inflightNotif = (async () => {
      try {
        const r = await apiJson('/api/notifications');
        if (r.ok && r.data) {
          state.notif.loaded = true;
          state.notif.list = Array.isArray(r.data.notifications) ? r.data.notifications : [];
          state.notif.unreadCount = Number(r.data.unreadCount || 0);
          state.notif.countsByCat = r.data.countsByCat || state.notif.countsByCat;
          state.notif.prefs = r.data.reminderPrefs || state.notif.prefs;
          updateBellDOM();
        }
      } catch (_) { }
      state.notif.loading = false;
      inflightNotif = null;
      return state.notif;
    })();
    return inflightNotif;
  }

  function updateBellDOM() {
    const badge = document.getElementById('gvp-bell-badge');
    const bellBtn = document.getElementById('gvp-bell-btn');
    const unread = Number(state.notif.unreadCount || 0);
    if (badge) {
      badge.textContent = unread > 99 ? '99+' : String(unread);
      badge.style.display = unread > 0 ? 'inline-flex' : 'none';
    }
    if (bellBtn) {
      bellBtn.setAttribute('aria-label', unread > 0 ? ('Notifications (' + unread + ' unread)') : 'Notifications');
      bellBtn.classList.toggle('has-unread', unread > 0);
    }
    const panel = document.getElementById('gvp-bell-panel');
    if (panel) {
      panel.style.display = state.notif.open ? 'block' : 'none';
      if (state.notif.open) renderBellPanelBody(panel);
    }
    const profMenu = document.getElementById('gvp-prof-menu');
    if (profMenu) {
      profMenu.style.display = state.profOpen ? 'block' : 'none';
    }
  }

  function renderBellPanelBody(panelEl) {
    const esc = host.esc;
    const n = state.notif;
    const list = Array.isArray(n.list) ? n.list : [];
    const unread = Number(n.unreadCount || 0);
    const cat = n.cat || 'all';
    const counts = n.countsByCat || {};

    const tabs = [
      ['all', 'All (' + (counts.all != null ? counts.all : list.length) + ')'],
      ['reminder', 'Reminders' + (counts.reminder ? ' (' + counts.reminder + ')' : '')],
      ['deadline', 'Upcoming Deadlines' + (counts.deadline ? ' (' + counts.deadline + ')' : '')],
      ['overdue', 'Overdue Tasks' + (counts.overdue ? ' (' + counts.overdue + ')' : '')],
      ['completed', 'Completed Targets' + (counts.completed ? ' (' + counts.completed + ')' : '')],
      ['plan_update', 'Study Plan Updates' + (counts.plan_update ? ' (' + counts.plan_update + ')' : '')]
    ];
    const catLabels = {
      reminder: 'Reminder',
      deadline: 'Deadline',
      overdue: 'Overdue',
      completed: 'Completed',
      plan_update: 'Plan Update'
    };

    const filtered = cat === 'all' ? list : list.filter(x => x.category === cat);
    const prefs = n.prefs || { dailyStudyEnabled: true, deadlineRemindersEnabled: true, overdueAlertsEnabled: true, weeklySummaryEnabled: true, studyGoalLabel: 'Daily Semester IV & Placement Target', studyTime: '19:00' };

    const prefsHtml = n.prefsOpen
      ? '<div class="gvp-bell-prefs">' +
      '<div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px"><b>Reminder Preferences</b><button type="button" class="btn o" data-bell-act="toggle-prefs" style="padding:3px 9px;font-size:11.5px">Done</button></div>' +
      '<label class="gvp-chk-line"><input type="checkbox" id="bp-daily"' + (prefs.dailyStudyEnabled !== false ? ' checked' : '') + '> Daily pending task reminders</label>' +
      '<label class="gvp-chk-line"><input type="checkbox" id="bp-dl"' + (prefs.deadlineRemindersEnabled !== false ? ' checked' : '') + '> Upcoming deadline alerts</label>' +
      '<label class="gvp-chk-line"><input type="checkbox" id="bp-ov"' + (prefs.overdueAlertsEnabled !== false ? ' checked' : '') + '> Overdue task reminders</label>' +
      '<label class="gvp-chk-line"><input type="checkbox" id="bp-wk"' + (prefs.weeklySummaryEnabled !== false ? ' checked' : '') + '> Weekly &amp; monthly target alerts</label>' +
      '<div style="display:flex;gap:6px;margin-top:8px;flex-wrap:wrap">' +
      '<input id="bp-goal" type="text" value="' + esc(prefs.studyGoalLabel || '') + '" placeholder="Study reminder label" style="flex:1;min-width:140px;padding:6px 8px;border:1px solid var(--bd);border-radius:7px;background:var(--c1);font-size:12px">' +
      '<input id="bp-time" type="time" value="' + esc(prefs.studyTime || '19:00') + '" style="padding:6px 8px;border:1px solid var(--bd);border-radius:7px;background:var(--c1);font-size:12px">' +
      '<button type="button" class="btn" data-bell-act="save-prefs" style="padding:6px 12px;font-size:12px">Save</button>' +
      '</div></div>'
      : '';

    const itemsHtml = filtered.length
      ? filtered.slice(0, 40).map(it =>
        '<div class="gvp-bell-item' + (!it.read ? ' unread' : '') + '">' +
        '<div class="gvp-bell-item-top">' +
        '<span class="gvp-pill-cat cat-' + esc(it.category) + '">' + esc(catLabels[it.category] || 'Update') + '</span>' +
        '<span class="gvp-pill-subj">' + esc(it.subject || 'General') + '</span>' +
        '<span class="gvp-bell-status ' + (it.read ? 'read' : 'unread') + '">' + (it.read ? 'Read' : '● Unread') + '</span>' +
        '</div>' +
        '<div class="gvp-bell-title">' + esc(it.title) + '</div>' +
        '<div class="gvp-bell-desc">' + esc(it.body) + '</div>' +
        '<div class="gvp-bell-meta">' +
        '<span>Due/Date: <b>' + esc(it.relevantDate || '—') + '</b></span>' +
        '<span>Created: ' + esc(it.istTime || it.createdDate || '') + '</span>' +
        '</div>' +
        '<div class="gvp-bell-actions">' +
        (!it.read ? '<button type="button" class="btn o gvp-xs-btn" data-bell-read="' + esc(it.id) + '">Mark as Read</button>' : '') +
        '<button type="button" class="btn o gvp-xs-btn" data-bell-clear="' + esc(it.id) + '">Clear Notification</button>' +
        '</div></div>'
      ).join('')
      : '<div style="padding:18px 12px;text-align:center;color:var(--mu);font-size:13px">No notifications in this category.</div>';

    panelEl.innerHTML =
      '<div class="gvp-bell-head">' +
      '<div><b>Notifications</b> <span class="gvp-notif-badge" style="margin-left:6px">' + (unread > 0 ? (unread + ' unread') : 'All read') + '</span></div>' +
      '<div style="display:flex;gap:6px;flex-wrap:wrap">' +
      (unread > 0 ? '<button type="button" class="btn o gvp-xs-btn" data-bell-act="read-all">Mark All Read</button>' : '') +
      (list.length > 0 ? '<button type="button" class="btn o gvp-xs-btn" data-bell-act="clear-all">Clear All</button>' : '') +
      '<button type="button" class="btn o gvp-xs-btn" data-bell-act="toggle-prefs">Preferences</button>' +
      '<button type="button" class="btn o gvp-xs-btn" data-bell-act="close">✕</button>' +
      '</div></div>' +
      prefsHtml +
      '<div class="gvp-bell-tabs">' +
      tabs.map(([k, lbl]) => '<button type="button" class="gvp-notif-tab' + (cat === k ? ' on' : '') + '" data-bell-cat="' + k + '">' + esc(lbl) + '</button>').join('') +
      '</div>' +
      '<div class="gvp-bell-list">' + itemsHtml + '</div>';

    panelEl.querySelectorAll('[data-bell-cat]').forEach(b => b.onclick = (e) => {
      e.stopPropagation();
      state.notif.cat = b.dataset.bellCat;
      renderBellPanelBody(panelEl);
    });
    panelEl.querySelectorAll('[data-bell-read]').forEach(b => b.onclick = async (e) => {
      e.stopPropagation();
      const r = await apiJson('/api/notifications/read', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: b.dataset.bellRead }) });
      if (r.ok && r.data) {
        state.notif.list = r.data.notifications || state.notif.list;
        state.notif.unreadCount = Number(r.data.unreadCount || 0);
        state.notif.countsByCat = r.data.countsByCat || state.notif.countsByCat;
        updateBellDOM();
      }
    });
    panelEl.querySelectorAll('[data-bell-clear]').forEach(b => b.onclick = async (e) => {
      e.stopPropagation();
      const r = await apiJson('/api/notifications/clear', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: b.dataset.bellClear }) });
      if (r.ok && r.data) {
        state.notif.list = r.data.notifications || [];
        state.notif.unreadCount = Number(r.data.unreadCount || 0);
        state.notif.countsByCat = r.data.countsByCat || state.notif.countsByCat;
        updateBellDOM();
      }
    });
    const actBtn = act => panelEl.querySelector('[data-bell-act="' + act + '"]');
    if (actBtn('close')) actBtn('close').onclick = (e) => { e.stopPropagation(); state.notif.open = false; updateBellDOM(); };
    if (actBtn('toggle-prefs')) actBtn('toggle-prefs').onclick = (e) => { e.stopPropagation(); state.notif.prefsOpen = !state.notif.prefsOpen; renderBellPanelBody(panelEl); };
    if (actBtn('read-all')) actBtn('read-all').onclick = async (e) => {
      e.stopPropagation();
      const r = await apiJson('/api/notifications/read', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ all: true }) });
      if (r.ok && r.data) {
        state.notif.list = r.data.notifications || [];
        state.notif.unreadCount = 0;
        state.notif.countsByCat = r.data.countsByCat || state.notif.countsByCat;
        updateBellDOM();
      }
    };
    if (actBtn('clear-all')) actBtn('clear-all').onclick = async (e) => {
      e.stopPropagation();
      const r = await apiJson('/api/notifications/clear', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ all: true }) });
      if (r.ok && r.data) {
        state.notif.list = [];
        state.notif.unreadCount = 0;
        state.notif.countsByCat = { all: 0, reminder: 0, deadline: 0, overdue: 0, completed: 0, plan_update: 0 };
        updateBellDOM();
      }
    };
    if (actBtn('save-prefs')) actBtn('save-prefs').onclick = async (e) => {
      e.stopPropagation();
      const payload = {
        dailyStudyEnabled: !!(panelEl.querySelector('#bp-daily') && panelEl.querySelector('#bp-daily').checked),
        deadlineRemindersEnabled: !!(panelEl.querySelector('#bp-dl') && panelEl.querySelector('#bp-dl').checked),
        overdueAlertsEnabled: !!(panelEl.querySelector('#bp-ov') && panelEl.querySelector('#bp-ov').checked),
        weeklySummaryEnabled: !!(panelEl.querySelector('#bp-wk') && panelEl.querySelector('#bp-wk').checked),
        studyGoalLabel: (panelEl.querySelector('#bp-goal') && panelEl.querySelector('#bp-goal').value.trim()) || 'Daily Semester IV & Placement Target',
        studyTime: (panelEl.querySelector('#bp-time') && panelEl.querySelector('#bp-time').value) || '19:00'
      };
      const r = await apiJson('/api/notifications/preferences', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) });
      if (r.ok && r.data) {
        state.notif.prefs = r.data.reminderPrefs || payload;
        state.notif.list = r.data.notifications || state.notif.list;
        state.notif.unreadCount = Number(r.data.unreadCount || 0);
        state.notif.countsByCat = r.data.countsByCat || state.notif.countsByCat;
        state.notif.prefsOpen = false;
        updateBellDOM();
      }
    };
  }

  function renderBellAndMenuHtml(displayName, isAdmin, email) {
    const esc = host.esc;
    const initials = displayName ? String(displayName).trim()[0].toUpperCase() : 'G';
    const unread = Number(state.notif.unreadCount || 0);
    const bellSvg = '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9"/><path d="M13.73 21a2 2 0 0 1-3.46 0"/></svg>';

    return '<div class="gvp-bell-wrap" id="gvp-bell-wrap">' +
      '<button type="button" class="gvp-bell-btn' + (unread > 0 ? ' has-unread' : '') + '" id="gvp-bell-btn" aria-label="Notifications" title="Study Notifications & Reminders">' +
      bellSvg +
      '<span class="gvp-bell-badge" id="gvp-bell-badge" style="display:' + (unread > 0 ? 'inline-flex' : 'none') + '">' + (unread > 99 ? '99+' : unread) + '</span>' +
      '</button>' +
      '<div class="gvp-bell-panel" id="gvp-bell-panel" style="display:' + (state.notif.open ? 'block' : 'none') + '"></div>' +
      '</div>' +
      '<div class="gvp-prof-wrap" id="gvp-prof-wrap">' +
      '<button type="button" class="prof-pill gvp-prof-btn" id="gvp-prof-btn" aria-expanded="' + (state.profOpen ? 'true' : 'false') + '" title="' + esc(email) + '">' +
      '<span class="prof-av">' + esc(initials) + '</span>' +
      '<span class="top-desk-only">' + esc(displayName) + (isAdmin ? ' · Admin' : '') + ' ▾</span>' +
      '</button>' +
      '<div class="gvp-prof-menu" id="gvp-prof-menu" style="display:' + (state.profOpen ? 'block' : 'none') + '">' +
      '<div class="gvp-prof-head"><b>' + esc(displayName) + '</b><div style="font-size:11.5px;color:var(--mu)">' + esc(email) + '</div></div>' +
      '<button type="button" class="gvp-menu-item" id="pm-home">Dashboard Home</button>' +
      '<button type="button" class="gvp-menu-item" id="pm-teacher">Personal AI Teacher</button>' +
      '<button type="button" class="gvp-menu-item" id="pm-tracker">My Process Tracker</button>' +
      '<button type="button" class="gvp-menu-item" id="pm-calendar">My Study Calendar</button>' +
      '<button type="button" class="gvp-menu-item" id="pm-dsa">Data Structures &amp; Algorithms</button>' +
      '<button type="button" class="gvp-menu-item" id="pm-roadmap">Semester IV Roadmap</button>' +
      '<button type="button" class="gvp-menu-item" id="pm-about">About GV Skill Portal</button>' +
      '<button type="button" class="gvp-menu-item" id="pm-theme">' + (host.getTheme() === 'dark' ? '☀ Switch to Light Theme' : '🌙 Switch to Dark Theme') + '</button>' +
      '<button type="button" class="gvp-menu-item danger" id="pm-logout">Logout</button>' +
      '</div></div>';
  }

  function wireHeaderControls() {
    if (!window.__gvpGlobalMenuWired) {
      window.__gvpGlobalMenuWired = true;
      document.addEventListener('click', (e) => {
        const bw = document.getElementById('gvp-bell-wrap');
        const pw = document.getElementById('gvp-prof-wrap');
        let changed = false;
        if (state.notif.open && bw && !bw.contains(e.target)) {
          state.notif.open = false;
          changed = true;
        }
        if (state.profOpen && pw && !pw.contains(e.target)) {
          state.profOpen = false;
          changed = true;
        }
        if (changed) updateBellDOM();
      });
    }

    const bellBtn = document.getElementById('gvp-bell-btn');
    if (bellBtn) {
      bellBtn.onclick = (e) => {
        e.stopPropagation();
        state.profOpen = false;
        state.notif.open = !state.notif.open;
        updateBellDOM();
        if (state.notif.open) loadNotifications(true);
      };
    }

    const profBtn = document.getElementById('gvp-prof-btn');
    if (profBtn) {
      profBtn.onclick = (e) => {
        e.stopPropagation();
        state.notif.open = false;
        state.profOpen = !state.profOpen;
        updateBellDOM();
      };
    }

    const bindPm = (id, fn) => { const el = document.getElementById(id); if (el) el.onclick = () => { state.profOpen = false; updateBellDOM(); fn(); }; };
    bindPm('pm-home', () => host.go('home'));
    bindPm('pm-teacher', () => host.go('teacher'));
    bindPm('pm-tracker', () => openTrackerTab('daily'));
    bindPm('pm-calendar', () => openCalendarMode('month'));
    bindPm('pm-dsa', () => host.go('dsa'));
    bindPm('pm-roadmap', () => openTrackerTab('roadmap'));
    bindPm('pm-about', () => host.go('about'));
    bindPm('pm-theme', () => host.toggleTheme());
    bindPm('pm-logout', () => host.doLogout());

    if (state.notif.open) {
      const panel = document.getElementById('gvp-bell-panel');
      if (panel) renderBellPanelBody(panel);
    }
  }

  // ===== Study Data Sync =====
  let inflightStudy = null;
  async function loadStudyOverview(opts) {
    if (!host.getUser() || (typeof location !== 'undefined' && location.protocol === 'file:')) return null;
    const o = opts || {};
    const dateParam = o.date || state.study.selectedDate || getIstToday();
    const monthParam = o.month || state.study.selectedMonth || dateParam.slice(0, 7);
    if (inflightStudy && !o.force) return inflightStudy;
    state.study.loading = true;
    inflightStudy = (async () => {
      try {
        const res = await apiJson('/api/study/overview?date=' + encodeURIComponent(dateParam) + '&month=' + encodeURIComponent(monthParam));
        if (res.ok && res.data) {
          state.study.loaded = true;
          state.study.overview = res.data;
          state.study.selectedDate = res.data.selectedDate || dateParam;
          state.study.selectedMonth = res.data.selectedMonth || monthParam;
        }
      } catch (_) { }
      state.study.loading = false;
      inflightStudy = null;
      return state.study.overview;
    })();
    return inflightStudy;
  }

  function applyOverviewAndRefresh(ov, alsoSyncNotif) {
    if (ov) {
      state.study.loaded = true;
      state.study.overview = ov;
      if (ov.selectedDate) state.study.selectedDate = ov.selectedDate;
      if (ov.selectedMonth) state.study.selectedMonth = ov.selectedMonth;
    }
    if (alsoSyncNotif !== false) loadNotifications(true);
    const v = host.getView();
    if (v === 'tracker') renderTrackerScreen();
    else if (v === 'calendar') renderCalendarScreen();
    else if (v === 'home') updateSummaryCardsDOM();
  }

  function openTrackerTab(tabName) {
    state.study.trackerTab = tabName || 'daily';
    host.go('tracker');
  }

  function openCalendarMode(mode) {
    state.study.calMode = mode || 'month';
    host.go('calendar');
  }

  // ===== Part 9: 6 Dashboard Summary Cards =====
  function renderSummaryCardsHtml() {
    const esc = host.esc;
    const ov = state.study.overview;
    if (!ov || !ov.summaryCards) {
      return '<section class="gvp-sum-wrap" id="gvp-summary-section">' +
        '<div class="gvp-sum-head"><b>Study Management Overview</b><div style="display:flex;gap:8px;flex-wrap:wrap">' +
        '<button type="button" class="btn o gvp-xs-btn" data-nav-study="tracker">Open Process Tracker</button>' +
        '<button type="button" class="btn o gvp-xs-btn" data-nav-study="calendar">Open Study Calendar</button>' +
        '</div></div>' +
        '<div class="gvp-sum-grid">' +
        '<div class="gvp-sum-card"><span class="gvp-sum-lbl">Loading study metrics...</span><strong class="gvp-sum-val">—</strong></div>' +
        '</div></section>';
    }
    const sc = ov.summaryCards;
    const pp = ov.placementPrep || {};
    const nextDl = sc.upcomingDeadlines.nextEvent;
    const cards = [
      { key: 'today', nav: 'tracker:daily', lbl: "Today's Target", val: sc.todayTarget.completed + ' / ' + sc.todayTarget.planned, sub: sc.todayTarget.pct + '% complete · ' + sc.todayTarget.count + ' target(s)' },
      { key: 'done', nav: 'tracker:daily', lbl: 'Completed Today', val: sc.completedToday.count + ' Tasks', sub: sc.completedToday.qty + ' units · ' + sc.completedToday.minutes + ' min logged' },
      { key: 'pend', nav: 'tracker:carry', lbl: 'Pending Tasks', val: sc.pendingTasks.count + ' Active', sub: sc.pendingTasks.uncarriedPastCount > 0 ? (sc.pendingTasks.uncarriedPastCount + ' past task(s) to carry forward') : 'All past tasks resolved ✓' },
      { key: 'week', nav: 'tracker:weekly', lbl: 'Weekly Progress', val: sc.weeklyProgress.pct + '%', sub: sc.weeklyProgress.completed + ' / ' + sc.weeklyProgress.planned + ' this week' },
      { key: 'dl', nav: 'calendar:deadlines', lbl: 'Upcoming Deadlines', val: sc.upcomingDeadlines.count + ' Due Soon', sub: nextDl ? (nextDl.subject + ' · ' + nextDl.date) : 'No deadlines in next 14 days' },
      { key: 'all', nav: 'tracker:roadmap', lbl: 'Overall Study Progress', val: sc.overallProgress.studyPct + '% Personal', sub: 'College Roadmap: ' + sc.overallProgress.collegeCompleted + '/' + sc.overallProgress.collegeTotal + ' (' + sc.overallProgress.collegePct + '%)' }
    ];
    return '<section class="gvp-sum-wrap" id="gvp-summary-section">' +
      '<div class="gvp-sum-head">' +
      '<div><b>Study &amp; Progress Summary</b><div style="font-size:12px;color:var(--mu)">Click any card to open its detailed tracker or calendar view.</div></div>' +
      '<div style="display:flex;gap:8px;flex-wrap:wrap">' +
      '<button type="button" class="btn" data-nav-study="tracker:daily" style="padding:7px 14px;font-size:13px">My Process Tracker</button>' +
      '<button type="button" class="btn o" data-nav-study="calendar:month" style="padding:7px 14px;font-size:13px">My Study Calendar</button>' +
      '<button type="button" class="btn o" data-nav-study="tracker:roadmap" style="padding:7px 14px;font-size:13px">Sem IV Roadmap</button>' +
      '</div></div>' +
      '<div class="gvp-sum-grid">' +
      cards.map(c =>
        '<button type="button" class="gvp-sum-card" data-nav-study="' + c.nav + '">' +
        '<span class="gvp-sum-lbl">' + esc(c.lbl) + '</span>' +
        '<strong class="gvp-sum-val">' + esc(c.val) + '</strong>' +
        '<span class="gvp-sum-sub">' + esc(c.sub) + '</span>' +
        '</button>'
      ).join('') +
      '</div>' +
      '<div class="gvp-sep-strip">' +
      '<span><b>Placement Prep (Separate):</b> C Sets: ' + ((pp.cProgramming && pp.cProgramming.portalSetsCompleted) || 0) + ' · Apt Levels: ' + ((pp.aptitude && pp.aptitude.portalLevelsCompleted) || 0) + ' · DSA Levels: ' + ((pp.dsa && pp.dsa.levelsCompleted) || 0) + '</span>' +
      '<span><b>College Sem IV Progress:</b> ' + sc.overallProgress.collegeCompleted + ' / ' + sc.overallProgress.collegeTotal + ' targets (' + sc.overallProgress.collegePct + '%)</span>' +
      '</div></section>';
  }

  function wireSummaryCardsDOM() {
    document.querySelectorAll('[data-nav-study]').forEach(el => {
      el.onclick = () => {
        const parts = String(el.dataset.navStudy || '').split(':');
        if (parts[0] === 'calendar') openCalendarMode(parts[1] || 'month');
        else openTrackerTab(parts[1] || 'daily');
      };
    });
  }

  function updateSummaryCardsDOM() {
    const sec = document.getElementById('gvp-summary-section');
    if (sec) {
      sec.outerHTML = renderSummaryCardsHtml();
      wireSummaryCardsDOM();
    }
  }

  // ===== Create / Edit / Carry-Forward Modals =====
  function openTargetModal(existingTarget, presetDate) {
    const esc = host.esc;
    const ov = state.study.overview || {};
    const subjects = [...new Set([...(ov.predefinedSubjects || []), ...((ov.customSubjects || []).map(s => s.name))])];
    const t = existingTarget || {};
    const today = state.study.selectedDate || getIstToday();
    const defStart = t.startDate || presetDate || today;
    const defEnd = t.endDate || presetDate || defStart;
    const defTarget = t.targetDate || defEnd;

    const m = document.createElement('div');
    m.className = 'mod';
    m.innerHTML =
      '<div class="mbox gvp-modal-wide">' +
      '<h3 style="margin:0 0 10px;color:var(--tx);font-size:17px">' + (t.id ? 'Edit Study Target' : 'Create Study / Date-Range Target') + '</h3>' +
      '<div class="gvp-form-grid">' +
      '<div><label>Target Name</label><input id="tm-title" type="text" placeholder="e.g. Complete C Programming Level 2" value="' + esc(t.title || '') + '"></div>' +
      '<div><label>Subject</label><select id="tm-subj">' + subjects.map(s => '<option value="' + esc(s) + '"' + (t.subject === s ? ' selected' : '') + '>' + esc(s) + '</option>').join('') + '</select></div>' +
      '<div><label>Level / Topic</label><input id="tm-topic" type="text" placeholder="e.g. Level 2 · Pointers" value="' + esc(t.levelTopic || '') + '"></div>' +
      '<div><label>Track</label><select id="tm-track">' +
      '<option value="placement"' + (t.trackType === 'placement' ? ' selected' : '') + '>Personal Placement Preparation</option>' +
      '<option value="personal"' + (!t.trackType || t.trackType === 'personal' ? ' selected' : '') + '>Personal Study Target</option>' +
      '<option value="college_cs"' + (t.trackType === 'college_cs' ? ' selected' : '') + '>College CS Cluster</option>' +
      '<option value="college_common"' + (t.trackType === 'college_common' ? ' selected' : '') + '>College Common Target</option>' +
      '</select></div>' +
      '<div><label>Start Date</label><input id="tm-start" type="date" value="' + esc(defStart) + '"></div>' +
      '<div><label>End Date</label><input id="tm-end" type="date" value="' + esc(defEnd) + '"></div>' +
      '<div><label>Target Completion Date</label><input id="tm-date" type="date" value="' + esc(defTarget) + '"></div>' +
      '<div><label>Priority</label><select id="tm-prio"><option value="high"' + (t.priority === 'high' ? ' selected' : '') + '>High</option><option value="medium"' + (!t.priority || t.priority === 'medium' ? ' selected' : '') + '>Medium</option><option value="low"' + (t.priority === 'low' ? ' selected' : '') + '>Low</option></select></div>' +
      '<div><label>Total / New Workload</label><input id="tm-qty" type="number" min="0" step="1" value="' + esc(t.newPlannedQty != null ? t.newPlannedQty : (t.plannedQty || 10)) + '"></div>' +
      '<div><label>Completed Work</label><input id="tm-done" type="number" min="0" step="1" value="' + esc(t.completedQty || 0) + '"></div>' +
      '<div><label>Unit Type</label><select id="tm-unit">' +
      ['programs', 'questions', 'topics', 'levels', 'problems', 'sessions', 'tasks'].map(u => '<option value="' + u + '"' + (t.unitType === u ? ' selected' : '') + '>' + u + '</option>').join('') +
      '</select></div>' +
      '<div><label>Time Spent (minutes)</label><input id="tm-min" type="number" min="0" step="5" value="' + esc(t.timeSpentMin || 0) + '"></div>' +
      '</div>' +
      '<div style="margin-top:8px"><label>Notes / Remarks</label><textarea id="tm-rem" rows="2" placeholder="Remarks, schedule notes, or weak topics..." style="width:100%;padding:8px;border:1px solid var(--bd);border-radius:7px;background:var(--c2)">' + esc(t.remarks || '') + '</textarea></div>' +
      '<div class="gvp-calc-preview" id="tm-preview"></div>' +
      '<div class="err" id="tm-err" style="margin-top:6px"></div>' +
      '<div class="mb" style="margin-top:12px"><button type="button" class="btn o" id="tm-cancel">Cancel</button><button type="button" class="btn" id="tm-save">Save Target</button></div>' +
      '</div>';
    document.body.appendChild(m);

    const updatePreview = () => {
      const s = m.querySelector('#tm-start').value || defStart;
      const e = m.querySelector('#tm-end').value || s;
      const newQ = Math.max(0, Number(m.querySelector('#tm-qty').value || 0));
      const carryQ = Number(t.carryForwardQty || 0);
      const totalQ = newQ + carryQ;
      const doneQ = Math.max(0, Math.min(totalQ, Number(m.querySelector('#tm-done').value || 0)));
      const remQ = Math.max(0, totalQ - doneQ);
      const availDays = daysInclusive(s, e);
      const todayKey = getIstToday();
      const remAnchor = todayKey > s ? todayKey : s;
      const remDays = e >= remAnchor ? daysInclusive(remAnchor, e) : 1;
      const dailyReq = remQ > 0 ? (remQ / remDays).toFixed(2) : '0';
      const wkTarget = remQ > 0 ? Math.min(remQ, Number(dailyReq) * Math.min(7, remDays)).toFixed(1) : '0';
      m.querySelector('#tm-preview').innerHTML =
        '<b>Date-Range Pacing Preview:</b> Available Days: <b>' + availDays + '</b> · Total Workload: <b>' + totalQ + '</b>' +
        (carryQ > 0 ? ' (incl. ' + carryQ + ' carried)' : '') +
        ' · Remaining: <b>' + remQ + '</b> · Required Daily Target: <b>' + dailyReq + '/day</b> · Weekly Target: <b>' + wkTarget + '</b>';
    };
    ['tm-start', 'tm-end', 'tm-qty', 'tm-done'].forEach(id => {
      m.querySelector('#' + id).addEventListener('input', updatePreview);
    });
    updatePreview();

    m.querySelector('#tm-cancel').onclick = () => m.remove();
    m.querySelector('#tm-save').onclick = async () => {
      const title = m.querySelector('#tm-title').value.trim();
      if (!title) { m.querySelector('#tm-err').textContent = 'Target Name is required.'; return; }
      const payload = {
        id: t.id,
        title,
        subject: m.querySelector('#tm-subj').value,
        levelTopic: m.querySelector('#tm-topic').value.trim(),
        trackType: m.querySelector('#tm-track').value,
        startDate: m.querySelector('#tm-start').value,
        endDate: m.querySelector('#tm-end').value,
        targetDate: m.querySelector('#tm-date').value,
        priority: m.querySelector('#tm-prio').value,
        newPlannedQty: Number(m.querySelector('#tm-qty').value || 0),
        completedQty: Number(m.querySelector('#tm-done').value || 0),
        unitType: m.querySelector('#tm-unit').value,
        timeSpentMin: Number(m.querySelector('#tm-min').value || 0),
        remarks: m.querySelector('#tm-rem').value.trim(),
        viewDate: state.study.selectedDate,
        viewMonth: state.study.selectedMonth
      };
      m.querySelector('#tm-save').disabled = true;
      const endpoint = t.id ? '/api/study/targets/update' : '/api/study/targets';
      const r = await apiJson(endpoint, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) });
      if (!r.ok) {
        m.querySelector('#tm-save').disabled = false;
        m.querySelector('#tm-err').textContent = (r.data && r.data.err) || 'Failed to save target.';
        return;
      }
      m.remove();
      state.study.banner = t.id ? 'Target updated & synced ✓' : 'Target created & synced ✓';
      applyOverviewAndRefresh(r.data.overview, true);
    };
  }

  function openCarryForwardModal(t) {
    const esc = host.esc;
    const today = getIstToday();
    const pending = Math.max(0, Number(t.plannedQty || 0) - Number(t.completedQty || 0));
    const defaultTo = t.targetDate >= today ? addDaysYmd(t.targetDate, 1) : today;
    const m = document.createElement('div');
    m.className = 'mod';
    m.innerHTML =
      '<div class="mbox">' +
      '<h3 style="margin:0 0 8px;color:var(--tx);font-size:16px">Carry Forward Unfinished Work</h3>' +
      '<p style="font-size:13px;color:var(--mu);margin:0 0 10px"><b>' + esc(t.title) + '</b> (' + esc(t.subject) + ')<br>Previous Pending Work: <b>' + pending + ' ' + esc(t.unitType) + '</b> (Original Date: ' + esc(t.originalDate || t.targetDate) + ')</p>' +
      '<label>Carry Forward To Date</label><input id="cf-to" type="date" value="' + esc(defaultTo) + '">' +
      '<label style="margin-top:8px;display:block">Additional New Target for That Day (optional)</label><input id="cf-new" type="number" min="0" step="1" value="0">' +
      '<div class="gvp-calc-preview" id="cf-prev" style="margin-top:8px"></div>' +
      '<div class="err" id="cf-err"></div>' +
      '<div class="mb" style="margin-top:12px"><button type="button" class="btn o" id="cf-cancel">Cancel</button><button type="button" class="btn" id="cf-go">Carry Forward Task</button></div>' +
      '</div>';
    document.body.appendChild(m);
    const upd = () => {
      const nw = Math.max(0, Number(m.querySelector('#cf-new').value || 0));
      m.querySelector('#cf-prev').innerHTML = 'Previous Pending: <b>' + pending + '</b> + New Target: <b>' + nw + '</b> = <b>Total Target: ' + (pending + nw) + ' ' + esc(t.unitType) + '</b>';
    };
    m.querySelector('#cf-new').addEventListener('input', upd);
    upd();
    m.querySelector('#cf-cancel').onclick = () => m.remove();
    m.querySelector('#cf-go').onclick = async () => {
      const toDate = m.querySelector('#cf-to').value;
      const newPlannedQty = Math.max(0, Number(m.querySelector('#cf-new').value || 0));
      m.querySelector('#cf-go').disabled = true;
      const r = await apiJson('/api/study/targets/carry-forward', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: t.id, toDate, newPlannedQty, mergeSameSubject: true, viewDate: toDate })
      });
      if (!r.ok) {
        m.querySelector('#cf-go').disabled = false;
        m.querySelector('#cf-err').textContent = (r.data && r.data.err) || 'Carry forward failed.';
        return;
      }
      m.remove();
      state.study.selectedDate = toDate;
      state.study.banner = 'Carried forward ' + pending + ' ' + t.unitType + ' to ' + toDate + ' ✓';
      applyOverviewAndRefresh(r.data.overview, true);
    };
  }

  // ===== Dedicated View: My Process Tracker =====
  function renderTargetRowHtml(t) {
    const esc = host.esc;
    const isCf = t.status === 'carried_forward';
    const isDone = t.status === 'completed' || t.pendingQty <= 0;
    const indMap = { green: 'Completed', lavender: 'Upcoming', orange: 'Due Soon', red: 'Overdue', grey: isCf ? 'Carried Forward' : 'Not Started' };
    return '<div class="gvp-trg-row ind-' + esc(t.indicator) + '">' +
      '<div style="flex:1;min-width:220px">' +
      '<div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap">' +
      '<span class="gvp-ind-dot ind-' + esc(t.indicator) + '"></span>' +
      '<b>' + esc(t.title) + '</b>' +
      '<span class="gvp-pill-subj">' + esc(t.subject) + '</span>' +
      '<span class="tag ' + (isDone ? 'Completed' : 'Unlocked') + '">' + esc(indMap[t.indicator] || t.status) + '</span>' +
      '</div>' +
      '<div style="font-size:12.5px;color:var(--mu);margin-top:4px">' +
      (Number(t.carryForwardQty || 0) > 0
        ? ('Previous Pending: <b>' + t.carryForwardQty + '</b> + New Target: <b>' + t.newPlannedQty + '</b> = Total Target: <b>' + t.plannedQty + ' ' + esc(t.unitType) + '</b>')
        : ('Planned: <b>' + t.plannedQty + ' ' + esc(t.unitType) + '</b>')) +
      ' · Completed: <b>' + t.completedQty + '</b> · Remaining: <b>' + t.pendingQty + '</b> (' + t.completionPct + '%) · Time: ' + t.timeSpentMin + 'm' +
      '</div>' +
      '<div style="font-size:11.5px;color:var(--mu);margin-top:2px">' +
      'Scheduled: ' + esc(t.targetDate) +
      (t.originalDate && t.originalDate !== t.targetDate ? (' · Original Planned Date: ' + esc(t.originalDate)) : '') +
      (t.completedDate ? (' · Actual Completed Date: ' + esc(t.completedDate)) : '') +
      (t.endDate && t.endDate !== t.startDate ? (' · Daily Needed: ' + t.requiredDailyTarget + '/day') : '') +
      (t.behindSchedule ? ' · <b style="color:#f59e0b">Behind Pace (suggest adjusting daily rate)</b>' : '') +
      '</div>' +
      (t.remarks ? '<div style="font-size:12px;color:var(--tx);margin-top:3px">Note: ' + esc(t.remarks) + '</div>' : '') +
      '<div class="gvp-prog-bar"><div class="gvp-prog-fill" style="width:' + Math.min(100, t.completionPct) + '%"></div></div>' +
      '</div>' +
      '<div class="gvp-trg-acts">' +
      (!isCf && !isDone ? '<button type="button" class="btn gvp-xs-btn" data-trg-done="' + esc(t.id) + '">✓ Complete</button>' : '') +
      (!isCf ? '<button type="button" class="btn o gvp-xs-btn" data-trg-inc="' + esc(t.id) + '">+1 Done</button>' : '') +
      (!isCf && t.pendingQty > 0 ? '<button type="button" class="btn o gvp-xs-btn" data-trg-cf="' + esc(t.id) + '">Carry Forward →</button>' : '') +
      '<button type="button" class="btn o gvp-xs-btn" data-trg-edit="' + esc(t.id) + '">Edit</button>' +
      '<button type="button" class="btn r gvp-xs-btn" data-trg-del="' + esc(t.id) + '">Delete</button>' +
      '</div></div>';
  }

  function renderTrackerScreen() {
    const app = document.getElementById('app');
    if (!app) return;
    const esc = host.esc;
    if (!state.study.loaded && !state.study.loading) {
      app.innerHTML = host.topbar('<span>MY PROCESS TRACKER</span>') + '<div class="wrap"><div class="card"><div class="gvp-loader"></div><p style="text-align:center">Loading your Study Process Tracker &amp; Semester IV Roadmap...</p></div></div>' + host.foot;
      host.wireTop();
      loadStudyOverview({ force: true }).then(() => { if (host.getView() === 'tracker') renderTrackerScreen(); });
      return;
    }

    const ov = state.study.overview || {};
    const tab = state.study.trackerTab || 'daily';
    const d = ov.daily || { date: state.study.selectedDate, planned: 0, completed: 0, pending: 0, carryForward: 0, timeSpentMin: 0, completionPct: 0, items: [], uncarriedPastPending: [] };
    const pva = (ov.plannedVsActual && ov.plannedVsActual.dailyBySubject) || [];
    const pvaAll = (ov.plannedVsActual && ov.plannedVsActual.overallBySubject) || [];
    const wk = ov.weekly || { days: [], bySubject: [], missedTargets: [], recoveryPlan: [] };
    const mo = ov.monthly || { month: state.study.selectedMonth, delayedTasks: [] };
    const pp = ov.placementPrep || {};

    const tabs = [
      ['daily', 'Daily Tracker'],
      ['carry', 'Carry-Forward & Planned vs Actual'],
      ['weekly', 'Weekly (7-Day)'],
      ['monthly', 'Monthly'],
      ['yearly', 'Yearly & Month-Wise'],
      ['subjects', 'Subjects'],
      ['placement', 'Placement Prep'],
      ['roadmap', 'Sem IV Roadmap']
    ];

    let bodyHtml = '';

    if (tab === 'daily') {
      const pvaTable = pva.length
        ? '<table class="gvp-tbl"><thead><tr><th>Subject</th><th>Planned</th><th>Completed</th><th>Pending</th><th>%</th></tr></thead><tbody>' +
        pva.map(r => '<tr><td><b>' + esc(r.subject) + '</b></td><td>' + r.planned + ' ' + esc(r.unitType) + '</td><td>' + r.completed + '</td><td>' + r.pending + '</td><td><b>' + r.pct + '%</b></td></tr>').join('') +
        '</tbody></table>'
        : '<p style="color:var(--mu);font-size:13px">Add a target for ' + esc(d.date) + ' to see subject Planned vs Actual metrics.</p>';

      const carryBanner = (d.uncarriedPastPending || []).length
        ? '<div class="mob-banner" style="margin-bottom:12px"><b>Carry-Forward Alert:</b> You have ' + d.uncarriedPastPending.length + ' unfinished past target(s). Click <b>Carry Forward →</b> below to move unfinished work into today without losing original dates.<div style="margin-top:8px;display:flex;gap:8px;flex-wrap:wrap">' +
        d.uncarriedPastPending.slice(0, 4).map(u => '<button type="button" class="btn o gvp-xs-btn" data-trg-cf="' + esc(u.id) + '">Carry Forward: ' + esc(u.title) + ' (' + u.pendingQty + ' left)</button>').join('') +
        '</div></div>'
        : '';

      bodyHtml =
        carryBanner +
        '<div class="card"><div class="gvp-bar-between">' +
        '<div><h2 style="margin:0">Daily Tracker</h2><div style="font-size:13px;color:var(--mu)">Date: <b>' + esc(d.date) + '</b></div></div>' +
        '<div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center">' +
        '<input id="trk-date-pick" type="date" value="' + esc(d.date) + '" style="padding:7px 10px;border:1px solid var(--bd);border-radius:7px;background:var(--c2)">' +
        '<button type="button" class="btn" id="trk-add-btn">+ Add Daily Target</button>' +
        '</div></div>' +
        '<div class="gvp-kpi-row">' +
        '<div class="gvp-kpi"><span>Planned Tasks</span><b>' + d.planned + '</b></div>' +
        '<div class="gvp-kpi"><span>Completed Tasks</span><b>' + d.completed + '</b></div>' +
        '<div class="gvp-kpi"><span>Pending Tasks</span><b>' + d.pending + '</b></div>' +
        '<div class="gvp-kpi"><span>Carried Forward In</span><b>' + d.carryForward + '</b></div>' +
        '<div class="gvp-kpi"><span>Time Spent</span><b>' + d.timeSpentMin + ' min</b></div>' +
        '<div class="gvp-kpi"><span>Daily Completion</span><b>' + d.completionPct + '%</b></div>' +
        '</div></div>' +
        '<div class="card" style="margin-top:14px"><h3>Targets for ' + esc(d.date) + '</h3>' +
        ((d.items || []).length ? d.items.map(renderTargetRowHtml).join('') : '<p style="color:var(--mu);font-size:13px">No targets scheduled for ' + esc(d.date) + ' yet. Click <b>+ Add Daily Target</b> to start.</p>') +
        '</div>' +
        '<div class="card" style="margin-top:14px"><h3>Planned vs Actual (' + esc(d.date) + ')</h3>' + pvaTable + '</div>';
    } else if (tab === 'carry') {
      const pendingTargets = (ov.targets || []).filter(t => t.status !== 'carried_forward' && t.pendingQty > 0);
      const cfHistory = (ov.targets || []).filter(t => t.status === 'carried_forward' || Number(t.carryForwardQty || 0) > 0);
      bodyHtml =
        '<div class="card"><h2>Smart Carry-Forward Queue</h2>' +
        '<p style="color:var(--mu);font-size:13px;margin:4px 0 10px">Unfinished tasks never disappear or get marked done automatically. Carry them forward cleanly into today or another date while preserving original planned dates.</p>' +
        (pendingTargets.length ? pendingTargets.map(renderTargetRowHtml).join('') : '<p style="color:var(--mu);font-size:13px">No pending targets awaiting carry forward ✓</p>') +
        '</div>' +
        '<div class="card" style="margin-top:14px"><h2>Overall Planned vs Actual (All Active Subjects)</h2>' +
        (pvaAll.length
          ? '<table class="gvp-tbl"><thead><tr><th>Subject</th><th>Planned</th><th>Completed</th><th>Pending</th><th>Carried In</th><th>Completion %</th></tr></thead><tbody>' +
          pvaAll.map(r => '<tr><td><b>' + esc(r.subject) + '</b></td><td>' + r.planned + ' ' + esc(r.unitType) + '</td><td>' + r.completed + '</td><td>' + r.pending + '</td><td>' + r.carryForward + '</td><td><b>' + r.pct + '%</b></td></tr>').join('') +
          '</tbody></table>'
          : '<p style="color:var(--mu);font-size:13px">No personal targets recorded yet.</p>') +
        '</div>' +
        (cfHistory.length ? '<div class="card" style="margin-top:14px"><h3>Carry-Forward Audit Trail</h3>' + cfHistory.slice(0, 12).map(renderTargetRowHtml).join('') + '</div>' : '');
    } else if (tab === 'weekly') {
      bodyHtml =
        '<div class="card"><h2>Weekly Tracker (' + esc(wk.weekStart) + ' to ' + esc(wk.weekEnd) + ')</h2>' +
        '<div class="gvp-kpi-row">' +
        '<div class="gvp-kpi"><span>Weekly Planned</span><b>' + wk.planned + '</b></div>' +
        '<div class="gvp-kpi"><span>Completed</span><b>' + wk.completed + '</b></div>' +
        '<div class="gvp-kpi"><span>Pending</span><b>' + wk.pending + '</b></div>' +
        '<div class="gvp-kpi"><span>Carry-Forward</span><b>' + wk.carryForward + '</b></div>' +
        '<div class="gvp-kpi"><span>Weekly Completion</span><b>' + wk.completionPct + '%</b></div>' +
        '</div>' +
        '<h3 style="margin-top:14px">7-Day Weekly Overview</h3>' +
        '<div class="gvp-week-grid">' +
        (wk.days || []).map(day =>
          '<button type="button" class="gvp-week-day" data-jump-date="' + esc(day.date) + '">' +
          '<div style="font-size:11.5px;color:var(--mu)">' + esc(day.date) + '</div>' +
          '<b style="font-size:15px">' + day.pct + '%</b>' +
          '<div style="font-size:12px;color:var(--mu)">' + day.completed + ' / ' + day.planned + ' done</div>' +
          '<div class="gvp-prog-bar"><div class="gvp-prog-fill" style="width:' + day.pct + '%"></div></div>' +
          '</button>'
        ).join('') +
        '</div></div>' +
        '<div class="card" style="margin-top:14px"><h3>Weekly Subject Progress (Planned vs Actual)</h3>' +
        ((wk.bySubject || []).length
          ? '<table class="gvp-tbl"><thead><tr><th>Subject</th><th>Planned</th><th>Completed</th><th>Pending</th><th>%</th></tr></thead><tbody>' +
          wk.bySubject.map(r => '<tr><td><b>' + esc(r.subject) + '</b></td><td>' + r.planned + '</td><td>' + r.completed + '</td><td>' + r.pending + '</td><td><b>' + r.pct + '%</b></td></tr>').join('') +
          '</tbody></table>'
          : '<p style="color:var(--mu);font-size:13px">No targets scheduled for this week yet.</p>') +
        '</div>' +
        '<div class="card" style="margin-top:14px"><h3>Missed Targets &amp; Recovery Plan</h3>' +
        ((wk.recoveryPlan || []).length
          ? wk.recoveryPlan.map(rp =>
            '<div class="gvp-trg-row ind-red"><div><b>' + esc(rp.title) + '</b> (' + esc(rp.subject) + ') · Pending: <b>' + rp.pendingQty + ' ' + esc(rp.unitType) + '</b><div style="font-size:12.5px;color:var(--mu);margin-top:3px">' + esc(rp.suggestion) + '</div></div>' +
            '<button type="button" class="btn o gvp-xs-btn" data-trg-cf="' + esc(rp.id) + '">Carry Forward →</button></div>'
          ).join('')
          : '<p style="color:var(--mu);font-size:13px">Zero missed targets this week ✓</p>') +
        '</div>';
    } else if (tab === 'monthly') {
      bodyHtml =
        '<div class="card"><div class="gvp-bar-between">' +
        '<div><h2 style="margin:0">Monthly Tracker (' + esc(mo.month) + ')</h2><div style="font-size:13px;color:var(--mu)">Select any month to inspect planned vs actual and college vs placement progress.</div></div>' +
        '<input id="trk-month-pick" type="month" value="' + esc(mo.month) + '" style="padding:7px 10px;border:1px solid var(--bd);border-radius:7px;background:var(--c2)">' +
        '</div>' +
        '<div class="gvp-kpi-row">' +
        '<div class="gvp-kpi"><span>Planned Work</span><b>' + mo.planned + '</b></div>' +
        '<div class="gvp-kpi"><span>Actual Completed</span><b>' + mo.completed + '</b></div>' +
        '<div class="gvp-kpi"><span>College Completed / Pending</span><b>' + mo.collegeCompleted + ' / ' + mo.collegePending + '</b></div>' +
        '<div class="gvp-kpi"><span>Placement Progress</span><b>' + mo.placementCompleted + ' / ' + mo.placementPlanned + '</b></div>' +
        '<div class="gvp-kpi"><span>Delayed Tasks</span><b>' + mo.delayedCount + '</b></div>' +
        '<div class="gvp-kpi"><span>Overall Completion</span><b>' + mo.completionPct + '%</b></div>' +
        '</div></div>' +
        '<div class="card" style="margin-top:14px"><h3>Delayed Tasks in ' + esc(mo.month) + '</h3>' +
        ((mo.delayedTasks || []).length ? mo.delayedTasks.map(renderTargetRowHtml).join('') : '<p style="color:var(--mu);font-size:13px">No delayed tasks in ' + esc(mo.month) + ' ✓</p>') +
        '</div>';
    } else if (tab === 'yearly') {
      const yr = ov.yearly || { year: String(mo.month || '').slice(0, 4) || getIstToday().slice(0, 4), planned: 0, completed: 0, pending: 0, collegeCompleted: 0, collegeTotal: 0, completionPct: 0, months: [] };
      bodyHtml =
        '<div class="card"><h2>Yearly Target &amp; Month-Wise Target Calendar (' + esc(yr.year) + ')</h2>' +
        '<p style="color:var(--mu);font-size:13px;margin:4px 0 10px">Overview of annual study targets and all 12 months. Click any month to inspect its Monthly Tracker.</p>' +
        '<div class="gvp-kpi-row">' +
        '<div class="gvp-kpi"><span>Yearly Planned</span><b>' + yr.planned + '</b></div>' +
        '<div class="gvp-kpi"><span>Yearly Completed</span><b>' + yr.completed + '</b></div>' +
        '<div class="gvp-kpi"><span>Yearly Pending</span><b>' + yr.pending + '</b></div>' +
        '<div class="gvp-kpi"><span>College Targets</span><b>' + yr.collegeCompleted + ' / ' + yr.collegeTotal + '</b></div>' +
        '<div class="gvp-kpi"><span>Yearly Completion</span><b>' + yr.completionPct + '%</b></div>' +
        '</div>' +
        '<div class="gvp-week-grid" style="margin-top:14px;grid-template-columns:repeat(auto-fit,minmax(160px,1fr))">' +
        (yr.months || []).map(m =>
          '<button type="button" class="gvp-week-day" data-jump-month="' + esc(m.month) + '">' +
          '<div style="font-size:12px;color:var(--lav-tx);font-weight:700">' + esc(m.month) + '</div>' +
          '<b style="font-size:16px">' + m.pct + '%</b>' +
          '<div style="font-size:12px;color:var(--mu)">Personal: ' + m.completed + ' / ' + m.planned + '</div>' +
          '<div style="font-size:11.5px;color:var(--mu)">College: ' + m.collegeCompleted + ' / ' + m.collegeTotal + '</div>' +
          '<div class="gvp-prog-bar"><div class="gvp-prog-fill" style="width:' + m.pct + '%"></div></div>' +
          '</button>'
        ).join('') +
        '</div></div>';
    } else if (tab === 'subjects') {
      const subs = ov.subjects || [];
      bodyHtml =
        '<div class="card"><div class="gvp-bar-between"><div><h2 style="margin:0">Subject-wise Tracker</h2><div style="font-size:13px;color:var(--mu)">Official College Completion and Personal Preparation Progress are tracked separately.</div></div>' +
        '<div style="display:flex;gap:8px;flex-wrap:wrap"><input id="trk-new-subj" type="text" placeholder="Add new subject..." style="padding:7px 10px;border:1px solid var(--bd);border-radius:7px;background:var(--c2)"><button type="button" class="btn o" id="trk-add-subj">+ Add Subject</button></div></div>' +
        '<table class="gvp-tbl" style="margin-top:12px"><thead><tr><th>Subject</th><th>Official College Targets</th><th>Personal Prep (Done / Plan)</th><th>Personal Pending</th><th>Quick Target</th></tr></thead><tbody>' +
        subs.map(s =>
          '<tr><td><b>' + esc(s.subject) + '</b></td>' +
          '<td>' + (s.collegeTotal ? (s.collegeCompleted + ' / ' + s.collegeTotal + ' (' + s.collegePct + '%)') : '—') + '</td>' +
          '<td>' + (s.personalPlanned ? (s.personalCompleted + ' / ' + s.personalPlanned + ' (' + s.personalPct + '%)') : '0') + '</td>' +
          '<td>' + s.personalPending + '</td>' +
          '<td><button type="button" class="btn o gvp-xs-btn" data-subj-add="' + esc(s.subject) + '">+ Plan</button></td></tr>'
        ).join('') +
        '</tbody></table></div>';
    } else if (tab === 'placement') {
      const lc = pp.leetcode || { easy: 0, medium: 0, hard: 0, total: 0 };
      bodyHtml =
        '<div class="card"><h2>Placement Preparation Tracker (Independent from College Targets)</h2>' +
        '<p style="color:var(--mu);font-size:13px;margin:4px 0 12px">Tracks core placement priorities — C Programming, Aptitude, Data Structures &amp; Algorithms (DSA), revision sessions, and practice assessments — strictly separate from college milestones.</p>' +
        '<div class="gvp-sum-grid">' +
        '<div class="gvp-sum-card" style="cursor:default"><span class="gvp-sum-lbl">C Programming</span><strong class="gvp-sum-val">' + ((pp.cProgramming && pp.cProgramming.completed) || 0) + ' / ' + ((pp.cProgramming && pp.cProgramming.planned) || 0) + ' Tasks</strong><span class="gvp-sum-sub">Portal Assessments: ' + ((pp.cProgramming && pp.cProgramming.portalSetsCompleted) || 0) + ' sets completed · Pending: ' + ((pp.cProgramming && pp.cProgramming.pending) || 0) + '</span></div>' +
        '<div class="gvp-sum-card" style="cursor:default"><span class="gvp-sum-lbl">Aptitude</span><strong class="gvp-sum-val">' + ((pp.aptitude && pp.aptitude.completed) || 0) + ' / ' + ((pp.aptitude && pp.aptitude.planned) || 0) + ' Tasks</strong><span class="gvp-sum-sub">Portal Levels Done: ' + ((pp.aptitude && pp.aptitude.portalLevelsCompleted) || 0) + ' · Videos Watched: ' + ((pp.aptitude && pp.aptitude.videosWatched) || 0) + '</span></div>' +
        '<div class="gvp-sum-card" style="cursor:default"><span class="gvp-sum-lbl">DSA Practice</span><strong class="gvp-sum-val">' + ((pp.dsa && pp.dsa.levelsCompleted) || 0) + ' / 8 Levels</strong><span class="gvp-sum-sub">Personal DSA Targets: ' + ((pp.dsa && pp.dsa.completed) || 0) + ' / ' + ((pp.dsa && pp.dsa.planned) || 0) + '</span></div>' +
        '<div class="gvp-sum-card" style="cursor:default"><span class="gvp-sum-lbl">Revision Sessions</span><strong class="gvp-sum-val">' + ((pp.revisionSessions && pp.revisionSessions.completed) || 0) + ' / ' + ((pp.revisionSessions && pp.revisionSessions.planned) || 0) + '</strong><span class="gvp-sum-sub">Pending: ' + ((pp.revisionSessions && pp.revisionSessions.pending) || 0) + '</span></div>' +
        '<div class="gvp-sum-card" style="cursor:default"><span class="gvp-sum-lbl">Practice Assessments</span><strong class="gvp-sum-val">' + ((pp.practiceAssessments && pp.practiceAssessments.completed) || 0) + ' / ' + ((pp.practiceAssessments && pp.practiceAssessments.planned) || 0) + '</strong><span class="gvp-sum-sub">Total Placement Pending: ' + (pp.totalPlacementPending || 0) + '</span></div>' +
        '<div class="gvp-sum-card" style="cursor:default"><span class="gvp-sum-lbl">Linux Course Prep</span><strong class="gvp-sum-val">' + (pp.linuxVideosWatched || 0) + ' / 5 Videos</strong><span class="gvp-sum-sub">Command Line &amp; Administration</span></div>' +
        '</div>' +
        '<div style="margin-top:16px;display:flex;gap:8px;flex-wrap:wrap">' +
        '<button type="button" class="btn" id="pl-add-c">+ Add C Prep Target</button>' +
        '<button type="button" class="btn o" id="pl-add-apt">+ Add Aptitude Target</button>' +
        '<button type="button" class="btn o" id="pl-add-dsa">+ Add DSA Target</button>' +
        '</div></div>' +
        '<div class="card" style="margin-top:14px"><h3>IT-Conditional LeetCode 150 Distribution Tracker (Unique Problems — Cumulative Cap 150)</h3>' +
        '<p style="color:var(--mu);font-size:12.5px;margin:2px 0 10px">Easy (target 80) + Medium (target 50) + Hard (target 20) = 150 total. Cumulative milestones (37, 75, 113, 150) are never summed together.</p>' +
        '<div class="pln-row">' +
        '<div><label style="font-size:12px">Easy (max 80)</label><input id="lc-easy" type="number" min="0" max="80" value="' + lc.easy + '"></div>' +
        '<div><label style="font-size:12px">Medium (max 50)</label><input id="lc-med" type="number" min="0" max="50" value="' + lc.medium + '"></div>' +
        '<div><label style="font-size:12px">Hard (max 20)</label><input id="lc-hard" type="number" min="0" max="20" value="' + lc.hard + '"></div>' +
        '<button type="button" class="btn" id="lc-save">Save LeetCode Count (' + lc.total + ' / 150)</button>' +
        '</div></div>';
    } else if (tab === 'roadmap') {
      const rm = ov.roadmap || [];
      const sec = state.study.roadmapSec || 'all';
      const secTabs = [
        ['all', 'All Tracks'],
        ['common', 'A. Common Targets'],
        ['cs_cluster', 'B. CS Cluster Targets'],
        ['it_conditional', 'C. IT-Conditional (Separate)'],
        ['mentor_confirm', 'E. Mentor Confirmation & Milestones']
      ];
      const filteredRm = sec === 'all' ? rm : rm.filter(r => r.section === sec);
      const conflicts = ov.deadlineConflicts || [];

      bodyHtml =
        '<div class="card"><h2>Semester IV Student Development Roadmap</h2>' +
        '<p style="color:var(--mu);font-size:13px;margin:4px 0 10px">Official college deadlines remain locked for accuracy. Set an optional <b>Personal Prep Deadline</b> or update status independently.</p>' +
        '<div class="adm-tabs">' +
        secTabs.map(([k, lbl]) => '<button type="button" class="adm-tab' + (sec === k ? ' on' : '') + '" data-rm-sec="' + k + '">' + esc(lbl) + '</button>').join('') +
        '</div>' +
        '<div style="overflow-x:auto"><table class="gvp-tbl"><thead><tr><th>Track</th><th>Subject &amp; Target</th><th>Official Deadline</th><th>Personal Deadline</th><th>Status</th><th>Applicable</th></tr></thead><tbody>' +
        filteredRm.map(r =>
          '<tr class="ind-row-' + esc(r.indicator) + '">' +
          '<td><span class="gvp-ind-dot ind-' + esc(r.indicator) + '"></span> <span style="font-size:11.5px">' + esc(r.section) + '</span></td>' +
          '<td><b>' + esc(r.subject) + '</b> — ' + esc(r.targetLabel) + (r.conflictNote ? '<div style="font-size:11.5px;color:#f59e0b;margin-top:2px">⚠ ' + esc(r.conflictNote) + '</div>' : '') + '</td>' +
          '<td><b>' + esc(r.officialDeadline) + '</b></td>' +
          '<td><input type="date" value="' + esc(r.personalDeadline || '') + '" data-rm-pdl="' + esc(r.id) + '" style="padding:4px 6px;border:1px solid var(--bd);border-radius:6px;background:var(--c2)"></td>' +
          '<td><select data-rm-st="' + esc(r.id) + '" style="padding:4px 6px;border:1px solid var(--bd);border-radius:6px;background:var(--c2)">' +
          '<option value="not_started"' + (r.status === 'not_started' ? ' selected' : '') + '>Not Started</option>' +
          '<option value="in_progress"' + (r.status === 'in_progress' ? ' selected' : '') + '>In Progress</option>' +
          '<option value="completed"' + (r.status === 'completed' ? ' selected' : '') + '>Completed ✓</option>' +
          '</select></td>' +
          '<td>' + (r.section === 'it_conditional'
            ? '<button type="button" class="btn ' + (r.applicable ? '' : 'o') + ' gvp-xs-btn" data-rm-app="' + esc(r.id) + '" data-rm-appval="' + (r.applicable ? '0' : '1') + '">' + (r.applicable ? 'Confirmed ✓' : 'Conditional (Off)') + '</button>'
            : 'Required') + '</td>' +
          '</tr>'
        ).join('') +
        '</tbody></table></div></div>' +
        '<div class="card" style="margin-top:14px"><h3>Preserved Unresolved Official Deadline Conflicts (' + conflicts.length + ')</h3>' +
        conflicts.map(c => '<div class="tc" style="margin-top:8px"><b>' + esc(c.subject) + ':</b> ' + esc(c.summary) + '<div style="font-size:12px;color:var(--mu);margin-top:2px">' + esc(c.recommendation) + '</div></div>').join('') +
        '</div>';
    }

    app.innerHTML = host.topbar('<span>MY PROCESS TRACKER</span>') +
      '<div class="wrap">' +
      (state.study.banner ? '<div class="mob-banner" style="margin-bottom:10px">' + esc(state.study.banner) + '</div>' : '') +
      '<div class="adm-tabs">' +
      tabs.map(([k, lbl]) => '<button type="button" class="adm-tab' + (tab === k ? ' on' : '') + '" data-trk-tab="' + k + '">' + esc(lbl) + '</button>').join('') +
      '</div>' + bodyHtml + '</div>' + host.foot;

    host.wireTop();
    wireTrackerActions();
  }

  function wireTrackerActions() {
    const app = document.getElementById('app');
    if (!app) return;
    wireSummaryCardsDOM();
    app.querySelectorAll('[data-trk-tab]').forEach(b => b.onclick = () => { state.study.trackerTab = b.dataset.trkTab; state.study.banner = ''; renderTrackerScreen(); });
    app.querySelectorAll('[data-rm-sec]').forEach(b => b.onclick = () => { state.study.roadmapSec = b.dataset.rmSec; renderTrackerScreen(); });
    app.querySelectorAll('[data-jump-date]').forEach(b => b.onclick = async () => {
      state.study.selectedDate = b.dataset.jumpDate;
      state.study.trackerTab = 'daily';
      await loadStudyOverview({ date: state.study.selectedDate, force: true });
      renderTrackerScreen();
    });

    const datePick = document.getElementById('trk-date-pick');
    if (datePick) datePick.onchange = async () => {
      state.study.selectedDate = datePick.value || getIstToday();
      await loadStudyOverview({ date: state.study.selectedDate, force: true });
      renderTrackerScreen();
    };
    const monthPick = document.getElementById('trk-month-pick');
    if (monthPick) monthPick.onchange = async () => {
      state.study.selectedMonth = monthPick.value || getIstToday().slice(0, 7);
      await loadStudyOverview({ month: state.study.selectedMonth, force: true });
      renderTrackerScreen();
    };
    if (document.getElementById('trk-add-btn')) document.getElementById('trk-add-btn').onclick = () => openTargetModal(null, state.study.selectedDate);
    if (document.getElementById('pl-add-c')) document.getElementById('pl-add-c').onclick = () => openTargetModal({ subject: 'C Programming', trackType: 'placement', unitType: 'programs' });
    if (document.getElementById('pl-add-apt')) document.getElementById('pl-add-apt').onclick = () => openTargetModal({ subject: 'Aptitude', trackType: 'placement', unitType: 'questions' });
    if (document.getElementById('pl-add-dsa')) document.getElementById('pl-add-dsa').onclick = () => openTargetModal({ subject: 'Data Structures & Algorithms (DSA)', trackType: 'placement', unitType: 'problems' });
    app.querySelectorAll('[data-jump-month]').forEach(b => b.onclick = async () => {
      state.study.selectedMonth = b.dataset.jumpMonth;
      state.study.trackerTab = 'monthly';
      await loadStudyOverview({ month: state.study.selectedMonth, force: true });
      renderTrackerScreen();
    });

    app.querySelectorAll('[data-subj-add]').forEach(b => b.onclick = () => openTargetModal({ subject: b.dataset.subjAdd }));

    if (document.getElementById('trk-add-subj')) document.getElementById('trk-add-subj').onclick = async () => {
      const inp = document.getElementById('trk-new-subj');
      const name = (inp && inp.value.trim()) || '';
      if (name.length < 2) return;
      const r = await apiJson('/api/study/subjects', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name, category: 'personal', viewDate: state.study.selectedDate, viewMonth: state.study.selectedMonth }) });
      if (r.ok) { state.study.banner = 'Added subject "' + name + '" ✓'; applyOverviewAndRefresh(r.data.overview, false); }
    };

    if (document.getElementById('lc-save')) document.getElementById('lc-save').onclick = async () => {
      const easy = Number((document.getElementById('lc-easy') || {}).value || 0);
      const medium = Number((document.getElementById('lc-med') || {}).value || 0);
      const hard = Number((document.getElementById('lc-hard') || {}).value || 0);
      const r = await apiJson('/api/study/leetcode', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ easy, medium, hard, viewDate: state.study.selectedDate, viewMonth: state.study.selectedMonth }) });
      if (r.ok) { state.study.banner = 'LeetCode 150 breakdown saved ✓'; applyOverviewAndRefresh(r.data.overview, true); }
    };

    const allTargets = (state.study.overview && state.study.overview.targets) || [];
    app.querySelectorAll('[data-trg-done]').forEach(b => b.onclick = async () => {
      const r = await apiJson('/api/study/targets/update', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: b.dataset.trgDone, status: 'completed', viewDate: state.study.selectedDate, viewMonth: state.study.selectedMonth }) });
      if (r.ok) { state.study.banner = 'Marked completed ✓'; applyOverviewAndRefresh(r.data.overview, true); }
    });
    app.querySelectorAll('[data-trg-inc]').forEach(b => b.onclick = async () => {
      const t = allTargets.find(x => x.id === b.dataset.trgInc);
      if (!t) return;
      const r = await apiJson('/api/study/targets/update', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: t.id, completedQty: Math.min(t.plannedQty, Number(t.completedQty || 0) + 1), viewDate: state.study.selectedDate, viewMonth: state.study.selectedMonth }) });
      if (r.ok) { applyOverviewAndRefresh(r.data.overview, true); }
    });
    app.querySelectorAll('[data-trg-cf]').forEach(b => b.onclick = () => {
      const t = allTargets.find(x => x.id === b.dataset.trgCf);
      if (t) openCarryForwardModal(t);
    });
    app.querySelectorAll('[data-trg-edit]').forEach(b => b.onclick = () => {
      const t = allTargets.find(x => x.id === b.dataset.trgEdit);
      if (t) openTargetModal(t);
    });
    app.querySelectorAll('[data-trg-del]').forEach(b => b.onclick = async () => {
      const r = await apiJson('/api/study/targets/delete', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: b.dataset.trgDel, viewDate: state.study.selectedDate, viewMonth: state.study.selectedMonth }) });
      if (r.ok) { state.study.banner = 'Target deleted.'; applyOverviewAndRefresh(r.data.overview, true); }
    });

    app.querySelectorAll('[data-rm-st]').forEach(sel => sel.onchange = async () => {
      const r = await apiJson('/api/study/roadmap/update', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: sel.dataset.rmSt, status: sel.value, viewDate: state.study.selectedDate, viewMonth: state.study.selectedMonth }) });
      if (r.ok) { state.study.banner = 'Roadmap status updated ✓'; applyOverviewAndRefresh(r.data.overview, true); }
    });
    app.querySelectorAll('[data-rm-pdl]').forEach(inp => inp.onchange = async () => {
      const r = await apiJson('/api/study/roadmap/update', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: inp.dataset.rmPdl, personalDeadline: inp.value, viewDate: state.study.selectedDate, viewMonth: state.study.selectedMonth }) });
      if (r.ok) { state.study.banner = 'Personal prep deadline updated (official deadline unchanged) ✓'; applyOverviewAndRefresh(r.data.overview, true); }
    });
    app.querySelectorAll('[data-rm-app]').forEach(b => b.onclick = async () => {
      const r = await apiJson('/api/study/roadmap/update', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: b.dataset.rmApp, applicable: b.dataset.rmAppval === '1', viewDate: state.study.selectedDate, viewMonth: state.study.selectedMonth }) });
      if (r.ok) { state.study.banner = 'IT-conditional applicability updated ✓'; applyOverviewAndRefresh(r.data.overview, true); }
    });
  }

  // ===== Dedicated View: My Study Calendar =====
  function renderCalendarScreen() {
    const app = document.getElementById('app');
    if (!app) return;
    const esc = host.esc;
    if (!state.study.loaded && !state.study.loading) {
      app.innerHTML = host.topbar('<span>MY STUDY CALENDAR</span>') + '<div class="wrap"><div class="card"><div class="gvp-loader"></div><p style="text-align:center">Loading your Study Calendar &amp; Deadlines...</p></div></div>' + host.foot;
      host.wireTop();
      loadStudyOverview({ force: true }).then(() => { if (host.getView() === 'calendar') renderCalendarScreen(); });
      return;
    }

    const ov = state.study.overview || {};
    const mode = state.study.calMode || 'month';
    const selMonth = state.study.selectedMonth || getIstToday().slice(0, 7);
    const selDate = state.study.selectedDate || getIstToday();
    const events = ov.calendarEvents || [];
    const activeTargets = (ov.targets || []).filter(t => t.status !== 'carried_forward');

    const legendHtml =
      '<div class="gvp-cal-legend">' +
      '<span><i class="gvp-ind-dot ind-lavender"></i> Upcoming Target</span>' +
      '<span><i class="gvp-ind-dot ind-green"></i> Completed</span>' +
      '<span><i class="gvp-ind-dot ind-orange"></i> Due Soon</span>' +
      '<span><i class="gvp-ind-dot ind-red"></i> Overdue</span>' +
      '<span><i class="gvp-ind-dot ind-grey"></i> Not Started</span>' +
      '</div>';

    let calBody = '';
    if (mode === 'month') {
      const [yy, mm] = selMonth.split('-').map(Number);
      const firstDay = new Date(Date.UTC(yy, mm - 1, 1));
      const daysInMonth = new Date(Date.UTC(yy, mm, 0)).getUTCDate();
      const startPad = (firstDay.getUTCDay() + 6) % 7; // Mon=0..Sun=6
      const cells = [];
      for (let i = 0; i < startPad; i++) cells.push('<div class="gvp-cal-cell empty"></div>');
      for (let day = 1; day <= daysInMonth; day++) {
        const ymd = `${yy}-${String(mm).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
        const dayEvts = events.filter(ev => ev.applicable !== false && ((ev.startDate && ev.endDate && ev.startDate <= ymd && ymd <= ev.endDate) || ev.date === ymd));
        const pills = dayEvts.slice(0, 3).map(ev =>
          '<div class="gvp-cal-chip ind-' + esc(ev.indicator) + '" title="' + esc(ev.subject + ': ' + ev.title) + '">' + esc(ev.subject) + ': ' + esc(ev.title) + '</div>'
        ).join('') + (dayEvts.length > 3 ? '<div style="font-size:10.5px;color:var(--mu)">+' + (dayEvts.length - 3) + ' more</div>' : '');
        cells.push(
          '<button type="button" class="gvp-cal-cell' + (ymd === selDate ? ' selected' : '') + (ymd === ov.today ? ' today' : '') + '" data-cal-day="' + ymd + '">' +
          '<div class="gvp-cal-num">' + day + '</div>' + pills + '</button>'
        );
      }

      const dayFocus = events.filter(ev => ev.applicable !== false && ((ev.startDate && ev.endDate && ev.startDate <= selDate && selDate <= ev.endDate) || ev.date === selDate));
      calBody =
        '<div class="gvp-cal-weekdays"><span>Mon</span><span>Tue</span><span>Wed</span><span>Thu</span><span>Fri</span><span>Sat</span><span>Sun</span></div>' +
        '<div class="gvp-cal-grid">' + cells.join('') + '</div>' +
        '<div class="card" style="margin-top:14px"><div class="gvp-bar-between"><b>Selected Date: ' + esc(selDate) + ' (' + dayFocus.length + ' item(s))</b><button type="button" class="btn gvp-xs-btn" id="cal-add-on-day">+ Add Target on ' + esc(selDate) + '</button></div>' +
        (dayFocus.length ? dayFocus.map(ev => {
          const trg = activeTargets.find(t => t.id === ev.id);
          return trg ? renderTargetRowHtml(trg) : '<div class="gvp-trg-row ind-' + esc(ev.indicator) + '"><div><span class="gvp-ind-dot ind-' + esc(ev.indicator) + '"></span> <b>' + esc(ev.subject) + '</b> — ' + esc(ev.title) + ' <span style="font-size:12px;color:var(--mu)">(Official: ' + esc(ev.officialDeadline) + ')</span></div><button type="button" class="btn o gvp-xs-btn" data-nav-study="tracker:roadmap">Open Roadmap</button></div>';
        }).join('') : '<p style="color:var(--mu);font-size:13px;margin:8px 0 0">No targets scheduled on ' + esc(selDate) + '.</p>') +
        '</div>';
    } else if (mode === 'week') {
      const wk = ov.weekly || { days: [] };
      calBody = '<div class="gvp-week-grid" style="margin-top:10px">' +
        (wk.days || []).map(day => {
          const dayEvts = events.filter(ev => ev.applicable !== false && ((ev.startDate && ev.endDate && ev.startDate <= day.date && day.date <= ev.endDate) || ev.date === day.date));
          return '<div class="card" style="padding:10px"><div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:6px"><b>' + esc(day.date) + '</b><button type="button" class="btn o gvp-xs-btn" data-cal-dayadd="' + esc(day.date) + '">+</button></div>' +
            (dayEvts.length ? dayEvts.map(ev => '<div class="gvp-cal-chip ind-' + esc(ev.indicator) + '">' + esc(ev.subject) + ': ' + esc(ev.title) + '</div>').join('') : '<span style="font-size:12px;color:var(--mu)">Free</span>') +
            '</div>';
        }).join('') +
        '</div>';
    } else if (mode === 'day') {
      const d = ov.daily || { date: selDate, items: [] };
      calBody = '<div class="card" style="margin-top:10px"><div class="gvp-bar-between"><b>Daily Schedule — ' + esc(d.date) + '</b><button type="button" class="btn" id="cal-add-on-day">+ Add Target</button></div>' +
        ((d.items || []).length ? d.items.map(renderTargetRowHtml).join('') : '<p style="color:var(--mu);font-size:13px;margin-top:8px">No targets scheduled for ' + esc(d.date) + '.</p>') +
        '</div>';
    } else {
      const upcoming = events.filter(ev => ev.applicable !== false && ev.status !== 'completed').sort((a, b) => String(a.date).localeCompare(String(b.date)));
      const completed = events.filter(ev => ev.status === 'completed').slice(0, 25);
      calBody =
        '<div class="card" style="margin-top:10px"><h3>Upcoming &amp; Pending Deadlines (' + upcoming.length + ')</h3>' +
        upcoming.slice(0, 40).map(ev =>
          '<div class="gvp-trg-row ind-' + esc(ev.indicator) + '"><div><span class="gvp-ind-dot ind-' + esc(ev.indicator) + '"></span> <b>' + esc(ev.subject) + '</b> — ' + esc(ev.title) +
          '<div style="font-size:12px;color:var(--mu)">Target Date: ' + esc(ev.date) + (ev.officialDeadline ? (' · Official: ' + esc(ev.officialDeadline)) : '') + '</div></div>' +
          (ev.kind === 'target' ? '<button type="button" class="btn o gvp-xs-btn" data-trg-edit="' + esc(ev.id) + '">Edit</button>' : '<button type="button" class="btn o gvp-xs-btn" data-nav-study="tracker:roadmap">Roadmap</button>') +
          '</div>'
        ).join('') +
        '</div>' +
        '<div class="card" style="margin-top:14px"><h3>Completed Targets (' + completed.length + ')</h3>' +
        (completed.length ? completed.map(ev => '<div class="tc" style="margin-top:6px"><span class="gvp-ind-dot ind-green"></span> <b>' + esc(ev.subject) + '</b> — ' + esc(ev.title) + '</div>').join('') : '<p style="color:var(--mu);font-size:13px">No completed targets recorded yet.</p>') +
        '</div>';
    }

    app.innerHTML = host.topbar('<span>MY STUDY CALENDAR</span>') +
      '<div class="wrap">' +
      (state.study.banner ? '<div class="mob-banner" style="margin-bottom:10px">' + esc(state.study.banner) + '</div>' : '') +
      '<div class="card"><div class="gvp-bar-between">' +
      '<div><h2 style="margin:0">My Study Calendar &amp; Deadlines</h2><div style="font-size:13px;color:var(--mu)">Plan date ranges, daily targets, and track upcoming college &amp; placement deadlines.</div></div>' +
      '<div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center">' +
      '<input id="cal-month-pick" type="month" value="' + esc(selMonth) + '" style="padding:7px 10px;border:1px solid var(--bd);border-radius:7px;background:var(--c2)">' +
      '<button type="button" class="btn" id="cal-new-target">+ Create Target</button>' +
      '</div></div>' +
      '<div class="adm-tabs" style="margin-top:12px">' +
      '<button type="button" class="adm-tab' + (mode === 'month' ? ' on' : '') + '" data-cal-mode="month">Monthly Calendar</button>' +
      '<button type="button" class="adm-tab' + (mode === 'week' ? ' on' : '') + '" data-cal-mode="week">Weekly Calendar</button>' +
      '<button type="button" class="adm-tab' + (mode === 'day' ? ' on' : '') + '" data-cal-mode="day">Daily View</button>' +
      '<button type="button" class="adm-tab' + (mode === 'deadlines' ? ' on' : '') + '" data-cal-mode="deadlines">Deadlines &amp; Completed</button>' +
      '</div>' + legendHtml + calBody + '</div></div>' + host.foot;

    host.wireTop();
    wireTrackerActions();
    app.querySelectorAll('[data-cal-mode]').forEach(b => b.onclick = () => { state.study.calMode = b.dataset.calMode; renderCalendarScreen(); });
    app.querySelectorAll('[data-cal-day]').forEach(b => b.onclick = async () => {
      state.study.selectedDate = b.dataset.calDay;
      await loadStudyOverview({ date: state.study.selectedDate, month: state.study.selectedMonth, force: true });
      renderCalendarScreen();
    });
    app.querySelectorAll('[data-cal-dayadd]').forEach(b => b.onclick = () => openTargetModal(null, b.dataset.calDayadd));
    if (document.getElementById('cal-new-target')) document.getElementById('cal-new-target').onclick = () => openTargetModal(null, state.study.selectedDate);
    if (document.getElementById('cal-add-on-day')) document.getElementById('cal-add-on-day').onclick = () => openTargetModal(null, state.study.selectedDate);
    const mp = document.getElementById('cal-month-pick');
    if (mp) mp.onchange = async () => {
      state.study.selectedMonth = mp.value || getIstToday().slice(0, 7);
      await loadStudyOverview({ month: state.study.selectedMonth, date: state.study.selectedMonth + '-01', force: true });
      renderCalendarScreen();
    };
  }

  window.GvpStudyUI = {
    init(cfg) { host = Object.assign(host, cfg || {}); resetState(); },
    resetState,
    loadNotifications,
    loadStudyOverview,
    renderBellAndMenuHtml,
    wireHeaderControls,
    renderSummaryCardsHtml,
    wireSummaryCardsDOM,
    updateSummaryCardsDOM,
    renderTrackerScreen,
    renderCalendarScreen,
    openTrackerTab,
    openCalendarMode,
    getNotifState: () => state.notif,
    getStudyState: () => state.study
  };
})();

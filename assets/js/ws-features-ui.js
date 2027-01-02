(function (global) {
  'use strict';

  var SOUND_KEY = 'ws_sound_enabled';
  var VOLUME_KEY = 'ws_sound_volume';
  var BGM_KEY = 'ws_bgm_enabled';
  var DISMISS_ANN_KEY = 'ws_dismissed_anns';
  var audioCtx = null;
  var bgmNodes = null;

  function isSoundEnabled() {
    try {
      var v = localStorage.getItem(SOUND_KEY);
      return v === null ? true : v === '1';
    } catch (_) {
      return true;
    }
  }

  function setSoundEnabled(on) {
    try {
      localStorage.setItem(SOUND_KEY, on ? '1' : '0');
      var raw = localStorage.getItem(UI_PREFS_KEY);
      var parsed = raw ? JSON.parse(raw) : {};
      parsed = (parsed && typeof parsed === 'object') ? parsed : {};
      parsed.soundEffects = !!on;
      localStorage.setItem(UI_PREFS_KEY, JSON.stringify(parsed));
    } catch (_) { }
  }

  function getSoundVolume() {
    try {
      var v = parseFloat(localStorage.getItem(VOLUME_KEY));
      return Number.isFinite(v) ? Math.max(0.05, Math.min(1, v)) : 0.8;
    } catch (_) {
      return 0.8;
    }
  }

  function setSoundVolume(vol) {
    var n = Math.max(0.05, Math.min(1, Number(vol) || 0.8));
    try {
      localStorage.setItem(VOLUME_KEY, String(n));
    } catch (_) { }
    return n;
  }

  var UI_PREFS_KEY = 'ws_ui_prefs_v1';
  var DEFAULT_UI_PREFS = {
    animations: true,
    soundEffects: true,
    notificationsEnabled: true,
    notificationSounds: true,
    bgmEnabled: true,
    welcomeMessage: true,
    reducedMotion: false,
    visualEffects: true
  };
  function isBgmEnabled() {
    try {
      var v = localStorage.getItem(BGM_KEY);
      if (v !== null) return v === '1';
    } catch (_) { }
    return loadUiPrefs().bgmEnabled !== false;
  }
  function setBgmEnabled(on) {
    try { localStorage.setItem(BGM_KEY, on ? '1' : '0'); } catch (_) { }
    saveUiPrefs({ bgmEnabled: !!on });
    if (!on) stopBgm();
  }
  function stopBgm() {
    if (!bgmNodes) return;
    try {
      bgmNodes.forEach(function (n) { try { if (n.stop) n.stop(); if (n.disconnect) n.disconnect(); } catch (_) { } });
    } catch (_) { }
    bgmNodes = null;
  }
  function startBgm() {
    if (!isBgmEnabled() || typeof window === 'undefined') return false;
    var Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) return false;
    try {
      if (!audioCtx) audioCtx = new Ctx();
      if (audioCtx.state === 'suspended') {
        audioCtx.resume().catch(function () { });
        if (audioCtx.state === 'suspended') return false;
      }
      stopBgm();
      var master = audioCtx.createGain();
      master.gain.setValueAtTime(0.015 * getSoundVolume(), audioCtx.currentTime);
      master.connect(audioCtx.destination);
      var freqs = [220, 277.18, 329.63];
      var created = [master];
      freqs.forEach(function (f) {
        var osc = audioCtx.createOscillator();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(f, audioCtx.currentTime);
        osc.connect(master);
        osc.start();
        created.push(osc);
      });
      bgmNodes = created;
      return true;
    } catch (_) { return false; }
  }
  function loadUiPrefs() {
    try {
      var raw = localStorage.getItem(UI_PREFS_KEY);
      if (!raw) return Object.assign({}, DEFAULT_UI_PREFS);
      var parsed = JSON.parse(raw);
      return Object.assign({}, DEFAULT_UI_PREFS, parsed && typeof parsed === 'object' ? parsed : {});
    } catch (_) {
      return Object.assign({}, DEFAULT_UI_PREFS);
    }
  }
  function applyUiPrefs(prefs) {
    var p = prefs || loadUiPrefs();
    if (typeof document !== 'undefined' && document.body) {
      document.body.classList.toggle('ws-no-anim', p.animations === false);
      document.body.classList.toggle('ws-reduce-motion', p.reducedMotion === true);
      document.body.classList.toggle('ws-no-vfx', p.visualEffects === false);
      document.body.classList.toggle('ws-no-notif', p.notificationsEnabled === false);
    }
    return p;
  }
  function saveUiPrefs(patch) {
    var next = Object.assign(loadUiPrefs(), patch || {});
    try { localStorage.setItem(UI_PREFS_KEY, JSON.stringify(next)); } catch (_) { }
    if (patch && Object.prototype.hasOwnProperty.call(patch, 'soundEffects')) {
      setSoundEnabled(!!next.soundEffects);
    }
    applyUiPrefs(next);
    return next;
  }
  function isReducedMotionActive() {
    var p = loadUiPrefs();
    if (p.animations === false || p.reducedMotion === true) return true;
    try {
      if (typeof window !== 'undefined' && window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) return true;
    } catch (_) { }
    return false;
  }

  function playSound(kind) {
    if (!isSoundEnabled() || typeof window === 'undefined') return;
    var p = loadUiPrefs();
    if (p.soundEffects === false) return;
    if (kind === 'notif' && p.notificationSounds === false) return;
    var Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) return;
    try {
      if (!audioCtx) audioCtx = new Ctx();
      if (audioCtx.state === 'suspended') {
        audioCtx.resume().catch(function () { });
      }
      var volScale = getSoundVolume();
      var now = audioCtx.currentTime;
      var tone = function (freq, dur, offset, type, baseGain) {
        var peak = Math.max(0.005, (baseGain || 0.12) * volScale);
        var osc = audioCtx.createOscillator();
        var gain = audioCtx.createGain();
        osc.type = type || 'sine';
        osc.frequency.setValueAtTime(freq, now + (offset || 0));
        gain.gain.setValueAtTime(0.0001, now + (offset || 0));
        gain.gain.exponentialRampToValueAtTime(peak, now + (offset || 0) + 0.014);
        gain.gain.exponentialRampToValueAtTime(0.0001, now + (offset || 0) + dur);
        osc.connect(gain);
        gain.connect(audioCtx.destination);
        osc.start(now + (offset || 0));
        osc.stop(now + (offset || 0) + dur + 0.02);
      };
      if (kind === 'pass') {
        tone(523.25, 0.12, 0, 'triangle', 0.15);
        tone(659.25, 0.12, 0.08, 'triangle', 0.16);
        tone(783.99, 0.24, 0.17, 'triangle', 0.18);
      } else if (kind === 'error' || kind === 'fail') {
        tone(260, 0.11, 0, 'sawtooth', 0.11);
        tone(175, 0.18, 0.09, 'sawtooth', 0.11);
      } else if (kind === 'notif') {
        tone(880, 0.1, 0, 'sine', 0.13);
        tone(1108.73, 0.16, 0.08, 'sine', 0.14);
      } else if (kind === 'save') {
        tone(587.33, 0.08, 0, 'triangle', 0.13);
        tone(880, 0.14, 0.07, 'triangle', 0.14);
      } else if (kind === 'submit') {
        tone(440, 0.08, 0, 'sine', 0.12);
        tone(554.37, 0.1, 0.07, 'sine', 0.13);
        tone(659.25, 0.16, 0.14, 'triangle', 0.15);
      } else if (kind === 'accordion') {
        tone(460, 0.05, 0, 'triangle', 0.08);
        tone(580, 0.06, 0.03, 'triangle', 0.08);
      } else if (kind === 'delete') {
        tone(420, 0.06, 0, 'sine', 0.09);
        tone(280, 0.09, 0.04, 'sine', 0.08);
      } else if (kind === 'load') {
        tone(523.25, 0.09, 0, 'sine', 0.08);
        tone(659.25, 0.11, 0.07, 'sine', 0.08);
        tone(783.99, 0.14, 0.14, 'sine', 0.09);
      } else if (kind === 'open') {
        tone(493.88, 0.07, 0, 'sine', 0.09);
      } else if (kind === 'click') {
        tone(620, 0.04, 0, 'sine', 0.07);
      } else {
        tone(520, 0.07, 0, 'sine', 0.11);
        tone(680, 0.09, 0.05, 'sine', 0.11);
      }
    } catch (_) { }
  }

  function toggleFullscreen(el) {
    if (typeof document === 'undefined') return;
    var target = el || document.documentElement;
    if (document.fullscreenElement) {
      document.exitFullscreen().catch(function () {
        if (target) target.classList.remove('ws-fs-active');
      });
      return;
    }
    if (target && typeof target.requestFullscreen === 'function') {
      target.requestFullscreen().then(function () {
        target.classList.add('ws-fs-active');
      }).catch(function () {
        target.classList.toggle('ws-fs-active');
      });
    } else if (target) {
      target.classList.toggle('ws-fs-active');
    }
  }

  if (typeof document !== 'undefined') {
    document.addEventListener('fullscreenchange', function () {
      if (!document.fullscreenElement) {
        document.querySelectorAll('.ws-fs-active').forEach(function (node) {
          node.classList.remove('ws-fs-active');
        });
      }
    });
  }

  var uiState = {
    announcements: [],
    notifications: [],
    unreadCount: 0,
    bellTab: 'messages',
    popOpen: null, // 'bell' | 'logout' | null
    notifLoaded: false,
    termState: { cwd: '/home/student', fs: null, history: [], log: ['Welcome to WS Portal Virtual Linux Lab. Type "help" to list supported bash commands.'] },
    fbItems: [],
    fbLoaded: false,
    customQuestions: [],
    pdfImportItems: [],
    pdfBatchId: '',
    pdfFileName: '',
    pdfPageCount: 0,
    pdfSummaryBySubject: null,
    pdfCounts: null,
    pdfActiveFilter: 'all',
    pdfImportHistory: [],
    pdfSubTab: 'upload',
    pdfRawPreview: '',
    pdfMsg: '',
    annAdminItems: [],
    fbAdminItems: []
  };

  function getDismissedAnnMap() {
    try {
      return JSON.parse(sessionStorage.getItem(DISMISS_ANN_KEY) || '{}') || {};
    } catch (_) {
      return {};
    }
  }

  function dismissAnnouncement(id) {
    try {
      var m = getDismissedAnnMap();
      m[String(id)] = true;
      sessionStorage.setItem(DISMISS_ANN_KEY, JSON.stringify(m));
    } catch (_) { }
  }

  var NOTIF_CACHE_TTL_MS = 20000;
  var notifInFlight = null;
  var notifAbortCtrl = null;

  async function refreshNotificationsAndAnnouncements(authFetchFn, force) {
    var now = Date.now();
    if (!force && uiState.notifLoaded && uiState._notifFetchedAt && (now - uiState._notifFetchedAt) < NOTIF_CACHE_TTL_MS) {
      return uiState;
    }
    if (notifInFlight && !force) return notifInFlight;
    if (force && notifAbortCtrl) {
      try { notifAbortCtrl.abort(); } catch (_) { }
    }
    var ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
    notifAbortCtrl = ctrl;
    var fetcher = authFetchFn || fetch;
    var fetchOpts = ctrl ? { credentials: 'same-origin', signal: ctrl.signal } : { credentials: 'same-origin' };

    notifInFlight = Promise.allSettled([
      fetch('/api/announcements', fetchOpts),
      fetcher('/api/notifications', fetchOpts)
    ]).then(async function (results) {
      if (results[0] && results[0].status === 'fulfilled' && results[0].value) {
        var ar = results[0].value;
        var ad = await ar.json().catch(function () { return {}; });
        if (ar.ok && ad.ok && Array.isArray(ad.announcements)) {
          uiState.announcements = ad.announcements;
        }
      }
      if (results[1] && results[1].status === 'fulfilled' && results[1].value) {
        var nr = results[1].value;
        var nd = await nr.json().catch(function () { return {}; });
        if (nr.ok && nd.ok) {
          uiState.notifications = Array.isArray(nd.notifications) ? nd.notifications : [];
          uiState.unreadCount = Number(nd.unreadCount || 0);
          uiState.notifLoaded = true;
          uiState._notifFetchedAt = Date.now();
        }
      }
      return uiState;
    }).catch(function () {
      return uiState;
    }).finally(function () {
      if (notifAbortCtrl === ctrl) notifAbortCtrl = null;
      notifInFlight = null;
    });

    return notifInFlight;
  }

  function renderAnnouncementBarHtml() {
    return '';
  }

  function fmtNotifTime(ts) {
    var n = Number(ts || 0);
    if (!n) return '';
    try {
      return new Intl.DateTimeFormat('en-IN', {
        timeZone: 'Asia/Kolkata',
        day: '2-digit',
        month: 'short',
        hour: '2-digit',
        minute: '2-digit',
        hour12: true
      }).format(new Date(n));
    } catch (_) {
      return new Date(n).toLocaleString();
    }
  }

  function renderBellPopoverHtml(esc) {
    var tab = uiState.bellTab || 'messages';
    var msgs = (uiState.notifications || []).slice();
    var anns = uiState.announcements || [];
    var itemsHtml = '';
    if (tab === 'messages') {
      itemsHtml = msgs.length
        ? msgs.map(function (m) {
          var tsLbl = fmtNotifTime(m.createdAt);
          return '<div class="tc" data-notif-read="' + esc(m.id) + '" style="margin:0 0 8px;cursor:pointer;border-left:3px solid ' + (m.readAt ? 'var(--bd)' : 'var(--lav)') + '">' +
            '<div style="display:flex;justify-content:space-between;align-items:center;gap:6px"><b>' + esc(m.title || 'Notification') + '</b><span style="font-size:11px;color:' + (m.readAt ? 'var(--mu)' : 'var(--lav-tx)') + ';font-weight:700">' + (m.readAt ? 'Read' : 'New') + '</span></div>' +
            '<div style="font-size:12.5px;color:var(--tx);margin-top:4px;white-space:pre-wrap">' + esc(m.body || '') + '</div>' +
            (tsLbl ? '<div style="font-size:11px;color:var(--mu);margin-top:4px">' + esc(tsLbl) + '</div>' : '') +
            '</div>';
        }).join('')
        : '<div style="font-size:12.5px;color:var(--mu);padding:8px 0">No notifications yet.</div>';
    } else {
      itemsHtml = anns.length
        ? anns.map(function (a) {
          var tsLbl = fmtNotifTime(a.updatedAt || a.createdAt);
          return '<div class="tc" style="margin:0 0 8px;border-left:3px solid var(--lav)">' +
            '<b>' + esc(a.title || 'Announcement') + '</b>' +
            '<div style="font-size:12.5px;color:var(--tx);margin-top:4px;white-space:pre-wrap">' + esc(a.message || '') + '</div>' +
            (tsLbl ? '<div style="font-size:11px;color:var(--mu);margin-top:4px">' + esc(tsLbl) + '</div>' : '') +
            '</div>';
        }).join('')
        : '<div style="font-size:12.5px;color:var(--mu);padding:8px 0">No active portal announcements.</div>';
    }
    return '<div class="ws-mini-pop" id="ws-bell-popover">' +
      '<div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px">' +
      '<b>Notifications</b>' +
      '<button type="button" class="btn o" id="ws-bell-readall" style="padding:3px 9px;font-size:11.5px">Mark all read</button>' +
      '</div>' +
      '<div class="adm-tabs" style="margin:0 0 10px">' +
      '<button type="button" class="adm-tab' + (tab === 'messages' ? ' on' : '') + '" data-bell-tab="messages">My Messages (' + msgs.length + ')</button>' +
      '<button type="button" class="adm-tab' + (tab === 'announcements' ? ' on' : '') + '" data-bell-tab="announcements">Announcements (' + anns.length + ')</button>' +
      '</div>' +
      '<div style="max-height:300px;overflow-y:auto">' + itemsHtml + '</div>' +
      '<div style="display:flex;justify-content:space-between;align-items:center;margin-top:8px;padding-top:8px;border-top:1px solid var(--bd)">' +
      '<button type="button" class="btn o" id="ws-bell-contact" style="padding:5px 10px;font-size:12px">Report a Problem</button>' +
      '<button type="button" class="btn o" id="ws-bell-close" style="padding:5px 10px;font-size:12px">Close</button>' +
      '</div></div>';
  }

  function wireTopbarExtensions(ctx) {
    var esc = ctx.esc;
    var annBtn = document.getElementById('ws-ann-dismiss');
    if (annBtn) {
      annBtn.onclick = function () {
        dismissAnnouncement(annBtn.dataset.annId);
        var bar = document.getElementById('ws-ann-bar');
        if (bar) bar.remove();
      };
    }

    var sndBtn = document.getElementById('ws-sound-btn');
    if (sndBtn) {
      var updateSndBtnIcon = function () {
        var on = isSoundEnabled();
        var vol = Math.round(getSoundVolume() * 100);
        sndBtn.setAttribute('aria-pressed', on ? 'true' : 'false');
        sndBtn.title = on ? ('Sound ON (' + vol + '%) · Click for sound & volume') : 'Sound OFF · Click for sound & volume';
        sndBtn.innerHTML = on
          ? '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><path d="M15.54 8.46a5 5 0 0 1 0 7.07"/><path d="M19.07 4.93a10 10 0 0 1 0 14.14"/></svg>'
          : '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><line x1="23" y1="9" x2="17" y2="15"/><line x1="17" y1="9" x2="23" y2="15"/></svg>';
      };
      updateSndBtnIcon();
      sndBtn.onclick = function (ev) {
        if (ev && ev.stopPropagation) ev.stopPropagation();
        var oldPop = document.getElementById('ws-sound-pop');
        if (oldPop) { oldPop.remove(); return; }
        var curOn = isSoundEnabled();
        var curVol = Math.round(getSoundVolume() * 100);
        sndBtn.insertAdjacentHTML('afterend',
          '<div class="ws-mini-pop" id="ws-sound-pop" style="width:220px;right:120px;top:52px">' +
          '<div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px"><b>Sound Settings</b>' +
          '<button type="button" class="btn ' + (curOn ? '' : 'o') + '" id="ws-snd-toggle" style="padding:3px 10px;font-size:12px">' + (curOn ? 'ON' : 'OFF') + '</button></div>' +
          '<label style="display:flex;justify-content:space-between;font-size:12px;color:var(--mu);margin-bottom:4px"><span>Volume</span><b id="ws-snd-vol-lbl">' + curVol + '%</b></label>' +
          '<input id="ws-snd-vol-inp" type="range" min="10" max="100" step="5" value="' + curVol + '" style="width:100%">' +
          '<div style="display:flex;justify-content:space-between;margin-top:8px">' +
          '<button type="button" class="btn o" id="ws-snd-test" style="padding:4px 9px;font-size:11.5px">Test</button>' +
          '<button type="button" class="btn o" id="ws-snd-close" style="padding:4px 9px;font-size:11.5px">Close</button>' +
          '</div></div>'
        );
        var tog = document.getElementById('ws-snd-toggle');
        var rng = document.getElementById('ws-snd-vol-inp');
        var lbl = document.getElementById('ws-snd-vol-lbl');
        var tst = document.getElementById('ws-snd-test');
        var cls = document.getElementById('ws-snd-close');
        if (tog) tog.onclick = function () {
          var nx = !isSoundEnabled();
          setSoundEnabled(nx);
          tog.textContent = nx ? 'ON' : 'OFF';
          tog.className = 'btn ' + (nx ? '' : 'o');
          updateSndBtnIcon();
          if (nx) playSound('run');
        };
        if (rng) rng.oninput = function () {
          var p = Number(rng.value || 80);
          setSoundVolume(p / 100);
          if (lbl) lbl.textContent = p + '%';
          updateSndBtnIcon();
        };
        if (tst) tst.onclick = function () { playSound('pass'); };
        if (cls) cls.onclick = function () { var sp = document.getElementById('ws-sound-pop'); if (sp) sp.remove(); };
      };
    }

    var bellBtn = document.getElementById('ws-bell-btn');
    if (bellBtn) {
      bellBtn.onclick = function (e) {
        if (e && e.stopPropagation) e.stopPropagation();
        uiState.popOpen = null;
        if (ctx && typeof ctx.go === 'function') ctx.go('notifications');
      };
    }

    var loBtn = document.getElementById('lo');
    if (loBtn) {
      loBtn.onclick = function (e) {
        if (e && e.preventDefault) e.preventDefault();
        if (e && e.stopPropagation) e.stopPropagation();
        loBtn.disabled = true;
        playSound('click');
        uiState.popOpen = null;
        var popEl = document.getElementById('ws-lo-popover');
        if (popEl) popEl.remove();
        ctx.doLogout();
      };
    }

    refreshNotificationsAndAnnouncements(ctx.authFetch).then(function () {
      var badge = document.getElementById('ws-bell-badge');
      var bellBtnEl = document.getElementById('ws-bell-btn');
      var allowNotif = loadUiPrefs().notificationsEnabled !== false;
      var prevBellCount = Number(uiState._lastBellUnread || 0);
      uiState._lastBellUnread = Number(uiState.unreadCount || 0);
      if (bellBtnEl) {
        if (allowNotif && uiState.unreadCount > 0) {
          if (!badge) {
            badge = document.createElement('span');
            badge.className = 'ws-badge';
            badge.id = 'ws-bell-badge';
            bellBtnEl.appendChild(badge);
          }
          badge.textContent = uiState.unreadCount > 9 ? '9+' : String(uiState.unreadCount);
          badge.style.display = '';
          if (uiState.unreadCount > prevBellCount) {
            badge.classList.remove('ws-badge-pop');
            void badge.offsetWidth;
            badge.classList.add('ws-badge-pop');
          }
        } else if (badge) {
          badge.style.display = 'none';
        }
      }
      var wt = document.getElementById('ws-welcome-toast');
      var tb = document.querySelector('#app > .top');
      if (wt && tb) wt.style.top = Math.round(tb.getBoundingClientRect().bottom + 12) + 'px';
    }).catch(function () { });
  }

  function drawNotificationsCenterView(ctx) {
    var app = document.getElementById('app');
    if (!app) return;
    var esc = ctx.esc;
    var filterMode = uiState._notifFilter || 'all';
    var isFirstLoading = !uiState.notifLoaded && !(uiState.notifications && uiState.notifications.length);
    var allList = (uiState.notifications || []).slice();
    var shown = filterMode === 'unread' ? allList.filter(function (n) { return !n.readAt; }) : allList;
    var unreadCnt = allList.filter(function (n) { return !n.readAt; }).length;
    var openId = uiState._openNotifId || null;

    var skelHtml = '<div class="ws-skeleton-card" aria-hidden="true"><div class="ws-skeleton" style="width:45%;height:16px"></div><div class="ws-skeleton" style="width:88%;height:13px;margin-top:10px"></div></div>' +
      '<div class="ws-skeleton-card" aria-hidden="true"><div class="ws-skeleton" style="width:38%;height:16px"></div><div class="ws-skeleton" style="width:76%;height:13px;margin-top:10px"></div></div>';

    var listHtml = isFirstLoading
      ? skelHtml
      : (shown.length
        ? shown.map(function (n) {
          var tsLbl = fmtNotifTime(n.createdAt);
          var kindLbl = n.kind === 'announcement' ? 'Announcement' : (n.kind === 'admin' ? 'Admin Message' : 'Notification');
          var isOpen = openId === n.id;
          return '<div class="tc" data-nc-item="' + esc(n.id) + '" style="margin:0 0 10px;cursor:pointer;border-left:3px solid ' + (n.readAt ? 'var(--bd)' : 'var(--lav)') + '">' +
            '<div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap">' +
            '<div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap"><span class="tag Unlocked" style="margin:0">' + esc(kindLbl) + '</span><b>' + esc(n.title || 'Notification') + '</b></div>' +
            '<div style="display:flex;align-items:center;gap:8px"><span style="font-size:11.5px;color:var(--mu)">' + esc(tsLbl) + '</span><span class="tag ' + (n.readAt ? 'Unlocked' : 'Completed') + '" style="margin:0">' + (n.readAt ? 'Read' : 'Unread') + '</span></div>' +
            '</div>' +
            '<div style="margin-top:8px;font-size:13.5px;color:var(--tx);white-space:pre-wrap;' + (isOpen ? '' : 'display:-webkit-box;-webkit-line-clamp:3;-webkit-box-orient:vertical;overflow:hidden') + '">' + esc(n.body || '') + '</div>' +
            '</div>';
        }).join('')
        : '<div class="card" style="text-align:center;padding:24px"><p style="margin:0;color:var(--mu)">' + (filterMode === 'unread' ? 'No unread notifications.' : 'No notifications yet.') + '</p></div>');

    app.innerHTML = ctx.topbar('') +
      '<div class="wrap gvp-fade-in" id="ws-nc-root">' +
      '<div class="apt-head" style="justify-content:space-between;flex-wrap:wrap;gap:8px">' +
      '<button type="button" class="btn o" id="nc-back">← Home</button>' +
      '<div style="display:flex;gap:8px;flex-wrap:wrap">' +
      '<button type="button" class="btn o" id="nc-readall"' + (unreadCnt === 0 ? ' disabled' : '') + '>Mark All Read</button>' +
      '<button type="button" class="btn o" id="nc-contact">Report a Problem</button>' +
      '</div></div>' +
      '<div class="gvp-bar-between" style="flex-wrap:wrap;gap:8px;margin-bottom:12px">' +
      '<h2 style="margin:0">Notification Center (' + unreadCnt + ' Unread)</h2>' +
      '<div class="adm-tabs" style="margin:0">' +
      '<button type="button" class="adm-tab' + (filterMode === 'all' ? ' on' : '') + '" data-nc-filter="all">All (' + allList.length + ')</button>' +
      '<button type="button" class="adm-tab' + (filterMode === 'unread' ? ' on' : '') + '" data-nc-filter="unread">Unread (' + unreadCnt + ')</button>' +
      '</div></div>' +
      listHtml +
      '</div>' + ctx.foot;

    ctx.wireTop();
    var bk = document.getElementById('nc-back');
    if (bk) bk.onclick = function () { ctx.go('home'); };
    var ct = document.getElementById('nc-contact');
    if (ct) ct.onclick = function () { ctx.go('contact'); };
    var ra = document.getElementById('nc-readall');
    if (ra) ra.onclick = async function () {
      await ctx.authFetch('/api/notifications/read', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({})
      }).catch(function () { });
      uiState.unreadCount = 0;
      uiState._notifFetchedAt = Date.now();
      uiState.notifications = (uiState.notifications || []).map(function (n) { return Object.assign({}, n, { readAt: n.readAt || Date.now() }); });
      drawNotificationsCenterView(ctx);
    };
    app.querySelectorAll('[data-nc-filter]').forEach(function (b) {
      b.onclick = function () { uiState._notifFilter = b.dataset.ncFilter; drawNotificationsCenterView(ctx); };
    });
    app.querySelectorAll('[data-nc-item]').forEach(function (card) {
      card.onclick = async function () {
        var nid = card.dataset.ncItem;
        uiState._openNotifId = uiState._openNotifId === nid ? null : nid;
        var item = (uiState.notifications || []).find(function (n) { return n.id === nid; });
        if (item && !item.readAt) {
          var r = await ctx.authFetch('/api/notifications/read', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ id: nid })
          }).catch(function () { return null; });
          var d = r ? await r.json().catch(function () { return null; }) : null;
          if (d && d.ok && Array.isArray(d.notifications)) {
            uiState.notifications = d.notifications;
            uiState.unreadCount = Number(d.unreadCount || 0);
            uiState._notifFetchedAt = Date.now();
          } else {
            item.readAt = Date.now();
            uiState.unreadCount = (uiState.notifications || []).filter(function (n) { return !n.readAt; }).length;
          }
        }
        drawNotificationsCenterView(ctx);
      };
    });
  }

  function renderNotificationsCenterScreen(ctx) {
    drawNotificationsCenterView(ctx);
    refreshNotificationsAndAnnouncements(ctx.authFetch, true).then(function () {
      if (document.getElementById('ws-nc-root')) {
        drawNotificationsCenterView(ctx);
      }
    }).catch(function () { });
  }

  function renderLinuxTerminalHtml(esc) {
    var st = uiState.termState;
    try {
      if (!st._loadedLocal && typeof localStorage !== 'undefined') {
        st._loadedLocal = true;
        var raw = localStorage.getItem('ws_linux_sim_v1');
        if (raw) {
          var parsed = JSON.parse(raw);
          if (parsed && typeof parsed === 'object' && parsed.cwd && parsed.fs) {
            st.cwd = parsed.cwd;
            st.fs = parsed.fs;
            if (Array.isArray(parsed.log) && parsed.log.length) st.log = parsed.log.slice(-80);
          }
        }
      }
    } catch (_) { }
    return '<div class="card gvp-panel" style="margin-top:16px">' +
      '<div class="gvp-bar-between" style="margin-bottom:10px">' +
      '<div><h3 style="margin:0;color:var(--lav-tx)">Interactive Linux Terminal Lab (Simulated Sandbox)</h3>' +
      '<div style="font-size:12.5px;color:var(--mu);margin-top:3px">Safe simulated bash workspace (pwd, ls, cd, mkdir, touch, cat, grep, pipes, chmod). Virtual filesystem only — not a real OS kernel shell.</div></div>' +
      '<div style="display:flex;gap:6px;flex-wrap:wrap">' +
      '<button type="button" class="btn o" id="ws-term-help" style="padding:5px 10px;font-size:12px">help</button>' +
      '<button type="button" class="btn o" id="ws-term-ls" style="padding:5px 10px;font-size:12px">ls -la</button>' +
      '<button type="button" class="btn o" id="ws-term-reset" style="padding:5px 10px;font-size:12px">Reset Workspace</button>' +
      '</div></div>' +
      '<div class="ws-term-box">' +
      '<div class="ws-term-head"><span>student@ws-portal: <b style="color:#c4b5fd">' + esc(st.cwd) + '</b></span><span style="color:#94a3b8">Virtual POSIX Shell</span></div>' +
      '<div class="ws-term-log" id="ws-term-log">' + esc(st.log.join('\n')) + '</div>' +
      '<form class="ws-term-input-row" id="ws-term-form">' +
      '<span style="color:#a78bfa;font-weight:700">' + esc(st.cwd) + ' $</span>' +
      '<input id="ws-term-input" type="text" autocomplete="off" spellcheck="false" placeholder="Enter Linux command (e.g., pwd, ls -la, cat notes.log | grep ERROR)">' +
      '<button type="submit" class="btn" style="padding:5px 12px;font-size:12.5px">Run</button>' +
      '</form></div></div>';
  }

  function wireLinuxTerminal(authFetchOrOpts) {
    var fetcher = (typeof authFetchOrOpts === 'function')
      ? authFetchOrOpts
      : ((authFetchOrOpts && typeof authFetchOrOpts.authFetch === 'function') ? authFetchOrOpts.authFetch : fetch);
    var form = document.getElementById('ws-term-form');
    var inp = document.getElementById('ws-term-input');
    var logEl = document.getElementById('ws-term-log');
    if (!form || !inp || !logEl) return;

    var execCmd = async function (cmdText) {
      var cmd = String(cmdText || '').trim();
      if (!cmd) return;
      var st = uiState.termState;
      st.log.push(st.cwd + ' $ ' + cmd);
      try {
        var r = await fetcher('/api/linux/terminal', {
          method: 'POST',
          credentials: 'same-origin',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ command: cmd, state: { cwd: st.cwd, fs: st.fs } })
        });
        var d = await r.json().catch(function () { return {}; });
        if (d.cleared) {
          st.log = ['Terminal cleared.'];
        } else {
          if (d.cwd) st.cwd = d.cwd;
          if (d.fs) st.fs = d.fs;
          if (d.out) st.log.push(d.out);
          else if (d.err) st.log.push('Error: ' + d.err);
        }
        playSound(d.ok ? 'run' : 'error');
      } catch (e) {
        st.log.push('Terminal connection error: ' + (e.message || 'network failure'));
        playSound('error');
      }
      if (st.log.length > 160) st.log = st.log.slice(-160);
      try {
        if (typeof localStorage !== 'undefined') {
          localStorage.setItem('ws_linux_sim_v1', JSON.stringify({ cwd: st.cwd, fs: st.fs, log: st.log.slice(-60) }));
        }
      } catch (_) { }
      logEl.textContent = st.log.join('\n');
      logEl.scrollTop = logEl.scrollHeight;
      var hdr = document.querySelector('.ws-term-head b');
      if (hdr) hdr.textContent = st.cwd;
      var promptSpan = form.querySelector('span');
      if (promptSpan) promptSpan.textContent = st.cwd + ' $';
    };

    form.onsubmit = function (e) {
      e.preventDefault();
      var val = inp.value;
      inp.value = '';
      execCmd(val);
    };
    var helpB = document.getElementById('ws-term-help');
    if (helpB) helpB.onclick = function () { execCmd('help'); };
    var lsB = document.getElementById('ws-term-ls');
    if (lsB) lsB.onclick = function () { execCmd('ls -la'); };
    var rsB = document.getElementById('ws-term-reset');
    if (rsB) rsB.onclick = function () {
      uiState.termState = { _loadedLocal: true, cwd: '/home/student', fs: null, history: [], log: ['Workspace reset cleanly.'] };
      try { if (typeof localStorage !== 'undefined') localStorage.removeItem('ws_linux_sim_v1'); } catch (_) { }
      logEl.textContent = uiState.termState.log.join('\n');
      var hdr = document.querySelector('.ws-term-head b');
      if (hdr) hdr.textContent = '/home/student';
      var promptSpan = form.querySelector('span');
      if (promptSpan) promptSpan.textContent = '/home/student $';
    };
    logEl.scrollTop = logEl.scrollHeight;
  }

  function renderContactScreen(ctx) {
    var app = document.getElementById('app');
    if (!app) return;
    var esc = ctx.esc;
    if (!uiState.fbLoaded) {
      uiState.fbLoaded = true;
      ctx.authFetch('/api/feedback', { credentials: 'same-origin' })
        .then(function (r) { return r.json().catch(function () { return {}; }); })
        .then(function (d) {
          if (d && d.ok) { uiState.fbItems = d.items || []; if (ctx.getView() === 'contact') renderContactScreen(ctx); }
        }).catch(function () { });
    }

    var historyHtml = (uiState.fbItems || []).length
      ? uiState.fbItems.map(function (fb) {
        return '<div class="tc" style="margin-top:8px">' +
          '<div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap">' +
          '<div><span class="tag Unlocked" style="margin:0">' + esc(fb.category) + '</span> <b>' + esc(fb.subject) + '</b></div>' +
          '<span class="tag ' + (fb.status === 'Resolved' ? 'Completed' : 'InProgress') + '" style="margin:0">' + esc(fb.status) + '</span>' +
          '</div>' +
          '<p style="margin:8px 0 0;font-size:13.5px">' + esc(fb.message) + '</p>' +
          (fb.adminReply ? '<div class="mob-banner" style="margin-top:8px"><b>Admin Reply:</b> ' + esc(fb.adminReply) + '</div>' : '') +
          '</div>';
      }).join('')
      : '<p style="color:var(--mu);font-size:13px;margin:6px 0 0">No feedback tickets submitted yet.</p>';

    app.innerHTML = ctx.topbar('') +
      '<div class="wrap gvp-fade-in">' +
      '<div class="apt-head"><button type="button" class="btn o" id="ct-back">← Home</button></div>' +
      '<div class="card gvp-panel">' +
      '<h2 style="margin:0 0 6px">Report a Problem / Contact Admin</h2>' +
      '<p style="color:var(--mu);font-size:13.5px;margin:0 0 12px">Report bugs, wrong test outputs, question clarifications, or suggestions using your verified <b>' + esc(ctx.userEmail || 'institutional') + '</b> account.</p>' +
      '<div id="ct-status">' + (uiState.fbJustSent ? '<div class="mob-banner" style="margin-bottom:10px">Problem report submitted to Admin ✓</div>' : '') + '</div>' +
      '<div class="pln-row">' +
      '<select id="ct-section"><option value="C Programming">C Programming</option><option value="C++">C++</option><option value="Python">Python</option><option value="Java">Java</option><option value="SQL Lab">SQL Lab</option><option value="Aptitude">Aptitude</option><option value="Linux">Linux</option><option value="Code Library">Code Library</option><option value="Notifications / UI">Notifications / UI</option><option value="Other">Other</option></select>' +
      '<select id="ct-cat"><option value="Bug">Bug</option><option value="Error">Output / Test Error</option><option value="Question">Question Issue</option><option value="Suggestion">Suggestion</option><option value="Other">Other</option></select>' +
      '<input id="ct-subj" type="text" placeholder="Short subject / question ID">' +
      '</div>' +
      '<textarea id="ct-msg" rows="4" placeholder="Describe the issue, expected vs actual output, or feedback clearly..." style="width:100%;margin-top:10px;padding:10px;border-radius:10px;border:1px solid var(--bd);background:var(--c2);color:var(--tx);font:inherit"></textarea>' +
      '<div style="margin-top:10px"><button type="button" class="btn" id="ct-send">Submit Report</button></div>' +
      '</div>' +
      '<div class="card gvp-panel" style="margin-top:16px">' +
      '<h3 style="margin:0 0 6px">My Submitted Reports</h3>' + historyHtml +
      '</div></div>' + ctx.foot;

    uiState.fbJustSent = false;
    ctx.wireTop();
    var bk = document.getElementById('ct-back');
    if (bk) bk.onclick = function () { ctx.go('home'); };
    var sendB = document.getElementById('ct-send');
    if (sendB) sendB.onclick = async function () {
      var section = (document.getElementById('ct-section') || {}).value || 'Other';
      var cat = (document.getElementById('ct-cat') || {}).value || 'Other';
      var subj = ((document.getElementById('ct-subj') || {}).value || '').trim();
      var msg = ((document.getElementById('ct-msg') || {}).value || '').trim();
      var stEl = document.getElementById('ct-status');
      if (msg.length < 4) {
        if (stEl) stEl.innerHTML = '<div class="warn" style="margin-bottom:10px">Please write at least 4 characters.</div>';
        return;
      }
      sendB.disabled = true;
      var r = await ctx.authFetch('/api/feedback', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ section: section, category: cat, subject: subj, message: msg })
      });
      var d = await r.json().catch(function () { return {}; });
      sendB.disabled = false;
      if (r.ok && d.ok) {
        playSound('pass');
        uiState.fbJustSent = true;
        uiState.fbItems.unshift(d.item);
        renderContactScreen(ctx);
      } else {
        playSound('error');
        if (stEl) stEl.innerHTML = '<div class="warn" style="margin-bottom:10px">' + esc(d.err || 'Failed to send report.') + '</div>';
      }
    };
  }

  function renderMyProgressScreen(ctx) {
    var app = document.getElementById('app');
    if (!app) return;
    var esc = ctx.esc;
    var P = ctx.P || {};
    var CATS = ctx.CATS || {};

    var computeLocalFallback = function () {
      var trackSpecs = [
        { key: 'c', name: 'C', total: 185, keys: ['c1', 'c2', 'c3', 'c3b', 'c4', 'c5', 'c6'], tierNames: ['Beginner', 'Basic', 'Intermediate', 'Advanced', 'Expert'] },
        { key: 'python', name: 'Python', total: 75, keys: ['py1', 'py2', 'py3', 'py4', 'py5', 'py6'], tierNames: ['Beginner', 'Basic', 'Intermediate', 'Advanced', 'Expert'] },
        { key: 'java', name: 'Java', total: 62, keys: ['jv1', 'jv2', 'jv3', 'jv4', 'jv5'], tierNames: ['Beginner', 'Basic', 'Intermediate', 'Advanced', 'Expert'] },
        { key: 'cpp', name: 'C++', total: 57, keys: ['cpp1', 'cpp2', 'cpp3', 'cpp4', 'cpp5'], tierNames: ['Beginner', 'Basic', 'Intermediate', 'Advanced', 'Expert'] },
        { key: 'sql', name: 'SQL', total: Number(ctx.sqlTotalCount || 82), keys: [], tierNames: ['Level 1'] },
        { key: 'dsa', name: 'DSA', total: 18, keys: [], tierNames: ['Level 1'] }
      ];
      var cl = (P._codeLib && typeof P._codeLib === 'object') ? P._codeLib : {};
      var totalQAll = 0, totalCompleted = 0, totalCorrect = 0, totalIncorrect = 0;
      var tracks = trackSpecs.map(function (sp) {
        var comp = 0, cor = 0, inc = 0, hiLv = 0, lvList = [], trTot = 0;
        if (sp.key === 'sql') {
          trTot = sp.total;
          var sqlData = ctx.sqlLabData && Array.isArray(ctx.sqlLabData.levels) ? ctx.sqlLabData.levels : [];
          if (sqlData.length) {
            var sqlSolved = {};
            var curQ = 1;
            trTot = 0;
            sqlData.forEach(function (lv) {
              var lvTot = 0, lvDone = 0;
              var setsOut = (lv.sets || []).map(function (st) {
                var stQs = Array.isArray(st.questions) ? st.questions : [];
                var stDone = 0;
                stQs.forEach(function (sq) {
                  if (sq && sq.passed) {
                    stDone++;
                    sqlSolved[sq.id] = true;
                  }
                });
                lvTot += stQs.length;
                lvDone += stDone;
                return {
                  setNumber: Number(st.setNumber || 1),
                  title: st.title || ('Set ' + st.setNumber),
                  totalQuestions: stQs.length,
                  completedQuestions: stDone,
                  pendingQuestions: Math.max(0, stQs.length - stDone),
                  completionPct: stQs.length > 0 ? Math.round((stDone / stQs.length) * 1000) / 10 : 0
                };
              });
              var stQ = curQ, enQ = lvTot > 0 ? (curQ + lvTot - 1) : curQ;
              if (lvTot > 0) curQ += lvTot;
              trTot += lvTot;
              if (lvDone > 0) hiLv = Math.max(hiLv, Number(lv.level || 1));
              lvList.push({
                levelNum: Number(lv.level || 1),
                catKey: 'sql' + Number(lv.level || 1),
                title: lv.title || ('SQL Level ' + lv.level),
                topic: lv.topic || lv.subtitle || '',
                qRange: lvTot > 0 ? ('Q' + stQ + '–Q' + enQ) : '—',
                totalQuestions: lvTot,
                completedQuestions: lvDone,
                pendingQuestions: Math.max(0, lvTot - lvDone),
                completionPct: lvTot > 0 ? Math.round((lvDone / lvTot) * 1000) / 10 : 0,
                sets: setsOut
              });
            });
            comp = Math.min(trTot, Object.keys(sqlSolved).length);
          } else {
            comp = Math.min(sp.total, Number(ctx.sqlPassedCount || 0));
          }
          cor = comp;
        } else if (sp.key === 'dsa') {
          trTot = sp.total;
          comp = Math.min(sp.total, Number(ctx.dsaSolvedCount || 0));
          cor = comp;
        } else {
          var solved = {};
          var cursorQ = 1;
          sp.keys.forEach(function (k, ki) {
            var qs = (CATS[k] && Array.isArray(CATS[k].qs)) ? CATS[k].qs.filter(Boolean) : [];
            var lvTotal = qs.length;
            var lvSolved = {};
            var dm = (P[k] && P[k].done) || {};
            var lvN = Number((k.match(/\d+/) || [ki + 1])[0]);
            Object.keys(dm).forEach(function (sk) {
              if (Number(dm[sk]) >= 90) {
                hiLv = Math.max(hiLv, lvN);
                var sn = Number(sk);
                if (isFinite(sn) && sn >= 1) {
                  var i0 = sn * 2 - 2, i1 = sn * 2 - 1;
                  if (i0 >= 0 && i0 < lvTotal) { solved[k + '_q_' + i0] = true; lvSolved[k + '_q_' + i0] = true; }
                  if (i1 >= 0 && i1 < lvTotal) { solved[k + '_q_' + i1] = true; lvSolved[k + '_q_' + i1] = true; }
                }
              }
            });
            Object.keys(cl).forEach(function (ck) {
              if (ck.indexOf(sp.key + ':' + k + '_q_') === 0 && cl[ck] && cl[ck].completionStatus === 'Completed') {
                var qKey = ck.split(':')[1];
                solved[qKey] = true;
                lvSolved[qKey] = true;
                hiLv = Math.max(hiLv, lvN);
              }
            });
            if (P[k] && Array.isArray(P[k].hist)) {
              P[k].hist.forEach(function (h) {
                if (h && (h.status === 'PASS' || h.elig || Number(h.score || 0) >= 90)) cor++; else inc++;
              });
            }
            var lvComp = Math.min(lvTotal, Object.keys(lvSolved).length);
            var stQ = cursorQ, enQ = lvTotal > 0 ? (cursorQ + lvTotal - 1) : cursorQ;
            if (lvTotal > 0) cursorQ += lvTotal;
            trTot += lvTotal;
            var catDef = CATS[k] || {};
            var rawN = k === 'c3b' ? '3B' : String((k.match(/\d+/) || [ki + 1])[0]);
            lvList.push({
              levelNum: k === 'c3b' ? 3.5 : lvN,
              catKey: k,
              title: catDef.title || catDef.name || (sp.name + ' Level ' + rawN),
              topic: catDef.topic || catDef.desc || '',
              hidden: !!catDef.hidden,
              qRange: lvTotal > 0 ? ('Q' + stQ + '–Q' + enQ) : '—',
              totalQuestions: lvTotal,
              completedQuestions: lvComp,
              pendingQuestions: Math.max(0, lvTotal - lvComp),
              completionPct: lvTotal > 0 ? Math.round((lvComp / lvTotal) * 1000) / 10 : 0
            });
          });
          if (!trTot) trTot = sp.total;
          comp = Math.min(trTot, Object.keys(solved).length);
          cor = Math.max(cor, comp);
        }
        var effTot = trTot || sp.total;
        var pct = effTot > 0 ? Math.round((comp / effTot) * 1000) / 10 : 0;
        var tierIdx = pct >= 90 ? 4 : pct >= 65 ? 3 : pct >= 35 ? 2 : pct > 0 ? 1 : 0;
        var curLv = (sp.key === 'sql' || sp.key === 'dsa') ? ('Level ' + Math.max(1, hiLv || 1)) : sp.tierNames[tierIdx];
        totalQAll += effTot;
        totalCompleted += comp;
        totalCorrect += cor;
        totalIncorrect += inc;
        return {
          key: sp.key, name: sp.name, totalQuestions: effTot, completedQuestions: comp,
          pendingQuestions: Math.max(0, effTot - comp), attemptedQuestions: comp,
          correctSubmissions: cor, incorrectSubmissions: inc,
          completionPct: pct, accuracyPct: (cor + inc) > 0 ? Math.round((cor / (cor + inc)) * 1000) / 10 : (comp > 0 ? 100 : 0),
          currentLevel: curLv, highestCompletedLevel: hiLv, levels: lvList
        };
      });
      var sorted = tracks.slice().sort(function (a, b) { return b.completionPct - a.completionPct; });
      var grandTot = totalQAll || 479;
      return {
        totalQuestions: grandTot,
        totalCompleted: totalCompleted,
        totalPending: Math.max(0, grandTot - totalCompleted),
        overallPct: grandTot > 0 ? Math.round((totalCompleted / grandTot) * 1000) / 10 : 0,
        successRatePct: (totalCorrect + totalIncorrect) > 0 ? Math.round((totalCorrect / (totalCorrect + totalIncorrect)) * 1000) / 10 : (totalCompleted > 0 ? 100 : 0),
        improvementPct: 0,
        learningStreakDays: totalCompleted > 0 ? 1 : 0,
        totalLearningMinutes: totalCompleted * 6,
        mostCompletedTrack: sorted[0] ? sorted[0].name : 'C',
        leastCompletedTrack: sorted[sorted.length - 1] ? sorted[sorted.length - 1].name : 'DSA',
        continueTarget: { track: 'c', name: 'C', level: 'Beginner' },
        tracks: tracks,
        dailyPerformance: [],
        weeklyPerformance: [],
        monthlyPerformance: [],
        achievements: [
          { id: 'first_q', title: 'First Question Solved', desc: 'Complete your first programming question', unlocked: totalCompleted >= 1 },
          { id: 'q_10', title: '10 Questions Completed', desc: 'Solve 10 unique questions across tracks', unlocked: totalCompleted >= 10 },
          { id: 'q_50', title: '50 Questions Completed', desc: 'Solve 50 unique questions across tracks', unlocked: totalCompleted >= 50 },
          { id: 'q_100', title: '100 Questions Completed', desc: 'Solve 100 unique questions across tracks', unlocked: totalCompleted >= 100 }
        ],
        recentlyCompleted: []
      };
    };

    var openTrack = function (tKey) {
      if (tKey === 'c') ctx.go('cprog');
      else if (tKey === 'python') { ctx.setLang('py'); ctx.go('lang'); }
      else if (tKey === 'java') { ctx.setLang('java'); ctx.go('lang'); }
      else if (tKey === 'cpp') { ctx.setLang('cpp'); ctx.go('lang'); }
      else if (tKey === 'sql') ctx.go('sqllevels');
      else if (tKey === 'dsa') ctx.go('dsa');
    };

    var renderBody = function (an, lbRows, lbPeriod, lbTrack) {
      var trackIcons = { c: 'C', python: 'Py', java: 'Jv', cpp: 'C++', sql: 'SQL', dsa: 'DSA' };
      var subHistory = [];
      Object.keys(P).forEach(function (cat) {
        var tr = P[cat];
        if (!tr || !Array.isArray(tr.hist)) return;
        tr.hist.forEach(function (h) {
          if (!h || typeof h !== 'object') return;
          subHistory.push({
            cat: cat, level: Number(h.level || 0), score: Number(h.score || 0),
            maxScore: Number(h.maxScore || 100), status: h.status || (h.elig ? 'PASS' : 'NOT PASS'), at: Number(h.at || 0)
          });
        });
      });
      subHistory.sort(function (a, b) { return b.at - a.at; });

      var renderBarSeries = function (list, title) {
        if (!Array.isArray(list) || !list.length) return '<div style="font-size:12.5px;color:var(--mu)">No activity recorded in this period yet.</div>';
        var maxV = Math.max(1, Math.max.apply(null, list.map(function (x) { return Number(x.completed || 0); })));
        return '<div><div style="font-size:12.5px;font-weight:700;margin-bottom:8px;color:var(--lav-tx)">' + esc(title) + '</div>' +
          '<div style="display:flex;align-items:flex-end;gap:8px;height:90px;padding:6px 4px;background:var(--c2);border-radius:10px">' +
          list.map(function (pt) {
            var hPct = Math.max(8, Math.round((Number(pt.completed || 0) / maxV) * 100));
            return '<div style="flex:1;display:flex;flex-direction:column;align-items:center;gap:4px;height:100%;justify-content:flex-end">' +
              '<span style="font-size:10.5px;font-weight:700">' + Number(pt.completed || 0) + '</span>' +
              '<div style="width:100%;max-width:26px;height:' + hPct + '%;background:var(--ac);border-radius:5px 5px 2px 2px"></div>' +
              '<span style="font-size:10px;color:var(--mu)">' + esc(pt.label) + '</span></div>';
          }).join('') + '</div></div>';
      };

      app.innerHTML = ctx.topbar('') +
        '<div class="wrap gvp-fade-in">' +
        '<div class="apt-head" style="justify-content:space-between;flex-wrap:wrap;gap:8px"><button type="button" class="btn o" id="mp-back">← Home</button><button type="button" class="btn" id="mp-continue-btn">Continue Learning (' + esc((an.continueTarget && an.continueTarget.name) || 'C') + ') →</button></div>' +
        '<div class="card gvp-panel" style="margin-bottom:16px">' +
        '<div class="gvp-bar-between" style="flex-wrap:wrap;gap:10px">' +
        '<div><h2 style="margin:0 0 6px">My Verified Learning Progress</h2>' +
        '<p style="margin:0;color:var(--mu);font-size:13.5px">Live verified counts across all 6 programming tracks (' + Number(an.totalQuestions || 479) + ' total questions) for <b>' + esc(ctx.userName || ctx.userEmail || 'Student') + '</b>.</p></div>' +
        '<button type="button" class="btn o" id="mp-cert-btn">Export Progress Certificate</button>' +
        '</div>' +
        '<div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(145px,1fr));gap:10px;margin-top:14px">' +
        '<div class="tc"><div style="font-size:11.5px;color:var(--mu)">Overall Progress</div><b style="font-size:20px;color:var(--lav-tx)">' + an.overallPct + '%</b><div style="font-size:11.5px;color:var(--mu)">' + an.totalCompleted + ' / ' + an.totalQuestions + ' Completed</div></div>' +
        '<div class="tc"><div style="font-size:11.5px;color:var(--mu)">Pending Questions</div><b style="font-size:20px">' + an.totalPending + '</b><div style="font-size:11.5px;color:var(--mu)">Remaining across tracks</div></div>' +
        '<div class="tc"><div style="font-size:11.5px;color:var(--mu)">Success Rate</div><b style="font-size:20px;color:var(--ok)">' + an.successRatePct + '%</b><div style="font-size:11.5px;color:var(--mu)">Improvement: ' + (an.improvementPct >= 0 ? '+' : '') + an.improvementPct + '%</div></div>' +
        '<div class="tc"><div style="font-size:11.5px;color:var(--mu)">Learning Streak</div><b style="font-size:20px">' + an.learningStreakDays + ' Days</b><div style="font-size:11.5px;color:var(--mu)">~' + an.totalLearningMinutes + ' mins practiced</div></div>' +
        '<div class="tc"><div style="font-size:11.5px;color:var(--mu)">Most Completed</div><b style="font-size:17px">' + esc(an.mostCompletedTrack) + '</b><div style="font-size:11.5px;color:var(--mu)">Least: ' + esc(an.leastCompletedTrack) + '</div></div>' +
        '</div></div>' +

        '<div class="cards" style="grid-template-columns:repeat(auto-fit,minmax(260px,1fr))">' +
        an.tracks.map(function (t) {
          return '<div class="card gvp-course-card">' +
            '<div style="display:flex;justify-content:space-between;align-items:center;gap:8px;margin-bottom:8px">' +
            '<div style="display:flex;align-items:center;gap:8px"><span class="tag Unlocked" style="margin:0;font-weight:800">' + esc(trackIcons[t.key] || t.name) + '</span><h3 style="margin:0">' + esc(t.name) + '</h3></div>' +
            '<span style="font-weight:800;color:var(--lav-tx)">' + t.completionPct + '%</span></div>' +
            '<div class="gvp-prog-bar" style="margin-bottom:10px" aria-hidden="true"><div class="gvp-prog-fill" style="width:' + Math.min(100, t.completionPct) + '%;transition:width .5s ease"></div></div>' +
            '<div style="font-size:12.5px;color:var(--mu);display:grid;grid-template-columns:1fr 1fr;gap:4px;margin-bottom:12px">' +
            '<span>Completed: <b>' + t.completedQuestions + '/' + t.totalQuestions + '</b></span>' +
            '<span>Pending: <b>' + t.pendingQuestions + '</b></span>' +
            '<span>Correct: <b>' + t.correctSubmissions + '</b> · Fail: <b>' + t.incorrectSubmissions + '</b></span>' +
            '<span>Level: <b>' + esc(t.currentLevel) + '</b></span>' +
            '</div>' +
            '<button type="button" class="btn o" data-mp-track="' + esc(t.key) + '" style="width:100%">Continue Learning →</button>' +
            '</div>';
        }).join('') +
        '</div>' +

        '<div class="card" style="margin-top:16px" id="mp-levelwise-section">' +
        '<div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;margin-bottom:12px">' +
        '<div><h3 style="margin:0">Level-Wise Progress Breakdown</h3><p style="margin:4px 0 0;font-size:12.5px;color:var(--mu)">Actual question ranges, completed/pending counts, and progress bars for every level (and SQL sets).</p></div>' +
        '</div>' +
        '<div style="display:grid;gap:14px">' +
        an.tracks.filter(function (t) { return Array.isArray(t.levels) && t.levels.length; }).map(function (t) {
          var lvs = t.levels || [];
          return '<div class="tc" id="mp-lv-track-' + esc(t.key) + '" style="padding:14px">' +
            '<div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;margin-bottom:10px">' +
            '<div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap"><span class="tag Unlocked" style="margin:0;font-weight:800">' + esc(trackIcons[t.key] || t.name) + '</span><b style="font-size:15px">' + esc(t.name === 'C' ? 'C Programming' : t.name) + ' (' + lvs.length + ' Levels · ' + t.totalQuestions + ' Questions)</b></div>' +
            '<span style="font-size:12.5px;font-weight:700;color:var(--lav-tx)">' + t.completedQuestions + ' / ' + t.totalQuestions + ' Completed (' + t.completionPct + '%) · Pending: ' + t.pendingQuestions + '</span>' +
            '</div>' +
            '<div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(230px,1fr));gap:10px">' +
            lvs.map(function (lv) {
              var setsHtml = (Array.isArray(lv.sets) && lv.sets.length)
                ? '<div style="display:flex;flex-wrap:wrap;gap:6px;margin-top:8px">' + lv.sets.map(function (st) {
                  return '<span class="tag ' + (st.completedQuestions >= st.totalQuestions && st.totalQuestions > 0 ? 'Completed' : 'Unlocked') + '" style="margin:0;font-size:11px">Set ' + st.setNumber + ': ' + st.completedQuestions + '/' + st.totalQuestions + ' (' + st.completionPct + '%)</span>';
                }).join('') + '</div>'
                : '';
              return '<div style="background:var(--c2);border:1px solid var(--bd);border-radius:10px;padding:10px 12px">' +
                '<div style="display:flex;justify-content:space-between;align-items:center;gap:6px;margin-bottom:4px">' +
                '<b style="font-size:13px">' + esc(lv.title) + '</b>' +
                '<span class="tag Unlocked" style="margin:0;font-size:11px">' + esc(lv.qRange || '') + '</span>' +
                '</div>' +
                (lv.topic ? '<div style="font-size:11.5px;color:var(--mu);margin-bottom:6px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis" title="' + esc(lv.topic) + '">' + esc(lv.topic) + '</div>' : '') +
                '<div class="gvp-prog-bar" style="margin-bottom:6px" aria-hidden="true"><div class="gvp-prog-fill" style="width:' + Math.min(100, lv.completionPct || 0) + '%;transition:width .4s ease"></div></div>' +
                '<div style="display:flex;justify-content:space-between;font-size:11.5px;color:var(--mu)">' +
                '<span>Done: <b>' + lv.completedQuestions + '/' + lv.totalQuestions + '</b></span>' +
                '<span>Pending: <b>' + lv.pendingQuestions + '</b></span>' +
                '<b style="color:var(--lav-tx)">' + lv.completionPct + '%</b>' +
                '</div>' +
                setsHtml +
                '</div>';
            }).join('') +
            '</div></div>';
        }).join('') +
        '</div></div>' +

        '<div class="card" style="margin-top:16px">' +
        '<h3 style="margin:0 0 12px">Performance Analytics (Daily · Weekly · Monthly)</h3>' +
        '<div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(220px,1fr));gap:12px">' +
        renderBarSeries(an.dailyPerformance, 'Daily (Last 7 Days)') +
        renderBarSeries(an.weeklyPerformance, 'Weekly (Last 4 Weeks)') +
        renderBarSeries(an.monthlyPerformance, 'Monthly (Last 3 Months)') +
        '</div></div>' +

        '<div class="card" style="margin-top:16px">' +
        '<h3 style="margin:0 0 10px">Achievement Badges (' + an.achievements.filter(function (a) { return a.unlocked; }).length + ' / ' + an.achievements.length + ' Unlocked)</h3>' +
        '<div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(210px,1fr));gap:8px">' +
        an.achievements.map(function (a) {
          return '<div class="tc" style="opacity:' + (a.unlocked ? '1' : '0.58') + ';border-color:' + (a.unlocked ? 'var(--ok)' : 'var(--bd)') + '">' +
            '<div style="display:flex;justify-content:space-between;align-items:center;gap:6px"><b>' + (a.unlocked ? '🏆 ' : '🔒 ') + esc(a.title) + '</b>' +
            '<span class="tag ' + (a.unlocked ? 'Completed' : 'Locked') + '" style="margin:0">' + (a.unlocked ? 'Unlocked' : 'Locked') + '</span></div>' +
            '<div style="font-size:12px;color:var(--mu);margin-top:4px">' + esc(a.desc) + '</div></div>';
        }).join('') +
        '</div></div>' +

        '<div class="card" style="margin-top:16px" id="mp-leaderboard-card">' +
        '<div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;margin-bottom:10px">' +
        '<h3 style="margin:0">Student Leaderboard</h3>' +
        '<div style="display:flex;gap:8px;flex-wrap:wrap">' +
        '<select id="mp-lb-period" aria-label="Leaderboard Period"><option value="all"' + (lbPeriod === 'all' ? ' selected' : '') + '>All Time</option><option value="weekly"' + (lbPeriod === 'weekly' ? ' selected' : '') + '>Weekly</option><option value="monthly"' + (lbPeriod === 'monthly' ? ' selected' : '') + '>Monthly</option></select>' +
        '<select id="mp-lb-track" aria-label="Leaderboard Track"><option value="all"' + (lbTrack === 'all' ? ' selected' : '') + '>All Tracks</option><option value="c"' + (lbTrack === 'c' ? ' selected' : '') + '>C</option><option value="python"' + (lbTrack === 'python' ? ' selected' : '') + '>Python</option><option value="java"' + (lbTrack === 'java' ? ' selected' : '') + '>Java</option><option value="cpp"' + (lbTrack === 'cpp' ? ' selected' : '') + '>C++</option><option value="sql"' + (lbTrack === 'sql' ? ' selected' : '') + '>SQL</option><option value="dsa"' + (lbTrack === 'dsa' ? ' selected' : '') + '>DSA</option></select>' +
        '</div></div>' +
        (Array.isArray(lbRows) && lbRows.length
          ? '<div style="display:grid;gap:6px">' + lbRows.slice(0, 15).map(function (r) {
            return '<div class="tc" style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;' + (r.isCurrentUser ? 'border-color:var(--ac)' : '') + '">' +
              '<span><b>#' + r.rank + ' ' + esc(r.displayName) + (r.isCurrentUser ? ' (You)' : '') + '</b></span>' +
              '<span style="font-size:12.5px;color:var(--mu)">Solved: <b>' + r.completedQuestions + '</b> · Accuracy: <b>' + r.accuracyPct + '%</b> · Points: <b style="color:var(--lav-tx)">' + r.points + '</b></span>' +
              '</div>';
          }).join('') + '</div>'
          : '<p style="margin:0;color:var(--mu);font-size:13px">Leaderboard rankings populate as students submit verified solutions.</p>') +
        '</div>' +

        '<div class="card" style="margin-top:16px" id="mp-submissions-card">' +
        '<h3 style="margin:0 0 8px">My Assessment Submissions (' + subHistory.length + ')</h3>' +
        (subHistory.length
          ? '<div style="display:grid;gap:8px">' + subHistory.slice(0, 12).map(function (s) {
            return '<div class="tc" style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap">' +
              '<span><b>' + esc(String(s.cat || '').toUpperCase()) + '</b> · Set/Level ' + s.level + '</span>' +
              '<span><span class="tag ' + (s.status === 'PASS' ? 'Completed' : 'InProgress') + '" style="margin:0 8px 0 0">' + esc(s.status) + '</span><b>' + s.score + ' / ' + s.maxScore + '</b></span>' +
              '</div>';
          }).join('') + '</div>'
          : '<p style="margin:0;color:var(--mu);font-size:13px">No completed assessment submissions recorded yet. Complete and finish any set to view verified scores here.</p>') +
        '</div></div>' + ctx.foot;

      ctx.wireTop();
      var bk = document.getElementById('mp-back');
      if (bk) bk.onclick = function () { ctx.go('home'); };
      var contB = document.getElementById('mp-continue-btn');
      if (contB) contB.onclick = function () { openTrack((an.continueTarget && an.continueTarget.track) || 'c'); };
      var certBtn = document.getElementById('mp-cert-btn');
      if (certBtn) certBtn.onclick = function () {
        openProgressCertificate(ctx.userName || ctx.userEmail || 'Student', 'WS Portal Engineering Curriculum', 'Verified Progress Summary');
      };
      app.querySelectorAll('[data-mp-track]').forEach(function (b) {
        b.onclick = function () { openTrack(b.dataset.mpTrack); };
      });
      var loadLb = function (per, trk) {
        if (typeof ctx.authFetch !== 'function') return;
        ctx.authFetch('/api/progress/leaderboard?period=' + encodeURIComponent(per) + '&track=' + encodeURIComponent(trk), { credentials: 'same-origin' })
          .then(function (r) { return r.json().catch(function () { return {}; }); })
          .then(function (d) { if (d && d.ok) renderBody(an, d.leaderboard || [], per, trk); })
          .catch(function () { });
      };
      var pSel = document.getElementById('mp-lb-period');
      var tSel = document.getElementById('mp-lb-track');
      if (pSel) pSel.onchange = function () { loadLb(pSel.value, tSel ? tSel.value : 'all'); };
      if (tSel) tSel.onchange = function () { loadLb(pSel ? pSel.value : 'all', tSel.value); };
    };

    var curAn = computeLocalFallback();
    renderBody(curAn, [], 'all', 'all');

    if (typeof ctx.authFetch === 'function') {
      Promise.all([
        ctx.authFetch('/api/progress/analytics', { credentials: 'same-origin' }).then(function (r) { return r.json().catch(function () { return {}; }); }).catch(function () { return {}; }),
        ctx.authFetch('/api/progress/leaderboard?period=all&track=all', { credentials: 'same-origin' }).then(function (r) { return r.json().catch(function () { return {}; }); }).catch(function () { return {}; })
      ]).then(function (res) {
        var anRes = res[0], lbRes = res[1];
        if (anRes && anRes.ok && anRes.analytics) curAn = anRes.analytics;
        var rows = (lbRes && lbRes.ok && Array.isArray(lbRes.leaderboard)) ? lbRes.leaderboard : [];
        if (document.getElementById('mp-submissions-card')) renderBody(curAn, rows, 'all', 'all');
      }).catch(function () { });
    }
  }

  function renderAdminExtraTab(tabName, ctx) {
    var esc = ctx.esc;
    if (tabName === 'announcements') {
      var list = (uiState.annAdminItems || []).map(function (a) {
        return '<div class="tc" style="margin-top:8px">' +
          '<div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap">' +
          '<div><b>' + esc(a.title) + '</b> <span class="tag ' + (a.active ? 'Completed' : 'Locked') + '">' + (a.active ? 'Active' : 'Hidden') + '</span></div>' +
          '<div style="display:flex;gap:6px">' +
          '<button type="button" class="btn o" style="padding:4px 10px;font-size:12px" data-ann-toggle="' + esc(a.id) + '" data-ann-act="' + (a.active ? '0' : '1') + '">' + (a.active ? 'Hide' : 'Activate') + '</button>' +
          '<button type="button" class="btn r" style="padding:4px 10px;font-size:12px" data-ann-del="' + esc(a.id) + '">Delete</button>' +
          '</div></div>' +
          '<p style="margin:6px 0 0;font-size:13px;color:var(--mu)">' + esc(a.message) + '</p>' +
          '</div>';
      }).join('');
      return '<div class="card"><h2>Send Student Notification</h2>' +
        '<p style="color:var(--mu);font-size:13px;margin:4px 0 10px">Send a direct notification to all students or a specific student email/UID. Full title, message, and timestamp appear in the Notification Bell.</p>' +
        '<div id="adm-notif-msg"></div>' +
        '<div class="pln-row">' +
        '<input id="adm-notif-target" placeholder="Target: all (or student@bitsathy.ac.in)" value="all">' +
        '<input id="adm-notif-title" placeholder="Notification Title">' +
        '<button type="button" class="btn" id="adm-notif-send">Send Notification</button>' +
        '</div>' +
        '<textarea id="adm-notif-body" rows="2" placeholder="Write notification message..." style="width:100%;margin-top:8px;padding:8px;border-radius:8px;border:1px solid var(--bd);background:var(--c2);color:var(--tx);font:inherit"></textarea>' +
        '</div>' +
        '<div class="card" style="margin-top:16px"><h2>Publish Announcements</h2>' +
        '<p style="color:var(--mu);font-size:13px;margin:4px 0 10px">Published announcements appear in the top dismissible bar and notify students in the Notification Bell.</p>' +
        '<div id="adm-ann-msg"></div>' +
        '<div class="pln-row"><input id="adm-ann-title" placeholder="Announcement Title"><button type="button" class="btn" id="adm-ann-pub">Publish Announcement</button></div>' +
        '<textarea id="adm-ann-body" rows="2" placeholder="Write announcement message..." style="width:100%;margin-top:8px;padding:8px;border-radius:8px;border:1px solid var(--bd);background:var(--c2);color:var(--tx);font:inherit"></textarea>' +
        (list || '<p style="color:var(--mu);font-size:13px;margin-top:10px">No announcements created yet.</p>') +
        '</div>';
    }

    if (tabName === 'feedback') {
      var tickets = (uiState.fbAdminItems || []).map(function (fb) {
        return '<div class="tc" style="margin-top:10px">' +
          '<div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap">' +
          '<div><span class="tag Unlocked" style="margin:0">' + esc(fb.category) + '</span> <b>' + esc(fb.subject) + '</b> <span style="font-size:12px;color:var(--mu)">by ' + esc(fb.studentEmail) + '</span></div>' +
          '<span class="tag ' + (fb.status === 'Resolved' ? 'Completed' : 'InProgress') + '">' + esc(fb.status) + '</span>' +
          '</div>' +
          '<p style="margin:8px 0;font-size:13.5px">' + esc(fb.message) + '</p>' +
          '<div class="pln-row">' +
          '<input id="adm-fb-rep-' + esc(fb.id) + '" placeholder="Write admin reply..." value="' + esc(fb.adminReply || '') + '">' +
          '<select id="adm-fb-st-' + esc(fb.id) + '"><option value="Open"' + (fb.status === 'Open' ? ' selected' : '') + '>Open</option><option value="In Review"' + (fb.status === 'In Review' ? ' selected' : '') + '>In Review</option><option value="Resolved"' + (fb.status === 'Resolved' ? ' selected' : '') + '>Resolved</option></select>' +
          '<button type="button" class="btn" data-adm-fb-save="' + esc(fb.id) + '">Send Reply &amp; Update</button>' +
          '</div></div>';
      }).join('');
      return '<div class="card"><h2>Student Feedback Inbox (' + (uiState.fbAdminItems || []).length + ')</h2>' +
        '<p style="color:var(--mu);font-size:13px;margin:4px 0 10px">Replies automatically deliver a message into the student Notification Bell.</p>' +
        (tickets || '<p style="color:var(--mu);font-size:13px">No feedback tickets yet.</p>') +
        '</div>';
    }

    if (tabName === 'questions') {
      var subjOrder = [
        { k: 'c', lbl: 'C Programming' },
        { k: 'cpp', lbl: 'C++' },
        { k: 'python', lbl: 'Python' },
        { k: 'java', lbl: 'Java' },
        { k: 'sql', lbl: 'SQL' },
        { k: 'linux', lbl: 'Linux' },
        { k: 'dsa', lbl: 'DSA' },
        { k: 'dbms', lbl: 'DBMS' },
        { k: 'aptitude', lbl: 'Aptitude' },
        { k: 'unclassified', lbl: 'Other / Unclassified' }
      ];
      var subTab = uiState.pdfSubTab || 'upload';
      var activeFilter = uiState.pdfActiveFilter || 'all';
      var allItems = uiState.pdfImportItems || [];
      var counts = uiState.pdfCounts || {};
      var summary = uiState.pdfSummaryBySubject || {};

      var filteredList = allItems.filter(function (q) {
        if (activeFilter === 'all') return true;
        if (activeFilter === 'flagged') return q.reviewStatus !== 'valid';
        return q.course === activeFilter;
      });

      var summaryHtml = Object.keys(summary).length
        ? '<div style="display:flex;gap:6px;flex-wrap:wrap;margin:10px 0">' +
          '<button type="button" class="adm-tab' + (activeFilter === 'all' ? ' on' : '') + '" data-pdf-filter="all">All (' + allItems.length + ')</button>' +
          subjOrder.map(function (s) {
            var st = summary[s.k] || { total: 0, valid: 0, duplicate: 0, incomplete: 0, unclassified: 0 };
            if (!st.total) return '';
            return '<button type="button" class="adm-tab' + (activeFilter === s.k ? ' on' : '') + '" data-pdf-filter="' + esc(s.k) + '">' + esc(s.lbl) + ' (' + st.valid + ' valid / ' + st.total + ')</button>';
          }).join('') +
          '<button type="button" class="adm-tab' + (activeFilter === 'flagged' ? ' on' : '') + '" data-pdf-filter="flagged">Flagged / Review (' + allItems.filter(function (x) { return x.reviewStatus !== 'valid'; }).length + ')</button>' +
          '</div>'
        : '';

      var impHtml = allItems.length
        ? '<div class="card" style="margin-top:12px;border-color:var(--lav-bd)" id="adm-pdf-review-box">' +
          '<div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap">' +
          '<div><h3 style="margin:0">Admin Extraction Review Dashboard (' + allItems.length + ' Detected · ' + Number(counts.validCount || 0) + ' Valid · ' + Number(counts.duplicateCount || 0) + ' Duplicates · ' + Number(counts.incompleteCount || 0) + ' Incomplete · ' + Number(counts.unclassifiedCount || 0) + ' Unclassified)</h3>' +
          (uiState.pdfFileName ? '<div style="font-size:12px;color:var(--mu);margin-top:4px">File: <b>' + esc(uiState.pdfFileName) + '</b> · Pages: <b>' + Number(uiState.pdfPageCount || 1) + '</b> · Upload &amp; Extraction: <b>Completed</b></div>' : '') +
          '</div>' +
          '<div style="display:flex;gap:8px;flex-wrap:wrap">' +
          '<button type="button" class="btn o" id="adm-pdf-select-valid">Select All Valid</button>' +
          '<button type="button" class="btn" id="adm-pdf-publish">Approve &amp; Publish Checked</button>' +
          '</div></div>' +
          summaryHtml +
          filteredList.map(function (q) {
            var idx = allItems.indexOf(q);
            var isDup = q.reviewStatus === 'duplicate';
            var isValid = q.reviewStatus === 'valid';
            var badgeCls = isValid ? 'Completed' : (isDup ? 'InProgress' : 'Locked');
            var optsTxt = Array.isArray(q.options) ? q.options.join(' | ') : '';
            var defaultChk = isValid ? ' checked' : '';
            return '<div class="tc" style="margin-top:10px;border-left:4px solid ' + (isValid ? 'var(--ok)' : (isDup ? '#f59e0b' : 'var(--bad)')) + '">' +
              '<div style="display:flex;justify-content:space-between;align-items:center;gap:8px;margin-bottom:6px;flex-wrap:wrap">' +
              '<div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap">' +
              '<input type="checkbox"' + defaultChk + ' data-pdf-chk="' + idx + '"> <b>#' + (idx + 1) + ' (Page ' + Number(q.sourcePage || 1) + (q.sourcePageEnd && q.sourcePageEnd !== q.sourcePage ? ('–' + q.sourcePageEnd) : '') + ')</b>' +
              '<span class="tag ' + badgeCls + '" style="margin:0">' + esc(String(q.reviewStatus || 'valid').toUpperCase()) + '</span>' +
              (q.needsLevelReview ? '<span class="tag" style="margin:0">Level Needs Review</span>' : '') +
              '</div>' +
              '<button type="button" class="btn r" style="padding:3px 9px;font-size:11.5px" data-pdf-remove="' + idx + '">Remove</button>' +
              '</div>' +
              (q.statusReason ? '<div style="font-size:12px;color:var(--mu);margin-bottom:6px">' + esc(q.statusReason) + '</div>' : '') +
              (q.duplicateOf ? '<div class="warn" style="margin-bottom:6px;font-size:12px">Duplicate Warning: Similar to existing <b>' + esc(String(q.duplicateOf.course || '').toUpperCase()) + '</b> question "<b>' + esc(q.duplicateOf.title) + '</b>". <label style="margin-left:8px"><input type="checkbox" data-pdf-allowdup="' + idx + '"' + (q.allowDuplicate ? ' checked' : '') + '> Allow separate variation</label></div>' : '') +
              '<div class="pln-row">' +
              '<input data-pdf-fld="title" data-pdf-idx="' + idx + '" value="' + esc(q.title) + '" placeholder="Title">' +
              '<select data-pdf-fld="course" data-pdf-idx="' + idx + '">' + subjOrder.map(function (s) { return '<option value="' + esc(s.k) + '"' + (q.course === s.k ? ' selected' : '') + '>' + esc(s.lbl) + '</option>'; }).join('') + '</select>' +
              '<input data-pdf-fld="level" data-pdf-idx="' + idx + '" type="number" min="1" max="10" value="' + Number(q.level || 1) + '" style="max-width:80px" title="Level">' +
              '<select data-pdf-fld="difficulty" data-pdf-idx="' + idx + '"><option value="Easy"' + (q.difficulty === 'Easy' ? ' selected' : '') + '>Easy</option><option value="Medium"' + (q.difficulty === 'Medium' ? ' selected' : '') + '>Medium</option><option value="Hard"' + (q.difficulty === 'Hard' ? ' selected' : '') + '>Hard</option></select>' +
              '</div>' +
              '<textarea data-pdf-fld="description" data-pdf-idx="' + idx + '" rows="3" style="width:100%;margin-top:6px;padding:7px;border-radius:8px;border:1px solid var(--bd);background:var(--c2);color:var(--tx);font-family:monospace">' + esc(q.description) + '</textarea>' +
              '<div class="pln-row" style="margin-top:6px">' +
              '<input data-pdf-fld="optionsText" data-pdf-idx="' + idx + '" value="' + esc(optsTxt) + '" placeholder="MCQ Options separated by | (if MCQ)">' +
              '<input data-pdf-fld="correctAnswer" data-pdf-idx="' + idx + '" value="' + esc(q.correctAnswer || '') + '" placeholder="Correct Answer (optional)">' +
              '<input data-pdf-fld="explanation" data-pdf-idx="' + idx + '" value="' + esc(q.explanation || '') + '" placeholder="Explanation (optional)">' +
              '</div>' +
              '<div class="pln-row" style="margin-top:6px">' +
              '<input data-pdf-fld="sampleInput" data-pdf-idx="' + idx + '" value="' + esc(q.sampleInput || '') + '" placeholder="Sample Input">' +
              '<input data-pdf-fld="expectedOutput" data-pdf-idx="' + idx + '" value="' + esc(q.expectedOutput || '') + '" placeholder="Sample Output">' +
              '</div></div>';
          }).join('') +
          '</div>'
        : '';

      var histHtml = '<div style="margin-top:12px">' +
        '<h3 style="margin:0 0 8px">PDF Upload &amp; Import History (' + (uiState.pdfImportHistory || []).length + ')</h3>' +
        ((uiState.pdfImportHistory || []).length
          ? (uiState.pdfImportHistory || []).map(function (b) {
            return '<div class="tc" style="margin-top:8px;display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap">' +
              '<div><b>' + esc(b.fileName || 'uploaded.pdf') + '</b> · ' + Number(b.pageCount || 1) + ' page(s) · ' + esc(fmtNotifTime(b.uploadedAt)) +
              '<div style="font-size:12px;color:var(--mu);margin-top:3px">Detected: <b>' + Number(b.totalDetected || 0) + '</b> · Imported: <b>' + Number(b.importedCount || 0) + '</b> · Skipped: <b>' + Number(b.skippedCount || 0) + '</b> · Duplicates: <b>' + Number(b.duplicateCount || 0) + '</b> · Failed: <b>' + Number(b.failedCount || 0) + '</b></div>' +
              '</div>' +
              '<div style="display:flex;align-items:center;gap:8px"><span class="tag ' + (b.importStatus === 'Approved & Published' ? 'Completed' : 'Unlocked') + '" style="margin:0">' + esc(b.importStatus || 'Pending Review') + '</span>' +
              '<button type="button" class="btn o gvp-xs-btn" data-pdf-load-batch="' + esc(b.batchId) + '">Inspect Batch</button></div>' +
              '</div>';
          }).join('')
          : '<p style="color:var(--mu);font-size:13px">No PDF import batches uploaded yet.</p>') +
        '</div>';

      var cqHtml = (uiState.customQuestions || []).map(function (q) {
        return '<div class="tc" style="margin-top:8px;display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap">' +
          '<div><b>' + esc(q.title) + '</b> <span class="tag Unlocked">' + esc(String(q.course || '').toUpperCase()) + ' L' + Number(q.level || 1) + '</span> <span class="tag">' + esc(q.difficulty || 'Easy') + '</span>' + (q.sourcePdf ? (' <span style="font-size:11.5px;color:var(--mu)">from ' + esc(q.sourcePdf) + ' (p.' + Number(q.sourcePage || 1) + ')</span>') : '') + '</div>' +
          '<button type="button" class="btn r" style="padding:4px 10px;font-size:12px" data-adm-cq-del="' + esc(q.id) + '">Delete</button>' +
          '</div>';
      }).join('');

      return '<div class="card"><h2>Smart PDF Question Extractor &amp; Question Manager</h2>' +
        '<p style="color:var(--mu);font-size:13px;margin:4px 0 10px">Upload a combined mixed-subject PDF containing C, C++, Python, Java, SQL, Linux, DSA, DBMS, or Aptitude questions. The system extracts pages cleanly, classifies subjects automatically, flags duplicates/incomplete items, and awaits your approval.</p>' +
        '<div class="adm-tabs" style="margin:0 0 12px">' +
        '<button type="button" class="adm-tab' + (subTab === 'upload' ? ' on' : '') + '" data-pdf-subtab="upload">Upload &amp; Review</button>' +
        '<button type="button" class="adm-tab' + (subTab === 'history' ? ' on' : '') + '" data-pdf-subtab="history">Import History (' + (uiState.pdfImportHistory || []).length + ')</button>' +
        '</div>' +
        (uiState.pdfMsg ? '<div class="mob-banner" style="margin-bottom:10px">' + esc(uiState.pdfMsg) + '</div>' : '') +
        (subTab === 'history' ? histHtml : (
          '<div class="pln-row">' +
          '<select id="adm-pdf-course" title="Classification Mode"><option value="auto">Auto-Classify Mixed Subjects (Recommended)</option>' + subjOrder.filter(function (x) { return x.k !== 'unclassified'; }).map(function (s) { return '<option value="' + esc(s.k) + '">' + esc(s.lbl) + ' Default</option>'; }).join('') + '</select>' +
          '<input id="adm-pdf-level" type="number" min="1" max="10" value="1" placeholder="Level" title="Default Level">' +
          '<input id="adm-pdf-file" type="file" accept=".pdf,application/pdf">' +
          '<button type="button" class="btn" id="adm-pdf-extract">Extract &amp; Classify PDF</button>' +
          '</div>' +
          '<div id="adm-pdf-progress" style="display:none;margin-top:8px"><div style="font-size:12px;color:var(--lav-tx);margin-bottom:4px" id="adm-pdf-prog-lbl">Extracting pages and classifying subjects...</div><div class="gvp-prog-bar"><div class="gvp-prog-fill" style="width:72%"></div></div></div>' +
          '<textarea id="adm-pdf-raw" rows="3" placeholder="Optional: Paste mixed raw or OCR-extracted question text here..." style="width:100%;margin-top:8px;padding:8px;border-radius:8px;border:1px solid var(--bd);background:var(--c2);color:var(--tx);font:inherit">' + esc(uiState.pdfRawPreview || '') + '</textarea>' +
          impHtml +
          '<h3 style="margin:16px 0 6px">Add Single Custom Question</h3>' +
          '<div class="pln-row">' +
          '<input id="adm-cq-title" placeholder="Question Title">' +
          '<select id="adm-cq-course">' + subjOrder.filter(function (x) { return x.k !== 'unclassified'; }).map(function (s) { return '<option value="' + esc(s.k) + '">' + esc(s.lbl) + '</option>'; }).join('') + '</select>' +
          '<select id="adm-cq-diff"><option value="Easy">Easy</option><option value="Medium">Medium</option><option value="Hard">Hard</option></select>' +
          '</div>' +
          '<textarea id="adm-cq-desc" rows="2" placeholder="Problem statement..." style="width:100%;margin-top:6px;padding:8px;border-radius:8px;border:1px solid var(--bd);background:var(--c2);color:var(--tx);font:inherit"></textarea>' +
          '<div class="pln-row" style="margin-top:6px">' +
          '<input id="adm-cq-in" placeholder="Sample Input">' +
          '<input id="adm-cq-out" placeholder="Expected Output">' +
          '<button type="button" class="btn" id="adm-cq-add">+ Add Question</button>' +
          '</div>' +
          '<h3 style="margin:16px 0 6px">Published Custom Questions (' + (uiState.customQuestions || []).length + ')</h3>' +
          (cqHtml || '<p style="color:var(--mu);font-size:13px">No custom questions published yet.</p>')
        )) +
        '</div>';
    }
    return '';
  }

  async function loadAdminExtras(admFetch) {
    try {
      var r1 = await admFetch('/api/admin/announcements');
      var d1 = await r1.json().catch(function () { return {}; });
      if (d1 && d1.ok) uiState.annAdminItems = d1.announcements || [];
    } catch (_) { }
    try {
      var r2 = await admFetch('/api/admin/feedback');
      var d2 = await r2.json().catch(function () { return {}; });
      if (d2 && d2.ok) uiState.fbAdminItems = d2.items || [];
    } catch (_) { }
    try {
      var r3 = await admFetch('/api/admin/questions');
      var d3 = await r3.json().catch(function () { return {}; });
      if (d3 && d3.ok) uiState.customQuestions = d3.questions || [];
    } catch (_) { }
    try {
      var r4 = await admFetch('/api/admin/pdf-import/history');
      var d4 = await r4.json().catch(function () { return {}; });
      if (d4 && d4.ok) uiState.pdfImportHistory = d4.history || [];
    } catch (_) { }
  }

  function wireAdminExtraHandlers(admFetch, rerender) {
    var escHtml = function (s) {
      return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) {
        return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]);
      });
    };
    var sendNotifBtn = document.getElementById('adm-notif-send');
    if (sendNotifBtn) sendNotifBtn.onclick = async function () {
      var target = ((document.getElementById('adm-notif-target') || {}).value || 'all').trim();
      var title = ((document.getElementById('adm-notif-title') || {}).value || '').trim();
      var bodyTxt = ((document.getElementById('adm-notif-body') || {}).value || '').trim();
      var msgEl = document.getElementById('adm-notif-msg');
      sendNotifBtn.disabled = true;
      var r = await admFetch('/api/admin/notifications', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ targetUid: target || 'all', title: title, body: bodyTxt })
      });
      var d = await r.json().catch(function () { return {}; });
      sendNotifBtn.disabled = false;
      if (r.ok && d.ok) {
        if (document.getElementById('adm-notif-title')) document.getElementById('adm-notif-title').value = '';
        if (document.getElementById('adm-notif-body')) document.getElementById('adm-notif-body').value = '';
        if (msgEl) msgEl.innerHTML = '<div class="mob-banner" style="margin-bottom:8px">' + escHtml(d.message || 'Notification sent ✓') + '</div>';
      } else {
        if (msgEl) msgEl.innerHTML = '<div class="warn" style="margin-bottom:8px">' + escHtml((d && d.err) || 'Failed to send notification.') + '</div>';
      }
    };

    var pubBtn = document.getElementById('adm-ann-pub');
    if (pubBtn) pubBtn.onclick = async function () {
      var title = ((document.getElementById('adm-ann-title') || {}).value || '').trim();
      var message = ((document.getElementById('adm-ann-body') || {}).value || '').trim();
      var r = await admFetch('/api/admin/announcements', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ title: title, message: message, active: true })
      });
      var d = await r.json().catch(function () { return {}; });
      if (r.ok && d.ok) {
        uiState.annAdminItems = d.announcements || [];
        uiState.announcements = (d.announcements || []).filter(function (x) { return x.active; });
        rerender();
      } else {
        var m = document.getElementById('adm-ann-msg');
        if (m) m.innerHTML = '<div class="warn">' + ((d && d.err) || 'Failed to publish.') + '</div>';
      }
    };

    document.querySelectorAll('[data-ann-toggle]').forEach(function (b) {
      b.onclick = async function () {
        var item = (uiState.annAdminItems || []).find(function (x) { return x.id === b.dataset.annToggle; });
        if (!item) return;
        var r = await admFetch('/api/admin/announcements', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ id: item.id, title: item.title, message: item.message, active: b.dataset.annAct === '1' })
        });
        var d = await r.json().catch(function () { return {}; });
        if (r.ok && d.ok) { uiState.annAdminItems = d.announcements || []; rerender(); }
      };
    });

    document.querySelectorAll('[data-ann-del]').forEach(function (b) {
      b.onclick = async function () {
        var r = await admFetch('/api/admin/announcements', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ action: 'delete', id: b.dataset.annDel })
        });
        var d = await r.json().catch(function () { return {}; });
        if (r.ok && d.ok) { uiState.annAdminItems = d.announcements || []; rerender(); }
      };
    });

    document.querySelectorAll('[data-adm-fb-save]').forEach(function (b) {
      b.onclick = async function () {
        var id = b.dataset.admFbSave;
        var rep = (document.getElementById('adm-fb-rep-' + id) || {}).value || '';
        var st = (document.getElementById('adm-fb-st-' + id) || {}).value || 'In Review';
        var r = await admFetch('/api/admin/feedback/reply', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ id: id, status: st, adminReply: rep })
        });
        var d = await r.json().catch(function () { return {}; });
        if (r.ok && d.ok) { uiState.fbAdminItems = d.items || []; rerender(); }
      };
    });

    document.querySelectorAll('[data-pdf-subtab]').forEach(function (b) {
      b.onclick = function () {
        uiState.pdfSubTab = b.dataset.pdfSubtab || 'upload';
        rerender();
      };
    });
    document.querySelectorAll('[data-pdf-filter]').forEach(function (b) {
      b.onclick = function () {
        uiState.pdfActiveFilter = b.dataset.pdfFilter || 'all';
        rerender();
      };
    });
    document.querySelectorAll('[data-pdf-remove]').forEach(function (b) {
      b.onclick = function () {
        var idx = Number(b.dataset.pdfRemove);
        if (idx >= 0 && idx < (uiState.pdfImportItems || []).length) {
          uiState.pdfImportItems.splice(idx, 1);
          rerender();
        }
      };
    });
    document.querySelectorAll('[data-pdf-load-batch]').forEach(function (b) {
      b.onclick = async function () {
        var bid = b.dataset.pdfLoadBatch;
        var r = await admFetch('/api/admin/pdf-import/batch?id=' + encodeURIComponent(bid));
        var d = await r.json().catch(function () { return {}; });
        if (r.ok && d.ok && d.batch) {
          uiState.pdfSubTab = 'upload';
          uiState.pdfBatchId = d.batch.batchId;
          uiState.pdfFileName = d.batch.fileName || '';
          uiState.pdfPageCount = d.batch.pageCount || 1;
          uiState.pdfCounts = d.batch.counts || {};
          uiState.pdfSummaryBySubject = d.batch.summaryBySubject || {};
          uiState.pdfImportItems = d.batch.items || [];
          uiState.pdfActiveFilter = 'all';
          uiState.pdfMsg = 'Loaded import report for "' + (d.batch.fileName || bid) + '".';
          rerender();
        }
      };
    });

    var extBtn = document.getElementById('adm-pdf-extract');
    if (extBtn) extBtn.onclick = async function () {
      var fileInp = document.getElementById('adm-pdf-file');
      var rawTxt = ((document.getElementById('adm-pdf-raw') || {}).value || '').trim();
      var course = (document.getElementById('adm-pdf-course') || {}).value || 'auto';
      var level = Number((document.getElementById('adm-pdf-level') || {}).value || 1) || 1;
      var payload = { course: course, defaultCourse: course, level: level, rawText: rawTxt, fileName: 'pasted-questions.txt' };
      var progEl = document.getElementById('adm-pdf-progress');
      if (progEl) progEl.style.display = 'block';
      if (fileInp && fileInp.files && fileInp.files[0]) {
        payload.fileName = fileInp.files[0].name || 'uploaded.pdf';
        payload.pdfBase64 = await new Promise(function (resolve, reject) {
          var rd = new FileReader();
          rd.onload = function () { resolve(String(rd.result || '')); };
          rd.onerror = function () { reject(new Error('Failed reading PDF file.')); };
          rd.readAsDataURL(fileInp.files[0]);
        });
      }
      extBtn.disabled = true;
      var r = await admFetch('/api/admin/pdf-import', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });
      var d = await r.json().catch(function () { return {}; });
      extBtn.disabled = false;
      if (progEl) progEl.style.display = 'none';
      uiState.pdfRawPreview = d.rawTextPreview || d.rawText || rawTxt;
      if (r.ok && d.ok) {
        uiState.pdfBatchId = d.batchId || '';
        uiState.pdfFileName = d.fileName || payload.fileName;
        uiState.pdfPageCount = Number(d.pageCount || 1);
        uiState.pdfCounts = d.counts || {};
        uiState.pdfSummaryBySubject = d.summaryBySubject || {};
        uiState.pdfImportItems = d.questions || [];
        uiState.pdfActiveFilter = 'all';
        if (d.importRecord) uiState.pdfImportHistory = [d.importRecord].concat((uiState.pdfImportHistory || []).filter(function (x) { return x.batchId !== d.importRecord.batchId; }));
        uiState.pdfMsg = 'Extracted ' + uiState.pdfImportItems.length + ' question(s) across ' + uiState.pdfPageCount + ' page(s) via ' + (d.extractionMethod || 'parser') + '. Review and approve below before publishing.';
      } else {
        uiState.pdfImportItems = [];
        uiState.pdfMsg = (d && d.err) || 'Extraction failed.';
      }
      rerender();
    };

    var selValidBtn = document.getElementById('adm-pdf-select-valid');
    if (selValidBtn) selValidBtn.onclick = function () {
      (uiState.pdfImportItems || []).forEach(function (q, idx) {
        var chk = document.querySelector('[data-pdf-chk="' + idx + '"]');
        if (chk) chk.checked = (q.reviewStatus === 'valid');
      });
    };

    var pubPdfBtn = document.getElementById('adm-pdf-publish');
    if (pubPdfBtn) pubPdfBtn.onclick = async function () {
      var selected = [];
      (uiState.pdfImportItems || []).forEach(function (q, idx) {
        var chk = document.querySelector('[data-pdf-chk="' + idx + '"]');
        if (chk && !chk.checked) return;
        var clone = Object.assign({}, q);
        document.querySelectorAll('[data-pdf-idx="' + idx + '"]').forEach(function (el) {
          if (el.dataset.pdfFld === 'optionsText') {
            clone.options = String(el.value || '').split('|').map(function (x) { return x.trim(); }).filter(Boolean);
          } else if (el.dataset.pdfFld === 'level') {
            clone.level = Number(el.value || 1) || 1;
          } else {
            clone[el.dataset.pdfFld] = el.value;
          }
        });
        var allowDupChk = document.querySelector('[data-pdf-allowdup="' + idx + '"]');
        if (allowDupChk && allowDupChk.checked) clone.allowDuplicate = true;
        clone.hiddenTests = (clone.sampleInput && clone.expectedOutput) ? [{ input: clone.sampleInput, output: clone.expectedOutput }] : [];
        selected.push(clone);
      });
      if (!selected.length) return;
      pubPdfBtn.disabled = true;
      var r = await admFetch('/api/admin/pdf-import/approve', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ batchId: uiState.pdfBatchId, fileName: uiState.pdfFileName, items: selected })
      });
      var d = await r.json().catch(function () { return {}; });
      pubPdfBtn.disabled = false;
      if (r.ok && d.ok) {
        uiState.customQuestions = d.questions || [];
        uiState.pdfImportItems = [];
        uiState.pdfSummaryBySubject = null;
        uiState.pdfCounts = null;
        uiState.pdfRawPreview = '';
        if (d.importRecord) {
          uiState.pdfImportHistory = (uiState.pdfImportHistory || []).map(function (b) { return b.batchId === d.importRecord.batchId ? d.importRecord : b; });
        }
        uiState.pdfMsg = 'Approved & published ' + Number(d.savedCount || 0) + ' question(s)' +
          ((d.skippedDuplicates && d.skippedDuplicates.length) ? (', skipped ' + d.skippedDuplicates.length + ' duplicate(s)') : '') +
          ((d.failedItems && d.failedItems.length) ? (', ' + d.failedItems.length + ' failed validation') : '') + '.';
        rerender();
      } else {
        uiState.pdfMsg = (d && d.err) || 'Publish failed.';
        rerender();
      }
    };

    var addCq = document.getElementById('adm-cq-add');
    if (addCq) addCq.onclick = async function () {
      var title = ((document.getElementById('adm-cq-title') || {}).value || '').trim();
      var course = (document.getElementById('adm-cq-course') || {}).value || 'c';
      var difficulty = (document.getElementById('adm-cq-diff') || {}).value || 'Easy';
      var description = ((document.getElementById('adm-cq-desc') || {}).value || '').trim();
      var sampleInput = (document.getElementById('adm-cq-in') || {}).value || '';
      var expectedOutput = (document.getElementById('adm-cq-out') || {}).value || '';
      var r = await admFetch('/api/admin/questions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title: title,
          course: course,
          level: 1,
          difficulty: difficulty,
          description: description,
          sampleInput: sampleInput,
          expectedOutput: expectedOutput,
          hiddenTests: sampleInput && expectedOutput ? [{ input: sampleInput, output: expectedOutput }] : []
        })
      });
      var d = await r.json().catch(function () { return {}; });
      if (r.ok && d.ok) {
        uiState.customQuestions = d.questions || [];
        uiState.pdfMsg = 'Added custom question "' + title + '".';
        rerender();
      } else {
        uiState.pdfMsg = (d && d.err) || 'Failed to add question.';
        rerender();
      }
    };

    document.querySelectorAll('[data-adm-cq-del]').forEach(function (b) {
      b.onclick = async function () {
        var r = await admFetch('/api/admin/questions/delete', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ id: b.dataset.admCqDel })
        });
        var d = await r.json().catch(function () { return {}; });
        if (r.ok && d.ok) { uiState.customQuestions = d.questions || []; rerender(); }
      };
    });
  }

  // ===== Learning Engagement Engine (Offline-First LocalStorage) =====
  var learnStorageKey = function (uid) {
    return 'ws_learn_meta_' + String(uid || 'guest').trim().toLowerCase();
  };
  function loadLearnMeta(uid) {
    var def = { weak: {}, bookmarks: [], lastActivity: null };
    try {
      var raw = localStorage.getItem(learnStorageKey(uid));
      if (!raw) return def;
      var parsed = JSON.parse(raw);
      return Object.assign(def, parsed && typeof parsed === 'object' ? parsed : {});
    } catch (_) {
      return def;
    }
  }
  function saveLearnMeta(uid, meta) {
    try {
      localStorage.setItem(learnStorageKey(uid), JSON.stringify(meta));
    } catch (_) { }
  }
  function todayIstKey() {
    try {
      return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(new Date());
    } catch (_) {
      return new Date().toISOString().slice(0, 10);
    }
  }
  function recordActivity(uid, info) {
    var m = loadLearnMeta(uid);
    if (info && typeof info === 'object') {
      m.lastActivity = Object.assign({ updatedAt: Date.now() }, info);
      saveLearnMeta(uid, m);
    }
    return m;
  }
  function recordWeakTopic(uid, key, title, courseKey) {
    var m = loadLearnMeta(uid);
    m.weak = m.weak || {};
    var prev = m.weak[key] || { key: key, title: title || key, course: courseKey || 'c2', fails: 0, lastAt: 0 };
    prev.fails = Number(prev.fails || 0) + 1;
    prev.lastAt = Date.now();
    m.weak[key] = prev;
    saveLearnMeta(uid, m);
    return prev;
  }
  function clearWeakTopic(uid, key) {
    var m = loadLearnMeta(uid);
    if (m.weak && m.weak[key]) {
      delete m.weak[key];
      saveLearnMeta(uid, m);
    }
  }
  function toggleBookmark(uid, item) {
    var m = loadLearnMeta(uid);
    m.bookmarks = Array.isArray(m.bookmarks) ? m.bookmarks : [];
    var idx = m.bookmarks.findIndex(function (b) { return b && b.id === item.id; });
    var added = false;
    if (idx >= 0) {
      m.bookmarks.splice(idx, 1);
    } else {
      m.bookmarks.unshift(Object.assign({ savedAt: Date.now() }, item));
      if (m.bookmarks.length > 40) m.bookmarks.length = 40;
      added = true;
    }
    saveLearnMeta(uid, m);
    playSound(added ? 'save' : 'click');
    return added;
  }
  function isBookmarked(uid, id) {
    var m = loadLearnMeta(uid);
    return (m.bookmarks || []).some(function (b) { return b && b.id === id; });
  }
  function openProgressCertificate(studentName, courseTitle, completedLabel) {
    if (typeof window === 'undefined') return;
    var w = window.open('', '_blank', 'width=860,height=640');
    if (!w) return;
    var safeName = String(studentName || 'Student').replace(/[<>&"]/g, '');
    var safeCourse = String(courseTitle || 'Engineering Track').replace(/[<>&"]/g, '');
    var safeDate = todayIstKey();
    w.document.write(
      '<!DOCTYPE html><html><head><title>WS Portal Certificate</title><style>' +
      'body{margin:0;padding:32px;font-family:Segoe UI,Arial,sans-serif;background:#070a14;color:#f8fafc;display:flex;justify-content:center;align-items:center;min-height:100vh}' +
      '.cert{max-width:740px;width:100%;padding:42px;border-radius:18px;border:2px solid #00e5ff;background:linear-gradient(135deg,#0d1222,#141c33);box-shadow:0 0 40px rgba(0,229,255,.22);text-align:center}' +
      'h1{margin:8px 0;font-size:32px;color:#00e5ff}.nm{font-size:28px;font-weight:800;margin:18px 0;color:#fff}.cr{font-size:20px;color:#a855f7;font-weight:700}' +
      '.btn{margin-top:24px;padding:10px 20px;border-radius:10px;border:0;background:#00e5ff;color:#070a14;font-weight:800;cursor:pointer}' +
      '@media print{.btn{display:none}body{background:#fff;color:#0f172a}.cert{background:#fff;color:#0f172a;border-color:#2563eb;box-shadow:none}h1,.cr,.nm{color:#0f172a}}' +
      '</style></head><body><div class="cert">' +
      '<div style="letter-spacing:.14em;font-size:12px;color:#94a3b8;text-transform:uppercase">Way to Success Portal (WS Portal)</div>' +
      '<h1>Certificate of Completion</h1>' +
      '<p>This certifies that</p><div class="nm">' + safeName + '</div>' +
      '<p>has successfully completed</p><div class="cr">' + safeCourse + '</div>' +
      '<p style="color:#94a3b8;margin-top:16px">' + String(completedLabel || '100% Track Completed') + ' · Date: ' + safeDate + '</p>' +
      '<button class="btn" onclick="window.print()">Print / Save as PDF</button>' +
      '</div></body></html>'
    );
    w.document.close();
  }

  function shakeEl(el) {
    if (!el || isReducedMotionActive()) return;
    el.classList.remove('ws-shake');
    void el.offsetWidth;
    el.classList.add('ws-shake');
    setTimeout(function () { if (el) el.classList.remove('ws-shake'); }, 300);
  }
  function countUp(el, target, suffix, fromVal) {
    if (!el) return;
    var to = Number(target || 0);
    var from = Number(fromVal != null ? fromVal : (el.dataset && el.dataset.prevVal != null ? el.dataset.prevVal : 0));
    if (el.dataset) el.dataset.prevVal = String(to);
    var sfx = suffix || '';
    if (isReducedMotionActive() || loadUiPrefs().visualEffects === false || to === from) {
      el.textContent = String(to) + sfx;
      return;
    }
    var start = performance.now();
    var dur = 320;
    var step = function (now) {
      var t = Math.min(1, (now - start) / dur);
      var eased = 1 - Math.pow(1 - t, 3);
      el.textContent = String(Math.round(from + (to - from) * eased)) + sfx;
      if (t < 1) requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  }

  function renderStudentSettingsScreen(ctx) {
    var app = document.getElementById('app');
    if (!app) return;
    var esc = ctx.esc;
    var prefs = applyUiPrefs(loadUiPrefs());
    var curTheme = ctx.getTheme ? ctx.getTheme() : 'dark';
    var curComfort = ctx.getComfortMode ? ctx.getComfortMode() : 'off';
    var activeAppearance = curComfort !== 'off' ? 'comfort' : (curTheme === 'light' ? 'light' : 'dark');
    var sum = ctx.progressSummary || {};
    var volPct = Math.round(getSoundVolume() * 100);
    var lastAct = loadLearnMeta(ctx.uid || '').lastActivity;

    var toggleRow = function (id, label, desc, on) {
      return '<div class="ws-ss-toggle-row">' +
        '<div><b>' + esc(label) + '</b><div style="font-size:12.5px;color:var(--mu)">' + esc(desc) + '</div></div>' +
        '<button type="button" class="btn ' + (on ? '' : 'o') + ' gvp-xs-btn" id="' + id + '" aria-pressed="' + (on ? 'true' : 'false') + '">' + (on ? 'ON' : 'OFF') + '</button>' +
        '</div>';
    };

    app.innerHTML = ctx.topbar('') +
      '<div class="wrap gvp-fade-in ws-ss-grid">' +
      '<div class="apt-head"><button type="button" class="btn o" id="ss-back">← Home</button></div>' +

      // A. Appearance Settings
      '<div class="card">' +
      '<h2 style="margin:0 0 4px">A. Appearance Settings</h2>' +
      '<p style="margin:0;color:var(--mu);font-size:13px">Choose your preferred visual theme. Changes apply immediately and persist across logins.</p>' +
      '<div class="ws-ss-themes">' +
      '<button type="button" class="ws-ss-theme-card' + (activeAppearance === 'dark' ? ' on' : '') + '" data-ss-theme="dark">' +
      '<div class="ws-ss-preview" style="background:#070a14"><span style="width:10px;height:10px;border-radius:50%;background:#00e5ff"></span><span style="width:10px;height:10px;border-radius:50%;background:#a855f7"></span><span style="font-size:11px;color:#f8fafc">Dark Neon</span></div>' +
      '<b>Dark Mode ' + (activeAppearance === 'dark' ? '✓' : '') + '</b><span style="font-size:12px;color:var(--mu)">High-contrast dark studio surfaces</span></button>' +
      '<button type="button" class="ws-ss-theme-card' + (activeAppearance === 'light' ? ' on' : '') + '" data-ss-theme="light">' +
      '<div class="ws-ss-preview" style="background:#dbe3ee"><span style="width:10px;height:10px;border-radius:50%;background:#2563eb"></span><span style="width:10px;height:10px;border-radius:50%;background:#0284c7"></span><span style="font-size:11px;color:#0f172a">Soft Light</span></div>' +
      '<b>Light Mode ' + (activeAppearance === 'light' ? '✓' : '') + '</b><span style="font-size:12px;color:var(--mu)">Balanced slate daylight surface</span></button>' +
      '<button type="button" class="ws-ss-theme-card' + (activeAppearance === 'comfort' ? ' on' : '') + '" data-ss-theme="comfort">' +
      '<div class="ws-ss-preview" style="background:#1a1e2e"><span style="width:10px;height:10px;border-radius:50%;background:#fbbf24"></span><span style="width:10px;height:10px;border-radius:50%;background:#38bdf8"></span><span style="font-size:11px;color:#e2e8f0">Eye Comfort</span></div>' +
      '<b>Eye Comfort Mode ' + (activeAppearance === 'comfort' ? '✓' : '') + '</b><span style="font-size:12px;color:var(--mu)">Warm low-glare reading filter</span></button>' +
      '</div></div>' +

      // B. Interface Preferences
      '<div class="card">' +
      '<h2 style="margin:0 0 6px">B. Interface Preferences</h2>' +
      toggleRow('ss-pref-anim', 'Animations', 'Smooth page fades, card hover lifts, and UI transitions', prefs.animations !== false) +
      toggleRow('ss-pref-sound', 'Sound Effects', 'Interactive audio feedback for buttons, runs, and submissions', prefs.soundEffects !== false) +
      toggleRow('ss-pref-notif', 'Notifications', 'Show unread notification indicator and badge alerts in topbar', prefs.notificationsEnabled !== false) +
      toggleRow('ss-pref-notifsound', 'Notification Sounds', 'Audio chime when new messages or announcements arrive', prefs.notificationSounds !== false) +
      toggleRow('ss-pref-bgm', 'Ambient Intro BGM', 'Soft background synth during the WS cinematic intro', isBgmEnabled()) +
      toggleRow('ss-pref-welcome', 'Welcome Message', 'Show 5-second personalized welcome banner after sign-in', prefs.welcomeMessage !== false) +
      toggleRow('ss-pref-redmot', 'Reduced Motion', 'Minimize motion and disable animations', prefs.reducedMotion === true) +
      toggleRow('ss-pref-vfx', 'Optional Visual Effects', 'Count-up metrics and output reveal transitions', prefs.visualEffects !== false) +
      '</div>' +

      // C. Profile Section
      '<div class="card" id="ss-profile-card">' +
      '<h2 style="margin:0 0 6px">C. Profile Section</h2>' +
      '<p style="margin:0;color:var(--mu);font-size:13px">Verified account details from your institutional sign-in (read-only).</p>' +
      '<div class="ws-ss-kv">' +
      '<div class="ws-ss-kv-item"><div style="font-size:11.5px;color:var(--mu)">Student Name</div><b id="ss-prof-name">' + esc(ctx.userName || 'Student') + '</b><div style="display:flex;gap:6px;margin-top:6px;align-items:center"><input id="ss-disp-name-inp" type="text" maxlength="40" value="' + esc(ctx.userName || 'Student') + '" aria-label="Display Name" style="flex:1;min-width:120px;padding:6px 10px;border-radius:8px;border:1px solid var(--bd);background:var(--c1);color:var(--tx);font-weight:700"><button type="button" class="btn gvp-xs-btn" id="ss-disp-name-save">Save</button></div><div id="ss-disp-name-msg" style="font-size:11.5px;color:var(--ok);margin-top:4px"></div></div>' +
      '<div class="ws-ss-kv-item"><div style="font-size:11.5px;color:var(--mu)">Registered Email</div><b id="ss-prof-email">' + esc(ctx.userEmail || 'Not available') + '</b></div>' +
      '<div class="ws-ss-kv-item"><div style="font-size:11.5px;color:var(--mu)">Account Status</div><b>Active · Verified Student</b></div>' +
      '<div class="ws-ss-kv-item"><div style="font-size:11.5px;color:var(--mu)">Login Information</div><b>Google Sign-In (Persistent Session)</b></div>' +
      '</div></div>' +

      // D. Learning & Progress Section
      '<div class="card" id="ss-progress-card">' +
      '<div class="gvp-bar-between" style="flex-wrap:wrap;gap:8px"><h2 style="margin:0">D. Learning &amp; Progress</h2><button type="button" class="btn o gvp-xs-btn" id="ss-open-myprog">Open Full My Progress →</button></div>' +
      '<div class="ws-ss-kv">' +
      '<div class="ws-ss-kv-item"><div style="font-size:11.5px;color:var(--mu)">Completed Courses</div><b id="ss-stat-courses">' + Number(sum.completedCourses || 0) + ' / 8</b></div>' +
      '<div class="ws-ss-kv-item"><div style="font-size:11.5px;color:var(--mu)">Completed Sets / Levels</div><b id="ss-stat-levels">' + Number(sum.completedSets || 0) + ' / ' + Number(sum.totalSets || 0) + '</b></div>' +
      '<div class="ws-ss-kv-item"><div style="font-size:11.5px;color:var(--mu)">Overall Learning Progress</div><b id="ss-stat-pct">' + Number(sum.overallPct || 0) + '%</b></div>' +
      '<div class="ws-ss-kv-item"><div style="font-size:11.5px;color:var(--mu)">Saved Programs (Code Library)</div><b id="ss-stat-lib">' + Number(sum.savedPrograms || 0) + ' Cloud Snippets</b></div>' +
      '<div class="ws-ss-kv-item"><div style="font-size:11.5px;color:var(--mu)">Recent Learning Activity</div><b>' + esc((lastAct && lastAct.label) || 'No recent activity yet') + '</b></div>' +
      '</div></div>' +

      // E. Application Preferences
      '<div class="card">' +
      '<h2 style="margin:0 0 6px">E. Application Preferences</h2>' +
      '<div class="ws-ss-kv">' +
      '<div class="ws-ss-kv-item"><div style="font-size:11.5px;color:var(--mu)">PWA Installation Status</div><b>' + (ctx.isStandalone ? 'Installed (Standalone App)' : 'Browser Mode') + '</b>' + (ctx.canInstall ? '<div style="margin-top:6px"><button type="button" class="btn o gvp-xs-btn" id="ss-install-pwa">Install WS Portal</button></div>' : '') + '<div style="font-size:11.5px;color:var(--mu);margin-top:6px">Pin to Desktop / App via Edge (⋯ → Apps → Install) or Chrome (⊕ Install).</div></div>' +
      '<div class="ws-ss-kv-item"><div style="font-size:11.5px;color:var(--mu)">Sound Volume (<span id="ss-vol-lbl">' + volPct + '%</span>)</div><div style="display:flex;gap:8px;align-items:center;margin-top:6px"><input id="ss-vol-slider" type="range" min="5" max="100" value="' + volPct + '" style="flex:1"><button type="button" class="btn o gvp-xs-btn" id="ss-test-snd">Test</button></div></div>' +
      '<div class="ws-ss-kv-item"><div style="font-size:11.5px;color:var(--mu)">Notifications</div><b>In-App Notification Bell (' + Number(uiState.unreadCount || 0) + ' unread)</b><div style="margin-top:6px"><button type="button" class="btn o gvp-xs-btn" id="ss-open-contact">Contact Admin</button></div></div>' +
      '</div></div>' +
      '</div>' + ctx.foot;

    ctx.wireTop();
    var bk = document.getElementById('ss-back');
    if (bk) bk.onclick = function () { ctx.go('home'); };
    app.querySelectorAll('[data-ss-theme]').forEach(function (b) {
      b.onclick = function () {
        var mode = b.dataset.ssTheme;
        if (mode === 'comfort') {
          if (ctx.setComfortMode) ctx.setComfortMode('soft');
        } else {
          if (ctx.setComfortMode) ctx.setComfortMode('off');
          if (ctx.applyTheme) ctx.applyTheme(mode);
        }
        renderStudentSettingsScreen(ctx);
      };
    });
    var bindToggle = function (elId, key) {
      var el = document.getElementById(elId);
      if (!el) return;
      el.onclick = function () {
        var cur = loadUiPrefs();
        var nextPatch = {};
        nextPatch[key] = !cur[key];
        saveUiPrefs(nextPatch);
        renderStudentSettingsScreen(ctx);
      };
    };
    bindToggle('ss-pref-anim', 'animations');
    bindToggle('ss-pref-sound', 'soundEffects');
    bindToggle('ss-pref-notif', 'notificationsEnabled');
    bindToggle('ss-pref-notifsound', 'notificationSounds');
    var bgmBtn = document.getElementById('ss-pref-bgm');
    if (bgmBtn) bgmBtn.onclick = function () { setBgmEnabled(!isBgmEnabled()); renderStudentSettingsScreen(ctx); };
    bindToggle('ss-pref-welcome', 'welcomeMessage');
    bindToggle('ss-pref-redmot', 'reducedMotion');
    bindToggle('ss-pref-vfx', 'visualEffects');

    var mpBtn = document.getElementById('ss-open-myprog');
    if (mpBtn) mpBtn.onclick = function () { ctx.go('myprogress'); };
    var dnSave = document.getElementById('ss-disp-name-save');
    if (dnSave) dnSave.onclick = async function () {
      var inp = document.getElementById('ss-disp-name-inp');
      var msgEl = document.getElementById('ss-disp-name-msg');
      var raw = String((inp && inp.value) || '').replace(/\s+/g, ' ').trim();
      if (!raw || raw.length < 2 || raw.length > 40 || /[<>`"'\\/\x00-\x1F\x7F]/.test(raw)) {
        if (msgEl) { msgEl.style.color = 'var(--bad)'; msgEl.textContent = 'Display name must be 2–40 safe characters.'; }
        return;
      }
      dnSave.disabled = true;
      try {
        if (ctx.authFetch) {
          var pr = await ctx.authFetch('/api/auth/profile', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ displayName: raw })
          });
          var pd = await pr.json().catch(function () { return {}; });
          if (!pr.ok || !pd.ok) {
            if (msgEl) { msgEl.style.color = 'var(--bad)'; msgEl.textContent = pd.err || 'Unable to save display name.'; }
            dnSave.disabled = false;
            return;
          }
          raw = (pd.user && pd.user.displayName) || raw;
        }
        try { if (ctx.uid) localStorage.setItem('ws_display_name_' + ctx.uid, raw); } catch (_) { }
        if (ctx.setUserName) ctx.setUserName(raw);
        var pn = document.getElementById('ss-prof-name');
        if (pn) pn.textContent = raw;
        if (msgEl) { msgEl.style.color = 'var(--ok)'; msgEl.textContent = 'Display name updated to ' + raw + '.'; }
      } catch (_) {
        if (msgEl) { msgEl.style.color = 'var(--bad)'; msgEl.textContent = 'Network error saving display name.'; }
      }
      dnSave.disabled = false;
    };
    var ctcBtn = document.getElementById('ss-open-contact');
    if (ctcBtn) ctcBtn.onclick = function () { ctx.go('contact'); };
    var pwaBtn = document.getElementById('ss-install-pwa');
    if (pwaBtn && ctx.triggerInstall) pwaBtn.onclick = ctx.triggerInstall;
    var volInp = document.getElementById('ss-vol-slider');
    if (volInp) {
      volInp.oninput = function () {
        var v = setSoundVolume(Number(volInp.value || 80) / 100);
        var lbl = document.getElementById('ss-vol-lbl');
        if (lbl) lbl.textContent = Math.round(v * 100) + '%';
      };
    }
    var tstBtn = document.getElementById('ss-test-snd');
    if (tstBtn) tstBtn.onclick = function () { playSound('pass'); };
  }

  applyUiPrefs(loadUiPrefs());

  global.GvpUiPrefs = {
    load: loadUiPrefs,
    save: saveUiPrefs,
    apply: applyUiPrefs,
    isReducedMotion: isReducedMotionActive
  };
  global.GvpAnim = {
    shake: shakeEl,
    countUp: countUp
  };

  global.GvpLearnBoost = {
    load: loadLearnMeta,
    recordActivity: recordActivity,
    recordWeakTopic: recordWeakTopic,
    clearWeakTopic: clearWeakTopic,
    toggleBookmark: toggleBookmark,
    isBookmarked: isBookmarked,
    openCertificate: openProgressCertificate
  };

  global.GvpSound = {
    isEnabled: isSoundEnabled,
    setEnabled: setSoundEnabled,
    getVolume: getSoundVolume,
    setVolume: setSoundVolume,
    play: playSound
  };
  global.GvpFullscreen = {
    toggle: toggleFullscreen
  };
  function playCinematicIntro(opts) {
    if (typeof document === 'undefined' || !document.body) return;
    try {
      if (sessionStorage.getItem('ws_intro_seen_v1') === '1') return;
      sessionStorage.setItem('ws_intro_seen_v1', '1');
    } catch (_) { }
    if (isReducedMotionActive() || (opts && opts.skip)) return;
    if (document.getElementById('ws-cinematic-intro')) return;

    var el = document.createElement('div');
    el.id = 'ws-cinematic-intro';
    el.className = 'ws-intro-overlay';
    el.setAttribute('role', 'dialog');
    el.setAttribute('aria-label', 'Way to Success Portal Intro');
    el.innerHTML =
      '<div class="ws-intro-particles" aria-hidden="true"></div>' +
      '<div class="ws-intro-ring-wrap">' +
      '<div class="ws-intro-ring-outer" aria-hidden="true"></div>' +
      '<div class="ws-intro-ring-inner" aria-hidden="true"></div>' +
      '<div class="ws-intro-monogram">WS</div>' +
      '</div>' +
      '<div class="ws-intro-title">WAY TO SUCCESS</div>' +
      '<div class="ws-intro-sub">Learn · Practice · Improve · Achieve</div>' +
      '<div class="ws-intro-controls">' +
      '<button type="button" class="btn o gvp-xs-btn" id="ws-intro-bgm-btn">BGM: ' + (isBgmEnabled() ? 'ON' : 'OFF') + '</button>' +
      '<button type="button" class="btn gvp-xs-btn" id="ws-intro-skip-btn">Enter Portal →</button>' +
      '</div>';
    document.body.appendChild(el);

    var dismissed = false;
    var dismiss = function () {
      if (dismissed) return;
      dismissed = true;
      stopBgm();
      el.classList.add('is-leaving');
      setTimeout(function () { if (el && el.parentNode) el.parentNode.removeChild(el); }, 420);
    };

    if (isBgmEnabled()) {
      var started = startBgm();
      if (!started) {
        var unlockOnce = function () {
          if (!dismissed && isBgmEnabled()) startBgm();
          document.removeEventListener('pointerdown', unlockOnce);
          document.removeEventListener('keydown', unlockOnce);
        };
        document.addEventListener('pointerdown', unlockOnce, { once: true });
        document.addEventListener('keydown', unlockOnce, { once: true });
      }
    }

    var bgmBtn = document.getElementById('ws-intro-bgm-btn');
    if (bgmBtn) bgmBtn.onclick = function () {
      var next = !isBgmEnabled();
      setBgmEnabled(next);
      bgmBtn.textContent = 'BGM: ' + (next ? 'ON' : 'OFF');
      if (next) startBgm();
    };
    var skipBtn = document.getElementById('ws-intro-skip-btn');
    if (skipBtn) skipBtn.onclick = dismiss;
    setTimeout(dismiss, 2200);
  }

  global.GvpWsFeaturesUI = {
    state: uiState,
    refreshNotificationsAndAnnouncements: refreshNotificationsAndAnnouncements,
    renderAnnouncementBarHtml: renderAnnouncementBarHtml,
    wireTopbarExtensions: wireTopbarExtensions,
    renderLinuxTerminalHtml: renderLinuxTerminalHtml,
    wireLinuxTerminal: wireLinuxTerminal,
    renderContactScreen: renderContactScreen,
    renderNotificationsCenterScreen: renderNotificationsCenterScreen,
    renderMyProgressScreen: renderMyProgressScreen,
    renderStudentSettingsScreen: renderStudentSettingsScreen,
    playCinematicIntro: playCinematicIntro,
    renderAdminExtraTab: renderAdminExtraTab,
    loadAdminExtras: loadAdminExtras,
    wireAdminExtraHandlers: wireAdminExtraHandlers
  };
})(typeof window !== 'undefined' ? window : globalThis);

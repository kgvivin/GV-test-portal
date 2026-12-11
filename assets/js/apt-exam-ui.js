(function (global) {
  'use strict';

  var host = null;
  var STYLE_ID = 'gvp-apt-exam-styles';
  var ACTIVE_LEVEL_STORAGE_KEY = 'gvp_apt_exam_cur_level';
  var DEMO_MARKER_KEY = 'gvp_apt_demo_active';

  var state = {
    levelCode: '1A',
    levelMeta: null,
    demoMode: false,
    activeAttempt: null, // { attemptId, level, name, durationMinutes, startedAt, expiresAt, answers, questions }
    curIdx: 0,
    selectedDuration: 25,
    loading: false,
    submitting: false,
    err: '',
    submittedResult: null,
    history: [],
    calcOpen: false,
    calcExpr: '0',
    calcErr: false,
    warn5Shown: false,
    warn1Shown: false,
    timerHandle: null,
    unloadBound: false
  };

  function ensureStyles() {
    if (typeof document === 'undefined' || document.getElementById(STYLE_ID)) return;
    var css = [
      '.gvp-ex-shell{display:grid;grid-template-columns:292px minmax(0,1fr);gap:18px;align-items:start}',
      '.gvp-ex-side{position:sticky;top:14px;background:var(--c1);border:1px solid var(--bd);border-radius:14px;padding:14px}',
      '.gvp-ex-main{background:var(--c1);border:1px solid var(--bd);border-radius:14px;padding:20px;min-width:0}',
      '.gvp-ex-timer{font-size:22px;font-weight:800;font-variant-numeric:tabular-nums;color:var(--lav-tx);letter-spacing:.4px}',
      '.gvp-ex-timer.warn5{color:#f59e0b}',
      '.gvp-ex-timer.warn1{color:#ef4444}',
      '.gvp-ex-stats{display:grid;grid-template-columns:repeat(3,1fr);gap:6px;margin:10px 0}',
      '.gvp-ex-stat{background:var(--c2);border:1px solid var(--bd);border-radius:9px;padding:7px 6px;text-align:center}',
      '.gvp-ex-stat b{display:block;font-size:15px}',
      '.gvp-ex-stat span{font-size:11px;color:var(--mu)}',
      '.gvp-ex-grid{display:grid;grid-template-columns:repeat(5,1fr);gap:6px;margin-top:10px}',
      '.gvp-ex-qbtn{height:34px;border-radius:8px;border:1px solid #cbd5e1;background:#ffffff;color:#0f172a;font:700 12.5px/1 system-ui,sans-serif;cursor:pointer;transition:transform .12s ease,box-shadow .12s ease}',
      '.gvp-ex-qbtn:hover{transform:translateY(-1px)}',
      '.gvp-ex-qbtn.att{background:#dcfce7;color:#166534;border-color:#4ade80}',
      '.gvp-ex-qbtn.cur{background:#8f72ff;color:#ffffff;border-color:#8f72ff;box-shadow:0 0 0 2px rgba(143,114,255,.38)}',
      '.gvp-ex-legend{display:flex;gap:10px;flex-wrap:wrap;font-size:11.5px;color:var(--mu);margin-top:10px}',
      '.gvp-ex-dot{display:inline-block;width:11px;height:11px;border-radius:3px;vertical-align:middle;margin-right:4px;border:1px solid #cbd5e1}',
      '.gvp-ex-dot.cur{background:#8f72ff;border-color:#8f72ff}',
      '.gvp-ex-dot.att{background:#dcfce7;border-color:#4ade80}',
      '.gvp-ex-dot.pen{background:#ffffff;border-color:#cbd5e1}',
      '.gvp-ex-opts{display:grid;gap:10px;margin-top:14px}',
      '.gvp-ex-opt{display:flex;align-items:flex-start;gap:10px;width:100%;text-align:left;padding:12px 14px;border-radius:10px;border:1px solid var(--bd);background:var(--c2);color:var(--tx);font:inherit;cursor:pointer;transition:border-color .15s ease,background-color .15s ease}',
      '.gvp-ex-opt:hover{border-color:var(--lav)}',
      '.gvp-ex-opt.sel{border-color:#8f72ff;background:rgba(143,114,255,.18);box-shadow:0 0 0 1px rgba(143,114,255,.4)}',
      '.gvp-ex-foot{display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap;margin-top:18px;padding-top:14px;border-top:1px solid var(--bd)}',
      '.gvp-ex-endgrp{display:flex;align-items:center;gap:10px;flex-wrap:wrap}',
      '.gvp-ex-calc{margin-top:14px;background:var(--c2);border:1px solid var(--bd);border-radius:12px;padding:12px;max-width:300px;margin-left:auto}',
      '.gvp-ex-cdisp{background:var(--card);border:1px solid var(--bd);border-radius:8px;padding:8px 10px;text-align:right;font:700 18px/1.3 Consolas,monospace;margin-bottom:8px;overflow:auto}',
      '.gvp-ex-cgrid{display:grid;grid-template-columns:repeat(4,1fr);gap:6px}',
      '.gvp-ex-cbtn{padding:10px 6px;border-radius:8px;border:1px solid var(--bd);background:var(--c1);color:var(--tx);font:700 14px/1 system-ui,sans-serif;cursor:pointer}',
      '.gvp-ex-cbtn.op{color:var(--lav-tx)}',
      '.gvp-ex-cbtn.clr{color:#ef4444}',
      '.gvp-ex-cbtn.eq{background:#8f72ff;color:#fff;border-color:#8f72ff}',
      '@media (max-width:899px){.gvp-ex-shell{grid-template-columns:1fr}.gvp-ex-side{position:static;order:2}.gvp-ex-main{order:1}.gvp-ex-calc{max-width:100%}}'
    ].join('\n');
    var st = document.createElement('style');
    st.id = STYLE_ID;
    st.textContent = css;
    document.head.appendChild(st);
  }

  function esc(s) {
    return host && typeof host.esc === 'function'
      ? host.esc(s)
      : String(s == null ? '' : s).replace(/[&<>"]/g, function (c) {
          return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c];
        });
  }

  function apiFetch(url, opts) {
    if (host && typeof host.authFetch === 'function') return host.authFetch(url, opts);
    return fetch(url, Object.assign({ credentials: 'same-origin' }, opts || {}));
  }

  function examFetch(url, opts) {
    if (state.demoMode && host && typeof host.adminFetch === 'function') {
      return host.adminFetch(url, opts);
    }
    return apiFetch(url, opts);
  }

  function saveDemoMarker(active) {
    try {
      if (typeof sessionStorage !== 'undefined') {
        if (active) sessionStorage.setItem(DEMO_MARKER_KEY, '1');
        else sessionStorage.removeItem(DEMO_MARKER_KEY);
      }
    } catch (_) { }
  }

  function getDemoMarker() {
    try {
      return typeof sessionStorage !== 'undefined' && sessionStorage.getItem(DEMO_MARKER_KEY) === '1';
    } catch (_) {
      return false;
    }
  }

  function stopTimer() {
    if (state.timerHandle) {
      clearInterval(state.timerHandle);
      state.timerHandle = null;
    }
  }

  function saveActiveLevelMarker(code) {
    try {
      if (typeof sessionStorage !== 'undefined') {
        if (code) sessionStorage.setItem(ACTIVE_LEVEL_STORAGE_KEY, code);
        else sessionStorage.removeItem(ACTIVE_LEVEL_STORAGE_KEY);
      }
    } catch (_) { }
  }

  function getActiveLevelMarker() {
    try {
      return typeof sessionStorage !== 'undefined' ? (sessionStorage.getItem(ACTIVE_LEVEL_STORAGE_KEY) || '') : '';
    } catch (_) {
      return '';
    }
  }

  function isExamActive() {
    return !!(state.activeAttempt && !state.submittedResult && !state.submitting);
  }

  function bindUnloadWarning() {
    if (typeof window === 'undefined' || state.unloadBound) return;
    state.unloadBound = true;
    window.addEventListener('beforeunload', function (e) {
      if (isExamActive() && typeof host.getView === 'function' && host.getView() === 'aptleveltest') {
        e.preventDefault();
        e.returnValue = 'Your Aptitude examination is in progress. Answers are saved automatically.';
        return e.returnValue;
      }
    });
  }

  function formatDuration(ms) {
    var totalSec = Math.max(0, Math.ceil(Number(ms || 0) / 1000));
    var mins = Math.floor(totalSec / 60);
    var secs = totalSec % 60;
    return String(mins).padStart(2, '0') + ':' + String(secs).padStart(2, '0');
  }

  function formatDateTime(ts) {
    if (!ts) return '—';
    try {
      return new Intl.DateTimeFormat('en-IN', {
        dateStyle: 'medium',
        timeStyle: 'medium',
        hour12: true
      }).format(new Date(ts));
    } catch (_) {
      return new Date(ts).toLocaleString();
    }
  }

  // Safe arithmetic parser (+, -, *, /, %, decimals, parentheses)
  function evalCalcExpression(expr) {
    var clean = String(expr || '').replace(/\s+/g, '');
    if (!clean) return '0';
    if (!/^[0-9+\-*/%.()]+$/.test(clean)) return null;
    // Normalize percentage e.g. 50% -> (50/100)
    clean = clean.replace(/(\d+(?:\.\d+)?)%/g, '($1/100)');
    var pos = 0;
    function parseExpr() {
      var left = parseTerm();
      while (pos < clean.length && (clean[pos] === '+' || clean[pos] === '-')) {
        var op = clean[pos++];
        var right = parseTerm();
        left = op === '+' ? left + right : left - right;
      }
      return left;
    }
    function parseTerm() {
      var left = parseFactor();
      while (pos < clean.length && (clean[pos] === '*' || clean[pos] === '/')) {
        var op = clean[pos++];
        var right = parseFactor();
        if (op === '/' && right === 0) throw new Error('DivZero');
        left = op === '*' ? left * right : left / right;
      }
      return left;
    }
    function parseFactor() {
      if (clean[pos] === '+') { pos++; return parseFactor(); }
      if (clean[pos] === '-') { pos++; return -parseFactor(); }
      if (clean[pos] === '(') {
        pos++;
        var inner = parseExpr();
        if (clean[pos] !== ')') throw new Error('Paren');
        pos++;
        return inner;
      }
      var m = clean.slice(pos).match(/^\d+(?:\.\d+)?/);
      if (!m) throw new Error('Num');
      pos += m[0].length;
      return parseFloat(m[0]);
    }
    try {
      var val = parseExpr();
      if (pos !== clean.length || !Number.isFinite(val)) return null;
      var rounded = Math.round(val * 1e10) / 1e10;
      return String(rounded);
    } catch (_) {
      return null;
    }
  }

  function init(cfg) {
    host = cfg || {};
    ensureStyles();
    bindUnloadWarning();
  }

  function resetState() {
    stopTimer();
    saveActiveLevelMarker('');
    saveDemoMarker(false);
    state.demoMode = false;
    state.activeAttempt = null;
    state.submittedResult = null;
    state.curIdx = 0;
    state.err = '';
    state.loading = false;
    state.submitting = false;
    state.calcOpen = false;
  }

  async function openLevelStart(levelCode) {
    var code = String(levelCode || '1A').trim().toUpperCase();
    state.demoMode = false;
    saveDemoMarker(false);
    state.levelCode = code;
    state.levelMeta = host && typeof host.getLevelMeta === 'function' ? host.getLevelMeta(code) : { code: code, name: 'LEVEL ' + code };
    state.activeAttempt = null;
    state.submittedResult = null;
    state.curIdx = 0;
    state.err = '';
    state.loading = true;
    state.warn5Shown = false;
    state.warn1Shown = false;
    stopTimer();

    if (host && typeof host.go === 'function') host.go('aptleveltest');

    try {
      if (host && typeof host.syncWatchedVideos === 'function') {
        await host.syncWatchedVideos();
      }
      var res = await apiFetch('/api/aptitude/level/exam/active?level=' + encodeURIComponent(code));
      var d = await res.json().catch(function () { return {}; });
      state.loading = false;
      if (!res.ok || !d.ok) {
        state.err = d.err || ('Unable to load ' + code + ' examination status.');
      } else {
        state.history = Array.isArray(d.history) ? d.history : [];
        if (d.levelStatus) state.levelMeta = d.levelStatus;
        if (d.active) {
          if (d.active.expired) {
            // Expired unsubmitted attempt: auto-submit safely on backend
            state.activeAttempt = d.active;
            await submitExam(true);
            return;
          }
          // Existing active attempt found (e.g. after refresh): resume seamlessly!
          state.activeAttempt = d.active;
          saveActiveLevelMarker(code);
        }
      }
    } catch (_) {
      state.loading = false;
      state.err = 'Network error loading Aptitude examination.';
    }
    if (host && typeof host.getView === 'function' && host.getView() === 'aptleveltest') {
      render();
    }
  }

  async function openAdminDemo(opts) {
    var options = opts || {};
    state.demoMode = true;
    state.levelCode = '1I';
    state.levelMeta = { code: '1I', name: 'Level 1I – Clock and Directions' };
    state.activeAttempt = null;
    state.submittedResult = null;
    state.curIdx = 0;
    state.err = '';
    state.loading = true;
    state.warn5Shown = false;
    state.warn1Shown = false;
    stopTimer();
    saveDemoMarker(true);

    if (host && typeof host.go === 'function') host.go('aptleveltest');

    try {
      var res = await examFetch('/api/admin/aptitude/demo');
      var d = await res.json().catch(function () { return {}; });
      state.loading = false;
      if (!res.ok || !d.ok) {
        state.err = d.err || 'Unable to load Admin Aptitude Demo. Unlock Admin Settings first.';
      } else {
        state.selectedDuration = Number(d.durationMinutes) || 25;
        state.history = d.lastResult ? [d.lastResult] : [];
        if (d.activeAttempt) {
          if (d.activeAttempt.expired) {
            state.activeAttempt = d.activeAttempt;
            await submitExam(true);
            return;
          }
          state.activeAttempt = d.activeAttempt;
        } else if (options.autoStart) {
          await beginExamination();
          return;
        }
      }
    } catch (_) {
      state.loading = false;
      state.err = 'Network error loading Admin Aptitude Demo.';
    }
    if (host && typeof host.getView === 'function' && host.getView() === 'aptleveltest') {
      render();
    }
  }

  async function beginExamination() {
    if (state.loading) return;
    state.loading = true;
    state.err = '';
    render();
    try {
      var startUrl = state.demoMode ? '/api/admin/aptitude/demo/start' : '/api/aptitude/level/exam/start';
      var payload = state.demoMode
        ? { durationMinutes: state.selectedDuration, forceNew: true }
        : { level: state.levelCode, durationMinutes: state.selectedDuration };
      var res = await examFetch(startUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });
      var d = await res.json().catch(function () { return {}; });
      state.loading = false;
      if (!res.ok || !d.ok || !d.attempt) {
        state.err = d.err || ('Unable to start examination (HTTP ' + res.status + ').');
        render();
        return;
      }
      state.activeAttempt = Object.assign({}, d.attempt, {
        questions: d.questions || [],
        topics: d.topics || []
      });
      state.curIdx = 0;
      state.submittedResult = null;
      state.warn5Shown = false;
      state.warn1Shown = false;
      if (state.demoMode) saveDemoMarker(true);
      else saveActiveLevelMarker(state.levelCode);
      render();
    } catch (_) {
      state.loading = false;
      state.err = 'Network error starting examination.';
      render();
    }
  }

  async function selectOption(qId, optIdx) {
    if (!state.activeAttempt || state.submitting) return;
    if (!state.activeAttempt.answers) state.activeAttempt.answers = {};
    state.activeAttempt.answers[qId] = optIdx;
    updateQuestionAndGridInPlace();
    try {
      var ansUrl = state.demoMode ? '/api/admin/aptitude/demo/answer' : '/api/aptitude/level/exam/answer';
      await examFetch(ansUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          level: state.levelCode,
          attemptId: state.activeAttempt.attemptId,
          questionId: qId,
          selectedIndex: optIdx
        })
      });
    } catch (_) { }
  }

  function updateQuestionAndGridInPlace() {
    var att = state.activeAttempt;
    if (!att) return;
    var qs = att.questions || [];
    var q = qs[state.curIdx];
    var ans = att.answers || {};
    var attCount = qs.filter(function (x) {
      return Object.prototype.hasOwnProperty.call(ans, x.id) && ans[x.id] !== null && ans[x.id] !== undefined;
    }).length;
    var pendCount = Math.max(0, qs.length - attCount);

    var elAtt = document.getElementById('apt-stat-att');
    var elPend = document.getElementById('apt-stat-pend');
    var elDonePct = document.getElementById('apt-stat-done');
    if (elAtt) elAtt.textContent = String(attCount);
    if (elPend) elPend.textContent = String(pendCount);
    if (elDonePct) elDonePct.textContent = attCount + '/50';

    var gridBtns = document.querySelectorAll('[data-ex-nav]');
    gridBtns.forEach(function (b) {
      var i = Number(b.dataset.exNav);
      var qItem = qs[i];
      var isCur = i === state.curIdx;
      var isAns = qItem && Object.prototype.hasOwnProperty.call(ans, qItem.id) && ans[qItem.id] !== null && ans[qItem.id] !== undefined;
      b.className = 'gvp-ex-qbtn' + (isCur ? ' cur' : (isAns ? ' att' : ''));
    });

    if (q) {
      var curAns = Object.prototype.hasOwnProperty.call(ans, q.id) ? Number(ans[q.id]) : null;
      var mainCard = document.getElementById('apt-ex-qcard');
      if (mainCard) {
        mainCard.innerHTML = buildMainQuestionHtml(att, q, state.curIdx, curAns);
        wireMainQuestionEvents();
      }
    }
  }

  function buildMainQuestionHtml(att, q, idx, curAns) {
    var total = (att.questions || []).length || 50;
    var isAnswered = Number.isInteger(curAns) && curAns >= 0 && curAns <= 3;
    return '<div class="gvp-bar-between" style="margin-bottom:10px">' +
      '<div><span class="tag Unlocked" style="margin:0">' + esc(att.name || ('LEVEL ' + state.levelCode)) + '</span> ' +
      '<b style="margin-left:8px">Question ' + (idx + 1) + ' of ' + total + '</b></div>' +
      '<span class="tag ' + (isAnswered ? 'Completed' : 'InProgress') + '" style="margin:0">' + (isAnswered ? 'Done ✓' : 'Pending') + '</span>' +
      '</div>' +
      '<p style="margin:12px 0 0;font-size:16px;line-height:1.55;font-weight:500">' + esc(q.question) + '</p>' +
      '<div class="gvp-ex-opts">' +
      (q.options || []).map(function (opt, oi) {
        var sel = (isAnswered && curAns === oi) ? ' sel' : '';
        return '<button type="button" class="gvp-ex-opt' + sel + '" data-ex-opt="' + esc(q.id) + '" data-opt-idx="' + oi + '">' +
          '<b>' + String.fromCharCode(65 + oi) + '.</b><span>' + esc(opt) + '</span></button>';
      }).join('') +
      '</div>' +
      '<div class="gvp-ex-foot">' +
      '<div style="display:flex;gap:8px;flex-wrap:wrap">' +
      '<button type="button" class="btn o" id="apt-ex-prev"' + (idx <= 0 ? ' disabled' : '') + '>← Previous</button>' +
      '<button type="button" class="btn o" id="apt-ex-next"' + (idx >= total - 1 ? ' disabled' : '') + '>Next →</button>' +
      '</div>' +
      '<div class="gvp-ex-endgrp">' +
      '<button type="button" class="btn" id="apt-ex-finish">Finish Test</button>' +
      '<button type="button" class="btn o" id="apt-ex-calc-btn" aria-expanded="' + (state.calcOpen ? 'true' : 'false') + '">🧮 Calculator</button>' +
      '</div></div>' +
      renderCalcPanelHtml();
  }

  function renderCalcPanelHtml() {
    if (!state.calcOpen) return '';
    var keys = [
      ['C', 'clr', 'clear'], ['⌫', 'op', 'back'], ['(', 'op', 'k:('], [')', 'op', 'k:)'],
      ['7', '', 'k:7'], ['8', '', 'k:8'], ['9', '', 'k:9'], ['/', 'op', 'k:/'],
      ['4', '', 'k:4'], ['5', '', 'k:5'], ['6', '', 'k:6'], ['*', 'op', 'k:*'],
      ['1', '', 'k:1'], ['2', '', 'k:2'], ['3', '', 'k:3'], ['-', 'op', 'k:-'],
      ['0', '', 'k:0'], ['.', '', 'k:.'], ['%', 'op', 'k:%'], ['+', 'op', 'k:+'],
      ['=', 'eq', 'eval']
    ];
    return '<div class="gvp-ex-calc" id="apt-ex-calc-box" role="region" aria-label="Examination Calculator">' +
      '<div class="gvp-bar-between" style="margin-bottom:6px"><b style="font-size:13px">Calculator</b>' +
      '<button type="button" class="btn o" id="apt-ex-calc-close" style="padding:2px 8px;font-size:12px">✕</button></div>' +
      '<div class="gvp-ex-cdisp" id="apt-ex-cdisp">' + esc(state.calcExpr || '0') + '</div>' +
      '<div class="gvp-ex-cgrid">' +
      keys.map(function (k) {
        var span = k[0] === '=' ? ' style="grid-column:span 4"' : '';
        return '<button type="button" class="gvp-ex-cbtn' + (k[1] ? ' ' + k[1] : '') + '" data-ex-calc="' + k[2] + '"' + span + '>' + esc(k[0]) + '</button>';
      }).join('') +
      '</div></div>';
  }

  function wireCalcEvents() {
    var btn = document.getElementById('apt-ex-calc-btn');
    if (btn) btn.onclick = function () {
      state.calcOpen = !state.calcOpen;
      updateQuestionAndGridInPlace();
    };
    var cls = document.getElementById('apt-ex-calc-close');
    if (cls) cls.onclick = function () {
      state.calcOpen = false;
      updateQuestionAndGridInPlace();
    };
    document.querySelectorAll('[data-ex-calc]').forEach(function (b) {
      b.onclick = function () {
        var act = b.dataset.exCalc || '';
        if (act === 'clear') {
          state.calcExpr = '0';
          state.calcErr = false;
        } else if (act === 'back') {
          if (state.calcErr || state.calcExpr.length <= 1) {
            state.calcExpr = '0';
            state.calcErr = false;
          } else {
            state.calcExpr = state.calcExpr.slice(0, -1);
          }
        } else if (act === 'eval') {
          var out = evalCalcExpression(state.calcExpr);
          if (out === null) {
            state.calcExpr = 'Error';
            state.calcErr = true;
          } else {
            state.calcExpr = out;
            state.calcErr = false;
          }
        } else if (act.indexOf('k:') === 0) {
          var ch = act.slice(2);
          var isOp = '+-*/'.indexOf(ch) > -1;
          if (state.calcErr) {
            state.calcExpr = isOp ? '0' : ch;
            state.calcErr = false;
          } else if (state.calcExpr === '0' && !isOp && ch !== '.' && ch !== '%') {
            state.calcExpr = ch;
          } else {
            state.calcExpr += ch;
          }
        }
        var disp = document.getElementById('apt-ex-cdisp');
        if (disp) disp.textContent = state.calcExpr || '0';
      };
    });
  }

  function wireMainQuestionEvents() {
    document.querySelectorAll('[data-ex-opt]').forEach(function (b) {
      b.onclick = function () {
        selectOption(b.dataset.exOpt, Number(b.dataset.optIdx));
      };
    });
    var prevBtn = document.getElementById('apt-ex-prev');
    if (prevBtn) prevBtn.onclick = function () {
      if (state.curIdx > 0) {
        state.curIdx--;
        updateQuestionAndGridInPlace();
      }
    };
    var nextBtn = document.getElementById('apt-ex-next');
    if (nextBtn) nextBtn.onclick = function () {
      var total = (state.activeAttempt && state.activeAttempt.questions) ? state.activeAttempt.questions.length : 0;
      if (state.curIdx < total - 1) {
        state.curIdx++;
        updateQuestionAndGridInPlace();
      }
    };
    var finBtn = document.getElementById('apt-ex-finish');
    if (finBtn) finBtn.onclick = confirmFinishExam;
    wireCalcEvents();
  }

  function confirmFinishExam() {
    if (!state.activeAttempt || state.submitting) return;
    var qs = state.activeAttempt.questions || [];
    var ans = state.activeAttempt.answers || {};
    var attempted = qs.filter(function (q) {
      return Object.prototype.hasOwnProperty.call(ans, q.id) && ans[q.id] !== null && ans[q.id] !== undefined;
    }).length;
    var pending = Math.max(0, qs.length - attempted);
    var msg = '<b>Submit ' + esc(state.activeAttempt.name || ('LEVEL ' + state.levelCode)) + ' Examination?</b><br><br>' +
      'Total Questions: <b>' + qs.length + '</b><br>' +
      'Attempted Questions: <b style="color:var(--ok)">' + attempted + '</b><br>' +
      'Pending Questions: <b style="color:' + (pending ? 'var(--bad)' : 'var(--ok)') + '">' + pending + '</b><br><br>' +
      'Once submitted, answers cannot be changed.';
    if (host && typeof host.modal === 'function') {
      host.modal(msg, [
        ['Continue Test', null, 'o'],
        ['Submit Test', function () { submitExam(false); }, '']
      ]);
    } else {
      submitExam(false);
    }
  }

  async function submitExam(autoSubmitted) {
    if (!state.activeAttempt || state.submitting) return;
    state.submitting = true;
    stopTimer();
    var finBtn = document.getElementById('apt-ex-finish');
    if (finBtn) {
      finBtn.disabled = true;
      finBtn.textContent = 'Submitting...';
    }
    try {
      var subUrl = state.demoMode ? '/api/admin/aptitude/demo/submit' : '/api/aptitude/level/exam/submit';
      var res = await examFetch(subUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          level: state.levelCode,
          attemptId: state.activeAttempt.attemptId,
          answers: state.activeAttempt.answers || {},
          autoSubmitted: !!autoSubmitted
        })
      });
      var d = await res.json().catch(function () { return {}; });
      state.submitting = false;
      if (!res.ok || !d.ok) {
        state.err = d.err || 'Could not submit examination.';
        render();
        return;
      }
      if (!state.demoMode) saveActiveLevelMarker('');
      var attQuestions = state.activeAttempt.questions || [];
      state.activeAttempt = null;
      state.submittedResult = Object.assign({}, d.result || {}, {
        review: d.review || (d.result && d.result.review) || [],
        questionsSnapshot: attQuestions
      });
      if (state.demoMode) {
        state.history = d.result ? [d.result] : state.history;
      } else {
        state.history = Array.isArray(d.history) ? d.history : state.history;
        if (host && typeof host.onExamSubmitted === 'function') {
          host.onExamSubmitted(state.levelCode, d);
        }
      }
      render();
      if (typeof window !== 'undefined') window.scrollTo({ top: 0, behavior: 'smooth' });
    } catch (_) {
      state.submitting = false;
      state.err = 'Network error submitting examination.';
      render();
    }
  }

  function startTimerLoop() {
    stopTimer();
    if (!state.activeAttempt) return;
    var tick = function () {
      if (!state.activeAttempt || state.submitting) {
        stopTimer();
        return;
      }
      var remMs = Math.max(0, Number(state.activeAttempt.expiresAt || 0) - Date.now());
      var tEl = document.getElementById('apt-exam-timer');
      var wEl = document.getElementById('apt-exam-warn');
      if (tEl) {
        tEl.textContent = formatDuration(remMs);
        tEl.className = 'gvp-ex-timer' + (remMs <= 60000 ? ' warn1' : (remMs <= 300000 ? ' warn5' : ''));
      }
      if (remMs <= 300000 && remMs > 60000 && !state.warn5Shown) {
        state.warn5Shown = true;
        if (wEl) {
          wEl.style.display = 'block';
          wEl.textContent = '⚠ Only 5 minutes remaining! Review your pending questions.';
        }
      }
      if (remMs <= 60000 && remMs > 0 && !state.warn1Shown) {
        state.warn1Shown = true;
        if (wEl) {
          wEl.style.display = 'block';
          wEl.textContent = '⚠ Final Warning: Less than 1 minute remaining. Exam auto-submits at 00:00.';
        }
      }
      if (remMs <= 0) {
        stopTimer();
        submitExam(true);
      }
    };
    tick();
    state.timerHandle = setInterval(tick, 500);
  }

  function render() {
    var app = document.getElementById('app');
    if (!app || !host) return;
    ensureStyles();

    var code = state.levelCode;
    var meta = state.levelMeta || { code: code, name: 'LEVEL ' + code };
    var headerRight = state.activeAttempt
      ? '<span style="color:var(--mu);font-size:13px">50 MCQs · ' + (state.activeAttempt.durationMinutes || 25) + ' Min</span>'
      : '<span style="color:var(--mu);font-size:13px">50 Unique MCQs · Pass: 30/50</span>';

    var bodyHtml = '';

    if (state.loading) {
      bodyHtml = '<div class="card"><p style="margin:0">Loading ' + esc(meta.name || ('LEVEL ' + code)) + ' Examination...</p></div>';
    } else if (state.submittedResult) {
      var r = state.submittedResult;
      var qTextMap = {};
      (r.questionsSnapshot || []).forEach(function (q) { qTextMap[q.id] = q; });
      var passColor = r.passed ? 'var(--ok)' : 'var(--bad)';
      var revCards = (r.review || []).map(function (rv, idx) {
        var qMeta = qTextMap[rv.id] || {};
        var qPrompt = qMeta.question || ('Question ' + (idx + 1));
        var opts = qMeta.options || [];
        var chosenTxt = rv.selected != null ? ('Option ' + String.fromCharCode(65 + rv.selected) + (opts[rv.selected] ? ' (' + opts[rv.selected] + ')' : '')) : 'Unanswered';
        var ansTxt = 'Option ' + String.fromCharCode(65 + rv.correctIndex) + (opts[rv.correctIndex] ? ' (' + opts[rv.correctIndex] + ')' : '');
        return '<div class="mcq-qcard" style="margin-top:10px">' +
          '<div class="gvp-bar-between"><b>Q' + (idx + 1) + '. ' + esc(qPrompt) + '</b>' +
          '<span class="tag ' + (rv.isCorrect ? 'Completed' : 'Locked') + '" style="margin:0">' + (rv.isCorrect ? 'Correct ✓' : (rv.selected == null ? 'Unanswered' : 'Incorrect ✗')) + '</span></div>' +
          '<div style="font-size:13px;color:var(--mu);margin-top:6px">Your Answer: <b>' + esc(chosenTxt) + '</b> · Correct Answer: <b style="color:var(--ok)">' + esc(ansTxt) + '</b></div>' +
          '<div class="mcq-exp" style="margin-top:6px">' + esc(rv.explanation || '') + '</div>' +
          '</div>';
      }).join('');

      bodyHtml = '<div class="card gvp-panel" style="border-left:4px solid ' + passColor + '">' +
        '<div class="gvp-bar-between">' +
        '<div><div class="gvp-brand-eyebrow">EXAMINATION RESULT</div><h2 style="margin:4px 0">' + esc(r.name || meta.name) + '</h2></div>' +
        '<span class="tag ' + (r.passed ? 'Completed' : 'Locked') + '" style="font-size:15px;padding:6px 14px">' + esc(r.status || (r.passed ? 'PASS' : 'FAIL')) + '</span>' +
        '</div>' +
        '<div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(170px,1fr));gap:10px;margin-top:12px">' +
        '<div class="tc" style="margin:0"><span style="color:var(--mu);font-size:12px">Student</span><br><b>' + esc(r.studentName || 'Student') + '</b></div>' +
        '<div class="tc" style="margin:0"><span style="color:var(--mu);font-size:12px">Score</span><br><b style="font-size:18px;color:' + passColor + '">' + Number(r.score || 0) + ' / ' + Number(r.max || 50) + '</b></div>' +
        '<div class="tc" style="margin:0"><span style="color:var(--mu);font-size:12px">Percentage</span><br><b style="font-size:18px">' + Number(r.pct || 0) + '%</b></div>' +
        '<div class="tc" style="margin:0"><span style="color:var(--mu);font-size:12px">Submitted At</span><br><b>' + esc(formatDateTime(r.submittedAt)) + '</b></div>' +
        '</div>' +
        '<div style="font-size:13px;color:var(--mu);margin-top:10px">' +
        'Total Questions: <b>' + Number(r.totalQuestions || 50) + '</b> · ' +
        'Attempted: <b>' + Number(r.attemptedCount || 0) + '</b> · ' +
        'Unanswered: <b>' + Number(r.unansweredCount || 0) + '</b> · ' +
        'Correct: <b style="color:var(--ok)">' + Number(r.correctCount || 0) + '</b> · ' +
        'Incorrect: <b style="color:var(--bad)">' + Number(r.incorrectCount || 0) + '</b>' +
        (r.autoSubmitted ? ' · <b>Auto-Submitted on Timer Expiry</b>' : '') +
        '</div>' +
        '<div style="display:flex;gap:10px;flex-wrap:wrap;margin-top:14px">' +
        '<button type="button" class="btn" id="apt-res-retake">' + (state.demoMode ? 'Retake Admin Demo' : 'Retake Examination') + '</button>' +
        '<button type="button" class="btn o" id="apt-res-backlv">' + (state.demoMode ? 'Back to Admin Settings' : ('Back to ' + esc(meta.name || ('Level ' + code)))) + '</button>' +
        '</div></div>' +
        '<h3 style="margin:16px 0 6px">Detailed Answer Review &amp; Explanations</h3>' + revCards;
    } else if (state.activeAttempt) {
      var att = state.activeAttempt;
      var qs = att.questions || [];
      if (state.curIdx >= qs.length) state.curIdx = 0;
      var q = qs[state.curIdx];
      var ans = att.answers || {};
      var attCount = qs.filter(function (x) {
        return Object.prototype.hasOwnProperty.call(ans, x.id) && ans[x.id] !== null && ans[x.id] !== undefined;
      }).length;
      var pendCount = Math.max(0, qs.length - attCount);
      var remMs = Math.max(0, Number(att.expiresAt || 0) - Date.now());
      var curAns = (q && Object.prototype.hasOwnProperty.call(ans, q.id)) ? Number(ans[q.id]) : null;

      var gridHtml = qs.map(function (x, i) {
        var isCur = i === state.curIdx;
        var isAns = Object.prototype.hasOwnProperty.call(ans, x.id) && ans[x.id] !== null && ans[x.id] !== undefined;
        return '<button type="button" class="gvp-ex-qbtn' + (isCur ? ' cur' : (isAns ? ' att' : '')) + '" data-ex-nav="' + i + '">' + (i + 1) + '</button>';
      }).join('');

      bodyHtml = '<div id="apt-exam-warn" class="warn" style="display:none;margin-bottom:12px"></div>' +
        (state.err ? '<div class="warn" style="margin-bottom:12px">' + esc(state.err) + '</div>' : '') +
        '<div class="gvp-ex-shell">' +
        '<aside class="gvp-ex-side" aria-label="Question Navigation">' +
        '<div class="gvp-bar-between"><span style="font-size:12px;color:var(--mu);font-weight:700">EXAMINATION STATUS</span><span class="tag Unlocked" style="margin:0">Active</span></div>' +
        '<div style="margin-top:6px"><span style="font-size:12px;color:var(--mu)">Time Remaining:</span><div id="apt-exam-timer" class="gvp-ex-timer">' + formatDuration(remMs) + '</div></div>' +
        '<div class="gvp-ex-stats">' +
        '<div class="gvp-ex-stat"><b>' + qs.length + '</b><span>Total</span></div>' +
        '<div class="gvp-ex-stat"><b id="apt-stat-att" style="color:var(--ok)">' + attCount + '</b><span>Attended</span></div>' +
        '<div class="gvp-ex-stat"><b id="apt-stat-pend">' + pendCount + '</b><span>Pending</span></div>' +
        '</div>' +
        '<div style="font-size:12px;color:var(--mu)">Completed: <b id="apt-stat-done">' + attCount + '/50</b></div>' +
        '<div class="gvp-ex-grid">' + gridHtml + '</div>' +
        '<div class="gvp-ex-legend">' +
        '<span><i class="gvp-ex-dot att"></i>Attended</span>' +
        '<span><i class="gvp-ex-dot pen"></i>Pending</span>' +
        '<span><i class="gvp-ex-dot cur"></i>Current</span>' +
        '</div>' +
        '</aside>' +
        '<main class="gvp-ex-main" id="apt-ex-qcard">' +
        (q ? buildMainQuestionHtml(att, q, state.curIdx, curAns) : '<p>No questions loaded.</p>') +
        '</main>' +
        '</div>';
    } else {
      // Dedicated Start Test landing page
      var histHtml = state.history && state.history.length
        ? '<div class="card gvp-panel" style="margin-top:14px"><h3 style="margin:0 0 8px">Previous Examination Attempts (' + state.history.length + ')</h3>' +
          state.history.slice(0, 5).map(function (h, i) {
            return '<div class="tc" style="margin-top:6px">' +
              '<b>Attempt #' + (state.history.length - i) + ':</b> ' +
              '<b>' + Number(h.score || 0) + ' / ' + Number(h.max || 50) + '</b> (' + Number(h.pct || 0) + '%) · ' +
              '<span class="' + (h.passed ? 'p' : 'f') + '"><b>' + esc(h.status || (h.passed ? 'PASS' : 'FAIL')) + '</b></span> · ' +
              '<span style="color:var(--mu);font-size:12px">' + esc(formatDateTime(h.submittedAt || h.at)) + '</span>' +
              '</div>';
          }).join('') +
          '</div>'
        : '';

      bodyHtml = (state.err ? '<div class="warn" style="margin-bottom:12px">' + esc(state.err) + '</div>' : '') +
        '<div class="card gvp-panel">' +
        '<div class="gvp-brand-eyebrow">' + (state.demoMode ? 'ADMIN APTITUDE TEST DEMO (ISOLATED)' : 'APTITUDE EXAMINATION') + '</div>' +
        '<h2 style="margin:4px 0 8px">' + esc(meta.name || ('LEVEL ' + code)) + ' · 50-MCQ Examination</h2>' +
        '<p style="color:var(--mu);margin:0 0 14px">' + (state.demoMode ? 'Isolated Admin Demo preview for Clock and Directions. Student marks, unlocks, and progress are never modified.' : 'Complete all 50 topic-matched MCQs within the timer. Answers are saved automatically on selection.') + '</p>' +
        '<div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(165px,1fr));gap:10px;margin-bottom:14px">' +
        '<div class="tc" style="margin:0"><span style="color:var(--mu);font-size:12px">Selected Level</span><br><b>' + esc(meta.name || ('LEVEL ' + code)) + '</b></div>' +
        '<div class="tc" style="margin:0"><span style="color:var(--mu);font-size:12px">Total Questions</span><br><b>50 MCQs (1 mark each)</b></div>' +
        '<div class="tc" style="margin:0"><span style="color:var(--mu);font-size:12px">Passing Score</span><br><b>30 / 50 (Below 30: FAIL)</b></div>' +
        '<div class="tc" style="margin:0"><span style="color:var(--mu);font-size:12px">Duration</span><br>' +
        '<select id="apt-exam-dur" style="margin-top:4px;padding:4px 8px;border-radius:6px;border:1px solid var(--bd);background:var(--c2);color:var(--tx);font:inherit">' +
        '<option value="20"' + (state.selectedDuration === 20 ? ' selected' : '') + '>20 Minutes</option>' +
        '<option value="25"' + (state.selectedDuration === 25 ? ' selected' : '') + '>25 Minutes (Default)</option>' +
        '<option value="30"' + (state.selectedDuration === 30 ? ' selected' : '') + '>30 Minutes</option>' +
        '</select></div>' +
        '</div>' +
        (!state.err
          ? '<button type="button" class="btn" id="apt-exam-begin" style="padding:11px 22px;font-size:15px">Start Examination ▶</button>'
          : '<button type="button" class="btn o" id="apt-exam-back-btn">← Back to Level Learning Page</button>') +
        '</div>' + histHtml;
    }

    app.innerHTML = host.topbar('<span>' + (state.demoMode ? 'ADMIN DEMO · ' : 'APTITUDE · ') + esc(meta.name || ('LEVEL ' + code)) + '</span>' + headerRight) +
      '<div class="wrap gvp-fade-in">' +
      '<div class="apt-head">' +
      '<div class="apt-actions"><button type="button" class="btn o" id="apt-ex-backlv">' + (state.demoMode ? '← Back to Admin Settings' : ('← Back to Level ' + esc(code))) + '</button>' +
      '<button type="button" class="btn o" id="apt-ex-home">← Home</button></div>' +
      (state.demoMode ? '<span class="tag Unlocked" style="margin:0">Isolated Demo Preview</span>' : '') +
      '</div>' +
      bodyHtml +
      '</div>' + host.foot;

    host.wireTop();

    var leaveTo = function (targetView) {
      if (isExamActive() && host && typeof host.modal === 'function') {
        host.modal('Your ' + (state.demoMode ? 'Admin Demo' : 'Aptitude') + ' examination is still active. Answers are saved and the timer continues running. Leave the examination page?', [
          ['Stay in Exam', null, 'o'],
          ['Leave Page', function () { stopTimer(); if (state.demoMode && targetView === 'adminpanel') saveDemoMarker(false); host.go(targetView); }, 'r']
        ]);
      } else {
        stopTimer();
        if (state.demoMode) saveDemoMarker(false);
        host.go(targetView);
      }
    };

    var bkLv = document.getElementById('apt-ex-backlv');
    if (bkLv) bkLv.onclick = function () { leaveTo(state.demoMode ? 'adminpanel' : 'aptlevel'); };
    var hmBtn = document.getElementById('apt-ex-home');
    if (hmBtn) hmBtn.onclick = function () { leaveTo('home'); };
    var errBk = document.getElementById('apt-exam-back-btn');
    if (errBk) errBk.onclick = function () { if (state.demoMode) saveDemoMarker(false); host.go(state.demoMode ? 'adminpanel' : 'aptlevel'); };

    var durSel = document.getElementById('apt-exam-dur');
    if (durSel) durSel.onchange = function () {
      state.selectedDuration = Number(durSel.value) || 25;
      if (state.demoMode) {
        examFetch('/api/admin/aptitude/demo/config', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ durationMinutes: state.selectedDuration })
        }).catch(function () { });
      }
    };
    var beginBtn = document.getElementById('apt-exam-begin');
    if (beginBtn) beginBtn.onclick = beginExamination;

    var retakeBtn = document.getElementById('apt-res-retake');
    if (retakeBtn) retakeBtn.onclick = function () {
      state.submittedResult = null;
      render();
    };
    var resBackBtn = document.getElementById('apt-res-backlv');
    if (resBackBtn) resBackBtn.onclick = function () { if (state.demoMode) saveDemoMarker(false); host.go(state.demoMode ? 'adminpanel' : 'aptlevel'); };

    if (state.activeAttempt) {
      document.querySelectorAll('[data-ex-nav]').forEach(function (b) {
        b.onclick = function () {
          state.curIdx = Number(b.dataset.exNav);
          updateQuestionAndGridInPlace();
        };
      });
      wireMainQuestionEvents();
      startTimerLoop();
    } else {
      stopTimer();
    }
  }

  global.GvpAptExamUI = {
    init: init,
    resetState: resetState,
    openLevelStart: openLevelStart,
    openAdminDemo: openAdminDemo,
    render: render,
    isExamActive: isExamActive,
    getActiveLevelMarker: getActiveLevelMarker,
    getDemoMarker: getDemoMarker
  };
})(typeof window !== 'undefined' ? window : globalThis);

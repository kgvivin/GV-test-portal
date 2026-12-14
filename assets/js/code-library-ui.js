(function (global) {
  'use strict';

  var CATEGORIES = [
    { id: 'c', label: 'C Programs', badge: 'C' },
    { id: 'cpp', label: 'C++ Programs', badge: 'C++' },
    { id: 'python', label: 'Python Programs', badge: 'Python' },
    { id: 'java', label: 'Java Programs', badge: 'Java' },
    { id: 'sql', label: 'SQL Programs', badge: 'SQL' }
  ];

  var STYLE_ID = 'gvp-cl-styles';
  var host = null;
  var state = {
    activeLang: 'c',
    search: '',
    loading: false,
    loaded: false,
    attempted: false,
    err: '',
    entries: [],
    viewerLang: '',
    viewerKey: '',
    viewerEntry: null,
    viewerLoading: false,
    viewerErr: ''
  };

  function ensureStyles() {
    if (typeof document === 'undefined' || document.getElementById(STYLE_ID)) return;
    var css = [
      '.gvp-cl-list{display:grid;gap:8px}',
      '.gvp-cl-lvgrp{background:var(--c1);border:1px solid var(--bd);border-radius:14px;padding:14px;margin-bottom:14px}',
      '.gvp-cl-lvhdr{font-size:16px;font-weight:800;color:var(--lav-tx);margin:0 0 10px}',
      '.gvp-cl-setgrp{margin-top:10px;padding-left:10px;border-left:2px solid var(--lav-bd)}',
      '.gvp-cl-sethdr{font-size:13px;font-weight:700;color:var(--tx);margin:0 0 8px}',
      '.gvp-cl-row{display:flex;justify-content:space-between;align-items:center;gap:12px;padding:10px 12px;border-radius:11px;border:1px solid var(--bd);background:var(--c2);transition:border-color .16s ease,transform .16s ease}',
      '.gvp-cl-row:hover{border-color:var(--lav);transform:translateY(-1px)}',
      '.gvp-cl-row-left{display:flex;align-items:flex-start;gap:10px;min-width:0;flex:1}',
      '.gvp-cl-num{min-width:26px;height:26px;border-radius:8px;background:rgba(143,114,255,.16);color:var(--lav-tx);font:700 12.5px/26px system-ui,sans-serif;text-align:center;flex-shrink:0}',
      '.gvp-cl-meta{min-width:0;flex:1}',
      '.gvp-cl-title{font-weight:700;font-size:14px;color:var(--tx);word-break:break-word}',
      '.gvp-cl-sub{font-size:12px;color:var(--mu);margin-top:3px;word-break:break-word}',
      '.gvp-cl-open{flex-shrink:0;min-width:78px}',
      '.gvp-cl-code{margin:0;padding:14px 16px;border-radius:12px;border:1px solid var(--bd);background:#0c0c14;color:#e9e7f7;font:13.5px/1.55 Consolas,ui-monospace,SFMono-Regular,Menlo,monospace;overflow-x:auto;white-space:pre;max-width:100%;-webkit-overflow-scrolling:touch}',
      '.gvp-hl-com{color:#7c829d;font-style:italic}',
      '.gvp-hl-str{color:#86efac}',
      '.gvp-hl-kw{color:#c084fc;font-weight:700}',
      '.gvp-hl-num{color:#fbbf24}',
      '.gvp-hl-prep{color:#67e8f9}',
      '@media (max-width:600px){.gvp-cl-row{padding:10px}.gvp-cl-code{font-size:12.5px;padding:12px}}'
    ].join('\n');
    var st = document.createElement('style');
    st.id = STYLE_ID;
    st.textContent = css;
    document.head.appendChild(st);
  }

  function init(cfg) {
    host = cfg || {};
    ensureStyles();
  }

  function resetState() {
    state.loading = false;
    state.loaded = false;
    state.attempted = false;
    state.err = '';
    state.entries = [];
    state.viewerEntry = null;
    state.viewerLoading = false;
    state.viewerErr = '';
  }

  function esc(s) {
    return host && typeof host.esc === 'function'
      ? host.esc(s)
      : String(s == null ? '' : s).replace(/[&<>"]/g, function (c) {
          return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c];
        });
  }

  function sanitizeTitle(item) {
    var raw = String((item && item.programName) || '').split(/\r?\n/)[0].trim();
    var looksLikeCode = /^(#include\b|import\s+|from\s+\S+\s+import\b|package\s+|public\s+class\b|class\s+\w+|using\s+namespace\b|int\s+main\s*\(|void\s+main\s*\(|def\s+\w+\s*\(|SELECT\s+|CREATE\s+|INSERT\s+|UPDATE\s+|DELETE\s+|\/\*|\/\/|--\s|\{|\})/i.test(raw) || raw.length > 140;
    if (raw && !looksLikeCode) return raw;
    var key = String((item && item.programKey) || '').trim();
    var lang = String((item && item.language) || 'Code').toUpperCase();
    var m = key.match(/_q_(\d+)$/i);
    if (m) return lang + ' Program #' + (Number(m[1]) + 1);
    return key ? key.replace(/[_-]+/g, ' ') : (lang + ' Saved Program');
  }

  function inferHierarchy(item) {
    var lv = Number((item && item.levelNumber) || 0);
    var st = Number((item && item.setNumber) || 0);
    var qn = Number((item && item.questionNumber) || 0);
    var catKey = '';
    var key = String((item && item.programKey) || '').trim();
    var km = key.match(/^([a-z]+\d+b?)_q_(\d+)$/i);
    if (km) {
      catKey = km[1];
      var qIdx = Number(km[2]);
      if (!st) st = Math.floor(qIdx / 2) + 1;
      if (!qn) qn = (qIdx % 2) + 1;
      if (!lv) {
        var lm = catKey.match(/(\d+)/);
        if (lm) lv = Number(lm[1]);
      }
    }
    return { levelNumber: lv || 1, setNumber: st || 1, questionNumber: qn || 1, catKey: catKey };
  }

  function fmtDateTime(ts) {
    var n = Number(ts || 0);
    if (!n) return '—';
    try {
      return new Intl.DateTimeFormat('en-IN', {
        dateStyle: 'medium',
        timeStyle: 'medium',
        hour12: true
      }).format(new Date(n));
    } catch (_) {
      return new Date(n).toLocaleString();
    }
  }

  function getLangMeta(lang) {
    for (var i = 0; i < CATEGORIES.length; i++) {
      if (CATEGORIES[i].id === lang) return CATEGORIES[i];
    }
    return { id: lang, label: String(lang || '').toUpperCase() + ' Programs', badge: String(lang || '').toUpperCase() };
  }

  function highlightSource(code, lang) {
    var src = String(code == null ? '' : code);
    var kwList = lang === 'sql'
      ? '\\b(?:SELECT|FROM|WHERE|INSERT|INTO|VALUES|UPDATE|SET|DELETE|CREATE|TABLE|ALTER|DROP|JOIN|INNER|LEFT|RIGHT|ON|GROUP|BY|ORDER|HAVING|LIMIT|AS|AND|OR|NOT|NULL|PRIMARY|KEY|INTEGER|INT|TEXT|VARCHAR|COUNT|SUM|AVG|MIN|MAX|DISTINCT)\\b'
      : lang === 'python'
        ? '\\b(?:def|return|if|elif|else|for|while|break|continue|in|not|and|or|is|None|True|False|import|from|as|class|try|except|finally|with|pass|lambda|yield|print|input|int|float|str|len|range)\\b'
        : '\\b(?:int|long|short|char|float|double|void|bool|boolean|byte|String|return|if|else|for|while|do|switch|case|default|break|continue|struct|class|public|private|protected|static|final|new|import|package|using|namespace|std|Scanner|System|cin|cout|printf|scanf|true|false|null|NULL)\\b';
    var tokenRe = new RegExp(
      '(\\/\\*[\\s\\S]*?\\*\\/|\\/\\/[^\\n]*|#[^\\n]*|--[^\\n]*)|' +
      '("(?:\\\\.|[^"\\\\])*"|\'(?:\\\\.|[^\'\\\\])*\')|' +
      '(' + kwList + ')|' +
      '(\\b\\d+(?:\\.\\d+)?\\b)',
      lang === 'sql' ? 'gi' : 'g'
    );
    var out = '';
    var last = 0;
    src.replace(tokenRe, function (match, com, str, kw, num, offset) {
      if (offset > last) out += esc(src.slice(last, offset));
      if (com) {
        var cls = (lang === 'c' || lang === 'cpp') && com.charAt(0) === '#' ? 'gvp-hl-prep' : 'gvp-hl-com';
        out += '<span class="' + cls + '">' + esc(match) + '</span>';
      } else if (str) {
        out += '<span class="gvp-hl-str">' + esc(match) + '</span>';
      } else if (kw) {
        out += '<span class="gvp-hl-kw">' + esc(match) + '</span>';
      } else if (num) {
        out += '<span class="gvp-hl-num">' + esc(match) + '</span>';
      } else {
        out += esc(match);
      }
      last = offset + match.length;
      return match;
    });
    if (last < src.length) out += esc(src.slice(last));
    return out;
  }

  function mergeEntryLists(serverEntries, cloudEntries) {
    var byKey = {};
    (Array.isArray(cloudEntries) ? cloudEntries : []).forEach(function (e) {
      if (e && e.language && e.programKey) byKey[e.language + ':' + e.programKey] = e;
    });
    (Array.isArray(serverEntries) ? serverEntries : []).forEach(function (e) {
      if (!e || !e.language || !e.programKey) return;
      var k = e.language + ':' + e.programKey;
      var prev = byKey[k];
      if (!prev || Number(e.updatedAt || 0) >= Number(prev.updatedAt || 0)) {
        byKey[k] = e;
      }
    });
    return Object.keys(byKey).map(function (k) { return byKey[k]; }).sort(function (a, b) {
      var ha = inferHierarchy(a);
      var hb = inferHierarchy(b);
      if (ha.levelNumber !== hb.levelNumber) return ha.levelNumber - hb.levelNumber;
      if (ha.setNumber !== hb.setNumber) return ha.setNumber - hb.setNumber;
      if (ha.questionNumber !== hb.questionNumber) return ha.questionNumber - hb.questionNumber;
      return Number(b.updatedAt || 0) - Number(a.updatedAt || 0);
    });
  }

  async function loadEntries(force) {
    if (state.loading && !force) return;
    if (state.attempted && !force) return;
    state.loading = true;
    state.attempted = true;
    state.err = '';
    var cloudFallback = (host && typeof host.getLocalCodeLib === 'function') ? host.getLocalCodeLib() : [];
    try {
      var fetcher = (host && typeof host.authFetch === 'function')
        ? host.authFetch
        : fetch;
      var res = await fetcher('/api/code-library', { credentials: 'same-origin' });
      var data = await res.json().catch(function () { return {}; });
      if (!res.ok || !data.ok) {
        if (cloudFallback.length) {
          state.entries = mergeEntryLists([], cloudFallback);
        } else {
          state.err = data.err || ('Unable to load Code Library (HTTP ' + res.status + ').');
        }
        state.attempted = false;
        state.loaded = true;
      } else {
        var srvList = Array.isArray(data.entries) ? data.entries : [];
        var srvByKey = {};
        srvList.forEach(function (e) {
          if (e && e.language && e.programKey) srvByKey[e.language + ':' + e.programKey] = e;
        });
        var missingOrNewer = cloudFallback.filter(function (loc) {
          if (!loc || !loc.language || !loc.programKey || !String(loc.sourceCode || '').trim()) return false;
          var srv = srvByKey[loc.language + ':' + loc.programKey];
          return !srv || Number(loc.updatedAt || 0) > Number(srv.updatedAt || 0);
        });
        state.entries = mergeEntryLists(srvList, cloudFallback);
        state.loaded = true;
        if (host && typeof host.onCodeLibLoaded === 'function') {
          host.onCodeLibLoaded(state.entries);
        }
        if (missingOrNewer.length && host && typeof host.onCodeLibNeedsUpload === 'function') {
          host.onCodeLibNeedsUpload(missingOrNewer);
        }
      }
    } catch (netErr) {
      if (cloudFallback.length) {
        state.entries = mergeEntryLists([], cloudFallback);
      } else {
        state.err = 'Unable to connect to Code Library: ' + ((netErr && netErr.message) || 'network error');
      }
      state.attempted = false;
      state.loaded = true;
    } finally {
      state.loading = false;
    }
  }

  function findLocalOrCachedEntry(lang, key) {
    var cached = findCachedEntry(lang, key);
    if (cached) return cached;
    if (host && typeof host.getLocalCodeLib === 'function') {
      var localList = host.getLocalCodeLib() || [];
      for (var i = 0; i < localList.length; i++) {
        var it = localList[i];
        if (it && it.language === lang && it.programKey === key) return it;
      }
    }
    return null;
  }

  async function loadSingleEntry(lang, key) {
    state.viewerLoading = true;
    state.viewerErr = '';
    state.viewerEntry = null;
    try {
      var fetcher = (host && typeof host.authFetch === 'function')
        ? host.authFetch
        : fetch;
      var url = '/api/code-library/item?lang=' + encodeURIComponent(lang) + '&key=' + encodeURIComponent(key);
      var res = await fetcher(url, { credentials: 'same-origin' });
      var data = await res.json().catch(function () { return {}; });
      if (!res.ok || !data.ok || !data.entry) {
        var fallback = findLocalOrCachedEntry(lang, key);
        if (fallback) {
          state.viewerEntry = fallback;
        } else {
          state.viewerErr = data.err || ('Unable to load saved program (HTTP ' + res.status + ').');
        }
      } else {
        state.viewerEntry = data.entry;
      }
    } catch (netErr) {
      var netFallback = findLocalOrCachedEntry(lang, key);
      if (netFallback) {
        state.viewerEntry = netFallback;
      } else {
        state.viewerErr = 'Unable to load program: ' + ((netErr && netErr.message) || 'network error');
      }
    } finally {
      state.viewerLoading = false;
    }
  }

  function findCachedEntry(lang, key) {
    for (var i = 0; i < state.entries.length; i++) {
      if (state.entries[i].language === lang && state.entries[i].programKey === key) {
        return state.entries[i];
      }
    }
    return null;
  }

  function openProgram(lang, key) {
    state.viewerLang = lang || state.activeLang || 'c';
    state.viewerKey = key || '';
    state.activeLang = state.viewerLang;
    state.viewerErr = '';
    state.viewerEntry = findCachedEntry(state.viewerLang, state.viewerKey);
    if (host && typeof host.go === 'function') {
      host.go('codelibraryview');
    } else {
      renderViewer();
    }
  }

  function setViewerSelection(lang, key) {
    if (lang) {
      state.viewerLang = lang;
      state.activeLang = lang;
    }
    if (key !== undefined) state.viewerKey = key || '';
    state.viewerEntry = findCachedEntry(state.viewerLang, state.viewerKey);
  }

  function getViewerSelection() {
    return { lang: state.viewerLang || state.activeLang || 'c', key: state.viewerKey || '' };
  }

  function renderProgramRow(item, displayIndex, activeCatBadge, labelPrefix) {
    var title = sanitizeTitle(item);
    var compBadge = item.completionStatus === 'Completed'
      ? ' <span class="tag Completed" style="margin:0 0 0 6px;font-size:11px">Completed</span>'
      : (item.completionStatus ? ' <span class="tag InProgress" style="margin:0 0 0 6px;font-size:11px">' + esc(item.completionStatus) + '</span>' : '');
    return '<div class="gvp-cl-row">' +
      '<div class="gvp-cl-row-left">' +
      '<span class="gvp-cl-num">' + displayIndex + '</span>' +
      '<div class="gvp-cl-meta">' +
      '<div class="gvp-cl-title">' + (labelPrefix ? esc(labelPrefix) + ' — ' : '') + esc(title) + compBadge + '</div>' +
      '<div class="gvp-cl-sub">' + esc(activeCatBadge) + ' · ' + esc(item.courseLevel || 'Assessment') + ' · Saved ' + esc(fmtDateTime(item.updatedAt)) + '</div>' +
      '</div></div>' +
      '<button type="button" class="btn gvp-cl-open" data-cl-open-lang="' + esc(item.language) + '" data-cl-open-key="' + esc(item.programKey) + '">Open</button>' +
      '</div>';
  }

  function renderCHierarchy(filtered, activeCat) {
    var levels = {};
    filtered.forEach(function (item) {
      var h = inferHierarchy(item);
      var lvKey = String(h.levelNumber);
      if (!levels[lvKey]) levels[lvKey] = { levelNumber: h.levelNumber, label: item.courseLevel || ('C Level ' + h.levelNumber), sets: {} };
      var stKey = String(h.setNumber);
      if (!levels[lvKey].sets[stKey]) levels[lvKey].sets[stKey] = [];
      levels[lvKey].sets[stKey].push(Object.assign({}, item, { _h: h }));
    });
    var lvKeys = Object.keys(levels).sort(function (a, b) { return Number(a) - Number(b); });
    return lvKeys.map(function (lk) {
      var lvObj = levels[lk];
      var setKeys = Object.keys(lvObj.sets).sort(function (a, b) { return Number(a) - Number(b); });
      var setsHtml = setKeys.map(function (sk) {
        var rows = lvObj.sets[sk].sort(function (a, b) { return a._h.questionNumber - b._h.questionNumber; });
        return '<div class="gvp-cl-setgrp">' +
          '<div class="gvp-cl-sethdr">Set ' + esc(sk) + ' (' + rows.length + ')</div>' +
          '<div class="gvp-cl-list">' +
          rows.map(function (it) {
            return renderProgramRow(it, it._h.questionNumber, activeCat.badge, 'Question ' + it._h.questionNumber);
          }).join('') +
          '</div></div>';
      }).join('');
      return '<div class="gvp-cl-lvgrp">' +
        '<h3 class="gvp-cl-lvhdr">Level ' + esc(lk) + ' — ' + esc(lvObj.label) + '</h3>' +
        setsHtml +
        '</div>';
    }).join('');
  }

  function render() {
    var app = document.getElementById('app');
    if (!app || !host) return;
    ensureStyles();
    if (!state.attempted && !state.loading) {
      loadEntries(true).then(function () {
        if (typeof host.getView === 'function' && host.getView() === 'codelibrary') {
          render();
        }
      });
    }

    var counts = { c: 0, cpp: 0, python: 0, java: 0, sql: 0 };
    state.entries.forEach(function (e) {
      if (counts[e.language] != null) counts[e.language]++;
    });

    var activeCat = getLangMeta(state.activeLang);
    var q = state.search.trim().toLowerCase();
    var filtered = state.entries.filter(function (e) {
      if (e.language !== state.activeLang) return false;
      if (!q) return true;
      var h = inferHierarchy(e);
      var metaSearch = ('level ' + h.levelNumber + ' set ' + h.setNumber + ' question ' + h.questionNumber).toLowerCase();
      return sanitizeTitle(e).toLowerCase().includes(q) ||
        String(e.courseLevel || '').toLowerCase().includes(q) ||
        metaSearch.includes(q);
    });

    var tabsHtml = '<div class="adm-tabs" style="margin-bottom:14px">' +
      CATEGORIES.map(function (cat) {
        var on = cat.id === state.activeLang ? ' on' : '';
        return '<button type="button" class="adm-tab' + on + '" data-cl-lang="' + esc(cat.id) + '">' +
          esc(cat.label) + ' (' + (counts[cat.id] || 0) + ')</button>';
      }).join('') +
      '</div>';

    var listHtml = '';
    if (state.loading && !state.loaded) {
      listHtml = '<div class="card"><p style="margin:0">Loading saved programs...</p></div>';
    } else if (state.err) {
      listHtml = '<div class="warn">' + esc(state.err) + '</div>';
    } else if (!filtered.length) {
      listHtml = '<div class="card gvp-panel"><p style="margin:0;color:var(--mu)">' +
        (counts[state.activeLang]
          ? 'No saved programs match your search in ' + esc(activeCat.label) + '.'
          : 'No programs submitted in ' + esc(activeCat.label) + ' yet. Click <b>Submit</b> in any coding assessment to store your latest code permanently here.') +
        '</p></div>';
    } else if (state.activeLang === 'c') {
      listHtml = renderCHierarchy(filtered, activeCat);
    } else {
      var byLv = {};
      filtered.forEach(function (item) {
        var h = inferHierarchy(item);
        var lk = String(h.levelNumber);
        if (!byLv[lk]) byLv[lk] = { levelNumber: h.levelNumber, label: item.courseLevel || (activeCat.badge + ' Level ' + h.levelNumber), rows: [] };
        byLv[lk].rows.push(Object.assign({}, item, { _h: h }));
      });
      var lvNums = Object.keys(byLv).sort(function (a, b) { return Number(a) - Number(b); });
      listHtml = lvNums.map(function (lk) {
        var grp = byLv[lk];
        var sortedRows = grp.rows.sort(function (a, b) {
          if (a._h.setNumber !== b._h.setNumber) return a._h.setNumber - b._h.setNumber;
          return a._h.questionNumber - b._h.questionNumber;
        });
        return '<div class="gvp-cl-lvgrp">' +
          '<h3 class="gvp-cl-lvhdr">Level ' + esc(lk) + ' — ' + esc(grp.label) + '</h3>' +
          '<div class="gvp-cl-list">' +
          sortedRows.map(function (item, idx) {
            return renderProgramRow(item, idx + 1, activeCat.badge, '');
          }).join('') +
          '</div></div>';
      }).join('');
    }

    app.innerHTML = host.topbar('<span>CODE LIBRARY</span>') +
      '<div class="wrap gvp-fade-in">' +
      '<div class="apt-head">' +
      '<button type="button" class="btn o" id="cl-home">← Home</button>' +
      '<div style="display:flex;gap:8px;flex-wrap:wrap">' +
      '<button type="button" class="btn o" id="cl-refresh">Refresh</button>' +
      (host && typeof host.canExportCodeLibBackup === 'function' && host.canExportCodeLibBackup()
        ? '<button type="button" class="btn o" id="cl-export-backup">Export Backup (JSON)</button>'
        : '') +
      '</div></div>' +
      '<div class="card gvp-panel" style="margin-bottom:14px">' +
      '<div class="gvp-bar-between">' +
      '<div><h2 style="margin:0 0 4px">Code Library</h2><p style="margin:0;color:var(--mu);font-size:13.5px">Permanent database-backed repository organized by language, level, and set. Click <b>Open</b> on any program to inspect its question and source code.</p></div>' +
      '<input id="cl-search" type="search" placeholder="Search title, level, set, question..." value="' + esc(state.search) + '" style="min-width:220px;padding:8px 10px;border-radius:8px;border:1px solid var(--bd);background:var(--c2);color:var(--tx)">' +
      '</div></div>' +
      tabsHtml +
      listHtml +
      '</div>' + host.foot;

    host.wireTop();
    var homeBtn = document.getElementById('cl-home');
    if (homeBtn) homeBtn.onclick = function () { host.go('home'); };
    var refBtn = document.getElementById('cl-refresh');
    if (refBtn) refBtn.onclick = function () {
      state.loaded = false;
      state.attempted = false;
      loadEntries(true).then(render);
    };
    var expBtn = document.getElementById('cl-export-backup');
    if (expBtn && host && typeof host.getCodeLibBackupData === 'function') {
      expBtn.onclick = function () {
        var backupObj = host.getCodeLibBackupData();
        var jsonText = JSON.stringify(backupObj, null, 2);
        var blob = new Blob([jsonText], { type: 'application/json' });
        var url = URL.createObjectURL(blob);
        var a = document.createElement('a');
        a.href = url;
        a.download = 'gv-code-library-backup.json';
        document.body.appendChild(a);
        a.click();
        setTimeout(function () {
          try { document.body.removeChild(a); } catch (_) { }
          try { URL.revokeObjectURL(url); } catch (_) { }
        }, 100);
      };
    }
    var srchEl = document.getElementById('cl-search');
    if (srchEl) srchEl.oninput = function () {
      state.search = srchEl.value;
      render();
      var nextInput = document.getElementById('cl-search');
      if (nextInput) {
        nextInput.focus();
        var len = nextInput.value.length;
        nextInput.setSelectionRange(len, len);
      }
    };
    app.querySelectorAll('[data-cl-lang]').forEach(function (btn) {
      btn.onclick = function () {
        state.activeLang = btn.dataset.clLang || 'c';
        render();
      };
    });
    app.querySelectorAll('[data-cl-open-key]').forEach(function (btn) {
      btn.onclick = function () {
        openProgram(btn.dataset.clOpenLang || state.activeLang, btn.dataset.clOpenKey || '');
      };
    });
  }

  function renderViewer() {
    var app = document.getElementById('app');
    if (!app || !host) return;
    ensureStyles();

    var lang = state.viewerLang || state.activeLang || 'c';
    var key = state.viewerKey || '';
    if (!state.viewerEntry && key && !state.viewerLoading && !state.viewerErr) {
      var cached = findCachedEntry(lang, key);
      if (cached) {
        state.viewerEntry = cached;
      } else {
        loadSingleEntry(lang, key).then(function () {
          if (typeof host.getView === 'function' && host.getView() === 'codelibraryview') {
            renderViewer();
          }
        });
      }
    }

    var cat = getLangMeta(lang);
    var bodyHtml = '';
    var reopenCat = '';
    if (state.viewerLoading) {
      bodyHtml = '<div class="card"><p style="margin:0">Loading saved program source code...</p></div>';
    } else if (state.viewerErr) {
      bodyHtml = '<div class="warn">' + esc(state.viewerErr) + '</div>';
    } else if (!state.viewerEntry) {
      bodyHtml = '<div class="card gvp-panel"><p style="margin:0;color:var(--mu)">No saved program selected. Return to Code Library and click <b>Open</b> on a program.</p></div>';
    } else {
      var item = state.viewerEntry;
      var title = sanitizeTitle(item);
      var catMeta = getLangMeta(item.language || lang);
      var h = inferHierarchy(item);
      reopenCat = h.catKey || '';
      var qBlock = (item.questionText && String(item.questionText).trim())
        ? '<div class="card gvp-panel" style="margin-bottom:14px">' +
          '<div style="font-size:12px;font-weight:700;color:var(--lav-tx);margin-bottom:6px">ORIGINAL PROBLEM STATEMENT</div>' +
          '<div style="white-space:pre-wrap;font-size:13.5px;line-height:1.55">' + esc(item.questionText) + '</div>' +
          '</div>'
        : '';
      var tcSummary = (item.testResults && item.testResults.totalCases)
        ? (' · Test Cases: <b>' + Number(item.testResults.passedCases || 0) + ' / ' + Number(item.testResults.totalCases) + '</b> (Score: <b>' + Number(item.testResults.score || 0) + '/' + Number(item.testResults.maxScore || 100) + '</b>)')
        : '';
      var outBlock = (item.latestOutput && String(item.latestOutput).trim())
        ? '<div class="card gvp-panel" style="margin-top:14px">' +
          '<h3 style="margin:0 0 8px;font-size:15px">Latest Execution Output</h3>' +
          '<pre class="gvp-cl-code" style="max-height:240px">' + esc(item.latestOutput) + '</pre>' +
          '</div>'
        : '';

      bodyHtml = qBlock +
        '<div class="card gvp-panel">' +
        '<div class="gvp-bar-between" style="margin-bottom:14px">' +
        '<div>' +
        '<div class="gvp-brand-eyebrow">' + esc(catMeta.label) + (item.language === 'c' ? (' · Level ' + h.levelNumber + ' · Set ' + h.setNumber + ' · Question ' + h.questionNumber) : '') + '</div>' +
        '<h2 style="margin:4px 0 6px">' + esc(title) + (item.completionStatus === 'Completed' ? ' <span class="tag Completed" style="font-size:12px;vertical-align:middle">Completed</span>' : '') + '</h2>' +
        '<div style="font-size:13px;color:var(--mu)">' +
        'Language: <b>' + esc(catMeta.badge) + '</b> · Course: <b>' + esc(item.courseLevel || item.courseName || 'Assessment') + '</b> · Saved: <b>' + esc(fmtDateTime(item.updatedAt)) + '</b>' + tcSummary +
        '</div></div>' +
        '<div style="display:flex;gap:8px;flex-wrap:wrap">' +
        '<button type="button" class="btn" id="cl-view-copy">Copy Code</button>' +
        (reopenCat ? '<button type="button" class="btn o" id="cl-view-reopen">Reopen in Course</button>' : '') +
        '</div>' +
        '</div>' +
        '<pre class="gvp-cl-code"><code>' + highlightSource(item.sourceCode, item.language || lang) + '</code></pre>' +
        '</div>' +
        outBlock;
    }

    app.innerHTML = host.topbar('<span>CODE LIBRARY · ' + esc(cat.badge) + '</span>') +
      '<div class="wrap gvp-fade-in">' +
      '<div class="apt-head">' +
      '<button type="button" class="btn o" id="cl-view-back">← Back to Code Library</button>' +
      '<button type="button" class="btn o" id="cl-view-home">← Home</button>' +
      '</div>' +
      bodyHtml +
      '</div>' + host.foot;

    host.wireTop();
    var bk = document.getElementById('cl-view-back');
    if (bk) bk.onclick = function () {
      state.viewerErr = '';
      host.go('codelibrary');
    };
    var hm = document.getElementById('cl-view-home');
    if (hm) hm.onclick = function () { host.go('home'); };
    var cp = document.getElementById('cl-view-copy');
    if (cp && state.viewerEntry) cp.onclick = function () {
      var codeText = state.viewerEntry.sourceCode || '';
      if (!navigator.clipboard) return;
      navigator.clipboard.writeText(codeText).then(function () {
        cp.textContent = 'Copied ✓';
        setTimeout(function () { if (cp) cp.textContent = 'Copy Code'; }, 1400);
      }).catch(function () { });
    };
    var ro = document.getElementById('cl-view-reopen');
    if (ro && reopenCat) ro.onclick = function () {
      host.go('levels', reopenCat);
    };
  }

  global.GvpCodeLibraryUI = {
    init: init,
    resetState: resetState,
    loadEntries: loadEntries,
    openProgram: openProgram,
    setViewerSelection: setViewerSelection,
    getViewerSelection: getViewerSelection,
    render: render,
    renderViewer: renderViewer
  };
})(typeof window !== 'undefined' ? window : globalThis);

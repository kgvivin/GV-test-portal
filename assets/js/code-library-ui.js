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
      '.gvp-cl-row{display:flex;justify-content:space-between;align-items:center;gap:12px;padding:12px 14px;border-radius:12px;border:1px solid var(--bd);background:var(--c1);transition:border-color .16s ease,transform .16s ease}',
      '.gvp-cl-row:hover{border-color:var(--lav);transform:translateY(-1px)}',
      '.gvp-cl-row-left{display:flex;align-items:flex-start;gap:10px;min-width:0;flex:1}',
      '.gvp-cl-num{min-width:26px;height:26px;border-radius:8px;background:rgba(143,114,255,.16);color:var(--lav-tx);font:700 12.5px/26px system-ui,sans-serif;text-align:center;flex-shrink:0}',
      '.gvp-cl-meta{min-width:0;flex:1}',
      '.gvp-cl-title{font-weight:700;font-size:14.5px;color:var(--tx);word-break:break-word}',
      '.gvp-cl-sub{font-size:12px;color:var(--mu);margin-top:3px;word-break:break-word}',
      '.gvp-cl-open{flex-shrink:0;min-width:78px}',
      '.gvp-cl-code{margin:0;padding:14px 16px;border-radius:12px;border:1px solid var(--bd);background:#0c0c14;color:#e9e7f7;font:13.5px/1.55 Consolas,ui-monospace,SFMono-Regular,Menlo,monospace;overflow-x:auto;white-space:pre;max-width:100%;-webkit-overflow-scrolling:touch}',
      '.gvp-hl-com{color:#7c829d;font-style:italic}',
      '.gvp-hl-str{color:#86efac}',
      '.gvp-hl-kw{color:#c084fc;font-weight:700}',
      '.gvp-hl-num{color:#fbbf24}',
      '.gvp-hl-prep{color:#67e8f9}',
      '@media (max-width:600px){.gvp-cl-row{padding:10px 12px}.gvp-cl-code{font-size:12.5px;padding:12px}}'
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

  async function loadEntries(force) {
    if (state.loading && !force) return;
    if (state.attempted && !force) return;
    state.loading = true;
    state.attempted = true;
    state.err = '';
    try {
      var fetcher = (host && typeof host.authFetch === 'function')
        ? host.authFetch
        : fetch;
      var res = await fetcher('/api/code-library', { credentials: 'same-origin' });
      var data = await res.json().catch(function () { return {}; });
      if (!res.ok || !data.ok) {
        state.err = data.err || ('Unable to load Code Library (HTTP ' + res.status + ').');
        state.loaded = true;
      } else {
        state.entries = Array.isArray(data.entries) ? data.entries : [];
        state.loaded = true;
      }
    } catch (netErr) {
      state.err = 'Unable to connect to Code Library: ' + ((netErr && netErr.message) || 'network error');
      state.loaded = true;
    } finally {
      state.loading = false;
    }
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
        state.viewerErr = data.err || ('Unable to load saved program (HTTP ' + res.status + ').');
      } else {
        state.viewerEntry = data.entry;
      }
    } catch (netErr) {
      state.viewerErr = 'Unable to load program: ' + ((netErr && netErr.message) || 'network error');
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
      return sanitizeTitle(e).toLowerCase().includes(q) ||
        String(e.courseLevel || '').toLowerCase().includes(q);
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
          : 'No programs submitted in ' + esc(activeCat.label) + ' yet. Click <b>Submit</b> in any coding assessment to store your latest code here.') +
        '</p></div>';
    } else {
      listHtml = '<div class="gvp-cl-list">' +
        filtered.map(function (item, idx) {
          var title = sanitizeTitle(item);
          return '<div class="gvp-cl-row">' +
            '<div class="gvp-cl-row-left">' +
            '<span class="gvp-cl-num">' + (idx + 1) + '</span>' +
            '<div class="gvp-cl-meta">' +
            '<div class="gvp-cl-title">' + esc(title) + '</div>' +
            '<div class="gvp-cl-sub">' + esc(activeCat.badge) + ' · ' + esc(item.courseLevel || 'Assessment') + ' · Saved ' + esc(fmtDateTime(item.updatedAt)) + '</div>' +
            '</div></div>' +
            '<button type="button" class="btn gvp-cl-open" data-cl-open-lang="' + esc(item.language) + '" data-cl-open-key="' + esc(item.programKey) + '">Open</button>' +
            '</div>';
        }).join('') +
        '</div>';
    }

    app.innerHTML = host.topbar('<span>CODE LIBRARY</span>') +
      '<div class="wrap gvp-fade-in">' +
      '<div class="apt-head">' +
      '<button type="button" class="btn o" id="cl-home">← Home</button>' +
      '<button type="button" class="btn o" id="cl-refresh">Refresh</button>' +
      '</div>' +
      '<div class="card gvp-panel" style="margin-bottom:14px">' +
      '<div class="gvp-bar-between">' +
      '<div><h2 style="margin:0 0 4px">Code Library</h2><p style="margin:0;color:var(--mu);font-size:13.5px">Select a language and click <b>Open</b> on any saved program to view its full source code.</p></div>' +
      '<input id="cl-search" type="search" placeholder="Filter by program or level..." value="' + esc(state.search) + '" style="min-width:220px;padding:8px 10px;border-radius:8px;border:1px solid var(--bd);background:var(--c2);color:var(--tx)">' +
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
      var outBlock = (item.latestOutput && String(item.latestOutput).trim())
        ? '<div class="card gvp-panel" style="margin-top:14px">' +
          '<h3 style="margin:0 0 8px;font-size:15px">Latest Execution Output</h3>' +
          '<pre class="gvp-cl-code" style="max-height:240px">' + esc(item.latestOutput) + '</pre>' +
          '</div>'
        : '';

      bodyHtml = '<div class="card gvp-panel">' +
        '<div class="gvp-bar-between" style="margin-bottom:14px">' +
        '<div>' +
        '<div class="gvp-brand-eyebrow">' + esc(catMeta.label) + '</div>' +
        '<h2 style="margin:4px 0 6px">' + esc(title) + '</h2>' +
        '<div style="font-size:13px;color:var(--mu)">' +
        'Language: <b>' + esc(catMeta.badge) + '</b> · Course Level: <b>' + esc(item.courseLevel || 'Assessment') + '</b> · Submitted: <b>' + esc(fmtDateTime(item.updatedAt)) + '</b>' +
        '</div></div>' +
        '<button type="button" class="btn" id="cl-view-copy">Copy Code</button>' +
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

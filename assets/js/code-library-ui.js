(function (global) {
  'use strict';

  var CATEGORIES = [
    { id: 'c', label: 'C Programs', badge: 'C' },
    { id: 'cpp', label: 'C++ Programs', badge: 'C++' },
    { id: 'python', label: 'Python Programs', badge: 'Python' },
    { id: 'java', label: 'Java Programs', badge: 'Java' },
    { id: 'sql', label: 'SQL Programs', badge: 'SQL' }
  ];

  var host = null;
  var state = {
    activeLang: 'c',
    search: '',
    loading: false,
    loaded: false,
    attempted: false,
    err: '',
    entries: []
  };

  function init(cfg) {
    host = cfg || {};
  }

  function resetState() {
    state.loading = false;
    state.loaded = false;
    state.attempted = false;
    state.err = '';
    state.entries = [];
  }

  function esc(s) {
    return host && typeof host.esc === 'function'
      ? host.esc(s)
      : String(s == null ? '' : s).replace(/[&<>"]/g, function (c) {
          return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c];
        });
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

  function render() {
    var app = document.getElementById('app');
    if (!app || !host) return;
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
      return String(e.programName || '').toLowerCase().includes(q) ||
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
      listHtml = filtered.map(function (item, idx) {
        var outBlock = (item.latestOutput && String(item.latestOutput).trim())
          ? '<div style="margin-top:10px"><div style="font-size:12px;color:var(--mu);font-weight:700;margin-bottom:4px">Latest Execution Output</div><pre style="margin:0;white-space:pre-wrap;max-height:160px;overflow:auto">' + esc(item.latestOutput) + '</pre></div>'
          : '';
        return '<div class="card gvp-panel" style="margin-bottom:14px">' +
          '<div class="gvp-bar-between" style="margin-bottom:8px">' +
          '<div>' +
          '<h3 style="margin:0 0 4px">' + esc(item.programName) + '</h3>' +
          '<div style="font-size:12.5px;color:var(--mu)">' +
          'Language: <b>' + esc(activeCat.badge) + '</b> · Course Level: <b>' + esc(item.courseLevel || 'Assessment') + '</b> · Submitted: <b>' + esc(fmtDateTime(item.updatedAt)) + '</b>' +
          '</div></div>' +
          '<button type="button" class="btn o gvp-xs-btn" data-cl-copy="' + idx + '">Copy Code</button>' +
          '</div>' +
          '<pre style="margin:0;overflow:auto;max-height:320px;line-height:1.45">' + esc(item.sourceCode) + '</pre>' +
          outBlock +
          '</div>';
      }).join('');
    }

    app.innerHTML = host.topbar('<span>CODE LIBRARY</span>') +
      '<div class="wrap gvp-fade-in">' +
      '<div class="apt-head">' +
      '<button type="button" class="btn o" id="cl-home">← Home</button>' +
      '<button type="button" class="btn o" id="cl-refresh">Refresh</button>' +
      '</div>' +
      '<div class="card gvp-panel" style="margin-bottom:14px">' +
      '<div class="gvp-bar-between">' +
      '<div><h2 style="margin:0 0 4px">Code Library</h2><p style="margin:0;color:var(--mu);font-size:13.5px">Your private repository of latest submitted programs across C, C++, Python, Java, and SQL. Running code does not save here; submitting updates your latest code automatically.</p></div>' +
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
    app.querySelectorAll('[data-cl-copy]').forEach(function (btn) {
      btn.onclick = function () {
        var entry = filtered[Number(btn.dataset.clCopy)];
        if (!entry || !navigator.clipboard) return;
        navigator.clipboard.writeText(entry.sourceCode || '').then(function () {
          btn.textContent = 'Copied ✓';
          setTimeout(function () { btn.textContent = 'Copy Code'; }, 1200);
        }).catch(function () { });
      };
    });
  }

  global.GvpCodeLibraryUI = {
    init: init,
    resetState: resetState,
    loadEntries: loadEntries,
    render: render
  };
})(typeof window !== 'undefined' ? window : globalThis);

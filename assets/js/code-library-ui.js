(function (global) {
  'use strict';

  var CATEGORIES = [
    { id: 'c', label: 'C', badge: 'C' },
    { id: 'cpp', label: 'C++', badge: 'C++' },
    { id: 'python', label: 'Python', badge: 'Python' },
    { id: 'java', label: 'Java', badge: 'Java' },
    { id: 'sql', label: 'SQL', badge: 'SQL' }
  ];

  var STYLE_ID = 'gvp-cl-styles';
  var host = null;
  var msgTimer = null;
  var state = {
    activeLang: 'c',
    search: '',
    loading: false,
    loaded: false,
    attempted: false,
    err: '',
    msg: '',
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

  function clearTransientMsg() {
    if (msgTimer) {
      clearTimeout(msgTimer);
      msgTimer = null;
    }
    state.msg = '';
    if (typeof document !== 'undefined') {
      var banner = document.getElementById('cl-toast-banner');
      if (banner && banner.parentNode) banner.parentNode.removeChild(banner);
    }
  }

  function setTransientMsg(text, ms) {
    clearTransientMsg();
    state.msg = String(text || '');
    if (state.msg && typeof setTimeout === 'function') {
      msgTimer = setTimeout(function () {
        msgTimer = null;
        state.msg = '';
        if (typeof document !== 'undefined') {
          var banner = document.getElementById('cl-toast-banner');
          if (banner && banner.parentNode) banner.parentNode.removeChild(banner);
        }
      }, ms || 3800);
    }
  }

  function resetState() {
    clearTransientMsg();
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

  var CONCEPT_GROUPS = [
    {
      id: 1,
      title: 'Group 1 – Prime Number Concepts',
      concepts: 'Common Concepts: Prime checking, divisibility, nested loops.'
    },
    {
      id: 2,
      title: 'Group 2 – Divisors & Number Properties',
      concepts: 'Common Concepts: Divisors, remainder (%), number properties.'
    },
    {
      id: 3,
      title: 'Group 3 – Series & Sequence',
      concepts: 'Common Concepts: Loop iteration, previous term, next term, cumulative sum.'
    },
    {
      id: 4,
      title: 'Group 4 – Digit Manipulation',
      concepts: 'Common Concepts: % 10, / 10, digit extraction, digit counting.'
    },
    {
      id: 5,
      title: 'Group 5 – Palindrome Concepts',
      concepts: 'Common Concepts: Reverse number, compare original and reversed number, palindrome checking.'
    },
    {
      id: 6,
      title: 'Group 6 – Pattern Printing',
      concepts: 'Common Concepts: Nested loops, rows, columns, incrementing values.'
    },
    {
      id: 7,
      title: 'Group 7 – Mathematical Calculations',
      concepts: 'Common Concepts: Mathematical formulas, conditions, counters, loops.'
    },
    {
      id: 8,
      title: 'Group 8 – Conditional & Special Loop Problems',
      concepts: 'Common Concepts: if, else, %, loop conditions.'
    }
  ];

  // Canonical C Level 2 question index (0-based, Q1=0 .. Q56=55) -> concept group ID(s)
  var C2_INDEX_GROUPS = {
    0: [3],    // Q1 Fibonacci Series
    1: [1],    // Q2 Smallest Prime Number
    2: [1],    // Q3 Prime or Composite Number
    3: [3],    // Q4 Series Sum Calculator
    4: [2],    // Q5 Divisor Sum and Equality Checker
    5: [2],    // Q6 Abundant Number
    6: [8],    // Q7 Leap and Non-Leap Years
    7: [3],    // Q8 Geometric Series
    8: [7],    // Q9 Sum of Squares
    9: [3],    // Q10 Harmonic Series
    10: [4],   // Q11 Digits Count
    11: [6],   // Q12 Square Pattern
    12: [6],   // Q13 Pyramid Pattern
    13: [4],   // Q14 Swap the Digits
    14: [7],   // Q15 Perfect Cubes
    15: [7],   // Q16 Roman Numerals
    16: [3],   // Q17 Sum of N Odd and Even Numbers
    17: [4],   // Q18 Narcissistic Number
    18: [4],   // Q19 Digit Sum Calculator
    19: [6],   // Q20 Alphabet Triangle
    20: [5],   // Q21 Finding the Next Palindrome
    21: [5],   // Q22 Finding Consecutive Palindromic Numbers
    22: [6],   // Q23 Palindromic Right-Angled Triangle
    23: [5],   // Q24 The Palindromic Sum
    24: [6],   // Q25 Multiples of 5 Pattern
    25: [8],   // Q26 Squares of Even and Odd Numbers
    26: [1, 6],// Q27 Prime Pattern (Group 1 & Group 6)
    27: [7],   // Q28 LCM Finder
    28: [2],   // Q29 Perfect Number Detective
    29: [7],   // Q30 Handshake Simulation
    30: [8],   // Q31 Odd or Even Numbers Series
    31: [4],   // Q32 Digit Summation
    32: [8],   // Q33 Vowel Counter (conditional loop)
    33: [4],   // Q34 Digit Incrementer
    34: [6],   // Q35 Printing Pattern in Reverse Order
    35: [7],   // Q36 The Odd Factorial Quest
    36: [3],   // Q37 Series Expansion
    37: [3],   // Q38 Fibonacci Even Number Generator
    38: [3],   // Q39 Exploring the Growth Series
    39: [1],   // Q40 Sum of All Prime Factors
    40: [3],   // Q41 Sum N Odd Natural Numbers
    41: [8],   // Q42 Check Second Even Number
    42: [6],   // Q43 Floyd's Triangle
    43: [2],   // Q44 Automorphic Number
    44: [4],   // Q45 Sum of First and Last Digit
    45: [7],   // Q46 Sum of Even Numbers
    46: [8],   // Q47 XOR Operations
    47: [4],   // Q48 Sum of Middle Digits
    48: [4],   // Q49 Reverse the Digits
    49: [2],   // Q50 Perfect Square
    50: [6],   // Q51 Alphabetical Pattern
    51: [6],   // Q52 Multiples of 5 Pattern Printing
    52: [4],   // Q53 Product of N Digits
    53: [1],   // Q54 Prime Number in Range
    54: [2],   // Q55 Harshad Number
    55: [4]    // Q56 Strong Number
  };

  function classifyConceptGroups(item) {
    var key = String((item && item.programKey) || '').trim();
    var c2m = key.match(/^c2_q_(\d+)$/i);
    if (c2m) {
      var idx = Number(c2m[1]);
      if (C2_INDEX_GROUPS[idx]) return C2_INDEX_GROUPS[idx].slice();
    }
    var title = sanitizeTitle(item).toLowerCase();
    var qtext = String((item && item.questionText) || '').toLowerCase();
    var src = String((item && item.sourceCode) || '').toLowerCase();
    var text = title + ' ' + qtext;

    if (/prime\s*pattern/.test(title)) return [1, 6];
    if (/palindrome\s*check|check\s*palindrome/.test(title)) return [4, 5];
    if (/\bprime\b|composite|prime factor/.test(text)) return [1];
    if (/palindrom/.test(text) && !/triangle|pattern/.test(title)) return [5];
    if (/pattern|triangle|pyramid|floyd|square pattern|reverse order/.test(title)) return [6];
    if (/divisor|abundant|perfect number|automorphic|perfect square|harshad/.test(text)) return [2];
    if (/fibonacci|geometric|harmonic|series|growth|odd and even numbers|odd natural/.test(text)) return [3];
    if (/digit|narcissistic|armstrong|strong number|reverse the|\bswap\b/.test(text) || (/%\s*10/.test(src) && /\/\s*10/.test(src))) return [4];
    if (/sum of squares|perfect cubes|roman|lcm|handshake|factorial|sum of even/.test(text)) return [7];
    if (/leap|odd or even|second even|even and odd|vowel|xor/.test(text)) return [8];

    // Fallback by source-code algorithmic characteristics
    if (/%\s*10/.test(src) && /\/\s*10/.test(src)) return [4];
    if (/(for|while)[\s\S]*?(for|while)/.test(src) && /printf\s*\(\s*"[*#\w\s]*\\n"|print\(/.test(src)) return [6];
    if (/%\s*i\s*==\s*0|%\s*j\s*==\s*0/.test(src)) return [1];
    if (/factorial|lcm|pow\s*\(|sqrt\s*\(/.test(src)) return [7];
    if (/if\s*\(/.test(src)) return [8];
    return [7];
  }

  function stripQPrefix(t) {
    return String(t || '').replace(/^(?:Q\d+|Question\s+\d+)\s*(?:[-–—:]|\.)\s*/i, '').trim();
  }

  function sanitizeTitle(item) {
    var raw = stripQPrefix(String((item && item.programName) || '').split(/\r?\n/)[0].trim());
    var looksLikeCode = /^(#include\b|import\s+|from\s+\S+\s+import\b|package\s+|public\s+class\b|class\s+\w+|using\s+namespace\b|int\s+main\s*\(|void\s+main\s*\(|def\s+\w+\s*\(|SELECT\s+|CREATE\s+|INSERT\s+|UPDATE\s+|DELETE\s+|\/\*|\/\/|--\s|\{|\})/i.test(raw) || raw.length > 140;
    if (raw && !looksLikeCode) return raw;
    var key = String((item && item.programKey) || '').trim();
    var lang = String((item && item.language) || 'Code').toUpperCase();
    var m = key.match(/_q_(\d+)$/i);
    if (m) return lang + ' Program';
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
    var catMeta = getLangMeta(item.language);
    var compBadge = item.completionStatus === 'Completed'
      ? ' <span class="tag Completed" style="margin:0 0 0 6px;font-size:11px">Completed</span>'
      : (item.submissionStatus === 'SAVED' ? ' <span class="tag Unlocked" style="margin:0 0 0 6px;font-size:11px">Custom Snippet</span>' : '');
    return '<div class="gvp-cl-row">' +
      '<div class="gvp-cl-row-left">' +
      '<span class="gvp-cl-num">' + displayIndex + '</span>' +
      '<div class="gvp-cl-meta">' +
      '<div class="gvp-cl-title">' + (labelPrefix ? esc(labelPrefix) + ' — ' : '') + esc(title) + compBadge + '</div>' +
      '<div class="gvp-cl-sub">' + esc(catMeta.badge || activeCatBadge) + ' · ' + esc(item.courseLevel || item.courseName || 'Assessment') + ' · Saved ' + esc(fmtDateTime(item.updatedAt)) + '</div>' +
      '</div></div>' +
      '<div style="display:flex;gap:6px;flex-wrap:wrap">' +
      '<button type="button" class="btn o gvp-cl-open" style="padding:6px 10px;font-size:12.5px" data-cl-open-lang="' + esc(item.language) + '" data-cl-open-key="' + esc(item.programKey) + '">View</button>' +
      '<button type="button" class="btn gvp-cl-edit" style="padding:6px 10px;font-size:12.5px" data-cl-edit-lang="' + esc(item.language) + '" data-cl-edit-key="' + esc(item.programKey) + '">Open in Editor</button>' +
      '<button type="button" class="btn r gvp-cl-del" style="padding:6px 10px;font-size:12.5px" data-cl-del-lang="' + esc(item.language) + '" data-cl-del-key="' + esc(item.programKey) + '">Delete</button>' +
      '</div></div>';
  }

  function renderConceptGroups(filtered, activeCat) {
    var buckets = {};
    CONCEPT_GROUPS.forEach(function (g) { buckets[g.id] = []; });
    var ordered = filtered.slice().sort(function (a, b) {
      var na = String(a.programName || a.programKey || '').trim();
      var nb = String(b.programName || b.programKey || '').trim();
      var cmp = na.localeCompare(nb, undefined, { sensitivity: 'base' });
      if (cmp !== 0) return cmp;
      return String(a.programKey || '').localeCompare(String(b.programKey || ''));
    });
    ordered.forEach(function (item) {
      var gids = classifyConceptGroups(item);
      var seen = {};
      gids.forEach(function (gid) {
        if (!buckets[gid] || seen[gid]) return;
        seen[gid] = true;
        buckets[gid].push(item);
      });
    });
    return CONCEPT_GROUPS.map(function (g) {
      var rows = buckets[g.id] || [];
      var bodyHtml = rows.length
        ? '<div class="gvp-cl-list">' +
          rows.map(function (it, idx) {
            return renderProgramRow(it, idx + 1, activeCat.badge, '');
          }).join('') +
          '</div>'
        : '<p style="margin:0;color:var(--mu);font-size:13px">No saved programs in this group yet.</p>';
      return '<div class="gvp-cl-lvgrp" data-cl-group="' + g.id + '">' +
        '<h3 class="gvp-cl-lvhdr">' + esc(g.title) + ' (' + rows.length + ')</h3>' +
        '<p style="margin:0 0 10px;color:var(--mu);font-size:12.5px">' + esc(g.concepts) + '</p>' +
        bodyHtml +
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

    var counts = { all: state.entries.length, c: 0, cpp: 0, python: 0, java: 0, sql: 0 };
    state.entries.forEach(function (e) {
      if (counts[e.language] != null) counts[e.language]++;
    });

    var activeCat = getLangMeta(state.activeLang === 'all' ? 'c' : state.activeLang);
    var q = state.search.trim().toLowerCase();
    var filtered = state.entries.filter(function (e) {
      if (state.activeLang !== 'all' && e.language !== state.activeLang) return false;
      if (!q) return true;
      var h = inferHierarchy(e);
      var metaSearch = ('level ' + h.levelNumber + ' set ' + h.setNumber + ' question ' + h.questionNumber).toLowerCase();
      return sanitizeTitle(e).toLowerCase().includes(q) ||
        String(e.sourceCode || '').toLowerCase().includes(q) ||
        String(e.courseLevel || '').toLowerCase().includes(q) ||
        String(e.language || '').toLowerCase().includes(q) ||
        metaSearch.includes(q);
    });

    var filterBarHtml = '<div class="ws-cl-filterbar">' +
      '<div class="ws-cl-searchwrap">' +
      '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/></svg>' +
      '<input id="cl-search" type="search" placeholder="Search snippets by title or code..." value="' + esc(state.search) + '">' +
      '</div>' +
      '<select id="cl-lang-sel" class="ws-cl-langsel" aria-label="Filter saved snippets by language">' +
      CATEGORIES.map(function (cat) {
        return '<option value="' + esc(cat.id) + '"' + (cat.id === state.activeLang ? ' selected' : '') + '>' +
          esc(cat.label) + ' (' + (counts[cat.id] || 0) + ')</option>';
      }).join('') +
      '</select>' +
      '</div>';

    var listHtml = '';
    if (state.loading && !state.loaded) {
      listHtml = '<div class="card"><p style="margin:0">Loading saved programs...</p></div>';
    } else if (state.err) {
      listHtml = '<div class="warn">' + esc(state.err) + '</div>';
    } else if (!filtered.length) {
      listHtml = '<div class="card gvp-panel" style="text-align:center;padding:34px 18px">' +
        '<div style="font-size:20px;color:var(--lav-tx);font-weight:800;margin-bottom:6px">&lt;/&gt;</div>' +
        '<p style="margin:0;color:var(--mu);font-size:13.5px">' +
        (state.entries.length
          ? 'No snippets match your search or language filter.'
          : 'No snippets found. Create some in the Practice Arena!') +
        '</p></div>';
    } else if (state.activeLang === 'c') {
      listHtml = renderConceptGroups(filtered, activeCat);
    } else {
      listHtml = '<div class="gvp-cl-lvgrp"><div class="gvp-cl-list">' +
        filtered.map(function (it, idx) {
          return renderProgramRow(it, idx + 1, getLangMeta(it.language).badge, '');
        }).join('') +
        '</div></div>';
    }

    app.innerHTML = host.topbar('<span>CODE LIBRARY</span>') +
      '<div class="wrap gvp-fade-in">' +
      (state.msg ? '<div class="mob-banner" id="cl-toast-banner" style="margin-bottom:12px">' + esc(state.msg) + '</div>' : '') +
      '<div class="gvp-bar-between" style="margin-bottom:14px">' +
      '<div><h2 style="margin:0 0 4px">Code Library</h2><p style="margin:0;color:var(--mu);font-size:13.5px">Your personal cloud-synced repository across devices.</p></div>' +
      '<div style="display:flex;gap:8px;flex-wrap:wrap">' +
      '<button type="button" class="btn" id="cl-new-snippet">+ New Snippet</button>' +
      '<button type="button" class="btn o" id="cl-refresh">Refresh</button>' +
      '</div></div>' +
      filterBarHtml +
      listHtml +
      '</div>' + host.foot;

    host.wireTop();
    var newBtn = document.getElementById('cl-new-snippet');
    if (newBtn && host && typeof host.openPracticeSnippet === 'function') {
      newBtn.onclick = function () {
        var l = (state.activeLang && state.activeLang !== 'all') ? state.activeLang : 'c';
        host.openPracticeSnippet({ language: l, programKey: '', programName: 'New ' + l.toUpperCase() + ' Snippet', sourceCode: '' });
      };
    }
    var refBtn = document.getElementById('cl-refresh');
    if (refBtn) refBtn.onclick = function () {
      clearTransientMsg();
      state.loaded = false;
      state.attempted = false;
      loadEntries(true).then(render);
    };
    var srchEl = document.getElementById('cl-search');
    if (srchEl) {
      var clSrchTimer = null;
      srchEl.oninput = function () {
        state.search = srchEl.value;
        if (clSrchTimer) clearTimeout(clSrchTimer);
        clSrchTimer = setTimeout(function () {
          render();
          var nextInput = document.getElementById('cl-search');
          if (nextInput) {
            nextInput.focus();
            var len = nextInput.value.length;
            nextInput.setSelectionRange(len, len);
          }
        }, 120);
      };
    }
    var langSel = document.getElementById('cl-lang-sel');
    if (langSel) langSel.onchange = function () {
      state.activeLang = langSel.value || 'all';
      render();
    };
    app.querySelectorAll('[data-cl-open-key]').forEach(function (btn) {
      btn.onclick = function () {
        openProgram(btn.dataset.clOpenLang || state.activeLang, btn.dataset.clOpenKey || '');
      };
    });
    app.querySelectorAll('[data-cl-edit-key]').forEach(function (btn) {
      btn.onclick = function () {
        var it = findCachedEntry(btn.dataset.clEditLang, btn.dataset.clEditKey);
        if (it && host && typeof host.openPracticeSnippet === 'function') host.openPracticeSnippet(it);
      };
    });
    app.querySelectorAll('[data-cl-del-key]').forEach(function (btn) {
      btn.onclick = function () {
        var dl = btn.dataset.clDelLang, dk = btn.dataset.clDelKey;
        var it = findCachedEntry(dl, dk);
        var nm = it ? sanitizeTitle(it) : dk;
        var doDel = async function () {
          var fetcher = (host && typeof host.authFetch === 'function') ? host.authFetch : fetch;
          try {
            var r = await fetcher('/api/code-library/delete', {
              method: 'POST',
              credentials: 'same-origin',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ language: dl, programKey: dk })
            });
            var d = await r.json().catch(function () { return {}; });
            if (r.ok && d.ok) {
              state.err = '';
              state.entries = state.entries.filter(function (x) { return !(x.language === dl && x.programKey === dk); });
              setTransientMsg('Deleted "' + nm + '" from Cloud Code Library.');
              if (host && typeof host.onCodeLibDeleted === 'function') host.onCodeLibDeleted(dl, dk);
              render();
            } else {
              state.err = (d && d.err) || ('Delete failed (HTTP ' + r.status + ').');
              render();
            }
          } catch (e) {
            state.err = 'Network error deleting snippet: ' + ((e && e.message) || 'failed');
            render();
          }
        };
        if (host && typeof host.modal === 'function') {
          host.modal('Delete saved snippet <b>' + esc(nm) + '</b> from your Code Library?', [['Delete', doDel, 'r'], ['Cancel', null, 'o']]);
        } else {
          doDel();
        }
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
        '<button type="button" class="btn o" id="cl-view-editor">Open in Practice Editor</button>' +
        '<button type="button" class="btn r" id="cl-view-del">Delete</button>' +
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
    var edBtn = document.getElementById('cl-view-editor');
    if (edBtn && state.viewerEntry && host && typeof host.openPracticeSnippet === 'function') {
      edBtn.onclick = function () { host.openPracticeSnippet(state.viewerEntry); };
    }
    var delV = document.getElementById('cl-view-del');
    if (delV && state.viewerEntry) {
      delV.onclick = function () {
        var curIt = state.viewerEntry;
        var nm = sanitizeTitle(curIt);
        var execDel = async function () {
          var fetcher = (host && typeof host.authFetch === 'function') ? host.authFetch : fetch;
          var r = await fetcher('/api/code-library/delete', {
            method: 'POST',
            credentials: 'same-origin',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ language: curIt.language, programKey: curIt.programKey })
          });
          var d = await r.json().catch(function () { return {}; });
          if (r.ok && d.ok) {
            state.entries = state.entries.filter(function (x) { return !(x.language === curIt.language && x.programKey === curIt.programKey); });
            state.viewerEntry = null;
            setTransientMsg('Deleted "' + nm + '" from Cloud Code Library.');
            if (host && typeof host.onCodeLibDeleted === 'function') host.onCodeLibDeleted(curIt.language, curIt.programKey);
            host.go('codelibrary');
          } else {
            state.viewerErr = (d && d.err) || 'Failed to delete snippet.';
            renderViewer();
          }
        };
        if (host && typeof host.modal === 'function') {
          host.modal('Delete saved snippet <b>' + esc(nm) + '</b> from your Cloud Code Library?', [['Delete', execDel, 'r'], ['Cancel', null, 'o']]);
        } else {
          execDel();
        }
      };
    }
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

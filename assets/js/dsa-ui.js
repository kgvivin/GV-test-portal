(function (global) {
  'use strict';

  const state = {
    dsa: {
      loaded: false,
      loading: false,
      prereqMode: 'open',
      manualUnlock: true,
      rootUnlocked: true,
      lockReason: '',
      levels: [],
      expandedLevels: { dsa1: true },
      selectedLevelId: '',
      tab: 'coding',
      visualMode: 'array',
      visualItems: [12, 24, 38, 51, 67],
      visualStepMsg: 'Click Push, Pop, Enqueue, Dequeue, or Binary Search to animate step by step.',
      visualHighlightIdx: -1,
      problemIdx: 0,
      lang: 'c',
      codeByProb: {},
      customInput: '',
      runOut: null,
      submitting: false,
      submitRes: null,
      showHint: false,
      err: ''
    }
  };

  let host = {
    getUser: () => null,
    getView: () => 'home',
    go: () => {},
    esc: s => String(s || ''),
    topbar: () => '',
    foot: '',
    wireTop: () => {},
    runC: null,
    testLangCode: null,
    runLangCode: null,
    isMobileUiUxEnabled: () => true,
    isMobileProgrammingAllowed: () => false
  };

  function init(cfg) {
    host = Object.assign({}, host, cfg || {});
  }

  function resetState() {
    state.dsa = {
      loaded: false,
      loading: false,
      prereqMode: 'open',
      manualUnlock: true,
      rootUnlocked: true,
      lockReason: '',
      levels: [],
      expandedLevels: { dsa1: true },
      selectedLevelId: '',
      tab: 'coding',
      visualMode: 'array',
      visualItems: [12, 24, 38, 51, 67],
      visualStepMsg: 'Click Push, Pop, Enqueue, Dequeue, or Binary Search to animate step by step.',
      visualHighlightIdx: -1,
      problemIdx: 0,
      lang: 'c',
      codeByProb: {},
      customInput: '',
      runOut: null,
      submitting: false,
      submitRes: null,
      showHint: false,
      err: ''
    };
  }

  function extractYtId(urlOrId) {
    const s = String(urlOrId || '').trim();
    if (/^[A-Za-z0-9_-]{11}$/.test(s)) return s;
    const m = s.match(/(?:youtube\.com\/(?:watch\?(?:.*&)?v=|embed\/|shorts\/)|youtu\.be\/)([A-Za-z0-9_-]{11})/);
    return m ? m[1] : '';
  }

  async function apiJson(url, opts) {
    const r = await fetch(url, Object.assign({ credentials: 'same-origin' }, opts || {}));
    const d = await r.json().catch(() => ({}));
    return { ok: r.ok, status: r.status, data: d };
  }

  async function loadDsaCurriculum(force = false) {
    if (state.dsa.loading || (state.dsa.loaded && !force)) return state.dsa;
    state.dsa.loading = true;
    state.dsa.err = '';
    try {
      const { ok, data } = await apiJson('/api/dsa/curriculum');
      if (ok && data && data.ok) {
        state.dsa.loaded = true;
        state.dsa.prereqMode = data.prereqMode || 'open';
        state.dsa.manualUnlock = !!data.manualUnlock;
        state.dsa.rootUnlocked = data.rootUnlocked !== false;
        state.dsa.lockReason = data.lockReason || '';
        state.dsa.levels = Array.isArray(data.levels) ? data.levels : [];
      } else {
        state.dsa.err = (data && data.err) || 'Unable to load DSA curriculum.';
      }
    } catch (_) {
      state.dsa.err = 'Unable to connect to DSA backend.';
    }
    state.dsa.loading = false;
    if (host.getView() === 'dsa') renderDsaScreen();
    return state.dsa;
  }

  function getProbCodeKey(probId, lang) {
    return String(probId) + '::' + String(lang);
  }

  function renderDsaScreen() {
    const app = document.getElementById('app');
    if (!app) return;
    if (!state.dsa.loaded && !state.dsa.loading) loadDsaCurriculum(true);

    const esc = host.esc;
    const levels = state.dsa.levels || [];
    const selLv = levels.find(l => l.id === state.dsa.selectedLevelId) || null;

    if (selLv) {
      const p = selLv.progress || { videosWatched: {}, problemsPassed: {}, codingPassed: false, assessment: null };
      const problems = Array.isArray(selLv.codingProblems) ? selLv.codingProblems : [];
      const idx = Math.max(0, Math.min(problems.length - 1, state.dsa.problemIdx || 0));
      state.dsa.problemIdx = idx;
      const prob = problems[idx] || null;
      const tab = state.dsa.tab === 'videos' ? 'videos' : (state.dsa.tab === 'visual' ? 'visual' : 'coding');
      let inner = '';

      if (tab === 'visual') {
        const vm = state.dsa.visualMode || 'array';
        const items = Array.isArray(state.dsa.visualItems) ? state.dsa.visualItems : [12, 24, 38, 51, 67];
        const hi = Number(state.dsa.visualHighlightIdx);
        inner = '<div class="card" style="margin-top:10px">' +
          '<div class="gvp-bar-between" style="flex-wrap:wrap;gap:8px;margin-bottom:10px"><div><h3 style="margin:0">DSA Visual Playground</h3><p style="margin:2px 0 0;color:var(--mu);font-size:13px">Interactive step-by-step visualization for Arrays, Stacks, and Queues.</p></div>' +
          '<div class="adm-tabs" style="margin:0">' +
          '<button type="button" class="adm-tab' + (vm === 'array' ? ' on' : '') + '" data-dsa-vmode="array">Array &amp; Search</button>' +
          '<button type="button" class="adm-tab' + (vm === 'stack' ? ' on' : '') + '" data-dsa-vmode="stack">Stack (LIFO)</button>' +
          '<button type="button" class="adm-tab' + (vm === 'queue' ? ' on' : '') + '" data-dsa-vmode="queue">Queue (FIFO)</button>' +
          '</div></div>' +
          '<div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center;padding:14px;border-radius:10px;border:1px solid var(--bd);background:var(--c2);min-height:68px">' +
          (items.length ? items.map((val, idx) => '<div style="min-width:48px;padding:10px 12px;border-radius:8px;text-align:center;font-weight:800;border:2px solid ' + (idx === hi ? '#00e5ff' : 'var(--bd)') + ';background:' + (idx === hi ? 'rgba(0,229,255,0.18)' : 'var(--c1)') + ';transition:transform .2s ease"><div style="font-size:15px">' + esc(val) + '</div><div style="font-size:10px;color:var(--mu)">[' + idx + ']</div></div>').join('') : '<span style="color:var(--mu)">Structure is empty. Add an element below.</span>') +
          '</div>' +
          '<div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:10px;align-items:center">' +
          '<input id="dsa-vis-val" type="number" placeholder="Value (e.g. 42)" style="width:130px;padding:7px 10px;border-radius:8px;border:1px solid var(--bd);background:var(--c2);color:var(--tx)">' +
          '<button type="button" class="btn" id="dsa-vis-add">' + (vm === 'stack' ? 'Push' : (vm === 'queue' ? 'Enqueue' : 'Append')) + '</button>' +
          '<button type="button" class="btn o" id="dsa-vis-rem">' + (vm === 'stack' ? 'Pop' : (vm === 'queue' ? 'Dequeue' : 'Remove Last')) + '</button>' +
          (vm === 'array' ? '<button type="button" class="btn o" id="dsa-vis-search">Binary Search</button>' : '') +
          '<button type="button" class="btn o" id="dsa-vis-reset">Reset</button>' +
          '</div>' +
          '<div class="given" style="margin-top:10px;font-size:13px" id="dsa-vis-msg">' + esc(state.dsa.visualStepMsg || '') + '</div>' +
          '</div>';
      } else if (tab === 'videos') {
        const vids = selLv.videos || [];
        inner =
          '<div class="card gvp-panel">' +
          '<div class="gvp-bar-between"><h3 style="margin:0">' + esc(selLv.title) + ' — Video Lessons</h3>' +
          '<span class="tag Unlocked" style="margin:0">' + vids.length + ' Video(s)</span></div>' +
          (selLv.overview ? '<p style="color:var(--mu);margin:8px 0 12px">' + esc(selLv.overview) + '</p>' : '') +
          (vids.length
            ? '<div class="cards">' + vids.map(v => {
              const yt = extractYtId(v.url);
              const watched = !!(p.videosWatched && p.videosWatched[v.id]);
              return '<div class="card">' +
                '<b>' + esc(v.title) + '</b>' +
                (yt
                  ? '<div class="yt-wrap" style="margin:10px 0"><iframe src="https://www.youtube.com/embed/' + encodeURIComponent(yt) + '?rel=0&playsinline=1" title="' + esc(v.title) + '" allowfullscreen></iframe></div>'
                  : '<div style="margin:8px 0"><a class="btn o" target="_blank" rel="noopener" href="' + esc(v.url) + '">Open Video Lesson ↗</a></div>') +
                '<button type="button" class="btn ' + (watched ? 'o' : '') + ' gvp-xs-btn" data-dsa-watch="' + esc(v.id) + '">' + (watched ? 'Watched ✓' : 'Mark Watched') + '</button></div>';
            }).join('') + '</div>'
            : '<div class="tc" style="color:var(--mu)">No videos configured for this level yet. Add verified YouTube links in <b>Admin Settings → Courses &amp; DSA</b>.</div>') +
          '</div>';
      } else {
        if (!prob) {
          inner = '<div class="card"><p style="color:var(--mu);margin:0">No coding problems configured for this level yet.</p></div>';
        } else {
          const lang = ['c', 'python', 'cpp', 'java'].includes(state.dsa.lang) ? state.dsa.lang : 'c';
          const codeKey = getProbCodeKey(prob.id, lang);
          const tpls = prob.templates || {};
          if (state.dsa.codeByProb[codeKey] == null) {
            state.dsa.codeByProb[codeKey] = tpls[lang] || '';
          }
          if (!state.dsa.customInput && state.dsa.customInput !== '') state.dsa.customInput = prob.sampleInput || '';
          const isProbPassed = !!(p.problemsPassed && p.problemsPassed[prob.id]);
          const sr = (state.dsa.submitRes && state.dsa.submitRes.problemId === prob.id) ? state.dsa.submitRes : null;

          const probPills = problems.map((pr, pi) => {
            const ok = !!(p.problemsPassed && p.problemsPassed[pr.id]);
            return '<button type="button" class="adm-tab' + (pi === idx ? ' on' : '') + '" data-dsa-prob="' + pi + '">Problem ' + (pi + 1) + ': ' + esc(pr.title) + (ok ? ' ✓' : '') + '</button>';
          }).join('');

          const runHtml = state.dsa.runOut
            ? '<div class="given" style="margin-top:10px"><b>Run Output (' + esc(state.dsa.runOut.lang.toUpperCase()) + '):</b>' +
              (state.dsa.runOut.err ? '<div class="diag" style="margin-top:6px">' + esc(state.dsa.runOut.err) + '</div>' : '') +
              '<pre style="margin:6px 0 0">' + esc(state.dsa.runOut.out || '(no stdout output)') + '</pre></div>'
            : '';

          const srEval = (sr && typeof window !== 'undefined' && window.GvpScoring)
            ? window.GvpScoring.scoreTestCases(sr.passedCount, sr.totalCount, { requireAll: true })
            : null;
          const srScore = sr ? (sr.score != null ? sr.score : (srEval ? srEval.score : Number(sr.passedCount || 0) * 10)) : 0;
          const srMax = sr ? (sr.maxScore != null ? sr.maxScore : (srEval ? srEval.maxScore : Number(sr.totalCount || 0) * 10)) : 0;
          const srStatus = sr ? (sr.status || (sr.allPassed ? 'PASS' : 'NOT PASS')) : 'NOT PASS';

          const testResHtml = sr
            ? '<div class="given" style="margin-top:12px;border-left:4px solid ' + (sr.allPassed ? 'var(--ok)' : 'var(--bad)') + '">' +
              '<div class="gvp-bar-between"><b>' + (sr.allPassed ? 'All Test Cases Passed ✓ (' + sr.passedCount + '/' + sr.totalCount + ')' : 'Validation Failed (' + sr.passedCount + '/' + sr.totalCount + ' Passed)') + ' · Score: ' + srScore + ' / ' + srMax + '</b>' +
              '<span class="tag ' + (sr.allPassed ? 'Completed' : 'InProgress') + '" style="margin:0">' + esc(srStatus) + (sr.allPassed ? ' ✓' : ' ✗') + '</span></div>' +
              '<div style="display:grid;gap:8px;margin-top:10px">' +
              (sr.testResults || []).map(tr =>
                '<div class="tc" style="margin:0;border-left:3px solid ' + (tr.passed ? 'var(--ok)' : 'var(--bad)') + '">' +
                '<div class="gvp-bar-between"><b>' + esc(tr.name) + '</b><span class="' + (tr.passed ? 'p' : 'f') + '">' + (tr.passed ? 'Passed ✓' : 'Failed ✗') + '</span></div>' +
                (!tr.isHidden
                  ? '<div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(160px,1fr));gap:8px;margin-top:6px;font-size:12.5px">' +
                    '<div><span style="color:var(--mu)">Input:</span><pre style="margin:4px 0 0">' + esc(tr.input) + '</pre></div>' +
                    '<div><span style="color:var(--mu)">Expected Output:</span><pre style="margin:4px 0 0">' + esc(tr.expected) + '</pre></div>' +
                    '<div><span style="color:var(--mu)">Actual Output:</span><pre style="margin:4px 0 0">' + esc(tr.actual || '(empty)') + '</pre></div></div>'
                  : '<div style="font-size:12.5px;color:var(--mu);margin-top:4px">' + esc(tr.actual) + '</div>') +
                '</div>'
              ).join('') + '</div></div>'
            : '';

          inner =
            '<div class="adm-tabs" style="margin-bottom:12px">' + probPills + '</div>' +
            '<div class="gvp-dsa-split">' +
            '<div class="card gvp-panel">' +
            '<div class="gvp-bar-between"><h2 style="margin:0">' + esc(prob.title) + '</h2>' +
            '<span class="tag ' + (isProbPassed ? 'Completed' : 'Unlocked') + '" style="margin:0">' + esc(prob.difficulty || 'Medium') + (isProbPassed ? ' · Completed ✓' : '') + '</span></div>' +
            '<h3 style="margin:12px 0 4px">Problem Description</h3><p style="margin:0">' + esc(prob.description) + '</p>' +
            '<h3 style="margin:12px 0 4px">Input Format</h3><p style="margin:0;color:var(--mu)">' + esc(prob.inputFormat || '') + '</p>' +
            '<h3 style="margin:12px 0 4px">Output Format</h3><p style="margin:0;color:var(--mu)">' + esc(prob.outputFormat || '') + '</p>' +
            '<h3 style="margin:12px 0 4px">Constraints</h3><div class="given" style="margin:4px 0 0;font-size:13px">' + esc(prob.constraints || '') + '</div>' +
            '<h3 style="margin:12px 0 4px">Sample Test Case</h3>' +
            '<div class="given" style="margin:4px 0 0">' +
            '<div><b>Sample Input:</b><pre>' + esc(prob.sampleInput || '') + '</pre></div>' +
            '<div style="margin-top:6px"><b>Expected Output:</b><pre>' + esc(prob.expectedOutput || '') + '</pre></div></div>' +
            (prob.hint ? '<div style="margin-top:10px"><button type="button" class="btn o gvp-xs-btn" id="dsa-hint-btn">' + (state.dsa.showHint ? 'Hide Hint' : 'Show Hint') + '</button>' + (state.dsa.showHint ? '<div class="given" style="margin-top:6px">' + esc(prob.hint) + '</div>' : '') + '</div>' : '') +
            '</div>' +
            '<div class="card gvp-panel ws-dsa-editor-card">' +
            '<div class="ws-mob-prog-disabled"><b>Mobile Programming Disabled</b><br>DSA coding editor &amp; execution on mobile are disabled by the Administrator. Video Lessons remain accessible above, or open WS Portal on a Desktop/Laptop to write and validate solutions.</div>' +
            '<div class="ws-dsa-ed-wrap">' +
            '<div class="gvp-bar-between" style="margin-bottom:8px"><b>Code Editor</b>' +
            '<select id="dsa-lang-sel" style="padding:5px 10px;border-radius:7px;border:1px solid var(--bd);background:var(--c2);color:var(--tx)">' +
            '<option value="c"' + (lang === 'c' ? ' selected' : '') + '>C (JSCPP)</option>' +
            '<option value="python"' + (lang === 'python' ? ' selected' : '') + '>Python</option>' +
            '<option value="cpp"' + (lang === 'cpp' ? ' selected' : '') + '>C++</option>' +
            '<option value="java"' + (lang === 'java' ? ' selected' : '') + '>Java</option>' +
            '</select></div>' +
            '<textarea id="dsa-code-inp" rows="12" spellcheck="false" style="width:100%;font-family:Consolas,monospace;font-size:13px;padding:12px;border-radius:8px;border:1px solid var(--bd);background:var(--c2);color:var(--tx);line-height:1.45">' + esc(state.dsa.codeByProb[codeKey] || '') + '</textarea>' +
            '<div style="margin-top:10px"><label style="font-size:12px;color:var(--mu);font-weight:700">Sample / Custom Input</label>' +
            '<textarea id="dsa-cin" rows="3" spellcheck="false" style="width:100%;margin-top:4px;font-family:Consolas,monospace;font-size:12.5px;padding:8px;border-radius:8px;border:1px solid var(--bd);background:var(--c2);color:var(--tx)">' + esc(state.dsa.customInput != null ? state.dsa.customInput : (prob.sampleInput || '')) + '</textarea></div>' +
            '<div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:10px">' +
            '<button type="button" class="btn o" id="dsa-code-run"' + (state.dsa.submitting ? ' disabled' : '') + '>Run Code</button>' +
            '<button type="button" class="btn" id="dsa-code-sub"' + (state.dsa.submitting ? ' disabled' : '') + '>' + (state.dsa.submitting ? 'Validating Test Cases...' : 'Submit & Validate') + '</button>' +
            '</div>' +
            runHtml +
            testResHtml +
            '</div></div></div>';
        }
      }

      const dsaMobUx = typeof host.isMobileUiUxEnabled === 'function' ? host.isMobileUiUxEnabled(selLv.id) : true;
      const dsaMobProg = typeof host.isMobileProgrammingAllowed === 'function' ? host.isMobileProgrammingAllowed(selLv.id) : false;

      app.innerHTML = host.topbar('<span>DSA · ' + esc(selLv.title) + '</span>') +
        '<div class="wrap gvp-fade-in" id="dsa-workspace-root" data-ws-mob-ux="' + (dsaMobUx ? 'on' : 'off') + '" data-ws-mob-prog="' + (dsaMobProg ? 'on' : 'off') + '">' +
        '<div class="apt-head" style="justify-content:space-between;flex-wrap:wrap;gap:8px"><button type="button" class="btn o" id="dsa-back-levels">← DSA Roadmap</button>' +
        '<div style="display:flex;gap:8px;align-items:center">' +
        '<button type="button" class="btn o gvp-xs-btn" id="dsa-fs-btn">⛶ Fullscreen</button>' +
        '<span class="tag ' + (p.assessment && p.assessment.passed ? 'Completed' : 'Unlocked') + '">' + (p.assessment && p.assessment.passed ? 'Completed ✓' : (p.passedCount || 0) + ' / ' + (p.totalProblems || 0) + ' Problems Solved') + '</span>' +
        '</div></div>' +
        '<h2 style="margin:0 0 8px">' + esc(selLv.title) + '</h2>' +
        '<div class="adm-tabs">' +
        '<button type="button" class="adm-tab' + (tab === 'coding' ? ' on' : '') + '" data-dsa-tab="coding">Coding Practice &amp; Problems (' + problems.length + ')</button>' +
        '<button type="button" class="adm-tab' + (tab === 'videos' ? ' on' : '') + '" data-dsa-tab="videos">Video Lessons (' + (selLv.videos || []).length + ')</button>' +
        '<button type="button" class="adm-tab' + (tab === 'visual' ? ' on' : '') + '" data-dsa-tab="visual">Visual Playground</button>' +
        '</div>' + inner + '</div>' + host.foot;

      host.wireTop();
      const fsBtn = document.getElementById('dsa-fs-btn');
      if (fsBtn && typeof host.toggleFullscreen === 'function') {
        fsBtn.onclick = () => host.toggleFullscreen(document.getElementById('dsa-workspace-root'));
      }
      const backBtn = document.getElementById('dsa-back-levels');
      if (backBtn) backBtn.onclick = () => { state.dsa.selectedLevelId = ''; state.dsa.runOut = null; state.dsa.submitRes = null; renderDsaScreen(); };
      app.querySelectorAll('[data-dsa-tab]').forEach(b => b.onclick = () => { state.dsa.tab = b.dataset.dsaTab; renderDsaScreen(); });
      app.querySelectorAll('[data-dsa-vmode]').forEach(b => b.onclick = () => {
        state.dsa.visualMode = b.dataset.dsaVmode;
        state.dsa.visualHighlightIdx = -1;
        state.dsa.visualStepMsg = 'Switched to ' + state.dsa.visualMode.toUpperCase() + ' visualizer.';
        renderDsaScreen();
      });
      const vAdd = document.getElementById('dsa-vis-add');
      if (vAdd) vAdd.onclick = () => {
        const inp = document.getElementById('dsa-vis-val');
        const val = Number(inp && inp.value !== '' ? inp.value : Math.floor(10 + Math.random() * 89));
        state.dsa.visualItems = [...(state.dsa.visualItems || []), val];
        state.dsa.visualHighlightIdx = state.dsa.visualItems.length - 1;
        state.dsa.visualStepMsg = 'Inserted ' + val + ' at index ' + state.dsa.visualHighlightIdx + '.';
        renderDsaScreen();
      };
      const vRem = document.getElementById('dsa-vis-rem');
      if (vRem) vRem.onclick = () => {
        const arr = [...(state.dsa.visualItems || [])];
        if (!arr.length) { state.dsa.visualStepMsg = 'Nothing to remove — structure is empty.'; renderDsaScreen(); return; }
        const removed = state.dsa.visualMode === 'queue' ? arr.shift() : arr.pop();
        state.dsa.visualItems = arr;
        state.dsa.visualHighlightIdx = -1;
        state.dsa.visualStepMsg = (state.dsa.visualMode === 'queue' ? 'Dequeued ' : 'Popped ') + removed + '.';
        renderDsaScreen();
      };
      const vSearch = document.getElementById('dsa-vis-search');
      if (vSearch) vSearch.onclick = () => {
        const arr = [...(state.dsa.visualItems || [])].sort((a, b) => a - b);
        state.dsa.visualItems = arr;
        const inp = document.getElementById('dsa-vis-val');
        const target = Number(inp && inp.value !== '' ? inp.value : arr[Math.floor(arr.length / 2)]);
        let lo = 0, hi = arr.length - 1, found = -1, steps = [];
        while (lo <= hi) {
          const mid = Math.floor((lo + hi) / 2);
          steps.push('mid=' + mid + ' (' + arr[mid] + ')');
          if (arr[mid] === target) { found = mid; break; }
          if (arr[mid] < target) lo = mid + 1; else hi = mid - 1;
        }
        state.dsa.visualHighlightIdx = found;
        state.dsa.visualStepMsg = 'Sorted array & Binary Search for ' + target + ': ' + steps.join(' → ') + (found >= 0 ? ' · Found at [' + found + ']!' : ' · Not found.');
        renderDsaScreen();
      };
      const vReset = document.getElementById('dsa-vis-reset');
      if (vReset) vReset.onclick = () => {
        state.dsa.visualItems = [12, 24, 38, 51, 67];
        state.dsa.visualHighlightIdx = -1;
        state.dsa.visualStepMsg = 'Reset visualizer to [12, 24, 38, 51, 67].';
        renderDsaScreen();
      };
      app.querySelectorAll('[data-dsa-watch]').forEach(b => b.onclick = async () => {
        const res = await apiJson('/api/dsa/video-watch', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ levelId: selLv.id, videoId: b.dataset.dsaWatch })
        });
        if (res.ok && res.data.levels) {
          state.dsa.levels = res.data.levels;
          renderDsaScreen();
          if (host && typeof host.onDsaChanged === 'function') host.onDsaChanged(getProgressSnapshot());
        }
      });
      app.querySelectorAll('[data-dsa-prob]').forEach(b => b.onclick = () => {
        state.dsa.problemIdx = Number(b.dataset.dsaProb || 0);
        const np = problems[state.dsa.problemIdx];
        state.dsa.customInput = np ? (np.sampleInput || '') : '';
        state.dsa.runOut = null;
        state.dsa.submitRes = null;
        state.dsa.showHint = false;
        renderDsaScreen();
      });

      const codeEl = document.getElementById('dsa-code-inp');
      const cinEl = document.getElementById('dsa-cin');
      const langSel = document.getElementById('dsa-lang-sel');
      if (codeEl && prob) {
        const ck = getProbCodeKey(prob.id, state.dsa.lang);
        codeEl.oninput = () => { state.dsa.codeByProb[ck] = codeEl.value; };
        codeEl.onkeydown = (e) => {
          if (e.key === 'Tab') {
            e.preventDefault();
            const s = codeEl.selectionStart, end = codeEl.selectionEnd;
            codeEl.value = codeEl.value.slice(0, s) + '  ' + codeEl.value.slice(end);
            codeEl.selectionStart = codeEl.selectionEnd = s + 2;
            state.dsa.codeByProb[ck] = codeEl.value;
          }
        };
      }
      if (cinEl) cinEl.oninput = () => { state.dsa.customInput = cinEl.value; };
      if (langSel) langSel.onchange = () => { state.dsa.lang = langSel.value; state.dsa.runOut = null; state.dsa.submitRes = null; renderDsaScreen(); };
      const hintBtn = document.getElementById('dsa-hint-btn');
      if (hintBtn) hintBtn.onclick = () => { state.dsa.showHint = !state.dsa.showHint; renderDsaScreen(); };

      const runBtn = document.getElementById('dsa-code-run');
      if (runBtn && prob) runBtn.onclick = async () => {
        if (typeof window !== 'undefined' && window.innerWidth <= 767 && typeof host.isMobileProgrammingAllowed === 'function' && !host.isMobileProgrammingAllowed(selLv.id)) {
          state.dsa.runOut = { lang: state.dsa.lang || 'c', out: '', err: 'Mobile Programming is disabled by Administrator.', ok: false };
          renderDsaScreen();
          return;
        }
        const lang = state.dsa.lang || 'c';
        const code = codeEl ? codeEl.value : '';
        const input = cinEl ? cinEl.value : (prob.sampleInput || '');
        state.dsa.submitting = true;
        renderDsaScreen();
        let outRes;
        if (lang === 'c' && typeof host.runC === 'function') {
          outRes = await host.runC(code, input);
        } else if (typeof host.runLangCode === 'function') {
          outRes = await host.runLangCode(lang, code, input);
        } else {
          outRes = { ok: false, out: '', err: 'Runner unavailable.' };
        }
        state.dsa.submitting = false;
        const errFallback = (!outRes || !outRes.ok)
          ? (String((outRes && outRes.err) || '').trim() || String((outRes && outRes.out) || '').trim() || 'Execution failed without error output.')
          : String((outRes && outRes.err) || '');
        state.dsa.runOut = { lang, out: (outRes && outRes.out) || '', err: errFallback, ok: !!(outRes && outRes.ok) };
        if (typeof host.playSound === 'function') host.playSound(outRes.ok ? 'run' : 'error');
        renderDsaScreen();
      };

      const subBtn = document.getElementById('dsa-code-sub');
      if (subBtn && prob) subBtn.onclick = async () => {
        if (typeof window !== 'undefined' && window.innerWidth <= 767 && typeof host.isMobileProgrammingAllowed === 'function' && !host.isMobileProgrammingAllowed(selLv.id)) {
          renderDsaScreen();
          return;
        }
        const lang = state.dsa.lang || 'c';
        const code = codeEl ? codeEl.value : '';
        state.dsa.submitting = true;
        state.dsa.runOut = null;
        renderDsaScreen();

        let clientResults = null;
        if (lang === 'c') {
          if (typeof host.testLangCode !== 'function') {
            state.dsa.submitting = false;
            renderDsaScreen();
            return;
          }
          const inputs = [prob.sampleInput || '', ...(prob.hiddenTests || []).map(t => t.input || '')];
          clientResults = await host.testLangCode('c', code, inputs);
        }

        const res = await apiJson('/api/dsa/assess', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            levelId: selLv.id,
            problemId: prob.id,
            lang,
            code,
            clientResults
          })
        });
        state.dsa.submitting = false;
        if (res.ok && res.data && res.data.ok) {
          state.dsa.levels = res.data.levels || state.dsa.levels;
          state.dsa.submitRes = res.data;
          if (typeof host.playSound === 'function') host.playSound(res.data.allPassed ? 'pass' : 'error');
          if (host && typeof host.onDsaChanged === 'function') host.onDsaChanged(getProgressSnapshot());
        } else {
          if (typeof host.playSound === 'function') host.playSound('error');
          const errTotal = 1 + (prob.hiddenTests || []).length;
          state.dsa.submitRes = {
            problemId: prob.id,
            allPassed: false,
            passedCount: 0,
            totalCount: errTotal,
            score: 0,
            maxScore: errTotal * 10,
            status: 'NOT PASS',
            testResults: [{ name: 'Submission Error', isHidden: false, input: '', expected: '', actual: (res.data && res.data.err) || 'Validation failed.', passed: false }]
          };
        }
        renderDsaScreen();
      };
      return;
    }

    const doneCount = levels.filter(l => l.progress && l.progress.assessment && l.progress.assessment.passed).length;
    const totalProbsAll = levels.reduce((a, l) => a + (Array.isArray(l.codingProblems) ? l.codingProblems.length : 0), 0);
    const totalSolvedAll = levels.reduce((a, l) => a + Number((l.progress && l.progress.passedCount) || 0), 0);
    const diffClass = d => /hard/i.test(d) ? 'ws-diff-hard' : (/easy/i.test(d) ? 'ws-diff-easy' : 'ws-diff-medium');

    app.innerHTML = host.topbar('<span>DATA STRUCTURES &amp; ALGORITHMS</span>') +
      '<div class="wrap gvp-fade-in">' +
      '<div class="apt-head" style="justify-content:space-between;flex-wrap:wrap;gap:8px">' +
      '<button type="button" class="btn o" id="dsa-home">← Home</button>' +
      '<span class="tag Completed">' + totalSolvedAll + ' / ' + totalProbsAll + ' Problems Solved · ' + doneCount + ' / ' + levels.length + ' Levels Completed</span>' +
      '</div>' +
      '<div class="card gvp-panel" style="margin-bottom:14px">' +
      '<h2 style="margin:0 0 6px">Data Structures &amp; Algorithms (DSA) — Roadmap &amp; Coding Labs</h2>' +
      '<p style="color:var(--mu);margin:0">All 8 DSA modules are completely unlocked. Expand any level below to inspect coding problems, solve Open + Hidden test cases, or watch video lessons.</p>' +
      (state.dsa.err ? '<div class="warn" style="margin-top:10px">' + esc(state.dsa.err) + '</div>' : '') +
      '</div>' +
      (state.dsa.loading ? '<div class="card"><p>Loading DSA curriculum...</p></div>' :
        '<div class="ws-roadmap">' + levels.map(lv => {
          const pr = lv.progress || {};
          const probs = Array.isArray(lv.codingProblems) ? lv.codingProblems : [];
          const isExpanded = !!state.dsa.expandedLevels[lv.id];
          const passedProbs = Number(pr.passedCount || 0);
          const totProbs = probs.length;
          return '<div class="ws-roadmap-lv' + (isExpanded ? ' open' : '') + '">' +
            '<button type="button" class="ws-roadmap-head" data-dsa-toggle="' + esc(lv.id) + '" aria-expanded="' + (isExpanded ? 'true' : 'false') + '">' +
            '<div style="flex:1;min-width:220px">' +
            '<div style="font-size:12px;color:var(--lav-tx);font-weight:700">MODULE ' + Number(lv.levelNum || 1) + ' · OPEN ACCESS</div>' +
            '<div style="font-size:16px;font-weight:800;margin-top:2px">' + esc(lv.title) + '</div>' +
            '<div style="font-size:12.5px;color:var(--mu);margin-top:3px">' + esc((lv.topics || []).join(' · ')) + '</div>' +
            '</div>' +
            '<div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap">' +
            '<span class="tag ' + (passedProbs >= totProbs && totProbs > 0 ? 'Completed' : 'Unlocked') + '" style="margin:0">' + passedProbs + ' / ' + totProbs + ' Solved</span>' +
            '<span class="btn o" style="padding:5px 10px;font-size:12px">' + (isExpanded ? '▲ Collapse' : '▼ Expand') + '</span>' +
            '</div></button>' +
            (isExpanded
              ? '<div class="ws-roadmap-body">' +
                probs.map((prob, pi) => {
                  const pOk = !!(pr.problemsPassed && pr.problemsPassed[prob.id]);
                  const diff = prob.difficulty || 'Medium';
                  return '<div class="ws-q-item">' +
                    '<div style="flex:1;min-width:200px">' +
                    '<div style="font-weight:700;font-size:14px">' + esc(prob.title) + (pOk ? ' <span class="tag Completed" style="margin:0 0 0 6px;font-size:11px">Solved ✓</span>' : '') + '</div>' +
                    '<div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap;margin-top:4px">' +
                    '<span class="ws-diff-badge ' + diffClass(diff) + '">' + esc(diff) + '</span>' +
                    '<span style="font-size:12px;color:var(--mu)">1 Open + ' + (Array.isArray(prob.hiddenTests) ? prob.hiddenTests.length : 0) + ' Hidden Test Cases</span>' +
                    '</div></div>' +
                    '<button type="button" class="btn" data-dsa-solve="' + esc(lv.id) + '" data-dsa-pi="' + pi + '">' + (pOk ? 'Review Code' : 'Solve Problem →') + '</button>' +
                    '</div>';
                }).join('') +
                '<div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:6px">' +
                '<button type="button" class="btn o" data-dsa-open-vids="' + esc(lv.id) + '">Watch Module Videos (' + (lv.videos || []).length + ')</button>' +
                '</div></div>'
              : '') +
            '</div>';
        }).join('') + '</div>') +
      '</div>' + host.foot;

    host.wireTop();
    const hb = document.getElementById('dsa-home');
    if (hb) hb.onclick = () => host.go('home');
    app.querySelectorAll('[data-dsa-toggle]').forEach(b => b.onclick = () => {
      const id = b.dataset.dsaToggle;
      state.dsa.expandedLevels[id] = !state.dsa.expandedLevels[id];
      renderDsaScreen();
    });
    app.querySelectorAll('[data-dsa-solve]').forEach(b => b.onclick = () => {
      state.dsa.selectedLevelId = b.dataset.dsaSolve;
      state.dsa.tab = 'coding';
      state.dsa.problemIdx = Number(b.dataset.dsaPi || 0);
      const picked = (state.dsa.levels || []).find(l => l.id === state.dsa.selectedLevelId);
      const firstProb = picked && picked.codingProblems && picked.codingProblems[state.dsa.problemIdx];
      state.dsa.customInput = firstProb ? (firstProb.sampleInput || '') : '';
      state.dsa.runOut = null;
      state.dsa.submitRes = null;
      state.dsa.showHint = false;
      renderDsaScreen();
    });
    app.querySelectorAll('[data-dsa-open-vids]').forEach(b => b.onclick = () => {
      state.dsa.selectedLevelId = b.dataset.dsaOpenVids;
      state.dsa.tab = 'videos';
      state.dsa.problemIdx = 0;
      state.dsa.runOut = null;
      state.dsa.submitRes = null;
      state.dsa.showHint = false;
      renderDsaScreen();
    });
  }

  function renderAboutScreen() {
    const app = document.getElementById('app');
    if (!app) return;
    const offers = [
      'Structured Programming Courses (C, C++, Python, Java, Linux)',
      'Aptitude Learning (14 Levels · 50 Randomized MCQs Each)',
      'Data Structures & Algorithms (Coding-Only Practice)',
      'Real Test-Case Code Execution & Validation',
      'Video Lessons with Previous/Next Navigation',
      'Persistent Multi-Device Progress Sync'
    ];
    app.innerHTML = host.topbar('<span>ABOUT US</span>') +
      '<div class="wrap gvp-fade-in">' +
      '<div class="apt-head"><button type="button" class="btn o" id="abt-back">← Back</button></div>' +
      '<div class="card gvp-panel" style="border-left:4px solid var(--lav)">' +
      '<div class="gvp-brand-eyebrow">ABOUT WS PORTAL</div>' +
      '<h1 style="margin:4px 0 8px;font-size:24px">Welcome to the Way to Success Portal.</h1>' +
      '<p class="gvp-tagline" style="margin:0 0 10px;font-weight:700">Learn. Practice. Improve. Achieve.</p>' +
      '<p style="color:var(--mu);margin:0">A personal learning platform designed to strengthen programming foundations, aptitude problem-solving, and data structures through genuine assessment validation.</p>' +
      '</div>' +
      '<div class="card gvp-panel" style="margin-top:14px">' +
      '<h2 style="margin:0 0 8px">Our Mission</h2>' +
      '<p style="color:var(--mu);margin:0">Provide a clean, distraction-free learning environment where progress is earned strictly by passing real coding test cases and aptitude assessments.</p>' +
      '</div>' +
      '<div class="card gvp-panel" style="margin-top:14px">' +
      '<h2 style="margin:0 0 10px">What We Offer</h2>' +
      '<div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(220px,1fr));gap:10px">' +
      offers.map(o => '<div class="tc" style="margin:0"><b>' + host.esc(o) + '</b></div>').join('') +
      '</div></div>' +
      '<div class="card gvp-panel" style="margin-top:14px">' +
      '<h2 style="margin:0 0 6px">Created By</h2>' +
      '<p style="margin:0"><b>Vivin</b><br><span style="color:var(--mu)">Developer &amp; Student</span></p>' +
      '</div></div>' + host.foot;
    host.wireTop();
    const bk = document.getElementById('abt-back');
    if (bk) bk.onclick = () => host.go(host.getUser() ? 'home' : 'login');
  }

  function getProgressSnapshot() {
    const snap = {};
    (state.dsa.levels || []).forEach(lv => {
      if (!lv || !lv.id) return;
      const p = lv.progress || {};
      snap[String(lv.id)] = {
        videosWatched: Object.assign({}, p.videosWatched || {}),
        problemsPassed: Object.assign({}, p.problemsPassed || {}),
        codingPassed: !!p.codingPassed,
        assessment: p.assessment ? Object.assign({}, p.assessment) : null
      };
    });
    return snap;
  }

  function applyCloudDsaMap(cloudMap) {
    if (!cloudMap || typeof cloudMap !== 'object' || !Array.isArray(state.dsa.levels)) return;
    let changed = false;
    state.dsa.levels = state.dsa.levels.map((lv, idx) => {
      const inc = cloudMap[lv.id];
      if (!inc || typeof inc !== 'object') return lv;
      const p = lv.progress || {};
      const videosWatched = Object.assign({}, inc.videosWatched || {}, p.videosWatched || {});
      const problemsPassed = Object.assign({}, inc.problemsPassed || {}, p.problemsPassed || {});
      const codingPassed = !!(p.codingPassed || inc.codingPassed);
      let assessment = p.assessment || null;
      if (inc.assessment && typeof inc.assessment === 'object') {
        if (!assessment || (inc.assessment.passed && !assessment.passed) || Number(inc.assessment.earned || 0) > Number(assessment.earned || 0)) {
          assessment = Object.assign({}, inc.assessment);
        }
      }
      const totalProblems = Array.isArray(lv.codingProblems) ? lv.codingProblems.length : (p.totalProblems || 0);
      const passedCount = Array.isArray(lv.codingProblems)
        ? lv.codingProblems.filter(pr => !!problemsPassed[pr.id]).length
        : Object.keys(problemsPassed).filter(k => !!problemsPassed[k]).length;
      changed = true;
      return Object.assign({}, lv, {
        progress: {
          videosWatched,
          problemsPassed,
          passedCount,
          totalProblems,
          codingPassed: totalProblems > 0 ? passedCount >= totalProblems : codingPassed,
          assessment
        }
      });
    });
    if (changed && host && typeof host.getView === 'function' && host.getView() === 'dsa') {
      renderDsaScreen();
    }
  }

  global.GvpDsaUI = {
    init,
    resetState,
    loadDsaCurriculum,
    renderDsaScreen,
    renderAboutScreen,
    getProgressSnapshot,
    applyCloudDsaMap
  };
})(window);

(function (global) {
  'use strict';

  const state = {
    dsa: {
      loaded: false,
      loading: false,
      prereqMode: 'open',
      manualUnlock: false,
      rootUnlocked: true,
      lockReason: '',
      levels: [],
      selectedLevelId: '',
      tab: 'coding',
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
    runLangCode: null
  };

  function init(cfg) {
    host = Object.assign({}, host, cfg || {});
  }

  function resetState() {
    state.dsa = {
      loaded: false,
      loading: false,
      prereqMode: 'open',
      manualUnlock: false,
      rootUnlocked: true,
      lockReason: '',
      levels: [],
      selectedLevelId: '',
      tab: 'coding',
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

    if (selLv && selLv.unlocked) {
      const p = selLv.progress || { videosWatched: {}, problemsPassed: {}, codingPassed: false, assessment: null };
      const problems = Array.isArray(selLv.codingProblems) ? selLv.codingProblems : [];
      const idx = Math.max(0, Math.min(problems.length - 1, state.dsa.problemIdx || 0));
      state.dsa.problemIdx = idx;
      const prob = problems[idx] || null;
      const tab = ['videos', 'coding'].includes(state.dsa.tab) ? state.dsa.tab : 'coding';
      let inner = '';

      if (tab === 'videos') {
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
            '<div class="card gvp-panel">' +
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
            '</div></div>';
        }
      }

      app.innerHTML = host.topbar('<span>DSA · ' + esc(selLv.title) + '</span>') +
        '<div class="wrap gvp-fade-in">' +
        '<div class="apt-head"><button type="button" class="btn o" id="dsa-back-levels">← DSA Levels</button>' +
        '<span class="tag ' + (p.assessment && p.assessment.passed ? 'Completed' : 'Unlocked') + '">' + (p.assessment && p.assessment.passed ? 'Completed ✓' : (p.passedCount || 0) + ' / ' + (p.totalProblems || 0) + ' Problems') + '</span></div>' +
        '<h2 style="margin:0 0 8px">' + esc(selLv.title) + '</h2>' +
        '<div class="adm-tabs">' +
        '<button type="button" class="adm-tab' + (tab === 'videos' ? ' on' : '') + '" data-dsa-tab="videos">1. Video Lessons</button>' +
        '<button type="button" class="adm-tab' + (tab === 'coding' ? ' on' : '') + '" data-dsa-tab="coding">2. Coding Problems</button>' +
        '</div>' + inner + '</div>' + host.foot;

      host.wireTop();
      const backBtn = document.getElementById('dsa-back-levels');
      if (backBtn) backBtn.onclick = () => { state.dsa.selectedLevelId = ''; state.dsa.runOut = null; state.dsa.submitRes = null; renderDsaScreen(); };
      app.querySelectorAll('[data-dsa-tab]').forEach(b => b.onclick = () => { state.dsa.tab = b.dataset.dsaTab; renderDsaScreen(); });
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
        state.dsa.runOut = { lang, out: outRes.out || '', err: outRes.err || '', ok: !!outRes.ok };
        renderDsaScreen();
      };

      const subBtn = document.getElementById('dsa-code-sub');
      if (subBtn && prob) subBtn.onclick = async () => {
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
          if (host && typeof host.onDsaChanged === 'function') host.onDsaChanged(getProgressSnapshot());
        } else {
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
    app.innerHTML = host.topbar('<span>DATA STRUCTURES &amp; ALGORITHMS</span>') +
      '<div class="wrap gvp-fade-in">' +
      '<div class="apt-head"><button type="button" class="btn o" id="dsa-home">← Home</button><span class="tag Unlocked">' + doneCount + ' / ' + levels.length + ' Levels Completed</span></div>' +
      '<div class="card gvp-panel" style="margin-bottom:14px">' +
      '<h2 style="margin:0 0 6px">Data Structures &amp; Algorithms (DSA) — Coding Only</h2>' +
      '<p style="color:var(--mu);margin:0">8 progressive coding levels covering recursion, arrays, linked lists, stacks, queues, sorting, trees, graphs, and dynamic programming. Pass every coding problem test case to unlock the next level.</p>' +
      (!state.dsa.rootUnlocked ? '<div class="warn" style="margin-top:10px">' + esc(state.dsa.lockReason) + '</div>' : '') +
      (state.dsa.err ? '<div class="warn" style="margin-top:10px">' + esc(state.dsa.err) + '</div>' : '') +
      '</div>' +
      (state.dsa.loading ? '<div class="card"><p>Loading DSA curriculum...</p></div>' :
        '<div class="cards">' + levels.map(lv => {
          const pr = lv.progress || {};
          const passed = pr.assessment && pr.assessment.passed;
          const totalP = (lv.codingProblems || []).length;
          const doneP = pr.passedCount || 0;
          return '<div class="card gvp-course-card">' +
            '<div class="gvp-bar-between"><span class="tag ' + (passed ? 'Completed' : lv.unlocked ? 'Unlocked' : 'Locked') + '" style="margin:0">' + (passed ? 'Completed ✓' : lv.unlocked ? 'Unlocked' : 'Locked') + '</span>' +
            '<span style="font-size:12px;color:var(--mu)">' + doneP + ' / ' + totalP + ' Problems</span></div>' +
            '<h3 style="margin:10px 0 6px">' + esc(lv.title) + '</h3>' +
            '<p style="color:var(--mu);font-size:13px;margin:0 0 8px">' + esc((lv.topics || []).join(' · ')) + '</p>' +
            (lv.unlocked
              ? '<button type="button" class="btn gvp-btn-anim" data-dsa-open="' + esc(lv.id) + '">' + (passed ? 'Review Coding' : 'Start Coding') + '</button>'
              : '<div style="font-size:12px;color:var(--mu);margin-top:auto">' + esc(lv.lockReason || 'Locked') + '</div>') +
            '</div>';
        }).join('') + '</div>') +
      '</div>' + host.foot;

    host.wireTop();
    const hb = document.getElementById('dsa-home');
    if (hb) hb.onclick = () => host.go('home');
    app.querySelectorAll('[data-dsa-open]').forEach(b => b.onclick = () => {
      state.dsa.selectedLevelId = b.dataset.dsaOpen;
      state.dsa.tab = 'coding';
      state.dsa.problemIdx = 0;
      const picked = (state.dsa.levels || []).find(l => l.id === state.dsa.selectedLevelId);
      const firstProb = picked && picked.codingProblems && picked.codingProblems[0];
      state.dsa.customInput = firstProb ? (firstProb.sampleInput || '') : '';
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
      '<div class="gvp-brand-eyebrow">ABOUT GV SKILL PORTAL</div>' +
      '<h1 style="margin:4px 0 8px;font-size:24px">Welcome to the Growth Vision Skill Portal.</h1>' +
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

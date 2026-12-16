const path = require('path');
const { Worker } = require('worker_threads');

const SUPPORTED_LANGS = new Set(['c', 'python', 'java', 'cpp']);
const MAX_BODY_BYTES = 64 * 1024;
const MAX_CODE_LEN = 32 * 1024;
const SINGLE_TIMEOUT_MS = 5000;
const BATCH_TIMEOUT_MS = 10000;
const BOOT_GRACE_MS = 22000;

let workerInst = null;
let jobSeq = 0;
let queueTail = Promise.resolve();
let activeJob = null;

function createWorker() {
  const w = new Worker(path.join(__dirname, 'lang-worker.js'), {
    resourceLimits: {
      maxOldGenerationSizeMb: 256,
      maxYoungGenerationSizeMb: 64,
      codeRangeSizeMb: 32
    }
  });
  w.on('message', (msg) => {
    if (!activeJob || activeJob.worker !== w || !msg || msg.id !== activeJob.id) return;
    if (msg.phase === 'exec_start') {
      clearTimeout(activeJob.timer);
      activeJob.timer = setTimeout(activeJob.onTimeout, activeJob.execTimeoutMs);
      return;
    }
    const { resolve } = activeJob;
    clearTimeout(activeJob.timer);
    activeJob = null;
    resolve(msg);
  });
  w.on('error', (err) => {
    if (activeJob && activeJob.worker === w) {
      const { resolve } = activeJob;
      clearTimeout(activeJob.timer);
      activeJob = null;
      resolve({ error: String(err && err.message ? err.message : 'Worker execution error'), fatal: true });
    }
    if (workerInst === w) workerInst = null;
  });
  w.on('exit', () => {
    if (activeJob && activeJob.worker === w) {
      const { resolve } = activeJob;
      clearTimeout(activeJob.timer);
      activeJob = null;
      resolve({ error: 'Execution aborted (resource or time limit exceeded).', fatal: true });
    }
    if (workerInst === w) workerInst = null;
  });
  return w;
}

function dispatchToWorker(lang, code, inputs, timeoutMs) {
  const runJob = () => new Promise((resolve) => {
    if (!workerInst) workerInst = createWorker();
    const w = workerInst;
    const id = ++jobSeq;
    const onTimeout = () => {
      if (activeJob && activeJob.id === id) {
        if (workerInst === w) workerInst = null;
        activeJob = null;
        w.terminate().catch(() => { });
        resolve({
          results: [{ ok: false, out: '', err: 'Time limit exceeded (possible infinite loop)', line: 0, compile: false }]
        });
      }
    };
    const initialDelay = (lang === 'python' || lang === 'java') ? BOOT_GRACE_MS : timeoutMs;
    const timer = setTimeout(onTimeout, initialDelay);

    activeJob = { id, worker: w, timer, onTimeout, execTimeoutMs: timeoutMs, resolve };
    try {
      w.postMessage({ id, lang, code, inputs });
    } catch (err) {
      clearTimeout(timer);
      activeJob = null;
      if (workerInst === w) workerInst = null;
      resolve({ error: String(err && err.message ? err.message : 'Failed to schedule execution') });
    }
  });

  const p = queueTail.then(runJob, runJob);
  queueTail = p.catch(() => { });
  return p;
}

function readJsonBody(req, maxBytes = MAX_BODY_BYTES) {
  return new Promise((resolve, reject) => {
    let raw = '';
    let size = 0;
    req.on('data', (chunk) => {
      size += chunk.length;
      if (size > maxBytes) {
        reject(new Error('Payload exceeds limit (64 KB).'));
        req.destroy();
        return;
      }
      raw += chunk;
    });
    req.on('end', () => {
      try {
        resolve(raw ? JSON.parse(raw) : {});
      } catch (_) {
        reject(new Error('Invalid JSON payload.'));
      }
    });
    req.on('error', reject);
  });
}

async function handleCodeRoute(req, reqUrl, res, sendJson) {
  const pathname = reqUrl.pathname;
  if (req.method === 'GET' && pathname === '/api/code/status') {
    sendJson(res, 200, {
      ok: true,
      languages: ['c', 'python', 'java', 'cpp'],
      isolatedWorker: true,
      limits: {
        maxCodeBytes: MAX_CODE_LEN,
        singleTimeoutMs: SINGLE_TIMEOUT_MS,
        batchTimeoutMs: BATCH_TIMEOUT_MS,
        maxOldGenerationSizeMb: 256
      }
    });
    return;
  }

  if (req.method !== 'POST' || (pathname !== '/api/code/run' && pathname !== '/api/code/test')) {
    sendJson(res, 404, { ok: false, err: 'Unknown code execution endpoint.' });
    return;
  }

  let body;
  try {
    body = await readJsonBody(req);
  } catch (err) {
    sendJson(res, 400, { ok: false, err: err.message || 'Bad request' });
    return;
  }

  const lang = String(body.lang || '').trim().toLowerCase();
  const code = String(body.code || '');
  if (!SUPPORTED_LANGS.has(lang)) {
    sendJson(res, 400, { ok: false, err: 'Unsupported language. Allowed: c, python, java, cpp.' });
    return;
  }
  if (!code.trim()) {
    sendJson(res, 400, { ok: false, err: 'No source code provided.' });
    return;
  }
  if (Buffer.byteLength(code, 'utf8') > MAX_CODE_LEN) {
    sendJson(res, 400, { ok: false, err: 'Code size exceeds 32 KB limit.' });
    return;
  }

  if (pathname === '/api/code/run') {
    const input = String(body.input == null ? '' : body.input);
    const out = await dispatchToWorker(lang, code, [input], SINGLE_TIMEOUT_MS);
    if (out.error) {
      sendJson(res, 200, { ok: false, out: '', err: out.error, line: 0, compile: false });
      return;
    }
    const r = (out.results && out.results[0]) || { ok: false, out: '', err: 'No result', line: 0, compile: false };
    sendJson(res, 200, r);
    return;
  }

  const inputs = Array.isArray(body.inputs) ? body.inputs.slice(0, 12).map(x => String(x == null ? '' : x)) : [''];
  const out = await dispatchToWorker(lang, code, inputs, BATCH_TIMEOUT_MS);
  if (out.error) {
    sendJson(res, 200, {
      results: inputs.map(() => ({ ok: false, out: '', err: out.error, line: 0, compile: false }))
    });
    return;
  }
  const rawResults = Array.isArray(out.results) ? out.results : [];
  const fallbackErr = (rawResults[0] && rawResults[0].err) || 'Execution did not return a result for this test case.';
  const padded = inputs.map((_, idx) => rawResults[idx] || { ok: false, out: '', err: fallbackErr, line: 0, compile: false });
  sendJson(res, 200, { results: padded });
}

function shutdownRunner() {
  if (workerInst) {
    workerInst.terminate().catch(() => { });
    workerInst = null;
  }
}

module.exports = { handleCodeRoute, dispatchToWorker, shutdownRunner, SUPPORTED_LANGS };


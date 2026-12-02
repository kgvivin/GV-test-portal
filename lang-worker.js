const { parentPort } = require('worker_threads');
const vm = require('vm');
const urlMod = require('url');
const pathMod = require('path');
const { EventEmitter } = require('events');
const JSCPP = require('JSCPP');
const { loadPyodide } = require('pyodide');
const { compileJavaToJs, runJavaProgram } = require('./lang-java');

const MAX_OUT = 64 * 1024;
let pyodideReady = null;

async function ensurePyodide() {
  if (!pyodideReady) {
    pyodideReady = (async () => {
      const py = await loadPyodide();
      py.runPython(`
import sys, io, builtins, ast

_ORIG_IMPORT = builtins.__import__
_BLOCKED_MODS = {
    'js', 'pyodide', 'pyodide_js', 'os', 'subprocess', 'socket',
    'http', 'urllib', 'shutil', 'pathlib', 'ctypes', 'multiprocessing',
    'threading', 'signal', 'resource', 'pty', 'fcntl', 'glob'
}

def _safe_import(name, globals=None, locals=None, fromlist=(), level=0):
    root = str(name).split('.')[0]
    if root in _BLOCKED_MODS:
        raise ImportError(f"SecurityError: module '{root}' is restricted in sandbox.")
    return _ORIG_IMPORT(name, globals, locals, fromlist, level)

def _blocked_open(*args, **kwargs):
    raise PermissionError("SecurityError: file access is restricted in sandbox.")

def _gv_exec_python(code_str, stdin_str):
    max_out = ${MAX_OUT}
    class _CapOut:
        def __init__(self):
            self.chunks = []
            self.total = 0
            self.truncated = False
        def write(self, s):
            if not s:
                return 0
            s = str(s)
            if self.total >= max_out:
                self.truncated = True
                raise RuntimeError("Output limit exceeded (64 KB).")
            rem = max_out - self.total
            if len(s) > rem:
                self.chunks.append(s[:rem])
                self.total = max_out
                self.truncated = True
                raise RuntimeError("Output limit exceeded (64 KB).")
            self.chunks.append(s)
            self.total += len(s)
            return len(s)
        def flush(self):
            pass
        def getvalue(self):
            return "".join(self.chunks)

    try:
        tree = compile(code_str, "<student_code>", "exec")
    except SyntaxError as e:
        return {"ok": False, "compile": True, "line": int(e.lineno or 0), "err": f"{type(e).__name__}: {e.msg}", "out": ""}

    old_in, old_out, old_err = sys.stdin, sys.stdout, sys.stderr
    cap = _CapOut()
    sys.stdin = io.StringIO(stdin_str or "")
    sys.stdout = cap
    sys.stderr = cap
    safe_builtins = dict(vars(builtins))
    safe_builtins["__import__"] = _safe_import
    safe_builtins["open"] = _blocked_open
    ns = {"__name__": "__main__", "__builtins__": safe_builtins}
    try:
        exec(tree, ns, ns)
        return {"ok": True, "compile": False, "line": 0, "err": "", "out": cap.getvalue(), "truncated": cap.truncated}
    except SystemExit:
        return {"ok": True, "compile": False, "line": 0, "err": "", "out": cap.getvalue(), "truncated": cap.truncated}
    except Exception as e:
        tb = sys.exc_info()[2]
        line_no = 0
        while tb is not None:
            if tb.tb_frame.f_code.co_filename == "<student_code>":
                line_no = int(tb.tb_lineno or 0)
            tb = tb.tb_next
        return {"ok": False, "compile": False, "line": line_no, "err": f"{type(e).__name__}: {e}", "out": cap.getvalue(), "truncated": cap.truncated}
    finally:
        sys.stdin, sys.stdout, sys.stderr = old_in, old_out, old_err
`);
      return py;
    })();
  }
  return pyodideReady;
}

const CPP_FORBIDDEN = [
  { re: /#\s*include\s*<\s*(?:fstream|filesystem|windows\.h|unistd\.h|sys\/|net|thread)\b/, msg: 'System, file, network, and thread headers are restricted in sandbox.' },
  { re: /\b(?:system|popen|fopen|freopen|execv|execl|fork)\s*\(/, msg: 'System/process/file calls are restricted in sandbox.' }
];

function prepCpp(rawCode) {
  let s = String(rawCode || '');
  const hasStdNs = /using\s+namespace\s+std\s*;/.test(s);
  const needsSort = /\bsort\s*\(/.test(s);
  const usesVector = /vector\s*<[^>]+>/.test(s);

  s = s.replace(/^\s*#\s*include\s*<\s*(?:bits\/stdc\+\+\.h|vector|algorithm|string|numeric|utility)\s*>\s*$/gm, '');
  if (!/#\s*include\s*<\s*iostream\s*>/.test(s)) {
    s = '#include <iostream>\n' + s;
  }

  if (usesVector) {
    s = s.replace(/\b(?:std::)?vector\s*<\s*(int|long|double|float|char)\s*>\s+([A-Za-z_]\w*)\s*\(\s*([^,);]+)\s*(?:,\s*([^)]+)\s*)?\)\s*;/g, (_, ty, name, sz, initVal) => {
      const iv = initVal !== undefined ? initVal : '0';
      return `${ty} ${name}[1024]; int __vsz_${name} = (${sz}); for (int __vi = 0; __vi < __vsz_${name}; __vi++) ${name}[__vi] = ${iv};`;
    });
    s = s.replace(/\b(?:std::)?vector\s*<\s*(int|long|double|float|char)\s*>\s+([A-Za-z_]\w*)\s*;/g, '$1 $2[1024]; int __vsz_$2 = 0;');
    s = s.replace(/\b([A-Za-z_]\w*)\.size\s*\(\s*\)/g, '__vsz_$1');
    s = s.replace(/\b([A-Za-z_]\w*)\.push_back\s*\(([^)]+)\)\s*;/g, '$1[__vsz_$1++] = ($2);');
  }

  s = s.replace(/main\s*\(\s*void\s*\)/g, 'main()')
    .replace(/(\b(?:unsigned\s+|signed\s+|long\s+)?(?:int|short|long|char|float|double|bool)\s+)([^;{}()]+)(;)/g, (full, kw, body, semi) => {
      const parts = [];
      let cur = '', depth = 0;
      for (let i = 0; i < body.length; i++) {
        const ch = body[i];
        if (ch === '[' || ch === '(') depth++;
        else if (ch === ']' || ch === ')') depth = Math.max(0, depth - 1);
        if (ch === ',' && depth === 0) { parts.push(cur); cur = ''; } else cur += ch;
      }
      parts.push(cur);
      const mapped = parts.map(p => p.includes('=') ? p : p.replace(/(\b[A-Za-z_]\w*\s*)\[([^\[\]]+)\]/g, (m, nm, dm) => /^\s*\d+\s*$/.test(dm) ? m : nm + '[1024]'));
      return kw + mapped.join(',') + semi;
    });

  if (!hasStdNs) {
    s = s.replace(/\bstd::(cin|cout|endl|fixed|setprecision|max|min|swap|abs|pow|sqrt|sort|INT_MAX|INT_MIN)\b/g, '$1');
  } else {
    s = s.replace(/\bstd::/g, '');
  }

  const helpers = [];
  if (/\bINT_MAX\b/.test(s) && !/#\s*define\s+INT_MAX\b/.test(s)) helpers.push('#define INT_MAX 2147483647');
  if (/\bINT_MIN\b/.test(s) && !/#\s*define\s+INT_MIN\b/.test(s)) helpers.push('#define INT_MIN (-2147483647 - 1)');
  if (/\bM_PI\b/.test(s) && !/#\s*define\s+M_PI\b/.test(s)) helpers.push('#define M_PI 3.14159265358979323846');
  if (needsSort && !/\bvoid\s+sort\s*\(/.test(s)) {
    helpers.push('void sort(int *bg, int *ed) { int n = (int)(ed - bg); for (int i = 0; i < n - 1; i++) for (int j = 0; j < n - i - 1; j++) if (bg[j] > bg[j+1]) { int t = bg[j]; bg[j] = bg[j+1]; bg[j+1] = t; } }');
  }
  if (/\bmax\s*\(/.test(s) && !/\bmax\s*\([^)]*\)\s*\{/.test(s)) {
    helpers.push('#define max(a,b) ((a) > (b) ? (a) : (b))');
  }
  if (/\bmin\s*\(/.test(s) && !/\bmin\s*\([^)]*\)\s*\{/.test(s)) {
    helpers.push('#define min(a,b) ((a) < (b) ? (a) : (b))');
  }
  if (/\bswap\s*\(/.test(s) && !/\bvoid\s+swap\s*\(/.test(s)) {
    helpers.push('void swap(int &a, int &b) { int __t = a; a = b; b = __t; }');
  }

  if (helpers.length) {
    return { code: helpers.join('\n') + '\n' + s, offsetLines: helpers.length };
  }
  return { code: s, offsetLines: 0 };
}

function runCppSingle(code, input) {
  for (const rule of CPP_FORBIDDEN) {
    if (rule.re.test(code)) {
      return { ok: false, out: '', err: 'SecurityError: ' + rule.msg, line: 0, compile: true };
    }
  }
  const { code: prepped, offsetLines } = prepCpp(code);
  let out = '';
  let truncated = false;
  let dbg;
  try {
    dbg = JSCPP.run(prepped, String(input == null ? '' : input), {
      debug: true,
      stdio: {
        write: (t) => {
          if (out.length >= MAX_OUT) { truncated = true; throw new Error('Output limit exceeded (64 KB).'); }
          out += t;
          if (out.length > MAX_OUT) {
            out = out.slice(0, MAX_OUT);
            truncated = true;
            throw new Error('Output limit exceeded (64 KB).');
          }
        }
      }
    });
  } catch (e) {
    const rawMsg = String(e && e.message || e);
    const m = rawMsg.match(/(?:^|\bline\s*|:\s*)(\d+)/i);
    const line = m ? Math.max(1, Number(m[1]) - offsetLines) : 0;
    return { ok: false, out, err: rawMsg, line, compile: true };
  }
  const t0 = Date.now();
  let steps = 0;
  try {
    let done = false;
    while (!done) {
      done = dbg.next();
      if (++steps % 500 === 0) {
        if (steps > 800000 || Date.now() - t0 > 2400) {
          return { ok: false, out, err: 'Time limit exceeded (possible infinite loop)', line: 0, compile: false };
        }
      }
    }
    return { ok: true, out, truncated };
  } catch (e) {
    let L = 0;
    try { const nn = dbg.nextNode(); L = nn && nn.sLine ? Math.max(1, nn.sLine - offsetLines) : 0; } catch (_) { }
    return { ok: false, out, err: String(e && e.message || e), line: L, compile: false, truncated };
  }
}

function runJsOrNodeSingle(mode, code, inputStr) {
  const blocked = /\b(?:child_process|cluster|dgram|dns|net|tls|worker_threads|vm|v8|inspector|process\s*\.\s*(?:exit|kill|binding|dlopen))\b/;
  if (blocked.test(code)) {
    return { ok: false, out: '', err: 'SecurityError: System, network, and process internals are restricted in sandbox.', line: 0, compile: true };
  }
  const chunks = [];
  let total = 0;
  let truncated = false;
  const writeLine = (...args) => {
    const line = args.map(a => typeof a === 'object' && a !== null ? (() => { try { return JSON.stringify(a); } catch (_) { return String(a); } })() : String(a)).join(' ') + '\n';
    if (total >= MAX_OUT) { truncated = true; throw new Error('Output limit exceeded (64 KB).'); }
    total += line.length;
    if (total > MAX_OUT) {
      chunks.push(line.slice(0, Math.max(0, MAX_OUT - (total - line.length))));
      truncated = true;
      throw new Error('Output limit exceeded (64 KB).');
    }
    chunks.push(line);
  };

  let parsedInput = null;
  try { parsedInput = inputStr && inputStr.trim().startsWith('{') ? JSON.parse(inputStr) : null; } catch (_) { }

  // Virtual in-memory FS & safe Node modules for beginner Node.js labs
  const memFiles = new Map([
    ['notes.txt', 'GV Skill Portal Node.js Lab'],
    ['users.json', JSON.stringify([{ id: 1, name: 'Aarav' }, { id: 2, name: 'Diya' }])]
  ]);
  const safeFs = {
    readFileSync: (f) => {
      const k = pathMod.basename(String(f || ''));
      if (!memFiles.has(k)) throw new Error("ENOENT: no such virtual file '" + k + "'");
      return memFiles.get(k);
    },
    writeFileSync: (f, data) => { memFiles.set(pathMod.basename(String(f || '')), String(data)); },
    existsSync: (f) => memFiles.has(pathMod.basename(String(f || '')))
  };
  const safeModules = {
    path: { join: pathMod.join, basename: pathMod.basename, extname: pathMod.extname, resolve: (...a) => '/' + a.filter(Boolean).join('/') },
    url: { URL: urlMod.URL, URLSearchParams: urlMod.URLSearchParams, parse: urlMod.parse },
    events: { EventEmitter },
    fs: safeFs,
    http: {
      createServer: (handler) => ({
        _handler: handler,
        listen: (_p, cb) => { if (typeof cb === 'function') cb(); },
        simulate: (method, reqUrl, body) => {
          let status = 200;
          const headers = {};
          let bodyOut = '';
          const req = { method: method || 'GET', url: reqUrl || '/', headers: {}, body };
          const res = {
            writeHead: (s, h) => { status = s; if (h) Object.assign(headers, h); },
            setHeader: (k, v) => { headers[k] = v; },
            end: (d = '') => { bodyOut += String(d); }
          };
          if (typeof handler === 'function') handler(req, res);
          return { status, headers, body: bodyOut };
        }
      })
    }
  };

  const modObj = { exports: {} };
  const tokens = String(inputStr || '').trim().split(/\s+/).filter(Boolean);
  let tokIdx = 0;

  const sandbox = {
    console: { log: writeLine, info: writeLine, warn: writeLine, error: writeLine },
    JSON, Math, Date, Number, String, Boolean, Array, Object, RegExp, Map, Set, Error, Promise, parseInt, parseFloat, isNaN, isFinite,
    __input: String(inputStr || ''),
    __inputObj: parsedInput,
    readInput: () => String(inputStr || ''),
    nextToken: () => tokIdx < tokens.length ? tokens[tokIdx++] : '',
    Buffer: mode === 'node' ? Buffer : undefined,
    URL: urlMod.URL,
    URLSearchParams: urlMod.URLSearchParams,
    module: modObj,
    exports: modObj.exports,
    process: mode === 'node' ? { argv: ['node', 'lab.js'], env: { PORT: '3001', NODE_ENV: 'sandbox' }, version: process.version } : undefined,
    require: mode === 'node' ? ((name) => {
      if (Object.prototype.hasOwnProperty.call(safeModules, name)) return safeModules[name];
      throw new Error("SecurityError: require('" + name + "') is restricted in sandbox. Available: path, url, events, fs (virtual), http (simulated).");
    }) : undefined
  };

  try {
    const wrapped = mode === 'node' ? `(function(exports, require, module, process, Buffer){\n${code}\n})(exports, require, module, process, Buffer);` : code;
    const script = new vm.Script(wrapped, { filename: mode === 'node' ? 'student_node.js' : 'student_browser.js' });
    const ctx = vm.createContext(sandbox);
    script.runInContext(ctx, { timeout: 2200 });
    return {
      ok: true,
      out: chunks.join(''),
      compile: false,
      line: 0,
      truncated,
      exportsType: typeof modObj.exports
    };
  } catch (err) {
    const raw = String(err && err.stack ? err.stack : err);
    const lm = raw.match(/(?:student_node\.js|student_browser\.js):(\d+)/);
    const line = lm ? Math.max(1, Number(lm[1]) - (mode === 'node' ? 1 : 0)) : 0;
    const isSyntax = err instanceof SyntaxError || /SyntaxError/.test(String(err && err.name));
    return { ok: false, out: chunks.join(''), err: String(err && err.message ? err.message : err), line, compile: isSyntax, truncated };
  }
}

parentPort.on('message', async (job) => {
  const { id, lang, code, inputs } = job;
  try {
    const list = Array.isArray(inputs) ? inputs : [''];
    const results = [];
    if (lang === 'js' || lang === 'node') {
      for (const inp of list) {
        const r = runJsOrNodeSingle(lang, String(code || ''), String(inp == null ? '' : inp));
        results.push(r);
        if (!r.ok && r.compile) break;
      }
    } else if (lang === 'python') {
      const py = await ensurePyodide();
      parentPort.postMessage({ id, phase: 'exec_start' });
      const execFn = py.globals.get('_gv_exec_python');
      for (const inp of list) {
        const resProxy = execFn(String(code || ''), String(inp == null ? '' : inp));
        const res = resProxy.toJs({ dict_converter: Object.fromEntries });
        resProxy.destroy();
        results.push({
          ok: !!res.ok,
          compile: !!res.compile,
          line: res.line || 0,
          err: res.err || '',
          out: res.out || '',
          truncated: !!res.truncated
        });
        if (!res.ok && res.compile) break;
      }
    } else if (lang === 'java') {
      const compCheck = compileJavaToJs(String(code || ''));
      if (!compCheck.ok) {
        results.push({ ok: false, out: '', err: compCheck.err, line: compCheck.line || 0, compile: true });
      } else {
        for (const inp of list) {
          const r = runJavaProgram(String(code || ''), String(inp == null ? '' : inp));
          results.push(r);
          if (!r.ok && r.compile) break;
        }
      }
    } else if (lang === 'cpp') {
      for (const inp of list) {
        const r = runCppSingle(String(code || ''), String(inp == null ? '' : inp));
        results.push(r);
        if (!r.ok && r.compile) break;
      }
    } else {
      parentPort.postMessage({ id, error: 'Unsupported language: ' + lang });
      return;
    }
    parentPort.postMessage({ id, results });
  } catch (err) {
    parentPort.postMessage({ id, error: String(err && err.message ? err.message : err) });
  }
});

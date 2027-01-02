const zlib = require('zlib');
const https = require('https');
const crypto = require('crypto');
const { getAuthSession, checkAdminAuth, readEnvSetting } = require('./auth-backend');
const db = require('./central-db');
const {
  extractPdfPagesLocal,
  smartExtractAndClassify
} = require('./smart-pdf-extractor');

function readBodyBuffer(req, maxBytes = 6 * 1024 * 1024) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let total = 0;
    req.on('data', (c) => {
      total += c.length;
      if (total > maxBytes) {
        reject(new Error('Upload exceeds 6 MB size limit.'));
        req.destroy();
        return;
      }
      chunks.push(c);
    });
    req.on('end', () => resolve(Buffer.concat(chunks)));
    req.on('error', reject);
  });
}

async function readJsonBody(req, maxBytes = 256 * 1024) {
  const buf = await readBodyBuffer(req, maxBytes);
  const raw = buf.toString('utf8');
  if (!raw.trim()) return {};
  return JSON.parse(raw);
}

// ===== Pure-Node PDF Text-Layer Extractor (zero external bloat, uses built-in zlib) =====
function decodePdfLiteralString(raw) {
  let out = '';
  for (let i = 0; i < raw.length; i++) {
    const ch = raw[i];
    if (ch === '\\' && i + 1 < raw.length) {
      const nxt = raw[++i];
      if (nxt === 'n') out += '\n';
      else if (nxt === 'r') out += '\r';
      else if (nxt === 't') out += '\t';
      else if (nxt === 'b') out += '\b';
      else if (nxt === 'f') out += '\f';
      else if (/[0-7]/.test(nxt)) {
        let oct = nxt;
        if (i + 1 < raw.length && /[0-7]/.test(raw[i + 1])) oct += raw[++i];
        if (i + 1 < raw.length && /[0-7]/.test(raw[i + 1])) oct += raw[++i];
        out += String.fromCharCode(parseInt(oct, 8));
      } else {
        out += nxt;
      }
    } else {
      out += ch;
    }
  }
  return out;
}

function decodePdfHexString(hexRaw) {
  const clean = hexRaw.replace(/[^0-9A-Fa-f]/g, '');
  if (!clean) return '';
  const even = clean.length % 2 === 1 ? clean + '0' : clean;
  const buf = Buffer.from(even, 'hex');
  if (buf.length >= 2 && buf[0] === 0xfe && buf[1] === 0xff) {
    let out = '';
    for (let i = 2; i + 1 < buf.length; i += 2) {
      out += String.fromCharCode((buf[i] << 8) | buf[i + 1]);
    }
    return out;
  }
  return buf.toString('latin1');
}

function extractTextFromContentStream(streamText) {
  const lines = [];
  const btBlocks = streamText.match(/BT[\s\S]*?ET/g) || [streamText];
  for (const blk of btBlocks) {
    const pieces = [];
    let i = 0;
    while (i < blk.length) {
      const ch = blk[i];
      if (ch === '(') {
        let depth = 1;
        let start = ++i;
        let buf = '';
        while (i < blk.length && depth > 0) {
          const c = blk[i];
          if (c === '\\') {
            buf += c + (blk[i + 1] || '');
            i += 2;
            continue;
          }
          if (c === '(') depth++;
          else if (c === ')') {
            depth--;
            if (depth === 0) break;
          }
          buf += c;
          i++;
        }
        const tail = blk.slice(i + 1, i + 8);
        if (/^\s*(Tj|'|")/.test(tail) || /^\s*-?\d/.test(tail) || blk.slice(Math.max(0, start - 3), i + 20).includes('TJ')) {
          const txt = decodePdfLiteralString(buf);
          if (txt) pieces.push(txt);
        }
      } else if (ch === '<' && blk[i + 1] !== '<') {
        const end = blk.indexOf('>', i + 1);
        if (end > i) {
          const hex = blk.slice(i + 1, end);
          const tail = blk.slice(end + 1, end + 12);
          if (/^\s*(Tj|'|")/.test(tail) || blk.slice(end + 1, end + 30).includes('TJ')) {
            const txt = decodePdfHexString(hex);
            if (txt) pieces.push(txt);
          }
          i = end;
        }
      }
      i++;
    }
    if (pieces.length) lines.push(pieces.join(' ').replace(/\s{2,}/g, ' ').trim());
  }
  return lines.join('\n');
}

function extractPdfTextLocal(pdfBuffer) {
  if (!Buffer.isBuffer(pdfBuffer) || pdfBuffer.slice(0, 5).toString('ascii') !== '%PDF-') {
    throw new Error('Invalid PDF file header.');
  }
  const latin = pdfBuffer.toString('latin1');
  const extractedChunks = [];
  const streamRe = /stream\r?\n([\s\S]*?)\r?\nendstream/g;
  let match;
  while ((match = streamRe.exec(latin)) !== null) {
    const rawSlice = match[1];
    const headerStart = Math.max(0, match.index - 220);
    const dictSlice = latin.slice(headerStart, match.index);
    if (/\/Subtype\s*\/Image/i.test(dictSlice)) continue;
    let bodyBuf = Buffer.from(rawSlice, 'latin1');
    let decodedText = '';
    if (/\/FlateDecode/i.test(dictSlice)) {
      try {
        decodedText = zlib.inflateSync(bodyBuf).toString('latin1');
      } catch (_) {
        try {
          decodedText = zlib.inflateRawSync(bodyBuf).toString('latin1');
        } catch (_) {
          decodedText = '';
        }
      }
    } else {
      decodedText = bodyBuf.toString('latin1');
    }
    if (decodedText && (/BT[\s\S]*?ET/.test(decodedText) || /\)\s*T[jJ]/.test(decodedText))) {
      const txt = extractTextFromContentStream(decodedText);
      if (txt.trim()) extractedChunks.push(txt.trim());
    }
  }
  const combined = extractedChunks.join('\n').replace(/[^\x09\x0A\x0D\x20-\x7E\u00A0-\u024F]/g, ' ').replace(/\n{3,}/g, '\n\n').trim();
  return combined;
}

function callExternalOcrIfConfigured(base64Pdf) {
  return new Promise((resolve) => {
    const apiKey = readEnvSetting('OCR_API_KEY').trim();
    const ocrUrl = readEnvSetting('OCR_API_URL').trim() || 'https://api.ocr.space/parse/image';
    if (!apiKey) {
      resolve({ used: false, err: 'OCR_API_KEY is not configured.' });
      return;
    }
    try {
      const payload = new URLSearchParams({
        base64Image: 'data:application/pdf;base64,' + base64Pdf,
        language: 'eng',
        OCREngine: '2'
      }).toString();
      const parsedUrl = new URL(ocrUrl);
      const req = https.request({
        hostname: parsedUrl.hostname,
        path: parsedUrl.pathname + parsedUrl.search,
        method: 'POST',
        timeout: 18000,
        headers: {
          apikey: apiKey,
          'Content-Type': 'application/x-www-form-urlencoded',
          'Content-Length': Buffer.byteLength(payload)
        }
      }, (apiRes) => {
        let data = '';
        apiRes.on('data', c => { data += c; });
        apiRes.on('end', () => {
          try {
            const j = JSON.parse(data || '{}');
            const parsedResults = Array.isArray(j.ParsedResults) ? j.ParsedResults : [];
            const txt = parsedResults.map(p => String(p.ParsedText || '')).join('\n').trim();
            resolve({ used: true, text: txt, err: txt ? '' : (j.ErrorMessage ? String(j.ErrorMessage) : 'No text returned from OCR.') });
          } catch (_) {
            resolve({ used: true, text: '', err: 'Invalid OCR response.' });
          }
        });
      });
      req.on('timeout', () => { req.destroy(); resolve({ used: true, text: '', err: 'OCR API timed out.' }); });
      req.on('error', (e) => resolve({ used: true, text: '', err: e.message || 'OCR request failed.' }));
      req.write(payload);
      req.end();
    } catch (e) {
      resolve({ used: true, text: '', err: e.message || 'OCR setup error.' });
    }
  });
}

function structureQuestionsFromText(rawText, defaultCourse = 'c', defaultLevel = 1) {
  const clean = String(rawText || '').replace(/\r\n?/g, '\n').trim();
  if (!clean) return [];

  // Split by explicit Question headers like "Q1.", "Question 1:", "1." on standalone line headers
  const splitBlocks = clean
    .split(/\n(?=(?:Question\s+\d+|Q\.?\s*\d+|\d+\s*[.)]\s+[A-Z]))/i)
    .map(b => b.trim())
    .filter(b => b.length > 15);

  const blocks = splitBlocks.length ? splitBlocks : [clean];

  return blocks.slice(0, 30).map((blk, idx) => {
    const lines = blk.split('\n').map(l => l.trim()).filter(Boolean);
    const firstLine = (lines[0] || `Imported Question ${idx + 1}`)
      .replace(/^(?:Question\s*\d+\s*[:.\-–]?\s*|Q\.?\s*\d+\s*[:.\-–]?\s*|\d+\s*[.)]\s*)/i, '')
      .trim();

    const extractSection = (labels) => {
      const joined = labels.join('|');
      const allLabels = 'Title|Problem Statement|Description|Statement|Input Format|Input|Output Format|Output|Constraints|Sample Input|Example Input|Sample Output|Expected Output|Example Output|Difficulty|Hint|Explanation';
      const re = new RegExp(`(?:^|\\n)\\s*(?:${joined})\\s*[:\\-]?\\s*([\\s\\S]*?)(?=\\n\\s*(?:${allLabels})\\s*[:\\-]|$)`, 'i');
      const m = blk.match(re);
      return m ? m[1].trim() : '';
    };

    const explicitTitle = extractSection(['Title']);
    const title = (explicitTitle || firstLine || `Imported Question ${idx + 1}`).slice(0, 140);
    const desc = extractSection(['Problem Statement', 'Description', 'Statement']) || lines.slice(1).filter(l => !/^(?:Input Format|Output Format|Constraints|Sample Input|Sample Output|Expected Output|Difficulty|Hint)\s*:/i.test(l)).join('\n') || firstLine;
    const inputFormat = extractSection(['Input Format', 'Input']) || 'Standard input as described in the problem statement.';
    const outputFormat = extractSection(['Output Format', 'Output']) || 'Print the required output to standard output.';
    const constraints = extractSection(['Constraints']) || 'Standard integer / string bounds apply.';
    const sampleInput = extractSection(['Sample Input', 'Example Input']);
    const expectedOutput = extractSection(['Sample Output', 'Expected Output', 'Example Output']);
    const diffRaw = extractSection(['Difficulty']).toLowerCase();
    const difficulty = /hard/i.test(diffRaw) ? 'Hard' : (/medium|mod/i.test(diffRaw) ? 'Medium' : 'Easy');

    return {
      tempId: 'imp_' + Date.now() + '_' + idx,
      course: String(defaultCourse || 'c').toLowerCase(),
      level: Math.max(1, Number(defaultLevel || 1)),
      setNum: 1,
      title,
      difficulty,
      description: desc || title,
      inputFormat,
      outputFormat,
      constraints,
      sampleInput,
      expectedOutput,
      hiddenTests: sampleInput && expectedOutput ? [{ input: sampleInput, output: expectedOutput }] : []
    };
  });
}

// ===== Safe Virtual Linux Terminal Simulator (never touches host OS shell) =====
const LINUX_DEFAULT_FS = {
  '/': { type: 'dir', mode: 'drwxr-xr-x' },
  '/home': { type: 'dir', mode: 'drwxr-xr-x' },
  '/home/student': { type: 'dir', mode: 'drwxr-xr-x' },
  '/home/student/readme.txt': { type: 'file', mode: '-rw-r--r--', content: 'Welcome to WS Portal Linux Terminal Lab!\nPractice safe bash commands like pwd, ls, cd, mkdir, cat, grep, wc, and chmod.\n' },
  '/home/student/notes.log': { type: 'file', mode: '-rw-r--r--', content: 'ERROR disk latency high\nINFO system booted\nERROR auth timeout\nINFO backup completed\n' },
  '/home/student/projects': { type: 'dir', mode: 'drwxr-xr-x' },
  '/home/student/projects/hello.sh': { type: 'file', mode: '-rwxr-xr-x', content: '#!/bin/bash\necho "Hello from WS Portal Linux!"\n' }
};

function normPosixPath(cwd, target) {
  const raw = String(target || '').trim() || cwd;
  const combined = raw.startsWith('/') ? raw : (cwd === '/' ? `/${raw}` : `${cwd}/${raw}`);
  const stack = [];
  for (const seg of combined.split('/')) {
    if (!seg || seg === '.') continue;
    if (seg === '..') stack.pop();
    else stack.push(seg);
  }
  return '/' + stack.join('/');
}

function evalVirtualLinuxCommand(rawCmd, rawState) {
  const fsMap = Object.assign({}, LINUX_DEFAULT_FS, (rawState && rawState.fs) || {});
  let cwd = (rawState && rawState.cwd && fsMap[rawState.cwd] && fsMap[rawState.cwd].type === 'dir') ? rawState.cwd : '/home/student';
  const cmdLine = String(rawCmd || '').trim();
  if (!cmdLine) return { out: '', cwd, fs: fsMap };

  const seqParts = cmdLine.split(/\s*(?:&&|;)\s*/).map(s => s.trim()).filter(Boolean);
  let finalOut = '';

  const runSingle = (part, stdinText) => {
    // Handle > or >> redirection to a file
    let redirectMode = '';
    let redirectTarget = '';
    let cleanPart = part;
    const redMatch = part.match(/^(.*?)\s*(>>?)\s*([^\s]+)\s*$/);
    if (redMatch) {
      cleanPart = redMatch[1].trim();
      redirectMode = redMatch[2];
      redirectTarget = redMatch[3];
    }

    const tokens = cleanPart.match(/(?:[^\s"']+|"[^"]*"|'[^']*')+/g) || [];
    const args = tokens.map(t => t.replace(/^["']|["']$/g, ''));
    const bin = (args[0] || '').toLowerCase();
    const rest = args.slice(1);
    let out = '';

    if (bin === 'help') {
      out = 'Supported commands: pwd, ls [-la], cd [dir], mkdir <dir>, touch <file>, cat <file>, echo <text>, grep <pat> [file], wc [-l] [file], head <file>, tail <file>, cp <src> <dst>, mv <src> <dst>, rm <file>, chmod <mode> <file>, whoami, uname [-a], date, clear';
    } else if (bin === 'clear') {
      return { out: '__CLEAR__', cleared: true };
    } else if (bin === 'pwd') {
      out = cwd;
    } else if (bin === 'whoami') {
      out = 'student';
    } else if (bin === 'uname') {
      out = rest.includes('-a') ? 'Linux ws-portal-sandbox 6.8.0 #1 SMP x86_64 GNU/Linux' : 'Linux';
    } else if (bin === 'date') {
      out = new Date().toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' }) + ' IST';
    } else if (bin === 'echo') {
      out = rest.join(' ');
    } else if (bin === 'cd') {
      const target = rest[0] === '~' || !rest[0] ? '/home/student' : normPosixPath(cwd, rest[0]);
      if (!fsMap[target]) out = `bash: cd: ${rest[0] || target}: No such file or directory`;
      else if (fsMap[target].type !== 'dir') out = `bash: cd: ${rest[0]}: Not a directory`;
      else cwd = target;
    } else if (bin === 'ls') {
      const longFmt = rest.some(a => a.startsWith('-') && a.includes('l'));
      const showAll = rest.some(a => a.startsWith('-') && a.includes('a'));
      const pathArg = rest.find(a => !a.startsWith('-'));
      const targetDir = pathArg ? normPosixPath(cwd, pathArg) : cwd;
      const entry = fsMap[targetDir];
      if (!entry) out = `ls: cannot access '${pathArg}': No such file or directory`;
      else if (entry.type === 'file') out = pathArg || targetDir;
      else {
        const prefix = targetDir === '/' ? '/' : targetDir + '/';
        const children = Object.keys(fsMap)
          .filter(k => k !== targetDir && k.startsWith(prefix) && !k.slice(prefix.length).includes('/'))
          .map(k => ({ name: k.slice(prefix.length), node: fsMap[k] }))
          .filter(c => showAll || !c.name.startsWith('.'))
          .sort((a, b) => a.name.localeCompare(b.name));
        out = longFmt
          ? children.map(c => `${c.node.mode || (c.node.type === 'dir' ? 'drwxr-xr-x' : '-rw-r--r--')} 1 student users ${String((c.node.content || '').length).padStart(4, ' ')} ${c.name}${c.node.type === 'dir' ? '/' : ''}`).join('\n')
          : children.map(c => c.node.type === 'dir' ? c.name + '/' : c.name).join('  ');
      }
    } else if (bin === 'mkdir') {
      for (const d of rest.filter(x => !x.startsWith('-'))) {
        const np = normPosixPath(cwd, d);
        if (fsMap[np]) out += `mkdir: cannot create directory '${d}': File exists\n`;
        else fsMap[np] = { type: 'dir', mode: 'drwxr-xr-x' };
      }
      out = out.trim();
    } else if (bin === 'touch') {
      for (const f of rest) {
        const np = normPosixPath(cwd, f);
        if (!fsMap[np]) fsMap[np] = { type: 'file', mode: '-rw-r--r--', content: '' };
      }
    } else if (bin === 'cat') {
      if (!rest.length && stdinText != null) out = stdinText;
      else {
        const parts = [];
        for (const f of rest) {
          const np = normPosixPath(cwd, f);
          const n = fsMap[np];
          if (!n) parts.push(`cat: ${f}: No such file or directory`);
          else if (n.type === 'dir') parts.push(`cat: ${f}: Is a directory`);
          else parts.push((n.content || '').replace(/\n$/, ''));
        }
        out = parts.join('\n');
      }
    } else if (bin === 'rm') {
      const rec = rest.some(a => a.startsWith('-') && a.includes('r'));
      for (const f of rest.filter(a => !a.startsWith('-'))) {
        const np = normPosixPath(cwd, f);
        if (np === '/' || np === '/home' || np === '/home/student') { out += `rm: refused to remove protected directory '${f}'\n`; continue; }
        const n = fsMap[np];
        if (!n) out += `rm: cannot remove '${f}': No such file or directory\n`;
        else if (n.type === 'dir' && !rec) out += `rm: cannot remove '${f}': Is a directory (use -r)\n`;
        else {
          for (const k of Object.keys(fsMap)) {
            if (k === np || k.startsWith(np + '/')) delete fsMap[k];
          }
        }
      }
      out = out.trim();
    } else if (bin === 'cp' || bin === 'mv') {
      if (rest.length < 2) out = `${bin}: missing destination operand`;
      else {
        const src = normPosixPath(cwd, rest[0]);
        let dst = normPosixPath(cwd, rest[1]);
        if (!fsMap[src]) out = `${bin}: cannot stat '${rest[0]}': No such file or directory`;
        else {
          if (fsMap[dst] && fsMap[dst].type === 'dir') {
            dst = normPosixPath(dst, src.split('/').pop());
          }
          fsMap[dst] = JSON.parse(JSON.stringify(fsMap[src]));
          if (bin === 'mv') delete fsMap[src];
        }
      }
    } else if (bin === 'chmod') {
      if (rest.length < 2) out = 'chmod: missing operand';
      else {
        const np = normPosixPath(cwd, rest[1]);
        if (!fsMap[np]) out = `chmod: cannot access '${rest[1]}': No such file or directory`;
        else if (rest[0] === '+x' || rest[0] === '755') fsMap[np].mode = fsMap[np].type === 'dir' ? 'drwxr-xr-x' : '-rwxr-xr-x';
        else fsMap[np].mode = fsMap[np].type === 'dir' ? 'drwxr-xr-x' : '-rw-r--r--';
      }
    } else if (bin === 'grep') {
      const pat = rest[0] || '';
      const f = rest[1];
      let text = stdinText != null ? stdinText : '';
      if (f) {
        const np = normPosixPath(cwd, f);
        if (!fsMap[np]) return { out: `grep: ${f}: No such file or directory` };
        text = fsMap[np].content || '';
      }
      out = text.split('\n').filter(l => l.includes(pat)).join('\n');
    } else if (bin === 'wc') {
      const lineOnly = rest.includes('-l');
      const f = rest.find(a => !a.startsWith('-'));
      let text = stdinText != null ? stdinText : '';
      if (f) {
        const np = normPosixPath(cwd, f);
        if (!fsMap[np]) return { out: `wc: ${f}: No such file or directory` };
        text = fsMap[np].content || '';
      }
      const lineCnt = text ? text.replace(/\n$/, '').split('\n').length : 0;
      const wordCnt = text.trim() ? text.trim().split(/\s+/).length : 0;
      const charCnt = text.length;
      out = lineOnly ? String(lineCnt) : `${lineCnt} ${wordCnt} ${charCnt}${f ? ' ' + f : ''}`;
    } else if (bin === 'head' || bin === 'tail') {
      const f = rest.find(a => !a.startsWith('-'));
      let text = stdinText != null ? stdinText : '';
      if (f) {
        const np = normPosixPath(cwd, f);
        if (!fsMap[np]) return { out: `${bin}: ${f}: No such file or directory` };
        text = fsMap[np].content || '';
      }
      const lines = text.replace(/\n$/, '').split('\n');
      out = (bin === 'head' ? lines.slice(0, 10) : lines.slice(-10)).join('\n');
    } else {
      out = `bash: ${bin}: command not found (type 'help' for supported lab commands)`;
    }

    if (redirectTarget && out !== '__CLEAR__') {
      const np = normPosixPath(cwd, redirectTarget);
      const prev = fsMap[np] && fsMap[np].type === 'file' ? fsMap[np].content : '';
      fsMap[np] = {
        type: 'file',
        mode: '-rw-r--r--',
        content: redirectMode === '>>' ? (prev + (prev && !prev.endsWith('\n') ? '\n' : '') + out + '\n') : (out + '\n')
      };
      out = '';
    }
    return { out };
  };

  for (const seqCmd of seqParts) {
    const pipeParts = seqCmd.split('|').map(s => s.trim()).filter(Boolean);
    let pipedInput = null;
    for (const part of pipeParts) {
      const r = runSingle(part, pipedInput);
      if (r.cleared) return { out: '__CLEAR__', cleared: true, cwd, fs: fsMap };
      pipedInput = r.out;
      finalOut = r.out;
    }
  }
  return { out: finalOut, cwd, fs: fsMap };
}

async function handleWsFeaturesRoute(req, reqUrl, res, sendJson) {
  const pathname = reqUrl.pathname;

  // 1. Linux Virtual Terminal Endpoint (authenticated student or admin)
  if (req.method === 'POST' && pathname === '/api/linux/terminal') {
    const sess = await getAuthSession(req);
    const adm = await checkAdminAuth(req);
    if (!sess && !adm) {
      sendJson(res, 401, { ok: false, err: 'Please sign in to use Linux Terminal Lab.' });
      return true;
    }
    try {
      const body = await readJsonBody(req, 256 * 1024);
      const result = evalVirtualLinuxCommand(body.command || '', body.state || {});
      sendJson(res, 200, Object.assign({ ok: true }, result));
    } catch (e) {
      sendJson(res, 400, { ok: false, err: e.message || 'Bad command request.' });
    }
    return true;
  }

  // 2. Announcements (public/authenticated active list + Admin CRUD)
  if (req.method === 'GET' && pathname === '/api/announcements') {
    const items = await db.listAnnouncements(true);
    sendJson(res, 200, { ok: true, announcements: items });
    return true;
  }

  if (pathname.startsWith('/api/admin/announcements')) {
    if (!(await checkAdminAuth(req))) {
      sendJson(res, 401, { ok: false, err: 'Admin authentication required.' });
      return true;
    }
    if (req.method === 'GET') {
      const items = await db.listAnnouncements(false);
      sendJson(res, 200, { ok: true, announcements: items });
      return true;
    }
    if (req.method === 'POST') {
      const body = await readJsonBody(req);
      if (body.action === 'delete' && body.id) {
        await db.deleteAnnouncement(body.id);
        const items = await db.listAnnouncements(false);
        sendJson(res, 200, { ok: true, announcements: items });
        return true;
      }
      const title = String(body.title || '').trim();
      const message = String(body.message || '').trim();
      if (!title || !message) {
        sendJson(res, 400, { ok: false, err: 'Announcement title and message are required.' });
        return true;
      }
      const saved = await db.upsertAnnouncement({
        id: body.id || undefined,
        title,
        message,
        kind: body.kind || 'announcement',
        active: body.active !== false
      });
      if (!body.id && saved.active) {
        await db.createNotification({
          targetUid: 'all',
          kind: 'announcement',
          title: saved.title,
          body: saved.message,
          meta: { announcementId: saved.id }
        });
      }
      const items = await db.listAnnouncements(false);
      sendJson(res, 200, { ok: true, saved, announcements: items });
      return true;
    }
  }

  // 3. Notifications (bell drawer + Admin direct/broadcast notifications)
  if (req.method === 'POST' && pathname === '/api/admin/notifications') {
    if (!(await checkAdminAuth(req))) {
      sendJson(res, 401, { ok: false, err: 'Admin authentication required.' });
      return true;
    }
    const body = await readJsonBody(req);
    const title = String(body.title || '').trim();
    const message = String(body.body != null ? body.body : (body.message || '')).trim();
    const rawTarget = String(body.targetUid || body.target || 'all').trim();
    if (!title || !message) {
      sendJson(res, 400, { ok: false, err: 'Notification title and message are required.' });
      return true;
    }
    let targetUid = 'all';
    if (rawTarget && rawTarget.toLowerCase() !== 'all') {
      const cleanEmail = rawTarget.toLowerCase();
      let u = await db.getAuthUser(cleanEmail).catch(() => null);
      if (!u) u = await db.getAuthUserByUid(rawTarget).catch(() => null);
      if (!u) {
        sendJson(res, 404, { ok: false, err: 'Target student account not found: ' + rawTarget });
        return true;
      }
      targetUid = u.uid || u.email || rawTarget;
    }
    const created = await db.createNotification({
      targetUid,
      kind: 'admin',
      title,
      body: message,
      meta: { sentBy: 'admin', target: rawTarget || 'all' }
    });
    sendJson(res, 200, { ok: true, notification: created, message: targetUid === 'all' ? 'Notification sent to all students.' : `Notification sent to ${rawTarget}.` });
    return true;
  }

  if (req.method === 'GET' && pathname === '/api/notifications') {
    const sess = await getAuthSession(req);
    if (!sess) {
      sendJson(res, 401, { ok: false, err: 'Sign in required.' });
      return true;
    }
    const uid = sess.uid || sess.email || 'student';
    const items = await db.listNotificationsForStudent(uid);
    const announcements = await db.listAnnouncements(true);
    const unreadCount = items.filter(x => !x.readAt).length;
    sendJson(res, 200, { ok: true, notifications: items, announcements, unreadCount });
    return true;
  }

  if (req.method === 'POST' && pathname === '/api/notifications/read') {
    const sess = await getAuthSession(req);
    if (!sess) {
      sendJson(res, 401, { ok: false, err: 'Sign in required.' });
      return true;
    }
    const body = await readJsonBody(req);
    const uid = sess.uid || sess.email || 'student';
    await db.markNotificationsRead(uid, body.id || null);
    const items = await db.listNotificationsForStudent(uid);
    sendJson(res, 200, { ok: true, notifications: items, unreadCount: items.filter(x => !x.readAt).length });
    return true;
  }

  // 4. Student Contact Admin / Feedback
  if (pathname === '/api/feedback') {
    const sess = await getAuthSession(req);
    if (!sess || sess.role !== 'student') {
      sendJson(res, 401, { ok: false, err: 'Student sign-in required to submit feedback.' });
      return true;
    }
    if (req.method === 'GET') {
      const items = await db.listFeedbackForStudent(sess.uid || sess.email, sess.email);
      sendJson(res, 200, { ok: true, items });
      return true;
    }
    if (req.method === 'POST') {
      const body = await readJsonBody(req);
      const allowedCats = new Set(['Bug', 'Error', 'Suggestion', 'Question', 'Other']);
      const category = allowedCats.has(String(body.category || '')) ? String(body.category) : 'Other';
      const section = String(body.section || '').trim().slice(0, 60);
      const rawSubj = String(body.subject || '').trim();
      const subject = section ? `[${section}] ${rawSubj || (category + ' Report')}` : (rawSubj || `${category} Report`);
      const message = String(body.message || '').trim();
      if (!message || message.length < 4) {
        sendJson(res, 400, { ok: false, err: 'Please enter a descriptive message (at least 4 characters).' });
        return true;
      }
      const created = await db.createFeedback({
        studentUid: sess.uid || sess.email,
        studentEmail: sess.email,
        studentName: sess.name || 'Student',
        category,
        subject,
        message
      });
      sendJson(res, 200, { ok: true, item: created, message: 'Problem report sent to Admin cleanly.' });
      return true;
    }
  }

  if (pathname === '/api/admin/feedback' || pathname === '/api/admin/feedback/reply') {
    if (!(await checkAdminAuth(req))) {
      sendJson(res, 401, { ok: false, err: 'Admin authentication required.' });
      return true;
    }
    if (req.method === 'GET') {
      const items = await db.listAllFeedback();
      sendJson(res, 200, { ok: true, items });
      return true;
    }
    if (req.method === 'POST') {
      const body = await readJsonBody(req);
      const id = String(body.id || '').trim();
      if (!id) {
        sendJson(res, 400, { ok: false, err: 'Feedback ID is required.' });
        return true;
      }
      const updated = await db.updateFeedbackAdmin(id, {
        status: body.status,
        adminReply: body.adminReply != null ? body.adminReply : body.reply
      });
      if (!updated) {
        sendJson(res, 404, { ok: false, err: 'Feedback ticket not found.' });
        return true;
      }
      const items = await db.listAllFeedback();
      sendJson(res, 200, { ok: true, item: updated, items });
      return true;
    }
  }

  // 5. Custom Admin Questions CRUD + Smart Mixed-Subject PDF Question Import, Review & History
  if (req.method === 'GET' && pathname === '/api/questions/custom') {
    const sess = await getAuthSession(req);
    const adm = await checkAdminAuth(req);
    if (!sess && !adm) {
      sendJson(res, 401, { ok: false, err: 'Authentication required.' });
      return true;
    }
    const course = reqUrl.searchParams.get('course') || '';
    const items = await db.listCustomQuestions(course);
    const outItems = adm
      ? items
      : items.map((q) => {
          const clone = Object.assign({}, q);
          delete clone.correctAnswer;
          delete clone.correctIndex;
          delete clone.answerIndex;
          delete clone.answer;
          delete clone.hiddenTests;
          delete clone.explanation;
          return clone;
        });
    sendJson(res, 200, { ok: true, questions: outItems });
    return true;
  }

  if (pathname === '/api/admin/questions' || pathname === '/api/admin/questions/delete') {
    if (!(await checkAdminAuth(req))) {
      sendJson(res, 401, { ok: false, err: 'Admin authentication required.' });
      return true;
    }
    if (req.method === 'GET') {
      const course = reqUrl.searchParams.get('course') || '';
      const items = await db.listCustomQuestions(course);
      sendJson(res, 200, { ok: true, questions: items });
      return true;
    }
    if (req.method === 'POST') {
      const body = await readJsonBody(req, 512 * 1024);
      if (pathname === '/api/admin/questions/delete' || body.action === 'delete') {
        await db.deleteCustomQuestion(body.id);
        const items = await db.listCustomQuestions();
        sendJson(res, 200, { ok: true, questions: items });
        return true;
      }
      if (Array.isArray(body.questions)) {
        const savedList = [];
        for (const q of body.questions.slice(0, 50)) {
          if (!q || !q.title) continue;
          savedList.push(await db.upsertCustomQuestion(q));
        }
        const items = await db.listCustomQuestions();
        sendJson(res, 200, { ok: true, savedCount: savedList.length, questions: items });
        return true;
      }
      const descTxt = String(body.description || body.statement || '').trim();
      if (!String(body.title || '').trim() || !descTxt) {
        sendJson(res, 400, { ok: false, err: 'Question title and problem description are required.' });
        return true;
      }
      const saved = await db.upsertCustomQuestion(Object.assign({}, body, {
        course: body.course || body.courseKey || 'c',
        description: descTxt
      }));
      const items = await db.listCustomQuestions();
      sendJson(res, 200, { ok: true, question: saved, questions: items });
      return true;
    }
  }

  if (req.method === 'GET' && pathname === '/api/admin/pdf-import/history') {
    if (!(await checkAdminAuth(req))) {
      sendJson(res, 401, { ok: false, err: 'Admin authentication required.' });
      return true;
    }
    const list = await db.getPortalMeta('ws_pdf_imports_v1', []);
    const safeList = (Array.isArray(list) ? list : []).map(b => ({
      batchId: b.batchId,
      fileName: b.fileName,
      uploadedAt: b.uploadedAt,
      pageCount: b.pageCount || 1,
      extractionMethod: b.extractionMethod || 'pdf-text-layer',
      extractionStatus: b.extractionStatus || 'Completed',
      importStatus: b.importStatus || 'Pending Review',
      totalDetected: Number((b.counts && b.counts.totalDetected) || 0),
      validCount: Number((b.counts && b.counts.validCount) || 0),
      importedCount: Number(b.importedCount || 0),
      skippedCount: Number(b.skippedCount || 0),
      duplicateCount: Number((b.counts && b.counts.duplicateCount) || 0),
      failedCount: Number(b.failedCount || 0),
      summaryBySubject: b.summaryBySubject || {}
    }));
    sendJson(res, 200, { ok: true, history: safeList });
    return true;
  }

  if (req.method === 'GET' && pathname === '/api/admin/pdf-import/batch') {
    if (!(await checkAdminAuth(req))) {
      sendJson(res, 401, { ok: false, err: 'Admin authentication required.' });
      return true;
    }
    const batchId = String(reqUrl.searchParams.get('id') || '').trim();
    const list = await db.getPortalMeta('ws_pdf_imports_v1', []);
    const batch = (Array.isArray(list) ? list : []).find(b => b.batchId === batchId);
    if (!batch) {
      sendJson(res, 404, { ok: false, err: 'Import batch not found.' });
      return true;
    }
    sendJson(res, 200, { ok: true, batch });
    return true;
  }

  if (req.method === 'POST' && pathname === '/api/admin/pdf-import/approve') {
    if (!(await checkAdminAuth(req))) {
      sendJson(res, 401, { ok: false, err: 'Admin authentication required.' });
      return true;
    }
    try {
      const body = await readJsonBody(req, 2 * 1024 * 1024);
      const batchId = String(body.batchId || '').trim();
      const rawItems = Array.isArray(body.items) ? body.items : [];
      if (!rawItems.length) {
        sendJson(res, 400, { ok: false, err: 'Select at least one reviewed question to publish.' });
        return true;
      }

      const existingCustom = await db.listCustomQuestions();
      const savedList = [];
      const skippedDuplicates = [];
      const failedItems = [];
      const existingIds = new Set(existingCustom.map(q => q.id));

      for (const rawQ of rawItems.slice(0, 120)) {
        if (!rawQ) continue;
        const title = String(rawQ.title || '').trim();
        const desc = String(rawQ.description || '').trim();
        const course = String(rawQ.course || 'c').trim().toLowerCase();
        if (!title || !desc) {
          failedItems.push({ title: title || 'Untitled', reason: 'Missing title or question description.' });
          continue;
        }
        const isDupFlag = rawQ.reviewStatus === 'duplicate' && !rawQ.allowDuplicate;
        if (isDupFlag) {
          skippedDuplicates.push({ title: title || 'Untitled', course, reason: rawQ.statusReason || 'Skipped duplicate question.' });
          continue;
        }
        if (course === 'unclassified') {
          failedItems.push({ title, reason: 'Assign a valid subject category before publishing.' });
          continue;
        }
        let qId = String(rawQ.id || ('cq_' + Date.now() + '_' + Math.random().toString(36).slice(2, 7)));
        while (existingIds.has(qId)) {
          qId = 'cq_' + Date.now() + '_' + Math.random().toString(36).slice(2, 8);
        }
        existingIds.add(qId);
        const options = Array.isArray(rawQ.options) ? rawQ.options.map(String).filter(Boolean) : [];
        const saved = await db.upsertCustomQuestion({
          id: qId,
          course,
          level: Math.max(1, Number(rawQ.level || 1) || 1),
          setNum: Math.max(1, Number(rawQ.setNum || 1) || 1),
          title,
          topic: String(rawQ.topic || '').trim(),
          difficulty: ['Easy', 'Medium', 'Hard'].includes(rawQ.difficulty) ? rawQ.difficulty : 'Easy',
          questionType: rawQ.questionType || (options.length >= 2 ? 'mcq' : 'coding'),
          description: desc,
          options,
          correctAnswer: String(rawQ.correctAnswer || ''),
          correctIndex: rawQ.correctIndex != null ? Number(rawQ.correctIndex) : null,
          explanation: String(rawQ.explanation || ''),
          inputFormat: String(rawQ.inputFormat || ''),
          outputFormat: String(rawQ.outputFormat || ''),
          constraints: String(rawQ.constraints || ''),
          sampleInput: String(rawQ.sampleInput || ''),
          expectedOutput: String(rawQ.expectedOutput || ''),
          hiddenTests: (rawQ.sampleInput && rawQ.expectedOutput) ? [{ input: String(rawQ.sampleInput), output: String(rawQ.expectedOutput) }] : (Array.isArray(rawQ.hiddenTests) ? rawQ.hiddenTests : []),
          sourcePdf: String(rawQ.sourcePdf || body.fileName || ''),
          sourcePage: Number(rawQ.sourcePage || 1),
          sourcePageEnd: Number(rawQ.sourcePageEnd || rawQ.sourcePage || 1),
          importBatchId: batchId || null,
          importedAt: Date.now()
        });
        savedList.push(saved);
      }

      // Update Import History record non-destructively
      const histList = await db.getPortalMeta('ws_pdf_imports_v1', []);
      let updatedRecord = null;
      if (Array.isArray(histList) && batchId) {
        const idx = histList.findIndex(b => b.batchId === batchId);
        if (idx >= 0) {
          const rec = histList[idx];
          const totalDet = Number((rec.counts && rec.counts.totalDetected) || rawItems.length);
          rec.importedCount = Number(rec.importedCount || 0) + savedList.length;
          rec.skippedCount = Math.max(0, totalDet - rec.importedCount - failedItems.length);
          rec.failedCount = failedItems.length;
          rec.importStatus = savedList.length > 0
            ? (rec.importedCount >= totalDet ? 'Approved & Published' : 'Partially Approved')
            : 'No Items Published';
          rec.approvedAt = Date.now();
          updatedRecord = rec;
          await db.setPortalMeta('ws_pdf_imports_v1', histList);
        }
      }

      if (typeof db.appendAccessAuditLog === 'function') {
        await db.appendAccessAuditLog({
          eventType: 'ADMIN_PDF_IMPORT_APPROVE',
          targetEmail: 'admin',
          actor: 'admin',
          detail: { batchId, savedCount: savedList.length, skippedDuplicates: skippedDuplicates.length, failedCount: failedItems.length }
        }).catch(() => { });
      }

      const allItems = await db.listCustomQuestions();
      sendJson(res, 200, {
        ok: true,
        savedCount: savedList.length,
        skippedDuplicates,
        failedItems,
        questions: allItems,
        importRecord: updatedRecord
      });
    } catch (e) {
      sendJson(res, 400, { ok: false, err: e.message || 'Unable to approve imported questions.' });
    }
    return true;
  }

  if (req.method === 'POST' && pathname === '/api/admin/pdf-import') {
    if (!(await checkAdminAuth(req))) {
      sendJson(res, 401, { ok: false, err: 'Admin authentication required.' });
      return true;
    }
    try {
      const body = await readJsonBody(req, 6 * 1024 * 1024);
      const defaultCourse = String(body.course || body.defaultCourse || 'auto').toLowerCase();
      const defaultLevel = Number(body.level || 1) || 1;
      const fileName = String(body.fileName || (body.pdfBase64 ? 'uploaded-questions.pdf' : 'pasted-questions.txt')).trim().slice(0, 140);
      let rawText = String(body.rawText || '').trim();
      let pages = [];
      let extractionMethod = 'manual-text';
      let pdfSha256 = '';

      if (!rawText && body.pdfBase64) {
        const b64 = String(body.pdfBase64).replace(/^data:application\/pdf;base64,/i, '');
        const buf = Buffer.from(b64, 'base64');
        pdfSha256 = crypto.createHash('sha256').update(buf).digest('hex');
        pages = extractPdfPagesLocal(buf);
        rawText = pages.map(p => p.text).filter(Boolean).join('\n\n').trim();
        extractionMethod = 'pdf-text-layer';
        if (rawText.length < 25) {
          const ocr = await callExternalOcrIfConfigured(b64);
          if (ocr.used && ocr.text) {
            rawText = ocr.text;
            pages = [{ pageNumber: 1, text: rawText }];
            extractionMethod = 'external-ocr';
          } else {
            sendJson(res, 200, {
              ok: false,
              needsOcr: true,
              fileName,
              pageCount: pages.length || 1,
              extractionMethod,
              rawText,
              questions: [],
              err: ocr.used
                ? (`OCR attempted (${ocr.err}) — paste extracted question text below to review before publishing.`)
                : 'This PDF appears scanned/image-based with no selectable text layer, and OCR_API_KEY is not configured. Paste the text manually or configure OCR_API_KEY in Vercel to extract scanned pages.'
            });
            return true;
          }
        }
      }

      if (!rawText) {
        sendJson(res, 400, { ok: false, err: 'Upload a PDF file or provide extracted text to structure.' });
        return true;
      }

      const existingCustom = await db.listCustomQuestions().catch(() => []);
      const extracted = smartExtractAndClassify({
        pages: pages.length ? pages : [{ pageNumber: 1, text: rawText }],
        rawText,
        defaultCourse,
        defaultLevel,
        existingCustomQuestions: existingCustom
      });

      const batchId = 'pdf_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6);
      const questionsWithMeta = extracted.items.map(it => Object.assign({}, it, { sourcePdf: fileName, importBatchId: batchId }));

      const batchRecord = {
        batchId,
        fileName,
        pdfSha256,
        uploadedAt: Date.now(),
        pageCount: extracted.pageCount,
        extractionMethod,
        extractionStatus: 'Completed',
        importStatus: 'Pending Review',
        importedCount: 0,
        skippedCount: 0,
        failedCount: 0,
        counts: extracted.counts,
        summaryBySubject: extracted.summaryBySubject,
        strippedNotes: extracted.strippedNotes.slice(0, 30),
        items: questionsWithMeta
      };

      const prevHistory = await db.getPortalMeta('ws_pdf_imports_v1', []);
      const nextHistory = [batchRecord].concat(Array.isArray(prevHistory) ? prevHistory : []).slice(0, 40);
      await db.setPortalMeta('ws_pdf_imports_v1', nextHistory);

      sendJson(res, 200, {
        ok: true,
        batchId,
        fileName,
        pageCount: extracted.pageCount,
        extractionMethod,
        extractionStatus: 'Completed',
        rawTextPreview: (extracted.combinedText || rawText).slice(0, 4000),
        counts: extracted.counts,
        summaryBySubject: extracted.summaryBySubject,
        strippedNotes: extracted.strippedNotes.slice(0, 30),
        questions: questionsWithMeta,
        importRecord: {
          batchId,
          fileName,
          uploadedAt: batchRecord.uploadedAt,
          pageCount: batchRecord.pageCount,
          extractionStatus: batchRecord.extractionStatus,
          importStatus: batchRecord.importStatus,
          counts: batchRecord.counts
        }
      });
    } catch (e) {
      sendJson(res, 400, { ok: false, err: e.message || 'Unable to parse PDF file.' });
    }
    return true;
  }

  return false;
}

module.exports = {
  handleWsFeaturesRoute,
  extractPdfTextLocal,
  structureQuestionsFromText,
  evalVirtualLinuxCommand
};

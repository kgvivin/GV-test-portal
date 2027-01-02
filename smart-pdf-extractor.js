'use strict';

const zlib = require('zlib');

const SUBJECT_LABELS = {
  c: 'C Programming',
  cpp: 'C++',
  python: 'Python',
  java: 'Java',
  sql: 'SQL',
  linux: 'Linux',
  dsa: 'DSA',
  dbms: 'DBMS',
  aptitude: 'Aptitude',
  unclassified: 'Other / Unclassified'
};

const VALID_COURSES = new Set(Object.keys(SUBJECT_LABELS));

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
  if (/^\xfe\xff/.test(out)) {
    let u16 = '';
    for (let i = 2; i + 1 < out.length; i += 2) {
      u16 += String.fromCharCode(((out.charCodeAt(i) & 0xff) << 8) | (out.charCodeAt(i + 1) & 0xff));
    }
    return u16;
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
  return buf.toString('utf8');
}

function sanitizePdfText(txt) {
  // Keep printable ASCII, tabs/newlines, Latin extended, Tamil (\u0B80-\u0BFF), and common math/code symbols (\u2000-\u27BF)
  return String(txt || '')
    .replace(/\r\n?/g, '\n')
    .replace(/[^\x09\x0A\x20-\x7E\u00A0-\u024F\u0B80-\u0BFF\u2000-\u27BF]/g, ' ')
    .replace(/[ \t]+$/gm, '')
    .replace(/\n{4,}/g, '\n\n\n')
    .trim();
}

function extractTextFromContentStream(streamText) {
  const lines = [];
  const btBlocks = streamText.match(/BT[\s\S]*?ET/g) || [streamText];

  for (const blk of btBlocks) {
    let currentLine = '';
    let lastX = null;
    let lastY = null;
    const flushLine = () => {
      if (currentLine.trim() || lines.length) {
        lines.push(currentLine.replace(/[ \t]+$/, ''));
      }
      currentLine = '';
    };

    const tokens = blk.match(/\((?:\\.|[^\\()])*\)|<[0-9A-Fa-f\s]+>|(?:-?\d+(?:\.\d+)?\s+){1,6}(?:Td|TD|Tm)|T\*|Tj|TJ|'|"/g) || [];
    for (let ti = 0; ti < tokens.length; ti++) {
      const tok = tokens[ti];
      if (tok.startsWith('(')) {
        const next = tokens[ti + 1] || '';
        const str = decodePdfLiteralString(tok.slice(1, -1));
        if (next === "'" || next === '"') {
          flushLine();
        }
        currentLine += str;
      } else if (tok.startsWith('<')) {
        currentLine += decodePdfHexString(tok.slice(1, -1));
      } else if (tok === 'T*') {
        flushLine();
      } else if (/Tm$/.test(tok)) {
        const nums = tok.trim().split(/\s+/).slice(0, -1).map(Number);
        if (nums.length >= 6) {
          const x = nums[4], y = nums[5];
          if (lastY !== null && Math.abs(y - lastY) > 2.5) {
            flushLine();
            const indentSpaces = Math.max(0, Math.min(24, Math.round((x - 72) / 5.5)));
            if (indentSpaces > 0) currentLine += ' '.repeat(indentSpaces);
          } else if (lastX !== null && x - lastX > 10 && currentLine && !currentLine.endsWith(' ')) {
            currentLine += ' ';
          }
          lastX = x;
          lastY = y;
        }
      } else if (/T[dD]$/.test(tok)) {
        const nums = tok.trim().split(/\s+/).slice(0, -1).map(Number);
        if (nums.length >= 2) {
          const dx = nums[0], dy = nums[1];
          if (Math.abs(dy) > 2.5) {
            flushLine();
            const indentSpaces = Math.max(0, Math.min(24, Math.round((dx) / 5.5)));
            if (indentSpaces > 0) currentLine += ' '.repeat(indentSpaces);
          } else if (dx > 8 && currentLine && !currentLine.endsWith(' ')) {
            currentLine += ' ';
          }
        }
      }
    }
    if (currentLine.trim()) flushLine();
  }

  // Fallback check if tokenizer saw sparse TJ arrays inside parentheses not matched cleanly
  const out = lines.join('\n').trim();
  if (out) return out;

  const fallbackPieces = [];
  const litRe = /\((?:\\.|[^\\()])*\)\s*(?:Tj|'|")/g;
  let m;
  while ((m = litRe.exec(streamText)) !== null) {
    const inner = m[0].replace(/\)\s*(?:Tj|'|")$/, '').slice(1);
    fallbackPieces.push(decodePdfLiteralString(inner));
  }
  return fallbackPieces.join(' ').trim();
}

function inflatePdfStream(rawBuf, dictSlice) {
  if (/\/FlateDecode/i.test(dictSlice)) {
    try { return zlib.inflateSync(rawBuf).toString('latin1'); } catch (_) { }
    try { return zlib.inflateRawSync(rawBuf).toString('latin1'); } catch (_) { }
    return '';
  }
  return rawBuf.toString('latin1');
}

function extractPdfPagesLocal(pdfBuffer) {
  if (!Buffer.isBuffer(pdfBuffer) || pdfBuffer.slice(0, 5).toString('ascii') !== '%PDF-') {
    throw new Error('Invalid PDF file header.');
  }
  const latin = pdfBuffer.toString('latin1');

  // Index PDF objects cleanly to map Page -> Contents streams in reading order
  const objMap = new Map();
  const objRe = /(\d+)\s+\d+\s+obj\b([\s\S]*?)endobj/g;
  let om;
  while ((om = objRe.exec(latin)) !== null) {
    objMap.set(Number(om[1]), om[2]);
  }

  const streamTextByObj = new Map();
  for (const [objNum, body] of objMap.entries()) {
    const sm = body.match(/^([\s\S]*?)stream\r?\n([\s\S]*?)\r?\nendstream/);
    if (!sm) continue;
    const dictSlice = sm[1];
    if (/\/Subtype\s*\/Image/i.test(dictSlice)) continue;
    const decoded = inflatePdfStream(Buffer.from(sm[2], 'latin1'), dictSlice);
    if (decoded && (/BT[\s\S]*?ET/.test(decoded) || /\)\s*T[jJ]/.test(decoded) || />\s*T[jJ]/.test(decoded))) {
      const txt = sanitizePdfText(extractTextFromContentStream(decoded));
      if (txt) streamTextByObj.set(objNum, txt);
    }
  }

  const pages = [];
  for (const [, body] of objMap.entries()) {
    if (!/\/Type\s*\/Page\b(?![sS])/.test(body)) continue;
    const contentsMatch = body.match(/\/Contents\s*(?:\[([\s\S]*?)\]|(\d+)\s+\d+\s+R)/);
    let pageTxt = '';
    if (contentsMatch) {
      const refs = contentsMatch[1]
        ? [...contentsMatch[1].matchAll(/(\d+)\s+\d+\s+R/g)].map(m => Number(m[1]))
        : [Number(contentsMatch[2])];
      pageTxt = refs.map(id => streamTextByObj.get(id) || '').filter(Boolean).join('\n');
    }
    pages.push({ pageNumber: pages.length + 1, text: pageTxt });
  }

  if (pages.some(p => p.text.trim().length > 0)) {
    return pages;
  }

  // Fallback for PDFs without explicit obj headers around streams
  const chunks = [];
  const streamRe = /stream\r?\n([\s\S]*?)\r?\nendstream/g;
  let match;
  while ((match = streamRe.exec(latin)) !== null) {
    const dictSlice = latin.slice(Math.max(0, match.index - 240), match.index);
    if (/\/Subtype\s*\/Image/i.test(dictSlice)) continue;
    const decoded = inflatePdfStream(Buffer.from(match[1], 'latin1'), dictSlice);
    if (decoded && (/BT[\s\S]*?ET/.test(decoded) || /\)\s*T[jJ]/.test(decoded))) {
      const txt = sanitizePdfText(extractTextFromContentStream(decoded));
      if (txt) chunks.push(txt);
    }
  }
  return chunks.length
    ? chunks.map((txt, idx) => ({ pageNumber: idx + 1, text: txt }))
    : [{ pageNumber: 1, text: '' }];
}

function stripRepeatedHeadersAndFooters(pages) {
  const cleanPages = [];
  const strippedNotes = [];
  if (pages.length < 3) {
    return {
      pages: pages.map(p => ({
        pageNumber: p.pageNumber,
        text: p.text.replace(/^\s*(?:Page\s+\d+(?:\s+of\s+\d+)?|\-\s*\d+\s*\-)\s*$/gim, '').trim()
      })),
      strippedNotes
    };
  }

  const topCounts = new Map();
  const botCounts = new Map();
  for (const p of pages) {
    const ls = String(p.text || '').split('\n').map(l => l.trim()).filter(Boolean);
    if (ls.length > 2) {
      const first = ls[0].replace(/\d+/g, '#');
      const last = ls[ls.length - 1].replace(/\d+/g, '#');
      if (first.length <= 90) topCounts.set(first, (topCounts.get(first) || 0) + 1);
      if (last.length <= 90) botCounts.set(last, (botCounts.get(last) || 0) + 1);
    }
  }
  const repTop = new Set([...topCounts.entries()].filter(([, c]) => c >= Math.max(3, Math.floor(pages.length * 0.5))).map(([k]) => k));
  const repBot = new Set([...botCounts.entries()].filter(([, c]) => c >= Math.max(3, Math.floor(pages.length * 0.5))).map(([k]) => k));

  for (const p of pages) {
    const ls = String(p.text || '').split('\n');
    const kept = ls.filter((line, idx) => {
      const tr = line.trim();
      if (/^(?:Page\s+\d+(?:\s+of\s+\d+)?|\d+\s*\/\s*\d+)$/i.test(tr)) {
        strippedNotes.push({ pageNumber: p.pageNumber, text: tr, reason: 'Page number footer stripped' });
        return false;
      }
      const normKey = tr.replace(/\d+/g, '#');
      if (idx === 0 && repTop.has(normKey)) {
        strippedNotes.push({ pageNumber: p.pageNumber, text: tr, reason: 'Repeated page header removed' });
        return false;
      }
      if (idx >= ls.length - 2 && repBot.has(normKey)) {
        strippedNotes.push({ pageNumber: p.pageNumber, text: tr, reason: 'Repeated page footer removed' });
        return false;
      }
      return true;
    });
    cleanPages.push({ pageNumber: p.pageNumber, text: kept.join('\n').trim() });
  }
  return { pages: cleanPages, strippedNotes };
}

function normalizeQuestionFingerprint(text) {
  return String(text || '')
    .toLowerCase()
    .replace(/^(?:question\s*\d+|q\.?\s*\d+|\d+\s*[.)])\s*/i, '')
    .replace(/[`'".,:;!?()[\]{}<>\-_=+/*\\|~@#$%^&]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function buildExistingQuestionIndex(customDbQuestions) {
  const exactMap = new Map();
  const tokenSets = [];
  const register = (course, id, title, body) => {
    const tNorm = normalizeQuestionFingerprint(title);
    const bNorm = normalizeQuestionFingerprint(body);
    if (tNorm.length >= 10 && !exactMap.has(tNorm)) exactMap.set(tNorm, { course, id, title });
    if (bNorm.length >= 24 && !exactMap.has(bNorm)) exactMap.set(bNorm, { course, id, title });
    const full = (tNorm + ' ' + bNorm).trim();
    const toks = new Set(full.split(' ').filter(w => w.length >= 4));
    if (toks.size >= 4) tokenSets.push({ course, id, title, toks });
  };

  try {
    const { loadQuestionBank } = require('./question-bank');
    const bank = loadQuestionBank();
    for (const [ck, cat] of Object.entries((bank && bank.CATS) || {})) {
      const lang = (cat && cat.lang) || 'c';
      for (let i = 0; i < ((cat && cat.qs) || []).length; i++) {
        const q = cat.qs[i];
        if (!q) continue;
        register(lang, `${ck}_q_${i}`, q.title || q.t, q.p || q.desc || q.d || '');
      }
    }
  } catch (_) { }

  try {
    const { SQL_LEVEL_DEFS } = require('./sql-questions');
    for (const lv of SQL_LEVEL_DEFS) {
      for (const q of (lv.qs || [])) register('sql', q.id, q.title, q.scenario || q.task || '');
    }
    const sqlLab = require('./sql-lab-level1');
    for (const q of (sqlLab.QUESTIONS || [])) register('sql', q.id, q.title, q.scenario || '');
  } catch (_) { }

  try {
    const dsa = require('./dsa-backend');
    for (const lv of (dsa.DEFAULT_DSA_LEVELS || [])) {
      for (const p of (lv.codingProblems || [])) register('dsa', p.id, p.title, p.description || '');
    }
  } catch (_) { }

  try {
    const { SQL_QUIZ_BANK } = require('./sql-quiz-backend');
    for (const q of (SQL_QUIZ_BANK || [])) register('sql', q.id, q.topic, q.question);
  } catch (_) { }

  for (const cq of (Array.isArray(customDbQuestions) ? customDbQuestions : [])) {
    register(cq.course || 'c', cq.id, cq.title, cq.description || '');
  }

  return { exactMap, tokenSets };
}

function findDuplicateMatch(item, indexObj, batchSeen) {
  const titleNorm = normalizeQuestionFingerprint(item.title);
  const descNorm = normalizeQuestionFingerprint(item.description);
  const combinedNorm = normalizeQuestionFingerprint((item.title || '') + ' ' + (item.description || ''));

  for (const key of [titleNorm, descNorm, combinedNorm]) {
    if (key.length >= 12 && indexObj.exactMap.has(key)) {
      return { source: 'portal-bank', hit: indexObj.exactMap.get(key) };
    }
    if (key.length >= 12 && batchSeen.has(key)) {
      return { source: 'current-pdf-batch', hit: batchSeen.get(key) };
    }
  }

  const candToks = new Set(combinedNorm.split(' ').filter(w => w.length >= 4));
  if (candToks.size >= 5) {
    for (const entry of indexObj.tokenSets) {
      let inter = 0;
      for (const w of candToks) if (entry.toks.has(w)) inter++;
      const sim = inter / Math.max(candToks.size, entry.toks.size);
      if (sim >= 0.82) return { source: 'portal-bank-similar', hit: { course: entry.course, id: entry.id, title: entry.title } };
    }
  }
  return null;
}

function classifyQuestionSubject(text, fallbackCourse) {
  const full = String(text || '');
  const lo = full.toLowerCase();
  const scores = { c: 0, cpp: 0, python: 0, java: 0, sql: 0, linux: 0, dsa: 0, dbms: 0, aptitude: 0 };

  const bump = (k, pts) => { scores[k] = (scores[k] || 0) + pts; };

  // Strong syntactic & domain evidence scoring (semantic + syntax, never single weak keyword alone)
  if (/#\s*include\s*<\s*stdio\.h\s*>|\bprintf\s*\(|\bscanf\s*\(|\b(?:malloc|calloc|realloc|free)\s*\(|void\s+\*|\bint\s+\*\s*[a-z_]/i.test(full)) bump('c', 5);
  if (/\b(?:c programming|c language|pointers?\s+in\s+c|struct\s+[a-z_]\w*\s*\{|union\s+[a-z_])/i.test(full)) bump('c', 3);

  if (/#\s*include\s*<\s*iostream\s*>|\bcout\s*<<|\bcin\s*>>|\busing\s+namespace\s+std\b|\bstd::|\bvector\s*<|\btemplate\s*<|\bvirtual\s+[a-z_]/i.test(full)) bump('cpp', 6);
  if (/\b(?:c\+\+|stl|friend\s+function|operator\s+overloading|copy\s+constructor)\b/i.test(full)) bump('cpp', 4);

  if (/\bdef\s+[a-zA-Z_]\w*\s*\([^)]*\)\s*:|\belif\b|\bprint\s*\(|\brange\s*\(|\blambda\s+[a-z_]|IndentationError|ZeroDivisionError|__init__|f["'][^"']*\{/i.test(full)) bump('python', 6);
  if (/\bpython\b|\b(?:dictionary|tuple|list comprehension|set comprehension)\b/i.test(full)) bump('python', 4);

  if (/\bpublic\s+class\b|\bpublic\s+static\s+void\s+main\b|\bSystem\.out\.|\bScanner\s*\(|\bStringBuilder\b|\bStringBuffer\b|\bimplements\b|\bextends\b|\bJVM\b/i.test(full)) bump('java', 6);
  if (/\bjava\b|\binterface\s+[A-Z]\w*|\bmethod\s+overloading|\bmethod\s+overriding/i.test(full)) bump('java', 4);

  if (/\bSELECT\b[\s\S]{1,120}\bFROM\b|\bINSERT\s+INTO\b|\bUPDATE\b[\s\S]{1,80}\bSET\b|\bDELETE\s+FROM\b|\bCREATE\s+TABLE\b|\bALTER\s+TABLE\b|\bGROUP\s+BY\b|\bHAVING\b|\b(?:INNER|LEFT|RIGHT|FULL)\s+JOIN\b/i.test(full)) bump('sql', 6);
  if (/\bsql\b|\bforeign\s+key\b|\bprimary\s+key\b|\border\s+by\b/i.test(full)) bump('sql', 3);

  if (/\b(?:chmod|chown|grep|awk|sed|mkdir|rmdir|rmdir|pwd|ls\s+-[a-z]+|cat\s+|wc\s+-|chmod\s+\d{3}|crontab|systemctl|bash|shell\s+script)\b/i.test(full)) bump('linux', 6);
  if (/\blinux\b|\bunix\b|\bprocess\s+id|\bsymlink|\binode|\bpermissions\b/i.test(full)) bump('linux', 4);

  if (/\b(?:binary\s+tree|binary\s+search\s+tree|bst|avl\s+tree|linked\s+list|doubly\s+linked|stack|queue|circular\s+queue|deque|heap|min-heap|max-heap|dijkstra|bfs|dfs|topological\s+sort|dynamic\s+programming|sliding\s+window|big\s*o|time\s+complexity|space\s+complexity|merge\s+sort|quick\s+sort|insertion\s+sort)\b/i.test(lo)) bump('dsa', 5);

  if (/\b(?:normalization|1nf|2nf|3nf|bcnf|functional\s+dependency|candidate\s+key|super\s+key|transitive\s+dependency|acid\s+properties|serializability|two-phase\s+locking|2pl|er\s+diagram|b\+?\s*tree|relational\s+algebra|dbms)\b/i.test(lo)) bump('dbms', 5);

  if (/\b(?:cost\s+price|selling\s+price|profit\s+%|loss\s+%|compound\s+interest|simple\s+interest|pipes?\s+and\s+cisterns?|upstream|downstream|average\s+speed|train\s+\d+|permutation|combination|probability|dice|ratio\s+\d+:\d+|alligation|partnership|calendar|clock\s+hands|hcf|lcm)\b/i.test(lo)) bump('aptitude', 5);

  // Explicit header tags if present inside text (e.g. "[Python]" or "Subject: DBMS")
  const explicit = full.match(/(?:Subject|Topic|Category|Track)\s*[:\-]\s*(C\+\+|CPP|Python|Java|SQL|Linux|DSA|DBMS|Aptitude|C\b)/i);
  if (explicit) {
    const m = explicit[1].toLowerCase();
    const map = { c: 'c', 'c++': 'cpp', cpp: 'cpp', python: 'python', java: 'java', sql: 'sql', linux: 'linux', dsa: 'dsa', dbms: 'dbms', aptitude: 'aptitude' };
    if (map[m]) bump(map[m], 6);
  }

  const ranked = Object.entries(scores).sort((a, b) => b[1] - a[1]);
  const [topSubj, topScore] = ranked[0];
  const [, secondScore] = ranked[1] || ['', 0];

  if (topScore >= 4 && (topScore - secondScore >= 2 || topScore >= 7)) {
    return { course: topSubj, confidence: topScore >= 7 ? 'high' : 'medium' };
  }
  if (topScore >= 3 && topScore > secondScore) {
    return { course: topSubj, confidence: 'medium' };
  }
  // If user selected a specific default course (not 'auto'), use 'unclassified' unless syntax signals match fallback cleanly
  const fb = String(fallbackCourse || '').toLowerCase();
  if (fb && fb !== 'auto' && VALID_COURSES.has(fb) && topScore === 0 && /input\s*:|output\s*:|constraints\s*:/i.test(full)) {
    return { course: fb, confidence: 'fallback' };
  }
  return { course: 'unclassified', confidence: 'low' };
}

function splitMixedPdfIntoBlocks(pages) {
  // Attach page marker lines cleanly before joining so multi-page questions stay continuous and keep start/end page numbers
  const joined = pages.map(p => `[[WS_PAGE_${p.pageNumber}]]\n${p.text || ''}`).join('\n');
  const lines = joined.split('\n');
  const blocks = [];
  let curLines = [];
  let curPage = (pages[0] && pages[0].pageNumber) || 1;
  let blockStartPage = curPage;
  let blockEndPage = curPage;

  const isQuestionStarter = (line, prevLine) => {
    const t = line.trim();
    if (!t || /^\[\[WS_PAGE_\d+\]\]$/.test(t)) return false;
    if (/^(?:Question\s+\d+|Q\.?\s*\d+|\[Q\d+\])\s*[:.\-–)]/i.test(t)) return true;
    // Numbered question line "1. Write ..." or "12) What ..." (avoid matching code or inline numbered option lists right after a stem)
    if (/^\d{1,3}\s*[.)]\s+[A-Za-z\u0B80-\u0BFF\[#]/.test(t)) {
      const p = String(prevLine || '').trim();
      const prevIsOption = /^(?:[A-Da-d][.)]|\([a-d]\))\s+/.test(p);
      const prevEndsStem = /\?\s*$/.test(p);
      if (!prevEndsStem && !prevIsOption) return true;
    }
    return false;
  };

  for (let i = 0; i < lines.length; i++) {
    const ln = lines[i];
    const pm = ln.trim().match(/^\[\[WS_PAGE_(\d+)\]\]$/);
    if (pm) {
      curPage = Number(pm[1]);
      if (curLines.length) blockEndPage = curPage;
      continue;
    }
    const prev = curLines.length ? curLines[curLines.length - 1] : '';
    if (curLines.length > 0 && isQuestionStarter(ln, prev)) {
      const txt = curLines.join('\n').trim();
      if (txt) blocks.push({ text: txt, startPage: blockStartPage, endPage: blockEndPage });
      curLines = [ln];
      blockStartPage = curPage;
      blockEndPage = curPage;
    } else {
      if (!curLines.length && ln.trim()) {
        blockStartPage = curPage;
        blockEndPage = curPage;
      }
      curLines.push(ln);
      if (ln.trim()) blockEndPage = curPage;
    }
  }
  if (curLines.length && curLines.join('\n').trim()) {
    blocks.push({ text: curLines.join('\n').trim(), startPage: blockStartPage, endPage: blockEndPage });
  }

  // Handle single massive unnumbered block containing blank-line-separated coding/MCQ stems
  if (blocks.length === 1 && blocks[0].text.split(/\n{2,}/).length > 1) {
    const parts = blocks[0].text.split(/\n{2,}/).map(s => s.trim()).filter(Boolean);
    const hasMultipleQPrompts = parts.filter(p => /\?\s*$|\b(?:Write\s+a\s+program|What\s+is|Which\s+of\s+the\s+following|Given\s+|Select\s+the)\b/i.test(p)).length >= 2;
    if (hasMultipleQPrompts) {
      return parts.map(p => ({ text: p, startPage: blocks[0].startPage, endPage: blocks[0].endPage }));
    }
  }
  return blocks;
}

function parseSingleQuestionBlock(blockObj, idx, defaultCourse, defaultLevel) {
  const blk = String(blockObj.text || '').trim();
  const lines = blk.split('\n');
  const firstNonEmpty = lines.find(l => l.trim()) || '';
  const numMatch = firstNonEmpty.trim().match(/^(?:Question\s*(\d+)|Q\.?\s*(\d+)|\[Q(\d+)\]|(\d{1,3})\s*[.)])\s*[:.\-–]?\s*(.*)$/i);
  const questionNumber = numMatch ? Number(numMatch[1] || numMatch[2] || numMatch[3] || numMatch[4]) : (idx + 1);

  const extractSection = (labels) => {
    const joined = labels.join('|');
    const allLabels = 'Title|Problem Statement|Description|Statement|Question|Input Format|Input|Output Format|Output|Constraints|Sample Input|Example Input|Sample Output|Expected Output|Example Output|Difficulty|Hint|Explanation|Answer|Ans|Correct Answer|Correct Option|Key|Topic|Subject|Category|Level';
    const re = new RegExp(`(?:^|\\n)\\s*(?:${joined})\\s*[:\\-]?\\s*([\\s\\S]*?)(?=\\n\\s*(?:${allLabels})\\s*[:\\-]|$)`, 'i');
    const m = blk.match(re);
    return m ? m[1].trim() : '';
  };

  // Extract MCQ options: A) ... B) ... C) ... D) ... OR (a)...(d)
  const options = [];
  const optMatches = [...blk.matchAll(/(?:^|\n)\s*(?:\(?([A-Da-d])\)?[.):\-])\s+(.+?)(?=(?:\n\s*(?:\(?[A-Da-d]\)?[.):\-])\s+|\n\s*(?:Answer|Ans|Correct|Explanation|Topic|Difficulty)\s*[:\-]|$))/gs)];
  for (const om of optMatches) {
    const optVal = om[2].trim();
    if (optVal) options.push(optVal);
  }

  const answerRaw = extractSection(['Answer', 'Correct Answer', 'Correct Option', 'Ans', 'Key']);
  let correctIndex = null;
  let correctAnswer = answerRaw;
  if (answerRaw && options.length) {
    const letterMatch = answerRaw.match(/^\(?([A-Da-d])\)?\b/);
    if (letterMatch) {
      const li = 'ABCD'.indexOf(letterMatch[1].toUpperCase());
      if (li >= 0 && li < options.length) {
        correctIndex = li;
        correctAnswer = options[li];
      }
    } else {
      const hitIdx = options.findIndex(o => o.toLowerCase() === answerRaw.toLowerCase());
      if (hitIdx >= 0) correctIndex = hitIdx;
    }
  }

  const explicitTitle = extractSection(['Title']);
  const firstClean = firstNonEmpty.trim().replace(/^(?:Question\s*\d+\s*[:.\-–]?\s*|Q\.?\s*\d+\s*[:.\-–]?\s*|\[Q\d+\]\s*[:.\-–]?\s*|\d+\s*[.)]\s*)/i, '').trim();
  const stemWithoutMeta = blk
    .split('\n')
    .filter(l => !/^\s*(?:(?:\(?[A-Da-d]\)?[.):\-])\s+|(?:Answer|Correct Answer|Correct Option|Ans|Key|Explanation|Topic|Subject|Category|Difficulty|Sample Input|Example Input|Sample Output|Expected Output|Input Format|Output Format|Constraints)\s*:)/i.test(l))
    .join('\n')
    .trim();

  const title = (explicitTitle || firstClean.split(/(?:Input\s*:|Output\s*:|Constraints\s*:)/i)[0].trim() || `Imported Question ${idx + 1}`).slice(0, 140);
  const desc = extractSection(['Problem Statement', 'Description', 'Statement', 'Question']) || stemWithoutMeta || firstClean || title;
  const explanation = extractSection(['Explanation', 'Hint']);
  const sampleInput = extractSection(['Sample Input', 'Example Input', 'Input']);
  const expectedOutput = extractSection(['Sample Output', 'Expected Output', 'Example Output', 'Output']);
  const inputFormat = extractSection(['Input Format']) || 'Standard input as described in the problem statement.';
  const outputFormat = extractSection(['Output Format']) || 'Print the required output cleanly.';
  const constraints = extractSection(['Constraints']) || '';
  const diffRaw = extractSection(['Difficulty']).toLowerCase();
  const difficulty = /hard/i.test(diffRaw) ? 'Hard' : (/medium|mod/i.test(diffRaw) ? 'Medium' : 'Easy');
  const topic = extractSection(['Topic', 'Subject', 'Category']) || '';

  // Classify intelligently
  const cls = classifyQuestionSubject(blk, defaultCourse);
  const lvMatch = blk.match(/\bLevel\s*[-:]?\s*(\d{1,2})\b/i);
  const levelHint = lvMatch ? Number(lvMatch[1]) : (Number(defaultLevel) || 0);
  const needsLevelReview = !lvMatch;

  const isMcq = options.length >= 2;
  const hasCodingIo = !!(sampleInput || expectedOutput || /\b(?:int\s+main|def\s+|public\s+static\s+void\s+main|SELECT\s+|CREATE\s+TABLE)\b/i.test(blk));
  const questionType = isMcq ? 'mcq' : (hasCodingIo ? 'coding' : 'short');

  // Filtering checks (incomplete / explanatory non-question)
  let reviewStatus = cls.course === 'unclassified' ? 'unclassified' : 'valid';
  let statusReason = cls.course === 'unclassified' ? 'Uncertain subject classification — assign a subject category before importing.' : 'Valid question ready for import.';

  if (blk.length < 18 || (!desc || desc.length < 8)) {
    reviewStatus = 'incomplete';
    statusReason = 'Question text is too short or incomplete.';
  } else if (/(?:^|\n)\s*\(?[A-Da-d]\)?[.)]/.test(blk) && options.length === 1) {
    reviewStatus = 'incomplete';
    statusReason = 'Only 1 MCQ option was detected (at least 2 options expected).';
  } else if (!numMatch && !isMcq && !hasCodingIo && !/\?/.test(blk) && !/\b(?:write\s+a|find|calculate|determine|check|implement|print|select|create|update|delete|explain)\b/i.test(blk)) {
    reviewStatus = 'ignored';
    statusReason = 'Detected explanatory paragraph / non-question content rather than an actionable question.';
  }

  return {
    tempId: 'imp_' + Date.now() + '_' + idx + '_' + Math.random().toString(36).slice(2, 5),
    questionNumber,
    course: cls.course,
    classificationConfidence: cls.confidence,
    level: levelHint > 0 ? levelHint : 1,
    needsLevelReview,
    setNum: 1,
    title,
    topic: topic || (SUBJECT_LABELS[cls.course] || 'General'),
    difficulty,
    questionType,
    description: desc,
    options,
    correctAnswer: correctAnswer || '',
    correctIndex,
    explanation: explanation || '',
    inputFormat,
    outputFormat,
    constraints: constraints || 'Standard bounds apply.',
    sampleInput,
    expectedOutput,
    hiddenTests: sampleInput && expectedOutput ? [{ input: sampleInput, output: expectedOutput }] : [],
    sourcePage: blockObj.startPage || 1,
    sourcePageEnd: blockObj.endPage || blockObj.startPage || 1,
    reviewStatus,
    statusReason,
    duplicateOf: null
  };
}

function smartExtractAndClassify({ pages, rawText, defaultCourse = 'auto', defaultLevel = 1, existingCustomQuestions = [] }) {
  const inputPages = Array.isArray(pages) && pages.length
    ? pages
    : [{ pageNumber: 1, text: sanitizePdfText(rawText || '') }];
  const { pages: cleanPages, strippedNotes } = stripRepeatedHeadersAndFooters(inputPages);
  const rawBlocks = splitMixedPdfIntoBlocks(cleanPages);
  const existingIndex = buildExistingQuestionIndex(existingCustomQuestions);
  const batchSeen = new Map();

  const allItems = rawBlocks.slice(0, 200).map((blkObj, idx) => {
    const item = parseSingleQuestionBlock(blkObj, idx, defaultCourse, defaultLevel);
    if (item.reviewStatus !== 'ignored') {
      const dup = findDuplicateMatch(item, existingIndex, batchSeen);
      if (dup) {
        if (item.course === 'unclassified' && dup.hit.course && dup.hit.course !== 'unclassified') {
          item.course = dup.hit.course;
        }
        item.reviewStatus = 'duplicate';
        item.duplicateOf = dup.hit;
        item.statusReason = `Matches existing ${String(dup.hit.course || '').toUpperCase()} question "${dup.hit.title}" (${dup.source}).`;
      } else {
        const k = normalizeQuestionFingerprint(item.title || item.description);
        if (k.length >= 12) batchSeen.set(k, { course: item.course, id: item.tempId, title: item.title });
      }
    }
    return item;
  });

  // Ensure subject summary covers all 10 categories cleanly
  const summaryBySubject = {};
  for (const k of Object.keys(SUBJECT_LABELS)) {
    summaryBySubject[k] = {
      course: k,
      label: SUBJECT_LABELS[k],
      total: 0,
      valid: 0,
      duplicate: 0,
      incomplete: 0,
      unclassified: 0,
      ignored: 0
    };
  }
  for (const it of allItems) {
    const bucket = summaryBySubject[it.course] || summaryBySubject.unclassified;
    bucket.total++;
    if (it.reviewStatus === 'valid') bucket.valid++;
    else if (it.reviewStatus === 'duplicate') bucket.duplicate++;
    else if (it.reviewStatus === 'incomplete') bucket.incomplete++;
    else if (it.reviewStatus === 'unclassified') bucket.unclassified++;
    else if (it.reviewStatus === 'ignored') bucket.ignored++;
  }

  return {
    pageCount: cleanPages.length,
    strippedNotes,
    combinedText: cleanPages.map(p => p.text).filter(Boolean).join('\n\n'),
    summaryBySubject,
    counts: {
      totalDetected: allItems.length,
      validCount: allItems.filter(x => x.reviewStatus === 'valid').length,
      duplicateCount: allItems.filter(x => x.reviewStatus === 'duplicate').length,
      incompleteCount: allItems.filter(x => x.reviewStatus === 'incomplete').length,
      unclassifiedCount: allItems.filter(x => x.reviewStatus === 'unclassified').length,
      ignoredCount: allItems.filter(x => x.reviewStatus === 'ignored').length
    },
    items: allItems
  };
}

module.exports = {
  SUBJECT_LABELS,
  extractPdfPagesLocal,
  stripRepeatedHeadersAndFooters,
  classifyQuestionSubject,
  smartExtractAndClassify,
  normalizeQuestionFingerprint
};

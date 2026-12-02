const vm = require('vm');
const javaParser = require('java-parser');

const FORBIDDEN_PATTERNS = [
  { re: /\bjava\s*\.\s*lang\s*\.\s*(?:Runtime|ProcessBuilder|Process|Thread|ClassLoader|reflect)\b/, msg: 'Restricted system/reflection API in sandbox.' },
  { re: /\bjava\s*\.\s*(?:io\s*\.\s*(?:File|FileInputStream|FileOutputStream|FileWriter|FileReader)|nio|net)\b/, msg: 'File system and network APIs are restricted in sandbox.' },
  { re: /\b(?:Runtime\s*\.\s*getRuntime|ProcessBuilder|System\s*\.\s*(?:exit|getenv|getProperty|setProperty|loadLibrary|load)|Class\s*\.\s*forName)\b/, msg: 'System/process calls are restricted in sandbox.' }
];

const INTEGRAL_TYPES = new Set(['int', 'long', 'short', 'byte', 'char']);
const FLOAT_TYPES = new Set(['double', 'float']);

const PRECEDENCE = {
  '*': 12, '/': 12, '%': 12,
  '+': 11, '-': 11,
  '<<': 10, '>>': 10, '>>>': 10,
  '<': 9, '<=': 9, '>': 9, '>=': 9, 'instanceof': 9,
  '==': 8, '!=': 8,
  '&': 7, '^': 6, '|': 5,
  '&&': 4, '||': 3
};

function childList(node, key) {
  return (node && node.children && node.children[key]) || [];
}

function firstChild(node, key) {
  return childList(node, key)[0] || null;
}

function nodeStart(n) {
  if (!n) return Infinity;
  if (n.startOffset !== undefined) return n.startOffset;
  let min = Infinity;
  for (const arr of Object.values(n.children || {})) {
    for (const c of arr) {
      const s = nodeStart(c);
      if (s < min) min = s;
    }
  }
  return min;
}

function collectTokensText(node) {
  if (!node) return '';
  if (node.image !== undefined) return node.image;
  const parts = [];
  for (const arr of Object.values(node.children || {})) {
    for (const c of arr) parts.push({ s: nodeStart(c), t: collectTokensText(c) });
  }
  parts.sort((a, b) => a.s - b.s);
  return parts.map(p => p.t).join('');
}

function decodeJavaStringLiteral(raw) {
  if (raw.startsWith('"""')) {
    return JSON.stringify(raw.slice(3, -3).replace(/^\r?\n/, ''));
  }
  const inner = raw.slice(1, -1);
  return '"' + inner.replace(/\\([^"\\nrtbf'0-7u])/g, '$1') + '"';
}

function decodeJavaCharLiteral(raw) {
  const inner = raw.slice(1, -1);
  let ch = inner;
  if (inner === '\\n') ch = '\n';
  else if (inner === '\\t') ch = '\t';
  else if (inner === '\\r') ch = '\r';
  else if (inner === '\\0') ch = '\0';
  else if (inner === '\\\\') ch = '\\';
  else if (inner === "\\'") ch = "'";
  else if (inner === '\\"') ch = '"';
  return ch.charCodeAt(0) || 0;
}

function parseIntLit(raw) {
  return String(raw.replace(/_/g, '').replace(/[lL]$/, ''));
}

function parseFloatLit(raw) {
  return raw.replace(/_/g, '').replace(/[fFdD]$/, '');
}

function extractTypeName(unannTypeNode) {
  if (!unannTypeNode) return 'var';
  const raw = collectTokensText(unannTypeNode);
  if (/\[\]/.test(raw) || raw.startsWith('ArrayList')) return 'array';
  if (raw.includes('String')) return 'String';
  if (raw === 'double' || raw === 'float') return 'double';
  if (raw === 'char') return 'char';
  if (raw === 'boolean') return 'boolean';
  if (raw === 'int' || raw === 'long' || raw === 'short' || raw === 'byte') return raw;
  if (raw.includes('Scanner')) return 'Scanner';
  if (raw.includes('BufferedReader')) return 'BufferedReader';
  if (raw.includes('StringBuilder')) return 'StringBuilder';
  return raw;
}

class JavaCompiler {
  constructor() {
    this.scopeStack = [new Map()];
    this.staticMethods = new Set();
    this.staticFields = new Set();
  }

  pushScope() { this.scopeStack.push(new Map()); }
  popScope() { this.scopeStack.pop(); }
  setVar(name, type) { this.scopeStack[this.scopeStack.length - 1].set(name, type); }
  getVar(name) {
    for (let i = this.scopeStack.length - 1; i >= 0; i--) {
      if (this.scopeStack[i].has(name)) return this.scopeStack[i].get(name);
    }
    return 'var';
  }

  compileCompilationUnit(cst) {
    const ocu = firstChild(cst, 'ordinaryCompilationUnit');
    if (!ocu) throw new Error('Expected a valid Java class definition.');
    const tds = childList(ocu, 'typeDeclaration');
    const classDecls = [];
    for (const td of tds) {
      const cd = firstChild(td, 'classDeclaration');
      const ncd = cd && firstChild(cd, 'normalClassDeclaration');
      if (ncd) classDecls.push(ncd);
    }
    if (!classDecls.length) throw new Error('No class found. Wrap your program inside public class Main { ... }.');

    let mainMethodNode = null;
    const helperStmts = [];

    for (const cls of classDecls) {
      const clsBody = firstChild(cls, 'classBody');
      for (const decl of childList(clsBody, 'classBodyDeclaration')) {
        const mem = firstChild(decl, 'classMemberDeclaration');
        if (!mem) continue;
        const fd = firstChild(mem, 'fieldDeclaration');
        if (fd) {
          const typeNode = firstChild(fd, 'unannType');
          const vType = extractTypeName(typeNode);
          const vList = firstChild(fd, 'variableDeclaratorList');
          for (const vd of childList(vList, 'variableDeclarator')) {
            const idTok = firstChild(firstChild(vd, 'variableDeclaratorId'), 'Identifier');
            const name = idTok.image;
            this.staticFields.add(name);
            this.setVar(name, vType);
            const init = firstChild(vd, 'variableInitializer');
            const val = init ? this.compileVarInit(init, vType).code : this.defaultValForType(vType);
            helperStmts.push(`let ${name} = ${val};`);
          }
          continue;
        }
        const md = firstChild(mem, 'methodDeclaration');
        if (md) {
          const mh = firstChild(md, 'methodHeader');
          const mdor = firstChild(mh, 'methodDeclarator');
          const mName = firstChild(mdor, 'Identifier').image;
          if (mName === 'main') {
            mainMethodNode = md;
          } else {
            this.staticMethods.add(mName);
          }
        }
      }
    }

    if (!mainMethodNode) {
      throw new Error('Missing entry point: public static void main(String[] args)');
    }

    for (const cls of classDecls) {
      const clsBody = firstChild(cls, 'classBody');
      for (const decl of childList(clsBody, 'classBodyDeclaration')) {
        const mem = firstChild(decl, 'classMemberDeclaration');
        const md = mem && firstChild(mem, 'methodDeclaration');
        if (!md || md === mainMethodNode) continue;
        helperStmts.push(this.compileMethod(md));
      }
    }

    const mainBody = this.compileMethodBody(firstChild(mainMethodNode, 'methodBody'));
    return helperStmts.join('\n') + '\nfunction __main() {\n' + mainBody + '\n}\n__main();';
  }

  defaultValForType(t) {
    if (INTEGRAL_TYPES.has(t) || FLOAT_TYPES.has(t)) return '0';
    if (t === 'boolean') return 'false';
    return 'null';
  }

  compileMethod(md) {
    const mh = firstChild(md, 'methodHeader');
    const mdor = firstChild(mh, 'methodDeclarator');
    const name = firstChild(mdor, 'Identifier').image;
    const fpl = firstChild(mdor, 'formalParameterList');
    const params = [];
    this.pushScope();
    if (fpl) {
      for (const fp of childList(fpl, 'formalParameter')) {
        const vrp = firstChild(fp, 'variableParaRegularParameter');
        if (vrp) {
          const pType = extractTypeName(firstChild(vrp, 'unannType'));
          const pName = firstChild(firstChild(vrp, 'variableDeclaratorId'), 'Identifier').image;
          this.setVar(pName, pType);
          params.push(pName);
        }
      }
    }
    const body = this.compileMethodBody(firstChild(md, 'methodBody'));
    this.popScope();
    return `function ${name}(${params.join(', ')}) { __tick();\n${body}\n}`;
  }

  compileMethodBody(mb) {
    const blk = firstChild(mb, 'block');
    if (!blk) return '';
    return this.compileBlock(blk);
  }

  compileBlock(blk) {
    const stmts = firstChild(blk, 'blockStatements');
    if (!stmts) return '';
    this.pushScope();
    const lines = [];
    for (const bs of childList(stmts, 'blockStatement')) {
      lines.push(this.compileBlockStatement(bs));
    }
    this.popScope();
    return lines.join('\n');
  }

  compileBlockStatement(bs) {
    const lvds = firstChild(bs, 'localVariableDeclarationStatement');
    if (lvds) return this.compileLocalVarDecl(firstChild(lvds, 'localVariableDeclaration')) + ';';
    const st = firstChild(bs, 'statement');
    if (st) return this.compileStatement(st);
    return '';
  }

  compileLocalVarDecl(lvd) {
    const typeNode = firstChild(firstChild(lvd, 'localVariableType'), 'unannType') || firstChild(lvd, 'localVariableType');
    const vType = extractTypeName(typeNode);
    const vList = firstChild(lvd, 'variableDeclaratorList');
    const parts = [];
    for (const vd of childList(vList, 'variableDeclarator')) {
      const idTok = firstChild(firstChild(vd, 'variableDeclaratorId'), 'Identifier');
      const dims = childList(firstChild(vd, 'variableDeclaratorId'), 'dims');
      const effType = dims.length ? 'array' : vType;
      const name = idTok.image;
      this.setVar(name, effType);
      const init = firstChild(vd, 'variableInitializer');
      if (init) {
        const res = this.compileVarInit(init, effType);
        parts.push(`${name} = ${res.code}`);
      } else {
        parts.push(`${name} = ${this.defaultValForType(effType)}`);
      }
    }
    return 'let ' + parts.join(', ');
  }

  compileVarInit(vi, expectedType) {
    const ai = firstChild(vi, 'arrayInitializer');
    if (ai) {
      const vil = firstChild(ai, 'variableInitializerList');
      const items = vil ? childList(vil, 'variableInitializer').map(x => this.compileVarInit(x, expectedType).code) : [];
      return { code: `[${items.join(', ')}]`, type: 'array' };
    }
    const expr = firstChild(vi, 'expression');
    const e = this.compileExpression(expr);
    if (INTEGRAL_TYPES.has(expectedType) && expectedType !== 'char' && FLOAT_TYPES.has(e.type)) {
      return { code: `Math.trunc(${e.code})`, type: expectedType };
    }
    if (expectedType === 'char' && (INTEGRAL_TYPES.has(e.type) || e.type === 'var')) {
      return { code: `__toChar(${e.code})`, type: 'char' };
    }
    if (INTEGRAL_TYPES.has(expectedType) && expectedType !== 'char' && e.type === 'char') {
      return { code: `__charCode(${e.code})`, type: expectedType };
    }
    return e;
  }

  compileStatement(st) {
    const swts = firstChild(st, 'statementWithoutTrailingSubstatement');
    if (swts) return this.compileStmtWithoutTrailing(swts);
    const ifSt = firstChild(st, 'ifStatement');
    if (ifSt) return this.compileIfStatement(ifSt);
    const wSt = firstChild(st, 'whileStatement');
    if (wSt) {
      const cond = this.compileExpression(firstChild(wSt, 'expression')).code;
      const body = this.compileStatement(firstChild(wSt, 'statement'));
      return `while (${cond}) { __tick();\n${body}\n}`;
    }
    const fSt = firstChild(st, 'forStatement');
    if (fSt) return this.compileForStatement(fSt);
    return '';
  }

  compileStmtWithoutTrailing(swts) {
    if (firstChild(swts, 'block')) return '{\n' + this.compileBlock(firstChild(swts, 'block')) + '\n}';
    if (firstChild(swts, 'emptyStatement')) return ';';
    if (firstChild(swts, 'expressionStatement')) {
      const se = firstChild(firstChild(swts, 'expressionStatement'), 'statementExpression');
      return this.compileExpression(firstChild(se, 'expression')).code + ';';
    }
    if (firstChild(swts, 'returnStatement')) {
      const ex = firstChild(firstChild(swts, 'returnStatement'), 'expression');
      return ex ? `return ${this.compileExpression(ex).code};` : 'return;';
    }
    if (firstChild(swts, 'breakStatement')) return 'break;';
    if (firstChild(swts, 'continueStatement')) return 'continue;';
    if (firstChild(swts, 'doStatement')) {
      const ds = firstChild(swts, 'doStatement');
      const body = this.compileStatement(firstChild(ds, 'statement'));
      const cond = this.compileExpression(firstChild(ds, 'expression')).code;
      return `do { __tick();\n${body}\n} while (${cond});`;
    }
    if (firstChild(swts, 'switchStatement')) return this.compileSwitchStatement(firstChild(swts, 'switchStatement'));
    return '';
  }

  compileIfStatement(ifSt) {
    const expr = this.compileExpression(firstChild(ifSt, 'expression')).code;
    const sts = childList(ifSt, 'statement');
    const thenCode = this.compileStatement(sts[0]);
    const elseCode = sts[1] ? ` else {\n${this.compileStatement(sts[1])}\n}` : '';
    return `if (${expr}) {\n${thenCode}\n}${elseCode}`;
  }

  compileSwitchStatement(sw) {
    const expr = this.compileExpression(firstChild(sw, 'expression')).code;
    const sb = firstChild(sw, 'switchBlock');
    const groups = childList(sb, 'switchBlockStatementGroup');
    const lines = [`switch (${expr}) {`];
    for (const g of groups) {
      for (const lbl of childList(g, 'switchLabel')) {
        if (firstChild(lbl, 'Default')) {
          lines.push('default:');
        } else {
          const cc = firstChild(lbl, 'caseConstant');
          const cExpr = this.compileConditional(firstChild(cc, 'conditionalExpression'));
          lines.push(`case ${cExpr.code}:`);
        }
      }
      const bss = firstChild(g, 'blockStatements');
      if (bss) {
        for (const bs of childList(bss, 'blockStatement')) lines.push(this.compileBlockStatement(bs));
      }
    }
    lines.push('}');
    return lines.join('\n');
  }

  compileForStatement(fSt) {
    const bf = firstChild(fSt, 'basicForStatement');
    if (bf) {
      this.pushScope();
      const fi = firstChild(bf, 'forInit');
      let initStr = '';
      if (fi) {
        const lvd = firstChild(fi, 'localVariableDeclaration');
        if (lvd) initStr = this.compileLocalVarDecl(lvd);
        else {
          const sel = firstChild(fi, 'statementExpressionList');
          if (sel) initStr = childList(sel, 'statementExpression').map(se => this.compileExpression(firstChild(se, 'expression')).code).join(', ');
        }
      }
      const ex = firstChild(bf, 'expression');
      const condStr = ex ? this.compileExpression(ex).code : 'true';
      const fu = firstChild(bf, 'forUpdate');
      let updStr = '';
      if (fu) {
        const sel = firstChild(fu, 'statementExpressionList');
        if (sel) updStr = childList(sel, 'statementExpression').map(se => this.compileExpression(firstChild(se, 'expression')).code).join(', ');
      }
      const body = this.compileStatement(firstChild(bf, 'statement'));
      this.popScope();
      return `for (${initStr}; ${condStr}; ${updStr}) { __tick();\n${body}\n}`;
    }
    const ef = firstChild(fSt, 'enhancedForStatement');
    if (ef) {
      this.pushScope();
      const lvd = firstChild(ef, 'localVariableDeclaration');
      const vType = extractTypeName(firstChild(firstChild(lvd, 'localVariableType'), 'unannType') || firstChild(lvd, 'localVariableType'));
      const vd = firstChild(firstChild(lvd, 'variableDeclaratorList'), 'variableDeclarator');
      const vName = firstChild(firstChild(vd, 'variableDeclaratorId'), 'Identifier').image;
      this.setVar(vName, vType);
      const col = this.compileExpression(firstChild(ef, 'expression')).code;
      const body = this.compileStatement(firstChild(ef, 'statement'));
      this.popScope();
      return `for (let ${vName} of (${col})) { __tick();\n${body}\n}`;
    }
    return '';
  }

  compileExpression(ex) {
    if (!ex) return { code: 'null', type: 'var' };
    if (firstChild(ex, 'lambdaExpression')) throw new Error('Lambda expressions are not required; use standard loops/methods.');
    const ce = firstChild(ex, 'conditionalExpression');
    return this.compileConditional(ce);
  }

  compileConditional(ce) {
    if (!ce) return { code: 'null', type: 'var' };
    const bin = firstChild(ce, 'binaryExpression');
    const cond = this.compileBinary(bin);
    if (firstChild(ce, 'QuestionMark')) {
      const tExp = this.compileExpression(firstChild(ce, 'expression'));
      const ce2 = firstChild(ce, 'conditionalExpression');
      const fExp = ce2 ? this.compileConditional(ce2) : this.compileExpression(childList(ce, 'expression')[1]);
      const rType = (tExp.type === 'double' || fExp.type === 'double') ? 'double' : tExp.type;
      return { code: `((${cond.code}) ? (${tExp.code}) : (${fExp.code}))`, type: rType };
    }
    return cond;
  }

  compileBinary(bin) {
    if (!bin) return { code: 'null', type: 'var' };
    const uList = childList(bin, 'unaryExpression');
    const bOps = childList(bin, 'BinaryOperator');
    const aOps = childList(bin, 'AssignmentOperator');
    const insOps = childList(bin, 'Instanceof');
    const exps = childList(bin, 'expression');

    if (aOps.length && !bOps.length) {
      const tokens = [];
      uList.forEach(n => tokens.push({ s: nodeStart(n), kind: 'u', n }));
      aOps.forEach(n => tokens.push({ s: nodeStart(n), kind: 'a', n }));
      exps.forEach(n => tokens.push({ s: nodeStart(n), kind: 'e', n }));
      tokens.sort((a, b) => a.s - b.s);
      const lhs = this.compileUnary(tokens[0].n);
      const op = tokens[1].n.image;
      const rhs = this.compileExpression(tokens[2].n);
      const lhsTarget = lhs.rawLhs || lhs.code;
      if (op === '/=' && INTEGRAL_TYPES.has(lhs.type) && INTEGRAL_TYPES.has(rhs.type)) {
        return { code: `(${lhsTarget} = __idiv(${lhs.code}, ${rhs.code}))`, type: lhs.type };
      }
      if (op === '=' && INTEGRAL_TYPES.has(lhs.type) && lhs.type !== 'char' && FLOAT_TYPES.has(rhs.type)) {
        return { code: `(${lhsTarget} = Math.trunc(${rhs.code}))`, type: lhs.type };
      }
      if (op === '=' && lhs.type === 'char' && INTEGRAL_TYPES.has(rhs.type) && rhs.type !== 'char') {
        return { code: `(${lhsTarget} = __toChar(${rhs.code}))`, type: 'char' };
      }
      if (op === '=' && INTEGRAL_TYPES.has(lhs.type) && lhs.type !== 'char' && rhs.type === 'char') {
        return { code: `(${lhsTarget} = __charCode(${rhs.code}))`, type: lhs.type };
      }
      return { code: `(${lhsTarget} ${op} ${rhs.code})`, type: lhs.type };
    }

    const items = [];
    uList.forEach(n => items.push({ s: nodeStart(n), kind: 'u', n }));
    bOps.forEach(n => items.push({ s: nodeStart(n), kind: 'op', op: n.image }));
    insOps.forEach(n => items.push({ s: nodeStart(n), kind: 'op', op: 'instanceof' }));
    if (aOps.length) {
      aOps.forEach(n => items.push({ s: nodeStart(n), kind: 'aop', op: n.image }));
      exps.forEach(n => items.push({ s: nodeStart(n), kind: 'e', n }));
    }
    items.sort((a, b) => a.s - b.s);

    const out = [];
    const opStack = [];
    const applyOp = (op) => {
      const b = out.pop();
      const a = out.pop();
      out.push(this.combineBinary(a, op, b));
    };

    for (const it of items) {
      if (it.kind === 'u') out.push(this.compileUnary(it.n));
      else if (it.kind === 'e') out.push(this.compileExpression(it.n));
      else if (it.kind === 'op' || it.kind === 'aop') {
        const p = PRECEDENCE[it.op] || 1;
        while (opStack.length && (PRECEDENCE[opStack[opStack.length - 1]] || 1) >= p) {
          applyOp(opStack.pop());
        }
        opStack.push(it.op);
      }
    }
    while (opStack.length) applyOp(opStack.pop());
    return out[0];
  }

  combineBinary(a, op, b) {
    if (op === '/' && !FLOAT_TYPES.has(a.type) && !FLOAT_TYPES.has(b.type)) {
      return { code: `__idiv(${a.code}, ${b.code})`, type: 'int' };
    }
    if (op === '+' && (a.type === 'String' || b.type === 'String')) {
      return { code: `(__toStr(${a.code}) + __toStr(${b.code}))`, type: 'String' };
    }
    if ((op === '+' || op === '-' || op === '*' || op === '%') && (a.type === 'char' || b.type === 'char')) {
      const lc = a.type === 'char' ? `__charCode(${a.code})` : a.code;
      const rc = b.type === 'char' ? `__charCode(${b.code})` : b.code;
      return { code: `(${lc} ${op} ${rc})`, type: 'int' };
    }
    if (['<', '<=', '>', '>='].includes(op) && (a.type === 'char' || b.type === 'char')) {
      const lc = a.type === 'char' ? `__charCode(${a.code})` : a.code;
      const rc = b.type === 'char' ? `__charCode(${b.code})` : b.code;
      return { code: `(${lc} ${op} ${rc})`, type: 'boolean' };
    }
    if (op === '==' || op === '!=') {
      return { code: `(${a.code} ${op}= ${b.code})`, type: 'boolean' };
    }
    if (['<', '<=', '>', '>=', '&&', '||'].includes(op)) {
      return { code: `(${a.code} ${op} ${b.code})`, type: 'boolean' };
    }
    const rType = (FLOAT_TYPES.has(a.type) || FLOAT_TYPES.has(b.type)) ? 'double' : 'int';
    return { code: `(${a.code} ${op} ${b.code})`, type: rType };
  }

  compileUnary(un) {
    if (!un) return { code: 'null', type: 'var' };
    const pre = childList(un, 'UnaryPrefixOperator').map(t => t.image);
    const suf = childList(un, 'UnarySuffixOperator').map(t => t.image);
    const prim = this.compilePrimary(firstChild(un, 'primary'));
    let code = (pre.length || suf.length) && prim.rawLhs ? prim.rawLhs : prim.code;
    let type = prim.type;
    for (let i = pre.length - 1; i >= 0; i--) {
      if (pre[i] === '!') { code = `!(${code})`; type = 'boolean'; }
      else if (pre[i] === '~') { code = `(~(${code}))`; type = 'int'; }
      else code = `${pre[i]}${code}`;
    }
    for (const s of suf) code = `${code}${s}`;
    return { code, type, rawLhs: (!pre.length && !suf.length) ? prim.rawLhs : undefined };
  }

  compilePrimary(prim) {
    const pre = firstChild(prim, 'primaryPrefix');
    let cur = this.compilePrimaryPrefix(pre);
    const suffixes = childList(prim, 'primarySuffix').sort((a, b) => nodeStart(a) - nodeStart(b));
    for (const sf of suffixes) {
      cur = this.applySuffix(cur, sf);
    }
    return cur;
  }

  compilePrimaryPrefix(pre) {
    if (firstChild(pre, 'This')) return { code: 'this', type: 'object' };
    if (firstChild(pre, 'parenthesisExpression')) {
      const inner = this.compileExpression(firstChild(firstChild(pre, 'parenthesisExpression'), 'expression'));
      return { code: `(${inner.code})`, type: inner.type };
    }
    const lit = firstChild(pre, 'literal');
    if (lit) return this.compileLiteral(lit);
    const cast = firstChild(pre, 'castExpression');
    if (cast) return this.compileCast(cast);
    const nw = firstChild(pre, 'newExpression');
    if (nw) return this.compileNew(nw);
    const fqn = firstChild(pre, 'fqnOrRefType');
    if (fqn) {
      const txt = collectTokensText(fqn);
      if (txt === 'System.out') return { code: '__out', type: 'PrintStream' };
      if (txt === 'System.in') return { code: '__stdin', type: 'InputStream' };
      if (txt === 'Math.PI') return { code: 'Math.PI', type: 'double' };
      if (txt === 'Integer.MAX_VALUE') return { code: '2147483647', type: 'int' };
      if (txt === 'Integer.MIN_VALUE') return { code: '(-2147483648)', type: 'int' };
      if (txt === 'Long.MAX_VALUE') return { code: 'Number.MAX_SAFE_INTEGER', type: 'long' };
      const parts = txt.split('.');
      if (parts.length === 1) return { code: txt, type: this.getVar(txt) };
      return { code: txt, type: 'var' };
    }
    return { code: 'null', type: 'var' };
  }

  compileLiteral(lit) {
    const intL = firstChild(lit, 'integerLiteral');
    if (intL) {
      const tok = Object.values(intL.children)[0][0];
      return { code: parseIntLit(tok.image), type: tok.image.endsWith('L') || tok.image.endsWith('l') ? 'long' : 'int' };
    }
    const fltL = firstChild(lit, 'floatingPointLiteral');
    if (fltL) {
      const tok = Object.values(fltL.children)[0][0];
      return { code: parseFloatLit(tok.image), type: 'double' };
    }
    const bL = firstChild(lit, 'booleanLiteral');
    if (bL) return { code: firstChild(bL, 'True') ? 'true' : 'false', type: 'boolean' };
    const chL = firstChild(lit, 'CharacterLiteral');
    if (chL) return { code: JSON.stringify(String.fromCharCode(decodeJavaCharLiteral(chL.image))), type: 'char' };
    const sL = firstChild(lit, 'StringLiteral') || firstChild(lit, 'TextBlock');
    if (sL) return { code: decodeJavaStringLiteral(sL.image), type: 'String' };
    if (firstChild(lit, 'Null')) return { code: 'null', type: 'null' };
    return { code: 'null', type: 'var' };
  }

  compileCast(cast) {
    const pCast = firstChild(cast, 'primitiveCastExpression');
    if (pCast) {
      const pType = collectTokensText(firstChild(pCast, 'primitiveType'));
      const val = this.compileUnary(firstChild(pCast, 'unaryExpression'));
      if (pType === 'double' || pType === 'float') return { code: `Number(${val.type === 'char' ? `__charCode(${val.code})` : val.code})`, type: pType };
      if (pType === 'char') return { code: `__toChar(${val.code})`, type: 'char' };
      if (INTEGRAL_TYPES.has(pType)) return { code: `Math.trunc(Number(${val.type === 'char' ? `__charCode(${val.code})` : val.code}))`, type: pType };
      return { code: val.code, type: pType };
    }
    const rCast = firstChild(cast, 'referenceTypeCastExpression');
    if (rCast) {
      return firstChild(rCast, 'unaryExpression') ? this.compileUnary(firstChild(rCast, 'unaryExpression')) : { code: 'null', type: 'var' };
    }
    return { code: 'null', type: 'var' };
  }

  compileNew(nw) {
    const ace = firstChild(nw, 'arrayCreationExpression');
    if (ace) {
      const pType = firstChild(ace, 'primitiveType') ? collectTokensText(firstChild(ace, 'primitiveType')) : 'Object';
      const noInit = firstChild(ace, 'arrayCreationExpressionWithoutInitializerSuffix');
      if (noInit) {
        const dims = childList(firstChild(noInit, 'dimExprs'), 'dimExpr').map(d => this.compileExpression(firstChild(d, 'expression')).code);
        const defVal = this.defaultValForType(pType);
        if (dims.length === 1) return { code: `new Array(Math.trunc(${dims[0]})).fill(${defVal})`, type: 'array' };
        if (dims.length === 2) return { code: `Array.from({length:Math.trunc(${dims[0]})},()=>new Array(Math.trunc(${dims[1]})).fill(${defVal}))`, type: 'array' };
      }
      const withInit = firstChild(ace, 'arrayCreationWithInitializerSuffix');
      if (withInit) {
        const ai = firstChild(withInit, 'arrayInitializer');
        const vil = firstChild(ai, 'variableInitializerList');
        const items = vil ? childList(vil, 'variableInitializer').map(x => this.compileVarInit(x, pType).code) : [];
        return { code: `[${items.join(', ')}]`, type: 'array' };
      }
    }
    const ucice = firstChild(nw, 'unqualifiedClassInstanceCreationExpression');
    if (ucice) {
      const clsName = collectTokensText(firstChild(ucice, 'classOrInterfaceTypeToInstantiate')).replace(/<.*>$/, '');
      const argList = firstChild(ucice, 'argumentList');
      const args = argList ? childList(argList, 'expression').map(e => this.compileExpression(e).code) : [];
      if (clsName === 'Scanner') return { code: `new __Scanner(${args[0] || '__stdin'})`, type: 'Scanner' };
      if (clsName === 'BufferedReader') return { code: `new __BufferedReader(__stdin)`, type: 'BufferedReader' };
      if (clsName === 'InputStreamReader') return { code: '__stdin', type: 'InputStreamReader' };
      if (clsName === 'ArrayList') return { code: `new __ArrayList(${args.join(', ')})`, type: 'ArrayList' };
      if (clsName === 'StringBuilder') return { code: `new __StringBuilder(${args.join(', ')})`, type: 'StringBuilder' };
      return { code: `new ${clsName}(${args.join(', ')})`, type: 'object' };
    }
    return { code: 'null', type: 'var' };
  }

  applySuffix(cur, sf) {
    const arrAcc = firstChild(sf, 'arrayAccessSuffix');
    if (arrAcc) {
      const idx = this.compileExpression(firstChild(arrAcc, 'expression'));
      const lhsBase = cur.rawLhs || cur.code;
      return { code: `__arrGet(${cur.code}, ${idx.code})`, type: 'var', rawLhs: `${lhsBase}[Math.trunc(${idx.code})]` };
    }
    const mem = firstChild(sf, 'Identifier');
    if (mem) {
      const prop = mem.image;
      return { code: `${cur.code}.${prop}`, type: prop === 'length' ? 'int' : 'var', owner: cur.code, methodProp: prop };
    }
    const call = firstChild(sf, 'methodInvocationSuffix');
    if (call) {
      const argList = firstChild(call, 'argumentList');
      const compiledArgs = argList ? childList(argList, 'expression').map(e => this.compileExpression(e)) : [];
      const argsStr = compiledArgs.map(a => a.code).join(', ');

      if (cur.code === 'Arrays.sort') return { code: `__arraysSort(${argsStr})`, type: 'void' };
      if (cur.code === 'Arrays.fill') return { code: `__arraysFill(${argsStr})`, type: 'void' };
      if (cur.code === 'Arrays.toString') return { code: `__arraysToString(${argsStr})`, type: 'String' };
      if (cur.code === 'Arrays.copyOf') return { code: `__arraysCopyOf(${argsStr})`, type: 'array' };
      if (cur.code === 'Collections.sort') return { code: `__collectionsSort(${argsStr})`, type: 'void' };
      if (cur.code === 'Collections.reverse') return { code: `(${argsStr}).reverse()`, type: 'void' };
      if (cur.code === 'Integer.parseInt') return { code: `Math.trunc(Number(String(${argsStr}).trim()))`, type: 'int' };
      if (cur.code === 'Long.parseLong') return { code: `Math.trunc(Number(String(${argsStr}).trim()))`, type: 'long' };
      if (cur.code === 'Double.parseDouble') return { code: `Number(String(${argsStr}).trim())`, type: 'double' };
      if (cur.code === 'String.valueOf') return { code: `__toStr(${argsStr})`, type: 'String' };
      if (cur.code === 'Character.isDigit') return { code: `/^\\d$/.test(__toCharStr(${argsStr}))`, type: 'boolean' };
      if (cur.code === 'Character.isLetter') return { code: `/^[A-Za-z]$/.test(__toCharStr(${argsStr}))`, type: 'boolean' };
      if (cur.code === 'Character.isUpperCase') return { code: `/^[A-Z]$/.test(__toCharStr(${argsStr}))`, type: 'boolean' };
      if (cur.code === 'Character.isLowerCase') return { code: `/^[a-z]$/.test(__toCharStr(${argsStr}))`, type: 'boolean' };
      if (cur.code === 'Character.toLowerCase') return { code: `__toCharStr(${argsStr}).toLowerCase()`, type: 'char' };
      if (cur.code === 'Character.toUpperCase') return { code: `__toCharStr(${argsStr}).toUpperCase()`, type: 'char' };
      if (cur.code === 'Math.max' || cur.code === 'Math.min' || cur.code === 'Math.abs') {
        const t = compiledArgs.some(a => FLOAT_TYPES.has(a.type)) ? 'double' : 'int';
        return { code: `${cur.code}(${argsStr})`, type: t };
      }
      if (cur.code.startsWith('Math.')) return { code: `${cur.code}(${argsStr})`, type: 'double' };

      if (cur.owner) {
        const m = cur.methodProp;
        if (m === 'equals') return { code: `(${cur.owner} === ${argsStr})`, type: 'boolean' };
        if (m === 'equalsIgnoreCase') return { code: `(String(${cur.owner}).toLowerCase() === String(${argsStr}).toLowerCase())`, type: 'boolean' };
        if (m === 'length') return { code: `${cur.owner}.length`, type: 'int' };
        if (m === 'charAt') return { code: `${cur.owner}.charAt(${argsStr})`, type: 'char' };
        if (m === 'toCharArray') return { code: `String(${cur.owner}).split("")`, type: 'array' };
        if (m === 'contains') return { code: `${cur.owner}.includes(${argsStr})`, type: 'boolean' };
        if (m === 'isEmpty') return { code: `(${cur.owner}.length === 0)`, type: 'boolean' };
        if (m === 'compareTo') return { code: `(${cur.owner} < ${argsStr} ? -1 : (${cur.owner} > ${argsStr} ? 1 : 0))`, type: 'int' };
      }
      const retType = (cur.methodProp === 'nextInt' || cur.methodProp === 'nextLong' || cur.methodProp === 'size' || cur.methodProp === 'indexOf')
        ? 'int'
        : (cur.methodProp === 'nextDouble' || cur.methodProp === 'nextFloat') ? 'double'
        : (cur.methodProp === 'next' || cur.methodProp === 'nextLine' || cur.methodProp === 'readLine' || cur.methodProp === 'toString' || cur.methodProp === 'substring' || cur.methodProp === 'trim') ? 'String'
        : (cur.methodProp && cur.methodProp.startsWith('has')) ? 'boolean' : 'var';
      return { code: `${cur.code}(${argsStr})`, type: retType };
    }
    return cur;
  }
}

function createJavaSandbox(inputStr, outState) {
  const MAX_OUT = 64 * 1024;
  const appendOut = (s) => {
    if (outState.text.length >= MAX_OUT) {
      outState.truncated = true;
      throw new Error('Output limit exceeded (64 KB).');
    }
    outState.text += s;
    if (outState.text.length > MAX_OUT) {
      outState.text = outState.text.slice(0, MAX_OUT);
      outState.truncated = true;
      throw new Error('Output limit exceeded (64 KB).');
    }
  };

  class __Scanner {
    constructor(raw) {
      this.raw = String(raw == null ? '' : raw);
      this.pos = 0;
    }
    _skipWs() {
      while (this.pos < this.raw.length && /\s/.test(this.raw[this.pos])) this.pos++;
    }
    hasNext() {
      let p = this.pos;
      while (p < this.raw.length && /\s/.test(this.raw[p])) p++;
      return p < this.raw.length;
    }
    hasNextInt() {
      let p = this.pos;
      while (p < this.raw.length && /\s/.test(this.raw[p])) p++;
      const sub = this.raw.slice(p).match(/^[^\s]+/);
      return !!(sub && /^[+-]?\d+$/.test(sub[0]));
    }
    hasNextLong() { return this.hasNextInt(); }
    hasNextDouble() {
      let p = this.pos;
      while (p < this.raw.length && /\s/.test(this.raw[p])) p++;
      const sub = this.raw.slice(p).match(/^[^\s]+/);
      return !!(sub && !Number.isNaN(Number(sub[0])));
    }
    hasNextLine() { return this.pos < this.raw.length; }
    next() {
      this._skipWs();
      if (this.pos >= this.raw.length) throw new Error('NoSuchElementException: No more input');
      const start = this.pos;
      while (this.pos < this.raw.length && !/\s/.test(this.raw[this.pos])) this.pos++;
      return this.raw.slice(start, this.pos);
    }
    nextInt() {
      const t = this.next();
      const v = parseInt(t, 10);
      if (Number.isNaN(v)) throw new Error('InputMismatchException: expected int, got ' + t);
      return v;
    }
    nextLong() { return this.nextInt(); }
    nextDouble() {
      const t = this.next();
      const v = Number(t);
      if (Number.isNaN(v)) throw new Error('InputMismatchException: expected double, got ' + t);
      return v;
    }
    nextFloat() { return this.nextDouble(); }
    nextLine() {
      if (this.pos >= this.raw.length) return '';
      const nl = this.raw.indexOf('\n', this.pos);
      if (nl === -1) {
        const res = this.raw.slice(this.pos).replace(/\r$/, '');
        this.pos = this.raw.length;
        return res;
      }
      const res = this.raw.slice(this.pos, nl).replace(/\r$/, '');
      this.pos = nl + 1;
      return res;
    }
    close() { }
  }

  class __BufferedReader {
    constructor(raw) {
      this.lines = String(raw == null ? '' : raw).split(/\r?\n/);
      this.idx = 0;
    }
    readLine() { return this.idx < this.lines.length ? this.lines[this.idx++] : null; }
    close() { }
  }

  class __ArrayList extends Array {
    add(a, b) {
      if (arguments.length === 2) { this.splice(Math.trunc(a), 0, b); return; }
      this.push(a); return true;
    }
    get(i) { return this[Math.trunc(i)]; }
    set(i, v) { const prev = this[Math.trunc(i)]; this[Math.trunc(i)] = v; return prev; }
    size() { return this.length; }
    remove(i) { return this.splice(Math.trunc(i), 1)[0]; }
    contains(x) { return this.includes(x); }
    indexOf(x) { return super.indexOf(x); }
    isEmpty() { return this.length === 0; }
    clear() { this.length = 0; }
  }

  class __StringBuilder {
    constructor(init = '') { this.s = String(init || ''); }
    append(x) { this.s += __toStr(x); return this; }
    reverse() { this.s = this.s.split('').reverse().join(''); return this; }
    length() { return this.s.length; }
    toString() { return this.s; }
  }

  const __toStr = (v) => v === null || v === undefined ? 'null' : String(v);
  const __toChar = (v) => typeof v === 'string' ? (v[0] || '\0') : String.fromCharCode(Math.trunc(v));
  const __charCode = (v) => typeof v === 'string' ? v.charCodeAt(0) : Math.trunc(v);
  const __toCharStr = (v) => typeof v === 'string' ? v : String.fromCharCode(Math.trunc(v));
  const __idiv = (a, b) => {
    const ai = Math.trunc(a), bi = Math.trunc(b);
    if (bi === 0) throw new Error('ArithmeticException: / by zero');
    return Math.trunc(ai / bi);
  };
  const __arrGet = (arr, idx) => {
    const i = Math.trunc(idx);
    if (!Array.isArray(arr)) throw new Error('NullPointerException or invalid array access');
    if (i < 0 || i >= arr.length) throw new Error(`ArrayIndexOutOfBoundsException: Index ${i} out of bounds for length ${arr.length}`);
    return arr[i];
  };
  const __arraysSort = (arr, from, to) => {
    if (!Array.isArray(arr)) return;
    if (from !== undefined && to !== undefined) {
      const sub = arr.slice(from, to).sort((x, y) => (typeof x === 'number' && typeof y === 'number') ? x - y : String(x).localeCompare(String(y)));
      arr.splice(from, to - from, ...sub);
      return;
    }
    arr.sort((x, y) => (typeof x === 'number' && typeof y === 'number') ? x - y : String(x).localeCompare(String(y)));
  };
  const __arraysFill = (arr, val) => { if (Array.isArray(arr)) arr.fill(val); };
  const __arraysToString = (arr) => Array.isArray(arr) ? '[' + arr.join(', ') + ']' : 'null';
  const __arraysCopyOf = (arr, len) => {
    const out = arr.slice(0, Math.trunc(len));
    while (out.length < len) out.push(0);
    return out;
  };
  const __collectionsSort = (arr) => __arraysSort(arr);

  function formatPrintf(fmt, args) {
    let i = 0;
    return String(fmt).replace(/%%|%[-+0 ]*(\d+)?(?:\.(\d+))?([dfscbxXon])/g, (m, w, p, spec) => {
      if (m === '%%') return '%';
      if (spec === 'n') return '\n';
      const val = args[i++];
      if (spec === 'd' || spec === 'x' || spec === 'X' || spec === 'o') {
        const base = spec === 'x' || spec === 'X' ? 16 : spec === 'o' ? 8 : 10;
        let str = Math.trunc(Number(val)).toString(base);
        if (spec === 'X') str = str.toUpperCase();
        return str;
      }
      if (spec === 'f') {
        const prec = p !== undefined ? Number(p) : 6;
        return Number(val).toFixed(prec);
      }
      if (spec === 'c') return __toChar(val);
      return __toStr(val);
    });
  }

  let ticks = 0;
  const t0 = Date.now();
  const __tick = () => {
    if ((++ticks & 1023) === 0) {
      if (ticks > 2500000 || Date.now() - t0 > 2400) {
        throw new Error('Time limit exceeded (possible infinite loop)');
      }
    }
  };

  const __out = {
    print: (x = '') => appendOut(__toStr(x)),
    println: (...args) => appendOut((args.length === 0 ? '' : __toStr(args[0])) + '\n'),
    printf: (fmt, ...args) => appendOut(formatPrintf(fmt, args))
  };
  const __stdin = String(inputStr == null ? '' : inputStr);
  const __JavaString = (x = '') => String(x);
  __JavaString.valueOf = __toStr;

  return {
    __stdin,
    __out,
    System: { out: __out, err: __out, in: __stdin },
    Arrays: { sort: __arraysSort, fill: __arraysFill, toString: __arraysToString, copyOf: __arraysCopyOf },
    Collections: { sort: __collectionsSort, reverse: (a) => { if (Array.isArray(a)) a.reverse(); }, max: (a) => Math.max(...a), min: (a) => Math.min(...a) },
    Integer: { MAX_VALUE: 2147483647, MIN_VALUE: -2147483648, parseInt: (s) => Math.trunc(Number(String(s).trim())), toString: (n) => String(Math.trunc(Number(n))) },
    Long: { MAX_VALUE: Number.MAX_SAFE_INTEGER, MIN_VALUE: Number.MIN_SAFE_INTEGER, parseLong: (s) => Math.trunc(Number(String(s).trim())), toString: (n) => String(Math.trunc(Number(n))) },
    Double: { parseDouble: (s) => Number(String(s).trim()), toString: (n) => String(Number(n)) },
    Character: {
      isDigit: (c) => /^\d$/.test(__toCharStr(c)),
      isLetter: (c) => /^[A-Za-z]$/.test(__toCharStr(c)),
      isUpperCase: (c) => /^[A-Z]$/.test(__toCharStr(c)),
      isLowerCase: (c) => /^[a-z]$/.test(__toCharStr(c)),
      isWhitespace: (c) => /^\s$/.test(__toCharStr(c)),
      toLowerCase: (c) => __toCharStr(c).toLowerCase(),
      toUpperCase: (c) => __toCharStr(c).toUpperCase()
    },
    String: __JavaString,
    __Scanner,
    __BufferedReader,
    __ArrayList,
    __StringBuilder,
    __toStr,
    __toChar,
    __charCode,
    __toCharStr,
    __idiv,
    __arrGet,
    __arraysSort,
    __arraysFill,
    __arraysToString,
    __arraysCopyOf,
    __collectionsSort,
    __tick,
    Math
  };
}

function compileJavaToJs(code) {
  for (const rule of FORBIDDEN_PATTERNS) {
    if (rule.re.test(code)) {
      return { ok: false, compile: true, line: 0, err: 'SecurityError: ' + rule.msg };
    }
  }
  let cst;
  try {
    cst = javaParser.parse(code);
  } catch (err) {
    const line = (err && err.token && err.token.startLine) || 0;
    const msg = String(err && err.message ? err.message : 'Java syntax error').split('\n')[0];
    return { ok: false, compile: true, line, err: msg };
  }
  try {
    const compiler = new JavaCompiler();
    const jsCode = compiler.compileCompilationUnit(cst);
    return { ok: true, jsCode };
  } catch (err) {
    return { ok: false, compile: true, line: 0, err: String(err && err.message ? err.message : err) };
  }
}

function runJavaProgram(code, inputStr) {
  const compiled = compileJavaToJs(code);
  if (!compiled.ok) return { ok: false, out: '', err: compiled.err, line: compiled.line || 0, compile: true };
  const outState = { text: '', truncated: false };
  try {
    const sandbox = createJavaSandbox(inputStr, outState);
    const context = vm.createContext(sandbox);
    vm.runInContext(compiled.jsCode, context, { timeout: 2500 });
    return { ok: true, out: outState.text, truncated: outState.truncated };
  } catch (err) {
    const msg = String(err && err.message ? err.message : err);
    return { ok: false, out: outState.text, err: msg, line: 0, compile: false };
  }
}

module.exports = { compileJavaToJs, runJavaProgram };

const vm = require('vm');
let cachedJavaParser = null;
let javaParserPromise = null;

async function ensureJavaParser() {
  if (cachedJavaParser) return cachedJavaParser;
  if (!javaParserPromise) {
    javaParserPromise = import('java-parser').then((mod) => {
      cachedJavaParser = (mod && mod.parse) ? mod : (mod && mod.default ? mod.default : mod);
      return cachedJavaParser;
    });
  }
  return javaParserPromise;
}

const FORBIDDEN_PATTERNS = [
  { re: /\bjava\s*\.\s*lang\s*\.\s*(?:Runtime|ProcessBuilder|Process|Thread|ClassLoader|reflect)\b/, msg: 'Restricted system/reflection API in sandbox.' },
  { re: /\bjava\s*\.\s*(?:io\s*\.\s*(?:File|FileInputStream|FileOutputStream|FileWriter|FileReader)|nio|net)\b/, msg: 'File system and network APIs are restricted in sandbox.' },
  { re: /\b(?:Runtime\s*\.\s*getRuntime|ProcessBuilder|System\s*\.\s*(?:exit|getenv|getProperty|setProperty|loadLibrary|load)|Class\s*\.\s*forName)\b/, msg: 'System/process calls are restricted in sandbox.' }
];

const BLOCKED_JS_META_PROPS = new Set([
  'constructor', '__proto__', 'prototype',
  '__defineGetter__', '__defineSetter__', '__lookupGetter__', '__lookupSetter__'
]);
const BLOCKED_JS_GLOBALS = new Set([
  'process', 'require', 'module', 'exports', 'global', 'globalThis', 'eval', 'Function', '__dirname', '__filename'
]);

function assertSafeJavaIdentifier(name, isMember = false) {
  const s = String(name || '');
  if (BLOCKED_JS_META_PROPS.has(s) || (!isMember && BLOCKED_JS_GLOBALS.has(s))) {
    throw new Error('SecurityError: Restricted reflection or host identifier in sandbox: ' + s);
  }
}

const INTEGRAL_TYPES = new Set(['int', 'long', 'short', 'byte', 'char']);
const FLOAT_TYPES = new Set(['double', 'float']);

const BUILTIN_EX_NAMES = new Set([
  'Throwable', 'Exception', 'RuntimeException',
  'ArithmeticException', 'ArrayIndexOutOfBoundsException', 'IndexOutOfBoundsException',
  'StringIndexOutOfBoundsException', 'NullPointerException', 'NumberFormatException',
  'IllegalArgumentException', 'InputMismatchException', 'NoSuchElementException',
  'ClassCastException'
]);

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
  if (raw === 'String' || raw === 'java.lang.String') return 'String';
  if (raw === 'StringBuilder') return 'StringBuilder';
  if (raw === 'StringBuffer') return 'StringBuffer';
  if (raw === 'double' || raw === 'float') return 'double';
  if (raw === 'char') return 'char';
  if (raw === 'boolean') return 'boolean';
  if (raw === 'int' || raw === 'long' || raw === 'short' || raw === 'byte') return raw;
  if (raw.includes('Scanner')) return 'Scanner';
  if (raw.includes('BufferedReader')) return 'BufferedReader';
  return raw.replace(/<.*>$/, '');
}

function argTagForType(t) {
  if (t === 'String') return 'str';
  if (t === 'boolean') return 'bool';
  if (FLOAT_TYPES.has(t)) return 'num';
  if (INTEGRAL_TYPES.has(t)) return 'int';
  return 'any';
}

class JavaCompiler {
  constructor() {
    this.scopeStack = [];
    this.classInfos = new Map();
    this.interfaceNames = new Set();
    this.currentClass = null;
    this.inStatic = true;
    this.mainClassName = null;
    this.globalStaticClassByMember = new Map();
  }

  pushScope() { this.scopeStack.push(new Map()); }
  popScope() { this.scopeStack.pop(); }
  setVar(name, type) {
    if (!this.scopeStack.length) this.pushScope();
    this.scopeStack[this.scopeStack.length - 1].set(name, type);
  }
  hasLocal(name) {
    for (let i = this.scopeStack.length - 1; i >= 0; i--) {
      if (this.scopeStack[i].has(name)) return true;
    }
    return false;
  }
  getVar(name) {
    for (let i = this.scopeStack.length - 1; i >= 0; i--) {
      if (this.scopeStack[i].has(name)) return this.scopeStack[i].get(name);
    }
    if (this.currentClass) {
      const cf = this.lookupClassField(this.currentClass, name);
      if (cf) return cf.type;
    }
    return 'var';
  }

  lookupClassField(clsName, fieldName) {
    let cur = clsName;
    const seen = new Set();
    while (cur && !seen.has(cur)) {
      seen.add(cur);
      const info = this.classInfos.get(cur);
      if (!info) break;
      const f = info.fields.find(x => x.name === fieldName);
      if (f) return { ...f, owner: cur };
      cur = info.parent;
    }
    return null;
  }

  lookupClassMethod(clsName, methodName) {
    let cur = clsName;
    const seen = new Set();
    while (cur && !seen.has(cur)) {
      seen.add(cur);
      const info = this.classInfos.get(cur);
      if (!info) break;
      const m = info.methods.find(x => x.name === methodName);
      if (m) return { ...m, owner: cur };
      cur = info.parent;
    }
    return null;
  }

  extractFormalParams(fpl) {
    const params = [];
    if (!fpl) return params;
    for (const fp of childList(fpl, 'formalParameter')) {
      const vrp = firstChild(fp, 'variableParaRegularParameter');
      if (vrp) {
        const pType = extractTypeName(firstChild(vrp, 'unannType'));
        const vdi = firstChild(vrp, 'variableDeclaratorId');
        const dims = childList(vdi, 'dims');
        const pName = firstChild(vdi, 'Identifier').image;
        params.push({ name: pName, type: dims.length ? 'array' : pType });
        continue;
      }
      const vap = firstChild(fp, 'variableArityParameter');
      if (vap) {
        const pName = firstChild(vap, 'Identifier').image;
        params.push({ name: pName, type: 'array', varargs: true });
      }
    }
    return params;
  }

  hasModifier(modList, modKey) {
    return (modList || []).some(m => firstChild(m, modKey));
  }

  compileCompilationUnit(cst) {
    const ocu = firstChild(cst, 'ordinaryCompilationUnit');
    if (!ocu) throw new Error('Expected a valid Java class definition.');
    const tds = childList(ocu, 'typeDeclaration');
    const classDecls = [];
    const ifaceDecls = [];

    for (const td of tds) {
      const cd = firstChild(td, 'classDeclaration');
      if (cd) {
        const ncd = firstChild(cd, 'normalClassDeclaration');
        if (ncd) classDecls.push({ mods: childList(cd, 'classModifier'), node: ncd });
      }
      const id = firstChild(td, 'interfaceDeclaration');
      if (id) {
        const nid = firstChild(id, 'normalInterfaceDeclaration');
        if (nid) ifaceDecls.push({ node: nid });
      }
    }

    if (!classDecls.length) throw new Error('No class found. Wrap your program inside public class Main { ... }.');

    // Register interfaces
    const ifaceCode = [];
    for (const { node: nid } of ifaceDecls) {
      const iName = firstChild(firstChild(nid, 'typeIdentifier'), 'Identifier').image;
      this.interfaceNames.add(iName);
      ifaceCode.push(`class ${iName} {}`);
    }

    // First pass: collect class metadata (inheritance, fields, constructors, methods)
    const orderedClasses = [];
    let mainOwnerClass = null;

    for (const { mods, node: cls } of classDecls) {
      const name = firstChild(firstChild(cls, 'typeIdentifier'), 'Identifier').image;
      const extNode = firstChild(cls, 'classExtends');
      const parent = extNode ? collectTokensText(firstChild(extNode, 'classType')).replace(/<.*>$/, '') : null;
      const impNode = firstChild(cls, 'classImplements');
      const interfaces = impNode
        ? childList(firstChild(impNode, 'interfaceTypeList'), 'interfaceType').map(it => collectTokensText(it).replace(/<.*>$/, ''))
        : [];
      const isAbstract = this.hasModifier(mods, 'Abstract');
      const isPublic = this.hasModifier(mods, 'Public');

      const info = {
        name,
        parent,
        interfaces,
        isAbstract,
        isPublic,
        fields: [],
        constructors: [],
        methods: [],
        node: cls
      };

      const clsBody = firstChild(cls, 'classBody');
      for (const decl of childList(clsBody, 'classBodyDeclaration')) {
        const ctor = firstChild(decl, 'constructorDeclaration');
        if (ctor) {
          const cdor = firstChild(ctor, 'constructorDeclarator');
          const params = this.extractFormalParams(firstChild(cdor, 'formalParameterList'));
          info.constructors.push({ params, node: ctor });
          continue;
        }
        const mem = firstChild(decl, 'classMemberDeclaration');
        if (!mem) continue;
        const fd = firstChild(mem, 'fieldDeclaration');
        if (fd) {
          const fMods = childList(fd, 'fieldModifier');
          const isStatic = this.hasModifier(fMods, 'Static');
          const vType = extractTypeName(firstChild(fd, 'unannType'));
          const vList = firstChild(fd, 'variableDeclaratorList');
          for (const vd of childList(vList, 'variableDeclarator')) {
            const vdi = firstChild(vd, 'variableDeclaratorId');
            const fName = firstChild(vdi, 'Identifier').image;
            const dims = childList(vdi, 'dims');
            const effType = dims.length ? 'array' : vType;
            const init = firstChild(vd, 'variableInitializer');
            info.fields.push({ name: fName, type: effType, isStatic, init });
            if (isStatic) this.globalStaticClassByMember.set(fName, name);
          }
          continue;
        }
        const md = firstChild(mem, 'methodDeclaration');
        if (md) {
          const mMods = childList(md, 'methodModifier');
          const isStatic = this.hasModifier(mMods, 'Static');
          const isAbstractM = this.hasModifier(mMods, 'Abstract');
          const mh = firstChild(md, 'methodHeader');
          const resNode = firstChild(mh, 'result');
          const retType = firstChild(resNode, 'Void') ? 'void' : extractTypeName(firstChild(resNode, 'unannType'));
          const mdor = firstChild(mh, 'methodDeclarator');
          const mName = firstChild(mdor, 'Identifier').image;
          const params = this.extractFormalParams(firstChild(mdor, 'formalParameterList'));
          const bodyNode = firstChild(md, 'methodBody');
          const hasBlock = !!(bodyNode && firstChild(bodyNode, 'block'));
          info.methods.push({ name: mName, retType, params, isStatic, isAbstract: isAbstractM || !hasBlock, node: md });
          if (mName === 'main' && isStatic) mainOwnerClass = name;
          if (isStatic && mName !== 'main') this.globalStaticClassByMember.set(mName, name);
        }
      }

      this.classInfos.set(name, info);
      orderedClasses.push(info);
    }

    if (!mainOwnerClass) {
      throw new Error('Missing entry point: public static void main(String[] args)');
    }
    this.mainClassName = mainOwnerClass;

    // Topological sort so parent classes are emitted before subclasses
    const emitted = new Set();
    const sortedClasses = [];
    const visit = (info) => {
      if (emitted.has(info.name)) return;
      if (info.parent && this.classInfos.has(info.parent)) visit(this.classInfos.get(info.parent));
      emitted.add(info.name);
      sortedClasses.push(info);
    };
    orderedClasses.forEach(visit);

    // Second pass: compile every class cleanly into ES6 class
    const outChunks = [...ifaceCode];
    for (const info of sortedClasses) {
      outChunks.push(this.compileClass(info));
    }

    outChunks.push(`if (typeof ${mainOwnerClass}.main === 'function') { ${mainOwnerClass}.main([]); }`);
    return outChunks.join('\n\n');
  }

  compileClass(info) {
    this.currentClass = info.name;
    const extClause = info.parent ? ` extends ${info.parent}` : '';
    const lines = [`class ${info.name}${extClause} {`];

    // Instance fields initialization helper
    const instFields = info.fields.filter(f => !f.isStatic);
    const staticFields = info.fields.filter(f => f.isStatic);

    this.inStatic = false;
    lines.push('  __initOwnFields() {');
    for (const f of instFields) {
      const val = f.init ? this.compileVarInit(f.init, f.type).code : this.defaultValForType(f.type);
      lines.push(`    this.${f.name} = ${val};`);
    }
    lines.push('  }');

    // Constructors (single or overloaded)
    if (info.constructors.length === 0) {
      if (info.parent) {
        lines.push('  constructor(...__args) { super(...__args); this.__initOwnFields(); }');
      } else {
        lines.push('  constructor() { this.__initOwnFields(); }');
      }
    } else if (info.constructors.length === 1) {
      lines.push(this.compileSingleConstructor(info, info.constructors[0]));
    } else {
      info.constructors.forEach((c, idx) => {
        lines.push(this.compileNamedConstructorHelper(info, c, idx));
      });
      const sigs = info.constructors.map((c, idx) => ({
        idx,
        arity: c.params.length,
        tags: c.params.map(p => argTagForType(p.type))
      }));
      lines.push(`  constructor(...__args) {`);
      if (info.parent) {
        // Note: explicit super(...) inside helper isn't valid in JS ES6; emit super based on matched constructor or default super()
        lines.push(`    const __pick = __pickOverload(${JSON.stringify(sigs)}, __args);`);
        // Handle super invocation cleanly by inspecting each ctor's explicit super(...)
        info.constructors.forEach((c, idx) => {
          const prefix = idx === 0 ? 'if' : 'else if';
          const supArgs = this.extractExplicitSuperArgs(c.node);
          lines.push(`    ${prefix} (__pick === ${idx}) { super(${supArgs}); this.__initOwnFields(); this.__ctorBody_${idx}(...__args); }`);
        });
        lines.push(`    else { super(); this.__initOwnFields(); }`);
      } else {
        lines.push(`    this.__initOwnFields();`);
        lines.push(`    const __pick = __pickOverload(${JSON.stringify(sigs)}, __args);`);
        info.constructors.forEach((c, idx) => {
          const prefix = idx === 0 ? 'if' : 'else if';
          lines.push(`    ${prefix} (__pick === ${idx}) { this.__ctorBody_${idx}(...__args); }`);
        });
      }
      lines.push('  }');
    }

    // Group methods by (isStatic + name) so overloads get clean dispatchers
    const grouped = new Map();
    for (const m of info.methods) {
      if (m.isAbstract) continue;
      const gk = (m.isStatic ? 'S:' : 'I:') + m.name;
      if (!grouped.has(gk)) grouped.set(gk, []);
      grouped.get(gk).push(m);
    }

    for (const list of grouped.values()) {
      const m0 = list[0];
      this.inStatic = m0.isStatic;
      if (list.length === 1) {
        lines.push(this.compileSingleMethod(m0, m0.name));
      } else {
        const sigs = list.map((m, idx) => ({
          idx,
          arity: m.params.length,
          tags: m.params.map(p => argTagForType(p.type))
        }));
        const stPrefix = m0.isStatic ? 'static ' : '';
        list.forEach((m, idx) => {
          lines.push(this.compileSingleMethod(m, `__ov_${m.name}_${idx}`));
        });
        lines.push(`  ${stPrefix}${m0.name}(...__args) {`);
        lines.push(`    const __pick = __pickOverload(${JSON.stringify(sigs)}, __args);`);
        list.forEach((m, idx) => {
          const pfx = idx === 0 ? 'if' : 'else if';
          const target = m0.isStatic ? `${info.name}.__ov_${m.name}_${idx}` : `this.__ov_${m.name}_${idx}`;
          lines.push(`    ${pfx} (__pick === ${idx}) return ${target}(...__args);`);
        });
        lines.push('  }');
      }
    }

    lines.push('}');

    // Interface marker array for instanceof checks
    if (info.interfaces.length) {
      lines.push(`${info.name}.__implements = [${info.interfaces.join(', ')}];`);
    }

    // Static fields on the class constructor object
    this.inStatic = true;
    for (const f of staticFields) {
      const val = f.init ? this.compileVarInit(f.init, f.type).code : this.defaultValForType(f.type);
      lines.push(`${info.name}.${f.name} = ${val};`);
    }

    this.currentClass = null;
    return lines.join('\n');
  }

  extractExplicitSuperArgs(ctorNode) {
    const body = firstChild(ctorNode, 'constructorBody');
    const eci = body && firstChild(body, 'explicitConstructorInvocation');
    if (!eci) return '';
    const uq = firstChild(eci, 'unqualifiedExplicitConstructorInvocation');
    if (!uq || !firstChild(uq, 'Super')) return '';
    const argList = firstChild(uq, 'argumentList');
    if (!argList) return '';
    return childList(argList, 'expression').map(e => this.compileExpression(e).code).join(', ');
  }

  compileConstructorRest(ctorNode, params, withSuperCall, parentName) {
    const body = firstChild(ctorNode, 'constructorBody');
    const eci = body && firstChild(body, 'explicitConstructorInvocation');
    const stmtsNode = body && firstChild(body, 'blockStatements');
    this.pushScope();
    params.forEach(p => this.setVar(p.name, p.type));

    const preLines = [];
    if (withSuperCall) {
      const uq = eci && firstChild(eci, 'unqualifiedExplicitConstructorInvocation');
      if (uq && firstChild(uq, 'Super')) {
        const argList = firstChild(uq, 'argumentList');
        const supArgs = argList ? childList(argList, 'expression').map(e => this.compileExpression(e).code).join(', ') : '';
        preLines.push(`super(${supArgs});`);
      } else if (parentName) {
        preLines.push('super();');
      }
      preLines.push('this.__initOwnFields();');
    }

    if (eci) {
      const uq = firstChild(eci, 'unqualifiedExplicitConstructorInvocation');
      if (uq && firstChild(uq, 'This')) {
        const argList = firstChild(uq, 'argumentList');
        const args = argList ? childList(argList, 'expression').map(e => this.compileExpression(e).code).join(', ') : '';
        const info = this.classInfos.get(this.currentClass);
        const sigs = info.constructors.map((c, idx) => ({ idx, arity: c.params.length, tags: c.params.map(p => argTagForType(p.type)) }));
        preLines.push(`{ const __targs = [${args}]; const __tp = __pickOverload(${JSON.stringify(sigs)}, __targs); if (__tp >= 0 && this['__ctorBody_' + __tp]) this['__ctorBody_' + __tp](...__targs); }`);
      }
    }

    const bodyLines = [];
    if (stmtsNode) {
      for (const bs of childList(stmtsNode, 'blockStatement')) {
        bodyLines.push(this.compileBlockStatement(bs));
      }
    }
    this.popScope();
    return [...preLines, ...bodyLines].join('\n');
  }

  compileSingleConstructor(info, c) {
    const pNames = c.params.map(p => p.name).join(', ');
    const rest = this.compileConstructorRest(c.node, c.params, true, info.parent);
    return `  constructor(${pNames}) {\n${rest}\n  }`;
  }

  compileNamedConstructorHelper(info, c, idx) {
    const pNames = c.params.map(p => p.name).join(', ');
    const rest = this.compileConstructorRest(c.node, c.params, false, info.parent);
    return `  __ctorBody_${idx}(${pNames}) {\n${rest}\n  }`;
  }

  compileSingleMethod(m, emitName) {
    const md = m.node;
    const pNames = m.params.map(p => p.name).join(', ');
    this.pushScope();
    m.params.forEach(p => this.setVar(p.name, p.type));
    const body = this.compileMethodBody(firstChild(md, 'methodBody'));
    this.popScope();
    const stPrefix = m.isStatic ? 'static ' : '';
    return `  ${stPrefix}${emitName}(${pNames}) { __tick();\n${body}\n  }`;
  }

  defaultValForType(t) {
    if (INTEGRAL_TYPES.has(t) || FLOAT_TYPES.has(t)) return '0';
    if (t === 'boolean') return 'false';
    return 'null';
  }

  compileMethodBody(mb) {
    if (!mb) return '';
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
    if (firstChild(swts, 'throwStatement')) {
      const ex = firstChild(firstChild(swts, 'throwStatement'), 'expression');
      return `throw ${this.compileExpression(ex).code};`;
    }
    if (firstChild(swts, 'tryStatement')) {
      return this.compileTryStatement(firstChild(swts, 'tryStatement'));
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

  compileTryStatement(ts) {
    const tryBlk = firstChild(ts, 'block');
    const tryBody = tryBlk ? this.compileBlock(tryBlk) : '';
    let out = `try {\n${tryBody}\n}`;

    const catches = firstChild(ts, 'catches');
    if (catches) {
      const clauses = childList(catches, 'catchClause');
      out += ` catch (__rawErr) {\n  if (__rawErr && __rawErr.__isTimeout) throw __rawErr;\n  const __exObj = __wrapEx(__rawErr);\n`;
      clauses.forEach((cc, idx) => {
        const fp = firstChild(cc, 'catchFormalParameter');
        const ct = firstChild(fp, 'catchType');
        const typeList = [];
        if (ct) {
          const uc = firstChild(ct, 'unannClassType');
          if (uc) typeList.push(collectTokensText(uc).replace(/<.*>$/, ''));
          for (const extraC of childList(ct, 'classType')) {
            typeList.push(collectTokensText(extraC).replace(/<.*>$/, ''));
          }
        }
        const varId = firstChild(fp, 'variableDeclaratorId');
        const varName = firstChild(varId, 'Identifier').image;
        const cBlk = firstChild(cc, 'block');
        this.pushScope();
        this.setVar(varName, 'Exception');
        const cBody = cBlk ? this.compileBlock(cBlk) : '';
        this.popScope();
        const prefix = idx === 0 ? '  if' : '  else if';
        const checks = typeList.map(tn => `__isInstance(__exObj, typeof ${tn} !== 'undefined' ? ${tn} : '${tn}')`).join(' || ') || 'true';
        out += `${prefix} (${checks}) {\n    let ${varName} = __exObj;\n${cBody}\n  }\n`;
      });
      out += `  else { throw __rawErr; }\n}`;
    }

    const fin = firstChild(ts, 'finally');
    if (fin) {
      const finBlk = firstChild(fin, 'block');
      const finBody = finBlk ? this.compileBlock(finBlk) : '';
      out += ` finally {\n${finBody}\n}`;
    }
    return out;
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
    const refTypes = childList(bin, 'referenceType');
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
    refTypes.forEach(n => items.push({ s: nodeStart(n), kind: 'rtype', name: collectTokensText(n).replace(/<.*>$/, '') }));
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
      else if (it.kind === 'rtype') out.push({ code: it.name, type: 'classRef' });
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
    if (op === 'instanceof') {
      return { code: `__isInstance(${a.code}, ${b.code})`, type: 'boolean' };
    }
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
    if (firstChild(pre, 'This')) return { code: 'this', type: this.currentClass || 'object' };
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
      if (txt === 'System.out' || txt === 'System.err') return { code: '__out', type: 'PrintStream' };
      if (txt === 'System.in') return { code: '__stdin', type: 'InputStream' };
      if (txt === 'Math.PI') return { code: 'Math.PI', type: 'double' };
      if (txt === 'Integer.MAX_VALUE') return { code: '2147483647', type: 'int' };
      if (txt === 'Integer.MIN_VALUE') return { code: '(-2147483648)', type: 'int' };
      if (txt === 'Long.MAX_VALUE') return { code: 'Number.MAX_SAFE_INTEGER', type: 'long' };

      const parts = txt.split('.');
      for (let pi = 0; pi < parts.length; pi++) {
        assertSafeJavaIdentifier(parts[pi], pi > 0);
      }
      if (parts.length === 1) {
        const nm = parts[0];
        if (this.hasLocal(nm)) return { code: nm, type: this.getVar(nm) };
        if (this.currentClass) {
          const cf = this.lookupClassField(this.currentClass, nm);
          if (cf) {
            if (cf.isStatic) return { code: `${cf.owner}.${nm}`, type: cf.type };
            if (!this.inStatic) return { code: `this.${nm}`, type: cf.type, rawLhs: `this.${nm}` };
          }
          const cm = this.lookupClassMethod(this.currentClass, nm);
          if (cm) {
            if (cm.isStatic) return { code: `${cm.owner}.${nm}`, type: cm.retType, owner: cm.owner, methodProp: nm };
            if (!this.inStatic) return { code: `this.${nm}`, type: cm.retType, owner: 'this', methodProp: nm };
          }
        }
        if (this.globalStaticClassByMember.has(nm)) {
          const oc = this.globalStaticClassByMember.get(nm);
          return { code: `${oc}.${nm}`, type: 'var', owner: oc, methodProp: nm };
        }
        return { code: nm, type: this.getVar(nm) };
      }

      if (parts[0] === 'super' && parts.length === 2) {
        const mem = parts[1];
        if (this.currentClass) {
          const curInfo = this.classInfos.get(this.currentClass);
          const cf = curInfo && curInfo.parent ? this.lookupClassField(curInfo.parent, mem) : null;
          if (cf) {
            return { code: `this.${mem}`, type: cf.type, rawLhs: `this.${mem}` };
          }
        }
        return { code: `super.${mem}`, type: 'var', owner: 'super', methodProp: mem };
      }

      const root = parts[0];
      const prop = parts[parts.length - 1];
      let resolvedRoot = root;
      let ownerType = this.getVar(root);
      if (!this.hasLocal(root) && this.currentClass && !this.inStatic && !this.classInfos.has(root)) {
        const cf = this.lookupClassField(this.currentClass, root);
        if (cf && !cf.isStatic) {
          resolvedRoot = `this.${root}`;
          ownerType = cf.type;
        }
      }
      const tail = parts.slice(1).join('.');
      const ownerExpr = parts.length === 2 ? resolvedRoot : (resolvedRoot + '.' + parts.slice(1, -1).join('.'));
      return { code: `${resolvedRoot}.${tail}`, type: prop === 'length' ? 'int' : 'var', owner: ownerExpr, ownerType, methodProp: prop };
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
      if (clsName === 'StringBuffer') return { code: `new __StringBuffer(${args.join(', ')})`, type: 'StringBuffer' };
      return { code: `new ${clsName}(${args.join(', ')})`, type: clsName };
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
      assertSafeJavaIdentifier(prop, true);
      return { code: `${cur.code}.${prop}`, type: prop === 'length' ? 'int' : 'var', owner: cur.code, methodProp: prop, rawLhs: `${cur.code}.${prop}` };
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
      if (cur.code === 'Integer.parseInt') return { code: `__parseInt(${argsStr})`, type: 'int' };
      if (cur.code === 'Long.parseLong') return { code: `__parseInt(${argsStr})`, type: 'long' };
      if (cur.code === 'Double.parseDouble') return { code: `__parseDouble(${argsStr})`, type: 'double' };
      if (cur.code === 'String.valueOf') return { code: `__toStr(${argsStr})`, type: 'String' };
      if (cur.code === 'String.join') return { code: `(${compiledArgs.slice(1).map(a => a.code)}).join(${compiledArgs[0].code})`, type: 'String' };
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
        const isBuilder = cur.ownerType === 'StringBuilder' || cur.ownerType === 'StringBuffer';
        const ownerSafe = cur.owner === 'super' || cur.owner === 'this' ? cur.owner : `__chkNull(${cur.owner})`;
        if (cur.owner !== 'super' && m === 'equals') return { code: `(${ownerSafe} === ${argsStr})`, type: 'boolean' };
        if (m === 'equalsIgnoreCase') return { code: `(String(${ownerSafe}).toLowerCase() === String(${argsStr}).toLowerCase())`, type: 'boolean' };
        if (m === 'length') return { code: `(${ownerSafe}.__isBuf ? ${ownerSafe}.length() : String(${ownerSafe}).length)`, type: 'int' };
        if (m === 'charAt') return { code: `__strCharAt(${ownerSafe}, ${argsStr})`, type: 'char' };
        if (m === 'substring') return { code: `__strSubstring(${ownerSafe}, ${argsStr})`, type: 'String' };
        if (m === 'toUpperCase') return { code: `String(${ownerSafe}).toUpperCase()`, type: 'String' };
        if (m === 'toLowerCase') return { code: `String(${ownerSafe}).toLowerCase()`, type: 'String' };
        if (m === 'trim') return { code: `String(${ownerSafe}).trim()`, type: 'String' };
        if (m === 'startsWith') return { code: `String(${ownerSafe}).startsWith(${argsStr})`, type: 'boolean' };
        if (m === 'endsWith') return { code: `String(${ownerSafe}).endsWith(${argsStr})`, type: 'boolean' };
        if (m === 'replace' && !isBuilder) return { code: `String(${ownerSafe}).split(${compiledArgs[0].code}).join(${compiledArgs[1].code})`, type: 'String' };
        if (m === 'split') return { code: `String(${ownerSafe}).split(${argsStr})`, type: 'array' };
        if (m === 'concat') return { code: `(String(${ownerSafe}) + String(${argsStr}))`, type: 'String' };
        if (m === 'toCharArray') return { code: `String(${ownerSafe}).split("")`, type: 'array' };
        if (m === 'contains') return { code: `(${ownerSafe}.contains ? ${ownerSafe}.contains(${argsStr}) : String(${ownerSafe}).includes(${argsStr}))`, type: 'boolean' };
        if (m === 'isEmpty') return { code: `(${ownerSafe}.length === 0)`, type: 'boolean' };
        if (m === 'compareTo') return { code: `(${ownerSafe} < ${argsStr} ? -1 : (${ownerSafe} > ${argsStr} ? 1 : 0))`, type: 'int' };
        if (cur.owner === 'super') {
          return { code: `super.${m}(${argsStr})`, type: 'var' };
        }
      }

      const retType = (cur.methodProp === 'nextInt' || cur.methodProp === 'nextLong' || cur.methodProp === 'size' || cur.methodProp === 'indexOf' || cur.methodProp === 'lastIndexOf')
        ? 'int'
        : (cur.methodProp === 'nextDouble' || cur.methodProp === 'nextFloat') ? 'double'
        : (cur.methodProp === 'next' || cur.methodProp === 'nextLine' || cur.methodProp === 'readLine' || cur.methodProp === 'toString' || cur.methodProp === 'substring' || cur.methodProp === 'trim' || cur.methodProp === 'getMessage') ? 'String'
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

  class Throwable extends Error {
    constructor(msg = '') {
      super(msg);
      this._jmsg = msg == null ? '' : String(msg);
      this.name = this.constructor.name;
    }
    getMessage() { return this._jmsg || null; }
    toString() { return this._jmsg ? `${this.constructor.name}: ${this._jmsg}` : this.constructor.name; }
  }
  class Exception extends Throwable {}
  class RuntimeException extends Exception {}
  class IndexOutOfBoundsException extends RuntimeException {}
  class ArrayIndexOutOfBoundsException extends IndexOutOfBoundsException {}
  class StringIndexOutOfBoundsException extends IndexOutOfBoundsException {}
  class ArithmeticException extends RuntimeException {}
  class NullPointerException extends RuntimeException {}
  class IllegalArgumentException extends RuntimeException {}
  class NumberFormatException extends IllegalArgumentException {}
  class InputMismatchException extends RuntimeException {}
  class NoSuchElementException extends RuntimeException {}
  class ClassCastException extends RuntimeException {}

  const __wrapEx = (err) => {
    if (err instanceof Throwable) return err;
    const msg = String(err && err.message ? err.message : err);
    if (err && (err.name === 'TypeError') && /null|undefined/i.test(msg)) {
      return new NullPointerException(msg);
    }
    if (err && err.name === 'RangeError') return new IndexOutOfBoundsException(msg);
    return new RuntimeException(msg);
  };

  const __isInstance = (obj, target) => {
    if (obj === null || obj === undefined) return false;
    if (typeof target === 'string') {
      return obj.constructor && obj.constructor.name === target;
    }
    if (typeof target !== 'function') return false;
    if (obj instanceof target) return true;
    let ctor = obj.constructor;
    while (ctor && ctor !== Object) {
      if (Array.isArray(ctor.__implements) && ctor.__implements.includes(target)) return true;
      ctor = Object.getPrototypeOf(ctor);
    }
    return false;
  };

  const __argMatchesTag = (val, tag) => {
    if (tag === 'any') return true;
    if (tag === 'str') return typeof val === 'string';
    if (tag === 'bool') return typeof val === 'boolean';
    if (tag === 'int') return typeof val === 'number' && Number.isInteger(val);
    if (tag === 'num') return typeof val === 'number';
    return true;
  };

  const __pickOverload = (sigs, args) => {
    const arityMatches = sigs.filter(s => s.arity === args.length);
    if (!arityMatches.length) return sigs[0] ? sigs[0].idx : -1;
    if (arityMatches.length === 1) return arityMatches[0].idx;
    for (const s of arityMatches) {
      if (s.tags.every((t, i) => __argMatchesTag(args[i], t))) return s.idx;
    }
    return arityMatches[0].idx;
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
      if (this.pos >= this.raw.length) throw new NoSuchElementException('No more input');
      const start = this.pos;
      while (this.pos < this.raw.length && !/\s/.test(this.raw[this.pos])) this.pos++;
      return this.raw.slice(start, this.pos);
    }
    nextInt() {
      const t = this.next();
      const v = parseInt(t, 10);
      if (Number.isNaN(v)) throw new InputMismatchException('expected int, got ' + t);
      return v;
    }
    nextLong() { return this.nextInt(); }
    nextDouble() {
      const t = this.next();
      const v = Number(t);
      if (Number.isNaN(v)) throw new InputMismatchException('expected double, got ' + t);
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
    get(i) { return __arrGet(this, i); }
    set(i, v) { const prev = __arrGet(this, i); this[Math.trunc(i)] = v; return prev; }
    size() { return this.length; }
    remove(i) { return this.splice(Math.trunc(i), 1)[0]; }
    contains(x) { return this.includes(x); }
    indexOf(x) { return super.indexOf(x); }
    isEmpty() { return this.length === 0; }
    clear() { this.length = 0; }
  }

  class __StringBuilder {
    constructor(init = '') { this.s = String(init == null ? '' : init); this.__isBuf = true; }
    append(x) { this.s += __toStr(x); return this; }
    insert(idx, x) {
      const i = Math.max(0, Math.min(this.s.length, Math.trunc(idx)));
      this.s = this.s.slice(0, i) + __toStr(x) + this.s.slice(i);
      return this;
    }
    delete(start, end) {
      const s = Math.max(0, Math.trunc(start)), e = Math.min(this.s.length, Math.trunc(end));
      this.s = this.s.slice(0, s) + this.s.slice(e);
      return this;
    }
    deleteCharAt(i) {
      const idx = Math.trunc(i);
      if (idx < 0 || idx >= this.s.length) throw new StringIndexOutOfBoundsException('Index ' + idx);
      this.s = this.s.slice(0, idx) + this.s.slice(idx + 1);
      return this;
    }
    replace(start, end, str) {
      const s = Math.max(0, Math.trunc(start)), e = Math.min(this.s.length, Math.trunc(end));
      this.s = this.s.slice(0, s) + __toStr(str) + this.s.slice(e);
      return this;
    }
    setCharAt(i, ch) {
      const idx = Math.trunc(i);
      if (idx < 0 || idx >= this.s.length) throw new StringIndexOutOfBoundsException('Index ' + idx);
      this.s = this.s.slice(0, idx) + __toChar(ch) + this.s.slice(idx + 1);
    }
    charAt(i) { return __strCharAt(this.s, i); }
    substring(start, end) { return end === undefined ? this.s.slice(start) : this.s.slice(start, end); }
    reverse() { this.s = this.s.split('').reverse().join(''); return this; }
    length() { return this.s.length; }
    toString() { return this.s; }
  }
  class __StringBuffer extends __StringBuilder {}

  const __chkNull = (v) => {
    if (v === null || v === undefined) throw new NullPointerException('Cannot invoke method on null reference');
    return v;
  };
  const __toStr = (v) => {
    if (v === null || v === undefined) return 'null';
    if (v instanceof Throwable) return v.toString();
    return String(v);
  };
  const __toChar = (v) => typeof v === 'string' ? (v[0] || '\0') : String.fromCharCode(Math.trunc(v));
  const __charCode = (v) => typeof v === 'string' ? v.charCodeAt(0) : Math.trunc(v);
  const __toCharStr = (v) => typeof v === 'string' ? v : String.fromCharCode(Math.trunc(v));
  const __strCharAt = (s, idx) => {
    const str = s && s.__isBuf ? s.s : String(__chkNull(s));
    const i = Math.trunc(idx);
    if (i < 0 || i >= str.length) throw new StringIndexOutOfBoundsException(`Index ${i} out of bounds for length ${str.length}`);
    return str.charAt(i);
  };
  const __strSubstring = (s, start, end) => {
    const str = s && s.__isBuf ? s.s : String(__chkNull(s));
    const st = Math.trunc(start);
    const en = end === undefined ? str.length : Math.trunc(end);
    if (st < 0 || en > str.length || st > en) throw new StringIndexOutOfBoundsException(`begin ${st}, end ${en}, length ${str.length}`);
    return str.slice(st, en);
  };
  const __idiv = (a, b) => {
    const ai = Math.trunc(a), bi = Math.trunc(b);
    if (bi === 0) throw new ArithmeticException('/ by zero');
    return Math.trunc(ai / bi);
  };
  const __arrGet = (arr, idx) => {
    const i = Math.trunc(idx);
    if (arr === null || arr === undefined) throw new NullPointerException('Cannot read array length/element from null');
    if (!Array.isArray(arr)) throw new RuntimeException('Invalid array access');
    if (i < 0 || i >= arr.length) throw new ArrayIndexOutOfBoundsException(`Index ${i} out of bounds for length ${arr.length}`);
    return arr[i];
  };
  const __parseInt = (s) => {
    const t = String(__chkNull(s)).trim();
    if (!/^[+-]?\d+$/.test(t)) throw new NumberFormatException(`For input string: "${t}"`);
    return Math.trunc(Number(t));
  };
  const __parseDouble = (s) => {
    const t = String(__chkNull(s)).trim();
    const v = Number(t);
    if (!t || Number.isNaN(v)) throw new NumberFormatException(`For input string: "${t}"`);
    return v;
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
        const err = new Error('Time limit exceeded (possible infinite loop)');
        err.__isTimeout = true;
        throw err;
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
  __JavaString.join = (d, ...rest) => rest.join(String(d));

  return {
    __stdin,
    __out,
    System: { out: __out, err: __out, in: __stdin },
    Arrays: { sort: __arraysSort, fill: __arraysFill, toString: __arraysToString, copyOf: __arraysCopyOf },
    Collections: { sort: __collectionsSort, reverse: (a) => { if (Array.isArray(a)) a.reverse(); }, max: (a) => Math.max(...a), min: (a) => Math.min(...a) },
    Integer: { MAX_VALUE: 2147483647, MIN_VALUE: -2147483648, parseInt: __parseInt, toString: (n) => String(Math.trunc(Number(n))) },
    Long: { MAX_VALUE: Number.MAX_SAFE_INTEGER, MIN_VALUE: Number.MIN_SAFE_INTEGER, parseLong: __parseInt, toString: (n) => String(Math.trunc(Number(n))) },
    Double: { parseDouble: __parseDouble, toString: (n) => String(Number(n)) },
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
    Throwable, Exception, RuntimeException, IndexOutOfBoundsException, ArrayIndexOutOfBoundsException,
    StringIndexOutOfBoundsException, ArithmeticException, NullPointerException, IllegalArgumentException,
    NumberFormatException, InputMismatchException, NoSuchElementException, ClassCastException,
    __Scanner, __BufferedReader, __ArrayList, __StringBuilder, __StringBuffer,
    __wrapEx, __isInstance, __pickOverload, __chkNull, __strCharAt, __strSubstring,
    __parseInt, __parseDouble, __toStr, __toChar, __charCode, __toCharStr, __idiv, __arrGet,
    __arraysSort, __arraysFill, __arraysToString, __arraysCopyOf, __collectionsSort, __tick, Math
  };
}

function compileJavaToJs(code) {
  for (const rule of FORBIDDEN_PATTERNS) {
    if (rule.re.test(code)) {
      return { ok: false, compile: true, line: 0, err: 'SecurityError: ' + rule.msg };
    }
  }
  let cst;
  if (!cachedJavaParser) {
    return { ok: false, compile: true, line: 0, err: 'Java parser not initialized.' };
  }
  try {
    cst = cachedJavaParser.parse(code);
  } catch (err) {
    const rawMsg = String(err && err.message ? err.message : 'Java syntax error');
    const lineMatch = rawMsg.match(/\bline:\s*(\d+)/i);
    const line = (err && err.token && err.token.startLine) || (lineMatch ? Number(lineMatch[1]) : 0) || 0;
    return { ok: false, compile: true, line, err: rawMsg };
  }
  try {
    const compiler = new JavaCompiler();
    const jsCode = compiler.compileCompilationUnit(cst);
    return { ok: true, jsCode };
  } catch (err) {
    const line = (err && err.line) || 0;
    const rawMsg = String(err && err.message ? err.message : err);
    return { ok: false, compile: true, line, err: rawMsg };
  }
}

function runJavaProgram(code, inputStr) {
  const compiled = compileJavaToJs(code);
  if (!compiled.ok) return { ok: false, out: '', err: compiled.err, line: compiled.line || 0, compile: true };
  const outState = { text: '', truncated: false };
  try {
    const sandbox = createJavaSandbox(inputStr, outState);
    const context = vm.createContext(sandbox, {
      codeGeneration: { strings: false, wasm: false },
      microtaskMode: 'afterEvaluate'
    });
    vm.runInContext(compiled.jsCode, context, { timeout: 2500 });
    return { ok: true, out: outState.text, truncated: outState.truncated };
  } catch (err) {
    const msg = err && typeof err.toString === 'function' ? err.toString() : String(err && err.message ? err.message : err);
    const stk = err && err.stack ? String(err.stack) : '';
    const lineMatch = stk.match(/evalmachine\.<anonymous>:(\d+)|<anonymous>:(\d+)/);
    const rawErr = (stk && msg && !stk.includes(msg)) ? `${msg}\n${stk}` : (msg || stk);
    return { ok: false, out: outState.text, err: rawErr, line: 0, compile: false };
  }
}

module.exports = { compileJavaToJs, runJavaProgram, ensureJavaParser };

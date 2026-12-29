'use strict';

const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { applyPdfImports } = require('./assets/js/pdf-questions');

let cachedBank = null;

function loadQuestionBank() {
  if (cachedBank) return cachedBank;
  const htmlPath = path.join(__dirname, 'index.html');
  const html = fs.readFileSync(htmlPath, 'utf8');
  const start = html.indexOf('const num = s =>');
  const end = html.indexOf('const nLv = c =>');
  if (start < 0 || end < 0 || end <= start) {
    throw new Error('Unable to locate authoritative question bank markers in index.html');
  }
  const slice = html.slice(start, end);
  const sb = {
    Object, Array, String, Number, Math, Boolean, RegExp, JSON, Date, Error,
    parseInt, parseFloat, isNaN, isFinite
  };
  sb.globalThis = sb;
  vm.runInNewContext(
    slice + '\n; globalThis.__bank = { CATS, norm, normAns, ex, prep, tests };',
    sb,
    { timeout: 3000 }
  );
  if (!sb.__bank || !sb.__bank.CATS) {
    throw new Error('Question bank initialization failed');
  }
  applyPdfImports(sb.__bank.CATS);
  cachedBank = sb.__bank;
  return cachedBank;
}

function getQuestion(cat, qIdx) {
  const bank = loadQuestionBank();
  const catObj = bank.CATS && bank.CATS[String(cat || '')];
  if (!catObj || !Array.isArray(catObj.qs)) return null;
  const idx = Number(qIdx);
  if (!Number.isInteger(idx) || idx < 0 || idx >= catObj.qs.length) return null;
  const q = catObj.qs[idx];
  if (!q) return null;
  return {
    q,
    lang: String(catObj.lang || 'c').toLowerCase(),
    norm: bank.norm,
    normAns: bank.normAns,
    ex: bank.ex,
    prep: bank.prep,
    tests: bank.tests
  };
}

module.exports = {
  loadQuestionBank,
  getQuestion
};

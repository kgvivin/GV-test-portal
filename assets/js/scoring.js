(function (global) {
  'use strict';

  var MARKS_PER_TEST_CASE = 10;
  var PASS_SCORE_100 = 90;
  var DEFAULT_CASES_PER_QUESTION = 5;
  var STANDARD_ASSESSMENT_CASES = 10;
  var ALLOWED_STANDARD_SCORES = [0, 10, 20, 30, 40, 50, 60, 70, 80, 90, 100];

  function toNonNegativeInt(val, fallback) {
    if (val === null || val === undefined || val === '') return fallback;
    var n = Number(val);
    if (!Number.isFinite(n) || n < 0) return fallback;
    return Math.trunc(n);
  }

  /**
   * Count passed test cases from a boolean/object array or numeric count.
   */
  function countPassedCases(passedOrResults) {
    if (Array.isArray(passedOrResults)) {
      var cnt = 0;
      for (var i = 0; i < passedOrResults.length; i++) {
        var item = passedOrResults[i];
        if (item && typeof item === 'object') {
          if (item.passed === true || item.ok === true) cnt++;
        } else if (item === true || item === 1) {
          cnt++;
        }
      }
      return cnt;
    }
    return toNonNegativeInt(passedOrResults, 0);
  }

  /**
   * Compute pass threshold in marks for any test case count.
   * Standard 10-case assessments (100 marks) strictly require 90 or 100 to PASS.
   */
  function getPassThreshold(totalCases, opts) {
    var o = (opts && typeof opts === 'object') ? opts : {};
    var n = toNonNegativeInt(totalCases, 0);
    if (n <= 0) return 0;
    if (typeof o.passThreshold === 'number' && Number.isFinite(o.passThreshold)) {
      return Math.max(0, o.passThreshold);
    }
    if (o.requireAll === true) {
      return n * MARKS_PER_TEST_CASE;
    }
    if (n === STANDARD_ASSESSMENT_CASES) {
      return PASS_SCORE_100;
    }
    return Math.ceil(n * 0.9) * MARKS_PER_TEST_CASE;
  }

  function isPassingScore(score, maxScore, opts) {
    var sc = Number(score);
    var max = Number(maxScore == null ? 100 : maxScore);
    if (!Number.isFinite(sc) || !Number.isFinite(max) || max <= 0) return false;
    var totalCases = Math.round(max / MARKS_PER_TEST_CASE);
    var threshold = getPassThreshold(totalCases, opts);
    return sc >= threshold;
  }

  function getResultStatus(score, maxScore, opts) {
    return isPassingScore(score, maxScore, opts) ? 'PASS' : 'NOT PASS';
  }

  function isValidScore(score, maxScore) {
    var sc = Number(score);
    var max = Number(maxScore == null ? 100 : maxScore);
    if (!Number.isFinite(sc) || !Number.isInteger(sc)) return false;
    if (sc < 0 || sc > max) return false;
    return sc % MARKS_PER_TEST_CASE === 0;
  }

  /**
   * Core universal scoring rule: Score = Passed Test Cases * 10.
   */
  function scoreTestCases(passedOrResults, totalCount, opts) {
    var derivedTotal = Array.isArray(passedOrResults)
      ? passedOrResults.length
      : DEFAULT_CASES_PER_QUESTION;
    var totalCases = toNonNegativeInt(totalCount, derivedTotal);
    var rawPassed = countPassedCases(passedOrResults);
    var passedCases = totalCases > 0 ? Math.min(rawPassed, totalCases) : rawPassed;
    var failedCases = Math.max(0, totalCases - passedCases);
    var score = passedCases * MARKS_PER_TEST_CASE;
    var maxScore = totalCases * MARKS_PER_TEST_CASE;
    var passThreshold = getPassThreshold(totalCases, opts);
    var passed = totalCases > 0 && score >= passThreshold;

    return {
      passedCases: passedCases,
      totalCases: totalCases,
      failedCases: failedCases,
      marksPerCase: MARKS_PER_TEST_CASE,
      score: score,
      maxScore: maxScore,
      passThreshold: passThreshold,
      passed: passed,
      status: passed ? 'PASS' : 'NOT PASS'
    };
  }

  /**
   * Score a single programming/SQL question submission (hidden test cases).
   * Preserves open/sample test case boolean separately without weighted 10+18 distortion.
   */
  function evaluateQuestionSubmission(input) {
    var data = (input && typeof input === 'object') ? input : {};
    var totalInput = data.totalCount != null
      ? data.totalCount
      : (data.totalHd != null ? data.totalHd : (Array.isArray(data.hd) ? data.hd.length : DEFAULT_CASES_PER_QUESTION));
    var passedSource = Array.isArray(data.hd)
      ? data.hd
      : (data.passedCount != null ? data.passedCount : data.hp);

    var res = scoreTestCases(passedSource, totalInput, {
      requireAll: data.requireAll !== undefined ? !!data.requireAll : true,
      passThreshold: data.passThreshold
    });

    return {
      passedCases: res.passedCases,
      totalCases: res.totalCases,
      failedCases: res.failedCases,
      marksPerCase: res.marksPerCase,
      score: res.score,
      maxScore: res.maxScore,
      completed: res.passedCases === res.totalCases && res.totalCases > 0,
      passed: res.passed,
      status: res.status,
      opOk: !!data.opOk
    };
  }

  /**
   * Score a multi-question programming/SQL level/set assessment.
   * Sums passed test cases across all questions: Score = Total Passed * 10.
   * For standard 2-question x 5-hidden assessments (10 total): 90 and 100 = PASS, 0..80 = NOT PASS.
   */
  function evaluateAssessment(questionResults, opts) {
    var list = Array.isArray(questionResults) ? questionResults : [];
    var totalPassed = 0;
    var totalCases = 0;

    for (var i = 0; i < list.length; i++) {
      var item = list[i] || {};
      var qTotal = toNonNegativeInt(
        item.totalCount != null ? item.totalCount : (item.totalHd != null ? item.totalHd : (Array.isArray(item.hd) ? item.hd.length : DEFAULT_CASES_PER_QUESTION)),
        DEFAULT_CASES_PER_QUESTION
      );
      var qPassed;
      if (Array.isArray(item.hd)) {
        qPassed = countPassedCases(item.hd);
      } else if (item.passedCount != null) {
        qPassed = toNonNegativeInt(item.passedCount, 0);
      } else if (item.hp != null) {
        qPassed = toNonNegativeInt(item.hp, 0);
      } else if (item.score != null && Number.isFinite(Number(item.score)) && qTotal > 0) {
        // Infer test case count from 10-mark-per-case score if only score is present
        var sNum = Math.max(0, Number(item.score));
        if (sNum <= qTotal * MARKS_PER_TEST_CASE) {
          qPassed = Math.floor(sNum / MARKS_PER_TEST_CASE);
        } else {
          qPassed = 0;
        }
      } else {
        qPassed = 0;
      }
      qPassed = Math.min(qPassed, qTotal);
      totalPassed += qPassed;
      totalCases += qTotal;
    }

    var res = scoreTestCases(totalPassed, totalCases, opts);
    return {
      passedCases: res.passedCases,
      totalCases: res.totalCases,
      failedCases: res.failedCases,
      marksPerCase: res.marksPerCase,
      score: res.score,
      maxScore: res.maxScore,
      passThreshold: res.passThreshold,
      elig: res.passed,
      passed: res.passed,
      status: res.status
    };
  }

  var api = {
    MARKS_PER_TEST_CASE: MARKS_PER_TEST_CASE,
    PASS_SCORE_100: PASS_SCORE_100,
    DEFAULT_CASES_PER_QUESTION: DEFAULT_CASES_PER_QUESTION,
    STANDARD_ASSESSMENT_CASES: STANDARD_ASSESSMENT_CASES,
    ALLOWED_STANDARD_SCORES: ALLOWED_STANDARD_SCORES,
    countPassedCases: countPassedCases,
    getPassThreshold: getPassThreshold,
    isPassingScore: isPassingScore,
    getResultStatus: getResultStatus,
    isValidScore: isValidScore,
    scoreTestCases: scoreTestCases,
    evaluateQuestionSubmission: evaluateQuestionSubmission,
    evaluateAssessment: evaluateAssessment
  };

  global.GvpScoring = api;
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  }
})(typeof window !== 'undefined' ? window : globalThis);

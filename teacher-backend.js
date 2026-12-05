const crypto = require('crypto');
const db = require('./central-db');
const { getAuthSession } = require('./auth-backend');
const { APT_LEVEL_DEFS, getLevelQuestions } = require('./apt-level-mcq');
const { loadPortalUser, computeLockMap, normalizeSettings, PROG_TRACKS } = require('./portal-backend');
const { getDsaCurriculumState } = require('./dsa-backend');

const IST_TZ = 'Asia/Kolkata';

const APT_CONCEPT_GUIDES = {
  '1a-ns': { concept: 'Numbers classify into primes, composites, divisibility rules (9 = digit sum, 11 = alternating diff), and unit-digit cyclicity.', formulas: ['Sum of first n odd numbers = n^2', 'Trailing zeros in n! = sum(floor(n / 5^k))', 'Remainder theorem: (a*b) mod m = ((a mod m)*(b mod m)) mod m'], example: 'Unit digit of 127^173 -> cyclicity of 7 is 4 -> 173 mod 4 = 1 -> 7^1 = 7.' },
  '1a-rp': { concept: 'Ratios compare quantities in the same unit; proportion equates two ratios (a:b :: c:d => ad = bc).', formulas: ['Mean proportional between a & b = sqrt(ab)', 'Componendo-Dividendo: (a+b)/(a-b) = (c+d)/(c-d)'], example: 'Divide 600 in ratio 2:3 -> shares = (2/5)*600 = 240 and (3/5)*600 = 360.' },
  '1b-am': { concept: 'Weighted average of two ingredients equals mixture price; cross-difference gives mixing ratio.', formulas: ['Cheaper/Dearer = (d - m)/(m - c)', 'Repeated dilution remaining = Initial * (1 - x/V)^n'], example: 'Mix Rs 20/kg and Rs 30/kg rice for Rs 24/kg -> ratio = (30-24):(24-20) = 6:4 = 3:2.' },
  '1b-pt': { concept: 'Profit shares multiply capital invested by duration of investment.', formulas: ['Share ratio = C1*T1 : C2*T2 : C3*T3'], example: 'A invests 4000 for 12m, B 6000 for 8m -> 48000:48000 = 1:1.' },
  '1c-pc': { concept: 'Percentage expresses fractions per 100. Successive changes combine multiplicatively.', formulas: ['Net % change = x + y + (xy)/100', 'Fraction equivalents: 1/4=25%, 1/5=20%, 1/8=12.5%'], example: '+20% then -20% -> 20 - 20 - 400/100 = -4% net change.' },
  '1c-pl': { concept: 'Profit/Loss is always calculated on Cost Price (CP); Discount is calculated on Marked Price (MP).', formulas: ['Gain% = ((SP - CP)/CP) * 100', 'SP = MP * (1 - Discount%/100)'], example: 'CP = 500, Gain 20% -> SP = 500 * 1.2 = 600.' },
  '1d-tw': { concept: 'Work rate = 1 / days required. Combine efficiencies additively when working together.', formulas: ['Days together = (A*B)/(A+B)', 'M1*D1*H1 / W1 = M2*D2*H2 / W2'], example: 'A finishes in 10d, B in 15d -> together = 150/25 = 6 days.' },
  '1d-pi': { concept: 'Inlet pipes add positive fill rate; outlet leaks subtract fill rate per hour.', formulas: ['Net rate = 1/Fill - 1/Empty'], example: 'Fill in 6h, drain in 12h -> net = 1/6 - 1/12 = 1/12 -> 12 hours.' },
  '1e-av': { concept: 'Average = Total Sum / Count. Deviations from the assumed mean always cancel out to zero.', formulas: ['Weighted avg = (n1*A1 + n2*A2)/(n1+n2)'], example: 'Avg of 5 numbers is 20 -> Sum = 100.' },
  '1e-si': { concept: 'Simple Interest grows linearly on initial Principal P only.', formulas: ['SI = (P * R * T)/100', 'Amount = P + SI'], example: 'P = 1000, R = 10%, T = 2y -> SI = 200.' },
  '1e-ci': { concept: 'Compound Interest applies rate onto accumulated previous interest each compounding cycle.', formulas: ['A = P * (1 + R/100)^T', 'CI-SI (2 yrs) = P * (R/100)^2'], example: 'P = 1000, R = 10%, T = 2y -> A = 1210 -> CI = 210.' },
  '1f-tsd': { concept: 'Distance = Speed × Time; convert km/h to m/s by multiplying by 5/18.', formulas: ['Avg Speed (equal dist) = 2xy/(x+y)', 'Relative speed opposite = s1 + s2; same dir = |s1 - s2|'], example: '54 km/h * (5/18) = 15 m/s.' },
  '1f-tr': { concept: 'Total distance crossed equals train length plus platform/bridge/other-train length.', formulas: ['Time = (L_train + L_platform) / Relative Speed'], example: '120m train crossing 180m platform at 15 m/s -> 300/15 = 20 seconds.' },
  '1f-bs': { concept: 'Downstream adds stream speed; upstream subtracts stream speed.', formulas: ['Down = B + S', 'Up = B - S', 'Boat Speed B = (Down + Up)/2'], example: 'Down=14, Up=8 -> Boat=(14+8)/2 = 11 km/h, Stream=3 km/h.' }
};

const PROGRAMMING_LESSONS = {
  c1: {
    course: 'C Programming',
    title: 'C Level 1 – Loops, Conditions & Arithmetic',
    steps: [
      'Read inputs cleanly with scanf("%d", &n) and handle negative/zero boundary inputs early.',
      'Use for/while loops with an accumulator variable initialized before the loop starts.',
      'Verify printed output matches exact format without extra labels unless requested.'
    ],
    codeExample: '#include <stdio.h>\nint main(){\n  int n, sum = 0;\n  scanf("%d", &n);\n  for(int i=1; i<=n; i++) sum += i;\n  printf("%d", sum);\n  return 0;\n}',
    exercise: {
      title: 'Sum of Even Numbers from 1 to N',
      prompt: 'Read a positive integer N and print the sum of all even integers between 1 and N (inclusive).',
      lang: 'c',
      starterCode: '#include <stdio.h>\nint main(){\n  int n, sum = 0;\n  scanf("%d", &n);\n  // Add your loop here\n  printf("%d", sum);\n  return 0;\n}',
      sampleInput: '10',
      expectedOutput: '30',
      hint: 'Loop i from 2 to n stepping by 2 (or check i % 2 == 0) and accumulate sum += i.'
    }
  },
  c2: {
    course: 'C Programming',
    title: 'C Level 2 – Functions, Digits & Number Logic',
    steps: [
      'Decompose problems into small single-purpose helper functions returning int or void.',
      'Extract digits from right to left using (n % 10) and shrink n /= 10 in a while loop.',
      'Guard edge cases like n == 0 inside a separate check before looping.'
    ],
    codeExample: '#include <stdio.h>\nint countDigits(int n){\n  if(n == 0) return 1;\n  int c = 0; while(n > 0){ c++; n /= 10; }\n  return c;\n}\nint main(){ int n; scanf("%d", &n); printf("%d", countDigits(n)); return 0; }',
    exercise: {
      title: 'Reverse an Integer',
      prompt: 'Read a positive integer N and print its digits reversed (e.g. 1234 -> 4321).',
      lang: 'c',
      starterCode: '#include <stdio.h>\nint main(){\n  int n, rev = 0;\n  scanf("%d", &n);\n  while(n > 0){\n    rev = rev * 10 + (n % 10);\n    n /= 10;\n  }\n  printf("%d", rev);\n  return 0;\n}',
      sampleInput: '1234',
      expectedOutput: '4321',
      hint: 'Multiply rev by 10 and add n % 10 each step while dividing n by 10.'
    }
  },
  c3: {
    course: 'C Programming',
    title: 'C Level 3 – Arrays, Searching & Pointers',
    steps: [
      'Read array length n first, then iterate 0..n-1 reading each element into a[i].',
      'Pass array base pointer and size to helper functions for clean modular testing.',
      'Track minimum/maximum/frequency using single linear O(n) scans.'
    ],
    codeExample: '#include <stdio.h>\nint main(){\n  int n, a[100], cnt=0; scanf("%d", &n);\n  for(int i=0;i<n;i++){ scanf("%d", &a[i]); if(a[i]%2==0) cnt++; }\n  printf("%d", cnt); return 0;\n}',
    exercise: {
      title: 'Count Positive Elements in Array',
      prompt: 'Read N and N integers. Print the count of elements strictly greater than 0.',
      lang: 'c',
      starterCode: '#include <stdio.h>\nint main(){\n  int n, x, cnt = 0;\n  scanf("%d", &n);\n  for(int i=0;i<n;i++){ scanf("%d", &x); if(x > 0) cnt++; }\n  printf("%d", cnt);\n  return 0;\n}',
      sampleInput: '5\n-2 4 0 9 -1',
      expectedOutput: '2',
      hint: 'Check x > 0 cleanly (0 is not positive!).'
    }
  },
  py: {
    course: 'Python',
    title: 'Python Basics & List Comprehensions',
    steps: [
      'Use int(input()) or list(map(int, input().split())) to parse stdin cleanly.',
      'Leverage built-in sum(), max(), min() and slicing a[::-1] for concise solutions.',
      'Ensure whitespace/newlines match exact expected output.'
    ],
    codeExample: 'n = int(input())\narr = list(map(int, input().split()))\nprint(sum(x for x in arr if x > 0))',
    exercise: {
      title: 'Sum of Squares in List',
      prompt: 'Read N on line 1, then N space-separated integers on line 2. Print the sum of their squares.',
      lang: 'python',
      starterCode: 'n = int(input())\narr = list(map(int, input().split()))\nprint(sum(x * x for x in arr[:n]))',
      sampleInput: '3\n2 3 4',
      expectedOutput: '29',
      hint: 'Use a generator sum(x * x for x in arr).'
    }
  },
  java: {
    course: 'Java',
    title: 'Java Loops & Array Processing',
    steps: [
      'Import java.util.Scanner and read primitive tokens cleanly via sc.nextInt().',
      'Wrap logic inside public class Main with public static void main(String[] args).',
      'Use StringBuilder or System.out.print for clean single-line formatting.'
    ],
    codeExample: 'import java.util.*;\npublic class Main {\n  public static void main(String[] args){\n    Scanner sc = new Scanner(System.in);\n    int n = sc.nextInt();\n    System.out.print(n * (n + 1) / 2);\n  }\n}',
    exercise: {
      title: 'Factorial of N in Java',
      prompt: 'Read integer N (0 <= N <= 12) and print N! (factorial).',
      lang: 'java',
      starterCode: 'import java.util.*;\npublic class Main {\n  public static void main(String[] args){\n    Scanner sc = new Scanner(System.in);\n    int n = sc.nextInt();\n    long f = 1;\n    for(int i=2;i<=n;i++) f *= i;\n    System.out.print(f);\n  }\n}',
      sampleInput: '5',
      expectedOutput: '120',
      hint: '0! equals 1; initialize long f = 1 and loop from 2 to n.'
    }
  },
  cpp: {
    course: 'C++',
    title: 'C++ Input/Output & Logic',
    steps: [
      'Use #include <iostream> with cin and cout for fast standard stream I/O.',
      'Track boundary constraints with long long if multiplication grows past 32-bit int.',
      'Keep JSCPP-compatible standard syntax cleanly structured inside main().'
    ],
    codeExample: '#include <iostream>\nusing namespace std;\nint main(){\n  int a, b; cin >> a >> b;\n  cout << (a > b ? a : b);\n  return 0;\n}',
    exercise: {
      title: 'Power A^B in C++',
      prompt: 'Read two non-negative integers A and B, and print A raised to power B.',
      lang: 'cpp',
      starterCode: '#include <iostream>\nusing namespace std;\nint main(){\n  long a, b, res = 1;\n  cin >> a >> b;\n  for(int i=0;i<b;i++) res *= a;\n  cout << res;\n  return 0;\n}',
      sampleInput: '2 5',
      expectedOutput: '32',
      hint: 'Any non-zero number raised to power 0 equals 1 (res = 1 when b = 0).'
    }
  }
};

function getIstClockParts(ts = Date.now()) {
  const d = new Date(ts);
  let dateKey = d.toISOString().slice(0, 10);
  let hour = d.getUTCHours();
  let minute = d.getUTCMinutes();
  try {
    dateKey = new Intl.DateTimeFormat('en-CA', { timeZone: IST_TZ, year: 'numeric', month: '2-digit', day: '2-digit' }).format(d);
    const parts = new Intl.DateTimeFormat('en-US', { timeZone: IST_TZ, hour: 'numeric', minute: 'numeric', hourCycle: 'h23' }).formatToParts(d);
    hour = Number((parts.find(p => p.type === 'hour') || {}).value || 0) % 24;
    minute = Number((parts.find(p => p.type === 'minute') || {}).value || 0);
  } catch (_) { }

  let activeSlot = 'morning_checkin';
  let slotLabel = 'Daily Learning Plan · Evening Sessions 7:00 PM – 10:00 PM IST';
  if (hour === 19) {
    activeSlot = 'aptitude_session';
    slotLabel = 'Aptitude Learning Active Now (7:00 PM – 8:00 PM IST)';
  } else if (hour === 20) {
    activeSlot = 'break_time';
    slotLabel = 'Scheduled Break Time (8:00 PM – 9:00 PM IST) · Free from mandatory tasks';
  } else if (hour === 21) {
    activeSlot = 'programming_session';
    slotLabel = 'Programming Learning Active Now (9:00 PM – 10:00 PM IST)';
  } else if (hour >= 22 || hour < 6) {
    activeSlot = 'wrapup';
    slotLabel = 'Evening Wrap-Up · Log completion & review pending topics';
  } else {
    activeSlot = 'morning_checkin';
    slotLabel = 'Morning Confirmation & Preparation Window (6:00 AM Check-in Active)';
  }

  return {
    dateKey,
    hour,
    minute,
    timeStr: `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`,
    activeSlot,
    slotLabel,
    isBreakTime: hour === 20
  };
}

function addDaysYmd(ymd, deltaDays) {
  const base = Date.parse(ymd + 'T00:00:00Z');
  if (!Number.isFinite(base)) return ymd;
  return new Date(base + deltaDays * 86400000).toISOString().slice(0, 10);
}

function readJsonBody(req, maxBytes = 128 * 1024) {
  return new Promise((resolve, reject) => {
    let raw = '';
    let sz = 0;
    req.on('data', c => {
      sz += c.length;
      if (sz > maxBytes) { reject(new Error('Request too large')); req.destroy(); return; }
      raw += c;
    });
    req.on('end', () => {
      try { resolve(raw ? JSON.parse(raw) : {}); } catch (_) { reject(new Error('Invalid JSON body')); }
    });
    req.on('error', reject);
  });
}

async function resolveOwnerStudentEmail(sess) {
  if (sess && sess.role === 'student' && sess.email) return sess.email.trim().toLowerCase();
  const regSt = await db.getRegistrationStatus();
  if (regSt && regSt.singleStudentEmail) return regSt.singleStudentEmail;
  return sess ? String(sess.email || '').trim().toLowerCase() : '';
}

function selectNextAptitudeTopic(portalRec, queuedAptTopic) {
  if (queuedAptTopic && queuedAptTopic.levelCode && queuedAptTopic.topicId) {
    return queuedAptTopic;
  }
  const results = (portalRec && portalRec.aptLevels && portalRec.aptLevels.results) || {};
  for (const def of APT_LEVEL_DEFS) {
    const res = results[def.code];
    if (!res || Number(res.pct || 0) < 60) {
      const firstTopic = def.topics[0] || { id: '1a-ns', name: 'Number System' };
      return { levelCode: def.code, levelName: def.name, topicId: firstTopic.id, topicName: firstTopic.name };
    }
  }
  return { levelCode: '1A', levelName: 'LEVEL 1A', topicId: '1a-ns', topicName: 'Number System' };
}

function selectNextProgrammingTopic(portalRec, settings, dsaState, queuedProgTopic) {
  const prog = (portalRec && portalRec.prog) || {};
  const locks = computeLockMap(portalRec, settings);
  const c1Done = Object.keys((prog.c1 && prog.c1.done) || {}).length;
  const c2Done = Object.keys((prog.c2 && prog.c2.done) || {}).length;
  const c3Done = Object.keys((prog.c3 && prog.c3.done) || {}).length;
  const c2Complete = c2Done >= PROG_TRACKS.c2.sets;
  const c3Complete = c3Done >= PROG_TRACKS.c3.sets;

  // Enforce strict trainer prerequisite rules:
  // C L1 Open, C L2 Open, C L3 requires C L2, Py/Java/Cpp/SQL require C L3 (or Admin manual override), DSA follows configured prerequisites
  const isCandidateUnlocked = (courseKey, cat) => {
    if (cat === 'c1' || cat === 'c2') return true;
    if (cat === 'c3') return c2Complete || !!(settings.unlockC3);
    if (courseKey === 'dsa') {
      const dl = (dsaState && dsaState.levels || []).find(l => l.id === cat);
      return !!(dl && dl.unlocked);
    }
    return c3Complete || !!(locks[cat] && locks[cat].fullUnlocked);
  };

  if (queuedProgTopic && isCandidateUnlocked(queuedProgTopic.courseKey, queuedProgTopic.cat)) {
    return queuedProgTopic;
  }

  if (c1Done < PROG_TRACKS.c1.sets) {
    return { courseKey: 'c1', cat: 'c1', courseName: 'C Programming', title: `C Level 1 – Set ${Math.min(5, c1Done + 1)}`, lessonKey: 'c1', lesson: PROGRAMMING_LESSONS.c1 };
  }
  if (!c2Complete) {
    return { courseKey: 'c2', cat: 'c2', courseName: 'C Programming', title: `C Level 2 – Set ${Math.min(28, c2Done + 1)}`, lessonKey: 'c2', lesson: PROGRAMMING_LESSONS.c2 };
  }
  if (!c3Complete) {
    return { courseKey: 'c3', cat: 'c3', courseName: 'C Programming', title: `C Level 3 – Set ${Math.min(26, c3Done + 1)}`, lessonKey: 'c3', lesson: PROGRAMMING_LESSONS.c3 };
  }

  // Check next unlocked DSA level
  const nextDsa = (dsaState && dsaState.levels || []).find(l => l.unlocked && !(l.progress && l.progress.assessment && l.progress.assessment.passed));
  if (nextDsa) {
    return {
      courseKey: 'dsa',
      cat: nextDsa.id,
      courseName: 'Data Structures & Algorithms (DSA)',
      title: nextDsa.title,
      lessonKey: 'dsa',
      lesson: {
        course: 'DSA',
        title: nextDsa.title,
        steps: [nextDsa.overview || 'Review core data structure properties.', `Focus topics: ${(nextDsa.topics || []).join(', ')}.`, 'Solve the coding exercise cleanly using C in the sandbox below.'],
        codeExample: (nextDsa.codingExercise && nextDsa.codingExercise.cTemplate) || PROGRAMMING_LESSONS.c3.codeExample,
        exercise: nextDsa.codingExercise ? Object.assign({ lang: 'c', starterCode: nextDsa.codingExercise.cTemplate }, nextDsa.codingExercise) : PROGRAMMING_LESSONS.c3.exercise
      }
    };
  }

  for (const [famKey, firstCat, name] of [['py', 'py1', 'Python'], ['java', 'jv1', 'Java'], ['cpp', 'cpp1', 'C++']]) {
    if (isCandidateUnlocked(famKey, firstCat)) {
      return { courseKey: famKey, cat: firstCat, courseName: name, title: `${name} – Level 1 Practice`, lessonKey: famKey, lesson: PROGRAMMING_LESSONS[famKey] };
    }
  }

  return { courseKey: 'c1', cat: 'c1', courseName: 'C Programming', title: 'C Programming Revision Practice', lessonKey: 'c1', lesson: PROGRAMMING_LESSONS.c1 };
}

async function getOrCreateTodayLog(email, dateKey) {
  const existing = await db.getTrainerDailyLog(email, dateKey);
  const [{ u: portalRec }, rawSettings, dsaState] = await Promise.all([
    loadPortalUser(email),
    db.getPortalMeta('settings', {}),
    getDsaCurriculumState(email)
  ]);
  const settings = normalizeSettings(rawSettings);

  if (existing) {
    // Re-verify prerequisite compliance on programming topic so locked courses are never assigned
    const curProg = existing.progTopic;
    if (curProg) {
      const safeProg = selectNextProgrammingTopic(portalRec, settings, dsaState, curProg);
      if (safeProg.cat !== curProg.cat || safeProg.courseKey !== curProg.courseKey) {
        existing.progTopic = safeProg;
        await db.saveTrainerDailyLog(email, dateKey, existing);
      }
    }
    return existing;
  }

  const aptTopic = selectNextAptitudeTopic(portalRec, null);
  const progTopic = selectNextProgrammingTopic(portalRec, settings, dsaState, null);
  const log = {
    dateKey,
    aptTopic,
    progTopic,
    objectives: [
      `7:00 PM – 8:00 PM IST: Learn & solve ${aptTopic.topicName} (${aptTopic.levelName})`,
      `8:00 PM – 9:00 PM IST: Scheduled Break (Free from mandatory study)`,
      `9:00 PM – 10:00 PM IST: Practice ${progTopic.title} (${progTopic.courseName})`
    ],
    aptConfirmStatus: 'awaiting', // awaiting | yes | no
    progConfirmStatus: 'awaiting', // awaiting | yes | no
    aptSession: { completedLesson: false, understood: false, needsRevision: false, practiceScore: null, lastAttemptAt: null },
    progSession: { completedLesson: false, understood: false, needsRevision: false, codingPassed: false, lastError: '', lastAttemptAt: null },
    postponedTopics: [],
    createdAt: Date.now()
  };
  await db.saveTrainerDailyLog(email, dateKey, log);
  return log;
}

async function buildAptitudeSessionPayload(email, aptTopic) {
  const levelCode = aptTopic.levelCode || '1A';
  const topicId = aptTopic.topicId || '1a-ns';
  const allQs = getLevelQuestions(levelCode);
  const solved = await db.getTrainerSolvedQuestions(email, `apt:${topicId}`);
  const solvedSet = new Set(solved.filter(s => s.correct).map(s => s.questionKey));

  const topicQs = allQs.filter(q => q.topicId === topicId);
  const pool = topicQs.length ? topicQs : allQs;
  const fresh = pool.filter(q => !solvedSet.has(q.id));
  const picked = (fresh.length >= 5 ? fresh : [...fresh, ...pool.filter(q => solvedSet.has(q.id))]).slice(0, 5);
  const guide = APT_CONCEPT_GUIDES[topicId] || {
    concept: `Core concepts, shortcuts, and problem patterns for ${aptTopic.topicName}.`,
    formulas: ['Identify given vs unknown values first', 'Check unit consistency before substituting'],
    example: `Work through ${aptTopic.topicName} step-by-step and eliminate mismatched options.`
  };

  return {
    levelCode,
    topicId,
    topicName: aptTopic.topicName,
    guide,
    totalInBank: pool.length,
    solvedCount: solvedSet.size,
    questions: picked.map(q => ({
      id: q.id,
      number: q.number,
      question: q.question,
      options: q.options,
      difficulty: q.difficulty
    }))
  };
}

async function buildTeacherDashboard(email) {
  const clock = getIstClockParts(Date.now());
  const [todayLog, history, allTargets, rawTeacherCfg] = await Promise.all([
    getOrCreateTodayLog(email, clock.dateKey),
    db.getTrainerDailyLogsRange(email, 60),
    db.getStudyTargetsForUser(email),
    db.getPortalMeta('teacher_config', { morningHour: 6, aptHour: 19, breakHour: 20, progHour: 21, maxDailyPostponed: 2 })
  ]);

  const aptitudeSession = await buildAptitudeSessionPayload(email, todayLog.aptTopic);
  const programmingSession = {
    courseKey: todayLog.progTopic.courseKey,
    cat: todayLog.progTopic.cat,
    courseName: todayLog.progTopic.courseName,
    title: todayLog.progTopic.title,
    lesson: todayLog.progTopic.lesson || PROGRAMMING_LESSONS[todayLog.progTopic.lessonKey] || PROGRAMMING_LESSONS.c1
  };

  const pendingTopics = allTargets.filter(t => t.status !== 'completed' && t.status !== 'carried_forward');
  const postponedTopics = history.flatMap(h => (h.postponedTopics || []).map(p => Object.assign({ fromDate: h.dateKey }, p))).slice(0, 20);
  const completedHistory = [];
  for (const h of history) {
    if (h.aptSession && h.aptSession.completedLesson) {
      completedHistory.push({ dateKey: h.dateKey, subject: 'Aptitude', topic: h.aptTopic.topicName, score: h.aptSession.practiceScore });
    }
    if (h.progSession && h.progSession.completedLesson) {
      completedHistory.push({ dateKey: h.dateKey, subject: h.progTopic.courseName, topic: h.progTopic.title, codingPassed: h.progSession.codingPassed });
    }
  }

  const revisionRecommendations = [];
  for (const h of history) {
    if (h.aptSession && (h.aptSession.needsRevision || (h.aptSession.practiceScore && h.aptSession.practiceScore.pct < 70))) {
      revisionRecommendations.push({ dateKey: h.dateKey, subject: 'Aptitude', topic: h.aptTopic.topicName, reason: h.aptSession.needsRevision ? 'Marked for revision' : `Score ${h.aptSession.practiceScore.pct}% (<70%)` });
    }
    if (h.progSession && h.progSession.needsRevision) {
      revisionRecommendations.push({ dateKey: h.dateKey, subject: h.progTopic.courseName, topic: h.progTopic.title, reason: 'Marked for revision' });
    }
  }

  // Weekly / Monthly / Yearly Trainer Progress based ONLY on actual completed work
  const last7Keys = new Set(Array.from({ length: 7 }, (_, i) => addDaysYmd(clock.dateKey, -i)));
  const weekLogs = history.filter(h => last7Keys.has(h.dateKey));
  const weekCompletedSessions = weekLogs.reduce((s, h) => s + (h.aptSession && h.aptSession.completedLesson ? 1 : 0) + (h.progSession && h.progSession.completedLesson ? 1 : 0), 0);
  const monthPrefix = clock.dateKey.slice(0, 7);
  const monthLogs = history.filter(h => String(h.dateKey || '').startsWith(monthPrefix));
  const monthCompletedSessions = monthLogs.reduce((s, h) => s + (h.aptSession && h.aptSession.completedLesson ? 1 : 0) + (h.progSession && h.progSession.completedLesson ? 1 : 0), 0);
  const yearPrefix = clock.dateKey.slice(0, 4);
  const yearLogs = history.filter(h => String(h.dateKey || '').startsWith(yearPrefix));
  const yearCompletedSessions = yearLogs.reduce((s, h) => s + (h.aptSession && h.aptSession.completedLesson ? 1 : 0) + (h.progSession && h.progSession.completedLesson ? 1 : 0), 0);

  return {
    ok: true,
    clock,
    config: rawTeacherCfg,
    schedule: [
      { time: '6:00 AM IST', title: 'Morning Availability Check-in', key: 'morning', desc: 'Daily notification asking YES/NO availability for evening study' },
      { time: '7:00 PM – 8:00 PM IST', title: 'Aptitude Learning Session', key: 'aptitude', desc: todayLog.aptTopic.topicName },
      { time: '8:00 PM – 9:00 PM IST', title: 'Break Time (Mandatory Free Hour)', key: 'break', desc: 'Rest & recharge — zero mandatory tasks' },
      { time: '9:00 PM – 10:00 PM IST', title: 'Programming Learning Session', key: 'programming', desc: todayLog.progTopic.title }
    ],
    todayLog,
    aptitudeSession,
    programmingSession,
    pendingTopics,
    postponedTopics,
    completedHistory: completedHistory.slice(0, 30),
    revisionRecommendations: revisionRecommendations.slice(0, 12),
    weeklyProgress: { completedSessions: weekCompletedSessions, targetSessions: 14, pct: Math.min(100, Math.round((weekCompletedSessions / 14) * 100)) },
    monthlyTargets: { month: monthPrefix, completedSessions: monthCompletedSessions, targetSessions: 60, pct: Math.min(100, Math.round((monthCompletedSessions / 60) * 100)) },
    yearlyTargets: { year: yearPrefix, completedSessions: yearCompletedSessions, targetSessions: 365, pct: Math.min(100, Math.round((yearCompletedSessions / 365) * 100)) }
  };
}

function findNextAvailableStudyDate(allTargets, startYmd, maxDailyLoad = 2) {
  for (let offset = 1; offset <= 14; offset++) {
    const cand = addDaysYmd(startYmd, offset);
    const activeOnCand = (allTargets || []).filter(t => t.targetDate === cand && t.status !== 'completed' && t.status !== 'carried_forward');
    if (activeOnCand.length < maxDailyLoad) return cand;
  }
  return addDaysYmd(startYmd, 1);
}

async function handleTeacherRoute(req, reqUrl, res, sendJson, isAdminAuthorized) {
  const pathname = reqUrl.pathname;

  if (pathname === '/api/admin/teacher/config') {
    if (!isAdminAuthorized || !(await isAdminAuthorized(req))) {
      sendJson(res, 401, { ok: false, err: 'Admin authentication required.' });
      return true;
    }
    if (req.method === 'GET') {
      const cfg = (await db.getPortalMeta('teacher_config', { morningHour: 6, aptHour: 19, breakHour: 20, progHour: 21, maxDailyPostponed: 2 }));
      sendJson(res, 200, { ok: true, config: cfg });
      return true;
    }
    if (req.method === 'POST') {
      const body = await readJsonBody(req);
      const nextCfg = {
        morningHour: Math.max(4, Math.min(10, Number(body.morningHour || 6))),
        aptHour: Math.max(17, Math.min(20, Number(body.aptHour || 19))),
        breakHour: 20,
        progHour: Math.max(21, Math.min(23, Number(body.progHour || 21))),
        maxDailyPostponed: Math.max(1, Math.min(5, Number(body.maxDailyPostponed || 2)))
      };
      await db.setPortalMeta('teacher_config', nextCfg);
      sendJson(res, 200, { ok: true, config: nextCfg });
      return true;
    }
  }

  if (!pathname.startsWith('/api/teacher/')) return false;

  const sess = await getAuthSession(req);
  if (!sess) {
    sendJson(res, 401, { ok: false, code: 'AUTH_REQUIRED', err: 'Please sign in to access your Personal Teacher.' });
    return true;
  }
  const email = await resolveOwnerStudentEmail(sess);
  if (!email) {
    sendJson(res, 400, { ok: false, err: 'No student account found.' });
    return true;
  }

  if (req.method === 'GET' && pathname === '/api/teacher/dashboard') {
    const dash = await buildTeacherDashboard(email);
    sendJson(res, 200, dash);
    return true;
  }

  if (req.method === 'POST' && pathname === '/api/teacher/confirm') {
    const body = await readJsonBody(req);
    const clock = getIstClockParts(Date.now());
    const dateKey = /^\d{4}-\d{2}-\d{2}$/.test(String(body.dateKey || '')) ? String(body.dateKey) : clock.dateKey;
    const subjectChoice = ['aptitude', 'programming', 'both'].includes(String(body.subject || 'both')) ? String(body.subject) : 'both';
    const decision = ['yes', 'no'].includes(String(body.decision || '').toLowerCase()) ? String(body.decision).toLowerCase() : null;
    if (!decision) {
      sendJson(res, 400, { ok: false, err: 'Decision must be "yes" or "no".' });
      return true;
    }

    const log = await getOrCreateTodayLog(email, dateKey);
    const allTargets = await db.getStudyTargetsForUser(email);
    const cfg = (await db.getPortalMeta('teacher_config', { maxDailyPostponed: 2 })) || { maxDailyPostponed: 2 };

    const handleSubjectConfirm = async (subj) => {
      const isApt = subj === 'aptitude';
      const topicObj = isApt ? log.aptTopic : log.progTopic;
      const topicLabel = isApt ? topicObj.topicName : topicObj.title;
      const subjName = isApt ? 'Aptitude' : topicObj.courseName;
      const targetId = `trg_trn_${subj}_${dateKey}`;
      const existingTodayTrg = allTargets.find(t => t.id === targetId || (t.targetDate === dateKey && t.subject === subjName && t.title === topicLabel && t.status !== 'carried_forward'));

      if (decision === 'yes') {
        if (isApt) log.aptConfirmStatus = 'yes';
        else log.progConfirmStatus = 'yes';

        if (!existingTodayTrg) {
          await db.upsertStudyTarget({
            id: targetId,
            userEmail: email,
            title: topicLabel,
            subject: subjName,
            trackType: 'placement',
            unitType: isApt ? 'questions' : 'tasks',
            plannedQty: isApt ? 5 : 1,
            completedQty: 0,
            carryForwardQty: 0,
            newPlannedQty: isApt ? 5 : 1,
            startDate: dateKey,
            endDate: dateKey,
            targetDate: dateKey,
            originalDate: dateKey,
            priority: 'high',
            status: 'not_started',
            remarks: `Confirmed 6 AM Teacher Session (${isApt ? '7:00–8:00 PM' : '9:00–10:00 PM'} IST)`
          });
        }
      } else {
        // Decision === NO -> postpone ONLY if not already completed, moving cleanly to next non-overloaded date without duplicates
        const alreadyDone = isApt ? (log.aptSession && log.aptSession.completedLesson) : (log.progSession && log.progSession.completedLesson);
        if (alreadyDone) return;

        if (isApt) log.aptConfirmStatus = 'no';
        else log.progConfirmStatus = 'no';

        const nextDay = findNextAvailableStudyDate(allTargets, dateKey, Number(cfg.maxDailyPostponed || 2));

        // Remove duplicate or move existing active target cleanly
        if (existingTodayTrg) {
          await db.upsertStudyTarget(Object.assign({}, existingTodayTrg, {
            targetDate: nextDay,
            endDate: nextDay,
            startDate: nextDay,
            status: 'not_started',
            remarks: `Postponed from ${dateKey} (original planned date preserved)`
          }));
        } else {
          // Ensure no duplicate postponed entry exists for the same topic
          const dupFuture = allTargets.find(t => t.targetDate === nextDay && t.subject === subjName && t.title === topicLabel && t.status !== 'completed');
          if (!dupFuture) {
            await db.upsertStudyTarget({
              id: `trg_trn_${subj}_${nextDay}`,
              userEmail: email,
              title: topicLabel,
              subject: subjName,
              trackType: 'placement',
              unitType: isApt ? 'questions' : 'tasks',
              plannedQty: isApt ? 5 : 1,
              completedQty: 0,
              carryForwardQty: isApt ? 5 : 1,
              newPlannedQty: 0,
              startDate: nextDay,
              endDate: nextDay,
              targetDate: nextDay,
              originalDate: dateKey,
              priority: 'high',
              status: 'not_started',
              remarks: `Moved from ${dateKey} due to evening unavailability`
            });
          }
        }

        // Queue topic onto nextDay's trainer log
        const nextLog = await getOrCreateTodayLog(email, nextDay);
        if (isApt) nextLog.aptTopic = topicObj;
        else nextLog.progTopic = topicObj;
        await db.saveTrainerDailyLog(email, nextDay, nextLog);

        if (!log.postponedTopics.some(p => p.subject === subjName && p.movedTo === nextDay)) {
          log.postponedTopics.push({ subject: subjName, topic: topicLabel, movedTo: nextDay, at: Date.now() });
        }

        await db.upsertNotificationRow({
          id: 'ntf_pp_' + crypto.randomBytes(4).toString('hex'),
          userEmail: email,
          category: 'plan_update',
          dedupKey: `plan:postpone:${dateKey}:${subj}`,
          title: `Rescheduled ${subjName} to ${nextDay}`,
          body: `"${topicLabel}" moved from ${dateKey} to ${nextDay}. Calendar updated without marking completed.`,
          meta: { subject: subjName, relevantDate: nextDay },
          createdAt: Date.now()
        });
      }
    };

    if (subjectChoice === 'aptitude' || subjectChoice === 'both') await handleSubjectConfirm('aptitude');
    if (subjectChoice === 'programming' || subjectChoice === 'both') await handleSubjectConfirm('programming');
    log.respondedAt = Date.now();
    await db.saveTrainerDailyLog(email, dateKey, log);

    const dash = await buildTeacherDashboard(email);
    sendJson(res, 200, dash);
    return true;
  }

  if (req.method === 'POST' && pathname === '/api/teacher/aptitude/submit') {
    const body = await readJsonBody(req);
    const clock = getIstClockParts(Date.now());
    const dateKey = /^\d{4}-\d{2}-\d{2}$/.test(String(body.dateKey || '')) ? String(body.dateKey) : clock.dateKey;
    const log = await getOrCreateTodayLog(email, dateKey);
    const levelCode = log.aptTopic.levelCode || '1A';
    const allQs = getLevelQuestions(levelCode);
    const ansObj = (body.answers && typeof body.answers === 'object') ? body.answers : {};

    let correctCount = 0;
    const review = [];
    const solvedEntries = [];
    for (const [qId, pickedRaw] of Object.entries(ansObj)) {
      const q = allQs.find(x => x.id === qId);
      if (!q) continue;
      const picked = Number(pickedRaw);
      const ok = Number.isInteger(picked) && picked === q.correctIndex;
      if (ok) correctCount++;
      review.push({
        id: q.id,
        question: q.question,
        picked,
        pickedText: q.options[picked] || 'Unanswered',
        correctIndex: q.correctIndex,
        correctText: q.options[q.correctIndex],
        ok,
        explanation: q.explanation
      });
      solvedEntries.push({ questionKey: q.id, correct: ok });
    }

    if (solvedEntries.length) {
      await db.markTrainerQuestionsSolved(email, `apt:${log.aptTopic.topicId}`, solvedEntries);
    }
    const total = review.length;
    const pct = total ? Math.round((correctCount / total) * 100) : 0;
    const needsRevision = pct < 70;
    log.aptSession.practiceScore = { correct: correctCount, total, pct, at: Date.now() };
    if (needsRevision) log.aptSession.needsRevision = true;
    log.aptSession.lastAttemptAt = Date.now();
    await db.saveTrainerDailyLog(email, dateKey, log);

    // Sync practice qty into today's study target cleanly if exists
    const allTargets = await db.getStudyTargetsForUser(email);
    const trg = allTargets.find(t => t.id === `trg_trn_aptitude_${dateKey}`);
    if (trg) {
      await db.upsertStudyTarget(Object.assign({}, trg, {
        completedQty: Math.min(trg.plannedQty, correctCount),
        status: correctCount >= trg.plannedQty ? 'completed' : (correctCount > 0 ? 'in_progress' : 'not_started')
      }));
    }

    sendJson(res, 200, { ok: true, score: correctCount, total, pct, needsRevision, review, todayLog: log });
    return true;
  }

  if (req.method === 'POST' && pathname === '/api/teacher/programming/submit') {
    const body = await readJsonBody(req);
    const clock = getIstClockParts(Date.now());
    const dateKey = /^\d{4}-\d{2}-\d{2}$/.test(String(body.dateKey || '')) ? String(body.dateKey) : clock.dateKey;
    const log = await getOrCreateTodayLog(email, dateKey);
    const passed = !!body.passed;
    const errorText = String(body.errorText || '').trim().slice(0, 400);

    log.progSession.codingPassed = log.progSession.codingPassed || passed;
    log.progSession.lastError = passed ? '' : errorText;
    log.progSession.lastAttemptAt = Date.now();
    await db.saveTrainerDailyLog(email, dateKey, log);

    sendJson(res, 200, {
      ok: true,
      passed,
      feedback: passed
        ? 'Great job! All sample & edge checks passed.'
        : (errorText || 'Output mismatch — review input reading, loop boundaries, and formatting hints.'),
      todayLog: log
    });
    return true;
  }

  if (req.method === 'POST' && pathname === '/api/teacher/complete') {
    const body = await readJsonBody(req);
    const clock = getIstClockParts(Date.now());
    const dateKey = /^\d{4}-\d{2}-\d{2}$/.test(String(body.dateKey || '')) ? String(body.dateKey) : clock.dateKey;
    const subject = body.subject === 'programming' ? 'programming' : 'aptitude';
    const completedLesson = !!body.completedLesson;
    const understood = !!body.understood;
    const needsRevision = !!body.needsRevision;

    const log = await getOrCreateTodayLog(email, dateKey);
    const sessObj = subject === 'aptitude' ? log.aptSession : log.progSession;
    sessObj.completedLesson = completedLesson;
    sessObj.understood = understood;
    sessObj.needsRevision = needsRevision;
    sessObj.checkedInAt = Date.now();
    await db.saveTrainerDailyLog(email, dateKey, log);

    const allTargets = await db.getStudyTargetsForUser(email);
    const trg = allTargets.find(t => t.id === `trg_trn_${subject}_${dateKey}`);
    if (trg) {
      await db.upsertStudyTarget(Object.assign({}, trg, {
        completedQty: completedLesson ? trg.plannedQty : trg.completedQty,
        status: completedLesson ? 'completed' : (trg.completedQty > 0 ? 'in_progress' : 'not_started'),
        completedDate: completedLesson ? dateKey : ''
      }));
    }

    if (completedLesson) {
      await db.upsertNotificationRow({
        id: 'ntf_trndone_' + crypto.randomBytes(4).toString('hex'),
        userEmail: email,
        category: 'completed',
        dedupKey: `done:trn:${subject}:${dateKey}`,
        title: `Completed Evening Session: ${subject === 'aptitude' ? log.aptTopic.topicName : log.progTopic.title}`,
        body: `Understood: ${understood ? 'Yes' : 'Needs review'} · Revision needed: ${needsRevision ? 'Yes' : 'No'}.`,
        meta: { subject: subject === 'aptitude' ? 'Aptitude' : log.progTopic.courseName, relevantDate: dateKey },
        createdAt: Date.now()
      });
    }

    const dash = await buildTeacherDashboard(email);
    sendJson(res, 200, dash);
    return true;
  }

  return false;
}

module.exports = {
  handleTeacherRoute,
  buildTeacherDashboard,
  getOrCreateTodayLog,
  getIstClockParts
};

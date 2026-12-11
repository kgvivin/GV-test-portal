const mcqA = require('./apt-level-mcq-a');
const mcqB = require('./apt-level-mcq-b');

const LEVEL_BANKS = { ...mcqA, ...mcqB };

const APT_LEVEL_DEFS = [
  {
    code: '1A',
    name: 'LEVEL 1A',
    topics: [
      { id: '1a-ns', name: 'Number System', count: 25 },
      { id: '1a-rp', name: 'Ratio & Proportion', count: 25 }
    ],
    requiredVideos: [
      { key: 'pl:PL1lPSVzW89HZwXdLa2ghwSpyR2nnlzSPh', topicId: '1a-ns', topicName: 'Number System', provider: 'Feel Free to Learn', title: 'Number System (Tamil)' },
      { key: 'vid:Hn2eBHIJW2k', topicId: '1a-ns', topicName: 'Number System', provider: 'CareerRide', title: 'Numbers - Model Questions and Explanations' },
      { key: 'pl:PL1lPSVzW89HaJxwWQwPOanJlAVj2b_W8h', topicId: '1a-rp', topicName: 'Ratio & Proportion', provider: 'Feel Free to Learn', title: 'Ratio and Proportion (Tamil)' },
      { key: 'vid:jfoJBivWlnQ', topicId: '1a-rp', topicName: 'Ratio & Proportion', provider: 'CareerRide', title: 'Ratio and Proportion - Shortcuts & Tricks' }
    ]
  },
  {
    code: '1B',
    name: 'LEVEL 1B',
    topics: [
      { id: '1b-am', name: 'Alligation & Mixtures', count: 25 },
      { id: '1b-pt', name: 'Partnership', count: 25 }
    ],
    requiredVideos: [
      { key: 'pl:PL1lPSVzW89Hay0YzztKPXArTSOD7EJBM9', topicId: '1b-am', topicName: 'Alligation & Mixtures', provider: 'Feel Free to Learn', title: 'Alligation and Mixture (Tamil)' },
      { key: 'vid:OKSJDDAyqP0', topicId: '1b-am', topicName: 'Alligation & Mixtures', provider: 'CareerRide', title: 'Mixture and Alligation - Shortcuts & Tricks' },
      { key: 'vid:hn9TKnr8L_8', topicId: '1b-pt', topicName: 'Partnership', provider: 'CareerRide', title: 'Partnership - Shortcuts & Tricks' }
    ]
  },
  {
    code: '1C',
    name: 'LEVEL 1C',
    topics: [
      { id: '1c-pc', name: 'Percentage', count: 25 },
      { id: '1c-pl', name: 'Profit & Loss', count: 25 }
    ],
    requiredVideos: [
      { key: 'pl:PL1lPSVzW89Hb9OB0BVOKAgya76G1ID5-k', topicId: '1c-pc', topicName: 'Percentage', provider: 'Feel Free to Learn', title: 'PERCENTAGE (Tamil)' },
      { key: 'vid:RWdNhJWwzSs', topicId: '1c-pc', topicName: 'Percentage', provider: 'CareerRide', title: 'Percentage - Shortcuts & Tricks' },
      { key: 'pl:PL1lPSVzW89HZJLYTNvTx2fWfQRlv7K4Sc', topicId: '1c-pl', topicName: 'Profit & Loss', provider: 'Feel Free to Learn', title: 'Profit and Loss (Tamil)' },
      { key: 'vid:T2odvmxqi1I', topicId: '1c-pl', topicName: 'Profit & Loss', provider: 'CareerRide', title: 'Profit and Loss - Shortcuts & Tricks' }
    ]
  },
  {
    code: '1D',
    name: 'LEVEL 1D',
    topics: [
      { id: '1d-tw', name: 'Time & Work', count: 25 },
      { id: '1d-pi', name: 'Pipes & Cisterns', count: 25 }
    ],
    requiredVideos: [
      { key: 'pl:PL1lPSVzW89HbbNNM-EYQDpvuqW0BxkpzB', topicId: '1d-tw', topicName: 'Time & Work', provider: 'Feel Free to Learn', title: 'TIME AND WORK (Tamil)' },
      { key: 'vid:KE7tQf9spPg', topicId: '1d-tw', topicName: 'Time & Work', provider: 'CareerRide', title: 'Time and Work - Shortcuts & Tricks' },
      { key: 'pl:PL1lPSVzW89Hb_KEyB25cPEqsD_wTeLXHc', topicId: '1d-pi', topicName: 'Pipes & Cisterns', provider: 'Feel Free to Learn', title: 'Pipes and Cisterns (Tamil)' },
      { key: 'vid:mBtBD1N7ywQ', topicId: '1d-pi', topicName: 'Pipes & Cisterns', provider: 'CareerRide', title: 'Pipes and Cisterns - Shortcuts & Tricks' }
    ]
  },
  {
    code: '1E',
    name: 'LEVEL 1E',
    topics: [
      { id: '1e-av', name: 'Averages', count: 17 },
      { id: '1e-si', name: 'Simple Interest (SI)', count: 17 },
      { id: '1e-ci', name: 'Compound Interest (CI)', count: 16 }
    ],
    requiredVideos: [
      { key: 'pl:PL1lPSVzW89HZSU-2nTJm47pt8GveJBjAE', topicId: '1e-av', topicName: 'Averages', provider: 'Feel Free to Learn', title: 'AVERAGE (Tamil)' },
      { key: 'vid:rhSxQ4ieAYc', topicId: '1e-av', topicName: 'Averages', provider: 'CareerRide', title: 'Averages - Shortcuts & Tricks' },
      { key: 'pl:PL1lPSVzW89HYTitAcAMUT6UjBWgia1eKn', topicId: '1e-si', topicName: 'Simple Interest (SI)', provider: 'Feel Free to Learn', title: 'Simple Interest (Tamil)' },
      { key: 'vid:jvRq87ZWzIk', topicId: '1e-si', topicName: 'Simple Interest (SI)', provider: 'CareerRide', title: 'Simple Interest - Shortcuts & Tricks' },
      { key: 'pl:PL1lPSVzW89HZIenqeZCBh8hJN60O0xNAm', topicId: '1e-ci', topicName: 'Compound Interest (CI)', provider: 'Feel Free to Learn', title: 'COMPOUND INTEREST (Tamil)' },
      { key: 'vid:PbUZnzncmR4', topicId: '1e-ci', topicName: 'Compound Interest (CI)', provider: 'CareerRide', title: 'Compound Interest - Shortcuts & Tricks' }
    ]
  },
  {
    code: '1F',
    name: 'LEVEL 1F',
    topics: [
      { id: '1f-tsd', name: 'Time, Speed and Distance', count: 17 },
      { id: '1f-tr', name: 'Problems on Trains', count: 17 },
      { id: '1f-bs', name: 'Boats and Streams', count: 16 }
    ],
    requiredVideos: [
      { key: 'pl:PL1lPSVzW89HZGFBi2k5ZeCI0yGezmVPkY', topicId: '1f-tsd', topicName: 'Time, Speed and Distance', provider: 'Feel Free to Learn', title: 'TIME AND DISTANCE (Tamil)' },
      { key: 'vid:jzNxXm5twx4', topicId: '1f-tsd', topicName: 'Time, Speed and Distance', provider: 'CareerRide', title: 'Speed, Distance & Time - Shortcuts & Tricks' },
      { key: 'vid:78b4Jn4rw44', topicId: '1f-tr', topicName: 'Problems on Trains', provider: 'CareerRide', title: 'Problems on Trains - Shortcuts & Tricks' },
      { key: 'pl:PL1lPSVzW89HZ9P7R2fi1U-l7zi2a60yJ3', topicId: '1f-bs', topicName: 'Boats and Streams', provider: 'Feel Free to Learn', title: 'Boats and Streams (Tamil)' },
      { key: 'vid:e7Cb6AWOJ4g', topicId: '1f-bs', topicName: 'Boats and Streams', provider: 'CareerRide', title: 'Boats and Streams in Hindi - Simple Aptitude Tricks' }
    ]
  },
  {
    code: '1G',
    name: 'LEVEL 1G',
    topics: [
      { id: '1g-pm', name: 'Permutation', count: 17 },
      { id: '1g-cb', name: 'Combination', count: 17 },
      { id: '1g-pr', name: 'Probability', count: 16 }
    ],
    requiredVideos: [
      { key: 'pl:PL1lPSVzW89HbCMNZotVw9IkwaWb5yckli', topicId: '1g-pm', topicName: 'Permutation', provider: 'Feel Free to Learn', title: 'PERMUTATION (Tamil)' },
      { key: 'vid:ETiRE7N7pEI', topicId: '1g-pm', topicName: 'Permutation & Combination', provider: 'CareerRide', title: 'Permutation and Combination - Shortcuts & Tricks' },
      { key: 'pl:PL1lPSVzW89Hao59JXdgQTEoRPkJhXFcQQ', topicId: '1g-pr', topicName: 'Probability', provider: 'Feel Free to Learn', title: 'PROBABILITY (Tamil)' },
      { key: 'vid:ximxxERGSUc', topicId: '1g-pr', topicName: 'Probability', provider: 'CareerRide', title: 'Probability - Shortcuts & Tricks' }
    ]
  },
  {
    code: '1H',
    name: 'LEVEL 1H',
    topics: [
      { id: '1h-ag', name: 'Problems on Ages', count: 25 },
      { id: '1h-ca', name: 'Calendar', count: 25 }
    ],
    requiredVideos: [
      { key: 'vid:tJHl73PBnwY', topicId: '1h-ag', topicName: 'Problems on Ages', provider: 'CareerRide', title: 'Problems on Ages - Shortcuts & Tricks' },
      { key: 'pl:PL1lPSVzW89Hbj7dW7FSf30KYzn-dIODzu', topicId: '1h-ca', topicName: 'Calendar', provider: 'Feel Free to Learn', title: 'CALENDAR (Tamil)' },
      { key: 'vid:oxc4G14nyUY', topicId: '1h-ca', topicName: 'Calendar', provider: 'CareerRide', title: 'Calendar - Tricks & Shortcuts' }
    ]
  },
  {
    code: '1I',
    name: 'LEVEL 1I',
    topics: [
      { id: '1i-cl', name: 'Clocks', count: 25 },
      { id: '1i-dr', name: 'Directions / Direction Sense', count: 25 }
    ],
    requiredVideos: [
      { key: 'pl:PL1lPSVzW89HZ_YJcLmHs3Sb7HLRvuDAqr', topicId: '1i-cl', topicName: 'Clocks', provider: 'Feel Free to Learn', title: 'Clock (Tamil)' },
      { key: 'vid:edEvlh0tqzk', topicId: '1i-cl', topicName: 'Clocks', provider: 'CareerRide', title: 'Clocks - Tricks & Shortcuts' },
      { key: 'vid:x0WkptLF6oE', topicId: '1i-dr', topicName: 'Directions / Direction Sense', provider: 'CareerRide', title: 'Direction Sense Test - Tricks & Shortcuts' }
    ]
  },
  {
    code: '1J',
    name: 'LEVEL 1J',
    topics: [
      { id: '1j-hl', name: 'HCF and LCM', count: 25 },
      { id: '1j-pn', name: 'Problems on Numbers', count: 25 }
    ],
    requiredVideos: [
      { key: 'pl:PL1lPSVzW89HZUIV_DTXKNldP3BKNlaEkO', topicId: '1j-hl', topicName: 'HCF and LCM', provider: 'Feel Free to Learn', title: 'LCM and HCF (Tamil)' },
      { key: 'vid:xyyejJYeILM', topicId: '1j-hl', topicName: 'HCF and LCM', provider: 'CareerRide', title: 'HCF and LCM - Shortcuts & Tricks' },
      { key: 'vid:vsBpWgNYjtQ', topicId: '1j-pn', topicName: 'Problems on Numbers', provider: 'CareerRide', title: 'Problems on Numbers - Shortcuts & Tricks' }
    ]
  },
  {
    code: '1K',
    name: 'LEVEL 1K',
    topics: [
      { id: '1k-df', name: 'Decimals and Fractions', count: 25 },
      { id: '1k-sm', name: 'Simplification', count: 25 }
    ],
    requiredVideos: [
      { key: 'vid:tnc9ojITRg4', topicId: '1k-df', topicName: 'Decimals and Fractions', provider: 'CareerRide', title: 'Fractions and Decimals - Shortcuts & Tricks' },
      { key: 'vid:ZuMJFleXmiw', topicId: '1k-sm', topicName: 'Simplification', provider: 'CareerRide', title: 'Simplification - Shortcuts & Tricks' }
    ]
  },
  {
    code: '1L',
    name: 'LEVEL 1L',
    topics: [
      { id: '1l-sq', name: 'Square and Cubic Roots', count: 25 },
      { id: '1l-lg', name: 'Logarithm', count: 25 }
    ],
    requiredVideos: [
      { key: 'vid:_HyhwS8P9KY', topicId: '1l-sq', topicName: 'Square and Cubic Roots', provider: 'CareerRide', title: 'Square & Cube Roots - Shortcuts & Tricks' },
      { key: 'vid:w-7mbazOx6o', topicId: '1l-lg', topicName: 'Logarithm', provider: 'CareerRide', title: 'Logarithms - Shortcuts & Tricks' }
    ]
  },
  {
    code: '1M',
    name: 'LEVEL 1M',
    topics: [
      { id: '1m-ss', name: 'Stocks and Shares', count: 25 },
      { id: '1m-bd', name: "Banker's Discount", count: 25 }
    ],
    requiredVideos: [
      { key: 'vid:nuJ_znWpEmQ', topicId: '1m-ss', topicName: 'Stocks and Shares', provider: 'CareerRide', title: 'Stocks & Shares - Model Questions and Explanations' }
    ]
  },
  {
    code: '1N',
    name: 'LEVEL 1N',
    topics: [
      { id: '1n-ar', name: 'Area', count: 17 },
      { id: '1n-vl', name: 'Volume', count: 17 },
      { id: '1n-sa', name: 'Surface Area / Mensuration', count: 16 }
    ],
    requiredVideos: [
      { key: 'vid:xwqUyOT-cmU', topicId: '1n-ar', topicName: 'Area', provider: 'CareerRide', title: 'Area & Perimeter - Shortcuts & Tricks | Mensuration' },
      { key: 'vid:4O0asrXymfI', topicId: '1n-vl', topicName: 'Volume', provider: 'CareerRide', title: 'Volume - Model Questions & Explanations' },
      { key: 'vid:2rp_-h6PnFo', topicId: '1n-sa', topicName: 'Surface Area / Mensuration', provider: 'CareerRide', title: 'Volume & Surface Area - Shortcuts & Tricks | Mensuration' }
    ]
  }
];

function normalizeLevelCode(raw) {
  return String(raw || '').trim().toUpperCase();
}

function getLevelDef(levelCode) {
  const code = normalizeLevelCode(levelCode);
  return APT_LEVEL_DEFS.find(l => l.code === code) || null;
}

function getLevelQuestions(levelCode) {
  const def = getLevelDef(levelCode);
  if (!def) return [];
  const raw = LEVEL_BANKS[def.code] || [];
  const topicNameMap = {};
  def.topics.forEach(t => { topicNameMap[t.id] = t.name; });
  return raw.map((q, idx) => ({
    id: `${def.code}_${q.topicId}_${idx + 1}`,
    number: idx + 1,
    level: def.code,
    topicId: q.topicId,
    topicName: topicNameMap[q.topicId] || q.topicId,
    question: q.question,
    options: q.options,
    correctIndex: q.correctIndex,
    explanation: q.explanation,
    difficulty: q.difficulty || 'Moderate'
  }));
}

function shuffleArray(arr) {
  const out = arr.slice();
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    const tmp = out[i];
    out[i] = out[j];
    out[j] = tmp;
  }
  return out;
}

function getPublicLevelData(levelCode, randomize = true, explicitOrder = null) {
  const def = getLevelDef(levelCode);
  if (!def) return null;
  const rawQs = getLevelQuestions(def.code);
  let qs;
  if (Array.isArray(explicitOrder) && explicitOrder.length) {
    const byId = new Map(rawQs.map(q => [q.id, q]));
    const ordered = [];
    const used = new Set();
    explicitOrder.forEach(id => {
      const q = byId.get(id);
      if (q && !used.has(id)) {
        used.add(id);
        ordered.push(q);
      }
    });
    rawQs.forEach(q => {
      if (!used.has(q.id)) ordered.push(q);
    });
    qs = ordered;
  } else {
    qs = randomize ? shuffleArray(rawQs) : rawQs;
  }
  return {
    code: def.code,
    name: def.name,
    topics: def.topics,
    totalQuestions: qs.length,
    questions: qs.map((q, idx) => ({
      id: q.id,
      number: idx + 1,
      bankNumber: q.number,
      topicId: q.topicId,
      topicName: q.topicName,
      question: q.question,
      options: q.options
    }))
  };
}

function gradeLevelSubmission(levelCode, answers) {
  const def = getLevelDef(levelCode);
  if (!def) return null;
  const qs = getLevelQuestions(def.code);
  const ansObj = (answers && typeof answers === 'object') ? answers : {};
  let score = 0;
  let attemptedCount = 0;
  const byTopic = {};
  def.topics.forEach(t => {
    byTopic[t.id] = { topicId: t.id, topicName: t.name, score: 0, max: 0 };
  });

  const review = qs.map(q => {
    const hasAns = Object.prototype.hasOwnProperty.call(ansObj, q.id) && ansObj[q.id] !== null && ansObj[q.id] !== undefined && ansObj[q.id] !== '';
    const sel = hasAns ? Number(ansObj[q.id]) : null;
    const isAnswered = Number.isInteger(sel) && sel >= 0 && sel <= 3;
    if (isAnswered) attemptedCount++;
    const isCorrect = isAnswered && sel === q.correctIndex;
    if (isCorrect) score++;
    if (!byTopic[q.topicId]) byTopic[q.topicId] = { topicId: q.topicId, topicName: q.topicName, score: 0, max: 0 };
    byTopic[q.topicId].max++;
    if (isCorrect) byTopic[q.topicId].score++;
    return {
      id: q.id,
      number: q.number,
      topicId: q.topicId,
      selected: isAnswered ? sel : null,
      correctIndex: q.correctIndex,
      isCorrect,
      explanation: q.explanation
    };
  });

  const max = qs.length;
  const passMark = 30;
  const passed = score >= passMark;
  return {
    level: def.code,
    name: def.name,
    score,
    max,
    passMark,
    passed,
    status: passed ? 'PASS' : 'FAIL',
    totalQuestions: max,
    attemptedCount,
    unansweredCount: Math.max(0, max - attemptedCount),
    correctCount: score,
    incorrectCount: Math.max(0, attemptedCount - score),
    pct: max ? Math.round((score / max) * 100) : 0,
    topicBreakdown: Object.values(byTopic),
    review
  };
}

module.exports = {
  APT_LEVEL_DEFS,
  getLevelDef,
  getLevelQuestions,
  getPublicLevelData,
  gradeLevelSubmission
};

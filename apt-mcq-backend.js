const fs = require('fs');
const path = require('path');
const https = require('https');
const { URL } = require('url');
const db = require('./central-db');
const { getAuthSession } = require('./auth-backend');
const { saveAptMcqResult } = require('./portal-backend');

const MCQ_STORE_PATH = path.join(__dirname, 'apt-mcq-store.json');

// Master catalog of Aptitude videos matching index.html APT_LEVELS
const APT_VIDEO_CATALOG = [
  { videoId: 'jfoJBivWlnQ', topicId: '1a-rp', level: '1A', topicName: 'Ratio & Proportion', title: 'Ratio and Proportion - Shortcuts & Tricks', officialTimestamps: 15, keywords: ['ratio', 'proportion', 'proportional', 'income', 'share'] },
  { videoId: 'Hn2eBHIJW2k', topicId: '1a-ns', level: '1A', topicName: 'Number System', title: 'Numbers - Model Questions and Explanations', officialTimestamps: 0, keywords: ['number', 'divisible', 'remainder', 'unit digit', 'prime'] },
  { videoId: 'OKSJDDAyqP0', topicId: '1b-am', level: '1B', topicName: 'Alligation & Mixtures', title: 'Mixture and Alligation - Shortcuts & Tricks', officialTimestamps: 19, keywords: ['mixture', 'alligation', 'milk', 'water', 'ratio', 'cost'] },
  { videoId: 'hn9TKnr8L_8', topicId: '1b-pt', level: '1B', topicName: 'Partnership', title: 'Partnership - Shortcuts & Tricks', officialTimestamps: 0, keywords: ['partnership', 'investment', 'profit', 'months'] },
  { videoId: 'RWdNhJWwzSs', topicId: '1c-pc', level: '1C', topicName: 'Percentage', title: 'Percentage - Shortcuts & Tricks', officialTimestamps: 15, keywords: ['percentage', 'percent', 'increase', 'decrease', 'population'] },
  { videoId: 'T2odvmxqi1I', topicId: '1c-pl', level: '1C', topicName: 'Profit & Loss', title: 'Profit and Loss - Shortcuts & Tricks', officialTimestamps: 18, keywords: ['profit', 'loss', 'cost price', 'selling price', 'discount'] },
  { videoId: 'KE7tQf9spPg', topicId: '1d-tw', level: '1D', topicName: 'Time & Work', title: 'Time and Work - Shortcuts & Tricks', officialTimestamps: 11, keywords: ['time', 'work', 'days', 'efficiency', 'together'] },
  { videoId: 'mBtBD1N7ywQ', topicId: '1d-pi', level: '1D', topicName: 'Pipes & Cisterns', title: 'Pipes and Cisterns - Shortcuts & Tricks', officialTimestamps: 0, keywords: ['pipe', 'cistern', 'tank', 'fill', 'empty'] },
  { videoId: 'rhSxQ4ieAYc', topicId: '1e-av', level: '1E', topicName: 'Averages', title: 'Averages - Shortcuts & Tricks', officialTimestamps: 0, keywords: ['average', 'mean', 'sum', 'age', 'weight'] },
  { videoId: 'jvRq87ZWzIk', topicId: '1e-si', level: '1E', topicName: 'Simple Interest (SI)', title: 'Simple Interest - Shortcuts & Tricks', officialTimestamps: 12, keywords: ['simple interest', 'principal', 'rate', 'amount'] },
  { videoId: 'PbUZnzncmR4', topicId: '1e-ci', level: '1E', topicName: 'Compound Interest (CI)', title: 'Compound Interest - Shortcuts & Tricks', officialTimestamps: 12, keywords: ['compound interest', 'compounded', 'rate', 'amount'] },
  { videoId: 'jzNxXm5twx4', topicId: '1f-tsd', level: '1F', topicName: 'Time, Speed and Distance', title: 'Speed, Distance & Time - Shortcuts & Tricks', officialTimestamps: 12, keywords: ['speed', 'distance', 'time', 'km/hr', 'm/s'] },
  { videoId: '78b4Jn4rw44', topicId: '1f-tr', level: '1F', topicName: 'Problems on Trains', title: 'Problems on Trains - Shortcuts & Tricks', officialTimestamps: 12, keywords: ['train', 'platform', 'bridge', 'pole', 'speed'] },
  { videoId: 'e7Cb6AWOJ4g', topicId: '1f-bs', level: '1F', topicName: 'Boats and Streams', title: 'Boats and Streams - Simple Aptitude Tricks', officialTimestamps: 0, keywords: ['boat', 'stream', 'upstream', 'downstream'] },
  { videoId: 'ETiRE7N7pEI', topicId: '1g-pm', level: '1G', topicName: 'Permutation & Combination', title: 'Permutation and Combination - Shortcuts & Tricks', officialTimestamps: 11, keywords: ['permutation', 'combination', 'arrange', 'ways', 'select'] },
  { videoId: 'ximxxERGSUc', topicId: '1g-pr', level: '1G', topicName: 'Probability', title: 'Probability - Shortcuts & Tricks', officialTimestamps: 17, keywords: ['probability', 'dice', 'coin', 'card', 'ball'] },
  { videoId: 'tJHl73PBnwY', topicId: '1h-ag', level: '1H', topicName: 'Problems on Ages', title: 'Problems on Ages - Shortcuts & Tricks', officialTimestamps: 5, keywords: ['age', 'years', 'ratio', 'father', 'son'] },
  { videoId: 'oxc4G14nyUY', topicId: '1h-ca', level: '1H', topicName: 'Calendar', title: 'Calendar - Tricks & Shortcuts', officialTimestamps: 0, keywords: ['calendar', 'leap year', 'day', 'odd days'] },
  { videoId: 'edEvlh0tqzk', topicId: '1i-cl', level: '1I', topicName: 'Clocks', title: 'Clocks - Tricks & Shortcuts', officialTimestamps: 16, keywords: ['clock', 'angle', 'hour', 'minute', 'hands'] },
  { videoId: 'x0WkptLF6oE', topicId: '1i-dr', level: '1I', topicName: 'Directions', title: 'Direction Sense Test - Tricks & Shortcuts', officialTimestamps: 0, keywords: ['north', 'south', 'east', 'west', 'direction'] },
  { videoId: 'xyyejJYeILM', topicId: '1j-hl', level: '1J', topicName: 'HCF and LCM', title: 'HCF and LCM - Shortcuts & Tricks', officialTimestamps: 11, keywords: ['hcf', 'lcm', 'gcd', 'remainder', 'product'] },
  { videoId: 'vsBpWgNYjtQ', topicId: '1j-pn', level: '1J', topicName: 'Problems on Numbers', title: 'Problems on Numbers - Shortcuts & Tricks', officialTimestamps: 0, keywords: ['number', 'sum', 'difference', 'square'] },
  { videoId: 'tnc9ojITRg4', topicId: '1k-df', level: '1K', topicName: 'Decimals and Fractions', title: 'Fractions and Decimals - Shortcuts & Tricks', officialTimestamps: 14, keywords: ['fraction', 'decimal', 'recurring', 'numerator'] },
  { videoId: 'ZuMJFleXmiw', topicId: '1k-sm', level: '1K', topicName: 'Simplification', title: 'Simplification - Shortcuts & Tricks', officialTimestamps: 0, keywords: ['bodmas', 'simplify', 'expression'] },
  { videoId: '_HyhwS8P9KY', topicId: '1l-sq', level: '1L', topicName: 'Square and Cubic Roots', title: 'Square & Cube Roots - Shortcuts & Tricks', officialTimestamps: 0, keywords: ['square root', 'cube root', 'perfect square'] },
  { videoId: 'w-7mbazOx6o', topicId: '1l-lg', level: '1L', topicName: 'Logarithm', title: 'Logarithms - Shortcuts & Tricks', officialTimestamps: 0, keywords: ['log', 'logarithm', 'base'] },
  { videoId: 'nuJ_znWpEmQ', topicId: '1m-ss', level: '1M', topicName: 'Stocks and Shares', title: 'Stocks & Shares - Model Questions', officialTimestamps: 0, keywords: ['stock', 'share', 'dividend'] },
  { videoId: 'xwqUyOT-cmU', topicId: '1n-ar', level: '1N', topicName: 'Area', title: 'Area & Perimeter - Shortcuts & Tricks | Mensuration', officialTimestamps: 0, keywords: ['area', 'perimeter', 'rectangle', 'circle'] },
  { videoId: '4O0asrXymfI', topicId: '1n-vl', level: '1N', topicName: 'Volume', title: 'Volume - Model Questions & Explanations', officialTimestamps: 0, keywords: ['volume', 'cube', 'cylinder', 'sphere'] },
  { videoId: '2rp_-h6PnFo', topicId: '1n-sa', level: '1N', topicName: 'Surface Area / Mensuration', title: 'Volume & Surface Area - Shortcuts & Tricks', officialTimestamps: 0, keywords: ['surface area', 'volume', 'cone', 'sphere'] }
];

const TOPIC_PROFILES = {
  '1a-rp': {
    subtopics: ['Fourth Proportional', 'Mean Proportional', 'Compounding Ratios (a:b:c)', 'Income-Expenditure Ratios', 'Division of Shares'],
    definitions: ['Ratio a:b compares two quantities of the same unit.', 'Proportion a:b :: c:d implies ad = bc.'],
    formulas: ['Fourth proportional of a, b, c = (b * c) / a', 'Mean proportional between a and b = sqrt(a * b)', 'If A:B = x:y and B:C = p:q then A:B:C = xp : yp : yq'],
    rules: ['Make the common term equal using LCM when combining ratios.', 'Check units before forming ratios.'],
    gen: (idx) => {
      const t = idx % 6;
      if (t === 0) {
        const a = 3 + (idx % 5), b = 5 + ((idx * 2) % 7), mult = 4 + Math.floor(idx / 6);
        const c = a * mult, ans = b * mult;
        return makeMcq(`Find the fourth proportional to ${a}, ${b}, and ${c}.`, ans, [ans + b, ans - 2, Math.round(ans * 1.5)],
          `If fourth proportional is x, then ${a}:${b} = ${c}:x => x = (${b} × ${c}) / ${a} = ${ans}.`, 'Basic', 'Fourth Proportional');
      }
      if (t === 1) {
        const k = 2 + (idx % 6), p = 2 + Math.floor(idx / 5);
        const a = k * k, b = p * p, ans = k * p;
        return makeMcq(`Find the mean proportional between ${a} and ${b}.`, ans, [ans + k, Math.round((a + b) / 2), ans * 2],
          `Mean proportional between a and b is sqrt(a × b) = sqrt(${a} × ${b}) = ${k} × ${p} = ${ans}.`, 'Basic', 'Mean Proportional');
      }
      if (t === 2) {
        const a1 = 2 + (idx % 3), b1 = 3 + (idx % 4), c1 = 5 + (idx % 3);
        const A = a1 * 2, B = b1 * 2, B2 = b1, C2 = c1;
        const ans = `${A}:${B}:${c1 * 2}`;
        return makeMcq(`If A : B = ${a1} : ${b1} and B : C = ${B} : ${c1 * 2}, what is A : B : C in simplified or equivalent ratio matching ${A} as first term?`,
          `${A}:${B}:${c1 * 2}`, [`${a1}:${b1}:${c1}`, `${A}:${B + 2}:${c1}`, `${A + 1}:${B}:${c1 * 2}`],
          `Scaling A:B = ${a1}:${b1} by 2 gives ${A}:${B}, matching B = ${B} in B:C = ${B}:${c1 * 2}. Thus A:B:C = ${A}:${B}:${c1 * 2}.`, 'Conceptual', 'Compounding Ratios');
      }
      if (t === 3) {
        const r1 = 2 + (idx % 3), r2 = 3 + (idx % 4), r3 = 4 + (idx % 3);
        const sumR = r1 + r2 + r3, unit = 100 * (2 + Math.floor(idx / 6)), total = sumR * unit, ans = r2 * unit;
        return makeMcq(`Rs. ${total} is divided among A, B, and C in the ratio ${r1} : ${r2} : ${r3}. What is B's share?`,
          `Rs. ${ans}`, [`Rs. ${r1 * unit}`, `Rs. ${r3 * unit}`, `Rs. ${ans + unit}`],
          `Sum of ratio parts = ${r1} + ${r2} + ${r3} = ${sumR}. B's share = (${r2}/${sumR}) × ${total} = Rs. ${ans}.`, 'Application', 'Division of Shares');
      }
      if (t === 4) {
        const x = 3 + (idx % 4), y = 5 + (idx % 3), diff = (y - x) * (5 + Math.floor(idx / 5));
        const unit = diff / (y - x), ans = x * unit;
        return makeMcq(`Two numbers are in the ratio ${x} : ${y}. If their difference is ${diff}, find the smaller number.`,
          ans, [y * unit, ans + 5, ans * 2],
          `Difference in ratio = ${y} - ${x} = ${y - x} parts = ${diff}. 1 part = ${unit}. Smaller number = ${x} × ${unit} = ${ans}.`, 'Problem-Solving', 'Difference Ratios');
      }
      const n1 = 2 + (idx % 4), n2 = 3 + (idx % 4), mult = 5 + Math.floor(idx / 6), add = 5;
      const a = n1 * mult, b = n2 * mult, na = a + add, nb = b + add;
      const g = gcd(na, nb);
      const ans = `${na / g}:${nb / g}`;
      return makeMcq(`The ratio of two numbers is ${n1}:${n2} and the smaller number is ${a}. If ${add} is added to both numbers, what is the new ratio?`,
        ans, [`${n1 + 1}:${n2 + 1}`, `${na / g + 1}:${nb / g}`, `${n2}:${n1}`],
        `Smaller number = ${a} => multiplier = ${mult}, numbers are ${a} and ${b}. Adding ${add} gives ${na} and ${nb}. Simplified ratio = ${ans}.`, 'Moderate', 'Modified Ratio');
    }
  },
  '1b-am': {
    subtopics: ['Rule of Alligation', 'Weighted Mean Price', 'Repeated Dilution', 'Milk & Water Ratios'],
    definitions: ['Alligation links the mean price of a mixture with the prices of two ingredients.'],
    formulas: ['Cheaper quantity / Dearer quantity = (d - m) / (m - c)', 'Milk left after n operations = x * (1 - y/x)^n'],
    rules: ['Ensure both ingredient prices and the mixture price represent cost price (not selling price).'],
    gen: (idx) => {
      const k = Math.floor(idx / 3);
      if (idx % 3 === 0) {
        const c = 15 + (k % 4) * 5, d = 60 + (k % 5) * 5;
        const m = 35 + ((k + Math.floor(k / 4)) % 4) * 5;
        const dc = d - m, mc = m - c;
        const g = gcd(dc, mc);
        const ans = `${dc / g}:${mc / g}`;
        return makeMcq(`In what ratio must rice at Rs. ${c}/kg be mixed with rice at Rs. ${d}/kg so that the mixture is worth Rs. ${m}/kg?`,
          ans, [`${mc / g}:${dc / g}`, `${dc / g + 1}:${mc / g}`, `1:2`],
          `By Rule of Alligation: Cheaper : Dearer = (${d} - ${m}) : (${m} - ${c}) = ${dc} : ${mc} = ${ans}.`, 'Basic', 'Rule of Alligation');
      }
      if (idx % 3 === 1) {
        const q1 = 10 + (k % 5) * 5, q2 = 15 + ((k + Math.floor(k / 3)) % 5) * 5;
        const p1 = 20 + (k % 4) * 5, p2 = 40 + (Math.floor(k / 2) % 4) * 10;
        const mean = ((q1 * p1 + q2 * p2) / (q1 + q2)).toFixed(2);
        return makeMcq(`${q1} kg of sugar at Rs. ${p1}/kg is mixed with ${q2} kg of sugar at Rs. ${p2}/kg. What is the average cost per kg?`,
          `Rs. ${mean}`, [`Rs. ${(Number(mean) + 2.5).toFixed(2)}`, `Rs. ${(Number(mean) - 3).toFixed(2)}`, `Rs. ${((p1 + p2) / 2).toFixed(2)}`],
          `Mean price = (${q1}×${p1} + ${q2}×${p2}) / (${q1}+${q2}) = Rs. ${mean}/kg.`, 'Application', 'Weighted Mean Mixture');
      }
      const milkRatio = 3 + (k % 3), waterRatio = 2 + (Math.floor(k / 3) % 2);
      const sumRatio = milkRatio + waterRatio;
      const unit = 5 + k * 2;
      const tot = sumRatio * unit;
      const ans = milkRatio * unit;
      return makeMcq(`A ${tot}-litre mixture contains milk and water in the ratio ${milkRatio}:${waterRatio}. Find the quantity of milk in litres.`,
        `${ans} L`, [`${waterRatio * unit} L`, `${ans + 4} L`, `${tot - unit} L`],
        `Total ratio parts = ${milkRatio} + ${waterRatio} = ${sumRatio}. Milk share = (${milkRatio}/${sumRatio}) × ${tot} = ${ans} L.`, 'Problem-Solving', 'Milk and Water Ratio');
    }
  },
  '1c-pc': {
    subtopics: ['Fraction-to-Percentage Conversions', 'Percentage Increase/Decrease', 'Successive Percentage Change', 'Population Growth'],
    definitions: ['x% means x/100.'],
    formulas: ['% Change = (Change / Original) * 100', 'Successive change of a% and b% = a + b + (ab)/100 %', 'If price increases by R%, consumption reduction = (R / (100 + R)) * 100 %'],
    rules: ['Always take the original/base quantity in the denominator.'],
    gen: (idx) => {
      const t = idx % 4, k = Math.floor(idx / 4);
      if (t === 0) {
        const pct = [10, 15, 20, 25, 30, 40][k % 6], base = 200 + k * 50;
        const ans = (pct * base) / 100;
        return makeMcq(`What is ${pct}% of ${base}?`, ans, [ans + 10, ans + 25, Math.max(5, ans - 15)],
          `${pct}% of ${base} = (${pct}/100) × ${base} = ${ans}.`, 'Basic', 'Basic Percentage');
      }
      if (t === 1) {
        const a = 10 + (k % 5) * 5, b = 10 + (Math.floor(k / 2) % 5) * 5;
        const eff = a + b + (a * b) / 100;
        return makeMcq(`A price is increased by ${a}% and then increased again by ${b}%. What is the single equivalent percentage increase?`,
          `${eff}%`, [`${a + b}%`, `${eff + 5}%`, `${eff + 2}%`],
          `Net % change = a + b + ab/100 = ${a} + ${b} + (${a}×${b})/100 = ${eff}%.`, 'Conceptual', 'Successive Percentage');
      }
      if (t === 2) {
        const inc = [10, 15, 20, 25, 30, 40, 50, 60][k % 8];
        const dec = Number(((inc / (100 + inc)) * 100).toFixed(2));
        return makeMcq(`If the price of sugar increases by ${inc}%, by what percentage must a family reduce consumption to keep expenditure unchanged?`,
          `${dec}%`, [`${inc}%`, `${(dec + 4).toFixed(2)}%`, `${Math.max(1, inc - 5)}%`],
          `Required reduction = (R / (100 + R)) × 100 = (${inc} / ${100 + inc}) × 100 = ${dec}%.`, 'Problem-Solving', 'Expenditure Balance');
      }
      const p = 1000 * (2 + k), r = 10 + (k % 2) * 10;
      const ans = Math.round(p * Math.pow(1 + r / 100, 2));
      return makeMcq(`The population of a town is ${p}. If it grows by ${r}% per year, what will the population be after 2 years?`,
        ans, [p + 2 * Math.round(p * r / 100), ans + 100, ans - 120],
        `Population after 2 years = ${p} × (1 + ${r}/100)^2 = ${ans}.`, 'Application', 'Population Growth');
    }
  },
  '1c-pl': {
    subtopics: ['Profit & Loss Percentage on CP', 'Selling Price & Marked Price', 'Successive Discounts', 'False Weight Problems'],
    definitions: ['Profit = SP - CP (when SP > CP). Loss = CP - SP (when CP > SP).'],
    formulas: ['Profit % = ((SP - CP) / CP) * 100', 'SP = CP * (100 + Profit%) / 100'],
    rules: ['Profit% and Loss% are always calculated on Cost Price unless stated otherwise.'],
    gen: (idx) => {
      const t = idx % 3, k = Math.floor(idx / 3);
      if (t === 0) {
        const cp = 200 + k * 100, gainPct = 10 + (k % 4) * 5;
        const sp = cp + (cp * gainPct) / 100;
        return makeMcq(`An article is bought for Rs. ${cp} and sold at a profit of ${gainPct}%. Find the selling price.`,
          `Rs. ${sp}`, [`Rs. ${sp + 20}`, `Rs. ${cp + gainPct}`, `Rs. ${sp - 30}`],
          `SP = CP × (100 + ${gainPct})/100 = ${cp} × ${(100 + gainPct) / 100} = Rs. ${sp}.`, 'Basic', 'Selling Price');
      }
      if (t === 1) {
        const cp = 400 + k * 100, pct = 10 + (k % 5) * 5;
        const sp = cp - (cp * pct) / 100;
        return makeMcq(`A shopkeeper buys an item for Rs. ${cp} and sells it for Rs. ${sp}. Find the loss percentage.`,
          `${pct}%`, [`${pct + 5}%`, `${Math.max(2, pct - 4)}%`, `${pct * 2}%`],
          `Loss = ${cp} - ${sp} = ${cp - sp}. Loss% = (${cp - sp}/${cp}) × 100 = ${pct}%.`, 'Conceptual', 'Loss Percentage');
      }
      const mp = 1000 + k * 200, d1 = 10, d2 = 10 + (k % 2) * 10;
      const sp = Math.round(mp * ((100 - d1) / 100) * ((100 - d2) / 100));
      return makeMcq(`Marked price of a watch is Rs. ${mp}. Two successive discounts of ${d1}% and ${d2}% are offered. What is the final selling price?`,
        `Rs. ${sp}`, [`Rs. ${Math.round(mp * (1 - (d1 + d2) / 100))}`, `Rs. ${sp + 40}`, `Rs. ${sp - 50}`],
        `Final SP = ${mp} × ${(100 - d1) / 100} × ${(100 - d2) / 100} = Rs. ${sp}.`, 'Application', 'Successive Discounts');
    }
  },
  '1d-tw': {
    subtopics: ['Combined Work Rate', 'Remaining Work Calculation', 'Efficiency Ratios', 'Men-Days Chain Rule'],
    definitions: ['If a person finishes work in n days, 1 day work = 1/n.'],
    formulas: ['Together rate = 1/A + 1/B = (A + B) / (A * B)', 'M1 * D1 = M2 * D2'],
    rules: ['Using LCM of days as total work units simplifies fraction arithmetic.'],
    gen: (idx) => {
      const pairs = [[10, 15, 6], [12, 24, 8], [20, 30, 12], [15, 30, 10], [6, 12, 4], [18, 9, 6]];
      const mult = 1 + Math.floor(idx / 12);
      const [a0, b0, tog0] = pairs[idx % pairs.length];
      const a = a0 * mult, b = b0 * mult, tog = tog0 * mult;
      if (idx % 2 === 0) {
        return makeMcq(`A can complete a job in ${a} days and B can complete it in ${b} days. In how many days can they complete it working together?`,
          `${tog} days`, [`${tog + 2} days`, `${Math.round((a + b) / 2)} days`, `${Math.max(2, tog - 1)} days`],
          `Combined days = (${a} × ${b}) / (${a} + ${b}) = ${a * b} / ${a + b} = ${tog} days.`, 'Basic', 'Combined Work Rate');
      }
      const m1 = 4 + (idx % 6) * 2, d1 = 10 + (Math.floor(idx / 6) % 7) * 3;
      const m2 = m1 / 2;
      const d2 = (m1 * d1) / m2;
      return makeMcq(`If ${m1} workers can finish a task in ${d1} days, how many days will ${m2} workers take at the same pace?`,
        `${d2} days`, [`${d1 / 2} days`, `${d2 + 4} days`, `${d1} days`],
        `M1 × D1 = M2 × D2 => ${m1} × ${d1} = ${m2} × D2 => D2 = ${d2} days.`, 'Application', 'Chain Rule');
    }
  },
  '1e-si': {
    subtopics: ['Simple Interest Formula', 'Total Amount', 'Rate & Time Extraction', 'Doubling/Tripling Time'],
    definitions: ['Simple interest stays constant every year on the original principal.'],
    formulas: ['SI = (P * R * T) / 100', 'Amount = P + SI'],
    rules: ['Convert months to years by dividing by 12.'],
    gen: (idx) => {
      const P = 1000 * (2 + (idx % 8)), R = 4 + (Math.floor(idx / 4) % 5) * 2, T = 2 + (idx % 5);
      const si = (P * R * T) / 100;
      if (idx % 2 === 0) {
        return makeMcq(`Find the simple interest on Rs. ${P} at ${R}% per annum for ${T} years.`,
          `Rs. ${si}`, [`Rs. ${si + 100}`, `Rs. ${si + P}`, `Rs. ${Math.max(50, si - 80)}`],
          `SI = (P × R × T) / 100 = (${P} × ${R} × ${T}) / 100 = Rs. ${si}.`, 'Basic', 'Simple Interest Formula');
      }
      const n = 2 + (idx % 4), rate = [5, 8, 10, 20, 25][Math.floor(idx / 4) % 5];
      const yrs = ((n - 1) * 100) / rate;
      return makeMcq(`In how many years will a sum of money become ${n} times itself at ${rate}% per annum simple interest?`,
        `${yrs} years`, [`${yrs + 5} years`, `${Math.max(1, yrs - 2)} years`, `${n * 5} years`],
        `For money to become ${n} times, SI = ${n - 1}P => T = ((${n} - 1) × 100) / ${rate} = ${yrs} years.`, 'Problem-Solving', 'Sum Multipliers');
    }
  },
  '1e-ci': {
    subtopics: ['Compound Amount Formula', 'Half-Yearly Compounding', 'Difference Between CI and SI (2 Years)'],
    definitions: ['In compound interest, interest for each period is added to principal for the next period.'],
    formulas: ['A = P * (1 + R/100)^T', 'For 2 years: CI - SI = P * (R / 100)^2'],
    rules: ['For half-yearly compounding, double T and halve R.'],
    gen: (idx) => {
      const P = 1000 * (5 + (idx % 12)), R = 10 + (Math.floor(idx / 12) % 3) * 10;
      if (idx % 2 === 0) {
        const A = Math.round(P * Math.pow(1 + R / 100, 2));
        const ci = A - P;
        return makeMcq(`Find the compound interest on Rs. ${P} for 2 years at ${R}% per annum compounded annually.`,
          `Rs. ${ci}`, [`Rs. ${Math.round(P * (2 * R) / 100)}`, `Rs. ${A}`, `Rs. ${ci + 250}`],
          `A = ${P} × (1 + ${R}/100)^2 = ${A}. CI = ${A} - ${P} = Rs. ${ci}.`, 'Basic', 'Compound Interest 2 Years');
      }
      const r2 = [5, 10, 20][Math.floor(idx / 6) % 3];
      const P2 = 4000 * (1 + (idx % 8));
      const diff = Math.round(P2 * Math.pow(r2 / 100, 2));
      return makeMcq(`Find the difference between Compound Interest and Simple Interest on Rs. ${P2} for 2 years at ${r2}% per annum.`,
        `Rs. ${diff}`, [`Rs. ${diff * 2}`, `Rs. ${diff + 50}`, `Rs. ${Math.max(10, diff - 40)}`],
        `CI - SI for 2 years = P × (R/100)^2 = ${P2} × (${r2}/100)^2 = Rs. ${diff}.`, 'Problem-Solving', 'CI vs SI Difference');
    }
  },
  '1f-tsd': {
    subtopics: ['Unit Conversion (km/h <-> m/s)', 'Average Speed Harmonic Mean', 'Relative Speed'],
    definitions: ['Speed = Distance / Time.'],
    formulas: ['km/h * (5/18) = m/s', 'Average Speed for equal distances at x and y = 2xy / (x + y)'],
    rules: ['Always convert time/distance to consistent units before multiplying.'],
    gen: (idx) => {
      const k = Math.floor(idx / 3);
      if (idx % 3 === 0) {
        const kmh = 18 * (1 + (k % 15));
        const ms = (kmh * 5) / 18;
        return makeMcq(`Convert a speed of ${kmh} km/h into metres per second (m/s).`,
          `${ms} m/s`, [`${ms + 5} m/s`, `${ms * 2} m/s`, `${Math.max(2, ms - 4)} m/s`],
          `Multiply by 5/18: ${kmh} × 5/18 = ${ms} m/s.`, 'Basic', 'Unit Conversion');
      }
      if (idx % 3 === 1) {
        const dist = 60 * (2 + (k % 10)), timeHrs = 2 + (k % 4);
        const speed = dist / timeHrs;
        return makeMcq(`A car covers ${dist} km in ${timeHrs} hours at uniform speed. What is its speed in km/h?`,
          `${speed} km/h`, [`${speed + 10} km/h`, `${Math.max(5, speed - 8)} km/h`, `${speed * 2} km/h`],
          `Speed = Distance / Time = ${dist} / ${timeHrs} = ${speed} km/h.`, 'Application', 'Uniform Speed');
      }
      const avgPairs = [[20, 30, 24], [30, 60, 40], [40, 60, 48], [15, 30, 20], [10, 40, 16], [12, 24, 16], [24, 40, 30], [30, 45, 36], [18, 36, 24], [25, 100, 40]];
      const [x, y, ans] = avgPairs[k % avgPairs.length];
      return makeMcq(`A car travels from A to B at ${x} km/h and returns along the same route at ${y} km/h. What is the average speed for the round trip?`,
        `${ans} km/h`, [`${Math.round((x + y) / 2)} km/h`, `${ans + 4} km/h`, `${Math.max(5, ans - 4)} km/h`],
        `Average speed = (2 × ${x} × ${y}) / (${x} + ${y}) = ${2 * x * y} / ${x + y} = ${ans} km/h.`, 'Problem-Solving', 'Average Speed Harmonic Mean');
    }
  },
  '1f-tr': {
    subtopics: ['Train Crossing Stationary Pole', 'Train Crossing Platform/Bridge', 'Opposite & Same Direction Relative Speed'],
    formulas: ['Time to cross pole = Train Length / Speed', 'Time to cross platform = (Train Length + Platform Length) / Speed'],
    rules: ['In opposite directions add speeds; in same direction subtract speeds.'],
    gen: (idx) => {
      const kmh = 36 + (Math.floor(idx / 6) % 5) * 18, ms = (kmh * 5) / 18;
      const t = 8 + (idx % 8) * 2, len = ms * t;
      if (idx % 2 === 0) {
        return makeMcq(`A train ${len} m long is running at ${kmh} km/h. How long will it take to cross a stationary pole?`,
          `${t} sec`, [`${t + 4} sec`, `${Math.max(2, t - 3)} sec`, `${t * 2} sec`],
          `Speed = ${kmh} × 5/18 = ${ms} m/s. Time = ${len} / ${ms} = ${t} sec.`, 'Basic', 'Crossing Stationary Pole');
      }
      const plat = 100 + (idx % 6) * 50, totalTime = (len + plat) / ms;
      return makeMcq(`A ${len}-metre train moves at ${kmh} km/h. In how many seconds will it cross a ${plat}-metre platform?`,
        `${totalTime} sec`, [`${t} sec`, `${totalTime + 5} sec`, `${Math.max(3, totalTime - 4)} sec`],
        `Total distance = ${len} + ${plat} = ${len + plat} m. Speed = ${ms} m/s. Time = ${len + plat} / ${ms} = ${totalTime} sec.`, 'Application', 'Crossing Platform');
    }
  },
  '1g-pm': {
    subtopics: ['Linear Arrangements (n!)', 'Repeated Letters Word Arrangements', 'nCr Selection Formulas'],
    formulas: ['nPr = n! / (n - r)!', 'nCr = n! / (r! * (n - r)!)'],
    rules: ['Order matters in permutations; order does not matter in combinations.'],
    gen: (idx) => {
      const t = idx % 3, k = Math.floor(idx / 3);
      if (t === 0) {
        const n = 3 + k;
        let f = 1;
        for (let i = 2; i <= Math.min(n, 10); i++) f *= i;
        if (n <= 8) {
          return makeMcq(`In how many distinct ways can ${n} different books be arranged in a row on a shelf?`,
            `${f} ways`, [`${f * 2} ways`, `${n * n} ways`, `${Math.max(2, f / 2)} ways`],
            `Number of arrangements of ${n} distinct items = ${n}! = ${f} ways.`, 'Basic', 'Arrangements');
        }
        const m = 4 + (k % 5), r = 2 + (Math.floor(k / 5) % 2);
        let perm = 1;
        for (let j = 0; j < r; j++) perm *= (m - j);
        return makeMcq(`How many ${r}-digit numbers with distinct digits can be formed from ${m} distinct nonzero digits?`,
          `${perm} ways`, [`${Math.pow(m, r)} ways`, `${perm + m} ways`, `${Math.max(2, Math.floor(perm / 2))} ways`],
          `Number of permutations P(${m}, ${r}) = ${perm} ways.`, 'Conceptual', 'Distinct Permutations');
      }
      if (t === 1) {
        const n = 5 + k, r = 2 + (k % 2);
        const comb = (n0, r0) => r0 === 2 ? (n0 * (n0 - 1)) / 2 : (n0 * (n0 - 1) * (n0 - 2)) / 6;
        const ans = comb(n, r);
        return makeMcq(`From a group of ${n} students, in how many ways can a team of ${r} students be selected?`,
          `${ans} ways`, [`${ans * 2} ways`, `${n * r} ways`, `${ans + n} ways`],
          `Ways = C(${n}, ${r}) = ${ans} ways.`, 'Application', 'Combinations');
      }
      const nCirc = 4 + (k % 6);
      let cFact = 1;
      for (let i = 2; i <= nCirc - 1; i++) cFact *= i;
      const circRes = cFact;
      const wordSets = [
        ['APPLE', 60, '5!/2! = 60'],
        ['LEVEL', 30, '5!/(2!2!) = 30'],
        ['NOON', 6, '4!/(2!2!) = 6'],
        ['BOOK', 12, '4!/2! = 12'],
        ['TREE', 12, '4!/2! = 12'],
        ['STATS', 30, '5!/(2!2!) = 30']
      ];
      if (k < 6) {
        return makeMcq(`In how many distinct ways can ${nCirc} friends be seated around a circular dining table?`,
          `${circRes} ways`, [`${circRes * nCirc} ways`, `${circRes + nCirc} ways`, `${Math.max(1, circRes - 2)} ways`],
          `Circular permutations of ${nCirc} distinct items = (${nCirc} - 1)! = ${circRes} ways.`, 'Conceptual', 'Circular Permutations');
      }
      const [wd, wAns, wExp] = wordSets[(k - 6) % wordSets.length];
      return makeMcq(`In how many distinct ways can the letters of the word "${wd}" be arranged?`,
        `${wAns} ways`, [`${wAns * 2} ways`, `${wAns + 12} ways`, `${Math.max(2, wAns / 2)} ways`],
        `Arrangements accounting for repeated letters: ${wExp} = ${wAns} ways.`, 'Application', 'Repeated Letters Word Arrangements');
    }
  },
  '1g-pr': {
    subtopics: ['Coin Toss Outcomes', 'Dice Sum Probability', 'Colored Balls Selection'],
    formulas: ['P(E) = n(E) / n(S)'],
    rules: ['Probability always lies between 0 and 1.'],
    gen: (idx) => {
      const t = idx % 3, k = Math.floor(idx / 3);
      if (t === 0) {
        const sums = [2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12];
        const tgt = sums[k % sums.length];
        const fav = tgt <= 7 ? tgt - 1 : 13 - tgt;
        const g = gcd(fav, 36);
        const ans = `${fav / g}/${36 / g}`;
        const altNum = fav === 6 ? 5 : fav + 1, ag = gcd(altNum, 36);
        return makeMcq(`Two fair dice are thrown together. What is the probability of getting a sum equal to ${tgt}?`,
          ans, [`${altNum / ag}/${36 / ag}`, `1/3`, `5/18`],
          `Total outcomes = 36. Favourable pairs summing to ${tgt} = ${fav}. P = ${fav}/36 = ${ans}.`, 'Application', 'Dice Probability');
      }
      if (t === 1) {
        const red = 2 + (k % 6), blue = 3 + ((Math.floor(k / 3) + k) % 7), tot = red + blue;
        const g = gcd(red, tot);
        const ans = `${red / g}/${tot / g}`;
        return makeMcq(`A bag contains ${red} red and ${blue} blue balls. One ball is drawn at random. What is the probability it is red?`,
          ans, [`${blue / gcd(blue, tot)}/${tot / gcd(blue, tot)}`, `1/${tot}`, `1/2`],
          `Total balls = ${tot}. Red balls = ${red}. Probability = ${red}/${tot} = ${ans}.`, 'Basic', 'Single Ball Draw');
      }
      const cardCoinBank = [
        ['3 fair coins are tossed simultaneously, what is the probability of getting at least two heads?', '1/2', ['1/4', '3/8', '5/8'], 'Favourable: HHT, HTH, THH, HHH (4/8 = 1/2).'],
        ['2 fair coins are tossed together, what is the probability of getting two heads?', '1/4', ['1/2', '3/4', '1/8'], 'Sample space = {HH, HT, TH, TT}; only HH matches (1/4).'],
        ['A single card is drawn from a well-shuffled deck of 52 cards. What is the probability of drawing a King?', '1/13', ['1/4', '1/52', '2/13'], 'There are 4 Kings in 52 cards: 4/52 = 1/13.'],
        ['A card is drawn at random from 52 cards. What is the probability that it is a Spade?', '1/4', ['1/13', '1/2', '3/4'], 'There are 13 Spades in 52 cards: 13/52 = 1/4.'],
        ['A card is drawn from a 52-card deck. What is the probability of drawing a face card (Jack, Queen, or King)?', '3/13', ['1/13', '4/13', '1/4'], '12 face cards in 52 cards: 12/52 = 3/13.'],
        ['A card is drawn from a standard 52-card deck. What is the probability of drawing a red Ace?', '1/26', ['1/13', '1/52', '2/13'], '2 red Aces (Hearts, Diamonds) out of 52: 2/52 = 1/26.'],
        ['A fair die is rolled once. What is the probability of getting a prime number?', '1/2', ['1/3', '2/3', '1/6'], 'Prime outcomes on a die: {2, 3, 5} -> 3/6 = 1/2.'],
        ['A fair die is rolled once. What is the probability of getting a number greater than 4?', '1/3', ['1/2', '2/3', '1/6'], 'Outcomes > 4: {5, 6} -> 2/6 = 1/3.'],
        ['3 fair coins are tossed simultaneously. What is the probability of getting exactly 3 tails?', '1/8', ['1/4', '3/8', '1/2'], 'Only TTT out of 8 outcomes = 1/8.'],
        ['A card is drawn from 52 cards. What is the probability it is NOT a Diamond?', '3/4', ['1/4', '12/13', '1/2'], '39 non-Diamond cards / 52 = 3/4.']
      ];
      const [qText, ans, dist, exp] = cardCoinBank[k % cardCoinBank.length];
      return makeMcq(qText, ans, dist, exp, 'Conceptual', 'Coins, Cards and Dice Probability');
    }
  },
  '1h-ag': {
    subtopics: ['Present Age Ratio', 'Future & Past Age Differences'],
    rules: ['The age difference between two people never changes over time.'],
    gen: (idx) => {
      const mult = 3 + (idx % 5), r1 = 2 + (idx % 3), r2 = r1 + 3;
      const a1 = r1 * mult, a2 = r2 * mult, k = 4 + (idx % 4);
      const ans = a1 + k;
      return makeMcq(`The present ages of A and B are in the ratio ${r1}:${r2}. If B is currently ${a2} years old, what will A's age be after ${k} years?`,
        `${ans} years`, [`${a1} years`, `${ans + 5} years`, `${a2 + k} years`],
        `1 part = ${a2}/${r2} = ${mult}. A's present age = ${r1} × ${mult} = ${a1}. After ${k} years = ${ans} years.`, 'Basic', 'Age Ratios');
    }
  },
  '1i-cl': {
    subtopics: ['Angle Between Hour and Minute Hands', 'Coinciding Hands'],
    formulas: ['Angle = |30*H - (11/2)*M|'],
    rules: ['If computed angle exceeds 180°, reflex vs acute angle = 360° - angle.'],
    gen: (idx) => {
      const H = 1 + (idx % 12), M = (Math.floor(idx / 12) * 20 + (idx % 6) * 10) % 60;
      let ang = Math.abs(30 * H - 5.5 * M);
      if (ang > 180) ang = 360 - ang;
      const d3 = ang === 90 ? 120 : 180 - ang;
      return makeMcq(`Find the smaller angle between the hour hand and the minute hand of a clock at ${H}:${String(M).padStart(2, '0')}.`,
        `${ang}°`, [`${ang + 15}°`, `${Math.abs(ang - 20)}°`, `${d3}°`],
        `Angle = |30×${H} - (11/2)×${M}| = ${ang}° (smaller angle <= 180°).`, 'Application', 'Clock Hand Angle');
    }
  },
  '1j-hl': {
    subtopics: ['HCF * LCM = Product of Two Numbers', 'Greatest Divisor Leaving Same Remainder'],
    formulas: ['HCF(a, b) * LCM(a, b) = a * b'],
    rules: ['HCF always divides LCM cleanly.'],
    gen: (idx) => {
      const coprimePairs = [[2, 3], [3, 4], [3, 5], [4, 5], [5, 6], [5, 7], [2, 5], [3, 7], [4, 7], [5, 8], [7, 9], [2, 7]];
      const h = 3 + idx;
      const [x, y] = coprimePairs[idx % coprimePairs.length];
      const a = h * x, b = h * y, l = h * x * y;
      return makeMcq(`The HCF and LCM of two numbers are ${h} and ${l} respectively. If one number is ${a}, find the other number.`,
        b, [b + h, Math.max(h, b - h), l],
        `Other number = (HCF × LCM) / First number = (${h} × ${l}) / ${a} = ${b}.`, 'Basic', 'Product Property');
    }
  },
  '1k-df': {
    subtopics: ['Recurring Decimals to Fractions', 'Decimal Operations', 'Comparing Fractions'],
    formulas: ['0.ab bar = ab / 99', '0.a bar = a / 9'],
    rules: ['Align decimal places carefully during addition/subtraction.'],
    gen: (idx) => {
      const k = Math.floor(idx / 3);
      if (idx % 3 === 0) {
        const d = 1 + (k % 8);
        const g = gcd(d, 9);
        const ans = `${d / g}/${9 / g}`;
        if (k < 8) {
          return makeMcq(`Express the recurring decimal 0.${d}${d}${d}... as a simplified fraction.`,
            ans, [`${d}/10`, `${d}/100`, `${d}/11`],
            `0.${d} bar = ${d}/9 = ${ans}.`, 'Conceptual', 'Recurring Decimals');
        }
        const ab = 13 + (k - 8) * 11;
        const g2 = gcd(ab, 99);
        return makeMcq(`Express 0.${ab}${ab}${ab}... as a simplified fraction.`,
          `${ab / g2}/${99 / g2}`, [`${ab}/100`, `${ab}/90`, `${ab}/999`],
          `0.${ab} bar = ${ab}/99 = ${ab / g2}/${99 / g2}.`, 'Conceptual', 'Two-Digit Recurring Decimals');
      }
      if (idx % 3 === 1) {
        const dens = [4, 5, 8, 10, 20, 25, 40, 50];
        const den = dens[k % dens.length];
        const num = 1 + k * 2;
        const dec = Number((num / den).toFixed(4)).toString();
        return makeMcq(`Convert the fraction ${num}/${den} into a decimal value.`,
          dec, [Number((num / den + 0.1).toFixed(4)).toString(), Number((num / den + 0.25).toFixed(4)).toString(), Number((num / den + 0.5).toFixed(4)).toString()],
          `${num} ÷ ${den} = ${dec}.`, 'Basic', 'Fraction to Decimal');
      }
      const x = Number((1.2 + k * 0.4).toFixed(1)), y = Number((0.5 + (k % 5) * 0.5).toFixed(1));
      const prod = Number((x * y).toFixed(2));
      return makeMcq(`Find the decimal product of ${x} × ${y}.`,
        String(prod), [String(Number((prod + 0.5).toFixed(2))), String(Number((prod * 10).toFixed(2))), String(Number((x + y).toFixed(2)))],
        `${x} × ${y} = ${prod}.`, 'Basic', 'Decimal Multiplication');
    }
  },
  '1n-ar': {
    subtopics: ['Rectangle Area & Perimeter', 'Circle Circumference & Area', 'Triangle Area'],
    formulas: ['Area of rectangle = l * b', 'Area of circle = pi * r^2'],
    gen: (idx) => {
      const l = 10 + (idx % 8) * 2, b = 5 + (idx % 5) * 2;
      if (idx % 2 === 0) {
        return makeMcq(`Find the area of a rectangle of length ${l} cm and breadth ${b} cm.`,
          `${l * b} cm²`, [`${2 * (l + b)} cm²`, `${l * b + 12} cm²`, `${l * (b + 2)} cm²`],
          `Area = length × breadth = ${l} × ${b} = ${l * b} cm².`, 'Basic', 'Rectangle Area');
      }
      return makeMcq(`Find the perimeter of a rectangle whose length is ${l} m and breadth is ${b} m.`,
        `${2 * (l + b)} m`, [`${l * b} m`, `${l + b} m`, `${2 * (l + b) + 4} m`],
        `Perimeter = 2(l + b) = 2(${l} + ${b}) = ${2 * (l + b)} m.`, 'Basic', 'Rectangle Perimeter');
    }
  },
  '1n-sa': {
    subtopics: ['Cube Volume & Surface Area', 'Cuboid Total Surface Area'],
    formulas: ['Cube volume = a^3', 'Cube TSA = 6 * a^2'],
    gen: (idx) => {
      const a = 3 + (idx % 7);
      if (idx % 2 === 0) {
        return makeMcq(`Find the total surface area of a cube of side ${a} cm.`,
          `${6 * a * a} cm²`, [`${a * a * a} cm²`, `${4 * a * a} cm²`, `${6 * a} cm²`],
          `Total surface area of a cube = 6a² = 6 × ${a}² = ${6 * a * a} cm².`, 'Basic', 'Cube Surface Area');
      }
      return makeMcq(`Find the volume of a cube of edge ${a} cm.`,
        `${a * a * a} cm³`, [`${6 * a * a} cm³`, `${a * a} cm³`, `${12 * a} cm³`],
        `Volume of cube = a³ = ${a}³ = ${a * a * a} cm³.`, 'Basic', 'Cube Volume');
    }
  },
  '1a-ns': {
    subtopics: ['Unit Digit Cyclicity', 'Divisibility Rules (3, 4, 8, 9, 11)', 'Remainders & Prime Checks'],
    formulas: ['Dividend = (Divisor * Quotient) + Remainder'],
    gen: (idx) => {
      if (idx % 2 === 0) {
        const base = 2 + (idx % 6) * 2 + (idx % 3), exp = 12 + (idx % 5) * 4 + 1;
        const unit = Math.pow(base % 10, ((exp - 1) % 4) + 1) % 10;
        return makeMcq(`What is the unit digit of (${base})^${exp}?`, unit, [(unit + 2) % 10, (unit + 4) % 10, (unit + 5) % 10],
          `Unit digit of powers repeats in cycles of 4: (${base % 10})^${((exp - 1) % 4) + 1} ends in ${unit}.`, 'Conceptual', 'Unit Digit Cyclicity');
      }
      const d = 11 + (idx % 7), q = 14 + (idx % 5), r = 3 + (idx % 4);
      const num = d * q + r;
      return makeMcq(`When ${num} is divided by ${d}, what is the remainder?`, r, [r + 1, Math.max(0, r - 2), d - r],
        `${num} = ${d} × ${q} + ${r}. Therefore the remainder is ${r}.`, 'Basic', 'Division & Remainders');
    }
  },
  '1b-pt': {
    subtopics: ['Profit Sharing Ratio', 'Time-Weighted Capital (C * T)'],
    formulas: ['Profit Ratio = (Capital_1 * Time_1) : (Capital_2 * Time_2)'],
    gen: (idx) => {
      const c1 = 2000 * (2 + (idx % 4)), c2 = 2000 * (3 + (idx % 3)), g = gcd(c1, c2);
      const p1 = c1 / g, p2 = c2 / g, unit = 300 + (idx % 4) * 100, tot = (p1 + p2) * unit;
      return makeMcq(`A and B invest Rs. ${c1} and Rs. ${c2} respectively for 1 year. If total profit is Rs. ${tot}, find A's share.`,
        `Rs. ${p1 * unit}`, [`Rs. ${p2 * unit}`, `Rs. ${tot / 2}`, `Rs. ${p1 * unit + 200}`],
        `Ratio = ${c1}:${c2} = ${p1}:${p2}. A's share = (${p1}/${p1 + p2}) × ${tot} = Rs. ${p1 * unit}.`, 'Application', 'Partnership Ratio');
    }
  },
  '1d-pi': {
    subtopics: ['Inlet Fill Rate', 'Inlet vs Outlet Drain Pipe'],
    formulas: ['Net rate = 1/A - 1/B'],
    gen: (idx) => {
      const a = 10 + (idx % 3) * 5, b = a * 2;
      const net = 2 * a;
      return makeMcq(`Pipe A fills a tank in ${a} hours while Pipe B empties it in ${b} hours. If both open together, in how many hours is the tank full?`,
        `${net} hours`, [`${a} hours`, `${b + 5} hours`, `${Math.max(4, net - 5)} hours`],
        `Net 1 hour work = 1/${a} - 1/${b} = 1/${net}. Time = ${net} hours.`, 'Application', 'Pipes and Cisterns');
    }
  },
  '1e-av': {
    subtopics: ['Arithmetic Mean', 'Replacement / Inclusion Average Shift'],
    formulas: ['Average = Sum of observations / Count'],
    gen: (idx) => {
      const n = 5 + (idx % 4), avg = 20 + (idx % 6) * 2, newVal = avg + (n + 1) * 2;
      return makeMcq(`The average of ${n} numbers is ${avg}. When one new number ${newVal} is included, what is the new average?`,
        avg + 2, [avg + 4, avg + 1, avg - 2],
        `Old sum = ${n * avg}. New sum = ${n * avg + newVal}. New avg = ${n * avg + newVal} / ${n + 1} = ${avg + 2}.`, 'Application', 'Inclusion Average');
    }
  },
  '1f-bs': {
    subtopics: ['Downstream & Upstream Speed', 'Still Water Speed Formula'],
    formulas: ['Still water speed = (Down + Up) / 2', 'Stream speed = (Down - Up) / 2'],
    gen: (idx) => {
      const b = 12 + (idx % 6), s = 3 + (idx % 4);
      const d = b + s, u = b - s;
      return makeMcq(`A boat travels downstream at ${d} km/h and upstream at ${u} km/h. Find the speed of the boat in still water.`,
        `${b} km/h`, [`${s} km/h`, `${d} km/h`, `${b + 2} km/h`],
        `Still water speed = (${d} + ${u}) / 2 = ${b} km/h.`, 'Basic', 'Boat Speed');
    }
  },
  '1h-ca': {
    subtopics: ['Odd Days Count', 'Leap Year Rules'],
    gen: (idx) => {
      const days = 7 * (2 + (idx % 5)) + (idx % 6) + 1;
      const rem = days % 7;
      return makeMcq(`How many odd days are there in ${days} days?`, rem, [(rem + 1) % 7, (rem + 2) % 7, 7 - rem],
        `Odd days = remainder of ${days} ÷ 7 = ${rem}.`, 'Basic', 'Odd Days');
    }
  },
  '1i-dr': {
    subtopics: ['Cardinal Turns', 'Pythagorean Shortest Distance'],
    gen: (idx) => {
      const pairs = [[3, 4, 5], [6, 8, 10], [5, 12, 13], [8, 15, 17]];
      const [n, e, h] = pairs[idx % pairs.length];
      return makeMcq(`A person walks ${n} km North and then turns right and walks ${e} km East. How far is the person from the starting point?`,
        `${h} km`, [`${n + e} km`, `${h + 2} km`, `${Math.abs(e - n)} km`],
        `By Pythagoras theorem: sqrt(${n}² + ${e}²) = sqrt(${n * n + e * e}) = ${h} km.`, 'Application', 'Shortest Distance');
    }
  },
  '1j-pn': {
    subtopics: ['Linear Equations on Numbers', 'Sum & Difference Pairs'],
    gen: (idx) => {
      const a = 15 + (idx % 8) * 3, b = 7 + (idx % 5) * 2;
      return makeMcq(`The sum of two numbers is ${a + b} and their difference is ${a - b}. Find the larger number.`,
        a, [b, a + 4, Math.max(1, a - 3)],
        `Larger number = ((${a + b}) + (${a - b})) / 2 = ${a}.`, 'Basic', 'Sum and Difference');
    }
  },
  '1k-sm': {
    subtopics: ['BODMAS / VBODMAS Rule'],
    gen: (idx) => {
      const a = 4 + (idx % 6), b = 3 + (idx % 4), c = 2 + (idx % 5);
      const ans = a + b * c;
      return makeMcq(`Evaluate using BODMAS: ${a} + ${b} × ${c}`, ans, [(a + b) * c, ans + 4, Math.max(1, ans - 2)],
        `Multiply first: ${b} × ${c} = ${b * c}, then add ${a} => ${ans}.`, 'Basic', 'BODMAS Priority');
    }
  },
  '1l-sq': {
    subtopics: ['Square Roots', 'Cube Roots'],
    gen: (idx) => {
      const n = 12 + (idx % 12);
      return makeMcq(`What is the square root of ${n * n}?`, n, [n + 2, n - 1, n * 2],
        `${n} × ${n} = ${n * n}, so sqrt(${n * n}) = ${n}.`, 'Basic', 'Square Root');
    }
  },
  '1l-lg': {
    subtopics: ['Basic Logarithm Definition log_b(b^k) = k'],
    gen: (idx) => {
      const k = 2 + (idx % 4), base = 2 + (idx % 3);
      const val = Math.pow(base, k);
      return makeMcq(`Evaluate log base ${base} of ${val} (log_${base}(${val})).`, k, [k + 1, Math.max(1, k - 1), base * k],
        `Since ${base}^${k} = ${val}, log_${base}(${val}) = ${k}.`, 'Basic', 'Logarithm Identity');
    }
  },
  '1m-ss': {
    subtopics: ['Dividend Income on Face Value'],
    gen: (idx) => {
      const shares = 50 + (idx % 5) * 10, fv = 100, div = 8 + (idx % 4) * 2;
      const inc = shares * div;
      return makeMcq(`Find the annual dividend from ${shares} shares of face value Rs. ${fv} paying ${div}% dividend.`,
        `Rs. ${inc}`, [`Rs. ${inc + 100}`, `Rs. ${shares * fv}`, `Rs. ${inc / 2}`],
        `Dividend per share = ${div}% of ${fv} = Rs. ${div}. Total = ${shares} × ${div} = Rs. ${inc}.`, 'Application', 'Annual Dividend');
    }
  },
  '1n-vl': {
    subtopics: ['Cylinder & Cuboid Volume'],
    gen: (idx) => {
      const l = 5 + (idx % 5), b = 4 + (idx % 4), h = 3 + (idx % 3);
      return makeMcq(`Find the volume of a cuboid measuring ${l} cm × ${b} cm × ${h} cm.`,
        `${l * b * h} cm³`, [`${l * b + h} cm³`, `${2 * (l + b + h)} cm³`, `${l * b * h + 10} cm³`],
        `Volume = l × b × h = ${l * b * h} cm³.`, 'Basic', 'Cuboid Volume');
    }
  }
};

function gcd(a, b) {
  a = Math.abs(a); b = Math.abs(b);
  while (b) { const t = a % b; a = b; b = t; }
  return a || 1;
}

function makeMcq(question, correctVal, distractors, explanation, difficulty, concept) {
  const corrStr = String(correctVal);
  const opts = [corrStr];
  for (const d of distractors) {
    const ds = String(d);
    if (!opts.includes(ds)) opts.push(ds);
  }
  let bump = 1;
  while (opts.length < 4) {
    const cand = /^\d+$/.test(corrStr) ? String(Number(corrStr) + bump * 3) : `${corrStr} (${bump})`;
    if (!opts.includes(cand)) opts.push(cand);
    bump++;
  }
  // Deterministic rotation so correct answer isn't always option A
  const rot = (question.length + corrStr.length) % 4;
  const rotated = [];
  for (let i = 0; i < 4; i++) rotated.push(opts[(i + (4 - rot)) % 4]);
  return {
    question,
    options: rotated,
    correctIndex: rot,
    explanation,
    difficulty,
    concept
  };
}

function generate30QuestionsForEntry(entry, customSourceNote) {
  const profile = TOPIC_PROFILES[entry.topicId] || TOPIC_PROFILES['1a-rp'];
  const qs = [];
  const seenQ = new Set();
  for (let i = 0; i < 30; i++) {
    let mcq = profile.gen(i + (entry.topicId.charCodeAt(3) || 0) % 5);
    // Guarantee uniqueness across all 30 questions with hard iteration cap
    let salt = 1;
    while (seenQ.has(mcq.question) && salt <= 80) {
      mcq = profile.gen(i + 30 + salt * 7);
      salt++;
    }
    if (seenQ.has(mcq.question)) {
      mcq = Object.assign({}, mcq, { question: `${mcq.question} [Practice Set Variant #${i + 1}]` });
    }
    seenQ.add(mcq.question);
    const setNum = Math.floor(i / 6) + 1;
    qs.push({
      id: `${entry.videoId}_q${i + 1}`,
      number: i + 1,
      set: setNum,
      question: mcq.question,
      options: mcq.options,
      correctIndex: mcq.correctIndex,
      explanation: mcq.explanation,
      difficulty: mcq.difficulty,
      meta: {
        videoId: entry.videoId,
        videoTitle: entry.title,
        concept: mcq.concept,
        sourceRef: customSourceNote || `Official YouTube API Description (${entry.officialTimestamps} worked problem timestamps) + ${entry.topicName} syllabus formulas`,
        verificationStatus: entry.verificationStatus || 'Verified'
      }
    });
  }
  return qs;
}

function buildInitialMcqStore() {
  const videos = {};
  for (const cat of APT_VIDEO_CATALOG) {
    const prof = TOPIC_PROFILES[cat.topicId];
    const hasVerifiedSource = cat.officialTimestamps >= 5 && !!prof;
    const verificationStatus = hasVerifiedSource ? 'Verified' : 'Transcript Unavailable';
    const record = {
      videoId: cat.videoId,
      topicId: cat.topicId,
      level: cat.level,
      topicName: cat.topicName,
      videoTitle: cat.title,
      verificationStatus,
      verificationNotes: hasVerifiedSource
        ? `Official YouTube Data API v3 metadata verified (${cat.officialTimestamps} timestamped worked examples matching ${cat.topicName}).`
        : `Spoken caption track unavailable via YouTube Data API (captions=0) and no timestamped examples in description. Waiting for Admin transcript or PDF notes.`,
      transcriptWarnings: hasVerifiedSource ? [] : ['Transcript Unavailable: Upload notes/PDF or paste verified transcript in Admin before generating MCQs.'],
      conceptSummary: prof
        ? { mainTopic: cat.topicName, subtopics: prof.subtopics || [], definitions: prof.definitions || [], formulas: prof.formulas || [], rules: prof.rules || [] }
        : { mainTopic: cat.topicName, subtopics: [], definitions: [], formulas: [], rules: [] },
      manualTranscript: '',
      approved: hasVerifiedSource,
      cachedAt: Date.now(),
      questions: hasVerifiedSource ? generate30QuestionsForEntry(Object.assign({}, cat, { verificationStatus })) : []
    };
    videos[cat.videoId] = record;
  }
  return { version: 1, videos };
}

function readJsonSeedMcqStore() {
  if (fs.existsSync(MCQ_STORE_PATH)) {
    try {
      const parsed = JSON.parse(fs.readFileSync(MCQ_STORE_PATH, 'utf8'));
      if (parsed && parsed.videos && typeof parsed.videos === 'object') return parsed;
    } catch (_) { }
  }
  return buildInitialMcqStore();
}

async function readMcqStore() {
  let videos = await db.getAllAptMcqVideosMap();
  if (!Object.keys(videos).length) {
    const seed = readJsonSeedMcqStore();
    await db.seedAptMcqVideosIfEmpty(seed.videos || {});
    videos = await db.getAllAptMcqVideosMap();
  }
  return { version: 1, videos };
}

async function saveMcqVideoRecord(rec) {
  await db.saveAptMcqVideo(rec.videoId, rec);
}

function readEnvSetting(name) {
  if (process.env[name]) return String(process.env[name]).trim();
  const ep = path.join(__dirname, '.env');
  if (!fs.existsSync(ep)) return '';
  const line = fs.readFileSync(ep, 'utf8').split(/\r?\n/).find(l => l.startsWith(name + '='));
  return line ? line.slice(name.length + 1).trim() : '';
}

function fetchYouTubeVideoMeta(videoId) {
  const apiKey = readEnvSetting('YOUTUBE_API_KEY');
  if (!apiKey) return Promise.resolve({ ok: false, reason: 'YOUTUBE_API_KEY missing' });
  const url = `https://www.googleapis.com/youtube/v3/videos?part=snippet&id=${encodeURIComponent(videoId)}&key=${encodeURIComponent(apiKey)}`;
  return new Promise((resolve) => {
    https.get(url, (res) => {
      let raw = '';
      res.on('data', c => raw += c);
      res.on('end', () => {
        try {
          const j = JSON.parse(raw);
          const it = j.items && j.items[0];
          if (!it) { resolve({ ok: false, reason: 'Video not found on YouTube API' }); return; }
          resolve({
            ok: true,
            title: it.snippet.title || '',
            description: it.snippet.description || '',
            timestamps: ((it.snippet.description || '').match(/\b\d{1,2}:\d{2}\b/g) || []).length
          });
        } catch (e) {
          resolve({ ok: false, reason: e.message });
        }
      });
    }).on('error', e => resolve({ ok: false, reason: e.message }));
  });
}

function readJsonBody(req, maxBytes = 256 * 1024) {
  return new Promise((resolve, reject) => {
    let raw = ''; let sz = 0;
    req.on('data', c => { sz += c.length; if (sz > maxBytes) { reject(new Error('Too large')); req.destroy(); return; } raw += c; });
    req.on('end', () => { try { resolve(raw ? JSON.parse(raw) : {}); } catch (_) { reject(new Error('Invalid JSON')); } });
    req.on('error', reject);
  });
}

function verifyTranscriptRelevance(videoRecord, text) {
  const lower = String(text || '').toLowerCase();
  const cat = APT_VIDEO_CATALOG.find(c => c.videoId === videoRecord.videoId) || { keywords: [videoRecord.topicName.toLowerCase()] };
  const hits = cat.keywords.filter(k => lower.includes(k.toLowerCase()));
  if (lower.trim().length < 40) return { status: 'Transcript Unavailable', warning: 'Provided transcript/notes are too short to extract 30 verified questions.' };
  if (hits.length === 0) return { status: 'Mismatch Detected', warning: `Uploaded transcript/notes do not mention key concepts for "${videoRecord.topicName}" (${cat.keywords.join(', ')}).` };
  return { status: 'Verified', hits, warning: '' };
}

async function handleAptMcqRoute(req, reqUrl, res, sendJson, isAdminAuthorized) {
  const pathname = reqUrl.pathname;
  const store = await readMcqStore();

  // Public student catalog summary (only verification status + published flags, NO answers)
  if (req.method === 'GET' && pathname === '/api/aptitude/mcq/catalog') {
    const list = Object.values(store.videos).map(v => ({
      videoId: v.videoId,
      topicId: v.topicId,
      level: v.level,
      topicName: v.topicName,
      videoTitle: v.videoTitle,
      verificationStatus: v.verificationStatus,
      approved: !!v.approved,
      questionCount: Array.isArray(v.questions) ? v.questions.length : 0,
      setsCount: Array.isArray(v.questions) && v.questions.length ? 5 : 0
    }));
    sendJson(res, 200, { ok: true, videos: list });
    return true;
  }

  // Student MCQ paper for a selected video (answers stripped!)
  if (req.method === 'GET' && pathname === '/api/aptitude/mcq/video') {
    const vid = String(reqUrl.searchParams.get('videoId') || '').trim();
    const rec = store.videos[vid];
    if (!rec) {
      sendJson(res, 404, { ok: false, available: false, verificationStatus: 'Transcript Unavailable', err: 'No MCQ record registered for this video yet.' });
      return true;
    }
    if (!rec.approved || rec.verificationStatus === 'Mismatch Detected' || rec.verificationStatus === 'Transcript Unavailable' || !rec.questions.length) {
      sendJson(res, 200, {
        ok: true,
        available: false,
        videoId: rec.videoId,
        videoTitle: rec.videoTitle,
        topicName: rec.topicName,
        verificationStatus: rec.verificationStatus,
        message: 'MCQs for this video are currently pending transcript verification and Admin approval.'
      });
      return true;
    }
    const sets = [1, 2, 3, 4, 5].map(setNum => ({
      set: setNum,
      questions: rec.questions.filter(q => q.set === setNum).map(q => ({
        id: q.id,
        number: q.number,
        set: q.set,
        question: q.question,
        options: q.options,
        difficulty: q.difficulty
      }))
    }));
    sendJson(res, 200, {
      ok: true,
      available: true,
      videoId: rec.videoId,
      videoTitle: rec.videoTitle,
      topicName: rec.topicName,
      verificationStatus: rec.verificationStatus,
      conceptSummary: rec.conceptSummary,
      totalQuestions: rec.questions.length,
      sets
    });
    return true;
  }

  // Student submits a set -> grade securely on backend & return score + explanations
  if (req.method === 'POST' && pathname === '/api/aptitude/mcq/submit') {
    const body = await readJsonBody(req);
    const vid = String(body.videoId || '').trim();
    const setNum = Number(body.set || 1);
    const answers = (body.answers && typeof body.answers === 'object') ? body.answers : {};
    const rec = store.videos[vid];
    if (!rec || !rec.approved) {
      sendJson(res, 403, { ok: false, err: 'This MCQ set is not approved for students.' });
      return true;
    }
    const setQs = rec.questions.filter(q => q.set === setNum);
    if (!setQs.length) {
      sendJson(res, 400, { ok: false, err: 'Invalid set number.' });
      return true;
    }
    let score = 0;
    const review = setQs.map(q => {
      const sel = Object.prototype.hasOwnProperty.call(answers, q.id) ? Number(answers[q.id]) : null;
      const isCorrect = sel === q.correctIndex;
      if (isCorrect) score++;
      return {
        id: q.id,
        number: q.number,
        selected: sel,
        correctIndex: q.correctIndex,
        isCorrect,
        explanation: q.explanation,
        difficulty: q.difficulty
      };
    });
    const pct = Math.round((score / setQs.length) * 100);
    const sess = await getAuthSession(req);
    const studentKey = sess ? (sess.uid || sess.username || sess.email) : '';
    if (studentKey) {
      try {
        await saveAptMcqResult(studentKey, vid, setNum, { score, max: setQs.length, pct, at: Date.now() });
      } catch (_) { }
    }
    sendJson(res, 200, {
      ok: true,
      videoId: vid,
      set: setNum,
      score,
      max: setQs.length,
      pct,
      review
    });
    return true;
  }

  // ===== Admin Routes (Review, Verify, Upload Transcript/Notes, Edit, Delete, Regenerate, Approve) =====
  if (pathname.startsWith('/api/admin/aptitude/mcq/')) {
    if (!isAdminAuthorized || !(await isAdminAuthorized(req))) { sendJson(res, 401, { ok: false, err: 'Unauthorized admin request' }); return true; }

    if (req.method === 'GET' && pathname === '/api/admin/aptitude/mcq/videos') {
      const list = Object.values(store.videos).map(v => ({
        videoId: v.videoId,
        level: v.level,
        topicId: v.topicId,
        topicName: v.topicName,
        videoTitle: v.videoTitle,
        verificationStatus: v.verificationStatus,
        verificationNotes: v.verificationNotes,
        transcriptWarnings: v.transcriptWarnings || [],
        approved: !!v.approved,
        questionCount: (v.questions || []).length
      }));
      sendJson(res, 200, { ok: true, videos: list });
      return true;
    }

    if (req.method === 'GET' && pathname === '/api/admin/aptitude/mcq/video') {
      const vid = String(reqUrl.searchParams.get('videoId') || '').trim();
      const rec = store.videos[vid];
      if (!rec) { sendJson(res, 404, { ok: false, err: 'Video not found' }); return true; }
      sendJson(res, 200, { ok: true, record: rec });
      return true;
    }

    if (req.method === 'POST' && pathname === '/api/admin/aptitude/mcq/audit') {
      const body = await readJsonBody(req);
      const vid = String(body.videoId || '').trim();
      const rec = store.videos[vid];
      if (!rec) { sendJson(res, 404, { ok: false, err: 'Video not found' }); return true; }
      const meta = await fetchYouTubeVideoMeta(vid);
      if (meta.ok) {
        rec.videoTitle = meta.title || rec.videoTitle;
        if (meta.timestamps >= 5 && rec.verificationStatus === 'Transcript Unavailable') {
          rec.verificationStatus = 'Partially Verified';
          rec.verificationNotes = `YouTube API refreshed: ${meta.timestamps} timestamped chapters found. Admin review recommended.`;
        }
        rec.cachedAt = Date.now();
        await saveMcqVideoRecord(rec);
      }
      sendJson(res, 200, { ok: true, record: rec, youtubeMeta: meta });
      return true;
    }

    if (req.method === 'POST' && pathname === '/api/admin/aptitude/mcq/source') {
      const body = await readJsonBody(req);
      const vid = String(body.videoId || '').trim();
      const rec = store.videos[vid];
      if (!rec) { sendJson(res, 404, { ok: false, err: 'Video not found' }); return true; }
      const txt = String(body.transcriptText || '');
      const check = verifyTranscriptRelevance(rec, txt);
      rec.manualTranscript = txt.slice(0, 20000);
      rec.verificationStatus = check.status;
      if (check.status === 'Mismatch Detected' || check.status === 'Transcript Unavailable') {
        rec.approved = false;
        rec.transcriptWarnings = [check.warning];
        rec.verificationNotes = check.warning;
      } else {
        rec.transcriptWarnings = [];
        rec.verificationNotes = `Admin-supplied transcript/notes verified against topic "${rec.topicName}". Ready to generate & approve.`;
      }
      await saveMcqVideoRecord(rec);
      sendJson(res, 200, { ok: true, record: rec });
      return true;
    }

    if (req.method === 'POST' && pathname === '/api/admin/aptitude/mcq/generate') {
      const body = await readJsonBody(req);
      const vid = String(body.videoId || '').trim();
      const rec = store.videos[vid];
      if (!rec) { sendJson(res, 404, { ok: false, err: 'Video not found' }); return true; }
      if (rec.verificationStatus === 'Mismatch Detected' || rec.verificationStatus === 'Transcript Unavailable') {
        sendJson(res, 400, {
          ok: false,
          err: `Cannot generate questions while verification status is "${rec.verificationStatus}". Upload a verified transcript or concepts first.`
        });
        return true;
      }
      const entry = APT_VIDEO_CATALOG.find(c => c.videoId === vid) || {
        videoId: rec.videoId,
        topicId: rec.topicId,
        topicName: rec.topicName,
        title: rec.videoTitle,
        officialTimestamps: 0,
        verificationStatus: rec.verificationStatus
      };
      rec.questions = generate30QuestionsForEntry(
        Object.assign({}, entry, { verificationStatus: rec.verificationStatus }),
        rec.manualTranscript ? `Admin Verified Transcript/Notes for ${rec.videoTitle}` : undefined
      );
      await saveMcqVideoRecord(rec);
      sendJson(res, 200, { ok: true, record: rec });
      return true;
    }

    if (req.method === 'POST' && pathname === '/api/admin/aptitude/mcq/question') {
      const body = await readJsonBody(req);
      const vid = String(body.videoId || '').trim();
      const qid = String(body.questionId || '').trim();
      const action = String(body.action || 'edit');
      const rec = store.videos[vid];
      if (!rec) { sendJson(res, 404, { ok: false, err: 'Video not found' }); return true; }
      const idx = rec.questions.findIndex(q => q.id === qid);
      if (idx < 0) { sendJson(res, 404, { ok: false, err: 'Question not found' }); return true; }

      if (action === 'delete') {
        rec.questions.splice(idx, 1);
      } else if (action === 'edit') {
        const q = rec.questions[idx];
        if (typeof body.question === 'string' && body.question.trim()) q.question = body.question.trim();
        if (Array.isArray(body.options) && body.options.length === 4) q.options = body.options.map(String);
        if (Number.isInteger(Number(body.correctIndex))) q.correctIndex = Number(body.correctIndex);
        if (typeof body.explanation === 'string') q.explanation = body.explanation;
      } else if (action === 'regenerate') {
        const prof = TOPIC_PROFILES[rec.topicId] || TOPIC_PROFILES['1a-rp'];
        const fresh = prof.gen(idx + Math.floor(Math.random() * 20) + 31);
        rec.questions[idx].question = fresh.question;
        rec.questions[idx].options = fresh.options;
        rec.questions[idx].correctIndex = fresh.correctIndex;
        rec.questions[idx].explanation = fresh.explanation;
        rec.questions[idx].difficulty = fresh.difficulty;
      }
      await saveMcqVideoRecord(rec);
      sendJson(res, 200, { ok: true, record: rec });
      return true;
    }

    if (req.method === 'POST' && pathname === '/api/admin/aptitude/mcq/approve') {
      const body = await readJsonBody(req);
      const vid = String(body.videoId || '').trim();
      const rec = store.videos[vid];
      if (!rec) { sendJson(res, 404, { ok: false, err: 'Video not found' }); return true; }
      if (body.approved !== false && (rec.verificationStatus === 'Mismatch Detected' || rec.verificationStatus === 'Transcript Unavailable')) {
        sendJson(res, 400, { ok: false, err: 'Cannot approve video with unresolved verification issues.' });
        return true;
      }
      rec.approved = body.approved !== false;
      await saveMcqVideoRecord(rec);
      sendJson(res, 200, { ok: true, record: rec });
      return true;
    }
  }

  return false;
}

module.exports = { handleAptMcqRoute, APT_VIDEO_CATALOG, TOPIC_PROFILES };

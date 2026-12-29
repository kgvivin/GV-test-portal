(function (root) {
  'use strict';

  const normTitle = (s) => String(s || '')
    .toLowerCase()
    .replace(/\([^)]*\)/g, ' ')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();

  const tokenSet = (s) => new Set(normTitle(s).split(' ').filter(w => w.length > 2));

  function isDuplicateQuestion(existingList, candidate) {
    const ct = normTitle(candidate.t);
    const cTokens = tokenSet(candidate.t);
    for (const exQ of existingList) {
      const et = normTitle(exQ.t);
      if (!et) continue;
      if (et === ct) return true;
      const eTokens = tokenSet(exQ.t);
      if (cTokens.size >= 2 && eTokens.size >= 2) {
        let overlap = 0;
        for (const w of cTokens) if (eTokens.has(w)) overlap++;
        const ratio = overlap / Math.max(cTokens.size, eTokens.size);
        if (ratio >= 0.85) return true;
      }
    }
    return false;
  }

  const pq = (t, sc, task, con, s, s2, h, f) => ({ t, sc, task, con: Array.isArray(con) ? con : [con], s, s2, h, f, keep: 1 });
  const nums = (x) => String(x).trim().split(/\s+/).filter(Boolean).map(Number);
  const gcd2 = (a, b) => { a = Math.abs(a); b = Math.abs(b); while (b) { const t = a % b; a = b; b = t; } return a; };
  const isPrime = (n) => { if (n < 2) return false; for (let i = 2; i * i <= n; i++) if (n % i === 0) return false; return true; };

  const PDF_BANK = {
    c1: [
      pq('Profit or Loss Calculation',
        'A shopkeeper tracks cost price and selling price to determine profit or loss.',
        'Read two integers CP and SP. Print "Profit <amt>" if SP > CP, "Loss <amt>" if CP > SP, or "No Profit No Loss" if equal.',
        ['1 <= CP, SP <= 10^6'],
        '500 650', '800 620', ['400 400', '1000 1250', '300 190', '50 51', '999 100'],
        x => { const [cp, sp] = nums(x); return sp > cp ? 'Profit ' + (sp - cp) : cp > sp ? 'Loss ' + (cp - sp) : 'No Profit No Loss'; }),
      pq('Attendance Percentage Calculator',
        'A college tracks student attendance to verify exam eligibility.',
        'Read two integers attended and totalClasses. Print attendance percentage rounded to 2 decimal places, or "Invalid input" if totalClasses <= 0 or attended < 0 or attended > totalClasses.',
        ['0 <= attended <= totalClasses <= 500'],
        '42 50', '55 50', ['0 40', '40 40', '37 45', '10 -2', '25 30'],
        x => { const [a, t] = nums(x); if (t <= 0 || a < 0 || a > t) return 'Invalid input'; return ((a * 100) / t).toFixed(2); }),
      pq('XY Coordinate Quadrant Classifier',
        'A navigation system classifies 2D coordinates on a Cartesian plane.',
        'Read two integers x and y. Print "Origin", "X-axis", "Y-axis", or "First Quadrant" / "Second Quadrant" / "Third Quadrant" / "Fourth Quadrant".',
        ['-10^4 <= x, y <= 10^4'],
        '1 2', '-3 -4', ['0 0', '5 0', '0 -7', '-4 9', '6 -2'],
        x => { const [px, py] = nums(x); if (px === 0 && py === 0) return 'Origin'; if (py === 0) return 'X-axis'; if (px === 0) return 'Y-axis'; if (px > 0) return py > 0 ? 'First Quadrant' : 'Fourth Quadrant'; return py > 0 ? 'Second Quadrant' : 'Third Quadrant'; }),
      pq('5-Digit Number Check',
        'A verification module checks whether an integer has exactly 5 digits.',
        'Read an integer n (may be negative). Print "5-Digit" if |n| is between 10000 and 99999, else print "Not 5-Digit".',
        ['-10^7 <= n <= 10^7'],
        '12345', '9999', ['-54321', '10000', '99999', '100000', '0'],
        x => { const a = Math.abs(nums(x)[0]); return (a >= 10000 && a <= 99999) ? '5-Digit' : 'Not 5-Digit'; }),
      pq('Roller Coaster Height Eligibility',
        'An amusement park checks rider height before boarding.',
        'Read integer height in cm. Print "Allowed" if height >= 120, else print "Not Allowed".',
        ['50 <= height <= 250'],
        '135', '115', ['120', '119', '180', '95', '200'],
        x => nums(x)[0] >= 120 ? 'Allowed' : 'Not Allowed'),
      pq('Coffee Size Prediction',
        'A vending machine classifies cup volume into sizes.',
        'Read integer volume ml. Print "Small" (<200), "Medium" (200..400), or "Large" (>400).',
        ['1 <= ml <= 1000'],
        '200', '450', ['150', '199', '400', '401', '50'],
        x => { const v = nums(x)[0]; return v < 200 ? 'Small' : v <= 400 ? 'Medium' : 'Large'; }),
      pq('Hotel Room Cost Calculator',
        'A hotel booking engine calculates stay cost with long-stay discounts.',
        'Read nights (int) and roomType (S=1500, D=2500, L=4000). Apply 10% discount if nights > 7. Print total as 2-decimal float, or "Invalid input" for invalid roomType or nights <= 0.',
        ['1 <= nights <= 60'],
        '3 D', '10 L', ['8 S', '0 D', '5 X', '1 S', '12 D'],
        x => { const p = String(x).trim().split(/\s+/); const n = Number(p[0]), rt = (p[1] || '').toUpperCase(); const r = { S: 1500, D: 2500, L: 4000 }[rt]; if (!r || !Number.isInteger(n) || n <= 0) return 'Invalid input'; const tot = n * r * (n > 7 ? 0.9 : 1); return tot.toFixed(2); })
    ],
    c2: [
      pq('Count Array Elements Divisible by K',
        'An analytics filter counts values divisible by a divisor K.',
        'Read N, then N integers, then K. Print the count of elements divisible by K (print 0 if K == 0).',
        ['1 <= N <= 100'],
        '5\n10 15 22 30 7\n5', '4\n3 7 9 11\n2', ['3\n0 4 8\n4', '5\n-6 12 5 18 1\n3', '1\n9\n3', '2\n4 8\n0', '4\n10 20 30 40\n10'],
        x => { const a = nums(x); const n = a[0], k = a[n + 1]; if (!k) return '0'; return String(a.slice(1, 1 + n).filter(v => v % k === 0).length); }),
      pq('Sum of N Odd and Even Numbers',
        'Compute separate sums for the first N odd and first N even positive integers.',
        'Read integer N (>=1). Print sum of first N odd numbers and sum of first N even numbers separated by a space.',
        ['1 <= N <= 1000'],
        '4', '1', ['5', '10', '2', '7', '15'],
        x => { const n = nums(x)[0]; return (n * n) + ' ' + (n * (n + 1)); }),
      pq('Collatz Sequence Step Count',
        'Simulate the 3n + 1 Collatz process until reaching 1.',
        'Read positive integer n. Print the number of steps required to reach 1.',
        ['1 <= n <= 10000'],
        '6', '1', ['7', '12', '27', '2', '19'],
        x => { let n = nums(x)[0], s = 0; while (n > 1) { n = (n % 2 === 0) ? n / 2 : 3 * n + 1; s++; } return String(s); }),
      pq('Number Series n + nn + nnn',
        'Evaluate the concatenated digit series n + nn + nnn.',
        'Read single-digit integer n (1..9). Print n + nn + nnn.',
        ['1 <= n <= 9'],
        '5', '1', ['2', '3', '7', '9', '4'],
        x => { const d = String(nums(x)[0]); return String(Number(d) + Number(d + d) + Number(d + d + d)); }),
      pq('Days in a Given Month',
        'Calendar utility returning days in month M for year Y.',
        'Read month M (1..12) and year Y. Print days in month M (accounting for leap years), or "Invalid input" if M < 1 or M > 12.',
        ['1 <= M <= 12, 1 <= Y <= 9999'],
        '2 2024', '2 2023', ['4 2025', '12 2026', '13 2024', '0 2024', '7 2021'],
        x => { const [m, y] = nums(x); if (m < 1 || m > 12 || y < 1) return 'Invalid input'; const leap = (y % 400 === 0) || (y % 4 === 0 && y % 100 !== 0); return String([0, 31, leap ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][m]); })
    ],
    c3: [
      pq('Count Occurrence of Number in Array',
        'Frequency counter for a target element in a dataset.',
        'Read N, N integers, and target T. Print how many times T appears.',
        ['1 <= N <= 100'],
        '5\n1 2 3 2 2\n2', '4\n5 6 7 8\n9', ['1\n4\n4', '6\n-1 -1 0 1 -1 2\n-1', '3\n7 7 7\n7', '5\n10 20 30 40 50\n30', '4\n0 0 1 0\n0'],
        x => { const a = nums(x), n = a[0], t = a[n + 1]; return String(a.slice(1, 1 + n).filter(v => v === t).length); }),
      pq('Print Square of Elements in Array',
        'Transform an array by squaring each element.',
        'Read N followed by N integers. Print the square of each element separated by spaces.',
        ['1 <= N <= 100'],
        '4\n2 -3 4 5', '3\n0 1 -1', ['1\n9', '5\n1 2 3 4 5', '2\n10 -10', '3\n-2 -4 -6', '4\n3 6 9 12'],
        x => { const a = nums(x), n = a[0]; return a.slice(1, 1 + n).map(v => v * v).join(' '); }),
      pq('Replace Number by Sum of Neighbors',
        'Smooth an array by replacing interior elements with the sum of their immediate neighbors.',
        'Read N followed by N integers. Keep first and last unchanged; replace each interior element a[i] with a[i-1] + a[i+1] using original values. Print space-separated.',
        ['1 <= N <= 100'],
        '4\n1 2 4 3', '2\n5 9', ['1\n7', '5\n1 2 3 4 5', '3\n10 20 30', '4\n-1 3 -2 4', '6\n2 4 6 8 10 12'],
        x => { const a = nums(x), n = a[0], arr = a.slice(1, 1 + n); return arr.map((v, i) => (i === 0 || i === n - 1) ? v : arr[i - 1] + arr[i + 1]).join(' '); }),
      pq('Nearest Pair Sum to Zero',
        'Financial balancer finds two transactions whose sum is closest to zero.',
        'Read N (>=2) followed by N integers. Print the pair (a b in input order) whose sum has minimum |a + b|.',
        ['2 <= N <= 100'],
        '5\n1 2 3 -5 4', '3\n-8 -6 5', ['2\n10 -10', '4\n-3 1 4 -2', '5\n5 10 -9 2 -3', '3\n0 0 5', '4\n-10 3 8 -4'],
        x => { const a = nums(x), n = a[0], arr = a.slice(1, 1 + n); let best = [arr[0], arr[1]], minD = Math.abs(arr[0] + arr[1]); for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) { const d = Math.abs(arr[i] + arr[j]); if (d < minD) { minD = d; best = [arr[i], arr[j]]; } } return best[0] + ' ' + best[1]; }),
      pq('Optimize Array Left Rotation',
        'Rotate a circular buffer left by K positions.',
        'Read N, N integers, and K. Print the array rotated left by K positions.',
        ['1 <= N <= 100, 0 <= K <= 10^4'],
        '5\n10 20 30 40 50\n2', '4\n1 2 3 4\n4', ['5\n1 2 3 4 5\n0', '3\n7 8 9\n7', '1\n42\n3', '6\n1 2 3 4 5 6\n5', '4\n-1 -2 -3 -4\n1'],
        x => { const a = nums(x), n = a[0], arr = a.slice(1, 1 + n), k = ((a[n + 1] % n) + n) % n; return arr.slice(k).concat(arr.slice(0, k)).join(' '); })
    ],
    c4: [
      pq('First Uppercase Letter in String',
        'Text scanner locates the first uppercase letter in a string.',
        'Read a string. Print the first uppercase letter, or "None" if there is no uppercase letter.',
        ['1 <= length <= 200'],
        'helloWorld', 'alllowercase', ['Abc', '123Z9', 'testCase', 'xyz', 'A'],
        x => { const m = String(x).match(/[A-Z]/); return m ? m[0] : 'None'; }),
      pq('Transpose of Matrix',
        'Compute the transpose of an R x C integer matrix.',
        'Read R and C, followed by R*C integers. Print the C x R transposed matrix row by row.',
        ['1 <= R, C <= 10'],
        '2 3\n1 2 3 4 5 6', '2 2\n1 2 3 4', ['3 1\n7 8 9', '1 3\n4 5 6', '1 1\n5', '3 2\n1 4 2 5 3 6', '2 2\n-1 0 2 -3'],
        x => { const a = nums(x), r = a[0], c = a[1], m = a.slice(2); const out = []; for (let j = 0; j < c; j++) { const row = []; for (let i = 0; i < r; i++) row.push(m[i * c + j]); out.push(row.join(' ')); } return out.join('\n'); }),
      pq('Validate Railway Time (HH:MM:SS)',
        'Validate 24-hour railway time format HH:MM:SS.',
        'Read a time string HH:MM:SS. If valid (0<=HH<=23, 0<=MM<=59, 0<=SS<=59), print "<HH> Hours <MM> Minutes <SS> Seconds", else print "Invalid Input".',
        ['Format HH:MM:SS'],
        '22:54:45', '25:10:00', ['00:00:00', '23:59:59', '12:60:10', '09:30:61', '08:15:05'],
        x => { const m = String(x).trim().match(/^(\d{1,2}):(\d{1,2}):(\d{1,2})$/); if (!m) return 'Invalid Input'; const h = +m[1], mi = +m[2], s = +m[3]; if (h > 23 || mi > 59 || s > 59) return 'Invalid Input'; return h + ' Hours ' + mi + ' Minutes ' + s + ' Seconds'; }),
      pq('Toggle Case of String',
        'Flip uppercase letters to lowercase and lowercase letters to uppercase.',
        'Read a line of text. Toggle the case of every alphabet character and keep other characters unchanged.',
        ['1 <= length <= 200'],
        'Hello123!', 'AbC xYz', ['java', 'CPP', '12345', 'ToggleCase', 'a'],
        x => String(x).trim().replace(/[A-Za-z]/g, ch => ch === ch.toLowerCase() ? ch.toUpperCase() : ch.toLowerCase()))
    ],
    c5: [
      pq('Permutation Using Recursion P(n, r)',
        'Compute P(n, r) = n! / (n - r)! using recursion.',
        'Read integers n and r. If r < 0 or r > n or n < 0, print "Invalid input". Otherwise print P(n, r).',
        ['0 <= r <= n <= 12'],
        '5 2', '4 5', ['5 0', '5 5', '6 3', '0 0', '-1 2'],
        x => { const [n, r] = nums(x); if (n < 0 || r < 0 || r > n) return 'Invalid input'; let res = 1; for (let i = 0; i < r; i++) res *= (n - i); return String(res); }),
      pq('Circular Prime Checker',
        'Check if every cyclic rotation of a number is prime.',
        'Read positive integer n. Print "Circular Prime" if all digit rotations are prime, else "Not Circular Prime".',
        ['2 <= n <= 10^5'],
        '197', '19', ['2', '11', '1193', '23', '37'],
        x => { const s = String(nums(x)[0]); if (Number(s) < 2) return 'Not Circular Prime'; for (let i = 0; i < s.length; i++) { const rot = Number(s.slice(i) + s.slice(0, i)); if (!isPrime(rot)) return 'Not Circular Prime'; } return 'Circular Prime'; }),
      pq('Sum of Odd Numbers Using Recursion',
        'Recursively sum all odd integers in an array.',
        'Read N followed by N integers. Print the sum of all odd integers.',
        ['1 <= N <= 100'],
        '5\n1 2 3 4 5', '4\n2 4 6 8', ['1\n7', '3\n-3 5 2', '4\n11 22 33 44', '2\n0 1', '5\n9 9 2 4 1'],
        x => { const a = nums(x), n = a[0]; return String(a.slice(1, 1 + n).filter(v => Math.abs(v) % 2 === 1).reduce((s, v) => s + v, 0)); })
    ],
    c6: [
      pq('Meeting Rooms I (Interval Overlap Check)',
        'A calendar scheduler checks whether a person can attend all meetings without overlap.',
        'Read N followed by N pairs of [start, end]. Print "YES" if no two meetings overlap (end <= next start), else print "NO".',
        ['1 <= N <= 100'],
        '3\n0 30\n5 10\n15 20', '2\n7 10\n2 4', ['2\n1 5\n5 10', '1\n0 10', '3\n1 3\n4 6\n5 8', '3\n10 12\n1 5\n6 9', '2\n1 4\n2 3'],
        x => { const a = nums(x), n = a[0]; const iv = []; for (let i = 0; i < n; i++) iv.push([a[1 + 2 * i], a[2 + 2 * i]]); iv.sort((u, v) => u[0] - v[0]); for (let i = 1; i < iv.length; i++) if (iv[i][0] < iv[i - 1][1]) return 'NO'; return 'YES'; }),
      pq('Sliding Window Maximum',
        'Compute the maximum value in every contiguous subarray of size K.',
        'Read N, N integers, and K. Print the maximum of each window of size K separated by spaces.',
        ['1 <= K <= N <= 100'],
        '6\n1 2 3 1 4 5\n3', '4\n9 7 5 3\n2', ['5\n1 3 -1 -3 5\n3', '3\n4 2 6\n1', '3\n4 2 6\n3', '4\n10 10 10 10\n2', '5\n5 4 3 2 1\n3'],
        x => { const a = nums(x), n = a[0], arr = a.slice(1, 1 + n), k = a[n + 1]; const out = []; for (let i = 0; i <= n - k; i++) out.push(Math.max(...arr.slice(i, i + k))); return out.join(' '); })
    ],
    cpp1: [
      pq('Account Balance Deposit / Withdraw',
        'Banking transaction processor with minimum balance penalty.',
        'Read initialBalance, action ("D" or "W"), and amount. Update balance; if final balance < 1000, deduct Rs. 100 fine. Print final balance (or "Insufficient Funds" if withdrawal exceeds balance).',
        ['0 <= initialBalance, amount <= 10^6'],
        '1500 W 600', '1000 D 500', ['1200 W 200', '500 W 600', '900 D 50', '2000 W 1100', '1000 W 1'],
        x => { const p = String(x).trim().split(/\s+/); let bal = Number(p[0]); const act = (p[1] || '').toUpperCase(), amt = Number(p[2]); if (act === 'W') { if (amt > bal) return 'Insufficient Funds'; bal -= amt; } else bal += amt; if (bal < 1000) bal -= 100; return String(bal); }),
      pq('Vowel, Consonant, or Invalid Character',
        'Validate a single character as Vowel, Consonant, or Invalid.',
        'Read a token. Print "Vowel" if single vowel, "Consonant" if single consonant, or "Invalid" otherwise.',
        ['Single character check'],
        'A', '9', ['z', 'ab', '@', 'e', 'K'],
        x => { const s = String(x).trim(); if (!/^[A-Za-z]$/.test(s)) return 'Invalid'; return 'aeiouAEIOU'.includes(s) ? 'Vowel' : 'Consonant'; }),
      pq('Automorphic Number Checker (C++)',
        'Check if the square of N ends with the digits of N.',
        'Read non-negative integer N. Print "Automorphic" or "Not Automorphic".',
        ['0 <= N <= 10^4'],
        '25', '7', ['5', '6', '76', '376', '12'],
        x => { const n = nums(x)[0]; return String(n * n).endsWith(String(n)) ? 'Automorphic' : 'Not Automorphic'; })
    ],
    cpp2: [
      pq('LCM & GCD Calculator (C++)',
        'Compute both LCM and GCD of two positive integers.',
        'Read two positive integers a and b. Print "<LCM> <GCD>".',
        ['1 <= a, b <= 10^5'],
        '12 18', '7 13', ['10 10', '15 25', '1 9', '24 36', '100 75'],
        x => { const [a, b] = nums(x), g = gcd2(a, b); return ((a / g) * b) + ' ' + g; }),
      pq('Strong Number Checker (C++)',
        'A Strong number equals the sum of factorials of its digits.',
        'Read positive integer N. Print "Strong" or "Not Strong".',
        ['1 <= N <= 10^6'],
        '145', '123', ['1', '2', '40585', '100', '24'],
        x => { const n = nums(x)[0]; const fact = [1, 1, 2, 6, 24, 120, 720, 5040, 40320, 362880]; const sum = String(n).split('').reduce((s, d) => s + fact[+d], 0); return sum === n ? 'Strong' : 'Not Strong'; }),
      pq('Alternative Sum Number',
        'Compare the sum of odd-position digits and even-position digits.',
        'Read positive integer N. Print "YES" if sum of odd-position digits equals sum of even-position digits, else "NO".',
        ['1 <= N <= 10^9'],
        '1232', '1234', ['11', '1210', '4565', '9', '101'],
        x => { const ds = String(nums(x)[0]).split('').map(Number); let o = 0, e = 0; ds.forEach((d, i) => (i % 2 === 0 ? o += d : e += d)); return o === e ? 'YES' : 'NO'; })
    ],
    cpp3: [
      pq('Valid String (Digit & Alphabet)',
        'Validate that a password/code contains at least one letter and one digit.',
        'Read a string. Print "Valid" if it contains >= 1 alphabet and >= 1 digit, else "Invalid".',
        ['1 <= length <= 100'],
        'pass123', 'abcdef', ['123456', 'A1', 'hello!', '9x', '---'],
        x => { const s = String(x).trim(); return (/[A-Za-z]/.test(s) && /\d/.test(s)) ? 'Valid' : 'Invalid'; }),
      pq('Sort Even Ascending & Odd Descending',
        'Partition an array into evens sorted ascending followed by odds sorted descending.',
        'Read N followed by N integers. Print all even numbers sorted ascending, followed by all odd numbers sorted descending.',
        ['1 <= N <= 100'],
        '6\n5 2 8 3 1 4', '4\n7 3 9 1', ['4\n2 4 6 8', '5\n10 1 2 3 4', '1\n5', '3\n0 -2 3', '6\n11 22 33 44 55 66'],
        x => { const a = nums(x), n = a[0], arr = a.slice(1, 1 + n); const ev = arr.filter(v => v % 2 === 0).sort((u, v) => u - v); const od = arr.filter(v => Math.abs(v) % 2 === 1).sort((u, v) => v - u); return ev.concat(od).join(' '); }),
      pq('Count Maximum Consecutive 1s',
        'Find the longest streak of consecutive 1s in a binary array.',
        'Read N followed by N binary digits (0 or 1). Print the maximum count of consecutive 1s.',
        ['1 <= N <= 100'],
        '5\n1 0 1 1 1', '4\n0 0 0 0', ['1\n1', '6\n1 1 0 1 1 1', '5\n1 1 1 1 1', '4\n1 0 1 0', '7\n0 1 1 0 1 1 1'],
        x => { const a = nums(x), n = a[0], arr = a.slice(1, 1 + n); let cur = 0, mx = 0; for (const v of arr) { cur = v === 1 ? cur + 1 : 0; if (cur > mx) mx = cur; } return String(mx); })
    ],
    cpp4: [
      pq('Manhattan Distance Without abs()',
        'Compute Manhattan distance |x1 - x2| + |y1 - y2| using conditional branching instead of abs().',
        'Read four integers x1 y1 x2 y2. Print the Manhattan distance.',
        ['-10^4 <= coords <= 10^4'],
        '1 2 4 6', '-3 -5 2 -1', ['0 0 0 0', '5 5 5 5', '-10 20 10 -20', '1 9 9 1', '3 4 0 0'],
        x => { const [x1, y1, x2, y2] = nums(x); return String(Math.abs(x1 - x2) + Math.abs(y1 - y2)); })
    ],
    py1: [
      pq('Month Number to Name & Days',
        'Map a month number (1..12) to its lowercase name and number of days (non-leap year).',
        'Read integer month m (1..12). Print the lowercase month name on line 1 and days on line 2, or "Invalid input" if outside 1..12.',
        ['1 <= m <= 12'],
        '2', '13', ['1', '4', '7', '12', '0'],
        x => { const m = nums(x)[0]; const names = ['', 'january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december']; const days = [0, 31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31]; return (m >= 1 && m <= 12) ? names[m] + '\n' + days[m] : 'Invalid input'; }),
      pq('Swap Two Numbers Without Temp Variable',
        'Swap two integers using tuple unpacking or arithmetic without a temporary variable.',
        'Read two integers a and b. Print the swapped values separated by a space.',
        ['-10^6 <= a, b <= 10^6'],
        '15 27', '-5 9', ['0 0', '100 200', '-11 -3', '42 42', '1 2'],
        x => { const [a, b] = nums(x); return b + ' ' + a; }),
      pq('Circular Variable Swap',
        'Rotate three variables (a, b, c) -> (b, c, a).',
        'Read three integers a, b, c. Print "b c a" separated by spaces.',
        ['-10^5 <= a, b, c <= 10^5'],
        '1 2 3', '10 20 30', ['0 0 0', '-5 4 -1', '7 8 9', '100 1 50', '9 9 1'],
        x => { const [a, b, c] = nums(x); return b + ' ' + c + ' ' + a; })
    ],
    py2: [
      pq('Sum of Square Numbers in Range',
        'Compute the sum of squares of all integers from L to R inclusive.',
        'Read integers L and R (L <= R). Print the sum of i^2 for L <= i <= R, or "Invalid input" if L > R.',
        ['-100 <= L <= R <= 100'],
        '1 4', '5 2', ['3 3', '0 5', '-2 2', '2 6', '1 10'],
        x => { const [l, r] = nums(x); if (l > r) return 'Invalid input'; let s = 0; for (let i = l; i <= r; i++) s += i * i; return String(s); }),
      pq('Twin Primes up to Upper Limit',
        'List all twin prime pairs (p, p+2) up to N.',
        'Read integer N (>=5). Print each twin prime pair as "(p,p+2)" separated by ", ", or "None" if N < 5.',
        ['1 <= N <= 500'],
        '14', '4', ['20', '5', '35', '10', '50'],
        x => { const n = nums(x)[0]; const out = []; for (let i = 3; i + 2 <= n; i++) if (isPrime(i) && isPrime(i + 2)) out.push('(' + i + ',' + (i + 2) + ')'); return out.length ? out.join(', ') : 'None'; }),
      pq('String Compression (Run-Length)',
        'Compress consecutive repeating characters with their counts.',
        'Read a non-empty string. Print compressed string (e.g. aaabbc -> a3b2c1).',
        ['1 <= length <= 200'],
        'aaabbc', 'abcd', ['aaaabbb', 'x', 'zzzzaaa', 'aabbccd', 'pppp'],
        x => { const s = String(x).trim(); let out = '', i = 0; while (i < s.length) { let j = i; while (j < s.length && s[j] === s[i]) j++; out += s[i] + (j - i); i = j; } return out; })
    ],
    py3: [
      pq('Acronym Generator',
        'Generate an uppercase acronym from the first letter of each word in a phrase.',
        'Read a phrase. Print the uppercase acronym formed by the first character of each word.',
        ['1 <= words <= 20'],
        'central processing unit', 'World Health Organization', ['as soon as possible', 'python', 'way to success', 'data structures', 'input output'],
        x => String(x).trim().split(/\s+/).filter(Boolean).map(w => w[0].toUpperCase()).join('')),
      pq('Longest Common Prefix in String List',
        'Find the longest common prefix among N space-separated strings.',
        'Read N followed by N words. Print the longest common prefix, or "None" if empty.',
        ['1 <= N <= 50'],
        '3 flower flow flight', '3 dog racecar car', ['2 apple apply', '1 solo', '4 test testing tester tested', '3 abc ab a', '2 hello world'],
        x => { const parts = String(x).trim().split(/\s+/); const n = Number(parts[0]), ws = parts.slice(1, 1 + n); if (!ws.length) return 'None'; let pref = ws[0]; for (let i = 1; i < ws.length; i++) while (!ws[i].startsWith(pref)) pref = pref.slice(0, -1); return pref || 'None'; }),
      pq('Check IPv4 Address Format',
        'Validate whether a string is a valid IPv4 address.',
        'Read an IP string. Print "Valid IPv4" if it has 4 dot-separated integers 0..255 with no leading zeros (except "0"), else print "Invalid IPv4".',
        ['String format check'],
        '192.168.1.1', '256.10.1.1', ['0.0.0.0', '192.168.01.1', '123.45.255.1', '1.2.3', '10.20.30.40'],
        x => { const ps = String(x).trim().split('.'); if (ps.length !== 4) return 'Invalid IPv4'; const ok = ps.every(p => /^(0|[1-9]\d{0,2})$/.test(p) && Number(p) <= 255); return ok ? 'Valid IPv4' : 'Invalid IPv4'; })
    ],
    py4: [
      pq('Combinations (nCr) Calculator',
        'Compute nCr = n! / (r! * (n - r)!) with input bounds validation.',
        'Read integers n and r. Print "Invalid input" if n < 0, r < 0, or r > n; else print integer nCr.',
        ['0 <= r <= n <= 20'],
        '5 2', '3 5', ['6 0', '6 6', '10 3', '0 0', '8 4'],
        x => { const [n, r] = nums(x); if (n < 0 || r < 0 || r > n) return 'Invalid input'; let num = 1, den = 1; for (let i = 1; i <= Math.min(r, n - r); i++) { num *= (n - i + 1); den *= i; } return String(Math.round(num / den)); }),
      pq('Max Digit Sum of Two-Number Products',
        'Given N integers, find the maximum digit sum among all pairwise products a[i]*a[j] (i < j).',
        'Read N (>=2) followed by N positive integers. Print the maximum digit sum.',
        ['2 <= N <= 50'],
        '3\n8 6 7', '2\n11 11', ['4\n9 9 2 3', '3\n10 20 30', '4\n5 6 7 8', '2\n99 99', '3\n12 15 19'],
        x => { const a = nums(x), n = a[0], arr = a.slice(1, 1 + n); const ds = v => String(Math.abs(v)).split('').reduce((s, d) => s + (+d), 0); let mx = 0; for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) mx = Math.max(mx, ds(arr[i] * arr[j])); return String(mx); }),
      pq('Currency Notes Greedy Count',
        'Break an amount into minimum Indian currency notes (500, 100, 50, 20, 10, 5, 2, 1).',
        'Read integer amount (>0). Print "<denom>-<count>" for each used denomination separated by ", ".',
        ['1 <= amount <= 10^6'],
        '7379', '150', ['500', '88', '1000', '27', '1'],
        x => { let amt = nums(x)[0]; const den = [500, 100, 50, 20, 10, 5, 2, 1], out = []; for (const d of den) { const c = Math.floor(amt / d); if (c > 0) { out.push(d + '-' + c); amt %= d; } } return out.join(', '); })
    ],
    py5: [
      pq('Room Device Status Class',
        'Model smart-room devices using a Python class and report device statuses.',
        'Read N, followed by N pairs "<Device> <ON|OFF>", then queryDevice. Print "<Device>: <Status>" if found, else "Device Not Found".',
        ['1 <= N <= 20'],
        '3\nProjector ON\nFan OFF\nLight ON\nFan', '2\nAC ON\nTV OFF\nHeater', ['1\nLamp ON\nLamp', '2\nRouter ON\nModem OFF\nModem', '3\nA ON\nB OFF\nC ON\nB', '1\nPC OFF\nMac', '2\nDoor OFF\nWindow ON\nDoor'],
        x => { const ls = String(x).trim().split(/\r?\n/).map(s => s.trim()).filter(Boolean); const n = Number(ls[0]), map = {}; for (let i = 1; i <= n; i++) { const [k, v] = ls[i].split(/\s+/); map[k] = v; } const q = ls[n + 1]; return map[q] ? (q + ': ' + map[q]) : 'Device Not Found'; })
    ],
    jv1: [
      pq('LCM and HCF Calculator (Java)',
        'Compute both LCM and HCF (GCD) of two positive integers using Java.',
        'Read two positive integers a and b. Print "<LCM> <HCF>".',
        ['1 <= a, b <= 10^5'],
        '12 18', '7 13', ['10 10', '15 25', '1 9', '24 36', '100 75'],
        x => { const [a, b] = nums(x), g = gcd2(a, b); return ((a / g) * b) + ' ' + g; }),
      pq('Theatre Ticket Discount Calculator',
        'Compute group movie ticket price with bulk discount.',
        'Read counts child, adult, senior. Prices: Child=5, Adult=10, Senior=7. Apply 10% discount if total tickets > 5. Print total formatted to 2 decimal places.',
        ['0 <= counts <= 100'],
        '2 3 1', '1 2 0', ['0 6 0', '5 0 0', '2 2 2', '0 0 0', '3 4 2'],
        x => { const [c, a, s] = nums(x), tot = c + a + s, raw = c * 5 + a * 10 + s * 7; return (tot > 5 ? raw * 0.9 : raw).toFixed(2); }),
      pq('Slope of Line Classifier',
        'Calculate slope between (x1, y1) and (x2, y2) and classify its direction.',
        'Read four integers x1 y1 x2 y2. Print "Vertical" if x1 == x2, "Horizontal" if y1 == y2, "Positive Slope" if > 0, or "Negative Slope" if < 0.',
        ['-1000 <= coords <= 1000'],
        '1 2 4 8', '2 5 2 9', ['1 4 6 4', '0 5 5 0', '-2 -3 2 5', '3 1 1 5', '0 0 1 1'],
        x => { const [x1, y1, x2, y2] = nums(x); if (x1 === x2) return 'Vertical'; if (y1 === y2) return 'Horizontal'; return ((y2 - y1) * (x2 - x1) > 0) ? 'Positive Slope' : 'Negative Slope'; })
    ],
    jv2: [
      pq('Catalan Number Check',
        'Verify whether a positive integer N is a Catalan number (1, 2, 5, 14, 42, ...).',
        'Read integer N (>=1). Print "Catalan Number" if N is a Catalan number, else "Not Catalan".',
        ['1 <= N <= 10^6'],
        '14', '10', ['1', '5', '42', '132', '20'],
        x => { const n = nums(x)[0]; let c = 1; for (let k = 0; c < n; k++) c = (c * 2 * (2 * k + 1)) / (k + 2); return c === n ? 'Catalan Number' : 'Not Catalan'; }),
      pq('Kaprekar Number Validator',
        'Check if N is a Kaprekar number (e.g., 45^2 = 2025, 20 + 25 = 45).',
        'Read positive integer N. Print "Kaprekar" or "Not Kaprekar".',
        ['1 <= N <= 10^4'],
        '45', '12', ['1', '9', '55', '297', '10'],
        x => { const n = nums(x)[0]; if (n === 1) return 'Kaprekar'; const sq = String(n * n); for (let i = 1; i < sq.length; i++) { const l = Number(sq.slice(0, i)), r = Number(sq.slice(i)); if (r > 0 && l + r === n) return 'Kaprekar'; } return 'Not Kaprekar'; }),
      pq('Roman Numerals to Integer',
        'Convert a valid uppercase Roman numeral string to its integer value.',
        'Read a Roman numeral string (I..MMMCMXCIX). Print its integer value.',
        ['1 <= value <= 3999'],
        'MMDCCLX', 'MCMXCIV', ['III', 'LVIII', 'IX', 'XLII', 'CD'],
        x => { const s = String(x).trim().toUpperCase(), mp = { I: 1, V: 5, X: 10, L: 50, C: 100, D: 500, M: 1000 }; let sum = 0; for (let i = 0; i < s.length; i++) { const v = mp[s[i]] || 0, nx = mp[s[i + 1]] || 0; sum += (v < nx) ? -v : v; } return String(sum); })
    ],
    jv3: [
      pq('Word Frequency in String',
        'Count occurrences of each whitespace-separated word in order of first appearance.',
        'Read a sentence. Print "<word>-<count>" for each distinct word separated by spaces.',
        ['1 <= words <= 50'],
        'apple banana apple', 'one two three', ['hi hi hi', 'java code java', 'a b a c b', 'solo', 'cat dog bird cat'],
        x => { const ws = String(x).trim().split(/\s+/).filter(Boolean), mp = new Map(); for (const w of ws) mp.set(w, (mp.get(w) || 0) + 1); return [...mp.entries()].map(([k, v]) => k + '-' + v).join(' '); }),
      pq('Alphabet Position Sum to Single Digit',
        'Map letters A-Z/a-z to 1-26, sum them, and repeatedly sum digits until a single digit remains.',
        'Read an alphabetic word. Print the final single-digit digital root.',
        ['1 <= length <= 100'],
        'ABC', 'Z', ['JAVA', 'hello', 'az', 'CODE', 'a'],
        x => { let sum = String(x).trim().toUpperCase().replace(/[^A-Z]/g, '').split('').reduce((s, ch) => s + (ch.charCodeAt(0) - 64), 0); while (sum >= 10) sum = String(sum).split('').reduce((s, d) => s + (+d), 0); return String(sum); }),
      pq('Floor and Ceil in Array',
        'Find the largest element <= target (floor) and smallest element >= target (ceil).',
        'Read N, N integers, and target T. Print "<floor> <ceil>" (use -1 if floor or ceil does not exist).',
        ['1 <= N <= 100'],
        '5\n30 20 22 15 10\n25', '3\n10 20 30\n5', ['3\n10 20 30\n35', '4\n5 10 15 20\n10', '1\n8\n8', '4\n2 4 6 8\n5', '3\n1 3 5\n0'],
        x => { const a = nums(x), n = a[0], arr = a.slice(1, 1 + n), t = a[n + 1]; let fl = -1, ce = -1; for (const v of arr) { if (v <= t && (fl === -1 || v > fl)) fl = v; if (v >= t && (ce === -1 || v < ce)) ce = v; } return fl + ' ' + ce; })
    ],
    jv4: [
      pq('Winner of Array Game (LeetCode 1535)',
        'Simulate comparing the first two elements where the larger stays at front until winning K times.',
        'Read N, N distinct integers, and K. Print the winner integer.',
        ['2 <= N <= 100, 1 <= K <= 10^9'],
        '7\n2 1 3 5 4 6 7\n2', '3\n3 2 1\n10', ['4\n1 9 8 2\n1', '5\n1 2 3 4 5\n3', '2\n10 20\n5', '4\n5 3 4 2\n2', '3\n7 1 9\n1'],
        x => { const a = nums(x), n = a[0], arr = a.slice(1, 1 + n), k = a[n + 1]; let cur = arr[0], wins = 0; for (let i = 1; i < arr.length; i++) { if (arr[i] > cur) { cur = arr[i]; wins = 1; } else wins++; if (wins === k) return String(cur); } return String(cur); }),
      pq('Add Minimum Number of Rungs (LC 1936)',
        'Compute minimum rungs needed to climb a ladder without exceeding max step dist.',
        'Read N, N sorted rung heights, and dist. Print minimum rungs to add.',
        ['1 <= N <= 100, 1 <= dist <= 10^5'],
        '4\n1 3 5 10\n2', '3\n3 6 8\n3', ['3\n3 4 6\n2', '1\n5\n1', '3\n2 4 6\n2', '2\n1 10\n3', '4\n4 8 12 16\n4'],
        x => { const a = nums(x), n = a[0], rungs = a.slice(1, 1 + n), dist = a[n + 1]; let prev = 0, add = 0; for (const r of rungs) { if (r - prev > dist) add += Math.floor((r - prev - 1) / dist); prev = r; } return String(add); })
    ]
  };

  function applyPdfImports(CATS) {
    if (!CATS || typeof CATS !== 'object') return { addedByCat: {}, skippedByCat: {} };
    const addedByCat = {};
    const skippedByCat = {};
    for (const [catKey, list] of Object.entries(PDF_BANK)) {
      const cat = CATS[catKey];
      if (!cat || !Array.isArray(cat.qs)) continue;
      addedByCat[catKey] = 0;
      skippedByCat[catKey] = 0;
      let orderCounter = 0;
      for (const item of list) {
        if (isDuplicateQuestion(cat.qs, item)) {
          skippedByCat[catKey]++;
          continue;
        }
        const clone = Object.assign({}, item, { _importOrder: ++orderCounter });
        cat.qs.push(clone);
        addedByCat[catKey]++;
      }
    }
    return { addedByCat, skippedByCat };
  }

  function getOrderedIndices(qs) {
    if (!Array.isArray(qs)) return [];
    const newIdx = [];
    const oldIdx = [];
    for (let i = 0; i < qs.length; i++) {
      if (qs[i] && qs[i]._importOrder != null) newIdx.push(i);
      else oldIdx.push(i);
    }
    newIdx.sort((a, b) => qs[a]._importOrder - qs[b]._importOrder);
    return newIdx.concat(oldIdx);
  }

  const api = { PDF_BANK, applyPdfImports, getOrderedIndices, isDuplicateQuestion };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.GvpPdfQuestions = api;
})(typeof globalThis !== 'undefined' ? globalThis : window);

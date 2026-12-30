const { getAuthSession } = require('./auth-backend');
const { dispatchToWorker, SUPPORTED_LANGS } = require('./lang-runner');
const db = require('./central-db');
const Scoring = require('./assets/js/scoring');
const { saveSubmittedProgram } = require('./code-library-backend');

function makeProblem(id, title, difficulty, description, inputFormat, outputFormat, constraints, sampleInput, expectedOutput, hiddenTests, templates, hint) {
  return {
    id,
    title,
    difficulty,
    description,
    inputFormat,
    outputFormat,
    constraints,
    sampleInput,
    expectedOutput,
    hiddenTests,
    templates,
    hint
  };
}

const DEFAULT_DSA_LEVELS = [
  {
    id: 'dsa1',
    levelNum: 1,
    title: 'Level 1 – Programming Foundations for DSA',
    topics: ['Time and Space Complexity', 'Big O Notation', 'Recursion Basics'],
    overview: 'Solve recursion and complexity foundational coding problems validated against sample and hidden test cases.',
    videos: [],
    codingProblems: [
      makeProblem(
        'dsa1_pdf_1',
        'Insertion Sort (Descending)',
        'Medium',
        'Read N followed by N space-separated integers. Sort them in descending order using Insertion Sort and print the final sorted array.',
        'Line 1: N. Line 2: N integers.',
        'Space-separated integers sorted in descending order.',
        '1 <= N <= 500',
        '5\n32 28 35 30 31',
        '35 32 31 30 28',
        [{ input: '3\n1 2 3', output: '3 2 1' }, { input: '1\n9', output: '9' }, { input: '4\n-5 0 5 -2', output: '5 0 -2 -5' }],
        {
          c: '#include <stdio.h>\nint main(){\n  int n, a[500]; scanf("%d", &n);\n  for(int i=0;i<n;i++) scanf("%d", &a[i]);\n  for(int i=1;i<n;i++){ int key=a[i], j=i-1; while(j>=0 && a[j]<key){ a[j+1]=a[j]; j--; } a[j+1]=key; }\n  for(int i=0;i<n;i++) printf("%d%s", a[i], i+1<n?" ":"");\n  return 0;\n}\n',
          python: 'n = int(input().strip())\narr = list(map(int, input().split()))[:n]\nfor i in range(1, n):\n    key = arr[i]; j = i - 1\n    while j >= 0 and arr[j] < key:\n        arr[j+1] = arr[j]; j -= 1\n    arr[j+1] = key\nprint(" ".join(map(str, arr)))\n',
          cpp: '#include <iostream>\nusing namespace std;\nint main(){\n  int n, a[500]; cin >> n;\n  for(int i=0;i<n;i++) cin >> a[i];\n  for(int i=1;i<n;i++){ int key=a[i], j=i-1; while(j>=0 && a[j]<key){ a[j+1]=a[j]; j--; } a[j+1]=key; }\n  for(int i=0;i<n;i++) cout << a[i] << (i+1<n?" ":"");\n  return 0;\n}\n',
          java: 'import java.util.*;\npublic class Main {\n  public static void main(String[] args){\n    Scanner sc = new Scanner(System.in);\n    int n = sc.nextInt(); int[] a = new int[n];\n    for(int i=0;i<n;i++) a[i] = sc.nextInt();\n    for(int i=1;i<n;i++){ int key=a[i], j=i-1; while(j>=0 && a[j]<key){ a[j+1]=a[j]; j--; } a[j+1]=key; }\n    StringBuilder sb = new StringBuilder();\n    for(int i=0;i<n;i++){ if(sb.length()>0) sb.append(" "); sb.append(a[i]); }\n    System.out.print(sb.toString());\n  }\n}\n'
        },
        'Shift elements smaller than key one position right to maintain descending order.'
      ),
      makeProblem(
        'dsa1_p1',
        'Recursive Sum of Digits',
        'Easy',
        'Read a non-negative integer N and compute the sum of its digits using recursion.',
        'A single integer N (N >= 0).',
        'A single integer representing the sum of digits of N.',
        '0 <= N <= 10^9',
        '1234',
        '10',
        [{ input: '0', output: '0' }, { input: '905', output: '14' }, { input: '9999', output: '36' }],
        {
          c: '#include <stdio.h>\nint sumDigits(int n){\n  if(n == 0) return 0;\n  return (n % 10) + sumDigits(n / 10);\n}\nint main(){\n  int n;\n  scanf("%d", &n);\n  printf("%d", sumDigits(n < 0 ? -n : n));\n  return 0;\n}\n',
          python: 'def sum_digits(n):\n    if n == 0:\n        return 0\n    return (n % 10) + sum_digits(n // 10)\n\nn = int(input().strip())\nprint(sum_digits(abs(n)))\n',
          cpp: '#include <iostream>\nusing namespace std;\nint sumDigits(int n){\n  if(n == 0) return 0;\n  return (n % 10) + sumDigits(n / 10);\n}\nint main(){\n  int n; cin >> n;\n  cout << sumDigits(n < 0 ? -n : n);\n  return 0;\n}\n',
          java: 'import java.util.*;\npublic class Main {\n  static int sumDigits(int n){ return n == 0 ? 0 : (n % 10) + sumDigits(n / 10); }\n  public static void main(String[] args){\n    Scanner sc = new Scanner(System.in);\n    int n = sc.nextInt();\n    System.out.print(sumDigits(Math.abs(n)));\n  }\n}\n'
        },
        'Base case: return 0 when n == 0; recursive step: (n % 10) + sumDigits(n / 10).'
      ),
      makeProblem(
        'dsa1_p2',
        'Recursive Power (x^n)',
        'Easy',
        'Read two integers base x and exponent n (n >= 0) and print x raised to the power n using recursion.',
        'Two space-separated integers x and n.',
        'Single integer equal to x^n.',
        '-10 <= x <= 10, 0 <= n <= 12',
        '2 5',
        '32',
        [{ input: '5 0', output: '1' }, { input: '3 4', output: '81' }, { input: '-2 3', output: '-8' }],
        {
          c: '#include <stdio.h>\nlong power(long x, int n){\n  if(n == 0) return 1;\n  return x * power(x, n - 1);\n}\nint main(){\n  long x; int n;\n  scanf("%ld %d", &x, &n);\n  printf("%ld", power(x, n));\n  return 0;\n}\n',
          python: 'def power(x, n):\n    if n == 0:\n        return 1\n    return x * power(x, n - 1)\n\nx, n = map(int, input().split())\nprint(power(x, n))\n',
          cpp: '#include <iostream>\nusing namespace std;\nlong power(long x, int n){\n  if(n == 0) return 1;\n  return x * power(x, n - 1);\n}\nint main(){\n  long x; int n; cin >> x >> n;\n  cout << power(x, n);\n  return 0;\n}\n',
          java: 'import java.util.*;\npublic class Main {\n  static long power(long x, int n){ return n == 0 ? 1 : x * power(x, n - 1); }\n  public static void main(String[] args){\n    Scanner sc = new Scanner(System.in);\n    long x = sc.nextLong(); int n = sc.nextInt();\n    System.out.print(power(x, n));\n  }\n}\n'
        },
        'Base case: n == 0 returns 1. Divide-and-conquer halves n in O(log n).'
      )
    ]
  },
  {
    id: 'dsa2',
    levelNum: 2,
    title: 'Level 2 – Arrays and Strings',
    topics: ['Array Operations', 'Two Pointers', 'String Manipulation'],
    overview: 'Solve array traversal, two-pointer reversal, and sequence coding problems.',
    videos: [],
    codingProblems: [
      makeProblem(
        'dsa2_pdf_1',
        'Pass the Key to Day',
        'Medium',
        'Simulate passing a key across N days where each person shares after delay days and forgets after forget days; print total people who know the key on day N.',
        'Three integers: n delay forget.',
        'Single integer: total people knowing the key on day n.',
        '2 <= n <= 1000, 1 <= delay < forget <= n',
        '6 2 4',
        '5',
        [{ input: '4 1 3', output: '6' }, { input: '5 1 4', output: '14' }, { input: '3 1 2', output: '2' }],
        {
          c: '#include <stdio.h>\nint main(){\n  int n, d, f; scanf("%d %d %d", &n, &d, &f);\n  long dp[1005]={0}; dp[1]=1; long share=0, ans=0;\n  for(int i=2;i<=n;i++){ if(i-d>=1) share+=dp[i-d]; if(i-f>=1) share-=dp[i-f]; dp[i]=share; }\n  for(int i=n-f+1;i<=n;i++) if(i>=1) ans+=dp[i];\n  printf("%ld", ans);\n  return 0;\n}\n',
          python: 'n, d, f = map(int, input().split())\ndp = [0]*(n+1)\ndp[1] = 1\nshare = 0\nfor i in range(2, n+1):\n    if i - d >= 1: share += dp[i-d]\n    if i - f >= 1: share -= dp[i-f]\n    dp[i] = share\nprint(sum(dp[max(1, n-f+1):n+1]))\n',
          cpp: '#include <iostream>\nusing namespace std;\nint main(){\n  int n, d, f; cin >> n >> d >> f;\n  long dp[1005]={0}; dp[1]=1; long share=0, ans=0;\n  for(int i=2;i<=n;i++){ if(i-d>=1) share+=dp[i-d]; if(i-f>=1) share-=dp[i-f]; dp[i]=share; }\n  for(int i=n-f+1;i<=n;i++) if(i>=1) ans+=dp[i];\n  cout << ans;\n  return 0;\n}\n',
          java: 'import java.util.*;\npublic class Main {\n  public static void main(String[] args){\n    Scanner sc = new Scanner(System.in);\n    int n = sc.nextInt(), d = sc.nextInt(), f = sc.nextInt();\n    long[] dp = new long[n+1]; dp[1] = 1; long share = 0, ans = 0;\n    for(int i=2;i<=n;i++){ if(i-d>=1) share+=dp[i-d]; if(i-f>=1) share-=dp[i-f]; dp[i]=share; }\n    for(int i=Math.max(1, n-f+1);i<=n;i++) ans+=dp[i];\n    System.out.print(ans);\n  }\n}\n'
        },
        'Track newly informed people dp[i] on day i using a sliding share window [i-forget+1, i-delay].'
      ),
      makeProblem(
        'dsa2_p1',
        'Maximum Element in Array',
        'Easy',
        'Read N followed by N space-separated integers. Print the maximum value in the array.',
        'Line 1: integer N. Line 2: N integers.',
        'Single integer representing the maximum value.',
        '1 <= N <= 1000',
        '5\n3 9 2 15 4',
        '15',
        [{ input: '3\n-5 -2 -9', output: '-2' }, { input: '1\n42', output: '42' }, { input: '4\n0 100 99 100', output: '100' }],
        {
          c: '#include <stdio.h>\nint main(){\n  int n, x, mx; scanf("%d", &n);\n  scanf("%d", &mx);\n  for(int i=1;i<n;i++){ scanf("%d", &x); if(x > mx) mx = x; }\n  printf("%d", mx);\n  return 0;\n}\n',
          python: 'n = int(input().strip())\narr = list(map(int, input().split()))[:n]\nprint(max(arr))\n',
          cpp: '#include <iostream>\nusing namespace std;\nint main(){\n  int n, x, mx; cin >> n >> mx;\n  for(int i=1;i<n;i++){ cin >> x; if(x > mx) mx = x; }\n  cout << mx;\n  return 0;\n}\n',
          java: 'import java.util.*;\npublic class Main {\n  public static void main(String[] args){\n    Scanner sc = new Scanner(System.in);\n    int n = sc.nextInt(), mx = sc.nextInt();\n    for(int i=1;i<n;i++){ int x = sc.nextInt(); if(x > mx) mx = x; }\n    System.out.print(mx);\n  }\n}\n'
        },
        'Initialize max with the first element instead of 0 so negative arrays pass.'
      ),
      makeProblem(
        'dsa2_p2',
        'Reverse Array (Two Pointers)',
        'Easy',
        'Read N and N integers. Reverse the array elements in-place and print them space-separated.',
        'Line 1: integer N. Line 2: N integers.',
        'Space-separated integers in reversed order.',
        '1 <= N <= 500',
        '5\n1 2 3 4 5',
        '5 4 3 2 1',
        [{ input: '4\n10 20 30 40', output: '40 30 20 10' }, { input: '1\n9', output: '9' }, { input: '3\n-1 0 1', output: '1 0 -1' }],
        {
          c: '#include <stdio.h>\nint main(){\n  int n, a[500]; scanf("%d", &n);\n  for(int i=0;i<n;i++) scanf("%d", &a[i]);\n  for(int l=0,r=n-1; l<r; l++,r--){ int t=a[l]; a[l]=a[r]; a[r]=t; }\n  for(int i=0;i<n;i++) printf("%d%s", a[i], i+1<n?" ":"");\n  return 0;\n}\n',
          python: 'n = int(input().strip())\narr = list(map(int, input().split()))[:n]\nprint(" ".join(map(str, arr[::-1])))\n',
          cpp: '#include <iostream>\nusing namespace std;\nint main(){\n  int n, a[500]; cin >> n;\n  for(int i=0;i<n;i++) cin >> a[i];\n  for(int i=n-1;i>=0;i--) cout << a[i] << (i>0?" ":"");\n  return 0;\n}\n',
          java: 'import java.util.*;\npublic class Main {\n  public static void main(String[] args){\n    Scanner sc = new Scanner(System.in);\n    int n = sc.nextInt(); int[] a = new int[n];\n    for(int i=0;i<n;i++) a[i] = sc.nextInt();\n    StringBuilder sb = new StringBuilder();\n    for(int i=n-1;i>=0;i--){ if(sb.length()>0) sb.append(" "); sb.append(a[i]); }\n    System.out.print(sb.toString());\n  }\n}\n'
        },
        'Swap elements at indices l and r while incrementing l and decrementing r.'
      )
    ]
  },
  {
    id: 'dsa3',
    levelNum: 3,
    title: 'Level 3 – Linked Lists',
    topics: ['Singly Linked List', 'Node Traversal', 'Linked List Operations'],
    overview: 'Implement linked-node sequence traversal, summation, and search problems.',
    videos: [],
    codingProblems: [
      makeProblem(
        'dsa3_p1',
        'Sum & Count of Linked Nodes Sequence',
        'Easy',
        'Read N node values representing a singly linked list head-to-tail and print "Sum=<total> Count=<n>".',
        'Line 1: N. Line 2: N integers.',
        'Formatted string: Sum=<total> Count=<n>',
        '1 <= N <= 500',
        '3\n4 5 6',
        'Sum=15 Count=3',
        [{ input: '1\n10', output: 'Sum=10 Count=1' }, { input: '4\n-2 5 7 0', output: 'Sum=10 Count=4' }],
        {
          c: '#include <stdio.h>\nint main(){\n  int n, x, sum=0; scanf("%d", &n);\n  for(int i=0;i<n;i++){ scanf("%d", &x); sum += x; }\n  printf("Sum=%d Count=%d", sum, n);\n  return 0;\n}\n',
          python: 'n = int(input().strip())\nvals = list(map(int, input().split()))[:n]\nprint(f"Sum={sum(vals)} Count={len(vals)}")\n',
          cpp: '#include <iostream>\nusing namespace std;\nint main(){\n  int n, x, sum=0; cin >> n;\n  for(int i=0;i<n;i++){ cin >> x; sum += x; }\n  cout << "Sum=" << sum << " Count=" << n;\n  return 0;\n}\n',
          java: 'import java.util.*;\npublic class Main {\n  public static void main(String[] args){\n    Scanner sc = new Scanner(System.in);\n    int n = sc.nextInt(), sum = 0;\n    for(int i=0;i<n;i++) sum += sc.nextInt();\n    System.out.print("Sum=" + sum + " Count=" + n);\n  }\n}\n'
        },
        'Accumulate total sum and node count in a single O(n) pass.'
      ),
      makeProblem(
        'dsa3_p2',
        'Search Key in Linked List Sequence',
        'Easy',
        'Read N node values and a target key K. Print the 0-based position of the first matching node, or -1 if absent.',
        'Line 1: N. Line 2: N node values. Line 3: key K.',
        'Single integer: first 0-based index of K or -1.',
        '1 <= N <= 500',
        '5\n12 24 36 48 60\n36',
        '2',
        [{ input: '4\n5 10 15 20\n7', output: '-1' }, { input: '3\n9 9 9\n9', output: '0' }],
        {
          c: '#include <stdio.h>\nint main(){\n  int n, a[500], k, idx=-1; scanf("%d", &n);\n  for(int i=0;i<n;i++) scanf("%d", &a[i]);\n  scanf("%d", &k);\n  for(int i=0;i<n;i++){ if(a[i]==k){ idx=i; break; } }\n  printf("%d", idx);\n  return 0;\n}\n',
          python: 'n = int(input().strip())\narr = list(map(int, input().split()))[:n]\nk = int(input().strip())\nprint(arr.index(k) if k in arr else -1)\n',
          cpp: '#include <iostream>\nusing namespace std;\nint main(){\n  int n, a[500], k, idx=-1; cin >> n;\n  for(int i=0;i<n;i++) cin >> a[i];\n  cin >> k;\n  for(int i=0;i<n;i++){ if(a[i]==k){ idx=i; break; } }\n  cout << idx;\n  return 0;\n}\n',
          java: 'import java.util.*;\npublic class Main {\n  public static void main(String[] args){\n    Scanner sc = new Scanner(System.in);\n    int n = sc.nextInt(); int[] a = new int[n];\n    for(int i=0;i<n;i++) a[i] = sc.nextInt();\n    int k = sc.nextInt(), ans = -1;\n    for(int i=0;i<n;i++){ if(a[i]==k){ ans=i; break; } }\n    System.out.print(ans);\n  }\n}\n'
        },
        'Walk head-to-tail tracking index and break on first match.'
      )
    ]
  },
  {
    id: 'dsa4',
    levelNum: 4,
    title: 'Level 4 – Stacks and Queues',
    topics: ['Stack Operations', 'Queue Operations', 'LIFO / FIFO'],
    overview: 'Solve LIFO stack reversal, bracket matching, and queue ordering coding problems.',
    videos: [],
    codingProblems: [
      makeProblem(
        'dsa4_p1',
        'Stack LIFO Reverse Print',
        'Easy',
        'Read N integers, push them onto a stack in order, and print them popped in LIFO order.',
        'Line 1: N. Line 2: N integers.',
        'Popped integers separated by single spaces.',
        '1 <= N <= 500',
        '4\n10 20 30 40',
        '40 30 20 10',
        [{ input: '2\n7 9', output: '9 7' }, { input: '3\n1 2 3', output: '3 2 1' }],
        {
          c: '#include <stdio.h>\nint main(){\n  int n, st[500]; scanf("%d", &n);\n  for(int i=0;i<n;i++) scanf("%d", &st[i]);\n  for(int i=n-1;i>=0;i--) printf("%d%s", st[i], i>0?" ":"");\n  return 0;\n}\n',
          python: 'n = int(input().strip())\nst = list(map(int, input().split()))[:n]\nprint(" ".join(str(st.pop()) for _ in range(len(st))))\n',
          cpp: '#include <iostream>\nusing namespace std;\nint main(){\n  int n, st[500]; cin >> n;\n  for(int i=0;i<n;i++) cin >> st[i];\n  for(int i=n-1;i>=0;i--) cout << st[i] << (i>0?" ":"");\n  return 0;\n}\n',
          java: 'import java.util.*;\npublic class Main {\n  public static void main(String[] args){\n    Scanner sc = new Scanner(System.in);\n    int n = sc.nextInt(); int[] st = new int[n];\n    for(int i=0;i<n;i++) st[i] = sc.nextInt();\n    StringBuilder sb = new StringBuilder();\n    for(int i=n-1;i>=0;i--){ if(sb.length()>0) sb.append(" "); sb.append(st[i]); }\n    System.out.print(sb.toString());\n  }\n}\n'
        },
        'Last In First Out means popping from index n-1 down to 0.'
      ),
      makeProblem(
        'dsa4_p2',
        'Balanced Parentheses Stack Validation',
        'Medium',
        'Given a string consisting solely of "(", ")", "{", "}", "[", "]", print "VALID" if brackets are balanced, else "INVALID".',
        'Single bracket string S (no spaces).',
        '"VALID" or "INVALID"',
        '1 <= |S| <= 500',
        '{[()]}',
        'VALID',
        [{ input: '([)]', output: 'INVALID' }, { input: '()[]{}', output: 'VALID' }, { input: '(((', output: 'INVALID' }],
        {
          c: '#include <stdio.h>\n#include <string.h>\nint main(){\n  char s[505], st[505]; scanf("%500s", s);\n  int top = 0, ok = 1, n = strlen(s);\n  for(int i=0;i<n;i++){\n    char c = s[i];\n    if(c==\'(\'||c==\'[\'||c==\'{\') st[top++]=c;\n    else {\n      if(top==0){ ok=0; break; }\n      char o = st[--top];\n      if((c==\')\'&&o!=\'(\')||(c==\']\'&&o!=\'[\')||(c==\'}\'&&o!=\'{\')){ ok=0; break; }\n    }\n  }\n  printf("%s", (ok && top==0) ? "VALID" : "INVALID");\n  return 0;\n}\n',
          python: 's = input().strip()\nst = []\npairs = {")": "(", "]": "[", "}": "{"}\nok = True\nfor ch in s:\n    if ch in "([{":\n        st.append(ch)\n    elif not st or st.pop() != pairs.get(ch):\n        ok = False\n        break\nprint("VALID" if ok and not st else "INVALID")\n',
          cpp: '#include <iostream>\n#include <cstring>\nusing namespace std;\nint main(){\n  char s[505], st[505]; cin >> s;\n  int top = 0, ok = 1, n = strlen(s);\n  for(int i=0;i<n;i++){\n    char c = s[i];\n    if(c==\'(\'||c==\'[\'||c==\'{\') st[top++]=c;\n    else {\n      if(top==0){ ok=0; break; }\n      char o = st[--top];\n      if((c==\')\'&&o!=\'(\')||(c==\']\'&&o!=\'[\')||(c==\'}\'&&o!=\'{\')){ ok=0; break; }\n    }\n  }\n  cout << ((ok && top==0) ? "VALID" : "INVALID");\n  return 0;\n}\n',
          java: 'import java.util.*;\npublic class Main {\n  public static void main(String[] args){\n    Scanner sc = new Scanner(System.in);\n    String s = sc.next();\n    char[] st = new char[s.length()]; int top = 0; boolean ok = true;\n    for(int i=0;i<s.length();i++){\n      char c = s.charAt(i);\n      if(c==\'(\'||c==\'[\'||c==\'{\') st[top++]=c;\n      else { if(top==0){ ok=false; break; } char o=st[--top]; if((c==\')\'&&o!=\'(\')||(c==\']\'&&o!=\'[\')||(c==\'}\'&&o!=\'{\')){ ok=false; break; } }\n    }\n    System.out.print((ok && top==0) ? "VALID" : "INVALID");\n  }\n}\n'
        },
        'Push opening brackets onto the stack and pop-match closing brackets.'
      )
    ]
  },
  {
    id: 'dsa5',
    levelNum: 5,
    title: 'Level 5 – Searching and Sorting Algorithms',
    topics: ['Binary Search', 'Sorting Algorithms', 'Divide & Conquer'],
    overview: 'Implement O(log n) Binary Search and array sorting coding challenges.',
    videos: [],
    codingProblems: [
      makeProblem(
        'dsa5_p1',
        'Binary Search Target Index',
        'Easy',
        'Read N, N sorted ascending integers, and target X. Print 0-based index of X or -1 if not found.',
        'Line 1: N. Line 2: N sorted integers. Line 3: target X.',
        '0-based index or -1.',
        '1 <= N <= 500',
        '5\n2 4 6 8 10\n8',
        '3',
        [{ input: '4\n1 3 5 7\n6', output: '-1' }, { input: '3\n10 20 30\n10', output: '0' }],
        {
          c: '#include <stdio.h>\nint main(){\n  int n, a[500], x; scanf("%d", &n);\n  for(int i=0;i<n;i++) scanf("%d", &a[i]);\n  scanf("%d", &x);\n  int l=0, r=n-1, ans=-1;\n  while(l<=r){ int m=l+(r-l)/2; if(a[m]==x){ans=m;break;} if(a[m]<x) l=m+1; else r=m-1; }\n  printf("%d", ans);\n  return 0;\n}\n',
          python: 'n = int(input().strip())\na = list(map(int, input().split()))[:n]\nx = int(input().strip())\nl, r, ans = 0, n - 1, -1\nwhile l <= r:\n    m = (l + r) // 2\n    if a[m] == x:\n        ans = m\n        break\n    elif a[m] < x:\n        l = m + 1\n    else:\n        r = m - 1\nprint(ans)\n',
          cpp: '#include <iostream>\nusing namespace std;\nint main(){\n  int n, a[500], x; cin >> n;\n  for(int i=0;i<n;i++) cin >> a[i];\n  cin >> x;\n  int l=0, r=n-1, ans=-1;\n  while(l<=r){ int m=l+(r-l)/2; if(a[m]==x){ans=m;break;} if(a[m]<x) l=m+1; else r=m-1; }\n  cout << ans;\n  return 0;\n}\n',
          java: 'import java.util.*;\npublic class Main {\n  public static void main(String[] args){\n    Scanner sc = new Scanner(System.in);\n    int n = sc.nextInt(); int[] a = new int[n];\n    for(int i=0;i<n;i++) a[i] = sc.nextInt();\n    int x = sc.nextInt(), l = 0, r = n - 1, ans = -1;\n    while(l <= r){ int m = l + (r - l) / 2; if(a[m]==x){ans=m;break;} if(a[m]<x) l=m+1; else r=m-1; }\n    System.out.print(ans);\n  }\n}\n'
        },
        'Compute mid = l + (r - l) / 2 and discard half each iteration.'
      ),
      makeProblem(
        'dsa5_p2',
        'Sort Array in Ascending Order',
        'Easy',
        'Read N and N integers. Sort them in non-decreasing order and print separated by spaces.',
        'Line 1: N. Line 2: N integers.',
        'Sorted integers separated by spaces.',
        '1 <= N <= 500',
        '5\n9 1 5 3 2',
        '1 2 3 5 9',
        [{ input: '4\n40 -10 20 0', output: '-10 0 20 40' }, { input: '3\n3 2 1', output: '1 2 3' }],
        {
          c: '#include <stdio.h>\nint main(){\n  int n, a[500]; scanf("%d", &n);\n  for(int i=0;i<n;i++) scanf("%d", &a[i]);\n  for(int i=0;i<n;i++) for(int j=0;j<n-1-i;j++) if(a[j]>a[j+1]){ int t=a[j]; a[j]=a[j+1]; a[j+1]=t; }\n  for(int i=0;i<n;i++) printf("%d%s", a[i], i+1<n?" ":"");\n  return 0;\n}\n',
          python: 'n = int(input().strip())\na = sorted(list(map(int, input().split()))[:n])\nprint(" ".join(map(str, a)))\n',
          cpp: '#include <iostream>\nusing namespace std;\nint main(){\n  int n, a[500]; cin >> n;\n  for(int i=0;i<n;i++) cin >> a[i];\n  for(int i=0;i<n;i++) for(int j=0;j<n-1-i;j++) if(a[j]>a[j+1]){ int t=a[j]; a[j]=a[j+1]; a[j+1]=t; }\n  for(int i=0;i<n;i++) cout << a[i] << (i+1<n?" ":"");\n  return 0;\n}\n',
          java: 'import java.util.*;\npublic class Main {\n  public static void main(String[] args){\n    Scanner sc = new Scanner(System.in);\n    int n = sc.nextInt(); int[] a = new int[n];\n    for(int i=0;i<n;i++) a[i] = sc.nextInt();\n    for(int i=0;i<n;i++) for(int j=0;j<n-1-i;j++) if(a[j]>a[j+1]){ int t=a[j]; a[j]=a[j+1]; a[j+1]=t; }\n    StringBuilder sb = new StringBuilder();\n    for(int i=0;i<n;i++){ if(sb.length()>0) sb.append(" "); sb.append(a[i]); }\n    System.out.print(sb.toString());\n  }\n}\n'
        },
        'Any standard sort (Bubble/Selection/Insertion/Merge) yields sorted order.'
      )
    ]
  },
  {
    id: 'dsa6',
    levelNum: 6,
    title: 'Level 6 – Trees and Heaps',
    topics: ['Binary Trees', 'Tree Height', 'Heap Parent-Child Indexing'],
    overview: 'Solve binary tree depth and min-heap property validation problems.',
    videos: [],
    codingProblems: [
      makeProblem(
        'dsa6_p1',
        'Complete Binary Tree Height',
        'Easy',
        'Given node count N of a complete binary tree (N >= 1), print its number of levels (floor(log2(N)) + 1).',
        'Single integer N (N >= 1).',
        'Height in levels.',
        '1 <= N <= 10^9',
        '7',
        '3',
        [{ input: '1', output: '1' }, { input: '8', output: '4' }, { input: '15', output: '4' }],
        {
          c: '#include <stdio.h>\nint main(){\n  int n, lv=0; scanf("%d", &n);\n  while(n > 0){ lv++; n /= 2; }\n  printf("%d", lv);\n  return 0;\n}\n',
          python: 'n = int(input().strip())\nlv = 0\nwhile n > 0:\n    lv += 1\n    n //= 2\nprint(lv)\n',
          cpp: '#include <iostream>\nusing namespace std;\nint main(){\n  int n, lv=0; cin >> n;\n  while(n > 0){ lv++; n /= 2; }\n  cout << lv;\n  return 0;\n}\n',
          java: 'import java.util.*;\npublic class Main {\n  public static void main(String[] args){\n    Scanner sc = new Scanner(System.in);\n    int n = sc.nextInt(), lv = 0;\n    while(n > 0){ lv++; n /= 2; }\n    System.out.print(lv);\n  }\n}\n'
        },
        'Count repeated integer divisions by 2 until n hits 0.'
      ),
      makeProblem(
        'dsa6_p2',
        'Validate Min-Heap Array Property',
        'Medium',
        'Given N and N array values (0-indexed), print "YES" if it satisfies the Min-Heap invariant arr[i] <= arr[2i+1] and arr[i] <= arr[2i+2], else "NO".',
        'Line 1: N. Line 2: N integers.',
        '"YES" or "NO"',
        '1 <= N <= 500',
        '5\n1 3 5 7 9',
        'YES',
        [{ input: '5\n10 5 6 8 9', output: 'NO' }, { input: '3\n2 4 4', output: 'YES' }],
        {
          c: '#include <stdio.h>\nint main(){\n  int n, a[500], ok=1; scanf("%d", &n);\n  for(int i=0;i<n;i++) scanf("%d", &a[i]);\n  for(int i=0;i<n;i++){\n    if(2*i+1 < n && a[i] > a[2*i+1]) ok = 0;\n    if(2*i+2 < n && a[i] > a[2*i+2]) ok = 0;\n  }\n  printf("%s", ok ? "YES" : "NO");\n  return 0;\n}\n',
          python: 'n = int(input().strip())\na = list(map(int, input().split()))[:n]\nok = all((2*i+1 >= n or a[i] <= a[2*i+1]) and (2*i+2 >= n or a[i] <= a[2*i+2]) for i in range(n))\nprint("YES" if ok else "NO")\n',
          cpp: '#include <iostream>\nusing namespace std;\nint main(){\n  int n, a[500], ok=1; cin >> n;\n  for(int i=0;i<n;i++) cin >> a[i];\n  for(int i=0;i<n;i++){ if(2*i+1<n && a[i]>a[2*i+1]) ok=0; if(2*i+2<n && a[i]>a[2*i+2]) ok=0; }\n  cout << (ok ? "YES" : "NO");\n  return 0;\n}\n',
          java: 'import java.util.*;\npublic class Main {\n  public static void main(String[] args){\n    Scanner sc = new Scanner(System.in);\n    int n = sc.nextInt(); int[] a = new int[n];\n    for(int i=0;i<n;i++) a[i] = sc.nextInt();\n    boolean ok = true;\n    for(int i=0;i<n;i++){ if(2*i+1<n && a[i]>a[2*i+1]) ok=false; if(2*i+2<n && a[i]>a[2*i+2]) ok=false; }\n    System.out.print(ok ? "YES" : "NO");\n  }\n}\n'
        },
        'Check left child (2*i+1) and right child (2*i+2) for every parent index.'
      )
    ]
  },
  {
    id: 'dsa7',
    levelNum: 7,
    title: 'Level 7 – Graphs and Hashing',
    topics: ['Graph Representation', 'Degree Counting', 'Hash Bucketing'],
    overview: 'Solve graph adjacency/degree calculations and frequency hashing problems.',
    videos: [],
    codingProblems: [
      makeProblem(
        'dsa7_p1',
        'Undirected Graph Degree Sum',
        'Easy',
        'Read V vertices and E undirected edges (u v). Print the sum of all vertex degrees across the graph.',
        'Line 1: V E. Next E lines: u v.',
        'Single integer equal to total degree sum.',
        '1 <= V <= 100, 0 <= E <= 500',
        '4 3\n0 1\n1 2\n2 3',
        '6',
        [{ input: '5 5\n0 1\n1 2\n2 3\n3 4\n4 0', output: '10' }, { input: '3 0', output: '0' }],
        {
          c: '#include <stdio.h>\nint main(){\n  int v, e, a, b; scanf("%d %d", &v, &e);\n  for(int i=0;i<e;i++) scanf("%d %d", &a, &b);\n  printf("%d", 2 * e);\n  return 0;\n}\n',
          python: 'v, e = map(int, input().split())\nfor _ in range(e):\n    input()\nprint(2 * e)\n',
          cpp: '#include <iostream>\nusing namespace std;\nint main(){\n  int v, e, a, b; cin >> v >> e;\n  for(int i=0;i<e;i++) cin >> a >> b;\n  cout << 2 * e;\n  return 0;\n}\n',
          java: 'import java.util.*;\npublic class Main {\n  public static void main(String[] args){\n    Scanner sc = new Scanner(System.in);\n    int v = sc.nextInt(), e = sc.nextInt();\n    for(int i=0;i<e;i++){ sc.nextInt(); sc.nextInt(); }\n    System.out.print(2 * e);\n  }\n}\n'
        },
        'By the Handshaking Lemma, every undirected edge contributes +2 to total degrees.'
      ),
      makeProblem(
        'dsa7_p2',
        'Most Frequent Element (Frequency Hash)',
        'Medium',
        'Read N integers in range 0..1000 and print the value that occurs most frequently (smallest value on tie).',
        'Line 1: N. Line 2: N integers.',
        'Single integer: most frequent value.',
        '1 <= N <= 500, 0 <= arr[i] <= 1000',
        '6\n4 2 4 1 2 4',
        '4',
        [{ input: '4\n5 3 5 3', output: '3' }, { input: '1\n99', output: '99' }],
        {
          c: '#include <stdio.h>\nint main(){\n  int n, x, cnt[1001]={0}; scanf("%d", &n);\n  for(int i=0;i<n;i++){ scanf("%d", &x); if(x>=0 && x<=1000) cnt[x]++; }\n  int bestVal=0, bestCnt=-1;\n  for(int v=0;v<=1000;v++) if(cnt[v] > bestCnt){ bestCnt=cnt[v]; bestVal=v; }\n  printf("%d", bestVal);\n  return 0;\n}\n',
          python: 'n = int(input().strip())\narr = list(map(int, input().split()))[:n]\nfreq = {}\nfor x in arr: freq[x] = freq.get(x, 0) + 1\nprint(sorted(freq.items(), key=lambda kv: (-kv[1], kv[0]))[0][0])\n',
          cpp: '#include <iostream>\nusing namespace std;\nint main(){\n  int n, x, cnt[1001]={0}; cin >> n;\n  for(int i=0;i<n;i++){ cin >> x; if(x>=0 && x<=1000) cnt[x]++; }\n  int bestVal=0, bestCnt=-1;\n  for(int v=0;v<=1000;v++) if(cnt[v] > bestCnt){ bestCnt=cnt[v]; bestVal=v; }\n  cout << bestVal;\n  return 0;\n}\n',
          java: 'import java.util.*;\npublic class Main {\n  public static void main(String[] args){\n    Scanner sc = new Scanner(System.in);\n    int n = sc.nextInt(); int[] cnt = new int[1001];\n    for(int i=0;i<n;i++){ int x=sc.nextInt(); if(x>=0&&x<=1000) cnt[x]++; }\n    int bv=0, bc=-1;\n    for(int v=0;v<=1000;v++) if(cnt[v]>bc){ bc=cnt[v]; bv=v; }\n    System.out.print(bv);\n  }\n}\n'
        },
        'Maintain a hash / frequency table and pick max count with ascending value tie-breaker.'
      )
    ]
  },
  {
    id: 'dsa8',
    levelNum: 8,
    title: 'Level 8 – Advanced Algorithms',
    topics: ['Dynamic Programming', 'Greedy Algorithms', 'Optimization'],
    overview: 'Solve DP recurrence and greedy optimization coding challenges.',
    videos: [],
    codingProblems: [
      makeProblem(
        'dsa8_p1',
        'Nth Fibonacci via Dynamic Programming',
        'Easy',
        'Read integer N (0 <= N <= 40) and compute F(N) where F(0)=0, F(1)=1, F(n)=F(n-1)+F(n-2).',
        'Single integer N.',
        'Single integer F(N).',
        '0 <= N <= 40',
        '10',
        '55',
        [{ input: '0', output: '0' }, { input: '7', output: '13' }, { input: '20', output: '6765' }],
        {
          c: '#include <stdio.h>\nint main(){\n  int n; scanf("%d", &n);\n  if(n<=1){ printf("%d", n); return 0; }\n  long a=0, b=1, c=0;\n  for(int i=2;i<=n;i++){ c=a+b; a=b; b=c; }\n  printf("%ld", b);\n  return 0;\n}\n',
          python: 'n = int(input().strip())\na, b = 0, 1\nfor _ in range(n): a, b = b, a + b\nprint(a)\n',
          cpp: '#include <iostream>\nusing namespace std;\nint main(){\n  int n; cin >> n;\n  if(n<=1){ cout << n; return 0; }\n  long a=0, b=1, c=0;\n  for(int i=2;i<=n;i++){ c=a+b; a=b; b=c; }\n  cout << b;\n  return 0;\n}\n',
          java: 'import java.util.*;\npublic class Main {\n  public static void main(String[] args){\n    Scanner sc = new Scanner(System.in);\n    int n = sc.nextInt();\n    long a = 0, b = 1;\n    for(int i=0;i<n;i++){ long t = a + b; a = b; b = t; }\n    System.out.print(a);\n  }\n}\n'
        },
        'Iterate bottom-up keeping only previous two states.'
      ),
      makeProblem(
        'dsa8_p2',
        'Minimum Coins Greedy Change',
        'Medium',
        'Using standard Indian coin/note denominations [1, 2, 5, 10, 20, 50, 100, 500], print the minimum count of coins/notes needed to make amount A.',
        'Single positive integer A.',
        'Minimum coin/note count.',
        '1 <= A <= 10^5',
        '93',
        '5',
        [{ input: '1000', output: '2' }, { input: '7', output: '2' }, { input: '1', output: '1' }],
        {
          c: '#include <stdio.h>\nint main(){\n  int a, coins=0; scanf("%d", &a);\n  int d[8] = {500,100,50,20,10,5,2,1};\n  for(int i=0;i<8;i++){ coins += a / d[i]; a %= d[i]; }\n  printf("%d", coins);\n  return 0;\n}\n',
          python: 'a = int(input().strip())\ncoins = 0\nfor d in [500,100,50,20,10,5,2,1]:\n    coins += a // d\n    a %= d\nprint(coins)\n',
          cpp: '#include <iostream>\nusing namespace std;\nint main(){\n  int a, coins=0; cin >> a;\n  int d[8] = {500,100,50,20,10,5,2,1};\n  for(int i=0;i<8;i++){ coins += a / d[i]; a %= d[i]; }\n  cout << coins;\n  return 0;\n}\n',
          java: 'import java.util.*;\npublic class Main {\n  public static void main(String[] args){\n    Scanner sc = new Scanner(System.in);\n    int a = sc.nextInt(), coins = 0;\n    int[] d = {500,100,50,20,10,5,2,1};\n    for(int x : d){ coins += a / x; a %= x; }\n    System.out.print(coins);\n  }\n}\n'
        },
        'Greedily take as many of the largest denomination <= remaining amount.'
      )
    ]
  }
];

function normOut(s) {
  return String(s == null ? '' : s)
    .split('\n')
    .map(l => l.replace(/\s+$/, ''))
    .join('\n')
    .trim();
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

function isC2C3DoneForDsa(portalRec) {
  const prog = (portalRec && portalRec.prog) || {};
  const c2 = (prog.c2 && prog.c2.done) || {};
  const c3 = (prog.c3 && prog.c3.done) || {};
  let c2Ok = true;
  for (let s = 1; s <= 28; s++) if (c2[s] == null || !Scoring.isPassingScore(c2[s], 100)) { c2Ok = false; break; }
  let c3Ok = true;
  for (let s = 1; s <= 26; s++) if (c3[s] == null || !Scoring.isPassingScore(c3[s], 100)) { c3Ok = false; break; }
  return { c2Ok, c3Ok, c2c3Ok: c2Ok && c3Ok };
}

function normalizeLevelProblems(lv, fallbackIdx) {
  const def = DEFAULT_DSA_LEVELS[fallbackIdx];
  if (Array.isArray(lv.codingProblems) && lv.codingProblems.length) {
    return lv.codingProblems;
  }
  if (lv.codingExercise && typeof lv.codingExercise === 'object') {
    const ex = lv.codingExercise;
    return [{
      id: `${lv.id || ('dsa' + (fallbackIdx + 1))}_p1`,
      title: ex.title || 'DSA Coding Problem',
      difficulty: 'Medium',
      description: ex.prompt || '',
      inputFormat: 'Standard Input',
      outputFormat: 'Standard Output',
      constraints: 'Standard runtime constraints apply',
      sampleInput: ex.sampleInput || '',
      expectedOutput: ex.expectedOutput || '',
      hiddenTests: Array.isArray(ex.hiddenTests) ? ex.hiddenTests : [],
      templates: { c: ex.cTemplate || '', python: '', cpp: '', java: '' },
      hint: ex.hint || ''
    }];
  }
  return def ? def.codingProblems : [];
}

async function getDsaCurriculumState(studentKey) {
  const saved = (await db.getPortalMeta('dsa_curriculum', null)) || {};
  const settings = (await db.getPortalMeta('settings', {})) || {};
  const levelsRaw = Array.isArray(saved.levels) && saved.levels.length ? saved.levels : DEFAULT_DSA_LEVELS;
  const prereqMode = 'open';
  const manualUnlock = true;
  const rootUnlocked = true;
  const lockReason = '';
  const progMap = studentKey ? await db.getDsaProgressMap(studentKey) : {};

  const levels = levelsRaw.map((lv, idx) => {
    const lid = String(lv.id || `dsa${idx + 1}`);
    const p = progMap[lid] || {};
    const problems = normalizeLevelProblems(lv, idx);
    const problemsPassed = (p.problemsPassed && typeof p.problemsPassed === 'object') ? p.problemsPassed : {};
    if (p.codingPassed === true && problems[0] && !problemsPassed[problems[0].id]) {
      problemsPassed[problems[0].id] = true;
    }
    const passedCount = problems.filter(pr => !!problemsPassed[pr.id]).length;
    const unlocked = true;

    return {
      id: lid,
      levelNum: idx + 1,
      title: lv.title,
      topics: Array.isArray(lv.topics) ? lv.topics : [],
      overview: lv.overview || '',
      videos: Array.isArray(lv.videos) ? lv.videos : [],
      codingProblems: problems.map(pr => {
        const clone = Object.assign({}, pr);
        clone.hiddenTestCount = Array.isArray(pr.hiddenTests) ? pr.hiddenTests.length : 0;
        delete clone.hiddenTests;
        return clone;
      }),
      unlocked,
      lockReason: '',
      progress: {
        videosWatched: p.videosWatched || {},
        problemsPassed,
        passedCount,
        totalProblems: problems.length,
        codingPassed: problems.length > 0 ? passedCount >= problems.length : !!p.codingPassed,
        assessment: p.assessment || null
      }
    };
  });

  return {
    prereqMode,
    manualUnlock,
    rootUnlocked,
    lockReason,
    levels
  };
}

async function evaluateProblemSubmission(problem, lang, code, clientResults) {
  const cleanLang = String(lang || 'c').trim().toLowerCase();
  const cleanCode = String(code || '').trim();
  if (!cleanCode) {
    return { ok: false, err: 'Please write code before submitting.' };
  }
  const cases = [
    { name: 'Sample Test Case', isHidden: false, input: String(problem.sampleInput || ''), expected: String(problem.expectedOutput || '') },
    ...(Array.isArray(problem.hiddenTests) ? problem.hiddenTests : []).map((t, i) => ({
      name: `Hidden Test Case ${i + 1}`,
      isHidden: true,
      input: String(t.input || ''),
      expected: String(t.output || '')
    }))
  ];

  let execResults = [];
  if (SUPPORTED_LANGS.has(cleanLang)) {
    const inputs = cases.map(c => c.input);
    const out = await dispatchToWorker(cleanLang, cleanCode, inputs, 12000);
    if (out.error) {
      return { ok: false, err: out.error };
    }
    execResults = out.results || [];
  } else if (cleanLang === 'c') {
    if (!/\bmain\s*\(/.test(cleanCode)) {
      return { ok: false, err: 'C solution must define main().' };
    }
    if (!Array.isArray(clientResults) || clientResults.length < cases.length) {
      return { ok: false, err: 'Run C test cases first before submitting.' };
    }
    execResults = clientResults;
  } else {
    return { ok: false, err: 'Unsupported language for DSA problem.' };
  }

  let passedCount = 0;
  const testResults = cases.map((tc, i) => {
    const got = execResults[i] || { ok: false, out: '', err: 'No output' };
    const actual = got.ok ? String(got.out || '') : (got.err || '(runtime/compile error)');
    const passed = !!got.ok && normOut(actual) === normOut(tc.expected);
    if (passed) passedCount++;
    return {
      name: tc.name,
      isHidden: tc.isHidden,
      input: tc.isHidden ? '(Hidden)' : tc.input,
      expected: tc.isHidden ? '(Hidden)' : tc.expected,
      actual: tc.isHidden ? (passed ? 'Matched ✓' : 'Mismatch ✗') : actual,
      passed,
      err: got.err || ''
    };
  });

  const evalScore = Scoring.scoreTestCases(passedCount, cases.length, { requireAll: true });

  return {
    ok: true,
    allPassed: evalScore.passed,
    passedCount: evalScore.passedCases,
    totalCount: evalScore.totalCases,
    marksPerTestCase: evalScore.marksPerCase,
    score: evalScore.score,
    maxScore: evalScore.maxScore,
    status: evalScore.status,
    testResults
  };
}

async function handleDsaAndCourseRoute(req, reqUrl, res, sendJson, isAdminAuthorized) {
  const pathname = reqUrl.pathname;

  if (req.method === 'GET' && pathname === '/api/courses/meta') {
    const overrides = (await db.getPortalMeta('course_catalog_overrides', {})) || {};
    sendJson(res, 200, { ok: true, overrides });
    return true;
  }

  if (req.method === 'POST' && pathname === '/api/admin/courses/customize') {
    if (!isAdminAuthorized || !(await isAdminAuthorized(req))) {
      sendJson(res, 401, { ok: false, err: 'Admin authentication required.' });
      return true;
    }
    const body = await readJsonBody(req);
    const cur = (await db.getPortalMeta('course_catalog_overrides', {})) || {};
    if (body.reset === true && body.courseKey) {
      delete cur[String(body.courseKey)];
    } else if (body.courseKey) {
      const ck = String(body.courseKey).trim();
      cur[ck] = {
        title: String(body.title || '').trim().slice(0, 80),
        desc: String(body.desc || '').trim().slice(0, 200),
        img: String(body.img || '').trim().slice(0, 260)
      };
    }
    await db.setPortalMeta('course_catalog_overrides', cur);
    sendJson(res, 200, { ok: true, overrides: cur });
    return true;
  }

  if (req.method === 'GET' && pathname === '/api/dsa/curriculum') {
    const sess = await getAuthSession(req);
    const studentKey = sess ? (sess.uid || sess.username || sess.email) : '';
    const state = await getDsaCurriculumState(studentKey);
    sendJson(res, 200, Object.assign({ ok: true }, state));
    return true;
  }

  if (req.method === 'POST' && pathname === '/api/admin/dsa/curriculum') {
    if (!isAdminAuthorized || !(await isAdminAuthorized(req))) {
      sendJson(res, 401, { ok: false, err: 'Admin authentication required.' });
      return true;
    }
    const body = await readJsonBody(req);
    const saved = (await db.getPortalMeta('dsa_curriculum', null)) || { prereqMode: 'open', levels: DEFAULT_DSA_LEVELS };
    let levels = Array.isArray(saved.levels) && saved.levels.length ? saved.levels.map((x, idx) => Object.assign({}, x, { codingProblems: normalizeLevelProblems(x, idx) })) : DEFAULT_DSA_LEVELS.map(x => Object.assign({}, x));
    const prereqMode = 'open';

    if (body.action === 'upsert-level') {
      const lid = String(body.id || '').trim() || ('dsa_' + Date.now());
      const title = String(body.title || '').trim().slice(0, 120);
      const topics = Array.isArray(body.topics)
        ? body.topics.map(x => String(x || '').trim()).filter(Boolean)
        : String(body.topics || '').split(/[\n,]+/).map(x => x.trim()).filter(Boolean);
      const overview = String(body.overview || '').trim().slice(0, 400);
      if (!title) {
        sendJson(res, 400, { ok: false, err: 'Level title is required.' });
        return true;
      }
      const idx = levels.findIndex(l => l.id === lid);
      if (idx >= 0) {
        levels[idx] = Object.assign({}, levels[idx], { title, topics, overview: overview || levels[idx].overview });
        delete levels[idx].practiceMcqs;
      } else {
        levels.push({ id: lid, levelNum: levels.length + 1, title, topics, overview, videos: [], codingProblems: [] });
      }
    } else if (body.action === 'remove-level') {
      const lid = String(body.id || '').trim();
      levels = levels.filter(l => l.id !== lid);
    } else if (body.action === 'add-video') {
      const lid = String(body.id || '').trim();
      const vTitle = String(body.videoTitle || '').trim().slice(0, 140);
      const vUrl = String(body.videoUrl || '').trim().slice(0, 300);
      if (!vTitle || !vUrl) {
        sendJson(res, 400, { ok: false, err: 'Video title and URL are required.' });
        return true;
      }
      const lv = levels.find(l => l.id === lid);
      if (!lv) {
        sendJson(res, 404, { ok: false, err: 'Target DSA level not found.' });
        return true;
      }
      lv.videos = Array.isArray(lv.videos) ? lv.videos : [];
      lv.videos.push({ id: 'dv_' + Date.now(), title: vTitle, url: vUrl, addedAt: Date.now() });
    } else if (body.action === 'remove-video') {
      const lid = String(body.id || '').trim();
      const vidId = String(body.videoId || '').trim();
      const lv = levels.find(l => l.id === lid);
      if (lv && Array.isArray(lv.videos)) {
        lv.videos = lv.videos.filter(v => v.id !== vidId);
      }
    } else if (body.action === 'reset-default') {
      levels = DEFAULT_DSA_LEVELS.map(x => Object.assign({}, x));
    }

    await db.setPortalMeta('dsa_curriculum', { prereqMode, levels });
    const state = await getDsaCurriculumState('');
    sendJson(res, 200, Object.assign({ ok: true }, state));
    return true;
  }

  if (pathname === '/api/dsa/video-watch' || pathname === '/api/dsa/assess') {
    const sess = await getAuthSession(req);
    if (!sess) {
      sendJson(res, 401, { ok: false, err: 'Please sign in to record DSA progress.' });
      return true;
    }
    const body = await readJsonBody(req);
    const studentKey = sess.uid || sess.username || sess.email;
    const levelId = String(body.levelId || '').trim();
    const state = await getDsaCurriculumState(studentKey);
    const lv = state.levels.find(l => l.id === levelId);
    if (!lv) {
      sendJson(res, 404, { ok: false, err: 'DSA level not found.' });
      return true;
    }
    if (!lv.unlocked) {
      sendJson(res, 403, { ok: false, err: lv.lockReason || 'This DSA level is currently locked.' });
      return true;
    }

    const curMap = await db.getDsaProgressMap(studentKey);
    const rec = Object.assign({ videosWatched: {}, problemsPassed: {}, codingPassed: false, assessment: null }, curMap[levelId] || {});
    delete rec.mcqScore;

    if (pathname === '/api/dsa/video-watch') {
      if (body.videoId) {
        rec.videosWatched[String(body.videoId)] = Date.now();
        await db.saveDsaLevelProgress(studentKey, levelId, rec);
      }
      const updated = await getDsaCurriculumState(studentKey);
      sendJson(res, 200, Object.assign({ ok: true }, updated));
      return true;
    }

    if (pathname === '/api/dsa/assess') {
      const problemId = String(body.problemId || (lv.codingProblems[0] && lv.codingProblems[0].id) || '').trim();
      const prob = lv.codingProblems.find(p => p.id === problemId);
      if (!prob) {
        sendJson(res, 404, { ok: false, err: 'Coding problem not found in this DSA level.' });
        return true;
      }

      const evalRes = await evaluateProblemSubmission(prob, body.lang || 'c', body.code, body.clientResults);
      if (!evalRes.ok) {
        sendJson(res, 400, { ok: false, err: evalRes.err });
        return true;
      }

      if (!rec.problemsPassed || typeof rec.problemsPassed !== 'object') rec.problemsPassed = {};
      if (!rec.problemScores || typeof rec.problemScores !== 'object') rec.problemScores = {};
      const prevProb = rec.problemScores[prob.id];
      if (!prevProb || evalRes.passedCount >= Number(prevProb.passedCount || 0)) {
        rec.problemScores[prob.id] = {
          passedCount: evalRes.passedCount,
          totalCount: evalRes.totalCount,
          score: evalRes.score,
          maxScore: evalRes.maxScore,
          status: evalRes.status
        };
      }
      if (evalRes.allPassed) {
        rec.problemsPassed[prob.id] = true;
      }

      const totalProblems = lv.codingProblems.length;
      const passedProblems = lv.codingProblems.filter(p => !!rec.problemsPassed[p.id]).length;
      const levelEval = Scoring.evaluateAssessment(
        lv.codingProblems.map(p => {
          const ps = rec.problemScores[p.id];
          const pTotal = 1 + (Array.isArray(p.hiddenTests) ? p.hiddenTests.length : 0);
          if (ps) return { passedCount: ps.passedCount, totalCount: ps.totalCount || pTotal };
          return { passedCount: rec.problemsPassed[p.id] ? pTotal : 0, totalCount: pTotal };
        }),
        { requireAll: true }
      );
      const levelPassed = totalProblems > 0 && passedProblems >= totalProblems;
      rec.codingPassed = levelPassed;
      rec.assessment = {
        earned: passedProblems,
        total: totalProblems,
        passedCases: levelEval.passedCases,
        totalCases: levelEval.totalCases,
        score: levelEval.score,
        maxScore: levelEval.maxScore,
        pct: totalProblems > 0 ? Math.round((passedProblems / totalProblems) * 100) : 0,
        status: levelPassed ? 'PASS' : 'NOT PASS',
        passed: levelPassed,
        at: Date.now()
      };
      await db.saveDsaLevelProgress(studentKey, levelId, rec);
      try {
        const sampleRes = Array.isArray(evalRes.testResults) ? evalRes.testResults[0] : null;
        const dsaOut = sampleRes ? (sampleRes.actual || sampleRes.err || '') : '';
        await saveSubmittedProgram(studentKey, {
          language: body.lang || 'c',
          programKey: `dsa_${prob.id}`,
          courseName: 'DSA',
          courseLevel: lv.title || `DSA ${levelId}`,
          levelNumber: Number(lv.levelNum || 0),
          programName: prob.title,
          questionText: prob.description || '',
          sourceCode: String(body.code || ''),
          latestOutput: dsaOut,
          submissionStatus: 'SUBMITTED',
          completionStatus: evalRes.allPassed ? 'Completed' : 'NOT PASS',
          testResults: {
            passedCases: evalRes.passedCount,
            totalCases: evalRes.totalCount,
            score: evalRes.score,
            maxScore: evalRes.maxScore
          }
        }, sess);
      } catch (_) { }

      const updated = await getDsaCurriculumState(studentKey);
      sendJson(res, 200, Object.assign({
        ok: true,
        problemId: prob.id,
        allPassed: evalRes.allPassed,
        passedCount: evalRes.passedCount,
        totalCount: evalRes.totalCount,
        marksPerTestCase: evalRes.marksPerTestCase,
        score: evalRes.score,
        maxScore: evalRes.maxScore,
        status: evalRes.status,
        testResults: evalRes.testResults,
        assessment: rec.assessment
      }, updated));
      return true;
    }
  }

  return false;
}

module.exports = {
  DEFAULT_DSA_LEVELS,
  getDsaCurriculumState,
  handleDsaAndCourseRoute
};

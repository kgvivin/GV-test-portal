const fs = require('fs');
const path = require('path');
const { transform: sucraseTransform } = require('sucrase');
const { dispatchToWorker } = require('./lang-runner');

const STORE_PATH = path.join(__dirname, 'portal-store.json');

const PROG_TRACKS = {
  c2: { sets: 28, lang: 'c' },
  c3: { sets: 26, lang: 'c' },
  py1: { sets: 5, lang: 'python', family: 'py', level: 1, req: null },
  py2: { sets: 5, lang: 'python', family: 'py', level: 2, req: 'py1' },
  py3: { sets: 5, lang: 'python', family: 'py', level: 3, req: 'py2' },
  jv1: { sets: 5, lang: 'java', family: 'java', level: 1, req: null },
  jv2: { sets: 5, lang: 'java', family: 'java', level: 2, req: 'jv1' },
  jv3: { sets: 5, lang: 'java', family: 'java', level: 3, req: 'jv2' },
  cpp1: { sets: 5, lang: 'cpp', family: 'cpp', level: 1, req: null },
  cpp2: { sets: 5, lang: 'cpp', family: 'cpp', level: 2, req: 'cpp1' },
  cpp3: { sets: 5, lang: 'cpp', family: 'cpp', level: 3, req: 'cpp2' }
};

const WEB_DEV_DEFAULT_QUESTIONS = [
  // ===== HTML (Strictly 4 Questions - Verified from Oes56FoYABc chapters) =====
  {
    id: 'h1',
    tech: 'html',
    topic: 'HTML',
    title: 'Student Profile Card',
    sourceVideoId: 'Oes56FoYABc',
    sourceVideoTitle: 'Learn Complete HTML Tutorial In Tamil | தமிழ்',
    verifiedChapters: ['00:01:27 Creating Basic Layout In HTML', '00:04:43 Text Formatting Tags', '00:28:39 List Tag In HTML'],
    verificationStatus: 'Verified (Official Video Chapters & Source Code Reference)',
    approved: true,
    task: 'Create a semantic student profile card using headings, paragraph text, and an unordered skills list.',
    instructions: [
      'Wrap the profile inside a container with class "profile-card".',
      'Include one main <h1> heading for the student name.',
      'Add a <p> subtitle for the role or track.',
      'List at least 3 skills inside a <ul> with <li> items.'
    ],
    starterHtml: '<div class="profile-card">\n  <h1>Aarav Kumar</h1>\n  <p class="role">Web Development Learner</p>\n  <ul>\n    <li>Semantic HTML5</li>\n    <li>Structured Lists</li>\n    <li>Clean Markup</li>\n  </ul>\n</div>',
    starterCss: 'body { font-family: Segoe UI, sans-serif; padding: 24px; background: #f5f3ff; color: #1f1b38; }\n.profile-card { background: #ffffff; border: 2px solid #d7cff8; border-radius: 12px; padding: 20px; max-width: 360px; }\n.role { color: #6d4aff; font-weight: 600; }',
    expectedOutput: 'Profile card displaying student name heading, role subtitle, and 3+ bulleted skills.'
  },
  {
    id: 'h2',
    tech: 'html',
    topic: 'HTML',
    title: 'Structured Course Schedule Table',
    sourceVideoId: 'Oes56FoYABc',
    sourceVideoTitle: 'Learn Complete HTML Tutorial In Tamil | தமிழ்',
    verifiedChapters: ['00:18:11 Table Tag In HTML', '00:01:27 Creating Basic Layout In HTML'],
    verificationStatus: 'Verified (Official Video Chapters & Source Code Reference)',
    approved: true,
    task: 'Build an HTML table showing course schedule details with header cells and data rows.',
    instructions: [
      'Add a section heading (<h2>) above the table.',
      'Use a <table> element with <thead> and <tbody> sections.',
      'Create 3 <th> header columns: Course, Module, and Duration.',
      'Include at least 3 data rows using <tr> and <td>.'
    ],
    starterHtml: '<h2>Course Schedule</h2>\n<table class="schedule">\n  <thead>\n    <tr><th>Course</th><th>Module</th><th>Duration</th></tr>\n  </thead>\n  <tbody>\n    <tr><td>HTML5</td><td>Semantic Tags</td><td>1 hr</td></tr>\n    <tr><td>HTML Tables</td><td>Rows &amp; Headers</td><td>45 mins</td></tr>\n    <tr><td>HTML Forms</td><td>Input Controls</td><td>1 hr</td></tr>\n  </tbody>\n</table>',
    starterCss: 'body { font-family: Segoe UI, sans-serif; padding: 20px; color: #1b1830; }\n.schedule { width: 100%; border-collapse: collapse; }\n.schedule th, .schedule td { border: 1px solid #d5cff0; padding: 10px; text-align: left; }\n.schedule th { background: #6d4aff; color: #ffffff; }',
    expectedOutput: 'Styled HTML table with 3 column headers and 3+ course schedule rows.'
  },
  {
    id: 'h3',
    tech: 'html',
    topic: 'HTML',
    title: 'Accessible Feedback Form',
    sourceVideoId: 'Oes56FoYABc',
    sourceVideoTitle: 'Learn Complete HTML Tutorial In Tamil | தமிழ்',
    verifiedChapters: ['00:49:35 Form Elements In HTML', '00:04:43 Text Formatting Tags'],
    verificationStatus: 'Verified (Official Video Chapters & Source Code Reference)',
    approved: true,
    task: 'Create an accessible feedback form using proper labels, inputs, select options, and a submit button.',
    instructions: [
      'Wrap all form controls inside a <form> element.',
      'Add a text <input> with a matching <label for="..."> for Full Name.',
      'Add an email <input type="email"> with a matching <label for="...">.',
      'Include a topic <select> dropdown or <textarea> and a submit <button>.'
    ],
    starterHtml: '<form class="fb-form">\n  <h2>Portal Feedback</h2>\n  <label for="fn">Full Name</label>\n  <input id="fn" type="text" placeholder="Enter your name" required>\n  <label for="em">Email</label>\n  <input id="em" type="email" placeholder="student@example.com" required>\n  <label for="tp">Topic</label>\n  <select id="tp"><option>HTML</option><option>CSS</option><option>JavaScript</option></select>\n  <button type="submit">Send Feedback</button>\n</form>',
    starterCss: 'body { font-family: Segoe UI, sans-serif; padding: 20px; background: #faf9ff; }\n.fb-form { display: flex; flex-direction: column; gap: 8px; max-width: 340px; background: #fff; padding: 18px; border-radius: 10px; border: 1px solid #d5cff0; }\n.fb-form input, .fb-form select { padding: 8px; border: 1px solid #c9c0ec; border-radius: 6px; }\n.fb-form button { margin-top: 6px; padding: 10px; border: 0; border-radius: 6px; background: #6d4aff; color: #fff; font-weight: 600; }',
    expectedOutput: 'Form card with paired labels, name/email inputs, topic select, and purple submit button.'
  },
  {
    id: 'h4',
    tech: 'html',
    topic: 'HTML',
    title: 'Learning Path List & Anchor Links',
    sourceVideoId: 'Oes56FoYABc',
    sourceVideoTitle: 'Learn Complete HTML Tutorial In Tamil | தமிழ்',
    verifiedChapters: ['00:28:39 List Tag In HTML', '00:43:15 Anchor Tag In HTML', '00:15:06 Image Tag In HTML'],
    verificationStatus: 'Verified (Official Video Chapters & Source Code Reference)',
    approved: true,
    task: 'Build an ordered HTML learning roadmap with clickable anchor links and clear descriptions.',
    instructions: [
      'Include an <h2> heading titled "Web Learning Path".',
      'Use an ordered list (<ol>) with at least 3 <li> steps.',
      'Place a valid <a href="..."> link inside at least 2 list items.',
      'Add a short summary <p> paragraph beneath the list.'
    ],
    starterHtml: '<section class="roadmap">\n  <h2>Web Learning Path</h2>\n  <ol>\n    <li><a href="#basics">HTML Basics &amp; Layout</a></li>\n    <li><a href="#tables">Tables &amp; Lists</a></li>\n    <li><a href="#forms">Interactive Forms</a></li>\n  </ol>\n  <p>Follow the steps in order to build clean web pages.</p>\n</section>',
    starterCss: 'body { font-family: Segoe UI, sans-serif; padding: 20px; background: #f8f6ff; color: #1b1830; }\n.roadmap { background: #fff; border: 1px solid #d5cff0; border-radius: 12px; padding: 18px; max-width: 380px; }\n.roadmap a { color: #5736e6; font-weight: 600; text-decoration: none; }\n.roadmap li { margin: 8px 0; }',
    expectedOutput: 'Ordered roadmap card listing 3+ sequential steps with clickable anchor links.'
  },

  // ===== CSS (Strictly 4 Questions - Verified from 8xpEuu0s1A4, Z4yBSzpAkk0, auO7S_SKIfY, i8-wbmPqdWs) =====
  {
    id: 'c1',
    tech: 'css',
    topic: 'CSS',
    title: 'Centered Flexbox Feature Card',
    sourceVideoId: 'Z4yBSzpAkk0',
    sourceVideoTitle: 'A Complete Guide to Flexbox in Tamil | Advance CSS Tutorial',
    verifiedChapters: ['Flexbox Container', 'justify-content', 'align-items'],
    verificationStatus: 'Verified (Official Video Chapters & CSS Masterclass)',
    approved: true,
    task: 'Use CSS Flexbox on the wrapper container to center a rounded feature card both horizontally and vertically.',
    instructions: [
      'Set display: flex on .stage with min-height: 260px.',
      'Use justify-content: center and align-items: center on .stage.',
      'Style .feature-box with white background, border-radius, and padding.',
      'Add a purple box-shadow and pill badge styling.'
    ],
    starterHtml: '<div class="stage">\n  <div class="feature-box">\n    <span class="pill">CSS3 Flexbox</span>\n    <h2>Centered Layout</h2>\n    <p>Flexbox aligns items cleanly along both main and cross axes.</p>\n  </div>\n</div>',
    starterCss: 'body { margin: 0; font-family: Segoe UI, sans-serif; background: #f3f0ff; }\n.stage {\n  min-height: 280px;\n  display: flex;\n  align-items: center;\n  justify-content: center;\n  padding: 20px;\n}\n.feature-box {\n  background: #ffffff;\n  border: 1px solid #d8cff7;\n  border-radius: 14px;\n  padding: 22px;\n  max-width: 320px;\n  box-shadow: 0 12px 24px rgba(109, 74, 255, 0.14);\n}\n.pill {\n  display: inline-block;\n  background: #efeafd;\n  color: #6d4aff;\n  font-size: 12px;\n  font-weight: 700;\n  padding: 4px 10px;\n  border-radius: 99px;\n}',
    expectedOutput: 'White card centered inside light-purple Flexbox stage with shadow and pill tag.'
  },
  {
    id: 'c2',
    tech: 'css',
    topic: 'CSS',
    title: 'Responsive CSS Grid Plan Cards',
    sourceVideoId: 'auO7S_SKIfY',
    sourceVideoTitle: 'CSS Grid in Tamil | CSS Flex Box in Tamil | Advance CSS Properties in CSS',
    verifiedChapters: ['CSS Grid Template Columns', 'Gap Spacing', 'Featured Card Highlight'],
    verificationStatus: 'Verified (Official Video Chapters & CSS Masterclass)',
    approved: true,
    task: 'Arrange three course plan cards into a responsive CSS Grid with equal spacing and a highlighted featured card.',
    instructions: [
      'Apply display: grid on .grid.',
      'Define grid-template-columns using repeat(auto-fit, minmax(150px, 1fr)) and gap.',
      'Style .plan cards with background, padding, border, and border-radius.',
      'Highlight .plan.featured with a distinct purple border and background tint.'
    ],
    starterHtml: '<div class="grid">\n  <div class="plan"><h3>Starter</h3><p>HTML Basics</p></div>\n  <div class="plan featured"><h3>Pro Track</h3><p>Grid &amp; Flexbox</p></div>\n  <div class="plan"><h3>Studio</h3><p>Responsive UI</p></div>\n</div>',
    starterCss: 'body { font-family: Segoe UI, sans-serif; padding: 22px; background: #f7f5ff; }\n.grid {\n  display: grid;\n  grid-template-columns: repeat(auto-fit, minmax(150px, 1fr));\n  gap: 14px;\n}\n.plan {\n  background: #fff;\n  border: 1px solid #d5cff0;\n  border-radius: 10px;\n  padding: 16px;\n}\n.plan.featured {\n  border: 2px solid #6d4aff;\n  background: #efeafd;\n}',
    expectedOutput: 'Three side-by-side responsive Grid cards with center featured card highlighted in purple.'
  },
  {
    id: 'c3',
    tech: 'css',
    topic: 'CSS',
    title: 'Styled Navigation Bar & Active Pill',
    sourceVideoId: '8xpEuu0s1A4',
    sourceVideoTitle: 'CSS Complete Tutorial in Tamil | CSS in Tamil | தமிழ் | Tutor Joes',
    verifiedChapters: ['00:13:32 Font Properties in CSS', '00:22:07 Background Properties in CSS', '00:58:29 Text Properties in CSS'],
    verificationStatus: 'Verified (Official Video Chapters & CSS Masterclass)',
    approved: true,
    task: 'Style a horizontal navigation bar with left brand title, spaced links, and an active purple pill button.',
    instructions: [
      'Set display: flex, align-items: center, and justify-content: space-between on .navbar.',
      'Style .navbar with dark purple background, rounded corners, and padding.',
      'Remove link underlines on .links a with text-decoration: none.',
      'Highlight .links a.active with background: #6d4aff and pill padding.'
    ],
    starterHtml: '<nav class="navbar">\n  <div class="brand">GV Studio</div>\n  <div class="links">\n    <a href="#home">Home</a>\n    <a href="#tracks" class="active">Tracks</a>\n    <a href="#about">About</a>\n  </div>\n</nav>',
    starterCss: 'body { margin: 0; font-family: Segoe UI, sans-serif; padding: 18px; background: #f4f2fc; }\n.navbar {\n  display: flex;\n  align-items: center;\n  justify-content: space-between;\n  background: #1b1636;\n  color: #ffffff;\n  padding: 12px 18px;\n  border-radius: 10px;\n}\n.brand { font-weight: 800; color: #b49eff; }\n.links a { color: #eceef6; text-decoration: none; margin-left: 12px; font-size: 14px; }\n.links a.active { background: #6d4aff; padding: 5px 10px; border-radius: 6px; }',
    expectedOutput: 'Dark indigo horizontal navbar with brand on left and active purple link badge on right.'
  },
  {
    id: 'c4',
    tech: 'css',
    topic: 'CSS',
    title: 'Positioned Corner Badge Card',
    sourceVideoId: 'i8-wbmPqdWs',
    sourceVideoTitle: 'CSS Positioning for Beginners | Absolute | Relative | Static | Sticky | Fixed in Tamil',
    verifiedChapters: ['CSS position: relative', 'CSS position: absolute', 'Top & Right Offset Placement'],
    verificationStatus: 'Verified (Official Video Chapters & CSS Masterclass)',
    approved: true,
    task: 'Position a "NEW" corner badge cleanly inside a relative card container using CSS positioning.',
    instructions: [
      'Set position: relative on .course-card so child badges anchor to it.',
      'Set position: absolute on .badge with top and right coordinates.',
      'Give .course-card padding, border, border-radius, and white background.',
      'Style .badge with purple background, white bold text, and rounded pill corners.'
    ],
    starterHtml: '<div class="course-card">\n  <span class="badge">NEW</span>\n  <h3>CSS Positioning</h3>\n  <p>Relative containers anchor absolute corner badges precisely.</p>\n</div>',
    starterCss: 'body { font-family: Segoe UI, sans-serif; padding: 24px; background: #f5f3ff; }\n.course-card {\n  position: relative;\n  background: #ffffff;\n  border: 1px solid #d5cff0;\n  border-radius: 12px;\n  padding: 22px;\n  max-width: 320px;\n}\n.badge {\n  position: absolute;\n  top: 12px;\n  right: 12px;\n  background: #6d4aff;\n  color: #ffffff;\n  font-size: 11px;\n  font-weight: 700;\n  padding: 4px 9px;\n  border-radius: 99px;\n}',
    expectedOutput: 'Card with a "NEW" purple pill badge anchored at its top-right corner.'
  },

  // ===== JAVASCRIPT (Strictly 4 Questions - Verified from MIA05uGvAq4 chapters) =====
  {
    id: 'j1',
    tech: 'js',
    topic: 'JavaScript',
    title: 'Student Grade & Pass Evaluator',
    sourceVideoId: 'MIA05uGvAq4',
    sourceVideoTitle: 'JavaScript Complete Tutorial in Tamil | Basic to Advance | Tutor Joes',
    verifiedChapters: ['02:01:47 If Statement', '02:04:45 If else Statement', '02:06:26 Else If Statement', '01:07:38 Ternary Operator'],
    verificationStatus: 'Verified (Official Video Chapters & Source Reference)',
    approved: true,
    task: 'Write a JavaScript function evaluateGrade(score) using if / else if / else conditions and log sample evaluations.',
    instructions: [
      'Define function evaluateGrade(score) returning a grade string.',
      'Return "Grade A" for >= 90, "Grade B" for 75–89, "Grade C" for 60–74.',
      'Return "Grade D" for 40–59 and "Fail" for scores below 40.',
      'Print evaluateGrade(82) and evaluateGrade(35) with console.log().'
    ],
    starterCode: 'function evaluateGrade(score) {\n  if (score >= 90) return "Grade A";\n  else if (score >= 75) return "Grade B";\n  else if (score >= 60) return "Grade C";\n  else if (score >= 40) return "Grade D";\n  else return "Fail";\n}\n\nconsole.log(evaluateGrade(82));\nconsole.log(evaluateGrade(35));\n',
    expectedOutput: 'Grade B\nFail',
    testCases: [
      { label: 'evaluateGrade(95) -> Grade A', assertExpr: 'evaluateGrade(95) === "Grade A"' },
      { label: 'evaluateGrade(82) -> Grade B', assertExpr: 'evaluateGrade(82) === "Grade B"' },
      { label: 'evaluateGrade(65) -> Grade C', assertExpr: 'evaluateGrade(65) === "Grade C"' },
      { label: 'evaluateGrade(45) -> Grade D', assertExpr: 'evaluateGrade(45) === "Grade D"' },
      { label: 'evaluateGrade(35) -> Fail', assertExpr: 'evaluateGrade(35) === "Fail"' }
    ]
  },
  {
    id: 'j2',
    tech: 'js',
    topic: 'JavaScript',
    title: 'Loop Sum of Even Numbers',
    sourceVideoId: 'MIA05uGvAq4',
    sourceVideoTitle: 'JavaScript Complete Tutorial in Tamil | Basic to Advance | Tutor Joes',
    verifiedChapters: ['02:24:25 While Loop', '02:32:14 For Loop', '00:48:26 Arithmetic Operations'],
    verificationStatus: 'Verified (Official Video Chapters & Source Reference)',
    approved: true,
    task: 'Write a function sumEvenUpTo(n) using a for loop to accumulate even numbers from 1 to n.',
    instructions: [
      'Define function sumEvenUpTo(n) initializing sum = 0.',
      'Loop from i = 1 to n inclusive using a for loop.',
      'Add i to sum whenever i % 2 === 0.',
      'Return sum and print sumEvenUpTo(10) using console.log().'
    ],
    starterCode: 'function sumEvenUpTo(n) {\n  let sum = 0;\n  for (let i = 1; i <= n; i++) {\n    if (i % 2 === 0) sum += i;\n  }\n  return sum;\n}\n\nconsole.log(sumEvenUpTo(10));\n',
    expectedOutput: '30',
    testCases: [
      { label: 'sumEvenUpTo(10) === 30', assertExpr: 'sumEvenUpTo(10) === 30' },
      { label: 'sumEvenUpTo(1) === 0', assertExpr: 'sumEvenUpTo(1) === 0' },
      { label: 'sumEvenUpTo(6) === 12', assertExpr: 'sumEvenUpTo(6) === 12' },
      { label: 'sumEvenUpTo(15) === 56', assertExpr: 'sumEvenUpTo(15) === 56' }
    ]
  },
  {
    id: 'j3',
    tech: 'js',
    topic: 'JavaScript',
    title: 'Array filter, map, and reduce Analyzer',
    sourceVideoId: 'MIA05uGvAq4',
    sourceVideoTitle: 'JavaScript Complete Tutorial in Tamil | Basic to Advance | Tutor Joes',
    verifiedChapters: ['04:04:49 What is Array ?', '04:31:41 Map in JavaScript', '04:56:09 Filter in JavaScript', '05:11:37 Reduce in JavaScript'],
    verificationStatus: 'Verified (Official Video Chapters & Source Reference)',
    approved: true,
    task: 'Use JavaScript Array methods (filter, map, reduce) to process passing scores (>= 40) with a +5 bonus.',
    instructions: [
      'Define function passedBonusTotal(scores).',
      'Use .filter() to keep only scores >= 40.',
      'Use .map() to add 5 bonus marks to each passing score.',
      'Use .reduce() to return the combined bonus total.'
    ],
    starterCode: 'function passedBonusTotal(scores) {\n  return scores\n    .filter(s => s >= 40)\n    .map(s => s + 5)\n    .reduce((acc, val) => acc + val, 0);\n}\n\nconsole.log(passedBonusTotal([25, 45, 70, 38, 90]));\n',
    expectedOutput: '220',
    testCases: [
      { label: 'passedBonusTotal([25, 45, 70, 38, 90]) === 220', assertExpr: 'passedBonusTotal([25, 45, 70, 38, 90]) === 220' },
      { label: 'passedBonusTotal([10, 20, 39]) === 0', assertExpr: 'passedBonusTotal([10, 20, 39]) === 0' },
      { label: 'passedBonusTotal([40, 60]) === 110', assertExpr: 'passedBonusTotal([40, 60]) === 110' },
      { label: 'passedBonusTotal([]) === 0', assertExpr: 'passedBonusTotal([]) === 0' }
    ]
  },
  {
    id: 'j4',
    tech: 'js',
    topic: 'JavaScript',
    title: 'Shopping Cart Summary with Objects Array',
    sourceVideoId: 'MIA05uGvAq4',
    sourceVideoTitle: 'JavaScript Complete Tutorial in Tamil | Basic to Advance | Tutor Joes',
    verifiedChapters: ['08:00:39 Creating Object', '08:21:06 Organizing Data with Objects inside Arrays', '05:11:37 Reduce in JavaScript'],
    verificationStatus: 'Verified (Official Video Chapters & Source Reference)',
    approved: true,
    task: 'Manage an array of product objects with functions to calculate cart total and remove an item by name.',
    instructions: [
      'Create cartTotal(items) summing (item.price * item.qty) across objects.',
      'Create removeItem(items, name) returning items without matching item.name.',
      'Keep original input objects unmodified using filter/reduce.',
      'Log the initial total and updated total after removing one item.'
    ],
    starterCode: 'function cartTotal(items) {\n  return items.reduce((sum, it) => sum + it.price * it.qty, 0);\n}\n\nfunction removeItem(items, name) {\n  return items.filter(it => it.name !== name);\n}\n\nconst cart = [\n  { name: "Notebook", price: 50, qty: 2 },\n  { name: "Pen", price: 15, qty: 4 },\n  { name: "Folder", price: 40, qty: 1 }\n];\nconsole.log("Total:", cartTotal(cart));\nconsole.log("After Remove:", cartTotal(removeItem(cart, "Pen")));\n',
    expectedOutput: 'Total: 200\nAfter Remove: 140',
    testCases: [
      { label: 'cartTotal calculates price * qty', assertExpr: 'cartTotal([{name:"A",price:30,qty:3},{name:"B",price:10,qty:2}]) === 110' },
      { label: 'removeItem filters target object', assertExpr: 'removeItem([{name:"A",price:30,qty:1},{name:"B",price:10,qty:1}],"A").length === 1' },
      { label: 'Updated total drops removed item price', assertExpr: 'cartTotal(removeItem([{name:"A",price:30,qty:2},{name:"B",price:10,qty:1}],"A")) === 10' },
      { label: 'Empty cart returns 0', assertExpr: 'cartTotal([]) === 0' }
    ]
  },

  // ===== NODE.JS (Strictly 4 Questions - Verified from J4aMJ53PQsk chapters) =====
  {
    id: 'n1',
    tech: 'node',
    topic: 'Node.js',
    title: 'Modules and module.exports Calculator',
    sourceVideoId: 'J4aMJ53PQsk',
    sourceVideoTitle: 'Node.js & Express.js Full Course in Tamil | 8 Hours Masterclass | code io - Tamil',
    verifiedChapters: ['0:29:49 Global Object', '0:39:03 Modules and Require'],
    verificationStatus: 'Verified (Official Video Chapters & Source Reference)',
    approved: true,
    task: 'Export reusable calculator functions using Node.js module.exports in an isolated Node runtime.',
    instructions: [
      'Implement add(a, b) and multiply(a, b) functions.',
      'Implement summarizeNumbers(arr) returning { count, sum }.',
      'Attach add, multiply, and summarizeNumbers to module.exports.',
      'Print sample results with console.log().'
    ],
    starterCode: 'function add(a, b) { return a + b; }\nfunction multiply(a, b) { return a * b; }\nfunction summarizeNumbers(arr) {\n  return { count: arr.length, sum: arr.reduce((s, x) => s + x, 0) };\n}\n\nmodule.exports = { add, multiply, summarizeNumbers };\nconsole.log("Add:", add(8, 12), "Mul:", multiply(4, 5));\n',
    expectedOutput: 'Add: 20 Mul: 20',
    testCases: [
      { label: 'module.exports.add(4, 9) === 13', assertExpr: 'typeof module.exports.add === "function" && module.exports.add(4, 9) === 13' },
      { label: 'module.exports.multiply(6, 7) === 42', assertExpr: 'typeof module.exports.multiply === "function" && module.exports.multiply(6, 7) === 42' },
      { label: 'module.exports.summarizeNumbers([2,4,6]) === {count:3,sum:12}', assertExpr: 'JSON.stringify(module.exports.summarizeNumbers([2, 4, 6])) === JSON.stringify({ count: 3, sum: 12 })' },
      { label: 'Handles empty array in summarizeNumbers([])', assertExpr: 'module.exports.summarizeNumbers([]).sum === 0' }
    ]
  },
  {
    id: 'n2',
    tech: 'node',
    topic: 'Node.js',
    title: 'Node path & Virtual File System Inspector',
    sourceVideoId: 'J4aMJ53PQsk',
    sourceVideoTitle: 'Node.js & Express.js Full Course in Tamil | 8 Hours Masterclass | code io - Tamil',
    verifiedChapters: ['0:39:03 Modules and Require', '1:00:02 File System'],
    verificationStatus: 'Verified (Official Video Chapters & Source Reference)',
    approved: true,
    task: 'Use require("path") and sandboxed require("fs") to inspect file extensions and write/read virtual files.',
    instructions: [
      'Require both "path" and "fs" core modules.',
      'Write saveAndReadNote(filename, text) using fs.writeFileSync and fs.readFileSync.',
      'Write fileInfo(filepath) returning { base: path.basename(...), ext: path.extname(...) }.',
      'Export both functions on module.exports and log output.'
    ],
    starterCode: 'const path = require("path");\nconst fs = require("fs");\n\nfunction saveAndReadNote(filename, text) {\n  fs.writeFileSync(filename, text);\n  return fs.readFileSync(filename, "utf8");\n}\n\nfunction fileInfo(filepath) {\n  return { base: path.basename(filepath), ext: path.extname(filepath) };\n}\n\nmodule.exports = { saveAndReadNote, fileInfo };\nconsole.log(saveAndReadNote("log.txt", "Node FS OK"));\nconsole.log(fileInfo("/courses/node/notes.md"));\n',
    expectedOutput: 'Node FS OK\n{"base":"notes.md","ext":".md"}',
    testCases: [
      { label: 'saveAndReadNote writes & reads sandbox file', assertExpr: 'module.exports.saveAndReadNote("demo.txt", "Hello Node") === "Hello Node"' },
      { label: 'Reads existing virtual notes.txt', assertExpr: 'require("fs").readFileSync("notes.txt").includes("Node.js")' },
      { label: 'fileInfo extracts basename & extension', assertExpr: 'JSON.stringify(module.exports.fileInfo("/app/server.js")) === JSON.stringify({ base: "server.js", ext: ".js" })' },
      { label: 'Both functions exported on module.exports', assertExpr: 'typeof module.exports.saveAndReadNote === "function" && typeof module.exports.fileInfo === "function"' }
    ]
  },
  {
    id: 'n3',
    tech: 'node',
    topic: 'Node.js',
    title: 'HTTP Server Route & Status Handler',
    sourceVideoId: 'J4aMJ53PQsk',
    sourceVideoTitle: 'Node.js & Express.js Full Course in Tamil | 8 Hours Masterclass | code io - Tamil',
    verifiedChapters: ['1:46:17 Client & Server', '2:03:57 Request & Response', '2:17:40 HTML Response & Status Code'],
    verificationStatus: 'Verified (Official Video Chapters & Source Reference)',
    approved: true,
    task: 'Create a Node.js http.createServer request handler supporting "/", "/api/status", and 404 responses.',
    instructions: [
      'Require "http" and create a server via http.createServer((req, res) => ...).',
      'Return status 200 with "Welcome to GV Portal" for GET /.',
      'Return status 200 JSON {"status":"ok"} with Content-Type application/json for GET /api/status.',
      'Return status 404 "Not Found" for unknown routes and export server.'
    ],
    starterCode: 'const http = require("http");\n\nconst server = http.createServer((req, res) => {\n  if (req.url === "/" && req.method === "GET") {\n    res.writeHead(200, { "Content-Type": "text/plain" });\n    res.end("Welcome to GV Portal");\n  } else if (req.url === "/api/status" && req.method === "GET") {\n    res.writeHead(200, { "Content-Type": "application/json" });\n    res.end(JSON.stringify({ status: "ok" }));\n  } else {\n    res.writeHead(404, { "Content-Type": "text/plain" });\n    res.end("Not Found");\n  }\n});\n\nmodule.exports = { server };\nconsole.log(server.simulate("GET", "/api/status"));\n',
    expectedOutput: '{"status":200,"headers":{"Content-Type":"application/json"},"body":"{\\"status\\":\\"ok\\"}"}',
    testCases: [
      { label: 'GET / returns 200 Welcome', assertExpr: '(() => { const r = module.exports.server.simulate("GET", "/"); return r.status === 200 && r.body.includes("Welcome"); })()' },
      { label: 'GET /api/status returns JSON {status:"ok"}', assertExpr: '(() => { const r = module.exports.server.simulate("GET", "/api/status"); return r.status === 200 && JSON.parse(r.body).status === "ok"; })()' },
      { label: 'Unknown route returns 404', assertExpr: 'module.exports.server.simulate("GET", "/missing").status === 404' },
      { label: 'Exports server instance', assertExpr: 'typeof module.exports.server.simulate === "function"' }
    ]
  },
  {
    id: 'n4',
    tech: 'node',
    topic: 'Node.js',
    title: 'Route & Query Parameter URL Parser',
    sourceVideoId: 'J4aMJ53PQsk',
    sourceVideoTitle: 'Node.js & Express.js Full Course in Tamil | 8 Hours Masterclass | code io - Tamil',
    verifiedChapters: ['3:40:19 Route Params', '4:05:12 Query Params', '5:19:37 Validation'],
    verificationStatus: 'Verified (Official Video Chapters & Source Reference)',
    approved: true,
    task: 'Parse REST route parameters (/users/:id) and URL query strings using Node.js URLSearchParams.',
    instructions: [
      'Write parseRequest(rawUrl) accepting strings like "/users/42?role=student".',
      'Extract pathname segments to parse numeric userId from "/users/<id>".',
      'Use new URL(rawUrl, "http://localhost") to read query parameters into a plain object.',
      'Return { userId, role, valid } where valid is true when userId is positive.'
    ],
    starterCode: 'function parseRequest(rawUrl) {\n  const u = new URL(rawUrl, "http://localhost");\n  const parts = u.pathname.split("/").filter(Boolean);\n  const userId = parts[0] === "users" && parts[1] ? Number(parts[1]) : null;\n  const role = u.searchParams.get("role") || "guest";\n  return { userId, role, valid: Number.isInteger(userId) && userId > 0 };\n}\n\nmodule.exports = { parseRequest };\nconsole.log(parseRequest("/users/42?role=student"));\n',
    expectedOutput: '{"userId":42,"role":"student","valid":true}',
    testCases: [
      { label: 'Parses /users/42?role=student', assertExpr: '(() => { const r = module.exports.parseRequest("/users/42?role=student"); return r.userId === 42 && r.role === "student" && r.valid === true; })()' },
      { label: 'Defaults missing query role to guest', assertExpr: 'module.exports.parseRequest("/users/7").role === "guest"' },
      { label: 'Rejects non-positive id /users/0', assertExpr: 'module.exports.parseRequest("/users/0?role=admin").valid === false' },
      { label: 'Rejects non-user route /other/5', assertExpr: 'module.exports.parseRequest("/other/5").valid === false' }
    ]
  },

  // ===== REACT (Strictly 4 Questions - Verified from 01bEb7R-F4s chapters) =====
  {
    id: 'r1',
    tech: 'react',
    topic: 'React',
    title: 'StudentBadge Component with Props',
    sourceVideoId: '01bEb7R-F4s',
    sourceVideoTitle: 'React for Beginners Full Course with Projects - Instagram Clone | 11 Hours | code io - Tamil',
    verifiedChapters: ['00:34:17 Create a React Component', '00:57:45 Styles in React', '01:10:20 Props in React'],
    verificationStatus: 'Verified (Official Video Chapters & Project Outline)',
    approved: true,
    task: 'Create a reusable StudentBadge React functional component accepting name and track props inside App.',
    instructions: [
      'Define function StudentBadge({ name, track }) using JSX.',
      'Render name inside an <h3> tag and track inside a <span className="pill">.',
      'Define function App() rendering at least two <StudentBadge /> components.',
      'Mount App to document.getElementById("root") using ReactDOM.createRoot.'
    ],
    starterCode: 'function StudentBadge({ name, track }) {\n  return (\n    <div className="badge-card">\n      <h3>{name}</h3>\n      <span className="pill">{track}</span>\n    </div>\n  );\n}\n\nfunction App() {\n  return (\n    <div style={{ fontFamily: "Segoe UI, sans-serif", padding: 16 }}>\n      <StudentBadge name="Kavya" track="React Track" />\n      <StudentBadge name="Rohan" track="Full Stack" />\n    </div>\n  );\n}\n\nReactDOM.createRoot(document.getElementById("root")).render(<App />);\n',
    expectedOutput: 'Renders two StudentBadge cards displaying names (Kavya, Rohan) and track pills.',
    validation: { minHeadings: 2, requiredText: ['Kavya', 'React Track', 'Rohan'] }
  },
  {
    id: 'r2',
    tech: 'react',
    topic: 'React',
    title: 'Dynamic List Rendering with .map() & Condition',
    sourceVideoId: '01bEb7R-F4s',
    sourceVideoTitle: 'React for Beginners Full Course with Projects - Instagram Clone | 11 Hours | code io - Tamil',
    verifiedChapters: ['01:33:40 Conditional Rendering', '01:48:53 Map (Dynamic Content)', '02:08:08 Key Attribute for Components'],
    verificationStatus: 'Verified (Official Video Chapters & Project Outline)',
    approved: true,
    task: 'Render a list of courses dynamically using Array.prototype.map() with unique key props and status badges.',
    instructions: [
      'Create an array of at least 3 course objects ({ id, name, done }).',
      'Render each course inside a <ul> or <div> using courses.map(...).',
      'Pass key={c.id} to each mapped element.',
      'Conditionally render "Completed" or "Pending" based on c.done.'
    ],
    starterCode: 'function App() {\n  const courses = [\n    { id: 1, name: "JSX Fundamentals", done: true },\n    { id: 2, name: "Props & Lists", done: true },\n    { id: 3, name: "Hooks State", done: false }\n  ];\n\n  return (\n    <div style={{ fontFamily: "Segoe UI, sans-serif", padding: 16 }}>\n      <h2>Course Progress</h2>\n      <ul>\n        {courses.map(c => (\n          <li key={c.id} style={{ marginBottom: 8 }}>\n            <strong>{c.name}</strong> — <span>{c.done ? "Completed" : "Pending"}</span>\n          </li>\n        ))}\n      </ul>\n    </div>\n  );\n}\n\nReactDOM.createRoot(document.getElementById("root")).render(<App />);\n',
    expectedOutput: 'Heading and 3+ list items showing course names and "Completed"/"Pending" badges.',
    validation: { minListItems: 3, requiredText: ['Completed', 'Pending'] }
  },
  {
    id: 'r3',
    tech: 'react',
    topic: 'React',
    title: 'Interactive useState Counter & Click Events',
    sourceVideoId: '01bEb7R-F4s',
    sourceVideoTitle: 'React for Beginners Full Course with Projects - Instagram Clone | 11 Hours | code io - Tamil',
    verifiedChapters: ['02:26:49 Click Events Handling', '02:44:57 Use State Hook'],
    verificationStatus: 'Verified (Official Video Chapters & Project Outline)',
    approved: true,
    task: 'Build an interactive React counter using React.useState with Increment and Reset buttons.',
    instructions: [
      'Initialize state with const [count, setCount] = React.useState(0).',
      'Display the live count clearly inside the UI.',
      'Add an "Increment" button using onClick={() => setCount(c => c + 1)}.',
      'Add a "Reset" button setting count back to 0.'
    ],
    starterCode: 'function App() {\n  const [count, setCount] = React.useState(0);\n\n  return (\n    <div style={{ fontFamily: "Segoe UI, sans-serif", padding: 18 }}>\n      <h2>Count: <span id="cnt">{count}</span></h2>\n      <button onClick={() => setCount(c => c + 1)} style={{ marginRight: 8 }}>Increment</button>\n      <button onClick={() => setCount(0)}>Reset</button>\n    </div>\n  );\n}\n\nReactDOM.createRoot(document.getElementById("root")).render(<App />);\n',
    expectedOutput: 'Displays Count: 0 initially; clicking Increment updates live count to 1; Reset restores 0.',
    validation: { requiredText: ['Count:', 'Increment', 'Reset'], clickTest: { buttonText: 'Increment', expectTextAfter: '1' } }
  },
  {
    id: 'r4',
    tech: 'react',
    topic: 'React',
    title: 'Controlled Input with onChange Event',
    sourceVideoId: '01bEb7R-F4s',
    sourceVideoTitle: 'React for Beginners Full Course with Projects - Instagram Clone | 11 Hours | code io - Tamil',
    verifiedChapters: ['02:44:57 Use State Hook', '05:05:14 OnChange Event Handling'],
    verificationStatus: 'Verified (Official Video Chapters & Project Outline)',
    approved: true,
    task: 'Build a controlled React text input that updates a live greeting preview as the student types.',
    instructions: [
      'Use React.useState("") to store the student name input value.',
      'Bind value={name} and onChange={e => setName(e.target.value)} on an <input>.',
      'Display "Hello, " + (name || "Learner") in a preview paragraph or heading.',
      'Add a Clear button that resets name to "".'
    ],
    starterCode: 'function App() {\n  const [name, setName] = React.useState("");\n\n  return (\n    <div style={{ fontFamily: "Segoe UI, sans-serif", padding: 18 }}>\n      <input\n        type="text"\n        placeholder="Type your name..."\n        value={name}\n        onChange={e => setName(e.target.value)}\n      />\n      <p style={{ marginTop: 12, fontWeight: 700 }}>Hello, {name || "Learner"}!</p>\n      <button onClick={() => setName("")}>Clear</button>\n    </div>\n  );\n}\n\nReactDOM.createRoot(document.getElementById("root")).render(<App />);\n',
    expectedOutput: 'Controlled text input updating live greeting ("Hello, Learner!") plus Clear button.',
    validation: { hasInput: true, requiredText: ['Hello,', 'Clear'], inputTest: { typeText: 'Ananya', expectTextAfter: 'Ananya' } }
  }
];

function readStore() {
  let base = { users: {}, webAdmin: { overrides: {} } };
  if (fs.existsSync(STORE_PATH)) {
    try {
      const parsed = JSON.parse(fs.readFileSync(STORE_PATH, 'utf8'));
      if (parsed && typeof parsed === 'object') base = parsed;
    } catch (_) { }
  }
  if (!base.users || typeof base.users !== 'object') base.users = {};
  if (!base.webAdmin || typeof base.webAdmin !== 'object') base.webAdmin = { overrides: {} };
  if (!base.webAdmin.overrides || typeof base.webAdmin.overrides !== 'object') base.webAdmin.overrides = {};
  return base;
}

function writeStore(data) {
  fs.writeFileSync(STORE_PATH, JSON.stringify(data, null, 2), 'utf8');
}

function ensureUserRecord(store, rawUser) {
  const userKey = String(rawUser || 'vivinkg@email.com').trim().toLowerCase() || 'vivinkg@email.com';
  if (!store.users[userKey]) store.users[userKey] = { prog: {}, webPrac: {}, aptMcq: {} };
  const u = store.users[userKey];
  if (!u.prog || typeof u.prog !== 'object') u.prog = {};
  for (const cat of Object.keys(PROG_TRACKS)) {
    if (!u.prog[cat]) u.prog[cat] = { unlocked: 1, done: {}, scores: {}, att: null };
    if (!u.prog[cat].done) u.prog[cat].done = {};
    if (!u.prog[cat].scores) u.prog[cat].scores = {};
    if (!Number.isFinite(u.prog[cat].unlocked) || u.prog[cat].unlocked < 1) u.prog[cat].unlocked = 1;
  }
  if (!u.webPrac || typeof u.webPrac !== 'object') u.webPrac = {};
  if (!u.aptMcq || typeof u.aptMcq !== 'object') u.aptMcq = {};
  return { userKey, u };
}

function isTrackUnlocked(u, cat) {
  const meta = PROG_TRACKS[cat];
  if (!meta) return { ok: false, reason: 'Unknown assessment category.' };
  if (!meta.req) return { ok: true };
  const prev = u.prog[meta.req];
  const reqSets = PROG_TRACKS[meta.req].sets;
  for (let s = 1; s <= reqSets; s++) {
    if (prev.done[s] == null) {
      return {
        ok: false,
        reason: `Level ${meta.level} is locked. Complete all ${reqSets} sets of Level ${meta.level - 1} first.`
      };
    }
  }
  return { ok: true };
}

function checkSetAccess(u, cat, setNum) {
  const lvCheck = isTrackUnlocked(u, cat);
  if (!lvCheck.ok) return lvCheck;
  const meta = PROG_TRACKS[cat];
  const l = Number(setNum);
  if (!Number.isInteger(l) || l < 1 || l > meta.sets) {
    return { ok: false, reason: 'Invalid level/set number.' };
  }
  const rec = u.prog[cat];
  if (l > rec.unlocked && rec.done[l] == null) {
    const unit = meta.family ? 'Set' : 'Level';
    return {
      ok: false,
      reason: `${unit} ${l} is locked. Complete ${unit} ${rec.unlocked} first.`
    };
  }
  return { ok: true };
}

function computeLockMap(u) {
  const out = {};
  for (const cat of Object.keys(PROG_TRACKS)) {
    const meta = PROG_TRACKS[cat];
    const tr = u.prog[cat];
    const lvCheck = isTrackUnlocked(u, cat);
    const doneCount = Object.keys(tr.done).length;
    out[cat] = {
      unlocked: tr.unlocked,
      done: tr.done,
      levelUnlocked: lvCheck.ok,
      levelCompleted: doneCount >= meta.sets,
      lockReason: lvCheck.ok ? '' : lvCheck.reason
    };
  }
  return out;
}

function getWebQuestionsMerged(store, includeAdmin = false) {
  return WEB_DEV_DEFAULT_QUESTIONS.map(q => {
    const ov = store.webAdmin.overrides[q.id] || {};
    const merged = Object.assign({}, q, ov);
    if (includeAdmin) return merged;
    if (!merged.approved) return null;
    return {
      id: merged.id,
      tech: merged.tech,
      topic: merged.topic,
      title: merged.title,
      sourceVideoId: merged.sourceVideoId,
      sourceVideoTitle: merged.sourceVideoTitle,
      verifiedChapters: merged.verifiedChapters,
      verificationStatus: merged.verificationStatus,
      task: merged.task,
      instructions: merged.instructions,
      starterHtml: merged.starterHtml,
      starterCss: merged.starterCss,
      starterCode: merged.starterCode,
      expectedOutput: merged.expectedOutput,
      validation: merged.validation
    };
  }).filter(Boolean);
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
      try { resolve(raw ? JSON.parse(raw) : {}); } catch (_) { reject(new Error('Invalid JSON')); }
    });
    req.on('error', reject);
  });
}

async function handlePortalRoute(req, reqUrl, res, sendJson, isAdminAuthorized) {
  const pathname = reqUrl.pathname;
  const store = readStore();

  // ===== Progress & Sequential Level Lock APIs =====
  if (req.method === 'GET' && pathname === '/api/progress') {
    const { u } = ensureUserRecord(store, reqUrl.searchParams.get('user'));
    writeStore(store);
    sendJson(res, 200, { ok: true, locks: computeLockMap(u), webPrac: u.webPrac, aptMcq: u.aptMcq });
    return true;
  }

  if (req.method === 'POST' && pathname === '/api/progress/sync') {
    const body = await readJsonBody(req);
    const { u } = ensureUserRecord(store, body.user);
    // Preserve existing C2/C3 completions safely without allowing illegitimate jumps above verified completions
    if (body.cProg && typeof body.cProg === 'object') {
      for (const cat of ['c2', 'c3']) {
        const inc = body.cProg[cat];
        if (!inc || typeof inc !== 'object') continue;
        if (inc.done && typeof inc.done === 'object') {
          for (const [k, sc] of Object.entries(inc.done)) {
            const lvl = Number(k);
            if (Number.isInteger(lvl) && lvl >= 1 && lvl <= PROG_TRACKS[cat].sets && typeof sc === 'number') {
              u.prog[cat].done[lvl] = Math.max(u.prog[cat].done[lvl] || 0, sc);
            }
          }
        }
        // Recompute sequential unlocked from lowest incomplete level
        let maxSeq = 1;
        while (maxSeq < PROG_TRACKS[cat].sets && u.prog[cat].done[maxSeq] != null) maxSeq++;
        if (typeof inc.unlocked === 'number' && u.prog[cat].done[1] == null && inc.unlocked > 1 && Object.keys(u.prog[cat].done).length === 0) {
          // If migrating legacy unlocked count safely when existing progress used older rules
          u.prog[cat].unlocked = Math.min(PROG_TRACKS[cat].sets, Math.max(u.prog[cat].unlocked, inc.unlocked));
        } else {
          u.prog[cat].unlocked = Math.max(u.prog[cat].unlocked, maxSeq);
        }
      }
    }
    writeStore(store);
    sendJson(res, 200, { ok: true, locks: computeLockMap(u), webPrac: u.webPrac, aptMcq: u.aptMcq });
    return true;
  }

  if (req.method === 'POST' && pathname === '/api/assess/start') {
    const body = await readJsonBody(req);
    const cat = String(body.cat || '');
    const setNum = Number(body.setNum || body.level || 1);
    const { u } = ensureUserRecord(store, body.user);
    const access = checkSetAccess(u, cat, setNum);
    if (!access.ok) {
      sendJson(res, 403, { ok: false, code: 'LEVEL_LOCKED', err: access.reason, locks: computeLockMap(u) });
      return true;
    }
    u.prog[cat].att = { setNum, startedAt: Date.now(), qScores: {} };
    writeStore(store);
    sendJson(res, 200, { ok: true, cat, setNum, locks: computeLockMap(u) });
    return true;
  }

  if (req.method === 'POST' && pathname === '/api/assess/submit') {
    const body = await readJsonBody(req);
    const cat = String(body.cat || '');
    const setNum = Number(body.setNum || body.level || 1);
    const qIdx = Number(body.qIdx);
    const { u } = ensureUserRecord(store, body.user);
    const access = checkSetAccess(u, cat, setNum);
    if (!access.ok) {
      sendJson(res, 403, { ok: false, code: 'LEVEL_LOCKED', err: access.reason });
      return true;
    }
    if (!u.prog[cat].att || u.prog[cat].att.setNum !== setNum) {
      u.prog[cat].att = { setNum, startedAt: Date.now(), qScores: {} };
    }
    const score = Math.max(0, Math.min(100, Number(body.score || 0)));
    const completed = !!body.completed;
    const prev = u.prog[cat].att.qScores[qIdx];
    if (!prev || score >= prev.score) {
      u.prog[cat].att.qScores[qIdx] = { score, completed: completed || !!(prev && prev.completed) };
    }
    writeStore(store);
    sendJson(res, 200, { ok: true, recorded: u.prog[cat].att.qScores[qIdx] });
    return true;
  }

  if (req.method === 'POST' && pathname === '/api/assess/finish') {
    const body = await readJsonBody(req);
    const cat = String(body.cat || '');
    const setNum = Number(body.setNum || body.level || 1);
    const { u } = ensureUserRecord(store, body.user);
    const access = checkSetAccess(u, cat, setNum);
    if (!access.ok) {
      sendJson(res, 403, { ok: false, code: 'LEVEL_LOCKED', err: access.reason, locks: computeLockMap(u) });
      return true;
    }
    const meta = PROG_TRACKS[cat];
    const att = u.prog[cat].att;
    const qIds = Array.isArray(body.qIndices) ? body.qIndices : [2 * setNum - 2, 2 * setNum - 1];
    // Use server-recorded submission scores if present, or verify payload consistency
    const scores = qIds.map(qi => {
      const srv = att && att.qScores && att.qScores[qi];
      return srv ? srv : { score: 0, completed: false };
    });
    const avgScore = scores.length ? Math.round(scores.reduce((a, b) => a + b.score, 0) / scores.length) : 0;
    const allCompleted = scores.length > 0 && scores.every(x => x.completed);
    const elig = allCompleted && avgScore >= 90;
    if (elig) {
      u.prog[cat].done[setNum] = Math.max(u.prog[cat].done[setNum] || 0, avgScore);
      u.prog[cat].unlocked = Math.max(u.prog[cat].unlocked, Math.min(meta.sets, setNum + 1));
    }
    u.prog[cat].att = null;
    writeStore(store);
    sendJson(res, 200, { ok: true, score: avgScore, elig, locks: computeLockMap(u) });
    return true;
  }

  // ===== Web Development Questions, Validation, JSX Compiler & Admin =====
  if (req.method === 'GET' && pathname === '/api/web/questions') {
    const tech = (reqUrl.searchParams.get('tech') || '').toLowerCase();
    let qs = getWebQuestionsMerged(store, false);
    if (tech) qs = qs.filter(q => q.tech === tech);
    sendJson(res, 200, { ok: true, questions: qs });
    return true;
  }

  if (req.method === 'POST' && pathname === '/api/web/compile-jsx') {
    const body = await readJsonBody(req);
    const code = String(body.code || '');
    if (!code.trim()) {
      sendJson(res, 400, { ok: false, err: 'No JSX code provided.' });
      return true;
    }
    try {
      const result = sucraseTransform(code, { transforms: ['jsx'] });
      sendJson(res, 200, { ok: true, jsCode: result.code });
    } catch (err) {
      const line = (err && err.loc && err.loc.line) || 0;
      sendJson(res, 200, { ok: false, line, err: String(err && err.message ? err.message : err) });
    }
    return true;
  }

  if (req.method === 'POST' && pathname === '/api/web/test') {
    const body = await readJsonBody(req);
    const qid = String(body.qid || '');
    const code = String(body.code || '');
    const user = body.user;
    const q = WEB_DEV_DEFAULT_QUESTIONS.find(x => x.id === qid);
    if (!q || (q.tech !== 'js' && q.tech !== 'node')) {
      sendJson(res, 400, { ok: false, err: 'Unsupported Web Dev backend test question.' });
      return true;
    }
    const tests = Array.isArray(q.testCases) ? q.testCases : [];
    const results = [];
    for (const tc of tests) {
      const harness = `${code}\n;(function(){\n  const __passed = !!(${tc.assertExpr});\n  if (!__passed) throw new Error("Assertion failed: " + ${JSON.stringify(tc.label)});\n  console.log("__TEST_PASS__");\n})();\n`;
      const wr = await dispatchToWorker(q.tech, harness, [''], 5000);
      const r0 = (wr.results && wr.results[0]) || { ok: false, err: wr.error || 'Failed', out: '' };
      results.push({
        label: tc.label,
        passed: !!(r0.ok && r0.out.includes('__TEST_PASS__')),
        err: r0.ok ? '' : (r0.err || 'Assertion failed')
      });
    }
    const passedCount = results.filter(r => r.passed).length;
    const score = tests.length ? Math.round((passedCount / tests.length) * 100) : 0;
    const { u } = ensureUserRecord(store, user);
    const prev = u.webPrac[qid] || {};
    u.webPrac[qid] = {
      passed: prev.passed || passedCount === tests.length,
      score: Math.max(prev.score || 0, score),
      updatedAt: Date.now()
    };
    writeStore(store);
    sendJson(res, 200, { ok: true, results, passedCount, total: tests.length, score, allPassed: passedCount === tests.length });
    return true;
  }

  if (req.method === 'POST' && pathname === '/api/web/save-result') {
    const body = await readJsonBody(req);
    const qid = String(body.qid || '');
    const q = WEB_DEV_DEFAULT_QUESTIONS.find(x => x.id === qid);
    if (!q) {
      sendJson(res, 400, { ok: false, err: 'Unknown Web Dev question.' });
      return true;
    }
    const { u } = ensureUserRecord(store, body.user);
    const score = Math.max(0, Math.min(100, Number(body.score || 0)));
    const passed = !!body.passed;
    const prev = u.webPrac[qid] || {};
    u.webPrac[qid] = {
      passed: !!(prev.passed || passed),
      score: Math.max(prev.score || 0, score),
      updatedAt: Date.now()
    };
    writeStore(store);
    sendJson(res, 200, { ok: true, record: u.webPrac[qid] });
    return true;
  }

  if (req.method === 'GET' && pathname === '/api/admin/web/questions') {
    if (!isAdminAuthorized(req)) { sendJson(res, 401, { ok: false, err: 'Unauthorized' }); return true; }
    sendJson(res, 200, { ok: true, questions: getWebQuestionsMerged(store, true) });
    return true;
  }

  if (req.method === 'POST' && pathname === '/api/admin/web/approve') {
    if (!isAdminAuthorized(req)) { sendJson(res, 401, { ok: false, err: 'Unauthorized' }); return true; }
    const body = await readJsonBody(req);
    const qid = String(body.qid || '');
    const exists = WEB_DEV_DEFAULT_QUESTIONS.some(x => x.id === qid);
    if (!exists) { sendJson(res, 404, { ok: false, err: 'Question not found' }); return true; }
    store.webAdmin.overrides[qid] = Object.assign({}, store.webAdmin.overrides[qid], {
      approved: body.approved !== false
    });
    writeStore(store);
    sendJson(res, 200, { ok: true });
    return true;
  }

  return false;
}

module.exports = {
  handlePortalRoute,
  WEB_DEV_DEFAULT_QUESTIONS,
  PROG_TRACKS
};

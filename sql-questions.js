// Database Programming (SQL) – 7 Levels × 5 Sets × 2 Questions = 70 Unique Verified SQL Questions
// Each question provides: id, level, set, title, topic, scenario, task, schemaDesc, sampleTables, expectedDesc, tpl, ordered, mode,
// baseSetupSql, datasets (6 isolated seeds: [0]=open sample, [1..5]=hidden), oracleSql, verifySql, checkErrorSql, expectIdxTable

function empSeed(rows) {
  const vals = rows.map(r => `(${r[0]}, '${r[1]}', '${r[2]}', ${r[3]}, ${r[4] == null ? 'NULL' : r[4]}, '${r[5]}')`).join(',\n');
  return `CREATE TABLE employees (
  id INTEGER PRIMARY KEY,
  name TEXT NOT NULL,
  dept TEXT NOT NULL,
  salary INTEGER NOT NULL,
  bonus INTEGER,
  city TEXT NOT NULL
);\nINSERT INTO employees VALUES\n${vals};`;
}

function ordSeed(custRows, ordRows) {
  const cv = custRows.map(r => `(${r[0]}, '${r[1]}', '${r[2]}')`).join(',\n');
  const ov = ordRows.map(r => `(${r[0]}, ${r[1]}, '${r[2]}', ${r[3]}, '${r[4]}')`).join(',\n');
  return `CREATE TABLE customers (
  id INTEGER PRIMARY KEY,
  name TEXT NOT NULL,
  tier TEXT NOT NULL
);
CREATE TABLE orders (
  id INTEGER PRIMARY KEY,
  cust_id INTEGER REFERENCES customers(id),
  product TEXT NOT NULL,
  amount INTEGER NOT NULL,
  status TEXT NOT NULL
);
INSERT INTO customers VALUES\n${cv};
INSERT INTO orders VALUES\n${ov};`;
}

function empSeeds6() {
  return [
    empSeed([
      [1, 'Arun', 'Engineering', 75000, 5000, 'Chennai'],
      [2, 'Bala', 'HR', 42000, null, 'Coimbatore'],
      [3, 'Chitra', 'Engineering', 88000, 8000, 'Bengaluru'],
      [4, 'Divya', 'Sales', 54000, 2000, 'Chennai'],
      [5, 'Eshan', 'Finance', 61000, null, 'Madurai'],
      [6, 'Farah', 'Sales', 48000, 1500, 'Coimbatore']
    ]),
    empSeed([
      [10, 'Kiran', 'Engineering', 92000, 10000, 'Hyderabad'],
      [11, 'Lakshmi', 'HR', 39000, 1000, 'Chennai'],
      [12, 'Manoj', 'Engineering', 60000, null, 'Chennai']
    ]),
    empSeed([
      [21, 'Nisha', 'Sales', 59999, 500, 'Bengaluru'],
      [22, 'Omkar', 'Sales', 60001, 4000, 'Coimbatore'],
      [23, 'Priya', 'Finance', 72000, null, 'Madurai'],
      [24, 'Qadir', 'HR', 45000, null, 'Chennai']
    ]),
    empSeed([
      [31, 'Ravi', 'HR', 51000, 0, 'Chennai'],
      [32, 'Sita', 'HR', 47000, null, 'Chennai']
    ]),
    empSeed([
      [41, 'Tara', 'Engineering', 105000, 12000, 'Bengaluru'],
      [42, 'Uday', 'Sales', 64000, 3000, 'Hyderabad'],
      [43, 'Varun', 'Finance', 81000, null, 'Chennai'],
      [44, 'Waseem', 'Engineering', 58000, 2500, 'Coimbatore'],
      [45, 'Zoya', 'Finance', 95000, 7000, 'Bengaluru']
    ]),
    empSeed([
      [51, 'Asha', 'Sales', 55000, null, 'Madurai'],
      [52, 'Babu', 'Engineering', 69000, 3500, 'Chennai'],
      [53, 'Celine', 'Marketing', 62000, 2000, 'Bengaluru']
    ])
  ];
}

function ordSeeds6() {
  return [
    ordSeed(
      [[1, 'Ananya', 'Gold'], [2, 'Bharat', 'Silver'], [3, 'Charan', 'Gold'], [4, 'Deepa', 'Bronze']],
      [[101, 1, 'Laptop', 65000, 'PAID'], [102, 1, 'Mouse', 1200, 'PAID'], [103, 2, 'Keyboard', 2500, 'PENDING'], [104, 3, 'Monitor', 18000, 'PAID']]
    ),
    ordSeed(
      [[1, 'Gita', 'Silver'], [2, 'Hari', 'Gold'], [3, 'Indu', 'Silver']],
      [[201, 1, 'Tablet', 22000, 'PAID'], [202, 2, 'Phone', 35000, 'CANCELLED'], [203, 2, 'Charger', 900, 'PAID']]
    ),
    ordSeed(
      [[1, 'Jaya', 'Bronze'], [2, 'Karthik', 'Gold']],
      [[301, 1, 'Desk', 9000, 'PAID'], [302, 2, 'Chair', 7000, 'PAID'], [303, 2, 'Lamp', 1500, 'PAID']]
    ),
    ordSeed(
      [[1, 'Leela', 'Gold'], [2, 'Mohan', 'Silver'], [3, 'Neha', 'Bronze']],
      [[401, 2, 'Webcam', 3200, 'PAID']]
    ),
    ordSeed(
      [[1, 'Pooja', 'Gold'], [2, 'Rohan', 'Gold'], [3, 'Sneha', 'Silver'], [4, 'Tarun', 'Bronze']],
      [[501, 1, 'SSD', 5500, 'PAID'], [502, 2, 'RAM', 4200, 'PENDING'], [503, 3, 'Monitor', 15000, 'PAID'], [504, 1, 'Cable', 400, 'CANCELLED']]
    ),
    ordSeed(
      [[1, 'Uma', 'Silver'], [2, 'Vikram', 'Bronze']],
      [[601, 1, 'Speaker', 4000, 'PAID'], [602, 2, 'Mic', 2200, 'PAID']]
    )
  ];
}

// ==========================================
// LEVEL 1: Data Types, DDL & DML, Constraints (PRIMARY KEY), Clauses (FROM, WHERE, DISTINCT)
// ==========================================
const SQL_L1 = [
  {
    id: 'sql1_1', level: 1, set: 1,
    title: 'Create Students Table With Data Types & Primary Key',
    topic: 'Data Types, DDL and DML Commands, Constraints – Primary Key',
    scenario: 'A college portal needs a new students table storing numeric IDs, student names, and GPAs.',
    task: 'Write a CREATE TABLE statement for table students with columns: id (INTEGER PRIMARY KEY), name (TEXT), and gpa (REAL). Then INSERT two rows: (1, \'Anu\', 8.5) and (2, \'Balu\', 9.1).',
    schemaDesc: 'New empty database (no pre-existing tables).',
    sampleDesc: 'Empty database -> must contain table students with 2 rows.',
    expectedDesc: 'Querying SELECT id, name, gpa FROM students ORDER BY id returns 2 rows: (1, Anu, 8.5) and (2, Balu, 9.1). Also verifies PRIMARY KEY rejects duplicate id 1.',
    tpl: 'CREATE TABLE students (\n  \n);\nINSERT INTO students VALUES (1, \'Anu\', 8.5), (2, \'Balu\', 9.1);',
    mode: 'script', ordered: true,
    datasets: ['', '', '', '', '', ''],
    oracleSql: "CREATE TABLE students (id INTEGER PRIMARY KEY, name TEXT, gpa REAL); INSERT INTO students VALUES (1, 'Anu', 8.5), (2, 'Balu', 9.1);",
    verifySql: 'SELECT id, name, gpa FROM students ORDER BY id;',
    checkErrorSql: "INSERT INTO students VALUES (1, 'Dup', 7.0);"
  },
  {
    id: 'sql1_2', level: 1, set: 1,
    title: 'Insert, Update & Delete Book Inventory (DML)',
    topic: 'DDL and DML Commands',
    scenario: 'Manage a pre-created books table with DML commands after stock changes.',
    task: 'Update the stock of book id 2 to 15, delete book id 3, and insert a new book (4, \'Clean Code\', 12).',
    schemaDesc: 'books(id INTEGER PRIMARY KEY, title TEXT, stock INTEGER)',
    sampleDesc: 'Initial rows: (1, \'C Basics\', 10), (2, \'SQL Guide\', 5), (3, \'Old Notes\', 0)',
    expectedDesc: 'Remaining books ordered by id: (1, C Basics, 10), (2, SQL Guide, 15), (4, Clean Code, 12).',
    tpl: '-- Write UPDATE, DELETE, and INSERT statements\n',
    mode: 'script', ordered: true,
    datasets: [
      "CREATE TABLE books (id INTEGER PRIMARY KEY, title TEXT, stock INTEGER); INSERT INTO books VALUES (1,'C Basics',10),(2,'SQL Guide',5),(3,'Old Notes',0);",
      "CREATE TABLE books (id INTEGER PRIMARY KEY, title TEXT, stock INTEGER); INSERT INTO books VALUES (1,'Linux Intro',8),(2,'SQL Guide',1),(3,'Draft',4);",
      "CREATE TABLE books (id INTEGER PRIMARY KEY, title TEXT, stock INTEGER); INSERT INTO books VALUES (1,'Java Core',20),(2,'SQL Guide',99),(3,'Archive',2);",
      "CREATE TABLE books (id INTEGER PRIMARY KEY, title TEXT, stock INTEGER); INSERT INTO books VALUES (1,'Python 101',3),(2,'SQL Guide',0),(3,'Temp',10);",
      "CREATE TABLE books (id INTEGER PRIMARY KEY, title TEXT, stock INTEGER); INSERT INTO books VALUES (1,'DSA',7),(2,'SQL Guide',12),(3,'Legacy',5);",
      "CREATE TABLE books (id INTEGER PRIMARY KEY, title TEXT, stock INTEGER); INSERT INTO books VALUES (1,'DBMS',6),(2,'SQL Guide',4),(3,'Removed',1);"
    ],
    oracleSql: "UPDATE books SET stock = 15 WHERE id = 2; DELETE FROM books WHERE id = 3; INSERT INTO books VALUES (4, 'Clean Code', 12);",
    verifySql: 'SELECT id, title, stock FROM books ORDER BY id;'
  },
  {
    id: 'sql1_3', level: 1, set: 2,
    title: 'Filter Engineering Employees Using FROM & WHERE',
    topic: 'Clauses – FROM, WHERE',
    scenario: 'HR wants a list of all employees working in the Engineering department.',
    task: 'Select id, name, and salary from employees where dept equals \'Engineering\', ordered by id ascending.',
    schemaDesc: 'employees(id INTEGER PRIMARY KEY, name TEXT, dept TEXT, salary INTEGER, bonus INTEGER, city TEXT)',
    sampleDesc: '6 employees across Engineering, HR, Sales, Finance.',
    expectedDesc: 'Engineering staff ids, names, and salaries ordered by id.',
    tpl: 'SELECT id, name, salary\nFROM employees\nWHERE \nORDER BY id;',
    mode: 'select', ordered: true,
    datasets: empSeeds6(),
    oracleSql: "SELECT id, name, salary FROM employees WHERE dept = 'Engineering' ORDER BY id;"
  },
  {
    id: 'sql1_4', level: 1, set: 2,
    title: 'Unique Employee Cities With DISTINCT',
    topic: 'Clauses – FROM, DISTINCT',
    scenario: 'Management wants to know every distinct city where employees are located.',
    task: 'Write a query using SELECT DISTINCT to return all unique city names from employees, ordered alphabetically.',
    schemaDesc: 'employees(id INTEGER PRIMARY KEY, name TEXT, dept TEXT, salary INTEGER, bonus INTEGER, city TEXT)',
    sampleDesc: 'Cities include Chennai, Coimbatore, Bengaluru, Madurai.',
    expectedDesc: 'Distinct city names sorted A–Z.',
    tpl: 'SELECT DISTINCT city\nFROM employees\nORDER BY city;',
    mode: 'select', ordered: true,
    datasets: empSeeds6(),
    oracleSql: 'SELECT DISTINCT city FROM employees ORDER BY city;'
  },
  {
    id: 'sql1_5', level: 1, set: 3,
    title: 'Alter Table & Conditional DML Salary Hike',
    topic: 'DDL and DML Commands, Clauses – WHERE',
    scenario: 'Give all Chennai employees a salary increase of 5000 and add a grade column.',
    task: 'ALTER TABLE employees ADD COLUMN grade TEXT DEFAULT \'A\'; then UPDATE employees SET salary = salary + 5000 WHERE city = \'Chennai\';',
    schemaDesc: 'employees(id INTEGER PRIMARY KEY, name TEXT, dept TEXT, salary INTEGER, bonus INTEGER, city TEXT)',
    sampleDesc: 'Employees in Chennai receive +5000; all get grade A.',
    expectedDesc: 'id, name, city, salary, grade ordered by id.',
    tpl: 'ALTER TABLE employees ADD COLUMN grade TEXT DEFAULT \'A\';\nUPDATE employees SET salary = salary + 5000 WHERE city = \'Chennai\';',
    mode: 'script', ordered: true,
    datasets: empSeeds6(),
    oracleSql: "ALTER TABLE employees ADD COLUMN grade TEXT DEFAULT 'A'; UPDATE employees SET salary = salary + 5000 WHERE city = 'Chennai';",
    verifySql: 'SELECT id, name, city, salary, grade FROM employees ORDER BY id;'
  },
  {
    id: 'sql1_6', level: 1, set: 3,
    title: 'Distinct High-Paying Departments',
    topic: 'Clauses – FROM, WHERE, DISTINCT',
    scenario: 'Identify departments that have at least one employee earning at least 60000.',
    task: 'Return distinct dept names from employees where salary >= 60000, sorted alphabetically.',
    schemaDesc: 'employees(id INTEGER PRIMARY KEY, name TEXT, dept TEXT, salary INTEGER, bonus INTEGER, city TEXT)',
    sampleDesc: 'Filters employees by salary >= 60000 before deduplicating dept.',
    expectedDesc: 'Sorted distinct dept column.',
    tpl: 'SELECT DISTINCT dept\nFROM employees\nWHERE salary >= 60000\nORDER BY dept;',
    mode: 'select', ordered: true,
    datasets: empSeeds6(),
    oracleSql: 'SELECT DISTINCT dept FROM employees WHERE salary >= 60000 ORDER BY dept;'
  },
  {
    id: 'sql1_7', level: 1, set: 4,
    title: 'Create Products Catalog With Primary Key Constraint',
    topic: 'Data Types, DDL, Constraints – Primary Key',
    scenario: 'Design a catalog table storing SKU IDs, product titles, and unit prices.',
    task: 'Create table products(sku INTEGER PRIMARY KEY, title TEXT, price REAL) and insert (101, \'Mouse\', 499.5), (102, \'Cable\', 199.0).',
    schemaDesc: 'Clean database with no tables.',
    sampleDesc: 'Inserts 2 product rows.',
    expectedDesc: '2 rows from products ordered by sku, and PRIMARY KEY enforces unique sku.',
    tpl: 'CREATE TABLE products (\n  sku INTEGER PRIMARY KEY,\n  title TEXT,\n  price REAL\n);\nINSERT INTO products VALUES (101, \'Mouse\', 499.5), (102, \'Cable\', 199.0);',
    mode: 'script', ordered: true,
    datasets: ['', '', '', '', '', ''],
    oracleSql: "CREATE TABLE products (sku INTEGER PRIMARY KEY, title TEXT, price REAL); INSERT INTO products VALUES (101, 'Mouse', 499.5), (102, 'Cable', 199.0);",
    verifySql: 'SELECT sku, title, price FROM products ORDER BY sku;',
    checkErrorSql: "INSERT INTO products VALUES (101, 'Duplicate', 10.0);"
  },
  {
    id: 'sql1_8', level: 1, set: 4,
    title: 'Delete Low-Stock & Paid-Check Cleanup (DML)',
    topic: 'DDL and DML Commands, WHERE Clause',
    scenario: 'Remove cancelled orders before archiving the orders table.',
    task: 'Delete all rows from orders where status = \'CANCELLED\'.',
    schemaDesc: 'customers & orders tables',
    sampleDesc: 'Orders with status PAID, PENDING, CANCELLED.',
    expectedDesc: 'Remaining order id, product, status ordered by id.',
    tpl: 'DELETE FROM orders WHERE status = \'CANCELLED\';',
    mode: 'script', ordered: true,
    datasets: [
      "CREATE TABLE orders (id INTEGER PRIMARY KEY, cust_id INTEGER, product TEXT, amount INTEGER, status TEXT); INSERT INTO orders VALUES (101,1,'Laptop',65000,'PAID'),(102,1,'Mouse',1200,'CANCELLED'),(103,2,'Keyboard',2500,'PENDING');",
      "CREATE TABLE orders (id INTEGER PRIMARY KEY, cust_id INTEGER, product TEXT, amount INTEGER, status TEXT); INSERT INTO orders VALUES (201,1,'Tablet',22000,'PAID'),(202,2,'Phone',35000,'CANCELLED');",
      "CREATE TABLE orders (id INTEGER PRIMARY KEY, cust_id INTEGER, product TEXT, amount INTEGER, status TEXT); INSERT INTO orders VALUES (301,1,'Desk',9000,'CANCELLED'),(302,2,'Chair',7000,'PAID'),(303,2,'Lamp',1500,'CANCELLED');",
      "CREATE TABLE orders (id INTEGER PRIMARY KEY, cust_id INTEGER, product TEXT, amount INTEGER, status TEXT); INSERT INTO orders VALUES (401,2,'Webcam',3200,'PAID'),(402,2,'Mic',1100,'CANCELLED');",
      "CREATE TABLE orders (id INTEGER PRIMARY KEY, cust_id INTEGER, product TEXT, amount INTEGER, status TEXT); INSERT INTO orders VALUES (501,1,'SSD',5500,'PAID'),(502,1,'Cable',400,'CANCELLED');",
      "CREATE TABLE orders (id INTEGER PRIMARY KEY, cust_id INTEGER, product TEXT, amount INTEGER, status TEXT); INSERT INTO orders VALUES (601,1,'Speaker',4000,'CANCELLED'),(602,2,'Router',3100,'PAID');"
    ],
    oracleSql: "DELETE FROM orders WHERE status = 'CANCELLED';",
    verifySql: 'SELECT id, product, status FROM orders ORDER BY id;'
  },
  {
    id: 'sql1_9', level: 1, set: 5,
    title: 'Paid Product List With WHERE Filter',
    topic: 'Clauses – FROM, WHERE',
    scenario: 'Retrieve all paid orders for billing reconciliation.',
    task: 'Select id, product, and amount from orders where status = \'PAID\', ordered by id ascending.',
    schemaDesc: 'orders(id, cust_id, product, amount, status)',
    sampleDesc: 'Mixed PAID, PENDING, CANCELLED orders.',
    expectedDesc: 'PAID orders only, ordered by id.',
    tpl: 'SELECT id, product, amount\nFROM orders\nWHERE status = \'PAID\'\nORDER BY id;',
    mode: 'select', ordered: true,
    datasets: ordSeeds6(),
    oracleSql: "SELECT id, product, amount FROM orders WHERE status = 'PAID' ORDER BY id;"
  },
  {
    id: 'sql1_10', level: 1, set: 5,
    title: 'Distinct Customer Tiers From Active Database',
    topic: 'Clauses – FROM, DISTINCT',
    scenario: 'List every distinct loyalty tier currently assigned in the customers table.',
    task: 'Write a SQL query to select DISTINCT tier from customers ordered alphabetically.',
    schemaDesc: 'customers(id, name, tier)',
    sampleDesc: 'Tiers such as Bronze, Gold, Silver.',
    expectedDesc: 'Unique tier names ordered A–Z.',
    tpl: 'SELECT DISTINCT tier\nFROM customers\nORDER BY tier;',
    mode: 'select', ordered: true,
    datasets: ordSeeds6(),
    oracleSql: 'SELECT DISTINCT tier FROM customers ORDER BY tier;'
  }
];

// ==========================================
// LEVEL 2: Constraints (NOT NULL, UNIQUE, PK, FK, CHECK, DEFAULT), Operators, BETWEEN, IN, LIKE, IS NULL/NOT NULL, AND/OR/NOT, LIMIT, Wildcards, AS, CASE, ORDER BY
// ==========================================
const SQL_L2 = [
  {
    id: 'sql2_1', level: 2, set: 1,
    title: 'Strict User Table With NOT NULL, UNIQUE, CHECK & DEFAULT',
    topic: 'NOT NULL, UNIQUE, PRIMARY KEY, CHECK, DEFAULT Constraints',
    scenario: 'Build a strictly validated accounts table ensuring valid usernames, non-negative balances, and default status.',
    task: 'Create table accounts(id INTEGER PRIMARY KEY, email TEXT NOT NULL UNIQUE, age INTEGER CHECK(age >= 18), status TEXT DEFAULT \'ACTIVE\'). Insert (1, \'a@gv.com\', 21, \'ACTIVE\') and (2, \'b@gv.com\', 25, DEFAULT/omitted via column list).',
    schemaDesc: 'Empty database (PRAGMA foreign_keys = ON).',
    sampleDesc: 'Inserts 2 valid rows; constraints block age < 18 or duplicate email.',
    expectedDesc: '2 rows ordered by id; invalid age < 18 raises constraint error.',
    tpl: 'CREATE TABLE accounts (\n  id INTEGER PRIMARY KEY,\n  email TEXT NOT NULL UNIQUE,\n  age INTEGER CHECK(age >= 18),\n  status TEXT DEFAULT \'ACTIVE\'\n);\nINSERT INTO accounts (id, email, age) VALUES (1, \'a@gv.com\', 21), (2, \'b@gv.com\', 25);',
    mode: 'script', ordered: true,
    datasets: ['', '', '', '', '', ''],
    oracleSql: "CREATE TABLE accounts (id INTEGER PRIMARY KEY, email TEXT NOT NULL UNIQUE, age INTEGER CHECK(age >= 18), status TEXT DEFAULT 'ACTIVE'); INSERT INTO accounts (id, email, age) VALUES (1, 'a@gv.com', 21), (2, 'b@gv.com', 25);",
    verifySql: 'SELECT id, email, age, status FROM accounts ORDER BY id;',
    checkErrorSql: "INSERT INTO accounts (id, email, age) VALUES (3, 'c@gv.com', 15);"
  },
  {
    id: 'sql2_2', level: 2, set: 1,
    title: 'Foreign Key Constraint Between Departments & Staff',
    topic: 'Primary Key & Foreign Key Constraints',
    scenario: 'Ensure every staff record links to an existing department using a Foreign Key constraint.',
    task: 'Create departments(id INTEGER PRIMARY KEY, name TEXT NOT NULL UNIQUE) and staff(id INTEGER PRIMARY KEY, name TEXT NOT NULL, dept_id INTEGER NOT NULL REFERENCES departments(id)). Insert dept (1, \'CSE\') and staff (10, \'Vikram\', 1).',
    schemaDesc: 'Empty database with PRAGMA foreign_keys = ON.',
    sampleDesc: 'Inserting staff with non-existent dept_id must fail.',
    expectedDesc: 'Staff (10, Vikram, 1) joined with CSE.',
    tpl: 'CREATE TABLE departments (\n  id INTEGER PRIMARY KEY,\n  name TEXT NOT NULL UNIQUE\n);\nCREATE TABLE staff (\n  id INTEGER PRIMARY KEY,\n  name TEXT NOT NULL,\n  dept_id INTEGER NOT NULL REFERENCES departments(id)\n);\nINSERT INTO departments VALUES (1, \'CSE\');\nINSERT INTO staff VALUES (10, \'Vikram\', 1);',
    mode: 'script', ordered: true,
    datasets: ['', '', '', '', '', ''],
    oracleSql: "CREATE TABLE departments (id INTEGER PRIMARY KEY, name TEXT NOT NULL UNIQUE); CREATE TABLE staff (id INTEGER PRIMARY KEY, name TEXT NOT NULL, dept_id INTEGER NOT NULL REFERENCES departments(id)); INSERT INTO departments VALUES (1, 'CSE'); INSERT INTO staff VALUES (10, 'Vikram', 1);",
    verifySql: 'SELECT s.id, s.name, d.name AS dept_name FROM staff s JOIN departments d ON s.dept_id = d.id ORDER BY s.id;',
    checkErrorSql: "INSERT INTO staff VALUES (11, 'Orphan', 999);"
  },
  {
    id: 'sql2_3', level: 2, set: 2,
    title: 'Arithmetic Compensation & Aliases (AS)',
    topic: 'Arithmetic Operators (+, -, *, /, %), Aliases (AS)',
    scenario: 'Compute total compensation and monthly base pay using arithmetic operators and column aliases.',
    task: 'From employees, select id, name, (salary + COALESCE(bonus, 0)) AS total_pay, and (salary / 12) AS monthly_base, ordered by id.',
    schemaDesc: 'employees(id, name, dept, salary, bonus, city)',
    sampleDesc: 'Adds salary + bonus (0 if NULL) and integer monthly_base.',
    expectedDesc: 'Columns: id, name, total_pay, monthly_base ordered by id.',
    tpl: 'SELECT id, name, (salary + COALESCE(bonus, 0)) AS total_pay, (salary / 12) AS monthly_base\nFROM employees\nORDER BY id;',
    mode: 'select', ordered: true,
    datasets: empSeeds6(),
    oracleSql: 'SELECT id, name, (salary + COALESCE(bonus, 0)) AS total_pay, (salary / 12) AS monthly_base FROM employees ORDER BY id;'
  },
  {
    id: 'sql2_4', level: 2, set: 2,
    title: 'Comparison Operators (<>, !=, >=, <=) & Modulo (%)',
    topic: 'Comparison Operators (=, <>, !=, >, <, >=, <=), Modulo (%)',
    scenario: 'Find even-ID employees outside HR earning between 50000 and 90000.',
    task: 'Select id, name, dept, salary from employees where dept <> \'HR\' AND salary >= 50000 AND salary <= 90000 AND (id % 2) = 0, ordered by id.',
    schemaDesc: 'employees(id, name, dept, salary, bonus, city)',
    sampleDesc: 'Applies comparison and modulo % operators.',
    expectedDesc: 'Matching employee rows ordered by id.',
    tpl: 'SELECT id, name, dept, salary\nFROM employees\nWHERE dept <> \'HR\' AND salary >= 50000 AND salary <= 90000 AND (id % 2) = 0\nORDER BY id;',
    mode: 'select', ordered: true,
    datasets: empSeeds6(),
    oracleSql: "SELECT id, name, dept, salary FROM employees WHERE dept <> 'HR' AND salary >= 50000 AND salary <= 90000 AND (id % 2) = 0 ORDER BY id;"
  },
  {
    id: 'sql2_5', level: 2, set: 3,
    title: 'BETWEEN, IN & NULL Checks (IS NULL / IS NOT NULL)',
    topic: 'BETWEEN, IN, IS NULL, IS NOT NULL',
    scenario: 'Audit employees without bonus who earn between 40000 and 85000 in Chennai or Madurai.',
    task: 'Select id, name, city, salary from employees where salary BETWEEN 40000 AND 85000 AND city IN (\'Chennai\', \'Madurai\') AND bonus IS NULL, ordered by id.',
    schemaDesc: 'employees(id, name, dept, salary, bonus, city)',
    sampleDesc: 'Filters using BETWEEN, IN, and IS NULL.',
    expectedDesc: 'Matching rows ordered by id.',
    tpl: 'SELECT id, name, city, salary\nFROM employees\nWHERE salary BETWEEN 40000 AND 85000\n  AND city IN (\'Chennai\', \'Madurai\')\n  AND bonus IS NULL\nORDER BY id;',
    mode: 'select', ordered: true,
    datasets: empSeeds6(),
    oracleSql: "SELECT id, name, city, salary FROM employees WHERE salary BETWEEN 40000 AND 85000 AND city IN ('Chennai', 'Madurai') AND bonus IS NULL ORDER BY id;"
  },
  {
    id: 'sql2_6', level: 2, set: 3,
    title: 'LIKE Wildcard Pattern Matching (%, _) & IS NOT NULL',
    topic: 'LIKE, Wildcard Operator (%, _), IS NOT NULL',
    scenario: 'Find bonus-eligible employees whose name has at least 5 characters and city starts with \'C\'.',
    task: 'Select id, name, city, bonus from employees where city LIKE \'C%\' AND name LIKE \'____%\' AND bonus IS NOT NULL, ordered by id.',
    schemaDesc: 'employees(id, name, dept, salary, bonus, city)',
    sampleDesc: 'Uses _ wildcard (4+ chars + %) and C%.',
    expectedDesc: 'Matching employee rows ordered by id.',
    tpl: 'SELECT id, name, city, bonus\nFROM employees\nWHERE city LIKE \'C%\'\n  AND name LIKE \'____%\'\n  AND bonus IS NOT NULL\nORDER BY id;',
    mode: 'select', ordered: true,
    datasets: empSeeds6(),
    oracleSql: "SELECT id, name, city, bonus FROM employees WHERE city LIKE 'C%' AND name LIKE '____%' AND bonus IS NOT NULL ORDER BY id;"
  },
  {
    id: 'sql2_7', level: 2, set: 4,
    title: 'Logical Operators (AND, OR, NOT)',
    topic: 'Logical Operators (AND, OR, NOT)',
    scenario: 'Select key employees who are either in Engineering earning > 70000 or NOT in HR with a non-null bonus.',
    task: 'Select id, name, dept, salary from employees where (dept = \'Engineering\' AND salary > 70000) OR (NOT dept = \'HR\' AND bonus IS NOT NULL), ordered by id.',
    schemaDesc: 'employees(id, name, dept, salary, bonus, city)',
    sampleDesc: 'Combines AND, OR, and NOT precedence with parentheses.',
    expectedDesc: 'id, name, dept, salary ordered by id.',
    tpl: 'SELECT id, name, dept, salary\nFROM employees\nWHERE (dept = \'Engineering\' AND salary > 70000)\n   OR (NOT dept = \'HR\' AND bonus IS NOT NULL)\nORDER BY id;',
    mode: 'select', ordered: true,
    datasets: empSeeds6(),
    oracleSql: "SELECT id, name, dept, salary FROM employees WHERE (dept = 'Engineering' AND salary > 70000) OR (NOT dept = 'HR' AND bonus IS NOT NULL) ORDER BY id;"
  },
  {
    id: 'sql2_8', level: 2, set: 4,
    title: 'Top-2 Highest Salaries With ORDER BY & LIMIT',
    topic: 'ORDER BY, LIMIT, Aliases (AS)',
    scenario: 'Display the top 2 highest-paid employees in the company.',
    task: 'Select name AS employee_name, salary from employees ordered by salary DESC, id ASC LIMIT 2.',
    schemaDesc: 'employees(id, name, dept, salary, bonus, city)',
    sampleDesc: 'Tie-breaks descending salary with id ASC.',
    expectedDesc: 'Top 2 rows (employee_name, salary).',
    tpl: 'SELECT name AS employee_name, salary\nFROM employees\nORDER BY salary DESC, id ASC\nLIMIT 2;',
    mode: 'select', ordered: true,
    datasets: empSeeds6(),
    oracleSql: 'SELECT name AS employee_name, salary FROM employees ORDER BY salary DESC, id ASC LIMIT 2;'
  },
  {
    id: 'sql2_9', level: 2, set: 5,
    title: 'Salary Band Classification With CASE Expression',
    topic: 'CASE, AS, ORDER BY',
    scenario: 'Categorize every employee into High, Mid, or Entry salary tiers.',
    task: 'Select id, name, CASE WHEN salary >= 75000 THEN \'High\' WHEN salary >= 50000 THEN \'Mid\' ELSE \'Entry\' END AS band FROM employees ORDER BY id.',
    schemaDesc: 'employees(id, name, dept, salary, bonus, city)',
    sampleDesc: 'Evaluates salary into High / Mid / Entry bands.',
    expectedDesc: 'id, name, band ordered by id.',
    tpl: 'SELECT id, name,\n  CASE\n    WHEN salary >= 75000 THEN \'High\'\n    WHEN salary >= 50000 THEN \'Mid\'\n    ELSE \'Entry\'\n  END AS band\nFROM employees\nORDER BY id;',
    mode: 'select', ordered: true,
    datasets: empSeeds6(),
    oracleSql: "SELECT id, name, CASE WHEN salary >= 75000 THEN 'High' WHEN salary >= 50000 THEN 'Mid' ELSE 'Entry' END AS band FROM employees ORDER BY id;"
  },
  {
    id: 'sql2_10', level: 2, set: 5,
    title: 'Multi-Column Sort With Operators & Aliases',
    topic: 'ORDER BY, Arithmetic Operators, LIKE, AS',
    scenario: 'Rank paid orders by 10% discounted total and product name.',
    task: 'Select id, product, (amount * 9 / 10) AS net_amount from orders where status != \'CANCELLED\' ORDER BY net_amount DESC, id ASC.',
    schemaDesc: 'orders(id, cust_id, product, amount, status)',
    sampleDesc: 'Excludes cancelled orders and applies 10% discount.',
    expectedDesc: 'id, product, net_amount ordered by net_amount DESC, id ASC.',
    tpl: 'SELECT id, product, (amount * 9 / 10) AS net_amount\nFROM orders\nWHERE status != \'CANCELLED\'\nORDER BY net_amount DESC, id ASC;',
    mode: 'select', ordered: true,
    datasets: ordSeeds6(),
    oracleSql: "SELECT id, product, (amount * 9 / 10) AS net_amount FROM orders WHERE status != 'CANCELLED' ORDER BY net_amount DESC, id ASC;"
  }
];

// ==========================================
// LEVEL 3: Aggregation Functions, GROUP BY Clause, HAVING Clause
// ==========================================
const SQL_L3 = [
  {
    id: 'sql3_1', level: 3, set: 1,
    title: 'Company Payroll Summary With COUNT & SUM',
    topic: 'Aggregation Functions (COUNT, SUM)',
    scenario: 'Finance needs total headcount and total base salary expenditure.',
    task: 'Select COUNT(*) AS total_staff and SUM(salary) AS total_payroll from employees.',
    schemaDesc: 'employees(id, name, dept, salary, bonus, city)',
    sampleDesc: 'Returns 1 summary row across all employees.',
    expectedDesc: 'Single row: total_staff, total_payroll.',
    tpl: 'SELECT COUNT(*) AS total_staff, SUM(salary) AS total_payroll\nFROM employees;',
    mode: 'select', ordered: true,
    datasets: empSeeds6(),
    oracleSql: 'SELECT COUNT(*) AS total_staff, SUM(salary) AS total_payroll FROM employees;'
  },
  {
    id: 'sql3_2', level: 3, set: 1,
    title: 'Total Paid Revenue From Orders',
    topic: 'Aggregation Functions (COUNT, SUM)',
    scenario: 'Summarize total revenue and order count strictly for PAID orders.',
    task: 'Select COUNT(*) AS paid_count and COALESCE(SUM(amount), 0) AS paid_revenue from orders where status = \'PAID\'.',
    schemaDesc: 'orders(id, cust_id, product, amount, status)',
    sampleDesc: 'Aggregates PAID orders only.',
    expectedDesc: 'paid_count, paid_revenue.',
    tpl: 'SELECT COUNT(*) AS paid_count, COALESCE(SUM(amount), 0) AS paid_revenue\nFROM orders\nWHERE status = \'PAID\';',
    mode: 'select', ordered: true,
    datasets: ordSeeds6(),
    oracleSql: "SELECT COUNT(*) AS paid_count, COALESCE(SUM(amount), 0) AS paid_revenue FROM orders WHERE status = 'PAID';"
  },
  {
    id: 'sql3_3', level: 3, set: 2,
    title: 'Salary Statistics With AVG, MIN & MAX',
    topic: 'Aggregation Functions (AVG, MIN, MAX)',
    scenario: 'Compute minimum, maximum, and rounded average salary across the company.',
    task: 'Select MIN(salary) AS min_sal, MAX(salary) AS max_sal, ROUND(AVG(salary), 2) AS avg_sal from employees.',
    schemaDesc: 'employees(id, name, dept, salary, bonus, city)',
    sampleDesc: '1 summary row with min_sal, max_sal, avg_sal.',
    expectedDesc: 'min_sal, max_sal, avg_sal.',
    tpl: 'SELECT MIN(salary) AS min_sal, MAX(salary) AS max_sal, ROUND(AVG(salary), 2) AS avg_sal\nFROM employees;',
    mode: 'select', ordered: true,
    datasets: empSeeds6(),
    oracleSql: 'SELECT MIN(salary) AS min_sal, MAX(salary) AS max_sal, ROUND(AVG(salary), 2) AS avg_sal FROM employees;'
  },
  {
    id: 'sql3_4', level: 3, set: 2,
    title: 'Count Employees With & Without Bonus',
    topic: 'Aggregation Functions (COUNT column vs COUNT*)',
    scenario: 'Measure how many employees actually have a non-null bonus vs total employees.',
    task: 'Select COUNT(*) AS all_employees, COUNT(bonus) AS bonus_employees, COALESCE(SUM(bonus), 0) AS total_bonus FROM employees.',
    schemaDesc: 'employees(id, name, dept, salary, bonus, city)',
    sampleDesc: 'Demonstrates COUNT(bonus) ignores NULLs.',
    expectedDesc: 'all_employees, bonus_employees, total_bonus.',
    tpl: 'SELECT COUNT(*) AS all_employees, COUNT(bonus) AS bonus_employees, COALESCE(SUM(bonus), 0) AS total_bonus\nFROM employees;',
    mode: 'select', ordered: true,
    datasets: empSeeds6(),
    oracleSql: 'SELECT COUNT(*) AS all_employees, COUNT(bonus) AS bonus_employees, COALESCE(SUM(bonus), 0) AS total_bonus FROM employees;'
  },
  {
    id: 'sql3_5', level: 3, set: 3,
    title: 'Department Headcount & Total Salary (GROUP BY)',
    topic: 'Aggregation Functions, GROUP BY Clause',
    scenario: 'Break down employee count and salary sum by department.',
    task: 'Select dept, COUNT(*) AS staff_count, SUM(salary) AS dept_salary from employees GROUP BY dept ORDER BY dept.',
    schemaDesc: 'employees(id, name, dept, salary, bonus, city)',
    sampleDesc: 'Grouped by department alphabetically.',
    expectedDesc: 'dept, staff_count, dept_salary ordered by dept.',
    tpl: 'SELECT dept, COUNT(*) AS staff_count, SUM(salary) AS dept_salary\nFROM employees\nGROUP BY dept\nORDER BY dept;',
    mode: 'select', ordered: true,
    datasets: empSeeds6(),
    oracleSql: 'SELECT dept, COUNT(*) AS staff_count, SUM(salary) AS dept_salary FROM employees GROUP BY dept ORDER BY dept;'
  },
  {
    id: 'sql3_6', level: 3, set: 3,
    title: 'City & Department Average Salary (Multi-Column GROUP BY)',
    topic: 'GROUP BY Clause, Aggregation Functions',
    scenario: 'Find average salary grouped by both city and department.',
    task: 'Select city, dept, ROUND(AVG(salary), 1) AS avg_sal from employees GROUP BY city, dept ORDER BY city, dept.',
    schemaDesc: 'employees(id, name, dept, salary, bonus, city)',
    sampleDesc: 'Composite grouping over (city, dept).',
    expectedDesc: 'city, dept, avg_sal ordered by city, dept.',
    tpl: 'SELECT city, dept, ROUND(AVG(salary), 1) AS avg_sal\nFROM employees\nGROUP BY city, dept\nORDER BY city, dept;',
    mode: 'select', ordered: true,
    datasets: empSeeds6(),
    oracleSql: 'SELECT city, dept, ROUND(AVG(salary), 1) AS avg_sal FROM employees GROUP BY city, dept ORDER BY city, dept;'
  },
  {
    id: 'sql3_7', level: 3, set: 4,
    title: 'High-Average Departments With HAVING Clause',
    topic: 'GROUP BY Clause, HAVING Clause',
    scenario: 'List only departments whose average salary exceeds 55000.',
    task: 'Select dept, ROUND(AVG(salary), 2) AS avg_sal from employees GROUP BY dept HAVING AVG(salary) > 55000 ORDER BY dept.',
    schemaDesc: 'employees(id, name, dept, salary, bonus, city)',
    sampleDesc: 'Uses HAVING to filter aggregated groups.',
    expectedDesc: 'dept, avg_sal for departments with AVG(salary) > 55000.',
    tpl: 'SELECT dept, ROUND(AVG(salary), 2) AS avg_sal\nFROM employees\nGROUP BY dept\nHAVING AVG(salary) > 55000\nORDER BY dept;',
    mode: 'select', ordered: true,
    datasets: empSeeds6(),
    oracleSql: 'SELECT dept, ROUND(AVG(salary), 2) AS avg_sal FROM employees GROUP BY dept HAVING AVG(salary) > 55000 ORDER BY dept;'
  },
  {
    id: 'sql3_8', level: 3, set: 4,
    title: 'Multi-Employee Cities Using GROUP BY & HAVING COUNT',
    topic: 'GROUP BY Clause, HAVING Clause',
    scenario: 'Identify cities employing more than 1 person.',
    task: 'Select city, COUNT(*) AS cnt from employees GROUP BY city HAVING COUNT(*) > 1 ORDER BY cnt DESC, city ASC.',
    schemaDesc: 'employees(id, name, dept, salary, bonus, city)',
    sampleDesc: 'Cities having 2 or more employees.',
    expectedDesc: 'city, cnt ordered by cnt DESC, city ASC.',
    tpl: 'SELECT city, COUNT(*) AS cnt\nFROM employees\nGROUP BY city\nHAVING COUNT(*) > 1\nORDER BY cnt DESC, city ASC;',
    mode: 'select', ordered: true,
    datasets: empSeeds6(),
    oracleSql: 'SELECT city, COUNT(*) AS cnt FROM employees GROUP BY city HAVING COUNT(*) > 1 ORDER BY cnt DESC, city ASC;'
  },
  {
    id: 'sql3_9', level: 3, set: 5,
    title: 'Customer Order Totals Over Threshold (WHERE + GROUP BY + HAVING)',
    topic: 'Aggregation Functions, GROUP BY Clause, HAVING Clause',
    scenario: 'Find customers whose total PAID order amount is at least 10000.',
    task: 'Select cust_id, SUM(amount) AS total_spent from orders where status = \'PAID\' GROUP BY cust_id HAVING SUM(amount) >= 10000 ORDER BY cust_id.',
    schemaDesc: 'orders(id, cust_id, product, amount, status)',
    sampleDesc: 'Combines WHERE status = PAID with GROUP BY cust_id and HAVING SUM >= 10000.',
    expectedDesc: 'cust_id, total_spent ordered by cust_id.',
    tpl: 'SELECT cust_id, SUM(amount) AS total_spent\nFROM orders\nWHERE status = \'PAID\'\nGROUP BY cust_id\nHAVING SUM(amount) >= 10000\nORDER BY cust_id;',
    mode: 'select', ordered: true,
    datasets: ordSeeds6(),
    oracleSql: "SELECT cust_id, SUM(amount) AS total_spent FROM orders WHERE status = 'PAID' GROUP BY cust_id HAVING SUM(amount) >= 10000 ORDER BY cust_id;"
  },
  {
    id: 'sql3_10', level: 3, set: 5,
    title: 'Max Paid Order Amount Per Status Category',
    topic: 'Aggregation Functions, GROUP BY, HAVING',
    scenario: 'Report order count and peak amount for every order status having total amount > 1000.',
    task: 'Select status, COUNT(*) AS order_cnt, MAX(amount) AS max_amt from orders GROUP BY status HAVING SUM(amount) > 1000 ORDER BY status.',
    schemaDesc: 'orders(id, cust_id, product, amount, status)',
    sampleDesc: 'Groups by status and filters with HAVING SUM(amount) > 1000.',
    expectedDesc: 'status, order_cnt, max_amt ordered by status.',
    tpl: 'SELECT status, COUNT(*) AS order_cnt, MAX(amount) AS max_amt\nFROM orders\nGROUP BY status\nHAVING SUM(amount) > 1000\nORDER BY status;',
    mode: 'select', ordered: true,
    datasets: ordSeeds6(),
    oracleSql: 'SELECT status, COUNT(*) AS order_cnt, MAX(amount) AS max_amt FROM orders GROUP BY status HAVING SUM(amount) > 1000 ORDER BY status;'
  }
];

// ==========================================
// LEVEL 4: JOIN Operations (INNER, LEFT, RIGHT, FULL OUTER, SELF, Multi-Table, CROSS)
// ==========================================
function empMgrSeeds6() {
  return [
    `CREATE TABLE emp_mgr (id INTEGER PRIMARY KEY, name TEXT, mgr_id INTEGER, dept TEXT);
     INSERT INTO emp_mgr VALUES (1,'Anand',NULL,'Exec'),(2,'Beena',1,'Eng'),(3,'Chander',1,'Sales'),(4,'Divya',2,'Eng'),(5,'Eswar',2,'Eng');`,
    `CREATE TABLE emp_mgr (id INTEGER PRIMARY KEY, name TEXT, mgr_id INTEGER, dept TEXT);
     INSERT INTO emp_mgr VALUES (1,'Meera',NULL,'Exec'),(2,'Nitin',1,'Eng'),(3,'Oviya',2,'HR');`,
    `CREATE TABLE emp_mgr (id INTEGER PRIMARY KEY, name TEXT, mgr_id INTEGER, dept TEXT);
     INSERT INTO emp_mgr VALUES (10,'Raj',NULL,'Exec'),(20,'Sam',10,'Ops');`,
    `CREATE TABLE emp_mgr (id INTEGER PRIMARY KEY, name TEXT, mgr_id INTEGER, dept TEXT);
     INSERT INTO emp_mgr VALUES (1,'Solo',NULL,'Exec');`,
    `CREATE TABLE emp_mgr (id INTEGER PRIMARY KEY, name TEXT, mgr_id INTEGER, dept TEXT);
     INSERT INTO emp_mgr VALUES (1,'Alice',NULL,'Exec'),(2,'Bob',1,'Eng'),(3,'Carol',2,'Eng'),(4,'Dan',3,'Eng');`,
    `CREATE TABLE emp_mgr (id INTEGER PRIMARY KEY, name TEXT, mgr_id INTEGER, dept TEXT);
     INSERT INTO emp_mgr VALUES (1,'Zia',NULL,'Exec'),(2,'Yash',1,'Sales'),(3,'Xena',1,'Sales');`
  ];
}

function projSeeds6() {
  return [
    `CREATE TABLE engineers (id INTEGER PRIMARY KEY, name TEXT);
     CREATE TABLE projects (id INTEGER PRIMARY KEY, lead_id INTEGER, pname TEXT);
     INSERT INTO engineers VALUES (1,'Asha'),(2,'Bala'),(3,'Cibi');
     INSERT INTO projects VALUES (10,1,'API'),(11,2,'Portal'),(12,99,'Legacy');`,
    `CREATE TABLE engineers (id INTEGER PRIMARY KEY, name TEXT);
     CREATE TABLE projects (id INTEGER PRIMARY KEY, lead_id INTEGER, pname TEXT);
     INSERT INTO engineers VALUES (1,'Dev'),(2,'Esha');
     INSERT INTO projects VALUES (20,2,'Mobile'),(21,50,'Cloud');`,
    `CREATE TABLE engineers (id INTEGER PRIMARY KEY, name TEXT);
     CREATE TABLE projects (id INTEGER PRIMARY KEY, lead_id INTEGER, pname TEXT);
     INSERT INTO engineers VALUES (1,'Farooq');
     INSERT INTO projects VALUES (30,1,'Auth');`,
    `CREATE TABLE engineers (id INTEGER PRIMARY KEY, name TEXT);
     CREATE TABLE projects (id INTEGER PRIMARY KEY, lead_id INTEGER, pname TEXT);
     INSERT INTO engineers VALUES (1,'Gauri'),(2,'Harish');
     INSERT INTO projects VALUES (40,88,'ML');`,
    `CREATE TABLE engineers (id INTEGER PRIMARY KEY, name TEXT);
     CREATE TABLE projects (id INTEGER PRIMARY KEY, lead_id INTEGER, pname TEXT);
     INSERT INTO engineers VALUES (1,'Ila'),(2,'Jagan'),(3,'Kala');
     INSERT INTO projects VALUES (50,1,'SQL'),(51,3,'Edge');`,
    `CREATE TABLE engineers (id INTEGER PRIMARY KEY, name TEXT);
     CREATE TABLE projects (id INTEGER PRIMARY KEY, lead_id INTEGER, pname TEXT);
     INSERT INTO engineers VALUES (1,'Lina');
     INSERT INTO projects VALUES (60,1,'Core'),(61,77,'Misc');`
  ];
}

function triSeeds6() {
  return [
    `CREATE TABLE students (id INTEGER PRIMARY KEY, sname TEXT);
     CREATE TABLE courses (id INTEGER PRIMARY KEY, title TEXT);
     CREATE TABLE enrollments (stu_id INTEGER, crs_id INTEGER, score INTEGER);
     INSERT INTO students VALUES (1,'Arjun'),(2,'Bhavna'),(3,'Chetan');
     INSERT INTO courses VALUES (10,'SQL'),(11,'Linux');
     INSERT INTO enrollments VALUES (1,10,92),(1,11,88),(2,10,79);`,
    `CREATE TABLE students (id INTEGER PRIMARY KEY, sname TEXT);
     CREATE TABLE courses (id INTEGER PRIMARY KEY, title TEXT);
     CREATE TABLE enrollments (stu_id INTEGER, crs_id INTEGER, score INTEGER);
     INSERT INTO students VALUES (1,'Deep'),(2,'Elango');
     INSERT INTO courses VALUES (20,'C'),(21,'Python');
     INSERT INTO enrollments VALUES (2,20,95),(1,21,84);`,
    `CREATE TABLE students (id INTEGER PRIMARY KEY, sname TEXT);
     CREATE TABLE courses (id INTEGER PRIMARY KEY, title TEXT);
     CREATE TABLE enrollments (stu_id INTEGER, crs_id INTEGER, score INTEGER);
     INSERT INTO students VALUES (1,'Fiona');
     INSERT INTO courses VALUES (30,'Java');
     INSERT INTO enrollments VALUES (1,30,90);`,
    `CREATE TABLE students (id INTEGER PRIMARY KEY, sname TEXT);
     CREATE TABLE courses (id INTEGER PRIMARY KEY, title TEXT);
     CREATE TABLE enrollments (stu_id INTEGER, crs_id INTEGER, score INTEGER);
     INSERT INTO students VALUES (1,'Gopal'),(2,'Hema');
     INSERT INTO courses VALUES (40,'C++'),(41,'IPR');
     INSERT INTO enrollments VALUES (1,40,70),(2,41,85);`,
    `CREATE TABLE students (id INTEGER PRIMARY KEY, sname TEXT);
     CREATE TABLE courses (id INTEGER PRIMARY KEY, title TEXT);
     CREATE TABLE enrollments (stu_id INTEGER, crs_id INTEGER, score INTEGER);
     INSERT INTO students VALUES (1,'Irfan'),(2,'Janani');
     INSERT INTO courses VALUES (50,'SQL');
     INSERT INTO enrollments VALUES (1,50,99),(2,50,81);`,
    `CREATE TABLE students (id INTEGER PRIMARY KEY, sname TEXT);
     CREATE TABLE courses (id INTEGER PRIMARY KEY, title TEXT);
     CREATE TABLE enrollments (stu_id INTEGER, crs_id INTEGER, score INTEGER);
     INSERT INTO students VALUES (1,'Kavya');
     INSERT INTO courses VALUES (60,'Linux'),(61,'SQL');
     INSERT INTO enrollments VALUES (1,60,91),(1,61,94);`
  ];
}

const SQL_L4 = [
  {
    id: 'sql4_1', level: 4, set: 1,
    title: 'Customer Orders Receipt (INNER JOIN)',
    topic: 'JOIN Operations (INNER JOIN)',
    scenario: 'Generate a report of all customers paired with their placed orders.',
    task: 'INNER JOIN customers c and orders o on c.id = o.cust_id. Select o.id AS order_id, c.name AS customer_name, o.product, o.amount ordered by o.id.',
    schemaDesc: 'customers(id, name, tier), orders(id, cust_id, product, amount, status)',
    sampleDesc: 'Matches orders with corresponding customer names.',
    expectedDesc: 'order_id, customer_name, product, amount ordered by order_id.',
    tpl: 'SELECT o.id AS order_id, c.name AS customer_name, o.product, o.amount\nFROM orders o\nINNER JOIN customers c ON c.id = o.cust_id\nORDER BY o.id;',
    mode: 'select', ordered: true,
    datasets: ordSeeds6(),
    oracleSql: 'SELECT o.id AS order_id, c.name AS customer_name, o.product, o.amount FROM orders o INNER JOIN customers c ON c.id = o.cust_id ORDER BY o.id;'
  },
  {
    id: 'sql4_2', level: 4, set: 1,
    title: 'Gold Tier Paid Orders (Filtered INNER JOIN)',
    topic: 'JOIN Operations (INNER JOIN + WHERE)',
    scenario: 'List paid orders belonging strictly to Gold tier customers.',
    task: 'Join customers c and orders o, filter WHERE c.tier = \'Gold\' AND o.status = \'PAID\', select c.name, o.product, o.amount ordered by o.id.',
    schemaDesc: 'customers(id, name, tier), orders(id, cust_id, product, amount, status)',
    sampleDesc: 'Gold customer paid purchases.',
    expectedDesc: 'name, product, amount ordered by o.id.',
    tpl: 'SELECT c.name, o.product, o.amount\nFROM customers c\nINNER JOIN orders o ON c.id = o.cust_id\nWHERE c.tier = \'Gold\' AND o.status = \'PAID\'\nORDER BY o.id;',
    mode: 'select', ordered: true,
    datasets: ordSeeds6(),
    oracleSql: "SELECT c.name, o.product, o.amount FROM customers c INNER JOIN orders o ON c.id = o.cust_id WHERE c.tier = 'Gold' AND o.status = 'PAID' ORDER BY o.id;"
  },
  {
    id: 'sql4_3', level: 4, set: 2,
    title: 'All Customers Including Zero-Order Customers (LEFT JOIN)',
    topic: 'JOIN Operations (LEFT JOIN)',
    scenario: 'Show every customer alongside the total count of orders they placed (including 0 for inactive customers).',
    task: 'LEFT JOIN customers c with orders o, select c.id, c.name, COUNT(o.id) AS order_cnt GROUP BY c.id, c.name ORDER BY c.id.',
    schemaDesc: 'customers(id, name, tier), orders(id, cust_id, product, amount, status)',
    sampleDesc: 'Uses LEFT JOIN so customers with 0 orders appear with order_cnt = 0.',
    expectedDesc: 'id, name, order_cnt ordered by c.id.',
    tpl: 'SELECT c.id, c.name, COUNT(o.id) AS order_cnt\nFROM customers c\nLEFT JOIN orders o ON c.id = o.cust_id\nGROUP BY c.id, c.name\nORDER BY c.id;',
    mode: 'select', ordered: true,
    datasets: ordSeeds6(),
    oracleSql: 'SELECT c.id, c.name, COUNT(o.id) AS order_cnt FROM customers c LEFT JOIN orders o ON c.id = o.cust_id GROUP BY c.id, c.name ORDER BY c.id;'
  },
  {
    id: 'sql4_4', level: 4, set: 2,
    title: 'Find Inactive Customers With No Orders (LEFT JOIN + IS NULL)',
    topic: 'JOIN Operations (LEFT Anti-Join)',
    scenario: 'Identify customers who have never placed an order.',
    task: 'LEFT JOIN customers c to orders o and filter WHERE o.id IS NULL. Select c.id, c.name, c.tier ordered by c.id.',
    schemaDesc: 'customers(id, name, tier), orders(id, cust_id, product, amount, status)',
    sampleDesc: 'Finds unmatched rows on left side.',
    expectedDesc: 'c.id, c.name, c.tier ordered by c.id.',
    tpl: 'SELECT c.id, c.name, c.tier\nFROM customers c\nLEFT JOIN orders o ON c.id = o.cust_id\nWHERE o.id IS NULL\nORDER BY c.id;',
    mode: 'select', ordered: true,
    datasets: ordSeeds6(),
    oracleSql: 'SELECT c.id, c.name, c.tier FROM customers c LEFT JOIN orders o ON c.id = o.cust_id WHERE o.id IS NULL ORDER BY c.id;'
  },
  {
    id: 'sql4_5', level: 4, set: 3,
    title: 'All Projects Including Unassigned Leads (RIGHT JOIN)',
    topic: 'JOIN Operations (RIGHT JOIN)',
    scenario: 'List every project and its lead engineer name if an engineer matches (showing NULL when lead_id has no matching engineer).',
    task: 'Use RIGHT JOIN from engineers e RIGHT JOIN projects p ON e.id = p.lead_id. Select p.id AS proj_id, p.pname, e.name AS lead_name ORDER BY p.id.',
    schemaDesc: 'engineers(id, name), projects(id, lead_id, pname)',
    sampleDesc: 'Unassigned project leads show NULL for lead_name.',
    expectedDesc: 'proj_id, pname, lead_name ordered by p.id.',
    tpl: 'SELECT p.id AS proj_id, p.pname, e.name AS lead_name\nFROM engineers e\nRIGHT JOIN projects p ON e.id = p.lead_id\nORDER BY p.id;',
    mode: 'select', ordered: true,
    datasets: projSeeds6(),
    oracleSql: 'SELECT p.id AS proj_id, p.pname, e.name AS lead_name FROM engineers e RIGHT JOIN projects p ON e.id = p.lead_id ORDER BY p.id;'
  },
  {
    id: 'sql4_6', level: 4, set: 3,
    title: 'Complete Engineer & Project Audit (FULL OUTER JOIN)',
    topic: 'JOIN Operations (FULL OUTER JOIN)',
    scenario: 'Display all engineers (even without projects) AND all projects (even without a valid engineer lead).',
    task: 'FULL OUTER JOIN engineers e and projects p on e.id = p.lead_id. Select COALESCE(e.name, \'UNASSIGNED\') AS engineer, COALESCE(p.pname, \'NO_PROJECT\') AS project ORDER BY COALESCE(e.id, 999), COALESCE(p.id, 999).',
    schemaDesc: 'engineers(id, name), projects(id, lead_id, pname)',
    sampleDesc: 'Tests SQLite 3.50.4 native FULL OUTER JOIN.',
    expectedDesc: 'engineer, project pairs covering both unmatched sides.',
    tpl: 'SELECT COALESCE(e.name, \'UNASSIGNED\') AS engineer, COALESCE(p.pname, \'NO_PROJECT\') AS project\nFROM engineers e\nFULL OUTER JOIN projects p ON e.id = p.lead_id\nORDER BY COALESCE(e.id, 999), COALESCE(p.id, 999);',
    mode: 'select', ordered: true,
    datasets: projSeeds6(),
    oracleSql: "SELECT COALESCE(e.name, 'UNASSIGNED') AS engineer, COALESCE(p.pname, 'NO_PROJECT') AS project FROM engineers e FULL OUTER JOIN projects p ON e.id = p.lead_id ORDER BY COALESCE(e.id, 999), COALESCE(p.id, 999);"
  },
  {
    id: 'sql4_7', level: 4, set: 4,
    title: 'Employee & Manager Hierarchy (SELF JOIN)',
    topic: 'JOIN Operations (SELF JOIN)',
    scenario: 'Show each employee alongside their reporting manager\'s name.',
    task: 'SELF LEFT JOIN emp_mgr e to emp_mgr m on e.mgr_id = m.id. Select e.id, e.name AS employee, COALESCE(m.name, \'TOP\') AS manager ORDER BY e.id.',
    schemaDesc: 'emp_mgr(id, name, mgr_id, dept)',
    sampleDesc: 'Top executive with NULL mgr_id displays TOP.',
    expectedDesc: 'id, employee, manager ordered by e.id.',
    tpl: 'SELECT e.id, e.name AS employee, COALESCE(m.name, \'TOP\') AS manager\nFROM emp_mgr e\nLEFT JOIN emp_mgr m ON e.mgr_id = m.id\nORDER BY e.id;',
    mode: 'select', ordered: true,
    datasets: empMgrSeeds6(),
    oracleSql: "SELECT e.id, e.name AS employee, COALESCE(m.name, 'TOP') AS manager FROM emp_mgr e LEFT JOIN emp_mgr m ON e.mgr_id = m.id ORDER BY e.id;"
  },
  {
    id: 'sql4_8', level: 4, set: 4,
    title: 'Student Course Transcripts (3-Table JOIN)',
    topic: 'JOIN Operations (Multi-Table JOIN)',
    scenario: 'Combine students, enrollments, and courses into a transcript view.',
    task: 'Join students s, enrollments e, and courses c. Select s.sname, c.title AS course_title, e.score ordered by s.id, c.id.',
    schemaDesc: 'students(id, sname), courses(id, title), enrollments(stu_id, crs_id, score)',
    sampleDesc: 'Joins 3 tables on student and course FKs.',
    expectedDesc: 'sname, course_title, score ordered by s.id, c.id.',
    tpl: 'SELECT s.sname, c.title AS course_title, e.score\nFROM enrollments e\nINNER JOIN students s ON s.id = e.stu_id\nINNER JOIN courses c ON c.id = e.crs_id\nORDER BY s.id, c.id;',
    mode: 'select', ordered: true,
    datasets: triSeeds6(),
    oracleSql: 'SELECT s.sname, c.title AS course_title, e.score FROM enrollments e INNER JOIN students s ON s.id = e.stu_id INNER JOIN courses c ON c.id = e.crs_id ORDER BY s.id, c.id;'
  },
  {
    id: 'sql4_9', level: 4, set: 5,
    title: 'All Student–Course Combinations (CROSS JOIN)',
    topic: 'JOIN Operations (CROSS JOIN)',
    scenario: 'Generate every possible (student, course) registration matrix pair.',
    task: 'CROSS JOIN students s and courses c. Select s.sname, c.title ordered by s.id, c.id.',
    schemaDesc: 'students(id, sname), courses(id, title)',
    sampleDesc: 'Cartesian product of students × courses.',
    expectedDesc: 'All (sname, title) combinations ordered by s.id, c.id.',
    tpl: 'SELECT s.sname, c.title\nFROM students s\nCROSS JOIN courses c\nORDER BY s.id, c.id;',
    mode: 'select', ordered: true,
    datasets: triSeeds6(),
    oracleSql: 'SELECT s.sname, c.title FROM students s CROSS JOIN courses c ORDER BY s.id, c.id;'
  },
  {
    id: 'sql4_10', level: 4, set: 5,
    title: 'Customer Revenue Leaderboard (LEFT JOIN + Aggregate)',
    topic: 'JOIN Operations + GROUP BY',
    scenario: 'Rank all customers by total spent on PAID orders (0 if none).',
    task: 'LEFT JOIN customers c to orders o ON c.id = o.cust_id AND o.status = \'PAID\'. Select c.name, COALESCE(SUM(o.amount), 0) AS total_paid GROUP BY c.id, c.name ORDER BY total_paid DESC, c.id ASC.',
    schemaDesc: 'customers(id, name, tier), orders(id, cust_id, product, amount, status)',
    sampleDesc: 'Join condition filters PAID before aggregation.',
    expectedDesc: 'name, total_paid ordered by total_paid DESC, c.id ASC.',
    tpl: 'SELECT c.name, COALESCE(SUM(o.amount), 0) AS total_paid\nFROM customers c\nLEFT JOIN orders o ON c.id = o.cust_id AND o.status = \'PAID\'\nGROUP BY c.id, c.name\nORDER BY total_paid DESC, c.id ASC;',
    mode: 'select', ordered: true,
    datasets: ordSeeds6(),
    oracleSql: "SELECT c.name, COALESCE(SUM(o.amount), 0) AS total_paid FROM customers c LEFT JOIN orders o ON c.id = o.cust_id AND o.status = 'PAID' GROUP BY c.id, c.name ORDER BY total_paid DESC, c.id ASC;"
  }
];

// ==========================================
// LEVEL 5: String Functions, Subqueries, Views and Indexes
// ==========================================
function userStrSeeds6() {
  return [
    `CREATE TABLE users (id INTEGER PRIMARY KEY, full_name TEXT, email TEXT, dept TEXT);
     INSERT INTO users VALUES (1,'  arun kumar ','ARUN@GV.EDU','cse'),(2,'Bala Murugan','bala@gv.edu','ece'),(3,' chitra devi  ','Chitra@gv.edu','cse');`,
    `CREATE TABLE users (id INTEGER PRIMARY KEY, full_name TEXT, email TEXT, dept TEXT);
     INSERT INTO users VALUES (1,' diya rao ','DIYA@GV.EDU','it'),(2,'eshan ali','eshan@gv.edu','cse');`,
    `CREATE TABLE users (id INTEGER PRIMARY KEY, full_name TEXT, email TEXT, dept TEXT);
     INSERT INTO users VALUES (1,'  farah khan ','FARAH@GV.EDU','ece');`,
    `CREATE TABLE users (id INTEGER PRIMARY KEY, full_name TEXT, email TEXT, dept TEXT);
     INSERT INTO users VALUES (1,'giri  ','giri@gv.edu','it'),(2,'  hari','HARI@GV.EDU','it');`,
    `CREATE TABLE users (id INTEGER PRIMARY KEY, full_name TEXT, email TEXT, dept TEXT);
     INSERT INTO users VALUES (1,'  indu sharma','Indu@GV.edu','cse'),(2,'jaya','JAYA@GV.EDU','mech');`,
    `CREATE TABLE users (id INTEGER PRIMARY KEY, full_name TEXT, email TEXT, dept TEXT);
     INSERT INTO users VALUES (1,' kiran raj ','Kiran@gv.edu','cse'),(2,'latha','latha@gv.edu','ece');`
  ];
}

const SQL_L5 = [
  {
    id: 'sql5_1', level: 5, set: 1,
    title: 'Clean Names & Lowercase Emails With String Functions',
    topic: 'String Functions (TRIM, UPPER, LOWER, LENGTH)',
    scenario: 'Standardize messy user profile strings during directory cleanup.',
    task: 'Select id, TRIM(full_name) AS clean_name, LOWER(email) AS clean_email, UPPER(dept) AS dept_code, LENGTH(TRIM(full_name)) AS name_len from users ORDER BY id.',
    schemaDesc: 'users(id, full_name, email, dept)',
    sampleDesc: 'Applies TRIM, LOWER, UPPER, and LENGTH string functions.',
    expectedDesc: 'id, clean_name, clean_email, dept_code, name_len ordered by id.',
    tpl: 'SELECT id, TRIM(full_name) AS clean_name, LOWER(email) AS clean_email, UPPER(dept) AS dept_code, LENGTH(TRIM(full_name)) AS name_len\nFROM users\nORDER BY id;',
    mode: 'select', ordered: true,
    datasets: userStrSeeds6(),
    oracleSql: 'SELECT id, TRIM(full_name) AS clean_name, LOWER(email) AS clean_email, UPPER(dept) AS dept_code, LENGTH(TRIM(full_name)) AS name_len FROM users ORDER BY id;'
  },
  {
    id: 'sql5_2', level: 5, set: 1,
    title: 'Extract Email Handle & Tag With SUBSTR, INSTR & Concatenation',
    topic: 'String Functions (SUBSTR, INSTR, REPLACE, ||)',
    scenario: 'Generate display usernames and masked domains from raw emails.',
    task: 'Select id, SUBSTR(LOWER(email), 1, INSTR(email, \'@\') - 1) AS username, UPPER(dept) || \':\' || TRIM(full_name) AS badge FROM users ORDER BY id.',
    schemaDesc: 'users(id, full_name, email, dept)',
    sampleDesc: 'Extracts string before @ and builds DEPT:Name tag.',
    expectedDesc: 'id, username, badge ordered by id.',
    tpl: 'SELECT id,\n  SUBSTR(LOWER(email), 1, INSTR(email, \'@\') - 1) AS username,\n  UPPER(dept) || \':\' || TRIM(full_name) AS badge\nFROM users\nORDER BY id;',
    mode: 'select', ordered: true,
    datasets: userStrSeeds6(),
    oracleSql: "SELECT id, SUBSTR(LOWER(email), 1, INSTR(email, '@') - 1) AS username, UPPER(dept) || ':' || TRIM(full_name) AS badge FROM users ORDER BY id;"
  },
  {
    id: 'sql5_3', level: 5, set: 2,
    title: 'Employees Earning Above Company Average (Scalar Subquery)',
    topic: 'Subqueries (Scalar Subquery)',
    scenario: 'Find every employee whose salary is strictly higher than the overall average salary.',
    task: 'Select id, name, salary from employees where salary > (SELECT AVG(salary) FROM employees) ORDER BY id.',
    schemaDesc: 'employees(id, name, dept, salary, bonus, city)',
    sampleDesc: 'Uses scalar subquery in WHERE clause.',
    expectedDesc: 'id, name, salary above overall average ordered by id.',
    tpl: 'SELECT id, name, salary\nFROM employees\nWHERE salary > (SELECT AVG(salary) FROM employees)\nORDER BY id;',
    mode: 'select', ordered: true,
    datasets: empSeeds6(),
    oracleSql: 'SELECT id, name, salary FROM employees WHERE salary > (SELECT AVG(salary) FROM employees) ORDER BY id;'
  },
  {
    id: 'sql5_4', level: 5, set: 2,
    title: 'Customers With Any Paid Order > 5000 (IN Subquery)',
    topic: 'Subqueries (IN Subquery)',
    scenario: 'Fetch customer records whose ID appears in high-value PAID orders.',
    task: 'Select id, name, tier from customers where id IN (SELECT cust_id FROM orders WHERE status = \'PAID\' AND amount > 5000) ORDER BY id.',
    schemaDesc: 'customers(id, name, tier), orders(id, cust_id, product, amount, status)',
    sampleDesc: 'Subquery produces qualifying customer IDs.',
    expectedDesc: 'id, name, tier ordered by id.',
    tpl: 'SELECT id, name, tier\nFROM customers\nWHERE id IN (SELECT cust_id FROM orders WHERE status = \'PAID\' AND amount > 5000)\nORDER BY id;',
    mode: 'select', ordered: true,
    datasets: ordSeeds6(),
    oracleSql: "SELECT id, name, tier FROM customers WHERE id IN (SELECT cust_id FROM orders WHERE status = 'PAID' AND amount > 5000) ORDER BY id;"
  },
  {
    id: 'sql5_5', level: 5, set: 3,
    title: 'Top Earner(s) Above Department Average (Correlated Subquery)',
    topic: 'Subqueries (Correlated Subquery)',
    scenario: 'Identify employees earning strictly more than the average salary of their own department.',
    task: 'Select e.id, e.name, e.dept, e.salary from employees e where e.salary > (SELECT AVG(x.salary) FROM employees x WHERE x.dept = e.dept) ORDER BY e.id.',
    schemaDesc: 'employees(id, name, dept, salary, bonus, city)',
    sampleDesc: 'Correlated subquery compares against same department average.',
    expectedDesc: 'id, name, dept, salary ordered by e.id.',
    tpl: 'SELECT e.id, e.name, e.dept, e.salary\nFROM employees e\nWHERE e.salary > (SELECT AVG(x.salary) FROM employees x WHERE x.dept = e.dept)\nORDER BY e.id;',
    mode: 'select', ordered: true,
    datasets: empSeeds6(),
    oracleSql: 'SELECT e.id, e.name, e.dept, e.salary FROM employees e WHERE e.salary > (SELECT AVG(x.salary) FROM employees x WHERE x.dept = e.dept) ORDER BY e.id;'
  },
  {
    id: 'sql5_6', level: 5, set: 3,
    title: 'Customers Without Cancelled Orders (NOT EXISTS)',
    topic: 'Subqueries (EXISTS / NOT EXISTS)',
    scenario: 'Find customers who have zero CANCELLED orders.',
    task: 'Select c.id, c.name from customers c where NOT EXISTS (SELECT 1 FROM orders o WHERE o.cust_id = c.id AND o.status = \'CANCELLED\') ORDER BY c.id.',
    schemaDesc: 'customers(id, name, tier), orders(id, cust_id, product, amount, status)',
    sampleDesc: 'Uses NOT EXISTS correlated check.',
    expectedDesc: 'id, name ordered by c.id.',
    tpl: 'SELECT c.id, c.name\nFROM customers c\nWHERE NOT EXISTS (\n  SELECT 1 FROM orders o WHERE o.cust_id = c.id AND o.status = \'CANCELLED\'\n)\nORDER BY c.id;',
    mode: 'select', ordered: true,
    datasets: ordSeeds6(),
    oracleSql: "SELECT c.id, c.name FROM customers c WHERE NOT EXISTS (SELECT 1 FROM orders o WHERE o.cust_id = c.id AND o.status = 'CANCELLED') ORDER BY c.id;"
  },
  {
    id: 'sql5_7', level: 5, set: 4,
    title: 'Create View For Engineering Compensation (CREATE VIEW)',
    topic: 'Views',
    scenario: 'Expose a reusable view containing only Engineering employees and their total pay.',
    task: 'CREATE VIEW eng_comp AS SELECT id, name, (salary + COALESCE(bonus, 0)) AS total_pay FROM employees WHERE dept = \'Engineering\';',
    schemaDesc: 'employees(id, name, dept, salary, bonus, city)',
    sampleDesc: 'Creates SQL view eng_comp.',
    expectedDesc: 'Querying SELECT * FROM eng_comp ORDER BY id returns Engineering staff id, name, total_pay.',
    tpl: 'CREATE VIEW eng_comp AS\nSELECT id, name, (salary + COALESCE(bonus, 0)) AS total_pay\nFROM employees\nWHERE dept = \'Engineering\';',
    mode: 'script', ordered: true,
    datasets: empSeeds6(),
    oracleSql: "CREATE VIEW eng_comp AS SELECT id, name, (salary + COALESCE(bonus, 0)) AS total_pay FROM employees WHERE dept = 'Engineering';",
    verifySql: 'SELECT id, name, total_pay FROM eng_comp ORDER BY id;'
  },
  {
    id: 'sql5_8', level: 5, set: 4,
    title: 'Create Customer Spend Summary View (VIEW + JOIN)',
    topic: 'Views',
    scenario: 'Create a reusable view summarizing paid revenue per customer.',
    task: 'CREATE VIEW cust_paid_summary AS SELECT c.id, c.name, COALESCE(SUM(o.amount), 0) AS total_paid FROM customers c LEFT JOIN orders o ON c.id = o.cust_id AND o.status = \'PAID\' GROUP BY c.id, c.name;',
    schemaDesc: 'customers, orders tables',
    sampleDesc: 'Aggregating view queried by reporting dashboard.',
    expectedDesc: 'SELECT id, name, total_paid FROM cust_paid_summary ORDER BY id.',
    tpl: 'CREATE VIEW cust_paid_summary AS\nSELECT c.id, c.name, COALESCE(SUM(o.amount), 0) AS total_paid\nFROM customers c\nLEFT JOIN orders o ON c.id = o.cust_id AND o.status = \'PAID\'\nGROUP BY c.id, c.name;',
    mode: 'script', ordered: true,
    datasets: ordSeeds6(),
    oracleSql: "CREATE VIEW cust_paid_summary AS SELECT c.id, c.name, COALESCE(SUM(o.amount), 0) AS total_paid FROM customers c LEFT JOIN orders o ON c.id = o.cust_id AND o.status = 'PAID' GROUP BY c.id, c.name;",
    verifySql: 'SELECT id, name, total_paid FROM cust_paid_summary ORDER BY id;'
  },
  {
    id: 'sql5_9', level: 5, set: 5,
    title: 'Create Composite Index On Employees (CREATE INDEX)',
    topic: 'Indexes',
    scenario: 'Speed up city + salary lookups on the employees table.',
    task: 'Create an index named idx_emp_city_sal on employees(city, salary).',
    schemaDesc: 'employees(id, name, dept, salary, bonus, city)',
    sampleDesc: 'Creates composite index verified via PRAGMA index_list and EXPLAIN QUERY PLAN.',
    expectedDesc: 'Index idx_emp_city_sal exists and speeds up city lookup.',
    tpl: 'CREATE INDEX idx_emp_city_sal ON employees(city, salary);',
    mode: 'script', ordered: true,
    datasets: empSeeds6(),
    oracleSql: 'CREATE INDEX idx_emp_city_sal ON employees(city, salary);',
    verifySql: "SELECT name FROM sqlite_master WHERE type='index' AND name='idx_emp_city_sal';",
    explainCheckSql: "SELECT * FROM employees WHERE city = 'Chennai' AND salary > 50000;"
  },
  {
    id: 'sql5_10', level: 5, set: 5,
    title: 'Create Unique Index For Email Deduplication (CREATE UNIQUE INDEX)',
    topic: 'Indexes',
    scenario: 'Prevent duplicate normalized emails from ever being inserted into clean_contacts.',
    task: 'Create a UNIQUE INDEX named idx_contact_email on clean_contacts(email).',
    schemaDesc: 'clean_contacts(id INTEGER PRIMARY KEY, name TEXT, email TEXT)',
    sampleDesc: 'Verifies unique index rejects duplicate email insertion.',
    expectedDesc: 'idx_contact_email exists and blocks duplicate email inserts.',
    tpl: 'CREATE UNIQUE INDEX idx_contact_email ON clean_contacts(email);',
    mode: 'script', ordered: true,
    datasets: [
      "CREATE TABLE clean_contacts (id INTEGER PRIMARY KEY, name TEXT, email TEXT); INSERT INTO clean_contacts VALUES (1,'Anu','anu@gv.com');",
      "CREATE TABLE clean_contacts (id INTEGER PRIMARY KEY, name TEXT, email TEXT); INSERT INTO clean_contacts VALUES (1,'Bala','anu@gv.com');",
      "CREATE TABLE clean_contacts (id INTEGER PRIMARY KEY, name TEXT, email TEXT); INSERT INTO clean_contacts VALUES (1,'Cibi','anu@gv.com');",
      "CREATE TABLE clean_contacts (id INTEGER PRIMARY KEY, name TEXT, email TEXT); INSERT INTO clean_contacts VALUES (1,'Diya','anu@gv.com');",
      "CREATE TABLE clean_contacts (id INTEGER PRIMARY KEY, name TEXT, email TEXT); INSERT INTO clean_contacts VALUES (1,'Esha','anu@gv.com');",
      "CREATE TABLE clean_contacts (id INTEGER PRIMARY KEY, name TEXT, email TEXT); INSERT INTO clean_contacts VALUES (1,'Fai','anu@gv.com');"
    ],
    oracleSql: 'CREATE UNIQUE INDEX idx_contact_email ON clean_contacts(email);',
    verifySql: "SELECT name FROM sqlite_master WHERE type='index' AND name='idx_contact_email';",
    checkErrorSql: "INSERT INTO clean_contacts VALUES (99, 'Dup', 'anu@gv.com');"
  }
];

// ==========================================
// LEVEL 6: Functions, Stored Procedures & Triggers, Exception Handling
// (SQLite 3.50.4 native UDFs, CREATE TRIGGER routine automation, RAISE(ABORT, ...) Exception Handling)
// ==========================================
function invSeeds6() {
  return [
    `CREATE TABLE items (id INTEGER PRIMARY KEY, title TEXT, qty INTEGER, price REAL);
     CREATE TABLE audit_log (id INTEGER PRIMARY KEY AUTOINCREMENT, item_id INTEGER, action TEXT, qty_snapshot INTEGER);
     INSERT INTO items VALUES (1,'Keyboard',10,1200),(2,'Mouse',20,500);`,
    `CREATE TABLE items (id INTEGER PRIMARY KEY, title TEXT, qty INTEGER, price REAL);
     CREATE TABLE audit_log (id INTEGER PRIMARY KEY AUTOINCREMENT, item_id INTEGER, action TEXT, qty_snapshot INTEGER);
     INSERT INTO items VALUES (1,'SSD',5,4500),(2,'Cable',50,150);`,
    `CREATE TABLE items (id INTEGER PRIMARY KEY, title TEXT, qty INTEGER, price REAL);
     CREATE TABLE audit_log (id INTEGER PRIMARY KEY AUTOINCREMENT, item_id INTEGER, action TEXT, qty_snapshot INTEGER);
     INSERT INTO items VALUES (1,'Monitor',3,15000);`,
    `CREATE TABLE items (id INTEGER PRIMARY KEY, title TEXT, qty INTEGER, price REAL);
     CREATE TABLE audit_log (id INTEGER PRIMARY KEY AUTOINCREMENT, item_id INTEGER, action TEXT, qty_snapshot INTEGER);
     INSERT INTO items VALUES (1,'Webcam',8,2500),(2,'Mic',12,1800);`,
    `CREATE TABLE items (id INTEGER PRIMARY KEY, title TEXT, qty INTEGER, price REAL);
     CREATE TABLE audit_log (id INTEGER PRIMARY KEY AUTOINCREMENT, item_id INTEGER, action TEXT, qty_snapshot INTEGER);
     INSERT INTO items VALUES (1,'Router',6,3200),(2,'Switch',4,7000);`,
    `CREATE TABLE items (id INTEGER PRIMARY KEY, title TEXT, qty INTEGER, price REAL);
     CREATE TABLE audit_log (id INTEGER PRIMARY KEY AUTOINCREMENT, item_id INTEGER, action TEXT, qty_snapshot INTEGER);
     INSERT INTO items VALUES (1,'Laptop',2,55000);`
  ];
}

const SQL_L6 = [
  {
    id: 'sql6_1', level: 6, set: 1,
    title: 'Apply Scalar Functions (COALESCE, IIF, CALC_DISCOUNT)',
    topic: 'Functions',
    scenario: 'Use registered custom SQL function CALC_DISCOUNT(price, pct) and built-in IIF/ROUND to compute discounted invoice prices.',
    task: 'From items, select id, title, price, ROUND(CALC_DISCOUNT(price, IIF(qty >= 10, 15, 5)), 2) AS final_price ORDER BY id.',
    schemaDesc: 'items(id, title, qty, price) + built-in CALC_DISCOUNT(price, pct)',
    sampleDesc: 'Applies 15% discount when qty >= 10, else 5%.',
    expectedDesc: 'id, title, price, final_price ordered by id.',
    tpl: 'SELECT id, title, price,\n  ROUND(CALC_DISCOUNT(price, IIF(qty >= 10, 15, 5)), 2) AS final_price\nFROM items\nORDER BY id;',
    mode: 'select', ordered: true,
    datasets: invSeeds6(),
    oracleSql: 'SELECT id, title, price, ROUND(CALC_DISCOUNT(price, IIF(qty >= 10, 15, 5)), 2) AS final_price FROM items ORDER BY id;'
  },
  {
    id: 'sql6_2', level: 6, set: 1,
    title: 'Email Privacy & Division Guards (MASK_EMAIL & SAFE_DIV)',
    topic: 'Functions',
    scenario: 'Use custom scalar functions MASK_EMAIL(email) and SAFE_DIV(num, den) to safely compute bonus-to-salary ratios and masked emails.',
    task: 'Select id, name, ROUND(SAFE_DIV(COALESCE(bonus, 0), salary), 4) AS bonus_ratio, MASK_EMAIL(LOWER(name) || \'@gv.edu\') AS masked_email FROM employees ORDER BY id.',
    schemaDesc: 'employees + SQL functions MASK_EMAIL(str), SAFE_DIV(a, b)',
    sampleDesc: 'Safely handles division and masks local email characters.',
    expectedDesc: 'id, name, bonus_ratio, masked_email ordered by id.',
    tpl: 'SELECT id, name,\n  ROUND(SAFE_DIV(COALESCE(bonus, 0), salary), 4) AS bonus_ratio,\n  MASK_EMAIL(LOWER(name) || \'@gv.edu\') AS masked_email\nFROM employees\nORDER BY id;',
    mode: 'select', ordered: true,
    datasets: empSeeds6(),
    oracleSql: "SELECT id, name, ROUND(SAFE_DIV(COALESCE(bonus, 0), salary), 4) AS bonus_ratio, MASK_EMAIL(LOWER(name) || '@gv.edu') AS masked_email FROM employees ORDER BY id;"
  },
  {
    id: 'sql6_3', level: 6, set: 2,
    title: 'Automatic Audit Trigger On Item Insert (AFTER INSERT Trigger)',
    topic: 'Stored Procedures and Triggers',
    scenario: 'Automate inventory auditing whenever a new row is inserted into items.',
    task: 'Create an AFTER INSERT TRIGGER named trg_items_insert ON items that inserts (NEW.id, \'INSERT\', NEW.qty) into audit_log(item_id, action, qty_snapshot). Then test by running INSERT INTO items VALUES (10, \'Headset\', 7, 1900);',
    schemaDesc: 'items(id, title, qty, price), audit_log(id, item_id, action, qty_snapshot)',
    sampleDesc: 'Trigger fires automatically when a new item is inserted.',
    expectedDesc: 'audit_log captures (10, INSERT, 7) ordered by id.',
    tpl: 'CREATE TRIGGER trg_items_insert AFTER INSERT ON items\nBEGIN\n  INSERT INTO audit_log(item_id, action, qty_snapshot) VALUES (NEW.id, \'INSERT\', NEW.qty);\nEND;\nINSERT INTO items VALUES (10, \'Headset\', 7, 1900);',
    mode: 'script', ordered: true,
    datasets: invSeeds6(),
    oracleSql: "CREATE TRIGGER trg_items_insert AFTER INSERT ON items BEGIN INSERT INTO audit_log(item_id, action, qty_snapshot) VALUES (NEW.id, 'INSERT', NEW.qty); END; INSERT INTO items VALUES (10, 'Headset', 7, 1900);",
    verifySql: 'SELECT item_id, action, qty_snapshot FROM audit_log ORDER BY id;'
  },
  {
    id: 'sql6_4', level: 6, set: 2,
    title: 'Track Stock Updates Automatically (AFTER UPDATE Trigger)',
    topic: 'Stored Procedures and Triggers',
    scenario: 'Log every quantity change on items automatically.',
    task: 'Create AFTER UPDATE TRIGGER trg_items_update WHEN NEW.qty != OLD.qty inserting (NEW.id, \'UPDATE\', NEW.qty) into audit_log. Then UPDATE items SET qty = qty + 5 WHERE id = 1;',
    schemaDesc: 'items(id, title, qty, price), audit_log(id, item_id, action, qty_snapshot)',
    sampleDesc: 'Logs updated qty_snapshot for item 1.',
    expectedDesc: 'audit_log holds UPDATE row with new qty.',
    tpl: 'CREATE TRIGGER trg_items_update AFTER UPDATE ON items\nWHEN NEW.qty != OLD.qty\nBEGIN\n  INSERT INTO audit_log(item_id, action, qty_snapshot) VALUES (NEW.id, \'UPDATE\', NEW.qty);\nEND;\nUPDATE items SET qty = qty + 5 WHERE id = 1;',
    mode: 'script', ordered: true,
    datasets: invSeeds6(),
    oracleSql: "CREATE TRIGGER trg_items_update AFTER UPDATE ON items WHEN NEW.qty != OLD.qty BEGIN INSERT INTO audit_log(item_id, action, qty_snapshot) VALUES (NEW.id, 'UPDATE', NEW.qty); END; UPDATE items SET qty = qty + 5 WHERE id = 1;",
    verifySql: 'SELECT item_id, action, qty_snapshot FROM audit_log ORDER BY id;'
  },
  {
    id: 'sql6_5', level: 6, set: 3,
    title: 'Raise Custom Exception On Negative Stock (BEFORE INSERT + RAISE)',
    topic: 'Triggers & Exception Handling',
    scenario: 'Block negative item quantities by throwing a database exception before insert.',
    task: 'Create BEFORE INSERT TRIGGER trg_no_neg_qty ON items WHEN NEW.qty < 0 that executes SELECT RAISE(ABORT, \'Negative stock not allowed\');',
    schemaDesc: 'items(id, title, qty, price)',
    sampleDesc: 'Validates trigger exists and rejects qty = -3.',
    expectedDesc: 'Trigger exists and negative insert raises exception.',
    tpl: 'CREATE TRIGGER trg_no_neg_qty BEFORE INSERT ON items\nWHEN NEW.qty < 0\nBEGIN\n  SELECT RAISE(ABORT, \'Negative stock not allowed\');\nEND;',
    mode: 'script', ordered: true,
    datasets: invSeeds6(),
    oracleSql: "CREATE TRIGGER trg_no_neg_qty BEFORE INSERT ON items WHEN NEW.qty < 0 BEGIN SELECT RAISE(ABORT, 'Negative stock not allowed'); END;",
    verifySql: "SELECT name FROM sqlite_master WHERE type='trigger' AND name='trg_no_neg_qty';",
    checkErrorSql: "INSERT INTO items VALUES (99, 'Broken', -3, 100);"
  },
  {
    id: 'sql6_6', level: 6, set: 3,
    title: 'Prevent Salary Reductions With Exception Raising Trigger',
    topic: 'Triggers & Exception Handling',
    scenario: 'Company policy forbids lowering an employee\'s salary via UPDATE.',
    task: 'Create BEFORE UPDATE TRIGGER trg_no_salary_cut ON employees WHEN NEW.salary < OLD.salary BEGIN SELECT RAISE(ABORT, \'Salary cut prohibited\'); END;',
    schemaDesc: 'employees(id, name, dept, salary, bonus, city)',
    sampleDesc: 'Must raise error when attempting UPDATE employees SET salary = 1000.',
    expectedDesc: 'Trigger blocks salary drop and preserves original salaries.',
    tpl: 'CREATE TRIGGER trg_no_salary_cut BEFORE UPDATE ON employees\nWHEN NEW.salary < OLD.salary\nBEGIN\n  SELECT RAISE(ABORT, \'Salary cut prohibited\');\nEND;',
    mode: 'script', ordered: true,
    datasets: empSeeds6(),
    oracleSql: "CREATE TRIGGER trg_no_salary_cut BEFORE UPDATE ON employees WHEN NEW.salary < OLD.salary BEGIN SELECT RAISE(ABORT, 'Salary cut prohibited'); END;",
    verifySql: "SELECT name FROM sqlite_master WHERE type='trigger' AND name='trg_no_salary_cut';",
    checkErrorSql: "UPDATE employees SET salary = 1000;"
  },
  {
    id: 'sql6_7', level: 6, set: 4,
    title: 'Archive Deleted Employees (AFTER DELETE Trigger)',
    topic: 'Stored Procedures and Triggers',
    scenario: 'Automatically archive deleted rows from employees into emp_archive.',
    task: 'Create emp_archive(emp_id INTEGER, name TEXT, dept TEXT), create AFTER DELETE TRIGGER trg_archive_emp capturing OLD.id, OLD.name, OLD.dept, then DELETE FROM employees WHERE id = 1;',
    schemaDesc: 'employees(id, name, dept, salary, bonus, city)',
    sampleDesc: 'Deletes employee id 1 (or first id in dataset) cleanly into emp_archive? Notice dataset ids vary — delete min id via WHERE id = (SELECT MIN(id) FROM employees)!',
    expectedDesc: 'Archived row matches deleted employee.',
    tpl: 'CREATE TABLE emp_archive (emp_id INTEGER, name TEXT, dept TEXT);\nCREATE TRIGGER trg_archive_emp AFTER DELETE ON employees\nBEGIN\n  INSERT INTO emp_archive VALUES (OLD.id, OLD.name, OLD.dept);\nEND;\nDELETE FROM employees WHERE id = (SELECT MIN(id) FROM employees);',
    mode: 'script', ordered: true,
    datasets: empSeeds6(),
    oracleSql: "CREATE TABLE emp_archive (emp_id INTEGER, name TEXT, dept TEXT); CREATE TRIGGER trg_archive_emp AFTER DELETE ON employees BEGIN INSERT INTO emp_archive VALUES (OLD.id, OLD.name, OLD.dept); END; DELETE FROM employees WHERE id = (SELECT MIN(id) FROM employees);",
    verifySql: 'SELECT emp_id, name, dept FROM emp_archive ORDER BY emp_id;'
  },
  {
    id: 'sql6_8', level: 6, set: 4,
    title: 'Graceful Duplicate Handling With ON CONFLICT (Exception Safety)',
    topic: 'Exception Handling & Conflict Resolution',
    scenario: 'Safely upsert daily metrics without crashing on duplicate primary keys.',
    task: 'Use INSERT INTO metrics VALUES (1, 100), (2, 250) ON CONFLICT(day_id) DO UPDATE SET hits = metrics.hits + excluded.hits;',
    schemaDesc: 'metrics(day_id INTEGER PRIMARY KEY, hits INTEGER) with row (1, 40)',
    sampleDesc: 'Row 1 accumulates +100 -> 140; Row 2 inserts 250.',
    expectedDesc: 'metrics ordered by day_id: (1, 140), (2, 250).',
    tpl: 'INSERT INTO metrics VALUES (1, 100), (2, 250)\nON CONFLICT(day_id) DO UPDATE SET hits = metrics.hits + excluded.hits;',
    mode: 'script', ordered: true,
    datasets: [
      'CREATE TABLE metrics (day_id INTEGER PRIMARY KEY, hits INTEGER); INSERT INTO metrics VALUES (1, 40);',
      'CREATE TABLE metrics (day_id INTEGER PRIMARY KEY, hits INTEGER); INSERT INTO metrics VALUES (1, 10);',
      'CREATE TABLE metrics (day_id INTEGER PRIMARY KEY, hits INTEGER); INSERT INTO metrics VALUES (1, 0);',
      'CREATE TABLE metrics (day_id INTEGER PRIMARY KEY, hits INTEGER); INSERT INTO metrics VALUES (1, 90);',
      'CREATE TABLE metrics (day_id INTEGER PRIMARY KEY, hits INTEGER); INSERT INTO metrics VALUES (1, 55);',
      'CREATE TABLE metrics (day_id INTEGER PRIMARY KEY, hits INTEGER); INSERT INTO metrics VALUES (1, 25);'
    ],
    oracleSql: 'INSERT INTO metrics VALUES (1, 100), (2, 250) ON CONFLICT(day_id) DO UPDATE SET hits = metrics.hits + excluded.hits;',
    verifySql: 'SELECT day_id, hits FROM metrics ORDER BY day_id;'
  },
  {
    id: 'sql6_9', level: 6, set: 5,
    title: 'Automated Order Total Recalculation Routine (Trigger Automation)',
    topic: 'Stored Procedures and Triggers (Routine Automation)',
    scenario: 'Emulate an order-processing stored routine using triggers: when an order item is inserted, automatically deduct stock or raise an exception if stock is insufficient.',
    task: 'Create BEFORE INSERT TRIGGER trg_order_stock ON item_orders BEGIN SELECT CASE WHEN (SELECT qty FROM items WHERE id = NEW.item_id) < NEW.ord_qty THEN RAISE(ABORT, \'Insufficient stock\') END; UPDATE items SET qty = qty - NEW.ord_qty WHERE id = NEW.item_id; END; Then INSERT INTO item_orders VALUES (1, 1, 2);',
    schemaDesc: 'items(id, title, qty, price) and item_orders(ord_id, item_id, ord_qty)',
    sampleDesc: 'Automatically decrements stock on valid order and aborts if ord_qty > qty.',
    expectedDesc: 'items id 1 qty reduced by 2, and ord_qty=999 raises exception.',
    tpl: 'CREATE TRIGGER trg_order_stock BEFORE INSERT ON item_orders\nBEGIN\n  SELECT CASE WHEN (SELECT qty FROM items WHERE id = NEW.item_id) < NEW.ord_qty THEN RAISE(ABORT, \'Insufficient stock\') END;\n  UPDATE items SET qty = qty - NEW.ord_qty WHERE id = NEW.item_id;\nEND;\nINSERT INTO item_orders VALUES (1, 1, 2);',
    mode: 'script', ordered: true,
    datasets: invSeeds6().map(s => s + '\nCREATE TABLE item_orders (ord_id INTEGER PRIMARY KEY, item_id INTEGER, ord_qty INTEGER);'),
    oracleSql: "CREATE TRIGGER trg_order_stock BEFORE INSERT ON item_orders BEGIN SELECT CASE WHEN (SELECT qty FROM items WHERE id = NEW.item_id) < NEW.ord_qty THEN RAISE(ABORT, 'Insufficient stock') END; UPDATE items SET qty = qty - NEW.ord_qty WHERE id = NEW.item_id; END; INSERT INTO item_orders VALUES (1, 1, 2);",
    verifySql: 'SELECT id, qty FROM items ORDER BY id;',
    checkErrorSql: 'INSERT INTO item_orders VALUES (99, 1, 999);'
  },
  {
    id: 'sql6_10', level: 6, set: 5,
    title: 'Dynamic Grading Function + Summary Routine',
    topic: 'Functions (GRADE_LABEL)',
    scenario: 'Use custom function GRADE_LABEL(score) alongside AVG/COUNT to classify student performance cleanly.',
    task: 'Select s.id, s.sname, e.score, GRADE_LABEL(e.score) AS grade FROM enrollments e JOIN students s ON s.id = e.stu_id ORDER BY e.score DESC, s.id ASC.',
    schemaDesc: 'students, courses, enrollments + custom function GRADE_LABEL(score)',
    sampleDesc: 'Maps numeric score into letter grade cleanly.',
    expectedDesc: 'id, sname, score, grade ordered by e.score DESC, s.id ASC.',
    tpl: 'SELECT s.id, s.sname, e.score, GRADE_LABEL(e.score) AS grade\nFROM enrollments e\nJOIN students s ON s.id = e.stu_id\nORDER BY e.score DESC, s.id ASC;',
    mode: 'select', ordered: true,
    datasets: triSeeds6(),
    oracleSql: 'SELECT s.id, s.sname, e.score, GRADE_LABEL(e.score) AS grade FROM enrollments e JOIN students s ON s.id = e.stu_id ORDER BY e.score DESC, s.id ASC;'
  }
];

// ==========================================
// LEVEL 7: Optimization Techniques, Normalization, Locking
// ==========================================
const SQL_L7 = [
  {
    id: 'sql7_1', level: 7, set: 1,
    title: 'Eliminate Full Table Scan With Targeted Index (Optimization)',
    topic: 'Optimization Techniques (Indexes & Query Plans)',
    scenario: 'Searching orders by status and customer currently scans every row. Add an index so the query planner searches via index.',
    task: 'Create an index named idx_orders_cust_status on orders(cust_id, status).',
    schemaDesc: 'customers, orders tables',
    sampleDesc: 'Verified with EXPLAIN QUERY PLAN for WHERE cust_id = 1 AND status = PAID.',
    expectedDesc: 'Query plan uses index SEARCH instead of full table SCAN.',
    tpl: 'CREATE INDEX idx_orders_cust_status ON orders(cust_id, status);',
    mode: 'script', ordered: true,
    datasets: ordSeeds6(),
    oracleSql: 'CREATE INDEX idx_orders_cust_status ON orders(cust_id, status);',
    verifySql: "SELECT name FROM sqlite_master WHERE type='index' AND name='idx_orders_cust_status';",
    explainCheckSql: "SELECT id, product FROM orders WHERE cust_id = 1 AND status = 'PAID';"
  },
  {
    id: 'sql7_2', level: 7, set: 1,
    title: 'Covering Index For Department Payroll Lookup (Optimization)',
    topic: 'Optimization Techniques (Covering Index)',
    scenario: 'Optimize frequent queries filtering dept and summing salary so SQLite satisfies the query from the index alone.',
    task: 'Create a covering index named idx_emp_dept_cover on employees(dept, salary).',
    schemaDesc: 'employees(id, name, dept, salary, bonus, city)',
    sampleDesc: 'EXPLAIN QUERY PLAN verifies USING COVERING INDEX.',
    expectedDesc: 'idx_emp_dept_cover created & used by query planner.',
    tpl: 'CREATE INDEX idx_emp_dept_cover ON employees(dept, salary);',
    mode: 'script', ordered: true,
    datasets: empSeeds6(),
    oracleSql: 'CREATE INDEX idx_emp_dept_cover ON employees(dept, salary);',
    verifySql: "SELECT name FROM sqlite_master WHERE type='index' AND name='idx_emp_dept_cover';",
    explainCheckSql: "SELECT dept, SUM(salary) FROM employees WHERE dept = 'Engineering' GROUP BY dept;"
  },
  {
    id: 'sql7_3', level: 7, set: 2,
    title: 'Optimize Correlated Subquery Using JOIN + Aggregation',
    topic: 'Optimization Techniques (Query Rewriting)',
    scenario: 'Rewrite a slow per-row lookup into a single indexed JOIN + GROUP BY query.',
    task: 'Select c.id, c.name, COUNT(o.id) AS paid_orders FROM customers c LEFT JOIN orders o ON c.id = o.cust_id AND o.status = \'PAID\' GROUP BY c.id, c.name ORDER BY c.id.',
    schemaDesc: 'customers(id, name, tier), orders(id, cust_id, product, amount, status)',
    sampleDesc: 'Single-pass relational join replacing O(N^2) correlated count.',
    expectedDesc: 'id, name, paid_orders ordered by c.id.',
    tpl: 'SELECT c.id, c.name, COUNT(o.id) AS paid_orders\nFROM customers c\nLEFT JOIN orders o ON c.id = o.cust_id AND o.status = \'PAID\'\nGROUP BY c.id, c.name\nORDER BY c.id;',
    mode: 'select', ordered: true,
    datasets: ordSeeds6(),
    oracleSql: "SELECT c.id, c.name, COUNT(o.id) AS paid_orders FROM customers c LEFT JOIN orders o ON c.id = o.cust_id AND o.status = 'PAID' GROUP BY c.id, c.name ORDER BY c.id;"
  },
  {
    id: 'sql7_4', level: 7, set: 2,
    title: 'Index-Friendly Range Predicate Over Function Call',
    topic: 'Optimization Techniques (Sargable Predicates)',
    scenario: 'Instead of wrapping columns inside expressions, write a clean range predicate that uses indexes on salary.',
    task: 'Select id, name, salary from employees where salary >= 60000 AND salary < 90000 ORDER BY id.',
    schemaDesc: 'employees(id, name, dept, salary, bonus, city)',
    sampleDesc: 'Sargable numeric bounds cleanly match [60000, 90000).',
    expectedDesc: 'id, name, salary ordered by id.',
    tpl: 'SELECT id, name, salary\nFROM employees\nWHERE salary >= 60000 AND salary < 90000\nORDER BY id;',
    mode: 'select', ordered: true,
    datasets: empSeeds6(),
    oracleSql: 'SELECT id, name, salary FROM employees WHERE salary >= 60000 AND salary < 90000 ORDER BY id;'
  },
  {
    id: 'sql7_5', level: 7, set: 3,
    title: 'Decompose Unnormalized Comma-Separated Phones Into 1NF',
    topic: 'Normalization (1NF – Atomic Columns)',
    scenario: 'Table raw_contacts(cid, cname, primary_phone, secondary_phone) stores two phone slots in one row. Normalize into 1NF atomic rows.',
    task: 'CREATE TABLE contact_1nf (cid INTEGER, cname TEXT, phone TEXT, PRIMARY KEY (cid, phone)); Then populate it cleanly from raw_contacts (ignoring NULL secondary_phone).',
    schemaDesc: 'raw_contacts(cid INTEGER PRIMARY KEY, cname TEXT, p1 TEXT, p2 TEXT)',
    sampleDesc: 'Produces atomic single-phone rows in 1NF.',
    expectedDesc: 'cid, cname, phone ordered by cid, phone.',
    tpl: 'CREATE TABLE contact_1nf (cid INTEGER, cname TEXT, phone TEXT, PRIMARY KEY (cid, phone));\nINSERT INTO contact_1nf SELECT cid, cname, p1 FROM raw_contacts WHERE p1 IS NOT NULL;\nINSERT INTO contact_1nf SELECT cid, cname, p2 FROM raw_contacts WHERE p2 IS NOT NULL;',
    mode: 'script', ordered: true,
    datasets: [
      "CREATE TABLE raw_contacts (cid INTEGER PRIMARY KEY, cname TEXT, p1 TEXT, p2 TEXT); INSERT INTO raw_contacts VALUES (1,'Arun','9001','9002'),(2,'Bala','9100',NULL);",
      "CREATE TABLE raw_contacts (cid INTEGER PRIMARY KEY, cname TEXT, p1 TEXT, p2 TEXT); INSERT INTO raw_contacts VALUES (1,'Chitra','8001','8002'),(2,'Divya','8100','8200');",
      "CREATE TABLE raw_contacts (cid INTEGER PRIMARY KEY, cname TEXT, p1 TEXT, p2 TEXT); INSERT INTO raw_contacts VALUES (1,'Eshan','7001',NULL);",
      "CREATE TABLE raw_contacts (cid INTEGER PRIMARY KEY, cname TEXT, p1 TEXT, p2 TEXT); INSERT INTO raw_contacts VALUES (1,'Farah','6001','6002'),(2,'Giri','6100',NULL);",
      "CREATE TABLE raw_contacts (cid INTEGER PRIMARY KEY, cname TEXT, p1 TEXT, p2 TEXT); INSERT INTO raw_contacts VALUES (1,'Hari','5001','5005');",
      "CREATE TABLE raw_contacts (cid INTEGER PRIMARY KEY, cname TEXT, p1 TEXT, p2 TEXT); INSERT INTO raw_contacts VALUES (1,'Indu','4001',NULL),(2,'Jaya','4100','4200');"
    ],
    oracleSql: 'CREATE TABLE contact_1nf (cid INTEGER, cname TEXT, phone TEXT, PRIMARY KEY (cid, phone)); INSERT INTO contact_1nf SELECT cid, cname, p1 FROM raw_contacts WHERE p1 IS NOT NULL; INSERT INTO contact_1nf SELECT cid, cname, p2 FROM raw_contacts WHERE p2 IS NOT NULL;',
    verifySql: 'SELECT cid, cname, phone FROM contact_1nf ORDER BY cid, phone;'
  },
  {
    id: 'sql7_6', level: 7, set: 3,
    title: 'Remove Partial Dependency Into 2NF Course Tables',
    topic: 'Normalization (2NF – Full Functional Dependency)',
    scenario: 'Split a composite-key table raw_reg(stu_id, crs_id, crs_title, grade) where crs_title depends only on crs_id into 2NF tables.',
    task: 'Create courses_2nf(crs_id INTEGER PRIMARY KEY, crs_title TEXT) and reg_2nf(stu_id INTEGER, crs_id INTEGER REFERENCES courses_2nf(crs_id), grade TEXT, PRIMARY KEY(stu_id, crs_id)). Populate both cleanly from raw_reg.',
    schemaDesc: 'raw_reg(stu_id, crs_id, crs_title, grade)',
    sampleDesc: 'Eliminates duplicate crs_title storage cleanly.',
    expectedDesc: 'Joined courses_2nf + reg_2nf matches all enrollments ordered by stu_id, crs_id.',
    tpl: 'CREATE TABLE courses_2nf (crs_id INTEGER PRIMARY KEY, crs_title TEXT);\nCREATE TABLE reg_2nf (stu_id INTEGER, crs_id INTEGER REFERENCES courses_2nf(crs_id), grade TEXT, PRIMARY KEY(stu_id, crs_id));\nINSERT INTO courses_2nf SELECT DISTINCT crs_id, crs_title FROM raw_reg;\nINSERT INTO reg_2nf SELECT stu_id, crs_id, grade FROM raw_reg;',
    mode: 'script', ordered: true,
    datasets: [
      "CREATE TABLE raw_reg (stu_id INTEGER, crs_id INTEGER, crs_title TEXT, grade TEXT); INSERT INTO raw_reg VALUES (1,10,'SQL','A'),(2,10,'SQL','B'),(1,11,'Linux','A');",
      "CREATE TABLE raw_reg (stu_id INTEGER, crs_id INTEGER, crs_title TEXT, grade TEXT); INSERT INTO raw_reg VALUES (1,20,'C','A+'),(2,20,'C','A');",
      "CREATE TABLE raw_reg (stu_id INTEGER, crs_id INTEGER, crs_title TEXT, grade TEXT); INSERT INTO raw_reg VALUES (1,30,'Java','B'),(1,31,'DBMS','A');",
      "CREATE TABLE raw_reg (stu_id INTEGER, crs_id INTEGER, crs_title TEXT, grade TEXT); INSERT INTO raw_reg VALUES (5,10,'SQL','A');",
      "CREATE TABLE raw_reg (stu_id INTEGER, crs_id INTEGER, crs_title TEXT, grade TEXT); INSERT INTO raw_reg VALUES (1,40,'OS','B'),(2,40,'OS','A'),(3,41,'CN','A');",
      "CREATE TABLE raw_reg (stu_id INTEGER, crs_id INTEGER, crs_title TEXT, grade TEXT); INSERT INTO raw_reg VALUES (1,50,'Python','A'),(2,50,'Python','A+');"
    ],
    oracleSql: 'CREATE TABLE courses_2nf (crs_id INTEGER PRIMARY KEY, crs_title TEXT); CREATE TABLE reg_2nf (stu_id INTEGER, crs_id INTEGER REFERENCES courses_2nf(crs_id), grade TEXT, PRIMARY KEY(stu_id, crs_id)); INSERT INTO courses_2nf SELECT DISTINCT crs_id, crs_title FROM raw_reg; INSERT INTO reg_2nf SELECT stu_id, crs_id, grade FROM raw_reg;',
    verifySql: 'SELECT r.stu_id, r.crs_id, c.crs_title, r.grade FROM reg_2nf r JOIN courses_2nf c ON c.crs_id = r.crs_id ORDER BY r.stu_id, r.crs_id;'
  },
  {
    id: 'sql7_7', level: 7, set: 4,
    title: 'Eliminate Transitive Dependency Into 3NF Tables',
    topic: 'Normalization (3NF – Transitive Dependency Removal)',
    scenario: 'In raw_emp(id, name, zip, city), city depends transitively on zip instead of id. Decompose into 3NF.',
    task: 'Create zip_3nf(zip TEXT PRIMARY KEY, city TEXT) and emp_3nf(id INTEGER PRIMARY KEY, name TEXT, zip TEXT REFERENCES zip_3nf(zip)), populate from raw_emp.',
    schemaDesc: 'raw_emp(id INTEGER PRIMARY KEY, name TEXT, zip TEXT, city TEXT)',
    sampleDesc: 'Separates zip -> city into zip_3nf lookup table.',
    expectedDesc: 'Joined emp_3nf + zip_3nf preserves every employee city ordered by id.',
    tpl: 'CREATE TABLE zip_3nf (zip TEXT PRIMARY KEY, city TEXT);\nCREATE TABLE emp_3nf (id INTEGER PRIMARY KEY, name TEXT, zip TEXT REFERENCES zip_3nf(zip));\nINSERT INTO zip_3nf SELECT DISTINCT zip, city FROM raw_emp;\nINSERT INTO emp_3nf SELECT id, name, zip FROM raw_emp;',
    mode: 'script', ordered: true,
    datasets: [
      "CREATE TABLE raw_emp (id INTEGER PRIMARY KEY, name TEXT, zip TEXT, city TEXT); INSERT INTO raw_emp VALUES (1,'Anu','600001','Chennai'),(2,'Balu','600001','Chennai'),(3,'Cibi','641001','Coimbatore');",
      "CREATE TABLE raw_emp (id INTEGER PRIMARY KEY, name TEXT, zip TEXT, city TEXT); INSERT INTO raw_emp VALUES (1,'Diya','560001','Bengaluru'),(2,'Esha','600001','Chennai');",
      "CREATE TABLE raw_emp (id INTEGER PRIMARY KEY, name TEXT, zip TEXT, city TEXT); INSERT INTO raw_emp VALUES (1,'Farah','625001','Madurai');",
      "CREATE TABLE raw_emp (id INTEGER PRIMARY KEY, name TEXT, zip TEXT, city TEXT); INSERT INTO raw_emp VALUES (1,'Giri','600001','Chennai'),(2,'Hari','600001','Chennai');",
      "CREATE TABLE raw_emp (id INTEGER PRIMARY KEY, name TEXT, zip TEXT, city TEXT); INSERT INTO raw_emp VALUES (1,'Ila','500001','Hyderabad'),(2,'Jaya','500001','Hyderabad');",
      "CREATE TABLE raw_emp (id INTEGER PRIMARY KEY, name TEXT, zip TEXT, city TEXT); INSERT INTO raw_emp VALUES (1,'Kavi','641001','Coimbatore'),(2,'Lina','560001','Bengaluru');"
    ],
    oracleSql: 'CREATE TABLE zip_3nf (zip TEXT PRIMARY KEY, city TEXT); CREATE TABLE emp_3nf (id INTEGER PRIMARY KEY, name TEXT, zip TEXT REFERENCES zip_3nf(zip)); INSERT INTO zip_3nf SELECT DISTINCT zip, city FROM raw_emp; INSERT INTO emp_3nf SELECT id, name, zip FROM raw_emp;',
    verifySql: 'SELECT e.id, e.name, z.zip, z.city FROM emp_3nf e JOIN zip_3nf z ON e.zip = z.zip ORDER BY e.id;'
  },
  {
    id: 'sql7_8', level: 7, set: 4,
    title: 'Reconstruct Normalized 3NF Order Report (Multi-Table JOIN)',
    topic: 'Normalization (3NF Reassembly)',
    scenario: 'Query normalized customers, orders, and students cleanly using foreign keys without redundant attributes.',
    task: 'Join customers c and orders o where o.status = \'PAID\', select c.name, c.tier, SUM(o.amount) AS paid_total GROUP BY c.id, c.name, c.tier ORDER BY c.id.',
    schemaDesc: 'Normalized customers + orders schema',
    sampleDesc: 'Reconstructs customer summary from normalized tables.',
    expectedDesc: 'name, tier, paid_total ordered by c.id.',
    tpl: 'SELECT c.name, c.tier, SUM(o.amount) AS paid_total\nFROM customers c\nINNER JOIN orders o ON c.id = o.cust_id\nWHERE o.status = \'PAID\'\nGROUP BY c.id, c.name, c.tier\nORDER BY c.id;',
    mode: 'select', ordered: true,
    datasets: ordSeeds6(),
    oracleSql: "SELECT c.name, c.tier, SUM(o.amount) AS paid_total FROM customers c INNER JOIN orders o ON c.id = o.cust_id WHERE o.status = 'PAID' GROUP BY c.id, c.name, c.tier ORDER BY c.id;"
  },
  {
    id: 'sql7_9', level: 7, set: 5,
    title: 'Atomic Balance Transfer Using Exclusive Transaction Lock (BEGIN IMMEDIATE)',
    topic: 'Locking & Transactions (BEGIN IMMEDIATE / COMMIT)',
    scenario: 'Transfer 500 from wallet 1 to wallet 2 inside an atomic locked transaction block.',
    task: 'Execute BEGIN IMMEDIATE; UPDATE wallets SET bal = bal - 500 WHERE id = 1; UPDATE wallets SET bal = bal + 500 WHERE id = 2; COMMIT;',
    schemaDesc: 'wallets(id INTEGER PRIMARY KEY, owner TEXT, bal INTEGER CHECK(bal >= 0))',
    sampleDesc: 'Transfers 500 cleanly under write lock.',
    expectedDesc: 'Wallet balances updated atomically ordered by id.',
    tpl: 'BEGIN IMMEDIATE;\nUPDATE wallets SET bal = bal - 500 WHERE id = 1;\nUPDATE wallets SET bal = bal + 500 WHERE id = 2;\nCOMMIT;',
    mode: 'script', ordered: true,
    datasets: [
      "CREATE TABLE wallets (id INTEGER PRIMARY KEY, owner TEXT, bal INTEGER CHECK(bal >= 0)); INSERT INTO wallets VALUES (1,'Anu',2000),(2,'Balu',1000);",
      "CREATE TABLE wallets (id INTEGER PRIMARY KEY, owner TEXT, bal INTEGER CHECK(bal >= 0)); INSERT INTO wallets VALUES (1,'Cibi',500),(2,'Diya',300);",
      "CREATE TABLE wallets (id INTEGER PRIMARY KEY, owner TEXT, bal INTEGER CHECK(bal >= 0)); INSERT INTO wallets VALUES (1,'Esha',1500),(2,'Fai',0);",
      "CREATE TABLE wallets (id INTEGER PRIMARY KEY, owner TEXT, bal INTEGER CHECK(bal >= 0)); INSERT INTO wallets VALUES (1,'Giri',900),(2,'Hari',900);",
      "CREATE TABLE wallets (id INTEGER PRIMARY KEY, owner TEXT, bal INTEGER CHECK(bal >= 0)); INSERT INTO wallets VALUES (1,'Indu',5000),(2,'Jaya',200);",
      "CREATE TABLE wallets (id INTEGER PRIMARY KEY, owner TEXT, bal INTEGER CHECK(bal >= 0)); INSERT INTO wallets VALUES (1,'Kiran',750),(2,'Latha',250);"
    ],
    oracleSql: 'BEGIN IMMEDIATE; UPDATE wallets SET bal = bal - 500 WHERE id = 1; UPDATE wallets SET bal = bal + 500 WHERE id = 2; COMMIT;',
    verifySql: 'SELECT id, owner, bal FROM wallets ORDER BY id;'
  },
  {
    id: 'sql7_10', level: 7, set: 5,
    title: 'Partial Rollback With SAVEPOINT & Lock Guard',
    topic: 'Locking & Transaction Recovery (SAVEPOINT / ROLLBACK TO)',
    scenario: 'Start an immediate write transaction, debit 200 safely, apply a speculative bonus inside a SAVEPOINT, roll back the savepoint, and commit only the valid debit.',
    task: 'Run BEGIN IMMEDIATE; UPDATE wallets SET bal = bal - 200 WHERE id = 1; SAVEPOINT sp1; UPDATE wallets SET bal = bal + 9999 WHERE id = 2; ROLLBACK TO sp1; COMMIT;',
    schemaDesc: 'wallets(id INTEGER PRIMARY KEY, owner TEXT, bal INTEGER CHECK(bal >= 0))',
    sampleDesc: 'Wallet 1 decreases by 200; Wallet 2 remains unchanged after ROLLBACK TO sp1.',
    expectedDesc: 'Committed state reflects debit on id 1 only.',
    tpl: 'BEGIN IMMEDIATE;\nUPDATE wallets SET bal = bal - 200 WHERE id = 1;\nSAVEPOINT sp1;\nUPDATE wallets SET bal = bal + 9999 WHERE id = 2;\nROLLBACK TO sp1;\nCOMMIT;',
    mode: 'script', ordered: true,
    datasets: [
      "CREATE TABLE wallets (id INTEGER PRIMARY KEY, owner TEXT, bal INTEGER CHECK(bal >= 0)); INSERT INTO wallets VALUES (1,'Anu',1000),(2,'Balu',500);",
      "CREATE TABLE wallets (id INTEGER PRIMARY KEY, owner TEXT, bal INTEGER CHECK(bal >= 0)); INSERT INTO wallets VALUES (1,'Cibi',400),(2,'Diya',600);",
      "CREATE TABLE wallets (id INTEGER PRIMARY KEY, owner TEXT, bal INTEGER CHECK(bal >= 0)); INSERT INTO wallets VALUES (1,'Esha',200),(2,'Fai',100);",
      "CREATE TABLE wallets (id INTEGER PRIMARY KEY, owner TEXT, bal INTEGER CHECK(bal >= 0)); INSERT INTO wallets VALUES (1,'Giri',2500),(2,'Hari',300);",
      "CREATE TABLE wallets (id INTEGER PRIMARY KEY, owner TEXT, bal INTEGER CHECK(bal >= 0)); INSERT INTO wallets VALUES (1,'Indu',800),(2,'Jaya',800);",
      "CREATE TABLE wallets (id INTEGER PRIMARY KEY, owner TEXT, bal INTEGER CHECK(bal >= 0)); INSERT INTO wallets VALUES (1,'Kiran',350),(2,'Latha',150);"
    ],
    oracleSql: 'BEGIN IMMEDIATE; UPDATE wallets SET bal = bal - 200 WHERE id = 1; SAVEPOINT sp1; UPDATE wallets SET bal = bal + 9999 WHERE id = 2; ROLLBACK TO sp1; COMMIT;',
    verifySql: 'SELECT id, owner, bal FROM wallets ORDER BY id;'
  }
];

const SQL_L8 = [
  {
    id: 'sql8_s1_q1', level: 8, set: 1, title: 'Views, Composite Index, IN & HAVING',
    topic: 'Views & Composite Index',
    scenario: 'A facility operations team wants a view and composite index on regional facilities with net_effect > 80000.',
    task: 'Create a view v_top_facilities filtering region IN (\'North\', \'West\') and GROUP BY region HAVING SUM(net_effect) > 80000, ordered by region ASC.',
    schemaDesc: 'facilities(id INTEGER PRIMARY KEY, name TEXT, region TEXT, net_effect INTEGER)',
    sampleTables: 'id | name | region | net_effect',
    expectedDesc: 'region | total_effect',
    tpl: 'CREATE VIEW v_top_facilities AS\nSELECT region, SUM(net_effect) AS total_effect\nFROM facilities\nWHERE region IN (\'North\', \'West\')\nGROUP BY region\nHAVING SUM(net_effect) > 80000;\n',
    mode: 'script', ordered: true,
    datasets: [
      "CREATE TABLE facilities (id INTEGER PRIMARY KEY, name TEXT, region TEXT, net_effect INTEGER); INSERT INTO facilities VALUES (1,'HubA','North',50000),(2,'HubB','North',40000),(3,'HubC','West',60000),(4,'HubD','South',95000);",
      "CREATE TABLE facilities (id INTEGER PRIMARY KEY, name TEXT, region TEXT, net_effect INTEGER); INSERT INTO facilities VALUES (1,'X1','West',85000),(2,'X2','North',20000);",
      "CREATE TABLE facilities (id INTEGER PRIMARY KEY, name TEXT, region TEXT, net_effect INTEGER); INSERT INTO facilities VALUES (1,'Y1','North',45000),(2,'Y2','North',45000),(3,'Y3','West',82000);",
      "CREATE TABLE facilities (id INTEGER PRIMARY KEY, name TEXT, region TEXT, net_effect INTEGER); INSERT INTO facilities VALUES (1,'Z1','East',90000),(2,'Z2','West',81000);",
      "CREATE TABLE facilities (id INTEGER PRIMARY KEY, name TEXT, region TEXT, net_effect INTEGER); INSERT INTO facilities VALUES (1,'P1','North',99000);",
      "CREATE TABLE facilities (id INTEGER PRIMARY KEY, name TEXT, region TEXT, net_effect INTEGER); INSERT INTO facilities VALUES (1,'Q1','West',50000),(2,'Q2','West',50000);"
    ],
    oracleSql: 'CREATE VIEW v_top_facilities AS SELECT region, SUM(net_effect) AS total_effect FROM facilities WHERE region IN (\'North\', \'West\') GROUP BY region HAVING SUM(net_effect) > 80000;',
    verifySql: 'SELECT region, total_effect FROM v_top_facilities ORDER BY region;'
  }
];

const SQL_L9 = [
  {
    id: 'sql9_s1_q1', level: 9, set: 1, title: 'Sensor String Formatting Query',
    topic: 'String Functions & Length Formatting',
    scenario: 'An IoT telemetry pipeline standardizes sensor codes by combining a 4-char lowercase prefix with the sensor name length.',
    task: 'Select id and LOWER(SUBSTR(sensor_name, 1, 4)) || LENGTH(sensor_name) AS sensor_code from sensor_readings ordered by id ASC.',
    schemaDesc: 'sensor_readings(id INTEGER PRIMARY KEY, sensor_name TEXT)',
    sampleTables: 'id | sensor_name',
    expectedDesc: 'id | sensor_code',
    tpl: 'SELECT id, LOWER(SUBSTR(sensor_name, 1, 4)) || LENGTH(sensor_name) AS sensor_code\nFROM sensor_readings\nORDER BY id ASC;\n',
    mode: 'select', ordered: true,
    datasets: [
      "CREATE TABLE sensor_readings (id INTEGER PRIMARY KEY, sensor_name TEXT); INSERT INTO sensor_readings VALUES (1,'ThermalAlpha'),(2,'Humidity'),(3,'Gas');",
      "CREATE TABLE sensor_readings (id INTEGER PRIMARY KEY, sensor_name TEXT); INSERT INTO sensor_readings VALUES (1,'Pressure'),(2,'Light');",
      "CREATE TABLE sensor_readings (id INTEGER PRIMARY KEY, sensor_name TEXT); INSERT INTO sensor_readings VALUES (1,'CO2Sensor');",
      "CREATE TABLE sensor_readings (id INTEGER PRIMARY KEY, sensor_name TEXT); INSERT INTO sensor_readings VALUES (1,'Motion'),(2,'Sonar');",
      "CREATE TABLE sensor_readings (id INTEGER PRIMARY KEY, sensor_name TEXT); INSERT INTO sensor_readings VALUES (1,'VoltMeter');",
      "CREATE TABLE sensor_readings (id INTEGER PRIMARY KEY, sensor_name TEXT); INSERT INTO sensor_readings VALUES (1,'Temp01'),(2,'Flow');"
    ],
    oracleSql: 'SELECT id, LOWER(SUBSTR(sensor_name, 1, 4)) || LENGTH(sensor_name) AS sensor_code FROM sensor_readings ORDER BY id ASC;'
  }
];

const SQL_LEVEL_DEFS = [
  {
    cat: 'sql1', level: 1, name: 'Level 1', title: 'Database Programming – Level 1',
    topic: '1. Data Types, DDL & DML Commands · 2. Constraints – Primary Key · 3. Clauses – FROM, WHERE, DISTINCT',
    prereqText: 'None', qs: SQL_L1
  },
  {
    cat: 'sql2', level: 2, name: 'Level 2', title: 'Database Programming – Level 2',
    topic: 'Constraints (NOT NULL, UNIQUE, PK, FK, CHECK, DEFAULT), Operators (+,-,*,/,%, =,<>,!=,>,<,>=,<=), BETWEEN, IN, LIKE, IS NULL/NOT NULL, AND/OR/NOT, LIMIT, Wildcards, Aliases (AS), CASE, ORDER BY',
    prereqText: 'Database Programming Level 1', qs: SQL_L2
  },
  {
    cat: 'sql3', level: 3, name: 'Level 3', title: 'Database Programming – Level 3',
    topic: '1. Aggregation Functions (COUNT, SUM, AVG, MIN, MAX) · 2. GROUP BY Clause · 3. HAVING Clause',
    prereqText: 'Database Programming Level 2', qs: SQL_L3
  },
  {
    cat: 'sql4', level: 4, name: 'Level 4', title: 'Database Programming – Level 4',
    topic: 'JOIN Operations (INNER, LEFT, RIGHT, FULL OUTER, SELF, Multi-Table, CROSS JOIN)',
    prereqText: 'Database Programming Level 3', qs: SQL_L4
  },
  {
    id: 'sql5', cat: 'sql5', level: 5, name: 'Level 5', title: 'Database Programming – Level 5',
    topic: '1. String Functions · 2. Subqueries (Scalar, IN, Correlated, EXISTS/NOT EXISTS) · 3. Views and Indexes',
    prereqText: 'Database Programming Level 4', qs: SQL_L5
  },
  {
    cat: 'sql6', level: 6, name: 'Level 6', title: 'Database Programming – Level 6',
    topic: '1. Functions · 2. Stored Procedures & Triggers · 3. Exception Handling',
    dialectNote: 'Executes in isolated SQLite 3.50.4 (node:sqlite): supports built-in & custom SQL scalar functions (CALC_DISCOUNT, SAFE_DIV, MASK_EMAIL, GRADE_LABEL), event-driven CREATE TRIGGER routine automation, RAISE(ABORT, ...) exception handling, and ON CONFLICT recovery. Vendor-specific PL/SQL or MySQL standalone CREATE PROCEDURE blocks are not supported in SQLite.',
    prereqText: 'Database Programming Level 5', qs: SQL_L6
  },
  {
    cat: 'sql7', level: 7, name: 'Level 7', title: 'Database Programming – Level 7',
    topic: '1. Optimization Techniques · 2. Normalization (1NF, 2NF, 3NF) · 3. Locking & Transactions',
    prereqText: 'Database Programming Level 6', qs: SQL_L7
  },
  {
    cat: 'sql8', level: 8, name: 'Level 8', title: 'Database Programming – Level 8',
    topic: '1. Views & Composite Indexes · 2. IN & HAVING Multi-Column Filtering',
    prereqText: 'Database Programming Level 7', qs: SQL_L8
  },
  {
    cat: 'sql9', level: 9, name: 'Level 9', title: 'Database Programming – Level 9',
    topic: '1. String Formatting & Telemetry Expressions',
    prereqText: 'Database Programming Level 8', qs: SQL_L9
  }
];

module.exports = { SQL_LEVEL_DEFS };

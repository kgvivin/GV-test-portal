const { DatabaseSync } = require('node:sqlite');
const { validateStudentSql, splitTopLevelSql, normalizeRows } = require('./sql-backend');
const { saveSubmittedProgram } = require('./code-library-backend');
const { getAuthSession } = require('./auth-backend');
const db = require('./central-db');

const SQL_L1_SET1_DATA = {
  course: 'SQL',
  levels: [
    {
      level: 1,
      title: 'SQL Level 1',
      subtitle: 'DDL, DML & DQL Query Mastery',
      active: true,
      sets: [
        {
          setNumber: 1,
          title: 'Set 1 – DDL, DML & DQL Assessment',
          active: true,
          maxMarks: 100,
          passingMarks: 100,
          marksPerQuestion: 10,
          sections: [
            {
              id: 'sec1',
              number: 1,
              title: 'Section 1 – DDL Commands',
              shortTitle: 'Section 1',
              maxMarks: 20,
              description: 'CREATE DATABASE, CREATE TABLE, ALTER TABLE (ADD, MODIFY, RENAME COLUMN), DESCRIBE & SELECT.',
              questionIds: ['sql_l1_s1_q1', 'sql_l1_s1_q2']
            },
            {
              id: 'sec2',
              number: 2,
              title: 'Section 2 – DML Commands',
              shortTitle: 'Section 2',
              maxMarks: 40,
              description: 'INSERT, UPDATE, DELETE and combined DML operations across Student, Employee, Patient & Email_Account.',
              questionIds: ['sql_l1_s1_q3', 'sql_l1_s1_q4', 'sql_l1_s1_q5', 'sql_l1_s1_q6']
            },
            {
              id: 'sec3',
              number: 3,
              title: 'Section 3 – DQL / Query Commands',
              shortTitle: 'Section 3',
              maxMarks: 40,
              description: 'SELECT, WHERE, ORDER BY, DISTINCT, GROUP BY, HAVING & Aggregate Functions (COUNT, SUM, AVG, MIN, MAX).',
              questionIds: ['sql_l1_s1_q7', 'sql_l1_s1_q8', 'sql_l1_s1_q9', 'sql_l1_s1_q10']
            }
          ]
        },
        { setNumber: 2, title: 'Set 2 – Foreign Keys & Joins (Coming Soon)', active: false, maxMarks: 100, sections: [] },
        { setNumber: 3, title: 'Set 3 – Constraints & Normalization (Coming Soon)', active: false, maxMarks: 100, sections: [] },
        { setNumber: 4, title: 'Set 4 – Subqueries & Views (Coming Soon)', active: false, maxMarks: 100, sections: [] },
        { setNumber: 5, title: 'Set 5 – Transactions & Indexing (Coming Soon)', active: false, maxMarks: 100, sections: [] }
      ]
    }
  ]
};

const PATIENT_SCHEMA = [
  { name: 'Patient_ID', type: 'INT', constraints: 'PRIMARY KEY' },
  { name: 'Patient_Name', type: 'VARCHAR(50)', constraints: 'NOT NULL' },
  { name: 'Age', type: 'INT', constraints: '' },
  { name: 'Gender', type: 'VARCHAR(10)', constraints: '' },
  { name: 'Disease', type: 'VARCHAR(50)', constraints: '' },
  { name: 'Email_ID', type: 'VARCHAR(100)', constraints: 'UNIQUE' },
  { name: 'Doctor_Name', type: 'VARCHAR(50)', constraints: '' },
  { name: 'Admission_Date', type: 'DATE', constraints: '' }
];

const PATIENT_SAMPLE_ROWS = [
  [1, 'Ravi', 45, 'Male', 'Fever', 'ravi@gmail.com', 'Dr.Kumar', '2026-01-10'],
  [2, 'Priya', 30, 'Female', 'Diabetes', 'priya@gmail.com', 'Dr.Raj', '2026-01-12'],
  [3, 'Karthik', 25, 'Male', 'Cold', 'karthik@gmail.com', 'Dr.Kumar', '2026-01-15']
];

const STUDENT_SCHEMA = [
  { name: 'Student_ID', type: 'INT', constraints: 'PRIMARY KEY' },
  { name: 'Student_Name', type: 'VARCHAR(50)', constraints: 'NOT NULL' },
  { name: 'Age', type: 'INT', constraints: '' },
  { name: 'Department', type: 'VARCHAR(30)', constraints: '' },
  { name: 'Email_ID', type: 'VARCHAR(100)', constraints: 'UNIQUE' },
  { name: 'Admission_Date', type: 'DATE', constraints: '' }
];

const EMPLOYEE_SCHEMA = [
  { name: 'Employee_ID', type: 'INT', constraints: 'PRIMARY KEY' },
  { name: 'Employee_Name', type: 'VARCHAR(50)', constraints: 'NOT NULL' },
  { name: 'Department', type: 'VARCHAR(30)', constraints: '' },
  { name: 'Salary', type: 'DECIMAL(10,2)', constraints: '' },
  { name: 'Email_ID', type: 'VARCHAR(100)', constraints: 'UNIQUE' },
  { name: 'Joining_Date', type: 'DATE', constraints: '' }
];

const EMAIL_SCHEMA = [
  { name: 'Email_ID', type: 'INT', constraints: 'PRIMARY KEY' },
  { name: 'User_Name', type: 'VARCHAR(50)', constraints: 'NOT NULL' },
  { name: 'Email_Address', type: 'VARCHAR(100)', constraints: 'UNIQUE' },
  { name: 'Domain', type: 'VARCHAR(50)', constraints: '' },
  { name: 'Status', type: 'VARCHAR(20)', constraints: "DEFAULT 'Active'" },
  { name: 'Created_Date', type: 'DATE', constraints: '' }
];

const PATIENT_SEED_OPEN = `
CREATE TABLE Patient (
  Patient_ID INT PRIMARY KEY,
  Patient_Name VARCHAR(50) NOT NULL,
  Age INT,
  Gender VARCHAR(10),
  Disease VARCHAR(50),
  Email_ID VARCHAR(100) UNIQUE,
  Doctor_Name VARCHAR(50),
  Admission_Date DATE
);
INSERT INTO Patient VALUES
(1, 'Ravi', 45, 'Male', 'Fever', 'ravi@gmail.com', 'Dr.Kumar', '2026-01-10'),
(2, 'Priya', 30, 'Female', 'Diabetes', 'priya@gmail.com', 'Dr.Raj', '2026-01-12'),
(3, 'Karthik', 25, 'Male', 'Cold', 'karthik@gmail.com', 'Dr.Kumar', '2026-01-15');
`;

const PATIENT_SEED_HIDDEN = `
CREATE TABLE Patient (
  Patient_ID INT PRIMARY KEY,
  Patient_Name VARCHAR(50) NOT NULL,
  Age INT,
  Gender VARCHAR(10),
  Disease VARCHAR(50),
  Email_ID VARCHAR(100) UNIQUE,
  Doctor_Name VARCHAR(50),
  Admission_Date DATE
);
INSERT INTO Patient VALUES
(1, 'Meena', 38, 'Female', 'Fever', 'meena@gmail.com', 'Dr.Kumar', '2026-02-01'),
(2, 'Surya', 52, 'Male', 'Asthma', 'surya@gmail.com', 'Dr.Raj', '2026-02-04'),
(3, 'Divya', 22, 'Female', 'Cold', 'divya@gmail.com', 'Dr.Kumar', '2026-02-06');
`;

const STUDENT_SEED_EMPTY = `
CREATE TABLE Student (
  Student_ID INT PRIMARY KEY,
  Student_Name VARCHAR(50) NOT NULL,
  Age INT,
  Department VARCHAR(30),
  Email_ID VARCHAR(100) UNIQUE,
  Admission_Date DATE
);
`;

const STUDENT_SEED_OPEN = STUDENT_SEED_EMPTY + `
INSERT INTO Student VALUES
(101, 'Asha', 20, 'CSE', 'asha@gmail.com', '2025-07-10'),
(102, 'Bala', 19, 'ECE', 'bala@gmail.com', '2025-07-12'),
(103, 'Chitra', 21, 'CSE', 'chitra@gmail.com', '2025-07-14'),
(104, 'Dinesh', 22, 'IT', 'dinesh@gmail.com', '2025-07-16'),
(105, 'Esha', 18, 'CSE', 'esha@gmail.com', '2025-07-18');
`;

const STUDENT_SEED_HIDDEN = STUDENT_SEED_EMPTY + `
INSERT INTO Student VALUES
(201, 'Kiran', 22, 'CSE', 'kiran@gmail.com', '2025-08-01'),
(202, 'Neha', 19, 'CSE', 'neha@gmail.com', '2025-08-02'),
(203, 'Tarun', 20, 'ECE', 'tarun@gmail.com', '2025-08-03'),
(204, 'Varun', 21, 'CSE', 'varun@gmail.com', '2025-08-04');
`;

const EMPLOYEE_SEED_OPEN = `
CREATE TABLE Employee (
  Employee_ID INT PRIMARY KEY,
  Employee_Name VARCHAR(50) NOT NULL,
  Department VARCHAR(30),
  Salary DECIMAL(10,2),
  Email_ID VARCHAR(100) UNIQUE,
  Joining_Date DATE
);
INSERT INTO Employee VALUES
(101, 'Arun', 'Engineering', 65000.00, 'arun@company.com', '2024-03-01'),
(102, 'Bala', 'HR', 42000.00, 'bala@company.com', '2024-04-15'),
(103, 'Chitra', 'Engineering', 78000.00, 'chitra@company.com', '2024-05-20'),
(104, 'Divya', 'Sales', 48000.00, 'divya@company.com', '2024-06-10'),
(105, 'Eshan', 'Sales', 53000.00, 'eshan@company.com', '2024-07-05');
`;

const EMPLOYEE_SEED_HIDDEN = `
CREATE TABLE Employee (
  Employee_ID INT PRIMARY KEY,
  Employee_Name VARCHAR(50) NOT NULL,
  Department VARCHAR(30),
  Salary DECIMAL(10,2),
  Email_ID VARCHAR(100) UNIQUE,
  Joining_Date DATE
);
INSERT INTO Employee VALUES
(201, 'Gita', 'Finance', 70000.00, 'gita@company.com', '2024-01-10'),
(202, 'Hari', 'Finance', 82000.00, 'hari@company.com', '2024-02-12'),
(203, 'Indu', 'HR', 46000.00, 'indu@company.com', '2024-03-14'),
(204, 'Jaya', 'Engineering', 91000.00, 'jaya@company.com', '2024-04-18'),
(205, 'Kamal', 'Engineering', 64000.00, 'kamal@company.com', '2024-05-22');
`;

const EMAIL_SEED_OPEN = `
CREATE TABLE Email_Account (
  Email_ID INT PRIMARY KEY,
  User_Name VARCHAR(50) NOT NULL,
  Email_Address VARCHAR(100) UNIQUE,
  Domain VARCHAR(50),
  Status VARCHAR(20) DEFAULT 'Active',
  Created_Date DATE
);
INSERT INTO Email_Account VALUES
(1, 'Ravi', 'ravi@gmail.com', 'gmail.com', 'Active', '2025-01-05'),
(2, 'Priya', 'priya@wsportal.org', 'wsportal.org', 'Active', '2025-02-11'),
(3, 'Karthik', 'karthik@yahoo.com', 'yahoo.com', 'Inactive', '2025-03-18');
`;

const EMAIL_SEED_HIDDEN = `
CREATE TABLE Email_Account (
  Email_ID INT PRIMARY KEY,
  User_Name VARCHAR(50) NOT NULL,
  Email_Address VARCHAR(100) UNIQUE,
  Domain VARCHAR(50),
  Status VARCHAR(20) DEFAULT 'Active',
  Created_Date DATE
);
INSERT INTO Email_Account VALUES
(1, 'Asha', 'asha@gmail.com', 'gmail.com', 'Active', '2025-04-01'),
(2, 'Bala', 'bala@wsportal.org', 'wsportal.org', 'Active', '2025-04-05'),
(3, 'Chitra', 'chitra@yahoo.com', 'yahoo.com', 'Inactive', '2025-04-09');
`;

const QUESTIONS = [
  // ================= SECTION 1 – DDL COMMANDS (2 Questions = 20 Marks) =================
  {
    id: 'sql_l1_s1_q1',
    level: 1,
    set: 1,
    sectionId: 'sec1',
    sectionNumber: 1,
    sectionTitle: 'Section 1 – DDL Commands',
    questionNumber: 1,
    marks: 10,
    title: 'Hospital Database Creation',
    scenario: 'A hospital wants to create a complete Patient Management database from scratch, populate initial patient records, inspect the table schema, and view all stored patients.',
    tableName: 'Patient',
    tableSchema: PATIENT_SCHEMA,
    sampleRecords: { columns: ['Patient_ID', 'Patient_Name', 'Age', 'Gender', 'Disease', 'Email_ID', 'Doctor_Name', 'Admission_Date'], rows: PATIENT_SAMPLE_ROWS },
    conditions: [
      'Optionally run CREATE DATABASE HospitalDB; USE HospitalDB; before creating the table.',
      'Patient_ID must be INT PRIMARY KEY.',
      'Patient_Name must be VARCHAR(50) NOT NULL.',
      'Email_ID must be VARCHAR(100) UNIQUE.',
      'Include Age (INT), Gender (VARCHAR(10)), Disease (VARCHAR(50)), Doctor_Name (VARCHAR(50)), and Admission_Date (DATE).',
      'Insert at least 3 patient records, run DESCRIBE Patient, and run SELECT * FROM Patient.'
    ],
    expectedTask: 'Create the Patient table with all constraints, insert at least 3 patient records, display its structure with DESCRIBE Patient, and select all records.',
    commands: ['CREATE DATABASE', 'USE', 'CREATE TABLE', 'INSERT', 'DESCRIBE', 'SELECT'],
    openTestDesc: 'Validates Patient table schema (PK, NOT NULL, UNIQUE), at least 3 inserted patient records, and SELECT output.',
    tpl: 'CREATE DATABASE HospitalDB;\nUSE HospitalDB;\nCREATE TABLE Patient (\n  \n);\n',
    openSetupSql: '',
    hiddenSetupSql: '',
    evaluate(mdb, isHidden, modCols, ctx) {
      const cols = mdb.prepare("PRAGMA table_info('Patient')").all();
      if (!cols.length) return { passed: false, message: 'Table Patient was not created.' };
      const byName = Object.fromEntries(cols.map(c => [String(c.name).toLowerCase(), c]));
      const reqCols = ['patient_id', 'patient_name', 'age', 'gender', 'disease', 'email_id', 'doctor_name', 'admission_date'];
      for (const rc of reqCols) {
        if (!byName[rc]) return { passed: false, message: `Missing column "${rc}" in Patient table.` };
      }
      if (Number(byName.patient_id.pk) !== 1) return { passed: false, message: 'Patient_ID must be PRIMARY KEY.' };
      if (Number(byName.patient_name.notnull) !== 1) return { passed: false, message: 'Patient_Name must have NOT NULL constraint.' };
      const idxs = mdb.prepare("PRAGMA index_list('Patient')").all();
      let emailUnique = false;
      for (const ix of idxs) {
        if (Number(ix.unique) === 1) {
          const ic = mdb.prepare(`PRAGMA index_info('${String(ix.name).replace(/'/g, "''")}')`).all();
          if (ic.length === 1 && String(ic[0].name).toLowerCase() === 'email_id') emailUnique = true;
        }
      }
      if (!emailUnique) return { passed: false, message: 'Email_ID must have UNIQUE constraint.' };

      const cntRow = mdb.prepare('SELECT COUNT(*) AS c FROM Patient').get();
      if (!cntRow || cntRow.c < 3) return { passed: false, message: `Insert at least 3 patient records (currently ${cntRow ? cntRow.c : 0}).` };

      if (isHidden) {
        // Hidden constraint enforcement checks
        let pkBlocked = false;
        const firstRow = mdb.prepare('SELECT Patient_ID, Email_ID FROM Patient LIMIT 1').get();
        try {
          mdb.exec(`INSERT INTO Patient (Patient_ID, Patient_Name, Age, Gender, Disease, Email_ID, Doctor_Name, Admission_Date) VALUES (${Number(firstRow.Patient_ID)}, 'TestDup', 29, 'Male', 'Check', 'dup_pk_probe@test.com', 'Dr.Test', '2026-03-01');`);
        } catch (_) { pkBlocked = true; }
        if (!pkBlocked) return { passed: false, message: 'Hidden check failed: duplicate Patient_ID was not rejected by PRIMARY KEY.' };

        let nnBlocked = false;
        try {
          mdb.exec("INSERT INTO Patient (Patient_ID, Patient_Name, Age, Gender, Disease, Email_ID, Doctor_Name, Admission_Date) VALUES (9991, NULL, 29, 'Male', 'Check', 'nn_probe@test.com', 'Dr.Test', '2026-03-01');");
        } catch (_) { nnBlocked = true; }
        if (!nnBlocked) return { passed: false, message: 'Hidden check failed: NULL Patient_Name was not rejected by NOT NULL.' };

        let uqBlocked = false;
        try {
          mdb.exec(`INSERT INTO Patient (Patient_ID, Patient_Name, Age, Gender, Disease, Email_ID, Doctor_Name, Admission_Date) VALUES (9992, 'DupEmail', 29, 'Male', 'Check', '${String(firstRow.Email_ID).replace(/'/g, "''")}', 'Dr.Test', '2026-03-01');`);
        } catch (_) { uqBlocked = true; }
        if (!uqBlocked) return { passed: false, message: 'Hidden check failed: duplicate Email_ID was not rejected by UNIQUE.' };
      }
      const norm = normalizeRows(mdb.prepare('SELECT * FROM Patient ORDER BY Patient_ID').all());
      return { passed: true, columns: norm.columns, rows: norm.rows, message: isHidden ? 'Hidden Patient constraints & records verified.' : 'Patient database created and verified with multi-line output.' };
    }
  },
  {
    id: 'sql_l1_s1_q2',
    level: 1,
    set: 1,
    sectionId: 'sec1',
    sectionNumber: 1,
    sectionTitle: 'Section 1 – DDL Commands',
    questionNumber: 2,
    marks: 10,
    title: 'Employee Database Modification',
    scenario: 'A company already has an Employee table and needs to expand its structure, widen the name column, rename the department column, update an employee record, and inspect both schema and rows.',
    tableName: 'Employee',
    tableSchema: EMPLOYEE_SCHEMA,
    conditions: [
      'Add a new column Bonus DECIMAL(10,2) using ALTER TABLE Employee ADD COLUMN Bonus DECIMAL(10,2).',
      'Modify Employee_Name datatype to VARCHAR(100) using ALTER TABLE Employee MODIFY COLUMN Employee_Name VARCHAR(100).',
      'Rename Department to Dept_Name using ALTER TABLE Employee RENAME COLUMN Department TO Dept_Name.',
      'Update Employee_ID = 101 to set Bonus = 5000.00 (or update employee details).',
      'Display updated schema with DESCRIBE Employee and updated rows with SELECT * FROM Employee.'
    ],
    expectedTask: 'Alter the Employee table structure (ADD, MODIFY, RENAME COLUMN), update employee details, and display DESCRIBE Employee and SELECT * FROM Employee.',
    commands: ['ALTER TABLE', 'ADD', 'MODIFY COLUMN', 'RENAME COLUMN', 'UPDATE', 'DESCRIBE', 'SELECT'],
    openTestDesc: 'Validates Dept_Name rename, Bonus column addition, Employee_Name VARCHAR(100) modification, and updated employee data.',
    tpl: 'ALTER TABLE Employee ADD COLUMN Bonus DECIMAL(10,2);\n',
    openSetupSql: EMPLOYEE_SEED_OPEN,
    hiddenSetupSql: EMPLOYEE_SEED_HIDDEN,
    evaluate(mdb, isHidden, modCols) {
      const cols = mdb.prepare("PRAGMA table_info('Employee')").all();
      const byName = Object.fromEntries(cols.map(c => [String(c.name).toLowerCase(), c]));
      if (byName.department) return { passed: false, message: 'Column "Department" still exists; rename it to "Dept_Name".' };
      if (!byName.dept_name) return { passed: false, message: 'Missing renamed column "Dept_Name".' };
      if (!byName.bonus) return { passed: false, message: 'Missing added column "Bonus".' };
      const nameType = (modCols && modCols['employee.employee_name']) || String((byName.employee_name && byName.employee_name.type) || '');
      if (!/VARCHAR\s*\(\s*100\s*\)/i.test(nameType)) {
        return { passed: false, message: `Column "Employee_Name" type is "${nameType || 'unchanged'}"; modify it to VARCHAR(100).` };
      }
      const updated = mdb.prepare('SELECT COUNT(*) AS c FROM Employee WHERE Bonus IS NOT NULL').get();
      if (!updated || updated.c < 1) {
        return { passed: false, message: 'Update at least one employee Bonus value using UPDATE Employee SET Bonus = ...' };
      }
      const norm = normalizeRows(mdb.prepare('SELECT * FROM Employee ORDER BY Employee_ID').all());
      return { passed: true, columns: norm.columns, rows: norm.rows, message: isHidden ? 'Hidden Employee schema & updates verified.' : 'Employee table structure and records updated successfully.' };
    }
  },

  // ================= SECTION 2 – DML COMMANDS (4 Questions = 40 Marks) =================
  {
    id: 'sql_l1_s1_q3',
    level: 1,
    set: 1,
    sectionId: 'sec2',
    sectionNumber: 2,
    sectionTitle: 'Section 2 – DML Commands',
    questionNumber: 1,
    marks: 10,
    title: 'INSERT – Student Records',
    scenario: 'The academic office has created the Student table and needs you to insert multiple new student records across different departments and verify the inserted rows.',
    tableName: 'Student',
    tableSchema: STUDENT_SCHEMA,
    conditions: [
      'Insert at least 3 student records into Student.',
      'Use unique Student_ID values and unique Email_ID values.',
      'Include at least 2 distinct Departments (e.g., CSE, ECE, IT).',
      'Display the inserted records using SELECT * FROM Student.'
    ],
    expectedTask: 'Write INSERT statements for at least 3 students across 2+ departments and verify with SELECT.',
    commands: ['INSERT', 'SELECT'],
    openTestDesc: 'Validates at least 3 inserted Student records across 2+ distinct departments with valid unique emails.',
    tpl: "INSERT INTO Student (Student_ID, Student_Name, Age, Department, Email_ID, Admission_Date) VALUES\n  \n;\nSELECT * FROM Student;",
    openSetupSql: STUDENT_SEED_EMPTY,
    hiddenSetupSql: STUDENT_SEED_EMPTY,
    evaluate(mdb, isHidden) {
      const cnt = mdb.prepare('SELECT COUNT(*) AS c FROM Student').get();
      if (!cnt || cnt.c < 3) return { passed: false, message: `Expected at least 3 student rows, found ${cnt ? cnt.c : 0}.` };
      const depts = mdb.prepare("SELECT COUNT(DISTINCT Department) AS d FROM Student WHERE Department IS NOT NULL AND TRIM(Department) <> ''").get();
      if (!depts || depts.d < 2) return { passed: false, message: 'Insert students from at least 2 different departments.' };
      const norm = normalizeRows(mdb.prepare('SELECT Student_ID, Student_Name, Age, Department, Email_ID FROM Student ORDER BY Student_ID').all());
      return { passed: true, columns: norm.columns, rows: norm.rows, message: isHidden ? 'Hidden INSERT verification passed.' : `${cnt.c} student records verified.` };
    }
  },
  {
    id: 'sql_l1_s1_q4',
    level: 1,
    set: 1,
    sectionId: 'sec2',
    sectionNumber: 2,
    sectionTitle: 'Section 2 – DML Commands',
    questionNumber: 2,
    marks: 10,
    title: 'UPDATE – Employee Salary, Department & Email',
    scenario: 'Annual appraisal and internal transfers have been approved. Update employee salaries, department assignments, and company email addresses based on Employee_ID / Department conditions.',
    tableName: 'Employee',
    tableSchema: EMPLOYEE_SCHEMA,
    conditions: [
      'Increase Salary by 10% (or set a higher salary) for employees in the HR or Finance department.',
      'Update Employee_ID = 102 (or 202) Department to Operations.',
      'Update that employee Email_ID to a new unique @company.com email address.',
      'Verify the updated table using SELECT * FROM Employee.'
    ],
    expectedTask: 'Write UPDATE statement(s) with WHERE conditions to update salary, department, and email, then SELECT the updated rows.',
    commands: ['UPDATE', 'WHERE', 'SELECT'],
    openTestDesc: 'Validates salary increase, department change to Operations, and updated Email_ID.',
    tpl: "UPDATE Employee SET Salary = Salary * 1.10 WHERE Department IN ('HR', 'Finance');\n",
    openSetupSql: EMPLOYEE_SEED_OPEN,
    hiddenSetupSql: EMPLOYEE_SEED_HIDDEN,
    evaluate(mdb, isHidden) {
      const targetId = isHidden ? 202 : 102;
      const row = mdb.prepare(`SELECT Employee_ID, Department, Salary, Email_ID FROM Employee WHERE Employee_ID = ${targetId}`).get();
      if (!row) return { passed: false, message: `Employee_ID ${targetId} should still exist.` };
      if (String(row.Department).toLowerCase() !== 'operations') {
        return { passed: false, message: `Update Employee_ID = ${targetId} Department to 'Operations'.` };
      }
      const origEmail = isHidden ? 'hari@company.com' : 'bala@company.com';
      if (String(row.Email_ID).toLowerCase() === origEmail) {
        return { passed: false, message: `Update Employee_ID = ${targetId} Email_ID to a new email address.` };
      }
      const origSal = isHidden ? 82000 : 42000;
      if (Number(row.Salary) <= origSal) {
        return { passed: false, message: `Increase Salary for Employee_ID = ${targetId}.` };
      }
      const norm = normalizeRows(mdb.prepare('SELECT Employee_ID, Employee_Name, Department, Salary, Email_ID FROM Employee ORDER BY Employee_ID').all());
      return { passed: true, columns: norm.columns, rows: norm.rows, message: isHidden ? 'Hidden UPDATE verification passed.' : 'Employee details updated and verified.' };
    }
  },
  {
    id: 'sql_l1_s1_q5',
    level: 1,
    set: 1,
    sectionId: 'sec2',
    sectionNumber: 2,
    sectionTitle: 'Section 2 – DML Commands',
    questionNumber: 3,
    marks: 10,
    title: 'DELETE – Remove Selected Patient Records',
    scenario: 'Discharged patients with mild Cold symptoms must be removed from the active Patient queue without deleting any other patient records.',
    tableName: 'Patient',
    tableSchema: PATIENT_SCHEMA,
    sampleRecords: { columns: ['Patient_ID', 'Patient_Name', 'Age', 'Gender', 'Disease', 'Email_ID', 'Doctor_Name', 'Admission_Date'], rows: PATIENT_SAMPLE_ROWS },
    conditions: [
      "Delete patient record(s) where Disease = 'Cold' (or Patient_ID = 3).",
      'Keep all remaining patients (Ravi / Priya in open dataset) untouched.',
      'Display remaining records with SELECT * FROM Patient.'
    ],
    expectedTask: 'Write a DELETE statement with a WHERE clause and verify the remaining patients with SELECT.',
    commands: ['DELETE', 'WHERE', 'SELECT'],
    openTestDesc: 'Validates Disease = Cold record is deleted while the other 2 patient records remain intact.',
    tpl: "DELETE FROM Patient WHERE Disease = 'Cold';\nSELECT * FROM Patient;",
    openSetupSql: PATIENT_SEED_OPEN,
    hiddenSetupSql: PATIENT_SEED_HIDDEN,
    evaluate(mdb, isHidden) {
      const cold = mdb.prepare("SELECT COUNT(*) AS c FROM Patient WHERE Disease = 'Cold'").get();
      if (cold && cold.c > 0) return { passed: false, message: "Patient(s) with Disease = 'Cold' were not deleted." };
      const rem = mdb.prepare('SELECT COUNT(*) AS c FROM Patient').get();
      if (!rem || rem.c !== 2) return { passed: false, message: `Expected 2 remaining patient records, found ${rem ? rem.c : 0}.` };
      const norm = normalizeRows(mdb.prepare('SELECT Patient_ID, Patient_Name, Disease, Doctor_Name FROM Patient ORDER BY Patient_ID').all());
      return { passed: true, columns: norm.columns, rows: norm.rows, message: isHidden ? 'Hidden DELETE verification passed.' : 'Selected patient removed; other records preserved.' };
    }
  },
  {
    id: 'sql_l1_s1_q6',
    level: 1,
    set: 1,
    sectionId: 'sec2',
    sectionNumber: 2,
    sectionTitle: 'Section 2 – DML Commands',
    questionNumber: 4,
    marks: 10,
    title: 'Combined DML – Email_Account Table',
    scenario: 'IT Administration needs to onboard a new user email account, activate an existing account, and remove deprecated @yahoo.com accounts in one workflow.',
    tableName: 'Email_Account',
    tableSchema: EMAIL_SCHEMA,
    conditions: [
      'INSERT a new account with Email_ID = 4 and a unique Email_Address.',
      "UPDATE Email_ID = 2 Status to 'Suspended' (or update Domain/Status where Email_ID = 2).",
      'DELETE Email_ID = 3 (the Inactive @yahoo.com account).',
      'Display the final table contents with SELECT * FROM Email_Account.'
    ],
    expectedTask: 'Execute INSERT, UPDATE, and DELETE on Email_Account and SELECT the final table state.',
    commands: ['INSERT', 'UPDATE', 'DELETE', 'SELECT'],
    openTestDesc: 'Validates Email_ID 4 inserted, Email_ID 2 updated, and Email_ID 3 deleted.',
    tpl: "INSERT INTO Email_Account (Email_ID, User_Name, Email_Address, Domain, Status, Created_Date) VALUES (4, 'Deepa', 'deepa@wsportal.org', 'wsportal.org', 'Active', '2026-01-20');\n",
    openSetupSql: EMAIL_SEED_OPEN,
    hiddenSetupSql: EMAIL_SEED_HIDDEN,
    evaluate(mdb, isHidden) {
      const r3 = mdb.prepare('SELECT * FROM Email_Account WHERE Email_ID = 3').get();
      if (r3) return { passed: false, message: 'Email_ID = 3 must be deleted using DELETE.' };
      const r4 = mdb.prepare('SELECT * FROM Email_Account WHERE Email_ID = 4').get();
      if (!r4) return { passed: false, message: 'New account Email_ID = 4 must be inserted.' };
      const r2 = mdb.prepare('SELECT Status FROM Email_Account WHERE Email_ID = 2').get();
      if (!r2 || String(r2.Status) === 'Active') return { passed: false, message: 'Email_ID = 2 Status must be updated from Active.' };
      const norm = normalizeRows(mdb.prepare('SELECT Email_ID, User_Name, Email_Address, Status FROM Email_Account ORDER BY Email_ID').all());
      return { passed: true, columns: norm.columns, rows: norm.rows, message: isHidden ? 'Hidden combined DML verified.' : 'INSERT, UPDATE, and DELETE verified on Email_Account.' };
    }
  },

  // ================= SECTION 3 – DQL / QUERY COMMANDS (4 Questions = 40 Marks) =================
  {
    id: 'sql_l1_s1_q7',
    level: 1,
    set: 1,
    sectionId: 'sec3',
    sectionNumber: 3,
    sectionTitle: 'Section 3 – DQL / Query Commands',
    questionNumber: 1,
    marks: 10,
    title: 'SELECT and WHERE – Filter Students',
    scenario: 'The CSE coordinator wants a list of CSE students who are aged 20 or above for an upcoming hackathon.',
    tableName: 'Student',
    tableSchema: STUDENT_SCHEMA,
    conditions: [
      'Select columns: Student_ID, Student_Name, Age, Department.',
      "Filter rows where Department = 'CSE' AND Age >= 20.",
      'Order results by Student_ID ASC.'
    ],
    expectedTask: 'Write a SELECT query using WHERE and ORDER BY to retrieve matching CSE students.',
    commands: ['SELECT', 'FROM', 'WHERE', 'ORDER BY'],
    openTestDesc: 'Validates exact columns (Student_ID, Student_Name, Age, Department) and filtered rows.',
    tpl: 'SELECT Student_ID, Student_Name, Age, Department\nFROM Student\nWHERE ',
    openSetupSql: STUDENT_SEED_OPEN,
    hiddenSetupSql: STUDENT_SEED_HIDDEN,
    oracleSql: "SELECT Student_ID, Student_Name, Age, Department FROM Student WHERE Department = 'CSE' AND Age >= 20 ORDER BY Student_ID ASC;",
    mode: 'select'
  },
  {
    id: 'sql_l1_s1_q8',
    level: 1,
    set: 1,
    sectionId: 'sec3',
    sectionNumber: 3,
    sectionTitle: 'Section 3 – DQL / Query Commands',
    questionNumber: 2,
    marks: 10,
    title: 'ORDER BY and DISTINCT – Departments',
    scenario: 'HR needs an alphabetically sorted list of all unique departments present in the Employee table.',
    tableName: 'Employee',
    tableSchema: EMPLOYEE_SCHEMA,
    conditions: [
      'Select only unique values of Department using DISTINCT.',
      'Order the departments alphabetically (ORDER BY Department ASC).'
    ],
    expectedTask: 'Write a SELECT DISTINCT query ordered alphabetically.',
    commands: ['SELECT', 'DISTINCT', 'ORDER BY'],
    openTestDesc: 'Validates unique Department list sorted ascending.',
    tpl: 'SELECT DISTINCT Department\nFROM Employee\nORDER BY ',
    openSetupSql: EMPLOYEE_SEED_OPEN,
    hiddenSetupSql: EMPLOYEE_SEED_HIDDEN,
    oracleSql: 'SELECT DISTINCT Department FROM Employee ORDER BY Department ASC;',
    mode: 'select'
  },
  {
    id: 'sql_l1_s1_q9',
    level: 1,
    set: 1,
    sectionId: 'sec3',
    sectionNumber: 3,
    sectionTitle: 'Section 3 – DQL / Query Commands',
    questionNumber: 3,
    marks: 10,
    title: 'GROUP BY and HAVING – Department Count',
    scenario: 'Management wants to identify departments that have 2 or more employees along with each department headcount.',
    tableName: 'Employee',
    tableSchema: EMPLOYEE_SCHEMA,
    conditions: [
      'Select Department and COUNT(*) AS Emp_Count.',
      'Group rows by Department.',
      'Filter groups using HAVING COUNT(*) >= 2.',
      'Order by Department ASC.'
    ],
    expectedTask: 'Write a GROUP BY + HAVING query showing departments with at least 2 employees.',
    commands: ['SELECT', 'COUNT', 'GROUP BY', 'HAVING', 'ORDER BY'],
    openTestDesc: 'Validates grouped department counts filtered with HAVING COUNT(*) >= 2.',
    tpl: 'SELECT Department, COUNT(*) AS Emp_Count\nFROM Employee\nGROUP BY Department\nHAVING ',
    openSetupSql: EMPLOYEE_SEED_OPEN,
    hiddenSetupSql: EMPLOYEE_SEED_HIDDEN,
    oracleSql: 'SELECT Department, COUNT(*) AS Emp_Count FROM Employee GROUP BY Department HAVING COUNT(*) >= 2 ORDER BY Department ASC;',
    mode: 'select'
  },
  {
    id: 'sql_l1_s1_q10',
    level: 1,
    set: 1,
    sectionId: 'sec3',
    sectionNumber: 3,
    sectionTitle: 'Section 3 – DQL / Query Commands',
    questionNumber: 4,
    marks: 10,
    title: 'Aggregate Functions – Salary Summary',
    scenario: 'Finance needs an overall salary summary across all employees: headcount, total payroll, average salary, minimum salary, and maximum salary.',
    tableName: 'Employee',
    tableSchema: EMPLOYEE_SCHEMA,
    conditions: [
      'Compute COUNT(*) AS Total_Employees.',
      'Compute SUM(Salary) AS Total_Salary.',
      'Compute AVG(Salary) AS Avg_Salary.',
      'Compute MIN(Salary) AS Min_Salary and MAX(Salary) AS Max_Salary.'
    ],
    expectedTask: 'Write a single SELECT query returning all 5 aggregate metrics.',
    commands: ['COUNT', 'SUM', 'AVG', 'MIN', 'MAX'],
    openTestDesc: 'Validates exact 5 aggregate columns and computed values across Open and Hidden datasets.',
    tpl: 'SELECT COUNT(*) AS Total_Employees,\n       SUM(Salary) AS Total_Salary,\n       AVG(Salary) AS Avg_Salary,\n       MIN(Salary) AS Min_Salary,\n       MAX(Salary) AS Max_Salary\nFROM Employee;',
    openSetupSql: EMPLOYEE_SEED_OPEN,
    hiddenSetupSql: EMPLOYEE_SEED_HIDDEN,
    oracleSql: 'SELECT COUNT(*) AS Total_Employees, SUM(Salary) AS Total_Salary, AVG(Salary) AS Avg_Salary, MIN(Salary) AS Min_Salary, MAX(Salary) AS Max_Salary FROM Employee;',
    mode: 'select'
  }
];

const Q_MAP = new Map(QUESTIONS.map(q => [q.id, q]));

function compareTables(actCols, actRows, expCols, expRows) {
  if (!actCols || !expCols || actCols.length !== expCols.length) return false;
  if (!actRows || !expRows || actRows.length !== expRows.length) return false;
  for (let i = 0; i < expRows.length; i++) {
    for (let j = 0; j < expCols.length; j++) {
      const a = actRows[i][j] == null ? '' : String(actRows[i][j]);
      const e = expRows[i][j] == null ? '' : String(expRows[i][j]);
      if (a !== e) return false;
    }
  }
  return true;
}

function executeLabSql(q, setupSql, studentSql, isHidden) {
  const guardErr = validateStudentSql(studentSql);
  if (guardErr) return { ok: false, passed: false, err: guardErr, logs: [], columns: [], rows: [] };

  const mdb = new DatabaseSync(':memory:');
  const modCols = {};
  const logs = [];
  const tablesOut = [];
  try {
    mdb.exec('PRAGMA foreign_keys = ON;');
    if (setupSql && setupSql.trim()) mdb.exec(setupSql);

    const stmts = splitTopLevelSql(studentSql);
    if (!stmts.length) return { ok: false, passed: false, err: 'No executable SQL statement provided.', logs: [], columns: [], rows: [] };

    let lastSelect = null;
    for (const st of stmts) {
      const dbMatch = st.match(/^\s*CREATE\s+DATABASE\s+(?:IF\s+NOT\s+EXISTS\s+)?([`"\[]?[A-Za-z_][A-Za-z0-9_]*[`"\]]?)\s*$/i);
      if (dbMatch) {
        logs.push(`Database '${dbMatch[1].replace(/[`"\[\]]/g, '')}' created successfully.`);
        continue;
      }
      const useMatch = st.match(/^\s*USE\s+([`"\[]?[A-Za-z_][A-Za-z0-9_]*[`"\]]?)\s*$/i);
      if (useMatch) {
        logs.push(`Using database '${useMatch[1].replace(/[`"\[\]]/g, '')}'.`);
        continue;
      }
      const descMatch = st.match(/^\s*(?:DESCRIBE|DESC)\s+([`"\[]?[A-Za-z_][A-Za-z0-9_]*[`"\]]?)\s*$/i);
      if (descMatch) {
        const tbl = descMatch[1].replace(/[`"\[\]]/g, '');
        const info = mdb.prepare(`PRAGMA table_info('${tbl.replace(/'/g, "''")}')`).all();
        if (!info.length) throw new Error(`no such table: ${tbl}`);
        const dRows = info.map(c => [
          c.name,
          modCols[`${tbl.toLowerCase()}.${String(c.name).toLowerCase()}`] || c.type || '',
          c.notnull ? 'NO' : 'YES',
          c.pk ? 'PRI' : '',
          c.dflt_value == null ? 'NULL' : String(c.dflt_value)
        ]);
        const tblObj = { label: `DESCRIBE ${tbl}`, columns: ['Field', 'Type', 'Null', 'Key', 'Default'], rows: dRows };
        tablesOut.push(tblObj);
        lastSelect = tblObj;
        logs.push(`Table structure for '${tbl}' retrieved (${dRows.length} columns).`);
        continue;
      }
      const modMatch = st.match(/^\s*ALTER\s+TABLE\s+([`"\[]?[A-Za-z_][A-Za-z0-9_]*[`"\]]?)\s+MODIFY\s+(?:COLUMN\s+)?([`"\[]?[A-Za-z_][A-Za-z0-9_]*[`"\]]?)\s+(.+)$/is);
      if (modMatch) {
        const tbl = modMatch[1].replace(/[`"\[\]]/g, '');
        const col = modMatch[2].replace(/[`"\[\]]/g, '');
        const newType = modMatch[3].trim();
        const cols = mdb.prepare(`PRAGMA table_info('${tbl.replace(/'/g, "''")}')`).all();
        if (!cols.length) throw new Error(`no such table: ${tbl}`);
        if (!cols.some(c => String(c.name).toLowerCase() === col.toLowerCase())) {
          throw new Error(`no such column: ${col} in table ${tbl}`);
        }
        modCols[`${tbl.toLowerCase()}.${col.toLowerCase()}`] = newType;
        logs.push(`Table '${tbl}' column '${col}' modified to ${newType} successfully.`);
        continue;
      }
      const truncMatch = st.match(/^\s*TRUNCATE\s+TABLE\s+([`"\[]?[A-Za-z_][A-Za-z0-9_]*[`"\]]?)\s*$/i);
      if (truncMatch) {
        const tbl = truncMatch[1].replace(/[`"\[\]]/g, '');
        const r = mdb.prepare(`DELETE FROM "${tbl.replace(/"/g, '""')}"`).run();
        logs.push(`Table '${tbl}' truncated successfully (${r.changes} rows removed).`);
        continue;
      }

      if (/^\s*(SELECT|WITH|PRAGMA|EXPLAIN)\b/i.test(st)) {
        const prep = mdb.prepare(st);
        const norm = normalizeRows(prep.all());
        const tblObj = { label: 'SELECT Output', columns: norm.columns, rows: norm.rows };
        tablesOut.push(tblObj);
        lastSelect = tblObj;
        logs.push(`SELECT query returned ${norm.rows.length} row(s).`);
      } else {
        const resRun = mdb.prepare(st).run();
        const ch = Number(resRun && resRun.changes ? resRun.changes : 0);
        if (/^\s*CREATE\s+TABLE\b/i.test(st)) logs.push('Table created successfully.');
        else if (/^\s*ALTER\s+TABLE\b.*\bRENAME\s+COLUMN\b/i.test(st)) logs.push('Column renamed successfully.');
        else if (/^\s*ALTER\s+TABLE\b.*\bADD\b/i.test(st)) logs.push('Column added successfully.');
        else if (/^\s*ALTER\s+TABLE\b/i.test(st)) logs.push('Table structure updated successfully.');
        else if (/^\s*DROP\s+TABLE\b/i.test(st)) logs.push('Table dropped successfully.');
        else if (/^\s*INSERT\b/i.test(st)) logs.push(`${ch} row(s) inserted successfully.`);
        else if (/^\s*UPDATE\b/i.test(st)) logs.push(`${ch} row(s) updated successfully.`);
        else if (/^\s*DELETE\b/i.test(st)) logs.push(`${ch} row(s) deleted successfully.`);
        else logs.push('Statement executed successfully.');
      }
    }

    if (q.mode === 'select' && q.oracleSql) {
      if (!lastSelect) {
        return { ok: true, passed: false, err: 'Run a SELECT query returning the expected columns and rows.', message: 'No SELECT result returned.', logs, tablesOut, columns: [], rows: [] };
      }
      const odb = new DatabaseSync(':memory:');
      let expNorm = { columns: [], rows: [] };
      try {
        if (setupSql && setupSql.trim()) odb.exec(setupSql);
        expNorm = normalizeRows(odb.prepare(q.oracleSql).all());
      } finally {
        try { odb.close(); } catch (_) { }
      }
      const match = compareTables(lastSelect.columns, lastSelect.rows, expNorm.columns, expNorm.rows);
      return {
        ok: true,
        passed: match,
        err: match ? '' : `Result mismatch: expected ${expNorm.rows.length} row(s) with columns (${expNorm.columns.join(', ')}).`,
        message: match ? (isHidden ? 'Hidden DQL query verified.' : 'SELECT output matches expected results.') : 'SELECT output did not match expected rows/columns.',
        logs,
        tablesOut,
        columns: lastSelect.columns,
        rows: lastSelect.rows
      };
    }

    const ev = q.evaluate(mdb, isHidden, modCols, { logs, tablesOut });
    const showCols = (lastSelect && lastSelect.columns && lastSelect.columns.length) ? lastSelect.columns : (ev.columns || []);
    const showRows = (lastSelect && lastSelect.rows) ? lastSelect.rows : (ev.rows || []);
    return {
      ok: true,
      passed: !!ev.passed,
      err: ev.passed ? '' : ev.message,
      message: ev.message,
      logs,
      tablesOut,
      columns: showCols,
      rows: showRows
    };
  } catch (e) {
    return { ok: false, passed: false, err: String(e && e.message ? e.message : e), logs, tablesOut, columns: [], rows: [] };
  } finally {
    try { mdb.close(); } catch (_) { }
  }
}

function computeSet1Progress(savedSet) {
  const qSaved = (savedSet && savedSet.questions && typeof savedSet.questions === 'object') ? savedSet.questions : {};
  const set1 = SQL_L1_SET1_DATA.levels[0].sets[0];
  let totalScore = 0;
  let passedCount = 0;
  const sectionStats = {};
  for (const sec of set1.sections) {
    sectionStats[sec.id] = { id: sec.id, title: sec.title, score: 0, maxScore: sec.maxMarks, passedCount: 0, totalQuestions: sec.questionIds.length };
  }
  for (const q of QUESTIONS) {
    const rec = qSaved[q.id] || {};
    if (rec.passed) {
      passedCount++;
      totalScore += 10;
      if (sectionStats[q.sectionId]) {
        sectionStats[q.sectionId].passedCount++;
        sectionStats[q.sectionId].score += 10;
      }
    }
  }
  const totalQuestions = QUESTIONS.length;
  return {
    totalScore,
    maxScore: 100,
    passingMarks: 100,
    passedCount,
    failedCount: totalQuestions - passedCount,
    remainingQuestions: totalQuestions - passedCount,
    totalQuestions,
    passed: passedCount === totalQuestions && totalScore === 100,
    finished: !!(savedSet && savedSet.finished) || (passedCount === totalQuestions && totalScore === 100),
    sections: Object.values(sectionStats)
  };
}

function getPublicSqlLabLevel1(userProg) {
  const savedSet = (userProg && userProg.sqlLab && userProg.sqlLab.level1 && userProg.sqlLab.level1.set1) || {};
  const qSaved = (savedSet.questions && typeof savedSet.questions === 'object') ? savedSet.questions : {};
  const progress = computeSet1Progress(savedSet);
  const publicQuestions = QUESTIONS.map(q => {
    const rec = qSaved[q.id] || {};
    const passed = !!rec.passed;
    return {
      id: q.id,
      level: q.level,
      set: q.set,
      sectionId: q.sectionId,
      sectionNumber: q.sectionNumber,
      sectionTitle: q.sectionTitle,
      questionNumber: q.questionNumber,
      marks: q.marks,
      title: q.title,
      scenario: q.scenario,
      problem: q.scenario,
      tableName: q.tableName,
      tableSchema: q.tableSchema,
      sampleRecords: q.sampleRecords || null,
      conditions: q.conditions || [],
      expectedTask: q.expectedTask,
      commands: q.commands,
      openTestDesc: q.openTestDesc,
      tpl: q.tpl,
      savedCode: typeof rec.code === 'string' ? rec.code : null,
      passed,
      score: passed ? 10 : 0,
      openPassed: !!rec.openPassed,
      hiddenPassed: !!rec.hiddenPassed,
      submittedAt: rec.submittedAt || null
    };
  });
  return {
    course: SQL_L1_SET1_DATA.course,
    levels: SQL_L1_SET1_DATA.levels,
    level: 1,
    levelTitle: SQL_L1_SET1_DATA.levels[0].title,
    sets: SQL_L1_SET1_DATA.levels[0].sets,
    activeSet: 1,
    questions: publicQuestions,
    progress
  };
}

function readJsonBody(req, maxBytes = 64 * 1024) {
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

function buildExpandedSqlCurriculum(userProg) {
  const { SQL_LEVEL_DEFS } = require('./sql-questions');
  const sqlBackend = require('./sql-backend');
  const l1Set1 = getPublicSqlLabLevel1(userProg);

  const levelMetaSubtitles = {
    1: 'DDL, DML & DQL Query Mastery · 3 Unlocked Sets',
    2: 'Constraints, Keys, Operators, Filtering, Sorting & CASE · 3 Unlocked Sets',
    3: 'Aggregation Functions, GROUP BY & HAVING · 3 Unlocked Sets',
    4: 'JOIN Operations (INNER, LEFT, RIGHT, FULL, SELF, CROSS) · 3 Unlocked Sets',
    5: 'String Functions, Subqueries, Views & Indexes · 3 Unlocked Sets',
    6: 'Custom Functions, Triggers & Exception Handling · 3 Unlocked Sets',
    7: 'Query Optimization, Normalization (1NF–3NF) & Transactions · 3 Unlocked Sets',
    8: 'Views, Composite Indexes & Multi-Column Filtering',
    9: 'String Formatting & Telemetry Expressions'
  };

  const getSavedSetRec = (lvNum, setNum) => {
    const lvKey = `level${lvNum}`;
    const setKey = `set${setNum}`;
    return (userProg && userProg.sqlLab && userProg.sqlLab[lvKey] && userProg.sqlLab[lvKey][setKey]) || {};
  };

  const wrapQuestionBankItem = (q, lvNum, setNum, secId, secTitle, secNum, qNumInSec) => {
    const ext = sqlBackend.extractSampleTablesAndExpected(q);
    const savedSet = getSavedSetRec(lvNum, setNum);
    const qSaved = (savedSet.questions && typeof savedSet.questions === 'object') ? savedSet.questions : {};
    const rec = qSaved[q.id] || {};
    const passed = !!rec.passed;
    const firstTbl = ext.sampleTables && ext.sampleTables[0];
    return {
      id: q.id,
      source: 'sql-questions',
      level: lvNum,
      set: setNum,
      sectionId: secId,
      sectionNumber: secNum,
      sectionTitle: secTitle,
      questionNumber: qNumInSec,
      marks: 10,
      title: q.title,
      topic: q.topic || '',
      scenario: q.scenario,
      problem: q.scenario,
      tableName: firstTbl ? firstTbl.table : (q.schemaDesc || 'Database Schema'),
      tableSchema: [],
      schemaDesc: q.schemaDesc || '',
      sampleTables: ext.sampleTables || [],
      sampleRecords: firstTbl ? { columns: firstTbl.columns, rows: firstTbl.rows } : null,
      conditions: q.sampleDesc ? [q.sampleDesc] : [],
      expectedTask: q.task,
      expectedDesc: q.expectedDesc || '',
      commands: [],
      openTestDesc: q.expectedDesc || 'Matches expected result across Open + Hidden datasets.',
      tpl: q.tpl || '',
      mode: q.mode || 'select',
      ordered: q.ordered !== false,
      savedCode: typeof rec.code === 'string' ? rec.code : null,
      passed,
      score: passed ? 10 : 0,
      openPassed: !!rec.openPassed,
      hiddenPassed: !!rec.hiddenPassed,
      submittedAt: rec.submittedAt || null
    };
  };

  const computeGenericSetProgress = (lvNum, setNum, sections, questions) => {
    const savedSet = getSavedSetRec(lvNum, setNum);
    const qSaved = (savedSet.questions && typeof savedSet.questions === 'object') ? savedSet.questions : {};
    let totalScore = 0;
    let passedCount = 0;
    const secStats = {};
    for (const s of sections) {
      secStats[s.id] = { id: s.id, title: s.title, score: 0, maxScore: s.maxMarks, passedCount: 0, totalQuestions: s.questionIds.length };
    }
    for (const q of questions) {
      const rec = qSaved[q.id] || {};
      if (rec.passed) {
        passedCount++;
        totalScore += 10;
        if (secStats[q.sectionId]) {
          secStats[q.sectionId].passedCount++;
          secStats[q.sectionId].score += 10;
        }
      }
    }
    const totalQuestions = questions.length;
    const maxScore = totalQuestions * 10;
    return {
      totalScore,
      maxScore,
      passingMarks: maxScore,
      passedCount,
      failedCount: totalQuestions - passedCount,
      remainingQuestions: totalQuestions - passedCount,
      totalQuestions,
      passed: totalQuestions > 0 && passedCount === totalQuestions,
      finished: !!(savedSet && savedSet.finished) || (totalQuestions > 0 && passedCount === totalQuestions),
      sections: Object.values(secStats)
    };
  };

  const levels = SQL_LEVEL_DEFS.map((lvDef) => {
    const lvNum = Number(lvDef.level);
    const bankQs = Array.isArray(lvDef.qs) ? lvDef.qs : [];
    const setsOut = [];

    if (lvNum === 1) {
      setsOut.push({
        setNumber: 1,
        title: 'Set 1 – DDL, DML & DQL Mastery (Lab)',
        active: true,
        maxMarks: 100,
        sections: l1Set1.sets[0].sections,
        questions: l1Set1.questions,
        progress: l1Set1.progress
      });
      const set2QsRaw = bankQs.slice(0, 5);
      const set3QsRaw = bankQs.slice(5, 10);
      [
        { num: 2, title: 'Set 2 – Schema, DML & WHERE/DISTINCT', raw: set2QsRaw },
        { num: 3, title: 'Set 3 – Constraints, Cleanup & Catalog DQL', raw: set3QsRaw }
      ].forEach(cfg => {
        const c1 = Math.max(1, Math.ceil(cfg.raw.length / 3));
        const c2 = Math.max(c1 + 1, Math.ceil((cfg.raw.length * 2) / 3));
        const s1Raw = cfg.raw.slice(0, c1);
        const s2Raw = cfg.raw.slice(c1, c2);
        const s3Raw = cfg.raw.slice(c2);
        const sec1Title = `Section 1 – Core Tasks`;
        const sec2Title = `Section 2 – Query Mastery`;
        const sec3Title = `Section 3 – Verification & Filtering`;
        const s1Qs = s1Raw.map((q, idx) => wrapQuestionBankItem(q, 1, cfg.num, 'sec1', sec1Title, 1, idx + 1));
        const s2Qs = s2Raw.map((q, idx) => wrapQuestionBankItem(q, 1, cfg.num, 'sec2', sec2Title, 2, idx + 1));
        const s3Qs = s3Raw.map((q, idx) => wrapQuestionBankItem(q, 1, cfg.num, 'sec3', sec3Title, 3, idx + 1));
        const allQs = [...s1Qs, ...s2Qs, ...s3Qs];
        const sections = [
          { id: 'sec1', number: 1, title: sec1Title, shortTitle: 'Section 1', maxMarks: s1Qs.length * 10, description: 'DDL & DML tasks.', questionIds: s1Qs.map(x => x.id) },
          { id: 'sec2', number: 2, title: sec2Title, shortTitle: 'Section 2', maxMarks: s2Qs.length * 10, description: 'DML & filtering tasks.', questionIds: s2Qs.map(x => x.id) },
          { id: 'sec3', number: 3, title: sec3Title, shortTitle: 'Section 3', maxMarks: s3Qs.length * 10, description: 'DQL filtering & DISTINCT.', questionIds: s3Qs.map(x => x.id) }
        ].filter(s => s.questionIds.length > 0);
        setsOut.push({
          setNumber: cfg.num,
          title: cfg.title,
          active: true,
          maxMarks: allQs.length * 10,
          sections,
          questions: allQs,
          progress: computeGenericSetProgress(1, cfg.num, sections, allQs)
        });
      });
    } else {
      const slices = [
        { num: 1, title: `Set 1 – Core ${lvDef.name} Fundamentals`, raw: bankQs.slice(0, 4) },
        { num: 2, title: `Set 2 – Applied ${lvDef.name} Practice`, raw: bankQs.slice(4, 7) },
        { num: 3, title: `Set 3 – Advanced ${lvDef.name} Challenges`, raw: bankQs.slice(7) }
      ];
      slices.forEach(cfg => {
        const c1 = Math.max(1, Math.ceil(cfg.raw.length / 3));
        const c2 = Math.max(c1 + 1, Math.ceil((cfg.raw.length * 2) / 3));
        const s1Raw = cfg.raw.slice(0, c1);
        const s2Raw = cfg.raw.slice(c1, c2);
        const s3Raw = cfg.raw.slice(c2);
        const s1Title = 'Section 1 – Part A';
        const s2Title = 'Section 2 – Part B';
        const s3Title = 'Section 3 – Part C';
        const s1Qs = s1Raw.map((q, idx) => wrapQuestionBankItem(q, lvNum, cfg.num, 'sec1', s1Title, 1, idx + 1));
        const s2Qs = s2Raw.map((q, idx) => wrapQuestionBankItem(q, lvNum, cfg.num, 'sec2', s2Title, 2, idx + 1));
        const s3Qs = s3Raw.map((q, idx) => wrapQuestionBankItem(q, lvNum, cfg.num, 'sec3', s3Title, 3, idx + 1));
        const allQs = [...s1Qs, ...s2Qs, ...s3Qs];
        const sections = [
          { id: 'sec1', number: 1, title: s1Title, shortTitle: 'Section 1', maxMarks: s1Qs.length * 10, description: lvDef.topic, questionIds: s1Qs.map(x => x.id) },
          { id: 'sec2', number: 2, title: s2Title, shortTitle: 'Section 2', maxMarks: s2Qs.length * 10, description: lvDef.topic, questionIds: s2Qs.map(x => x.id) },
          { id: 'sec3', number: 3, title: s3Title, shortTitle: 'Section 3', maxMarks: s3Qs.length * 10, description: lvDef.topic, questionIds: s3Qs.map(x => x.id) }
        ].filter(s => s.questionIds.length > 0);
        setsOut.push({
          setNumber: cfg.num,
          title: cfg.title,
          active: true,
          maxMarks: allQs.length * 10,
          sections,
          questions: allQs,
          progress: computeGenericSetProgress(lvNum, cfg.num, sections, allQs)
        });
      });
    }

    const totalQs = setsOut.reduce((acc, s) => acc + s.questions.length, 0);
    const totalPassed = setsOut.reduce((acc, s) => acc + s.progress.passedCount, 0);
    const totalScore = setsOut.reduce((acc, s) => acc + s.progress.totalScore, 0);
    const maxScore = setsOut.reduce((acc, s) => acc + s.progress.maxScore, 0);

    return {
      level: lvNum,
      title: `SQL Level ${lvNum}`,
      subtitle: levelMetaSubtitles[lvNum] || lvDef.topic,
      topic: lvDef.topic,
      dialectNote: lvDef.dialectNote || '',
      active: true,
      unlocked: true,
      sets: setsOut,
      progress: {
        totalQuestions: totalQs,
        passedCount: totalPassed,
        totalScore,
        maxScore,
        passed: totalQs > 0 && totalPassed === totalQs
      }
    };
  });

  return { course: 'SQL', levels };
}

function findSqlQuestionContext(curriculum, qId, lvOpt, setOpt) {
  for (const lv of curriculum.levels) {
    if (lvOpt && Number(lvOpt) !== lv.level) continue;
    for (const st of lv.sets) {
      if (setOpt && Number(setOpt) !== st.setNumber) continue;
      const found = st.questions.find(q => q.id === qId);
      if (found) return { lv, st, qMeta: found };
    }
  }
  return null;
}

async function handleSqlLabRoute(req, reqUrl, res, sendJson) {
  const pathname = reqUrl.pathname;
  if (!pathname.startsWith('/api/sql/lab/')) return false;

  if (pathname.startsWith('/api/sql/lab/quiz')) {
    const { handleSqlQuizRoute } = require('./sql-quiz-backend');
    return await handleSqlQuizRoute(req, reqUrl, res, sendJson, readJsonBody);
  }

  const sess = await getAuthSession(req);
  if (!sess) {
    sendJson(res, 401, { ok: false, code: 'AUTH_REQUIRED', err: 'Please log in to access SQL Labs.' });
    return true;
  }
  const userKey = db.normalizeStorageKey(sess.uid || sess.username || sess.email);

  if (req.method === 'GET' && pathname === '/api/sql/lab/level1') {
    const existing = await db.getPortalUser(userKey).catch(() => null);
    sendJson(res, 200, { ok: true, data: getPublicSqlLabLevel1(existing) });
    return true;
  }

  if (req.method === 'GET' && pathname === '/api/sql/lab/curriculum') {
    const existing = await db.getPortalUser(userKey).catch(() => null);
    sendJson(res, 200, { ok: true, data: buildExpandedSqlCurriculum(existing) });
    return true;
  }

  if (req.method === 'POST' && pathname === '/api/sql/lab/finish') {
    let body = {};
    try { body = await readJsonBody(req); } catch (_) { body = {}; }
    const lvNum = Math.max(1, Number(body.level || 1) || 1);
    const setNum = Math.max(1, Number(body.set || 1) || 1);
    const existing = (await db.getPortalUser(userKey).catch(() => null)) || {};
    if (!existing.sqlLab || typeof existing.sqlLab !== 'object') existing.sqlLab = {};
    const lvKey = `level${lvNum}`;
    const setKey = `set${setNum}`;
    if (!existing.sqlLab[lvKey] || typeof existing.sqlLab[lvKey] !== 'object') existing.sqlLab[lvKey] = {};
    if (!existing.sqlLab[lvKey][setKey] || typeof existing.sqlLab[lvKey][setKey] !== 'object') existing.sqlLab[lvKey][setKey] = { questions: {} };
    existing.sqlLab[lvKey][setKey].finished = true;
    existing.sqlLab[lvKey][setKey].finishedAt = Date.now();
    await db.savePortalUser(userKey, existing);
    const curr = buildExpandedSqlCurriculum(existing);
    const lvObj = curr.levels.find(x => x.level === lvNum);
    const stObj = lvObj && lvObj.sets.find(x => x.setNumber === setNum);
    const progress = (stObj && stObj.progress) || computeSet1Progress(existing.sqlLab.level1 && existing.sqlLab.level1.set1);
    sendJson(res, 200, { ok: true, level: lvNum, set: setNum, progress });
    return true;
  }

  if (req.method === 'POST' && (pathname === '/api/sql/lab/run' || pathname === '/api/sql/lab/submit')) {
    let body;
    try { body = await readJsonBody(req); } catch (e) {
      sendJson(res, 400, { ok: false, err: e.message || 'Bad JSON' });
      return true;
    }
    const qId = String(body.qId || '').trim();
    const code = String(body.code || '');
    const labQ = Q_MAP.get(qId);

    if (labQ) {
      if (pathname === '/api/sql/lab/run') {
        const openRes = executeLabSql(labQ, labQ.openSetupSql, code, false);
        sendJson(res, 200, {
          ok: openRes.ok,
          passed: openRes.passed,
          err: openRes.err || '',
          message: openRes.message || '',
          logs: openRes.logs || [],
          tablesOut: openRes.tablesOut || [],
          columns: openRes.columns || [],
          rows: openRes.rows || []
        });
        return true;
      }

      const openRes = executeLabSql(labQ, labQ.openSetupSql, code, false);
      const hiddenRes = openRes.ok ? executeLabSql(labQ, labQ.hiddenSetupSql, code, true) : { ok: false, passed: false, err: openRes.err };
      const openPassed = !!(openRes.ok && openRes.passed);
      const hiddenPassed = !!(hiddenRes.ok && hiddenRes.passed);
      const allPassed = openPassed && hiddenPassed;
      const score = allPassed ? 10 : 0;

      const existing = (await db.getPortalUser(userKey).catch(() => null)) || {};
      if (!existing.sqlLab || typeof existing.sqlLab !== 'object') existing.sqlLab = {};
      if (!existing.sqlLab.level1 || typeof existing.sqlLab.level1 !== 'object') existing.sqlLab.level1 = {};
      if (!existing.sqlLab.level1.set1 || typeof existing.sqlLab.level1.set1 !== 'object') existing.sqlLab.level1.set1 = { questions: {} };
      if (!existing.sqlLab.level1.set1.questions || typeof existing.sqlLab.level1.set1.questions !== 'object') existing.sqlLab.level1.set1.questions = {};

      const prevQ = existing.sqlLab.level1.set1.questions[labQ.id] || {};
      const keepPassed = !!(prevQ.passed || allPassed);
      existing.sqlLab.level1.set1.questions[labQ.id] = {
        code,
        passed: keepPassed,
        score: keepPassed ? 10 : 0,
        openPassed: !!(prevQ.openPassed || openPassed),
        hiddenPassed: !!(prevQ.hiddenPassed || hiddenPassed),
        submittedAt: Date.now()
      };

      const progress = computeSet1Progress(existing.sqlLab.level1.set1);
      existing.sqlLab.level1.set1.totalScore = progress.totalScore;
      existing.sqlLab.level1.set1.passedCount = progress.passedCount;
      if (progress.passed) existing.sqlLab.level1.set1.finished = true;
      existing.sqlLab.level1.set1.updatedAt = Date.now();
      await db.savePortalUser(userKey, existing);

      try {
        await saveSubmittedProgram(userKey, {
          language: 'sql',
          programKey: labQ.id,
          courseName: 'SQL',
          courseLevel: `SQL Level 1 · Set 1 (${labQ.sectionTitle})`,
          levelNumber: 1,
          setNumber: 1,
          questionNumber: labQ.questionNumber,
          programName: labQ.title,
          questionText: labQ.scenario,
          sourceCode: code,
          latestOutput: (openRes.logs || []).join('\n') || openRes.err || openRes.message || 'Submitted',
          submissionStatus: 'SUBMITTED',
          completionStatus: allPassed ? 'Completed' : 'NOT PASS',
          testResults: { passedCases: (openPassed ? 1 : 0) + (hiddenPassed ? 1 : 0), totalCases: 2, score, maxScore: 10 }
        }, sess);
      } catch (_) { }

      sendJson(res, 200, {
        ok: true,
        qId: labQ.id,
        passed: allPassed,
        score,
        maxScore: 10,
        logs: openRes.logs || [],
        tablesOut: openRes.tablesOut || [],
        openTest: {
          passed: openPassed,
          err: openRes.err || '',
          message: openRes.message || '',
          columns: openRes.columns || [],
          rows: openRes.rows || []
        },
        hiddenTest: {
          passed: hiddenPassed,
          status: hiddenPassed ? 'Passed ✓' : 'Failed ✗'
        },
        progress
      });
      return true;
    }

    // Fallback to SQL_LEVEL_DEFS questions (Levels 1 Sets 2-3 & Levels 2-7 Sets 1-3)
    const { SQL_LEVEL_DEFS } = require('./sql-questions');
    const sqlBackend = require('./sql-backend');
    let bankQ = null;
    for (const lvDef of SQL_LEVEL_DEFS) {
      const hit = (lvDef.qs || []).find(item => item.id === qId);
      if (hit) { bankQ = hit; break; }
    }
    if (!bankQ) {
      sendJson(res, 404, { ok: false, err: 'SQL question not found.' });
      return true;
    }
    const guardErr = validateStudentSql(code);
    if (guardErr) {
      sendJson(res, 200, { ok: false, passed: false, err: guardErr, logs: [], tablesOut: [], columns: [], rows: [] });
      return true;
    }
    const openSeed = bankQ.datasets[0] || '';
    const openAct = sqlBackend.executeSingleCase(bankQ, openSeed, code, false);
    const openExp = sqlBackend.executeSingleCase(bankQ, openSeed, bankQ.oracleSql, true);
    const openPassed = sqlBackend.tablesMatch(openAct, openExp, bankQ.ordered !== false);

    if (pathname === '/api/sql/lab/run') {
      sendJson(res, 200, {
        ok: openAct.ok,
        passed: openPassed,
        err: openAct.err || '',
        message: openPassed ? 'Open test dataset matched ✓' : (openAct.ok ? 'Query ran, output does not match expected sample result yet.' : openAct.err),
        logs: openAct.ok ? [`Executed against sample dataset (${(openAct.rows || []).length} row(s) returned).`] : [],
        tablesOut: openAct.ok && openAct.columns && openAct.columns.length ? [{ label: 'Query Output', columns: openAct.columns, rows: openAct.rows }] : [],
        columns: openAct.columns || [],
        rows: openAct.rows || [],
        expectedColumns: openExp.columns || [],
        expectedRows: openExp.rows || []
      });
      return true;
    }

    const hiddenResults = [];
    for (let i = 1; i <= 5; i++) {
      const hs = bankQ.datasets[i] || openSeed;
      const hAct = sqlBackend.executeSingleCase(bankQ, hs, code, false);
      const hExp = sqlBackend.executeSingleCase(bankQ, hs, bankQ.oracleSql, true);
      hiddenResults.push(sqlBackend.tablesMatch(hAct, hExp, bankQ.ordered !== false));
    }
    const hiddenPassed = hiddenResults.every(Boolean);
    const allPassed = openPassed && hiddenPassed;
    const score = allPassed ? 10 : 0;

    const existing = (await db.getPortalUser(userKey).catch(() => null)) || {};
    const currBefore = buildExpandedSqlCurriculum(existing);
    const ctx = findSqlQuestionContext(currBefore, qId);
    const lvNum = ctx ? ctx.lv.level : Number(bankQ.level || 1);
    const setNum = ctx ? ctx.st.setNumber : Number(body.set || 1);
    const lvKey = `level${lvNum}`;
    const setKey = `set${setNum}`;

    if (!existing.sqlLab || typeof existing.sqlLab !== 'object') existing.sqlLab = {};
    if (!existing.sqlLab[lvKey] || typeof existing.sqlLab[lvKey] !== 'object') existing.sqlLab[lvKey] = {};
    if (!existing.sqlLab[lvKey][setKey] || typeof existing.sqlLab[lvKey][setKey] !== 'object') existing.sqlLab[lvKey][setKey] = { questions: {} };
    if (!existing.sqlLab[lvKey][setKey].questions || typeof existing.sqlLab[lvKey][setKey].questions !== 'object') existing.sqlLab[lvKey][setKey].questions = {};

    const prevQ = existing.sqlLab[lvKey][setKey].questions[qId] || {};
    const keepPassed = !!(prevQ.passed || allPassed);
    existing.sqlLab[lvKey][setKey].questions[qId] = {
      code,
      passed: keepPassed,
      score: keepPassed ? 10 : 0,
      openPassed: !!(prevQ.openPassed || openPassed),
      hiddenPassed: !!(prevQ.hiddenPassed || hiddenPassed),
      submittedAt: Date.now()
    };

    const currAfter = buildExpandedSqlCurriculum(existing);
    const lvObjAfter = currAfter.levels.find(x => x.level === lvNum);
    const stObjAfter = lvObjAfter && lvObjAfter.sets.find(x => x.setNumber === setNum);
    const progress = (stObjAfter && stObjAfter.progress) || { totalScore: score, maxScore: 10, passedCount: allPassed ? 1 : 0, totalQuestions: 1, failedCount: allPassed ? 0 : 1, remainingQuestions: allPassed ? 0 : 1, passed: allPassed, finished: allPassed, sections: [] };
    existing.sqlLab[lvKey][setKey].totalScore = progress.totalScore;
    existing.sqlLab[lvKey][setKey].passedCount = progress.passedCount;
    if (progress.passed) existing.sqlLab[lvKey][setKey].finished = true;
    existing.sqlLab[lvKey][setKey].updatedAt = Date.now();
    await db.savePortalUser(userKey, existing);

    try {
      await saveSubmittedProgram(userKey, {
        language: 'sql',
        programKey: qId,
        courseName: 'SQL',
        courseLevel: `SQL Level ${lvNum} · Set ${setNum}`,
        levelNumber: lvNum,
        setNumber: setNum,
        questionNumber: ctx ? ctx.qMeta.questionNumber : 1,
        programName: bankQ.title,
        questionText: bankQ.scenario,
        sourceCode: code,
        latestOutput: openAct.ok ? `${(openAct.columns || []).join(' | ')}\n${(openAct.rows || []).slice(0, 6).map(r => r.join(' | ')).join('\n')}` : (openAct.err || ''),
        submissionStatus: 'SUBMITTED',
        completionStatus: allPassed ? 'Completed' : 'NOT PASS',
        testResults: { passedCases: (openPassed ? 1 : 0) + hiddenResults.filter(Boolean).length, totalCases: 6, score, maxScore: 10 }
      }, sess);
    } catch (_) { }

    sendJson(res, 200, {
      ok: true,
      qId,
      passed: allPassed,
      score,
      maxScore: 10,
      logs: openAct.ok ? [`Evaluated 1 Open dataset + ${hiddenResults.length} Hidden datasets.`] : [],
      tablesOut: openAct.ok && openAct.columns && openAct.columns.length ? [{ label: 'Open Test Output', columns: openAct.columns, rows: openAct.rows }] : [],
      openTest: {
        passed: openPassed,
        err: openAct.err || '',
        message: openPassed ? 'Open test case passed ✓' : (openAct.ok ? 'Actual result does not match expected output.' : (openAct.err || 'Execution failed')),
        columns: openAct.columns || [],
        rows: openAct.rows || [],
        expectedColumns: openExp.columns || [],
        expectedRows: openExp.rows || []
      },
      hiddenTest: {
        passed: hiddenPassed,
        cases: hiddenResults.map((ok, i) => ({ name: `Hidden Case ${i + 1}`, passed: ok, status: ok ? 'Passed ✓' : 'Failed ✗' })),
        status: `${hiddenResults.filter(Boolean).length}/${hiddenResults.length} Passed`
      },
      progress
    });
    return true;
  }

  return false;
}

module.exports = {
  handleSqlLabRoute,
  executeLabSql,
  getPublicSqlLabLevel1,
  buildExpandedSqlCurriculum,
  computeSet1Progress,
  QUESTIONS,
  SQL_L1_SET1_DATA
};

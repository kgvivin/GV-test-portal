const fs = require('fs');
const path = require('path');
const readline = require('readline');
const { setupOwnerStudentAccount, hashPassword } = require('../auth-backend');

const ROOT = path.resolve(__dirname, '..');
const ENV_PATH = path.join(ROOT, '.env');

function upsertEnvKeys(updates) {
  let raw = fs.existsSync(ENV_PATH) ? fs.readFileSync(ENV_PATH, 'utf8') : '';
  const lines = raw ? raw.split(/\r?\n/) : [];
  const handled = new Set();
  const next = lines.map(line => {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) return line;
    const eq = line.indexOf('=');
    if (eq <= 0) return line;
    const k = line.slice(0, eq).trim();
    if (Object.prototype.hasOwnProperty.call(updates, k)) {
      handled.add(k);
      return `${k}=${updates[k]}`;
    }
    return line;
  });
  for (const [k, v] of Object.entries(updates)) {
    if (!handled.has(k)) next.push(`${k}=${v}`);
  }
  fs.writeFileSync(ENV_PATH, next.filter((l, i, a) => !(i === a.length - 1 && l === '')).join('\n') + '\n', 'utf8');
}

function ask(rl, promptText) {
  return new Promise(resolve => rl.question(promptText, ans => resolve(ans.trim())));
}

(async () => {
  const args = process.argv.slice(2);
  let email = '';
  let name = '';
  let password = '';
  let force = false;
  let writeEnv = false;

  for (let i = 0; i < args.length; i++) {
    if (args[i] === '--email' && args[i + 1]) email = args[++i].trim();
    else if (args[i] === '--name' && args[i + 1]) name = args[++i].trim();
    else if (args[i] === '--password' && args[i + 1]) password = args[++i];
    else if (args[i] === '--force') force = true;
    else if (args[i] === '--write-env') writeEnv = true;
  }

  if (!email && process.env.STUDENT_EMAIL) email = process.env.STUDENT_EMAIL.trim();
  if (!name && process.env.STUDENT_NAME) name = process.env.STUDENT_NAME.trim();
  if (!password && process.env.STUDENT_PASSWORD) password = process.env.STUDENT_PASSWORD;

  if (!email || !password) {
    const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
    if (!email) email = await ask(rl, 'Enter Owner Student Email: ');
    if (!name) name = (await ask(rl, 'Enter Owner Student Name (default Vivin): ')) || 'Vivin';
    if (!password) password = await ask(rl, 'Enter Student Password (min 6 chars): ');
    rl.close();
  }

  const res = await setupOwnerStudentAccount({
    email,
    name: name || 'Vivin',
    password,
    force
  });

  if (writeEnv) {
    upsertEnvKeys({
      STUDENT_EMAIL: res.email,
      STUDENT_NAME: res.name,
      STUDENT_PASSWORD_HASH: hashPassword(password)
    });
  }

  if (res.preserved) {
    console.log('Student account already exists in central database and was preserved for:', res.email);
    console.log('Pass --force only if you intentionally want to replace the stored password hash.');
  } else {
    console.log('Personal student account saved securely in central database for:', res.email);
  }
})().catch(err => {
  console.error('Failed to setup personal student account:', err.message);
  process.exit(1);
});

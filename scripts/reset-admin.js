const fs = require('fs');
const path = require('path');
const readline = require('readline');
const { setAdminAccount, hashPassword } = require('../auth-backend');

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
  let username = '';
  let password = '';
  for (let i = 0; i < args.length; i++) {
    if ((args[i] === '--username' || args[i] === '--email') && args[i + 1]) username = args[++i].trim();
    else if (args[i] === '--password' && args[i + 1]) password = args[++i];
  }
  if (!username && process.env.ADMIN_NEW_USERNAME) username = process.env.ADMIN_NEW_USERNAME.trim();
  if (!username && process.env.ADMIN_NEW_EMAIL) username = process.env.ADMIN_NEW_EMAIL.trim();
  if (!password && process.env.ADMIN_NEW_PASSWORD) password = process.env.ADMIN_NEW_PASSWORD;

  if (!username || !password) {
    const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
    if (!username) username = await ask(rl, 'Enter Admin Username: ');
    if (!password) password = await ask(rl, 'Enter New Admin Password (min 6 chars): ');
    rl.close();
  }

  const res = await setAdminAccount(username, password);
  const envHash = hashPassword(password);
  upsertEnvKeys({
    ADMIN_USERNAME: res.username,
    ADMIN_PASSWORD_HASH: envHash
  });

  console.log('Admin account initialized/updated securely for username:', res.username);
  console.log('Salted scrypt ADMIN_PASSWORD_HASH saved to .env and central database.');
})().catch(err => {
  console.error('Failed to update admin credentials:', err.message);
  process.exit(1);
});

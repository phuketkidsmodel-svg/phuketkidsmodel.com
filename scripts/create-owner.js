const fs = require('node:fs');
const readline = require('node:readline');
const crypto = require('node:crypto');
const bcrypt = require('bcryptjs');
const { openDatabase } = require('../db');

const dbPath = process.env.DATABASE_PATH || './data/pkm.sqlite';

async function readLine(prompt) {
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
  const answer = await new Promise(resolve => rl.question(prompt, resolve));
  rl.close();
  return answer.trim();
}

async function readPassword(prompt) {
  if (!process.stdin.isTTY) throw new Error('Password entry requires an interactive terminal');
  process.stdout.write(prompt);
  process.stdin.setRawMode(true);
  process.stdin.resume();
  process.stdin.setEncoding('utf8');

  return new Promise((resolve, reject) => {
    let password = '';
    const onData = chunk => {
      for (const character of chunk) {
        if (character === '\r' || character === '\n') {
          process.stdin.setRawMode(false);
          process.stdin.pause();
          process.stdin.removeListener('data', onData);
          process.stdout.write('\n');
          resolve(password);
          return;
        }
        if (character === '\u0003') {
          process.stdin.setRawMode(false);
          process.stdin.pause();
          process.stdin.removeListener('data', onData);
          process.stdout.write('\n');
          reject(new Error('Cancelled'));
          return;
        }
        if (character === '\u007f' || character === '\b') {
          password = password.slice(0, -1);
        } else if (character >= ' ') {
          password += character;
        }
      }
    };
    process.stdin.on('data', onData);
  });
}

(async () => {
  if (!fs.existsSync(dbPath)) throw new Error(`Database not found: ${dbPath}`);
  const db = openDatabase(dbPath);

  const email = await readLine('Owner email: ');
  if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new Error('Valid owner email required');

  const password = await readPassword('Owner password (minimum 12 characters): ');
  const confirmation = await readPassword('Confirm owner password: ');
  if (password !== confirmation) throw new Error('Passwords do not match');
  if (password.length < 12) throw new Error('Password must contain at least 12 characters');

  const existing = db.prepare(`SELECT id,access_role FROM users WHERE email=?`).get(email.toLowerCase());
  const passwordHash = await bcrypt.hash(password, 12);

  db.transaction(() => {
    if (existing) {
      if (existing.access_role !== 'owner' && existing.access_role !== 'super_admin') {
        throw new Error('Existing account does not have owner or super-admin role');
      }
      db.prepare(`UPDATE users SET password_hash=?,role='admin',access_role='owner',active=1,approval_status='approved',updated_at=CURRENT_TIMESTAMP WHERE id=?`)
        .run(passwordHash, existing.id);
    } else {
      db.prepare(`INSERT INTO users (member_uuid,email,password_hash,role,access_role,display_name,active,approval_status) VALUES (?,?,?,?,?,?,1,'approved')`)
        .run(crypto.randomUUID(), email.toLowerCase(), passwordHash, 'admin', 'owner', 'PKM Owner');
    }
  })();

  db.close();
  console.log('Development Owner account configured securely.');
})().catch(error => {
  console.error(error.message);
  process.exitCode = 1;
});

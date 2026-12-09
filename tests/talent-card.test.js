const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const net = require('node:net');
const crypto = require('node:crypto');
const { spawn } = require('node:child_process');
const Database = require('better-sqlite3');
const bcrypt = require('bcryptjs');
const { createMockDatabase, profiles } = require('../scripts/talent-card-mock-db');

async function unusedPort() {
  const listener = net.createServer();
  await new Promise(resolve => listener.listen(0, '127.0.0.1', resolve));
  const port = listener.address().port;
  await new Promise(resolve => listener.close(resolve));
  return port;
}

async function login(base, email, password) {
  const csrf = await fetch(`${base}/api/auth/csrf`);
  const cookie = csrf.headers.get('set-cookie').split(';')[0];
  const { token } = await csrf.json();
  const response = await fetch(`${base}/api/auth/login`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', cookie, 'x-csrf-token': token },
    body: JSON.stringify({ email, password })
  });
  assert.equal(response.status, 200);
  return response.headers.get('set-cookie').split(';')[0];
}

test('prototype uses isolated mock profiles and existing member authorization', async t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pkm-talent-card-test-'));
  const dbPath = path.join(dir, 'mock.sqlite');
  const uploads = path.join(dir, 'uploads');
  fs.mkdirSync(uploads, { mode: 0o700 });
  const password = crypto.randomBytes(24).toString('hex');
  createMockDatabase(dbPath, password);
  const db = new Database(dbPath);
  db.prepare("INSERT INTO users (member_uuid,email,password_hash,role,access_role,display_name,active,approval_status) VALUES (?,?,?,'guardian','guardian','Mock Guardian',1,'approved')")
    .run('PKM-MOCK-GUARDIAN', 'guardian@example.invalid', bcrypt.hashSync(password, 10));
  db.close();
  const port = await unusedPort();
  const base = `http://127.0.0.1:${port}`;
  const child = spawn(process.execPath, ['server.js'], {
    cwd: path.resolve(__dirname, '..'),
    env: {
      ...process.env,
      NODE_ENV: 'test',
      PKM_TALENT_CARD_PROTOTYPE: '1',
      DATABASE_PATH: dbPath,
      UPLOAD_DIR: uploads,
      PORT: String(port),
      SITE_URL: base,
      TRUST_PROXY: '0',
      SESSION_SECRET: crypto.randomBytes(32).toString('hex'),
      MFA_ENCRYPTION_KEY: crypto.randomBytes(32).toString('hex'),
      STRIPE_SECRET_KEY: '',
      STRIPE_WEBHOOK_SECRET: ''
    },
    stdio: 'ignore'
  });
  t.after(async () => {
    if (child.exitCode === null) {
      child.kill();
      await new Promise(resolve => child.once('exit', resolve));
    }
    fs.rmSync(dir, { recursive: true, force: true });
  });
  let ready = false;
  for (let attempt = 0; attempt < 100; attempt++) {
    if (child.exitCode !== null) break;
    try {
      const response = await fetch(`${base}/api/auth/csrf`);
      if (response.ok) { ready = true; break; }
    } catch {}
    await new Promise(resolve => setTimeout(resolve, 50));
  }
  assert.equal(ready, true, 'isolated test server started');
  assert.equal((await fetch(`${base}/api/profile`)).status, 401);
  const guardianCookie = await login(base, 'guardian@example.invalid', password);
  assert.equal((await fetch(`${base}/api/profile`, { headers: { cookie: guardianCookie } })).status, 403);

  for (const mock of profiles) {
    await t.test(mock.category, async () => {
      const cookie = await login(base, mock.email, password);
      const headers = { cookie };
      const profile = await (await fetch(`${base}/api/profile`, { headers })).json();
      const hierarchy = await (await fetch(`${base}/api/profile/hierarchy`, { headers })).json();
      assert.equal(profile.talentCardPrototype, true);
      assert.equal(profile.profile.primary_talent, mock.category);
      assert.equal(hierarchy.talents[0].talent_name, mock.specialty);
      assert.equal(hierarchy.achievements[0].title, 'Mock showcase');

      const csrf = await (await fetch(`${base}/api/auth/csrf`, { headers })).json();
      const updated = await fetch(`${base}/api/profile`, {
        method: 'PUT',
        headers: { ...headers, 'content-type': 'application/json', 'x-csrf-token': csrf.token },
        body: JSON.stringify({ summary: 'Updated mock profile' })
      });
      assert.equal(updated.status, 200);
      const refreshed = await (await fetch(`${base}/api/profile`, { headers })).json();
      assert.equal(refreshed.profile.summary, 'Updated mock profile');
      const payment = await fetch(`${base}/api/payments/checkout`, {
        method: 'POST',
        headers: { ...headers, 'content-type': 'application/json', 'x-csrf-token': csrf.token },
        body: '{}'
      });
      assert.equal(payment.status, 503);
    });
  }
});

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

  assert.equal((await fetch(`${base}/api/profile/learning-pilot`)).status,401);
  assert.equal((await fetch(`${base}/api/profile/learning-pilot`,{headers:{cookie:guardianCookie}})).status,403);
  const first=await login(base,profiles[0].email,password);
  const second=await login(base,profiles[1].email,password);
  const csrf1=await (await fetch(`${base}/api/auth/csrf`,{headers:{cookie:first}})).json();
  const post=(body,token=csrf1.token)=>fetch(`${base}/api/profile/learning-pilot`,{method:'POST',headers:{cookie:first,'content-type':'application/json','x-csrf-token':token},body:JSON.stringify(body)});
  assert.equal((await post({year:2027,stage:'DISCOVER'},'invalid')).status,403);
  assert.equal((await post({year:2026,stage:'DISCOVER'})).status,400);
  assert.equal((await post({year:2027,stage:'DISCOVER',name:'not accepted'})).status,400);
  assert.equal((await post({year:2027,stage:'DISCOVER'})).status,201);
  assert.equal((await post({year:2027,stage:'DISCOVER'})).status,200);
  const firstRecords=await (await fetch(`${base}/api/profile/learning-pilot`,{headers:{cookie:first}})).json();
  const secondRecords=await (await fetch(`${base}/api/profile/learning-pilot`,{headers:{cookie:second}})).json();
  assert.equal(firstRecords.records.length,1);
  assert.equal(firstRecords.records[0].stage,'DISCOVER');
  assert.equal(firstRecords.records[0].status,'pending');
  assert.equal(secondRecords.records.length,0);
  const verificationDb=new Database(dbPath,{readonly:true});
  assert.equal(verificationDb.prepare("SELECT COUNT(*) AS n FROM training_records WHERE provider='PKM learning pilot'").get().n,1);
  verificationDb.close();

  // SEC-02: isolated synthetic consent-withdrawal regression; no real member data.
  const consentDb = new Database(dbPath);
  const memberOne = consentDb.prepare('SELECT id FROM users WHERE email=?').get(profiles[0].email).id;
  const memberTwo = consentDb.prepare('SELECT id FROM users WHERE email=?').get(profiles[1].email).id;
  const guardianId = consentDb.prepare('SELECT id FROM users WHERE email=?').get('guardian@example.invalid').id;
  consentDb.prepare("UPDATE guardian_profiles SET verification_status='verified',verified_at=CURRENT_TIMESTAMP WHERE user_id=?").run(guardianId);
  for (const id of [memberOne,memberTwo]) {
    consentDb.prepare("INSERT INTO guardian_relationships(member_user_id,guardian_user_id,status,verified_at) VALUES (?,?,'verified',CURRENT_TIMESTAMP)").run(id,guardianId);
  }
  const insertConsent = consentDb.prepare("INSERT INTO consent_records(member_user_id,guardian_user_id,consent_by_user_id,consent_type,project_request_id,granted,expires_at) VALUES (?,?,?,'public_profile',NULL,1,?)");
  const expires = new Date(Date.now()+86400000).toISOString();
  const firstConsent = Number(insertConsent.run(memberOne,guardianId,guardianId,expires).lastInsertRowid);
  insertConsent.run(memberOne,guardianId,guardianId,expires); // duplicate active grant for same scope
  insertConsent.run(memberTwo,guardianId,guardianId,expires); // unrelated member must stay untouched
  consentDb.close();
  const guardianCsrf = await (await fetch(base+'/api/auth/csrf',{headers:{cookie:guardianCookie}})).json();
  const crossAccount = await fetch(base+'/api/consents/'+firstConsent+'/withdraw',{
    method:'POST',headers:{cookie:second,'x-csrf-token':(await (await fetch(base+'/api/auth/csrf',{headers:{cookie:second}})).json()).token}
  });
  assert.equal(crossAccount.status,404,'SEC-02 unrelated member cannot withdraw another member consent');
  const withdrawn = await fetch(base+'/api/consents/'+firstConsent+'/withdraw',{
    method:'POST',headers:{cookie:guardianCookie,'x-csrf-token':guardianCsrf.token}
  });
  assert.equal(withdrawn.status,200,'SEC-02 verified guardian may withdraw consent');
  const publicProfileAfterWithdrawal = await fetch(base+'/api/talent-profiles');
  assert.equal(publicProfileAfterWithdrawal.status,200,'SEC-02 public directory remains reachable');
  const profileRows = await publicProfileAfterWithdrawal.json();
  assert.equal(JSON.stringify(profileRows).includes('PKM-MOCK-MUSIC'),false,
    'SEC-02 withdrawn member must not appear in public profile results');
  const mediaUrlAfterWithdrawal = await fetch(base+'/api/media/999999/download-url',{
    method:'POST',headers:{cookie:guardianCookie,'x-csrf-token':guardianCsrf.token}
  });
  assert.equal(mediaUrlAfterWithdrawal.status,404,'SEC-02 nonexistent synthetic media remains inaccessible');
  const verifyConsent = new Database(dbPath,{readonly:true});
  const remaining = verifyConsent.prepare("SELECT COUNT(*) n FROM consent_records WHERE member_user_id=? AND consent_by_user_id=? AND consent_type='public_profile' AND granted=1 AND withdrawn_at IS NULL");
  const activeForFirst = remaining.get(memberOne,guardianId).n;
  const activeForSecond = remaining.get(memberTwo,guardianId).n;
  verifyConsent.close();
  assert.equal(activeForSecond,1,'SEC-02 withdrawal must not alter another member');
  assert.equal(activeForFirst,0,'SEC-02 withdrawal must revoke duplicate active consent for the same scope');
  console.log('PKM_SEC02_CONSENT_WITHDRAWAL_PASS duplicate scope, guardian authority, account isolation');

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

'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8');

test('Gate 1: isolated prototype requires test mode and separate storage', () => {
  const server = read('server.js');
  assert.match(server, /process\.env\.NODE_ENV\s*!==\s*'test'/);
  assert.match(server, /process\.env\.DATABASE_PATH/);
  assert.match(server, /process\.env\.UPLOAD_DIR/);
  assert.match(server, /Production requires a durable session store/);
});

test('Gate 1: member portal and comp card retain their existing entrypoints', () => {
  const portal = read('member-portal.html');
  const card = read('talent-card.js');
  const api = read('features-api.js');
  assert.match(portal, /data-feature-route="portfolio"/);
  assert.match(portal, /data-feature-route="membership"/);
  assert.match(card, /talent-card__label/);
  assert.match(api, /\/api\/profile\/portfolio-versions/);
});

test('Gate 1: existing guardian consent is fail-closed for missing guardian', () => {
  const server = read('server.js');
  assert.match(server, /function hasCurrentConsent\(/);
  assert.match(server, /if \(!guardian\) return false/);
  assert.match(server, /consent\.member_granted && consent\.guardian_granted/);
  assert.match(server, /UPDATE access_grants SET revoked_at/);
});

test('Gate 2: mock dataset uses reserved invalid email domain and isolated db', () => {
  const fixture = read('scripts/talent-card-mock-db.js');
  assert.match(fixture, /openSync\(databasePath, 'wx', 0o600\)/);
  assert.match(fixture, /@example\.invalid/);
  assert.doesNotMatch(fixture, /@gmail\.com|@outlook\.com|@hotmail\.com/i);
});

test('Gate 2: payment checkout stays disabled in prototype regression test', () => {
  const suite = read('tests/talent-card.test.js');
  assert.match(suite, /STRIPE_SECRET_KEY:\s*''/);
  assert.match(suite, /STRIPE_WEBHOOK_SECRET:\s*''/);
  assert.match(suite, /payment\.status,\s*503/);
});

test('Gate 2: existing API denies unauthenticated access', () => {
  const suite = read('tests/talent-card.test.js');
  assert.match(suite, /api\/profile/);
  assert.match(suite, /status,\s*401/);
});

test('Gate 2: public membership page does not claim registration is open', () => {
  const page = read('membership-plans/index.html');
  assert.match(page, /ยังไม่เปิดรับข้อมูลหรือสมัครสมาชิกในขณะนี้/);
});

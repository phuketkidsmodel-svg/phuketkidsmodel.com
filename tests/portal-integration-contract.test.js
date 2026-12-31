'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..');

test('member portal is content-only by default and never silently enables private APIs', () => {
  const html = fs.readFileSync(path.join(root, 'member-portal.html'), 'utf8');
  assert.match(html, /data-pkm-release="content-only"/);
  assert.match(html, /src="lib\/private-talent-card\.js"/);
  assert.match(html, /src="talent-card\.js"/);
  assert.ok(html.indexOf('src="lib/private-talent-card.js"') < html.indexOf('src="talent-card.js"'));
});
test('API client remains gated by explicit mock-test document flag', () => {
  const source = fs.readFileSync(path.join(root, 'features-api.js'), 'utf8');
  assert.match(source, /document\.documentElement\.dataset\.pkmRelease === 'mock-test'/);
});
test('comp card render path requires whitelisted mock projection', () => {
  const source = fs.readFileSync(path.join(root, 'talent-card.js'), 'utf8');
  assert.match(source, /PKM_PrivateTalentCard\?\.makePrivateTalentCard/);
  assert.match(source, /if \(!view\)/);
  assert.match(source, /render\(view, \{ memberUuid: view\.member_uuid \}, view\)/);
});
test('server requires isolated test paths for mock prototype', () => {
  const source = fs.readFileSync(path.join(root, 'server.js'), 'utf8');
  assert.match(source, /PKM_TALENT_CARD_PROTOTYPE === '1'/);
  assert.match(source, /process\.env\.NODE_ENV !== 'test'/);
  assert.match(source, /!process\.env\.DATABASE_PATH \|\| !process\.env\.UPLOAD_DIR/);
});

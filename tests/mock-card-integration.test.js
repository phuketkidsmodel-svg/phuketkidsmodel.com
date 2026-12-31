'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { simulatePrivateCardAccess } = require('../lib/mock-card-integration');
const now = new Date('2027-01-01T00:00:00Z');
const base = () => ({
  now, scope: 'project_portfolio',
  classification: { category: 'adult', reviewed: true },
  adult: { capacity: { status: 'verified', legalBasisReviewed: true, isAdult: true },
    consent: { scope: 'project_portfolio', granted: true, expiresAt: '2027-02-01' } },
  session: { user: { role: 'member', memberUuid: 'MOCK-1', displayName: 'Mock Talent' } },
  result: { talentCardPrototype: true, profile: { primary_talent: 'Music', date_of_birth: '2012-01-01', guardian_id: 9 } },
  hierarchy: { talents: [{ talent_name: 'Guitarist', private_notes: 'secret' }], achievements: [{ title: 'Approved', status: 'approved' }, { title: 'Pending', status: 'pending' }] }
});
const run = changes => simulatePrivateCardAccess({ ...base(), ...changes });
test('consented mock adult can preview sanitized card', () => {
  const response = run();
  assert.equal(response.status, 200);
  assert.equal(response.card.achievements.length, 1);
  assert.equal(JSON.stringify(response.card).includes('date_of_birth'), false);
  assert.equal(JSON.stringify(response.card).includes('private_notes'), false);
});
test('missing classification cannot expose card', () => {
  const response = run({ classification: null });
  assert.equal(response.status, 403);
  assert.equal(response.card, null);
});
test('withdrawn consent cannot expose card', () => {
  const fixture = base();
  fixture.adult.consent.withdrawn = true;
  const response = simulatePrivateCardAccess(fixture);
  assert.equal(response.status, 403);
  assert.equal(response.card, null);
});
test('unauthenticated session cannot expose card even with consent', () => {
  const response = run({ session: null });
  assert.equal(response.status, 403);
  assert.equal(response.card, null);
});
test('non-mock profile cannot expose card', () => {
  const response = run({ result: { ...base().result, talentCardPrototype: false } });
  assert.equal(response.status, 403);
  assert.equal(response.card, null);
});
test('unknown disclosure scope cannot expose card', () => {
  const response = run({ scope: 'media_download' });
  assert.equal(response.status, 403);
  assert.equal(response.card, null);
});

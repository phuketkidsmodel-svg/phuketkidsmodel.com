'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { makePrivateTalentCard } = require('../lib/private-talent-card');

const input = () => ({
  session: { user: { role: 'member', memberUuid: 'PKM-MOCK-1', displayName: 'Mock Person', email: 'secret@example.invalid', password_hash: 'secret' } },
  result: { talentCardPrototype: true, profile: { primary_talent: 'Music', summary: 'Guitar', date_of_birth: '2012-01-01', guardian_user_id: 44, consent_status: 'pending', payment_status: 'paid' } },
  hierarchy: { talents: [{ talent_name: 'Guitarist', level: 'Intermediate', private_notes: 'secret' }], achievements: [{ title: 'Approved', status: 'approved' }, { title: 'Pending', status: 'pending' }], photos: [{ title: 'Approved photo', status: 'approved', storage_path: '/private/image.jpg' }] }
});
test('uses authenticated mock profile and whitelists fields', () => {
  const card = makePrivateTalentCard(input());
  assert.equal(card.display_name, 'Mock Person');
  assert.equal(card.talents[0].talent_name, 'Guitarist');
  assert.deepEqual(card.achievements.map(a => a.title), ['Approved']);
  assert.equal(card.photos[0].title, 'Approved photo');
  const serialized = JSON.stringify(card);
  for (const sensitive of ['secret@example.invalid', 'password_hash', 'date_of_birth', 'guardian_user_id', 'consent_status', 'payment_status', 'storage_path', 'private_notes']) assert.equal(serialized.includes(sensitive), false, sensitive);
});
test('denies nonmember or nonmock profile', () => {
  const fixture = input();
  fixture.session.user.role = 'guardian';
  assert.equal(makePrivateTalentCard(fixture), null);
  fixture.session.user.role = 'member';
  fixture.result.talentCardPrototype = false;
  assert.equal(makePrivateTalentCard(fixture), null);
});
test('denies missing hierarchy and malformed records', () => {
  const fixture = input();
  fixture.hierarchy = {};
  assert.equal(makePrivateTalentCard(fixture), null);
});

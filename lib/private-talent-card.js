'use strict';

/**
 * Private, mock-test-only Comp Card view model.
 * Never expose this projection as a public API without consent + legal review.
 * Whitelist rather than spread source objects (which contain sensitive fields).
 */
function makePrivateTalentCard({ session, result, hierarchy }) {
  if (!session || !session.user || session.user.role !== 'member' ||
      !result || result.talentCardPrototype !== true || !result.profile ||
      !hierarchy || !Array.isArray(hierarchy.talents) || !Array.isArray(hierarchy.achievements)) {
    return null;
  }
  const profile = result.profile;
  const user = session.user;
  const clean = value => typeof value === 'string' ? value.trim().slice(0, 500) : '';
  return {
    display_name: clean(profile.display_name || user.displayName),
    primary_talent: clean(profile.primary_talent),
    summary: clean(profile.summary),
    updated_at: clean(profile.updated_at),
    member_uuid: clean(user.memberUuid),
    talents: hierarchy.talents.filter(t => t && typeof t.talent_name === 'string')
      .slice(0, 20).map(t => ({ talent_name: clean(t.talent_name), level: clean(t.level) })),
    achievements: hierarchy.achievements.filter(a => a && a.status === 'approved' && typeof a.title === 'string')
      .slice(0, 20).map(a => ({ title: clean(a.title), status: 'approved' })),
    photos: Array.isArray(hierarchy.photos) ? hierarchy.photos.filter(p => p && p.status === 'approved')
      .slice(0, 10).map(p => ({ title: clean(p.title), status: 'approved' })) : []
  };
}
if (typeof module !== 'undefined' && module.exports) module.exports = { makePrivateTalentCard };
if (typeof window !== 'undefined') window.PKM_PrivateTalentCard = { makePrivateTalentCard };

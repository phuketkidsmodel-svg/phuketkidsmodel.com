'use strict';
const { evaluateDisclosure } = require('./disclosure-policy');
const { makePrivateTalentCard } = require('./private-talent-card');

/**
 * Isolated in-memory integration seam for synthetic QA only.
 * No Express route, DB writes, media URLs, network calls, or live access grants.
 */
function simulatePrivateCardAccess({ classification, guardian, adult, scope, session, result, hierarchy, now } = {}) {
  if (scope !== 'project_portfolio' && scope !== 'public_profile') {
    return { status: 403, reason: 'INVALID_SCOPE', card: null };
  }
  const decision = evaluateDisclosure({ classification, guardian, adult, scope, now });
  if (!decision.allowed) return { status: 403, reason: decision.reason, card: null };
  const card = makePrivateTalentCard({ session, result, hierarchy });
  if (!card) return { status: 403, reason: 'PRIVATE_MOCK_CARD_UNAVAILABLE', card: null };
  return { status: 200, reason: 'MOCK_PREVIEW_ONLY', card };
}
module.exports = { simulatePrivateCardAccess };

'use strict';

/**
 * Adult consent decision prototype for isolated Gate 1/2 tests.
 * No legal-age inference and no live API wiring.
 * Capacity must be explicitly verified under an approved legal policy.
 */
function evaluateAdultConsent({ capacity, consent, scope, now = new Date() }) {
  if (!['public_profile', 'project_portfolio'].includes(scope)) return { allowed: false, reason: 'INVALID_SCOPE' };
  if (!capacity || capacity.status !== 'verified' || capacity.legalBasisReviewed !== true ||
      capacity.isAdult !== true || capacity.disputed === true) {
    return { allowed: false, reason: 'ADULT_CAPACITY_UNVERIFIED' };
  }
  if (!consent || consent.scope !== scope || consent.granted !== true ||
      consent.withdrawn === true || !consent.expiresAt ||
      !Number.isFinite(Date.parse(consent.expiresAt)) ||
      Date.parse(consent.expiresAt) <= now.getTime()) {
    return { allowed: false, reason: 'VALID_ADULT_CONSENT_REQUIRED' };
  }
  return { allowed: true, reason: 'VALIDATED_FOR_TEST_ONLY' };
}

module.exports = { evaluateAdultConsent };

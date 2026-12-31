'use strict';

/**
 * Gate 1/2 policy prototype only. No live consent or publication endpoint uses
 * this module until legal/privacy review, migration and explicit approval.
 * A verified relationship alone is NOT proof of legal authority.
 */
function evaluateGuardianAuthority({ memberConsent, guardianAuthorities, scope, now = new Date() }) {
  if (!['public_profile', 'project_portfolio'].includes(scope)) return { allowed: false, reason: 'INVALID_SCOPE' };
  if (!memberConsent || memberConsent.granted !== true || memberConsent.withdrawn === true ||
      !memberConsent.expiresAt || !Number.isFinite(Date.parse(memberConsent.expiresAt)) ||
      Date.parse(memberConsent.expiresAt) <= now.getTime()) {
    return { allowed: false, reason: 'MEMBER_CONSENT_REQUIRED' };
  }
  if (!Array.isArray(guardianAuthorities) || guardianAuthorities.length === 0) {
    return { allowed: false, reason: 'LEGAL_AUTHORITY_UNVERIFIED' };
  }
  // No automatic choice of newest guardian or fallback to relationship_type.
  // Multiple authority records require explicit adjudication of the authorized actor.
  const authorized = guardianAuthorities.filter(a =>
    a && a.legalAuthorityVerified === true && a.status === 'active' &&
    a.scope === scope && a.consentGranted === true && a.consentWithdrawn !== true &&
    a.consentExpiresAt && Number.isFinite(Date.parse(a.consentExpiresAt)) &&
    Date.parse(a.consentExpiresAt) > now.getTime()
  );
  if (authorized.length !== 1 || guardianAuthorities.length !== 1) {
    return { allowed: false, reason: 'LEGAL_AUTHORITY_UNVERIFIED_OR_AMBIGUOUS' };
  }
  return { allowed: true, reason: 'VALIDATED_FOR_TEST_ONLY' };
}
module.exports = { evaluateGuardianAuthority };

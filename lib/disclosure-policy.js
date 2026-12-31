'use strict';
const { evaluateGuardianAuthority } = require('./guardian-authority-policy');
const { evaluateAdultConsent } = require('./adult-consent-policy');

/**
 * Prototype disclosure gate. NEVER connect to production without legal review.
 * Classification is supplied by reviewed authority evidence, not inferred from DOB.
 * Unknown, disputed, and conflicting classifications always deny.
 */
function evaluateDisclosure({ classification, guardian, adult, scope, now = new Date() } = {}) {
  if (!['public_profile', 'project_portfolio'].includes(scope)) {
    return { allowed: false, reason: 'INVALID_SCOPE' };
  }
  if (!classification || classification.reviewed !== true ||
      classification.disputed === true ||
      !['adult', 'guardian_required'].includes(classification.category)) {
    return { allowed: false, reason: 'CLASSIFICATION_UNVERIFIED' };
  }
  if (classification.category === 'adult') {
    if (guardian && guardian.activeClaim === true) {
      return { allowed: false, reason: 'CONFLICTING_AUTHORITY' };
    }
    return evaluateAdultConsent({ ...(adult || {}), scope, now });
  }
  if (adult && adult.activeClaim === true) {
    return { allowed: false, reason: 'CONFLICTING_AUTHORITY' };
  }
  return evaluateGuardianAuthority({ ...(guardian || {}), scope, now });
}
module.exports = { evaluateDisclosure };

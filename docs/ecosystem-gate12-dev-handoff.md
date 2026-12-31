# PKM Ecosystem — Gate 1/2 DEV Integration Checklist

Status: IN PROGRESS / NOT RELEASED. This file is a DEV-only engineering handoff, not a QA pass.

## Source of truth
- Baseline: `dev/membership-v41-review-20261229`.
- Active implementation: `dev/talent-ecosystem-gate12-20261231`.
- Do not merge or deploy, touch `main`, enable real payments, or use real personal data.
- Existing `db.js`, `server.js`, `features-api.js`, and `member-portal.html` are authoritative until each change is separately reviewed.

## Completed in this branch
- Static preflight suite: `tests/ecosystem-gate12-preflight.test.js`.
- Guardian legal authority decision prototype and synthetic test matrix.
- Adult capacity/consent decision prototype and synthetic test matrix.
- Neither consent prototype is connected to an API. A verified guardian relationship in the existing backend must NOT be treated as verified legal authority.

## Next implementation slices
1. Add a canonical read-only member profile/comp-card presenter consuming the existing authenticated profile and portfolio APIs; no duplicate member database or client-side source of truth.
2. Keep private birth date, guardian IDs, payment status and consent evidence out of public comp-card payloads.
3. Define explicit legal authority adjudication, dispute, and revocation records before wiring consent policy to live routes. Do not infer adulthood from age alone; legal review required.
4. Add isolated fixture-backed integration tests for membership -> profile -> portfolio -> card and for consent denial -> employer/media access denied.
5. Run `npm test` and `npm run check` in a clean isolated environment with `NODE_ENV=test`, unique temporary `DATABASE_PATH` and `UPLOAD_DIR`, no Stripe credentials, and no real user data.
6. Test iPhone/mobile UI and accessibility separately; record screenshots and failed cases.

## Required QA evidence
Record branch + commit SHA, Node version, dependency install status, exact test commands, exit codes, pass/fail/skipped counts, logs, screenshots, and any blocked cases. Do not label tests passed based solely on committed test source.

## Owner gates
- Gate 1/2 development and synthetic testing authorized.
- Legal/privacy policy approval, merge, deployment, real registration, real payment, and costs are NOT authorized.

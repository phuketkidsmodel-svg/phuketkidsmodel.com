# PKM Unified Studio & Membership Integration 2027
**Version:** V0.1 — Integration Blueprint / Owner Review
**Date:** 2026-12-31
**Branch:** `dev/talent-ecosystem-gate12-20261231`
**Status:** PLAN ONLY — NO MERGE, NO DEPLOY, NO LIVE DATA, NO EXTRA COST

## Outcome / definition of done
A single mobile-first owner experience for PKM Studio that can navigate, inspect and administer approved operational modules. Membership remains a separately authorized member experience; a shared integration contract connects the two without copying member data into browser localStorage. No live registration, payments, or personal data until all gates are approved.

## Source-of-truth / no duplicate systems
- Preserve the approved Membership V41 baseline; do not replace it with Studio mock UI.
- Reuse existing Express/SQLite backend, authentication, RBAC, profiles, consent records, portfolio versions, and membership models after read-only schema review.
- Preserve `member-portal.html` content-only public release boundary.
- Preserve `features-api.js` mock-test guard and private-card whitelist.
- Studio V1 (`studio/index.html`) is a standalone mock-only prototype. Its localStorage is **never** authoritative member data.
- Respect paused V42 and standalone Talent Discovery project; do not resume either implicitly.

## Information architecture
**Owner Studio:** Overview | Projects & Tasks | Talent Operations | Membership Review | Portfolio Review | Consent Review | Finance Status | Settings & QA.
**Member Portal:** Sign-in | My Profile | My Membership | Portfolio | Consent | Opportunities (only after approved).
**Public website:** Home | Our Story | Talent Showcase | Membership information | Contact. No live member APIs in content-only mode.

## Integration contracts / security
1. Single server-side session authority, no client-supplied role trust.
2. Read-only owner summary adapter from existing authorized APIs; whitelist fields, redact contact/identity information by default.
3. Separate explicit role checks for owner, staff, member, verified guardian, and authorized employer; fail closed.
4. Every member disclosure must pass reviewed classification and legally verified authority/consent; unresolved or conflicting claims deny.
5. Membership state is not payment confirmation; payment webhooks, refunds, entitlements and receipts require separate Gate review.
6. Private uploads and signed URLs are not stored in browser localStorage, and revoke/expiry behavior must be tested.
7. No real user data, email, payment or production tokens in synthetic QA.

## Delivery slices
**Slice A — Studio usability:** refine mobile navigation, project/task CRUD with synthetic records, empty/error/loading states, reload persistence and export/import mock data. Do not market browser localStorage as cloud sync.
**Slice B — Membership bridge (mock):** map member ID, plan, entitlement status and renewal state to read-only Studio widgets; no payment processing.
**Slice C — Talent/Portfolio bridge (mock):** reuse private card projection and existing portfolio model with consent gate; verify access denial.
**Slice D — Owner operations (mock):** review queues, status transitions, audit-event schema and safe role-based dashboard.
**Slice E — Browser QA:** Chromium mobile/desktop plus manual Safari iPhone acceptance; login, logout, data isolation, reload, accessibility and offline/error states.
**Slice F — Security & legal:** Thai legal review of age/capacity, guardianship authority, privacy notices, retention, DSAR, consent withdrawal, audit logs, backup/recovery, hosting and secrets.
**Slice G — Release readiness:** budget check, infrastructure choice, data migration plan, staged rollout and rollback plan. No release without explicit approval.

## Gates
- **Gate 1 DEV build:** existing authorization permits isolated code and tests on DEV only.
- **Gate 2 synthetic QA:** GitHub Actions checks, isolated Express/SQLite, Chromium mobile/desktop, iPhone manual UAT; store evidence by commit SHA. Passing tests alone is not approval to launch.
- **Gate 3 owner acceptance:** owner confirms UI/UX, task flows, data boundaries and accessibility after evidence review. No implicit merge.
- **Gate 4 live launch:** separate explicit authorization after legal/privacy, security, hosting, payment and cost review; only then consider merge/deploy.

## Acceptance checklist
- [ ] Studio usable from iPhone Safari via approved private test delivery (not currently hosted).
- [ ] Add/edit/delete/search/status mock tasks, reload persists in same browser; clear explanation of storage limitations.
- [ ] Membership V41 visual/functional regression passes.
- [ ] Owner/member/guardian/employer permissions denied by default; no cross-account leakage.
- [ ] Consent withdrawal blocks disclosure and signed media access.
- [ ] No live personal forms, payments or emails enabled in demo.
- [ ] All QA jobs green on exact commit; mobile Safari manually checked.
- [ ] Legal/privacy and budget approvals documented before Gate 4.

## Open decisions (not authorized)
- Private iPhone preview hosting mechanism and access control; GitHub Pages is public even on a DEV branch and is **not** a private environment.
- Secure backend hosting and persistence, budget, backups, legal/privacy review and actual account onboarding.
- Whether and when to merge or deploy after Gate 3.

## Immediate next step
Read-only audit of existing owner/admin API and Membership V41 integration points; create mock-only adapter and integration tests on DEV. No production changes.

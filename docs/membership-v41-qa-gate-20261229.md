# PKM Membership V41 — QA Gate (updated 29 Dec 2026)

**Release status: HOLD — draft PR #3, do not merge or deploy.**

## Verified with GitHub evidence
- D-047 approved V41 as the design/content baseline.
- Draft PR: https://github.com/phuketkidsmodel-svg/phuketkidsmodel.com/pull/3
- GitHub Actions PKM Backend QA run #96: https://github.com/phuketkidsmodel-svg/phuketkidsmodel.com/actions/runs/52437266100
- Run #96 conclusion **success** on commit `fed63cbead6ea8cdcd2a47c96f546034a8b8a942`.
- Jobs **Express and SQLite integration**, **Browser QA - mobile**, and **Browser QA - desktop** all concluded **success**. Offline website review package was **skipped**, not passed.
- Previous failures were traced to the expected English heading `Membership plans and annual pricing` versus changed `Founding Membership 2027`; heading was restored while keeping Founding price information.
- The branch contains 18 comparison feature rows, both Founding and regular prices, and isolated V41 styles. Browser QA passing does not prove visual parity with the approved V41 prototype.
- The approved local V41 HTML prototype was rendered in Chromium at 390x844 and 1440x900 without document-level horizontal overflow; this is a **prototype-only** check, not a test of live Safari.
- The membership-plans page references `locale-shared.js` and `membership-locale.js` for TH/EN. The branch has not been verified for all planned language variants.

## Additional source audit (29 Dec 2026)
- PKM Backend QA run #98: https://github.com/phuketkidsmodel-svg/phuketkidsmodel.com/actions/runs/52437558914 — **success** on documentation commit `4d20f962996ba2955df40832d7a3cd586dd63df9`.
- Run #98 jobs: desktop Browser QA **success**, mobile Browser QA **success**, Express and SQLite **success**; Offline website review package **skipped**.
- Direct inspection of `membership-plans/index.html`: **no `<form>` elements**, no iframe, and only one image element, the PKM brand logo. Thus the full multigenerational people imagery of the V41 creative concept is **not yet implemented on this page**. This is a visual/content gap, not a browser test failure.
- The page explicitly says registration and payment are not yet open. This does **not** establish that every other route or backend is disabled; production enrollment remains a separate gate.
- `locale-shared.js` currently offers only TH and EN in its selector; Chinese and Russian catalog entries are not selectable. Do not claim 4-language availability.
- Direct source inspection found no `OpenArt`, `watermark`, `V34`, or `offline` strings in `membership-plans/index.html` or the scoped V41 stylesheet. This does **not** clear rights for external creative assets or prove that all inherited styles are free of legacy content.

## Remaining release blockers (human/visual QA)
1. Compare **actual branch-rendered** membership-plans page against approved V41 at 320px, 390px, 768px and 1440px. Validate typography, image crop, 4-column comparison readability, gold CTA, keyboard focus, and screen-reader labels. Passing automated browser QA does not replace this.
2. Validate TH/EN copy and switcher on real iPhone Safari; reconcile any planned Chinese/Russian language scope against D-021 and newer Owner decisions.
3. Clear all media licensing and child/guardian consent before using imagery; V41 prototype reference reportedly shows OpenArt watermark. Do not copy unlicensed prototype media into the public site.
4. Remove any old V34/offline-review banner from final published creative, if still present. Avoid shipping review-only text.
5. Confirm membership enrollment, real account onboarding, and payments remain disabled pending separate privacy/security/backend approvals. Existing test-only browser login is not proof of production readiness.
6. Obtain explicit Owner final visual acceptance and explicit merge/deploy approval.

## Change-control decision
CI run #98 **PASS** (for commit `4d20f962`); release gate **HOLD**. A new docs-only commit may trigger another CI run; verify that separately before citing it as passed. Preserve `main`, keep PR #3 as Draft, no production deploy, no extra cost.

## Free Talent Registration — proposed service specification (Owner approved preview direction)
- Preview copy added in commit 93d0fc0ad1048ddab5681589f7e8447cd0dbcf36. QA #106: https://github.com/phuketkidsmodel-svg/phuketkidsmodel.com/actions/runs/52457203690 — success. No form added; 18 paid comparison rows retained.
- Free registration is a private intake pathway, not a fourth paid tier. No guaranteed work, public listing, paid entitlement, or automatic upgrade.
- Owner direction: Free and paid members use one comprehensive Master Talent Profile and one Talent ID. All applicable applicant fields require a valid answer; explicit none/not applicable is accepted only where appropriate. No blank required fields. Do not collect unnecessary identifiers, exact addresses, school details or financial information at intake.
- Profile domains: identity, age-appropriate physical attributes relevant to work, location/mobility, talent categories, skills, training, experience, achievements, photo portfolio, video portfolio, character, work preferences, availability, private contact, guardian, consent/media rights, staff assessment and membership/management. Staff-only fields are not applicant requirements. Conditional fields depend on age and work category; no unnecessary child measurements.
- Separate completeness (100% applicable required fields), accuracy verification, consent and availability. Status: DRAFT → COMPLETE → UNDER REVIEW → VERIFIED → AVAILABLE FOR MATCHING only when consent and availability are current. Missing or expired consent blocks matching and sharing. Maintain correction, withdrawal, deletion and last-confirmed dates.
- Searchable structured fields: age range, relevant attributes, skills, languages, broad location, travel readiness, availability and work preferences. Internal authorized matching only; no public contact details or automatic disclosure. Free users have the same data standard, not the same paid service entitlements. Essential corrections and privacy requests are not subject to paid update quotas.
- Acceptance criteria: reject missing applicable required fields, invalid values and inappropriate N/A; accept legitimate no experience/awards; test age/category branching, duplicate prevention, stale availability, revoked consent, access controls and separation of completeness from verification. Existing schema mapping and legal/privacy review remain prerequisites.
- Proposed lifecycle: draft → submitted → consent pending → internal review → accepted private record → optional separately approved public profile. Rejection, withdrawal, correction and deletion requests must be supported. No automatic publication.
- Minor accounts: guardian-led intake, verified authority and age-appropriate assent where applicable; separate consent for public media and each external sharing purpose. Confirm legal requirements before launch.
- Access: authorized PKM staff only, least privilege, audit trail, no public contact details; partner access only to separately approved materials. Define retention/deletion schedule, privacy notice and incident response before collection.
- Paid membership remains Essential/Premier/Signature at existing approved prices. Comp Card production, assessment, training and management are separate proposed services subject to scope and Rate Card approval; no mandatory upsell.
- Acceptance tests before activation: consent gates, unauthorized access denial, withdrawal/unpublish, deletion workflow, data minimization, duplicate handling, bilingual notices, mobile accessibility, no real payment or enrollment until explicit Owner authorization.
- This is a draft implementation specification, not legal approval or a deployed data system. Reconcile with central decision register and existing privacy/backend policies before implementation; no new central register created.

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

## Remaining release blockers (human/visual QA)
1. Compare **actual branch-rendered** membership-plans page against approved V41 at 320px, 390px, 768px and 1440px. Validate typography, image crop, 4-column comparison readability, gold CTA, keyboard focus, and screen-reader labels. Passing automated browser QA does not replace this.
2. Validate TH/EN copy and switcher on real iPhone Safari; reconcile any planned Chinese/Russian language scope against D-021 and newer Owner decisions.
3. Clear all media licensing and child/guardian consent before using imagery; V41 prototype reference reportedly shows OpenArt watermark. Do not copy unlicensed prototype media into the public site.
4. Remove any old V34/offline-review banner from final published creative, if still present. Avoid shipping review-only text.
5. Confirm membership enrollment, real account onboarding, and payments remain disabled pending separate privacy/security/backend approvals. Existing test-only browser login is not proof of production readiness.
6. Obtain explicit Owner final visual acceptance and explicit merge/deploy approval.

## Change-control decision
CI **PASS**; release gate **HOLD**. Preserve `main`, keep PR #3 as Draft, no production deploy, no extra cost.

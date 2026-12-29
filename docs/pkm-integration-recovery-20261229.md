# PKM Website Integration & Recovery — checkpoint 29 December 2026

**Status: review only; no merge to main, GitHub Pages deployment, production enrollment, payment, custom domain, or new paid service.** Owner approved integration and QA before a separate merge decision.

## Pinned inputs
- Main: `5f49cc7a3455e9f9335ce9b92df7c0b66f370db4` (includes RESTART V36, PR #4).
- D-046: `9b209ee8659bc4be81f325ca5e9c07391b45a635` — preserve main RESTART link and carry the two editorial-copy changes on homepage and Our Story.
- D-047: `2fda0cb20e2d5ad9142380b8d8f28d781cc4fbd3` — select only public membership pages, scoped CSS and locale JS; refer to [V41 QA gate](https://github.com/phuketkidsmodel-svg/phuketkidsmodel.com/blob/dev/membership-v41-review-20261229/docs/membership-v41-qa-gate-20261229.md) and draft PR #3. Design/content baseline is approved; visual parity, media rights and release acceptance are not.
- V42 Talent Experience prototype is saved separately; it is not a verified GitHub release. Do not import unreviewed images or claim V42 is integrated.
- SEC-02 closeout: `7c8376982596a3a4c91372dc1a42564f98165bcf` — owner-approved DEV QA only; separate security and production gate. See [QA closeout](https://github.com/phuketkidsmodel-svg/phuketkidsmodel.com/blob/dev/sec-02-consent-verification-20261225/docs/security/SEC-02-QA-CLOSEOUT-2026-12-25.md).

## Integrated content
- Home: direct membership menu and package link; preserve RESTART and other existing navigation. Scope menu responsive breakpoint to the integrated home; preserve all original source files elsewhere.
- Core Purpose and D-006 tagline without final punctuation.
- Membership and plans: V41 content, free talent registration description (not a form), three pricing tiers unchanged from the source, 18 benefits, gold focus styles, TH/EN controls. Use relative home link so integration preview stays in its own revision. No member imagery copied.
- Maintain existing content-only release attribute, both HTML fieldsets hidden and disabled, and existing API guard. Membership plans contain no form. No backend, account, pricing configuration, secret, payment or workflow modified.
- Add Browser QA assertions for direct navigation, static form closure, no member API calls, Return Home, and RESTART link. Existing CI uses synthetic accounts only and blank Stripe keys. Automated browser QA covers 390 and 1440; real iPhone/desktop owner acceptance remains required.

## Full branch audit (before integration)
Counts compare each existing branch with Main; overlap is substantial, not independent feature counts. 29 branches including Main, 23 with unique commits. Original branches are preserved. No bulk merge or branch deletion.
| Branch | Ahead | Behind | Changed files | Disposition |
|---|---:|---:|---:|---|
| `codex/mobile-home-first-screen` | 0 | 62 | 0 | No unique commits; preserved |
| `codex/pkm-creative-gallery-v271-20261215` | 1 | 11 | 1 | Isolated preview; owner release evidence pending |
| `codex/pkm-digital-studio-v04-20261215` | 6 | 11 | 12 | HOLD: overlapping DEV stack; verify approval, requirements and dependencies |
| `codex/pkm-homepage-brand-mobile-20261213` | 0 | 11 | 0 | No unique commits; preserved |
| `codex/pkm-media-foundation-20261214` | 0 | 29 | 0 | No unique commits; preserved |
| `codex/pkm-media-intake-v063-20261215` | 16 | 11 | 21 | HOLD: overlapping DEV stack; verify approval, requirements and dependencies |
| `codex/pkm-media-production-v065-20261215` | 18 | 11 | 23 | HOLD: overlapping DEV stack; verify approval, requirements and dependencies |
| `codex/pkm-media-v064-20261215` | 16 | 11 | 22 | HOLD: overlapping DEV stack; verify approval, requirements and dependencies |
| `codex/pkm-member-journey-v06-20261215` | 13 | 11 | 18 | HOLD: overlapping DEV stack; verify approval, requirements and dependencies |
| `codex/pkm-membership-entry-20261215` | 11 | 11 | 18 | HOLD: overlapping DEV stack; verify approval, requirements and dependencies |
| `codex/pkm-onboarding-v062-20261215` | 14 | 11 | 20 | HOLD: overlapping DEV stack; verify approval, requirements and dependencies |
| `codex/pkm-operations-v03-integration-20261215` | 4 | 11 | 10 | HOLD: overlapping DEV stack; verify approval, requirements and dependencies |
| `codex/pkm-operations-v03-qa-20261215` | 1 | 11 | 1 | HOLD: overlapping DEV stack; verify approval, requirements and dependencies |
| `codex/pkm-operations-v05-20261215` | 8 | 11 | 14 | HOLD: overlapping DEV stack; verify approval, requirements and dependencies |
| `codex/pkm-operations-v051-20261215` | 10 | 11 | 14 | HOLD: overlapping DEV stack; verify approval, requirements and dependencies |
| `codex/pkm-representation-v063-20261215` | 15 | 11 | 22 | HOLD: overlapping DEV stack; verify approval, requirements and dependencies |
| `codex/pkm-review-v0651-20261215` | 19 | 11 | 23 | HOLD: overlapping DEV stack; verify approval, requirements and dependencies |
| `codex/pkm-talent-review-v066-20261215` | 20 | 11 | 26 | HOLD: overlapping DEV stack; verify approval, requirements and dependencies |
| `codex/pkm-talent-taxonomy-v066-20261215` | 19 | 11 | 26 | HOLD: overlapping DEV stack; verify approval, requirements and dependencies |
| `codex/pkm-young-showcase-v067-20261215` | 24 | 11 | 56 | HOLD: overlapping DEV stack; verify approval, requirements and dependencies |
| `codex/refine-homepage-hero` | 0 | 60 | 0 | No unique commits; preserved |
| `dev/core-purpose-d046-20261228` | 2 | 11 | 2 | D-046 editorial changes integrated |
| `dev/membership-v41-review-20261229` | 27 | 11 | 9 | Selected public V41 files only; admin/server work HOLD |
| `dev/qa-01-membership-navigation-20261225` | 25 | 11 | 56 | HOLD: overlapping DEV stack; verify approval, requirements and dependencies |
| `dev/qa-02-media-template-20261225` | 26 | 11 | 56 | HOLD: overlapping DEV stack; verify approval, requirements and dependencies |
| `dev/restart-artist-booking-v01` | 0 | 1 | 0 | No unique commits; preserved |
| `dev/sec-01-csp-20261225` | 29 | 11 | 56 | HOLD: overlapping DEV stack; verify approval, requirements and dependencies |
| `dev/sec-02-consent-verification-20261225` | 37 | 11 | 58 | DEV QA closeout evidence; backend stack HOLD |

## Release gate / next steps
- Static source checks and existing CI on this integration revision. Local Chromium executable unavailable, so no local rendered-browser pass asserted.
- Review actual V41 visual parity including multigeneration imagery (licensed and consented only); Thai/English fonts and mobile safe zone, separate assessment of Chinese/Russian. V42 requires owner QA.
- Inventory the approved commit(s) within the overlapping Talent Discovery/Showcase, Creative Gallery, Media, operations and consent stacks. Separate public content from internal APIs and private data; resolve conflicts against this integration revision. Do not assume a development or QA pass equals release approval.
- Owner review required before any merge. Main and existing draft PR #3 unchanged.

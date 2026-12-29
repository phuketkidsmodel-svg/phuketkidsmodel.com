# PKM Membership V41 — QA Gate (29 Dec 2026)

Status: **Review only — NOT READY TO MERGE OR DEPLOY**.

## Verified
- D-047 in Master Decision Log approves V41 as the editorial/design baseline.
- GitHub branch contains membership-plans/index.html and isolated pkm-v41-review.css.
- Source comparison table contains 18 feature rows.
- Both regular and Founding prices are present; registration/payment remains unavailable.
- Local approved V41 HTML was rendered with Chromium via set_content at 390x844 and 1440x900: no document-level horizontal overflow, 18 comparison rows.

## Unresolved / must fix before approval
1. The V41 reference screenshot visibly contains an old 'Membership V34 / Offline review' banner; review and remove stale prototype labeling before publication.
2. The V41 reference screenshot contains an OpenArt watermark on its hero media. Confirm media licensing and replace with a cleared asset before publication.
3. The V41 reference screenshot still has a blue CTA, not the approved Champagne Gold CTA. Reconcile visual parity.
4. GitHub branch has NOT been browser-rendered end-to-end; responsive behavior, language switching, link navigation, focus, contrast and actual Safari/iPhone QA are pending.
5. Ensure no personal-data forms, account access, or payment features are enabled without separate approval and backend/consent QA.
6. Check inherited CSS for red/pink accent leakage and verify 4-column comparison table in mobile Safari.

## Release rule
Do not merge into main or deploy without visual QA, content/rights clearance and Owner approval. No new expense authorized.

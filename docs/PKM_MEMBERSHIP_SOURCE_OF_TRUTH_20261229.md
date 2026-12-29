# PKM Membership — Source of Truth / Recovery Register

Updated: 2026-12-29. Status: INTEGRATION IN PROGRESS — NOT RELEASED.

## Authority order
1. **V42 Talent Experience Review** — latest recovered full standalone visual HTML, ~7 MB, with embedded assets. **Design reference only; not yet signed off for production**. Original file: `PKM_Membership_V42_Talent_Experience_Review.html` (stored outside this GitHub repository). DO NOT recreate it from memory or treat the GitHub membership-plans page as equivalent.
2. **V41 Focus Border Review** — last explicitly approved design baseline. Preserve the focus-border fix.
3. **membership-plans/index.html** — integration implementation, **PARTIAL**, not canonical design. Commit `57a267dcdd7dfbab124958a672b9da8f52d3052b` only added selected V42 text and is NOT full V42.
4. **membership.html** — navigation/legacy entry; not the latest design.

## V42 inventory verified from the recovered source
- Brand film 0:08, TH/EN, multi-generation talent, career/skill categories.
- Why Comp Card, Beyond the Profile, Talent Has No Single Look.
- Membership benefits, Founding Membership 2027, 18-row comparison.
- Opportunity Hub, FAQ, Privacy & Consent, enquiry.
- Founding prices/year: Essential THB 999; Premier THB 1,999; Signature THB 3,999. Standard prices/year: THB 1,299 / 2,499 / 4,999.
- No live registration or payment. No guaranteed bookings. Minor consent requirements apply.

## Release gates (do not mark completed without evidence)
- [ ] Import full V42 layout, styles, scripts and embedded media into integration branch; preserve V41 approved fixes.
- [ ] Verify TH/EN switch, pricing, 18 benefit rows, navigation and no active signup/payment.
- [ ] Verify responsive rendering on mobile and desktop, accessibility, media loading and consent copy.
- [ ] Review full website navigation/integration; obtain explicit approval for release.
- [ ] Merge/deploy only after approval and verification.

## Change discipline
Never replace the approved visual reference with an older GitHub implementation. Track design reference, implementation and published release separately. No new payments, signup activation, third-party outreach, or cost without approval.

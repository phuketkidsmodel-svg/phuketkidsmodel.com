# PKM ONE DEV Integration Audit — 2027-01-01

Status: PARTIAL / QA BLOCKED on verified font assets. No merge or deploy.

## Existing back-office structure
- `admin.html` loads `style.css`, `fonts.css`, `features.css`, `admin.css`, and administrative scripts.
- `fonts.css` currently defines LINE Seed Sans TH and Plus Jakarta Sans. These are NOT the approved PKM ONE typography.
- `admin.html` has content-only release guards and hidden/disabled authentication forms; preserve them.
- `admin.css` is designed for the existing dark theme. Do not replace wholesale with minimalist tokens.
- Existing RESTART V36 is ON HOLD; leave untouched.

## Integration decision
- Shared design tokens are in `pkm-one/design-system/tokens.css`.
- Use the dedicated `pkm-one/design-system/preview.html` to check scoped styles before connecting any admin route.
- Approved typography: Noto Sans Thai (Thai), Liberation Sans (Latin/numbers).
- Repo inspection found no confirmed approved WOFF2 assets for these fonts. Do not claim correct rendering until both font assets are installed and computed-font checks pass.
- Avoid linking tokens to `admin.html` until verified fonts and scope review are complete; the current admin access guards are security-sensitive.

## Acceptance checklist
[ ] Approved self-hosted WOFF2 font assets + license notices
[ ] Explicit @font-face for both families and weights
[ ] Thai and English mixed-script checks
[ ] Safari iPhone and Windows visual checks
[ ] Admin route regression checks (auth gates, no real data)
[ ] Five creative tools tested end-to-end
[ ] Owner approval for further integration and release

No real member data, prices, payment changes, branch merge, or deployment.

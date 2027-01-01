# PKM ONE Global Design System V1
Status: DEV design standard only — not deployed, not merged

Typography is mandatory: Noto Sans Thai for Thai, Liberation Sans for English and numerals. Both families now have self-hosted TTF assets reused from the RESTART DEV embedded fonts. CSS @font-face is installed. Real browser font loading and iPhone Safari / Windows visual QA are still required. Font license documentation should be checked before any production release. Apply language tags to mixed-script regions.

Use `pkm-one/design-system/tokens.css` only under the `.pkm-one` root. Do not override the public PKM/RESTART brand CSS or any ON HOLD modules. All new PKM ONE admin screens should use the same tokens, components, focus states and responsive breakpoints.

Acceptance gates: verify font rendering; 320/390/768/1440 widths; navigation across five tools; form input, preview, reset and export; accessibility and no private data in public repo. Owner review before merge/deploy, no additional spending.

Integration source: dev/pkm-website-integration-recovery-20261229. The legacy public website stylesheet is intentionally unchanged.

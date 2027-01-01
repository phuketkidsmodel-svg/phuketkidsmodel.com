# PKM ONE Global Design System V1
Status: DEV design standard only — not deployed, not merged

Thai uses Noto Sans Thai 2.000 and Latin letters and numerals use Liberation Sans 2.1.5. Both families use the locally served regular and bold TTF files. Both redistribute under the SIL Open Font License 1.1. See the accompanying [Noto notice](fonts/Noto-LICENSE.txt) and [Liberation notice](fonts/Liberation-LICENSE.txt). Apply language tags to mixed-script regions.

Use `pkm-one/design-system/tokens.css` only under the `.pkm-one` root. Do not override the public PKM/RESTART brand CSS or any ON HOLD modules. All new PKM ONE admin screens should use the same tokens, components, focus states and responsive breakpoints.

Acceptance gates: verify font rendering; 320/390/768/1440 widths; navigation across five tools; form input, preview, reset and export; accessibility and no private data in public repo. Owner review before merge/deploy, no additional spending.

Integration source: dev/pkm-website-integration-recovery-20261229. The legacy public website stylesheet is intentionally unchanged.


## Browser acceptance

[PKM ONE platform QA](../../.github/workflows/pkm-one-platform-qa.yml) runs the mock owner workspace on a Windows Edge runner and macOS WebKit, and exercises the five Studio tools in Safari on an iPhone Simulator. [The browser test](../../tests/one-creative.browser.cjs) checks actual font loading, four CSS viewport widths, keyboard focus, 200% CSS reflow, form validation, preview, UTF-8 text downloads and reset. Chromium and Edge also check clipboard round trips. Native iPhone Simulator QA checks form interaction and the content of the generated download link.

On the owner's physical iPhone, open the private Studio in Safari, select **เปิด Creative Workspace**, fill one form with sample text, then use **คัดลอก**, **ดาวน์โหลด**, and **ล้างค่า**. Check that the downloaded file opens with Thai and English text and that pinch-to-zoom remains available. Record Safari/iOS version and any issue before release approval.

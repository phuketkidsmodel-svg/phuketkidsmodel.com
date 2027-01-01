# PKM ONE Design System — DEV acceptance, 1 January 2027

| Check | Acceptance evidence |
| --- | --- |
| Creative Workspace | All five tools use the shared tokens and generate a UTF-8 draft in the browser. The browser tests cover validation, preview, copy, export and reset. |
| Thai and Latin font delivery | Regular and bold Noto Sans Thai and Liberation Sans load at 320, 390, 768 and 1440 CSS pixels. The repository includes the font notices. |
| Accessibility | Automated checks cover keyboard focus, tool navigation, 200% CSS reflow and form text at 16px or larger. |
| DEV permissions | Isolated fixture tests cover mock owner sign-in and MFA, owner-only Creative Workspace, work approval, audit, Vault, backup and restart. |
| Physical iPhone Safari | The owner confirmed that Presentation Studio preview, copy and .txt export worked in the private Studio on 1 January. This is a smoke test of one tool. |
| Private Studio | Version 6 of the existing owner-only Studio includes the five browser-local draft tools. Its static navigation keeps the Storyboard and the existing demo sections available. |

[Platform QA runs](https://github.com/phuketkidsmodel-svg/phuketkidsmodel.com/actions/workflows/pkm-one-platform-qa.yml) record the Windows Edge and macOS WebKit checks. [Backend QA runs](https://github.com/phuketkidsmodel-svg/phuketkidsmodel.com/actions/workflows/pkm-backend-qa.yml) record Chromium and the isolated Express and SQLite suite.

GitHub implementation and mock-data validation are on the DEV branch. Production release requires owner review.

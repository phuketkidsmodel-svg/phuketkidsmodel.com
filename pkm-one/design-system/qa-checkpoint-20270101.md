# PKM ONE Design System — DEV QA checkpoint (2027-01-01)

## Verified via live GitHub connector (static checks)
- admin.html loads the shared design tokens.
- Admin shell is scoped with `.pkm-one`.
- Content-only release flag remains set.
- Admin authentication panel and feature shell remain hidden in HTML.
- Three sensitive fieldsets retain `hidden disabled`.
- All 10 navigation routes have matching content sections.
- Four @font-face rules reference local Thai/Latin font assets.
- Four binary font assets are present in the DEV repository.
- CSS now explicitly preserves [hidden] display and provides mobile navigation layout.

## Not yet verified
- Browser rendering and actual computed font selection on Safari iPhone and Windows.
- Network response, MIME, cache and font license review for production.
- Authentication, MFA, API and access-control runtime behavior.
- End-to-end workflow for five creative modules; these are not implemented by the static preview.
- 320/390/768/1440 visual screenshots, contrast and keyboard navigation.

## Release gate
DEV code changes only. NO merge, deployment, payment, membership activation, production data or changes to ON HOLD projects. Do not describe as production-ready until browser/runtime QA and explicit owner approval.

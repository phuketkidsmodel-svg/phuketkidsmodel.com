# RESTART — Artist Booking V02

International editorial direction: black, warm white, red; oversized typography, asymmetric media panels, responsive layouts, keyboard focus and reduced-motion preference. Abstract graphics are placeholders, not artist photos. Internal prototype only; no deployment, booking backend, analytics, paid services or confirmed prices. Real media, approved logo, roster, music style, consent, contact details and performance readiness require owner review. TH/EN switch, video hero, artist profiles and browser/accessibility QA remain pending. Do not merge or deploy without approval.

## Owner decision — 2026-12-29
V04-B CINEMATIC GOLD is the approved visual direction, superseding V02/V03 design proposals. Gold original logo on black hero; ivory and warm-white content sections; no decorative dots or trailing periods in headlines or brand tagline. Preserve original artwork and proportions. The approved V04-B HTML/CSS/WebP preview exists as a separate local package; this commit records the decision only, not the implementation. Import the exact approved package before further feature development. No merge, deployment, paid services, or live booking without approval.


## V36 paused review checkpoint — 2026-12-29

Owner requested a development pause at V36 and upload to the existing GitHub development branch, with links connecting the two sites. The actual V36 review page is now `artists/restart/index.html`; it supersedes V02 design content and the V04-B decision-only record. Preserve this checkpoint when resuming. Original V36 review HTML SHA-256: `adfc22dba86dadf37d62a3d2aa96d9d7a8757d063b679b0988867bba49956a6b`. The repository version differs only by the clickable PKM credit in the footer; linked HTML SHA-256: `89edba3ff03fab4cda20ec4f299489b37ada539d0db639d6f124ab18c729248e`.

- Typography V30 approved: embedded Noto Sans Thai for Thai and Liberation Sans for Latin/digits.
- Header V31, About V33, Live Experience V35, and Artist Lineup V36 incorporated. V36 lineup layout reviewed on iPhone; portraits and final public profile content remain pending. Live showreel is a clearly marked placeholder.
- PKM home `index.html` links to `artists/restart/index.html` from Talent Categories; RESTART footer links back to `../../index.html`. Both changes are on the development branch only.
- Resume from THE MUSIC WE PLAY editorial review, then booking/contact, footer, verified social links, real media, member consent and complete desktop/mobile QA. The current repertoire is rehearsal material, not a confirmed performance set. Booking inquiry is a local drafting preview, not a live booking backend. No confirmed price, availability or production readiness.
- Status: ON HOLD — DEVELOPMENT PAUSED. Do not merge, deploy, publish a live booking service, or incur additional costs without owner approval. Public repository source is not the same as public website deployment.

Checkpoint commits: RESTART import `9c3d694b8322c687779b41f4f89dd39fbbd345cd`; PKM inbound link `e241f86cd6b9c83f716c1084699f8e04e76d87bd`.

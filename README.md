# phuketkidsmodel.com
Phuket Kids Model — Youth Creative Platform. Empowering young talents, celebrating creativity, and creating opportunities for the next generation in Phuket.

## Membership and platform preview

The static site includes preview surfaces for:

- Membership benefits, registration, plans and member login
- Member dashboard, profile, portfolio, achievements, annual update and privacy settings
- Approved talent discovery, search/filter and talent requests
- Public digital talent portfolio layout for approved member profiles
- Admin dashboard, member data, portfolio, membership, payment, employer, consent and report views

Member-facing pages include preview behavior. When served by `server.js`, login, profile updates, requests and media uploads use the SQLite backend. Registration and password reset are disabled until secure delivery and recovery are implemented. Browser-only storage remains a fallback for static deployments; it is not a substitute for server authentication or consent records. The admin console is server-backed and requires an authenticated admin account.

## Backend setup

```bash
npm install
cp .env.example .env
```

Set `SESSION_SECRET` and `MFA_ENCRYPTION_KEY` in the private `.env` file or environment to distinct, independently generated high-entropy values of at least 32 bytes. Keep them out of source control and logs; retain the MFA key securely because changing it makes existing MFA secrets unreadable. Set `SITE_URL` to the actual origin. For HTTPS behind a trusted single reverse proxy, set `TRUST_PROXY=1`. Then run `npm start`.

The backend provides:

- bcrypt password hashing and server-side sessions
- SQLite member, profile, membership, media, consent, request, payment and audit tables
- Guardian relationships, verified member talents and consent records
- Portfolio versions for 2027–2031, linked to photos, videos, audio, achievements and training records
- Owner/admin-protected media downloads
- Role-based admin API endpoints
- Signed Stripe checkout and webhook hooks
- Local media upload storage

### Admin console

Open `admin.html` through the running backend and sign in with an account whose role is `admin`. The dashboard and its member, portfolio, media, payment, employer request, shortlist, consent, and audit views load from protected admin APIs. Unauthenticated requests receive `401`; other roles receive `403`. Admins can approve or reject pending media from the Media view. Settings are informational; sensitive server configuration remains outside the browser.

### Member data hierarchy

```text
USERS
  └── MEMBER PROFILES
      ├── GUARDIAN RELATIONSHIPS
      ├── MEMBER TALENTS
      ├── CONSENT RECORDS
      ├── MEMBERSHIPS
      │   └── PAYMENTS
      └── PORTFOLIO VERSIONS
          ├── PHOTOS
          ├── VIDEOS
          ├── AUDIO
          ├── ACHIEVEMENTS
          └── TRAINING RECORDS
```

Each member profile belongs to a user account. Guardian relationships and consent records connect member and guardian accounts; talents, portfolio versions, achievements and training records are associated with the member profile. Payments reference both the member account and, when available, a membership. Achievements and training records may also be linked to a specific portfolio year. `guardian_profiles` stores additional details for guardian accounts.

### Private media storage

```text
PKM PRIVATE MEDIA STORAGE
└── member_uuid/
    ├── portfolio_2027/
    │   ├── profile/
    │   ├── photos/
    │   ├── videos/
    │   ├── audio/
    │   └── documents/
    └── portfolio_2028/
        ├── profile/
        ├── photos/
        ├── videos/
        ├── audio/
        └── documents/
```

The upload API creates these folders under `UPLOAD_DIR` (default: `./uploads`). Per member and portfolio year, uploads are limited to 1 profile photo (5 MB), 20 portfolio photos (5 MB each), 5 video clips (100 MB each), 5 audio files (20 MB each), and 10 PDF documents (5 MB each), for a maximum of 755 MB. File types are restricted to match their folder. Static website requests to that storage directory are denied; media is available only through the authenticated, owner/admin-authorized download flow.

### Database tables

| Database table | หน้าที่ |
|---|---|
| `users` | บัญชีผู้ใช้งาน |
| `member_profiles` | ข้อมูลสมาชิก |
| `guardian_profiles` | ข้อมูลผู้ปกครอง |
| `guardian_relationships` | ความสัมพันธ์และสิทธิ์ดูแล |
| `talent_categories` | หมวดหมู่ความสามารถ |
| `member_talents` | ความสามารถของสมาชิก |
| `portfolio_versions` | แฟ้มผลงานแยกตามปี |
| `portfolio_media` | ภาพ เสียง และคลิปในแฟ้มผลงาน |
| `achievements` | ผลงานและรางวัล |
| `training_records` | ประวัติการฝึกฝน |
| `membership_plans` | ประเภทสมาชิก |
| `memberships` | รอบและสถานะสมาชิก |
| `payments` | ประวัติการชำระเงิน |
| `consent_records` | ประวัติการอนุญาตใช้ข้อมูล |
| `employer_accounts` | บัญชีผู้ว่าจ้างและสถานะการตรวจสอบ |
| `project_requests` | รายละเอียดคำของาน |
| `talent_shortlists` | รายการคัดเลือกความสามารถ |
| `shortlist_members` | สมาชิกในรายการคัดเลือก |
| `access_grants` | สิทธิ์เข้าถึงแฟ้มผลงาน |
| `audit_logs` | ประวัติการเข้าถึงและแก้ไข |
| `notifications` | การแจ้งเตือนผู้ใช้งาน |
| `data_requests` | คำขอสำเนา แก้ไข หรือลบข้อมูล |

Existing data is retained during schema initialization. Legacy media and employer-request tables remain available for compatibility; previously linked portfolio assets and project requests are backfilled into the normalized tables.

The included payment integration is disabled until `STRIPE_SECRET_KEY` and `STRIPE_WEBHOOK_SECRET` are configured. The default development session store is in-memory. Set `PKM_SESSION_STORE=sqlite` to use the encrypted durable SQLite store with expiry and logout deletion. Production requires this setting, HTTPS `SITE_URL`, explicit absolute `DATABASE_PATH` and `UPLOAD_DIR`, and the existing secret requirements. Use one server on a private persistent volume outside the public checkout, restricted filesystem permissions, stable secrets, HTTPS and tested backup/restore. This is not a deployment approval; a multi-instance architecture requires a shared session store and separate concurrency review.

## Advertising and partnerships

The static site includes a configurable, disabled-by-default advertising layer:

- Edit `advertising-config.js` to enable one or more slots (`ADS-01` through `ADS-05`) and add advertisements. All slots start disabled and the advertisement list is empty.
- Each advertisement uses `id`, `placement`, `advertiserName`, `desktopImage`, `mobileImage`, `altText`, `destinationUrl`, `startDate`, `endDate`, `enabled`, `displayOrder`, and `sponsorshipType`. Dates use `YYYY-MM-DD`; start and end dates are inclusive. `sponsorshipType` can be `advertising`, `sponsorship`, or `partner`.
- Set `approved: true` only after a person has manually reviewed the advertiser and creative for suitability. An ad is shown only when it is approved, enabled, within its date range, and its slot is enabled. Use only HTTPS destinations and image URLs. Do not add gambling, alcohol, tobacco, adult, behavioral-targeting, or tracking creatives.
- Formats are exposed as `AdvertisingBanner`, `SponsoredContent`, `ProjectSponsor`, and `PartnerLogoShowcase` in `advertising.js`. No admin interface, third-party tracking, analytics, or backend is included.

Example configuration (not enabled or rendered by default):

```js
window.PKM_ADVERTISING_CONFIG = {
  slots: [
    { placement: 'ADS-01', enabled: true },
    { placement: 'ADS-02', enabled: false },
    { placement: 'ADS-03', enabled: false },
    { placement: 'ADS-04', enabled: false },
    { placement: 'ADS-05', enabled: false }
  ],
  advertisements: [{
    id: 'manually-reviewed-campaign-id',
    placement: 'ADS-01',
    advertiserName: 'Manually approved advertiser',
    desktopImage: '/assets/approved-campaign-desktop.webp',
    mobileImage: '/assets/approved-campaign-mobile.webp',
    altText: 'Description of the approved campaign',
    destinationUrl: 'https://example.com/',
    startDate: '2027-01-01',
    endDate: '2027-01-31',
    enabled: true,
    approved: true,
    displayOrder: 1,
    sponsorshipType: 'advertising'
  }]
};
```

The client-side approval flag and configuration are suitable only for manually curated static content. Use a secure, authenticated backend or CMS before introducing remote ad management.

## Private learning-record pilot
The member portal uses the existing isolated mock-account mode (PKM_TALENT_CARD_PROTOTYPE=1 with NODE_ENV=test, a separately created mock database and separate upload directory). The new authenticated learning-pilot endpoint accepts only a year (2027–2031) and one fixed learning stage; it creates or reuses the member's own draft portfolio version and stores an idempotent pending training record. It is disabled outside mock mode, has no public read route and accepts no free text, media or personal details. No price or membership entitlement has changed. Run the existing mock test with `node --test tests/talent-card.test.js`. Real production release remains blocked by independent security, legal, operational and device acceptance gates. Do not enter real member data in the pilot.

## Automated quality assurance (DT-06)

`PKM Backend QA` runs on branch pushes and pull requests using a GitHub-hosted Ubuntu runner with Node.js 22 and `npm ci`. Manual runs are available once the workflow exists on the default branch. The test suite creates an isolated temporary SQLite database, synthetic accounts, random test credentials and an Express server; it does not require production secrets or payment credentials. The job checks syntax and executes `npm test`. Review the Actions job log and summary before approving a merge. A green job verifies only the included cases, not browser acceptance, production readiness or independent security review. The workflow does not deploy, merge, alter branch protection, or access real member records. Branches must contain the workflow to run it on pushes. Keep existing production deployment settings unchanged.

### Browser quality assurance (DT-06)
The same workflow also runs Chromium via pinned Playwright 1.66.0 on separate desktop (1440×900) and mobile (390×844) jobs. It uses actual repository pages served by Express and fresh synthetic SQLite data, not a static HTML mock. It covers home navigation, Thai/English persistence, PKM MEDIA category and search controls, membership presentation, sign-in, private learning-stage writes and reload persistence, annual separation, another account's isolation and horizontal overflow on the selected pages. External requests are blocked; no real records, production credentials or deployment are used. Browser tooling is installed in a temporary runner directory rather than altering the production dependency lock. Review both browser jobs and the backend job before release. These checks do not cover every page or browser engine, CMS publishing, payments or production security.

## Public content release — 14 December 2026
The static site is content-only. Personal-data forms are hidden and disabled in the HTML itself, the browser API client does not initialize, and draft form data is not persisted. The existing isolated Express mock test explicitly marks its served HTML as mock-test; only that mode enables the demo controls. Real registration, sign-in, payments and member data processing remain closed. Production Express is not being deployed. The CI covers the approved content and mock data, and includes a public static gate check. Do not enable real services without a separate security and readiness review.

## Connected Operations internal pilot (V0.3)
The dedicated branch adds an authenticated workspace at `/operations-workspace.html`, separate from the public content release. It reads the existing SQLite records, uses member/guardian/Owner+MFA roles, and never trusts a role toggle. Start only with `NODE_ENV=test`, `PKM_TALENT_CARD_PROTOTYPE=1`, `PKM_OPERATIONS_INTERNAL=1`, `PKM_SESSION_STORE=sqlite` and newly created synthetic database/upload paths. The operations routes are not installed outside this isolated test mode.

Per-asset internal pilot decisions require both the member and the current verified guardian, an expiry, explicit pilot terms, and independent quality approval by the Owner. Every product/image request checks current rights. The five formats are server-rendered HTML previews; supplementary assets from the same portfolio year are filtered individually. The preview is not a public publishing or final PDF/PNG/ZIP export system. Existing media access grants and general consent remain distinct from pilot product rights. Do not upload real member data; copyright/licensing terms, production registration, retention, secure recovery, storage backups, real Safari acceptance, export controls, and independent security review remain release gates.

CI verifies synthetic API flows, MFA, expiry, withdrawal, account separation, encrypted session persistence across an isolated server restart, and connected workspace in Chromium/WebKit at desktop and mobile viewport sizes. Playwright WebKit on Linux is not Safari on a physical iPhone. No deployment or merge occurs automatically.

## V0.4 Digital Product Studio (synthetic QA)
The same existing member profile, verified skills and year-scoped approved media feed the five reusable templates. TH/EN translates fixed template labels only, not member-supplied content. The optional `PKM_OPERATIONS_EXPORT=1` test flag enables CSRF-protected PDF/PNG and kit ZIP exports for synthetic accounts only. Rendered previews and exports use the original brand logo and local Thai font; output is marked internal QA. Playwright is installed only in isolated CI at the pinned version. The server blocks external renderer requests, uses bounded files and rechecks account and asset rights before delivering output. Archives contain four PDFs and a checksum manifest; no original uploads, contact details, signed links or personal data. Downloads already obtained cannot be remotely recalled. Production, membership entitlements, public sharing, real-person rights, visual acceptance and secure retention remain separate release gates. No changes to pricing or public registration.

## V0.5 operational integration (isolated QA)
Existing member/owner portals gain a test-only authenticated entry to the connected studio. Basic mock members can deposit through the existing media endpoint; no duplicate profile database or payment requirement. New media remains pending. The upgrade interest is reversible and separate from memberships and payments; Essential/Premier/Signature are proposals only, not mapped to existing legacy plan rows. An export receipt records template version, selected asset IDs, hash and size, not an immutable stored copy. History is account scoped and reports current rights unavailability. Already-downloaded files cannot be revoked. The prototype accepts only synthetic approved accounts; no public enrollment or billing is enabled. Production media validation, malware scanning, storage/retention policy, actual Safari acceptance and legal/security review are still required.

## V0.5.1 review lifecycle
Owner-only, MFA-protected synthetic review endpoint synchronizes media and existing portfolio rows in one transaction. Role-specific queue filter, pre-review image preview only after both internal rights are granted, and same-asset browser lifecycle tests. Product files remain test-only; no public registration or billing; no change to actual membership entitlements or copyright policy.

## V0.6.2 isolated onboarding
With the existing isolated prototype flags and `PKM_ONBOARDING_INTERNAL=1`, `/onboarding-test.html` exercises synthetic-only guardian/member account registration, simulated verification delivery, expiring single-use guardian invitation and Owner MFA review. Real email delivery and proof of guardian identity are NOT implemented. The generic public registration endpoint remains closed. No public visibility, commercial entitlement or payment is granted. Test tokens are intentionally returned only in this isolated flow; never use this mechanism for production. Owner review and guardian verification here are simulations, not proof of real-world authority.

## Isolated media intake
The existing synthetic operations upload route checks an explicit MIME/extension/folder allowlist, bounded format signatures, batch size (128 MiB), and stores a SHA-256 receipt. Failed batches are cleaned up and database inserts are transactional. Accepted uploads remain pending. This is NOT malware scanning, full decoding or content sanitisation; a matching signature does not prove a playable or safe file. Real upload release, external scanner, quarantine and retention controls require separate review. No public registration, payment or deployment changes.

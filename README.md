# phuketkidsmodel.com
Phuket Kids Model — Youth Creative Platform. Empowering young talents, celebrating creativity, and creating opportunities for the next generation in Phuket.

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

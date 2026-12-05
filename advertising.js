(() => {
  const config = window.PKM_ADVERTISING_CONFIG;
  if (!config || !Array.isArray(config.slots) || !Array.isArray(config.advertisements)) {
    console.error('PKM advertising configuration is missing or invalid.');
    return;
  }

  const allowedPlacements = new Set(['ADS-01', 'ADS-02', 'ADS-03', 'ADS-04', 'ADS-05']);
  const slotKinds = {
    'ADS-01': 'banner',
    'ADS-02': 'banner',
    'ADS-03': 'project',
    'ADS-04': 'banner',
    'ADS-05': 'partners'
  };
  const slots = new Map(config.slots.map(slot => [slot.placement, slot]));
  const now = new Date();

  function isActive(ad) {
    if (!ad || ad.enabled !== true || ad.approved !== true || !ad.id ||
      !allowedPlacements.has(ad.placement) || !ad.advertiserName ||
      !ad.desktopImage || !ad.altText || !ad.destinationUrl ||
      !Number.isFinite(ad.displayOrder) || !ad.sponsorshipType) return false;

    const start = ad.startDate ? new Date(`${ad.startDate}T00:00:00`) : null;
    const end = ad.endDate ? new Date(`${ad.endDate}T23:59:59.999`) : null;
    if ((start && (!Number.isFinite(start.getTime()) || now < start)) ||
      (end && (!Number.isFinite(end.getTime()) || now > end))) return false;
    return isSafeUrl(ad.destinationUrl) && isSafeUrl(ad.desktopImage) &&
      (!ad.mobileImage || isSafeUrl(ad.mobileImage));
  }

  function isSafeUrl(value) {
    try {
      const url = new URL(value, window.location.href);
      return url.protocol === 'https:' || url.origin === new URL(window.location.href).origin;
    } catch {
      return false;
    }
  }

  function labelFor(ad) {
    const label = document.createElement('span');
    label.className = 'ad-label';
    const sponsorship = ad.sponsorshipType === 'sponsorship' || ad.sponsorshipType === 'partner';
    label.dataset.th = sponsorship ? 'สนับสนุนโดย' : 'โฆษณา';
    label.dataset.en = sponsorship ? 'Sponsored by' : 'Advertisement';
    label.textContent = document.documentElement.lang === 'en' ? label.dataset.en : label.dataset.th;
    return label;
  }

  function makeLink(ad, className) {
    const link = document.createElement('a');
    link.className = className;
    link.href = ad.destinationUrl;
    link.target = '_blank';
    link.rel = 'sponsored noopener noreferrer';
    link.setAttribute('aria-label', `${ad.advertiserName} — ${ad.altText}`);
    return link;
  }

  function makePicture(ad) {
    const picture = document.createElement('picture');
    if (ad.mobileImage) {
      const source = document.createElement('source');
      source.media = '(max-width: 650px)';
      source.srcset = ad.mobileImage;
      picture.append(source);
    }
    const image = document.createElement('img');
    image.src = ad.desktopImage;
    image.alt = ad.altText;
    image.loading = 'lazy';
    image.decoding = 'async';
    picture.append(image);
    return picture;
  }

  function SponsoredContent(ad, content, className = 'sponsored-content') {
    const article = document.createElement('article');
    article.className = className;
    article.append(labelFor(ad), content);
    return article;
  }

  function AdvertisingBanner(ad) {
    const link = makeLink(ad, 'advertising-banner');
    link.append(makePicture(ad));
    const name = document.createElement('span');
    name.className = 'advertiser-name';
    name.textContent = ad.advertiserName;
    link.append(name);
    return SponsoredContent(ad, link, 'sponsored-content sponsored-content--banner');
  }

  function ProjectSponsor(ad) {
    const content = document.createElement('div');
    content.className = 'project-sponsor__content';
    if (ad.desktopImage) content.append(makePicture(ad));
    const name = document.createElement('span');
    name.className = 'advertiser-name';
    name.textContent = ad.advertiserName;
    content.append(name);
    const link = makeLink(ad, 'project-sponsor');
    link.append(content);
    return SponsoredContent(ad, link, 'sponsored-content sponsored-content--project');
  }

  function PartnerLogoShowcase(ads) {
    const showcase = document.createElement('section');
    showcase.className = 'partner-showcase';
    showcase.setAttribute('aria-label', 'Sponsored partners');
    const heading = document.createElement('h2');
    heading.className = 'partner-showcase__heading';
    heading.dataset.th = 'พันธมิตรผู้สนับสนุน';
    heading.dataset.en = 'Our partners';
    heading.textContent = document.documentElement.lang === 'en' ? heading.dataset.en : heading.dataset.th;
    const logos = document.createElement('div');
    logos.className = 'partner-showcase__logos';
    for (const ad of ads) {
      const link = makeLink(ad, 'partner-logo');
      link.append(makePicture(ad));
      const name = document.createElement('span');
      name.className = 'advertiser-name';
      name.textContent = ad.advertiserName;
      link.append(name, labelFor(ad));
      logos.append(link);
    }
    showcase.append(heading, logos);
    return showcase;
  }

  for (const [placement, kind] of Object.entries(slotKinds)) {
    const slot = slots.get(placement);
    const container = document.querySelector(`[data-ad-slot="${placement}"]`);
    if (!slot || slot.enabled !== true || !container) continue;

    const ads = config.advertisements
      .filter(ad => ad.placement === placement && isActive(ad))
      .sort((a, b) => a.displayOrder - b.displayOrder);
    if (ads.length === 0) continue;

    if (kind === 'partners') {
      container.append(PartnerLogoShowcase(ads));
    } else {
      for (const ad of ads) {
        container.append(kind === 'project' ? ProjectSponsor(ad) : AdvertisingBanner(ad));
      }
    }
    container.hidden = false;
  }

  window.PKMAdvertising = { AdvertisingBanner, SponsoredContent, ProjectSponsor, PartnerLogoShowcase };
})();

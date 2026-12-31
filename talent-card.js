(() => {
  const translations = {
    music: ['ดนตรี', 'Music'],
    performance: ['การแสดง', 'Performance'],
    dance: ['การเต้น', 'Dance'],
    guitarist: ['นักกีตาร์', 'Guitarist'],
    performer: ['นักแสดง', 'Performer'],
    dancer: ['นักเต้น', 'Dancer'],
    'acoustic guitar': ['กีตาร์อะคูสติก', 'Acoustic guitar'],
    'stage presence': ['การแสดงบนเวที', 'Stage presence'],
    'contemporary dance': ['การเต้นร่วมสมัย', 'Contemporary dance'],
    beginner: ['เริ่มต้น', 'Beginner'],
    intermediate: ['ระดับกลาง', 'Intermediate'],
    advanced: ['ระดับสูง', 'Advanced'],
    'mock showcase': ['ผลงานแสดงตัวอย่าง', 'Mock showcase'],
    'mock performance still': ['ภาพการแสดงตัวอย่าง', 'Mock performance still']
  };

  function node(tag, className, text) {
    const element = document.createElement(tag);
    if (className) element.className = className;
    if (text !== undefined) element.textContent = text;
    return element;
  }

  function localized(element, thai, english) {
    element.dataset.th = thai;
    element.dataset.en = english;
    element.textContent = document.documentElement.lang === 'en' ? english : thai;
    return element;
  }

  function translated(element, value) {
    const text = String(value || '');
    const label = translations[text.toLowerCase()] || [text, text];
    return localized(element, label[0], label[1]);
  }

  function render(profile, user, hierarchy) {
    const card = node('article', 'talent-card');
    const header = node('div', 'talent-card__header');
    const logo = node('img', 'talent-card__logo');
    logo.src = 'assets/branding/phuket-kids-model-logo.png';
    logo.alt = 'Phuket Kids Model';
    const brand = node('div', 'talent-card__brand');
    brand.append(
      localized(node('span'), 'แพลตฟอร์มสร้างสรรค์เพื่อคนรุ่นใหม่', 'Youth Creative Platform'),
      node('strong', '', 'TALENT • CREATIVITY • PERFORMANCE')
    );
    header.append(logo, brand);

    const body = node('div', 'talent-card__body');
    const portrait = node('div', 'talent-card__portrait');
    portrait.setAttribute('role', 'img');
    portrait.dataset.ariaTh = 'ภาพโปรไฟล์จำลอง';
    portrait.dataset.ariaEn = 'Mock profile image placeholder';
    portrait.setAttribute('aria-label', document.documentElement.lang === 'en' ? portrait.dataset.ariaEn : portrait.dataset.ariaTh);
    localized(portrait, 'ภาพจำลอง', 'Mock image');
    const identity = node('div', 'talent-card__identity');
    const talents = (hierarchy.talents || []).filter(talent => talent.talent_name?.trim());
    const displayName = profile.display_name?.trim() || user.displayName?.trim();
    if (user.memberUuid) identity.append(node('p', 'talent-card__id', `TALENT ID · ${user.memberUuid}`));
    if (displayName) identity.append(node('h2', '', displayName));
    if (profile.primary_talent?.trim()) {
      identity.append(translated(node('p', 'talent-card__category'), profile.primary_talent));
    }
    if (talents.length) {
      identity.append(
        localized(node('h3', 'talent-card__label'), 'ความเชี่ยวชาญ', 'Specialty'),
        translated(node('p', 'talent-card__specialty'), talents[0].talent_name)
      );
    }
    body.append(portrait, identity);

    const details = node('div', 'talent-card__details');
    if (talents.length || profile.summary?.trim()) {
      const skills = node('section');
      skills.append(localized(node('h3', 'talent-card__label'), 'ทักษะและประสบการณ์', 'Skills & Experience'));
      if (talents.length) {
        const list = node('ul', 'talent-card__skills');
        for (const talent of talents) {
          const item = node('li');
          item.append(translated(node('span'), talent.talent_name));
          if (talent.level?.trim()) item.append(node('span', '', ' · '), translated(node('span'), talent.level));
          list.append(item);
        }
        skills.append(list);
      }
      if (profile.summary?.trim()) skills.append(node('p', 'talent-card__summary', profile.summary));
      details.append(skills);
    }

    const achievements = (hierarchy.achievements || []).filter(item => item.status === 'approved' && item.title?.trim());
    const photos = (hierarchy.photos || []).filter(photo => photo.status === 'approved');
    if (achievements.length || photos.length) {
      const highlights = node('section');
      highlights.append(localized(node('h3', 'talent-card__label'), 'ผลงานเด่น', 'Portfolio Highlights'));
      if (achievements.length) {
        const list = node('ul', 'talent-card__highlights');
        for (const item of achievements) list.append(translated(node('li'), item.title));
        highlights.append(list);
      }
      // Use placeholders in the mock prototype. Do not derive media URLs from profile records.
      for (const photo of photos) {
        const figure = node('figure', 'talent-card__still');
        figure.append(localized(node('div'), 'ภาพการแสดงจำลอง', 'Mock performance image'));
        if (photo.title?.trim()) figure.append(translated(node('figcaption'), photo.title));
        highlights.append(figure);
      }
      details.append(highlights);
    }

    const footer = node('div', 'talent-card__footer');
    if (profile.updated_at) {
      const updated = node('p', 'talent-card__updated');
      updated.append(
        localized(node('span'), 'อัปเดตโปรไฟล์ล่าสุด', 'Profile last updated'),
        node('span', '', ` · ${String(profile.updated_at).slice(0, 10)}`)
      );
      footer.append(updated);
    }
    const actions = node('div', 'talent-card__actions');
    const fullProfile = localized(node('a', 'pill outline'), 'ดูโปรไฟล์ฉบับเต็ม', 'View Full Profile');
    fullProfile.href = '#profile';
    const contact = localized(node('a', 'pill'), 'ติดต่อผ่าน PKM', 'Contact via PKM');
    contact.href = 'talent-discovery.html#request';
    actions.append(fullProfile, contact);
    footer.append(actions, localized(node('p', 'talent-card__tagline'),
      'ทุกความสามารถควรได้รับโอกาส', 'EVERY TALENT DESERVES A STAGE.'));
    card.append(header, body);
    if (details.childElementCount) card.append(details);
    card.append(footer);
    return card;
  }

  window.PKM_TalentCard = { render };

  document.addEventListener('DOMContentLoaded', () => {
    const section = document.getElementById('talent-card');
    if (!section || !window.PKM_API) return;
    const preview = document.getElementById('talent-card-preview');
    const status = document.getElementById('talent-card-status');
    let requestId = 0;

    async function refresh() {
      const current = ++requestId;
      try {
        const [session, result] = await Promise.all([window.PKM_API.me(), window.PKM_API.profile()]);
        if (current !== requestId) return;
        if (!result.talentCardPrototype || session.user.role !== 'member' || !result.profile) {
          preview.replaceChildren();
          localized(status, 'ต้นแบบนี้ใช้ได้เฉพาะบัญชีจำลองในระบบทดสอบ', 'This prototype is available only to mock accounts in the test environment.');
          status.hidden = false;
          return;
        }
        const hierarchy = await window.PKM_API.profileHierarchy();
        if (current !== requestId) return;
        const view = window.PKM_PrivateTalentCard?.makePrivateTalentCard({ session, result, hierarchy });
        if (!view) {
          preview.replaceChildren();
          localized(status, 'ไม่สามารถแสดงข้อมูลจำลองได้', 'Mock profile is unavailable.');
          status.hidden = false;
          return;
        }
        preview.replaceChildren(render(view, { memberUuid: view.member_uuid }, view));
        status.hidden = true;
        if (!document.querySelector('[data-feature-link="talent-card"]')) {
          const link = localized(node('a'), 'ตัวอย่าง Talent Card', 'Talent Card Preview');
          link.href = '#talent-card';
          link.dataset.featureLink = 'talent-card';
          link.setAttribute('aria-current', location.hash === '#talent-card' ? 'page' : 'false');
          document.querySelector('#member-portal-main .feature-nav').append(link);
        }
      } catch {
        if (current !== requestId) return;
        preview.replaceChildren();
        localized(status, 'ไม่สามารถโหลดตัวอย่างได้ กรุณาเข้าสู่ระบบและลองใหม่', 'Unable to load the preview. Please sign in and try again.');
        status.hidden = false;
      }
    }

    refresh();
    window.addEventListener('hashchange', () => {
      if (location.hash === '#talent-card') refresh();
    });
    document.addEventListener('pkm:profile-updated', refresh);
  });
})();

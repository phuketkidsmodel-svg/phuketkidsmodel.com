(() => {
  'use strict';
  const { profiles, categories, terms, photos } = window.PKMPrototypeData;
  const locale = window.PKMSharedLocale;
  const byId = id => document.getElementById(id);
  const category = byId('category');
  const specialty = byId('specialty');
  const picker = byId('profile');
  const mode = byId('mode');
  const output = byId('presentation');
  const dialog = byId('media-dialog');
  const views = ['Talent Profile', 'Talent Card', 'Digital Comp Card', 'Portfolio', 'Digital Talent Kit'];
  const buttons = [];
  let activeView = 0;
  let presentationMode = true;
  const categoryButtons = [];
  const toggle = byId('mode-toggle');
  let lastTrigger;

  function node(tag, value, className) {
    const element = document.createElement(tag);
    if (className) element.className = className;
    if (Array.isArray(value)) locale.text(element, value);
    else if (value) {
      element.lang = 'en';
      element.textContent = value;
    }
    return element;
  }

  function translated(tag, key) { return node(tag, terms[key]); }
  function option(value, label) {
    const item = node('option', label);
    item.value = value;
    return item;
  }

  function presentSection(key, contents) {
    const section = node('section');
    section.append(translated('h3', key), ...contents);
    return section;
  }

  function art(asset) {
    const image = node('img', null, 'art');
    const { words: [th, en], width, height, smallWidth } = photos[asset];
    image.dataset.altTh = th;
    image.dataset.altEn = en;
    image.alt = locale.resolve(th, en, locale.active()).value;
    image.width = width;
    image.height = height;
    image.decoding = 'async';
    image.loading = 'lazy';
    if(photos[asset].ready===true){
      image.src = './media/' + asset + '.webp';
      if(smallWidth) image.srcset = './media/' + asset + '-small.webp ' + smallWidth + 'w, ./media/' + asset + '.webp ' + width + 'w';
    }else{
      image.classList.add('portrait-pending');
      image.src='data:image/svg+xml;charset=utf-8,'+encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="960" height="1280" viewBox="0 0 960 1280"><rect width="960" height="1280" fill="#182332"/><circle cx="480" cy="470" r="110" fill="#344457"/><path d="M210 1000V870a270 270 0 0 1 540 0v130" fill="#344457"/><path d="M110 1130h740" stroke="#6fa7bb" stroke-width="3"/></svg>');
      image.dataset.altTh='ภาพประกอบรอนำเข้า';image.dataset.altEn='Portrait asset pending';
      image.alt=locale.resolve(image.dataset.altTh,image.dataset.altEn,locale.active()).value;
    }
    image.sizes = '(max-width: 620px) calc(100vw - 32px), (max-width: 1000px) 50vw, 650px';
    return image;
  }

  function gallery(profile, featured = false) {
    const tiles = node('div', null, 'gallery');
    for (const asset of profile.media.slice(1).filter(asset => (photos[asset].role === 'featured') === featured)) {
      const isStill = featured;
      const figure = node('figure');
      const image = art(asset);
      const button = node('button', null, 'media-button');
      button.type = 'button';
      button.setAttribute('aria-haspopup', 'dialog');
      button.setAttribute('aria-controls', 'media-dialog');
      button.append(image);
      button.onclick = () => {
        lastTrigger = button;
        byId('media-preview').replaceChildren(art(asset));
        dialog.showModal();
      };
      const caption = node('figcaption');
      caption.append(node('span', photos[asset].words));
      if (isStill) caption.append(translated('p', 'Featured category still'));
      figure.append(button, caption);
      tiles.append(figure);
    }
    return tiles.children.length ? presentSection(featured ? 'Featured category still' : 'Demo media', [translated('p', 'Stock subjects shown for illustration.'), tiles]) : null;
  }

  function identity(profile) {
    const heading = node('div', null, 'identity');
    const logo = node('img', null, 'logo product-logo');
    logo.src='assets/branding/phuket-kids-model-logo.png';
    logo.alt='PHUKET KIDS MODEL';
    heading.append(logo, node('p', categories[profile.category], 'category-kicker'),
      node('h2', profile.name), node('p', profile.title, 'profile-role'));
    heading.append(node('p',['อายุ '+profile.age+' ปี · โปรไฟล์ตัวอย่าง','Age '+profile.age+' · illustrative profile'],'young-meta'));
    return heading;
  }

  function summary(profile) {
    const hero = node('div', null, 'hero');
    const image = art(profile.media[0]);
    image.loading = 'eager';
    image.fetchPriority = 'high';
    if (activeView === 1) image.sizes = '(max-width: 650px) 42vw, 300px';
    const figure = node('figure');
    figure.append(image, translated('figcaption', photos[profile.media[0]].ready===true?'Stock subjects shown for illustration.':'Portrait pending'));
    const copy = identity(profile);
    copy.append(node('p', profile.intro, 'hero-intro'));
    hero.append(copy, figure);
    return hero;
  }

  function detail(profile) {
    return [
      presentSection('Biography', [node('p', profile.bio)]),
      presentSection('Core skills', [node('p', profile.skills)]),
      presentSection('Selected works', [node('p', profile.work)]),
      presentSection('Fictional experience', [node('p', profile.experience)]),
      presentSection('Talent journey', [node('p', profile.journey)]),
      presentSection('Sponsor fit', [node('p', profile.sponsor)])
    ];
  }

  function render() {
    const profile = profiles.find(item => item.id === picker.value);
    if (!profile) return;
    output.dataset.view = String(activeView);
    output.dataset.profile = profile.id;
    const project = () => presentSection('Creative project', [node('p', profile.project)]);
    const media = () => [gallery(profile), gallery(profile, true)].filter(Boolean);
    const information = () => {
      const group = node('div', null, 'editorial-sections');
      group.append(...detail(profile), project());
      return group;
    };
    const folio = () => {
      const group = node('div', null, 'editorial-sections');
      group.append(presentSection('Selected works', [node('p', profile.work)]), project());
      return group;
    };
    const renderView = [
      () => [summary(profile), information()],
      () => [summary(profile), project()],
      () => [summary(profile), folio(), ...media()],
      () => [summary(profile), folio(), ...media()],
      () => [summary(profile), information(), ...media()]
    ][activeView];
    const contact = node('a', terms['Contact via PKM'], 'contact');
    contact.href='https://www.facebook.com/PhuketKidsModel';
    output.replaceChildren(node('p', views[activeView], 'product-label'), ...renderView(), contact);
    categoryButtons.forEach(button => button.setAttribute('aria-pressed', String(button.dataset.discipline === category.value)));
    buttons.forEach((button, index) => button.setAttribute('aria-pressed', String(index === activeView)));
    for (const tile of byId('profile-grid').children) tile.setAttribute('aria-pressed', String(tile.dataset.profileId === profile.id));
    updateReviewStatus();
    byId('announcement').textContent = views[activeView] + ' · ' + profile.name;
    try { sessionStorage.setItem('pkm-inclusive-profile', profile.id); } catch {}
  }

  function renderProfileGrid(filtered) {
    const grid = byId('profile-grid');
    grid.replaceChildren(...filtered.map(profile => {
      const button = node('button', null, 'profile-tile');
      button.type = 'button';
      button.dataset.profileId = profile.id;
      const image = art(profile.media[0]);
      image.alt = '';
      delete image.dataset.altTh;
      delete image.dataset.altEn;
      const text = node('span', null, 'tile-copy');
      text.append(node('strong', profile.name), node('span', profile.title));
      button.append(image, text);
      button.onclick = () => {
        picker.value = profile.id;
        render();
        output.focus();
      };
      return button;
    }));
  }

  function refreshPicker(preferred) {
    const group = category.value === '' ? profiles : profiles.filter(item => item.category === Number(category.value));
    const chosen = specialty.value;
    specialty.replaceChildren(option('', terms['All specialties']), ...group.map(item => option(item.id, item.title)));
    specialty.value = group.some(item => item.id === chosen) ? chosen : '';
    const filtered = group.filter(item => !specialty.value || item.id === specialty.value);
    picker.replaceChildren(...filtered.map(item => option(item.id, item.name)));
    if (filtered.some(item => item.id === preferred)) picker.value = preferred;
    renderProfileGrid(filtered);
    render();
  }

  function updateReviewStatus() {
    byId('translation-fallback').hidden = !document.querySelector('[data-locale-fallback]');
  }

  function displayMode() {
    document.body.dataset.presentation = String(presentationMode);
    document.querySelector('.controls').hidden = presentationMode;
    byId('profile-grid').hidden = false;
    byId('sponsor-categories').hidden = false;
    locale.text(toggle, terms[presentationMode ? 'Browse demo profiles' : 'Presentation mode']);
    locale.text(byId('page-title'), terms[presentationMode ? 'Sponsor demonstration' : 'Prototype Library']);
    document.title = byId('page-title').textContent + ' · PHUKET KIDS MODEL';
    updateReviewStatus();
    mode.value = 'auto';
    byId('view-frame').dataset.size='auto';
  }

  function apply(language, persist) {
    locale.apply(language, next => apply(next, true));
    if (persist) locale.save(language);
    document.title = document.querySelector('h1').textContent + ' · PHUKET KIDS MODEL';
    updateReviewStatus();
  }

  document.querySelectorAll('[data-term]').forEach(item => locale.text(item, terms[item.dataset.term]));
  category.append(option('', terms['All categories']), ...categories.map((label, index) => option(String(index), label)));
  mode.append(...[['auto','Fit screen'],['desktop','Desktop'],['mobile','Mobile']].map(([value,key]) => option(value, terms[key])));
  mode.onchange = () => { byId('view-frame').dataset.size = mode.value; };
  category.onchange = () => { specialty.value = ""; refreshPicker(picker.value); };
  specialty.onchange = () => refreshPicker(picker.value);
  picker.onchange = render;
  views.forEach((view, index) => {
    const button = node('button', view);
    button.type = 'button';
    button.setAttribute('aria-controls','presentation');
    button.onclick = () => { activeView = index; render(); };
    buttons.push(button);
    byId('products').append(button);
  });
  dialog.addEventListener('close', () => lastTrigger?.focus());
  const allButton = node('button', terms['All categories']);
  allButton.type='button';
  allButton.dataset.discipline='';
  allButton.onclick=()=>{category.value='';specialty.value='';refreshPicker(picker.value);};
  categoryButtons.push(allButton);
  byId('sponsor-categories').append(allButton);
  categories.forEach((label, index) => {
    const button = node('button', label);
    button.type = 'button';
    button.dataset.discipline=String(index);
    button.onclick = () => {
      category.value = String(index);
      specialty.value = '';
      refreshPicker(profiles.find(profile => profile.category === index).id);
    };
    categoryButtons.push(button);
    byId('sponsor-categories').append(button);
  });
  toggle.onclick = () => {
    presentationMode = !presentationMode;
    displayMode();
    render();
  };
  displayMode();
  let preferred;
  try { preferred = sessionStorage.getItem('pkm-inclusive-profile'); } catch {}
  refreshPicker(preferred);
  apply(locale.read(), false);
})();

(() => {
  const section = document.getElementById('brand-philosophy');
  const picker = section.querySelector('.philosophy-language');
  const descriptions = section.querySelectorAll('.philosophy-description');
  const storageKey = 'pkm-philosophy-language';

  function render() {
    let language = picker.value;
    if (!language) {
      try { language = localStorage.getItem('pkm-language'); } catch {}
      if (!['th', 'en', 'zh-Hans', 'ru'].includes(language)) language = document.documentElement.lang;
    }
    for (const description of descriptions) {
      const text = description.getAttribute('data-copy-' + language.toLowerCase());
      description.lang = text ? language : 'th';
      description.textContent = text || description.getAttribute('data-copy-th');
    }
  }

  try { picker.value = localStorage.getItem(storageKey) || ''; } catch {}
  picker.addEventListener('change', () => {
    try { localStorage.setItem(storageKey, picker.value); } catch {}
    render();
  });
  new MutationObserver(render).observe(document.documentElement, {
    attributes: true,
    attributeFilter: ['lang']
  });
  picker.hidden = false;
  render();
})();

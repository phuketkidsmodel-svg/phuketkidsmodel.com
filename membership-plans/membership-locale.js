(() => {
  const locale = window.PKMSharedLocale;
  function setLanguage(language) {
    locale.apply(language, setLanguage);
    locale.save(language);
  }
  setLanguage(locale.read());
})();

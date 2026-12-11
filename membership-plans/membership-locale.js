(() => {
  const locale = window.PKMSharedLocale;
  function setLanguage(language) {
    locale.apply(language, setLanguage);
    locale.save(language);
  }
  setLanguage(locale.read());

  const toolbar = document.querySelector('.compare-toolbar');
  const rows = [...document.querySelectorAll('#benefit-table tbody tr')];
  const buttons = [...toolbar.querySelectorAll('[data-compare]')];
  const groups = [];
  for (const row of rows) {
    if (row.classList.contains('comparison-group')) {
      groups.push({ header: row, entries: [] });
    } else if (row.classList.contains('comparison-feature')) {
      const values = [...row.cells].slice(1).map(cell => cell.dataset.en || cell.textContent.trim());
      groups.at(-1).entries.push({ row, differs: new Set(values).size > 1 });
    }
  }

  function showComparison(mode) {
    buttons.forEach(button => button.setAttribute('aria-pressed', String(button.dataset.compare === mode)));
    const differencesOnly = mode === 'differences';
    for (const { header, entries } of groups) {
      for (const { row, differs } of entries) row.hidden = differencesOnly && !differs;
      header.hidden = differencesOnly && entries.every(({ differs }) => !differs);
    }
  }

  for (const button of buttons) button.addEventListener('click', () => showComparison(button.dataset.compare));
  toolbar.hidden = false;
  showComparison('differences');
})();

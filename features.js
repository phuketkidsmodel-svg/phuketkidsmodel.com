const PKM = (() => {
  const memoryKey = 'pkm-membership-demo';
  const read = () => {
    try { return JSON.parse(localStorage.getItem(memoryKey) || '{}'); }
    catch { return {}; }
  };
  const write = value => localStorage.setItem(memoryKey, JSON.stringify(value));
  const setStatus = (element, thai, english) => {
    if (!element) return;
    element.dataset.th = thai;
    element.dataset.en = english;
    element.textContent = document.documentElement.lang === 'th' ? thai : english;
  };

  const navigate = () => {
    const shell = document.querySelector('[data-default-route]');
    if (!shell) return;
    let fragment = location.hash.replace(/^#\/?/, '');
    try { fragment = decodeURIComponent(fragment); } catch {}
    const target = document.getElementById(fragment);
    const targetRoute = target?.closest('[data-feature-route]');
    const current = targetRoute && shell.contains(targetRoute)
      ? targetRoute.dataset.featureRoute
      : shell.dataset.defaultRoute;
    shell.querySelectorAll('[data-feature-route]').forEach(route => {
      const active = route.dataset.featureRoute === current;
      route.classList.toggle('is-active', active);
      route.hidden = !active;
    });
    shell.querySelectorAll('[data-feature-link]').forEach(link => {
      link.setAttribute('aria-current', link.dataset.featureLink === current ? 'page' : 'false');
    });
    if (target && targetRoute && target !== targetRoute && shell.contains(targetRoute)) {
      target.scrollIntoView({ block: 'start' });
    }
  };

  const bindForms = () => {
    document.querySelectorAll('[data-pkm-register]').forEach(form => {
      form.addEventListener('submit', event => {
        event.preventDefault();
        const data = Object.fromEntries(new FormData(form).entries());
        const status = form.querySelector('[data-form-status]');
        if (location.pathname.endsWith('membership.html')) {
          setStatus(status, 'บันทึกข้อมูลตัวอย่างสำหรับการสมัครสมาชิกแล้ว ยังไม่มีการเปิดรับสมัครหรือส่งข้อมูลจริง', 'Membership preview saved only on this page. No real registration or personal data submission occurred.');
          return;
        }
        if (window.PKM_API) {
          window.PKM_API.register({
            email: data.guardianEmail,
            password: data.password,
            displayName: data.memberName,
            role: 'guardian'
          }).then(result => {
            setStatus(status, 'สมัครบัญชีและเข้าสู่ระบบอย่างปลอดภัยแล้ว', 'Account registered and signed in securely.');
          }).catch(error => {
            if (status) status.textContent = error.message;
          });
        } else {
          const state = read();
          write({ ...state, member: data, registeredAt: new Date().toISOString() });
          setStatus(status, 'บันทึกข้อมูลการสมัครไว้ในอุปกรณ์นี้เท่านั้น', 'Registration details saved on this device only.');
        }
      });
    });
    document.querySelectorAll('[data-pkm-save]').forEach(form => {
      form.addEventListener('submit', event => {
        event.preventDefault();
        const data = Object.fromEntries(new FormData(form).entries());
        const status = form.querySelector('[data-form-status]');
        if (location.pathname.endsWith('talent-discovery.html')) {
          setStatus(status, 'บันทึกคำขอฉบับทดลองในหน้าตัวอย่างแล้ว ยังไม่มีการส่งข้อมูลหรือจองงาน', 'Preview request saved on this page. No data was submitted and no booking was created.');
          return;
        }
        if (window.PKM_API) {
          window.PKM_API.saveProfile({
            primary_talent: data.talent,
            summary: data.summary || data.interests || ''
          }).then(() => {
            if (status && !status.textContent) setStatus(status, 'บันทึกการเปลี่ยนแปลงในระบบแล้ว', 'Changes saved to the backend.');
            document.dispatchEvent(new CustomEvent('pkm:profile-updated'));
          }).catch(error => {
            if (status) status.textContent = error.message;
          });
          return;
        }
        write({ ...read(), profile: data });
        setStatus(status, 'บันทึกการเปลี่ยนแปลงไว้ในอุปกรณ์นี้แล้ว', 'Changes saved on this device.');
      });
    });
    document.querySelectorAll('[data-pkm-login]').forEach(form => {
      form.addEventListener('submit', event => {
        event.preventDefault();
        const status = form.querySelector('[data-form-status]');
        if (location.hostname.endsWith('.github.io')) {
          setStatus(status, 'เว็บตัวอย่างนี้ยังไม่เปิดให้เข้าสู่ระบบสมาชิก', 'Member sign-in is unavailable on this preview site.');
          return;
        }
        const data = Object.fromEntries(new FormData(form).entries());
        window.PKM_API.login(data.email, data.password).then(() => {
          location.href = 'member-portal.html';
        }).catch(error => {
          if (status) status.textContent = error.message;
        });
      });
    });
  };

  const bindSearch = () => {
    document.querySelectorAll('[data-pkm-search]').forEach(input => {
      const section = input.closest('[data-feature-route]') || document;
      const category = section.querySelector('[data-pkm-category]');
      const updateResults = () => {
        const query = input.value.trim().toLowerCase();
        let visibleCount = 0;
        section.querySelectorAll('[data-pkm-filter-row]').forEach(row => {
          const translated = Array.from(row.querySelectorAll('[data-th][data-en]'))
            .flatMap(label => [label.dataset.th, label.dataset.en]);
          const searchable = [row.textContent, ...translated].join(' ').toLowerCase();
          row.hidden = !searchable.includes(query) ||
            Boolean(category?.value && row.dataset.category !== category.value);
          if (!row.hidden) visibleCount += 1;
        });
        const empty = section.querySelector('[data-pkm-no-results]');
        if (empty) empty.hidden = visibleCount !== 0;
      };
      input.addEventListener('input', updateResults);
      category?.addEventListener('change', updateResults);
    });
  };

  const bindToggles = () => {
    document.querySelectorAll('.feature-toggle').forEach(toggle => {
      toggle.addEventListener('click', () => {
        const pressed = toggle.getAttribute('aria-pressed') !== 'true';
        toggle.setAttribute('aria-pressed', String(pressed));
        const state = read();
        state.privacy = state.privacy || {};
        state.privacy[toggle.dataset.privacyKey] = pressed;
        write(state);
      });
      const state = read();
      const saved = state.privacy?.[toggle.dataset.privacyKey];
      if (typeof saved === 'boolean') toggle.setAttribute('aria-pressed', String(saved));
    });
  };

  const bindPreviewDrafts = () => {
    document.querySelectorAll('form[data-pkm-save], form[data-pkm-register], form[data-pkm-login]').forEach(form => {
      const draftKey = `pkm-preview-draft:${location.pathname}:${form.dataset.pkmSave !== undefined ? 'save' : form.dataset.pkmRegister !== undefined ? 'register' : 'login'}`;
      try {
        const draft = JSON.parse(sessionStorage.getItem(draftKey) || '{}');
        for (const [name, value] of Object.entries(draft)) {
          const field = form.elements.namedItem(name);
          if (!field) continue;
          if (field.type === 'checkbox') field.checked = Boolean(value);
          else if (field.type !== 'password') field.value = value;
        }
      } catch {}

      form.addEventListener('input', () => {
        const draft = {};
        new FormData(form).forEach((value, name) => {
          const field = form.elements.namedItem(name);
          if (field?.type === 'checkbox') draft[name] = field.checked;
          else if (field?.type !== 'password') draft[name] = value;
        });
        try { sessionStorage.setItem(draftKey, JSON.stringify(draft)); } catch {}
      });
      form.addEventListener('change', () => {
        const draft = {};
        [...form.elements].forEach(field => {
          if (!field.name || field.type === 'password') return;
          draft[field.name] = field.type === 'checkbox' ? field.checked : field.value;
        });
        try { sessionStorage.setItem(draftKey, JSON.stringify(draft)); } catch {}
      });
    });
  };

  document.addEventListener('DOMContentLoaded', () => {
    navigate();
    bindForms();
    bindPreviewDrafts();
    bindSearch();
    bindToggles();
  });
  window.addEventListener('hashchange', navigate);
  return { read, write };
})();

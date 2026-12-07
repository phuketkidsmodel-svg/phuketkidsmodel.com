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
    const hash = location.hash.replace(/^#\/?/, '') || document.querySelector('[data-default-route]')?.dataset.defaultRoute;
    document.querySelectorAll('[data-feature-route]').forEach(route => {
      const active = route.dataset.featureRoute === hash;
      route.classList.toggle('is-active', active);
      route.hidden = !active;
    });
    document.querySelectorAll('[data-feature-link]').forEach(link => {
      link.setAttribute('aria-current', link.dataset.featureLink === hash ? 'page' : 'false');
    });
  };

  const bindForms = () => {
    document.querySelectorAll('[data-pkm-register]').forEach(form => {
      form.addEventListener('submit', event => {
        event.preventDefault();
        const data = Object.fromEntries(new FormData(form).entries());
        const status = form.querySelector('[data-form-status]');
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
        if (window.PKM_API && location.pathname.endsWith('talent-discovery.html')) {
          window.PKM_API.employerRequest({
            organization: data.organization,
            contactEmail: data.email,
            talentType: data.talentType,
            preferredDate: data.date,
            details: data.details
          }).then(() => {
            setStatus(status, 'ส่งคำขอความสามารถเพื่อรอการตรวจสอบแล้ว', 'Talent request submitted for review.');
          }).catch(error => {
            if (status) status.textContent = error.message;
          });
          return;
        }
        if (window.PKM_API) {
          window.PKM_API.saveProfile({
            primary_talent: data.talent,
            summary: data.summary || data.interests || ''
          }).catch(error => {
            if (status) status.textContent = error.message;
          }).then(() => {
            if (status && !status.textContent) setStatus(status, 'บันทึกการเปลี่ยนแปลงในระบบแล้ว', 'Changes saved to the backend.');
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
        const data = Object.fromEntries(new FormData(form).entries());
        const status = form.querySelector('[data-form-status]');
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
      input.addEventListener('input', () => {
        const query = input.value.trim().toLowerCase();
        document.querySelectorAll('[data-pkm-filter-row]').forEach(row => {
          row.hidden = Boolean(query) && !row.textContent.toLowerCase().includes(query);
        });
      });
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

  document.addEventListener('DOMContentLoaded', () => {
    navigate();
    bindForms();
    bindSearch();
    bindToggles();
  });
  window.addEventListener('hashchange', navigate);
  return { read, write };
})();

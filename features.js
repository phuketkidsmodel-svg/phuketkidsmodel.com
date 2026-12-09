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

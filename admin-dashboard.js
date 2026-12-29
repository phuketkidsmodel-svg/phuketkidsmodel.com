(() => {
  const api = window.PKM_API;
  const loadedRoutes = new Set();
  const pendingRoutes = new Map();
  let adminReady = false;
  const number = value => Number(value || 0).toLocaleString();
  const date = value => value ? String(value).slice(0, 10) : '—';
  const element = (tag, text, className) => {
    const node = document.createElement(tag);
    if (text !== undefined && text !== null) node.textContent = String(text);
    if (className) node.className = className;
    return node;
  };
  const auditActor = row => {
    const node = element('span');
    const id = row.original_actor_id ?? row.user_id;
    const suffix = id === null || id === undefined ? '' : ` #${id}`;
    if (row.actor_reference_status === 'unresolved_original_reference') {
      node.dataset.th = `บุคคลในประวัติที่ไม่สามารถระบุตัวตน${suffix}`;
      node.dataset.en = `Unresolved historical actor${suffix}`;
    } else if (row.actor_reference_status === 'no_actor_recorded') {
      node.dataset.th = 'ระบบ';
      node.dataset.en = 'System';
    } else if (row.actor_reference_status === 'linked_user') {
      if (row.actor_is_active === 1) {
        node.dataset.th = `ผู้ใช้ที่ใช้งานอยู่${suffix}`;
        node.dataset.en = `Active user${suffix}`;
      } else if (row.actor_is_active === 0) {
        node.dataset.th = `ผู้ใช้ที่ปิดใช้งาน${suffix}`;
        node.dataset.en = `Inactive user${suffix}`;
      } else {
        node.dataset.th = `ผู้ใช้ที่เชื่อมโยง${suffix}`;
        node.dataset.en = `Linked user${suffix}`;
      }
    } else {
      node.dataset.th = 'ไม่ทราบสถานะผู้ดำเนินการ';
      node.dataset.en = 'Unknown actor status';
    }
    node.textContent = document.documentElement.lang === 'en' ? node.dataset.en : node.dataset.th;
    return node;
  };
  const bytes = value => {
    const size = Number(value || 0);
    if (size < 1024) return `${number(size)} B`;
    const units = ['KB', 'MB', 'GB', 'TB'];
    let amount = size / 1024;
    let unit = 0;
    while (amount >= 1024 && unit < units.length - 1) {
      amount /= 1024;
      unit += 1;
    }
    return `${amount.toFixed(1)} ${units[unit]}`;
  };

  function setStatus(message, route = 'dashboard') {
    const section = document.querySelector(`[data-feature-route="${route}"]`);
    if (!section) return;
    let status = route === 'dashboard'
      ? document.getElementById('admin-dashboard-status')
      : section.querySelector('.admin-status');
    if (!status) {
      status = element('p', '', 'admin-status');
      status.setAttribute('role', 'status');
      section.prepend(status);
    }
    status.textContent = message;
    status.hidden = !message;
  }

  function renderTable(id, rows, columns, emptyMessage = 'No records found.') {
    const body = document.getElementById(id);
    if (!body) return;
    body.replaceChildren();
    if (!rows.length) {
      const row = element('tr');
      const cell = element('td', emptyMessage);
      cell.colSpan = columns.length;
      row.append(cell);
      body.append(row);
      return;
    }
    for (const data of rows) {
      const row = element('tr');
      row.dataset.pkmFilterRow = '';
      for (const column of columns) {
        const cell = element('td');
        const value = column.render ? column.render(data) : data[column.key];
        if (value instanceof Node) cell.append(value);
        else cell.textContent = value === undefined || value === null || value === '' ? '—' : String(value);
        row.append(cell);
      }
      body.append(row);
    }
  }

  function renderDashboard(data) {
    document.getElementById('admin-total-members').textContent = number(data.memberStats?.total);
    document.getElementById('admin-active-members').textContent = number(data.memberStats?.active);
    document.getElementById('admin-pending-members').textContent = number(data.memberStats?.pending);
    document.getElementById('admin-account-name').textContent = data.adminName || 'Administrator';

    renderTable('admin-membership-overview', data.membershipOverview || [], [
      { key: 'plan' }, { key: 'status' }, { render: row => number(row.count) }
    ]);

    const chart = document.getElementById('admin-member-growth');
    chart.replaceChildren();
    const growth = data.memberGrowth || [];
    const max = Math.max(1, ...growth.map(item => Number(item.count || 0)));
    if (growth.length) {
      for (const item of growth) {
        const column = element('div', undefined, 'admin-growth-column');
        const value = Number(item.count || 0);
        const bar = element('span', undefined, 'admin-growth-bar');
        bar.style.height = `${Math.max(5, (value / max) * 100)}%`;
        bar.title = `${item.month}: ${number(value)} new members`;
        const count = element('strong', number(value));
        const label = element('small', item.month);
        column.append(count, bar, label);
        chart.append(column);
      }
    } else {
      chart.append(element('p', 'No growth data available.'));
    }

    renderTable('admin-recent-applications', data.recentApplications || [], [
      { render: row => row.display_name || row.email },
      { key: 'consent_status' },
      { render: row => date(row.created_at) }
    ]);
    renderTable('admin-upcoming-renewals', data.upcomingRenewals || [], [
      { render: row => row.display_name || row.email },
      { key: 'plan' },
      { render: row => date(row.renews_at) }
    ]);
    renderTable('admin-portfolio-updates', data.portfolioUpdates || [], [
      { key: 'year' }, { key: 'status' }, { render: row => number(row.count) }
    ]);
    renderTable('admin-employer-requests', data.recentEmployerRequests || [], [
      { key: 'organization' }, { key: 'talent_type' }, { key: 'status' }
    ]);
    document.getElementById('admin-storage-total').textContent =
      `${bytes(data.storageTotal?.bytes)} · ${number(data.storageTotal?.files)} files`;
    renderTable('admin-storage-breakdown', data.storageByFolder || [], [
      { key: 'folder' }, { render: row => number(row.files) }, { render: row => bytes(row.bytes) }
    ]);

    const notifications = document.getElementById('admin-system-notifications');
    notifications.replaceChildren();
    const items = data.systemNotifications || [];
    if (!items.length) notifications.append(element('li', 'No system notifications.'));
    for (const item of items) {
      const entry = element('li');
      entry.append(element('strong', item.title || item.notification_type || 'Notification'));
      if (item.body) entry.append(element('span', item.body));
      entry.append(element('small', date(item.created_at)));
      notifications.append(entry);
    }
  }

  function renderMedia(rows) {
    const body = document.getElementById('admin-media');
    body.replaceChildren();
    if (!rows.length) {
      const row = element('tr');
      const cell = element('td', 'No media files found.');
      cell.colSpan = 6;
      row.append(cell);
      body.append(row);
      return;
    }
    for (const media of rows) {
      const row = element('tr');
      row.dataset.pkmFilterRow = '';
      [
        media.member_name,
        media.original_name,
        `${media.folder || media.kind} / ${media.portfolio_year || '—'}`,
        bytes(media.size_bytes),
        media.status
      ].forEach(value => row.append(element('td', value || '—')));
      const actions = element('td');
      if (media.status === 'pending') {
        for (const [status, label] of [['approved', 'Approve'], ['rejected', 'Reject']]) {
          const button = element('button', label, 'admin-review-button');
          button.type = 'button';
          button.addEventListener('click', async () => {
            button.disabled = true;
            try {
              await api.adminSetMediaStatus(media.id, status);
              media.status = status;
              row.cells[4].textContent = status;
              actions.replaceChildren(element('span', 'Reviewed'));
            } catch (error) {
              button.disabled = false;
              setStatus(`Could not update media: ${error.message}`, 'media');
            }
          });
          actions.append(button);
        }
      } else {
        actions.textContent = '—';
      }
      row.append(actions);
      body.append(row);
    }
  }

  async function mountOwnerTalentSearch() {
    if (document.getElementById('owner-talent-search')) return;
    const session = await api.me();
    if (session.user?.role !== 'owner' || !session.mfa?.verified) return;
    const section = document.querySelector('[data-feature-route="members"]');
    if (!section || document.getElementById('owner-talent-search')) return;
    const panel = element('section', null, 'feature-panel');
    panel.id = 'owner-talent-search';
    const tr = (th, en) => document.documentElement.lang === 'th' ? th : en;
    panel.append(element('h2', 'MASTER TALENT DIRECTORY'));
    const form = element('form', null, 'feature-toolbar');
    const field = (name, label) => {
      const wrapper = element('label', label);
      const input = element('input');
      input.type = 'search'; input.name = name; input.maxLength = 100;
      wrapper.append(input); form.append(wrapper); return input;
    };
    const q = field('q', tr('ชื่อหรือรหัสสมาชิก', 'Name or member ID'));
    const talent = field('talent', tr('ความสามารถ', 'Talent or skill'));
    const submit = element('button', tr('ค้นหา', 'Search'), 'pill');
    submit.type = 'submit'; form.append(submit); panel.append(form);
    const status = element('p'); status.setAttribute('role','status'); panel.append(status);
    const wrap = element('div', null, 'feature-table-wrap');
    const table = element('table', null, 'feature-table');
    const head = element('thead'); const header = element('tr');
    ['Name / ชื่อ','Talent ID','Talent / ความสามารถ','Review / ตรวจสอบ','Consent / ความยินยอม'].forEach(label => {
      const th = element('th',label); th.scope='col'; header.append(th);
    });
    head.append(header); table.append(head);
    const body = element('tbody'); body.id='owner-talent-results'; table.append(body);
    wrap.append(table); panel.append(wrap);
    const nav = element('div', null, 'feature-toolbar');
    const prev = element('button',tr('ก่อนหน้า','Previous'),'pill outline');
    const next = element('button',tr('ถัดไป','Next'),'pill outline');
    prev.type=next.type='button'; prev.disabled=next.disabled=true;
    nav.append(prev,next); panel.append(nav); section.prepend(panel);
    const detail=element('section',null,'feature-panel');
    detail.hidden=true; detail.setAttribute('aria-label','Private talent profile'); panel.append(detail);
    let detailSequence=0;
    async function openProfile(id) {
      const seq=++detailSequence;
      detail.hidden=false; detail.replaceChildren(element('p',tr('กำลังเรียกประวัติ…','Loading profile…')));
      try {
        const data=await api.request('/api/admin/owner/talent-profile/'+encodeURIComponent(id),{cache:'no-store'});
        if(seq!==detailSequence)return;
        const close=element('button',tr('ปิดประวัติ','Close profile'),'pill outline');
        close.type='button'; close.addEventListener('click',()=>{detailSequence++;detail.hidden=true;detail.replaceChildren();});
        const p=data.profile;
        detail.replaceChildren(element('h3',p.display_name),close);
        for(const [label,value] of [['Talent ID',p.member_uuid],['Talent',p.primary_talent],['Date of birth',p.date_of_birth],['Review',p.approval_status],['Consent',p.consent_status],['Summary',p.summary]]) {
          detail.append(element('p',label+': '+(value||'—')));
        }
        for(const [label,rows,key] of [['Talents',data.talents,'talent_name'],['Achievements',data.achievements,'title'],['Training',data.training,'title']]) {
          detail.append(element('h4',label));
          const list=element('ul');
          for(const row of rows||[])list.append(element('li',row[key]));
          if(!list.children.length)list.append(element('li','—'));
          detail.append(list);
        }
        detail.append(element('p',tr('สำหรับตรวจสอบภายในเท่านั้น','Internal review only')));
      }catch(error){if(seq===detailSequence)detail.replaceChildren(element('p',error.message));}
    }
    let page=1, total=0, busy=false, filters={q:'',talent:''};
    async function load(target) {
      if(busy) return;
      busy=true; submit.disabled=prev.disabled=next.disabled=true;
      status.textContent=tr('กำลังค้นหา…','Searching…');
      body.replaceChildren(); detailSequence++; detail.hidden=true; detail.replaceChildren();
      try {
        const query=new URLSearchParams({...filters,page:String(target),limit:'25'});
        const result=await api.request('/api/admin/owner/talent-search?'+query,{cache:'no-store'});
        page=result.page; total=result.total;
        renderTable(body.id,result.members || [],[
          {render:row=>{const b=element('button',row.display_name||row.member_uuid||'Profile','pill outline');b.type='button';b.addEventListener('click',()=>openProfile(row.profile_id));return b;}},{key:'member_uuid'},{key:'primary_talent'},
          {key:'approval_status'},{key:'consent_status'}
        ],tr('ไม่พบข้อมูล','No records found.'));
        status.textContent=tr('ผลลัพธ์ทั้งหมด ','Total results: ')+total+' · '+tr('หน้า ','Page ')+page;
      } catch(error) {
        total=0; status.textContent=tr('ค้นหาไม่สำเร็จ: ','Search failed: ')+error.message;
      } finally {
        busy=false; submit.disabled=false; prev.disabled=page<=1 || total===0; next.disabled=page*25>=total;
      }
    }
    form.addEventListener('submit',event=>{event.preventDefault(); if(busy)return; filters={q:q.value.trim(),talent:talent.value.trim()}; load(1);});
    prev.addEventListener('click',()=>load(page-1));
    next.addEventListener('click',()=>load(page+1));
    await load(1);
  }

  const routeLoaders = {
    members: async () => {
      await mountOwnerTalentSearch();
      const data = await api.adminMembers();
      renderTable('admin-members', data.members || [], [
        { render: row => row.display_name || row.email },
        { key: 'email' }, { key: 'role' }, { key: 'primary_talent' },
        { key: 'consent_status' }, { render: row => Number(row.active) ? 'Active' : 'Inactive' }
      ]);
    },
    portfolios: async () => {
      const data = await api.adminPortfolios();
      renderTable('admin-portfolios', data.portfolios || [], [
        { key: 'member_name' }, { key: 'year' }, { key: 'version_label' },
        { key: 'status' }, { render: row => number(row.media_count) },
        { render: row => number(row.achievement_count) },
        { render: row => number(row.training_count) }
      ]);
    },
    media: async () => {
      const data = await api.adminMedia();
      renderMedia(data.media || []);
    },
    payments: async () => {
      const data = await api.adminPayments();
      renderTable('admin-payments', data.payments || [], [
        { render: row => row.display_name || row.email },
        { render: row => number(row.amount) }, { key: 'currency' },
        { key: 'status' }, { render: row => date(row.created_at) }
      ]);
    },
    projects: async () => {
      const data = await api.adminProjects();
      renderTable('admin-projects', data.requests || [], [
        { key: 'organization' }, { key: 'contact_email' }, { key: 'talent_type' },
        { render: row => date(row.preferred_date) }, { key: 'status' }
      ]);
    },
    shortlists: async () => {
      const data = await api.adminShortlists();
      renderTable('admin-shortlists', data.shortlists || [], [
        { key: 'organization' }, { key: 'name' },
        { render: row => number(row.member_count) }, { key: 'status' },
        { render: row => date(row.created_at) }
      ]);
    },
    consents: async () => {
      const data = await api.adminConsents();
      renderTable('admin-consents', data.consents || [], [
        { key: 'member_name' }, { key: 'guardian_name' }, { key: 'consent_type' },
        { render: row => Number(row.granted) ? 'Granted' : 'Denied' },
        { render: row => date(row.recorded_at) }, { render: row => date(row.expires_at) }
      ]);
    },
    reports: async () => {
      const data = await api.adminAudit();
      renderTable('admin-audit', data.audit || [], [
        { key: 'action' }, { render: row => [row.entity_type, row.entity_id].filter(Boolean).join(' #') },
        { render: auditActor }, { render: row => date(row.created_at) },
        { key: 'metadata' }
      ]);
    }
  };

  async function loadRoute(route) {
    if (route === 'dashboard') {
      if (loadedRoutes.has(route) || pendingRoutes.has(route)) return pendingRoutes.get(route);
      const request = api.adminDashboard()
        .then(async data => {
          const session = await api.me();
          data.adminName = session.user?.displayName || session.user?.email || 'Administrator';
          renderDashboard(data);
          loadedRoutes.add(route);
          setStatus('');
        })
        .catch(error => setStatus(`${window.PKM_I18N?.get('couldNotLoadDashboard') || 'Could not load dashboard'}: ${error.message}`))
        .finally(() => pendingRoutes.delete(route));
      pendingRoutes.set(route, request);
      setStatus(window.PKM_I18N?.get('loadingDashboard') || 'Loading dashboard data…');
      return request;
    }
    const loader = routeLoaders[route];
    if (!loader || loadedRoutes.has(route) || pendingRoutes.has(route)) return pendingRoutes.get(route);
    setStatus(window.PKM_I18N?.get('loadingData') || 'Loading data…', route);
    const request = loader()
      .then(() => {
        loadedRoutes.add(route);
        setStatus('', route);
      })
      .catch(error => setStatus(`${window.PKM_I18N?.get('couldNotLoadData') || 'Could not load data'}: ${error.message}`, route))
      .finally(() => pendingRoutes.delete(route));
    pendingRoutes.set(route, request);
    return request;
  }

  function activeRoute() {
    return location.hash.replace(/^#\/?/, '') ||
      document.querySelector('[data-default-route]')?.dataset.defaultRoute ||
      'dashboard';
  }

  function showAdminAuth(mode, message = '') {
    const panel = document.getElementById('admin-auth-panel');
    const shell = document.getElementById('admin-feature-shell');
    const login = document.getElementById('admin-login-form');
    const setup = document.getElementById('admin-mfa-setup-form');
    const code = document.getElementById('admin-mfa-code-form');
    const secret = document.getElementById('admin-mfa-secret');
    const status = document.getElementById('admin-auth-status');
    panel.hidden = false;
    shell.hidden = true;
    login.hidden = mode !== 'login';
    setup.hidden = mode !== 'setup';
    code.hidden = mode !== 'verify' && mode !== 'confirm';
    secret.hidden = mode !== 'confirm';
    status.hidden = !message;
    status.textContent = message;
    if (mode === 'verify' || mode === 'confirm') {
      code.querySelector('input[name="code"]').value = '';
      code.querySelector('input[name="code"]').focus();
    }
  }

  function enterAdmin() {
    adminReady = true;
    document.getElementById('admin-auth-panel').hidden = true;
    document.getElementById('admin-feature-shell').hidden = false;
    loadRoute(activeRoute());
  }

  function bindAdminAuth() {
    const login = document.getElementById('admin-login-form');
    const setup = document.getElementById('admin-mfa-setup-form');
    const code = document.getElementById('admin-mfa-code-form');
    const secret = document.getElementById('admin-mfa-secret');
    let mfaSetupPending = false;

    const passwordInput = login.querySelector('input[name="password"]');
    const passwordToggle = login.querySelector('.admin-password-toggle');
    if(passwordToggle && passwordInput){
      passwordToggle.addEventListener('click',()=>{
        const showing=passwordInput.type==='text';
        passwordInput.type=showing?'password':'text';
        passwordToggle.setAttribute('aria-pressed',String(!showing));
        passwordToggle.textContent=document.documentElement.lang==='th'?(showing?'แสดง':'ซ่อน'):(showing?'Show':'Hide');
      });
    }

    const forgotButton=document.getElementById('admin-forgot-password');
    if(forgotButton){
      forgotButton.addEventListener('click',async()=>{
        const email=login.querySelector('input[name="email"]').value.trim();
        const status=document.getElementById('admin-login-status');
        if(!email){
          status.hidden=false;
          status.textContent=document.documentElement.lang==='th'?'กรุณากรอกอีเมลก่อน':'Please enter your email first.';
          return;
        }
        forgotButton.disabled=true;
        try{
          await api.forgotPassword(email);
          status.hidden=false;
          status.textContent=document.documentElement.lang==='th'?'ส่งคำขอตั้งรหัสผ่านใหม่แล้ว':'Password reset requested.';
        }catch(error){
          status.hidden=false;
          status.textContent=error.message==='Password reset is unavailable'
            ? (document.documentElement.lang==='th'?'ขณะนี้ยังไม่สามารถตั้งรหัสผ่านใหม่ได้':'Password reset is currently unavailable.')
            : error.message;
        }finally{forgotButton.disabled=false;}
      });
    }

    login.addEventListener('submit', async event => {
      event.preventDefault();
      const data = Object.fromEntries(new FormData(login).entries());
      const submit=login.querySelector('button[type="submit"]');
      if(submit){submit.disabled=true;submit.dataset.originalText=submit.textContent;submit.textContent=document.documentElement.lang==='th'?'กำลังเข้าสู่ระบบ…':'Signing in…';}
      const status=document.getElementById('admin-login-status');
      status.hidden=true;
      try {
        const result = await api.login(data.email, data.password);
        if (!['owner', 'super_admin', 'pkm_staff', 'portfolio_editor', 'finance_admin'].includes(result.user?.role)) {
          showAdminAuth('login', document.documentElement.lang==='th'?'บัญชีนี้ไม่มีสิทธิ์จัดการเว็บไซต์':'This account does not have administrator access.');
          return;
        }
        if (result.mfaSetupRequired) {
          setup.querySelector('input[name="password"]').value = data.password;
          showAdminAuth('setup');
        } else if (result.mfaRequired) {
          showAdminAuth('verify');
        } else {
          enterAdmin();
        }
      } catch (error) {
        status.hidden=false;
        status.textContent=document.documentElement.lang==='th'?(error.message==='Authentication required'?'กรุณาเข้าสู่ระบบเพื่อจัดการเว็บไซต์':error.message==='Invalid email or password'?'อีเมลหรือรหัสผ่านไม่ถูกต้อง':error.message):error.message;
        showAdminAuth('login', status.textContent);
      } finally {
        if(submit){submit.disabled=false;submit.textContent=submit.dataset.originalText|| (document.documentElement.lang==='th'?'เข้าสู่ระบบ':'Sign in');}
      }
    });

    setup.addEventListener('submit', async event => {
      event.preventDefault();
      try {
        const result = await api.mfaSetup(setup.querySelector('input[name="password"]').value);
        secret.textContent = `Add this key to an authenticator app, then enter its six-digit code: ${result.secret} · ${result.otpauthUri}`;
        mfaSetupPending = true;
        showAdminAuth('confirm');
      } catch (error) {
        showAdminAuth('setup', error.message);
      }
    });

    code.addEventListener('submit', async event => {
      event.preventDefault();
      const value = code.querySelector('input[name="code"]').value;
      try {
        if (mfaSetupPending) await api.mfaConfirmSetup(value);
        else await api.mfaVerify(value);
        enterAdmin();
      } catch (error) {
        showAdminAuth(mfaSetupPending ? 'confirm' : 'verify', error.message);
      }
    });
  }

  document.addEventListener('DOMContentLoaded', () => {
    if (!api) {
      setStatus(window.PKM_I18N?.get('adminUnavailable') || 'Admin API is unavailable. Reload the page or contact support.');
      return;
    }
    bindAdminAuth();
    api.me().then(session => {
      const staff = ['owner', 'super_admin', 'pkm_staff', 'portfolio_editor', 'finance_admin'].includes(session.user?.role);
      if (!staff) {
        showAdminAuth('login', 'This account does not have administrator access.');
      } else if (session.mfa?.setupRequired) {
        showAdminAuth('setup');
      } else if (!session.mfa?.verified) {
        showAdminAuth('verify');
      } else {
        enterAdmin();
      }
    }).catch(error => showAdminAuth('login', error.message));
  });
  window.addEventListener('hashchange', () => {
    if (adminReady) loadRoute(activeRoute());
  });
})();

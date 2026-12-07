(() => {
  const api = window.PKM_API;
  const loadedRoutes = new Set();
  const pendingRoutes = new Map();
  const number = value => Number(value || 0).toLocaleString();
  const date = value => value ? String(value).slice(0, 10) : '—';
  const element = (tag, text, className) => {
    const node = document.createElement(tag);
    if (text !== undefined && text !== null) node.textContent = String(text);
    if (className) node.className = className;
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

  const routeLoaders = {
    members: async () => {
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
        { render: row => row.user_id || 'System' }, { render: row => date(row.created_at) },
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
        .catch(error => setStatus(`Could not load dashboard: ${error.message}`))
        .finally(() => pendingRoutes.delete(route));
      pendingRoutes.set(route, request);
      setStatus('Loading dashboard data…');
      return request;
    }
    const loader = routeLoaders[route];
    if (!loader || loadedRoutes.has(route) || pendingRoutes.has(route)) return pendingRoutes.get(route);
    setStatus('Loading data…', route);
    const request = loader()
      .then(() => {
        loadedRoutes.add(route);
        setStatus('', route);
      })
      .catch(error => setStatus(`Could not load data: ${error.message}`, route))
      .finally(() => pendingRoutes.delete(route));
    pendingRoutes.set(route, request);
    return request;
  }

  function activeRoute() {
    return location.hash.replace(/^#\/?/, '') ||
      document.querySelector('[data-default-route]')?.dataset.defaultRoute ||
      'dashboard';
  }

  document.addEventListener('DOMContentLoaded', () => {
    if (!api) {
      setStatus('Admin API is unavailable. Reload the page or contact support.');
      return;
    }
    loadRoute(activeRoute());
  });
  window.addEventListener('hashchange', () => loadRoute(activeRoute()));
})();

window.PKM_API = {
  async request(path, options = {}) {
    const response = await fetch(path, {
      ...options,
      headers: {
        'Content-Type': 'application/json',
        ...(options.headers || {})
      },
      credentials: 'same-origin'
    });
    if (response.status === 204) return null;
    let payload = {};
    try { payload = await response.json(); } catch {}
    if (!response.ok) throw new Error(payload.error || 'Request failed');
    return payload;
  },
  register({ email, password, displayName, role }) {
    return this.request('/api/auth/register', {
      method: 'POST',
      body: JSON.stringify({ email, password, displayName, role })
    });
  },
  login(email, password) {
    return this.request('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email, password })
    });
  },
  logout() {
    return this.request('/api/auth/logout', { method: 'POST', body: '{}' });
  },
  me() {
    return this.request('/api/auth/me');
  },
  profile() {
    return this.request('/api/profile');
  },
  profileHierarchy() {
    return this.request('/api/profile/hierarchy');
  },
  createTalent(talent) {
    return this.request('/api/profile/talents', {
      method: 'POST',
      body: JSON.stringify(talent)
    });
  },
  createPortfolioVersion(version) {
    return this.request('/api/profile/portfolio-versions', {
      method: 'POST',
      body: JSON.stringify(version)
    });
  },
  createAchievement(achievement) {
    return this.request('/api/profile/achievements', {
      method: 'POST',
      body: JSON.stringify(achievement)
    });
  },
  createTraining(training) {
    return this.request('/api/profile/training', {
      method: 'POST',
      body: JSON.stringify(training)
    });
  },
  saveProfile(profile) {
    return this.request('/api/profile', {
      method: 'PUT',
      body: JSON.stringify(profile)
    });
  },
  async uploadMedia(files, year, folder) {
    const form = new FormData();
    for (const file of files) form.append('files', file);
    form.append('year', String(year));
    form.append('folder', folder);
    const response = await fetch('/api/media', {
      method: 'POST',
      body: form,
      credentials: 'same-origin'
    });
    const payload = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(payload.error || 'Upload failed');
    return payload;
  },
  async createMediaDownloadUrl(id) {
    return this.request(`/api/media/${id}/download-url`, {
      method: 'POST',
      body: '{}'
    });
  },
  talentProfiles(query = '') {
    return this.request(`/api/talent-profiles?q=${encodeURIComponent(query)}`);
  },
  employerRequest(request) {
    return this.request('/api/employer-requests', {
      method: 'POST',
      body: JSON.stringify(request)
    });
  },
  adminDashboard() {
    return this.request('/api/admin/dashboard');
  },
  adminMembers() {
    return this.request('/api/admin/members');
  },
  adminPortfolios() {
    return this.request('/api/admin/portfolios');
  },
  adminMedia() {
    return this.request('/api/admin/media');
  },
  adminSetMediaStatus(id, status) {
    return this.request(`/api/admin/media/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: JSON.stringify({ status })
    });
  },
  adminMemberships() {
    return this.request('/api/admin/memberships');
  },
  adminPayments() {
    return this.request('/api/admin/payments');
  },
  adminProjects() {
    return this.request('/api/admin/employer-requests');
  },
  adminShortlists() {
    return this.request('/api/admin/shortlists');
  },
  adminConsents() {
    return this.request('/api/admin/consents');
  },
  adminAudit() {
    return this.request('/api/admin/audit');
  }
};

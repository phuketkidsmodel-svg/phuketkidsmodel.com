/* Public content-only pages must not connect to personal-data APIs. */
if (document.documentElement.dataset.pkmRelease === 'mock-test') {
window.PKM_API = {
  async csrfToken() {
    const response = await fetch('/api/auth/csrf', { credentials: 'same-origin', cache: 'no-store' });
    if (!response.ok) throw new Error('Unable to secure request');
    const payload = await response.json();
    return payload.token;
  },
  async request(path, options = {}) {
    const method = (options.method || 'GET').toUpperCase();
    const csrfToken = ['POST', 'PUT', 'PATCH', 'DELETE'].includes(method) ? await this.csrfToken() : null;
    const response = await fetch(path, {
      ...options,
      headers: {
        'Content-Type': 'application/json',
        ...(options.headers || {}),
        ...(csrfToken ? { 'X-CSRF-Token': csrfToken } : {})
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
  verifyEmail(token) {
    return this.request('/api/auth/verify-email', {
      method: 'POST',
      body: JSON.stringify({ token })
    });
  },
  forgotPassword(email) {
    return this.request('/api/auth/forgot-password', {
      method: 'POST',
      body: JSON.stringify({ email })
    });
  },
  resetPassword(token, password) {
    return this.request('/api/auth/reset-password', {
      method: 'POST',
      body: JSON.stringify({ token, password })
    });
  },
  me() {
    return this.request('/api/auth/me');
  },
  mfaSetup(password) {
    return this.request('/api/auth/mfa/setup', {
      method: 'POST',
      body: JSON.stringify({ password })
    });
  },
  mfaConfirmSetup(code) {
    return this.request('/api/auth/mfa/confirm-setup', {
      method: 'POST',
      body: JSON.stringify({ code })
    });
  },
  mfaVerify(code) {
    return this.request('/api/auth/mfa/verify', {
      method: 'POST',
      body: JSON.stringify({ code })
    });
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
  learningPilot() { return this.request('/api/profile/learning-pilot', {cache:'no-store'}); },
  saveLearningStage(year, stage) { return this.request('/api/profile/learning-pilot', {method:'POST', body:JSON.stringify({year,stage})}); },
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
    const csrfToken = await this.csrfToken();
    const response = await fetch('/api/media', {
      method: 'POST',
      body: form,
      headers: { 'X-CSRF-Token': csrfToken },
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

}

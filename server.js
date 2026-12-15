require('dotenv').config();
require('node:fs');
const path = require('node:path');
const fs = require('node:fs');
const crypto = require('node:crypto');
const express = require('express');
const session = require('express-session');
const helmet = require('helmet');
const bcrypt = require('bcryptjs');
const multer = require('multer');
const Stripe = require('stripe');
const { openDatabase } = require('./db');
const { SQLiteSessionStore } = require('./session-store');
const { installOperations } = require('./operations-api');
const { installOnboarding } = require('./operations-onboarding');
const { inspectMedia, mediaAccept } = require('./operations-media-intake');

const app = express();
const port = Number(process.env.PORT || 8000);
const databasePath = process.env.DATABASE_PATH || './data/pkm.sqlite';
const uploadDir = path.resolve(process.env.UPLOAD_DIR || './uploads');
const talentCardPrototype = process.env.PKM_TALENT_CARD_PROTOTYPE === '1';
const onboardingEnabled = process.env.NODE_ENV === 'test' && talentCardPrototype && process.env.PKM_OPERATIONS_INTERNAL === '1' && process.env.PKM_ONBOARDING_INTERNAL === '1';
if (talentCardPrototype) {
  const defaultDatabase = path.resolve(__dirname, 'data/pkm.sqlite');
  const defaultUploads = path.resolve(__dirname, 'uploads');
  if (process.env.NODE_ENV !== 'test' || !process.env.DATABASE_PATH || !process.env.UPLOAD_DIR) {
    throw new Error('Talent Card prototype requires test mode and separate database and upload paths');
  }
  const resolvedDatabase = fs.realpathSync(databasePath);
  const resolvedDefaultDatabase = fs.existsSync(defaultDatabase) ? fs.realpathSync(defaultDatabase) : defaultDatabase;
  const resolvedUploads = fs.realpathSync(uploadDir);
  const resolvedDefaultUploads = fs.existsSync(defaultUploads) ? fs.realpathSync(defaultUploads) : defaultUploads;
  const databaseStat = fs.statSync(resolvedDatabase);
  const defaultStat = fs.existsSync(resolvedDefaultDatabase) ? fs.statSync(resolvedDefaultDatabase) : null;
  const uploadsRelative = path.relative(resolvedDefaultUploads, resolvedUploads);
  const defaultRelative = path.relative(resolvedUploads, resolvedDefaultUploads);
  const isWithin = relative => relative === '' ||
    (relative !== '..' && !relative.startsWith(`..${path.sep}`) && !path.isAbsolute(relative));
  if (resolvedDatabase === resolvedDefaultDatabase ||
      (defaultStat && databaseStat.dev === defaultStat.dev && databaseStat.ino === defaultStat.ino) ||
      isWithin(uploadsRelative) || isWithin(defaultRelative)) {
    throw new Error('Talent Card prototype requires test mode and separate database and upload paths');
  }
}
const siteUrl = process.env.SITE_URL || `http://localhost:${port}`;
const sessionSecret = process.env.SESSION_SECRET;
const mfaSecret = process.env.MFA_ENCRYPTION_KEY;
if (!sessionSecret || Buffer.byteLength(sessionSecret, 'utf8') < 32) {
  throw new Error('SESSION_SECRET with at least 32 bytes is required');
}
if (!mfaSecret || Buffer.byteLength(mfaSecret, 'utf8') < 32 || mfaSecret === sessionSecret) {
  throw new Error('A distinct MFA_ENCRYPTION_KEY with at least 32 bytes is required');
}
const siteProtocol = new URL(siteUrl).protocol;
if (!['http:', 'https:'].includes(siteProtocol) || (process.env.NODE_ENV === 'production' && siteProtocol !== 'https:')) {
  throw new Error('SITE_URL must use HTTP or HTTPS, and production requires HTTPS');
}
const sessionMaxAge = Number(process.env.SESSION_MAX_AGE_MS || 12 * 60 * 60 * 1000);
if (!Number.isInteger(sessionMaxAge) || sessionMaxAge < 1000 || sessionMaxAge > 12 * 60 * 60 * 1000) {
  throw new Error('SESSION_MAX_AGE_MS must be between 1000 and 43200000');
}
const durableSessions = process.env.PKM_SESSION_STORE === 'sqlite';
if (process.env.NODE_ENV === 'production' && (!durableSessions || !process.env.DATABASE_PATH || !path.isAbsolute(databasePath) || !process.env.UPLOAD_DIR || !path.isAbsolute(process.env.UPLOAD_DIR))) {
  throw new Error('Production requires SQLite sessions and explicit absolute database and upload paths');
}
if (process.env.NODE_ENV === 'production') process.umask(0o077);
if (process.env.TRUST_PROXY === '1') app.set('trust proxy', 1);
const mfaEncryptionKey = crypto.createHash('sha256')
  .update(mfaSecret)
  .digest();
const db = openDatabase(databasePath);
const intakeEnabled=process.env.NODE_ENV==='test'&&talentCardPrototype&&process.env.PKM_OPERATIONS_INTERNAL==='1';
if(intakeEnabled) db.exec(`CREATE TABLE IF NOT EXISTS operations_media_intake(
 media_id INTEGER PRIMARY KEY REFERENCES media(id) ON DELETE CASCADE,
 sha256 TEXT NOT NULL, check_version TEXT NOT NULL,
 detected_mime TEXT NOT NULL, checked_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP)`);
const staffRoles = new Set(['owner', 'super_admin', 'pkm_staff', 'portfolio_editor', 'finance_admin']);
const rolePermissions = {
  finance_admin: new Set(['payments.read', 'membership.read', 'membership.manage', 'finance.reports.read']),
  portfolio_editor: new Set(['portfolio.read', 'portfolio.edit', 'portfolio.review']),
  verified_employer: new Set(['project.create', 'shortlist.read', 'portfolio.granted.read', 'interest.create'])
};
const assignablePermissions = new Set([
  'members.read', 'members.review', 'projects.read', 'projects.manage',
  'talent.search', 'shortlists.draft', 'portfolio.read', 'portfolio.edit',
  'portfolio.review', 'consents.read', 'consents.manage', 'guardian.relationships.manage'
]);
const protectedMediaCategories = new Set(['profile', 'photos', 'videos', 'audio', 'documents']);
const mediaLimits = {
  profile: { maxFiles: 1, maxFileBytes: 5 * 1024 * 1024 },
  photos: { maxFiles: 20, maxFileBytes: 5 * 1024 * 1024 },
  videos: { maxFiles: 5, maxFileBytes: 100 * 1024 * 1024 },
  audio: { maxFiles: 5, maxFileBytes: 20 * 1024 * 1024 },
  documents: { maxFiles: 10, maxFileBytes: 5 * 1024 * 1024 }
};
const mediaUploadReservations = new Map();

fs.mkdirSync(uploadDir, { recursive: true });
const publicRoot = path.resolve(__dirname);
const isPathWithin = (directory, candidate) => {
  const relativePath = path.relative(directory, candidate);
  return relativePath === '' || (
    relativePath !== '..' &&
    !relativePath.startsWith(`..${path.sep}`) &&
    !path.isAbsolute(relativePath)
  );
};
app.disable('x-powered-by');

const authAttemptWindows = new Map();
function authRateLimit(maxAttempts, windowMs) {
  return (req, res, next) => {
    const ip = req.ip || req.socket?.remoteAddress || 'unknown';
    const key = `${ip}:${req.path}`;
    const now = Date.now();
    const window = authAttemptWindows.get(key);
    if (!window || now - window.startedAt >= windowMs) {
      authAttemptWindows.set(key, { startedAt: now, attempts: 1 });
      return next();
    }
    window.attempts += 1;
    if (window.attempts > maxAttempts) {
      res.setHeader('Retry-After', String(Math.ceil((windowMs - (now - window.startedAt)) / 1000)));
      return res.status(429).json({ error: 'Too many attempts; please try again later' });
    }
    next();
  };
}

app.use(helmet({
  contentSecurityPolicy: false,
  crossOriginResourcePolicy: { policy: 'same-origin' }
}));
app.use(express.urlencoded({ extended: false, limit: '1mb' }));

app.use(session({
  name: 'pkm.sid',
  secret: sessionSecret,
  resave: false,
  saveUninitialized: false,
  ...(durableSessions ? {store: new SQLiteSessionStore(db, sessionMaxAge, sessionSecret)} : {}),
  cookie: {
    httpOnly: true,
    sameSite: 'lax',
    secure: siteProtocol === 'https:',
    maxAge: sessionMaxAge
  }
}));

function sessionCsrfToken(req) {
  return crypto.createHmac('sha256', sessionSecret).update(`csrf:${req.sessionID}`).digest('hex');
}

app.use('/api', (req, res, next) => {
  res.setHeader('Cache-Control', 'no-store');
  if (!['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method)) return next();
  if (req.path === '/payments/webhook') return next();
  const origin = req.get('origin');
  if (origin) {
    let originUrl;
    try { originUrl = new URL(origin); } catch { return res.status(400).json({ error: 'Invalid origin' }); }
    if (originUrl.origin !== new URL(siteUrl).origin) return res.status(403).json({ error: 'Cross-origin request rejected' });
  }
  const token = req.get('x-csrf-token');
  const expected = sessionCsrfToken(req);
  if (typeof token !== 'string' || typeof expected !== 'string' ||
      !/^[a-f0-9]{64}$/.test(token) || !/^[a-f0-9]{64}$/.test(expected) ||
      !crypto.timingSafeEqual(Buffer.from(token, 'hex'), Buffer.from(expected, 'hex'))) {
    return res.status(403).json({ error: 'Invalid CSRF token', code: 'CSRF_INVALID' });
  }
  next();
});

app.get('/api/auth/csrf', (req, res) => {
  if (!req.session.csrfInitialized) req.session.csrfInitialized = true;
  res.json({ token: sessionCsrfToken(req) });
});

function isMfaVerified(req) {
  return Number.isFinite(req.session.mfaVerifiedAt) &&
    Date.now() - req.session.mfaVerifiedAt < 12 * 60 * 60 * 1000;
}

function requireAuth(req, res, next) {
  if (!req.session.user?.id) return res.status(401).json({ error: 'Authentication required' });
  if (!Number.isFinite(req.session.authenticatedAt) ||
      req.session.authenticatedAt > Date.now() || Date.now() - req.session.authenticatedAt >= sessionMaxAge) {
    req.session.destroy(() => {});
    return res.status(401).json({ error: 'Session expired' });
  }
  const user = db.prepare(`
    SELECT id,member_uuid,email,role,access_role,display_name,active,mfa_enabled
    FROM users WHERE id=?
  `).get(req.session.user.id);
  if (!user || user.active !== 1) {
    req.session.destroy(() => {});
    return res.status(401).json({ error: 'Account is inactive or no longer available' });
  }
  req.authUser = user;
  req.session.user = cleanUser(user);
  next();
}

function optionalAuth(req, res, next) {
  if (!req.session.user?.id) return next();
  return requireAuth(req, res, next);
}

function isSuperAdminRole(user) {
  return Boolean(user && (user.access_role === 'owner' || user.access_role === 'super_admin'));
}

function requireRole(...roles) {
  return (req, res, next) => {
    const allowed = roles.includes(req.authUser?.access_role) ||
      (roles.includes('super_admin') && isSuperAdminRole(req.authUser));
    if (!req.authUser || !allowed) {
      return res.status(403).json({ error: 'Insufficient permissions' });
    }
    if (staffRoles.has(req.authUser.access_role) && !isMfaVerified(req)) {
      const code = req.authUser.mfa_enabled ? 'MFA_REQUIRED' : 'MFA_SETUP_REQUIRED';
      return res.status(403).json({ error: 'Administrator MFA is required', code });
    }
    next();
  };
}

function hasScopedPermission(user, permission, scopeType = 'global', scopeId = null) {
  if (isSuperAdminRole(user)) return true;
  if (user.access_role === 'finance_admin' || user.access_role === 'verified_employer') {
    return rolePermissions[user.access_role]?.has(permission) === true;
  }
  if (user.access_role === 'portfolio_editor') {
    if (!rolePermissions.portfolio_editor.has(permission) || scopeType !== 'portfolio') return false;
    if (!scopeId) return Boolean(db.prepare(`
      SELECT 1 FROM portfolio_assignments
      WHERE user_id=? AND revoked_at IS NULL
        AND (expires_at IS NULL OR julianday(expires_at)>julianday('now')) LIMIT 1
    `).get(user.id));
    return Boolean(db.prepare(`
      SELECT 1 FROM portfolio_assignments
      WHERE user_id=? AND portfolio_version_id=? AND revoked_at IS NULL
        AND (expires_at IS NULL OR julianday(expires_at)>julianday('now'))
    `).get(user.id, scopeId));
  }
  if (user.access_role !== 'pkm_staff') return false;
  return Boolean(db.prepare(`
    SELECT 1 FROM user_permissions
    WHERE user_id=? AND permission=? AND revoked_at IS NULL
      AND (expires_at IS NULL OR julianday(expires_at)>julianday('now'))
      AND (scope_type='global' OR (scope_type=? AND (? IS NULL OR scope_id=?)))
  `).get(user.id, permission, scopeType, scopeId, scopeId));
}

function permissionScopeIds(user, permission, scopeType) {
  if (isSuperAdminRole(user)) return null;
  if (user.access_role === 'portfolio_editor' && scopeType === 'portfolio' &&
    rolePermissions.portfolio_editor.has(permission)) {
    return db.prepare(`
      SELECT portfolio_version_id AS id FROM portfolio_assignments
      WHERE user_id=? AND revoked_at IS NULL
        AND (expires_at IS NULL OR julianday(expires_at)>julianday('now'))
    `).all(user.id).map(row => row.id);
  }
  if (user.access_role !== 'pkm_staff') return [];
  const permissions = db.prepare(`
    SELECT scope_type,scope_id FROM user_permissions
    WHERE user_id=? AND permission=? AND revoked_at IS NULL
      AND (expires_at IS NULL OR julianday(expires_at)>julianday('now'))
  `).all(user.id, permission);
  if (permissions.some(row => row.scope_type === 'global')) return null;
  return permissions.filter(row => row.scope_type === scopeType).map(row => row.scope_id);
}

function validGuardianRelationship(guardianUserId, memberUserId) {
  return Boolean(db.prepare(`
    SELECT 1
    FROM guardian_profiles gp
    JOIN guardian_relationships gr ON gr.guardian_user_id=gp.user_id
    WHERE gp.user_id=? AND gp.verification_status='verified'
      AND gr.member_user_id=? AND gr.status='verified'
      AND gr.verified_at IS NOT NULL
  `).get(guardianUserId, memberUserId));
}

function hasCurrentConsent(memberUserId, projectRequestId, consentType) {
  const projectClause = projectRequestId === null
    ? 'c.project_request_id IS NULL'
    : 'c.project_request_id=?';
  const guardian = db.prepare(`
    SELECT gr.guardian_user_id
    FROM guardian_relationships gr
    JOIN guardian_profiles gp ON gp.user_id=gr.guardian_user_id
    WHERE gr.member_user_id=? AND gr.status='verified' AND gr.verified_at IS NOT NULL
      AND gp.verification_status='verified'
    ORDER BY gr.verified_at DESC LIMIT 1
  `).get(memberUserId);
  if (!guardian) return false;
  const sql = `
    SELECT
      EXISTS(SELECT 1 FROM consent_records c
        WHERE c.member_user_id=? AND c.consent_by_user_id=? AND c.consent_type=?
          AND ${projectClause} AND c.granted=1 AND c.withdrawn_at IS NULL
          AND (c.expires_at IS NULL OR julianday(c.expires_at)>julianday('now'))) AS member_granted,
      EXISTS(SELECT 1 FROM consent_records c
        WHERE c.member_user_id=? AND c.consent_by_user_id=? AND c.consent_type=?
          AND ${projectClause} AND c.granted=1 AND c.withdrawn_at IS NULL
          AND (c.expires_at IS NULL OR julianday(c.expires_at)>julianday('now'))) AS guardian_granted
  `;
  const projectParams = projectRequestId === null ? [] : [projectRequestId];
  const consent = db.prepare(sql).get(
    memberUserId, memberUserId, consentType, ...projectParams,
    memberUserId, guardian.guardian_user_id, consentType, ...projectParams
  );
  return Boolean(consent.member_granted && consent.guardian_granted);
}

function currentEmployerAccount(userId) {
  return db.prepare(`
    SELECT id,organization FROM employer_accounts
    WHERE user_id=? AND status='verified'
  `).get(userId);
}

function addConsentDecision(req, memberUserId, guardianUserId, consentType, projectRequestId, granted, expiresAt) {
  return db.transaction(() => {
    if (!granted) {
      db.prepare(`
        UPDATE consent_records SET granted=0,withdrawn_at=CURRENT_TIMESTAMP
        WHERE member_user_id=? AND consent_by_user_id=? AND consent_type=?
          AND project_request_id IS ? AND granted=1 AND withdrawn_at IS NULL
      `).run(memberUserId, req.authUser.id, consentType, projectRequestId);
    }
    const result = db.prepare(`
      INSERT INTO consent_records
        (member_user_id,guardian_user_id,consent_by_user_id,consent_type,project_request_id,granted,expires_at)
      VALUES (?,?,?,?,?,?,?)
    `).run(memberUserId, guardianUserId, req.authUser.id, consentType, projectRequestId, granted ? 1 : 0, expiresAt);
    if (!granted && projectRequestId) {
      db.prepare(`
        UPDATE access_grants SET revoked_at=COALESCE(revoked_at,CURRENT_TIMESTAMP)
        WHERE project_request_id=? AND portfolio_version_id IN (
          SELECT v.id FROM portfolio_versions v JOIN member_profiles p ON p.id=v.member_profile_id
          WHERE p.user_id=?
        )
      `).run(projectRequestId, memberUserId);
    }
    if (!granted && consentType === 'public_profile') {
      db.prepare(`
        UPDATE member_profiles SET profile_visible=0,portfolio_visible=0,employer_requests_visible=0,
          consent_status='withdrawn',consent_updated_at=CURRENT_TIMESTAMP,updated_at=CURRENT_TIMESTAMP
        WHERE user_id=?
      `).run(memberUserId);
    }
    audit(req, granted ? 'consent.granted' : 'consent.denied', 'consent_record', result.lastInsertRowid, {
      consentType,
      projectRequestId
    });
    return Number(result.lastInsertRowid);
  })();
}

function parseConsentRequest(body) {
  const consentType = String(body.consentType || '');
  const projectRequestId = body.projectRequestId === undefined || body.projectRequestId === null
    ? null
    : Number(body.projectRequestId);
  const expiresAt = String(body.expiresAt || '');
  if (!['public_profile', 'project_portfolio'].includes(consentType)) return { error: 'Unsupported consent type' };
  if ((consentType === 'public_profile' && projectRequestId !== null) ||
      (consentType === 'project_portfolio' && (!Number.isInteger(projectRequestId) || projectRequestId < 1))) {
    return { error: 'Consent scope does not match the project reference' };
  }
  const expiryTime = Date.parse(expiresAt);
  if (!Number.isFinite(expiryTime) || expiryTime <= Date.now()) {
    return { error: 'A future consent expiry is required' };
  }
  if (expiryTime > Date.now() + 366 * 24 * 60 * 60 * 1000) {
    return { error: 'Consent expiry cannot exceed one year' };
  }
  if (body.granted !== true && body.granted !== false) return { error: 'A consent decision is required' };
  return { consentType, projectRequestId, expiresAt, granted: body.granted };
}

function activeEmployerGrantForMedia(mediaId, employerAccountId) {
  const grant = db.prepare(`
    SELECT ag.id,ag.project_request_id,u.id AS member_user_id
    FROM access_grants ag
    JOIN portfolio_versions v ON v.id=ag.portfolio_version_id AND v.status='published'
    JOIN member_profiles p ON p.id=v.member_profile_id
    JOIN users u ON u.id=p.user_id AND u.active=1 AND u.approval_status='approved'
      AND u.access_role='member'
    JOIN portfolio_media pm ON pm.portfolio_version_id=v.id AND pm.media_id=?
      AND pm.status='approved'
    JOIN media m ON m.id=pm.media_id AND m.status='approved'
    JOIN shortlist_members sm ON sm.member_profile_id=p.id AND sm.status='active'
    JOIN talent_shortlists s ON s.id=sm.shortlist_id AND s.status='active'
      AND s.approval_status='approved' AND s.employer_account_id=ag.employer_account_id
    JOIN project_requests pr ON pr.id=ag.project_request_id AND pr.id=s.project_request_id
      AND pr.status='approved'
    WHERE ag.employer_account_id=? AND ag.portfolio_version_id=v.id
      AND ag.scope='view' AND ag.revoked_at IS NULL
      AND (ag.expires_at IS NULL OR julianday(ag.expires_at)>julianday('now'))
  `).get(mediaId, employerAccountId);
  if (!grant || !hasCurrentConsent(grant.member_user_id, grant.project_request_id, 'project_portfolio')) return null;
  return grant;
}

function activeEmployerGrantForPortfolio(portfolioVersionId, employerAccountId, projectRequestId) {
  const grant = db.prepare(`
    SELECT ag.id,ag.project_request_id,u.id AS member_user_id
    FROM access_grants ag
    JOIN portfolio_versions v ON v.id=ag.portfolio_version_id AND v.status='published'
    JOIN member_profiles p ON p.id=v.member_profile_id
    JOIN users u ON u.id=p.user_id AND u.active=1 AND u.access_role='member'
    JOIN shortlist_members sm ON sm.member_profile_id=p.id AND sm.status='active'
    JOIN talent_shortlists s ON s.id=sm.shortlist_id AND s.status='active'
      AND s.approval_status='approved' AND s.employer_account_id=ag.employer_account_id
    JOIN project_requests pr ON pr.id=ag.project_request_id AND pr.id=s.project_request_id
      AND pr.status='approved'
    WHERE ag.portfolio_version_id=? AND ag.employer_account_id=? AND ag.project_request_id=?
      AND ag.scope='view' AND ag.revoked_at IS NULL
      AND (ag.expires_at IS NULL OR julianday(ag.expires_at)>julianday('now'))
  `).get(portfolioVersionId, employerAccountId, projectRequestId);
  if (!grant || !hasCurrentConsent(grant.member_user_id, grant.project_request_id, 'project_portfolio')) return null;
  return grant;
}

function rotateToMfaSession(req, user, callback) {
  regenerateSession(req, user, true, callback);
}

function requirePermission(permission, scopeType = 'global', getScopeId = () => null) {
  return (req, res, next) => {
    if (!req.authUser) return res.status(401).json({ error: 'Authentication required' });
    const scopeId = getScopeId(req);
    if (!hasScopedPermission(req.authUser, permission, scopeType, scopeId)) {
      return res.status(403).json({ error: 'Insufficient permissions' });
    }
    if (staffRoles.has(req.authUser.access_role) && !isMfaVerified(req)) {
      const code = req.authUser.mfa_enabled ? 'MFA_REQUIRED' : 'MFA_SETUP_REQUIRED';
      return res.status(403).json({ error: 'Administrator MFA is required', code });
    }
    next();
  };
}

function audit(req, action, entityType = null, entityId = null, metadata = null) {
  const values = [req.session.user?.id || null, action, entityType, entityId, metadata ? JSON.stringify(metadata) : null];
  db.transaction(() => {
    db.prepare(`INSERT INTO audit_logs (user_id,action,entity_type,entity_id,metadata) VALUES (?,?,?,?,?)`).run(...values);
    db.prepare(`INSERT INTO audit_log (user_id,action,entity_type,entity_id,metadata) VALUES (?,?,?,?,?)`).run(...values);
  })();
}

function cleanUser(row) {
  if (!row) return null;
  return {
    id: row.id,
    memberUuid: row.member_uuid,
    email: row.email,
    role: row.access_role || (row.role === 'admin' ? 'super_admin' : row.role),
    displayName: row.display_name
  };
}

function maskEmail(email) {
  const [local, domain] = String(email || '').split('@');
  if (!local || !domain) return '';
  return `${local.slice(0, 1)}***@${domain}`;
}

function encryptMfaSecret(secret) {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', mfaEncryptionKey, iv);
  const ciphertext = Buffer.concat([cipher.update(secret, 'utf8'), cipher.final()]);
  return [iv, cipher.getAuthTag(), ciphertext].map(part => part.toString('base64url')).join('.');
}

function decryptMfaSecret(encrypted) {
  const [ivValue, tagValue, ciphertextValue] = String(encrypted || '').split('.');
  if (!ivValue || !tagValue || !ciphertextValue) throw new Error('Stored MFA secret is invalid');
  const decipher = crypto.createDecipheriv('aes-256-gcm', mfaEncryptionKey, Buffer.from(ivValue, 'base64url'));
  decipher.setAuthTag(Buffer.from(tagValue, 'base64url'));
  return Buffer.concat([
    decipher.update(Buffer.from(ciphertextValue, 'base64url')),
    decipher.final()
  ]).toString('utf8');
}

function encodeBase32(buffer) {
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
  let value = 0;
  let bits = 0;
  let encoded = '';
  for (const byte of buffer) {
    value = (value << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      encoded += alphabet[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits) encoded += alphabet[(value << (5 - bits)) & 31];
  return encoded;
}

function decodeBase32(value) {
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
  let bits = 0;
  let buffer = 0;
  const output = [];
  for (const character of String(value).toUpperCase().replace(/=+$/, '')) {
    const index = alphabet.indexOf(character);
    if (index < 0) throw new Error('Invalid MFA secret');
    buffer = (buffer << 5) | index;
    bits += 5;
    if (bits >= 8) {
      output.push((buffer >>> (bits - 8)) & 255);
      bits -= 8;
    }
  }
  return Buffer.from(output);
}

function createTotp(secret, time = Date.now()) {
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(Math.floor(time / 30000)));
  const digest = crypto.createHmac('sha1', decodeBase32(secret)).update(counter).digest();
  const offset = digest[digest.length - 1] & 15;
  const binary = ((digest[offset] & 127) << 24) |
    ((digest[offset + 1] & 255) << 16) |
    ((digest[offset + 2] & 255) << 8) |
    (digest[offset + 3] & 255);
  return String(binary % 1000000).padStart(6, '0');
}

function verifyTotp(secret, code, time = Date.now()) {
  if (!/^\d{6}$/.test(String(code || ''))) return false;
  const supplied = Buffer.from(String(code));
  for (const offset of [-30000, 0, 30000]) {
    const expected = Buffer.from(createTotp(secret, time + offset));
    if (crypto.timingSafeEqual(supplied, expected)) return true;
  }
  return false;
}

function regenerateSession(req, user, mfaVerified, callback) {
  req.session.regenerate(error => {
    if (error) return callback(error);
    req.session.user = cleanUser(user);
    req.session.authenticatedAt = Date.now();
    if (mfaVerified) req.session.mfaVerifiedAt = Date.now();
    callback(null);
  });
}

function mfaFailure(req, res) {
  req.session.mfaAttempts = Number(req.session.mfaAttempts || 0) + 1;
  if (req.session.mfaAttempts >= 6) {
    req.session.destroy(() => {});
    return res.status(429).json({ error: 'Too many MFA attempts; sign in again' });
  }
  return res.status(401).json({ error: 'Invalid authentication code' });
}

app.post('/api/payments/webhook', express.raw({ type: 'application/json' }), (req, res) => {
  const secret = process.env.STRIPE_WEBHOOK_SECRET;
  if (!secret || !process.env.STRIPE_SECRET_KEY) return res.status(503).end();
  let event;
  try {
    event = new Stripe(process.env.STRIPE_SECRET_KEY).webhooks.constructEvent(req.body, req.headers['stripe-signature'], secret);
  } catch (error) {
    return res.status(400).json({ error: 'Invalid webhook signature' });
  }
  if (event.type === 'checkout.session.completed') {
    const session = event.data.object;
    const userId = Number(session.metadata?.userId);
    if (Number.isInteger(userId)) {
      db.prepare(`INSERT OR IGNORE INTO payments (user_id,membership_id,amount,currency,status,provider,provider_reference) VALUES (?,?,?,?,?,?,?)`)
        .run(userId, null, session.amount_total || 0, String(session.currency || 'thb'), 'paid', 'stripe', session.id);
    }
  }
  res.json({ received: true });
});

app.use(express.json({ limit: '1mb' }));

function hashAuthToken(token) {
  return crypto.createHash('sha256').update(token).digest('hex');
}

app.post('/api/auth/register', authRateLimit(10, 15 * 60 * 1000), (req, res) => {
  res.status(503).json({ error: 'Registration is unavailable' });
});

app.post('/api/auth/login', authRateLimit(12, 15 * 60 * 1000), async (req, res) => {
  const email = String(req.body.email || '').trim().toLowerCase();
  const password = String(req.body.password || '');
  const user = db.prepare(`SELECT * FROM users WHERE email=? AND active=1 AND approval_status='approved'`).get(email);
  if (!user || !(await bcrypt.compare(password, user.password_hash))) {
    return res.status(401).json({ error: 'Invalid email or password' });
  }
  regenerateSession(req, user, false, error => {
    if (error) return res.status(500).json({ error: 'Session error' });
    audit(req, 'auth.login', 'user', user.id);
    const privileged = staffRoles.has(user.access_role);
    res.json({
      user: cleanUser(user),
      mfaRequired: privileged && user.mfa_enabled === 1,
      mfaSetupRequired: privileged && user.mfa_enabled !== 1
    });
  });
});

app.post('/api/auth/logout', requireAuth, (req, res) => {
  audit(req, 'auth.logout');
  req.session.destroy(() => res.status(204).end());
});

app.post('/api/auth/verify-email', authRateLimit(20, 15 * 60 * 1000), (req, res) => {
  const token = String(req.body.token || '').trim();
  if (!token) return res.status(400).json({ error: 'Verification token required' });
  const record = db.prepare(`
    SELECT * FROM auth_tokens
    WHERE purpose='email_verification' AND token_hash=? AND used_at IS NULL
      AND julianday(expires_at)>julianday('now')
  `).get(hashAuthToken(token));
  if (!record) return res.status(400).json({ error: 'Invalid or expired verification token' });
  db.transaction(() => {
    db.prepare(`UPDATE auth_tokens SET used_at=CURRENT_TIMESTAMP WHERE id=?`).run(record.id);
    db.prepare(`UPDATE users SET active=1,updated_at=CURRENT_TIMESTAMP WHERE id=?`).run(record.user_id);
  })();
  audit(req, 'auth.email.verified', 'user', record.user_id);
  res.json({ verified: true, approvalRequired: true });
});

app.post('/api/auth/forgot-password', authRateLimit(10, 15 * 60 * 1000), (req, res) => {
  res.status(503).json({ error: 'Password reset is unavailable' });
});

app.post('/api/auth/reset-password', authRateLimit(10, 15 * 60 * 1000), (req, res) => {
  res.status(503).json({ error: 'Password reset is unavailable' });
});

app.get('/api/auth/me', requireAuth, (req, res) => {
  const privileged = staffRoles.has(req.authUser.access_role);
  res.json({
    user: cleanUser(req.authUser),
    mfa: {
      required: privileged,
      verified: !privileged || isMfaVerified(req),
      setupRequired: privileged && req.authUser.mfa_enabled !== 1
    }
  });
});

app.post('/api/auth/mfa/setup', requireAuth, async (req, res) => {
  if (!staffRoles.has(req.authUser.access_role)) return res.status(403).json({ error: 'MFA setup is only available to system staff' });
  if (req.authUser.mfa_enabled === 1) return res.status(409).json({ error: 'MFA is already enabled' });
  const user = db.prepare(`SELECT password_hash FROM users WHERE id=?`).get(req.authUser.id);
  if (!user || !(await bcrypt.compare(String(req.body.password || ''), user.password_hash))) {
    return res.status(401).json({ error: 'Password confirmation required' });
  }
  const secret = encodeBase32(crypto.randomBytes(20));
  db.prepare(`UPDATE users SET mfa_pending_secret_encrypted=?,updated_at=CURRENT_TIMESTAMP WHERE id=?`)
    .run(encryptMfaSecret(secret), req.authUser.id);
  const label = encodeURIComponent(`Phuket Kids Model:${req.authUser.email}`);
  const issuer = encodeURIComponent('Phuket Kids Model');
  audit(req, 'auth.mfa.setup_started', 'user', req.authUser.id);
  res.json({
    secret,
    otpauthUri: `otpauth://totp/${label}?secret=${secret}&issuer=${issuer}&algorithm=SHA1&digits=6&period=30`
  });
});

app.post('/api/auth/mfa/confirm-setup', requireAuth, (req, res) => {
  if (!staffRoles.has(req.authUser.access_role) || req.authUser.mfa_enabled === 1) {
    return res.status(403).json({ error: 'MFA setup is not available' });
  }
  const row = db.prepare(`SELECT mfa_pending_secret_encrypted FROM users WHERE id=?`).get(req.authUser.id);
  if (!row?.mfa_pending_secret_encrypted) return res.status(409).json({ error: 'Start MFA setup first' });
  let secret;
  try { secret = decryptMfaSecret(row.mfa_pending_secret_encrypted); }
  catch { return res.status(500).json({ error: 'Unable to read stored MFA setup' }); }
  if (!verifyTotp(secret, req.body.code)) return mfaFailure(req, res);
  db.prepare(`
    UPDATE users SET mfa_secret_encrypted=?,mfa_pending_secret_encrypted=NULL,mfa_enabled=1,updated_at=CURRENT_TIMESTAMP
    WHERE id=?
  `).run(row.mfa_pending_secret_encrypted, req.authUser.id);
  const user = db.prepare(`SELECT * FROM users WHERE id=?`).get(req.authUser.id);
  audit(req, 'auth.mfa.enabled', 'user', req.authUser.id);
  regenerateSession(req, user, true, error => {
    if (error) return res.status(500).json({ error: 'Session error' });
    res.json({ enabled: true, user: cleanUser(user) });
  });
});

app.post('/api/auth/mfa/verify', requireAuth, (req, res) => {
  if (!staffRoles.has(req.authUser.access_role) || req.authUser.mfa_enabled !== 1) {
    return res.status(403).json({ error: 'MFA verification is not available' });
  }
  const row = db.prepare(`SELECT mfa_secret_encrypted FROM users WHERE id=? AND active=1 AND mfa_enabled=1`)
    .get(req.authUser.id);
  let secret;
  try { secret = decryptMfaSecret(row?.mfa_secret_encrypted); }
  catch { return res.status(500).json({ error: 'Unable to read stored MFA secret' }); }
  if (!verifyTotp(secret, req.body.code)) return mfaFailure(req, res);
  const user = db.prepare(`SELECT * FROM users WHERE id=?`).get(req.authUser.id);
  regenerateSession(req, user, true, error => {
    if (error) return res.status(500).json({ error: 'Session error' });
    audit(req, 'auth.mfa.verified', 'user', user.id);
    res.json({ verified: true, user: cleanUser(user) });
  });
});

app.get('/api/profile', requireAuth, requireRole('member'), (req, res) => {
  const profile = db.prepare(`
    SELECT p.*, u.display_name,u.email
    FROM member_profiles p JOIN users u ON u.id=p.user_id
    WHERE p.user_id=?
  `).get(req.session.user.id);
  res.json({
    profile,
    talentCardPrototype: talentCardPrototype && /^PKM-MOCK-[A-Z0-9-]+$/.test(req.authUser.member_uuid || '')
  });
});

app.get('/api/profile/hierarchy', requireAuth, requireRole('member'), (req, res) => {
  const profile = db.prepare(`SELECT id FROM member_profiles WHERE user_id=?`).get(req.session.user.id);
  if (!profile) return res.status(404).json({ error: 'Profile not found' });

  const guardians = db.prepare(`
    SELECT gr.id,gr.relationship_type,gr.status,gr.verified_at,u.id AS guardian_user_id,u.display_name
    FROM guardian_relationships gr JOIN users u ON u.id=gr.guardian_user_id
    WHERE gr.member_user_id=? ORDER BY gr.created_at DESC
  `).all(req.session.user.id);
  const talents = db.prepare(`SELECT * FROM member_talents WHERE member_profile_id=? ORDER BY id`).all(profile.id);
  const consents = db.prepare(`SELECT * FROM consent_records WHERE member_user_id=? ORDER BY recorded_at DESC`).all(req.session.user.id);
  const memberships = db.prepare(`SELECT * FROM memberships WHERE user_id=? ORDER BY created_at DESC`).all(req.session.user.id);
  const membershipIds = memberships.map(row => row.id);
  const payments = membershipIds.length
    ? db.prepare(`SELECT * FROM payments WHERE membership_id IN (${membershipIds.map(() => '?').join(',')}) ORDER BY created_at DESC`).all(...membershipIds)
    : [];
  const versions = db.prepare(`SELECT * FROM portfolio_versions WHERE member_profile_id=? ORDER BY year ASC`).all(profile.id);
  const versionIds = versions.map(row => row.id);
  const inClause = versionIds.length ? `IN (${versionIds.map(() => '?').join(',')})` : null;
  const photos = inClause ? db.prepare(`SELECT * FROM photos WHERE portfolio_version_id ${inClause} ORDER BY position,id`).all(...versionIds) : [];
  const videos = inClause ? db.prepare(`SELECT * FROM videos WHERE portfolio_version_id ${inClause} ORDER BY position,id`).all(...versionIds) : [];
  const audio = inClause ? db.prepare(`SELECT * FROM audio WHERE portfolio_version_id ${inClause} ORDER BY position,id`).all(...versionIds) : [];
  const achievements = db.prepare(`SELECT * FROM achievements WHERE member_profile_id=? ORDER BY achieved_at DESC,id DESC`).all(profile.id);
  const training = db.prepare(`SELECT * FROM training_records WHERE member_profile_id=? ORDER BY completed_at DESC,id DESC`).all(profile.id);

  res.json({
    guardians,
    talents,
    consents,
    memberships,
    payments,
    portfolioVersions: versions,
    photos,
    videos,
    audio,
    achievements,
    training
  });
});

app.get('/api/guardian/members', requireAuth, requireRole('guardian'), (req, res) => {
  const rows = db.prepare(`
    SELECT u.id AS member_id,u.display_name,p.primary_talent
    FROM guardian_profiles gp
    JOIN guardian_relationships gr ON gr.guardian_user_id=gp.user_id
    JOIN users u ON u.id=gr.member_user_id AND u.active=1 AND u.access_role='member'
    JOIN member_profiles p ON p.user_id=u.id
    WHERE gp.user_id=? AND gp.verification_status='verified'
      AND gr.status='verified' AND gr.verified_at IS NOT NULL
    ORDER BY u.display_name LIMIT 100
  `).all(req.authUser.id);
  res.json({ members: rows });
});

app.get('/api/guardian/members/:memberId/portfolios', requireAuth, requireRole('guardian'), (req, res) => {
  const memberId = Number(req.params.memberId);
  if (!Number.isInteger(memberId) || !validGuardianRelationship(req.authUser.id, memberId)) {
    return res.status(404).json({ error: 'Verified member relationship not found' });
  }
  const rows = db.prepare(`
    SELECT v.id,v.year,v.version_label,v.status,v.guardian_approved_at,v.published_at,v.created_at
    FROM portfolio_versions v
    JOIN member_profiles p ON p.id=v.member_profile_id
    WHERE p.user_id=? ORDER BY v.year DESC LIMIT 50
  `).all(memberId);
  res.json({ portfolios: rows });
});

app.post('/api/guardian/members/:memberId/portfolios/:versionId/decision', requireAuth, requireRole('guardian'), (req, res) => {
  const memberId = Number(req.params.memberId);
  const versionId = Number(req.params.versionId);
  const decision = String(req.body.decision || '');
  if (!Number.isInteger(memberId) || !Number.isInteger(versionId) ||
      !validGuardianRelationship(req.authUser.id, memberId)) {
    return res.status(404).json({ error: 'Verified member relationship not found' });
  }
  if (!['approved', 'changes_requested'].includes(decision)) {
    return res.status(400).json({ error: 'A valid portfolio decision is required' });
  }
  const version = db.prepare(`
    SELECT v.id FROM portfolio_versions v JOIN member_profiles p ON p.id=v.member_profile_id
    WHERE v.id=? AND p.user_id=? AND v.status='pending_guardian_review'
  `).get(versionId, memberId);
  if (!version) return res.status(404).json({ error: 'Portfolio awaiting guardian review not found' });
  const nextStatus = decision === 'approved' ? 'guardian_approved' : 'draft';
  db.prepare(`
    UPDATE portfolio_versions SET status=?,guardian_approved_at=?,published_at=NULL
    WHERE id=?
  `).run(nextStatus, decision === 'approved' ? new Date().toISOString() : null, versionId);
  audit(req, `portfolio.guardian_${decision}`, 'portfolio_version', versionId);
  res.json({ saved: true, status: nextStatus });
});

app.post('/api/profile/portfolio-versions/:id/submit', requireAuth, requireRole('member'), (req, res) => {
  const versionId = Number(req.params.id);
  const version = db.prepare(`
    SELECT v.id FROM portfolio_versions v JOIN member_profiles p ON p.id=v.member_profile_id
    WHERE v.id=? AND p.user_id=? AND v.status='draft'
  `).get(versionId, req.authUser.id);
  if (!version) return res.status(404).json({ error: 'Draft portfolio version not found' });
  db.prepare(`UPDATE portfolio_versions SET status='pending_guardian_review' WHERE id=?`).run(versionId);
  audit(req, 'portfolio.submit_for_guardian_review', 'portfolio_version', versionId);
  res.json({ submitted: true });
});

app.get('/api/consents', requireAuth, (req, res) => {
  let rows;
  if (req.authUser.access_role === 'member') {
    rows = db.prepare(`
      SELECT id,consent_type,project_request_id,granted,expires_at,recorded_at,withdrawn_at
      FROM consent_records WHERE member_user_id=? ORDER BY recorded_at DESC LIMIT 100
    `).all(req.authUser.id);
  } else if (req.authUser.access_role === 'guardian') {
    rows = db.prepare(`
      SELECT c.id,c.member_user_id,c.consent_type,c.project_request_id,c.granted,c.expires_at,c.recorded_at,c.withdrawn_at
      FROM consent_records c
      JOIN guardian_relationships gr ON gr.member_user_id=c.member_user_id
        AND gr.guardian_user_id=? AND gr.status='verified' AND gr.verified_at IS NOT NULL
      JOIN guardian_profiles gp ON gp.user_id=gr.guardian_user_id AND gp.verification_status='verified'
      ORDER BY c.recorded_at DESC LIMIT 100
    `).all(req.authUser.id);
  } else {
    return res.status(403).json({ error: 'Insufficient permissions' });
  }
  res.json({ consents: rows });
});

app.post('/api/profile/consents', requireAuth, requireRole('member'), (req, res) => {
  const consent = parseConsentRequest(req.body);
  if (consent.error) return res.status(400).json({ error: consent.error });
  const relationship = db.prepare(`
    SELECT gr.guardian_user_id
    FROM guardian_relationships gr JOIN guardian_profiles gp ON gp.user_id=gr.guardian_user_id
    WHERE gr.member_user_id=? AND gr.status='verified' AND gr.verified_at IS NOT NULL
      AND gp.verification_status='verified'
    ORDER BY gr.verified_at DESC LIMIT 1
  `).get(req.authUser.id);
  if (!relationship) return res.status(403).json({ error: 'A verified guardian relationship is required' });
  if (consent.projectRequestId) {
    const assigned = db.prepare(`
      SELECT 1 FROM project_requests pr
      JOIN talent_shortlists s ON s.project_request_id=pr.id
      JOIN shortlist_members sm ON sm.shortlist_id=s.id AND sm.status='active'
      JOIN member_profiles p ON p.id=sm.member_profile_id AND p.user_id=?
      WHERE pr.id=? AND pr.status IN ('pending','approved')
    `).get(req.authUser.id, consent.projectRequestId);
    if (!assigned) return res.status(404).json({ error: 'Project nomination not found' });
  }
  const id = addConsentDecision(req, req.authUser.id, relationship.guardian_user_id,
    consent.consentType, consent.projectRequestId, consent.granted, consent.expiresAt);
  res.status(201).json({ id, recorded: true });
});

app.post('/api/guardian/members/:memberId/consents', requireAuth, requireRole('guardian'), (req, res) => {
  const memberId = Number(req.params.memberId);
  if (!Number.isInteger(memberId) || !validGuardianRelationship(req.authUser.id, memberId)) {
    return res.status(404).json({ error: 'Verified member relationship not found' });
  }
  const consent = parseConsentRequest(req.body);
  if (consent.error) return res.status(400).json({ error: consent.error });
  if (consent.projectRequestId) {
    const assigned = db.prepare(`
      SELECT 1 FROM project_requests pr
      JOIN talent_shortlists s ON s.project_request_id=pr.id
      JOIN shortlist_members sm ON sm.shortlist_id=s.id AND sm.status='active'
      JOIN member_profiles p ON p.id=sm.member_profile_id AND p.user_id=?
      WHERE pr.id=? AND pr.status IN ('pending','approved')
    `).get(memberId, consent.projectRequestId);
    if (!assigned) return res.status(404).json({ error: 'Project nomination not found' });
  }
  const id = addConsentDecision(req, memberId, req.authUser.id,
    consent.consentType, consent.projectRequestId, consent.granted, consent.expiresAt);
  res.status(201).json({ id, recorded: true });
});

app.post('/api/consents/:id/withdraw', requireAuth, (req, res) => {
  if (!['member', 'guardian'].includes(req.authUser.access_role)) {
    return res.status(403).json({ error: 'Insufficient permissions' });
  }
  const consentId = Number(req.params.id);
  const record = db.prepare(`SELECT * FROM consent_records WHERE id=?`).get(consentId);
  if (!record) return res.status(404).json({ error: 'Consent record not found' });
  const memberOwner = req.authUser.access_role === 'member' && record.member_user_id === req.authUser.id;
  const guardianOwner = req.authUser.access_role === 'guardian' &&
    record.guardian_user_id === req.authUser.id &&
    validGuardianRelationship(req.authUser.id, record.member_user_id);
  if (!memberOwner && !guardianOwner) return res.status(404).json({ error: 'Consent record not found' });
  db.transaction(() => {
    db.prepare(`UPDATE consent_records SET granted=0,withdrawn_at=CURRENT_TIMESTAMP WHERE id=?`).run(consentId);
    if (record.project_request_id) {
      db.prepare(`
        UPDATE access_grants SET revoked_at=COALESCE(revoked_at,CURRENT_TIMESTAMP)
        WHERE project_request_id=? AND portfolio_version_id IN (
          SELECT v.id FROM portfolio_versions v JOIN member_profiles p ON p.id=v.member_profile_id
          WHERE p.user_id=?
        )
      `).run(record.project_request_id, record.member_user_id);
    } else if (record.consent_type === 'public_profile') {
      db.prepare(`
        UPDATE member_profiles SET profile_visible=0,portfolio_visible=0,employer_requests_visible=0,
          consent_status='withdrawn',consent_updated_at=CURRENT_TIMESTAMP,updated_at=CURRENT_TIMESTAMP
        WHERE user_id=?
      `).run(record.member_user_id);
    }
    audit(req, 'consent.withdraw', 'consent_record', consentId);
  })();
  res.json({ withdrawn: true });
});

app.put('/api/profile', requireAuth, requireRole('member'), (req, res) => {
  const allowed = ['primary_talent', 'summary', 'date_of_birth'];
  const profile = db.prepare(`SELECT id FROM member_profiles WHERE user_id=?`).get(req.session.user.id);
  if (!profile) return res.status(404).json({ error: 'Profile not found' });
  const updates = {};
  for (const key of allowed) {
    if (Object.prototype.hasOwnProperty.call(req.body, key)) updates[key] = req.body[key];
  }
  if (Object.keys(updates).length === 0) return res.status(400).json({ error: 'No supported fields supplied' });
  if (typeof updates.primary_talent === 'string') updates.primary_talent = updates.primary_talent.slice(0, 100);
  if (typeof updates.summary === 'string') updates.summary = updates.summary.slice(0, 5000);
  const assignments = Object.keys(updates).map(key => `${key}=?`).join(',');
  db.prepare(`UPDATE member_profiles SET ${assignments},updated_at=CURRENT_TIMESTAMP WHERE user_id=?`)
    .run(...Object.values(updates), req.session.user.id);
  audit(req, 'profile.update', 'member_profile', profile.id);
  res.json({ saved: true });
});

app.post('/api/profile/talents', requireAuth, requireRole('member'), (req, res) => {
  const profile = db.prepare(`SELECT id FROM member_profiles WHERE user_id=?`).get(req.session.user.id);
  if (!profile) return res.status(404).json({ error: 'Profile not found' });
  const talentName = String(req.body.talentName || '').trim();
  if (!talentName) return res.status(400).json({ error: 'Talent name required' });
  const category = String(req.body.category || '').trim().slice(0, 100);
  const categoryRow = db.prepare(`SELECT id FROM talent_categories WHERE name=? COLLATE NOCASE OR slug=? COLLATE NOCASE`).get(category, category);
  const result = db.prepare(`
    INSERT INTO member_talents (member_profile_id,talent_name,category,level,verified,category_id)
    VALUES (?,?,?,?,0,?)
  `).run(profile.id, talentName.slice(0, 100), category, String(req.body.level || '').slice(0, 50), categoryRow?.id || null);
  audit(req, 'talent.create', 'member_talent', result.lastInsertRowid);
  res.status(201).json({ id: result.lastInsertRowid, status: 'pending_verification' });
});

app.post('/api/profile/portfolio-versions', requireAuth, requireRole('member'), (req, res) => {
  const profile = db.prepare(`SELECT id FROM member_profiles WHERE user_id=?`).get(req.session.user.id);
  if (!profile) return res.status(404).json({ error: 'Profile not found' });
  const year = Number(req.body.year);
  if (!Number.isInteger(year) || year < 2027 || year > 2031) {
    return res.status(400).json({ error: 'Portfolio year must be between 2027 and 2031' });
  }
  const label = String(req.body.versionLabel || `Portfolio V${String(year - 2026).padStart(2, '0')}`).slice(0, 50);
  try {
    const result = db.prepare(`
      INSERT INTO portfolio_versions (member_profile_id,year,version_label,status)
      VALUES (?,?,?,'draft')
    `).run(profile.id, year, label);
    audit(req, 'portfolio_version.create', 'portfolio_version', result.lastInsertRowid);
    res.status(201).json({ id: result.lastInsertRowid, year, versionLabel: label, status: 'draft' });
  } catch (error) {
    if (String(error.message).includes('UNIQUE')) return res.status(409).json({ error: 'Portfolio version already exists for this year' });
    throw error;
  }
});

app.post('/api/profile/achievements', requireAuth, requireRole('member'), (req, res) => {
  const profile = db.prepare(`SELECT id FROM member_profiles WHERE user_id=?`).get(req.session.user.id);
  if (!profile) return res.status(404).json({ error: 'Profile not found' });
  const title = String(req.body.title || '').trim();
  if (!title) return res.status(400).json({ error: 'Achievement title required' });
  const portfolioVersionId = req.body.portfolioVersionId ? Number(req.body.portfolioVersionId) : null;
  if (portfolioVersionId && !db.prepare(`SELECT 1 FROM portfolio_versions WHERE id=? AND member_profile_id=? AND status='draft'`).get(portfolioVersionId, profile.id)) {
    return res.status(404).json({ error: 'Draft portfolio version not found' });
  }
  const result = db.prepare(`
    INSERT INTO achievements (portfolio_version_id,member_profile_id,title,description,achieved_at,status)
    VALUES (?,?,?,?,?, 'pending')
  `).run(portfolioVersionId, profile.id, title.slice(0, 200), String(req.body.description || '').slice(0, 5000), String(req.body.achievedAt || '').slice(0, 20));
  audit(req, 'achievement.create', 'achievement', result.lastInsertRowid);
  res.status(201).json({ id: result.lastInsertRowid, status: 'pending' });
});

app.post('/api/profile/training', requireAuth, requireRole('member'), (req, res) => {
  const profile = db.prepare(`SELECT id FROM member_profiles WHERE user_id=?`).get(req.session.user.id);
  if (!profile) return res.status(404).json({ error: 'Profile not found' });
  const title = String(req.body.title || '').trim();
  if (!title) return res.status(400).json({ error: 'Training title required' });
  const portfolioVersionId = req.body.portfolioVersionId ? Number(req.body.portfolioVersionId) : null;
  if (portfolioVersionId && !db.prepare(`SELECT 1 FROM portfolio_versions WHERE id=? AND member_profile_id=? AND status='draft'`).get(portfolioVersionId, profile.id)) {
    return res.status(404).json({ error: 'Draft portfolio version not found' });
  }
  const result = db.prepare(`
    INSERT INTO training_records (portfolio_version_id,member_profile_id,title,provider,started_at,completed_at,status)
    VALUES (?,?,?,?,?,?,'pending')
  `).run(portfolioVersionId, profile.id, title.slice(0, 200), String(req.body.provider || '').slice(0, 200), String(req.body.startedAt || '').slice(0, 20), String(req.body.completedAt || '').slice(0, 20));
  audit(req, 'training.create', 'training_record', result.lastInsertRowid);
  res.status(201).json({ id: result.lastInsertRowid, status: 'pending' });
});

// Learning record pilot: the existing isolated mock database gate also applies here.
const learningStages = new Set(['DISCOVER', 'CREATE', 'SHOWCASE']);
const learningProvider = 'PKM learning pilot';
function requireLearningPilot(req, res, next) {
  if (!talentCardPrototype || process.env.NODE_ENV !== 'test' ||
      !/^PKM-MOCK-(MUSIC|PERFORMANCE|DANCE)$/.test(req.authUser.member_uuid) ||
      !/^(music|performance|dance)@example\.invalid$/.test(req.authUser.email)) {
    return res.status(403).json({ error: 'Learning pilot is restricted to isolated mock accounts' });
  }
  res.set('Cache-Control', 'no-store');
  next();
}
app.get('/api/profile/learning-pilot', requireAuth, requireRole('member'), requireLearningPilot, (req, res) => {
  const profile = db.prepare('SELECT id FROM member_profiles WHERE user_id=?').get(req.authUser.id);
  if (!profile) return res.status(404).json({ error: 'Profile not found' });
  const versions = db.prepare("SELECT id,year FROM portfolio_versions WHERE member_profile_id=? AND status='draft' ORDER BY year").all(profile.id);
  const records = db.prepare(`
    SELECT t.id,t.title AS stage,v.year,t.status
    FROM training_records t JOIN portfolio_versions v ON v.id=t.portfolio_version_id
    WHERE t.member_profile_id=? AND v.member_profile_id=? AND t.provider=?
    ORDER BY v.year,t.id
  `).all(profile.id, profile.id, learningProvider);
  res.json({ versions, records: records.filter(record => learningStages.has(record.stage)) });
});
app.post('/api/profile/learning-pilot', requireAuth, requireRole('member'), requireLearningPilot, (req, res) => {
  const body = req.body;
  if (!body || Object.keys(body).length !== 2 || !learningStages.has(body.stage) ||
      !Number.isInteger(body.year) || body.year < 2027 || body.year > 2031) {
    return res.status(400).json({ error: 'Select a valid stage and portfolio year only' });
  }
  const profile = db.prepare('SELECT id FROM member_profiles WHERE user_id=?').get(req.authUser.id);
  if (!profile) return res.status(404).json({ error: 'Profile not found' });
  const saved = db.transaction(() => {
    db.prepare("INSERT OR IGNORE INTO portfolio_versions (member_profile_id,year,version_label,status) VALUES (?,?,?,'draft')")
      .run(profile.id, body.year, 'Portfolio ' + body.year);
    const version = db.prepare("SELECT id FROM portfolio_versions WHERE member_profile_id=? AND year=? AND status='draft'").get(profile.id, body.year);
    if (!version) return null;
    const existing = db.prepare('SELECT id FROM training_records WHERE member_profile_id=? AND portfolio_version_id=? AND provider=? AND title=?')
      .get(profile.id, version.id, learningProvider, body.stage);
    if (existing) return {id:existing.id, created:false};
    const result = db.prepare("INSERT INTO training_records (portfolio_version_id,member_profile_id,title,provider,status) VALUES (?,?,?,?,'pending')")
      .run(version.id, profile.id, body.stage, learningProvider);
    audit(req, 'training.pilot.create', 'training_record', result.lastInsertRowid);
    return {id:Number(result.lastInsertRowid), created:true};
  })();
  if (!saved) return res.status(409).json({ error: 'Only draft portfolios can be changed' });
  res.status(saved.created?201:200).json({id:saved.id,status:'pending',created:saved.created});
});

const storage = {
  _handleFile(req, file, callback) {
    const memberUuid = req.session.user?.memberUuid;
    const year = String(req.body.year || '').match(/^20(27|28|29|30|31)$/)?.[0];
    const folder = String(req.body.folder || '');
    const policy = mediaLimits[folder];
    if (
      !memberUuid ||
      !year ||
      !policy ||
      req.pkmMediaUpload?.year !== Number(year) ||
      req.pkmMediaUpload?.folder !== folder
    ) {
      return callback(new multer.MulterError('LIMIT_UNEXPECTED_FILE', file.fieldname));
    }

    const destination = path.join(uploadDir, memberUuid, `portfolio_${year}`, folder);
    try {
      fs.mkdirSync(destination, { recursive: true });
    } catch (error) {
      return callback(error);
    }
    const ext = path.extname(file.originalname).toLowerCase().replace(/[^a-z0-9.]/g, '');
    const filename = `${require('node:crypto').randomUUID()}${ext}`;
    const filepath = path.join(destination, filename);
    const output = fs.createWriteStream(filepath, { flags: 'wx' });
    let size = 0;
    let failed = false;

    const fail = error => {
      if (failed) return;
      failed = true;
      file.stream.unpipe(output);
      file.stream.resume();
      output.destroy();
      output.once('close', () => {
        fs.rm(filepath, { force: true }, removeError => callback(removeError || error));
      });
    };

    file.stream.on('data', chunk => {
      if(failed)return;
      size += chunk.length;
      if(intakeEnabled){req.pkmMediaUpload.bytes=(req.pkmMediaUpload.bytes||0)+chunk.length;if(req.pkmMediaUpload.bytes>128*1024*1024){fail(new multer.MulterError('LIMIT_FILE_SIZE',file.fieldname));return;}}
      if (size > policy.maxFileBytes) {
        fail(new multer.MulterError('LIMIT_FILE_SIZE', file.fieldname));
      }
    });
    output.once('error', fail);
    output.once('finish', () => {
      if (failed) return;
      failed = true;
      callback(null, { destination, filename, path: filepath, size });
    });
    file.stream.pipe(output);
  },
  _removeFile(req, file, callback) {
    fs.rm(file.path, { force: true }, callback);
  }
};
const upload = multer({
  storage,
  limits: { fileSize: mediaLimits.videos.maxFileBytes, files: 20 },
  fileFilter: (req, file, cb) => {
    const year = Number(req.body.year);
    const folder = String(req.body.folder || '');
    const policy = mediaLimits[folder];
    if (!Number.isInteger(year) || year < 2027 || year > 2031 || !policy) {
      return cb(new multer.MulterError('LIMIT_UNEXPECTED_FILE', file.fieldname));
    }
    const matchesFolder = folder === 'profile' || folder === 'photos'
      ? file.mimetype.startsWith('image/')
      : folder === 'videos'
        ? file.mimetype.startsWith('video/')
        : folder === 'audio'
          ? file.mimetype.startsWith('audio/')
          : file.mimetype === 'application/pdf';
    if (!matchesFolder || (intakeEnabled&&!mediaAccept(folder,file.originalname,file.mimetype))) return cb(new multer.MulterError('LIMIT_UNEXPECTED_FILE', file.fieldname));

    if (!req.pkmMediaUpload) {
      const existingCount = db.prepare(`
        SELECT COUNT(*) AS count FROM media
        WHERE user_id=? AND portfolio_year=? AND folder=?
      `).get(req.session.user.id, year, folder).count;
      const reservationKey = `${req.session.user.id}:${year}:${folder}`;
      const reservedCount = mediaUploadReservations.get(reservationKey) || 0;
      req.pkmMediaUpload = {
        year,
        folder,
        reservationKey,
        count: 0,
        remaining: Math.max(0, policy.maxFiles - existingCount - reservedCount),
        released: false
      };
    }

    const state = req.pkmMediaUpload;
    if (state.year !== year || state.folder !== folder) {
      return cb(new multer.MulterError('LIMIT_UNEXPECTED_FILE', file.fieldname));
    }
    if (state.count >= state.remaining) {
      return cb(new multer.MulterError('LIMIT_FILE_COUNT', file.fieldname));
    }
    state.count += 1;
    mediaUploadReservations.set(state.reservationKey, (mediaUploadReservations.get(state.reservationKey) || 0) + 1);
    cb(null, true);
  }
});

function releaseMediaUploadReservation(req) {
  const state = req.pkmMediaUpload;
  if (!state || state.released) return;
  state.released = true;
  const remaining = Math.max(0, (mediaUploadReservations.get(state.reservationKey) || 0) - state.count);
  if (remaining) mediaUploadReservations.set(state.reservationKey, remaining);
  else mediaUploadReservations.delete(state.reservationKey);
}

app.post('/api/media', requireAuth, requireRole('member'), (req,res,next)=>{
  if(intakeEnabled&&!db.prepare("SELECT 1 FROM users WHERE id=? AND active=1 AND approval_status='approved' AND email LIKE '%@example.invalid' AND member_uuid LIKE 'PKM-MOCK-%'").get(req.authUser.id))return res.status(403).json({error:'Synthetic intake only'});
  if(intakeEnabled&&!/^PKM-MOCK-[A-Z0-9-]+$/.test(req.session.user.memberUuid||''))return res.status(403).json({error:'Invalid test account'});
  upload.array('files',20)(req,res,error=>{
    if(error){releaseMediaUploadReservation(req);return next(error);}next();
  });
}, async (req,res,next)=>{
  const files=req.files||[];
  const cleanup=()=>Promise.all(files.map(f=>fs.promises.rm(f.path,{force:true})));
  try {
  const year = Number(req.body.year);
  const folder = String(req.body.folder || '');
  if (!Number.isInteger(year) || year < 2027 || year > 2031 || !mediaLimits[folder]) {
    await cleanup();return res.status(400).json({ error: 'Valid portfolio year and media folder required' });
  }
  if(intakeEnabled&&(!files.length||req.pkmMediaUpload?.year!==year||req.pkmMediaUpload?.folder!==folder||files.reduce((n,f)=>n+f.size,0)>128*1024*1024)){await cleanup();return res.status(400).json({error:'Invalid or empty upload batch, or batch exceeds 128 MiB'});}
  const checks=[];
  if(intakeEnabled){
    try{for(const file of files)checks.push(await inspectMedia(file,folder));}
    catch(error){await cleanup();return res.status(400).json({error:'File content does not match the supported media format',code:'MEDIA_FORMAT_REJECTED'});}
    if(!db.prepare("SELECT 1 FROM users WHERE id=? AND active=1 AND approval_status='approved' AND access_role='member'").get(req.authUser.id)){await cleanup();return res.status(403).json({error:'Account no longer eligible'});}
  }
  const memberUuid = req.session.user.memberUuid;
  const insert = db.prepare(`INSERT INTO media (user_id,kind,original_name,stored_name,mime_type,size_bytes,portfolio_year,folder,stored_relative_path,status) VALUES (?,?,?,?,?,?,?,?,?, 'pending')`);
  const profile = db.prepare(`SELECT id FROM member_profiles WHERE user_id=?`).get(req.session.user.id);
  const getPortfolioVersion = db.prepare(`
    INSERT INTO portfolio_versions (member_profile_id,year,version_label,status)
    VALUES (?,?,?,'draft')
    ON CONFLICT(member_profile_id,year) DO NOTHING
  `);
  const selectPortfolioVersion = db.prepare(`SELECT id FROM portfolio_versions WHERE member_profile_id=? AND year=?`);
  const insertPortfolioMedia = db.prepare(`
    INSERT INTO portfolio_media (portfolio_version_id,media_id,media_type,title,status)
    VALUES (?,?,?,?, 'pending')
  `);
  const legacyMediaInsert = {
    photo: db.prepare(`INSERT INTO photos (portfolio_version_id,media_id,title,status) VALUES (?,?,?,'pending')`),
    video: db.prepare(`INSERT INTO videos (portfolio_version_id,media_id,title,status) VALUES (?,?,?,'pending')`),
    audio: db.prepare(`INSERT INTO audio (portfolio_version_id,media_id,title,status) VALUES (?,?,?,'pending')`)
  };
  const ids = [];
  db.transaction(()=>{
  for (const [index,file] of files.entries()) {
    const kind = file.mimetype.startsWith('image/') ? 'photo' : file.mimetype.startsWith('video/') ? 'video' : file.mimetype.startsWith('audio/') ? 'audio' : 'document';
    const relativePath = path.posix.join(memberUuid, `portfolio_${year}`, folder, file.filename);
    const result = insert.run(req.session.user.id, kind, file.originalname.slice(0, 255), file.filename, file.mimetype, file.size, year, folder, relativePath);
    ids.push(result.lastInsertRowid);
    if(intakeEnabled)db.prepare('INSERT INTO operations_media_intake(media_id,sha256,check_version,detected_mime) VALUES (?,?,?,?)').run(result.lastInsertRowid,checks[index].sha256,'signature-v1',checks[index].mime);
    if (profile && ['photo', 'video', 'audio'].includes(kind) && folder !== 'profile') {
      getPortfolioVersion.run(profile.id, year, `Portfolio V${String(year - 2026).padStart(2, '0')}`);
      const version = selectPortfolioVersion.get(profile.id, year);
      const title = file.originalname.slice(0, 255);
      insertPortfolioMedia.run(version.id, result.lastInsertRowid, kind, title);
      legacyMediaInsert[kind].run(version.id, result.lastInsertRowid, title);
    }
  }
  audit(req, 'media.upload', 'media', null, { ids });
  })();
  res.status(201).json({ uploaded: ids.length, ids, ...(intakeEnabled?{intake:'signature-checked',review:'pending',malwareScan:'not-performed'}:{}) });
  }catch(error){try{await cleanup();}catch(cleanupError){return next(cleanupError);}return next(error);}
  finally{releaseMediaUploadReservation(req);}
});

app.get('/api/talent-profiles', (req, res) => {
  const query = String(req.query.q || '').slice(0, 100).toLowerCase();
  const limit = Math.min(30, Math.max(1, Number(req.query.limit) || 20));
  const rows = db.prepare(`
    SELECT 'PKM Talent' AS display_name,p.primary_talent,p.summary
    FROM member_profiles p JOIN users u ON u.id=p.user_id
    WHERE u.active=1 AND u.access_role='member' AND u.approval_status='approved'
      AND p.profile_visible=1 AND p.consent_status='approved'
      AND EXISTS (
        SELECT 1 FROM consent_records c
        WHERE c.member_user_id=u.id AND c.consent_by_user_id=u.id AND c.project_request_id IS NULL
          AND c.consent_type='public_profile' AND c.granted=1 AND c.withdrawn_at IS NULL
          AND (c.expires_at IS NULL OR julianday(c.expires_at)>julianday('now'))
      )
      AND EXISTS (
        SELECT 1 FROM consent_records c
        JOIN guardian_relationships gr ON gr.member_user_id=c.member_user_id
          AND gr.guardian_user_id=c.consent_by_user_id AND gr.status='verified'
        JOIN guardian_profiles gp ON gp.user_id=gr.guardian_user_id
          AND gp.verification_status='verified'
        WHERE c.member_user_id=u.id AND c.project_request_id IS NULL
          AND c.consent_type='public_profile' AND c.granted=1 AND c.withdrawn_at IS NULL
          AND (c.expires_at IS NULL OR julianday(c.expires_at)>julianday('now'))
      )
      AND (?='' OR lower(COALESCE(p.primary_talent,'')) LIKE '%'||?||'%')
    ORDER BY p.id LIMIT ?
  `).all(query, query, limit);
  res.json({ profiles: rows });
});

app.post('/api/employer-requests', optionalAuth, (req, res) => {
  const organization = String(req.body.organization || '').trim();
  const contactEmail = String(req.body.contactEmail || '').trim();
  const details = String(req.body.details || '').trim();
  if (!organization || !contactEmail || !details) return res.status(400).json({ error: 'Organization, email and details are required' });
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(contactEmail)) return res.status(400).json({ error: 'Valid contact email required' });
  const talentType = String(req.body.talentType || '').slice(0, 100);
  const preferredDate = String(req.body.preferredDate || '').slice(0, 20);
  const projectName = String(req.body.projectName || '').trim().slice(0, 200);
  const projectType = String(req.body.projectType || '').trim().slice(0, 100);
  const experience = String(req.body.experience || '').trim().slice(0, 2000);
  const location = String(req.body.location || '').trim().slice(0, 300);
  const compensation = String(req.body.compensation || '').trim().slice(0, 300);
  const mediaUsage = String(req.body.mediaUsage || '').trim().slice(0, 2000);
  const usageDuration = String(req.body.usageDuration || '').trim().slice(0, 300);
  const safetyRequirements = String(req.body.safetyRequirements || '').trim().slice(0, 2000);
  const normalizedOrganization = organization.slice(0, 200);
  const normalizedEmail = contactEmail.slice(0, 200);
  const normalizedDetails = details.slice(0, 5000);
  let employerAccountId = null;
  if (req.authUser?.access_role === 'verified_employer') {
    const account = db.prepare(`SELECT id FROM employer_accounts WHERE user_id=? AND status='verified'`).get(req.authUser.id);
    if (!account) return res.status(403).json({ error: 'Verified employer account required' });
    employerAccountId = account.id;
  }
  const result = db.transaction(() => {
    db.prepare(`INSERT INTO employer_requests (organization,contact_email,talent_type,preferred_date,details) VALUES (?,?,?,?,?)`)
      .run(normalizedOrganization, normalizedEmail, talentType, preferredDate, normalizedDetails);
    return db.prepare(`
      INSERT INTO project_requests (
        employer_account_id,organization,contact_email,talent_type,talent_category_id,preferred_date,details,
        project_name,project_type,experience,location,compensation,media_usage,usage_duration,safety_requirements
      ) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)
    `).run(
      employerAccountId,
      normalizedOrganization,
      normalizedEmail,
      talentType,
      db.prepare(`SELECT id FROM talent_categories WHERE name=? COLLATE NOCASE OR slug=? COLLATE NOCASE`).get(talentType, talentType)?.id || null,
      preferredDate,
      normalizedDetails,
      projectName,
      projectType,
      experience,
      location,
      compensation,
      mediaUsage,
      usageDuration,
      safetyRequirements
    );
  })();
  audit(req, 'employer_request.create', 'project_request', result.lastInsertRowid);
  res.status(201).json({ id: result.lastInsertRowid, status: 'pending' });
});

app.post('/api/payments/checkout', requireAuth, requireRole('member'), async (req, res, next) => {
  if (talentCardPrototype) return res.status(503).json({ error: 'Payments are unavailable in prototype mode' });
  const secret = process.env.STRIPE_SECRET_KEY;
  if (!secret) return res.status(503).json({ error: 'Payment provider is not configured' });
  const plan = String(req.body.plan || '').trim();
  const amount = Number(req.body.amount);
  if (!plan || !Number.isInteger(amount) || amount < 1) return res.status(400).json({ error: 'Valid plan and amount required' });
  try {
    const stripe = new Stripe(secret);
    const session = await stripe.checkout.sessions.create({
      mode: 'payment',
      success_url: `${siteUrl}/membership.html#plans`,
      cancel_url: `${siteUrl}/membership.html#plans`,
      line_items: [{ quantity: 1, price_data: { currency: 'thb', unit_amount: amount, product_data: { name: `PKM ${plan}` } } }],
      metadata: { userId: String(req.session.user.id), plan }
    });
    res.status(201).json({ checkoutUrl: session.url });
  } catch (error) { next(error); }
});

app.get('/api/admin/dashboard', requireAuth, requireRole('super_admin'), (req, res) => {
  const memberStats = db.prepare(`
    SELECT COUNT(*) AS total,
      COALESCE(SUM(CASE WHEN u.active=1 THEN 1 ELSE 0 END),0) AS active,
      COALESCE(SUM(CASE WHEN p.consent_status='pending' THEN 1 ELSE 0 END),0) AS pending
    FROM users u LEFT JOIN member_profiles p ON p.user_id=u.id
    WHERE u.role='member'
  `).get();
  const membershipOverview = db.prepare(`
    SELECT COALESCE(mp.name,m.plan) AS plan, m.status, COUNT(*) AS count
    FROM memberships m
    LEFT JOIN membership_plans mp ON mp.id=m.plan_id
    GROUP BY COALESCE(mp.name,m.plan),m.status
    ORDER BY plan,m.status
  `).all();
  const memberGrowth = db.prepare(`
    WITH RECURSIVE months(month,step) AS (
      SELECT strftime('%Y-%m','now','start of month','-5 months'),0
      UNION ALL
      SELECT strftime('%Y-%m',month||'-01','+1 month'),step+1 FROM months WHERE step<5
    )
    SELECT months.month,COUNT(users.id) AS count
    FROM months LEFT JOIN users
      ON strftime('%Y-%m',users.created_at)=months.month AND users.role='member'
    GROUP BY months.month ORDER BY months.month
  `).all();
  const recentApplications = db.prepare(`
    SELECT u.display_name,u.email,u.created_at,p.consent_status,
      COALESCE((SELECT status FROM memberships WHERE user_id=u.id ORDER BY created_at DESC LIMIT 1),'not_started') AS membership_status
    FROM users u LEFT JOIN member_profiles p ON p.user_id=u.id
    WHERE u.role='member' ORDER BY u.created_at DESC LIMIT 5
  `).all();
  const upcomingRenewals = db.prepare(`
    SELECT m.id,m.plan,m.renews_at,u.display_name,u.email
    FROM memberships m JOIN users u ON u.id=m.user_id
    WHERE m.status='active' AND m.renews_at BETWEEN date('now') AND date('now','+30 days')
    ORDER BY m.renews_at ASC LIMIT 5
  `).all();
  const portfolioUpdates = db.prepare(`
    SELECT year,status,COUNT(*) AS count
    FROM portfolio_versions
    GROUP BY year,status ORDER BY year DESC,status
  `).all();
  const recentEmployerRequests = db.prepare(`
    SELECT organization,talent_type,status,created_at
    FROM project_requests ORDER BY created_at DESC LIMIT 5
  `).all();
  const storageByFolder = db.prepare(`
    SELECT COALESCE(folder,'other') AS folder,COUNT(*) AS files,COALESCE(SUM(size_bytes),0) AS bytes
    FROM media GROUP BY COALESCE(folder,'other')
    ORDER BY folder
  `).all();
  const storageTotal = db.prepare(`
    SELECT COUNT(*) AS files,COALESCE(SUM(size_bytes),0) AS bytes FROM media
  `).get();
  const systemNotifications = db.prepare(`
    SELECT notification_type,title,body,read_at,created_at
    FROM notifications WHERE user_id=? ORDER BY created_at DESC LIMIT 5
  `).all(req.session.user.id);
  res.json({
    members: db.prepare(`SELECT COUNT(*) AS count FROM users WHERE role IN ('member','guardian')`).get().count,
    mediaPending: db.prepare(`SELECT COUNT(*) AS count FROM media WHERE status='pending'`).get().count,
    employerRequestsPending: db.prepare(`SELECT COUNT(*) AS count FROM project_requests WHERE status='pending'`).get().count,
    payments: db.prepare(`SELECT COUNT(*) AS count FROM payments`).get().count,
    memberStats,
    membershipOverview,
    memberGrowth,
    recentApplications,
    upcomingRenewals,
    portfolioUpdates,
    recentEmployerRequests,
    storageByFolder,
    storageTotal,
    systemNotifications
  });
});

app.get('/api/admin/members', requireAuth, requirePermission('members.read', 'member'), (req, res) => {
  const memberIds = permissionScopeIds(req.authUser, 'members.read', 'member');
  if (memberIds?.length === 0) return res.json({ members: [] });
  const scopeFilter = memberIds ? `AND u.id IN (${memberIds.map(() => '?').join(',')})` : '';
  const rows = db.prepare(`
    SELECT u.id,u.email,u.display_name,u.access_role,u.active,u.approval_status,
      p.primary_talent,p.consent_status
    FROM users u LEFT JOIN member_profiles p ON p.user_id=u.id
    WHERE u.access_role IN ('member','guardian') ${scopeFilter}
    ORDER BY u.created_at DESC LIMIT 100
  `).all(...(memberIds || []));
  res.json({ members: rows });
});

app.patch('/api/admin/members/:id/approval', requireAuth, (req, res) => {
  const memberId = Number(req.params.id);
  const status = String(req.body.status || '');
  if (!Number.isInteger(memberId) || !['approved', 'rejected'].includes(status)) {
    return res.status(400).json({ error: 'Valid member and approval status required' });
  }
  if (!hasScopedPermission(req.authUser, 'members.review', 'member', memberId)) {
    return res.status(403).json({ error: 'Insufficient permissions' });
  }
  if (staffRoles.has(req.authUser.access_role) && !isMfaVerified(req)) {
    return res.status(403).json({ error: 'Administrator MFA is required', code: 'MFA_REQUIRED' });
  }
  if(onboardingEnabled && db.prepare('SELECT 1 FROM operations_onboarding WHERE user_id=?').get(memberId)) return res.status(409).json({error:'Use the isolated onboarding review endpoint'});
  const result = db.prepare(`
    UPDATE users SET approval_status=?,active=?,updated_at=CURRENT_TIMESTAMP
    WHERE id=? AND access_role IN ('member','guardian')
  `).run(status, status === 'approved' ? 1 : 0, memberId);
  if (!result.changes) return res.status(404).json({ error: 'Member account not found' });
  audit(req, 'member.application.review', 'user', memberId, { status });
  res.json({ saved: true, status });
});

app.patch('/api/admin/members/:id/privacy', requireAuth, requireRole('super_admin'), (req, res) => {
  const memberId = Number(req.params.id);
  if (!Number.isInteger(memberId) || typeof req.body.profileVisible !== 'boolean') {
    return res.status(400).json({ error: 'Member and profile visibility required' });
  }
  if (req.body.profileVisible && !hasCurrentConsent(memberId, null, 'public_profile')) {
    return res.status(409).json({ error: 'Current member and verified guardian consent is required' });
  }
  const result = db.prepare(`
    UPDATE member_profiles
    SET profile_visible=?,consent_status=?,consent_updated_at=CURRENT_TIMESTAMP,updated_at=CURRENT_TIMESTAMP
    WHERE user_id=?
  `).run(req.body.profileVisible ? 1 : 0, req.body.profileVisible ? 'approved' : 'withdrawn', memberId);
  if (!result.changes) return res.status(404).json({ error: 'Member profile not found' });
  audit(req, 'member.public_profile.approval', 'member_profile', memberId, { visible: req.body.profileVisible });
  res.json({ saved: true, profileVisible: req.body.profileVisible });
});

app.get('/api/admin/portfolios', requireAuth, requirePermission('portfolio.read', 'portfolio'), (req, res) => {
  const portfolioIds = permissionScopeIds(req.authUser, 'portfolio.read', 'portfolio');
  if (portfolioIds?.length === 0) return res.json({ portfolios: [] });
  const scopeFilter = portfolioIds ? `AND v.id IN (${portfolioIds.map(() => '?').join(',')})` : '';
  const rows = db.prepare(`
    SELECT v.id,v.year,v.version_label,v.status,v.guardian_approved_at,v.published_at,v.created_at,
      u.display_name AS member_name,
      (SELECT COUNT(*) FROM portfolio_media pm WHERE pm.portfolio_version_id=v.id) AS media_count,
      (SELECT COUNT(*) FROM achievements a WHERE a.portfolio_version_id=v.id) AS achievement_count,
      (SELECT COUNT(*) FROM training_records t WHERE t.portfolio_version_id=v.id) AS training_count
    FROM portfolio_versions v
    JOIN member_profiles p ON p.id=v.member_profile_id
    JOIN users u ON u.id=p.user_id
    WHERE 1=1 ${scopeFilter}
    ORDER BY v.year DESC,v.created_at DESC LIMIT 100
  `).all(...(portfolioIds || []));
  res.json({ portfolios: rows });
});

app.patch('/api/admin/portfolios/:id', requireAuth, (req, res) => {
  const portfolioId = Number(req.params.id);
  const status = String(req.body.status || '');
  if (!Number.isInteger(portfolioId) || !['pending_review', 'draft', 'published'].includes(status)) {
    return res.status(400).json({ error: 'Valid portfolio and status required' });
  }
  if (!hasScopedPermission(req.authUser, 'portfolio.review', 'portfolio', portfolioId)) {
    return res.status(403).json({ error: 'Portfolio is not assigned to this account' });
  }
  if (staffRoles.has(req.authUser.access_role) && !isMfaVerified(req)) {
    return res.status(403).json({ error: 'Administrator MFA is required', code: 'MFA_REQUIRED' });
  }
  const portfolio = db.prepare(`SELECT id,guardian_approved_at FROM portfolio_versions WHERE id=?`).get(portfolioId);
  if (!portfolio) return res.status(404).json({ error: 'Portfolio not found' });
  if (status === 'published' && !isSuperAdminRole(req.authUser)) {
    return res.status(403).json({ error: 'Only a Super Admin may approve publication' });
  }
  if (status === 'published' && !portfolio.guardian_approved_at) {
    return res.status(409).json({ error: 'Guardian approval is required before publishing' });
  }
  db.prepare(`
    UPDATE portfolio_versions SET status=?,published_at=?
    WHERE id=?
  `).run(status, status === 'published' ? new Date().toISOString() : null, portfolioId);
  audit(req, 'portfolio.review', 'portfolio_version', portfolioId, { status });
  res.json({ saved: true, status });
});

app.get('/api/admin/media', requireAuth, requirePermission('portfolio.read', 'portfolio'), (req, res) => {
  const portfolioIds = permissionScopeIds(req.authUser, 'portfolio.read', 'portfolio');
  if (portfolioIds?.length === 0) return res.json({ media: [] });
  const scopeFilter = portfolioIds ? `AND pm.portfolio_version_id IN (${portfolioIds.map(() => '?').join(',')})` : '';
  const rows = db.prepare(`
    SELECT m.id,m.kind,m.original_name,m.mime_type,m.size_bytes,m.portfolio_year,m.folder,m.status,m.created_at,
      u.display_name AS member_name
    FROM media m JOIN users u ON u.id=m.user_id
    LEFT JOIN portfolio_media pm ON pm.media_id=m.id
    WHERE (m.folder='profile' AND ? IN ('owner','super_admin')) OR pm.id IS NOT NULL
      ${scopeFilter}
    ORDER BY m.created_at DESC LIMIT 200
  `).all(req.authUser.access_role, ...(portfolioIds || []));
  res.json({ media: rows });
});

app.patch('/api/admin/media/:id', requireAuth, (req, res) => {
  const status = String(req.body.status || '');
  if (!['pending', 'approved', 'rejected'].includes(status)) return res.status(400).json({ error: 'Invalid media status' });
  const mediaId = Number(req.params.id);
  const portfolio = db.prepare(`
    SELECT pm.portfolio_version_id FROM portfolio_media pm WHERE pm.media_id=? LIMIT 1
  `).get(mediaId);
  if (!isSuperAdminRole(req.authUser) &&
      (!portfolio || !hasScopedPermission(req.authUser, 'portfolio.review', 'portfolio', portfolio.portfolio_version_id))) {
    return res.status(403).json({ error: 'Media is not assigned to this account' });
  }
  if (!isSuperAdminRole(req.authUser) && status !== 'pending') {
    return res.status(403).json({ error: 'Portfolio Editors may submit media for Super Admin review only' });
  }
  if (staffRoles.has(req.authUser.access_role) && !isMfaVerified(req)) {
    return res.status(403).json({ error: 'Administrator MFA is required', code: 'MFA_REQUIRED' });
  }
  const result = db.prepare(`UPDATE media SET status=? WHERE id=?`).run(status, mediaId);
  if (!result.changes) return res.status(404).json({ error: 'Media not found' });
  db.prepare(`UPDATE portfolio_media SET status=? WHERE media_id=?`).run(status, mediaId);
  audit(req, 'media.review', 'media', mediaId, { status });
  res.json({ saved: true, status });
});

app.get('/api/admin/memberships', requireAuth, requirePermission('membership.read'), (req, res) => {
  const rows = db.prepare(`
    SELECT m.id,m.plan,m.status,m.starts_at,m.renews_at,m.created_at,
      u.id AS member_id,u.display_name,u.email
    FROM memberships m JOIN users u ON u.id=m.user_id
    ORDER BY m.created_at DESC LIMIT 200
  `).all().map(row => {
    if (isSuperAdminRole(req.authUser)) return row;
    return { id: row.id, plan: row.plan, status: row.status, starts_at: row.starts_at,
      renews_at: row.renews_at, created_at: row.created_at, member_id: row.member_id,
      email: maskEmail(row.email) };
  });
  res.json({ memberships: rows });
});

app.patch('/api/admin/memberships/:id', requireAuth, requirePermission('membership.manage'), (req, res) => {
  const id = Number(req.params.id);
  const status = req.body.status === undefined ? null : String(req.body.status);
  const renewsAt = req.body.renewsAt === undefined ? null : String(req.body.renewsAt);
  const validStatuses = new Set(['pending', 'active', 'expired', 'cancelled', 'suspended']);
  if (!Number.isInteger(id) || (status && !validStatuses.has(status))) {
    return res.status(400).json({ error: 'Valid membership and status required' });
  }
  if (renewsAt !== null && !/^\d{4}-\d{2}-\d{2}$/.test(renewsAt)) {
    return res.status(400).json({ error: 'Renewal date must use YYYY-MM-DD' });
  }
  if (!status && renewsAt === null) return res.status(400).json({ error: 'No supported membership fields supplied' });
  const current = db.prepare(`SELECT id FROM memberships WHERE id=?`).get(id);
  if (!current) return res.status(404).json({ error: 'Membership not found' });
  db.prepare(`
    UPDATE memberships SET status=COALESCE(?,status),renews_at=COALESCE(?,renews_at)
    WHERE id=?
  `).run(status, renewsAt, id);
  audit(req, 'membership.manage', 'membership', id, { status, renewsAt });
  res.json({ saved: true });
});

app.get('/api/admin/employer-requests', requireAuth, requirePermission('projects.read', 'project'), (req, res) => {
  const projectIds = permissionScopeIds(req.authUser, 'projects.read', 'project');
  if (projectIds?.length === 0) return res.json({ requests: [] });
  const scopeFilter = projectIds ? `WHERE id IN (${projectIds.map(() => '?').join(',')})` : '';
  const rows = db.prepare(`
    SELECT id,project_name,organization,contact_email,talent_type,project_type,experience,
      preferred_date,location,compensation,media_usage,usage_duration,safety_requirements,
      details,status,created_at
    FROM project_requests ${scopeFilter}
    ORDER BY created_at DESC LIMIT 100
  `).all(...(projectIds || []));
  res.json({ requests: rows });
});

app.patch('/api/admin/employer-requests/:id', requireAuth, (req, res) => {
  const id = Number(req.params.id);
  const status = String(req.body.status || '');
  if (!Number.isInteger(id) || !['pending', 'approved', 'rejected', 'closed'].includes(status)) {
    return res.status(400).json({ error: 'Valid project request and status required' });
  }
  if (!hasScopedPermission(req.authUser, 'projects.manage', 'project', id)) {
    return res.status(403).json({ error: 'Project request is not assigned to this account' });
  }
  if (staffRoles.has(req.authUser.access_role) && !isMfaVerified(req)) {
    return res.status(403).json({ error: 'Administrator MFA is required', code: 'MFA_REQUIRED' });
  }
  const result = db.prepare(`UPDATE project_requests SET status=? WHERE id=?`).run(status, id);
  if (!result.changes) return res.status(404).json({ error: 'Project request not found' });
  audit(req, 'project_request.review', 'project_request', id, { status });
  res.json({ saved: true, status });
});

app.get('/api/admin/shortlists', requireAuth, requirePermission('shortlists.draft', 'project'), (req, res) => {
  const projectIds = permissionScopeIds(req.authUser, 'shortlists.draft', 'project');
  if (projectIds?.length === 0) return res.json({ shortlists: [] });
  const scopeFilter = projectIds ? `AND s.project_request_id IN (${projectIds.map(() => '?').join(',')})` : '';
  const rows = db.prepare(`
    SELECT s.id,s.name,s.status,s.approval_status,s.project_request_id,s.created_at,e.organization,
      (SELECT COUNT(*) FROM shortlist_members sm WHERE sm.shortlist_id=s.id AND sm.status='active') AS member_count
    FROM talent_shortlists s JOIN employer_accounts e ON e.id=s.employer_account_id
    WHERE 1=1 ${scopeFilter}
    ORDER BY s.created_at DESC LIMIT 100
  `).all(...(projectIds || []));
  res.json({ shortlists: rows });
});

app.post('/api/admin/shortlists', requireAuth, (req, res) => {
  const projectRequestId = Number(req.body.projectRequestId);
  const name = String(req.body.name || '').trim().slice(0, 150);
  if (!Number.isInteger(projectRequestId) || !name) {
    return res.status(400).json({ error: 'Project and shortlist name required' });
  }
  if (!hasScopedPermission(req.authUser, 'shortlists.draft', 'project', projectRequestId)) {
    return res.status(403).json({ error: 'Project is not assigned to this account' });
  }
  if (staffRoles.has(req.authUser.access_role) && !isMfaVerified(req)) {
    return res.status(403).json({ error: 'Administrator MFA is required', code: 'MFA_REQUIRED' });
  }
  const project = db.prepare(`
    SELECT pr.id,pr.employer_account_id FROM project_requests pr
    JOIN employer_accounts e ON e.id=pr.employer_account_id AND e.status='verified'
    WHERE pr.id=? AND pr.status='approved'
  `).get(projectRequestId);
  if (!project) return res.status(409).json({ error: 'Approved project with verified employer required' });
  const result = db.prepare(`
    INSERT INTO talent_shortlists
      (employer_account_id,project_request_id,name,status,approval_status,created_by_user_id)
    VALUES (?,?,?,'active','draft',?)
  `).run(project.employer_account_id, projectRequestId, name, req.authUser.id);
  audit(req, 'shortlist.create_draft', 'talent_shortlist', result.lastInsertRowid);
  res.status(201).json({ id: result.lastInsertRowid, approvalStatus: 'draft' });
});

app.post('/api/admin/shortlists/:id/members', requireAuth, (req, res) => {
  const shortlistId = Number(req.params.id);
  const profileId = Number(req.body.memberProfileId);
  if (!Number.isInteger(shortlistId) || !Number.isInteger(profileId)) {
    return res.status(400).json({ error: 'Valid shortlist and member profile required' });
  }
  const shortlist = db.prepare(`SELECT id,project_request_id,approval_status FROM talent_shortlists WHERE id=?`).get(shortlistId);
  if (!shortlist) return res.status(404).json({ error: 'Shortlist not found' });
  if (shortlist.approval_status !== 'draft' ||
      !hasScopedPermission(req.authUser, 'shortlists.draft', 'project', shortlist.project_request_id)) {
    return res.status(403).json({ error: 'Only assigned staff may edit a draft shortlist' });
  }
  if (staffRoles.has(req.authUser.access_role) && !isMfaVerified(req)) {
    return res.status(403).json({ error: 'Administrator MFA is required', code: 'MFA_REQUIRED' });
  }
  const profile = db.prepare(`
    SELECT p.id FROM member_profiles p JOIN users u ON u.id=p.user_id
    WHERE p.id=? AND u.active=1 AND u.access_role='member'
  `).get(profileId);
  if (!profile) return res.status(404).json({ error: 'Active member profile not found' });
  try {
    const result = db.prepare(`
      INSERT INTO shortlist_members (shortlist_id,member_profile_id,added_by_user_id)
      VALUES (?,?,?)
    `).run(shortlistId, profileId, req.authUser.id);
    audit(req, 'shortlist.member.add', 'shortlist_member', result.lastInsertRowid);
    res.status(201).json({ id: result.lastInsertRowid });
  } catch (error) {
    if (String(error.message).includes('UNIQUE')) return res.status(409).json({ error: 'Member already appears in this shortlist' });
    throw error;
  }
});

app.patch('/api/admin/shortlists/:id/approval', requireAuth, requireRole('super_admin'), (req, res) => {
  const shortlistId = Number(req.params.id);
  const approvalStatus = String(req.body.status || '');
  if (!Number.isInteger(shortlistId) || !['approved', 'rejected'].includes(approvalStatus)) {
    return res.status(400).json({ error: 'Valid shortlist and approval status required' });
  }
  const shortlist = db.prepare(`
    SELECT s.id,s.project_request_id FROM talent_shortlists s
    JOIN project_requests pr ON pr.id=s.project_request_id AND pr.status='approved'
    JOIN employer_accounts e ON e.id=s.employer_account_id AND e.status='verified'
    WHERE s.id=? AND s.approval_status IN ('draft','pending')
  `).get(shortlistId);
  if (!shortlist) return res.status(404).json({ error: 'Reviewable shortlist not found' });
  if (approvalStatus === 'approved') {
    const candidates = db.prepare(`
      SELECT p.user_id FROM shortlist_members sm
      JOIN member_profiles p ON p.id=sm.member_profile_id
      WHERE sm.shortlist_id=? AND sm.status='active'
    `).all(shortlistId);
    if (!candidates.length || candidates.some(row =>
      !hasCurrentConsent(row.user_id, shortlist.project_request_id, 'project_portfolio'))) {
      return res.status(409).json({ error: 'Current project consent from each shortlisted member and verified guardian is required' });
    }
  }
  db.prepare(`
    UPDATE talent_shortlists SET approval_status=?,approved_by_user_id=?,updated_at=CURRENT_TIMESTAMP
    WHERE id=?
  `).run(approvalStatus, req.authUser.id, shortlistId);
  audit(req, 'shortlist.approval', 'talent_shortlist', shortlistId, { approvalStatus });
  res.json({ saved: true, approvalStatus });
});

app.get('/api/admin/consents', requireAuth, requirePermission('consents.read', 'member'), (req, res) => {
  const memberIds = permissionScopeIds(req.authUser, 'consents.read', 'member');
  if (memberIds?.length === 0) return res.json({ consents: [] });
  const scopeFilter = memberIds ? `AND c.member_user_id IN (${memberIds.map(() => '?').join(',')})` : '';
  const rows = db.prepare(`
    SELECT c.id,c.member_user_id,c.guardian_user_id,c.consent_by_user_id,c.consent_type,
      c.project_request_id,c.granted,c.expires_at,c.recorded_at,c.withdrawn_at
    FROM consent_records c
    WHERE 1=1 ${scopeFilter}
    ORDER BY c.recorded_at DESC LIMIT 200
  `).all(...(memberIds || []));
  res.json({ consents: rows });
});

app.get('/api/admin/payments', requireAuth, requirePermission('payments.read'), (req, res) => {
  const rows = db.prepare(`
    SELECT p.id,p.user_id,p.membership_id,p.amount,p.currency,p.status,p.provider,p.provider_reference,p.created_at,
      u.display_name,u.email
    FROM payments p JOIN users u ON u.id=p.user_id
    ORDER BY p.created_at DESC LIMIT 200
  `).all().map(row => {
    if (isSuperAdminRole(req.authUser)) return row;
    return {
      id: row.id, member_id: row.user_id, membership_id: row.membership_id,
      amount: row.amount, currency: row.currency, status: row.status,
      provider: row.provider, provider_reference: row.provider_reference,
      created_at: row.created_at, email: maskEmail(row.email)
    };
  });
  res.json({ payments: rows });
});

app.get('/api/admin/reports/finance', requireAuth, requirePermission('finance.reports.read'), (req, res) => {
  const rows = db.prepare(`
    SELECT strftime('%Y-%m',created_at) AS month,currency,status,
      COUNT(*) AS payment_count,COALESCE(SUM(amount),0) AS total_amount
    FROM payments GROUP BY month,currency,status
    ORDER BY month DESC LIMIT 120
  `).all();
  res.json({ report: rows });
});

app.get('/api/admin/audit', requireAuth, requireRole('super_admin'), (req, res) => {
  const hasArchivedReferences = Boolean(db.prepare(`
    SELECT 1 FROM sqlite_master WHERE type='table' AND name='audit_orphan_actor_references'
  `).get());
  const archiveJoin = hasArchivedReferences
    ? `LEFT JOIN audit_orphan_actor_references archived
        ON archived.audit_table='audit_logs' AND archived.audit_id=a.id`
    : '';
  const originalActor = hasArchivedReferences
    ? 'COALESCE(archived.original_user_id,a.user_id)'
    : 'a.user_id';
  const archivedCondition = hasArchivedReferences ? 'archived.audit_id IS NOT NULL OR ' : '';
  const rows = db.prepare(`
    SELECT a.*, ${originalActor} AS original_actor_id,
      CASE WHEN ${archivedCondition}actor.id IS NULL THEN NULL ELSE actor.active END AS actor_is_active,
      CASE
        WHEN ${archivedCondition}(a.user_id IS NOT NULL AND actor.id IS NULL)
          THEN 'unresolved_original_reference'
        WHEN a.user_id IS NULL THEN 'no_actor_recorded'
        ELSE 'linked_user'
      END AS actor_reference_status
    FROM audit_logs a
    ${archiveJoin}
    LEFT JOIN users actor ON actor.id=a.user_id
    ORDER BY a.id DESC LIMIT 200
  `).all();
  res.json({ audit: rows });
});

app.patch('/api/admin/users/:id/role', requireAuth, requireRole('super_admin'), (req, res) => {
  const userId = Number(req.params.id);
  const accessRole = String(req.body.accessRole || '');
  const allowedRoles = new Set(['owner', 'super_admin', 'pkm_staff', 'portfolio_editor', 'finance_admin', 'member', 'guardian', 'verified_employer']);
  if (!Number.isInteger(userId) || !allowedRoles.has(accessRole)) {
    return res.status(400).json({ error: 'Valid user and role required' });
  }
  const current = db.prepare(`SELECT id,access_role FROM users WHERE id=?`).get(userId);
  if (!current) return res.status(404).json({ error: 'User not found' });
  if (isSuperAdminRole(current) && accessRole !== 'owner' && accessRole !== 'super_admin') {
    const activeAdmins = db.prepare(`SELECT COUNT(*) AS count FROM users WHERE access_role IN ('owner','super_admin') AND active=1`).get().count;
    if (activeAdmins <= 1) return res.status(409).json({ error: 'The last active Super Admin cannot be demoted' });
  }
  if (accessRole === 'verified_employer' &&
      !db.prepare(`SELECT 1 FROM employer_accounts WHERE user_id=? AND status='verified'`).get(userId)) {
    return res.status(409).json({ error: 'Employer identity must be verified before assigning this role' });
  }
  db.transaction(() => {
    db.prepare(`
      UPDATE users SET access_role=?,role=CASE WHEN ? IN ('member','guardian') THEN ? ELSE role END,
        updated_at=CURRENT_TIMESTAMP WHERE id=?
    `).run(accessRole, accessRole, accessRole, userId);
    if (accessRole === 'guardian') {
      db.prepare(`INSERT OR IGNORE INTO guardian_profiles (user_id) VALUES (?)`).run(userId);
    }
    audit(req, 'user.role.change', 'user', userId, { from: current.access_role, to: accessRole });
  })();
  res.json({ saved: true, accessRole });
});

app.get('/api/admin/users/:id/permissions', requireAuth, requireRole('super_admin'), (req, res) => {
  const userId = Number(req.params.id);
  const permissions = db.prepare(`
    SELECT id,permission,scope_type,scope_id,expires_at,revoked_at,created_at
    FROM user_permissions WHERE user_id=? ORDER BY created_at DESC LIMIT 200
  `).all(userId);
  res.json({ permissions });
});

app.post('/api/admin/users/:id/permissions', requireAuth, requireRole('super_admin'), (req, res) => {
  const userId = Number(req.params.id);
  const permission = String(req.body.permission || '');
  const scopeType = String(req.body.scopeType || 'global');
  const scopeId = req.body.scopeId === undefined ? null : Number(req.body.scopeId);
  const expiresAt = req.body.expiresAt ? String(req.body.expiresAt) : null;
  const target = db.prepare(`SELECT access_role FROM users WHERE id=?`).get(userId);
  if (!target) return res.status(404).json({ error: 'User not found' });
  if (target.access_role !== 'pkm_staff' || !assignablePermissions.has(permission)) {
    return res.status(400).json({ error: 'Permission assignment is not valid for this account' });
  }
  if (!['global', 'member', 'project', 'portfolio'].includes(scopeType) ||
      (scopeType !== 'global' && (!Number.isInteger(scopeId) || scopeId < 1)) ||
      (scopeType === 'global' && scopeId !== null)) {
    return res.status(400).json({ error: 'Valid permission scope required' });
  }
  if (expiresAt && (!Number.isFinite(Date.parse(expiresAt)) || Date.parse(expiresAt) <= Date.now() ||
      Date.parse(expiresAt) > Date.now() + 366 * 24 * 60 * 60 * 1000)) {
    return res.status(400).json({ error: 'Permission expiry must be within the next year' });
  }
  if (scopeType === 'member' && !db.prepare(`SELECT 1 FROM users WHERE id=? AND access_role IN ('member','guardian')`).get(scopeId)) {
    return res.status(404).json({ error: 'Member scope not found' });
  }
  if (scopeType === 'project' && !db.prepare(`SELECT 1 FROM project_requests WHERE id=?`).get(scopeId)) {
    return res.status(404).json({ error: 'Project scope not found' });
  }
  if (scopeType === 'portfolio' && !db.prepare(`SELECT 1 FROM portfolio_versions WHERE id=?`).get(scopeId)) {
    return res.status(404).json({ error: 'Portfolio scope not found' });
  }
  const result = db.prepare(`
    INSERT INTO user_permissions (user_id,permission,scope_type,scope_id,granted_by_user_id,expires_at)
    VALUES (?,?,?,?,?,?)
  `).run(userId, permission, scopeType, scopeId, req.authUser.id, expiresAt);
  audit(req, 'user.permission.grant', 'user_permission', result.lastInsertRowid, { permission, scopeType, scopeId });
  res.status(201).json({ id: result.lastInsertRowid });
});

app.delete('/api/admin/permissions/:id', requireAuth, requireRole('super_admin'), (req, res) => {
  const id = Number(req.params.id);
  const result = db.prepare(`
    UPDATE user_permissions SET revoked_at=COALESCE(revoked_at,CURRENT_TIMESTAMP)
    WHERE id=? AND revoked_at IS NULL
  `).run(id);
  if (!result.changes) return res.status(404).json({ error: 'Active permission not found' });
  audit(req, 'user.permission.revoke', 'user_permission', id);
  res.json({ revoked: true });
});

app.post('/api/admin/portfolio-assignments', requireAuth, requireRole('super_admin'), (req, res) => {
  const userId = Number(req.body.userId);
  const portfolioVersionId = Number(req.body.portfolioVersionId);
  const expiresAt = req.body.expiresAt ? String(req.body.expiresAt) : null;
  if (!Number.isInteger(userId) || !Number.isInteger(portfolioVersionId) ||
      !db.prepare(`SELECT 1 FROM users WHERE id=? AND access_role='portfolio_editor'`).get(userId) ||
      !db.prepare(`SELECT 1 FROM portfolio_versions WHERE id=?`).get(portfolioVersionId)) {
    return res.status(404).json({ error: 'Portfolio Editor or portfolio not found' });
  }
  if (expiresAt && (!Number.isFinite(Date.parse(expiresAt)) || Date.parse(expiresAt) <= Date.now())) {
    return res.status(400).json({ error: 'Assignment expiry must be in the future' });
  }
  const result = db.prepare(`
    INSERT INTO portfolio_assignments (user_id,portfolio_version_id,assigned_by_user_id,expires_at)
    VALUES (?,?,?,?)
  `).run(userId, portfolioVersionId, req.authUser.id, expiresAt);
  audit(req, 'portfolio.assignment.create', 'portfolio_assignment', result.lastInsertRowid);
  res.status(201).json({ id: result.lastInsertRowid });
});

app.delete('/api/admin/portfolio-assignments/:id', requireAuth, requireRole('super_admin'), (req, res) => {
  const id = Number(req.params.id);
  const result = db.prepare(`
    UPDATE portfolio_assignments SET revoked_at=COALESCE(revoked_at,CURRENT_TIMESTAMP)
    WHERE id=? AND revoked_at IS NULL
  `).run(id);
  if (!result.changes) return res.status(404).json({ error: 'Active portfolio assignment not found' });
  audit(req, 'portfolio.assignment.revoke', 'portfolio_assignment', id);
  res.json({ revoked: true });
});

app.post('/api/admin/guardian-relationships', requireAuth, requireRole('super_admin'), (req, res) => {
  const guardianId = Number(req.body.guardianUserId);
  const memberId = Number(req.body.memberUserId);
  const relationshipType = String(req.body.relationshipType || '').slice(0, 60);
  if (!Number.isInteger(guardianId) || !Number.isInteger(memberId) ||
      !db.prepare(`SELECT 1 FROM users WHERE id=? AND access_role='guardian' AND active=1`).get(guardianId) ||
      !db.prepare(`SELECT 1 FROM users WHERE id=? AND access_role='member' AND active=1`).get(memberId)) {
    return res.status(404).json({ error: 'Active guardian and member accounts required' });
  }
  const result = db.transaction(() => {
    db.prepare(`
      UPDATE guardian_profiles SET verification_status='verified',verified_at=CURRENT_TIMESTAMP,
        updated_at=CURRENT_TIMESTAMP WHERE user_id=?
    `).run(guardianId);
    const relationship = db.prepare(`
      INSERT INTO guardian_relationships
        (member_user_id,guardian_user_id,relationship_type,status,verified_at)
      VALUES (?,?,?,'verified',CURRENT_TIMESTAMP)
      ON CONFLICT(member_user_id,guardian_user_id) DO UPDATE SET
        relationship_type=excluded.relationship_type,status='verified',verified_at=CURRENT_TIMESTAMP
    `).run(memberId, guardianId, relationshipType);
    return db.prepare(`
      SELECT id FROM guardian_relationships WHERE member_user_id=? AND guardian_user_id=?
    `).get(memberId, guardianId);
  })();
  audit(req, 'guardian.relationship.verify', 'guardian_relationship', result.id, { memberId });
  res.json({ id: result.id, verified: true });
});

app.post('/api/admin/employers', requireAuth, requireRole('super_admin'), (req, res) => {
  const userId = Number(req.body.userId);
  const organization = String(req.body.organization || '').trim().slice(0, 200);
  const contactName = String(req.body.contactName || '').trim().slice(0, 100);
  const user = db.prepare(`SELECT email,access_role FROM users WHERE id=? AND active=1`).get(userId);
  if (!user || !organization) return res.status(400).json({ error: 'Active account and organization required' });
  if (staffRoles.has(user.access_role) ||
      db.prepare(`SELECT 1 FROM employer_accounts WHERE user_id=?`).get(userId)) {
    return res.status(409).json({ error: 'Account already has a privileged role or employer record' });
  }
  const result = db.prepare(`
    INSERT INTO employer_accounts (organization,contact_name,contact_email,user_id,status)
    VALUES (?,?,?,?, 'pending')
  `).run(organization, contactName, user.email, userId);
  db.prepare(`UPDATE users SET access_role='verified_employer' WHERE id=?`).run(userId);
  audit(req, 'employer.account.create', 'employer_account', result.lastInsertRowid);
  res.status(201).json({ id: result.lastInsertRowid, status: 'pending' });
});

app.patch('/api/admin/employers/:id/verification', requireAuth, requireRole('super_admin'), (req, res) => {
  const id = Number(req.params.id);
  const status = String(req.body.status || '');
  if (!Number.isInteger(id) || !['pending', 'verified', 'suspended'].includes(status)) {
    return res.status(400).json({ error: 'Valid employer account status required' });
  }
  const employer = db.prepare(`SELECT id,user_id FROM employer_accounts WHERE id=?`).get(id);
  if (!employer) return res.status(404).json({ error: 'Employer account not found' });
  db.transaction(() => {
    db.prepare(`
      UPDATE employer_accounts SET status=?,verified_at=?,updated_at=CURRENT_TIMESTAMP WHERE id=?
    `).run(status, status === 'verified' ? new Date().toISOString() : null, id);
    if (status !== 'verified' && employer.user_id) {
      db.prepare(`
        UPDATE access_grants SET revoked_at=COALESCE(revoked_at,CURRENT_TIMESTAMP)
        WHERE employer_account_id=?
      `).run(id);
    }
    audit(req, 'employer.account.verification', 'employer_account', id, { status });
  })();
  res.json({ saved: true, status });
});

app.post('/api/admin/access-grants', requireAuth, requireRole('super_admin'), (req, res) => {
  const employerAccountId = Number(req.body.employerAccountId);
  const portfolioVersionId = Number(req.body.portfolioVersionId);
  const projectRequestId = Number(req.body.projectRequestId);
  const expiresAt = String(req.body.expiresAt || '');
  const expiryTime = Date.parse(expiresAt);
  if (!Number.isInteger(employerAccountId) || !Number.isInteger(portfolioVersionId) ||
      !Number.isInteger(projectRequestId) || !Number.isFinite(expiryTime) ||
      expiryTime <= Date.now() || expiryTime > Date.now() + 90 * 24 * 60 * 60 * 1000) {
    return res.status(400).json({ error: 'Valid employer, portfolio, project and expiry (within 90 days) required' });
  }
  const candidate = db.prepare(`
    SELECT p.user_id FROM portfolio_versions v
    JOIN member_profiles p ON p.id=v.member_profile_id
    JOIN users u ON u.id=p.user_id AND u.active=1 AND u.access_role='member'
    JOIN shortlist_members sm ON sm.member_profile_id=p.id AND sm.status='active'
    JOIN talent_shortlists s ON s.id=sm.shortlist_id AND s.status='active'
      AND s.approval_status='approved' AND s.employer_account_id=?
      AND s.project_request_id=?
    JOIN employer_accounts e ON e.id=s.employer_account_id AND e.status='verified'
    JOIN project_requests pr ON pr.id=s.project_request_id AND pr.status='approved'
    WHERE v.id=? AND v.status='published'
  `).get(employerAccountId, projectRequestId, portfolioVersionId);
  if (!candidate) return res.status(404).json({ error: 'Published portfolio is not on an approved shortlist for this project' });
  if (!hasCurrentConsent(candidate.user_id, projectRequestId, 'project_portfolio')) {
    return res.status(409).json({ error: 'Current project consent from the member and verified guardian is required' });
  }
  const guardian = db.prepare(`
    SELECT gr.guardian_user_id FROM guardian_relationships gr
    JOIN guardian_profiles gp ON gp.user_id=gr.guardian_user_id AND gp.verification_status='verified'
    WHERE gr.member_user_id=? AND gr.status='verified' AND gr.verified_at IS NOT NULL
    ORDER BY gr.verified_at DESC LIMIT 1
  `).get(candidate.user_id);
  const consent = db.prepare(`
    SELECT id,expires_at FROM consent_records
    WHERE member_user_id=? AND consent_by_user_id=? AND guardian_user_id=?
      AND consent_type='project_portfolio' AND project_request_id=?
      AND granted=1 AND withdrawn_at IS NULL
      AND (expires_at IS NULL OR julianday(expires_at)>julianday('now'))
    ORDER BY recorded_at DESC LIMIT 1
  `).get(candidate.user_id, guardian.guardian_user_id, guardian.guardian_user_id, projectRequestId);
  const memberConsent = db.prepare(`
    SELECT expires_at FROM consent_records
    WHERE member_user_id=? AND consent_by_user_id=? AND consent_type='project_portfolio'
      AND project_request_id=? AND granted=1 AND withdrawn_at IS NULL
      AND (expires_at IS NULL OR julianday(expires_at)>julianday('now'))
    ORDER BY recorded_at DESC LIMIT 1
  `).get(candidate.user_id, candidate.user_id, projectRequestId);
  if ([consent?.expires_at, memberConsent?.expires_at]
    .filter(Boolean).some(value => Date.parse(value) <= expiryTime)) {
    return res.status(409).json({ error: 'Grant expiry cannot exceed the active consent period' });
  }
  const result = db.prepare(`
    INSERT INTO access_grants
      (employer_account_id,portfolio_version_id,project_request_id,consent_record_id,
       granted_by_user_id,scope,expires_at)
    VALUES (?,?,?,?,?,'view',?)
  `).run(employerAccountId, portfolioVersionId, projectRequestId, consent.id, req.authUser.id, expiresAt);
  audit(req, 'access_grant.create', 'access_grant', result.lastInsertRowid, {
    employerAccountId, portfolioVersionId, projectRequestId, expiresAt
  });
  res.status(201).json({ id: result.lastInsertRowid, expiresAt });
});

app.delete('/api/admin/access-grants/:id', requireAuth, requireRole('super_admin'), (req, res) => {
  const id = Number(req.params.id);
  const result = db.prepare(`
    UPDATE access_grants SET revoked_at=COALESCE(revoked_at,CURRENT_TIMESTAMP)
    WHERE id=? AND revoked_at IS NULL
  `).run(id);
  if (!result.changes) return res.status(404).json({ error: 'Active access grant not found' });
  audit(req, 'access_grant.revoke', 'access_grant', id);
  res.json({ revoked: true });
});

app.get('/api/employer/shortlists', requireAuth, requireRole('verified_employer'), (req, res) => {
  const employer = currentEmployerAccount(req.authUser.id);
  if (!employer) return res.status(403).json({ error: 'Verified employer account required' });
  const shortlists = db.prepare(`
    SELECT s.id,s.name,s.project_request_id,pr.project_name,pr.project_type,pr.location,
      pr.preferred_date,pr.compensation,pr.media_usage,pr.usage_duration,pr.safety_requirements
    FROM talent_shortlists s
    JOIN project_requests pr ON pr.id=s.project_request_id AND pr.status='approved'
    WHERE s.employer_account_id=? AND s.status='active' AND s.approval_status='approved'
    ORDER BY s.updated_at DESC LIMIT 50
  `).all(employer.id);
  const results = shortlists.map(shortlist => {
    const members = db.prepare(`
      SELECT sm.id AS shortlist_member_id,p.id AS member_profile_id,v.id AS portfolio_version_id,
        v.year,v.version_label,p.primary_talent,p.summary
      FROM shortlist_members sm
      JOIN member_profiles p ON p.id=sm.member_profile_id
      JOIN users u ON u.id=p.user_id AND u.active=1 AND u.access_role='member'
      JOIN portfolio_versions v ON v.member_profile_id=p.id AND v.status='published'
      JOIN access_grants ag ON ag.portfolio_version_id=v.id AND ag.employer_account_id=?
        AND ag.project_request_id=? AND ag.scope='view' AND ag.revoked_at IS NULL
        AND (ag.expires_at IS NULL OR julianday(ag.expires_at)>julianday('now'))
      WHERE sm.shortlist_id=? AND sm.status='active'
      ORDER BY v.year DESC LIMIT 50
    `).all(employer.id, shortlist.project_request_id, shortlist.id)
      .filter(member => activeEmployerGrantForPortfolio(
        member.portfolio_version_id, employer.id, shortlist.project_request_id
      ))
      .map(member => ({
        memberRef: `Candidate-${member.shortlist_member_id}`,
        shortlistMemberId: member.shortlist_member_id,
        portfolioVersionId: member.portfolio_version_id,
        year: member.year,
        versionLabel: member.version_label,
        primaryTalent: member.primary_talent,
        summary: member.summary
      }));
    return { ...shortlist, candidates: members };
  });
  res.json({ shortlists: results });
});

app.get('/api/employer/portfolios/:id/media', requireAuth, requireRole('verified_employer'), (req, res) => {
  const employer = currentEmployerAccount(req.authUser.id);
  const portfolioVersionId = Number(req.params.id);
  const projectRequestId = Number(req.query.projectRequestId);
  if (!employer) return res.status(403).json({ error: 'Verified employer account required' });
  if (!Number.isInteger(portfolioVersionId) || !Number.isInteger(projectRequestId)) {
    return res.status(400).json({ error: 'Portfolio and project required' });
  }
  const grant = activeEmployerGrantForPortfolio(portfolioVersionId, employer.id, projectRequestId);
  if (!grant) return res.status(404).json({ error: 'Active project grant not found' });
  const media = db.prepare(`
    SELECT m.id,m.kind,m.mime_type,m.size_bytes
    FROM portfolio_media pm
    JOIN media m ON m.id=pm.media_id AND m.status='approved'
    WHERE pm.portfolio_version_id=? AND pm.status='approved'
    ORDER BY pm.id LIMIT 30
  `).all(portfolioVersionId);
  const files = media.map(file => {
    const expiresAt = Math.floor(Date.now() / 1000) + 5 * 60;
    const signed = createMediaSignature(file.id, req.authUser.id, expiresAt, grant.id);
    audit(req, 'media.employer_access', 'media', file.id, { grantId: grant.id });
    return {
      kind: file.kind,
      mimeType: file.mime_type,
      sizeBytes: file.size_bytes,
      url: `/api/media/${file.id}/download?expires=${signed.expiresAt}&grant=${grant.id}&signature=${signed.signature}`
    };
  });
  res.setHeader('Cache-Control', 'private, no-store');
  res.json({ files });
});

app.post('/api/employer/shortlists/:id/interests', requireAuth, requireRole('verified_employer'), (req, res) => {
  const employer = currentEmployerAccount(req.authUser.id);
  const shortlistId = Number(req.params.id);
  const shortlistMemberId = Number(req.body.shortlistMemberId);
  const message = String(req.body.message || '').trim().slice(0, 1000);
  if (!employer) return res.status(403).json({ error: 'Verified employer account required' });
  if (!Number.isInteger(shortlistId) || !Number.isInteger(shortlistMemberId) || !message) {
    return res.status(400).json({ error: 'Shortlist candidate and message required' });
  }
  const candidate = db.prepare(`
    SELECT s.id,s.project_request_id,v.id AS portfolio_version_id
    FROM talent_shortlists s
    JOIN project_requests pr ON pr.id=s.project_request_id AND pr.status='approved'
    JOIN shortlist_members sm ON sm.shortlist_id=s.id AND sm.id=? AND sm.status='active'
    JOIN member_profiles p ON p.id=sm.member_profile_id
    JOIN portfolio_versions v ON v.member_profile_id=p.id AND v.status='published'
    WHERE s.id=? AND s.employer_account_id=? AND s.status='active' AND s.approval_status='approved'
    ORDER BY v.year DESC LIMIT 1
  `).get(shortlistMemberId, shortlistId, employer.id);
  if (!candidate || !activeEmployerGrantForPortfolio(
    candidate.portfolio_version_id, employer.id, candidate.project_request_id
  )) {
    return res.status(404).json({ error: 'Active candidate access not found' });
  }
  const result = db.prepare(`
    INSERT INTO employer_interests
      (employer_account_id,project_request_id,shortlist_id,shortlist_member_id,message)
    VALUES (?,?,?,?,?)
  `).run(employer.id, candidate.project_request_id, shortlistId, shortlistMemberId, message);
  audit(req, 'employer.interest.create', 'employer_interest', result.lastInsertRowid);
  res.status(201).json({ id: result.lastInsertRowid, sent: true });
});

function createMediaSignature(mediaId, userId, expiresAt, grantId = 0) {
  const payload = `${mediaId}:${userId}:${expiresAt}:${grantId}`;
  const secret = sessionSecret || 'development-only-change-this-secret';
  const signature = crypto.createHmac('sha256', secret).update(payload).digest('hex');
  return { expiresAt, signature };
}

app.post('/api/media/:id/download-url', requireAuth, (req, res) => {
  const id = Number(req.params.id);
  const record = db.prepare(`SELECT * FROM media WHERE id=?`).get(id);
  if (!record) return res.status(404).json({ error: 'Media not found' });
  const user = req.authUser;
  let grantId = 0;
  let authorized = user.access_role === 'member' && record.user_id === user.id;
  if (staffRoles.has(user.access_role)) {
    if (!isMfaVerified(req)) return res.status(403).json({ error: 'Administrator MFA is required', code: 'MFA_REQUIRED' });
    if (isSuperAdminRole(user)) authorized = true;
    if (user.access_role === 'portfolio_editor') {
      const portfolio = db.prepare(`SELECT portfolio_version_id FROM portfolio_media WHERE media_id=? LIMIT 1`).get(id);
      authorized = Boolean(portfolio && hasScopedPermission(user, 'portfolio.read', 'portfolio', portfolio.portfolio_version_id));
    }
  } else if (user.access_role === 'verified_employer') {
    const employer = currentEmployerAccount(user.id);
    const grant = employer && activeEmployerGrantForMedia(id, employer.id);
    if (grant) {
      authorized = true;
      grantId = grant.id;
    }
  }
  if (!authorized) return res.status(403).json({ error: 'Media access denied' });
  const expiresAt = Math.floor(Date.now() / 1000) + (10 * 60);
  const signed = createMediaSignature(id, user.id, expiresAt, grantId);
  audit(req, 'media.download_url.create', 'media', id);
  res.json({
    url: `/api/media/${id}/download?expires=${signed.expiresAt}&grant=${grantId}&signature=${signed.signature}`
  });
});

app.get('/api/media/:id/download', requireAuth, (req, res) => {
  const id = Number(req.params.id);
  const expiresAt = Number(req.query.expires);
  const grantId = Number(req.query.grant || 0);
  const signature = String(req.query.signature || '');
  if (!Number.isInteger(expiresAt) || expiresAt < Math.floor(Date.now() / 1000) ||
      expiresAt > Math.floor(Date.now() / 1000) + 10 * 60 || !Number.isInteger(grantId) || grantId < 0) {
    return res.status(410).json({ error: 'Download link expired' });
  }
  const record = db.prepare(`SELECT * FROM media WHERE id=?`).get(id);
  if (!record) return res.status(404).json({ error: 'Media not found' });
  const user = req.authUser;
  let authorized = user.access_role === 'member' && record.user_id === user.id && grantId === 0;
  if (staffRoles.has(user.access_role)) {
    if (!isMfaVerified(req)) return res.status(403).json({ error: 'Administrator MFA is required', code: 'MFA_REQUIRED' });
    if (isSuperAdminRole(user)) authorized = grantId === 0;
    if (user.access_role === 'portfolio_editor') {
      const portfolio = db.prepare(`SELECT portfolio_version_id FROM portfolio_media WHERE media_id=? LIMIT 1`).get(id);
      authorized = grantId === 0 && Boolean(portfolio &&
        hasScopedPermission(user, 'portfolio.read', 'portfolio', portfolio.portfolio_version_id));
    }
  } else if (user.access_role === 'verified_employer') {
    const employer = currentEmployerAccount(user.id);
    const grant = employer && activeEmployerGrantForMedia(id, employer.id);
    authorized = Boolean(grant && grantId === grant.id);
  }
  if (!authorized) return res.status(403).json({ error: 'Media access denied' });
  const expected = createMediaSignature(id, user.id, expiresAt, grantId).signature;
  const expectedBuffer = Buffer.from(expected, 'hex');
  const signatureBuffer = Buffer.from(signature, 'hex');
  if (expectedBuffer.length !== signatureBuffer.length || !crypto.timingSafeEqual(expectedBuffer, signatureBuffer)) {
    return res.status(403).json({ error: 'Invalid download signature' });
  }
  const resolved = path.resolve(uploadDir, record.stored_relative_path);
  if (resolved === uploadDir || !isPathWithin(uploadDir, resolved)) return res.status(403).end();
  if (!fs.existsSync(resolved)) return res.status(404).json({ error: 'Stored media not found' });
  res.setHeader('Cache-Control', 'private, no-store');
  res.setHeader('Content-Disposition', 'inline');
  res.sendFile(resolved);
});

// Operations remains an isolated synthetic-data pilot until legal and release gates pass.
if (process.env.NODE_ENV === 'test' && talentCardPrototype && process.env.PKM_OPERATIONS_INTERNAL === '1') {
  installOperations({app, db, requireAuth, requireRole, validGuardianRelationship, audit, uploadDir, publicRoot});
  if(onboardingEnabled) installOnboarding({app,db,requireAuth,requireRole,authRateLimit,audit,publicRoot});
  app.get('/operations-entry.js',(req,res)=>res.set('Cache-Control','no-store').type('js').sendFile(path.join(publicRoot,'operations-entry.js')));
}

const publicStaticFiles = new Set([
  'index.html', 'our-story.html', 'founder-journey.html', 'journey.html', 'membership.html',
  'member-portal.html', 'admin.html', 'talent-discovery.html',
  'talent-profile.html', 'video-player.html',
  'journey/community.html', 'journey/culture.html', 'journey/fashion.html',
  'journey/learning.html', 'journey/media.html', 'journey/music.html',
  'journey/learning/learning-experiences.html',
  'journey/learning/personal-growth.html',
  'journey/learning/skills-development.html', 'journey/learning/workshops.html',
  'style.css', 'fonts.css', 'social.css', 'journey.css', 'features.css', 'admin.css', 'our-story-philosophy.css', 'founder-journey.css',
  'app.js', 'features.js', 'features-api.js', 'admin-dashboard.js', 'talent-card.js',
  'advertising.js', 'advertising-config.js', 'media-feed.js', 'learning-pilot.js',
  'assets/branding/owner.jpg', 'assets/branding/phuket-kids-model-logo.jpg',
  'assets/branding/phuket-kids-model-logo.png',
  'assets/fonts/LINESeedSansTH_W_Bd.woff2', 'assets/fonts/LINESeedSansTH_W_Rg.woff2',
  'assets/fonts/PlusJakartaSans-Variable.woff2',
  'assets/images/journey/community/community-cover.jpg',
  'assets/images/journey/culture/community-stories.webp',
  'assets/images/journey/culture/cultural-heritage.webp',
  'assets/images/journey/culture/cultural-identity.webp',
  'assets/images/journey/culture/culture-cover.jpg',
  'assets/images/journey/culture/local-wisdom.webp',
  'assets/images/journey/fashion/fashion-cover.jpg',
  'assets/images/journey/hero/journey-hero.jpg',
  'assets/images/journey/media/media-cover.jpg',
  'assets/images/journey/music/music-cover.jpg',
  'assets/images/our-story/pkm-founder-01.jpg',
  'assets/images/our-story/founder-culture-shrine.webp',
  'assets/images/our-story/founder-culture-dress.webp',
  'assets/social/facebook-f.svg', 'assets/social/instagram.svg',
  'assets/social/x-twitter.svg', 'assets/social/youtube.svg'
]);

app.use((req, res, next) => {
  if (!['GET', 'HEAD'].includes(req.method)) return next();
  let requestPath;
  try {
    requestPath = decodeURIComponent(req.path);
  } catch {
    return res.status(400).end();
  }
  let relativePath = requestPath === '/' ? 'index.html' : requestPath.slice(1);
  if (!publicStaticFiles.has(relativePath) && publicStaticFiles.has(`${relativePath}.html`)) {
    relativePath += '.html';
  }
  if (!publicStaticFiles.has(relativePath)) return res.status(404).end();
  const filePath = path.resolve(publicRoot, relativePath);
  const resolvedDatabasePath = path.resolve(databasePath);
  if (isPathWithin(uploadDir, filePath) ||
      [resolvedDatabasePath, `${resolvedDatabasePath}-wal`, `${resolvedDatabasePath}-shm`].includes(filePath)) {
    return res.status(404).end();
  }
  let realPath;
  try {
    realPath = fs.realpathSync(filePath);
  } catch (error) {
    if (error.code === 'ENOENT' || error.code === 'ENOTDIR') return res.status(404).end();
    return next(error);
  }
  if (realPath !== filePath || !isPathWithin(publicRoot, realPath)) return res.status(404).end();
  if (talentCardPrototype && process.env.NODE_ENV === 'test' && relativePath.endsWith('.html')) {
    const source = fs.readFileSync(filePath, 'utf8');
    if (source.includes('data-pkm-release="content-only"')) {
      let html=source.replace('data-pkm-release="content-only"', 'data-pkm-release="mock-test"');
      // Entry points are injected only into the authenticated isolated preview.
      if(process.env.PKM_OPERATIONS_INTERNAL==='1' && ['member-portal.html','admin.html'].includes(relativePath)){
        html=html.replace('</body>','<script src="/operations-entry.js" defer></script></body>');
      }
      return res.type('html').set('Cache-Control', 'no-store').send(html);
    }
  }
  return res.sendFile(filePath);
});

app.use((error, req, res, next) => {
  if (error instanceof multer.MulterError) return res.status(400).json({ error: error.message });
  if (error.message === 'Only image, video, audio and PDF uploads are allowed') return res.status(400).json({ error: error.message });
  console.error(error);
  res.status(500).json({ error: 'Unexpected server error' });
});

app.listen(port, '0.0.0.0', () => {
  console.log(`PKM server listening on http://0.0.0.0:${port}`);
  console.log(`Site URL: ${siteUrl}`);
});

require('dotenv').config();
require('node:fs');
const path = require('node:path');
const fs = require('node:fs');
const express = require('express');
const session = require('express-session');
const helmet = require('helmet');
const bcrypt = require('bcryptjs');
const multer = require('multer');
const Stripe = require('stripe');
const { openDatabase } = require('./db');

const app = express();
const port = Number(process.env.PORT || 8000);
const databasePath = process.env.DATABASE_PATH || './data/pkm.sqlite';
const uploadDir = path.resolve(process.env.UPLOAD_DIR || './uploads');
const siteUrl = process.env.SITE_URL || `http://localhost:${port}`;
const db = openDatabase(databasePath);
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
app.use(helmet({
  contentSecurityPolicy: false,
  crossOriginResourcePolicy: { policy: 'same-origin' }
}));
app.use(express.urlencoded({ extended: false, limit: '1mb' }));

const sessionSecret = process.env.SESSION_SECRET;
if (!sessionSecret && process.env.NODE_ENV === 'production') {
  throw new Error('SESSION_SECRET is required in production');
}
app.use(session({
  name: 'pkm.sid',
  secret: sessionSecret || 'development-only-change-this-secret',
  resave: false,
  saveUninitialized: false,
  cookie: {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    maxAge: 12 * 60 * 60 * 1000
  }
}));

app.use('/api', (req, res, next) => {
  if (!['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method)) return next();
  if (req.path === '/payments/webhook') return next();
  const origin = req.get('origin');
  if (!origin) return next();
  let originUrl;
  try { originUrl = new URL(origin); } catch { return res.status(400).json({ error: 'Invalid origin' }); }
  let allowedUrl;
  try { allowedUrl = new URL(siteUrl); } catch { return res.status(500).json({ error: 'Invalid server configuration' }); }
  if (originUrl.origin !== allowedUrl.origin) return res.status(403).json({ error: 'Cross-origin request rejected' });
  next();
});

function requireAuth(req, res, next) {
  if (!req.session.user) return res.status(401).json({ error: 'Authentication required' });
  next();
}

function requireRole(...roles) {
  return (req, res, next) => {
    if (!req.session.user || !roles.includes(req.session.user.role)) {
      return res.status(403).json({ error: 'Insufficient permissions' });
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
  return { id: row.id, memberUuid: row.member_uuid, email: row.email, role: row.role, displayName: row.display_name };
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

app.post('/api/auth/register', async (req, res, next) => {
  try {
    const email = String(req.body.email || '').trim().toLowerCase();
    const password = String(req.body.password || '');
    const displayName = String(req.body.displayName || '').trim();
    const role = req.body.role === 'guardian' ? 'guardian' : 'member';
    if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return res.status(400).json({ error: 'Valid email required' });
    if (password.length < 12) return res.status(400).json({ error: 'Password must contain at least 12 characters' });
    if (!displayName || displayName.length > 100) return res.status(400).json({ error: 'Valid display name required' });
    const passwordHash = await bcrypt.hash(password, 12);
    const memberUuid = require('node:crypto').randomUUID();
    const result = db.prepare(`INSERT INTO users (member_uuid,email,password_hash,role,display_name) VALUES (?,?,?,?,?)`)
      .run(memberUuid, email, passwordHash, role, displayName);
    const user = db.prepare(`SELECT id,member_uuid,email,role,display_name FROM users WHERE id=?`).get(result.lastInsertRowid);
    db.prepare(`INSERT INTO member_profiles (user_id) VALUES (?)`).run(user.id);
    if (role === 'guardian') {
      db.prepare(`INSERT INTO guardian_profiles (user_id) VALUES (?)`).run(user.id);
    }
    req.session.user = cleanUser(user);
    audit(req, 'auth.register', 'user', user.id);
    res.status(201).json({ user: cleanUser(user) });
  } catch (error) {
    if (String(error.message).includes('UNIQUE')) return res.status(409).json({ error: 'Email already registered' });
    next(error);
  }
});

app.post('/api/auth/login', async (req, res) => {
  const email = String(req.body.email || '').trim().toLowerCase();
  const password = String(req.body.password || '');
  const user = db.prepare(`SELECT * FROM users WHERE email=? AND active=1`).get(email);
  if (!user || !(await bcrypt.compare(password, user.password_hash))) {
    return res.status(401).json({ error: 'Invalid email or password' });
  }
  req.session.regenerate(error => {
    if (error) return res.status(500).json({ error: 'Session error' });
    req.session.user = cleanUser(user);
    audit(req, 'auth.login', 'user', user.id);
    res.json({ user: cleanUser(user) });
  });
});

app.post('/api/auth/logout', requireAuth, (req, res) => {
  audit(req, 'auth.logout');
  req.session.destroy(() => res.status(204).end());
});

app.get('/api/auth/me', requireAuth, (req, res) => {
  res.json({ user: req.session.user });
});

app.get('/api/profile', requireAuth, (req, res) => {
  const profile = db.prepare(`
    SELECT p.*, u.display_name,u.email
    FROM member_profiles p JOIN users u ON u.id=p.user_id
    WHERE p.user_id=?
  `).get(req.session.user.id);
  res.json({ profile });
});

app.get('/api/profile/hierarchy', requireAuth, (req, res) => {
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

app.put('/api/profile', requireAuth, (req, res) => {
  const allowed = ['primary_talent', 'summary', 'date_of_birth', 'profile_visible', 'portfolio_visible', 'employer_requests_visible'];
  const profile = db.prepare(`SELECT id FROM member_profiles WHERE user_id=?`).get(req.session.user.id);
  if (!profile) return res.status(404).json({ error: 'Profile not found' });
  const updates = {};
  for (const key of allowed) {
    if (Object.prototype.hasOwnProperty.call(req.body, key)) updates[key] = req.body[key];
  }
  if (Object.keys(updates).length === 0) return res.status(400).json({ error: 'No supported fields supplied' });
  if (typeof updates.primary_talent === 'string') updates.primary_talent = updates.primary_talent.slice(0, 100);
  if (typeof updates.summary === 'string') updates.summary = updates.summary.slice(0, 5000);
  for (const key of ['profile_visible', 'portfolio_visible', 'employer_requests_visible']) {
    if (key in updates) updates[key] = updates[key] ? 1 : 0;
  }
  const assignments = Object.keys(updates).map(key => `${key}=?`).join(',');
  db.prepare(`UPDATE member_profiles SET ${assignments},updated_at=CURRENT_TIMESTAMP WHERE user_id=?`)
    .run(...Object.values(updates), req.session.user.id);
  audit(req, 'profile.update', 'member_profile', profile.id);
  res.json({ saved: true });
});

app.post('/api/profile/talents', requireAuth, (req, res) => {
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

app.post('/api/profile/portfolio-versions', requireAuth, (req, res) => {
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

app.post('/api/profile/achievements', requireAuth, (req, res) => {
  const profile = db.prepare(`SELECT id FROM member_profiles WHERE user_id=?`).get(req.session.user.id);
  if (!profile) return res.status(404).json({ error: 'Profile not found' });
  const title = String(req.body.title || '').trim();
  if (!title) return res.status(400).json({ error: 'Achievement title required' });
  const result = db.prepare(`
    INSERT INTO achievements (portfolio_version_id,member_profile_id,title,description,achieved_at,status)
    VALUES (?,?,?,?,?, 'pending')
  `).run(req.body.portfolioVersionId ? Number(req.body.portfolioVersionId) : null, profile.id, title.slice(0, 200), String(req.body.description || '').slice(0, 5000), String(req.body.achievedAt || '').slice(0, 20));
  audit(req, 'achievement.create', 'achievement', result.lastInsertRowid);
  res.status(201).json({ id: result.lastInsertRowid, status: 'pending' });
});

app.post('/api/profile/training', requireAuth, (req, res) => {
  const profile = db.prepare(`SELECT id FROM member_profiles WHERE user_id=?`).get(req.session.user.id);
  if (!profile) return res.status(404).json({ error: 'Profile not found' });
  const title = String(req.body.title || '').trim();
  if (!title) return res.status(400).json({ error: 'Training title required' });
  const result = db.prepare(`
    INSERT INTO training_records (portfolio_version_id,member_profile_id,title,provider,started_at,completed_at,status)
    VALUES (?,?,?,?,?,?,'pending')
  `).run(req.body.portfolioVersionId ? Number(req.body.portfolioVersionId) : null, profile.id, title.slice(0, 200), String(req.body.provider || '').slice(0, 200), String(req.body.startedAt || '').slice(0, 20), String(req.body.completedAt || '').slice(0, 20));
  audit(req, 'training.create', 'training_record', result.lastInsertRowid);
  res.status(201).json({ id: result.lastInsertRowid, status: 'pending' });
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
      size += chunk.length;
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
    if (!matchesFolder) return cb(new multer.MulterError('LIMIT_UNEXPECTED_FILE', file.fieldname));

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

app.post('/api/media', requireAuth, (req, res, next) => {
  upload.array('files', 20)(req, res, error => {
    releaseMediaUploadReservation(req);
    if (error) return next(error);
    next();
  });
}, (req, res) => {
  const year = Number(req.body.year);
  const folder = String(req.body.folder || '');
  if (!Number.isInteger(year) || year < 2027 || year > 2031 || !mediaLimits[folder]) {
    return res.status(400).json({ error: 'Valid portfolio year and media folder required' });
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
  for (const file of req.files || []) {
    const kind = file.mimetype.startsWith('image/') ? 'photo' : file.mimetype.startsWith('video/') ? 'video' : file.mimetype.startsWith('audio/') ? 'audio' : 'document';
    const relativePath = path.posix.join(memberUuid, `portfolio_${year}`, folder, file.filename);
    const result = insert.run(req.session.user.id, kind, file.originalname.slice(0, 255), file.filename, file.mimetype, file.size, year, folder, relativePath);
    ids.push(result.lastInsertRowid);
    if (profile && ['photo', 'video', 'audio'].includes(kind) && folder !== 'profile') {
      getPortfolioVersion.run(profile.id, year, `Portfolio V${String(year - 2026).padStart(2, '0')}`);
      const version = selectPortfolioVersion.get(profile.id, year);
      const title = file.originalname.slice(0, 255);
      insertPortfolioMedia.run(version.id, result.lastInsertRowid, kind, title);
      legacyMediaInsert[kind].run(version.id, result.lastInsertRowid, title);
    }
  }
  audit(req, 'media.upload', 'media', null, { ids });
  res.status(201).json({ uploaded: ids.length, ids });
});

app.get('/api/talent-profiles', (req, res) => {
  const query = String(req.query.q || '').slice(0, 100).toLowerCase();
  const rows = db.prepare(`
    SELECT u.id,u.display_name,p.primary_talent,p.summary
    FROM member_profiles p JOIN users u ON u.id=p.user_id
    WHERE p.profile_visible=1 AND p.consent_status='approved'
      AND (?='' OR lower(u.display_name) LIKE '%'||?||'%' OR lower(COALESCE(p.primary_talent,'')) LIKE '%'||?||'%')
  `).all(query, query, query);
  res.json({ profiles: rows });
});

app.post('/api/employer-requests', express.json(), (req, res) => {
  const organization = String(req.body.organization || '').trim();
  const contactEmail = String(req.body.contactEmail || '').trim();
  const details = String(req.body.details || '').trim();
  if (!organization || !contactEmail || !details) return res.status(400).json({ error: 'Organization, email and details are required' });
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(contactEmail)) return res.status(400).json({ error: 'Valid contact email required' });
  const talentType = String(req.body.talentType || '').slice(0, 100);
  const preferredDate = String(req.body.preferredDate || '').slice(0, 20);
  const normalizedOrganization = organization.slice(0, 200);
  const normalizedEmail = contactEmail.slice(0, 200);
  const normalizedDetails = details.slice(0, 5000);
  const result = db.transaction(() => {
    db.prepare(`INSERT INTO employer_requests (organization,contact_email,talent_type,preferred_date,details) VALUES (?,?,?,?,?)`)
      .run(normalizedOrganization, normalizedEmail, talentType, preferredDate, normalizedDetails);
    return db.prepare(`
      INSERT INTO project_requests (organization,contact_email,talent_type,talent_category_id,preferred_date,details)
      VALUES (?,?,?,?,?,?)
    `).run(
      normalizedOrganization,
      normalizedEmail,
      talentType,
      db.prepare(`SELECT id FROM talent_categories WHERE name=? COLLATE NOCASE OR slug=? COLLATE NOCASE`).get(talentType, talentType)?.id || null,
      preferredDate,
      normalizedDetails
    );
  })();
  audit(req, 'employer_request.create', 'project_request', result.lastInsertRowid);
  res.status(201).json({ id: result.lastInsertRowid, status: 'pending' });
});

app.post('/api/payments/checkout', requireAuth, async (req, res, next) => {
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

app.get('/api/admin/dashboard', requireAuth, requireRole('admin'), (req, res) => {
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

app.get('/api/admin/members', requireAuth, requireRole('admin'), (req, res) => {
  const rows = db.prepare(`
    SELECT u.id,u.email,u.display_name,u.role,u.active,p.primary_talent,p.consent_status,p.profile_visible,p.portfolio_visible
    FROM users u LEFT JOIN member_profiles p ON p.user_id=u.id
    ORDER BY u.created_at DESC
  `).all();
  res.json({ members: rows });
});

app.get('/api/admin/portfolios', requireAuth, requireRole('admin'), (req, res) => {
  const rows = db.prepare(`
    SELECT v.id,v.year,v.version_label,v.status,v.created_at,u.display_name AS member_name,
      (SELECT COUNT(*) FROM portfolio_media pm WHERE pm.portfolio_version_id=v.id) AS media_count,
      (SELECT COUNT(*) FROM achievements a WHERE a.portfolio_version_id=v.id) AS achievement_count,
      (SELECT COUNT(*) FROM training_records t WHERE t.portfolio_version_id=v.id) AS training_count
    FROM portfolio_versions v
    JOIN member_profiles p ON p.id=v.member_profile_id
    JOIN users u ON u.id=p.user_id
    ORDER BY v.year DESC,v.created_at DESC
  `).all();
  res.json({ portfolios: rows });
});

app.get('/api/admin/media', requireAuth, requireRole('admin'), (req, res) => {
  const rows = db.prepare(`
    SELECT m.id,m.kind,m.original_name,m.mime_type,m.size_bytes,m.portfolio_year,m.folder,m.status,m.created_at,
      u.display_name AS member_name
    FROM media m JOIN users u ON u.id=m.user_id
    ORDER BY m.created_at DESC LIMIT 200
  `).all();
  res.json({ media: rows });
});

app.patch('/api/admin/media/:id', requireAuth, requireRole('admin'), (req, res) => {
  const status = String(req.body.status || '');
  if (!['pending', 'approved', 'rejected'].includes(status)) return res.status(400).json({ error: 'Invalid media status' });
  const result = db.prepare(`UPDATE media SET status=? WHERE id=?`).run(status, req.params.id);
  if (!result.changes) return res.status(404).json({ error: 'Media not found' });
  audit(req, 'media.review', 'media', Number(req.params.id), { status });
  res.json({ saved: true, status });
});

app.get('/api/admin/memberships', requireAuth, requireRole('admin'), (req, res) => {
  const rows = db.prepare(`
    SELECT m.*,u.display_name,u.email
    FROM memberships m JOIN users u ON u.id=m.user_id
    ORDER BY m.created_at DESC
  `).all();
  res.json({ memberships: rows });
});

app.get('/api/admin/employer-requests', requireAuth, requireRole('admin'), (req, res) => {
  const rows = db.prepare(`SELECT * FROM project_requests ORDER BY created_at DESC`).all();
  res.json({ requests: rows });
});

app.get('/api/admin/shortlists', requireAuth, requireRole('admin'), (req, res) => {
  const rows = db.prepare(`
    SELECT s.id,s.name,s.status,s.created_at,e.organization,
      (SELECT COUNT(*) FROM shortlist_members sm WHERE sm.shortlist_id=s.id AND sm.status='active') AS member_count
    FROM talent_shortlists s JOIN employer_accounts e ON e.id=s.employer_account_id
    ORDER BY s.created_at DESC
  `).all();
  res.json({ shortlists: rows });
});

app.get('/api/admin/consents', requireAuth, requireRole('admin'), (req, res) => {
  const rows = db.prepare(`
    SELECT c.*,member.display_name AS member_name,guardian.display_name AS guardian_name
    FROM consent_records c
    JOIN users member ON member.id=c.member_user_id
    JOIN users guardian ON guardian.id=c.guardian_user_id
    ORDER BY c.recorded_at DESC
  `).all();
  res.json({ consents: rows });
});

app.get('/api/admin/payments', requireAuth, requireRole('admin'), (req, res) => {
  const rows = db.prepare(`
    SELECT p.*,u.display_name,u.email
    FROM payments p JOIN users u ON u.id=p.user_id
    ORDER BY p.created_at DESC
  `).all();
  res.json({ payments: rows });
});

app.get('/api/admin/audit', requireAuth, requireRole('admin'), (req, res) => {
  const rows = db.prepare(`SELECT * FROM audit_logs ORDER BY id DESC LIMIT 500`).all();
  res.json({ audit: rows });
});

function createMediaSignature(mediaId, userId, expiresAt) {
  const payload = `${mediaId}:${userId}:${expiresAt}`;
  const secret = process.env.SESSION_SECRET || 'development-only-change-this-secret';
  const signature = require('node:crypto').createHmac('sha256', secret).update(payload).digest('hex');
  return { expiresAt, signature };
}

app.post('/api/media/:id/download-url', requireAuth, (req, res) => {
  const id = Number(req.params.id);
  const record = db.prepare(`SELECT * FROM media WHERE id=?`).get(id);
  if (!record) return res.status(404).json({ error: 'Media not found' });
  if (req.session.user.role !== 'admin' && record.user_id !== req.session.user.id) {
    return res.status(403).json({ error: 'Media access denied' });
  }
  const expiresAt = Math.floor(Date.now() / 1000) + (10 * 60);
  const signed = createMediaSignature(id, req.session.user.id, expiresAt);
  audit(req, 'media.download_url.create', 'media', id);
  res.json({
    url: `/api/media/${id}/download?expires=${signed.expiresAt}&signature=${signed.signature}`
  });
});

app.get('/api/media/:id/download', requireAuth, (req, res) => {
  const id = Number(req.params.id);
  const expiresAt = Number(req.query.expires);
  const signature = String(req.query.signature || '');
  if (!Number.isInteger(expiresAt) || expiresAt < Math.floor(Date.now() / 1000)) {
    return res.status(410).json({ error: 'Download link expired' });
  }
  const record = db.prepare(`SELECT * FROM media WHERE id=?`).get(id);
  if (!record) return res.status(404).json({ error: 'Media not found' });
  if (req.session.user.role !== 'admin' && record.user_id !== req.session.user.id) {
    return res.status(403).json({ error: 'Media access denied' });
  }
  const expected = createMediaSignature(id, req.session.user.id, expiresAt).signature;
  const expectedBuffer = Buffer.from(expected, 'hex');
  const signatureBuffer = Buffer.from(signature, 'hex');
  if (expectedBuffer.length !== signatureBuffer.length || !require('node:crypto').timingSafeEqual(expectedBuffer, signatureBuffer)) {
    return res.status(403).json({ error: 'Invalid download signature' });
  }
  const resolved = path.resolve(uploadDir, record.stored_relative_path);
  if (resolved === uploadDir || !isPathWithin(uploadDir, resolved)) return res.status(403).end();
  if (!fs.existsSync(resolved)) return res.status(404).json({ error: 'Stored media not found' });
  res.setHeader('Cache-Control', 'private, no-store');
  res.setHeader('Content-Disposition', `inline; filename="${path.basename(record.original_name).replace(/["\r\n]/g, '_')}"`);
  res.sendFile(resolved);
});

app.use((req, res, next) => {
  let requestPath;
  try {
    requestPath = decodeURIComponent(req.path);
  } catch {
    return res.status(400).end();
  }
  const staticPath = path.resolve(publicRoot, `.${requestPath}`);
  if (isPathWithin(uploadDir, staticPath)) return res.status(404).end();
  next();
});

app.use(express.static(publicRoot, {
  index: 'index.html',
  extensions: ['html']
}));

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

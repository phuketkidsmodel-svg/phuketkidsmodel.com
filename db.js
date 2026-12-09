const Database = require('better-sqlite3');
const path = require('node:path');
const fs = require('node:fs');
const crypto = require('node:crypto');

function openDatabase(databasePath) {
  const resolved = path.resolve(databasePath);
  fs.mkdirSync(path.dirname(resolved), { recursive: true });
  const db = new Database(resolved);
  db.pragma('foreign_keys = ON');
  const existingUsersSql = db.prepare(`SELECT sql FROM sqlite_master WHERE type='table' AND name='users'`).get()?.sql || '';
  if (/\baccess_role\b/i.test(existingUsersSql) && !existingUsersSql.includes("'owner'")) {
    db.close();
    throw new Error('Legacy users role constraint requires a separately reviewed migration');
  }
  db.pragma('journal_mode = WAL');

  db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      member_uuid TEXT UNIQUE,
      email TEXT NOT NULL UNIQUE,
      password_hash TEXT NOT NULL,
      role TEXT NOT NULL CHECK(role IN ('member','guardian','admin')),
      access_role TEXT NOT NULL DEFAULT 'member'
        CHECK(access_role IN ('owner','super_admin','pkm_staff','portfolio_editor','finance_admin','member','guardian','verified_employer')),
      display_name TEXT NOT NULL,
      active INTEGER NOT NULL DEFAULT 1,
      approval_status TEXT NOT NULL DEFAULT 'pending'
        CHECK(approval_status IN ('pending','approved','rejected')),
      mfa_secret_encrypted TEXT,
      mfa_pending_secret_encrypted TEXT,
      mfa_enabled INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS member_profiles (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL UNIQUE,
      guardian_user_id INTEGER,
      primary_talent TEXT,
      summary TEXT,
      date_of_birth TEXT,
      consent_status TEXT NOT NULL DEFAULT 'pending',
      consent_updated_at TEXT,
      profile_visible INTEGER NOT NULL DEFAULT 0,
      portfolio_visible INTEGER NOT NULL DEFAULT 0,
      employer_requests_visible INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY(user_id) REFERENCES users(id) ON DELETE CASCADE,
      FOREIGN KEY(guardian_user_id) REFERENCES users(id) ON DELETE SET NULL
    );

    CREATE TABLE IF NOT EXISTS memberships (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL,
      plan TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'pending',
      starts_at TEXT,
      renews_at TEXT,
      external_reference TEXT,
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY(user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS media (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL,
      kind TEXT NOT NULL CHECK(kind IN ('photo','video','audio','document')),
      original_name TEXT NOT NULL,
      stored_name TEXT NOT NULL,
      mime_type TEXT NOT NULL,
      size_bytes INTEGER NOT NULL,
      status TEXT NOT NULL DEFAULT 'pending',
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY(user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS consent_records (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      member_user_id INTEGER NOT NULL,
      guardian_user_id INTEGER NOT NULL,
      consent_type TEXT NOT NULL,
      granted INTEGER NOT NULL,
      expires_at TEXT,
      recorded_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY(member_user_id) REFERENCES users(id) ON DELETE CASCADE,
      FOREIGN KEY(guardian_user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS employer_requests (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      member_user_id INTEGER,
      organization TEXT NOT NULL,
      contact_email TEXT NOT NULL,
      talent_type TEXT,
      preferred_date TEXT,
      details TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'pending',
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY(member_user_id) REFERENCES users(id) ON DELETE SET NULL
    );

    CREATE TABLE IF NOT EXISTS payments (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL,
      membership_id INTEGER,
      amount INTEGER NOT NULL,
      currency TEXT NOT NULL DEFAULT 'thb',
      status TEXT NOT NULL DEFAULT 'pending',
      provider TEXT NOT NULL DEFAULT 'stripe',
      provider_reference TEXT UNIQUE,
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY(user_id) REFERENCES users(id) ON DELETE CASCADE,
      FOREIGN KEY(membership_id) REFERENCES memberships(id) ON DELETE SET NULL
    );

    CREATE TABLE IF NOT EXISTS audit_log (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER,
      action TEXT NOT NULL,
      entity_type TEXT,
      entity_id INTEGER,
      metadata TEXT,
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY(user_id) REFERENCES users(id) ON DELETE SET NULL
    );

    CREATE TABLE IF NOT EXISTS guardian_relationships (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      member_user_id INTEGER NOT NULL,
      guardian_user_id INTEGER NOT NULL,
      relationship_type TEXT,
      status TEXT NOT NULL DEFAULT 'pending',
      verified_at TEXT,
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY(member_user_id) REFERENCES users(id) ON DELETE CASCADE,
      FOREIGN KEY(guardian_user_id) REFERENCES users(id) ON DELETE CASCADE,
      UNIQUE(member_user_id,guardian_user_id)
    );

    CREATE TABLE IF NOT EXISTS user_permissions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL,
      permission TEXT NOT NULL,
      scope_type TEXT NOT NULL DEFAULT 'global'
        CHECK(scope_type IN ('global','member','project','portfolio')),
      scope_id INTEGER,
      granted_by_user_id INTEGER NOT NULL,
      expires_at TEXT,
      revoked_at TEXT,
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY(user_id) REFERENCES users(id) ON DELETE CASCADE,
      FOREIGN KEY(granted_by_user_id) REFERENCES users(id) ON DELETE RESTRICT
    );

    CREATE TABLE IF NOT EXISTS portfolio_assignments (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL,
      portfolio_version_id INTEGER NOT NULL,
      assigned_by_user_id INTEGER NOT NULL,
      expires_at TEXT,
      revoked_at TEXT,
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY(user_id) REFERENCES users(id) ON DELETE CASCADE,
      FOREIGN KEY(portfolio_version_id) REFERENCES portfolio_versions(id) ON DELETE CASCADE,
      FOREIGN KEY(assigned_by_user_id) REFERENCES users(id) ON DELETE RESTRICT
    );

    CREATE TABLE IF NOT EXISTS member_talents (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      member_profile_id INTEGER NOT NULL,
      talent_name TEXT NOT NULL,
      category TEXT,
      level TEXT,
      verified INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY(member_profile_id) REFERENCES member_profiles(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS portfolio_versions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      member_profile_id INTEGER NOT NULL,
      year INTEGER NOT NULL,
      version_label TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'draft',
      guardian_approved_at TEXT,
      published_at TEXT,
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY(member_profile_id) REFERENCES member_profiles(id) ON DELETE CASCADE,
      UNIQUE(member_profile_id,year)
    );

    CREATE TABLE IF NOT EXISTS photos (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      portfolio_version_id INTEGER NOT NULL,
      media_id INTEGER,
      title TEXT,
      position INTEGER NOT NULL DEFAULT 0,
      status TEXT NOT NULL DEFAULT 'pending',
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY(portfolio_version_id) REFERENCES portfolio_versions(id) ON DELETE CASCADE,
      FOREIGN KEY(media_id) REFERENCES media(id) ON DELETE SET NULL
    );

    CREATE TABLE IF NOT EXISTS videos (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      portfolio_version_id INTEGER NOT NULL,
      media_id INTEGER,
      title TEXT,
      position INTEGER NOT NULL DEFAULT 0,
      status TEXT NOT NULL DEFAULT 'pending',
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY(portfolio_version_id) REFERENCES portfolio_versions(id) ON DELETE CASCADE,
      FOREIGN KEY(media_id) REFERENCES media(id) ON DELETE SET NULL
    );

    CREATE TABLE IF NOT EXISTS audio (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      portfolio_version_id INTEGER NOT NULL,
      media_id INTEGER,
      title TEXT,
      position INTEGER NOT NULL DEFAULT 0,
      status TEXT NOT NULL DEFAULT 'pending',
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY(portfolio_version_id) REFERENCES portfolio_versions(id) ON DELETE CASCADE,
      FOREIGN KEY(media_id) REFERENCES media(id) ON DELETE SET NULL
    );

    CREATE TABLE IF NOT EXISTS achievements (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      portfolio_version_id INTEGER,
      member_profile_id INTEGER NOT NULL,
      title TEXT NOT NULL,
      description TEXT,
      achieved_at TEXT,
      status TEXT NOT NULL DEFAULT 'pending',
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY(portfolio_version_id) REFERENCES portfolio_versions(id) ON DELETE SET NULL,
      FOREIGN KEY(member_profile_id) REFERENCES member_profiles(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS training_records (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      portfolio_version_id INTEGER,
      member_profile_id INTEGER NOT NULL,
      title TEXT NOT NULL,
      provider TEXT,
      started_at TEXT,
      completed_at TEXT,
      status TEXT NOT NULL DEFAULT 'pending',
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY(portfolio_version_id) REFERENCES portfolio_versions(id) ON DELETE SET NULL,
      FOREIGN KEY(member_profile_id) REFERENCES member_profiles(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS guardian_profiles (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL UNIQUE,
      contact_phone TEXT,
      verification_status TEXT NOT NULL DEFAULT 'pending'
        CHECK(verification_status IN ('pending','verified','rejected')),
      verified_at TEXT,
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY(user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS talent_categories (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      slug TEXT NOT NULL UNIQUE,
      name TEXT NOT NULL UNIQUE,
      description TEXT,
      active INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS membership_plans (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      plan_code TEXT NOT NULL UNIQUE,
      name TEXT NOT NULL,
      description TEXT,
      amount INTEGER,
      currency TEXT NOT NULL DEFAULT 'thb',
      active INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS portfolio_media (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      portfolio_version_id INTEGER NOT NULL,
      media_id INTEGER NOT NULL,
      media_type TEXT NOT NULL CHECK(media_type IN ('photo','video','audio')),
      title TEXT,
      position INTEGER NOT NULL DEFAULT 0,
      status TEXT NOT NULL DEFAULT 'pending'
        CHECK(status IN ('pending','approved','rejected')),
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY(portfolio_version_id) REFERENCES portfolio_versions(id) ON DELETE CASCADE,
      FOREIGN KEY(media_id) REFERENCES media(id) ON DELETE CASCADE,
      UNIQUE(portfolio_version_id,media_id,media_type)
    );

    CREATE TABLE IF NOT EXISTS employer_accounts (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      organization TEXT NOT NULL,
      contact_name TEXT,
      contact_email TEXT NOT NULL UNIQUE,
      status TEXT NOT NULL DEFAULT 'pending'
        CHECK(status IN ('pending','verified','suspended')),
      verified_at TEXT,
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS project_requests (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      employer_account_id INTEGER,
      legacy_request_id INTEGER UNIQUE,
      organization TEXT NOT NULL,
      contact_email TEXT NOT NULL,
      talent_type TEXT,
      talent_category_id INTEGER,
      preferred_date TEXT,
      details TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'pending',
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY(employer_account_id) REFERENCES employer_accounts(id) ON DELETE SET NULL,
      FOREIGN KEY(talent_category_id) REFERENCES talent_categories(id) ON DELETE SET NULL
    );

    CREATE TABLE IF NOT EXISTS talent_shortlists (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      employer_account_id INTEGER NOT NULL,
      project_request_id INTEGER,
      name TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'active'
        CHECK(status IN ('active','archived')),
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY(employer_account_id) REFERENCES employer_accounts(id) ON DELETE CASCADE,
      FOREIGN KEY(project_request_id) REFERENCES project_requests(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS shortlist_members (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      shortlist_id INTEGER NOT NULL,
      member_profile_id INTEGER NOT NULL,
      added_by_user_id INTEGER,
      status TEXT NOT NULL DEFAULT 'active'
        CHECK(status IN ('active','removed')),
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY(shortlist_id) REFERENCES talent_shortlists(id) ON DELETE CASCADE,
      FOREIGN KEY(member_profile_id) REFERENCES member_profiles(id) ON DELETE CASCADE,
      FOREIGN KEY(added_by_user_id) REFERENCES users(id) ON DELETE SET NULL,
      UNIQUE(shortlist_id,member_profile_id)
    );

    CREATE TABLE IF NOT EXISTS employer_interests (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      employer_account_id INTEGER NOT NULL,
      project_request_id INTEGER NOT NULL,
      shortlist_id INTEGER NOT NULL,
      shortlist_member_id INTEGER NOT NULL,
      message TEXT,
      status TEXT NOT NULL DEFAULT 'pending'
        CHECK(status IN ('pending','acknowledged','closed')),
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY(employer_account_id) REFERENCES employer_accounts(id) ON DELETE CASCADE,
      FOREIGN KEY(project_request_id) REFERENCES project_requests(id) ON DELETE CASCADE,
      FOREIGN KEY(shortlist_id) REFERENCES talent_shortlists(id) ON DELETE CASCADE,
      FOREIGN KEY(shortlist_member_id) REFERENCES shortlist_members(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS access_grants (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      employer_account_id INTEGER NOT NULL,
      portfolio_version_id INTEGER NOT NULL,
      consent_record_id INTEGER,
      granted_by_user_id INTEGER NOT NULL,
      scope TEXT NOT NULL DEFAULT 'view',
      expires_at TEXT,
      revoked_at TEXT,
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY(employer_account_id) REFERENCES employer_accounts(id) ON DELETE CASCADE,
      FOREIGN KEY(portfolio_version_id) REFERENCES portfolio_versions(id) ON DELETE CASCADE,
      FOREIGN KEY(consent_record_id) REFERENCES consent_records(id) ON DELETE SET NULL,
      FOREIGN KEY(granted_by_user_id) REFERENCES users(id) ON DELETE RESTRICT
    );

    CREATE TABLE IF NOT EXISTS audit_logs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER,
      action TEXT NOT NULL,
      entity_type TEXT,
      entity_id INTEGER,
      metadata TEXT,
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY(user_id) REFERENCES users(id) ON DELETE SET NULL
    );

    CREATE TABLE IF NOT EXISTS auth_tokens (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL,
      purpose TEXT NOT NULL CHECK(purpose IN ('email_verification','password_reset')),
      token_hash TEXT NOT NULL UNIQUE,
      expires_at TEXT NOT NULL,
      used_at TEXT,
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY(user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE INDEX IF NOT EXISTS idx_auth_tokens_lookup
      ON auth_tokens(user_id,purpose,expires_at,used_at);

    CREATE TABLE IF NOT EXISTS notifications (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL,
      notification_type TEXT NOT NULL,
      title TEXT NOT NULL,
      body TEXT,
      read_at TEXT,
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY(user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS data_requests (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL,
      request_type TEXT NOT NULL CHECK(request_type IN ('copy','correction','deletion')),
      details TEXT,
      status TEXT NOT NULL DEFAULT 'pending'
        CHECK(status IN ('pending','in_review','completed','rejected')),
      resolved_at TEXT,
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY(user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE INDEX IF NOT EXISTS idx_portfolio_media_version
      ON portfolio_media(portfolio_version_id,position,id);
    CREATE INDEX IF NOT EXISTS idx_project_requests_status
      ON project_requests(status,created_at);
    CREATE INDEX IF NOT EXISTS idx_shortlist_members_profile
      ON shortlist_members(member_profile_id,status);
    CREATE INDEX IF NOT EXISTS idx_access_grants_employer
      ON access_grants(employer_account_id,revoked_at,expires_at);
    CREATE INDEX IF NOT EXISTS idx_notifications_user
      ON notifications(user_id,read_at,created_at);
    CREATE INDEX IF NOT EXISTS idx_data_requests_user
      ON data_requests(user_id,status,created_at);
    CREATE TRIGGER IF NOT EXISTS deny_audit_logs_update
      BEFORE UPDATE ON audit_logs BEGIN SELECT RAISE(ABORT,'audit logs are append only'); END;
    CREATE TRIGGER IF NOT EXISTS deny_audit_logs_delete
      BEFORE DELETE ON audit_logs BEGIN SELECT RAISE(ABORT,'audit logs are append only'); END;
    CREATE TRIGGER IF NOT EXISTS deny_audit_log_update
      BEFORE UPDATE ON audit_log BEGIN SELECT RAISE(ABORT,'audit logs are append only'); END;
    CREATE TRIGGER IF NOT EXISTS deny_audit_log_delete
      BEFORE DELETE ON audit_log BEGIN SELECT RAISE(ABORT,'audit logs are append only'); END;
  `);

  const userColumns = db.prepare(`PRAGMA table_info(users)`).all().map(column => column.name);
  if (!userColumns.includes('access_role')) {
    db.exec(`
      ALTER TABLE users ADD COLUMN access_role TEXT NOT NULL DEFAULT 'member'
        CHECK(access_role IN ('owner','super_admin','pkm_staff','portfolio_editor','finance_admin','member','guardian','verified_employer'));
      UPDATE users
      SET access_role=CASE role
        WHEN 'admin' THEN 'super_admin'
        WHEN 'guardian' THEN 'guardian'
        ELSE 'member'
      END;
    `);
  }
  if (!userColumns.includes('mfa_secret_encrypted')) {
    db.exec(`ALTER TABLE users ADD COLUMN mfa_secret_encrypted TEXT`);
  }
  if (!userColumns.includes('mfa_pending_secret_encrypted')) {
    db.exec(`ALTER TABLE users ADD COLUMN mfa_pending_secret_encrypted TEXT`);
  }
  if (!userColumns.includes('mfa_enabled')) {
    db.exec(`ALTER TABLE users ADD COLUMN mfa_enabled INTEGER NOT NULL DEFAULT 0 CHECK(mfa_enabled IN (0,1))`);
  }
  if (!userColumns.includes('approval_status')) {
    db.exec(`
      ALTER TABLE users ADD COLUMN approval_status TEXT NOT NULL DEFAULT 'pending'
        CHECK(approval_status IN ('pending','approved','rejected'));
      UPDATE users SET approval_status=CASE WHEN active=1 THEN 'approved' ELSE 'rejected' END;
    `);
  }
  if (!userColumns.includes('member_uuid')) {
    db.exec(`ALTER TABLE users ADD COLUMN member_uuid TEXT`);
  }

  const consentColumns = db.prepare(`PRAGMA table_info(consent_records)`).all().map(column => column.name);
  if (!consentColumns.includes('consent_by_user_id')) {
    db.exec(`ALTER TABLE consent_records ADD COLUMN consent_by_user_id INTEGER REFERENCES users(id) ON DELETE SET NULL`);
  }
  if (!consentColumns.includes('project_request_id')) {
    db.exec(`ALTER TABLE consent_records ADD COLUMN project_request_id INTEGER REFERENCES project_requests(id) ON DELETE CASCADE`);
  }
  if (!consentColumns.includes('withdrawn_at')) {
    db.exec(`ALTER TABLE consent_records ADD COLUMN withdrawn_at TEXT`);
  }
  const mediaColumns = db.prepare(`PRAGMA table_info(media)`).all().map(column => column.name);
  if (!mediaColumns.includes('portfolio_year')) {
    db.exec(`ALTER TABLE media ADD COLUMN portfolio_year INTEGER`);
  }
  if (!mediaColumns.includes('folder')) {
    db.exec(`ALTER TABLE media ADD COLUMN folder TEXT`);
  }
  if (!mediaColumns.includes('stored_relative_path')) {
    db.exec(`ALTER TABLE media ADD COLUMN stored_relative_path TEXT`);
  }
  const projectColumns = db.prepare(`PRAGMA table_info(project_requests)`).all().map(column => column.name);
  for (const [column, type] of [
    ['project_name', 'TEXT'],
    ['project_type', 'TEXT'],
    ['experience', 'TEXT'],
    ['location', 'TEXT'],
    ['compensation', 'TEXT'],
    ['media_usage', 'TEXT'],
    ['usage_duration', 'TEXT'],
    ['safety_requirements', 'TEXT']
  ]) {
    if (!projectColumns.includes(column)) db.exec(`ALTER TABLE project_requests ADD COLUMN ${column} ${type}`);
  }
  const portfolioColumns = db.prepare(`PRAGMA table_info(portfolio_versions)`).all().map(column => column.name);
  if (!portfolioColumns.includes('guardian_approved_at')) {
    db.exec(`ALTER TABLE portfolio_versions ADD COLUMN guardian_approved_at TEXT`);
  }
  const employerColumns = db.prepare(`PRAGMA table_info(employer_accounts)`).all().map(column => column.name);
  if (!employerColumns.includes('user_id')) {
    db.exec(`ALTER TABLE employer_accounts ADD COLUMN user_id INTEGER REFERENCES users(id) ON DELETE SET NULL`);
  }
  const shortlistColumns = db.prepare(`PRAGMA table_info(talent_shortlists)`).all().map(column => column.name);
  if (!shortlistColumns.includes('approval_status')) {
    db.exec(`ALTER TABLE talent_shortlists ADD COLUMN approval_status TEXT NOT NULL DEFAULT 'draft'
      CHECK(approval_status IN ('draft','pending','approved','rejected'))`);
  }
  if (!shortlistColumns.includes('created_by_user_id')) {
    db.exec(`ALTER TABLE talent_shortlists ADD COLUMN created_by_user_id INTEGER REFERENCES users(id) ON DELETE SET NULL`);
  }
  if (!shortlistColumns.includes('project_request_id')) {
    db.exec(`ALTER TABLE talent_shortlists ADD COLUMN project_request_id INTEGER REFERENCES project_requests(id) ON DELETE CASCADE`);
  }
  if (!shortlistColumns.includes('approved_by_user_id')) {
    db.exec(`ALTER TABLE talent_shortlists ADD COLUMN approved_by_user_id INTEGER REFERENCES users(id) ON DELETE SET NULL`);
  }
  const accessGrantColumns = db.prepare(`PRAGMA table_info(access_grants)`).all().map(column => column.name);
  if (!accessGrantColumns.includes('project_request_id')) {
    db.exec(`ALTER TABLE access_grants ADD COLUMN project_request_id INTEGER REFERENCES project_requests(id) ON DELETE CASCADE`);
  }
  const memberTalentColumns = db.prepare(`PRAGMA table_info(member_talents)`).all().map(column => column.name);
  if (!memberTalentColumns.includes('category_id')) {
    db.exec(`ALTER TABLE member_talents ADD COLUMN category_id INTEGER REFERENCES talent_categories(id) ON DELETE SET NULL`);
  }
  const membershipColumns = db.prepare(`PRAGMA table_info(memberships)`).all().map(column => column.name);
  if (!membershipColumns.includes('plan_id')) {
    db.exec(`ALTER TABLE memberships ADD COLUMN plan_id INTEGER REFERENCES membership_plans(id) ON DELETE SET NULL`);
  }
  db.exec(`
    CREATE INDEX IF NOT EXISTS idx_user_permissions_active
      ON user_permissions(user_id,permission,scope_type,scope_id,expires_at,revoked_at);
    CREATE INDEX IF NOT EXISTS idx_portfolio_assignments_active
      ON portfolio_assignments(user_id,portfolio_version_id,expires_at,revoked_at);
    CREATE INDEX IF NOT EXISTS idx_consent_project_member
      ON consent_records(project_request_id,member_user_id,granted,expires_at,withdrawn_at);
    CREATE INDEX IF NOT EXISTS idx_access_grants_employer_project
      ON access_grants(employer_account_id,project_request_id,revoked_at,expires_at);
  `);
  db.exec(`
    UPDATE employer_accounts
    SET user_id=(SELECT id FROM users WHERE lower(email)=lower(employer_accounts.contact_email) LIMIT 1)
    WHERE user_id IS NULL;
  `);

  const insertCategory = db.prepare(`
    INSERT OR IGNORE INTO talent_categories (slug,name)
    SELECT ?,? WHERE NOT EXISTS (SELECT 1 FROM talent_categories WHERE slug=? OR name=?)
  `);
  for (const [slug, name] of [
    ['fashion', 'Fashion'],
    ['media', 'Media'],
    ['music', 'Music'],
    ['culture', 'Culture'],
    ['learning', 'Learning'],
    ['community', 'Community']
  ]) insertCategory.run(slug, name, slug, name);

  const insertPlan = db.prepare(`
    INSERT OR IGNORE INTO membership_plans (plan_code,name)
    SELECT ?,? WHERE NOT EXISTS (SELECT 1 FROM membership_plans WHERE plan_code=? OR name=?)
  `);
  for (const [code, name] of [
    ['young-talent', 'Young Talent'],
    ['creative-member', 'Creative Member'],
    ['family-support', 'Family Support']
  ]) insertPlan.run(code, name, code, name);
  db.exec(`
    INSERT OR IGNORE INTO guardian_profiles (user_id)
    SELECT u.id FROM users u
    WHERE u.role='guardian'
      AND NOT EXISTS (SELECT 1 FROM guardian_profiles gp WHERE gp.user_id=u.id);

    UPDATE member_talents
    SET category_id=(
      SELECT id FROM talent_categories
      WHERE name=member_talents.category COLLATE NOCASE
        OR slug=member_talents.category COLLATE NOCASE
      LIMIT 1
    )
    WHERE category_id IS NULL AND category IS NOT NULL;

    UPDATE memberships
    SET plan_id=(SELECT id FROM membership_plans WHERE membership_plans.name=memberships.plan)
    WHERE plan_id IS NULL;

    INSERT OR IGNORE INTO audit_logs (id,user_id,action,entity_type,entity_id,metadata,created_at)
    SELECT a.id,a.user_id,a.action,a.entity_type,a.entity_id,a.metadata,a.created_at
    FROM audit_log a WHERE NOT EXISTS (SELECT 1 FROM audit_logs existing WHERE existing.id=a.id);

    INSERT OR IGNORE INTO portfolio_media
      (portfolio_version_id,media_id,media_type,title,position,status,created_at)
    SELECT legacy.portfolio_version_id,legacy.media_id,legacy.media_type,legacy.title,legacy.position,
      CASE WHEN legacy.status IN ('pending','approved','rejected') THEN legacy.status ELSE 'pending' END,legacy.created_at
    FROM (
      SELECT portfolio_version_id,media_id,'photo' AS media_type,title,position,status,created_at FROM photos WHERE media_id IS NOT NULL
      UNION ALL
      SELECT portfolio_version_id,media_id,'video',title,position,status,created_at FROM videos WHERE media_id IS NOT NULL
      UNION ALL
      SELECT portfolio_version_id,media_id,'audio',title,position,status,created_at FROM audio WHERE media_id IS NOT NULL
    ) legacy
    WHERE NOT EXISTS (
      SELECT 1 FROM portfolio_media existing
      WHERE existing.portfolio_version_id=legacy.portfolio_version_id
        AND existing.media_id=legacy.media_id AND existing.media_type=legacy.media_type
    );

    INSERT OR IGNORE INTO project_requests
      (legacy_request_id,organization,contact_email,talent_type,preferred_date,details,status,created_at)
    SELECT e.id,e.organization,e.contact_email,e.talent_type,e.preferred_date,e.details,e.status,e.created_at
    FROM employer_requests e
    WHERE NOT EXISTS (SELECT 1 FROM project_requests existing WHERE existing.legacy_request_id=e.id);
  `);
  db.prepare(`SELECT id FROM users WHERE member_uuid IS NULL`).all().forEach(user => {
    db.prepare(`UPDATE users SET member_uuid=? WHERE id=?`).run(crypto.randomUUID(), user.id);
  });
  db.exec(`CREATE UNIQUE INDEX IF NOT EXISTS idx_users_member_uuid ON users(member_uuid)`);

  return db;
}

module.exports = { openDatabase };

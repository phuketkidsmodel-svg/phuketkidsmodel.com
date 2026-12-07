const Database = require('better-sqlite3');
const path = require('node:path');
const fs = require('node:fs');
const crypto = require('node:crypto');

function openDatabase(databasePath) {
  const resolved = path.resolve(databasePath);
  fs.mkdirSync(path.dirname(resolved), { recursive: true });
  const db = new Database(resolved);
  db.pragma('foreign_keys = ON');
  db.pragma('journal_mode = WAL');

  db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      member_uuid TEXT UNIQUE,
      email TEXT NOT NULL UNIQUE,
      password_hash TEXT NOT NULL,
      role TEXT NOT NULL CHECK(role IN ('member','guardian','admin')),
      display_name TEXT NOT NULL,
      active INTEGER NOT NULL DEFAULT 1,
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
  `);

  const userColumns = db.prepare(`PRAGMA table_info(users)`).all().map(column => column.name);
  if (!userColumns.includes('member_uuid')) {
    db.exec(`ALTER TABLE users ADD COLUMN member_uuid TEXT`);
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
  db.prepare(`SELECT id FROM users WHERE member_uuid IS NULL`).all().forEach(user => {
    db.prepare(`UPDATE users SET member_uuid=? WHERE id=?`).run(crypto.randomUUID(), user.id);
  });
  db.exec(`CREATE UNIQUE INDEX IF NOT EXISTS idx_users_member_uuid ON users(member_uuid)`);

  return db;
}

module.exports = { openDatabase };

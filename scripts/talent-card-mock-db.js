const fs = require('node:fs');
const bcrypt = require('bcryptjs');
const { openDatabase } = require('../db');

const profiles = [
  { id: 'PKM-MOCK-MUSIC', email: 'music@example.invalid', name: 'Mock Melody', category: 'Music', specialty: 'Guitarist', skill: 'Acoustic guitar' },
  { id: 'PKM-MOCK-PERFORMANCE', email: 'performance@example.invalid', name: 'Mock Spotlight', category: 'Performance', specialty: 'Performer', skill: 'Stage presence' },
  { id: 'PKM-MOCK-DANCE', email: 'dance@example.invalid', name: 'Mock Rhythm', category: 'Dance', specialty: 'Dancer', skill: 'Contemporary dance' }
];

function createMockDatabase(databasePath, password) {
  if (!password || password.length < 12) throw new Error('A mock password of at least 12 characters is required');
  fs.closeSync(fs.openSync(databasePath, 'wx', 0o600));
  const db = openDatabase(databasePath);
  try {
    const hash = bcrypt.hashSync(password, 10);
    db.transaction(() => {
      for (const profile of profiles) {
        const user = db.prepare(`
          INSERT INTO users (member_uuid,email,password_hash,role,access_role,display_name,active,approval_status)
          VALUES (?,?,?,'member','member',?,1,'approved')
        `).run(profile.id, profile.email, hash, profile.name);
        const member = db.prepare('INSERT INTO member_profiles (user_id,primary_talent) VALUES (?,?)')
          .run(user.lastInsertRowid, profile.category);
        const insertTalent = db.prepare('INSERT INTO member_talents (member_profile_id,talent_name,category,level) VALUES (?,?,?,?)');
        insertTalent.run(member.lastInsertRowid, profile.specialty, profile.category, 'Intermediate');
        insertTalent.run(member.lastInsertRowid, profile.skill, profile.category, 'Intermediate');
        db.prepare("INSERT INTO achievements (member_profile_id,title,status) VALUES (?,'Mock showcase','approved')")
          .run(member.lastInsertRowid);
      }
    })();
  } finally {
    db.close();
  }
}

module.exports = { createMockDatabase, profiles };

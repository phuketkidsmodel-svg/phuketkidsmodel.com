'use strict';
const session = require('express-session');
const crypto = require('node:crypto');
class SQLiteSessionStore extends session.Store {
  constructor(db, maxAge, secret) {
    super(); this.db=db; this.maxAge=maxAge;
    this.key=crypto.createHash('sha256').update('pkm-session-store-v1:').update(secret).digest();
    db.exec('CREATE TABLE IF NOT EXISTS pkm_sessions (sid TEXT PRIMARY KEY, payload TEXT NOT NULL, expires_at INTEGER NOT NULL); CREATE INDEX IF NOT EXISTS pkm_sessions_expiry ON pkm_sessions(expires_at)');
    this.prune=db.prepare('DELETE FROM pkm_sessions WHERE expires_at<=?');
    this.read=db.prepare('SELECT payload FROM pkm_sessions WHERE sid=? AND expires_at>?');
    this.write=db.prepare('INSERT INTO pkm_sessions(sid,payload,expires_at) VALUES(?,?,?) ON CONFLICT(sid) DO UPDATE SET payload=excluded.payload,expires_at=excluded.expires_at');
    this.remove=db.prepare('DELETE FROM pkm_sessions WHERE sid=?');
    this.refresh=db.prepare('UPDATE pkm_sessions SET expires_at=? WHERE sid=? AND expires_at>?');
  }
  id(sid){return crypto.createHmac('sha256',this.key).update(sid).digest('hex');}
  expiry(s){const now=Date.now(),cookie=Date.parse(s.cookie?.expires||'');const auth=Number(s.authenticatedAt);return Math.min(now+this.maxAge,Number.isFinite(cookie)?cookie:now+this.maxAge,Number.isFinite(auth)?auth+this.maxAge:now+this.maxAge);}
  encrypt(s){const iv=crypto.randomBytes(12),cipher=crypto.createCipheriv('aes-256-gcm',this.key,iv);return Buffer.concat([iv,cipher.update(JSON.stringify(s),'utf8'),cipher.final(),cipher.getAuthTag()]).toString('base64');}
  decrypt(payload){const data=Buffer.from(payload,'base64'),dec=crypto.createDecipheriv('aes-256-gcm',this.key,data.subarray(0,12));dec.setAuthTag(data.subarray(-16));return JSON.parse(Buffer.concat([dec.update(data.subarray(12,-16)),dec.final()]).toString('utf8'));}
  get(sid,cb){try{const now=Date.now();this.prune.run(now);const row=this.read.get(this.id(sid),now);cb(null,row?this.decrypt(row.payload):null);}catch(e){cb(e);}}
  set(sid,s,cb=()=>{}){try{const now=Date.now(),id=this.id(sid),expiry=this.expiry(s);this.prune.run(now);if(expiry<=now)this.remove.run(id);else this.write.run(id,this.encrypt(s),expiry);cb(null);}catch(e){cb(e);}}
  touch(sid,s,cb=()=>{}){try{const now=Date.now(),expiry=this.expiry(s);if(expiry<=now)this.remove.run(this.id(sid));else this.refresh.run(expiry,this.id(sid),now);cb(null);}catch(e){cb(e);}}
  destroy(sid,cb=()=>{}){try{this.remove.run(this.id(sid));cb(null);}catch(e){cb(e);}}
}
module.exports={SQLiteSessionStore};

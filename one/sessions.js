'use strict';
const {Store}=require('express-session');
const Database=require('better-sqlite3');
// Separate from business data: database backups must not restore signed-in sessions.
module.exports=class SessionStore extends Store {
  constructor(filename,lifetime){
    super();
    this.ttl=lifetime;
    this.sql=new Database(filename);
    this.sql.exec('CREATE TABLE IF NOT EXISTS sessions (sid TEXT PRIMARY KEY, expires INTEGER NOT NULL, payload TEXT NOT NULL); CREATE INDEX IF NOT EXISTS expiry ON sessions(expires)');
    this.purge=this.sql.prepare('DELETE FROM sessions WHERE expires<=?');
    this.purge.run(Date.now());
    this.timer=setInterval(()=>{try{this.purge.run(Date.now())}catch(e){console.error('Session cleanup',e.code)}},600000);
    this.timer.unref();
  }
  get(id,cb){
    let data;
    try {
      const row=this.sql.prepare('SELECT payload FROM sessions WHERE sid=? AND expires>?').get(id,Date.now());
      data=row?JSON.parse(row.payload):null;
    } catch(e){return cb(e)}
    cb(null,data);
  }
  set(id,data,cb=()=>{}){
    try{
      const end=Math.min(new Date(data.cookie.expires).getTime(),(data.authenticatedAt||Date.now())+this.ttl);
      this.sql.prepare('INSERT OR REPLACE INTO sessions VALUES(?,?,?)').run(id,end,JSON.stringify(data));
    }catch(e){return cb(e)}
    cb();
  }
  destroy(id,cb=()=>{}){
    try{this.sql.prepare('DELETE FROM sessions WHERE sid=?').run(id)}catch(e){return cb(e)}
    cb();
  }
};

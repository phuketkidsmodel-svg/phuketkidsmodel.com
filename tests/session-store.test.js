'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),Database=require('better-sqlite3');
const {SQLiteSessionStore}=require('../session-store');
const invoke=(s,m,...args)=>new Promise((resolve,reject)=>s[m](...args,(e,v)=>e?reject(e):resolve(v)));
test('SQLite session store persists across connections, encrypts, expires and destroys',async t=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'pkm-session-')),p=path.join(dir,'test.sqlite');let db=new Database(p);t.after(()=>{if(db.open)db.close();fs.rmSync(dir,{recursive:true,force:true});});
 const key='synthetic-test-secret-only',sid='synthetic-id',max=60000;
 let s=new SQLiteSessionStore(db,max,key);
 const v={user:{id:1,displayName:'Synthetic name'},authenticatedAt:Date.now(),cookie:{expires:new Date(Date.now()+max).toISOString()}};
 await invoke(s,'set',sid,v);assert.equal((await invoke(s,'get',sid)).user.id,1);
 assert.ok(!db.prepare('SELECT payload FROM pkm_sessions').get().payload.includes('Synthetic name'));
 db.close();db=new Database(p);s=new SQLiteSessionStore(db,max,key);assert.equal((await invoke(s,'get',sid)).user.id,1);
 await invoke(s,'touch',sid,v);await invoke(s,'destroy',sid);assert.equal(await invoke(s,'get',sid),null);
 await invoke(s,'set',sid,{...v,authenticatedAt:Date.now()-max-1});assert.equal(await invoke(s,'get',sid),null);
});

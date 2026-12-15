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

const {spawn}=require('node:child_process'),{once}=require('node:events'),net=require('node:net'),crypto=require('node:crypto');
const {createMockDatabase,profiles}=require('../scripts/talent-card-mock-db');
test('production configuration with synthetic accounts: session survives actual server restart, secure cookie, logout and pilot closed',{timeout:40000},async t=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'pkm-session-restart-')),dbPath=path.join(dir,'mock.sqlite'),uploads=path.join(dir,'uploads'),password=crypto.randomBytes(24).toString('hex');let child;
 async function stop(){if(child&&child.exitCode===null&&child.signalCode===null){const exit=once(child,'exit');child.kill();await exit;}}
 t.after(async()=>{await stop();fs.rmSync(dir,{recursive:true,force:true});});
 fs.mkdirSync(uploads,{mode:0o700});createMockDatabase(dbPath,password);
 const listener=net.createServer();await new Promise((resolve,reject)=>{listener.once('error',reject);listener.listen(0,'127.0.0.1',resolve);});const port=listener.address().port;await new Promise(r=>listener.close(r));const base='http://127.0.0.1:'+port;
 const env={...process.env,NODE_ENV:'production',PKM_TALENT_CARD_PROTOTYPE:'0',PKM_OPERATIONS_INTERNAL:'1',PKM_SESSION_STORE:'sqlite',DATABASE_PATH:dbPath,UPLOAD_DIR:uploads,PORT:String(port),SITE_URL:'https://pkm.test.invalid',TRUST_PROXY:'1',SESSION_SECRET:crypto.randomBytes(32).toString('hex'),MFA_ENCRYPTION_KEY:crypto.randomBytes(32).toString('hex'),STRIPE_SECRET_KEY:'',STRIPE_WEBHOOK_SECRET:''};
 const https={'x-forwarded-proto':'https'};
 async function start(){child=spawn(process.execPath,['server.js'],{cwd:path.resolve(__dirname,'..'),env,stdio:'ignore'});for(let i=0;i<150;i++){if(child.exitCode!==null)break;try{if((await fetch(base+'/api/auth/csrf',{headers:https})).ok)return;}catch{}await new Promise(r=>setTimeout(r,100));}assert.fail('isolated production configuration failed to start');}
 await start();
 const r=await fetch(base+'/api/auth/csrf',{headers:https});assert.equal(r.status,200);const initialCookie=r.headers.get('set-cookie');assert.match(initialCookie,/; Secure/i);assert.match(initialCookie,/; HttpOnly/i);assert.match(initialCookie,/; SameSite=Lax/i);
 const {token}=await r.json();const login=await fetch(base+'/api/auth/login',{method:'POST',headers:{...https,cookie:initialCookie.split(';')[0],'content-type':'application/json','x-csrf-token':token},body:JSON.stringify({email:profiles[0].email,password})});assert.equal(login.status,200);const cookie=login.headers.get('set-cookie').split(';')[0];
 const headers={...https,cookie};assert.equal((await fetch(base+'/api/profile',{headers})).status,200);
 await stop();await start();assert.equal((await fetch(base+'/api/profile',{headers})).status,200);
 assert.equal((await fetch(base+'/api/operations/workspace',{headers})).status,404);
 const csrf=await (await fetch(base+'/api/auth/csrf',{headers})).json();assert.equal((await fetch(base+'/api/auth/logout',{method:'POST',headers:{...headers,'x-csrf-token':csrf.token}})).status,204);
 assert.equal((await fetch(base+'/api/profile',{headers})).status,401);
});

// Run with Playwright and otpauth on NODE_PATH, using a disposable database.
const {chromium}=require('playwright'),{TOTP,Secret}=require('otpauth');
const fs=require('node:fs'),assert=require('node:assert/strict'),crypto=require('node:crypto');
const {spawn}=require('node:child_process'),{once}=require('node:events');
const tmp=fs.mkdtempSync(require('node:os').tmpdir()+'/one-'),dbPath=tmp+'/test.sqlite';
const rnd=()=>crypto.randomBytes(32).toString('hex');
const password=rnd(),email='owner@example.invalid',base='http://127.0.0.1:18349';
const env={...process.env,NODE_ENV:'test',PKM_ONE_DEV:'1',PKM_ONE_SHEET_ID:'',PORT:'18349',SITE_URL:base,SESSION_SECRET:rnd(),MFA_ENCRYPTION_KEY:rnd(),DATABASE_PATH:dbPath,UPLOAD_DIR:tmp+'/uploads'};
const db=require('../db').openDatabase(dbPath);
db.prepare("INSERT INTO users (member_uuid,email,password_hash,role,access_role,display_name,active,approval_status) VALUES(?,?,?,'admin','owner','Demo',1,'approved')").run(crypto.randomUUID(),email,require('bcryptjs').hashSync(password,5));
env.PKM_ONE_VAULT=tmp;
fs.writeFileSync(tmp+'/START_HERE.md','Demo knowledge');
fs.writeFileSync(tmp+'/PKM_LINKS.json',JSON.stringify([['Docs','https://docs.google.com/'],['Other','https://example.invalid']]));
db.exec(`
INSERT INTO users(member_uuid,email,password_hash,role,access_role,display_name,active,approval_status)
 VALUES('fixture','member@example.invalid','disabled','member','member','Member',0,'pending');
INSERT INTO member_profiles(user_id) VALUES(2);
INSERT INTO memberships(user_id,plan) VALUES(2,'Test');
INSERT INTO portfolio_versions(member_profile_id,year,version_label) VALUES(1,2027,'Test');
INSERT INTO media(user_id,kind,original_name,stored_name,mime_type,size_bytes,folder) VALUES(2,'photo','test.jpg','test.jpg','image/jpeg',5,'profile');
INSERT INTO employer_accounts(organization,contact_name,contact_email,status) VALUES('Test','Demo','org@example.invalid','verified');
INSERT INTO project_requests(employer_account_id,organization,contact_email,details) VALUES(1,'Test','org@example.invalid','Test');
INSERT INTO talent_shortlists(employer_account_id,project_request_id,name) VALUES(1,1,'Test');`);
let server,browser,totp,page;
async function start(){
 server=spawn(process.execPath,['server.js'],{env,stdio:['ignore','pipe','inherit']});
 for(let i=0;i<60;i++){
   if(server.exitCode!=null)throw Error('startup failed');
   try{const r=await fetch(base+'/one/');if(r.ok)return}catch{}
   await new Promise(r=>setTimeout(r,100));
 }
 throw Error('server unavailable');
}
async function stop(){if(server?.exitCode===null){server.kill();await once(server,'exit')}}
async function login(width){
 const p=page=await browser.newPage({viewport:{width,height:844}});
 p.setDefaultTimeout(4500);
 p.on('pageerror',e=>console.error(e.message));
 await p.goto(base+'/');
 await p.click('a[href="/one/"]');
 const status=()=>p.evaluate(async()=> (await fetch('/api/one')).status);
 assert.equal(await status(),401);
 assert.equal((await p.request.get(base+'/one/creative')).status(),401);
 await p.fill('[name=email]',email);await p.fill('[name=password]',password);await p.click('#signin button');
 await p.waitForSelector('#verify:not([hidden])');assert.equal(await status(),403);
 assert.ok([401,403].includes((await p.request.get(base+'/one/creative')).status()));
 if(!totp)totp=new TOTP({secret:Secret.fromBase32(await p.textContent('#secret'))});
 await p.fill('[name=code]',totp.generate());await p.click('#verify button');await p.waitForSelector('#add');
 assert(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
 return p;
}
(async()=>{
 await start();browser=await chromium.launch({executablePath:process.env.CHROME_PATH||undefined});
 let p=await login(390);
 const creative = await browser.newPage({viewport:{width:390,height:844}});
 await creative.context().addCookies(await p.context().cookies());
 const pageErrors = [];
 creative.on('pageerror',error=>pageErrors.push(error.message));
 for (const width of [320,390,768,1440]) {
   await creative.setViewportSize({width,height:900});
   assert.equal((await creative.goto(base+'/one/creative')).status(),200);
   assert.ok(await creative.evaluate(async()=>{
     await document.fonts.ready;
     const thai = await document.fonts.load('400 16px "PKM Thai"','ทดสอบ');
     const latin = await document.fonts.load('400 16px "PKM Latin"','PKM 123');
     return thai.length && latin.length && document.documentElement.scrollWidth <= innerWidth;
   }), 'Creative fonts and responsive width: '+width);
   for (const tool of ['presentation','website','content','research','workflow']) {
     await creative.locator('a[href="#'+tool+'"]').click();
     const form=creative.locator('form[data-tool="'+tool+'"]');
     for (const input of await form.locator('input,textarea').all()) await input.fill('PKM QA');
     await form.locator('button[type=submit]').click();
     const result=form.locator('xpath=following-sibling::*[1]');
     assert.match(await result.locator('pre').innerText(),/PKM QA/);
     const [download]=await Promise.all([creative.waitForEvent('download'),result.locator('.save').click()]);
     assert.equal(download.suggestedFilename(),'PKM_ONE_'+tool+'_draft.txt');
     assert.match(fs.readFileSync(await download.path(),'utf8'),/PKM QA/);
     await form.locator('button[type=reset]').click();
     assert.equal(await result.isVisible(),false);
     await creative.locator('#'+tool+' a[href="#home"]').click();
   }
 }
 assert.deepEqual(pageErrors,[]);
 await creative.close();
 console.log('PASS Creative Workspace: five tools, preview, reset, export and fonts across four widths');

 await p.click('#add');await p.selectOption('#edit select','budget');
 await p.fill('[name=title]','Demo');await p.fill('[name=team]','Test');await p.fill('[name=amount]','12.34');
 await p.click('#save');await p.waitForSelector('article');
 await p.click('article button');await p.fill('[name=title]','Demo 2');await p.click('#save');
 await p.waitForSelector('h3:text("Demo 2")');
 for(const state of ['review','approved']){
   await p.click('article button');await p.selectOption('#decision select',state);await p.fill('[name=reason]','Demo');await p.click('#decision button');await p.waitForSelector('#editor',{state:'hidden'});
 }
 assert.equal(db.prepare('SELECT state FROM one_work').get().state,'approved');
 assert.equal(db.prepare('SELECT count(*) n FROM one_history').get().n,4);
 const result=await p.evaluate(async()=>{
   const token=(await (await fetch('/api/auth/csrf')).json()).token;
   const patch=async(rev,state,csrf=true)=>(await fetch('/api/one/1',{method:'PATCH',headers:{'Content-Type':'application/json','X-CSRF-Token':csrf?token:''},body:JSON.stringify({rev,state,reason:'Demo'})})).status;
   return [await patch(1,'done'),await patch(4,'draft'),await patch(4,'done',false)];
 });
 assert.deepEqual(result,[409,409,403]);
 console.log('Mobile, MFA, edit, approval, revision, CSRF OK');
 await p.click('#vault');await p.waitForSelector('summary:text("START_HERE")');
 assert.equal(await p.locator('article').count(),2);
 await p.click('#all');
 const changes={members:'approved',memberships:'active',portfolios:'pending_review',media:'approved','employer-requests':'approved',shortlists:'rejected'};
 p.on('dialog',d=>d.accept());
 for(const key of await p.locator('#resource option').evaluateAll(x=>x.map(o=>o.value).filter(k=>k&&k!=="vault"))){
   await Promise.all([p.waitForResponse(r=>r.url()===base+'/api/admin/'+key&&r.ok()),p.selectOption('#resource',key)]);
   await p.waitForSelector('#count:text("API")');
   if(changes[key]){
     await p.selectOption('article select',changes[key]);
     const [response]=await Promise.all([p.waitForResponse(r=>r.request().method()==='PATCH'),p.click('article button')]);
     assert.equal(response.status(),200,key);
     await p.waitForSelector('#msg:text("บันทึกสถานะแล้ว")');
     await p.waitForSelector('article p:text("'+changes[key]+'")');
   }
   console.log(key,'OK');
 }
 const backup=require('../one/backup');
 const saved=await backup.backup(dbPath);
 const copy=backup.restoreCopy(saved,tmp+'/recovery');
 const restored=new (require('better-sqlite3'))(copy,{readonly:true});
 assert.equal(restored.prepare('SELECT count(*) n FROM one_history').get().n,4);restored.close();
 await stop();await start();await p.reload();await p.waitForSelector('#add');
 console.log('Vault, restored backup and persistent session OK');
 await p.click('#exit');await p.waitForSelector('#signin');await p.close();
 p=await login(1366);await p.waitForSelector('h3:text("Demo 2")');assert.match(await p.textContent('article'),/12.34/);
 db.prepare("UPDATE users SET access_role='super_admin'").run();
 assert.equal((await p.request.get(base+'/one/creative')).status(),403);
 assert.equal(await p.evaluate(async()=>{
 const token=(await (await fetch('/api/auth/csrf')).json()).token;
 return (await fetch('/api/one/1',{method:'PATCH',headers:{'Content-Type':'application/json','X-CSRF-Token':token},body:JSON.stringify({rev:4,state:'done',reason:'Demo'})})).status}),403);
 console.log('Desktop, restart, owner-only OK');
})().catch(async e=>{console.error(e.message);if(page&&!page.isClosed())console.log(await page.textContent('#msg'),await page.textContent('#error'));process.exitCode=1})
.finally(async()=>{await browser?.close();await stop();db.close();fs.rmSync(tmp,{recursive:true,force:true})});

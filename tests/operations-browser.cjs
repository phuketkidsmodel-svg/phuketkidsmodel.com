'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),net=require('node:net'),crypto=require('node:crypto'),{spawn}=require('node:child_process'),{once}=require('node:events');
const {chromium,webkit}=require('playwright'),Database=require('better-sqlite3'),bcrypt=require('bcryptjs');
const {createMockDatabase,profiles}=require('../scripts/talent-card-mock-db');
const device=process.env.PKM_QA_DEVICE||'desktop';
const viewport=device==='mobile'?{width:390,height:844}:{width:1440,height:900};
async function portNumber(){const s=net.createServer();await new Promise((res,rej)=>{s.once('error',rej);s.listen(0,'127.0.0.1',res);});const p=s.address().port;await new Promise(r=>s.close(r));return p;}
async function main(){
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'pkm-ops-browser-')),dbPath=path.join(dir,'mock.sqlite'),uploads=path.join(dir,'uploads'),password=crypto.randomBytes(24).toString('hex');let child;
 try{
  fs.mkdirSync(uploads,{mode:0o700});createMockDatabase(dbPath,password);
  const db=new Database(dbPath);let assetId;
  try{
   const member=db.prepare('SELECT id FROM users WHERE email=?').get(profiles[0].email).id;
   const guardian=Number(db.prepare("INSERT INTO users(member_uuid,email,password_hash,role,access_role,display_name,active,approval_status) VALUES (?,?,?,'guardian','guardian','Mock guardian',1,'approved')").run('PKM-MOCK-BROWSER-G','ops-guardian@example.invalid',bcrypt.hashSync(password,10)).lastInsertRowid);
   db.prepare("INSERT INTO guardian_profiles(user_id,verification_status,verified_at) VALUES (?,'verified',CURRENT_TIMESTAMP)").run(guardian);
   db.prepare("INSERT INTO guardian_relationships(member_user_id,guardian_user_id,status,verified_at) VALUES (?,?,'verified',CURRENT_TIMESTAMP)").run(member,guardian);
   assetId=Number(db.prepare("INSERT INTO media(user_id,kind,original_name,stored_name,mime_type,size_bytes,status,stored_relative_path,folder,portfolio_year) VALUES (?,'document','Synthetic portfolio','synthetic.txt','text/plain',4,'approved','synthetic.txt','documents',2027)").run(member).lastInsertRowid);
  }finally{db.close();}
  const port=await portNumber(),base='http://127.0.0.1:'+port;
  child=spawn(process.execPath,['server.js'],{cwd:path.resolve(__dirname,'..'),env:{...process.env,NODE_ENV:'test',PKM_TALENT_CARD_PROTOTYPE:'1',PKM_OPERATIONS_INTERNAL:'1',PKM_OPERATIONS_EXPORT:'1',PKM_SESSION_STORE:'sqlite',DATABASE_PATH:dbPath,UPLOAD_DIR:uploads,PORT:String(port),SITE_URL:base,SESSION_SECRET:crypto.randomBytes(32).toString('hex'),MFA_ENCRYPTION_KEY:crypto.randomBytes(32).toString('hex'),TRUST_PROXY:'0',STRIPE_SECRET_KEY:'',STRIPE_WEBHOOK_SECRET:''},stdio:'ignore'});
  let ready=false;for(let i=0;i<150;i++){if(child.exitCode!==null)break;try{if((await fetch(base+'/api/auth/csrf')).ok){ready=true;break;}}catch{}await new Promise(r=>setTimeout(r,100));}assert.ok(ready);
  for(const [engine,launcher] of Object.entries({chromium,webkit})){
   const browser=await launcher.launch({headless:true});
   try{
    const context=await browser.newContext({viewport,hasTouch:device==='mobile',isMobile:device==='mobile',locale:'th-TH'});
    await context.route('**/*',route=>new URL(route.request().url()).origin===base?route.continue():route.abort());
    const page=await context.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));
    assert.equal((await page.goto(base+'/operations-workspace.html')).status(),401);
    async function login(ctx,email){const initial=await ctx.request.get(base+'/api/auth/csrf');const {token}=await initial.json();const r=await ctx.request.post(base+'/api/auth/login',{headers:{'x-csrf-token':token},data:{email,password}});assert.equal(r.status(),200);}
    await login(context,profiles[0].email);
    assert.equal((await page.goto(base+'/operations-workspace.html')).status(),200);
    await page.getByText('Synthetic portfolio',{exact:true}).waitFor();
    assert.equal(await page.locator('#title').textContent(),'My Talent Journey');assert.equal(await page.locator('#metrics .metric').count(),0);
    assert.equal(await page.locator('#products a').count(),0);
    await page.getByRole('button',{name:'ยืนยันสิทธิ์ทดสอบ 30 วัน'}).click();await page.getByText('บันทึกสถานะทดสอบแล้ว').waitFor();
    const guardian=await browser.newContext();try{await login(guardian,'ops-guardian@example.invalid');const r=await guardian.request.get(base+'/api/auth/csrf');const {token}=await r.json();const granted=await guardian.request.post(base+'/api/operations/assets/'+assetId+'/rights',{headers:{'x-csrf-token':token},data:{granted:true,termsVersion:'PKM-INTERNAL-PILOT-V1',expiresAt:new Date(Date.now()+86400000).toISOString()}});assert.equal(granted.status(),200);}finally{await guardian.close();}
    await page.reload();await page.getByText('พร้อมใช้ภายใน',{exact:true}).waitFor();
    await page.locator('#asset').selectOption(String(assetId));assert.equal(await page.locator('#products a').count(),5);
    const product=await page.context().newPage();await product.goto(base+'/api/operations/products/kit?assetId='+assetId);await product.getByText('Talent Profile',{exact:true}).waitFor();await product.close();
    if(engine==='chromium'&&device==='desktop'){
     const {token}=await (await context.request.get(base+'/api/auth/csrf')).json();
     const exportFile=(format,type,lang='en')=>context.request.post(base+'/api/operations/products/'+format+'/export?assetId='+assetId+'&lang='+lang,{headers:{'x-csrf-token':token},data:{type},timeout:120000});
     const pdf=await exportFile('profile','pdf');assert.equal(pdf.status(),200);assert.match(pdf.headers()['content-type'],/application\/pdf/);assert.equal((await pdf.body()).subarray(0,5).toString(),'%PDF-');
     const png=await exportFile('card','png','th');assert.equal(png.status(),200);assert.deepEqual((await png.body()).subarray(0,8),Buffer.from([137,80,78,71,13,10,26,10]));
     const archive=await exportFile('kit','zip');assert.equal(archive.status(),200);const z=await archive.body();assert.equal(z.readUInt32LE(0),0x04034b50);
     let i=0,files={};while(z.readUInt32LE(i)===0x04034b50){const size=z.readUInt32LE(i+18),n=z.readUInt16LE(i+26),extra=z.readUInt16LE(i+28),name=z.subarray(i+30,i+30+n).toString();const start=i+30+n+extra;files[name]=z.subarray(start,start+size);i=start+size;}
     assert.deepEqual(Object.keys(files),['profile.pdf','card.pdf','comp-card.pdf','portfolio.pdf','manifest.json']);
     const manifest=JSON.parse(files['manifest.json']);assert.equal(manifest.scope,'synthetic-internal-qa-only');
     for(const f of manifest.files){assert.equal(files[f.name].subarray(0,5).toString(),'%PDF-');assert.equal(crypto.createHash('sha256').update(files[f.name]).digest('hex'),f.sha256);}
     assert.equal((await exportFile('card','zip')).status(),400);
     const other=await browser.newContext();try{await login(other,profiles[1].email);const {token:otherToken}=await (await other.request.get(base+'/api/auth/csrf')).json();assert.equal((await other.request.post(base+'/api/operations/products/profile/export?assetId='+assetId,{headers:{'x-csrf-token':otherToken},data:{type:'pdf'}})).status(),404);}finally{await other.close();}
     if(process.env.PKM_EXPORT_QA_DIR){fs.mkdirSync(process.env.PKM_EXPORT_QA_DIR,{recursive:true});fs.writeFileSync(path.join(process.env.PKM_EXPORT_QA_DIR,'synthetic-talent-profile.pdf'),await pdf.body());fs.writeFileSync(path.join(process.env.PKM_EXPORT_QA_DIR,'synthetic-talent-card.png'),await png.body());fs.writeFileSync(path.join(process.env.PKM_EXPORT_QA_DIR,'synthetic-digital-talent-kit.zip'),z);}
     console.log('PKM_EXPORT_QA_PASS PDF PNG ZIP checksum cross-account');
    }
    await page.getByRole('button',{name:'ถอนสิทธิ์',exact:true}).click();await page.getByText('บันทึกสถานะทดสอบแล้ว').waitFor();
    assert.equal(await page.locator('#products a').count(),0);
    assert.equal((await context.request.get(base+'/api/operations/products/kit?assetId='+assetId)).status(),403);
    const {token:revokedToken}=await (await context.request.get(base+'/api/auth/csrf')).json();assert.equal((await context.request.post(base+'/api/operations/products/profile/export?assetId='+assetId,{headers:{'x-csrf-token':revokedToken},data:{type:'pdf'}})).status(),403);
    const size=await page.evaluate(()=>({width:document.documentElement.clientWidth,scroll:document.documentElement.scrollWidth}));assert.ok(size.scroll<=size.width+2,JSON.stringify(size));assert.deepEqual(errors,[]);
    console.log('PKM_OPERATIONS_BROWSER_PASS '+engine+' '+device+' '+viewport.width+'x'+viewport.height);
    await context.close();
   }finally{await browser.close();}
  }
 }finally{if(child&&child.exitCode===null&&child.signalCode===null){const exited=once(child,'exit');child.kill();await exited;}fs.rmSync(dir,{recursive:true,force:true});}
}
main().catch(e=>{console.error(e);process.exitCode=1;});

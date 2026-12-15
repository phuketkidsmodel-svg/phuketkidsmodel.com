'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),net=require('node:net'),crypto=require('node:crypto'),{spawn}=require('node:child_process'),{once}=require('node:events');
const {chromium,webkit}=require('playwright'),Database=require('better-sqlite3'),bcrypt=require('bcryptjs');
const {createMockDatabase,profiles}=require('../scripts/talent-card-mock-db');
// Procedurally generated abstract test images; never photograph or profile data from a real person.
const {deflateSync}=require('node:zlib'),{crc32}=require('../operations-export');
function fixturePng(index){
 const w=360,h=480,raw=Buffer.alloc((w*3+1)*h),pal=[[11,91,128],[139,50,101],[142,109,42],[40,120,90],[66,81,160]],rgb=pal[index];
 for(let y=0;y<h;y++)for(let x=0;x<w;x++){const o=y*(w*3+1)+1+x*3;const band=((x+y+index*25)%110)<5;const circle=Math.hypot(x-w*.52,y-h*.42)<w*.27;for(let c=0;c<3;c++)raw[o+c]=Math.min(255,Math.round((band?230:circle?rgb[c]+44:rgb[c]*.36)+y/h*23));}
 function chunk(name,data){const n=Buffer.from(name),out=Buffer.alloc(12+data.length);out.writeUInt32BE(data.length,0);n.copy(out,4);data.copy(out,8);out.writeUInt32BE(crc32(Buffer.concat([n,data])),8+data.length);return out;}
 const ihdr=Buffer.alloc(13);ihdr.writeUInt32BE(w,0);ihdr.writeUInt32BE(h,4);ihdr[8]=8;ihdr[9]=2;
 return Buffer.concat([Buffer.from([137,80,78,71,13,10,26,10]),chunk('IHDR',ihdr),chunk('IDAT',deflateSync(raw)),chunk('IEND',Buffer.alloc(0))]);
}
const device=process.env.PKM_QA_DEVICE||'desktop';
const viewport=device==='mobile'?{width:390,height:844}:{width:1440,height:900};
async function portNumber(){const s=net.createServer();await new Promise((res,rej)=>{s.once('error',rej);s.listen(0,'127.0.0.1',res);});const p=s.address().port;await new Promise(r=>s.close(r));return p;}
async function main(){
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'pkm-ops-browser-')),dbPath=path.join(dir,'mock.sqlite'),uploads=path.join(dir,'uploads'),password=crypto.randomBytes(24).toString('hex');let child;
 try{
  fs.mkdirSync(uploads,{mode:0o700});createMockDatabase(dbPath,password);
  const db=new Database(dbPath);let assetId;const photoIds=[];
  try{
   const member=db.prepare('SELECT id FROM users WHERE email=?').get(profiles[0].email).id;
   const guardian=Number(db.prepare("INSERT INTO users(member_uuid,email,password_hash,role,access_role,display_name,active,approval_status) VALUES (?,?,?,'guardian','guardian','Mock guardian',1,'approved')").run('PKM-MOCK-BROWSER-G','ops-guardian@example.invalid',bcrypt.hashSync(password,10)).lastInsertRowid);
   db.prepare("INSERT INTO users(member_uuid,email,password_hash,role,access_role,display_name,active,approval_status) VALUES (?,?,?,'admin','owner','Mock Owner',1,'approved')").run('PKM-MOCK-BROWSER-OWNER','ops-owner@example.invalid',bcrypt.hashSync(password,10));
   db.prepare("INSERT INTO guardian_profiles(user_id,verification_status,verified_at) VALUES (?,'verified',CURRENT_TIMESTAMP)").run(guardian);
   db.prepare("INSERT INTO guardian_relationships(member_user_id,guardian_user_id,status,verified_at) VALUES (?,?,'verified',CURRENT_TIMESTAMP)").run(member,guardian);
   assetId=Number(db.prepare("INSERT INTO media(user_id,kind,original_name,stored_name,mime_type,size_bytes,status,stored_relative_path,folder,portfolio_year) VALUES (?,'document','Synthetic portfolio','synthetic.txt','text/plain',4,'approved','synthetic.txt','documents',2027)").run(member).lastInsertRowid);
   db.prepare('UPDATE member_talents SET verified=1 WHERE member_profile_id=(SELECT id FROM member_profiles WHERE user_id=?)').run(member);
   for(let index=0;index<5;index++){const bytes=fixturePng(index),name='abstract-test-'+(index+1)+'.png';fs.writeFileSync(path.join(uploads,name),bytes);photoIds.push(Number(db.prepare("INSERT INTO media(user_id,kind,original_name,stored_name,mime_type,size_bytes,status,stored_relative_path,folder,portfolio_year) VALUES (?,'photo',?,?,'image/png',?,'approved',?,'photos',2027)").run(member,'Synthetic artwork '+(index+1),name,bytes.length,name).lastInsertRowid));}
  }finally{db.close();}
  const port=await portNumber(),base='http://127.0.0.1:'+port;
  child=spawn(process.execPath,['server.js'],{cwd:path.resolve(__dirname,'..'),env:{...process.env,NODE_ENV:'test',PKM_TALENT_CARD_PROTOTYPE:'1',PKM_OPERATIONS_INTERNAL:'1',PKM_REPRESENTATION_INTERNAL:'1',PKM_OPERATIONS_EXPORT:'1',PKM_SESSION_STORE:'sqlite',DATABASE_PATH:dbPath,UPLOAD_DIR:uploads,PORT:String(port),SITE_URL:base,SESSION_SECRET:crypto.randomBytes(32).toString('hex'),MFA_ENCRYPTION_KEY:crypto.randomBytes(32).toString('hex'),TRUST_PROXY:'0',STRIPE_SECRET_KEY:'',STRIPE_WEBHOOK_SECRET:''},stdio:['ignore','ignore','inherit']});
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
    await page.locator('#assets').getByText('Synthetic portfolio',{exact:true}).waitFor();
    assert.equal(await page.locator('#title').textContent(),'My Talent Journey');assert.equal(await page.locator('#metrics .metric').count(),0);
    assert.equal(await page.locator('#products a').count(),0);
    await page.locator('#assets .row').filter({hasText:'Synthetic portfolio'}).getByRole('button',{name:'ยืนยันสิทธิ์ทดสอบ 30 วัน'}).click();await page.getByText('บันทึกสถานะทดสอบแล้ว').waitFor();
    const guardian=await browser.newContext();try{await login(guardian,'ops-guardian@example.invalid');const r=await guardian.request.get(base+'/api/auth/csrf');const {token}=await r.json();const granted=await guardian.request.post(base+'/api/operations/assets/'+assetId+'/rights',{headers:{'x-csrf-token':token},data:{granted:true,termsVersion:'PKM-INTERNAL-PILOT-V1',expiresAt:new Date(Date.now()+86400000).toISOString()}});assert.equal(granted.status(),200);}finally{await guardian.close();}
    await page.reload();await page.getByText('พร้อมใช้ภายใน',{exact:true}).waitFor();
    await page.locator('#asset').selectOption(String(assetId));assert.equal(await page.locator('#products a').count(),5);
    const product=await page.context().newPage();await product.goto(base+'/api/operations/products/kit?assetId='+assetId);await product.getByText('Talent Profile',{exact:true}).waitFor();await product.close();
    await page.locator('#myJourney').waitFor();
    assert.ok(/^[0-9]+%$/.test(await page.locator('#readinessPercent').textContent()));
    if(engine==='chromium'&&device==='desktop'){
     await page.locator('#primaryTalent').fill('Synthetic guitar journey');
     await page.locator('#journeyStory').fill('Synthetic story for QA');
     await page.getByRole('button',{name:'บันทึกโปรไฟล์',exact:true}).click();
     await page.getByText('บันทึกเส้นทางแล้ว',{exact:true}).waitFor();
     await page.locator('#skillName').fill('Synthetic journey skill');
     await page.getByRole('button',{name:'เพิ่มทักษะ',exact:true}).click();
     await page.locator('#journeySkills').getByText('Synthetic journey skill · ระบุด้วยตนเอง',{exact:true}).waitFor();
     await page.reload();await page.locator('#myJourney').waitFor();
     assert.equal(await page.locator('#primaryTalent').inputValue(),'Synthetic guitar journey');
     assert.ok((await page.locator('#growthTimeline').textContent()).includes('Synthetic journey skill'));
     console.log('PKM_V061_JOURNEY_PASS profile readiness skills timeline persistence');
     await page.locator('#interestPlan').selectOption('Premier');await page.locator('#saveInterest').click();await page.getByText('บันทึกความสนใจแล้ว',{exact:true}).waitFor();
     await page.locator('#cancelInterest').click();await page.getByText('ยกเลิกความสนใจแล้ว',{exact:true}).waitFor();
     const {token}=await (await context.request.get(base+'/api/auth/csrf')).json();
     const grantBody={granted:true,termsVersion:'PKM-INTERNAL-PILOT-V1',expiresAt:new Date(Date.now()+86400000).toISOString()};
     const parentCtx=await browser.newContext();
     try{await login(parentCtx,'ops-guardian@example.invalid');const {token:pt}=await (await parentCtx.request.get(base+'/api/auth/csrf')).json();for(const id of photoIds){const route=base+'/api/operations/assets/'+id+'/rights';assert.equal((await context.request.post(route,{headers:{'x-csrf-token':token},data:grantBody})).status(),200);assert.equal((await parentCtx.request.post(route,{headers:{'x-csrf-token':pt},data:grantBody})).status(),200);}}finally{await parentCtx.close();}
     await page.reload();await page.locator('#asset').selectOption(String(assetId));
     await page.locator('#productLang').selectOption('en');assert.match(await page.locator('#products a').first().getAttribute('href'),/lang=en/);
     await page.locator('#exportProduct').selectOption('card');assert.equal(await page.locator('[data-export=zip]').isVisible(),false);
     await page.locator('#exportProduct').selectOption('kit');assert.equal(await page.locator('[data-export=zip]').isVisible(),true);
     const exportFile=(format,type,lang='en')=>context.request.post(base+'/api/operations/products/'+format+'/export?assetId='+assetId+'&lang='+lang,{headers:{'x-csrf-token':token},data:{type},timeout:120000});
     const pdf=await exportFile('profile','pdf');assert.equal(pdf.status(),200);assert.match(pdf.headers()['content-type'],/application\/pdf/);assert.equal((await pdf.body()).subarray(0,5).toString(),'%PDF-');
     await page.locator('#productLang').selectOption('th');await page.locator('#exportProduct').selectOption('card');
     const downloadPromise=page.waitForEvent('download',{timeout:120000});await page.locator('[data-export=png]').click();const download=await downloadPromise;
     const pngBytes=fs.readFileSync(await download.path());assert.deepEqual(pngBytes.subarray(0,8),Buffer.from([137,80,78,71,13,10,26,10]));assert.equal(pngBytes.readUInt32BE(16),1080);await page.getByText('สร้างไฟล์ทดสอบแล้ว',{exact:true}).waitFor();
     const archive=await exportFile('kit','zip');assert.equal(archive.status(),200);const z=await archive.body();assert.equal(z.readUInt32LE(0),0x04034b50);
     let i=0,files={};while(z.readUInt32LE(i)===0x04034b50){const size=z.readUInt32LE(i+18),n=z.readUInt16LE(i+26),extra=z.readUInt16LE(i+28),name=z.subarray(i+30,i+30+n).toString();const start=i+30+n+extra;files[name]=z.subarray(start,start+size);i=start+size;}
     assert.deepEqual(Object.keys(files),['profile.pdf','card.pdf','comp-card.pdf','portfolio.pdf','manifest.json']);
     const manifest=JSON.parse(files['manifest.json']);assert.equal(manifest.scope,'synthetic-internal-qa-only');
     for(const f of manifest.files){assert.equal(files[f.name].subarray(0,5).toString(),'%PDF-');assert.equal(crypto.createHash('sha256').update(files[f.name]).digest('hex'),f.sha256);}
     assert.equal((await exportFile('card','zip')).status(),400);
     const other=await browser.newContext();try{await login(other,profiles[1].email);const {token:otherToken}=await (await other.request.get(base+'/api/auth/csrf')).json();assert.equal((await other.request.post(base+'/api/operations/products/profile/export?assetId='+assetId,{headers:{'x-csrf-token':otherToken},data:{type:'pdf'}})).status(),404);}finally{await other.close();}
     if(process.env.PKM_EXPORT_QA_DIR){fs.mkdirSync(process.env.PKM_EXPORT_QA_DIR,{recursive:true});fs.writeFileSync(path.join(process.env.PKM_EXPORT_QA_DIR,'synthetic-talent-profile.pdf'),await pdf.body());fs.writeFileSync(path.join(process.env.PKM_EXPORT_QA_DIR,'synthetic-talent-card.png'),pngBytes);fs.writeFileSync(path.join(process.env.PKM_EXPORT_QA_DIR,'synthetic-digital-talent-kit.zip'),z);}
     const history=await (await context.request.get(base+'/api/operations/integration')).json();assert.equal(history.receipts.length,3);assert.ok(history.receipts.every(r=>r.state==='recorded'));
     // Remove all extra permissions so WebKit begins with the same initial state.
     for(const id of photoIds)assert.equal((await context.request.post(base+'/api/operations/assets/'+id+'/rights',{headers:{'x-csrf-token':token},data:{granted:false,termsVersion:grantBody.termsVersion}})).status(),200);
     await page.reload();await page.locator('#asset').selectOption(String(assetId));
     console.log('PKM_EXPORT_QA_PASS PDF PNG ZIP checksum cross-account UI-download five synthetic images');
    }
    await page.locator('#assets .row').filter({hasText:'Synthetic portfolio'}).getByRole('button',{name:'ถอนสิทธิ์',exact:true}).click();await page.getByText('บันทึกสถานะทดสอบแล้ว').waitFor();
    assert.equal(await page.locator('#products a').count(),0);
    assert.equal((await context.request.get(base+'/api/operations/products/kit?assetId='+assetId)).status(),403);
    const {token:revokedToken}=await (await context.request.get(base+'/api/auth/csrf')).json();assert.equal((await context.request.post(base+'/api/operations/products/profile/export?assetId='+assetId,{headers:{'x-csrf-token':revokedToken},data:{type:'pdf'}})).status(),403);
    if(engine==='chromium'&&device==='desktop'){
     const history=await (await context.request.get(base+'/api/operations/integration')).json();assert.ok(history.receipts.every(r=>r.state==='rights-unavailable'));
     await page.locator('#depositYear').selectOption('2028');await page.locator('#depositFiles').setInputFiles({name:'synthetic-deposit.png',mimeType:'image/png',buffer:fixturePng(0)});
     await page.getByRole('button',{name:'ฝากผลงานทดสอบ'}).click();await page.getByText('ฝากผลงานแล้ว 1 ไฟล์ · รอตรวจ',{exact:true}).waitFor();
     await page.locator('#assets').getByText('synthetic-deposit.png',{exact:true}).waitFor();
     const data=await (await context.request.get(base+'/api/operations/workspace')).json();const deposit=data.assets.find(a=>a.name==='synthetic-deposit.png');assert.ok(deposit);assert.equal(deposit.review,'pending');assert.equal(deposit.ready,false);assert.equal(deposit.year,2028);
     const other=await browser.newContext();try{await login(other,profiles[1].email);const otherData=await (await other.request.get(base+'/api/operations/integration')).json();assert.equal(otherData.receipts.length,0);const otherWorkspace=await (await other.request.get(base+'/api/operations/workspace')).json();assert.ok(!otherWorkspace.assets.some(a=>a.id===deposit.id));}finally{await other.close();}
     const portal=await context.newPage();await portal.goto(base+'/member-portal.html');await portal.locator('#pkm-operations-entry').waitFor();assert.equal(await portal.locator('#pkm-operations-entry').getAttribute('href'),'/operations-workspace.html');await portal.close();
     // End-to-end: the exact deposited asset, not a seeded approved fixture.
     const item=page.locator('#assets .row').filter({hasText:'synthetic-deposit.png'});
     const route=base+'/api/operations/assets/'+deposit.id;
     const productUrl=base+'/api/operations/products/profile?assetId='+deposit.id;
     const {token:mt}=await (await context.request.get(base+'/api/auth/csrf')).json();
     assert.equal((await context.request.patch(route+'/review',{headers:{'x-csrf-token':mt},data:{status:'approved'}})).status(),403);
     assert.equal((await context.request.get(productUrl)).status(),403);
     await item.getByRole('button',{name:'ยืนยันสิทธิ์ทดสอบ 30 วัน'}).click();await page.getByText('บันทึกสถานะทดสอบแล้ว',{exact:true}).waitFor();
     const family=await browser.newContext({viewport});const owner=await browser.newContext({viewport});
     try{
      await login(family,'ops-guardian@example.invalid');
      const familyPage=await family.newPage();await familyPage.goto(base+'/operations-workspace.html');
      const familyItem=familyPage.locator('#assets .row').filter({hasText:'synthetic-deposit.png'});
      await familyItem.getByRole('button',{name:'ยืนยันสิทธิ์ทดสอบ 30 วัน'}).click();await familyPage.getByText('บันทึกสถานะทดสอบแล้ว',{exact:true}).waitFor();
      assert.equal((await family.request.get(productUrl)).status(),403);
      await login(owner,'ops-owner@example.invalid');
      assert.equal((await owner.request.get(base+'/api/operations/workspace')).status(),403);
      const {token:ot}=await (await owner.request.get(base+'/api/auth/csrf')).json();
      const setup=await owner.request.post(base+'/api/auth/mfa/setup',{headers:{'x-csrf-token':ot},data:{password}});assert.equal(setup.status(),200);
      const {secret}=await setup.json(),alphabet='ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
      let bits='';for(const char of secret)bits+=alphabet.indexOf(char).toString(2).padStart(5,'0');
      const key=Buffer.from((bits.match(/.{8}/g)||[]).map(x=>parseInt(x,2))),counter=Buffer.alloc(8);counter.writeBigUInt64BE(BigInt(Math.floor(Date.now()/30000)));
      const digest=crypto.createHmac('sha1',key).update(counter).digest(),offset=digest[digest.length-1]&15;
      const code=String((digest.readUInt32BE(offset)&0x7fffffff)%1000000).padStart(6,'0');
      assert.equal((await owner.request.post(base+'/api/auth/mfa/confirm-setup',{headers:{'x-csrf-token':ot},data:{code}})).status(),200);
      const ownerPortal=await owner.newPage();await ownerPortal.goto(base+'/admin.html');await ownerPortal.locator('#pkm-operations-entry').waitFor({state:'attached'});assert.equal(await ownerPortal.locator('#pkm-operations-entry').getAttribute('href'),'/operations-workspace.html');await ownerPortal.close();
      const op=await owner.newPage();assert.equal((await op.goto(base+'/operations-workspace.html')).status(),200);
      await op.getByText('Review Queue · คิวตรวจรับ',{exact:true}).waitFor();
      await op.locator('#reviewFilter').selectOption('pending');
      const row=op.locator('#assets .row').filter({hasText:'synthetic-deposit.png'});
      await row.getByRole('link',{name:'ดูภาพก่อนตรวจรับ'}).waitFor();
      const preview=await owner.request.get(route+'/image?review=1');assert.equal(preview.status(),200);assert.deepEqual(await preview.body(),fixturePng(0));
      assert.equal((await context.request.get(route+'/image?review=1')).status(),403);
      await row.getByRole('button',{name:'ผ่านการตรวจรับ'}).click();await op.getByText('บันทึกผลตรวจรับแล้ว',{exact:true}).waitFor();
      assert.equal(await row.isVisible(),false);
      await op.locator('#reviewFilter').selectOption('approved');await row.waitFor();
      const check=new Database(dbPath);try{for(const table of ['media','portfolio_media','photos']){const column=table==='media'?'id':'media_id';assert.equal(check.prepare('SELECT status FROM '+table+' WHERE '+column+'=?').get(deposit.id).status,'approved');}}finally{check.close();}
      await page.reload();await page.locator('#asset option[value="'+deposit.id+'"]').waitFor({state:'attached'});
      await page.locator('#asset').selectOption(String(deposit.id));assert.equal(await page.locator('#products a').count(),5);
      const file=await context.request.post(base+'/api/operations/products/profile/export?assetId='+deposit.id,{headers:{'x-csrf-token':mt},data:{type:'pdf'},timeout:120000});
      assert.equal(file.status(),200);assert.equal((await file.body()).subarray(0,5).toString(),'%PDF-');
      const receiptId=Number(file.headers()['x-pkm-export-receipt']);assert.ok(receiptId>0);
      let receipts=(await (await context.request.get(base+'/api/operations/integration')).json()).receipts;
      assert.equal(receipts.find(r=>r.id===receiptId).state,'recorded');
      assert.equal(receipts.find(r=>r.id===receiptId).sha256,crypto.createHash('sha256').update(await file.body()).digest('hex'));
      if(process.env.PKM_EXPORT_QA_DIR)fs.writeFileSync(path.join(process.env.PKM_EXPORT_QA_DIR,'v051-same-asset-profile.pdf'),await file.body());
      const withdrawal=familyPage.waitForResponse(r=>r.url()===route+'/rights'&&r.request().method()==='POST');await familyItem.getByRole('button',{name:'ถอนสิทธิ์',exact:true}).click();assert.equal((await withdrawal).status(),200);await familyPage.getByText('บันทึกสถานะทดสอบแล้ว',{exact:true}).waitFor();
      assert.equal((await context.request.get(productUrl)).status(),403);
      assert.equal((await owner.request.get(route+'/image?review=1')).status(),403);
      receipts=(await (await context.request.get(base+'/api/operations/integration')).json()).receipts;assert.equal(receipts.find(r=>r.id===receiptId).state,'rights-unavailable');
      console.log('PKM_V051_LIFECYCLE_PASS same asset upload guardian member owner MFA review preview export receipt withdrawal');
      // Promotion is a separate service scope from legacy per-asset product rights.
      const memberId=data.assets.find(a=>a.id===deposit.id)?(await (await context.request.get(base+'/api/auth/me')).json()).user.id:0;
      const rep=base+'/api/operations/representation',termsVersion='PKM-REPRESENTATION-TEST-V1';
      for(const ctx of [context,family]){const {token}=await (await ctx.request.get(base+'/api/auth/csrf')).json();const r=await ctx.request.post(rep+'/members/'+memberId+'/agreement',{headers:{'x-csrf-token':token},data:{scope:'media',granted:true,termsVersion}});assert.equal(r.status(),200);}
      const editorial=await owner.newPage(),editorErrors=[];editorial.on('pageerror',e=>editorErrors.push(e.message));assert.equal((await editorial.goto(base+'/representation-test.html')).status(),200);await editorial.locator('#editor').waitFor();
      await editorial.locator('#draftMember').selectOption(String(memberId));
      await editorial.locator('#draftTitle').fill('Synthetic media story');
      await editorial.locator('#draftBody').fill('Internal editorial draft');
      await editorial.locator('#draftPhotos input[value="'+deposit.id+'"]').check();
      await editorial.locator('#saveDraft').click();await editorial.getByText('บันทึกร่างแล้ว',{exact:true}).waitFor();
      const card=editorial.locator('#draftList article').filter({hasText:'Synthetic media story'});await card.getByRole('button',{name:'ดูตัวอย่าง',exact:true}).click();await editorial.locator('#draftPreview').getByText('Internal editorial draft',{exact:true}).waitFor();
      await card.getByRole('button',{name:'ตรวจรับร่าง',exact:true}).click();await editorial.getByText('ตรวจรับร่างภายในแล้ว',{exact:true}).waitFor();
      const draftId=Number(await card.getAttribute('data-draft-id'));
      const {token:mediaToken}=await (await owner.request.get(base+'/api/auth/csrf')).json();
      const plannedAt=new Date(Date.now()+86400000).toISOString();
      const plan=await owner.request.post(rep+'/drafts/'+draftId+'/schedule',{headers:{'x-csrf-token':mediaToken},data:{revision:2,plannedAt}});assert.equal(plan.status(),200);
      await editorial.reload();await editorial.locator('#calendar').getByText('วางแผนแล้ว',{exact:false}).waitFor();
      const responseEvent=editorial.waitForResponse(r=>r.url()===rep+'/drafts/'+draftId+'/package'&&r.request().method()==='POST',{timeout:90000});
      const downloadEvent=editorial.waitForEvent('download',{timeout:90000});downloadEvent.catch(()=>{});
      await card.getByRole('button',{name:'สร้างชุดสื่อ ZIP'}).click();
      const packageResponse=await responseEvent;assert.equal(packageResponse.status(),200,packageResponse.status()===200?'':await packageResponse.text());assert.ok(Number(packageResponse.headers()['x-pkm-media-receipt'])>0);
      const mediaDownload=await downloadEvent;
      const packageBytes=fs.readFileSync(await mediaDownload.path());assert.equal(packageBytes.readUInt32LE(0),0x04034b50);
      let off=0,mediaFiles={};while(packageBytes.readUInt32LE(off)===0x04034b50){const size=packageBytes.readUInt32LE(off+18),n=packageBytes.readUInt16LE(off+26),extra=packageBytes.readUInt16LE(off+28),name=packageBytes.subarray(off+30,off+30+n).toString();const start=off+30+n+extra;mediaFiles[name]=packageBytes.subarray(start,start+size);off=start+size;}
      assert.deepEqual(Object.keys(mediaFiles),['graphic-1.png','caption.txt','manifest.json']);assert.equal(mediaFiles['graphic-1.png'].readUInt32BE(16),1280);assert.equal(mediaFiles['graphic-1.png'].readUInt32BE(20),720);
      assert.match(mediaFiles['caption.txt'].toString(),/Internal editorial draft/);const mediaManifest=JSON.parse(mediaFiles['manifest.json']);for(const f of mediaManifest.files)assert.equal(crypto.createHash('sha256').update(mediaFiles[f.name]).digest('hex'),f.sha256);
      if(process.env.PKM_EXPORT_QA_DIR){fs.writeFileSync(path.join(process.env.PKM_EXPORT_QA_DIR,'v065-media-package.zip'),packageBytes);fs.writeFileSync(path.join(process.env.PKM_EXPORT_QA_DIR,'v065-media-graphic.png'),mediaFiles['graphic-1.png']);}
      const {token:ft}=await (await family.request.get(base+'/api/auth/csrf')).json();assert.equal((await family.request.post(rep+'/members/'+memberId+'/agreement',{headers:{'x-csrf-token':ft},data:{scope:'media',granted:false,termsVersion}})).status(),200);
      assert.equal((await owner.request.post(rep+'/drafts/'+draftId+'/package',{headers:{'x-csrf-token':mediaToken},data:{revision:2}})).status(),409);
      assert.equal((await (await owner.request.get(rep+'/calendar')).json()).entries.find(e=>e.draftId===draftId).state,'needs-review');
      console.log('PKM_V065_PRODUCTION_PASS package PNG caption SHA256 calendar invalidation');
      const sz=await editorial.evaluate(()=>({width:document.documentElement.clientWidth,scroll:document.documentElement.scrollWidth}));assert.ok(sz.scroll<=sz.width+2,JSON.stringify(sz));assert.deepEqual(editorErrors,[]);
      await editorial.close();console.log('PKM_V064_MEDIA_PASS same deposited asset, service scope, editorial draft, preview and review');

     }finally{await family.close();await owner.close();}
     console.log('PKM_V05_INTEGRATION_PASS basic deposit receipts revocation upgrade interest portal entry');
    }
    const size=await page.evaluate(()=>({width:document.documentElement.clientWidth,scroll:document.documentElement.scrollWidth}));assert.ok(size.scroll<=size.width+2,JSON.stringify(size));assert.deepEqual(errors,[]);
    console.log('PKM_OPERATIONS_BROWSER_PASS '+engine+' '+device+' '+viewport.width+'x'+viewport.height);
    await context.close();
   }finally{await browser.close();}
  }
 }finally{if(child&&child.exitCode===null&&child.signalCode===null){const exited=once(child,'exit');child.kill();await exited;}fs.rmSync(dir,{recursive:true,force:true});}
}
main().catch(e=>{console.error(e);process.exitCode=1;});

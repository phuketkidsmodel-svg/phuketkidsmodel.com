// PKM T-020 / V0.3 preflight — place in tests/ alongside talent-card.test.js.
// Synthetic accounts only. Never run against an existing database or external host.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const net = require('node:net');
const crypto = require('node:crypto');
const { spawn } = require('node:child_process');
const { once } = require('node:events');
const Database = require('better-sqlite3');
const bcrypt = require('bcryptjs');
const { createMockDatabase, profiles } = require('../scripts/talent-card-mock-db');

async function portNumber() {
  const s = net.createServer();
  await new Promise((resolve, reject) => { s.once('error', reject); s.listen(0,'127.0.0.1',resolve); });
  const port = s.address().port;
  await new Promise(resolve => s.close(resolve));
  return port;
}
async function client(base,email,password) {
  const initial = await fetch(base+'/api/auth/csrf');
  assert.equal(initial.status,200);
  const cookie = initial.headers.get('set-cookie').split(';')[0];
  const {token} = await initial.json();
  const login = await fetch(base+'/api/auth/login',{method:'POST',headers:{cookie,'content-type':'application/json','x-csrf-token':token},body:JSON.stringify({email,password})});
  assert.equal(login.status,200);
  let session = login.headers.get('set-cookie').split(';')[0];
  let csrf = await (await fetch(base+'/api/auth/csrf',{headers:{cookie:session}})).json();
  return async (route,method='GET',body,csrfToken=csrf.token)=>{
    const response=await fetch(base+route,{method,headers:{cookie:session,...(method!=='GET'?{'content-type':'application/json','x-csrf-token':csrfToken}:{})},...(body===undefined?{}:{body:JSON.stringify(body)})});
    const rotated=response.headers.get('set-cookie')?.split(';')[0];if(rotated&&rotated!==session){session=rotated;csrf=await (await fetch(base+'/api/auth/csrf',{headers:{cookie:session}})).json();}
    return response;
  };
}

test('Operations preflight: actual PKM routes, isolated synthetic records', {timeout:30000}, async t=>{
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'pkm-operations-test-'));
  const dbPath=path.join(dir,'mock.sqlite'); const uploads=path.join(dir,'uploads');
  fs.mkdirSync(uploads,{mode:0o700});
  let child;
  t.after(async()=>{if(child && child.exitCode===null && child.signalCode===null){const exited=once(child,'exit');child.kill();await exited;}fs.rmSync(dir,{recursive:true,force:true});});
  const password=crypto.randomBytes(24).toString('hex');
  createMockDatabase(dbPath,password);
  const db=new Database(dbPath);
  let memberA,memberB,mediaId,photoId;
  try {
    const hash=bcrypt.hashSync(password,10);
    const insert=db.prepare("INSERT INTO users (member_uuid,email,password_hash,role,access_role,display_name,active,approval_status) VALUES (?,?,?,?,?,?,1,'approved')");
    const guardian=Number(insert.run('PKM-MOCK-GUARDIAN-OPS','guardian-ops@example.invalid',hash,'guardian','guardian','Mock Guardian').lastInsertRowid);
    insert.run('PKM-MOCK-OWNER-OPS','owner-ops@example.invalid',hash,'admin','owner','Mock Owner');
    memberA=db.prepare('SELECT id,member_uuid FROM users WHERE email=?').get(profiles[0].email);
    memberB=db.prepare('SELECT id FROM users WHERE email=?').get(profiles[1].email);
    db.prepare("INSERT INTO guardian_profiles (user_id,verification_status,verified_at) VALUES (?,'verified',CURRENT_TIMESTAMP)").run(guardian);
    db.prepare("INSERT INTO guardian_relationships (member_user_id,guardian_user_id,status,verified_at) VALUES (?,?,'verified',CURRENT_TIMESTAMP)").run(memberA.id,guardian);
    const rel='synthetic-fixture.txt';const fixture='Synthetic PKM file; no personal data.';
    fs.writeFileSync(path.join(uploads,rel),fixture);
    mediaId=Number(db.prepare("INSERT INTO media (user_id,kind,original_name,stored_name,mime_type,size_bytes,status,stored_relative_path,folder,portfolio_year) VALUES (?,'document',?,?,'text/plain',?,'pending',?,'documents',2027)").run(memberA.id,rel,rel,Buffer.byteLength(fixture),rel).lastInsertRowid);
    const png=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aD1sAAAAASUVORK5CYII=','base64');fs.writeFileSync(path.join(uploads,'synthetic.png'),png);
    photoId=Number(db.prepare("INSERT INTO media (user_id,kind,original_name,stored_name,mime_type,size_bytes,status,stored_relative_path,folder,portfolio_year) VALUES (?,'photo','Synthetic additional photo','synthetic.png','image/png',?,'pending','synthetic.png','photos',2027)").run(memberA.id,png.length).lastInsertRowid);
  }finally{db.close();}
  const port=await portNumber(),base=`http://127.0.0.1:${port}`;
  // Existing prototype guard rejects real/default database and upload paths.
  child=spawn(process.execPath,['server.js'],{cwd:path.resolve(__dirname,'..'),env:{...process.env,NODE_ENV:'test',PKM_TALENT_CARD_PROTOTYPE:'1',PKM_OPERATIONS_INTERNAL:'1',PKM_ONBOARDING_INTERNAL:'1',PKM_REPRESENTATION_INTERNAL:'1',PKM_SESSION_STORE:'sqlite',DATABASE_PATH:dbPath,UPLOAD_DIR:uploads,PORT:String(port),SITE_URL:base,TRUST_PROXY:'0',SESSION_SECRET:crypto.randomBytes(32).toString('hex'),MFA_ENCRYPTION_KEY:crypto.randomBytes(32).toString('hex'),STRIPE_SECRET_KEY:'',STRIPE_WEBHOOK_SECRET:''},stdio:'ignore'});
  let ready=false;for(let i=0;i<100;i++){if(child.exitCode!==null)break;try{if((await fetch(base+'/api/auth/csrf')).ok){ready=true;break;}}catch{}await new Promise(r=>setTimeout(r,50));}assert.ok(ready,'isolated server starts');
  const a=await client(base,profiles[0].email,password),b=await client(base,profiles[1].email,password),g=await client(base,'guardian-ops@example.invalid',password),owner=await client(base,'owner-ops@example.invalid',password);
  await t.test('anonymous, wrong role and owner without MFA cannot read restricted endpoints',async()=>{
    assert.equal((await fetch(base+'/api/profile')).status,401);
    assert.equal((await a('/api/admin/dashboard')).status,403);
    assert.equal((await g('/api/profile')).status,403);
    assert.equal((await owner('/api/admin/dashboard')).status,403);
  });
  await t.test('member profile and annual portfolio are scoped to session',async()=>{
    const pa=await (await a('/api/profile')).json(),pb=await (await b('/api/profile')).json();
    assert.equal(pa.profile.user_id,memberA.id);assert.equal(pb.profile.user_id,memberB.id);
    const response=await a('/api/profile/portfolio-versions','POST',{year:2027});assert.equal(response.status,201);const v=await response.json();
    assert.equal((await b('/api/profile/portfolio-versions/'+v.id+'/submit','POST',{})).status,404);
    assert.equal((await a('/api/profile/portfolio-versions/'+v.id+'/submit','POST',{},'invalid')).status,403);
    assert.equal((await a('/api/profile/portfolio-versions/'+v.id+'/submit','POST',{})).status,200);
    const hb=await (await b('/api/profile/hierarchy')).json();assert.ok(!hb.portfolioVersions.some(p=>p.id===v.id));
    assert.equal((await g('/api/guardian/members/'+memberB.id+'/portfolios')).status,404);
    assert.equal((await g('/api/guardian/members/'+memberA.id+'/portfolios/'+v.id+'/decision','POST',{decision:'approved'})).status,200);
  });
  await t.test('media download link stays scoped to its account',async()=>{
    assert.equal((await b('/api/media/'+mediaId+'/download-url','POST',{})).status,403);
    const r=await a('/api/media/'+mediaId+'/download-url','POST',{});assert.equal(r.status,200);const {url}=await r.json();
    assert.ok(url.startsWith('/api/media/'));assert.equal((await a(url)).status,200);assert.equal((await b(url)).status,403);
  });
  await t.test('consent withdrawal stays scoped; public visibility reset',async()=>{
    const expiresAt=new Date(Date.now()+7*86400000).toISOString();
    const r=await a('/api/profile/consents','POST',{consentType:'public_profile',granted:true,expiresAt});assert.equal(r.status,201);const {id}=await r.json();
    assert.equal((await b('/api/consents/'+id+'/withdraw','POST',{})).status,404);
    assert.equal((await a('/api/consents/'+id+'/withdraw','POST',{})).status,200);
    const data=await (await a('/api/profile')).json();assert.equal(data.profile.profile_visible,0);assert.equal(data.profile.portfolio_visible,0);assert.equal(data.profile.consent_status,'withdrawn');
  });
  await t.test('basic membership upgrade interest is scoped and never creates billing or entitlement',async()=>{
    const route='/api/operations/integration';
    const initial=await (await a(route)).json();assert.equal(initial.summary.accountType,'basic');assert.equal(initial.summary.depositAllowed,true);assert.equal(initial.summary.commercialExportAllowed,false);assert.equal(initial.paymentEnabled,false);
    assert.equal((await g('/api/operations/upgrade-interest','POST',{plan:'Premier'})).status,403);
    assert.equal((await a('/api/operations/upgrade-interest','POST',{plan:'Premier',amount:1})).status,400);
    assert.equal((await a('/api/operations/upgrade-interest','POST',{plan:'Premier'},'invalid')).status,403);
    assert.equal((await a('/api/operations/upgrade-interest','POST',{plan:'Premier'})).status,200);
    assert.equal((await (await a(route)).json()).summary.upgradeInterest.plan,'Premier');
    assert.equal((await (await b(route)).json()).summary.upgradeInterest,null);
    assert.equal((await a('/api/operations/upgrade-interest','POST',{plan:null})).status,200);
    assert.equal((await (await a(route)).json()).summary.upgradeInterest,null);
    const check=new Database(dbPath);try{assert.equal(check.prepare('SELECT COUNT(*) n FROM memberships').get().n,0);assert.equal(check.prepare('SELECT COUNT(*) n FROM payments').get().n,0);}finally{check.close();}
  });
  await t.test('operations API, asset rights, five live products and revocation',async()=>{
    const api='/api/operations/', rights=api+'assets/'+mediaId+'/rights';
    assert.equal((await fetch(base+api+'workspace')).status,401);
    assert.equal((await owner(api+'workspace')).status,403);
    assert.equal((await a('/operations-workspace.html')).status,200);
    assert.equal((await a(api+'workspace')).status,200);
    assert.ok(!(await (await b(api+'workspace')).json()).assets.some(x=>x.id===mediaId));
    const url=key=>api+'products/'+key+'?assetId='+mediaId;
    assert.equal((await a(url('profile'))).status,403);
    assert.equal((await b(url('profile'))).status,404);
    const expiry=new Date(Date.now()+86400000).toISOString();
    const decision={granted:true,expiresAt:expiry,termsVersion:'PKM-INTERNAL-PILOT-V1'};
    assert.equal((await b(rights,'POST',decision)).status,404);
    assert.equal((await a(rights,'POST',decision,'invalid')).status,403);
    assert.equal((await a(rights,'POST',{...decision,expiresAt:'2000-01-01'})).status,400);
    assert.equal((await a(rights,'POST',decision)).status,200);
    assert.equal((await a(url('profile'))).status,403);
    assert.equal((await g(rights,'POST',decision)).status,200);
    assert.equal((await a(url('profile'))).status,403);
    // Approve via the actual MFA-protected Owner API, not via a direct SQL update.
    const setup=await owner('/api/auth/mfa/setup','POST',{password});assert.equal(setup.status,200);
    const {secret}=await setup.json();const alphabet='ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
    let bits='';for(const char of secret)bits+=alphabet.indexOf(char).toString(2).padStart(5,'0');
    const key=Buffer.from((bits.match(/.{8}/g)||[]).map(x=>parseInt(x,2)));
    const counter=Buffer.alloc(8);counter.writeBigUInt64BE(BigInt(Math.floor(Date.now()/30000)));
    const digest=crypto.createHmac('sha1',key).update(counter).digest(),offset=digest[digest.length-1]&15;
    const code=String((digest.readUInt32BE(offset)&0x7fffffff)%1000000).padStart(6,'0');
    assert.equal((await owner('/api/auth/mfa/confirm-setup','POST',{code})).status,200);
    const overview=await owner(api+'workspace');assert.equal(overview.status,200);assert.ok((await overview.json()).metrics.members>=2);
    assert.equal((await owner(rights,'POST',decision)).status,404);
    assert.equal((await owner('/api/admin/media/'+mediaId,'PATCH',{status:'approved'})).status,200);
    assert.equal((await a(api+'assets/'+photoId+'/review','PATCH',{status:'approved'})).status,403);
    assert.equal((await owner(api+'assets/'+photoId+'/review','PATCH',{status:'published'})).status,400);
    assert.equal((await owner(api+'assets/'+photoId+'/review','PATCH',{status:'approved'},'invalid')).status,403);
    assert.equal((await owner(api+'assets/'+photoId+'/review','PATCH',{status:'approved'})).status,200);
    for(const key of ['profile','card','comp-card','portfolio','kit']){
      const r=await a(url(key));assert.equal(r.status,200);assert.match(r.headers.get('cache-control'),/no-store/);assert.match(await r.text(),/ข้อมูลสมมติ/);
    }
    const photoRights=api+'assets/'+photoId+'/rights',imageUrl=api+'assets/'+photoId+'/image';
    assert.ok(!(await (await a(url('kit'))).text()).includes('Synthetic additional photo'));
    assert.equal((await a(photoRights,'POST',decision)).status,200);assert.equal((await g(photoRights,'POST',decision)).status,200);
    assert.match(await (await a(url('kit'))).text(),/Synthetic additional photo/);
    assert.equal((await a(imageUrl)).status,200);assert.equal((await b(imageUrl)).status,404);
    assert.equal((await g(photoRights,'POST',{granted:false,termsVersion:decision.termsVersion})).status,200);
    assert.ok(!(await (await a(url('kit'))).text()).includes('Synthetic additional photo'));
    assert.equal((await a(imageUrl)).status,403);
    assert.equal((await a(url('profile')+'&lang=xx')).status,400);
    assert.match(await (await a(url('profile')+'&lang=en')).text(),/SYNTHETIC DATA/);
    assert.equal((await a(api+'products/profile/export?assetId='+mediaId,'POST',{type:'pdf'})).status,503);
    assert.equal((await a(url('unknown'))).status,404);
    assert.equal((await a(rights,'POST',{granted:false,termsVersion:decision.termsVersion})).status,200);
    assert.equal((await a(url('kit'))).status,403);
    assert.equal((await g(url('kit'))).status,403);
    assert.equal((await a(rights,'POST',decision)).status,200);
    const expDb=new Database(dbPath);
    try{expDb.prepare("UPDATE operations_asset_rights SET expires_at='2000-01-01' WHERE media_id=? AND actor_id=?").run(mediaId,memberA.id);}finally{expDb.close();}
    assert.equal((await a(url('card'))).status,403);
  });
  await t.test('member journey uses existing records and never grades talent',async()=>{
    const url='/api/operations/journey';
    assert.equal((await fetch(base+url)).status,401);
    assert.equal((await g(url)).status,403);
    assert.equal((await owner(url)).status,403);
    const before=await (await b(url)).json();
    assert.equal((await a(url,'PATCH',{primaryTalent:'Synthetic guitar',summary:'Synthetic journey',userId:memberB.id})).status,400);
    assert.equal((await a(url,'PATCH',{primaryTalent:'Synthetic guitar',summary:'Synthetic journey'},'invalid')).status,403);
    assert.equal((await a(url,'PATCH',{primaryTalent:'Synthetic guitar',summary:'Synthetic journey'})).status,200);
    assert.equal((await a(url+'/skills','POST',{name:'Synthetic test skill'})).status,201);
    assert.equal((await a(url+'/skills','POST',{name:'Synthetic test skill'})).status,409);
    const after=await (await a(url)).json();
    assert.equal(after.profile.primaryTalent,'Synthetic guitar');
    assert.ok(after.skills.some(s=>s.talent_name==='Synthetic test skill'&&s.verified===0));
    assert.ok(after.events.some(e=>e.kind==='skill'&&e.title==='Synthetic test skill'));
    assert.equal(after.readiness.percent,Math.round(after.readiness.checks.filter(c=>c.complete).length*100/6));
    assert.equal(after.readiness.checks.length,6);
    assert.deepEqual(await (await b(url)).json(),before);
    const check=new Database(dbPath);try{assert.equal(check.prepare('SELECT profile_visible FROM member_profiles WHERE user_id=?').get(memberA.id).profile_visible,0);}finally{check.close();}
  });
  await t.test('synthetic onboarding: guardian first, single-use invite, verification and owner approval',async()=>{
    const route='/api/operations/onboarding';
    const fresh=async()=>{const r=await fetch(base+'/api/auth/csrf'),cookie=r.headers.get('set-cookie').split(';')[0],{token}=await r.json();return (url,body,csrf=token)=>fetch(base+url,{method:'POST',headers:{cookie,'content-type':'application/json','x-csrf-token':csrf},body:JSON.stringify(body)});};
    const anon=await fresh();
    const gBody={role:'guardian',email:'new-guardian@example.invalid',displayName:'Mock New Guardian',password,testAgreement:true};
    assert.equal((await fetch(base+'/onboarding-test.html')).status,200);
    assert.equal((await anon(route+'/register',{...gBody,email:'real@example.com'})).status,400);
    assert.equal((await anon(route+'/register',gBody,'invalid')).status,403);
    const gr=await anon(route+'/register',gBody);assert.equal(gr.status,201);const newG=await gr.json();
    assert.equal((await owner('/api/admin/members/'+newG.id+'/approval','PATCH',{status:'approved'})).status,409);
    assert.equal((await owner(route+'/queue/'+newG.id,'PATCH',{status:'approved'})).status,409);
    assert.equal((await anon('/api/auth/login',{email:gBody.email,password})).status,401);
    assert.equal((await anon(route+'/verify',{token:newG.testVerificationToken})).status,200);
    assert.equal((await anon(route+'/verify',{token:newG.testVerificationToken})).status,400);
    assert.equal((await anon('/api/auth/login',{email:gBody.email,password})).status,401);
    assert.equal((await owner(route+'/queue/'+newG.id,'PATCH',{status:'approved'})).status,200);
    const newGuardian=await client(base,gBody.email,password);
    assert.equal((await a(route+'/invite','POST',{})).status,403);
    const inviteResponse=await newGuardian(route+'/invite','POST',{});assert.equal(inviteResponse.status,201);const {testInvite}=await inviteResponse.json();
    const member={role:'member',email:'new-member@example.invalid',displayName:'Mock New Member',password,testAgreement:true,invite:testInvite};
    const mr=await anon(route+'/register',member);assert.equal(mr.status,201);const newM=await mr.json();
    assert.equal((await anon(route+'/register',{...member,email:'replay-member@example.invalid'})).status,409);
    assert.equal((await owner(route+'/queue/'+newM.id,'PATCH',{status:'approved'})).status,409);
    assert.equal((await anon(route+'/verify',{token:newM.testVerificationToken})).status,200);
    assert.equal((await owner(route+'/queue/'+newM.id,'PATCH',{status:'approved'})).status,200);
    const newMember=await client(base,member.email,password);
    const j=await (await newMember('/api/operations/journey')).json();assert.equal(j.readiness.percent,17);assert.equal(j.skills.length,0);
    assert.equal((await newMember(route+'/queue')).status,403);
    const d=await (await newMember('/api/operations/integration')).json();assert.equal(d.summary.accountType,'basic');assert.equal(d.paymentEnabled,false);
    const p=await (await newMember('/api/profile')).json();assert.equal(p.profile.profile_visible,0);assert.equal(p.profile.portfolio_visible,0);
    const family=await (await newGuardian('/api/guardian/members')).json();assert.ok(JSON.stringify(family).includes('Mock New Member'));
    const check=new Database(dbPath);try{assert.equal(check.prepare('SELECT COUNT(*) n FROM memberships').get().n,0);assert.equal(check.prepare('SELECT COUNT(*) n FROM payments').get().n,0);assert.notEqual(check.prepare('SELECT email_token_hash FROM operations_onboarding WHERE user_id=?').get(newM.id).email_token_hash,newM.testVerificationToken);}finally{check.close();}
  });
  await t.test('representation: one service agreement enables reviewed images for agency and media independently',async()=>{
    const route='/api/operations/representation';
    const check=new Database(dbPath);
    let agencyId;
    try{
      agencyId=Number(check.prepare("INSERT INTO users(member_uuid,email,password_hash,role,access_role,display_name,active,approval_status) VALUES (?,?,?,'member','verified_employer','Mock Agency',1,'approved')").run('PKM-MOCK-REP-AGENCY','rep-agency@example.invalid',bcrypt.hashSync(password,10)).lastInsertRowid);
      check.prepare("INSERT INTO employer_accounts(user_id,organization,contact_email,status,verified_at) VALUES (?,'Mock Agency','rep-agency@example.invalid','verified',CURRENT_TIMESTAMP)").run(agencyId);
    }finally{check.close();}
    const agency=await client(base,'rep-agency@example.invalid',password);
    const agreement=scope=>({scope,granted:true,termsVersion:'PKM-REPRESENTATION-TEST-V1'});
    const endpoint=route+'/members/'+memberA.id+'/agreement';
    const directory=async()=> (await (await agency(route+'/directory')).json()).candidates;
    assert.equal((await a(route+'/directory')).status,403);
    assert.equal((await agency(route+'/media-queue')).status,403);
    assert.equal((await agency('/representation-test.html')).status,200);
    assert.equal((await directory()).length,0);
    assert.equal((await b(endpoint,'POST',agreement('agency'))).status,404);
    assert.equal((await a(endpoint,'POST',agreement('agency'),'invalid')).status,403);
    assert.equal((await a(endpoint,'POST',agreement('agency'))).status,200);
    assert.equal((await directory()).length,0);
    assert.equal((await g(endpoint,'POST',agreement('agency'))).status,200);
    let rows=await directory();assert.equal(rows.length,1);assert.ok(rows[0].photos.some(m=>m.id===photoId));assert.ok(!JSON.stringify(rows).includes('@example.invalid'));
    assert.equal((await agency(route+'/photo/'+photoId+'?scope=agency')).status,200);
    assert.equal((await agency(route+'/photo/'+photoId+'?scope=media')).status,403);
    assert.equal((await (await owner(route+'/media-queue')).json()).candidates.length,0);
    assert.equal((await a(endpoint,'POST',agreement('media'))).status,200);
    assert.equal((await g(endpoint,'POST',agreement('media'))).status,200);
    assert.equal((await (await owner(route+'/media-queue')).json()).candidates.length,1);
    assert.equal((await agency(route+'/requests','POST',{memberId:memberA.id,message:'Mock casting enquiry'})).status,201);
    assert.equal((await (await owner(route+'/requests')).json()).requests.length,1);
    assert.equal((await g(route+'/assets/'+photoId+'/exclusion','POST',{scope:'agency',excluded:true})).status,200);
    assert.equal((await agency(route+'/photo/'+photoId+'?scope=agency')).status,404);
    assert.equal((await owner(route+'/photo/'+photoId+'?scope=media')).status,200);
    assert.equal((await g(route+'/assets/'+photoId+'/exclusion','POST',{scope:'agency',excluded:false})).status,200);
    assert.equal((await g(endpoint,'POST',{...agreement('agency'),granted:false})).status,200);
    assert.equal((await directory()).length,0);
    assert.equal((await agency(route+'/requests','POST',{memberId:memberA.id,message:'Mock follow up'})).status,404);
    assert.equal((await (await owner(route+'/media-queue')).json()).candidates.length,1);
    const finalDb=new Database(dbPath);try{assert.equal(finalDb.prepare('SELECT profile_visible FROM member_profiles WHERE user_id=?').get(memberA.id).profile_visible,0);}finally{finalDb.close();}
  });
  await t.test('PKM Media draft lifecycle uses reviewed photos and service scope, not per-file grants',async()=>{
    const route='/api/operations/representation',endpoint=route+'/members/'+memberA.id+'/agreement';
    const draft={memberId:memberA.id,format:'spotlight',channel:'facebook',title:'Mock talent spotlight',body:'Synthetic editorial story',assetIds:[photoId]};
    const agency=await client(base,'rep-agency@example.invalid',password);
    assert.equal((await agency(route+'/drafts')).status,403);
    assert.equal((await a(route+'/drafts','POST',draft)).status,403);
    assert.equal((await owner(route+'/drafts','POST',draft,'invalid')).status,403);
    assert.equal((await owner(route+'/drafts','POST',{...draft,assetIds:[mediaId]})).status,409);
    const created=await owner(route+'/drafts','POST',draft);assert.equal(created.status,201);const d=await created.json();assert.equal(d.status,'draft');assert.equal(d.revision,1);
    assert.equal((await owner(route+'/drafts/'+d.id+'/preview')).status,200);
    assert.equal((await owner(route+'/drafts/'+d.id+'/review','POST',{revision:1,status:'published'})).status,400);
    const plannedAt=new Date(Date.now()+86400000).toISOString(),plan=route+'/drafts/'+d.id+'/schedule';
    assert.equal((await owner(plan,'POST',{revision:1,plannedAt})).status,409);
    const ready=await owner(route+'/drafts/'+d.id+'/review','POST',{revision:1,status:'ready'});assert.equal(ready.status,200);assert.equal((await ready.json()).effectiveStatus,'ready');
    assert.equal((await agency(plan,'POST',{revision:2,plannedAt})).status,403);
    assert.equal((await owner(plan,'POST',{revision:2,plannedAt},'invalid')).status,403);
    assert.equal((await owner(plan,'POST',{revision:2,plannedAt})).status,200);
    assert.equal((await (await owner(route+'/calendar')).json()).entries.find(e=>e.draftId===d.id).state,'planned');
    assert.equal((await owner(route+'/drafts/'+d.id+'/package','POST',{revision:2})).status,503);
    assert.equal((await owner(route+'/drafts/'+d.id,'PATCH',{...draft,revision:1})).status,409);
    const revised=await owner(route+'/drafts/'+d.id,'PATCH',{...draft,title:'Mock edited story',revision:2});assert.equal(revised.status,200);assert.equal((await revised.json()).status,'draft');
    assert.equal((await (await owner(route+'/calendar')).json()).entries.find(e=>e.draftId===d.id).state,'needs-review');
    assert.equal((await g(route+'/assets/'+photoId+'/exclusion','POST',{scope:'media',excluded:true})).status,200);
    assert.equal((await owner(route+'/drafts/'+d.id+'/preview')).status,404);
    assert.equal((await owner(route+'/drafts/'+d.id+'/review','POST',{revision:3,status:'ready'})).status,409);
    const blocked=(await (await owner(route+'/drafts')).json()).drafts.find(x=>x.id===d.id);assert.equal(blocked.effectiveStatus,'rights-unavailable');assert.equal(blocked.photos.length,0);
    assert.equal((await g(route+'/assets/'+photoId+'/exclusion','POST',{scope:'media',excluded:false})).status,200);
    assert.equal((await owner(route+'/drafts/'+d.id+'/review','POST',{revision:3,status:'ready'})).status,200);
    assert.equal((await g(endpoint,'POST',{scope:'media',granted:false,termsVersion:'PKM-REPRESENTATION-TEST-V1'})).status,200);
    assert.equal((await owner(route+'/drafts/'+d.id+'/preview')).status,404);
    assert.equal((await owner(route+'/drafts/'+d.id+'/review','POST',{revision:4,status:'archived'})).status,200);
    assert.equal((await owner(plan,'DELETE')).status,200);
    assert.equal((await (await owner(route+'/calendar')).json()).entries.length,0);
    assert.equal((await owner(route+'/drafts/'+d.id+'/preview')).status,404);
  });
  await t.test('registration and payment remain disabled',async()=>{
    assert.equal((await a('/api/auth/register','POST',{})).status,503);
    assert.equal((await a('/api/payments/checkout','POST',{})).status,503);
  });
});
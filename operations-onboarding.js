'use strict';
// Synthetic-only onboarding. No external email, no real identity claims, no payment.
const crypto=require('node:crypto'),bcrypt=require('bcryptjs'),path=require('node:path');
const hash=s=>crypto.createHash('sha256').update(s).digest('hex');
const token=()=>crypto.randomBytes(32).toString('hex');
const validToken=s=>typeof s==='string'&&/^[a-f0-9]{64}$/.test(s);
const mockEmail=s=>typeof s==='string'&&s.length<=120&&/^[a-z0-9][a-z0-9._+-]*@example\.invalid$/.test(s);
function installOnboarding({app,db,requireAuth,requireRole,authRateLimit,audit,publicRoot}){
 db.exec(`CREATE TABLE IF NOT EXISTS operations_onboarding(
 user_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
 guardian_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
 email_token_hash TEXT NOT NULL UNIQUE,expires_at INTEGER NOT NULL,
 email_verified_at TEXT, reviewed_at TEXT,reviewed_by INTEGER REFERENCES users(id) ON DELETE SET NULL);
 CREATE TABLE IF NOT EXISTS operations_guardian_invites(
 token_hash TEXT PRIMARY KEY,guardian_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 expires_at INTEGER NOT NULL,used_at TEXT);`);
 const base='/api/operations/onboarding';
 const synthetic=id=>Boolean(db.prepare("SELECT 1 FROM users WHERE id=? AND active=1 AND approval_status='approved' AND member_uuid LIKE 'PKM-MOCK-%' AND email LIKE '%@example.invalid'").get(id));
 const mockOnly=(req,res,next)=>synthetic(req.authUser.id)?next():res.status(403).json({error:'Synthetic accounts only'});
 const owner=[requireAuth,requireRole('super_admin'),mockOnly];
 const guardian=[requireAuth,requireRole('guardian'),mockOnly];
 const safe=res=>res.set({'Cache-Control':'private, no-store','X-Robots-Tag':'noindex, nofollow, noarchive','Referrer-Policy':'no-referrer'});
 const eligibleGuardian=id=>synthetic(id)&&Boolean(db.prepare("SELECT 1 FROM guardian_profiles WHERE user_id=? AND verification_status='verified' AND verified_at IS NOT NULL").get(id));
 app.get('/onboarding-test.html',(req,res)=>{safe(res);res.sendFile(path.join(publicRoot,'onboarding-test.html'));});
 app.post(base+'/register',authRateLimit(10,15*60*1000),async(req,res)=>{
  if(req.session.user)return res.status(409).json({error:'Sign out before creating a test account'});
  const b=req.body||{},role=b.role,email=typeof b.email==='string'?b.email.trim().toLowerCase():'',name=typeof b.displayName==='string'?b.displayName.trim():'';
  const allowed=role==='member'?['role','email','displayName','password','invite','testAgreement']:['role','email','displayName','password','testAgreement'];
  if(!['guardian','member'].includes(role)||Object.keys(b).some(k=>!allowed.includes(k))||!mockEmail(email)||!/^Mock [A-Za-z0-9 -]{1,60}$/.test(name)||typeof b.password!=='string'||b.password.length<12||Buffer.byteLength(b.password,'utf8')>72||b.testAgreement!==true||(role==='member'&&!validToken(b.invite)))return res.status(400).json({error:'Synthetic fields and explicit test agreement required'});
  const passwordHash=await bcrypt.hash(b.password,12),verification=token();
  const result=db.transaction(()=>{
   if(db.prepare('SELECT 1 FROM users WHERE email=?').get(email))return null;
   let g=null;
   if(role==='member'){
    const invite=db.prepare('SELECT * FROM operations_guardian_invites WHERE token_hash=? AND used_at IS NULL AND expires_at>?').get(hash(b.invite),Date.now());
    if(!invite||!eligibleGuardian(invite.guardian_id))return null;
    g=invite.guardian_id;
    db.prepare('UPDATE operations_guardian_invites SET used_at=CURRENT_TIMESTAMP WHERE token_hash=?').run(hash(b.invite));
   }
   const u=db.prepare("INSERT INTO users(member_uuid,email,password_hash,role,access_role,display_name,active,approval_status) VALUES (?,?,?,?,?,?,0,'pending')").run('PKM-MOCK-'+crypto.randomBytes(12).toString('hex').toUpperCase(),email,passwordHash,role,role,name);
   const id=Number(u.lastInsertRowid);
   db.prepare('INSERT INTO operations_onboarding(user_id,guardian_id,email_token_hash,expires_at) VALUES (?,?,?,?)').run(id,g,hash(verification),Date.now()+15*60*1000);
   if(role==='guardian')db.prepare("INSERT INTO guardian_profiles(user_id,verification_status) VALUES (?,'pending')").run(id);
   else {
    db.prepare('INSERT INTO member_profiles(user_id,guardian_user_id) VALUES (?,?)').run(id,g);
    db.prepare("INSERT INTO guardian_relationships(member_user_id,guardian_user_id,relationship_type,status) VALUES (?,?,'test-guardian','pending')").run(id,g);
   }
   audit(req,'operations.onboarding.register','user',id,{scope:'synthetic-test'});return id;
  })();
  if(!result)return res.status(409).json({error:'Test application could not be created'});
  // Local test delivery only. The token is intentionally returned to simulate an inbox.
  safe(res);res.status(201).json({mode:'synthetic-test-only',id:result,state:'email-pending',testVerificationToken:verification});
 });
 app.post(base+'/verify',authRateLimit(20,15*60*1000),(req,res)=>{
  if(req.session.user||!validToken(req.body?.token)||Object.keys(req.body||{}).length!==1)return res.status(400).json({error:'Invalid test verification'});
  const result=db.transaction(()=>{
   const r=db.prepare(`SELECT o.user_id FROM operations_onboarding o JOIN users u ON u.id=o.user_id WHERE o.email_token_hash=? AND o.email_verified_at IS NULL AND o.expires_at>? AND u.active=0 AND u.approval_status='pending' AND u.email LIKE '%@example.invalid'`).get(hash(req.body.token),Date.now());
   if(!r)return false;
   db.prepare('UPDATE operations_onboarding SET email_verified_at=CURRENT_TIMESTAMP WHERE user_id=?').run(r.user_id);audit(req,'operations.onboarding.verify','user',r.user_id,{scope:'synthetic-test'});return true;
  })();
  if(!result)return res.status(400).json({error:'Invalid or expired test token'});
  safe(res);res.json({verified:true,approvalRequired:true});
 });
 app.post(base+'/invite',...guardian,authRateLimit(10,15*60*1000),(req,res)=>{
  if(!eligibleGuardian(req.authUser.id))return res.status(403).json({error:'Verified test guardian required'});
  const invite=token();db.transaction(()=>{db.prepare('INSERT INTO operations_guardian_invites(token_hash,guardian_id,expires_at) VALUES (?,?,?)').run(hash(invite),req.authUser.id,Date.now()+30*60*1000);audit(req,'operations.onboarding.invite','user',req.authUser.id,{scope:'synthetic-test'});})();
  safe(res);res.status(201).json({testInvite:invite,expiresInMinutes:30});
 });
 app.get(base+'/queue',...owner,(req,res)=>{
  safe(res);res.json({applications:db.prepare(`SELECT u.id,u.display_name AS name,u.access_role AS role,u.approval_status AS status,o.email_verified_at IS NOT NULL AS emailVerified,o.guardian_id AS guardianId FROM operations_onboarding o JOIN users u ON u.id=o.user_id WHERE u.email LIKE '%@example.invalid' ORDER BY u.id DESC LIMIT 100`).all()});
 });
 app.patch(base+'/queue/:id',...owner,(req,res)=>{
  const id=Number(req.params.id),status=req.body?.status;
  if(!Number.isSafeInteger(id)||id<1||!['approved','rejected'].includes(status)||Object.keys(req.body||{}).length!==1)return res.status(400).json({error:'Invalid decision'});
  const result=db.transaction(()=>{
   const r=db.prepare(`SELECT o.*,u.access_role,u.approval_status FROM operations_onboarding o JOIN users u ON u.id=o.user_id WHERE u.id=? AND u.email LIKE '%@example.invalid'`).get(id);
   if(!r)return 404;
   if(r.approval_status!=='pending'||(status==='approved'&&(!r.email_verified_at||(r.access_role==='member'&&!eligibleGuardian(r.guardian_id)))))return 409;
   if(status==='approved'){
    if(r.access_role==='guardian')db.prepare("UPDATE guardian_profiles SET verification_status='verified',verified_at=CURRENT_TIMESTAMP WHERE user_id=?").run(id);
    else db.prepare("UPDATE guardian_relationships SET status='verified',verified_at=CURRENT_TIMESTAMP WHERE member_user_id=? AND guardian_user_id=?").run(id,r.guardian_id);
   }
   db.prepare('UPDATE users SET approval_status=?,active=?,updated_at=CURRENT_TIMESTAMP WHERE id=?').run(status,status==='approved'?1:0,id);
   db.prepare('UPDATE operations_onboarding SET reviewed_at=CURRENT_TIMESTAMP,reviewed_by=? WHERE user_id=?').run(req.authUser.id,id);
   audit(req,'operations.onboarding.review','user',id,{status,scope:'synthetic-test'});return 200;
  })();
  safe(res);if(result!==200)return res.status(result).json({error:'Application cannot be approved or changed'});res.json({status});
 });
}
module.exports={installOnboarding};

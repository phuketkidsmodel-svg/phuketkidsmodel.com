'use strict';
// Isolated service-scope pilot. No public release, external delivery, booking or advertising license.
const fs=require('node:fs'),path=require('node:path');
const terms='PKM-REPRESENTATION-TEST-V1';
function installRepresentation({app,db,requireAuth,requireRole,validGuardianRelationship,audit,uploadDir,publicRoot}){
 db.exec(`CREATE TABLE IF NOT EXISTS operations_representation_decisions(
 id INTEGER PRIMARY KEY, member_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 actor_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE, scope TEXT NOT NULL CHECK(scope IN ('agency','media')),
 granted INTEGER NOT NULL CHECK(granted IN (0,1)), terms_version TEXT NOT NULL,
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP);
 CREATE INDEX IF NOT EXISTS rep_decision_lookup ON operations_representation_decisions(member_id,actor_id,scope,id);
 CREATE TABLE IF NOT EXISTS operations_representation_exclusions(
 media_id INTEGER NOT NULL REFERENCES media(id) ON DELETE CASCADE, actor_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 scope TEXT NOT NULL CHECK(scope IN ('agency','media')), PRIMARY KEY(media_id,actor_id,scope));
 CREATE TABLE IF NOT EXISTS operations_representation_requests(
 id INTEGER PRIMARY KEY, employer_id INTEGER NOT NULL REFERENCES employer_accounts(id) ON DELETE CASCADE,
 member_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE, message TEXT NOT NULL,
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP);
 `);
 const base='/api/operations/representation';
 const synthetic=id=>Boolean(db.prepare("SELECT 1 FROM users WHERE id=? AND active=1 AND approval_status='approved' AND member_uuid LIKE 'PKM-MOCK-%' AND email LIKE '%@example.invalid'").get(id));
 const role=req=>req.authUser.access_role;
 const mock=(req,res,next)=>synthetic(req.authUser.id)?next():res.status(403).json({error:'Synthetic accounts only'});
 const guard=[requireAuth,requireRole('member','guardian','super_admin','verified_employer'),mock];
 const staff=req=>['owner','super_admin'].includes(role(req));
 const employer=req=>role(req)==='verified_employer'?db.prepare("SELECT id FROM employer_accounts WHERE user_id=? AND status='verified' AND verified_at IS NOT NULL").get(req.authUser.id):null;
 const safe=res=>res.set({'Cache-Control':'private, no-store','X-Robots-Tag':'noindex, nofollow, noarchive','Referrer-Policy':'no-referrer','X-Content-Type-Options':'nosniff'});
 const member=id=>synthetic(id)&&Boolean(db.prepare("SELECT 1 FROM users WHERE id=? AND access_role='member'").get(id));
 const guardian=id=>db.prepare(`SELECT gr.guardian_user_id id FROM guardian_relationships gr JOIN guardian_profiles gp ON gp.user_id=gr.guardian_user_id
 JOIN users u ON u.id=gr.guardian_user_id AND u.active=1 AND u.approval_status='approved' AND u.access_role='guardian'
 WHERE gr.member_user_id=? AND gr.status='verified' AND gr.verified_at IS NOT NULL AND gp.verification_status='verified' ORDER BY gr.verified_at DESC,gr.id DESC LIMIT 1`).get(id)?.id;
 const own=(req,id)=>member(id)&&((role(req)==='member'&&req.authUser.id===id)||(role(req)==='guardian'&&guardian(id)===req.authUser.id&&validGuardianRelationship(req.authUser.id,id)));
 const scopes=['agency','media'];
 const decision=(id,actor,scope)=>db.prepare('SELECT granted,terms_version FROM operations_representation_decisions WHERE member_id=? AND actor_id=? AND scope=? ORDER BY id DESC LIMIT 1').get(id,actor,scope);
 const active=(id,actor,scope)=>{const d=decision(id,actor,scope);return Boolean(d&&d.granted===1&&d.terms_version===terms);};
 const eligible=(id,scope)=>{const g=guardian(id);return member(id)&&g&&synthetic(g)&&active(id,id,scope)&&active(id,g,scope);};
 const excluded=(m,scope)=>Boolean(db.prepare('SELECT 1 FROM operations_representation_exclusions WHERE media_id=? AND scope=? AND actor_id IN (?,?)').get(m.id,scope,m.user_id,guardian(m.user_id)||0));
 const assets=(id,scope)=>db.prepare("SELECT id,user_id,kind,mime_type,stored_relative_path,original_name FROM media WHERE user_id=? AND status='approved' AND kind='photo' AND mime_type IN ('image/png','image/jpeg','image/webp') ORDER BY id DESC LIMIT 50").all(id).filter(m=>!excluded(m,scope));
 const idFor=s=>Number.isSafeInteger(Number(s))&&Number(s)>0?Number(s):0;
 const validBody=(b,keys)=>b&&typeof b==='object'&&!Array.isArray(b)&&Object.keys(b).length===keys.length&&keys.every(k=>Object.hasOwn(b,k));
 app.get('/representation-test.html',...guard,(req,res)=>{safe(res);res.sendFile(path.join(publicRoot,'representation-test.html'));});
 app.get(base+'/family',...guard,(req,res)=>{
  if(!['member','guardian'].includes(role(req)))return res.status(403).json({error:'Family only'});
  const ids=role(req)==='member'?[req.authUser.id]:db.prepare("SELECT member_user_id id FROM guardian_relationships WHERE guardian_user_id=? AND status='verified'").all(req.authUser.id).map(x=>x.id);
  safe(res);res.json({terms,scope:'synthetic-test-only',members:ids.filter(id=>own(req,id)).map(id=>({id,name:db.prepare('SELECT display_name FROM users WHERE id=?').get(id).display_name,scopes:scopes.map(scope=>({scope,accepted:active(id,req.authUser.id,scope),ready:Boolean(eligible(id,scope))})),assets:db.prepare("SELECT id,original_name FROM media WHERE user_id=? ORDER BY id DESC LIMIT 100").all(id).map(m=>({...m,excluded:scopes.filter(s=>db.prepare('SELECT 1 FROM operations_representation_exclusions WHERE media_id=? AND actor_id=? AND scope=?').get(m.id,req.authUser.id,s))}))}))});
 });
 app.post(base+'/members/:id/agreement',...guard,(req,res)=>{
  const id=idFor(req.params.id),b=req.body;if(!own(req,id))return res.status(404).json({error:'Not available'});
  if(!validBody(b,['scope','granted','termsVersion'])||!scopes.includes(b.scope)||typeof b.granted!=='boolean'||b.termsVersion!==terms)return res.status(400).json({error:'Explicit current test agreement required'});
  db.transaction(()=>{db.prepare('INSERT INTO operations_representation_decisions(member_id,actor_id,scope,granted,terms_version) VALUES (?,?,?,?,?)').run(id,req.authUser.id,b.scope,b.granted?1:0,terms);audit(req,'operations.representation.decision','user',id,{scope:b.scope,granted:b.granted,terms});})();
  safe(res);res.json({ready:Boolean(eligible(id,b.scope))});
 });
 app.post(base+'/assets/:id/exclusion',...guard,(req,res)=>{
  const m=db.prepare('SELECT id,user_id FROM media WHERE id=?').get(idFor(req.params.id)),b=req.body;
  if(!m||!own(req,m.user_id))return res.status(404).json({error:'Not available'});
  if(!validBody(b,['scope','excluded'])||!scopes.includes(b.scope)||typeof b.excluded!=='boolean')return res.status(400).json({error:'Invalid exclusion'});
  db.transaction(()=>{if(b.excluded)db.prepare('INSERT OR IGNORE INTO operations_representation_exclusions VALUES (?,?,?)').run(m.id,req.authUser.id,b.scope);else db.prepare('DELETE FROM operations_representation_exclusions WHERE media_id=? AND actor_id=? AND scope=?').run(m.id,req.authUser.id,b.scope);audit(req,'operations.representation.exclusion','media',m.id,b);})();
  safe(res);res.json({saved:true});
 });
 function candidates(scope,q){
  const rows=db.prepare(`SELECT u.id,u.display_name,p.id profile_id,p.primary_talent FROM member_profiles p JOIN users u ON u.id=p.user_id WHERE u.active=1 AND u.approval_status='approved' AND u.access_role='member' AND u.member_uuid LIKE 'PKM-MOCK-%' AND u.email LIKE '%@example.invalid' ORDER BY u.id DESC LIMIT 500`).all();
  return rows.filter(r=>eligible(r.id,scope)).map(r=>{
   const skills=db.prepare('SELECT talent_name FROM member_talents WHERE member_profile_id=? AND verified=1 ORDER BY id LIMIT 20').all(r.profile_id).map(x=>x.talent_name);
   const photos=assets(r.id,scope);
   return {id:r.id,name:r.display_name,talent:r.primary_talent||'',skills,photos:photos.map(m=>({id:m.id,url:base+'/photo/'+m.id+'?scope='+scope}))};
  }).filter(r=>r.photos.length&&(!q||[r.name,r.talent,...r.skills].join(' ').toLowerCase().includes(q))).slice(0,50);
 }
 app.get(base+'/directory',...guard,(req,res)=>{
  if(!staff(req)&&!employer(req))return res.status(403).json({error:'Verified agency required'});
  const q=typeof req.query.q==='string'?req.query.q.trim().toLowerCase().slice(0,100):'';
  const results=candidates('agency',q);audit(req,'operations.representation.directory','user',req.authUser.id,{count:results.length});
  safe(res);res.json({mode:'synthetic-test-only',candidates:results});
 });
 app.get(base+'/media-queue',...guard,(req,res)=>{
  if(!staff(req))return res.status(403).json({error:'Owner only'});
  safe(res);res.json({mode:'synthetic-test-only',candidates:candidates('media','')});
 });
 app.get(base+'/photo/:id',...guard,(req,res)=>{
  const scope=req.query.scope;if(!scopes.includes(scope)||(!staff(req)&&!(scope==='agency'&&employer(req))))return res.status(403).end();
  const m=db.prepare("SELECT * FROM media WHERE id=? AND status='approved' AND kind='photo'").get(idFor(req.params.id));
  if(!m||!eligible(m.user_id,scope)||excluded(m,scope)||!['image/png','image/jpeg','image/webp'].includes(m.mime_type))return res.status(404).end();
  let real;try{const root=fs.realpathSync(uploadDir);real=fs.realpathSync(path.resolve(root,m.stored_relative_path||''));const stat=fs.statSync(real);if(!real.startsWith(root+path.sep)||!stat.isFile()||stat.size<1||stat.size>5*1024*1024)return res.status(404).end();}catch{return res.status(404).end();}
  audit(req,'operations.representation.photo','media',m.id,{scope});safe(res);res.type(m.mime_type).sendFile(real);
 });
 app.post(base+'/requests',...guard,(req,res)=>{
  const e=employer(req),b=req.body;if(!e)return res.status(403).json({error:'Verified agency required'});
  if(!validBody(b,['memberId','message'])||typeof b.message!=='string'||!b.message.trim()||b.message.length>1000)return res.status(400).json({error:'Invalid request'});
  const id=idFor(b.memberId);if(!eligible(id,'agency')||!assets(id,'agency').length)return res.status(404).json({error:'Candidate unavailable'});
  const r=db.transaction(()=>{const r=db.prepare('INSERT INTO operations_representation_requests(employer_id,member_id,message) VALUES (?,?,?)').run(e.id,id,b.message.trim());audit(req,'operations.representation.request','user',id,{requestId:Number(r.lastInsertRowid),employerId:e.id});return r;})();
  safe(res);res.status(201).json({id:Number(r.lastInsertRowid),state:'received-for-coordination'});
 });
 app.get(base+'/requests',...guard,(req,res)=>{
  if(!staff(req))return res.status(403).json({error:'Owner only'});
  safe(res);res.json({requests:db.prepare('SELECT r.id,r.member_id AS memberId,r.message,r.created_at AS createdAt,e.organization FROM operations_representation_requests r JOIN employer_accounts e ON e.id=r.employer_id ORDER BY r.id DESC LIMIT 100').all().filter(r=>member(r.memberId)).map(r=>({...r,currentlyEligible:Boolean(eligible(r.memberId,'agency'))}))});
 });
}
module.exports={installRepresentation};

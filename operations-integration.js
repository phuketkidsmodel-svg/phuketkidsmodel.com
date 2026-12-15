'use strict';
// Isolated operational integration. No billing entitlement, public publishing or duplicate member database.
const plans=['Essential','Premier','Signature'];
const policy='internal-qa-v1';
function createOperationsIntegration({app,db,guard,staff,role,canRead,mediaById,assetState,synthetic,audit,privateHeaders}){
 db.exec(`CREATE TABLE IF NOT EXISTS operations_upgrade_interest(
   member_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
   plan TEXT NOT NULL CHECK(plan IN ('Essential','Premier','Signature')),
   updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP);
 CREATE TABLE IF NOT EXISTS operations_export_receipts(
   id INTEGER PRIMARY KEY AUTOINCREMENT,
   member_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
   actor_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
   anchor_id INTEGER REFERENCES media(id) ON DELETE SET NULL,
   portfolio_year INTEGER, format TEXT NOT NULL, language TEXT NOT NULL, file_type TEXT NOT NULL,
   template_version TEXT NOT NULL, asset_ids TEXT NOT NULL, sha256 TEXT NOT NULL, byte_size INTEGER NOT NULL,
   created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP);
 CREATE INDEX IF NOT EXISTS operations_receipts_member ON operations_export_receipts(member_id,id)`);
 const own=(req)=>role(req)==='member';
 const membership=id=>{
   const current=db.prepare(`SELECT COALESCE(mp.name,m.plan) AS plan,m.status,m.starts_at,m.renews_at
     FROM memberships m LEFT JOIN membership_plans mp ON mp.id=m.plan_id
     WHERE m.user_id=? AND m.status='active' AND julianday(m.starts_at)<=julianday('now') AND julianday(m.renews_at)>julianday('now') ORDER BY m.id DESC LIMIT 1`).get(id);
   return {accountType:current?'existing-active':'basic',existingPlan:current?.plan||null,renewsAt:current?.renews_at||null,depositAllowed:true,commercialExportAllowed:false,policy,upgradeInterest:db.prepare('SELECT plan,updated_at FROM operations_upgrade_interest WHERE member_id=?').get(id)||null};
 };
 const receipts=(req)=>{
   let rows;
   if(staff(req))rows=db.prepare('SELECT * FROM operations_export_receipts ORDER BY id DESC LIMIT 100').all();
   else if(own(req))rows=db.prepare('SELECT * FROM operations_export_receipts WHERE member_id=? ORDER BY id DESC LIMIT 100').all(req.authUser.id);
   else rows=db.prepare(`SELECT r.* FROM operations_export_receipts r WHERE EXISTS(
     SELECT 1 FROM guardian_relationships gr JOIN guardian_profiles gp ON gp.user_id=gr.guardian_user_id
     WHERE gr.member_user_id=r.member_id AND gr.guardian_user_id=? AND gr.status='verified' AND gr.verified_at IS NOT NULL AND gp.verification_status='verified')
     ORDER BY r.id DESC LIMIT 100`).all(req.authUser.id);
   return rows.filter(r=>synthetic(r.member_id)&&(own(req)||staff(req)||canRead(req,mediaById.get(r.anchor_id)))).map(r=>{
    const available=JSON.parse(r.asset_ids).every(id=>{const m=mediaById.get(id);return canRead(req,m)&&m.user_id===r.member_id&&assetState(m).ready;});
    return {id:r.id,format:r.format,language:r.language,fileType:r.file_type,templateVersion:r.template_version,year:r.portfolio_year,sha256:r.sha256,bytes:r.byte_size,createdAt:r.created_at,state:available?'recorded':'rights-unavailable'};
   });
 };
 // Member-only workspace; derived from existing records, not a second profile database.
 const memberOnly=(req,res,next)=>own(req)?next():res.status(403).json({error:'Member only'});
 const getProfile=id=>db.prepare('SELECT id,primary_talent,summary,created_at FROM member_profiles WHERE user_id=?').get(id);
 const textField=(value,max)=>typeof value==='string'&&value.trim().length<=max?value.trim():null;
 app.get('/api/operations/journey',...guard,memberOnly,(req,res)=>{
   const id=req.authUser.id,p=getProfile(id);if(!p)return res.status(404).json({error:'Profile not found'});
   const skills=db.prepare('SELECT id,talent_name,category,verified FROM member_talents WHERE member_profile_id=? ORDER BY id').all(p.id);
   const counts=db.prepare("SELECT kind,COUNT(*) n FROM media WHERE user_id=? AND status IN ('pending','approved') GROUP BY kind").all(id);
   const has=kind=>counts.some(x=>x.kind===kind&&x.n>0);
   const checks=[
     {key:'identity',complete:Boolean(req.authUser.display_name?.trim())},
     {key:'interest',complete:Boolean(p.primary_talent?.trim())},
     {key:'story',complete:Boolean(p.summary?.trim())},
     {key:'skills',complete:skills.length>0},
     {key:'photo',complete:has('photo')},
     {key:'work',complete:has('video')||has('audio')||has('document')}
   ];
   const events=db.prepare(`SELECT 'media' kind,original_name title,created_at at,status FROM media WHERE user_id=?
     UNION ALL SELECT 'skill',talent_name,created_at,CASE WHEN verified=1 THEN 'verified' ELSE 'pending' END FROM member_talents WHERE member_profile_id=?
     UNION ALL SELECT 'achievement',title,created_at,status FROM achievements WHERE member_profile_id=?
     UNION ALL SELECT 'training',title,created_at,status FROM training_records WHERE member_profile_id=?
     ORDER BY at DESC LIMIT 30`).all(id,p.id,p.id,p.id);
   privateHeaders(res);res.json({mode:'synthetic-test-only',profile:{primaryTalent:p.primary_talent||'',summary:p.summary||''},skills,readiness:{checks,percent:Math.round(checks.filter(x=>x.complete).length*100/checks.length)},events});
 });
 app.patch('/api/operations/journey',...guard,memberOnly,(req,res)=>{
   const p=getProfile(req.authUser.id);if(!p)return res.status(404).json({error:'Profile not found'});
   const body=req.body||{},primary=textField(body.primaryTalent,100),summary=textField(body.summary,1000);
   if(Object.keys(body).length!==2||primary===null||summary===null)return res.status(400).json({error:'Invalid profile fields'});
   db.transaction(()=>{db.prepare('UPDATE member_profiles SET primary_talent=?,summary=?,updated_at=CURRENT_TIMESTAMP WHERE id=?').run(primary,summary,p.id);audit(req,'operations.journey.update','member_profile',p.id);})();
   privateHeaders(res);res.json({saved:true});
 });
 app.post('/api/operations/journey/skills',...guard,memberOnly,(req,res)=>{
   const p=getProfile(req.authUser.id);if(!p)return res.status(404).json({error:'Profile not found'});
   const body=req.body||{},name=textField(body.name,100);
   if(Object.keys(body).length!==1||!name)return res.status(400).json({error:'Invalid skill'});
   const result=db.transaction(()=>{
     if(db.prepare('SELECT 1 FROM member_talents WHERE member_profile_id=? AND talent_name=? COLLATE NOCASE').get(p.id,name))return null;
     const row=db.prepare('INSERT INTO member_talents(member_profile_id,talent_name,verified) VALUES (?,?,0)').run(p.id,name);
     audit(req,'operations.journey.skill','member_talent',Number(row.lastInsertRowid));return row;
   })();
   if(!result)return res.status(409).json({error:'Skill already exists'});
   privateHeaders(res);res.status(201).json({saved:true});
 });
 app.get('/api/operations/integration',...guard,(req,res)=>{
   privateHeaders(res);
   const summary=own(req)?membership(req.authUser.id):null;
   const interest=staff(req)?db.prepare(`SELECT i.plan,COUNT(*) AS count FROM operations_upgrade_interest i JOIN users u ON u.id=i.member_id
      WHERE u.active=1 AND u.approval_status='approved' AND u.member_uuid LIKE 'PKM-MOCK-%' AND u.email LIKE '%@example.invalid' GROUP BY i.plan ORDER BY i.plan`).all():null;
   res.json({mode:'synthetic-test-only',policy,plans,summary,interest,receipts:receipts(req),paymentEnabled:false});
 });
 app.post('/api/operations/upgrade-interest',...guard,(req,res)=>{
   if(!own(req))return res.status(403).json({error:'Member only'});
   const plan=req.body?.plan;
   if(Object.keys(req.body||{}).length!==1||!(plan===null||plans.includes(plan)))return res.status(400).json({error:'Select a proposal plan or cancel'});
   db.transaction(()=>{
    if(plan===null)db.prepare('DELETE FROM operations_upgrade_interest WHERE member_id=?').run(req.authUser.id);
    else db.prepare('INSERT INTO operations_upgrade_interest(member_id,plan) VALUES (?,?) ON CONFLICT(member_id) DO UPDATE SET plan=excluded.plan,updated_at=CURRENT_TIMESTAMP').run(req.authUser.id,plan);
    audit(req,'operations.upgrade.interest','user',req.authUser.id,{plan,scope:policy});
   })();
   privateHeaders(res);res.json(membership(req.authUser.id));
 });
 function recordExport(req,{record,format,lang,type,version,sha256,size}){
   return db.transaction(()=>{
    const ids=record.assets.map(a=>a.id);
    const result=db.prepare(`INSERT INTO operations_export_receipts(member_id,actor_id,anchor_id,portfolio_year,format,language,file_type,template_version,asset_ids,sha256,byte_size)
      VALUES (?,?,?,?,?,?,?,?,?,?,?)`).run(record.memberId,req.authUser.id,ids[0],record.year,format,lang,type,version,JSON.stringify(ids),sha256,size);
    const id=Number(result.lastInsertRowid);
    audit(req,'operations.product.export','media',ids[0],{format,lang,type,version,assetIds:ids,sha256,receiptId:id,scope:policy});return id;
   })();
 }
 return {recordExport};
}
module.exports={createOperationsIntegration};

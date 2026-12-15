'use strict';
const fs=require('node:fs');
const path=require('node:path');
const {formats,version,renderProduct}=require('./operations-products');
const {renderExport}=require('./operations-export');
const crypto=require('node:crypto');
const {createOperationsIntegration}=require('./operations-integration');
const terms='PKM-INTERNAL-PILOT-V1';

function installOperations({app,db,requireAuth,requireRole,validGuardianRelationship,audit,uploadDir,publicRoot}){
 db.exec(`CREATE TABLE IF NOT EXISTS operations_asset_rights(
 id INTEGER PRIMARY KEY, media_id INTEGER NOT NULL REFERENCES media(id) ON DELETE CASCADE,
 actor_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 granted INTEGER NOT NULL CHECK(granted IN(0,1)), expires_at TEXT, terms_version TEXT NOT NULL,
 recorded_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP);
 CREATE INDEX IF NOT EXISTS operations_asset_rights_lookup ON operations_asset_rights(media_id,actor_id,id)`);
 const exportEnabled=process.env.PKM_OPERATIONS_EXPORT==='1';
 let exporting=false;
 const roles=requireRole('member','guardian','super_admin');
 const synthetic=id=>Boolean(db.prepare("SELECT 1 FROM users WHERE id=? AND active=1 AND approval_status='approved' AND member_uuid LIKE 'PKM-MOCK-%' AND email LIKE '%@example.invalid'").get(id));
 const guard=[requireAuth,roles,(req,res,next)=>synthetic(req.authUser.id)?next():res.status(403).json({error:'Isolated synthetic accounts only'})];
 const mediaById=db.prepare('SELECT m.*,u.display_name FROM media m JOIN users u ON u.id=m.user_id WHERE m.id=? AND u.active=1 AND u.access_role=\'member\'');
 const primaryGuardian=db.prepare(`SELECT gr.guardian_user_id AS id FROM guardian_relationships gr
 JOIN guardian_profiles gp ON gp.user_id=gr.guardian_user_id
 JOIN users u ON u.id=gr.guardian_user_id AND u.active=1 AND u.access_role='guardian'
 WHERE gr.member_user_id=? AND gr.status='verified' AND gr.verified_at IS NOT NULL AND gp.verification_status='verified'
 ORDER BY gr.verified_at DESC,gr.id DESC LIMIT 1`);
 const latest=db.prepare('SELECT granted,expires_at,terms_version FROM operations_asset_rights WHERE media_id=? AND actor_id=? ORDER BY id DESC LIMIT 1');
 const active=(id,actor)=>{const r=latest.get(id,actor);return Boolean(r&&r.granted===1&&r.terms_version===terms&&Date.parse(r.expires_at)>Date.now());};
 const role=req=>req.authUser.access_role;
 const staff=req=>['owner','super_admin'].includes(role(req));
 const canRead=(req,m)=>Boolean(m&&synthetic(m.user_id)&&(staff(req)||(role(req)==='member'&&m.user_id===req.authUser.id)||(role(req)==='guardian'&&validGuardianRelationship(req.authUser.id,m.user_id))));
 const canDecide=(req,m)=>Boolean(m&&synthetic(m.user_id)&&((role(req)==='member'&&m.user_id===req.authUser.id)||(role(req)==='guardian'&&primaryGuardian.get(m.user_id)?.id===req.authUser.id)));
 function assetState(m){const guardian=primaryGuardian.get(m.user_id);const memberGranted=active(m.id,m.user_id);const guardianGranted=Boolean(guardian&&synthetic(guardian.id)&&active(m.id,guardian.id));return {memberGranted,guardianGranted,ready:m.status==='approved'&&memberGranted&&guardianGranted};}
 const descriptor=(req,m)=>({id:m.id,name:m.original_name,kind:m.kind,year:m.portfolio_year,review:m.status,member:staff(req)||role(req)==='guardian'?m.display_name:undefined,...assetState(m),canDecide:canDecide(req,m),canReview:staff(req)});
 const getAsset=req=>{const id=Number(req.params.id||req.query.assetId);return Number.isSafeInteger(id)&&id>0?mediaById.get(id):null;};
 const locked=res=>res.status(403).json({error:'Internal product requires approved media and current member/guardian rights'});
 const privateHeaders=res=>res.set({'Cache-Control':'private, no-store','X-Robots-Tag':'noindex, nofollow, noarchive','Referrer-Policy':'no-referrer'});
 const integration=createOperationsIntegration({app,db,guard,staff,role,canRead,mediaById,assetState,synthetic,audit,privateHeaders});
 app.get('/operations-workspace.html',...guard,(req,res)=>{privateHeaders(res);res.sendFile(path.join(publicRoot,'operations-workspace.html'));});
 app.get('/api/operations/workspace',...guard,(req,res)=>{
  let rows,metrics=null;
  if(staff(req)){
   rows=db.prepare(`SELECT m.*,u.display_name FROM media m JOIN users u ON u.id=m.user_id WHERE u.active=1 AND u.access_role='member' ORDER BY m.id DESC LIMIT 200`).all();
   const scope="u.active=1 AND u.approval_status='approved' AND u.access_role='member' AND u.member_uuid LIKE 'PKM-MOCK-%' AND u.email LIKE '%@example.invalid'";
   metrics={members:db.prepare("SELECT COUNT(*) n FROM users u WHERE "+scope).get().n,media:db.prepare("SELECT COUNT(*) n FROM media m JOIN users u ON u.id=m.user_id WHERE "+scope).get().n,pending:db.prepare("SELECT COUNT(*) n FROM media m JOIN users u ON u.id=m.user_id WHERE "+scope+" AND m.status='pending'").get().n};
  }else if(role(req)==='member'){
   rows=db.prepare('SELECT m.*,u.display_name FROM media m JOIN users u ON u.id=m.user_id WHERE m.user_id=? ORDER BY m.id DESC LIMIT 200').all(req.authUser.id);
  }else{
   rows=db.prepare(`SELECT m.*,u.display_name FROM media m JOIN users u ON u.id=m.user_id WHERE u.active=1 AND u.access_role='member' AND EXISTS(
   SELECT 1 FROM guardian_relationships gr JOIN guardian_profiles gp ON gp.user_id=gr.guardian_user_id WHERE gr.member_user_id=m.user_id AND gr.guardian_user_id=? AND gr.status='verified' AND gr.verified_at IS NOT NULL AND gp.verification_status='verified') ORDER BY m.id DESC LIMIT 200`).all(req.authUser.id);
  }
  privateHeaders(res);res.json({role:role(req),displayName:req.authUser.display_name,metrics,assets:rows.filter(m=>canRead(req,m)).map(m=>descriptor(req,m)),formats,terms,exportEnabled,templateVersion:version,mode:'synthetic-test-only'});
 });
 app.post('/api/operations/assets/:id/rights',...guard,(req,res)=>{
  const m=getAsset(req);if(!canDecide(req,m))return res.status(404).json({error:'Asset not available'});
  const {granted,expiresAt,termsVersion}=req.body||{};
  if(typeof granted!=='boolean'||termsVersion!==terms)return res.status(400).json({error:'Explicit decision and current terms required'});
  const expires=Date.parse(expiresAt);if(granted&&(!Number.isFinite(expires)||expires<=Date.now()||expires>Date.now()+366*86400000))return res.status(400).json({error:'Expiry must be within one year'});
  db.transaction(()=>{db.prepare('INSERT INTO operations_asset_rights(media_id,actor_id,granted,expires_at,terms_version) VALUES(?,?,?,?,?)').run(m.id,req.authUser.id,granted?1:0,granted?new Date(expires).toISOString():null,terms);audit(req,'operations.asset.rights','media',m.id,{granted,scope:'internal-pilot',terms});})();
  privateHeaders(res);res.json(descriptor(req,m));
 });
 app.patch('/api/operations/assets/:id/review',...guard,(req,res)=>{
  if(!staff(req))return res.status(403).json({error:'Owner review required'});
  const m=getAsset(req);if(!canRead(req,m))return res.status(404).json({error:'Asset not available'});
  const status=req.body?.status;if(!['pending','approved','rejected'].includes(status)||Object.keys(req.body||{}).length!==1)return res.status(400).json({error:'Invalid review'});
  db.transaction(()=>{
   db.prepare('UPDATE media SET status=? WHERE id=?').run(status,m.id);
   db.prepare('UPDATE portfolio_media SET status=? WHERE media_id=?').run(status,m.id);
   for(const table of ['photos','videos','audio'])db.prepare('UPDATE '+table+' SET status=? WHERE media_id=?').run(status,m.id);
   audit(req,'operations.asset.review','media',m.id,{status,scope:'internal-pilot'});
  })();
  privateHeaders(res);res.json(descriptor(req,mediaById.get(m.id)));
 });
 app.get('/api/operations/assets/:id/image',...guard,(req,res)=>{
  const m=getAsset(req);if(!canRead(req,m))return res.status(404).end();
  const state=assetState(m);const reviewPreview=req.query.review==='1'&&staff(req)&&state.memberGranted&&state.guardianGranted;
  if(!state.ready&&!reviewPreview)return locked(res);
  if(!['image/jpeg','image/png','image/webp'].includes(m.mime_type)||!m.stored_relative_path)return res.status(404).end();
  let real,root;try{root=fs.realpathSync(uploadDir);real=fs.realpathSync(path.resolve(root,m.stored_relative_path));if(!fs.statSync(real).isFile())return res.status(404).end();}catch{return res.status(404).end();}
  if(!real.startsWith(root+path.sep))return res.status(404).end();
  privateHeaders(res);res.set('Content-Type',m.mime_type).sendFile(real);
 });
 function snapshot(req,m){
  const p=db.prepare('SELECT id,primary_talent FROM member_profiles WHERE user_id=?').get(m.user_id);if(!p)return null;
  const skills=db.prepare('SELECT talent_name FROM member_talents WHERE member_profile_id=? AND verified=1 ORDER BY id LIMIT 12').all(p.id).map(x=>x.talent_name);
  const extras=db.prepare('SELECT * FROM media WHERE user_id=? AND portfolio_year IS ? AND id<>? ORDER BY id DESC LIMIT 100').all(m.user_id,m.portfolio_year,m.id).filter(x=>assetState(x).ready).slice(0,11);
  return {memberId:m.user_id,displayName:m.display_name,category:p.primary_talent,year:m.portfolio_year,skills,assets:[m,...extras]};
 }
 function langFor(req){const lang=req.query.lang===undefined?'th':req.query.lang;return ['th','en'].includes(lang)?lang:null;}
 function productGate(req,res){
  const format=req.params.format,lang=langFor(req),m=getAsset(req);
  if(!Object.hasOwn(formats,format))return res.status(404).end();
  if(!lang)return res.status(400).json({error:'Unsupported language'});
  if(!canRead(req,m))return res.status(404).end();
  if(!assetState(m).ready)return locked(res);
  const record=snapshot(req,m);if(!record)return res.status(404).end();
  return {format,lang,m,record};
 }
 app.get('/api/operations/products/:format',...guard,(req,res)=>{
  const result=productGate(req,res);if(!result||!result.record)return;
  const {format,lang,m,record}=result;
  audit(req,'operations.product.render','media',m.id,{format,lang,version,scope:'internal-pilot'});
  privateHeaders(res);res.set('Content-Security-Policy',"default-src 'none'; img-src 'self'; font-src 'self'; style-src 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'");
  res.type('html').send(renderProduct(record,format,lang));
 });

 function embed(record){
  let bytes=0;const root=fs.realpathSync(uploadDir),imageData=new Map();
  for(const a of record.assets){
   if(!['image/jpeg','image/png','image/webp'].includes(a.mime_type))continue;
   const real=fs.realpathSync(path.resolve(root,a.stored_relative_path||'')),stat=fs.statSync(real);
   if(!real.startsWith(root+path.sep)||!stat.isFile()||stat.size>5*1024*1024||stat.size<1)throw Error('Invalid media');
   bytes+=stat.size;if(bytes>24*1024*1024)throw Error('Media too large');
   imageData.set(a.id,'data:'+a.mime_type+';base64,'+fs.readFileSync(real).toString('base64'));
  }
  const local=(name,mime)=>'data:'+mime+';base64,'+fs.readFileSync(path.join(publicRoot,name)).toString('base64');
  return {imageSrc:a=>imageData.get(a.id),logo:local('assets/branding/phuket-kids-model-logo.png','image/png'),font:local('assets/fonts/LINESeedSansTH_W_Rg.woff2','font/woff2'),bold:local('assets/fonts/LINESeedSansTH_W_Bd.woff2','font/woff2')};
 }
 app.post('/api/operations/products/:format/export',...guard,async(req,res)=>{
  if(!exportEnabled)return res.status(503).json({error:'Export pilot is disabled'});
  const result=productGate(req,res);if(!result||!result.record)return;
  const {format,lang,m,record}=result,type=req.body?.type;
  if(!['pdf','png','zip'].includes(type)||(type==='zip'&&format!=='kit'))return res.status(400).json({error:'Unsupported export format'});
  // This is a synthetic-only capability, not a membership entitlement or a commercial license.
  if(!synthetic(m.user_id)||!synthetic(req.authUser.id))return res.status(403).json({error:'Synthetic accounts only'});
  if(exporting)return res.status(429).json({error:'Export renderer busy'});
  exporting=true;
  try{
   const options=embed(record);
   const buffer=await renderExport({record,format,lang,type,options});
   // Fail closed if the account, relationship, approval or any selected asset rights changed during rendering.
   const liveUser=db.prepare('SELECT id,active,access_role FROM users WHERE id=?').get(req.authUser.id);
   if(!liveUser||liveUser.active!==1||liveUser.access_role!==role(req)||!synthetic(liveUser.id))return locked(res);
   if(staff(req)&&(!Number.isFinite(req.session.mfaVerifiedAt)||Date.now()-req.session.mfaVerifiedAt>=12*60*60*1000))return locked(res);
   if(!Number.isFinite(req.session.authenticatedAt)||Date.now()-req.session.authenticatedAt>=Number(process.env.SESSION_MAX_AGE_MS||43200000))return locked(res);
   const fresh=record.assets.map(a=>mediaById.get(a.id));
   if(!fresh.every((a,i)=>canRead(req,a)&&assetState(a).ready&&a.user_id===record.memberId&&a.portfolio_year===record.year&&a.stored_relative_path===record.assets[i].stored_relative_path))return locked(res);
   const liveSession=await new Promise((resolve,reject)=>req.sessionStore.get(req.sessionID,(error,value)=>error?reject(error):resolve(value)));
   if(!liveSession||liveSession.user?.id!==req.authUser.id||liveSession.authenticatedAt!==req.session.authenticatedAt)return locked(res);
   // Recheck after asynchronous session lookup as well.
   if(!record.assets.every(a=>{const current=mediaById.get(a.id);return canRead(req,current)&&assetState(current).ready&&current.stored_relative_path===a.stored_relative_path&&current.portfolio_year===record.year;}))return locked(res);
   const sha256=crypto.createHash('sha256').update(buffer).digest('hex');
   const receipt=integration.recordExport(req,{record,format,lang,type,version,sha256,size:buffer.length});
   res.set('X-PKM-Export-Receipt',String(receipt));
   privateHeaders(res);res.set('Content-Disposition','attachment; filename="pkm-'+format+'-'+lang+'-qa.'+type+'"');
   res.type({pdf:'application/pdf',png:'image/png',zip:'application/zip'}[type]).send(buffer);
  }catch(error){console.error('Operations export failed:',error.code||error.name);res.status(503).json({error:'Unable to render test export'});}
  finally{exporting=false;}
 });
}
module.exports={installOperations};

'use strict';
const fs=require('node:fs');
const path=require('node:path');
const formats={'profile':'Talent Profile','card':'Talent Card','comp-card':'Digital Comp Card','portfolio':'Portfolio','kit':'Digital Talent Kit'};
const terms='PKM-INTERNAL-PILOT-V1';
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
function installOperations({app,db,requireAuth,requireRole,validGuardianRelationship,audit,uploadDir,publicRoot}){
 db.exec(`CREATE TABLE IF NOT EXISTS operations_asset_rights(
 id INTEGER PRIMARY KEY, media_id INTEGER NOT NULL REFERENCES media(id) ON DELETE CASCADE,
 actor_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 granted INTEGER NOT NULL CHECK(granted IN(0,1)), expires_at TEXT, terms_version TEXT NOT NULL,
 recorded_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP);
 CREATE INDEX IF NOT EXISTS operations_asset_rights_lookup ON operations_asset_rights(media_id,actor_id,id)`);
 const roles=requireRole('member','guardian','super_admin');
 const guard=[requireAuth,roles];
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
 const canRead=(req,m)=>Boolean(m&&(staff(req)||(role(req)==='member'&&m.user_id===req.authUser.id)||(role(req)==='guardian'&&validGuardianRelationship(req.authUser.id,m.user_id))));
 const canDecide=(req,m)=>Boolean(m&&((role(req)==='member'&&m.user_id===req.authUser.id)||(role(req)==='guardian'&&primaryGuardian.get(m.user_id)?.id===req.authUser.id)));
 function assetState(m){const guardian=primaryGuardian.get(m.user_id);const memberGranted=active(m.id,m.user_id);const guardianGranted=Boolean(guardian&&active(m.id,guardian.id));return {memberGranted,guardianGranted,ready:m.status==='approved'&&memberGranted&&guardianGranted};}
 const descriptor=(req,m)=>({id:m.id,name:m.original_name,kind:m.kind,review:m.status,member:staff(req)||role(req)==='guardian'?m.display_name:undefined,...assetState(m),canDecide:canDecide(req,m),canReview:staff(req)});
 const getAsset=req=>{const id=Number(req.params.id||req.query.assetId);return Number.isSafeInteger(id)&&id>0?mediaById.get(id):null;};
 const locked=res=>res.status(403).json({error:'Internal product requires approved media and current member/guardian rights'});
 const privateHeaders=res=>res.set({'Cache-Control':'private, no-store','X-Robots-Tag':'noindex, nofollow, noarchive','Referrer-Policy':'no-referrer'});
 app.get('/operations-workspace.html',...guard,(req,res)=>{privateHeaders(res);res.sendFile(path.join(publicRoot,'operations-workspace.html'));});
 app.get('/api/operations/workspace',...guard,(req,res)=>{
  let rows,metrics=null;
  if(staff(req)){
   rows=db.prepare(`SELECT m.*,u.display_name FROM media m JOIN users u ON u.id=m.user_id WHERE u.active=1 AND u.access_role='member' ORDER BY m.id DESC LIMIT 200`).all();
   metrics={members:db.prepare("SELECT COUNT(*) n FROM users WHERE active=1 AND access_role='member'").get().n,media:db.prepare('SELECT COUNT(*) n FROM media').get().n,pending:db.prepare("SELECT COUNT(*) n FROM media WHERE status='pending'").get().n};
  }else if(role(req)==='member'){
   rows=db.prepare('SELECT m.*,u.display_name FROM media m JOIN users u ON u.id=m.user_id WHERE m.user_id=? ORDER BY m.id DESC LIMIT 200').all(req.authUser.id);
  }else{
   rows=db.prepare(`SELECT m.*,u.display_name FROM media m JOIN users u ON u.id=m.user_id WHERE u.active=1 AND u.access_role='member' AND EXISTS(
   SELECT 1 FROM guardian_relationships gr JOIN guardian_profiles gp ON gp.user_id=gr.guardian_user_id WHERE gr.member_user_id=m.user_id AND gr.guardian_user_id=? AND gr.status='verified' AND gr.verified_at IS NOT NULL AND gp.verification_status='verified') ORDER BY m.id DESC LIMIT 200`).all(req.authUser.id);
  }
  privateHeaders(res);res.json({role:role(req),displayName:req.authUser.display_name,metrics,assets:rows.map(m=>descriptor(req,m)),formats,terms,mode:'synthetic-test-only'});
 });
 app.post('/api/operations/assets/:id/rights',...guard,(req,res)=>{
  const m=getAsset(req);if(!canDecide(req,m))return res.status(404).json({error:'Asset not available'});
  const {granted,expiresAt,termsVersion}=req.body||{};
  if(typeof granted!=='boolean'||termsVersion!==terms)return res.status(400).json({error:'Explicit decision and current terms required'});
  const expires=Date.parse(expiresAt);if(granted&&(!Number.isFinite(expires)||expires<=Date.now()||expires>Date.now()+366*86400000))return res.status(400).json({error:'Expiry must be within one year'});
  db.transaction(()=>{db.prepare('INSERT INTO operations_asset_rights(media_id,actor_id,granted,expires_at,terms_version) VALUES(?,?,?,?,?)').run(m.id,req.authUser.id,granted?1:0,granted?new Date(expires).toISOString():null,terms);audit(req,'operations.asset.rights','media',m.id,{granted,scope:'internal-pilot',terms});})();
  privateHeaders(res);res.json(descriptor(req,m));
 });
 app.get('/api/operations/assets/:id/image',...guard,(req,res)=>{
  const m=getAsset(req);if(!canRead(req,m))return res.status(404).end();
  if(!assetState(m).ready)return locked(res);
  if(!['image/jpeg','image/png','image/webp'].includes(m.mime_type)||!m.stored_relative_path)return res.status(404).end();
  let real,root;try{root=fs.realpathSync(uploadDir);real=fs.realpathSync(path.resolve(root,m.stored_relative_path));if(!fs.statSync(real).isFile())return res.status(404).end();}catch{return res.status(404).end();}
  if(!real.startsWith(root+path.sep))return res.status(404).end();
  privateHeaders(res);res.set('Content-Type',m.mime_type).sendFile(real);
 });
 app.get('/api/operations/products/:format',...guard,(req,res)=>{
  const format=req.params.format;if(!Object.hasOwn(formats,format))return res.status(404).end();
  const m=getAsset(req);if(!canRead(req,m))return res.status(404).end();if(!assetState(m).ready)return locked(res);
  const p=db.prepare('SELECT id,primary_talent,summary FROM member_profiles WHERE user_id=?').get(m.user_id);if(!p)return res.status(404).end();
  const skills=db.prepare('SELECT talent_name FROM member_talents WHERE member_profile_id=? AND verified=1 ORDER BY id LIMIT 12').all(p.id).map(x=>x.talent_name);
  // Every selected and supplemental asset must be approved and have active internal rights.
  const extras=db.prepare('SELECT * FROM media WHERE user_id=? AND portfolio_year IS ? AND id<>? ORDER BY id DESC LIMIT 100').all(m.user_id,m.portfolio_year,m.id).filter(x=>assetState(x).ready).slice(0,11);
  const assets=[m,...extras];
  const isImage=x=>['image/jpeg','image/png','image/webp'].includes(x.mime_type);
  const figure=x=>'<figure>'+(isImage(x)?'<img alt="Selected work" src="/api/operations/assets/'+x.id+'/image">':'<div class="work">SELECTED WORK<br>'+esc(x.kind)+'</div>')+'<figcaption>'+esc(x.original_name)+'</figcaption></figure>';
  const identity='<h1>'+esc(m.display_name)+'</h1><p>'+esc(p.primary_talent||'Talent')+' · '+esc(m.portfolio_year||'Portfolio')+'</p>';
  const list=skills.length?'<ul>'+skills.map(s=>'<li>'+esc(s)+'</li>').join('')+'</ul>':'<p>Verified skills pending</p>';
  const work=figure(m);
  const profile='<section>'+identity+list+work+'</section>';
  const card='<section class="card"><div>'+identity+list+'</div>'+figure(assets.find(isImage)||m)+'</section>';
  const photos=assets.filter(isImage).slice(0,5);
  const comp='<section>'+identity+'<div class="comp">'+(photos.length?photos.map(figure).join(''):'<div class="work">Approved images required</div>')+'</div></section>';
  const portfolio='<section>'+identity+'<h2>Selected works</h2><div class="comp">'+assets.map(figure).join('')+'</div></section>';
  const contents={profile,card,'comp-card':comp,portfolio,kit:profile+card+comp+portfolio};
  audit(req,'operations.product.render','media',m.id,{format,scope:'internal-pilot'});
  privateHeaders(res);res.set('Content-Security-Policy',"default-src 'none'; img-src 'self'; style-src 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'");
  res.type('html').send('<!doctype html><html lang="th"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>'+formats[format]+'</title><style> *{box-sizing:border-box}body{font:16px/1.6 system-ui,sans-serif;background:#0C1018;color:#F7F7F7;margin:0;padding:24px}main{max-width:780px;margin:auto}header,section{padding:24px 0;border-bottom:1px solid #ffffff25}small,figcaption{color:#C5C9D2}h1{font-size:clamp(28px,6vw,58px);margin:.3em 0}img{width:100%;max-height:420px;object-fit:contain}figure{margin:0}.card,.comp{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:16px;align-items:center}.work{background:#151A24;padding:30px 12px;min-height:120px;overflow-wrap:anywhere}.stripe{height:3px;width:80px;background:linear-gradient(90deg,#00B9E5,#72BC39,#FFC400,#FF8515,#ED294C,#D82B8D)}@media(max-width:480px){body{padding:16px}.card,.comp{grid-template-columns:1fr}}@media print{body{background:white;color:black}small,figcaption{color:#333}section{break-inside:avoid}}</style><main><header><small>PHUKET KIDS MODEL · INTERNAL TEST ONLY</small><h2>'+formats[format]+'</h2><div class="stripe"></div></header>'+contents[format]+'<footer><small>Synthetic preview · Not approved for publication or commercial use</small></footer></main></html>');
 });
}
module.exports={installOperations};

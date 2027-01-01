'use strict';
const path = require('node:path');
module.exports = ({app,db,audit,requireAuth,requireRole}) => {
  // Local DEV-only allowlist for PKM ONE shared styles and fonts; never expose a directory.
  const designAssets = new Map([
    ['tokens.css', 'tokens.css'],
    ['fonts/NotoSansThai-Regular.ttf', 'fonts/NotoSansThai-Regular.ttf'],
    ['fonts/NotoSansThai-Bold.ttf', 'fonts/NotoSansThai-Bold.ttf'],
    ['fonts/LiberationSans-Regular.ttf', 'fonts/LiberationSans-Regular.ttf'],
    ['fonts/LiberationSans-Bold.ttf', 'fonts/LiberationSans-Bold.ttf']
  ]);
  for (const [name, file] of designAssets) {
    for (const prefix of ['/one/design-system/', '/pkm-one/design-system/']) {
      app.get(prefix + name, (req, res) => {
        res.set('Cache-Control', 'no-store').set('X-Content-Type-Options', 'nosniff');
        return res.sendFile(path.join(__dirname, '..', 'pkm-one', 'design-system', file));
      });
    }
  }
  const kinds = ['project','task','artist','content','event','sponsor','budget','document'];
  const states = ['draft','review','hold','approved','done','archive'];
  const transitions = {draft:['review','hold','archive'],review:['draft','hold','approved'],hold:['draft'],approved:['done','hold'],done:['archive'],archive:['draft']};
  const sheet = process.env.PKM_ONE_SHEET_ID || '';
  if (sheet && !/^[a-zA-Z0-9_-]{20,100}$/.test(sheet)) throw Error('Invalid dashboard ID');
  db.exec(`CREATE TABLE IF NOT EXISTS one_work (
    id INTEGER PRIMARY KEY, kind TEXT NOT NULL, title TEXT NOT NULL, team TEXT NOT NULL,
    due TEXT NOT NULL, note TEXT NOT NULL, source TEXT NOT NULL, amount INTEGER,
    state TEXT NOT NULL DEFAULT 'draft', rev INTEGER NOT NULL DEFAULT 1,
    updated TEXT DEFAULT CURRENT_TIMESTAMP, actor INTEGER NOT NULL REFERENCES users(id));
    CREATE TABLE IF NOT EXISTS one_history (
    work INTEGER NOT NULL REFERENCES one_work(id),rev INTEGER NOT NULL,actor INTEGER NOT NULL REFERENCES users(id),
    state TEXT NOT NULL,reason TEXT NOT NULL, at TEXT DEFAULT CURRENT_TIMESTAMP,PRIMARY KEY(work,rev));`);
  app.use('/one', (req,res,next)=>{
    res.set('Cache-Control','no-store').set('Content-Security-Policy',"default-src 'self'; frame-ancestors 'none'; object-src 'none'; base-uri 'none'; form-action 'self'");
    next();
  });
  for(const [url,file] of [['/one','index.html'],['/one/ui.js','ui.js'],['/one/one.css','one.css']]){
    app.get(url, (req,res)=>res.sendFile(path.join(__dirname,file)));
  }
  for (const file of ['creative.html', 'creative.css', 'creative.js']) {
    const url = '/one/' + (file === 'creative.html' ? 'creative' : file);
    app.get(url, requireAuth, requireRole('owner'), (req, res) => {
      const approved = db.prepare(
        "SELECT 1 FROM users WHERE id=? AND approval_status='approved' AND mfa_enabled=1"
      ).get(req.authUser.id);
      if (!approved) return res.sendStatus(403);
      return res.sendFile(path.join(__dirname, file));
    });
  }
  const base='/api/one';
  app.use(base,requireAuth,requireRole('super_admin'),(req,res,next)=>{
    if(!db.prepare("SELECT 1 FROM users WHERE id=? AND approval_status='approved' AND mfa_enabled=1").get(req.authUser.id))
      return res.status(403).json({error:'สิทธิ์ไม่พร้อมใช้งาน'});
    next();
  });
  app.get(base+'/vault',requireRole('owner'),(req,res)=>{
    try{res.json({pages:require('./vault')(process.env.PKM_ONE_VAULT),links:require('./vault').links(process.env.PKM_ONE_VAULT)})}
    catch{res.status(503).json({error:'เปิดโฟลเดอร์ Second Brain ไม่ได้'})}
  });
  app.get(base,(req,res)=>{
    const items=db.prepare('SELECT * FROM one_work ORDER BY updated DESC,id DESC').all();
    res.json({items,transitions,owner:req.authUser.access_role==='owner',
      sheet:sheet?'https://docs.google.com/spreadsheets/d/'+sheet+'/edit#gid=202701':null});
  });
  app.get(base+'/:id/history',(req,res)=>{
    res.json(db.prepare('SELECT rev,state,reason,at,actor FROM one_history WHERE work=? ORDER BY rev DESC').all(req.params.id));
  });
  function fail(status,error){throw Object.assign(new Error(error),{oneStatus:status});}
  function field(x,max,required=false){
    if(typeof x!=='string'||x.length>max||(required&&!x.trim())) fail(400,'ตรวจความยาวและช่องที่จำเป็น');
    return x.trim();
  }
  function validate(data){
    const {kind,amount}=data;
    if(!kinds.includes(kind)) fail(400,'หมวดงานไม่ถูกต้อง');
    const due=field(data.due,10),source=field(data.source,600);
    if(due&&(!/^\d{4}-\d\d-\d\d$/.test(due)||!Number.isFinite(Date.parse(due))||new Date(due).toISOString().slice(0,10)!==due))fail(400,'วันที่ไม่ถูกต้อง');
    if(source && (!URL.canParse(source) || !['https://docs.google.com','https://drive.google.com','https://github.com','https://chatgpt.com'].includes(new URL(source).origin) || new URL(source).username || new URL(source).password)) fail(400,'ใช้ลิงก์ Google Drive, Docs, GitHub หรือ ChatGPT');
    if(kind==='budget'&&(!Number.isSafeInteger(amount)||amount<0||amount>99999999999)) fail(400,'ระบุจำนวนเงินเป็นสตางค์');
    return [kind,field(data.title,140,true),field(data.team,60,true),due,field(data.note,1800),source,kind==='budget'?amount:null];
  }
  const mutate=db.transaction((req)=>{
    const body=req.body||{},actor=req.authUser.id;
    let id=req.params.id,reason='',state='draft',rev=1;
    if(req.method==='POST'){
      id=db.prepare('INSERT INTO one_work(kind,title,team,due,note,source,amount,actor) VALUES(?,?,?,?,?,?,?,?)').run(...validate(body),actor).lastInsertRowid;
    }else{
      const prev=db.prepare('SELECT * FROM one_work WHERE id=?').get(id);
      if(!prev)fail(404,'ไม่พบรายการ');
      if(body.rev!==prev.rev)fail(409,'ข้อมูลเปลี่ยนแล้ว กรุณาโหลดใหม่');
      rev=prev.rev+1;
      if(req.method==='PUT'){
        if(prev.state!=='draft')fail(409,'แก้ไขได้เฉพาะร่าง');
        db.prepare('UPDATE one_work SET kind=?,title=?,team=?,due=?,note=?,source=?,amount=? WHERE id=?').run(...validate(body),id);
      }else{
        state=body.state;
        if(!states.includes(state)||!transitions[prev.state].includes(state))fail(409,'เปลี่ยนสถานะตามลำดับที่กำหนด');
        if(['approved','hold','archive'].includes(prev.state)||['approved','done'].includes(state)){
          if(req.authUser.access_role!=='owner')fail(403,'เฉพาะเจ้าของ');
        }
        reason=field(body.reason,360,true);
      }
      db.prepare('UPDATE one_work SET state=?,rev=?,actor=?,updated=CURRENT_TIMESTAMP WHERE id=?').run(state,rev,actor,id);
    }
    db.prepare('INSERT INTO one_history(work,rev,actor,state,reason) VALUES (?,?,?,?,?)').run(id,rev,actor,state,reason);
    audit(req,'one.'+req.method.toLowerCase(),'one_work',Number(id),{rev,state});
    return {id,rev,state};
  });
  function save(req,res,next){
    try{res.json(mutate.immediate(req));}catch(e){if(e.oneStatus)return res.status(e.oneStatus).json({error:e.message});next(e);}
  }
  app.post(base,save);
  app.put(base+'/:id',save);
  app.patch(base+'/:id',save);
};

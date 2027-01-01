'use strict';
const $=id=>document.getElementById(id);
const kinds={project:'โครงการ',task:'งาน',artist:'ศิลปินและวง',content:'คอนเทนต์',event:'กิจกรรม',sponsor:'พันธมิตร',budget:'งบประมาณ',document:'เอกสาร'};
const states={draft:'ร่าง',review:'รอตรวจ',hold:'พักงาน',approved:'อนุมัติ',done:'เสร็จแล้ว',archive:'เก็บประวัติ'};
const views={
 members:['สมาชิก','display_name primary_talent approval_status consent_status'],
 memberships:['แผนสมาชิก','display_name plan status starts_at renews_at'],
 portfolios:['พอร์ต','member_name year status media_count'],
 media:['คลังสื่อ','member_name kind portfolio_year status'],
 'employer-requests':['คำของาน','project_name talent_type preferred_date status'],
 shortlists:['รายชื่อคัดเลือก','id name organization project_request_id approval_status'],
 consents:['ความยินยอม','member_user_id consent_type granted expires_at withdrawn_at'],
 'reports/finance':['รายงานการเงิน','month currency status payment_count total_amount'],
 audit:['ประวัติระบบ','action entity_type entity_id created_at']
};
const actions={
 members:['approved','rejected'],
 memberships:['pending','active','expired','cancelled','suspended'],
 portfolios:['draft','pending_review'],
 media:['pending','approved','rejected'],
 'employer-requests':['pending','approved','rejected','closed'],
 shortlists:['approved','rejected']
};
const labels={approved:'อนุมัติ',rejected:'ปฏิเสธ',pending:'รอตรวจ',active:'ใช้งาน',expired:'หมดอายุ',cancelled:'ยกเลิก',suspended:'ระงับ',draft:'ร่าง',pending_review:'ส่งตรวจ',closed:'ปิดงาน'};
function controls(card,key,row){
 if(!actions[key]||!row.id||!db.owner)return;
 const old=['members','shortlists'].includes(key)?row.approval_status:row.status;
 if(key==='shortlists'&&!['pending','draft'].includes(old))return;
 if(key==='portfolios'&&old==='published')return;
 const select=el('select','');select.setAttribute('aria-label','สถานะใหม่');
 options(select,{'':'เลือกสถานะใหม่',...Object.fromEntries(actions[key].filter(x=>x!==old).map(x=>[x,labels[x]]))});
 const btn=el('button','บันทึกสถานะ');btn.disabled=true;
 select.onchange=()=>{btn.disabled=!select.value};
 btn.onclick=run(async()=>{
   const status=select.value;
   if(!status||!confirm('ยืนยันแก้ไขข้อมูลทดสอบ '+views[key][0]+' #'+row.id+' → '+labels[status]+' ?'))return;
   const suffix=['members','shortlists'].includes(key)?'/approval':'';
   await api('admin/'+key+'/'+row.id+suffix,'PATCH',{status,expectedStatus:old});
   await load();$('msg').textContent='บันทึกสถานะแล้ว';
 });
 card.append(select,btn);
}
async function knowledge(q,list,ver){
 const {pages,links}=await api('one/vault');
 if(ver!==seq)return;
 for(const [title,url] of links){
   if(!title.toLowerCase().includes(q))continue;
   const card=el('article',''),a=el('a',title+' ↗');
   a.href=url;a.target='_blank';a.rel='noreferrer';card.append(a);list.append(card);
 }
 for(const p of pages){
   if(!(p.title+' '+p.text).toLowerCase().includes(q))continue;
   const card=el('article',''),details=el('details','');
   details.append(el('summary',p.title),el('p',p.text));card.append(details);list.append(card);
 }
 $('count').textContent=list.children.length+' รายการ • คลังในเครื่องและทางลัดส่วนตัว ไม่มีการเขียนกลับ Drive';
 if(!pages.length&&!links.length)$('count').textContent='ยังไม่พบไฟล์คลัง เปิดทะเบียนกลางด้านบน หรือเชื่อมโฟลเดอร์ส่วนตัวตามคู่มือ';
}
function options(s,o){s.replaceChildren(...Object.entries(o).map(([v,t])=>new Option(t,v)))}
options($('kind'),{'':'ทุกหมวด',...kinds});
options($('state'),{'':'ทุกสถานะ',...states});
options($('edit').elements.kind,kinds);
options($('resource'),{'':'งานภายใน',...Object.fromEntries(Object.entries(views).map(([k,v])=>[k,v[0]+(actions[k]?'':' · อ่านเท่านั้น')]))});
const el=(tag,t)=>{const n=document.createElement(tag);n.textContent=t;return n};
let db,setup=false,current,calendar=false,seq=0;
async function api(path,method='GET',body){
 const headers={};
 if(method!=='GET'){
   headers['Content-Type']='application/json';
   headers['X-CSRF-Token']=(await api('auth/csrf')).token;
 }
 const r=await fetch('/api/'+path,{method,headers,body:JSON.stringify(body),cache:'no-store'});
 if(r.status===204)return;
 if(!r.headers.get('content-type')?.includes('application/json'))throw Error('กรุณาเปิดจากเซิร์ฟเวอร์ DEV');
 const data=await r.json();
 if(!r.ok){
   if(r.status===401&&db)location.reload();
   throw Error(data.error||'ดำเนินการไม่ได้');
 }
 return data;
}
function run(fn){return async e=>{
 e?.preventDefault();
 const b=e?.submitter||e?.currentTarget;
 if(b)b.disabled=true;
 $('error').textContent=$('msg').textContent='';
 try{await fn(e)}catch(err){$($('editor').open?'error':'msg').textContent=err.message}
 finally{if(b)b.disabled=false}
}}
$('signin').onsubmit=run(async()=>{
 const info=Object.fromEntries(new FormData($('signin')));
 const a=await api('auth/login','POST',info);
 $('signin').reset();
 $('exit').hidden=false;
 if(!['owner','super_admin'].includes(a.user.role)){
   await api('auth/logout','POST',{});$('exit').hidden=true;throw Error('เฉพาะผู้ดูแลที่ได้รับสิทธิ์');
 }
 setup=a.mfaSetupRequired;
 $('secret').textContent=setup?(await api('auth/mfa/setup','POST',{password:info.password})).secret:'';
 $('tip').textContent=setup?'เพิ่มกุญแจนี้ในแอปยืนยันตัวตน เก็บเป็นความลับ':'กรอกรหัส 6 หลัก';
 $('signin').hidden=true;$('verify').hidden=false;
});
$('verify').onsubmit=run(async()=>{
 await api('auth/mfa/'+(setup?'confirm-setup':'verify'),'POST',{code:$('verify').elements.code.value});
 $('secret').textContent='';$('verify').reset();await load();
});
$('exit').onclick=run(async()=>{await api('auth/logout','POST',{});location.reload()});
window.addEventListener('pageshow',e=>{if(e.persisted)location.reload()});
function select(state='',cal=false){
 calendar=cal;$('resource').value=$('kind').value=$('search').value='';$('state').value=state;render();
}
async function load(){
 const [data,d]=await Promise.all([api('one'),api('admin/dashboard')]);
 db=data;
 if(db.owner&&!$('resource').querySelector('[value=vault]'))$('resource').add(new Option('Second Brain','vault'));
 $('vault').hidden=!db.owner;
 $('creative').hidden=!db.owner;
 $('vault').onclick=()=>{select();$('resource').value='vault';render()};
 $('work').hidden=$('exit').hidden=false;$('auth').hidden=true;
 $('drive').href=db.sheet||'https://drive.google.com/drive/u/0/search?q=%22MASTER%20DASHBOARD%22';
 $('stats').replaceChildren();
 for(const [title,key,n] of [['งานทั้งหมด','',db.items.length],['รอตรวจ','review'],['พักงาน','hold'],['สมาชิก','members',d.memberStats.total]]){
   const btn=el('button',title);btn.append(el('b',n??db.items.filter(x=>x.state===key).length));
   btn.onclick=()=>{if(key==='members'){select();$('resource').value=key;render()}else select(key)};
   $('stats').append(btn);
 }
 await render();
}
async function render(){
 const ver=++seq,key=$('resource').value,q=$('search').value.toLowerCase().trim(),list=$('list');
 $('kind').disabled=$('state').disabled=!!key;
 list.replaceChildren();$('count').textContent='กำลังโหลด…';
 if(key){
   try{
     if(key==='vault')return await knowledge(q,list,ver);
   const data=await api('admin/'+key);
     if(ver!==seq)return;
     const rows=data[({'employer-requests':'requests','reports/finance':'report'})[key]||key];
     for(const row of rows){
       const card=el('article','');
       for(const col of views[key][1].split(' ')){
         if(row[col]!=null)card.append(el('p',col+' · '+row[col]));
       }
       if(card.textContent.toLowerCase().includes(q)){controls(card,key,row);list.append(card)}
     }
   }catch(e){if(ver===seq)$('count').textContent=e.message;return}
 }else{
   let items=db.items.filter(x=>(!$('kind').value||$('kind').value===x.kind)&&(!$('state').value||$('state').value===x.state)&&[x.title,x.team,x.note,x.due].join(' ').toLowerCase().includes(q));
   if(calendar)items=items.filter(x=>x.due&&x.state!=='archive').sort((a,b)=>a.due.localeCompare(b.due));
   for(const x of items){
     const card=el('article','');
     card.append(el('small',kinds[x.kind]+'  /  '+states[x.state]+'  ·  #'+x.id),el('h3',x.title),el('p',x.team+'  ·  '+(x.due||'ยังไม่กำหนดวัน')));
     if(x.amount!==null)card.append(el('strong',(x.amount/100).toLocaleString('th-TH',{minimumFractionDigits:2})+' บาท'));
     card.append(el('p',x.note));
     const btn=el('button','ดูงานและประวัติ');btn.onclick=run(()=>openWork(x));card.append(btn);
     if(x.source){const a=el('a','ต้นทาง ↗');a.href=x.source;a.target='_blank';a.rel='noreferrer';card.append(a)}
     list.append(card);
   }
 }
 $('count').textContent=(key?views[key][0]+' • เฉพาะข้อมูลที่ API ส่งกลับ':calendar?'เรียงตามกำหนดส่ง':'รายการงาน')+' · '+list.children.length+' รายการ';
}
for(const k of ['state','kind','resource'])$(k).onchange=render;
let timer;
$('search').oninput=()=>{clearTimeout(timer);timer=setTimeout(render,200)};
$('all').onclick=()=>select();$('calendar').onclick=()=>select('',true);
$('refresh').onclick=run(load);
$('close').onclick=()=>$('editor').close();
$('add').onclick=run(()=>openWork(null));
const f=$('edit'),g=$('decision');
f.elements.kind.onchange=()=>{$('money').hidden=f.elements.kind.value!=='budget';f.elements.amount.disabled=$('money').hidden;f.elements.amount.required=!$('money').hidden};
async function openWork(x){
 current=x;f.reset();g.reset();$('history').replaceChildren();
 $('heading').textContent=x?'#'+x.id+' • '+states[x.state]:'เพิ่มงาน';
 const locked=x&&x.state!=='draft';
 for(const input of f.elements){
   input.disabled=!!locked;
   if(x&&input.name)input.value=input.name==='amount'?(x.amount==null?'':x.amount/100):x[input.name];
 }
 f.elements.kind.onchange();if(locked)f.elements.amount.disabled=true;
 $('save').hidden=!!locked;
 const choices=x?db.transitions[x.state].filter(k=>db.owner||(!['hold','approved','archive'].includes(x.state)&&!['approved','done'].includes(k))):[];
 options(g.elements.state,Object.fromEntries(choices.map(k=>[k,states[k]])));
 g.hidden=!choices.length;$('editor').showModal();
 if(x){
   const rows=await api('one/'+x.id+'/history');
   if(current!==x)return;
   $('history').append(el('h3','ประวัติ'));
   for(const r of rows)$('history').append(el('p','v'+r.rev+' · '+states[r.state]+' · บัญชี #'+r.actor+' · '+r.at+' UTC '+r.reason));
 }
}
f.oninput=()=>{g.hidden=true};
async function saved(){
 $('editor').close();select();await load();$('msg').textContent='บันทึกแล้ว';
}
f.onsubmit=run(async()=>{
 const body=Object.fromEntries(new FormData(f));
 if(body.kind==='budget')body.amount=Math.round(Number(body.amount)*100);
 if(current)body.rev=current.rev;
 await api(current?'one/'+current.id:'one',current?'PUT':'POST',body);await saved();
});
g.onsubmit=run(async()=>{
 await api('one/'+current.id,'PATCH',{rev:current.rev,state:g.elements.state.value,reason:g.elements.reason.value});await saved();
});
(async()=>{
 const {token}=await api('auth/csrf');
 if(!token)return;
 $('msg').textContent='';$('auth').hidden=false;
 try{const a=await api('auth/me');$('exit').hidden=false;if(a.mfa.verified&&a.mfa.required)await load()}
 catch(e){if(e.message!=='Authentication required')$('msg').textContent=e.message}
})().catch(()=>{$('msg').textContent='เชื่อมต่อเซิร์ฟเวอร์ DEV ไม่ได้'});

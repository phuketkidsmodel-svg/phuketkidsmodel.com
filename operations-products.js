'use strict';
const formats=Object.freeze({profile:'Talent Profile',card:'Talent Card','comp-card':'Digital Comp Card',portfolio:'Portfolio',kit:'Digital Talent Kit'});
const version='0.4.0';
const escape=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const labels={
 th:{skills:'ทักษะที่ตรวจรับแล้ว',pending:'รอตรวจรับทักษะ',selected:'ผลงานคัดสรร',photoPending:'รอภาพที่ผ่านการตรวจรับ',work:'ผลงาน',summary:'เรื่องราวและตัวตน',notice:'ข้อมูลสมมติ · ใช้ตรวจรับภายในเท่านั้น',restriction:'ไม่อนุมัติเผยแพร่หรือใช้เชิงพาณิชย์',year:'แฟ้มผลงาน',image:'ภาพถ่าย',document:'เอกสาร',video:'วิดีโอ',audio:'เสียง',music:'ดนตรี',performance:'การแสดง',modeling:'แฟชั่นและรันเวย์',creativity:'ความคิดสร้างสรรค์',culture:'วัฒนธรรม',general:'ความสามารถทั่วไป'},
 en:{skills:'Verified skills',pending:'Verified skills pending',selected:'Selected works',photoPending:'Approved images required',work:'Work',summary:'Identity & story',notice:'SYNTHETIC DATA · INTERNAL QA ONLY',restriction:'Not approved for publication or commercial use',year:'Portfolio',image:'Photo',document:'Document',video:'Video',audio:'Audio',music:'Music',performance:'Performance',modeling:'Modeling & Runway',creativity:'Creativity',culture:'Culture',general:'General Talent'}
};
function categoryLabel(value,lang){const normalized=String(value||'').toLowerCase().trim();const map={'music':'music','performance':'performance','modeling & runway':'modeling','modeling':'modeling','creativity':'creativity','culture':'culture','general talent':'general'};return map[normalized]?labels[lang][map[normalized]]:String(value||'');}
function renderProduct(record,format,lang='th',options={}){
 if(!Object.hasOwn(formats,format)||!Object.hasOwn(labels,lang))throw Error('Unsupported format or language');
 const t=labels[lang],e=escape,assets=record.assets,hero=assets[0],isImage=x=>['image/jpeg','image/png','image/webp'].includes(x.mime_type);
 const imageSrc=options.imageSrc|| (x=>'/api/operations/assets/'+x.id+'/image');
 const logo=options.logo||'/assets/branding/phuket-kids-model-logo.png';
 const font=options.font||'/assets/fonts/LINESeedSansTH_W_Rg.woff2';
 const bold=options.bold||'/assets/fonts/LINESeedSansTH_W_Bd.woff2';
 const image=(a,cls='')=>isImage(a)?'<img class="'+cls+'" alt="'+e(t.image)+'" src="'+e(imageSrc(a))+'">':'<div class="media-tile"><small>'+e(t.work)+'</small><strong>'+e(t[a.kind]||a.kind)+'</strong></div>';
 const figure=a=>'<figure>'+image(a)+'<figcaption>'+e(a.original_name)+'</figcaption></figure>';
 const name='<p class="kicker">'+e(categoryLabel(record.category,lang))+'</p><h1>'+e(record.displayName)+'</h1><p class="year">'+e(t.year)+' · '+e(record.year||'—')+'</p>';
 const skills='<h3>'+e(t.skills)+'</h3>'+(record.skills.length?'<ul>'+record.skills.map(s=>'<li>'+e(s)+'</li>').join('')+'</ul>':'<p class="quiet">'+e(t.pending)+'</p>');
 const cover=assets.find(isImage)||hero;
 const profile='<div class="profile-grid"><div>'+name+skills+'</div>'+figure(cover)+'</div>';
 const card='<div class="card-grid"><div>'+name+skills+'</div>'+figure(cover)+'</div>';
 const photos=assets.filter(isImage).slice(0,5);
 const comp='<div>'+name+'</div>'+(photos.length?'<div class="comp-grid">'+photos.map(figure).join('')+'</div>':'<p class="media-tile">'+e(t.photoPending)+'</p>');
 const portfolio=name+'<h3>'+e(t.selected)+'</h3><div class="works-grid">'+assets.map(figure).join('')+'</div>';
 const contents={profile,card,'comp-card':comp,portfolio};
 const brand='<header><img class="logo" src="'+e(logo)+'" alt="PKM"><div><strong>PHUKET KIDS MODEL</strong><small>YOUTH CREATIVE PLATFORM</small></div></header>';
 const section=k=>'<section class="sheet '+k+'">'+brand+'<div class="section-label"><span>'+e(formats[k])+'</span><span class="stripe"></span></div>'+contents[k]+'<footer><span>'+e(t.notice)+'</span><span>'+e(t.restriction)+'</span></footer></section>';
 const body=format==='kit'?Object.keys(contents).map(section).join(''):section(format);
 return '<!doctype html><html lang="'+lang+'"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>'+formats[format]+'</title><style>'+
 '@font-face{font-family:PKM;src:url("'+e(font)+'") format("woff2");font-weight:400}@font-face{font-family:PKM;src:url("'+e(bold)+'") format("woff2");font-weight:700}'+
 '*{box-sizing:border-box}body{margin:0;background:#0C1018;color:#F7F7F7;font:16px/1.55 PKM,Arial,sans-serif;overflow-wrap:anywhere}main{max-width:1080px;margin:auto;padding:32px}header{display:flex;gap:12px;align-items:center;padding-bottom:22px;border-bottom:1px solid #ffffff25}header strong{letter-spacing:.09em;font-size:15px}header small{display:block;font-size:11px;letter-spacing:.05em;color:#C5C9D2}.logo{width:48px;height:auto;object-fit:contain}.sheet{padding:32px;background:#11151e;margin:0 0 20px;border:1px solid #ffffff18}.section-label{display:flex;align-items:center;justify-content:space-between;gap:12px;font-size:13px;color:#C5C9D2;letter-spacing:.12em;text-transform:uppercase;margin:24px 0}.stripe{height:3px;width:74px;flex-shrink:0;background:linear-gradient(90deg,#00B9E5,#72BC39,#FFC400,#FF8515,#ED294C,#D82B8D)}h1{font-size:clamp(28px,5vw,54px);line-height:1.16;margin:10px 0;font-weight:700}h3{font-size:17px;margin:22px 0 9px}.kicker{font-size:15px;color:#F7F7F7;margin:0}.year,.quiet,figcaption{color:#C5C9D2}ul{padding-left:20px}figure{margin:0;min-width:0;break-inside:avoid}figure img{display:block;width:100%;height:320px;object-fit:contain;background:#0C1018}figcaption{font-size:13px;margin-top:7px}.profile-grid,.card-grid{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1.2fr);gap:30px;align-items:center}.card-grid{grid-template-columns:minmax(0,1.2fr) minmax(0,1fr)}.comp-grid,.works-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:16px}.comp-grid figure:first-child{grid-row:span 2}.comp-grid figure:first-child img{height:480px}.comp-grid figure img,.works-grid figure img{height:200px}.media-tile{min-height:120px;background:#1a2230;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:8px;padding:16px;text-align:center}.media-tile small{color:#C5C9D2}.media-tile strong{font-size:18px}footer{border-top:1px solid #ffffff25;margin-top:30px;padding-top:14px;display:flex;flex-wrap:wrap;justify-content:space-between;gap:8px;font-size:11px;color:#C5C9D2}'+
 '@media(max-width:560px){main{padding:12px}.sheet{padding:18px}.profile-grid,.card-grid{grid-template-columns:1fr;gap:14px}.comp-grid,.works-grid{gap:10px}figure img{height:240px}.comp-grid figure:first-child img{height:270px}.comp-grid figure img,.works-grid figure img{height:120px}}'+
 '@page{size:A4;margin:12mm}@media print{html,body{background:#0C1018;print-color-adjust:exact;-webkit-print-color-adjust:exact}main{padding:0;max-width:none}.sheet{border:0;margin:0;padding:16px;break-before:page}.sheet:first-child{break-before:auto}h1{font-size:34px}.profile-grid,.card-grid{gap:16px}figure img{height:240px}.comp-grid figure:first-child img{height:350px}.comp-grid figure img,.works-grid figure img{height:145px}header,footer,figure{break-inside:avoid}footer{font-size:10px}}'+
 '</style></head><body><main>'+body+'</main></body></html>';
}
module.exports={formats,version,renderProduct};

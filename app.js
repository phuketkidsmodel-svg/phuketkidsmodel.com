// Edit category names, descriptions, colors and image paths here.
const categories=[['Music & Performance','ดนตรีและการแสดง','music','#a71938','♫'],['Creative Arts','ศิลปะและความคิดสร้างสรรค์','arts','#a51c68','✎'],['Culture','วัฒนธรรมและภูมิปัญญา','culture','#946000','◇'],['Innovation','นวัตกรรมและการเรียนรู้','innovation','#0066a8','↗'],['Sports','กีฬาและสุขภาพ','sports','#a64b00','☆'],['Other Talents','ความสามารถอื่น ๆ','other','#387500','✧']];
let language='th',offset=0;const $=id=>document.getElementById(id);const cards=$('cards');function render(){cards.replaceChildren();const q=$('query').value.trim().toLowerCase();const ordered=categories.slice(offset).concat(categories.slice(0,offset));const matches=ordered.filter(c=>c.slice(0,2).join(' ').toLowerCase().includes(q));$('empty').hidden=matches.length>0;for(const c of matches){const b=document.createElement('button');b.className='card';b.style.setProperty('--card-color',c[3]);b.style.setProperty('--photo',`url('assets/owner.jpg')`);for(const [tag,cls,value] of [['span','icon',c[4]],['strong','',c[0]],['small','',language==='th'?c[1]:'Explore this category'],['span','arrow','→']]){const el=document.createElement(tag);el.className=cls;el.textContent=value;b.append(el)}b.onclick=()=>{$('detailTitle').textContent=c[0];$('detailText').textContent=language==='th'?`${c[1]} — รอเผยแพร่ผลงานที่ได้รับอนุญาตจากผู้ปกครอง`:'Approved portfolios will appear here.';$('detail').showModal()};cards.append(b)}}render();$('query').oninput=render;$('prev').onclick=()=>{offset=(offset+5)%6;render()};$('next').onclick=()=>{offset=(offset+1)%6;render()};$('searchToggle').onclick=()=>{$('searchBox').hidden=!$('searchBox').hidden;if(!$('searchBox').hidden){$('talents').scrollIntoView();$('query').focus()}};$('lang').onclick=()=>{language=language==='th'?'en':'th';document.documentElement.lang=language;document.querySelectorAll('[data-th][data-en]').forEach(el=>el.textContent=el.dataset[language]);render()};const menu=document.querySelector('.menu');menu.onclick=()=>{const open=$('nav').classList.toggle('open');menu.setAttribute('aria-expanded',String(open))};$('nav').addEventListener('click',()=>{$('nav').classList.remove('open');menu.setAttribute('aria-expanded','false')});$('close').onclick=()=> $('detail').close();$('detailJoin').onclick=()=> $('detail').close();
document.addEventListener('keydown',event=>{if(event.key==='Escape'&&$('nav').classList.contains('open')){$('nav').classList.remove('open');menu.setAttribute('aria-expanded','false');menu.focus()}});
const socialAccounts=[
  {platform:'facebook',label:'Facebook',url:'https://www.facebook.com/PhuketKidsModel',icon:'assets/social/facebook-f.svg'},
  {platform:'instagram',label:'Instagram',url:'https://www.instagram.com/phuketkidsmodel/',icon:'assets/social/instagram.svg'},
  {platform:'x',label:'X',url:'https://x.com/phuketkidsmodel',icon:'assets/social/x-twitter.svg'},
  {platform:'youtube',label:'YouTube',url:'https://www.youtube.com/@phuketkidsmodel3503',icon:'assets/social/youtube.svg'},
  {platform:'tiktok',label:'TikTok',url:null},
  {platform:'line',label:'LINE',url:null}
];
const socialLinks=document.querySelector('.social-links');
socialLinks.replaceChildren();
socialLinks.setAttribute('role','group');
socialLinks.setAttribute('aria-label','Social media');
for(const account of socialAccounts){
  if(!account.url)continue;
  const link=document.createElement('a');
  link.href=account.url;
  link.target='_blank';
  link.rel='noopener noreferrer';
  link.dataset.platform=account.platform;
  link.setAttribute('aria-label',`Phuket Kids Model on ${account.label}`);
  const icon=document.createElement('img');
  icon.src=account.icon;
  icon.alt='';
  icon.setAttribute('aria-hidden','true');
  link.append(icon);
  socialLinks.append(link);
}
const facebookAccount=socialAccounts.find(account=>account.platform==='facebook');
document.querySelector('#join .pill').href=facebookAccount.url;
document.querySelector('footer > span').textContent='PHUKET KIDS MODEL © 2026';

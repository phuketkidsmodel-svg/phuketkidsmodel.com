// Edit category text and colors here.
const categories=[
  ['Music & Performance','ดนตรีและการแสดง','music','#A51D40'],
  ['Creative Arts','ศิลปะและความคิดสร้างสรรค์','arts','#942563'],
  ['Culture','วัฒนธรรมและภูมิปัญญา','culture','#95751C'],
  ['Innovation','นวัตกรรมและการเรียนรู้','innovation','#126C85'],
  ['Sports','กีฬาและสุขภาพ','sports','#A85B18'],
  ['Other Talents','ความสามารถอื่น ๆ','other','#42752B']
];
const categoryIconPaths={
  music:['M9 18V5l12-2v13','M9 9l12-2','M5 21a2 2 0 1 0 0-4 2 2 0 0 0 0 4Z','M17 19a2 2 0 1 0 0-4 2 2 0 0 0 0 4Z'],
  arts:['M12 20h9','M16.5 3.5a2.1 2.1 0 0 1 3 3L8 18l-4 1 1-4Z','m15 5 3 3'],
  culture:['M3 21h18','M6 18v-7','M10 18v-7','M14 18v-7','M18 18v-7','M4 10h16','M12 3 3 7v3h18V7Z'],
  innovation:['M9 18h6','M10 22h4','M8.2 14.5A7 7 0 1 1 15.8 14.5c-1.1.9-1.8 2-1.8 3.5h-4c0-1.5-.7-2.6-1.8-3.5Z','M12 2v2','M4.93 4.93l1.42 1.42','M19.07 4.93l-1.42 1.42'],
  sports:['M8 21h8','M12 17v4','M7 4h10v5a5 5 0 0 1-10 0V4Z','M7 7H4v2a4 4 0 0 0 4 4','M17 7h3v2a4 4 0 0 1-4 4'],
  other:['m12 3 1.9 5.8L20 11l-6.1 2.2L12 19l-1.9-5.8L4 11l6.1-2.2L12 3Z','m19 14 1 2.5 2.5 1-2.5 1L19 21l-1-2.5-2.5-1 2.5-1 1-2.5Z']
};
let language='th',offset=0;
const $=id=>document.getElementById(id);
const cards=$('cards');
function render(){
  cards.replaceChildren();
  const q=$('query').value.trim().toLowerCase();
  const ordered=categories.slice(offset).concat(categories.slice(0,offset));
  const matches=ordered.filter(c=>c.slice(0,2).join(' ').toLowerCase().includes(q));
  $('empty').hidden=matches.length>0;
  for(const c of matches){
    const button=document.createElement('button');
    button.className='card';
    button.dataset.category=c[2];
    button.style.setProperty('--card-color',c[3]);
    const icon=document.createElementNS('http://www.w3.org/2000/svg','svg');
    icon.classList.add('icon');
    icon.setAttribute('viewBox','0 0 24 24');
    icon.setAttribute('aria-hidden','true');
    icon.setAttribute('focusable','false');
    for(const d of categoryIconPaths[c[2]]){
      const path=document.createElementNS('http://www.w3.org/2000/svg','path');
      path.setAttribute('d',d);
      icon.append(path);
    }
    const title=document.createElement('strong');
    title.textContent=c[0];
    const description=document.createElement('small');
    description.textContent=language==='th'?c[1]:'Explore this category';
    const arrow=document.createElement('span');
    arrow.className='arrow';
    arrow.setAttribute('aria-hidden','true');
    arrow.textContent='→';
    button.append(icon,title,description,arrow);
    button.onclick=()=>{
      $('detailTitle').textContent=c[0];
      $('detailText').textContent=language==='th'?`${c[1]} — รอเผยแพร่ผลงานที่ได้รับอนุญาตจากผู้ปกครอง`:'Approved portfolios will appear here.';
      $('detail').showModal();
    };
    cards.append(button);
  }
}
render();
$('query').oninput=render;
$('prev').onclick=()=>{offset=(offset+categories.length-1)%categories.length;render()};
$('next').onclick=()=>{offset=(offset+1)%categories.length;render()};
$('searchToggle').onclick=()=>{
  $('searchBox').hidden=!$('searchBox').hidden;
  if(!$('searchBox').hidden){$('talents').scrollIntoView();$('query').focus()}
};
$('lang').onclick=()=>{
  language=language==='th'?'en':'th';
  document.documentElement.lang=language;
  document.querySelectorAll('[data-th][data-en]').forEach(el=>el.textContent=el.dataset[language]);
  render();
};
const menu=document.querySelector('.menu');
menu.onclick=()=>{
  const open=$('nav').classList.toggle('open');
  menu.setAttribute('aria-expanded',String(open));
};
$('nav').addEventListener('click',()=>{
  $('nav').classList.remove('open');
  menu.setAttribute('aria-expanded','false');
});
$('close').onclick=()=>$('detail').close();
$('detailJoin').onclick=()=>$('detail').close();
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

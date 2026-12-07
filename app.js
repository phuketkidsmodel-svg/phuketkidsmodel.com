// Edit category text and colors here.
const assetBase=new URL('.',document.currentScript.src);
const categories=[
  ['Fashion','สไตล์และการสร้างสรรค์ลุค','fashion','#A51D40','assets/images/journey/fashion/fashion-cover.jpg','Personal style and creative looks'],
  ['Media','สื่อ การเล่าเรื่อง และการแสดง','media','#942563','assets/images/journey/media/media-cover.jpg','Media, storytelling and performance'],
  ['Music','เสียง ดนตรี และการแสดงบนเวที','music','#95751C','assets/images/journey/music/music-cover.jpg','Music, sound and stage performance'],
  ['Culture','วัฒนธรรมและชุมชนสร้างสรรค์','culture','#126C85','assets/images/journey/culture/culture-cover.jpg','Culture and a creative community'],
  ['Learning','ผู้เรียนรู้ที่กำลังค้นพบตัวเอง','learning','#A85B18','assets/images/journey/hero/journey-hero.jpg','Learning and personal discovery'],
  ['Community','การร่วมมือในชุมชนสร้างสรรค์','community','#42752B','assets/images/journey/community/community-cover.jpg','Working together in community']
];
const categoryIconPaths={
  fashion:['M8 4 12 2l4 2 3 5-3 2-1-2v11H9V9l-1 2-3-2Z','M9 9h6'],
  media:['M3 7h18v12H3Z','M7 3h10','M8 12l4-2 4 2-4 2Z'],
  music:['M9 18V5l12-2v13','M9 9l12-2','M5 21a2 2 0 1 0 0-4 2 2 0 0 0 0 4Z','M17 19a2 2 0 1 0 0-4 2 2 0 0 0 0 4Z'],
  culture:['M3 21h18','M6 18v-7','M10 18v-7','M14 18v-7','M18 18v-7','M4 10h16','M12 3 3 7v3h18V7Z'],
  learning:['M9 18h6','M10 22h4','M8.2 14.5A7 7 0 1 1 15.8 14.5c-1.1.9-1.8 2-1.8 3.5h-4c0-1.5-.7-2.6-1.8-3.5Z','M12 2v2','M4.93 4.93l1.42 1.42','M19.07 4.93l-1.42 1.42'],
  community:['M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2','M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8Z','M22 21v-2a4 4 0 0 0-3-3.87','M16 3.13a4 4 0 0 1 0 7.75']
};
let language='th',offset=0;
const $=id=>document.getElementById(id);
const cards=$('cards');
function render(){
  if(!cards) return;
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
    const image=document.createElement('img');
    image.className='card__image';
    image.src=c[4];
    image.alt='';
    image.setAttribute('aria-hidden','true');
    image.loading='lazy';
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
    description.textContent=language==='th'?c[1]:c[5];
    const arrow=document.createElement('span');
    arrow.className='arrow';
    arrow.setAttribute('aria-hidden','true');
    arrow.textContent='→';
    button.append(image,icon,title,description,arrow);
    button.onclick=()=>{
      window.location.href=`journey/${c[2]}.html`;
    };
    cards.append(button);
  }
}
render();
if($('query')) $('query').oninput=()=>{
  if(cards){
    render();
    return;
  }
  const query=$('query').value.trim().toLowerCase();
  const items=[...document.querySelectorAll('[data-search-item]')];
  let matches=0;
  for(const item of items){
    const searchable=`${item.dataset.searchItem} ${item.textContent}`.toLowerCase();
    item.hidden=!searchable.includes(query);
    if(!item.hidden)matches++;
  }
  if($('empty')) $('empty').hidden=matches>0;
};
if($('prev')) $('prev').onclick=()=>{offset=(offset+categories.length-1)%categories.length;render()};
if($('next')) $('next').onclick=()=>{offset=(offset+1)%categories.length;render()};
if($('searchToggle')&&$('searchBox')) $('searchToggle').onclick=()=>{
  $('searchBox').hidden=!$('searchBox').hidden;
  $('searchToggle').setAttribute('aria-expanded',String(!$('searchBox').hidden));
  if(!$('searchBox').hidden){
    ($('talents')||$('cultureCategories')||$('searchBox')).scrollIntoView();
    $('query').focus();
  }
};
if($('lang')) $('lang').onclick=()=>{
  language=language==='th'?'en':'th';
  document.documentElement.lang=language;
  document.querySelectorAll('[data-th][data-en]').forEach(el=>el.textContent=el.dataset[language]);
  document.querySelectorAll('[data-alt-th][data-alt-en]').forEach(el=>el.alt=el.dataset[language==='th'?'altTh':'altEn']);
  document.querySelectorAll('[data-aria-th][data-aria-en]').forEach(el=>el.setAttribute('aria-label',el.dataset[language==='th'?'ariaTh':'ariaEn']));
  document.querySelectorAll('[data-content-th][data-content-en]').forEach(el=>el.content=el.dataset[language==='th'?'contentTh':'contentEn']);
  document.querySelectorAll('[data-placeholder-th][data-placeholder-en]').forEach(el=>{
    el.placeholder=language==='th'?el.dataset.placeholderTh:el.dataset.placeholderEn;
  });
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
if($('close')) $('close').onclick=()=>$('detail').close();
if($('detailJoin')) $('detailJoin').onclick=()=>$('detail').close();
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
  icon.src=new URL(account.icon,assetBase).href;
  icon.alt='';
  icon.setAttribute('aria-hidden','true');
  link.append(icon);
  socialLinks.append(link);
}
const facebookAccount=socialAccounts.find(account=>account.platform==='facebook');
const joinButton=document.querySelector('#join .pill');
if(joinButton) joinButton.href=facebookAccount.url;
document.querySelector('footer > span').textContent='PHUKET KIDS MODEL © 2026';

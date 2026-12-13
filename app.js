// Edit category text and colors here.
const assetBase=new URL('.',document.currentScript.src);
const categories=[
  ["modeling","นางแบบ นายแบบ และแฟชั่นโชว์","เดินแบบรันเวย์ ถ่ายแฟชั่น และนำเสนอเสื้อผ้า","Modeling & Runway","Runway modeling, fashion photography and garment presentation.","#67466e"],
  ["pageants","เวทีประกวดและนางงาม","แนะนำตัว ตอบคำถาม และแสดงความสามารถตามกติกาเวที","Pageants & Competitions","Introductions, interviews and talent rounds according to event rules.","#775626"],
  ["thai-music","วงดนตรีไทย","วงปี่พาทย์ วงเครื่องสาย และวงมโหรี","Thai Music Ensembles","Piphat, khruang sai and mahori ensembles.","#6a4d37"],
  ["music","วงดนตรีสากล","วงอะคูสติก วงป๊อป–ร็อก และวงบรรเลงแจ๊ส","Contemporary & International Bands","Acoustic groups, pop and rock bands, and jazz ensembles.","#285a67"],
  ["vocals","ขับร้องและร้องเพลง","เพลงไทย ลูกทุ่ง ลูกกรุง และเพลงสากล ร้องเดี่ยวหรือร้องกลุ่ม","Singing & Vocals","Thai songs, luk thung, luk krung and international repertoire, solo or in groups.","#6e445c"],
  ["folk","หมอลำและการแสดงพื้นบ้าน","ลำกลอน ลำเรื่องต่อกลอน และการแสดงประกอบแคน","Mor Lam & Folk Performance","Lam klon verse, lam rueang narrative performance and khaen accompaniment.","#795032"],
  ["dance","การเต้นร่วมสมัยและโชว์","ฮิปฮอป แดนซ์คัฟเวอร์ และโชว์เต้นเป็นทีม","Contemporary Dance & Shows","Hip-hop, dance covers and group choreography.","#814557"],
  ["thai-dance","รำไทยและนาฏศิลป์","รำไทย ระบำ โขน และโนรา ศิลปะการแสดงของภาคใต้","Thai Dance & Dance-Drama","Ram Thai, rabam, khon and Nora dance-drama from southern Thailand.","#375f55"],
  ["performance","ละครและงานหน้ากล้อง","ละครเวที การแสดงหน้ากล้อง โฆษณา และวิดีโอ","Acting for Stage & Screen","Stage acting, on-camera performance, commercials and video.","#3b5680"]
];
const categoryIconPaths={
  "modeling":["M5 20 10 4h4l5 16M8 12h8M3 20h18"],
  "pageants":["m3 6 4 5 5-7 5 7 4-5-2 11H5L3 6Zm3 14h12"],
  "thai-music":["M4 8h16v8H4zM7 8v8m3-8v8m4-8v8m3-8v8M3 19h18"],
  "music":["M9 18V5l12-2v13","M9 9l12-2","M5 21a2 2 0 1 0 0-4 2 2 0 0 0 0 4Z","M17 19a2 2 0 1 0 0-4 2 2 0 0 0 0 4Z"],
  "vocals":["M9 5a3 3 0 0 1 6 0v6a3 3 0 0 1-6 0V5Z","M6 10v1a6 6 0 0 0 12 0v-1m-6 7v4m-4 0h8"],
  "folk":["M7 8v12m3-15v15m4-17v17m3-13v13M5 14h14"],
  "dance":["M12 3a2 2 0 1 0 0 4 2 2 0 0 0 0-4Z","M10 8l-3 5 3 2-3 6","M14 8l3 5-3 2 3 6","M7 13l-3-2","M17 13l3-2"],
  "thai-dance":["m12 3 3 4-3 4-3-4 3-4Zm0 8 5 4 3-3m-8-1-5 4-3-3m8-1v5m0 0-4 5m4-5 4 5"],
  "performance":["M3 7h18v12H3Z","M7 3h10","M8 12l4-2 4 2-4 2Z"]
};
let language='th';
try {
  const savedLanguage=localStorage.getItem('pkm-language');
  if(savedLanguage==='th'||savedLanguage==='en') language=savedLanguage;
} catch {}
const languageText={
  th:{loadingDashboard:'กำลังโหลดข้อมูลแผงควบคุม…',loadingData:'กำลังโหลดข้อมูล…',couldNotLoadDashboard:'ไม่สามารถโหลดข้อมูลแผงควบคุมได้',couldNotLoadData:'ไม่สามารถโหลดข้อมูลได้',adminUnavailable:'ระบบหลังบ้านไม่พร้อมใช้งาน โปรดโหลดหน้าใหม่หรือติดต่อฝ่ายสนับสนุน',searchPlaceholder:'ค้นหาโปรไฟล์ตัวอย่าง',joinCta:'ร่วมกับเรา'},
  en:{loadingDashboard:'Loading dashboard data…',loadingData:'Loading data…',couldNotLoadDashboard:'Could not load dashboard',couldNotLoadData:'Could not load data',adminUnavailable:'Admin API is unavailable. Reload the page or contact support.',searchPlaceholder:'Search mock profiles',joinCta:'JOIN PKM'}
};
function translateLanguageText(key){return languageText[language]?.[key]||key;}
window.PKM_I18N={get:translateLanguageText,getLanguage:()=>language};
const directTranslations={
  'TH':'TH','EN':'EN','PKM Admin':'PKM Admin','Administrator sign in':'เข้าสู่ระบบผู้ดูแล','Secure Admin Access':'การเข้าสู่ระบบผู้ดูแลอย่างปลอดภัย','SECURE ADMIN ACCESS':'การเข้าสู่ระบบผู้ดูแลอย่างปลอดภัย','Email':'อีเมล','Password':'รหัสผ่าน','Sign in':'เข้าสู่ระบบ','Confirm password':'ยืนยันรหัสผ่าน','Set up authenticator':'ตั้งค่า Authenticator','Authenticator code':'รหัสจาก Authenticator','Verify code':'ยืนยันรหัส','Loading dashboard data…':'กำลังโหลดข้อมูลแผงควบคุม…','Loading data…':'กำลังโหลดข้อมูล…','Could not load dashboard':'ไม่สามารถโหลดข้อมูลแผงควบคุม','Could not load data':'ไม่สามารถโหลดข้อมูล','Admin Dashboard':'แผงควบคุมผู้ดูแล','Membership Overview':'ภาพรวมสมาชิก','Member Growth · Last 6 Months':'การเติบโตของสมาชิก · 6 เดือนล่าสุด','Recent Applications':'คำสมัครล่าสุด','Upcoming Renewals · 30 Days':'รอบต่ออายุที่กำลังจะมาถึง · 30 วัน','Portfolio Update Status':'สถานะการอัปเดตแฟ้มผลงาน','Employer Requests':'คำขอผู้ว่าจ้าง','Storage Usage':'การใช้พื้นที่จัดเก็บ','System Notifications':'การแจ้งเตือนระบบ','Member Database':'ฐานข้อมูลสมาชิก','Member':'สมาชิก','Members':'สมาชิก','Portfolios':'แฟ้มผลงาน','Media Review':'ตรวจสอบสื่อ','Payments':'การชำระเงิน','Shortlists':'รายการคัดเลือก','Consents':'ความยินยอม','Recent Activity':'กิจกรรมล่าสุด','Settings':'การตั้งค่า','Organization':'ชื่อองค์กร / หน่วยงาน','Contact':'อีเมลสำหรับติดต่อ','Talent':'ความสามารถ','Preferred date':'วันที่ต้องการจัดกิจกรรม','Status':'สถานะ','Search members':'ค้นหาสมาชิก','Every talent deserves a stage.':'ทุกความสามารถควรได้รับโอกาส','Find your own stage.':'ค้นพบเวทีของคุณ','EXPLORE TALENTS':'สำรวจความสามารถ','TALENT SPOTLIGHT':'TALENT SPOTLIGHT','MORE THAN A PLATFORM':'มากกว่าแพลตฟอร์ม','More than a platform.':'มากกว่าแพลตฟอร์ม','What’s next?':'แล้วต่อไปคืออะไร','OPPORTUNITIES':'โอกาส','FEATURED PERFORMANCE':'ผลงานเด่น','PHOTO GALLERY':'คลังภาพ','VIDEO PORTFOLIO':'แฟ้มผลงานวิดีโอ','AUDIO PORTFOLIO':'แฟ้มผลงานเสียง','ACHIEVEMENTS':'ผลงานและรางวัล','PORTFOLIO TIMELINE':'เส้นเวลาผลงาน','CONTACT':'การติดต่อ','Photo Gallery':'คลังภาพ','Video Portfolio':'แฟ้มผลงานวิดีโอ','Audio Portfolio':'แฟ้มผลงานเสียง','Achievements':'ผลงานและรางวัล','Portfolio Timeline':'เส้นเวลาผลงาน','Featured Performance Preview':'ตัวอย่างการแสดงเด่น','Mock profile<br>3:4 portrait':'ข้อมูลตัวอย่าง<br>โปรไฟล์ภาพ 3:4','Mock profile · 3:4 portrait':'ข้อมูลตัวอย่าง · โปรไฟล์ภาพ 3:4','Mock Guitarist · Professional Title':'นักกีตาร์ตัวอย่าง · ตำแหน่งอาชีพ','Professional Title':'ตำแหน่งอาชีพ','Learning &amp; Development':'การเรียนรู้และพัฒนา','Learning & Development':'การเรียนรู้และพัฒนา'};
const $=id=>document.getElementById(id);
const cards=$('cards');
function render(){
  if(!cards) return;
  cards.replaceChildren();
  const q=$('query').value.trim().toLowerCase();
  const matches=categories.filter(([,th,thaiDescription,en,englishDescription])=>
    [th,thaiDescription,en,englishDescription].join(' ').toLowerCase().includes(q)
  );
  $('empty').hidden=matches.length>0;
  for(const [category,th,thaiDescription,en,englishDescription,color] of matches){
    const card=document.createElement('a');
    card.className='card';
    card.href=new URL(`talent-discovery.html#${category}`,assetBase);
    card.dataset.category=category;
    card.style.setProperty('--card-color',color);
    const icon=document.createElementNS('http://www.w3.org/2000/svg','svg');
    icon.classList.add('icon');
    icon.setAttribute('viewBox','0 0 24 24');
    icon.setAttribute('aria-hidden','true');
    icon.setAttribute('focusable','false');
    for(const d of categoryIconPaths[category]){
      const path=document.createElementNS('http://www.w3.org/2000/svg','path');
      path.setAttribute('d',d);
      icon.append(path);
    }
    const title=document.createElement('strong');
    title.textContent=language==='th'?th:en;
    const description=document.createElement('small');
    description.textContent=language==='th'?thaiDescription:englishDescription;
    const arrow=document.createElement('span');
    arrow.className='arrow';
    arrow.setAttribute('aria-hidden','true');
    arrow.textContent='→';
    card.append(icon,title,description,arrow);
    cards.append(card);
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
if($('searchToggle')&&$('searchBox')) $('searchToggle').onclick=()=>{
  $('searchBox').hidden=!$('searchBox').hidden;
  $('searchToggle').setAttribute('aria-expanded',String(!$('searchBox').hidden));
  if(!$('searchBox').hidden){
    ($('talents')||$('cultureCategories')||$('searchBox')).scrollIntoView();
    $('query').focus();
  }
};
function applyLanguage(nextLanguage,persist=true){
  language=nextLanguage==='en'?'en':'th';
  document.documentElement.lang=language;
  document.querySelectorAll('[data-th][data-en]').forEach(el=>{
    el.textContent=el.dataset[language];
  });
  document.querySelectorAll('h1,h2,h3,h4,p,span,label,button,option,th,td,a,li,footer').forEach(el=>{
    if(el.children.length===0&&!el.hasAttribute('data-th')&&!el.hasAttribute('data-en')){
      const text=el.textContent.trim();
      if(language==='th'&&directTranslations[text]) el.textContent=directTranslations[text];
      if(language==='en'){
        const englishEntry=Object.entries(directTranslations).find(([,thai])=>thai===text);
        if(englishEntry) el.textContent=englishEntry[0];
      }
    }
  });
  document.querySelectorAll('option[data-th][data-en]').forEach(el=>{
    el.textContent=el.dataset[language];
  });
  document.querySelectorAll('[data-alt-th][data-alt-en]').forEach(el=>{
    el.alt=el.dataset[language==='th'?'altTh':'altEn'];
  });
  document.querySelectorAll('[data-aria-th][data-aria-en]').forEach(el=>{
    el.setAttribute('aria-label',el.dataset[language==='th'?'ariaTh':'ariaEn']);
  });
  document.querySelectorAll('[data-content-th][data-content-en]').forEach(el=>{
    el.content=el.dataset[language==='th'?'contentTh':'contentEn'];
  });
  document.querySelectorAll('[data-placeholder-th][data-placeholder-en]').forEach(el=>{
    el.placeholder=el.dataset[language==='th'?'placeholderTh':'placeholderEn'];
  });
  document.querySelectorAll('input[placeholder]:not([data-placeholder-th]):not([data-placeholder-en])').forEach(el=>{
    if(el.dataset.pkmPlaceholder) el.placeholder=el.dataset.pkmPlaceholder;
  });
  const langButton=$('lang');
  if(langButton){
    if(!langButton.classList.contains('language-switcher')){
      const switcher=document.createElement('div');
      switcher.id='lang';
      switcher.className='language-switcher';
      switcher.setAttribute('role','group');
      switcher.setAttribute('aria-label',language==='th'?'เลือกภาษา':'Language');
      switcher.innerHTML='<button type="button" data-language="th">TH</button><span aria-hidden="true">|</span><button type="button" data-language="en">EN</button>';
      langButton.replaceWith(switcher);
      switcher.querySelectorAll('[data-language]').forEach(button=>{
        button.addEventListener('click',()=>applyLanguage(button.dataset.language,true));
      });
    }
    const switcher=$('lang');
    switcher.setAttribute('aria-label',language==='th'?'เลือกภาษา':'Language');
    switcher.querySelectorAll('[data-language]').forEach(button=>{
      const active=button.dataset.language===language;
      button.classList.toggle('is-active',active);
      button.setAttribute('aria-pressed',String(active));
    });
  }
  document.querySelectorAll('a.pill').forEach(link=>{
    if(link.dataset.joinCta==='true'||(link.closest('.actions')&&link.getAttribute('href')?.includes('#join'))){
      link.textContent=language==='th'?'ร่วมกับเรา':'JOIN PKM';
    }
  });
  renderMembershipMenu();
  if(persist){
    try{localStorage.setItem('pkm-language',language);}catch{}
  }
  render();
}
if($('lang')){
  if($('lang').tagName==='BUTTON') $('lang').onclick=()=>applyLanguage(language==='th'?'en':'th',true);
}
function renderMembershipMenu(){
  const membershipUrl=new URL('membership.html',assetBase);
  document.querySelectorAll('.actions').forEach(actions=>{
    if(actions.querySelector('[data-pkm-membership-menu]')) return;
    const joinLink=[...actions.querySelectorAll('a.pill')].find(link=>
      link.textContent.trim().includes('JOIN PKM')||
      link.textContent.trim().includes('ร่วมกับเรา')||
      link.getAttribute('href')?.includes('#join')
    );
    if(!joinLink) return;

    const menu=document.createElement('div');
    menu.className='pkm-membership-menu';
    menu.dataset.pkmMembershipMenu='true';
    menu.innerHTML=`
      <button type="button" class="pkm-membership-menu__trigger pill" aria-haspopup="menu" aria-expanded="false">
        <span data-membership-trigger>${language==='th'?'ร่วมกับเรา':'JOIN PKM'}</span>
      </button>
      <div class="pkm-membership-menu__panel" role="menu" hidden>
        <a role="menuitem" href="${membershipUrl}#register" data-membership-action="register"></a>
        <a role="menuitem" href="${membershipUrl}#benefits" data-membership-action="benefits"></a>
        <a role="menuitem" href="${membershipUrl}#login" data-membership-action="login"></a>
        <a role="menuitem" href="${membershipUrl}#login" data-membership-action="portfolio"></a>
        <a role="menuitem" href="${membershipUrl}#login" data-membership-action="renew"></a>
      </div>`;

    const trigger=menu.querySelector('.pkm-membership-menu__trigger');
    const panel=menu.querySelector('.pkm-membership-menu__panel');
    const panelId=`pkm-membership-panel-${Math.random().toString(36).slice(2)}`;
    panel.id=panelId;
    trigger.setAttribute('aria-controls',panelId);

    const closeMenu=(returnFocus=false)=>{
      panel.hidden=true;
      trigger.setAttribute('aria-expanded','false');
      if(returnFocus) trigger.focus();
    };

    const openMenu=(focusFirst=false)=>{
      panel.hidden=false;
      trigger.setAttribute('aria-expanded','true');
      if(focusFirst){
        const first=[...panel.querySelectorAll('[role="menuitem"]')].find(link=>!link.hidden);
        if(first) first.focus();
      }
    };

    trigger.addEventListener('click',()=>{
      if(panel.hidden) openMenu(false); else closeMenu(false);
    });
    trigger.addEventListener('keydown',event=>{
      if(event.key==='ArrowDown'||event.key==='Enter'||event.key===' '){
        event.preventDefault();
        openMenu(true);
      }
      if(event.key==='Escape') closeMenu(true);
    });

    panel.addEventListener('keydown',event=>{
      const links=[...panel.querySelectorAll('[role="menuitem"]')].filter(link=>!link.hidden);
      const index=links.indexOf(document.activeElement);
      if(event.key==='Escape'){
        event.preventDefault();
        closeMenu(true);
      }else if(event.key==='ArrowDown'){
        event.preventDefault();
        if(index>=0) links[(index+1)%links.length]?.focus();
      }else if(event.key==='ArrowUp'){
        event.preventDefault();
        if(index>=0) links[(index-1+links.length)%links.length]?.focus();
      }else if(event.key==='Home'){
        event.preventDefault();
        links[0]?.focus();
      }else if(event.key==='End'){
        event.preventDefault();
        links[links.length-1]?.focus();
      }
    });

    panel.addEventListener('click',event=>{
      const link=event.target.closest('[data-membership-action]');
      if(!link) return;
      const action=link.dataset.membershipAction;
      if(action==='portfolio'||action==='renew'){
        event.preventDefault();
        const destination=action==='portfolio'?'member-portal.html#portfolio':'member-portal.html#annual';
        const loginUrl=new URL('#login',membershipUrl);
        if(window.PKM_API){
          window.PKM_API.me().then(()=>{location.href=new URL(destination,assetBase);}).catch(()=>{location.href=loginUrl;});
        }else{
          location.href=loginUrl;
        }
      }
      closeMenu(false);
    });

    document.addEventListener('click',event=>{
      if(!menu.contains(event.target)) closeMenu(false);
    });
    document.addEventListener('keydown',event=>{
      if(event.key==='Escape'&&!panel.hidden) closeMenu(true);
    });

    joinLink.replaceWith(menu);
  });
  translateMembershipMenu();
  updateMembershipMenuSession();
}

async function updateMembershipMenuSession(){
  let authenticated=false;
  if(window.PKM_API){
    try{await window.PKM_API.me();authenticated=true;}catch{}
  }
  document.querySelectorAll('[data-pkm-membership-menu]').forEach(menu=>{
    const login=menu.querySelector('[data-membership-action="login"]');
    const portfolio=menu.querySelector('[data-membership-action="portfolio"]');
    const renew=menu.querySelector('[data-membership-action="renew"]');
    if(login) login.hidden=authenticated;
    if(portfolio) portfolio.hidden=!authenticated;
    if(renew) renew.hidden=!authenticated;
  });
}

function translateMembershipMenu(){
  document.querySelectorAll('[data-pkm-membership-menu]').forEach(menu=>{
    const trigger=menu.querySelector('[data-membership-trigger]');
    if(trigger) trigger.textContent=language==='th'?'ร่วมกับเรา':'JOIN PKM';
    const labels={
      register:[language==='th'?'สมัครเป็นสมาชิก':'Become a Member',language==='th'?'สมัครเป็นสมาชิก':'Become a Member'],
      benefits:['สิทธิประโยชน์สมาชิก','Membership Benefits'],
      login:['เข้าสู่ระบบสมาชิก','Member Login'],
      portfolio:['พอร์ตผลงานของฉัน','My Portfolio'],
      renew:['ต่ออายุสมาชิก','Renew Membership']
    };
    Object.entries(labels).forEach(([action,copy])=>{
      const link=menu.querySelector(`[data-membership-action="${action}"]`);
      if(link) link.textContent=language==='th'?copy[0]:copy[1];
    });
  });
}

document.addEventListener('DOMContentLoaded',()=>{
  applyLanguage(language,false);
  renderMembershipMenu();

  if(document.querySelector('#member-portal-main')&&window.PKM_API){
    window.PKM_API.me().catch(()=>{
      location.href='membership.html#login';
    });
  }
});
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

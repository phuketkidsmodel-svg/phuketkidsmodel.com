'use strict';
(async()=>{
 try{
  const r=await fetch('/api/operations/integration',{credentials:'same-origin',cache:'no-store'});if(!r.ok)return;
  const data=await r.json();if(data.mode!=='synthetic-test-only')return;
  const nav=document.querySelector('[data-feature-link]')?.parentElement;
  if(!nav)return;
  const a=document.createElement('a');a.id='pkm-operations-entry';a.href='/operations-workspace.html';a.textContent='Digital Talent Studio';a.setAttribute('data-th','พื้นที่จัดการผลงาน');a.setAttribute('data-en','Digital Talent Studio');nav.append(a);
 }catch{/* Public or unauthenticated pages remain unchanged. */}
})();

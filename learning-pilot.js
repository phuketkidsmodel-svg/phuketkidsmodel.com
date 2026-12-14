(() => {
  'use strict';
  const root=document.getElementById('learning-pilot');
  if(!root) return;
  const controls=document.getElementById('learning-pilot-controls');
  const status=document.getElementById('learning-pilot-status');
  const year=document.getElementById('learning-pilot-year');
  const list=document.getElementById('learning-pilot-records');
  const buttons=[...root.querySelectorAll('[data-learning-stage]')];
  const api=window.PKM_API;
  let records=[], busy=false, authorized=false;
  const lang=()=>document.documentElement.lang==='en'?'en':'th';
  function localize(el,th,en){el.dataset.th=th;el.dataset.en=en;el.textContent=lang()==='en'?en:th;}
  function render(){
    list.replaceChildren();
    const filtered=records.filter(r=>r.year===Number(year.value)&&['DISCOVER','CREATE','SHOWCASE'].includes(r.stage));
    for(const record of filtered){const li=document.createElement('li');localize(li,record.stage+' — รอตรวจสอบ',record.stage+' — Pending review');list.append(li);}
    if(!filtered.length){const li=document.createElement('li');localize(li,'ยังไม่มีรายการในปีนี้','No records for this year');list.append(li);}
    for(const button of buttons)button.disabled=busy||!authorized||filtered.some(r=>r.stage===button.dataset.learningStage);
  }
  function lock(){authorized=false;records=[];controls.hidden=true;list.replaceChildren();localize(status,'ระบบทดลองไม่พร้อมใช้งาน หรือยังไม่ได้เข้าสู่บัญชีจำลอง','Pilot unavailable or mock account not signed in.');}
  async function refresh(){const response=await api.learningPilot();if(!Array.isArray(response.records))throw Error('Invalid response');records=response.records;authorized=true;controls.hidden=false;render();}
  year.addEventListener('change',render);
  for(const button of buttons)button.addEventListener('click',async()=>{
    if(busy||!authorized)return;
    busy=true;render();
    try{await api.saveLearningStage(Number(year.value),button.dataset.learningStage);await refresh();localize(status,'บันทึกลงฐานข้อมูลทดลองและอ่านกลับแล้ว','Saved to the test database and read back.');}
    catch{lock();}
    finally{busy=false;if(authorized)render();}
  });
  new MutationObserver(()=>{if(authorized)render();}).observe(document.documentElement,{attributes:true,attributeFilter:['lang']});
  if(api&&typeof api.learningPilot==='function')refresh().then(()=>localize(status,'เชื่อมฐานข้อมูลบัญชีจำลองแล้ว','Connected to the mock account database.')).catch(lock);else lock();
})();

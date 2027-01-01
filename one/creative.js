(function(){
const names={presentation:'Presentation Studio',website:'Website Studio',content:'Content Planner',research:'Research & Report',workflow:'Task & Workflow'};
document.querySelectorAll('form[data-tool]').forEach(form=>{
const result=form.nextElementSibling,pre=result.querySelector('pre'),feedback=result.querySelector('.feedback');
form.addEventListener('submit',event=>{event.preventDefault();if(!form.reportValidity())return;
const data=Object.fromEntries(new FormData(form).entries()),type=form.dataset.tool;
const lines=['PKM ONE — '+names[type],'สถานะ: ตัวอย่าง / รอตรวจรับ','',...Object.entries(data).map(([k,v])=>({audience:'กลุ่มเป้าหมาย / ผู้รับผิดชอบ',decision:'เป้าหมาย / การตัดสินใจ',owner:'เจ้าของ',offer:'บริการ',contact:'ติดต่อ',source:'ข้อมูลต้นทาง'}[k]||k)+': '+v),'','ข้อเท็จจริง: ข้อมูลที่ผู้ใช้กรอก (ยังไม่ตรวจยืนยัน)','การตีความ: [รอวิเคราะห์]','สิ่งที่ต้องตรวจสอบ: [รอเติม]','ขั้นตอนถัดไป: ตรวจทานต้นฉบับก่อนใช้งาน'];
pre.textContent=lines.join('\n');result.hidden=false;feedback.textContent='สร้างตัวอย่างแล้ว';result.scrollIntoView({block:'nearest'});
});
form.addEventListener('reset',()=>{result.hidden=true;feedback.textContent=''});
result.querySelector('.copy').addEventListener('click',async()=>{try{await navigator.clipboard.writeText(pre.textContent);feedback.textContent='คัดลอกแล้ว'}catch(e){feedback.textContent='ไม่สามารถคัดลอกอัตโนมัติได้ กรุณาเลือกข้อความด้านบน'}});
result.querySelector('.save').addEventListener('click',()=>{try{const blob=new Blob(['\ufeff'+pre.textContent],{type:'text/plain;charset=utf-8'}),url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download='PKM_ONE_'+form.dataset.tool+'_draft.txt';document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),2000);feedback.textContent='ส่งคำขอดาวน์โหลดแล้ว'}catch(e){feedback.textContent='อุปกรณ์นี้ไม่รองรับการดาวน์โหลด กรุณาคัดลอกข้อความ'}});
});
})();

'use strict';

const tools = {
  presentation: 'Presentation Studio',
  website: 'Website Studio',
  content: 'Content Planner',
  research: 'Research & Report',
  workflow: 'Task & Workflow'
};

const fieldLabels = {
  audience: 'กลุ่มเป้าหมาย / ผู้รับผิดชอบ',
  decision: 'เป้าหมาย / การตัดสินใจ',
  owner: 'เจ้าของ',
  offer: 'บริการ',
  contact: 'ติดต่อ',
  source: 'ข้อมูลต้นทาง'
};

window.addEventListener('hashchange', () => {
  const section = document.getElementById(location.hash.slice(1) || 'home');
  section?.querySelector('h1, h2')?.focus({ preventScroll: true });
});

document.querySelectorAll('form[data-tool]').forEach(form => {
  const tool = form.dataset.tool;
  const result = form.nextElementSibling;
  const preview = result.querySelector('pre');
  const feedback = result.querySelector('.feedback');
  const download = result.querySelector('.save');

  function clearDownload() {
    const url = download.getAttribute('href');
    if (url) URL.revokeObjectURL(url);
    download.removeAttribute('href');
  }

  form.addEventListener('submit', event => {
    event.preventDefault();
    const details = Array.from(new FormData(form), ([key, value]) =>
      `${fieldLabels[key]}: ${value}`
    );
    preview.textContent = [
      'PKM ONE — ' + tools[tool],
      'สถานะ: ตัวอย่าง / รอตรวจรับ',
      '',
      ...details,
      '',
      'ข้อเท็จจริง: ข้อมูลที่ผู้ใช้กรอก (ยังไม่ตรวจยืนยัน)',
      'การตีความ: [รอวิเคราะห์]',
      'สิ่งที่ต้องตรวจสอบ: [รอเติม]',
      'ขั้นตอนถัดไป: ตรวจทานต้นฉบับก่อนใช้งาน'
    ].join('\n');

    clearDownload();
    const file = new Blob(['\ufeff', preview.textContent], { type: 'text/plain;charset=utf-8' });
    download.href = URL.createObjectURL(file);
    download.download = 'PKM_ONE_' + tool + '_draft.txt';
    result.hidden = false;
    feedback.textContent = 'สร้างตัวอย่างแล้ว';
    result.scrollIntoView({ block: 'nearest' });
  });

  form.addEventListener('reset', () => {
    clearDownload();
    preview.textContent = '';
    feedback.textContent = '';
    result.hidden = true;
  });

  result.querySelector('.copy').addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(preview.textContent);
      feedback.textContent = 'คัดลอกแล้ว';
    } catch {
      const range = document.createRange();
      range.selectNodeContents(preview);
      const selection = window.getSelection();
      selection?.removeAllRanges();
      selection?.addRange(range);
      feedback.textContent = 'เลือกข้อความแล้ว ใช้คำสั่งคัดลอกของอุปกรณ์';
    }
  });

  download.addEventListener('click', () => {
    feedback.textContent = 'ส่งคำขอดาวน์โหลดแล้ว';
  });
});

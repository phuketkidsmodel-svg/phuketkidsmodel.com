#!/usr/bin/env python3
"""Build a read-only, offline review copy of already tracked public pages."""
import pathlib, re, shutil, subprocess, os, html
root=pathlib.Path(__file__).resolve().parents[1]
out=pathlib.Path(os.environ['PKM_PREVIEW_DIR'])
out.mkdir(parents=True,exist_ok=False)
files=subprocess.check_output(['git','ls-files','-z'],cwd=root).decode().split('\0')
root_pages={'index.html','our-story.html','founder-journey.html','journey.html','membership.html','talent-discovery.html','talent-profile.html','member-portal.html','video-player.html'}
root_code={'app.js','features.js','style.css','fonts.css','social.css','journey.css','features.css','our-story-philosophy.css','founder-journey.css','media-feed.js','advertising-config.js','advertising.js','learning-pilot.js','talent-card.js'}
def allowed(p):
    return p in root_pages or p in root_code or p.startswith(('journey/','membership-plans/','talent-showcase/','assets/branding/','assets/fonts/','assets/social/','assets/images/journey/','assets/images/our-story/')) and pathlib.Path(p).suffix.lower() in {'.html','.css','.js','.png','.jpg','.jpeg','.webp','.svg','.woff2','.otf','.txt'}
for p in files:
    if not allowed(p): continue
    src=root/p
    if not src.is_file() or src.is_symlink(): continue
    dest=out/p
    dest.parent.mkdir(parents=True,exist_ok=True)
    shutil.copyfile(src,dest)
# Copy other tracked image references only if explicitly present in included source.
texts='\n'.join(p.read_text(encoding='utf-8',errors='replace') for p in out.rglob('*') if p.suffix in {'.html','.css','.js'})
for p in files:
    if p.startswith('assets/images/') and pathlib.Path(p).suffix.lower() in {'.jpg','.jpeg','.webp','.png'} and p in texts and not (out/p).exists():
        dest=out/p;dest.parent.mkdir(parents=True,exist_ok=True);shutil.copyfile(root/p,dest)
# This separate review package never includes backend, database, secrets or API client.
guard="""document.addEventListener('submit',e=>{if(e.target.getAttribute('method')==='dialog')return;e.preventDefault();e.stopImmediatePropagation();alert('PKM REVIEW: forms and real submissions are disabled.');},true);
document.addEventListener('click',e=>{const a=e.target.closest('a[href]');if(!a)return;const href=a.getAttribute('href');if(/^(https?:|mailto:|tel:)/i.test(href)){e.preventDefault();alert('PKM REVIEW: external links are disabled.');}},true);"""
(out/'pkm-review-guard.js').write_text(guard,encoding='utf-8')
for p in out.rglob('*.html'):
    s=p.read_text(encoding='utf-8')
    s=re.sub(r'<script\b[^>]*src=["\'][^"\']*features-api\.js["\'][^>]*>\s*</script>','',s,flags=re.I)
    prefix='../'*len(p.relative_to(out).parts[:-1])
    s=re.sub(r'</head>', '<meta name="robots" content="noindex,nofollow,noarchive"><script src="'+prefix+'pkm-review-guard.js"></script></head>',s,count=1,flags=re.I)
    if re.search(r'<body\b[^>]*>',s,re.I):
        s=re.sub(r'(<body\b[^>]*>)',r'\1<div role="status" style="padding:9px;text-align:center;background:#f4c74e;color:#151515;font:600 13px system-ui">PKM · OFFLINE REVIEW — ไม่ใช่เว็บจริง / No live login or payment</div>',s,count=1,flags=re.I)
    p.write_text(s,encoding='utf-8')
# The membership prototype's existing external home link points to the review home instead.
p=out/'membership-plans/index.html'
if p.exists():
    s=p.read_text(encoding='utf-8').replace('https://phuketkidsmodel-svg.github.io/phuketkidsmodel.com/','../index.html')
    p.write_text(s,encoding='utf-8')
rev=subprocess.check_output(['git','rev-parse','HEAD'],cwd=root).decode().strip()
links=[('หน้าแรก / Home','index.html'),('Our Story','our-story.html'),('The Founder’s Journey — 11 chapters','founder-journey.html'),('PKM MEDIA','journey/media.html'),('Membership','membership.html'),('Membership Plans','membership-plans/index.html'),('Talent Profile','talent-profile.html'),('Talent Showcase — fictional examples','talent-showcase/index.html'),('Member Portal — static layout only','member-portal.html')]
for _,p in links: assert (out/p).is_file(),p
items=''.join('<a href="'+p+'">'+html.escape(label)+'</a>' for label,p in links)
(out/'START.html').write_text('<!doctype html><html lang="th"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>PKM Website Review</title><style>body{background:#151a22;color:#f4f5f7;font:16px system-ui;margin:0;padding:clamp(20px,5vw,60px)}main{max-width:800px;margin:auto}a{display:block;color:#f4f5f7;text-decoration:none;border:1px solid #4a5566;padding:14px;margin:9px 0;border-radius:8px}h1{color:#f4c74e}small{overflow-wrap:anywhere}</style><main><p>PHUKET KIDS MODEL · DT-06</p><h1>เว็บไซต์ฉบับตรวจรับ</h1><p>เปิดดูหน้าเว็บจากไฟล์จริงใน revision นี้ โดยไม่เชื่อมระบบสมาชิกจริง ไม่ส่งข้อมูล และไม่ชำระเงิน ภาพ Chapter 04 ใช้ภาพต้นฉบับสองภาพที่ส่งมาสำหรับตรวจรับ ไม่ระบุวันหรือเหตุการณ์ที่ยังไม่ได้ยืนยัน</p>'+items+'<small>Revision '+rev+'</small></main></html>',encoding='utf-8')
assert not any((out/p).exists() for p in ['server.js','db.js','.env','package.json','features-api.js','admin.html'])
print('PKM review package ready:',rev, len(list(out.rglob('*'))),'entries')

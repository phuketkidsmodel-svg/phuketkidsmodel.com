'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const net = require('node:net');
const crypto = require('node:crypto');
const { spawn } = require('node:child_process');
const { chromium } = require('playwright');
const Database = require('better-sqlite3');
const { createMockDatabase, profiles } = require('../scripts/talent-card-mock-db');

const device = process.env.PKM_QA_DEVICE || 'desktop';
assert.ok(['desktop', 'mobile'].includes(device));
const viewport = device === 'mobile' ? { width: 390, height: 844 } : { width: 1440, height: 900 };
async function portAvailable() {
  const listener = net.createServer();
  await new Promise((resolve,reject) => {listener.once('error',reject);listener.listen(0,'127.0.0.1',resolve);});
  const port = listener.address().port;
  await new Promise(resolve => listener.close(resolve));
  return port;
}
async function main() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(),'pkm-browser-qa-'));
  const databasePath = path.join(dir,'mock.sqlite');
  const uploadDir = path.join(dir,'uploads');
  const password = crypto.randomBytes(24).toString('hex');
  let child, browser;
  try {
    fs.mkdirSync(uploadDir,{mode:0o700});
    createMockDatabase(databasePath,password);
    const port = await portAvailable();
    const base = 'http://127.0.0.1:'+port;
    child = spawn(process.execPath,['server.js'],{
      cwd:path.resolve(__dirname,'..'),
      env:{...process.env,NODE_ENV:'test',PKM_TALENT_CARD_PROTOTYPE:'1',DATABASE_PATH:databasePath,UPLOAD_DIR:uploadDir,PORT:String(port),SITE_URL:base,TRUST_PROXY:'0',SESSION_SECRET:crypto.randomBytes(32).toString('hex'),MFA_ENCRYPTION_KEY:crypto.randomBytes(32).toString('hex'),STRIPE_SECRET_KEY:'',STRIPE_WEBHOOK_SECRET:''},
      stdio:'ignore'
    });
    let ready = false;
    for(let i=0;i<150;i++){
      if(child.exitCode!==null)break;
      try{if((await fetch(base+'/api/auth/csrf')).ok){ready=true;break;}}catch{}
      await new Promise(resolve=>setTimeout(resolve,100));
    }
    assert.ok(ready,'Isolated Express server must start');
    browser=await chromium.launch({headless:true});
    const context=await browser.newContext({viewport,isMobile:device==='mobile',hasTouch:device==='mobile',deviceScaleFactor:1,locale:'th-TH'});
    // No external destinations, production APIs or external media requests.
    await context.route('**/*',route=>{
      const url=new URL(route.request().url());
      return url.origin===base || ['data:','blob:'].includes(url.protocol)?route.continue():route.abort();
    });
    const page=await context.newPage();
    page.setDefaultTimeout(12000);
    const errors=[];
    page.on('pageerror',error=>errors.push(error.message));
    const open=async(relative)=>{
      const target=new URL(relative,base).href;
      // A hash-only navigation stays in the same document and has no HTTP response.
      // Do not reload: it can reset login state and is not needed to validate the hash.
      const response=await page.goto(target,{waitUntil:'domcontentloaded'});
      if(response===null){
        assert.equal(page.url(),target,'Same-document navigation must reach the requested URL');
        assert.equal(await page.evaluate(()=>document.readyState==='loading'),false,
          'Same-document navigation must retain a loaded document');
      }else{
        assert.ok(response.ok(),'Page must load: '+relative+' (HTTP '+response.status()+')');
      }
    };
    const language=async(code)=>{
      await page.locator('#lang [data-language="'+code+'"]').click();
      await page.waitForFunction(code=>document.documentElement.lang===code,code);
    };
    const fit=async(label)=>{
      await page.evaluate(()=>document.fonts.ready);
      const size=await page.evaluate(()=>({width:document.documentElement.clientWidth,scroll:document.documentElement.scrollWidth}));
      assert.ok(size.scroll<=size.width+2,label+' horizontal overflow: '+JSON.stringify(size));
    };
    // SEC-01: assert the actual HTTP policy and prove disallowed scripts are blocked.
    const cspResponse = await fetch(base+'/index.html');
    const csp = cspResponse.headers.get('content-security-policy') || '';
    assert.ok(cspResponse.ok() && csp,'SEC-01 CSP response header must be present');
    for(const directive of ["default-src 'self'","script-src 'self' 'unsafe-inline'","script-src-attr 'none'","object-src 'none'","base-uri 'self'","form-action 'self'","frame-ancestors 'none'"]){
      assert.ok(csp.includes(directive),'SEC-01 missing CSP directive: '+directive);
    }
    assert.ok(csp.includes('frame-src https://www.youtube-nocookie.com'),'SEC-01 YouTube privacy embed must be scoped');
    await open('/index.html');
    const cspProbe = await page.evaluate(async()=>{
      const violation = new Promise(resolve=>{
        const timeout=setTimeout(()=>resolve(null),3000);
        document.addEventListener('securitypolicyviolation',event=>{
          if(event.violatedDirective==='script-src-elem'||event.violatedDirective==='script-src'){
            clearTimeout(timeout);
            resolve({directive:event.violatedDirective,blockedURI:event.blockedURI});
          }
        },{once:true});
      });
      const probe=document.createElement('script');
      probe.src='data:text/javascript,window.__pkmCspInjected=true';
      document.head.appendChild(probe);
      const result=await violation;
      probe.remove();
      return {result,executed:window.__pkmCspInjected===true};
    });
    assert.equal(cspProbe.executed,false,'SEC-01 data: script must not execute');
    assert.ok(cspProbe.result,'SEC-01 browser must report a blocked script');
    console.log('PKM_SEC01_CSP_PASS '+device+' HTTP directives and browser script blocking');
    await page.locator('h1').first().waitFor({state:'visible'});
    await page.waitForFunction(()=>{const img=document.querySelector('header .logo img');return img&&img.complete&&img.naturalWidth>0;});
    await language('en');
    assert.equal(await page.locator('#pkm-media-title').textContent(),'Phuket Creative & Entertainment Media');
    if(device==='mobile'){
      await page.locator('header .menu').click();
      assert.equal(await page.locator('header .menu').getAttribute('aria-expanded'),'true');
      await page.locator('header .menu').click();
      assert.equal(await page.locator('header .menu').getAttribute('aria-expanded'),'false');
    }
    await fit('Home');
    assert.equal(await page.locator('#membership-entry-title').textContent(),'Your talent journey starts here.');
    assert.equal(await page.locator('#membership-entry a[href="membership.html#benefits"]').count(),1);
    assert.equal(await page.locator('#membership-entry a[href="membership.html#login"]').count(),1);
    await language('th');
    assert.equal(await page.locator('#membership-entry-title').textContent(),'เริ่มต้นเรื่องราวความสามารถของคุณ');
    await fit('Home membership entry TH');
    await language('en');
    if(device==='mobile'){
      const grid=page.locator('#cards');
      const last=grid.locator(':scope > *').last();
      const count=await grid.locator(':scope > *').count();
      assert.ok(count>0,'Talent categories present');
      if(count%2===1){
        const bounds=await grid.boundingBox(), card=await last.boundingBox();
        assert.ok(bounds&&card&&Math.abs(bounds.width-card.width)<=2,'Final unpaired talent card fills mobile row');
      }
      const spacing=await page.evaluate(()=>document.querySelector('#events').getBoundingClientRect().top-document.querySelector('#opportunities').getBoundingClientRect().bottom);
      assert.ok(spacing>=15,'Separate opportunity and event panels');
    }
    console.log('PASS home / language / responsive width'+(device==='mobile'?' / mobile menu':''));
    await page.locator('#pkm-media a[href="journey/media.html"]').click();
    await page.waitForURL('**/journey/media.html');
    await page.locator('#media-latest').waitFor({state:'visible'});
    assert.equal(await page.locator('html').getAttribute('lang'),'en');
    await page.locator('[data-media-category="music"]').click();
    assert.equal(await page.locator('#media-filter').inputValue(),'music');
    assert.equal(await page.locator('[data-media-category="music"]').getAttribute('aria-pressed'),'true');
    await page.locator('#media-search').fill('QA synthetic query');
    await language('th');
    assert.equal(await page.locator('#media-latest').textContent(),'ข่าวล่าสุดและปฏิทินกิจกรรม');
    await fit('Media');
    assert.equal(await page.locator('.media-series a[href="../founder-journey.html"]').count(),1);
    assert.equal(await page.locator('[data-media-category]').count(),7);
    if(device==='mobile'){
      assert.equal(await page.locator('.media-category-nav').evaluate(el=>getComputedStyle(el).flexWrap),'wrap');
      assert.ok(await page.locator('.media-category-nav').evaluate(el=>el.scrollWidth<=el.clientWidth+2),'All media category chips fit without horizontal scrolling');
    }
    console.log('PASS PKM MEDIA / category / search control / TH-EN');
    // Legacy RU preference must not override the shared header language.
    await page.evaluate(()=>localStorage.setItem('pkm-philosophy-language','ru'));
    await open('/our-story.html');
    await page.locator('#brand-philosophy').waitFor({state:'visible'});
    assert.equal(await page.locator('.philosophy-language').count(),0);
    assert.equal(await page.locator('#lang [data-language]').count(),2);
    assert.equal(await page.locator('.philosophy-card').count(),3);
    const descriptions=page.locator('.philosophy-description');
    assert.deepEqual(await descriptions.allTextContents(),['มองเห็นศักยภาพ','ถ่ายทอดเรื่องราวที่มีคุณค่า','เปิดประตูสู่โอกาสใหม่ ๆ']);
    await language('en');
    assert.deepEqual(await descriptions.allTextContents(),['Recognizing potential.','Making stories matter.','Opening doors to possibilities.']);
    await page.reload({waitUntil:'domcontentloaded'});
    await page.waitForFunction(()=>document.documentElement.lang==='en');
    assert.deepEqual(await descriptions.allTextContents(),['Recognizing potential.','Making stories matter.','Opening doors to possibilities.']);
    await language('th');
    assert.deepEqual(await descriptions.allTextContents(),['มองเห็นศักยภาพ','ถ่ายทอดเรื่องราวที่มีคุณค่า','เปิดประตูสู่โอกาสใหม่ ๆ']);
    assert.ok((await page.request.get(base+'/our-story-philosophy.css')).ok(),'Philosophy stylesheet must be served by Express');
    console.log('PASS Our Story / shared TH-EN control / legacy language ignored / reload / CSS');
    // Founder editorial must be accessible through the actual Our Story link.
    await page.locator('a[href="founder-journey.html"]').click();
    await page.waitForURL('**/founder-journey.html');
    await page.locator('#founder-title').waitFor({state:'visible'});
    assert.equal(await page.locator('#founder-title').textContent(),'สุนทรียภาพแห่งสายใยชีวิต');
    assert.equal(await page.locator('article.founder-chapter').count(),11);
    assert.ok((await page.locator('.founder-role').textContent()).includes('Founder & Owner'));
    const approvedPhilosophy=['ศาสตร์แห่งการบริหาร และศิลป์แห่งการรังสรรค์ชีวิต','The Science of Management & The Art of Nurturing Life'];
    assert.equal(await page.locator('.founder-philosophy').count(),2);
    assert.deepEqual(await page.locator('.founder-hero .founder-philosophy p').allTextContents(),approvedPhilosophy);
    assert.deepEqual(await page.locator('.founder-closing .founder-philosophy p').allTextContents(),approvedPhilosophy);
    assert.ok((await page.request.get(base+'/founder-journey.css')).ok(),'Founder stylesheet must be served by Express');
    await page.waitForFunction(()=>{const image=document.querySelector('.founder-hero img');return image&&image.complete&&image.naturalWidth>0;});
    await language('en');
    assert.equal(await page.locator('#founder-title').textContent(),'The Art of Human Connection');
    await language('th');
    assert.equal(await page.locator('#founder-title').textContent(),'สุนทรียภาพแห่งสายใยชีวิต');
    const chapterPhotos=page.locator('#chapter-4 .founder-context-figure img');
    assert.equal(await chapterPhotos.count(),2);
    const expectedPhotos=['assets/images/our-story/founder-culture-shrine.webp','assets/images/our-story/founder-culture-dress.webp'];
    for(let i=0;i<expectedPhotos.length;i++){
      const photo=chapterPhotos.nth(i);
      assert.equal(await photo.getAttribute('src'),expectedPhotos[i]);
      await photo.scrollIntoViewIfNeeded();
      await page.waitForFunction(src=>{const img=document.querySelector('#chapter-4 img[src="'+src+'"]');return img&&img.complete&&img.naturalWidth===1024;},expectedPhotos[i]);
      assert.ok((await page.request.get(base+'/'+expectedPhotos[i])).ok(),'Chapter 04 original photo must be served');
    }
    const captions=page.locator('#chapter-4 .founder-context-figure figcaption');
    assert.deepEqual(await captions.allTextContents(),['ภาพบันทึกจากคลังที่ส่งมาประกอบเรื่องราวการเรียนรู้วัฒนธรรม','การแต่งกายที่เชื่อมโยงกับเรื่องราววัฒนธรรมท้องถิ่น']);
    await language('en');
    assert.deepEqual(await captions.allTextContents(),['Photograph supplied for the cultural learning story.','Attire illustrating the story of local culture.']);
    await language('th');
    console.log('PASS Founder Journey / 11 chapters / approved philosophy / shared TH-EN / original Chapter 04 photos and captions');
    await open('/membership.html#benefits');
    await page.locator('#pkm-growth-title').waitFor({state:'visible'});
    await language('en');
    assert.equal(await page.locator('#pkm-growth-title').textContent(),"A member's learning journey");
    await fit('Membership');
    assert.equal(await page.locator('#benefits .membership-intro-actions a[href="#register"]').count(),1);
    assert.equal(await page.locator('#benefits .membership-intro-actions a[href="#login"]').count(),1);
    assert.equal(await page.locator('#benefits .membership-intro-actions p').textContent(),'Free basic membership, profiles and portfolio deposits are planned. Registration, personal data submission and payment are not open yet.');
    await page.locator('#benefits .membership-intro-actions a[href="#register"]').click();
    await page.locator('#register').waitFor({state:'visible'});
    console.log('PASS membership / learning journey');
    await open('/member-portal.html#portfolio');
    await page.waitForURL('**/membership.html#login');
    console.log('PASS unauthenticated portal redirect');
    const login=async(email)=>{
      await open('/membership.html#login');
      const form=page.locator('#login form[data-pkm-login]');
      await form.locator('[name=email]').fill(email);
      await form.locator('[name=password]').fill(password);
      await form.locator('button[type=submit]').click();
      await page.waitForURL('**/member-portal.html');
      await page.locator('[data-feature-link="portfolio"]').click();
      await page.locator('#learning-pilot-controls').waitFor({state:'visible'});
    };
    await login(profiles[0].email);
    await page.locator('#learning-pilot-year').selectOption('2027');
    for(const stage of ['DISCOVER','CREATE','SHOWCASE']){
      const control=page.locator('[data-learning-stage="'+stage+'"]');
      const responsePromise=page.waitForResponse(r=>r.url().endsWith('/api/profile/learning-pilot')&&r.request().method()==='POST');
      await control.click();
      assert.equal((await responsePromise).status(),201);
      await page.locator('#learning-pilot-records li').filter({hasText:stage}).waitFor({state:'visible'});
      await page.waitForFunction(stage=>document.querySelector('[data-learning-stage="'+stage+'"]').disabled,stage);
    }
    await page.reload({waitUntil:'domcontentloaded'});
    await page.locator('#learning-pilot-controls').waitFor({state:'visible'});
    assert.equal(await page.locator('#learning-pilot-records li').count(),3);
    await page.locator('#learning-pilot-year').selectOption('2028');
    assert.equal(await page.locator('#learning-pilot-records li').filter({hasText:'DISCOVER'}).count(),0);
    await page.locator('#learning-pilot-year').selectOption('2027');
    await language('th');
    await page.locator('#learning-pilot-records li').filter({hasText:'รอตรวจสอบ'}).first().waitFor({state:'visible'});
    await language('en');
    await page.locator('#learning-pilot-records li').filter({hasText:'Pending review'}).first().waitFor({state:'visible'});
    await fit('Member portal');
    const db=new Database(databasePath,{readonly:true});
    try{assert.equal(db.prepare("SELECT COUNT(*) AS n FROM training_records WHERE provider='PKM learning pilot'").get().n,3);}finally{db.close();}
    console.log('PASS browser login / real API / all stages / reload / annual separation / SQLite / language');
    await context.clearCookies();
    await login(profiles[1].email);
    assert.equal(await page.locator('#learning-pilot-records li').filter({hasText:'DISCOVER'}).count(),0);
    assert.ok(await page.locator('[data-learning-stage="DISCOVER"]').isEnabled());
    assert.deepEqual(errors,[],'Unexpected browser JavaScript errors');
    console.log('PASS second account isolation / browser JavaScript');
    // Serve the unmodified tracked HTML to emulate a static public deployment.
    // Even on the test origin, static HTML cannot enable the mock-only API or fields.
    const publicContext=await browser.newContext({viewport,locale:'th-TH'});
    let publicApiRequests=0;
    publicContext.on('request',request=>{if(new URL(request.url()).pathname.startsWith('/api/'))publicApiRequests++;});
    const publicPaths=['membership.html','talent-discovery.html','member-portal.html','admin.html','talent-profile.html'];
    await publicContext.route('**/*',async route=>{
      const url=new URL(route.request().url());
      if(url.origin!==base)return route.abort();
      const relative=url.pathname.slice(1);
      if(publicPaths.includes(relative))return route.fulfill({contentType:'text/html; charset=utf-8',body:fs.readFileSync(path.resolve(__dirname,'..',relative),'utf8')});
      return route.continue();
    });
    const publicPage=await publicContext.newPage();
    await publicPage.goto(base+'/index.html',{waitUntil:'domcontentloaded'});
    await publicPage.locator('#membership-entry a[href="membership.html#benefits"]').click();
    await publicPage.locator('#benefits .membership-intro-actions a[href="#register"]').click();
    await publicPage.locator('#register').waitFor({state:'visible'});
    assert.equal(await publicPage.locator('#register .pkm-release-fields:not([disabled]),#register .pkm-release-fields:not([hidden])').count(),0);
    assert.equal(publicApiRequests,0,'Membership entry must not collect data on the static site');
    for(const relative of publicPaths){
      const url=base+'/'+relative+(relative==='membership.html'?'#login':'');
      await publicPage.goto(url,{waitUntil:'domcontentloaded'});
      assert.equal(await publicPage.locator('html').getAttribute('data-pkm-release'),'content-only');
      assert.equal(await publicPage.evaluate(()=>typeof window.PKM_API),'undefined');
      assert.equal(await publicPage.locator('.pkm-release-fields:not([disabled]), .pkm-release-fields:not([hidden])').count(),0);
      assert.equal(await publicPage.evaluate(()=>Object.keys(sessionStorage).filter(k=>k.startsWith('pkm-preview-draft:')).length),0);
    }
    await publicPage.goto(base+'/talent-discovery.html',{waitUntil:'domcontentloaded'});
    assert.equal(await publicPage.locator('.td-card').count(),8);
    assert.equal(await publicPage.locator('.td-card li').count(),33);
    await publicPage.locator('[data-td-filter="music"]').click();
    await publicPage.locator('#search').waitFor({state:'visible'});
    assert.equal(await publicPage.locator('[data-pkm-category]').inputValue(),'music');
    assert.equal(await publicPage.locator('[data-pkm-filter-row]:visible').count(),1);
    await publicPage.locator('[data-pkm-category]').selectOption('modeling');
    assert.equal(await publicPage.locator('[data-pkm-filter-row]:visible').count(),0);
    await publicPage.locator('[data-pkm-no-results]').waitFor({state:'visible'});
    await publicPage.locator('[data-feature-link="profiles"]').click();
    await publicPage.locator('#lang [data-language="en"]').click();
    await publicPage.getByRole('heading',{name:'Discover talent',exact:true}).waitFor();
    const td=await publicPage.evaluate(()=>({w:document.documentElement.clientWidth,s:document.documentElement.scrollWidth}));assert.ok(td.s<=td.w+2,JSON.stringify(td));
    await publicPage.locator('#lang [data-language="th"]').click();
    console.log('PASS Talent Discovery eight disciplines, 33 specializations, category filter, TH/EN and responsive width');
    assert.equal(publicApiRequests,0,'Public content must not contact member APIs');
    // Test the exact static prototype files as GitHub Pages serves them,
    // without expanding the production Express allowlist.
    const prototypeErrors=[];
    publicPage.on('pageerror',error=>prototypeErrors.push(error.message));
    await publicContext.route('**/membership-plans/**',route=>servePrototype(route,'membership-plans'));
    await publicContext.route('**/talent-showcase/**',route=>servePrototype(route,'talent-showcase'));
    async function servePrototype(route,folder){
      const url=new URL(route.request().url());
      if(url.origin!==base || !url.pathname.startsWith('/'+folder+'/'))return route.abort();
      const root=path.resolve(__dirname,'..',folder);
      const relative=decodeURIComponent(url.pathname.slice(folder.length+2))||'index.html';
      const file=path.resolve(root,relative);
      if(!file.startsWith(root+path.sep)||!fs.existsSync(file)||!fs.statSync(file).isFile())return route.abort();
      return route.fulfill({path:file});
    }
    async function prototypeLanguage(lang){
      await publicPage.locator('#lang [data-language="'+lang+'"]').click();
      await publicPage.waitForFunction(lang=>document.documentElement.lang===lang,lang);
    }
    async function checkPrototype(label){
      await publicPage.locator('#lang [data-language="th"]').waitFor({state:'visible'});
      assert.equal(await publicPage.locator('#lang [data-language]').count(),2);
      assert.equal(await publicPage.locator('#lang select').count(),0);
      assert.equal(await publicPage.locator('#lang [data-language="en"]').isVisible(),true);
      await publicPage.evaluate(()=>document.fonts.ready);
      const width=await publicPage.evaluate(()=>({client:document.documentElement.clientWidth,scroll:document.documentElement.scrollWidth}));
      assert.ok(width.scroll<=width.client+2,label+' horizontal overflow '+JSON.stringify(width));
    }
    await publicPage.evaluate(()=>localStorage.setItem('pkm-language','ru'));
    await publicPage.goto(base+'/membership-plans/index.html',{waitUntil:'domcontentloaded'});
    await checkPrototype('Membership plans');
    assert.equal(await publicPage.locator('html').getAttribute('lang'),'th');
    assert.deepEqual(await publicPage.locator('.plan-stage').allTextContents(),['FIRST STAGE','NEXT STAGE','SIGNATURE STAGE']);
    assert.deepEqual((await publicPage.locator('.membership-plan .price').allTextContents()).map(s=>s.trim()),['999','1,999','3,999']);
    await publicPage.locator('[data-compare="all"]').click();
    assert.equal(await publicPage.locator('.comparison-feature:visible').count(),18);
    await publicPage.locator('[data-compare="differences"]').click();
    const differing=await publicPage.locator('.comparison-feature:visible').count();
    assert.ok(differing>0&&differing<18);
    await prototypeLanguage('en');
    assert.equal(await publicPage.locator('#plans-title').textContent(),'Membership plans and annual pricing');
    await checkPrototype('Membership plans EN');
    await publicPage.goto(base+'/talent-showcase/index.html',{waitUntil:'domcontentloaded'});
    await checkPrototype('Talent showcase');
    assert.equal(await publicPage.locator('html').getAttribute('lang'),'en');
    assert.ok((await publicPage.locator('#presentation').textContent()).trim().length>0);
    await prototypeLanguage('th');
    await checkPrototype('Talent showcase TH');
    assert.equal(await publicPage.locator('#sponsor-categories button').count(),9);
    assert.equal(await publicPage.locator('#profile-grid .profile-tile').count(),14);
    assert.equal(await publicPage.locator('#presentation .identity h2').textContent(),'MILA');
    const expectedCounts=[2,2,1,2,1,2,2,2];
    for(let index=0;index<8;index++){
      await publicPage.locator('#sponsor-categories button[data-discipline="'+index+'"]').click();
      assert.equal(await publicPage.locator('#profile-grid .profile-tile').count(),expectedCounts[index]);
    }
    await publicPage.locator('#sponsor-categories button[data-discipline=""]').click();
    assert.equal(await publicPage.locator('#profile-grid .profile-tile').count(),14);
    for(let index=0;index<14;index++){
      const tile=publicPage.locator('#profile-grid .profile-tile').nth(index);
      const id=await tile.getAttribute('data-profile-id');
      await tile.click();
      assert.equal(await publicPage.locator('#presentation').getAttribute('data-profile'),id);
      await publicPage.waitForFunction(()=>{const im=document.querySelector('#presentation .hero img.art');return im&&im.complete&&im.naturalWidth>0&&im.currentSrc.includes('/media/');});
      assert.equal(await publicPage.locator('#presentation .portrait-pending').count(),0);
      for(let product=0;product<5;product++){
        await publicPage.locator('#products button').nth(product).click();
        assert.equal(await publicPage.locator('#presentation').getAttribute('data-view'),String(product));
        assert.equal(await publicPage.locator('#presentation').getAttribute('data-profile'),id);
        assert.equal(await publicPage.locator('#presentation .hero img.art').count(),1);
      }
    }
    await publicPage.locator('#products button').first().click();
    await publicPage.locator('#sponsor-categories button[data-discipline="2"]').click();
    assert.equal(await publicPage.locator('#presentation .identity h2').textContent(),'RAY');
    assert.equal(await publicPage.locator('#products button').count(),5);
    assert.equal(await publicPage.locator('.demo-disclosure').isVisible(),true);
    assert.equal(await publicPage.locator('.masthead').evaluate(el=>getComputedStyle(document.body).backgroundColor),'rgb(12, 16, 24)');
    await publicPage.locator('.site-navigation summary').click();
    assert.equal(await publicPage.locator('.site-navigation__panel a').count(),5);
    assert.equal(await publicPage.locator('.site-navigation__panel a').first().isVisible(),true);
    await publicPage.locator('.site-navigation summary').click();
    const formats=['Talent Profile','Talent Card','Digital Comp Card','Portfolio','Digital Talent Kit'];
    for(let i=0;i<formats.length;i++){
      await publicPage.locator('#products button').nth(i).click();
      assert.equal(await publicPage.locator('#presentation').getAttribute('data-view'),String(i));
      assert.equal(await publicPage.locator('.product-label').textContent(),formats[i]);
      await checkPrototype(formats[i]);
      if(i===1){
        const columns=await publicPage.locator('#presentation .hero').evaluate(el=>getComputedStyle(el).gridTemplateColumns.split(' ').length);
        assert.equal(columns,2,'Talent Card must have a distinct compact two-column layout');
        assert.equal(await publicPage.locator('#presentation .hero figcaption').isVisible(),true);
      }
    }
    await publicPage.locator('#products button').first().click();
    console.log('PASS Talent Showcase brand palette / navigation / eight categories / fourteen profiles / seventy view combinations / compact Talent Card / demo disclosure');
    await publicPage.reload({waitUntil:'domcontentloaded'});
    await checkPrototype('Talent showcase reload');
    assert.equal(await publicPage.locator('html').getAttribute('lang'),'th');
    assert.deepEqual(prototypeErrors,[],'Unexpected static prototype JavaScript errors');
    assert.equal(publicApiRequests,0,'Static prototypes must not contact member APIs');
    console.log('PASS static membership plans / 18 benefits / comparison filters / TH-EN persistence / talent showcase / responsive width');
    await publicContext.close();
    console.log('PASS public static release / personal forms closed / no member API calls');
    await context.close();
    console.log('PKM_BROWSER_QA_PASS '+device+' '+viewport.width+'x'+viewport.height);
  } finally {
    if(browser)await browser.close();
    if(child&&child.exitCode===null){child.kill();await new Promise(resolve=>child.once('exit',resolve));}
    fs.rmSync(dir,{recursive:true,force:true});
  }
}
main().catch(error=>{console.error(error.message);process.exitCode=1;});

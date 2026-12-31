'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const net = require('node:net');
const http = require('node:http');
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
  let child, browser, studioServer;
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
    // Local QA-only static origin: production Express deliberately does not expose /studio/.
    const studioPort=await portAvailable();
    const studioBase='http://127.0.0.1:'+studioPort;
    const repoRoot=path.resolve(__dirname,'..');
    const allowedStudioFiles=new Map([
      ['/studio/',path.join(repoRoot,'studio/index.html')],
      ['/studio/index.html',path.join(repoRoot,'studio/index.html')],
      ['/studio/talent-preview-fixtures.js',path.join(repoRoot,'studio/talent-preview-fixtures.js')],
      ['/lib/studio-membership-mock.js',path.join(repoRoot,'lib/studio-membership-mock.js')]
    ]);
    studioServer=http.createServer((req,res)=>{
      const target=allowedStudioFiles.get(new URL(req.url,studioBase).pathname);
      if(!target){res.writeHead(404);res.end();return;}
      res.writeHead(200,{'Content-Type':target.endsWith('.js')?'text/javascript; charset=utf-8':'text/html; charset=utf-8','Cache-Control':'no-store'});
      fs.createReadStream(target).pipe(res);
    });
    await new Promise(resolve=>studioServer.listen(studioPort,'127.0.0.1',resolve));
    browser=await chromium.launch({headless:true});
    const context=await browser.newContext({viewport,isMobile:device==='mobile',hasTouch:device==='mobile',deviceScaleFactor:1,locale:'th-TH'});
    // No external destinations, production APIs or external media requests.
    await context.route('**/*',route=>{
      const url=new URL(route.request().url());
      return (url.origin===base || url.origin===studioBase) || ['data:','blob:'].includes(url.protocol)?route.continue():route.abort();
    });
    const page=await context.newPage();
    page.setDefaultTimeout(12000);
    const errors=[];
    page.on('pageerror',error=>errors.push(error.message));
    const open=async(relative)=>{
      const target=new URL(relative,base).href;
      // Playwright returns null for same-document/hash-only navigations.
      // Require a successful HTTP response after a reload in that case.
      let response=await page.goto(target,{waitUntil:'domcontentloaded'});
      if(response===null){
        assert.equal(page.url(),target,'Same-document navigation must reach the requested URL');
        response=await page.reload({waitUntil:'domcontentloaded'});
      }
      assert.ok(response&&response.ok(),'Page must load: '+relative+' (HTTP '+(response?.status()??'no response')+')');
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
    // Integrated Studio UI QA: actual Chromium interactions, isolated local Express only.
    await open(studioBase+'/studio/');
    assert.equal(await page.locator('#member-total').textContent(),'4');
    assert.equal(await page.locator('#member-active').textContent(),'2');
    assert.equal(await page.locator('#membership-list .membership-row').count(),4);
    await page.locator('[data-plan="Premier"]').click();
    assert.equal(await page.locator('#membership-list .membership-row').count(),1);
    assert.match(await page.locator('#membership-list').textContent(),/MOCK-A2/);
    await page.locator('[data-plan="all"]').click();
    assert.equal(await page.locator('#talent-list .talent-card').count(),2);
    assert.match(await page.locator('#talent-list').textContent(),/Demo Guitarist/);
    assert.match(await page.locator('#talent-list').textContent(),/Consent denied/);
    assert.doesNotMatch(await page.locator('#talent-list').textContent(),/Demo Performer|private_notes|date_of_birth/);
    await page.locator('#add').click();
    await page.locator('#task-title').fill('Synthetic QA Studio Task');
    await page.locator('#task-project').selectOption({label:'PKM'});
    await page.locator('#task-status').selectOption('doing');
    await page.locator('#task-form button[type="submit"]').click();
    assert.match(await page.locator('#items').textContent(),/Synthetic QA Studio Task/);
    await page.reload({waitUntil:'domcontentloaded'});
    assert.match(await page.locator('#items').textContent(),/Synthetic QA Studio Task/);
    await page.locator('#search').fill('Synthetic QA Studio Task');
    assert.equal(await page.locator('#items').locator(':scope > *').count(),1);
    await page.locator('#search').fill('');
    await fit('Studio');
    assert.deepEqual(errors,[],'Studio must have no browser JavaScript errors');
    await context.clearCookies();
    await page.evaluate(()=>localStorage.removeItem('pkm-studio-demo-v1'));
    await open('/index.html');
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
    assert.equal(await page.locator('#benefits .membership-intro-actions a[href="#plans"]').count(),1);
    assert.equal(await page.locator('#benefits .membership-intro-actions p').textContent(),'Explore membership information and compare plans. Registration and payment are not open yet.');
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
    for(const relative of publicPaths){
      const url=base+'/'+relative+(relative==='membership.html'?'#login':'');
      await publicPage.goto(url,{waitUntil:'domcontentloaded'});
      assert.equal(await publicPage.locator('html').getAttribute('data-pkm-release'),'content-only');
      assert.equal(await publicPage.evaluate(()=>typeof window.PKM_API),'undefined');
      assert.equal(await publicPage.locator('.pkm-release-fields:not([disabled]), .pkm-release-fields:not([hidden])').count(),0);
      assert.equal(await publicPage.evaluate(()=>Object.keys(sessionStorage).filter(k=>k.startsWith('pkm-preview-draft:')).length),0);
    }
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
    assert.equal(await publicPage.locator('#sponsor-categories button').count(),6);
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
    console.log('PASS Talent Showcase brand palette / navigation / six categories / five formats / compact Talent Card / demo disclosure');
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
    if(studioServer)await new Promise(resolve=>studioServer.close(resolve));
    if(child&&child.exitCode===null){child.kill();await new Promise(resolve=>child.once('exit',resolve));}
    fs.rmSync(dir,{recursive:true,force:true});
  }
}
main().catch(error=>{console.error(error.message);process.exitCode=1;});

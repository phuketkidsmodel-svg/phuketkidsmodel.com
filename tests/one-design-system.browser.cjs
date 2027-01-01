// Run only in isolated PKM_ONE_DEV=1 local test environment with Playwright available.
// This script never contacts production and never enables membership/payment workflows.
'use strict';
const assert=require('node:assert/strict');
const {chromium}=require('playwright');
const base=process.env.PKM_ONE_QA_BASE;
if(!/^http:\/\/127\.0\.0\.1:\d+$/.test(base||''))throw Error('Set PKM_ONE_QA_BASE to a localhost HTTP server');
(async()=>{
 const browser=await chromium.launch({headless:true});
 try{
  for(const width of [320,390,768,1440]){
   const page=await browser.newPage({viewport:{width,height:900}});
   const response=await page.goto(base+'/one/',{waitUntil:'networkidle'});
   assert.equal(response.status(),200);
   const checks=await page.evaluate(async()=>{
    const css=await fetch('/one/design-system/tokens.css');
    const fonts=await Promise.all(['NotoSansThai-Regular.ttf','NotoSansThai-Bold.ttf','LiberationSans-Regular.ttf','LiberationSans-Bold.ttf'].map(x=>fetch('/one/design-system/fonts/'+x)));
    await document.fonts.load('400 16px "PKM Thai"','ภาษาไทย');
    await document.fonts.load('400 16px "PKM Latin"','English 123');
    await document.fonts.ready;
    const fontFaces=[...document.fonts].filter(f=>['PKM Thai','PKM Latin'].includes(f.family));
    return {fontFaces:fontFaces.map(f=>({family:f.family,status:f.status})),css:css.status,fonts:fonts.map(x=>x.status),hidden:!document.querySelector('#work')?.getClientRects().length,
      stylesheet:[...document.styleSheets].some(x=>x.href?.includes('/one/design-system/tokens.css')),
      overflow:document.documentElement.scrollWidth>document.documentElement.clientWidth+2,
      background:getComputedStyle(document.body).backgroundColor};
   });
   assert.equal(checks.css,200);
   const adminCss=await page.request.get(base+'/pkm-one/design-system/tokens.css');
   assert.equal(adminCss.status(),200,'DEV admin stylesheet must be reachable');
   const admin=await page.request.get(base+'/admin.html');
   assert.equal(admin.status(),200,'Existing admin route must remain available');
   const adminHtml=await admin.text();
   assert.match(adminHtml,/pkm-one\/design-system\/tokens\.css/);
   assert.match(adminHtml,/data-pkm-release="content-only"/);
   assert.match(adminHtml,/id="admin-auth-panel" hidden/);
   assert.deepEqual(checks.fonts,[200,200,200,200]);
   assert.ok(checks.fontFaces.some(f=>f.family==='PKM Thai'&&f.status==='loaded'),'Thai font must load');
   assert.ok(checks.fontFaces.some(f=>f.family==='PKM Latin'&&f.status==='loaded'),'Latin font must load');
   assert.equal(checks.hidden,true,'Unauthorized workspace must remain hidden');
   assert.equal(checks.stylesheet,true);
   assert.equal(checks.overflow,false,'Unexpected horizontal overflow at '+width);
   console.log('PASS',width,checks.background);
   await page.close();
  }
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});

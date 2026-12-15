'use strict';
// Offline branded image generation, original photos displayed without cropping or retouching.
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const {zip}=require('./operations-export');
const dimensions={website:[1280,720],facebook:[1080,1080],instagram:[1080,1350]};
const escape=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
async function renderMediaPackage({draft,photos,publicRoot}){
 const [width,height]=dimensions[draft.channel];
 const inline=(file,mime)=>'data:'+mime+';base64,'+fs.readFileSync(path.join(publicRoot,file)).toString('base64');
 const logo=inline('assets/branding/phuket-kids-model-logo.png','image/png');
 const font=inline('assets/fonts/LINESeedSansTH_W_Rg.woff2','font/woff2');
 const label={spotlight:'TALENT SPOTLIGHT',news:'PKM MEDIA',showcase:'PERFORMANCE SHOWCASE'}[draft.format];
 const {chromium}=require('playwright'),browser=await chromium.launch({headless:true,timeout:15000});
 try{
 const context=await browser.newContext({viewport:{width,height},deviceScaleFactor:1,javaScriptEnabled:false,offline:true,serviceWorkers:'block'});await context.route('**/*',r=>r.abort());const page=await context.newPage();
 const entries=[];
 for(let i=0;i<photos.length;i++){
  const photo=photos[i],src='data:'+photo.mime+';base64,'+photo.bytes.toString('base64');
  const html=`<!doctype html><meta charset="utf-8"><style>@font-face{font-family:PKM;src:url('${font}')}*{box-sizing:border-box}html,body{margin:0;width:${width}px;height:${height}px;background:#0c1018;color:white;font-family:PKM,system-ui,sans-serif}main{width:${width}px;height:${height}px;padding:${height<800?32:44}px;display:grid;grid-template-rows:76px minmax(0,1fr) auto 26px;gap:16px}header{display:flex;align-items:center;gap:22px}header img{width:72px;height:72px;object-fit:contain}header span{font-size:27px;letter-spacing:3px}.frame{display:flex;justify-content:center;align-items:center;min-width:0;min-height:0;background:#151a24;border-radius:12px;overflow:hidden}.frame img{width:100%;height:100%;object-fit:contain}.title{font-size:${height<800?30:38}px;line-height:1.22;overflow-wrap:anywhere;margin:0;max-height:4.9em;overflow:hidden}.caption{min-height:26px;display:flex;align-items:center;justify-content:space-between;font-size:15px;color:#c5c9d2;letter-spacing:1px}.bar{width:100px;height:3px;background:linear-gradient(90deg,#00B9E5,#72BC39,#FFC400,#FF8515,#ED294C,#D82B8D)}</style><main><header><img src="${logo}" alt="PKM"><span>${label}</span></header><div class="frame"><img src="${src}" alt="Synthetic talent photo"></div><h1 class="title">${escape(draft.title)}</h1><div class="caption"><span>INTERNAL QA ONLY · SYNTHETIC</span><span class="bar"></span><span>${i+1} / ${photos.length}</span></div></main>`;
  await page.setContent(html,{waitUntil:'load',timeout:10000});
  const layout=await page.evaluate(async()=>{await document.fonts.ready;const t=document.querySelector('.title');return {images:[...document.images].every(i=>i.complete&&i.naturalWidth>0),titleHeight:t.clientHeight,titleScroll:t.scrollHeight,width:document.documentElement.scrollWidth,height:document.documentElement.scrollHeight};});
  if(!layout.images||layout.titleScroll>layout.titleHeight+2||layout.width>width||layout.height>height)throw Error('Template integrity '+JSON.stringify(layout));
  const png=await page.screenshot({type:'png',timeout:15000});entries.push(['graphic-'+(i+1)+'.png',png]);
 }
 entries.push(['caption.txt',Buffer.from(draft.title+'\n\n'+draft.body+'\n\n[INTERNAL QA ONLY · SYNTHETIC DATA]\n','utf8')]);
 const manifest={scope:'synthetic-internal-qa-only',templateVersion:'0.6.5',draftId:draft.id,revision:draft.revision,channel:draft.channel,width,height,assets:photos.map(p=>({id:p.id,sha256:p.sha256})),files:entries.map(([name,b])=>({name,sha256:crypto.createHash('sha256').update(b).digest('hex')}))};
 entries.push(['manifest.json',Buffer.from(JSON.stringify(manifest,null,2))]);return zip(entries);
 }finally{await browser.close();}
}
module.exports={renderMediaPackage};

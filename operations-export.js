'use strict';
const crypto=require('node:crypto');
const {formats,version,renderProduct}=require('./operations-products');
const maxBytes=32*1024*1024;
function crc32(buf){let crc=0xffffffff;for(const b of buf){crc^=b;for(let i=0;i<8;i++)crc=(crc>>>1)^((crc&1)?0xedb88320:0);}return (crc^0xffffffff)>>>0;}
function zip(entries){
 const chunks=[],central=[];let offset=0;
 for(const [name,data] of entries){
  if(!/^[a-z0-9][a-z0-9._-]{0,90}$/.test(name)||!Buffer.isBuffer(data))throw Error('Invalid archive entry');
  const n=Buffer.from(name),crc=crc32(data),h=Buffer.alloc(30),c=Buffer.alloc(46);
  h.writeUInt32LE(0x04034b50);h.writeUInt16LE(20,4);h.writeUInt16LE(33,12);h.writeUInt32LE(crc,14);h.writeUInt32LE(data.length,18);h.writeUInt32LE(data.length,22);h.writeUInt16LE(n.length,26);
  c.writeUInt32LE(0x02014b50);c.writeUInt16LE(20,4);c.writeUInt16LE(20,6);c.writeUInt16LE(33,14);c.writeUInt32LE(crc,16);c.writeUInt32LE(data.length,20);c.writeUInt32LE(data.length,24);c.writeUInt16LE(n.length,28);c.writeUInt32LE(offset,42);
  chunks.push(h,n,data);central.push(c,n);offset+=h.length+n.length+data.length;if(offset>maxBytes)throw Error('Archive too large');
 }
 const directory=Buffer.concat(central),end=Buffer.alloc(22);end.writeUInt32LE(0x06054b50);end.writeUInt16LE(entries.length,8);end.writeUInt16LE(entries.length,10);end.writeUInt32LE(directory.length,12);end.writeUInt32LE(offset,16);
 const result=Buffer.concat([...chunks,directory,end]);if(result.length>maxBytes)throw Error('Archive too large');return result;
}
async function renderExport({record,format,lang,type,options}){
 // Playwright is pinned in isolated CI; no additional production dependency or enablement.
 const {chromium}=require('playwright');
 const browser=await chromium.launch({headless:true,timeout:15000});
 try{
  const context=await browser.newContext({viewport:{width:1080,height:900},deviceScaleFactor:1,javaScriptEnabled:false,offline:true,serviceWorkers:'block'});
  await context.route('**/*',route=>route.abort());
  const page=await context.newPage();page.setDefaultTimeout(10000);
  const pdf=async k=>{await prepare(k);await page.emulateMedia({media:'print'});return page.pdf({preferCSSPageSize:true,printBackground:true,displayHeaderFooter:false,timeout:15000});};
  async function prepare(k){
   await page.emulateMedia({media:'screen'});
   const html=renderProduct(record,k,lang,options);
   await page.setContent(html,{waitUntil:'load',timeout:10000});
   const integrity=await page.evaluate(async()=>{await document.fonts.ready;return {images:[...document.images].every(i=>i.complete&&i.naturalWidth>0),width:document.documentElement.scrollWidth,height:document.documentElement.scrollHeight};});
   if(!integrity.images||integrity.width>1082||integrity.height>12000)throw Error('Render integrity failed');
  }
  let buffer;
  if(type==='pdf')buffer=await pdf(format);
  else if(type==='png'){await prepare(format);buffer=await page.locator('main').screenshot({type:'png',timeout:15000});}
  else if(type==='zip'&&format==='kit'){
   const entries=[];
   for(const k of Object.keys(formats).filter(x=>x!=='kit'))entries.push([k+'.pdf',await pdf(k)]);
   const manifest={version,language:lang,scope:'synthetic-internal-qa-only',generatedAt:new Date().toISOString(),files:entries.map(([name,b])=>({name,sha256:crypto.createHash('sha256').update(b).digest('hex')}))};
   entries.push(['manifest.json',Buffer.from(JSON.stringify(manifest,null,2))]);buffer=zip(entries);
  }else throw Error('Unsupported export');
  if(!Buffer.isBuffer(buffer)||buffer.length>maxBytes)throw Error('Output too large');
  return buffer;
 }finally{await browser.close();}
}
module.exports={renderExport,zip,crc32};

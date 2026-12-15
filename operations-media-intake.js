'use strict';
// Bounded signature screening only. Not a parser, decoder, malware scanner or sanitiser.
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const rules={
 'image/png':{ext:['.png'],folders:['profile','photos']},
 'image/jpeg':{ext:['.jpg','.jpeg'],folders:['profile','photos']},
 'image/webp':{ext:['.webp'],folders:['profile','photos']},
 'video/mp4':{ext:['.mp4'],folders:['videos']},
 'audio/wav':{ext:['.wav'],folders:['audio']},
 'audio/x-wav':{ext:['.wav'],folders:['audio']},
 'application/pdf':{ext:['.pdf'],folders:['documents']}
};
function mediaAccept(folder,name,mime){const r=rules[mime];return Boolean(r&&r.folders.includes(folder)&&r.ext.includes(path.extname(name).toLowerCase()));}
function signature(h,t,size,mime){
 const a=(start,end)=>h.subarray(start,end).toString('ascii');
 const end=(n)=>t.subarray(Math.max(0,t.length-n));
 if(mime==='image/png')return size>=45&&h.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10]))&&h.readUInt32BE(8)===13&&a(12,16)==='IHDR'&&h.readUInt32BE(16)>0&&h.readUInt32BE(20)>0&&h.readUInt32BE(16)*h.readUInt32BE(20)<=40000000&&end(12).equals(Buffer.from('0000000049454e44ae426082','hex'));
 if(mime==='image/jpeg')return size>=16&&h[0]===255&&h[1]===216&&h[2]===255&&end(2).equals(Buffer.from([255,217]));
 if(mime==='image/webp')return size>=20&&a(0,4)==='RIFF'&&a(8,12)==='WEBP'&&h.readUInt32LE(4)+8===size&&['VP8 ','VP8L','VP8X'].includes(a(12,16));
 if(mime==='audio/wav'||mime==='audio/x-wav')return size>=44&&a(0,4)==='RIFF'&&a(8,12)==='WAVE'&&h.readUInt32LE(4)+8===size&&a(12,16)==='fmt '&&h.readUInt32LE(16)>=16&&h.includes(Buffer.from('data'),36);
 if(mime==='video/mp4')return size>=24&&a(4,8)==='ftyp'&&h.readUInt32BE(0)>=16&&h.readUInt32BE(0)<=Math.min(size,h.length)&&['isom','iso2','mp41','mp42','avc1','M4V '].includes(a(8,12));
 if(mime==='application/pdf')return size>=24&&/^%PDF-[12]\.\d(?:\r|\n)/.test(h.toString('ascii',0,16))&&/%%EOF[\r\n\t ]*$/.test(t.toString('ascii'));
 return false;
}
async function inspectMedia(file,folder){
 if(!mediaAccept(folder,file.originalname,file.mimetype))throw Error('format');
 const f=await fs.promises.open(file.path,'r');
 let h,t;
 try{const st=await f.stat();if(!st.isFile()||st.size!==file.size||st.size<16)throw Error('size');h=Buffer.alloc(Math.min(st.size,65536));t=Buffer.alloc(Math.min(st.size,4096));const [hr,tr]=await Promise.all([f.read(h,0,h.length,0),f.read(t,0,t.length,st.size-t.length)]);if(hr.bytesRead!==h.length||tr.bytesRead!==t.length||!signature(h,t,st.size,file.mimetype))throw Error('signature');}finally{await f.close();}
 const hash=crypto.createHash('sha256');for await(const chunk of fs.createReadStream(file.path))hash.update(chunk);
 return {mime:file.mimetype==='audio/x-wav'?'audio/wav':file.mimetype,sha256:hash.digest('hex')};
}
module.exports={inspectMedia,mediaAccept,signature};

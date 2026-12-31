'use strict';
/** Build one offline synthetic Studio HTML for owner device review; no live credentials. */
const fs=require('node:fs'),path=require('node:path');
const root=path.resolve(__dirname,'..');
const source=fs.readFileSync(path.join(root,'studio/index.html'),'utf8');
const bridge=fs.readFileSync(path.join(root,'lib/studio-membership-mock.js'),'utf8');
const fixtures=fs.readFileSync(path.join(root,'studio/talent-preview-fixtures.js'),'utf8');
if(!source.includes('data-pkm-release="studio-demo-only"')||!fixtures.includes('synthetic-build-time-only'))throw Error('Unsafe source');
let output=source.replace('<script src="../lib/studio-membership-mock.js"></script>', '<script>\n'+bridge+'\n</script>')
.replace('<script src="./talent-preview-fixtures.js"></script>', '<script>\n'+fixtures+'\n</script>');
if(output===source||output.includes('<script src='))throw Error('Bundle failed');
if(/fetch\s*\(|XMLHttpRequest|WebSocket|\/api\//i.test(output))throw Error('Live API prohibited');
const dest=process.argv[2]||path.join(root,'studio','PKM-Studio-Offline-Review.html');
fs.mkdirSync(path.dirname(dest),{recursive:true});
fs.writeFileSync(dest,output);
console.log('Offline Studio demo built:',dest);

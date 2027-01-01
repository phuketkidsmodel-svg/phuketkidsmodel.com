'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const root=path.resolve(__dirname,'..');
const read=p=>fs.readFileSync(path.join(root,p),'utf8');
test('PKM ONE shared design is integrated into both DEV entry points',()=>{
 const local=read('one/index.html'),admin=read('admin.html');
 assert.match(local,/href="\/one\/design-system\/tokens\.css"/);
 assert.match(local,/<body class="pkm-one pkm-one-workspace">/);
 assert.match(admin,/href="pkm-one\/design-system\/tokens\.css"/);
 assert.match(admin,/class="feature-shell pkm-one"/);
});
test('Local and admin assets remain gated to DEV and an explicit allowlist',()=>{
 const server=read('server.js'),routes=read('one/routes.js');
 assert.match(server,/const oneDesignAsset = oneEnabled/);
 assert.match(server,/!showcaseImage && !oneDesignAsset/);
 assert.match(routes,/const designAssets = new Map/);
 assert.match(routes,/\/one\/design-system\//);
});
test('Release guards and hidden controls remain intact',()=>{
 const admin=read('admin.html'),css=read('pkm-one/design-system/tokens.css');
 assert.match(admin,/data-pkm-release="content-only"/);
 assert.match(admin,/id="admin-auth-panel" hidden/);
 assert.match(css,/\.pkm-one\[hidden\],\.pkm-one \[hidden\]\{display:none!important\}/);
});
test('Approved Thai and Latin font binaries exist and are referenced',()=>{
 const css=read('pkm-one/design-system/tokens.css');
 for(const family of ['NotoSansThai','LiberationSans']){
  for(const weight of ['Regular','Bold']){
   const file=family+'-'+weight+'.ttf';
   assert.ok(fs.statSync(path.join(root,'pkm-one/design-system/fonts',file)).size>10000,file);
   assert.ok(css.includes('./fonts/'+file),file);
  }
 }
});

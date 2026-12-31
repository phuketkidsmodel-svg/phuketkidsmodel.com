'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),cp=require('node:child_process');
test('offline Studio bundle embeds both synthetic modules without network',()=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'pkm-studio-offline-'));
 try{const file=path.join(dir,'review.html');cp.execFileSync(process.execPath,[path.join(__dirname,'../scripts/build-studio-offline-review.js'),file]);const s=fs.readFileSync(file,'utf8');
 assert.match(s,/PKMStudioMembershipMock/);assert.match(s,/PKMStudioTalentFixtures/);
 assert.match(s,/data-pkm-release="studio-demo-only"/);
 assert.doesNotMatch(s,/<script src=|fetch\s*\(|XMLHttpRequest|WebSocket|\/api\//i);
 assert.match(s,/function renderTalent\(\)/);
 }finally{fs.rmSync(dir,{recursive:true,force:true})}
});

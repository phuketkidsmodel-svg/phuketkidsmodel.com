'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),cp=require('node:child_process');
const root=path.join(__dirname,'..'),html=fs.readFileSync(path.join(root,'studio/index.html'),'utf8'),fixturePath=path.join(root,'studio/talent-preview-fixtures.js');
test('Studio renders approved synthetic Talent and denied Consent state',()=>{
 assert.match(html,/id="talent-list"/);
 assert.match(html,/function renderTalent\(\)/);
 assert.match(html,/renderTalent\(\);/);
 assert.match(html,/talent-preview-fixtures\.js/);
 assert.match(html,/record\.status!==200\|\|!record\.preview/);
 assert.doesNotMatch(html,/innerHTML\s*=/);
});
test('generated Talent fixtures match existing consent policy and redact private data',()=>{
 const before=fs.readFileSync(fixturePath,'utf8');
 cp.execFileSync(process.execPath,[path.join(root,'scripts/build-studio-talent-fixtures.js')],{cwd:root});
 const after=fs.readFileSync(fixturePath,'utf8');
 assert.equal(after,before,'fixture must be reproducible from the consent policy');
 const ctx={window:{}};vm.runInNewContext(after,ctx);
 const records=ctx.window.PKMStudioTalentFixtures.records;
 assert.equal(records[0].status,200);assert.equal(records[1].status,403);
 assert.equal(records[1].preview,null);
 for(const secret of ['date_of_birth','private_notes','private_url','secret','Hidden','phone'])assert.equal(after.includes(secret),false);
});

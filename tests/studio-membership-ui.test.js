'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const html=fs.readFileSync(path.join(__dirname,'../studio/index.html'),'utf8');
test('Studio includes responsive mock Membership summary and filtering',()=>{
 for(const id of ['membership-title','member-total','member-active','member-pending','membership-list'])assert.ok(html.includes('id="'+id+'"'));
 for(const plan of ['Essential','Premier','Signature'])assert.ok(html.includes('data-plan="'+plan+'"'));
 assert.match(html,/function renderMembership\(\)/);
 assert.match(html,/renderMembership\(\);renderTalent\(\);\s*\}\)\(\)/);
});
test('Membership demo cannot request personal APIs or expose raw PII',()=>{
 assert.match(html,/SYNTHETIC DATA/);
 assert.match(html,/MOCK-A1/);
 assert.doesNotMatch(html,/fetch\s*\(|XMLHttpRequest|WebSocket|\/api\//i);
 assert.doesNotMatch(html,/innerHTML\s*=/);
});

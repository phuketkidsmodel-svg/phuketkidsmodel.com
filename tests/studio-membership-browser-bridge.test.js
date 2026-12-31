'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const source=fs.readFileSync(path.join(__dirname,'../lib/studio-membership-mock.js'),'utf8');
const html=fs.readFileSync(path.join(__dirname,'../studio/index.html'),'utf8');
test('browser and Node use identical mock bridge with fail-closed checks',()=>{
 const browser={window:{}};vm.runInNewContext(source,browser);
 const node=require('../lib/studio-membership-mock');
 const args={session:{role:'owner',isSynthetic:true},prototype:true,rows:[{mockId:'MOCK-A1',plan:'Essential',status:'active',email:'hidden@example.invalid'}]};
 const a=node.makeMembershipStudioSummary(args),b=browser.window.PKMStudioMembershipMock.makeMembershipStudioSummary(args);
 assert.deepEqual(JSON.parse(JSON.stringify(b)),a);
 assert.equal(browser.window.PKMStudioMembershipMock.makeMembershipStudioSummary({...args,session:{role:'member',isSynthetic:true}}),null);
 assert.equal(JSON.stringify(b).includes('email'),false);
});
test('Studio loads shared bridge before inline app and uses its gated result',()=>{
 assert.match(html,/<script src="\.\.\/lib\/studio-membership-mock\.js"><\/script>\s*<script src="\.\/talent-preview-fixtures\.js"><\/script>\s*<script>/);
 assert.match(html,/PKMStudioMembershipMock\?\.makeMembershipStudioSummary/);
 assert.match(html,/if\(!membershipSummary\)/);
 assert.doesNotMatch(html,/fetch\s*\(|XMLHttpRequest|WebSocket|\/api\//i);
});

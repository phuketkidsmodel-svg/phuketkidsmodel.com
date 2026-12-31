'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {makeMembershipStudioSummary:bridge}=require('../lib/studio-membership-mock');
const session={isSynthetic:true,role:'owner'};
const rows=[{mockId:'MOCK-A1',plan:'Essential',status:'active',email:'private@example.invalid',paymentReference:'secret'},{mockId:'MOCK-A2',plan:'Premier',status:'pending',guardianName:'private'}];
test('owner sees counts and only whitelisted mock membership fields',()=>{
 const result=bridge({session,rows,prototype:true});
 assert.equal(result.total,2);
 assert.equal(result.byStatus.active,1);
 assert.equal(result.byStatus.pending,1);
 assert.equal(result.byPlan.Premier,1);
 const serialized=JSON.stringify(result);
 for(const forbidden of ['email','guardianName','paymentReference','secret','private'])assert.equal(serialized.includes(forbidden),false);
});
test('rejects unauthenticated, member, and unverified synthetic owner',()=>{
 for(const s of [null,{role:'member',isSynthetic:true},{role:'owner'},{role:'finance_admin',isSynthetic:true}])assert.equal(bridge({session:s,rows,prototype:true}),null);
});
test('rejects missing explicit prototype flag',()=>assert.equal(bridge({session,rows}),null));
test('rejects nonmock identity and unrecognized plan or status',()=>{
 for(const bad of [{...rows[0],mockId:'123'}, {...rows[0],plan:'VIP'}, {...rows[0],status:'paid'}])
   assert.equal(bridge({session,rows:[bad],prototype:true}),null);
});
test('rejects duplicate identities',()=>assert.equal(bridge({session,rows:[rows[0],rows[0]],prototype:true}),null));
test('empty synthetic membership set returns zero counts',()=>{
 const result=bridge({session,rows:[],prototype:true});
 assert.equal(result.total,0);
 assert.equal(result.byStatus.active,0);
});

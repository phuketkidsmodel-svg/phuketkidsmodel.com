'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {makeStudioTalentPreview:run}=require('../lib/studio-talent-mock');
const now=new Date('2027-01-01T00:00:00Z');
const ownerSession={role:'owner',isSynthetic:true};
function fixture(){return {synthetic:true,mockId:'MOCK-T1',now,scope:'project_portfolio',classification:{category:'adult',reviewed:true},adult:{capacity:{status:'verified',legalBasisReviewed:true,isAdult:true},consent:{scope:'project_portfolio',granted:true,expiresAt:'2027-02-01'}},session:{user:{role:'member',memberUuid:'MOCK-T1',displayName:'Demo Talent'}},result:{talentCardPrototype:true,profile:{display_name:'Demo Talent',primary_talent:'Guitar',date_of_birth:'2011-01-01',phone:'private'}},hierarchy:{talents:[{talent_name:'Guitar',private_notes:'secret'}],achievements:[{title:'Approved Mock',status:'approved'},{title:'Pending Mock',status:'pending'}],photos:[{title:'Demo Photo',status:'approved',private_url:'secret'}]}}}
const request=(overrides={})=>run({prototype:true,ownerSession,fixture:{...fixture(),...overrides}});
test('synthetic consented talent renders only sanitized approved preview',()=>{const r=request();assert.equal(r.status,200);assert.equal(r.preview.mockId,'MOCK-T1');assert.equal(r.preview.achievements.length,1);const json=JSON.stringify(r);for(const term of ['date_of_birth','phone','private_notes','private_url','secret','Pending Mock'])assert.equal(json.includes(term),false)});
test('withdrawn consent denies',()=>{const f=fixture();f.adult.consent.withdrawn=true;assert.equal(request({adult:f.adult}).status,403)});
test('unreviewed classification denies',()=>assert.equal(request({classification:{category:'adult',reviewed:false}}).status,403));
test('ambiguous guardian authority denies',()=>assert.equal(request({classification:{category:'guardian_required',reviewed:true},adult:null,guardian:{memberConsent:{granted:true,expiresAt:'2027-02-01'},guardianAuthorities:[]}}).status,403));
test('owner synthetic gate is required',()=>{for(const owner of [null,{role:'member',isSynthetic:true},{role:'owner'}])assert.equal(run({prototype:true,ownerSession:owner,fixture:fixture()}).status,403)});
test('mock identity mismatch denies',()=>assert.equal(request({mockId:'MOCK-T2'}).status,403));
test('non-synthetic profile denies',()=>assert.equal(request({synthetic:false}).status,403));
test('invalid disclosure scope denies',()=>assert.equal(request({scope:'download'}).status,403));

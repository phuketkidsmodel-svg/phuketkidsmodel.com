'use strict';
const {makeStudioTalentPreview}=require('../lib/studio-talent-mock');
const fs=require('node:fs'),path=require('node:path');
const now=new Date('2027-01-01T00:00:00Z');
function fixture(mockId,displayName,consentWithdrawn=false){
 return {synthetic:true,mockId,now,scope:'project_portfolio',
 classification:{category:'adult',reviewed:true},
 adult:{capacity:{status:'verified',legalBasisReviewed:true,isAdult:true},consent:{scope:'project_portfolio',granted:true,withdrawn:consentWithdrawn,expiresAt:'2027-02-01'}},
 session:{user:{role:'member',memberUuid:mockId,displayName}},
 result:{talentCardPrototype:true,profile:{display_name:displayName,primary_talent:'Guitar',summary:'ตัวอย่างโปรไฟล์สำหรับการทดสอบเท่านั้น',phone:'private',date_of_birth:'2010-01-01'}},
 hierarchy:{talents:[{talent_name:'Guitar',level:'Intermediate',private_notes:'secret'}],achievements:[{title:'Mock Showcase',status:'approved'},{title:'Hidden',status:'pending'}],photos:[{title:'Mock Portfolio',status:'approved',private_url:'secret'}]}
 };
}
const ownerSession={role:'owner',isSynthetic:true};
const records=[fixture('MOCK-T1','Demo Guitarist'),fixture('MOCK-T2','Demo Performer',true)].map(f=>({mockId:f.mockId,...makeStudioTalentPreview({prototype:true,ownerSession,fixture:f})}));
const json=JSON.stringify({mode:'synthetic-build-time-only',records});
if(/private|date_of_birth|phone|Hidden|secret/i.test(json))throw Error('PII leaked into fixture');
const dest=path.join(__dirname,'../studio/talent-preview-fixtures.js');
fs.writeFileSync(dest,'/* Generated synthetic-only preview; NOT live authorization. */\nwindow.PKMStudioTalentFixtures='+json+';\n');

'use strict';
const {simulatePrivateCardAccess}=require('./mock-card-integration');
/**
 * Gate 1/2 isolated Studio talent preview, synthetic fixtures only.
 * No routes, storage, client authorization, or production access.
 */
function makeStudioTalentPreview({prototype=false,ownerSession,fixture}={}){
 if(prototype!==true || !ownerSession || ownerSession.role!=='owner' ||
    ownerSession.isSynthetic!==true || !fixture || fixture.synthetic!==true ||
    typeof fixture.mockId!=='string' || !/^MOCK-[A-Z0-9-]{1,32}$/.test(fixture.mockId)){
  return {status:403,reason:'STUDIO_MOCK_ACCESS_DENIED',preview:null};
 }
 const {synthetic,mockId,...inputs}=fixture;
 if(!inputs.session || !inputs.session.user || inputs.session.user.role!=='member' ||
    inputs.session.user.memberUuid!==mockId){
  return {status:403,reason:'MEMBER_FIXTURE_MISMATCH',preview:null};
 }
 const decision=simulatePrivateCardAccess(inputs);
 if(decision.status!==200 || !decision.card)return {status:403,reason:decision.reason,preview:null};
 const {member_uuid,display_name,primary_talent,summary,talents,achievements,photos}=decision.card;
 return {status:200,reason:'SYNTHETIC_PREVIEW_ONLY',preview:{
  mockId:member_uuid,displayName:display_name,primaryTalent:primary_talent,
  summary,talents,achievements,photos
 }};
}
module.exports={makeStudioTalentPreview};

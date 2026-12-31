'use strict';
/**
 * PKM Studio ↔ Membership V41 synthetic read-only bridge.
 * Never accepts raw member PII, payment credentials, or client-assigned privileges.
 * Not an API endpoint; never connected to live data.
 */
const PLANS=Object.freeze(['Essential','Premier','Signature']);
const STATES=Object.freeze(['not_started','pending','active','expired','cancelled','suspended']);
function makeMembershipStudioSummary({session,rows,prototype=false}={}){
  if(prototype!==true || !session || session.isSynthetic!==true ||
     session.role!=='owner' || !Array.isArray(rows))return null;
  const totals=Object.fromEntries(STATES.map(x=>[x,0]));
  const plans=Object.fromEntries(PLANS.map(x=>[x,0]));
  const items=[];
  for(const row of rows.slice(0,300)){
    if(!row || typeof row!=='object' || !STATES.includes(row.status) ||
       !PLANS.includes(row.plan) || typeof row.mockId!=='string' ||
       !/^MOCK-[A-Z0-9-]{1,32}$/.test(row.mockId))return null;
    totals[row.status]++;plans[row.plan]++;
    items.push({mockId:row.mockId,plan:row.plan,status:row.status});
  }
  if(new Set(items.map(x=>x.mockId)).size!==items.length)return null;
  return {mode:'synthetic-read-only',total:items.length,byStatus:totals,byPlan:plans,items};
}
if(typeof module!=='undefined'&&module.exports)module.exports={makeMembershipStudioSummary};
if(typeof window!=='undefined')Object.defineProperty(window,'PKMStudioMembershipMock',{value:Object.freeze({makeMembershipStudioSummary}),writable:false,configurable:false});

'use strict';
const a=require('node:assert/strict');
module.exports=async({h,send,projectId,body})=>{
  const id='2'.repeat(32);
  const result=await send({...body,id});
  const [first]=result.turn.proposalIds;
  const approval={decision:'approve-selected',selectedIds:[first],id};
  const {turn}=await send(approval);
  a.equal(turn.state,'delegated');
  a.equal(turn.cards.length,1);
  a.deepEqual(turn.omitted,['이후 검토']);
  a.deepEqual((await send(approval)).turn.taskIds,[first]);
  await send({decision:'approve',id},409);
  const board=async()=>{
    const r=await h.api('projects?board='+projectId);
    const b=await r.json();
    a.equal(r.status,200,b.error||b.code);
    return b.projects.find(p=>p.id===projectId);
  };
  let row;
  for(let i=0;i<80;i++){
    row=await board();
    if(row.tasks[0].lastRun||row.tasks[0].launchBlock)break;
    await new Promise(r=>setTimeout(r,40));
  }
  a.equal(row.tasks.length,1);
  a.equal(row.tasks[0].stage,'doing',row.tasks[0].launchBlock?.message);
  a.equal(row.termIds.length,1);
  const state=await (await h.api('projects/leader?projectId='+projectId)).json();
  const card=state.turns.find(t=>t.id===id).cards[0];
  a.deepEqual(card.activity.destination,{kind:'term',id:row.termIds[0]});
};

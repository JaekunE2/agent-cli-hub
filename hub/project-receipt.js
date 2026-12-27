'use strict';

// No prompt bodies in the small polling response. Reuse the persisted request ID.
function receipt(project,history,id,version,active){
  const turn=history.findLast(t=>(t.version||'')===version && (!id || t.id===id));
  if(!turn)return id?{id,state:'unknown'}:null;
  const cards=project.tasks.filter(t=>turn.taskIds?.includes(t.id));
  let state='accepted';
  if(turn.state==='planning')state=active===turn.id?'accepted':'interrupted';
  else if(turn.blueprint)state='approval';
  else if(['failed','discarded','interrupted'].includes(turn.state))state=turn.state;
  else if(turn.dispatchError || cards.some(t=>t.launchBlock || t.reviewPaused || t.reviewStatus==='awaiting-input'))state='attention';
  else if(cards.length){
    const phases=cards.map(t=>t.timeline?.at(-1)?.phase);
    if(cards.every(t=>t.stage==='done'))state='done';
    else if(phases.some(p=>['writing','received','review','merge'].includes(p)))state='responding';
    else if(phases.includes('delivered'))state='delivered';
    else state='queued';
  }else if(turn.reply)state='answered';
  return {id:turn.id,state,at:turn.at};
}
module.exports=receipt;

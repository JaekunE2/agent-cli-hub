'use strict';

const waiting = t => t.stage !== 'done' && (t.reviewPaused || t.launchBlock || t.scopeAlert ||
  ['awaiting-input','merge-blocked','error'].includes(t.reviewStatus));

function visible(history, tasks) {
  const urgent=new Set(tasks.filter(waiting).map(t=>t.id));
  const owners=new Map();
  for(let i=history.length-1;i>=0 && owners.size<urgent.size;i--) {
    for(const id of history[i].taskIds||[])if(urgent.has(id)&&!owners.has(id))owners.set(id,history[i].id);
  }
  const pinned=new Set(owners.values());
  const turns=history.filter((turn,i)=>i>=history.length-80 || turn.blueprint || pinned.has(turn.id));
  const activityCards=new Map([...owners].slice(0,24));
  for(let i=turns.length-1;i>=0 && activityCards.size<24;i--){
    for(const id of turns[i].taskIds||[]){
      if(activityCards.size>=24)break;
      if(!activityCards.has(id))activityCards.set(id,turns[i].id);
    }
  }
  return {turns,activityCards,waitingIds:[...urgent]};
}
function forPlan(tasks,version){
  const rows=tasks.filter(t=>(t.version||'')===version);
  if(rows.length<=80)return rows;
  const pending=rows.filter(waiting);
  const recent=rows.filter(t=>!waiting(t)).slice(-Math.max(1,80-pending.length));
  return [...pending,...recent.slice(0,Math.max(0,80-pending.length))];
}
module.exports={visible,forPlan};

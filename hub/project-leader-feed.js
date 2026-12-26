'use strict';
const {createHash}=require('node:crypto');
function shortId(value){
  return createHash('sha256').update(JSON.stringify(value)).digest('base64url').slice(0,16);
}

// Only keep digests. A detached client, evicted revision or new server gets a fresh list.
function historyFeed(){
  const saved=new Map();
  return function read({input,project,turns,activity,owners,base,view}) {
    const byTurn=new Map();
    for(const [id,info] of activity){
      const owner=owners.get(id);
      if(!byTurn.has(owner))byTurn.set(owner,[]);
      byTurn.get(owner).push([id,shortId(info??null)]);
    }
    const revision=shortId([project.id,base,[...byTurn]]);
    if(input.since===revision)return {turnsRevision:revision,unchanged:true};
    const prior=input.delta===true && saved.get(input.since);
    const reuse=prior && prior.projectId===project.id;
    const rows=new Map(),changed=[];
    for(const turn of turns){
      const activityKey=shortId(byTurn.get(turn.id)||[]);
      const old=reuse && prior.rows.get(turn.id);
      if(old && prior.base===base && old.activityKey===activityKey){
        rows.set(turn.id,old);
        continue;
      }
      const data=view(turn);
      if(!input.delta){changed.push(data);continue}
      const hash=shortId(data);
      rows.set(turn.id,{hash,activityKey});
      if(old?.hash!==hash)changed.push(data);
    }
    if(input.delta){
      saved.set(revision,{projectId:project.id,rows,base});
      if(saved.size>24)saved.delete(saved.keys().next().value);
    }
    return reuse ? {turnsRevision:revision,delta:true,order:[...rows.keys()],turns:changed}
      : {turnsRevision:revision,turns:changed};
  };
}
module.exports={shortId,historyFeed};

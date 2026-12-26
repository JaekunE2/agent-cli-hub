'use strict';
const {agyQuotaGroupForModel,agyGroupHeadroom}=require('./agy-quota');
const fresh=stamp=>stamp && Date.now()-Date.parse(stamp)<300000;
const remaining=values=>{
  const known=values.filter(Number.isFinite);
  if(known.length)return Math.max(0,Math.min(100,100-Math.max(...known)));
};

// Only numeric headroom is passed to the planner. Unknown data leaves choices open.
module.exports=function quota({agent,account,usage,swap,agy,rank}){
  if(agent==='agy'){
    const groups=account
      ? fresh(swap?.fetchedAt) && swap.accounts?.find(a=>a.id===account)?.groups
      : fresh(agy?.fetchedAt) && agy.groups;
    if(Array.isArray(groups))return model=>{
      const group=agyQuotaGroupForModel(groups,model);
      if(group && (group.fiveH!=null || group.weekly!=null))return agyGroupHeadroom(group);
    };
    return;
  }
  const row=usage?.accounts?.find(a=>account?a.id===account:
    agent==='codex'?a.id==='auto-codex':a.provider==='Claude' && a.live && /Claude Code/.test(a.label));
  if(!row?.ok || (row.fetchedAt && !fresh(row.fetchedAt)))return;
  if(agent==='codex'){
    const [info]=rank([{id:row.id}],usage);
    if(!info || info.creditOnly)return;
    return ()=>info.limited?0:remaining([info.fiveH,info.weekly]);
  }
  if(agent==='claude')return model=>remaining((row.meters||[])
    .filter(m=>/5시간|5-hour|주간|weekly/i.test(m.name) &&
      (!/opus|sonnet/i.test(m.name) || m.name.toLowerCase().includes(model)))
    .map(m=>m.usedPercent));
};

'use strict';
function attention(core,hub){
  const reads=new core.AlertReads(hub.baseDir);
  return {
    identify(item){
      if(item.kind==='term'||item.kind==='structured')return item;
      const {kind,id,task,event,at,version}=item;
      return {...item,ackId:core.alertId(JSON.stringify({kind,id,task,event,at,version}))};
    },
    acknowledge(ids){
      const fresh=JSON.parse(reads.acknowledge(JSON.stringify(ids??null)));
      if(!fresh)return false;
      if(fresh.length)hub.publishEvent?.('attention-seen',{ids:fresh});
      return true;
    },
    unread(items){return reads.unread(items.map(i=>i.ackId||'')).map(i=>items[i]);}
  };
}
function schedule(core,data){
  const schedules=data.schedules.map(({id,state,revision,name})=>({id,state,revision,name}));
  const runs=data.runs.map(({id,createdAt,scheduleId,scheduleRevision,status,reason,errorSummary,targetSnapshot})=>
    ({id,createdAt,scheduleId,scheduleRevision,status,reason,errorSummary,targetSnapshot:{appId:!!targetSnapshot?.appId}}));
  return JSON.parse(core.scheduleNotices(JSON.stringify({schedules,runs})));
}
function projects(core){
  const select=(tasks,history)=>JSON.parse(core.projectCards(JSON.stringify({
    tasks:tasks.map(({id,stage,reviewPaused,launchBlock,scopeAlert,reviewStatus})=>
      ({id,stage,reviewPaused:!!reviewPaused,launchBlock:!!launchBlock,scopeAlert:!!scopeAlert,reviewStatus})),
    history:history?.map(({id,taskIds,blueprint})=>({id,taskIds,blueprint:!!blueprint}))
  })));
  return {
    visible(history,tasks){
      const {turns,activityCards,waitingIds}=select(tasks,history);
      return {turns:turns.map(i=>history[i]),activityCards:new Map(activityCards),waitingIds};
    },
    forPlan(tasks,version){
      const rows=tasks.filter(t=>(t.version||'')===version);
      return rows.length<=80?rows:select(rows).map(i=>rows[i]);
    }
  };
}
module.exports=(file,src)=>{
  const core="require('../runtime/hub-native.node')";
  for(const [dep,fn,arg] of [['attention-seen',attention,'hub'],['schedule-attention',schedule,'data'],['project-attention',projects,'']]){
    const call="require('./"+dep+"')"+(arg?'('+arg+')':'');
    if(src.includes(call))return src.replace(call,()=> '('+fn.toString()+')('+core+(arg?','+arg:'')+')');
  }
  throw Error('Missing native alert binding for '+file);
};

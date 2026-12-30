'use strict';
module.exports=function views(core,error,appOutputView){
  function invoke(op,input){
    const out=JSON.parse(core.scheduleDecision(op,JSON.stringify(input)));
    if(out.error)throw error(out.error,out.error==='INVALID_LIMIT'?'Limit must be 1 to 100':'Invalid run history cursor');
    return out.result;
  }
  const runView=(row,local)=>invoke('run',{row,local});
  const scheduleView=(row,local)=>invoke('view',{row,local});
  const newestFirst=(a,b)=>b.createdAt.localeCompare(a.createdAt)||b.id.localeCompare(a.id);
  const historyPage=(query,rows,local)=>invoke('page',{rows,local,limit:query.get('limit'),before:query.get('before')});
  return {runView,scheduleView,newestFirst,historyPage,appOutputView};
};

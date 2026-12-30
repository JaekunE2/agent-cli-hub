'use strict';
module.exports=function completed(call,require){
  return (hub,id,initial)=>{
    let input;
    if(require('./structured-chat').validId(id)){
      input={structured:true,reply:hub.structuredChat?.completedReplyId(id)};
    }else{
      const doc=hub.index?.get(id);
      const term=[...hub.terms.values()].find(t=>t.exited===null&&hub.termSessionId(t)===id);
      const {agent,turnEndedAt,turnAborted,needsInput,startupBlock,status}=term&&hub.termInfo(term)||{};
      input={initial,agent:doc?.agent,reply:doc?.completedReply,restoring:!!term?.restoring,
        info:{agent,turnEndedAt,turnAborted:!!turnAborted,needsInput:!!needsInput,startupBlock:!!startupBlock,status}};
    }
    const result=call('completed',input);
    if(result.error)throw Error(result.error);
    return result;
  };
};

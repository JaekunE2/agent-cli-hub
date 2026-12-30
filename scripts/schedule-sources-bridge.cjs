'use strict';
module.exports=function sources(core,bridge,require){
  return (hub,lastError)=>{
    const remote=require('./forge-events').remoteEvents(hub);
    return async(event,target,initial)=>{
      if(event==='issues'||event==='mrs')return remote(event,target,initial);
      if(event==='agent')return bridge.completed(hub,target,initial);
      if(event==='gpu')return core.scheduleGpu(hub.baseDir,hub.port);
      if(event==='chbook'){
        const inbox=hub.chbookActivity.view().inbox.map(({id,type,resolved})=>({id,type,resolved:!!resolved}));
        return bridge.call('feed',{event,inbox});
      }
      if(event==='error'){
        const at=lastError();
        return at?[String(at)]:[];
      }
      throw Error('지원하지 않는 이벤트입니다.');
    };
  };
};

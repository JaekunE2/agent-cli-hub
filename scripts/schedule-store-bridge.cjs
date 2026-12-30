'use strict';
module.exports=function storage(core,call,require){
  const fs=require('node:fs');
  function invoke(fn,...args){
    try{return fn(...args)}
    catch(e){e.code=e.message;throw e}
  }
  function read(file){
    const raw=invoke(core.scheduleRead,file);
    return raw==null?undefined:JSON.parse(raw);
  }
  function publish(file,value,install=fs.renameSync,ensure=true){
    if(install!==fs.renameSync&&install!==fs.linkSync)throw TypeError('Unsupported publish operation');
    invoke(core.schedulePublish,file,JSON.stringify(value),install===fs.linkSync,ensure,null);
  }
  function openStore(file){
    const raw=invoke(core.scheduleRead,file);
    let data=raw==null?{schemaVersion:1,seq:0,schedules:[],runs:[],manualRequests:{}}:JSON.parse(raw);
    let version=raw==null?'':invoke(core.scheduleVersion,raw);
    return {
      snapshot:()=>structuredClone(data),
      commit(next){
        const saved={...next,seq:data.seq+1};
        const body=JSON.stringify(saved);
        version=invoke(core.schedulePublish,file,body,false,true,version);
        data=JSON.parse(body);
        next.seq=data.seq;
        return data.seq;
      }
    };
  }
  function prune(data,now){
    const runs=data.runs.map(({id,scheduleId,status,reason,finishedAt})=>({id,scheduleId,status,reason,finishedAt}));
    const schedules=data.schedules.map(({id,state})=>({id,state}));
    const [keys,expired,archived]=call('prune',{now,runs,schedules,manualRequests:data.manualRequests});
    for(const key of keys)delete data.manualRequests[key];
    for(const [name,list] of [['runs',expired],['schedules',archived]]){
      if(!list.length)continue;
      const skip=new Set(list);
      data[name]=data[name].filter((_,i)=>!skip.has(i));
    }
  }
  return {read,publish,openStore,prune};
};

'use strict';
// Bridge the existing synchronous Hub methods to the native project registry.
module.exports=function projects(core,harness){
  const call=(op,args={})=>JSON.parse(core.researchProject(harness,op,JSON.stringify(args)));
  const node=process.execPath;
  const templateVars=()=>call('vars',{node});
  const readState=dir=>call('read',{dir});
  return {...call('metadata'),
    config:()=>call('config'),
    listProjects:()=>call('list'),
    templateVars,
    renderTemplate:(text,vars=templateVars())=>call('render',{text,vars}),
    slugify:name=>call('slug',String(name||'')),
    createProject:options=>call('create',{options,node}),
    readState,
    updateState(dir,fn){
      for(let i=0;i<3;i++){
        const before=readState(dir),after=structuredClone(before);
        fn(after);
        if(call('update',{dir,before,after}))return after;
      }
      throw Error('다른 작업에서 연구 상태를 갱신했습니다. 다시 시도해 주세요.');
    },
    appendInbox(dir,text,from='사용자'){
      const stamp=new Date().toLocaleString('ko-KR',{hour12:false});
      call('inbox',{dir,text,from,stamp});
    }
  };
};

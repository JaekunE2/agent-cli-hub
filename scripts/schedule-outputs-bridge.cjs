'use strict';
module.exports=bridge=>{
  function get(dir,app,run,old){
    const {id,createdAt,cwd,outputs,actions}=app;
    const {appId,actionId}=run.targetSnapshot;
    return bridge.call('archive',{op:'output',dir,now:Date.now(),
      app:{id,createdAt,cwd,outputs,actions:actions?.map(({id})=>({id}))},
      run:{id:run.id,status:run.status,targetSnapshot:{appId,actionId},appOutput:run.appOutput},
      old:old&&{runId:old.runId,status:old.status,actionId:old.actionId,startedAt:old.startedAt,
        finishedAt:old.finishedAt,outputView:old.outputView}});
  }
  function verifiedPath(app,{path,size,mtimeMs},actionId){
    return get('',app,{status:'succeeded',targetSnapshot:{appId:app.id,actionId},
      appOutput:{path,size,mtimeMs}})?.file||false;
  }
  function scheduleAppOutputs(runs,{loadStore,loadRuns,archiveDir}){
    const outputs=new Map();
    outputs.details=new Map();
    let apps,history;
    for(const run of runs){
      const {appId,actionId}=run.targetSnapshot||{};
      if(!appId)continue;
      const prior=status=>(history??=loadRuns())[appId]?.find(r=>
        r.runId===run.id&&r.actionId===actionId&&r.status===status);
      if(run.reason==='APP_FAILED'&&!run.errorSummary){
        const old=prior('error');
        if(old)outputs.details.set(run.id,{errorSummary:bridge.appFailure(old)});
      }
      if(run.status!=='succeeded')continue;
      if(run.appOutput)outputs.details.set(run.id,{status:'unavailable'});
      apps??=new Map(loadStore().apps.map(app=>[app.id,app]));
      const app=apps.get(appId);
      if(!app?.cwd)continue;
      const info=get(archiveDir,app,run,run.appOutput?undefined:prior('ok'));
      if(!info)continue;
      if(info.file)outputs.set(run.id,info.file);
      const {status,expiresAt,skipped}=info;
      outputs.details.set(run.id,{status,expiresAt,skipped:skipped??undefined});
    }
    return outputs;
  }
  return {scheduleAppOutputs,verifiedPath};
};

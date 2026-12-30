'use strict';
module.exports=function archive(call,require,core){
  const verified=(file,ref)=>core.scheduleVerified(file,ref.size,ref.archive.digest);
  const invoke=(op,data)=>call('archive',{op,now:Date.now(),...data});
  const registration=app=>JSON.stringify([app.id,app.createdAt]);
  const prefix=(app,id,action,r)=>JSON.stringify([id,action,require('node:fs').realpathSync(app.cwd),
    r.kind,r.path,r.size,r.mtimeMs]);
  const retention={days:30,fileMiB:8,totalMiB:128,files:500};
  return {retention,lifetime:retention.days*86400000,maxSize:retention.fileMiB*1048576,
    appKey:app=>invoke('key',{registration:registration(app)}),
    prune:(dir,reserve=null,purge=null)=>invoke('prune',{dir,reserve,purge}),
    capture(dir,app,run,{path,size,mtimeMs},kind,real){
      const ref={path,size,mtimeMs,kind};
      try{
        ref.archive=invoke('capture',{dir,ref,real,registration:registration(app),
          prefix:prefix(app,run.runId,run.actionId,ref)});
      }catch{ref.archive='failed'}
      return ref;
    },
    lookup(dir,app,run){
      return invoke('lookup',{dir,ref:run.appOutput,registration:registration(app),
        prefix:prefix(app,run.id,run.targetSnapshot.actionId,run.appOutput)});
    },
    verified,intact:(file,ref)=>!!verified(file,ref)
  };
};

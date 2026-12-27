'use strict';
const fs=require('node:fs'),path=require('node:path');
const {createHash}=require('node:crypto');
const {writeJsonAtomic}=require('./vault-formats');
const {signature}=require('./project-start-guard');
const dir=hub=>path.join(hub.baseDir,'data','project-pending');
const name=(projectId,taskId)=>createHash('sha256').update(JSON.stringify([projectId,taskId])).digest('hex')+'.json';

// Only fresh CLI starts before spawn are replayable. Never store prompt text or credentials.
function record(hub,project,task,draft,options,basis){
  if(!hub.baseDir || !project || !task || task.stage!=='planned' || task.apiExecution ||
     task.lastRun || task.termId || task.reviewPaused || project.pausedAt || task.autoExclude ||
     draft._rawPrompt || draft.retry || draft.resume || draft.skipPermissions || draft.trustStartupHooks ||
     options?.improvement || options?.trackHandoff || options?.recovered)return;
  const projectId=project.id,taskId=task.id;
  const file=path.join(dir(hub),name(projectId,taskId));
  writeJsonAtomic(file,{projectId,taskId,basis,at:Date.now(),autoDispatch:draft.autoDispatch!==false && draft._autoDispatch!==false});
  return ()=>fs.rmSync(file,{force:true});
}

async function recover(hub,start){
  if(!hub.baseDir || !fs.existsSync(dir(hub)) || !hub.getPtyHostPid?.())return;
  for(const file of fs.readdirSync(dir(hub))){
    if(!/^[a-f0-9]{64}\.json$/.test(file))continue;
    const target=path.join(dir(hub),file);
    try{
      const {projectId,taskId,basis,at,autoDispatch}=JSON.parse(fs.readFileSync(target,'utf8'));
      if(file!==name(projectId,taskId) || hub.isProjectTaskStarting(projectId,taskId))continue;
      const p=hub.projects.list().find(x=>x.id===projectId),t=p?.tasks.find(x=>x.id===taskId);
      fs.unlinkSync(target);
      if(!t || t.stage!=='planned' || t.lastRun || t.termId || t.reviewPaused || t.autoExclude ||
         p.pausedAt || p.archivedAt || signature(p,t)!==basis || !(Date.now()-at<900000) ||
         [...hub.terms.values()].some(x=>x.meta?.projectTask?.projectId===projectId &&
           x.meta.projectTask.taskId===taskId))continue;
      await start({projectId,taskId,_autoDispatch:autoDispatch,skipPermissions:false,trustStartupHooks:false});
    }catch(e){console.warn('[project-start-recovery]',e.code || e.name);}
  }
}
module.exports={record,recover};

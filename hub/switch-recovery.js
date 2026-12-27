'use strict';

// A missing PTY acknowledgement may mean a live process. Never start a second copy.
async function spawn(hub,options){
  let term;
  try { term=hub.createTerm(options); }
  catch { return {failed:true}; }
  if(!term?.id)return {uncertain:true};
  if(term.spawnResult){
    const result=await Promise.resolve(term.spawnResult).catch(()=>null);
    if(!result)return {uncertain:true};
    if(result.error || result.ok===false){
      if(hub.terms.get(term.id)===term)hub.terms.delete(term.id);
      return {failed:true};
    }
    if(result.id!=null && String(result.id)!==String(term.id) ||
        result.meta?.spawnedAt && term.meta?.spawnedAt && result.meta.spawnedAt!==term.meta.spawnedAt ||
        result.ok!==true && result.id==null)return {uncertain:true};
    if(result.exited!=null)return {failed:true};
  }
  if(term.exited!=null)return {failed:true};
  return {term};
}

async function restore(hub,source,sid,agent,workspaceLaunch,codexLaunch){
  if(!source?.meta || !sid || source.exited===null || source.meta.remoteRun)return;
  const meta=source.meta;
  const id=source.account?.id || meta.account?.id || '';
  const auth=/^(default|__cli__:.*|agy-cli|auto-codex)?$/.test(id)
    ? {env:{}} : hub.projectAccounts.resolve(agent,id);
  if(auth.switchAgySwap)await hub.ensureAgySwap(auth);
  const me=hub.cliModelEffortArgs(agent,meta.model,meta.effort);
  const launch=agent==='codex'?codexLaunch([...me,'resume',sid])
    : {cmd:meta.cmd,args:[agent==='agy'?'--conversation':'--resume',sid,...me]};
  const {term}=await spawn(hub,{...launch,agent,env:auth.env,account:source.account || meta.account,
    title:source.title,customTitle:meta.customTitle,cwd:source.cwd || meta.cwd,strictCwd:!workspaceLaunch,
    workspaceLaunch,workspaceCli:agent,model:meta.model,effort:meta.effort,
    operator:meta.operator,projectTask:meta.projectTask,projectMerge:meta.projectMerge,
    projectPrompt:meta.projectPrompt,parentTermId:meta.parentTermId,windowParent:meta.windowParent,
    trustStartupHooks:false,rememberPreferences:false});
  return term;
}
module.exports={spawn,restore};

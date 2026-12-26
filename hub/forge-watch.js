'use strict';
const path=require('node:path');
const {readJsonSafe,writeJsonAtomic}=require('./vault-formats');
const {versionWorkspace}=require('./version-files');
const action=require('./forge-action');

module.exports=function watch(hub,repository=require('./forge').repository,clean) {
  const file=path.join(hub.baseDir,'data','review-watch.json');
  let rows=readJsonSafe(file,[]) || [];
  const key=(p,t)=>JSON.stringify([p.id,t||'']);
  const get=(p,t)=>rows.find(r=>r.key===key(p,t));
  function configure(project,task,cwd,data,enabled) {
    const old=get(project,task);
    const next=rows.filter(row=>row!==old);
    if(enabled){
      const {ref,branch,base,commit,notes}=data;
      next.push({key:key(project,task),id:project.id,task,cwd,branch,base,commit,
        number:ref.number,version:project.currentVersion,expanded:true,seen:notes.map(n=>n.id)});
    }
    writeJsonAtomic(file,next);
    rows=next;
  }
  let running=false;
  async function tick() {
    if(running)return;
    running=true;
    try {
      for(const row of [...rows]) {
        try {
          const current=()=>{
            const project=hub.projects.list().find(p=>p.id===row.id);
            if(!project || project.pausedAt || get(project,row.task)!==row || project.currentVersion!==row.version)return;
            const card=row.task && project.tasks.find(t=>t.id===row.task);
            const cwd=row.task ? card && (card.worktreePath || versionWorkspace(project,card.version)) : project.cwd;
            if(cwd===row.cwd)return project;
          };
          const p=current();
          if(!p)continue;
          const site=await repository(row.cwd);
          if(row.base!==site.base || site.branch!==row.branch) continue;
          const data=await action(hub,p,row.cwd,{action:'inspect'},site,clean);
          if(data.ref?.number!==row.number || data.commit!==row.commit || data.ref.commit!==row.commit)continue;
          const seen=new Set(row.seen);
          const pending=new Map(data.notes.filter(n=>!n.stale && (row.expanded || typeof n.id==='number') && !seen.has(n.id)).map(n=>[n.id,n.text]));
          if(!pending.size || !current())continue;
          await action(hub,p,row.cwd,{...row,action:'register'},site,clean,current,{
            pending,
            saved(id){
              row.seen.push(id);
              try { writeJsonAtomic(file,rows); } catch(err) { row.seen.pop(); throw err; }
            }
          });
        } catch { /* A stale or unavailable repository must not block other projects. */ }
      }
    } finally {running=false;}
  }
  return {configure,tick,get};
};

'use strict';
const fs=require('node:fs'),path=require('node:path');
const {versionWorkspace}=require('./version-files');
const {edits}=require('./session-edit-overlaps');
const {overlap}=require('./project-ownership');

function targets(cwd,files){
  if(!cwd || !files?.length)return [];
  let root;
  try{root=fs.realpathSync.native(cwd);}catch{return [];}
  return files.map(f=>path.resolve(root,f).split(path.sep).join('/'));
}
// Compare actual working folders. When integrating, check the destination
// again even if worktree isolation allowed both edits to proceed.
function conflict(hub,project,task,starting,integrating=false){
  if(!task.writePaths?.length)return;
  const files=targets(!integrating && task.worktreePath || versionWorkspace(project,task.version),task.writePaths);
  if(!files.length)return;
  for(const other of hub.projects.list()){
    if(other.id===project.id)continue;
    for(const item of other.tasks){
      if(!item.writePaths?.length || !['doing','review','merge'].includes(item.stage) &&
         !starting?.has(other.id+':'+item.id))continue;
      const root=item.worktreePath||versionWorkspace(other,item.version);
      const file=overlap(files,targets(root,item.writePaths));
      if(file)return task.writePaths[files.indexOf(file)]+' · '+other.name+' / '+item.title+' 작업 중';
    }
  }
  for(const term of hub.terms.values()){
    if(term.exited!==null || !term.cwd || term.meta?.projectTask || term.meta?.remoteRun || term.restoring)continue;
    const sid=hub.termSessionId?.(term)||term.meta?.sessionId;
    const doc=sid && hub.index?.get(sid);
    const changed=edits(hub,term,sid,doc);
    const file=overlap(files,targets(term.cwd,changed.filter(f=>typeof f==='string')));
    if(file)return task.writePaths[files.indexOf(file)]+' · 일반 세션 t:'+term.id+' 최근 편집 확인 필요';
  }
}
module.exports={conflict};

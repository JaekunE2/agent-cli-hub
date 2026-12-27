'use strict';
const path=require('node:path');
const {realpath,stat}=require('node:fs/promises');
const {editOverlaps}=require('./session-edit-overlaps');
async function projectRoot(cwd) {
  if(!cwd || !path.isAbsolute(cwd) || /^[\\/]{2}/.test(cwd)) return;
  let dir=await realpath(cwd).catch(()=>null);
  while(dir && dir!==path.dirname(dir)) {
    if(await stat(path.join(dir,'.git')).catch(()=>null)) return dir;
    dir=path.dirname(dir);
  }
}

module.exports=async function context(hub,agents,cwd) {
  const root=await projectRoot(cwd);
  const sessions=new Map();
  if(root) {
    const dirs=await Promise.all(agents.map(t=>projectRoot(t.cwd)));
    agents=agents.filter((_,i)=>dirs[i]===root);
  }
  const overlaps=await editOverlaps(hub,agents,cwd,root||cwd,sessions);
  return {sessions:[...sessions.values()],overlaps,root:root||cwd,git:!!root};
};
module.exports.projectRoot=projectRoot;

'use strict';
const {createHash}=require('node:crypto');
const path=require('node:path');
const fs=require('node:fs/promises');

function chatTarget(hub,scope) {
  if (scope.sid && !scope.term) {
    const chat=hub.structuredChat?.load(scope.sid);
    if (!chat?.cwd || chat.id!==scope.sid || hub.projects?.hidden?.().has(scope.sid)) {
      throw Error('연결된 대화가 변경되었습니다.');
    }
    return {project:{id:chat.id,cwd:chat.cwd},task:{id:'compare',stage:'planned'},chat};
  }
  const term=hub.terms.get(String(scope.term));
  if (!term?.startedAt || term.exited!==null || term.meta?.remoteRun ||
      String(term.startedAt)!==String(scope.startedAt) || !term.cwd) {
    throw Error('터미널이 변경됐습니다. 현재 대화에서 다시 여세요.');
  }
  const id=createHash('sha256').update(JSON.stringify([term.id,term.startedAt,term.cwd])).digest('hex');
  return {project:{id:'chat-'+id,cwd:term.cwd},task:{id:'compare',stage:'planned'},term};
}

async function chatScope(hub,scope,action) {
  const {project,task,term,chat}=chatTarget(hub,scope);
  const cwd=await fs.realpath(project.cwd);
  await hub.workspaceExecution.plan({folders:{primaryCwd:cwd,referenceDirs:[]},cwd});
  const busy=()=>chat ? !['idle','done','stopped','failed'].includes(chat.status) ||
    chat.queue?.length || chat.pendingQuestions?.length || hub.structuredChat.activeStates()[chat.id]
    : hub.termInfo(term).status!=='idle';
  if (action==='apply' && busy()) throw Error('원래 대화의 실행이 끝난 뒤 적용하세요.');
  return {project,task};
}

async function testsIn(cwd) {
  const found=[];
  for (const dir of ['','tests','test']) {
    const folder=path.join(cwd,dir);
    if ((await fs.lstat(folder).catch(()=>null))?.isDirectory()) {
      for (const f of await fs.readdir(folder,{withFileTypes:true})) {
        if(f.isFile() && /\.test\.[cm]?js$/i.test(f.name)) found.push([dir,f.name].filter(Boolean).join('/'));
        if (found.length===100) return found;
      }
    }
  }
  return found;
}

module.exports={chatTarget,chatScope,testsIn};

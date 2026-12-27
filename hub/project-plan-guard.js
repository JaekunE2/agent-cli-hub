'use strict';
const {stamp,inspect}=require('./project-plan-files');
const {versionWorkspace}=require('./version-files');
const {shortId}=require('./project-leader-feed');
const fail=()=>{throw Error('계획의 기준 폴더·브랜치 또는 담당 파일이 변경됐습니다. 변경 내용을 확인하고 계획을 다시 요청하세요.');};
const scope=t=>t.writePaths||t.planTarget?.writePaths||[];
const key=t=>t.planTarget?.id||t.id;
const definition=t=>shortId([t.title,t.detail,t.checks||[],scope(t)]);
async function capture(project,version,tasks,resolve){
  if(!tasks.some(t=>scope(t).length))return;
  const {cwd,commit}=version && resolve ? resolve(project,version) : {cwd:versionWorkspace(project,version)};
  if(commit)return {commit,cwd};
  return stamp(cwd,tasks.map(scope));
}
async function verify(project,turn,tasks,resolve){
  if(turn.decisionVersion!==undefined && turn.decisionVersion!==require('./project-harness').decisionVersion(project))fail();
  const original=turn.blueprint.files;
  const snapshot=await capture(project,turn.version,tasks,resolve);
  if(!snapshot)return;
  if(snapshot.commit){
    if(original?.commit!==snapshot.commit||original.cwd!==snapshot.cwd)fail();
    return;
  }
  if(original?.root!==snapshot.root || original.head!==snapshot.head)fail();
  return tasks.map((task,i)=>{
    const index=turn.blueprint.tasks.findIndex(t=>t.id===task.id);
    const digest=snapshot.files[i];
    if(original.files[index]!==digest)fail();
    return {id:key(task),digest,definition:definition(task)};
  });
}
async function beforeLaunch(store,project,task,cwd){
  if(!task.leaderTurnId || task.lastRun)return;
  const turn=store.leaderTurns(project.id).find(t=>t.id===task.leaderTurnId);
  if(turn?.decisionVersion!==undefined && turn.decisionVersion!==require('./project-harness').decisionVersion(project))fail();
  const saved=turn?.approvedFiles?.find(file=>file.id===task.id);
  if(!saved)return;
  if(saved.definition!==definition(task))fail();
  const root=await require('node:fs/promises').realpath(cwd);
  if(saved.digest!==await inspect(root,scope(task)))fail();
}
module.exports={capture,verify,beforeLaunch};

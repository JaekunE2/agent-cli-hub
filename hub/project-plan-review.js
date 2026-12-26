'use strict';
const {createHash}=require('node:crypto');
const {checklist}=require('./project-checks');
const hash=value=>createHash('sha256').update(JSON.stringify(value)).digest('hex');

function basis(project,version) {
  const {revision,updatedAt,tasks,versions,termIds,fileRuns,...config}=project;
  return {
    '목표·설정':hash(config),
    '기준 버전':hash([versions?.map(v=>v.number),versions?.find(v=>v.number===version)]),
    '작업 카드':hash(tasks.filter(t=>(t.version||'')===version).map(t=>{
      const {lastOutput,lastSessionId,...card}=t;
      return card;
    })),
  };
}

function changed(project,turn,effective,cache=new Map()) {
  const b=turn.blueprint;
  const reasons=[];
  if(JSON.stringify(b.executor)!==JSON.stringify(effective))reasons.push('설계 실행기');
  if(project.revision!==b.revision){
    if(!b.basis)reasons.push('프로젝트');
    else {
      if(!cache.has(turn.version))cache.set(turn.version,basis(project,turn.version));
      const current=cache.get(turn.version);
      for(const key of Object.keys(current))if(current[key]!==b.basis[key])reasons.push(key);
    }
  }
  return reasons;
}

// Edit only display text and checks. Assignment, paths and dependencies come from the saved plan.
function revise(saved,edit) {
  const b=saved.blueprint;
  const index=b.tasks.findIndex(task=>task.id===edit?.id);
  if(index<0 || typeof edit.title!=='string'|| !edit.title.trim() || edit.title.length>240 ||
    typeof edit.detail!=='string'||edit.detail.length>6000) throw Error('작업 제목과 설명을 확인하세요.');
  const title=edit.title.trim();
  if(b.tasks.some((t,i)=>i!==index && t.title.toLowerCase()===title.toLowerCase()))
    throw Error('같은 제목의 작업이 이미 있습니다.');
  const task={...b.tasks[index],title,detail:edit.detail.trim()};
  if(task.checks)task.checks=checklist(edit.checks);
  delete task.aiChoice;
  const tasks=b.tasks.slice();
  tasks[index]=task;
  return {...saved,blueprint:{...b,tasks},planRevision:(saved.planRevision||0)+1,
    proposals:tasks.map(t=>t.title),...(task.checks && {proposalChecks:tasks.map(t=>t.checks)})};
}
function selected(tasks,ids) {
  if(ids===undefined)return tasks;
  if(!Array.isArray(ids)||!ids.length||ids.length>tasks.length)
    throw Error('실행할 작업을 하나 이상 선택하세요.');
  const keys=new Set(ids);
  const result=tasks.filter(t=>keys.has(t.id));
  if(result.length!==ids.length)throw Error('선택한 작업이 계획과 다릅니다.');
  for(const task of result)if(task.after?.some(id=>!keys.has(id)))
    throw Error(task.title+' 작업에 필요한 선행 작업을 함께 선택하세요.');
  return result;
}
module.exports={basis,changed,revise,selected};

'use strict';

const agents=['codex','claude','agy'];
function automatic(project,config,task){
  return project.autoModel===true && agents.includes(project.agent) && project.agent===config.agent &&
    (project.account||'')===(config.account||'') && !task?.apiExecution &&
    !task?.model && !task?.effort;
}

function catalog(hub,project){
  if(!project?.autoModel || !agents.includes(project.agent))return;
  const {MODEL_RE,efforts}=require('./project-validation');
  const {agent,account}=project;
  const models=agent==='claude' ? [
    {id:'opus',levels:['low','medium','high','xhigh','max']},
    {id:'sonnet',levels:['low','medium','high']},
  ] : hub?.projectModelCatalog?.(agent,account)||[];
  const options=new Set(), remaining={};
  const quota=hub?.projectModelQuota?.(agent,account);
  for(const {id,levels} of models){
    if(!id || !MODEL_RE.test(id) || id.startsWith('-'))continue;
    const percent=quota?.(id);
    if(Number.isFinite(percent)){
      if(percent<=0)continue;
      remaining[id]=Math.ceil(percent);
    }
    const suffix=agent==='agy' && id.match(/-(low|medium|high|xhigh|max)$/)?.[1];
    for(const level of suffix?[suffix]:levels||[]){
      if(level && efforts.includes(level))options.add(id+'@'+level);
    }
  }
  return {agent,options:[...options],...(Object.keys(remaining).length && {remaining})};
}

function planCatalog(hub,project,parent){
  if(project.execution?.card || (parent && !automatic(project,{
    agent:parent.agent || project.agent,account:parent.account ?? project.account
  },parent)))return;
  return catalog(hub,project);
}

function clean(choice){
  const {MODEL_RE,efforts}=require('./project-validation');
  if(!choice || !agents.includes(choice.agent) || typeof choice.model!=='string' ||
     !choice.model || !MODEL_RE.test(choice.model) || choice.model.startsWith('-') ||
     !choice.effort || !efforts.includes(choice.effort) ||
     typeof choice.reason!=='string' || !choice.reason.trim() || choice.reason.length>200)return;
  const {agent,model,effort,reason}=choice;
  return {agent,model,effort,reason:reason.trim()};
}

function valid(routing,choice){
  return !!clean(choice) && routing?.agent===choice.agent &&
    routing.options.includes(choice.model+'@'+choice.effort);
}

function parse(routing,row){
  if(!routing?.options.length)return {};
  const [model,effort]=String(row.execution).split('@');
  const aiChoice=clean({agent:routing.agent,model,effort,reason:row.selectionReason});
  if(!valid(routing,aiChoice) || !routing.options.includes(row.execution))
    throw Error('AI가 선택한 모델·추론 조합이나 선택 이유를 확인할 수 없습니다. 다시 설계하세요.');
  return {aiChoice};
}
module.exports={catalog,planCatalog,automatic,parse,valid,clean};

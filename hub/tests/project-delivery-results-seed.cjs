'use strict';
const fs=require('node:fs'),{randomUUID}=require('node:crypto');
module.exports=(dir,{cwd,reviewSettings})=>{
  fs.copyFileSync(require.resolve('../../scripts/native-binding-cli.cjs'),dir+'/binding.cjs');
  fs.copyFileSync(require.resolve('../../scripts/native-project-unwrap.cjs'),dir+'/unpack.cjs');
  fs.copyFileSync(require.resolve('./project-delivery-results-worker.cjs'),dir+'/worker.cjs');
  fs.writeFileSync(dir+'/codex.cmd','@echo off\r\nif not defined ACH_TERM_ID exit /b 2\r\n"'+process.execPath+'" "%~dp0worker.cjs"\r\n');
  fs.writeFileSync(cwd+'/project-test','');
  const project={id:'demo',name:'Results',agent:'codex',cwd,revision:1,termIds:[]};
  const card=id=>({id,title:'Check '+id,detail:'inspect',after:[],stage:'planned',writePaths:[]});
  // Persist two historical control cases. The active tasks have no seeded input or output.
  const link={ids:[],tasks:{},agents:{}};
  const old=['hidden','unrelated'].map((id,index)=>{
    const sid=randomUUID(),runId=randomUUID(),termId=String(91+index);
    project.termIds.push(termId);
    const history=['waiting','delivered','confirmed','received'].map((phase,i)=>({phase,at:i+1}));
    link.ids.push(sid);link.tasks[sid]=id;link.agents[sid]='codex';
    return {...card(id),stage:'done',reviewStatus:'approved',lastSessionId:sid,termId,
      lastRun:{agent:'codex',termId,runId,automatic:true,startedAt:2,endedAt:4},
      handoff:{runId,history},
      lastOutput:'Restricted '+id+' text',reviewNote:'Restricted '+id+' note'};
  });
  fs.writeFileSync(dir+'/data/projects.json',JSON.stringify({
    projects:[{...project,tasks:old}],links:{demo:link},hidden:[link.ids[0]]}),{flag:'wx'});
  const tasks=[...old.map(t=>({...card(t.id),stage:'done',termId:t.termId})),card('Alpha'),card('Beta'),
    {...card('join'),after:['Beta','hidden','Alpha']}];
  return {...project,tasks,reviewSettings,autopilot:true,maxConcurrent:2};
};

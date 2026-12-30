'use strict';
const a=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
module.exports=async({dir,work,card,post,h,overview})=>{
  a.match(path.basename(dir),/^native-launch-/);
  const {project:p}=await post('',{name:'mock',cwd:work,agent:'codex',termIds:[],tasks:[card('a')]});
  const url='/'+p.id+'/collab', meeting=url+'/dialogue';
  const body={topic:'도구 없이 검토',agents:['codex','claude']};
  const room=async()=>await(await h.api('projects'+url)).json();
  await post(meeting,body,428);
  fs.writeFileSync(dir+'/data/ai-delegation.json',JSON.stringify({
    mode:'auto',allowedAgents:['codex','claude'],maxCallsPerSession:8
  }),{flag:'wx'});
  fs.writeFileSync(dir+'/codex.cmd',[
    '@echo off','if not "%1"=="exec" exit /b 1','if not "%3"=="read-only" exit /b 1',
    'if exist "%~dp0first" goto done','echo 1 > "%~dp0first"',
    'echo {"tasks":[{"answer":"proposal"}]}>output.json','exit /b',':done',
    'echo {"tasks":[{"answer":"final result"}]}>output.json'
  ].join('\r\n')+'\r\n');
  fs.writeFileSync(dir+'/claude.cmd','@echo off\r\necho {"type":"result","subtype":"success","result":"counterexample"}\r\n');
  const {review:r}=await post(meeting,body);
  a.deepEqual(r.evidence.map(v=>v.fromAgent),[...body.agents,'codex']);
  a.match(r.evidence.at(-1).summary,/final result/);
  a.equal(r.status,'open');
  a.equal(r.finalDecider,null);
  await post(meeting,body,409);
  a.equal((await room()).jointReviews.at(-1).evidence.length,2);
  a.equal((await overview()).terms.length,0);
  console.log('PASS local dialogue consent, read-only proposals, counterexample, duplicate reply guard, no terminal');
};

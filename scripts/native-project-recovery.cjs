'use strict';
const a=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
module.exports=({file,cwd,key})=>{
  a.match(path.basename(cwd),/^pj-read-/);
  fs.mkdirSync(path.dirname(file),{recursive:true});
  const token='private-fixture-name';
  const pending={agent:'codex',source:'project',termId:'gone',runId:'run',at:123,account:token};
  const task={id:'t',title:'예약 중 종료',stage:'planned',after:[],detail:'',nativeLaunch:pending};
  const p={id:'test',revision:1,name:'합성',cwd,agent:'codex',termIds:[],tasks:[task]};
  const check=require('./native-project-receipts.cjs')(cwd,p);
  fs.writeFileSync(file,JSON.stringify({projects:[p]}),{flag:'wx'});
  return async({h,get})=>{
    const project=(await get('')).projects[0];
    check(project);
    a.equal(project.revision,6);
    a.ok(!JSON.stringify(project).includes(token));
    a.equal(project.tasks[0].dispatchWait,undefined);
    a.match(project.tasks[0].launchBlock.message,/이전 실행/);
    const stored=JSON.parse(fs.readFileSync(file)).projects[0];
    a.deepEqual(stored.tasks[0].unconfirmedLaunch,pending);
    a.equal(stored.tasks.at(-1).lastRun.retryRequest,undefined);
    a.match(stored.tasks.at(-1).reviewNote,/접수 여부/);
    a.equal(stored.tasks[0].nativeLaunch,undefined);
    const r=await h.api('projects',{method:'POST',headers:{'x-token':key,'content-type':'application/json'},
      body:JSON.stringify({...project,name:'다른 항목 수정'})});
    const out=await r.json();
    a.equal(r.status,200,out.error);
    a.equal(out.project.name,'다른 항목 수정');
    a.deepEqual(out.project.termIds,[]);
    a.equal((await (await h.api('overview')).json()).terms.length,0);
    console.log('PASS restart keeps uncertain card, permits project edits and never resubmits');
  };
};

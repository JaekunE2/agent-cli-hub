'use strict';
const fs=require('node:fs'),a=require('node:assert/strict');
module.exports=async({h,dir,key})=>{
  const apps=dir+'/data/apps.json',file=dir+'/data/app-runs.json';
  const old=fs.readFileSync(apps),prior=fs.existsSync(file)&&fs.readFileSync(file);
  const call=async(suffix='',code=200,del=false,remote=false)=>{
    const res=await h.api('apps/apps/runs'+suffix,{method:del?'DELETE':'GET',
      headers:{'x-token':key,...(remote?{'x-hub-relay-role':'full'}:{})}});
    a.equal(res.status,code,suffix);
    return res.json();
  };
  const run=(runId,status,extra)=>({appId:'apps',runId,status,...extra});
  const rec={apps:[
    run('new','running'),run('done','ok',{stdout:'작업 완료 '+key+' forbidden-value',stderr:'api_key=hiddenvalue',
      env:{x:'private-data'},appOutput:{path:'private-data'},outputView:'../private-data'}),
    run('failed','error',{scheduled:true,stderr:'401 unauthorized private-data'}),
    run('foreign','ok',{appId:'other',stdout:'private-data'})],
    other:[{runId:'done',appId:'other',status:'ok',stdout:'private-data'}]};
  try{
    fs.writeFileSync(apps,JSON.stringify({apps:[{id:'apps',env:{A:'forbidden-value'}},{id:'other'}]}));
    fs.writeFileSync(file,JSON.stringify(rec));
    await call('',403,false,true);
    await call('/done',403,true,true);
    const data=await call();
    a.equal(data.running,true);
    a.deepEqual(data.runs.map(r=>r.runId),['new','done','failed']);
    a.match(data.runs[1].stdout,/작업 완료/);
    a.equal(data.runs[1].appOutputStatus,'unavailable');
    a.equal(data.runs[2].stderr,undefined);
    a.match(data.runs[2].errorSummary,/인증/);
    a.ok(!JSON.stringify(data).includes(key));
    a.doesNotMatch(JSON.stringify(data),/forbidden-value|hiddenvalue|private-data/);
    a.deepEqual((await call('/done')).run,data.runs[1]);
    await call('/new',409,true);
    await call('/foreign',404,true);
    await call('/missing',404);
    a.deepEqual(JSON.parse(fs.readFileSync(file)),rec);
    await call('/done',200,true);
    await call('/done',404,true);
    rec.apps.splice(1,1);
    a.deepEqual(JSON.parse(fs.readFileSync(file)),rec);
    const completed=run('own','ok',{finishedAt:'2026-01-03',exitCode:0});
    const mixed=[run('stray','running',{appId:'other',actionId:'start'}),completed];
    fs.writeFileSync(file,JSON.stringify({apps:mixed}));
    const detail=await (await h.api('apps/apps')).json();
    a.equal(detail.app.latestRun.runId,'own');
    a.equal(detail.app.latestRun.exitCode,0);
    a.equal(detail.app.status,'idle');
    a.equal(detail.app.activeRunId,undefined);
    a.equal((await (await h.api('apps/apps/runtime')).json()).state,'inactive');
    a.equal((await call()).running,false);
    fs.writeFileSync(file,'{');
    await call('/new',503,true);
    a.equal(fs.readFileSync(file,'utf8'),'{');
  }finally{
    fs.writeFileSync(apps,old);
    if(prior)fs.writeFileSync(file,prior);
    else if(fs.existsSync(file))fs.unlinkSync(file);
  }
};

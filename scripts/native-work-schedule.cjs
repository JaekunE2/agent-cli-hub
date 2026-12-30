'use strict';
const fs=require('node:fs'),a=require('node:assert/strict'),path=require('node:path');
const uuid=require('node:crypto').randomUUID,sleep=require('node:timers/promises').setTimeout;
module.exports=async({host,cwd,key,local})=>{
  const folder=path.join(cwd,'app');
  fs.mkdirSync(path.join(folder,'out'),{recursive:true});
  const action={id:'report',label:'Report',kind:'command',cmd:'echo fixture>out\\report.html'};
  const app={id:'calc',name:'Local calc',cwd:folder,type:'report',createdAt:Date.now(),settings:[],env:{},
    outputs:{viewDir:'out'},actions:[action,{...action,id:'gpu',useGpuQueue:true}]};
  const write=()=>fs.writeFileSync(cwd+'/data/apps.json',JSON.stringify({apps:[app]}));
  write();
  const post=async(tail,body,code)=>{
    const res=await host.api('schedules'+tail,{method:'POST',headers:{'x-token':key,'content-type':'application/json'},
      body:JSON.stringify(body)});
    const v=await res.json();a.equal(res.status,code,v.error||v.code);return v;
  };
  const caps=(await (await host.api('schedules')).json()).capabilities;
  a.equal(caps.apps[0].actions.length,1);a(!JSON.stringify(caps).includes('fixture'));
  const spec={name:'Report',trigger:{kind:'interval',everyMinutes:20},target:{appId:'calc',actionId:'report'}};
  await post('',{...spec,target:{...spec.target,actionId:'gpu'}},404);
  const {item}=await post('',spec,201),route='/'+item.id+'/run';
  a.equal(item.state,'paused');a.equal((await local()).suggestions.length,0);
  const b={revision:1,requestId:uuid()};
  const started=(await post(route,b,201)).run;
  a.equal(started.status,'running');
  a.equal((await post(route,b,200)).run.id,started.id);
  let row;
  for(let i=0;i<100;i++){
    row=(await local()).rows.find(r=>r.run===started.id);
    if(row?.state==='succeeded')break;
    await sleep(100);
  }
  a.equal(row?.state,'succeeded');a.equal(row.result,true);
  fs.writeFileSync(folder+'/out/report.html','overwritten');
  const result=await host.api('schedules/'+item.id+'/runs/'+started.id+'/result');
  a.equal(result.status,200);a.match(await result.text(),/fixture/);
  action.cmd='echo changed';write();
  await post(route,{...b,requestId:uuid()},400);
  a.equal((await local()).rows.filter(r=>r.kind==='apps').length,3);
  console.log('PASS app schedule, deduplication, immutable output and changed command rejection');
};


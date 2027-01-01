'use strict';
const fs=require('node:fs'),a=require('node:assert/strict');
module.exports=async({dir,work,key,h,wait,overview,post,card,board,q,id,sid,file})=>{
  const term=(await overview()).terms.find(t=>t.id===id);
  const send=async(status,text='continue work')=>{
    const body={id,expectedSessionId:sid,expectedStartedAt:term.startedAt,text,submit:true,immediate:true};
    const r=await h.api('term/send',{method:'POST',headers:{'x-token':key,'content-type':'application/json'},
      body:JSON.stringify(body)});
    const v=await r.json();a.equal(r.status,status,v.error||'send');return v;
  };
  await require('./native-card-reply.cjs')({post,h,q,id,sid,file,wait});
  await send(200);
  await wait(()=>fs.readFileSync(file+'.inputs','utf8').includes('continue work'));
  const wire=process.argv.includes('--wire-check');
  if(wire)await require('./native-project-wire.cjs')({dir,key,send,h,file,wait});
  await post('/lifecycle',{id:q.id,revision:(await board()).revision,action:'pause'});
  a.equal((await send(409)).code,'PROJECT_CHANGED');
  a.equal(fs.readFileSync(file+'.inputs','utf8').trim().split('\n').length,wire?4:3);
  fs.writeFileSync(dir+'/.codex/models_cache.json',JSON.stringify({models:[
    {slug:'test-choice',visibility:'list',additional_speed_tiers:['fast'],supported_reasoning_levels:[{effort:'high'}]},
    {slug:'hidden',visibility:'hide',supported_reasoning_levels:[{effort:'low'}]}
  ]}));
  const {project}=await post('',{name:'select',cwd:work,agent:'codex',termIds:[],autoModel:true,
    tasks:[card('pick',{agent:'codex',serviceTier:'fast'}),card('bad-choice')]});
  const projectId=project.id;
  await post('/start',{projectId,taskId:'bad-choice'},409);
  a.equal(fs.existsSync(dir+'/picks'),true,'isolated chooser did not receive its schema or stdin');
  const start=()=>post('/start',{projectId,taskId:'pick'});
  const [a1,b1]=await Promise.all([start(),start()]);
  a.equal(a1.id,b1.id);
  a.equal(a1.model,'test-choice');
  a.equal(a1.effort,'high');
  a.equal(a1.serviceTier,'fast');
  await wait(()=>fs.existsSync(work+'/'+a1.id+'.inputs'));
  const row=(await (await h.api('projects?board='+projectId)).json()).projects.find(p=>p.id===projectId);
  a.equal(row.tasks[0].lastRun.autoModel,true);
  a.equal(row.tasks[0].lastRun.serviceTier,'fast');
  a.match(fs.readFileSync(work+'/'+a1.id+'.args','utf8'),/service_tier=.*fast/);
  a.match(row.tasks[0].lastRun.reason,/검증/);
  a.equal(row.tasks[1].stage,'planned');
  a.equal(row.termIds.length,1);
  a.equal(fs.readFileSync(dir+'/picks','utf8'),'pick\npick\n');
  await require('./native-project-plan.cjs')({dir,work,key,post,h});
  console.log('Project followup OK: paused guard, invalid choice rejected, valid selection once on double click');
};

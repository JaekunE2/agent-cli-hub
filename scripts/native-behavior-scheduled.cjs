'use strict';
const fs=require('node:fs'),a=require('node:assert/strict'),{randomUUID}=require('node:crypto');
module.exports=async({cwd,root,api,chat,sid,input})=>{
  const id=randomUUID(),scheduleRunId=randomUUID(),at=new Date().toISOString();
  const run={id:scheduleRunId,scheduleId:id,sessionId:sid,slotAt:at,trigger:'manual',status:'running',
    targetSnapshot:{cwd:root}};
  const save=()=>fs.writeFileSync(cwd+'/data/schedules.json',JSON.stringify({schemaVersion:1,seq:1,
    schedules:[{id,state:'paused',revision:1,trigger:{},target:{}}],runs:[run],manualRequests:{}}));
  const body={sid,scheduleRunId,...input};
  save();
  await api(chat,body,404);
  run.status='succeeded';run.finishedAt=at;save();
  await api(chat,{...body,sid:randomUUID()},404);
  const snapshot=(await api('schedules/'+id+'/runs')).items[0].targetSnapshot;
  a.equal(snapshot.canVerify,true);a.equal(snapshot.primaryCwd,root);
  const result=await api(chat,body);
  a.equal(result.run.status,'pass');
  const q=chat+'?'+new URLSearchParams({sid,scheduleRunId});
  const {runs}=await api(q);
  a.ok(runs.length&&runs.every(r=>r.scheduleRunId===scheduleRunId));
  run.targetSnapshot={primaryCwd:root};save();
  const repeat=await api(chat,{sid,scheduleRunId,previousId:result.run.id});
  a.equal(repeat.run.group,result.run.group);
  console.log('PASS completed native and legacy schedule snapshots, pending and cross-session refusal');
};

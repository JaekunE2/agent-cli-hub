'use strict';
const a=require('node:assert/strict');
module.exports=async({input,doc,post,server,generation})=>{
  const {sid,path}=input;
  const read=async()=>{
    const res=await server.api('artifacts?session='+sid+'&details=1');
    a.equal(res.status,200);
    return (await res.json()).items.find(i=>i.path===path).verification;
  };
  const answer=(await doc()).messages[input.at];
  a.equal(answer.workResult.files[0].path,'result.json');
  a.ok(!JSON.stringify(answer.workResult).includes(generation));
  const saved=await post('transcript/verification',{...input,generationRunId:require('node:crypto').randomUUID()});
  const {run,error}=await saved.json();
  a.equal(saved.status,200,error);
  const origin=r=>{
    a.equal(r.generationRunId,generation,'missing or incorrect generation run');
    a.notEqual(r.generationRunId,r.id);
    a.notEqual(r.generationRunId,sid);
    a.notEqual(r.generationRunId,answer.workResult.id);
  };
  origin(run);
  origin(await read());
  const duplicate=await post('transcript/verification',input);
  a.equal((await duplicate.json()).run.id,run.id);
  return async history=>{
    origin(history.at(-1));
    a.equal(history.at(-1).id,run.id);
    a.ok(!history[0].generationRunId,'later edit inherited the original generation');
    a.ok(!(await read()).generationRunId);
    a.notEqual(history.at(-1).contentSha256,history[0].contentSha256);
  };
};

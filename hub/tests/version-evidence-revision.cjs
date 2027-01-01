'use strict';
const a=require('node:assert/strict');
module.exports=async({input,post,server,doc,data,open})=>{
  const {sid,file,generation,generate}=data;
  const save=async at=>{
    const res=await server.api('artifact-file?session='+sid+'&path='+encodeURIComponent(file));
    a.equal(res.status,200);await res.text();
    const answer=(await doc()).messages[at];
    const body={...input,at,stamp:answer.ts,version:res.headers.get('etag'),generationRunId:generation};
    const result=await post('transcript/verification',body),v=await result.json();
    a.equal(result.status,200,v.error);
    return v.run;
  };
  const second=generate('[3]','[4]');
  const next=await save(3);
  a.equal(next.generationRunId,second);
  a.notEqual(next.generationRunId,generation);
  for(const width of [1280,390]){
    const p=await open(width);
    await p.evaluate(id=>select({kind:'recent',id},'chat'),sid);
    const current=p.locator('.chat-work-observations [data-generation-run]');
    await current.waitFor();
    a.equal(await current.count(),1);
    a.equal(await current.getAttribute('data-generation-run'),second);
    a.ok((await current.textContent()).includes(second.slice(0,8)));
    a.equal(await p.evaluate(()=>document.documentElement.scrollWidth-innerWidth),0);
    await p.close();
  }
  generate('[4]','[5]','unrelated.json');
  a.ok(!(await save(5)).generationRunId,'mere link or client ID cannot establish generation');
  const {verificationRuns:r}=await doc();
  a.equal(r.at(-1).generationRunId,generation);
  a.equal(r[1].generationRunId,second);
  a.equal(r[1].current,false);
  a.equal(r[0].current,true);
  generate('[5]','[6]','result.json',false);
  a.ok(!(await save(7)).generationRunId,'unsuccessful write cannot establish generation');
  console.log('PASS distinct generation runs, prior SHA, unrelated and failed output rejection');
};

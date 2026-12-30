'use strict';
const a=require('node:assert/strict'),fs=require('node:fs');
module.exports=async({cwd,dir,key,host,start,git,head,calls})=>{
  const sid='chat-'+require('node:crypto').randomUUID();
  fs.mkdirSync(cwd+'/data/structured-chat',{recursive:true});
  const save=options=>fs.writeFileSync(cwd+'/data/structured-chat/'+sid+'.json',
    JSON.stringify({id:sid,cwd:dir,messages:[],agent:'local',status:'idle',...options}));
  const api=async(b,status=200,q='sid='+sid)=>{
    const r=await host.api('projects/candidates?'+q,{method:b?'POST':'GET',headers:{'x-token':key,
      ...(b?{'content-type':'application/json'}:{})},body:b?JSON.stringify(b):undefined});
    const v=await r.json();a.equal(r.status,status,v.error);return v;
  };
  save({projectReadOnly:true});
  await api(null,409);
  save({});
  await api(null,400,'sid='+sid+'&task=compare');
  await api(null,400,'sid='+sid+'&term=1');
  await api(null,409,'term=1&startedAt=0');
  await api(start,400);
  a.equal(calls.length,0);
  const opts=await api(null,200,'sid='+sid+'&tests=1');
  a.equal(opts.tests[0],'works.test.cjs');
  const {run}=await api({...start,prompt:'작업 제목 확인'});
  a.equal(run.state,'running');
  let state=run;
  for(let i=0;i<160&&state.state==='running';i++){
    await new Promise(r=>setTimeout(r,120));
    state=(await api()).run;
  }
  a.equal(state.state,'done',JSON.stringify(state));
  a.deepEqual(state.candidates.map(r=>r.check),['pass','pass'],JSON.stringify(state));
  a.ok(calls.every(body=>body.includes('작업 제목 확인')));
  save({status:'running'});
  await api({action:'apply',id:state.id,candidateId:state.candidates[0].id},409);
  save({projectReadOnly:true});
  await api(null,409);
  a.equal(git('rev-parse','HEAD'),head);
  console.log('PASS chat candidates, scope, prompt, busy and read-only protections');
};

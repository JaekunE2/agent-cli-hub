'use strict';
const a=require('node:assert/strict');
module.exports=async({api,wait,start,calls,git,head,host,id,key})=>{
  const screen={entry:'index.html',expected:'ready'};
  const input={...start,path:'',screen};
  await api({...input,screen:{...screen,entry:'../index.html'}},400);
  await api({...input,screen:{...screen,selector:'a',actions:[]}},400);
  await api({...input,screen:{...screen,actions:[{type:'submit',selector:'#ok'}]}},400);
  a.equal(calls.length,0);
  await api(input);
  const run=await wait();
  a.deepEqual(run.candidates.map(r=>r.check),['pass','pass'],JSON.stringify(run));
  a.equal(run.screen.expected,'ready');
  const preview=async(body,status=200)=>{
    const response=await host.api('preview',{method:'POST',headers:{'x-token':key,'content-type':'application/json'},
      body:JSON.stringify({op:'report',project:id,task:'a',...body})});
    a.equal(response.status,status);
    return response.json();
  };
  for(const row of run.candidates){
    a.equal(row.screen.passed,true);
    const report=await preview({id:row.screen.id,candidate:row.id});
    a.deepEqual(report.results.map(r=>r.device),['desktop','mobile']);
    a.ok(report.results.every(r=>r.passed&&r.image));
  }
  const [left,right]=run.candidates;
  await preview({id:left.screen.id,candidate:right.id},404);
  await preview({id:left.screen.id,candidate:left.id,sid:'other'},400);
  a.equal(git('rev-parse','HEAD'),head);
  a.equal(git('status','--porcelain'),'');
  console.log('PASS isolated candidate desktop/mobile preview, evidence and candidate ownership');
};

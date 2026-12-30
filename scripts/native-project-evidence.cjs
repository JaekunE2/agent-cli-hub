'use strict';
const a=require('node:assert/strict'),fs=require('node:fs');
module.exports=async({work,state,post,settings,card})=>{
  const aPath='part-a.js',bPath='part-b.js',secret='sensitive.json';
  fs.writeFileSync(work+'/'+aPath,'const scopeA = 1;');
  fs.writeFileSync(work+'/'+bPath,'const scopeB = 2;');
  const value=JSON.stringify({access_token:'synthetic_fixture_value'});
  fs.writeFileSync(work+'/'+secret,value);
  const first=card('safe',{stage:'review',writePaths:[aPath,bPath,secret],
    checks:['['+aPath+'] evaluate A','['+bPath+'] evaluate B']});
  const second=card('private',{stage:'review',writePaths:[secret],checks:['['+secret+'] private content']});
  const {project:p}=await post('',{name:'evidence',cwd:work,termIds:[],reviewSettings:settings,tasks:[first,second]});
  const n=state.calls.length;
  const run=taskId=>post('/autopilot/complete',{projectId:p.id,taskId,force:true});
  a.equal((await run('safe')).approved,true);
  const bodies=state.calls.slice(n);
  a.equal(bodies.length,2);
  for(const b of bodies){
    const data=JSON.parse(b.messages[0].content.split('\n')[1]);
    a.deepEqual(Object.keys(data.files),[data.checks[0].file]);
    a.ok(!JSON.stringify(data).includes('synthetic_fixture_value'));
  }
  a.equal((await run('private')).approved,false);
  a.equal(state.calls.length,n+2);
  console.log('PASS scoped batches, untrusted private field withheld and no AI call for missing evidence');
};

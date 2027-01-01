'use strict';
const a=require('node:assert/strict'),fs=require('node:fs');
module.exports=async({api,wait,create,state})=>{
  const flags=['spill-pruner','repeat-tool-reminder','prompt-cache-guard','stream-watchdog'];
  const enable=async enabled=>{
    for(const action of flags)await api({action,enabled},200,{}, {},'local-llm/settings');
  };
  const ask=async text=>{
    const {id}=await api(create,201);
    await api({id,action:'send',revision:0,text},202);
    const v=await wait(id,v=>v.status==='done'||v.status==='failed');
    a.equal(v.status,'done',v.error);
    a.equal(v.account,create.account);
    return v.messages.at(-1).providerReport;
  };
  const file=create.cwd+'/readback-fixture.txt';
  fs.writeFileSync(file,'한글🙂'+'\t'.repeat(11996)+'끝');
  try{
    for(const enabled of [false,true]){
      await enable(enabled);
      const from=state.calls.length;
      const report=await ask('wire:guard');
      const calls=state.calls.slice(from);
      const tools=calls.at(-1).messages.filter(m=>m.role==='tool');
      const hints=tools.flatMap((m,i)=>m.content.includes('repeat-tool-reminder')?[i+1]:[]);
      a.deepEqual(hints,enabled?[3,5,8]:[]);
      a.equal(report.measured,1);
      a.equal(report.requests,calls.length);
      a.deepEqual(report.tokens,{input:123,output:9});
      a.equal(report.tools?.reminders,enabled?3:undefined);
      a.equal(report.cache?.changes,enabled?0:undefined);
      a.equal(report.readback?.saved,enabled?1:undefined);
      if(enabled){
        const {preview,path}=JSON.parse(tools[8].content);
        a.equal([...preview].length,2000);
        a.match(path,/^hub-readback:\/\/spill-/);
        a.ok(JSON.parse(tools[9].content).content.includes('끝'));
      }else{
        a.ok(tools[8].content.length>24000);
        a.equal(tools.length,9);
      }
    }
    await require('../hub/tests/provider/cache.cjs')({api,wait,create,state});
    const {id}=await api(create,201);
    await api({id,action:'send',revision:0,text:'tool:|unknown|{"path":"fixture-private"}'},202);
    const rejected=await wait(id,v=>v.status==='failed');
    const metrics=rejected.messages.at(-1).providerReport.tools;
    a.equal(metrics.failureGroups,1);
    a.equal(metrics.clusters[0].count,1);
    a.match(metrics.clusters[0].key,/^[a-f0-9]{64}$/);
    a.doesNotMatch(JSON.stringify(metrics),/fixture-private/);
    const recovered=await ask('wire:empty');
    a.equal(recovered.cache.changes,1);
    a.equal(recovered.emptyRetry,true);
    a.equal(recovered.measured,0);
    a.equal(recovered.tokens,undefined);
    console.log('PASS opt-in readback, 3/5/8 reminders, cache changes, empty recovery and measured usage');
  }finally{await enable(false);fs.unlinkSync(file)}
};

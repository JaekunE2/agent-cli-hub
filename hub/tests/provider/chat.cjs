'use strict';
const a=require('node:assert/strict');
module.exports=async({server,send,state,cwd})=>{
  const flags=['spill-pruner','repeat-tool-reminder','prompt-cache-guard','stream-watchdog'];
  for(const action of flags)await send('local-llm/settings',{action,enabled:true});
  const create={action:'create',agent:'local',account:'gpt-oss',serverId:'fixture',effort:'high',cwd};
  async function ask(text,status,previous){
    const {id,revision}=previous||await send('structured-chat',create,201);
    await send('structured-chat',{id,action:'send',revision,text},202);
    const end=Date.now()+10000;
    do{
      const doc=await (await server.api('structured-chat?id='+id)).json();
      if(['done','failed'].includes(doc.status)){
        a.equal(doc.status,status,doc.error);
        return doc;
      }
      await new Promise(resolve=>setTimeout(resolve,25));
    }while(Date.now()<end);
    a.fail('Provider response timeout');
  }
  const doc=await ask('wire:guard','done');
  const {providerReport:report}=doc.messages.at(-1);
  a.equal(report.requests,11);
  a.equal(report.readback.saved,1);
  a.equal(report.tools.reminders,3);
  a.equal(report.measured,1);
  a.ok(state.calls.every(v=>v.options?.num_ctx===4096&&v.reasoning_effort==='high'));
  a.equal(report.cache.turn,'baseline');
  const next=await ask('wire:json','done',doc);
  a.equal(next.messages.at(-1).providerReport.cache.turn,'unchanged');
  await send('local-llm/settings',{action:'spill-pruner',enabled:false});
  const changed=await ask('wire:json','done',next);
  a.equal(changed.messages.at(-1).providerReport.cache.turn,'tools');
  await send('local-llm/settings',{action:'spill-pruner',enabled:true});
  const before=state.calls.length;
  const limited=await ask('한'.repeat(12289),'failed');
  a.match(limited.error,/입력 한도/);
  a.equal(state.calls.length,before);
  console.log('PASS num_ctx, effort, guarded readback and overlong Korean request blocked before transmission');
  return doc.id;
};

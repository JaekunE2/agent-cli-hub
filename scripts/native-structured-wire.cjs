'use strict';
const a=require('node:assert/strict');
module.exports=async({api,wait,create,state})=>{
  const begin=async(text,extra={})=>{
    const {id}=await api({...create,...extra},201);
    await api({id,action:'send',revision:0,text},202);
    return id;
  };
  const done=id=>wait(id,v=>v.status==='done'||v.status==='failed');
  const id=await begin('wire:channels',{account:'qwen4:demo',effort:'off'});
  const step=await wait(id,v=>v.phase==='thinking');
  a.equal(step.partial,'');
  a.doesNotMatch(JSON.stringify(step),/private-fragment/);
  const req=state.calls.at(-1);
  a.equal(req.reasoning_effort,'none');
  a.equal(req.presence_penalty,1.5);
  a.equal(req.top_k,20);
  state.release();
  const final=await done(id);
  a.equal(final.messages.at(-1).text,'공개');
  const before=state.calls.length;
  const recovered=await done(await begin('wire:empty'));
  a.equal(recovered.messages.at(-1).text,'recovered');
  a.equal(state.calls.length,before+2);
  a.equal(state.calls.at(-1).tools,undefined);
  const hidden=await done(await begin('wire:internal'));
  a.equal(hidden.status,'failed');
  a.match(hidden.error,/내부 추론/);
  a.doesNotMatch(JSON.stringify(hidden),/private-fragment/);
  const busy=await done(await begin('wire:busy'));
  a.match(busy.error,/429/);
  a.doesNotMatch(JSON.stringify(busy),/not-a-public-server-message/);
  const incomplete=await done(await begin('truncated'));
  a.match(incomplete.error,/응답 완료 신호/);
  a.equal((await done(await begin('wire:json'))).messages.at(-1).text,'nonstream answer');
  a.equal((await done(await begin('wire:cr'))).messages.at(-1).text,'정상😊');
  for(const enabled of [true,false]){
    await api({action:'round-limit',enabled},200,{},{} ,'local-llm/servers');
    const doc=await done(await begin('wire:rounds'+enabled));
    const n=enabled?24:26;
    a.equal(doc.status,'done',doc.error);
    const out=doc.messages.at(-1);
    a.equal(out.text,'summary '+n);
    a.equal(out.tools.length,n);
    a.ok(out.tools.every(t=>t.outcome==='done'));
    a.equal(Boolean(state.calls.at(-1).tools),!enabled);
  }
};

'use strict';
const a=require('node:assert/strict');
module.exports=async({api,wait,get,create})=>{
  const account=agent=>['agy','cursor'].includes(agent)?'local':'default';
  const start=(agent,model)=>api({action:'create',cwd:create.cwd,agent,account:account(agent),
    ...model&&{model,effort:'high'}},201);
  const send=async(id,text,revision)=>{
    await api({id,text,action:'send',revision},202);
    const row=await wait(id,v=>['done','failed'].includes(v.status));
    a.equal(row.revision,revision+2);
    a.doesNotMatch(JSON.stringify(row),/hidden|blocked/);
    return row;
  };
  for(const [agent,model,prompt,first] of [
    ['claude','demo','Claude fixture assistant-only','saved reply'],
    ['codex','demo-sequence','Direct fixture','intro\n\nmiddle\n\nanswer-end'],
    ['agy',null,'acp fixture','첫 답확인'],
    ['cursor',null,'acp fixture','첫 답확인']
  ]){
    const {accounts}=await api(null,200,{agent});
    a.ok(accounts.some(item=>item.id===account(agent)));
    const {id}=await start(agent,model);
    await api({id,action:'send',text:'auto',revision:0,automatic:true},403);
    a.equal((await get(id)).revision,0);
    const initial=await send(id,prompt+' first-user',0);
    a.equal(initial.messages.at(-1).text,first,agent+' '+initial.error);
    const next=await send(id,'next-user',2);
    a.equal(next.id,id);
    a.equal(next.messages.at(-1).text,'continued',agent+' '+next.error);
  }
  const {id}=await start('agy');
  a.equal((await send(id,'acp fixture changed-mode',0)).status,'failed');
  const {accounts}=await api(null,200,{agent:'local',server:'fixture'});
  a.ok(accounts.some(item=>item.id===create.account));
  const remote=await api(null,200,{agent:'codex'},{'x-real-ip':'192.0.2.1'});
  a.deepEqual(remote.accounts,[]);
};

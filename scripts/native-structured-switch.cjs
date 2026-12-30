'use strict';
const a=require('node:assert/strict');
module.exports=async({api,get,wait,state,create})=>{
  const {id}=await api(create,201);
  await api({id,action:'send',text:'hold',revision:0},202);
  await wait(id,c=>c.partial==='처음🚀');
  const change={id,action:'configure',agent:'codex',account:'default',previousAccount:create.account,revision:1};
  await api(change,409);
  state.release();
  await wait(id,c=>c.status==='done');
  change.revision=2;
  await api({...change,previousAccount:'wrong'},409);
  await api(change,403,{},{'x-real-ip':'192.0.2.2'});
  const cli=await api(change);
  a.equal(cli.agent,'codex');
  a.equal(cli.settingsRevision,1);
  a.equal(cli.messages[1].agent,'local');
  a.equal(cli.serverId,undefined);
  await api({id,action:'send',text:'try',revision:2},409);
  await api({id,action:'send',text:'test',revision:2,settingsRevision:1},202);
  const done=await wait(id,c=>c.status==='done');
  a.equal(done.messages.at(-1).text,'synthetic CLI answer');
  const current={id,action:'configure',revision:4,settingsRevision:1,previousAccount:'default'};
  for(const agent of ['agy','cursor']){
    const {accounts}=await api(null,200,{agent});
    a.equal(accounts[0].id,'local');
    await api({...current,agent,account:'invalid'},400);
    const view=await api({...current,agent,account:'local'});
    a.equal(view.id,id);
    a.equal(view.agent,agent);
    a.equal(view.messages[3].agent,'codex');
    current.settingsRevision++;
    current.previousAccount='local';
    await api({id,action:'send',text:'forbidden',revision:4,settingsRevision:current.settingsRevision},
      403,{},{'x-real-ip':'192.0.2.2'});
  }
  const back=await api({...create,...current});
  a.equal(back.agent,'local');
  a.equal(back.settingsRevision,4);
  a.equal(back.revision,4);
  a.equal((await get(id)).messages[1].agent,'local');
};

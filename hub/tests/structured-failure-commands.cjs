'use strict';
const a=require('node:assert/strict');
module.exports=async({post,server,data:cwd},state,limit)=>{
  state.results=[];
  state.limit=limit;
  const chat=async(body,status=200)=>{
    const response=await post('structured-chat',body);
    a.equal(response.status,status,body.action);
    return response.json();
  };
  const create={action:'create',agent:'local',account:'gpt-oss',serverId:'fixture',cwd};
  const {id}=await chat(create,201);
  const {settingsRevision,allowHostCommands,allowFileChanges}=await chat({
    ...create,id,revision:0,action:'configure',allowHostCommands:true});
  a.equal(allowHostCommands,true);
  a.equal(allowFileChanges,false);
  await chat({id,settingsRevision,action:'send',revision:0,text:'synthetic check'},202);
  const end=Date.now()+30000,approved=new Set();
  do{
    const doc=await (await server.api('structured-chat?id='+id)).json();
    if(doc.status==='failed')a.fail('Synthetic command failed before completion at '+approved.size);
    const p=doc.prompt;
    if(p&&!approved.has(p.id)){
      const i=approved.size+1;
      a.ok(p.localOnly&&p.expiresAt>Date.now()&&i<=limit);
      a.ok(p.title.includes(process.execPath)&&p.title.includes(cwd));
      a.ok(p.title.includes(JSON.stringify(state.args(i))));
      await chat({id,settingsRevision,action:'answer',promptId:p.id,value:'allow-once'});
      approved.add(p.id);
    }
    if(doc.status==='done'){
      a.equal(approved.size,limit);
      a.equal(state.results.length,limit);
      state.results.forEach(({ok,exitCode,masked},index)=>{
        a.equal(ok,index===9);
        a.equal(exitCode,ok?0:2);
        a.ok(masked);
      });
      const report=doc.messages.at(-1).providerReport;
      a.equal(report.requests,limit+1);
      const unsafe=/private|node_modules|run_command|Bearer|k{12}|TS2322|LNK1104|MSB1001|tsc/i;
      a.ok(!unsafe.test(JSON.stringify(report)));
      a.ok(!state.results.some(r=>unsafe.test(r.hint)));
      return {id,tools:report.tools};
    }
    await new Promise(resolve=>setTimeout(resolve,30));
  }while(Date.now()<end);
  a.fail('Synthetic command timeout at '+approved.size);
};

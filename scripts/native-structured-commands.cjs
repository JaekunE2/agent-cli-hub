'use strict';
const a=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
module.exports=async({api,wait,state,create,host,dir})=>{
  const {id}=await api(create,201);
  const config={...create,id,revision:0,action:'configure',allowHostCommands:true};
  const headers={'x-real-ip':'192.0.2.1'};
  await api(config,403,{},headers);
  const {settingsRevision,allowHostCommands,allowFileChanges}=await api(config);
  a.equal(allowHostCommands,true);
  a.equal(allowFileChanges,false);
  const file='synthetic.cjs',marker=path.join(create.cwd,'ran');
  fs.writeFileSync(path.join(create.cwd,file),[
    "const fs=require('node:fs');",
    "require('node:assert/strict').equal(process.argv[2],'x ; & literal');",
    "if (process.env.CCD_USAGE_DIR || process.env.CLAUDE_CONFIG_DIR) process.exit(1);",
    "fs.writeFileSync('ran',process.cwd());",
    "console.log('safe result');console.error('Bearer '+'a'.repeat(25));"
  ].join('\n'));
  let revision=0;
  const send=async(args,extra={},h={})=>{
    const text='tool:|run_command|'+JSON.stringify(args);
    await api({id,action:'send',settingsRevision,revision,text,...extra},202,{},h);
    const row=await wait(id,v=>v.prompt||v.status==='failed');
    revision=row.revision;
    return row;
  };
  const command=process.execPath;
  const request={command,args:[file,'x ; & literal']};
  for(const [input,extra,h] of [
    [request,{},headers],[request,{automatic:true}],[request,{action:'queue'}],[request,{sandbox:true}],
    [{script:'echo no'}],[{command:'cmd.exe'}],[{...request,cwd:'../'}],
    [{...request,approved:true}],[{command,args:['x\n']}],[{command,args:['x'.repeat(1800)]}]
  ]){
    a.equal((await send(input,extra,h)).status,'failed');
  }
  for(const value of ['deny','allow-once']){
    const v=await send(request);
    a.ok(v.prompt?.localOnly,v.error);
    a.match(v.prompt.title,/synthetic\.cjs/);
    a.ok(v.prompt.expiresAt>Date.now());
    a.deepEqual((await api(null,200,{id})).prompt,v.prompt);
    a.ok(v.prompt.title.includes(command));
    a.ok(v.prompt.title.includes(create.cwd));
    a.equal(fs.existsSync(marker),false);
    const b={action:'answer',id,settingsRevision,promptId:v.prompt.id,value};
    await api(b,403,{},headers);
    await api({...b,automatic:true},403);
    await api({...b,caller:'ai'},403);
    await api({...b,sandbox:true},403);
    await api({...b,args:['changed']},409);
    await api(b);
    await api(b,409);
    const end=await wait(id,r=>['done','failed'].includes(r.status));
    revision=end.revision;
    a.equal(end.status,value==='deny'?'failed':'done',end.error);
  }
  a.equal(fs.readFileSync(marker,'utf8'),create.cwd);
  const output=JSON.parse(state.calls.at(-1).messages.at(-1).content);
  a.equal(output.exitCode,0);
  a.match(output.stdout,/safe result/);
  a.match(output.stderr,/REDACTED/);
  a.doesNotMatch(output.stderr,/a{20}/);
  await require('./native-structured-command-cancel.cjs')({host,api,id,settingsRevision,create,send,wait});
  await require('./native-structured-isolation.cjs')({api,wait,create,state,dir});
};

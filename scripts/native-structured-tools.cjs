'use strict';
const a=require('node:assert/strict'),fs=require('node:fs');
module.exports=async({api,wait,state,create})=>{
  await require('./native-structured-folders.cjs')({api,wait,state,create});
  const {id}=await api(create,201);
  const send=(text,revision,extra)=>api({id,action:'send',text,revision,...extra},202);
  const tool=(name,args)=>'tool:|'+name+'|'+JSON.stringify(args);
  await send(tool('read_file',{file_path:'note.md',line_start:2,line_end:2}),0);
  let v=await wait(id,c=>c.status==='done');
  a.equal(v.messages[1].tools[0].outcome,'done');
  a.equal(JSON.parse(state.calls.at(-1).messages.at(-1).content).text,'second');
  const quote={id:v.messages[1].id,index:0,text:'read complete'};
  await send('retell',2,{quote});v=await wait(id,c=>c.status==='done');
  a.equal(v.messages[2].quote.index,1);
  a.match(state.calls.at(-1).messages.at(-1).content,/참조 #2/);
  for(const denied of [
    tool('read_file',{path:'../.token'}),tool('run_command',{command:'node',args:['--version']}),
    tool('write_file',{path:'new.md',content:'no'}),'truncated',
  ]){
    const before=state.calls.length;
    await send(denied,v.revision);
    v=await wait(id,c=>c.status==='failed');
    a.ok(v.error);a.equal(state.calls.length,before+1);
  }
  a.equal(fs.existsSync(create.cwd+'/new.md'),false);
  const replay=await api({id,revision:v.revision,index:0,action:'fork-replay',text:'again'},201);
  a.notEqual(replay.id,id);a.equal(replay.revision,1);
  await wait(replay.id,c=>c.status==='done');
  const log=tool('hub_log',{id:replay.id,count:1});
  await send(log,v.revision);await wait(id,c=>c.status==='done');
  a.equal(JSON.parse(state.calls.at(-1).messages.at(-1).content).id,replay.id);
  const other=await api(create,201);
  const prompt='이전 세션 '+replay.id+' 기록을 요약해줘';
  await api({id:other.id,action:'send',text:prompt,revision:0},202);
  const ref=await wait(other.id,c=>c.status==='done');
  a.equal(ref.messages[1].tools[0].name,'hub_log');
  const sent=state.calls.at(-1).messages;
  a.equal(sent.at(-1).content,prompt);
  a.match(sent.at(-2).content,/again/);
  await api({id:other.id,action:'send',text:'작업 '+replay.id,revision:2},202);
  const noRef=await wait(other.id,c=>c.status==='done');
  a.equal(noRef.messages[3].tools,undefined);
  a.ok(!JSON.stringify(state.calls.at(-1).messages).includes('again'));
};

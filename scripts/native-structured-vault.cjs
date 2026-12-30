'use strict';
const a=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
module.exports=async({dir,create,api,state,wait})=>{
  const base=path.join(dir,'vault'),manifest=path.join(base,'manifest.json');
  const folder=path.join(base,'skills','guide');
  fs.mkdirSync(folder,{recursive:true});
  fs.writeFileSync(path.join(folder,'SKILL.md'),'synthetic guide');
  fs.writeFileSync(path.join(folder,'reference.md'),'allowed reference');
  const local={targets:['local']};
  const enable=flag=>fs.writeFileSync(manifest,JSON.stringify({removedSkills:['gone'],skills:{
    guide:{...local,enabled:flag},private:{...local,enabled:false},gone:local,
    requiresMcp:{...local,requiredMcps:['mcp:block']},other:{targets:['codex']}}}));
  for(const key of ['private','gone','requiresMcp','other']){
    const dir=path.join(base,'skills',key);
    fs.mkdirSync(dir);
    fs.writeFileSync(path.join(dir,'SKILL.md'),'blocked resource');
  }
  enable(true);
  const {id}=await api(create,201);
  let revision=0;
  const read=async(args,ok)=>{
    const text='tool:|read_vault_skill|'+JSON.stringify(args);
    await api({id,action:'send',text,revision},202);
    const row=await wait(id,v=>v.status==='done'||v.status==='failed');
    a.equal(row.status,ok?'done':'failed',row.error);
    revision=row.revision;
    return state.calls.at(-1);
  };
  const v=await read({name:'guide'},true);
  a.ok(v.tools.some(f=>f.function.name==='read_vault_skill'));
  a.equal(JSON.parse(v.messages.at(-1).content).text,'synthetic guide');
  a.doesNotMatch(v.messages[0].content,/requiresMcp|private|gone|other/);
  const ref=await read({name:'guide',file:'reference.md'},true);
  a.equal(JSON.parse(ref.messages.at(-1).content).text,'allowed reference');
  for(const name of ['private','gone','requiresMcp','other'])await read({name},false);
  await read({name:'guide',file:'../private/SKILL.md'},false);
  enable(false);
  const denied=await read({name:'guide'},false);
  a.ok(!denied.tools.some(f=>f.function.name==='read_vault_skill'));
  a.doesNotMatch(JSON.stringify(state.calls),/blocked resource/);
};

'use strict';
const a=require('node:assert/strict'),fs=require('node:fs');
module.exports=async({calls,root,run,file,fail})=>{
  const tool=(name,args)=>['agent','tool:'+JSON.stringify({name,arguments:args})];
  const opts=['--root',root,'--steps','2','--quiet'];
  const preview=['--review','propose'],metadata=['--agent-tools','metadata'];
  const get=async(args,flags)=>{
    await run(...args,...opts,...flags);
    const message=calls.at(-1).body.messages.at(-1);
    a.equal(message.role,'tool');
    return JSON.parse(message.content);
  };
  const named=tool('read_tool',{name:'fixture'});
  await fail(...named,...opts);
  const approved={name:'fixture',language:'python',approved:true};
  a.deepEqual(await get(named,metadata),approved);
  a.deepEqual(await get(tool('read_tool',{}),metadata),[approved]);
  await fail(...tool('fixture',{}),...opts,...metadata);
  const edit=tool('edit_file',{path:'note.md',old_text:'자료',new_text:'제안'});
  await fail(...edit,...opts);
  await fail(...edit,...preview);
  const draft=await get(edit,preview);
  a.equal(draft.replacements,1);
  a.equal(draft.applied,false);
  a.equal(fs.readFileSync(file('note.md'),'utf8'),'자료');
  const add=tool('write_file',{path:'draft.md',content:'sample'});
  a.equal((await get(add,preview)).exists,false);
  a.ok(!fs.existsSync(file('draft.md')));
  for(const path of ['../draft.md','config.json','llm-tools/fixture/main.py'])
    await fail(...tool('write_file',{path,content:'no'}),...opts,...preview);
  await fail(...tool('delete',{path:'note.md'}),...opts,...preview);
};

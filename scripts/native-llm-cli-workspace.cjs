'use strict';
const a=require('node:assert/strict'),fs=require('node:fs');
module.exports=async({calls,root,run,write,file,fail})=>{
  const opts=['--root',root,'--steps','8','--quiet'];
  const tool=(name,args)=>['agent','tool:'+JSON.stringify({name,arguments:args}),...opts];
  const get=async(name,args)=>{
    a.equal(await run(...tool(name,args)),'공개😊');
    const last=calls.at(-1).body.messages.at(-1);
    a.equal(last.role,'tool');
    return JSON.parse(last.content);
  };
  fs.mkdirSync(file('dir'));
  const path='dir/part.md',secret='masked-fixture-only';
  write(path,'first\n{"password":"'+secret+'"}\n마지막');
  write('dir/.env',secret);write('auth.json',secret);
  write('dir/twin.txt',secret);fs.linkSync(file('dir/twin.txt'),file('linked.txt'));
  const names=(await get('list_dir',{recursive:true})).results.map(e=>e.path);
  a.ok(names.includes(path));a.doesNotMatch(names.join(','),/auth\.json|\.env|twin|linked|llm-tools/);
  a.equal((await get('read_file',{path,head:1})).text,'first');
  a.equal((await get('read_file',{path,tail:1})).text,'마지막');
  const batch=(await get('read_files',{paths:['note.md',path]})).files;
  a.equal(batch.length,2);a.ok(!batch[1].text.includes(secret));
  a.equal((await get('file_info',{path})).kind,'file');
  a.equal((await get('file_info',{path:'missing'})).exists,false);
  a.deepEqual((await get('glob',{pattern:'**/*.md'})).results.map(e=>e.path).sort(),[path,'note.md']);
  a.equal((await get('search',{query:'FIRST',glob:'*.md'})).results[0].line,1);
  a.equal((await get('find',{query:'part'})).results[0].path,path);
  for(const args of [{path:'auth.json'},{path:'linked.txt'},{path,tail:1,head:1},{path,tail:'1'},{path,workspace:2},{path,extra:1}])
    await fail(...tool('read_file',args));
  await fail(...tool('read_files',{paths:['note.md','../outside']}));
  await fail(...tool('glob',{pattern:'../**'}));
  a.equal(await run('agent','repeat',...opts),'공개😊');
  const end=calls.at(-1).body;
  a.equal(end.tools,undefined);a.equal(end.messages.filter(m=>m.role==='tool').length,3);
};

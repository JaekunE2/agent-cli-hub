'use strict';
const a=require('node:assert/strict'),path=require('node:path');
module.exports=async({get,id,msg,save,cwd,h})=>{
  const root=path.join(cwd,'outputs');
  const dir='.gemini/antigravity/brain/'+id(6)+'/';
  const manual=save(dir+'문서.md','manual');
  const privateFile=save(dir+'result.metadata.json','not an output');
  save(dir+'sub/hidden.md','denied');save(dir+'credentials.json','denied');
  const other=save('.gemini/antigravity/brain/'+id(7)+'/other.md','hidden');
  save('outputs/src/test.rs','src');save('outputs/image.png','test bytes');
  save('outputs/ignored.pdf','unrelated');
  const sid='chat-'+id(35);
  const fileResults=[
    {ok:true,text:'wrote image.png (77 chars)'},
    {ok:false,text:'edited ignored.pdf (1 replacement)'},
    {ok:true,text:'edited src/test.rs (2 replacements)'},
    {ok:true,text:'wrote ../other.md (10 chars)'}
  ];
  save('data/structured-chat/'+sid+'.json',{id:sid,cwd:root,agent:'local',messages:[
    {role:'assistant',text:'ok',fileResults}]});
  const list=async key=>(await get('artifacts?session='+key)).items;
  const map=items=>Object.fromEntries(items.map(i=>[i.name,i.main]));
  a.deepEqual(map(await list(sid)),{'image.png':true,'test.rs':false});
  a.deepEqual(map(await list(id(6))),{'문서.md':true});
  const read=(key,p)=>h.api('artifact-file?session='+key+'&path='+encodeURIComponent(p));
  a.equal(await (await read(id(6),manual)).text(),'manual');
  for(const file of [privateFile,other])a.equal((await read(id(6),file)).status,403);
  a.equal((await read(sid,manual)).status,403);
  const changes={'src/test.rs':{unified_diff:'@@ -1 +1 @@\n-old\n+new'}};
  const event=type=>JSON.stringify({type:'event_msg',payload:{type,turn_id:'x',changes,call_id:'p',success:true}})+'\n';
  save('.codex/sessions/2026/12/01/rollout-test-'+id(36)+'.jsonl',
    JSON.stringify({type:'session_meta',payload:{source:'cli',cwd:root}})+'\n'+event('task_started')+
    event('patch_apply_end')+msg('saved')+event('task_complete'));
  await get('recent?fresh=1&agent=codex');
  a.deepEqual(map(await list(id(36))),{'test.rs':false});
  console.log('PASS local writes and CLI edits isolated, AGY brain downloads, no metadata or sibling files');
};

'use strict';
const a=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const wait=require('node:timers/promises').setTimeout;
require('./phase-fixture.cjs')(dir=>{
  const data=require('./memory-fixture.cjs')(dir);
  const {a:id,cwd}=data;
  const file=path.join(cwd,'proof.txt'),old=new Date(Date.now()-600000);
  fs.writeFileSync(file,'initial');
  fs.utimesSync(file,old,old);
  const timestamp=new Date(Date.now()-300000).toISOString();
  function msg(role,text){
    return {type:'response_item',timestamp,payload:{type:'message',role,phase:role==='user'?undefined:'final_answer',
      content:[{type:role==='user'?'input_text':'output_text',text}]}};
  }
  const lines=[{type:'session_meta',payload:{cwd,id}},msg('user','지문 검증 기준 확인'),
    {type:'event_msg',timestamp,payload:{type:'patch_apply_end',success:true,changes:{[file]:{type:'update'}}}},
    msg('assistant','지문 검증 기준을 적용했습니다.')];
  fs.writeFileSync(path.join(dir,'.codex','sessions','rollout-'+id+'.jsonl'),lines.map(r=>JSON.stringify(r)).join('\n')+'\n');
  return {file,sessionId:id,cwd};
},async({post,data,dir})=>{
  const {file,sessionId,cwd}=data;
  const run=async(action,params={})=>{
    const res=await post('project-memory',{action,cwd,sessionId,...params});
    a.equal(res.status,200);
    return res.json();
  };
  await run('auto',{mode:'on'});
  const {wiki}=await run('auto',{sessionId:''});
  await run('wiki-learning',{sessionId:'',agent:'codex',binding:wiki.binding,includeRequest:true});
  let state=await run('rebuild');
  for(let n=0;n<160&&state.running;n++){
    await wait(40);
    state=await run('rebuild',{job:state.job});
  }
  a.equal(state.saved,1);
  const raw=path.join(dir,'data','Hub Wiki','raw');
  a.ok(!fs.existsSync(raw)||fs.readdirSync(raw).length===0);
  const query='지문 검증';
  const note=async changed=>{
    const r=await run('search',{query});
    const item=r.items.find(i=>i.sources.some(s=>s.type==='note'));
    a.equal(item?.confidence,'관측');
    const src=item.sources.find(s=>s.type==='note');
    a.equal(src.changed,changed);
    return src;
  };
  const old=await note(false);
  await note(false);
  const folder=path.join(dir,'.agent-cli-hub','Project Memory');
  const uses=path.join(folder,fs.readdirSync(folder)[0],'.memory-uses.json');
  a.equal(fs.existsSync(uses),false);
  await run('search',{query,sourceKey:old.key});
  a.equal(Object.values(JSON.parse(fs.readFileSync(uses,'utf8')))[0].n,1);
  fs.writeFileSync(file,'modified');
  await note(true);
  await note(true);
  await run('auto',{mode:'off'});
  a.equal((await run('search',{query})).items.length,0);
  console.log('PASS real rebuild, repeated reads, explicit use, changed evidence and revoked session');
}).catch(e=>{console.error(e);process.exitCode=1});

'use strict';
const fs=require('node:fs'),path=require('node:path'),a=require('node:assert/strict');
const {randomUUID}=require('node:crypto');
module.exports=async({post,root,cwd,sessionId})=>{
  const dir=path.join(root,'.codex','sessions');
  fs.mkdirSync(dir,{recursive:true});
  const timestamp='2026-01-01T12:34:56.000Z';
  function log(id,workdir){
    const message=(role,text,phase)=>({type:'response_item',timestamp,
      payload:{type:'message',role,phase,content:[{type:role==='user'?'input_text':'output_text',text}]}});
    const entries=[{type:'session_meta',payload:{cwd:workdir,id}},
      message('user','프로젝트 정리 기준을 적용해 주세요.'),
      message('assistant','중간 단계 검증입니다.','commentary'),
      message('assistant','프로젝트 기준을 적용하고 테스트를 완료했습니다.','final_answer')];
    fs.writeFileSync(path.join(dir,'rollout-'+id+'.jsonl'),entries.map(v=>JSON.stringify(v)).join('\n')+'\n');
  }
  const off=randomUUID();
  log(off,cwd);
  log(sessionId,cwd);
  log(randomUUID(),path.join(root,'vault'));
  await post({action:'auto',sessionId:off,mode:'off'});
  async function rebuild(){
    let state=await post({action:'rebuild'});
    for(let n=0;n<160&&state.running;n++){
      await new Promise(ok=>setTimeout(ok,40));
      state=await post({action:'rebuild',job:state.job});
    }
    a.equal(state.running,false);
    a.equal(state.sessions,1);
    return state;
  }
  a.equal((await rebuild()).saved,1);
  a.equal((await rebuild()).duplicate,1);
  const rows=(await post({action:'list',sessionId})).notes;
  a.equal(rows.length,1);
  a.match(rows[0].preview,/테스트를 완료/);
  a.doesNotMatch(rows[0].preview,/중간 단계/);
  const {binding}= (await post({action:'auto'})).wiki;
  await post({action:'wiki-learning',binding:'incorrect',agent:'claude'},400);
  const project={action:'wiki-learning',binding,agent:'codex',includeRequest:true};
  a.equal((await post(project)).agent,'codex');
  a.equal((await post({action:'auto'})).wiki.includeRequest,true);
  await post({...project,agent:''});
};

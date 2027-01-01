'use strict';
const fs=require('node:fs'),path=require('node:path'),a=require('node:assert/strict');
const {randomUUID}=require('node:crypto');
const id=randomUUID();
const block=c=>'[hooks.state."plug@hub:test"]\ntrusted_hash = "sha256:'+'a'.repeat(64)+'"\ntrusted_content_hash = "sha256:'+c.repeat(64)+'"\n';
const root=d=>path.join(d,'.codex-accounts');
exports.seed=(dir,work)=>{
  const sessions=path.join(dir,'.codex','sessions');
  fs.mkdirSync(sessions,{recursive:true});
  fs.writeFileSync(dir+'/.codex/config.toml','model = "new"\n'+block('b'));
  fs.writeFileSync(dir+'/.codex/AGENTS.md','fixture');
  fs.writeFileSync(sessions+'/rollout-'+id+'.jsonl',[
    {type:'session_meta',payload:{id,cwd:work,source:'cli'}},
    {type:'response_item',payload:{type:'message',role:'user',content:'fixture'}}
  ].map(v=>JSON.stringify(v)).join('\n')+'\n');
  return ['shared','separate'].map((label,i)=>{
    const folder=path.join(root(dir),label),authPath=path.join(folder,'auth.json');
    fs.mkdirSync(folder,{recursive:true});
    fs.writeFileSync(authPath,'{}');
    fs.writeFileSync(folder+'/config.toml','model = "old"\n'+block('c'));
    if(i===0)fs.symlinkSync(sessions,path.join(folder,'sessions'),'junction');
    else fs.mkdirSync(path.join(folder,'sessions'));
    return {type:'codex',label,id:label,authPath};
  });
};
exports.check=async(dir,post,relay,work)=>{
  const opts={sessionId:id,requestedAgent:'codex'};
  const other=await post({...opts,account:'separate'});
  a.equal(other.code,'PROFILE_MISMATCH');
  const out=await post({...opts,account:'shared'},200);
  a.equal(out.term.sessionId,id);
  const read=p=>fs.readFileSync(root(dir)+'/'+p,'utf8');
  a.equal(read('separate/config.toml'),'model = "old"\n'+block('c'));
  a.equal(read('shared/config.toml'),'model = "new"\n'+block('c'));
  a.equal(read('shared/AGENTS.md'),'fixture');
  a.equal(read('shared/auth.json'),'{}');
  const keep={...opts,termId:out.term.id,expectedStartedAt:out.term.startedAt,expectedSessionId:id,
    keepAccount:true,account:'default',model:'gpt-6.3-astra',effort:'max',serviceTier:'fast'};
  await post({...keep,model:'--invalid'});
  await post({...keep,effort:'high\n/exit'});
  await new Promise(r=>setTimeout(r,650));
  const after=await relay('full',keep,200,'/api/switch');
  a.equal(after.term.model,keep.model);
  a.equal(after.term.effort,keep.effort);
  a.equal(after.term.startedAt,keep.expectedStartedAt);
  a.equal(after.term.sessionId,id);
  a.ok(!after.account&&!after.term.account&&!after.term.accountId);
  a.equal(fs.readFileSync(work+'/inline.log','utf8').trim(),'/model gpt-6.3-astra --reasoning=max --speed=fast');
  console.log('PASS Codex live model and effort on same terminal through full relay');
};

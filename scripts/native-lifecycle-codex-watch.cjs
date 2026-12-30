'use strict';
const a=require('node:assert/strict'),fs=require('node:fs');
const {randomUUID}=require('node:crypto'),{setTimeout:delay}=require('node:timers/promises');
const sid=randomUUID(),turn=randomUUID();
exports.seed=({dir,work})=>{
  require('./native-lifecycle-codex-recover.cjs').seed({dir,work});
  const events=[],stamp=new Date().toISOString();
  const add=(type,payload)=>events.push(JSON.stringify({type,payload,timestamp:stamp}));
  add('session_meta',{id:sid,cwd:work,source:'cli'});
  add('turn_context',{turn_id:turn,model:'gpt-6-astra'});
  add('event_msg',{type:'token_count',info:{total_token_usage:{input_tokens:12,output_tokens:4}}});
  add('event_msg',{type:'task_complete',turn_id:turn});
  fs.writeFileSync(dir+'/.codex/sessions/rollout-'+sid+'.jsonl',events.join('\n')+'\n');
};
exports.start=async({dir,h,key})=>{
  const body={id:'230',cmd:process.execPath,args:['-e','setTimeout(()=>{},120)'],cwd:dir,
    env:{SystemRoot:process.env.SystemRoot},meta:{cwd:dir,agent:'codex',sessionId:sid,status:'busy'}};
  const r=await fetch('http://127.0.0.1:'+h.id.ptyPort+'/spawn',{method:'POST',
    headers:{'x-token':key},body:JSON.stringify(body)});
  a.equal(r.status,200);
};
exports.check=async({dir,h})=>{
  const file=dir+'/data/codex-native-positions.json';
  for(let n=0;n<70&&!fs.existsSync(file);n++)await delay(75);
  const saved=JSON.parse(fs.readFileSync(file));
  a.ok(saved[sid].offset>0);
  const {groups}=await (await h.api('codex/tokens')).json();
  a.equal(groups.find(t=>t.model==='gpt-6-astra').total_tokens,16);
  await require('./native-lifecycle-codex-recover.cjs').check({dir,h});
  console.log('PASS host Codex watch without opening a transcript, numeric-only rows and committed cursor');
};

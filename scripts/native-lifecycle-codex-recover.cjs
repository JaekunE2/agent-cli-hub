'use strict';
const a=require('node:assert/strict'),fs=require('node:fs');
const {randomUUID}=require('node:crypto'),{setTimeout:delay}=require('node:timers/promises');
const sid=randomUUID(),model='gpt-6-recovery';
exports.seed=({dir,work})=>{
  const rows=[],append=(type,payload,time=Date.now())=>
    rows.push(JSON.stringify({type,payload,timestamp:new Date(time).toISOString()}));
  append('session_meta',{id:sid,cwd:work,source:'cli'});
  for(let i=1;i<=2;i++){
    const turn_id=randomUUID();
    append('turn_context',{turn_id,model});
    const time=Date.now()-(i===1?86400000:0);
    append('event_msg',{type:'token_count',turn_id,info:{total_token_usage:{input_tokens:i*10,output_tokens:i}}},time);
    if(i===2)append('response_item',{type:'function_call_output',output:'private output '+'x'.repeat(2100000)});
    append('event_msg',{type:'task_complete',turn_id});
  }
  fs.writeFileSync(dir+'/.codex/sessions/rollout-'+sid+'.jsonl',rows.join('\n')+'\n');
};
exports.check=async({dir,h})=>{
  const file=dir+'/data/codex-native-positions.json';
  for(let n=0;n<70;n++){
    if(fs.existsSync(file)&&JSON.parse(fs.readFileSync(file))[sid]) break;
    await delay(80);
  }
  const data=fs.readFileSync(file,'utf8');
  a.ok(JSON.parse(data)[sid].offset>2100000);
  a.ok(!data.includes('private output'));
  const groups=async()=> (await (await h.api('codex/tokens')).json()).groups.filter(x=>x.model===model);
  const [row]=await groups();
  a.equal(row.events,1);a.equal(row.total_tokens,11);
  a.deepEqual(await groups(),[row]);
  console.log('PASS native ended usage recovery, legacy floor, no new session and no copied output');
};

'use strict';
const fs=require('node:fs'),path=require('node:path'),a=require('node:assert/strict');
const phase=require('./phase-fixture.cjs');
const id=require('node:crypto').randomUUID();
const stamp=new Date(),yesterday=new Date(stamp);
yesterday.setDate(stamp.getDate()-1);
const usage=(date,input,output,cache)=>({type:'event_msg',timestamp:date.toISOString(),payload:{type:'token_count',
  info:{total_token_usage:{input_tokens:input,output_tokens:output,cached_input_tokens:cache,total_tokens:input+output}}}});
function seed(dir){
  const home=path.join(dir,'.codex','sessions');
  fs.mkdirSync(home,{recursive:true});
  const file=path.join(home,'rollout-'+id+'.jsonl');
  const rows=[{type:'session_meta',timestamp:yesterday.toISOString(),payload:{id,cwd:dir}},
    {type:'response_item',timestamp:yesterday.toISOString(),payload:{type:'message',role:'user',content:'demo'}},
    usage(yesterday,100,50,20),usage(stamp,135,60,25)];
  fs.writeFileSync(file,rows.map(v=>JSON.stringify(v)).join('\n')+'\n');
  return file;
}
phase(seed,async({dir,data,server,open})=>{
  const cache=path.join(dir,'.codex','models_cache.json');
  const catalog=async models=>{
    fs.writeFileSync(cache,JSON.stringify({models}));
    return (await (await server.api('projects/cli-options')).json()).options.codex.models;
  };
  const model={slug:'fixture-next',visibility:'list',additional_speed_tiers:['fast'],
    supported_reasoning_levels:[{effort:'high'}]};
  a.ok(!(await catalog([])).some(v=>v.id===model.slug));
  const current=(await catalog([model])).find(v=>v.id===model.slug);
  a.equal(current.supportsFast,true);
  a.deepEqual(current.efforts,['high']);
  console.log('PASS refreshed native CLI model catalog and Fast eligibility');
  const get=async()=>{const r=await server.api('transcript?id='+id);a.equal(r.status,200);return (await r.json()).tokenCost};
  const first=await get();
  a.equal(first.total,195);a.equal(first.today.total,45);
  fs.appendFileSync(data,JSON.stringify(usage(stamp,170,90,35))+'\n');
  const value=await get();
  a.equal(value.total,260);
  a.deepEqual([value.today.total,value.today.input,value.today.output,value.today.cacheRead],[110,55,40,15]);
  console.log('PASS native Codex day boundary and incremental token counts');
  for(const width of [1280,390]){
    const page=await open(width);
    await require('./provider/chip.cjs')(page,value,width);
    await require('./provider/quota.cjs')(page,width);
  }
}).catch(e=>{console.error(e.stack?.split('?')[0]);process.exitCode=1});

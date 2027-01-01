'use strict';
const a=require('node:assert/strict'),fs=require('node:fs');
exports.seed=dir=>{
  const id=require('node:crypto').randomUUID();
  const tasks=[{id:'root',title:'Root',stage:'planned',after:[]},
    {id:'leaf',title:'Leaf',stage:'planned',parentId:'root',after:[]},
    {id:'old',title:'Archive',stage:'done',after:[]}];
  const projects=[{id:'daily',name:'Daily',agent:'codex',cwd:dir,tasks,termIds:[]}];
  const links={daily:{ids:[id,'gone','hidden'],roles:{[id]:'review'},agents:{[id]:'codex'},
    tasks:{[id]:'leaf'},tokenLedger:{[id]:{agent:'codex',taskId:'leaf',total:120},
      gone:{agent:'codex',taskId:'old',total:30},hidden:{agent:'codex',taskId:'old',total:900}}}};
  fs.writeFileSync(dir+'/data/projects.json',JSON.stringify({projects,links,hidden:['hidden']}));
  const now=new Date(),yesterday=new Date(now);
  yesterday.setDate(now.getDate()-1);
  const event=(date,input,output,cache)=>({type:'event_msg',timestamp:date.toISOString(),payload:{type:'token_count',
    info:{total_token_usage:{input_tokens:input,output_tokens:output,cached_input_tokens:cache,total_tokens:input+output}}}});
  fs.mkdirSync(dir+'/.codex/sessions',{recursive:true});
  const rows=[{type:'session_meta',timestamp:yesterday.toISOString(),payload:{id,cwd:dir}},
    {type:'response_item',timestamp:yesterday.toISOString(),payload:{type:'message',role:'user',content:'demo'}},
    event(yesterday,100,50,20),event(now,170,90,35)];
  const file=dir+'/.codex/sessions/rollout-'+id+'.jsonl';
  fs.writeFileSync(file,rows.map(v=>JSON.stringify(v)).join('\n')+'\n');
  return {file,id,next:event(now,200,100,40)};
};
exports.increment=async(server,{file,id,next})=>{
  fs.appendFileSync(file,JSON.stringify(next)+'\n');
  const s=await (await server.api('transcript?id='+id)).json();
  a.equal(s.tokenCost.today.total,150);
  const t=(await (await server.api('projects')).json()).projects[0].tokens;
  a.deepEqual([t.total.total,t.today.total,t.rollupByTask.root.today.total],[330,150,150]);
  console.log('PASS incremental daily project usage without ledger duplication');
};
exports.verify=t=>{
  a.equal(t.total.total,290);
  a.equal(t.today?.total,110,'project.today');
  a.deepEqual([t.today.input,t.today.output,t.today.cacheRead,t.today.cacheWrite],[55,40,15,0]);
  a.equal(t.todayUnmeasured,1);
  for(const r of [t.byRole.review,t.byVersion[''],t.byTask.leaf,t.rollupByTask.root])a.equal(r.today?.total,110);
  a.equal(t.byTask.old.today,undefined);
};

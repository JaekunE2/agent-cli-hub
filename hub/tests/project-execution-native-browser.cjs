'use strict';
const a=require('node:assert/strict'),fs=require('node:fs');
const widths=[1280,390];
const tier=require('./project-execution-native-tier.cjs');
const setup={
  plan:{agent:'local',serverId:'missing',model:'former',effort:'high'},
  card:{agent:'local',serverId:'fixture',model:'missing-model',effort:'medium'},
  merge:{agent:'local',serverId:'fixture',model:'gpt-oss',effort:'xhigh'}
};
let connections=0;
const fake=require('node:http').createServer((req,res)=>{connections++;res.writeHead(403);res.end()});
require('./phase-fixture.cjs')(async dir=>{
  fake.listen(0,'127.0.0.1');
  await require('node:events').once(fake,'listening');
  const url='http://127.0.0.1:'+fake.address().port+'/v1';
  fs.mkdirSync(dir+'/.codex',{recursive:true});
  const models=['fixture-fast','former-cli'].map(slug=>({slug,visibility:'list',
    additional_speed_tiers:slug==='fixture-fast'?['fast']:[],supported_reasoning_levels:[{effort:'high'}]}));
  fs.writeFileSync(dir+'/.codex/models_cache.json',JSON.stringify({models}));
  fs.writeFileSync(dir+'/data/local-llm-servers.json',JSON.stringify([
    {id:'fixture',label:'Local sample',protocol:'openai',url,models:['gpt-oss','demo']}]));
  const projects=widths.map(width=>({id:'exec-'+width,name:'Preset '+width,cwd:dir,agent:'codex',
    execution:setup,revision:1,tasks:[],termIds:[]}));
  projects.push(...projects.map(tier.seed));
  fs.writeFileSync(dir+'/data/projects.json',JSON.stringify({projects}));
  return projects;
},async({data,open,server})=>{
  for(const [i,width] of widths.entries()){
    const mobile=width===390,project=data[i],writes=[];
    const page=await open(width,null,mobile);
    a.equal(await page.evaluate(()=>state.features.projectExecutionV3),true);
    page.on('request',r=>{
      if(r.method()==='POST'&&new URL(r.url()).pathname==='/api/projects')writes.push(r.postDataJSON().id);
    });
    const check=async(count,execution)=>{
      const result=await server.api('projects');
      a.equal(result.status,200);
      const row=(await result.json()).projects.find(p=>p.id===project.id);
      a.equal(row.name,project.name+(count?' edited':''));
      a.equal(row.revision,count+1);
      a.deepEqual(row.execution,execution);
      a.deepEqual(row.tasks,[]);
      a.deepEqual(row.termIds,[]);
      a.deepEqual(writes,Array(count).fill(project.id));
      a.equal(connections,0,'Settings never run a model');
    };
    const ui=await require('./project-execution-native-dialog.cjs')(page,mobile,project.id);
    await require('./project-execution-native-actions.cjs')(ui,check,project);
    await tier.test(page,mobile,data[i+widths.length],server,writes);
    a.equal(connections,0);
    await page.close();
    console.log('PASS execution offline rename, validation, API/CLI, Fast/default, cancel and remove',width);
  }
}).catch(e=>{console.error(e.stack?.split('?')[0]);process.exitCode=1}).finally(()=>fake.close());

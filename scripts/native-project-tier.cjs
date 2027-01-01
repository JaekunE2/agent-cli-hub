'use strict';
const a=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
module.exports=async({dir,work,card,post,wait,h})=>{
  a.match(path.basename(dir),/^native-launch-/);
  const cache=path.join(dir,'.codex','models_cache.json');
  const model=slug=>({slug,visibility:'list',supported_reasoning_levels:[{effort:'high'}]});
  const save=(...models)=>fs.writeFileSync(cache,JSON.stringify({models}));
  const basic=model('regular-only');
  save(basic);
  const {project:p}=await post('',{name:'Auto',agent:'codex',cwd:work,termIds:[],autoModel:true,
    model:'saved-manual',effort:'low',maxConcurrent:3,tasks:[
      card('blocked',{agent:'codex',serviceTier:'fast',writePaths:[]}),
      card('partial',{agent:'codex',effort:'high',writePaths:[]}),
      card('pick',{agent:'codex',serviceTier:'fast',writePaths:[]})
    ]});
  const board=async()=>(await (await h.api('projects')).json()).projects.find(x=>x.id===p.id);
  const start=(taskId,status)=>post('/start',{projectId:p.id,taskId},status);
  const inputs=async t=>{
    const file=path.join(work,t.id);
    await wait(()=>fs.existsSync(file+'.inputs'));
    return fs.readFileSync(file+'.args','utf8');
  };
  await start('blocked',409);
  a.equal(fs.existsSync(dir+'/picks'),false);
  const manual=await start('partial');
  a.equal(manual.effort,'high');
  a.doesNotMatch(await inputs(manual),/saved-manual|service_tier=/);
  a.equal(fs.existsSync(dir+'/picks'),false);
  // Binding the first session updates the project revision during model selection.
  await wait(async()=>!!(await board()).tasks[1].lastSessionId);
  save(basic,{...model('test-choice'),service_tiers:[{id:'priority'}]});
  const chosen=await start('pick');
  a.equal(chosen.model,'test-choice');
  a.equal(chosen.serviceTier,'fast');
  a.match(await inputs(chosen),/service_tier=.*fast/);
  a.equal(fs.readFileSync(dir+'/picks','utf8'),'pick\n');
  const row=await board();
  a.equal(row.model,'saved-manual');
  a.equal(row.effort,'low');
  a.equal(row.tasks[0].stage,'planned');
  a.equal(row.tasks[2].lastRun.serviceTier,'fast');
  console.log('PASS Fast requires compatible models, partial override ignores hidden defaults, saved settings preserved');
};

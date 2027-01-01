'use strict';
const a=require('node:assert/strict');
require('./project-leader-fixture.cjs')(async({page,send,open,cwd,execution,inputs,runs,server,dir})=>{
  require('node:fs').copyFileSync(require.resolve('./project-parity-planner.cjs'),dir+'/planner.cjs');
  for(const width of [1280,390]){
    await page.setViewportSize({width,height:844});
    const task={id:'one',title:'Test '+width,detail:'Check',stage:'planned',after:[],kind:'plan',writePaths:[]};
    const create=async(name,execution)=>(await send('',{name,cwd,agent:'codex',termIds:[],tasks:[task],execution})).project.id;
    const projectId=await create('Receipt '+width),worker=await create('Worker '+width,execution);
    const id='a'.repeat(32),prompt='How is it going?';
    await send('/leader',{projectId,id,prompt});
    await open(projectId);
    const before=inputs().length,active=runs.length;
    const paths={
      start:{projectId:worker,taskId:'one'},
      plan:{name:'Plan '+width,goal:'Offline plan',agent:'codex',cwd},
      leader:{projectId,id,prompt:'Changed request'},
      subtasks:{projectId,taskId:'one',expectedPlanner:null},
    };
    const {results,sent,lookup}=await page.evaluate(async paths=>{
      if(!state.features.projectRequests)throw Error('Missing receipt support');
      const original=window.fetch,relay=window.HUB_RELAY,sent=[],lookup=[];
      window.HUB_RELAY=true;
      window.fetch=async(url,options)=>{
        const r=await original(url,options);
        if(options?.method!=='POST'||!String(url).includes('?receipt='))return r;
        const u=new URL(url,location.href),key=u.pathname+u.searchParams.get('receipt');
        if(u.searchParams.has('lookup')){lookup.push(key);return r}
        sent.push([key,r.status]);
        throw TypeError('Lost acknowledgment');
      };
      try{
        const results=await Promise.all(Object.entries(paths).map(([op,body])=>
          api('/api/projects/'+op,{method:'POST',body,signal:AbortSignal.timeout(12000),requireOk:true})
            .catch(e=>({status:e.status,error:e.message,delivery:e.delivery}))));
        return {results,sent,lookup};
      }finally{window.fetch=original;window.HUB_RELAY=relay}
    },paths);
    await require('./project-parity-results.cjs')({results,sent,lookup,inputs,runs,server,projectId,worker,before,active,prompt});
    console.log('PASS four dropped receipts and no duplicate execution',width);
  }
}).catch(e=>{console.error(e.stack.split('?t=')[0]);process.exitCode=1});

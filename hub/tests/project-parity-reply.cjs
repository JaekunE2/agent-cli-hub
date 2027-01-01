'use strict';
const a=require('node:assert/strict');
require('./project-leader-fixture.cjs')(async f=>{
  const {dir,cwd,page,server,send,open}=f;
  const state={calls:[]},mock=require('../../scripts/native-structured-fake.cjs')(state);
  mock.listen(0,'127.0.0.1');
  await require('node:events').once(mock,'listening');
  try{
    const url='http://127.0.0.1:'+mock.address().port+'/v1';
    require('node:fs').writeFileSync(dir+'/data/local-llm-servers.json',JSON.stringify([
      {id:'fixture',label:'test',url,protocol:'openai',models:['demo']}]));
    const execution={card:{agent:'local',serverId:'fixture',model:'demo',effort:'auto'}};
    const launched=[];
    page.on('request',r=>{if(new URL(r.url()).pathname==='/api/term/new')launched.push(1)});
    for(const width of [1280,390]){
      const cards=['clarification','stop'].map(id=>({id,title:id+' task',stage:'planned',kind:'plan',after:[],writePaths:[],
        detail:'Question: '+id+'-fixture\ninspect'}));
      const {project:{id}}=await send('',{name:'Queue '+width,cwd,agent:'codex',tasks:cards,termIds:[],maxConcurrent:1,execution});
      const board=async()=>(await(await server.api('projects?board='+id)).json()).projects.find(p=>p.id===id);
      const wait=async test=>{
        const end=Date.now()+8500;
        do{if(await test())return;await require('node:timers/promises').setTimeout(180)}while(Date.now()<end);
        a.fail('Reply state not reached: '+(await board()).tasks.map(t=>[t.stage,t.reviewStatus,t.lastRun?.apiState]));
      };
      const start=taskId=>send('/start',{projectId:id,taskId});
      const before=state.calls.length;
      const chat=await start('clarification');
      await wait(async()=>(await board()).tasks[0].reviewStatus==='awaiting-input');
      const other=await start('stop');
      await wait(()=>state.calls.length===before+2&&state.release);
      await page.setViewportSize({width,height:844});
      await open(id);
      await require('./project-parity-queue.cjs')({...f,id,wait,board,chat,other,state,before,a,width});
      a.deepEqual(launched,[]);
      console.log('PASS API card queue, draft, cancellation, same recipient and delivery',width);
    }
  }finally{
    state.release?.();
    mock.close();
    mock.closeAllConnections();
  }
}).catch(e=>{console.error(e.stack.split('?t=')[0]);process.exitCode=1});

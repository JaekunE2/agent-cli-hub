'use strict';
const a=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),{randomUUID}=require('node:crypto');
function seed(cwd){
  const dir=path.join(cwd,'.codex/sessions/2026/12/01');
  fs.mkdirSync(dir,{recursive:true});
  const meta={type:'session_meta',payload:{source:'cli',cwd}};
  const schedules=[];
  for(let i=0;i<50;i++){
    const text='홈 목록 '+i+' '+(i%2?'긴 제목 '.repeat(25):'');
    const msg={type:'response_item',timestamp:new Date().toISOString(),payload:{
      type:'message',role:'user',content:[{type:'input_text',text}]
    }};
    fs.writeFileSync(path.join(dir,'rollout-'+randomUUID()+'.jsonl'),JSON.stringify(meta)+'\n'+JSON.stringify(msg)+'\n');
    schedules.push({id:randomUUID(),revision:1,name:text,prompt:'fixture',held:i===0,
      state:'paused',target:{cli:'codex',cwd},trigger:{kind:'interval',everyMinutes:15}});
  }
  fs.writeFileSync(cwd+'/data/schedules.json',JSON.stringify({schemaVersion:1,seq:1,manualRequests:{},schedules,runs:[]}));
}
async function test({open}){
  for(const width of [1280,390]){
    const p=await open(width,null,width===390);
    await p.evaluate(()=>select({kind:'home'}));
    await p.locator('#homeLists').scrollIntoViewIfNeeded();
    await p.waitForFunction(()=>state.recent?.length===50&&state.homeSchedules?.length===50);
    await p.evaluate(()=>{
      homeObserver.disconnect();
      window.fixture={recent:state.recent,schedules:state.homeSchedules};
      window.draw=n=>{
        state.recent=fixture.recent.slice(0,n);
        state.homeSchedules=fixture.schedules.slice(0,n);
        state.homeApps=[{id:'fixture',name:'테스트'}];
        updateHomeWidget('homeLists',homeListsHTML());
      };
      draw(50);
    });
    await require('./home-phase-lists.cjs')(p);
    if(width===1280)await require('./home-phase-motion.cjs')(p);
    a.ok(await p.evaluate(()=>document.body.scrollWidth<=innerWidth));
    console.log('PASS',width,'home 0/1/50, internal scroll and screen hand-off');
  }
}
require('./phase-fixture.cjs')(seed,test,{schedules:true}).catch(e=>{console.error(e);process.exitCode=1});

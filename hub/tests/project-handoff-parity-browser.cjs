'use strict';
const fs=require('node:fs'),a=require('node:assert/strict');
if(process.env.HUB_STAGED_CHECK)process.env.HUB_NATIVE_DEV='0';
const phases=['waiting','delivered','confirmed','received'];
function seed(dir){
  const cwd=dir+'/repo',file=dir+'/data/projects.json';
  fs.mkdirSync(cwd);
  const at=Date.now()-4000;
  const events=phases.map((phase,i)=>({phase,at:at+1000*i}));
  let revision=0;
  function publish(index){
    const history=events.slice(0,index+1);
    const tasks=[
      {id:'first',title:'First',stage:'done',after:[],termId:''},
      {id:'followup',title:'Next',stage:index?'doing':'planned',after:['first'],termId:'',
        handoff:{termId:'fixture-private',history:[...history,{phase:'fixture-private',at}]}}
    ];
    const project={id:'demo',name:'Demo',cwd,goal:'',agent:'codex',revision:++revision,autopilot:true,termIds:[],tasks};
    fs.writeFileSync(file+'.tmp',JSON.stringify({projects:[project],links:{}}));
    fs.renameSync(file+'.tmp',file);
    return {history};
  }
  publish(0);
  return publish;
}
require('./phase-fixture.cjs')(seed,async({server,open,data:publish})=>{
  const read=async name=>(await(await server.api('projects?board='+name)).json()).projects[0].tasks[1];
  for(const width of [1280,390]){
    const expected=publish(0);
    a.deepEqual((await read('demo')).handoff,expected);
    a.ok(!Object.hasOwn(await read('.'),'handoff'));
    const p=await open(width,null,width===390);
    await p.evaluate(()=>openProject('demo','board'));
    const card=p.locator('[data-task=followup]'),badge=p.locator('[data-handoff-task=followup]');
    const see=(el,label)=>el.getByText('자동 진행 · '+label,{exact:true}).waitFor();
    async function advance(index){
      const next=publish(index);
      a.deepEqual((await read('demo')).handoff,next);
      await p.evaluate(()=>refreshOverview());
    }
    await see(card,'대기');
    await advance(1);
    await see(card,'전달');
    const btn=card.locator('[data-edit]');
    if(width===390)await btn.tap();else await btn.press('Enter');
    await see(badge,'전달');
    const draft=p.locator('.drw-backdrop #subChatIn');
    await draft.fill('keep this draft');
    await advance(2);
    await see(badge,'실행 확인');
    await advance(3);
    await see(badge,'결과 수신');
    a.equal(await draft.inputValue(),'keep this draft');
    await p.reload();
    await see(card,'결과 수신');
    a.ok(await p.evaluate(()=>document.body.scrollWidth<=innerWidth));
    await p.close();
    console.log('PASS legacy handoff phases, live drawer, draft, reload and summary',width);
  }
}).catch(e=>{console.error(e.stack.split('?')[0]);process.exitCode=1});

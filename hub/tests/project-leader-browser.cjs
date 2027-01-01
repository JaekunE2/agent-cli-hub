'use strict';
const a=require('node:assert/strict');
require('./project-leader-fixture.cjs')(async f=>{
  const {page,cwd,open,server,send,execution,reviewSettings}=f;
  const cursor=process.argv.includes('--cursor'),linked=process.argv.includes('--linked');
  const fields={cwd,agent:cursor?'cursor':'codex',termIds:[],execution,reviewSettings};
  const mobile=linked&&(await send('',{...fields,name:'Mobile',goal:'Mobile',tasks:[]})).project;
  const manual={id:'manual',title:'Manual card',detail:'',stage:'planned',after:[],writePaths:[]};
  const {project:p}=f.recovery?{project:f.recovery}:await send('',{...fields,name:'Leader test',goal:'Search',tasks:[manual],
    ...(linked?{linkedProjects:[mobile.id],decisions:'Use the shared API'}:{})});
  const board=async(id=p.id)=>(await (await server.api('projects?board='+id)).json()).projects.find(v=>v.id===id);
  const leader=async(id=p.id)=>(await server.api('projects/leader?projectId='+id)).json();
  await open(p.id);
  const panel=page.locator('#projectLeaderPanel'),input=page.locator('#projectLeaderInput');
  const history=page.locator('#projectLeaderHistory');
  async function ready(){
    await page.waitForFunction(()=>booted);
    await panel.waitFor({state:'attached'});
    if(!await input.isVisible())await page.locator('#projectLeader').click();
    await input.waitFor();
    await panel.locator('[data-leader-settings]').waitFor({state:'attached'});
    await page.waitForFunction(()=>document.querySelector('[data-leader-config]')?.textContent.trim());
  }
  await ready();
  const historyButton=panel.getByRole('button',{name:/대화 기록/});
  const reload=async()=>{await page.reload();await ready()};
  const until=async check=>{
    const end=Date.now()+11000;
    let row;
    do{
      row=await board();
      if(check(row))return row;
      const failed=row.tasks.find(t=>t.reviewStatus==='error');
      if(failed)throw Error('Review failed for '+failed.title+': '+failed.reviewNote);
      await require('node:timers/promises').setTimeout(150);
    }while(Date.now()<end);
    throw Error('Board timeout '+row.tasks.map(t=>[t.stage,t.reviewStatus,t.launchBlock?.message]));
  };
  const ctx={...f,board,leader,p,mobile,panel,input,history,historyButton,reload,cursor,a,until};
  if(linked)return require('./project-leader-linked.cjs')(ctx);
  if(process.argv.includes('--recovery'))return require('./project-leader-recovery.cjs')(ctx);
  if(cursor||process.argv.includes('--approval'))return require('./project-leader-approval.cjs')(ctx);
  await require('./project-leader-flow.cjs')(ctx);
}).catch(e=>{console.error(e.stack.split('?t=')[0]);process.exitCode=1});

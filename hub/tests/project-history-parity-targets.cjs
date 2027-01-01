'use strict';
const fs=require('node:fs'),a=require('node:assert/strict');
if(process.env.HUB_STAGED_CHECK)process.env.HUB_NATIVE_DEV='0';
const scenario=require('./phase-fixture.cjs');
function seed(dir){
  const p={id:'demo',cwd:dir,revision:1,name:'실행 설정',agent:'codex',goal:'기능 개선',tasks:[],termIds:[]};
  const file=dir+'/data/projects.json';
  fs.writeFileSync(file,JSON.stringify({projects:[p]}));
  return {list:()=>JSON.parse(fs.readFileSync(file,'utf8')).projects};
}
async function test({data,open,server},width){
  let input;
  const p=await open(width,async p=>{
    await p.route('**/api/projects/accounts?*',r=>r.fulfill({json:{accounts:[{id:'agy-b',label:'Demo'}]}}));
    await p.route('**/api/local-llm/servers*',r=>r.fulfill({json:new URL(r.request().url()).searchParams.has('model')?
      {efforts:['auto','high']}:{servers:[{id:'fixture',label:'Test',models:['demo']}]}}));
    await p.route('**/api/projects/plan/status',r=>r.fulfill({json:{executionTargets:true,reviewChanges:true}}));
    await p.route('**/api/projects/plan',r=>{
      input=r.request().postDataJSON();
      return r.fulfill({json:{tasks:[{id:'a',title:'검색',detail:'구현',after:[],stage:'planned',termId:''}]}});
    });
    await p.route('**/api/fs/**',r=>r.fulfill({json:{targetInfo:{exists:true}}}));
  },width===390);
  await p.evaluate(()=>openProject('demo','board'));
  await p.locator('#projectMore').click();
  await p.getByRole('menuitem',{name:'목표 · 설계 수정'}).click();
  await require('./project-target-assertions.cjs')(p,data,()=>input);
  await require('./project-dependency-assertions.cjs')(p);
  const [current]=(await (await server.api('projects?board=demo')).json()).projects;
  a.equal(current.execution.plan.model,'demo');
  a.equal(current.execution.merge.account,'agy-b');
  a.equal(current.tasks[0].apiExecution.agent,'claude-api');
  a.deepEqual((await (await server.api('overview')).json()).terms,[]);
  console.log('PASS',width,'project target settings, early checks and dependencies');
}
(async()=>{
  for(const width of [1280,390])await scenario(seed,f=>test(f,width));
})().catch(e=>{console.error(e.stack.split('?')[0]);process.exitCode=1});

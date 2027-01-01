'use strict';
const a=require('node:assert/strict');
if(process.env.HUB_STAGED_CHECK)process.env.HUB_NATIVE_DEV='0';
require('./phase-fixture.cjs')(cwd=>{
  const tasks=['검색 결과 필터 구현','CSV 내보내기 검증','검색 결과 테스트','오류 메시지 개선']
    .map((title,i)=>({id:'t'+i,title,detail:'',termId:'',writePaths:[],after:i===2?['t0']:[],stage:i<2?'doing':'planned'}));
  tasks[0].checks=['전체 검색','결과 없음','필터 초기화','검색어 <a> 표시'];
  const startedAt=Date.now()-65000;
  tasks[1].lastRun={agent:'claude-api',apiChatId:'chat',source:'task',startedAt};
  const p={id:'demo',name:'검색 개선',revision:1,agent:'codex',autopilot:true,maxConcurrent:2,cwd,termIds:[],tasks};
  require('node:fs').writeFileSync(cwd+'/data/projects.json',JSON.stringify({projects:[p],links:{}}));
  return {id:'1',title:'CLI',agent:'codex',status:'busy',cwd,startedAt,exited:null,projectTask:{projectId:p.id,taskId:'t0'}};
},async({open,server,data:term})=>{
  let chat='working';
  const page=await open(1280,async page=>{
    await page.route('**/api/overview*',async route=>{
      const response=await route.fetch();
      await route.fulfill({response,json:{...await response.json(),terms:[term],structuredStates:{chat}}});
    });
  });
  await page.evaluate(()=>openProject('demo','board'));
  const wait=text=>page.getByText(text).first().waitFor();
  await wait('병렬 실행 2개');
  await page.locator('.pj-task .pj-checks summary').press('Enter');
  await wait('검색어 <a> 표시');
  a.equal(await page.locator('.drw-backdrop').count(),0);
  await wait('선행 대기 1개');
  await wait('동시 실행 한도 대기');
  a.match(await page.locator('.pj-workers').innerText(),/Claude API/);
  for(const width of [1280,560,390,360]){
    await page.setViewportSize({width,height:900});
    a.ok(await page.locator('.pj-activity').evaluate(el=>el.scrollWidth<=el.clientWidth+1));
  }
  chat='waiting';
  await page.evaluate(()=>refreshOverview());
  await wait('실행 중 1개');
  await require('./project-parallel-limit.cjs')(page,server);
  console.log('PASS parallel board and limit persistence, worker keyboard details');
}).catch(e=>{console.error(e.stack.split('?')[0]);process.exitCode=1});

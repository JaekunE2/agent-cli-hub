'use strict';
const assert=require('node:assert/strict');
const {chromium}=require('playwright');
(async()=>{
  const task=(id,title,stage='planned',after=[])=>({id,title,stage,after,detail:title,termId:''});
  const tasks=[task('a','설계','done'),task('b','작업'.repeat(50),'doing',['a']),task('c','검토','planned',['b'])];
  tasks[1].detail='src/main.js';
  tasks.push(task('d','독립'),task('e','src/main.js 수정'),task('f',tasks[1].title));
  const project={id:'demo',name:'테스트',agent:'codex',cwd:'D:\\demo',tasks,termIds:[]};
  const app=await require('./browser-fixture')({list:()=>[],listSubChats:()=>[],vaultRuns:()=>[],hidden:()=>new Set()});
  const b=await chromium.launch({args:['--disable-gpu']});
  try{
    for(const width of [320,1280]){
      const p=await b.newPage({viewport:{width,height:740},isMobile:width<500,hasTouch:width<500});
      const writes=[],errors=[];
      p.on('pageerror',e=>errors.push(e.message));
      p.on('request',r=>{if(r.method()==='POST'&&r.url().includes('/api/projects'))writes.push(r.url())});
      p.setDefaultTimeout(5000);
      await p.goto(app.url);
      await p.waitForFunction(()=>booted);
      await p.evaluate(p=>{state.projects=[p];openProjectTaskDrawer(p,p.tasks[1])},project);
      const link=id=>p.locator('.pj-linked-tasks [data-drw-open-sub="'+id+'"]:visible');
      await link('a').waitFor();
      assert.match(await link('a').innerText(),/완료/);
      for(const [id,label] of [['d','병렬 후보'],['e','동일 파일 언급'],['f','제목 중복 확인']])
        assert.ok((await link(id).evaluate(el=>el.parentElement.innerText)).includes(label));
      await link('c').click();
      await link('b').waitFor();
      assert.ok(await link('b').evaluate(el=>el.scrollWidth<=el.clientWidth+1));
      await link('b').press('Enter');
      await link('a').waitFor();
      assert.deepEqual(writes,[]);
      assert.deepEqual(errors,[]);
      console.log('PASS task dependencies and downstream navigation',width);
    }
  }finally{await b.close();await app.close()}
})().catch(e=>{console.error(e);process.exitCode=1});

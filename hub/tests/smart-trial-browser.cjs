'use strict';
const assert=require('node:assert/strict'),{chromium}=require('playwright');
(async()=>{
 const app=await require('./browser-fixture')({list:()=>[],hidden:()=>new Set()});
 const b=await chromium.launch({args:['--disable-gpu']});
 try{
  const p=await b.newPage({viewport:{width:320,height:740}});
  p.setDefaultTimeout(5000);
  await p.goto(app.url);await p.waitForFunction(()=>booted);
  await p.evaluate(()=>{
    window.openProjectMemory=(...args)=>window.review=args;
    const v=document.querySelector('#view');
    v.innerHTML='<button data-diff="0"></button><button data-diff="1"></button>';
    const cwd='D:/demo',request='fix menu';
    const a={cwd,request,checks:[{command:'node test',failed:true}]};
    const t={cwd,request:request+'\n\n[Hub Trial]\ncheck touch',files:[{path:'src/a'},{path:'src2/b'}],
      checks:[{command:'node test',count:2}],earlier:()=>new Map([['a',a]])};
    smartScope(v,t,msg=>window.draft=msg);
    smartRuleTrial(v,t,{status:'done',endedAt:10},msg=>window.draft=msg);
    smartRuleTrial(v,{...t,checks:[{command:'other'}]},{status:'done',endedAt:10},()=>{});
    smartRuleTrial(v,{...t,checks:a.checks},{status:'done',endedAt:10},()=>{});
    v.querySelectorAll('details').forEach(el=>el.open=true);
  });
  await p.getByLabel('허용 파일 또는 폴더').fill('src/');
  assert.equal(await p.locator('.work-outside').count(),1);
  assert.match(await p.locator('[data-trial]').first().innerText(),/실패 → 테스트 통과 2/);
  await p.getByText('다시 실행할 초안 만들기').first().click();
  assert.equal(await p.evaluate(()=>window.draft),'fix menu\n\n[Hub Trial]\ncheck touch');
  assert.equal(await p.evaluate(()=>window.review),undefined);
  const save=p.getByText('검증한 규칙 검토·저장');
  assert.equal(await save.count(),1);await save.click();
  assert.deepEqual(await p.evaluate(()=>window.review),['D:/demo','check touch','SMART']);
  console.log('PASS same-task checks, scope, draft and explicit rule review');
 }finally{await b.close();await app.close()}
})().catch(e=>{console.error(e);process.exitCode=1});

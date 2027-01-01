'use strict';
const a=require('node:assert/strict');
const {chromium}=require('playwright');

async function check(b,base,width) {
  const p=await b.newPage({viewport:{width,height:width===390?844:900},
    isMobile:width===390,hasTouch:width===390,serviceWorkers:'block'});
  const errors=[],q=s=>p.locator(s);
  await require('./activate-guard.cjs')(p,errors,base,width===390?'dark':'light');
  await require('./activate-settings.cjs')(p,{screen:'설정 · 프로젝트 기억 저장소'},async()=>({ok:true}));
  const size=q('[data-memory-size]'),refresh=q('[data-memory-refresh]');
  const badge=value=>size.filter({hasText:value}).waitFor();
  await badge('0B · 0개');
  let reply;
  await p.route('**/api/project-memory',r=>r.request().method()==='GET'?r.fulfill({json:reply}):r.fallback());
  for (reply of [{},{bytes:-1,notes:2},{bytes:0,notes:'not-a-number'}]){
    await refresh.click();
    await badge('조회 실패');
    await p.waitForFunction(()=>!document.querySelector('[data-memory-refresh]').disabled);
    a(!/undefined|NaN/.test(await size.innerText()));
  }
  reply={root:'D:/demo',bytes:11,notes:3};
  await refresh.click();
  await badge('11B · 3개');
  await p.route('**/api/code/find?**',r=>r.fulfill({json:reply}));
  const input=q('#cmdkIn'),status=text=>q('#cmdkList [role=status]').filter({hasText:text}).waitFor();
  reply={};
  await p.evaluate(()=>openHubFileSearch());
  await status('파일 목록을 읽지 못했습니다');
  for(const [i,files] of [[0,null],[1,{}],[2,[null]],[3,['   ']],[4,[]]]){
    reply={files};
    await input.fill('query'+i);
    await status(i===4?'일치하는 항목이 없습니다':'파일 목록을 읽지 못했습니다');
  }
  reply={files:['자료 폴더/결과.txt'],engine:'workspace'};
  await input.fill('결과');
  await q('#cmdkOpt0 .cmdk-item-t').filter({hasText:'결과.txt'}).waitFor();
  await input.press('Escape');
  a.equal(await q('#cmdkIn').count(),0);
  a.deepEqual(errors,[]);
  console.log('PASS',width,'storage and file search recovery');
  await p.close();
}
(async()=>{
  const fixture=await require('../browser-fixture')({list:()=>[],hidden:()=>new Set()});
  try{
    const b=await chromium.launch({headless:true,args:['--disable-gpu','--disable-background-networking']});
    try{for(const width of [1280,390])await check(b,fixture.url,width)}
    finally{await b.close()}
  }finally{await fixture.close()}
})().catch(e=>{console.error(e);process.exitCode=1});

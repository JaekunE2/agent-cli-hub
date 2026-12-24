'use strict';
const {chromium}=require('playwright');
const assert=require('node:assert/strict');
(async()=>{
 const f=await require('./browser-fixture')({list:()=>[],hidden:()=>new Set()});
 const b=await chromium.launch({args:['--disable-gpu']});
 try {
  const p=await b.newPage({isMobile:true,hasTouch:true,viewport:{width:360,height:805}});
  const errors=[],requests=[],patches=[];
  p.on('pageerror',e=>errors.push(e.message));
  p.setDefaultTimeout(12000);
  await p.route('**/api/overview',r=>r.fulfill({json:{terms:[{id:'2',title:'Chat',agent:'codex',cwd:'D:/demo',sessionId:'aaaaaaaa-bbbb-cccc-dddd-000000000001',exited:null}],live:[],consoles:[]}}));
  await p.route('**/api/git/**',r=>{requests.push(r.request().url());return r.fulfill({json:{ok:true}})});
  await p.route('**/api/transcript?*',r=>r.fulfill({json:{cwd:'D:/demo',size:4,total:4,messages:['first','last'].flatMap(id=>[
    {role:'user',text:id},{role:'assistant',text:'수정했습니다.',workResult:{id,checks:[],files:[{path:id+'/한글.js',hasDiff:true,added:3,removed:1},
      ...(id==='last'?[{path:'unknown.txt',hasDiff:false}]:[])]}}
  ])}}));
  await p.route('**/api/transcript/work-diff?*',r=>{
    patches.push(new URL(r.request().url()).searchParams.get('result'));
    return r.fulfill({json:{patch:'@@ -1 +1 @@\n-old\n+new'}});
  });
  await p.goto(f.url);
  await p.waitForFunction(()=>booted&&state.terms.length);
  await p.evaluate(()=>select({kind:'term',id:'2'},'chat',true));
  const work=p.locator('[data-work-result=first]');
  const partial=await p.locator('[data-work-result=last] summary').innerText();
  assert.match(partial,/이번 답변 · 파일 2개 변경/);
  assert.match(partial,/\+3\s*−1/);
  assert.match(partial,/1개 기준/);
  await work.locator('summary').tap();
  assert.match(await work.innerText(),/파일 1개 변경/);
  assert.match(await work.innerText(),/first\/한글.js/);
  assert.deepEqual(patches,[]);
  await work.locator('[data-work-file]').tap();
  await p.locator('.chat-work-dialog').getByText('+new',{exact:false}).first().waitFor();
  assert.deepEqual(patches,['first']);
  assert.equal(requests.filter(url=>url.includes('/review?')).length,0);
  const dialog=p.locator('.chat-work-dialog');
  await dialog.getByText('-old',{exact:true}).tap();
  await dialog.getByText('이 파일 변경 되돌리기').waitFor();
  await p.evaluate(()=>{
    const button=document.body.appendChild(document.createElement('button'));
    button.style.cssText='position:fixed;inset:0 auto auto 0;width:48px;height:48px;z-index:9999';
    button.onclick=()=>window.clickedBehind=true;
  });
  await p.touchscreen.tap(8,8);
  await dialog.waitFor({state:'detached'});
  assert.ok(!await p.evaluate(()=>window.clickedBehind));
  await work.locator('[data-work-file]').tap();
  await dialog.getByText('검토 완료',{exact:true}).tap();
  await dialog.locator('.artifact-preview-head button').tap();
  assert.equal(await work.locator('.work-reviewed').count(),1);
  await dialog.waitFor({state:'detached'});
  await work.locator('[data-work-file]').tap();
  await dialog.waitFor();
  await p.keyboard.press('Escape');
  await dialog.waitFor({state:'detached'});
  await work.locator('[data-work-file]').tap();
  await dialog.getByText('수정 요청',{exact:true}).tap();
  await dialog.waitFor({state:'detached'});
  assert.match(await p.locator('[data-chat-prompt]').inputValue(),/한글\.js.*@@ -1 \+1 @@/);
  assert.deepEqual(errors,[]);
  console.log('PASS mobile per-turn files, lazy diff and no Git scans');
 } finally {await b.close();await f.close()}
})().catch(e=>{console.error(e);process.exitCode=1});

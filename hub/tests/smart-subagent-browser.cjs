'use strict';
const assert=require('node:assert/strict');
(async()=>{const {app}=await require('./chat-session-fixture')();const b=await require('playwright').chromium.launch({args:['--disable-gpu']});
try{for(const width of [320,390,1280]){
 const p=await b.newPage({viewport:{width,height:760},isMobile:width<600,hasTouch:width<600});
 p.setDefaultTimeout(4500);
 let status='waiting';
 const errors=[];p.on('pageerror',e=>errors.push(e.message));
 await p.route('**/api/session/subagents?*',r=>r.fulfill({json:{subagents:[{id:17,name:'Helper',targetTermId:'1',agent:'agy',status,startedAt:Date.now()-1900}]}}));
 await p.goto(app.url+'/?t=fixture&open=t:2&tab=chat');
 await p.locator('.chat-live-pre').waitFor();

 const quick=p.locator(width<600?'.subagent-jump':'[data-ts-subagents]');
 const list=p.locator('.ts-subagent-list');
 await quick.waitFor();
 const expectLabel=async text=>p.waitForFunction(({text,mobile})=>{
   const btn=document.querySelector(mobile?'.subagent-jump':'[data-ts-subagents]');
   return (mobile?btn?.getAttribute('aria-label'):btn?.innerText)?.includes(text);
 },{text,mobile:width<600});
 await expectLabel('대기 1');
 assert.equal(await quick.locator('.dot.wait').isVisible(),true);
 await quick.click();
 await list.getByText('Helper').waitFor();
 await p.keyboard.press('Escape');
 await list.waitFor({state:'hidden'});
 status='running';
 await p.evaluate(()=>document.dispatchEvent(new Event('visibilitychange')));
 await expectLabel(width<600?'실행 중인 서브에이전트 1개 보기':'실행 1');
 assert.equal(await quick.getAttribute('aria-label'),'실행 중인 서브에이전트 1개 보기');
 assert.equal(await quick.locator('.dot.busy').isVisible(),true);
 await quick.click();
 await list.getByText('Helper').click();
 await p.waitForFunction(()=>state.sel.kind==='term'&&String(state.sel.id)==='1');
 assert.deepEqual(errors,[]);
 console.log('PASS waiting, running and jump',width);
 }}finally{await b.close();await app.close()}})().catch(e=>{console.error(e);process.exitCode=1});

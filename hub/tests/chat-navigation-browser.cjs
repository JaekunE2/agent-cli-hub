'use strict';
const assert=require('node:assert/strict');
const {chromium}=require('playwright');
(async()=>{
 const {app,data}=await require('./chat-session-fixture')();
 for(const text of ['중간 질문','마지막 질문'])data.messages.push({role:'user',text},{role:'assistant',text:'확인'});
 const browser=await chromium.launch({args:['--disable-gpu']});
 try{
  for(const width of [390,1280]){
   const p=await browser.newPage({viewport:{width,height:820},isMobile:width===390,hasTouch:width===390});
   p.setDefaultTimeout(10000);
   const errors=[];
   p.on('pageerror',e=>errors.push(e.message));
   await p.route('**/api/session/edit-overlaps?*',r=>r.fulfill({json:{overlaps:[],sessions:[{id:'2',label:'Codex',files:['test.js']}]}}));
   await p.route('**/api/session/impact?*',r=>r.fulfill({json:{git:true,refs:['test.spec.js'],files:['test.js'],check:[],regression:{checked:1,errors:[],skipped:0}}}));
   await p.goto(app.url+'/?t=fixture&open=t:2&tab=chat');
   await p.locator('#chatMsgsHost .msg.user').first().waitFor();
   await p.locator('#bar').waitFor();
   const prompt=p.locator('[data-chat-prompt]').first();
   await prompt.focus();
   if(width===390){
     await p.setViewportSize({width,height:480});
     await p.locator('html[data-short-viewport]').waitFor();
     const smart=await p.locator('#bar .smart-switch:not([data-unavailable])').count();
     await p.locator(smart?'#bar .session-head':'#bar').waitFor({state:'hidden'});
     if(smart)assert.equal(await p.locator('#bar .smart-switch').first().isVisible(),true);
   }
   await prompt.blur();
   if(width===390)await p.setViewportSize({width,height:820});
   await p.locator('#bar').waitFor();
   const rail=p.locator('.chat-q-rail');
   for(const k of ['Home','ArrowDown','Enter'])await rail.press(k);
   await p.locator('.msg.user.msg-jump-flash').filter({hasText:'중간 질문'}).waitFor();
   assert.ok(await rail.evaluate(e=>e.matches(':focus-visible')));
   const tools=p.locator('[data-chat-tools]:visible').first(),menu=p.locator('.more-menu');
   const item=name=>menu.getByRole('menuitem',{name,exact:true});
   if(width===390){
     await tools.tap();
     assert.deepEqual((await menu.getByRole('menuitem').allTextContents()).sort(),
       ['공용 LLM 위키','실행 설정','AI 협업','터미널 조작','더 보기'].sort());
     await item('AI 협업').tap();
     await menu.getByRole('menuitemcheckbox',{name:'AGY 검토'}).tap();
     assert.equal(await p.locator('[data-cooperate]').first().inputValue(),'agy');
     await tools.tap();
     await item('더 보기').tap();
     await item('뒤로 가기').tap();
     await item('터미널 조작').waitFor();
     await item('더 보기').tap();
   }else await tools.click();
   assert.equal(await menu.getByText(/집중 모드|채팅 미니맵/).count(),0);
   await item('프로젝트 상황과 영향').click();
   await p.getByText('test.js',{exact:true}).last().waitFor();
   await p.locator('[data-impact]').getByText(/test.spec.js/).waitFor();
   assert.equal(await p.locator('.drw-body').evaluate(e=>e.scrollWidth>e.clientWidth+1),false);
   assert.deepEqual(errors,[]);
   console.log('PASS chat navigation',width);
  }
 }finally{await browser.close();await app.close()}
})().catch(e=>{console.error(e);process.exitCode=1});

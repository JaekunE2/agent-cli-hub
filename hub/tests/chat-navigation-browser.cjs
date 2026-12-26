'use strict';
const assert=require('node:assert/strict');
const {chromium}=require('playwright');
(async()=>{
 const {app}=await require('./chat-session-fixture')();
 const browser=await chromium.launch({args:['--disable-gpu']});
 try{
  for(const width of [390,1366]){
   const p=await browser.newPage({viewport:{width,height:820}});
   p.setDefaultTimeout(10000);
   const errors=[];
   p.on('pageerror',e=>errors.push(e.message));
   await p.route('**/api/session/edit-overlaps?*',r=>r.fulfill({json:{overlaps:[],sessions:[{id:'2',label:'Codex',files:['test.js']}]}}));
   await p.route('**/api/session/impact?*',r=>r.fulfill({json:{git:true,refs:['test.spec.js'],files:['test.js'],check:[],regression:{checked:1,errors:[],skipped:0}}}));
   await p.goto(app.url+'/?t=fixture&open=t:2&tab=chat');
   await p.locator('#chatMsgsHost .msg.user').first().waitFor();
   const tools=async label=>{
     await p.locator('[data-chat-tools]').first().click();
     if(width===390){
       const menu=p.locator('.more-menu');
       assert.ok(await menu.getByRole('menuitem').count()<=4);
       await menu.getByText('더 보기',{exact:true}).click();
       if(label==='채팅 미니맵'){
         await menu.getByText('뒤로 가기',{exact:true}).click();
         await menu.getByText('터미널 조작',{exact:true}).waitFor();
         await menu.getByText('더 보기',{exact:true}).click();
       }
     }
     const menu=p.locator('.more-menu');
     await menu.getByRole('menuitem',{name:label,exact:true}).waitFor();
     assert.equal(await menu.getByText(/집중 모드/).count(),0);
     await menu.getByRole('menuitem',{name:label,exact:true}).click();
   };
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
   await tools('채팅 미니맵');
   await p.locator('.chat-map button').first().click();
   assert.equal(await p.locator('.msg.user:focus').count(),1);
   await tools('프로젝트 상황과 영향');
   await p.getByText('test.js',{exact:true}).last().waitFor();
   await p.locator('[data-impact]').getByText(/test.spec.js/).waitFor();
   assert.equal(await p.locator('.drw-body').evaluate(e=>e.scrollWidth>e.clientWidth+1),false);
   assert.deepEqual(errors,[]);
   console.log('PASS chat navigation',width);
  }
 }finally{await browser.close();await app.close()}
})().catch(e=>{console.error(e);process.exitCode=1});

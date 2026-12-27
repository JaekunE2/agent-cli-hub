'use strict';
const {chromium}=require('playwright');
const assert=require('node:assert/strict');

(async()=>{
  const term={id:'2',agent:'codex',exited:null,startedAt:1,sessionId:'aaaaaaaa-bbbb-cccc-dddd-000000000002'};
  const messages=[{role:'user',text:'작업 확인\n'.repeat(25)}];
  let feed;
  const app=await require('./browser-fixture')({list:()=>[],hidden:()=>new Set()},(u,req,res)=>{
    const data={
      '/api/overview':{terms:[term],consoles:[],live:[]},
      '/api/transcript':{messages,total:1,rev:1},
      '/api/term/read':{ok:true,startedAt:1,answerStream:true,turnActive:true,status:'busy',lines:['Running node demo.js']}
    }[u.pathname];
    if(data){res.end(JSON.stringify(data));return true;}
  });
  app.ws.on('connection',(ws,req)=>{
    if(new URL(req.url,app.url).searchParams.has('answer'))feed=ws;
  });
  const b=await chromium.launch({args:['--disable-gpu']});
  try{
    for(const width of [320,390,1366]){
      const p=await b.newPage({viewport:{width,height:750},isMobile:width<500,hasTouch:width<500});
      p.setDefaultTimeout(6500);
      await p.addInitScript(()=>{
        localStorage.setItem('ach-style','ascii');
        localStorage.setItem('ach.chatLiveScreen','1');
      });
      await p.goto(app.url+'/?t=fixture&open=t:2&tab=chat');
      const toggle=p.locator('[data-live-toggle]'), answer=p.locator('[data-answer-stream]');
      const log=p.locator('.chat-live-pre:not([data-answer-stream])');
      const change=()=>width<500 ? toggle.tap() : toggle.click();
      await toggle.waitFor();
      await p.waitForSelector('#hubSplash',{state:'detached'});
      assert.equal(await log.count(),0);
      await p.locator('[data-chat-prompt]:visible').first().fill('입력 테스트');
      assert.equal(await p.locator('.ax-fx').count(),0);
      feed.send(JSON.stringify({type:'answer',at:Date.now(),text:'실제 답변\n'.repeat(40)}));
      await answer.waitFor();
      const pos=()=>answer.evaluate(el=>el.scrollTop);
      await answer.evaluate(el=>{el.scrollTop=30;});
      assert.equal(await pos(),30);
      await change();
      await log.waitFor();
      assert(await answer.isVisible());
      assert.equal(await pos(),30);
      assert.match(await answer.innerText(),/실제 답변/);
      assert.match(await log.innerText(),/demo\.js/);
      await change();
      assert.equal(await log.count(),0);
      assert.equal(await pos(),30);
      assert(await answer.isVisible());
      assert.equal(await p.evaluate(()=>localStorage.getItem('ach.chatLiveScreen')),'1');
      assert.equal(await p.locator('.ax-fx').count(),0);
      console.log('Matrix chat OK',width);
    }
  }finally{await b.close();await app.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});

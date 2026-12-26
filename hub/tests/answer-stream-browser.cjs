'use strict';
const assert=require('node:assert/strict');
const {chromium}=require('playwright');
const {Terminal}=require('@xterm/headless');
const {subscribe}=require('../terminal-answer');
(async()=>{
  const term={id:'2',agent:'codex',exited:null,startedAt:1,sessionId:'aaaaaaaa-bbbb-cccc-dddd-000000000002'};
  let messages,busy,vt,opens=0,closes=0;
  const app=await require('./browser-fixture')({list:()=>[],hidden:()=>new Set()},(u,req,res)=>{
    const json=v=>{res.setHeader('Content-Type','application/json');res.end(JSON.stringify(v));return true};
    if(u.pathname==='/api/overview')return json({terms:[term],consoles:[],live:[]});
    if(u.pathname==='/api/transcript')return json({messages,total:messages.length,rev:messages.length});
    if(u.pathname==='/api/term/read')return json({ok:true,startedAt:1,answerStream:true,turnActive:busy,status:busy?'busy':'idle',lines:['Working']});
  });
  app.ws.on('connection',(ws,req)=>{
    const u=new URL(req.url,app.url);
    if(!u.searchParams.has('answer'))return;
    opens++;
    ws.once('close',()=>closes++);
    const t={...term,vt};subscribe({agentOf:()=>term.agent,terms:new Map([['2',t]]),readTerm:()=>{
      const b=vt.buffer.active;
      return Array.from({length:b.length},(_,i)=>b.getLine(i).translateToString(true));
    }},t,ws,u);
  });
  const browser=await chromium.launch({args:['--disable-gpu']});
  try{
    for(const width of [390,1200]){
      const page=await browser.newPage({viewport:{width,height:720}});
      page.setDefaultTimeout(6000);
      vt=new Terminal({allowProposedApi:true});busy=true;
      messages=[{role:'user',text:'질문'}];
      await page.goto(app.url+'/?t=fixture&open=t:2&tab=chat');
      await page.locator('.chat-live-pre').waitFor();
      vt.write('› 질문\r\n• 첫 문장');
      const answer=page.locator('[data-answer-stream]');
      await answer.waitFor();
      assert.equal(await answer.innerText(),'첫 문장');
      await answer.evaluate(e=>e.dataset.check='stable');
      vt.write(' 다음 문장');
      await answer.filter({hasText:'다음 문장'}).waitFor();
      assert.equal(await answer.getAttribute('data-check'),'stable');
      busy=false;messages.push({role:'assistant',text:'첫 문장 다음 문장',ts:new Date().toISOString(),codexTurnId:'end'});
      await page.locator('.chat-scroll').evaluate(el=>el._triggerPoll());
      await answer.waitFor({state:'detached'});
      assert.equal(await page.getByText('첫 문장 다음 문장',{exact:true}).count(),1);
      await page.close();vt.dispose();
    }
    assert.equal(opens,2);assert.equal(closes,opens);
    console.log('PASS streamed answer before completion, stable node, no duplicate, disconnected');
  }finally{await browser.close();await app.close()}
})().catch(e=>{console.error(e);process.exitCode=1});

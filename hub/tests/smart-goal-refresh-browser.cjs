'use strict';
const assert=require('node:assert/strict');
const {chromium}=require('playwright');
(async()=>{
  const app=await require('./browser-fixture')({list:()=>[],hidden:()=>new Set()});
  const browser=await chromium.launch({args:['--disable-gpu']});
  try{
    const p=await browser.newPage({viewport:{width:320,height:720},isMobile:true,hasTouch:true});
    const errors=[],id='aaaaaaaa-bbbb-cccc-dddd-000000000002';
    const start=Date.now()-180000;
    const row={agent:'codex',startedAt:start,requestId:'g',channel:'goal',history:[],status:'running',percent:null};
    const timings=[1,2,3].map(n=>({agent:'codex',channel:'terminal',startedAt:start-n*60000,endedAt:start}));
    const msg=(s,text='⚙ exec',role='assistant')=>({role,text,ts:new Date(start+s*1000).toISOString()});
    const messages=[msg(-4),msg(1,'⚙ exec','user'),msg(4),msg(9,'⚙ [설정 변경]'),msg(120)];
    p.setDefaultTimeout(5500);
    p.on('pageerror',e=>errors.push(e.message));
    p.on('console',m=>{if(m.type()==='error'&&/^\[ui\]/.test(m.text()))errors.push(m.text())});
    await p.addInitScript(()=>Object.assign(localStorage,{'ach-style':'sakuga','ach-theme':'light','ach-vfx':'vivid'}));
    const mock=(path,json)=>p.route('**/api/'+path+'*',r=>r.fulfill({json}));
    await mock('overview',{terms:[{id:'2',agent:'codex',sessionId:id,title:'Goal',exited:null},{id:'1',agent:'codex',title:'A',exited:null}],consoles:[],live:[]});
    await mock('chat-progress?',{key:id,available:true,enabled:true,currentId:'g',recent:[row],timings});
    await mock('chat-progress?termId=1',{available:true,enabled:true,currentId:'a',key:'a',
      recent:[{requestId:'a',percent:80,status:'running',startedAt:start,history:[]}]});
    await mock('term/read?',{ok:true,lines:[]});
    await mock('transcript?',{messages,total:messages.length,base:0});
    await p.goto(app.url+'/?open=t:2&tab=chat');
    const check=async()=>{
      await p.locator('.smart-meter[role=progressbar][aria-valuenow="50"]').waitFor();
      assert.equal(await p.locator('.smart-value').textContent(),'시간 추정 50%');
      assert.equal(await p.locator('.smart-tool-chart i span:visible').count(),2);
      assert.equal(await p.locator('.smart-tool-chart > span:last-child').textContent(),'총 2회');
      assert.deepEqual(errors,[]);
    };
    await check();
    const open=id=>p.evaluate(id=>select({kind:'term',id},'chat',true),id);
    await open('1');
    await p.locator('.smart-meter[aria-valuenow="80"]').waitFor();
    assert.equal(await p.locator('.smart-tool-chart:visible').count(),0);
    await open('2');
    await check();
    await p.reload();
    await check();
    await p.evaluate(()=>sessionRefresh.run());
    await check();
    await p.evaluate(()=>ChatProgress.disconnect());
    await check();
    assert.equal(await p.locator('.smart-eta').textContent(),'');
    row.steps={done:2,total:5};
    await p.evaluate(()=>ChatProgress.refresh());
    await p.evaluate(()=>ChatProgress.disconnect());
    await p.locator('.chat-progress-host[data-status=reconnecting] .smart-meter[aria-valuenow="40"]').waitFor();
    assert.equal(await p.locator('.smart-tool-chart i span:visible').count(),2);
    console.log('PASS goal progress, plan and chart survive refresh and reconnect');
  }finally{await browser.close();await app.close()}
})().catch(e=>{console.error(e);process.exitCode=1});

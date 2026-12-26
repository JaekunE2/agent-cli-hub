'use strict';
const assert=require('node:assert/strict');
const {chromium}=require('playwright');
const {goalEvent,goalTurn,goalActivity,goalRow}=require('../chat-progress-goal');
(async()=>{
  const {app}=await require('./chat-session-fixture')();
  const b=await chromium.launch({args:['--disable-gpu']});
  try{
    const p=await b.newPage({viewport:{width:320,height:740},isMobile:true,hasTouch:true});
    p.setDefaultTimeout(6000);
    const doc={id:'aaaaaaaa-bbbb-cccc-dddd-000000000002'};
    let t=Date.now()-100000;
    const ts=()=>new Date(t+=1000).toISOString();
    const emit=payload=>goalEvent(doc,{timestamp:ts(),payload});
    const state=status=>emit({type:'thread_goal_updated',goal:{status}});
    const turn=id=>{
      doc._codexTurn=id;
      goalTurn(doc,{ts:ts(),text:'<codex_internal_context source="goal">'});
      goalActivity(doc,{timestamp:ts()});
    };
    const host=p.locator('.chat-progress-host');
    const meter=host.locator('.smart-meter');
    const chart=host.locator('.smart-tool-chart');
    const check=async(status,label,value)=>{
      await p.evaluate(()=>ChatProgress.refresh());
      assert.equal(await host.getAttribute('data-status'),status);
      assert.equal(await host.locator('strong').textContent(),label);
      assert.equal(await host.locator('.smart-value').textContent(),value);
      assert.ok(await host.evaluate(el=>el.scrollWidth<=el.clientWidth+1));
    };
    await p.route('**/api/chat-progress?*',r=>{
      const row=goalRow(doc);
      return r.fulfill({json:{key:doc.id,currentId:row.requestId,enabled:true,available:true,recent:[row],updatedAt:t}});
    });
    state('active');
    turn('a');
    await p.goto(app.url+'/?open=t:2&tab=chat');
    await chart.waitFor();
    emit({type:'task_complete',turn_id:'a'});
    await check('continuing','다음 회차 대기','1회차');
    assert.ok(await chart.isVisible() && await meter.isHidden());
    await p.reload();
    await chart.waitFor();
    await check('continuing','다음 회차 대기','1회차');
    state('paused');
    await check('paused','목표 일시정지','1회차');
    assert.ok(await chart.isHidden());
    state('active');
    turn('b');
    await check('running','목표 작업 중','2회차');
    await p.setViewportSize({width:1280,height:800});
    state('complete');
    await check('done','작업 완료','100%');
    assert.equal(await meter.getAttribute('aria-valuenow'),'100');
    console.log('PASS SMART goal waiting, pause, resume, completion');
  }finally{await b.close();await app.close();}
})().catch(e=>{console.error(e);process.exitCode=1});

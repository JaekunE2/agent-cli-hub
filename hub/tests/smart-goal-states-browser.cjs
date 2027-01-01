'use strict';
const a=require('node:assert/strict'),fs=require('node:fs');
require('./phase-fixture.cjs')(dir=>require('../../scripts/native-history-data.cjs')(dir,true),
  async({open,data:{cli,id},post})=>{
    const sessionId=id(1);
    let t=Date.now()-100000;
    const emit=(payload,type='event_msg')=>fs.appendFileSync(cli,
      JSON.stringify({timestamp:new Date(t+=1000).toISOString(),type,payload})+'\n');
    const state=status=>emit({type:'thread_goal_updated',goal:{status,objective:'작업 완료'}});
    const turn=turn_id=>{
      emit({type:'task_started',turn_id});
      emit({type:'message',role:'user',content:[{type:'input_text',
        text:'<codex_internal_context source="goal">continue</codex_internal_context>'}]},'response_item');
      emit({type:'function_call',name:'check',arguments:'{}'},'response_item');
    };
    state('active');
    turn('a');
    a.equal((await post('chat-progress',{sessionId,enabled:true})).status,200);
    const p=await open(320,null,true);
    const show=()=>p.evaluate(id=>select({kind:'recent',id},'chat',true),sessionId);
    const host=p.locator('.chat-progress-host');
    const meter=host.locator('.smart-meter');
    const chart=host.locator('.smart-tool-chart');
    const check=async(status,label,value)=>{
      await p.evaluate(()=>ChatProgress.refresh());
      a.equal(await host.getAttribute('data-status'),status);
      a.equal(await host.locator('strong').textContent(),label);
      a.equal(await host.locator('.smart-value').textContent(),value);
      a.ok(await host.evaluate(el=>el.scrollWidth<=el.clientWidth+1));
    };
    await show();
    await chart.waitFor();
    await check('running','작업 진행률','1회차 · 도구 1회');
    emit({type:'task_complete',turn_id:'a'});
    await check('continuing','다음 회차 대기','1회차 · 도구 1회');
    a.ok(await chart.isVisible() && await meter.isHidden());
    await p.reload();
    await p.waitForFunction(()=>typeof booted!=='undefined'&&booted);
    await show();
    await chart.waitFor();
    await check('continuing','다음 회차 대기','1회차 · 도구 1회');
    a.ok(await chart.isVisible() && await meter.isHidden());
    await p.setViewportSize({width:390,height:800});
    state('paused');
    await check('paused','목표 일시정지','1회차 · 도구 1회');
    a.ok(await chart.isHidden() && await meter.isHidden());
    state('active');
    turn('b');
    await check('running','작업 진행률','2회차 · 도구 1회');
    a.ok(await chart.isVisible());
    a.equal(await meter.getAttribute('aria-valuenow'),null);
    await p.setViewportSize({width:1280,height:800});
    state('complete');
    await check('done','작업 완료','2회차 · 100%');
    a.ok(await meter.isVisible());
    a.equal(await meter.getAttribute('aria-valuenow'),'100');
    console.log('PASS Rust SMART goal activity, waiting, reload, pause, resume and completion');
}).catch(e=>{console.error(e);process.exitCode=1});

'use strict';
const a=require('node:assert/strict');
require('./phase-fixture.cjs')(dir=>require('../../scripts/native-history-data.cjs')(dir,true).id(1),
  async({open,data:id})=>{
    const record={agent:'gemini',sessionId:id,title:'리뷰 · 결제 개선',cwd:'D:/work',mtime:Date.now()};
    const p=await open(1240,async p=>{
      await p.addInitScript(()=>localStorage.setItem('ach-session-filter','live'));
      await p.route('**/api/overview*',r=>r.fulfill({json:{terms:[],consoles:[],live:[],activeApiChats:[record]}}));
      await p.route('**/api/recent*',r=>r.fulfill({json:{sessions:[record]}}));
    });
    await p.waitForFunction(()=>state.chatEventsOnline?.());
    const set=enabled=>p.evaluate(body=>api('/api/chat-progress',{method:'POST',body,requireOk:true}),{sessionId:id,enabled});
    const tip=p.locator('.session-hint'),meter=tip.locator('.smart-meter');
    const pct=n=>tip.locator('[aria-valuenow="'+n+'"]').waitFor();
    const label=t=>tip.getByText(t).waitFor();
    await p.locator('#side [data-key="recent:'+id+'"] .srow-open').hover();
    a.equal(await tip.locator(':scope > strong').textContent(),record.title);
    a.equal(await tip.locator('.hint-progress').isVisible(),false);
    await set(true);
    await label('다음 요청부터 적용');

    // Toggle events use the native stream. Feed controlled mid-turn GET snapshots.
    let data;
    await p.route('**/api/chat-progress?*',r=>data?r.fulfill({json:data}):r.fallback());
    const show=async(status,props={},requestId='first')=>{
      const row={requestId,status,history:[],startedAt:Date.now(),...props};
      data={key:id,available:true,enabled:true,currentId:requestId,recent:[row]};
      await p.evaluate(sessionId=>ChatProgress.refresh({sessionId}),id);
    };
    await show('running');
    await label('진행률 보고 대기');
    await show('running',{percent:0});await pct(0);
    await show('running',{percent:68,message:'분석 <img src=x>'});await pct(68);
    a.equal(await tip.locator('img').count(),0);
    await show('running',{percent:68,confirming:true});await label('응답 대기 중');await pct(68);
    await show('stopped',{percent:68});await label('작업 중단');await pct(68);
    await show('sending',{},'second');await label('요청 전송 중');
    a.equal(await meter.count(),0);
    await show('done',{percent:100},'second');await pct(100);
    data=null;
    await set(false);
    await tip.locator('.hint-progress').waitFor({state:'hidden'});
    a.equal(await meter.count(),0);
    await show('running',{activity:{plan:{done:2,total:5}}},'third');
    await pct(40);
    await p.evaluate(()=>ChatProgress.disconnect());
    await label('연결 복구 중');await pct(40);
    await p.keyboard.press('Escape');a.equal(await tip.count(),0);
    console.log('PASS Rust SMART toggle events, request states, plan, disconnect and Escape');
}).catch(e=>{console.error(e.name,e.message.split('?')[0].slice(0,125),
  e.stack?.match(/session-hint-progress-browser\.cjs:\d+/g));process.exitCode=1});

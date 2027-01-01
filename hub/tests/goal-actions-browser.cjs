'use strict';
const a=require('node:assert/strict'),fs=require('node:fs');
const run=require('./terminal-phase-fixture.cjs');
run('codex',async({cli,open,write,show,until,read})=>{
  let at=Date.now(), expected='';
  const objective='기본 기능과 새 작업의 동작 및 호환성 검증';
  const goal=(status,text=objective)=>{
    const payload=status?{type:'thread_goal_updated',goal:{status,objective:text}}:{type:'thread_goal_cleared'};
    fs.appendFileSync(cli,JSON.stringify({type:'event_msg',timestamp:new Date(at+=100).toISOString(),payload})+'\n');
    write('\x1b[2J\x1b[H• 완료\r\n›\r\n? for shortcuts · gpt-5.4 · 98% left');
  };
  for(const width of [1280,390]){
    goal('active');
    const page=await open(width);
    const sent=[];
    page.on('request',r=>{
      if(r.url().endsWith('/api/term/send')) {
        const b=r.postDataJSON();
        sent.push(b.nativeSlash && !b.clearDraft && !b.queueIfBusy && !!b.expectedSessionId);
      }
    });
    await show(page,'chat');
    const state=s=>page.locator('[data-goal-status="'+s+'"]').waitFor();
    const click=s=>page.click('[data-goal-action="'+s+'"]');
    const watch=async(cmd,status,next)=>{
      expected+='/goal '+cmd+'\r';
      try{await until(()=>read('keys')===expected)}
      catch(e){ console.log('expected',JSON.stringify(expected),'actual',JSON.stringify(read('keys').slice(0,150)));throw e }
      goal(status,next);
      if(status)await state(status==='complete'?'done':status);
    };
    const input=page.locator('[data-chat-prompt]:visible');
    await state('active');
    await input.fill('기존 초안');
    await require('./goal-local-action.cjs')(page);
    a.equal(await input.inputValue(),'기존 초안');
    a.equal(read('keys'),expected);
    a.deepEqual(sent,[]);
    await click('pause');await watch('pause','paused');
    await click('resume');await watch('resume','active');
    await click('edit');
    await page.fill('.goal-edit-input','새 작업');
    await page.keyboard.press('Enter');
    await watch('새 작업','active','새 작업');
    await page.locator('summary[data-goal-objective]').filter({hasText:'새 작업'}).waitFor();
    await click('clear');
    await page.click('[data-goal-confirm] .ghost');
    a.equal(read('keys'),expected);
    await click('clear');
    await page.click('[data-goal-confirm] .danger');
    await watch('clear',null);
    await page.locator('[data-session-goal]').waitFor({state:'hidden'});
    a.equal(await input.inputValue(),'기존 초안');
    a.deepEqual(sent,[true,true,true,true]);
    await page.evaluate(()=>select({kind:'home'}));
    console.log('PASS native Goal actions and draft retention',width);
  }
}).catch(e=>{console.error(e);process.exitCode=1});

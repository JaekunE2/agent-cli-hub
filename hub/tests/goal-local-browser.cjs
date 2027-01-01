'use strict';
const a=require('node:assert/strict'),fs=require('node:fs');
require('./terminal-phase-fixture.cjs')('codex',async({write,open,show,cli,overview,server,read})=>{
  let at=Date.now()-30000;
  function emit(payload,type='event_msg'){
    fs.appendFileSync(cli,JSON.stringify({timestamp:new Date(at+=100).toISOString(),type,payload})+'\n');
  }
  function goal(objective,status='active'){
    emit({type:'thread_goal_updated',goal:{objective,status,percent:42}});
    write('›\r\n? for shortcuts\r\n');
  }
  function turn(turn_id){
    emit({type:'task_started',turn_id});
    emit({type:'message',role:'user',content:'<codex_internal_context source="goal">continue</codex_internal_context>'},'response_item');
  }
  goal('첫 번째 목표');turn('a');emit({type:'task_complete',turn_id:'a'});turn('b');
  const p=await open(1280);
  const {sessionId}=await overview();
  await p.evaluate(sessionId=>api('/api/chat-progress',{method:'POST',body:{sessionId,enabled:true}}),sessionId);
  const row=async()=>(await (await server.api('chat-progress?sessionId='+sessionId)).json()).recent[0];
  const before=await row();
  a.equal(before.iteration,2);
  a.equal(before.status,'running');
  const source=fs.readFileSync(cli);
  await show(p,'chat');
  const bar=p.locator('[data-session-goal]:visible');
  const mark=bar.locator('[data-goal-action="complete"]');
  const badge=bar.locator('[data-goal-local]');
  await mark.click();
  await bar.getByRole('button',{name:'달성 기록'}).click();
  await badge.waitFor();
  await require('./goal-local-safety.cjs')(p,open,show);
  a.equal(await bar.locator('progress').evaluate(el=>el.value),42);
  a.deepEqual(await row(),before);
  a.deepEqual(fs.readFileSync(cli),source);
  await p.reload();
  await p.waitForFunction(()=>typeof booted!=='undefined'&&booted);
  await show(p,'chat');
  await badge.waitFor();
  goal('첫 번째 목표','paused');
  await p.locator('[data-goal-status="paused"]').waitFor();
  a.ok(await badge.isVisible());
  goal('두 번째 목표');turn('c');
  await bar.locator('summary',{hasText:'두 번째 목표'}).waitFor();
  a.ok(await badge.isHidden());
  a.equal((await row()).iteration,1);
  a.deepEqual((await row()).roundTimes,[]);
  await mark.click();
  goal('다음 목표');
  await bar.locator('summary',{hasText:'다음 목표'}).waitFor();
  a.ok(await bar.locator('[data-goal-confirm]').isHidden());
  await mark.click();
  await bar.getByRole('button',{name:'달성 기록'}).click();
  await badge.waitFor();
  goal('다음 목표','complete');
  await p.locator('[data-goal-status="done"]').waitFor();
  a.ok(await mark.isHidden()&&await badge.isHidden());
  goal('다음 목표');turn('d');
  await mark.waitFor();
  a.ok(await badge.isHidden());
  a.equal((await row()).iteration,1);
  a.equal(read('keys'),'');
  console.log('PASS Goal local persistence, no SMART or source mutation, replacement and stale confirmation');
}).catch(e=>{console.error(e);process.exitCode=1});

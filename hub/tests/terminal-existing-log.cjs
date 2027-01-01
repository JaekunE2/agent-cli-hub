'use strict';
const a=require('node:assert/strict');
require('./terminal-phase-fixture.cjs')('codex',async({open,show,write,read,overview,until})=>{
  const busy=label=>write('\x1b[2J\x1b[H› 작업 요청\r\n◦ Working (20s • esc to interrupt)\r\n진행 로그 '+label);
  busy('준비');
  await until(async()=>(await overview()).status==='busy');
  const before=await overview();
  a.ok(before.sessionId&&before.id&&before.startedAt);
  for(const width of [1280,390]){
    const p=await open(width);
    const token='화면-'+width;
    busy(token);
    await show(p,'chat');
    const toggle=p.locator('[data-live-toggle]'),log=p.locator('pre[aria-label="터미널 출력"]');
    const chat=p.locator('[data-chat-prompt]:visible').first();
    const opened=async label=>{
      await log.filter({hasText:label}).waitFor();
      a.equal(await toggle.getAttribute('aria-expanded'),'true');
    };
    const close=async()=>{
      await toggle.click();
      await log.waitFor({state:'detached'});
      await p.waitForSelector('[data-live-toggle][aria-expanded=false]');
    };
    await opened(token);
    const value='채팅 초안 '+width;
    await chat.fill(value);
    await close();
    a.equal(await chat.inputValue(),value);
    busy('새 출력-'+width);
    await toggle.click();
    await opened('새 출력-'+width);
    await close();
    await p.evaluate(()=>select({kind:'home'}));
    await show(p,'chat');
    await p.locator('[data-live-toggle][aria-expanded=false]').waitFor();
    a.equal(await chat.inputValue(),value);
    await toggle.click();
    await opened('새 출력-'+width);
    const panel=tab=>p.locator('#bar [data-dock-toggle='+tab+']');
    await panel('term').click();
    const input=p.locator('#tin');
    if(!await input.isVisible())await p.click('#tDockToggle');
    await input.fill('터미널 '+width);
    const back=()=>panel(width===390?'chat':'term').click();
    await back();
    await chat.waitFor();
    a.equal(await chat.inputValue(),value);
    await panel('term').click();
    a.equal(await input.inputValue(),'터미널 '+width);
    await back();
    await opened('새 출력-'+width);
    const t=await overview();
    for(const key of ['id','pid','sessionId','startedAt'])a.equal(t[key],before[key]);
    a.equal(read('keys'),'');
    a.equal(await p.evaluate(()=>document.documentElement.scrollWidth-innerWidth),0);
    console.log('PASS live preview, reopen, separate drafts, unchanged PTY',width);
  }
}).catch(e=>{console.error(e);process.exitCode=1});

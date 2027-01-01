'use strict';
const a=require('node:assert/strict');
require('./terminal-phase-fixture.cjs')('codex',async({open,show,write,read,overview,until})=>{
  const busy=label=>write('\x1b[2J\x1b[H› 작업 요청\r\n◦ Working (20s • esc to interrupt)\r\n• '+label);
  busy('준비');
  await until(async()=>(await overview()).status==='busy');
  for(const matrix of [false,true])for(const width of [1280,390]){
    const p=await open(width,matrix?x=>x.addInitScript(()=>localStorage.setItem('ach-theme','matrix')):null);
    const token='응답-'+width+'-'+matrix;
    busy(token);
    await show(p,'chat');
    const toggle=p.locator('[data-live-toggle]'),log=p.locator('pre[aria-label="터미널 출력"]');
    const chat=p.locator('[data-chat-prompt]:visible').first();
    const answer=p.locator('[data-answer-stream]');
    await answer.filter({hasText:token}).waitFor();
    a.equal(await toggle.getAttribute('aria-expanded'),String(!matrix));
    a.equal(await log.isVisible(),false);
    const value='입력 초안 '+width;
    await chat.fill(value);
    await toggle.click();
    await p.locator('[data-live-toggle][aria-expanded='+matrix+']').waitFor();
    a.equal(await log.isVisible(),matrix);
    a.equal(await answer.isVisible(),matrix);
    busy(token+'-계속');
    if(matrix)await log.filter({hasText:token+'-계속'}).waitFor();
    await toggle.click();
    await p.locator('[data-live-toggle][aria-expanded='+(!matrix)+']').waitFor();
    await answer.filter({hasText:token+'-계속'}).waitFor();
    a.equal(await log.isVisible(),false);
    a.equal(await chat.inputValue(),value);
    a.equal(read('keys'),'');
    a.equal(await p.evaluate(()=>document.documentElement.scrollWidth-innerWidth),0);
    console.log('PASS reply visibility, toggle, retained draft',matrix?'matrix':'default',width);
  }
}).catch(e=>{console.error(e);process.exitCode=1});

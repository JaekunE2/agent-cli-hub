'use strict';
const a=require('node:assert/strict');
require('./terminal-phase-fixture.cjs')('codex',async({open,show,read,until,write})=>{
  write('\x1b[2J\x1b[H─ Worked for 10s ─\r\n• 완료\r\n› Ask anything\r\n? for shortcuts');
  for(const width of [1280,390]){
    const p=await open(width);
    await show(p,'chat');
    const draft=p.locator('[data-chat-prompt]:visible');
    await draft.fill('기존 초안');
    const controls=async()=>{
      await p.locator('[data-chat-tools]:visible').first().click();
      await p.locator('.more-menu').getByText('터미널 조작',{exact:true}).click();
      await p.locator('[data-terminal-key="enter"]:enabled').waitFor();
    };
    await controls();
    await p.keyboard.press('Tab');
    a.ok(await p.evaluate(()=>!!document.activeElement.closest('.drw-panel')&&document.activeElement.matches(':focus-visible')));
    await p.keyboard.press('Escape');
    await p.locator('[data-terminal-key="enter"]').waitFor({state:'detached'});
    await controls();
    await p.locator('[data-terminal-key="enter"]').press('Enter');
    await p.getByText('터미널에 키를 전달했습니다.').waitFor();
    const keys=width===1280?'\r':'\r\r';
    await until(()=>read('keys')===keys);
    await p.locator('[data-terminal-trace]').press('Enter');
    const list=p.locator('[data-delivery-steps]');
    await list.getByText(/터미널 입력 전달/).first().waitFor();
    a.doesNotMatch(await list.innerText(),/기존 초안/);
    a.equal(await p.evaluate(()=>document.documentElement.scrollWidth-innerWidth),0);
    await p.locator('[data-trace-quote]').press('Enter');
    await p.waitForFunction(()=>document.querySelector('[data-chat-prompt]').value.includes('터미널 입력 전달'));
    a.ok((await draft.inputValue()).startsWith('기존 초안\n\n[터미널 전송 기록]'));
    a.equal(read('keys'),keys);
    await p.evaluate(()=>select({kind:'home'}));
    console.log('PASS terminal keys, scoped Rust trace and stage without resending',width);
  }
}).catch(e=>{console.error(e);process.exitCode=1});

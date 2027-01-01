'use strict';
const a=require('node:assert/strict');
const run=require('./terminal-phase-fixture.cjs');
const question=['? 사내 PC에 공유할 화면이...','• 전체 화면 공유','• 특정 창만 공유','• 공유하지 않음'];
const goal=['Replace goal?','› 1. Replace goal','  2. Keep current goal','enter select · esc back','›','? for shortcuts · gpt-5.4 high · 75% left'];
run('codex',async({open,write,overview,show,until,read})=>{
  for(const width of [1280,390]){
    const p=await open(width);
    const send=rows=>write('\x1b[2J\x1b[H'+rows.join('\r\n'));
    send(question);
    await until(async()=>(await overview()).responseKind==='selection');
    await show(p,'chat');
    const card=p.locator('[data-prompt-card]:visible');
    const verify=async(title,labels)=>{
      await card.locator('.chat-prompt-q').filter({hasText:title}).waitFor();
      a.deepEqual(await card.locator('.chat-prompt-lbl').allTextContents(),labels);
      const bounds=await card.boundingBox();
      a.ok(bounds.x>=0&&bounds.x+bounds.width<=width+1);
      a.equal(await p.evaluate(()=>document.documentElement.scrollWidth-innerWidth),0);
    };
    await verify(question[0],question.slice(1).map(s=>s.slice(2)));
    send(goal);
    await verify('Replace goal?',['Replace goal','Keep current goal']);
    send(['─ Worked for 30s ─','• 완료','›','? for shortcuts']);
    await card.waitFor({state:'detached'});
    a.equal(await p.evaluate(lines=>activeChatPrompt({ok:true,inputLines:lines},null,'codex'),goal),null);
    a.equal(read('keys'),'');
    await p.evaluate(()=>select({kind:'home'}));
    console.log('PASS Korean question 3 choices, Goal above footer, stale dismissed',width);
  }
}).catch(e=>{console.error(e);process.exitCode=1});

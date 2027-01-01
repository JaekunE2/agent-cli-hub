'use strict';
const a=require('node:assert/strict'),fs=require('node:fs');
const run=require('./terminal-phase-fixture.cjs');
const objective='알림이 겹칠 때 최근 확인 시각을 복원합니다. '.repeat(16);
run('codex',async({open,show,write,read,cli})=>{
  const payload={type:'thread_goal_updated',goal:{status:'active',percent:42,objective}};
  fs.appendFileSync(cli,JSON.stringify({type:'event_msg',timestamp:new Date().toISOString(),payload})+'\n');
  write('›\r\n? for shortcuts\r\n');
  for(const width of [1280,390]){
    const p=await open(width),mobile=width===390;
    const press=e=>mobile?e.tap():e.click();
    const key=k=>p.keyboard.press(k);
    const loc=s=>p.locator(s+':visible');
    const focused=()=>p.evaluate(()=>{
      const el=document.activeElement,b=el.getBoundingClientRect();
      return el.matches(':focus-visible')&&getComputedStyle(el).outlineStyle!=='none'&&
        el.contains(document.elementFromPoint(b.x+b.width/2,b.y+b.height/2));
    });
    await p.emulateMedia({reducedMotion:'reduce'});
    await p.locator('#hubSplash').waitFor({state:'detached'});
    await show(p,'chat');
    const input=loc('[data-chat-prompt]');
    await input.fill('작성 중');
    for(const sel of ['[data-chat-tools]','.chat-reply-in .filebtn']){
      const trigger=loc(sel);
      await trigger.press('Enter');
      const buttons=loc('.more-menu .mm-item:enabled');
      await buttons.first().waitFor();
      await key('Home');await key('ArrowDown');
      a.ok(await buttons.nth(1).evaluate(e=>e.matches(':focus-visible')));
      await key('Escape');
      a.ok(await focused());
    }
    await loc('.goal-bar summary').press('Enter');
    if(mobile)await p.setViewportSize({width,height:450});
    await loc('[data-goal-action=edit]').press('Enter');
    await loc('.goal-edit-input').fill('수정 초안');
    a.ok(await p.locator('.chat-scroll').evaluate(e=>e.clientHeight>=60));
    a.ok(await input.evaluate(e=>e.getBoundingClientRect().bottom<=innerHeight));
    await key('Escape');
    a.ok(await focused());
    if(mobile)await p.setViewportSize({width,height:850});
    await loc('.goal-bar summary').press('Enter');
    a.equal(await input.inputValue(),'작성 중');
    await require('./astra-chat-panels.cjs')(p,press);
    a.equal(read('keys'),'');
    console.log('PASS chat, Goal, dock, structured',width);
  }
}).catch(e=>{console.error(e);process.exitCode=1});

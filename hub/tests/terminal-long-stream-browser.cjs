'use strict';
const fs=require('node:fs'),a=require('node:assert/strict');
const wait=require('node:timers/promises').setTimeout;
require('./terminal-phase-fixture.cjs')('codex',async({open,show,write,cli,overview,until})=>{
  function emit(role,text){
    fs.appendFileSync(cli,JSON.stringify({type:'response_item',timestamp:new Date().toISOString(),payload:{
      type:'message',role,content:[{type:role==='user'?'input_text':'output_text',text}]}})+'\n');
  }
  for(let i=0;i<20;i++){emit('user','질문 '+i);emit('assistant','이전 답변 '+i)}
  const question='계속 진행하는 중입니다',answer='최종 답변 자동 표시 확인';
  emit('user',question);
  const busy=n=>write('\x1b[2J\x1b[H› '+question+'\r\n◦ Working ('+n+'s • esc to interrupt)\r\n• 답변 작성 '+n);
  busy(0);
  await until(async()=>(await overview()).status==='busy');
  const pages=await Promise.all([1280,390,1280].map(width=>open(width)));
  for(const page of pages){
    await show(page,'chat');
    await page.locator('.chat-scroll .msg').filter({hasText:question}).first().waitFor();
  }
  const boxes=pages.map(p=>p.locator('.chat-scroll'));
  const sample=async phase=>{
    const pos=await Promise.all(boxes.map(box=>box.evaluate(e=>[e.scrollTop,e.scrollHeight-e.clientHeight-e.scrollTop])));
    console.log(phase,'[top,gap] 1280/390/reader',pos);
    a.ok(Math.abs(pos[2][0]-400)<3);
    if(phase==='settled')for(const [,gap] of pos.slice(0,2))a.ok(Math.abs(gap)<=8);
    return pos[2][0];
  };
  pages.pop();
  await boxes[2].evaluate(el=>{el.scrollTop=400});
  await wait(300);
  const anchor=await sample('start');
  for(let i=1;i<=30;i++){
    busy(i);
    await wait(1000);
    a.equal((await overview()).status,'busy');
    if(i!==3&&i!==26)continue;
    await sample(i+'s');
    for(const page of pages){
      await page.locator('[data-answer-stream]:visible').filter({hasText:'답변 작성 '+i}).waitFor();
      a.ok(await page.locator('.chat-working-pill:visible').isVisible());
    }
  }
  write('\x1b[2J\x1b[H─ Worked for 30s ─\r\n• '+answer+'\r\n›\r\n? for shortcuts');
  emit('assistant',answer);
  await until(async()=>(await overview()).status==='idle');
  for(const page of pages){
    const box=page.locator('.chat-scroll');
    const last=box.locator('.msg:not(.msg-live)').filter({hasText:answer});
    await last.waitFor();
    await box.locator('.msg-live').filter({hasText:answer}).waitFor({state:'detached'});
    const b=await last.boundingBox(),view=await box.boundingBox();
    const q=await box.locator('.msg:not(.msg-live)').filter({hasText:question}).last().boundingBox();
    a.ok(q.y<b.y&&b.y>=view.y&&b.y<view.y+view.height);
    a.equal(await box.locator('.msg').filter({hasText:answer}).count(),1);
    console.log('PASS 30s busy to idle, one answer',page.viewportSize().width);
  }
  a.ok(Math.abs(await sample('idle')-anchor)<3);
  await wait(2000);
  await sample('settled');
  for(const page of pages)a.equal(await page.locator('.chat-working-pill:visible').count(),0);
}).catch(e=>{console.error(e);process.exitCode=1});

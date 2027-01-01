'use strict';
const a=require('node:assert/strict'),mockSR=require('./voice-phase-mock.cjs');
require('./terminal-phase-fixture.cjs')('codex',async({open,term,show,write,read,meta,until})=>{
  const idle=n=>write('\x1b[2J\x1b[H─ Worked for 3s ─\r\n• '+n+' ready\r\n› Ask anything\r\n? for shortcuts');
  idle(0);
  let offset=0;
  for(const width of [1280,390]){
    const p=await open(width,page=>page.addInitScript(mockSR));
    await show(p,'chat');
    const mic=p.locator('[data-chat-mic]');
    await mic.waitFor({state:'attached'});
    if(await mic.isVisible())await mic.click();
    else{
      await p.locator('[data-chat-tools]').click();
      await p.getByText('음성 입력 시작',{exact:true}).click();
    }
    const text='모의 음성 '+width;
    await p.waitForFunction(()=>voice.instances.length===1);
    await p.evaluate(text=>voice.instances[0].finish(text),text);
    await until(()=>read('keys').slice(offset).endsWith('\x1b[201~\r'));
    const packet=read('keys').slice(offset);
    a.equal(packet,'\x15\x1b[200~'+text+'\x1b[201~\r');
    offset+=packet.length;
    await p.waitForFunction(()=>window.__hubVoiceAutoReturn?.sending===false);
    a.equal(await p.evaluate(()=>voice.instances.length),1);
    idle(width);
    await meta({turnEndedAt:Date.now()});
    await p.evaluate(async id=>{
      await refreshOverview();
      const t=state.terms.find(t=>t.id===id);
      window.dispatchEvent(new CustomEvent('hub:turn-done',{detail:{key:'term:'+id,sessionId:t.sessionId,nextState:'idle'}}));
    },term.id);
    await p.waitForFunction(()=>voice.instances.length===2);
    await p.keyboard.press('Escape');
    a.equal(read('keys').length,offset);
    console.log('PASS',width,'mock speech through real send, one PTY input, return after completion');
  }
}).catch(e=>{console.error(e);process.exitCode=1});

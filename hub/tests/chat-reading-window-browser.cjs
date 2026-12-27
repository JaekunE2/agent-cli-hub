'use strict';
const assert=require('node:assert/strict');
const {chromium}=require('playwright');
(async()=>{
  const {app,data}=await require('./chat-session-fixture')();
  data.messages.splice(0,Infinity,...Array.from({length:120},(_,i)=>({
    role:i%3?'assistant':'user',text:'메시지 '+i+'\n- **내용**과 추가 설명입니다.'.repeat((i*5)%14+1)
  })));
  const b=await chromium.launch({args:['--disable-gpu']});
  try{
    for(const [width,short] of [[390,false],[1280,false],[390,true],[1280,true]]){
      if(short) data.messages.forEach((m,i)=>{m.text='메시지 '+i+'\n- **내용**과 추가 설명입니다.';});
      const p=await b.newPage({viewport:{width,height:short?1000:800},hasTouch:width===390});
      p.setDefaultTimeout(5000);
      await p.addInitScript(()=>{window.HUB_RELAY=true;localStorage.setItem('ach-style','sakuga');});
      await p.goto(app.url+'/?open=t:2&tab=chat');
      const open=id=>p.evaluate(id=>select({kind:'term',id},'chat'),id);
      const offset=row=>row.getBoundingClientRect().top-row.closest('.chat-scroll').getBoundingClientRect().top;
      await p.locator('[data-gi="119"]').waitFor();
      for (const n of short?[29,65,99]:[44,72,106]){
        const row=p.locator('[data-gi="'+n+'"]');
        await row.evaluate(el=>el.scrollIntoView({block:'start'}));
        await row.locator('.msg-body,.msg-bubble').first().waitFor();
        await p.waitForTimeout(200);
        await row.evaluate(el=>{el.scrollIntoView({block:'start'});el.closest('.chat-scroll').scrollTop+=27;});
        await p.waitForTimeout(150);
        const top=await row.evaluate(offset);
        await open('1');
        await p.getByText('other',{exact:true}).waitFor();
        await open('2');
        await row.locator('.msg-bubble').waitFor({state:'attached'});
        await p.waitForTimeout(450);
        const delta=Math.abs(await row.evaluate(offset)-top);
        assert.ok(delta<2, JSON.stringify({width,n,top,delta}));
        const visible=await p.locator('#chatMsgsHost > .msg').evaluateAll(rows=>
          rows.filter(r=>!r.hasAttribute('data-parked')&&getComputedStyle(r).contentVisibility==='visible').length);
        assert.ok(visible<=19, 'Only the anchor window and last two messages need full layout');
        console.log('PASS',width,n,'offset error',delta);
      }
    }
  }finally{await b.close();await app.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});

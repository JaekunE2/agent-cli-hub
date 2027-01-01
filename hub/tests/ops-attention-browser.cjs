'use strict';
const assert=require('node:assert/strict');
const fixture=require('./browser-fixture');
const {chromium}=require(process.env.HUB_PLAYWRIGHT||'playwright');
(async()=>{
  const writes=[],dialogs=[],errors=[];
  const pending=Promise.withResolvers();
  const terms=Array.from({length:30},(_,i)=>({id:String(i+1),startedAt:i+50,agent:'codex',exited:null,
    title:'검증 세션 '+(i+1),cwd:'D:\\demo',responseKind:i===0?'approval':''}));
  const app=await fixture({list:()=>[],hidden:()=>new Set()},async(url,req,res)=>{
    const reply=data=>{res.writeHead(200,{'Content-Type':'application/json'});res.end(JSON.stringify(data));return true;};
    if(url.pathname==='/api/overview')return reply({terms,consoles:[],live:[],consolesOff:true});
    if(url.pathname==='/api/term/read'){
      const id=url.searchParams.get('id');
      return reply({ok:true,id,startedAt:terms[Number(id)-1].startedAt,lines:['응답 '+id]});
    }
    if(url.pathname==='/api/webhooks')return reply({webhooks:{configured:{slack:true,discord:true},testByChannel:true,revision:'rev'}});
    if(['/api/webhooks/test','/api/term/send'].includes(url.pathname)){
      let raw='';for await(const chunk of req)raw+=chunk;
      writes.push(JSON.parse(raw));
      if(url.pathname==='/api/term/send')await pending.promise;
      return reply(url.pathname.endsWith('/test')?{ok:true,tests:{slack:{ok:true,at:Date.now(),status:200}}}:{ok:false,delivery:'unconfirmed'});
    }
    return false;
  });
  const browser=await chromium.launch({args:['--disable-gpu']});
  try{
    const p=await browser.newPage({serviceWorkers:'block',viewport:{width:320,height:670}});
    p.setDefaultTimeout(4500);
    p.on('pageerror',e=>errors.push(e.message));
    p.on('console',m=>{ if(m.type()==='error') errors.push(m.text()); });
    await p.goto(app.url+'/?t=fixture');
    await p.waitForFunction(()=>booted&&state.terms.length===30);
    await p.evaluate(()=>{
      for(const id of [2,3])chatSendRecovery.set('term:'+id,{text:'입력 보존',typed:'입력 보존',attachments:[],sentAt:Date.now(),error:'오류',uncertain:id===3});
      HUB_OPS.openEventInbox();
    });
    await p.click('[data-ib-ack-all]');
    dialogs.push(await p.locator('.hub-confirm-text p').textContent());
    await p.click('.hub-confirm [value=ok]');
    assert.equal(await p.locator('[data-ib-ack]').count(),0);
    assert.equal(await p.locator('[data-ib-open]').count(),2);
    assert.equal(await p.evaluate(()=>chatSendRecovery.size),2);
    await p.click('[data-ib-webhooks]');
    await p.click('[data-wh-channel=slack] summary');
    const field=p.locator('[data-wh-in=slack]');
    assert.equal(await field.getAttribute('type'),'password');
    await field.fill('temporary');
    assert(await p.isDisabled('[data-wh-test=slack]'));
    await field.fill('');
    await p.click('[data-wh-test=slack]');
    dialogs.push(await p.locator('.hub-confirm-text p').textContent());
    await p.click('.hub-confirm [value=ok]');
    await p.getByText('테스트 알림을 발송했습니다.').waitFor();
    assert.match(dialogs.at(-1),/Slack.*\n\nAgent CLI Hub/);
    assert.deepEqual(writes,[{channel:'slack',revision:'rev'}]);
    await p.keyboard.press('Escape');
    await p.evaluate(()=>openCompareDrawer());
    assert.equal(await p.locator('[data-cmp-term]').count(),30);
    const output=p.locator('[data-cmp-grid] pre');
    assert.deepEqual(await output.allTextContents(),['응답 1','응답 2']);
    await p.uncheck('[data-cmp-term="1"]');
    assert.deepEqual(await output.allTextContents(),['응답 2']);
    await p.uncheck('[data-cmp-term="2"]');
    const send=p.locator('[data-cmp-send]');
    await send.click();
    await p.getByText('세션을 1개 이상 선택하세요.').waitFor();
    await p.check('[data-cmp-term="30"]');
    await output.filter({hasText:'응답 30'}).waitFor();
    await send.click();
    assert(await p.locator('[data-cmp-prompt]').evaluate(el=>el===document.activeElement));
    assert.equal(writes.length,1);
    await p.fill('[data-cmp-prompt]','검증');
    await send.click();
    assert(await send.isDisabled());
    assert(await p.isDisabled('[data-cmp-term="30"]'));
    pending.resolve();
    await p.locator('[data-cmp-note]').filter({hasText:'전달 미확정'}).waitFor();
    await send.click();
    await p.getByText(/이미 요청한 내용/).waitFor();
    assert.equal(writes.length,2);
    assert.equal(writes[1].id,'30');
    assert.equal(writes[1].expectedStartedAt,79);
    assert.equal(writes[1].text,'검증');
    assert.equal(await p.inputValue('[data-cmp-prompt]'),'검증');
    assert.deepEqual(errors,[]);
    console.log('PASS mixed notifications, channel tests and 30-session comparison');
  }finally{pending.resolve();await browser.close();await app.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});

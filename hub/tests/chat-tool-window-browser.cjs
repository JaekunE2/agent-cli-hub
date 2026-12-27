'use strict';
const assert=require('node:assert/strict');
const {chromium}=require(process.env.HUB_PLAYWRIGHT||'playwright');
(async()=>{
  const {app,data}=await require('./chat-session-fixture')();
  const b=await chromium.launch({args:['--disable-gpu']});
  try{
    const p=await b.newPage({viewport:{width:390,height:800},isMobile:true,hasTouch:true});
    p.setDefaultTimeout(4500);
    const tool=i=>({role:'assistant',text:'⚙ exec item-'+i});
    const rows=data.messages;
    rows.splice(0,Infinity,{role:'user',text:'go'},...Array.from({length:140},(_,i)=>tool(i)));
    await p.goto(app.url+'/?open=t:2&tab=chat');
    const group=p.locator('details.toolgrp'),body=group.locator('.toolgrp-body');
    await group.locator('summary').click();
    const lines=()=>body.evaluate(el=>[...el.children].map(n=>n.textContent));
    await body.evaluate(el=>{el.focus({preventScroll:true});el.scrollTop=180});
    const top=()=>body.evaluate(el=>{
      const row=[...el.children].find(n=>n.textContent.endsWith('item-35'));
      return row.getBoundingClientRect().top-el.getBoundingClientRect().top;
    });
    const before=await top();
    rows.push(tool(140));
    data.rev++;
    await p.evaluate(()=>document.querySelector('.chat-scroll')._triggerPoll());
    assert.ok(Math.abs(await top()-before)<1);
    assert.ok(await body.evaluate(el=>el===document.activeElement && el.parentElement.open));
    assert.deepEqual(await lines(),rows.slice(-120).map(m=>m.text));

    // Fetching the clipped prefix must not replace or displace the tools being read.
    await body.evaluate(el=>{window.keptTool=el.children[14]});
    const anchor=await top();
    await p.locator('[data-load-older]').evaluate(el=>el.click());
    await p.waitForFunction(()=>document.querySelector('.toolgrp-body')?.children.length===141);
    assert.ok(Math.abs(await top()-anchor)<1);
    assert.ok(await body.evaluate(el=>window.keptTool.isConnected && el===document.activeElement));
    assert.deepEqual(await lines(),rows.slice(1).map(m=>m.text));

    // A restored reply can split a previously merged group. Never reuse one key twice.
    await p.reload();
    await group.locator('summary').click();
    rows[42]={role:'assistant',text:'answer'};
    data.rev++;
    await p.evaluate(()=>document.querySelector('.chat-scroll')._triggerPoll());
    const ids=await group.evaluateAll(all=>all.map(e=>e.dataset.tgKey));
    assert.equal(new Set(ids).size,2);
    assert.deepEqual(await body.evaluateAll(all=>all.map(el=>el.children.length)),[20,99]);
    assert.equal(await p.locator('.msg.assistant[data-gi]').getAttribute('data-gi'),'42');
    console.log('PASS scroll anchor, focus and tool window split');
  }finally{await b.close();await app.close()}
})().catch(e=>{console.error(e);process.exitCode=1});

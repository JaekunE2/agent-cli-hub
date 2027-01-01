'use strict';
const assert=require('node:assert/strict');
const {chromium}=require(process.env.HUB_PLAYWRIGHT||'playwright');
(async()=>{
  const {app,data}=await require('./chat-session-fixture')();
  const b=await chromium.launch({args:['--disable-gpu']});
  try{for(const width of [390,1280])await verify(width)}
  finally{await b.close();await app.close()}

  async function verify(width){
    const p=await b.newPage({viewport:{width,height:800},isMobile:width<500,hasTouch:width<500,serviceWorkers:'block'});
    const errors=[];
    p.on('pageerror',e=>errors.push(e.message));
    p.on('console',m=>{if(m.type()==='error')errors.push(m.text())});
    p.setDefaultTimeout(4500);
    const tool=i=>({role:'assistant',text:'⚙ exec item-'+i});
    const rows=data.messages;
    rows.splice(0,Infinity,{role:'user',text:'go'},...Array.from({length:140},(_,i)=>tool(i)));
    await p.goto(app.url+'/?open=t:2&tab=chat');
    const group=p.locator('details.toolgrp'),body=group.locator('.toolgrp-body');
    await group.locator('summary').click();
    const lines=()=>body.evaluate(el=>[...el.children].map(n=>n.textContent));
    assert.deepEqual(await lines(),rows.slice(-120).map(m=>m.text));
    await body.evaluate(el=>{el.focus({preventScroll:true});el.scrollTop=180});
    const top=()=>body.evaluate(el=>{
      const row=[...el.children].find(n=>n.textContent.endsWith('item-35'));
      return row.getBoundingClientRect().top-el.getBoundingClientRect().top;
    });
    const before=await top();
    const refresh=async()=>{
      data.rev++;
      await p.evaluate(()=>document.querySelector('.chat-scroll')._triggerPoll());
    };
    rows.push(tool(140));
    await refresh();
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
    const line=body.getByText(tool(70).text,{exact:true});
    const beforeEdit=await line.evaluate(row=>{
      const el=row.parentElement;
      window.keptTool=row;
      el.focus({preventScroll:true});
      el.scrollTop+=row.getBoundingClientRect().top-el.getBoundingClientRect().top-64;
      return {key:el.parentElement.dataset.tgKey,y:row.getBoundingClientRect().top-el.getBoundingClientRect().top};
    });
    const reading=async(focus='body')=>{
      const state=await line.evaluate((row,focus)=>{
        const el=row.parentElement;
        return {y:row.getBoundingClientRect().top-el.getBoundingClientRect().top,
          key:el.parentElement.dataset.tgKey,open:el.parentElement.open,same:row===window.keptTool,
          focused:(focus==='body'?el:el.previousElementSibling)===document.activeElement};
      },focus);
      assert.ok(Math.abs(state.y-beforeEdit.y)<1,JSON.stringify({width,beforeEdit,state}));
      assert.ok(state.same && state.focused && state.open);
      assert.equal(state.key,beforeEdit.key);
    };
    rows[31]={...rows[31],text:rows[31].text+'\nupdated'.repeat(20)};
    await refresh();
    await reading();
    rows[42]={role:'assistant',text:'answer'};
    await refresh();
    await reading();
    const ids=await group.evaluateAll(all=>all.map(e=>e.dataset.tgKey));
    assert.equal(new Set(ids).size,2);
    assert.deepEqual(await body.evaluateAll(all=>all.map(el=>el.children.length)),[20,99]);
    assert.equal(await p.locator('.msg.assistant[data-gi]').getAttribute('data-gi'),'42');
    assert.deepEqual(await body.evaluateAll(all=>all.flatMap(el=>[...el.children].map(row=>row.textContent))),
      rows.slice(-120).filter(m=>m.text!=='answer').map(m=>m.text));
    const summary=group.nth(1).locator('summary');
    await summary.focus();
    rows[110]={role:'assistant',text:'later'};
    await refresh();
    await reading('summary');
    assert.equal(await group.count(),3);
    assert.equal(await group.evaluateAll(all=>new Set(all.map(g=>g.dataset.tgKey)).size),3);
    assert.equal(await p.locator('details.toolgrp[open]').count(),1);
    await summary.press('Enter');
    assert.equal(await p.locator('details.toolgrp[open]').count(),0);
    assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
    assert.deepEqual(errors,[]);
    console.log('PASS scroll anchor, focus and tool window split',width);
    await p.close();
  }
})().catch(e=>{console.error(e);process.exitCode=1});

'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');

require('./phase-fixture.cjs')(()=>{}, fixture=>require('./w1-visual-pty.cjs')(fixture, async spawn=>{
  const {open,server,dir}=fixture;
  const key=fs.readFileSync(dir+'/.token','utf8');
  const terms=[];
  for(const title of ['Waiting','Attention','Done'])terms.push(await spawn({agent:'codex',title}));
  const [first,attention,third]=terms.map(t=>t.id);
  const update=async(id,meta)=>{
    const r=await fetch('http://127.0.0.1:'+server.id.ptyPort+'/meta',{
      method:'POST',headers:{'x-token':key},body:JSON.stringify({id,meta})});
    assert.equal(r.status,200);
  };
  for (const width of [320, 1200]) {
    // Use explicit turn boundaries so the PTY's initial output is not a completed turn.
    const now=Date.now();
    for(const {id} of terms)await update(id,{status:'idle',lastInputAt:now-1,
      needsInput:id===attention,turnEndedAt:id===third?now:now-2});
    const p=await open(width,null,true);
    await p.waitForFunction(id=>state.terms.length===3 && state.unreadTerms.has(id),third);
    if (width === 320) await p.tap('#btnMenu');
    const done = p.locator('[data-sfilt=done]');
    const menu = p.locator('[data-session-menu]');
    const strip = p.locator('.side-status-chips');
    const motion = await p.evaluate(() => {
      applyStyle(innerWidth === 320 ? 'sakuga' : 'default');
      hubMotion.setMotion('standard');
      applyNavEffect('full');
      hubVfx.setLevel('vivid');
      renderSide();
      return [...document.querySelectorAll('.status-alert')].map(b =>
        getComputedStyle(b).animationName === 'none' && b.getBoundingClientRect().width > 0 &&
        b.parentElement.scrollWidth <= b.parentElement.clientWidth);
    });
    assert.deepEqual(motion, [true,true]);
    assert.ok((await strip.boundingBox()).height <= 36);
    assert.equal(await strip.locator('[data-sfilt]').count(), 5);
    assert.equal(await done.getAttribute('aria-label'), '완료 1건, 미확인 완료 1건');
    // Outside Home, overview updates normally reuse the sidebar. Each filter must still repaint.
    await p.evaluate(async id => {
      await select({kind:'term',id},'chat',true);
      renderSide();
    },first);
    if (width === 1200) {
      const rapid = await p.evaluate(([first,attention]) => {
        const list = document.querySelector('.side-history');
        // Even a closed Windows pane used to retain each old feed for five seconds.
        const {setInterval:start,clearInterval:stop} = window;
        const timers = new Set();
        window.setInterval = (...args) => {
          const id = start(...args);
          timers.add(id);
          return id;
        };
        window.clearInterval = id => { timers.delete(id); stop(id); };
        const now = Date.now;
        Date.now = () => now() + 65000;
        try {
          select({kind:'term',id:attention}, 'chat');
          const previous = [...timers];
          const scroll = document.querySelector('.chat-scroll');
          const entry = scroll.getAnimations().find(a=>a.id==='hub-view-enter');
          const paused = entry.playState === 'paused';
          select({kind:'term',id:first}, 'chat');
          return [previous.length>0 && previous.every(id=>!timers.has(id)), list.isConnected, paused, entry.playState, scroll._startEntry == null,
            document.querySelector('.side-history .srow.sel').dataset.key];
        } finally { Date.now = now; window.setInterval = start; window.clearInterval = stop; }
      },[first,attention]);
      assert.deepEqual(rapid, [true,true,true,'idle',true,'term:'+first]);
    }
    if (width === 320 && !await done.isVisible()) await p.tap('#btnMenu');
    const transitions = await p.evaluate(async () => {
      const results = [];
      for (const filter of ['waiting','busy','attention','done','done','waiting','']) {
        if (results.length === 5) hubVfx.setLevel('off');
        document.querySelector('[data-sfilt="'+filter+'"]').click();
        await new Promise(requestAnimationFrame);
        const active = document.querySelector('[data-sfilt][aria-pressed=true]');
        results.push([active.dataset.sfilt, document.querySelector('.side-history .srow')?.dataset.key || '',
          active.getAnimations({subtree:true}).some(a => a.animationName === 'hub-tab-glide')]);
      }
      hubVfx.setLevel('vivid');
      return results;
    });
    assert.deepEqual(transitions, [
      ['waiting','term:'+first,true], ['busy','',true], ['attention','term:'+attention,true],
      ['done','term:'+third,true], ['','term:'+third,true], ['waiting','term:'+first,false], ['','term:'+third,false]
    ]);
    await p.tap('[data-sfilt=waiting]');
    assert.equal(await p.locator('.side-history .srow').first().getAttribute('data-key'),'term:'+first);
    await done.tap();
    const row = p.locator('.side-history .srow').first();
    assert.equal(await row.getAttribute('data-key'), 'term:'+third);
    assert.equal(await row.evaluate(el=>getComputedStyle(el).contentVisibility),'visible');
    assert.match(await row.innerText(), /미확인 완료/);
    await row.locator('.srow-open').tap();
    assert.equal(await p.evaluate(id => state.unreadTerms.has(id),third), false);
    // The mobile drawer defers painting hidden rows until it reopens.
    if (width === 320) await p.tap('#btnMenu');
    await done.waitFor({state:'visible'});
    assert.equal(await done.locator('.status-alert').count(), 0);
    const doneAt=Date.now();
    await update(first,{turnEndedAt:doneAt});
    await p.evaluate(async () => { await refreshOverview(); renderSide(); });
    assert.equal(await p.evaluate(id=>state.unreadTerms.has(id),first),true);
    await menu.tap();
    const [saved]=await Promise.all([
      p.waitForResponse(r=>r.url().endsWith('/api/term/seen') && !!r.request().postDataJSON()?.items,{timeout:5000}),
      p.getByRole('menuitem', { name: /모두 읽음 처리/ }).tap({timeout:5000})
    ]);
    assert.equal(saved.status(),200);
    assert.deepEqual(saved.request().postDataJSON().items,[{id:first,sessionId:'',startedAt:terms[0].startedAt,doneAt}]);
    await done.locator('.status-alert').waitFor({state:'detached',timeout:2500});
    assert.equal(await p.evaluate(id=>state.unreadTerms.has(id),first),false);
    assert.equal(await done.locator('.status-alert').count(), 0);
    const rows=(await (await server.api('overview')).json()).terms;
    for(const id of [first,third]) assert.equal(rows.find(t=>t.id===id).unreadDone,false);
    await p.tap('[data-sfilt=attention]');
    assert.equal(await row.getAttribute('data-key'), 'term:'+attention);
    await p.tap('[data-sfilt=""]');
    assert.equal(await done.isVisible(), true);
    assert.equal(await p.evaluate(()=>state.sel.id),third);
    assert.equal(await p.locator('.side-history .srow.sel').getAttribute('data-key'),'term:'+third);
    await p.close(); // This test client must not acknowledge the next viewport's completion.
    console.log('PASS compact session filters', width);
  }
})).catch(e=>{console.error(e);process.exitCode=1;});

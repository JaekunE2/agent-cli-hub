'use strict';
const assert = require('node:assert/strict');
const { chromium } = require('playwright');

(async () => {
  const terms = ['1','2','3'].map(id => ({ id, agent:'codex', title:'test '+id,
    status:'idle', exited:null, startedAt:Date.now(), responseKind:id === '2' ? 'approval' : '' }));
  const prefs=require('../routes-workspace-prefs').createWorkspacePrefs({
    hub:{terms:new Map(terms.map(t=>[t.id,t])),termInfo:t=>t},parentSession:()=>'',overviewStale(){}
  });
  const app = await require('./browser-fixture')({list:()=>[], hidden:()=>new Set()}, async (url, req, res) => {
    if (url.pathname==='/api/term/seen') {
      let data='';
      for await (const chunk of req) data+=chunk;
      return prefs.handle(url.pathname,url,req,res,async()=>JSON.parse(data),(_,code,body)=>{
        res.writeHead(code,{'content-type':'application/json'}).end(JSON.stringify(body));
      });
    }
    if (url.pathname !== '/api/overview') return false;
    const rows=terms.map(t=>{
      const seenAt=Math.max(t.startedAt,prefs.loadTermSeen().get('term:'+t.id)||0);
      return {...t,seenAt,unreadDone:t.turnEndedAt>seenAt};
    });
    res.writeHead(200, {'content-type':'application/json'}).end(JSON.stringify({terms:rows, consoles:[], live:[],features:{completionBatch:true}}));
    return true;
  });
  const browser = await chromium.launch({ args: ['--disable-gpu'] });
  try {
    for (const width of [320, 1200]) {
      const start=Date.now()-100;
      for (const t of terms) Object.assign(t,{startedAt:start,lastInputAt:start+1,turnEndedAt:t.id==='3'?start+100:0});
      const p = await browser.newPage({ viewport: { width, height: 760 }, hasTouch: true });
      await p.goto(app.url);
      await p.waitForFunction(() => booted && state.terms.length);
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
          getComputedStyle(b).animationIterationCount === 'infinite' && b.parentElement.scrollWidth <= b.parentElement.clientWidth);
      });
      assert.deepEqual(motion, [true,true]);
      assert.ok((await strip.boundingBox()).height <= 36);
      assert.equal(await strip.locator('[data-sfilt]').count(), 5);
      assert.equal(await done.getAttribute('aria-label'), '완료 1건, 미확인 완료 1건');
      // Outside Home, overview updates normally reuse the sidebar. Each filter must still repaint.
      await p.evaluate(async () => {
        await select({kind:'term',id:'1'},'chat',true);
        renderSide();
      });
      if (width === 1200) {
        const rapid = await p.evaluate(() => {
          const list = document.querySelector('.side-history');
          // Even a closed Windows pane used to retain each old feed for five seconds.
          const {setInterval:start,clearInterval:stop} = window;
          const timers = new Set();
          window.setInterval = (...args) => {
            const id = start(...args);
            if ([3500,5000].includes(args[1])) timers.add(id);
            return id;
          };
          window.clearInterval = id => { timers.delete(id); stop(id); };
          const now = Date.now;
          Date.now = () => now() + 65000;
          try {
            select({kind:'term',id:'2'}, 'chat');
            const previous = [...timers];
            const scroll = document.querySelector('.chat-scroll');
            const entry = scroll.getAnimations().find(a=>a.id==='hub-view-enter');
            const paused = entry.playState === 'paused';
            select({kind:'term',id:'1'}, 'chat');
            return [previous.every(id=>!timers.has(id)), list.isConnected, paused, entry.playState, scroll._startEntry == null,
              document.querySelector('.side-history .srow.sel').dataset.key];
          } finally { Date.now = now; window.setInterval = start; window.clearInterval = stop; }
        });
        assert.deepEqual(rapid, [true,true,true,'idle',true,'term:1']);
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
        ['waiting','term:1',true], ['busy','',true], ['attention','term:2',true],
        ['done','term:3',true], ['','term:3',true], ['waiting','term:1',false], ['','term:3',false]
      ]);
      await p.tap('[data-sfilt=waiting]');
      assert.equal(await p.locator('.side-history .srow').first().getAttribute('data-key'),'term:1');
      await done.tap();
      const row = p.locator('.side-history .srow').first();
      assert.equal(await row.getAttribute('data-key'), 'term:3');
      assert.equal(await row.evaluate(el=>getComputedStyle(el).contentVisibility),'visible');
      assert.match(await row.innerText(), /미확인 완료/);
      await row.locator('.srow-open').tap();
      assert.equal(await p.evaluate(() => state.unreadTerms.has('3')), false);
      // The mobile drawer defers painting hidden rows until it reopens.
      if (width === 320) await p.tap('#btnMenu');
      await done.waitFor({state:'visible'});
      assert.equal(await done.locator('.status-alert').count(), 0);
      terms[0].turnEndedAt=Date.now();
      await p.evaluate(async () => { await refreshOverview(); renderSide(); });
      assert.equal(await p.evaluate(()=>state.unreadTerms.has('1')),true);
      await menu.tap();
      const [saved]=await Promise.all([
        p.waitForResponse(r=>r.url().endsWith('/api/term/seen') && !!r.request().postDataJSON()?.items,{timeout:5000}),
        p.getByRole('menuitem', { name: /모두 읽음 처리/ }).tap({timeout:5000})
      ]);
      assert.equal(saved.status(),200);
      await done.locator('.status-alert').waitFor({state:'detached',timeout:2500});
      assert.equal(await p.evaluate(()=>state.unreadTerms.has('1')),false);
      assert.equal(await done.locator('.status-alert').count(), 0);
      await p.tap('[data-sfilt=attention]');
      assert.equal(await row.getAttribute('data-key'), 'term:2');
      await p.tap('[data-sfilt=""]');
      assert.equal(await done.isVisible(), true);
      await p.close(); // This test client must not acknowledge the next viewport's completion.
      console.log('PASS compact session filters', width);
    }
  } finally {
    await browser.close();
    await app.close();
  }
})();

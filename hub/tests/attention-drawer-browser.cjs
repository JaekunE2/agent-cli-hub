'use strict';
const assert = require('node:assert/strict');
const { chromium } = require('playwright');

(async () => {
  const app = await require('./browser-fixture')({ list: () => [], hidden: () => new Set() });
  const browser = await chromium.launch({ args: ['--disable-gpu'] });
  try {
    for (const width of [320, 390, 1200]) {
      const p = await browser.newPage({ viewport: { width, height: 760 }, hasTouch: true });
      p.on('pageerror', e => { throw e; });
      p.setDefaultTimeout(5000);
      await p.goto(app.url);
      await p.waitForFunction(() => booted && state.terms.length);
      const id = width < 500 ? '#mobileAttentionJump' : '#attentionJump';
      const result = await p.evaluate(id => {
        applyStyle(innerWidth === 390 ? 'default' : 'sakuga');
        applyTheme(innerWidth === 320 ? 'light' : 'dark');
        hubMotion.setMotion('standard');
        applyNavEffect('full');
        hubVfx.setLevel('vivid');
        const t = state.terms.find(t => t.id === '2');
        t.responseKind = 'approval';
        t.attentionSince=Date.now()-3900000;
        renderSide();
        const btn = document.querySelector(id);
        const hit = () => btn.getAnimations().find(a => a.id === 'attention-arrival');
        const first = hit();
        renderSide();
        // W1 keeps the arrival animation once, with no periodic CSS nudge on refresh.
        return [btn.textContent, first?.effect.getTiming().iterations, hit() === first, termStatusMeta(t).label,
          getComputedStyle(btn).animationName, document.documentElement.scrollWidth];
      }, id);
      assert.deepEqual(result, ['알림 1', 1, true, '승인 필요', 'none', width]);
      assert.equal(await p.locator('#side [data-side-attention]').count(), 0);
      await p.tap(id);
      const body = p.locator('.drw-body');
      assert.equal(await body.locator('[data-side-attention="term:2"]').count(), 1);
      const quick = body.locator('[data-quick-approve]');
      assert.equal(await quick.count(), 0);
      await p.evaluate(()=>{
        const t=state.terms.find(t=>t.id==='2');
        Object.assign(t,{startedAt:15,sessionId:'fixture',quickApprovalId:'question-one'});
        renderSide();
      });
      assert.equal(await quick.count(),2);
      const sent=[];
      const snapshot=await p.evaluate(()=>state.terms.map(t=>({...t,quickApprovalId:undefined})));
      await p.route('**/api/overview**',r=>r.fulfill({json:{terms:snapshot,consoles:[],live:[]}}));
      await p.route('**/api/term/send',r=>{
        sent.push(r.request().postDataJSON());
        return r.fulfill({json:{ok:true}});
      });
      await p.evaluate(()=>{state.terms.find(t=>t.id==='2').quickApprovalId='question-two'});
      await quick.first().tap();
      assert.equal(sent.length,0);
      assert.match(await body.innerText(),/승인 요청이 변경되거나 만료됐습니다/);
      assert.equal(await body.locator('[data-approval-id]').getAttribute('data-approval-id'),'question-two');
      assert.match(await body.innerText(),/1시간 5분 대기/);
      assert.ok(await body.evaluate(el=>el.scrollWidth<=el.clientWidth+1));
      const key=width===390?'esc':'enter';
      await body.locator('[data-quick-key="'+key+'"]').tap();
      await quick.first().waitFor({state:'detached'});
      assert.deepEqual(sent,[{id:'2',keys:[key],expectedStartedAt:15,expectedSessionId:'fixture',expectedApprovalId:'question-two'}]);
      assert.match(await body.innerText(),key==='esc'?/취소\(Esc\) 전송됨/:/승인\(Enter\) 전송됨/);
      await p.keyboard.press('Escape');
      await p.tap(id);
      await body.locator('[data-side-attention="term:2"]').tap();
      assert.equal(await p.evaluate(() => state.sel.id), '2');
      assert.equal(await body.count(), 0);
      await p.tap(id);
      const cleared = await p.evaluate(() => {
        const t = state.terms.find(t => t.id === '2');
        hubVfx.setLevel('off');
        t.responseKind = 'selection';
        renderSide();
        const jump = document.querySelector('#attentionJump');
        const off = getComputedStyle(jump).animationName;
        const label = termStatusMeta(t).label;
        t.responseKind = '';
        renderSide();
        return [off, label, jump.hidden, document.querySelector('#mobileAttentionJump').hidden,
          document.querySelector('#btnSideReopen').hasAttribute('data-attention-count')];
      });
      assert.deepEqual(cleared, ['none', '선택 필요', true, true, false]);
      assert.match(await body.innerText(), /확인할 항목이 없습니다/);
      console.log('PASS attention drawer', width);
    }
  } finally {
    await browser.close();
    await app.close();
  }
})();

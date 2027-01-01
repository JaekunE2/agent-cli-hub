'use strict';
const a=require('node:assert/strict');
module.exports=async(page,check)=>{
  const sent=[];
  await page.route('**/api/term/send*',r=>{
    sent.push(r.request().postDataJSON());
    return r.fulfill({json:{ok:true}});
  });
  await page.evaluate(()=>{
    const original=state.terms;
    const term={id:1234,sessionId:'fixture',customTitle:'승인 검증',agent:'codex',
      responseKind:'approval',exited:null,startedAt:123,quickApprovalId:'1'.repeat(32),
      quickApprovalExpiresAt:Date.now()+180000};
    state.terms=[term];
    openAttentionDrawer();
    window.expireFixture=()=>{
      term.quickApprovalExpiresAt=Date.now()-1;
      const {replies,attention}=attentionItems();
      refreshAttentionDrawer(replies,attention);
      state.terms=original;
      delete window.expireFixture;
    };
  });
  const label=page.locator('[data-side-attention="term:1234"]');
  const actions=page.locator('[data-quick-approve="1234"]');
  await label.waitFor();
  a.match(await label.innerText(),/승인 기한/);
  a.equal(await actions.count(),2);
  await check('.side-attention-list');
  await label.focus();
  await page.keyboard.press('Tab');
  a.equal(await page.evaluate(()=>document.activeElement.dataset.quickKey),'enter');
  await page.evaluate(()=>window.expireFixture());
  a.match(await label.innerText(),/기한 만료/);
  a.equal(await actions.count(),0);
  a.deepEqual(sent,[]);
  await page.keyboard.press('Escape');
  await label.waitFor({state:'hidden'});
};

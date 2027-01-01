'use strict';
const a=require('node:assert/strict'),run=require('./phase-fixture.cjs');
async function check({open}){
  const en=process.env.ACH_LANG==='en';
  for(const w of [1280,390]){
    const sent=[],release=Promise.withResolvers(),key=w===390?'esc':'enter';
    const t={id:'19',agent:'codex',title:'확인용',exited:null,status:'idle',startedAt:19,
      sessionId:'fixture',responseKind:'approval',attentionSince:Date.now()-3900000,
      quickApprovalId:'only',quickApprovalExpiresAt:Date.now()+60000};
    const p=await open(w,async page=>{
      await page.route('**/api/overview*',r=>r.fulfill({json:{terms:[t],consoles:[],live:[]}}));
      await page.route('**/api/term/send',async r=>{
        sent.push(r.request().postDataJSON());
        await release.promise;
        t.quickApprovalId='';
        await r.fulfill({json:{ok:true}});
      });
    },w===390);
    try{
      await p.locator('#hubSplash').waitFor({state:'detached'});
      const act=s=>w===390?p.tap(s):p.press(s,'Enter');
      const jump=w===390?'#mobileAttentionJump':'#attentionJump';
      await act(jump);
      const row=p.locator('[data-approval-id="only"]');
      await row.waitFor();
      const text=await row.locator('.attention-reason').innerText();
      a.ok(text.includes(en?'Until ':'승인 기한 '));
      a.ok(text.includes(en?'Approval needed':'승인 필요'));
      await require('./quick-approval-guards.cjs')(p,en,act,key,sent);
      await Promise.all([p.waitForRequest('**/api/term/send'),act('[data-quick-key="'+key+'"]')]);
      await p.evaluate(()=>{state.terms[0].attentionSince-=60000;renderSide()});
      const buttons=p.locator('[data-quick-approve]');
      a.equal(await buttons.count(),2);
      a.ok(await buttons.first().isDisabled(),'pending on redraw');
      await p.keyboard.press('Escape');
      await act(jump);
      a.ok(await buttons.last().isDisabled(),'pending on reopen');
      release.resolve();
      await buttons.first().waitFor({state:'detached'});
      a.deepEqual(sent,[{id:'19',keys:[key],expectedStartedAt:19,expectedSessionId:'fixture',expectedApprovalId:'only'}]);
      a.match(text,en?/1h 5m/:/1시간 5분/);
    }finally{release.resolve();await p.close()}
    console.log('PASS',process.env.ACH_LANG,w,key);
  }
}
(async()=>{
  for(const lang of ['ko','en']){
    process.env.ACH_LANG=lang;await run(()=>{},check);
  }
})().catch(e=>{console.error(e.message.split('?')[0].split('\n')[0].slice(0,96),
  e.stack?.match(/quick-approval-(?:browser|guards)\.cjs:\d+/g));process.exitCode=1});

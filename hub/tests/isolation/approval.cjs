'use strict';
const a=require('node:assert/strict');
module.exports=async(page,id,check)=>{
  const prompt=page.locator('[data-structured-prompt]');
  const show=async()=>{
    await page.evaluate(id=>select({kind:'structured',id}),id);
    await prompt.waitFor();
    const title=await prompt.innerText();
    a.match(title,/승인 기한/);
    a.match(title,/review-only\.cjs/);
    a.equal(await prompt.locator('button').count(),2);
    a.equal(await prompt.locator('input').count(),0);
    await check('[data-structured-prompt]');
  };
  await show();
  await page.reload({waitUntil:'domcontentloaded'});
  await page.waitForFunction(()=>typeof booted!=='undefined'&&booted);
  await show();
  await prompt.locator('span').focus();
  await page.keyboard.press('Tab');
  a.equal(await page.evaluate(()=>document.activeElement.textContent),'거부');
  const result=page.waitForResponse(r=>r.url().includes('/api/structured-chat')&&r.request().method()==='POST'&&r.request().postDataJSON()?.action==='answer');
  await page.keyboard.press('Enter');
  const reply=await result;
  a.equal(reply.status(),200);
  a.equal(reply.request().postDataJSON().value,'deny');
  await prompt.waitFor({state:'hidden'});

  const answers=[],host=page.locator('#delegationApprovalHost');
  const req={id:'demo',agent:'codex',expiresAt:Date.now()+60000,question:'질문 확인 '.repeat(40)};
  await page.route('**/api/delegation/state*',r=>r.fulfill({json:{approvals:answers.length?[]:[req]}}));
  await page.route('**/api/delegation/approve*',r=>{
    answers.push(r.request().postDataJSON());
    return r.fulfill({json:{ok:true}});
  });
  const sync=()=>page.evaluate(()=>window.HUB_OPS.syncDelegationApprovals());
  await sync();
  await host.waitFor();
  a.match(await host.innerText(),/승인 기한/);
  await check('#delegationApprovalHost');
  await host.locator('[tabindex]').focus();
  await page.keyboard.press('Tab');
  await sync();
  a.equal(await page.evaluate(()=>document.activeElement.dataset.delDec),'reject');
  await page.keyboard.press('Enter');
  await host.waitFor({state:'detached'});
  a.deepEqual(answers,[{id:'demo',approved:false}]);
};

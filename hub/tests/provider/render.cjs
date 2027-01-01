'use strict';
const a=require('node:assert/strict');
module.exports=async(page,width,id,project)=>{
  const check=async selector=>a.ok(await page.evaluate(selector=>{
    const el=document.querySelector(selector);
    return el&&el.scrollWidth<=el.clientWidth+1&&document.documentElement.scrollWidth<=innerWidth+1;
  },selector),'Overflow '+selector+' '+width);
  await page.evaluate(id=>select({kind:'structured',id}),id);
  const summary=page.locator('[data-provider-report] summary');
  await summary.first().focus();await page.keyboard.press('Enter');
  const details=page.locator('[data-provider-report][open]');
  await details.waitFor();
  const body=await details.innerText();
  for(const label of ['입력 123','출력 9','1/11건','비용 미확인','접두부 검사 11회','권고 3회','임시 보관 1건'])a.ok(body.includes(label),label);
  a.match(body,/접두부 비교 기준/);
  await check('[data-provider-report]');
  for(const [i,reason] of [[1,'시스템 지침 및 도구가 같습니다'],[2,'도구 구성이 달라졌습니다']]){
    await summary.nth(i).press('Enter');
    const detail=page.locator('[data-provider-report]').nth(i);
    const text=await detail.innerText();
    a.ok(text.includes(reason));
    a.doesNotMatch(text,/[a-f0-9]{16}|gpt-oss|read_tool_output/);
    a.ok(await detail.evaluate(el=>el.scrollWidth<=el.clientWidth+1));
  }
  await page.evaluate(async card=>{
    const dialog=projectDialog('사용 기록','<section data-usage-test></section><div class="pj-row-badges"></div>',()=>{});
    dialog.querySelector('.pj-row-badges').innerHTML=projectReviewBadgeHTML(card);
    await loadCodexTokenDetail(dialog.querySelector('section'),{id:'sample@example.invalid'});
  },project.tasks[0]);
  const dialog=page.locator('dialog.pj-dialog[open]');
  const usage=await dialog.innerText();
  for(const label of ['주간 사용률 (최근 관측)','49%','사용률 추정','API 환산 비용 추정','$0.00424','요청 한도로 대체 1회','high'])a.ok(usage.includes(label),label);
  await check('dialog.pj-dialog[open]');
  await page.keyboard.press('Escape');
  await dialog.waitFor({state:'hidden'});
  await page.evaluate(project=>projectReviewSettingsForm(project),project);
  const fallback=dialog.locator('[name=reviewFallback]');
  a.equal(await fallback.isChecked(),false);
  await fallback.press('Space');
  a.ok((await dialog.innerText()).includes('같은 계정의 여유 모델'));
  const source=dialog.locator('[name=reviewSource]');
  await source.press('ArrowUp');
  a.equal(await source.inputValue(),'task');
  await page.keyboard.press('Tab');
  a.ok(await dialog.evaluate(el=>el.contains(document.activeElement)));
  await check('dialog.pj-dialog[open]');
  await page.keyboard.press('Escape');
  await dialog.waitFor({state:'hidden'});
  await require('./settings.cjs')(page,check,dialog);
  console.log('PASS provider UI '+width+'px usage, review, keyboard and width');
};

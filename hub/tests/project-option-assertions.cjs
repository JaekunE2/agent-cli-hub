'use strict';
module.exports = async (page, form, save, store, assert) => {
  await page.evaluate(() => projectForm(state.projects[0]));
  await form.locator('.pj-project-options > summary').press('Enter');
  assert.ok(await form.locator('[name=nativeChecks]').isVisible());
  assert.equal(await form.locator('[name=nativeChecks]').isChecked(), false);
  await form.locator('[name=nativeChecks]').check();
  await save();
  await form.waitFor({ state: 'hidden' });
  assert.equal(store.list()[0].nativeChecks, true);
  assert.equal(store.list()[0].agent, 'codex');
  const preview = await page.evaluate(() => projectPlanSummary(
    ['Src/search.js', 'src', 'spec/main.js', undefined].map((file, i) => ({
      title: i === 0 ? '<script>' : 'task-' + i, after: [], writePaths: file && [file],
    }))));
  assert.match(preview, /독립적인 후보 2개/);
  assert.match(preview, /순차 실행 1개/);
  assert.match(preview, /담당 미지정 1개/);
  assert.doesNotMatch(preview, /<script>/);
  await page.reload();
  await page.locator('[data-task=one] .pj-checks summary').press('Enter');
  await page.getByText('검색어를 지우면 전체 목록').first().waitFor();
  await page.evaluate(() => {
    projectForm(state.projects[0]);
    const tasks = ['필터 초기화', '목록 응답 처리', '빈 결과 안내', '검색 동작 검증'].map((title, i) => ({
      title, id: 'id' + i, detail: title, after: i === 3 ? ['id0', 'id1', 'id2'] : [],
      writePaths: [['src/filters.js'], ['src/api.js'], ['src/list.js'], []][i],
    }));
    renderProjectPlanChanges(document.querySelector('dialog[open] [data-plan-preview]'), tasks);
  });
  const comparison = form.locator('[data-plan-comparison]');
  const summary = comparison.locator('summary');
  await summary.press('Enter');
  assert.match(await comparison.innerText(), /2개씩 3단계/);
  assert.match(await comparison.innerText(), /최소 한도 3개/);
  assert.ok(await comparison.evaluate(el => el.scrollWidth <= el.clientWidth + 1));
  if (process.env.HUB_QA_OUTPUT) await comparison.screenshot({
    path: require('node:path').join(process.env.HUB_QA_OUTPUT, 'comparison.png'),
  });
  await form.locator('[name=planTask]').first().uncheck();
  await form.locator('[data-plan-prerequisites]').waitFor();
  assert.equal(await summary.count(), 0);
  await form.locator('[data-plan-prerequisites]').press('Enter');
  await summary.waitFor();
  const loop=await page.evaluate(()=>{
    const tasks=['A','B','C'].map((id,i)=>({id,title:id,after:[['B','C','A'][i]]}));
    let message;
    try { applyProjectPlanChanges({tasks:[]},tasks,['A','B','C']); }
    catch (err) { message=err.message; }
    return [projectPlanSummary(tasks,2),message];
  });
  assert.match(loop[0],/role="alert".*A → B → C → A/);
  assert.match(loop[1],/A → B → C → A/);
};

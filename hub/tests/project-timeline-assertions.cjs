'use strict';
module.exports = async (page, assert) => {
  const at = selector => page.locator(selector);
  const fits = s => at(s).evaluate(el => el.scrollWidth <= el.clientWidth + 1);
  await page.getByText('병렬 실행 2개').first().waitFor();
  await page.evaluate(() => {
    const p = scopedProject(state.projects[0], '');
    const now = Date.now();
    const times = [
      [['writing', 145], ['review', 114], ['done', 105]],
      [['starting', 105], ['writing', 102], ['awaiting-input', 39]],
      [['starting', 105], ['writing', 100]],
      [['writing', 80], ['review', 56], ['retry-queued', 34]],
      [['writing', 69], ['review', 38], ['merge-pending', 21]],
      [['dependency', 148]],
      [['starting', 27], ['writing', 24]],
    ];
    p.tasks.forEach((t, i) => { t.timeline = times[i].map(([phase, s]) => ({ phase, at: now - 1000 * s })); });
    p.tasks[2].earlyTimes = [{ at: now - 32000, end: now - 25000 }];
    updateProjectWorkers(p);
  });
  const summary = at('[data-pj-timeline] summary');
  await summary.press('Enter');
  await at('.pj-time-row').first().waitFor();
  assert.match(await at('[data-pj-wait]').innerText(), /가장 긴 대기 · 2:2\d · 선행 대기 · 회귀 검사/);
  assert.match(await summary.innerText(), /동시 작성 최대 4개 · 겹친 시간 1:2[6-8]/);
  assert.match(await at('[data-pj-durations]').innerText(), /작성과 검토 동시 .* · 반영 대기 0:2[1-4]/);
  assert.match(await at('.pj-time-key').innerText(), /검토 0:44/);
  await at('[data-time-task=t2] [data-phase=precheck]').waitFor();
  assert.equal(await at('[data-task=t3] button[disabled]').count(), 1);
  assert.ok(await at('[data-task=t1] [data-open-task-terminal]').isVisible());
  assert.equal(await at('[data-task=t5] [data-start-task]').count(), 0);
  assert.match(await at('[data-task=t4]').innerText(), /자동 반영 대기/);
  assert.equal(await at('[data-task=t4] [data-start-task]').count(), 0);
  await at('[data-close-leader]').click();
  const row = at('[data-time-task=t2]');
  await row.focus();
  await page.evaluate(() => updateProjectWorkers(scopedProject(state.projects[0], '')));
  assert.ok(await row.evaluate(el => document.activeElement === el));
  for (const width of [1440, 560, 360]) {
    await page.setViewportSize({ width, height: width === 360 ? 950 : 945 });
    assert.ok(await fits('.pj-activity'));
    assert.doesNotMatch(await at('body').innerText(), /not iterable|ReferenceError|TypeError/);
    await at('[data-pj-timeline]').evaluate(el => {
      for (let x = el; x; x = x.parentElement) x.scrollTop = 0;
    });
    if (width === 1440) assert.ok(await fits('.pj-board'));
    if (process.env.HUB_QA_OUTPUT && width !== 560) await page.screenshot({
      path: require('node:path').join(process.env.HUB_QA_OUTPUT, 'board-' + width + '.png'),
    });
  }
  await row.press('Enter');
  await at('[data-task-timing] summary').press('Enter');
  await at('[data-task-timing] li').first().waitFor();
  assert.equal(await at('[data-task-timing] li').count(), 2);
};

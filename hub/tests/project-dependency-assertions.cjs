'use strict';
const assert = require('node:assert/strict');
const path = require('node:path');

module.exports = async function check(page) {
  const form = page.locator('.pj-dialog[open]');
  await page.keyboard.press('Escape');
  await form.waitFor({ state: 'hidden' });
  const data = await page.evaluate(() => {
    const basic = { stage: 'planned', after: [], termId: '', detail: '' };
    const tasks = [
      { ...basic, id: 'parent', title: '서버 구현' },
      { ...basic, id: 'contract', parentId: 'parent', title: '응답 규격', stage: 'done' },
      { ...basic, id: 'adapter', parentId: 'parent', title: '외부 서비스 연결', stage: 'doing' },
      { ...basic, id: 'ui', title: '검색 화면', after: ['parent', 'design'] },
      { ...basic, id: 'design', title: '디자인' },
    ];
    const p = { ...state.projects[0], tasks, autopilot: true };
    taskForm(p, tasks[3]);
    const next = tasks.map(t => t.id === 'ui' ? { ...t, after: ['contract', 'design'] } : t);
    const { edges } = computeFlowEdges(flowTopTasks({ ...p, tasks: next }));
    const waiting = { ...basic, reviewStatus: 'awaiting-input', timeline: [{ phase: 'reply-queued' }] };
    return { edges: edges.map(e => [e.from, e.to].join('-')).sort(), reply: projectReviewBadgeHTML(waiting) };
  });
  assert.deepEqual(data.edges, ['adapter-parent', 'contract-parent', 'contract-ui', 'design-ui']);
  assert.match(data.reply, /답장 접수/);
  const choice = form.locator('[data-dep-source=parent]');
  await choice.selectOption('contract');
  assert.deepEqual(await form.locator('[name=after]:checked').evaluateAll(rows => rows.map(x => x.value)), ['contract', 'design']);
  assert.equal(await form.locator('[name=after][value=contract]').evaluate(el => el === document.activeElement), true);
  assert.ok(await form.evaluate(el => el.scrollWidth <= el.clientWidth + 1));
  if (process.env.HUB_QA_OUTPUT) await page.screenshot({ animations: 'disabled', path: path.join(process.env.HUB_QA_OUTPUT, 'handoff.png') });
};

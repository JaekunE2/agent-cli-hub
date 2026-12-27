'use strict';
const assert = require('node:assert/strict');

module.exports = async (page, language, path) => {
  const en = language === 'en';
  const activity = page.locator('.pj-activity');
  const task = page.locator('[data-task=worker]');
  await task.locator('.pj-checks summary').click();
  const checks = await task.innerText();
  assert.match(checks, en ? /Outside assigned paths · src\/server.js/ : /담당 외 변경 감지 · src\/server.js/);
  assert.match(checks, en ? /Precheck passed/ : /사전 통과/);
  assert.match(checks, en ? /Checking during implementation/ : /구현 중 검증/);
  assert.match(checks, en ? /Subagent calls 3/ : /하위 호출 3개/);
  assert.match(checks, en ? /Peak concurrent subagents 3/ : /하위 동시 실행 최대 3개/);
  const text = await activity.innerText();
  assert.match(text, en ? /Verification passed\s*0\/3/ : /검증 통과\s*0\/3/);
  assert.match(text, en ? /Precheck passed\s*1/ : /사전 통과\s*1/);
  assert.match(text, en ? /Waiting on prerequisites\s*1/ : /선행 작업 대기\s*1/);
  assert.match(text, en ? /CLI subagents running\s*2/ : /CLI 하위 실행 중\s*2/);
  assert.match(text, en ? /Reply queued · waiting for a slot\s*1/ : /답장 접수 · 빈자리 대기\s*1/);
  const shoot = async key => {
    if (process.env.HUB_QA_OUTPUT) await page.screenshot({ animations: 'disabled',
      path: path.join(process.env.HUB_QA_OUTPUT, key + '-' + language + '.png') });
  };
  await shoot('board');
  const open = page.locator('[data-task=app] [data-plan-applied-task=spec]');
  await open.click();
  await page.locator('.drw-backdrop').getByText('List contract', { exact: true }).first().waitFor();
  await page.keyboard.press('Escape');
  await page.locator('.drw-backdrop').waitFor({ state: 'hidden' });
  await page.locator('#project-tab-flow').click();
  await page.locator('.flow-node[data-task=spec]').waitFor();
  await open.click();
  await page.locator('.drw-backdrop').getByText('List contract', { exact: true }).first().waitFor();
  await page.keyboard.press('Escape');
  await page.locator('#project-tab-board').click();
  await page.setViewportSize({ width: 360, height: 820 });
  await activity.waitFor();
  assert.ok(await activity.evaluate(el => el.scrollWidth <= el.clientWidth + 1));
  await shoot('narrow');
  await page.evaluate(() => projectForm(state.projects[0]));
  await page.locator('.pj-project-options > summary').press('Enter');
  const settings = page.locator('[data-project-execution] summary');
  await settings.click();
  if (en) assert.match(await settings.innerText(), /Choose providers/);
  await shoot('settings');
  const spills = await settings.evaluate(el => {
    const root = el.closest('dialog');
    if (root.scrollWidth <= root.clientWidth + 1) return [];
    return [...root.querySelectorAll('*')].filter(n => n.getBoundingClientRect().right > root.getBoundingClientRect().right + 1)
      .map(n => [n.localName, n.className, n.id, n.textContent.slice(0, 32)]);
  });
  assert.deepEqual(spills, []);
  assert.ok(await settings.evaluate(el => el.closest('dialog').scrollWidth <= el.closest('dialog').clientWidth + 1));
};

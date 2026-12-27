'use strict';
const assert = require('node:assert/strict');

module.exports = async function check(page, store, request) {
  const form = page.locator('.pj-dialog[open]');
  const section = form.locator('[data-project-execution]');
  const select = (name, value) => section.locator('[data-target=' + name + '] [name=agent]').selectOption(value);
  await form.locator('.pj-project-options > summary').press('Enter');
  assert.ok(await form.locator('[name=earlyChecks]').isVisible());
  await form.locator('[name=earlyChecks]').check();
  await section.locator('summary').press('Enter');
  await section.locator('[name=leaderCards]').check();
  await select('plan', 'local');
  await section.locator('[name=apiModel] option[value=demo]').waitFor({ state: 'attached' });
  await section.locator('[data-target=plan] [name=apiEffort]').selectOption('high');
  await select('card', 'claude-api');
  await select('merge', 'agy');
  await section.locator('[data-target=merge] [name=account]').selectOption('agy-b');
  assert.ok(await form.evaluate(el => el.scrollWidth <= el.clientWidth + 1));
  if (process.env.HUB_QA_OUTPUT) {
    await page.setViewportSize({ width: 360, height: 1580 });
    await section.screenshot({ path: require('node:path').join(process.env.HUB_QA_OUTPUT, 'providers.png') });
    await page.setViewportSize({ width: 360, height: 840 });
  }
  await form.locator('[value=generate]').click();
  await form.locator('[data-plan-preview] strong').first().waitFor();
  assert.equal(request().execution.plan.model, 'demo');
  assert.equal(request().execution.plan.effort, 'high');
  await form.locator('.dlg-foot .primary').click();
  await form.waitFor({ state: 'hidden' });
  const p = store.list()[0];
  assert.equal(p.agent, 'codex');
  assert.equal(p.execution.merge.account, 'agy-b');
  assert.equal(p.execution.leaderCards, true);
  assert.equal(p.earlyChecks, true);
  assert.equal(p.tasks[0].apiExecution.agent, 'claude-api');
  await page.evaluate(() => taskForm(state.projects[0]));
  assert.equal(await form.locator('[name=executionMode]').inputValue(), 'claude-api');
  await page.keyboard.press('Escape');
  await form.waitFor({ state: 'hidden' });
  await page.evaluate(() => projectFollowupForm(state.projects[0]));
  assert.equal(await form.locator('[name=agent]').inputValue(), 'local');
  await form.locator('[name=apiModel] option[value=demo]').waitFor({ state: 'attached' });
  assert.equal(await form.locator('[name=apiServer]').inputValue(), 'fixture');
  await form.locator('[name=apiEffort] option[value=high]').waitFor({ state: 'attached' });
  assert.equal(await form.locator('[name=apiEffort]').inputValue(), 'high');
  const checks = await page.evaluate(() => projectChecksHTML({ stage: 'doing', checks: ['[a] A', '[b] B', 'test'],
    earlyReview: [{ startedAt: 10, items: [{ id: 1 }] }, { ok: true, finishedAt: 100, items: [{ id: 2 }] }] }));
  assert.match(checks, /구현 중 검증/);
  assert.match(checks, /사전 통과/);
};

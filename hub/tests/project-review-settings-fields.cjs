'use strict';
const assert = require('node:assert/strict');
module.exports=async(page,dialog)=>{
    assert.equal(await dialog.locator('[name=reviewSource]').inputValue(), 'task');
    const quick = dialog.locator('[data-review-quick=agy]');
    await quick.click();
    assert.equal(await quick.getAttribute('aria-pressed'),'true');
    assert.equal(await dialog.locator('[data-review-primary] [name=agent]').inputValue(),'agy');
    assert.equal(await dialog.locator('[name=reviewSource]').inputValue(),'custom');
    const route = dialog.locator('[data-review-route]');
    await dialog.locator('[name=reviewFallback]').check();
    assert.match(await route.innerText(), /같은 계정의 여유 모델/);
    await dialog.locator('[name=reviewFallback]').uncheck();
    assert.match(await route.innerText(), /대체 검토 없이/);
    await dialog.getByRole('button', { name: '대체 검토 추가' }).click();
    const local = dialog.locator('[data-review-fallbacks] fieldset').first();
    await local.locator('[name=apiModel] option[value="qwen4:test"]').waitFor({ state: 'attached' });
    await local.locator('[name=apiModel]').selectOption('qwen4:test');
    await local.locator('summary').click();
    assert.equal(await local.locator('[name=apiServer]').isVisible(), false);
    assert.match(await local.locator('summary').textContent(), /Local fixture.*qwen4:test/);
    await local.locator('summary').focus();
    await page.keyboard.press('Enter');
    await local.locator('[name=apiServer]').waitFor();
    await dialog.getByRole('button', { name: '대체 검토 추가' }).click();
    const second = dialog.locator('[data-review-fallbacks] fieldset').nth(1);
    await second.locator('[name=agent]').selectOption('agy');
    await second.locator('[name=account] option[value="agy-b"]').waitFor({ state: 'attached' });
    await second.locator('[name=account]').selectOption('agy-b');
    assert.match(await route.innerText(), /한도 오류.*qwen4:test.*AGY/i);
    await second.getByRole('button', { name: '위로', exact: true }).click();
    assert.match(await route.innerText(), /한도 오류.*AGY.*qwen4:test/i);
    const submit=dialog.getByRole('button', { name: '저장', exact: true });
    await submit.click();
    await dialog.getByRole('alert').filter({hasText:'같은 CLI'}).waitFor();
    await dialog.locator('[data-review-primary] [name=account]').selectOption('agy-b');
    await submit.click();
    await dialog.waitFor({ state: 'detached' });
};

module.exports.options=async page=>{
  await page.route('**/api/projects/accounts?*',route=>route.fulfill({json:{accounts:[
    {id:'agy-a',label:'AGY A'},{id:'agy-b',label:'AGY B'}
  ]}}));
  await page.route('**/api/local-llm/servers*',route=>route.fulfill({
    json:new URL(route.request().url()).searchParams.has('model')?{efforts:['auto','high']}:
      {servers:[{id:'fixture-server',label:'Local fixture',models:['qwen4:test']}]}
  }));
};

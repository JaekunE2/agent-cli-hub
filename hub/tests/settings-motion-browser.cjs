const assert = require('node:assert/strict');
const { chromium } = require(process.env.HUB_PLAYWRIGHT || 'playwright');

(async () => {
  const browser = await chromium.launch({args:['--disable-gpu']});
  const fixture = await require('./browser-fixture')({ list: () => [], hidden: () => new Set() });
  try {
    for (const width of [320, 390, 1280]) {
      const reduce = width === 320;
      const page = await browser.newPage({
        serviceWorkers: 'block',
        viewport: { width, height: 800 },
        reducedMotion: reduce ? 'reduce' : 'no-preference',
        colorScheme: reduce ? 'light' : 'dark',
      });
      const errors = [];
      page.on('pageerror', e => errors.push(e.message));
      page.on('console',m=>{ if(m.type()==='error') errors.push(m.text()); });
      await page.goto(fixture.url + '/?open=appearance');
      const search = page.getByLabel('기본 설정 검색');
      await search.waitFor();
      assert.equal(await page.locator('.settings-group-body:visible').count(), 0);
      const panels = page.locator('.settings-block:visible');
      const index = page.locator('.settings-index button');
      assert.deepEqual(await index.allTextContents(), [
        '화면과 효과', '작업 환경', '알림', 'AI와 자동화', '파일과 기록', '웹 어댑터', '연결', '시스템',
      ]);
      for (const tab of await index.all()) {
        await tab.click();
        assert.equal(await panels.count(),1);
        assert.equal(await panels.getAttribute('id'),await tab.getAttribute('aria-controls'));
      }
      await index.first().click();
      await page.selectOption('#hubTheme','dark');
      assert.equal(await page.evaluate(()=>localStorage.getItem('ach-theme')),'dark');
      await page.selectOption('#hubTheme','system');
      await page.click('.settings-index [aria-controls="settings-sgDelegation"]');
      const aligned=await page.locator('.settings-disclosure:visible').evaluateAll(rows=>rows.every(row=>{
        const icon=row.firstElementChild.getBoundingClientRect();
        const label=row.querySelector('.settings-label > span').getBoundingClientRect();
        return icon.width<=18 && icon.left-row.getBoundingClientRect().left<10 && label.left-icon.right<=14;
      }));
      assert.ok(aligned,'settings icons and titles align to the left');
      await page.locator('#sgDelegation button').press('Enter');
      await page.locator('.settings-advanced summary').press('Enter');
      assert.ok(await page.locator('#delegationSettings').evaluate(el=>el.scrollWidth<=el.clientWidth));
      const save=page.locator('#delSaveBtn');
      const retry=page.locator('#delSaveBtn + button');
      await retry.waitFor({timeout:3500});
      assert.equal(await save.isDisabled(),true);
      const config={mode:'confirm',accounts:{codex:'saved-account'},efforts:{codex:'xhigh'}};
      await page.route('**/api/delegation/config',r=>r.fulfill({json:{config}}));
      await retry.click();
      await page.locator('#delSaveBtn:enabled').waitFor({timeout:3500});
      const sent=page.waitForRequest(r=>r.url().endsWith('/api/delegation/config')&&r.method()==='POST',{timeout:3500});
      await save.click();
      const policy=(await sent).postDataJSON();
      assert.equal(policy.accounts.codex,config.accounts.codex);
      assert.equal(policy.efforts.codex,config.efforts.codex);
      await page.locator('#sgDelegation button').press('Enter');
      await search.fill('로컬 LLM');
      assert.equal(await page.locator('[data-local-server-settings]').isVisible(),true);
      await search.press('Escape');
      assert.equal(await page.locator('[data-local-server-settings]').isVisible(),false);
      await search.fill('단축키');
      const headings = page.locator('.settings-group:visible h2');
      assert.deepEqual(await headings.allTextContents(), ['단축키로 열 셸']);
      assert.equal(await search.evaluate(el => getComputedStyle(el).boxShadow), 'none');
      await search.fill('웹훅');
      await page.locator('.settings-link:visible').getByText(/Webhook/).waitFor({timeout:2500});
      await search.fill('no-match-12345');
      assert.equal(await page.locator('.settings-find [role=status]').textContent(), '결과 없음');
      await search.fill('');
      assert.ok(await headings.count() > 1);
      assert.ok(await page.locator('.settings-groups').evaluate(el => el.scrollWidth <= el.clientWidth));
      await page.evaluate(() => {
        projectDialog('새 작업', '<input>', () => false);
      });
      const dialog = page.locator('dialog.pj-form-motion');
      await dialog.evaluate(async (el, reduce) => {
        const animations = el.getAnimations();
        if (reduce && animations.length) throw Error('Unexpected motion');
        await Promise.all(animations.map(a => a.finished));
      }, reduce);
      await dialog.getByRole('button', { name: '취소' }).click();
      await dialog.waitFor({ state: 'detached', timeout: 2000 });
      assert.deepEqual(errors, []);
      await page.close();
    }
    console.log('PASS settings filter, mobile layout and project dialog lifecycle');
  } finally {
    await browser.close();
    await fixture.close();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });

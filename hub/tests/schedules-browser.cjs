const assert = require('node:assert/strict');
const { chromium } = require(process.env.HUB_PLAYWRIGHT || 'playwright');
const fixture = require('./schedule-browser-fixture.cjs');

async function check(page, app, lang, theme) {
  const label = (ko, en) => lang === 'en' ? en : ko;
  const action = name => page.locator(`[data-schedule-action="${name}"]`);
  const status = text => page.locator('.schedule-card .schedule-badge').getByText(text, { exact: true });
  const field = name => page.locator(`.sch-editor [name="${name}"]`);
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.addInitScript(theme => localStorage.setItem('ach-theme', theme), theme);
  await page.route('**/*', route => new URL(route.request().url()).origin === app.url ? route.continue() : route.abort());
  await page.goto(app.url + '/?t=fixture&open=schedules');
  await page.click('[data-schedule-create-inline]');
  assert.equal(await field('kind').inputValue(), 'cron');
  assert.equal(await field('expression').inputValue(), '0 9 * * *');
  assert.equal(await field('prompt').inputValue(), '');
  assert.ok(await field('name').inputValue());
  await page.click('.sch-editor [data-drw-close]');
  assert.equal(await page.locator('.schedule-card').count(), 0);
  await page.getByRole('button', { name: label('스케줄 만들기', 'Create schedule'), exact: true }).click();
  assert.equal(await field('name').inputValue(),'');
  const dialog = page.getByRole('dialog');
  assert.equal(await page.locator('html').getAttribute('lang'), lang);
  assert.equal(await page.locator('html').getAttribute('data-theme'), theme);
  assert.equal(await dialog.getAttribute('aria-label'), label('스케줄 만들기', 'Create schedule'));
  await field('name').fill('Daily check');
  await dialog.locator('[data-sch-mode="project"]').click();
  await field('projectId').selectOption('demo');
  await field('version').selectOption('1.5.0');
  await field('cli').selectOption('codex');
  await field('accountId').selectOption('fixture-work');
  assert.equal(await field('fallbackAccountId').inputValue(),'');
  await field('fallbackAccountId').selectOption('second');
  await field('kind').selectOption('event');
  await page.evaluate(()=>{
    for(const agent of ['claude','agy','codex'])state.terms.push({sessionId:'test-'+agent,agent,title:agent,exited:null});
    state.recent.push({sessionId:'chat-fe8af928-d351-4444-8335-22d77f6b5128',structured:true,agent:'local',title:'local'});
  });
  await field('eventType').selectOption('agent');
  for(const id of ['test-claude','test-agy','test-codex','chat-fe8af928-d351-4444-8335-22d77f6b5128']){
    assert.equal(await field('eventSource').locator('option[value="'+id+'"]').count(),1);
  }
  await field('eventType').selectOption('file');
  assert.ok(await field('eventFolder').isVisible());
  await field('eventType').selectOption('gpu');
  assert.ok(await field('eventFolder').isDisabled());
  await field('kind').selectOption('interval');
  await field('intervalHours').fill('1');
  await field('intervalMinutes').fill('25');
  assert.equal(await field('everyMinutes').inputValue(), '85');
  await field('preset').selectOption('15');
  assert.equal(await field('everyMinutes').inputValue(), '15');
  assert.equal(await field('intervalHours').inputValue(), '0');
  assert.equal(await field('intervalMinutes').inputValue(), '15');
  await field('preview').click();
  await page.locator('[data-schedule-preview] li').nth(4).waitFor();
  await field('prompt').fill('Summarize recent activity');
  await dialog.locator('.sch-advanced summary').click();
  await field('overlap').selectOption('queue');
  await field('misfire').selectOption('run_once');
  await field('verifyPath').fill('save.test.js');
  await field('verifyBehavior').fill('Value survives reload');
  await field('activate').check();
  await page.locator('[data-schedule-save]').click();
  await status(label('활성', 'Active')).waitFor();
  assert.equal(app.engine.snapshot().schedules[0].target.accountId, 'fixture-work');
  assert.equal(app.engine.snapshot().schedules[0].target.fallbackAccountId,'second');
  assert.deepEqual(app.engine.snapshot().schedules[0].verification, { path: 'save.test.js', behavior: 'Value survives reload' });
  await action('pause').click();
  await status(label('일시정지됨', 'Paused')).waitFor();
  await action('edit').click();
  await field('preset').selectOption('0 9 * * 1-5');
  assert.equal(await field('kind').inputValue(), 'cron');
  await field('clockHour').fill('9');
  await field('clockMinute').fill('30');
  await field('clockMinute').press('Tab');
  assert.equal(await field('expression').inputValue(), '30 9 * * 1-5');
  await field('timeZone').fill('Asia/Seoul');
  await field('preview').click();
  await page.locator('[data-schedule-preview] li').nth(4).waitFor();
  await page.locator('[data-schedule-save]').click();
  const summary = page.locator('.schedule-target').filter({ hasText: /09:30.*Asia\/Seoul/ });
  await summary.waitFor();
  assert.doesNotMatch(await summary.textContent(), /30 9 \* \* 1-5/);
  await action('resume').click();
  await status(label('활성', 'Active')).waitFor();
  await page.locator('.schedule-countdown').filter({ hasText: /\d+:\d{2}:\d{2}/ }).waitFor();
  await action('pause').click();
  await status(label('일시정지됨', 'Paused')).waitFor();
  await action('run').click();
  await action('history').click();
  await dialog.getByText(label('즉시 실행', 'Run now'), { exact: true }).waitFor();
  await dialog.getByText(label('시작 중', 'Starting'), { exact: true }).waitFor();
  await app.finish();
  await dialog.locator('.schedule-runs details summary').click();
  await dialog.getByText('Fixture summary').waitFor();
  await dialog.locator('[data-schedule-verify]').click();
  const verification = dialog.filter({ has: page.locator('[data-session-verification]') });
  await verification.getByText(label('아직 테스트 파일 실행 이력이 없습니다.', 'No test file runs yet.')).waitFor();
  await verification.locator('[data-drw-close]').first().click();
  const archivedConversation = dialog.locator('[data-schedule-session="archived-session"]');
  await archivedConversation.waitFor();
  assert.equal(await archivedConversation.getAttribute('href'), '#recent:archived-session:chat');
  await page.locator('.schedule-card dd .schedule-badge.ok').waitFor();
  const reconnect = app.reconnected();
  await app.disconnect();
  const { id, revision } = app.engine.snapshot().schedules[0];
  await app.engine.update(id, revision, { name: 'Updated while offline' });
  await page.locator('.schedule-card h3').getByText('Updated while offline', { exact: true }).waitFor();
  await reconnect;
  await archivedConversation.click();
  await page.waitForURL(url => url.hash === '#recent:archived-session:chat');
  await page.goto(app.url + '/?t=fixture&open=schedules');
  app.cli.available = false;
  await app.disconnect();
  await page.getByText(label('스케줄 실행기를 사용할 수 없습니다.', 'The schedule runner is unavailable.')).waitFor();
  assert.ok(await action('resume').isDisabled());
  assert.ok(await action('run').isDisabled());
  assert.deepEqual(errors, []);
}

(async () => {
  const browser = await chromium.launch({ headless: true });
  try {
    for (const lang of ['ko', 'en']) {
      for (const theme of ['light', 'dark']) {
        const app = await fixture(lang);
        const page = await browser.newPage();
        page.setDefaultTimeout(8000);
        try {
          await check(page, app, lang, theme);
          console.log(`PASS ${lang}/${theme}: create, preview, edit, resume, pause, run, history, reconnect and unavailable runner`);
        } finally {
          await page.close();
          await app.close();
        }
      }
    }
  } finally {
    await browser.close();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });

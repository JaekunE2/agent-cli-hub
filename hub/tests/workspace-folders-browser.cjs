'use strict';

const assert = require('node:assert/strict');
const { chromium, devices } = require(process.env.HUB_PLAYWRIGHT || 'playwright');
const fixture = require('./workspace-folder-browser-fixture.cjs');
const header = '#bar [data-workspace-folder]';
const detail = '[data-folder-detail]';
const side = (id) => `#side [data-key="term:${id}"]`;
const shown = (page, selector, value) => page.locator(selector).filter({ hasText: value }).first().waitFor();
const waitTitle = (page, selector, value) => page.waitForFunction(([s, v]) => document.querySelector(s)?.title.includes(v), [selector, value]);

async function web(page, app) {
  await page.goto(`${app.url}/?t=fixture&open=t:1&tab=chat`);
  await waitTitle(page, header, app.main);
  await shown(page, '.session-actions [data-workspace-folder]:visible', 'Main');
  await page.locator(header).click();
  await shown(page, detail, app.main);
  await page.locator('[data-folder-main]').fill(app.other);
  await page.locator('[data-folder-ref]').fill(app.ref);
  await page.locator('[data-folder-add]').click();
  await page.locator('[data-folder-ref]').fill(app.native);
  await page.locator('[data-folder-ref]').press('Enter');
  await page.getByRole('button', { name: '폴더 설정 저장' }).click();
  await shown(page, detail, '참조 폴더 2');
  await waitTitle(page, header, '참조 2개');
  await waitTitle(page, header, app.other);
  await page.locator('[data-folder-main]').fill(app.main);
  await page.locator('[data-folder-remove="1"]').click();
  await page.getByRole('button', { name: '폴더 설정 저장' }).click();
  await shown(page, detail, '참조 폴더 1');
  await shown(page, detail, app.ref);
  await waitTitle(page, header, '신뢰됨');
  await waitTitle(page, '.session-actions [data-workspace-folder]', '신뢰됨');
  await page.locator('[data-drw-close]').click();
  await page.locator(`${side(2)} .srow-open`).click();
  await waitTitle(page, header, app.other);
  assert.ok(!(await page.locator(header).getAttribute('title')).includes(app.main));

  await page.locator('[data-key="system"]').click();
  assert.equal(await page.locator('[data-systab="trusted-folders"]').count(), 0);
}

async function codeAndChat(page, app) {
  await page.goto(`${app.url}/?t=fixture&open=t:1&tab=chat`);
  await waitTitle(page, header, app.main);
  await page.evaluate((cwd) => window.HUB_CODE.open({ cwd }), app.main);
  const openFile = page.locator('[data-cw-open="notes.txt"]');
  const editor = page.locator('[data-cw-ta]');
  await openFile.click();
  await page.waitForFunction(() => document.querySelector('[data-cw-ta]').value === 'Main');
  await editor.fill('unsaved change');
  await page.locator('[data-cw-change-root]').press('Enter');
  await page.waitForFunction((root) => document.querySelector('#fpPathIn')?.value === root, app.main);
  await page.locator('#fpPathIn').fill(app.other);
  await page.locator('#fpSelectBtn').click();
  await shown(page, '[data-cw-root-path]', app.other);
  await openFile.click();
  await page.waitForFunction(() => document.querySelector('[data-cw-ta]').value === 'Second');
  await page.locator('[data-cw-switch]').first().click();
  assert.equal(await editor.inputValue(), 'unsaved change');
  await page.locator('[data-cw-close-tab]').first().click();
  await page.click('.hub-confirm [value=cancel]');
  assert.equal(await editor.inputValue(), 'unsaved change');
  await page.locator('[data-drw-close]').click();
  await page.keyboard.press('Escape');
  assert.equal(await editor.inputValue(), 'unsaved change');
  await page.locator('[data-cw-close-tab]').first().click();
  await page.click('.hub-confirm [value=ok]');
  await page.locator('[data-drw-close]').click();
  await waitTitle(page, header, app.main);
  assert.equal(await page.locator('.xterm').count(), 0);
  const prompt = page.locator('[data-chat-prompt]');
  await prompt.fill('Continue in the same terminal');
  const pending = page.waitForRequest('**/api/term/send');
  await page.locator('.chat-comp-host .chat-reply-in button.primary').click();
  const sent = (await pending).postDataJSON();
  assert.equal(sent.id, '1');
  assert.equal(sent.text, 'Continue in the same terminal');
  await page.waitForFunction(() => !document.querySelector('[data-chat-prompt]')?.value);

  await page.route('**/api/term/send', (route) => route.fulfill({
    status: 409, json: { ok: false, error: 'CLI starting', delivery: 'not-sent' },
  }));
  await prompt.fill('Keep this draft');
  await page.locator('.chat-comp-host .chat-reply-in button.primary').click();
  await shown(page, '[data-chat-send-note]', '전송 실패 · CLI starting');
  assert.equal(await prompt.inputValue(), 'Keep this draft');
}

async function native(page, app) {
  await page.addInitScript(({ main, paths }) => {
    window.__TAURI_INTERNALS__ = { invoke: async (command, args) => {
      if (command !== 'pick_folder') return;
      if (args.initialPath !== main) throw new Error('Incorrect native picker initial path');
      return paths.shift();
    } };
  }, { main: app.main, paths: [app.native, app.secondNative, null] });
  await page.goto(`${app.url}/?t=fixture&open=t:1&tab=dock`);
  await page.locator(header).click();
  for (const path of [app.native, app.secondNative]) {
    await page.getByRole('button', { name: 'Browse Folder', exact: true }).last().click();
    await shown(page, '[data-folder-draft]', path);
  }
  const draft = page.locator('[data-folder-ref]');
  await draft.fill(app.ref);
  await page.getByRole('button', { name: 'Browse Folder', exact: true }).last().click();
  await page.waitForFunction(() => !document.querySelector('.folder-editor fieldset').disabled);
  assert.equal(await draft.inputValue(), app.ref);
  assert.equal(await page.locator('[data-folder-draft] li').count(), 2);
  await draft.clear();
  await page.getByRole('button', { name: 'Save folders', exact: true }).click();
  await shown(page, detail, 'Reference folders 2');
  await shown(page, detail, app.native);
  await page.locator('[data-drw-close]').click();

  let release, requested;
  const gate = new Promise((resolve) => { release = resolve; });
  const waiting = new Promise((resolve) => { requested = resolve; });
  await page.route('**/api/sessions/term%3A1/folders', async (route) => {
    requested();
    await gate;
    await route.abort();
  });
  await page.locator(header).click();
  await waiting;
  try {
    // Keep the drawer request in flight while navigating through the app router.
    await page.evaluate(() => select({ kind: 'term', id: '2' }));
    await waitTitle(page, header, app.other);
    await page.locator('[data-folder-detail]').waitFor({ state: 'detached' });
    await page.locator(header).click();
    await shown(page, detail, app.other);
  } finally { release(); }
  assert.ok(!(await page.locator(detail).innerText()).includes(app.main));
}

async function remote(page, app) {
  await page.goto(`${app.url.replace('127.0.0.1', 'ach-fixture.test')}/?t=fixture&open=t:1&tab=dock`);
  await page.locator('[data-session-views]').waitFor();
  assert.ok(!(await page.locator(header).getAttribute('title')).includes(app.main));
  await page.locator('[data-session-views]').click();
  await page.getByRole('menuitem', { name: 'Reference folder settings', exact: true }).click();
  await shown(page, detail, 'Reference folders 2');
  assert.equal(await page.locator('[data-folder-main]').count(), 0);
  assert.ok(!(await page.locator(detail).innerText()).includes(app.native));
}

(async () => {
  const browser = await chromium.launch({ channel: 'chrome',
    args: ['--no-proxy-server', '--host-resolver-rules=MAP ach-fixture.test 127.0.0.1'] });
  try {
    for (const [language, scenarios] of [['ko', [web, codeAndChat]], ['en', [native, remote]]]) {
      const app = await fixture(language);
      try {
        for (const scenario of scenarios) {
          const page = await browser.newPage(scenario === remote ? devices['Pixel 7'] : {});
          page.setDefaultTimeout(10000);
          const errors = [];
          page.on('pageerror', (error) => errors.push(error.message));
          try { await scenario(page, app); assert.deepEqual(errors, []); }
          finally { await page.close(); }
        }
        assert.deepEqual(app.errors, []);
      } finally { await app.close(); }
    }
    console.log('PASS Chrome: folder settings, file tree root changes with open drafts, chat without terminal panel, and known send failure');
  } finally { await browser.close(); }
})().catch((error) => { console.error(error); process.exitCode = 1; });

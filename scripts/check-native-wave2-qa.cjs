'use strict';

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');
const assert = require('node:assert/strict');
const startServer = require('./native-server-fixture.cjs');
const seedUi = require('./native-ui-fixture.cjs');
const { chromium } = require('../hub/node_modules/playwright');

async function main() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'hub-wave2-qa-'));
  const key = crypto.randomUUID();
  fs.writeFileSync(path.join(dir, '.token'), key, { flag: 'wx' });
  seedUi(dir, true);

  const prevEnv = {
    USERPROFILE: process.env.USERPROFILE,
    HOME: process.env.HOME,
    APPDATA: process.env.APPDATA,
    LOCALAPPDATA: process.env.LOCALAPPDATA,
  };
  Object.assign(process.env, { USERPROFILE: dir, HOME: dir, APPDATA: dir, LOCALAPPDATA: dir });

  let server = null;
  let browser = null;
  const results = {};
  try {
    server = await startServer(dir, key, null, null, true);
    const headers = { 'x-token': key, 'content-type': 'application/json' };

    // #22: /api/ui-prefs shortcuts round-trip & invalid-key rejection
    const savePrefs = await server.api('ui-prefs', {
      method: 'POST',
      headers,
      body: JSON.stringify({
        shortcuts: {
          cmdPalette: 'Ctrl+Shift+K',
          __proto__: 'Ctrl+X',
          constructor: 'Ctrl+Y',
          'bad key!': 'Ctrl+Z',
        },
      }),
    });
    assert.equal(savePrefs.status, 200, 'ui-prefs POST status');
    const getPrefs = await (await server.api('ui-prefs', { headers: { 'x-token': key } })).json();
    const sc = getPrefs.prefs?.shortcuts || getPrefs.shortcuts || {};
    assert.equal(sc.cmdPalette, 'Ctrl+Shift+K', 'cmdPalette shortcut should persist: ' + JSON.stringify(getPrefs));
    assert.equal(Object.hasOwn(sc, '__proto__'), false, '__proto__ rejected');
    assert.equal(Object.hasOwn(sc, 'constructor'), false, 'constructor rejected');
    assert.equal(Object.hasOwn(sc, 'bad key!'), false, 'invalid key rejected');
    // clear
    await server.api('ui-prefs', { method: 'POST', headers, body: JSON.stringify({ shortcuts: null }) });
    const clearedPrefs = await (await server.api('ui-prefs', { headers: { 'x-token': key } })).json();
    assert.equal(Object.keys(clearedPrefs.prefs?.shortcuts || clearedPrefs.shortcuts || {}).length, 0, 'shortcuts cleared');
    results.uiPrefsShortcuts = 'ok';

    // #26: /api/calendar/task add -> edit -> delete
    const addTask = await server.api('calendar/task/add', {
      method: 'POST',
      headers,
      body: JSON.stringify({ title: 'Wave2 일정 테스트', date: '2026-12-30', tags: ['wave2'] }),
    });
    assert.equal(addTask.status, 200, 'calendar/task/add status: ' + await addTask.clone().text());
    const cal1 = await (await server.api('calendar', { headers: { 'x-token': key } })).json();
    const added = (cal1.items || []).find((it) => it.title?.includes('Wave2 일정 테스트'));
    assert.ok(added?.id, 'added task found in /api/calendar');

    const editTask = await server.api('calendar/task', {
      method: 'POST',
      headers,
      body: JSON.stringify({ id: added.id, action: 'edit', title: 'Wave2 수정 완료', date: '2026-12-31', tags: ['done'] }),
    });
    const editJson = await editTask.json();
    assert.equal(editTask.status, 200, 'calendar/task edit status: ' + JSON.stringify(editJson));
    assert.ok(editJson.id, 'edit returns new task id');

    const delTask = await server.api('calendar/task', {
      method: 'POST',
      headers,
      body: JSON.stringify({ id: editJson.id, action: 'delete' }),
    });
    assert.equal(delTask.status, 200, 'calendar/task delete status');
    const cal2 = await (await server.api('calendar', { headers: { 'x-token': key } })).json();
    assert.equal((cal2.items || []).some((it) => it.id === editJson.id), false, 'deleted task removed');
    results.calendarTaskCrud = 'ok';

    // #27 + OMH-12(J3): /api/schedules create -> hold -> release
    const createSch = await server.api('schedules', {
      method: 'POST',
      headers,
      body: JSON.stringify({
        name: 'Wave2 Hold Test',
        prompt: 'ping',
        trigger: { kind: 'cron', expression: '0 9 * * *', timeZone: 'Asia/Seoul' },
        target: { cli: 'codex', cwd: dir },
      }),
    });
    const createJson = await createSch.json();
    if (createSch.status === 200 || createSch.status === 201) {
      const item = createJson.item || createJson.schedule || createJson;
      const holdRes = await server.api(`schedules/${encodeURIComponent(item.id)}/hold`, {
        method: 'POST',
        headers,
        body: JSON.stringify({ revision: item.revision, held: true, holdUntil: null }),
      });
      const holdJson = await holdRes.json();
      assert.equal(holdRes.status, 200, 'schedule hold status: ' + JSON.stringify(holdJson));
      const heldItem = holdJson.item || holdJson.schedule || holdJson;
      assert.equal(heldItem.held, true, 'held should be true');
      assert.equal(heldItem.state, item.state, 'state preserved while held');

      const relRes = await server.api(`schedules/${encodeURIComponent(item.id)}/hold`, {
        method: 'POST',
        headers,
        body: JSON.stringify({ revision: heldItem.revision, held: false, holdUntil: null }),
      });
      const relJson = await relRes.json();
      assert.equal(relRes.status, 200, 'schedule release status');
      const relItem = relJson.item || relJson.schedule || relJson;
      assert.equal(Boolean(relItem.held), false, 'held should be cleared');
      results.scheduleHold = { state: heldItem.state, held: true, released: true };
    } else {
      results.scheduleHold = { skippedCreateStatus: createSch.status, body: createJson };
    }

    // #35: /api/projects/cli-options effort labels without Korean gloss
    const optRes = await server.api('projects/cli-options', { headers: { 'x-token': key } });
    assert.equal(optRes.status, 200, 'cli-options status');
    const optJson = await optRes.json();
    const badEfforts = [];
    for (const [cli, cfg] of Object.entries(optJson.options || {})) {
      for (const ef of cfg.efforts || []) {
        if (ef.id && /[가-힣]/.test(ef.label || '')) badEfforts.push({ cli, ef });
      }
    }
    assert.equal(badEfforts.length, 0, 'Korean gloss found in effort labels: ' + JSON.stringify(badEfforts));
    results.effortLabelsClean = true;

    // Playwright UI checks (1280px & 390px)
    browser = await chromium.launch({ headless: true });
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 860 } });
    const page = await ctx.newPage();
    const consoleErrors = [];
    const pageErrors = [];
    page.on('console', (m) => { if (m.type() === 'error') consoleErrors.push(new URL(m.location().url || page.url()).pathname.split('/').slice(0,4).join('/') + ':' + m.location().lineNumber); });
    page.on('pageerror', (e) => pageErrors.push(String(e)));

    const base = `http://127.0.0.1:${server.port}`;
    await page.goto(`${base}/?t=${encodeURIComponent(key)}`, { waitUntil: 'domcontentloaded' });
    await page.waitForSelector('#side', { timeout: 10000 });
    await page.waitForTimeout(400);

    // #23: #btnMultiMonitor absent
    assert.equal(await page.locator('#btnMultiMonitor').count(), 0, '#btnMultiMonitor should be removed');
    results.multiMonitorRemoved = true;

    // #22: #btnShortcuts visible & opens modal, Esc closes
    const scBtn = page.locator('#btnShortcuts');
    assert.equal(await scBtn.isVisible(), true, '#btnShortcuts should be visible');
    await scBtn.click();
    await page.waitForSelector('.drw-backdrop', { timeout: 5000 });
    await page.keyboard.press('Escape');
    await page.waitForTimeout(150);
    assert.equal(await page.locator('.drw-backdrop').count(), 0, 'Esc should close shortcuts modal');
    results.shortcutsModalOk = true;

    // #4: #srvStatusPop has no AGY quota or Node runtime rows
    await page.locator('#brandHome').click();
    await page.waitForSelector('#srvStatusPop', { timeout: 5000 });
    const popText = await page.locator('#srvStatusPop').innerText();
    assert.equal(/Antigravity 쿼터/.test(popText), false, 'AGY quota row should be removed from popover');
    assert.equal(/실행 환경 · Hub \/ PTY/.test(popText), false, 'Node runtime row should be removed from popover');
    await page.keyboard.press('Escape');
    await page.waitForTimeout(100);
    results.serverPopoverSlim = true;

    // #36: HUB_TOOLS_MENU.build 4 categories + no 채팅 미니맵
    const toolsCheck = await page.evaluate(() => {
      const grouped = window.HUB_TOOLS_MENU?.build?.([
        { label: '작업 완료 후 실행', onClick() {} },
        { label: '최근 작업 요약', onClick() {} },
        { label: '그룹 위키', onClick() {} },
        { label: '작업 폴더 백업', onClick() {} },
        { label: '채팅 미니맵', onClick() {} },
      ]) || [];
      return {
        headings: grouped.filter((x) => x.heading).map((x) => x.heading),
        hasMinimap: grouped.some((x) => x.label === '채팅 미니맵'),
        hasDesc: grouped.some((x) => x.desc),
      };
    });
    assert.equal(toolsCheck.headings.length, 4, 'Expected 4 tool categories: ' + JSON.stringify(toolsCheck));
    assert.equal(toolsCheck.hasMinimap, false, '채팅 미니맵 should be dropped');
    assert.equal(toolsCheck.hasDesc, true, 'tool items should include desc');
    results.toolsMenuOk = toolsCheck;

    // #3: HUB_GOAL_UI.parseNonBottomPrompt handles Codex modal above composer/footer
    const goalCheck = await page.evaluate(() => window.HUB_GOAL_UI?.parseNonBottomPrompt?.([
      'Replace goal?',
      'New objective: Fix Wave 2',
      '› 1. Replace',
      '  2. Keep current goal',
      '› ',
      'gpt-5.4 · 95% left · ? for shortcuts',
    ]));
    assert.ok(goalCheck && goalCheck.choices?.length === 2, 'parseNonBottomPrompt failed: ' + JSON.stringify(goalCheck));
    results.goalModalParsed = { choices: goalCheck.choices.length, selectedIndex: goalCheck.selectedIndex };

    // #56: wave2-polish.css rules loaded (bundled into /hub-bundle-*.css) & 4 themes render cleanly
    const sheetLoaded = await page.evaluate(() => {
      for (const s of document.styleSheets) {
        try {
          for (const r of s.cssRules) {
            if (r.cssText && r.cssText.includes('.mm-desc-pane')) return true;
          }
        } catch {}
      }
      return false;
    });
    assert.equal(sheetLoaded, true, 'wave2-polish.css (.mm-desc-pane rule) should be loaded');
    const themeStats = {};
    for (const theme of ['light', 'dark', 'black', 'matrix']) {
      await page.evaluate((th) => { document.documentElement.dataset.theme = th; }, theme);
      await page.waitForTimeout(80);
      themeStats[theme] = await page.evaluate(() => {
        const st = getComputedStyle(document.documentElement);
        return {
          diagStrong: st.getPropertyValue('--diag-ink-strong').trim(),
          calColor: st.getPropertyValue('--calendar-color').trim(),
          overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
        };
      });
      assert.ok(themeStats[theme].overflow <= 0, `Overflow in ${theme}: ${themeStats[theme].overflow}`);
    }
    results.themes = themeStats;

    // #9: #homeLists stretch & scroll check (if on home)
    results.homeLists = await page.evaluate(() => {
      const el = document.getElementById('homeLists');
      if (!el) return null;
      return { alignItems: getComputedStyle(el).alignItems };
    });

    // #17: Mobile 390x844 overflow <= 0
    await page.setViewportSize({ width: 390, height: 844 });
    await page.waitForTimeout(150);
    const mobileOverflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    assert.ok(mobileOverflow <= 0, 'Mobile 390px overflow: ' + mobileOverflow);
    results.mobileOverflow = mobileOverflow;

    assert.equal(pageErrors.length, 0, 'Page errors: ' + JSON.stringify(pageErrors));
    results.pageErrors = pageErrors.length;
    assert.deepEqual(consoleErrors, [], 'Console errors: ' + JSON.stringify(consoleErrors));
    results.consoleErrors = consoleErrors;
    console.log('WAVE2_QA_OK', JSON.stringify(results));
  } finally {
    if (browser) await browser.close();
    if (server) await server.stop(true);
    Object.assign(process.env, prevEnv);
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

main().catch((e) => { console.error(e); process.exit(1); });

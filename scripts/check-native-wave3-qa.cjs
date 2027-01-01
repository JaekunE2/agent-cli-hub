'use strict';

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');
const assert = require('node:assert/strict');
const startServer = require('./native-server-fixture.cjs');
const seedUi = require('./native-ui-fixture.cjs');
const { chromium } = require('../hub/node_modules/playwright');

// 1x1 valid PNG
const TINY_PNG_B64 = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';

async function main() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'hub-wave3-qa-'));
  const backupDir = path.join(dir, 'backup-drive');
  fs.mkdirSync(backupDir, { recursive: true });
  const key = crypto.randomUUID();
  fs.writeFileSync(path.join(dir, '.token'), key, { flag: 'wx' });
  seedUi(dir, true);

  const mock=await require('./native-diagnostics-mock.cjs')(dir,key);
  const prevEnv = {
    NO_PROXY: process.env.NO_PROXY,
    no_proxy: process.env.no_proxy,
    USERPROFILE: process.env.USERPROFILE,
    HOME: process.env.HOME,
    APPDATA: process.env.APPDATA,
    LOCALAPPDATA: process.env.LOCALAPPDATA,
    HUB_DISCORD_WEBHOOK_ALLOW_LOCAL: process.env.HUB_DISCORD_WEBHOOK_ALLOW_LOCAL,
  };
  Object.assign(process.env, {
    NO_PROXY:'127.0.0.1,localhost',
    no_proxy:'127.0.0.1,localhost',
    USERPROFILE: dir,
    HOME: dir,
    APPDATA: dir,
    LOCALAPPDATA: dir,
    HUB_DISCORD_WEBHOOK_ALLOW_LOCAL: '1',
  });

  let server = null;
  let browser = null;
  const results = {};
  try {
    server = await startServer(dir, key, null, null, 'side');
    const headers = { 'x-token': key, 'content-type': 'application/json' };

    // #61 + K5: /api/system/verify-integrity
    const intRes = await server.api('system/verify-integrity', { headers: { 'x-token': key } });
    assert.equal(intRes.status, 200, 'verify-integrity status');
    const intJson = await intRes.json();
    assert.ok(['dev', 'installed'].includes(intJson.mode), 'mode valid: ' + JSON.stringify(intJson));
    assert.equal(typeof intJson.restartPending, 'boolean', 'restartPending boolean');
    assert.ok(intJson.audit && intJson.audit.checkedAt, 'audit summary present');
    assert.equal(intJson.ok,true,'unexpected missing or changed files: '+[...intJson.missing,...intJson.modified].join(','));
    assert.ok(intJson.checked >= 3 && intJson.checked===intJson.okCount);
    results.integrity = { mode: intJson.mode, checked: intJson.checked, okCount: intJson.okCount, restartPending: intJson.restartPending };

    // #29: /api/system/update exposes live progress & restartPending
    const updRes = await server.api('system/update', { headers: { 'x-token': key } });
    assert.equal(updRes.status, 200, 'system/update status');
    const updJson = await updRes.json();
    assert.equal(typeof updJson.restartPending, 'boolean', 'update restartPending');
    assert.ok(updJson.progress && typeof updJson.progress.active === 'boolean', 'update progress object');
    assert.ok(updJson.local && typeof updJson.local.isGitRepo === 'boolean', 'update local.isGitRepo');
    results.updateApi = { restartPending: updJson.restartPending, isGitRepo: updJson.local.isGitRepo, hasPreflight: Boolean(updJson.preflight) };

    // #33: real Rust report generation with isolated CHBook and Discord receivers.
    results.diagnosticsReport=await require('./native-diagnostics-check.cjs')({
      server,headers,dir,key,mock,png:TINY_PNG_B64,
    });

    // #15: /api/session/backup validate & traversal reject
    const valOk = await (await server.api('session/backup', {
      method: 'POST', headers, body: JSON.stringify({ action: 'validate', folder: backupDir }),
    })).json();
    assert.equal(valOk.ok, true, 'validate ok: ' + JSON.stringify(valOk));
    assert.equal(valOk.writable, true);

    const valBad = await (await server.api('session/backup', {
      method: 'POST', headers, body: JSON.stringify({ action: 'validate', folder: 'relative/../bad' }),
    })).json();
    assert.equal(valBad.ok, false, 'traversal rejected');
    results.backupValidate = { ok: valOk.ok, writable: valOk.writable, freeBytes: valOk.freeBytes, rejectedTraversal: !valBad.ok };

    // #12: /api/remote-cli/ls rejects shell injection cleanly
    const lsBad = await server.api('remote-cli/ls', {
      method: 'POST', headers, body: JSON.stringify({ hostId: 'missing', path: '/tmp;rm -rf /' }),
    });
    assert.equal(lsBad.status, 400, 'shell injection must return 400');
    results.remoteLsInjectionRejected = true;

    // Playwright UI checks (1280px & 390px)
    browser = await chromium.launch({ headless: true, args:['--disable-gpu'] });
    const page = await browser.newPage({ viewport: { width: 1280, height: 860 }, serviceWorkers:'block' });
    page.setDefaultTimeout(10000);
    await page.route('**/*',r=>new URL(r.request().url()).origin==='http://127.0.0.1:'+server.port?r.continue():r.abort());
    const consoleErrors = [];
    const pageErrors = [];
    page.on('console', (m) => { if (m.type() === 'error') consoleErrors.push(new URL(m.location().url || page.url()).pathname.split('/').slice(0,4).join('/') + ':' + m.location().lineNumber); });
    page.on('pageerror', (e) => pageErrors.push(String(e)));

    await page.goto(`http://127.0.0.1:${server.port}/?t=${encodeURIComponent(key)}`, { waitUntil: 'domcontentloaded' });
    await page.waitForSelector('#side', { timeout: 10000 });
    await page.waitForTimeout(450);

    // #61 & #33 live in Settings > System.
    await page.evaluate(() => select({ kind: 'appearance', focusSection: 'system' }));
    await page.locator('#sgSystem').waitFor({ state: 'visible' });
    assert.equal(await page.locator('#btnBugReport').isVisible(), true, '#btnBugReport visible');
    assert.equal(await page.locator('#btnHubCheck').isVisible(), true, '#btnHubCheck visible');

    await page.locator('#btnHubCheck').click();
    await page.waitForSelector('.drw-backdrop', { timeout: 5000 });
    await page.waitForFunction(() => /개발 모드|설치 모드/.test(document.querySelector('.drw-backdrop')?.innerText || ''), null, { timeout: 5000 });
    const checkTxt = await page.locator('.drw-backdrop').innerText();
    assert.ok(/개발 모드|설치 모드/.test(checkTxt), 'integrity drawer shows mode');
    await page.keyboard.press('Escape');
    await page.waitForTimeout(150);

    for(const width of [1280,390]){
      await require('./native-diagnostics-ui.cjs')(page,width,mock,TINY_PNG_B64);
    }
    results.integrityAndBugDrawersOk = true;

    // #8 & #28: addon-gate & F_Converter built-in
    const addonCheck = await page.evaluate(() => ({
      chbook: window.HUB_ADDONS?.isChbookConfigured?.(),
      drive: window.HUB_ADDONS?.isDriveConnected?.(),
      convertAlwaysOn: window.HUB_ADDONS?.isAddonEnabled?.('convert'),
      bestUrl: window.HUB_PHONE_UI?.pickBestUrl?.([
        'http://192.168.0.5:7777',
        'https://my-pc.tail1234.ts.net',
        'https://relay.example.com',
      ])?.url,
    }));
    assert.equal(addonCheck.convertAlwaysOn, true, 'F_Converter must stay enabled');
    assert.equal(addonCheck.bestUrl, 'https://my-pc.tail1234.ts.net', 'Tailscale HTTPS must rank #1');
    results.addonAndPhone = addonCheck;

    // Mobile 390x844 overflow <= 0
    await page.setViewportSize({ width: 390, height: 844 });
    await page.waitForTimeout(150);
    const mobileOverflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    assert.ok(mobileOverflow <= 0, 'Mobile 390px overflow: ' + mobileOverflow);
    results.mobileOverflow = mobileOverflow;

    assert.equal(pageErrors.length, 0, 'Page errors: ' + JSON.stringify(pageErrors));
    results.pageErrors = pageErrors.length;
    assert.deepEqual(consoleErrors, [], 'Console errors: ' + JSON.stringify(consoleErrors));
    results.consoleErrors = consoleErrors;
    console.log('WAVE3_QA_OK', JSON.stringify(results));
  } finally {
    if (browser) await browser.close();
    if (server) await server.stop(true);
    await mock.close();
    for (const [name,value] of Object.entries(prevEnv)) {
      if (value===undefined) delete process.env[name]; else process.env[name]=value;
    }
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

main().catch((e) => { console.error(e); process.exit(1); });

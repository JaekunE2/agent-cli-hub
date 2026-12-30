'use strict';

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const http = require('node:http');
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

  // Mock local Discord webhook receiver
  let discordHits = 0;
  let discordContentType = '';
  let discordBodyBytes = 0;
  const mockDiscord = http.createServer((req, res) => {
    discordHits++;
    discordContentType = req.headers['content-type'] || '';
    let n = 0;
    req.on('data', (c) => { n += c.length; });
    req.on('end', () => {
      discordBodyBytes = n;
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end('{"id":"mock-msg"}');
    });
  });
  await new Promise((r) => mockDiscord.listen(0, '127.0.0.1', r));
  const discordPort = mockDiscord.address().port;

  const prevEnv = {
    USERPROFILE: process.env.USERPROFILE,
    HOME: process.env.HOME,
    APPDATA: process.env.APPDATA,
    LOCALAPPDATA: process.env.LOCALAPPDATA,
    HUB_DISCORD_WEBHOOK_ALLOW_LOCAL: process.env.HUB_DISCORD_WEBHOOK_ALLOW_LOCAL,
  };
  Object.assign(process.env, {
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
    server = await startServer(dir, key, null, null, true);
    const headers = { 'x-token': key, 'content-type': 'application/json' };

    // #61 + K5: /api/system/verify-integrity
    const intRes = await server.api('system/verify-integrity', { headers: { 'x-token': key } });
    assert.equal(intRes.status, 200, 'verify-integrity status');
    const intJson = await intRes.json();
    assert.ok(['dev', 'installed'].includes(intJson.mode), 'mode valid: ' + JSON.stringify(intJson));
    assert.equal(typeof intJson.restartPending, 'boolean', 'restartPending boolean');
    assert.ok(intJson.audit && intJson.audit.checkedAt, 'audit summary present');
    results.integrity = { mode: intJson.mode, checked: intJson.checked, okCount: intJson.okCount, restartPending: intJson.restartPending };

    // #29: /api/system/update exposes live progress & restartPending
    const updRes = await server.api('system/update', { headers: { 'x-token': key } });
    assert.equal(updRes.status, 200, 'system/update status');
    const updJson = await updRes.json();
    assert.equal(typeof updJson.restartPending, 'boolean', 'update restartPending');
    assert.ok(updJson.progress && typeof updJson.progress.active === 'boolean', 'update progress object');
    assert.ok(updJson.local && typeof updJson.local.isGitRepo === 'boolean', 'update local.isGitRepo');
    results.updateApi = { restartPending: updJson.restartPending, isGitRepo: updJson.local.isGitRepo, hasPreflight: Boolean(updJson.preflight) };

    // #33: forged image rejected with 400
    const forgedRes = await server.api('diagnostics/report', {
      method: 'POST',
      headers,
      body: JSON.stringify({
        note: 'forged test',
        attachments: [{ name: 'fake.png', mime: 'image/png', dataBase64: Buffer.from('not a real png!').toString('base64') }],
      }),
    });
    assert.equal(forgedRes.status, 400, 'forged png must return 400');

    // #33: valid PNG + secret scrubbing + CHBook staging + mock Discord multipart
    const repRes = await server.api('diagnostics/report', {
      method: 'POST',
      headers,
      body: JSON.stringify({
        note: `error check Bearer secret-token-12345 ${key}`,
        attachments: [{ name: 'ok.png', mime: 'image/png', dataBase64: TINY_PNG_B64 }],
        stageChbook: true,
        sendDiscord: true,
        webhookUrl: `http://127.0.0.1:${discordPort}/api/webhooks/123/abc`,
      }),
    });
    const repJson = await repRes.json();
    assert.equal(repRes.status, 200, 'diagnostics/report status: ' + JSON.stringify(repJson));
    assert.equal(repJson.ok, true);
    assert.ok(repJson.zipBytes > 0, 'zipBytes > 0');
    assert.equal(repJson.attachmentCount, 1);
    assert.ok(repJson.scrubbedCount >= 1, 'secrets scrubbed');
    assert.equal(repJson.chbook?.staged, true, 'chbook staged');
    assert.ok(discordHits === 1 && discordContentType.startsWith('multipart/form-data; boundary='), 'discord multipart sent');
    assert.ok(discordBodyBytes > repJson.zipBytes, 'multipart includes zip');
    results.diagnosticsReport = { zipBytes: repJson.zipBytes, scrubbedCount: repJson.scrubbedCount, discordHits, chbookStaged: repJson.chbook?.staged };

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
    browser = await chromium.launch({ headless: true });
    const page = await browser.newPage({ viewport: { width: 1280, height: 860 } });
    const consoleErrors = [];
    const pageErrors = [];
    page.on('console', (m) => { if (m.type() === 'error') consoleErrors.push(m.text()); });
    page.on('pageerror', (e) => pageErrors.push(String(e)));

    await page.goto(`http://127.0.0.1:${server.port}/?t=${encodeURIComponent(key)}`, { waitUntil: 'domcontentloaded' });
    await page.waitForSelector('#side', { timeout: 10000 });
    await page.waitForTimeout(450);

    // #61 & #33 buttons visible & open drawers
    assert.equal(await page.locator('#btnBugReport').isVisible(), true, '#btnBugReport visible');
    assert.equal(await page.locator('#btnHubCheck').isVisible(), true, '#btnHubCheck visible');

    await page.locator('#btnHubCheck').click();
    await page.waitForSelector('.drw-backdrop', { timeout: 5000 });
    await page.waitForFunction(() => /개발 모드|설치 모드/.test(document.querySelector('.drw-backdrop')?.innerText || ''), null, { timeout: 5000 });
    const checkTxt = await page.locator('.drw-backdrop').innerText();
    assert.ok(/개발 모드|설치 모드/.test(checkTxt), 'integrity drawer shows mode');
    await page.keyboard.press('Escape');
    await page.waitForTimeout(150);

    await page.locator('#btnBugReport').click();
    await page.waitForSelector('.drw-backdrop', { timeout: 5000 });
    await page.keyboard.press('Escape');
    await page.waitForTimeout(150);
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
    results.consoleErrors = consoleErrors;
    console.log('WAVE3_QA_OK', JSON.stringify(results));
  } finally {
    if (browser) await browser.close();
    if (server) await server.stop(true);
    mockDiscord.close();
    Object.assign(process.env, prevEnv);
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

main().catch((e) => { console.error(e); process.exit(1); });

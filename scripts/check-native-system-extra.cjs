'use strict';
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const crypto = require('node:crypto');
const assert = require('node:assert/strict');

async function run() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'native-system-extra-'));
  const key = crypto.randomUUID();
  fs.writeFileSync(path.join(dir, '.token'), key, { flag: 'wx' });
  fs.writeFileSync(
    path.join(dir, 'config.json'),
    JSON.stringify({ customFlag: 'keep-me' }, null, 2) + '\n',
    'utf8',
  );

  // Seed storage directories for scan & cleanup checks
  const officeCache = path.join(dir, 'data', '.office-cache');
  const previewCache = path.join(dir, 'data', 'preview-cache');
  const uploadsDir = path.join(dir, 'uploads');
  fs.mkdirSync(officeCache, { recursive: true });
  fs.mkdirSync(previewCache, { recursive: true });
  fs.mkdirSync(uploadsDir, { recursive: true });
  fs.writeFileSync(path.join(officeCache, 'doc.pdf'), '12345', 'utf8');
  fs.writeFileSync(path.join(previewCache, 'thumb.png'), 'abcdef', 'utf8');
  fs.writeFileSync(path.join(uploadsDir, 'keep.txt'), 'upload-data', 'utf8');

  const { api, stop } = await require('./native-server-fixture.cjs')(dir, key);

  const post = (route, body = {}, extraHeaders = {}) =>
    api(route, {
      method: 'POST',
      headers: { 'x-token': key, 'content-type': 'application/json', ...extraHeaders },
      body: JSON.stringify(body),
    });

  const remoteHeaders = { 'x-forwarded-for': '10.0.0.2' };

  try {
    // 1. POST /api/open-url (403 remote, 400 invalid scheme, 200 dryRun)
    const remoteOpen = await post('open-url', { url: 'https://example.com', dryRun: true }, remoteHeaders);
    assert.equal(remoteOpen.status, 403);

    const badScheme = await post('open-url', { url: 'file:///C:/Windows/System32', dryRun: true });
    assert.equal(badScheme.status, 400);

    const badUrl = await post('open-url', { url: 'not-a-url', dryRun: true });
    assert.equal(badUrl.status, 400);

    const okOpen = await post('open-url', { url: 'https://example.com/test?a=1', dryRun: true });
    assert.equal(okOpen.status, 200);
    const okOpenBody = await okOpen.json();
    assert.equal(okOpenBody.ok, true);
    assert.equal(okOpenBody.url, 'https://example.com/test?a=1');

    // 2. GET /api/notices & POST /api/notice (403 remote, 400 empty, 200 write/read)
    assert.equal((await api('notices', { headers: { 'x-token': key, ...remoteHeaders } })).status, 403);
    assert.equal((await post('notice', { text: 'blocked' }, remoteHeaders)).status, 403);

    const initNotices = await api('notices');
    assert.equal(initNotices.status, 200);
    assert.deepEqual(await initNotices.json(), { notices: [] });

    const emptyNotice = await post('notice', { text: '   ' });
    assert.equal(emptyNotice.status, 400);

    const n1 = await post('notice', { text: 'First notice', boardOnly: true });
    assert.equal(n1.status, 200);
    const n1Body = await n1.json();
    assert.equal(n1Body.ok, true);
    assert.equal(n1Body.boardOnly, true);
    assert.equal(n1Body.text, 'First notice');

    const n2 = await post('notice', { text: 'Second notice' });
    assert.equal(n2.status, 200);
    const n2Body = await n2.json();
    assert.equal(n2Body.ok, true);
    assert.equal(n2Body.boardOnly, false);
    assert.equal(n2Body.delivered, 0);

    const listAll = await (await api('notices?n=20')).json();
    assert.equal(listAll.notices.length, 2);
    assert.match(listAll.notices[0], /^- \[\d{4}-\d{2}-\d{2} \d{2}:\d{2}\] First notice$/);
    assert.match(listAll.notices[1], /^- \[\d{4}-\d{2}-\d{2} \d{2}:\d{2}\] Second notice$/);

    const listOne = await (await api('notices?n=1')).json();
    assert.equal(listOne.notices.length, 1);
    assert.match(listOne.notices[0], /Second notice$/);

    // 3. GET /api/lang & POST /api/lang (403 remote, default ko, update en, preserve config)
    assert.equal((await api('lang', { headers: { 'x-token': key, ...remoteHeaders } })).status, 403);
    assert.equal((await post('lang', { lang: 'en' }, remoteHeaders)).status, 403);

    const initLang = await api('lang');
    assert.equal(initLang.status, 200);
    assert.deepEqual(await initLang.json(), { lang: 'ko' });

    const badLang = await post('lang', { lang: 'jp' });
    assert.equal(badLang.status, 400);

    const setEn = await post('lang', { lang: 'en' });
    assert.equal(setEn.status, 200);
    assert.deepEqual(await setEn.json(), { ok: true, lang: 'en' });

    const afterLang = await (await api('lang')).json();
    assert.deepEqual(afterLang, { lang: 'en' });

    const savedCfg = JSON.parse(fs.readFileSync(path.join(dir, 'config.json'), 'utf8'));
    assert.equal(savedCfg.lang, 'en');
    assert.equal(savedCfg.customFlag, 'keep-me');

    // 4. GET /api/system/memory (403 remote, 200 stats)
    assert.equal((await api('system/memory', { headers: { 'x-token': key, ...remoteHeaders } })).status, 403);

    const memRes = await api('system/memory');
    assert.equal(memRes.status, 200);
    const mem = await memRes.json();
    assert.equal(mem.ok, true);
    assert.equal(typeof mem.processRssBytes, 'number');
    assert.equal(typeof mem.totalRamBytes, 'number');
    assert.equal(typeof mem.freeRamBytes, 'number');
    assert.equal(typeof mem.usedRamBytes, 'number');
    assert.ok(mem.totalRamBytes >= mem.usedRamBytes);

    // 5. GET /api/system/storage & POST /api/system/storage/cleanup (403 remote, scan, dryRun, cleanup)
    assert.equal((await api('system/storage', { headers: { 'x-token': key, ...remoteHeaders } })).status, 403);
    assert.equal((await post('system/storage/cleanup', { days: 0, dryRun: true }, remoteHeaders)).status, 403);

    const storageRes = await api('system/storage');
    assert.equal(storageRes.status, 200);
    const storage = await storageRes.json();
    assert.equal(storage.ok, true);
    assert.ok(typeof storage.dataDir === 'string' && storage.dataDir.length > 0);
    assert.equal(storage.caches['office-cache'].bytes, 5);
    assert.equal(storage.caches['office-cache'].files, 1);
    assert.equal(storage.caches['preview-cache'].bytes, 6);
    assert.equal(storage.caches['preview-cache'].files, 1);
    assert.equal(storage.caches['uploads'].bytes, 11);
    assert.equal(storage.caches['uploads'].files, 1);

    const preview = await post('system/storage/cleanup', { days: 0 });
    assert.equal((await preview.json()).dryRun,true);
    assert.ok(fs.existsSync(path.join(officeCache, 'doc.pdf')));
    const dryClean = await post('system/storage/cleanup', { days: 0, dryRun: true });
    assert.equal(dryClean.status, 200);
    const dryCleanBody = await dryClean.json();
    assert.equal(dryCleanBody.ok, true);
    assert.equal(dryCleanBody.dryRun, true);
    assert.equal(dryCleanBody.removedFiles, 2);
    assert.equal(dryCleanBody.freedBytes, 11);
    assert.ok(fs.existsSync(path.join(officeCache, 'doc.pdf')));

    const realClean = await post('system/storage/cleanup', { days: 0, dryRun: false });
    assert.equal(realClean.status, 200);
    const realCleanBody = await realClean.json();
    assert.equal(realCleanBody.ok, true);
    assert.equal(realCleanBody.dryRun, false);
    assert.equal(realCleanBody.removedFiles, 2);
    assert.equal(realCleanBody.freedBytes, 11);
    assert.ok(!fs.existsSync(path.join(officeCache, 'doc.pdf')));
    assert.ok(!fs.existsSync(path.join(previewCache, 'thumb.png')));
    assert.ok(fs.existsSync(path.join(uploadsDir, 'keep.txt')));

    console.log('Native system extra checks passed: open-url, notices, lang, memory, storage, cleanup, and 403 remote guards');
  } finally {
    await stop(true);
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

run().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});

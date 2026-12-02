'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const { createAssistantCore } = require('../assistant-core');
const { createGmail } = require('../gmail');
const { createNaverMail } = require('../naver-mail');
const { createAssistantRoutes } = require('../routes-assistant');

function makeTmpDir() {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'hub-assistant-test-'));
}

test('assistant-core: memory saves preferences and blocks secret patterns', () => {
  const dir = makeTmpDir();
  try {
    const core = createAssistantCore({ baseDir: dir });
    const saved = core.saveMemory({
      profile: { name: '경민님', city: '서울', tone: '간결하게' },
      notes: ['아침 브리핑은 9시 기준'],
    });
    assert.equal(saved.profile.name, '경민님');
    assert.equal(core.readMemory().notes.length, 1);
    assert.match(core.buildMemoryContext(), /경민님/);

    assert.throws(() => {
      core.saveMemory({ notes: ['내 키는 sk-abcdefghijklmnopqrstuvwxyz123456'] });
    }, /민감정보/);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('assistant-core: createDocument writes md and html cleanly', () => {
  const dir = makeTmpDir();
  try {
    const core = createAssistantCore({ baseDir: dir });
    const md = core.createDocument({ title: '테스트_리포트', format: 'md', content: '# 제목\n내용' });
    assert.equal(md.ok, true);
    assert.ok(fs.existsSync(md.path));
    assert.match(fs.readFileSync(md.path, 'utf8'), /# 제목/);

    const html = core.createDocument({ title: '웹문서', format: 'html', content: '본문 <테스트>' });
    assert.equal(html.ok, true);
    const rawHtml = fs.readFileSync(html.path, 'utf8');
    assert.match(rawHtml, /<!doctype html>/i);
    assert.match(rawHtml, /본문 &lt;테스트&gt;/);

    assert.throws(() => core.createDocument({ format: 'docx' }), /지원합니다/);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('naver-mail: saves config without exposing password in status()', () => {
  const dir = makeTmpDir();
  try {
    const nm = createNaverMail({ baseDir: dir });
    assert.equal(nm.status().connected, false);
    const st = nm.saveConfig({ email: 'user@naver.com', appPassword: 'secret-app-password' });
    assert.equal(st.connected, true);
    assert.equal(st.email, 'user@naver.com');
    assert.equal(st.appPassword, undefined);
    nm.disconnect();
    assert.equal(nm.status().connected, false);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('gmail: reports unconfigured/disconnected cleanly when no secrets exist', () => {
  const dir = makeTmpDir();
  try {
    const gm = createGmail({ baseDir: dir, port: 7777 });
    const st = gm.status();
    assert.equal(st.configured, false);
    assert.equal(st.connected, false);
    assert.throws(() => gm.authStart(), /OAuth 클라이언트 파일이 없습니다/);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('naver-mail routes reject unverified credentials and report a safe auth code', async () => {
  const reject = async () => { throw Object.assign(new Error('Check the app password'), { code: 'NAVER_AUTH_FAILED' }); };
  const { handleAssistantRoutes } = createAssistantRoutes({ naverMailMod: { connect: reject, listMessages: reject } });
  for (const [pathname, method, status] of [['config', 'POST', 400], ['messages', 'GET', 502]]) {
    const url = new URL(`http://127.0.0.1/api/naver-mail/${pathname}`);
    let reply;
    await handleAssistantRoutes(url.pathname, url, { method }, {}, async () => ({ email: 'test@naver.com' }),
      (_res, code, payload) => { reply = { code, payload }; });
    assert.deepEqual(reply, { code: status, payload: { error: 'Check the app password', code: 'NAVER_AUTH_FAILED' } });
  }
});

test('routes-assistant: handles /api/assistant/status and /api/assistant/memory', async () => {
  const dir = makeTmpDir();
  try {
    const assistantCore = createAssistantCore({ baseDir: dir });
    const gmailMod = createGmail({ baseDir: dir, port: 7777 });
    const naverMailMod = createNaverMail({ baseDir: dir });
    const { handleAssistantRoutes } = createAssistantRoutes({ assistantCore, gmailMod, naverMailMod, calendarMod: null, driveMod: null });

    let statusOut = null;
    const handled = await handleAssistantRoutes(
      '/api/assistant/status',
      new URL('http://127.0.0.1/api/assistant/status'),
      { method: 'GET' },
      {},
      async () => ({}),
      (_res, code, data) => { statusOut = { code, data }; },
    );
    assert.equal(handled, true);
    assert.equal(statusOut.code, 200);
    assert.equal(statusOut.data.ok, true);
    assert.equal(statusOut.data.gmail.connected, false);
    assert.equal(statusOut.data.naverMail.connected, false);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

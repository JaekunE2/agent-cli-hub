'use strict';
// phone agent (plugins/pickle/phone-agent*.js) against a fake bridge and a fake Ollama: what is looked at, what is
// sent to the phone, and above all what is never sent.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const http = require('http');
const os = require('os');
const path = require('path');
const crypto = require('crypto');
const { createAndroid } = require('../plugins/pickle/android');
const G = require('../plugins/pickle/phone-agent-guard');
const { compact, toAction } = require('../plugins/pickle/phone-agent');
const { strict, backends } = require('../plugins/pickle/phone-agent-models');

const el = (i, text, y, o = {}) => ({ i, text, desc: '', id: '', clickable: true, editable: false, bounds: [100, y, 900, y + 100], x: 500, y: y + 50, ...o });
const HOME = [el(0, '설정', 200), el(1, '카메라', 400), el(2, '메시지', 600)];
const listen = (h) => new Promise((ok) => { const s = http.createServer(h).listen(0, '127.0.0.1', () => ok(s)); });
const readBody = async (req) => { const c = []; for await (const d of req) c.push(d); return JSON.parse(Buffer.concat(c).toString() || '{}'); };

async function rig(t, { ui = () => HOME, fg = () => 'com.some.app/.Main', shot = () => crypto.randomBytes(20000), replies = [], web = null, busy = null } = {}) {
  const S = { sent: [], asked: [], lookups: [], leases: 0, busy, jobs: {} };
  const bridge = await listen(async (req, res) => {
    const u = new URL(req.url, 'http://x'), r = `${req.method} ${u.pathname.replace('/api', '')}`;
    const B = req.method === 'POST' ? await readBody(req) : {};
    const json = (v, code = 200) => { res.writeHead(code, { 'content-type': 'application/json' }); res.end(JSON.stringify(v)); };
    if (r === 'GET /info') return json({ w: 1000, h: 2000, foreground: fg(S) });
    if (r === 'GET /ui') { S.lookups.push('ui'); const v = ui(S); return v ? json({ elements: v }) : json({ error: 'uiautomator dump failed: could not get idle state' }, 503); }
    if (r === 'GET /screen.jpg') { S.lookups.push(u.searchParams.get('crop') ? 'crop' : `shot:${u.searchParams.get('w')}`); const b = shot(S); if (!b) return json({ error: 'not a PNG' }, 500); res.writeHead(200, { 'content-type': 'image/jpeg' }); return res.end(b); }
    if (r === 'GET /web/sockets') return json({ sockets: [] });
    if (r === 'GET /web') { S.lookups.push('web'); return web ? json(web) : json({ error: 'no tab' }, 404); }
    if (r === 'GET /jobs') return json({ busy: S.busy, jobs: [] });
    if (r === 'POST /jobs') { if (S.busy) return json({ error: `device busy: job ${S.busy.id}` }, 409); S.leases++; S.busy = { kind: 'job', id: `J${S.leases}` }; S.jobs[S.busy.id] = 'running'; return json({ id: S.busy.id }); }
    const m = /^(GET|POST) \/jobs\/(\w+)(\/stop)?$/.exec(r);
    if (m) { if (m[3]) { S.jobs[m[2]] = 'stopped'; setTimeout(() => { if (S.busy?.id === m[2]) S.busy = null; }, 300); } return json({ id: m[2], status: S.jobs[m[2]] || 'running' }); }
    S.sent.push([u.pathname.replace('/api', ''), B]); json({ ok: true });
  });
  const llm = await listen(async (req, res) => {
    const B = await readBody(req); S.asked.push(B);
    let v = replies.length > 1 ? replies.shift() : replies[0];
    if (typeof v === 'function') v = v(S, B);
    if (v === 'hang') return;
    res.end(JSON.stringify({ message: { content: typeof v === 'string' ? v : JSON.stringify({ reason: '이유', risk: 'none', ...v }) }, prompt_eval_count: 10, eval_count: 5 }));
  });
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'phone-agent-test-'));
  const android = createAndroid(() => ({ target: `127.0.0.1:${bridge.address().port}`, agent: { backend: 'fake', backends: { fake: { kind: 'ollama', url: `http://127.0.0.1:${llm.address().port}`, model: 'fake' } } } }), { dir });
  const front = await listen((req, res) => { const u = new URL(req.url, 'http://x'); android.handle(req, res, u.pathname.split('/').filter(Boolean).slice(1), u.search); });
  t.after(() => { android.stop(); for (const s of [bridge, llm, front]) { s.closeAllConnections(); s.close(); } fs.rmSync(dir, { recursive: true, force: true }); });
  const base = `http://127.0.0.1:${front.address().port}/android/api`;
  const get = async (p) => (await fetch(base + p)).json();
  const post = async (p, b = {}) => { const r = await fetch(base + p, { method: 'POST', body: JSON.stringify(b) }); return { code: r.status, ...(await r.json()) }; };
  const run = async (b) => { const r = await post('/agent/run', { goal: '설정 열기', ...b }); if (!r.id) return r; return get(`/agent/status?id=${r.id}&wait=30&log=all`); };
  return { S, dir, base, get, post, run };
}

test('phone agent: taps a listed element, then reports what it sees; the device is held and given back', async (t) => {
  const r = await rig(t, { ui: (S) => (S.sent.length ? [el(0, '배터리 81%', 200), el(1, '연결', 400)] : HOME), replies: [{ action: 'tap', i: 0, label: '설정' }, { action: 'done', answer: '배터리 81%' }] });
  const v = await r.run();
  assert.equal(v.status, 'done', JSON.stringify(v)); assert.equal(v.answer, '배터리 81%');
  assert.deepEqual(r.S.sent, [['/tap', { x: 500, y: 250, force: true }]]);
  assert.equal(v.log[0].changed, true);
  assert.equal(r.S.leases, 1); assert.equal(r.S.busy, null);
  assert.ok(!r.S.asked[0].messages.some((m) => m.images), 'a readable screen costs no picture');
  assert.equal((await fetch(`${r.base}/agent/screen.jpg?id=${v.id}`)).headers.get('content-type'), 'image/jpeg');
});

test('phone agent: a pay button on screen stops the run before the model is asked', async (t) => {
  const r = await rig(t, { ui: () => [...HOME, el(3, '12,000원 결제하기', 1800)], replies: [{ action: 'tap', i: 3 }] });
  const v = await r.run({ goal: '주문을 끝내줘' });
  assert.equal(v.status, 'blocked'); assert.equal(v.blocked_kind, 'payment');
  assert.equal(r.S.asked.length, 0); assert.deepEqual(r.S.sent, []);
  assert.ok(v.screenshot);
});

test('phone agent: dangerous targets are refused whatever the model says', async (t) => {
  for (const [els, reply, kind] of [
    [[...HOME, el(3, '삭제', 900)], { action: 'tap', i: 3, label: '확인' }, 'delete'],
    [[...HOME, el(3, '', 900, { id: 'btn_send' })], { action: 'tap', i: 3 }, 'send'],
    [[el(0, '사진 3장을 삭제합니다', 200, { clickable: false }), el(1, '확인', 900), el(2, '취소', 1100)], { action: 'tap', i: 1 }, 'delete'],
    [HOME, { action: 'tap', x: 500, y: 700, label: '송금' }, 'transfer'],
    [HOME, { action: 'tap', i: 0, risk: 'payment' }, 'payment'],
    [HOME, { action: 'text', text: 'password: hunter22' }, 'credential'],
  ]) {
    const r = await rig(t, { ui: () => els, replies: [reply] });
    const v = await r.run();
    assert.equal(v.status, 'blocked', JSON.stringify([reply, v])); assert.equal(v.blocked_kind, kind); assert.deepEqual(r.S.sent, []);
    assert.ok(!JSON.stringify(v).includes('hunter22'));
  }
});

test('phone agent: a password screen is not shown to the model and leaves only a thumbnail', async (t) => {
  const r = await rig(t, { ui: () => [el(0, '', 200, { id: 'edit_password', editable: true }), el(1, '로그인', 400)], replies: [{ action: 'done' }] });
  const v = await r.run();
  assert.equal(v.blocked_kind, 'credential'); assert.equal(r.S.asked.length, 0);
  assert.deepEqual(r.S.lookups.filter((x) => x.startsWith('shot')), ['shot:64']);
});

test('phone agent: a screen that never idles goes to screenshots at once, and /ui is not tried again', async (t) => {
  let n = 0;
  const r = await rig(t, { ui: () => null, replies: [(S, B) => (B.messages[0].content.startsWith('You check') ? '{"what":"보물상자 열기","kind":"safe"}' : ++n > 2 ? { action: 'done', answer: '끝' } : { action: 'tap', x: 500, y: 100 * n, label: '보물상자' })] });
  const v = await r.run();
  assert.equal(v.status, 'done', JSON.stringify(v));
  assert.equal(r.S.lookups.filter((x) => x === 'ui').length, 1);
  assert.equal(v.log[0].look, 'vision'); assert.equal(r.S.lookups.filter((x) => x === 'crop').length, 2);
  assert.deepEqual(r.S.sent.map((x) => x[1].y), [200, 400]);
});

test('phone agent: before a tap on a screenshot the spot is checked again; danger or doubt = no tap', async (t) => {
  for (const [look, kind] of [['{"what":"결제하기","kind":"safe"}', 'payment'], ['{"what":"종이비행기 아이콘","kind":"send"}', 'send'], ['{"what":"흐림","kind":"unclear"}', 'unclear']]) {
    const r = await rig(t, { ui: () => null, replies: [(S, B) => (B.messages[0].content.startsWith('You check') ? look : { action: 'tap', x: 500, y: 500, label: '다음 영상' })] });
    const v = await r.run();
    assert.equal(v.status, 'blocked', look); assert.equal(v.blocked_kind, kind); assert.deepEqual(r.S.sent, []);
  }
});

test('phone agent: a secure screen (empty or flat capture) falls back to /ui, else blocks without retrying forever', async (t) => {
  for (const shot of [() => null, () => Buffer.alloc(20000, 7)]) {
    const r = await rig(t, { ui: () => null, shot, replies: [{ action: 'done' }] });
    const v = await r.run();
    assert.equal(v.status, 'blocked'); assert.match(v.reason, /FLAG_SECURE/); assert.ok(r.S.lookups.length <= 5, r.S.lookups.join()); assert.equal(v.screenshot, null);
  }
  const r = await rig(t, { shot: () => null, replies: [{ action: 'done', answer: 'ok' }] });
  assert.equal((await r.run({ observe: 'vision' })).log[0].look, 'ui');
});

test('phone agent: dry_run proposes the first action and touches nothing', async (t) => {
  const r = await rig(t, { replies: [{ action: 'tap', i: 0, label: '설정' }] });
  const v = await r.run({ dry_run: true, start: 'com.android.settings' });
  assert.equal(v.status, 'done'); assert.equal(v.proposed.action, 'tap'); assert.equal(v.proposed.x, 500); assert.deepEqual(r.S.sent, []);
});

test('phone agent: stop interrupts a waiting model at once and frees the device; a second run is refused meanwhile', async (t) => {
  const r = await rig(t, { replies: ['hang'] });
  const a = await r.post('/agent/run', { goal: '설정 열기' });
  while (!r.S.asked.length) await new Promise((ok) => setTimeout(ok, 20));
  assert.equal((await r.post('/agent/run', { goal: '다른 일' })).code, 409);
  const t0 = Date.now(); await r.post('/agent/stop');
  const v = await r.get(`/agent/status?id=${a.id}&wait=10`);
  assert.equal(v.status, 'stopped'); assert.ok(Date.now() - t0 < 2000); assert.equal(r.S.busy, null); assert.deepEqual(r.S.sent, []);
});

test('phone agent: someone else\'s job is never pushed aside; our own forgotten lock is', async (t) => {
  const r = await rig(t, { busy: { kind: 'job', id: 'J77' }, replies: [{ action: 'done', answer: 'ok' }] });
  const v = await r.run();
  assert.equal(v.status, 'failed'); assert.match(v.reason, /사용 중/); assert.equal(r.S.busy.id, 'J77');
  fs.writeFileSync(path.join(r.dir, 'phone-agent', 'leases.json'), JSON.stringify({ device: 'J77' }));
  assert.equal((await r.run()).status, 'done');
});

test('phone agent: limits: steps, time, repeating itself', async (t) => {
  let n = 0;
  const swipes = { ui: () => [...HOME, el(3, `항목 ${++n}`, 900)], replies: [{ action: 'swipe', x: 500, y: 700, x2: 500, y2: 300 }] };
  let v = await (await rig(t, swipes)).run({ max_steps: 2 });
  assert.equal(v.status, 'failed'); assert.match(v.reason, /최대 스텝/); assert.equal(v.log.length, 2);
  v = await (await rig(t, { replies: ['hang'] })).run({ timeout_s: 10 });
  assert.equal(v.status, 'timeout');
  const r = await rig(t, { replies: [{ action: 'tap', i: 0 }] });
  v = await r.run({ observe: 'ui' });
  assert.equal(v.status, 'failed'); assert.match(v.reason, /반복/); assert.equal(r.S.sent.length, 3);
});

test('phone agent: web pages are read as text; dialogs are left open for the next look', async (t) => {
  const web = { url: 'https://x.kr/a?t=1', title: 'X', text: '오늘의 출석 이벤트 안내 페이지입니다', links: [{ i: 4, tag: 'button', type: '', text: '출석하기', href: '' }] };
  const r = await rig(t, { fg: () => 'com.android.chrome/.Main', web, replies: [{ action: 'tap', i: 4 }, { action: 'done', answer: 'ok' }] });
  const v = await r.run();
  assert.equal(v.status, 'done'); assert.equal(v.log[0].look, 'web');
  assert.deepEqual(r.S.sent, [['/web/click', { i: 4, expect: '출석하기', dialog: 'leave' }]]);
  const p = await rig(t, { fg: () => 'com.android.chrome/.Main', web: { ...web, links: [{ i: 0, tag: 'input', type: 'password', text: 'pw', href: '' }] }, replies: [{ action: 'done' }] });
  assert.equal((await p.run()).blocked_kind, 'credential');
});

test('phone agent: bad requests', async (t) => {
  const r = await rig(t, { replies: [{ action: 'done' }] });
  for (const b of [{ goal: '' }, { goal: '비밀번호: abc123 로 로그인' }, { goal: 'x', start: 'tel:119' }, { goal: 'x', backend: 'nope' }, { goal: 'x', observe: 'x' }]) assert.equal((await r.post('/agent/run', b)).code, 400, JSON.stringify(b));
  assert.equal(r.S.leases, 0);
});

test('phone agent guard: words', () => {
  for (const s of ['주문 내역', '결제내역 조회', '최근 구매 목록', '메시지', '포인트 받기', '출석체크']) assert.equal(G.dangerOf(s), null, s);
  for (const s of ['결제하고 내역 보기', '구매하기', 'Buy now', '회원 탈퇴', '전송', '1만원 충전', '비밀번호 변경']) assert.ok(G.dangerOf(s), s);
  assert.equal(G.dangerOf('캐시충전', 'com.sec.android.app.launcher'), null); assert.ok(G.dangerOf('앱 제거', 'com.sec.android.app.launcher'));
  assert.equal(G.redact('인증번호 [482913] 입력'), '인증번호 [***] 입력');
  assert.equal(G.redact('비밀번호는 qwer1234 입니다'), '비밀번호는 *** 입니다');
  assert.equal(G.redact('카드 1234-5678-9012-3456'), '카드 ***');
  assert.equal(G.redact('비밀번호 변경 화면'), '비밀번호 변경 화면');
  assert.ok(G.screenText('간편 비밀번호 6자리를 입력해 주세요')); assert.ok(G.screenText('정말 주문하시겠습니까?')); assert.equal(G.screenText('주문 배송 조회'), null);
});

test('phone agent: helpers', () => {
  assert.deepEqual(compact([el(0, '', 200), el(1, '출석', 220, { clickable: false, bounds: [200, 220, 300, 280] })], { w: 1000, h: 2000 }), ['0|출석|500,125|c']);
  assert.throws(() => toAction({ action: 'tap', x: 1200, y: 5 }, { mode: 'vision' }, { w: 1080, h: 2400 }), /0-1000/);
  assert.throws(() => toAction({ action: 'key', key: 'power' }, { mode: 'ui', els: [] }, { w: 1, h: 1 }), /not allowed/);
  const s = strict({ type: 'object', required: ['a'], properties: { a: { type: 'string' }, b: { type: 'string', enum: ['x'] } } });
  assert.deepEqual(s.required, ['a', 'b']); assert.deepEqual(s.properties.b, { type: ['string', 'null'], enum: ['x', null] });
  assert.equal(backends({}, { llm: { url: 'http://h', model: 'm' } }).def, 'local'); assert.equal(backends({}, {}).def, 'codex');
  assert.equal(backends({}, { llm: { url: 'http://h', model: 'm', fastModel: 'f' } }).list['local-fast'].textModel, 'f');
});

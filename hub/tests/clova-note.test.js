'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const http = require('node:http');
const { once } = require('node:events');
const { createInterface } = require('node:readline');
const os = require('node:os');
const path = require('node:path');
const { spawn, execFileSync } = require('node:child_process');

const APP_DIR = path.resolve(__dirname, '..', '..', 'apps', 'clova-note');
const { trashVaultNote } = require('../../apps/clova-note/vault-files');

test('Vault trash moves the note and both summaries while retaining the recording', (t) => {
  const vault = fs.mkdtempSync(path.join(os.tmpdir(), 'clova-vault-trash-'));
  t.after(() => fs.rmSync(vault, { recursive: true, force: true }));
  const files = ['note.md', 'note.summary.md', '.clova-naver.note.md', 'audio.wav'].map(name => path.join(vault, name));
  for (const file of files) fs.writeFileSync(file, path.basename(file));
  const [note, hub, naver, audio] = files;
  assert.throws(() => trashVaultNote(note, [path.join(vault, '..', 'outside.md')]), /Vault 밖/);
  const dest = trashVaultNote(note, [hub, naver]);
  assert.equal(path.dirname(dest), path.join(vault, '.clova-trash'));
  for (const file of [note, hub, naver]) {
    assert.equal(fs.existsSync(file), false);
    assert.equal(fs.readFileSync(path.join(dest, path.basename(file)), 'utf8'), path.basename(file));
  }
  assert.equal(fs.readFileSync(audio, 'utf8'), 'audio.wav');
});

test('native summary renders the edited topics, tasks, and time-based details', () => {
  const py = [
    'import sys',
    'sys.path.insert(0, ' + JSON.stringify(path.join(APP_DIR, 'scripts')) + ')',
    'from clova_naver_summary import summary_markdown',
    'data = {"annotation": {"summaryAgenda": {"agendaList": [{"text": "Draft", "updatedText": "Final topic"}]},',
    ' "summaryRecommendedTask": {"recommendedTaskList": [{"text": "Action"}]},',
    ' "summaryList": [{"start": 65000, "title": "Draft", "updatedTitle": "Revised", "textList": ["Old"], "updatedTextList": ["New"]}]}}',
    'result = summary_markdown(data)',
    'assert "Final topic" in result and "Action" in result and "01:05 Revised" in result',
    'assert "- New" in result and "Draft" not in result and "Old" not in result',
  ].join('\n');
  execFileSync('python', ['-X', 'utf8', '-c', py]);
});

test('clova_import.py preserves manually edited notes and sanitizes Windows filenames', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'clova-note-test-'));
  try {
    const py = [
      'import json, os, sys',
      `sys.path.insert(0, ${JSON.stringify(path.join(APP_DIR, 'scripts'))})`,
      'import clova_import as ci',
      `ci.VAULT_OUT = ${JSON.stringify(tmp)}`,
      'info = {"noteName": "팀 회의: Q4/계획?", "createdDate": "2026-12-08T10:00:00Z", "audioDuration": 95000}',
      'script = {"keywordList": [{"text": "배포"}, {"text": "일정"}], "blockList": [{"speakerId": "1", "start": 1000, "text": "안녕하세요\\n이어서 설명합니다."}]}',
      'p1, s1 = ci.write_note("abcdef1234567890", info, script)',
      'assert s1 == "saved", s1',
      'assert "\\n  이어서 설명합니다." in open(p1, encoding="utf-8").read()',
      'assert not any(c in os.path.basename(p1) for c in \':<>|?*\\\\/\'), os.path.basename(p1)',
      'p2, s2 = ci.write_note("abcdef1234567890", info, script)',
      'assert s2 == "unchanged", s2',
      'with open(p1, "a", encoding="utf-8") as f: f.write("\\n- 수동 메모\\n")',
      'info2 = dict(info, noteName="팀 회의: Q4/계획?")',
      'script2 = {"keywordList": [{"text": "배포"}], "script": {"blockList": [{"speakerId": "1", "start": 1000, "text": "수정된 전사"}]}}',
      'p3, s3 = ci.write_note("abcdef1234567890", info2, script2)',
      'assert s3 == "skipped_edited", s3',
      'assert "수동 메모" in open(p1, encoding="utf-8").read()',
      'p4, s4 = ci.write_note("abcdef1234567890", info2, script2, force=True)',
      'assert s4 == "saved", s4',
      'print("OK")',
    ].join('\n');
    const out = execFileSync('python', ['-X', 'utf8', '-c', py], { encoding: 'utf8' });
    assert.ok(out.includes('OK'));
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test('Clova scripts share environment precedence, platform headers, and atomic state', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'clova-common-test-'));
  try {
    const config = path.join(tmp, 'config');
    const explicit = path.join(tmp, 'explicit.env');
    fs.mkdirSync(config);
    fs.writeFileSync(explicit, 'CLOVA_TEST_ORDER=explicit\nCLOVA_TEST_INHERITED=overwritten\n');
    fs.writeFileSync(path.join(tmp, '.env'), 'CLOVA_TEST_ORDER=home\nCLOVA_TEST_HOME=home\n');
    fs.writeFileSync(path.join(config, '.env'), 'CLOVA_TEST_HOME=plugin\nCLOVA_TEST_PLUGIN=plugin\n');
    const py = [
      'import os, sys',
      'from pathlib import Path',
      `sys.path.insert(0, ${JSON.stringify(path.join(APP_DIR, 'scripts'))})`,
      'import clova_common as common, clova_import as ci, clova_login as login',
      'assert ci.UA == login.UA and ("Windows NT" in ci.UA) == (sys.platform == "win32")',
      'assert ci.SESSION_FILE == login.SESSION_FILE',
      'for key, value in {"ORDER": "explicit", "HOME": "home", "PLUGIN": "plugin", "INHERITED": "process"}.items():',
      '    assert os.environ["CLOVA_TEST_" + key] == value',
      'login.save_session({"NID_AUT": "test-only"})',
      'assert ci.load_session()["cookies"]["NID_AUT"] == "test-only"',
      'login.write_state({"lastResult": "완료"})',
      'assert login.read_state()["lastResult"] == "완료"',
      'try: common.write_json_atomic(login.STATE_FILE, {"invalid": object()})',
      'except TypeError: pass',
      'else: raise AssertionError("serialization should fail")',
      'assert login.read_state()["lastResult"] == "완료"',
      'assert not list(Path(common.CLOVANOTE_HOME).glob("*.tmp"))',
    ].join('\n');
    execFileSync('python', ['-X', 'utf8', '-c', py], { env: {
      ...process.env, CLOVANOTE_ENV: explicit, CLOVANOTE_HOME: tmp, CLAUDE_PLUGIN_ROOT: tmp,
      CLOVA_TEST_INHERITED: 'process',
    } });
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test('Clova server resolves note metadata, serializes summaries, and sends to Hub', { timeout: 20000 }, async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'clova-srv-test-'));
  const vault = path.join(tmp, 'notes');
  fs.mkdirSync(vault, { recursive: true });
  const sample = [
    '---',
    'noteId: "note-abc-123"',
    'title: "주간 개발 회의"',
    'date: "2026-12-08"',
    'duration: "01:35"',
    'keywords: ["릴리즈", "테스트"]',
    '---',
    '',
    '# 주간 개발 회의',
    '',
    '## 전사',
    '',
    '**화자 1**',
    '- `00:01` 오늘 배포 일정 확인하겠습니다.',
    '배포 대상을 이어서 확인합니다.',
    '',
    '**화자 2**',
    '- `00:12` 테스트 전부 통과했습니다.',
    '  - `00:11` 은 메모 안에 나온 시각입니다.',
    '',
    '## 후속 메모',
    '이 줄은 전사가 아닙니다.',
    '',
  ].join('\n');
  fs.writeFileSync(path.join(vault, '2026-12-08-sample-12345678.md'), sample, 'utf8');

  const requests = [];
  const waiting = [];
  const pending = new Map();
  const hub = http.createServer(async (req, res) => {
    res.setHeader('content-type', 'application/json');
    const chunks = [];
    for await (const chunk of req) chunks.push(chunk);
    const body = chunks.length ? JSON.parse(Buffer.concat(chunks)) : null;
    requests.push({ url: req.url, body });
    if (req.url === '/api/transcript/sidechat') {
      const answer = await new Promise((resolve) => {
        const key = pending.has(body.agent) ? body.agent + '-next' : body.agent;
        pending.set(key, resolve);
        waiting.shift()?.(body.agent);
      });
      res.end(JSON.stringify(answer));
    } else if (req.url === '/api/overview') {
      res.end(JSON.stringify({ terms: [{ id: 7, title: '테스트 세션' }] }));
    } else {
      res.end(JSON.stringify({ ok: true, id: 8 }));
    }
  });
  const respond = (agent, answer) => {
    pending.get(agent)(answer);
    pending.delete(agent);
  };
  hub.listen(0, '127.0.0.1');
  await once(hub, 'listening');
  const childRoot = path.join(tmp, 'root');
  const child = spawn(process.execPath, [path.join(APP_DIR, 'server.js')], {
    cwd: APP_DIR,
    env: {
      ...process.env,
      CLOVA_NOTE_PORT: '0',
      CLOVA_NOTE_ROOT: childRoot,
      CLOVA_NOTE_AUTO_SYNC_MIN: '0',
      CLOVA_NOTE_SUMMARY_CLI: 'claude',
      CCD_BASE: `http://127.0.0.1:${hub.address().port}`,
      CCD_TOKEN: 'clova-test-only',
      CLOVANOTE_HOME: tmp,
      CLOVANOTE_OUT: vault,
      CLOVANOTE_ENV: path.join(tmp, '.env'),
    },
    windowsHide: true,
    stdio: ['ignore', 'pipe', 'ignore'],
  });
  const exited = once(child, 'exit');
  let base;
  const api = async (route, body) => fetch(base + route, body && {
    method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body),
  });
  try {
    const lines = createInterface({ input: child.stdout });
    const [start] = await once(lines, 'line');
    lines.close();
    base = /http:\/\/127\.0\.0\.1:\d+/.exec(start)?.[0];
    assert.ok(base, start);

    const health = await (await fetch(`${base}/health`)).json();
    assert.equal(health.app, 'clova-note');
    assert.equal(health.vaultOut, vault);

    const list = await (await fetch(`${base}/api/notes`)).json();
    assert.equal(list.notes.length, 1);
    assert.equal(list.notes[0].title, '주간 개발 회의');
    assert.deepEqual(list.notes[0].speakers, ['1', '2']);

    const detail = await (await fetch(`${base}/api/note?file=2026-12-08-sample-12345678.md`)).json();
    assert.equal(detail.id, 'note-abc-123');
    assert.equal(detail.segments.length, 2);
    assert.equal(detail.segments[0].text, '오늘 배포 일정 확인하겠습니다.\n배포 대상을 이어서 확인합니다.');
    assert.equal(detail.segments[1].speaker, '2');
    assert.equal(detail.segments[1].text, '테스트 전부 통과했습니다.\n- `00:11` 은 메모 안에 나온 시각입니다.');

    // Save custom title & speaker mapping
    const metaRes = await (await fetch(`${base}/api/note/meta`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        file: '2026-12-08-sample-12345678.md',
        title: '릴리즈 점검 회의',
        speakerMap: { '1': '경민', '2': '고은 $&' },
      }),
    })).json();
    assert.equal(metaRes.ok, true);
    assert.equal(metaRes.key, 'note-abc-123');

    const updated = await (await fetch(`${base}/api/note?file=2026-12-08-sample-12345678.md`)).json();
    assert.equal(updated.title, '릴리즈 점검 회의');
    assert.deepEqual(updated.speakerMap, { '1': '경민', '2': '고은 $&' });

    // Search by mapped speaker name
    const searched = await (await fetch(`${base}/api/notes?q=${encodeURIComponent('경민')}`)).json();
    assert.equal(searched.notes.length, 1);
    assert.equal(searched.notes[0].title, '릴리즈 점검 회의');

    const logs = await (await fetch(`${base}/api/logs`)).json();
    assert.equal(logs.ok, true);
    assert.ok(Array.isArray(logs.logs) && logs.logs.length >= 1);

    const hubSess = await (await api('/api/hub/sessions')).json();
    assert.equal(hubSess.hubAvailable, true);
    assert.equal(hubSess.sessions[0].id, 7);

    const file = detail.filename;
    for (const invalid of [`../${file}`, `..\\${file}`, 'missing.md']) {
      assert.equal((await api(`/api/note?file=${encodeURIComponent(invalid)}`)).status, 404);
      for (const route of ['/api/note/meta', '/api/note/summarize', '/api/hub/send']) {
        assert.equal((await api(route, { file: invalid })).status, 404);
      }
    }
    assert.equal(fs.readFileSync(path.join(vault, file), 'utf8'), sample);

    const hidden = await (await api('/api/note/meta', { file, hiddenFromList: true })).json();
    assert.equal(hidden.meta.hiddenFromList, true);
    assert.equal(hidden.meta.title, updated.title);
    assert.deepEqual(hidden.meta.speakerMap, updated.speakerMap);
    assert.deepEqual((await (await api('/api/notes')).json()).notes, []);
    const withHidden = await (await api('/api/notes?includeHidden=1')).json();
    assert.deepEqual(withHidden.notes.map((n) => [n.filename, n.hiddenFromList]), [[file, true]]);
    assert.equal((await (await api('/api/status')).json()).localNoteCount, 0);
    assert.equal((await (await api('/api/notes/summarize-batch', {})).json()).started, false);
    const restored = await (await api('/api/note/meta', { file, hiddenFromList: false })).json();
    assert.equal(restored.meta.hiddenFromList, false);
    assert.equal((await (await api('/api/notes')).json()).notes[0].filename, file);
    assert.equal(fs.readFileSync(path.join(vault, file), 'utf8'), sample);
    const batchHidden = await (await api('/api/notes/manage', { action: 'hide', files: [file, '../outside.md', file] })).json();
    assert.deepEqual(batchHidden.results.map(({ filename, ok }) => [filename, ok]), [[file, true], ['../outside.md', false]]);
    const batchRestore = await (await api('/api/notes/manage', { action: 'restore', files: [file] })).json();
    assert.deepEqual(batchRestore.results, [{ filename: file, ok: true }]);
    assert.equal((await api('/api/notes/manage', { action: 'trash', files: [file] })).status, 400);
    assert.equal(fs.readFileSync(path.join(vault, file), 'utf8'), sample);

    const legacyFile = 'legacy.md';
    fs.writeFileSync(path.join(vault, legacyFile), sample.replace('noteId: "note-abc-123"', 'clova_note_id: "legacy"'));
    fs.writeFileSync(path.join(vault, '.clova-note-meta.json'), JSON.stringify({
      'note-abc-123': { title: updated.title, speakerMap: updated.speakerMap },
      [legacyFile]: { speakerMap: { '1': '이전 화자' } },
    }));
    const legacy = await (await api('/api/note/meta', { file: legacyFile, title: '이전 제목 수정' })).json();
    assert.equal(legacy.key, 'legacy');
    assert.deepEqual(legacy.meta.speakerMap, { '1': '이전 화자' });

    let requested = new Promise((resolve) => waiting.push(resolve));
    const manual = api('/api/note/summarize', { file });
    assert.equal(await requested, 'claude');
    const sidechat = requests.find((r) => r.url === '/api/transcript/sidechat');
    assert.match(sidechat.body.question, /릴리즈 점검 회의/);
    assert.match(sidechat.body.question, /\*\*경민\*\*/);
    assert.match(sidechat.body.question, /\*\*고은 \$&\*\*/);
    assert.equal((await api('/api/note/summarize', { file })).status, 409);

    requested = new Promise((resolve) => waiting.push(resolve));
    const batch = await (await api('/api/notes/summarize-batch', { cli: 'invalid' })).json();
    assert.deepEqual([batch.started, batch.total, batch.cli], [true, 2, 'claude']);
    assert.equal(await requested, 'claude');
    assert.equal((await api('/api/notes/summarize-batch', {})).status, 409);
    respond('claude-next', { ok: false, error: '테스트 요약 실패' });
    respond('claude', { reply: '## 테스트 요약' });
    assert.equal((await manual).status, 200);

    let current;
    for (let i = 0; i < 25; i++) {
      current = (await (await api('/api/status')).json()).batchSummary;
      if (!current.running) break;
      await new Promise((resolve) => setTimeout(resolve, 50));
    }
    assert.deepEqual([current.running, current.done, current.failed, current.skipped], [false, 0, 1, 1]);

    requested = new Promise((resolve) => waiting.push(resolve));
    const retry = api('/api/note/summarize', { file: legacyFile, cli: 'invalid' });
    assert.equal(await requested, 'codex');
    respond('codex', { reply: '## 다시 생성됨' });
    assert.equal((await retry).status, 200);

    const sent = await (await api('/api/hub/send', { file, termId: 7, mode: 'summary' })).json();
    assert.deepEqual([sent.termId, sent.mode], [7, 'summary']);
    const send = requests.find((r) => r.url === '/api/term/send').body;
    assert.ok(send.text.includes('릴리즈 점검 회의'));
    assert.ok(send.text.includes(file.replace(/\.md$/, '.summary.md')));
    const created = await (await api('/api/hub/send', { file, mode: 'transcript', newKind: 'invalid' })).json();
    assert.deepEqual([created.termId, created.mode], [8, 'transcript']);
    assert.equal(requests.find((r) => r.url === '/api/term/new').body.kind, 'claude');

    const failure = (await (await api('/api/logs')).json()).logs.find((log) => log.level === 'error');
    assert.match(failure.message, /테스트 요약 실패/);

    // Recording upload -> Vault ingest & audio streaming
    const fakeAudio = Buffer.from('WEBM_TEST_AUDIO_BYTES_1234567890');
    const recRes = await (await fetch(`${base}/api/record/upload?title=${encodeURIComponent('테스트 현장 녹음')}&durationSec=15&mime=audio/webm`, {
      method: 'POST',
      headers: { 'content-type': 'application/octet-stream' },
      body: fakeAudio,
    })).json();
    assert.equal(recRes.ok, true);
    assert.ok(recRes.filename.endsWith('.md'));
    assert.ok(recRes.audioFile.endsWith('.webm'));
    assert.ok(fs.existsSync(path.join(vault, recRes.filename)));
    assert.ok(fs.existsSync(path.join(vault, 'recordings', recRes.audioFile)));

    const recDetail = await (await api(`/api/note?file=${encodeURIComponent(recRes.filename)}`)).json();
    assert.equal(recDetail.audioFile, recRes.audioFile);

    const recAudio = await fetch(`${base}/api/recording?file=${encodeURIComponent(recRes.audioFile)}`);
    assert.equal(recAudio.status, 200);
    assert.equal(Buffer.from(await recAudio.arrayBuffer()).toString(), fakeAudio.toString());

    const badRec = await fetch(`${base}/api/recording?file=..%5C..%5C.env`);
    assert.equal(badRec.status, 404);
  } finally {
    for (const resolve of pending.values()) resolve({ ok: false, error: 'test teardown' });
    try {
      if (base && child.exitCode === null) {
        const token = fs.readFileSync(path.join(childRoot, '.control'), 'utf8');
        await fetch(base + '/internal/stop', { method: 'POST', headers: { 'x-clova-note-control': token } });
      }
      await exited;
    } finally {
      hub.close();
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  }
});

'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawn, execFileSync } = require('node:child_process');

const APP_DIR = path.resolve(__dirname, '..', '..', 'apps', 'clova-note');

test('clova_import.py preserves manually edited notes and sanitizes Windows filenames', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'clova-note-test-'));
  try {
    const py = [
      'import json, os, sys',
      `sys.path.insert(0, ${JSON.stringify(path.join(APP_DIR, 'scripts'))})`,
      'import clova_import as ci',
      `ci.VAULT_OUT = ${JSON.stringify(tmp)}`,
      'info = {"noteName": "팀 회의: Q4/계획?", "createdDate": "2026-12-08T10:00:00Z", "audioDuration": 95000}',
      'script = {"keywordList": [{"text": "배포"}, {"text": "일정"}], "script": {"blockList": [{"speakerId": "1", "start": 1000, "text": "안녕하세요"}]}}',
      'p1, s1 = ci.write_note("abcdef1234567890", info, script)',
      'assert s1 == "saved", s1',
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

test('clova-note server serves health, status, notes, detail, and blocks traversal', async () => {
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
    '**화자 1**',
    '- `00:01` 오늘 배포 일정 확인하겠습니다.',
    '',
    '**화자 2**',
    '- `00:12` 테스트 전부 통과했습니다.',
    '',
  ].join('\n');
  fs.writeFileSync(path.join(vault, '2026-12-08-sample-12345678.md'), sample, 'utf8');

  const testPort = 14791;
  const child = spawn(process.execPath, [path.join(APP_DIR, 'server.js')], {
    cwd: APP_DIR,
    env: {
      ...process.env,
      CLOVA_NOTE_PORT: String(testPort),
      CLOVA_NOTE_ROOT: path.join(tmp, 'root'),
      CLOVANOTE_HOME: tmp,
      CLOVANOTE_OUT: vault,
      CLOVANOTE_ENV: path.join(tmp, '.env'),
    },
    windowsHide: true,
    stdio: 'ignore',
  });
  const base = `http://127.0.0.1:${testPort}`;
  try {
    let ready = false;
    for (let i = 0; i < 30; i++) {
      try {
        const r = await fetch(`${base}/health`);
        if (r.ok) { ready = true; break; }
      } catch {}
      await new Promise((r) => setTimeout(r, 150));
    }
    assert.equal(ready, true, 'clova-note test server did not become ready');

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
    assert.equal(detail.segments[1].speaker, '2');

    // Save custom title & speaker mapping
    const metaRes = await (await fetch(`${base}/api/note/meta`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        file: '2026-12-08-sample-12345678.md',
        title: '릴리즈 점검 회의',
        speakerMap: { '1': '경민', '2': '고은' },
      }),
    })).json();
    assert.equal(metaRes.ok, true);
    assert.equal(metaRes.key, 'note-abc-123');

    const updated = await (await fetch(`${base}/api/note?file=2026-12-08-sample-12345678.md`)).json();
    assert.equal(updated.title, '릴리즈 점검 회의');
    assert.deepEqual(updated.speakerMap, { '1': '경민', '2': '고은' });

    // Search by mapped speaker name
    const searched = await (await fetch(`${base}/api/notes?q=${encodeURIComponent('경민')}`)).json();
    assert.equal(searched.notes.length, 1);
    assert.equal(searched.notes[0].title, '릴리즈 점검 회의');

    const logs = await (await fetch(`${base}/api/logs`)).json();
    assert.equal(logs.ok, true);
    assert.ok(Array.isArray(logs.logs) && logs.logs.length >= 1);

    const hubSess = await (await fetch(`${base}/api/hub/sessions`)).json();
    assert.equal(hubSess.ok, true);
    assert.ok(Array.isArray(hubSess.sessions));

    const bad = await fetch(`${base}/api/note?file=..%5C..%5C.env`);
    assert.equal(bad.status, 404);
  } finally {
    try { child.kill(); } catch {}
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

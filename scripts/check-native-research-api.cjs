'use strict';
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const crypto = require('node:crypto');
const assert = require('node:assert/strict');

async function run() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'native-research-api-'));
  const key = crypto.randomUUID();
  fs.writeFileSync(path.join(dir, '.token'), key, { flag: 'wx' });

  const fixture = await require('./native-server-fixture.cjs')(dir, key, null, null, true);
  const { api, stop } = fixture;

  const jsonPost = (url, body, extraHeaders = {}) =>
    api(url, {
      method: 'POST',
      headers: { 'x-token': key, 'content-type': 'application/json', ...extraHeaders },
      body: JSON.stringify(body),
    });

  try {
    // 1. new: missing direction -> 400
    const badNew = await jsonPost('research/new', { name: 'Incomplete Study' });
    assert.equal(badNew.status, 400);

    // 2. new: valid -> 200
    const okNew = await jsonPost('research/new', {
      name: 'Wave Ten Paper',
      direction: 'Verify native research controller endpoints',
      venue: 'NeurIPS',
    });
    assert.equal(okNew.status, 200);
    const created = await okNew.json();
    assert.equal(created.ok, true);
    assert.equal(created.slug, 'wave-ten-paper');
    const slug = created.slug;
    const projectDir = created.dir;
    assert.ok(fs.existsSync(path.join(projectDir, 'research', 'state.json')));
    assert.ok(fs.existsSync(path.join(projectDir, 'research', 'BRIEF.md')));
    assert.ok(fs.existsSync(path.join(projectDir, 'research', 'INBOX.md')));

    // 3. detail
    const detailRes = await api(`research/detail?slug=${encodeURIComponent(slug)}`);
    assert.equal(detailRes.status, 200);
    const detail = await detailRes.json();
    assert.equal(detail.slug, slug);
    assert.ok(Array.isArray(detail.phases));
    assert.ok(Array.isArray(detail.outputs));
    assert.ok(detail.brief.includes('Verify native research controller endpoints'));

    // 4. file: valid 200, traversal -> 400/403
    const fileOk = await api(`research/file?slug=${encodeURIComponent(slug)}&path=research/BRIEF.md`);
    assert.equal(fileOk.status, 200);
    const fileJson = await fileOk.json();
    assert.ok(fileJson.text.includes('Verify native research controller endpoints'));

    const fileTrav = await api(`research/file?slug=${encodeURIComponent(slug)}&path=../.token`);
    assert.ok([400, 403].includes(fileTrav.status), `expected 400 or 403, got ${fileTrav.status}`);

    // 5. raw: full 200 + range 206 + disallowed ext 403
    const sampleText = '0123456789abcdef';
    fs.writeFileSync(path.join(projectDir, 'notes.txt'), sampleText, 'utf8');
    fs.writeFileSync(path.join(projectDir, 'blob.bin'), Buffer.from([1, 2, 3, 4]));

    const rawFull = await api(`research/raw?slug=${encodeURIComponent(slug)}&path=notes.txt`);
    assert.equal(rawFull.status, 200);
    assert.equal(await rawFull.text(), sampleText);

    const rawRange = await api(`research/raw?slug=${encodeURIComponent(slug)}&path=notes.txt`, {
      headers: { 'x-token': key, range: 'bytes=2-5' },
    });
    assert.equal(rawRange.status, 206);
    assert.equal(rawRange.headers.get('content-range'), `bytes 2-5/${sampleText.length}`);
    assert.equal(await rawRange.text(), '2345');

    const rawDisallowed = await api(`research/raw?slug=${encodeURIComponent(slug)}&path=blob.bin`);
    assert.equal(rawDisallowed.status, 403);

    // 6. control: pause / resume
    const pauseRes = await jsonPost('research/control', { slug, action: 'pause' });
    assert.equal(pauseRes.status, 200);
    assert.ok(fs.existsSync(path.join(projectDir, 'research', 'PAUSE')));
    let state = JSON.parse(fs.readFileSync(path.join(projectDir, 'research', 'state.json'), 'utf8'));
    assert.equal(state.status, 'paused');

    const resumeRes = await jsonPost('research/control', { slug, action: 'resume' });
    assert.equal(resumeRes.status, 200);
    assert.ok(!fs.existsSync(path.join(projectDir, 'research', 'PAUSE')));
    state = JSON.parse(fs.readFileSync(path.join(projectDir, 'research', 'state.json'), 'utf8'));
    assert.equal(state.status, 'running');

    // 7. goal: invalid 400, P9_review 200 + INBOX.md
    const badGoal = await jsonPost('research/goal', { slug, goal: 'P99_invalid' });
    assert.equal(badGoal.status, 400);

    const okGoal = await jsonPost('research/goal', { slug, goal: 'P9_review' });
    assert.equal(okGoal.status, 200);
    state = JSON.parse(fs.readFileSync(path.join(projectDir, 'research', 'state.json'), 'utf8'));
    assert.equal(state.config.goal, 'P9_review');
    let inbox = fs.readFileSync(path.join(projectDir, 'research', 'INBOX.md'), 'utf8');
    assert.ok(inbox.includes('P9_review'));

    // 8. msg -> INBOX.md
    const msgRes = await jsonPost('research/msg', { slug, text: 'Run extra ablation' });
    assert.equal(msgRes.status, 200);
    const msgJson = await msgRes.json();
    assert.equal(msgJson.ok, true);
    assert.equal(msgJson.delivered, false);
    assert.equal(msgJson.queued, true);
    inbox = fs.readFileSync(path.join(projectDir, 'research', 'INBOX.md'), 'utf8');
    assert.ok(inbox.includes('Run extra ablation'));

    // 9. account -> state.json
    const accRes = await jsonPost('research/account', { slug, account: 'acct-test-1' });
    assert.equal(accRes.status, 200);
    const accJson = await accRes.json();
    assert.equal(accJson.account, 'acct-test-1');
    state = JSON.parse(fs.readFileSync(path.join(projectDir, 'research', 'state.json'), 'utf8'));
    assert.equal(state.director_account, 'acct-test-1');

    // 10. submit on P9 project -> P10_submission
    const p9Dir = path.join(dir, '.research', 'p9-ready', 'research');
    fs.mkdirSync(p9Dir, { recursive: true });
    fs.writeFileSync(
      path.join(p9Dir, 'state.json'),
      JSON.stringify({
        version: 1,
        project: 'P9 Ready',
        slug: 'p9-ready',
        status: 'paused',
        phase: 'P9_review',
        gates: { P9_review: { passed: true } },
        config: { goal: 'P9_review' },
      }),
    );
    fs.writeFileSync(path.join(p9Dir, 'PAUSE'), 'paused\n');
    fs.writeFileSync(path.join(p9Dir, 'INBOX.md'), '# Inbox\n');

    const submitRes = await jsonPost('research/submit', { slug: 'p9-ready' });
    assert.equal(submitRes.status, 200);
    assert.ok(!fs.existsSync(path.join(p9Dir, 'PAUSE')));
    const p9State = JSON.parse(fs.readFileSync(path.join(p9Dir, 'state.json'), 'utf8'));
    assert.equal(p9State.phase, 'P10_submission');
    assert.equal(p9State.config.goal, 'P10_submission');
    assert.equal(p9State.status, 'running');
    const p9Inbox = fs.readFileSync(path.join(p9Dir, 'INBOX.md'), 'utf8');
    assert.ok(p9Inbox.includes('P10_submission'));

    // 11. remote x-real-ip -> 403
    const remoteRes = await api(`research/detail?slug=${encodeURIComponent(slug)}`, {
      headers: { 'x-token': key, 'x-real-ip': '192.0.2.1' },
    });
    assert.equal(remoteRes.status, 403);

    const remotePost = await jsonPost('research/msg', { slug, text: 'blocked' }, { 'x-real-ip': '192.0.2.1' });
    assert.equal(remotePost.status, 403);

    console.log('PASS native research controller API checks');
  } finally {
    await stop(true);
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

run().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});

'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { Readable } = require('node:stream');
const { execFileSync } = require('node:child_process');
const { setTimeout: sleep } = require('node:timers/promises');
const { createCloudUpload } = require('../../apps/clova-note/cloud-upload');

function request() {
  return Object.assign(Readable.from([Buffer.from('test audio')]), { headers: { 'content-length': '10' } });
}

async function waitForPhase(upload, phase) {
  for (let i = 0; i < 200; i++) {
    const job = upload.status();
    if (job?.phase === phase) return job;
    await sleep(10);
  }
  assert.fail('expected ' + phase + ', got ' + upload.status()?.phase);
}

test('audio upload publishes progress and retries by original note ID without reuploading', async (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'clova-upload-test-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  let unblock;
  const paused = new Promise(resolve => { unblock = resolve; });
  const history = [];
  const workerCalls = [];
  const upload = createCloudUpload({
    root,
    read: () => null,
    save: (_file, job) => history.push(job),
    log: () => {},
    async runWorker(args, onLine) {
      workerCalls.push(args);
      if (args[0] === '--audio') {
        assert.equal(path.basename(args[1]), 'meeting.wav');
        assert.equal(fs.readFileSync(args[1], 'utf8'), 'test audio');
        onLine(JSON.stringify({ phase: 'uploading', noteId: 'note-a', workspaceId: 'workspace-b' }));
        onLine(JSON.stringify({ phase: 'transcribing', progress: 42 }));
        await paused;
        return { ok: false, stderr: 'still converting' };
      }
      assert.deepEqual(args, ['--wait', 'workspace-b', 'note-a']);
      return { ok: true };
    },
    async importNote(note, workspace) {
      assert.deepEqual([note, workspace], ['note-a', 'workspace-b']);
      return 'saved.md';
    },
  });

  await assert.rejects(upload.start(request(), 'file.exe'), { statusCode: 400 });
  await assert.rejects(upload.start({ headers: { 'content-length': '999999999' } }, 'file.wav'), { statusCode: 413 });
  await upload.start(request(), '..\\meeting.wav');
  const converting = await waitForPhase(upload, 'transcribing');
  assert.equal(converting.progress, 42);
  await assert.rejects(upload.start(request(), 'another.wav'), { statusCode: 409 });
  unblock();
  const failed = await waitForPhase(upload, 'failed');
  assert.equal(failed.noteId, 'note-a');
  for (let i = 0; i < 100 && fs.readdirSync(root).length; i++) await sleep(10);
  upload.retry();
  const done = await waitForPhase(upload, 'done');
  assert.equal(done.filename, 'saved.md');
  assert.ok(history.some(job => job.phase === 'importing'));
  assert.equal(workerCalls.length, 2);
  assert.deepEqual(fs.readdirSync(root), []);
});

test('upload checks transcription with its browser session and refreshes the workspace on retry', () => {
  const scripts = path.resolve(__dirname, '../../apps/clova-note/scripts');
  const py = [
    'import sys',
    'sys.path.insert(0, ' + JSON.stringify(scripts) + ')',
    'import clova_upload as upload',
    'import clova_import as importer',
    'saved = {"cookies": {"NID_AUT": "fixture"}, "session_id": "old", "device_id": "old-device"}',
    'headers = {"note-session-id": "current", "note-device-id": "web-device", "note-client-version": "new-version"}',
    'live = upload.upload_session(saved, headers)',
    'sent = importer._headers(live)',
    'assert saved["session_id"] == "old"',
    'assert [sent[k] for k in headers] == ["current", "web-device", "new-version"]',
    'events = []',
    'upload.load_session = lambda: saved',
    'upload.ensure_note_session = lambda session, ws: events.append(("refresh", ws))',
    'upload.wait_ready = lambda session, ws, note: events.append(("wait", ws, note))',
    'sys.argv = ["clova_upload.py", "--wait", "workspace-a", "note-b"]',
    'upload.main()',
    'assert events == [("refresh", "workspace-a"), ("wait", "workspace-a", "note-b")]',
  ].join('\n');
  execFileSync('python', ['-X', 'utf8', '-c', py]);
});

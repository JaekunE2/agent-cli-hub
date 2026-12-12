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

const wave = Buffer.from('RIFF\x20\x00\x00\x00WAVEfmt ');

function request(bytes = wave) {
  return Object.assign(Readable.from([bytes]), { headers: { 'content-length': String(bytes.length) } });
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
    save: (_file, jobs) => history.push(jobs.at(-1)),
    log: () => {},
    async runWorker(args, onLine) {
      workerCalls.push(args);
      if (args[0] === '--audio') {
        assert.equal(path.basename(args[1]), 'meeting.wav');
        assert.deepEqual(fs.readFileSync(args[1]), wave);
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

test('queued uploads stay sequential and survive restart without duplicating known notes', async (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'clova-queue-test-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  let snapshot = null;
  const observed = [];
  let releaseFirst;
  const blocked = new Promise(resolve => { releaseFirst = resolve; });
  const warm = createCloudUpload({
    root, read: () => null, save: (_file, jobs) => { snapshot = jobs; }, log: () => {},
    async runWorker(args, emit) {
      observed.push(path.basename(args[1]));
      emit(JSON.stringify({ phase: 'transcribing', noteId: 'saved-a', workspaceId: 'work' }));
      await blocked;
      return { ok: true };
    },
    async importNote() { return 'a.md'; },
  });
  await assert.rejects(warm.start(request(Buffer.from('not a recording')), 'bad.wav', { enqueue: true }), { statusCode: 400 });
  const first = await warm.start(request(), 'first.wav', { enqueue: true });
  const second = await warm.start(request(), 'second.wav', { enqueue: true });
  assert.equal(second.phase, 'queued');
  assert.deepEqual(observed, ['first.wav']);
  const recoveryRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'clova-recover-test-'));
  t.after(() => fs.rmSync(recoveryRoot, { recursive: true, force: true }));
  fs.cpSync(root, recoveryRoot, { recursive: true });
  const before = snapshot;
  releaseFirst();
  await waitForPhase(warm, 'done');
  assert.deepEqual(observed, ['first.wav', 'second.wav']);

  const recoveredCalls = [];
  const recovered = createCloudUpload({
    root: recoveryRoot, read: () => before, save: () => {}, log: () => {},
    async runWorker(args, emit) {
      recoveredCalls.push(args[0] === '--wait' ? args : [args[0], path.basename(args[1])]);
      if (args[0] === '--audio') {
        assert.deepEqual(fs.readFileSync(args[1]), wave);
        emit(JSON.stringify({ phase: 'transcribing', noteId: 'saved-b', workspaceId: 'work' }));
      }
      return { ok: true };
    },
    async importNote(note) { return note + '.md'; },
  });
  recovered.resume();
  await waitForPhase(recovered, 'done');
  assert.deepEqual(recoveredCalls, [['--wait', 'work', 'saved-a'], ['--audio', 'second.wav']]);
  assert.deepEqual(recovered.history().filter(j => j.phase === 'done').map(j => j.id), [first.id, second.id]);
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

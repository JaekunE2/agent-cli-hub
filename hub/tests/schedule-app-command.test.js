'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { EventEmitter } = require('node:events');
const fs = require('node:fs');
const path = require('node:path');
const fixture = require('./schedule-app-fixture');

test('command schedules capture only changed publications and handle launch failures', async t => {
  let finish;
  t.mock.method(require('node:child_process'), 'spawn', () => {
    const child = Object.assign(new EventEmitter(), { stdout: new EventEmitter(), stderr: new EventEmitter() });
    queueMicrotask(() => finish(child));
    return child;
  });
  const { run, file, app, save, mod, dir } = fixture(t);
  app.actions = [{ id: 'report', kind: 'command', cmd: 'fixture-only' }];
  app.outputs.dataDir = 'views';
  save(app);
  fs.writeFileSync(file, 'unchanged');
  const data = path.join(dir, 'data.json');
  finish = child => {
    fs.writeFileSync(data, '{}');
    child.emit('close', 0);
  };
  const row = await run();
  assert.equal(row.appOutput.kind, 'data');
  assert.equal(row.appOutput.path, data);
  const { size, mtimeMs } = row.appOutput;
  const legacy = { ...row, appOutput: { path: data, size, mtimeMs } };
  assert.equal(mod.scheduleOutputs([legacy]).get(row.id), fs.realpathSync.native(data));
  fs.unlinkSync(data);
  assert.equal(mod.scheduleOutputs([legacy]).size, 0);
  assert.equal(fs.readFileSync(mod.scheduleOutputs([row]).get(row.id), 'utf8'), '{}');
  finish = child => child.emit('close', 0);
  assert.equal((await run()).appOutput, undefined);
  finish = child => {
    child.stderr.emit('data', Buffer.from('401 private-marker'));
    child.emit('close', 1);
  };
  const failure = await run();
  assert.equal(failure.exitCode, 1);
  assert.match(failure.errorSummary, /로그인/);
  assert.doesNotMatch(JSON.stringify(failure), /private-marker/);
  app.actions[0].accountSetting = 'ACCOUNT';
  app.settings = [{ key: 'ACCOUNT' }];
  app.env = { ACCOUNT: 'fixture-only' };
  save(app);
  const failedStart = await run();
  assert.equal(failedStart.exitCode, null);
  assert.equal(failedStart.reason, 'APP_FAILED');
  assert.ok(failedStart.errorSummary);
});

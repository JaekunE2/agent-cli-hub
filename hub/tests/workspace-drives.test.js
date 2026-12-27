'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');

test('parallel folder requests share Windows drive discovery and recover after failure',
  { skip: process.platform !== 'win32' }, async t => {
    const child = require('node:child_process');
    const original = child.execFile;
    const file = require.resolve('../workspace-paths');
    const prior = require.cache[file];
    let calls = 0, fail = true;
    t.after(() => {
      child.execFile = original;
      if (prior) require.cache[file] = prior;
      else delete require.cache[file];
    });
    child.execFile = (cmd, args, options, done) => {
      calls++;
      assert.equal(cmd, 'powershell.exe');
      assert.equal(options.windowsHide, true);
      assert.match(args.at(-1), /DriveInfo/);
      if (fail) done(new Error('unavailable'));
      else done(null, { stdout: path.parse(process.cwd()).root });
    };
    delete require.cache[file];
    const { folderInspector } = require('../workspace-paths');
    const inspect = () => Promise.all([folderInspector(), folderInspector({ displayOnly: true }), folderInspector()]);
    await assert.rejects(inspect, /unavailable/);
    assert.equal(calls, 1);
    fail = false;
    const list = await inspect();
    assert.equal(calls, 2);
    assert.equal(list[0].inspect(process.cwd()).identity, list[1].inspect(process.cwd()).identity);
    await inspect();
    assert.equal(calls, 2);
  });

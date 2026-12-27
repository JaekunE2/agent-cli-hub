'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { sshProcess } = require('../plugins/remote-gpu/ssh-process');

function fixture() {
  const calls = [];
  const env = { LOCALAPPDATA: 'local' };
  const names = ['Python39', 'Python312', 'Python313'];
  function execFile(exe, args, options, done) {
    calls.push(exe);
    if (args[2].includes('paramiko') && exe.includes('Python312')) return done(null, '');
    done(Object.assign(new Error(), { code: exe.includes('Python') ? 1 : 'ENOENT' }));
  }
  const ctx = {
    module: {}, process: { platform: 'win32', env }, __dirname,
    require(name) {
      if (name === 'node:child_process') return { execFile };
      if (name === 'node:fs/promises') return {
        readdir: async () => names.map(name => ({ name, isDirectory: () => true })),
      };
      return require(name);
    },
  };
  vm.runInNewContext(fs.readFileSync(require.resolve('../ssh-python'), 'utf8'), ctx);
  return { resolve: ctx.module.exports, calls, env };
}

test('password SSH shares discovery and skips Python without paramiko', async () => {
  const { resolve, calls } = fixture();
  const first = resolve();
  assert.equal(first, resolve());
  const root = path.join('local', 'Programs', 'Python');
  const exe = version => path.join(root, 'Python' + version, 'python.exe');
  assert.equal(await first, exe(312));
  assert.equal(await resolve(), exe(312));
  assert.deepEqual(calls, ['python', 'python3', exe(313), exe(312)]);
});

test('explicit interpreter is respected and missing module is distinguished', async () => {
  const { resolve, calls, env } = fixture();
  await assert.rejects(resolve({ python: 'missing' }), /Python을 찾지/);
  env.CCD_PYTHON = 'Python313';
  await assert.rejects(resolve({ python: 'Python312' }), /paramiko/);
  assert.deepEqual(calls, ['missing', 'Python313']);
});

test('key SSH needs no Python and password SSH still requires a local Hub', async () => {
  assert.equal(typeof await sshProcess({ authMode: 'key' }, {}), 'function');
  await assert.rejects(sshProcess({ authMode: 'password' }, { base: 'https://example.org' }), /Hub PC/);
});

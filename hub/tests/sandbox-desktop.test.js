'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { setTimeout: delay } = require('node:timers/promises');
const { createSandboxDesktop, inputEvents } = require('../sandbox-desktop-bridge');

test('desktop accepts only bounded keyboard and pointer operations', () => {
  assert.deepEqual(inputEvents([
    { type: 'text', text: '한글' },
    { type: 'key', key: 13, alt: true, ctrl: 'yes', extra: 'ignored' },
    { type: 'down', x: 0.5, y: 0.5, button: 0 },
  ]), [
    { type: 'text', text: '한글' },
    { type: 'key', key: 13, alt: true, ctrl: false, shift: false },
    { type: 'down', x: 0.5, y: 0.5, button: 0 },
  ]);
  for (const invalid of [
    { type: 'command', command: 'whoami' }, { type: 'down', x: -1, y: 0, button: 0 },
    { type: 'key', key: 255 }, { type: 'text', text: 'x'.repeat(513) },
  ]) assert.throws(() => inputEvents([invalid]));
});

test('desktop binds one controller, forwards input once, and skips unchanged frames', async () => {
  let host;
  const requests = [];
  const image = '/9j/2Q==';
  const jpeg = Buffer.from(image, 'base64');
  const changed = Buffer.from([0xff, 0xd8, 0x00, 0xff, 0xd9]);
  let finish;
  const finished = new Promise(resolve => { finish = resolve; });
  const desktop = createSandboxDesktop({
    list: async () => new Set(['vm']),
    share: async (_id, folder) => { host = folder; },
    async exec(_id, _command, timeout) {
      if (timeout !== 0) return;
      let last = 0;
      for (;;) {
        let request;
        try { request = JSON.parse(fs.readFileSync(path.join(host, 'input'), 'utf8')); } catch {}
        if (request?.seq > last) {
          if (request.close) { finish(); return; }
          last = request.seq;
          requests.push(request.events);
          const pixels = last >= 3 ? changed : jpeg;
          const header = Buffer.alloc(8);
          header.writeUInt32LE(last);
          header.writeUInt32LE(pixels.length, 4);
          fs.writeFileSync(path.join(host, 'frame'), Buffer.concat([header, pixels]));
        }
        await delay(15);
      }
    },
  });
  const { token, image: initial, binaryFrames } = await desktop.handle({ action: 'open' });
  try {
    assert.equal(initial, image);
    assert.equal(binaryFrames, true);
    await assert.rejects(desktop.handle({ action: 'open' }), /다른 Hub 창/);
    await assert.rejects(desktop.handle({ action: 'frame', token: 'wrong', events: [] }), /종료/);
    const events = [{ type: 'text', text: 'Sandbox test' }];
    assert.deepEqual(await desktop.handle({ action: 'frame', token, events }), {});
    assert.deepEqual(await desktop.handle({ action: 'frame', token, events: [], binary: true }), { jpeg: changed });
    assert.deepEqual(await desktop.handle({ action: 'frame', token, events: [], binary: true }), {});
    assert.deepEqual(requests, [[], events, [], []]);
  } finally {
    await desktop.handle({ action: 'close', token });
    await finished;
  }
});

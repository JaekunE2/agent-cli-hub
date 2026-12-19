'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { createAndroidTestDevice } = require('../android-test-device');

test('Android test controls use only the approved device and captured screen bounds', async () => {
  const calls = [];
  const frame = Buffer.alloc(24);
  frame.writeBigUInt64BE(0x89504e470d0a1a0an);
  frame.writeUInt32BE(101, 16);
  frame.writeUInt32BE(201, 20);
  const device = createAndroidTestDevice(async args => {
    calls.push(args);
    if (args[0] === 'devices') return Buffer.from('List of devices attached\nusb1 device model:Test_Phone\nusb2 unauthorized\n');
    return frame;
  });
  assert.deepEqual(await device.devices(), [
    { id: 'usb1', label: 'Test Phone', state: 'device' }, { id: 'usb2', label: 'usb2', state: 'unauthorized' },
  ]);
  await assert.rejects(device.open('usb2'), { status: 409 });
  const { token } = await device.open('usb1');
  await assert.rejects(device.use(token, 'input', { x: 0.5, y: 1 }), { status: 409 });
  assert.equal(await device.use(token, 'frame'), frame);
  await device.use(token, 'input', { x: 0.5, y: 1 });
  assert.deepEqual(calls.at(-1), ['-s', 'usb1', 'shell', 'input', 'tap', '50', '200']);
  await device.use(token, 'input', { x: 0, y: 1, x2: 1, y2: 0.5 });
  assert.deepEqual(calls.at(-1), ['-s', 'usb1', 'shell', 'input', 'swipe', '0', '200', '100', '100', '300']);
  await assert.rejects(device.use(token, 'input', { url: 'file:///etc/passwd' }), { status: 409 });
  await device.use(token, 'input', { url: 'https://hub.example.test/path?x=1&y=2' });
  assert.equal(calls.at(-1).at(-1), "'https://hub.example.test/path?x=1&y=2'");
  device.close(token);
  await assert.rejects(device.use(token, 'frame'), { status: 409 });
});

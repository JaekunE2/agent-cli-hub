'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const hud = require('../hud-actions');
const { createAndroidTestDevice } = require('../android-test-device');

test('HUD lists approved phones only and never sends to a fallback', async () => {
  const sent = [];
  let online = true;
  const device = createAndroidTestDevice(async args => {
    if (args[0]==='devices') return Buffer.from(
      'watch device model:Watch\nlocked unauthorized\nother device model:Phone\n'+
      (online?'usb device model:Phone\n':''));
    if (args[3]==='getprop') return Buffer.from(args[1]==='watch'?'watch':'default');
    sent.push(args);
  });
  const call = input => hud(input,device,key=>{ sent.push(key); });
  const {devices,controls} = await call({target:'phone',action:'list'});
  assert.deepEqual(devices.map(d=>d.id),['other','usb']);
  assert.ok(controls.some(c=>c.action==='home'));
  await call({target:'phone',id:'usb',action:'home'});
  await call({target:'pc',action:'play'});
  online=false;
  for(const id of ['usb','watch','locked','']) await assert.rejects(call({target:'phone',id,action:'back'}));
  for(const input of [{target:'watch',action:'up'},{target:'pc',action:'home'},
    {target:'pc',action:'play',id:'usb'}, {target:'pc',action:'exec'}, {}])
    await assert.rejects(call(input));
  assert.deepEqual(sent,[['-s','usb','shell','input','keyevent','3'],179]);
  assert.match((await hud({target:'pc',action:'status'},device)).message,/GB/);
});

test('HUD watch profile accepts bounded data and keeps raw audio out', async()=>{
  const profile={word:'시그널',portrait:'YWJj'};
  await hud({target:'pc',action:'sync',...profile,audio:'ignored'});
  assert.deepEqual(await hud({target:'pc',action:'profile'}),profile);
  for(const input of [{word:' '},{word:'a'.repeat(31)},{portrait:'x'.repeat(50001)}])
    await assert.rejects(hud({target:'pc',action:'sync',...profile,...input}));
});
